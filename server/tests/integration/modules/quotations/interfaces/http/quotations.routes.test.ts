import { expect, it, vi } from "vitest";
import { createApp } from "../../../../../../src/app";
import { WORKBOOK_LIMITS } from "../../../../../../src/modules/quotations/domain/rules/workbook-limits";
import { LlmException } from "../../../../../../src/shared/exceptions/llm.exception";
import { buildXlsx, number, text } from "../../../../../unit/__factories__/xlsx.factories";
import { createBrand, createProduct, createVariant } from "../../../../__factories__/catalog.factories";
import { createQuote, createQuoteScenario } from "../../../../__factories__/quotations.factories";
import FakeLlmService from "../../../../__fakes__/llm.fakes";

const workbook = buildXlsx({
  sheets: [
    {
      name: "Prices",
      cells: [
        text("A1", "Acme"),
        text("B1", "30 days"),
        text("A2", "SKU-1"),
        number("B2", 12.5),
        number("C2", 20),
        number("D2", 40),
      ],
    },
    { name: "Old", state: "hidden", cells: [text("A1", "ignore")] },
  ],
});

function field(value: string, cell: string) {
  return { value, cells: [{ sheet: "Prices", cell }] };
}

const answer = {
  supplierName: field("Acme", "A1"),
  quotedOn: null,
  scenarios: [field("20", "C2"), field("40", "D2")].map((quantity, index) => ({
    label: null,
    paymentTerms: null,
    currency: null,
    leadTime: field("30 days", "B1"),
    quotedTotal: null,
    lines: [
      {
        quotedSku: field("SKU-1", "A2"),
        quantity,
        description: null,
        unitPrice: field(index === 0 ? "12.5" : "99", "B2"),
        discountPercent: null,
        quotedTotal: null,
      },
    ],
  })),
};

async function setup(answers: unknown[] = []) {
  const llm = new FakeLlmService({ answers });
  const server = createApp({ llm });
  const brand = await createBrand();
  const path = `/api/brands/${brand.slug}/quotations`;
  const request = async (url: string, init?: RequestInit) => {
    const response = await server.app.request(url, init);
    return { status: response.status, ...(await response.json()) };
  };
  const upload = (url = path, content = workbook, name = "quote.xlsx") => {
    const body = new FormData();
    body.set("file", new File([Buffer.from(content)], name));
    return request(url, { method: "POST", body });
  };
  return { ...server, llm, brand, path, request, upload };
}

it("keeps negotiated quotes out of the upload list, review and confirmation flow", async () => {
  const { brand, path, request } = await setup();
  const brandId = brand.id;
  const upload = await createQuote({ brandId });
  const offer = await createQuote({ brandId, status: "negotiated", fileName: null, originalFile: null });
  const scenario = await createQuoteScenario({ brandId, quoteId: offer.id });
  const list = await request(path);
  expect(list.pagination.total).toBe(1);
  expect(list.data).toMatchObject([{ id: upload.id }]);
  const detail = `${path}/${offer.id}`;
  expect((await request(detail)).status).toBe(404);
  const confirm = await request(`${detail}/confirm`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ scenarioId: scenario.id }),
  });
  expect(confirm.status).toBe(404);
});

it("accepts concurrent uploads once and reopens ordered verified values, terms and warnings", async () => {
  const pending = Promise.withResolvers<typeof answer>();
  const { upload, request, path, llm, drained } = await setup([pending.promise]);
  const results = await Promise.all([upload(), upload()]);
  expect(results.map((r) => r.status)).toEqual([202, 202]);
  const { id } = results[0].data;
  expect(results[1].data).toMatchObject({ id, status: "processing" });
  expect((await request(path + "/" + id)).data.scenarios).toEqual([]);
  pending.resolve(answer);
  await drained();

  const { data } = await request(path + "/" + id);
  expect(data).toMatchObject({
    id,
    status: "extracted",
    supplierName: "Acme",
    issues: [{ code: "hidden_content_skipped" }],
    sourceCells: { supplierName: answer.supplierName.cells },
    scenarios: [
      {
        position: 1,
        leadTime: "30 days",
        lines: [{ quantity: "20", unitPrice: "12.5", quotedSku: "SKU-1" }],
      },
      {
        position: 2,
        lines: [{ quantity: "40", unitPrice: null, issues: [{ code: "source_value_mismatch" }] }],
      },
    ],
  });
  expect(data).not.toHaveProperty("originalFile");
  expect(data).not.toHaveProperty("fileHash");
  expect(await upload(path, workbook, "renamed.xlsx")).toMatchObject({ status: 200, data: { id } });
  expect(llm.requests).toHaveLength(1);
  expect((await request(path + "/" + id + "/retry", { method: "POST" })).status).toBe(409);
});

it("links the same exact SKU across scenarios even when a price fails verification", async () => {
  const { brand, upload, drained, request, path } = await setup([answer]);
  const product = await createProduct(brand.id);
  const variant = await createVariant(brand.id, product.id, { sku: "SKU-1" });
  const { data: quote } = await upload();
  await drained();

  const { data } = await request(path + "/" + quote.id);
  const matchedVariant = {
    id: variant.id,
    sku: variant.sku,
    parentCode: product.code,
    name: product.name,
    color: variant.color,
    size: variant.size,
  };
  expect(data.scenarios).toMatchObject([
    { lines: [{ quotedSku: variant.sku, unitPrice: "12.5", matchedVariant }] },
    { lines: [{ quotedSku: variant.sku, unitPrice: null, matchedVariant }] },
  ]);
});

it("keeps line positions and quantities within each scenario across insert batches", async () => {
  const items = Array.from({ length: 501 }, (_, i) => ({ sku: `SKU-${i + 1}`, cell: `A${i + 2}` }));
  const cells = items.map(({ sku, cell }) => text(cell, sku));
  const content = buildXlsx({
    sheets: [{ name: "Prices", cells: [...cells, number("B1", 20), number("C1", 40)] }],
  });
  const scenarios = [field("20", "B1"), field("40", "C1")].map((quantity) => ({
    ...answer.scenarios[0],
    leadTime: null,
    lines: items.map(({ sku, cell }) => ({
      ...answer.scenarios[0].lines[0],
      quotedSku: field(sku, cell),
      quantity,
      unitPrice: null,
    })),
  }));
  const { upload, drained, request, path } = await setup([{ ...answer, supplierName: null, scenarios }]);
  const { data: quote } = await upload(path, content);
  await drained();

  const { data } = await request(path + "/" + quote.id);
  expect(data.scenarios).toMatchObject(
    ["20", "40"].map((quantity) => ({
      lines: items.map(({ sku }, i) => ({ quotedSku: sku, position: i + 1, quantity })),
    })),
  );
});

it("keeps typos, partial, missing and other-brand SKUs unlinked without losing source data", async () => {
  const skus = ["0PP027-FNV-28-30", "OPP027-FNV-28", null, "CFS001-ICB-10", "CFS1-ICB-10"];
  const scenario = answer.scenarios[0];
  const lines = skus.map((sku, index) => ({
    ...scenario.lines[0],
    quotedSku: sku === null ? null : field(sku, `A${index + 1}`),
    description: field("Shell pant", "B1"),
    quantity: null,
    unitPrice: null,
  }));
  const { brand, upload, drained, request, path } = await setup([
    { ...answer, supplierName: null, scenarios: [{ ...scenario, leadTime: null, lines }] },
  ]);
  const product = await createProduct(brand.id, { name: "Shell pant" });
  await createVariant(brand.id, product.id, { sku: "OPP027-FNV-28-30" });
  const other = await createBrand();
  const otherProduct = await createProduct(other.id);
  await createVariant(other.id, otherProduct.id, { sku: "CFS001-ICB-10" });
  const cells = skus.flatMap((sku, index) => (sku === null ? [] : [text(`A${index + 1}`, sku)]));
  const content = buildXlsx({
    sheets: [{ name: "Prices", cells: [...cells, text("B1", "Shell pant")] }],
  });
  const { data: quote } = await upload(path, content);
  await drained();

  const { data } = await request(path + "/" + quote.id);
  expect(data.scenarios[0].lines).toMatchObject(
    lines.map(({ quotedSku }) => ({
      quotedSku: quotedSku?.value ?? null,
      description: "Shell pant",
      sourceCells: quotedSku ? { quotedSku: quotedSku.cells } : { description: [{ cell: "B1" }] },
      matchedVariant: null,
      suggestedVariants:
        quotedSku?.value === "0PP027-FNV-28-30" ? [{ sku: "OPP027-FNV-28-30" }] : [],
    })),
  );
});

it("only retries a failed upload explicitly and atomically, using the stored file", async () => {
  const error = new LlmException({ reason: "unavailable", message: "private provider error" });
  const { upload, request, path, llm, drained } = await setup([error, answer]);
  const {
    data: { id },
  } = await upload();
  await drained();
  expect(await upload()).toMatchObject({
    status: 200,
    data: { id, status: "failed", extractionError: expect.stringContaining("unavailable") },
  });
  expect(llm.requests).toHaveLength(1);
  const retry = () => request(path + "/" + id + "/retry", { method: "POST" });
  const results = await Promise.all([retry(), retry()]);
  expect(results.map((r) => r.status).sort()).toEqual([202, 409]);
  await drained();
  expect(llm.requests).toHaveLength(2);
  expect((await request(path + "/" + id)).data).toMatchObject({
    id,
    status: "extracted",
    extractionError: null,
  });
});

it("isolates lists, details, retries and duplicate detection by brand", async () => {
  const { upload, request, path, drained } = await setup([
    new LlmException({ reason: "refused", message: "refused" }),
    answer,
  ]);
  const other = `/api/brands/${(await createBrand()).slug}/quotations`;
  const {
    data: { id },
  } = await upload();
  await drained();
  expect(await request(other)).toMatchObject({ data: [], pagination: { total: 0 } });
  expect((await request(other + "/" + id)).status).toBe(404);
  expect((await request(other + "/" + id + "/retry", { method: "POST" })).status).toBe(404);
  expect((await upload(other)).data.id).not.toBe(id);
  await drained();
  expect((await request(path)).data).toMatchObject([{ id, status: "failed" }]);
});

it("recovers only pending uploads, serializes extraction and paginates newest first", async () => {
  const pending = Promise.withResolvers<typeof answer>();
  const { brand, recoverQuotations, drained, llm, request, path } = await setup([
    pending.promise,
    answer,
  ]);
  const brandId = brand.id;
  await createQuote({ brandId, status: "failed", extractionError: "bad file" });
  const first = await createQuote({ brandId, originalFile: Buffer.from(workbook) });
  const second = await createQuote({
    brandId,
    originalFile: Buffer.from(
      buildXlsx({
        sheets: [{ name: "Prices", cells: [text("A1", "Acme")] }],
      }),
    ),
  });
  await recoverQuotations();
  await expect.poll(() => llm.requests.length).toBe(1);
  expect(await request(path + "?pageSize=1")).toMatchObject({
    data: [{ id: second.id, status: "processing" }],
    pagination: { total: 3, totalPages: 3 },
  });
  pending.resolve(answer);
  await drained();
  expect(llm.requests).toHaveLength(2);
  expect((await request(path + "?pageSize=1&page=2")).data).toMatchObject([
    { id: first.id, status: "extracted" },
  ]);
});

it("rejects invalid requests before persistence and records unreadable XLSX failures", async () => {
  const { upload, request, path, drained, llm } = await setup();
  expect((await request(path, { method: "POST" })).status).toBe(400);
  expect(
    await request(path, {
      method: "POST",
      headers: { "content-type": "multipart/form-data" },
      body: "broken",
    }),
  ).toMatchObject({ status: 400, error: { code: "invalid_request" } });
  expect((await upload(path, workbook, "quote.csv")).status).toBe(400);
  for (const extra of [1, 100_000]) {
    const bytes = new Uint8Array(WORKBOOK_LIMITS.maxFileBytes + extra);
    expect(await upload(path, bytes)).toMatchObject({
      status: 413,
      error: { code: "payload_too_large" },
    });
  }
  expect((await request(path)).data).toEqual([]);
  await upload(path, new Uint8Array([1, 2]));
  await drained();
  expect((await request(path)).data).toMatchObject([
    { status: "failed", extractionError: expect.any(String) },
  ]);
  expect(llm.requests).toHaveLength(0);
});

it("logs the failing database constraint without query parameters or quotation contents", async () => {
  const pending = Promise.withResolvers<typeof answer>();
  const { brand, upload, drained, request, path } = await setup([pending.promise]);
  const {
    data: { id },
  } = await upload();
  await createQuoteScenario({ brandId: brand.id, quoteId: id, position: 1 });

  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    pending.resolve(answer);
    await drained();
    expect(log.mock.calls).toEqual([
      [
        {
          event: "quotation_processing_failure",
          quotationId: id,
          stage: "save",
          errorType: "PostgresError",
          sqlState: "23505",
          constraint: "quote_scenarios_brand_id_quote_id_position_key",
        },
      ],
    ]);
    const { data } = await request(path + "/" + id);
    expect(data).toMatchObject({
      status: "failed",
      supplierName: null,
      extractionError: "The quotation could not be processed. Please try again.",
    });
  } finally {
    log.mockRestore();
  }
});
