import {
  type Basket,
  type Negotiation,
  type NegotiationCandidate,
  type NegotiationsPage,
  NEGOTIATIONS_PAGE_SIZE,
  type Supplier,
  type Turn,
  type Workspace,
} from "@/features/negotiations/negotiations.queries";

export const BASELINE_UNITS = 2400;

interface BasketInput {
  total?: string;
  leadTime?: string;
  paymentTerms?: string;
  quantity?: number;
}

export function aBasket({
  total = "48000.00",
  leadTime = "60 days",
  paymentTerms = "30/70",
  quantity = BASELINE_UNITS,
}: BasketInput = {}): Basket {
  return {
    currency: "USD",
    total,
    leadTime,
    paymentTerms,
    lines: [
      {
        lineId: 1,
        productVariantId: "7b2e2d4f-0000-4000-8000-000000000001",
        sku: "OPP027-FNV-28-30",
        quantity,
        unitPrice: "20",
        total,
      },
    ],
  };
}

interface TurnInput {
  supplier: Supplier;
  round: number;
  offer?: Required<Omit<BasketInput, "quantity">> & {
    quantity?: number;
    ineligibilityReasons?: string[];
  };
}

export function offerId({ supplier, round }: Pick<TurnInput, "supplier" | "round">) {
  return `offer-${supplier}-${round}`;
}

export function aTurn({ supplier, round, offer }: TurnInput): Turn {
  const turn = {
    id: `turn-${supplier}-${round}`,
    supplier,
    round,
    strategy: `Strategy for supplier ${supplier} in round ${round}`,
    message: `Request to supplier ${supplier} in round ${round}`,
  };
  if (!offer) return { ...turn, reply: null };

  const { ineligibilityReasons = [], ...basket } = offer;
  return {
    ...turn,
    reply: {
      message: `Reply from supplier ${supplier} in round ${round}`,
      offerId: offerId({ supplier, round }),
      eligible: ineligibilityReasons.length === 0,
      offer: {
        ...aBasket(basket),
        leadTime: offer.leadTime,
        paymentTerms: offer.paymentTerms,
        ineligibilityReasons,
      },
    },
  };
}

export function aNegotiation(overrides: Partial<Negotiation> = {}): Negotiation {
  return {
    id: "3f1d2c4b-0000-4000-8000-000000000001",
    status: "running",
    currentRound: 1,
    maxRounds: 3,
    failure: null,
    finishJustification: null,
    recommendation: null,
    completedAt: null,
    buyerInstructions: "Delivery within 30 days is a must.",
    turns: [],
    ...overrides,
  };
}

const roundOne = [
  aTurn({
    supplier: 2,
    round: 1,
    offer: {
      total: "55200.00",
      leadTime: "30 days",
      paymentTerms: "50/50",
      ineligibilityReasons: ["insufficient_capacity", "superseded"],
    },
  }),
  aTurn({
    supplier: 3,
    round: 1,
    offer: {
      total: "50400.00",
      leadTime: "20 days",
      paymentTerms: "100% upfront",
      ineligibilityReasons: ["superseded"],
    },
  }),
];

export const stopReason = "Supplier 3 reached its limit on payment terms.";

export function aCompletedNegotiation({ hasWinner = true }: { hasWinner?: boolean } = {}) {
  const turns = [
    ...roundOne,
    aTurn({
      supplier: 1,
      round: 2,
      offer: {
        total: "43200.00",
        leadTime: "50 days",
        paymentTerms: "33/33/33",
        ineligibilityReasons: ["deadline_not_met"],
      },
    }),
    aTurn({
      supplier: 2,
      round: 2,
      offer: {
        total: "32400.00",
        leadTime: "28 days",
        paymentTerms: "40/60",
        quantity: 1440,
        ineligibilityReasons: ["insufficient_capacity"],
      },
    }),
    aTurn({
      supplier: 3,
      round: 2,
      offer: {
        total: "48960.00",
        leadTime: "18 days",
        paymentTerms: "100% upfront",
        ineligibilityReasons: hasWinner ? [] : ["over_budget"],
      },
    }),
  ];
  const losers: Supplier[] = hasWinner ? [1, 2] : [1, 2, 3];
  return aNegotiation({
    status: "completed",
    currentRound: 2,
    completedAt: "2026-12-12T15:00:00.000Z",
    finishJustification: stopReason,
    turns,
    recommendation: {
      recommendedOfferId: hasWinner ? offerId({ supplier: 3, round: 2 }) : null,
      justification: hasWinner
        ? "Supplier 3 is the only one that delivers the full order within 30 days."
        : "Every offer breaks at least one of your requirements.",
      mandatoryConstraints: {
        maxLeadTimeDays: { value: 30, source: "Delivery within 30 days is a must" },
        maxTotalPrice: hasWinner ? null : { value: "48000", source: "no more than the quote" },
        maxUpfrontPaymentPercent: null,
        minQualityRating: null,
      },
      alternatives: losers.map((supplier) => ({
        offerId: offerId({ supplier, round: 2 }),
        explanation: `Why supplier ${supplier} was not selected.`,
      })),
    },
  });
}

export function aFailedNegotiation() {
  return aNegotiation({
    status: "failed",
    failure: "unavailable",
    currentRound: 2,
    turns: [...roundOne, aTurn({ supplier: 3, round: 2 })],
  });
}

export function aWorkspace(overrides: Partial<Workspace> = {}): Workspace {
  return {
    quotation: {
      id: "0b6f1c1e-4d1a-4f4e-9a57-3f0f8f1c2a01",
      fileName: "quotation_1.xlsx",
      supplierName: "Dongguan Everbright Textiles",
      confirmedAt: "2026-12-12T14:30:00.000Z",
    },
    scenarioId: "5c0f0b2d-0000-4000-8000-000000000001",
    baseline: aBasket(),
    suppliers: [
      { supplier: 1, qualityRating: 4 },
      { supplier: 2, qualityRating: 4.7 },
      { supplier: 3, qualityRating: 4 },
    ],
    negotiation: null,
    ...overrides,
  };
}

export function aCandidate(overrides: Partial<NegotiationCandidate> = {}): NegotiationCandidate {
  const { quotation, scenarioId } = aWorkspace();
  return {
    quotation,
    scenarioId,
    baseline: { currency: "USD", total: "48000.00", lineCount: 4, units: BASELINE_UNITS },
    negotiation: null,
    ...overrides,
  };
}

export function aNegotiationsPage(candidates: NegotiationCandidate[]): NegotiationsPage {
  return {
    data: candidates,
    pagination: {
      page: 1,
      pageSize: NEGOTIATIONS_PAGE_SIZE,
      total: candidates.length,
      totalPages: Math.ceil(candidates.length / NEGOTIATIONS_PAGE_SIZE),
    },
  };
}
