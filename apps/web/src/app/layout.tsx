import type { Metadata } from 'next';
import { AppProviders } from '@/lib/providers';
import './globals.css';

export const metadata: Metadata = {
  title: 'كورساتك — لوحة الإدارة والمحاضرين',
  description: 'منصة التعليم الجامعي المحمي — نظام الإدارة والأمان والمحتوى',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ar" dir="rtl" suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Arabic:wght@400;500;600;700&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="bg-surface text-slate-900 antialiased">
        <AppProviders>{children}</AppProviders>
      </body>
    </html>
  );
}
