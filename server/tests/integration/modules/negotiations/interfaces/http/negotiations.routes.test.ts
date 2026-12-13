import { eq } from "drizzle-orm";
import { expect, it } from "vitest";
import { createApp } from "../../../../../../src/app";
import DrizzleNegotiationRepository from "../../../../../../src/modules/negotiations/infrastructure/database/negotiation.repository";
import { db } from "../../../../../../src/shared/infrastructure/database";
import BrandScopedDatabase from "../../../../../../src/shared/infrastructure/database/brand-scoped-database";
import {
  negotiationMessages,
  offers,
  quotes,
} from "../../../../../../src/shared/infrastructure/database/schema";
import {
  createBrand,
  createProduct,
  createVariant,
} from "../../../../__factories__/catalog.factories";
import {
  createQuote,
  createQuoteLine,
  createQuoteScenario,
} from "../../../../__factories__/quotations.factories";
import FakeLlmService from "../../../../__fakes__/llm.fakes";

const note = "Prefer delivery within 30 days. Keep our budget private.";
const finish = {
  name: "finishNegotiation",
  arguments: { justification: "No further concessions expected." },
};
const contact = (supplierId: number) => ({
  name: "negotiateWithSupplier",
  arguments: {
    supplierId,
    strategy: `Private strategy for ${supplierId}`,
    message: `Request for ${supplierId}`,
  },
});
const reply = (supplier: number, quantity = 100) => ({
  message: `Reply from ${supplier}`,
  offer: {
    markupPercent: "10",
    paymentTerms: "40/60",
    leadTimeDays: 35,
    quantities: [{ lineId: 1, quantity }],
  },
});
const round = (number: number, order: number[]) =>
  order.flatMap((id) => [contact(id), reply(id, id === 2 && number >= 2 ? 60 : 100)]);

function recommend(winner: number | null, deadline?: number) {
  return ({ input }: { input: string }) => {
    const { offers }: { offers: { supplier: number; offerId: string; latest: boolean }[] } =
      JSON.parse(input);
    const latest = offers.filter((item) => item.latest);
    return {
      mandatoryConstraints: {
        maxLeadTimeDays: deadline ? { value: deadline, source: `within ${deadline} days` } : null,
        maxUpfrontPaymentPercent: null,
        maxTotalPrice: null,
        minQualityRating: null,
      },
      recommendedOfferId: latest.find((item) => item.supplier === winner)?.offerId ?? null,
      justification: winner ? "Best fit for the buyer." : "No supplier meets the deadline.",
      alternatives: latest
        .filter((item) => item.supplier !== winner)
        .map(({ offerId }) => ({ offerId, explanation: "Less suitable for the order." })),
    };
  };
}

function createUnconfirmedQuote({ brandId }: { brandId: string }) {
  return createQuote({ brandId, status: "extracted", originalFile: Buffer.from("unconfirmed") });
}

async function setup(answers: unknown[]) {
  const llm = new FakeLlmService({ answers });
  const server = createApp({ llm });
  const { id: brandId, slug } = await createBrand();
  const product = await createProduct(brandId);
  const variant = await createVariant(brandId, product.id);
  const { id: quoteId } = await createQuote({ brandId, status: "extracted" });
  const { id: scenarioId } = await createQuoteScenario({
    brandId,
    quoteId,
    currency: "EUR",
    reviewedCurrency: "USD",
    reviewedLeadTime: "50 days",
    reviewedPaymentTerms: "33/33/33",
  });
  await createQuoteLine({
    brandId,
    scenarioId,
    productVariantId: variant.id,
    quantity: "50",
    reviewedQuantity: "100",
    unitPrice: "20",
    reviewedUnitPrice: "10",
    discountPercent: "10",
    reviewedDiscountPercent: "5",
  });
  await db
    .update(quotes)
    .set({ confirmedScenarioId: scenarioId, confirmedAt: new Date() })
    .where(eq(quotes.id, quoteId));
  const path = `/api/brands/${slug}/negotiations`;
  const request = async (url: string, init?: RequestInit) => {
    const response = await server.app.request(url, init);
    return { status: response.status, ...(await response.json()) };
  };
  const input = { scenarioId, buyerInstructions: note };
  const start = ({ buyerInstructions }: { buyerInstructions?: string } = input) =>
    request(path, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ scenarioId, buyerInstructions }),
    });
  const repository = new DrizzleNegotiationRepository(new BrandScopedDatabase(db));
  const workspace = `/api/brands/${slug}/quotations/${quoteId}/negotiation`;
  return {
    ...server,
    start,
    path,
    workspace,
    request,
    llm,
    repository,
    quoteId,
    key: { brandId, ...input },
  };
}

it("treats a whitespace-only note as omitted on the first request and subsequent starts", async () => {
  const { start, drained, path, request, llm } = await setup([
    ...round(1, [2, 3]),
    ...round(2, [1, 2, 3]),
    finish,
    recommend(1),
  ]);
  const first = await start({ buyerInstructions: "  \n\t " });
  await drained();
  expect(first.status).toBe(202);
  const { data } = await request(path + "/" + first.data.id);
  expect(data).toMatchObject({ status: "completed", buyerInstructions: null });
  expect(llm.toolRequests[0].user).toBeNull();
  expect(await start({})).toMatchObject({ status: 200, data: { id: first.data.id } });
  expect((await start()).status).toBe(409);
});

it("limits the trimmed buyer note to 2,000 characters", async () => {
  const { start, drained, llm } = await setup([
    ...round(1, [2, 3]),
    ...round(2, [1, 2, 3]),
    finish,
    recommend(1),
  ]);
  const buyerInstructions = "a".repeat(2_000);
  const tooLong = await start({ buyerInstructions: buyerInstructions + "b" });
  await drained();
  expect(tooLong).toMatchObject({ status: 400, error: { code: "invalid_request" } });
  expect(llm.toolRequests).toHaveLength(0);
  const accepted = await start({ buyerInstructions: `  ${buyerInstructions}  ` });
  await drained();
  expect(accepted.status).toBe(202);
  expect(llm.toolRequests[0].user).toBe(buyerInstructions);
  expect(await start({ buyerInstructions })).toMatchObject({
    status: 200,
    data: { id: accepted.data.id },
  });
});

it("negotiates in the chosen order and keeps each conversation and private profile isolated", async () => {
  const order = [3, 2, 1, 3, 2];
  const { start, path, request, drained, llm, key, repository } = await setup([
    ...round(1, [3, 2]),
    ...round(2, [1, 3, 2]),
    finish,
    recommend(1),
  ]);
  const [first, second] = await Promise.all([start(), start()]);
  expect(first.status).toBe(202);
  expect(second.data.id).toBe(first.data.id);
  await drained();
  const url = path + "/" + first.data.id;
  const { data } = await request(url);
  expect(data).toMatchObject({
    status: "completed",
    currentRound: 2,
    buyerInstructions: note,
    finishJustification: finish.arguments.justification,
    baseline: { total: "950.00", currency: "USD", leadTime: "50 days", paymentTerms: "33/33/33" },
  });
  expect(data.turns.map((turn: { supplier: number }) => turn.supplier)).toEqual(order);
  expect(data.turns[0]).toMatchObject({
    round: 1,
    strategy: "Private strategy for 3",
    reply: {
      message: "Reply from 3",
      eligible: false,
      offer: { leadTime: "35 days", ineligibilityReasons: ["superseded"] },
    },
  });
  expect(llm.toolRequests).toHaveLength(6);
  expect(llm.toolRequests.every((r) => r.user === note)).toBe(true);
  expect(llm.toolRequests.map((r) => r.tools.length)).toEqual([1, 1, 1, 1, 1, 2]);
  expect(llm.toolRequests[4].history).toHaveLength(4);
  for (const request of llm.toolRequests.slice(0, 5)) {
    expect(JSON.parse(request.context).suppliers[1]).toMatchObject({
      supplier: 2,
      capacityPercent: 100,
      capacityChangedAt: null,
    });
    expect(request.instructions).not.toContain("reduced capacity");
  }
  const decision = llm.toolRequests[5];
  expect(JSON.parse(decision.context).suppliers[1]).toEqual(data.suppliers[1]);
  expect(decision.instructions).toContain("reduced capacity");
  expect(decision.history[4].result).toContain("60%");
  expect(data.suppliers[1]).toMatchObject({
    capacityPercent: 60,
    capacityChangedAt: expect.any(String),
  });
  expect(data.turns[1].reply).toMatchObject({
    message: "Reply from 2",
    eligible: false,
    offer: {
      lines: [{ quantity: 100 }],
      ineligibilityReasons: ["insufficient_capacity", "superseded"],
    },
  });
  expect(data.turns[4].reply).toMatchObject({
    message: expect.stringContaining("60%"),
    eligible: false,
    offer: { lines: [{ quantity: 60 }], ineligibilityReasons: ["insufficient_capacity"] },
  });
  expect(JSON.stringify([data, llm.toolRequests])).not.toMatch(
    /minimumPrice|minimumLead|minimumPayment|floor|markupPercent/,
  );
  expect(llm.requests).toHaveLength(6);
  expect(llm.requests[5]).toMatchObject({ schemaName: "supplier_recommendation", user: note });
  expect(llm.requests[5].input).not.toMatch(
    /minimumPrice|minimumLead|minimumPayment|floor|markupPercent/,
  );
  expect(data.recommendation.recommendedOfferId).toBe(data.turns[2].reply.offerId);
  for (const [index, request] of llm.requests.slice(0, -1).entries()) {
    const context = JSON.parse(request.input);
    const supplier = order[index];
    expect(context.supplier).toBe(supplier);
    expect(Boolean(context.originalOffer)).toBe(supplier === 1);
    expect(context.conversation).toHaveLength(
      order.slice(0, index + 1).filter((id) => id === supplier).length,
    );
    expect(
      context.conversation.every(
        (item: { buyer: string }) => item.buyer === `Request for ${supplier}`,
      ),
    ).toBe(true);
    expect(request.input).not.toContain(note);
    expect(request.input).not.toMatch(/strategy|minimumPriceMultiplier/);
    const terms = await repository.privateTerms({
      brandId: key.brandId,
      id: data.id,
      supplier: context.supplier,
    });
    expect(Number(context.lines[0].floor)).toBeCloseTo(9.5 * terms.minimumPriceMultiplier);
    const quantity = index === 4 ? 60 : 100;
    expect(context.maxUnits).toBe(quantity);
    expect(Number(data.turns[index].reply.offer.total)).toBeCloseTo(
      9.5 * quantity * terms.minimumPriceMultiplier * 1.1,
      1,
    );
  }
  expect((await start()).status).toBe(200);
  expect((await request(url + "/retry", { method: "POST" })).status).toBe(409);
  const foreign = await createBrand();
  const otherUrl = `/api/brands/${foreign.slug}/negotiations/${data.id}`;
  expect((await request(otherUrl)).status).toBe(404);
  expect((await request(otherUrl + "/retry", { method: "POST" })).status).toBe(404);
});

it("corrects an ineligible winner and resumes only the recommendation after repeated failure", async () => {
  const fast = reply(3);
  fast.offer.leadTimeDays = 25;
  const { start, path, request, drained, llm } = await setup([
    ...round(1, [2, 3]),
    ...round(2, [1, 2]),
    contact(3),
    fast,
    finish,
    recommend(1, 30),
    recommend(1),
    recommend(1, 30),
    recommend(3, 30),
  ]);
  const result = await start({ buyerInstructions: "Must deliver within 30 days." });
  const url = path + "/" + result.data.id;
  await drained();
  const pending = (await request(url)).data;
  expect(pending).toMatchObject({
    status: "failed",
    failure: "invalid_output",
    recommendation: null,
    finishJustification: finish.arguments.justification,
  });
  const winner = pending.turns[4].reply.offerId;
  expect(JSON.parse(llm.requests[6].input).correction).toContain(winner);
  expect(JSON.parse(llm.requests[6].input).mandatoryConstraints.maxLeadTimeDays.value).toBe(30);
  expect((await request(url + "/retry", { method: "POST" })).status).toBe(202);
  await drained();
  const { data } = await request(url);
  expect(data.status).toBe("completed");
  expect(data.recommendation).toMatchObject({
    recommendedOfferId: winner,
    mandatoryConstraints: { maxLeadTimeDays: { value: 30, source: "within 30 days" } },
  });
  expect(data.turns[2].reply.offer.ineligibilityReasons).toEqual(["deadline_not_met"]);
  expect(data.turns[4].reply.eligible).toBe(true);
  expect(llm.toolRequests).toHaveLength(6);
  expect(llm.requests.slice(5).map((r) => r.schemaName)).toEqual(
    Array(4).fill("supplier_recommendation"),
  );
  expect(await db.select().from(offers)).toHaveLength(5);
});

it("saves a completed explanation without a winner when every offer misses the deadline", async () => {
  const { start, path, request, drained } = await setup([
    ...round(1, [2, 3]),
    ...round(2, [1, 3, 2]),
    finish,
    recommend(null, 10),
  ]);
  const result = await start({ buyerInstructions: "Must deliver within 10 days." });
  await drained();
  const { data } = await request(path + "/" + result.data.id);
  expect(data).toMatchObject({
    status: "completed",
    recommendation: { recommendedOfferId: null, justification: "No supplier meets the deadline." },
  });
  expect(data.recommendation.alternatives).toHaveLength(3);
  expect((await db.select().from(offers)).every((offer) => !offer.eligible)).toBe(true);
});

it("rejects early finish and duplicate contacts, then completes a full third round automatically", async () => {
  const { start, drained, request, path, llm } = await setup([
    finish,
    contact(2),
    reply(2),
    contact(2),
    ...round(1, [3]),
    ...round(2, [2, 3, 1]),
    ...round(3, [3, 1, 2]),
    recommend(1),
  ]);
  const result = await start();
  await drained();
  const { data } = await request(path + "/" + result.data.id);
  expect(data).toMatchObject({ status: "completed", currentRound: 3, finishJustification: null });
  expect(data.turns).toHaveLength(8);
  expect(llm.requests).toHaveLength(9);
  expect(data.recommendation.recommendedOfferId).toBe(data.turns[6].reply.offerId);
  expect(JSON.parse(llm.requests[7].input)).toMatchObject({ supplier: 2, round: 3, maxUnits: 60 });
  expect(JSON.parse(llm.requests[7].input)).not.toHaveProperty("openingStatement");
  expect(data.turns[7].reply).toMatchObject({ message: "Reply from 2", eligible: false });
  expect(llm.toolRequests.at(-1)?.tools).toHaveLength(1);
  expect(await db.select().from(offers)).toHaveLength(8);
});

it("corrects a negative markup before saving the supplier reply", async () => {
  const invalid = reply(2);
  invalid.offer.markupPercent = "-30";
  const corrected = reply(2);
  corrected.offer.markupPercent = "0";
  const { start, drained, request, path, llm } = await setup([
    contact(2),
    invalid,
    corrected,
    ...round(1, [3]),
    ...round(2, [1, 2, 3]),
    finish,
    recommend(1),
  ]);
  const result = await start();
  await drained();
  const { data } = await request(path + "/" + result.data.id);
  expect(data.status).toBe("completed");
  expect(llm.requests).toHaveLength(7);
  expect(JSON.parse(llm.requests[1].input)).toMatchObject({
    supplier: 2,
    correction: expect.any(String),
  });
  const floor = JSON.parse(llm.requests[0].input).lines[0].floor;
  expect(data.turns[0].reply.offer.lines[0].unitPrice).toBe(floor);
  expect(await db.select().from(offers)).toHaveLength(5);
});

it("corrects an invalid offer once, then retries only the pending supplier after a failure", async () => {
  const { start, drained, request, path, llm } = await setup([
    contact(2),
    reply(2, 50),
    contact(3),
    reply(3, 101),
    reply(3, 102),
    reply(3, 101),
    reply(3, 90),
    ...round(2, [1, 2, 3]),
    finish,
    recommend(1),
  ]);
  const result = await start();
  const url = path + "/" + result.data.id;
  await drained();
  const { data } = await request(url);
  expect(data).toMatchObject({ status: "failed", failure: "invalid_output" });
  expect(data.turns[1].reply).toBeNull();
  expect(llm.requests).toHaveLength(3);
  expect(llm.requests[2].input).toContain("0 to 100 units");
  const retry = () => request(url + "/retry", { method: "POST" });
  expect((await Promise.all([retry(), retry()])).map((r) => r.status).sort()).toEqual([202, 409]);
  await drained();
  const complete = (await request(url)).data;
  expect(complete).toMatchObject({ status: "completed", failure: null });
  expect(complete.turns[0].reply.offerId).toEqual(data.turns[0].reply.offerId);
  expect(complete.turns[0].reply.offer.ineligibilityReasons).toEqual([
    "incomplete_basket",
    "superseded",
  ]);
  expect(complete.turns[1].reply).toMatchObject({
    eligible: false,
    offer: { ineligibilityReasons: ["incomplete_basket", "superseded"] },
  });
  expect(llm.toolRequests).toHaveLength(6);
  expect(await db.select().from(negotiationMessages)).toHaveLength(10);
  expect(await db.select().from(offers)).toHaveLength(5);
});

it("reveals the new limit only with a valid reply and resumes on either side of that commit", async () => {
  const { start, path, request, drained, llm, repository, recoverNegotiations, key } = await setup([
    ...round(1, [2, 3]),
    contact(2),
    reply(2, 61),
    reply(2, 100),
    reply(2, 60),
    new Error("Interrupted after the updated offer"),
    ...round(2, [3, 1]),
    finish,
    recommend(1),
  ]);
  const {
    data: { id },
  } = await start();
  const url = path + "/" + id;
  await drained();
  const pending = (await request(url)).data;
  expect(pending).toMatchObject({ status: "failed", failure: "invalid_output", currentRound: 2 });
  expect(pending.suppliers[1]).toMatchObject({ capacityPercent: 100, capacityChangedAt: null });
  expect(pending.turns[0].reply.eligible).toBe(true);
  expect(pending.turns[2]).toMatchObject({ supplier: 2, round: 2, reply: null });
  expect(JSON.parse(llm.requests[3].input)).toMatchObject({
    maxUnits: 60,
    correction: expect.stringContaining("60 units"),
  });

  expect((await request(url + "/retry", { method: "POST" })).status).toBe(202);
  await drained();
  const changed = (await request(url)).data;
  expect(changed.status).toBe("failed");
  expect(changed.suppliers[1]).toMatchObject({
    capacityPercent: 60,
    capacityChangedAt: expect.any(String),
  });
  expect(changed.turns[2].id).toBe(pending.turns[2].id);
  expect(changed.turns[2].reply.message).toContain("60%");
  expect(changed.turns[0]).toEqual({
    ...pending.turns[0],
    reply: {
      ...pending.turns[0].reply,
      eligible: false,
      offer: { ...pending.turns[0].reply.offer, ineligibilityReasons: ["insufficient_capacity"] },
    },
  });
  expect(changed.turns[1]).toEqual(pending.turns[1]);
  expect(llm.requests[4].input).toEqual(llm.requests[2].input);
  expect(llm.toolRequests[3].history[2].result).toContain("60%");
  expect(JSON.parse(llm.toolRequests[3].context).nextAction.available).toEqual([1, 3]);

  await repository.retry({ brandId: key.brandId, id });
  await recoverNegotiations();
  await drained();
  const resumed = (await request(url)).data;
  expect(resumed).toMatchObject({ id, status: "completed", currentRound: 2 });
  expect(resumed.suppliers).toEqual(changed.suppliers);
  expect(resumed.turns[2]).toEqual(changed.turns[2]);
  expect(resumed.turns[0].reply.offer.ineligibilityReasons).toEqual([
    "insufficient_capacity",
    "superseded",
  ]);
  expect(llm.toolRequests[4].history).toEqual(llm.toolRequests[3].history);
  expect(await db.select().from(negotiationMessages)).toHaveLength(10);
  expect(await db.select().from(offers)).toHaveLength(5);
});

it("keeps independent reasons when the brand continues after hearing from Supplier 2 last", async () => {
  const { start, path, request, drained, llm } = await setup([
    contact(2),
    reply(2, 90),
    ...round(1, [3]),
    ...round(2, [1, 3, 2]),
    ...round(3, [1, 2, 3]),
    recommend(1),
  ]);
  const {
    data: { id },
  } = await start();
  await drained();
  const { data } = await request(path + "/" + id);
  expect(data).toMatchObject({ status: "completed", currentRound: 3 });
  expect(data.turns[0].reply.offer.ineligibilityReasons).toEqual([
    "incomplete_basket",
    "insufficient_capacity",
    "superseded",
  ]);
  expect(JSON.parse(llm.toolRequests[5].context).nextAction).toMatchObject({
    canFinish: true,
    round: 3,
  });
  expect(llm.toolRequests[5].history[4].result).toContain("60%");
  expect(data.turns[6].reply).toMatchObject({
    eligible: false,
    offer: { lines: [{ quantity: 60 }], ineligibilityReasons: ["insufficient_capacity"] },
  });
});

it("resumes an interrupted request on startup without replaying the brand decision", async () => {
  const { repository, key, recoverNegotiations, drained, llm } = await setup([
    reply(2),
    ...round(1, [3]),
    ...round(2, [1, 3, 2]),
    finish,
    recommend(1),
  ]);
  const { id } = await repository.start(key);
  const active = { brandId: key.brandId, id };
  await repository.begin(active);
  await repository.recordRequest({
    ...active,
    round: 1,
    supplier: 2,
    strategy: "Ask about lead time.",
    message: "How soon can you deliver?",
  });
  await recoverNegotiations();
  await drained();
  expect(llm.requests[0].input).toContain("How soon can you deliver?");
  expect(llm.toolRequests[0].history[0].result).toContain("Reply from 2");
  expect((await repository.load(active)).status).toBe("completed");
  expect(await repository.listPending(key)).toEqual([]);
});

it("recovers after a saved reply without resending it and accepts no buyer note", async () => {
  const { repository, key, recoverNegotiations, drained, llm } = await setup([
    ...round(1, [2]),
    ...round(2, [2, 1, 3]),
    finish,
    recommend(1),
  ]);
  const { brandId, scenarioId } = key;
  const { id } = await repository.start({ brandId, scenarioId });
  const active = { brandId, id };
  await repository.begin(active);
  const { baseline } = await repository.load(active);
  const contactKey = { ...active, round: 1, supplier: 3 as const };
  await repository.recordRequest({
    ...contactKey,
    strategy: "Establish a benchmark.",
    message: "Quote the full basket.",
  });
  const response = {
    ...contactKey,
    message: "We can deliver in 15 days.",
    offer: {
      ...baseline,
      leadTime: "15 days",
      paymentTerms: "100% upfront",
      ineligibilityReasons: [],
    },
  };
  await repository.recordReply(response);
  await expect(repository.recordReply(response)).rejects.toMatchObject({
    cause: { constraint_name: "negotiation_messages_turn_key" },
  });
  await recoverNegotiations();
  await drained();
  const saved = await repository.load(active);
  expect(saved.status).toBe("completed");
  expect(saved.turns).toHaveLength(5);
  expect(llm.toolRequests[0].user).toBeNull();
  expect(llm.toolRequests[0].history[0].result).toContain(response.message);
  expect(llm.requests).toHaveLength(5);
  expect(await db.select().from(offers)).toHaveLength(5);
});

it("lists the brand's confirmed quotations with the negotiation each one has", async () => {
  const { start, drained, path, request, quoteId, key } = await setup([
    ...round(1, [2, 3]),
    ...round(2, [1, 2, 3]),
    finish,
    recommend(1),
  ]);
  await createUnconfirmedQuote({ brandId: key.brandId });
  const candidate = {
    quotation: { id: quoteId, fileName: "supplier.xlsx" },
    scenarioId: key.scenarioId,
    baseline: { currency: "USD", total: "950.00", lineCount: 1, units: 100 },
  };

  const before = await request(path);
  expect(before.pagination).toMatchObject({ page: 1, total: 1 });
  expect(before.data).toMatchObject([{ ...candidate, negotiation: null }]);

  const { data: started } = await start();
  await drained();
  const after = await request(path);
  expect(after.data).toMatchObject([
    { ...candidate, negotiation: { id: started.id, status: "completed", currentRound: 2 } },
  ]);
  expect(after.data[0].negotiation.recommendedOfferId).toEqual(expect.any(String));

  const foreign = await createBrand();
  expect((await request(`/api/brands/${foreign.slug}/negotiations`)).data).toEqual([]);
});

it("restores the workspace of a confirmed quotation before and after it is negotiated", async () => {
  const { start, drained, workspace, request, quoteId, key } = await setup([
    ...round(1, [2, 3]),
    ...round(2, [1, 2, 3]),
    finish,
    recommend(1),
  ]);
  const suppliers = [
    { supplier: 1, qualityRating: 4 },
    { supplier: 2, qualityRating: 4.7 },
    { supplier: 3, qualityRating: 4 },
  ];

  const ready = await request(workspace);
  expect(ready.status).toBe(200);
  expect(ready.data).toMatchObject({
    quotation: { id: quoteId, fileName: "supplier.xlsx" },
    scenarioId: key.scenarioId,
    baseline: { currency: "USD", total: "950.00", leadTime: "50 days", paymentTerms: "33/33/33" },
    negotiation: null,
  });
  expect(ready.data.suppliers).toEqual(suppliers);

  const { data: started } = await start();
  await drained();
  const { data } = await request(workspace);
  expect(data.negotiation).toMatchObject({
    id: started.id,
    status: "completed",
    buyerInstructions: note,
    finishJustification: finish.arguments.justification,
  });
  expect(data.negotiation.turns).toHaveLength(5);
  expect(data.negotiation.recommendation.recommendedOfferId).toBe(
    data.negotiation.turns[2].reply.offerId,
  );
  expect(data.baseline.total).toBe("950.00");
  expect(data.suppliers).toEqual(suppliers);
});

it("keeps a workspace inside its brand and only opens it for a confirmed quotation", async () => {
  const { request, quoteId, key, path } = await setup([]);
  const foreign = await createBrand();
  const fromOtherBrand = `/api/brands/${foreign.slug}/quotations/${quoteId}/negotiation`;
  expect((await request(fromOtherBrand)).status).toBe(404);

  const unconfirmed = await createUnconfirmedQuote({ brandId: key.brandId });
  const response = await request(
    path.replace("negotiations", `quotations/${unconfirmed.id}/negotiation`),
  );
  expect(response).toMatchObject({ status: 409, error: { code: "conflict" } });
});
