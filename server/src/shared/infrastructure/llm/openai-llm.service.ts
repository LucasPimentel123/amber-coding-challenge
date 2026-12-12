import OpenAI, {
  APIConnectionError,
  AuthenticationError,
  InternalServerError,
  RateLimitError,
} from "openai";
import type { ParsedResponse } from "openai/resources/responses/responses";
import type { ReasoningEffort } from "openai/resources/shared";
import * as z from "zod";
import type { LlmService, StructuredOutputRequest } from "../../domain/services/llm.service";
import { LlmException } from "../../exceptions/llm.exception";
import { OPENAI_ENV } from "./openai.config";
import { toOpenAiTextFormat } from "./openai-text-format";

// OpenAI answers an exhausted credit balance with 429, like a rate limit, but waiting doesn't fix it.
const INSUFFICIENT_QUOTA = "insufficient_quota";

export default class OpenAiLlmService implements LlmService {
  private readonly client: OpenAI;
  private readonly model: string;
  private readonly reasoningEffort: ReasoningEffort | undefined;

  constructor({
    client,
    model,
    reasoningEffort,
  }: {
    client: OpenAI;
    model: string;
    reasoningEffort: ReasoningEffort | undefined;
  }) {
    this.client = client;
    this.model = model;
    this.reasoningEffort = reasoningEffort;
  }

  async generateStructured<T>(request: StructuredOutputRequest<T>): Promise<T> {
    const startedAt = performance.now();
    const response = await this.send(request);
    logCall({ schemaName: request.schemaName, response, durationMs: performance.now() - startedAt });
    return parsedOutput({ schemaName: request.schemaName, response });
  }

  private async send<T>({
    instructions,
    input,
    schema,
    schemaName,
  }: StructuredOutputRequest<T>): Promise<ParsedResponse<T>> {
    try {
      return await this.client.responses.parse({
        model: this.model,
        instructions,
        input,
        text: { format: toOpenAiTextFormat({ schema, schemaName }) },
        reasoning: this.reasoningEffort ? { effort: this.reasoningEffort } : undefined,
        store: false,
      });
    } catch (error) {
      throw toLlmException({ error, schemaName }) ?? error;
    }
  }
}

function toLlmException({
  error,
  schemaName,
}: {
  error: unknown;
  schemaName: string;
}): LlmException | undefined {
  if (error instanceof AuthenticationError) {
    return new LlmException({
      reason: "not_configured",
      message: `OpenAI rejected the API key in ${OPENAI_ENV.apiKey}`,
      cause: error,
    });
  }
  if (error instanceof RateLimitError && error.type === INSUFFICIENT_QUOTA) {
    return new LlmException({
      reason: "not_configured",
      message: `The OpenAI account of ${OPENAI_ENV.apiKey} has no credits left`,
      cause: error,
    });
  }
  if (
    error instanceof APIConnectionError ||
    error instanceof RateLimitError ||
    error instanceof InternalServerError
  ) {
    return new LlmException({
      reason: "unavailable",
      message: "OpenAI is unavailable, try again later",
      cause: error,
    });
  }
  if (error instanceof z.ZodError || error instanceof SyntaxError) {
    return new LlmException({
      reason: "invalid_output",
      message: `The LLM answer for "${schemaName}" does not match its schema`,
      cause: error,
    });
  }
  return undefined;
}

function parsedOutput<T>({
  schemaName,
  response,
}: {
  schemaName: string;
  response: ParsedResponse<T>;
}): T {
  if (response.status === "incomplete") {
    const reason = response.incomplete_details?.reason ?? "unknown reason";
    throw new LlmException({
      reason: "incomplete",
      message: `The LLM stopped before finishing "${schemaName}" (${reason})`,
    });
  }
  if (response.status !== "completed") {
    throw new LlmException({
      reason: "unavailable",
      message: `The LLM answered "${schemaName}" with status ${response.status ?? "unknown"}`,
    });
  }
  const refusal = findRefusal(response);
  if (refusal !== undefined) {
    throw new LlmException({
      reason: "refused",
      message: `The LLM refused "${schemaName}": ${refusal}`,
    });
  }
  if (response.output_parsed === null) {
    throw new LlmException({
      reason: "invalid_output",
      message: `The LLM returned no structured answer for "${schemaName}"`,
    });
  }
  return response.output_parsed;
}

function findRefusal(response: ParsedResponse<unknown>): string | undefined {
  for (const item of response.output) {
    if (item.type !== "message") continue;
    for (const content of item.content) {
      if (content.type === "refusal") return content.refusal;
    }
  }
  return undefined;
}

function logCall({
  schemaName,
  response,
  durationMs,
}: {
  schemaName: string;
  response: ParsedResponse<unknown>;
  durationMs: number;
}): void {
  console.info(
    JSON.stringify({
      event: "llm_call",
      provider: "openai",
      model: response.model,
      schemaName,
      status: response.status,
      durationMs: Math.round(durationMs),
      inputTokens: response.usage?.input_tokens,
      outputTokens: response.usage?.output_tokens,
    }),
  );
}
