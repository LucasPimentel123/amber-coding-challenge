import type {
  LlmService,
  StructuredOutputRequest,
} from "../../../src/shared/domain/services/llm.service";
import { LlmException } from "../../../src/shared/exceptions/llm.exception";
import { toOpenAiTextFormat } from "../../../src/shared/infrastructure/llm/openai-text-format";

export default class FakeLlmService implements LlmService {
  readonly requests: StructuredOutputRequest<unknown>[] = [];
  private readonly answers: unknown[];

  constructor({ answers }: { answers: unknown[] }) {
    this.answers = [...answers];
  }

  async generateStructured<T>(request: StructuredOutputRequest<T>): Promise<T> {
    toOpenAiTextFormat({ schema: request.schema, schemaName: request.schemaName });
    this.requests.push(request);
    if (this.answers.length === 0) {
      throw new Error(`FakeLlmService has no answer left for "${request.schemaName}"`);
    }
    const answer = await this.answers.shift();
    if (answer instanceof Error) throw answer;
    const result = request.schema.safeParse(answer);
    if (!result.success) {
      throw LlmException.invalidOutput({ schemaName: request.schemaName, cause: result.error });
    }
    return result.data;
  }
}
