import type { Brand } from "../types/brand";

export interface BrandRepository {
  list(): Promise<Brand[]>;
  findBySlug(input: { slug: string }): Promise<Brand | null>;
}
