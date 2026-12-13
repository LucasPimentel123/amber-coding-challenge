import * as z from "zod";
import type {
  ToolCallRequest,
  LlmService,
  StructuredOutputRequest,
} from "../../../src/shared/domain/services/llm.service";
import { LlmException } from "../../../src/shared/exceptions/llm.exception";
import { toOpenAiTextFormat } from "../../../src/shared/infrastructure/llm/openai-text-format";

export default class FakeLlmService implements LlmService {
  readonly toolRequests: ToolCallRequest[] = [];
  readonly requests: StructuredOutputRequest<unknown>[] = [];
  private readonly answers: unknown[];

  constructor({ answers }: { answers: unknown[] }) {
    this.answers = [...answers];
  }

  private async nextAnswer(name: string) {
    if (!this.answers.length) throw new Error(`FakeLlmService has no answer left for "${name}"`);
    const answer = await this.answers.shift();
    if (answer instanceof Error) throw answer;
    return answer;
  }

  async generateToolCall(request: ToolCallRequest) {
    this.toolRequests.push(request);
    const answer = await this.nextAnswer("tool call");
    const parsed = z.object({ name: z.string(), arguments: z.unknown() }).safeParse(answer);
    const tool = request.tools.find((candidate) => candidate.name === parsed.data?.name);
    if (!tool || !parsed.success || !tool.parameters.safeParse(parsed.data.arguments).success) {
      throw LlmException.invalidOutput({ schemaName: "tool_call", cause: answer });
    }
    return { name: tool.name, arguments: parsed.data.arguments };
  }

  async generateStructured<T>(request: StructuredOutputRequest<T>): Promise<T> {
    toOpenAiTextFormat({ schema: request.schema, schemaName: request.schemaName });
    this.requests.push(request);
    const answer = await this.nextAnswer(request.schemaName);
    const result = request.schema.safeParse(
      typeof answer === "function" ? answer(request) : answer,
    );
    if (!result.success) {
      throw LlmException.invalidOutput({ schemaName: request.schemaName, cause: result.error });
    }
    return result.data;
  }
}
