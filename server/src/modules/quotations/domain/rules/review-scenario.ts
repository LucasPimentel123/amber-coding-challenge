import BigNumber from "bignumber.js";
import type {
  ReviewBlockerCode,
  ReviewedLine,
  ReviewedQuotation,
  ReviewedScenario,
  ReviewItem,
  ReviewWarningCode,
  ScenarioReview,
} from "../types/quotation-review";
import { currencyFractionDigits } from "./currency-digits";

const PERCENT_SCALE = 2;
const MAX_DISCOUNT_PERCENT = 100;
const FILE_WARNING_CODES = new Set<string>(["possible_skipped_row", "missing_scenario_item"]);

type Blocker = ReviewItem<ReviewBlockerCode>;
type Warning = ReviewItem<ReviewWarningCode>;

export function reviewScenario({
  quotation,
  scenario,
}: {
  quotation: ReviewedQuotation;
  scenario: ReviewedScenario;
}): ScenarioReview {
  const digits = currencyFractionDigits(scenario);
  const blockers = [...scenarioBlockers(scenario), ...lineBlockers(scenario.lines)];
  const lineTotals: Record<string, string | null> = {};
  let total: BigNumber | null = new BigNumber(0);
  for (const line of scenario.lines) {
    const lineTotal = calculateLineTotal(line);
    lineTotals[line.id] = lineTotal?.toFixed(digits) ?? null;
    total = lineTotal && total ? total.plus(lineTotal.toFixed(digits)) : null;
  }
  const reviewedTotal = total?.toFixed(digits) ?? null;
  return {
    blockers,
    warnings: [
      ...quotationWarnings(quotation),
      ...termWarnings(scenario),
      ...fileWarnings(scenario),
      ...totalWarnings({ scenario, total: reviewedTotal, digits }),
    ],
    total: reviewedTotal,
    lineTotals,
  };
}

function scenarioBlockers(scenario: ReviewedScenario): Blocker[] {
  if (scenario.currency) return [];
  return [{ code: "missing_currency", message: "Choose the currency", lineId: null }];
}

function lineBlockers(lines: ReviewedLine[]): Blocker[] {
  const firstLineByVariant = new Map<string, ReviewedLine>();
  const blockers: Blocker[] = [];
  for (const line of lines) {
    const blocker = (code: ReviewBlockerCode, message: string) =>
      blockers.push({ code, message, lineId: line.id });
    const label = lineLabel(line);
    if (line.productVariantId === null) {
      blocker("missing_product", `Choose the catalog product for ${label}`);
    } else {
      const first = firstLineByVariant.get(line.productVariantId);
      if (first) {
        blocker(
          "duplicate_product",
          `${line.productSku ?? label} is already on line ${first.position}`,
        );
      } else {
        firstLineByVariant.set(line.productVariantId, line);
      }
    }
    if (line.quantity === null) {
      blocker("missing_quantity", `Add the quantity for ${label}`);
    } else if (!isPositiveWholeNumber(line.quantity)) {
      blocker("invalid_quantity", `Quantity for ${label} must be a whole number above zero`);
    }
    if (line.unitPrice === null) {
      blocker("missing_unit_price", `Add the unit price for ${label}`);
    } else if (!isPositive(line.unitPrice)) {
      blocker("invalid_unit_price", `Unit price for ${label} must be above zero`);
    }
    if (!hasValidDiscount(line)) {
      blocker(
        "invalid_discount",
        `Discount for ${label} must be from 0 to below ${MAX_DISCOUNT_PERCENT}%`,
      );
    }
  }
  return blockers;
}

function quotationWarnings(quotation: ReviewedQuotation): Warning[] {
  const warnings: Warning[] = [];
  if (!quotation.supplierName) {
    warnings.push({ code: "missing_supplier", message: "Supplier name is missing", lineId: null });
  }
  if (!quotation.quotedOn) {
    warnings.push({ code: "missing_quote_date", message: "Quote date is missing", lineId: null });
  }
  return warnings;
}

function termWarnings(scenario: ReviewedScenario): Warning[] {
  const warnings: Warning[] = [];
  if (!scenario.paymentTerms) {
    warnings.push({
      code: "missing_payment_terms",
      message: "Payment terms are missing",
      lineId: null,
    });
  }
  if (!scenario.leadTime) {
    warnings.push({ code: "missing_lead_time", message: "Lead time is missing", lineId: null });
  }
  return warnings;
}

function fileWarnings(scenario: ReviewedScenario): Warning[] {
  return scenario.fileIssues
    .filter((issue): issue is { code: ReviewWarningCode; message: string } =>
      FILE_WARNING_CODES.has(issue.code),
    )
    .map(({ code, message }) => ({ code, message, lineId: null }));
}

function totalWarnings({
  scenario,
  total,
  digits,
}: {
  scenario: ReviewedScenario;
  total: string | null;
  digits: number;
}): Warning[] {
  if (scenario.quotedTotal === null || total === null) return [];
  const fileTotal = new BigNumber(scenario.quotedTotal).toFixed(digits);
  if (fileTotal === total) return [];
  return [
    {
      code: "total_mismatch",
      message: `File total ${fileTotal} differs from the reviewed total ${total}`,
      lineId: null,
    },
  ];
}

function calculateLineTotal(line: ReviewedLine): BigNumber | null {
  if (line.quantity === null || line.unitPrice === null) return null;
  if (!isPositiveWholeNumber(line.quantity) || !isPositive(line.unitPrice)) return null;
  if (!hasValidDiscount(line)) return null;
  const discount = new BigNumber(line.discountPercent ?? 0).shiftedBy(-PERCENT_SCALE);
  return new BigNumber(line.quantity).times(line.unitPrice).times(new BigNumber(1).minus(discount));
}

function hasValidDiscount(line: ReviewedLine) {
  if (line.discountRejected) return false;
  if (line.discountPercent === null) return true;
  const discount = new BigNumber(line.discountPercent);
  return discount.gte(0) && discount.lt(MAX_DISCOUNT_PERCENT);
}

function lineLabel(line: ReviewedLine) {
  return line.quotedSku ?? `line ${line.position}`;
}

function isPositive(value: string) {
  return new BigNumber(value).gt(0);
}

function isPositiveWholeNumber(value: string) {
  const number = new BigNumber(value);
  return number.isInteger() && number.gt(0);
}
