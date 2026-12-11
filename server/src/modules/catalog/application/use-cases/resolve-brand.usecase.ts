import { NotFoundException } from "../../../../shared/exceptions/not-found.exception";
import type { BrandRepository } from "../../domain/repositories/brand.repository.interface";
import type { Brand } from "../../domain/types/brand";

export default class ResolveBrandUseCase {
  constructor(private readonly brands: BrandRepository) {}

  async execute({ slug }: { slug: string }): Promise<Brand> {
    const brand = await this.brands.findBySlug({ slug });
    if (!brand) {
      throw new NotFoundException(`Brand "${slug}" not found`);
    }
    return brand;
  }
}
