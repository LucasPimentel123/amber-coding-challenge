import {
  ORDERS_PAGE_SIZE,
  type Order,
  type OrderSummary,
  type OrdersPage,
} from "@/features/orders/orders.queries";

import { aCompletedNegotiation, aWorkspace, offerId } from "./negotiations.fixtures";

export const workspace = aWorkspace({ negotiation: aCompletedNegotiation() });

export function anOrder(overrides: Partial<Order> = {}): Order {
  return {
    id: "a1b2c3d4-0000-4000-8000-000000000001",
    quotationId: workspace.quotation.id,
    negotiationId: workspace.negotiation?.id ?? "negotiation-1",
    offerId: offerId({ supplier: 3, round: 2 }),
    status: "draft",
    createdAt: "2026-12-13T14:00:00.000Z",
    issuedAt: null,
    supplierName: "Supplier 3",
    currency: "USD",
    total: "48960.00",
    leadTime: "18 days",
    paymentTerms: "100% upfront",
    lines: [
      {
        position: 1,
        productVariantId: "7b2e2d4f-0000-4000-8000-000000000001",
        sku: "AK003-FNV-M",
        description: "Wool Blend Hoodie",
        quantity: 1200,
        unitPrice: "21.60",
        discountPercent: "5",
        total: "24624.00",
      },
      {
        position: 2,
        productVariantId: "7b2e2d4f-0000-4000-8000-000000000002",
        sku: "AK004-OBS-L",
        description: null,
        quantity: 1200,
        unitPrice: "20.28",
        discountPercent: null,
        total: "24336.00",
      },
    ],
    ...overrides,
  };
}

export function anIssuedOrder(overrides: Partial<Order> = {}): Order {
  return anOrder({ status: "issued", issuedAt: "2026-12-13T15:20:00.000Z", ...overrides });
}

export function anOrderSummary(order: Order = anOrder()): OrderSummary {
  return {
    id: order.id,
    status: order.status,
    supplierName: order.supplierName,
    currency: order.currency,
    total: order.total,
    createdAt: order.createdAt,
    issuedAt: order.issuedAt,
    quotation: { id: order.quotationId, fileName: workspace.quotation.fileName },
    lineCount: order.lines.length,
    units: order.lines.reduce((sum, line) => sum + line.quantity, 0),
  };
}

export function anOrdersPage(orders: OrderSummary[]): OrdersPage {
  return {
    data: orders,
    pagination: {
      page: 1,
      pageSize: ORDERS_PAGE_SIZE,
      total: orders.length,
      totalPages: Math.ceil(orders.length / ORDERS_PAGE_SIZE),
    },
  };
}
