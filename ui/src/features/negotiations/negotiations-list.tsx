import { Link } from "@tanstack/react-router";
import { ArrowRight, Check, CircleAlert, LoaderCircle, MessagesSquare } from "lucide-react";
import type { ReactNode } from "react";

import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { formatConfirmedAt, formatMoney, formatUnits } from "@/features/negotiations/format";
import type {
  NegotiationCandidate,
  NegotiationSummary,
} from "@/features/negotiations/negotiations.queries";
import { plural } from "@/features/quotes/review/format";
import { cn } from "@/lib/utils";

const SKELETON_ROWS = 4;

const columns = cn(
  "grid items-center gap-x-2.5 gap-y-1.5 px-[18px] grid-cols-[minmax(0,1fr)_18px]",
  "@min-[516px]:grid-cols-[minmax(0,1fr)_auto_18px] @min-[516px]:gap-y-2.5",
  "@min-[701px]:grid-cols-[minmax(0,1.4fr)_minmax(150px,.95fr)_126px_203px_19px] @min-[701px]:gap-x-0 @min-[701px]:px-6",
  "@min-[851px]:grid-cols-[minmax(0,1.45fr)_minmax(166px,.94fr)_minmax(132px,.72fr)_minmax(218px,1fr)_24px]",
  "@min-[701px]:[&>:nth-child(-n+3)]:self-stretch @min-[701px]:[&>:nth-child(-n+3)]:pr-4 @min-[701px]:[&>:nth-child(-n+3)]:shadow-[inset_-1px_0_#f0f0f3]",
  "@min-[701px]:[&>:not(:first-child,svg)]:pl-4",
);

function NegotiationsListHeader() {
  return (
    <div
      aria-hidden
      className={cn(
        columns,
        "sticky top-0 z-10 h-9 border-b bg-card text-xs font-medium text-muted-foreground @max-[701px]:hidden [&>span]:flex [&>span]:items-center",
      )}
    >
      <span>Confirmed quote</span>
      <span>Baseline total</span>
      <span>Confirmed</span>
      <span>Negotiation</span>
    </div>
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
    <div className="flex flex-col items-start gap-1 @max-[701px]:items-end @max-[516px]:flex-row @max-[516px]:flex-wrap @max-[516px]:items-center @max-[516px]:gap-1.5">
      {children}
      <span className="text-xs text-zinc-600">{detail}</span>
    </div>
  );
}

interface NegotiationsListProps {
  brandSlug: string;
  candidates: NegotiationCandidate[];
  isUpdating: boolean;
}

export function NegotiationsList({ brandSlug, candidates, isUpdating }: NegotiationsListProps) {
  return (
    <div className="flex-1 scroll-pt-10 overflow-y-auto">
      <NegotiationsListHeader />
      <ul aria-busy={isUpdating} className={cn("transition-opacity", isUpdating && "opacity-60")}>
        {candidates.map(({ quotation, baseline, negotiation }) => (
          <li key={quotation.id}>
            <Link
              to="/$brandSlug/negotiations/$quotationId"
              params={{ brandSlug, quotationId: quotation.id }}
              className={cn(
                columns,
                "group relative min-h-[76px] border-b transition-colors hover:bg-[#f8f6fe] focus-visible:bg-[#f8f6fe] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ai @max-[701px]:py-[15px]",
              )}
            >
              <div className="flex min-w-0 items-center gap-3 @max-[701px]:col-start-1 @max-[701px]:row-start-1">
                <span className="hidden size-[38px] shrink-0 place-items-center rounded-[9px] bg-[#f5f2ff] text-[#7954ce] inset-ring inset-ring-ai/5 group-hover:bg-ai-muted group-hover:text-ai @min-[851px]:grid">
                  <MessagesSquare aria-hidden className="size-[19px]" strokeWidth={1.7} />
                </span>
                <div className="flex min-w-0 flex-col gap-1">
                  <span className="truncate font-[570] tracking-[-0.016em]">
                    <span className="sr-only">Open negotiation for </span>
                    {quotation.fileName}
                  </span>
                  <span className="truncate text-xs text-muted-foreground">
                    {quotation.supplierName ?? "Supplier not found in file"}
                  </span>
                </div>
              </div>
              <div className="flex flex-col gap-1 tabular-nums @max-[701px]:col-start-1 @max-[701px]:row-start-2 @max-[701px]:flex-row @max-[701px]:flex-wrap @max-[701px]:items-baseline @max-[701px]:gap-x-2 @min-[701px]:justify-center">
                <span className="font-medium @max-[701px]:text-[13px]">
                  <span className="sr-only">Baseline total </span>
                  {formatMoney({ amount: baseline.total, currency: baseline.currency })}
                </span>
                <span className="text-xs text-muted-foreground">
                  {plural(baseline.lineCount, "line")} · {formatUnits(baseline.units)} units
                </span>
              </div>
              <time
                dateTime={quotation.confirmedAt}
                className="text-[13px] text-zinc-600 @max-[701px]:row-start-2 @max-[701px]:justify-self-end @max-[701px]:text-xs @max-[516px]:row-start-4 @max-[516px]:justify-self-start @min-[701px]:flex @min-[701px]:items-center"
              >
                <span className="@min-[516px]:sr-only">Confirmed </span>
                {formatConfirmedAt(quotation.confirmedAt)}
              </time>
              <div className="@max-[701px]:row-start-1 @max-[701px]:justify-self-end @max-[516px]:row-start-3 @max-[516px]:justify-self-start">
                <NegotiationState negotiation={negotiation} />
              </div>
              <ArrowRight
                aria-hidden
                strokeWidth={1.7}
                className="size-[19px] justify-self-center text-muted-foreground group-hover:text-ai group-focus-visible:text-ai motion-safe:transition-transform motion-safe:group-hover:translate-x-0.5 motion-safe:group-focus-visible:translate-x-0.5 @max-[701px]:col-start-3 @max-[701px]:row-span-2 @max-[701px]:row-start-1 @max-[516px]:col-start-2 @max-[516px]:row-span-4"
              />
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function NegotiationsListSkeleton() {
  return (
    <div aria-busy className="flex-1 overflow-hidden">
      <span className="sr-only">Loading negotiations</span>
      <NegotiationsListHeader />
      {Array.from({ length: SKELETON_ROWS }, (_, row) => (
        <div key={row} className={cn(columns, "min-h-[76px] border-b")}>
          <div className="flex flex-col justify-center gap-2">
            <Skeleton className="h-4 w-44 max-w-full" />
            <Skeleton className="h-3 w-32 max-w-full" />
          </div>
          <div className="flex items-center @max-[701px]:hidden">
            <Skeleton className="h-4 w-24" />
          </div>
          <div className="flex items-center @max-[701px]:hidden">
            <Skeleton className="h-4 w-24" />
          </div>
          <div className="@max-[516px]:hidden">
            <Skeleton className="h-5 w-28 rounded-full" />
          </div>
        </div>
      ))}
    </div>
  );
}
