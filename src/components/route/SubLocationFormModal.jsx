'use client';

import { useMemo, useState } from 'react';
import {
  Calendar,
  Clock,
  FileText,
  IndianRupee,
  Loader2,
  MapPin,
  Tag,
  X,
} from 'lucide-react';
import {
  SUB_LOCATION_CATEGORIES,
  computeDayDateForTrip,
  normalizeSubLocationCategory,
} from '@/lib/route/subLocations';
import { getCurrencySymbol } from '@/lib/route/travelModes';
import { isValidLatLng } from '@/lib/maps/routeGeometry';
import LocationSearchInput from '@/components/maps/LocationSearchInput';

export default function SubLocationFormModal({
  mode = 'add',
  stops = [],
  tripStartDate = null,
  tripCurrency = 'INR',
  defaultParentStopId = '',
  defaultDayNumber = 1,
  initialSubLocation = null,
  onClose,
  onSubmit,
}) {
  const initialParentId =
    initialSubLocation?.parent_stop_id || defaultParentStopId || stops[0]?.id || '';
  const initialDay = Math.max(
    1,
    Number(initialSubLocation?.day_number ?? defaultDayNumber ?? 1) || 1
  );

  const [name, setName] = useState(initialSubLocation?.name || '');
  const [parentStopId, setParentStopId] = useState(initialParentId);
  const [dayNumber, setDayNumber] = useState(String(initialDay));
  const [plannedDate, setPlannedDate] = useState(
    initialSubLocation?.planned_date || computeDayDateForTrip(tripStartDate, initialDay) || ''
  );
  const [plannedDateTouched, setPlannedDateTouched] = useState(
    Boolean(initialSubLocation?.planned_date)
  );
  const [plannedTime, setPlannedTime] = useState(initialSubLocation?.planned_time || '');
  const [category, setCategory] = useState(
    normalizeSubLocationCategory(initialSubLocation?.category || 'sightseeing')
  );
  const [suggestedDuration, setSuggestedDuration] = useState(
    initialSubLocation?.suggested_duration || ''
  );
  const [durationMinutes, setDurationMinutes] = useState(
    initialSubLocation?.duration_minutes !== null &&
      initialSubLocation?.duration_minutes !== undefined
      ? String(initialSubLocation.duration_minutes)
      : ''
  );
  const [estimatedCost, setEstimatedCost] = useState(
    initialSubLocation?.estimated_cost !== null &&
      initialSubLocation?.estimated_cost !== undefined
      ? String(initialSubLocation.estimated_cost)
      : ''
  );
  const [address, setAddress] = useState(initialSubLocation?.address || '');
  const [coords, setCoords] = useState(() =>
    isValidLatLng(initialSubLocation?.latitude, initialSubLocation?.longitude)
      ? {
          latitude: Number(initialSubLocation.latitude),
          longitude: Number(initialSubLocation.longitude),
        }
      : null
  );
  const [showManualCoords, setShowManualCoords] = useState(false);
  const [manualLat, setManualLat] = useState(
    isValidLatLng(initialSubLocation?.latitude, initialSubLocation?.longitude)
      ? String(initialSubLocation.latitude)
      : ''
  );
  const [manualLon, setManualLon] = useState(
    isValidLatLng(initialSubLocation?.latitude, initialSubLocation?.longitude)
      ? String(initialSubLocation.longitude)
      : ''
  );
  const [description, setDescription] = useState(initialSubLocation?.description || '');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const selectedParentStop = useMemo(
    () => stops.find((s) => s.id === parentStopId) || null,
    [stops, parentStopId]
  );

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

  function handleDayChange(nextDayRaw) {
    setDayNumber(nextDayRaw);
    const parsedDay = Math.round(Number(nextDayRaw));
    if (!plannedDateTouched && Number.isInteger(parsedDay) && parsedDay >= 1) {
      const autoDate = computeDayDateForTrip(tripStartDate, parsedDay);
      if (autoDate) setPlannedDate(autoDate);
    }
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');

    if (!name.trim()) {
      setError('Place / activity name is required.');
      return;
    }
    if (!parentStopId) {
      setError('Select a parent main location.');
      return;
    }

    const parsedDay = Math.max(1, Math.round(Number(dayNumber) || 1));

    if (durationMinutes !== '' && Number(durationMinutes) < 0) {
      setError('Duration must be 0 or greater.');
      return;
    }

    if (estimatedCost !== '' && Number(estimatedCost) < 0) {
      setError('Estimated cost must be 0 or greater.');
      return;
    }

    if (
      (manualLat.trim() !== '' || manualLon.trim() !== '') &&
      !isValidLatLng(manualLat, manualLon)
    ) {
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

      if (
        manualLat.trim() !== '' &&
        manualLon.trim() !== '' &&
        isValidLatLng(manualLat, manualLon)
      ) {
        resolvedLat = Number(manualLat);
        resolvedLon = Number(manualLon);
      }

      const trimmedName = name.trim();
      const trimmedAddress = address.trim();

      if (!isValidLatLng(resolvedLat, resolvedLon)) {
        const parentHint = selectedParentStop?.title || selectedParentStop?.location_name || '';
        const geocodeQuery = [trimmedAddress || trimmedName, parentHint]
          .filter(Boolean)
          .join(', ');
        if (geocodeQuery) {
          try {
            const controller = new AbortController();
            const timer = setTimeout(() => controller.abort(), 4500);
            const res = await fetch('/api/geocode', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                places: [{ id: 'sub', query: geocodeQuery }],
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
            // Save sub-location even if geocoding is unavailable
          }
        }
      }

      await onSubmit({
        parentStopId,
        name: trimmedName,
        address: trimmedAddress || null,
        latitude: resolvedLat,
        longitude: resolvedLon,
        description: description.trim() || null,
        category: normalizeSubLocationCategory(category),
        dayNumber: parsedDay,
        plannedDate: plannedDate.trim() || null,
        plannedTime: plannedTime.trim() || null,
        suggestedDuration: suggestedDuration.trim() || null,
        durationMinutes:
          durationMinutes === '' ? null : Math.max(0, Math.round(Number(durationMinutes))),
        estimatedCost: estimatedCost === '' ? null : Math.max(0, Number(estimatedCost)),
      });
      onClose();
    } catch (err) {
      setError(err?.message || 'Could not save place.');
    } finally {
      setSubmitting(false);
    }
  }

  const currencySymbol = getCurrencySymbol(tripCurrency);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#10261F]/55 p-4 backdrop-blur-xs">
      <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-[#E4DED0] bg-white p-6 shadow-2xl">
        <div className="mb-5 flex items-start justify-between gap-3 border-b border-[#EFECE3] pb-4">
          <div>
            <h2 className="font-editorial text-2xl text-[#252B28]">
              {mode === 'edit' ? 'Edit Place / Activity' : 'Add Place Inside City'}
            </h2>
            <p className="mt-0.5 text-xs text-[#5A635E]">
              Sub-locations stay nested under their parent city and do not alter primary route legs.
            </p>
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
              Parent Main Location *
            </label>
            <select
              required
              value={parentStopId}
              onChange={(e) => setParentStopId(e.target.value)}
              className="w-full rounded-xl border border-[#DFD8C8] bg-[#FCFBF7] px-3 py-2.5 text-sm font-medium text-[#252B28] outline-none focus:border-[#173D32] focus:bg-white focus:ring-2 focus:ring-[#173D32]/15"
            >
              {stops.map((stop, idx) => (
                <option key={stop.id} value={stop.id}>
                  {idx + 1}. {stop.title}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[#5A635E]">
              Place / Activity Name *
            </label>
            <div className="relative">
              <MapPin className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#7A837E]" />
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g., Lalbagh Botanical Garden, Mysore Palace"
                className="w-full rounded-xl border border-[#DFD8C8] bg-[#FCFBF7] py-2.5 pr-3 pl-10 text-sm text-[#252B28] outline-none focus:border-[#173D32] focus:bg-white focus:ring-2 focus:ring-[#173D32]/15"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[#5A635E]">
                Day #
              </label>
              <input
                type="number"
                min={1}
                step={1}
                required
                value={dayNumber}
                onChange={(e) => handleDayChange(e.target.value)}
                className="w-full rounded-xl border border-[#DFD8C8] bg-[#FCFBF7] px-3 py-2 text-sm text-[#252B28] outline-none focus:border-[#173D32] focus:bg-white focus:ring-2 focus:ring-[#173D32]/15"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[#5A635E]">
                Planned Date
              </label>
              <div className="relative">
                <Calendar className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[#7A837E]" />
                <input
                  type="date"
                  value={plannedDate}
                  onChange={(e) => {
                    setPlannedDateTouched(true);
                    setPlannedDate(e.target.value);
                  }}
                  className="w-full rounded-xl border border-[#DFD8C8] bg-[#FCFBF7] py-2 pr-2.5 pl-8 text-xs text-[#252B28] outline-none focus:border-[#173D32] focus:bg-white focus:ring-2 focus:ring-[#173D32]/15"
                />
              </div>
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[#5A635E]">
                Planned Time
              </label>
              <input
                type="time"
                value={plannedTime}
                onChange={(e) => setPlannedTime(e.target.value)}
                className="w-full rounded-xl border border-[#DFD8C8] bg-[#FCFBF7] px-3 py-2 text-sm text-[#252B28] outline-none focus:border-[#173D32] focus:bg-white focus:ring-2 focus:ring-[#173D32]/15"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#5A635E]">
                <Tag className="h-3.5 w-3.5 text-[#7A837E]" />
                Category
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full rounded-xl border border-[#DFD8C8] bg-[#FCFBF7] px-3 py-2 text-sm text-[#252B28] outline-none focus:border-[#173D32] focus:bg-white focus:ring-2 focus:ring-[#173D32]/15"
              >
                {SUB_LOCATION_CATEGORIES.map((cat) => (
                  <option key={cat.value} value={cat.value}>
                    {cat.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#5A635E]">
                <IndianRupee className="h-3.5 w-3.5 text-[#7A837E]" />
                Est. Cost ({currencySymbol})
              </label>
              <input
                type="number"
                min={0}
                step="any"
                value={estimatedCost}
                onChange={(e) => setEstimatedCost(e.target.value)}
                placeholder="e.g., 250"
                className="w-full rounded-xl border border-[#DFD8C8] bg-[#FCFBF7] px-3 py-2 text-sm text-[#252B28] outline-none focus:border-[#173D32] focus:bg-white focus:ring-2 focus:ring-[#173D32]/15"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[#5A635E]">
                Suggested Duration
              </label>
              <input
                type="text"
                value={suggestedDuration}
                onChange={(e) => setSuggestedDuration(e.target.value)}
                placeholder="e.g., 2 hours"
                className="w-full rounded-xl border border-[#DFD8C8] bg-[#FCFBF7] px-3 py-2 text-sm text-[#252B28] outline-none focus:border-[#173D32] focus:bg-white focus:ring-2 focus:ring-[#173D32]/15"
              />
            </div>
            <div>
              <label className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#5A635E]">
                <Clock className="h-3.5 w-3.5 text-[#7A837E]" />
                Duration (minutes)
              </label>
              <input
                type="number"
                min={0}
                step={5}
                value={durationMinutes}
                onChange={(e) => setDurationMinutes(e.target.value)}
                placeholder="e.g., 120"
                className="w-full rounded-xl border border-[#DFD8C8] bg-[#FCFBF7] px-3 py-2 text-sm text-[#252B28] outline-none focus:border-[#173D32] focus:bg-white focus:ring-2 focus:ring-[#173D32]/15"
              />
            </div>
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <label className="text-xs font-semibold uppercase tracking-wider text-[#5A635E]">
                Address / Map Search{' '}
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
              value={address}
              onChangeText={(nextAddr) => setAddress(nextAddr)}
              coords={coords}
              onChangeCoords={applyCoords}
              contextHint={selectedParentStop?.title || ''}
              onSelectPlace={(place) => {
                setAddress(place.displayName || place.name);
                if (!name.trim()) {
                  setName(place.name);
                }
                applyCoords({ latitude: place.latitude, longitude: place.longitude });
              }}
              placeholder={`Search landmark inside ${selectedParentStop?.title || 'city'}...`}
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
                    placeholder="12.9507"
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
                    placeholder="77.5848"
                    className="w-full rounded-lg border border-[#DFD8C8] bg-white px-2.5 py-1.5 text-xs text-[#252B28] outline-none focus:border-[#173D32]"
                  />
                </div>
              </div>
            )}
          </div>

          <div>
            <label className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#5A635E]">
              <FileText className="h-3.5 w-3.5 text-[#7A837E]" />
              Description / Notes
            </label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Opening hours, ticket tips, highlights..."
              className="w-full rounded-xl border border-[#DFD8C8] bg-[#FCFBF7] px-3 py-2 text-sm text-[#252B28] outline-none focus:border-[#173D32] focus:bg-white focus:ring-2 focus:ring-[#173D32]/15"
            />
          </div>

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
              {mode === 'edit' ? 'Save Place' : 'Add Place'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
