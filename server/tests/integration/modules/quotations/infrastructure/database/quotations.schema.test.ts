import { eq, sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db } from "../../../../../../src/shared/infrastructure/database";
import { quotes } from "../../../../../../src/shared/infrastructure/database/schema";
import { createBrand, createProduct, createVariant } from "../../../../__factories__/catalog.factories";
import {
  createQuote,
  createQuoteLine,
  createQuoteScenario,
} from "../../../../__factories__/quotations.factories";

describe("quote uploads", () => {
  it("keeps the original bytes before extraction produces any scenarios", async () => {
    const { id: brandId } = await createBrand();
    const originalFile = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x00, 0xff, 0x80, 0x5c]);
    const quote = await createQuote({ brandId, originalFile });

    const [stored] = await db.select().from(quotes).where(eq(quotes.id, quote.id));
    expect(stored).toMatchObject({
      brandId,
      status: "processing",
      extractionError: null,
      supplierName: null,
      quotedOn: null,
      sourceCells: {},
      issues: [],
    });
    expect(stored.originalFile).toEqual(originalFile);
  });

  it("keeps a failed upload and its reason", async () => {
    const { id: brandId } = await createBrand();
    const extractionError = "Extraction timed out";
    const quote = await createQuote({ brandId, status: "failed", extractionError });

    expect(quote).toMatchObject({ status: "failed", extractionError });
  });

  it("rejects an unknown status at the database level", async () => {
    const { id: brandId } = await createBrand();
    const quote = await createQuote({ brandId });
    const update = db.update(quotes).set({ status: sql`'unknown'` }).where(eq(quotes.id, quote.id));

    await expect(update).rejects.toMatchObject({
      cause: { constraint_name: "quotes_allowed_status_check" },
    });
  });

  it.each([
    { status: "failed", extractionError: null },
    { status: "failed", extractionError: "   " },
    { status: "processing", extractionError: "Unexpected error" },
    { status: "extracted", extractionError: "Unexpected error" },
  ] as const)("rejects $status with extraction error '$extractionError'", async (input) => {
    const { id: brandId } = await createBrand();
    await expect(createQuote({ brandId, ...input })).rejects.toMatchObject({
      cause: { constraint_name: "quotes_extraction_error_check" },
    });
  });
});

describe("extracted quotations", () => {
  it("keeps independent terms and prices for the same item across scenarios", async () => {
    const { id: brandId } = await createBrand();
    const document = {
      supplierName: "Thai Textiles",
      quotedOn: "2026-01-01",
      sourceCells: {
        supplierName: [{ sheet: "Offer", cell: "B3" }],
        quotedOn: [{ sheet: "Offer", cell: "B11" }],
      },
    };
    const quote = await createQuote({ brandId, status: "extracted", ...document });
    const parent = { brandId, quoteId: quote.id };
    const terms = {
      currency: "USD",
      paymentTerms: "30/70",
      leadTime: "4-6 weeks after deposit",
      quotedTotal: "1234567890123456.7890",
      sourceCells: {
        currency: [{ sheet: "Offer", cell: "B5" }],
        paymentTerms: [{ sheet: "Offer", cell: "B6" }],
        leadTime: [{ sheet: "Offer", cell: "B7" }],
        quotedTotal: [{ sheet: "Offer", cell: "F32" }],
      },
    };
    const first = await createQuoteScenario({ ...parent, ...terms });
    const second = await createQuoteScenario({ ...parent, position: 2, paymentTerms: "40/60" });
    const item = { brandId, quotedSku: "0PP027-FNV-28-30", description: "Shell pant" };
    const firstOffer = {
      ...item,
      scenarioId: first.id,
      quantity: "1000",
      unitPrice: "12.34567890123456789",
      discountPercent: "5.25",
      quotedTotal: "11697.53",
    };
    const line = await createQuoteLine(firstOffer);
    const alternative = await createQuoteLine({ ...item, scenarioId: second.id, unitPrice: "9" });

    expect(quote).toMatchObject(document);
    expect(first).toMatchObject(terms);
    expect(second).toMatchObject({ paymentTerms: "40/60", leadTime: null, quotedTotal: null });
    expect(line).toMatchObject(firstOffer);
    expect(alternative).toMatchObject({ ...item, unitPrice: "9", discountPercent: null });
  });

  it("preserves incomplete and repeated items with their source cells and issues", async () => {
    const { id: brandId } = await createBrand();
    const quote = await createQuote({ brandId, status: "extracted" });
    const scenario = await createQuoteScenario({ brandId, quoteId: quote.id });
    const item = {
      brandId,
      scenarioId: scenario.id,
      quotedSku: "PWE016-lCB-L",
      quantity: "2.5",
      sourceCells: {
        quotedSku: [{ sheet: "Sheet1", cell: "A14" }],
        quantity: [{ sheet: "Sheet1", cell: "C1" }],
      },
      issues: [
        {
          code: "MISSING_UNIT_PRICE",
          field: "unitPrice",
          message: "Unit price is missing",
          cells: [{ sheet: "Sheet1", cell: "C14" }],
        },
      ],
    };
    const line = await createQuoteLine(item);
    const duplicate = await createQuoteLine({
      brandId,
      scenarioId: scenario.id,
      position: 2,
      quotedSku: item.quotedSku,
    });

    expect(line).toMatchObject({ ...item, unitPrice: null });
    expect(duplicate).toMatchObject({ quotedSku: item.quotedSku, quantity: null });
  });
});

describe("quotation constraints", () => {
  it("rejects a variant from another brand even when bypassing RLS", async () => {
    const { id: brandId } = await createBrand();
    const quote = await createQuote({ brandId });
    const scenario = await createQuoteScenario({ brandId, quoteId: quote.id });
    const other = await createBrand();
    const product = await createProduct(other.id);
    const variant = await createVariant(other.id, product.id);

    await expect(
      createQuoteLine({ brandId, scenarioId: scenario.id, productVariantId: variant.id }),
    ).rejects.toMatchObject({ cause: { constraint_name: "quote_lines_product_variant_fk" } });
  });

  it("requires unique positive positions within each quote and scenario", async () => {
    const { id: brandId } = await createBrand();
    const quote = await createQuote({ brandId });
    const parent = { brandId, quoteId: quote.id };
    const scenario = await createQuoteScenario(parent);
    const lineParent = { brandId, scenarioId: scenario.id };
    await createQuoteLine(lineParent);

    await expect(createQuoteScenario({ ...parent, position: 0 })).rejects.toMatchObject({
      cause: { constraint_name: "quote_scenarios_position_check" },
    });
    await expect(createQuoteScenario(parent)).rejects.toMatchObject({
      cause: { constraint_name: "quote_scenarios_brand_id_quote_id_position_key" },
    });
    await expect(createQuoteLine({ ...lineParent, position: -1 })).rejects.toMatchObject({
      cause: { constraint_name: "quote_lines_position_check" },
    });
    await expect(createQuoteLine(lineParent)).rejects.toMatchObject({
      cause: { constraint_name: "quote_lines_brand_id_scenario_id_position_key" },
    });
  });

  it("rejects references to another brand's quote or scenario even when bypassing RLS", async () => {
    const valden = await createBrand();
    const solenne = await createBrand();
    const quote = await createQuote({ brandId: valden.id });
    const scenario = await createQuoteScenario({ brandId: valden.id, quoteId: quote.id });

    await expect(
      createQuoteScenario({ brandId: solenne.id, quoteId: quote.id }),
    ).rejects.toMatchObject({ cause: { constraint_name: "quote_scenarios_quote_fk" } });
    await expect(
      createQuoteLine({ brandId: solenne.id, scenarioId: scenario.id }),
    ).rejects.toMatchObject({ cause: { constraint_name: "quote_lines_scenario_fk" } });
  });
});

it("allows fileless negotiated quotes while still requiring the XLSX for uploads", async () => {
  const { id: brandId } = await createBrand();
  const negotiated = { brandId, status: "negotiated" } as const;
  const saved = await db.insert(quotes).values([negotiated, negotiated]).returning();
  expect(saved).toHaveLength(2);
  const violation = { cause: { constraint_name: "quotes_file_check" } };
  await expect(createQuote(negotiated)).rejects.toMatchObject(violation);
  await expect(db.insert(quotes).values({ brandId, status: "extracted" })).rejects.toMatchObject(violation);
});
