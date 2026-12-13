import { ConflictException } from "../../../../shared/exceptions/conflict.exception";
import type { PurchaseOrderRepository } from "../../domain/repositories/purchase-order.repository.interface";
import {
  purchaseOrderSnapshot,
  requireCurrentWinner,
} from "../../domain/rules/purchase-order-snapshot";
import type { IssuePurchaseOrder } from "../../domain/types/purchase-order";

export default class IssuePurchaseOrderUseCase {
  constructor(private readonly repository: PurchaseOrderRepository) {}

  execute(input: IssuePurchaseOrder) {
    return this.repository.withLockedNegotiation({
      ...input,
      work: async ({ status, recommendedOfferId, existing, loadSource, save }) => {
        if (existing && existing.offerId !== input.offerId) {
          throw new ConflictException("A purchase order already exists for another offer.");
        }
        if (existing) return { order: existing, created: false };

        requireCurrentWinner({ status, recommendedOfferId, offerId: input.offerId });
        const source = await loadSource();
        const snapshot = purchaseOrderSnapshot({ ...source, offerId: input.offerId });
        return { order: await save(snapshot), created: true };
      },
    });
  }
}
