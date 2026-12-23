import { CursorPaginationMeta, PagePaginationMeta } from '@coursatak/shared-types';
import { DEFAULT_PAGE_LIMIT, MAX_PAGE_LIMIT } from '@coursatak/validation';

export interface DecodedCursor {
  createdAt: Date;
  id: string;
}

export function clampLimit(limit?: number): number {
  if (!limit || Number.isNaN(limit)) {
    return DEFAULT_PAGE_LIMIT;
  }
  return Math.max(1, Math.min(MAX_PAGE_LIMIT, Math.floor(limit)));
}

export function encodeCursor(createdAt: Date, id: string): string {
  return Buffer.from(`${createdAt.toISOString()}|${id}`, 'utf8').toString('base64url');
}

export function decodeCursor(cursor?: string): DecodedCursor | null {
  if (!cursor) {
    return null;
  }
  try {
    const raw = Buffer.from(cursor, 'base64url').toString('utf8');
    const [iso, id] = raw.split('|');
    if (!iso || !id) {
      return null;
    }
    const createdAt = new Date(iso);
    if (Number.isNaN(createdAt.getTime())) {
      return null;
    }
    return { createdAt, id };
  } catch {
    return null;
  }
}

export function buildCursorMeta<T extends { createdAt: Date; id: string }>(
  items: T[],
  limit: number,
): { items: T[]; pagination: CursorPaginationMeta } {
  const hasMore = items.length > limit;
  const sliced = hasMore ? items.slice(0, limit) : items;
  const last = sliced[sliced.length - 1];
  return {
    items: sliced,
    pagination: {
      mode: 'cursor',
      limit,
      hasMore,
      nextCursor: hasMore && last ? encodeCursor(last.createdAt, last.id) : null,
    },
  };
}

export function buildPageMeta(page: number, limit: number, total: number): PagePaginationMeta {
  const safePage = Math.max(1, Math.floor(page || 1));
  const safeLimit = clampLimit(limit);
  return {
    mode: 'page',
    page: safePage,
    limit: safeLimit,
    total,
    totalPages: Math.max(1, Math.ceil(total / safeLimit)),
  };
}
