import { normalizeTravelMode } from '../route/travelModes.js';
import {
  buildLegCacheKey,
  buildSchematicConnector,
  isValidLatLng,
} from './routeGeometry.js';

/**
 * Server-side OSRM route geometry resolver with caching and strict honesty:
 * - Train & Flight ALWAYS return schematic connectors (never OSRM road geometry).
 * - Car, Bus (road corridor), Bike (routed-bike), and Walk (routed-foot) query
 *   OpenStreetMap FOSSGIS OSRM profiles (and project-osrm.org driving fallback for Car/Bus).
 * - When OSRM cannot route a leg, falls back to a clearly marked schematic connector
 *   and never fabricates distances or travel times.
 */

const routeCache = new Map();
const MAX_CACHE_SIZE = 400;

function setBoundedCache(key, value) {
  if (routeCache.size >= MAX_CACHE_SIZE) {
    const oldest = routeCache.keys().next().value;
    routeCache.delete(oldest);
  }
  routeCache.set(key, value);
}

async function queryOsrmEndpoint(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6500);
  try {
    const res = await fetch(url, {
      headers: {
        'User-Agent': 'TripSplit-App/1.0 (https://tripsplit.local)',
        Accept: 'application/json',
      },
      signal: controller.signal,
    });

    if (!res.ok) {
      return { status: res.status, transientError: res.status >= 500 || res.status === 429 };
    }

    const data = await res.json();
    if (data?.code !== 'Ok' || !Array.isArray(data?.routes) || data.routes.length === 0) {
      return { status: res.status, transientError: false, noRoute: true };
    }

    const route = data.routes[0];
    const rawCoords = route?.geometry?.coordinates;
    if (!Array.isArray(rawCoords) || rawCoords.length < 2) {
      return { status: res.status, transientError: false, noRoute: true };
    }

    // OSRM GeoJSON returns [lon, lat]; convert to Leaflet [lat, lon]
    const coordinates = rawCoords
      .map(([lon, lat]) => [Number(lat), Number(lon)])
      .filter(([lat, lon]) => isValidLatLng(lat, lon));

    if (coordinates.length < 2) {
      return { status: res.status, transientError: false, noRoute: true };
    }

    return {
      ok: true,
      coordinates,
      distanceMeters:
        Number.isFinite(Number(route.distance)) ? Math.round(Number(route.distance)) : null,
      durationMinutes:
        Number.isFinite(Number(route.duration))
          ? Math.max(1, Math.round(Number(route.duration) / 60))
          : null,
    };
  } catch {
    return { transientError: true };
  } finally {
    clearTimeout(timer);
  }
}

export async function resolveLegGeometry({
  id = null,
  fromLat,
  fromLon,
  toLat,
  toLon,
  transportMode = 'car',
  arcSign = 1,
}) {
  const mode = normalizeTravelMode(transportMode);

  if (!isValidLatLng(fromLat, fromLon) || !isValidLatLng(toLat, toLon)) {
    return {
      id,
      transportMode: mode,
      geometryType: 'unavailable',
      provider: 'none',
      routed: false,
      coordinates: [],
      distanceMeters: null,
      durationMinutes: null,
      note: 'Missing or invalid stop coordinates.',
    };
  }

  const lat1 = Number(fromLat);
  const lon1 = Number(fromLon);
  const lat2 = Number(toLat);
  const lon2 = Number(toLon);

  if (Math.abs(lat1 - lat2) < 0.0001 && Math.abs(lon1 - lon2) < 0.0001) {
    return {
      id,
      transportMode: mode,
      geometryType: 'schematic',
      provider: 'same-location',
      routed: false,
      coordinates: [
        [lat1, lon1],
        [lat2, lon2],
      ],
      distanceMeters: 0,
      durationMinutes: 0,
      note: 'Same location coordinates.',
    };
  }

  const cacheKey = buildLegCacheKey(lat1, lon1, lat2, lon2, mode);
  if (routeCache.has(cacheKey)) {
    return { ...routeCache.get(cacheKey), id };
  }

  // Non-road/non-OSRM modes always use an explicit schematic connector
  if (mode === 'flight' || mode === 'train') {
    const schematicResult = {
      transportMode: mode,
      geometryType: 'schematic',
      provider: 'schematic',
      routed: false,
      coordinates: buildSchematicConnector([lat1, lon1], [lat2, lon2], mode, arcSign),
      distanceMeters: null,
      durationMinutes: null,
      note:
        mode === 'flight'
          ? 'Schematic flight arc (airline routes are not road-routed).'
          : 'Schematic rail corridor (OSRM does not route passenger railways).',
    };
    setBoundedCache(cacheKey, schematicResult);
    return { ...schematicResult, id };
  }

  const coordPair = `${lon1},${lat1};${lon2},${lat2}`;
  const queryParams = 'overview=simplified&geometries=geojson';

  const endpointQueue =
    mode === 'walk'
      ? [`https://routing.openstreetmap.de/routed-foot/route/v1/driving/${coordPair}?${queryParams}`]
      : mode === 'bike'
      ? [`https://routing.openstreetmap.de/routed-bike/route/v1/driving/${coordPair}?${queryParams}`]
      : [
          `https://routing.openstreetmap.de/routed-car/route/v1/driving/${coordPair}?${queryParams}`,
          `https://router.project-osrm.org/route/v1/driving/${coordPair}?${queryParams}`,
        ];

  let osrmHit = null;
  let hadTransientError = false;

  for (const url of endpointQueue) {
    const attempt = await queryOsrmEndpoint(url);
    if (attempt.ok) {
      osrmHit = attempt;
      break;
    }
    if (attempt.transientError) {
      hadTransientError = true;
    }
  }

  if (osrmHit) {
    const result = {
      transportMode: mode,
      geometryType: mode === 'bus' ? 'osrm-corridor' : 'osrm',
      provider:
        mode === 'walk'
          ? 'osrm-foot'
          : mode === 'bike'
          ? 'osrm-bike'
          : 'osrm-car',
      routed: true,
      coordinates: osrmHit.coordinates,
      distanceMeters: osrmHit.distanceMeters,
      // Only report duration when OSRM directly models that mode (not car duration as bus schedule)
      durationMinutes: mode === 'bus' ? null : osrmHit.durationMinutes,
      note:
        mode === 'bus'
          ? 'Road corridor geometry via OSRM (bus schedule durations vary).'
          : `Estimated route via OpenStreetMap OSRM (${mode}).`,
    };
    setBoundedCache(cacheKey, result);
    return { ...result, id };
  }

  const fallbackResult = {
    transportMode: mode,
    geometryType: 'schematic-fallback',
    provider: 'schematic',
    routed: false,
    coordinates: buildSchematicConnector([lat1, lon1], [lat2, lon2], mode, arcSign),
    distanceMeters: null,
    durationMinutes: null,
    note: hadTransientError
      ? 'Routing service temporarily unavailable — showing schematic connector.'
      : 'No drivable/walkable OSRM route found — showing schematic connector.',
  };

  if (!hadTransientError) {
    setBoundedCache(cacheKey, fallbackResult);
  }

  return { ...fallbackResult, id };
}
