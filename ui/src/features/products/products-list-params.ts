import * as z from "zod";

export const PRODUCTS_LIST_DEFAULTS = { page: 1 } as const;

export const productsListParamsSchema = z.object({
  page: z
    .number()
    .int()
    .min(1)
    .default(PRODUCTS_LIST_DEFAULTS.page)
    .catch(PRODUCTS_LIST_DEFAULTS.page),
});

export type ProductsListParams = z.output<typeof productsListParamsSchema>;
