import type {
  LlmService,
  StructuredOutputRequest,
} from "../../../src/shared/domain/services/llm.service";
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
    const answer = this.answers.shift();
    if (answer instanceof Error) throw answer;
    return request.schema.parse(answer);
  }
}
