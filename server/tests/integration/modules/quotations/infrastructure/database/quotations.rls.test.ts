import { describe, expect, it } from "vitest";
import { db, type Tx } from "../../../../../../src/shared/infrastructure/database";
import BrandScopedDatabase from "../../../../../../src/shared/infrastructure/database/brand-scoped-database";
import {
  quoteLines,
  quotes,
  quoteScenarios,
} from "../../../../../../src/shared/infrastructure/database/schema";
import { createBrand } from "../../../../__factories__/catalog.factories";
import {
  createQuote,
  createQuoteLine,
  createQuoteScenario,
} from "../../../../__factories__/quotations.factories";

const brandScopedDatabase = new BrandScopedDatabase(db);
const tablesInDeletionOrder = [quoteLines, quoteScenarios, quotes];

async function createBrandWithQuote() {
  const { id: brandId } = await createBrand();
  const quote = await createQuote({ brandId, status: "extracted" });
  const scenario = await createQuoteScenario({ brandId, quoteId: quote.id });
  await createQuoteLine({ brandId, scenarioId: scenario.id });
  return { brandId, quote, scenario };
}

describe("quotation row-level security", () => {
  it("limits unfiltered reads, updates and deletes to the active brand at every level", async () => {
    const active = await createBrandWithQuote();
    const other = await createBrandWithQuote();

    await brandScopedDatabase.run({
      brandId: active.brandId,
      work: async (tx) => {
        const ownRows = [{ brandId: active.brandId }];
        for (const table of tablesInDeletionOrder) {
          const columns = { brandId: table.brandId };
          expect(await tx.select(columns).from(table)).toEqual(ownRows);
          expect(await tx.update(table).set({ issues: [] }).returning(columns)).toEqual(ownRows);
          expect(await tx.delete(table).returning(columns)).toEqual(ownRows);
        }
      },
    });

    for (const table of tablesInDeletionOrder) {
      const remaining = await db.select({ brandId: table.brandId }).from(table);
      expect(remaining).toEqual([{ brandId: other.brandId }]);
    }
  });

  it("rejects inserts for another brand even with valid parent references", async () => {
    const active = await createBrand();
    const { brandId, quote, scenario } = await createBrandWithQuote();
    const writes = [
      (tx: Tx) =>
        tx.insert(quotes).values({
          brandId,
          fileName: quote.fileName,
          originalFile: quote.originalFile,
        }),
      (tx: Tx) => tx.insert(quoteScenarios).values({ brandId, quoteId: quote.id, position: 2 }),
      (tx: Tx) => tx.insert(quoteLines).values({ brandId, scenarioId: scenario.id, position: 2 }),
    ];

    for (const work of writes) {
      await expect(brandScopedDatabase.run({ brandId: active.id, work })).rejects.toMatchObject({
        cause: { code: "42501", message: expect.stringContaining("row-level security policy") },
      });
    }
  });

  it("exposes no rows when the application role has no active brand", async () => {
    await createBrandWithQuote();

    await brandScopedDatabase.run({
      brandId: "",
      work: async (tx) => {
        for (const table of tablesInDeletionOrder) {
          expect(await tx.select().from(table)).toEqual([]);
        }
      },
    });
  });
});
