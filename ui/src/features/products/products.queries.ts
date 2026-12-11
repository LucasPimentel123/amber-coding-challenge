import { queryOptions } from "@tanstack/react-query";
import type { InferResponseType } from "hono/client";

import { brandKeys, keepPreviousDataOfBrand } from "@/features/brands/brands.queries";
import type { ProductsListParams } from "@/features/products/products-list-params";
import { api, request } from "@/lib/api/client";

export const PRODUCTS_PAGE_SIZE = 25;

const productsEndpoint = api.brands[":brandSlug"].products;

export type ProductsPage = InferResponseType<typeof productsEndpoint.$get, 200>;
export type Product = ProductsPage["data"][number];

interface ProductsListInput {
  brandSlug: string;
  params: ProductsListParams;
}

export const productKeys = {
  all: (brandSlug: string) => [...brandKeys.scope(brandSlug), "products"] as const,
  list: ({ brandSlug, params }: ProductsListInput) =>
    [...productKeys.all(brandSlug), params] as const,
};

export function productsQueryOptions({ brandSlug, params }: ProductsListInput) {
  return queryOptions({
    queryKey: productKeys.list({ brandSlug, params }),
    queryFn: () =>
      request(
        productsEndpoint.$get({
          param: { brandSlug },
          query: {
            page: String(params.page),
            pageSize: String(PRODUCTS_PAGE_SIZE),
          },
        }),
      ),
    placeholderData: keepPreviousDataOfBrand(brandSlug),
  });
}
