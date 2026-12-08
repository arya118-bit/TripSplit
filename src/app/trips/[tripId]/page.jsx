import { Suspense } from 'react';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { fetchTripRouteDetails } from '@/lib/supabase/trips';
import { fetchTripExpensesAndShares, fetchTripMembers } from '@/lib/supabase/expenses';
import { fetchTripSubLocations } from '@/lib/supabase/subLocations';
import TripWorkspace from '@/components/trips/TripWorkspace';
import TripWorkspaceLoading from './loading';

async function TripWorkspaceLoader({ params, searchParams }) {
  const { tripId } = await params;
  const query = await searchParams;
  const initialTab = typeof query?.tab === 'string' ? query.tab : 'overview';

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect(`/login?next=/trips/${tripId}`);
  }

  let workspaceData = null;
  let initialAiData = null;
  let loadError = '';
  try {
    const [routeDetails, members, expensesData, subLocationsRes] = await Promise.all([
      fetchTripRouteDetails(supabase, tripId),
      fetchTripMembers(supabase, tripId),
      fetchTripExpensesAndShares(supabase, tripId),
      fetchTripSubLocations(supabase, tripId),
    ]);

    if (routeDetails?.trip) {
      workspaceData = {
        ...routeDetails,
        members,
        expenses: expensesData.expenses,
        shares: expensesData.shares,
        subLocations: subLocationsRes.subLocations || [],
        subLocationsMigrationWarning: subLocationsRes.migrationWarning || '',
      };

      // Load persisted AI itinerary, suggestions & conversation history (safe if migration 006 is pending)
      try {
        const [genRes, convRes] = await Promise.all([
          supabase
            .from('ai_generations')
            .select('*')
            .eq('trip_id', tripId)
            .eq('status', 'success')
            .order('created_at', { ascending: false })
            .limit(1)
            .maybeSingle(),
          supabase
            .from('ai_conversations')
            .select('*')
            .eq('trip_id', tripId)
            .order('created_at', { ascending: true }),
        ]);

        if (genRes.error && genRes.error.code === '42P01') {
          initialAiData = {
            generation: null,
            suggestions: [],
            conversations: [],
            migrationWarning:
              'Run supabase/migrations/006_ai_assistant_tables.sql in Supabase SQL Editor to persist AI itineraries and conversation history.',
          };
        } else {
          let suggestions = [];
          if (genRes.data?.id) {
            const sugRes = await supabase
              .from('ai_suggestions')
              .select('*')
              .eq('generation_id', genRes.data.id)
              .order('day_number', { ascending: true })
              .order('sort_order', { ascending: true });
            suggestions = sugRes.data || [];
          }
          initialAiData = {
            generation: genRes.data || null,
            suggestions,
            conversations: convRes.data || [],
            migrationWarning: '',
          };
        }
      } catch {
        initialAiData = null;
      }
    }
  } catch (err) {
    loadError = err?.message || '';
    workspaceData = null;
  }

  if (!workspaceData?.trip) {
    return (
      <div className="rounded-2xl border border-[#E8B7A6] bg-white p-8 text-center shadow-2xs">
        <h1 className="font-editorial text-2xl text-[#252B28]">Trip not found or inaccessible</h1>
        <p className="mt-1 text-sm text-[#616A65]">
          {loadError ||
            'Make sure you are a member of this trip and all Supabase migrations are applied.'}
        </p>
        <Link
          href="/trips"
          className="mt-4 inline-flex rounded-xl bg-[#173D32] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#102B23]"
        >
          Back to My Trips
        </Link>
      </div>
    );
  }

  return (
    <TripWorkspace
      key={workspaceData.trip.id}
      initialTrip={workspaceData.trip}
      initialStops={workspaceData.stops}
      initialSubLocations={workspaceData.subLocations}
      subLocationsMigrationWarning={workspaceData.subLocationsMigrationWarning}
      initialLegs={workspaceData.legs}
      initialMembers={workspaceData.members}
      initialExpenses={workspaceData.expenses}
      initialShares={workspaceData.shares}
      initialAiData={initialAiData}
      userId={user.id}
      initialTab={initialTab}
    />
  );
}

export default function TripDetailPage({ params, searchParams }) {
  return (
    <Suspense fallback={<TripWorkspaceLoading />}>
      <TripWorkspaceLoader params={params} searchParams={searchParams} />
    </Suspense>
  );
}
