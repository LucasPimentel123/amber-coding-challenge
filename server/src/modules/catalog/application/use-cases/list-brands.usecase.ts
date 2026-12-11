import type { BrandRepository } from "../../domain/repositories/brand.repository.interface";
import type { Brand } from "../../domain/types/brand";

export default class ListBrandsUseCase {
  constructor(private readonly brands: BrandRepository) {}

  execute(): Promise<Brand[]> {
    return this.brands.list();
  }
}
