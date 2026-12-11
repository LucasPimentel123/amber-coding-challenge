import { expect, it } from "vitest";
import { sql as pgClient } from "../../../../../src/shared/infrastructure/database";
import { BRAND_ID_SETTING } from "../../../../../src/shared/infrastructure/database/brand-isolation";

interface BrandScopedTable {
  table: string;
  rlsEnabled: boolean;
  using: string | null;
  withCheck: string | null;
}

it("isolates every table with a brand_id column by brand", async () => {
  const tables = await pgClient<BrandScopedTable[]>`
    SELECT c.table_name AS table, k.relrowsecurity AS "rlsEnabled", p.qual AS using, p.with_check AS "withCheck"
    FROM information_schema.columns c
    JOIN pg_class k ON k.relname = c.table_name AND k.relnamespace = 'public'::regnamespace
    LEFT JOIN pg_policies p ON p.tablename = c.table_name AND p.schemaname = 'public'
    WHERE c.table_schema = 'public' AND c.column_name = 'brand_id'
    ORDER BY c.table_name`;

  expect(tables.length).toBeGreaterThan(0);
  for (const table of tables) {
    expect(table).toEqual({
      table: table.table,
      rlsEnabled: true,
      using: expect.stringContaining(BRAND_ID_SETTING),
      withCheck: expect.stringContaining(BRAND_ID_SETTING),
    });
  }
});
