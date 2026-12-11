import type { PageRequest, Pagination } from "../types/page";

export function pageOffset({ page, pageSize }: PageRequest): number {
  return (page - 1) * pageSize;
}

export function toPagination({ page, pageSize, total }: PageRequest & { total: number }): Pagination {
  return { page, pageSize, total, totalPages: Math.ceil(total / pageSize) };
}
