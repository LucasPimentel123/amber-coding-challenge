import { useQueryClient } from "@tanstack/react-query";
import { getRouteApi } from "@tanstack/react-router";
import { ArrowRight, Check, LoaderCircle } from "lucide-react";
import { type FormEvent, useEffect, useId, useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useActiveBrand } from "@/features/brands/use-active-brand";
import {
  type QuoteDetail,
  type QuoteScenario,
  type ScenarioReview,
  quoteKeys,
  useConfirmQuote,
  useIsRevisingQuote,
  useReviseSupplier,
} from "@/features/quotes/quotes.queries";
import {
  formatAmount,
  formatQuotedOn,
  formatUploaded,
  plural,
} from "@/features/quotes/review/format";
import { lineElementId, scenarioName } from "@/features/quotes/review/quote-issues";
import {
  ReviewDraftsContext,
  useReportDraft,
  useUnsavedDrafts,
} from "@/features/quotes/review/review-drafts";
import {
  type DeltaTone,
  scenarioStats,
  scenarioTitle,
} from "@/features/quotes/review/scenario-comparison";
import { ScenarioLines } from "@/features/quotes/review/scenario-lines";
import { CURRENCY_FIELD_ID, ScenarioTerms } from "@/features/quotes/review/scenario-terms";
import { describeError } from "@/lib/api/client";
import { cn } from "@/lib/utils";

const route = getRouteApi("/$brandSlug/quotes/$quotationId");

const COLLAPSED_BLOCKERS = 5;

type Blocker = ScenarioReview["blockers"][number];

export function QuoteReview({ quote }: { quote: QuoteDetail }) {
  const { brandSlug } = route.useParams();
  const { brand } = useActiveBrand();
  const { scenario: scenarioPosition } = route.useSearch();
  const navigate = route.useNavigate();
  const [focusedLineId, setFocusedLineId] = useState<string>();
  const { hasUnsavedDrafts, report } = useUnsavedDrafts();
  const editable = quote.confirmedScenarioId === null;
  const scenario =
    quote.scenarios.find((candidate) =>
      editable
        ? candidate.position === scenarioPosition
        : candidate.id === quote.confirmedScenarioId,
    ) ?? quote.scenarios[0];

  useEffect(() => {
    if (focusedLineId) {
      document.getElementById(lineElementId(focusedLineId))?.scrollIntoView?.({ block: "center" });
    }
  }, [focusedLineId, scenario?.id]);

  function selectScenario(position: number) {
    setFocusedLineId(undefined);
    void navigate({ search: (previous) => ({ ...previous, scenario: position }), replace: true });
  }

  function goToBlocker(blocker: Blocker) {
    if (blocker.lineId) {
      setFocusedLineId(blocker.lineId);
    } else if (blocker.code === "missing_currency") {
      document.getElementById(CURRENCY_FIELD_ID)?.focus();
    }
  }

  return (
    <ReviewDraftsContext value={report}>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="flex flex-col gap-6 p-6">
          <QuoteSummary quote={quote} editable={editable} />
          {scenario ? (
            <>
              {editable ? null : <ConfirmedBanner quote={quote} scenario={scenario} />}
              <ScenarioPicker
                scenarios={quote.scenarios}
                selected={scenario}
                confirmedId={quote.confirmedScenarioId}
                onSelect={selectScenario}
              />
              {editable ? <ReviewCallout review={scenario.review} onSelect={goToBlocker} /> : null}
              <ScenarioTerms
                key={scenario.id}
                brandSlug={brandSlug}
                quotationId={quote.id}
                scenario={scenario}
                editable={editable}
              />
              <ScenarioLines
                brandSlug={brandSlug}
                brandName={brand?.name ?? "brand"}
                quotationId={quote.id}
                scenario={scenario}
                editable={editable}
                focusedLineId={focusedLineId}
              />
            </>
          ) : (
            <p className="rounded-lg border border-dashed p-6 text-center text-muted-foreground">
              No scenarios were found in this file.
            </p>
          )}
        </div>
      </div>
      {scenario && editable ? (
        <ConfirmBar quote={quote} scenario={scenario} hasUnsavedDrafts={hasUnsavedDrafts} />
      ) : null}
    </ReviewDraftsContext>
  );
}

function QuoteSummary({ quote, editable }: { quote: QuoteDetail; editable: boolean }) {
  return (
    <header className="flex flex-col gap-1.5">
      <SupplierName quote={quote} editable={editable} />
      <p className="flex flex-wrap gap-x-1.5 text-[13px] text-muted-foreground">
        <span>{quote.quotedOn ? `Quoted ${formatQuotedOn(quote.quotedOn)}` : "No quote date"}</span>
        <span aria-hidden>·</span>
        <span>Uploaded {formatUploaded(quote.createdAt)}</span>
      </p>
    </header>
  );
}

function SupplierName({ quote, editable }: { quote: QuoteDetail; editable: boolean }) {
  const { brandSlug } = route.useParams();
  const revise = useReviseSupplier({ brandSlug, quotationId: quote.id });
  const name = quote.reviewedSupplierName ?? quote.supplierName;
  const [draft, setDraft] = useState<string>();
  useReportDraft(draft !== undefined);

  function save(event: FormEvent) {
    event.preventDefault();
    const next = draft?.trim() || null;
    revise.mutate(next === quote.supplierName ? null : next, {
      onSuccess: () => setDraft(undefined),
    });
  }

  if (draft !== undefined) {
    return (
      <form onSubmit={save} className="flex flex-col gap-1.5">
        <label htmlFor="review-supplier-name" className="text-xs text-muted-foreground">
          Supplier name
        </label>
        <div className="flex items-center gap-2">
          <Input
            id="review-supplier-name"
            autoFocus
            value={draft}
            placeholder={quote.supplierName ?? "Supplier name"}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => event.key === "Escape" && setDraft(undefined)}
            className="h-8 max-w-sm"
          />
          <Button type="submit" size="sm" disabled={revise.isPending}>
            Save
          </Button>
          <Button type="button" variant="ghost" size="sm" onClick={() => setDraft(undefined)}>
            Cancel
          </Button>
        </div>
        {revise.isError ? (
          <p role="alert" className="text-xs text-destructive">
            Couldn’t save the supplier name. {describeError(revise.error)}
          </p>
        ) : null}
      </form>
    );
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <h2 className="text-lg font-semibold tracking-tight">{name ?? "Supplier not identified"}</h2>
      {name ? null : <Badge variant="warning">Missing</Badge>}
      {quote.reviewedSupplierName ? (
        <span className="text-xs text-muted-foreground">
          Edited · file: {quote.supplierName ?? "not stated"}
        </span>
      ) : null}
      {editable ? (
        <Button
          variant={name ? "link" : "outline"}
          size="sm"
          className={cn(name && "h-auto p-0 text-link")}
          aria-label={name ? "Edit supplier name" : undefined}
          onClick={() => setDraft(name ?? "")}
        >
          {name ? "Edit" : "Add supplier name"}
        </Button>
      ) : null}
    </div>
  );
}

interface ReviewCalloutProps {
  review: ScenarioReview;
  onSelect: (blocker: Blocker) => void;
}

function ReviewCallout({ review, onSelect }: ReviewCalloutProps) {
  const [expanded, setExpanded] = useState(false);
  const { blockers, warnings } = review;
  const visible = expanded ? blockers : blockers.slice(0, COLLAPSED_BLOCKERS);
  const isBlocked = blockers.length > 0;

  return (
    <section
      aria-labelledby="review-callout-heading"
      className={cn(
        "flex flex-col gap-2.5 rounded-lg border px-3.5 py-3",
        isBlocked ? "bg-muted/40" : "border-success/20 bg-success-muted",
      )}
    >
      <div className="flex items-start gap-2.5">
        {isBlocked ? (
          <ArrowRight aria-hidden className="mt-0.5 size-4 shrink-0" />
        ) : (
          <Check aria-hidden className="mt-0.5 size-4 shrink-0 text-success" />
        )}
        <div className="flex flex-col gap-0.5">
          <h3 id="review-callout-heading" className="font-semibold">
            {isBlocked
              ? `Resolve ${plural(blockers.length, "item")} before confirming the quote`
              : "Ready to confirm"}
          </h3>
          <p className="text-[13px] text-muted-foreground">
            {isBlocked
              ? "Every product needs a catalog match, a quantity and a unit price, and the scenario needs a currency."
              : "Every product has a catalog match, a quantity and a unit price."}
          </p>
        </div>
      </div>
      {isBlocked ? (
        <ul className="flex flex-col">
          {visible.map((blocker, index) => (
            <li key={`${blocker.code}-${blocker.lineId}-${index}`}>
              <button
                type="button"
                onClick={() => onSelect(blocker)}
                className="flex w-full items-center gap-2 rounded-md px-1.5 py-1 text-left hover:bg-muted"
              >
                <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-destructive" />
                <span className="flex-1">{blocker.message}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {blockers.length > COLLAPSED_BLOCKERS ? (
        <Button
          variant="link"
          size="sm"
          className="h-auto self-start p-0 text-link"
          onClick={() => setExpanded((value) => !value)}
        >
          {expanded ? "Show fewer" : `Show all ${blockers.length}`}
        </Button>
      ) : null}
      {warnings.length > 0 ? (
        <div className="flex flex-col gap-1 border-t pt-2.5">
          <span className="text-xs font-medium text-muted-foreground">
            Won’t block confirmation
          </span>
          {warnings.map((warning, index) => (
            <span key={index} className="flex items-center gap-2 text-[13px]">
              <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-warning" />
              {warning.message}
            </span>
          ))}
        </div>
      ) : null}
    </section>
  );
}

function ConfirmedBanner({ quote, scenario }: { quote: QuoteDetail; scenario: QuoteScenario }) {
  return (
    <section
      aria-label="Quote confirmed"
      className="flex items-start gap-2.5 rounded-lg border border-success/20 bg-success-muted px-3.5 py-3"
    >
      <Check aria-hidden className="mt-0.5 size-4 shrink-0 text-success" />
      <div className="flex flex-col gap-0.5">
        <p className="font-semibold">
          Quote confirmed{quote.confirmedAt ? ` on ${formatUploaded(quote.confirmedAt)}` : ""}
        </p>
        <p className="text-[13px] text-muted-foreground">
          {scenarioName(scenario)} is locked, so negotiation starts from exactly these products and
          terms.
        </p>
      </div>
    </section>
  );
}

const DELTA_VARIANTS = {
  neutral: "secondary",
  lower: "success",
  higher: "warning",
} as const satisfies Record<DeltaTone, string>;

interface ScenarioPickerProps {
  scenarios: QuoteScenario[];
  selected: QuoteScenario;
  confirmedId: string | null;
  onSelect: (position: number) => void;
}

function ScenarioPicker({ scenarios, selected, confirmedId, onSelect }: ScenarioPickerProps) {
  return (
    <fieldset className="flex flex-col gap-2.5">
      <legend className="mb-2.5 flex w-full items-baseline justify-between gap-2">
        <span className="font-semibold">Scenarios</span>
        <span className="text-xs text-muted-foreground">
          {confirmedId ? "Locked" : `${plural(scenarios.length, "scenario")} in this file`}
        </span>
      </legend>
      <div className="grid gap-2.5 sm:grid-cols-2">
        {scenarios.map((scenario) => (
          <ScenarioCard
            key={scenario.id}
            scenario={scenario}
            selected={selected}
            isConfirmed={scenario.id === confirmedId}
            disabled={confirmedId !== null}
            onSelect={() => onSelect(scenario.position)}
          />
        ))}
      </div>
    </fieldset>
  );
}

interface ScenarioCardProps {
  scenario: QuoteScenario;
  selected: QuoteScenario;
  isConfirmed: boolean;
  disabled: boolean;
  onSelect: () => void;
}

function ScenarioCard({ scenario, selected, isConfirmed, disabled, onSelect }: ScenarioCardProps) {
  const id = useId();
  const checked = scenario.id === selected.id;
  const { blockers } = scenario.review;
  const stats = scenarioStats({ scenario, compareTo: checked ? undefined : selected });

  return (
    <label
      className={cn(
        "flex flex-col gap-3 rounded-lg border p-3.5 transition-colors has-focus-visible:ring-[3px] has-focus-visible:ring-ring/50",
        disabled ? "cursor-default" : "cursor-pointer hover:bg-muted/40",
        disabled && !checked && "opacity-60",
        checked && "border-link bg-blue-50/60 hover:bg-blue-50/60",
      )}
    >
      <span className="flex items-start gap-2.5">
        <input
          type="radio"
          name="scenario"
          checked={checked}
          disabled={disabled}
          onChange={onSelect}
          aria-labelledby={`${id}-name ${id}-title`}
          aria-describedby={`${id}-versus ${id}-details`}
          className="mt-1 accent-(--link)"
        />
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="flex items-baseline gap-2 text-xs text-muted-foreground">
            <span id={`${id}-name`} className="min-w-0 flex-1 truncate">
              {scenarioName(scenario)}
            </span>
            {checked ? null : (
              <span id={`${id}-versus`} className="max-w-[50%] truncate text-[11px]">
                vs {scenarioName(selected)}
              </span>
            )}
          </span>
          <span id={`${id}-title`} className="truncate text-[15px] font-semibold">
            {scenarioTitle(scenario)}
          </span>
        </span>
      </span>
      <span id={`${id}-details`} className="flex flex-col gap-3">
        <span className="flex flex-col gap-1.5 border-t pt-2.5 text-[13px]">
          {stats.map((stat) => (
            <span key={stat.label} className="flex min-h-5 items-center gap-2">
              <span className="flex-1 text-muted-foreground">{stat.label}</span>
              <span className="font-medium tabular-nums">{stat.value}</span>
              {stat.delta ? (
                <Badge
                  variant={DELTA_VARIANTS[stat.delta.tone]}
                  className="px-1.5 py-0 text-[11px] font-semibold tabular-nums"
                >
                  {stat.delta.label}
                </Badge>
              ) : null}
            </span>
          ))}
        </span>
        <span
          className={cn(
            "text-xs font-medium",
            isConfirmed || blockers.length === 0 ? "text-success" : "text-warning",
          )}
        >
          {isConfirmed
            ? "Confirmed"
            : blockers.length
              ? `${plural(blockers.length, "item")} to resolve`
              : "Ready to confirm"}
        </span>
      </span>
    </label>
  );
}

interface ConfirmBarProps {
  quote: QuoteDetail;
  scenario: QuoteScenario;
  hasUnsavedDrafts: boolean;
}

function ConfirmBar({ quote, scenario, hasUnsavedDrafts }: ConfirmBarProps) {
  const { brandSlug } = route.useParams();
  const queryClient = useQueryClient();
  const input = { brandSlug, quotationId: quote.id };
  const confirm = useConfirmQuote(input);
  const isRevising = useIsRevisingQuote(input);
  const { blockers, total } = scenario.review;
  const currency = scenario.reviewedCurrency ?? scenario.currency;
  const hint = isRevising
    ? "Saving your changes…"
    : hasUnsavedDrafts
      ? "Save or discard your changes to confirm"
      : blockers.length
        ? `Resolve ${plural(blockers.length, "item")} to confirm`
        : null;

  function confirmQuote() {
    // A field saves on blur, which runs just before this click.
    if (queryClient.isMutating({ mutationKey: quoteKeys.revisions(input) }) > 0) {
      return;
    }
    confirm.mutate(scenario.id);
  }

  return (
    <div className="flex flex-wrap items-center gap-3 border-t bg-background px-6 py-3">
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="text-xs text-muted-foreground">{scenarioName(scenario)} total</span>
        <span className="font-semibold tabular-nums">
          {total ? formatAmount(total, currency) : "Incomplete"}
        </span>
        {confirm.isError ? (
          <span role="alert" className="text-xs text-destructive">
            Couldn’t confirm the quote. {describeError(confirm.error)}
          </span>
        ) : null}
      </div>
      {hint ? <span className="text-xs text-muted-foreground">{hint}</span> : null}
      <Button disabled={hint !== null || confirm.isPending} onClick={confirmQuote}>
        {confirm.isPending ? <LoaderCircle className="animate-spin" /> : null}
        Confirm quote
      </Button>
    </div>
  );
}
