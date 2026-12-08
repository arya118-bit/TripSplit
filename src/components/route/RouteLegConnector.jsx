'use client';

import { ArrowRight, Plus, Wallet } from 'lucide-react';
import TravelModeSelector, { TravelModeIcon } from './TravelModeSelector';
import { getTravelModeMeta } from '@/lib/route/travelModes';

export default function RouteLegConnector({
  leg,
  fromStop,
  toStop,
  legIndex,
  legSpend = null,
  busy = false,
  onChangeMode,
  onInsertBetween,
}) {
  const modeMeta = getTravelModeMeta(leg?.transport_mode);

  return (
    <div className="py-3">
      <div className="rounded-xl border border-[#E4DED0] bg-[#FCFBF7] p-3.5 sm:p-4">
        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-[#252B28]">
            <span className="inline-flex h-5 items-center rounded-md border border-[#E4DED0] bg-white px-2 text-[11px] font-semibold text-[#173D32]">
              Leg {legIndex + 1}
            </span>
            <span className="truncate font-semibold">{fromStop.title}</span>
            <ArrowRight className="h-3.5 w-3.5 shrink-0 text-[#7A837E]" />
            <span className="truncate font-semibold">{toStop.title}</span>
            <span className="inline-flex items-center gap-1 rounded-md bg-[#D5E4D4] px-2 py-0.5 text-[11px] font-semibold text-[#173D32]">
              <TravelModeIcon mode={leg?.transport_mode} className="h-3 w-3" />
              {modeMeta.shortLabel}
            </span>
            {legSpend && legSpend.totalPaise > 0 && (
              <span className="inline-flex items-center gap-1 rounded-md bg-[#FDF1EA] px-2 py-0.5 text-[11px] font-semibold text-[#8F431F] tabular-nums">
                <Wallet className="h-3 w-3" />
                {legSpend.formattedTotal} ({legSpend.expenseCount})
              </span>
            )}
          </div>

          <button
            type="button"
            disabled={busy}
            onClick={onInsertBetween}
            className="inline-flex items-center gap-1 rounded-lg border border-[#173D32]/25 bg-white px-2.5 py-1 text-xs font-semibold text-[#173D32] transition hover:bg-[#D5E4D4]/50 disabled:cursor-not-allowed disabled:opacity-50"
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
