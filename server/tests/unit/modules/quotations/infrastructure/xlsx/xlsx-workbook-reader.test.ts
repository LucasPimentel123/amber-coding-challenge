import { strToU8 } from "fflate";
import { describe, expect, it } from "vitest";
import * as XLSX from "xlsx";
import { WORKBOOK_LIMITS } from "../../../../../../src/modules/quotations/domain/rules/workbook-limits";
import type { Worksheet } from "../../../../../../src/modules/quotations/domain/types/workbook";
import XlsxWorkbookReader from "../../../../../../src/modules/quotations/infrastructure/xlsx/xlsx-workbook-reader";
import {
  buildCompoundFile,
  buildXlsx,
  buildZip,
  number,
  rewriteParts,
  text,
  withNamespacePrefix,
  type XlsxCell,
  type XlsxSheet,
  type XlsxWorkbook,
} from "../../../../__factories__/xlsx.factories";
import { unreadableFileThrownBy } from "../../../../support/thrown-by";

const reader = new XlsxWorkbookReader();
const CURRENCY = '"$"#,##0.00';

function readSheet(cells: XlsxCell[], workbook: Partial<XlsxWorkbook> = {}): Worksheet {
  const [worksheet] = reader.read({
    content: buildXlsx({ sheets: [{ name: "Quote", cells }], ...workbook }),
  }).worksheets;
  if (!worksheet) throw new Error("The workbook has no worksheet");
  return worksheet;
}

function readCell(cell: XlsxCell, workbook: Partial<XlsxWorkbook> = {}) {
  const [read] = readSheet([cell], workbook).cells;
  return read;
}

describe("XlsxWorkbookReader", () => {
  describe("cell values", () => {
    it("reads a shared string with its address and position", () => {
      expect(readCell(text("B17", "PHS001-OBS-XL"))).toEqual({
        kind: "string",
        value: "PHS001-OBS-XL",
        address: "B17",
        row: 17,
        column: 2,
        text: "PHS001-OBS-XL",
        numberFormat: null,
        formula: null,
      });
    });

    it("keeps the surrounding spaces and the language of a string", () => {
      expect(readCell(text("A5", "  币种：美元（USD ")).value).toBe("  币种：美元（USD ");
    });

    it("joins the runs of a rich text string", () => {
      expect(readCell(text("A1", ["Factory Name: ", "Prestige"])).value).toBe(
        "Factory Name: Prestige",
      );
    });

    it("reads an inline string", () => {
      expect(readCell({ ref: "A1", kind: "inlineString", text: "Lead Time" }).value).toBe(
        "Lead Time",
      );
    });

    it("reads a number without a format as General", () => {
      expect(readCell(number("C7", 60))).toMatchObject({
        kind: "number",
        value: 60,
        text: "60",
        numberFormat: null,
      });
    });

    it("keeps the stored number and shows it with its format", () => {
      expect(readCell(number("G20", 8.4499999999999993, "0.00"))).toMatchObject({
        kind: "number",
        value: 8.45,
        text: "8.45",
        numberFormat: "0.00",
      });
      expect(readCell(number("F18", 23987.999999999996, CURRENCY))).toMatchObject({
        value: 23987.999999999996,
        text: "$23,988.00",
        numberFormat: CURRENCY,
      });
    });

    it("reads a boolean", () => {
      expect(readCell({ ref: "A1", kind: "boolean", value: true })).toMatchObject({
        kind: "boolean",
        value: true,
        text: "TRUE",
      });
    });

    it("reads an error with the formula that produced it", () => {
      expect(
        readCell({
          ref: "D3",
          kind: "error",
          value: "#DIV/0!",
          formula: { kind: "normal", text: "B3/C3" },
        }),
      ).toMatchObject({ kind: "error", value: "#DIV/0!", text: "#DIV/0!", formula: "B3/C3" });
    });
  });

  describe("dates", () => {
    it("reads a number with a date format as an ISO date", () => {
      expect(readCell(number("B11", 46023, "m/d/yy"))).toMatchObject({
        kind: "date",
        value: "2026-01-01",
        text: "1/1/26",
        numberFormat: "m/d/yy",
      });
    });

    it("counts from 1904 when the workbook uses that date system", () => {
      expect(readCell(number("B11", 44561, "yyyy-mm-dd"), { date1904: true }).value).toBe(
        "2026-01-01",
      );
    });

    it("keeps the time of a date with time", () => {
      expect(readCell(number("A1", 46023.5, "yyyy-mm-dd hh:mm")).value).toBe("2026-01-01T12:00:00");
    });

    it("reads a time without a date as a time", () => {
      expect(readCell(number("A1", 0.75, "h:mm")).value).toBe("18:00:00");
    });

    it("reads the day the 1904 date system starts as a date, not a time", () => {
      expect(readCell(number("A1", 0, "yyyy-mm-dd"), { date1904: true })).toMatchObject({
        kind: "date",
        value: "1904-01-01",
        text: "1904-01-01",
      });
    });

    it("reads a time past a day as the time of day the format shows", () => {
      expect(readCell(number("A1", 1.5, "h:mm"))).toMatchObject({
        kind: "date",
        value: "12:00:00",
        text: "12:00",
      });
    });

    it("keeps a duration as its number of days", () => {
      expect(readCell(number("A1", 1.5, "[h]:mm"))).toMatchObject({
        kind: "number",
        value: 1.5,
        text: "36:00",
        numberFormat: "[h]:mm",
      });
    });

    it.each([-1, 1e9])("keeps %d as a number when no date can show it", (serial) => {
      expect(readCell(number("A1", serial, "yyyy-mm-dd"))).toMatchObject({
        kind: "number",
        value: serial,
        numberFormat: "yyyy-mm-dd",
      });
    });

    it("keeps the time of a date with time at midnight", () => {
      expect(readCell(number("A1", 46023, "yyyy-mm-dd hh:mm")).value).toBe("2026-01-01T00:00:00");
    });
  });

  describe("formulas", () => {
    it("keeps the formula next to its cached result", () => {
      expect(
        readCell({
          ref: "H17",
          kind: "number",
          value: 3960,
          numberFormat: CURRENCY,
          formula: { kind: "normal", text: "PRODUCT(F17,G17)" },
        }),
      ).toMatchObject({
        kind: "number",
        value: 3960,
        text: "$3,960.00",
        formula: "PRODUCT(F17,G17)",
      });
    });

    it("writes out a shared formula in every cell that uses it", () => {
      const worksheet = readSheet([
        {
          ref: "F9",
          kind: "number",
          value: 42750,
          formula: { kind: "sharedMaster", text: "C9*D9*(1-E9*0.01)", index: 0, range: "F9:F10" },
        },
        { ref: "F10", kind: "number", value: 27475, formula: { kind: "sharedChild", index: 0 } },
      ]);

      expect(
        worksheet.cells.map(({ address, value, formula }) => ({ address, value, formula })),
      ).toEqual([
        { address: "F9", value: 42750, formula: "C9*D9*(1-E9*0.01)" },
        { address: "F10", value: 27475, formula: "C10*D10*(1-E10*0.01)" },
      ]);
    });

    it("reads a formula that returns text", () => {
      expect(
        readCell({
          ref: "A1",
          kind: "formulaString",
          value: "Thai Textiles",
          formula: { kind: "normal", text: 'UPPER("Thai Textiles")' },
        }),
      ).toMatchObject({
        kind: "string",
        value: "Thai Textiles",
        formula: 'UPPER("Thai Textiles")',
      });
    });

    it("marks a formula with no cached result as missing", () => {
      expect(
        readCell({
          ref: "E32",
          kind: "formulaWithoutResult",
          formula: { kind: "normal", text: "SUM(E9:E31)" },
        }),
      ).toMatchObject({ kind: "missing", value: null, formula: "SUM(E9:E31)" });
    });
  });

  describe("numbers as written in the file", () => {
    const token = (value: string): XlsxCell => ({ ref: "B3", kind: "numericToken", token: value });

    it.each(["12x", "abc", "1,5", "12 34", "NaN", "Infinity", "0x1A"])(
      "rejects the numeric cell %j as corrupted, naming the cell",
      (value) => {
        const error = unreadableFileThrownBy(() => readCell(token(value)));

        expect(error.reason).toBe("corrupted");
        expect(error.message).toBe(
          `The file is damaged and can't be opened as a spreadsheet: cell Quote!B3 holds "${value}", which is not a number.`,
        );
      },
    );

    it("names the worksheet the malformed number is in", () => {
      const content = buildXlsx({
        sheets: [
          { name: "Quote 1", cells: [number("B3", 45)] },
          { name: "R&D <2>", cells: [number("A1", 1), token("12x")] },
        ],
      });

      expect(unreadableFileThrownBy(() => reader.read({ content })).message).toContain(
        'cell R&D <2>!B3 holds "12x"',
      );
    });

    it("shortens a long malformed value in the message", () => {
      expect(
        unreadableFileThrownBy(() => readCell(token(`12${"x".repeat(40)}`))).message,
      ).toContain(`holds "12${"x".repeat(18)}…"`);
    });

    it.each([
      { written: "42750", value: 42750 },
      { written: "8.4499999999999993", value: 8.45 },
      { written: "1E-3", value: 0.001 },
      { written: "2.5e+3", value: 2500 },
      { written: "-0", value: -0 },
      { written: ".5", value: 0.5 },
      { written: "+3", value: 3 },
      { written: " 12 ", value: 12 },
    ])("reads the number $written as Excel and other tools write it", ({ written, value }) => {
      expect(readCell(token(written))).toMatchObject({ kind: "number", value });
    });

    it("reads an empty cached result, as openpyxl writes it, as a missing formula result", () => {
      expect(
        readCell({
          ref: "E32",
          kind: "numericToken",
          token: "",
          formula: { kind: "normal", text: "SUM(E9:E31)" },
        }),
      ).toMatchObject({ kind: "missing", formula: "SUM(E9:E31)" });
    });

    it("doesn't check cells whose value isn't a number", () => {
      const worksheet = readSheet([
        text("A1", "12x"),
        { ref: "A2", kind: "inlineString", text: "12x" },
        { ref: "A3", kind: "formulaString", value: "12x", formula: { kind: "normal", text: "A1" } },
        { ref: "A4", kind: "error", value: "#N/A" },
        { ref: "A5", kind: "boolean", value: true },
      ]);

      expect(worksheet.cells.map(({ kind }) => kind)).toEqual([
        "string",
        "string",
        "string",
        "error",
        "boolean",
      ]);
    });

    it("rejects a number too large to hold as corrupted", () => {
      const error = unreadableFileThrownBy(() => readCell(token("1e999")));

      expect(error.reason).toBe("corrupted");
      expect(error.message).toContain("cell Quote!B3 holds a number out of range");
    });

    it("reads and checks a workbook written with a namespace prefix", () => {
      const valid = buildXlsx({ sheets: [{ name: "Quote", cells: [number("A1", 45)] }] });
      const malformed = buildXlsx({ sheets: [{ name: "Quote", cells: [token("12x")] }] });

      expect(
        reader.read({ content: withNamespacePrefix(valid, "x") }).worksheets[0]?.cells,
      ).toMatchObject([{ address: "A1", value: 45 }]);
      expect(
        unreadableFileThrownBy(() => reader.read({ content: withNamespacePrefix(malformed, "x") }))
          .reason,
      ).toBe("corrupted");
    });
  });

  describe("worksheet layout", () => {
    it("leaves out cells that only have a style", () => {
      const worksheet = readSheet([
        text("B10", "Date"),
        { ref: "B9", kind: "styleOnly", numberFormat: CURRENCY },
        { ref: "C9", kind: "styleOnly", numberFormat: CURRENCY },
      ]);

      expect(worksheet.cells.map(({ address }) => address)).toEqual(["B10"]);
    });

    it("lists the cells by row, then by column", () => {
      const worksheet = readSheet([
        number("C2", 1),
        number("A2", 2),
        number("B1", 3),
        number("AA1", 4),
      ]);

      expect(worksheet.cells.map(({ address }) => address)).toEqual(["B1", "AA1", "A2", "C2"]);
    });

    it("reads the merged ranges, with the value only in the first cell", () => {
      const content = buildXlsx({
        sheets: [
          { name: "Quote", cells: [text("B3", "Thai Textiles")], merges: ["B3:E3", "B8:H8"] },
        ],
      });

      const [worksheet] = reader.read({ content }).worksheets;

      expect(worksheet?.mergedRanges).toEqual(["B3:E3", "B8:H8"]);
      expect(worksheet?.cells.map(({ address }) => address)).toEqual(["B3"]);
    });

    it("reads the hidden rows and columns", () => {
      const content = buildXlsx({
        sheets: [
          { name: "Quote", cells: [text("A1", "SKU")], hiddenRows: [4, 7], hiddenColumns: [2, 5] },
        ],
      });

      expect(reader.read({ content }).worksheets[0]).toMatchObject({
        hiddenRows: [4, 7],
        hiddenColumns: [2, 5],
      });
    });

    it("reads every worksheet in order, with its visibility", () => {
      const content = buildXlsx({
        sheets: [
          { name: "Quote 1", cells: [text("A1", "one")] },
          { name: "Costs", state: "hidden", cells: [text("A1", "two")] },
          { name: "Macros", state: "veryHidden", cells: [] },
          { name: "Quote 2", cells: [text("A1", "three")] },
        ],
      });

      expect(
        reader.read({ content }).worksheets.map(({ name, visibility }) => ({ name, visibility })),
      ).toEqual([
        { name: "Quote 1", visibility: "visible" },
        { name: "Costs", visibility: "hidden" },
        { name: "Macros", visibility: "veryHidden" },
        { name: "Quote 2", visibility: "visible" },
      ]);
    });
  });

  describe("files it can't read", () => {
    const xlsx = buildXlsx({ sheets: [{ name: "Quote", cells: [text("A1", "SKU")] }] });

    it.each([
      { case: "a CSV file", content: strToU8("SKU,Qty\nOB006-ICB-S,1000\n") },
      { case: "an empty file", content: new Uint8Array() },
      { case: "a PDF file", content: strToU8("%PDF-1.7\n") },
    ])("rejects $case as not an XLSX", ({ content }) => {
      const error = unreadableFileThrownBy(() => reader.read({ content }));

      expect(error.reason).toBe("not_xlsx");
      expect(error.message).toBe(
        "The file is not an XLSX spreadsheet. Save it as an Excel Workbook (.xlsx) and upload it again.",
      );
    });

    it("rejects a ZIP archive that isn't a workbook", () => {
      const content = buildZip({ "word/document.xml": strToU8("<document/>") });

      const error = unreadableFileThrownBy(() => reader.read({ content }));

      expect(error.reason).toBe("not_xlsx");
      expect(error.message).toContain("ZIP archive but not an XLSX spreadsheet");
    });

    it("rejects a macro-enabled workbook", () => {
      const content = buildXlsx({
        sheets: [{ name: "Quote", cells: [text("A1", "SKU")] }],
        workbookContentType: "application/vnd.ms-excel.sheet.macroEnabled.main+xml",
      });

      const error = unreadableFileThrownBy(() => reader.read({ content }));

      expect(error.reason).toBe("not_xlsx");
      expect(error.message).toBe(
        "The file is a macro-enabled workbook (.xlsm). Save it as an Excel Workbook (.xlsx) and upload it again.",
      );
    });

    it("rejects a macro-enabled workbook written by SheetJS", () => {
      const book = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([["SKU", 1]]), "Quote");
      const content = new Uint8Array(XLSX.write(book, { bookType: "xlsm", type: "array" }));

      expect(unreadableFileThrownBy(() => reader.read({ content })).message).toContain(
        "macro-enabled workbook (.xlsm)",
      );
    });

    it("rejects an Excel template", () => {
      const content = buildXlsx({
        sheets: [{ name: "Quote", cells: [text("A1", "SKU")] }],
        workbookContentType:
          "application/vnd.openxmlformats-officedocument.spreadsheetml.template.main+xml",
      });

      expect(unreadableFileThrownBy(() => reader.read({ content })).reason).toBe("not_xlsx");
    });

    it("rejects a workbook whose part has no declared content type", () => {
      const content = rewriteParts(
        buildXlsx({ sheets: [{ name: "Quote", cells: [text("A1", "SKU")] }] }),
        ({ path, xml }) =>
          path === "[Content_Types].xml"
            ? xml.replace(/<Override PartName="\/xl\/workbook.xml"[^>]*\/>/, "")
            : xml,
      );

      expect(unreadableFileThrownBy(() => reader.read({ content })).reason).toBe("not_xlsx");
    });

    it("reads the content types whatever the order of their attributes", () => {
      const content = rewriteParts(
        buildXlsx({ sheets: [{ name: "Quote", cells: [text("A1", "SKU")] }] }),
        ({ path, xml }) =>
          path === "[Content_Types].xml"
            ? xml.replace(
                /<Override PartName="([^"]*)" ContentType="([^"]*)"\/>/g,
                "<Override ContentType='$2' PartName='$1'/>",
              )
            : xml,
      );

      expect(reader.read({ content }).worksheets[0]?.cells).toHaveLength(1);
    });

    it("rejects the old Excel format", () => {
      const error = unreadableFileThrownBy(() =>
        reader.read({ content: buildCompoundFile(["Workbook"]) }),
      );

      expect(error.reason).toBe("not_xlsx");
      expect(error.message).toContain("old Excel format (.xls)");
    });

    it("rejects a password-protected file", () => {
      const content = buildCompoundFile(["EncryptionInfo", "EncryptedPackage"]);

      const error = unreadableFileThrownBy(() => reader.read({ content }));

      expect(error.reason).toBe("password_protected");
      expect(error.message).toBe(
        "The file is password-protected. Remove the password and upload it again.",
      );
    });

    it("rejects a truncated file as corrupted", () => {
      const error = unreadableFileThrownBy(() =>
        reader.read({ content: xlsx.subarray(0, xlsx.length / 2) }),
      );

      expect(error.reason).toBe("corrupted");
      expect(error.message).toBe("The file is damaged and can't be opened as a spreadsheet.");
      expect(error.cause).toBeInstanceOf(Error);
    });

    it("rejects a workbook part that isn't a workbook as corrupted", () => {
      const content = rewriteParts(
        buildXlsx({ sheets: [{ name: "Quote", cells: [text("A1", "SKU")] }] }),
        ({ path, xml }) => (path === "xl/workbook.xml" ? "not a workbook" : xml),
      );

      expect(unreadableFileThrownBy(() => reader.read({ content })).reason).toBe("corrupted");
    });

    it("rejects a worksheet listed in the workbook without its content as corrupted", () => {
      const content = buildXlsx({
        sheets: [{ name: "Quote", cells: [text("A1", "SKU")] }],
        omitParts: ["xl/worksheets/sheet1.xml"],
      });

      const error = unreadableFileThrownBy(() => reader.read({ content }));

      expect(error.reason).toBe("corrupted");
      expect(error.message).toBe(
        'The file is damaged and can\'t be opened as a spreadsheet: worksheet "Quote" has no content.',
      );
    });

    describe("a worksheet SheetJS would read from a part other than the one checked", () => {
      const quote: XlsxSheet = {
        name: "Quote",
        cells: [{ ref: "A1", kind: "numericToken", token: "12x" }],
      };
      const rewritePart =
        (part: string, from: string, to: string) =>
        ({ path, xml }: { path: string; xml: string }) =>
          path === part ? xml.replace(from, to) : xml;

      it.each([
        {
          case: "without the workbook's relationships",
          content: buildXlsx({ sheets: [quote], omitParts: ["xl/_rels/workbook.xml.rels"] }),
        },
        {
          case: "whose relationship id doesn't resolve",
          content: rewriteParts(
            buildXlsx({ sheets: [quote] }),
            rewritePart("xl/workbook.xml", 'r:id="rId1"', 'r:id="rId9"'),
          ),
        },
      ] satisfies { case: string; content: Uint8Array }[])(
        "rejects a worksheet $case as corrupted, since SheetJS reads it by position",
        ({ content }) => {
          const error = unreadableFileThrownBy(() => reader.read({ content }));

          expect(error.reason).toBe("corrupted");
          expect(error.message).toBe(
            "The file is damaged and can't be opened as a spreadsheet: worksheet \"Quote\" isn't linked to its content.",
          );
        },
      );

      it.each([
        { case: "in a .bin part, which SheetJS parses as XLSB", target: "worksheets/sheet1.bin" },
        { case: "at a path SheetJS doesn't decode", target: "worksheets/sheet%31.xml" },
        { case: "at an invalid URI", target: "worksheets/sheet%.xml" },
      ])("rejects a worksheet $case as corrupted", ({ target }) => {
        const content = rewriteParts(
          buildXlsx({
            sheets: [quote],
            extraParts: {
              "xl/worksheets/sheet1.bin": strToU8("<worksheet><sheetData/></worksheet>"),
            },
          }),
          rewritePart("xl/_rels/workbook.xml.rels", "worksheets/sheet1.xml", target),
        );

        const error = unreadableFileThrownBy(() => reader.read({ content }));

        expect(error.reason).toBe("corrupted");
        expect(error.message).toBe(
          'The file is damaged and can\'t be opened as a spreadsheet: worksheet "Quote" has no content.',
        );
      });

      it("rejects two parts whose names differ only in case as corrupted", () => {
        const content = buildXlsx({
          sheets: [quote],
          extraParts: {
            "xl/worksheets/SHEET1.xml": strToU8("<worksheet><sheetData/></worksheet>"),
          },
        });

        const error = unreadableFileThrownBy(() => reader.read({ content }));

        expect(error.reason).toBe("corrupted");
        expect(error.message).toBe(
          'The file is damaged and can\'t be opened as a spreadsheet: more than one part is named "xl/worksheets/SHEET1.xml".',
        );
      });
    });

    it.each([
      { part: "xl/workbook.xml", from: 'name="Quote"', to: 'name="Quote&#xFFFFFFF;"' },
      {
        part: "[Content_Types].xml",
        from: 'PartName="/xl/workbook.xml"',
        to: 'PartName="/xl/workbook.xml&#xFFFFFFF;"',
      },
    ])("rejects an invalid character reference in $part as corrupted", ({ part, from, to }) => {
      const content = rewriteParts(xlsx, ({ path, xml }) =>
        path === part ? xml.replace(from, to) : xml,
      );

      const error = unreadableFileThrownBy(() => reader.read({ content }));

      expect(error.reason).toBe("corrupted");
      expect(error.message).toBe(
        'The file is damaged and can\'t be opened as a spreadsheet: "&#xFFFFFFF;" is not a valid character.',
      );
    });

    it("rejects a file over the size limit before opening it", () => {
      const content = new Uint8Array(WORKBOOK_LIMITS.maxFileBytes + 1);
      content.set(xlsx.subarray(0, 4));

      const error = unreadableFileThrownBy(() => reader.read({ content }));

      expect(error.reason).toBe("too_large");
      expect(error.message).toBe("The file is 10.1 MB; the limit is 10 MB.");
    });

    it("rejects a file that expands past the limit once opened", () => {
      const content = buildZip({
        "xl/workbook.xml": strToU8("<workbook/>"),
        "xl/media/image1.png": new Uint8Array(WORKBOOK_LIMITS.maxUncompressedBytes + 1),
      });

      const error = unreadableFileThrownBy(() => reader.read({ content }));

      expect(error.reason).toBe("too_large");
      expect(error.message).toBe("The spreadsheet takes 50.1 MB once opened; the limit is 50 MB.");
    });

    it.each(["xl/worksheets/sheet1.xml", "xl/sharedStrings.xml", "xl/data/sheet.dat"])(
      "rejects a file whose XML parts take more than the limit once opened (%s)",
      (part) => {
        const content = buildZip({
          "xl/workbook.xml": strToU8("<workbook/>"),
          [part]: new Uint8Array(WORKBOOK_LIMITS.maxXmlBytes + 1),
        });

        const error = unreadableFileThrownBy(() => reader.read({ content }));

        expect(error.reason).toBe("too_large");
        expect(error.message).toBe(
          "The spreadsheet's sheets and text take 5.1 MB once opened; the limit is 5 MB.",
        );
      },
    );

    it("doesn't count images and binary parts against the XML limit", () => {
      const content = buildXlsx({
        sheets: [{ name: "Quote", cells: [text("A1", "SKU")] }],
        extraParts: {
          "xl/media/logo.png": new Uint8Array(WORKBOOK_LIMITS.maxXmlBytes + 1),
          "xl/printerSettings/printerSettings1.bin": new Uint8Array(
            WORKBOOK_LIMITS.maxXmlBytes + 1,
          ),
        },
      });

      expect(reader.read({ content }).worksheets[0]?.cells).toHaveLength(1);
    });
  });
});
