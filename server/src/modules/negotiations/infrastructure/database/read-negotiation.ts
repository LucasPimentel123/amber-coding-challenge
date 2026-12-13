import { and, asc, eq, inArray } from "drizzle-orm";
import { NotFoundException } from "../../../../shared/exceptions/not-found.exception";
import type { Tx } from "../../../../shared/infrastructure/database";
import { productVariants } from "../../../catalog/infrastructure/database/catalog.schema";
import {
  quoteLines,
  quoteScenarios,
} from "../../../quotations/infrastructure/database/quotations.schema";
import type { NegotiationKey } from "../../domain/repositories/negotiation.repository.interface";
import { basketAmount, lineAmount, netPrice } from "../../domain/rules/offer";
import type { Basket, NegotiationState, Turn } from "../../domain/types/negotiation";
import {
  negotiationMessages,
  negotiations,
  negotiationSuppliers,
  offers,
} from "./negotiations.schema";

type Read = NegotiationKey & { tx: Tx };

export function byNegotiation({ brandId, id }: NegotiationKey) {
  return and(eq(negotiations.brandId, brandId), eq(negotiations.id, id));
}

export function participants({ brandId, id }: NegotiationKey) {
  return and(eq(negotiationSuppliers.brandId, brandId), eq(negotiationSuppliers.negotiationId, id));
}

export async function readNegotiation(input: Read): Promise<NegotiationState> {
  const { tx, brandId } = input;
  const [record] = await tx.select().from(negotiations).where(byNegotiation(input));
  if (!record) throw new NotFoundException("Negotiation not found");
  const suppliers = await tx
    .select({
      supplier: negotiationSuppliers.supplier,
      qualityRating: negotiationSuppliers.qualityRating,
      capacityPercent: negotiationSuppliers.capacityPercent,
      capacityChangedAt: negotiationSuppliers.capacityChangedAt,
    })
    .from(negotiationSuppliers)
    .where(participants(input))
    .orderBy(negotiationSuppliers.supplier)
    .for("share");
  const messages = await readMessages(input);
  const scenarioIds = [
    record.scenarioId,
    ...messages.flatMap((m) => (m.scenarioId ? [m.scenarioId] : [])),
  ];
  const baskets = await readBaskets({ tx, brandId, scenarioIds });
  const turns = messages
    .filter((m) => m.sender === "brand")
    .map((request): Turn => {
      const response = messages.find(
        (m) =>
          m.round === request.round && m.supplier === request.supplier && m.sender === "supplier",
      );
      return {
        id: request.id,
        round: request.round,
        supplier: request.supplier,
        strategy: required(request.strategy),
        message: request.content,
        reply: response ? readReply({ response, baskets }) : null,
      };
    });
  return {
    id: record.id,
    scenarioId: record.scenarioId,
    status: record.status,
    currentRound: record.currentRound,
    maxRounds: record.maxRounds,
    failure: record.failure,
    finishJustification: record.finishJustification,
    recommendation: record.recommendation && {
      ...record.recommendation,
      recommendedOfferId: record.recommendedOfferId,
    },
    completedAt: record.completedAt,
    buyerInstructions: record.buyerInstructions,
    baseline: required(baskets.get(record.scenarioId)),
    suppliers,
    turns,
  };
}

export function required<T>(value: T | null | undefined): T {
  if (value == null) throw new Error("Incomplete negotiation record");
  return value;
}

function readMessages({ tx, brandId, id }: Read) {
  return tx
    .select({
      id: negotiationMessages.id,
      supplier: negotiationSuppliers.supplier,
      round: negotiationMessages.round,
      sender: negotiationMessages.sender,
      strategy: negotiationMessages.strategy,
      content: negotiationMessages.content,
      offerId: offers.id,
      eligible: offers.eligible,
      reasons: offers.ineligibilityReasons,
      scenarioId: quoteScenarios.id,
    })
    .from(negotiationMessages)
    .innerJoin(
      negotiationSuppliers,
      eq(negotiationSuppliers.id, negotiationMessages.negotiationSupplierId),
    )
    .leftJoin(
      offers,
      and(eq(offers.brandId, brandId), eq(offers.messageId, negotiationMessages.id)),
    )
    .leftJoin(
      quoteScenarios,
      and(eq(quoteScenarios.brandId, brandId), eq(quoteScenarios.quoteId, offers.quoteId)),
    )
    .where(and(eq(negotiationMessages.brandId, brandId), participants({ brandId, id })))
    .orderBy(asc(negotiationMessages.round), asc(negotiationMessages.createdAt));
}

function readReply({
  response,
  baskets,
}: {
  response: Awaited<ReturnType<typeof readMessages>>[number];
  baskets: Map<string, Basket>;
}) {
  const basket = required(baskets.get(required(response.scenarioId)));
  return {
    message: response.content,
    offerId: required(response.offerId),
    eligible: required(response.eligible),
    offer: {
      ...basket,
      paymentTerms: required(basket.paymentTerms),
      leadTime: required(basket.leadTime),
      ineligibilityReasons: required(response.reasons),
    },
  };
}

export async function readBaskets({
  tx,
  brandId,
  scenarioIds,
}: {
  tx: Tx;
  brandId: string;
  scenarioIds: string[];
}) {
  const rows = await tx
    .select({ scenario: quoteScenarios, line: quoteLines, sku: productVariants.sku })
    .from(quoteScenarios)
    .innerJoin(
      quoteLines,
      and(eq(quoteLines.brandId, brandId), eq(quoteLines.scenarioId, quoteScenarios.id)),
    )
    .leftJoin(
      productVariants,
      and(
        eq(productVariants.brandId, brandId),
        eq(productVariants.id, quoteLines.productVariantId),
      ),
    )
    .where(and(eq(quoteScenarios.brandId, brandId), inArray(quoteScenarios.id, scenarioIds)))
    .orderBy(asc(quoteLines.position));
  const baskets = new Map<string, Basket>();
  for (const [id, group] of Map.groupBy(rows, (row) => row.scenario.id)) {
    const { scenario } = group[0];
    const currency = required(scenario.reviewedCurrency ?? scenario.currency);
    const lines = group.map(({ line, sku }) => {
      const quantity = Number(required(line.reviewedQuantity ?? line.quantity));
      const unitPrice = netPrice({
        price: required(line.reviewedUnitPrice ?? line.unitPrice),
        discount: line.reviewedDiscountPercent ?? line.discountPercent,
      });
      return {
        lineId: line.position,
        productVariantId: required(line.productVariantId),
        sku: required(sku),
        quantity,
        unitPrice,
        total: lineAmount({ unitPrice, quantity, currency }),
      };
    });
    baskets.set(id, {
      currency,
      lines,
      total: basketAmount({ currency, lines }),
      paymentTerms: scenario.reviewedPaymentTerms ?? scenario.paymentTerms,
      leadTime: scenario.reviewedLeadTime ?? scenario.leadTime,
    });
  }
  return baskets;
}
