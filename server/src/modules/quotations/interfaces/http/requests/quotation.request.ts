import * as z from "zod";

export const uploadRequest = z.object({
  file: z
    .file()
    .min(1)
    .refine((file) => /\.xlsx$/i.test(file.name), "Expected an XLSX file"),
});

export const quotationRequest = z.object({ quotationId: z.uuid() });

export const listRequest = z.object({
  page: z.coerce.number<string>().int().min(1).default(1),
  pageSize: z.coerce.number<string>().int().min(1).max(100).default(20),
});

const REVIEWED_TEXT_MAX_LENGTH = 200;
const currencyCodes = new Set(Intl.supportedValuesOf("currency"));

const reviewedText = z.string().trim().min(1).max(REVIEWED_TEXT_MAX_LENGTH).nullable();

function hasChanges(changes: object) {
  return Object.values(changes).some((value) => value !== undefined);
}

export const scenarioRequest = quotationRequest.extend({ scenarioId: z.uuid() });

export const lineRequest = quotationRequest.extend({ lineId: z.uuid() });

export const quotationRevisionRequest = z.strictObject({ supplierName: reviewedText });

export const scenarioRevisionRequest = z
  .strictObject({
    currency: z
      .string()
      .refine((code) => currencyCodes.has(code), "Expected a three-letter ISO currency code")
      .nullable()
      .optional(),
    paymentTerms: reviewedText.optional(),
    leadTime: reviewedText.optional(),
  })
  .refine(hasChanges, "Expected at least one change");

export const lineRevisionRequest = z
  .strictObject({
    productVariantId: z.uuid().nullable().optional(),
    quantity: z
      .string()
      .regex(/^[1-9]\d{0,8}$/, "Expected a whole number above zero")
      .nullable()
      .optional(),
    unitPrice: z
      .string()
      .regex(/^\d{1,12}(?:\.\d{1,4})?$/, "Expected a price with up to 4 decimals")
      .refine((price) => Number(price) > 0, "Expected a price above zero")
      .nullable()
      .optional(),
    discountPercent: z
      .string()
      .regex(/^\d{1,2}(?:\.\d{1,4})?$/, "Expected a discount from 0 to below 100 percent")
      .nullable()
      .optional(),
  })
  .refine(hasChanges, "Expected at least one change");

export const confirmRequest = z.strictObject({ scenarioId: z.uuid() });
