import type { Brand } from "../types/brand";

export interface BrandRepository {
  findBySlug(input: { slug: string }): Promise<Brand | null>;
}
