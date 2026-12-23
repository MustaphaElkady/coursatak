import Link from 'next/link';

export default function NotFoundPage() {
  return (
    <div
      dir="rtl"
      className="min-h-screen flex flex-col items-center justify-center bg-surface p-6 text-center"
    >
      <p className="text-5xl font-extrabold text-brand-600 tabular-nums">404</p>
      <h1 className="mt-3 text-xl font-bold text-slate-900">الصفحة المطلوبة غير موجودة</h1>
      <p className="mt-1 text-sm text-slate-500">
        تحقق من الرابط أو عد إلى لوحة التحكم الرئيسية.
      </p>
      <Link
        href="/"
        className="mt-6 inline-flex items-center rounded-xl bg-brand-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-700"
      >
        العودة إلى الرئيسية
      </Link>
    </div>
  );
}
