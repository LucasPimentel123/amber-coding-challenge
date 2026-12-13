import type { Supplier } from "../rules/supplier-profiles";
import type { Recommendation } from "../rules/recommendation";

export const NEGOTIATION_STATUSES = ["ready", "running", "completed", "failed"] as const;
export const MESSAGE_SENDERS = ["brand", "supplier"] as const;
export const MIN_ROUNDS = 2;
export const DEFAULT_MAX_ROUNDS = 3;

export type NegotiationStatus = (typeof NEGOTIATION_STATUSES)[number];
export type MessageSender = (typeof MESSAGE_SENDERS)[number];

export interface BasketLine {
  lineId: number;
  productVariantId: string;
  sku: string;
  quantity: number;
  unitPrice: string;
  total: string;
}

export interface Basket {
  currency: string;
  leadTime: string | null;
  paymentTerms: string | null;
  lines: BasketLine[];
  total: string;
}

export interface Offer extends Basket {
  leadTime: string;
  paymentTerms: string;
  ineligibilityReasons: string[];
}

export interface Participant {
  supplier: Supplier;
  qualityRating: number;
  capacityPercent: number;
  capacityChangedAt: Date | null;
}

export interface CapacityChange {
  capacityPercent: number;
  incompatibleOfferIds: string[];
}

export interface PrivateTerms {
  minimumPriceMultiplier: number;
  minimumLeadTimeDays: number;
  minimumPaymentTerms: string;
}

export interface BrandRequest {
  supplier: Supplier;
  strategy: string;
  message: string;
}

export interface SupplierReply {
  message: string;
  offer: Offer;
}

export interface Turn extends BrandRequest {
  id: string;
  round: number;
  reply: (SupplierReply & { offerId: string; eligible: boolean }) | null;
}

export interface NegotiationState {
  id: string;
  scenarioId: string;
  status: NegotiationStatus;
  completedAt: Date | null;
  currentRound: number;
  maxRounds: number;
  failure: string | null;
  finishJustification: string | null;
  recommendation: Recommendation | null;
  buyerInstructions: string | null;
  suppliers: Participant[];
  baseline: Basket;
  turns: Turn[];
}

export interface ConfirmedQuotation {
  id: string;
  fileName: string;
  supplierName: string | null;
  confirmedAt: Date;
}

export type NegotiationSummary = Pick<
  NegotiationState,
  "id" | "status" | "currentRound" | "maxRounds"
> & { recommendedOfferId: string | null };

export interface NegotiationCandidate {
  quotation: ConfirmedQuotation;
  scenarioId: string;
  baseline: Pick<Basket, "currency" | "total"> & { lineCount: number; units: number };
  negotiation: NegotiationSummary | null;
}

export interface NegotiationWorkspace {
  purchaseOrder?: { id: string; status: "draft" | "issued" };
  quotation: ConfirmedQuotation;
  scenarioId: string;
  baseline: Basket;
  suppliers: Pick<Participant, "supplier" | "qualityRating">[];
  negotiation: Omit<NegotiationState, "scenarioId" | "baseline" | "suppliers"> | null;
}
