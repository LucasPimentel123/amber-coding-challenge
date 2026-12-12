import { UnreadableFileException } from "../../../../shared/exceptions/unreadable-file.exception";

const CORRUPTED_FILE = "The file is damaged and can't be opened as a spreadsheet";

export function corruptedFileError({
  detail,
  cause,
}: {
  detail?: string;
  cause?: unknown;
}): UnreadableFileException {
  return new UnreadableFileException({
    reason: "corrupted",
    message: detail ? `${CORRUPTED_FILE}: ${detail}.` : `${CORRUPTED_FILE}.`,
    cause,
  });
}
