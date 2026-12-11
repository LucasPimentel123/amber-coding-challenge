import { getTableName } from "drizzle-orm";
import { afterAll, beforeEach } from "vitest";
import { sql as pgClient } from "../../../src/shared/infrastructure/database";
import { schemaTables } from "../../../src/shared/infrastructure/database/schema-tables";
import { assertTestDatabase } from "./test-database";

assertTestDatabase(process.env.DATABASE_URL);

const tableNames = schemaTables.map((table) => getTableName(table));

beforeEach(async () => {
  await pgClient`TRUNCATE ${pgClient(tableNames)} RESTART IDENTITY CASCADE`;
});

afterAll(async () => {
  await pgClient.end();
});
