import { describe, expect, it } from "vitest";

import { ApiError } from "@/lib/api/client";
import { shouldRetry } from "@/lib/query-client";

describe("shouldRetry", () => {
  it("retries network failures and gateway errors a limited number of times", () => {
    expect(shouldRetry(0, new TypeError("Failed to fetch"))).toBe(true);
    expect(
      shouldRetry(
        1,
        new ApiError({ status: 503, code: "unknown", message: "Service unavailable" }),
      ),
    ).toBe(true);
    expect(shouldRetry(2, new TypeError("Failed to fetch"))).toBe(false);
  });

  it.each([400, 404, 500, 501])("does not retry a %i response", (status) => {
    expect(shouldRetry(0, new ApiError({ status, code: "unknown", message: "error" }))).toBe(false);
  });
});
