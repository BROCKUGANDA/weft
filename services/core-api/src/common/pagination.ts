import type { CorrelationId } from '@weft/shared-types';
import type { Paginated } from '@weft/shared-types';
import { WeftException } from './weft-error';

/**
 * Cursor pagination shared by every list endpoint.
 * Cursors are base64url JSON `{ a: <lastId> }`; identifiers are ULID-suffixed
 * so lexicographic id ordering is also chronological, which keeps the cursor
 * stable while rows are inserted concurrently.
 */
export interface PageRequest {
  cursor?: string;
  limit: number;
  search?: string;
  searchField?: string;
  order?: 'asc' | 'desc';
}

export interface PageResult<T> {
  items: T[];
  hasMore: boolean;
  nextCursor?: string;
}

export function encodeCursor(lastId: string): string {
  return Buffer.from(JSON.stringify({ a: lastId }), 'utf8').toString('base64url');
}

export function decodeCursor(cursor: string | undefined): string | undefined {
  if (!cursor) return undefined;
  try {
    const parsed = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8')) as { a?: unknown };
    if (typeof parsed.a === 'string' && parsed.a.length > 0) return parsed.a;
  } catch {
    throw WeftException.invalid('Malformed pagination cursor', 'WEFT-DATA-001');
  }
  throw WeftException.invalid('Malformed pagination cursor', 'WEFT-DATA-001');
}

/** Builds the canonical paginated envelope. */
export function paged<T>(items: T[], result: PageResult<T>, limit: number, correlationId: string): Paginated<T> & { correlationId: CorrelationId } {
  return {
    data: items,
    page: {
      ...(result.nextCursor ? { cursor: result.nextCursor } : {}),
      limit,
      hasMore: result.hasMore,
    },
    correlationId: correlationId as CorrelationId,
  };
}

/** Builds the canonical single-object envelope. */
export function ok<T>(data: T, correlationId: string): { data: T; correlationId: CorrelationId } {
  return { data, correlationId: correlationId as CorrelationId };
}

import { paginationQuerySchema } from '@weft/validation-schemas';

/** Parses a request query object through the shared pagination schema. */
export function pageFromRequest(query: unknown): PageRequest {
  const parsed = paginationQuerySchema.safeParse(query ?? {});
  if (!parsed.success) {
    throw WeftException.invalid('Invalid pagination query', 'WEFT-DATA-001', {
      issues: parsed.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
    });
  }
  return {
    cursor: parsed.data.cursor,
    limit: parsed.data.limit,
    search: parsed.data.search,
    order: parsed.data.order,
  };
}
