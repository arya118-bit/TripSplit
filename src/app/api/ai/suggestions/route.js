import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';

const ALLOWED_STATUSES = new Set(['pending', 'accepted', 'rejected', 'imported']);

export async function PATCH(request) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
    }

    const body = await request.json().catch(() => null);
    const suggestionId = body?.suggestionId;
    const suggestionIds = Array.isArray(body?.suggestionIds) ? body.suggestionIds : null;

    if (!suggestionId && (!suggestionIds || suggestionIds.length === 0)) {
      return NextResponse.json(
        { error: 'suggestionId or suggestionIds is required.' },
        { status: 400 }
      );
    }

    const patch = {};
    if (typeof body?.status === 'string') {
      if (!ALLOWED_STATUSES.has(body.status)) {
        return NextResponse.json({ error: 'Invalid suggestion status.' }, { status: 400 });
      }
      patch.status = body.status;
    }
    if (typeof body?.name === 'string' && body.name.trim()) {
      patch.name = body.name.trim().slice(0, 160);
    }
    if (typeof body?.location === 'string') {
      patch.location = body.location.trim().slice(0, 200) || null;
    }
    if (typeof body?.description === 'string') {
      patch.description = body.description.trim().slice(0, 800) || null;
    }
    if (typeof body?.suggested_duration === 'string') {
      patch.suggested_duration = body.suggested_duration.trim().slice(0, 60) || null;
    }
    if (body?.duration_minutes !== undefined) {
      patch.duration_minutes =
        body.duration_minutes === null || body.duration_minutes === ''
          ? null
          : Math.max(0, Math.round(Number(body.duration_minutes)));
    }
    if (body?.imported_stop_id !== undefined) {
      patch.imported_stop_id = body.imported_stop_id;
    }
    if (body?.imported_sub_location_id !== undefined) {
      patch.imported_sub_location_id = body.imported_sub_location_id;
    }
    if (body?.matched_stop_id !== undefined) {
      patch.matched_stop_id = body.matched_stop_id;
    }
    if (typeof body?.parent_city_label === 'string') {
      patch.parent_city_label = body.parent_city_label.trim().slice(0, 120) || null;
    }
    if (body?.day_number !== undefined) {
      patch.day_number = Math.max(1, Math.round(Number(body.day_number) || 1));
    }

    if (Object.keys(patch).length === 0) {
      return NextResponse.json({ error: 'No valid fields to update.' }, { status: 400 });
    }

    let query = supabase.from('ai_suggestions').update(patch);
    if (suggestionIds) {
      query = query.in('id', suggestionIds);
    } else {
      query = query.eq('id', suggestionId);
    }

    const { data, error } = await query.select('*');
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 403 });
    }

    return NextResponse.json({ updated: data || [] });
  } catch (err) {
    return NextResponse.json(
      { error: err?.message || 'Could not update AI suggestion.' },
      { status: 500 }
    );
  }
}
