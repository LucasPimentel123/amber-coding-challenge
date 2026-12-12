export const LLM_PROVIDERS = {
  openai: "openai",
} as const;

export type LlmProvider = (typeof LLM_PROVIDERS)[keyof typeof LLM_PROVIDERS];
