import { Hono } from "hono";
import { logger } from "hono/logger";
import { createCatalogModule } from "./modules/catalog/catalog.module";
import {
  BRAND_SCOPE_PATH,
  type BrandScopeEnv,
} from "./modules/catalog/interfaces/http/brand-scope.middleware";
import { handleError, handleNotFound } from "./shared/interfaces/http/error-handler.middleware";
import { healthRoutes } from "./shared/interfaces/http/health.routes";

const catalog = createCatalogModule();

const brandScopedRoutes = new Hono<BrandScopeEnv>()
  .use(catalog.brandScope)
  .route("/", catalog.brandRoutes);

const app = new Hono().basePath("/api");

app.use(logger());
app.onError(handleError);
app.notFound(handleNotFound);

const routes = app
  .route("/", healthRoutes)
  .route("/", catalog.routes)
  .route(BRAND_SCOPE_PATH, brandScopedRoutes);

export type AppType = typeof routes;
export default app;
