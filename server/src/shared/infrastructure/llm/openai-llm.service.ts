import OpenAI, {
  APIConnectionError,
  AuthenticationError,
  InternalServerError,
  RateLimitError,
} from "openai";
import { zodResponsesFunction } from "openai/helpers/zod";
import type { ParsedResponse, ResponseInput } from "openai/resources/responses/responses";
import type { ReasoningEffort } from "openai/resources/shared";
import * as z from "zod";
import type {
  LlmService,
  StructuredOutputRequest,
  ToolCallRequest,
} from "../../domain/services/llm.service";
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
    logCall({
      schemaName: request.schemaName,
      response,
      durationMs: performance.now() - startedAt,
    });
    return parsedOutput({ schemaName: request.schemaName, response });
  }

  async generateToolCall(request: ToolCallRequest) {
    const startedAt = performance.now();
    const schemaName = "tool_call";
    try {
      const response = await this.client.responses.parse({
        model: this.model,
        instructions: request.instructions,
        input: toolInput(request),
        tools: request.tools.map((tool) => zodResponsesFunction(tool)),
        tool_choice: "required",
        parallel_tool_calls: false,
        reasoning: this.reasoningEffort ? { effort: this.reasoningEffort } : undefined,
        store: false,
      });
      logCall({ schemaName, response, durationMs: performance.now() - startedAt });
      requireCompletion({ schemaName, response });
      const calls = response.output.filter((item) => item.type === "function_call");
      const call = calls[0];
      if (calls.length !== 1 || !request.tools.some((tool) => tool.name === call.name)) {
        throw LlmException.invalidOutput({ schemaName, cause: "Expected one available tool" });
      }
      return { name: call.name, arguments: call.parsed_arguments };
    } catch (error) {
      throw toLlmException({ error, schemaName }) ?? error;
    }
  }

  private async send<T>({
    instructions,
    input,
    user,
    schema,
    schemaName,
  }: StructuredOutputRequest<T>): Promise<ParsedResponse<T>> {
    try {
      return await this.client.responses.parse({
        model: this.model,
        instructions,
        input: user === undefined ? input : contextMessages({ context: input, user }),
        text: { format: toOpenAiTextFormat({ schema, schemaName }) },
        reasoning: this.reasoningEffort ? { effort: this.reasoningEffort } : undefined,
        store: false,
      });
    } catch (error) {
      throw toLlmException({ error, schemaName }) ?? error;
    }
  }
}

function contextMessages({
  context,
  user,
}: Pick<ToolCallRequest, "context" | "user">): ResponseInput {
  const input: ResponseInput = [{ role: "developer", content: context }];
  if (user !== null) input.push({ role: "user", content: user });
  return input;
}

function toolInput({ context, user, history }: ToolCallRequest): ResponseInput {
  const input = contextMessages({ context, user });
  for (const call of history) {
    input.push(
      {
        type: "function_call",
        call_id: call.id,
        name: call.name,
        arguments: JSON.stringify(call.arguments),
      },
      { type: "function_call_output", call_id: call.id, output: call.result },
    );
  }
  return input;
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
    return LlmException.invalidOutput({ schemaName, cause: error });
  }
  return undefined;
}

function requireCompletion<T>({
  schemaName,
  response,
}: {
  schemaName: string;
  response: ParsedResponse<T>;
}): void {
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
}

function parsedOutput<T>({
  schemaName,
  response,
}: {
  schemaName: string;
  response: ParsedResponse<T>;
}) {
  requireCompletion({ schemaName, response });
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
