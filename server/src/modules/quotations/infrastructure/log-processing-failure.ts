import postgres from "postgres";
import type { LogProcessingFailure } from "../domain/services/processing-logger.service";

export const logProcessingFailure: LogProcessingFailure = ({ quotationId, stage, error }) => {
  const cause = error instanceof Error && error.cause instanceof Error ? error.cause : error;
  const database =
    cause instanceof postgres.PostgresError
      ? { sqlState: cause.code, constraint: cause.constraint_name }
      : {};

  console.error({
    event: "quotation_processing_failure",
    quotationId,
    stage,
    errorType: cause instanceof Error ? cause.name : "unknown",
    ...database,
  });
};
