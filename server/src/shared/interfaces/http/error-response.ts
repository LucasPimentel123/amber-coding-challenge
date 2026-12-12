export type ErrorCode =
  | "invalid_request"
  | "conflict"
  | "business_rule"
  | "payload_too_large"
  | "not_found"
  | "not_implemented"
  | "unreadable_file"
  | "llm_unavailable"
  | "llm_failed"
  | "internal_error";

export interface ErrorResponse {
  error: { code: ErrorCode; message: string };
}

export function errorResponse(error: ErrorResponse["error"]): ErrorResponse {
  return { error };
}
