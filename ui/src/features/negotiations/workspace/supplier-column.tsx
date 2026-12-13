import { ArrowRight, Check, CircleAlert, Lock, Star } from "lucide-react";
import { type ReactNode, useLayoutEffect, useRef } from "react";

import { Badge } from "@/components/ui/badge";
import { formatDelta, formatMoney, formatUnits } from "@/features/negotiations/format";
import type {
  OfferStep,
  RoundView,
  SupplierView,
  TurnView,
  Verdict,
} from "@/features/negotiations/workspace/negotiation-view";
import { cn } from "@/lib/utils";

const PINNED_TO_BOTTOM_THRESHOLD_PX = 48;

export function SupplierColumn({ view }: { view: SupplierView }) {
  return (
    <article
      aria-label={view.name}
      className="flex min-w-0 flex-col overflow-hidden rounded-[10px] border bg-card lg:min-h-0"
    >
      <header className="flex items-center gap-2.5 border-b px-3.5 py-3">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-zinc-200 text-xs font-semibold text-zinc-700">
          S{view.supplier}
        </span>
        <div className="flex min-w-0 flex-1 flex-col">
          <h2 className="text-sm font-semibold">{view.name}</h2>
          <span className="flex items-center gap-1 text-xs text-zinc-600">
            <Star aria-hidden className="size-3 fill-amber-600 text-amber-600" />
            Quality {view.qualityRating.toFixed(1)}
          </span>
        </div>
        <Badge variant={view.chip.tone}>{view.chip.label}</Badge>
      </header>
      <OfferHistory history={view.history} />
      <MessageList messageCount={view.messageCount}>
        {view.rounds.length === 0 ? (
          <p className="m-auto px-3 py-6 text-center text-[13px] text-muted-foreground">
            Messages with {view.name} appear here once the negotiation starts.
          </p>
        ) : null}
        {view.rounds.map((round) => (
          <Round key={round.round} round={round} supplierName={view.name} />
        ))}
        {view.verdict ? <VerdictNote verdict={view.verdict} /> : null}
      </MessageList>
    </article>
  );
}

function MessageList({ messageCount, children }: { messageCount: number; children: ReactNode }) {
  const listRef = useRef<HTMLDivElement>(null);
  const isPinnedToBottom = useRef(true);

  useLayoutEffect(() => {
    const list = listRef.current;
    if (list && isPinnedToBottom.current) {
      list.scrollTop = list.scrollHeight;
    }
  }, [messageCount]);

  function trackPinned() {
    const list = listRef.current;
    if (!list) return;
    const distanceFromBottom = list.scrollHeight - list.scrollTop - list.clientHeight;
    isPinnedToBottom.current = distanceFromBottom < PINNED_TO_BOTTOM_THRESHOLD_PX;
  }

  return (
    <div
      ref={listRef}
      onScroll={trackPinned}
      className="flex min-h-64 flex-1 flex-col gap-2.5 p-3.5 lg:min-h-0 lg:overflow-y-auto"
    >
      {children}
    </div>
  );
}

function OfferHistory({ history }: { history: SupplierView["history"] }) {
  return (
    <ol
      aria-label="Offer history"
      className="flex items-start gap-1.5 border-b bg-sidebar px-3.5 py-2.5"
    >
      {history.map(({ round, offer }, index) => (
        <li key={round} className="flex min-w-0 flex-1 items-start gap-1.5">
          {index > 0 ? (
            <ArrowRight aria-hidden className="mt-5 size-3 shrink-0 text-zinc-400" />
          ) : null}
          <div className="flex min-w-0 flex-1 flex-col gap-px">
            <span className="text-[11px] font-medium text-muted-foreground">Round {round}</span>
            {offer ? (
              <>
                <span className="truncate text-sm font-semibold tabular-nums">
                  {formatMoney({ amount: offer.total, currency: offer.currency })}
                </span>
                <span className="truncate text-xs text-zinc-600">{offer.leadTime ?? "—"}</span>
                <span className="truncate text-xs text-zinc-600">{offer.paymentTerms ?? "—"}</span>
                <span className={cn("truncate text-xs font-medium", changeColor(offer))}>
                  {changeLabel(offer)}
                </span>
              </>
            ) : (
              <span className="text-xs text-muted-foreground">No offer yet</span>
            )}
          </div>
        </li>
      ))}
    </ol>
  );
}

function changeLabel(offer: OfferStep) {
  if (offer.coverage === "baseline") return "Baseline";
  if (offer.coverage === "partial") {
    return `${formatUnits(offer.units)} / ${formatUnits(offer.baselineUnits)}`;
  }
  return offer.deltaPercent === null ? "" : formatDelta(offer.deltaPercent);
}

function changeColor(offer: OfferStep) {
  if (offer.coverage === "baseline") return "text-muted-foreground";
  if (offer.coverage === "partial") return "text-warning";
  return offer.deltaPercent !== null && offer.deltaPercent < 0 ? "text-success" : "text-zinc-600";
}

function Round({ round, supplierName }: { round: RoundView; supplierName: string }) {
  return (
    <section aria-label={`Round ${round.round}`} className="flex flex-col gap-2.5">
      <h3 className="mt-1 flex items-center gap-2.5 text-[11px] font-semibold tracking-wider text-zinc-600 uppercase">
        <span aria-hidden className="h-px flex-1 bg-border" />
        Round {round.round}
        <span aria-hidden className="h-px flex-1 bg-border" />
      </h3>
      {round.baseline ? (
        <>
          <p className="text-center text-xs text-muted-foreground">
            The confirmed quote counts as {supplierName}’s first offer.
          </p>
          <OfferCard offer={round.baseline} />
        </>
      ) : null}
      {round.turn ? <TurnMessages turn={round.turn} supplierName={supplierName} /> : null}
    </section>
  );
}

function TurnMessages({ turn, supplierName }: { turn: TurnView; supplierName: string }) {
  return (
    <>
      <InternalNote label="Strategy">{turn.strategy}</InternalNote>
      <div className="flex max-w-[86%] animate-in flex-col items-end gap-1 self-end fade-in-0">
        <span className="text-[11px] text-muted-foreground">Brand agent</span>
        <p className="rounded-[14px] rounded-br-sm bg-primary px-3 py-2 text-[13px] leading-normal text-primary-foreground">
          {turn.message}
        </p>
      </div>
      {turn.reply ? (
        <>
          <div className="flex max-w-[86%] animate-in flex-col items-start gap-1 self-start fade-in-0">
            <span className="text-[11px] text-muted-foreground">{supplierName}</span>
            <p className="rounded-[14px] rounded-bl-sm bg-muted px-3 py-2 text-[13px] leading-normal">
              {turn.reply.message}
            </p>
          </div>
          <OfferCard offer={turn.reply.offer} />
        </>
      ) : null}
      {turn.pending === "replying" ? (
        <p className="flex items-center gap-2 p-0.5 text-xs text-zinc-600">
          <TypingDots />
          {supplierName} is replying
        </p>
      ) : null}
      {turn.pending === "stopped" ? (
        <p className="flex items-center gap-1.5 self-end text-xs text-destructive">
          <CircleAlert aria-hidden className="size-3" />
          No reply received. The negotiation stopped here.
        </p>
      ) : null}
    </>
  );
}

export function TypingDots() {
  return (
    <span aria-hidden className="inline-flex items-center gap-[3px]">
      <i className="size-[5px] animate-pulse rounded-full bg-current" />
      <i className="size-[5px] animate-pulse rounded-full bg-current [animation-delay:200ms]" />
      <i className="size-[5px] animate-pulse rounded-full bg-current [animation-delay:400ms]" />
    </span>
  );
}

const COVERAGE_TAGS = {
  baseline: { label: "Baseline", variant: "muted" },
  full: { label: "Full order", variant: "success" },
  partial: { label: "Partial order", variant: "warning" },
} as const;

function OfferCard({ offer }: { offer: OfferStep }) {
  const tag = COVERAGE_TAGS[offer.coverage];
  const title = offer.coverage === "baseline" ? "Baseline" : `Round ${offer.round}`;

  return (
    <div
      role="group"
      aria-label={`Offer · ${title}`}
      className="flex w-full max-w-[310px] animate-in flex-col gap-2 self-start rounded-[10px] border border-input bg-card px-3 py-2.5 fade-in-0"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-zinc-600">Offer · {title}</span>
        <Badge variant={tag.variant} className="text-[11px]">
          {tag.label}
        </Badge>
      </div>
      <div className="flex flex-col gap-px">
        <span className="text-lg font-semibold tabular-nums">
          {formatMoney({ amount: offer.total, currency: offer.currency })}
        </span>
        <span className="text-xs text-zinc-600">{describeOffer(offer)}</span>
      </div>
      <dl className="grid grid-cols-3 gap-2 border-t pt-2 text-xs">
        <OfferTerm label="Lead time">{offer.leadTime ?? "—"}</OfferTerm>
        <OfferTerm label="Payment">{offer.paymentTerms ?? "—"}</OfferTerm>
        <OfferTerm label="Units">
          {formatUnits(offer.units)} / {formatUnits(offer.baselineUnits)}
        </OfferTerm>
      </dl>
    </div>
  );
}

function describeOffer(offer: OfferStep) {
  if (offer.coverage === "baseline") return "Your current quote";
  if (offer.coverage === "partial") {
    return `for ${formatUnits(offer.units)} of ${formatUnits(offer.baselineUnits)} units`;
  }
  return offer.deltaPercent === null ? "" : `${formatDelta(offer.deltaPercent)} vs baseline`;
}

function OfferTerm({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="truncate font-medium">{children}</dd>
    </div>
  );
}

interface InternalNoteProps {
  label: string;
  isHighlighted?: boolean;
  children: ReactNode;
}

function InternalNote({ label, isHighlighted = false, children }: InternalNoteProps) {
  return (
    <div
      className={cn(
        "flex animate-in flex-col items-start gap-1.5 rounded-lg bg-ai-muted/50 px-3 py-2.5 fade-in-0",
        isHighlighted ? "border-[1.5px] border-ai" : "border border-dashed border-ai/35",
      )}
    >
      <span className="flex items-center gap-1.5 text-[11px] font-semibold text-ai">
        <Lock aria-hidden className="size-3" />
        Internal · {label}
      </span>
      <div className="flex flex-col items-start gap-1.5 text-[13px] leading-normal text-zinc-700">
        {children}
      </div>
    </div>
  );
}

function VerdictNote({ verdict }: { verdict: Verdict }) {
  if (verdict.kind === "recommended") {
    const { offer } = verdict;
    return (
      <InternalNote label="Recommendation" isHighlighted>
        <Badge variant="success">
          <Check aria-hidden />
          Recommended
        </Badge>
        <p>
          Final offer: {formatMoney({ amount: offer.total, currency: offer.currency })} ·{" "}
          {offer.leadTime} · {offer.paymentTerms}
        </p>
      </InternalNote>
    );
  }
  return (
    <InternalNote label="Not selected">
      {verdict.reasons.length > 0 ? (
        <span className="flex flex-wrap gap-1.5">
          {verdict.reasons.map((reason) => (
            <Badge key={reason} variant="danger">
              {reason}
            </Badge>
          ))}
        </span>
      ) : null}
      {verdict.explanation ? <p>{verdict.explanation}</p> : null}
    </InternalNote>
  );
}
