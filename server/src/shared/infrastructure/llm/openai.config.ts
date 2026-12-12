import type { ReasoningEffort } from "openai/resources/shared";
import * as z from "zod";

export const DEFAULT_OPENAI_MODEL = "gpt-6.2-sol";

export const OPENAI_ENV = {
  apiKey: "OPENAI_API_KEY",
  model: "OPENAI_MODEL",
  reasoningEffort: "OPENAI_REASONING_EFFORT",
} as const;

const REASONING_EFFORTS = [
  "none",
  "minimal",
  "low",
  "medium",
  "high",
  "xhigh",
  "max",
] as const satisfies readonly NonNullable<ReasoningEffort>[];

function blankToUndefined(value: unknown): unknown {
  return typeof value === "string" && value.trim() === "" ? undefined : value;
}

const openAiEnvironment = z.object({
  [OPENAI_ENV.apiKey]: z.preprocess(blankToUndefined, z.string().trim().optional()),
  [OPENAI_ENV.model]: z.preprocess(
    blankToUndefined,
    z.string().trim().default(DEFAULT_OPENAI_MODEL),
  ),
  [OPENAI_ENV.reasoningEffort]: z.preprocess(
    blankToUndefined,
    z.enum(REASONING_EFFORTS).optional(),
  ),
});

export type OpenAiConfig =
  | {
      kind: "configured";
      apiKey: string;
      model: string;
      reasoningEffort: (typeof REASONING_EFFORTS)[number] | undefined;
    }
  | { kind: "not_configured" };

export function readOpenAiConfig({ env }: { env: Record<string, string | undefined> }): OpenAiConfig {
  const parsed = openAiEnvironment.safeParse(env);
  if (!parsed.success) {
    throw new Error(`Invalid OpenAI configuration:\n${z.prettifyError(parsed.error)}`);
  }
  const apiKey = parsed.data[OPENAI_ENV.apiKey];
  if (apiKey === undefined) {
    return { kind: "not_configured" };
  }
  return {
    kind: "configured",
    apiKey,
    model: parsed.data[OPENAI_ENV.model],
    reasoningEffort: parsed.data[OPENAI_ENV.reasoningEffort],
  };
}
