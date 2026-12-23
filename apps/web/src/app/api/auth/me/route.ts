import { NextResponse } from 'next/server';
import { clearAuthCookies, getApiBaseUrl, readAuthCookies, setAuthCookies } from '@/lib/auth-cookies';

export async function GET() {
  const { accessToken, refreshToken } = await readAuthCookies();

  if (!accessToken && !refreshToken) {
    return NextResponse.json(
      {
        success: false,
        error: { code: 'AUTH_TOKEN_INVALID', message: 'Not authenticated', messageAr: 'غير مسجل الدخول' },
      },
      { status: 401 },
    );
  }

  let token = accessToken;
  let refreshedPair: { accessToken: string; refreshToken: string } | null = null;

  const fetchMe = (jwt: string) =>
    fetch(`${getApiBaseUrl()}/auth/me`, {
      headers: { Authorization: `Bearer ${jwt}` },
      cache: 'no-store',
    });

  let upstream = token ? await fetchMe(token) : null;

  if ((!upstream || upstream.status === 401) && refreshToken) {
    const refreshRes = await fetch(`${getApiBaseUrl()}/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken }),
      cache: 'no-store',
    });
    const refreshBody = await refreshRes.json().catch(() => null);
    if (refreshRes.ok && refreshBody?.success) {
      refreshedPair = {
        accessToken: refreshBody.data.accessToken,
        refreshToken: refreshBody.data.refreshToken,
      };
      token = refreshedPair.accessToken;
      upstream = await fetchMe(token);
    } else {
      const fail = NextResponse.json(
        {
          success: false,
          error: { code: 'AUTH_TOKEN_EXPIRED', message: 'Session expired', messageAr: 'انتهت الجلسة' },
        },
        { status: 401 },
      );
      clearAuthCookies(fail);
      return fail;
    }
  }

  if (!upstream) {
    return NextResponse.json({ success: false, error: { code: 'AUTH_TOKEN_INVALID' } }, { status: 401 });
  }

  const payload = await upstream.json();
  const res = NextResponse.json(payload, { status: upstream.status });

  if (upstream.ok && payload.success && refreshedPair) {
    setAuthCookies(res, {
      ...refreshedPair,
      roles: payload.data?.roles ?? [],
    });
  } else if (upstream.status === 401) {
    clearAuthCookies(res);
  }

  return res;
}
