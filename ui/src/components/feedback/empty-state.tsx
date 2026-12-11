import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

interface EmptyStateProps {
  icon: LucideIcon;
  title: string;
  description?: ReactNode;
  children?: ReactNode;
  iconClassName?: string;
  className?: string;
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  children,
  iconClassName,
  className,
}: EmptyStateProps) {
  return (
    <div
      className={cn(
        "mx-auto flex max-w-md flex-col items-center gap-2.5 px-6 py-12 text-center",
        className,
      )}
    >
      <span className="flex size-12 items-center justify-center rounded-[10px] border bg-background">
        <Icon aria-hidden className={cn("size-[22px] text-zinc-700", iconClassName)} />
      </span>
      <h2 className="mt-1 text-base font-semibold">{title}</h2>
      {description ? <p className="leading-relaxed text-muted-foreground">{description}</p> : null}
      {children}
    </div>
  );
}
