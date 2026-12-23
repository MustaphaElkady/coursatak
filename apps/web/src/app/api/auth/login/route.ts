import { NextRequest, NextResponse } from 'next/server';
import { getApiBaseUrl, setAuthCookies } from '@/lib/auth-cookies';

const DASHBOARD_ROLES = new Set(['SUPER_ADMIN', 'ADMIN', 'INSTRUCTOR', 'ASSISTANT']);

export async function POST(req: NextRequest) {
  const body = await req.json();

  const upstream = await fetch(`${getApiBaseUrl()}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      identifier: body.identifier,
      password: body.password,
    }),
    cache: 'no-store',
  });

  const payload = await upstream.json();
  if (!upstream.ok || !payload.success) {
    return NextResponse.json(payload, { status: upstream.status });
  }

  const roles: string[] = payload.data?.user?.roles ?? [];
  const canAccessDashboard = roles.some((r) => DASHBOARD_ROLES.has(r));
  if (!canAccessDashboard) {
    return NextResponse.json(
      {
        success: false,
        error: {
          code: 'AUTH_FORBIDDEN_ROLE',
          message: 'Student accounts must sign in using the mobile app.',
          messageAr: 'حسابات الطلاب مخصصة لتطبيق الهاتف المحمول فقط.',
        },
      },
      { status: 403 },
    );
  }

  const res = NextResponse.json({
    success: true,
    data: { user: payload.data.user },
    meta: payload.meta,
  });

  setAuthCookies(res, {
    accessToken: payload.data.accessToken,
    refreshToken: payload.data.refreshToken,
    roles,
  });

  return res;
}
