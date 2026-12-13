import { createFileRoute, stripSearchParams } from "@tanstack/react-router";

import { OrdersPage } from "@/features/orders/orders-page";
import { ordersQueryOptions } from "@/features/orders/orders.queries";
import { PAGE_SEARCH_DEFAULTS, pageSearchSchema } from "@/lib/page-search";

export const Route = createFileRoute("/$brandSlug/orders")({
  validateSearch: pageSearchSchema,
  search: { middlewares: [stripSearchParams(PAGE_SEARCH_DEFAULTS)] },
  loaderDeps: ({ search }) => ({ page: search.page }),
  loader: ({ context, params, deps }) => {
    // Drafts are created by the negotiation, outside this page's queries, so the list is read again
    // on every visit instead of waiting for it to go stale.
    void context.queryClient.prefetchQuery({
      ...ordersQueryOptions({ brandSlug: params.brandSlug, params: deps }),
      staleTime: 0,
    });
  },
  component: OrdersPage,
});
