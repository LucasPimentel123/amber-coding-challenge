import { and, eq, isNull, sql } from "drizzle-orm";
import type { PgTable, PgUpdateSetSource } from "drizzle-orm/pg-core";
import { db, sql as pgClient, type Tx } from "..";
import { splitSku } from "../../../../modules/catalog/domain/rules/sku";
import { brands, products, productVariants, quoteLines } from "../schema";

const CSV_PATH = new URL("./products.csv", import.meta.url);
const CSV_COLUMNS = ["brand", "sku", "name", "color"] as const;
const FIRST_DATA_LINE = 2;
const BATCH_SIZE = 1000;

type CsvRow = Record<(typeof CSV_COLUMNS)[number], string>;
type CatalogRow = CsvRow & ReturnType<typeof splitSku>;
type NewProduct = typeof products.$inferInsert;
type NewVariant = typeof productVariants.$inferInsert;

function parseCsv(text: string): CatalogRow[] {
  const [header, ...lines] = text.trim().split(/\r?\n/);
  if (header !== CSV_COLUMNS.join(",")) {
    throw new Error(`products.csv: unexpected header "${header}"`);
  }
  return lines.map((line, index) => parseLine(line, index + FIRST_DATA_LINE));
}

function parseLine(line: string, lineNumber: number): CatalogRow {
  if (line.includes('"')) {
    throw new Error(`products.csv line ${lineNumber}: quoted fields are not supported`);
  }
  const fields = line.split(",").map((field) => field.trim());
  if (fields.length !== CSV_COLUMNS.length) {
    throw new Error(
      `products.csv line ${lineNumber}: expected ${CSV_COLUMNS.length} fields, got ${fields.length}`,
    );
  }
  const row = Object.fromEntries(CSV_COLUMNS.map((column, i) => [column, fields[i]])) as CsvRow;
  return { ...row, ...splitSku(row.sku) };
}

function brandName(slug: string) {
  return slug
    .split(/[-_]/)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

const productKey = (brandId: string, code: string) => `${brandId}:${code}`;

function mustGet<K, V>(map: Map<K, V>, key: K, what: string): V {
  const value = map.get(key);
  if (value === undefined) {
    throw new Error(`seed: ${what} "${String(key)}" not found`);
  }
  return value;
}

// Must match the `casing: "snake_case"` option of the Drizzle client: `excluded.<column>` is raw SQL,
// so Drizzle does not apply the casing to it.
const toSnakeCase = (key: string) => key.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);

function upsertSet<T extends PgTable>(
  _table: T,
  columns: (keyof T["$inferInsert"] & string)[],
): PgUpdateSetSource<T> {
  return {
    ...Object.fromEntries(columns.map((column) => [column, sql.raw(`excluded.${toSnakeCase(column)}`)])),
    updatedAt: sql`now()`,
  } as PgUpdateSetSource<T>;
}

async function inBatches<T, R>(items: T[], run: (batch: T[]) => Promise<R[]>): Promise<R[]> {
  const results: R[] = [];
  for (let i = 0; i < items.length; i += BATCH_SIZE) {
    results.push(...(await run(items.slice(i, i + BATCH_SIZE))));
  }
  return results;
}

async function upsertBrands(tx: Tx, rows: CatalogRow[]): Promise<Map<string, string>> {
  const slugs = [...new Set(rows.map((row) => row.brand))];
  const upserted = await tx
    .insert(brands)
    .values(slugs.map((slug) => ({ slug, name: brandName(slug) })))
    .onConflictDoUpdate({ target: brands.slug, set: upsertSet(brands, ["name"]) })
    .returning({ id: brands.id, slug: brands.slug });
  return new Map(upserted.map((brand) => [brand.slug, brand.id]));
}

function collectProducts(rows: CatalogRow[], brandIdBySlug: Map<string, string>): NewProduct[] {
  const productByKey = new Map<string, NewProduct>();
  for (const row of rows) {
    const brandId = mustGet(brandIdBySlug, row.brand, "brand");
    const key = productKey(brandId, row.code);
    const name = row.name || null;
    const existing = productByKey.get(key);
    if (!existing) {
      productByKey.set(key, { brandId, code: row.code, name });
    } else if (existing.name !== name) {
      console.warn(
        `seed: ${row.brand} ${row.code} has conflicting names "${existing.name}" / "${name}"; keeping the first`,
      );
    }
  }
  return [...productByKey.values()];
}

async function upsertProducts(tx: Tx, items: NewProduct[]): Promise<Map<string, string>> {
  const upserted = await inBatches(items, (batch) =>
    tx
      .insert(products)
      .values(batch)
      .onConflictDoUpdate({
        target: [products.brandId, products.code],
        set: upsertSet(products, ["name"]),
      })
      .returning({ id: products.id, brandId: products.brandId, code: products.code }),
  );
  return new Map(upserted.map((product) => [productKey(product.brandId, product.code), product.id]));
}

function buildVariants(
  rows: CatalogRow[],
  brandIdBySlug: Map<string, string>,
  productIdByKey: Map<string, string>,
): NewVariant[] {
  return rows.map((row) => {
    const brandId = mustGet(brandIdBySlug, row.brand, "brand");
    return {
      brandId,
      productId: mustGet(productIdByKey, productKey(brandId, row.code), "product"),
      sku: row.sku,
      color: row.color,
      size: row.size,
    };
  });
}

function upsertVariants(tx: Tx, items: NewVariant[]) {
  return inBatches(items, (batch) =>
    tx
      .insert(productVariants)
      .values(batch)
      .onConflictDoUpdate({
        target: [productVariants.brandId, productVariants.sku],
        set: upsertSet(productVariants, ["productId", "color", "size"]),
      })
      .returning({ id: productVariants.id }),
  );
}

function backfillQuoteVariants({ tx, brandId }: { tx: Tx; brandId: string }) {
  return tx
    .update(quoteLines)
    .set({ productVariantId: productVariants.id })
    .from(productVariants)
    .where(
      and(
        eq(quoteLines.brandId, brandId),
        eq(productVariants.brandId, quoteLines.brandId),
        isNull(quoteLines.productVariantId),
        eq(productVariants.sku, quoteLines.quotedSku),
      ),
    );
}

async function seed() {
  const rows = parseCsv(await Bun.file(CSV_PATH).text());

  const counts = await db.transaction(async (tx) => {
    const brandIdBySlug = await upsertBrands(tx, rows);
    const productIdByKey = await upsertProducts(tx, collectProducts(rows, brandIdBySlug));
    const variants = await upsertVariants(tx, buildVariants(rows, brandIdBySlug, productIdByKey));
    for (const brandId of brandIdBySlug.values()) await backfillQuoteVariants({ tx, brandId });
    return { brands: brandIdBySlug.size, products: productIdByKey.size, variants: variants.length };
  });

  console.log(`seed: ${counts.brands} brands, ${counts.products} products, ${counts.variants} variants`);
}

try {
  await seed();
} finally {
  await pgClient.end();
}
