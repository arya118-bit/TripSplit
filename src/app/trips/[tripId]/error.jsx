'use client';

import Link from 'next/link';
import { AlertTriangle, RefreshCw } from 'lucide-react';

export default function TripWorkspaceError({ error, reset }) {
  return (
    <div className="rounded-2xl border border-[#E8B7A6] bg-white p-8 text-center shadow-2xs">
      <AlertTriangle className="mx-auto h-9 w-9 text-[#B85D30]" />
      <h1 className="mt-3 font-editorial text-2xl text-[#252B28]">Unable to load trip dashboard</h1>
      <p className="mt-1 text-sm text-[#616A65]">
        {error?.message || 'An error occurred while loading this trip from Supabase.'}
      </p>
      <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
        <button
          type="button"
          onClick={() => reset()}
          className="inline-flex items-center gap-1.5 rounded-xl bg-[#173D32] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#102B23]"
        >
          <RefreshCw className="h-4 w-4" />
          Retry
        </button>
        <Link
          href="/trips"
          className="rounded-xl border border-[#DFD8C8] px-4 py-2 text-sm font-medium text-[#252B28] transition hover:bg-[#F7F4EC]"
        >
          Back to My Trips
        </Link>
      </div>
    </div>
  );
}
