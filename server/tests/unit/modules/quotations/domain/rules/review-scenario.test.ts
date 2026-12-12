import { describe, expect, it } from "vitest";
import { reviewScenario } from "../../../../../../src/modules/quotations/domain/rules/review-scenario";
import type {
  ReviewedLine,
  ReviewedQuotation,
  ReviewedScenario,
} from "../../../../../../src/modules/quotations/domain/types/quotation-review";

const quotation: ReviewedQuotation = { supplierName: "Acme", quotedOn: "2026-01-01" };

function line(overrides: Partial<ReviewedLine> = {}): ReviewedLine {
  return {
    id: "line-1",
    position: 1,
    quotedSku: "ABC007-SRD-XS",
    productVariantId: "variant-1",
    productSku: "ABC007-SRD-XS",
    quantity: "350",
    unitPrice: "78.50",
    discountPercent: null,
    discountRejected: false,
    ...overrides,
  };
}

function scenario(overrides: Partial<ReviewedScenario> = {}): ReviewedScenario {
  return {
    currency: "USD",
    paymentTerms: "40/60",
    leadTime: "60 days",
    quotedTotal: null,
    fileIssues: [],
    lines: [line()],
    ...overrides,
  };
}

function codes(items: { code: string; lineId: string | null }[]) {
  return items.map(({ code, lineId }) => [code, lineId]);
}

describe("reviewScenario", () => {
  it("allows a complete scenario and totals its discounted lines in the currency's precision", () => {
    const review = reviewScenario({
      quotation,
      scenario: scenario({
        currency: "JPY",
        lines: [
          line(),
          line({ id: "line-2", position: 2, productVariantId: "variant-2", discountPercent: "10" }),
        ],
      }),
    });

    expect(review).toEqual({
      blockers: [],
      warnings: [],
      total: "52203",
      lineTotals: { "line-1": "27475", "line-2": "24728" },
    });
  });

  it("blocks lines without a product, a whole positive quantity or a positive price", () => {
    const review = reviewScenario({
      quotation,
      scenario: scenario({
        lines: [
          line({ id: "a", productVariantId: null, productSku: null }),
          line({ id: "b", productVariantId: "v-b", quantity: null, unitPrice: null }),
          line({ id: "c", productVariantId: "v-c", quantity: "2.5", unitPrice: "0" }),
        ],
      }),
    });

    expect(codes(review.blockers)).toEqual([
      ["missing_product", "a"],
      ["missing_quantity", "b"],
      ["missing_unit_price", "b"],
      ["invalid_quantity", "c"],
      ["invalid_unit_price", "c"],
    ]);
    expect(review.total).toBeNull();
    expect(review.lineTotals).toEqual({ a: "27475.00", b: null, c: null });
  });

  it("blocks the same catalog product on two lines and a missing currency", () => {
    const review = reviewScenario({
      quotation,
      scenario: scenario({
        currency: null,
        lines: [line({ id: "a" }), line({ id: "b", position: 2, quotedSku: "ABC007-SRD-S" })],
      }),
    });

    expect(codes(review.blockers)).toEqual([
      ["missing_currency", null],
      ["duplicate_product", "b"],
    ]);
    expect(review.blockers[1].message).toBe("ABC007-SRD-XS is already on line 1");
  });

  it("blocks a discount the file check rejected or outside 0 to below 100 percent", () => {
    const review = reviewScenario({
      quotation,
      scenario: scenario({
        lines: [
          line({ id: "rejected", discountRejected: true }),
          line({ id: "over", productVariantId: "v-over", discountPercent: "120" }),
          line({ id: "negative", productVariantId: "v-neg", discountPercent: "-5" }),
          line({ id: "full", productVariantId: "v-full", discountPercent: "100" }),
          line({ id: "missing", productVariantId: "v-missing", discountPercent: null }),
        ],
      }),
    });

    expect(codes(review.blockers)).toEqual([
      ["invalid_discount", "rejected"],
      ["invalid_discount", "over"],
      ["invalid_discount", "negative"],
      ["invalid_discount", "full"],
    ]);
    expect(review.lineTotals).toEqual({
      rejected: null,
      over: null,
      negative: null,
      full: null,
      missing: "27475.00",
    });
    expect(review.total).toBeNull();
  });

  it("warns about missing context, possibly missing items and a file total that differs", () => {
    const review = reviewScenario({
      quotation: { supplierName: null, quotedOn: null },
      scenario: scenario({
        paymentTerms: null,
        leadTime: null,
        quotedTotal: "27000",
        fileIssues: [
          { code: "possible_skipped_row", message: "Row 14 may contain a quoted item." },
          { code: "missing_scenario_item", message: 'SKU "X-1" is missing in this scenario.' },
          { code: "total_mismatch", message: "Quoted total differs." },
        ],
      }),
    });

    expect(review.blockers).toEqual([]);
    expect(codes(review.warnings)).toEqual([
      ["missing_supplier", null],
      ["missing_quote_date", null],
      ["missing_payment_terms", null],
      ["missing_lead_time", null],
      ["possible_skipped_row", null],
      ["missing_scenario_item", null],
      ["total_mismatch", null],
    ]);
    expect(review.warnings[4].message).toBe("Row 14 may contain a quoted item.");
    expect(review.warnings[6].message).toBe(
      "File total 27000.00 differs from the reviewed total 27475.00",
    );
  });
});
