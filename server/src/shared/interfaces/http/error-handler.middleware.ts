import type { ErrorHandler, NotFoundHandler } from "hono";
import { HTTPException } from "hono/http-exception";
import { BusinessRuleException } from "../../exceptions/business-rule.exception";
import { ConflictException } from "../../exceptions/conflict.exception";
import { LlmException, type LlmFailureReason } from "../../exceptions/llm.exception";
import { NotFoundException } from "../../exceptions/not-found.exception";
import { NotImplementedException } from "../../exceptions/not-implemented.exception";
import { UnreadableFileException } from "../../exceptions/unreadable-file.exception";
import { errorResponse } from "./error-response";

function isLlmUnavailable(reason: LlmFailureReason): boolean {
  switch (reason) {
    case "not_configured":
    case "unavailable":
      return true;
    case "incomplete":
    case "refused":
    case "invalid_output":
      return false;
    default: {
      const _exhaustive: never = reason;
      return _exhaustive;
    }
  }
}

export const handleError: ErrorHandler = (error, c) => {
  if (error instanceof HTTPException && error.status === 400) {
    return c.json(
      errorResponse({ code: "invalid_request", message: "Malformed request body" }),
      400,
    );
  }
  if (error instanceof ConflictException) {
    return c.json(errorResponse({ code: "conflict", message: error.message }), 409);
  }
  if (error instanceof BusinessRuleException) {
    return c.json(errorResponse({ code: "business_rule", message: error.message }), 422);
  }
  if (error instanceof NotFoundException) {
    return c.json(errorResponse({ code: "not_found", message: error.message }), 404);
  }
  if (error instanceof NotImplementedException) {
    return c.json(errorResponse({ code: "not_implemented", message: error.message }), 501);
  }
  if (error instanceof UnreadableFileException) {
    return c.json(errorResponse({ code: "unreadable_file", message: error.message }), 422);
  }
  if (error instanceof LlmException) {
    console.error(error);
    if (isLlmUnavailable(error.reason)) {
      return c.json(errorResponse({ code: "llm_unavailable", message: error.message }), 503);
    }
    return c.json(errorResponse({ code: "llm_failed", message: error.message }), 502);
  }
  console.error(error);
  return c.json(errorResponse({ code: "internal_error", message: "Unexpected server error" }), 500);
};

export const handleNotFound: NotFoundHandler = (c) =>
  c.json(
    errorResponse({ code: "not_found", message: `No route for ${c.req.method} ${c.req.path}` }),
    404,
  );
