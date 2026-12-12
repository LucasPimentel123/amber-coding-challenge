import OpenAI from "openai";
import type { LlmService } from "../../domain/services/llm.service";
import { readLlmConfig } from "./llm.config";
import OpenAiLlmService from "./openai-llm.service";
import UnconfiguredLlmService from "./unconfigured-llm.service";

export function createLlmService(): LlmService {
  const config = readLlmConfig({ env: process.env });
  switch (config.kind) {
    case "openai":
      return new OpenAiLlmService({
        client: new OpenAI({ apiKey: config.apiKey }),
        model: config.model,
        reasoningEffort: config.reasoningEffort,
      });
    case "not_configured":
      console.warn("OPENAI_API_KEY is not set: every LLM call will fail until it is");
      return new UnconfiguredLlmService();
    default: {
      const _exhaustive: never = config;
      return _exhaustive;
    }
  }
}
