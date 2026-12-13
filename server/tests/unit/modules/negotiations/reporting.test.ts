import { expect, it } from "vitest";
import { renderMarkdown } from "../../../evals/modules/negotiations/reporting/markdown";
import { buildReport, type EvalCase } from "../../../evals/modules/negotiations/reporting/report";

const startedAt = new Date("2026-12-13T17:15:42Z");
const run = { startedAt, durationMs: 800, model: "test", reasoningEffort: "default" };
const attempt = {
  startedAt: startedAt.toISOString(),
  kind: "tool_call",
  buyerInstructions: null,
};
const scenario: EvalCase = {
  scenario: "Buyer | request",
  test: "negotiates",
  suite: "agents.eval.ts",
  status: "passed",
  durationMs: 750,
  calls: [
    { ...attempt, status: "completed", inputTokens: 10, outputTokens: 5, durationMs: 300 },
    {
      ...attempt,
      status: "completed",
      correction: "Invalid tool call",
      inputTokens: 20,
      outputTokens: 7,
      durationMs: 100,
    },
  ],
};

it("counts every attempt, separates stages and keeps wall time independent of call times", () => {
  const failed = {
    ...scenario,
    status: "failed",
    calls: [{ ...attempt, kind: "supplier_response", error: "unavailable" }],
  };
  const report = buildReport({ ...run, cases: [scenario, failed], status: "failed" });
  expect(report).toMatchObject({ count: 2, passed: 1, duration: "0.80", runDate: "2026-12-13" });
  expect(report.summary).toEqual({
    calls: 3,
    completed: 2,
    corrections: 1,
    missingUsage: 1,
    input: 30,
    output: 12,
    total: 42,
    meanMs: 200,
    medianMs: 200,
    p95Ms: 300,
    maxMs: 300,
  });
  expect(report.stages.tool_call.calls).toBe(2);
  expect(report.stages.supplier_response.meanMs).toBeNull();
  const markdown = renderMarkdown(report);
  expect(markdown).toContain(`${report.runId}.json`);
  expect(markdown).toContain("Buyer \\| request");
  expect(markdown).toContain("unavailable");
});
