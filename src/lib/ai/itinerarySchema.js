/**
 * Strict schema validation & normalization for AI-generated itineraries.
 * Ensures consistent JSON structure across OpenAI, Anthropic, and Google Gemini,
 * and refuses to blindly trust unverified coordinates.
 */

export function parseDurationToMinutes(text) {
  if (text === null || text === undefined) return null;
  if (typeof text === 'number' && Number.isFinite(text)) {
    const rounded = Math.round(text);
    return rounded >= 0 && rounded <= 10080 ? rounded : null;
  }

  const trimmed = String(text).trim();
  if (!trimmed) return null;
  if (/^\d+$/.test(trimmed)) {
    const mins = Number(trimmed);
    return mins >= 0 && mins <= 10080 ? mins : null;
  }

  let total = 0;
  let matched = false;

  const hourMatch = trimmed.match(/(\d+(?:\.\d+)?)\s*(?:hours?|hrs?|h)\b/i);
  if (hourMatch) {
    total += Math.round(Number(hourMatch[1]) * 60);
    matched = true;
  }

  const minMatch = trimmed.match(/(\d+)\s*(?:minutes?|mins?|m)\b/i);
  if (minMatch) {
    total += Number(minMatch[1]);
    matched = true;
  }

  if (!matched) return null;
  return total >= 0 && total <= 10080 ? total : null;
}

export function extractJsonObjectFromText(rawText) {
  if (!rawText || typeof rawText !== 'string') {
    throw new Error('AI response was empty.');
  }

  const trimmed = rawText.trim();

  // 1. Direct JSON parse
  try {
    return JSON.parse(trimmed);
  } catch {
    // continue
  }

  // 2. Markdown ```json ... ``` fenced block
  const fencedMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fencedMatch && fencedMatch[1]) {
    try {
      return JSON.parse(fencedMatch[1].trim());
    } catch {
      // continue
    }
  }

  // 3. First `{` to last `}` substring
  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    const candidate = trimmed.slice(firstBrace, lastBrace + 1);
    try {
      return JSON.parse(candidate);
    } catch {
      // fall through
    }
  }

  throw new Error('AI response did not contain valid JSON.');
}

function normalizeCost(value) {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value === 'number') {
    return Number.isFinite(value) && value >= 0 ? value : null;
  }
  const cleaned = String(value).replace(/[^0-9.]/g, '');
  if (!cleaned) return null;
  const num = Number(cleaned);
  return Number.isFinite(num) && num >= 0 ? num : null;
}

/**
 * Validates and normalizes raw parsed JSON against TripSplit's unified itinerary schema.
 * Drops unverified AI-supplied coordinates (`latitude: null, longitude: null`) so only
 * geocoded coordinates from our verification step are trusted on the map.
 */
export function validateAndNormalizeItinerary(rawPayload) {
  const payload =
    typeof rawPayload === 'string' ? extractJsonObjectFromText(rawPayload) : rawPayload;

  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new Error('AI response must be a JSON object.');
  }

  const tripSummary =
    typeof payload.trip_summary === 'string' && payload.trip_summary.trim()
      ? payload.trip_summary.trim().slice(0, 1500)
      : 'Generated trip itinerary';

  if (!Array.isArray(payload.days) || payload.days.length === 0) {
    throw new Error('AI response must include a non-empty "days" array.');
  }

  const normalizedDays = [];

  for (let dIdx = 0; dIdx < payload.days.length; dIdx += 1) {
    const rawDay = payload.days[dIdx];
    if (!rawDay || typeof rawDay !== 'object') continue;

    const dayNum =
      Number.isInteger(rawDay.day) && rawDay.day >= 1 ? rawDay.day : dIdx + 1;
    const dateStr =
      typeof rawDay.date === 'string' ? rawDay.date.trim().slice(0, 40) : '';

    const rawActivities = Array.isArray(rawDay.activities) ? rawDay.activities : [];
    const activities = [];

    for (const rawAct of rawActivities) {
      if (!rawAct || typeof rawAct !== 'object') continue;
      const name = typeof rawAct.name === 'string' ? rawAct.name.trim().slice(0, 160) : '';
      if (!name) continue;

      const parentCity =
        typeof rawAct.parent_city === 'string' && rawAct.parent_city.trim()
          ? rawAct.parent_city.trim().slice(0, 120)
          : null;

      const location =
        typeof rawAct.location === 'string' && rawAct.location.trim()
          ? rawAct.location.trim().slice(0, 200)
          : parentCity
          ? `${name}, ${parentCity}`
          : name;

      const description =
        typeof rawAct.description === 'string'
          ? rawAct.description.trim().slice(0, 800)
          : '';

      const suggestedDuration =
        typeof rawAct.suggested_duration === 'string'
          ? rawAct.suggested_duration.trim().slice(0, 60)
          : '';

      const category =
        typeof rawAct.category === 'string' && rawAct.category.trim()
          ? rawAct.category.trim().slice(0, 50)
          : 'sightseeing';

      // Do not trust AI-hallucinated coordinates; they are populated only via geocoding
      activities.push({
        name,
        parent_city: parentCity,
        location,
        latitude: null,
        longitude: null,
        coord_source: 'none',
        description,
        suggested_duration: suggestedDuration,
        duration_minutes: parseDurationToMinutes(suggestedDuration),
        category,
        estimated_cost: normalizeCost(rawAct.estimated_cost),
      });
    }

    if (activities.length > 0) {
      normalizedDays.push({
        day: dayNum,
        date: dateStr,
        activities,
      });
    }
  }

  if (normalizedDays.length === 0) {
    throw new Error('AI response did not contain any valid day activities.');
  }

  return {
    trip_summary: tripSummary,
    days: normalizedDays,
  };
}
