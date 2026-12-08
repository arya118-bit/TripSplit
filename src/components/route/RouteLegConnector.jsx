'use client';

import { ArrowRight, Plus } from 'lucide-react';
import TravelModeSelector, { TravelModeIcon } from './TravelModeSelector';
import { getTravelModeMeta } from '@/lib/route/travelModes';

export default function RouteLegConnector({
  leg,
  fromStop,
  toStop,
  legIndex,
  busy = false,
  onChangeMode,
  onInsertBetween,
}) {
  const modeMeta = getTravelModeMeta(leg?.transport_mode);

  return (
    <div className="relative my-2 ml-4 border-l-2 border-dashed border-teal-300 py-3 pl-5 sm:ml-8 sm:pl-7">
      <div className="rounded-xl border border-slate-200 bg-slate-50/90 p-3 sm:p-3.5">
        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5 text-xs font-semibold text-slate-700">
            <span className="inline-flex h-5 items-center rounded-md bg-white px-2 text-[11px] font-bold text-teal-700 ring-1 ring-slate-200">
              Leg {legIndex + 1}
            </span>
            <span className="truncate">{fromStop.title}</span>
            <ArrowRight className="h-3.5 w-3.5 shrink-0 text-slate-400" />
            <span className="truncate">{toStop.title}</span>
            <span className="inline-flex items-center gap-1 rounded-full bg-teal-100 px-2 py-0.5 text-[11px] font-medium text-teal-800">
              <TravelModeIcon mode={leg?.transport_mode} className="h-3 w-3" />
              {modeMeta.shortLabel}
            </span>
          </div>

          <button
            type="button"
            disabled={busy}
            onClick={onInsertBetween}
            className="inline-flex items-center gap-1 rounded-lg border border-teal-200 bg-white px-2.5 py-1 text-xs font-semibold text-teal-700 transition hover:bg-teal-50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Plus className="h-3.5 w-3.5" />
            Insert stop here
          </button>
        </div>

        <TravelModeSelector
          value={leg?.transport_mode || 'car'}
          onChange={(nextMode) => onChangeMode(leg, nextMode)}
          disabled={busy}
          compact
          label={`Travel mode from ${fromStop.title} to ${toStop.title}`}
        />
      </div>
    </div>
  );
}
