'use client';

import { useState } from 'react';
import { Clock, Loader2, MapPin, StickyNote, X } from 'lucide-react';
import { computeDurationFromTimes } from '@/lib/route/routePlanner';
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

    setSubmitting(true);
    try {
      await onSubmit({
        stopInput: {
          title: title.trim(),
          location_name: locationName.trim() || title.trim(),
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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
      <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-slate-200 bg-white p-5 shadow-xl sm:p-6">
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              {mode === 'edit' ? 'Edit Stop' : isInsertBetween ? 'Insert Intermediate Stop' : 'Add Stop'}
            </h2>
            {isInsertBetween && (
              <p className="mt-0.5 text-xs text-slate-500">
                Inserting between <span className="font-semibold text-slate-700">{insertContext.prevStop.title}</span> and{' '}
                <span className="font-semibold text-slate-700">{insertContext.nextStop.title}</span>
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
            aria-label="Close modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {error && (
          <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="mb-1.5 block text-sm font-medium text-slate-700">
              Stop Name *
            </label>
            <div className="relative">
              <MapPin className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Pune, Lonavala Viewpoint, Jaipur"
                className="w-full rounded-xl border border-slate-200 py-2.5 pr-3 pl-9 text-sm text-slate-900 outline-none focus:border-teal-500 focus:ring-2 focus:ring-teal-500/20"
              />
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-sm font-medium text-slate-700">
              Location / Landmark <span className="text-xs font-normal text-slate-400">(optional)</span>
            </label>
            <input
              type="text"
              value={locationName}
              onChange={(e) => setLocationName(e.target.value)}
              placeholder="Station, airport, hotel, or area name"
              className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-teal-500 focus:ring-2 focus:ring-teal-500/20"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-sm font-medium text-slate-700">
                Arrival Time
              </label>
              <input
                type="datetime-local"
                value={arrivalAt}
                onChange={(e) => handleTimeChange(e.target.value, departureAt)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-900 outline-none focus:border-teal-500 focus:ring-2 focus:ring-teal-500/20"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-sm font-medium text-slate-700">
                Departure Time
              </label>
              <input
                type="datetime-local"
                value={departureAt}
                onChange={(e) => handleTimeChange(arrivalAt, e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-900 outline-none focus:border-teal-500 focus:ring-2 focus:ring-teal-500/20"
              />
            </div>
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label className="text-sm font-medium text-slate-700">
                Stay / Stop Duration (minutes)
              </label>
              <button
                type="button"
                onClick={handleAutoDuration}
                className="text-xs font-medium text-teal-700 hover:text-teal-800"
              >
                Auto-calc from times
              </button>
            </div>
            <div className="relative">
              <Clock className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="number"
                min={0}
                step={5}
                value={durationMinutes}
                onChange={(e) => setDurationMinutes(e.target.value)}
                placeholder="e.g., 90"
                className="w-full rounded-xl border border-slate-200 py-2.5 pr-3 pl-9 text-sm text-slate-900 outline-none focus:border-teal-500 focus:ring-2 focus:ring-teal-500/20"
              />
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-sm font-medium text-slate-700">
              Notes
            </label>
            <div className="relative">
              <StickyNote className="pointer-events-none absolute top-3 left-3 h-4 w-4 text-slate-400" />
              <textarea
                rows={3}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Check-in info, must-visit spots, meeting point, reminders..."
                className="w-full rounded-xl border border-slate-200 py-2.5 pr-3 pl-9 text-sm text-slate-900 outline-none focus:border-teal-500 focus:ring-2 focus:ring-teal-500/20"
              />
            </div>
          </div>

          {mode === 'add' && insertContext && (
            <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Travel Mode Assignment
              </p>

              {insertContext.prevStop && (
                <div>
                  <p className="mb-1.5 text-xs font-medium text-slate-700">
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
                  <p className="mb-1.5 text-xs font-medium text-slate-700">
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

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 rounded-xl bg-teal-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-teal-700 disabled:cursor-not-allowed disabled:opacity-60"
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
