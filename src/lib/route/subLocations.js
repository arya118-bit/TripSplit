export const SUB_LOCATION_CATEGORIES = [
  { value: 'sightseeing', label: 'Sightseeing', badgeClass: 'bg-teal-50 text-teal-800 border-teal-200', dotColor: '#0d9488' },
  { value: 'food', label: 'Food & Cafe', badgeClass: 'bg-orange-50 text-orange-800 border-orange-200', dotColor: '#ea580c' },
  { value: 'restaurant', label: 'Restaurant', badgeClass: 'bg-amber-50 text-amber-800 border-amber-200', dotColor: '#d97706' },
  { value: 'nature', label: 'Nature & Parks', badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200', dotColor: '#059669' },
  { value: 'history', label: 'History & Culture', badgeClass: 'bg-purple-50 text-purple-800 border-purple-200', dotColor: '#7c3aed' },
  { value: 'adventure', label: 'Adventure', badgeClass: 'bg-sky-50 text-sky-800 border-sky-200', dotColor: '#0284c7' },
  { value: 'shopping', label: 'Shopping', badgeClass: 'bg-pink-50 text-pink-800 border-pink-200', dotColor: '#db2777' },
  { value: 'relaxation', label: 'Relaxation', badgeClass: 'bg-indigo-50 text-indigo-800 border-indigo-200', dotColor: '#4f46e5' },
  { value: 'activity', label: 'Activity', badgeClass: 'bg-cyan-50 text-cyan-800 border-cyan-200', dotColor: '#0891b2' },
  { value: 'stay', label: 'Stay / Check-in', badgeClass: 'bg-violet-50 text-violet-800 border-violet-200', dotColor: '#6d28d9' },
  { value: 'other', label: 'Other', badgeClass: 'bg-slate-100 text-slate-700 border-slate-200', dotColor: '#475569' },
];

const CATEGORY_MAP = new Map(SUB_LOCATION_CATEGORIES.map((c) => [c.value, c]));

export function normalizeSubLocationCategory(category) {
  const key = String(category || 'sightseeing').trim().toLowerCase();
  if (CATEGORY_MAP.has(key)) return key;
  if (key.includes('food') || key.includes('dining') || key.includes('cafe')) return 'food';
  if (key.includes('restaur')) return 'restaurant';
  if (key.includes('nature') || key.includes('park') || key.includes('garden') || key.includes('lake')) return 'nature';
  if (key.includes('hist') || key.includes('temple') || key.includes('palace') || key.includes('museum') || key.includes('fort')) return 'history';
  if (key.includes('advent') || key.includes('trek') || key.includes('hike')) return 'adventure';
  if (key.includes('shop') || key.includes('market')) return 'shopping';
  if (key.includes('relax') || key.includes('spa')) return 'relaxation';
  if (key.includes('stay') || key.includes('hotel')) return 'stay';
  return 'sightseeing';
}

export function getSubLocationCategoryMeta(category) {
  const normalized = normalizeSubLocationCategory(category);
  return CATEGORY_MAP.get(normalized) || SUB_LOCATION_CATEGORIES[0];
}

export function sortSubLocations(subLocations = []) {
  return [...subLocations].sort((a, b) => {
    const dayDiff = (a.day_number ?? 1) - (b.day_number ?? 1);
    if (dayDiff !== 0) return dayDiff;
    const orderDiff = (a.sort_order ?? 0) - (b.sort_order ?? 0);
    if (orderDiff !== 0) return orderDiff;
    return String(a.id || '').localeCompare(String(b.id || ''));
  });
}

/**
 * Computes YYYY-MM-DD planned date from trip start_date and 1-based dayNumber.
 */
export function computeDayDateForTrip(tripStartDate, dayNumber) {
  if (!tripStartDate || !Number.isInteger(dayNumber) || dayNumber < 1) return null;
  const base = new Date(`${tripStartDate}T00:00:00Z`);
  if (Number.isNaN(base.getTime())) return null;
  base.setUTCDate(base.getUTCDate() + (dayNumber - 1));
  return base.toISOString().slice(0, 10);
}

/**
 * Groups sub-locations by parent main location (stop.id) and day_number.
 * Preserves the exact main location sequence from `stops`.
 */
export function groupSubLocationsByParentAndDay(stops = [], subLocations = []) {
  const byParent = new Map();
  for (const stop of stops) {
    byParent.set(stop.id, new Map());
  }

  for (const sub of sortSubLocations(subLocations)) {
    const dayMap = byParent.get(sub.parent_stop_id);
    if (!dayMap) continue;
    const dayNum = Math.max(1, Number(sub.day_number) || 1);
    if (!dayMap.has(dayNum)) {
      dayMap.set(dayNum, {
        dayNumber: dayNum,
        plannedDate: sub.planned_date || null,
        items: [],
      });
    }
    const bucket = dayMap.get(dayNum);
    if (!bucket.plannedDate && sub.planned_date) {
      bucket.plannedDate = sub.planned_date;
    }
    bucket.items.push(sub);
  }

  return stops.map((stop) => {
    const dayMap = byParent.get(stop.id) || new Map();
    const days = [...dayMap.values()].sort((a, b) => a.dayNumber - b.dayNumber);
    const totalCount = days.reduce((sum, d) => sum + d.items.length, 0);
    const completedCount = days.reduce(
      (sum, d) => sum + d.items.filter((i) => i.is_completed).length,
      0
    );
    return {
      stop,
      days,
      totalCount,
      completedCount,
    };
  });
}

/**
 * Moves a sub-location to a target parent stop, day number, and insertion index,
 * returning the updated full list and only the rows whose parent/day/sort_order changed.
 */
export function computeMoveSubLocationPlan(
  allSubLocations = [],
  subLocationId,
  targetParentStopId,
  targetDayNumber = 1,
  targetIndex = null
) {
  const targetDay = Math.max(1, Math.round(Number(targetDayNumber) || 1));
  const item = allSubLocations.find((s) => s.id === subLocationId);
  if (!item) {
    return { nextSubLocations: allSubLocations, changedRows: [] };
  }

  const prevParentId = item.parent_stop_id;
  const prevDay = Math.max(1, Number(item.day_number) || 1);

  const withoutMoved = allSubLocations.filter((s) => s.id !== subLocationId);

  const targetBucket = sortSubLocations(
    withoutMoved.filter(
      (s) => s.parent_stop_id === targetParentStopId && (Number(s.day_number) || 1) === targetDay
    )
  );

  const clampedIdx =
    targetIndex === null || targetIndex === undefined
      ? targetBucket.length
      : Math.max(0, Math.min(Number(targetIndex), targetBucket.length));

  const movedItem = {
    ...item,
    parent_stop_id: targetParentStopId,
    day_number: targetDay,
  };

  targetBucket.splice(clampedIdx, 0, movedItem);

  const updatedTargetBucket = targetBucket.map((entry, idx) => ({
    ...entry,
    sort_order: idx,
  }));

  let updatedSourceBucket = [];
  if (prevParentId !== targetParentStopId || prevDay !== targetDay) {
    updatedSourceBucket = sortSubLocations(
      withoutMoved.filter(
        (s) => s.parent_stop_id === prevParentId && (Number(s.day_number) || 1) === prevDay
      )
    ).map((entry, idx) => ({
      ...entry,
      sort_order: idx,
    }));
  }

  const replacements = new Map();
  for (const row of updatedTargetBucket) replacements.set(row.id, row);
  for (const row of updatedSourceBucket) replacements.set(row.id, row);

  const prevById = new Map(allSubLocations.map((s) => [s.id, s]));
  const nextSubLocations = sortSubLocations(
    allSubLocations.map((s) => replacements.get(s.id) || s)
  );

  const changedRows = [];
  for (const nextRow of nextSubLocations) {
    const oldRow = prevById.get(nextRow.id);
    if (
      !oldRow ||
      oldRow.parent_stop_id !== nextRow.parent_stop_id ||
      (oldRow.day_number ?? 1) !== (nextRow.day_number ?? 1) ||
      (oldRow.sort_order ?? 0) !== (nextRow.sort_order ?? 0)
    ) {
      changedRows.push(nextRow);
    }
  }

  return {
    nextSubLocations,
    changedRows,
  };
}

/**
 * Reorders a sub-location within the same (parent_stop_id, day_number) bucket.
 */
export function computeReorderSubLocationPlan(
  allSubLocations = [],
  parentStopId,
  dayNumber,
  fromIndex,
  toIndex
) {
  const dayBucket = sortSubLocations(
    allSubLocations.filter(
      (s) => s.parent_stop_id === parentStopId && (Number(s.day_number) || 1) === dayNumber
    )
  );
  if (
    fromIndex < 0 ||
    fromIndex >= dayBucket.length ||
    toIndex < 0 ||
    toIndex >= dayBucket.length ||
    fromIndex === toIndex
  ) {
    return { nextSubLocations: allSubLocations, changedRows: [] };
  }

  const moved = dayBucket[fromIndex];
  return computeMoveSubLocationPlan(allSubLocations, moved.id, parentStopId, dayNumber, toIndex);
}

/**
 * Computes optional local sightseeing paths per main city, strictly separate from intercity route_legs.
 */
export function computeLocalSightseeingPaths(
  stops = [],
  subLocations = [],
  { cityStopId = 'all', dayNumber = 'all' } = {}
) {
  const stopMap = new Map(stops.map((s) => [s.id, s]));
  const paths = [];

  for (const stop of stops) {
    if (cityStopId !== 'all' && stop.id !== cityStopId) continue;

    const matchingSubs = sortSubLocations(
      subLocations.filter((sub) => {
        if (sub.parent_stop_id !== stop.id) return false;
        if (dayNumber !== 'all' && Number(sub.day_number) !== Number(dayNumber)) return false;
        return (
          sub.latitude !== null &&
          sub.latitude !== undefined &&
          sub.longitude !== null &&
          sub.longitude !== undefined &&
          Number.isFinite(Number(sub.latitude)) &&
          Number.isFinite(Number(sub.longitude))
        );
      })
    );

    if (matchingSubs.length < 2) continue;

    paths.push({
      parentStopId: stop.id,
      parentTitle: stopMap.get(stop.id)?.title || 'City',
      points: matchingSubs.map((s) => [Number(s.latitude), Number(s.longitude)]),
      subLocations: matchingSubs,
    });
  }

  return paths;
}
