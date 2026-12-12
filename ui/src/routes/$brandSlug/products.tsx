import { createFileRoute, stripSearchParams } from "@tanstack/react-router";

import { ProductsPage } from "@/features/products/products-page";
import { productsQueryOptions } from "@/features/products/products.queries";
import { PAGE_SEARCH_DEFAULTS, pageSearchSchema } from "@/lib/page-search";

export const Route = createFileRoute("/$brandSlug/products")({
  validateSearch: pageSearchSchema,
  search: { middlewares: [stripSearchParams(PAGE_SEARCH_DEFAULTS)] },
  loaderDeps: ({ search }) => search,
  loader: ({ context, params, deps }) => {
    void context.queryClient.prefetchQuery(
      productsQueryOptions({ brandSlug: params.brandSlug, params: deps }),
    );
  },
  component: ProductsPage,
});
