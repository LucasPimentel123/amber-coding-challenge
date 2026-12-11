import { describe, expect, it } from "vitest";
import {
  listProductsRequest,
  PRODUCTS_PAGE_SIZE,
} from "../../../../../../../src/modules/catalog/interfaces/http/requests/list-products.request";

describe("listProductsRequest", () => {
  it("defaults to the first page and the default page size", () => {
    expect(listProductsRequest.parse({})).toEqual({
      page: 1,
      pageSize: PRODUCTS_PAGE_SIZE.default,
    });
  });

  it("coerces the query string numbers", () => {
    expect(listProductsRequest.parse({ page: "3", pageSize: "50" })).toEqual({
      page: 3,
      pageSize: 50,
    });
  });

  it.each([
    { page: "0" },
    { page: "1.5" },
    { page: "abc" },
    { pageSize: "0" },
    { pageSize: String(PRODUCTS_PAGE_SIZE.max + 1) },
  ])("rejects %o", (query) => {
    expect(listProductsRequest.safeParse(query).success).toBe(false);
  });
});
