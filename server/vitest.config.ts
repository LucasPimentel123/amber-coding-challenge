import { defineConfig } from "vitest/config";
import { toTestDatabaseUrl } from "./tests/integration/setup/test-database.ts";

const databaseUrl = process.env.DATABASE_URL;

export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: "unit",
          include: ["tests/unit/**/*.test.ts"],
        },
      },
      {
        test: {
          name: "integration",
          include: ["tests/integration/**/*.test.ts"],
          globalSetup: ["tests/integration/setup/global-setup.ts"],
          setupFiles: ["tests/integration/setup/database.ts"],
          fileParallelism: false,
          env: databaseUrl ? { DATABASE_URL: toTestDatabaseUrl(databaseUrl) } : {},
        },
      },
    ],
  },
});
