'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Building2,
  Check,
  CheckCircle2,
  Clock,
  KeyRound,
  Loader2,
  MapPin,
  MessageSquare,
  Pencil,
  Plus,
  RefreshCw,
  Send,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
  Wand2,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { insertStopAndPersist } from '@/lib/supabase/trips';
import { createSubLocationsBatch } from '@/lib/supabase/subLocations';
import { computeDayDateForTrip, sortSubLocations } from '@/lib/route/subLocations';
import { matchSuggestionToMainLocations } from '@/lib/ai/locationMatcher';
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

function hydrateSuggestionRows(rows = [], itinerary = null, stops = [], trip = null) {
  const validStopIds = new Set((stops || []).map((s) => s.id));
  const enrichMatch = (row) => {
    if (row.matched_stop_id && validStopIds.has(row.matched_stop_id)) {
      const stop = stops.find((s) => s.id === row.matched_stop_id);
      return {
        ...row,
        parent_city_label: stop?.title || row.parent_city_label || null,
      };
    }
    const res = matchSuggestionToMainLocations(row, stops, trip);
    return {
      ...row,
      matched_stop_id: res.matchedStopId,
      parent_city_label: res.parentCityLabel,
    };
  };

  if (rows && rows.length > 0) {
    return rows.map((row, idx) =>
      enrichMatch({
        ...row,
        clientKey: row.id || `db-${row.day_number}-${idx}`,
      })
    );
  }
  if (!itinerary?.days) return [];
  const flat = [];
  for (const day of itinerary.days) {
    (day.activities || []).forEach((act, idx) => {
      flat.push(
        enrichMatch({
          id: null,
          clientKey: `mem-${day.day}-${idx}-${act.name}`,
          day_number: day.day,
          day_date: day.date || '',
          sort_order: idx,
          name: act.name,
          parent_city: act.parent_city || null,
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
        })
      );
    });
  }
  return flat;
}

export default function AiTravelAssistant({
  trip,
  stops = [],
  subLocations = [],
  legs = [],
  members = [],
  userId,
  initialAiData = null,
  onRouteUpdated,
  onSubLocationsUpdated,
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
      initialAiData?.generation?.itinerary_json || null,
      stops,
      trip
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
  const [confirmImport, setConfirmImport] = useState(false);
  const [savingToRoute, setSavingToRoute] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState('');
  // Per-unmatched-suggestion resolution drafts: { [clientKey]: { mode: 'existing'|'new', targetStopId, newCityName, insertPlacement } }
  const [resolutionDrafts, setResolutionDrafts] = useState({});
  const [resolvingKey, setResolvingKey] = useState(null);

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

  const stopById = useMemo(
    () => new Map(stops.map((s) => [s.id, s])),
    [stops]
  );

  const acceptedSuggestions = useMemo(
    () => suggestions.filter((s) => s.status === 'accepted'),
    [suggestions]
  );

  const acceptedMatchedSuggestions = useMemo(
    () => acceptedSuggestions.filter((s) => s.matched_stop_id && stopById.has(s.matched_stop_id)),
    [acceptedSuggestions, stopById]
  );

  const acceptedUnmatchedSuggestions = useMemo(
    () => acceptedSuggestions.filter((s) => !s.matched_stop_id || !stopById.has(s.matched_stop_id)),
    [acceptedSuggestions, stopById]
  );

  const unmatchedActiveSuggestions = useMemo(
    () =>
      suggestions.filter(
        (s) =>
          s.status !== 'rejected' &&
          s.status !== 'imported' &&
          (!s.matched_stop_id || !stopById.has(s.matched_stop_id))
      ),
    [suggestions, stopById]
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
      const nextStopsForMatch =
        Array.isArray(data.stops) && data.stops.length > 0 ? data.stops : stops;
      setSuggestions(
        hydrateSuggestionRows(
          data.suggestions || [],
          data.itinerary || null,
          nextStopsForMatch,
          trip
        )
      );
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

  async function handleAssignExistingParent(item, targetStopId, autoAccept = false) {
    const targetStop = stops.find((s) => s.id === targetStopId);
    if (!targetStop) return;

    const nextStatus = autoAccept && item.status !== 'imported' ? 'accepted' : item.status;
    setSuggestions((prev) =>
      prev.map((s) =>
        s.clientKey === item.clientKey
          ? {
              ...s,
              matched_stop_id: targetStop.id,
              parent_city_label: targetStop.title,
              status: nextStatus,
            }
          : s
      )
    );
    setConfirmImport(false);

    if (item.id) {
      await fetch('/api/ai/suggestions', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          suggestionId: item.id,
          matched_stop_id: targetStop.id,
          parent_city_label: targetStop.title,
          ...(autoAccept && item.status !== 'imported' ? { status: 'accepted' } : {}),
        }),
      }).catch(() => {});
    }
  }

  async function handleCreateMainStopForSuggestion(item, cityNameInput, placement = 'before_destination') {
    const cleanCity = (cityNameInput || item.parent_city_label || '').trim();
    if (!cleanCity) return;
    setResolvingKey(item.clientKey);
    setErrorState(null);

    try {
      const supabase = createClient();
      const insertIndex =
        placement === 'before_destination' && stops.length >= 2
          ? stops.length - 1
          : stops.length;

      const result = await insertStopAndPersist(supabase, {
        tripId: trip.id,
        userId,
        currentStops: stops,
        currentLegs: legs,
        stopInput: {
          title: cleanCity,
          location_name: cleanCity,
          arrival_at: null,
          departure_at: null,
          duration_minutes: null,
          notes: null,
        },
        insertIndex,
        incomingMode: 'car',
        outgoingMode: 'car',
      });

      const createdStop =
        result.stops.find(
          (s) =>
            !stops.some((existing) => existing.id === s.id) &&
            s.title.toLowerCase() === cleanCity.toLowerCase()
        ) || result.stops[insertIndex];

      onRouteUpdated?.(result.stops, result.legs);

      if (createdStop) {
        setSuggestions((prev) =>
          prev.map((s) => {
            if (s.clientKey === item.clientKey) {
              return {
                ...s,
                matched_stop_id: createdStop.id,
                parent_city_label: createdStop.title,
                status: s.status === 'imported' ? 'imported' : 'accepted',
              };
            }
            // Also auto-match any other pending unmatched suggestions for the same city
            if (
              !s.matched_stop_id &&
              s.parent_city_label &&
              s.parent_city_label.toLowerCase() === cleanCity.toLowerCase()
            ) {
              return {
                ...s,
                matched_stop_id: createdStop.id,
                parent_city_label: createdStop.title,
              };
            }
            return s;
          })
        );

        if (item.id) {
          await fetch('/api/ai/suggestions', {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              suggestionId: item.id,
              matched_stop_id: createdStop.id,
              parent_city_label: createdStop.title,
              status: 'accepted',
            }),
          }).catch(() => {});
        }
      }
    } catch (err) {
      setErrorState({
        code: 'CREATE_CITY_ERROR',
        message: err?.message || 'Could not create new main location.',
        retryable: true,
      });
    } finally {
      setResolvingKey(null);
    }
  }

  async function handleConfirmAddToRoute() {
    if (acceptedMatchedSuggestions.length === 0) return;
    if (acceptedUnmatchedSuggestions.length > 0) {
      setErrorState({
        code: 'UNMATCHED_SUGGESTIONS',
        message:
          'Some accepted suggestions belong to cities not on your main route. Assign them to a main location, create a new main location, or reject them first.',
        retryable: false,
      });
      return;
    }

    setSavingToRoute(true);
    setErrorState(null);
    setSaveSuccess('');

    try {
      const supabase = createClient();

      // Compute next sort_order per (parent_stop_id, day_number) so existing sub-locations stay intact
      const nextSortCounters = new Map();
      for (const existing of subLocations) {
        const key = `${existing.parent_stop_id}:${existing.day_number || 1}`;
        const currentMax = nextSortCounters.get(key) ?? -1;
        nextSortCounters.set(key, Math.max(currentMax, existing.sort_order ?? 0));
      }

      const batchPayload = acceptedMatchedSuggestions.map((item) => {
        const dayNum = Math.max(1, Math.round(Number(item.day_number) || 1));
        const key = `${item.matched_stop_id}:${dayNum}`;
        const nextOrder = (nextSortCounters.get(key) ?? -1) + 1;
        nextSortCounters.set(key, nextOrder);

        const validIsoDate =
          typeof item.day_date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(item.day_date.trim())
            ? item.day_date.trim()
            : computeDayDateForTrip(trip.start_date, dayNum);

        return {
          tripId: trip.id,
          parentStopId: item.matched_stop_id,
          userId,
          name: item.name,
          address: item.location || null,
          latitude: item.latitude ?? null,
          longitude: item.longitude ?? null,
          description: item.description || null,
          category: item.category || 'sightseeing',
          dayNumber: dayNum,
          plannedDate: validIsoDate,
          plannedTime: null,
          suggestedDuration: item.suggested_duration || null,
          durationMinutes: item.duration_minutes ?? null,
          sortOrder: nextOrder,
          estimatedCost: item.estimated_cost ?? null,
          sourceAiSuggestionId: item.id || null,
        };
      });

      const createdSubLocations = await createSubLocationsBatch(supabase, batchPayload);

      // Mark suggestions imported and link created sub_location IDs where available
      await Promise.all(
        acceptedMatchedSuggestions.map(async (item, idx) => {
          if (!item.id) return;
          const created = createdSubLocations[idx];
          await fetch('/api/ai/suggestions', {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              suggestionId: item.id,
              status: 'imported',
              matched_stop_id: item.matched_stop_id,
              parent_city_label: item.parent_city_label,
              imported_sub_location_id: created?.id || null,
            }),
          }).catch(() => {});
        })
      );

      const acceptedKeys = new Set(acceptedMatchedSuggestions.map((a) => a.clientKey));
      setSuggestions((prev) =>
        prev.map((s) => (acceptedKeys.has(s.clientKey) ? { ...s, status: 'imported' } : s))
      );

      const mergedSubLocations = sortSubLocations([...subLocations, ...createdSubLocations]);
      onSubLocationsUpdated?.(mergedSubLocations);
      setConfirmImport(false);
      setSaveSuccess(
        `Added ${createdSubLocations.length} ${
          createdSubLocations.length === 1 ? 'place' : 'places'
        } under their matched main locations without altering your primary intercity route.`
      );
    } catch (err) {
      setErrorState({
        code: 'SAVE_ERROR',
        message: err?.message || 'Failed to save accepted suggestions to sub-locations.',
        retryable: true,
      });
    } finally {
      setSavingToRoute(false);
    }
  }

  return (
    <div className="space-y-6">
      {migrationWarning && (
        <div className="flex items-start gap-2.5 rounded-xl border border-[#EAB798] bg-[#FDF4EE] px-4 py-3 text-xs text-[#7D411F]">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#B85D30]" />
          <span>{migrationWarning}</span>
        </div>
      )}

      {/* 1. Provider, Model & Trip Context Configuration */}
      <section className="rounded-2xl border border-[#E4DED0] bg-white p-5 shadow-2xs sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 font-editorial text-2xl text-[#252B28]">
              <Sparkles className="h-5 w-5 text-[#173D32]" />
              AI Travel Concierge
            </h2>
            <p className="mt-1 text-xs text-[#616A65]">
              Select an official AI provider, customize preferences, and generate a day-wise itinerary directly inside TripSplit.
            </p>
          </div>

          <button
            type="button"
            onClick={() => setShowSettingsModal(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#DFD8C8] bg-[#F7F4EC] px-3 py-2 text-xs font-semibold text-[#252B28] transition hover:bg-[#EFECE3]"
          >
            <KeyRound className="h-3.5 w-3.5 text-[#173D32]" />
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
                    ? 'border-[#173D32] bg-[#EDF5EC]/60 ring-2 ring-[#173D32]/15'
                    : 'border-[#E4DED0] bg-[#FCFBF7] hover:border-[#C9C1B0] hover:bg-[#F7F4EC]'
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
                          ? 'bg-[#EFECE3] text-[#616A65]'
                          : provider.configured
                          ? 'bg-[#D5E4D4] text-[#173D32]'
                          : 'bg-[#EFECE3] text-[#616A65]'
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
                  <p className="mt-2.5 text-sm font-bold text-[#252B28]">{provider.name}</p>
                  <p className="mt-0.5 text-[11px] text-[#616A65]">{provider.tagline}</p>
                </div>
              </button>
            );
          })}
        </div>

        {activeProvider?.note && (
          <p className="mt-2.5 text-[11px] text-[#616A65]">{activeProvider.note}</p>
        )}

        {/* Model Selector & Unconfigured Notice */}
        <div className="mt-4 grid grid-cols-1 gap-4 rounded-xl border border-[#ECE6D8] bg-[#FCFBF7] p-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-[#616A65]">
              Model ({activeProvider?.name})
            </label>
            <select
              value={selectedModel}
              onChange={(e) => setSelectedModel(e.target.value)}
              className="w-full rounded-xl border border-[#DFD8C8] bg-white px-3 py-2 text-sm text-[#252B28] outline-none focus:border-[#173D32]"
            >
              {(activeProvider?.models || []).map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col justify-center">
            <p className="text-xs font-semibold uppercase tracking-wide text-[#616A65]">
              Connection Status
            </p>
            {activeProvider?.configured ? (
              <p className="mt-1 flex items-center gap-1.5 text-sm font-medium text-[#173D32]">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                Connected ({activeProvider.source === 'server' ? 'Server env' : 'Personal key'}{' '}
                {activeProvider.keyHint})
              </p>
            ) : (
              <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[#8F431F]">
                <span>
                  Unavailable — missing <code>{activeProvider?.envVars?.join(', ')}</code>.
                </span>
                <button
                  type="button"
                  onClick={() => setShowSettingsModal(true)}
                  className="font-semibold text-[#173D32] underline hover:text-[#102B23]"
                >
                  Add personal key
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Automatic Trip Context */}
        <div className="mt-4 rounded-xl border border-[#ECE6D8] bg-[#F7F4EC]/70 p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-[#616A65]">
            Trip Context
          </p>
          <div className="mt-2 flex flex-wrap gap-2 text-xs text-[#252B28]">
            <span className="rounded-lg bg-white px-2.5 py-1 ring-1 ring-[#E4DED0]">
              <strong>Trip:</strong> {trip.title}
            </span>
            <span className="rounded-lg bg-white px-2.5 py-1 ring-1 ring-[#E4DED0]">
              <strong>Route:</strong> {trip.origin || stops[0]?.title || 'Origin'} →{' '}
              {trip.destination || stops[stops.length - 1]?.title || 'Destination'}
            </span>
            <span className="rounded-lg bg-white px-2.5 py-1 ring-1 ring-[#E4DED0] tabular-nums">
              <strong>Stops:</strong> {stops.length}
            </span>
            <span className="rounded-lg bg-white px-2.5 py-1 ring-1 ring-[#E4DED0] tabular-nums">
              <strong>Travellers:</strong> {activeTravellerCount}
            </span>
            <span className="rounded-lg bg-white px-2.5 py-1 ring-1 ring-[#E4DED0]">
              <strong>Dates:</strong>{' '}
              {trip.start_date && trip.end_date
                ? `${trip.start_date} to ${trip.end_date}`
                : 'Flexible'}
            </span>
            {legs.length > 0 && (
              <span className="rounded-lg bg-white px-2.5 py-1 ring-1 ring-[#E4DED0]">
                <strong>Modes:</strong>{' '}
                {[...new Set(legs.map((l) => getTravelModeMeta(l.transport_mode).shortLabel))].join(', ')}
              </span>
            )}
            <span className="rounded-lg bg-white px-2.5 py-1 ring-1 ring-[#E4DED0] tabular-nums">
              <strong>Budget:</strong>{' '}
              {trip.budget_paise != null
                ? formatPaise(trip.budget_paise, trip.currency)
                : `Not set (${trip.currency})`}
            </span>
          </div>
        </div>

        {/* Preferences */}
        <div className="mt-4 space-y-2.5">
          <p className="text-xs font-semibold uppercase tracking-wide text-[#616A65]">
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
                      ? 'border-[#173D32] bg-[#D5E4D4] text-[#173D32]'
                      : 'border-[#DFD8C8] bg-[#FCFBF7] text-[#616A65] hover:bg-[#F7F4EC] hover:text-[#252B28]'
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
            className="w-full rounded-xl border border-[#DFD8C8] bg-[#FCFBF7] px-3.5 py-2.5 text-sm text-[#252B28] outline-none focus:border-[#173D32] focus:ring-2 focus:ring-[#173D32]/15"
          />
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-[#ECE6D8] pt-4">
          <button
            type="button"
            disabled={generating || !activeProvider?.configured}
            onClick={() => runAiGeneration()}
            className="inline-flex items-center gap-2 rounded-xl bg-[#173D32] px-5 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-[#102B23] disabled:cursor-not-allowed disabled:opacity-50"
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
            <span className="inline-flex items-center gap-2 text-xs font-medium text-[#173D32]">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              {progressLabel}
            </span>
          )}
        </div>
      </section>

      {/* Error Banner with Retry */}
      {errorState && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E8B7A6] bg-[#FDF1EA] px-4 py-3 text-sm text-[#8F431F]">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#B85D30]" />
            <div>
              <p className="font-semibold">{errorState.code}</p>
              <p className="text-xs text-[#8F431F]">{errorState.message}</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {errorState.code === 'PROVIDER_NOT_CONFIGURED' ||
            errorState.code === 'INVALID_API_KEY' ? (
              <button
                type="button"
                onClick={() => setShowSettingsModal(true)}
                className="rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-[#8F431F] ring-1 ring-[#E8B7A6] hover:bg-[#FAF0EA]"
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
                className="inline-flex items-center gap-1 rounded-lg bg-[#8F431F] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#733417] disabled:opacity-50"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Retry
              </button>
            )}
          </div>
        </div>
      )}

      {saveSuccess && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#BDD3BC] bg-[#EDF5EC] px-4 py-3 text-sm text-[#173D32]">
          <span className="flex items-center gap-2 font-medium">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-[#173D32]" />
            {saveSuccess}
          </span>
          {onViewRoute && (
            <button
              type="button"
              onClick={onViewRoute}
              className="rounded-lg bg-[#173D32] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#102B23]"
            >
              View Route &amp; Stops →
            </button>
          )}
        </div>
      )}

      {/* 2. Interactive Map (Main Locations + Nested Sub-Locations + AI Suggestions) */}
      <LazyTripRouteMap
        stops={stops}
        subLocations={subLocations}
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
          <div className="rounded-2xl border border-[#E4DED0] bg-white p-5 shadow-2xs sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 className="font-editorial text-xl text-[#252B28]">
                  Generated Day-Wise Itinerary
                </h3>
                {currentItinerary?.trip_summary && (
                  <p className="mt-1 text-sm text-[#616A65]">
                    {currentItinerary.trip_summary}
                  </p>
                )}
              </div>
              <span className="rounded-full bg-[#FDF4EE] px-3 py-1 text-[11px] font-medium text-[#8F431F] ring-1 ring-[#EAB798]">
                Estimates unverified · Review before saving
              </span>
            </div>

            <div className="mt-5 space-y-5">
              {daysGrouped.map((dayGroup) => (
                <div
                  key={dayGroup.day}
                  className="rounded-2xl border border-[#ECE6D8] bg-[#FCFBF7] p-4"
                >
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h4 className="text-sm font-bold text-[#252B28]">
                        Day {dayGroup.day}{' '}
                        {dayGroup.date && (
                          <span className="font-normal text-[#616A65]">· {dayGroup.date}</span>
                        )}
                      </h4>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        updateSuggestionStatus(
                          dayGroup.items
                            .filter((i) => i.status !== 'imported' && i.matched_stop_id && stopById.has(i.matched_stop_id))
                            .map((i) => i.clientKey),
                          'accepted'
                        )
                      }
                      className="rounded-lg border border-[#BDD3BC] bg-white px-3 py-1 text-xs font-semibold text-[#173D32] transition hover:bg-[#EDF5EC]"
                    >
                      Accept Matched in Day
                    </button>
                  </div>

                  <div className="space-y-2.5">
                    {dayGroup.items.map((item, idx) => {
                      const isSelected = selectedSuggestionKey === item.clientKey;
                      const isEditing = editingKey === item.clientKey;
                      const matchedStop = item.matched_stop_id ? stopById.get(item.matched_stop_id) : null;
                      const isUnmatched = !matchedStop;
                      const draft = resolutionDrafts[item.clientKey] || {
                        mode: stops.length > 0 ? 'existing' : 'new',
                        targetStopId: stops[0]?.id || '',
                        newCityName: item.parent_city_label || '',
                        placement: 'before_destination',
                      };

                      return (
                        <div
                          key={item.clientKey}
                          onClick={() => setSelectedSuggestionKey(item.clientKey)}
                          className={`rounded-xl border bg-white p-3.5 transition ${
                            isSelected
                              ? 'border-[#173D32] ring-2 ring-[#173D32]/15'
                              : isUnmatched && item.status !== 'rejected' && item.status !== 'imported'
                              ? 'border-[#EAB798] bg-[#FDF4EE]/60'
                              : item.status === 'accepted'
                              ? 'border-[#BDD3BC] bg-[#EDF5EC]/50'
                              : item.status === 'rejected'
                              ? 'border-[#E4DED0] opacity-55'
                              : item.status === 'imported'
                              ? 'border-[#173D32]/40 bg-[#EDF5EC]/70'
                              : 'border-[#E4DED0]'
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
                                  className="rounded-lg border border-[#DFD8C8] bg-[#FCFBF7] px-2.5 py-1.5 text-sm font-semibold text-[#252B28] outline-none focus:border-[#173D32]"
                                />
                                <input
                                  type="text"
                                  value={editDraft.location}
                                  onChange={(e) =>
                                    setEditDraft((d) => ({ ...d, location: e.target.value }))
                                  }
                                  placeholder="Location"
                                  className="rounded-lg border border-[#DFD8C8] bg-[#FCFBF7] px-2.5 py-1.5 text-sm text-[#252B28] outline-none focus:border-[#173D32]"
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
                                  className="rounded-lg border border-[#DFD8C8] bg-[#FCFBF7] px-2.5 py-1.5 text-xs text-[#252B28] outline-none focus:border-[#173D32]"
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
                                  className="rounded-lg border border-[#DFD8C8] bg-[#FCFBF7] px-2.5 py-1.5 text-xs text-[#252B28] outline-none focus:border-[#173D32]"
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
                                className="w-full rounded-lg border border-[#DFD8C8] bg-[#FCFBF7] px-2.5 py-1.5 text-xs text-[#252B28] outline-none focus:border-[#173D32]"
                              />
                              <div className="flex justify-end gap-2">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingKey(null);
                                    setEditDraft(null);
                                  }}
                                  className="rounded-lg border border-[#DFD8C8] px-3 py-1 text-xs font-medium text-[#616A65] hover:bg-[#F7F4EC]"
                                >
                                  Cancel
                                </button>
                                <button
                                  type="button"
                                  onClick={() => saveEdit(item)}
                                  className="rounded-lg bg-[#173D32] px-3 py-1 text-xs font-semibold text-white hover:bg-[#102B23]"
                                >
                                  Save Edit
                                </button>
                              </div>
                            </div>
                          ) : (
                            <div className="space-y-2.5">
                              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                                <div className="min-w-0 space-y-1">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <span className="text-sm font-bold text-[#252B28]">
                                      {item.name}
                                    </span>
                                    {matchedStop ? (
                                      <span className="inline-flex items-center gap-1 rounded-full border border-[#BDD3BC] bg-[#EDF5EC] px-2 py-0.5 text-[11px] font-semibold text-[#173D32]">
                                        <Building2 className="h-3 w-3" />
                                        {matchedStop.title}
                                      </span>
                                    ) : (
                                      <span className="inline-flex items-center gap-1 rounded-full border border-[#EAB798] bg-[#FDF4EE] px-2 py-0.5 text-[11px] font-semibold text-[#8F431F]">
                                        <AlertTriangle className="h-3 w-3" />
                                        Unmatched City{item.parent_city_label ? `: ${item.parent_city_label}` : ''}
                                      </span>
                                    )}
                                    {item.category && (
                                      <span className="rounded-full bg-[#F7F4EC] px-2 py-0.5 text-[11px] font-medium text-[#616A65] capitalize">
                                        {item.category}
                                      </span>
                                    )}
                                    <span
                                      className={`rounded-full px-2 py-0.5 text-[11px] font-semibold capitalize ${
                                        item.status === 'accepted'
                                          ? 'bg-[#D5E4D4] text-[#173D32]'
                                          : item.status === 'rejected'
                                          ? 'bg-[#EFECE3] text-[#616A65]'
                                          : item.status === 'imported'
                                          ? 'bg-[#173D32] text-white'
                                          : 'bg-[#FDF4EE] text-[#8F431F]'
                                      }`}
                                    >
                                      {item.status}
                                    </span>
                                  </div>

                                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#616A65]">
                                    {item.location && (
                                      <span className="inline-flex items-center gap-1">
                                        <MapPin className="h-3.5 w-3.5 text-[#7D8580]" />
                                        {item.location}
                                        {item.coord_source === 'nominatim' && (
                                          <span className="text-[10px] font-semibold text-[#173D32]">
                                            (Mapped)
                                          </span>
                                        )}
                                      </span>
                                    )}
                                    {item.suggested_duration && (
                                      <span className="inline-flex items-center gap-1">
                                        <Clock className="h-3.5 w-3.5 text-[#7D8580]" />
                                        {item.suggested_duration}
                                      </span>
                                    )}
                                    {item.estimated_cost != null && (
                                      <span className="tabular-nums">
                                        Est. {trip.currency} {item.estimated_cost}
                                      </span>
                                    )}
                                  </div>

                                  {item.description && (
                                    <p className="text-xs text-[#616A65]">{item.description}</p>
                                  )}
                                </div>

                                <div
                                  className="flex shrink-0 flex-wrap items-center gap-1"
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  {item.status !== 'imported' && stops.length > 0 && matchedStop && (
                                    <select
                                      aria-label={`Assign parent main location for ${item.name}`}
                                      value={matchedStop.id}
                                      onChange={(e) => handleAssignExistingParent(item, e.target.value)}
                                      className="mr-1 rounded-lg border border-[#DFD8C8] bg-[#FCFBF7] px-2 py-1 text-[11px] font-medium text-[#252B28]"
                                    >
                                      {stops.map((s) => (
                                        <option key={s.id} value={s.id}>
                                          Under: {s.title}
                                        </option>
                                      ))}
                                    </select>
                                  )}
                                  <button
                                    type="button"
                                    disabled={idx === 0}
                                    onClick={() => moveSuggestionWithinDay(item, -1)}
                                    title="Move up"
                                    className="rounded-lg p-1.5 text-[#616A65] hover:bg-[#F7F4EC] hover:text-[#252B28] disabled:opacity-30"
                                  >
                                    <ArrowUp className="h-3.5 w-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    disabled={idx === dayGroup.items.length - 1}
                                    onClick={() => moveSuggestionWithinDay(item, 1)}
                                    title="Move down"
                                    className="rounded-lg p-1.5 text-[#616A65] hover:bg-[#F7F4EC] hover:text-[#252B28] disabled:opacity-30"
                                  >
                                    <ArrowDown className="h-3.5 w-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    disabled={item.status === 'imported'}
                                    onClick={() => startEditing(item)}
                                    title="Edit suggestion"
                                    className="rounded-lg p-1.5 text-[#616A65] hover:bg-[#F7F4EC] hover:text-[#173D32] disabled:opacity-30"
                                  >
                                    <Pencil className="h-3.5 w-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    disabled={item.status === 'imported' || isUnmatched}
                                    onClick={() => updateSuggestionStatus(item.clientKey, 'accepted')}
                                    title={isUnmatched ? 'Assign to a main city first' : 'Accept suggestion'}
                                    className={`rounded-lg p-1.5 transition ${
                                      item.status === 'accepted'
                                        ? 'bg-[#D5E4D4] text-[#173D32]'
                                        : 'text-[#616A65] hover:bg-[#EDF5EC] hover:text-[#173D32]'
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
                                        ? 'bg-[#FDF1EA] text-[#8F431F]'
                                        : 'text-[#616A65] hover:bg-[#FDF1EA] hover:text-[#8F431F]'
                                    } disabled:opacity-30`}
                                  >
                                    <ThumbsDown className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              </div>

                              {/* Unmatched City Resolution Panel — requires explicit user confirmation */}
                              {isUnmatched && item.status !== 'rejected' && item.status !== 'imported' && (
                                <div
                                  onClick={(e) => e.stopPropagation()}
                                  className="rounded-xl border border-[#EAB798] bg-[#FDF4EE] p-3 text-xs"
                                >
                                  <p className="font-semibold text-[#7D411F]">
                                    City &ldquo;{item.parent_city_label || item.location || 'Unknown'}&rdquo; is not in your main route. Choose how to handle it:
                                  </p>
                                  <div className="mt-2 flex flex-wrap items-center gap-2">
                                    {stops.length > 0 && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setResolutionDrafts((prev) => ({
                                            ...prev,
                                            [item.clientKey]: { ...draft, mode: 'existing' },
                                          }))
                                        }
                                        className={`rounded-lg px-2.5 py-1 font-medium transition ${
                                          draft.mode === 'existing'
                                            ? 'bg-[#8F431F] text-white'
                                            : 'bg-white text-[#7D411F] ring-1 ring-[#EAB798]'
                                        }`}
                                      >
                                        1. Add under existing city
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setResolutionDrafts((prev) => ({
                                          ...prev,
                                          [item.clientKey]: { ...draft, mode: 'new' },
                                        }))
                                      }
                                      className={`rounded-lg px-2.5 py-1 font-medium transition ${
                                        draft.mode === 'new'
                                          ? 'bg-[#8F431F] text-white'
                                          : 'bg-white text-[#7D411F] ring-1 ring-[#EAB798]'
                                      }`}
                                    >
                                      2. Create new main location
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => updateSuggestionStatus(item.clientKey, 'rejected')}
                                      className="rounded-lg bg-white px-2.5 py-1 font-medium text-[#8F431F] ring-1 ring-[#E8B7A6] hover:bg-[#FAF0EA]"
                                    >
                                      3. Reject
                                    </button>
                                  </div>

                                  {draft.mode === 'existing' && stops.length > 0 ? (
                                    <div className="mt-2.5 flex flex-wrap items-center gap-2">
                                      <select
                                        value={draft.targetStopId || stops[0]?.id || ''}
                                        onChange={(e) =>
                                          setResolutionDrafts((prev) => ({
                                            ...prev,
                                            [item.clientKey]: { ...draft, targetStopId: e.target.value },
                                          }))
                                        }
                                        className="rounded-lg border border-[#EAB798] bg-white px-2.5 py-1.5 text-xs font-medium text-[#252B28]"
                                      >
                                        {stops.map((s) => (
                                          <option key={s.id} value={s.id}>
                                            {s.title}
                                          </option>
                                        ))}
                                      </select>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          handleAssignExistingParent(
                                            item,
                                            draft.targetStopId || stops[0]?.id,
                                            true
                                          )
                                        }
                                        className="inline-flex items-center gap-1 rounded-lg bg-[#173D32] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#102B23]"
                                      >
                                        <Check className="h-3.5 w-3.5" />
                                        Confirm &amp; Assign
                                      </button>
                                    </div>
                                  ) : (
                                    <div className="mt-2.5 flex flex-wrap items-center gap-2">
                                      <input
                                        type="text"
                                        value={draft.newCityName}
                                        onChange={(e) =>
                                          setResolutionDrafts((prev) => ({
                                            ...prev,
                                            [item.clientKey]: { ...draft, newCityName: e.target.value },
                                          }))
                                        }
                                        placeholder="New main city name"
                                        className="rounded-lg border border-[#EAB798] bg-white px-2.5 py-1.5 text-xs text-[#252B28]"
                                      />
                                      <select
                                        value={draft.placement}
                                        onChange={(e) =>
                                          setResolutionDrafts((prev) => ({
                                            ...prev,
                                            [item.clientKey]: { ...draft, placement: e.target.value },
                                          }))
                                        }
                                        className="rounded-lg border border-[#EAB798] bg-white px-2.5 py-1.5 text-xs text-[#252B28]"
                                      >
                                        <option value="before_destination">Insert before Destination</option>
                                        <option value="at_end">Append at End of Route</option>
                                      </select>
                                      <button
                                        type="button"
                                        disabled={resolvingKey === item.clientKey || !draft.newCityName?.trim()}
                                        onClick={() =>
                                          handleCreateMainStopForSuggestion(
                                            item,
                                            draft.newCityName,
                                            draft.placement
                                          )
                                        }
                                        className="inline-flex items-center gap-1 rounded-lg bg-[#173D32] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#102B23] disabled:opacity-50"
                                      >
                                        {resolvingKey === item.clientKey ? (
                                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                        ) : (
                                          <Plus className="h-3.5 w-3.5" />
                                        )}
                                        Confirm &amp; Create Main City
                                      </button>
                                    </div>
                                  )}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>

            {unmatchedActiveSuggestions.length > 0 && (
              <div className="mt-4 flex items-start gap-2 rounded-xl border border-[#EAB798] bg-[#FDF4EE] px-3.5 py-2.5 text-xs text-[#7D411F]">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#B85D30]" />
                <span>
                  {unmatchedActiveSuggestions.length}{' '}
                  {unmatchedActiveSuggestions.length === 1 ? 'suggestion is' : 'suggestions are'} for a city outside your current main route and{' '}
                  {unmatchedActiveSuggestions.length === 1 ? 'needs' : 'need'} your confirmation above before importing.
                </span>
              </div>
            )}

            {/* Confirm & Commit Accepted Suggestions Under Matched Main Locations */}
            <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#ECE6D8] bg-[#F7F4EC] p-4">
              <div className="space-y-0.5 text-xs text-[#252B28]">
                <p className="font-semibold">
                  {acceptedMatchedSuggestions.length} accepted{' '}
                  {acceptedMatchedSuggestions.length === 1 ? 'activity' : 'activities'} ready to nest under existing main locations
                </p>
                <p className="text-[11px] text-[#616A65]">
                  Saved as sub-locations by city &amp; day without adding extra intercity route stops.
                </p>
              </div>

              {!confirmImport ? (
                <button
                  type="button"
                  disabled={acceptedMatchedSuggestions.length === 0 || savingToRoute}
                  onClick={() => setConfirmImport(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#173D32] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#102B23] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Check className="h-4 w-4" />
                  Import to Nested Itinerary ({acceptedMatchedSuggestions.length})
                </button>
              ) : (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-medium text-[#252B28]">
                    Confirm adding under matched main cities?
                  </span>
                  <button
                    type="button"
                    disabled={savingToRoute}
                    onClick={() => setConfirmImport(false)}
                    className="rounded-lg border border-[#DFD8C8] bg-white px-3 py-1.5 text-xs font-semibold text-[#616A65]"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={savingToRoute}
                    onClick={handleConfirmAddToRoute}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#173D32] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#102B23] disabled:opacity-60"
                  >
                    {savingToRoute && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                    Confirm &amp; Save
                  </button>
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      {/* 4. Conversational Itinerary Refinement */}
      {currentItinerary && (
        <section className="rounded-2xl border border-[#E4DED0] bg-white p-5 shadow-2xs sm:p-6">
          <div className="mb-4">
            <h3 className="flex items-center gap-2 font-editorial text-xl text-[#252B28]">
              <MessageSquare className="h-4 w-4 text-[#173D32]" />
              Refine Itinerary with {activeProvider?.name}
            </h3>
            <p className="mt-0.5 text-xs text-[#616A65]">
              Ask for targeted adjustments—only the requested days or activities will be updated.
            </p>
          </div>

          {conversations.length > 0 && (
            <div className="mb-4 max-h-56 space-y-2 overflow-y-auto rounded-xl border border-[#ECE6D8] bg-[#FCFBF7] p-3">
              {conversations.map((msg) => (
                <div
                  key={msg.id}
                  className={`rounded-xl px-3 py-2 text-xs ${
                    msg.role === 'user'
                      ? 'ml-6 bg-[#173D32] text-white'
                      : 'mr-6 border border-[#E4DED0] bg-white text-[#252B28]'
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
                className="rounded-full border border-[#DFD8C8] bg-[#FCFBF7] px-3 py-1 text-xs font-medium text-[#252B28] transition hover:border-[#173D32] hover:bg-[#EDF5EC] disabled:opacity-50"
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
              className="flex-1 rounded-xl border border-[#DFD8C8] bg-[#FCFBF7] px-3.5 py-2.5 text-sm text-[#252B28] outline-none focus:border-[#173D32] focus:ring-2 focus:ring-[#173D32]/15"
            />
            <button
              type="submit"
              disabled={generating || !refinementInput.trim()}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#173D32] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#102B23] disabled:cursor-not-allowed disabled:opacity-50"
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
