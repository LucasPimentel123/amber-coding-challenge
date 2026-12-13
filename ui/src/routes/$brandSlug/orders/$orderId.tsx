import { createFileRoute } from "@tanstack/react-router";

import { orderQueryOptions } from "@/features/orders/orders.queries";
import { OrderReviewDrawer } from "@/features/orders/review/order-review-drawer";

export const Route = createFileRoute("/$brandSlug/orders/$orderId")({
  loader: ({ context, params }) => {
    void context.queryClient.prefetchQuery(orderQueryOptions(params));
  },
  component: OrderReviewDrawer,
});
