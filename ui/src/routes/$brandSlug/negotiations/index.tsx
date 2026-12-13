import { createFileRoute, stripSearchParams } from "@tanstack/react-router";

import { NegotiationsPage } from "@/features/negotiations/negotiations-page";
import { negotiationsQueryOptions } from "@/features/negotiations/negotiations.queries";
import { PAGE_SEARCH_DEFAULTS, pageSearchSchema } from "@/lib/page-search";

export const Route = createFileRoute("/$brandSlug/negotiations/")({
  validateSearch: pageSearchSchema,
  search: { middlewares: [stripSearchParams(PAGE_SEARCH_DEFAULTS)] },
  loaderDeps: ({ search }) => ({ page: search.page }),
  loader: ({ context, params, deps }) => {
    void context.queryClient.prefetchQuery({
      ...negotiationsQueryOptions({ brandSlug: params.brandSlug, params: deps }),
      staleTime: 0,
    });
  },
  component: NegotiationsPage,
});
