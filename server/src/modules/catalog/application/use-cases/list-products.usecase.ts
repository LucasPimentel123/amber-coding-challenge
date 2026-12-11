import type { Page, PageRequest } from "../../../../shared/domain/types/page";
import { NotImplementedException } from "../../../../shared/exceptions/not-implemented.exception";
import type { ProductSummary } from "../../domain/types/product";

type ListProductsInput = { brandId: string } & PageRequest;

export default class ListProductsUseCase {
  async execute(input: ListProductsInput): Promise<Page<ProductSummary>> {
    throw new NotImplementedException("Listing products");
  }
}
