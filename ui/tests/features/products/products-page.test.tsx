import { screen, within } from "@testing-library/react";
import { delay } from "msw";
import { describe, expect, it } from "vitest";

import { PRODUCTS_PAGE_SIZE } from "@/features/products/products.queries";

import { aProduct, aProductsPage } from "../../support/catalog.fixtures";
import {
  apiErrorResponse,
  brandsHandler,
  productsHandler,
  type ProductsRequest,
} from "../../support/catalog.handlers";
import { renderApp } from "../../support/render-app";
import { server } from "../../support/server";

const jacket = aProduct();
const unnamed = aProduct({
  id: "variant-as-dwd-30-24",
  sku: "as-DWD-30-24",
  parentCode: "as",
  name: null,
});
const cap = aProduct({
  id: "variant-oji001-obs",
  sku: "OJI001-OBS",
  parentCode: "OJI001",
  name: "Insulated Peak Cap",
  size: null,
});

function productRows() {
  const table = within(screen.getByRole("region", { name: "Products" })).getByRole("table");
  return within(table).getAllByRole("row").slice(1);
}

describe("Products page", () => {
  it("lists the active brand's products from the first page", async () => {
    const requests: ProductsRequest[] = [];
    server.use(
      brandsHandler(),
      productsHandler((request) => {
        requests.push(request);
        return aProductsPage({ products: [jacket, unnamed] });
      }),
    );

    renderApp("/valden/products");

    expect(await screen.findByText("Relaxed Denim Jacket")).toBeInTheDocument();
    expect(screen.getByText("Unnamed product")).toBeInTheDocument();
    expect(productRows()).toHaveLength(2);
    expect(requests).toEqual([
      {
        param: { brandSlug: "valden" },
        query: { page: "1", pageSize: String(PRODUCTS_PAGE_SIZE) },
      },
    ]);
  });

  it("shows each variant with its color, size, parent code and SKU", async () => {
    server.use(
      brandsHandler(),
      productsHandler(() => aProductsPage({ products: [jacket, cap] })),
    );

    renderApp("/valden/products");

    await screen.findByText("Relaxed Denim Jacket");
    expect(productRows().map((row) => row.textContent)).toEqual([
      "Relaxed Denim JacketObsidian36-26OPP029OPP029-OBS-36-26",
      "Insulated Peak CapObsidian—OJI001OJI001-OBS",
    ]);
  });

  it("shows a loading state until the products arrive", async () => {
    server.use(
      brandsHandler(),
      productsHandler(async () => {
        await delay(50);
        return aProductsPage({ products: [jacket] });
      }),
    );

    renderApp("/valden/products");

    expect(await screen.findByText("Loading products")).toBeInTheDocument();
    expect(await screen.findByText("Relaxed Denim Jacket")).toBeInTheDocument();
    expect(screen.queryByText("Loading products")).not.toBeInTheDocument();
  });

  it("shows the API error and loads the products again on retry", async () => {
    let failing = true;
    server.use(
      brandsHandler(),
      productsHandler(() =>
        failing
          ? apiErrorResponse({
              status: 501,
              code: "not_implemented",
              message: "Listing products is not implemented yet",
            })
          : aProductsPage({ products: [jacket] }),
      ),
    );
    const { user } = renderApp("/valden/products");

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Couldn’t load products");
    expect(alert).toHaveTextContent("Listing products is not implemented yet");

    failing = false;
    await user.click(within(alert).getByRole("button", { name: "Try again" }));

    expect(await screen.findByText("Relaxed Denim Jacket")).toBeInTheDocument();
  });

  it("says when the brand has no products", async () => {
    server.use(
      brandsHandler(),
      productsHandler(() => aProductsPage({ products: [] })),
    );

    renderApp("/valden/products");

    expect(await screen.findByRole("heading", { name: "No products yet" })).toBeInTheDocument();
  });

  it("moves between pages", async () => {
    const total = PRODUCTS_PAGE_SIZE + 1;
    server.use(
      brandsHandler(),
      productsHandler(({ query }) =>
        query.page === "2"
          ? aProductsPage({ products: [unnamed], pagination: { page: 2, total } })
          : aProductsPage({ products: [jacket], pagination: { page: 1, total } }),
      ),
    );
    const { router, user } = renderApp("/valden/products");

    expect(await screen.findByText(`Showing 1–${PRODUCTS_PAGE_SIZE} of ${total} products`));
    expect(screen.getByRole("button", { name: "Previous page" })).toBeDisabled();

    await user.click(screen.getByRole("button", { name: "Next page" }));

    expect(await screen.findByText("Unnamed product")).toBeInTheDocument();
    expect(router.state.location.search).toEqual({ page: 2 });
    expect(screen.getByText("Page 2 of 2")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Next page" })).toBeDisabled();
  });

  it("falls back to the first page when the page in the URL is invalid", async () => {
    const requests: ProductsRequest[] = [];
    server.use(
      brandsHandler(),
      productsHandler((request) => {
        requests.push(request);
        return aProductsPage({ products: [jacket] });
      }),
    );

    renderApp("/valden/products?page=abc");

    expect(await screen.findByText("Relaxed Denim Jacket")).toBeInTheDocument();
    expect(requests.map((request) => request.query.page)).toEqual(["1"]);
  });
});
