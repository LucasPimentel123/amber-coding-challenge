import { mkdirSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import type { UserConsoleLog } from "vitest";
import type { TestCase, TestModule, TestRunEndReason } from "vitest/node";
import type { Reporter } from "vitest/reporters";
import { readOpenAiConfig } from "../../../../../src/shared/infrastructure/llm/openai.config";
import { renderMarkdown } from "./markdown";
import { buildReport, callUsage, type EvalCase, type Usage } from "./report";

const resultsDir = "tests/evals/modules/negotiations/results";

export default class NegotiationReporter implements Reporter {
  private readonly startedAt = new Date();
  private readonly usage = new Map<string, Usage[]>();

  onUserConsoleLog({ taskId, content }: UserConsoleLog) {
    if (!taskId) return;
    for (const line of content.split("\n")) {
      if (!line.startsWith('{"event":"llm_call"')) continue;
      const logs = this.usage.get(taskId) ?? [];
      logs.push(callUsage.parse(JSON.parse(line)));
      this.usage.set(taskId, logs);
    }
  }

  onTestRunEnd(modules: readonly TestModule[], _errors: unknown, status: TestRunEndReason) {
    const config = readOpenAiConfig({ env: process.env });
    if (config.kind !== "configured") return;
    const tests = modules.flatMap((module) => [...module.children.allTests()]);
    const cases = tests
      .filter((test) => test.result().state !== "skipped")
      .map((test) => this.caseResult(test));
    if (!cases.length) return;

    const report = buildReport({
      startedAt: this.startedAt,
      durationMs: Date.now() - this.startedAt.getTime(),
      model: config.model,
      reasoningEffort: config.reasoningEffort ?? "default",
      cases,
      status,
    });
    const path = join(resultsDir, report.runId);
    mkdirSync(resultsDir, { recursive: true });
    writeFileSync(`${path}.json`, JSON.stringify(report, null, 2) + "\n", { flag: "wx" });
    writeFileSync(`${path}.md`, renderMarkdown(report), { flag: "wx" });
    console.info(`Negotiation reports saved to ${path}.md and ${path}.json`);
  }

  private caseResult(test: TestCase): EvalCase {
    const { attempts = [], recommendation, judgment } = test.meta();
    const logs = this.usage.get(test.id) ?? [];
    const calls = attempts.map((attempt, index) => {
      // The adapter may throw before logging an invalid response, then retry with a correction.
      if (attempt.error && logs.length < attempts.length - index) return attempt;
      const usage = logs.shift();
      if (usage && usage.schemaName !== attempt.kind) {
        throw new Error(`Unexpected stage for ${test.fullName}`);
      }
      return { ...attempt, ...usage };
    });
    return {
      scenario: test.name,
      test: test.fullName,
      suite: basename(test.module.moduleId),
      status: test.result().state,
      durationMs: Math.round(test.diagnostic()?.duration ?? 0),
      calls,
      recommendation,
      judgment,
    };
  }
}
