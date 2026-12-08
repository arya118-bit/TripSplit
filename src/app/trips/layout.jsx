import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { getSupabaseConfig } from '@/lib/supabase/config';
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

  return (
    <AppHeader
      userEmail={user.email}
      runtimeSupabaseConfig={getSupabaseConfig()}
    />
  );
}

export default function TripsLayout({ children }) {
  return (
    <div className="min-h-screen bg-[#F7F4EC] text-[#252B28]">
      <Suspense fallback={<div className="h-16 border-b border-[#E4DED0] bg-[#F7F4EC]" />}>
        <AuthenticatedHeader />
      </Suspense>
      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-8 sm:py-8">{children}</main>
    </div>
  );
}
