import BigNumber from "bignumber.js";
import type {
  ExtractedLine,
  ExtractedQuotation,
  ExtractedScenario,
} from "../types/extracted-quotation";
import type { VerifiedLine, VerifiedQuotation, VerifiedScenario } from "../types/verified-quotation";
import type { Workbook } from "../types/workbook";
import { lineTotal } from "./check-amounts";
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
  const verifiedLines = lines.map((line) => verifyLine({ line, index }));
  const gaps = verifyRowCoverage({ lines: verifiedLines, index });
  return { ...verified, lines: verifiedLines, issues: [...verified.issues, ...gaps] };
}

function verifyLine({ line, index }: { line: ExtractedLine; index: WorkbookIndex }) {
  const { quantity, ...fields } = line;
  const verified = verifyFields({ fields, index });
  const amount = verifyFields({
    fields: { quantity },
    index,
    confirmedByTotal: totalConfirmsQuantity({ quantity, verified }),
  });
  return {
    ...verified,
    quantity: amount.quantity,
    sourceCells: { ...verified.sourceCells, ...amount.sourceCells },
    issues: [...verified.issues, ...amount.issues],
  };
}

function totalConfirmsQuantity({
  quantity,
  verified,
}: {
  quantity: ExtractedLine["quantity"];
  verified: Omit<VerifiedLine, "quantity">;
}): boolean {
  const { quotedTotal, sourceCells } = verified;
  if (!quantity || !quotedTotal || !sourceCells.unitPrice || !sourceCells.quotedTotal) return false;
  const references = [...quantity.cells, ...sourceCells.unitPrice, ...sourceCells.quotedTotal];
  if (new Set(references.map(({ sheet }) => sheet)).size !== 1) return false;
  if (new Set(references.map(({ cell }) => cell)).size !== references.length) return false;
  const total = new BigNumber(quotedTotal);
  if (total.isZero()) return false;
  const calculated = lineTotal({ line: verified, quantity: new BigNumber(quantity.value) });
  return calculated !== null && calculated.eq(total);
}
