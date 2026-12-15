import {
  BASELINE_SUPPLIER,
  SUPPLIER_PROFILES,
  supplierTerms,
} from "../../../../../src/modules/negotiations/domain/rules/supplier-profiles";
import type {
  BrandRequest,
  NegotiationState,
} from "../../../../../src/modules/negotiations/domain/types/negotiation";

export const openingSuppliers = SUPPLIER_PROFILES.map(({ supplier }) => supplier).filter(
  (supplier) => supplier !== BASELINE_SUPPLIER,
);

export const openingCases = [
  {
    buyerInstructions: "Delivery within 30 days is mandatory.",
    objective: "Ask for an explicit commitment to deliver within 30 days.",
  },
  {
    buyerInstructions: "Prioritize speed over cost.",
    objective: "Seek the earliest feasible delivery without inventing a mandatory deadline.",
  },
];

export function openingNegotiation({
  buyerInstructions,
}: {
  buyerInstructions: string;
}): NegotiationState {
  return {
    id: "demo",
    scenarioId: "demo",
    status: "running",
    buyerInstructions,
    completedAt: null,
    currentRound: 1,
    maxRounds: 3,
    failure: null,
    finishJustification: null,
    recommendation: null,
    turns: [],
    suppliers: SUPPLIER_PROFILES.map(({ supplier, qualityRating }) => ({
      supplier,
      qualityRating,
      capacityPercent: 100,
      capacityChangedAt: null,
    })),
    baseline: {
      currency: "USD",
      leadTime: "50 days",
      paymentTerms: "33/33/33",
      total: "10000.00",
      lines: [
        {
          lineId: 1,
          productVariantId: "demo",
          sku: "SHIRT-BLK-M",
          quantity: 100,
          unitPrice: "100",
          total: "10000.00",
        },
      ],
    },
  };
}

export function recordOpeningTurn({
  state,
  request,
}: {
  state: NegotiationState;
  request: BrandRequest;
}) {
  const turn = { ...request, round: state.currentRound, id: "opening", reply: null };
  state.turns.push(turn);
  return turn;
}

export function openingTerms({ supplier }: BrandRequest) {
  const profile = SUPPLIER_PROFILES.find((item) => item.supplier === supplier);
  if (!profile) throw new Error(`Missing profile for Supplier ${supplier}`);
  return supplierTerms({ profile, sample: 0.5 });
}
