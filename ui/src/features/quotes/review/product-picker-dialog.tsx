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
      <DialogContent className="gap-3 sm:max-w-xl">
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
  const [query, setQuery] = useState(line.quotedSku ?? "");
  const search = useDebouncedValue(query.trim(), SEARCH_DELAY_MS);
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
      <div className="max-h-80 min-h-40 overflow-y-auto">
        {search === "" ? (
          <p className="py-8 text-center text-muted-foreground">
            Type part of a SKU or a product name.
          </p>
        ) : results.isPending ? (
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
          <ul aria-label="Catalog products" className="flex flex-col gap-1">
            {results.data.data.map((product) => {
              const isCurrent = product.id === line.matchedVariant?.id;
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
                    ) : null}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
      {results.data && results.data.pagination.total > results.data.data.length ? (
        <p className="text-xs text-muted-foreground">
          Showing {results.data.data.length} of {results.data.pagination.total}. Refine the search
          to narrow it down.
        </p>
      ) : null}
    </>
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
