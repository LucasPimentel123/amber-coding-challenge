import { strFromU8, unzipSync } from "fflate";
import * as XLSX from "xlsx";

export type FileContainer = "zip" | "compound" | "unknown";

export interface ZipIndex {
  entryNames: Set<string>;
  uncompressedBytes: number;
  xmlBytes: number;
  duplicateName: string | null;
}

const ZIP_SIGNATURE = [0x50, 0x4b, 0x03, 0x04];
const COMPOUND_FILE_SIGNATURE = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];
// Office stores a password-protected OOXML file as a compound file with these two streams.
const ENCRYPTED_PACKAGE_STREAMS = ["EncryptionInfo", "EncryptedPackage"];
// SheetJS finds the worksheets through the relationship parts, whatever their extension, so every
// part except the binary ones counts as XML it may parse.
const BINARY_PART = /\.(png|jpe?g|gif|bmp|tiff?|emf|wmf|bin)$/i;
// SheetJS finds a part by its name ignoring case and the direction of the slashes, so two such
// names could make it read a part other than the one checked. OPC forbids them anyway.
const BACKSLASH = /\\/g;

export function detectContainer(content: Uint8Array): FileContainer {
  if (startsWith({ content, signature: ZIP_SIGNATURE })) return "zip";
  if (startsWith({ content, signature: COMPOUND_FILE_SIGNATURE })) return "compound";
  return "unknown";
}

export function isEncryptedPackage(content: Uint8Array): boolean {
  const compoundFile: unknown = XLSX.CFB.read(content, { type: "array" });
  return ENCRYPTED_PACKAGE_STREAMS.every((stream) => XLSX.CFB.find(compoundFile, stream) != null);
}

// Reads only the central directory: the sizes are the ones each entry declares, nothing is inflated.
export function readZipIndex(content: Uint8Array): ZipIndex {
  const entryNames = new Set<string>();
  const comparableNames = new Set<string>();
  let uncompressedBytes = 0;
  let xmlBytes = 0;
  let duplicateName: string | null = null;
  unzipSync(content, {
    filter: (entry) => {
      const comparableName = entry.name.toLowerCase().replace(BACKSLASH, "/");
      if (comparableNames.has(comparableName)) duplicateName ??= entry.name;
      comparableNames.add(comparableName);
      entryNames.add(entry.name);
      uncompressedBytes += entry.originalSize;
      if (!BINARY_PART.test(entry.name)) xmlBytes += entry.originalSize;
      return false;
    },
  });
  return { entryNames, uncompressedBytes, xmlBytes, duplicateName };
}

export function readTextParts(content: Uint8Array): Map<string, string> {
  const parts = unzipSync(content, { filter: (entry) => !BINARY_PART.test(entry.name) });
  return new Map(Object.entries(parts).map(([name, bytes]) => [name, strFromU8(bytes)]));
}

function startsWith({ content, signature }: { content: Uint8Array; signature: number[] }): boolean {
  return signature.every((byte, index) => content[index] === byte);
}
