export const UNREADABLE_FILE_REASONS = [
  "not_xlsx",
  "corrupted",
  "password_protected",
  "empty",
  "too_large",
] as const;

export type UnreadableFileReason = (typeof UNREADABLE_FILE_REASONS)[number];

export class UnreadableFileException extends Error {
  readonly reason: UnreadableFileReason;

  constructor({
    reason,
    message,
    cause,
  }: {
    reason: UnreadableFileReason;
    message: string;
    cause?: unknown;
  }) {
    super(message, { cause });
    this.name = "UnreadableFileException";
    this.reason = reason;
  }
}
