'use client';

import { useState } from 'react';
import { Clock, Loader2, MapPin, StickyNote, X } from 'lucide-react';
import { computeDurationFromTimes } from '@/lib/route/routePlanner';
import { isValidLatLng } from '@/lib/maps/routeGeometry';
import LocationSearchInput from '@/components/maps/LocationSearchInput';
import TravelModeSelector from './TravelModeSelector';

function toDateTimeLocal(isoString) {
  if (!isoString) return '';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours()
  )}:${pad(date.getMinutes())}`;
}

function toIsoOrNull(localValue) {
  if (!localValue) return null;
  const date = new Date(localValue);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

export default function StopFormModal({
  mode = 'add',
  initialStop = null,
  insertContext = null,
  onClose,
  onSubmit,
}) {
  const [title, setTitle] = useState(initialStop?.title || '');
  const [locationName, setLocationName] = useState(initialStop?.location_name || '');
  const [coords, setCoords] = useState(() =>
    isValidLatLng(initialStop?.latitude, initialStop?.longitude)
      ? { latitude: Number(initialStop.latitude), longitude: Number(initialStop.longitude) }
      : null
  );
  const [showManualCoords, setShowManualCoords] = useState(false);
  const [manualLat, setManualLat] = useState(
    isValidLatLng(initialStop?.latitude, initialStop?.longitude)
      ? String(initialStop.latitude)
      : ''
  );
  const [manualLon, setManualLon] = useState(
    isValidLatLng(initialStop?.latitude, initialStop?.longitude)
      ? String(initialStop.longitude)
      : ''
  );
  const [arrivalAt, setArrivalAt] = useState(toDateTimeLocal(initialStop?.arrival_at));
  const [departureAt, setDepartureAt] = useState(toDateTimeLocal(initialStop?.departure_at));
  const [durationMinutes, setDurationMinutes] = useState(
    initialStop?.duration_minutes !== null && initialStop?.duration_minutes !== undefined
      ? String(initialStop.duration_minutes)
      : ''
  );
  const [notes, setNotes] = useState(initialStop?.notes || '');
  const [incomingMode, setIncomingMode] = useState(insertContext?.defaultIncomingMode || 'car');
  const [outgoingMode, setOutgoingMode] = useState(insertContext?.defaultOutgoingMode || 'car');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  function applyCoords(nextCoords) {
    setCoords(nextCoords);
    if (nextCoords && isValidLatLng(nextCoords.latitude, nextCoords.longitude)) {
      setManualLat(String(Number(nextCoords.latitude).toFixed(6)));
      setManualLon(String(Number(nextCoords.longitude).toFixed(6)));
    } else {
      setManualLat('');
      setManualLon('');
    }
  }

  function handleTitleChange(nextTitle) {
    const prevQuery = (locationName || title).trim().toLowerCase();
    setTitle(nextTitle);
    if (
      mode === 'edit' &&
      initialStop &&
      (!initialStop.location_name || initialStop.location_name === initialStop.title) &&
      prevQuery &&
      nextTitle.trim().toLowerCase() !== initialStop.title.trim().toLowerCase()
    ) {
      applyCoords(null);
    }
  }

  function handleTimeChange(nextArrival, nextDeparture) {
    setArrivalAt(nextArrival);
    setDepartureAt(nextDeparture);
    if (nextArrival && nextDeparture && durationMinutes === '') {
      const calculated = computeDurationFromTimes(
        toIsoOrNull(nextArrival),
        toIsoOrNull(nextDeparture)
      );
      if (calculated !== null) {
        setDurationMinutes(String(calculated));
      }
    }
  }

  function handleAutoDuration() {
    const calculated = computeDurationFromTimes(
      toIsoOrNull(arrivalAt),
      toIsoOrNull(departureAt)
    );
    if (calculated !== null) {
      setDurationMinutes(String(calculated));
      setError('');
    } else {
      setError('Enter a valid arrival and departure time (departure must be after arrival).');
    }
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');

    if (!title.trim()) {
      setError('Stop name is required.');
      return;
    }

    const arrivalIso = toIsoOrNull(arrivalAt);
    const departureIso = toIsoOrNull(departureAt);

    if (arrivalIso && departureIso && new Date(departureIso) < new Date(arrivalIso)) {
      setError('Departure time must be the same as or after arrival time.');
      return;
    }

    if (durationMinutes !== '' && Number(durationMinutes) < 0) {
      setError('Duration must be 0 or greater.');
      return;
    }

    if ((manualLat.trim() !== '' || manualLon.trim() !== '') && !isValidLatLng(manualLat, manualLon)) {
      setError('Coordinates must be valid numbers: latitude (-90 to 90), longitude (-180 to 180).');
      return;
    }

    setSubmitting(true);
    try {
      let resolvedLat = isValidLatLng(coords?.latitude, coords?.longitude)
        ? Number(coords.latitude)
        : null;
      let resolvedLon = isValidLatLng(coords?.latitude, coords?.longitude)
        ? Number(coords.longitude)
        : null;

      if (manualLat.trim() !== '' && manualLon.trim() !== '' && isValidLatLng(manualLat, manualLon)) {
        resolvedLat = Number(manualLat);
        resolvedLon = Number(manualLon);
      }

      const trimmedTitle = title.trim();
      const effectiveLocationName =
        mode === 'edit' &&
        initialStop &&
        initialStop.location_name === initialStop.title &&
        locationName.trim() === initialStop.title.trim() &&
        trimmedTitle !== initialStop.title.trim()
          ? trimmedTitle
          : locationName.trim() || trimmedTitle;

      if (!isValidLatLng(resolvedLat, resolvedLon) && effectiveLocationName) {
        try {
          const controller = new AbortController();
          const timer = setTimeout(() => controller.abort(), 4500);
          const res = await fetch('/api/geocode', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              places: [{ id: 'stop', query: effectiveLocationName }],
            }),
            signal: controller.signal,
          }).finally(() => clearTimeout(timer));

          if (res.ok) {
            const data = await res.json();
            const first = data?.results?.[0];
            if (isValidLatLng(first?.latitude, first?.longitude)) {
              resolvedLat = Number(first.latitude);
              resolvedLon = Number(first.longitude);
            }
          }
        } catch {
          // Graceful fallback
        }
      }

      await onSubmit({
        stopInput: {
          title: trimmedTitle,
          location_name: effectiveLocationName,
          latitude: resolvedLat,
          longitude: resolvedLon,
          arrival_at: arrivalIso,
          departure_at: departureIso,
          duration_minutes: durationMinutes === '' ? null : Math.round(Number(durationMinutes)),
          notes: notes.trim() || null,
        },
        incomingMode,
        outgoingMode,
      });
      onClose();
    } catch (err) {
      setError(err?.message || 'Could not save stop.');
    } finally {
      setSubmitting(false);
    }
  }

  const isInsertBetween = Boolean(insertContext?.prevStop && insertContext?.nextStop);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#10261F]/55 p-4 backdrop-blur-xs">
      <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-[#E4DED0] bg-white p-6 shadow-2xl">
        <div className="mb-5 flex items-start justify-between gap-3 border-b border-[#EFECE3] pb-4">
          <div>
            <h2 className="font-editorial text-2xl text-[#252B28]">
              {mode === 'edit'
                ? 'Edit Main Location'
                : isInsertBetween
                ? 'Insert Intermediate Stop'
                : 'Add Main Location'}
            </h2>
            {isInsertBetween && (
              <p className="mt-1 text-xs text-[#5A635E]">
                Inserting between{' '}
                <span className="font-semibold text-[#252B28]">{insertContext.prevStop.title}</span>{' '}
                and{' '}
                <span className="font-semibold text-[#252B28]">{insertContext.nextStop.title}</span>
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-[#5A635E] transition hover:bg-[#F7F4EC] hover:text-[#252B28]"
            aria-label="Close modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {error && (
          <div className="mb-4 rounded-xl border border-[#B43F2B]/25 bg-[#FFF7F5] px-3.5 py-2.5 text-sm text-[#8F2D1D]">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[#5A635E]">
              Stop Name *
            </label>
            <div className="relative">
              <MapPin className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#7A837E]" />
              <input
                type="text"
                required
                value={title}
                onChange={(e) => handleTitleChange(e.target.value)}
                placeholder="e.g., Mysore, Ooty, Jaipur"
                className="w-full rounded-xl border border-[#DFD8C8] bg-[#FCFBF7] py-2.5 pr-3 pl-10 text-sm text-[#252B28] outline-none focus:border-[#173D32] focus:bg-white focus:ring-2 focus:ring-[#173D32]/15"
              />
            </div>
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <label className="text-xs font-semibold uppercase tracking-wider text-[#5A635E]">
                Search Location / City{' '}
                <span className="font-normal lowercase text-[#8E9690]">(optional)</span>
              </label>
              <button
                type="button"
                onClick={() => setShowManualCoords((v) => !v)}
                className="text-xs font-semibold text-[#173D32] hover:underline"
              >
                {showManualCoords ? 'Hide lat/lng' : 'Manual lat/lng'}
              </button>
            </div>
            <LocationSearchInput
              value={locationName}
              onChangeText={(nextLoc) => setLocationName(nextLoc)}
              coords={coords}
              onChangeCoords={applyCoords}
              onSelectPlace={(place) => {
                setLocationName(place.displayName || place.name);
                if (!title.trim()) {
                  setTitle(place.name);
                }
                applyCoords({ latitude: place.latitude, longitude: place.longitude });
              }}
              placeholder="Search city, station, airport, or landmark..."
            />

            {showManualCoords && (
              <div className="mt-2 grid grid-cols-2 gap-2 rounded-xl border border-[#E4DED0] bg-[#FCFBF7] p-2.5">
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-[#5A635E]">
                    Latitude (-90 to 90)
                  </label>
                  <input
                    type="number"
                    step="any"
                    min={-90}
                    max={90}
                    value={manualLat}
                    onChange={(e) => {
                      const val = e.target.value;
                      setManualLat(val);
                      setCoords(
                        isValidLatLng(val, manualLon)
                          ? { latitude: Number(val), longitude: Number(manualLon) }
                          : null
                      );
                    }}
                    placeholder="19.0760"
                    className="w-full rounded-lg border border-[#DFD8C8] bg-white px-2.5 py-1.5 text-xs text-[#252B28] outline-none focus:border-[#173D32]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-[#5A635E]">
                    Longitude (-180 to 180)
                  </label>
                  <input
                    type="number"
                    step="any"
                    min={-180}
                    max={180}
                    value={manualLon}
                    onChange={(e) => {
                      const val = e.target.value;
                      setManualLon(val);
                      setCoords(
                        isValidLatLng(manualLat, val)
                          ? { latitude: Number(manualLat), longitude: Number(val) }
                          : null
                      );
                    }}
                    placeholder="72.8777"
                    className="w-full rounded-lg border border-[#DFD8C8] bg-white px-2.5 py-1.5 text-xs text-[#252B28] outline-none focus:border-[#173D32]"
                  />
                </div>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[#5A635E]">
                Arrival Time
              </label>
              <input
                type="datetime-local"
                value={arrivalAt}
                onChange={(e) => handleTimeChange(e.target.value, departureAt)}
                className="w-full rounded-xl border border-[#DFD8C8] bg-[#FCFBF7] px-3 py-2 text-sm text-[#252B28] outline-none focus:border-[#173D32] focus:bg-white focus:ring-2 focus:ring-[#173D32]/15"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[#5A635E]">
                Departure Time
              </label>
              <input
                type="datetime-local"
                value={departureAt}
                onChange={(e) => handleTimeChange(arrivalAt, e.target.value)}
                className="w-full rounded-xl border border-[#DFD8C8] bg-[#FCFBF7] px-3 py-2 text-sm text-[#252B28] outline-none focus:border-[#173D32] focus:bg-white focus:ring-2 focus:ring-[#173D32]/15"
              />
            </div>
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label className="text-xs font-semibold uppercase tracking-wider text-[#5A635E]">
                Stay Duration (minutes)
              </label>
              <button
                type="button"
                onClick={handleAutoDuration}
                className="text-xs font-semibold text-[#173D32] hover:underline"
              >
                Auto-calc from times
              </button>
            </div>
            <div className="relative">
              <Clock className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#7A837E]" />
              <input
                type="number"
                min={0}
                step={5}
                value={durationMinutes}
                onChange={(e) => setDurationMinutes(e.target.value)}
                placeholder="e.g., 90"
                className="w-full rounded-xl border border-[#DFD8C8] bg-[#FCFBF7] py-2.5 pr-3 pl-10 text-sm text-[#252B28] outline-none focus:border-[#173D32] focus:bg-white focus:ring-2 focus:ring-[#173D32]/15"
              />
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[#5A635E]">
              Notes
            </label>
            <div className="relative">
              <StickyNote className="pointer-events-none absolute top-3 left-3.5 h-4 w-4 text-[#7A837E]" />
              <textarea
                rows={3}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Check-in info, must-visit spots, meeting point, reminders..."
                className="w-full rounded-xl border border-[#DFD8C8] bg-[#FCFBF7] py-2.5 pr-3 pl-10 text-sm text-[#252B28] outline-none focus:border-[#173D32] focus:bg-white focus:ring-2 focus:ring-[#173D32]/15"
              />
            </div>
          </div>

          {mode === 'add' && insertContext && (
            <div className="space-y-3 rounded-xl border border-[#E4DED0] bg-[#FCFBF7] p-3.5">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#5A635E]">
                Travel Mode Assignment
              </p>

              {insertContext.prevStop && (
                <div>
                  <p className="mb-1.5 text-xs font-medium text-[#252B28]">
                    {insertContext.prevStop.title} → {title.trim() || 'New Stop'}
                  </p>
                  <TravelModeSelector
                    value={incomingMode}
                    onChange={setIncomingMode}
                    compact
                    label="Incoming leg travel mode"
                  />
                </div>
              )}

              {insertContext.nextStop && (
                <div>
                  <p className="mb-1.5 text-xs font-medium text-[#252B28]">
                    {title.trim() || 'New Stop'} → {insertContext.nextStop.title}
                  </p>
                  <TravelModeSelector
                    value={outgoingMode}
                    onChange={setOutgoingMode}
                    compact
                    label="Outgoing leg travel mode"
                  />
                </div>
              )}
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5 border-t border-[#EFECE3] pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-[#DFD8C8] px-4 py-2 text-sm font-medium text-[#5A635E] transition hover:bg-[#F7F4EC]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 rounded-xl bg-[#173D32] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#112E26] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
              {mode === 'edit' ? 'Save Changes' : 'Save Stop'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
