import { describe, expect, it } from "vitest";
import * as z from "zod";
import { createLlmService, LLM_PROVIDERS } from "../../../../../src/shared/infrastructure/llm";

const quotationHeaderSchema = z.object({
  supplier: z.string(),
  currency: z.string().length(3),
  leadTimeDays: z.number().int().nullable(),
});

describe("OpenAI LLM service", () => {
  it("answers a structured output request with the configured model", async () => {
    if (!process.env.OPENAI_API_KEY) {
      throw new Error("Set OPENAI_API_KEY to run the evals");
    }
    const llm = createLlmService({ provider: LLM_PROVIDERS.openai });

    const header = await llm.generateStructured({
      instructions:
        "Extract the header of a supplier quotation. Use null for a value the text does not give.",
      input: "Factory Name: Prestige Manufacturing Co., Ltd.\nAll prices in US dollars, FOB Shenzhen.",
      schema: quotationHeaderSchema,
      schemaName: "quotation_header",
    });

    expect(header).toEqual({
      supplier: expect.stringContaining("Prestige Manufacturing"),
      currency: "USD",
      leadTimeDays: null,
    });
  });
});
