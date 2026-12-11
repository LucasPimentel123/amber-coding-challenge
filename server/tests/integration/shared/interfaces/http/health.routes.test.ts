import { expect, it } from "vitest";
import app from "../../../../../src/app";

it("reports the database as up", async () => {
  const response = await app.request("/api/health");

  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ status: "ok", database: "up" });
});
