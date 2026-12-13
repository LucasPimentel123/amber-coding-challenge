import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

interface TableSectionProps {
  label: string;
  compact?: boolean;
  children: ReactNode;
}

export function TableSection({ label, compact, children }: TableSectionProps) {
  return (
    <section
      aria-label={label}
      className={cn(
        "flex min-h-0 min-w-0 flex-1 flex-col overflow-auto bg-card",
        "[&_table]:border-b [&>[data-slot=table-container]]:flex-1",
        "[&_thead]:sticky [&_thead]:top-0 [&_thead]:z-10 [&_thead]:bg-card [&_thead]:shadow-[0_1px_var(--border)]",
        "[&_tbody_tr]:h-[50px] [&_tr>:not(:last-child)]:shadow-[inset_-1px_0_#f0f0f3]",
        !compact && "[&_tr>:first-child]:pl-6 [&_tr>:last-child]:pr-6",
      )}
    >
      {children}
    </section>
  );
}
