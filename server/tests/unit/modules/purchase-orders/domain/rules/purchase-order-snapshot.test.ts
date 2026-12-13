import { expect, it } from "vitest";
import {
  purchaseOrderSnapshot,
  requireUnchangedTerms,
} from "../../../../../../src/modules/purchase-orders/domain/rules/purchase-order-snapshot";
import type { PurchaseOrderSnapshot } from "../../../../../../src/modules/purchase-orders/domain/types/purchase-order";
import { ConflictException } from "../../../../../../src/shared/exceptions/conflict.exception";
import { closedRounds } from "../../../../../fixtures/negotiation";

const line = {
  position: 1,
  productVariantId: "shirt",
  sku: "SHIRT",
  description: "Shirt",
  quantity: 2,
  unitPrice: "10.10",
  discountPercent: null,
  total: "20.20",
};

const draft: PurchaseOrderSnapshot = {
  supplierName: "Supplier 1",
  currency: "USD",
  leadTime: "50 days",
  paymentTerms: "33/33/33",
  total: line.total,
  lines: [line],
};

it("accepts equivalent decimal representations of prices and totals", () => {
  const current = {
    ...draft,
    total: "20.2",
    lines: [{ ...line, unitPrice: "10.1", total: "20.2" }],
  };
  expect(() => requireUnchangedTerms({ draft, current })).not.toThrow();
});

it("treats an absent discount and an explicit zero discount as equivalent", () => {
  const current = { ...draft, lines: [{ ...line, discountPercent: "0" }] };
  expect(() => requireUnchangedTerms({ draft, current })).not.toThrow();
});

it("rejects an extra line even when every original line still matches", () => {
  const current = { ...draft, lines: [line, { ...line, position: 2 }] };
  expect(() => requireUnchangedTerms({ draft, current })).toThrow(ConflictException);
});

it("rejects a unit price change that rounds to the same line total", () => {
  const current = { ...draft, lines: [{ ...line, unitPrice: "10.1001" }] };
  expect(() => requireUnchangedTerms({ draft, current })).toThrow(ConflictException);
});

it.each([
  { status: "running", offerId: "s1-r2" },
  { status: "completed", offerId: "s3-r2" },
] as const)(
  "rejects $offerId when the negotiation is $status and recommends s1-r2",
  ({ status, offerId }) => {
    const negotiation = closedRounds({ buyerInstructions: null });
    negotiation.status = status;
    negotiation.recommendation = {
      recommendedOfferId: "s1-r2",
      justification: "Lowest total.",
      mandatoryConstraints: {
        maxLeadTimeDays: null,
        maxTotalPrice: null,
        maxUpfrontPaymentPercent: null,
        minQualityRating: null,
      },
      alternatives: [],
    };
    const source = { negotiation, offerId, supplierName: draft.supplierName, lines: draft.lines };
    expect(() => purchaseOrderSnapshot(source)).toThrow(
      "Confirm the current winning offer of a completed negotiation.",
    );
  },
);
