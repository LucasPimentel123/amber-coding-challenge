import { Hono } from "hono";
import { describe, expect, it, vi } from "vitest";
import { LlmException } from "../../../../../src/shared/exceptions/llm.exception";
import { NotFoundException } from "../../../../../src/shared/exceptions/not-found.exception";
import { NotImplementedException } from "../../../../../src/shared/exceptions/not-implemented.exception";
import {
  UNREADABLE_FILE_REASONS,
  UnreadableFileException,
} from "../../../../../src/shared/exceptions/unreadable-file.exception";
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

  it.each([
    { reason: "not_configured", status: 503, code: "llm_unavailable" },
    { reason: "unavailable", status: 503, code: "llm_unavailable" },
    { reason: "incomplete", status: 502, code: "llm_failed" },
    { reason: "refused", status: 502, code: "llm_failed" },
    { reason: "invalid_output", status: 502, code: "llm_failed" },
  ] as const)("answers $status $code for an LLM failure ($reason)", async ({ reason, status, code }) => {
    vi.spyOn(console, "error").mockImplementation(() => {});

    const response = await appThrowing(
      new LlmException({ reason, message: "The LLM could not answer" }),
    ).request("/boom");

    expect(response.status).toBe(status);
    expect(await response.json()).toEqual({ error: { code, message: "The LLM could not answer" } });
  });

  it.each(UNREADABLE_FILE_REASONS)(
    "answers 422 with the reason's message for an unreadable file (%s)",
    async (reason) => {
      const response = await appThrowing(
        new UnreadableFileException({ reason, message: "The file is password-protected." }),
      ).request("/boom");

      expect(response.status).toBe(422);
      expect(await response.json()).toEqual({
        error: { code: "unreadable_file", message: "The file is password-protected." },
      });
    },
  );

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
