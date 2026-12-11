import { pageOffset, toPagination } from "../../../../shared/domain/rules/pagination";
import type { Page, PageRequest } from "../../../../shared/domain/types/page";
import type { ProductRepository } from "../../domain/repositories/product.repository.interface";
import { sortSizes } from "../../domain/rules/size-order";
import type { ProductSummary } from "../../domain/types/product";

type ListProductsInput = { brandId: string } & PageRequest;

export default class ListProductsUseCase {
  constructor(private readonly products: ProductRepository) {}

  async execute({ brandId, page, pageSize }: ListProductsInput): Promise<Page<ProductSummary>> {
    const { items, total } = await this.products.findSummaries({
      brandId,
      limit: pageSize,
      offset: pageOffset({ page, pageSize }),
    });
    return {
      items: items.map((product) => ({ ...product, sizes: sortSizes(product.sizes) })),
      pagination: toPagination({ page, pageSize, total }),
    };
  }
}
