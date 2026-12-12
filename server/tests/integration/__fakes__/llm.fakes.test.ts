import { describe, expect, it } from "vitest";
import * as z from "zod";
import { LlmException } from "../../../src/shared/exceptions/llm.exception";
import FakeLlmService from "./llm.fakes";

function requestWith<T>(schema: z.ZodType<T>) {
  return { instructions: "Extract the supplier.", input: "", schema, schemaName: "supplier" };
}

describe("FakeLlmService", () => {
  it("rejects a schema the OpenAI provider rejects, as production would", async () => {
    const llm = new FakeLlmService({ answers: [{ supplier: "Prestige" }] });
    const schema = z.object({ supplier: z.string(), leadTime: z.string().optional() });

    await expect(llm.generateStructured(requestWith(schema))).rejects.toThrow(
      /leadTime.*\.optional\(\)` without `\.nullable\(\)/,
    );
    expect(llm.requests).toEqual([]);
  });

  it("answers a provider-compatible schema with a missing value as null", async () => {
    const llm = new FakeLlmService({ answers: [{ supplier: "Prestige", leadTime: null }] });
    const schema = z.object({ supplier: z.string(), leadTime: z.string().nullable() });

    expect(await llm.generateStructured(requestWith(schema))).toEqual({
      supplier: "Prestige",
      leadTime: null,
    });
  });

  it("rejects a scripted answer that doesn't match the schema", async () => {
    const llm = new FakeLlmService({ answers: [{ supplier: "Prestige" }] });
    const schema = z.object({ supplier: z.string(), leadTime: z.string().nullable() });

    const result = llm.generateStructured(requestWith(schema));
    await expect(result).rejects.toBeInstanceOf(LlmException);
    await expect(result).rejects.toMatchObject({
      reason: "invalid_output",
      cause: expect.any(z.ZodError),
    });
  });
});
