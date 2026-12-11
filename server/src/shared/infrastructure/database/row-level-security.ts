import { type SQL, sql } from "drizzle-orm";
import { getTableConfig, type PgPolicy, type PgTable } from "drizzle-orm/pg-core";
import { db, sql as pgClient } from ".";
import { APP_ROLE } from "./brand-isolation";
import { schemaTables } from "./schema-tables";

export async function ensureAppRole() {
  const existing = await pgClient`SELECT 1 FROM pg_roles WHERE rolname = ${APP_ROLE}`;
  if (existing.length === 0) {
    await pgClient`CREATE ROLE ${pgClient(APP_ROLE)} NOLOGIN`;
  }
}

export async function grantAppRole() {
  await pgClient`GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO ${pgClient(APP_ROLE)}`;
}

// `drizzle-kit push` (0.31) creates policies without their USING and WITH CHECK expressions and never
// compares them afterwards, so they are applied here from the schema declarations.
export async function applyPolicyExpressions() {
  await db.transaction(async (tx) => {
    for (const table of schemaTables) {
      const policies = getTableConfig(table).policies.filter(
        (policy) => policy.using || policy.withCheck,
      );
      for (const policy of policies) {
        await tx.execute(alterPolicyExpressions({ table, policy }));
      }
    }
  });
}

function alterPolicyExpressions({ table, policy }: { table: PgTable; policy: PgPolicy }): SQL {
  const expressions = [
    policy.using && sql`USING (${policy.using})`,
    policy.withCheck && sql`WITH CHECK (${policy.withCheck})`,
  ].filter((expression) => expression !== undefined);
  return sql`ALTER POLICY ${sql.identifier(policy.name)} ON ${table} ${sql.join(expressions, sql` `)}`;
}
