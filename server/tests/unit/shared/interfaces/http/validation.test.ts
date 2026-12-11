import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { expect, it } from "vitest";
import * as z from "zod";
import { rejectInvalidRequest } from "../../../../../src/shared/interfaces/http/validation";

const app = new Hono().get(
  "/items",
  zValidator("query", z.object({ page: z.coerce.number().int().min(1) }), rejectInvalidRequest),
  (c) => c.json({ page: c.req.valid("query").page }),
);

it("lets a valid request through", async () => {
  const response = await app.request("/items?page=2");

  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ page: 2 });
});

it("answers 400 with the error body naming the invalid field", async () => {
  const response = await app.request("/items?page=0");

  expect(response.status).toBe(400);
  const body = await response.json();
  expect(body.error.code).toBe("invalid_request");
  expect(body.error.message).toContain("page");
});
