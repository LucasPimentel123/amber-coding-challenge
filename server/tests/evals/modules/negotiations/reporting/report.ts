import type { TaskMeta } from "vitest";
import * as z from "zod";
import type { Attempt } from "./record-calls";

export const callUsage = z.object({
  event: z.literal("llm_call"),
  provider: z.string(),
  model: z.string(),
  schemaName: z.string(),
  status: z.string(),
  durationMs: z.number().nonnegative(),
  inputTokens: z.number().optional(),
  outputTokens: z.number().optional(),
});

export type Usage = z.infer<typeof callUsage>;

export interface EvalCase {
  scenario: string;
  test: string;
  suite: string;
  status: string;
  durationMs: number;
  calls: (Attempt & Partial<Usage>)[];
  recommendation?: TaskMeta["recommendation"];
  judgment?: TaskMeta["judgment"];
}

interface Run {
  startedAt: Date;
  durationMs: number;
  model: string;
  reasoningEffort: string;
  cases: EvalCase[];
  status: string;
}

export type Report = ReturnType<typeof buildReport>;

export function buildReport({ startedAt, durationMs, cases, ...run }: Run) {
  const timestamp = startedAt.toISOString();
  const runDate = timestamp.slice(0, 10);
  const date = runDate.replaceAll("-", "");
  const time = timestamp.slice(11, 19).replaceAll(":", "");
  const runId = `negotiations-${date}-${time}-${crypto.randomUUID().slice(0, 8)}`;
  const calls = cases.flatMap((item) => item.calls);
  const stages = Object.entries(Object.groupBy(calls, (call) => call.kind));
  return {
    runId,
    runDate,
    startedAt: timestamp,
    ...run,
    duration: (durationMs / 1000).toFixed(2),
    passed: cases.filter((item) => item.status === "passed").length,
    count: cases.length,
    summary: summarize(calls),
    stages: Object.fromEntries(stages.map(([name, group]) => [name, summarize(group ?? [])])),
    winners: cases.flatMap(({ recommendation }) =>
      recommendation ? [recommendation.recommendedOfferId] : [],
    ),
    cases,
  };
}

function summarize(calls: EvalCase["calls"]) {
  const times = calls.flatMap((call) => call.durationMs ?? []).sort((a, b) => a - b);
  const count = times.length;
  const input = calls.reduce((sum, call) => sum + (call.inputTokens ?? 0), 0);
  const output = calls.reduce((sum, call) => sum + (call.outputTokens ?? 0), 0);
  return {
    calls: calls.length,
    completed: calls.filter((call) => call.status === "completed").length,
    corrections: calls.filter((call) => call.correction !== undefined).length,
    missingUsage: calls.filter((call) => call.inputTokens == null || call.outputTokens == null).length,
    input,
    output,
    total: input + output,
    meanMs: count ? Math.round(times.reduce((sum, ms) => sum + ms, 0) / count) : null,
    medianMs: count ? (times[Math.floor((count - 1) / 2)] + times[Math.floor(count / 2)]) / 2 : null,
    p95Ms: times[Math.ceil(count * 0.95) - 1] ?? null,
    maxMs: times.at(-1) ?? null,
  };
}
