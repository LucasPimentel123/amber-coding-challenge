import { useQuery } from "@tanstack/react-query";
import { getRouteApi } from "@tanstack/react-router";
import { Check } from "lucide-react";
import type { ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { formatMoney } from "@/features/negotiations/format";
import {
  type Workspace,
  workspaceQueryOptions,
} from "@/features/negotiations/negotiations.queries";
import { formatOrderDateTime } from "@/features/orders/format";
import type { Order } from "@/features/orders/orders.queries";
import { plural } from "@/features/quotes/review/format";
import { describeError } from "@/lib/api/client";
import { cn } from "@/lib/utils";

const route = getRouteApi("/$brandSlug/orders/$orderId");

type StepState = "done" | "current" | "todo";

export function OrderTimeline({ order }: { order: Order }) {
  return (
    <section aria-label="Order status" className="rounded-lg border p-4">
      <ol className="flex flex-col">
        <NegotiationSteps order={order} />
        <ExecutionSteps order={order} />
      </ol>
    </section>
  );
}

function NegotiationSteps({ order }: { order: Order }) {
  const { brandSlug } = route.useParams();
  const workspace = useQuery(workspaceQueryOptions({ brandSlug, quotationId: order.quotationId }));

  if (workspace.isPending) {
    return (
      <li aria-busy className="flex flex-col gap-3 pb-4">
        <span className="sr-only">Loading the negotiation history</span>
        <Skeleton className="h-10" />
        <Skeleton className="h-10" />
        <Skeleton className="h-14" />
      </li>
    );
  }
  if (workspace.isError) {
    return (
      <TimelineStep state="done" title="Recommended by your brand agent">
        Couldn’t load how this offer was negotiated. {describeError(workspace.error)}{" "}
        <Button
          variant="link"
          size="sm"
          className="h-auto p-0 text-[13px]"
          onClick={() => void workspace.refetch()}
        >
          Try again
        </Button>
      </TimelineStep>
    );
  }

  const { quotation, baseline, suppliers, negotiation } = workspace.data;
  return (
    <>
      <TimelineStep state="done" title="Quote confirmed">
        {quotation.fileName} · baseline {baselineTerms(baseline)}
      </TimelineStep>
      {negotiation ? (
        <TimelineStep state="done" title="Negotiation finished">
          Negotiated over {plural(negotiation.currentRound, "round")} with{" "}
          {plural(suppliers.length, "supplier")}.
        </TimelineStep>
      ) : null}
      <TimelineStep state="done" title={`${order.supplierName} recommended`}>
        {negotiation?.recommendation?.justification}
      </TimelineStep>
    </>
  );
}

function ExecutionSteps({ order }: { order: Order }) {
  if (order.issuedAt) {
    return (
      <TimelineStep state="done" title="Executed" isLast>
        {formatOrderDateTime(order.issuedAt)} · committed to {order.supplierName}
      </TimelineStep>
    );
  }
  return (
    <>
      <TimelineStep state="current" title="Purchase order ready for your review">
        Check the terms and products below. Executing commits you to this order with{" "}
        {order.supplierName}.
      </TimelineStep>
      <TimelineStep state="todo" title="Executed" isLast>
        Waiting for you.
      </TimelineStep>
    </>
  );
}

function baselineTerms(baseline: Workspace["baseline"]) {
  return [
    formatMoney({ amount: baseline.total, currency: baseline.currency }),
    baseline.leadTime,
    baseline.paymentTerms,
  ]
    .filter(Boolean)
    .join(", ");
}

interface TimelineStepProps {
  state: StepState;
  title: string;
  isLast?: boolean;
  children: ReactNode;
}

function TimelineStep({ state, title, isLast = false, children }: TimelineStepProps) {
  return (
    <li aria-current={state === "current" ? "step" : undefined} className="flex gap-3">
      <span className="flex flex-col items-center gap-1">
        <StepMarker state={state} />
        {isLast ? null : <span aria-hidden className="min-h-3.5 w-0.5 flex-1 bg-zinc-200" />}
      </span>
      <div className={cn("flex min-w-0 flex-1 flex-col gap-0.5", !isLast && "pb-3.5")}>
        <span className={cn("font-medium", state === "todo" && "text-muted-foreground")}>
          {title}
        </span>
        <span className="text-[13px] leading-normal text-zinc-600">{children}</span>
      </div>
    </li>
  );
}

function StepMarker({ state }: { state: StepState }) {
  switch (state) {
    case "done":
      return (
        <span className="flex size-[22px] shrink-0 items-center justify-center rounded-full bg-success text-white">
          <Check aria-hidden className="size-3" strokeWidth={3} />
          <span className="sr-only">Done:</span>
        </span>
      );
    case "current":
      return (
        <span className="flex size-[22px] shrink-0 items-center justify-center rounded-full border-2 border-link bg-background">
          <span className="size-2 rounded-full bg-link" />
          <span className="sr-only">Current step:</span>
        </span>
      );
    case "todo":
      return (
        <span className="size-[22px] shrink-0 rounded-full border-2 border-zinc-300 bg-background">
          <span className="sr-only">Not started:</span>
        </span>
      );
    default: {
      const _exhaustive: never = state;
      return _exhaustive;
    }
  }
}
