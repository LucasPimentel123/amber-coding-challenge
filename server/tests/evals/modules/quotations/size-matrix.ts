import * as XLSX from "xlsx";
import { type ExpectedQuotation, line } from "./expected";

const variants = [
  { size: "S", sku: "TEE-NVY-S", quantity: 120, price: 8 },
  { size: "M", sku: "TEE-NVY-M", quantity: 240, price: 8.5 },
  { size: "L", sku: "TEE-NVY-L", quantity: 160, price: 9 },
];

export function sizeMatrix({ rename = false, omitPrice = false } = {}) {
  const sheet = "Navy tee";
  const supplierName = "North Textiles";
  const currency = "USD";
  const paymentTerms = "Net 30";
  const leadTime = "45 days";
  const items = variants.map((item) => ({
    ...item,
    price: omitPrice && item.size === "M" ? null : item.price,
  }));
  const header = [
    ["Supplier", supplierName],
    ["Currency", currency],
    ["Payment terms", paymentTerms],
    ["Lead time", leadTime],
    ["Size", ...items.map((item) => item.size)],
  ];
  const data = [
    ...header,
    [rename ? "Product reference" : "SKU", ...items.map((item) => item.sku)],
    [rename ? "Pieces" : "Quantity", ...items.map((item) => item.quantity)],
    [rename ? "Price per piece" : "Unit price", ...items.map((item) => item.price)],
  ];
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(data), sheet);
  const lines = items.map(({ sku, quantity, price }, index) =>
    line(sku, quantity, price, null, null, XLSX.utils.encode_cell({ r: header.length, c: index + 1 })),
  );
  const expected: ExpectedQuotation = {
    supplierName,
    quotedOn: null,
    scenarios: [{ sheet, currency, paymentTerms, leadTime, quotedTotal: null, lines }],
  };
  return { expected, content: XLSX.write(book, { type: "buffer", bookType: "xlsx" }) as Buffer };
}
