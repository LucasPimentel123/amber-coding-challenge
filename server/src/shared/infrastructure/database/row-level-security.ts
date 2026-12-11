import { type SQL, sql } from "drizzle-orm";
import { getTableConfig, type PgPolicy, type PgTable } from "drizzle-orm/pg-core";
import postgres from "postgres";
import { db } from ".";
import { schemaTables } from "./schema-tables";

// A concurrent CREATE ROLE that loses the race fails with unique_violation on pg_authid, not with
// duplicate_object.
const DUPLICATE_ROLE_ERROR_CODES = new Set(["42710", "23505"]);

interface RoleInput {
  client: postgres.Sql;
  role: string;
}

interface RoleAttributes {
  superuser: boolean;
  bypassRls: boolean;
}

async function roleExists({ client, role }: RoleInput) {
  const existing = await client`SELECT 1 FROM pg_roles WHERE rolname = ${role}`;
  return existing.length > 0;
}

function isDuplicateRoleError(error: unknown) {
  return error instanceof postgres.PostgresError && DUPLICATE_ROLE_ERROR_CODES.has(error.code);
}

export async function ensureRole({ client, role }: RoleInput) {
  if (await roleExists({ client, role })) {
    return;
  }
  try {
    await client`CREATE ROLE ${client(role)} NOLOGIN`;
  } catch (error) {
    if (!isDuplicateRoleError(error)) {
      throw error;
    }
  }
}

export async function grantTableAccess({ client, role }: RoleInput) {
  await client`GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO ${client(role)}`;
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

async function roleAttributes({ client, role }: RoleInput): Promise<RoleAttributes> {
  const [attributes] = await client<RoleAttributes[]>`
    SELECT rolsuper AS superuser, rolbypassrls AS "bypassRls" FROM pg_roles WHERE rolname = ${role}`;
  if (!attributes) {
    throw new Error(`The role "${role}" does not exist`);
  }
  return attributes;
}

async function rlsTablesOwnedBy({ client, role }: RoleInput): Promise<string[]> {
  const tables = await client<{ name: string }[]>`
    SELECT relname AS name FROM pg_class
    WHERE relnamespace = 'public'::regnamespace AND relrowsecurity
      AND pg_has_role(${role}, relowner, 'USAGE')
    ORDER BY relname`;
  return tables.map((table) => table.name);
}

export async function assertRoleIsSubjectToRls({ client, role }: RoleInput) {
  const attributes = await roleAttributes({ client, role });
  const ownedTables = await rlsTablesOwnedBy({ client, role });
  const bypasses = [
    attributes.superuser && "it is a superuser",
    attributes.bypassRls && "it has BYPASSRLS",
    ownedTables.length > 0 && `it owns, or is a member of the owner of, ${ownedTables.join(", ")}`,
  ].filter((reason) => typeof reason === "string");

  if (bypasses.length > 0) {
    throw new Error(
      `The role "${role}" bypasses row-level security: ${bypasses.join("; ")}. ` +
        "Brand isolation needs a role without those privileges: if POSTGRES_USER is that role, choose another user.",
    );
  }
}
