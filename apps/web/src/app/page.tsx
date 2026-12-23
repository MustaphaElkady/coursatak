import { redirect } from 'next/navigation';
import { readAuthCookies } from '@/lib/auth-cookies';

export default async function HomePage() {
  const { accessToken, refreshToken, roles } = await readAuthCookies();
  if (!accessToken && !refreshToken) {
    redirect('/auth/login');
  }
  if (roles.includes('SUPER_ADMIN') || roles.includes('ADMIN')) {
    redirect('/admin');
  }
  if (roles.includes('INSTRUCTOR') || roles.includes('ASSISTANT')) {
    redirect('/instructor');
  }
  redirect('/auth/login');
}
