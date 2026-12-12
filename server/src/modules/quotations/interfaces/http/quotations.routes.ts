import { zValidator } from "@hono/zod-validator";
import { Hono, type Context } from "hono";
import { bodyLimit } from "hono/body-limit";
import { errorResponse } from "../../../../shared/interfaces/http/error-response";
import { rejectInvalidRequest } from "../../../../shared/interfaces/http/validation";
import type { BrandScopeEnv } from "../../../catalog/interfaces/http/brand-scope.middleware";
import type RetryQuotationUseCase from "../../application/use-cases/retry-quotation.usecase";
import type UploadQuotationUseCase from "../../application/use-cases/upload-quotation.usecase";
import { formatMegabytes, WORKBOOK_LIMITS } from "../../domain/rules/workbook-limits";
import type { QuotationQueries } from "../../domain/repositories/quotation.repository.interface";
import { listRequest, quotationRequest, uploadRequest } from "./requests/quotation.request";

const MULTIPART_OVERHEAD = 64 * 1024;
const { maxFileBytes } = WORKBOOK_LIMITS;

function tooLarge(c: Context) {
  return c.json(
    errorResponse({
      code: "payload_too_large",
      message: `Upload too large. The workbook limit is ${formatMegabytes(maxFileBytes)}.`,
    }),
    413,
  );
}

export function quotationRoutes({
  upload,
  retry,
  queries,
}: {
  upload: UploadQuotationUseCase;
  retry: RetryQuotationUseCase;
  queries: QuotationQueries;
}) {
  const validateId = zValidator("param", quotationRequest, rejectInvalidRequest);
  return new Hono<BrandScopeEnv>()
    .post(
      "/quotations",
      bodyLimit({ maxSize: maxFileBytes + MULTIPART_OVERHEAD, onError: tooLarge }),
      zValidator("form", uploadRequest, rejectInvalidRequest),
      async (c) => {
        const { file } = c.req.valid("form");
        if (file.size > maxFileBytes) return tooLarge(c);
        const quotation = await upload.execute({
          brandId: c.var.brand.id,
          fileName: file.name,
          content: new Uint8Array(await file.arrayBuffer()),
        });
        return c.json({ data: quotation }, quotation.status === "processing" ? 202 : 200);
      },
    )
    .post("/quotations/:quotationId/retry", validateId, async (c) => {
      const data = await retry.execute({
        brandId: c.var.brand.id,
        id: c.req.valid("param").quotationId,
      });
      return c.json({ data }, 202);
    })
    .get("/quotations", zValidator("query", listRequest, rejectInvalidRequest), async (c) => {
      return c.json(await queries.list({ brandId: c.var.brand.id, ...c.req.valid("query") }));
    })
    .get("/quotations/:quotationId", validateId, async (c) => {
      const data = await queries.findById({
        brandId: c.var.brand.id,
        id: c.req.valid("param").quotationId,
      });
      return c.json({ data });
    });
}
