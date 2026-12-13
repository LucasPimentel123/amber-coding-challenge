import { act, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import {
  type NegotiationCandidate,
  NEGOTIATIONS_PAGE_SIZE,
} from "@/features/negotiations/negotiations.queries";

import { brandsHandler } from "../../support/catalog.handlers";
import { aCandidate, aNegotiationsPage, aWorkspace } from "../../support/negotiations.fixtures";
import { negotiationsHandler, workspaceHandler } from "../../support/negotiations.handlers";
import { anOrdersPage } from "../../support/orders.fixtures";
import { ordersHandler } from "../../support/orders.handlers";
import { renderApp } from "../../support/render-app";
import { server } from "../../support/server";

const { quotation } = aWorkspace();
const summary = {
  id: "3f1d2c4b-0000-4000-8000-000000000001",
  currentRound: 2,
  maxRounds: 3,
  recommendedOfferId: null,
};

function candidateLink(fileName: string) {
  return screen.getByRole("link", {
    name: (name) => name.startsWith(`Open negotiation for ${fileName} `),
  });
}

function aCandidateNamed(
  fileName: string,
  negotiation: ReturnType<typeof aCandidate>["negotiation"],
) {
  return aCandidate({ quotation: { ...quotation, id: fileName, fileName }, negotiation });
}

describe("Negotiations page", () => {
  it("lists the active brand's confirmed quotes with the state of each negotiation", async () => {
    const requests: unknown[] = [];
    server.use(
      brandsHandler(),
      negotiationsHandler((request) => {
        requests.push(request);
        return aNegotiationsPage([
          aCandidate(),
          aCandidateNamed("failed.xlsx", { ...summary, status: "failed" }),
          aCandidateNamed("recommended.xlsx", {
            ...summary,
            status: "completed",
            recommendedOfferId: "offer-3-2",
          }),
          aCandidateNamed("none.xlsx", { ...summary, status: "completed" }),
        ]);
      }),
    );

    renderApp("/valden/negotiations");

    await screen.findByText(quotation.fileName);
    const link = candidateLink(quotation.fileName);
    const notStarted = within(link);
    expect(requests).toEqual([
      { brandSlug: "valden", page: "1", pageSize: String(NEGOTIATIONS_PAGE_SIZE) },
    ]);
    expect(notStarted.getByText("Dongguan Everbright Textiles")).toBeInTheDocument();
    expect(notStarted.getByText("4 lines · 2,400 units")).toBeInTheDocument();
    expect(notStarted.getByText("$48,000.00")).toBeInTheDocument();
    expect(notStarted.getByText("Not started")).toBeInTheDocument();
    expect(link).toHaveTextContent(quotation.fileName);
    expect(link).toHaveAttribute("href", `/valden/negotiations/${quotation.id}`);

    const failed = within(candidateLink("failed.xlsx"));
    expect(failed.getByText("Negotiation failed")).toBeInTheDocument();
    expect(failed.getByText("Stopped in round 2")).toBeInTheDocument();
    expect(candidateLink("recommended.xlsx")).toHaveTextContent("Recommendation ready");
    expect(candidateLink("none.xlsx")).toHaveTextContent("No eligible offer");
  });

  it("opens the workspace from anywhere in the link and supports keyboard navigation", async () => {
    server.use(
      brandsHandler(),
      negotiationsHandler(() => aNegotiationsPage([aCandidate()])),
      workspaceHandler(() => aWorkspace()),
    );
    const { user } = renderApp("/valden/negotiations");

    await user.click(await screen.findByText("$48,000.00"));
    expect(await screen.findByRole("heading", { name: quotation.fileName })).toBeInTheDocument();

    const workspace = within(screen.getByRole("main"));
    await user.click(workspace.getByRole("link", { name: "Negotiations" }));
    await screen.findByRole("region", { name: "Negotiations" });
    candidateLink(quotation.fileName).focus();
    await user.keyboard("{Enter}");
    expect(await screen.findByRole("heading", { name: quotation.fileName })).toBeInTheDocument();
  });

  it("shows a quote confirmed after the list was first opened", async () => {
    let candidates: NegotiationCandidate[] = [];
    server.use(
      brandsHandler(),
      negotiationsHandler(() => aNegotiationsPage(candidates)),
      ordersHandler(() => anOrdersPage([])),
    );
    const { router } = renderApp("/valden/negotiations");
    await screen.findByRole("heading", { name: "No confirmed quotes for Valden yet" });

    await act(() => router.navigate({ to: "/$brandSlug/orders", params: { brandSlug: "valden" } }));
    await screen.findByRole("heading", { name: "No purchase orders for Valden yet" });
    candidates = [aCandidate()];
    await act(() =>
      router.navigate({ to: "/$brandSlug/negotiations", params: { brandSlug: "valden" } }),
    );

    expect(await screen.findByText(quotation.fileName)).toBeInTheDocument();
  });

  it("points to Quotes when the brand has no confirmed quote", async () => {
    server.use(
      brandsHandler(),
      negotiationsHandler(() => aNegotiationsPage([])),
    );

    renderApp("/valden/negotiations");

    expect(
      await screen.findByRole("heading", { name: "No confirmed quotes for Valden yet" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Go to Quotes" })).toHaveAttribute(
      "href",
      "/valden/quotes",
    );
  });
});
