import BigNumber from "bignumber.js";
import { ConflictException } from "../../../../shared/exceptions/conflict.exception";
import {
  assessConstraints,
  compareOffers,
} from "../../../negotiations/domain/rules/recommendation";
import type { BasketLine } from "../../../negotiations/domain/types/negotiation";
import type { OrderSource, PurchaseOrderSnapshot } from "../types/purchase-order";

type ConfirmedOffer = OrderSource & { offerId: string };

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
  const { status, recommendation, turns } = negotiation;
  if (status !== "completed" || recommendation?.recommendedOfferId !== offerId) {
    throw new ConflictException("Confirm the current winning offer of a completed negotiation.");
  }
  const winner = turns.find((turn) => turn.reply?.offerId === offerId);
  if (!winner?.reply?.eligible) {
    throw new ConflictException("The winning offer is no longer available.");
  }
  const [offer] = compareOffers({ ...negotiation, turns: [winner] });
  const constraints = recommendation.mandatoryConstraints;
  if (assessConstraints({ offer, constraints }).ineligibilityReasons.length) {
    throw new ConflictException("The winning offer is no longer eligible.");
  }
  return winner.reply.offer;
}

type OrderLine = PurchaseOrderSnapshot["lines"][number];

export function requireUnchangedTerms({
  draft,
  current,
}: {
  draft: PurchaseOrderSnapshot;
  current: PurchaseOrderSnapshot;
}) {
  if (
    draft.supplierName !== current.supplierName ||
    draft.currency !== current.currency ||
    draft.leadTime !== current.leadTime ||
    draft.paymentTerms !== current.paymentTerms ||
    !new BigNumber(draft.total).eq(current.total) ||
    draft.lines.length !== current.lines.length ||
    !draft.lines.every((line, index) => sameLine({ draft: line, current: current.lines[index] }))
  ) {
    throw new ConflictException("The winning offer has changed. Review the negotiation again.");
  }
}

function sameLine({ draft, current }: { draft: OrderLine; current: OrderLine }) {
  return (
    draft.position === current.position &&
    draft.productVariantId === current.productVariantId &&
    draft.sku === current.sku &&
    draft.description === current.description &&
    draft.quantity === current.quantity &&
    new BigNumber(draft.unitPrice).eq(current.unitPrice) &&
    new BigNumber(draft.discountPercent ?? 0).eq(current.discountPercent ?? 0) &&
    new BigNumber(draft.total).eq(current.total)
  );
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
