import { Link } from "@tanstack/react-router";
import { Check, CheckCheck, CircleAlert, LoaderCircle } from "lucide-react";
import type { ReactNode } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { Quote } from "@/features/quotes/quotes.queries";
import { cn } from "@/lib/utils";

const SKELETON_ROWS = 6;

const COLUMNS = [
  { id: "file", label: "Quote file" },
  { id: "supplier", label: "Supplier" },
  { id: "quotedOn", label: "Quote date" },
  { id: "uploaded", label: "Uploaded" },
  { id: "status", label: "Status" },
] as const;

const quotedOnFormat = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "UTC" });
const uploadedFormat = new Intl.DateTimeFormat("en-US", {
  dateStyle: "medium",
  timeStyle: "short",
});

function QuotesTableHeader() {
  return (
    <TableHeader>
      <TableRow className="hover:bg-transparent">
        {COLUMNS.map((column) => (
          <TableHead key={column.id} className="h-9 px-4 text-xs font-medium text-muted-foreground">
            {column.label}
          </TableHead>
        ))}
        <TableHead className="h-9 px-4">
          <span className="sr-only">Actions</span>
        </TableHead>
      </TableRow>
    </TableHeader>
  );
}

function Missing({ children = "—" }: { children?: string }) {
  return <span className="text-muted-foreground">{children}</span>;
}

interface StatusBadgeProps {
  variant: "muted" | "success" | "danger";
  hint?: string | null;
  children: ReactNode;
}

function StatusBadge({ variant, hint, children }: StatusBadgeProps) {
  if (!hint) {
    return <Badge variant={variant}>{children}</Badge>;
  }
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Badge variant={variant} tabIndex={0}>
          {children}
        </Badge>
      </TooltipTrigger>
      <TooltipContent className="max-w-64">{hint}</TooltipContent>
    </Tooltip>
  );
}

function QuoteStatus({ quote }: { quote: Quote }) {
  switch (quote.status) {
    case "processing":
      return (
        <StatusBadge variant="muted" hint="About a minute. You can leave this page.">
          <LoaderCircle aria-hidden className="animate-spin" />
          Extracting
        </StatusBadge>
      );
    case "extracted":
      return quote.confirmedAt ? (
        <StatusBadge variant="success">
          <CheckCheck aria-hidden />
          Quote confirmed
        </StatusBadge>
      ) : (
        <StatusBadge variant="success">
          <Check aria-hidden />
          Ready to review
        </StatusBadge>
      );
    case "failed":
      return (
        <StatusBadge variant="danger" hint={quote.extractionError}>
          <CircleAlert aria-hidden />
          Extraction failed
        </StatusBadge>
      );
    default: {
      const _exhaustive: never = quote.status;
      return _exhaustive;
    }
  }
}

interface QuoteActionProps {
  brandSlug: string;
  quote: Quote;
  isRetrying: boolean;
  onRetry: (quote: Quote) => void;
}

function QuoteAction({ brandSlug, quote, isRetrying, onRetry }: QuoteActionProps) {
  if (quote.status === "extracted") {
    return (
      <Button asChild variant="outline" size="sm">
        <Link
          to="/$brandSlug/quotes/$quotationId"
          params={{ brandSlug, quotationId: quote.id }}
          search={keepListPage}
          aria-label={`Open ${quote.fileName}`}
        >
          Open
        </Link>
      </Button>
    );
  }
  if (quote.status === "failed") {
    return (
      <Button
        variant="outline"
        size="sm"
        disabled={isRetrying}
        aria-label={`Retry ${quote.fileName}`}
        onClick={() => onRetry(quote)}
      >
        Retry
      </Button>
    );
  }
  return null;
}

function keepListPage({ page }: { page?: number }) {
  return { page };
}

function supplierLabel(quote: Quote) {
  return quote.supplierName ?? (quote.status === "extracted" ? "Supplier not identified" : "—");
}

interface QuotesTableProps {
  brandSlug: string;
  quotes: Quote[];
  openQuoteId?: string;
  isUpdating: boolean;
  isRetrying: boolean;
  onRetry: (quote: Quote) => void;
}

export function QuotesTable({
  brandSlug,
  quotes,
  openQuoteId,
  isUpdating,
  isRetrying,
  onRetry,
}: QuotesTableProps) {
  if (openQuoteId) {
    return (
      <CompactQuotesTable
        brandSlug={brandSlug}
        quotes={quotes}
        openQuoteId={openQuoteId}
        isUpdating={isUpdating}
      />
    );
  }
  return (
    <Table aria-busy={isUpdating} className={cn("transition-opacity", isUpdating && "opacity-60")}>
      <QuotesTableHeader />
      <TableBody>
        {quotes.map((quote) => (
          <TableRow key={quote.id} className="align-top">
            <TableCell className="max-w-72 truncate px-4 py-3 font-medium">
              {quote.fileName}
            </TableCell>
            <TableCell className="px-4 py-3">
              {quote.supplierName ??
                (quote.status === "extracted" ? <Missing>Not found in file</Missing> : <Missing />)}
            </TableCell>
            <TableCell className="px-4 py-3">
              {quote.quotedOn ? (
                quotedOnFormat.format(new Date(`${quote.quotedOn}T00:00:00Z`))
              ) : (
                <Missing />
              )}
            </TableCell>
            <TableCell className="px-4 py-3 text-zinc-600">
              {uploadedFormat.format(new Date(quote.createdAt))}
            </TableCell>
            <TableCell className="px-4 py-3">
              <QuoteStatus quote={quote} />
            </TableCell>
            <TableCell className="px-4 py-2 text-right">
              <QuoteAction
                brandSlug={brandSlug}
                quote={quote}
                isRetrying={isRetrying}
                onRetry={onRetry}
              />
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

interface CompactQuotesTableProps {
  brandSlug: string;
  quotes: Quote[];
  openQuoteId: string;
  isUpdating: boolean;
}

function CompactQuotesTable({
  brandSlug,
  quotes,
  openQuoteId,
  isUpdating,
}: CompactQuotesTableProps) {
  return (
    <Table aria-busy={isUpdating} className={cn("transition-opacity", isUpdating && "opacity-60")}>
      <TableHeader>
        <TableRow className="hover:bg-transparent">
          <TableHead className="h-9 px-4 text-xs font-medium text-muted-foreground">
            Quote
          </TableHead>
          <TableHead className="h-9 px-4 text-xs font-medium text-muted-foreground">
            Status
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {quotes.map((quote) => {
          const isOpen = quote.id === openQuoteId;
          return (
            <TableRow
              key={quote.id}
              data-state={isOpen ? "selected" : undefined}
              className="data-[state=selected]:bg-blue-50 data-[state=selected]:shadow-[inset_2px_0_0_var(--link)]"
            >
              <TableCell className="max-w-0 p-0">
                <Link
                  to="/$brandSlug/quotes/$quotationId"
                  params={{ brandSlug, quotationId: quote.id }}
                  search={keepListPage}
                  aria-current={isOpen ? "page" : undefined}
                  aria-label={`Open ${quote.fileName}`}
                  className="flex flex-col gap-0.5 px-4 py-2.5 outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
                >
                  <span className="truncate font-medium">{quote.fileName}</span>
                  <span className="truncate text-xs text-muted-foreground">
                    {supplierLabel(quote)} · Uploaded{" "}
                    {uploadedFormat.format(new Date(quote.createdAt))}
                  </span>
                </Link>
              </TableCell>
              <TableCell className="w-0 px-4 py-2.5">
                <QuoteStatus quote={quote} />
              </TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}

export function QuotesTableSkeleton() {
  return (
    <Table aria-busy>
      <caption className="sr-only">Loading quotes</caption>
      <QuotesTableHeader />
      <TableBody>
        {Array.from({ length: SKELETON_ROWS }, (_, row) => (
          <TableRow key={row} className="hover:bg-transparent">
            <TableCell className="px-4 py-3">
              <Skeleton className="h-4 w-44" />
            </TableCell>
            <TableCell className="px-4">
              <Skeleton className="h-4 w-36" />
            </TableCell>
            <TableCell className="px-4">
              <Skeleton className="h-4 w-20" />
            </TableCell>
            <TableCell className="px-4">
              <Skeleton className="h-4 w-28" />
            </TableCell>
            <TableCell className="px-4">
              <Skeleton className="h-5 w-24 rounded-full" />
            </TableCell>
            <TableCell className="px-4" />
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
