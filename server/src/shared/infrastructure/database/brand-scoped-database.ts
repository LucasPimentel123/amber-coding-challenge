import { sql } from "drizzle-orm";
import type { Db, Tx } from ".";
import { APP_ROLE, BRAND_ID_SETTING } from "./brand-isolation";

interface BrandScopedWork<T> {
  brandId: string;
  work: (tx: Tx) => Promise<T>;
}

export default class BrandScopedDatabase {
  constructor(private readonly db: Db) {}

  run<T>({ brandId, work }: BrandScopedWork<T>): Promise<T> {
    return this.db.transaction(async (tx) => {
      await tx.execute(
        sql`SELECT set_config('role', ${APP_ROLE}, true), set_config(${BRAND_ID_SETTING}, ${brandId}, true)`,
      );
      return work(tx);
    });
  }
}
