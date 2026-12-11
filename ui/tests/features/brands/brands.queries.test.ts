import { type Query, QueryClient } from "@tanstack/react-query";
import { describe, expect, it } from "vitest";

import { keepPreviousDataOfBrand } from "@/features/brands/brands.queries";
import { productKeys } from "@/features/products/products.queries";

function queryWithKey(queryKey: readonly unknown[]): Query<string, Error, string> {
  const queryClient = new QueryClient();
  return queryClient.getQueryCache().build(queryClient, { queryKey });
}

describe("keepPreviousDataOfBrand", () => {
  const keepValdenData = keepPreviousDataOfBrand("valden");

  it("keeps the previous data of the same brand while the next page loads", () => {
    const previous = queryWithKey(productKeys.list({ brandSlug: "valden", params: { page: 1 } }));

    expect(keepValdenData("page 1", previous)).toBe("page 1");
  });

  it("never shows another brand's data as a placeholder", () => {
    const previous = queryWithKey(productKeys.list({ brandSlug: "solenne", params: { page: 1 } }));

    expect(keepValdenData("solenne page 1", previous)).toBeUndefined();
  });

  it("has no placeholder for the first load", () => {
    expect(keepValdenData(undefined, undefined)).toBeUndefined();
  });
});
