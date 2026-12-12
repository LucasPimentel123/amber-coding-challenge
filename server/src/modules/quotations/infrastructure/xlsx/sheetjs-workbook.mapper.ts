import * as XLSX from "xlsx";
import * as z from "zod";
import { parseCellAddress } from "../../domain/rules/cell-address";
import type {
  Cell,
  CellValue,
  SheetVisibility,
  Workbook,
  Worksheet,
} from "../../domain/types/workbook";
import { corruptedFileError } from "./corrupted-file";
import { classifyDateFormat, type DateFormatKind } from "./date-format";

const GENERAL_FORMAT = "General";
const ISO_DATE_LENGTH = "yyyy-mm-dd".length;
const ISO_DATE_TIME_LENGTH = "yyyy-mm-ddThh:mm:ss".length;
const MIDNIGHT = "T00:00:00";
const VISIBILITY_BY_HIDDEN_FLAG = {
  0: "visible",
  1: "hidden",
  2: "veryHidden",
} as const satisfies Record<0 | 1 | 2, SheetVisibility>;

const ExcelDateCode = z.object({
  y: z.number(),
  m: z.number(),
  d: z.number(),
  H: z.number(),
  M: z.number(),
  S: z.number(),
});

type ExcelDateCode = z.infer<typeof ExcelDateCode>;

export function toWorkbook(book: XLSX.WorkBook): Workbook {
  const date1904 = book.Workbook?.WBProps?.date1904 ?? false;
  return {
    worksheets: book.SheetNames.map((name) =>
      toWorksheet({
        name,
        sheet: sheetNamed({ book, name }),
        visibility: visibilityOf({ book, name }),
        date1904,
      }),
    ),
  };
}

function toWorksheet({
  name,
  sheet,
  visibility,
  date1904,
}: {
  name: string;
  sheet: XLSX.WorkSheet;
  visibility: SheetVisibility;
  date1904: boolean;
}): Worksheet {
  return {
    name,
    visibility,
    hiddenRows: hiddenLines(sheet["!rows"]),
    hiddenColumns: hiddenLines(sheet["!cols"]),
    mergedRanges: (sheet["!merges"] ?? []).map((range) => XLSX.utils.encode_range(range)),
    cells: cellsOf({ sheet, worksheet: name, date1904 }),
  };
}

function sheetNamed({ book, name }: { book: XLSX.WorkBook; name: string }): XLSX.WorkSheet {
  const sheet = book.Sheets[name];
  if (!sheet) throw corruptedFileError({ detail: `worksheet "${name}" has no content` });
  return sheet;
}

function visibilityOf({ book, name }: { book: XLSX.WorkBook; name: string }): SheetVisibility {
  const hiddenFlag = book.Workbook?.Sheets?.find((sheet) => sheet.name === name)?.Hidden ?? 0;
  return VISIBILITY_BY_HIDDEN_FLAG[hiddenFlag];
}

function hiddenLines(lines: (XLSX.RowInfo | XLSX.ColInfo)[] | undefined): number[] {
  return (lines ?? []).flatMap((line, index) => (line?.hidden ? [index + 1] : []));
}

function cellsOf({
  sheet,
  worksheet,
  date1904,
}: {
  sheet: XLSX.WorkSheet;
  worksheet: string;
  date1904: boolean;
}): Cell[] {
  return Object.keys(sheet)
    .filter((key) => !key.startsWith("!"))
    .flatMap((address) => {
      const cell = toCell({ address, object: sheet[address], worksheet, date1904 });
      return cell ? [cell] : [];
    })
    .sort((a, b) => a.row - b.row || a.column - b.column);
}

function toCell({
  address,
  object,
  worksheet,
  date1904,
}: {
  address: string;
  object: XLSX.CellObject;
  worksheet: string;
  date1904: boolean;
}): Cell | null {
  const where = `${worksheet}!${address}`;
  const position = parseCellAddress(address);
  if (!position) throw new Error(`Unexpected cell address ${where}`);
  const formula = object.f ?? null;
  const numberFormat = numberFormatOf(object);
  const value = toCellValue({ object, formula, numberFormat, date1904, where });
  if (!value) return null;
  return {
    ...value,
    address,
    ...position,
    text: object.w ?? String(value.value ?? ""),
    numberFormat,
    formula,
  };
}

function numberFormatOf(object: XLSX.CellObject): string | null {
  return typeof object.z === "string" && object.z !== GENERAL_FORMAT ? object.z : null;
}

function toCellValue({
  object,
  formula,
  numberFormat,
  date1904,
  where,
}: {
  object: XLSX.CellObject;
  formula: string | null;
  numberFormat: string | null;
  date1904: boolean;
  where: string;
}): CellValue | null {
  switch (object.t) {
    case "s": {
      const value = stringIn({ value: object.v, where });
      return value === "" && !formula ? null : { kind: "string", value };
    }
    case "n": {
      const value = numberIn({ value: object.v, where });
      return numberFormat && isDateFormat(numberFormat)
        ? dateCellValue({ serial: value, format: numberFormat, date1904 })
        : { kind: "number", value };
    }
    case "b":
      return { kind: "boolean", value: booleanIn({ value: object.v, where }) };
    case "e":
      return { kind: "error", value: object.w ?? String(object.v) };
    case "d":
      if (!(object.v instanceof Date))
        throw unexpectedValue({ expected: "date", value: object.v, where });
      return { kind: "date", value: dateToIso(object.v) };
    case "z":
      return formula ? { kind: "missing", value: null } : null;
    default: {
      const _exhaustive: never = object.t;
      throw new Error(`Unexpected cell type ${String(_exhaustive)} in ${where}`);
    }
  }
}

interface CellObjectValue {
  value: unknown;
  where: string;
}

function stringIn({ value, where }: CellObjectValue): string {
  if (typeof value !== "string") throw unexpectedValue({ expected: "string", value, where });
  return value;
}

function numberIn({ value, where }: CellObjectValue): number {
  if (typeof value !== "number") throw unexpectedValue({ expected: "number", value, where });
  if (!Number.isFinite(value)) {
    throw corruptedFileError({ detail: `cell ${where} holds a number out of range (${value})` });
  }
  return value;
}

function booleanIn({ value, where }: CellObjectValue): boolean {
  if (typeof value !== "boolean") throw unexpectedValue({ expected: "boolean", value, where });
  return value;
}

function unexpectedValue({
  expected,
  value,
  where,
}: CellObjectValue & { expected: string }): Error {
  return corruptedFileError({
    detail: `cell ${where} doesn't hold the ${expected} its type declares (${typeof value})`,
  });
}

function isDateFormat(format: string): boolean {
  return XLSX.SSF.is_date(format) === true;
}

function dateCellValue({
  serial,
  format,
  date1904,
}: {
  serial: number;
  format: string;
  date1904: boolean;
}): CellValue {
  const kind = classifyDateFormat(format);
  if (kind === "duration") return { kind: "number", value: serial };
  const code = ExcelDateCode.safeParse(XLSX.SSF.parse_date_code(serial, { date1904 }));
  return code.success
    ? { kind: "date", value: isoOf({ code: code.data, kind }) }
    : { kind: "number", value: serial };
}

function isoOf({
  code,
  kind,
}: {
  code: ExcelDateCode;
  kind: Exclude<DateFormatKind, "duration">;
}): string {
  const date = `${String(code.y).padStart(4, "0")}-${pad(code.m)}-${pad(code.d)}`;
  const time = `${pad(code.H)}:${pad(code.M)}:${pad(code.S)}`;
  switch (kind) {
    case "date":
      return withoutMidnight(`${date}T${time}`);
    case "time":
      return time;
    case "dateTime":
      return `${date}T${time}`;
    default: {
      const _exhaustive: never = kind;
      return _exhaustive;
    }
  }
}

function dateToIso(date: Date): string {
  return withoutMidnight(date.toISOString().slice(0, ISO_DATE_TIME_LENGTH));
}

function withoutMidnight(dateTime: string): string {
  return dateTime.endsWith(MIDNIGHT) ? dateTime.slice(0, ISO_DATE_LENGTH) : dateTime;
}

function pad(value: number): string {
  return String(value).padStart(2, "0");
}
