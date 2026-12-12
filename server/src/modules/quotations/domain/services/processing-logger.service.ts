export type ProcessingStage =
  "load" | "read" | "extract" | "verify" | "check_consistency" | "save" | "record_failure";

export type LogProcessingFailure = (input: {
  quotationId: string;
  stage: ProcessingStage;
  error: unknown;
}) => void;
