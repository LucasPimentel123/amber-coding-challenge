import type { PurchaseOrderRepository } from "../../domain/repositories/purchase-order.repository.interface";
import {
  purchaseOrderSnapshot,
  requireUnchangedTerms,
} from "../../domain/rules/purchase-order-snapshot";
import type { PurchaseOrderKey } from "../../domain/types/purchase-order";

export default class ExecutePurchaseOrderUseCase {
  constructor(private readonly repository: PurchaseOrderRepository) {}

  execute(key: PurchaseOrderKey) {
    return this.repository.withLockedOrder({
      ...key,
      work: async ({ order, loadSource, issue }) => {
        if (order.status === "issued") return order;

        const source = await loadSource();
        const current = purchaseOrderSnapshot({ ...source, offerId: order.offerId });
        requireUnchangedTerms({ draft: order, current });
        return issue();
      },
    });
  }
}
