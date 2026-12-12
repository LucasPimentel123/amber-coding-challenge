import type { PageSlice } from "../../../../shared/domain/types/page";
import type { ProductVariant } from "../types/product";

export interface ProductRepository {
  findVariants(input: {
    brandId: string;
    search?: string;
    limit: number;
    offset: number;
  }): Promise<PageSlice<ProductVariant>>;
}
