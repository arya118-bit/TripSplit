import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { checkAiRateLimit } from '@/lib/ai/server/rateLimit';
import { geocodeLocation, searchLocations } from '@/lib/maps/geocoding';

export async function GET(request) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const query = (searchParams.get('q') || '').trim();
    const context = (searchParams.get('context') || '').trim();
    const limit = Number(searchParams.get('limit') || 5);

    if (query.length < 2) {
      return NextResponse.json({ suggestions: [] });
    }

    const rate = checkAiRateLimit(`geocode-search:${user.id}`, {
      maxRequests: 40,
      windowMs: 60 * 1000,
    });
    if (!rate.allowed) {
      return NextResponse.json(
        {
          error: `Too many location searches. Try again in ${rate.retryAfterSeconds}s.`,
          retryAfterSeconds: rate.retryAfterSeconds,
        },
        { status: 429 }
      );
    }

    const suggestions = await searchLocations(query, {
      limit: Math.max(1, Math.min(8, Number.isFinite(limit) ? limit : 5)),
      contextHint: context,
    });

    return NextResponse.json({ suggestions });
  } catch (err) {
    return NextResponse.json(
      { error: err?.message || 'Location search failed.' },
      { status: 500 }
    );
  }
}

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

    const rate = checkAiRateLimit(`geocode-batch:${user.id}`, {
      maxRequests: 25,
      windowMs: 60 * 1000,
    });
    if (!rate.allowed) {
      return NextResponse.json(
        {
          error: `Geocoding rate limit reached. Try again in ${rate.retryAfterSeconds}s.`,
          retryAfterSeconds: rate.retryAfterSeconds,
        },
        { status: 429 }
      );
    }

    const body = await request.json().catch(() => null);
    const places = Array.isArray(body?.places) ? body.places.slice(0, 20) : [];

    const results = [];
    for (const place of places) {
      if (!place?.query) continue;
      const geo = await geocodeLocation(place.query, place.context || '');
      results.push({
        id: place.id,
        latitude: geo?.latitude ?? null,
        longitude: geo?.longitude ?? null,
        displayName: geo?.displayName ?? null,
        coordSource: geo?.coordSource ?? 'none',
      });
    }

    return NextResponse.json({ results });
  } catch (err) {
    return NextResponse.json(
      { error: err?.message || 'Geocoding failed.' },
      { status: 500 }
    );
  }
}
