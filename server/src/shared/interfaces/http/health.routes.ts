import { Hono } from "hono";
import { sql } from "../../infrastructure/database";

export const healthRoutes = new Hono()
  .get("/hello", (c) => c.json({ message: "hello world" }))
  .get("/health", async (c) => {
    try {
      await sql`select 1`;
      return c.json({ status: "ok", database: "up" });
    } catch (error) {
      console.error("Database health check failed", error);
      return c.json({ status: "error", database: "down" }, 503);
    }
  });
