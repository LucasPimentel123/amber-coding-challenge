import { useQuery } from "@tanstack/react-query";
import { getRouteApi, Link } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";

import { EmptyState } from "@/components/feedback/empty-state";
import { ErrorState } from "@/components/feedback/error-state";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { getNavSection } from "@/config/navigation";
import { quoteQueryOptions } from "@/features/quotes/quotes.queries";
import { describeError } from "@/lib/api/client";

const route = getRouteApi("/$brandSlug/quotes/$quotationId");
const section = getNavSection("quotes");

export function QuotePage() {
  const { brandSlug, quotationId } = route.useParams();
  const quote = useQuery(quoteQueryOptions({ brandSlug, quotationId }));

  return (
    <>
      <PageHeader
        title={quote.data?.fileName ?? section.label}
        description={quote.data?.supplierName ?? undefined}
        actions={
          <Button asChild variant="outline">
            <Link to="/$brandSlug/quotes" params={{ brandSlug }}>
              <ArrowLeft />
              All quotes
            </Link>
          </Button>
        }
      />
      <div className="flex flex-1 p-6">
        {quote.isError ? (
          <ErrorState
            className="flex-1"
            title="Couldn’t load this quote"
            description={describeError(quote.error)}
            onRetry={() => void quote.refetch()}
          />
        ) : (
          <div className="flex min-h-[420px] flex-1 items-center justify-center rounded-lg border border-dashed border-zinc-300">
            <EmptyState
              icon={section.icon}
              title="Quote review is on its way"
              description="The scenarios, lines and discrepancies of this quote will appear here."
            />
          </div>
        )}
      </div>
    </>
  );
}
