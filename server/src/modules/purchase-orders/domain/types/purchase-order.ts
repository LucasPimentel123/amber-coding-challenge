import type { NegotiationState } from "../../../negotiations/domain/types/negotiation";

export interface PurchaseOrderKey {
  brandId: string;
  id: string;
}

export interface PurchaseOrder extends PurchaseOrderSnapshot {
  id: string;
  quotationId: string;
  negotiationId: string;
  offerId: string;
  status: "draft" | "issued";
  createdAt: Date;
  issuedAt: Date | null;
}

export type PurchaseOrderSummary = Pick<
  PurchaseOrder,
  "id" | "status" | "supplierName" | "currency" | "total" | "createdAt" | "issuedAt"
> & {
  quotation: { id: string; fileName: string | null };
  lineCount: number;
  units: number;
};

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
