import { Suspense } from 'react';
import Link from 'next/link';
import AuthForm from '@/components/auth/AuthForm';

async function LoginContent({ searchParams }) {
  const params = await searchParams;
  const nextPath = typeof params?.next === 'string' && params.next.startsWith('/')
    ? params.next
    : '/trips';

  return <AuthForm nextPath={nextPath} />;
}

export default function LoginPage({ searchParams }) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-slate-50 px-4 py-12">
      <Link
        href="/"
        className="mb-6 text-sm font-medium text-slate-500 transition hover:text-slate-800"
      >
        ← Back to home
      </Link>
      <Suspense fallback={<div className="h-96 w-full max-w-md animate-pulse rounded-2xl bg-slate-200" />}>
        <LoginContent searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
