import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { ConflictException } from "../../../../shared/exceptions/conflict.exception";
import { NotFoundException } from "../../../../shared/exceptions/not-found.exception";
import type { Tx } from "../../../../shared/infrastructure/database";
import type BrandScopedDatabase from "../../../../shared/infrastructure/database/brand-scoped-database";
import {
  quoteLines,
  quotes,
  quoteScenarios,
} from "../../../quotations/infrastructure/database/quotations.schema";
import type { PageRequest } from "../../../../shared/domain/types/page";
import type {
  NegotiationKey,
  RecordReply,
  SupplierKey,
  NegotiationRepository,
  StartNegotiation,
} from "../../domain/repositories/negotiation.repository.interface";
import { INSUFFICIENT_CAPACITY } from "../../domain/rules/capacity";
import type { Outcome } from "../../domain/rules/recommendation";
import {
  SUPPLIER_PROFILES,
  supplierName,
  supplierTerms,
} from "../../domain/rules/supplier-profiles";
import type {
  BrandRequest,
  CapacityChange,
  NegotiationWorkspace,
  SupplierReply,
} from "../../domain/types/negotiation";
import {
  negotiations,
  negotiationMessages,
  negotiationSuppliers,
  offers,
} from "./negotiations.schema";
import { byNegotiation, participants, readNegotiation } from "./read-negotiation";
import { readCandidates, readWorkspace } from "./read-workspace";

type OrderContext = { tx: Tx; brandId: string; negotiationId: string };

export interface NegotiationOrders {
  prepareDraft(input: OrderContext & { offerId: string }): Promise<void>;
  findOrderForNegotiation(input: OrderContext): Promise<NegotiationWorkspace["purchaseOrder"]>;
}

export default class DrizzleNegotiationRepository implements NegotiationRepository {
  constructor(
    private readonly database: BrandScopedDatabase,
    private readonly orders: NegotiationOrders,
  ) {}

  start({ brandId, scenarioId, buyerInstructions }: StartNegotiation) {
    return this.database.run({
      brandId,
      work: async (tx) => {
        await requireConfirmedScenario({ tx, brandId, scenarioId });
        const [created] = await tx
          .insert(negotiations)
          .values({ brandId, scenarioId, buyerInstructions })
          .onConflictDoNothing({ target: [negotiations.brandId, negotiations.scenarioId] })
          .returning({ id: negotiations.id, status: negotiations.status });
        if (!created) return existingNegotiation({ tx, brandId, scenarioId, buyerInstructions });

        const suppliers = SUPPLIER_PROFILES.map((profile) => ({
          brandId,
          negotiationId: created.id,
          ...supplierTerms({ profile, sample: Math.random() }),
        }));
        await tx.insert(negotiationSuppliers).values(suppliers);
        return created;
      },
    });
  }

  load(key: NegotiationKey) {
    return this.database.run({
      brandId: key.brandId,
      work: (tx) => readNegotiation({ ...key, tx }),
    });
  }

  listCandidates(input: PageRequest & { brandId: string }) {
    return this.database.run({
      brandId: input.brandId,
      work: (tx) => readCandidates({ ...input, tx }),
    });
  }

  findWorkspace(input: { brandId: string; quotationId: string }) {
    return this.database.run({
      brandId: input.brandId,
      work: async (tx) => {
        const workspace = await readWorkspace({ ...input, tx });
        if (!workspace.negotiation?.recommendation?.recommendedOfferId) return workspace;
        const purchaseOrder = await this.orders.findOrderForNegotiation({
          tx,
          brandId: input.brandId,
          negotiationId: workspace.negotiation.id,
        });
        return { ...workspace, purchaseOrder };
      },
    });
  }

  privateTerms(key: SupplierKey) {
    return this.database.run({
      brandId: key.brandId,
      work: async (tx) => {
        const { minimumPriceMultiplier, minimumLeadTimeDays, minimumPaymentTerms } =
          await findSupplier({ tx, ...key });
        return { minimumPriceMultiplier, minimumLeadTimeDays, minimumPaymentTerms };
      },
    });
  }

  listPending({ brandId }: { brandId: string }) {
    return this.database.run({
      brandId,
      work: async (tx) =>
        tx
          .select({ brandId: negotiations.brandId, id: negotiations.id })
          .from(negotiations)
          .where(
            and(
              eq(negotiations.brandId, brandId),
              inArray(negotiations.status, ["ready", "running"]),
            ),
          ),
    });
  }

  begin(key: NegotiationKey) {
    return this.database.run({
      brandId: key.brandId,
      work: async (tx) => {
        const [row] = await tx
          .update(negotiations)
          .set({ status: "running" })
          .where(and(byNegotiation(key), inArray(negotiations.status, ["ready", "running"])))
          .returning({ id: negotiations.id });
        return Boolean(row);
      },
    });
  }

  retry(key: NegotiationKey) {
    return this.database.run({
      brandId: key.brandId,
      work: async (tx) => {
        const [row] = await tx
          .update(negotiations)
          .set({ status: "ready", failure: null })
          .where(and(byNegotiation(key), eq(negotiations.status, "failed")))
          .returning({ id: negotiations.id });
        if (row) return;
        const [existing] = await tx
          .select({ id: negotiations.id })
          .from(negotiations)
          .where(byNegotiation(key));
        if (!existing) throw new NotFoundException("Negotiation not found");
        throw new ConflictException("Only a failed negotiation can be retried");
      },
    });
  }

  recordRequest(input: NegotiationKey & BrandRequest & { round: number }) {
    const { brandId, round, strategy, message } = input;
    return this.database.run({
      brandId,
      work: async (tx) => {
        const participant = await findSupplier({ tx, ...input });
        await tx.insert(negotiationMessages).values({
          brandId,
          negotiationSupplierId: participant.id,
          round,
          sender: "brand",
          strategy,
          content: message,
        });
        await tx.update(negotiations).set({ currentRound: round }).where(byNegotiation(input));
      },
    });
  }

  recordReply(input: RecordReply) {
    const { brandId, round, message, offer, capacityChange } = input;
    return this.database.run({
      brandId,
      work: async (tx) => {
        const participant = await findSupplier({ tx, ...input });
        const [reply] = await tx
          .insert(negotiationMessages)
          .values({
            brandId,
            negotiationSupplierId: participant.id,
            round,
            sender: "supplier",
            content: message,
          })
          .returning({ id: negotiationMessages.id });
        if (capacityChange) {
          await applyCapacityChange({ tx, brandId, participantId: participant.id, capacityChange });
        }
        const quoteId = await saveOfferQuote({ tx, ...input });
        await tx.insert(offers).values({
          brandId,
          messageId: reply.id,
          quoteId,
          ineligibilityReasons: offer.ineligibilityReasons,
        });
      },
    });
  }

  recordFinish(key: NegotiationKey & { justification: string }) {
    return this.database.run({
      brandId: key.brandId,
      work: async (tx) => {
        await tx
          .update(negotiations)
          .set({ finishJustification: key.justification })
          .where(and(byNegotiation(key), eq(negotiations.status, "running")));
      },
    });
  }

  complete(key: NegotiationKey & Outcome) {
    const { recommendedOfferId, ...recommendation } = key.recommendation;
    return this.database.run({
      brandId: key.brandId,
      work: async (tx) => {
        const [completed] = await tx
          .update(negotiations)
          .set({
            status: "completed",
            completedAt: sql`now()`,
            recommendedOfferId,
            recommendation,
          })
          .where(and(byNegotiation(key), eq(negotiations.status, "running")))
          .returning({ id: negotiations.id });
        if (!completed) return;
        for (const { offerId, ineligibilityReasons } of key.assessments) {
          await tx
            .update(offers)
            .set({ ineligibilityReasons })
            .where(and(eq(offers.brandId, key.brandId), eq(offers.id, offerId)));
        }
        if (recommendedOfferId) {
          await this.orders.prepareDraft({
            tx,
            brandId: key.brandId,
            negotiationId: key.id,
            offerId: recommendedOfferId,
          });
        }
      },
    });
  }

  fail(key: NegotiationKey & { reason: string }) {
    return this.database.run({
      brandId: key.brandId,
      work: async (tx) => {
        await tx
          .update(negotiations)
          .set({ status: "failed", failure: key.reason })
          .where(and(byNegotiation(key), eq(negotiations.status, "running")));
      },
    });
  }
}

async function applyCapacityChange({
  tx,
  brandId,
  participantId,
  capacityChange,
}: {
  tx: Tx;
  brandId: string;
  participantId: string;
  capacityChange: CapacityChange;
}) {
  const { capacityPercent, incompatibleOfferIds } = capacityChange;
  const [updated] = await tx
    .update(negotiationSuppliers)
    .set({ capacityPercent, capacityChangedAt: sql`now()` })
    .where(
      and(
        eq(negotiationSuppliers.brandId, brandId),
        eq(negotiationSuppliers.id, participantId),
        isNull(negotiationSuppliers.capacityChangedAt),
      ),
    )
    .returning({ id: negotiationSuppliers.id });
  if (!updated || !incompatibleOfferIds.length) return;
  await tx
    .update(offers)
    .set({
      ineligibilityReasons: sql`array_append(${offers.ineligibilityReasons}, ${INSUFFICIENT_CAPACITY}::text)`,
    })
    .where(and(eq(offers.brandId, brandId), inArray(offers.id, incompatibleOfferIds)));
}

async function findSupplier({ tx, ...key }: SupplierKey & { tx: Tx }) {
  const [participant] = await tx
    .select()
    .from(negotiationSuppliers)
    .where(and(participants(key), eq(negotiationSuppliers.supplier, key.supplier)));
  if (!participant) throw new NotFoundException("Negotiation supplier not found");
  return participant;
}

async function saveOfferQuote({
  tx,
  brandId,
  supplier,
  offer,
}: SupplierKey & SupplierReply & { tx: Tx }) {
  const [quote] = await tx
    .insert(quotes)
    .values({
      brandId,
      status: "negotiated",
      supplierName: supplierName({ supplier }),
    })
    .returning({ id: quotes.id });
  const [scenario] = await tx
    .insert(quoteScenarios)
    .values({
      brandId,
      quoteId: quote.id,
      position: 1,
      currency: offer.currency,
      leadTime: offer.leadTime,
      paymentTerms: offer.paymentTerms,
      quotedTotal: offer.total,
    })
    .returning({ id: quoteScenarios.id });
  await tx.insert(quoteLines).values(
    offer.lines.map((line) => ({
      brandId,
      scenarioId: scenario.id,
      position: line.lineId,
      quotedSku: line.sku,
      productVariantId: line.productVariantId,
      quantity: String(line.quantity),
      unitPrice: line.unitPrice,
      quotedTotal: line.total,
    })),
  );
  return quote.id;
}

async function requireConfirmedScenario({
  tx,
  brandId,
  scenarioId,
}: StartNegotiation & { tx: Tx }) {
  const [scenario] = await tx
    .select({ confirmedScenarioId: quotes.confirmedScenarioId })
    .from(quoteScenarios)
    .innerJoin(quotes, and(eq(quotes.brandId, brandId), eq(quotes.id, quoteScenarios.quoteId)))
    .where(and(eq(quoteScenarios.brandId, brandId), eq(quoteScenarios.id, scenarioId)));
  if (!scenario) throw new NotFoundException("Scenario not found");
  if (scenario.confirmedScenarioId !== scenarioId) {
    throw new ConflictException("Only a confirmed scenario can start a negotiation");
  }
}

async function existingNegotiation({
  tx,
  brandId,
  scenarioId,
  buyerInstructions,
}: StartNegotiation & { tx: Tx }) {
  const [existing] = await tx
    .select({
      id: negotiations.id,
      status: negotiations.status,
      instructions: negotiations.buyerInstructions,
    })
    .from(negotiations)
    .where(and(eq(negotiations.brandId, brandId), eq(negotiations.scenarioId, scenarioId)));
  if (!existing || existing.instructions !== (buyerInstructions ?? null)) {
    throw new ConflictException(
      "This scenario already has a negotiation with different instructions",
    );
  }
  return { id: existing.id, status: existing.status };
}
