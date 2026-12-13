import { type UseQueryResult, useQuery } from "@tanstack/react-query";
import { getRouteApi, Link, Outlet, useParams } from "@tanstack/react-router";

import { TablePagination } from "@/components/data-table/table-pagination";
import { EmptyState } from "@/components/feedback/empty-state";
import { ErrorState } from "@/components/feedback/error-state";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { getNavSection } from "@/config/navigation";
import { useActiveBrand } from "@/features/brands/use-active-brand";
import { OrdersTable, OrdersTableSkeleton } from "@/features/orders/orders-table";
import {
  type OrdersPage as OrdersPageData,
  ordersQueryOptions,
} from "@/features/orders/orders.queries";
import { describeError } from "@/lib/api/client";
import { cn } from "@/lib/utils";

const route = getRouteApi("/$brandSlug/orders");
const section = getNavSection("orders");

export function OrdersPage() {
  const { brandSlug, brand } = useActiveBrand();
  const params = route.useSearch();
  const navigate = route.useNavigate();
  const orders = useQuery(ordersQueryOptions({ brandSlug, params }));
  const { orderId: openOrderId } = useParams({ strict: false });

  function setPage(page: number) {
    void navigate({ search: (previous) => ({ ...previous, page }) });
  }

  return (
    <div className={cn("flex flex-1 flex-col", openOrderId && "h-svh min-h-0")}>
      <PageHeader
        title={section.label}
        description={
          brand
            ? `Purchase orders for ${brand.name}. Review one, then execute it to commit to the order.`
            : undefined
        }
      />
      <div className="flex min-h-0 flex-1">
        <div
          className={cn(
            "flex min-w-0 flex-1 flex-col gap-4 p-6",
            openOrderId && "hidden overflow-y-auto lg:flex",
          )}
        >
          <section
            aria-label="Purchase orders"
            className="overflow-hidden rounded-lg border bg-card"
          >
            <OrdersResults
              brandSlug={brandSlug}
              brandName={brand?.name}
              orders={orders}
              openOrderId={openOrderId}
              onPageChange={setPage}
            />
          </section>
        </div>
        <Outlet />
      </div>
    </div>
  );
}

interface OrdersResultsProps {
  brandSlug: string;
  brandName: string | undefined;
  orders: UseQueryResult<OrdersPageData>;
  openOrderId: string | undefined;
  onPageChange: (page: number) => void;
}

function OrdersResults({
  brandSlug,
  brandName,
  orders,
  openOrderId,
  onPageChange,
}: OrdersResultsProps) {
  if (orders.isPending) {
    return <OrdersTableSkeleton />;
  }

  if (orders.isError) {
    return (
      <ErrorState
        title="Couldn’t load purchase orders"
        description={describeError(orders.error)}
        onRetry={() => void orders.refetch()}
      />
    );
  }

  const { data, pagination } = orders.data;

  if (pagination.total === 0) {
    return (
      <EmptyState
        icon={section.icon}
        title={brandName ? `No purchase orders for ${brandName} yet` : "No purchase orders yet"}
        description="When your brand agent recommends an offer, its purchase order shows up here, ready for you to review and execute."
      >
        <Button asChild variant="outline" className="mt-2">
          <Link to="/$brandSlug/negotiations" params={{ brandSlug }}>
            Go to Negotiations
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
        description={`The purchase orders only go up to page ${pagination.totalPages}.`}
      >
        <Button variant="outline" className="mt-2" onClick={() => onPageChange(1)}>
          Go to the first page
        </Button>
      </EmptyState>
    );
  }

  return (
    <>
      <OrdersTable
        brandSlug={brandSlug}
        orders={data}
        openOrderId={openOrderId}
        isUpdating={orders.isPlaceholderData}
      />
      <TablePagination
        pagination={pagination}
        itemLabel="purchase orders"
        disabled={orders.isPlaceholderData}
        onPageChange={onPageChange}
      />
    </>
  );
}
