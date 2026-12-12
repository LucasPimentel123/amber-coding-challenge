export type LlmFailureReason =
  | "not_configured"
  | "unavailable"
  | "incomplete"
  | "refused"
  | "invalid_output";

export class LlmException extends Error {
  readonly reason: LlmFailureReason;

  static invalidOutput({ schemaName, cause }: { schemaName: string; cause: unknown }) {
    return new LlmException({
      reason: "invalid_output",
      message: `The LLM answer for "${schemaName}" does not match its schema`,
      cause,
    });
  }

  constructor({
    reason,
    message,
    cause,
  }: {
    reason: LlmFailureReason;
    message: string;
    cause?: unknown;
  }) {
    super(message, { cause });
    this.name = "LlmException";
    this.reason = reason;
  }
}
