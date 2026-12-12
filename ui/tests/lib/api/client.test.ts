import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";

import { api, ApiError, describeError, request } from "@/lib/api/client";

import { valden } from "../../support/catalog.fixtures";
import { apiErrorResponse, brandsHandler } from "../../support/catalog.handlers";
import { server } from "../../support/server";

describe("request", () => {
  it("returns the body of a successful response", async () => {
    server.use(brandsHandler([valden]));

    await expect(request(api.brands.$get())).resolves.toEqual({ data: [valden] });
  });

  it.each([
    { status: 501, code: "not_implemented", message: "Listing brands is not implemented yet" },
    { status: 422, code: "unreadable_file", message: "The file is password-protected." },
    { status: 503, code: "llm_unavailable", message: "LLM is unavailable" },
    { status: 502, code: "llm_failed", message: "LLM returned invalid output" },
  ])("preserves the status, code and message for $code", async (response) => {
    server.use(http.get("*/api/brands", () => apiErrorResponse(response)));

    const error = await request(api.brands.$get()).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject(response);
  });

  it("throws an ApiError with an unknown code when the error body is not the API's", async () => {
    server.use(http.get("*/api/brands", () => new HttpResponse("Bad gateway", { status: 502 })));

    await expect(request(api.brands.$get())).rejects.toMatchObject({
      status: 502,
      code: "unknown",
    });
  });

  it("does not trust an error body with a code the API doesn't define", async () => {
    server.use(
      http.get("*/api/brands", () =>
        apiErrorResponse({ status: 418, code: "teapot", message: "I'm a teapot" }),
      ),
    );

    await expect(request(api.brands.$get())).rejects.toMatchObject({
      status: 418,
      code: "unknown",
    });
  });
});

describe("describeError", () => {
  it("shows the API's message", () => {
    expect(
      describeError(new ApiError({ status: 501, code: "not_implemented", message: "Not yet" })),
    ).toBe("Not yet");
  });

  it("hides the details of any other error", () => {
    expect(describeError(new TypeError("Failed to fetch"))).toBe(
      "Check your connection and try again.",
    );
  });
});
