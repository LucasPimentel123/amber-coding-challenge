import { describe, expect, it } from "vitest";
import {
  capacityForTurn,
  orderCapacity,
} from "../../../../../../src/modules/negotiations/domain/rules/capacity";
import {
  SUPPLIER_PROFILES,
  type Supplier,
} from "../../../../../../src/modules/negotiations/domain/rules/supplier-profiles";
import type { Turn } from "../../../../../../src/modules/negotiations/domain/types/negotiation";

function basket(...quantities: number[]) {
  return {
    currency: "USD",
    leadTime: "25 days",
    paymentTerms: "40/60",
    total: String(quantities.reduce((sum, quantity) => sum + quantity, 0)),
    lines: quantities.map((quantity, index) => ({
      lineId: index + 1,
      productVariantId: String(index),
      sku: `SKU-${index}`,
      quantity,
      unitPrice: "1",
      total: String(quantity),
    })),
  };
}

function opening({ supplier, quantity }: { supplier: Supplier; quantity: number }): Turn {
  return {
    id: `opening-${supplier}`,
    supplier,
    round: 1,
    strategy: "Check coverage.",
    message: "Can you supply the full order?",
    reply: {
      message: "See our quote.",
      offerId: `offer-${supplier}`,
      eligible: quantity === 100,
      offer: {
        ...basket(quantity),
        ineligibilityReasons: quantity === 100 ? [] : ["incomplete_basket"],
      },
    },
  };
}

function evaluate({
  supplier,
  round,
  previousUnits = 100,
  changed = false,
}: {
  supplier: Supplier;
  round: number;
  previousUnits?: number;
  changed?: boolean;
}) {
  const turn: Turn = {
    id: "pending",
    supplier,
    round,
    strategy: "Check price.",
    message: "Best price?",
    reply: null,
  };
  const turns =
    round === 1
      ? []
      : [
          opening({ supplier: 2, quantity: previousUnits }),
          opening({ supplier: 3, quantity: 100 }),
        ];
  return capacityForTurn({
    turn,
    state: {
      id: "negotiation",
      scenarioId: "scenario",
      status: "running",
      currentRound: round,
      maxRounds: 3,
      completedAt: null,
      failure: null,
      finishJustification: null,
      recommendation: null,
      buyerInstructions: null,
      baseline: basket(100),
      turns: [...turns, turn],
      suppliers: SUPPLIER_PROFILES.map(({ supplier, qualityRating }) => ({
        supplier,
        qualityRating,
        capacityPercent: changed && supplier === 2 ? 60 : 100,
        capacityChangedAt: changed && supplier === 2 ? new Date(0) : null,
      })),
    },
  });
}

it("rounds capacity down once across the entire basket", () => {
  expect(orderCapacity({ baseline: basket(1, 1), capacityPercent: 60 }).maxUnits).toBe(1);
  expect(orderCapacity({ baseline: basket(1, 2), capacityPercent: 60 }).maxUnits).toBe(1);
});

describe("capacityForTurn", () => {
  it.each([
    { supplier: 2, round: 1 },
    { supplier: 2, round: 3 },
    { supplier: 1, round: 2 },
    { supplier: 3, round: 2 },
  ] as const)("does not reduce Supplier $supplier's capacity in round $round", (input) => {
    const result = evaluate(input);
    expect(result.capacity.capacityPercent).toBe(100);
    expect(result.capacityChange).toBeUndefined();
  });

  it.each([2, 3])("keeps the persisted limit without repeating the change in round %i", (round) => {
    const result = evaluate({ supplier: 2, round, changed: true });
    expect(result.capacity.maxUnits).toBe(60);
    expect(result.capacityChange).toBeUndefined();
  });

  it.each([
    { previousUnits: 50, expected: [] },
    { previousUnits: 60, expected: [] },
    { previousUnits: 61, expected: ["offer-2"] },
    { previousUnits: 100, expected: ["offer-2"] },
  ])(
    "reassesses only Supplier 2's earlier offer of $previousUnits units",
    ({ previousUnits, expected }) => {
      const result = evaluate({ supplier: 2, round: 2, previousUnits });
      expect(result.capacity.maxUnits).toBe(60);
      expect(result.capacityChange).toEqual({
        capacityPercent: 60,
        incompatibleOfferIds: expected,
      });
    },
  );
});
