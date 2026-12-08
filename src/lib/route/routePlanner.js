import { normalizeTravelMode } from './travelModes.js';

export function sortStops(stops = []) {
  return [...stops].sort((a, b) => {
    const orderDiff = (a.stop_order ?? 0) - (b.stop_order ?? 0);
    if (orderDiff !== 0) return orderDiff;
    return String(a.id).localeCompare(String(b.id));
  });
}

export function sortLegs(legs = []) {
  return [...legs].sort((a, b) => (a.leg_order ?? 0) - (b.leg_order ?? 0));
}

export function normalizeStopOrders(stops = []) {
  return stops.map((stop, index) => ({
    ...stop,
    stop_order: index,
  }));
}

/**
 * Reconciles consecutive route legs for an ordered list of stops.
 * Preserves existing legs whose (from_stop_id, to_stop_id) pair still exists,
 * creates missing consecutive legs, and marks obsolete legs for deletion.
 */
export function reconcileRouteLegs(orderedStops = [], existingLegs = [], options = {}) {
  const { inheritedModesByPair = {}, defaultMode = 'car', tripId = null } = options;
  const resolvedTripId = tripId || orderedStops[0]?.trip_id || existingLegs[0]?.trip_id || null;

  const existingByPair = new Map();
  for (const leg of existingLegs) {
    const key = `${leg.from_stop_id}->${leg.to_stop_id}`;
    if (!existingByPair.has(key)) {
      existingByPair.set(key, leg);
    }
  }

  const nextLegs = [];
  const legsToInsert = [];
  const legsToUpdateOrder = [];
  const keptLegIds = new Set();

  for (let i = 0; i < orderedStops.length - 1; i += 1) {
    const fromStop = orderedStops[i];
    const toStop = orderedStops[i + 1];
    const pairKey = `${fromStop.id}->${toStop.id}`;
    const existing = existingByPair.get(pairKey);

    if (existing) {
      keptLegIds.add(existing.id);
      const updated = {
        ...existing,
        leg_order: i,
      };
      nextLegs.push(updated);
      if (existing.leg_order !== i) {
        legsToUpdateOrder.push({ id: existing.id, leg_order: i });
      }
    } else {
      const mode = normalizeTravelMode(inheritedModesByPair[pairKey] || defaultMode);
      const newLeg = {
        trip_id: resolvedTripId,
        from_stop_id: fromStop.id,
        to_stop_id: toStop.id,
        transport_mode: mode,
        leg_order: i,
      };
      nextLegs.push(newLeg);
      legsToInsert.push(newLeg);
    }
  }

  const legsToDelete = existingLegs.filter((leg) => !keptLegIds.has(leg.id));

  return {
    nextLegs,
    legsToInsert,
    legsToUpdateOrder,
    legsToDelete,
  };
}

/**
 * Computes updated stops and route legs when inserting a stop at `insertIndex`
 * (e.g., inserting between two existing stops).
 */
export function computeInsertStopPlan(
  currentStops = [],
  existingLegs = [],
  newStop,
  insertIndex,
  legModes = {}
) {
  const ordered = sortStops(currentStops);
  const clampedIndex = Math.max(0, Math.min(insertIndex, ordered.length));

  const prevStop = clampedIndex > 0 ? ordered[clampedIndex - 1] : null;
  const nextStop = clampedIndex < ordered.length ? ordered[clampedIndex] : null;

  const inheritedModesByPair = {};
  if (prevStop && nextStop) {
    const replacedLeg = existingLegs.find(
      (leg) => leg.from_stop_id === prevStop.id && leg.to_stop_id === nextStop.id
    );
    const fallbackMode = replacedLeg?.transport_mode || 'car';
    inheritedModesByPair[`${prevStop.id}->${newStop.id}`] =
      legModes.incomingMode || fallbackMode;
    inheritedModesByPair[`${newStop.id}->${nextStop.id}`] =
      legModes.outgoingMode || fallbackMode;
  } else if (prevStop) {
    inheritedModesByPair[`${prevStop.id}->${newStop.id}`] = legModes.incomingMode || 'car';
  } else if (nextStop) {
    inheritedModesByPair[`${newStop.id}->${nextStop.id}`] = legModes.outgoingMode || 'car';
  }

  const withInserted = [
    ...ordered.slice(0, clampedIndex),
    newStop,
    ...ordered.slice(clampedIndex),
  ];
  const nextStops = normalizeStopOrders(withInserted);
  const legPlan = reconcileRouteLegs(nextStops, existingLegs, {
    inheritedModesByPair,
    tripId: newStop.trip_id,
  });

  return {
    nextStops,
    ...legPlan,
  };
}

/**
 * Computes updated stops and route legs when moving a stop from `fromIndex` to `toIndex`.
 */
export function computeReorderStopPlan(currentStops = [], existingLegs = [], fromIndex, toIndex) {
  const ordered = sortStops(currentStops);
  if (
    fromIndex < 0 ||
    fromIndex >= ordered.length ||
    toIndex < 0 ||
    toIndex >= ordered.length ||
    fromIndex === toIndex
  ) {
    return {
      nextStops: ordered,
      ...reconcileRouteLegs(ordered, existingLegs),
    };
  }

  const movedList = [...ordered];
  const [moved] = movedList.splice(fromIndex, 1);
  movedList.splice(toIndex, 0, moved);

  const nextStops = normalizeStopOrders(movedList);
  const legPlan = reconcileRouteLegs(nextStops, existingLegs);

  return {
    nextStops,
    ...legPlan,
  };
}

/**
 * Computes updated stops and route legs when deleting a stop by ID.
 * If a middle stop B is deleted between A and C, A->C inherits A->B's travel mode.
 */
export function computeDeleteStopPlan(currentStops = [], existingLegs = [], stopId) {
  const ordered = sortStops(currentStops);
  const removeIdx = ordered.findIndex((s) => s.id === stopId);
  if (removeIdx === -1) {
    return {
      nextStops: ordered,
      ...reconcileRouteLegs(ordered, existingLegs),
    };
  }

  const prevStop = removeIdx > 0 ? ordered[removeIdx - 1] : null;
  const removedStop = ordered[removeIdx];
  const nextStop = removeIdx < ordered.length - 1 ? ordered[removeIdx + 1] : null;

  const inheritedModesByPair = {};
  if (prevStop && nextStop) {
    const incomingLeg = existingLegs.find(
      (leg) => leg.from_stop_id === prevStop.id && leg.to_stop_id === removedStop.id
    );
    inheritedModesByPair[`${prevStop.id}->${nextStop.id}`] =
      incomingLeg?.transport_mode || 'car';
  }

  const remaining = ordered.filter((s) => s.id !== stopId);
  const nextStops = normalizeStopOrders(remaining);
  const remainingLegs = existingLegs.filter(
    (leg) => leg.from_stop_id !== stopId && leg.to_stop_id !== stopId
  );

  const legPlan = reconcileRouteLegs(nextStops, remainingLegs, {
    inheritedModesByPair,
    tripId: ordered[0]?.trip_id || null,
  });

  return {
    nextStops,
    ...legPlan,
  };
}

export function formatDuration(minutes) {
  if (minutes === null || minutes === undefined || Number.isNaN(Number(minutes))) {
    return '';
  }
  const total = Math.max(0, Math.round(Number(minutes)));
  const hours = Math.floor(total / 60);
  const mins = total % 60;
  if (hours === 0) return `${mins}m`;
  if (mins === 0) return `${hours}h`;
  return `${hours}h ${mins}m`;
}

export function computeDurationFromTimes(arrivalIso, departureIso) {
  if (!arrivalIso || !departureIso) return null;
  const start = new Date(arrivalIso).getTime();
  const end = new Date(departureIso).getTime();
  if (Number.isNaN(start) || Number.isNaN(end) || end < start) return null;
  return Math.round((end - start) / 60000);
}
