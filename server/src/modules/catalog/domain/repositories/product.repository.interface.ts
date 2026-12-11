import type { PageSlice } from "../../../../shared/domain/types/page";
import type { ProductSummary } from "../types/product";

export interface ProductRepository {
  findSummaries(input: {
    brandId: string;
    limit: number;
    offset: number;
  }): Promise<PageSlice<ProductSummary>>;
}
