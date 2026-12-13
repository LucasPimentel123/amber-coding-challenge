import { Link } from "@tanstack/react-router";
import { ArrowRight, Check, CircleAlert, Lock, RotateCw } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatDelta, formatMoney, supplierName } from "@/features/negotiations/format";
import { useRetryNegotiation, type Workspace } from "@/features/negotiations/negotiations.queries";
import type {
  failureView,
  RecommendationView,
} from "@/features/negotiations/workspace/negotiation-view";
import { describeError } from "@/lib/api/client";

interface RecommendationBannerProps {
  brandSlug: string;
  purchaseOrder: Workspace["purchaseOrder"];
  recommendation: RecommendationView;
}

export function RecommendationBanner({
  brandSlug,
  purchaseOrder,
  recommendation,
}: RecommendationBannerProps) {
  const { winner, justification, stopReason, constraints, rejected } = recommendation;

  return (
    <section
      aria-label="Recommendation"
      className="mx-6 mt-4 shrink-0 animate-in overflow-hidden rounded-[10px] border-[1.5px] border-ai bg-card shadow-[0_8px_24px_rgba(109,40,217,0.12)] fade-in-0"
    >
      <p className="flex items-center gap-1.5 bg-ai px-3.5 py-2 text-xs font-semibold text-ai-foreground">
        <Lock aria-hidden className="size-3" />
        Internal message from your brand agent · Recommendation
      </p>
      <div className="flex flex-wrap gap-x-8 gap-y-4 p-4">
        <div className="flex min-w-0 flex-[3_1_420px] flex-col items-start gap-2.5">
          {winner ? (
            <>
              <Badge variant="success">
                <Check aria-hidden />
                Recommended
              </Badge>
              <h2 className="text-lg font-semibold tracking-tight">
                {supplierName(winner.supplier)} is the best eligible offer
              </h2>
              <p className="text-[13px] font-medium text-zinc-700 tabular-nums">
                {formatMoney({ amount: winner.offer.total, currency: winner.offer.currency })}
                {winner.offer.deltaPercent === null
                  ? ""
                  : ` (${formatDelta(winner.offer.deltaPercent)} vs baseline)`}{" "}
                · {winner.offer.leadTime} · {winner.offer.paymentTerms}
              </p>
            </>
          ) : (
            <>
              <Badge variant="warning">
                <CircleAlert aria-hidden />
                No eligible offer
              </Badge>
              <h2 className="text-lg font-semibold tracking-tight">
                {constraints.length > 0
                  ? "No offer meets everything you marked as mandatory"
                  : "No offer qualifies for this order"}
              </h2>
            </>
          )}
          <p className="leading-relaxed text-zinc-800">{justification}</p>
          <p className="text-[13px] leading-normal text-zinc-600">{stopReason}</p>
          {winner ? (
            <PurchaseOrderLink brandSlug={brandSlug} purchaseOrder={purchaseOrder} />
          ) : (
            <p className="flex items-center gap-2 rounded-lg bg-muted px-3 py-2 text-[13px] leading-normal text-zinc-600">
              <CircleAlert aria-hidden className="size-3.5 shrink-0" />A purchase order can only be
              created from a recommended offer.
            </p>
          )}
        </div>
        <dl className="flex min-w-0 flex-[2_1_320px] flex-col gap-3 text-[13px] leading-normal">
          <div className="flex flex-col gap-0.5">
            <dt className="text-xs font-semibold text-zinc-600">
              Mandatory, from your instructions
            </dt>
            {constraints.length > 0 ? (
              constraints.map((constraint) => <dd key={constraint}>{constraint}</dd>)
            ) : (
              <dd className="text-zinc-700">
                None. The agent balanced cost, quality, lead time and payment terms.
              </dd>
            )}
          </div>
          {rejected.map(({ supplier, reasons, explanation }) => (
            <div key={supplier} className="flex flex-col gap-0.5">
              <dt className="text-xs font-semibold text-zinc-600">
                {[supplierName(supplier), ...reasons].join(" · ")}
              </dt>
              {explanation ? <dd className="text-zinc-700">{explanation}</dd> : null}
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}

interface PurchaseOrderLinkProps {
  brandSlug: string;
  purchaseOrder: Workspace["purchaseOrder"];
}

function PurchaseOrderLink({ brandSlug, purchaseOrder }: PurchaseOrderLinkProps) {
  if (!purchaseOrder) {
    return (
      <Button asChild size="lg">
        <Link to="/$brandSlug/orders" params={{ brandSlug }}>
          Go to purchase orders
          <ArrowRight />
        </Link>
      </Button>
    );
  }
  return (
    <Button asChild size="lg">
      <Link to="/$brandSlug/orders/$orderId" params={{ brandSlug, orderId: purchaseOrder.id }}>
        {purchaseOrder.status === "issued" ? "View purchase order" : "Review purchase order"}
        <ArrowRight />
      </Link>
    </Button>
  );
}

interface FailureBannerProps {
  brandSlug: string;
  failure: NonNullable<ReturnType<typeof failureView>>;
}

export function FailureBanner({ brandSlug, failure }: FailureBannerProps) {
  const retry = useRetryNegotiation(brandSlug);

  return (
    <section
      role="alert"
      aria-label="Negotiation stopped"
      className="mx-6 mt-4 flex shrink-0 flex-wrap items-center gap-x-6 gap-y-3 rounded-[10px] border-[1.5px] border-destructive/30 bg-destructive-muted px-4 py-3.5"
    >
      <div className="flex min-w-0 flex-[1_1_420px] gap-2.5 text-destructive">
        <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
        <div className="flex flex-col gap-0.5">
          <h2 className="text-[15px] font-semibold">{failure.title}</h2>
          <p className="text-[13px] leading-normal">
            {failure.description} The messages and offers received so far are saved.
          </p>
          <p className="text-xs leading-normal opacity-80">
            Retrying continues from the last saved message. No recommendation is available until the
            negotiation finishes.
          </p>
          {retry.isError ? (
            <p className="text-[13px] font-medium">Couldn’t retry. {describeError(retry.error)}</p>
          ) : null}
        </div>
      </div>
      <Button
        size="lg"
        disabled={retry.isPending}
        onClick={() => retry.mutate(failure.negotiationId)}
      >
        <RotateCw className={retry.isPending ? "animate-spin" : undefined} />
        Retry negotiation
      </Button>
    </section>
  );
}
