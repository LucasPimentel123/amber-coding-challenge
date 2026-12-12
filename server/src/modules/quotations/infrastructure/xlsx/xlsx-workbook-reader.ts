import * as XLSX from "xlsx";
import { UnreadableFileException } from "../../../../shared/exceptions/unreadable-file.exception";
import { formatMegabytes, WORKBOOK_LIMITS } from "../../domain/rules/workbook-limits";
import type { WorkbookReader } from "../../domain/services/workbook-reader.service";
import type { Workbook } from "../../domain/types/workbook";
import { toWorkbook } from "./sheetjs-workbook.mapper";
import { detectContainer, isEncryptedPackage, readZipIndex, type ZipIndex } from "./xlsx-container";

const WORKBOOK_PART = "xl/workbook.xml";
const SAVE_AS_XLSX = "Save it as an Excel Workbook (.xlsx) and upload it again.";

export default class XlsxWorkbookReader implements WorkbookReader {
  read({ content }: { content: Uint8Array }): Workbook {
    assertWithinFileSize(content);
    assertIsXlsxPackage(content);
    return toWorkbook(parseSpreadsheet(content));
  }
}

function assertWithinFileSize(content: Uint8Array): void {
  if (content.byteLength > WORKBOOK_LIMITS.maxFileBytes) {
    throw new UnreadableFileException({
      reason: "too_large",
      message: `The file is ${formatMegabytes(content.byteLength)}; the limit is ${formatMegabytes(WORKBOOK_LIMITS.maxFileBytes)}.`,
    });
  }
}

function assertIsXlsxPackage(content: Uint8Array): void {
  const container = detectContainer(content);
  switch (container) {
    case "zip":
      return assertIsWorkbookZip(zipIndexOf(content));
    case "compound":
      throw compoundFileError(content);
    case "unknown":
      throw new UnreadableFileException({
        reason: "not_xlsx",
        message: `The file is not an XLSX spreadsheet. ${SAVE_AS_XLSX}`,
      });
    default: {
      const _exhaustive: never = container;
      return _exhaustive;
    }
  }
}

function zipIndexOf(content: Uint8Array): ZipIndex {
  try {
    return readZipIndex(content);
  } catch (cause) {
    throw corruptedFileError(cause);
  }
}

function assertIsWorkbookZip({ entryNames, uncompressedBytes, xmlBytes }: ZipIndex): void {
  if (!entryNames.has(WORKBOOK_PART)) {
    throw new UnreadableFileException({
      reason: "not_xlsx",
      message: `The file is a ZIP archive but not an XLSX spreadsheet. ${SAVE_AS_XLSX}`,
    });
  }
  if (uncompressedBytes > WORKBOOK_LIMITS.maxUncompressedBytes) {
    throw new UnreadableFileException({
      reason: "too_large",
      message: `The spreadsheet takes ${formatMegabytes(uncompressedBytes)} once opened; the limit is ${formatMegabytes(WORKBOOK_LIMITS.maxUncompressedBytes)}.`,
    });
  }
  if (xmlBytes > WORKBOOK_LIMITS.maxXmlBytes) {
    throw new UnreadableFileException({
      reason: "too_large",
      message: `The spreadsheet's sheets and text take ${formatMegabytes(xmlBytes)} once opened; the limit is ${formatMegabytes(WORKBOOK_LIMITS.maxXmlBytes)}.`,
    });
  }
}

function compoundFileError(content: Uint8Array): UnreadableFileException {
  let encrypted: boolean;
  try {
    encrypted = isEncryptedPackage(content);
  } catch (cause) {
    return corruptedFileError(cause);
  }
  if (encrypted) {
    return new UnreadableFileException({
      reason: "password_protected",
      message: "The file is password-protected. Remove the password and upload it again.",
    });
  }
  return new UnreadableFileException({
    reason: "not_xlsx",
    message: `The file is in the old Excel format (.xls). ${SAVE_AS_XLSX}`,
  });
}

function parseSpreadsheet(content: Uint8Array): XLSX.WorkBook {
  try {
    return XLSX.read(content, {
      type: "array",
      cellNF: true,
      cellFormula: true,
      cellDates: false,
      cellStyles: true,
      sheetStubs: true,
    });
  } catch (cause) {
    throw corruptedFileError(cause);
  }
}

function corruptedFileError(cause: unknown): UnreadableFileException {
  return new UnreadableFileException({
    reason: "corrupted",
    message: "The file is damaged and can't be opened as a spreadsheet.",
    cause,
  });
}
