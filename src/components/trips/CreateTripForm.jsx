'use client';

import { useState } from 'react';
import { Calendar, Compass, Loader2, Plus, Wallet, X } from 'lucide-react';
import { SUPPORTED_CURRENCIES, getCurrencySymbol } from '@/lib/route/travelModes';
import { parseAmountToPaise } from '@/lib/expenses/expenseCalculations';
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
  const [budgetAmount, setBudgetAmount] = useState('');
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

    let budgetPaise = null;
    if (budgetAmount.trim()) {
      const parsedBudget = parseAmountToPaise(budgetAmount);
      if (!parsedBudget.valid) {
        setError(parsedBudget.error || 'Enter a valid trip budget.');
        return;
      }
      budgetPaise = parsedBudget.paise;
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
        budgetPaise,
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
      className="animate-editorial-enter rounded-2xl border border-[#E4DED0] bg-white p-6 shadow-[0_12px_32px_rgba(23,61,50,0.06)] sm:p-8"
    >
      <div className="mb-6 flex items-start justify-between gap-4 border-b border-[#EFECE3] pb-5">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#D5E4D4] text-[#173D32]">
            <Compass className="h-5 w-5" />
          </span>
          <div>
            <h2 className="font-editorial text-2xl tracking-tight text-[#252B28]">
              Plan a New Journey
            </h2>
            <p className="mt-0.5 text-sm text-[#5A635E]">
              Origin and destination automatically initialize your route timeline and shared ledger.
            </p>
          </div>
        </div>
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="rounded-lg p-2 text-[#5A635E] transition hover:bg-[#F7F4EC] hover:text-[#252B28]"
            aria-label="Close form"
          >
            <X className="h-5 w-5" />
          </button>
        )}
      </div>

      {error && (
        <div className="mb-5 rounded-xl border border-[#B43F2B]/25 bg-[#FFF7F5] px-4 py-3 text-sm text-[#8F2D1D]">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[#5A635E]">
            Trip Title *
          </label>
          <input
            type="text"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g., Bangalore to Ooty Highland Circuit"
            className="w-full rounded-xl border border-[#DFD8C8] bg-[#FCFBF7] px-4 py-2.5 text-sm text-[#252B28] outline-none transition focus:border-[#173D32] focus:bg-white focus:ring-2 focus:ring-[#173D32]/15"
          />
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[#5A635E]">
            Origin City *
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
            iconColorClass="text-[#173D32]"
            placeholder="e.g., Bangalore"
          />
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[#5A635E]">
            Final Destination *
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
            iconColorClass="text-[#C76C41]"
            placeholder="e.g., Ooty"
          />
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[#5A635E]">
            Departure Date
          </label>
          <div className="relative">
            <Calendar className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#7A837E]" />
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="w-full rounded-xl border border-[#DFD8C8] bg-[#FCFBF7] py-2.5 pr-3.5 pl-10 text-sm text-[#252B28] outline-none transition focus:border-[#173D32] focus:bg-white focus:ring-2 focus:ring-[#173D32]/15"
            />
          </div>
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[#5A635E]">
            Return Date
          </label>
          <div className="relative">
            <Calendar className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#7A837E]" />
            <input
              type="date"
              value={endDate}
              min={startDate || undefined}
              onChange={(e) => setEndDate(e.target.value)}
              className="w-full rounded-xl border border-[#DFD8C8] bg-[#FCFBF7] py-2.5 pr-3.5 pl-10 text-sm text-[#252B28] outline-none transition focus:border-[#173D32] focus:bg-white focus:ring-2 focus:ring-[#173D32]/15"
            />
          </div>
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[#5A635E]">
            Base Currency
          </label>
          <select
            value={currency}
            onChange={(e) => setCurrency(e.target.value)}
            className="w-full rounded-xl border border-[#DFD8C8] bg-[#FCFBF7] px-3.5 py-2.5 text-sm text-[#252B28] outline-none transition focus:border-[#173D32] focus:bg-white focus:ring-2 focus:ring-[#173D32]/15"
          >
            {SUPPORTED_CURRENCIES.map((c) => (
              <option key={c.code} value={c.code}>
                {c.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[#5A635E]">
            Trip Budget <span className="font-normal lowercase text-[#7A837E]">(optional)</span>
          </label>
          <div className="relative">
            <Wallet className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#7A837E]" />
            <input
              type="text"
              inputMode="decimal"
              value={budgetAmount}
              onChange={(e) => setBudgetAmount(e.target.value)}
              placeholder={`e.g., ${getCurrencySymbol(currency)} 45000`}
              className="w-full rounded-xl border border-[#DFD8C8] bg-[#FCFBF7] py-2.5 pr-3.5 pl-10 text-sm text-[#252B28] tabular-nums outline-none transition focus:border-[#173D32] focus:bg-white focus:ring-2 focus:ring-[#173D32]/15"
            />
          </div>
        </div>

        <div className="sm:col-span-2">
          <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[#5A635E]">
            Notes <span className="font-normal lowercase text-[#7A837E]">(optional)</span>
          </label>
          <input
            type="text"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Tea estates, scenic viewpoints, and group dinner spots"
            className="w-full rounded-xl border border-[#DFD8C8] bg-[#FCFBF7] px-4 py-2.5 text-sm text-[#252B28] outline-none transition focus:border-[#173D32] focus:bg-white focus:ring-2 focus:ring-[#173D32]/15"
          />
        </div>

        <div className="sm:col-span-2">
          <label className="mb-2 block text-xs font-semibold uppercase tracking-wider text-[#5A635E]">
            Primary Travel Mode ({origin.trim() || 'Origin'} → {destination.trim() || 'Destination'})
          </label>
          <TravelModeSelector
            value={initialMode}
            onChange={setInitialMode}
            label="Initial travel mode"
          />
        </div>
      </div>

      <div className="mt-6 flex items-center justify-end gap-3 border-t border-[#EFECE3] pt-5">
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="rounded-xl border border-[#DFD8C8] px-4 py-2.5 text-sm font-medium text-[#5A635E] transition hover:bg-[#F7F4EC] hover:text-[#252B28]"
          >
            Cancel
          </button>
        )}
        <button
          type="submit"
          disabled={submitting}
          className="inline-flex items-center gap-2 rounded-xl bg-[#173D32] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#112E26] disabled:opacity-60"
        >
          {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
          Create Trip & Open Workspace
        </button>
      </div>
    </form>
  );
}
