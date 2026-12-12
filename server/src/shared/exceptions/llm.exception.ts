export type LlmFailureReason =
  | "not_configured"
  | "unavailable"
  | "incomplete"
  | "refused"
  | "invalid_output";

export class LlmException extends Error {
  readonly reason: LlmFailureReason;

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
