'use client';

import Link from 'next/link';
import { AlertTriangle, RefreshCw } from 'lucide-react';

export default function TripWorkspaceError({ error, reset }) {
  return (
    <div className="rounded-2xl border border-red-200 bg-white p-8 text-center shadow-2xs">
      <AlertTriangle className="mx-auto h-9 w-9 text-red-500" />
      <h1 className="mt-3 text-lg font-bold text-slate-900">Unable to load trip dashboard</h1>
      <p className="mt-1 text-sm text-slate-600">
        {error?.message || 'An error occurred while loading this trip from Supabase.'}
      </p>
      <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
        <button
          type="button"
          onClick={() => reset()}
          className="inline-flex items-center gap-1.5 rounded-xl bg-teal-600 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-700"
        >
          <RefreshCw className="h-4 w-4" />
          Retry
        </button>
        <Link
          href="/trips"
          className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
        >
          Back to My Trips
        </Link>
      </div>
    </div>
  );
}
