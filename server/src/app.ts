import { Hono } from "hono";
import { logger } from "hono/logger";
import { createCatalogModule } from "./modules/catalog/catalog.module";
import {
  BRAND_SCOPE_PATH,
  type BrandScopeEnv,
} from "./modules/catalog/interfaces/http/brand-scope.middleware";
import { createNegotiationsModule } from "./modules/negotiations/negotiations.module";
import { createPurchaseOrdersModule } from "./modules/purchase-orders/purchase-orders.module";
import { createQuotationsModule } from "./modules/quotations/quotations.module";
import type { LlmService } from "./shared/domain/services/llm.service";
import { createLlmService, LLM_PROVIDERS } from "./shared/infrastructure/llm";
import { handleError, handleNotFound } from "./shared/interfaces/http/error-handler.middleware";
import { healthRoutes } from "./shared/interfaces/http/health.routes";

export function createApp(options: { llm?: LlmService } = {}) {
  const catalog = createCatalogModule();
  const llm = options.llm ?? createLlmService({ provider: LLM_PROVIDERS.openai });
  const quotations = createQuotationsModule({ llm });
  const purchaseOrders = createPurchaseOrdersModule();
  const negotiations = createNegotiationsModule({ llm, orders: purchaseOrders.negotiationOrders });
  const brandScopedRoutes = new Hono<BrandScopeEnv>()
    .use(catalog.brandScope)
    .route("/", catalog.brandRoutes)
    .route("/", quotations.routes)
    .route("/", negotiations.routes)
    .route("/", purchaseOrders.routes);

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

  async function recoverNegotiations() {
    for (const brand of await catalog.listBrands.execute()) {
      await purchaseOrders.recover({ brandId: brand.id });
      await negotiations.recover({ brandId: brand.id });
    }
  }

  async function drained() {
    await Promise.all([quotations.drained(), negotiations.drained()]);
  }

  return { app: routes, recoverQuotations, recoverNegotiations, drained };
}

const { app, recoverQuotations, recoverNegotiations } = createApp();
export type AppType = typeof app;
export { recoverQuotations, recoverNegotiations };
export default app;
