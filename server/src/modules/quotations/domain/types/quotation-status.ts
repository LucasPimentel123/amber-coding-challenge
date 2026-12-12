export const QUOTATION_STATUSES = ["processing", "extracted", "failed"] as const;

export type QuotationStatus = (typeof QUOTATION_STATUSES)[number];
