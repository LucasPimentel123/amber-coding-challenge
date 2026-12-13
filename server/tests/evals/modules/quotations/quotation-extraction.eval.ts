import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";
import QuotationExtractionService from "../../../../src/modules/quotations/application/services/quotation-extraction.service";
import WorkbookIntakeService from "../../../../src/modules/quotations/application/services/workbook-intake.service";
import { checkQuotationConsistency } from "../../../../src/modules/quotations/domain/rules/check-quotation-consistency";
import { verifyExtractedQuotation } from "../../../../src/modules/quotations/domain/rules/verify-extracted-quotation";
import type { VerifiedQuotation } from "../../../../src/modules/quotations/domain/types/verified-quotation";
import XlsxWorkbookReader from "../../../../src/modules/quotations/infrastructure/xlsx/xlsx-workbook-reader";
import { createLlmService, LLM_PROVIDERS } from "../../../../src/shared/infrastructure/llm";
import { readOpenAiConfig } from "../../../../src/shared/infrastructure/llm/openai.config";
import { evaluate } from "./evaluate";
import { type ExpectedQuotation, samples } from "./expected";
import { type FormatCase, formatCases, readFormat } from "./format-cases";
import { sizeMatrix } from "./size-matrix";

const config = readOpenAiConfig({ env: process.env });
if (config.kind !== "configured") throw new Error("Set OPENAI_API_KEY to run the evals");
const { model, reasoningEffort } = config;
const intake = new WorkbookIntakeService({ workbookReader: new XlsxWorkbookReader() });
const extraction = new QuotationExtractionService({
  llm: createLlmService({ provider: LLM_PROVIDERS.openai }),
});

const samplesDir = process.env.SAMPLE_QUOTATIONS_DIR || "/samples";
const cases = [
  ...Object.entries(samples).map(([name, expected]) => ({
    name,
    load: () => ({ expected, content: readFileSync(join(samplesDir, name)) }),
  })),
  { name: "size matrix", load: () => sizeMatrix() },
  { name: "size matrix with synonyms", load: () => sizeMatrix({ rename: true }) },
  { name: "size matrix without M price", load: () => sizeMatrix({ omitPrice: true }) },
];

it.each(cases)("$name", async ({ name, load }) => {
  const { differences } = await evaluateWorkbook({ name, ...load() });
  expect(differences.silent).toEqual([]);
});

it.each(formatCases)("format $name", async ({ name, expected, warnings: expectedWarnings }) => {
  const content = readFormat({ name });
  const { differences, result, warnings } = await evaluateWorkbook({ name, content, expected });
  expect(differences).toEqual({ silent: [], flagged: [] });
  expectLineSources({ expected, result });
  if (expectedWarnings) {
    const observed = warnings.map(({ code, cells }) => ({
      code,
      cells: cells.map(({ sheet, cell }) => `${sheet}!${cell}`),
    }));
    expect(observed).toEqual(expectedWarnings);
  }
});

function expectLineSources({
  expected,
  result,
}: {
  expected: FormatCase["expected"];
  result: VerifiedQuotation;
}) {
  for (const [index, { sheet, lines }] of expected.scenarios.entries()) {
    for (const [position, line] of lines.entries()) {
      const actual = result.scenarios[index].lines[position];
      for (const [field, cell] of Object.entries(line.sources)) {
        if (!cell) continue;
        expect(actual.sourceCells, `${sheet}!${line.cell} ${field}`).toMatchObject({
          [field]: [{ sheet, cell }],
        });
      }
    }
  }
}

async function evaluateWorkbook({
  name,
  content,
  expected,
}: {
  name: string;
  content: Uint8Array;
  expected: ExpectedQuotation;
}) {
  const { result, warnings, elapsedMs } = await runPipeline(name, content);
  const differences = evaluate(expected, result);
  console.info(JSON.stringify({ name, model, reasoningEffort, elapsedMs, ...differences, warnings }));
  return { differences, result, warnings };
}

async function runPipeline(name: string, content: Uint8Array) {
  const start = performance.now();
  try {
    const { workbook, issues } = intake.load({ content });
    const quotation = await extraction.extract({ workbook });
    const verified = verifyExtractedQuotation({ workbook, quotation });
    const result = checkQuotationConsistency({ quotation: verified });
    const elapsedMs = Math.round(performance.now() - start);
    const warnings = [
      ...issues,
      ...result.issues,
      ...result.scenarios.flatMap((scenario) => [
        ...scenario.issues,
        ...scenario.lines.flatMap((line) => line.issues),
      ]),
    ];
    return { result, warnings, elapsedMs };
  } catch (error) {
    console.error({ name, model, elapsedMs: Math.round(performance.now() - start) });
    throw error;
  }
}
