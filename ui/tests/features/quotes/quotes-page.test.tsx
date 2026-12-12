import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { delay } from "msw";
import { describe, expect, it } from "vitest";

import {
  EXTRACTION_POLL_INTERVAL_MS,
  type Quote,
  QUOTES_PAGE_SIZE,
} from "@/features/quotes/quotes.queries";

import { apiErrorResponse, brandsHandler } from "../../support/catalog.handlers";
import { deferred } from "../../support/deferred";
import { aQuote, aQuoteDetail, aQuotesPage, anXlsxFile } from "../../support/quotes.fixtures";
import {
  quoteHandler,
  quotesHandler,
  retryQuoteHandler,
  uploadQuoteHandler,
} from "../../support/quotes.handlers";
import { renderApp } from "../../support/render-app";
import { server } from "../../support/server";

const ready = aQuote();
const failed = aQuote({
  id: "0b6f1c1e-4d1a-4f4e-9a57-3f0f8f1c2a02",
  fileName: "FW27_outerwear_offer.xlsx",
  supplierName: null,
  quotedOn: null,
  status: "failed",
  extractionError: "The extraction service is unavailable. Please try again later.",
});
const extracting = aQuote({
  id: "0b6f1c1e-4d1a-4f4e-9a57-3f0f8f1c2a03",
  fileName: "quotation_2.xlsx",
  supplierName: null,
  quotedOn: null,
  status: "processing",
});

function quoteRow(fileName: string) {
  const table = within(screen.getByRole("region", { name: "Quotes" })).getByRole("table");
  const row = within(table)
    .getAllByRole("row")
    .find((candidate) => within(candidate).queryByText(fileName));
  if (!row) {
    throw new Error(`No row for ${fileName}`);
  }
  return within(row);
}

function chooseFile(user: ReturnType<typeof userEvent.setup>, file: File) {
  return user.upload(screen.getByLabelText("Quote file"), file);
}

describe("Quotes page", () => {
  it("lists the active brand's quotes with their extraction status", async () => {
    const requests: unknown[] = [];
    server.use(
      brandsHandler(),
      quotesHandler((request) => {
        requests.push(request);
        return aQuotesPage({ quotes: [ready, failed, extracting] });
      }),
    );

    renderApp("/valden/quotes");

    await screen.findByText(ready.fileName);
    expect(requests).toEqual([
      { brandSlug: "valden", page: "1", pageSize: String(QUOTES_PAGE_SIZE) },
    ]);

    const readyRow = quoteRow(ready.fileName);
    expect(readyRow.getByText("Dongguan Everbright Textiles")).toBeInTheDocument();
    expect(readyRow.getByText("Jan 1, 2026")).toBeInTheDocument();
    expect(readyRow.getByText("Ready to review")).toBeInTheDocument();
    expect(readyRow.getByRole("link", { name: `Open ${ready.fileName}` })).toHaveAttribute(
      "href",
      `/valden/quotes/${ready.id}`,
    );

    const failedRow = quoteRow(failed.fileName);
    expect(failedRow.getByText("Extraction failed")).toBeInTheDocument();
    expect(failedRow.getByRole("button", { name: `Retry ${failed.fileName}` })).toBeEnabled();
    expect(failedRow.queryByRole("link")).not.toBeInTheDocument();

    const extractingRow = quoteRow(extracting.fileName);
    expect(extractingRow.getByText("Extracting")).toBeInTheDocument();
    expect(extractingRow.queryByRole("link")).not.toBeInTheDocument();
    expect(extractingRow.queryByRole("button")).not.toBeInTheDocument();
  });

  it.each([
    { quote: extracting, badge: "Extracting", hint: "About a minute. You can leave this page." },
    { quote: failed, badge: "Extraction failed", hint: failed.extractionError ?? "" },
  ])("explains $badge only on hover", async ({ quote, badge, hint }) => {
    server.use(
      brandsHandler(),
      quotesHandler(() => aQuotesPage({ quotes: [quote] })),
    );
    const { user } = renderApp("/valden/quotes");

    const status = await screen.findByText(badge);
    expect(screen.queryByText(hint)).not.toBeInTheDocument();

    await user.hover(status);

    expect(await screen.findByRole("tooltip", { name: hint })).toBeInTheDocument();
  });

  it("says when the supplier was not found in an extracted file", async () => {
    server.use(
      brandsHandler(),
      quotesHandler(() => aQuotesPage({ quotes: [aQuote({ supplierName: null })] })),
    );

    renderApp("/valden/quotes");

    await screen.findByText(ready.fileName);
    expect(quoteRow(ready.fileName).getByText("Not found in file")).toBeInTheDocument();
  });

  it("shows a loading state, then an empty state when the brand has no quotes", async () => {
    server.use(
      brandsHandler(),
      quotesHandler(async () => {
        await delay(50);
        return aQuotesPage({ quotes: [] });
      }),
    );

    renderApp("/valden/quotes");

    expect(await screen.findByText("Loading quotes")).toBeInTheDocument();
    expect(await screen.findByRole("heading", { name: "No quotes yet" })).toBeInTheDocument();
  });

  it("shows the API error and loads the quotes again on retry", async () => {
    let failing = true;
    server.use(
      brandsHandler(),
      quotesHandler(() =>
        failing
          ? apiErrorResponse({ status: 500, code: "internal_error", message: "Database offline" })
          : aQuotesPage({ quotes: [ready] }),
      ),
    );
    const { user } = renderApp("/valden/quotes");

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Couldn’t load quotes");
    expect(alert).toHaveTextContent("Database offline");

    failing = false;
    await user.click(within(alert).getByRole("button", { name: "Try again" }));

    expect(await screen.findByText(ready.fileName)).toBeInTheDocument();
  });

  it(
    "uploads a workbook and shows its extraction finishing without a reload",
    async () => {
      let quotes: Quote[] = [];
      const uploads: { brandSlug: string; fileName: string | undefined }[] = [];
      server.use(
        brandsHandler(),
        quotesHandler(() => aQuotesPage({ quotes })),
        uploadQuoteHandler(({ brandSlug, file }) => {
          uploads.push({ brandSlug, fileName: file instanceof File ? file.name : undefined });
          quotes = [extracting];
          return extracting;
        }),
      );
      const { user } = renderApp("/valden/quotes");
      await screen.findByRole("heading", { name: "No quotes yet" });

      await chooseFile(user, anXlsxFile(extracting.fileName));

      expect(uploads).toEqual([{ brandSlug: "valden", fileName: extracting.fileName }]);
      expect(await screen.findByText("Extracting")).toBeInTheDocument();

      quotes = [{ ...extracting, status: "extracted", supplierName: "Xiamen Harbor Garments" }];

      expect(
        await screen.findByText(
          "Ready to review",
          {},
          { timeout: EXTRACTION_POLL_INTERVAL_MS * 2 },
        ),
      ).toBeInTheDocument();
      expect(screen.getByText("Xiamen Harbor Garments")).toBeInTheDocument();
    },
    EXTRACTION_POLL_INTERVAL_MS * 3,
  );

  it("shows the first upload while the initial list request is still loading", async () => {
    let quotes: Quote[] = [];
    const uploaded = deferred();
    server.use(
      brandsHandler(),
      quotesHandler(async () => {
        const snapshot = quotes;
        await uploaded.promise;
        return aQuotesPage({ quotes: snapshot });
      }),
      uploadQuoteHandler(() => {
        quotes = [extracting];
        setTimeout(uploaded.resolve, 20);
        return extracting;
      }),
    );
    const { user } = renderApp("/valden/quotes");
    await screen.findByText("Loading quotes");

    await chooseFile(user, anXlsxFile(extracting.fileName));

    expect(await screen.findByText(extracting.fileName)).toBeInTheDocument();
    expect(screen.getByText("Extracting")).toBeInTheDocument();
  });

  it("shows why an upload was rejected", async () => {
    server.use(
      brandsHandler(),
      quotesHandler(() => aQuotesPage({ quotes: [ready] })),
      uploadQuoteHandler(() =>
        apiErrorResponse({
          status: 413,
          code: "payload_too_large",
          message: "Upload too large. The workbook limit is 10 MB.",
        }),
      ),
    );
    const { user } = renderApp("/valden/quotes");
    await screen.findByText(ready.fileName);

    await chooseFile(user, anXlsxFile("full-catalog.xlsx"));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Couldn’t upload full-catalog.xlsx. Upload too large. The workbook limit is 10 MB.",
    );
  });

  it("rejects a file that isn't an XLSX workbook without uploading it", async () => {
    let uploads = 0;
    server.use(
      brandsHandler(),
      quotesHandler(() => aQuotesPage({ quotes: [ready] })),
      uploadQuoteHandler(() => {
        uploads += 1;
        return ready;
      }),
    );
    renderApp("/valden/quotes");
    await screen.findByText(ready.fileName);
    const user = userEvent.setup({ applyAccept: false });

    await chooseFile(user, new File(["%PDF"], "offer.pdf", { type: "application/pdf" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "offer.pdf isn’t an XLSX workbook. Choose a .xlsx file.",
    );
    expect(uploads).toBe(0);
  });

  it("keeps the existing quote when the same file is uploaded again", async () => {
    server.use(
      brandsHandler(),
      quotesHandler(() => aQuotesPage({ quotes: [ready] })),
      uploadQuoteHandler(() => ready),
    );
    const { user } = renderApp("/valden/quotes");
    await screen.findByText(ready.fileName);

    await chooseFile(user, anXlsxFile("renamed-copy.xlsx"));

    expect(await screen.findByRole("status")).toHaveTextContent(
      `This file was already uploaded as ${ready.fileName}. The existing quote was kept.`,
    );
  });

  it("retries a failed extraction", async () => {
    let quotes = [failed];
    const retries: unknown[] = [];
    server.use(
      brandsHandler(),
      quotesHandler(() => aQuotesPage({ quotes })),
      retryQuoteHandler((request) => {
        retries.push(request);
        quotes = [{ ...failed, status: "processing", extractionError: null }];
        return quotes[0] ?? failed;
      }),
    );
    const { user } = renderApp("/valden/quotes");
    await screen.findByText(failed.fileName);

    await user.click(screen.getByRole("button", { name: `Retry ${failed.fileName}` }));

    expect(await screen.findByText("Extracting")).toBeInTheDocument();
    expect(retries).toEqual([{ brandSlug: "valden", quotationId: failed.id }]);
    expect(screen.queryByText(failed.extractionError ?? "")).not.toBeInTheDocument();
  });

  it("disables every retry while one is in flight", async () => {
    const other = aQuote({
      ...failed,
      id: "0b6f1c1e-4d1a-4f4e-9a57-3f0f8f1c2a05",
      fileName: "other.xlsx",
    });
    const released = deferred();
    server.use(
      brandsHandler(),
      quotesHandler(() => aQuotesPage({ quotes: [failed, other] })),
      retryQuoteHandler(async () => {
        await released.promise;
        return { ...failed, status: "processing", extractionError: null };
      }),
    );
    const { user } = renderApp("/valden/quotes");
    await screen.findByText(failed.fileName);

    await user.click(screen.getByRole("button", { name: `Retry ${failed.fileName}` }));

    expect(screen.getByRole("button", { name: `Retry ${failed.fileName}` })).toBeDisabled();
    expect(screen.getByRole("button", { name: `Retry ${other.fileName}` })).toBeDisabled();
    released.resolve();
  });

  it("shows why a retry was refused", async () => {
    server.use(
      brandsHandler(),
      quotesHandler(() => aQuotesPage({ quotes: [failed] })),
      retryQuoteHandler(() =>
        apiErrorResponse({
          status: 409,
          code: "conflict",
          message: "Only a failed quotation can be retried.",
        }),
      ),
    );
    const { user } = renderApp("/valden/quotes");
    await screen.findByText(failed.fileName);

    await user.click(screen.getByRole("button", { name: `Retry ${failed.fileName}` }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      `Couldn’t retry ${failed.fileName}. Only a failed quotation can be retried.`,
    );
  });

  it("opens an extracted quote", async () => {
    server.use(
      brandsHandler(),
      quotesHandler(() => aQuotesPage({ quotes: [ready] })),
      quoteHandler(() => aQuoteDetail()),
    );
    const { router, user } = renderApp("/valden/quotes");

    await user.click(await screen.findByRole("link", { name: `Open ${ready.fileName}` }));

    await waitFor(() => expect(router.state.location.pathname).toBe(`/valden/quotes/${ready.id}`));
    expect(await screen.findByRole("complementary", { name: "Quote review" })).toBeInTheDocument();
  });

  it("never shows the previous brand's quotes after switching brands", async () => {
    const solenneQuote = aQuote({
      id: "0b6f1c1e-4d1a-4f4e-9a57-3f0f8f1c2a04",
      fileName: "Solenne_cookware_Q1.xlsx",
      supplierName: "Yongkang Steelcraft Co.",
    });
    server.use(
      brandsHandler(),
      quotesHandler(async ({ brandSlug }) => {
        if (brandSlug === "solenne") {
          await delay(50);
          return aQuotesPage({ quotes: [solenneQuote] });
        }
        return aQuotesPage({ quotes: [ready] });
      }),
    );
    const { router, user } = renderApp("/valden/quotes");
    await screen.findByText(ready.fileName);

    await user.click(screen.getByRole("button", { name: "Switch brand" }));
    await user.click(await screen.findByRole("menuitemradio", { name: "Solenne" }));

    expect(router.state.location.pathname).toBe("/solenne/quotes");
    expect(screen.queryByText(ready.fileName)).not.toBeInTheDocument();
    expect(await screen.findByText("Loading quotes")).toBeInTheDocument();
    expect(await screen.findByText(solenneQuote.fileName)).toBeInTheDocument();
    expect(screen.queryByText(ready.fileName)).not.toBeInTheDocument();
  });
});
