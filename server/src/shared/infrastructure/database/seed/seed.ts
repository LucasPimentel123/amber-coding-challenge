import { sql as rawSql } from "drizzle-orm";
import { db, sql } from "..";
import { splitSku } from "../../../../modules/catalog/domain/rules/sku";
import { brands, products, productVariants } from "../schema";

const CSV_PATH = new URL("./products.csv", import.meta.url);
const BATCH_SIZE = 1000;

type CatalogRow = { brand: string; sku: string; name: string; color: string };

function parseCsv(text: string): CatalogRow[] {
  const [header, ...lines] = text.trim().split(/\r?\n/);
  if (header !== "brand,sku,name,color") {
    throw new Error(`Unexpected products.csv header: ${header}`);
  }
  return lines.map((line, i) => {
    const fields = line.split(",");
    if (fields.length !== 4) {
      throw new Error(`products.csv line ${i + 2}: expected 4 fields, got ${fields.length}`);
    }
    const [brand, sku, name, color] = fields.map((f) => f.trim());
    return { brand, sku, name, color };
  });
}

function brandName(slug: string) {
  return slug.charAt(0).toUpperCase() + slug.slice(1);
}

function chunks<T>(items: T[], size: number): T[][] {
  const result: T[][] = [];
  for (let i = 0; i < items.length; i += size) result.push(items.slice(i, i + size));
  return result;
}

const excluded = (column: string) => rawSql.raw(`excluded.${column}`);

async function seed() {
  const rows = parseCsv(await Bun.file(CSV_PATH).text());

  await db.transaction(async (tx) => {
    const brandSlugs = [...new Set(rows.map((r) => r.brand))];
    const brandRows = await tx
      .insert(brands)
      .values(brandSlugs.map((slug) => ({ slug, name: brandName(slug) })))
      .onConflictDoUpdate({
        target: brands.slug,
        set: { name: excluded("name"), updatedAt: rawSql`now()` },
      })
      .returning({ id: brands.id, slug: brands.slug });
    const brandIdBySlug = new Map(brandRows.map((b) => [b.slug, b.id]));

    const productByKey = new Map<string, { brandId: string; code: string; name: string | null }>();
    for (const row of rows) {
      const brandId = brandIdBySlug.get(row.brand)!;
      const { code } = splitSku(row.sku);
      const key = `${brandId}:${code}`;
      const name = row.name || null;
      const existing = productByKey.get(key);
      if (!existing) {
        productByKey.set(key, { brandId, code, name });
      } else if (existing.name !== name) {
        console.warn(`seed: ${row.brand} ${code} has conflicting names "${existing.name}" / "${name}"; keeping the first`);
      }
    }

    const productIdByKey = new Map<string, string>();
    for (const batch of chunks([...productByKey.values()], BATCH_SIZE)) {
      const inserted = await tx
        .insert(products)
        .values(batch)
        .onConflictDoUpdate({
          target: [products.brandId, products.code],
          set: { name: excluded("name"), updatedAt: rawSql`now()` },
        })
        .returning({ id: products.id, brandId: products.brandId, code: products.code });
      for (const p of inserted) productIdByKey.set(`${p.brandId}:${p.code}`, p.id);
    }

    const variants = rows.map((row) => {
      const brandId = brandIdBySlug.get(row.brand)!;
      const { code, size } = splitSku(row.sku);
      return {
        brandId,
        productId: productIdByKey.get(`${brandId}:${code}`)!,
        sku: row.sku,
        color: row.color,
        size,
      };
    });

    for (const batch of chunks(variants, BATCH_SIZE)) {
      await tx
        .insert(productVariants)
        .values(batch)
        .onConflictDoUpdate({
          target: [productVariants.brandId, productVariants.sku],
          set: {
            productId: excluded("product_id"),
            color: excluded("color"),
            size: excluded("size"),
            updatedAt: rawSql`now()`,
          },
        });
    }

    console.log(
      `seed: ${brandRows.length} brands, ${productByKey.size} products, ${variants.length} variants`,
    );
  });
}

try {
  await seed();
} finally {
  await sql.end();
}
