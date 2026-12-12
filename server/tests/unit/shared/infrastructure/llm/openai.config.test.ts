import { describe, expect, it } from "vitest";
import {
  DEFAULT_OPENAI_MODEL,
  readOpenAiConfig,
} from "../../../../../src/shared/infrastructure/llm/openai.config";

describe("readOpenAiConfig", () => {
  it("is not configured without an API key", () => {
    expect(readOpenAiConfig({ env: {} })).toEqual({ kind: "not_configured" });
  });

  it("treats a blank API key as missing", () => {
    expect(readOpenAiConfig({ env: { OPENAI_API_KEY: "  " } })).toEqual({ kind: "not_configured" });
  });

  it("defaults the model and leaves the reasoning effort to the model", () => {
    expect(
      readOpenAiConfig({
        env: { OPENAI_API_KEY: "sk-test", OPENAI_MODEL: "", OPENAI_REASONING_EFFORT: "" },
      }),
    ).toEqual({
      kind: "configured",
      apiKey: "sk-test",
      model: DEFAULT_OPENAI_MODEL,
      reasoningEffort: undefined,
    });
  });

  it("reads the model and the reasoning effort", () => {
    expect(
      readOpenAiConfig({
        env: { OPENAI_API_KEY: "sk-test", OPENAI_MODEL: "gpt-other", OPENAI_REASONING_EFFORT: "low" },
      }),
    ).toEqual({ kind: "configured", apiKey: "sk-test", model: "gpt-other", reasoningEffort: "low" });
  });

  it("rejects an unknown reasoning effort, naming the variable", () => {
    expect(() =>
      readOpenAiConfig({ env: { OPENAI_API_KEY: "sk-test", OPENAI_REASONING_EFFORT: "extreme" } }),
    ).toThrow(/OPENAI_REASONING_EFFORT/);
  });
});
