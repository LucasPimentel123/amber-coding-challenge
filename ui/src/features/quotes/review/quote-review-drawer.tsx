import { type UseQueryResult, useQuery } from "@tanstack/react-query";
import { getRouteApi, Link } from "@tanstack/react-router";
import {
  ChevronDown,
  ChevronUp,
  CircleAlert,
  FileSpreadsheet,
  Link2,
  LoaderCircle,
  SearchX,
  X,
} from "lucide-react";
import { type ReactNode, useEffect, useState } from "react";

import { EmptyState } from "@/components/feedback/empty-state";
import { ErrorState } from "@/components/feedback/error-state";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  type QuoteDetail,
  quoteQueryOptions,
  quotesQueryOptions,
  useRetryQuote,
} from "@/features/quotes/quotes.queries";
import { QuoteReview } from "@/features/quotes/review/quote-review";
import { ApiError, describeError } from "@/lib/api/client";

const route = getRouteApi("/$brandSlug/quotes/$quotationId");
const listRoute = getRouteApi("/$brandSlug/quotes");

const COPIED_FEEDBACK_MS = 2_000;

export function QuoteReviewDrawer() {
  const { brandSlug, quotationId } = route.useParams();
  const quote = useQuery(quoteQueryOptions({ brandSlug, quotationId }));

  return (
    <aside
      aria-label="Quote review"
      className="flex min-h-0 w-full flex-col border-l bg-background lg:w-[760px] lg:max-w-[62%] lg:shrink-0 lg:shadow-[-12px_0_32px_rgba(17,17,19,0.04)]"
    >
      <DrawerHeader fileName={quote.data?.fileName} />
      <DrawerBody quote={quote} />
    </aside>
  );
}

function DrawerHeader({ fileName }: { fileName: string | undefined }) {
  const { brandSlug, quotationId } = route.useParams();
  const listSearch = listRoute.useSearch();
  const list = useQuery(quotesQueryOptions({ brandSlug, params: listSearch }));
  const quotes = list.data?.data ?? [];
  const index = quotes.findIndex((quote) => quote.id === quotationId);
  const previous = index > 0 ? quotes[index - 1] : undefined;
  const next = index >= 0 ? quotes[index + 1] : undefined;

  return (
    <div className="flex items-center gap-1.5 border-b px-4 py-2.5">
      <span className="flex min-w-0 items-center gap-2 rounded-md border bg-muted/50 px-2 py-1">
        <FileSpreadsheet aria-hidden className="size-3.5 shrink-0 text-success" />
        {fileName ? (
          <span className="truncate text-[13px] font-medium">{fileName}</span>
        ) : (
          <Skeleton className="h-4 w-40" />
        )}
      </span>
      <span className="flex-1" />
      <CopyLinkButton />
      {index >= 0 ? (
        <span className="px-1 text-xs whitespace-nowrap text-muted-foreground tabular-nums">
          {index + 1} of {quotes.length}
        </span>
      ) : null}
      <SiblingLink brandSlug={brandSlug} quotationId={previous?.id} label="Previous quote">
        <ChevronUp />
      </SiblingLink>
      <SiblingLink brandSlug={brandSlug} quotationId={next?.id} label="Next quote">
        <ChevronDown />
      </SiblingLink>
      <Button asChild variant="ghost" size="icon-sm">
        <Link
          to="/$brandSlug/quotes"
          params={{ brandSlug }}
          search={{ page: listSearch.page }}
          aria-label="Close review"
        >
          <X />
        </Link>
      </Button>
    </div>
  );
}

interface SiblingLinkProps {
  brandSlug: string;
  quotationId: string | undefined;
  label: string;
  children: ReactNode;
}

function SiblingLink({ brandSlug, quotationId, label, children }: SiblingLinkProps) {
  if (!quotationId) {
    return (
      <Button variant="ghost" size="icon-sm" disabled aria-label={label}>
        {children}
      </Button>
    );
  }
  return (
    <Button asChild variant="ghost" size="icon-sm">
      <Link
        to="/$brandSlug/quotes/$quotationId"
        params={{ brandSlug, quotationId }}
        search={({ page }) => ({ page })}
        aria-label={label}
      >
        {children}
      </Link>
    </Button>
  );
}

function CopyLinkButton() {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) {
      return;
    }
    const timer = setTimeout(() => setCopied(false), COPIED_FEEDBACK_MS);
    return () => clearTimeout(timer);
  }, [copied]);

  function copy() {
    void navigator.clipboard.writeText(window.location.href).then(() => setCopied(true));
  }

  return (
    <Button variant="ghost" size="sm" onClick={copy}>
      <Link2 />
      <span aria-live="polite">{copied ? "Link copied" : "Copy link"}</span>
    </Button>
  );
}

function DrawerBody({ quote }: { quote: UseQueryResult<QuoteDetail> }) {
  const { brandSlug } = route.useParams();
  const listSearch = listRoute.useSearch();

  if (quote.isPending) {
    return <ReviewSkeleton />;
  }
  if (quote.isError) {
    if (quote.error instanceof ApiError && quote.error.status === 404) {
      return (
        <EmptyState
          icon={SearchX}
          title="This quote isn’t available"
          description="It may have been removed, or it belongs to another brand."
        >
          <Button asChild variant="outline" className="mt-2">
            <Link to="/$brandSlug/quotes" params={{ brandSlug }} search={{ page: listSearch.page }}>
              Back to quotes
            </Link>
          </Button>
        </EmptyState>
      );
    }
    return (
      <ErrorState
        title="Couldn’t load this quote"
        description={describeError(quote.error)}
        onRetry={() => void quote.refetch()}
      />
    );
  }

  switch (quote.data.status) {
    case "processing":
      return (
        <EmptyState
          icon={LoaderCircle}
          iconClassName="animate-spin text-link"
          title="Extracting this quote"
          description="About a minute. You can leave this page; the review opens here when it’s ready."
        />
      );
    case "failed":
      return <ExtractionFailed quote={quote.data} />;
    case "extracted":
      return <QuoteReview key={quote.data.id} quote={quote.data} />;
    default: {
      const _exhaustive: never = quote.data.status;
      return _exhaustive;
    }
  }
}

function ExtractionFailed({ quote }: { quote: QuoteDetail }) {
  const { brandSlug } = route.useParams();
  const retry = useRetryQuote(brandSlug);

  return (
    <EmptyState
      icon={CircleAlert}
      iconClassName="text-destructive"
      title="Extraction failed"
      description={quote.extractionError ?? "The file couldn’t be read."}
    >
      <Button
        variant="outline"
        className="mt-2"
        disabled={retry.isPending}
        onClick={() => retry.mutate(quote.id)}
      >
        Retry extraction
      </Button>
      {retry.isError ? (
        <p role="alert" className="text-destructive">
          Couldn’t retry. {describeError(retry.error)}
        </p>
      ) : null}
    </EmptyState>
  );
}

function ReviewSkeleton() {
  return (
    <div aria-busy className="flex flex-col gap-6 p-6">
      <span className="sr-only">Loading quote</span>
      <div className="flex flex-col gap-2">
        <Skeleton className="h-6 w-56" />
        <Skeleton className="h-4 w-72" />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Skeleton className="h-16" />
        <Skeleton className="h-16" />
      </div>
      <Skeleton className="h-14" />
      <div className="flex flex-col gap-2">
        {Array.from({ length: 6 }, (_, row) => (
          <Skeleton key={row} className="h-10" />
        ))}
      </div>
    </div>
  );
}
