import { normalizeSubLocationCategory, sortSubLocations } from '../route/subLocations.js';
import { isValidLatLng } from '../maps/routeGeometry.js';
import { deleteStopAndPersist, fetchTripRouteDetails } from './trips.js';

export function isMissingSubLocationsTableError(error) {
  if (!error) return false;
  return (
    error.code === '42P01' ||
    error.code === 'PGRST205' ||
    String(error.message || '').toLowerCase().includes('sub_locations')
  );
}

export async function fetchTripSubLocations(supabase, tripId) {
  const { data, error } = await supabase
    .from('sub_locations')
    .select('*')
    .eq('trip_id', tripId)
    .order('day_number', { ascending: true })
    .order('sort_order', { ascending: true });

  if (error) {
    if (isMissingSubLocationsTableError(error)) {
      return {
        subLocations: [],
        migrationWarning:
          'Run supabase/migrations/007_hierarchical_sub_locations.sql in Supabase SQL Editor to enable nested sightseeing spots and activities.',
      };
    }
    throw error;
  }

  return {
    subLocations: sortSubLocations(data || []),
    migrationWarning: '',
  };
}

export async function createSubLocation(
  supabase,
  {
    tripId,
    parentStopId,
    userId,
    name,
    address = null,
    latitude = null,
    longitude = null,
    description = null,
    category = 'sightseeing',
    dayNumber = 1,
    plannedDate = null,
    plannedTime = null,
    suggestedDuration = null,
    durationMinutes = null,
    sortOrder = 0,
    estimatedCost = null,
    sourceAiSuggestionId = null,
  }
) {
  const hasCoords = isValidLatLng(latitude, longitude);
  const { data, error } = await supabase
    .from('sub_locations')
    .insert({
      trip_id: tripId,
      parent_stop_id: parentStopId,
      name: name.trim(),
      address: address?.trim() || null,
      latitude: hasCoords ? Number(latitude) : null,
      longitude: hasCoords ? Number(longitude) : null,
      description: description?.trim() || null,
      category: normalizeSubLocationCategory(category),
      day_number: Math.max(1, Math.round(Number(dayNumber) || 1)),
      planned_date: plannedDate || null,
      planned_time: plannedTime?.trim() || null,
      suggested_duration: suggestedDuration?.trim() || null,
      duration_minutes:
        durationMinutes !== null && durationMinutes !== undefined && durationMinutes !== ''
          ? Math.max(0, Math.round(Number(durationMinutes)))
          : null,
      sort_order: Math.max(0, Math.round(Number(sortOrder) || 0)),
      estimated_cost:
        estimatedCost !== null && estimatedCost !== undefined && estimatedCost !== ''
          ? Math.max(0, Number(estimatedCost))
          : null,
      source_ai_suggestion_id: sourceAiSuggestionId || null,
      created_by: userId,
    })
    .select('*')
    .single();

  if (error) throw error;
  return data;
}

export async function createSubLocationsBatch(supabase, items = []) {
  if (!items.length) return [];
  const rows = items.map((item) => {
    const hasCoords = isValidLatLng(item.latitude, item.longitude);
    return {
      trip_id: item.tripId,
      parent_stop_id: item.parentStopId,
      name: item.name.trim(),
      address: item.address?.trim() || null,
      latitude: hasCoords ? Number(item.latitude) : null,
      longitude: hasCoords ? Number(item.longitude) : null,
      description: item.description?.trim() || null,
      category: normalizeSubLocationCategory(item.category),
      day_number: Math.max(1, Math.round(Number(item.dayNumber) || 1)),
      planned_date: item.plannedDate || null,
      planned_time: item.plannedTime?.trim() || null,
      suggested_duration: item.suggestedDuration?.trim() || null,
      duration_minutes:
        item.durationMinutes !== null &&
        item.durationMinutes !== undefined &&
        item.durationMinutes !== ''
          ? Math.max(0, Math.round(Number(item.durationMinutes)))
          : null,
      sort_order: Math.max(0, Math.round(Number(item.sortOrder) || 0)),
      estimated_cost:
        item.estimatedCost !== null &&
        item.estimatedCost !== undefined &&
        item.estimatedCost !== ''
          ? Math.max(0, Number(item.estimatedCost))
          : null,
      source_ai_suggestion_id: item.sourceAiSuggestionId || null,
      created_by: item.userId,
    };
  });

  const { data, error } = await supabase.from('sub_locations').insert(rows).select('*');
  if (error) throw error;
  return sortSubLocations(data || []);
}

export async function updateSubLocationDetails(supabase, id, patch) {
  const payload = {};
  if ('parent_stop_id' in patch && patch.parent_stop_id) {
    payload.parent_stop_id = patch.parent_stop_id;
  }
  if ('name' in patch && patch.name?.trim()) {
    payload.name = patch.name.trim();
  }
  if ('address' in patch) {
    payload.address = patch.address?.trim() || null;
  }
  if ('description' in patch) {
    payload.description = patch.description?.trim() || null;
  }
  if ('category' in patch) {
    payload.category = normalizeSubLocationCategory(patch.category);
  }
  if ('day_number' in patch) {
    payload.day_number = Math.max(1, Math.round(Number(patch.day_number) || 1));
  }
  if ('planned_date' in patch) {
    payload.planned_date = patch.planned_date || null;
  }
  if ('planned_time' in patch) {
    payload.planned_time = patch.planned_time?.trim() || null;
  }
  if ('suggested_duration' in patch) {
    payload.suggested_duration = patch.suggested_duration?.trim() || null;
  }
  if ('duration_minutes' in patch) {
    payload.duration_minutes =
      patch.duration_minutes !== null &&
      patch.duration_minutes !== undefined &&
      patch.duration_minutes !== ''
        ? Math.max(0, Math.round(Number(patch.duration_minutes)))
        : null;
  }
  if ('estimated_cost' in patch) {
    payload.estimated_cost =
      patch.estimated_cost !== null &&
      patch.estimated_cost !== undefined &&
      patch.estimated_cost !== ''
        ? Math.max(0, Number(patch.estimated_cost))
        : null;
  }
  if ('sort_order' in patch) {
    payload.sort_order = Math.max(0, Math.round(Number(patch.sort_order) || 0));
  }
  if ('is_completed' in patch) {
    payload.is_completed = Boolean(patch.is_completed);
    payload.completed_at = payload.is_completed ? new Date().toISOString() : null;
  }
  if ('latitude' in patch || 'longitude' in patch) {
    if (isValidLatLng(patch.latitude, patch.longitude)) {
      payload.latitude = Number(patch.latitude);
      payload.longitude = Number(patch.longitude);
    } else {
      payload.latitude = null;
      payload.longitude = null;
    }
  }

  const { data, error } = await supabase
    .from('sub_locations')
    .update(payload)
    .eq('id', id)
    .select('*')
    .single();

  if (error) throw error;
  return data;
}

export async function toggleSubLocationCompleted(supabase, id, isCompleted) {
  return updateSubLocationDetails(supabase, id, { is_completed: Boolean(isCompleted) });
}

export async function deleteSubLocationById(supabase, id) {
  const { error } = await supabase.from('sub_locations').delete().eq('id', id);
  if (error) throw error;
}

export async function persistSubLocationOrderUpdates(supabase, changedRows = []) {
  if (!changedRows.length) return [];
  const results = await Promise.all(
    changedRows.map(async (row) => {
      const { data, error } = await supabase
        .from('sub_locations')
        .update({
          parent_stop_id: row.parent_stop_id,
          day_number: row.day_number,
          sort_order: row.sort_order,
        })
        .eq('id', row.id)
        .select('*')
        .single();
      if (error) throw error;
      return data;
    })
  );
  return results;
}

export async function reassignSubLocationsParent(supabase, fromParentStopId, toParentStopId) {
  const { data, error } = await supabase
    .from('sub_locations')
    .update({ parent_stop_id: toParentStopId })
    .eq('parent_stop_id', fromParentStopId)
    .select('*');
  if (error) throw error;
  return data || [];
}

/**
 * Safely converts an existing legacy flat stop into a nested sub-location
 * under `parentStopId`, preserving coordinates, notes, and expenses while
 * bridging primary intercity route legs.
 */
export async function convertLegacyStopToSubLocation(
  supabase,
  {
    tripId,
    userId,
    stop,
    parentStopId,
    dayNumber = 1,
    category = 'sightseeing',
    currentStops = [],
    currentLegs = [],
  }
) {
  const { data: rpcCreated, error: rpcError } = await supabase.rpc(
    'convert_stop_to_sub_location',
    {
      p_stop_id: stop.id,
      p_parent_stop_id: parentStopId,
      p_day_number: Math.max(1, Math.round(Number(dayNumber) || 1)),
      p_category: normalizeSubLocationCategory(category),
    }
  );

  if (!rpcError && rpcCreated) {
    const [routeDetails, subRes] = await Promise.all([
      fetchTripRouteDetails(supabase, tripId),
      fetchTripSubLocations(supabase, tripId),
    ]);
    return {
      createdSubLocation: rpcCreated,
      stops: routeDetails.stops,
      legs: routeDetails.legs,
      subLocations: subRes.subLocations,
    };
  }

  if (rpcError && rpcError.code !== 'PGRST202' && rpcError.code !== '42883') {
    throw rpcError;
  }

  // Fallback if migration 007 RPC is not deployed
  const created = await createSubLocation(supabase, {
    tripId,
    parentStopId,
    userId,
    name: stop.title,
    address: stop.address || stop.location_name,
    latitude: stop.latitude,
    longitude: stop.longitude,
    description: stop.description || stop.notes,
    category,
    dayNumber,
    durationMinutes: stop.duration_minutes,
    estimatedCost:
      stop.estimated_cost_paise != null
        ? Number((stop.estimated_cost_paise / 100).toFixed(2))
        : null,
  });

  await supabase
    .from('expenses')
    .update({ stop_id: parentStopId })
    .eq('trip_id', tripId)
    .eq('stop_id', stop.id);

  await supabase
    .from('sub_locations')
    .update({ parent_stop_id: parentStopId })
    .eq('trip_id', tripId)
    .eq('parent_stop_id', stop.id);

  const routeResult = await deleteStopAndPersist(supabase, {
    tripId,
    userId,
    currentStops,
    currentLegs,
    stopId: stop.id,
  });

  const subRes = await fetchTripSubLocations(supabase, tripId);

  return {
    createdSubLocation: created,
    stops: routeResult.stops,
    legs: routeResult.legs,
    subLocations: subRes.subLocations,
  };
}
