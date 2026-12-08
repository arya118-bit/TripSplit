'use client';

import { useState } from 'react';
import {
  ArrowDown,
  ArrowRightLeft,
  ArrowUp,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Circle,
  Clock,
  FolderInput,
  GripVertical,
  MapPin,
  Pencil,
  Plus,
  StickyNote,
  Trash2,
  Wallet,
} from 'lucide-react';
import DestinationImage from '@/components/ui/DestinationImage';
import { getDestinationImage } from '@/lib/ui/destinationMedia';
import { formatDuration } from '@/lib/route/routePlanner';
import { getCurrencySymbol } from '@/lib/route/travelModes';
import { getSubLocationCategoryMeta } from '@/lib/route/subLocations';
import { formatCalendarDate, formatIsoDateTime } from '@/lib/dates/formatDate';
import { useIsClient } from '@/hooks/useIsClient';

function formatShortDate(dateStr) {
  return (
    formatCalendarDate(dateStr, {
      month: 'short',
      day: 'numeric',
    }) || ''
  );
}

export default function StopCard({
  stop,
  index,
  totalStops,
  allStops = [],
  dayGroups = [],
  totalSubLocations = 0,
  completedSubLocations = 0,
  stopSpend = null,
  tripCurrency = 'INR',
  isExpanded = true,
  onToggleExpand,
  busy = false,
  isDragging = false,
  isDragOver = false,
  draggingSubLocationId = null,
  onEdit,
  onDelete,
  onMoveUp,
  onMoveDown,
  onDragStart,
  onDragOver,
  onDrop,
  onDragEnd,
  onAddSubLocation,
  onEditSubLocation,
  onDeleteSubLocation,
  onToggleSubLocationCompleted,
  onReorderSubLocation,
  onMoveSubLocation,
  onSubLocationDragStart,
  onSubLocationDragEnd,
  onConvertStopToSubLocation,
}) {
  const [movingSubId, setMovingSubId] = useState(null);
  const [moveTargetParentId, setMoveTargetParentId] = useState('');
  const [moveTargetDay, setMoveTargetDay] = useState('1');
  const [showLegacyConvert, setShowLegacyConvert] = useState(false);
  const [convertParentId, setConvertParentId] = useState(
    () => allStops.find((s) => s.id !== stop.id)?.id || ''
  );
  const [convertDay, setConvertDay] = useState('1');
  const [dragOverSubKey, setDragOverSubKey] = useState(null);

  const isFirst = index === 0;
  const isLast = index === totalStops - 1;

  const roleLabel = isFirst
    ? 'Origin City'
    : isLast && totalStops > 1
    ? 'Final Destination'
    : `Destination ${index + 1}`;

  const roleStyle = isFirst
    ? 'bg-[#D5E4D4] text-[#173D32]'
    : isLast && totalStops > 1
    ? 'bg-[#FDF1EA] text-[#8F431F]'
    : 'bg-[#EFECE3] text-[#5A635E]';

  const isClient = useIsClient();
  const timeZone = isClient ? undefined : 'UTC';
  const arrivalText = formatIsoDateTime(stop.arrival_at, { timeZone }) || null;
  const departureText = formatIsoDateTime(stop.departure_at, { timeZone }) || null;
  const durationText = formatDuration(stop.duration_minutes);
  const currencySymbol = getCurrencySymbol(tripCurrency);
  const otherMainStops = allStops.filter((s) => s.id !== stop.id);
  const stopPhoto = getDestinationImage(stop.title || stop.location_name, index);

  function openInlineMove(sub) {
    if (movingSubId === sub.id) {
      setMovingSubId(null);
      return;
    }
    setMovingSubId(sub.id);
    setMoveTargetParentId(sub.parent_stop_id || stop.id);
    setMoveTargetDay(String(sub.day_number || 1));
  }

  const nextSuggestedDay =
    dayGroups.length > 0 ? dayGroups[dayGroups.length - 1].dayNumber + 1 : 1;

  return (
    <div
      draggable={!busy && !draggingSubLocationId}
      onDragStart={(e) => {
        if (draggingSubLocationId) return;
        onDragStart?.(e);
      }}
      onDragOver={(e) => {
        e.preventDefault();
        if (draggingSubLocationId) {
          setDragOverSubKey(`stop:${stop.id}`);
        } else {
          onDragOver?.(e);
        }
      }}
      onDragLeave={() => {
        if (dragOverSubKey === `stop:${stop.id}`) {
          setDragOverSubKey(null);
        }
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDragOverSubKey(null);
        if (draggingSubLocationId) {
          const targetDay = dayGroups[0]?.dayNumber || 1;
          onMoveSubLocation?.(draggingSubLocationId, stop.id, targetDay, null);
          return;
        }
        onDrop?.(e);
      }}
      onDragEnd={onDragEnd}
      className={`group rounded-2xl border bg-white p-4 shadow-[0_2px_12px_rgba(23,61,50,0.04)] transition-all duration-200 sm:p-6 ${
        isDragOver || dragOverSubKey === `stop:${stop.id}`
          ? 'border-[#173D32] ring-2 ring-[#173D32]/20'
          : 'border-[#E4DED0] hover:border-[#C9C1AF]'
      } ${isDragging ? 'opacity-50' : 'opacity-100'}`}
    >
      {/* Main Location Header */}
      <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
        <div className="flex min-w-0 flex-1 flex-col gap-4 sm:flex-row sm:items-start">
          {/* Destination Thumbnail */}
          <div className="relative flex shrink-0 items-start gap-2.5">
            <button
              type="button"
              title="Drag main location to reorder route"
              className="mt-2 hidden cursor-grab text-[#B4AC9A] transition hover:text-[#5A635E] active:cursor-grabbing sm:inline-flex"
              aria-label={`Drag ${stop.title} to reorder`}
            >
              <GripVertical className="h-4 w-4" />
            </button>

            <DestinationImage
              src={stopPhoto.image?.src || stopPhoto.image}
              alt={`${stop.title} — ${stopPhoto.alt}`}
              className="h-24 w-full rounded-xl border border-[#E4DED0] sm:h-24 sm:w-36"
              imgClassName="transition-transform duration-500 group-hover:scale-[1.04]"
            >
              <div className="absolute inset-0 bg-gradient-to-t from-black/50 via-transparent to-transparent" />
              <span className="absolute bottom-2 left-2 rounded-md bg-black/55 px-2 py-0.5 text-[10px] font-semibold text-white backdrop-blur-xs">
                Stop {index + 1}
              </span>
            </DestinationImage>
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${roleStyle}`}>
                {roleLabel}
              </span>
              <span className="rounded-md bg-[#EFECE3] px-2 py-0.5 text-[11px] font-medium text-[#252B28]">
                {totalSubLocations} {totalSubLocations === 1 ? 'sight' : 'sights'}
                {totalSubLocations > 0 && ` · ${completedSubLocations} visited`}
              </span>
              {stopSpend && stopSpend.totalPaise > 0 && (
                <span className="inline-flex items-center gap-1 rounded-md bg-[#D5E4D4] px-2.5 py-0.5 text-[11px] font-semibold text-[#173D32] tabular-nums">
                  <Wallet className="h-3 w-3" />
                  {stopSpend.formattedTotal} ({stopSpend.expenseCount})
                </span>
              )}
            </div>

            <h3 className="font-editorial mt-2 text-2xl leading-tight text-[#252B28]">
              <button
                type="button"
                onClick={onToggleExpand}
                className="inline-flex items-center gap-1.5 text-left transition hover:text-[#173D32]"
                aria-expanded={isExpanded}
              >
                {isExpanded ? (
                  <ChevronDown className="h-4 w-4 shrink-0 text-[#5A635E]" />
                ) : (
                  <ChevronRight className="h-4 w-4 shrink-0 text-[#5A635E]" />
                )}
                <span>{stop.title}</span>
              </button>
            </h3>

            {stop.location_name && stop.location_name !== stop.title && (
              <p className="mt-1 flex items-center gap-1.5 text-xs text-[#5A635E]">
                <MapPin className="h-3.5 w-3.5 shrink-0 text-[#7A837E]" />
                <span className="truncate">{stop.location_name}</span>
              </p>
            )}

            {(arrivalText || departureText || durationText) && (
              <div className="mt-2.5 flex flex-wrap items-center gap-2 text-xs text-[#5A635E]">
                {arrivalText && (
                  <span className="rounded-lg border border-[#E4DED0] bg-[#FCFBF7] px-2.5 py-1">
                    <span className="font-medium text-[#252B28]">Arr:</span> {arrivalText}
                  </span>
                )}
                {departureText && (
                  <span className="rounded-lg border border-[#E4DED0] bg-[#FCFBF7] px-2.5 py-1">
                    <span className="font-medium text-[#252B28]">Dep:</span> {departureText}
                  </span>
                )}
                {durationText && (
                  <span className="inline-flex items-center gap-1 rounded-lg bg-[#EEF6EE] px-2.5 py-1 font-medium text-[#173D32]">
                    <Clock className="h-3.5 w-3.5" />
                    {durationText}
                  </span>
                )}
              </div>
            )}

            {stop.notes && (
              <p className="mt-2.5 flex items-start gap-1.5 rounded-xl border border-[#E4DED0] bg-[#FCFBF7] px-3 py-2 text-xs leading-relaxed text-[#5A635E]">
                <StickyNote className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#7A837E]" />
                <span className="whitespace-pre-line">{stop.notes}</span>
              </p>
            )}
          </div>
        </div>

        {/* Main Stop Actions */}
        <div className="flex flex-wrap items-center justify-end gap-1 border-t border-[#EFECE3] pt-3 md:border-t-0 md:pt-0">
          <button
            type="button"
            disabled={busy}
            onClick={() => onAddSubLocation?.(stop.id, dayGroups[0]?.dayNumber || 1)}
            className="mr-1 inline-flex items-center gap-1 rounded-xl bg-[#173D32] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-[#112E26] disabled:opacity-40"
          >
            <Plus className="h-3.5 w-3.5" />
            Add Place
          </button>

          {otherMainStops.length > 0 && onConvertStopToSubLocation && (
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setConvertParentId(otherMainStops[0]?.id || '');
                setShowLegacyConvert((v) => !v);
              }}
              title="Move this stop under another main city as a sightseeing spot"
              className="rounded-lg p-1.5 text-[#5A635E] transition hover:bg-[#F7F4EC] hover:text-[#173D32] disabled:opacity-40"
            >
              <FolderInput className="h-4 w-4" />
            </button>
          )}

          <button
            type="button"
            disabled={busy || isFirst}
            onClick={onMoveUp}
            title="Move main location earlier"
            aria-label={`Move ${stop.title} up`}
            className="rounded-lg p-1.5 text-[#5A635E] transition hover:bg-[#F7F4EC] hover:text-[#252B28] disabled:cursor-not-allowed disabled:opacity-30"
          >
            <ArrowUp className="h-4 w-4" />
          </button>
          <button
            type="button"
            disabled={busy || isLast}
            onClick={onMoveDown}
            title="Move main location later"
            aria-label={`Move ${stop.title} down`}
            className="rounded-lg p-1.5 text-[#5A635E] transition hover:bg-[#F7F4EC] hover:text-[#252B28] disabled:cursor-not-allowed disabled:opacity-30"
          >
            <ArrowDown className="h-4 w-4" />
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onEdit}
            title="Edit main location"
            aria-label={`Edit ${stop.title}`}
            className="rounded-lg p-1.5 text-[#5A635E] transition hover:bg-[#F7F4EC] hover:text-[#173D32] disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Pencil className="h-4 w-4" />
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onDelete}
            title="Delete main location"
            aria-label={`Delete ${stop.title}`}
            className="rounded-lg p-1.5 text-[#5A635E] transition hover:bg-[#FFF2EE] hover:text-[#B43F2B] disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Legacy flat stop -> Sub-location conversion panel */}
      {showLegacyConvert && otherMainStops.length > 0 && (
        <div className="mt-4 rounded-xl border border-[#EBA77E]/60 bg-[#FDF1EA] p-3.5 text-xs">
          <p className="font-semibold text-[#6F3316]">
            Convert &ldquo;{stop.title}&rdquo; into a nested sightseeing place
          </p>
          <p className="mt-0.5 text-[11px] text-[#8F431F]">
            Removes this entry from the primary intercity route (reconnecting surrounding route legs
            and keeping any linked expenses) and nests it under your chosen city.
          </p>
          <div className="mt-2.5 flex flex-wrap items-center gap-2">
            <select
              value={convertParentId}
              onChange={(e) => setConvertParentId(e.target.value)}
              className="rounded-lg border border-[#E4DED0] bg-white px-2.5 py-1.5 text-xs font-medium text-[#252B28]"
            >
              {otherMainStops.map((target) => (
                <option key={target.id} value={target.id}>
                  Parent: {target.title}
                </option>
              ))}
            </select>
            <label className="inline-flex items-center gap-1 text-[11px] font-medium text-[#6F3316]">
              Day:
              <input
                type="number"
                min={1}
                value={convertDay}
                onChange={(e) => setConvertDay(e.target.value)}
                className="w-14 rounded-lg border border-[#E4DED0] bg-white px-2 py-1 text-xs text-[#252B28]"
              />
            </label>
            <button
              type="button"
              disabled={busy || !convertParentId}
              onClick={async () => {
                await onConvertStopToSubLocation(
                  stop,
                  convertParentId,
                  Math.max(1, Number(convertDay) || 1)
                );
                setShowLegacyConvert(false);
              }}
              className="rounded-lg bg-[#173D32] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#112E26] disabled:opacity-50"
            >
              Move Under City
            </button>
            <button
              type="button"
              onClick={() => setShowLegacyConvert(false)}
              className="rounded-lg border border-[#E4DED0] bg-white px-2.5 py-1.5 text-xs font-medium text-[#5A635E] hover:bg-[#FCFBF7]"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Nested Day-Wise Sub-Locations */}
      {isExpanded && (
        <div className="mt-5 border-t border-[#EFECE3] pt-4">
          {dayGroups.length === 0 ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-dashed border-[#DFD8C8] bg-[#FCFBF7] px-4 py-3.5 text-xs text-[#5A635E]">
              <span>
                No sightseeing spots or activities added inside{' '}
                <strong className="text-[#252B28]">{stop.title}</strong> yet.
              </span>
              <button
                type="button"
                disabled={busy}
                onClick={() => onAddSubLocation?.(stop.id, 1)}
                className="inline-flex items-center gap-1 rounded-lg border border-[#173D32]/25 bg-white px-3 py-1.5 text-xs font-semibold text-[#173D32] transition hover:bg-[#D5E4D4]/50"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Day 1 Place
              </button>
            </div>
          ) : (
            <div className="space-y-3.5">
              {dayGroups.map((dayBucket) => {
                const dayDropKey = `day:${stop.id}:${dayBucket.dayNumber}`;
                return (
                  <div
                    key={dayBucket.dayNumber}
                    onDragOver={(e) => {
                      if (!draggingSubLocationId) return;
                      e.preventDefault();
                      e.stopPropagation();
                      setDragOverSubKey(dayDropKey);
                    }}
                    onDragLeave={(e) => {
                      e.stopPropagation();
                      if (dragOverSubKey === dayDropKey) setDragOverSubKey(null);
                    }}
                    onDrop={(e) => {
                      if (!draggingSubLocationId) return;
                      e.preventDefault();
                      e.stopPropagation();
                      setDragOverSubKey(null);
                      onMoveSubLocation?.(
                        draggingSubLocationId,
                        stop.id,
                        dayBucket.dayNumber,
                        dayBucket.items.length
                      );
                    }}
                    className={`rounded-xl border p-3.5 transition ${
                      dragOverSubKey === dayDropKey
                        ? 'border-[#173D32] bg-[#D5E4D4]/30'
                        : 'border-[#E4DED0] bg-[#FCFBF7]'
                    }`}
                  >
                    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <span className="rounded-md bg-[#173D32] px-2.5 py-0.5 text-[11px] font-semibold text-white">
                          Day {dayBucket.dayNumber}
                        </span>
                        {dayBucket.plannedDate && (
                          <span className="text-xs font-medium text-[#5A635E]">
                            {formatShortDate(dayBucket.plannedDate)}
                          </span>
                        )}
                        <span className="text-[11px] text-[#7A837E]">
                          {dayBucket.items.length}{' '}
                          {dayBucket.items.length === 1 ? 'spot' : 'spots'}
                        </span>
                      </div>

                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => onAddSubLocation?.(stop.id, dayBucket.dayNumber)}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#DFD8C8] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#173D32] transition hover:border-[#173D32]/40 hover:bg-[#D5E4D4]/40"
                      >
                        <Plus className="h-3 w-3" />
                        Add to Day {dayBucket.dayNumber}
                      </button>
                    </div>

                    <ol className="space-y-2">
                      {dayBucket.items.map((sub, subIdx) => {
                        const catMeta = getSubLocationCategoryMeta(sub.category);
                        const isSubDragging = draggingSubLocationId === sub.id;
                        const subDropKey = `sub:${sub.id}`;
                        const durationStr =
                          sub.suggested_duration ||
                          (sub.duration_minutes ? formatDuration(sub.duration_minutes) : '');

                        return (
                          <li
                            key={sub.id}
                            draggable={!busy}
                            onDragStart={(e) => {
                              e.stopPropagation();
                              e.dataTransfer?.setData('text/plain', sub.id);
                              onSubLocationDragStart?.(sub.id);
                            }}
                            onDragOver={(e) => {
                              if (!draggingSubLocationId || draggingSubLocationId === sub.id) return;
                              e.preventDefault();
                              e.stopPropagation();
                              setDragOverSubKey(subDropKey);
                            }}
                            onDragLeave={(e) => {
                              e.stopPropagation();
                              if (dragOverSubKey === subDropKey) setDragOverSubKey(null);
                            }}
                            onDrop={(e) => {
                              if (!draggingSubLocationId || draggingSubLocationId === sub.id) return;
                              e.preventDefault();
                              e.stopPropagation();
                              setDragOverSubKey(null);
                              onMoveSubLocation?.(
                                draggingSubLocationId,
                                stop.id,
                                dayBucket.dayNumber,
                                subIdx
                              );
                            }}
                            onDragEnd={(e) => {
                              e.stopPropagation();
                              setDragOverSubKey(null);
                              onSubLocationDragEnd?.();
                            }}
                            className={`rounded-xl border bg-white p-3 transition ${
                              dragOverSubKey === subDropKey
                                ? 'border-[#173D32] ring-2 ring-[#173D32]/20'
                                : sub.is_completed
                                ? 'border-[#B9D1B8] bg-[#EEF6EE]/40'
                                : 'border-[#E4DED0] hover:border-[#C9C1AF]'
                            } ${isSubDragging ? 'opacity-45' : 'opacity-100'}`}
                          >
                            <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                              <div className="flex min-w-0 items-start gap-2.5">
                                <span
                                  title="Drag to reorder or drop onto another day / city"
                                  className="mt-0.5 hidden cursor-grab text-[#B4AC9A] hover:text-[#5A635E] active:cursor-grabbing sm:inline-flex"
                                >
                                  <GripVertical className="h-4 w-4" />
                                </span>

                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => onToggleSubLocationCompleted?.(sub)}
                                  title={
                                    sub.is_completed ? 'Mark as not visited' : 'Mark as completed'
                                  }
                                  aria-label={
                                    sub.is_completed
                                      ? `Mark ${sub.name} incomplete`
                                      : `Mark ${sub.name} completed`
                                  }
                                  className="mt-0.5 shrink-0 text-[#8E9690] transition hover:text-[#173D32]"
                                >
                                  {sub.is_completed ? (
                                    <CheckCircle2 className="h-4 w-4 text-[#173D32]" />
                                  ) : (
                                    <Circle className="h-4 w-4" />
                                  )}
                                </button>

                                <div className="min-w-0 flex-1">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-[#EFECE3] text-[11px] font-bold text-[#252B28]">
                                      {subIdx + 1}
                                    </span>
                                    <span
                                      className={`text-sm font-semibold ${
                                        sub.is_completed
                                          ? 'text-[#8E9690] line-through'
                                          : 'text-[#252B28]'
                                      }`}
                                    >
                                      {sub.name}
                                    </span>
                                    <span className="rounded-md border border-[#E4DED0] bg-[#FCFBF7] px-2 py-0.5 text-[10px] font-medium text-[#5A635E]">
                                      {catMeta.label}
                                    </span>
                                    {sub.is_completed && (
                                      <span className="rounded-md bg-[#D5E4D4] px-2 py-0.5 text-[10px] font-semibold text-[#173D32]">
                                        Visited
                                      </span>
                                    )}
                                  </div>

                                  <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[#5A635E]">
                                    {sub.planned_time && (
                                      <span className="font-medium text-[#252B28]">
                                        {sub.planned_time}
                                      </span>
                                    )}
                                    {durationStr && (
                                      <span className="inline-flex items-center gap-1 text-[#173D32]">
                                        <Clock className="h-3 w-3" />
                                        {durationStr}
                                      </span>
                                    )}
                                    {sub.estimated_cost != null && (
                                      <span className="font-medium text-[#252B28] tabular-nums">
                                        Est. {currencySymbol}
                                        {sub.estimated_cost}
                                      </span>
                                    )}
                                    {sub.address && (
                                      <span className="inline-flex max-w-xs items-center gap-1 truncate">
                                        <MapPin className="h-3 w-3 shrink-0 text-[#8E9690]" />
                                        <span className="truncate">{sub.address}</span>
                                      </span>
                                    )}
                                  </div>

                                  {sub.description && (
                                    <p className="mt-1 text-xs leading-relaxed text-[#5A635E]">
                                      {sub.description}
                                    </p>
                                  )}
                                </div>
                              </div>

                              {/* Sub-location row controls */}
                              <div className="flex shrink-0 items-center justify-end gap-1">
                                <button
                                  type="button"
                                  disabled={busy || subIdx === 0}
                                  onClick={() =>
                                    onReorderSubLocation?.(
                                      stop.id,
                                      dayBucket.dayNumber,
                                      subIdx,
                                      subIdx - 1
                                    )
                                  }
                                  title="Move earlier in day"
                                  className="rounded-lg p-1 text-[#7A837E] hover:bg-[#F7F4EC] hover:text-[#252B28] disabled:opacity-30"
                                >
                                  <ArrowUp className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  disabled={busy || subIdx === dayBucket.items.length - 1}
                                  onClick={() =>
                                    onReorderSubLocation?.(
                                      stop.id,
                                      dayBucket.dayNumber,
                                      subIdx,
                                      subIdx + 1
                                    )
                                  }
                                  title="Move later in day"
                                  className="rounded-lg p-1 text-[#7A837E] hover:bg-[#F7F4EC] hover:text-[#252B28] disabled:opacity-30"
                                >
                                  <ArrowDown className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => openInlineMove(sub)}
                                  title="Move to another day or main city"
                                  className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium text-[#5A635E] hover:bg-[#F7F4EC] hover:text-[#173D32]"
                                >
                                  <ArrowRightLeft className="h-3 w-3" />
                                  Move
                                </button>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => onEditSubLocation?.(sub)}
                                  title="Edit place"
                                  className="rounded-lg p-1 text-[#7A837E] hover:bg-[#F7F4EC] hover:text-[#173D32]"
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => onDeleteSubLocation?.(sub)}
                                  title="Delete place"
                                  className="rounded-lg p-1 text-[#7A837E] hover:bg-[#FFF2EE] hover:text-[#B43F2B]"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </div>

                            {/* Inline Move to another city / day */}
                            {movingSubId === sub.id && (
                              <div className="mt-2.5 flex flex-wrap items-center gap-2 rounded-lg border border-[#E4DED0] bg-[#FCFBF7] p-2.5 text-xs">
                                <span className="font-semibold text-[#252B28]">Move to:</span>
                                <select
                                  value={moveTargetParentId}
                                  onChange={(e) => setMoveTargetParentId(e.target.value)}
                                  className="rounded-lg border border-[#DFD8C8] bg-white px-2 py-1 text-xs text-[#252B28]"
                                >
                                  {allStops.map((targetStop) => (
                                    <option key={targetStop.id} value={targetStop.id}>
                                      {targetStop.title}
                                    </option>
                                  ))}
                                </select>
                                <label className="inline-flex items-center gap-1 text-[#5A635E]">
                                  Day:
                                  <input
                                    type="number"
                                    min={1}
                                    value={moveTargetDay}
                                    onChange={(e) => setMoveTargetDay(e.target.value)}
                                    className="w-14 rounded-lg border border-[#DFD8C8] bg-white px-2 py-1 text-xs text-[#252B28]"
                                  />
                                </label>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={async () => {
                                    await onMoveSubLocation?.(
                                      sub.id,
                                      moveTargetParentId,
                                      Math.max(1, Number(moveTargetDay) || 1),
                                      null
                                    );
                                    setMovingSubId(null);
                                  }}
                                  className="rounded-lg bg-[#173D32] px-2.5 py-1 text-xs font-semibold text-white hover:bg-[#112E26]"
                                >
                                  Confirm Move
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setMovingSubId(null)}
                                  className="rounded-lg border border-[#DFD8C8] bg-white px-2 py-1 text-xs text-[#5A635E] hover:bg-[#F7F4EC]"
                                >
                                  Cancel
                                </button>
                              </div>
                            )}
                          </li>
                        );
                      })}
                    </ol>
                  </div>
                );
              })}

              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onAddSubLocation?.(stop.id, nextSuggestedDay)}
                  className="inline-flex items-center gap-1 rounded-xl border border-dashed border-[#DFD8C8] bg-white px-3.5 py-1.5 text-xs font-medium text-[#5A635E] transition hover:border-[#173D32] hover:bg-[#D5E4D4]/30 hover:text-[#173D32]"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add Activity to Day {nextSuggestedDay}
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
