import * as XLSX from "xlsx";
import { UnreadableFileException } from "../../../../shared/exceptions/unreadable-file.exception";
import { formatMegabytes, WORKBOOK_LIMITS } from "../../domain/rules/workbook-limits";
import type { WorkbookReader } from "../../domain/services/workbook-reader.service";
import type { Workbook } from "../../domain/types/workbook";
import { corruptedFileError } from "./corrupted-file";
import { toWorkbook } from "./sheetjs-workbook.mapper";
import { findMalformedNumber } from "./malformed-number";
import {
  detectContainer,
  isEncryptedPackage,
  readTextParts,
  readZipIndex,
  type ZipIndex,
} from "./xlsx-container";
import {
  type TextParts,
  WORKBOOK_PART,
  workbookContentType,
  type WorksheetPart,
  worksheetParts,
} from "./xlsx-package";

const MAX_TOKEN_IN_MESSAGE = 20;
const XLSX_WORKBOOK_TYPE =
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml";
const MACRO_ENABLED_WORKBOOK_TYPE = "application/vnd.ms-excel.sheet.macroenabled.main+xml";
const SAVE_AS_XLSX = "Save it as an Excel Workbook (.xlsx) and upload it again.";

export default class XlsxWorkbookReader implements WorkbookReader {
  read({ content }: { content: Uint8Array }): Workbook {
    assertWithinFileSize(content);
    assertIsXlsxPackage(content);
    const parts = textPartsOf(content);
    assertIsXlsxWorkbook(parts);
    assertNumbersAreWellFormed(worksheetParts(parts));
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
    throw corruptedFileError({ cause });
  }
}

function assertIsWorkbookZip({
  entryNames,
  uncompressedBytes,
  xmlBytes,
  duplicateName,
}: ZipIndex): void {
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
  if (duplicateName) {
    throw corruptedFileError({ detail: `more than one part is named "${duplicateName}"` });
  }
}

function textPartsOf(content: Uint8Array): TextParts {
  try {
    return readTextParts(content);
  } catch (cause) {
    throw corruptedFileError({ cause });
  }
}

function assertIsXlsxWorkbook(parts: TextParts): void {
  const contentType = workbookContentType(parts);
  if (contentType === XLSX_WORKBOOK_TYPE) return;
  throw new UnreadableFileException({
    reason: "not_xlsx",
    message:
      contentType === MACRO_ENABLED_WORKBOOK_TYPE
        ? `The file is a macro-enabled workbook (.xlsm). ${SAVE_AS_XLSX}`
        : `The file is not an XLSX spreadsheet. ${SAVE_AS_XLSX}`,
  });
}

function assertNumbersAreWellFormed(worksheets: WorksheetPart[]): void {
  for (const { name, xml } of worksheets) {
    const malformed = findMalformedNumber({ worksheet: name, xml });
    if (!malformed) continue;
    const cell = malformed.address
      ? `cell ${malformed.worksheet}!${malformed.address}`
      : `a cell of worksheet "${malformed.worksheet}"`;
    throw corruptedFileError({
      detail: `${cell} holds "${shorten(malformed.token)}", which is not a number`,
    });
  }
}

function shorten(token: string): string {
  return token.length > MAX_TOKEN_IN_MESSAGE ? `${token.slice(0, MAX_TOKEN_IN_MESSAGE)}…` : token;
}

function compoundFileError(content: Uint8Array): UnreadableFileException {
  let encrypted: boolean;
  try {
    encrypted = isEncryptedPackage(content);
  } catch (cause) {
    return corruptedFileError({ cause });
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
    throw corruptedFileError({ cause });
  }
}
