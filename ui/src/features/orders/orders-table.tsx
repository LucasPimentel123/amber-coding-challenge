import { Link } from "@tanstack/react-router";

import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatMoney, formatUnits } from "@/features/negotiations/format";
import { formatOrderDate, formatOrderDateTime, orderReference } from "@/features/orders/format";
import { OrderStatusBadge } from "@/features/orders/order-status";
import type { OrderSummary } from "@/features/orders/orders.queries";
import { plural } from "@/features/quotes/review/format";
import { cn } from "@/lib/utils";

const SKELETON_ROWS = 6;

const COLUMNS = [
  { id: "order", label: "Purchase order", className: "" },
  { id: "quote", label: "Source quote", className: "" },
  { id: "quantity", label: "Quantity", className: "" },
  { id: "total", label: "Total", className: "text-right" },
  { id: "status", label: "Status", className: "" },
] as const;

function OrdersTableHeader() {
  return (
    <TableHeader>
      <TableRow className="hover:bg-transparent">
        {COLUMNS.map((column) => (
          <TableHead
            key={column.id}
            className={cn("h-9 px-4 text-xs font-medium text-muted-foreground", column.className)}
          >
            {column.label}
          </TableHead>
        ))}
        <TableHead className="h-9 px-4">
          <span className="sr-only">Actions</span>
        </TableHead>
      </TableRow>
    </TableHeader>
  );
}

function keepListPage({ page }: { page?: number }) {
  return { page };
}

function statusDetail(order: OrderSummary) {
  return order.issuedAt ? formatOrderDateTime(order.issuedAt) : "Waiting for your review";
}

function quantityLabel(order: OrderSummary) {
  return `${formatUnits(order.units)} units · ${plural(order.lineCount, "product")}`;
}

interface OrdersTableProps {
  brandSlug: string;
  orders: OrderSummary[];
  openOrderId?: string;
  isUpdating: boolean;
}

export function OrdersTable({ brandSlug, orders, openOrderId, isUpdating }: OrdersTableProps) {
  if (openOrderId) {
    return (
      <CompactOrdersTable
        brandSlug={brandSlug}
        orders={orders}
        openOrderId={openOrderId}
        isUpdating={isUpdating}
      />
    );
  }
  return (
    <Table aria-busy={isUpdating} className={cn("transition-opacity", isUpdating && "opacity-60")}>
      <OrdersTableHeader />
      <TableBody>
        {orders.map((order) => {
          const reference = orderReference(order.id);
          return (
            <TableRow key={order.id} className="align-top">
              <TableCell className="px-4 py-3">
                <span className="flex flex-col gap-0.5">
                  <span className="font-mono text-[13px] font-medium">{reference}</span>
                  <span className="text-xs text-muted-foreground">{order.supplierName}</span>
                </span>
              </TableCell>
              <TableCell className="max-w-64 px-4 py-3">
                <span className="flex flex-col gap-0.5">
                  <span className="truncate">{order.quotation.fileName ?? "—"}</span>
                  <span className="text-xs text-muted-foreground">
                    Created {formatOrderDate(order.createdAt)}
                  </span>
                </span>
              </TableCell>
              <TableCell className="px-4 py-3 text-zinc-600">{quantityLabel(order)}</TableCell>
              <TableCell className="px-4 py-3 text-right tabular-nums">
                {formatMoney({ amount: order.total, currency: order.currency })}
              </TableCell>
              <TableCell className="px-4 py-3">
                <span className="flex flex-col items-start gap-1">
                  <OrderStatusBadge status={order.status} />
                  <span className="text-xs text-zinc-600">{statusDetail(order)}</span>
                </span>
              </TableCell>
              <TableCell className="px-4 py-2 text-right">
                <Button asChild variant="outline" size="sm">
                  <Link
                    to="/$brandSlug/orders/$orderId"
                    params={{ brandSlug, orderId: order.id }}
                    search={keepListPage}
                    aria-label={`Review ${reference}`}
                  >
                    Review
                  </Link>
                </Button>
              </TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}

interface CompactOrdersTableProps {
  brandSlug: string;
  orders: OrderSummary[];
  openOrderId: string;
  isUpdating: boolean;
}

function CompactOrdersTable({
  brandSlug,
  orders,
  openOrderId,
  isUpdating,
}: CompactOrdersTableProps) {
  return (
    <Table aria-busy={isUpdating} className={cn("transition-opacity", isUpdating && "opacity-60")}>
      <TableHeader>
        <TableRow className="hover:bg-transparent">
          <TableHead className="h-9 px-4 text-xs font-medium text-muted-foreground">
            Purchase order
          </TableHead>
          <TableHead className="h-9 px-4 text-xs font-medium text-muted-foreground">
            Status
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {orders.map((order) => {
          const isOpen = order.id === openOrderId;
          const reference = orderReference(order.id);
          return (
            <TableRow
              key={order.id}
              data-state={isOpen ? "selected" : undefined}
              className="data-[state=selected]:bg-blue-50 data-[state=selected]:shadow-[inset_2px_0_0_var(--link)]"
            >
              <TableCell className="max-w-0 p-0">
                <Link
                  to="/$brandSlug/orders/$orderId"
                  params={{ brandSlug, orderId: order.id }}
                  search={keepListPage}
                  aria-current={isOpen ? "page" : undefined}
                  aria-label={`Review ${reference}`}
                  className="flex flex-col gap-0.5 px-4 py-2.5 outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
                >
                  <span className="truncate font-mono text-[13px] font-medium">{reference}</span>
                  <span className="truncate text-xs text-muted-foreground tabular-nums">
                    {order.supplierName} ·{" "}
                    {formatMoney({ amount: order.total, currency: order.currency })}
                  </span>
                </Link>
              </TableCell>
              <TableCell className="w-0 px-4 py-2.5">
                <OrderStatusBadge status={order.status} />
              </TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}

export function OrdersTableSkeleton() {
  return (
    <Table aria-busy>
      <caption className="sr-only">Loading purchase orders</caption>
      <OrdersTableHeader />
      <TableBody>
        {Array.from({ length: SKELETON_ROWS }, (_, row) => (
          <TableRow key={row} className="hover:bg-transparent">
            <TableCell className="px-4 py-3">
              <Skeleton className="h-4 w-28" />
            </TableCell>
            <TableCell className="px-4">
              <Skeleton className="h-4 w-36" />
            </TableCell>
            <TableCell className="px-4">
              <Skeleton className="h-4 w-32" />
            </TableCell>
            <TableCell className="px-4">
              <Skeleton className="ml-auto h-4 w-20" />
            </TableCell>
            <TableCell className="px-4">
              <Skeleton className="h-5 w-28 rounded-full" />
            </TableCell>
            <TableCell className="px-4" />
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
