import { eq, sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import postgres from "postgres";
import { db } from "../../../../../src/shared/infrastructure/database";
import {
  APP_ROLE,
  BRAND_ID_SETTING,
} from "../../../../../src/shared/infrastructure/database/brand-isolation";
import BrandScopedDatabase from "../../../../../src/shared/infrastructure/database/brand-scoped-database";
import { products, productVariants } from "../../../../../src/shared/infrastructure/database/schema";
import {
  createBrand,
  createProduct,
  createVariant,
} from "../../../__factories__/catalog.factories";
import { assertTestDatabase } from "../../../setup/test-database";

const brandScopedDatabase = new BrandScopedDatabase(db);

async function twoBrandsWithAProductEach() {
  const valden = await createBrand();
  const solenne = await createBrand();
  const valdenProduct = await createProduct(valden.id);
  const solenneProduct = await createProduct(solenne.id);
  await createVariant(valden.id, valdenProduct.id);
  await createVariant(solenne.id, solenneProduct.id);
  return { valden, solenne, valdenProduct, solenneProduct };
}

describe("BrandScopedDatabase", () => {
  it("runs the work as the application role, which row-level security applies to", async () => {
    const brand = await createBrand();

    const [{ role }] = await brandScopedDatabase.run({
      brandId: brand.id,
      work: (tx) => tx.execute<{ role: string }>(sql`SELECT current_user AS role`),
    });

    expect(role).toBe(APP_ROLE);
  });

  it("only reads the active brand's rows, even from a query that does not filter by brand", async () => {
    const { valden, valdenProduct } = await twoBrandsWithAProductEach();

    const { visibleProducts, visibleVariants } = await brandScopedDatabase.run({
      brandId: valden.id,
      work: async (tx) => ({
        visibleProducts: await tx.select().from(products),
        visibleVariants: await tx.select().from(productVariants),
      }),
    });

    expect(visibleProducts.map((product) => product.id)).toEqual([valdenProduct.id]);
    expect(visibleVariants.map((variant) => variant.brandId)).toEqual([valden.id]);
  });

  it("rejects a write of another brand's row", async () => {
    const { valden, solenne } = await twoBrandsWithAProductEach();

    const insert = brandScopedDatabase.run({
      brandId: valden.id,
      work: (tx) => tx.insert(products).values({ brandId: solenne.id, code: "LEAK" }),
    });

    await expect(insert).rejects.toMatchObject({
      cause: { message: expect.stringContaining("row-level security policy") },
    });
  });

  it("does not change another brand's rows", async () => {
    const { valden, solenneProduct } = await twoBrandsWithAProductEach();

    const updated = await brandScopedDatabase.run({
      brandId: valden.id,
      work: (tx) => tx.update(products).set({ name: "Renamed" }).returning({ id: products.id }),
    });

    expect(updated).not.toContainEqual({ id: solenneProduct.id });
    const [solenneAfter] = await db
      .select({ name: products.name })
      .from(products)
      .where(eq(products.id, solenneProduct.id));
    expect(solenneAfter.name).toBe(solenneProduct.name);
  });
});

describe("row-level security without an active brand", () => {
  it("reads nothing, also on a connection that served another brand before", async () => {
    const { valden } = await twoBrandsWithAProductEach();
    assertTestDatabase(process.env.DATABASE_URL);
    const singleConnection = postgres(process.env.DATABASE_URL, { max: 1 });

    try {
      await singleConnection.begin(async (tx) => {
        await tx`SELECT set_config('role', ${APP_ROLE}, true), set_config(${BRAND_ID_SETTING}, ${valden.id}, true)`;
      });
      const rows = await singleConnection.begin(async (tx) => {
        await tx`SELECT set_config('role', ${APP_ROLE}, true)`;
        return tx`SELECT id FROM products`;
      });

      expect(rows).toHaveLength(0);
    } finally {
      await singleConnection.end();
    }
  });
});
