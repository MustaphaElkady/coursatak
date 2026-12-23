import { NextRequest, NextResponse } from 'next/server';
import { clearAuthCookies, getApiBaseUrl, readAuthCookies, setAuthCookies } from '@/lib/auth-cookies';

async function forwardProxy(req: NextRequest, paramsPromise: Promise<{ path: string[] }>) {
  const { path } = await paramsPromise;
  const { accessToken, refreshToken } = await readAuthCookies();

  const targetPath = path.join('/');
  const search = req.nextUrl.search || '';
  const targetUrl = `${getApiBaseUrl()}/${targetPath}${search}`;

  const rawBody = req.method !== 'GET' && req.method !== 'HEAD' ? await req.text() : undefined;
  const contentType = req.headers.get('content-type') || 'application/json';

  const sendUpstream = (token: string | null) =>
    fetch(targetUrl, {
      method: req.method,
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(rawBody ? { 'Content-Type': contentType } : {}),
        ...(req.headers.get('accept-language')
          ? { 'Accept-Language': req.headers.get('accept-language')! }
          : {}),
      },
      ...(rawBody ? { body: rawBody } : {}),
      cache: 'no-store',
    });

  let upstream = await sendUpstream(accessToken);
  let refreshedTokens: { accessToken: string; refreshToken: string } | null = null;

  if (upstream.status === 401 && refreshToken) {
    const refreshRes = await fetch(`${getApiBaseUrl()}/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken }),
      cache: 'no-store',
    });
    const refreshJson = await refreshRes.json().catch(() => null);
    if (refreshRes.ok && refreshJson?.success) {
      refreshedTokens = {
        accessToken: refreshJson.data.accessToken,
        refreshToken: refreshJson.data.refreshToken,
      };
      upstream = await sendUpstream(refreshedTokens.accessToken);
    } else {
      const expired = NextResponse.json(
        {
          success: false,
          error: {
            code: 'AUTH_TOKEN_EXPIRED',
            message: 'Session expired. Please sign in again.',
            messageAr: 'انتهت صلاحية الجلسة. يرجى تسجيل الدخول مجدداً.',
          },
        },
        { status: 401 },
      );
      clearAuthCookies(expired);
      return expired;
    }
  }

  const text = await upstream.text();
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    json = { success: upstream.ok, data: text };
  }

  const response = NextResponse.json(json, { status: upstream.status });
  if (refreshedTokens) {
    setAuthCookies(response, refreshedTokens);
  }
  return response;
}

export async function GET(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  return forwardProxy(req, ctx.params);
}
export async function POST(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  return forwardProxy(req, ctx.params);
}
export async function PATCH(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  return forwardProxy(req, ctx.params);
}
export async function PUT(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  return forwardProxy(req, ctx.params);
}
export async function DELETE(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  return forwardProxy(req, ctx.params);
}
