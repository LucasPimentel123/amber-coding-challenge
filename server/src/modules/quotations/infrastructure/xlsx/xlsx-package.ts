export type TextParts = Map<string, string>;

export interface WorksheetPart {
  name: string;
  path: string;
}

export const WORKBOOK_PART = "xl/workbook.xml";
const WORKBOOK_RELATIONSHIPS_PART = "xl/_rels/workbook.xml.rels";
const CONTENT_TYPES_PART = "[Content_Types].xml";
const WORKBOOK_PART_NAME = `/${WORKBOOK_PART}`;
const WORKBOOK_FOLDER_URL = "file:///xl/";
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
  return elements({ xml: parts.get(WORKBOOK_PART), name: "sheet" }).flatMap((sheet) => {
    const name = sheet.get("name");
    const path = targets.get(relationshipIdOf(sheet) ?? "");
    return name && path ? [{ name, path }] : [];
  });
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

function partPath(target: string): string {
  return decodeURIComponent(new URL(target, WORKBOOK_FOLDER_URL).pathname.slice(1));
}

function decodeXml(text: string): string {
  return text.replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (entity, code: string) => {
    if (code.startsWith("#x") || code.startsWith("#X")) {
      return String.fromCodePoint(Number.parseInt(code.slice(2), 16));
    }
    if (code.startsWith("#")) return String.fromCodePoint(Number.parseInt(code.slice(1), 10));
    return XML_ENTITIES[code] ?? entity;
  });
}
