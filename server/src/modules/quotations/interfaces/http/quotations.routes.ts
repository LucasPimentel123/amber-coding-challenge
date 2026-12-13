import { zValidator } from "@hono/zod-validator";
import { Hono, type Context } from "hono";
import { bodyLimit } from "hono/body-limit";
import { errorResponse } from "../../../../shared/interfaces/http/error-response";
import { rejectInvalidRequest } from "../../../../shared/interfaces/http/validation";
import type { BrandScopeEnv } from "../../../catalog/interfaces/http/brand-scope.middleware";
import type ConfirmQuotationUseCase from "../../application/use-cases/confirm-quotation.usecase";
import type GetQuotationUseCase from "../../application/use-cases/get-quotation.usecase";
import type RetryQuotationUseCase from "../../application/use-cases/retry-quotation.usecase";
import type ReviseQuotationUseCase from "../../application/use-cases/revise-quotation.usecase";
import type UploadQuotationUseCase from "../../application/use-cases/upload-quotation.usecase";
import { formatMegabytes, WORKBOOK_LIMITS } from "../../domain/rules/workbook-limits";
import type { QuotationQueries } from "../../domain/repositories/quotation.repository.interface";
import {
  confirmRequest,
  lineRequest,
  lineRevisionRequest,
  listRequest,
  quotationRequest,
  quotationRevisionRequest,
  scenarioRequest,
  scenarioRevisionRequest,
  uploadRequest,
} from "./requests/quotation.request";

const MULTIPART_OVERHEAD = 64 * 1024;
const { maxFileBytes } = WORKBOOK_LIMITS;

interface QuotationRouteDependencies {
  upload: UploadQuotationUseCase;
  retry: RetryQuotationUseCase;
  queries: QuotationQueries;
  getQuotation: GetQuotationUseCase;
  revise: ReviseQuotationUseCase;
  confirm: ConfirmQuotationUseCase;
}

const validateId = zValidator("param", quotationRequest, rejectInvalidRequest);

export function quotationRoutes(dependencies: QuotationRouteDependencies) {
  return new Hono<BrandScopeEnv>()
    .basePath("/quotations")
    .route("/", intakeRoutes(dependencies))
    .route("/", queryRoutes(dependencies))
    .route("/", reviewRoutes(dependencies));
}

function intakeRoutes({ upload, retry }: QuotationRouteDependencies) {
  const limitUploadSize = bodyLimit({
    maxSize: maxFileBytes + MULTIPART_OVERHEAD,
    onError: uploadTooLarge,
  });
  const validateUpload = zValidator("form", uploadRequest, rejectInvalidRequest);

  return new Hono<BrandScopeEnv>()
    .post("/", limitUploadSize, validateUpload, async (c) => {
      const { file } = c.req.valid("form");
      if (file.size > maxFileBytes) return uploadTooLarge(c);

      const quotation = await upload.execute({
        brandId: c.var.brand.id,
        fileName: file.name,
        content: new Uint8Array(await file.arrayBuffer()),
      });
      const status = quotation.status === "processing" ? 202 : 200;
      return c.json({ data: quotation }, status);
    })
    .post("/:quotationId/retry", validateId, async (c) => {
      const quotation = await retry.execute({
        brandId: c.var.brand.id,
        id: c.req.valid("param").quotationId,
      });
      return c.json({ data: quotation }, 202);
    });
}

function uploadTooLarge(c: Context) {
  return c.json(
    errorResponse({
      code: "payload_too_large",
      message: `Upload too large. The workbook limit is ${formatMegabytes(maxFileBytes)}.`,
    }),
    413,
  );
}

function queryRoutes({ queries, getQuotation }: QuotationRouteDependencies) {
  const validateList = zValidator("query", listRequest, rejectInvalidRequest);

  return new Hono<BrandScopeEnv>()
    .get("/", validateList, async (c) => {
      const page = await queries.list({ brandId: c.var.brand.id, ...c.req.valid("query") });
      return c.json(page);
    })
    .get("/:quotationId", validateId, async (c) => {
      const quotation = await getQuotation.execute({
        brandId: c.var.brand.id,
        id: c.req.valid("param").quotationId,
      });
      return c.json({ data: quotation });
    });
}

function reviewRoutes({ revise, confirm }: QuotationRouteDependencies) {
  const validateQuotation = zValidator("json", quotationRevisionRequest, rejectInvalidRequest);
  const validateScenario = zValidator("json", scenarioRevisionRequest, rejectInvalidRequest);
  const validateLine = zValidator("json", lineRevisionRequest, rejectInvalidRequest);
  const validateConfirmation = zValidator("json", confirmRequest, rejectInvalidRequest);
  const validateScenarioParams = zValidator("param", scenarioRequest, rejectInvalidRequest);
  const validateLineParams = zValidator("param", lineRequest, rejectInvalidRequest);

  return new Hono<BrandScopeEnv>()
    .patch("/:quotationId", validateId, validateQuotation, async (c) => {
      const quotation = await revise.execute({
        brandId: c.var.brand.id,
        id: c.req.valid("param").quotationId,
        revision: { target: "quotation", ...c.req.valid("json") },
      });
      return c.json({ data: quotation });
    })
    .patch(
      "/:quotationId/scenarios/:scenarioId",
      validateScenarioParams,
      validateScenario,
      async (c) => {
        const { quotationId, scenarioId } = c.req.valid("param");
        const quotation = await revise.execute({
          brandId: c.var.brand.id,
          id: quotationId,
          revision: { target: "scenario", scenarioId, changes: c.req.valid("json") },
        });
        return c.json({ data: quotation });
      },
    )
    .patch("/:quotationId/lines/:lineId", validateLineParams, validateLine, async (c) => {
      const { quotationId, lineId } = c.req.valid("param");
      const quotation = await revise.execute({
        brandId: c.var.brand.id,
        id: quotationId,
        revision: { target: "line", lineId, changes: c.req.valid("json") },
      });
      return c.json({ data: quotation });
    })
    .post("/:quotationId/confirm", validateId, validateConfirmation, async (c) => {
      const quotation = await confirm.execute({
        brandId: c.var.brand.id,
        id: c.req.valid("param").quotationId,
        ...c.req.valid("json"),
      });
      return c.json({ data: quotation });
    });
}
