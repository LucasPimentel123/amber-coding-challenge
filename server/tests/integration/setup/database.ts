import { getTableName, is } from "drizzle-orm";
import { PgTable } from "drizzle-orm/pg-core";
import { afterAll, beforeEach } from "vitest";
import { sql as pgClient } from "../../../src/shared/infrastructure/database";
import * as schema from "../../../src/shared/infrastructure/database/schema";
import { assertTestDatabase } from "./test-database";

assertTestDatabase(process.env.DATABASE_URL);

const tableNames = Object.values(schema)
  .filter((value) => is(value, PgTable))
  .map((table) => getTableName(table));

beforeEach(async () => {
  await pgClient`TRUNCATE ${pgClient(tableNames)} RESTART IDENTITY CASCADE`;
});

afterAll(async () => {
  await pgClient.end();
});
