import { http, HttpResponse } from "msw";

import type { Quote, QuotesPage } from "@/features/quotes/quotes.queries";

type Respond<Input, Output> = (input: Input) => Output | Response | Promise<Output | Response>;

interface QuotesRequest {
  brandSlug: string;
  page: string | null;
  pageSize: string | null;
}

interface UploadRequest {
  brandSlug: string;
  file: FormDataEntryValue | null;
}

interface RetryRequest {
  brandSlug: string;
  quotationId: string;
}

export function quotesHandler(respond: Respond<QuotesRequest, QuotesPage>) {
  return http.get("*/api/brands/:brandSlug/quotations", async ({ params, request }) => {
    const query = new URL(request.url).searchParams;
    const result = await respond({
      brandSlug: String(params.brandSlug),
      page: query.get("page"),
      pageSize: query.get("pageSize"),
    });
    return result instanceof Response ? result : HttpResponse.json(result);
  });
}

export function uploadQuoteHandler(respond: Respond<UploadRequest, Quote>) {
  return http.post("*/api/brands/:brandSlug/quotations", async ({ params, request }) => {
    const form = await request.formData();
    const result = await respond({ brandSlug: String(params.brandSlug), file: form.get("file") });
    if (result instanceof Response) {
      return result;
    }
    return HttpResponse.json(
      { data: result },
      { status: result.status === "processing" ? 202 : 200 },
    );
  });
}

export function retryQuoteHandler(respond: Respond<RetryRequest, Quote>) {
  return http.post("*/api/brands/:brandSlug/quotations/:quotationId/retry", async ({ params }) => {
    const result = await respond({
      brandSlug: String(params.brandSlug),
      quotationId: String(params.quotationId),
    });
    return result instanceof Response
      ? result
      : HttpResponse.json({ data: result }, { status: 202 });
  });
}
