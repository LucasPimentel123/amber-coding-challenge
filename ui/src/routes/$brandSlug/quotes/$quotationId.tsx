import { createFileRoute } from "@tanstack/react-router";

import { QuotePage } from "@/features/quotes/quote-page";

export const Route = createFileRoute("/$brandSlug/quotes/$quotationId")({
  component: QuotePage,
});
