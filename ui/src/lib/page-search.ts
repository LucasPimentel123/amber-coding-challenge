import * as z from "zod";

export const PAGE_SEARCH_DEFAULTS = { page: 1 } as const;

export const pageSearchSchema = z.object({
  page: z.number().int().min(1).default(PAGE_SEARCH_DEFAULTS.page).catch(PAGE_SEARCH_DEFAULTS.page),
});

export type PageSearch = z.output<typeof pageSearchSchema>;
