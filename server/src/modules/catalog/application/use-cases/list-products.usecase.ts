import { pageOffset, toPagination } from "../../../../shared/domain/rules/pagination";
import type { Page, PageRequest } from "../../../../shared/domain/types/page";
import type { ProductRepository } from "../../domain/repositories/product.repository.interface";
import type { ProductVariant } from "../../domain/types/product";

type ListProductsInput = { brandId: string; search?: string } & PageRequest;

export default class ListProductsUseCase {
  constructor(private readonly products: ProductRepository) {}

  async execute({
    brandId,
    search,
    page,
    pageSize,
  }: ListProductsInput): Promise<Page<ProductVariant>> {
    const { items, total } = await this.products.findVariants({
      brandId,
      search: search || undefined,
      limit: pageSize,
      offset: pageOffset({ page, pageSize }),
    });
    return { items, pagination: toPagination({ page, pageSize, total }) };
  }
}
