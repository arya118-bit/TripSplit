import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { fetchUserTrips } from '@/lib/supabase/trips';
import TripsDashboard from '@/components/trips/TripsDashboard';
import TripsLoading from './loading';

async function TripsLoader() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect('/login');
  }

  let trips = [];
  let loadError = '';

  try {
    trips = await fetchUserTrips(supabase);
  } catch (err) {
    loadError = err?.message || 'Unable to load trips from Supabase.';
  }

  if (loadError) {
    return (
      <div className="rounded-2xl border border-red-200 bg-white p-6">
        <h1 className="text-lg font-bold text-slate-900">Database setup incomplete</h1>
        <p className="mt-1 text-sm text-red-700">{loadError}</p>
        <p className="mt-2 text-xs text-slate-500">
          Make sure you have executed <code>supabase/schema.sql</code> and any pending files in{' '}
          <code>supabase/migrations/</code> in your Supabase SQL Editor.
        </p>
      </div>
    );
  }

  const tripsKey = trips
    .map(
      (t) =>
        `${t.id}:${t.stops?.[0]?.count ?? 0}:${(t.expenses || []).length}:${(
          t.trip_members || []
        ).length}`
    )
    .join('|');

  return <TripsDashboard key={tripsKey} initialTrips={trips} />;
}

export default function TripsPage() {
  return (
    <Suspense fallback={<TripsLoading />}>
      <TripsLoader />
    </Suspense>
  );
}
