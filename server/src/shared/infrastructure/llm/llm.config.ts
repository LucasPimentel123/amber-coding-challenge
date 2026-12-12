import type { ReasoningEffort } from "openai/resources/shared";
import * as z from "zod";

export const DEFAULT_LLM_MODEL = "gpt-6.2-sol";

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

const llmEnvironment = z.object({
  OPENAI_API_KEY: z.preprocess(blankToUndefined, z.string().trim().optional()),
  LLM_MODEL: z.preprocess(blankToUndefined, z.string().trim().default(DEFAULT_LLM_MODEL)),
  LLM_REASONING_EFFORT: z.preprocess(blankToUndefined, z.enum(REASONING_EFFORTS).optional()),
});

export type LlmConfig =
  | {
      kind: "openai";
      apiKey: string;
      model: string;
      reasoningEffort: (typeof REASONING_EFFORTS)[number] | undefined;
    }
  | { kind: "not_configured" };

export function readLlmConfig({ env }: { env: Record<string, string | undefined> }): LlmConfig {
  const parsed = llmEnvironment.safeParse(env);
  if (!parsed.success) {
    throw new Error(`Invalid LLM configuration:\n${z.prettifyError(parsed.error)}`);
  }
  const { OPENAI_API_KEY, LLM_MODEL, LLM_REASONING_EFFORT } = parsed.data;
  if (OPENAI_API_KEY === undefined) {
    return { kind: "not_configured" };
  }
  return {
    kind: "openai",
    apiKey: OPENAI_API_KEY,
    model: LLM_MODEL,
    reasoningEffort: LLM_REASONING_EFFORT,
  };
}
