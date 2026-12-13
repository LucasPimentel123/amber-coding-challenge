import { http, HttpResponse } from "msw";

import type { Order, OrdersPage } from "@/features/orders/orders.queries";

type Respond<Input, Output> = (input: Input) => Output | Response | Promise<Output | Response>;

interface OrderRequest {
  brandSlug: string;
  orderId: string;
}

export function ordersHandler(respond: Respond<{ brandSlug: string }, OrdersPage>) {
  return http.get("*/api/brands/:brandSlug/purchase-orders", async ({ params }) => {
    const result = await respond({ brandSlug: String(params.brandSlug) });
    return result instanceof Response ? result : HttpResponse.json(result);
  });
}

export function orderHandler(respond: Respond<OrderRequest, Order>) {
  return http.get("*/api/brands/:brandSlug/purchase-orders/:orderId", async ({ params }) => {
    const result = await respond({
      brandSlug: String(params.brandSlug),
      orderId: String(params.orderId),
    });
    return result instanceof Response ? result : HttpResponse.json({ data: result });
  });
}

export function executeOrderHandler(respond: Respond<OrderRequest, Order>) {
  return http.post(
    "*/api/brands/:brandSlug/purchase-orders/:orderId/execute",
    async ({ params }) => {
      const result = await respond({
        brandSlug: String(params.brandSlug),
        orderId: String(params.orderId),
      });
      return result instanceof Response ? result : HttpResponse.json({ data: result });
    },
  );
}
