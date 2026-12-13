import { db } from "../../shared/infrastructure/database";
import BrandScopedDatabase from "../../shared/infrastructure/database/brand-scoped-database";
import ExecutePurchaseOrderUseCase from "./application/use-cases/execute-purchase-order.usecase";
import { prepareDraft } from "./infrastructure/database/order-source";
import { recoverOrders } from "./infrastructure/database/recover-orders";
import DrizzlePurchaseOrderRepository, {
  findOrderForNegotiation,
} from "./infrastructure/database/purchase-order.repository";
import { purchaseOrderRoutes } from "./interfaces/http/purchase-orders.routes";

export function createPurchaseOrdersModule() {
  const database = new BrandScopedDatabase(db);
  const repository = new DrizzlePurchaseOrderRepository(database);
  return {
    recover: ({ brandId }: { brandId: string }) => recoverOrders({ database, brandId }),
    routes: purchaseOrderRoutes({
      repository,
      execute: new ExecutePurchaseOrderUseCase(repository),
    }),
    negotiationOrders: { prepareDraft, findOrderForNegotiation },
  };
}
