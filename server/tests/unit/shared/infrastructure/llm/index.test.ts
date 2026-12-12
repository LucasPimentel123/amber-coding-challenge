import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as z from "zod";
import { LlmException } from "../../../../../src/shared/exceptions/llm.exception";
import {
  createLlmService,
  LLM_PROVIDERS,
} from "../../../../../src/shared/infrastructure/llm";
import OpenAiLlmService from "../../../../../src/shared/infrastructure/llm/openai-llm.service";

const request = {
  instructions: "Extract the supplier.",
  input: "Factory Name: Prestige Manufacturing Co., Ltd.",
  schema: z.object({ supplier: z.string() }),
  schemaName: "supplier",
};

describe("createLlmService", () => {
  beforeEach(() => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("builds the OpenAI service when its API key is set", () => {
    vi.stubEnv("OPENAI_API_KEY", "sk-test");

    expect(createLlmService({ provider: LLM_PROVIDERS.openai })).toBeInstanceOf(OpenAiLlmService);
  });

  it("builds a service that fails naming the missing key when OpenAI has no API key", async () => {
    vi.stubEnv("OPENAI_API_KEY", "");

    const llm = createLlmService({ provider: LLM_PROVIDERS.openai });

    await expect(llm.generateStructured(request)).rejects.toThrow(LlmException);
    await expect(llm.generateStructured(request)).rejects.toThrow(/OPENAI_API_KEY/);
  });
});
