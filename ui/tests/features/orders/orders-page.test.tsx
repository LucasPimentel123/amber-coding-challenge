import { act, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { Order } from "@/features/orders/orders.queries";

import { apiErrorResponse, brandsHandler } from "../../support/catalog.handlers";
import { deferred } from "../../support/deferred";
import { workspaceHandler } from "../../support/negotiations.handlers";
import {
  anIssuedOrder,
  anOrder,
  anOrderSummary,
  anOrdersPage,
  workspace,
} from "../../support/orders.fixtures";
import { executeOrderHandler, orderHandler, ordersHandler } from "../../support/orders.handlers";
import { renderApp } from "../../support/render-app";
import { server } from "../../support/server";

const order = anOrder();
const reference = "PO-A1B2C3D4";

async function findDrawer() {
  return within(await screen.findByRole("complementary", { name: "Purchase order review" }));
}

function useOrderApi({ current = order }: { current?: Order } = {}) {
  let saved = current;
  server.use(
    brandsHandler(),
    ordersHandler(() => anOrdersPage([anOrderSummary(saved)])),
    orderHandler(() => saved),
    workspaceHandler(() => workspace),
  );
  return {
    issue: (issued: Order) => {
      saved = issued;
    },
  };
}

describe("Orders page", () => {
  it("lists the brand's purchase orders and reviews one in the side drawer", async () => {
    useOrderApi();
    const { user } = renderApp("/valden/orders");

    const row = within((await screen.findByText(reference)).closest("tr") ?? document.body);
    expect(row.getByText("Supplier 3")).toBeInTheDocument();
    expect(row.getByText("$48,960.00")).toBeInTheDocument();
    expect(row.getByText("Ready to execute")).toBeInTheDocument();
    expect(row.getByText("2,400 units · 2 products")).toBeInTheDocument();

    await user.click(row.getByRole("link", { name: `Review ${reference}` }));
    const review = await findDrawer();

    expect(
      await review.findByRole("heading", { name: "Purchase order for Supplier 3" }),
    ).toBeInTheDocument();
    expect(
      await review.findByText(
        "Supplier 3 is the only one that delivers the full order within 30 days.",
      ),
    ).toBeInTheDocument();
    expect(
      review.getByText(/quotation_1\.xlsx · baseline \$48,000\.00, 60 days, 30\/70/),
    ).toBeInTheDocument();
    expect(review.getByText("Negotiated over 2 rounds with 3 suppliers.")).toBeInTheDocument();
    expect(review.getByRole("link", { name: "the negotiation" })).toHaveAttribute(
      "href",
      `/valden/negotiations/${order.quotationId}`,
    );

    const products = within(review.getByRole("table"));
    expect(products.getByText("Wool Blend Hoodie")).toBeInTheDocument();
    expect(products.getByText("5%")).toBeInTheDocument();
    expect(products.getByText("AK004-OBS-L")).toBeInTheDocument();
    expect(review.getByRole("button", { name: "Execute purchase order" })).toBeEnabled();
  });

  it("opens the order's drawer straight from a link to it", async () => {
    useOrderApi();
    renderApp(`/valden/orders/${order.id}`);
    const review = await findDrawer();

    expect(
      await review.findByRole("heading", { name: "Purchase order for Supplier 3" }),
    ).toBeInTheDocument();
    expect(await screen.findByRole("link", { name: `Review ${reference}` })).toHaveAttribute(
      "aria-current",
      "page",
    );
  });

  it("executes the order once and shows it as issued only after the server confirms", async () => {
    const api = useOrderApi();
    const response = deferred();
    let executions = 0;
    server.use(
      executeOrderHandler(async () => {
        executions += 1;
        await response.promise;
        const issued = anIssuedOrder();
        api.issue(issued);
        return issued;
      }),
    );
    const { user } = renderApp(`/valden/orders/${order.id}`);
    const review = await findDrawer();

    await user.click(await review.findByRole("button", { name: "Execute purchase order" }));

    const pending = review.getByRole("button", { name: "Executing…" });
    expect(pending).toBeDisabled();
    await user.click(pending);
    expect(review.queryByText(/executed on/)).not.toBeInTheDocument();

    await act(async () => response.resolve());

    expect(await review.findByRole("status")).toHaveTextContent(`${reference} executed on`);
    expect(
      review.queryByRole("button", { name: "Execute purchase order" }),
    ).not.toBeInTheDocument();
    expect(executions).toBe(1);
    await waitFor(() =>
      expect(
        screen.getByRole("link", { name: `Review ${reference}` }).closest("tr"),
      ).toHaveTextContent("Executed"),
    );
  });

  it("keeps a pending execution blocked after the drawer is closed and reopened", async () => {
    const api = useOrderApi();
    const response = deferred();
    let executions = 0;
    server.use(
      executeOrderHandler(async () => {
        executions += 1;
        await response.promise;
        const issued = anIssuedOrder();
        api.issue(issued);
        return issued;
      }),
    );
    const { user } = renderApp(`/valden/orders/${order.id}`);
    const firstReview = await findDrawer();
    await user.click(await firstReview.findByRole("button", { name: "Execute purchase order" }));

    await user.click(firstReview.getByRole("link", { name: "Close review" }));
    await waitFor(() =>
      expect(
        screen.queryByRole("complementary", { name: "Purchase order review" }),
      ).not.toBeInTheDocument(),
    );
    await user.click(await screen.findByRole("link", { name: `Review ${reference}` }));
    const review = await findDrawer();

    expect(await review.findByRole("button", { name: "Executing…" })).toBeDisabled();

    await act(async () => response.resolve());

    expect(await review.findByRole("status")).toHaveTextContent(`${reference} executed on`);
    expect(executions).toBe(1);
  });

  it("shows unit prices with the precision the supplier quoted", async () => {
    useOrderApi({
      current: anOrder({
        total: "911.11",
        lines: [
          {
            position: 1,
            productVariantId: "7b2e2d4f-0000-4000-8000-000000000001",
            sku: "AK003-FNV-M",
            description: "Wool Blend Hoodie",
            quantity: 100,
            unitPrice: "10.1234",
            discountPercent: "10",
            total: "911.11",
          },
        ],
      }),
    });
    renderApp(`/valden/orders/${order.id}`);
    const review = await findDrawer();

    const line = within(
      (await review.findByText("Wool Blend Hoodie")).closest("tr") ?? document.body,
    );
    expect(line.getByText("$10.1234")).toBeInTheDocument();
    expect(line.getByText("10%")).toBeInTheDocument();
    expect(line.getByText("$911.11")).toBeInTheDocument();
  });

  it("reads the list again on every visit to show a draft created meanwhile", async () => {
    let orders: Order[] = [];
    server.use(
      brandsHandler(),
      ordersHandler(() => anOrdersPage(orders.map((current) => anOrderSummary(current)))),
      workspaceHandler(() => workspace),
    );
    const { router } = renderApp("/valden/orders");
    await screen.findByRole("heading", { name: "No purchase orders for Valden yet" });

    orders = [order];
    await act(() =>
      router.navigate({
        to: "/$brandSlug/negotiations/$quotationId",
        params: { brandSlug: "valden", quotationId: order.quotationId },
      }),
    );
    await act(() => router.navigate({ to: "/$brandSlug/orders", params: { brandSlug: "valden" } }));

    expect(await screen.findByText(reference)).toBeInTheDocument();
  });

  it("keeps the draft and sends the buyer back to the negotiation when the offer is stale", async () => {
    useOrderApi();
    server.use(
      executeOrderHandler(() =>
        apiErrorResponse({
          status: 409,
          code: "conflict",
          message: "The winning offer is no longer available.",
        }),
      ),
    );
    const { user } = renderApp(`/valden/orders/${order.id}`);
    const review = await findDrawer();

    await user.click(await review.findByRole("button", { name: "Execute purchase order" }));

    const alert = await review.findByRole("alert");
    expect(alert).toHaveTextContent("The winning offer is no longer available.");
    expect(within(alert).getByRole("link", { name: "Back to the negotiation" })).toHaveAttribute(
      "href",
      `/valden/negotiations/${order.quotationId}`,
    );
    expect(review.getByRole("button", { name: "Execute purchase order" })).toBeEnabled();
    expect(review.queryByRole("status")).not.toBeInTheDocument();
  });

  it("shows an issued order without a way to execute it again", async () => {
    useOrderApi({ current: anIssuedOrder() });
    renderApp(`/valden/orders/${order.id}`);
    const review = await findDrawer();

    expect(await review.findByRole("status")).toHaveTextContent(`${reference} executed on`);
    expect(review.queryByRole("button", { name: /Execute/ })).not.toBeInTheDocument();
  });

  it("refuses another brand's order", async () => {
    server.use(
      brandsHandler(),
      ordersHandler(() => anOrdersPage([])),
      orderHandler(() =>
        apiErrorResponse({ status: 404, code: "not_found", message: "Purchase order not found" }),
      ),
    );
    renderApp(`/solenne/orders/${order.id}`);

    expect(
      await screen.findByRole("heading", { name: "This purchase order isn’t available" }),
    ).toBeInTheDocument();
  });

  it("drops the previous brand's orders when switching brands", async () => {
    server.use(
      brandsHandler(),
      ordersHandler(({ brandSlug }) =>
        anOrdersPage(brandSlug === "valden" ? [anOrderSummary(order)] : []),
      ),
    );
    const { router } = renderApp("/valden/orders");
    await screen.findByText(reference);

    await act(() =>
      router.navigate({ to: "/$brandSlug/orders", params: { brandSlug: "solenne" } }),
    );

    expect(
      await screen.findByRole("heading", { name: "No purchase orders for Solenne yet" }),
    ).toBeInTheDocument();
    expect(screen.queryByText(reference)).not.toBeInTheDocument();
  });
});
