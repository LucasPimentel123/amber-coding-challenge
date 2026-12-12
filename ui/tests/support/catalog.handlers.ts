import type { InferRequestType } from "hono/client";
import { http, HttpResponse } from "msw";

import type { Brand } from "@/features/brands/brands.queries";
import type { ProductsPage } from "@/features/products/products.queries";
import { api } from "@/lib/api/client";

import { solenne, valden } from "./catalog.fixtures";

export type ProductsRequest = InferRequestType<
  (typeof api.brands)[":brandSlug"]["products"]["$get"]
>;

export function brandsHandler(brands: Brand[] = [valden, solenne]) {
  return http.get("*/api/brands", () => HttpResponse.json({ data: brands }));
}

export function productsHandler(
  respond: (request: ProductsRequest) => ProductsPage | Response | Promise<ProductsPage | Response>,
) {
  return http.get("*/api/brands/:brandSlug/products", async ({ params, request }) => {
    const query = new URL(request.url).searchParams;
    const result = await respond({
      param: { brandSlug: String(params.brandSlug) },
      query: {
        page: query.get("page") ?? undefined,
        pageSize: query.get("pageSize") ?? undefined,
        search: query.get("search") ?? undefined,
      },
    });
    return result instanceof Response ? result : HttpResponse.json(result);
  });
}

interface ApiErrorResponseInput {
  status: number;
  code: string;
  message: string;
}

export function apiErrorResponse({ status, code, message }: ApiErrorResponseInput) {
  return HttpResponse.json({ error: { code, message } }, { status });
}
