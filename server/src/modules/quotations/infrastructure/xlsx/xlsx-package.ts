import { corruptedFileError } from "./corrupted-file";

export type TextParts = Map<string, string>;

export interface WorksheetPart {
  name: string;
  xml: string;
}

export const WORKBOOK_PART = "xl/workbook.xml";
const WORKBOOK_RELATIONSHIPS_PART = "xl/_rels/workbook.xml.rels";
const CONTENT_TYPES_PART = "[Content_Types].xml";
const WORKBOOK_PART_NAME = `/${WORKBOOK_PART}`;
const WORKBOOK_FOLDER = "xl";
const SHEETJS_WORKBOOK_FOLDER = /\/?xl\//;
const MAX_CODE_POINT = 0x10ffff;
const ATTRIBUTE = /([\w.:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
const XML_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
};

export function workbookContentType(parts: TextParts): string | null {
  const overrides = elements({ xml: parts.get(CONTENT_TYPES_PART), name: "Override" });
  const workbook = overrides.find(
    (override) => override.get("PartName")?.toLowerCase() === WORKBOOK_PART_NAME,
  );
  return workbook?.get("ContentType")?.toLowerCase() ?? null;
}

// When a worksheet's relationship doesn't resolve, SheetJS reads the part at the worksheet's position
// instead, and it parses a part named .bin as XLSB. Requiring each worksheet to resolve to an XML
// part makes SheetJS read the part whose numbers were checked.
export function worksheetParts(parts: TextParts): WorksheetPart[] {
  const targets = new Map(
    elements({ xml: parts.get(WORKBOOK_RELATIONSHIPS_PART), name: "Relationship" }).flatMap(
      (relationship) => {
        const id = relationship.get("Id");
        const target = relationship.get("Target");
        return id && target ? [[id, partPath(target)] as const] : [];
      },
    ),
  );
  return elements({ xml: parts.get(WORKBOOK_PART), name: "sheet" }).map((sheet) =>
    worksheetPart({ sheet, targets, parts }),
  );
}

function worksheetPart({
  sheet,
  targets,
  parts,
}: {
  sheet: Map<string, string>;
  targets: Map<string, string>;
  parts: TextParts;
}): WorksheetPart {
  const name = sheet.get("name");
  if (!name) throw corruptedFileError({ detail: "a worksheet has no name" });
  const path = targets.get(relationshipIdOf(sheet) ?? "");
  if (!path) {
    throw corruptedFileError({ detail: `worksheet "${name}" isn't linked to its content` });
  }
  const xml = parts.get(path);
  if (xml === undefined) {
    throw corruptedFileError({ detail: `worksheet "${name}" has no content` });
  }
  return { name, xml };
}

function elements({ xml, name }: { xml: string | undefined; name: string }): Map<string, string>[] {
  if (!xml) return [];
  const tags = xml.matchAll(new RegExp(`<(?:[\\w.-]+:)?${name}\\b([^<>]*)>`, "g"));
  return [...tags].map(([, attributes = ""]) => attributesOf(attributes));
}

export function attributesOf(attributes: string): Map<string, string> {
  return new Map(
    [...attributes.matchAll(ATTRIBUTE)].map(([, key = "", doubleQuoted, singleQuoted]) => [
      key,
      decodeXml(doubleQuoted ?? singleQuoted ?? ""),
    ]),
  );
}

function relationshipIdOf(sheet: Map<string, string>): string | undefined {
  return [...sheet].find(([key]) => key.endsWith(":id"))?.[1];
}

// The path SheetJS 0.20 tries first. When the part is there, SheetJS reads that one.
function partPath(target: string): string {
  return `${WORKBOOK_FOLDER}/${target.replace(SHEETJS_WORKBOOK_FOLDER, "")}`;
}

function decodeXml(text: string): string {
  return text.replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (entity, code: string) => {
    if (!code.startsWith("#")) return XML_ENTITIES[code] ?? entity;
    const isHex = code.startsWith("#x") || code.startsWith("#X");
    const codePoint = Number.parseInt(code.slice(isHex ? 2 : 1), isHex ? 16 : 10);
    if (codePoint > MAX_CODE_POINT) {
      throw corruptedFileError({ detail: `"${entity}" is not a valid character` });
    }
    return String.fromCodePoint(codePoint);
  });
}
