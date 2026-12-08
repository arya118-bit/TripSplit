import { Suspense } from 'react';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { fetchTripRouteDetails } from '@/lib/supabase/trips';
import RoutePlanner from '@/components/route/RoutePlanner';

async function TripRouteLoader({ params }) {
  const { tripId } = await params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect(`/login?next=/trips/${tripId}`);
  }

  let routeData = null;
  try {
    routeData = await fetchTripRouteDetails(supabase, tripId);
  } catch {
    routeData = null;
  }

  if (!routeData?.trip) {
    return (
      <div className="rounded-2xl border border-red-200 bg-white p-8 text-center">
        <h1 className="text-lg font-bold text-slate-900">Trip not found or inaccessible</h1>
        <p className="mt-1 text-sm text-slate-500">
          Make sure you are a member of this trip and the database schema is applied.
        </p>
        <Link
          href="/trips"
          className="mt-4 inline-flex rounded-xl bg-teal-600 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-700"
        >
          Back to My Trips
        </Link>
      </div>
    );
  }

  return (
    <RoutePlanner
      initialTrip={routeData.trip}
      initialStops={routeData.stops}
      initialLegs={routeData.legs}
      userId={user.id}
    />
  );
}

export default function TripRoutePage({ params }) {
  return (
    <Suspense
      fallback={
        <div className="space-y-4">
          <div className="h-32 animate-pulse rounded-2xl bg-slate-200" />
          <div className="h-44 animate-pulse rounded-2xl bg-slate-200" />
          <div className="h-44 animate-pulse rounded-2xl bg-slate-200" />
        </div>
      }
    >
      <TripRouteLoader params={params} />
    </Suspense>
  );
}
