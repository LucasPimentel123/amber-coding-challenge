import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    name: "evals",
    include: ["tests/evals/**/*.eval.ts"],
    testTimeout: 300_000,
  },
});
