import type {
  StoredLine,
  StoredQuotation,
  StoredScenario,
} from "../repositories/quotation.repository.interface";
import type { ReviewedLine, ReviewedQuotation, ReviewedScenario } from "../types/quotation-review";
import { reviewScenario } from "./review-scenario";

export function reviewQuotation(quotation: StoredQuotation) {
  const reviewed = reviewedQuotation(quotation);
  return {
    ...quotation,
    scenarios: quotation.scenarios.map((scenario) => ({
      ...scenario,
      review: reviewScenario({ quotation: reviewed, scenario: reviewedScenario(scenario) }),
    })),
  };
}

export function reviewedQuotation(quotation: StoredQuotation): ReviewedQuotation {
  return {
    supplierName: quotation.reviewedSupplierName ?? quotation.supplierName,
    quotedOn: quotation.quotedOn,
  };
}

export function reviewedScenario(scenario: StoredScenario): ReviewedScenario {
  return {
    currency: scenario.reviewedCurrency ?? scenario.currency,
    paymentTerms: scenario.reviewedPaymentTerms ?? scenario.paymentTerms,
    leadTime: scenario.reviewedLeadTime ?? scenario.leadTime,
    quotedTotal: scenario.quotedTotal,
    fileIssues: scenario.issues,
    lines: scenario.lines.map(reviewedLine),
  };
}

function reviewedLine(line: StoredLine): ReviewedLine {
  return {
    id: line.id,
    position: line.position,
    quotedSku: line.quotedSku,
    productVariantId: line.matchedVariant?.id ?? null,
    productSku: line.matchedVariant?.sku ?? null,
    quantity: line.reviewedQuantity ?? line.quantity,
    unitPrice: line.reviewedUnitPrice ?? line.unitPrice,
    discountPercent: line.reviewedDiscountPercent ?? line.discountPercent,
    discountRejected:
      line.reviewedDiscountPercent === null &&
      line.issues.some((issue) => issue.field === "discountPercent"),
  };
}
