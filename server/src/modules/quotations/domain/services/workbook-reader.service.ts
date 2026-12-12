import type { Workbook } from "../types/workbook";

export interface WorkbookReader {
  read(request: { content: Uint8Array }): Workbook;
}
