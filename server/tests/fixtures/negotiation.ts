import {
  SUPPLIER_PROFILES,
  type Supplier,
} from "../../src/modules/negotiations/domain/rules/supplier-profiles";
import type {
  NegotiationState,
  Turn,
} from "../../src/modules/negotiations/domain/types/negotiation";

function basket({
  price,
  quantity,
  leadTime,
  paymentTerms,
}: {
  price: number;
  quantity: number;
  leadTime: string;
  paymentTerms: string;
}) {
  const total = String(price * quantity);
  return {
    currency: "USD",
    total,
    leadTime,
    paymentTerms,
    lines: [
      {
        lineId: 1,
        productVariantId: "shirt",
        sku: "SHIRT",
        unitPrice: String(price),
        quantity,
        total,
      },
    ],
  };
}

function turn({
  supplier,
  round,
  ...terms
}: Parameters<typeof basket>[0] & {
  supplier: Supplier;
  round: number;
}): Turn {
  const offerId = `s${supplier}-r${round}`;
  return {
    id: `request-${offerId}`,
    round,
    supplier,
    strategy: "Seek a firm offer for the full order.",
    message: "Please confirm your best terms for 100 shirts.",
    reply: {
      message:
        supplier === 2 && round === 2
          ? "We can now supply only 60% of the order."
          : "Here is our offer.",
      offerId,
      eligible: supplier !== 2,
      offer: {
        ...basket(terms),
        ineligibilityReasons: supplier === 2 ? ["insufficient_capacity"] : [],
      },
    },
  };
}

export function closedRounds({
  buyerInstructions,
}: {
  buyerInstructions: string | null;
}): NegotiationState {
  const original = { price: 100, quantity: 100, leadTime: "50 days", paymentTerms: "33/33/33" };
  const premium = { price: 115, quantity: 100, leadTime: "25 days", paymentTerms: "40/60" };
  const fast = { price: 105, quantity: 100, leadTime: "15 days", paymentTerms: "100% upfront" };
  const topQuality = { price: 130, quantity: 100, leadTime: "20 days", paymentTerms: "20/80" };
  return {
    id: "negotiation",
    scenarioId: "scenario",
    status: "running",
    currentRound: 2,
    maxRounds: 3,
    buyerInstructions,
    completedAt: null,
    recommendation: null,
    failure: null,
    finishJustification: "All suppliers confirmed their best terms.",
    baseline: basket(original),
    suppliers: SUPPLIER_PROFILES.map(({ supplier, qualityRating }) => ({
      supplier,
      qualityRating,
      capacityPercent: supplier === 2 ? 60 : 100,
      capacityChangedAt: supplier === 2 ? new Date(0) : null,
    })),
    turns: [
      turn({ supplier: 2, round: 1, ...premium }),
      turn({ supplier: 3, round: 1, ...fast, price: 110 }),
      turn({ supplier: 4, round: 1, ...topQuality, price: 135 }),
      turn({ supplier: 1, round: 2, ...original, price: 90 }),
      turn({ supplier: 2, round: 2, ...premium, quantity: 60 }),
      turn({ supplier: 3, round: 2, ...fast }),
      turn({ supplier: 4, round: 2, ...topQuality }),
    ],
  };
}
