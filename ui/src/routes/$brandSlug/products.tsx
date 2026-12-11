import { createFileRoute, stripSearchParams } from "@tanstack/react-router";

import { ProductsPage } from "@/features/products/products-page";
import {
  PRODUCTS_LIST_DEFAULTS,
  productsListParamsSchema,
} from "@/features/products/products-list-params";
import { productsQueryOptions } from "@/features/products/products.queries";

export const Route = createFileRoute("/$brandSlug/products")({
  validateSearch: productsListParamsSchema,
  search: { middlewares: [stripSearchParams(PRODUCTS_LIST_DEFAULTS)] },
  loaderDeps: ({ search }) => search,
  loader: ({ context, params, deps }) => {
    void context.queryClient.prefetchQuery(
      productsQueryOptions({ brandSlug: params.brandSlug, params: deps }),
    );
  },
  component: ProductsPage,
});
