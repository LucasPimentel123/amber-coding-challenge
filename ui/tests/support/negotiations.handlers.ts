import { http, HttpResponse } from "msw";

import type {
  NegotiationsPage,
  NegotiationStatus,
  Workspace,
} from "@/features/negotiations/negotiations.queries";

type Respond<Input, Output> = (input: Input) => Output | Response | Promise<Output | Response>;

interface StartedNegotiation {
  id: string;
  status: NegotiationStatus;
}

interface NegotiationsRequest {
  brandSlug: string;
  page: string | null;
  pageSize: string | null;
}

interface WorkspaceRequest {
  brandSlug: string;
  quotationId: string;
}

interface StartRequest {
  brandSlug: string;
  body: unknown;
}

interface RetryRequest {
  brandSlug: string;
  negotiationId: string;
}

export function negotiationsHandler(respond: Respond<NegotiationsRequest, NegotiationsPage>) {
  return http.get("*/api/brands/:brandSlug/negotiations", async ({ params, request }) => {
    const query = new URL(request.url).searchParams;
    const result = await respond({
      brandSlug: String(params.brandSlug),
      page: query.get("page"),
      pageSize: query.get("pageSize"),
    });
    return result instanceof Response ? result : HttpResponse.json(result);
  });
}

export function workspaceHandler(respond: Respond<WorkspaceRequest, Workspace>) {
  return http.get(
    "*/api/brands/:brandSlug/quotations/:quotationId/negotiation",
    async ({ params }) => {
      const result = await respond({
        brandSlug: String(params.brandSlug),
        quotationId: String(params.quotationId),
      });
      return result instanceof Response ? result : HttpResponse.json({ data: result });
    },
  );
}

export function startNegotiationHandler(respond: Respond<StartRequest, StartedNegotiation>) {
  return http.post("*/api/brands/:brandSlug/negotiations", async ({ params, request }) => {
    const result = await respond({
      brandSlug: String(params.brandSlug),
      body: await request.json(),
    });
    return result instanceof Response
      ? result
      : HttpResponse.json({ data: result }, { status: 202 });
  });
}

export function retryNegotiationHandler(respond: Respond<RetryRequest, StartedNegotiation>) {
  return http.post(
    "*/api/brands/:brandSlug/negotiations/:negotiationId/retry",
    async ({ params }) => {
      const result = await respond({
        brandSlug: String(params.brandSlug),
        negotiationId: String(params.negotiationId),
      });
      return result instanceof Response
        ? result
        : HttpResponse.json({ data: result }, { status: 202 });
    },
  );
}
