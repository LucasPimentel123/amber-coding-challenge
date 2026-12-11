import { defineConfig } from "drizzle-kit";

// No migrations: `drizzle-kit push` syncs the schema on startup (see Decisions.md, 004).
export default defineConfig({
  dialect: "postgresql",
  schema: "./src/db/schema.ts",
  casing: "snake_case",
  dbCredentials: {
    url: process.env.DATABASE_URL!,
  },
});
