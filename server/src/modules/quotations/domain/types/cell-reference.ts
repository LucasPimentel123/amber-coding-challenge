import * as z from "zod";
import { CELL_ADDRESS } from "../rules/cell-address";

export const cellReferenceSchema = z.object({
  sheet: z.string().min(1),
  cell: z.string().regex(CELL_ADDRESS),
});

export type CellReference = z.infer<typeof cellReferenceSchema>;

export type SourceCells<Field extends string> = Partial<Record<Field, CellReference[]>>;
