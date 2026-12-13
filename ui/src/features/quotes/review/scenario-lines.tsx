import { Check, Search } from "lucide-react";
import { useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { Product } from "@/features/products/products.queries";
import {
  type LineChanges,
  type QuoteLine,
  type QuoteScenario,
  useReviseLine,
} from "@/features/quotes/quotes.queries";
import { EditableValue } from "@/features/quotes/review/editable-value";
import {
  checkDiscount,
  checkQuantity,
  checkUnitPrice,
} from "@/features/quotes/review/review-values";
import { formatAmount, formatPercent, formatQuantity } from "@/features/quotes/review/format";
import { ProductPickerDialog } from "@/features/quotes/review/product-picker-dialog";
import {
  cellLabel,
  issueKind,
  lineCell,
  lineElementId,
  scenarioName,
} from "@/features/quotes/review/quote-issues";
import { describeError } from "@/lib/api/client";

interface ScenarioLinesProps {
  brandSlug: string;
  brandName: string;
  quotationId: string;
  scenario: QuoteScenario;
  editable: boolean;
  focusedLineId: string | undefined;
}

export function ScenarioLines({
  brandSlug,
  brandName,
  quotationId,
  scenario,
  editable,
  focusedLineId,
}: ScenarioLinesProps) {
  const revise = useReviseLine({ brandSlug, quotationId });
  const [pickingLineId, setPickingLineId] = useState<string>();
  const pickingLine = scenario.lines.find((line) => line.id === pickingLineId);

  function save(line: QuoteLine, changes: LineChanges) {
    revise.mutate({ lineId: line.id, changes });
  }

  function pick(product: Product) {
    if (pickingLine) {
      save(pickingLine, { productVariantId: product.id });
    }
    setPickingLineId(undefined);
  }

  return (
    <section aria-labelledby="lines-heading" className="flex flex-col gap-2.5">
      <h3 id="lines-heading" className="font-semibold">
        Products · {scenarioName(scenario)}
      </h3>
      {revise.isError ? (
        <p role="alert" className="text-xs text-destructive">
          Couldn’t save the change. {describeError(revise.error)}
        </p>
      ) : null}
      <div className="overflow-hidden rounded-lg border">
        <Table className="table-fixed">
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead className="h-9 px-3 text-xs text-muted-foreground">Product</TableHead>
              <TableHead className="h-9 w-28 px-3 text-right text-xs text-muted-foreground">
                Qty
              </TableHead>
              <TableHead className="h-9 w-28 px-3 text-right text-xs text-muted-foreground">
                Unit price
              </TableHead>
              <TableHead className="h-9 w-24 px-3 text-right text-xs text-muted-foreground">
                Disc.
              </TableHead>
              <TableHead className="h-9 w-28 px-3 text-right text-xs text-muted-foreground">
                Total
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {scenario.lines.map((line) => (
              <LineRow
                key={line.id}
                line={line}
                scenario={scenario}
                brandName={brandName}
                editable={editable}
                isSaving={revise.isPending}
                isFocused={line.id === focusedLineId}
                onPickProduct={() => setPickingLineId(line.id)}
                onSave={(changes) => save(line, changes)}
              />
            ))}
          </TableBody>
        </Table>
        {scenario.lines.length === 0 ? (
          <p className="p-6 text-center text-muted-foreground">This scenario has no products.</p>
        ) : null}
      </div>
      <ProductPickerDialog
        brandSlug={brandSlug}
        brandName={brandName}
        scenario={scenario}
        line={pickingLine}
        onPick={pick}
        onClose={() => setPickingLineId(undefined)}
      />
    </section>
  );
}

interface LineRowProps {
  line: QuoteLine;
  scenario: QuoteScenario;
  brandName: string;
  editable: boolean;
  isSaving: boolean;
  isFocused: boolean;
  onPickProduct: () => void;
  onSave: (changes: LineChanges) => void;
}

function LineRow({
  line,
  scenario,
  brandName,
  editable,
  isSaving,
  isFocused,
  onPickProduct,
  onSave,
}: LineRowProps) {
  const blockers = scenario.review.blockers.filter((blocker) => blocker.lineId === line.id);
  const label = line.quotedSku ?? `line ${line.position}`;
  const total = scenario.review.lineTotals[line.id];

  return (
    <TableRow
      id={lineElementId(line.id)}
      data-state={isFocused ? "selected" : undefined}
      className="align-top data-[state=selected]:bg-warning-muted/70"
    >
      <TableCell className="px-3 py-2.5 whitespace-normal">
        <LineProduct
          line={line}
          brandName={brandName}
          editable={editable}
          isSaving={isSaving}
          blockers={blockers.map((blocker) => blocker.message)}
          onPickProduct={onPickProduct}
          onUndoMatch={() => onSave({ productVariantId: null })}
        />
      </TableCell>
      <TableCell className="px-3 py-2.5 text-right tabular-nums">
        <LineAmount
          label={`Quantity for ${label}`}
          fileValue={line.quantity}
          reviewedValue={line.reviewedQuantity}
          format={formatQuantity}
          placeholder="Add qty"
          inputMode="numeric"
          editable={editable}
          isSaving={isSaving}
          invalid={blockers.some((blocker) => blocker.code.endsWith("_quantity"))}
          validate={checkQuantity}
          onSave={(value) => onSave({ quantity: value })}
        />
      </TableCell>
      <TableCell className="px-3 py-2.5 text-right tabular-nums">
        <LineAmount
          label={`Unit price for ${label}`}
          fileValue={line.unitPrice}
          reviewedValue={line.reviewedUnitPrice}
          format={(value) => formatAmount(value)}
          placeholder="Add price"
          inputMode="decimal"
          editable={editable}
          isSaving={isSaving}
          invalid={blockers.some((blocker) => blocker.code.endsWith("_unit_price"))}
          validate={checkUnitPrice}
          onSave={(value) => onSave({ unitPrice: value })}
        />
      </TableCell>
      <TableCell className="px-3 py-2.5 text-right tabular-nums">
        <LineAmount
          label={`Discount for ${label}`}
          fileValue={line.discountPercent}
          reviewedValue={line.reviewedDiscountPercent}
          format={formatPercent}
          placeholder="0%"
          inputMode="decimal"
          editable={editable}
          isSaving={isSaving}
          invalid={blockers.some((blocker) => blocker.code === "invalid_discount")}
          validate={checkDiscount}
          onSave={(value) => onSave({ discountPercent: value })}
        />
      </TableCell>
      <TableCell className="px-3 py-2.5 text-right font-medium tabular-nums">
        {total ? formatAmount(total) : <span className="text-muted-foreground">—</span>}
      </TableCell>
    </TableRow>
  );
}

interface LineAmountProps {
  label: string;
  fileValue: string | null;
  reviewedValue: string | null;
  format: (value: string) => string;
  placeholder: string;
  inputMode: "numeric" | "decimal";
  editable: boolean;
  isSaving: boolean;
  invalid: boolean;
  validate: (value: string) => string | undefined;
  onSave: (value: string | null) => void;
}

function LineAmount({
  label,
  fileValue,
  reviewedValue,
  format,
  placeholder,
  inputMode,
  editable,
  isSaving,
  invalid,
  validate,
  onSave,
}: LineAmountProps) {
  const value = reviewedValue ?? fileValue;
  if (!editable) {
    return value ? format(value) : <span className="text-muted-foreground">—</span>;
  }
  return (
    <span className="flex flex-col items-end gap-1">
      <EditableValue
        key={value}
        label={label}
        value={value}
        placeholder={placeholder}
        inputMode={inputMode}
        disabled={isSaving}
        invalid={invalid}
        validate={validate}
        className="text-right tabular-nums"
        onSave={(next) => onSave(next === fileValue ? null : next)}
      />
      {reviewedValue !== null ? (
        <span className="text-xs whitespace-nowrap text-muted-foreground">
          file: {fileValue ? format(fileValue) : "—"}{" "}
          <Button
            variant="link"
            size="sm"
            className="h-auto p-0 text-xs text-link"
            onClick={() => onSave(null)}
          >
            Undo
          </Button>
        </span>
      ) : null}
    </span>
  );
}

interface LineProductProps {
  line: QuoteLine;
  brandName: string;
  editable: boolean;
  isSaving: boolean;
  blockers: string[];
  onPickProduct: () => void;
  onUndoMatch: () => void;
}

function LineProduct({
  line,
  brandName,
  editable,
  isSaving,
  blockers,
  onPickProduct,
  onUndoMatch,
}: LineProductProps) {
  const source = cellLabel(lineCell(line));
  const variant = line.matchedVariant;
  const pickLabel = line.suggestedVariants.length ? "Review suggestions" : "Choose product";
  const isBuyerMatch = variant !== null && variant.sku !== line.quotedSku;
  const fileIssues = line.issues.filter((issue) => issueKind(issue) === "inconsistent");

  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      {variant ? (
        <>
          <span className="flex min-w-0 items-center gap-1.5 font-medium">
            {isBuyerMatch ? null : (
              <Check
                role="img"
                aria-label="Exact SKU match"
                className="size-3.5 shrink-0 text-success"
              />
            )}
            <span className="truncate">{variant.name ?? variant.parentCode}</span>
            {isBuyerMatch ? <Badge variant="ai">Matched by you</Badge> : null}
          </span>
          <span className="truncate text-xs text-muted-foreground">
            <span className="font-mono">{variant.sku}</span>
            {[variant.color, variant.size].filter(Boolean).map((part) => ` · ${part}`)}
          </span>
          {isBuyerMatch ? (
            <span className="truncate text-xs text-muted-foreground">
              Supplier wrote <span className="font-mono">{line.quotedSku ?? "no SKU"}</span>
              {source ? ` · ${source}` : null}
            </span>
          ) : source ? (
            <span className="text-xs text-muted-foreground">{source}</span>
          ) : null}
        </>
      ) : (
        <>
          <span className="truncate font-mono font-medium">
            {line.quotedSku ?? line.description ?? "No SKU in file"}
          </span>
          <span className="text-xs text-warning">
            No exact match in the {brandName} catalog{source ? ` · ${source}` : null}
          </span>
        </>
      )}
      {blockers.map((message) => (
        <span key={message} className="text-xs font-medium text-destructive">
          {message}
        </span>
      ))}
      {fileIssues.map((issue, index) => (
        <span key={index} className="text-xs text-muted-foreground">
          {issue.message}
        </span>
      ))}
      {editable ? (
        <span className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
          {variant ? (
            <Button
              variant="link"
              size="sm"
              className="h-auto p-0 text-xs text-link"
              disabled={isSaving}
              aria-label={`Change product for ${line.quotedSku ?? `line ${line.position}`}`}
              onClick={onPickProduct}
            >
              Change product
            </Button>
          ) : (
            <Button
              variant="outline"
              size="xs"
              disabled={isSaving}
              aria-label={`${pickLabel} for ${line.quotedSku ?? `line ${line.position}`}`}
              onClick={onPickProduct}
            >
              <Search />
              {pickLabel}
            </Button>
          )}
          {isBuyerMatch ? (
            <Button
              variant="link"
              size="sm"
              className="h-auto p-0 text-xs text-link"
              disabled={isSaving}
              onClick={onUndoMatch}
            >
              Undo match
            </Button>
          ) : null}
        </span>
      ) : null}
    </div>
  );
}
