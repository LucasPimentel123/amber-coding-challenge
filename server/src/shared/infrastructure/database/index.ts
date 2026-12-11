import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  throw new Error("DATABASE_URL is not set");
}

export const sql = postgres(databaseUrl);

export const db = drizzle(sql, { schema, casing: "snake_case" });

export type Db = typeof db;

export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
