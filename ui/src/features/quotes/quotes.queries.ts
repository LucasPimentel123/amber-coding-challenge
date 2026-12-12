import { queryOptions, useMutation, useQueryClient } from "@tanstack/react-query";
import type { InferResponseType } from "hono/client";

import { brandKeys, keepPreviousDataOfBrand } from "@/features/brands/brands.queries";
import { api, request } from "@/lib/api/client";
import type { PageSearch } from "@/lib/page-search";

export const QUOTES_PAGE_SIZE = 20;
export const EXTRACTION_POLL_INTERVAL_MS = 3_000;

const quotesEndpoint = api.brands[":brandSlug"].quotations;
const quoteEndpoint = quotesEndpoint[":quotationId"];

export type QuotesPage = InferResponseType<typeof quotesEndpoint.$get, 200>;
export type Quote = QuotesPage["data"][number];
export type QuoteDetail = InferResponseType<typeof quoteEndpoint.$get, 200>["data"];

interface QuotesListInput {
  brandSlug: string;
  params: PageSearch;
}

interface QuoteInput {
  brandSlug: string;
  quotationId: string;
}

export const quoteKeys = {
  all: (brandSlug: string) => [...brandKeys.scope(brandSlug), "quotes"] as const,
  list: ({ brandSlug, params }: QuotesListInput) =>
    [...quoteKeys.all(brandSlug), "list", params] as const,
  detail: ({ brandSlug, quotationId }: QuoteInput) =>
    [...quoteKeys.all(brandSlug), "detail", quotationId] as const,
};

function isExtracting(page: QuotesPage | undefined) {
  return page?.data.some((quote) => quote.status === "processing") ?? false;
}

export function quotesQueryOptions({ brandSlug, params }: QuotesListInput) {
  return queryOptions({
    queryKey: quoteKeys.list({ brandSlug, params }),
    queryFn: () =>
      request(
        quotesEndpoint.$get({
          param: { brandSlug },
          query: { page: String(params.page), pageSize: String(QUOTES_PAGE_SIZE) },
        }),
      ),
    placeholderData: keepPreviousDataOfBrand(brandSlug),
    refetchInterval: (query) =>
      isExtracting(query.state.data) ? EXTRACTION_POLL_INTERVAL_MS : false,
  });
}

export function quoteQueryOptions({ brandSlug, quotationId }: QuoteInput) {
  return queryOptions({
    queryKey: quoteKeys.detail({ brandSlug, quotationId }),
    queryFn: async () =>
      (await request(quoteEndpoint.$get({ param: { brandSlug, quotationId } }))).data,
  });
}

function useRefreshQuotes(brandSlug: string) {
  const queryClient = useQueryClient();
  return async () => {
    const queryKey = quoteKeys.all(brandSlug);
    // A refetch joins an in-flight fetch of a query without data instead of replacing it, so the
    // first list request could still answer from before the mutation.
    await queryClient.cancelQueries({ queryKey });
    await queryClient.invalidateQueries({ queryKey });
  };
}

export function useUploadQuote(brandSlug: string) {
  const refreshQuotes = useRefreshQuotes(brandSlug);
  return useMutation({
    mutationFn: async (file: File) =>
      (await request(quotesEndpoint.$post({ param: { brandSlug }, form: { file } }))).data,
    onSettled: refreshQuotes,
  });
}

export function useRetryQuote(brandSlug: string) {
  const refreshQuotes = useRefreshQuotes(brandSlug);
  return useMutation({
    mutationFn: async (quotationId: string) =>
      (await request(quoteEndpoint.retry.$post({ param: { brandSlug, quotationId } }))).data,
    onSettled: refreshQuotes,
  });
}
