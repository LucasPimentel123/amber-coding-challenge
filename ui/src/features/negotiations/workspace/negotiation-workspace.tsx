import { useQuery } from "@tanstack/react-query";
import { getRouteApi, Link } from "@tanstack/react-router";
import { ArrowLeft, Check, CircleAlert, FileWarning, LoaderCircle, SearchX } from "lucide-react";
import type { ReactNode } from "react";

import { EmptyState } from "@/components/feedback/empty-state";
import { ErrorState } from "@/components/feedback/error-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { Skeleton } from "@/components/ui/skeleton";
import { formatMoney, formatUnits } from "@/features/negotiations/format";
import {
  type Workspace,
  workspaceQueryOptions,
} from "@/features/negotiations/negotiations.queries";
import { NegotiationBrief } from "@/features/negotiations/workspace/negotiation-brief";
import {
  basketUnits,
  failureView,
  recommendationView,
  supplierViews,
  workspaceStatus,
} from "@/features/negotiations/workspace/negotiation-view";
import {
  FailureBanner,
  RecommendationBanner,
} from "@/features/negotiations/workspace/outcome-banners";
import { SupplierColumn } from "@/features/negotiations/workspace/supplier-column";
import { plural } from "@/features/quotes/review/format";
import { ApiError, describeError } from "@/lib/api/client";

const route = getRouteApi("/$brandSlug/negotiations/$quotationId");
const SUPPLIER_COUNT = 3;

export function NegotiationWorkspace() {
  const { brandSlug, quotationId } = route.useParams();
  const workspace = useQuery(workspaceQueryOptions({ brandSlug, quotationId }));

  // A failed poll keeps the last loaded workspace on screen; the next poll catches up.
  if (workspace.data) {
    return <LoadedWorkspace brandSlug={brandSlug} workspace={workspace.data} />;
  }
  return (
    <WorkspaceShell brandSlug={brandSlug}>
      {workspace.isError ? (
        <WorkspaceError
          brandSlug={brandSlug}
          quotationId={quotationId}
          error={workspace.error}
          onRetry={() => void workspace.refetch()}
        />
      ) : (
        <WorkspaceSkeleton />
      )}
    </WorkspaceShell>
  );
}

function LoadedWorkspace({ brandSlug, workspace }: { brandSlug: string; workspace: Workspace }) {
  const recommendation = recommendationView(workspace);
  const failure = failureView(workspace);

  return (
    <WorkspaceShell brandSlug={brandSlug} workspace={workspace}>
      <NegotiationBrief brandSlug={brandSlug} workspace={workspace} />
      {failure ? <FailureBanner brandSlug={brandSlug} failure={failure} /> : null}
      {recommendation && workspace.negotiation ? (
        <RecommendationBanner
          brandSlug={brandSlug}
          negotiationId={workspace.negotiation.id}
          recommendation={recommendation}
        />
      ) : null}
      <div className="grid flex-1 grid-cols-1 gap-4 px-6 pt-4 pb-6 lg:min-h-[max(420px,calc(100svh_-_16rem))] lg:grid-cols-3 lg:grid-rows-[minmax(0,1fr)]">
        {supplierViews(workspace).map((view) => (
          <SupplierColumn key={view.supplier} view={view} />
        ))}
      </div>
    </WorkspaceShell>
  );
}

interface WorkspaceShellProps {
  brandSlug: string;
  workspace?: Workspace;
  children: ReactNode;
}

function WorkspaceShell({ brandSlug, workspace, children }: WorkspaceShellProps) {
  return (
    <div className="flex flex-1 flex-col lg:h-svh lg:overflow-y-auto">
      <header className="flex shrink-0 flex-wrap items-center gap-3 border-b px-6 py-4">
        <SidebarTrigger className="-ml-2 md:hidden" />
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <Link
            to="/$brandSlug/negotiations"
            params={{ brandSlug }}
            className="flex items-center gap-1.5 self-start text-[13px] text-zinc-600 hover:text-foreground"
          >
            <ArrowLeft aria-hidden className="size-3.5" />
            Negotiations
          </Link>
          {workspace ? (
            <>
              <h1 className="truncate text-xl font-semibold tracking-tight">
                {workspace.quotation.fileName}
              </h1>
              <p className="text-[13px] text-muted-foreground">{describeBaseline(workspace)}</p>
            </>
          ) : (
            <h1 className="text-xl font-semibold tracking-tight">Negotiation</h1>
          )}
        </div>
        {workspace ? <StatusBadge workspace={workspace} /> : null}
      </header>
      {children}
    </div>
  );
}

function describeBaseline({ baseline }: Workspace) {
  return [
    "Baseline: Supplier 1’s confirmed quote",
    plural(baseline.lines.length, "line"),
    `${formatUnits(basketUnits(baseline))} units`,
    formatMoney({ amount: baseline.total, currency: baseline.currency }),
    baseline.leadTime,
    baseline.paymentTerms,
  ]
    .filter(Boolean)
    .join(" · ");
}

function StatusBadge({ workspace }: { workspace: Workspace }) {
  const status = workspaceStatus(workspace);
  return (
    <Badge role="status" variant={status.tone} className="px-2.5 py-1">
      {status.isBusy ? <LoaderCircle aria-hidden className="animate-spin" /> : null}
      {status.tone === "success" ? <Check aria-hidden /> : null}
      {status.tone === "danger" || status.tone === "warning" ? <CircleAlert aria-hidden /> : null}
      {status.label}
    </Badge>
  );
}

interface WorkspaceErrorProps {
  brandSlug: string;
  quotationId: string;
  error: Error;
  onRetry: () => void;
}

function WorkspaceError({ brandSlug, quotationId, error, onRetry }: WorkspaceErrorProps) {
  if (error instanceof ApiError && error.status === 404) {
    return (
      <EmptyState
        icon={SearchX}
        title="This quote isn’t available"
        description="It may have been removed, or it belongs to another brand."
      >
        <Button asChild variant="outline" className="mt-2">
          <Link to="/$brandSlug/negotiations" params={{ brandSlug }}>
            Back to negotiations
          </Link>
        </Button>
      </EmptyState>
    );
  }
  if (error instanceof ApiError && error.status === 409) {
    return (
      <EmptyState
        icon={FileWarning}
        title="This quote isn’t confirmed yet"
        description="Review the quote and confirm one of its scenarios before negotiating it."
      >
        <Button asChild variant="outline" className="mt-2">
          <Link to="/$brandSlug/quotes/$quotationId" params={{ brandSlug, quotationId }}>
            Review the quote
          </Link>
        </Button>
      </EmptyState>
    );
  }
  return (
    <ErrorState
      title="Couldn’t load this negotiation"
      description={describeError(error)}
      onRetry={onRetry}
    />
  );
}

function WorkspaceSkeleton() {
  return (
    <div aria-busy className="flex flex-1 flex-col gap-4 p-6">
      <span className="sr-only">Loading negotiation</span>
      <Skeleton className="h-16" />
      <div className="grid flex-1 grid-cols-1 gap-4 lg:grid-cols-3">
        {Array.from({ length: SUPPLIER_COUNT }, (_, column) => (
          <Skeleton key={column} className="min-h-80" />
        ))}
      </div>
    </div>
  );
}
