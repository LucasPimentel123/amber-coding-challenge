import { createFileRoute, stripSearchParams } from "@tanstack/react-router";

import { QuotesPage } from "@/features/quotes/quotes-page";
import { quotesQueryOptions } from "@/features/quotes/quotes.queries";
import { PAGE_SEARCH_DEFAULTS, pageSearchSchema } from "@/lib/page-search";

export const Route = createFileRoute("/$brandSlug/quotes")({
  validateSearch: pageSearchSchema,
  search: { middlewares: [stripSearchParams(PAGE_SEARCH_DEFAULTS)] },
  loaderDeps: ({ search }) => ({ page: search.page }),
  loader: ({ context, params, deps }) => {
    void context.queryClient.prefetchQuery(
      quotesQueryOptions({ brandSlug: params.brandSlug, params: deps }),
    );
  },
  component: QuotesPage,
});
