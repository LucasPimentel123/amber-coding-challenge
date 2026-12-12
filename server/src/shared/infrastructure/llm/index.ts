import OpenAI from "openai";
import type { LlmService } from "../../domain/services/llm.service";
import { LLM_PROVIDERS, type LlmProvider } from "./llm-provider";
import { OPENAI_ENV, type OpenAiConfig, readOpenAiConfig } from "./openai.config";
import OpenAiLlmService from "./openai-llm.service";
import UnconfiguredLlmService from "./unconfigured-llm.service";

export { LLM_PROVIDERS, type LlmProvider } from "./llm-provider";

export function createLlmService({ provider }: { provider: LlmProvider }): LlmService {
  switch (provider) {
    case LLM_PROVIDERS.openai:
      return createOpenAiService(readOpenAiConfig({ env: process.env }));
    default: {
      const _exhaustive: never = provider;
      return _exhaustive;
    }
  }
}

function createOpenAiService(config: OpenAiConfig): LlmService {
  switch (config.kind) {
    case "configured":
      return new OpenAiLlmService({
        client: new OpenAI({ apiKey: config.apiKey }),
        model: config.model,
        reasoningEffort: config.reasoningEffort,
      });
    case "not_configured":
      return unconfiguredLlmService({ apiKeyVariable: OPENAI_ENV.apiKey });
    default: {
      const _exhaustive: never = config;
      return _exhaustive;
    }
  }
}

function unconfiguredLlmService({ apiKeyVariable }: { apiKeyVariable: string }): LlmService {
  console.warn(`${apiKeyVariable} is not set: every LLM call to this provider will fail until it is`);
  return new UnconfiguredLlmService(apiKeyVariable);
}
