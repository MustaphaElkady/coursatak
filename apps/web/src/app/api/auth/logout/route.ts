import { NextResponse } from 'next/server';
import { clearAuthCookies, getApiBaseUrl, readAuthCookies } from '@/lib/auth-cookies';

export async function POST() {
  const { accessToken } = await readAuthCookies();

  if (accessToken) {
    await fetch(`${getApiBaseUrl()}/auth/logout`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}` },
      cache: 'no-store',
    }).catch(() => undefined);
  }

  const res = NextResponse.json({ success: true, data: { loggedOut: true } });
  clearAuthCookies(res);
  return res;
}
