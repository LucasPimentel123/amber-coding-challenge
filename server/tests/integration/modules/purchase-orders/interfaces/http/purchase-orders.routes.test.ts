import { and, eq, sql } from "drizzle-orm";
import { expect, it } from "vitest";
import { db } from "../../../../../../src/shared/infrastructure/database";
import BrandScopedDatabase from "../../../../../../src/shared/infrastructure/database/brand-scoped-database";
import {
  negotiations,
  negotiationSuppliers,
  offers,
  productVariants,
  purchaseOrderLines,
  purchaseOrders,
  quoteLines,
  quotes,
  quoteScenarios,
} from "../../../../../../src/shared/infrastructure/database/schema";
import {
  createBrand,
  createProduct,
  createVariant,
} from "../../../../__factories__/catalog.factories";
import { createQuoteLine } from "../../../../__factories__/quotations.factories";
import {
  finish,
  recommend,
  round,
  setupNegotiation,
} from "../../../../__factories__/negotiations.factories";

async function completedNegotiation() {
  const { start, drained, key, repository, request, slug } = await setupNegotiation([
    ...round(1, [2, 3]),
    ...round(2, [1, 2, 3]),
    finish,
    recommend(3, 40),
  ]);
  const { data } = await start({ buyerInstructions: "Deliver within 40 days." });
  await drained();
  const negotiation = await repository.load({ brandId: key.brandId, id: data.id });
  const offerId = negotiation.recommendation?.recommendedOfferId;
  const winner = negotiation.turns.find((turn) => turn.reply?.offerId === offerId)?.reply;
  const previous = negotiation.turns.find((turn) => turn.supplier === 3 && turn.round === 1)?.reply;
  if (!offerId || !winner || !previous) throw new Error("Missing negotiated offers");
  const confirmation = { negotiationId: negotiation.id, offerId };
  const issue = (body: unknown = confirmation, brandSlug = slug) =>
    request(`/api/brands/${brandSlug}/purchase-orders`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
  const [scenario] = await db
    .select({ id: quoteScenarios.id, quoteId: quoteScenarios.quoteId })
    .from(quoteScenarios)
    .innerJoin(offers, eq(offers.quoteId, quoteScenarios.quoteId))
    .where(eq(offers.id, offerId));
  return {
    issue,
    confirmation,
    scenario,
    previous,
    offer: winner.offer,
    brandId: key.brandId,
    baselineId: key.scenarioId,
  };
}

async function expectNoOrders() {
  expect(await db.select().from(purchaseOrders)).toHaveLength(0);
  expect(await db.select().from(purchaseOrderLines)).toHaveLength(0);
}

it("serializes simultaneous confirmations and returns the same receipt on retry", async () => {
  const { issue, confirmation, previous } = await completedNegotiation();
  const results = await Promise.all([issue(), issue(), issue()]);
  expect(results.map(({ status }) => status).sort()).toEqual([200, 200, 201]);
  const receipt = results[0].data;
  expect(receipt).toMatchObject({
    ...confirmation,
    status: "issued",
    issuedAt: expect.any(String),
  });
  for (const result of results) expect(result.data).toEqual(receipt);
  expect(await issue()).toEqual({ status: 200, data: receipt });
  expect((await issue({ ...confirmation, offerId: previous.offerId })).status).toBe(409);
  expect(await db.select().from(purchaseOrders)).toHaveLength(1);
  expect(await db.select().from(purchaseOrderLines)).toHaveLength(1);
});

it("freezes the negotiated net prices and item labels independently of later changes", async () => {
  const { issue, confirmation, offer, scenario, brandId } = await completedNegotiation();
  const [line] = offer.lines;
  const { data, status } = await issue();
  expect(status).toBe(201);
  await db.update(quotes).set({ supplierName: "Renamed" }).where(eq(quotes.id, scenario.quoteId));
  await db
    .update(quoteScenarios)
    .set({ paymentTerms: "Net 90" })
    .where(eq(quoteScenarios.id, scenario.id));
  await db.update(quoteLines).set({ unitPrice: "1" }).where(eq(quoteLines.scenarioId, scenario.id));
  await db
    .update(productVariants)
    .set({ sku: "NEW" })
    .where(eq(productVariants.id, line.productVariantId));
  expect(await issue()).toEqual({ status: 200, data });
  expect(await db.select().from(purchaseOrders)).toMatchObject([
    {
      ...confirmation,
      brandId,
      id: data.id,
      supplierName: "Supplier 3",
      currency: "USD",
      leadTime: "35 days",
      paymentTerms: "40/60",
      total: offer.total,
    },
  ]);
  expect(await db.select().from(purchaseOrderLines)).toMatchObject([
    {
      brandId,
      purchaseOrderId: data.id,
      productVariantId: line.productVariantId,
      position: 1,
      sku: line.sku,
      description: "Test product",
      quantity: "100",
      unitPrice: line.unitPrice,
      discountPercent: null,
      total: line.total,
    },
  ]);
});

it("sums individually rounded lines after discounts instead of using cached totals", async () => {
  const { issue, scenario, brandId, baselineId } = await completedNegotiation();
  await db
    .update(quoteLines)
    .set({ unitPrice: "10.1234", discountPercent: "10", quotedTotal: "1" })
    .where(eq(quoteLines.scenarioId, scenario.id));
  const product = await createProduct(brandId);
  const variant = await createVariant(brandId, product.id);
  for (const scenarioId of [baselineId, scenario.id]) {
    await createQuoteLine({
      brandId,
      scenarioId,
      position: 2,
      productVariantId: variant.id,
      quantity: "3",
      unitPrice: "2.0015",
    });
  }
  expect((await issue()).status).toBe(201);
  expect(await db.select().from(purchaseOrders)).toMatchObject([{ total: "917.11" }]);
  expect(
    await db.select().from(purchaseOrderLines).orderBy(purchaseOrderLines.position),
  ).toMatchObject([
    { position: 1, unitPrice: "10.1234", discountPercent: "10", total: "911.11" },
    { position: 2, sku: variant.sku, quantity: "3", unitPrice: "2.0015", total: "6.00" },
  ]);
});

it("rejects client terms, a stale winner and another brand's negotiation", async () => {
  const { issue, confirmation, previous } = await completedNegotiation();
  const other = await createBrand();
  expect((await issue({ ...confirmation, total: "1" })).status).toBe(400);
  expect((await issue(confirmation, other.slug)).status).toBe(404);
  const staleConfirmation = {
    status: 409,
    error: {
      code: "conflict",
      message: "Confirm the current winning offer of a completed negotiation.",
    },
  };
  expect(await issue({ ...confirmation, offerId: previous.offerId })).toMatchObject(
    staleConfirmation,
  );
  await db
    .update(negotiations)
    .set({ recommendedOfferId: null })
    .where(eq(negotiations.id, confirmation.negotiationId));
  expect(await issue()).toMatchObject(staleConfirmation);
  await db
    .update(negotiations)
    .set({ status: "running", completedAt: null, recommendation: null })
    .where(eq(negotiations.id, confirmation.negotiationId));
  expect(await issue()).toMatchObject(staleConfirmation);
  await expectNoOrders();
});

it("rejects an earlier round even if the recommendation still points to it", async () => {
  const { issue, confirmation, previous } = await completedNegotiation();
  await db
    .update(negotiations)
    .set({ recommendedOfferId: previous.offerId })
    .where(eq(negotiations.id, confirmation.negotiationId));
  await db.update(offers).set({ ineligibilityReasons: [] }).where(eq(offers.id, previous.offerId));
  expect((await issue({ ...confirmation, offerId: previous.offerId })).status).toBe(409);
  await expectNoOrders();
});

it("denies an invalidated winner even when it is still recommended", async () => {
  const { issue, confirmation } = await completedNegotiation();
  await db
    .update(offers)
    .set({ ineligibilityReasons: ["invalidated"] })
    .where(eq(offers.id, confirmation.offerId));
  expect((await issue()).status).toBe(409);
  await expectNoOrders();
});

it("rechecks current capacity even when the saved offer is eligible", async () => {
  const { issue, confirmation } = await completedNegotiation();
  await db
    .update(negotiationSuppliers)
    .set({ capacityPercent: 60 })
    .where(
      and(
        eq(negotiationSuppliers.negotiationId, confirmation.negotiationId),
        eq(negotiationSuppliers.supplier, 3),
      ),
    );
  expect((await issue()).status).toBe(409);
  await expectNoOrders();
});

it("rejects an offer that no longer meets the buyer's binding deadline", async () => {
  const { issue, scenario } = await completedNegotiation();
  await db
    .update(quoteScenarios)
    .set({ leadTime: "41 days" })
    .where(eq(quoteScenarios.id, scenario.id));
  expect((await issue()).status).toBe(409);
  await expectNoOrders();
});

it("requires every confirmed quantity", async () => {
  const { issue, scenario } = await completedNegotiation();
  await db.update(quoteLines).set({ quantity: "99" }).where(eq(quoteLines.scenarioId, scenario.id));
  expect((await issue()).status).toBe(409);
  await expectNoOrders();
});

it("rolls back the header if the line insert fails and permits a clean retry", async () => {
  const { issue } = await completedNegotiation();
  await db.execute(sql`ALTER TABLE ${purchaseOrderLines} ADD CONSTRAINT fail_insert CHECK (false)`);
  try {
    expect((await issue()).status).toBe(500);
    await expectNoOrders();
  } finally {
    await db.execute(sql`ALTER TABLE ${purchaseOrderLines} DROP CONSTRAINT fail_insert`);
  }
  expect((await issue()).status).toBe(201);
});

it("isolates both issued tables through the database brand policy", async () => {
  const { issue } = await completedNegotiation();
  expect((await issue()).status).toBe(201);
  const other = await createBrand();
  await new BrandScopedDatabase(db).run({
    brandId: other.id,
    work: async (tx) => {
      expect(await tx.select().from(purchaseOrders)).toEqual([]);
      expect(await tx.select().from(purchaseOrderLines)).toEqual([]);
    },
  });
});
