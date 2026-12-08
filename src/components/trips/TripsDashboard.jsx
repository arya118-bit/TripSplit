'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { KeyRound, Loader2, MapPinned, Plus } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { createTripWithRoute, joinTripByInviteCode } from '@/lib/supabase/trips';
import CreateTripForm from './CreateTripForm';
import TripCard from './TripCard';

export default function TripsDashboard({ initialTrips }) {
  const router = useRouter();
  const [joinedTrips, setJoinedTrips] = useState([]);
  const [showCreateForm, setShowCreateForm] = useState(initialTrips.length === 0);
  const [inviteCode, setInviteCode] = useState('');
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

  async function handleCreateTrip(payload) {
    const supabase = createClient();
    const created = await createTripWithRoute(supabase, payload);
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
      router.push(`/trips/${joinedTrip.id}`);
      router.refresh();
    } catch (err) {
      setJoinError(err?.message || 'Could not join trip with that code.');
    } finally {
      setJoining(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            Your Trips
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Create a trip, plan intermediate stops, and pick travel modes for every leg.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowCreateForm((v) => !v)}
          className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-teal-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-teal-700"
        >
          <Plus className="h-4 w-4" />
          {showCreateForm ? 'Hide Form' : 'New Trip'}
        </button>
      </div>

      {showCreateForm && (
        <CreateTripForm
          onCreate={handleCreateTrip}
          onCancel={trips.length > 0 ? () => setShowCreateForm(false) : undefined}
        />
      )}

      {/* Join by Invite Code */}
      <form
        onSubmit={handleJoinByCode}
        className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center"
      >
        <div className="flex flex-1 items-center gap-2.5">
          <KeyRound className="h-5 w-5 shrink-0 text-slate-400" />
          <input
            type="text"
            value={inviteCode}
            onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
            placeholder="Have a trip invite code? e.g., K7M9P2QA"
            className="w-full text-sm text-slate-900 uppercase outline-none placeholder:normal-case placeholder:text-slate-400"
          />
        </div>
        <button
          type="submit"
          disabled={joining || !inviteCode.trim()}
          className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {joining && <Loader2 className="h-4 w-4 animate-spin" />}
          Join Trip
        </button>
      </form>

      {joinError && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700">
          {joinError}
        </div>
      )}

      {trips.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
          <MapPinned className="mx-auto h-9 w-9 text-slate-400" />
          <h2 className="mt-3 text-base font-semibold text-slate-900">No trips planned yet</h2>
          <p className="mt-1 text-sm text-slate-500">
            Use the form above to create your first trip or enter an invite code from a friend.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {trips.map((trip) => (
            <TripCard key={trip.id} trip={trip} />
          ))}
        </div>
      )}
    </div>
  );
}
