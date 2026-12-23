import { NextRequest, NextResponse } from 'next/server';
import { AUTH_COOKIES } from '@/lib/auth-cookies';

function getRoleHome(roles: string[]): string {
  if (roles.includes('SUPER_ADMIN') || roles.includes('ADMIN')) {
    return '/admin';
  }
  if (roles.includes('INSTRUCTOR') || roles.includes('ASSISTANT')) {
    return '/instructor';
  }
  return '/auth/login';
}

export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;

  if (
    pathname.startsWith('/api') ||
    pathname.startsWith('/_next') ||
    pathname.startsWith('/favicon')
  ) {
    return NextResponse.next();
  }

  const hasSession = Boolean(
    req.cookies.get(AUTH_COOKIES.ACCESS)?.value || req.cookies.get(AUTH_COOKIES.REFRESH)?.value,
  );
  const roles = (req.cookies.get(AUTH_COOKIES.ROLES)?.value ?? '')
    .split(',')
    .map((r) => r.trim())
    .filter(Boolean);

  if (pathname === '/') {
    const dest = hasSession ? getRoleHome(roles) : '/auth/login';
    return NextResponse.redirect(new URL(dest, req.url));
  }

  if (pathname.startsWith('/auth/login')) {
    if (hasSession && roles.length > 0) {
      return NextResponse.redirect(new URL(getRoleHome(roles), req.url));
    }
    return NextResponse.next();
  }

  if (!hasSession) {
    const loginUrl = new URL('/auth/login', req.url);
    loginUrl.searchParams.set('next', pathname);
    return NextResponse.redirect(loginUrl);
  }

  const isAdmin = roles.includes('SUPER_ADMIN') || roles.includes('ADMIN');
  const isInstructorOrAssistant = roles.includes('INSTRUCTOR') || roles.includes('ASSISTANT');

  if (pathname.startsWith('/admin') && !isAdmin) {
    return NextResponse.redirect(new URL(getRoleHome(roles), req.url));
  }

  if (pathname.startsWith('/instructor') && !isInstructorOrAssistant && !isAdmin) {
    return NextResponse.redirect(new URL('/auth/login', req.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/', '/auth/:path*', '/admin/:path*', '/instructor/:path*'],
};
