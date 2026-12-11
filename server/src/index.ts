import { Hono } from "hono";
import { logger } from "hono/logger";
import { sql } from "./db";

const app = new Hono().basePath("/api");

app.use(logger());

app.get("/hello", (c) => c.json({ message: "hello world" }));

app.get("/health", async (c) => {
  try {
    await sql`select 1`;
    return c.json({ status: "ok", database: "up" });
  } catch (error) {
    console.error("Database health check failed", error);
    return c.json({ status: "error", database: "down" }, 503);
  }
});

export default {
  port: Number(process.env.PORT ?? 3000),
  fetch: app.fetch,
};
