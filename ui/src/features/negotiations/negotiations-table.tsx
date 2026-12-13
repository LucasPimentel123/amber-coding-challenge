import { Link } from "@tanstack/react-router";
import { Check, CircleAlert, LoaderCircle } from "lucide-react";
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
import { formatConfirmedAt, formatMoney, formatUnits } from "@/features/negotiations/format";
import type {
  NegotiationCandidate,
  NegotiationSummary,
} from "@/features/negotiations/negotiations.queries";
import { plural } from "@/features/quotes/review/format";
import { cn } from "@/lib/utils";

const SKELETON_ROWS = 4;

const COLUMNS = [
  { id: "quote", label: "Confirmed quote", className: "" },
  { id: "basket", label: "Basket", className: "" },
  { id: "baseline", label: "Baseline total", className: "text-right" },
  { id: "confirmed", label: "Confirmed", className: "" },
  { id: "negotiation", label: "Negotiation", className: "" },
] as const;

function NegotiationsTableHeader() {
  return (
    <TableHeader>
      <TableRow className="hover:bg-transparent">
        {COLUMNS.map((column) => (
          <TableHead
            key={column.id}
            className={cn("h-9 px-4 text-xs font-medium text-muted-foreground", column.className)}
          >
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

function NegotiationState({ negotiation }: { negotiation: NegotiationSummary | null }) {
  if (!negotiation) return <Badge variant="muted">Not started</Badge>;

  const { status, currentRound, maxRounds } = negotiation;
  switch (status) {
    case "ready":
    case "running":
      return (
        <StateWithDetail detail={`Round ${currentRound} of up to ${maxRounds}`}>
          <Badge variant="ai">
            <LoaderCircle aria-hidden className="animate-spin" />
            Negotiating
          </Badge>
        </StateWithDetail>
      );
    case "failed":
      return (
        <StateWithDetail detail={`Stopped in round ${currentRound}`}>
          <Badge variant="danger">
            <CircleAlert aria-hidden />
            Negotiation failed
          </Badge>
        </StateWithDetail>
      );
    case "completed":
      return (
        <StateWithDetail detail={`After ${plural(currentRound, "round")}`}>
          {negotiation.recommendedOfferId ? (
            <Badge variant="success">
              <Check aria-hidden />
              Recommendation ready
            </Badge>
          ) : (
            <Badge variant="warning">
              <CircleAlert aria-hidden />
              No eligible offer
            </Badge>
          )}
        </StateWithDetail>
      );
    default: {
      const _exhaustive: never = status;
      return _exhaustive;
    }
  }
}

function StateWithDetail({ detail, children }: { detail: string; children: ReactNode }) {
  return (
    <div className="flex flex-col items-start gap-1">
      {children}
      <span className="text-xs text-zinc-600">{detail}</span>
    </div>
  );
}

interface NegotiationsTableProps {
  brandSlug: string;
  candidates: NegotiationCandidate[];
  isUpdating: boolean;
}

export function NegotiationsTable({ brandSlug, candidates, isUpdating }: NegotiationsTableProps) {
  return (
    <Table aria-busy={isUpdating} className={cn("transition-opacity", isUpdating && "opacity-60")}>
      <NegotiationsTableHeader />
      <TableBody>
        {candidates.map(({ quotation, baseline, negotiation }) => (
          <TableRow key={quotation.id} className="align-top">
            <TableCell className="max-w-72 px-4 py-3">
              <div className="flex flex-col gap-px">
                <span className="truncate font-medium">{quotation.fileName}</span>
                <span className="truncate text-xs text-muted-foreground">
                  {quotation.supplierName ?? "Supplier not found in file"}
                </span>
              </div>
            </TableCell>
            <TableCell className="px-4 py-3 text-zinc-600">
              {plural(baseline.lineCount, "line")} · {formatUnits(baseline.units)} units
            </TableCell>
            <TableCell className="px-4 py-3 text-right tabular-nums">
              {formatMoney({ amount: baseline.total, currency: baseline.currency })}
            </TableCell>
            <TableCell className="px-4 py-3 text-zinc-600">
              {formatConfirmedAt(quotation.confirmedAt)}
            </TableCell>
            <TableCell className="px-4 py-3">
              <NegotiationState negotiation={negotiation} />
            </TableCell>
            <TableCell className="px-4 py-2 text-right">
              <Button asChild variant="outline" size="sm">
                <Link
                  to="/$brandSlug/negotiations/$quotationId"
                  params={{ brandSlug, quotationId: quotation.id }}
                  aria-label={`Open negotiation for ${quotation.fileName}`}
                >
                  Open
                </Link>
              </Button>
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

export function NegotiationsTableSkeleton() {
  return (
    <Table aria-busy>
      <caption className="sr-only">Loading negotiations</caption>
      <NegotiationsTableHeader />
      <TableBody>
        {Array.from({ length: SKELETON_ROWS }, (_, row) => (
          <TableRow key={row} className="hover:bg-transparent">
            <TableCell className="px-4 py-3">
              <Skeleton className="h-4 w-44" />
            </TableCell>
            <TableCell className="px-4">
              <Skeleton className="h-4 w-32" />
            </TableCell>
            <TableCell className="px-4">
              <Skeleton className="ml-auto h-4 w-24" />
            </TableCell>
            <TableCell className="px-4">
              <Skeleton className="h-4 w-24" />
            </TableCell>
            <TableCell className="px-4">
              <Skeleton className="h-5 w-28 rounded-full" />
            </TableCell>
            <TableCell className="px-4" />
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
