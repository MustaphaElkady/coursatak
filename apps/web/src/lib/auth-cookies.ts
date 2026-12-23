import { cookies } from 'next/headers';
import type { NextResponse } from 'next/server';

export const AUTH_COOKIES = {
  ACCESS: 'coursatak_access',
  REFRESH: 'coursatak_refresh',
  ROLES: 'coursatak_roles',
} as const;

export function getApiBaseUrl(): string {
  return (process.env.API_INTERNAL_URL || 'http://localhost:3000/api/v1').replace(/\/$/, '');
}

export function setAuthCookies(
  res: NextResponse,
  tokens: { accessToken: string; refreshToken: string; roles?: string[] },
) {
  const secure = process.env.NODE_ENV === 'production';

  res.cookies.set(AUTH_COOKIES.ACCESS, tokens.accessToken, {
    httpOnly: true,
    sameSite: 'lax',
    secure,
    path: '/',
    maxAge: 60 * 30,
  });

  res.cookies.set(AUTH_COOKIES.REFRESH, tokens.refreshToken, {
    httpOnly: true,
    sameSite: 'lax',
    secure,
    path: '/',
    maxAge: 60 * 60 * 24 * 30,
  });

  if (tokens.roles) {
    res.cookies.set(AUTH_COOKIES.ROLES, tokens.roles.join(','), {
      httpOnly: true,
      sameSite: 'lax',
      secure,
      path: '/',
      maxAge: 60 * 60 * 24 * 30,
    });
  }
}

export function clearAuthCookies(res: NextResponse) {
  for (const name of Object.values(AUTH_COOKIES)) {
    res.cookies.set(name, '', {
      httpOnly: true,
      sameSite: 'lax',
      path: '/',
      maxAge: 0,
    });
  }
}

export async function readAuthCookies() {
  const store = await cookies();
  return {
    accessToken: store.get(AUTH_COOKIES.ACCESS)?.value ?? null,
    refreshToken: store.get(AUTH_COOKIES.REFRESH)?.value ?? null,
    roles: (store.get(AUTH_COOKIES.ROLES)?.value ?? '')
      .split(',')
      .map((r) => r.trim())
      .filter(Boolean),
  };
}
