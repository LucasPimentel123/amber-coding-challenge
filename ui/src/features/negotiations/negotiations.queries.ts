import { type QueryState, queryOptions, useMutation, useQueryClient } from "@tanstack/react-query";
import type { InferRequestType, InferResponseType } from "hono/client";

import { brandKeys, keepPreviousDataOfBrand } from "@/features/brands/brands.queries";
import { api, request } from "@/lib/api/client";
import type { PageSearch } from "@/lib/page-search";

export const NEGOTIATIONS_PAGE_SIZE = 20;
export const NEGOTIATION_POLL_INTERVAL_MS = 2_000;

const brandEndpoint = api.brands[":brandSlug"];
const negotiationsEndpoint = brandEndpoint.negotiations;
const workspaceEndpoint = brandEndpoint.quotations[":quotationId"].negotiation;

export type NegotiationsPage = InferResponseType<typeof negotiationsEndpoint.$get, 200>;
export type NegotiationCandidate = NegotiationsPage["data"][number];
export type NegotiationSummary = NonNullable<NegotiationCandidate["negotiation"]>;
export type Workspace = InferResponseType<typeof workspaceEndpoint.$get, 200>["data"];
export type Negotiation = NonNullable<Workspace["negotiation"]>;
export type NegotiationStatus = Negotiation["status"];
export type Turn = Negotiation["turns"][number];
export type Basket = Workspace["baseline"];
export type Supplier = Workspace["suppliers"][number]["supplier"];
export type StartNegotiationInput = InferRequestType<typeof negotiationsEndpoint.$post>["json"];

interface NegotiationsListInput {
  brandSlug: string;
  params: PageSearch;
}

interface WorkspaceInput {
  brandSlug: string;
  quotationId: string;
}

export const negotiationKeys = {
  all: (brandSlug: string) => [...brandKeys.scope(brandSlug), "negotiations"] as const,
  list: ({ brandSlug, params }: NegotiationsListInput) =>
    [...negotiationKeys.all(brandSlug), "list", params] as const,
  workspace: ({ brandSlug, quotationId }: WorkspaceInput) =>
    [...negotiationKeys.all(brandSlug), "workspace", quotationId] as const,
};

export function isInProgress(status: NegotiationStatus) {
  return status === "ready" || status === "running";
}

function hasNegotiationInProgress(page: NegotiationsPage | undefined) {
  return (
    page?.data.some(
      ({ negotiation }) => negotiation !== null && isInProgress(negotiation.status),
    ) ?? false
  );
}

function shouldKeepReading({ data, status }: Pick<QueryState<Workspace>, "data" | "status">) {
  if (!data) return false;
  const lastReadFailed = status === "error";
  const isRunning = data.negotiation !== null && isInProgress(data.negotiation.status);
  return isRunning || lastReadFailed;
}

export function negotiationsQueryOptions({ brandSlug, params }: NegotiationsListInput) {
  return queryOptions({
    queryKey: negotiationKeys.list({ brandSlug, params }),
    queryFn: () =>
      request(
        negotiationsEndpoint.$get({
          param: { brandSlug },
          query: { page: String(params.page), pageSize: String(NEGOTIATIONS_PAGE_SIZE) },
        }),
      ),
    placeholderData: keepPreviousDataOfBrand(brandSlug),
    refetchInterval: (query) =>
      hasNegotiationInProgress(query.state.data) ? NEGOTIATION_POLL_INTERVAL_MS : false,
  });
}

export function workspaceQueryOptions({ brandSlug, quotationId }: WorkspaceInput) {
  return queryOptions({
    queryKey: negotiationKeys.workspace({ brandSlug, quotationId }),
    queryFn: async () =>
      (await request(workspaceEndpoint.$get({ param: { brandSlug, quotationId } }))).data,
    refetchInterval: (query) =>
      shouldKeepReading(query.state) ? NEGOTIATION_POLL_INTERVAL_MS : false,
  });
}

function useRefreshNegotiations(brandSlug: string) {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: negotiationKeys.all(brandSlug) });
}

export function useStartNegotiation(brandSlug: string) {
  const refreshNegotiations = useRefreshNegotiations(brandSlug);
  return useMutation({
    mutationFn: async (json: StartNegotiationInput) =>
      (await request(negotiationsEndpoint.$post({ param: { brandSlug }, json }))).data,
    onSettled: refreshNegotiations,
  });
}

export function useRetryNegotiation(brandSlug: string) {
  const refreshNegotiations = useRefreshNegotiations(brandSlug);
  return useMutation({
    mutationFn: async (negotiationId: string) =>
      (
        await request(
          negotiationsEndpoint[":negotiationId"].retry.$post({
            param: { brandSlug, negotiationId },
          }),
        )
      ).data,
    onSettled: refreshNegotiations,
  });
}
