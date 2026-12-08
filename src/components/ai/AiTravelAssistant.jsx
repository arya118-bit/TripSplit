'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Check,
  CheckCircle2,
  Clock,
  KeyRound,
  Loader2,
  MapPin,
  MessageSquare,
  Pencil,
  RefreshCw,
  Send,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
  Wand2,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { insertStopAndPersist } from '@/lib/supabase/trips';
import { formatPaise } from '@/lib/expenses/expenseCalculations';
import { getTravelModeMeta } from '@/lib/route/travelModes';
import { AI_PROVIDER_CATALOG, INTEREST_PRESETS } from '@/lib/ai/providers';
import LazyTripRouteMap from '@/components/maps/LazyTripRouteMap';
import ProviderSettingsModal from './ProviderSettingsModal';

function ProviderLogo({ providerId }) {
  switch (providerId) {
    case 'openai':
      return (
        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8">
          <circle cx="12" cy="12" r="9" />
          <path d="M8.5 10.5c0-1.9 1.6-3.5 3.5-3.5s3.5 1.6 3.5 3.5-1.6 3.5-3.5 3.5" />
          <path d="M12 14v3.5" />
        </svg>
      );
    case 'anthropic':
      return (
        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8">
          <path d="M12 3v18M4.5 7.5l15 9M19.5 7.5l-15 9" strokeLinecap="round" />
        </svg>
      );
    case 'gemini':
    default:
      return (
        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8">
          <path d="M12 3c1.5 4.8 4.2 7.5 9 9-4.8 1.5-7.5 4.2-9 9-1.5-4.8-4.2-7.5-9-9 4.8-1.5 7.5-4.2 9-9Z" />
        </svg>
      );
  }
}

const QUICK_REFINEMENTS = [
  'Make Day 2 less hectic',
  'Suggest cheaper restaurants',
  'Replace shopping with adventure activities',
  'Reduce the total estimated budget',
];

function hydrateSuggestionRows(rows = [], itinerary = null) {
  if (rows && rows.length > 0) {
    return rows.map((row, idx) => ({
      ...row,
      clientKey: row.id || `db-${row.day_number}-${idx}`,
    }));
  }
  if (!itinerary?.days) return [];
  const flat = [];
  for (const day of itinerary.days) {
    (day.activities || []).forEach((act, idx) => {
      flat.push({
        id: null,
        clientKey: `mem-${day.day}-${idx}-${act.name}`,
        day_number: day.day,
        day_date: day.date || '',
        sort_order: idx,
        name: act.name,
        location: act.location,
        latitude: act.latitude ?? null,
        longitude: act.longitude ?? null,
        coord_source: act.coord_source || 'none',
        description: act.description || '',
        suggested_duration: act.suggested_duration || '',
        duration_minutes: act.duration_minutes ?? null,
        category: act.category || 'sightseeing',
        estimated_cost: act.estimated_cost ?? null,
        status: 'pending',
      });
    });
  }
  return flat;
}

export default function AiTravelAssistant({
  trip,
  stops = [],
  legs = [],
  members = [],
  userId,
  initialAiData = null,
  onRouteUpdated,
  onViewRoute,
}) {
  const [providers, setProviders] = useState(
    AI_PROVIDER_CATALOG.map((p) => ({
      ...p,
      configured: false,
      source: 'none',
      preferredModel: p.defaultModel,
    }))
  );
  const [providersLoaded, setProvidersLoaded] = useState(false);
  const [selectedProviderId, setSelectedProviderId] = useState(
    initialAiData?.generation?.provider_id || 'openai'
  );
  const [selectedModel, setSelectedModel] = useState(
    initialAiData?.generation?.model || 'gpt-4o-mini'
  );
  const [showSettingsModal, setShowSettingsModal] = useState(false);

  const [interests, setInterests] = useState(
    initialAiData?.generation?.preferences?.interests || [
      'Nature',
      'Food and restaurants',
    ]
  );
  const [customPreferences, setCustomPreferences] = useState(
    initialAiData?.generation?.preferences?.customPreferences || ''
  );

  const [currentItinerary, setCurrentItinerary] = useState(
    initialAiData?.generation?.itinerary_json || null
  );
  const [suggestions, setSuggestions] = useState(() =>
    hydrateSuggestionRows(
      initialAiData?.suggestions || [],
      initialAiData?.generation?.itinerary_json || null
    )
  );
  const [conversations, setConversations] = useState(
    initialAiData?.conversations || []
  );

  const [generating, setGenerating] = useState(false);
  const [progressLabel, setProgressLabel] = useState('');
  const [errorState, setErrorState] = useState(null);
  const [migrationWarning, setMigrationWarning] = useState(
    initialAiData?.migrationWarning || ''
  );

  const [selectedSuggestionKey, setSelectedSuggestionKey] = useState(null);
  const [editingKey, setEditingKey] = useState(null);
  const [editDraft, setEditDraft] = useState(null);

  const [refinementInput, setRefinementInput] = useState('');
  const [insertPlacement, setInsertPlacement] = useState('before_destination');
  const [confirmImport, setConfirmImport] = useState(false);
  const [savingToRoute, setSavingToRoute] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState('');

  // Load live provider configuration status from server API
  useEffect(() => {
    let mounted = true;
    async function loadProviders() {
      try {
        const res = await fetch('/api/ai/providers');
        if (!res.ok) return;
        const data = await res.json();
        if (!mounted || !Array.isArray(data?.providers)) return;
        setProviders(data.providers);

        const current = data.providers.find((p) => p.id === selectedProviderId);
        if (current) {
          const validIds = new Set(current.models.map((m) => m.id));
          const preferred = validIds.has(current.preferredModel)
            ? current.preferredModel
            : current.defaultModel;
          setSelectedModel(preferred);
        }
      } finally {
        if (mounted) setProvidersLoaded(true);
      }
    }
    loadProviders();
    return () => {
      mounted = false;
    };
    // Run once on mount; provider switching updates selectedModel via handleSelectProvider
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const activeProvider = useMemo(
    () => providers.find((p) => p.id === selectedProviderId) || providers[0],
    [providers, selectedProviderId]
  );

  const activeTravellerCount = useMemo(() => {
    const unique = new Set();
    for (const m of members) {
      if (!m.left_at && m.user_id) unique.add(m.user_id);
    }
    return Math.max(1, unique.size);
  }, [members]);

  const acceptedSuggestions = useMemo(
    () => suggestions.filter((s) => s.status === 'accepted'),
    [suggestions]
  );

  const daysGrouped = useMemo(() => {
    const map = new Map();
    for (const item of suggestions) {
      const dayNum = item.day_number || 1;
      if (!map.has(dayNum)) {
        map.set(dayNum, {
          day: dayNum,
          date: item.day_date || '',
          items: [],
        });
      }
      map.get(dayNum).items.push(item);
    }
    return [...map.values()].sort((a, b) => a.day - b.day);
  }, [suggestions]);

  function handleSelectProvider(provider) {
    setSelectedProviderId(provider.id);
    const validIds = new Set((provider.models || []).map((m) => m.id));
    const nextModel = validIds.has(provider.preferredModel)
      ? provider.preferredModel
      : provider.defaultModel;
    setSelectedModel(nextModel);
    setErrorState(null);
  }

  function toggleInterest(label) {
    setInterests((prev) =>
      prev.includes(label) ? prev.filter((item) => item !== label) : [...prev, label]
    );
  }

  async function runAiGeneration({ refinementMessage = '' } = {}) {
    setErrorState(null);
    setSaveSuccess('');
    setConfirmImport(false);

    if (!activeProvider?.configured) {
      setErrorState({
        code: 'PROVIDER_NOT_CONFIGURED',
        message: `${activeProvider?.name} is not configured yet. Add its API key in Provider Settings or server environment variables.`,
        retryable: false,
      });
      return;
    }

    setGenerating(true);
    setProgressLabel(
      refinementMessage
        ? `Refining itinerary with ${activeProvider.name} (${selectedModel})...`
        : `Sending trip context to ${activeProvider.name} (${selectedModel}) & geocoding places...`
    );

    try {
      const res = await fetch('/api/ai/itinerary', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tripId: trip.id,
          providerId: selectedProviderId,
          model: selectedModel,
          interests,
          customPreferences,
          refinementMessage,
          currentItinerary: refinementMessage ? currentItinerary : null,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorState({
          code: data?.code || 'PROVIDER_ERROR',
          message: data?.error || 'AI generation failed.',
          retryable: data?.retryable !== false,
          lastRefinement: refinementMessage,
        });
        return;
      }

      setCurrentItinerary(data.itinerary || null);
      setSuggestions(hydrateSuggestionRows(data.suggestions || [], data.itinerary || null));
      if (Array.isArray(data.conversations) && data.conversations.length > 0) {
        setConversations(data.conversations);
      } else {
        setConversations((prev) => [
          ...prev,
          {
            id: `local-u-${Date.now()}`,
            role: 'user',
            message: refinementMessage || 'Generate itinerary',
          },
          {
            id: `local-a-${Date.now() + 1}`,
            role: 'assistant',
            message: data.itinerary?.trip_summary || 'Itinerary updated.',
          },
        ]);
      }

      if (Array.isArray(data.stops) && data.stops.length > 0) {
        onRouteUpdated?.(data.stops, legs);
      }

      if (data.migrationWarning) {
        setMigrationWarning(data.migrationWarning);
      }
      if (refinementMessage) {
        setRefinementInput('');
      }
    } catch {
      setErrorState({
        code: 'NETWORK_ERROR',
        message: 'Network error communicating with TripSplit server.',
        retryable: true,
        lastRefinement: refinementMessage,
      });
    } finally {
      setGenerating(false);
      setProgressLabel('');
    }
  }

  async function updateSuggestionStatus(keys, nextStatus) {
    const keySet = new Set(Array.isArray(keys) ? keys : [keys]);
    const targetDbIds = suggestions
      .filter((s) => keySet.has(s.clientKey) && s.id)
      .map((s) => s.id);

    setSuggestions((prev) =>
      prev.map((item) =>
        keySet.has(item.clientKey) ? { ...item, status: nextStatus } : item
      )
    );
    setConfirmImport(false);

    if (targetDbIds.length > 0) {
      await fetch('/api/ai/suggestions', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          suggestionIds: targetDbIds,
          status: nextStatus,
        }),
      }).catch(() => {});
    }
  }

  function startEditing(item) {
    setEditingKey(item.clientKey);
    setEditDraft({
      name: item.name,
      location: item.location || '',
      suggested_duration: item.suggested_duration || '',
      duration_minutes: item.duration_minutes ?? '',
      description: item.description || '',
    });
  }

  async function saveEdit(item) {
    if (!editDraft?.name?.trim()) return;
    const patched = {
      name: editDraft.name.trim(),
      location: editDraft.location.trim(),
      suggested_duration: editDraft.suggested_duration.trim(),
      duration_minutes:
        editDraft.duration_minutes === '' ? null : Number(editDraft.duration_minutes),
      description: editDraft.description.trim(),
    };

    setSuggestions((prev) =>
      prev.map((s) => (s.clientKey === item.clientKey ? { ...s, ...patched } : s))
    );
    setEditingKey(null);
    setEditDraft(null);

    if (item.id) {
      await fetch('/api/ai/suggestions', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          suggestionId: item.id,
          ...patched,
        }),
      }).catch(() => {});
    }
  }

  function moveSuggestionWithinDay(item, direction) {
    const dayItems = suggestions.filter((s) => s.day_number === item.day_number);
    const idx = dayItems.findIndex((s) => s.clientKey === item.clientKey);
    const swapIdx = idx + direction;
    if (idx === -1 || swapIdx < 0 || swapIdx >= dayItems.length) return;

    const target = dayItems[swapIdx];
    setSuggestions((prev) => {
      const next = [...prev];
      const posA = next.findIndex((s) => s.clientKey === item.clientKey);
      const posB = next.findIndex((s) => s.clientKey === target.clientKey);
      const temp = next[posA];
      next[posA] = next[posB];
      next[posB] = temp;
      return next;
    });
  }

  async function handleGeocodeMissingStops(missingStops) {
    const res = await fetch('/api/geocode', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        places: missingStops.map((s) => ({
          id: s.id,
          query: s.location_name || s.title,
        })),
      }),
    });
    if (!res.ok) return;
    const data = await res.json();
    const byId = new Map((data.results || []).map((r) => [r.id, r]));
    const supabase = createClient();

    const updatedStops = await Promise.all(
      stops.map(async (s) => {
        const geo = byId.get(s.id);
        if (geo?.latitude != null && geo?.longitude != null) {
          const { data: saved } = await supabase
            .from('stops')
            .update({ latitude: geo.latitude, longitude: geo.longitude })
            .eq('id', s.id)
            .select('*')
            .single();
          return saved || { ...s, latitude: geo.latitude, longitude: geo.longitude };
        }
        return s;
      })
    );

    onRouteUpdated?.(updatedStops, legs);
  }

  async function handleConfirmAddToRoute() {
    if (acceptedSuggestions.length === 0) return;
    setSavingToRoute(true);
    setErrorState(null);
    setSaveSuccess('');

    try {
      const supabase = createClient();
      let workingStops = [...stops];
      let workingLegs = [...legs];
      const importedIds = [];

      for (const item of acceptedSuggestions) {
        const insertIndex =
          insertPlacement === 'before_destination' && workingStops.length >= 2
            ? workingStops.length - 1
            : workingStops.length;

        const result = await insertStopAndPersist(supabase, {
          tripId: trip.id,
          userId,
          currentStops: workingStops,
          currentLegs: workingLegs,
          stopInput: {
            title: item.name,
            location_name: item.location || item.name,
            arrival_at: null,
            departure_at: null,
            duration_minutes: item.duration_minutes ?? null,
            notes: [
              item.suggested_duration ? `Suggested duration: ${item.suggested_duration}` : null,
              item.description,
            ]
              .filter(Boolean)
              .join(' — '),
          },
          insertIndex,
          incomingMode: 'car',
          outgoingMode: 'car',
        });

        workingStops = result.stops;
        workingLegs = result.legs;

        // Preserve verified geocoded coordinates on the newly inserted stop
        const matchedNewStop = workingStops.find(
          (s) => s.title === item.name && s.latitude == null && item.latitude != null
        );
        if (matchedNewStop) {
          const { data: coordUpdated } = await supabase
            .from('stops')
            .update({ latitude: item.latitude, longitude: item.longitude })
            .eq('id', matchedNewStop.id)
            .select('*')
            .single();
          if (coordUpdated) {
            workingStops = workingStops.map((s) =>
              s.id === coordUpdated.id ? coordUpdated : s
            );
          }
        }

        if (item.id) importedIds.push(item.id);
      }

      if (importedIds.length > 0) {
        await fetch('/api/ai/suggestions', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            suggestionIds: importedIds,
            status: 'imported',
          }),
        }).catch(() => {});
      }

      const acceptedKeys = new Set(acceptedSuggestions.map((a) => a.clientKey));
      setSuggestions((prev) =>
        prev.map((s) => (acceptedKeys.has(s.clientKey) ? { ...s, status: 'imported' } : s))
      );
      onRouteUpdated?.(workingStops, workingLegs);
      setConfirmImport(false);
      setSaveSuccess(
        `Added ${acceptedSuggestions.length} accepted ${
          acceptedSuggestions.length === 1 ? 'destination' : 'destinations'
        } to your trip route in Supabase.`
      );
    } catch (err) {
      setErrorState({
        code: 'SAVE_ERROR',
        message: err?.message || 'Failed to save accepted suggestions to your route.',
        retryable: true,
      });
    } finally {
      setSavingToRoute(false);
    }
  }

  return (
    <div className="space-y-6">
      {migrationWarning && (
        <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
          <span>{migrationWarning}</span>
        </div>
      )}

      {/* 1. Provider, Model & Trip Context Configuration */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">
              <Sparkles className="h-5 w-5 text-teal-600" />
              AI Travel Assistant
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Select an official AI provider, customize preferences, and generate a day-wise itinerary directly inside TripSplit.
            </p>
          </div>

          <button
            type="button"
            onClick={() => setShowSettingsModal(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-100"
          >
            <KeyRound className="h-3.5 w-3.5 text-teal-600" />
            Provider API Keys
          </button>
        </div>

        {/* Provider Selector Cards */}
        <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
          {providers.map((provider) => {
            const isSelected = provider.id === selectedProviderId;
            return (
              <button
                key={provider.id}
                type="button"
                onClick={() => handleSelectProvider(provider)}
                aria-pressed={isSelected}
                className={`flex flex-col justify-between rounded-xl border p-3.5 text-left transition ${
                  isSelected
                    ? 'border-teal-600 bg-teal-50/40 ring-2 ring-teal-500/20'
                    : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`flex h-9 w-9 items-center justify-center rounded-lg border ${provider.badgeBg}`}
                    >
                      <ProviderLogo providerId={provider.id} />
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                        !providersLoaded
                          ? 'bg-slate-100 text-slate-500'
                          : provider.configured
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-slate-100 text-slate-500'
                      }`}
                    >
                      {!providersLoaded
                        ? 'Checking'
                        : provider.configured
                        ? provider.source === 'server'
                          ? 'Server Ready'
                          : 'Key Ready'
                        : 'Not Set'}
                    </span>
                  </div>
                  <p className="mt-2.5 text-sm font-bold text-slate-900">{provider.name}</p>
                  <p className="mt-0.5 text-[11px] text-slate-500">{provider.tagline}</p>
                </div>
              </button>
            );
          })}
        </div>

        {activeProvider?.note && (
          <p className="mt-2.5 text-[11px] text-slate-500">{activeProvider.note}</p>
        )}

        {/* Model Selector & Unconfigured Notice */}
        <div className="mt-4 grid grid-cols-1 gap-4 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">
              Model ({activeProvider?.name})
            </label>
            <select
              value={selectedModel}
              onChange={(e) => setSelectedModel(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-teal-500"
            >
              {(activeProvider?.models || []).map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col justify-center">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Connection Status
            </p>
            {activeProvider?.configured ? (
              <p className="mt-1 flex items-center gap-1.5 text-sm font-medium text-emerald-700">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                Connected ({activeProvider.source === 'server' ? 'Server env' : 'Personal key'}{' '}
                {activeProvider.keyHint})
              </p>
            ) : (
              <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-amber-800">
                <span>
                  Unavailable — missing <code>{activeProvider?.envVars?.join(', ')}</code>.
                </span>
                <button
                  type="button"
                  onClick={() => setShowSettingsModal(true)}
                  className="font-semibold text-teal-700 underline hover:text-teal-800"
                >
                  Add personal key
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Automatic Trip Context */}
        <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Automatic Trip Context (From Supabase)
          </p>
          <div className="mt-2 flex flex-wrap gap-2 text-xs text-slate-700">
            <span className="rounded-lg bg-white px-2.5 py-1 ring-1 ring-slate-200">
              <strong>Trip:</strong> {trip.title}
            </span>
            <span className="rounded-lg bg-white px-2.5 py-1 ring-1 ring-slate-200">
              <strong>Route:</strong> {trip.origin || stops[0]?.title || 'Origin'} →{' '}
              {trip.destination || stops[stops.length - 1]?.title || 'Destination'}
            </span>
            <span className="rounded-lg bg-white px-2.5 py-1 ring-1 ring-slate-200">
              <strong>Stops:</strong> {stops.length}
            </span>
            <span className="rounded-lg bg-white px-2.5 py-1 ring-1 ring-slate-200">
              <strong>Travellers:</strong> {activeTravellerCount}
            </span>
            <span className="rounded-lg bg-white px-2.5 py-1 ring-1 ring-slate-200">
              <strong>Dates:</strong>{' '}
              {trip.start_date && trip.end_date
                ? `${trip.start_date} to ${trip.end_date}`
                : 'Flexible'}
            </span>
            {legs.length > 0 && (
              <span className="rounded-lg bg-white px-2.5 py-1 ring-1 ring-slate-200">
                <strong>Modes:</strong>{' '}
                {[...new Set(legs.map((l) => getTravelModeMeta(l.transport_mode).shortLabel))].join(', ')}
              </span>
            )}
            <span className="rounded-lg bg-white px-2.5 py-1 ring-1 ring-slate-200">
              <strong>Budget:</strong>{' '}
              {trip.budget_paise != null
                ? formatPaise(trip.budget_paise, trip.currency)
                : `Not set (${trip.currency})`}
            </span>
          </div>
        </div>

        {/* Preferences */}
        <div className="mt-4 space-y-2.5">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Optional Interests & Preferences
          </p>
          <div className="flex flex-wrap gap-2">
            {INTEREST_PRESETS.map((label) => {
              const active = interests.includes(label);
              return (
                <button
                  key={label}
                  type="button"
                  onClick={() => toggleInterest(label)}
                  className={`rounded-full border px-3 py-1.5 text-xs font-medium transition ${
                    active
                      ? 'border-teal-600 bg-teal-50 text-teal-800'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>
          <input
            type="text"
            value={customPreferences}
            onChange={(e) => setCustomPreferences(e.target.value)}
            placeholder="Additional preferences (e.g., vegetarian dining, wheelchair access, avoid late-night travel)..."
            className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-teal-500 focus:ring-2 focus:ring-teal-500/20"
          />
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
          <button
            type="button"
            disabled={generating || !activeProvider?.configured}
            onClick={() => runAiGeneration()}
            className="inline-flex items-center gap-2 rounded-xl bg-teal-600 px-5 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-teal-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {generating ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : currentItinerary ? (
              <RefreshCw className="h-4 w-4" />
            ) : (
              <Wand2 className="h-4 w-4" />
            )}
            {currentItinerary ? 'Regenerate Itinerary' : 'Generate Itinerary'}
          </button>

          {generating && progressLabel && (
            <span className="inline-flex items-center gap-2 text-xs font-medium text-teal-700">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              {progressLabel}
            </span>
          )}
        </div>
      </section>

      {/* Error Banner with Retry */}
      {errorState && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
            <div>
              <p className="font-semibold">{errorState.code}</p>
              <p className="text-xs text-red-700">{errorState.message}</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {errorState.code === 'PROVIDER_NOT_CONFIGURED' ||
            errorState.code === 'INVALID_API_KEY' ? (
              <button
                type="button"
                onClick={() => setShowSettingsModal(true)}
                className="rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-red-800 ring-1 ring-red-200 hover:bg-red-100"
              >
                Configure Key
              </button>
            ) : null}
            {errorState.retryable && (
              <button
                type="button"
                disabled={generating}
                onClick={() =>
                  runAiGeneration({ refinementMessage: errorState.lastRefinement || '' })
                }
                className="inline-flex items-center gap-1 rounded-lg bg-red-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-800 disabled:opacity-50"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Retry
              </button>
            )}
          </div>
        </div>
      )}

      {saveSuccess && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
          <span className="flex items-center gap-2 font-medium">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" />
            {saveSuccess}
          </span>
          {onViewRoute && (
            <button
              type="button"
              onClick={onViewRoute}
              className="rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800"
            >
              View Route & Stops →
            </button>
          )}
        </div>
      )}

      {/* 2. Interactive Map (Confirmed Stops + AI Suggestions) */}
      <LazyTripRouteMap
        stops={stops}
        legs={legs}
        suggestions={suggestions}
        selectedSuggestionKey={selectedSuggestionKey}
        onSelectSuggestion={setSelectedSuggestionKey}
        onGeocodeMissingStops={handleGeocodeMissingStops}
        showRouteSummary={false}
        heightClass="h-80 sm:h-96"
      />

      {/* 3. Generated Day-wise Itinerary & Review Controls */}
      {daysGrouped.length > 0 && (
        <section className="space-y-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Generated Day-Wise Itinerary
                </h3>
                {currentItinerary?.trip_summary && (
                  <p className="mt-1 text-sm text-slate-600">
                    {currentItinerary.trip_summary}
                  </p>
                )}
              </div>
              <span className="rounded-full bg-amber-50 px-3 py-1 text-[11px] font-medium text-amber-800">
                Estimates unverified · Review before saving
              </span>
            </div>

            <div className="mt-5 space-y-5">
              {daysGrouped.map((dayGroup) => (
                <div
                  key={dayGroup.day}
                  className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4"
                >
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h4 className="text-sm font-bold text-slate-900">
                        Day {dayGroup.day}{' '}
                        {dayGroup.date && (
                          <span className="font-normal text-slate-500">· {dayGroup.date}</span>
                        )}
                      </h4>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        updateSuggestionStatus(
                          dayGroup.items
                            .filter((i) => i.status !== 'imported')
                            .map((i) => i.clientKey),
                          'accepted'
                        )
                      }
                      className="rounded-lg border border-emerald-200 bg-white px-3 py-1 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-50"
                    >
                      Accept Entire Day
                    </button>
                  </div>

                  <div className="space-y-2.5">
                    {dayGroup.items.map((item, idx) => {
                      const isSelected = selectedSuggestionKey === item.clientKey;
                      const isEditing = editingKey === item.clientKey;

                      return (
                        <div
                          key={item.clientKey}
                          onClick={() => setSelectedSuggestionKey(item.clientKey)}
                          className={`rounded-xl border bg-white p-3.5 transition ${
                            isSelected
                              ? 'border-indigo-400 ring-2 ring-indigo-500/15'
                              : item.status === 'accepted'
                              ? 'border-emerald-300 bg-emerald-50/20'
                              : item.status === 'rejected'
                              ? 'border-slate-200 opacity-55'
                              : item.status === 'imported'
                              ? 'border-teal-300 bg-teal-50/20'
                              : 'border-slate-200'
                          }`}
                        >
                          {isEditing ? (
                            <div
                              className="space-y-2.5"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                                <input
                                  type="text"
                                  value={editDraft.name}
                                  onChange={(e) =>
                                    setEditDraft((d) => ({ ...d, name: e.target.value }))
                                  }
                                  placeholder="Place name"
                                  className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm font-semibold text-slate-900"
                                />
                                <input
                                  type="text"
                                  value={editDraft.location}
                                  onChange={(e) =>
                                    setEditDraft((d) => ({ ...d, location: e.target.value }))
                                  }
                                  placeholder="Location"
                                  className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm text-slate-700"
                                />
                                <input
                                  type="text"
                                  value={editDraft.suggested_duration}
                                  onChange={(e) =>
                                    setEditDraft((d) => ({
                                      ...d,
                                      suggested_duration: e.target.value,
                                    }))
                                  }
                                  placeholder="Suggested duration (e.g. 2 hours)"
                                  className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs text-slate-700"
                                />
                                <input
                                  type="number"
                                  min={0}
                                  value={editDraft.duration_minutes}
                                  onChange={(e) =>
                                    setEditDraft((d) => ({
                                      ...d,
                                      duration_minutes: e.target.value,
                                    }))
                                  }
                                  placeholder="Duration in mins"
                                  className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs text-slate-700"
                                />
                              </div>
                              <textarea
                                rows={2}
                                value={editDraft.description}
                                onChange={(e) =>
                                  setEditDraft((d) => ({
                                    ...d,
                                    description: e.target.value,
                                  }))
                                }
                                className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs text-slate-700"
                              />
                              <div className="flex justify-end gap-2">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingKey(null);
                                    setEditDraft(null);
                                  }}
                                  className="rounded-lg border border-slate-200 px-3 py-1 text-xs font-medium text-slate-600"
                                >
                                  Cancel
                                </button>
                                <button
                                  type="button"
                                  onClick={() => saveEdit(item)}
                                  className="rounded-lg bg-teal-600 px-3 py-1 text-xs font-semibold text-white"
                                >
                                  Save Edit
                                </button>
                              </div>
                            </div>
                          ) : (
                            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                              <div className="min-w-0 space-y-1">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="text-sm font-bold text-slate-900">
                                    {item.name}
                                  </span>
                                  {item.category && (
                                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700 capitalize">
                                      {item.category}
                                    </span>
                                  )}
                                  <span
                                    className={`rounded-full px-2 py-0.5 text-[11px] font-semibold capitalize ${
                                      item.status === 'accepted'
                                        ? 'bg-emerald-100 text-emerald-800'
                                        : item.status === 'rejected'
                                        ? 'bg-slate-200 text-slate-600'
                                        : item.status === 'imported'
                                        ? 'bg-teal-100 text-teal-800'
                                        : 'bg-amber-100 text-amber-800'
                                    }`}
                                  >
                                    {item.status}
                                  </span>
                                </div>

                                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                                  {item.location && (
                                    <span className="inline-flex items-center gap-1">
                                      <MapPin className="h-3.5 w-3.5 text-slate-400" />
                                      {item.location}
                                      {item.coord_source === 'nominatim' && (
                                        <span className="text-[10px] font-semibold text-emerald-700">
                                          (Mapped)
                                        </span>
                                      )}
                                    </span>
                                  )}
                                  {item.suggested_duration && (
                                    <span className="inline-flex items-center gap-1">
                                      <Clock className="h-3.5 w-3.5 text-slate-400" />
                                      {item.suggested_duration}
                                    </span>
                                  )}
                                  {item.estimated_cost != null && (
                                    <span>
                                      Est. {trip.currency} {item.estimated_cost}
                                    </span>
                                  )}
                                </div>

                                {item.description && (
                                  <p className="text-xs text-slate-600">{item.description}</p>
                                )}
                              </div>

                              <div
                                className="flex shrink-0 flex-wrap items-center gap-1"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <button
                                  type="button"
                                  disabled={idx === 0}
                                  onClick={() => moveSuggestionWithinDay(item, -1)}
                                  title="Move up"
                                  className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30"
                                >
                                  <ArrowUp className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  disabled={idx === dayGroup.items.length - 1}
                                  onClick={() => moveSuggestionWithinDay(item, 1)}
                                  title="Move down"
                                  className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30"
                                >
                                  <ArrowDown className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  disabled={item.status === 'imported'}
                                  onClick={() => startEditing(item)}
                                  title="Edit suggestion"
                                  className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-teal-700 disabled:opacity-30"
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  disabled={item.status === 'imported'}
                                  onClick={() => updateSuggestionStatus(item.clientKey, 'accepted')}
                                  title="Accept suggestion"
                                  className={`rounded-lg p-1.5 transition ${
                                    item.status === 'accepted'
                                      ? 'bg-emerald-100 text-emerald-700'
                                      : 'text-slate-500 hover:bg-emerald-50 hover:text-emerald-700'
                                  } disabled:opacity-30`}
                                >
                                  <ThumbsUp className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  disabled={item.status === 'imported'}
                                  onClick={() => updateSuggestionStatus(item.clientKey, 'rejected')}
                                  title="Reject suggestion"
                                  className={`rounded-lg p-1.5 transition ${
                                    item.status === 'rejected'
                                      ? 'bg-rose-100 text-rose-700'
                                      : 'text-slate-500 hover:bg-rose-50 hover:text-rose-700'
                                  } disabled:opacity-30`}
                                >
                                  <ThumbsDown className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>

            {/* Confirm & Commit Accepted Suggestions to Route */}
            <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-700">
                <span className="font-semibold">
                  {acceptedSuggestions.length} accepted{' '}
                  {acceptedSuggestions.length === 1 ? 'suggestion' : 'suggestions'} ready
                </span>
                <select
                  value={insertPlacement}
                  onChange={(e) => setInsertPlacement(e.target.value)}
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700"
                >
                  <option value="before_destination">Insert before Destination</option>
                  <option value="at_end">Append at End of Route</option>
                </select>
              </div>

              {!confirmImport ? (
                <button
                  type="button"
                  disabled={acceptedSuggestions.length === 0 || savingToRoute}
                  onClick={() => setConfirmImport(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-teal-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-teal-700 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Check className="h-4 w-4" />
                  Add Accepted to Route ({acceptedSuggestions.length})
                </button>
              ) : (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-medium text-slate-700">
                    Confirm adding to Supabase route?
                  </span>
                  <button
                    type="button"
                    disabled={savingToRoute}
                    onClick={() => setConfirmImport(false)}
                    className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={savingToRoute}
                    onClick={handleConfirmAddToRoute}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
                  >
                    {savingToRoute && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                    Confirm & Save
                  </button>
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      {/* 4. Conversational Itinerary Refinement */}
      {currentItinerary && (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs sm:p-6">
          <div className="mb-4">
            <h3 className="flex items-center gap-2 text-base font-bold text-slate-900">
              <MessageSquare className="h-4 w-4 text-teal-600" />
              Refine Itinerary with {activeProvider?.name}
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              Ask for targeted adjustments—only the requested days or activities will be updated.
            </p>
          </div>

          {conversations.length > 0 && (
            <div className="mb-4 max-h-56 space-y-2 overflow-y-auto rounded-xl border border-slate-100 bg-slate-50 p-3">
              {conversations.map((msg) => (
                <div
                  key={msg.id}
                  className={`rounded-xl px-3 py-2 text-xs ${
                    msg.role === 'user'
                      ? 'ml-6 bg-teal-600 text-white'
                      : 'mr-6 border border-slate-200 bg-white text-slate-700'
                  }`}
                >
                  <span className="block text-[10px] font-bold uppercase opacity-75">
                    {msg.role === 'user' ? 'You' : msg.provider_id || 'AI Assistant'}
                  </span>
                  <span className="mt-0.5 block">{msg.message}</span>
                </div>
              ))}
            </div>
          )}

          <div className="mb-3 flex flex-wrap gap-1.5">
            {QUICK_REFINEMENTS.map((prompt) => (
              <button
                key={prompt}
                type="button"
                disabled={generating}
                onClick={() => runAiGeneration({ refinementMessage: prompt })}
                className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-medium text-slate-700 transition hover:border-teal-300 hover:bg-teal-50 disabled:opacity-50"
              >
                {prompt}
              </button>
            ))}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!refinementInput.trim()) return;
              runAiGeneration({ refinementMessage: refinementInput.trim() });
            }}
            className="flex flex-col gap-2 sm:flex-row"
          >
            <input
              type="text"
              value={refinementInput}
              onChange={(e) => setRefinementInput(e.target.value)}
              placeholder='e.g., "Make Day 2 less hectic" or "Add a waterfall stop between Jaipur and Udaipur"'
              className="flex-1 rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-teal-500 focus:ring-2 focus:ring-teal-500/20"
            />
            <button
              type="submit"
              disabled={generating || !refinementInput.trim()}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-teal-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-teal-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {generating ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Send className="h-4 w-4" />
              )}
              Refine
            </button>
          </form>
        </section>
      )}

      {showSettingsModal && (
        <ProviderSettingsModal
          providers={providers}
          initialProviderId={selectedProviderId}
          onClose={() => setShowSettingsModal(false)}
          onUpdated={(nextProviders) => {
            setProviders(nextProviders);
            const updatedCurrent = nextProviders.find((p) => p.id === selectedProviderId);
            if (updatedCurrent) {
              setSelectedModel(updatedCurrent.preferredModel || updatedCurrent.defaultModel);
            }
          }}
        />
      )}
    </div>
  );
}
