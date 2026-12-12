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
