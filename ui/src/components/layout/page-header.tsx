import type { ReactNode } from "react";

import { SidebarTrigger } from "@/components/ui/sidebar";

interface PageHeaderProps {
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
}

export function PageHeader({ title, description, actions }: PageHeaderProps) {
  return (
    <header className="flex flex-wrap items-center gap-3 border-b px-6 py-4">
      <SidebarTrigger className="-ml-2 md:hidden" />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5 lg:basis-40">
        <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
        {description ? <p className="text-[13px] text-muted-foreground">{description}</p> : null}
      </div>
      {actions ? <div className="flex items-center gap-2">{actions}</div> : null}
    </header>
  );
}
