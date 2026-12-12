export interface CellReference {
  sheet: string;
  cell: string;
}

export type SourceCells<Field extends string> = Partial<Record<Field, CellReference[]>>;
