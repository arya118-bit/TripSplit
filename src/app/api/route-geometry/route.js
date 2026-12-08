import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { checkAiRateLimit } from '@/lib/ai/server/rateLimit';
import { resolveLegGeometry } from '@/lib/maps/serverRouting';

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

    const rate = checkAiRateLimit(`route-geometry:${user.id}`, {
      maxRequests: 40,
      windowMs: 60 * 1000,
    });
    if (!rate.allowed) {
      return NextResponse.json(
        {
          error: `Routing rate limit reached. Try again in ${rate.retryAfterSeconds}s.`,
          retryAfterSeconds: rate.retryAfterSeconds,
        },
        { status: 429 }
      );
    }

    const body = await request.json().catch(() => null);
    const legs = Array.isArray(body?.legs) ? body.legs.slice(0, 25) : [];

    const results = await Promise.all(
      legs.map((leg, idx) =>
        resolveLegGeometry({
          id: leg?.id ?? `leg-${idx}`,
          fromLat: leg?.fromLat,
          fromLon: leg?.fromLon,
          toLat: leg?.toLat,
          toLon: leg?.toLon,
          transportMode: leg?.transportMode || 'car',
          arcSign: idx % 2 === 0 ? 1 : -1,
        })
      )
    );

    return NextResponse.json({ routes: results });
  } catch (err) {
    return NextResponse.json(
      { error: err?.message || 'Failed to compute route geometry.' },
      { status: 500 }
    );
  }
}
