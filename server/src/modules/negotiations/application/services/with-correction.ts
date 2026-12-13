import { LlmException } from "../../../../shared/exceptions/llm.exception";

export async function withCorrection<T>(attempt: (correction?: string) => Promise<T>) {
  try {
    return await attempt();
  } catch (error) {
    if (!(error instanceof LlmException) || error.reason !== "invalid_output") throw error;
    return attempt(error.message);
  }
}
