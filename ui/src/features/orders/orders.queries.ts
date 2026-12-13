import { queryOptions, useIsMutating, useMutation, useQueryClient } from "@tanstack/react-query";
import type { InferResponseType } from "hono/client";

import { brandKeys, keepPreviousDataOfBrand } from "@/features/brands/brands.queries";
import { negotiationKeys } from "@/features/negotiations/negotiations.queries";
import { api, request } from "@/lib/api/client";
import type { PageSearch } from "@/lib/page-search";

export const ORDERS_PAGE_SIZE = 20;

const ordersEndpoint = api.brands[":brandSlug"]["purchase-orders"];
const orderEndpoint = ordersEndpoint[":id"];

export type OrdersPage = InferResponseType<typeof ordersEndpoint.$get, 200>;
export type OrderSummary = OrdersPage["data"][number];
export type OrderStatus = OrderSummary["status"];
export type Order = InferResponseType<typeof orderEndpoint.$get, 200>["data"];
export type OrderLine = Order["lines"][number];

interface OrdersListInput {
  brandSlug: string;
  params: PageSearch;
}

interface OrderInput {
  brandSlug: string;
  orderId: string;
}

export const orderKeys = {
  all: (brandSlug: string) => [...brandKeys.scope(brandSlug), "orders"] as const,
  lists: (brandSlug: string) => [...orderKeys.all(brandSlug), "list"] as const,
  list: ({ brandSlug, params }: OrdersListInput) =>
    [...orderKeys.lists(brandSlug), params] as const,
  detail: ({ brandSlug, orderId }: OrderInput) =>
    [...orderKeys.all(brandSlug), "detail", orderId] as const,
  execution: (input: OrderInput) => [...orderKeys.detail(input), "execute"] as const,
};

export function ordersQueryOptions({ brandSlug, params }: OrdersListInput) {
  return queryOptions({
    queryKey: orderKeys.list({ brandSlug, params }),
    queryFn: () =>
      request(
        ordersEndpoint.$get({
          param: { brandSlug },
          query: { page: String(params.page), pageSize: String(ORDERS_PAGE_SIZE) },
        }),
      ),
    placeholderData: keepPreviousDataOfBrand(brandSlug),
  });
}

export function orderQueryOptions({ brandSlug, orderId }: OrderInput) {
  return queryOptions({
    queryKey: orderKeys.detail({ brandSlug, orderId }),
    queryFn: async () =>
      (await request(orderEndpoint.$get({ param: { brandSlug, id: orderId } }))).data,
  });
}

export function useExecuteOrder({ brandSlug, orderId }: OrderInput) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: orderKeys.execution({ brandSlug, orderId }),
    mutationFn: async () =>
      (await request(orderEndpoint.execute.$post({ param: { brandSlug, id: orderId }, json: {} })))
        .data,
    onSuccess: (order) => {
      queryClient.setQueryData(orderKeys.detail({ brandSlug, orderId }), order);
    },
    onSettled: async (_order, error) => {
      // A refused execution means the winner changed, so the saved draft and the negotiation may
      // both be out of date.
      const stale = error
        ? [orderKeys.all(brandSlug), negotiationKeys.all(brandSlug)]
        : [orderKeys.lists(brandSlug), negotiationKeys.all(brandSlug)];
      await Promise.all(stale.map((queryKey) => queryClient.invalidateQueries({ queryKey })));
    },
  });
}

/** Spans drawer remounts, unlike the `isPending` of one `useExecuteOrder` instance. */
export function useIsExecutingOrder(input: OrderInput) {
  return useIsMutating({ mutationKey: orderKeys.execution(input) }) > 0;
}
