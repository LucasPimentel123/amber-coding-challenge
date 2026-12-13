import { type UseQueryResult, useQuery } from "@tanstack/react-query";
import { getRouteApi, Link } from "@tanstack/react-router";
import { ChevronDown, ChevronUp, FileCheck, SearchX, X } from "lucide-react";
import type { ReactNode } from "react";

import { EmptyState } from "@/components/feedback/empty-state";
import { ErrorState } from "@/components/feedback/error-state";
import { CopyLinkButton } from "@/components/layout/copy-link-button";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { orderReference } from "@/features/orders/format";
import {
  type Order,
  orderQueryOptions,
  ordersQueryOptions,
} from "@/features/orders/orders.queries";
import { OrderReview } from "@/features/orders/review/order-review";
import { ApiError, describeError } from "@/lib/api/client";

const route = getRouteApi("/$brandSlug/orders/$orderId");
const listRoute = getRouteApi("/$brandSlug/orders");

export function OrderReviewDrawer() {
  const { brandSlug, orderId } = route.useParams();
  const order = useQuery(orderQueryOptions({ brandSlug, orderId }));

  return (
    <aside
      aria-label="Purchase order review"
      className="flex min-h-0 w-full flex-col border-l bg-background lg:w-[760px] lg:max-w-[62%] lg:shrink-0 lg:shadow-[-12px_0_32px_rgba(17,17,19,0.04)]"
    >
      <DrawerHeader />
      <DrawerBody order={order} />
    </aside>
  );
}

function DrawerHeader() {
  const { brandSlug, orderId } = route.useParams();
  const listSearch = listRoute.useSearch();
  const list = useQuery(ordersQueryOptions({ brandSlug, params: listSearch }));
  const orders = list.data?.data ?? [];
  const index = orders.findIndex((order) => order.id === orderId);
  const previous = index > 0 ? orders[index - 1] : undefined;
  const next = index >= 0 ? orders[index + 1] : undefined;

  return (
    <div className="flex items-center gap-1.5 border-b px-4 py-2.5">
      <span className="flex min-w-0 items-center gap-2 rounded-md border bg-muted/50 px-2 py-1">
        <FileCheck aria-hidden className="size-3.5 shrink-0 text-zinc-600" />
        <span className="truncate font-mono text-[13px] font-medium">
          {orderReference(orderId)}
        </span>
      </span>
      <span className="flex-1" />
      <CopyLinkButton />
      {index >= 0 ? (
        <span className="px-1 text-xs whitespace-nowrap text-muted-foreground tabular-nums">
          {index + 1} of {orders.length}
        </span>
      ) : null}
      <SiblingLink brandSlug={brandSlug} orderId={previous?.id} label="Previous order">
        <ChevronUp />
      </SiblingLink>
      <SiblingLink brandSlug={brandSlug} orderId={next?.id} label="Next order">
        <ChevronDown />
      </SiblingLink>
      <Button asChild variant="ghost" size="icon-sm">
        <Link
          to="/$brandSlug/orders"
          params={{ brandSlug }}
          search={{ page: listSearch.page }}
          aria-label="Close review"
        >
          <X />
        </Link>
      </Button>
    </div>
  );
}

interface SiblingLinkProps {
  brandSlug: string;
  orderId: string | undefined;
  label: string;
  children: ReactNode;
}

function SiblingLink({ brandSlug, orderId, label, children }: SiblingLinkProps) {
  if (!orderId) {
    return (
      <Button variant="ghost" size="icon-sm" disabled aria-label={label}>
        {children}
      </Button>
    );
  }
  return (
    <Button asChild variant="ghost" size="icon-sm">
      <Link
        to="/$brandSlug/orders/$orderId"
        params={{ brandSlug, orderId }}
        search={({ page }) => ({ page })}
        aria-label={label}
      >
        {children}
      </Link>
    </Button>
  );
}

function DrawerBody({ order }: { order: UseQueryResult<Order> }) {
  const { brandSlug } = route.useParams();
  const listSearch = listRoute.useSearch();

  if (order.isPending) {
    return <ReviewSkeleton />;
  }
  if (order.isError) {
    if (order.error instanceof ApiError && order.error.status === 404) {
      return (
        <EmptyState
          icon={SearchX}
          title="This purchase order isn’t available"
          description="It may have been removed, or it belongs to another brand."
        >
          <Button asChild variant="outline" className="mt-2">
            <Link to="/$brandSlug/orders" params={{ brandSlug }} search={{ page: listSearch.page }}>
              Back to orders
            </Link>
          </Button>
        </EmptyState>
      );
    }
    return (
      <ErrorState
        title="Couldn’t load this purchase order"
        description={describeError(order.error)}
        onRetry={() => void order.refetch()}
      />
    );
  }
  return <OrderReview key={order.data.id} order={order.data} />;
}

function ReviewSkeleton() {
  return (
    <div aria-busy className="flex flex-col gap-6 p-6">
      <span className="sr-only">Loading purchase order</span>
      <div className="flex flex-col gap-2">
        <Skeleton className="h-6 w-72" />
        <Skeleton className="h-4 w-96 max-w-full" />
      </div>
      <Skeleton className="h-48" />
      <div className="grid grid-cols-4 gap-3">
        {Array.from({ length: 4 }, (_, tile) => (
          <Skeleton key={tile} className="h-12" />
        ))}
      </div>
      <div className="flex flex-col gap-2">
        {Array.from({ length: 4 }, (_, row) => (
          <Skeleton key={row} className="h-10" />
        ))}
      </div>
    </div>
  );
}
