import { defineConfig } from "vitest/config";
import { OPENAI_ENV } from "./src/shared/infrastructure/llm/openai.config.ts";
import { toTestDatabaseUrl } from "./tests/integration/setup/test-database.ts";

const databaseUrl = process.env.DATABASE_URL;

const withoutRealLlm = { [OPENAI_ENV.apiKey]: "" };

export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: "unit",
          include: ["tests/unit/**/*.test.ts"],
          env: withoutRealLlm,
        },
      },
      {
        test: {
          name: "integration",
          include: ["tests/integration/**/*.test.ts"],
          globalSetup: ["tests/integration/setup/global-setup.ts"],
          setupFiles: ["tests/integration/setup/database.ts"],
          fileParallelism: false,
          env: {
            ...withoutRealLlm,
            ...(databaseUrl ? { DATABASE_URL: toTestDatabaseUrl(databaseUrl) } : {}),
          },
        },
      },
    ],
  },
});
