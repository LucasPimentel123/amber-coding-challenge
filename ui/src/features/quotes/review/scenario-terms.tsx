import type { ReactNode } from "react";

import { Button } from "@/components/ui/button";
import {
  type QuoteScenario,
  type ScenarioChanges,
  useReviseScenario,
} from "@/features/quotes/quotes.queries";
import { EditableValue } from "@/features/quotes/review/editable-value";
import { formatAmount } from "@/features/quotes/review/format";
import { issueKind, issuesFor } from "@/features/quotes/review/quote-issues";
import { describeError } from "@/lib/api/client";
import { cn } from "@/lib/utils";

export const CURRENCY_FIELD_ID = "review-currency";

const CURRENCIES = [
  { code: "USD", name: "US dollar" },
  { code: "EUR", name: "Euro" },
  { code: "CNY", name: "Chinese yuan" },
  { code: "GBP", name: "Pound sterling" },
  { code: "HKD", name: "Hong Kong dollar" },
];

interface ScenarioTermsProps {
  brandSlug: string;
  quotationId: string;
  scenario: QuoteScenario;
  editable: boolean;
}

export function ScenarioTerms({ brandSlug, quotationId, scenario, editable }: ScenarioTermsProps) {
  const revise = useReviseScenario({ brandSlug, quotationId });
  const currency = scenario.reviewedCurrency ?? scenario.currency;

  function save(changes: ScenarioChanges) {
    revise.mutate({ scenarioId: scenario.id, changes });
  }

  function saveText(field: "paymentTerms" | "leadTime", value: string | null) {
    save({ [field]: value === scenario[field] ? null : value });
  }

  return (
    <section aria-label="Commercial terms" className="flex flex-col gap-2">
      <div className="grid gap-x-4 gap-y-3 rounded-lg border px-4 py-3 sm:grid-cols-4">
        <Term
          label="Currency"
          htmlFor={CURRENCY_FIELD_ID}
          required
          note={<TermNote scenario={scenario} field="currency" reviewed="reviewedCurrency" />}
          onUndo={
            editable && scenario.reviewedCurrency ? () => save({ currency: null }) : undefined
          }
        >
          {editable ? (
            <select
              id={CURRENCY_FIELD_ID}
              value={currency ?? ""}
              disabled={revise.isPending}
              aria-invalid={!currency}
              onChange={(event) => {
                const value = event.target.value;
                save({ currency: value === scenario.currency ? null : value || null });
              }}
              className="h-8 w-full rounded-md border border-input bg-transparent px-2 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 aria-invalid:border-destructive"
            >
              <option value="">Choose currency</option>
              {currencyOptions(currency).map(({ code, name }) => (
                <option key={code} value={code}>
                  {name ? `${code} · ${name}` : code}
                </option>
              ))}
            </select>
          ) : (
            <TermValue value={currency} />
          )}
        </Term>
        <Term
          label="Payment terms"
          htmlFor="review-payment-terms"
          note={
            <TermNote scenario={scenario} field="paymentTerms" reviewed="reviewedPaymentTerms" />
          }
          onUndo={
            editable && scenario.reviewedPaymentTerms
              ? () => save({ paymentTerms: null })
              : undefined
          }
        >
          {editable ? (
            <EditableValue
              key={scenario.reviewedPaymentTerms ?? scenario.paymentTerms}
              id="review-payment-terms"
              label="Payment terms"
              value={scenario.reviewedPaymentTerms ?? scenario.paymentTerms}
              placeholder="e.g. 30/70"
              disabled={revise.isPending}
              onSave={(value) => saveText("paymentTerms", value)}
            />
          ) : (
            <TermValue value={scenario.reviewedPaymentTerms ?? scenario.paymentTerms} />
          )}
        </Term>
        <Term
          label="Lead time"
          htmlFor="review-lead-time"
          note={<TermNote scenario={scenario} field="leadTime" reviewed="reviewedLeadTime" />}
          onUndo={
            editable && scenario.reviewedLeadTime ? () => save({ leadTime: null }) : undefined
          }
        >
          {editable ? (
            <EditableValue
              key={scenario.reviewedLeadTime ?? scenario.leadTime}
              id="review-lead-time"
              label="Lead time"
              value={scenario.reviewedLeadTime ?? scenario.leadTime}
              placeholder="e.g. 60 days"
              disabled={revise.isPending}
              onSave={(value) => saveText("leadTime", value)}
            />
          ) : (
            <TermValue value={scenario.reviewedLeadTime ?? scenario.leadTime} />
          )}
        </Term>
        <Term label="File total" note={<FileIssues scenario={scenario} field="quotedTotal" />}>
          <TermValue
            value={
              scenario.quotedTotal ? formatAmount(scenario.quotedTotal, scenario.currency) : null
            }
          />
        </Term>
      </div>
      {revise.isError ? (
        <p role="alert" className="text-xs text-destructive">
          Couldn’t save the terms. {describeError(revise.error)}
        </p>
      ) : null}
    </section>
  );
}

function currencyOptions(current: string | null) {
  if (!current || CURRENCIES.some(({ code }) => code === current)) {
    return CURRENCIES;
  }
  return [{ code: current, name: "" }, ...CURRENCIES];
}

interface TermProps {
  label: string;
  htmlFor?: string;
  required?: boolean;
  note: ReactNode;
  onUndo?: () => void;
  children: ReactNode;
}

function Term({ label, htmlFor, required, note, onUndo, children }: TermProps) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <label htmlFor={htmlFor} className="text-xs text-muted-foreground">
        {label}
        {required ? <span className="text-muted-foreground/70"> · required</span> : null}
      </label>
      {children}
      <span className="flex flex-wrap items-center gap-x-1.5 text-xs text-muted-foreground">
        {note}
        {onUndo ? (
          <Button
            variant="link"
            size="sm"
            className="h-auto p-0 text-xs text-link"
            onClick={onUndo}
          >
            Undo
          </Button>
        ) : null}
      </span>
    </div>
  );
}

function TermValue({ value }: { value: string | null }) {
  return (
    <span className={cn("truncate py-1 font-medium", !value && "text-muted-foreground")}>
      {value ?? "Not in file"}
    </span>
  );
}

type TermField = "currency" | "paymentTerms" | "leadTime";

interface TermNoteProps {
  scenario: QuoteScenario;
  field: TermField;
  reviewed: "reviewedCurrency" | "reviewedPaymentTerms" | "reviewedLeadTime";
}

function TermNote({ scenario, field, reviewed }: TermNoteProps) {
  if (scenario[reviewed]) {
    return <span>Edited · file: {scenario[field] ?? "not stated"}</span>;
  }
  if (!scenario[field]) {
    return <span>Not in file</span>;
  }
  return <FileIssues scenario={scenario} field={field} fallback="From file" />;
}

interface FileIssuesProps {
  scenario: QuoteScenario;
  field: string;
  fallback?: string;
}

function FileIssues({ scenario, field, fallback }: FileIssuesProps) {
  const issues = issuesFor(scenario.issues, field);
  if (issues.length === 0) {
    return fallback ? <span>{fallback}</span> : null;
  }
  return (
    <>
      {issues.map((issue, index) => (
        <span
          key={index}
          className={issueKind(issue) === "missing" ? "text-warning" : "text-destructive"}
        >
          {issue.message}
        </span>
      ))}
    </>
  );
}
