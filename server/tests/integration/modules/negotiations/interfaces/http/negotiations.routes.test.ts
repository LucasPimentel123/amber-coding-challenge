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

const note = "Deliver within 30 days. Keep our budget private.";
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
const rounds = (order: number[]) => order.flatMap((id) => [contact(id), reply(id)]);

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
  return { ...server, start, path, request, llm, repository, key: { brandId, ...input } };
}

it("treats a whitespace-only note as omitted on the first request and subsequent starts", async () => {
  const { start, drained, path, request, llm } = await setup([...rounds([2, 3, 1, 2, 3]), finish]);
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
  const { start, drained, llm } = await setup([...rounds([2, 3, 1, 2, 3]), finish]);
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
    ...rounds(order),
    finish,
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
    reply: { message: "Reply from 3", eligible: true, offer: { leadTime: "35 days" } },
  });
  expect(llm.toolRequests).toHaveLength(6);
  expect(llm.toolRequests.every((r) => r.user === note)).toBe(true);
  expect(llm.toolRequests.map((r) => r.tools.length)).toEqual([1, 1, 1, 1, 1, 2]);
  expect(llm.toolRequests[4].history).toHaveLength(4);
  expect(JSON.stringify([data, llm.toolRequests])).not.toMatch(
    /minimumPrice|minimumLead|minimumPayment|floor|markupPercent/,
  );
  expect(llm.requests).toHaveLength(5);
  for (const [index, request] of llm.requests.entries()) {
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
    expect(Number(data.turns[index].reply.offer.total)).toBeCloseTo(
      950 * terms.minimumPriceMultiplier * 1.1,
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

it("rejects early finish and duplicate contacts, then completes a full third round automatically", async () => {
  const { start, drained, request, path, llm } = await setup([
    finish,
    contact(2),
    reply(2),
    contact(2),
    ...rounds([3, 2, 3, 1, 3, 1, 2]),
  ]);
  const result = await start();
  await drained();
  const { data } = await request(path + "/" + result.data.id);
  expect(data).toMatchObject({ status: "completed", currentRound: 3, finishJustification: null });
  expect(data.turns).toHaveLength(8);
  expect(llm.requests).toHaveLength(8);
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
    ...rounds([3, 1, 2, 3]),
    finish,
  ]);
  const result = await start();
  await drained();
  const { data } = await request(path + "/" + result.data.id);
  expect(data.status).toBe("completed");
  expect(llm.requests).toHaveLength(6);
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
    ...rounds([2]),
    contact(3),
    reply(3, 101),
    reply(3, 102),
    reply(3, 101),
    reply(3, 90),
    ...rounds([1, 2, 3]),
    finish,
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
  expect(complete.turns[0]).toEqual(data.turns[0]);
  expect(complete.turns[1].reply).toMatchObject({
    eligible: false,
    offer: { ineligibilityReasons: ["incomplete_basket"] },
  });
  expect(llm.toolRequests).toHaveLength(6);
  expect(await db.select().from(negotiationMessages)).toHaveLength(10);
  expect(await db.select().from(offers)).toHaveLength(5);
});

it("resumes an interrupted request on startup without replaying the brand decision", async () => {
  const { repository, key, recoverNegotiations, drained, llm } = await setup([
    reply(2),
    ...rounds([3, 1, 3, 2]),
    finish,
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
    ...rounds([2, 2, 1, 3]),
    finish,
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
  expect(llm.requests).toHaveLength(4);
  expect(await db.select().from(offers)).toHaveLength(5);
});
