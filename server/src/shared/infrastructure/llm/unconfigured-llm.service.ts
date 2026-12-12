import type { LlmService, StructuredOutputRequest } from "../../domain/services/llm.service";
import { LlmException } from "../../exceptions/llm.exception";

export default class UnconfiguredLlmService implements LlmService {
  async generateStructured<T>({ schemaName }: StructuredOutputRequest<T>): Promise<T> {
    throw new LlmException({
      reason: "not_configured",
      message: `Cannot run "${schemaName}": the LLM is not configured, set OPENAI_API_KEY`,
    });
  }
}
