import { describe, expect, it } from "vitest";
import { DEFAULT_LLM_MODEL, readLlmConfig } from "../../../../../src/shared/infrastructure/llm/llm.config";

describe("readLlmConfig", () => {
  it("is not configured without an API key", () => {
    expect(readLlmConfig({ env: {} })).toEqual({ kind: "not_configured" });
  });

  it("treats a blank API key as missing", () => {
    expect(readLlmConfig({ env: { OPENAI_API_KEY: "  " } })).toEqual({ kind: "not_configured" });
  });

  it("defaults the model and leaves the reasoning effort to the model", () => {
    expect(readLlmConfig({ env: { OPENAI_API_KEY: "sk-test", LLM_MODEL: "", LLM_REASONING_EFFORT: "" } })).toEqual({
      kind: "openai",
      apiKey: "sk-test",
      model: DEFAULT_LLM_MODEL,
      reasoningEffort: undefined,
    });
  });

  it("reads the model and the reasoning effort", () => {
    expect(
      readLlmConfig({
        env: { OPENAI_API_KEY: "sk-test", LLM_MODEL: "gpt-other", LLM_REASONING_EFFORT: "low" },
      }),
    ).toEqual({ kind: "openai", apiKey: "sk-test", model: "gpt-other", reasoningEffort: "low" });
  });

  it("rejects an unknown reasoning effort, naming the variable", () => {
    expect(() =>
      readLlmConfig({ env: { OPENAI_API_KEY: "sk-test", LLM_REASONING_EFFORT: "extreme" } }),
    ).toThrow(/LLM_REASONING_EFFORT/);
  });
});
