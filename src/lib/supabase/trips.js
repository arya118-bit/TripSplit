import {
  computeDeleteStopPlan,
  computeInsertStopPlan,
  computeReorderStopPlan,
  sortLegs,
  sortStops,
} from '../route/routePlanner.js';
import { normalizeTravelMode } from '../route/travelModes.js';
import { isValidLatLng } from '../maps/routeGeometry.js';

export async function fetchUserTrips(supabase) {
  const { data, error } = await supabase
    .from('trips')
    .select(`
      id,
      title,
      description,
      origin,
      destination,
      start_date,
      end_date,
      currency,
      budget_paise,
      invite_code,
      created_by,
      created_at,
      stops(count),
      trip_members(role, user_id, left_at),
      expenses(amount_paise)
    `)
    .order('created_at', { ascending: false });

  if (error) throw error;
  return data || [];
}

export async function createTripWithRoute(
  supabase,
  {
    title,
    origin,
    destination,
    originCoords = null,
    destinationCoords = null,
    startDate,
    endDate,
    currency,
    initialMode = 'car',
    description = '',
    budgetPaise = null,
  }
) {
  const trimmedTitle = title.trim();
  const trimmedOrigin = origin.trim();
  const trimmedDestination = destination.trim();
  const validOriginCoords = isValidLatLng(originCoords?.latitude, originCoords?.longitude)
    ? { latitude: Number(originCoords.latitude), longitude: Number(originCoords.longitude) }
    : null;
  const validDestCoords = isValidLatLng(destinationCoords?.latitude, destinationCoords?.longitude)
    ? {
        latitude: Number(destinationCoords.latitude),
        longitude: Number(destinationCoords.longitude),
      }
    : null;

  // Prefer atomic PostgreSQL RPC when migration 005 is applied
  const { data: rpcTrip, error: rpcError } = await supabase.rpc('create_trip_with_route', {
    p_title: trimmedTitle,
    p_origin: trimmedOrigin,
    p_destination: trimmedDestination,
    p_start_date: startDate || null,
    p_end_date: endDate || null,
    p_currency: currency || 'INR',
    p_initial_mode: normalizeTravelMode(initialMode),
    p_description: description?.trim() || null,
  });

  if (!rpcError && rpcTrip) {
    if (budgetPaise !== null && budgetPaise !== undefined && Number.isInteger(budgetPaise)) {
      await supabase
        .from('trips')
        .update({ budget_paise: budgetPaise })
        .eq('id', rpcTrip.id);
      rpcTrip.budget_paise = budgetPaise;
    }
    if (validOriginCoords || validDestCoords) {
      const { data: createdStops } = await supabase
        .from('stops')
        .select('id, stop_order')
        .eq('trip_id', rpcTrip.id)
        .order('stop_order', { ascending: true });

      if (Array.isArray(createdStops) && createdStops.length >= 2) {
        if (validOriginCoords && createdStops[0]?.id) {
          await supabase
            .from('stops')
            .update(validOriginCoords)
            .eq('id', createdStops[0].id);
        }
        if (validDestCoords && createdStops[1]?.id) {
          await supabase
            .from('stops')
            .update(validDestCoords)
            .eq('id', createdStops[1].id);
        }
      }
    }
    return rpcTrip;
  }

  // Fallback for pre-005 databases
  if (rpcError && rpcError.code !== 'PGRST202' && rpcError.code !== '42883') {
    throw rpcError;
  }

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    throw new Error('You must be signed in to create a trip.');
  }

  const { data: trip, error: tripError } = await supabase
    .from('trips')
    .insert({
      title: trimmedTitle,
      description: description?.trim() || null,
      origin: trimmedOrigin,
      destination: trimmedDestination,
      start_date: startDate || null,
      end_date: endDate || null,
      currency: currency || 'INR',
      budget_paise:
        budgetPaise !== null && budgetPaise !== undefined && Number.isInteger(budgetPaise)
          ? budgetPaise
          : null,
      created_by: user.id,
    })
    .select('*')
    .single();

  if (tripError) throw tripError;

  // Initialize Origin (0) and Destination (1) stops + initial connecting leg
  const { data: createdStops, error: stopsError } = await supabase
    .from('stops')
    .insert([
      {
        trip_id: trip.id,
        title: trimmedOrigin,
        location_name: trimmedOrigin,
        latitude: validOriginCoords?.latitude ?? null,
        longitude: validOriginCoords?.longitude ?? null,
        stop_order: 0,
        created_by: user.id,
      },
      {
        trip_id: trip.id,
        title: trimmedDestination,
        location_name: trimmedDestination,
        latitude: validDestCoords?.latitude ?? null,
        longitude: validDestCoords?.longitude ?? null,
        stop_order: 1,
        created_by: user.id,
      },
    ])
    .select('*')
    .order('stop_order', { ascending: true });

  if (stopsError) throw stopsError;

  if (createdStops && createdStops.length === 2) {
    const { error: legError } = await supabase.from('route_legs').insert({
      trip_id: trip.id,
      from_stop_id: createdStops[0].id,
      to_stop_id: createdStops[1].id,
      transport_mode: normalizeTravelMode(initialMode),
      leg_order: 0,
      created_by: user.id,
    });

    if (legError) throw legError;
  }

  return trip;
}

export async function joinTripByInviteCode(supabase, inviteCode) {
  const { data, error } = await supabase.rpc('join_trip_by_code', {
    p_invite_code: inviteCode.trim().toUpperCase(),
  });
  if (error) throw error;
  return data;
}

export async function fetchTripRouteDetails(supabase, tripId) {
  const [tripRes, stopsRes, legsRes] = await Promise.all([
    supabase.from('trips').select('*').eq('id', tripId).single(),
    supabase
      .from('stops')
      .select('*')
      .eq('trip_id', tripId)
      .order('stop_order', { ascending: true }),
    supabase
      .from('route_legs')
      .select('*')
      .eq('trip_id', tripId)
      .order('leg_order', { ascending: true }),
  ]);

  if (tripRes.error) throw tripRes.error;
  if (stopsRes.error) throw stopsRes.error;
  if (legsRes.error) throw legsRes.error;

  return {
    trip: tripRes.data,
    stops: sortStops(stopsRes.data || []),
    legs: sortLegs(legsRes.data || []),
  };
}

async function syncStopOrdersInDb(supabase, nextStops, previousStops) {
  const prevOrderById = new Map(previousStops.map((s) => [s.id, s.stop_order]));
  const updates = nextStops.filter((s) => prevOrderById.get(s.id) !== s.stop_order);

  if (updates.length === 0) return;

  await Promise.all(
    updates.map(async (stop) => {
      const { error } = await supabase
        .from('stops')
        .update({ stop_order: stop.stop_order })
        .eq('id', stop.id);
      if (error) throw error;
    })
  );
}

async function syncLegsInDb(supabase, tripId, userId, legPlan) {
  if (legPlan.legsToDelete.length > 0) {
    const deleteIds = legPlan.legsToDelete.map((l) => l.id).filter(Boolean);
    if (deleteIds.length > 0) {
      const { error } = await supabase.from('route_legs').delete().in('id', deleteIds);
      if (error) throw error;
    }
  }

  if (legPlan.legsToUpdateOrder.length > 0) {
    await Promise.all(
      legPlan.legsToUpdateOrder.map(async (leg) => {
        const { error } = await supabase
          .from('route_legs')
          .update({ leg_order: leg.leg_order })
          .eq('id', leg.id);
        if (error) throw error;
      })
    );
  }

  if (legPlan.legsToInsert.length > 0) {
    const rows = legPlan.legsToInsert.map((leg) => ({
      trip_id: tripId,
      from_stop_id: leg.from_stop_id,
      to_stop_id: leg.to_stop_id,
      transport_mode: normalizeTravelMode(leg.transport_mode),
      leg_order: leg.leg_order,
      created_by: userId,
    }));

    const { error } = await supabase.from('route_legs').insert(rows);
    if (error) throw error;
  }

  const { data: freshLegs, error: fetchError } = await supabase
    .from('route_legs')
    .select('*')
    .eq('trip_id', tripId)
    .order('leg_order', { ascending: true });

  if (fetchError) throw fetchError;
  return sortLegs(freshLegs || []);
}

export async function insertStopAndPersist(
  supabase,
  { tripId, userId, currentStops, currentLegs, stopInput, insertIndex, incomingMode, outgoingMode }
) {
  const durationVal =
    stopInput.duration_minutes !== '' &&
    stopInput.duration_minutes !== null &&
    stopInput.duration_minutes !== undefined
      ? Number(stopInput.duration_minutes)
      : null;

  const hasValidCoords = isValidLatLng(stopInput.latitude, stopInput.longitude);
  const latitudeVal = hasValidCoords ? Number(stopInput.latitude) : null;
  const longitudeVal = hasValidCoords ? Number(stopInput.longitude) : null;

  // Prefer atomic PostgreSQL RPC when migration 005 is applied
  const { data: rpcInsertedStop, error: rpcError } = await supabase.rpc('insert_stop_with_route', {
    p_trip_id: tripId,
    p_title: stopInput.title.trim(),
    p_location_name: stopInput.location_name?.trim() || stopInput.title.trim(),
    p_arrival_at: stopInput.arrival_at || null,
    p_departure_at: stopInput.departure_at || null,
    p_duration_minutes: durationVal,
    p_notes: stopInput.notes?.trim() || null,
    p_insert_index: insertIndex,
    p_incoming_mode: normalizeTravelMode(incomingMode),
    p_outgoing_mode: normalizeTravelMode(outgoingMode),
  });

  if (!rpcError) {
    if (hasValidCoords && rpcInsertedStop?.id) {
      await supabase
        .from('stops')
        .update({ latitude: latitudeVal, longitude: longitudeVal })
        .eq('id', rpcInsertedStop.id);
    }
    const fresh = await fetchTripRouteDetails(supabase, tripId);
    return { stops: fresh.stops, legs: fresh.legs };
  }

  if (rpcError.code !== 'PGRST202' && rpcError.code !== '42883') {
    throw rpcError;
  }

  const { data: insertedStop, error: insertError } = await supabase
    .from('stops')
    .insert({
      trip_id: tripId,
      title: stopInput.title.trim(),
      location_name: stopInput.location_name?.trim() || stopInput.title.trim(),
      latitude: latitudeVal,
      longitude: longitudeVal,
      arrival_at: stopInput.arrival_at || null,
      departure_at: stopInput.departure_at || null,
      duration_minutes: durationVal,
      notes: stopInput.notes?.trim() || null,
      stop_order: insertIndex,
      created_by: userId,
    })
    .select('*')
    .single();

  if (insertError) throw insertError;

  const plan = computeInsertStopPlan(currentStops, currentLegs, insertedStop, insertIndex, {
    incomingMode,
    outgoingMode,
  });

  await syncStopOrdersInDb(supabase, plan.nextStops, currentStops);
  const nextLegs = await syncLegsInDb(supabase, tripId, userId, plan);

  return {
    stops: plan.nextStops,
    legs: nextLegs,
  };
}

export async function updateStopDetails(supabase, stopId, stopInput) {
  const payload = {
    title: stopInput.title.trim(),
    location_name: stopInput.location_name?.trim() || stopInput.title.trim(),
    arrival_at: stopInput.arrival_at || null,
    departure_at: stopInput.departure_at || null,
    duration_minutes:
      stopInput.duration_minutes !== '' &&
      stopInput.duration_minutes !== null &&
      stopInput.duration_minutes !== undefined
        ? Number(stopInput.duration_minutes)
        : null,
    notes: stopInput.notes?.trim() || null,
  };

  if ('latitude' in stopInput || 'longitude' in stopInput) {
    if (isValidLatLng(stopInput.latitude, stopInput.longitude)) {
      payload.latitude = Number(stopInput.latitude);
      payload.longitude = Number(stopInput.longitude);
    } else {
      payload.latitude = null;
      payload.longitude = null;
    }
  }

  const { data, error } = await supabase
    .from('stops')
    .update(payload)
    .eq('id', stopId)
    .select('*')
    .single();

  if (error) throw error;
  return data;
}

export async function reorderStopsAndPersist(
  supabase,
  { tripId, userId, currentStops, currentLegs, fromIndex, toIndex }
) {
  const plan = computeReorderStopPlan(currentStops, currentLegs, fromIndex, toIndex);

  const { error: rpcError } = await supabase.rpc('apply_trip_route_plan', {
    p_trip_id: tripId,
    p_delete_stop_id: null,
    p_stop_orders: plan.nextStops.map((s) => ({ id: s.id, stop_order: s.stop_order })),
    p_delete_leg_ids: plan.legsToDelete.map((l) => l.id).filter(Boolean),
    p_update_legs: plan.legsToUpdateOrder,
    p_insert_legs: plan.legsToInsert.map((l) => ({
      from_stop_id: l.from_stop_id,
      to_stop_id: l.to_stop_id,
      transport_mode: normalizeTravelMode(l.transport_mode),
      leg_order: l.leg_order,
    })),
  });

  if (!rpcError) {
    const fresh = await fetchTripRouteDetails(supabase, tripId);
    return { stops: fresh.stops, legs: fresh.legs };
  }

  if (rpcError.code !== 'PGRST202' && rpcError.code !== '42883') {
    throw rpcError;
  }

  await syncStopOrdersInDb(supabase, plan.nextStops, currentStops);
  const nextLegs = await syncLegsInDb(supabase, tripId, userId, plan);

  return {
    stops: plan.nextStops,
    legs: nextLegs,
  };
}

export async function deleteStopAndPersist(
  supabase,
  { tripId, userId, currentStops, currentLegs, stopId }
) {
  const plan = computeDeleteStopPlan(currentStops, currentLegs, stopId);

  const { error: rpcError } = await supabase.rpc('apply_trip_route_plan', {
    p_trip_id: tripId,
    p_delete_stop_id: stopId,
    p_stop_orders: plan.nextStops.map((s) => ({ id: s.id, stop_order: s.stop_order })),
    p_delete_leg_ids: [],
    p_update_legs: plan.legsToUpdateOrder,
    p_insert_legs: plan.legsToInsert.map((l) => ({
      from_stop_id: l.from_stop_id,
      to_stop_id: l.to_stop_id,
      transport_mode: normalizeTravelMode(l.transport_mode),
      leg_order: l.leg_order,
    })),
  });

  if (!rpcError) {
    const fresh = await fetchTripRouteDetails(supabase, tripId);
    return { stops: fresh.stops, legs: fresh.legs };
  }

  if (rpcError.code !== 'PGRST202' && rpcError.code !== '42883') {
    throw rpcError;
  }

  const { error: deleteError } = await supabase.from('stops').delete().eq('id', stopId);
  if (deleteError) throw deleteError;

  await syncStopOrdersInDb(supabase, plan.nextStops, currentStops);
  const nextLegs = await syncLegsInDb(supabase, tripId, userId, plan);

  return {
    stops: plan.nextStops,
    legs: nextLegs,
  };
}

export async function updateLegTravelMode(supabase, legId, transportMode) {
  const { data, error } = await supabase
    .from('route_legs')
    .update({ transport_mode: normalizeTravelMode(transportMode) })
    .eq('id', legId)
    .select('*')
    .single();

  if (error) throw error;
  return data;
}

export async function updateTripBudget(supabase, tripId, budgetPaise, expectedUpdatedAt = null) {
  let query = supabase
    .from('trips')
    .update({ budget_paise: budgetPaise })
    .eq('id', tripId);

  if (expectedUpdatedAt) {
    query = query.eq('updated_at', expectedUpdatedAt);
  }

  const { data, error } = await query.select('*').maybeSingle();

  if (error) throw error;
  if (!data) {
    const conflictErr = new Error(
      'This trip was updated by another member. Refresh the page to load the latest budget before saving.'
    );
    conflictErr.code = 'CONCURRENT_MODIFICATION';
    throw conflictErr;
  }
  return data;
}

export async function updateTripDetails(
  supabase,
  tripId,
  {
    title,
    origin,
    destination,
    startDate,
    endDate,
    currency,
    description,
    budgetPaise,
    expectedUpdatedAt = null,
  }
) {
  const trimmedTitle = String(title || '').trim();
  if (!trimmedTitle) {
    throw new Error('Trip title is required.');
  }
  if (startDate && endDate && endDate < startDate) {
    throw new Error('End date must be on or after the start date.');
  }

  const payload = {
    title: trimmedTitle,
    origin: origin !== undefined ? String(origin || '').trim() || null : undefined,
    destination: destination !== undefined ? String(destination || '').trim() || null : undefined,
    start_date: startDate || null,
    end_date: endDate || null,
    currency: currency ? String(currency).trim().toUpperCase().slice(0, 3) : 'INR',
    description: description !== undefined ? String(description || '').trim() || null : undefined,
  };

  if (budgetPaise !== undefined) {
    payload.budget_paise =
      budgetPaise !== null && Number.isInteger(budgetPaise) ? budgetPaise : null;
  }

  // Strip undefined keys cleanly
  Object.keys(payload).forEach((k) => payload[k] === undefined && delete payload[k]);

  let query = supabase.from('trips').update(payload).eq('id', tripId);
  if (expectedUpdatedAt) {
    query = query.eq('updated_at', expectedUpdatedAt);
  }

  const { data, error } = await query.select('*').maybeSingle();
  if (error) throw error;
  if (!data) {
    const conflictErr = new Error(
      'This trip was modified concurrently by another member. Please reload the latest details and try again.'
    );
    conflictErr.code = 'CONCURRENT_MODIFICATION';
    throw conflictErr;
  }
  return data;
}

