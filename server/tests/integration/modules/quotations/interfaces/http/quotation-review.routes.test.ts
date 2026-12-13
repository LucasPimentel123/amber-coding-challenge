import { expect, it } from "vitest";
import app from "../../../../../../src/app";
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

async function request(path: string, init?: { method: string; body?: unknown }) {
  const response = await app.request(path, {
    method: init?.method,
    headers: { "content-type": "application/json" },
    body: init?.body === undefined ? undefined : JSON.stringify(init.body),
  });
  return { status: response.status, ...(await response.json()) };
}

async function setup() {
  const brand = await createBrand();
  const product = await createProduct(brand.id, { name: "Wide-leg trouser" });
  const navy = await createVariant(brand.id, product.id, { sku: "OPP027-NVY-28" });
  const black = await createVariant(brand.id, product.id, { sku: "OPP027-BLK-28" });
  const quote = await createQuote({ brandId: brand.id, status: "extracted", supplierName: null });
  const scenario = await createQuoteScenario({ brandId: brand.id, quoteId: quote.id });
  const other = await createQuoteScenario({
    brandId: brand.id,
    quoteId: quote.id,
    position: 2,
    currency: "USD",
  });
  const typo = await createQuoteLine({
    brandId: brand.id,
    scenarioId: scenario.id,
    quotedSku: "0PP027-NVY-28",
    quantity: "100",
    unitPrice: "12.5",
  });
  const unpriced = await createQuoteLine({
    brandId: brand.id,
    scenarioId: scenario.id,
    position: 2,
    productVariantId: black.id,
    quotedSku: black.sku,
    quantity: "50",
  });
  await createQuoteLine({
    brandId: brand.id,
    scenarioId: other.id,
    productVariantId: navy.id,
    quotedSku: navy.sku,
    quantity: "10",
    unitPrice: "3",
  });
  const path = `/api/brands/${brand.slug}/quotations/${quote.id}`;
  return { brand, navy, black, quote, scenario, other, typo, unpriced, path };
}

interface ScenarioBody {
  id: string;
  reviewedCurrency: string | null;
  lines: unknown[];
  review: { blockers: { code: string }[]; total: string | null };
}

function scenarioOf(body: { data: { scenarios: ScenarioBody[] } }, id: string) {
  const scenario = body.data.scenarios.find((candidate) => candidate.id === id);
  if (!scenario) throw new Error(`Scenario ${id} is missing from the response`);
  return scenario;
}

it("leaves both plausible style codes for the buyer to review", async () => {
  const { brand, scenario, path } = await setup();
  for (const code of ["MBO002", "MB002"]) {
    const product = await createProduct(brand.id, { code });
    await createVariant(brand.id, product.id, { sku: `${code}-LGR-S` });
  }
  await createQuoteLine({
    brandId: brand.id,
    scenarioId: scenario.id,
    position: 3,
    quotedSku: "MBOO2-LGR-S",
  });
  const { lines } = scenarioOf(await request(path), scenario.id);
  expect(lines[2]).toMatchObject({
    matchedVariant: null,
    suggestedVariants: expect.arrayContaining([
      expect.objectContaining({ sku: "MBO002-LGR-S" }),
      expect.objectContaining({ sku: "MB002-LGR-S" }),
    ]),
  });
});

it("resolves a scenario's blockers with the buyer's corrections and confirms it once", async () => {
  const { path, scenario, other, typo, unpriced, navy } = await setup();
  const blockers = (body: Parameters<typeof scenarioOf>[0]) =>
    scenarioOf(body, scenario.id).review.blockers.map(({ code }) => code);

  expect(blockers(await request(path))).toEqual([
    "missing_currency",
    "missing_product",
    "missing_unit_price",
  ]);
  const blocked = await request(`${path}/confirm`, {
    method: "POST",
    body: { scenarioId: scenario.id },
  });
  expect(blocked).toMatchObject({ status: 422, error: { code: "business_rule" } });

  await request(`${path}/lines/${typo.id}`, {
    method: "PATCH",
    body: { productVariantId: navy.id, quantity: "120" },
  });
  await request(`${path}/lines/${unpriced.id}`, { method: "PATCH", body: { unitPrice: "8" } });
  await request(`${path}/scenarios/${scenario.id}`, {
    method: "PATCH",
    body: { currency: "USD", leadTime: "60 days" },
  });
  const named = await request(path, { method: "PATCH", body: { supplierName: "Acme Textiles" } });

  expect(named.status).toBe(200);
  expect(named.data).toMatchObject({ supplierName: null, reviewedSupplierName: "Acme Textiles" });
  const listed = await request(path.slice(0, path.lastIndexOf("/")));
  expect(listed.data[0].supplierName).toBe("Acme Textiles");
  const reviewed = scenarioOf(named, scenario.id);
  expect(reviewed.reviewedCurrency).toBe("USD");
  expect(reviewed.lines[0]).toMatchObject({
    quotedSku: typo.quotedSku,
    suggestedVariants: [],
    matchedVariant: { sku: "OPP027-NVY-28" },
    quantity: "100",
    reviewedQuantity: "120",
  });
  expect(reviewed.review).toMatchObject({ blockers: [], total: "1900.00" });

  const confirmations = await Promise.all([
    request(`${path}/confirm`, { method: "POST", body: { scenarioId: scenario.id } }),
    request(`${path}/confirm`, { method: "POST", body: { scenarioId: scenario.id } }),
  ]);
  expect(confirmations.map(({ status }) => status)).toEqual([200, 200]);
  expect(confirmations[0].data).toMatchObject({ confirmedScenarioId: scenario.id });
  expect(confirmations[0].data.confirmedAt).toEqual(confirmations[1].data.confirmedAt);

  const switched = await request(`${path}/confirm`, {
    method: "POST",
    body: { scenarioId: other.id },
  });
  const edited = await request(`${path}/lines/${typo.id}`, {
    method: "PATCH",
    body: { quantity: "1" },
  });
  expect([switched.status, edited.status]).toEqual([409, 409]);
});

it("confirms only one of two scenarios confirmed at the same time", async () => {
  const { path, scenario, other, typo, unpriced, navy } = await setup();
  await request(`${path}/scenarios/${scenario.id}`, { method: "PATCH", body: { currency: "EUR" } });
  await request(`${path}/lines/${typo.id}`, {
    method: "PATCH",
    body: { productVariantId: navy.id },
  });
  await request(`${path}/lines/${unpriced.id}`, { method: "PATCH", body: { unitPrice: "8" } });

  const results = await Promise.all([
    request(`${path}/confirm`, { method: "POST", body: { scenarioId: scenario.id } }),
    request(`${path}/confirm`, { method: "POST", body: { scenarioId: other.id } }),
  ]);

  expect(results.map(({ status }) => status).sort()).toEqual([200, 409]);
  const winner = results.find(({ status }) => status === 200);
  const { data } = await request(path);
  expect(data.confirmedScenarioId).toBe(winner?.data.confirmedScenarioId);
});

it("reverts a buyer's product choice to the exact SKU match from the file", async () => {
  const { path, unpriced, navy, black } = await setup();

  const changed = await request(`${path}/lines/${unpriced.id}`, {
    method: "PATCH",
    body: { productVariantId: navy.id },
  });
  const reverted = await request(`${path}/lines/${unpriced.id}`, {
    method: "PATCH",
    body: { productVariantId: null },
  });

  expect(changed.data.scenarios[0].lines[1].matchedVariant.id).toBe(navy.id);
  expect(reverted.data.scenarios[0].lines[1].matchedVariant.id).toBe(black.id);
});

it("never links or edits another brand's products, quotes or lines", async () => {
  const valden = await setup();
  const solenne = await setup();

  const foreignProduct = await request(`${valden.path}/lines/${valden.typo.id}`, {
    method: "PATCH",
    body: { productVariantId: solenne.navy.id },
  });
  const foreignLine = await request(`${valden.path}/lines/${solenne.typo.id}`, {
    method: "PATCH",
    body: { quantity: "5" },
  });
  const foreignQuote = await request(
    `/api/brands/${valden.brand.slug}/quotations/${solenne.quote.id}/confirm`,
    { method: "POST", body: { scenarioId: solenne.other.id } },
  );
  const foreignScenario = await request(`${valden.path}/confirm`, {
    method: "POST",
    body: { scenarioId: solenne.other.id },
  });

  expect(
    [foreignProduct, foreignLine, foreignQuote, foreignScenario].map(({ status }) => status),
  ).toEqual([404, 404, 404, 404]);
  const { data } = await request(solenne.path);
  expect(data.confirmedScenarioId).toBeNull();
  expect(data.scenarios[0].lines[0]).toMatchObject({ matchedVariant: null, reviewedQuantity: null });
});

it("blocks a discount the file check rejected until the buyer corrects it", async () => {
  const { brand, path, other, black } = await setup();
  const line = await createQuoteLine({
    brandId: brand.id,
    scenarioId: other.id,
    position: 2,
    productVariantId: black.id,
    quotedSku: black.sku,
    quantity: "2",
    unitPrice: "50",
    issues: [
      {
        code: "source_value_mismatch",
        field: "discountPercent",
        message: "The discount does not match its source cell.",
        cells: [],
      },
    ],
  });
  const blockers = (body: Parameters<typeof scenarioOf>[0]) =>
    scenarioOf(body, other.id).review.blockers.map(({ code }) => code);

  expect(blockers(await request(path))).toEqual(["invalid_discount"]);
  const corrected = await request(`${path}/lines/${line.id}`, {
    method: "PATCH",
    body: { discountPercent: "10" },
  });
  const outOfRange = await request(`${path}/lines/${line.id}`, {
    method: "PATCH",
    body: { discountPercent: "120" },
  });

  expect(blockers(corrected)).toEqual([]);
  expect(scenarioOf(corrected, other.id).review.total).toBe("120.00");
  expect(outOfRange.status).toBe(400);
});

it("rejects corrections that aren't valid commercial values", async () => {
  const { path, typo, scenario } = await setup();

  const responses = await Promise.all([
    request(`${path}/lines/${typo.id}`, { method: "PATCH", body: { quantity: "1.5" } }),
    request(`${path}/lines/${typo.id}`, { method: "PATCH", body: { unitPrice: "0" } }),
    request(`${path}/lines/${typo.id}`, { method: "PATCH", body: {} }),
    request(`${path}/scenarios/${scenario.id}`, { method: "PATCH", body: { currency: "usd" } }),
    request(path, { method: "PATCH", body: { supplierName: "  " } }),
  ]);

  expect(responses.map(({ status }) => status)).toEqual([400, 400, 400, 400, 400]);
});
