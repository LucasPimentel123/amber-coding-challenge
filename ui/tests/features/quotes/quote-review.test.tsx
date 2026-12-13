import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { QuoteDetail } from "@/features/quotes/quotes.queries";

import { aProduct, aProductsPage } from "../../support/catalog.fixtures";
import { apiErrorResponse, brandsHandler, productsHandler } from "../../support/catalog.handlers";
import {
  aQuote,
  aQuoteDetail,
  aQuoteLine,
  aQuoteScenario,
  aQuotesPage,
  aScenarioReview,
} from "../../support/quotes.fixtures";
import { quoteChangeHandler, quoteHandler, quotesHandler } from "../../support/quotes.handlers";
import { deferred } from "../../support/deferred";
import { renderApp } from "../../support/render-app";
import { server } from "../../support/server";

const quote = aQuote();
const other = aQuote({
  id: "0b6f1c1e-4d1a-4f4e-9a57-3f0f8f1c2a09",
  fileName: "quotation_3.xlsx",
});

const typo = "0PP014-FNV-36-28";
const unmatchedLine = aQuoteLine({
  id: "6a1d1c3e-0000-4000-8000-000000000002",
  position: 2,
  quotedSku: typo,
  unitPrice: null,
  quotedTotal: null,
  sourceCells: { quotedSku: [{ sheet: "Sheet1", cell: "A3" }] },
  matchedVariant: null,
});
const blockedScenario = aQuoteScenario({
  id: "5c0f0b2d-0000-4000-8000-000000000002",
  position: 2,
  label: "Qty 5000",
  quotedTotal: null,
  lines: [aQuoteLine({ id: "6a1d1c3e-0000-4000-8000-000000000003" }), unmatchedLine],
  review: aScenarioReview({
    total: null,
    blockers: [
      {
        code: "missing_product",
        message: `Choose the catalog product for ${typo}`,
        lineId: unmatchedLine.id,
      },
      {
        code: "missing_unit_price",
        message: `Add the unit price for ${typo}`,
        lineId: unmatchedLine.id,
      },
    ],
    warnings: [
      {
        code: "possible_skipped_row",
        message: "Row 14 may contain a quoted item that was not extracted.",
        lineId: null,
      },
    ],
  }),
});
const detail = aQuoteDetail({ scenarios: [aQuoteScenario(), blockedScenario] });

function serveQuotes(quoteDetail: QuoteDetail = detail) {
  server.use(
    brandsHandler(),
    quotesHandler(() => aQuotesPage({ quotes: [quote, other] })),
    quoteHandler(({ quotationId }) =>
      quotationId === quote.id
        ? quoteDetail
        : apiErrorResponse({ status: 404, code: "not_found", message: "Quotation not found" }),
    ),
  );
}

function recordChanges(respond: (body: unknown) => QuoteDetail) {
  const changes: { path: string; body: unknown }[] = [];
  server.use(
    ...quoteChangeHandler(({ path, body }) => {
      changes.push({ path, body });
      return respond(body);
    }),
  );
  return changes;
}

async function drawer() {
  return within(await screen.findByRole("complementary", { name: "Quote review" }));
}

describe("Quote review", () => {
  it("opens beside the list with the quote's scenarios and lines", async () => {
    serveQuotes();
    renderApp(`/valden/quotes/${quote.id}?page=1`);

    const review = await drawer();
    expect(
      await review.findByRole("heading", { name: quote.supplierName ?? "" }),
    ).toBeInTheDocument();
    expect(review.getByText("1 of 2")).toBeInTheDocument();
    expect(review.getByRole("radio", { name: /Qty 1000/ })).toBeChecked();
    expect(review.getByText("Wide-leg trouser")).toBeInTheDocument();
    expect(review.getByText("Sheet1 · A2")).toBeInTheDocument();
    expect(review.getByRole("button", { name: "Confirm quote" })).toBeEnabled();
    expect(
      screen.getByRole("link", { name: `Open ${quote.fileName}`, current: "page" }),
    ).toBeInTheDocument();
  });

  it("shows how the other scenario differs from the selected one", async () => {
    const bulk = aQuoteScenario({
      id: "5c0f0b2d-0000-4000-8000-000000000003",
      position: 2,
      label: "Qty 5000",
      lines: [
        aQuoteLine({
          id: "6a1d1c3e-0000-4000-8000-000000000004",
          quantity: "5000",
          unitPrice: "45",
        }),
      ],
      review: aScenarioReview({ total: "225000.00" }),
    });
    serveQuotes(aQuoteDetail({ scenarios: [aQuoteScenario(), bulk] }));
    renderApp(`/valden/quotes/${quote.id}`);

    const review = await drawer();
    const selected = await review.findByRole("radio", {
      name: "Qty 1000 1,000 units per product",
    });
    expect(selected).toBeChecked();
    expect(selected).toHaveAccessibleDescription(/Order total USD 49,000\.00 Total units 1,000/);
    expect(
      review.getByRole("radio", { name: "Qty 5000 5,000 units per product" }),
    ).toHaveAccessibleDescription(/vs Qty 1000 .*225,000\.00 ×4\.6 .*5,000 ×5 .*45\.00 −8\.2%/);
  });

  it("flags another scenario's SKUs without an exact match and blocks its confirmation", async () => {
    serveQuotes();
    const { router, user } = renderApp(`/valden/quotes/${quote.id}`);

    const review = await drawer();
    await user.click(await review.findByRole("radio", { name: /Qty 5000/ }));

    expect(review.getByText(typo)).toBeInTheDocument();
    expect(review.getByText(/No exact match in the Valden catalog/)).toBeInTheDocument();
    expect(review.getByRole("textbox", { name: `Unit price for ${typo}` })).toHaveValue("");
    expect(
      review.getByRole("heading", { name: "Resolve 2 items before confirming the quote" }),
    ).toBeInTheDocument();
    expect(
      review.getByText("Row 14 may contain a quoted item that was not extracted."),
    ).toBeInTheDocument();
    expect(review.getByRole("button", { name: "Confirm quote" })).toBeDisabled();
    expect(router.state.location.search).toEqual({ scenario: 2 });
  });

  it("takes the buyer from a blocker to its line", async () => {
    serveQuotes();
    const { user } = renderApp(`/valden/quotes/${quote.id}?scenario=2`);

    const review = await drawer();
    await user.click(await review.findByRole("button", { name: `Add the unit price for ${typo}` }));

    expect(review.getByText(typo).closest("tr")).toHaveAttribute("data-state", "selected");
  });

  it("keeps the suggestion selectable while searching and alongside the results", async () => {
    const suggestion = aProduct({
      id: "7b2e2d4f-0000-4000-8000-000000000009",
      sku: "OPP014-FNV-36-28",
      name: "Straight jean",
    });
    const scenario = {
      ...blockedScenario,
      lines: [{ ...unmatchedLine, suggestedVariants: [suggestion] }],
    };
    serveQuotes(aQuoteDetail({ scenarios: [aQuoteScenario(), scenario] }));
    const changes = recordChanges(() => detail);
    server.use(productsHandler(() => aProductsPage({ products: [aProduct()] })));
    const { user } = renderApp(`/valden/quotes/${quote.id}?scenario=2`);
    const review = await drawer();
    await user.click(await review.findByRole("button", { name: `Review suggestions for ${typo}` }));
    const picker = within(
      await screen.findByRole("dialog", { name: "Choose the catalog product" }),
    );
    expect(picker.getByText("Suggested match")).toBeInTheDocument();
    expect(picker.getByText(typo)).toBeInTheDocument();
    const search = picker.getByRole("textbox");
    await user.clear(search);
    await user.type(search, "OPP");
    expect(picker.getByText(suggestion.sku)).toBeVisible();
    await user.type(search, "029");
    expect(await picker.findByText(aProduct().sku)).toBeInTheDocument();
    expect(picker.getByText("Suggested match")).toBeVisible();
    expect(picker.getByText(suggestion.sku)).toBeVisible();
    expect(changes).toEqual([]);
    await user.click(picker.getByText(suggestion.sku));
    await waitFor(() =>
      expect(changes).toEqual([
        {
          path: `/api/brands/valden/quotations/${quote.id}/lines/${unmatchedLine.id}`,
          body: { productVariantId: suggestion.id },
        },
      ]),
    );
  });

  it("matches a line to the catalog product the buyer picks", async () => {
    serveQuotes();
    const picked = aProduct({
      id: "7b2e2d4f-0000-4000-8000-000000000009",
      sku: "OPP014-FNV-36-28",
      name: "Straight jean",
    });
    server.use(
      productsHandler(({ query }) =>
        aProductsPage({ products: query.search?.startsWith("OPP014") ? [picked] : [] }),
      ),
    );
    const matched = aQuoteDetail({
      scenarios: [
        aQuoteScenario(),
        {
          ...blockedScenario,
          lines: [blockedScenario.lines[0], { ...unmatchedLine, matchedVariant: picked }],
        },
      ],
    });
    const changes = recordChanges(() => matched);
    const { user } = renderApp(`/valden/quotes/${quote.id}?scenario=2`);

    const review = await drawer();
    await user.click(await review.findByRole("button", { name: `Choose product for ${typo}` }));
    const picker = within(
      await screen.findByRole("dialog", { name: "Choose the catalog product" }),
    );
    expect(await picker.findByText(/No Valden products match/)).toBeInTheDocument();
    await user.clear(picker.getByPlaceholderText("Search by SKU or product name"));
    await user.type(picker.getByPlaceholderText("Search by SKU or product name"), "OPP014");
    await user.click(await picker.findByRole("button", { name: /OPP014-FNV-36-28/ }));

    await waitFor(() =>
      expect(changes).toEqual([
        {
          path: `/api/brands/valden/quotations/${quote.id}/lines/${unmatchedLine.id}`,
          body: { productVariantId: picked.id },
        },
      ]),
    );
    expect(await review.findByText("Matched by you")).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("saves a corrected unit price when the buyer leaves the field", async () => {
    serveQuotes();
    const changes = recordChanges(() => detail);
    const { user } = renderApp(`/valden/quotes/${quote.id}?scenario=2`);

    const review = await drawer();
    await user.type(
      await review.findByRole("textbox", { name: `Unit price for ${typo}` }),
      "12.5{Enter}",
    );

    await waitFor(() =>
      expect(changes).toEqual([
        {
          path: `/api/brands/valden/quotations/${quote.id}/lines/${unmatchedLine.id}`,
          body: { unitPrice: "12.5" },
        },
      ]),
    );
  });

  it("names the supplier when the file doesn't", async () => {
    serveQuotes(aQuoteDetail({ supplierName: null }));
    const changes = recordChanges(() =>
      aQuoteDetail({ supplierName: null, reviewedSupplierName: "Everbright" }),
    );
    const { user } = renderApp(`/valden/quotes/${quote.id}`);

    const review = await drawer();
    await user.click(await review.findByRole("button", { name: "Add supplier name" }));
    await user.type(review.getByLabelText("Supplier name"), "Everbright");
    await user.click(review.getByRole("button", { name: "Save" }));

    expect(await review.findByRole("heading", { name: "Everbright" })).toBeInTheDocument();
    expect(changes).toEqual([
      { path: `/api/brands/valden/quotations/${quote.id}`, body: { supplierName: "Everbright" } },
    ]);
  });

  it("confirms the chosen scenario and locks the review", async () => {
    serveQuotes();
    const scenarioId = detail.scenarios[0].id;
    const changes = recordChanges(() => ({
      ...detail,
      confirmedScenarioId: scenarioId,
      confirmedAt: "2026-12-11T10:00:00.000Z",
    }));
    const { user } = renderApp(`/valden/quotes/${quote.id}`);

    const review = await drawer();
    await user.click(await review.findByRole("button", { name: "Confirm quote" }));

    expect(await review.findByText(/Quote confirmed on/)).toBeInTheDocument();
    expect(changes).toEqual([
      { path: `/api/brands/valden/quotations/${quote.id}/confirm`, body: { scenarioId } },
    ]);
    expect(review.queryByRole("button", { name: "Confirm quote" })).not.toBeInTheDocument();
    expect(review.queryByRole("textbox")).not.toBeInTheDocument();
    expect(review.getByRole("radio", { name: /Qty 5000/ })).toBeDisabled();
  });

  it("keeps a quote unconfirmed while a correction is invalid", async () => {
    serveQuotes();
    const changes = recordChanges(() => detail);
    const { user } = renderApp(`/valden/quotes/${quote.id}`);

    const review = await drawer();
    const price = await review.findByRole("textbox", { name: "Unit price for OPP027-FNV-28-30" });
    await user.clear(price);
    await user.type(price, "12,5");
    await user.click(review.getByRole("button", { name: "Confirm quote" }));

    expect(review.getByRole("alert")).toHaveTextContent("Use a price above zero");
    expect(review.getByText("Save or discard your changes to confirm")).toBeInTheDocument();
    expect(review.getByRole("button", { name: "Confirm quote" })).toBeDisabled();
    expect(changes).toEqual([]);
  });

  it("waits for a correction to save before the quote can be confirmed", async () => {
    serveQuotes();
    const saving = deferred();
    const changes = recordChanges(() => detail);
    server.use(
      ...quoteChangeHandler(async ({ path, body }) => {
        changes.push({ path, body });
        await saving.promise;
        return aQuoteDetail({
          scenarios: [
            aQuoteScenario({ lines: [aQuoteLine({ reviewedUnitPrice: "55" })] }),
            blockedScenario,
          ],
        });
      }),
    );
    const { user } = renderApp(`/valden/quotes/${quote.id}`);

    const review = await drawer();
    const price = await review.findByRole("textbox", { name: "Unit price for OPP027-FNV-28-30" });
    await user.clear(price);
    await user.type(price, "55");
    await user.click(review.getByRole("button", { name: "Confirm quote" }));

    expect(await review.findByText("Saving your changes…")).toBeInTheDocument();
    expect(changes.map(({ path }) => path)).toEqual([
      `/api/brands/valden/quotations/${quote.id}/lines/${aQuoteLine().id}`,
    ]);
    saving.resolve();
    await waitFor(() =>
      expect(review.getByRole("button", { name: "Confirm quote" })).toBeEnabled(),
    );
  });

  it("drops an unsaved supplier name when the buyer moves to another quote", async () => {
    server.use(
      brandsHandler(),
      quotesHandler(() => aQuotesPage({ quotes: [quote, other] })),
      quoteHandler(({ quotationId }) =>
        quotationId === quote.id
          ? detail
          : aQuoteDetail({ id: other.id, fileName: other.fileName, supplierName: "Ningbo Knits" }),
      ),
    );
    const { user } = renderApp(`/valden/quotes/${quote.id}`);

    let review = await drawer();
    await review.findByRole("heading", { name: quote.supplierName ?? "" });
    await user.click(review.getByRole("link", { name: "Next quote" }));
    review = await drawer();
    await user.click(await review.findByRole("button", { name: "Edit supplier name" }));
    await user.clear(review.getByLabelText("Supplier name"));
    await user.type(review.getByLabelText("Supplier name"), "Draft for B");
    await user.click(review.getByRole("link", { name: "Previous quote" }));

    expect(
      await review.findByRole("heading", { name: quote.supplierName ?? "" }),
    ).toBeInTheDocument();
    expect(review.queryByLabelText("Supplier name")).not.toBeInTheDocument();
  });

  it("closes back to the same list page", async () => {
    serveQuotes();
    const { router, user } = renderApp(`/valden/quotes/${quote.id}?page=3&scenario=2`);

    await user.click((await drawer()).getByRole("link", { name: "Close review" }));

    await waitFor(() => {
      expect(screen.queryByRole("complementary", { name: "Quote review" })).not.toBeInTheDocument();
    });
    expect(router.state.location.pathname).toBe("/valden/quotes");
    expect(router.state.location.search).toEqual({ page: 3 });
  });

  it("doesn't reveal a quote the brand can't access", async () => {
    serveQuotes();
    renderApp(`/valden/quotes/${other.id}`);

    expect(
      await (await drawer()).findByRole("heading", { name: "This quote isn’t available" }),
    ).toBeInTheDocument();
  });
});
