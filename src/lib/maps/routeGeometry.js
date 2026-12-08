import { getTravelModeMeta, normalizeTravelMode } from '../route/travelModes.js';

export const MODE_VISUAL_STYLES = {
  car: {
    mode: 'car',
    label: 'Car / Cab',
    shortLabel: 'Car/Cab',
    color: '#0d9488',
    dashArray: null,
    weight: 4,
    opacity: 0.9,
    osrmProfile: 'car',
    supportsOsrm: true,
    routingLabel: 'Road route (OSRM)',
    schematicFallbackLabel: 'Schematic connector (road route unavailable)',
  },
  bus: {
    mode: 'bus',
    label: 'Bus',
    shortLabel: 'Bus',
    color: '#ea580c',
    dashArray: '12 5',
    weight: 4,
    opacity: 0.9,
    osrmProfile: 'car',
    supportsOsrm: true,
    routingLabel: 'Road corridor (OSRM)',
    schematicFallbackLabel: 'Schematic bus connector',
  },
  train: {
    mode: 'train',
    label: 'Train',
    shortLabel: 'Train',
    color: '#7c3aed',
    dashArray: '8 6',
    weight: 3.5,
    opacity: 0.9,
    osrmProfile: null,
    supportsOsrm: false,
    routingLabel: 'Schematic rail corridor',
    schematicFallbackLabel: 'Schematic rail corridor',
  },
  flight: {
    mode: 'flight',
    label: 'Flight',
    shortLabel: 'Flight',
    color: '#0284c7',
    dashArray: '3 7',
    weight: 3.25,
    opacity: 0.92,
    osrmProfile: null,
    supportsOsrm: false,
    routingLabel: 'Schematic flight arc',
    schematicFallbackLabel: 'Schematic flight arc',
  },
  bike: {
    mode: 'bike',
    label: 'Bike / Two-wheeler',
    shortLabel: 'Bike',
    color: '#16a34a',
    dashArray: '6 4',
    weight: 3.5,
    opacity: 0.9,
    osrmProfile: 'bike',
    supportsOsrm: true,
    routingLabel: 'Bike route (OSRM)',
    schematicFallbackLabel: 'Schematic bike connector',
  },
  walk: {
    mode: 'walk',
    label: 'Walking',
    shortLabel: 'Walk',
    color: '#db2777',
    dashArray: '2 5',
    weight: 3.5,
    opacity: 0.92,
    osrmProfile: 'walk',
    supportsOsrm: true,
    routingLabel: 'Walking path (OSRM)',
    schematicFallbackLabel: 'Schematic walking connector',
  },
};

export function isValidLatLng(lat, lon) {
  if (
    lat === null ||
    lat === undefined ||
    lat === '' ||
    lon === null ||
    lon === undefined ||
    lon === ''
  ) {
    return false;
  }
  const numLat = Number(lat);
  const numLon = Number(lon);
  return (
    Number.isFinite(numLat) &&
    Number.isFinite(numLon) &&
    numLat >= -90 &&
    numLat <= 90 &&
    numLon >= -180 &&
    numLon <= 180
  );
}

export function getModeVisualStyle(mode) {
  const normalized = normalizeTravelMode(mode);
  const meta = getTravelModeMeta(normalized);
  return {
    ...meta,
    ...(MODE_VISUAL_STYLES[normalized] || MODE_VISUAL_STYLES.car),
  };
}

export function buildLegCacheKey(fromLat, fromLon, toLat, toLon, transportMode) {
  const mode = normalizeTravelMode(transportMode);
  return `${Number(fromLat).toFixed(5)},${Number(fromLon).toFixed(5)}->${Number(toLat).toFixed(
    5
  )},${Number(toLon).toFixed(5)}:${mode}`;
}

/**
 * Generates deterministic schematic polyline points between two coordinates.
 * Flight and train legs get a subtle curved arc so multi-mode routes stay visually legible.
 * Never fabricates distance or travel duration.
 */
export function buildSchematicConnector(fromLatLng, toLatLng, transportMode, arcSign = 1) {
  const [lat1, lon1] = fromLatLng;
  const [lat2, lon2] = toLatLng;
  const mode = normalizeTravelMode(transportMode);

  if (!isValidLatLng(lat1, lon1) || !isValidLatLng(lat2, lon2)) {
    return [];
  }

  const dLat = lat2 - lat1;
  const dLon = lon2 - lon1;
  const dist = Math.hypot(dLat, dLon);

  if ((mode !== 'flight' && mode !== 'train') || dist < 0.002) {
    return [
      [lat1, lon1],
      [lat2, lon2],
    ];
  }

  const curveFactor = mode === 'flight' ? 0.18 : 0.09;
  const maxOffset = mode === 'flight' ? 4.5 : 1.8;
  const offset = Math.min(dist * curveFactor, maxOffset) * (arcSign >= 0 ? 1 : -1);

  const midLat = (lat1 + lat2) / 2;
  const midLon = (lon1 + lon2) / 2;
  const nx = -dLon / dist;
  const ny = dLat / dist;

  const ctrlLat = Math.max(-85, Math.min(85, midLat + nx * offset));
  const ctrlLon = midLon + ny * offset;

  const steps = 22;
  const points = [];
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const omt = 1 - t;
    const pLat = omt * omt * lat1 + 2 * omt * t * ctrlLat + t * t * lat2;
    const pLon = omt * omt * lon1 + 2 * omt * t * ctrlLon + t * t * lon2;
    points.push([Number(pLat.toFixed(6)), Number(pLon.toFixed(6))]);
  }
  return points;
}

export function formatDistanceMeters(meters) {
  if (meters === null || meters === undefined || !Number.isFinite(Number(meters))) {
    return null;
  }
  const value = Math.max(0, Number(meters));
  if (value < 1000) return `${Math.round(value)} m`;
  const km = value / 1000;
  if (km >= 100) return `${Math.round(km)} km`;
  const roundedTenths = Math.round(value / 100) / 10;
  return `${roundedTenths.toFixed(1)} km`;
}

/**
 * Pairs consecutive ordered stops with their DB leg record cleanly.
 */
export function buildSequentialRouteLegs(stops = [], legs = []) {
  const legByPair = new Map(
    (legs || []).map((leg) => [`${leg.from_stop_id}->${leg.to_stop_id}`, leg])
  );

  const items = [];
  for (let i = 0; i < stops.length - 1; i += 1) {
    const fromStop = stops[i];
    const toStop = stops[i + 1];
    const leg = legByPair.get(`${fromStop.id}->${toStop.id}`) || null;
    const transportMode = normalizeTravelMode(leg?.transport_mode || 'car');
    const fromValid = isValidLatLng(fromStop.latitude, fromStop.longitude);
    const toValid = isValidLatLng(toStop.latitude, toStop.longitude);

    items.push({
      legIndex: i,
      id: leg?.id || `${fromStop.id}->${toStop.id}`,
      leg,
      fromStop,
      toStop,
      transportMode,
      fromValid,
      toValid,
      canPlot: fromValid && toValid,
    });
  }
  return items;
}
