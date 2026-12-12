import { Hono } from "hono";
import { logger } from "hono/logger";
import { createCatalogModule } from "./modules/catalog/catalog.module";
import {
  BRAND_SCOPE_PATH,
  type BrandScopeEnv,
} from "./modules/catalog/interfaces/http/brand-scope.middleware";
import { createQuotationsModule } from "./modules/quotations/quotations.module";
import type { LlmService } from "./shared/domain/services/llm.service";
import { handleError, handleNotFound } from "./shared/interfaces/http/error-handler.middleware";
import { healthRoutes } from "./shared/interfaces/http/health.routes";

export function createApp(options: { llm?: LlmService } = {}) {
  const catalog = createCatalogModule();
  const quotations = createQuotationsModule(options);
  const brandScopedRoutes = new Hono<BrandScopeEnv>()
    .use(catalog.brandScope)
    .route("/", catalog.brandRoutes)
    .route("/", quotations.routes);

  const app = new Hono().basePath("/api");
  app.use(logger());
  app.onError(handleError);
  app.notFound(handleNotFound);

  const routes = app
    .route("/", healthRoutes)
    .route("/", catalog.routes)
    .route(BRAND_SCOPE_PATH, brandScopedRoutes);

  async function recoverQuotations() {
    for (const brand of await catalog.listBrands.execute()) {
      await quotations.recover({ brandId: brand.id });
    }
  }

  return { app: routes, recoverQuotations, drained: quotations.drained };
}

const { app, recoverQuotations } = createApp();
export type AppType = typeof app;
export { recoverQuotations };
export default app;
