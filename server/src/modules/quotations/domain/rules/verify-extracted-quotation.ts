import type { ExtractedQuotation, ExtractedScenario } from "../types/extracted-quotation";
import type { VerifiedQuotation, VerifiedScenario } from "../types/verified-quotation";
import type { Workbook } from "../types/workbook";
import { verifyFields } from "./verify-fields";
import { verifyRowCoverage } from "./verify-row-coverage";
import { indexWorkbook, type WorkbookIndex } from "./workbook-index";

export function verifyExtractedQuotation({
  workbook,
  quotation,
}: {
  workbook: Workbook;
  quotation: ExtractedQuotation;
}): VerifiedQuotation {
  const index = indexWorkbook({ workbook });
  const { scenarios, ...fields } = quotation;
  return {
    ...verifyFields({ fields, index }),
    scenarios: scenarios.map((scenario) => verifyScenario({ scenario, index })),
  };
}

function verifyScenario({
  scenario,
  index,
}: {
  scenario: ExtractedScenario;
  index: WorkbookIndex;
}): VerifiedScenario {
  const { lines, ...fields } = scenario;
  const verified = verifyFields({ fields, index });
  const verifiedLines = lines.map((line) => verifyFields({ fields: line, index }));
  const gaps = verifyRowCoverage({ lines: verifiedLines, index });
  return { ...verified, lines: verifiedLines, issues: [...verified.issues, ...gaps] };
}
