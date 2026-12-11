import { sql } from "drizzle-orm";
import { type AnyPgColumn, pgPolicy, pgRole } from "drizzle-orm/pg-core";

export const APP_ROLE = "amber_app";
export const BRAND_ID_SETTING = "app.brand_id";

export const appRole = pgRole(APP_ROLE).existing();

// After a transaction-local set_config ends, a custom setting reads back as '' (not NULL) for the rest
// of the session, so it is turned into NULL before the cast.
const activeBrandId = sql.raw(`nullif(current_setting('${BRAND_ID_SETTING}', true), '')::uuid`);

export function brandIsolationPolicy(brandId: AnyPgColumn) {
  const ownBrand = sql`${brandId} = ${activeBrandId}`;
  return pgPolicy("brand_isolation", { for: "all", to: appRole, using: ownBrand, withCheck: ownBrand });
}
