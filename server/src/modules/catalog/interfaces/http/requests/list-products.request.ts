import * as z from "zod";

export const PRODUCTS_PAGE_SIZE = { default: 25, max: 100 } as const;

export const listProductsRequest = z.object({
  page: z.coerce.number<string>().int().min(1).default(1),
  pageSize: z.coerce
    .number<string>()
    .int()
    .min(1)
    .max(PRODUCTS_PAGE_SIZE.max)
    .default(PRODUCTS_PAGE_SIZE.default),
});
