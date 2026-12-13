import { type UseQueryResult, useQuery } from "@tanstack/react-query";
import { getRouteApi, Link } from "@tanstack/react-router";

import { TablePagination } from "@/components/data-table/table-pagination";
import { EmptyState } from "@/components/feedback/empty-state";
import { ErrorState } from "@/components/feedback/error-state";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { getNavSection } from "@/config/navigation";
import { useActiveBrand } from "@/features/brands/use-active-brand";
import {
  NegotiationsList,
  NegotiationsListSkeleton,
} from "@/features/negotiations/negotiations-list";
import {
  type NegotiationsPage as NegotiationsPageData,
  negotiationsQueryOptions,
} from "@/features/negotiations/negotiations.queries";
import { describeError } from "@/lib/api/client";

const route = getRouteApi("/$brandSlug/negotiations/");
const section = getNavSection("negotiations");

export function NegotiationsPage() {
  const { brandSlug, brand } = useActiveBrand();
  const params = route.useSearch();
  const navigate = route.useNavigate();
  const negotiations = useQuery(negotiationsQueryOptions({ brandSlug, params }));

  function setPage(page: number) {
    void navigate({ search: (previous) => ({ ...previous, page }) });
  }

  return (
    <div className="flex h-dvh flex-col">
      <PageHeader
        title={section.label}
        description="Select a confirmed quote to open its negotiation workspace."
      />
      <section
        aria-label="Negotiations"
        className="@container flex min-h-0 flex-1 flex-col overflow-auto @max-[516px]:[&>nav]:gap-1.5 @max-[516px]:[&>nav]:px-4 @max-[516px]:[&>nav]:text-xs"
      >
        <NegotiationsResults
          brandSlug={brandSlug}
          brandName={brand?.name}
          negotiations={negotiations}
          onPageChange={setPage}
        />
      </section>
    </div>
  );
}

interface NegotiationsResultsProps {
  brandSlug: string;
  brandName: string | undefined;
  negotiations: UseQueryResult<NegotiationsPageData>;
  onPageChange: (page: number) => void;
}

function NegotiationsResults({
  brandSlug,
  brandName,
  negotiations,
  onPageChange,
}: NegotiationsResultsProps) {
  if (negotiations.isPending) {
    return <NegotiationsListSkeleton />;
  }

  if (negotiations.isError) {
    return (
      <ErrorState
        title="Couldn’t load negotiations"
        description={describeError(negotiations.error)}
        onRetry={() => void negotiations.refetch()}
      />
    );
  }

  const { data, pagination } = negotiations.data;

  if (pagination.total === 0) {
    return (
      <EmptyState
        icon={section.icon}
        iconClassName="text-ai"
        title={brandName ? `No confirmed quotes for ${brandName} yet` : "No confirmed quotes yet"}
        description="Review and confirm a supplier quote first. Confirmed quotes show up here, ready for the brand agent to negotiate."
      >
        <Button asChild className="mt-2">
          <Link to="/$brandSlug/quotes" params={{ brandSlug }}>
            Go to Quotes
          </Link>
        </Button>
      </EmptyState>
    );
  }

  if (data.length === 0) {
    return (
      <EmptyState
        icon={section.icon}
        title="This page is empty"
        description={`The confirmed quotes only go up to page ${pagination.totalPages}.`}
      >
        <Button variant="outline" className="mt-2" onClick={() => onPageChange(1)}>
          Go to the first page
        </Button>
      </EmptyState>
    );
  }

  return (
    <>
      <NegotiationsList
        key={pagination.page}
        brandSlug={brandSlug}
        candidates={data}
        isUpdating={negotiations.isPlaceholderData}
      />
      <TablePagination
        pagination={pagination}
        itemLabel="confirmed quotes"
        disabled={negotiations.isPlaceholderData}
        onPageChange={onPageChange}
      />
    </>
  );
}
