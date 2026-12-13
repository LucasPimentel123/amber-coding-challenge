import { db } from "../../shared/infrastructure/database";
import BrandScopedDatabase from "../../shared/infrastructure/database/brand-scoped-database";
import IssuePurchaseOrderUseCase from "./application/use-cases/issue-purchase-order.usecase";
import DrizzlePurchaseOrderRepository from "./infrastructure/database/purchase-order.repository";
import { purchaseOrderRoutes } from "./interfaces/http/purchase-orders.routes";

export function createPurchaseOrdersModule() {
  const repository = new DrizzlePurchaseOrderRepository(new BrandScopedDatabase(db));
  return { routes: purchaseOrderRoutes({ issue: new IssuePurchaseOrderUseCase(repository) }) };
}
