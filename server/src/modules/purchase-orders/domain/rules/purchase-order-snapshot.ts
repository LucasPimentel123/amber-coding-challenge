import { ConflictException } from "../../../../shared/exceptions/conflict.exception";
import {
  assessConstraints,
  compareOffers,
} from "../../../negotiations/domain/rules/recommendation";
import type { BasketLine, NegotiationStatus } from "../../../negotiations/domain/types/negotiation";
import type { OrderSource, PurchaseOrderSnapshot } from "../types/purchase-order";

type ConfirmedOffer = OrderSource & { offerId: string };

export function requireCurrentWinner({
  status,
  recommendedOfferId,
  offerId,
}: {
  status: NegotiationStatus;
  recommendedOfferId: string | null;
  offerId: string;
}) {
  if (status !== "completed" || recommendedOfferId !== offerId) {
    throw new ConflictException("Confirm the current winning offer of a completed negotiation.");
  }
}

export function purchaseOrderSnapshot(input: ConfirmedOffer): PurchaseOrderSnapshot {
  const { supplierName, lines } = input;
  const offer = requireEligibleWinner(input);
  if (!supplierName || !lines.length || lines.length !== offer.lines.length) {
    throw new ConflictException("The winning quotation is incomplete.");
  }
  return {
    supplierName,
    currency: offer.currency,
    leadTime: offer.leadTime,
    paymentTerms: offer.paymentTerms,
    total: offer.total,
    lines: offer.lines.map((line, index) => snapshotLine({ line, source: lines[index] })),
  };
}

function requireEligibleWinner({ negotiation, offerId }: ConfirmedOffer) {
  const { recommendation, turns } = negotiation;
  const winner = turns.find((turn) => turn.reply?.offerId === offerId);
  if (!recommendation || !winner?.reply?.eligible) {
    throw new ConflictException("The winning offer is no longer available.");
  }
  const [offer] = compareOffers({ ...negotiation, turns: [winner] });
  const constraints = recommendation.mandatoryConstraints;
  if (assessConstraints({ offer, constraints }).ineligibilityReasons.length) {
    throw new ConflictException("The winning offer is no longer eligible.");
  }
  return winner.reply.offer;
}

function snapshotLine({
  line,
  source,
}: {
  line: BasketLine;
  source: OrderSource["lines"][number];
}) {
  if (source.position !== line.lineId || !source.unitPrice) {
    throw new ConflictException("The winning quotation has an incomplete line.");
  }
  return {
    ...source,
    sku: source.sku ?? line.sku,
    unitPrice: source.unitPrice,
    productVariantId: line.productVariantId,
    quantity: line.quantity,
    total: line.total,
  };
}
