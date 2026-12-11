export interface PageRequest {
  page: number;
  pageSize: number;
}

export interface Pagination extends PageRequest {
  total: number;
  totalPages: number;
}

export interface Page<T> {
  items: T[];
  pagination: Pagination;
}

export interface PageSlice<T> {
  items: T[];
  total: number;
}
