import { getRouteApi, Link } from "@tanstack/react-router";
import { Check, CircleAlert, LoaderCircle } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatMoney, formatUnits } from "@/features/negotiations/format";
import {
  formatOrderDate,
  formatOrderDateTime,
  formatUnitPrice,
  orderReference,
} from "@/features/orders/format";
import { OrderStatusBadge } from "@/features/orders/order-status";
import { type Order, useExecuteOrder, useIsExecutingOrder } from "@/features/orders/orders.queries";
import { OrderTimeline } from "@/features/orders/review/order-timeline";
import { formatPercent, plural } from "@/features/quotes/review/format";
import { ApiError, describeError } from "@/lib/api/client";

const route = getRouteApi("/$brandSlug/orders/$orderId");

function totalUnits(order: Order) {
  return order.lines.reduce((sum, line) => sum + line.quantity, 0);
}

export function OrderReview({ order }: { order: Order }) {
  const { brandSlug } = route.useParams();

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="flex flex-col gap-5 px-6 pt-5 pb-7">
          <div className="flex flex-col gap-1.5">
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="text-[22px] font-semibold tracking-tight">
                Purchase order for {order.supplierName}
              </h2>
              <OrderStatusBadge status={order.status} />
            </div>
            <p className="text-[13px] leading-normal text-zinc-600">
              Created {formatOrderDate(order.createdAt)} from the offer your brand agent recommended
              in{" "}
              <Link
                to="/$brandSlug/negotiations/$quotationId"
                params={{ brandSlug, quotationId: order.quotationId }}
                className="text-link hover:underline"
              >
                the negotiation
              </Link>
              .
            </p>
          </div>
          <OrderTimeline order={order} />
          <OrderTerms order={order} />
          <section aria-labelledby="order-products" className="flex flex-col gap-2.5">
            <h3 id="order-products" className="text-[13px] font-semibold">
              Products
            </h3>
            <ProductsTable order={order} />
          </section>
        </div>
      </div>
      <ExecuteFooter order={order} />
    </div>
  );
}

function OrderTerms({ order }: { order: Order }) {
  const terms = [
    { label: "Total", value: formatMoney({ amount: order.total, currency: order.currency }) },
    { label: "Lead time", value: order.leadTime },
    { label: "Payment terms", value: order.paymentTerms },
    { label: "Quantity", value: `${formatUnits(totalUnits(order))} units` },
  ];
  return (
    <dl className="grid grid-cols-2 gap-3 text-[13px] sm:grid-cols-4">
      {terms.map((term) => (
        <div key={term.label} className="flex min-w-0 flex-col gap-0.5">
          <dt className="text-xs text-muted-foreground">{term.label}</dt>
          <dd className="font-semibold tabular-nums">{term.value}</dd>
        </div>
      ))}
    </dl>
  );
}

function ProductsTable({ order }: { order: Order }) {
  const money = (amount: string) => formatMoney({ amount, currency: order.currency });
  const headClass = "h-9 px-3 text-xs font-medium text-muted-foreground";

  return (
    <div className="overflow-hidden rounded-lg border">
      <Table className="text-[13px]">
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead className={headClass}>Product</TableHead>
            <TableHead className={`${headClass} text-right`}>Qty</TableHead>
            <TableHead className={`${headClass} text-right`}>Unit price</TableHead>
            <TableHead className={`${headClass} text-right`}>Discount</TableHead>
            <TableHead className={`${headClass} text-right`}>Line total</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {order.lines.map((line) => (
            <TableRow key={line.position} className="align-top hover:bg-transparent">
              <TableCell className="px-3 py-2.5 whitespace-normal">
                <span className="flex flex-col gap-0.5">
                  {line.description ? (
                    <span className="font-medium">{line.description}</span>
                  ) : null}
                  <span className="font-mono text-xs text-muted-foreground">{line.sku}</span>
                </span>
              </TableCell>
              <TableCell className="px-3 py-2.5 text-right tabular-nums">
                {formatUnits(line.quantity)}
              </TableCell>
              <TableCell className="px-3 py-2.5 text-right tabular-nums">
                {formatUnitPrice({ amount: line.unitPrice, currency: order.currency })}
              </TableCell>
              <TableCell className="px-3 py-2.5 text-right text-zinc-600 tabular-nums">
                {line.discountPercent ? formatPercent(line.discountPercent) : "—"}
              </TableCell>
              <TableCell className="px-3 py-2.5 text-right font-medium tabular-nums">
                {money(line.total)}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
        <TableFooter>
          <TableRow className="hover:bg-transparent">
            <TableCell className="px-3 py-2.5 font-semibold">
              Total · {plural(order.lines.length, "product")}
            </TableCell>
            <TableCell className="px-3 py-2.5 text-right text-zinc-600 tabular-nums">
              {formatUnits(totalUnits(order))}
            </TableCell>
            <TableCell className="px-3 py-2.5" />
            <TableCell className="px-3 py-2.5" />
            <TableCell className="px-3 py-2.5 text-right font-semibold tabular-nums">
              {money(order.total)}
            </TableCell>
          </TableRow>
        </TableFooter>
      </Table>
    </div>
  );
}

function ExecuteFooter({ order }: { order: Order }) {
  const { brandSlug } = route.useParams();
  const input = { brandSlug, orderId: order.id };
  const execute = useExecuteOrder(input);
  const isExecuting = useIsExecutingOrder(input);

  return (
    <div className="flex flex-wrap items-center gap-3 border-t bg-background px-6 py-3">
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="text-xs text-muted-foreground">Total</span>
        <span className="font-semibold tabular-nums">
          {formatMoney({ amount: order.total, currency: order.currency })}
        </span>
        {execute.isError ? (
          <ExecuteError
            error={execute.error}
            brandSlug={brandSlug}
            quotationId={order.quotationId}
          />
        ) : null}
      </div>
      {order.issuedAt ? (
        <p role="status" className="flex items-center gap-2 text-[13px] font-medium text-success">
          <span className="flex size-5 items-center justify-center rounded-full bg-success-muted">
            <Check aria-hidden className="size-3" />
          </span>
          {orderReference(order.id)} executed on {formatOrderDateTime(order.issuedAt)}
        </p>
      ) : (
        <Button disabled={isExecuting} onClick={() => execute.mutate()}>
          {isExecuting ? <LoaderCircle className="animate-spin" /> : null}
          {isExecuting ? "Executing…" : "Execute purchase order"}
        </Button>
      )}
    </div>
  );
}

interface ExecuteErrorProps {
  error: Error;
  brandSlug: string;
  quotationId: string;
}

function ExecuteError({ error, brandSlug, quotationId }: ExecuteErrorProps) {
  const isStaleOffer = error instanceof ApiError && error.status === 409;
  return (
    <p role="alert" className="mt-1 flex items-start gap-1.5 text-xs text-destructive">
      <CircleAlert aria-hidden className="mt-px size-3.5 shrink-0" />
      <span>
        Couldn’t execute the purchase order. {describeError(error)}
        {isStaleOffer ? (
          <>
            {" "}
            <Link
              to="/$brandSlug/negotiations/$quotationId"
              params={{ brandSlug, quotationId }}
              className="font-medium underline"
            >
              Back to the negotiation
            </Link>
          </>
        ) : null}
      </span>
    </p>
  );
}
