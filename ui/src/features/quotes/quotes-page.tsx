import { type UseQueryResult, useQuery } from "@tanstack/react-query";
import { getRouteApi, Outlet, useParams } from "@tanstack/react-router";
import { CircleAlert, Info, X } from "lucide-react";
import { useState } from "react";

import { TablePagination } from "@/components/data-table/table-pagination";
import { TableSection } from "@/components/data-table/table-section";
import { EmptyState } from "@/components/feedback/empty-state";
import { ErrorState } from "@/components/feedback/error-state";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { getNavSection } from "@/config/navigation";
import { useActiveBrand } from "@/features/brands/use-active-brand";
import { QuotesTable, QuotesTableSkeleton } from "@/features/quotes/quotes-table";
import {
  type Quote,
  type QuotesPage as QuotesPageData,
  quotesQueryOptions,
  useRetryQuote,
  useUploadQuote,
} from "@/features/quotes/quotes.queries";
import { checkQuoteFile } from "@/features/quotes/quote-file";
import { UploadQuoteButton } from "@/features/quotes/upload-quote-button";
import { describeError } from "@/lib/api/client";
import { cn } from "@/lib/utils";

const route = getRouteApi("/$brandSlug/quotes");
const section = getNavSection("quotes");

interface Notice {
  kind: "error" | "info";
  message: string;
}

export function QuotesPage() {
  const { brandSlug, brand } = useActiveBrand();
  const params = route.useSearch();
  const navigate = route.useNavigate();
  const quotes = useQuery(quotesQueryOptions({ brandSlug, params }));
  const upload = useUploadQuote(brandSlug);
  const retry = useRetryQuote(brandSlug);
  const [notice, setNotice] = useState<Notice>();
  const { quotationId: openQuoteId } = useParams({ strict: false });

  function setPage(page: number) {
    void navigate({ search: (previous) => ({ ...previous, page }) });
  }

  function uploadFile(file: File) {
    const problem = checkQuoteFile(file);
    if (problem) {
      setNotice({ kind: "error", message: problem });
      return;
    }
    setNotice(undefined);
    upload.mutate(file, {
      onSuccess: (quote) => {
        setPage(1);
        if (quote.status !== "processing") {
          setNotice({
            kind: "info",
            message: `This file was already uploaded as ${quote.fileName}. The existing quote was kept.`,
          });
        }
      },
      onError: (error) => {
        setNotice({
          kind: "error",
          message: `Couldn’t upload ${file.name}. ${describeError(error)}`,
        });
      },
    });
  }

  function retryQuote(quote: Quote) {
    setNotice(undefined);
    retry.mutate(quote.id, {
      onError: (error) => {
        setNotice({
          kind: "error",
          message: `Couldn’t retry ${quote.fileName}. ${describeError(error)}`,
        });
      },
    });
  }

  return (
    <div className="flex h-dvh">
      <div className={cn("flex min-w-0 flex-1 flex-col", openQuoteId && "hidden lg:flex")}>
        <PageHeader
          title={section.label}
          description={brand ? `Supplier quotations uploaded for ${brand.name}` : undefined}
          actions={<UploadQuoteButton isUploading={upload.isPending} onFile={uploadFile} />}
        />
        <TableSection label="Quotes" compact={!!openQuoteId}>
          {notice ? <NoticeBanner notice={notice} onDismiss={() => setNotice(undefined)} /> : null}
          <QuotesResults
            brandSlug={brandSlug}
            quotes={quotes}
            openQuoteId={openQuoteId}
            isRetrying={retry.isPending}
            onRetry={retryQuote}
            onPageChange={setPage}
          />
        </TableSection>
      </div>
      <Outlet />
    </div>
  );
}

interface NoticeBannerProps {
  notice: Notice;
  onDismiss: () => void;
}

function NoticeBanner({ notice, onDismiss }: NoticeBannerProps) {
  const isError = notice.kind === "error";
  const Icon = isError ? CircleAlert : Info;

  return (
    <div
      role={isError ? "alert" : "status"}
      className={cn(
        "mx-6 my-4 flex shrink-0 items-start gap-2.5 rounded-lg border px-3 py-2.5",
        isError
          ? "border-destructive/25 bg-destructive-muted text-destructive"
          : "bg-muted text-foreground",
      )}
    >
      <Icon aria-hidden className="mt-0.5 size-4 shrink-0" />
      <p className="flex-1 leading-relaxed">{notice.message}</p>
      <Button variant="ghost" size="icon-xs" aria-label="Dismiss" onClick={onDismiss}>
        <X />
      </Button>
    </div>
  );
}

interface QuotesResultsProps {
  brandSlug: string;
  quotes: UseQueryResult<QuotesPageData>;
  openQuoteId: string | undefined;
  isRetrying: boolean;
  onRetry: (quote: Quote) => void;
  onPageChange: (page: number) => void;
}

function QuotesResults({
  brandSlug,
  quotes,
  openQuoteId,
  isRetrying,
  onRetry,
  onPageChange,
}: QuotesResultsProps) {
  if (quotes.isPending) {
    return <QuotesTableSkeleton />;
  }

  if (quotes.isError) {
    return (
      <ErrorState
        title="Couldn’t load quotes"
        description={describeError(quotes.error)}
        onRetry={() => void quotes.refetch()}
      />
    );
  }

  const { data, pagination } = quotes.data;

  if (pagination.total === 0) {
    return (
      <EmptyState
        icon={section.icon}
        title="No quotes yet"
        description="Upload a supplier’s XLSX quotation. Its scenarios, products and commercial terms are extracted so you can review them."
      />
    );
  }

  if (data.length === 0) {
    return (
      <EmptyState
        icon={section.icon}
        title="This page is empty"
        description={`The quotes only go up to page ${pagination.totalPages}.`}
      >
        <Button variant="outline" className="mt-2" onClick={() => onPageChange(1)}>
          Go to the first page
        </Button>
      </EmptyState>
    );
  }

  return (
    <>
      <QuotesTable
        key={pagination.page}
        brandSlug={brandSlug}
        quotes={data}
        openQuoteId={openQuoteId}
        isUpdating={quotes.isPlaceholderData}
        isRetrying={isRetrying}
        onRetry={onRetry}
      />
      <TablePagination
        pagination={pagination}
        itemLabel="quotes"
        disabled={quotes.isPlaceholderData}
        onPageChange={onPageChange}
      />
    </>
  );
}
