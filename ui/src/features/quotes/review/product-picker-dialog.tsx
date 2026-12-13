import { useQuery } from "@tanstack/react-query";
import { Search } from "lucide-react";
import { useEffect, useState } from "react";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { type Product, productSearchQueryOptions } from "@/features/products/products.queries";
import type { QuoteLine, QuoteScenario } from "@/features/quotes/quotes.queries";
import { describeError } from "@/lib/api/client";

const SEARCH_DELAY_MS = 250;

interface ProductPickerDialogProps {
  brandSlug: string;
  brandName: string;
  scenario: QuoteScenario;
  line: QuoteLine | undefined;
  onPick: (product: Product) => void;
  onClose: () => void;
}

export function ProductPickerDialog({
  brandSlug,
  brandName,
  scenario,
  line,
  onPick,
  onClose,
}: ProductPickerDialogProps) {
  return (
    <Dialog open={Boolean(line)} onOpenChange={(open) => (open ? undefined : onClose())}>
      <DialogContent className="max-h-[90dvh] gap-3 overflow-y-auto sm:max-w-xl">
        {line ? (
          <ProductPicker
            key={line.id}
            brandSlug={brandSlug}
            brandName={brandName}
            scenario={scenario}
            line={line}
            onPick={onPick}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

interface ProductPickerProps {
  brandSlug: string;
  brandName: string;
  scenario: QuoteScenario;
  line: QuoteLine;
  onPick: (product: Product) => void;
}

function ProductPicker({ brandSlug, brandName, scenario, line, onPick }: ProductPickerProps) {
  const suggestions = line.suggestedVariants;
  const [query, setQuery] = useState(line.quotedSku ?? "");
  const showSearchResults =
    suggestions.length === 0 || (query.trim() !== "" && query !== line.quotedSku);
  const search = useDebouncedValue(showSearchResults ? query.trim() : "", SEARCH_DELAY_MS);
  const results = useQuery(productSearchQueryOptions({ brandSlug, search }));
  const usedOn = new Map(
    scenario.lines
      .filter((other) => other.id !== line.id && other.matchedVariant)
      .map((other) => [other.matchedVariant?.id, other.position]),
  );

  return (
    <>
      <DialogHeader>
        <DialogTitle>Choose the catalog product</DialogTitle>
        <DialogDescription>
          The supplier wrote{" "}
          <span className="font-mono font-medium text-foreground">
            {line.quotedSku ?? line.description ?? "no SKU"}
          </span>{" "}
          on line {line.position}.
        </DialogDescription>
      </DialogHeader>
      {suggestions.length > 0 ? (
        <section className="flex flex-col gap-2">
          <h3 className="text-sm font-medium">
            {suggestions.length === 1 ? "Suggested match" : "Suggested matches"}
          </h3>
          <ProductChoices products={suggestions} usedOn={usedOn} onPick={onPick} suggested />
        </section>
      ) : null}
      <label className="relative flex items-center">
        <span className="sr-only">Search the {brandName} catalog</span>
        <Search aria-hidden className="absolute left-2.5 size-4 text-muted-foreground" />
        <Input
          autoFocus
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onFocus={(event) => event.currentTarget.select()}
          placeholder="Search by SKU or product name"
          className="pl-8"
        />
      </label>
      {showSearchResults ? (
        <div className="max-h-80 min-h-40 overflow-y-auto">
          {query.trim() === "" ? (
            <p className="py-8 text-center text-muted-foreground">
              Type part of a SKU or a product name.
            </p>
          ) : search !== query.trim() || results.isPending || results.isPlaceholderData ? (
            <div aria-busy className="flex flex-col gap-1.5">
              <span className="sr-only">Searching</span>
              {Array.from({ length: 4 }, (_, row) => (
                <Skeleton key={row} className="h-11" />
              ))}
            </div>
          ) : results.isError ? (
            <p role="alert" className="py-8 text-center text-destructive">
              Couldn’t search the catalog. {describeError(results.error)}
            </p>
          ) : results.data.data.length === 0 ? (
            <p className="py-8 text-center text-muted-foreground">
              No {brandName} products match “{search}”. Try part of the SKU or the product name.
            </p>
          ) : (
            <ProductChoices
              products={results.data.data}
              usedOn={usedOn}
              onPick={onPick}
              currentId={line.matchedVariant?.id}
            />
          )}
        </div>
      ) : null}
      {showSearchResults &&
      results.data &&
      results.data.pagination.total > results.data.data.length ? (
        <p className="text-xs text-muted-foreground">
          Showing {results.data.data.length} of {results.data.pagination.total}. Refine the search
          to narrow it down.
        </p>
      ) : null}
    </>
  );
}

interface ProductChoicesProps {
  products: Product[];
  usedOn: ReadonlyMap<string | undefined, number>;
  onPick: (product: Product) => void;
  currentId?: string;
  suggested?: boolean;
}

function ProductChoices({ products, usedOn, onPick, currentId, suggested }: ProductChoicesProps) {
  return (
    <ul
      aria-label={suggested ? "Suggested products" : "Catalog products"}
      className="flex flex-col gap-1"
    >
      {products.map((product) => {
        const isCurrent = product.id === currentId;
        const otherLine = usedOn.get(product.id);
        return (
          <li key={product.id}>
            <button
              type="button"
              disabled={isCurrent}
              onClick={() => onPick(product)}
              className="flex w-full items-center justify-between gap-3 rounded-md border px-3 py-2 text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 enabled:hover:bg-muted disabled:opacity-60"
            >
              <span className="flex min-w-0 flex-col">
                <span className="truncate font-mono font-medium">{product.sku}</span>
                <span className="truncate text-xs text-muted-foreground">
                  {[product.name ?? product.parentCode, product.color, product.size]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              </span>
              {isCurrent ? (
                <span className="text-xs text-muted-foreground">Current</span>
              ) : otherLine ? (
                <span className="text-xs whitespace-nowrap text-warning">
                  Already on line {otherLine}
                </span>
              ) : suggested ? (
                <span className="text-xs font-medium whitespace-nowrap text-link">Use product</span>
              ) : null}
            </button>
          </li>
        );
      })}
    </ul>
  );
}

function useDebouncedValue(value: string, delayMs: number) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(timer);
  }, [value, delayMs]);
  return debounced;
}
