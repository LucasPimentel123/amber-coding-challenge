import { ChevronLeft, ChevronRight } from "lucide-react";

import type { Pagination } from "../../../../server/src/shared/domain/types/page";

import { Button } from "@/components/ui/button";

interface TablePaginationProps {
  pagination: Pagination;
  itemLabel: string;
  disabled: boolean;
  onPageChange: (page: number) => void;
}

const numberFormat = new Intl.NumberFormat("en-US");

export function TablePagination({
  pagination,
  itemLabel,
  disabled,
  onPageChange,
}: TablePaginationProps) {
  const { page, pageSize, total, totalPages } = pagination;
  const first = (page - 1) * pageSize + 1;
  const last = Math.min(page * pageSize, total);

  return (
    <nav
      aria-label="Pagination"
      className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t px-6 py-3 text-[13px] text-muted-foreground"
    >
      <p>
        Showing {numberFormat.format(first)}–{numberFormat.format(last)} of{" "}
        {numberFormat.format(total)} {itemLabel}
      </p>
      <div className="flex items-center gap-2">
        <span>
          Page {page} of {totalPages}
        </span>
        <Button
          variant="outline"
          size="icon-sm"
          aria-label="Previous page"
          disabled={disabled || page <= 1}
          onClick={() => onPageChange(page - 1)}
        >
          <ChevronLeft />
        </Button>
        <Button
          variant="outline"
          size="icon-sm"
          aria-label="Next page"
          disabled={disabled || page >= totalPages}
          onClick={() => onPageChange(page + 1)}
        >
          <ChevronRight />
        </Button>
      </div>
    </nav>
  );
}
