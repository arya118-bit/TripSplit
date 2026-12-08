import { isValidLatLng } from './routeGeometry.js';

/**
 * Server-side OpenStreetMap Nominatim geocoding and location search
 * with in-memory caching, strict coordinate validation, and polite 1 req/s spacing.
 */

const geocodeCache = new Map();
const searchCache = new Map();
const MAX_CACHE_SIZE = 300;
const MIN_NOMINATIM_INTERVAL_MS = 1050;

let lastNominatimCallAt = 0;
let nominatimQueue = Promise.resolve();

function setBoundedCache(cache, key, value) {
  if (cache.size >= MAX_CACHE_SIZE) {
    const oldestKey = cache.keys().next().value;
    cache.delete(oldestKey);
  }
  cache.set(key, value);
}

function scheduleNominatimFetch(taskFn) {
  const run = nominatimQueue.then(async () => {
    const elapsed = Date.now() - lastNominatimCallAt;
    if (elapsed < MIN_NOMINATIM_INTERVAL_MS) {
      await new Promise((resolve) => setTimeout(resolve, MIN_NOMINATIM_INTERVAL_MS - elapsed));
    }
    lastNominatimCallAt = Date.now();
    return taskFn();
  });

  // Ensure queue never stays rejected for subsequent requests
  nominatimQueue = run.catch(() => {});
  return run;
}

async function queryNominatim(searchQuery, limit = 1) {
  const safeLimit = Math.max(1, Math.min(8, Number(limit) || 1));

  return scheduleNominatimFetch(async () => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6000);
    try {
      const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&limit=${safeLimit}&q=${encodeURIComponent(
        searchQuery
      )}`;
      const res = await fetch(url, {
        headers: {
          'User-Agent': 'TripSplit-App/1.0 (https://tripsplit.local)',
          Accept: 'application/json',
        },
        signal: controller.signal,
      });

      if (!res.ok) return null;
      const results = await res.json();
      if (!Array.isArray(results)) return [];

      return results
        .map((item, idx) => {
          const lat = Number(item.lat);
          const lon = Number(item.lon);
          if (!isValidLatLng(lat, lon)) return null;

          const displayName = item.display_name || searchQuery;
          const primaryName =
            item.name?.trim() ||
            item.address?.city ||
            item.address?.town ||
            item.address?.village ||
            displayName.split(',')[0]?.trim() ||
            searchQuery;
          const regionParts = [
            item.address?.state || item.address?.county,
            item.address?.country,
          ].filter(Boolean);

          return {
            id: item.place_id ? String(item.place_id) : `${lat},${lon},${idx}`,
            name: primaryName,
            subtitle: regionParts.join(', ') || displayName,
            displayName,
            latitude: lat,
            longitude: lon,
            type: item.type || item.class || 'place',
            coordSource: 'nominatim',
          };
        })
        .filter(Boolean);
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  });
}

export async function searchLocations(query, { limit = 5, contextHint = '' } = {}) {
  const trimmed = (query || '').trim();
  if (trimmed.length < 2) return [];

  const fullQuery =
    contextHint && !trimmed.toLowerCase().includes(contextHint.toLowerCase())
      ? `${trimmed}, ${contextHint}`
      : trimmed;

  const safeLimit = Math.max(1, Math.min(8, Number(limit) || 5));
  const cacheKey = `${fullQuery.toLowerCase()}::${safeLimit}`;

  if (searchCache.has(cacheKey)) {
    return searchCache.get(cacheKey);
  }

  let results = await queryNominatim(fullQuery, safeLimit);
  if ((!results || results.length === 0) && fullQuery !== trimmed) {
    results = await queryNominatim(trimmed, safeLimit);
  }

  // Only cache successful responses (avoid caching transient upstream/network errors)
  if (Array.isArray(results)) {
    setBoundedCache(searchCache, cacheKey, results);
    return results;
  }

  return [];
}

export async function geocodeLocation(query, contextHint = '') {
  const trimmed = (query || '').trim();
  if (!trimmed) return null;

  const fullQuery =
    contextHint && !trimmed.toLowerCase().includes(contextHint.toLowerCase())
      ? `${trimmed}, ${contextHint}`
      : trimmed;

  const cacheKey = fullQuery.toLowerCase();
  if (geocodeCache.has(cacheKey)) {
    return geocodeCache.get(cacheKey);
  }

  let matches = await queryNominatim(fullQuery, 1);
  if ((!matches || matches.length === 0) && fullQuery !== trimmed) {
    matches = await queryNominatim(trimmed, 1);
  }

  const best = Array.isArray(matches) && matches.length > 0 ? matches[0] : null;
  const result = best
    ? {
        latitude: best.latitude,
        longitude: best.longitude,
        displayName: best.displayName,
        coordSource: 'nominatim',
      }
    : null;

  // Cache definitive hits or verified empty misses; skip transient null responses from network abort
  if (Array.isArray(matches)) {
    setBoundedCache(geocodeCache, cacheKey, result);
  }
  return result;
}

/**
 * Geocodes AI itinerary activities and missing confirmed stop coordinates sequentially
 * (gentle on Nominatim rate limits, capped per generation).
 */
export async function geocodeItineraryLocations(itinerary, tripDestination = '') {
  if (!itinerary?.days) return itinerary;

  let lookups = 0;
  const MAX_LOOKUPS = 18;

  for (const day of itinerary.days) {
    for (const act of day.activities || []) {
      if (lookups >= MAX_LOOKUPS) break;
      const searchPlace =
        act.location && act.location !== act.name
          ? `${act.name}, ${act.location}`
          : act.location || act.name;
      const cityHint = act.parent_city || tripDestination;

      const geo = await geocodeLocation(searchPlace, cityHint);
      lookups += 1;

      if (geo) {
        act.latitude = geo.latitude;
        act.longitude = geo.longitude;
        act.coord_source = 'nominatim';
      } else {
        act.latitude = null;
        act.longitude = null;
        act.coord_source = 'none';
      }
    }
  }

  return itinerary;
}
