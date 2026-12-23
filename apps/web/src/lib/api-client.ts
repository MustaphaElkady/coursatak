import type { PaginatedResponse, SessionUser } from './types';

export class ApiClientError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly messageAr: string;
  public readonly details?: unknown;

  constructor(params: {
    status: number;
    code: string;
    message: string;
    messageAr?: string;
    details?: unknown;
  }) {
    super(params.message);
    this.status = params.status;
    this.code = params.code;
    this.messageAr = params.messageAr || params.message;
    this.details = params.details;
  }

  localized(locale: 'ar' | 'en'): string {
    return locale === 'ar' ? this.messageAr : this.message;
  }
}

async function parseEnvelope<T>(res: Response): Promise<{ data: T; meta: Record<string, unknown> }> {
  const body = await res.json().catch(() => null);
  if (!res.ok || !body || body.success === false) {
    const err = body?.error ?? {};
    throw new ApiClientError({
      status: res.status,
      code: err.code || 'REQUEST_FAILED',
      message: err.message || `Request failed with status ${res.status}`,
      messageAr: err.messageAr || err.message || 'تعذر تنفيذ الطلب',
      details: err.details,
    });
  }
  return { data: body.data as T, meta: (body.meta ?? {}) as Record<string, unknown> };
}

function buildQuery(params?: Record<string, string | number | boolean | undefined | null>): string {
  if (!params) return '';
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== '') {
      sp.set(k, String(v));
    }
  }
  const str = sp.toString();
  return str ? `?${str}` : '';
}

export async function apiGet<T>(
  path: string,
  params?: Record<string, string | number | boolean | undefined | null>,
): Promise<T> {
  const clean = path.replace(/^\//, '');
  const res = await fetch(`/api/proxy/${clean}${buildQuery(params)}`, {
    method: 'GET',
    credentials: 'include',
    cache: 'no-store',
  });
  const { data } = await parseEnvelope<T>(res);
  return data;
}

export async function apiGetPaginated<T>(
  path: string,
  params?: Record<string, string | number | boolean | undefined | null>,
): Promise<PaginatedResponse<T>> {
  const clean = path.replace(/^\//, '');
  const res = await fetch(`/api/proxy/${clean}${buildQuery(params)}`, {
    method: 'GET',
    credentials: 'include',
    cache: 'no-store',
  });
  const { data, meta } = await parseEnvelope<T[]>(res);
  return { data, meta: meta as PaginatedResponse<T>['meta'] };
}

export async function apiPost<T>(path: string, body?: unknown): Promise<T> {
  const clean = path.replace(/^\//, '');
  const res = await fetch(`/api/proxy/${clean}`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const { data } = await parseEnvelope<T>(res);
  return data;
}

export async function apiPatch<T>(path: string, body?: unknown): Promise<T> {
  const clean = path.replace(/^\//, '');
  const res = await fetch(`/api/proxy/${clean}`, {
    method: 'PATCH',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const { data } = await parseEnvelope<T>(res);
  return data;
}

export async function apiPut<T>(path: string, body?: unknown): Promise<T> {
  const clean = path.replace(/^\//, '');
  const res = await fetch(`/api/proxy/${clean}`, {
    method: 'PUT',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const { data } = await parseEnvelope<T>(res);
  return data;
}

export async function apiDelete<T>(path: string): Promise<T> {
  const clean = path.replace(/^\//, '');
  const res = await fetch(`/api/proxy/${clean}`, {
    method: 'DELETE',
    credentials: 'include',
  });
  const { data } = await parseEnvelope<T>(res);
  return data;
}

export async function authLogin(identifier: string, password: string): Promise<SessionUser> {
  const res = await fetch('/api/auth/login', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ identifier, password }),
  });
  const { data } = await parseEnvelope<{ user: SessionUser }>(res);
  return data.user;
}

export async function authLogout(): Promise<void> {
  await fetch('/api/auth/logout', { method: 'POST', credentials: 'include' });
}

export async function authFetchMe(): Promise<SessionUser> {
  const res = await fetch('/api/auth/me', {
    method: 'GET',
    credentials: 'include',
    cache: 'no-store',
  });
  const { data } = await parseEnvelope<SessionUser>(res);
  return data;
}
