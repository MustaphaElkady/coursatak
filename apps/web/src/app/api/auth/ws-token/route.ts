import { NextResponse } from 'next/server';
import { readAuthCookies } from '@/lib/auth-cookies';

/**
 * Returns the short-lived access token to authenticated admin browser clients
 * strictly for establishing the Socket.IO /ws/security live alert connection.
 */
export async function GET() {
  const { accessToken, roles } = await readAuthCookies();
  if (!accessToken) {
    return NextResponse.json({ success: false }, { status: 401 });
  }
  return NextResponse.json({
    success: true,
    data: { token: accessToken, roles },
  });
}
