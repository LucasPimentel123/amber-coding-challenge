import {
  type ExtractableWorkbook,
  toExtractableWorkbook,
} from "../../domain/rules/extractable-workbook";
import type { WorkbookReader } from "../../domain/services/workbook-reader.service";

export default class WorkbookIntakeService {
  private readonly workbookReader: WorkbookReader;

  constructor({ workbookReader }: { workbookReader: WorkbookReader }) {
    this.workbookReader = workbookReader;
  }

  load({ content }: { content: Uint8Array }): ExtractableWorkbook {
    return toExtractableWorkbook(this.workbookReader.read({ content }));
  }
}
