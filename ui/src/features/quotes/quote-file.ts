export function checkQuoteFile(file: File): string | undefined {
  if (!/\.xlsx$/i.test(file.name)) {
    return `${file.name} isn’t an XLSX workbook. Choose a .xlsx file.`;
  }
  return undefined;
}
