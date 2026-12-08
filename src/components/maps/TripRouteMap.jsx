'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import 'leaflet/dist/leaflet.css';
import {
  AlertTriangle,
  Loader2,
  MapPin,
  Maximize2,
  MousePointerClick,
  Navigation,
  RefreshCw,
} from 'lucide-react';
import { TRAVEL_MODES } from '@/lib/route/travelModes';
import { formatDuration } from '@/lib/route/routePlanner';
import { TravelModeIcon } from '@/components/route/TravelModeSelector';
import {
  buildLegCacheKey,
  buildSchematicConnector,
  buildSequentialRouteLegs,
  formatDistanceMeters,
  getModeVisualStyle,
  isValidLatLng,
} from '@/lib/maps/routeGeometry';

function escapeHtml(text) {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatDateTimeDisplay(isoString) {
  if (!isoString) return null;
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat('en-IN', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(date);
}

function LegendLineSwatch({ color, dashArray }) {
  return (
    <svg width="26" height="8" viewBox="0 0 26 8" className="shrink-0" aria-hidden="true">
      <line
        x1="1"
        y1="4"
        x2="25"
        y2="4"
        stroke={color}
        strokeWidth="3"
        strokeLinecap="round"
        strokeDasharray={dashArray || undefined}
      />
    </svg>
  );
}

export default function TripRouteMap({
  stops = [],
  legs = [],
  suggestions = [],
  selectedSuggestionKey = null,
  onSelectSuggestion,
  selectedStopId = null,
  onSelectStop,
  onGeocodeMissingStops,
  showRouteSummary = true,
  heightClass = 'h-[360px] sm:h-[420px] lg:h-[480px]',
}) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const tileLayerRef = useRef(null);
  const layerGroupRef = useRef(null);
  const stopMarkersRef = useRef(new Map());
  const allBoundsRef = useRef([]);
  const prevBoundsSigRef = useRef('');
  const routeCacheRef = useRef(new Map());

  const [resolvedRoutes, setResolvedRoutes] = useState({});
  const [routingLoading, setRoutingLoading] = useState(false);
  const [routingWarning, setRoutingWarning] = useState('');
  const [tileErrorCount, setTileErrorCount] = useState(0);
  const [geocodingStops, setGeocodingStops] = useState(false);
  const [geocodeError, setGeocodeError] = useState('');
  const [scrollZoomEnabled, setScrollZoomEnabled] = useState(false);
  const [routeRefreshCounter, setRouteRefreshCounter] = useState(0);

  const stopsWithCoords = useMemo(
    () => stops.filter((s) => isValidLatLng(s.latitude, s.longitude)),
    [stops]
  );

  const stopsMissingCoords = useMemo(
    () => stops.filter((s) => !isValidLatLng(s.latitude, s.longitude)),
    [stops]
  );

  const sequentialLegs = useMemo(
    () => buildSequentialRouteLegs(stops, legs),
    [stops, legs]
  );

  const visibleSuggestions = useMemo(
    () =>
      suggestions.filter(
        (s) => s.status !== 'rejected' && isValidLatLng(s.latitude, s.longitude)
      ),
    [suggestions]
  );

  const boundsSignature = useMemo(() => {
    const stopSig = stopsWithCoords
      .map((s) => `${s.id}:${Number(s.latitude).toFixed(4)},${Number(s.longitude).toFixed(4)}`)
      .join('|');
    const sugSig = visibleSuggestions
      .map(
        (s) =>
          `${s.clientKey}:${Number(s.latitude).toFixed(4)},${Number(s.longitude).toFixed(4)}`
      )
      .join('|');
    return `${stopSig}::${sugSig}`;
  }, [stopsWithCoords, visibleSuggestions]);

  // Resolve route geometries (OSRM for supported road/bike/walk modes, schematic for train/flight)
  useEffect(() => {
    const plottable = sequentialLegs.filter((item) => item.canPlot);
    if (plottable.length === 0) {
      setResolvedRoutes({});
      setRoutingLoading(false);
      setRoutingWarning('');
      return;
    }

    const immediate = {};
    const toFetch = [];

    plottable.forEach((item, idx) => {
      const cacheKey = buildLegCacheKey(
        item.fromStop.latitude,
        item.fromStop.longitude,
        item.toStop.latitude,
        item.toStop.longitude,
        item.transportMode
      );

      if (routeCacheRef.current.has(cacheKey)) {
        immediate[cacheKey] = routeCacheRef.current.get(cacheKey);
      } else if (item.transportMode === 'flight' || item.transportMode === 'train') {
        const schematic = {
          transportMode: item.transportMode,
          geometryType: 'schematic',
          provider: 'schematic',
          routed: false,
          coordinates: buildSchematicConnector(
            [Number(item.fromStop.latitude), Number(item.fromStop.longitude)],
            [Number(item.toStop.latitude), Number(item.toStop.longitude)],
            item.transportMode,
            idx % 2 === 0 ? 1 : -1
          ),
          distanceMeters: null,
          durationMinutes: null,
          note:
            item.transportMode === 'flight'
              ? 'Schematic flight arc (airline routes are not road-routed).'
              : 'Schematic rail corridor (OSRM does not route passenger railways).',
        };
        routeCacheRef.current.set(cacheKey, schematic);
        immediate[cacheKey] = schematic;
      } else {
        toFetch.push({
          cacheKey,
          payload: {
            id: cacheKey,
            fromLat: Number(item.fromStop.latitude),
            fromLon: Number(item.fromStop.longitude),
            toLat: Number(item.toStop.latitude),
            toLon: Number(item.toStop.longitude),
            transportMode: item.transportMode,
          },
          item,
        });
      }
    });

    setResolvedRoutes((prev) => ({ ...prev, ...immediate }));

    if (toFetch.length === 0) {
      setRoutingLoading(false);
      setRoutingWarning('');
      return;
    }

    const controller = new AbortController();
    let active = true;

    async function fetchMissingRoutes() {
      setRoutingLoading(true);
      setRoutingWarning('');
      try {
        const res = await fetch('/api/route-geometry', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ legs: toFetch.map((entry) => entry.payload) }),
          signal: controller.signal,
        });

        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(data?.error || 'Live routing service unavailable.');
        }

        if (!active) return;

        const updates = {};
        for (const route of data.routes || []) {
          if (route?.id && Array.isArray(route.coordinates) && route.coordinates.length >= 2) {
            // Avoid caching transient error fallbacks across reloads
            if (route.geometryType !== 'schematic-fallback') {
              routeCacheRef.current.set(route.id, route);
            }
            updates[route.id] = route;
          }
        }
        setResolvedRoutes((prev) => ({ ...prev, ...updates }));
      } catch (err) {
        if (err?.name === 'AbortError' || !active) return;
        const fallbackUpdates = {};
        for (const entry of toFetch) {
          fallbackUpdates[entry.cacheKey] = {
            transportMode: entry.item.transportMode,
            geometryType: 'schematic-fallback',
            provider: 'schematic',
            routed: false,
            coordinates: buildSchematicConnector(
              [Number(entry.item.fromStop.latitude), Number(entry.item.fromStop.longitude)],
              [Number(entry.item.toStop.latitude), Number(entry.item.toStop.longitude)],
              entry.item.transportMode
            ),
            distanceMeters: null,
            durationMinutes: null,
            note: 'Routing service unavailable — showing schematic connector.',
          };
        }
        setResolvedRoutes((prev) => ({ ...prev, ...fallbackUpdates }));
        setRoutingWarning(
          err?.message || 'Live OSRM routing is temporarily unavailable; showing schematic links.'
        );
      } finally {
        if (active) setRoutingLoading(false);
      }
    }

    fetchMissingRoutes();

    return () => {
      active = false;
      controller.abort();
    };
  }, [sequentialLegs, routeRefreshCounter]);

  const handleFitBounds = useCallback(() => {
    const map = mapRef.current;
    const bounds = allBoundsRef.current;
    if (!map || !bounds || bounds.length === 0) return;

    if (bounds.length === 1) {
      map.setView(bounds[0], 11, { animate: true });
    } else {
      map.fitBounds(bounds, { padding: [44, 44], maxZoom: 13, animate: true });
    }
  }, []);

  // Toggle scroll wheel zoom cleanly on user request
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (scrollZoomEnabled) {
      map.scrollWheelZoom.enable();
    } else {
      map.scrollWheelZoom.disable();
    }
  }, [scrollZoomEnabled]);

  // Render markers and route polylines in Leaflet
  useEffect(() => {
    let active = true;

    async function renderMap() {
      if (!containerRef.current) return;
      const leafletModule = await import('leaflet');
      const L = leafletModule.default || leafletModule;
      if (!active || !containerRef.current) return;

      if (!mapRef.current) {
        mapRef.current = L.map(containerRef.current, {
          center: [20.5937, 78.9629],
          zoom: 5,
          scrollWheelZoom: scrollZoomEnabled,
          zoomControl: true,
        });

        const tileLayer = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
          attribution: '&copy; OpenStreetMap contributors',
          maxZoom: 18,
        });
        tileLayer.on('tileerror', () => {
          setTileErrorCount((c) => c + 1);
        });
        tileLayer.on('tileload', () => {
          setTileErrorCount(0);
        });
        tileLayer.addTo(mapRef.current);
        tileLayerRef.current = tileLayer;

        layerGroupRef.current = L.layerGroup().addTo(mapRef.current);
      }

      const map = mapRef.current;
      const layerGroup = layerGroupRef.current;
      layerGroup.clearLayers();
      stopMarkersRef.current.clear();

      const bounds = [];

      // 1. Draw Route Legs (OSRM geometries + schematic rail/flight/fallback connectors)
      sequentialLegs.forEach((seqLeg, idx) => {
        if (!seqLeg.canPlot) return;

        const cacheKey = buildLegCacheKey(
          seqLeg.fromStop.latitude,
          seqLeg.fromStop.longitude,
          seqLeg.toStop.latitude,
          seqLeg.toStop.longitude,
          seqLeg.transportMode
        );
        const routeData = resolvedRoutes[cacheKey];
        const style = getModeVisualStyle(seqLeg.transportMode);

        const coords =
          routeData?.coordinates?.length >= 2
            ? routeData.coordinates
            : buildSchematicConnector(
                [Number(seqLeg.fromStop.latitude), Number(seqLeg.fromStop.longitude)],
                [Number(seqLeg.toStop.latitude), Number(seqLeg.toStop.longitude)],
                seqLeg.transportMode,
                idx % 2 === 0 ? 1 : -1
              );

        if (coords.length < 2) return;

        const isSchematicFallback = routeData?.geometryType === 'schematic-fallback';
        const isSchematic =
          routeData?.geometryType === 'schematic' ||
          isSchematicFallback ||
          !routeData;

        const polyline = L.polyline(coords, {
          color: style.color,
          weight: style.weight,
          opacity: isSchematicFallback ? 0.72 : style.opacity,
          dashArray: isSchematicFallback ? '5 7' : style.dashArray || undefined,
          lineJoin: 'round',
        });

        const distText = routeData?.routed ? formatDistanceMeters(routeData.distanceMeters) : null;
        const durText =
          routeData?.routed && routeData.durationMinutes != null
            ? formatDuration(routeData.durationMinutes)
            : null;
        const statusText = routeData?.routed
          ? style.routingLabel
          : isSchematicFallback
          ? style.schematicFallbackLabel
          : isSchematic
          ? style.routingLabel
          : 'Connecting leg';

        polyline.bindPopup(
          `<div style="min-width:190px;font-family:sans-serif;line-height:1.4;">
            <div style="font-size:10px;font-weight:700;color:${style.color};text-transform:uppercase;">
              Leg ${seqLeg.legIndex + 1} · ${escapeHtml(style.label)}
            </div>
            <div style="font-size:13px;font-weight:700;color:#0f172a;margin-top:2px;">
              ${escapeHtml(seqLeg.fromStop.title)} → ${escapeHtml(seqLeg.toStop.title)}
            </div>
            <div style="font-size:11px;color:#475569;margin-top:4px;">
              ${escapeHtml(statusText)}
            </div>
            ${
              distText || durText
                ? `<div style="font-size:11px;font-weight:600;color:#0f766e;margin-top:4px;">
                    ${distText ? `Distance: ${escapeHtml(distText)}` : ''}${
                    distText && durText ? ' · ' : ''
                  }${durText ? `Est. ${escapeHtml(durText)}` : ''}
                  </div>`
                : `<div style="font-size:11px;color:#64748b;margin-top:4px;">
                    Distance/time not routed for this mode
                  </div>`
            }
          </div>`
        );

        polyline.addTo(layerGroup);
      });

      // 2. Draw Confirmed Trip Stop Numbered Markers
      stops.forEach((stop, idx) => {
        if (!isValidLatLng(stop.latitude, stop.longitude)) {
          return;
        }
        const latLng = [Number(stop.latitude), Number(stop.longitude)];
        bounds.push(latLng);

        const isOrigin = idx === 0;
        const isDestination = idx === stops.length - 1 && stops.length > 1;
        const isSelected = selectedStopId && stop.id === selectedStopId;

        const pinBg = isOrigin ? '#059669' : isDestination ? '#d97706' : '#0d9488';
        const roleLabel = isOrigin ? 'Origin' : isDestination ? 'Destination' : 'Intermediate Stop';
        const size = isSelected ? 34 : 30;
        const ring = isSelected ? '3px solid #0f172a' : '2px solid #ffffff';

        const icon = L.divIcon({
          className: 'tripsplit-stop-pin',
          html: `<div style="display:flex;align-items:center;justify-content:center;width:${size}px;height:${size}px;border-radius:9999px;background:${pinBg};color:#fff;font-weight:700;font-size:12px;border:${ring};box-shadow:0 3px 8px rgba(15,23,42,0.32);">${
            idx + 1
          }</div>`,
          iconSize: [size, size],
          iconAnchor: [size / 2, size / 2],
        });

        const nextStop = idx < stops.length - 1 ? stops[idx + 1] : null;
        const nextSeqLeg = nextStop ? sequentialLegs[idx] : null;
        const nextModeStyle = nextSeqLeg ? getModeVisualStyle(nextSeqLeg.transportMode) : null;

        const arrivalText = formatDateTimeDisplay(stop.arrival_at);
        const departureText = formatDateTimeDisplay(stop.departure_at);
        const durationText = formatDuration(stop.duration_minutes);

        const marker = L.marker(latLng, { icon, zIndexOffset: isSelected ? 600 : 200 });
        marker.bindPopup(
          `<div style="min-width:215px;max-width:265px;font-family:sans-serif;line-height:1.45;">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;">
              <span style="font-size:10px;font-weight:700;color:${pinBg};text-transform:uppercase;">
                Stop #${idx + 1} · ${escapeHtml(roleLabel)}
              </span>
            </div>
            <div style="font-size:14px;font-weight:700;color:#0f172a;margin-top:2px;">
              ${escapeHtml(stop.title)}
            </div>
            ${
              stop.location_name && stop.location_name !== stop.title
                ? `<div style="font-size:11px;color:#64748b;margin-top:2px;">${escapeHtml(
                    stop.location_name
                  )}</div>`
                : ''
            }
            <div style="margin-top:6px;padding-top:6px;border-top:1px solid #e2e8f0;font-size:11px;color:#334155;">
              <div><strong>Arrival:</strong> ${escapeHtml(arrivalText || 'Not scheduled')}</div>
              <div><strong>Departure:</strong> ${escapeHtml(departureText || 'Not scheduled')}</div>
              <div><strong>Duration:</strong> ${escapeHtml(durationText || 'Not specified')}</div>
            </div>
            ${
              stop.notes
                ? `<div style="margin-top:6px;padding:5px 7px;background:#f8fafc;border-radius:6px;font-size:11px;color:#475569;"><strong>Notes:</strong> ${escapeHtml(
                    stop.notes.slice(0, 140)
                  )}</div>`
                : ''
            }
            <div style="margin-top:6px;padding-top:6px;border-top:1px solid #e2e8f0;font-size:11px;color:#334155;">
              ${
                nextStop
                  ? `<div><strong>Next stop:</strong> ${escapeHtml(nextStop.title)}</div>
                     <div><strong>Next leg mode:</strong> <span style="font-weight:600;color:${
                       nextModeStyle?.color || '#0d9488'
                     };">${escapeHtml(nextModeStyle?.label || 'Car / Cab')}</span></div>`
                  : `<div style="color:#b45309;font-weight:600;">Final destination (end of route)</div>`
              }
            </div>
          </div>`
        );

        marker.on('click', () => {
          onSelectStop?.(stop.id);
        });

        marker.addTo(layerGroup);
        stopMarkersRef.current.set(stop.id, marker);
      });

      // 3. Draw AI Suggested Places (when rendered in AI Travel Assistant)
      visibleSuggestions.forEach((item) => {
        const latLng = [Number(item.latitude), Number(item.longitude)];
        bounds.push(latLng);

        const isSelected = selectedSuggestionKey && item.clientKey === selectedSuggestionKey;
        const isAccepted = item.status === 'accepted' || item.status === 'imported';
        const bg = isSelected ? '#4f46e5' : isAccepted ? '#059669' : '#d97706';
        const ring = isSelected ? '3px solid #c7d2fe' : '2px solid #ffffff';

        const icon = L.divIcon({
          className: 'tripsplit-ai-pin',
          html: `<div style="display:flex;align-items:center;justify-content:center;width:24px;height:24px;border-radius:8px;background:${bg};color:#fff;font-weight:700;font-size:11px;border:${ring};box-shadow:0 2px 6px rgba(0,0,0,0.28);">AI</div>`,
          iconSize: [24, 24],
          iconAnchor: [12, 12],
        });

        const marker = L.marker(latLng, { icon });
        marker.bindPopup(
          `<div style="min-width:180px;font-family:sans-serif;">
            <div style="font-size:10px;font-weight:700;color:${bg};text-transform:uppercase;">AI Suggestion · Day ${item.day_number} (${escapeHtml(item.status)})</div>
            <div style="font-size:13px;font-weight:700;color:#0f172a;margin-top:2px;">${escapeHtml(item.name)}</div>
            ${item.suggested_duration ? `<div style="font-size:11px;color:#0f766e;margin-top:2px;">Duration: ${escapeHtml(item.suggested_duration)}</div>` : ''}
            ${item.description ? `<div style="font-size:11px;color:#475569;margin-top:4px;">${escapeHtml(item.description.slice(0, 140))}</div>` : ''}
          </div>`
        );

        marker.on('click', () => {
          onSelectSuggestion?.(item.clientKey);
        });

        marker.addTo(layerGroup);
        if (isSelected) {
          marker.openPopup();
        }
      });

      allBoundsRef.current = bounds;
      map.invalidateSize();

      if (boundsSignature !== prevBoundsSigRef.current) {
        prevBoundsSigRef.current = boundsSignature;
        if (bounds.length === 1) {
          map.setView(bounds[0], 11);
        } else if (bounds.length > 1) {
          map.fitBounds(bounds, { padding: [44, 44], maxZoom: 13 });
        }
      }
    }

    renderMap();

    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    stops,
    sequentialLegs,
    resolvedRoutes,
    visibleSuggestions,
    selectedSuggestionKey,
    selectedStopId,
    boundsSignature,
  ]);

  // Smoothly focus and open popup when user picks a stop from the Route Summary panel
  useEffect(() => {
    if (!selectedStopId || !mapRef.current) return;
    const marker = stopMarkersRef.current.get(selectedStopId);
    if (!marker) return;
    const latLng = marker.getLatLng();
    mapRef.current.panTo(latLng, { animate: true });
    marker.openPopup();
  }, [selectedStopId]);

  useEffect(() => {
    return () => {
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
        tileLayerRef.current = null;
        layerGroupRef.current = null;
        stopMarkersRef.current.clear();
      }
    };
  }, []);

  async function handleGeocodeStops() {
    if (!onGeocodeMissingStops || stopsMissingCoords.length === 0) return;
    setGeocodingStops(true);
    setGeocodeError('');
    try {
      await onGeocodeMissingStops(stopsMissingCoords);
    } catch (err) {
      setGeocodeError(err?.message || 'Could not locate missing stops right now.');
    } finally {
      setGeocodingStops(false);
    }
  }

  return (
    <div className="space-y-4">
      <div
        className={`grid grid-cols-1 gap-4 ${
          showRouteSummary && stops.length > 0 ? 'xl:grid-cols-12' : ''
        }`}
      >
        {/* Map + Toolbar + Legend */}
        <div
          className={`overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xs ${
            showRouteSummary && stops.length > 0 ? 'xl:col-span-8' : ''
          }`}
        >
          {/* Header Controls */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-2.5">
            <div className="flex flex-wrap items-center gap-2.5 text-xs">
              <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800">
                <Navigation className="h-3.5 w-3.5 text-teal-600" />
                Interactive Route Map
              </span>
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                {stopsWithCoords.length}/{stops.length} stops plotted
              </span>
              {routingLoading && (
                <span className="inline-flex items-center gap-1 rounded-full bg-teal-50 px-2 py-0.5 text-[11px] font-medium text-teal-700">
                  <Loader2 className="h-3 w-3 animate-spin" />
                  Loading OSRM routes...
                </span>
              )}
              {suggestions.length > 0 && (
                <>
                  <span className="inline-flex items-center gap-1 text-slate-600">
                    <span className="inline-block h-2.5 w-2.5 rounded-xs bg-amber-600" />
                    AI Pending
                  </span>
                  <span className="inline-flex items-center gap-1 text-slate-600">
                    <span className="inline-block h-2.5 w-2.5 rounded-xs bg-emerald-600" />
                    AI Accepted
                  </span>
                </>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {stopsWithCoords.length > 0 && (
                <button
                  type="button"
                  onClick={handleFitBounds}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
                  title="Fit all stops inside view"
                >
                  <Maximize2 className="h-3 w-3 text-slate-500" />
                  Fit Route
                </button>
              )}

              <button
                type="button"
                onClick={() => setScrollZoomEnabled((v) => !v)}
                aria-pressed={scrollZoomEnabled}
                className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                  scrollZoomEnabled
                    ? 'border-teal-300 bg-teal-50 text-teal-800'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                }`}
                title="Toggle mouse wheel zoom"
              >
                <MousePointerClick className="h-3 w-3" />
                Wheel Zoom: {scrollZoomEnabled ? 'On' : 'Off'}
              </button>

              {routingWarning && (
                <button
                  type="button"
                  onClick={() => setRouteRefreshCounter((c) => c + 1)}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  <RefreshCw className="h-3 w-3" />
                  Retry Routes
                </button>
              )}

              {stopsMissingCoords.length > 0 && onGeocodeMissingStops && (
                <button
                  type="button"
                  disabled={geocodingStops}
                  onClick={handleGeocodeStops}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-teal-200 bg-teal-50 px-2.5 py-1 text-xs font-semibold text-teal-800 transition hover:bg-teal-100 disabled:opacity-50"
                >
                  {geocodingStops ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <MapPin className="h-3.5 w-3.5" />
                  )}
                  Locate {stopsMissingCoords.length} Stop
                  {stopsMissingCoords.length === 1 ? '' : 's'}
                </button>
              )}
            </div>
          </div>

          {/* Non-blocking Warnings */}
          {(routingWarning || geocodeError || tileErrorCount > 2) && (
            <div className="space-y-1 border-b border-amber-100 bg-amber-50 px-4 py-2 text-xs text-amber-900">
              {routingWarning && (
                <p className="flex items-center gap-1.5">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-700" />
                  {routingWarning}
                </p>
              )}
              {geocodeError && (
                <p className="flex items-center gap-1.5">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-700" />
                  {geocodeError}
                </p>
              )}
              {tileErrorCount > 2 && (
                <p className="flex items-center gap-1.5">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-700" />
                  OpenStreetMap tiles failed to load completely. Stops and route summary remain interactive.
                </p>
              )}
            </div>
          )}

          {/* Leaflet Canvas */}
          <div className="relative isolate">
            <div ref={containerRef} className={`${heightClass} w-full bg-slate-100`} />
            {stopsWithCoords.length === 0 && visibleSuggestions.length === 0 && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-slate-50/75 p-4 text-center">
                <div className="max-w-xs rounded-xl border border-slate-200 bg-white/95 p-3 shadow-xs">
                  <p className="text-xs font-semibold text-slate-800">
                    No geocoded stops yet
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    Click &ldquo;Locate Stops&rdquo; or edit stops with OpenStreetMap search to plot your numbered route pins.
                  </p>
                </div>
              </div>
            )}
          </div>

          {/* Travel Mode & Pin Legend */}
          <div className="border-t border-slate-100 bg-slate-50/70 px-4 py-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1.5 text-[11px]">
                {TRAVEL_MODES.map((m) => {
                  const style = getModeVisualStyle(m.value);
                  return (
                    <span
                      key={m.value}
                      className="inline-flex items-center gap-1.5 text-slate-700"
                      title={style.routingLabel}
                    >
                      <LegendLineSwatch color={style.color} dashArray={style.dashArray} />
                      <span className="font-medium">{m.shortLabel}</span>
                      {!style.supportsOsrm && (
                        <span className="text-[10px] text-slate-400">(schematic)</span>
                      )}
                    </span>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-600">
                <span className="inline-flex items-center gap-1">
                  <span className="inline-block h-2.5 w-2.5 rounded-full bg-emerald-600" />
                  Origin
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="inline-block h-2.5 w-2.5 rounded-full bg-teal-600" />
                  Stop
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="inline-block h-2.5 w-2.5 rounded-full bg-amber-600" />
                  Destination
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Route Summary Side Panel */}
        {showRouteSummary && stops.length > 0 && (
          <aside className="flex flex-col rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs xl:col-span-4">
            <div className="border-b border-slate-100 pb-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-slate-900">Route Summary</h3>
                <span className="rounded-full bg-teal-50 px-2 py-0.5 text-[11px] font-semibold text-teal-800">
                  {stops.length} {stops.length === 1 ? 'stop' : 'stops'} · {sequentialLegs.length}{' '}
                  {sequentialLegs.length === 1 ? 'leg' : 'legs'}
                </span>
              </div>
              <p className="mt-0.5 text-[11px] text-slate-500">
                Click any plotted stop to center the map and inspect details.
              </p>
            </div>

            {stopsMissingCoords.length > 0 && (
              <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-900">
                {stopsMissingCoords.length} stop
                {stopsMissingCoords.length === 1 ? ' lacks' : 's lack'} coordinates and{' '}
                {stopsMissingCoords.length === 1 ? 'is' : 'are'} omitted from map pins.
              </div>
            )}

            <ol className="mt-3 max-h-[430px] space-y-1.5 overflow-y-auto pr-1">
              {stops.map((stop, idx) => {
                const hasCoords = isValidLatLng(stop.latitude, stop.longitude);
                const isOrigin = idx === 0;
                const isDestination = idx === stops.length - 1 && stops.length > 1;
                const isSelected = selectedStopId === stop.id;
                const seqLeg = idx < stops.length - 1 ? sequentialLegs[idx] : null;
                const legStyle = seqLeg ? getModeVisualStyle(seqLeg.transportMode) : null;
                const cacheKey = seqLeg?.canPlot
                  ? buildLegCacheKey(
                      seqLeg.fromStop.latitude,
                      seqLeg.fromStop.longitude,
                      seqLeg.toStop.latitude,
                      seqLeg.toStop.longitude,
                      seqLeg.transportMode
                    )
                  : null;
                const routeData = cacheKey ? resolvedRoutes[cacheKey] : null;
                const distText = routeData?.routed
                  ? formatDistanceMeters(routeData.distanceMeters)
                  : null;
                const durText =
                  routeData?.routed && routeData.durationMinutes != null
                    ? formatDuration(routeData.durationMinutes)
                    : null;

                return (
                  <li key={stop.id}>
                    <button
                      type="button"
                      disabled={!hasCoords}
                      onClick={() => hasCoords && onSelectStop?.(stop.id)}
                      className={`flex w-full items-start gap-2.5 rounded-xl border px-3 py-2 text-left transition ${
                        isSelected
                          ? 'border-teal-500 bg-teal-50/50 ring-1 ring-teal-500/30'
                          : hasCoords
                          ? 'border-slate-100 bg-slate-50/70 hover:border-slate-200 hover:bg-slate-50'
                          : 'cursor-default border-amber-200/70 bg-amber-50/40'
                      }`}
                    >
                      <span
                        className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold text-white ${
                          isOrigin
                            ? 'bg-emerald-600'
                            : isDestination
                            ? 'bg-amber-600'
                            : 'bg-teal-600'
                        }`}
                      >
                        {idx + 1}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate text-xs font-semibold text-slate-900">
                            {stop.title}
                          </span>
                          {!hasCoords && (
                            <span className="shrink-0 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-medium text-amber-800">
                              No coords
                            </span>
                          )}
                        </div>
                        {stop.location_name && stop.location_name !== stop.title && (
                          <p className="truncate text-[11px] text-slate-500">
                            {stop.location_name}
                          </p>
                        )}
                      </div>
                    </button>

                    {seqLeg && legStyle && (
                      <div className="my-1 ml-5 flex flex-wrap items-center gap-1.5 border-l-2 border-dashed border-slate-200 py-1 pl-3 text-[11px] text-slate-600">
                        <span
                          className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold"
                          style={{
                            backgroundColor: `${legStyle.color}18`,
                            color: legStyle.color,
                          }}
                        >
                          <TravelModeIcon mode={seqLeg.transportMode} className="h-3 w-3" />
                          {legStyle.shortLabel}
                        </span>
                        {distText ? (
                          <span className="text-[11px] font-medium text-slate-700">
                            {distText}
                            {durText ? ` · ${durText}` : ''}
                          </span>
                        ) : !seqLeg.canPlot ? (
                          <span className="text-[10px] text-amber-700">
                            Locate stops to draw leg
                          </span>
                        ) : routeData?.geometryType === 'schematic' ? (
                          <span className="text-[10px] text-slate-400">Schematic link</span>
                        ) : routeData?.geometryType === 'schematic-fallback' ? (
                          <span className="text-[10px] text-slate-400">Schematic fallback</span>
                        ) : null}
                      </div>
                    )}
                  </li>
                );
              })}
            </ol>
          </aside>
        )}
      </div>
    </div>
  );
}
