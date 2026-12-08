'use client';

import {
  ArrowDown,
  ArrowUp,
  Clock,
  GripVertical,
  MapPin,
  Pencil,
  StickyNote,
  Trash2,
} from 'lucide-react';
import { formatDuration } from '@/lib/route/routePlanner';

function formatDateTimeDisplay(isoString) {
  if (!isoString) return null;
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat('en-IN', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(date);
}

export default function StopCard({
  stop,
  index,
  totalStops,
  busy = false,
  isDragging = false,
  isDragOver = false,
  onEdit,
  onDelete,
  onMoveUp,
  onMoveDown,
  onDragStart,
  onDragOver,
  onDrop,
  onDragEnd,
}) {
  const isFirst = index === 0;
  const isLast = index === totalStops - 1;

  const badgeLabel = isFirst
    ? 'Origin'
    : isLast && totalStops > 1
    ? 'Destination'
    : `Stop ${index + 1}`;

  const badgeStyle = isFirst
    ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
    : isLast && totalStops > 1
    ? 'bg-amber-100 text-amber-800 border-amber-200'
    : 'bg-slate-100 text-slate-700 border-slate-200';

  const arrivalText = formatDateTimeDisplay(stop.arrival_at);
  const departureText = formatDateTimeDisplay(stop.departure_at);
  const durationText = formatDuration(stop.duration_minutes);

  return (
    <div
      draggable={!busy}
      onDragStart={onDragStart}
      onDragOver={onDragOver}
      onDrop={onDrop}
      onDragEnd={onDragEnd}
      className={`group rounded-2xl border bg-white p-4 shadow-2xs transition sm:p-5 ${
        isDragOver
          ? 'border-teal-500 ring-2 ring-teal-500/20'
          : 'border-slate-200 hover:border-slate-300'
      } ${isDragging ? 'opacity-50' : 'opacity-100'}`}
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex items-start gap-3">
          <button
            type="button"
            title="Drag to reorder"
            className="mt-1 hidden cursor-grab text-slate-300 transition hover:text-slate-500 active:cursor-grabbing sm:inline-flex"
            aria-label={`Drag ${stop.title} to reorder`}
          >
            <GripVertical className="h-5 w-5" />
          </button>

          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-teal-600 text-xs font-bold text-white">
            {index + 1}
          </div>

          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-base font-bold text-slate-900 sm:text-lg">{stop.title}</h3>
              <span
                className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${badgeStyle}`}
              >
                {badgeLabel}
              </span>
            </div>

            {stop.location_name && stop.location_name !== stop.title && (
              <p className="mt-1 flex items-center gap-1.5 text-xs text-slate-500">
                <MapPin className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                <span>{stop.location_name}</span>
              </p>
            )}

            {(arrivalText || departureText || durationText) && (
              <div className="mt-2.5 flex flex-wrap items-center gap-2 text-xs text-slate-600">
                {arrivalText && (
                  <span className="rounded-lg bg-slate-100 px-2.5 py-1">
                    <span className="font-medium text-slate-500">Arr:</span> {arrivalText}
                  </span>
                )}
                {departureText && (
                  <span className="rounded-lg bg-slate-100 px-2.5 py-1">
                    <span className="font-medium text-slate-500">Dep:</span> {departureText}
                  </span>
                )}
                {durationText && (
                  <span className="inline-flex items-center gap-1 rounded-lg bg-teal-50 px-2.5 py-1 font-medium text-teal-800">
                    <Clock className="h-3.5 w-3.5" />
                    {durationText}
                  </span>
                )}
              </div>
            )}

            {stop.notes && (
              <p className="mt-2.5 flex items-start gap-1.5 rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-600">
                <StickyNote className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
                <span className="whitespace-pre-line">{stop.notes}</span>
              </p>
            )}
          </div>
        </div>

        <div className="flex items-center justify-end gap-1 border-t border-slate-100 pt-2 sm:border-t-0 sm:pt-0">
          <button
            type="button"
            disabled={busy || isFirst}
            onClick={onMoveUp}
            title="Move stop earlier"
            aria-label={`Move ${stop.title} up`}
            className="rounded-lg p-1.5 text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-30"
          >
            <ArrowUp className="h-4 w-4" />
          </button>
          <button
            type="button"
            disabled={busy || isLast}
            onClick={onMoveDown}
            title="Move stop later"
            aria-label={`Move ${stop.title} down`}
            className="rounded-lg p-1.5 text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-30"
          >
            <ArrowDown className="h-4 w-4" />
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onEdit}
            title="Edit stop"
            aria-label={`Edit ${stop.title}`}
            className="rounded-lg p-1.5 text-slate-500 transition hover:bg-slate-100 hover:text-teal-700 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Pencil className="h-4 w-4" />
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onDelete}
            title="Delete stop"
            aria-label={`Delete ${stop.title}`}
            className="rounded-lg p-1.5 text-slate-500 transition hover:bg-red-50 hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
