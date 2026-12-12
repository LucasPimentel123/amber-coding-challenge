import * as z from "zod";
import { cellReferenceSchema } from "./cell-reference";

function extractedField<T extends z.ZodType>({ value }: { value: T }) {
  return z.object({ value, cells: z.array(cellReferenceSchema).min(1) }).nullable();
}

const text = extractedField({ value: z.string().min(1) });
const decimal = extractedField({ value: z.string().regex(/^-?\d+(?:\.\d+)?$/) });

const lineSchema = z.object({
  quotedSku: text,
  description: text,
  quantity: decimal,
  unitPrice: decimal,
  discountPercent: decimal,
  quotedTotal: decimal,
});

const scenarioSchema = z.object({
  label: text,
  currency: extractedField({ value: z.string().regex(/^[A-Z]{3}$/) }),
  paymentTerms: text,
  leadTime: text,
  quotedTotal: decimal,
  lines: z.array(lineSchema).min(1),
});

export const extractedQuotationSchema = z.object({
  supplierName: text,
  quotedOn: extractedField({ value: z.iso.date() }),
  scenarios: z.array(scenarioSchema),
});

export type ExtractedField = z.infer<typeof text>;
export type ExtractedLine = z.infer<typeof lineSchema>;
export type ExtractedScenario = z.infer<typeof scenarioSchema>;
export type ExtractedQuotation = z.infer<typeof extractedQuotationSchema>;
