'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  Calendar,
  Check,
  Copy,
  Loader2,
  MapPin,
  Plus,
  Route,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import {
  deleteStopAndPersist,
  insertStopAndPersist,
  reorderStopsAndPersist,
  updateLegTravelMode,
  updateStopDetails,
} from '@/lib/supabase/trips';
import { getCurrencySymbol } from '@/lib/route/travelModes';
import { isValidLatLng } from '@/lib/maps/routeGeometry';
import LazyTripRouteMap from '@/components/maps/LazyTripRouteMap';
import RouteLegConnector from './RouteLegConnector';
import StopCard from './StopCard';
import StopFormModal from './StopFormModal';

function formatDateRange(start, end) {
  if (!start && !end) return 'Dates flexible';
  const fmt = (d) =>
    new Intl.DateTimeFormat('en-IN', { month: 'short', day: 'numeric', year: 'numeric' }).format(
      new Date(`${d}T00:00:00`)
    );
  if (start && end) return `${fmt(start)} – ${fmt(end)}`;
  return start ? `From ${fmt(start)}` : `Until ${fmt(end)}`;
}

export default function RoutePlanner({
  initialTrip,
  initialStops,
  initialLegs,
  userId,
  embedded = false,
  onStopsUpdated,
}) {
  const [trip] = useState(initialTrip);
  const [stops, setStops] = useState(initialStops);
  const [legs, setLegs] = useState(initialLegs);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setStops(initialStops);
  }, [initialStops]);

  useEffect(() => {
    setLegs(initialLegs);
  }, [initialLegs]);
  const [error, setError] = useState('');
  const [copiedCode, setCopiedCode] = useState(false);
  const [selectedStopId, setSelectedStopId] = useState(null);
  const attemptedAutoGeocodeRef = useRef(new Set());

  // Modal state: either adding at an index or editing an existing stop
  const [modalState, setModalState] = useState(null);

  // Drag & drop state
  const [dragIndex, setDragIndex] = useState(null);
  const [dragOverIndex, setDragOverIndex] = useState(null);

  const legByPair = new Map(
    legs.map((leg) => [`${leg.from_stop_id}->${leg.to_stop_id}`, leg])
  );

  async function handleCopyInvite() {
    if (!trip?.invite_code) return;
    await navigator.clipboard.writeText(trip.invite_code);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 1800);
  }

  function openInsertModal(insertIndex) {
    const prevStop = insertIndex > 0 ? stops[insertIndex - 1] : null;
    const nextStop = insertIndex < stops.length ? stops[insertIndex] : null;
    const existingBetweenLeg =
      prevStop && nextStop ? legByPair.get(`${prevStop.id}->${nextStop.id}`) : null;

    setModalState({
      mode: 'add',
      insertIndex,
      insertContext: {
        prevStop,
        nextStop,
        defaultIncomingMode: existingBetweenLeg?.transport_mode || 'car',
        defaultOutgoingMode: existingBetweenLeg?.transport_mode || 'car',
      },
    });
  }

  function openEditModal(stop) {
    setModalState({
      mode: 'edit',
      stop,
    });
  }

  async function handleModalSubmit({ stopInput, incomingMode, outgoingMode }) {
    const supabase = createClient();
    setError('');
    setBusy(true);

    try {
      if (modalState.mode === 'edit') {
        const updated = await updateStopDetails(supabase, modalState.stop.id, stopInput);
        const nextStops = stops.map((s) => (s.id === updated.id ? updated : s));
        setStops(nextStops);
        onStopsUpdated?.(nextStops, legs);
      } else {
        const result = await insertStopAndPersist(supabase, {
          tripId: trip.id,
          userId,
          currentStops: stops,
          currentLegs: legs,
          stopInput,
          insertIndex: modalState.insertIndex,
          incomingMode,
          outgoingMode,
        });
        setStops(result.stops);
        setLegs(result.legs);
        onStopsUpdated?.(result.stops, result.legs);
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleReorder(fromIndex, toIndex) {
    if (fromIndex === toIndex || toIndex < 0 || toIndex >= stops.length) return;
    const supabase = createClient();
    setError('');
    setBusy(true);

    try {
      const result = await reorderStopsAndPersist(supabase, {
        tripId: trip.id,
        userId,
        currentStops: stops,
        currentLegs: legs,
        fromIndex,
        toIndex,
      });
      setStops(result.stops);
      setLegs(result.legs);
      onStopsUpdated?.(result.stops, result.legs);
    } catch (err) {
      setError(err?.message || 'Failed to reorder stops.');
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteStop(stop) {
    const supabase = createClient();
    setError('');
    setBusy(true);

    try {
      const result = await deleteStopAndPersist(supabase, {
        tripId: trip.id,
        userId,
        currentStops: stops,
        currentLegs: legs,
        stopId: stop.id,
      });
      setStops(result.stops);
      setLegs(result.legs);
      onStopsUpdated?.(result.stops, result.legs);
    } catch (err) {
      setError(err?.message || 'Failed to delete stop.');
    } finally {
      setBusy(false);
    }
  }

  async function handleLegModeChange(leg, nextMode) {
    if (!leg?.id || leg.transport_mode === nextMode) return;
    const supabase = createClient();
    setError('');

    const previousLegs = legs;
    const optimisticLegs = legs.map((item) =>
      item.id === leg.id ? { ...item, transport_mode: nextMode } : item
    );
    setLegs(optimisticLegs);

    try {
      const updated = await updateLegTravelMode(supabase, leg.id, nextMode);
      const savedLegs = optimisticLegs.map((item) =>
        item.id === updated.id ? updated : item
      );
      setLegs(savedLegs);
      onStopsUpdated?.(stops, savedLegs);
    } catch (err) {
      setLegs(previousLegs);
      setError(err?.message || 'Failed to update travel mode.');
    }
  }

  const handleGeocodeMissingStops = useCallback(
    async (missingStops) => {
      const targets = (missingStops || []).filter(
        (s) => !isValidLatLng(s.latitude, s.longitude) && (s.location_name || s.title)
      );
      if (targets.length === 0) return;

      const res = await fetch('/api/geocode', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          places: targets.map((s) => ({
            id: s.id,
            query: s.location_name || s.title,
          })),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.error || 'Could not locate missing stops.');
      }

      const byId = new Map((data.results || []).map((r) => [r.id, r]));
      const supabase = createClient();

      const updatedById = new Map();
      await Promise.all(
        targets.map(async (s) => {
          const geo = byId.get(s.id);
          if (isValidLatLng(geo?.latitude, geo?.longitude)) {
            const { data: saved } = await supabase
              .from('stops')
              .update({
                latitude: Number(geo.latitude),
                longitude: Number(geo.longitude),
              })
              .eq('id', s.id)
              .select('*')
              .single();
            updatedById.set(
              s.id,
              saved || {
                ...s,
                latitude: Number(geo.latitude),
                longitude: Number(geo.longitude),
              }
            );
          }
        })
      );

      if (updatedById.size === 0) return;

      setStops((prev) => {
        const next = prev.map((s) => updatedById.get(s.id) || s);
        onStopsUpdated?.(next, legs);
        return next;
      });
    },
    [legs, onStopsUpdated]
  );

  // Automatically locate stops created/saved without coordinates once per stop ID
  useEffect(() => {
    const unattempted = stops.filter(
      (s) =>
        !isValidLatLng(s.latitude, s.longitude) &&
        !attemptedAutoGeocodeRef.current.has(s.id) &&
        (s.location_name || s.title)
    );
    if (unattempted.length === 0) return;

    unattempted.forEach((s) => attemptedAutoGeocodeRef.current.add(s.id));
    handleGeocodeMissingStops(unattempted).catch(() => {
      // Non-blocking: user can still click Locate Stops manually
    });
  }, [stops, handleGeocodeMissingStops]);

  return (
    <div className="space-y-6">
      {!embedded && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Link
              href="/trips"
              className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 transition hover:text-slate-900"
            >
              <ArrowLeft className="h-4 w-4" />
              Back to My Trips
            </Link>

            {busy && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-teal-50 px-3 py-1 text-xs font-medium text-teal-700">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Saving route changes...
              </span>
            )}
          </div>

          {/* Trip Header Summary */}
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs sm:p-6">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-2xl font-bold tracking-tight text-slate-900">{trip.title}</h1>
                  <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700">
                    {trip.currency} ({getCurrencySymbol(trip.currency)})
                  </span>
                </div>

                <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-sm text-slate-600">
                  {(trip.origin || trip.destination) && (
                    <span className="inline-flex items-center gap-1.5">
                      <MapPin className="h-4 w-4 text-teal-600" />
                      <span>
                        {trip.origin || 'Origin'} → {trip.destination || 'Destination'}
                      </span>
                    </span>
                  )}
                  <span className="inline-flex items-center gap-1.5">
                    <Calendar className="h-4 w-4 text-slate-400" />
                    <span>{formatDateRange(trip.start_date, trip.end_date)}</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <Route className="h-4 w-4 text-slate-400" />
                    <span>
                      {stops.length} {stops.length === 1 ? 'stop' : 'stops'} · {legs.length}{' '}
                      {legs.length === 1 ? 'travel leg' : 'travel legs'}
                    </span>
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleCopyInvite}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-100"
                >
                  {copiedCode ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-600" />
                      Copied {trip.invite_code}
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5 text-slate-400" />
                      Invite: {trip.invite_code}
                    </>
                  )}
                </button>

                <button
                  type="button"
                  disabled={busy}
                  onClick={() => openInsertModal(stops.length)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-teal-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-teal-700 disabled:opacity-50"
                >
                  <Plus className="h-4 w-4" />
                  Add Stop
                </button>
              </div>
            </div>
          </section>
        </>
      )}

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {stops.length > 0 && (
        <LazyTripRouteMap
          stops={stops}
          legs={legs}
          selectedStopId={selectedStopId}
          onSelectStop={setSelectedStopId}
          onGeocodeMissingStops={handleGeocodeMissingStops}
          showRouteSummary
          heightClass="h-[360px] sm:h-[430px] lg:h-[500px]"
        />
      )}

      {/* Route Timeline */}
      <section className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-bold text-slate-900">Route Itinerary</h2>
            <p className="text-xs text-slate-500">
              Drag cards or use arrows to reorder stops. Pick an independent travel mode for each leg or insert a stop between any two stops.
            </p>
          </div>
          {stops.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              {embedded && busy && (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-teal-50 px-3 py-1 text-xs font-medium text-teal-700">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Saving...
                </span>
              )}
              <button
                type="button"
                disabled={busy}
                onClick={() => openInsertModal(0)}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
              >
                <Plus className="h-3.5 w-3.5" />
                Add stop at start
              </button>
              {embedded && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => openInsertModal(stops.length)}
                  className="inline-flex items-center gap-1 rounded-lg bg-teal-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-teal-700 disabled:opacity-50"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add Stop
                </button>
              )}
            </div>
          )}
        </div>

        {stops.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
            <MapPin className="mx-auto h-8 w-8 text-slate-400" />
            <h3 className="mt-3 text-base font-semibold text-slate-900">No stops yet</h3>
            <p className="mt-1 text-sm text-slate-500">
              Start building your trip route by adding your first stop.
            </p>
            <button
              type="button"
              onClick={() => openInsertModal(0)}
              className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-teal-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-teal-700"
            >
              <Plus className="h-4 w-4" />
              Add First Stop
            </button>
          </div>
        ) : (
          <div className="pt-2">
            {stops.map((stop, idx) => {
              const nextStop = idx < stops.length - 1 ? stops[idx + 1] : null;
              const leg = nextStop ? legByPair.get(`${stop.id}->${nextStop.id}`) : null;

              return (
                <div key={stop.id}>
                  <StopCard
                    stop={stop}
                    index={idx}
                    totalStops={stops.length}
                    busy={busy}
                    isDragging={dragIndex === idx}
                    isDragOver={dragOverIndex === idx && dragIndex !== idx}
                    onEdit={() => openEditModal(stop)}
                    onDelete={() => handleDeleteStop(stop)}
                    onMoveUp={() => handleReorder(idx, idx - 1)}
                    onMoveDown={() => handleReorder(idx, idx + 1)}
                    onDragStart={() => setDragIndex(idx)}
                    onDragOver={(e) => {
                      e.preventDefault();
                      setDragOverIndex(idx);
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      const from = dragIndex;
                      setDragIndex(null);
                      setDragOverIndex(null);
                      if (from !== null && from !== idx) {
                        handleReorder(from, idx);
                      }
                    }}
                    onDragEnd={() => {
                      setDragIndex(null);
                      setDragOverIndex(null);
                    }}
                  />

                  {nextStop && (
                    <RouteLegConnector
                      leg={leg}
                      fromStop={stop}
                      toStop={nextStop}
                      legIndex={idx}
                      busy={busy}
                      onChangeMode={handleLegModeChange}
                      onInsertBetween={() => openInsertModal(idx + 1)}
                    />
                  )}
                </div>
              );
            })}

            <div className="mt-4 flex justify-center">
              <button
                type="button"
                disabled={busy}
                onClick={() => openInsertModal(stops.length)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-dashed border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 transition hover:border-teal-400 hover:bg-teal-50 hover:text-teal-800 disabled:opacity-50"
              >
                <Plus className="h-4 w-4" />
                Add Stop at End
              </button>
            </div>
          </div>
        )}
      </section>

      {modalState && (
        <StopFormModal
          mode={modalState.mode}
          initialStop={modalState.stop || null}
          insertContext={modalState.insertContext || null}
          onClose={() => setModalState(null)}
          onSubmit={handleModalSubmit}
        />
      )}
    </div>
  );
}
