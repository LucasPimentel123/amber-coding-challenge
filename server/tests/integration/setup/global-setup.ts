import { spawnSync } from "node:child_process";
import postgres from "postgres";
import type { TestProject } from "vitest/node";
import {
  assertTestDatabase,
  maintenanceDatabaseUrl,
  testDatabaseName,
} from "./test-database";

const PUSH_SCRIPT = "src/shared/infrastructure/database/push.ts";

async function createDatabaseIfMissing(testDatabaseUrl: string) {
  const name = testDatabaseName(testDatabaseUrl);
  const pgClient = postgres(maintenanceDatabaseUrl(testDatabaseUrl), { onnotice: () => {} });
  try {
    const existing = await pgClient`SELECT 1 FROM pg_database WHERE datname = ${name}`;
    if (existing.length === 0) {
      await pgClient`CREATE DATABASE ${pgClient(name)}`;
    }
  } finally {
    await pgClient.end();
  }
}

function pushSchema(testDatabaseUrl: string) {
  const result = spawnSync(process.execPath, [PUSH_SCRIPT], {
    env: { ...process.env, DATABASE_URL: testDatabaseUrl },
    encoding: "utf8",
  });
  if (result.status !== 0) {
    throw new Error(`Schema push to the test database failed:\n${result.stdout}${result.stderr}`);
  }
}

export default async function setup(project: TestProject) {
  const testDatabaseUrl = project.config.env.DATABASE_URL;
  assertTestDatabase(testDatabaseUrl);
  await createDatabaseIfMissing(testDatabaseUrl);
  pushSchema(testDatabaseUrl);
}
