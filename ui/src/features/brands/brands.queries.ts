import { type Query, type QueryKey, queryOptions } from "@tanstack/react-query";
import type { InferResponseType } from "hono/client";

import { api, request } from "@/lib/api/client";

export type Brand = InferResponseType<typeof api.brands.$get, 200>["data"][number];

const BRAND_SCOPE = "brand";

export const brandKeys = {
  list: ["brands"] as const,
  scope: (brandSlug: string) => [BRAND_SCOPE, brandSlug] as const,
};

export function brandsQueryOptions() {
  return queryOptions({
    queryKey: brandKeys.list,
    queryFn: async () => (await request(api.brands.$get())).data,
    staleTime: Infinity,
  });
}

function belongsToBrand({ queryKey, brandSlug }: { queryKey: QueryKey; brandSlug: string }) {
  const [scope, slug] = queryKey;
  return scope === BRAND_SCOPE && slug === brandSlug;
}

export function keepPreviousDataOfBrand(brandSlug: string) {
  return <TData>(
    previousData: TData | undefined,
    previousQuery?: Query<TData, Error, TData, QueryKey>,
  ) =>
    previousQuery && belongsToBrand({ queryKey: previousQuery.queryKey, brandSlug })
      ? previousData
      : undefined;
}
