import Link from 'next/link';
import { ArrowRight, Calendar, MapPin, Route, Users, Wallet } from 'lucide-react';
import { getCurrencySymbol } from '@/lib/route/travelModes';
import { formatPaise } from '@/lib/expenses/expenseCalculations';

function formatShortDate(dateStr) {
  if (!dateStr) return null;
  return new Intl.DateTimeFormat('en-IN', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(new Date(`${dateStr}T00:00:00`));
}

export default function TripCard({ trip }) {
  const stopCount = trip.stops?.[0]?.count ?? 0;
  const activeMemberCount = (trip.trip_members || []).filter((m) => !m.left_at).length;
  const totalSpendPaise = (trip.expenses || []).reduce(
    (sum, e) => sum + (e.amount_paise || 0),
    0
  );
  const startText = formatShortDate(trip.start_date);
  const endText = formatShortDate(trip.end_date);

  return (
    <Link
      href={`/trips/${trip.id}`}
      className="group flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs transition hover:border-teal-300 hover:shadow-md"
    >
      <div>
        <div className="flex items-start justify-between gap-3">
          <h3 className="text-lg font-bold text-slate-900 group-hover:text-teal-700">
            {trip.title}
          </h3>
          <span className="shrink-0 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700">
            {trip.currency} ({getCurrencySymbol(trip.currency)})
          </span>
        </div>

        {(trip.origin || trip.destination) && (
          <p className="mt-2 flex items-center gap-1.5 text-sm font-medium text-slate-600">
            <MapPin className="h-4 w-4 shrink-0 text-teal-600" />
            <span className="truncate">{trip.origin || 'Origin'}</span>
            <ArrowRight className="h-3.5 w-3.5 shrink-0 text-slate-400" />
            <span className="truncate">{trip.destination || 'Destination'}</span>
          </p>
        )}

        {trip.description && (
          <p className="mt-2 line-clamp-2 text-xs text-slate-500">{trip.description}</p>
        )}
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-xs text-slate-500">
        <span className="inline-flex items-center gap-1">
          <Calendar className="h-3.5 w-3.5 text-slate-400" />
          {startText && endText
            ? `${startText} – ${endText}`
            : startText
            ? `From ${startText}`
            : 'Dates flexible'}
        </span>

        <div className="flex items-center gap-3">
          {activeMemberCount > 0 && (
            <span className="inline-flex items-center gap-1 text-slate-600">
              <Users className="h-3.5 w-3.5 text-slate-400" />
              {activeMemberCount}
            </span>
          )}
          <span className="inline-flex items-center gap-1 font-medium text-teal-700">
            <Route className="h-3.5 w-3.5" />
            {stopCount} {stopCount === 1 ? 'stop' : 'stops'}
          </span>
          <span className="inline-flex items-center gap-1 font-semibold text-slate-800">
            <Wallet className="h-3.5 w-3.5 text-slate-400" />
            {formatPaise(totalSpendPaise, trip.currency)}
          </span>
        </div>
      </div>
    </Link>
  );
}
