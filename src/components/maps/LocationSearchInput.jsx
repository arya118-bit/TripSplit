'use client';

import { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Loader2, MapPin, Search, X } from 'lucide-react';
import { isValidLatLng } from '@/lib/maps/routeGeometry';

// Client-side cache shared across modal opens in the same session to avoid duplicate Nominatim lookups
const clientSearchCache = new Map();

export default function LocationSearchInput({
  value = '',
  onChangeText,
  coords = null,
  onChangeCoords,
  onSelectPlace,
  placeholder = 'Search city, landmark, or address...',
  required = false,
  iconColorClass = 'text-[#616A65]',
  contextHint = '',
  inputId,
}) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [results, setResults] = useState([]);
  const [searchError, setSearchError] = useState('');
  const [hasSearched, setHasSearched] = useState(false);

  const containerRef = useRef(null);
  const abortRef = useRef(null);
  const skipNextDebounceRef = useRef(false);

  const hasValidCoords = isValidLatLng(coords?.latitude, coords?.longitude);

  useEffect(() => {
    function handleOutsideClick(e) {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  async function executeSearch(rawQuery) {
    const q = (rawQuery || '').trim();
    if (q.length < 2) {
      setResults([]);
      setHasSearched(false);
      setSearchError('');
      return;
    }

    const cacheKey = `${q.toLowerCase()}::${(contextHint || '').toLowerCase()}`;
    if (clientSearchCache.has(cacheKey)) {
      setResults(clientSearchCache.get(cacheKey));
      setHasSearched(true);
      setSearchError('');
      setOpen(true);
      return;
    }

    if (abortRef.current) {
      abortRef.current.abort();
    }
    const controller = new AbortController();
    abortRef.current = controller;

    setLoading(true);
    setSearchError('');
    try {
      const params = new URLSearchParams({ q, limit: '5' });
      if (contextHint) params.set('context', contextHint);

      const res = await fetch(`/api/geocode?${params.toString()}`, {
        signal: controller.signal,
      });
      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        throw new Error(data?.error || 'Location lookup unavailable.');
      }

      const suggestions = Array.isArray(data.suggestions) ? data.suggestions : [];
      if (clientSearchCache.size >= 150) {
        const oldest = clientSearchCache.keys().next().value;
        clientSearchCache.delete(oldest);
      }
      clientSearchCache.set(cacheKey, suggestions);
      setResults(suggestions);
      setHasSearched(true);
      setOpen(true);
    } catch (err) {
      if (err?.name === 'AbortError') return;
      setSearchError(err?.message || 'Could not search OpenStreetMap right now.');
      setResults([]);
      setHasSearched(true);
      setOpen(true);
    } finally {
      if (abortRef.current === controller) {
        setLoading(false);
      }
    }
  }

  // Debounced search (450ms) so we never send requests on every keystroke
  useEffect(() => {
    if (skipNextDebounceRef.current) {
      skipNextDebounceRef.current = false;
      return;
    }

    const trimmed = (value || '').trim();
    if (trimmed.length < 2) {
      return;
    }

    // Do not auto-query when user already has locked coordinates matching a chosen suggestion
    if (hasValidCoords) {
      return;
    }

    const timer = setTimeout(() => {
      executeSearch(trimmed);
    }, 450);

    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, hasValidCoords, contextHint]);

  function handleSelect(item) {
    skipNextDebounceRef.current = true;
    const nextCoords = { latitude: item.latitude, longitude: item.longitude };
    if (onSelectPlace) {
      onSelectPlace(item);
    } else {
      onChangeText?.(item.displayName || item.name);
      onChangeCoords?.(nextCoords);
    }
    setOpen(false);
    setSearchError('');
  }

  function handleTextChange(e) {
    const nextVal = e.target.value;
    onChangeText?.(nextVal);
    if ((nextVal || '').trim().length < 2) {
      setResults([]);
      setHasSearched(false);
      setSearchError('');
    }
    if (hasValidCoords) {
      onChangeCoords?.(null);
    }
  }

  return (
    <div ref={containerRef} className="relative">
      <div className="relative flex items-center">
        <MapPin
          className={`pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 ${iconColorClass}`}
        />
        <input
          id={inputId}
          type="text"
          required={required}
          value={value}
          onChange={handleTextChange}
          onFocus={() => {
            if (results.length > 0 || searchError) setOpen(true);
          }}
          placeholder={placeholder}
          autoComplete="off"
          className="w-full rounded-xl border border-[#DFD8C8] bg-[#FCFBF7] py-2.5 pr-20 pl-9 text-sm text-[#252B28] outline-none focus:border-[#173D32] focus:ring-2 focus:ring-[#173D32]/15"
        />
        <button
          type="button"
          onClick={() => executeSearch(value)}
          disabled={loading || (value || '').trim().length < 2}
          title="Search OpenStreetMap places"
          className="absolute right-1.5 inline-flex items-center gap-1 rounded-lg border border-[#DFD8C8] bg-[#F7F4EC] px-2 py-1 text-[11px] font-semibold text-[#252B28] transition hover:bg-[#EFECE3] disabled:cursor-not-allowed disabled:opacity-45"
        >
          {loading ? (
            <Loader2 className="h-3 w-3 animate-spin text-[#173D32]" />
          ) : (
            <Search className="h-3 w-3 text-[#616A65]" />
          )}
          Find
        </button>
      </div>

      {hasValidCoords && (
        <div className="mt-1.5 flex items-center justify-between gap-2 rounded-lg bg-[#EDF5EC] px-2.5 py-1 text-[11px] text-[#173D32]">
          <span className="inline-flex items-center gap-1 font-medium tabular-nums">
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#173D32]" />
            Coordinates pinned: {Number(coords.latitude).toFixed(4)}°,{' '}
            {Number(coords.longitude).toFixed(4)}°
          </span>
          {onChangeCoords && (
            <button
              type="button"
              onClick={() => onChangeCoords(null)}
              className="inline-flex items-center gap-0.5 rounded px-1 py-0.5 text-[10px] font-semibold text-[#173D32] hover:bg-[#D5E4D4]"
            >
              <X className="h-3 w-3" />
              Clear
            </button>
          )}
        </div>
      )}

      {open && (loading || hasSearched || searchError) && (
        <div className="absolute right-0 left-0 z-30 mt-1.5 max-h-60 overflow-y-auto rounded-xl border border-[#DFD8C8] bg-white shadow-lg">
          {loading && results.length === 0 ? (
            <div className="flex items-center gap-2 px-3.5 py-3 text-xs text-[#616A65]">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-[#173D32]" />
              Searching OpenStreetMap locations...
            </div>
          ) : searchError ? (
            <div className="bg-[#FDF1EA] px-3.5 py-2.5 text-xs text-[#8F431F]">
              {searchError}
            </div>
          ) : results.length === 0 ? (
            <div className="px-3.5 py-2.5 text-xs text-[#616A65]">
              No matching places found on OpenStreetMap. You can still save the stop name as entered.
            </div>
          ) : (
            <ul className="divide-y divide-[#ECE6D8]" role="listbox">
              {results.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => handleSelect(item)}
                    className="flex w-full items-start gap-2.5 px-3.5 py-2.5 text-left transition hover:bg-[#F7F4EC]"
                  >
                    <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#173D32]" />
                    <span className="block min-w-0 flex-1">
                      <span className="block truncate text-xs font-semibold text-[#252B28]">
                        {item.name}
                      </span>
                      <span className="block line-clamp-1 text-[11px] text-[#616A65]">
                        {item.displayName}
                      </span>
                      <span className="mt-0.5 block font-mono text-[10px] text-[#7D8580]">
                        {item.latitude.toFixed(4)}, {item.longitude.toFixed(4)}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
