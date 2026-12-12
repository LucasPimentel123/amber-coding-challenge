export const REVIEW_BLOCKER_CODES = [
  "missing_product",
  "duplicate_product",
  "missing_quantity",
  "invalid_quantity",
  "missing_unit_price",
  "invalid_unit_price",
  "invalid_discount",
  "missing_currency",
] as const;

export const REVIEW_WARNING_CODES = [
  "missing_supplier",
  "missing_quote_date",
  "missing_payment_terms",
  "missing_lead_time",
  "total_mismatch",
  "possible_skipped_row",
  "missing_scenario_item",
] as const;

export type ReviewBlockerCode = (typeof REVIEW_BLOCKER_CODES)[number];
export type ReviewWarningCode = (typeof REVIEW_WARNING_CODES)[number];

export interface ReviewItem<Code extends string> {
  code: Code;
  message: string;
  lineId: string | null;
}

export interface ScenarioReview {
  blockers: ReviewItem<ReviewBlockerCode>[];
  warnings: ReviewItem<ReviewWarningCode>[];
  total: string | null;
  lineTotals: Record<string, string | null>;
}

export interface ReviewedLine {
  id: string;
  position: number;
  quotedSku: string | null;
  productVariantId: string | null;
  productSku: string | null;
  quantity: string | null;
  unitPrice: string | null;
  discountPercent: string | null;
  discountRejected: boolean;
}

export interface ReviewedScenario {
  currency: string | null;
  paymentTerms: string | null;
  leadTime: string | null;
  quotedTotal: string | null;
  fileIssues: { code: string; message: string }[];
  lines: ReviewedLine[];
}

export interface ReviewedQuotation {
  supplierName: string | null;
  quotedOn: string | null;
}
