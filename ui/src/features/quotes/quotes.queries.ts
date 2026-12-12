import { queryOptions, useIsMutating, useMutation, useQueryClient } from "@tanstack/react-query";
import type { InferRequestType, InferResponseType } from "hono/client";

import { brandKeys, keepPreviousDataOfBrand } from "@/features/brands/brands.queries";
import { api, request } from "@/lib/api/client";
import type { PageSearch } from "@/lib/page-search";

export const QUOTES_PAGE_SIZE = 20;
export const EXTRACTION_POLL_INTERVAL_MS = 3_000;

const quotesEndpoint = api.brands[":brandSlug"].quotations;
const quoteEndpoint = quotesEndpoint[":quotationId"];
const scenarioEndpoint = quoteEndpoint.scenarios[":scenarioId"];
const lineEndpoint = quoteEndpoint.lines[":lineId"];

export type QuotesPage = InferResponseType<typeof quotesEndpoint.$get, 200>;
export type Quote = QuotesPage["data"][number];
export type QuoteDetail = InferResponseType<typeof quoteEndpoint.$get, 200>["data"];
export type QuoteScenario = QuoteDetail["scenarios"][number];
export type QuoteLine = QuoteScenario["lines"][number];
export type QuoteIssue = QuoteDetail["issues"][number];
export type ScenarioReview = QuoteScenario["review"];
export type ScenarioChanges = InferRequestType<typeof scenarioEndpoint.$patch>["json"];
export type LineChanges = InferRequestType<typeof lineEndpoint.$patch>["json"];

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
  lists: (brandSlug: string) => [...quoteKeys.all(brandSlug), "list"] as const,
  list: ({ brandSlug, params }: QuotesListInput) =>
    [...quoteKeys.lists(brandSlug), params] as const,
  detail: ({ brandSlug, quotationId }: QuoteInput) =>
    [...quoteKeys.all(brandSlug), "detail", quotationId] as const,
  revisions: (input: QuoteInput) => [...quoteKeys.detail(input), "revise"] as const,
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
    refetchInterval: (query) =>
      query.state.data?.status === "processing" ? EXTRACTION_POLL_INTERVAL_MS : false,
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

function useSaveQuote({ brandSlug, quotationId }: QuoteInput) {
  const queryClient = useQueryClient();
  const detailKey = quoteKeys.detail({ brandSlug, quotationId });
  return async (save: Promise<QuoteDetail>) => {
    try {
      const quote = await save;
      queryClient.setQueryData(detailKey, quote);
      return quote;
    } catch (error) {
      await queryClient.invalidateQueries({ queryKey: detailKey });
      throw error;
    } finally {
      void queryClient.invalidateQueries({ queryKey: quoteKeys.lists(brandSlug) });
    }
  };
}

export function useReviseSupplier(input: QuoteInput) {
  const save = useSaveQuote(input);
  return useMutation({
    mutationKey: quoteKeys.revisions(input),
    mutationFn: (supplierName: string | null) =>
      save(
        request(quoteEndpoint.$patch({ param: input, json: { supplierName } })).then(
          ({ data }) => data,
        ),
      ),
  });
}

export function useReviseScenario(input: QuoteInput) {
  const save = useSaveQuote(input);
  return useMutation({
    mutationKey: quoteKeys.revisions(input),
    mutationFn: ({ scenarioId, changes }: { scenarioId: string; changes: ScenarioChanges }) =>
      save(
        request(scenarioEndpoint.$patch({ param: { ...input, scenarioId }, json: changes })).then(
          ({ data }) => data,
        ),
      ),
  });
}

export function useReviseLine(input: QuoteInput) {
  const save = useSaveQuote(input);
  return useMutation({
    mutationKey: quoteKeys.revisions(input),
    mutationFn: ({ lineId, changes }: { lineId: string; changes: LineChanges }) =>
      save(
        request(lineEndpoint.$patch({ param: { ...input, lineId }, json: changes })).then(
          ({ data }) => data,
        ),
      ),
  });
}

export function useIsRevisingQuote(input: QuoteInput) {
  return useIsMutating({ mutationKey: quoteKeys.revisions(input) }) > 0;
}

export function useConfirmQuote(input: QuoteInput) {
  const save = useSaveQuote(input);
  return useMutation({
    mutationFn: (scenarioId: string) =>
      save(
        request(quoteEndpoint.confirm.$post({ param: input, json: { scenarioId } })).then(
          ({ data }) => data,
        ),
      ),
  });
}
