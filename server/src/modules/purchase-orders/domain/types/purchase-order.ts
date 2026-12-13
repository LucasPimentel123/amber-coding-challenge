import type { NegotiationState } from "../../../negotiations/domain/types/negotiation";

export interface IssuePurchaseOrder {
  brandId: string;
  negotiationId: string;
  offerId: string;
}

export interface PurchaseOrderReceipt {
  id: string;
  negotiationId: string;
  offerId: string;
  status: "issued";
  issuedAt: Date;
}

export interface OrderSource {
  negotiation: NegotiationState;
  supplierName: string | null;
  lines: {
    position: number;
    sku: string | null;
    description: string | null;
    unitPrice: string | null;
    discountPercent: string | null;
  }[];
}

export interface PurchaseOrderSnapshot {
  supplierName: string;
  currency: string;
  total: string;
  leadTime: string;
  paymentTerms: string;
  lines: {
    position: number;
    productVariantId: string;
    sku: string;
    description: string | null;
    quantity: number;
    unitPrice: string;
    discountPercent: string | null;
    total: string;
  }[];
}
