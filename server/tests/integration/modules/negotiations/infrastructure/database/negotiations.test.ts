import { and, asc, eq } from "drizzle-orm";
import { expect, it } from "vitest";
import DrizzleNegotiationRepository from "../../../../../../src/modules/negotiations/infrastructure/database/negotiation.repository";
import { createPurchaseOrdersModule } from "../../../../../../src/modules/purchase-orders/purchase-orders.module";
import { ConflictException } from "../../../../../../src/shared/exceptions/conflict.exception";
import { NotFoundException } from "../../../../../../src/shared/exceptions/not-found.exception";
import { db } from "../../../../../../src/shared/infrastructure/database";
import BrandScopedDatabase from "../../../../../../src/shared/infrastructure/database/brand-scoped-database";
import {
  negotiationMessages,
  negotiations,
  negotiationSuppliers,
  offers,
  quotes,
} from "../../../../../../src/shared/infrastructure/database/schema";
import { createBrand } from "../../../../__factories__/catalog.factories";
import { createQuote, createQuoteScenario } from "../../../../__factories__/quotations.factories";

const scoped = new BrandScopedDatabase(db);
const repository = new DrizzleNegotiationRepository(
  scoped,
  createPurchaseOrdersModule().negotiationOrders,
);

async function confirmedBasket() {
  const { id: brandId } = await createBrand();
  const { id: quoteId } = await createQuote({ brandId, status: "extracted" });
  const { id: scenarioId } = await createQuoteScenario({ brandId, quoteId, currency: "USD" });
  await db
    .update(quotes)
    .set({ confirmedScenarioId: scenarioId, confirmedAt: new Date() })
    .where(eq(quotes.id, quoteId));
  return { brandId, quoteId, scenarioId };
}

it("only starts from the confirmed scenario of the active brand", async () => {
  const { brandId, quoteId, scenarioId } = await confirmedBasket();
  const other = await createQuoteScenario({ brandId, quoteId, position: 2 });
  const foreign = await createBrand();
  await expect(repository.start({ brandId, scenarioId: other.id })).rejects.toThrow(
    ConflictException,
  );
  await expect(repository.start({ brandId: foreign.id, scenarioId })).rejects.toThrow(
    NotFoundException,
  );
  expect(await db.select().from(negotiations)).toHaveLength(0);
});

it("starts once, preserving the buyer note and the sampled supplier profiles across retries", async () => {
  const { brandId, scenarioId } = await confirmedBasket();
  const input = { brandId, scenarioId, buyerInstructions: "Deliver within 30 days" };
  const [first, second] = await Promise.all([repository.start(input), repository.start(input)]);
  expect(first).toEqual(second);
  expect(await db.select().from(negotiations)).toEqual([
    expect.objectContaining({ ...input, ...first, currentRound: 1, maxRounds: 3, status: "ready" }),
  ]);
  const profiles = () =>
    db.select().from(negotiationSuppliers).orderBy(asc(negotiationSuppliers.supplier));
  const saved = await profiles();
  expect(saved).toMatchObject([
    { supplier: 1, qualityRating: 4, minimumLeadTimeDays: 50, minimumPaymentTerms: "33/33/33" },
    { supplier: 2, qualityRating: 4.7, minimumLeadTimeDays: 25, minimumPaymentTerms: "40/60" },
    { supplier: 3, qualityRating: 4, minimumLeadTimeDays: 15, minimumPaymentTerms: "100% upfront" },
    { supplier: 4, qualityRating: 5, minimumLeadTimeDays: 15, minimumPaymentTerms: "20/80" },
  ]);
  expect(saved.every((row) => row.capacityPercent === 100)).toBe(true);
  expect(saved[0].minimumPriceMultiplier).toBeLessThan(saved[2].minimumPriceMultiplier);
  expect(saved[2].minimumPriceMultiplier).toBeLessThan(saved[1].minimumPriceMultiplier);
  expect(saved[1].minimumPriceMultiplier).toBeLessThan(saved[3].minimumPriceMultiplier);
  expect(await repository.start(input)).toEqual(first);
  await expect(repository.start({ ...input, buyerInstructions: "Lowest cost" })).rejects.toThrow(
    ConflictException,
  );
  expect(await profiles()).toEqual(saved);
});

async function conversation() {
  const { brandId, scenarioId } = await confirmedBasket();
  const { id } = await repository.start({ brandId, scenarioId });
  const [supplier] = await db
    .select()
    .from(negotiationSuppliers)
    .where(and(eq(negotiationSuppliers.negotiationId, id), eq(negotiationSuppliers.supplier, 2)));
  const [message] = await db
    .insert(negotiationMessages)
    .values({
      brandId,
      negotiationSupplierId: supplier.id,
      sender: "supplier",
      round: 1,
      content: "We can deliver in 28 days.",
    })
    .returning();
  const [quote] = await db.insert(quotes).values({ brandId, status: "negotiated" }).returning();
  await createQuoteScenario({ brandId, quoteId: quote.id, leadTime: "28 days" });
  return { brandId, messageId: message.id, quoteId: quote.id };
}

it("retains the original offer and message when eligibility changes", async () => {
  const input = await conversation();
  const [offer] = await db
    .insert(offers)
    .values({ ...input, ineligibilityReasons: [] })
    .returning();
  expect(offer.eligible).toBe(true);
  await db
    .update(offers)
    .set({ ineligibilityReasons: ["insufficient_capacity"] })
    .where(eq(offers.id, offer.id));
  const [saved] = await db.select().from(offers).where(eq(offers.id, offer.id));
  expect(saved).toMatchObject({
    ...input,
    eligible: false,
    ineligibilityReasons: ["insufficient_capacity"],
  });
  const [other] = await db
    .insert(quotes)
    .values({ brandId: input.brandId, status: "negotiated" })
    .returning();
  await expect(
    db.insert(offers).values({ ...input, quoteId: other.id, ineligibilityReasons: [] }),
  ).rejects.toMatchObject({ cause: { constraint_name: "offers_brand_message_key" } });
});

it("isolates all negotiation records and prevents a cross-brand quote reference", async () => {
  const active = await conversation();
  const other = await conversation();
  await db.insert(offers).values({ ...active, ineligibilityReasons: [] });
  await expect(
    db.insert(offers).values({ ...other, quoteId: active.quoteId, ineligibilityReasons: [] }),
  ).rejects.toMatchObject({ cause: { constraint_name: "offers_quote_fk" } });
  await db.insert(offers).values({ ...other, ineligibilityReasons: [] });

  await scoped.run({
    brandId: active.brandId,
    work: async (tx) => {
      for (const table of [negotiations, negotiationSuppliers, negotiationMessages, offers]) {
        const rows = await tx.select({ brandId: table.brandId }).from(table);
        expect(rows.length).toBeGreaterThan(0);
        expect(rows.every(({ brandId }) => brandId === active.brandId)).toBe(true);
      }
    },
  });
});
