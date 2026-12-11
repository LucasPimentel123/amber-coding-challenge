import { randomUUID } from "node:crypto";
import { db } from "../../../src/shared/infrastructure/database";
import { brands, products, productVariants } from "../../../src/shared/infrastructure/database/schema";

type NewBrand = typeof brands.$inferInsert;
type NewProduct = typeof products.$inferInsert;
type NewVariant = typeof productVariants.$inferInsert;

const uniqueSuffix = () => randomUUID().slice(0, 8);

export async function createBrand(overrides: Partial<NewBrand> = {}) {
  const suffix = uniqueSuffix();
  const [brand] = await db
    .insert(brands)
    .values({ slug: `brand-${suffix}`, name: `Brand ${suffix}`, ...overrides })
    .returning();
  return brand;
}

export async function createProduct(brandId: string, overrides: Partial<NewProduct> = {}) {
  const [product] = await db
    .insert(products)
    .values({ brandId, code: `P${uniqueSuffix()}`, name: "Test product", ...overrides })
    .returning();
  return product;
}

export async function createVariant(
  brandId: string,
  productId: string,
  overrides: Partial<NewVariant> = {},
) {
  const [variant] = await db
    .insert(productVariants)
    .values({ brandId, productId, sku: `SKU-${uniqueSuffix()}`, color: "BLK", size: "M", ...overrides })
    .returning();
  return variant;
}
