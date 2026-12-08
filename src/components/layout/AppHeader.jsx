'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { Compass, LogOut } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { setRuntimeSupabaseConfig } from '@/lib/supabase/config';

export default function AppHeader({ userEmail, runtimeSupabaseConfig = null }) {
  useEffect(() => {
    if (runtimeSupabaseConfig) {
      setRuntimeSupabaseConfig(runtimeSupabaseConfig);
    }
  }, [runtimeSupabaseConfig]);

  async function handleSignOut() {
    if (runtimeSupabaseConfig) {
      setRuntimeSupabaseConfig(runtimeSupabaseConfig);
    }
    const supabase = createClient();
    await supabase.auth.signOut();
    window.location.assign('/login');
  }

  return (
    <header className="sticky top-0 z-30 border-b border-[#E4DED0] bg-[#F7F4EC]/95 backdrop-blur-sm">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-8 px-4 py-3.5 sm:px-8">
        {/* Zone 1: Brand Wordmark */}
        <Link
          href="/trips"
          className="flex shrink-0 items-center gap-2.5 whitespace-nowrap text-[#173D32] transition hover:opacity-85"
        >
          <Compass className="h-5 w-5" />
          <span className="font-editorial text-xl tracking-tight">TripSplit</span>
        </Link>

        {/* Zone 2: Concise Nav */}
        <nav className="hidden items-center gap-6 text-sm font-medium text-[#5A635E] sm:flex">
          <Link
            href="/trips"
            className="whitespace-nowrap shrink-0 transition hover:text-[#173D32] hover:underline hover:decoration-[#EBA77E] hover:underline-offset-4"
          >
            All Trips
          </Link>
          <Link
            href="/"
            className="whitespace-nowrap shrink-0 transition hover:text-[#173D32] hover:underline hover:decoration-[#EBA77E] hover:underline-offset-4"
          >
            Editorial Home
          </Link>
        </nav>

        {/* Zone 3: Account Action */}
        <div className="flex shrink-0 items-center gap-4">
          {userEmail && (
            <span className="hidden max-w-[200px] truncate text-xs font-medium text-[#5A635E] md:inline-block">
              {userEmail}
            </span>
          )}
          <button
            type="button"
            onClick={handleSignOut}
            className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#D9D2C4] bg-white px-3.5 py-2 text-xs font-semibold text-[#252B28] transition hover:border-[#173D32]/40 hover:bg-[#F0ECE1] sm:text-sm"
          >
            <LogOut className="h-3.5 w-3.5 text-[#5A635E]" />
            Sign Out
          </button>
        </div>
      </div>
    </header>
  );
}
