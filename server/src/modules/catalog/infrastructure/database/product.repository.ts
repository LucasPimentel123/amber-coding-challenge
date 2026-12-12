import { and, asc, eq } from "drizzle-orm";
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

export function selectVariants({ tx, brandId }: { tx: Tx; brandId: string }) {
  return tx
    .select(variantColumns)
    .from(productVariants)
    .innerJoin(
      products,
      and(eq(products.brandId, productVariants.brandId), eq(products.id, productVariants.productId)),
    )
    .where(eq(productVariants.brandId, brandId));
}

interface FindVariantsInput {
  brandId: string;
  limit: number;
  offset: number;
}

export default class DrizzleProductRepository implements ProductRepository {
  constructor(private readonly database: BrandScopedDatabase) {}

  findVariants({ brandId, limit, offset }: FindVariantsInput): Promise<PageSlice<ProductVariant>> {
    return this.database.run({
      brandId,
      work: async (tx) => {
        const [items, total] = await Promise.all([
          selectVariants({ tx, brandId })
            .orderBy(asc(products.name), asc(products.code), asc(productVariants.sku))
            .limit(limit)
            .offset(offset),
          tx.$count(productVariants, eq(productVariants.brandId, brandId)),
        ]);
        return { items, total };
      },
    });
  }
}
