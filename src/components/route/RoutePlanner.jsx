'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowLeft,
  Calendar,
  Check,
  ChevronsDownUp,
  ChevronsUpDown,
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
import {
  convertLegacyStopToSubLocation,
  createSubLocation,
  deleteSubLocationById,
  persistSubLocationOrderUpdates,
  reassignSubLocationsParent,
  toggleSubLocationCompleted,
  updateSubLocationDetails,
} from '@/lib/supabase/subLocations';
import {
  computeMoveSubLocationPlan,
  computeReorderSubLocationPlan,
  groupSubLocationsByParentAndDay,
  sortSubLocations,
} from '@/lib/route/subLocations';
import { summarizeExpensesByDestination } from '@/lib/expenses/destinationSummary';
import { getCurrencySymbol } from '@/lib/route/travelModes';
import { isValidLatLng } from '@/lib/maps/routeGeometry';
import { formatCalendarDateRange } from '@/lib/dates/formatDate';
import { useToast } from '@/components/ui/ToastProvider';
import LazyTripRouteMap from '@/components/maps/LazyTripRouteMap';
import RouteLegConnector from './RouteLegConnector';
import StopCard from './StopCard';
import StopFormModal from './StopFormModal';
import SubLocationFormModal from './SubLocationFormModal';

const formatDateRange = formatCalendarDateRange;

export default function RoutePlanner({
  initialTrip,
  initialStops,
  initialSubLocations = [],
  subLocationsMigrationWarning = '',
  initialLegs,
  expenses = [],
  userId,
  embedded = false,
  onStopsUpdated,
  onSubLocationsUpdated,
}) {
  const toast = useToast();
  const [trip] = useState(initialTrip);
  const [stops, setStops] = useState(initialStops);
  const [prevInitialStops, setPrevInitialStops] = useState(initialStops);
  const [subLocations, setSubLocations] = useState(() => sortSubLocations(initialSubLocations));
  const [prevInitialSubLocations, setPrevInitialSubLocations] = useState(initialSubLocations);
  const [legs, setLegs] = useState(initialLegs);
  const [prevInitialLegs, setPrevInitialLegs] = useState(initialLegs);
  const [busy, setBusy] = useState(false);

  if (prevInitialStops !== initialStops) {
    setPrevInitialStops(initialStops);
    setStops(initialStops);
  }

  if (prevInitialSubLocations !== initialSubLocations) {
    setPrevInitialSubLocations(initialSubLocations);
    setSubLocations(sortSubLocations(initialSubLocations));
  }

  if (prevInitialLegs !== initialLegs) {
    setPrevInitialLegs(initialLegs);
    setLegs(initialLegs);
  }

  const [error, setError] = useState('');
  const [copiedCode, setCopiedCode] = useState(false);
  const [selectedStopId, setSelectedStopId] = useState(null);
  const attemptedAutoGeocodeRef = useRef(new Set());
  const attemptedSubGeocodeRef = useRef(new Set());

  const [collapsedStopIds, setCollapsedStopIds] = useState({});
  const [modalState, setModalState] = useState(null);
  const [subLocationModalState, setSubLocationModalState] = useState(null);
  const [pendingDeleteStop, setPendingDeleteStop] = useState(null);

  const [dragIndex, setDragIndex] = useState(null);
  const [dragOverIndex, setDragOverIndex] = useState(null);
  const [draggingSubLocationId, setDraggingSubLocationId] = useState(null);

  const legByPair = useMemo(
    () => new Map(legs.map((leg) => [`${leg.from_stop_id}->${leg.to_stop_id}`, leg])),
    [legs]
  );

  const groupedByStopMap = useMemo(() => {
    const groups = groupSubLocationsByParentAndDay(stops, subLocations);
    return new Map(groups.map((g) => [g.stop.id, g]));
  }, [stops, subLocations]);

  const { stopSpendMap, legSpendMap } = useMemo(() => {
    const summary = summarizeExpensesByDestination({
      expenses,
      stops,
      legs,
      currency: trip.currency,
      includeEmptyStops: true,
    });
    return {
      stopSpendMap: new Map(summary.stopGroups.map((g) => [g.stopId, g])),
      legSpendMap: new Map(summary.legGroups.map((g) => [g.routeLegId, g])),
    };
  }, [expenses, stops, legs, trip.currency]);

  const totalCompletedCount = useMemo(
    () => subLocations.filter((s) => s.is_completed).length,
    [subLocations]
  );

  async function handleCopyInvite() {
    if (!trip?.invite_code) return;
    await navigator.clipboard.writeText(trip.invite_code);
    setCopiedCode(true);
    toast.success('Invite code copied', trip.invite_code);
    setTimeout(() => setCopiedCode(false), 1800);
  }

  function toggleStopExpand(stopId) {
    setCollapsedStopIds((prev) => ({
      ...prev,
      [stopId]: !prev[stopId],
    }));
  }

  function setAllExpanded(expanded) {
    if (expanded) {
      setCollapsedStopIds({});
    } else {
      const next = {};
      stops.forEach((s) => {
        next[s.id] = true;
      });
      setCollapsedStopIds(next);
    }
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
        toast.success('Destination updated', updated.title);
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
        toast.success('Destination added', stopInput.title);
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
      toast.info('Route order updated');
    } catch (err) {
      setError(err?.message || 'Failed to reorder stops.');
    } finally {
      setBusy(false);
    }
  }

  async function executeDeleteStop(stop, reassignTargetStopId = null) {
    const supabase = createClient();
    setError('');
    setBusy(true);

    try {
      let nextSubLocations = subLocations;
      if (reassignTargetStopId) {
        const updatedRows = await reassignSubLocationsParent(
          supabase,
          stop.id,
          reassignTargetStopId
        );
        const updatedMap = new Map(updatedRows.map((r) => [r.id, r]));
        nextSubLocations = sortSubLocations(
          subLocations.map((s) => updatedMap.get(s.id) || s)
        );
      } else {
        nextSubLocations = subLocations.filter((s) => s.parent_stop_id !== stop.id);
      }

      const result = await deleteStopAndPersist(supabase, {
        tripId: trip.id,
        userId,
        currentStops: stops,
        currentLegs: legs,
        stopId: stop.id,
      });

      setStops(result.stops);
      setLegs(result.legs);
      setSubLocations(nextSubLocations);
      setPendingDeleteStop(null);
      onStopsUpdated?.(result.stops, result.legs);
      onSubLocationsUpdated?.(nextSubLocations);
      toast.info('Destination removed', stop.title);
    } catch (err) {
      setError(err?.message || 'Failed to delete stop.');
    } finally {
      setBusy(false);
    }
  }

  function handleRequestDeleteStop(stop) {
    const nested = subLocations.filter((s) => s.parent_stop_id === stop.id);
    if (nested.length > 0) {
      const fallbackTarget = stops.find((s) => s.id !== stop.id)?.id || '';
      setPendingDeleteStop({
        stop,
        nestedCount: nested.length,
        targetParentId: fallbackTarget,
      });
      return;
    }
    executeDeleteStop(stop, null);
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

  function openAddSubLocationModal(parentStopId, dayNumber = 1) {
    setCollapsedStopIds((prev) => ({ ...prev, [parentStopId]: false }));
    setSubLocationModalState({
      mode: 'add',
      parentStopId,
      dayNumber,
    });
  }

  function openEditSubLocationModal(subLocation) {
    setSubLocationModalState({
      mode: 'edit',
      subLocation,
    });
  }

  async function handleSubLocationModalSubmit(formValues) {
    const supabase = createClient();
    setError('');
    setBusy(true);

    try {
      if (subLocationModalState?.mode === 'edit' && subLocationModalState.subLocation) {
        const target = subLocationModalState.subLocation;
        const parentOrDayChanged =
          target.parent_stop_id !== formValues.parentStopId ||
          Number(target.day_number || 1) !== Number(formValues.dayNumber || 1);

        let nextSortOrder = target.sort_order ?? 0;
        if (parentOrDayChanged) {
          const sameBucket = subLocations.filter(
            (s) =>
              s.id !== target.id &&
              s.parent_stop_id === formValues.parentStopId &&
              Number(s.day_number || 1) === Number(formValues.dayNumber || 1)
          );
          nextSortOrder =
            sameBucket.length > 0
              ? Math.max(...sameBucket.map((s) => s.sort_order ?? 0)) + 1
              : 0;
        }

        const updated = await updateSubLocationDetails(supabase, target.id, {
          parent_stop_id: formValues.parentStopId,
          name: formValues.name,
          address: formValues.address,
          latitude: formValues.latitude,
          longitude: formValues.longitude,
          description: formValues.description,
          category: formValues.category,
          day_number: formValues.dayNumber,
          planned_date: formValues.plannedDate,
          planned_time: formValues.plannedTime,
          suggested_duration: formValues.suggestedDuration,
          duration_minutes: formValues.durationMinutes,
          estimated_cost: formValues.estimatedCost,
          sort_order: nextSortOrder,
        });

        const nextSubs = sortSubLocations(
          subLocations.map((s) => (s.id === updated.id ? updated : s))
        );
        setSubLocations(nextSubs);
        onSubLocationsUpdated?.(nextSubs);
        toast.success('Place updated', updated.name);
      } else {
        const sameBucket = subLocations.filter(
          (s) =>
            s.parent_stop_id === formValues.parentStopId &&
            Number(s.day_number || 1) === Number(formValues.dayNumber || 1)
        );
        const nextSortOrder =
          sameBucket.length > 0
            ? Math.max(...sameBucket.map((s) => s.sort_order ?? 0)) + 1
            : 0;

        const created = await createSubLocation(supabase, {
          tripId: trip.id,
          parentStopId: formValues.parentStopId,
          userId,
          name: formValues.name,
          address: formValues.address,
          latitude: formValues.latitude,
          longitude: formValues.longitude,
          description: formValues.description,
          category: formValues.category,
          dayNumber: formValues.dayNumber,
          plannedDate: formValues.plannedDate,
          plannedTime: formValues.plannedTime,
          suggestedDuration: formValues.suggestedDuration,
          durationMinutes: formValues.durationMinutes,
          sortOrder: nextSortOrder,
          estimatedCost: formValues.estimatedCost,
        });

        const nextSubs = sortSubLocations([...subLocations, created]);
        setSubLocations(nextSubs);
        onSubLocationsUpdated?.(nextSubs);
        toast.success('Place added', created.name);
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleToggleSubLocationCompleted(sub) {
    const supabase = createClient();
    setError('');
    const nextVal = !sub.is_completed;
    const prevSubs = subLocations;
    const optimistic = subLocations.map((s) =>
      s.id === sub.id ? { ...s, is_completed: nextVal } : s
    );
    setSubLocations(optimistic);

    try {
      const updated = await toggleSubLocationCompleted(supabase, sub.id, nextVal);
      const nextSubs = sortSubLocations(
        optimistic.map((s) => (s.id === updated.id ? updated : s))
      );
      setSubLocations(nextSubs);
      onSubLocationsUpdated?.(nextSubs);
    } catch (err) {
      setSubLocations(prevSubs);
      setError(err?.message || 'Could not update completion status.');
    }
  }

  async function handleDeleteSubLocation(sub) {
    const supabase = createClient();
    setError('');
    setBusy(true);
    try {
      await deleteSubLocationById(supabase, sub.id);
      const nextSubs = subLocations.filter((s) => s.id !== sub.id);
      setSubLocations(nextSubs);
      onSubLocationsUpdated?.(nextSubs);
      toast.info('Place removed', sub.name);
    } catch (err) {
      setError(err?.message || 'Could not delete place.');
    } finally {
      setBusy(false);
    }
  }

  async function handleMoveSubLocation(
    subLocationId,
    targetParentStopId,
    targetDayNumber,
    targetIndex = null
  ) {
    if (!subLocationId || !targetParentStopId) return;
    const plan = computeMoveSubLocationPlan(
      subLocations,
      subLocationId,
      targetParentStopId,
      targetDayNumber,
      targetIndex
    );
    if (plan.changedRows.length === 0) return;

    const prevSubs = subLocations;
    setSubLocations(plan.nextSubLocations);
    setError('');

    try {
      const supabase = createClient();
      await persistSubLocationOrderUpdates(supabase, plan.changedRows);
      onSubLocationsUpdated?.(plan.nextSubLocations);
    } catch (err) {
      setSubLocations(prevSubs);
      setError(err?.message || 'Failed to move place.');
    }
  }

  async function handleReorderSubLocation(parentStopId, dayNumber, fromIdx, toIdx) {
    const plan = computeReorderSubLocationPlan(
      subLocations,
      parentStopId,
      dayNumber,
      fromIdx,
      toIdx
    );
    if (plan.changedRows.length === 0) return;

    const prevSubs = subLocations;
    setSubLocations(plan.nextSubLocations);
    setError('');

    try {
      const supabase = createClient();
      await persistSubLocationOrderUpdates(supabase, plan.changedRows);
      onSubLocationsUpdated?.(plan.nextSubLocations);
    } catch (err) {
      setSubLocations(prevSubs);
      setError(err?.message || 'Failed to reorder places.');
    }
  }

  async function handleConvertStopToSubLocation(stop, parentStopId, dayNumber = 1) {
    const supabase = createClient();
    setError('');
    setBusy(true);
    try {
      const result = await convertLegacyStopToSubLocation(supabase, {
        tripId: trip.id,
        userId,
        stop,
        parentStopId,
        dayNumber,
        currentStops: stops,
        currentLegs: legs,
      });
      setStops(result.stops);
      setLegs(result.legs);
      setSubLocations(result.subLocations);
      onStopsUpdated?.(result.stops, result.legs);
      onSubLocationsUpdated?.(result.subLocations);
      toast.success('Converted stop to sightseeing place', stop.title);
    } catch (err) {
      setError(err?.message || 'Failed to convert stop into a nested sub-location.');
    } finally {
      setBusy(false);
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

  const handleGeocodeMissingSubLocations = useCallback(
    async (missingSubs) => {
      const targets = (missingSubs || []).filter(
        (s) => !isValidLatLng(s.latitude, s.longitude) && (s.address || s.name)
      );
      if (targets.length === 0) return;

      const stopMap = new Map(stops.map((s) => [s.id, s]));
      const res = await fetch('/api/geocode', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          places: targets.map((s) => {
            const parent = stopMap.get(s.parent_stop_id);
            const hint = parent?.title || '';
            return {
              id: s.id,
              query: s.address || (hint ? `${s.name}, ${hint}` : s.name),
            };
          }),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return;

      const byId = new Map((data.results || []).map((r) => [r.id, r]));
      const supabase = createClient();
      const updatedById = new Map();

      await Promise.all(
        targets.map(async (s) => {
          const geo = byId.get(s.id);
          if (isValidLatLng(geo?.latitude, geo?.longitude)) {
            const { data: saved } = await supabase
              .from('sub_locations')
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

      setSubLocations((prev) => {
        const next = sortSubLocations(prev.map((s) => updatedById.get(s.id) || s));
        onSubLocationsUpdated?.(next);
        return next;
      });
    },
    [stops, onSubLocationsUpdated]
  );

  useEffect(() => {
    const unattempted = stops.filter(
      (s) =>
        !isValidLatLng(s.latitude, s.longitude) &&
        !attemptedAutoGeocodeRef.current.has(s.id) &&
        (s.location_name || s.title)
    );
    if (unattempted.length === 0) return;

    unattempted.forEach((s) => attemptedAutoGeocodeRef.current.add(s.id));
    handleGeocodeMissingStops(unattempted).catch(() => {});
  }, [stops, handleGeocodeMissingStops]);

  useEffect(() => {
    const unattempted = subLocations.filter(
      (s) =>
        !isValidLatLng(s.latitude, s.longitude) &&
        !attemptedSubGeocodeRef.current.has(s.id) &&
        (s.address || s.name)
    );
    if (unattempted.length === 0) return;

    unattempted.forEach((s) => attemptedSubGeocodeRef.current.add(s.id));
    handleGeocodeMissingSubLocations(unattempted).catch(() => {});
  }, [subLocations, handleGeocodeMissingSubLocations]);

  return (
    <div className="space-y-6">
      {!embedded && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Link
              href="/trips"
              className="inline-flex items-center gap-1.5 text-sm font-medium text-[#5A635E] transition hover:text-[#173D32]"
            >
              <ArrowLeft className="h-4 w-4" />
              Back to My Trips
            </Link>

            {busy && (
              <span className="inline-flex items-center gap-1.5 rounded-xl bg-[#D5E4D4] px-3 py-1 text-xs font-medium text-[#173D32]">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Saving route changes...
              </span>
            )}
          </div>

          <section className="rounded-2xl border border-[#E4DED0] bg-white p-5 shadow-[0_2px_10px_rgba(23,61,50,0.03)] sm:p-6">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="font-editorial text-3xl tracking-tight text-[#252B28]">
                    {trip.title}
                  </h1>
                  <span className="rounded-md bg-[#EFECE3] px-2.5 py-0.5 text-xs font-semibold text-[#5A635E]">
                    {trip.currency} ({getCurrencySymbol(trip.currency)})
                  </span>
                </div>

                <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-sm text-[#5A635E]">
                  {(trip.origin || trip.destination) && (
                    <span className="inline-flex items-center gap-1.5">
                      <MapPin className="h-4 w-4 text-[#173D32]" />
                      <span>
                        {trip.origin || 'Origin'} → {trip.destination || 'Destination'}
                      </span>
                    </span>
                  )}
                  <span className="inline-flex items-center gap-1.5">
                    <Calendar className="h-4 w-4 text-[#7A837E]" />
                    <span>{formatDateRange(trip.start_date, trip.end_date)}</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <Route className="h-4 w-4 text-[#7A837E]" />
                    <span>
                      {stops.length} {stops.length === 1 ? 'main stop' : 'main stops'} ·{' '}
                      {subLocations.length} {subLocations.length === 1 ? 'place' : 'places'} ·{' '}
                      {legs.length} {legs.length === 1 ? 'travel leg' : 'travel legs'}
                    </span>
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleCopyInvite}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#DFD8C8] bg-[#FCFBF7] px-3 py-2 text-xs font-semibold text-[#252B28] transition hover:bg-[#F7F4EC]"
                >
                  {copiedCode ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-[#173D32]" />
                      Copied {trip.invite_code}
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5 text-[#7A837E]" />
                      Invite: {trip.invite_code}
                    </>
                  )}
                </button>

                <button
                  type="button"
                  disabled={busy}
                  onClick={() => openInsertModal(stops.length)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#173D32] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#112E26] disabled:opacity-50"
                >
                  <Plus className="h-4 w-4" />
                  Add Main Location
                </button>
              </div>
            </div>
          </section>
        </>
      )}

      {subLocationsMigrationWarning && (
        <div className="flex items-start gap-2.5 rounded-xl border border-[#EBA77E] bg-[#FDF1EA] px-4 py-3 text-xs text-[#8F431F]">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{subLocationsMigrationWarning}</span>
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-[#B43F2B]/25 bg-[#FFF7F5] px-4 py-3 text-sm text-[#8F2D1D]">
          {error}
        </div>
      )}

      {stops.length > 0 && (
        <LazyTripRouteMap
          stops={stops}
          subLocations={subLocations}
          legs={legs}
          selectedStopId={selectedStopId}
          onSelectStop={setSelectedStopId}
          onGeocodeMissingStops={handleGeocodeMissingStops}
          showRouteSummary
          heightClass="h-[340px] sm:h-[420px] lg:h-[460px]"
        />
      )}

      {/* Vertical Timeline Itinerary */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3 border-b border-[#E4DED0] pb-3.5">
          <div>
            <h2 className="font-editorial text-2xl tracking-tight text-[#252B28] sm:text-3xl">
              Journey Timeline & Places
            </h2>
            <p className="mt-0.5 text-xs text-[#5A635E]">
              Main destinations define your intercity route. Sightseeing spots stay nested
              day-by-day under each city.
              {subLocations.length > 0 && (
                <span className="ml-1.5 font-semibold text-[#173D32]">
                  ({totalCompletedCount}/{subLocations.length} visited)
                </span>
              )}
            </p>
          </div>

          {stops.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              {embedded && busy && (
                <span className="inline-flex items-center gap-1.5 rounded-xl bg-[#D5E4D4] px-3 py-1 text-xs font-medium text-[#173D32]">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Saving...
                </span>
              )}
              <button
                type="button"
                onClick={() => setAllExpanded(true)}
                className="inline-flex items-center gap-1 rounded-xl border border-[#DFD8C8] bg-white px-2.5 py-1.5 text-xs font-medium text-[#5A635E] transition hover:bg-[#FCFBF7] hover:text-[#252B28]"
              >
                <ChevronsUpDown className="h-3.5 w-3.5" />
                Expand All
              </button>
              <button
                type="button"
                onClick={() => setAllExpanded(false)}
                className="inline-flex items-center gap-1 rounded-xl border border-[#DFD8C8] bg-white px-2.5 py-1.5 text-xs font-medium text-[#5A635E] transition hover:bg-[#FCFBF7] hover:text-[#252B28]"
              >
                <ChevronsDownUp className="h-3.5 w-3.5" />
                Collapse All
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => openAddSubLocationModal(stops[0]?.id, 1)}
                className="inline-flex items-center gap-1 rounded-xl border border-[#173D32]/25 bg-[#EEF6EE] px-3 py-1.5 text-xs font-semibold text-[#173D32] transition hover:bg-[#D5E4D4] disabled:opacity-50"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Sub-Location
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => openInsertModal(0)}
                className="inline-flex items-center gap-1 rounded-xl border border-[#DFD8C8] bg-white px-3 py-1.5 text-xs font-medium text-[#252B28] transition hover:bg-[#FCFBF7] disabled:opacity-50"
              >
                <Plus className="h-3.5 w-3.5" />
                Add city at start
              </button>
              {embedded && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => openInsertModal(stops.length)}
                  className="inline-flex items-center gap-1 rounded-xl bg-[#173D32] px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-[#112E26] disabled:opacity-50"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add Main Location
                </button>
              )}
            </div>
          )}
        </div>

        {stops.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[#DFD8C8] bg-white p-12 text-center">
            <MapPin className="mx-auto h-8 w-8 text-[#8E9690]" />
            <h3 className="font-editorial mt-3 text-2xl text-[#252B28]">No main locations yet</h3>
            <p className="mx-auto mt-1 max-w-md text-sm text-[#5A635E]">
              Add your primary destinations (e.g., Bangalore, Mysore, Ooty) first, then add
              sightseeing spots under each city.
            </p>
            <button
              type="button"
              onClick={() => openInsertModal(0)}
              className="mt-5 inline-flex items-center gap-1.5 rounded-xl bg-[#173D32] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#112E26]"
            >
              <Plus className="h-4 w-4" />
              Add First Main Location
            </button>
          </div>
        ) : (
          <div className="relative pt-2 pl-8 sm:pl-11">
            {/* Vertical Timeline Spine */}
            {stops.length > 1 && (
              <div
                aria-hidden="true"
                className="absolute top-8 bottom-16 left-3 w-0.5 bg-[#D5E4D4] sm:left-4"
              />
            )}

            <div className="space-y-2">
              {stops.map((stop, idx) => {
                const nextStop = idx < stops.length - 1 ? stops[idx + 1] : null;
                const leg = nextStop ? legByPair.get(`${stop.id}->${nextStop.id}`) : null;
                const stopGroup = groupedByStopMap.get(stop.id);
                const stopSpend = stopSpendMap.get(stop.id) || null;
                const legSpend = leg ? legSpendMap.get(leg.id) || null : null;

                return (
                  <div key={stop.id} className="relative">
                    {/* Timeline Marker */}
                    <span
                      aria-hidden="true"
                      className="absolute top-6 -left-8 flex h-6 w-6 items-center justify-center rounded-full bg-[#173D32] text-xs font-bold text-white ring-4 ring-[#F7F4EC] sm:-left-11 sm:h-8 sm:w-8"
                    >
                      {idx + 1}
                    </span>

                    <StopCard
                      stop={stop}
                      index={idx}
                      totalStops={stops.length}
                      allStops={stops}
                      dayGroups={stopGroup?.days || []}
                      totalSubLocations={stopGroup?.totalCount || 0}
                      completedSubLocations={stopGroup?.completedCount || 0}
                      stopSpend={stopSpend}
                      tripCurrency={trip.currency}
                      isExpanded={!collapsedStopIds[stop.id]}
                      onToggleExpand={() => toggleStopExpand(stop.id)}
                      busy={busy}
                      isDragging={dragIndex === idx}
                      isDragOver={dragOverIndex === idx && dragIndex !== idx}
                      draggingSubLocationId={draggingSubLocationId}
                      onEdit={() => openEditModal(stop)}
                      onDelete={() => handleRequestDeleteStop(stop)}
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
                      onAddSubLocation={openAddSubLocationModal}
                      onEditSubLocation={openEditSubLocationModal}
                      onDeleteSubLocation={handleDeleteSubLocation}
                      onToggleSubLocationCompleted={handleToggleSubLocationCompleted}
                      onReorderSubLocation={handleReorderSubLocation}
                      onMoveSubLocation={handleMoveSubLocation}
                      onSubLocationDragStart={(subId) => setDraggingSubLocationId(subId)}
                      onSubLocationDragEnd={() => setDraggingSubLocationId(null)}
                      onConvertStopToSubLocation={handleConvertStopToSubLocation}
                    />

                    {nextStop && (
                      <RouteLegConnector
                        leg={leg}
                        fromStop={stop}
                        toStop={nextStop}
                        legIndex={idx}
                        legSpend={legSpend}
                        busy={busy}
                        onChangeMode={handleLegModeChange}
                        onInsertBetween={() => openInsertModal(idx + 1)}
                      />
                    )}
                  </div>
                );
              })}
            </div>

            <div className="mt-5 flex justify-center">
              <button
                type="button"
                disabled={busy}
                onClick={() => openInsertModal(stops.length)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-dashed border-[#C9C1AF] bg-white px-4 py-2.5 text-sm font-medium text-[#5A635E] transition hover:border-[#173D32] hover:bg-[#EEF6EE] hover:text-[#173D32] disabled:opacity-50"
              >
                <Plus className="h-4 w-4" />
                Add Main Location at End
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

      {subLocationModalState && (
        <SubLocationFormModal
          mode={subLocationModalState.mode}
          stops={stops}
          tripStartDate={trip.start_date}
          tripCurrency={trip.currency}
          defaultParentStopId={subLocationModalState.parentStopId}
          defaultDayNumber={subLocationModalState.dayNumber}
          initialSubLocation={subLocationModalState.subLocation || null}
          onClose={() => setSubLocationModalState(null)}
          onSubmit={handleSubLocationModalSubmit}
        />
      )}

      {/* Confirmation dialog when deleting a main stop that has nested sub-locations */}
      {pendingDeleteStop && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#10261F]/55 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl border border-[#E4DED0] bg-white p-6 shadow-2xl">
            <h3 className="font-editorial text-xl text-[#252B28]">
              Delete &ldquo;{pendingDeleteStop.stop.title}&rdquo;?
            </h3>
            <p className="mt-1.5 text-xs leading-relaxed text-[#5A635E]">
              This main location currently contains{' '}
              <strong className="text-[#252B28]">
                {pendingDeleteStop.nestedCount}{' '}
                {pendingDeleteStop.nestedCount === 1 ? 'place' : 'places'}
              </strong>
              . Choose whether to move them under another city before deleting or remove them too.
            </p>

            {stops.length > 1 && (
              <div className="mt-4 rounded-xl border border-[#E4DED0] bg-[#FCFBF7] p-3.5">
                <label className="mb-1.5 block text-xs font-semibold text-[#252B28]">
                  Reassign {pendingDeleteStop.nestedCount}{' '}
                  {pendingDeleteStop.nestedCount === 1 ? 'place' : 'places'} to:
                </label>
                <select
                  value={pendingDeleteStop.targetParentId}
                  onChange={(e) =>
                    setPendingDeleteStop((prev) => ({
                      ...prev,
                      targetParentId: e.target.value,
                    }))
                  }
                  className="w-full rounded-lg border border-[#DFD8C8] bg-white px-2.5 py-2 text-xs text-[#252B28]"
                >
                  {stops
                    .filter((s) => s.id !== pendingDeleteStop.stop.id)
                    .map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.title}
                      </option>
                    ))}
                </select>
                <button
                  type="button"
                  disabled={busy || !pendingDeleteStop.targetParentId}
                  onClick={() =>
                    executeDeleteStop(
                      pendingDeleteStop.stop,
                      pendingDeleteStop.targetParentId
                    )
                  }
                  className="mt-2.5 w-full rounded-xl bg-[#173D32] px-3 py-2 text-xs font-semibold text-white hover:bg-[#112E26] disabled:opacity-50"
                >
                  Move Places & Delete Stop
                </button>
              </div>
            )}

            <div className="mt-4 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingDeleteStop(null)}
                className="rounded-xl border border-[#DFD8C8] px-3.5 py-2 text-xs font-medium text-[#5A635E] hover:bg-[#F7F4EC]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => executeDeleteStop(pendingDeleteStop.stop, null)}
                className="rounded-xl bg-[#B43F2B] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#93301F] disabled:opacity-50"
              >
                Delete Stop & All {pendingDeleteStop.nestedCount}{' '}
                {pendingDeleteStop.nestedCount === 1 ? 'Place' : 'Places'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
