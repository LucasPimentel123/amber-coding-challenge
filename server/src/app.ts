import { Hono } from "hono";
import { logger } from "hono/logger";
import { healthRoutes } from "./shared/interfaces/http/health.routes";

const app = new Hono().basePath("/api");

app.use(logger());

const routes = app.route("/", healthRoutes);

export type AppType = typeof routes;
export default app;
