import { TestRunner } from "vitest";
import type { LlmService } from "../../../../../src/shared/domain/services/llm.service";
import { LlmException } from "../../../../../src/shared/exceptions/llm.exception";
import { createLlmService, LLM_PROVIDERS } from "../../../../../src/shared/infrastructure/llm";
import type { Recommendation } from "../../../../../src/modules/negotiations/domain/rules/recommendation";
import type { BrandRequest } from "../../../../../src/modules/negotiations/domain/types/negotiation";
import type { Assessment } from "../judge-request";

export interface Attempt {
  startedAt: string;
  kind: string;
  buyerInstructions: string | null;
  correction?: string;
  output?: unknown;
  error?: string;
}

declare module "vitest" {
  interface TaskMeta {
    attempts?: Attempt[];
    recommendation?: Recommendation;
    judgment?: { request: BrandRequest; result: Assessment };
  }
}

export function currentCase() {
  const test = TestRunner.getCurrentTest();
  if (!test) throw new Error("Negotiation calls must run inside a test");
  return test.meta;
}

export function createEvalLlm(): LlmService {
  const llm = createLlmService({ provider: LLM_PROVIDERS.openai });
  return {
    generateStructured: (request) =>
      recordCall({
        kind: request.schemaName,
        input: request.input,
        user: request.user,
        invoke: () => llm.generateStructured(request),
      }),
    generateToolCall: (request) =>
      recordCall({
        kind: "tool_call",
        input: request.context,
        user: request.user,
        invoke: () => llm.generateToolCall(request),
      }),
  };
}

async function recordCall<T>({
  kind,
  input,
  user,
  invoke,
}: {
  kind: string;
  input: string;
  user?: string | null;
  invoke: () => Promise<T>;
}) {
  const context = JSON.parse(input);
  const attempt: Attempt = {
    startedAt: new Date().toISOString(),
    kind,
    buyerInstructions: user ?? context.buyerInstructions ?? null,
    correction: context.correction,
  };
  const meta = currentCase();
  meta.attempts ??= [];
  meta.attempts.push(attempt);
  try {
    const output = await invoke();
    attempt.output = output;
    return output;
  } catch (error) {
    attempt.error = error instanceof LlmException ? error.reason : "unexpected_error";
    throw error;
  }
}
