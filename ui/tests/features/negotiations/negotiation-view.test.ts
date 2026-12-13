import { describe, expect, it } from "vitest";

import {
  failureView,
  negotiationActivity,
  negotiationPhases,
  recommendationView,
  supplierViews,
  workspaceStatus,
} from "@/features/negotiations/workspace/negotiation-view";

import {
  aCompletedNegotiation,
  aFailedNegotiation,
  aNegotiation,
  aTurn,
  aWorkspace,
  stopReason,
} from "../../support/negotiations.fixtures";

function phaseStates(workspace: Parameters<typeof negotiationPhases>[0]) {
  return negotiationPhases(workspace).map(({ label, state }) => `${label}: ${state}`);
}

describe("negotiation view", () => {
  it("counts the confirmed quote as Supplier 1's first offer before anyone is contacted", () => {
    const [baseline, second] = supplierViews(aWorkspace());

    expect(baseline.chip.label).toBe("Baseline quote");
    expect(baseline.rounds).toMatchObject([
      { round: 1, baseline: { coverage: "baseline", total: "48000.00", units: 2400 }, turn: null },
    ]);
    expect(baseline.history.map(({ offer }) => offer?.coverage)).toEqual(["baseline", undefined]);
    expect(second.chip.label).toBe("Not contacted");
    expect(second.rounds).toEqual([]);
    expect(workspaceStatus(aWorkspace()).label).toBe("Not started");
  });

  it("calls an offer partial from its quantities, not from its eligibility reasons", () => {
    const negotiation = aCompletedNegotiation();
    const [, second] = supplierViews(aWorkspace({ negotiation }));

    expect(second.history).toMatchObject([
      { round: 1, offer: { coverage: "full", units: 2400 } },
      { round: 2, offer: { coverage: "partial", units: 1440, deltaPercent: null } },
    ]);
    expect(second.history[0].offer?.deltaPercent).toBeCloseTo(15);
  });

  it("follows a turn from the brand request to the supplier reply", () => {
    const waiting = aWorkspace({
      negotiation: aNegotiation({ turns: [aTurn({ supplier: 2, round: 1 })] }),
    });
    const [baseline, second, third] = supplierViews(waiting);

    expect(second.chip.label).toBe("In conversation");
    expect(second.rounds[0].turn).toMatchObject({ reply: null, pending: "replying" });
    expect(baseline.chip.label).toBe("Baseline quote");
    expect(third.chip.label).toBe("Waiting");
    expect(negotiationActivity(waiting)).toBe("Supplier 2 is replying");
    expect(workspaceStatus(waiting)).toMatchObject({ label: "Round 1 of up to 3", isBusy: true });
    expect(phaseStates(waiting)).toEqual([
      "Round 1: active",
      "Round 2: todo",
      "Round 3: todo",
      "Recommendation: todo",
    ]);
  });

  it("judges each supplier by its latest offer and never reports a superseded one", () => {
    const workspace = aWorkspace({ negotiation: aCompletedNegotiation() });
    const [first, second, third] = supplierViews(workspace);

    expect(third).toMatchObject({
      chip: { label: "Recommended" },
      verdict: { kind: "recommended", offer: { total: "48960.00" } },
    });
    expect(first).toMatchObject({
      chip: { label: "Not eligible" },
      verdict: {
        reasons: ["Misses your deadline"],
        explanation: "Why supplier 1 was not selected.",
      },
    });
    expect(second.verdict).toMatchObject({ reasons: ["Can’t supply the full order"] });
    expect(workspaceStatus(workspace).label).toBe("Completed in 2 rounds");
    expect(phaseStates(workspace)).toEqual([
      "Round 1: done",
      "Round 2: done",
      "Round 3: skipped",
      "Recommendation: done",
    ]);
    expect(recommendationView(workspace)).toMatchObject({
      winner: { supplier: 3 },
      stopReason,
      constraints: ["Lead time within 30 days: “Delivery within 30 days is a must”"],
      rejected: [{ supplier: 1 }, { supplier: 2 }],
    });
  });

  it("has no winner when no offer is eligible", () => {
    const workspace = aWorkspace({ negotiation: aCompletedNegotiation({ hasWinner: false }) });

    expect(workspaceStatus(workspace)).toMatchObject({
      label: "No eligible offer",
      tone: "warning",
    });
    expect(recommendationView(workspace)).toMatchObject({
      winner: null,
      constraints: [
        "Lead time within 30 days: “Delivery within 30 days is a must”",
        "Total up to $48,000.00: “no more than the quote”",
      ],
      rejected: [{ supplier: 1 }, { supplier: 2 }, { supplier: 3, reasons: ["Above your budget"] }],
    });
    expect(supplierViews(workspace).map(({ chip }) => chip.label)).toEqual([
      "Not eligible",
      "Not eligible",
      "Not eligible",
    ]);
  });

  it("explains where a failed run stopped", () => {
    const workspace = aWorkspace({ negotiation: aFailedNegotiation() });
    const [, , third] = supplierViews(workspace);

    expect(failureView(workspace)).toMatchObject({
      title: "The negotiation stopped in round 2",
      description: "Supplier 3 did not reply. The AI service was unavailable.",
    });
    expect(third.chip.label).toBe("No reply");
    expect(third.rounds.at(-1)?.turn?.pending).toBe("stopped");
    expect(negotiationActivity(workspace)).toBeNull();
    expect(phaseStates(workspace)).toEqual([
      "Round 1: done",
      "Round 2: stopped",
      "Round 3: todo",
      "Recommendation: todo",
    ]);
  });
});
