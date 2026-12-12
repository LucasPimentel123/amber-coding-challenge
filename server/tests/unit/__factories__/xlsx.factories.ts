import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import * as XLSX from "xlsx";
import { parseCellAddress } from "../../../src/modules/quotations/domain/rules/cell-address";

export type XlsxCell =
  | { ref: string; kind: "sharedString"; text: string | string[]; numberFormat?: string }
  | { ref: string; kind: "inlineString"; text: string }
  | { ref: string; kind: "number"; value: number; numberFormat?: string; formula?: XlsxFormula }
  | { ref: string; kind: "numericToken"; token: string; formula?: XlsxFormula }
  | { ref: string; kind: "boolean"; value: boolean }
  | { ref: string; kind: "error"; value: string; formula?: XlsxFormula }
  | { ref: string; kind: "formulaString"; value: string; formula: XlsxFormula }
  | { ref: string; kind: "formulaWithoutResult"; formula: XlsxFormula }
  | { ref: string; kind: "styleOnly"; numberFormat: string };

export type XlsxFormula =
  | { kind: "normal"; text: string }
  | { kind: "sharedMaster"; text: string; index: number; range: string }
  | { kind: "sharedChild"; index: number };

export interface XlsxSheet {
  name: string;
  state?: "hidden" | "veryHidden";
  cells: XlsxCell[];
  merges?: string[];
  hiddenRows?: number[];
  hiddenColumns?: number[];
}

export interface XlsxWorkbook {
  sheets: XlsxSheet[];
  date1904?: boolean;
  extraParts?: Record<string, Uint8Array>;
  omitParts?: string[];
  workbookContentType?: string;
}

export const text = (ref: string, value: string | string[]): XlsxCell => ({
  ref,
  kind: "sharedString",
  text: value,
});

export const number = (ref: string, value: number, numberFormat?: string): XlsxCell => ({
  ref,
  kind: "number",
  value,
  numberFormat,
});

const FIRST_CUSTOM_FORMAT_ID = 164;
const XLSX_WORKBOOK_CONTENT_TYPE =
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml";
const MAIN_NAMESPACE = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const RELATIONSHIPS_NAMESPACE =
  "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const PACKAGE_RELATIONSHIPS_NAMESPACE =
  "http://schemas.openxmlformats.org/package/2006/relationships";
const RELATIONSHIP_TYPE = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const TEXT_PART = /\.(xml|rels)$/;
const XML_DECLARATION = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';

export function buildXlsx(workbook: XlsxWorkbook): Uint8Array {
  const sharedStrings = collectSharedStrings(workbook);
  const formats = collectNumberFormats(workbook);
  const files: Record<string, string> = {
    "[Content_Types].xml": contentTypes(workbook),
    "_rels/.rels": packageRelationships(),
    "xl/workbook.xml": workbookXml(workbook),
    "xl/_rels/workbook.xml.rels": workbookRelationships(workbook),
    "xl/styles.xml": stylesXml(formats),
    "xl/sharedStrings.xml": sharedStringsXml(sharedStrings),
  };
  workbook.sheets.forEach((sheet, index) => {
    files[`xl/worksheets/sheet${index + 1}.xml`] = worksheetXml({ sheet, sharedStrings, formats });
  });
  for (const part of workbook.omitParts ?? []) delete files[part];
  return zipSync({
    ...Object.fromEntries(Object.entries(files).map(([path, xml]) => [path, strToU8(xml)])),
    ...workbook.extraParts,
  });
}

export function rewriteParts(
  content: Uint8Array,
  rewrite: (part: { path: string; xml: string }) => string,
): Uint8Array {
  const parts = unzipSync(content);
  return zipSync(
    Object.fromEntries(
      Object.entries(parts).map(([path, bytes]) => [
        path,
        TEXT_PART.test(path) ? strToU8(rewrite({ path, xml: strFromU8(bytes) })) : bytes,
      ]),
    ),
  );
}

export function withNamespacePrefix(content: Uint8Array, prefix: string): Uint8Array {
  return rewriteParts(content, ({ path, xml }) =>
    path === "xl/workbook.xml" || path.startsWith("xl/worksheets/")
      ? xml
          .replace(/<(\/?)(?![?!])([A-Za-z][\w.-]*)(?=[\s>/])/g, `<$1${prefix}:$2`)
          .replace(`xmlns="${MAIN_NAMESPACE}"`, `xmlns:${prefix}="${MAIN_NAMESPACE}"`)
      : xml,
  );
}

export function buildZip(files: Record<string, Uint8Array>): Uint8Array {
  return zipSync(files);
}

export function buildCompoundFile(streams: string[]): Uint8Array {
  const compoundFile: unknown = XLSX.CFB.utils.cfb_new();
  for (const stream of streams)
    XLSX.CFB.utils.cfb_add(compoundFile, `/${stream}`, new Uint8Array(16));
  const written: unknown = XLSX.CFB.write(compoundFile, { type: "buffer" });
  if (!(written instanceof Uint8Array)) throw new Error("CFB.write did not return bytes");
  return new Uint8Array(written);
}

function escapeXml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function sharedStringKey(value: string | string[]): string {
  return JSON.stringify(value);
}

function collectSharedStrings(
  workbook: XlsxWorkbook,
): Map<string, { index: number; value: string | string[] }> {
  const strings = new Map<string, { index: number; value: string | string[] }>();
  for (const sheet of workbook.sheets) {
    for (const cell of sheet.cells) {
      if (cell.kind !== "sharedString") continue;
      const key = sharedStringKey(cell.text);
      if (!strings.has(key)) strings.set(key, { index: strings.size, value: cell.text });
    }
  }
  return strings;
}

function numberFormatOf(cell: XlsxCell): string | undefined {
  return "numberFormat" in cell ? cell.numberFormat : undefined;
}

function collectNumberFormats(workbook: XlsxWorkbook): string[] {
  const formats = new Set<string>();
  for (const sheet of workbook.sheets) {
    for (const cell of sheet.cells) {
      const format = numberFormatOf(cell);
      if (format) formats.add(format);
    }
  }
  return [...formats];
}

function contentTypes(workbook: XlsxWorkbook): string {
  const sheets = workbook.sheets
    .map(
      (_, index) =>
        `<Override PartName="/xl/worksheets/sheet${index + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`,
    )
    .join("");
  return `${XML_DECLARATION}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${workbook.workbookContentType ?? XLSX_WORKBOOK_CONTENT_TYPE}"/>${sheets}<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/><Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/></Types>`;
}

function packageRelationships(): string {
  return `${XML_DECLARATION}<Relationships xmlns="${PACKAGE_RELATIONSHIPS_NAMESPACE}"><Relationship Id="rId1" Type="${RELATIONSHIP_TYPE}/officeDocument" Target="xl/workbook.xml"/></Relationships>`;
}

function workbookXml(workbook: XlsxWorkbook): string {
  const properties = workbook.date1904 ? '<workbookPr date1904="1"/>' : "<workbookPr/>";
  const sheets = workbook.sheets
    .map((sheet, index) => {
      const state = sheet.state ? ` state="${sheet.state}"` : "";
      return `<sheet name="${escapeXml(sheet.name)}" sheetId="${index + 1}"${state} r:id="rId${index + 1}"/>`;
    })
    .join("");
  return `${XML_DECLARATION}<workbook xmlns="${MAIN_NAMESPACE}" xmlns:r="${RELATIONSHIPS_NAMESPACE}">${properties}<sheets>${sheets}</sheets></workbook>`;
}

function workbookRelationships(workbook: XlsxWorkbook): string {
  const sheets = workbook.sheets
    .map(
      (_, index) =>
        `<Relationship Id="rId${index + 1}" Type="${RELATIONSHIP_TYPE}/worksheet" Target="worksheets/sheet${index + 1}.xml"/>`,
    )
    .join("");
  const next = workbook.sheets.length + 1;
  return `${XML_DECLARATION}<Relationships xmlns="${PACKAGE_RELATIONSHIPS_NAMESPACE}">${sheets}<Relationship Id="rId${next}" Type="${RELATIONSHIP_TYPE}/styles" Target="styles.xml"/><Relationship Id="rId${next + 1}" Type="${RELATIONSHIP_TYPE}/sharedStrings" Target="sharedStrings.xml"/></Relationships>`;
}

function stylesXml(formats: string[]): string {
  const numberFormats = formats
    .map(
      (format, index) =>
        `<numFmt numFmtId="${FIRST_CUSTOM_FORMAT_ID + index}" formatCode="${escapeXml(format)}"/>`,
    )
    .join("");
  const cellFormats = formats
    .map(
      (_, index) =>
        `<xf numFmtId="${FIRST_CUSTOM_FORMAT_ID + index}" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>`,
    )
    .join("");
  return `${XML_DECLARATION}<styleSheet xmlns="${MAIN_NAMESPACE}"><numFmts count="${formats.length}">${numberFormats}</numFmts><fonts count="1"><font><sz val="11"/><name val="Calibri"/></font></fonts><fills count="1"><fill><patternFill patternType="none"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="${formats.length + 1}"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>${cellFormats}</cellXfs></styleSheet>`;
}

function sharedStringsXml(
  strings: Map<string, { index: number; value: string | string[] }>,
): string {
  const items = [...strings.values()]
    .map(({ value }) =>
      Array.isArray(value)
        ? `<si>${value.map((run) => `<r><t xml:space="preserve">${escapeXml(run)}</t></r>`).join("")}</si>`
        : `<si><t xml:space="preserve">${escapeXml(value)}</t></si>`,
    )
    .join("");
  return `${XML_DECLARATION}<sst xmlns="${MAIN_NAMESPACE}" count="${strings.size}" uniqueCount="${strings.size}">${items}</sst>`;
}

function worksheetXml({
  sheet,
  sharedStrings,
  formats,
}: {
  sheet: XlsxSheet;
  sharedStrings: Map<string, { index: number; value: string | string[] }>;
  formats: string[];
}): string {
  const hiddenRows = new Set(sheet.hiddenRows ?? []);
  const cellsByRow = new Map<number, XlsxCell[]>();
  for (const cell of sheet.cells) {
    const position = parseCellAddress(cell.ref);
    if (!position) throw new Error(`Invalid cell reference in fixture: ${cell.ref}`);
    cellsByRow.set(position.row, [...(cellsByRow.get(position.row) ?? []), cell]);
  }
  const rowNumbers = [...new Set([...cellsByRow.keys(), ...hiddenRows])].sort((a, b) => a - b);
  const rows = rowNumbers
    .map((row) => {
      const hidden = hiddenRows.has(row) ? ' hidden="1"' : "";
      const cells = (cellsByRow.get(row) ?? [])
        .map((cell) => cellXml({ cell, sharedStrings, formats }))
        .join("");
      return `<row r="${row}"${hidden}>${cells}</row>`;
    })
    .join("");
  const columns = (sheet.hiddenColumns ?? [])
    .map((column) => `<col min="${column}" max="${column}" width="9" hidden="1"/>`)
    .join("");
  const cols = columns ? `<cols>${columns}</cols>` : "";
  const merges = sheet.merges?.length
    ? `<mergeCells count="${sheet.merges.length}">${sheet.merges.map((range) => `<mergeCell ref="${range}"/>`).join("")}</mergeCells>`
    : "";
  return `${XML_DECLARATION}<worksheet xmlns="${MAIN_NAMESPACE}" xmlns:r="${RELATIONSHIPS_NAMESPACE}">${cols}<sheetData>${rows}</sheetData>${merges}</worksheet>`;
}

function formulaXml(formula: XlsxFormula | undefined): string {
  if (!formula) return "";
  switch (formula.kind) {
    case "normal":
      return `<f>${escapeXml(formula.text)}</f>`;
    case "sharedMaster":
      return `<f t="shared" ref="${formula.range}" si="${formula.index}">${escapeXml(formula.text)}</f>`;
    case "sharedChild":
      return `<f t="shared" si="${formula.index}"/>`;
    default: {
      const _exhaustive: never = formula;
      return _exhaustive;
    }
  }
}

function cellXml({
  cell,
  sharedStrings,
  formats,
}: {
  cell: XlsxCell;
  sharedStrings: Map<string, { index: number; value: string | string[] }>;
  formats: string[];
}): string {
  const format = numberFormatOf(cell);
  const style = format ? ` s="${formats.indexOf(format) + 1}"` : "";
  const open = (type?: string) => `<c r="${cell.ref}"${style}${type ? ` t="${type}"` : ""}>`;
  switch (cell.kind) {
    case "sharedString": {
      const entry = sharedStrings.get(sharedStringKey(cell.text));
      if (!entry) throw new Error(`Missing shared string for ${cell.ref}`);
      return `${open("s")}<v>${entry.index}</v></c>`;
    }
    case "inlineString":
      return `${open("inlineStr")}<is><t>${escapeXml(cell.text)}</t></is></c>`;
    case "number":
      return `${open()}${formulaXml(cell.formula)}<v>${cell.value}</v></c>`;
    case "numericToken":
      return `${open()}${formulaXml(cell.formula)}<v>${escapeXml(cell.token)}</v></c>`;
    case "boolean":
      return `${open("b")}<v>${cell.value ? 1 : 0}</v></c>`;
    case "error":
      return `${open("e")}${formulaXml(cell.formula)}<v>${escapeXml(cell.value)}</v></c>`;
    case "formulaString":
      return `${open("str")}${formulaXml(cell.formula)}<v>${escapeXml(cell.value)}</v></c>`;
    case "formulaWithoutResult":
      return `${open()}${formulaXml(cell.formula)}</c>`;
    case "styleOnly":
      return `<c r="${cell.ref}"${style}/>`;
    default: {
      const _exhaustive: never = cell;
      return _exhaustive;
    }
  }
}
