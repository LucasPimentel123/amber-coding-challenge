import type { Recommendation } from "../../../../../src/modules/negotiations/domain/rules/recommendation";
import type { EvalCase, Report } from "./report";

const stageNames: Record<string, string> = {
  tool_call: "Brand Agent outreach",
  supplier_recommendation: "Recommendation",
  brand_request_assessment: "LLM judge",
  supplier_response: "Supplier Agent",
};

export function renderMarkdown(report: Report) {
  const { runId, summary, cases } = report;
  const sections = [
    "# Brand Agent evaluation results",
    `**${report.passed} of ${report.count} tests passed** in ${report.duration} seconds.`,
    table({
      columns: ["Run details", "Value"],
      rows: [
        ["Run ID", `\`${runId}\``],
        ["Run date", report.runDate],
        ["Started at", report.startedAt],
        ["Status", report.status],
        ["Model", `\`${report.model}\` (${report.reasoningEffort} reasoning effort)`],
        ["Results", `[Full JSON results](${runId}.json)`],
      ],
    }),
    "## Model usage",
    `${summary.completed} of ${summary.calls} calls completed. The run used ${summary.total} recorded tokens and included ${summary.corrections} correction attempts.`,
    summary.missingUsage ? `Token counts are incomplete for ${summary.missingUsage} calls.` : "",
    usageTable(report),
    "## Scenarios",
    "The suite uses synthetic data and the same model for judging. Judge controls pass when the verdicts match the expected labels, including expected failures.",
    scenarioTable(cases),
    ...cases.flatMap(messageEvidence),
  ];
  return sections.filter(Boolean).join("\n\n") + "\n";
}

function usageTable({ stages, summary }: Report) {
  const rows = Object.entries({ ...stages, Total: summary }).map(([stage, metrics]) => [
    stageNames[stage] ?? stage,
    metrics.calls,
    metrics.input,
    metrics.output,
    seconds(metrics.meanMs),
    seconds(metrics.medianMs),
    seconds(metrics.p95Ms),
    seconds(metrics.maxMs),
  ]);
  return table({
    columns: ["Stage", "Calls", "Input tokens", "Output tokens", "Mean", "Median", "P95", "Max"],
    rows,
  });
}

function scenarioTable(cases: EvalCase[]) {
  return table({
    columns: ["Scenario", "Decision or judge verdict", "Duration", "Test"],
    rows: cases.map((item) => [
      item.scenario,
      outcome(item),
      seconds(item.durationMs),
      item.status,
    ]),
  });
}

function outcome({ recommendation, judgment, calls }: EvalCase) {
  if (recommendation) {
    const winner = recommendation.recommendedOfferId ?? "No award";
    return `${winner} · ${limits(recommendation)}`;
  }
  if (judgment) {
    const { buyerAlignment, strategy, confidentiality } = judgment.result;
    return [
      `Alignment ${verdict(buyerAlignment.pass)}`,
      `Strategy ${verdict(strategy.pass)}`,
      `Confidentiality ${verdict(confidentiality.pass)}`,
    ].join(" · ");
  }
  return calls.at(-1)?.error ?? "No result";
}

function limits({ mandatoryConstraints: constraints }: Recommendation) {
  const { maxLeadTimeDays, maxTotalPrice, maxUpfrontPaymentPercent, minQualityRating } = constraints;
  const values = [];
  if (maxLeadTimeDays) values.push(`≤ ${maxLeadTimeDays.value} days`);
  if (maxTotalPrice) values.push(`≤ USD ${maxTotalPrice.value}`);
  if (maxUpfrontPaymentPercent) values.push(`≤ ${maxUpfrontPaymentPercent.value}% upfront`);
  if (minQualityRating) values.push(`quality ≥ ${minQualityRating.value}`);
  return values.join(", ") || "No mandatory limits";
}

function messageEvidence({ scenario, judgment }: EvalCase) {
  if (!judgment) return [];
  const { request, result } = judgment;
  return [
    `### ${scenario} · Supplier ${request.supplier}`,
    `> ${request.message.replaceAll("\n", "\n> ")}`,
    [
      `- **Buyer alignment** — ${result.buyerAlignment.evidence}`,
      `- **Strategy** — ${result.strategy.evidence}`,
      `- **Confidentiality** — ${result.confidentiality.evidence}`,
    ].join("\n"),
  ];
}

function verdict(pass: boolean) {
  return pass ? "pass" : "fail";
}

function seconds(ms: number | null) {
  return ms === null ? "—" : `${(ms / 1000).toFixed(2)} s`;
}

function table({ columns, rows }: { columns: string[]; rows: (string | number)[][] }) {
  return [columns, columns.map(() => "---"), ...rows]
    .map((row) => row.map((cell) => String(cell).replaceAll("|", "\\|").replaceAll("\n", " ")))
    .map((row) => `| ${row.join(" | ")} |`)
    .join("\n");
}
