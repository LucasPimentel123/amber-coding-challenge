import { createFileRoute } from "@tanstack/react-router";
import * as z from "zod";

import { quoteQueryOptions } from "@/features/quotes/quotes.queries";
import { QuoteReviewDrawer } from "@/features/quotes/review/quote-review-drawer";

const reviewSearchSchema = z.object({
  scenario: z.number().int().min(1).optional().catch(undefined),
});

export const Route = createFileRoute("/$brandSlug/quotes/$quotationId")({
  validateSearch: reviewSearchSchema,
  loader: ({ context, params }) => {
    void context.queryClient.prefetchQuery(quoteQueryOptions(params));
  },
  component: QuoteReviewDrawer,
});
