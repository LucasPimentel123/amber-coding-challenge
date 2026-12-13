import type { CellReference } from "../types/cell-reference";
import type { Cell, Workbook } from "../types/workbook";
import { withNumberContext } from "./number-context";

export type WorkbookIndex = ReadonlyMap<string, ReadonlyMap<string, Cell>>;

export function indexWorkbook({ workbook }: { workbook: Workbook }): WorkbookIndex {
  return new Map(
    workbook.worksheets.map(({ name, cells }) => [
      name,
      new Map(withNumberContext({ cells }).map((cell) => [cell.address, cell])),
    ]),
  );
}

export function hasCellData({ cell }: { cell: Cell }): boolean {
  return cell.kind !== "missing" && cell.kind !== "error" && String(cell.value).trim() !== "";
}

export interface SourceError {
  code: "source_cell_not_found" | "source_cell_unusable";
  reference: CellReference;
}

export function resolveSourceCells({
  index,
  references,
}: {
  index: WorkbookIndex;
  references: CellReference[];
}): { sources: Cell[] } | SourceError {
  const sources: Cell[] = [];
  for (const reference of references) {
    const cell = index.get(reference.sheet)?.get(reference.cell);
    if (!cell) return { code: "source_cell_not_found", reference };
    if (!hasCellData({ cell })) return { code: "source_cell_unusable", reference };
    sources.push(cell);
  }
  return { sources };
}
