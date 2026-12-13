import { screen, waitFor, within } from "@testing-library/react";
import { delay } from "msw";
import { describe, expect, it } from "vitest";

import {
  NEGOTIATION_POLL_INTERVAL_MS,
  type Workspace,
} from "@/features/negotiations/negotiations.queries";

import { apiErrorResponse, brandsHandler } from "../../support/catalog.handlers";
import {
  aCompletedNegotiation,
  aFailedNegotiation,
  aNegotiation,
  aTurn,
  aWorkspace,
  stopReason,
} from "../../support/negotiations.fixtures";
import {
  retryNegotiationHandler,
  startNegotiationHandler,
  workspaceHandler,
} from "../../support/negotiations.handlers";
import { renderApp } from "../../support/render-app";
import { server } from "../../support/server";

const quotationId = aWorkspace().quotation.id;
const path = `/valden/negotiations/${quotationId}`;
const nextPoll = { timeout: NEGOTIATION_POLL_INTERVAL_MS * 2 };
const orderId = "a1b2c3d4-0000-4000-8000-000000000001";

function column(supplier: string) {
  return within(screen.getByRole("article", { name: supplier }));
}

describe("Negotiation workspace", () => {
  it(
    "starts with the buyer's instructions and follows the negotiation until the recommendation",
    async () => {
      let workspace: Workspace = aWorkspace();
      const requests: unknown[] = [];
      let reads = 0;
      const started = aNegotiation({ turns: [aTurn({ supplier: 2, round: 1 })] });
      server.use(
        brandsHandler(),
        workspaceHandler((request) => {
          requests.push(request);
          reads += 1;
          return workspace;
        }),
        startNegotiationHandler(({ body }) => {
          requests.push(body);
          workspace = aWorkspace({ negotiation: started });
          return { id: started.id, status: "ready" };
        }),
      );
      const { user } = renderApp(path);

      expect(await screen.findByRole("heading", { name: "quotation_1.xlsx" })).toBeInTheDocument();
      expect(column("Supplier 1").getByText("Baseline quote")).toBeInTheDocument();
      expect(column("Supplier 2").getByText("Not contacted")).toBeInTheDocument();

      await user.type(
        screen.getByLabelText(/Instructions for the brand agent/),
        "Delivery within 30 days is a must.",
      );
      await user.click(screen.getByRole("button", { name: "Start negotiation" }));

      const second = column("Supplier 2");
      expect(await second.findByText("Request to supplier 2 in round 1")).toBeInTheDocument();
      expect(second.getByText("Strategy for supplier 2 in round 1")).toBeInTheDocument();
      expect(second.getByText("Supplier 2 is replying")).toBeInTheDocument();
      expect(requests).toEqual([
        { brandSlug: "valden", quotationId },
        {
          scenarioId: workspace.scenarioId,
          buyerInstructions: "Delivery within 30 days is a must.",
        },
        { brandSlug: "valden", quotationId },
      ]);

      workspace = aWorkspace({
        negotiation: aCompletedNegotiation(),
        purchaseOrder: { id: orderId, status: "draft" },
      });

      const banner = within(
        await screen.findByRole("region", { name: "Recommendation" }, nextPoll),
      );
      expect(
        banner.getByRole("heading", { name: "Supplier 3 is the best eligible offer" }),
      ).toBeInTheDocument();
      expect(banner.getByText(stopReason)).toBeInTheDocument();
      expect(banner.getByRole("link", { name: "Review purchase order" })).toHaveAttribute(
        "href",
        `/valden/orders/${orderId}`,
      );
      expect(second.getByText("Reply from supplier 2 in round 2")).toBeInTheDocument();
      expect(second.getByText("Partial order")).toBeInTheDocument();
      expect(second.getByText("Can’t supply the full order")).toBeInTheDocument();
      expect(column("Supplier 3").getAllByText("Recommended")).toHaveLength(2);

      const readsWhenCompleted = reads;
      await delay(NEGOTIATION_POLL_INTERVAL_MS * 1.5);
      expect(reads).toBe(readsWhenCompleted);
    },
    NEGOTIATION_POLL_INTERVAL_MS * 6,
  );

  it(
    "keeps reading when the read that follows an accepted start fails",
    async () => {
      let workspace = aWorkspace();
      let failNextRead = false;
      const started = aNegotiation({ turns: [aTurn({ supplier: 2, round: 1 })] });
      server.use(
        brandsHandler(),
        workspaceHandler(() => {
          if (!failNextRead) return workspace;
          failNextRead = false;
          return apiErrorResponse({ status: 500, code: "internal_error", message: "Unexpected" });
        }),
        startNegotiationHandler(() => {
          workspace = aWorkspace({ negotiation: started });
          failNextRead = true;
          return { id: started.id, status: "ready" };
        }),
      );
      const { user } = renderApp(path);

      await user.click(await screen.findByRole("button", { name: "Start negotiation" }));

      expect(
        await column("Supplier 2").findByText("Request to supplier 2 in round 1", {}, nextPoll),
      ).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Start negotiation" })).not.toBeInTheDocument();
    },
    NEGOTIATION_POLL_INTERVAL_MS * 4,
  );

  it("explains a failed run and continues it on retry", async () => {
    const failed = aFailedNegotiation();
    let workspace = aWorkspace({ negotiation: failed });
    const retried: string[] = [];
    server.use(
      brandsHandler(),
      workspaceHandler(() => workspace),
      retryNegotiationHandler(({ negotiationId }) => {
        retried.push(negotiationId);
        workspace = aWorkspace({ negotiation: { ...failed, status: "ready", failure: null } });
        return { id: negotiationId, status: "ready" };
      }),
    );
    const { user } = renderApp(path);

    const alert = within(await screen.findByRole("alert", { name: "Negotiation stopped" }));
    expect(alert.getByText("The negotiation stopped in round 2")).toBeInTheDocument();
    expect(
      alert.getByText(/Supplier 3 did not reply. The AI service was unavailable./),
    ).toBeInTheDocument();
    expect(column("Supplier 3").getByText("No reply")).toBeInTheDocument();
    expect(column("Supplier 2").getByText("Reply from supplier 2 in round 1")).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Recommendation" })).not.toBeInTheDocument();

    await user.click(alert.getByRole("button", { name: "Retry negotiation" }));

    await waitFor(() => expect(screen.queryByRole("alert")).not.toBeInTheDocument());
    expect(retried).toEqual([failed.id]);
    expect(column("Supplier 3").getByText("Supplier 3 is replying")).toBeInTheDocument();
  });

  it("explains why no offer is eligible and offers no purchase order", async () => {
    server.use(
      brandsHandler(),
      workspaceHandler(() =>
        aWorkspace({ negotiation: aCompletedNegotiation({ hasWinner: false }) }),
      ),
    );
    renderApp(path);

    const banner = within(await screen.findByRole("region", { name: "Recommendation" }));
    expect(
      banner.getByRole("heading", { name: "No offer meets everything you marked as mandatory" }),
    ).toBeInTheDocument();
    expect(
      banner.getByText("Every offer breaks at least one of your requirements."),
    ).toBeInTheDocument();
    expect(banner.getByText("Supplier 3 · Above your budget")).toBeInTheDocument();
    expect(banner.getByText("Why supplier 3 was not selected.")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Review purchase order" })).not.toBeInTheDocument();
    expect(column("Supplier 3").getByText("Not eligible")).toBeInTheDocument();
  });

  it("does not blame mandatory requirements the buyer never set", async () => {
    const negotiation = aCompletedNegotiation({ hasWinner: false });
    const recommendation = negotiation.recommendation && {
      ...negotiation.recommendation,
      mandatoryConstraints: {
        maxLeadTimeDays: null,
        maxTotalPrice: null,
        maxUpfrontPaymentPercent: null,
        minQualityRating: null,
      },
    };
    server.use(
      brandsHandler(),
      workspaceHandler(() => aWorkspace({ negotiation: { ...negotiation, recommendation } })),
    );
    renderApp(path);

    const banner = within(await screen.findByRole("region", { name: "Recommendation" }));
    expect(
      banner.getByRole("heading", { name: "No offer qualifies for this order" }),
    ).toBeInTheDocument();
    expect(banner.getByText(/^None\./)).toBeInTheDocument();
  });

  it.each([
    {
      response: { status: 404, code: "not_found", message: "Quotation not found" },
      title: "This quote isn’t available",
    },
    {
      response: { status: 409, code: "conflict", message: "Only a confirmed quotation" },
      title: "This quote isn’t confirmed yet",
    },
  ])("says “$title” instead of opening the workspace", async ({ response, title }) => {
    server.use(
      brandsHandler(),
      workspaceHandler(() => apiErrorResponse(response)),
    );
    renderApp(path);

    expect(await screen.findByRole("heading", { name: title })).toBeInTheDocument();
    expect(screen.queryByRole("article")).not.toBeInTheDocument();
  });
});
