'use client';

import { Bike, Bus, Car, Footprints, Plane, TrainFront } from 'lucide-react';
import { TRAVEL_MODES, normalizeTravelMode } from '@/lib/route/travelModes';

const MODE_ICONS = {
  car: Car,
  bus: Bus,
  train: TrainFront,
  flight: Plane,
  bike: Bike,
  walk: Footprints,
};

export function TravelModeIcon({ mode, className = 'h-4 w-4' }) {
  const normalized = normalizeTravelMode(mode);
  const Icon = MODE_ICONS[normalized] || Car;
  return <Icon className={className} />;
}

export default function TravelModeSelector({
  value,
  onChange,
  disabled = false,
  compact = false,
  label = 'Travel mode',
}) {
  const normalized = normalizeTravelMode(value);

  return (
    <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label={label}>
      {TRAVEL_MODES.map((mode) => {
        const isSelected = normalized === mode.value;
        const Icon = MODE_ICONS[mode.value] || Car;

        return (
          <button
            key={mode.value}
            type="button"
            disabled={disabled}
            onClick={() => onChange(mode.value)}
            aria-pressed={isSelected}
            title={mode.label}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
              isSelected
                ? 'border-[#173D32] bg-[#D5E4D4]/70 text-[#173D32] shadow-2xs'
                : 'border-[#DFD8C8] bg-white text-[#5A635E] hover:border-[#173D32]/40 hover:bg-[#FCFBF7] hover:text-[#252B28]'
            } disabled:cursor-not-allowed disabled:opacity-50`}
          >
            <Icon className="h-3.5 w-3.5 shrink-0" />
            <span>{compact ? mode.shortLabel : mode.label}</span>
          </button>
        );
      })}
    </div>
  );
}
