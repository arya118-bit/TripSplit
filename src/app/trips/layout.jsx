import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import AppHeader from '@/components/layout/AppHeader';

async function AuthenticatedHeader() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect('/login');
  }

  return <AppHeader userEmail={user.email} />;
}

export default function TripsLayout({ children }) {
  return (
    <div className="min-h-screen bg-slate-50">
      <Suspense fallback={<div className="h-16 border-b border-slate-200 bg-white" />}>
        <AuthenticatedHeader />
      </Suspense>
      <main className="mx-auto max-w-5xl px-4 py-6 sm:px-6 sm:py-8">{children}</main>
    </div>
  );
}
