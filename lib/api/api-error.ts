export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export function isNetworkError(error: unknown): boolean {
  return error instanceof ApiError && error.status === 0;
}

/** Cached data remains usable after a failed connection, including during retries. */
export function hasQueryError(query: { error: unknown; data: unknown }): boolean {
  return query.error != null && (query.data === undefined || !isNetworkError(query.error));
}
