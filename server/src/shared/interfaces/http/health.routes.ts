import { Hono } from "hono";
import { isDatabaseAvailable } from "../../infrastructure/database";

export const healthRoutes = new Hono()
  .get("/hello", (c) => c.json({ message: "hello world" }))
  .get("/health", async (c) => {
    if (await isDatabaseAvailable()) {
      return c.json({ status: "ok", database: "up" });
    }
    return c.json({ status: "error", database: "down" }, 503);
  });
