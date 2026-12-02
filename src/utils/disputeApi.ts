import type { DisputeState } from '../types/dispute';

export interface DisputeQueryOptions {
  readonly limit: number;
  readonly cursor?: string | null;
  readonly stateFilter: DisputeState | 'ALL';
  readonly searchTerm: string;
}

/**
 * Serializes server-side cursor pagination, state filter, and search parameters
 * for `GET /api/v1/disputes`.
 */
export function buildDisputeQueryParams(opts: DisputeQueryOptions): string {
  const params = new URLSearchParams();
  params.set('limit', String(opts.limit));
  if (opts.stateFilter !== 'ALL') {
    params.set('state', opts.stateFilter);
  }
  const trimmedSearch = opts.searchTerm.trim();
  if (trimmedSearch.length > 0) {
    params.set('q', trimmedSearch);
  }
  if (opts.cursor !== undefined && opts.cursor !== null && opts.cursor.length > 0) {
    params.set('cursor', opts.cursor);
  }
  return params.toString();
}

const SERVER_UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Checks whether an identifier is a canonical server UUID rather than a local fallback ID.
 */
export function isServerUuid(value: string): boolean {
  return SERVER_UUID_REGEX.test(value);
}
