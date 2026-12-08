'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Calendar, Compass, KeyRound, Loader2, MapPinned, Plus, Route } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { createTripWithRoute, joinTripByInviteCode } from '@/lib/supabase/trips';
import { useIsClient } from '@/hooks/useIsClient';
import { useToast } from '@/components/ui/ToastProvider';
import DestinationImage from '@/components/ui/DestinationImage';
import { HERO_JOURNEY_IMAGE } from '@/lib/ui/destinationMedia';
import { formatCalendarDate } from '@/lib/dates/formatDate';
import { formatPaise } from '@/lib/expenses/expenseCalculations';
import CreateTripForm from './CreateTripForm';
import TripCard from './TripCard';

export default function TripsDashboard({ initialTrips, initialJoinCode = '' }) {
  const router = useRouter();
  const isClient = useIsClient();
  const toast = useToast();

  const normalizedInitialCode = String(initialJoinCode || '').trim().toUpperCase();
  const [joinedTrips, setJoinedTrips] = useState([]);
  const [showCreateForm, setShowCreateForm] = useState(
    initialTrips.length === 0 && !normalizedInitialCode
  );
  const [inviteCode, setInviteCode] = useState(normalizedInitialCode);
  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState('');

  const trips = useMemo(() => {
    const merged = [...initialTrips];
    const seenIds = new Set(merged.map((t) => t.id));
    for (const jt of joinedTrips) {
      if (!seenIds.has(jt.id)) {
        merged.unshift(jt);
        seenIds.add(jt.id);
      }
    }
    return merged;
  }, [initialTrips, joinedTrips]);

  const { upcomingTrips, completedTrips, summary } = useMemo(() => {
    const todayIso = isClient ? new Date().toISOString().slice(0, 10) : '';
    const upcoming = [];
    const completed = [];

    for (const trip of trips) {
      if (isClient && trip.end_date && trip.end_date < todayIso) {
        completed.push(trip);
      } else {
        upcoming.push(trip);
      }
    }

    const totalStops = upcoming.reduce(
      (sum, t) => sum + (t.stops?.[0]?.count ?? 0),
      0
    );

    const nextDepartureTrip = upcoming
      .filter((t) => t.start_date)
      .sort((a, b) => a.start_date.localeCompare(b.start_date))[0];

    const primaryCurrency = upcoming[0]?.currency || trips[0]?.currency || 'INR';
    const matchingCurrencySpend = upcoming
      .filter((t) => t.currency === primaryCurrency)
      .reduce(
        (sum, t) =>
          sum +
          (t.expenses || []).reduce((eSum, exp) => eSum + (exp.amount_paise || 0), 0),
        0
      );

    return {
      upcomingTrips: upcoming,
      completedTrips: completed,
      summary: {
        upcomingCount: upcoming.length,
        completedCount: completed.length,
        totalStops,
        nextDepartureLabel: nextDepartureTrip
          ? `${nextDepartureTrip.title} · ${formatCalendarDate(nextDepartureTrip.start_date, {
              month: 'short',
              day: 'numeric',
            })}`
          : upcoming.length > 0
          ? 'Dates flexible'
          : 'No departure scheduled',
        primaryCurrency,
        matchingCurrencySpend,
      },
    };
  }, [trips, isClient]);

  async function handleCreateTrip(payload) {
    const supabase = createClient();
    const created = await createTripWithRoute(supabase, payload);
    toast.success('Trip created', `"${created.title}" is ready to plan.`);
    router.push(`/trips/${created.id}`);
    router.refresh();
  }

  async function handleJoinByCode(e) {
    e.preventDefault();
    setJoinError('');
    if (!inviteCode.trim()) return;

    setJoining(true);
    try {
      const supabase = createClient();
      const joinedTrip = await joinTripByInviteCode(supabase, inviteCode);
      setInviteCode('');
      setJoinedTrips((prev) => {
        if (prev.some((t) => t.id === joinedTrip.id)) return prev;
        return [joinedTrip, ...prev];
      });
      toast.success('Joined trip', `Opening ${joinedTrip.title}`);
      router.push(`/trips/${joinedTrip.id}`);
      router.refresh();
    } catch (err) {
      const message = err?.message || 'Could not join trip with that code.';
      setJoinError(message);
      toast.error('Could not join trip', message);
    } finally {
      setJoining(false);
    }
  }

  return (
    <div className="space-y-8">
      {/* Editorial Hero Section */}
      <section className="relative overflow-hidden rounded-3xl border border-[#E4DED0] bg-[#173D32] text-white shadow-[0_18px_40px_rgba(23,61,50,0.12)]">
        <div className="grid grid-cols-1 lg:grid-cols-12">
          <div className="relative z-10 flex flex-col justify-between p-6 sm:p-9 lg:col-span-7">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#D5E4D4]">
                TripSplit Journal
              </p>
              <h1 className="font-editorial mt-3 text-4xl leading-[1.08] tracking-tight text-white sm:text-5xl">
                Where are we going next?
              </h1>
              <p className="mt-3 max-w-xl text-sm leading-relaxed text-[#D5E4D4]/90 sm:text-base">
                Craft multi-stop itineraries with nested daily sights, trace every leg on the map,
                and keep shared group expenses transparently settled.
              </p>

              <div className="mt-6 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => setShowCreateForm((v) => !v)}
                  className="inline-flex items-center gap-2 rounded-xl bg-[#EBA77E] px-5 py-3 text-sm font-semibold text-[#1E2421] shadow-xs transition hover:bg-[#E49668]"
                >
                  <Plus className="h-4 w-4" />
                  {showCreateForm ? 'Close Trip Builder' : 'Create New Trip'}
                </button>
                <Link
                  href="/demo"
                  className="inline-flex items-center gap-2 rounded-xl border border-white/25 bg-white/10 px-4 py-3 text-sm font-medium text-white transition hover:bg-white/20"
                >
                  <Compass className="h-4 w-4 text-[#EBA77E]" />
                  Explore Sample Demo
                </Link>
              </div>
            </div>

            {/* Compact Summary of Upcoming Journeys */}
            <div className="mt-8 grid grid-cols-1 gap-4 border-t border-white/15 pt-5 sm:grid-cols-3">
              <div>
                <p className="text-[11px] font-medium uppercase tracking-wider text-[#D5E4D4]/75">
                  Upcoming Journeys
                </p>
                <p className="mt-1 font-editorial text-2xl text-white tabular-nums">
                  {summary.upcomingCount}
                </p>
              </div>
              <div>
                <p className="text-[11px] font-medium uppercase tracking-wider text-[#D5E4D4]/75">
                  Planned Destinations
                </p>
                <p className="mt-1 font-editorial text-2xl text-white tabular-nums">
                  {summary.totalStops}
                </p>
              </div>
              <div>
                <p className="text-[11px] font-medium uppercase tracking-wider text-[#D5E4D4]/75">
                  Active Spend ({summary.primaryCurrency})
                </p>
                <p className="mt-1 font-editorial text-2xl text-white tabular-nums">
                  {formatPaise(summary.matchingCurrencySpend, summary.primaryCurrency)}
                </p>
              </div>
            </div>
          </div>

          <div className="relative min-h-[220px] lg:col-span-5 lg:min-h-[340px]">
            <DestinationImage
              src={HERO_JOURNEY_IMAGE.src || HERO_JOURNEY_IMAGE}
              alt="Sunlit coastal road journey"
              className="h-full w-full"
            >
              <div className="absolute inset-0 bg-gradient-to-t from-[#173D32] via-[#173D32]/25 to-transparent lg:bg-gradient-to-r lg:from-[#173D32] lg:via-[#173D32]/20 lg:to-transparent" />
              <div className="absolute right-5 bottom-5 left-5 rounded-xl bg-[#10261F]/70 px-4 py-3 backdrop-blur-md">
                <p className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-[#EBA77E]">
                  <Calendar className="h-3.5 w-3.5" />
                  Next Departure
                </p>
                <p className="mt-0.5 truncate text-sm font-medium text-white">
                  {summary.nextDepartureLabel}
                </p>
              </div>
            </DestinationImage>
          </div>
        </div>
      </section>

      {showCreateForm && (
        <CreateTripForm
          onCreate={handleCreateTrip}
          onCancel={trips.length > 0 ? () => setShowCreateForm(false) : undefined}
        />
      )}

      {/* Quick Join Trip */}
      <section className="rounded-2xl border border-[#E4DED0] bg-white p-4 shadow-[0_2px_10px_rgba(23,61,50,0.03)] sm:px-6 sm:py-4">
        <form
          onSubmit={handleJoinByCode}
          className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex flex-1 items-center gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#F7F4EC] text-[#173D32]">
              <KeyRound className="h-4 w-4" />
            </span>
            <div className="min-w-0 flex-1">
              <label
                htmlFor="quick-join-code"
                className="block text-xs font-semibold uppercase tracking-wider text-[#5A635E]"
              >
                Quick Join Trip
              </label>
              <input
                id="quick-join-code"
                type="text"
                autoComplete="off"
                suppressHydrationWarning
                value={inviteCode}
                onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
                placeholder="Enter invite code, e.g., K7M9P2QA"
                className="mt-0.5 w-full bg-transparent text-sm font-medium text-[#252B28] uppercase outline-none placeholder:font-normal placeholder:normal-case placeholder:text-[#8E9690]"
              />
            </div>
          </div>
          <button
            type="submit"
            suppressHydrationWarning
            disabled={joining || !inviteCode.trim()}
            className="inline-flex items-center justify-center gap-2 rounded-xl border border-[#173D32]/20 bg-[#F7F4EC] px-4 py-2.5 text-sm font-semibold text-[#173D32] transition hover:bg-[#D5E4D4]/60 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {joining && <Loader2 className="h-4 w-4 animate-spin" />}
            Join with Code
          </button>
        </form>

        {normalizedInitialCode && inviteCode === normalizedInitialCode && !joinError && (
          <div className="mt-3 rounded-xl border border-[#B9D1B8] bg-[#EEF6EE] px-3.5 py-2 text-xs text-[#173D32]">
            Invitation code <strong className="font-mono">{normalizedInitialCode}</strong> loaded
            from your invite link. Click <strong>Join with Code</strong> to enter the trip.
          </div>
        )}

        {joinError && (
          <div className="mt-3 rounded-xl border border-[#B43F2B]/25 bg-[#FFF7F5] px-3.5 py-2 text-xs text-[#8F2D1D]">
            {joinError}
          </div>
        )}
      </section>

      {trips.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#D3CBB9] bg-white/80 p-12 text-center">
          <MapPinned className="mx-auto h-9 w-9 text-[#173D32]/60" />
          <h2 className="font-editorial mt-3 text-2xl text-[#252B28]">No trips planned yet</h2>
          <p className="mx-auto mt-1.5 max-w-md text-sm text-[#5A635E]">
            Use the trip builder above to sketch your first route, or paste an invite code shared
            by your group.
          </p>
        </div>
      ) : (
        <div className="space-y-10">
          {/* Upcoming & Active Journeys */}
          <section className="space-y-4">
            <div className="flex items-end justify-between border-b border-[#E4DED0] pb-3">
              <div>
                <h2 className="font-editorial text-2xl tracking-tight text-[#252B28] sm:text-3xl">
                  Upcoming & Active Journeys
                </h2>
                <p className="mt-0.5 text-sm text-[#5A635E]">
                  Open a workspace to refine stops, daily sights, and group expenses.
                </p>
              </div>
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#5A635E]">
                <Compass className="h-3.5 w-3.5 text-[#173D32]" />
                {upcomingTrips.length} {upcomingTrips.length === 1 ? 'trip' : 'trips'}
              </span>
            </div>

            {upcomingTrips.length === 0 ? (
              <div className="rounded-2xl border border-[#E4DED0] bg-white p-8 text-center">
                <p className="text-sm text-[#5A635E]">
                  All saved journeys have completed. Start a new trip above whenever you are ready.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
                {upcomingTrips.map((trip, index) => (
                  <TripCard key={trip.id} trip={trip} index={index} />
                ))}
              </div>
            )}
          </section>

          {/* Recently Completed Trips */}
          {completedTrips.length > 0 && (
            <section className="space-y-4">
              <div className="flex items-end justify-between border-b border-[#E4DED0] pb-3">
                <div>
                  <h2 className="font-editorial text-2xl tracking-tight text-[#252B28]">
                    Recently Completed Trips
                  </h2>
                  <p className="mt-0.5 text-sm text-[#5A635E]">
                    Past itineraries, memories, and settled group ledgers.
                  </p>
                </div>
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#5A635E]">
                  <Route className="h-3.5 w-3.5 text-[#7A837E]" />
                  {completedTrips.length} {completedTrips.length === 1 ? 'archive' : 'archives'}
                </span>
              </div>

              <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
                {completedTrips.map((trip, index) => (
                  <TripCard
                    key={trip.id}
                    trip={trip}
                    index={index + upcomingTrips.length}
                    isCompleted
                  />
                ))}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
