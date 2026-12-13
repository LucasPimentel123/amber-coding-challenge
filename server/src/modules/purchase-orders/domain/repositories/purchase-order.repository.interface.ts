import type {
  IssuePurchaseOrder,
  OrderSource,
  PurchaseOrderReceipt,
  PurchaseOrderSnapshot,
} from "../types/purchase-order";

interface LockedNegotiation {
  existing: PurchaseOrderReceipt | undefined;
  loadSource(): Promise<OrderSource>;
  save(snapshot: PurchaseOrderSnapshot): Promise<PurchaseOrderReceipt>;
}

export interface IssuanceTransaction<T> extends IssuePurchaseOrder {
  work: (locked: LockedNegotiation) => Promise<T>;
}

export interface PurchaseOrderRepository {
  withLockedNegotiation<T>(input: IssuanceTransaction<T>): Promise<T>;
}
