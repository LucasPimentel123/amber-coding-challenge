import { describe, expect, it } from "vitest";
import { pageOffset, toPagination } from "../../../../../src/shared/domain/rules/pagination";

describe("pageOffset", () => {
  it("starts the first page at the first item", () => {
    expect(pageOffset({ page: 1, pageSize: 25 })).toBe(0);
  });

  it("skips the items of the previous pages", () => {
    expect(pageOffset({ page: 3, pageSize: 25 })).toBe(50);
  });
});

describe("toPagination", () => {
  it("counts a partial last page as a page", () => {
    expect(toPagination({ page: 1, pageSize: 25, total: 51 })).toEqual({
      page: 1,
      pageSize: 25,
      total: 51,
      totalPages: 3,
    });
  });

  it("has no pages when there are no items", () => {
    expect(toPagination({ page: 1, pageSize: 25, total: 0 }).totalPages).toBe(0);
  });

  it("keeps a page past the last one as requested", () => {
    expect(toPagination({ page: 9, pageSize: 25, total: 30 })).toMatchObject({
      page: 9,
      totalPages: 2,
    });
  });
});
