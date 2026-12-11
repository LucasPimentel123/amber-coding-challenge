import type { Context } from "hono";
import * as z from "zod";
import { errorResponse } from "./error-response";

interface ValidationResult {
  success: boolean;
  error?: z.core.$ZodError;
}

export function rejectInvalidRequest(result: ValidationResult, c: Context) {
  if (!result.success && result.error) {
    return c.json(
      errorResponse({ code: "invalid_request", message: z.prettifyError(result.error) }),
      400,
    );
  }
}
