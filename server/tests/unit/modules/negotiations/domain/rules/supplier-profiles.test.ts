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
