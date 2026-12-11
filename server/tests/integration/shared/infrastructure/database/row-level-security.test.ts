import { randomUUID } from "node:crypto";
import postgres from "postgres";
import { afterEach, describe, expect, it } from "vitest";
import { sql as pgClient } from "../../../../../src/shared/infrastructure/database";
import {
  APP_ROLE,
  BRAND_ID_SETTING,
} from "../../../../../src/shared/infrastructure/database/brand-isolation";
import {
  assertRoleIsSubjectToRls,
  ensureRole,
} from "../../../../../src/shared/infrastructure/database/row-level-security";
import { assertTestDatabase } from "../../../setup/test-database";

interface BrandScopedTable {
  table: string;
  rlsEnabled: boolean;
  using: string | null;
  withCheck: string | null;
}

const temporaryRoles: string[] = [];

function aTemporaryRoleName() {
  const role = `rls_test_${randomUUID().slice(0, 8)}`;
  temporaryRoles.push(role);
  return role;
}

async function createTemporaryRole(attributes = "") {
  const role = aTemporaryRoleName();
  await pgClient.unsafe(`CREATE ROLE ${role} NOLOGIN ${attributes}`);
  return role;
}

afterEach(async () => {
  for (const role of temporaryRoles.splice(0)) {
    await pgClient`DROP ROLE IF EXISTS ${pgClient(role)}`;
  }
});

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

async function openConnections(count: number) {
  assertTestDatabase(process.env.DATABASE_URL);
  const url = process.env.DATABASE_URL;
  const connections = Array.from({ length: count }, () => postgres(url, { max: 1 }));
  await Promise.all(connections.map((connection) => connection`SELECT 1`));
  return connections;
}

describe("ensureRole", () => {
  it("creates the role once when several setups run it at the same time", async () => {
    const role = aTemporaryRoleName();
    const setups = await openConnections(4);

    try {
      await Promise.all(setups.map((client) => ensureRole({ client, role })));
    } finally {
      await Promise.all(setups.map((client) => client.end()));
    }

    const roles = await pgClient`SELECT 1 FROM pg_roles WHERE rolname = ${role}`;
    expect(roles).toHaveLength(1);
  });
});

describe("assertRoleIsSubjectToRls", () => {
  it("accepts the application role", async () => {
    await expect(assertRoleIsSubjectToRls({ client: pgClient, role: APP_ROLE })).resolves.toBeUndefined();
  });

  it("rejects a superuser", async () => {
    const role = await createTemporaryRole("SUPERUSER");

    await expect(assertRoleIsSubjectToRls({ client: pgClient, role })).rejects.toThrow("it is a superuser");
  });

  it("rejects a role with BYPASSRLS", async () => {
    const role = await createTemporaryRole("BYPASSRLS");

    await expect(assertRoleIsSubjectToRls({ client: pgClient, role })).rejects.toThrow("it has BYPASSRLS");
  });

  it("rejects a member of the owner of the brand-scoped tables", async () => {
    const role = await createTemporaryRole();
    const [{ owner }] = await pgClient<{ owner: string }[]>`
      SELECT tableowner AS owner FROM pg_tables WHERE schemaname = 'public' AND tablename = 'products'`;
    await pgClient`GRANT ${pgClient(owner)} TO ${pgClient(role)}`;

    await expect(assertRoleIsSubjectToRls({ client: pgClient, role })).rejects.toThrow(
      "it owns, or is a member of the owner of, product_variants, products",
    );
  });

  it("names a role that does not exist", async () => {
    const role = aTemporaryRoleName();

    await expect(assertRoleIsSubjectToRls({ client: pgClient, role })).rejects.toThrow(`The role "${role}" does not exist`);
  });
});
