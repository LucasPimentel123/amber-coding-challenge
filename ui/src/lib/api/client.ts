import { type ClientResponse, DetailedError, hc, parseResponse } from "hono/client";
import * as z from "zod";

import type { AppType } from "../../../../server/src/app";
import type {
  ErrorCode,
  ErrorResponse,
} from "../../../../server/src/shared/interfaces/http/error-response";

export const api = hc<AppType>("/").api;

const ERROR_CODES = {
  invalid_request: "invalid_request",
  conflict: "conflict",
  business_rule: "business_rule",
  payload_too_large: "payload_too_large",
  not_found: "not_found",
  not_implemented: "not_implemented",
  unreadable_file: "unreadable_file",
  llm_unavailable: "llm_unavailable",
  llm_failed: "llm_failed",
  internal_error: "internal_error",
} satisfies { [Code in ErrorCode]: Code };

const errorResponseSchema: z.ZodType<ErrorResponse> = z.object({
  error: z.object({ code: z.enum(ERROR_CODES), message: z.string() }),
});

interface ApiErrorDetails {
  status: number;
  code: ErrorCode | "unknown";
  message: string;
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: ErrorCode | "unknown";

  constructor({ status, code, message }: ApiErrorDetails) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}

export async function request<T extends ClientResponse<unknown>>(
  call: Promise<T>,
): ReturnType<typeof parseResponse<T>> {
  try {
    return await parseResponse(call);
  } catch (error) {
    throw error instanceof DetailedError ? toApiError(error) : error;
  }
}

function toApiError(error: DetailedError): ApiError {
  const status = error.statusCode ?? 0;
  const body = errorResponseSchema.safeParse(error.detail?.data);
  return body.success
    ? new ApiError({ status, ...body.data.error })
    : new ApiError({ status, code: "unknown", message: error.message });
}

export function describeError(error: unknown): string {
  return error instanceof ApiError ? error.message : "Check your connection and try again.";
}
