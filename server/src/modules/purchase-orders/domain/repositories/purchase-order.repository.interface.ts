import type { OrderSource, PurchaseOrder, PurchaseOrderKey } from "../types/purchase-order";

interface LockedOrder {
  order: PurchaseOrder;
  loadSource(): Promise<OrderSource>;
  issue(): Promise<PurchaseOrder>;
}

export interface OrderExecution extends PurchaseOrderKey {
  work: (locked: LockedOrder) => Promise<PurchaseOrder>;
}

export interface PurchaseOrderRepository {
  get(key: PurchaseOrderKey): Promise<PurchaseOrder>;
  withLockedOrder(input: OrderExecution): Promise<PurchaseOrder>;
}
