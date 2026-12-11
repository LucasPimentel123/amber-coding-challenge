import { QueryClient } from "@tanstack/react-query";

import { ApiError } from "@/lib/api/client";

const MAX_RETRIES = 2;
const DEFAULT_STALE_TIME_MS = 30_000;
const TRANSIENT_STATUSES = new Set([502, 503, 504]);

export function shouldRetry(failureCount: number, error: Error): boolean {
  const isTransient = !(error instanceof ApiError) || TRANSIENT_STATUSES.has(error.status);
  return isTransient && failureCount < MAX_RETRIES;
}

export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: { staleTime: DEFAULT_STALE_TIME_MS, retry: shouldRetry },
    },
  });
}
