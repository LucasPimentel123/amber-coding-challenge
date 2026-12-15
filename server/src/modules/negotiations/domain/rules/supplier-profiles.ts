export const BASELINE_SUPPLIER = 1;

export const SUPPLIER_PROFILES = [
  {
    supplier: BASELINE_SUPPLIER,
    qualityRating: 4.0,
    minimumLeadTimeDays: 50,
    minimumPaymentTerms: "33/33/33",
    priceFloorPercent: [82, 88],
  },
  {
    supplier: 2,
    qualityRating: 4.7,
    minimumLeadTimeDays: 25,
    minimumPaymentTerms: "40/60",
    priceFloorPercent: [108, 114],
  },
  {
    supplier: 3,
    qualityRating: 4.0,
    minimumLeadTimeDays: 15,
    minimumPaymentTerms: "100% upfront",
    priceFloorPercent: [95, 101],
  },
  {
    supplier: 4,
    qualityRating: 5,
    minimumLeadTimeDays: 15,
    minimumPaymentTerms: "20/80",
    priceFloorPercent: [120, 126],
  },
] as const;

type SupplierProfile = (typeof SUPPLIER_PROFILES)[number];
export type Supplier = SupplierProfile["supplier"];

export function supplierName({ supplier }: { supplier: Supplier }) {
  return `Supplier ${supplier}`;
}

export function supplierTerms({ profile, sample }: { profile: SupplierProfile; sample: number }) {
  const {
    priceFloorPercent: [min, max],
    ...terms
  } = profile;
  const percent = min + Math.floor(sample * (max - min + 1));
  return { ...terms, minimumPriceMultiplier: percent / 100 };
}
