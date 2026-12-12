import { and, asc, count, eq, ilike, or, type SQL } from "drizzle-orm";
import type { PageSlice } from "../../../../shared/domain/types/page";
import type { Tx } from "../../../../shared/infrastructure/database";
import type BrandScopedDatabase from "../../../../shared/infrastructure/database/brand-scoped-database";
import type { ProductRepository } from "../../domain/repositories/product.repository.interface";
import type { ProductVariant } from "../../domain/types/product";
import { products, productVariants } from "./catalog.schema";

const variantColumns = {
  id: productVariants.id,
  sku: productVariants.sku,
  parentCode: products.code,
  name: products.name,
  color: productVariants.color,
  size: productVariants.size,
};

export function selectVariants({
  tx,
  brandId,
  filter,
}: {
  tx: Tx;
  brandId: string;
  filter?: SQL;
}) {
  return tx
    .select(variantColumns)
    .from(productVariants)
    .innerJoin(
      products,
      and(eq(products.brandId, productVariants.brandId), eq(products.id, productVariants.productId)),
    )
    .where(and(eq(productVariants.brandId, brandId), filter));
}

interface FindVariantsInput {
  brandId: string;
  search?: string;
  limit: number;
  offset: number;
}

export default class DrizzleProductRepository implements ProductRepository {
  constructor(private readonly database: BrandScopedDatabase) {}

  findVariants({
    brandId,
    search,
    limit,
    offset,
  }: FindVariantsInput): Promise<PageSlice<ProductVariant>> {
    return this.database.run({
      brandId,
      work: async (tx) => {
        const filter = search === undefined ? undefined : matchesSearch(search);
        const [items, [{ total }]] = await Promise.all([
          selectVariants({ tx, brandId, filter })
            .orderBy(asc(products.name), asc(products.code), asc(productVariants.sku))
            .limit(limit)
            .offset(offset),
          tx
            .select({ total: count() })
            .from(selectVariants({ tx, brandId, filter }).as("matching_variants")),
        ]);
        return { items, total };
      },
    });
  }
}

function matchesSearch(search: string) {
  const pattern = `%${search.replace(/[\\%_]/g, (character) => `\\${character}`)}%`;
  return or(ilike(productVariants.sku, pattern), ilike(products.name, pattern));
}
