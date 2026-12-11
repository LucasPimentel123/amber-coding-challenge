import { describe, expect, it } from "vitest";

import { pickDefaultBrand } from "@/features/brands/default-brand";

import { solenne, valden } from "../../support/catalog.fixtures";

describe("pickDefaultBrand", () => {
  it("picks the last brand used", () => {
    expect(pickDefaultBrand({ brands: [valden, solenne], lastBrandSlug: "solenne" })).toBe(solenne);
  });

  it("falls back to the first brand when none was used", () => {
    expect(pickDefaultBrand({ brands: [valden, solenne], lastBrandSlug: null })).toBe(valden);
  });

  it("falls back to the first brand when the last one no longer exists", () => {
    expect(pickDefaultBrand({ brands: [valden, solenne], lastBrandSlug: "removed-brand" })).toBe(
      valden,
    );
  });

  it("returns nothing when there are no brands", () => {
    expect(pickDefaultBrand({ brands: [], lastBrandSlug: "valden" })).toBeUndefined();
  });
});
