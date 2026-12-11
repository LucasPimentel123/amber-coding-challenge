import { and, asc, eq, isNotNull, sql } from "drizzle-orm";
import type { PageSlice } from "../../../../shared/domain/types/page";
import type BrandScopedDatabase from "../../../../shared/infrastructure/database/brand-scoped-database";
import type { ProductRepository } from "../../domain/repositories/product.repository.interface";
import type { ProductSummary } from "../../domain/types/product";
import { products, productVariants } from "./catalog.schema";

const summaryColumns = {
  id: products.id,
  code: products.code,
  name: products.name,
  variantCount: sql<number>`count(${productVariants.id})::int`,
  colors: sql<string[]>`coalesce(array_agg(DISTINCT ${productVariants.color} ORDER BY ${productVariants.color}) FILTER (WHERE ${isNotNull(productVariants.color)}), '{}')`,
  sizes: sql<string[]>`coalesce(array_agg(DISTINCT ${productVariants.size}) FILTER (WHERE ${isNotNull(productVariants.size)}), '{}')`,
};

interface FindSummariesInput {
  brandId: string;
  limit: number;
  offset: number;
}

export default class DrizzleProductRepository implements ProductRepository {
  constructor(private readonly database: BrandScopedDatabase) {}

  findSummaries({ brandId, limit, offset }: FindSummariesInput): Promise<PageSlice<ProductSummary>> {
    return this.database.run({
      brandId,
      work: async (tx) => {
        const ofBrand = eq(products.brandId, brandId);
        const [items, total] = await Promise.all([
          tx
            .select(summaryColumns)
            .from(products)
            .leftJoin(
              productVariants,
              and(
                eq(productVariants.brandId, products.brandId),
                eq(productVariants.productId, products.id),
              ),
            )
            .where(ofBrand)
            .groupBy(products.id)
            .orderBy(asc(products.code))
            .limit(limit)
            .offset(offset),
          tx.$count(products, ofBrand),
        ]);
        return { items, total };
      },
    });
  }
}
