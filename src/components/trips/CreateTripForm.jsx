'use client';

import { useState } from 'react';
import { Calendar, Compass, Loader2, Plus, X } from 'lucide-react';
import { SUPPORTED_CURRENCIES } from '@/lib/route/travelModes';
import LocationSearchInput from '@/components/maps/LocationSearchInput';
import TravelModeSelector from '@/components/route/TravelModeSelector';

export default function CreateTripForm({ onCreate, onCancel }) {
  const [title, setTitle] = useState('');
  const [origin, setOrigin] = useState('');
  const [originCoords, setOriginCoords] = useState(null);
  const [destination, setDestination] = useState('');
  const [destinationCoords, setDestinationCoords] = useState(null);
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [currency, setCurrency] = useState('INR');
  const [initialMode, setInitialMode] = useState('car');
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');

    if (!title.trim() || !origin.trim() || !destination.trim()) {
      setError('Trip name, origin, and destination are required.');
      return;
    }

    if (startDate && endDate && endDate < startDate) {
      setError('End date must be on or after start date.');
      return;
    }

    setSubmitting(true);
    try {
      await onCreate({
        title: title.trim(),
        origin: origin.trim(),
        destination: destination.trim(),
        originCoords,
        destinationCoords,
        startDate: startDate || null,
        endDate: endDate || null,
        currency,
        initialMode,
        description: description.trim(),
      });
    } catch (err) {
      setError(err?.message || 'Failed to create trip.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6"
    >
      <div className="mb-5 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-teal-50 text-teal-700">
            <Compass className="h-5 w-5" />
          </span>
          <div>
            <h2 className="text-lg font-bold text-slate-900">Create a New Trip</h2>
            <p className="text-xs text-slate-500">
              Your origin and destination will initialize the route planner automatically.
            </p>
          </div>
        </div>
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
            aria-label="Close form"
          >
            <X className="h-5 w-5" />
          </button>
        )}
      </div>

      {error && (
        <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label className="mb-1.5 block text-sm font-medium text-slate-700">
            Trip Name *
          </label>
          <input
            type="text"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g., Konkan Coast Road Trip"
            className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-teal-500 focus:ring-2 focus:ring-teal-500/20"
          />
        </div>

        <div>
          <label className="mb-1.5 block text-sm font-medium text-slate-700">
            Origin *
          </label>
          <LocationSearchInput
            required
            value={origin}
            onChangeText={setOrigin}
            coords={originCoords}
            onChangeCoords={setOriginCoords}
            onSelectPlace={(place) => {
              setOrigin(place.name || place.displayName);
              setOriginCoords({ latitude: place.latitude, longitude: place.longitude });
            }}
            iconColorClass="text-emerald-600"
            placeholder="e.g., Mumbai"
          />
        </div>

        <div>
          <label className="mb-1.5 block text-sm font-medium text-slate-700">
            Destination *
          </label>
          <LocationSearchInput
            required
            value={destination}
            onChangeText={setDestination}
            coords={destinationCoords}
            onChangeCoords={setDestinationCoords}
            onSelectPlace={(place) => {
              setDestination(place.name || place.displayName);
              setDestinationCoords({ latitude: place.latitude, longitude: place.longitude });
            }}
            iconColorClass="text-amber-600"
            placeholder="e.g., Goa"
          />
        </div>

        <div>
          <label className="mb-1.5 block text-sm font-medium text-slate-700">
            Start Date
          </label>
          <div className="relative">
            <Calendar className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="w-full rounded-xl border border-slate-200 py-2.5 pr-3 pl-9 text-sm text-slate-900 outline-none focus:border-teal-500 focus:ring-2 focus:ring-teal-500/20"
            />
          </div>
        </div>

        <div>
          <label className="mb-1.5 block text-sm font-medium text-slate-700">
            End Date
          </label>
          <div className="relative">
            <Calendar className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="date"
              value={endDate}
              min={startDate || undefined}
              onChange={(e) => setEndDate(e.target.value)}
              className="w-full rounded-xl border border-slate-200 py-2.5 pr-3 pl-9 text-sm text-slate-900 outline-none focus:border-teal-500 focus:ring-2 focus:ring-teal-500/20"
            />
          </div>
        </div>

        <div>
          <label className="mb-1.5 block text-sm font-medium text-slate-700">
            Base Currency
          </label>
          <select
            value={currency}
            onChange={(e) => setCurrency(e.target.value)}
            className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-teal-500 focus:ring-2 focus:ring-teal-500/20"
          >
            {SUPPORTED_CURRENCIES.map((c) => (
              <option key={c.code} value={c.code}>
                {c.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="mb-1.5 block text-sm font-medium text-slate-700">
            Notes <span className="text-xs font-normal text-slate-400">(optional)</span>
          </label>
          <input
            type="text"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Weekend getaway with college friends"
            className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-teal-500 focus:ring-2 focus:ring-teal-500/20"
          />
        </div>

        <div className="sm:col-span-2">
          <label className="mb-1.5 block text-sm font-medium text-slate-700">
            Primary Travel Mode ({origin.trim() || 'Origin'} → {destination.trim() || 'Destination'})
          </label>
          <TravelModeSelector
            value={initialMode}
            onChange={setInitialMode}
            label="Initial travel mode"
          />
        </div>
      </div>

      <div className="mt-5 flex items-center justify-end gap-2">
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
          >
            Cancel
          </button>
        )}
        <button
          type="submit"
          disabled={submitting}
          className="inline-flex items-center gap-1.5 rounded-xl bg-teal-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-teal-700 disabled:opacity-60"
        >
          {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
          Create Trip & Plan Route
        </button>
      </div>
    </form>
  );
}
