import type { ErrorHandler, NotFoundHandler } from "hono";
import { NotFoundException } from "../../exceptions/not-found.exception";
import { NotImplementedException } from "../../exceptions/not-implemented.exception";
import { errorResponse } from "./error-response";

export const handleError: ErrorHandler = (error, c) => {
  if (error instanceof NotFoundException) {
    return c.json(errorResponse({ code: "not_found", message: error.message }), 404);
  }
  if (error instanceof NotImplementedException) {
    return c.json(errorResponse({ code: "not_implemented", message: error.message }), 501);
  }
  console.error(error);
  return c.json(errorResponse({ code: "internal_error", message: "Unexpected server error" }), 500);
};

export const handleNotFound: NotFoundHandler = (c) =>
  c.json(
    errorResponse({ code: "not_found", message: `No route for ${c.req.method} ${c.req.path}` }),
    404,
  );
