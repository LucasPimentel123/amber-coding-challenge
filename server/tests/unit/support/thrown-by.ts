import { UnreadableFileException } from "../../../src/shared/exceptions/unreadable-file.exception";

export function thrownBy(run: () => unknown): unknown {
  try {
    run();
  } catch (error) {
    return error;
  }
  throw new Error("Expected the call to throw");
}

export function unreadableFileThrownBy(run: () => unknown): UnreadableFileException {
  const error = thrownBy(run);
  if (!(error instanceof UnreadableFileException)) throw error;
  return error;
}
