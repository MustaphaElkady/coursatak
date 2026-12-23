'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import {
  Activity,
  BellRing,
  BookOpen,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  FileClock,
  FlaskConical,
  Globe,
  GraduationCap,
  LayoutDashboard,
  LogOut,
  Menu,
  Settings,
  ShieldAlert,
  Smartphone,
  UploadCloud,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { apiGetPaginated, authFetchMe, authLogout } from '@/lib/api-client';
import type { SecurityAlertItem, SessionUser } from '@/lib/types';
import { useLocale } from '@/localization/locale-context';
import { useSecurityAlertsSocket } from '@/features/security_alerts/use-security-socket';
import { Badge, Button } from '@/components/ui/primitives';
import { cn } from '@/components/ui/cn';

interface NavItem {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: number;
  dangerBadge?: boolean;
  superAdminOnly?: boolean;
}

export function DashboardShell({
  portal,
  children,
}: {
  portal: 'admin' | 'instructor';
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { locale, dir, t, toggleLocale, roleLabel } = useLocale();
  const [mobileOpen, setMobileOpen] = useState(false);

  const meQuery = useQuery<SessionUser>({
    queryKey: ['auth-me'],
    queryFn: authFetchMe,
    retry: false,
  });

  const user = meQuery.data;
  const isSuperAdmin = user?.roles.includes('SUPER_ADMIN' as never) ?? false;
  const isAdmin =
    isSuperAdmin || (user?.roles.includes('ADMIN' as never) ?? false);

  const { connected: wsConnected, liveOpenCount } = useSecurityAlertsSocket(
    portal === 'admin' && isAdmin,
  );

  const openAlertsQuery = useQuery({
    queryKey: ['security-alerts', 'open-count'],
    queryFn: () =>
      apiGetPaginated<SecurityAlertItem>('security-alerts', { status: 'OPEN', limit: 1 }),
    enabled: portal === 'admin' && isAdmin,
    refetchInterval: 30_000,
  });

  const openAlertsCount = liveOpenCount ?? openAlertsQuery.data?.meta?.openCount ?? 0;

  const adminNav: NavItem[] = [
    { href: '/admin', label: t.nav.overview, icon: LayoutDashboard },
    { href: '/admin/approvals', label: t.nav.approvals, icon: CheckSquare },
    { href: '/admin/students', label: t.nav.students, icon: GraduationCap },
    {
      href: '/admin/security-alerts',
      label: t.nav.securityAlerts,
      icon: ShieldAlert,
      badge: openAlertsCount,
      dangerBadge: openAlertsCount > 0,
    },
    { href: '/admin/devices', label: t.nav.devices, icon: Smartphone },
    { href: '/admin/instructors', label: t.nav.instructors, icon: Users },
    { href: '/admin/subjects', label: t.nav.subjects, icon: FlaskConical },
    { href: '/admin/courses', label: t.nav.courses, icon: BookOpen },
    { href: '/admin/enrollments', label: t.nav.enrollments, icon: UserCheck },
    { href: '/admin/audit-logs', label: t.nav.auditLogs, icon: FileClock },
    { href: '/admin/settings', label: t.nav.settings, icon: Settings },
  ];

  const instructorNav: NavItem[] = [
    { href: '/instructor', label: t.nav.overview, icon: LayoutDashboard },
    { href: '/instructor/courses', label: t.nav.myCourses, icon: BookOpen },
    { href: '/instructor/uploads', label: t.nav.videoLibrary, icon: UploadCloud },
    { href: '/instructor/enrollments', label: t.nav.myEnrollments, icon: UserCheck },
    { href: '/instructor/profile', label: t.nav.myProfile, icon: Users },
  ];

  const navItems = portal === 'admin' ? adminNav : instructorNav;

  const activeNav = navItems.find(
    (item) => pathname === item.href || (item.href !== `/${portal}` && pathname.startsWith(item.href)),
  );

  const handleLogout = async () => {
    await authLogout();
    router.replace('/auth/login');
  };

  const CrumbChevron = dir === 'rtl' ? ChevronLeft : ChevronRight;

  const SidebarContent = (
    <div className="flex h-full flex-col bg-slate-950 text-slate-100">
      {/* Brand header */}
      <div className="flex items-center justify-between border-b border-slate-800 px-5 py-5">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-500 text-white shadow-sm">
            <FlaskConical className="h-5 w-5" />
          </div>
          <div>
            <p className="text-base font-bold tracking-tight text-white">{t.brand.name}</p>
            <p className="text-[11px] text-slate-400">
              {portal === 'admin' ? t.brand.adminPortal : t.brand.instructorPortal}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          aria-label={t.common.close}
          className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white lg:hidden"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Navigation items */}
      <nav aria-label="Main navigation" className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive =
            pathname === item.href ||
            (item.href !== `/${portal}` && pathname.startsWith(`${item.href}/`));
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => setMobileOpen(false)}
              className={cn(
                'flex items-center justify-between rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors',
                isActive
                  ? 'bg-brand-600 text-white shadow-sm'
                  : 'text-slate-300 hover:bg-slate-900 hover:text-white',
              )}
            >
              <span className="flex items-center gap-3">
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </span>
              {typeof item.badge === 'number' && item.badge > 0 && (
                <span
                  className={cn(
                    'rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums',
                    item.dangerBadge
                      ? 'bg-rose-500 text-white animate-pulse'
                      : 'bg-slate-800 text-slate-200',
                  )}
                >
                  {item.badge}
                </span>
              )}
            </Link>
          );
        })}
      </nav>

      {/* Portal switch for admins + user card */}
      <div className="border-t border-slate-800 p-4 space-y-3">
        {portal === 'admin' && (
          <div className="flex items-center gap-2 rounded-xl bg-slate-900/90 px-3 py-2 text-xs">
            <Activity
              className={cn('h-3.5 w-3.5', wsConnected ? 'text-emerald-400' : 'text-amber-400')}
            />
            <span className="text-slate-300">
              {wsConnected ? t.common.liveConnected : t.common.liveDisconnected}
            </span>
          </div>
        )}

        {user && (
          <div className="rounded-xl bg-slate-900/70 p-3">
            <p className="truncate text-sm font-semibold text-white">{user.fullName}</p>
            <p className="mt-0.5 truncate text-xs text-slate-400">
              {user.roles.map((r) => roleLabel(r)).join(' • ')}
            </p>
          </div>
        )}

        <Button
          variant="ghost"
          size="sm"
          onClick={handleLogout}
          className="w-full justify-start text-slate-300 hover:bg-rose-950/60 hover:text-rose-200"
        >
          <LogOut className="h-4 w-4" />
          {t.common.logout}
        </Button>
      </div>
    </div>
  );

  return (
    <div dir={dir} className="min-h-screen bg-surface flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:fixed lg:inset-y-0 lg:start-0 lg:z-30 lg:block lg:w-72">
        {SidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs"
            onClick={() => setMobileOpen(false)}
          />
          <div className="relative z-10 w-72 max-w-[85vw]">{SidebarContent}</div>
        </div>
      )}

      {/* Main Content Wrapper */}
      <div className="flex min-h-screen flex-1 flex-col lg:ps-72">
        {/* Topbar */}
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-4 border-b border-slate-200/80 bg-white/90 px-4 backdrop-blur-md sm:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label={t.common.openMenu}
              className="rounded-xl border border-slate-200 p-2 text-slate-600 hover:bg-slate-50 lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>

            {/* RTL-aware Breadcrumbs */}
            <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-sm min-w-0">
              <span className="hidden sm:inline text-slate-400">
                {portal === 'admin' ? t.brand.adminPortal : t.brand.instructorPortal}
              </span>
              <CrumbChevron className="hidden sm:inline h-4 w-4 text-slate-300 shrink-0" />
              <span className="truncate font-semibold text-slate-900">
                {activeNav?.label ?? t.nav.overview}
              </span>
            </nav>
          </div>

          <div className="flex items-center gap-2.5">
            {portal === 'admin' && openAlertsCount > 0 && (
              <Link href="/admin/security-alerts">
                <Badge tone="rose" className="gap-1.5 py-1 px-3 cursor-pointer">
                  <BellRing className="h-3.5 w-3.5" />
                  <span className="tabular-nums">
                    {openAlertsCount} {locale === 'ar' ? 'تنبيه مفتوح' : 'open alerts'}
                  </span>
                </Badge>
              </Link>
            )}

            <Button variant="outline" size="sm" onClick={toggleLocale}>
              <Globe className="h-3.5 w-3.5" />
              {t.common.switchLanguage}
            </Button>
          </div>
        </header>

        {/* Page Main */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
