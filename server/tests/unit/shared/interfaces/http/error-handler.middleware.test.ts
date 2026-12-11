import { Hono } from "hono";
import { describe, expect, it, vi } from "vitest";
import { NotFoundException } from "../../../../../src/shared/exceptions/not-found.exception";
import { NotImplementedException } from "../../../../../src/shared/exceptions/not-implemented.exception";
import {
  handleError,
  handleNotFound,
} from "../../../../../src/shared/interfaces/http/error-handler.middleware";

function appThrowing(error: Error) {
  return new Hono()
    .get("/boom", () => {
      throw error;
    })
    .onError(handleError)
    .notFound(handleNotFound);
}

describe("handleError", () => {
  it("answers 404 with the message for a missing resource", async () => {
    const response = await appThrowing(new NotFoundException('Brand "acme" not found')).request(
      "/boom",
    );

    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({
      error: { code: "not_found", message: 'Brand "acme" not found' },
    });
  });

  it("answers 501 with the feature for a not implemented feature", async () => {
    const response = await appThrowing(new NotImplementedException("Listing brands")).request(
      "/boom",
    );

    expect(response.status).toBe(501);
    expect(await response.json()).toEqual({
      error: { code: "not_implemented", message: "Listing brands is not implemented yet" },
    });
  });

  it("answers 500 without leaking the message of an unexpected error", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});

    const response = await appThrowing(new Error("connection string with password")).request(
      "/boom",
    );

    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({
      error: { code: "internal_error", message: "Unexpected server error" },
    });
  });
});

describe("handleNotFound", () => {
  it("answers 404 with the error body", async () => {
    const response = await appThrowing(new Error()).request("/missing");

    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({
      error: { code: "not_found", message: "No route for GET /missing" },
    });
  });
});
