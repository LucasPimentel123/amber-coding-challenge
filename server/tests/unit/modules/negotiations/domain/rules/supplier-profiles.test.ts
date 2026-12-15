import { expect, it } from "vitest";
import {
  SUPPLIER_PROFILES,
  supplierTerms,
} from "../../../../../../src/modules/negotiations/domain/rules/supplier-profiles";

it.each(SUPPLIER_PROFILES)("includes both price floor bounds for Supplier $supplier", (profile) => {
  const [min, max] = profile.priceFloorPercent;

  expect(supplierTerms({ profile, sample: 0 }).minimumPriceMultiplier).toBe(min / 100);
  expect(supplierTerms({ profile, sample: 0.9999 }).minimumPriceMultiplier).toBe(max / 100);
});

it("keeps Supplier 4 above every other supplier in quality and price floor", () => {
  const premium = SUPPLIER_PROFILES.find(({ supplier }) => supplier === 4);
  if (!premium) throw new Error("Missing Supplier 4");
  for (const profile of SUPPLIER_PROFILES) {
    if (profile === premium) continue;
    expect(premium.qualityRating).toBeGreaterThan(profile.qualityRating);
    expect(premium.priceFloorPercent[0]).toBeGreaterThan(profile.priceFloorPercent[1]);
  }
});
