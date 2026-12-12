import { describe, expect, it } from "vitest";
import * as z from "zod";
import FakeLlmService from "./llm.fakes";

function requestWith<T>(schema: z.ZodType<T>) {
  return { instructions: "Extract the supplier.", input: "", schema, schemaName: "supplier" };
}

describe("FakeLlmService", () => {
  it("rejects a schema the OpenAI provider rejects, as production would", async () => {
    const llm = new FakeLlmService({ answers: [{ supplier: "Prestige" }] });
    const schema = z.object({ supplier: z.string(), leadTimeDays: z.number().optional() });

    await expect(llm.generateStructured(requestWith(schema))).rejects.toThrow(
      /leadTimeDays.*\.optional\(\)` without `\.nullable\(\)/,
    );
    expect(llm.requests).toEqual([]);
  });

  it("answers a provider-compatible schema with a missing value as null", async () => {
    const llm = new FakeLlmService({ answers: [{ supplier: "Prestige", leadTimeDays: null }] });
    const schema = z.object({ supplier: z.string(), leadTimeDays: z.number().nullable() });

    expect(await llm.generateStructured(requestWith(schema))).toEqual({
      supplier: "Prestige",
      leadTimeDays: null,
    });
  });

  it("rejects a scripted answer that doesn't match the schema", async () => {
    const llm = new FakeLlmService({ answers: [{ supplier: "Prestige" }] });
    const schema = z.object({ supplier: z.string(), leadTimeDays: z.number().nullable() });

    await expect(llm.generateStructured(requestWith(schema))).rejects.toThrow(z.ZodError);
  });
});
