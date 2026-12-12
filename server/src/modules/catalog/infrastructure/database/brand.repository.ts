import { desc, eq } from "drizzle-orm";
import type { Db } from "../../../../shared/infrastructure/database";
import type { BrandRepository } from "../../domain/repositories/brand.repository.interface";
import type { Brand } from "../../domain/types/brand";
import { brands } from "./catalog.schema";

const brandColumns = { id: brands.id, slug: brands.slug, name: brands.name };

export default class DrizzleBrandRepository implements BrandRepository {
  constructor(private readonly db: Db) {}

  list(): Promise<Brand[]> {
    return this.db.select(brandColumns).from(brands).orderBy(desc(brands.name));
  }

  async findBySlug({ slug }: { slug: string }): Promise<Brand | null> {
    const [brand] = await this.db.select(brandColumns).from(brands).where(eq(brands.slug, slug));
    return brand ?? null;
  }
}
