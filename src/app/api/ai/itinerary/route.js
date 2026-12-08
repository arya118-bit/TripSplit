import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getProviderCatalogEntry, isValidProviderId } from '@/lib/ai/providers';
import { resolveProviderCredentials } from '@/lib/ai/server/serverKeys';
import {
  AiProviderError,
  generateStructuredItinerary,
} from '@/lib/ai/server/providerClient';
import { checkAiRateLimit } from '@/lib/ai/server/rateLimit';
import { geocodeItineraryLocations, geocodeLocation } from '@/lib/maps/geocoding';
import { sortLegs, sortStops } from '@/lib/route/routePlanner';
import { matchAllSuggestionsToStops } from '@/lib/ai/locationMatcher';

export async function POST(request) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
    }

    const rate = checkAiRateLimit(user.id);
    if (!rate.allowed) {
      return NextResponse.json(
        {
          code: 'RATE_LIMITED',
          error: `Too many AI generation requests. Please wait ${rate.retryAfterSeconds}s before trying again.`,
          retryable: true,
        },
        {
          status: 429,
          headers: { 'Retry-After': String(rate.retryAfterSeconds) },
        }
      );
    }

    const body = await request.json().catch(() => null);
    const tripId = body?.tripId;
    const providerId = body?.providerId;
    const requestedModel = typeof body?.model === 'string' ? body.model.trim() : '';
    const interests = Array.isArray(body?.interests)
      ? body.interests.filter((x) => typeof x === 'string').slice(0, 12)
      : [];
    const customPreferences =
      typeof body?.customPreferences === 'string'
        ? body.customPreferences.trim().slice(0, 600)
        : '';
    const refinementMessage =
      typeof body?.refinementMessage === 'string'
        ? body.refinementMessage.trim().slice(0, 1500)
        : '';
    const currentItinerary = body?.currentItinerary || null;

    if (!tripId || !isValidProviderId(providerId)) {
      return NextResponse.json(
        { code: 'INVALID_REQUEST', error: 'A valid tripId and AI provider are required.' },
        { status: 400 }
      );
    }

    const catalogEntry = getProviderCatalogEntry(providerId);
    const validModelIds = new Set(catalogEntry.models.map((m) => m.id));
    const chosenModel = validModelIds.has(requestedModel)
      ? requestedModel
      : catalogEntry.defaultModel;

    // 1. Validate provider credentials (NEVER silently switch providers)
    const resolved = await resolveProviderCredentials(providerId);
    if (!resolved.configured || !resolved.credentials) {
      return NextResponse.json(
        {
          code: 'PROVIDER_NOT_CONFIGURED',
          error: `${catalogEntry.name} is not configured. Add ${catalogEntry.envVars.join(
            ' / '
          )} in server environment variables or configure your own key in Provider Settings.`,
          retryable: false,
        },
        { status: 424 }
      );
    }

    // 2. Fetch authorized trip context directly from Supabase (RLS enforced)
    const [tripRes, stopsRes, legsRes, membersRes, convRes, subLocRes] = await Promise.all([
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
      supabase
        .from('trip_members')
        .select('id, user_id, role, joined_at, left_at')
        .eq('trip_id', tripId),
      supabase
        .from('ai_conversations')
        .select('role, message, created_at')
        .eq('trip_id', tripId)
        .order('created_at', { ascending: true })
        .limit(12),
      supabase
        .from('sub_locations')
        .select('id, parent_stop_id, name, day_number')
        .eq('trip_id', tripId)
        .order('day_number', { ascending: true })
        .order('sort_order', { ascending: true }),
    ]);

    if (tripRes.error || !tripRes.data) {
      return NextResponse.json(
        {
          code: 'TRIP_ACCESS_DENIED',
          error: 'Trip not found or you are not authorized to access it.',
        },
        { status: 403 }
      );
    }

    const trip = tripRes.data;
    const stops = sortStops(stopsRes.data || []);
    const legs = sortLegs(legsRes.data || []);
    const members = membersRes.data || [];
    const conversationHistory = convRes.error ? [] : convRes.data || [];
    const subLocations = subLocRes.error ? [] : subLocRes.data || [];

    // 3. Call the selected official AI provider API directly
    let itinerary;
    try {
      itinerary = await generateStructuredItinerary({
        providerId,
        model: chosenModel,
        credentials: resolved.credentials,
        tripContext: {
          trip,
          stops,
          subLocations,
          legs,
          members,
          interests,
          customPreferences,
          refinementMessage,
          currentItinerary,
          conversationHistory,
        },
      });
    } catch (err) {
      const code = err instanceof AiProviderError ? err.code : 'PROVIDER_ERROR';
      const status = err instanceof AiProviderError ? err.status : 502;
      const retryable = err instanceof AiProviderError ? err.retryable : true;

      // Best-effort log failed attempt
      await supabase.from('ai_generations').insert({
        trip_id: tripId,
        user_id: user.id,
        provider_id: providerId,
        model: chosenModel,
        generation_type: refinementMessage ? 'refinement' : 'initial',
        preferences: { interests, customPreferences },
        status: 'error',
        error_code: code,
        error_message: err?.message || 'AI generation failed',
      });

      return NextResponse.json(
        {
          code,
          error: err?.message || 'AI generation failed.',
          retryable,
        },
        { status }
      );
    }

    // 4. Geocode AI-suggested places & any confirmed stops missing coordinates
    const destinationHint =
      trip.destination || stops[stops.length - 1]?.title || trip.origin || '';
    await geocodeItineraryLocations(itinerary, destinationHint);

    const updatedStops = [...stops];
    for (let i = 0; i < updatedStops.length; i += 1) {
      const s = updatedStops[i];
      if (s.latitude === null || s.longitude === null) {
        const geo = await geocodeLocation(s.location_name || s.title, '');
        if (geo) {
          const { data: patched } = await supabase
            .from('stops')
            .update({ latitude: geo.latitude, longitude: geo.longitude })
            .eq('id', s.id)
            .select('*')
            .single();
          if (patched) {
            updatedStops[i] = patched;
          } else {
            updatedStops[i] = { ...s, latitude: geo.latitude, longitude: geo.longitude };
          }
        }
      }
    }

    // 4b. Deterministically match every AI suggestion against existing main locations
    const flatRawSuggestions = [];
    for (const day of itinerary.days) {
      (day.activities || []).forEach((act, idx) => {
        flatRawSuggestions.push({
          day_number: day.day,
          day_date: day.date || null,
          sort_order: idx,
          name: act.name,
          parent_city: act.parent_city || null,
          location: act.location || null,
          latitude: act.latitude,
          longitude: act.longitude,
          coord_source: act.coord_source || 'none',
          description: act.description || null,
          suggested_duration: act.suggested_duration || null,
          duration_minutes: act.duration_minutes,
          category: act.category || 'sightseeing',
          estimated_cost: act.estimated_cost,
          status: 'pending',
        });
      });
    }

    const { suggestions: mappedSuggestions } = matchAllSuggestionsToStops(
      flatRawSuggestions,
      updatedStops,
      trip
    );

    // 5. Persist AI generation, individual suggestions, and conversation history
    let generationRow = null;
    let suggestionRows = [];
    let conversationRows = [];
    let migrationWarning = '';

    const { data: genData, error: genError } = await supabase
      .from('ai_generations')
      .insert({
        trip_id: tripId,
        user_id: user.id,
        provider_id: providerId,
        model: chosenModel,
        generation_type: refinementMessage ? 'refinement' : 'initial',
        preferences: { interests, customPreferences },
        trip_summary: itinerary.trip_summary,
        itinerary_json: itinerary,
        status: 'success',
      })
      .select('*')
      .single();

    if (genError) {
      migrationWarning =
        'Generated itinerary is ready, but AI history tables require running supabase/migrations/006_ai_assistant_tables.sql.';
      suggestionRows = mappedSuggestions;
    } else {
      generationRow = genData;

      const suggestionInsertsWithHierarchy = mappedSuggestions.map((act) => ({
        trip_id: tripId,
        generation_id: genData.id,
        day_number: act.day_number,
        day_date: act.day_date || null,
        sort_order: act.sort_order,
        name: act.name,
        location: act.location || null,
        latitude: act.latitude,
        longitude: act.longitude,
        coord_source: act.coord_source || 'none',
        description: act.description || null,
        suggested_duration: act.suggested_duration || null,
        duration_minutes: act.duration_minutes,
        category: act.category || 'sightseeing',
        estimated_cost: act.estimated_cost,
        status: 'pending',
        parent_city_label: act.parent_city_label || null,
        matched_stop_id: act.matched_stop_id || null,
      }));

      if (suggestionInsertsWithHierarchy.length > 0) {
        let { data: insertedSuggestions, error: sugInsertErr } = await supabase
          .from('ai_suggestions')
          .insert(suggestionInsertsWithHierarchy)
          .select('*')
          .order('day_number', { ascending: true })
          .order('sort_order', { ascending: true });

        // Fallback if migration 007 columns haven't been added to ai_suggestions yet
        if (sugInsertErr) {
          const fallbackInserts = suggestionInsertsWithHierarchy.map(
            ({ parent_city_label: _p, matched_stop_id: _m, ...rest }) => rest
          );
          const fallbackRes = await supabase
            .from('ai_suggestions')
            .insert(fallbackInserts)
            .select('*')
            .order('day_number', { ascending: true })
            .order('sort_order', { ascending: true });
          insertedSuggestions = (fallbackRes.data || []).map((row, idx) => ({
            ...row,
            parent_city_label: mappedSuggestions[idx]?.parent_city_label || null,
            matched_stop_id: mappedSuggestions[idx]?.matched_stop_id || null,
          }));
          if (!migrationWarning) {
            migrationWarning =
              'Run supabase/migrations/007_hierarchical_sub_locations.sql in Supabase SQL Editor to persist hierarchical sub-locations.';
          }
        }
        suggestionRows = insertedSuggestions || mappedSuggestions;
      }

      const convEntries = [];
      if (refinementMessage) {
        convEntries.push({
          trip_id: tripId,
          user_id: user.id,
          generation_id: genData.id,
          role: 'user',
          provider_id: providerId,
          model: chosenModel,
          message: refinementMessage,
        });
      } else {
        convEntries.push({
          trip_id: tripId,
          user_id: user.id,
          generation_id: genData.id,
          role: 'user',
          provider_id: providerId,
          model: chosenModel,
          message: `Generate itinerary${
            interests.length > 0 ? ` (${interests.join(', ')})` : ''
          }`,
        });
      }

      convEntries.push({
        trip_id: tripId,
        user_id: user.id,
        generation_id: genData.id,
        role: 'assistant',
        provider_id: providerId,
        model: chosenModel,
        message: itinerary.trip_summary,
      });

      await supabase.from('ai_conversations').insert(convEntries);

      const { data: allConv } = await supabase
        .from('ai_conversations')
        .select('*')
        .eq('trip_id', tripId)
        .order('created_at', { ascending: true });
      conversationRows = allConv || [];
    }

    return NextResponse.json({
      providerId,
      model: chosenModel,
      itinerary,
      generation: generationRow,
      suggestions: suggestionRows,
      conversations: conversationRows,
      stops: updatedStops,
      migrationWarning,
    });
  } catch (err) {
    return NextResponse.json(
      {
        code: 'INTERNAL_ERROR',
        error: err?.message || 'Unexpected error during AI itinerary generation.',
        retryable: true,
      },
      { status: 500 }
    );
  }
}
