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

function setupWinner() {
  return setupNegotiation([
    ...round(1, [2, 3]),
    ...round(2, [1, 2, 3]),
    finish,
    recommend(3, 40),
    recommend(3, 40),
  ]);
}

async function completedNegotiation() {
  const {
    start,
    drained,
    key,
    repository,
    request,
    slug,
    workspace,
    quoteId,
    recoverNegotiations,
  } = await setupWinner();
  const { data } = await start({ buyerInstructions: "Deliver within 40 days." });
  await drained();
  const negotiation = await repository.load({ brandId: key.brandId, id: data.id });
  const offerId = negotiation.recommendation?.recommendedOfferId;
  const winner = negotiation.turns.find((turn) => turn.reply?.offerId === offerId)?.reply;
  if (!offerId || !winner) throw new Error("Missing winning offer");
  const { data: view } = await request(workspace);
  expect(view.purchaseOrder).toMatchObject({ id: expect.any(String), status: "draft" });
  const orderId = view.purchaseOrder.id;
  const path = (brand = slug) => `/api/brands/${brand}/purchase-orders/${orderId}`;
  const get = (brand = slug) => request(path(brand));
  const execute = (brand = slug) => request(path(brand) + "/execute", { method: "POST" });
  const [scenario] = await db
    .select({ id: quoteScenarios.id, quoteId: quoteScenarios.quoteId })
    .from(quoteScenarios)
    .innerJoin(offers, eq(offers.quoteId, quoteScenarios.quoteId))
    .where(eq(offers.id, offerId));
  return {
    execute,
    get,
    request,
    workspace,
    path,
    orderId,
    quoteId,
    slug,
    recoverNegotiations,
    confirmation: { negotiationId: negotiation.id, offerId },
    scenario,
    offer: winner.offer,
    brandId: key.brandId,
    baselineId: key.scenarioId,
  };
}

async function expectDraft() {
  expect(await db.select().from(purchaseOrders)).toMatchObject([
    { status: "draft", issuedAt: null },
  ]);
}

it("prepares one immutable draft with the winner and lets the buyer review it without issuing", async () => {
  const { get, orderId, quoteId, confirmation, offer } = await completedNegotiation();
  const [line] = offer.lines;
  const review = await get();
  expect(review).toMatchObject({
    status: 200,
    data: {
      id: orderId,
      quotationId: quoteId,
      ...confirmation,
      status: "draft",
      issuedAt: null,
      createdAt: expect.any(String),
      supplierName: "Supplier 3",
      currency: "USD",
      leadTime: "35 days",
      paymentTerms: "40/60",
      total: offer.total,
      lines: [
        {
          position: 1,
          productVariantId: line.productVariantId,
          sku: line.sku,
          description: "Test product",
          quantity: 100,
          unitPrice: line.unitPrice,
          discountPercent: null,
          total: line.total,
        },
      ],
    },
  });
  expect(await get()).toEqual(review);
  await expectDraft();
});

it("serializes simultaneous executions and returns the original issued order on retry", async () => {
  const { execute, get, request, workspace, orderId } = await completedNegotiation();
  const draft = await get();
  const results = await Promise.all([execute(), execute(), execute()]);
  const issued = results[0];
  expect(issued).toEqual({
    status: 200,
    data: { ...draft.data, status: "issued", issuedAt: expect.any(String) },
  });
  for (const result of results) expect(result).toEqual(issued);
  expect(await execute()).toEqual(issued);
  expect(await get()).toEqual(issued);
  expect((await request(workspace)).data.purchaseOrder).toEqual({ id: orderId, status: "issued" });
  expect(await db.select().from(purchaseOrders)).toHaveLength(1);
  expect(await db.select().from(purchaseOrderLines)).toHaveLength(1);
});

it("keeps a draft executable after a failed status update", async () => {
  const { execute } = await completedNegotiation();
  await db.execute(
    sql`ALTER TABLE ${purchaseOrders} ADD CONSTRAINT fail_execution CHECK (status = 'draft')`,
  );
  try {
    expect((await execute()).status).toBe(500);
    await expectDraft();
  } finally {
    await db.execute(sql`ALTER TABLE ${purchaseOrders} DROP CONSTRAINT fail_execution`);
  }
  expect((await execute()).data.status).toBe("issued");
});

it("preserves the issued snapshot after changes to the offer or catalog", async () => {
  const { execute, get, scenario, offer, recoverNegotiations } = await completedNegotiation();
  const issued = await execute();
  expect(issued.data.status).toBe("issued");
  await db.update(quotes).set({ supplierName: "Renamed" }).where(eq(quotes.id, scenario.quoteId));
  await db
    .update(quoteScenarios)
    .set({ paymentTerms: "Net 90" })
    .where(eq(quoteScenarios.id, scenario.id));
  await db.update(quoteLines).set({ unitPrice: "1" }).where(eq(quoteLines.scenarioId, scenario.id));
  await db
    .update(productVariants)
    .set({ sku: "NEW" })
    .where(eq(productVariants.id, offer.lines[0].productVariantId));
  await recoverNegotiations();
  expect(await execute()).toEqual(issued);
  expect(await get()).toEqual(issued);
});

it("keeps existing orders issued when upgrading from orders created at confirmation", async () => {
  const { orderId, get, recoverNegotiations } = await completedNegotiation();
  const issuedAt = new Date("2025-01-01T00:00:00Z");
  await db
    .update(purchaseOrders)
    .set({ status: "issued", issuedAt })
    .where(eq(purchaseOrders.id, orderId));
  await recoverNegotiations();
  expect((await get()).data).toMatchObject({
    id: orderId,
    status: "issued",
    createdAt: issuedAt.toISOString(),
    issuedAt: issuedAt.toISOString(),
  });
});

it("recovers a pre-draft winner once and rounds each discounted line before adding totals", async () => {
  const { scenario, brandId, baselineId, recoverNegotiations } = await completedNegotiation();
  await db.delete(purchaseOrderLines).where(eq(purchaseOrderLines.brandId, brandId));
  await db.delete(purchaseOrders).where(eq(purchaseOrders.brandId, brandId));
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
  await Promise.all([recoverNegotiations(), recoverNegotiations()]);
  expect(await db.select().from(purchaseOrders)).toMatchObject([
    { status: "draft", total: "917.11" },
  ]);
  expect(
    await db.select().from(purchaseOrderLines).orderBy(purchaseOrderLines.position),
  ).toMatchObject([
    { position: 1, unitPrice: "10.1234", discountPercent: "10", total: "911.11" },
    { position: 2, sku: variant.sku, quantity: "3", unitPrice: "2.0015", total: "6.00" },
  ]);
});

it("rejects client terms and removes the direct issuance path", async () => {
  const { request, path, slug, confirmation } = await completedNegotiation();
  const post = (url: string, body: unknown) =>
    request(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
  expect((await post(path() + "/execute", { total: "1" })).status).toBe(400);
  expect((await post(`/api/brands/${slug}/purchase-orders`, confirmation)).status).toBe(404);
  await expectDraft();
});

it("rejects a stale winner or unfinished negotiation", async () => {
  const { execute, confirmation } = await completedNegotiation();
  const staleConfirmation = {
    status: 409,
    error: {
      code: "conflict",
      message: "Confirm the current winning offer of a completed negotiation.",
    },
  };
  await db
    .update(negotiations)
    .set({ recommendedOfferId: null })
    .where(eq(negotiations.id, confirmation.negotiationId));
  expect(await execute()).toMatchObject(staleConfirmation);
  await db
    .update(negotiations)
    .set({ status: "running", completedAt: null, recommendation: null })
    .where(eq(negotiations.id, confirmation.negotiationId));
  expect(await execute()).toMatchObject(staleConfirmation);
  await expectDraft();
});

it("rejects a superseded round even when its offer is still recommended", async () => {
  const { execute, confirmation } = await completedNegotiation();
  await db
    .update(negotiations)
    .set({ currentRound: 3 })
    .where(eq(negotiations.id, confirmation.negotiationId));
  expect((await execute()).status).toBe(409);
  await expectDraft();
});

it("denies an invalidated winner even when it is still recommended", async () => {
  const { execute, confirmation } = await completedNegotiation();
  await db
    .update(offers)
    .set({ ineligibilityReasons: ["invalidated"] })
    .where(eq(offers.id, confirmation.offerId));
  expect((await execute()).status).toBe(409);
  await expectDraft();
});

it("rechecks current capacity even when the saved offer is eligible", async () => {
  const { execute, confirmation } = await completedNegotiation();
  await db
    .update(negotiationSuppliers)
    .set({ capacityPercent: 60 })
    .where(
      and(
        eq(negotiationSuppliers.negotiationId, confirmation.negotiationId),
        eq(negotiationSuppliers.supplier, 3),
      ),
    );
  expect((await execute()).status).toBe(409);
  await expectDraft();
});

it("rejects an offer that no longer meets the buyer's binding deadline", async () => {
  const { execute, scenario } = await completedNegotiation();
  await db
    .update(quoteScenarios)
    .set({ leadTime: "41 days" })
    .where(eq(quoteScenarios.id, scenario.id));
  expect((await execute()).status).toBe(409);
  await expectDraft();
});

it("requires every confirmed quantity", async () => {
  const { execute, scenario } = await completedNegotiation();
  await db.update(quoteLines).set({ quantity: "99" }).where(eq(quoteLines.scenarioId, scenario.id));
  expect((await execute()).status).toBe(409);
  await expectDraft();
});

it("keeps the draft intact if eligible commercial terms change before execution", async () => {
  const { execute, get, scenario } = await completedNegotiation();
  const draft = await get();
  await db
    .update(quoteScenarios)
    .set({ paymentTerms: "Net 90" })
    .where(eq(quoteScenarios.id, scenario.id));
  expect((await execute()).status).toBe(409);
  expect(await get()).toEqual(draft);
});

it("checks the unit price and discount even when the net total is unchanged", async () => {
  const { execute, get, scenario, offer } = await completedNegotiation();
  const draft = await get();
  await db
    .update(quoteLines)
    .set({
      unitPrice: sql`${quoteLines.unitPrice} * 2`,
      discountPercent: "50",
    })
    .where(eq(quoteLines.scenarioId, scenario.id));
  expect(draft.data.total).toBe(offer.total);
  expect((await execute()).status).toBe(409);
  expect(await get()).toEqual(draft);
});

it("rolls back the recommendation and draft together and permits a clean retry", async () => {
  const { start, drained, key, repository, path, request } = await setupWinner();
  await db.execute(sql`ALTER TABLE ${purchaseOrderLines} ADD CONSTRAINT fail_insert CHECK (false)`);
  const { data } = await start({ buyerInstructions: "Deliver within 40 days." });
  const negotiationKey = { brandId: key.brandId, id: data.id };
  try {
    await drained();
    expect(await repository.load(negotiationKey)).toMatchObject({
      status: "failed",
      recommendation: null,
      completedAt: null,
    });
    expect(await db.select().from(purchaseOrders)).toHaveLength(0);
    expect(await db.select().from(purchaseOrderLines)).toHaveLength(0);
  } finally {
    await db.execute(sql`ALTER TABLE ${purchaseOrderLines} DROP CONSTRAINT fail_insert`);
  }
  expect((await request(path + "/" + data.id + "/retry", { method: "POST" })).status).toBe(202);
  await drained();
  expect((await repository.load(negotiationKey)).status).toBe("completed");
  await expectDraft();
});

it("lists the brand's orders with their quotation and basket, before and after execution", async () => {
  const { execute, request, slug, orderId, quoteId, offer } = await completedNegotiation();
  const list = (brand = slug) => request(`/api/brands/${brand}/purchase-orders?page=1&pageSize=20`);
  const summary = {
    id: orderId,
    supplierName: "Supplier 3",
    currency: "USD",
    total: offer.total,
    createdAt: expect.any(String),
    quotation: { id: quoteId, fileName: expect.any(String) },
    lineCount: 1,
    units: 100,
  };
  expect(await list()).toEqual({
    status: 200,
    data: [{ ...summary, status: "draft", issuedAt: null }],
    pagination: { page: 1, pageSize: 20, total: 1, totalPages: 1 },
  });

  await execute();
  expect((await list()).data).toEqual([
    { ...summary, status: "issued", issuedAt: expect.any(String) },
  ]);

  const other = await createBrand();
  expect(await list(other.slug)).toEqual({
    status: 200,
    data: [],
    pagination: { page: 1, pageSize: 20, total: 0, totalPages: 0 },
  });
});

it("isolates read and execution by brand and applies RLS to both tables", async () => {
  const { execute, get } = await completedNegotiation();
  const other = await createBrand();
  expect((await get(other.slug)).status).toBe(404);
  expect((await execute(other.slug)).status).toBe(404);
  await expectDraft();
  await new BrandScopedDatabase(db).run({
    brandId: other.id,
    work: async (tx) => {
      expect(await tx.select().from(purchaseOrders)).toEqual([]);
      expect(await tx.select().from(purchaseOrderLines)).toEqual([]);
    },
  });
});
