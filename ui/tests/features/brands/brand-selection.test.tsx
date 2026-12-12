import { screen, waitFor, within } from "@testing-library/react";
import { delay } from "msw";
import { describe, expect, it } from "vitest";

import { rememberBrand } from "@/features/brands/last-brand";

import { aProduct, aProductsPage } from "../../support/catalog.fixtures";
import { brandsHandler, productsHandler } from "../../support/catalog.handlers";
import { aQuotesPage } from "../../support/quotes.fixtures";
import { quotesHandler } from "../../support/quotes.handlers";
import { renderApp } from "../../support/render-app";
import { server } from "../../support/server";

const valdenJacket = aProduct({ id: "valden-1", name: "Valden Denim Jacket" });
const solenneDress = aProduct({
  id: "solenne-1",
  sku: "SOL001-SND-8",
  parentCode: "SOL001",
  name: "Solenne Linen Dress",
});

function catalogHandlers() {
  return [
    brandsHandler(),
    productsHandler(async ({ param }) => {
      await delay(20);
      return aProductsPage({
        products: param.brandSlug === "valden" ? [valdenJacket] : [solenneDress],
      });
    }),
  ];
}

describe("Active brand", () => {
  it("opens the first brand when none was used before", async () => {
    server.use(...catalogHandlers());

    const { router } = renderApp("/");

    await waitFor(() => expect(router.state.location.pathname).toBe("/valden/products"));
    expect(await screen.findByText("Valden Denim Jacket")).toBeInTheDocument();
  });

  it("opens the brand used last", async () => {
    rememberBrand("solenne");
    server.use(...catalogHandlers());

    const { router } = renderApp("/");

    await waitFor(() => expect(router.state.location.pathname).toBe("/solenne/products"));
  });

  it("switches to another brand and shows only that brand's products", async () => {
    server.use(...catalogHandlers());
    const { router, user } = renderApp("/valden/products?page=2");
    await screen.findByText("Valden Denim Jacket");

    const switcher = screen.getByRole("button", { name: "Switch brand" });
    expect(switcher).toHaveTextContent("Valden");
    await user.click(switcher);
    await user.click(await screen.findByRole("menuitemradio", { name: "Solenne" }));

    expect(router.state.location.pathname).toBe("/solenne/products");
    expect(router.state.location.search).toEqual({});
    expect(screen.queryByText("Valden Denim Jacket")).not.toBeInTheDocument();
    expect(await screen.findByText("Solenne Linen Dress")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Switch brand" })).toHaveTextContent("Solenne");
  });

  it("stays on the same section when switching brands", async () => {
    server.use(
      ...catalogHandlers(),
      quotesHandler(() => aQuotesPage({ quotes: [] })),
    );
    const { router, user } = renderApp("/valden/quotes");

    await user.click(await screen.findByRole("button", { name: "Switch brand" }));
    await user.click(await screen.findByRole("menuitemradio", { name: "Solenne" }));

    expect(router.state.location.pathname).toBe("/solenne/quotes");
  });

  it("keeps the brand's links in the navigation", async () => {
    server.use(...catalogHandlers());

    renderApp("/solenne/products");

    const navigation = await screen.findByRole("list", { name: "Main" });
    expect(within(navigation).getByRole("link", { name: /Quotes/ })).toHaveAttribute(
      "href",
      "/solenne/quotes",
    );
  });

  it("remembers the brand after it opens", async () => {
    server.use(...catalogHandlers());

    renderApp("/solenne/products");
    await screen.findByText("Solenne Linen Dress");

    expect(localStorage.getItem("amber.lastBrand")).toBe("solenne");
  });

  it("shows a not found page for a brand that doesn't exist", async () => {
    server.use(...catalogHandlers());

    renderApp("/unknown-brand/products");

    expect(await screen.findByRole("heading", { name: "Page not found" })).toBeInTheDocument();
  });
});
