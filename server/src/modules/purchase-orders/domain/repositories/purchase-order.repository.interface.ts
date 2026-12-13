import type { PageRequest, Pagination } from "../../../../shared/domain/types/page";
import type {
  OrderSource,
  PurchaseOrder,
  PurchaseOrderKey,
  PurchaseOrderSummary,
} from "../types/purchase-order";

interface LockedOrder {
  order: PurchaseOrder;
  loadSource(): Promise<OrderSource>;
  issue(): Promise<PurchaseOrder>;
}

export interface OrderExecution extends PurchaseOrderKey {
  work: (locked: LockedOrder) => Promise<PurchaseOrder>;
}

export interface PurchaseOrderRepository {
  list(
    input: PageRequest & { brandId: string },
  ): Promise<{ data: PurchaseOrderSummary[]; pagination: Pagination }>;
  get(key: PurchaseOrderKey): Promise<PurchaseOrder>;
  withLockedOrder(input: OrderExecution): Promise<PurchaseOrder>;
}
