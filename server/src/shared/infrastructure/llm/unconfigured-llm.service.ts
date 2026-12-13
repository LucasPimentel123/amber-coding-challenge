import type { LlmService, StructuredOutputRequest } from "../../domain/services/llm.service";
import { LlmException } from "../../exceptions/llm.exception";

export default class UnconfiguredLlmService implements LlmService {
  constructor(private readonly apiKeyVariable: string) {}

  async generateToolCall(): Promise<never> {
    throw this.failure("tool call");
  }

  async generateStructured<T>({ schemaName }: StructuredOutputRequest<T>): Promise<T> {
    throw this.failure(schemaName);
  }

  private failure(schemaName: string) {
    return new LlmException({
      reason: "not_configured",
      message: `Cannot run "${schemaName}": the LLM is not configured, set ${this.apiKeyVariable}`,
    });
  }
}
