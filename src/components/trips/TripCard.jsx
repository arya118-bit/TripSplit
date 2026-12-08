import Link from 'next/link';
import { ArrowRight, Calendar, MapPin, Route, Users } from 'lucide-react';
import DestinationImage from '@/components/ui/DestinationImage';
import { getDestinationImage } from '@/lib/ui/destinationMedia';
import { getCurrencySymbol } from '@/lib/route/travelModes';
import { formatPaise } from '@/lib/expenses/expenseCalculations';
import { formatCalendarDate } from '@/lib/dates/formatDate';

function formatShortDate(dateStr) {
  return formatCalendarDate(dateStr, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export default function TripCard({ trip, index = 0, isCompleted = false }) {
  const stopCount = trip.stops?.[0]?.count ?? 0;
  const activeMemberCount = (trip.trip_members || []).filter((m) => !m.left_at).length;
  const totalSpendPaise = (trip.expenses || []).reduce(
    (sum, e) => sum + (e.amount_paise || 0),
    0
  );
  const startText = formatShortDate(trip.start_date);
  const endText = formatShortDate(trip.end_date);
  const coverMedia = getDestinationImage(
    trip.destination || trip.origin || trip.title,
    index
  );

  const hasBudget = Number.isInteger(trip.budget_paise) && trip.budget_paise > 0;
  const budgetPct = hasBudget
    ? Math.min(100, Math.round((totalSpendPaise / trip.budget_paise) * 100))
    : 0;
  const overBudget = hasBudget && totalSpendPaise > trip.budget_paise;

  return (
    <Link
      href={`/trips/${trip.id}`}
      className="group flex flex-col overflow-hidden rounded-2xl border border-[#E4DED0] bg-white shadow-[0_2px_10px_rgba(23,61,50,0.04)] transition-all duration-300 hover:-translate-y-0.5 hover:border-[#173D32]/35 hover:shadow-[0_14px_30px_rgba(23,61,50,0.09)]"
    >
      <DestinationImage
        src={coverMedia.image?.src || coverMedia.image}
        alt={`${trip.title} — ${coverMedia.alt}`}
        className="aspect-[16/10] w-full"
        imgClassName="transition-transform duration-700 ease-out group-hover:scale-[1.04]"
      >
        <div
          className={`absolute inset-0 bg-gradient-to-t ${
            isCompleted
              ? 'from-[#1C2320]/90 via-[#1C2320]/35 to-black/10'
              : 'from-[#10261F]/90 via-[#10261F]/30 to-black/10'
          }`}
        />
        <div className="absolute inset-x-0 top-0 flex items-center justify-between px-4 pt-3.5 text-xs font-medium text-white/90">
          <span className="rounded-md bg-black/30 px-2 py-0.5 backdrop-blur-xs">
            {isCompleted ? 'Completed' : 'Planned Journey'}
          </span>
          <span className="rounded-md bg-black/30 px-2 py-0.5 font-mono text-[11px] backdrop-blur-xs">
            {trip.currency} ({getCurrencySymbol(trip.currency)})
          </span>
        </div>

        <div className="absolute inset-x-0 bottom-0 p-4 sm:p-5">
          {(trip.origin || trip.destination) && (
            <p className="mb-1 flex items-center gap-1.5 text-xs font-medium tracking-wide text-[#D5E4D4]">
              <MapPin className="h-3.5 w-3.5 shrink-0 text-[#EBA77E]" />
              <span className="truncate">{trip.origin || 'Origin'}</span>
              <ArrowRight className="h-3 w-3 shrink-0 opacity-75" />
              <span className="truncate">{trip.destination || 'Destination'}</span>
            </p>
          )}
          <h3 className="font-editorial text-2xl leading-snug tracking-tight text-white line-clamp-1">
            {trip.title}
          </h3>
        </div>
      </DestinationImage>

      <div className="flex flex-1 flex-col justify-between p-4 sm:p-5">
        <div>
          {trip.description ? (
            <p className="line-clamp-2 text-sm leading-relaxed text-[#5A635E]">
              {trip.description}
            </p>
          ) : (
            <p className="text-sm text-[#7A837E]">
              Open itinerary timeline, mapped route, and shared ledger.
            </p>
          )}

          {hasBudget && (
            <div className="mt-3.5">
              <div className="mb-1 flex items-center justify-between text-xs">
                <span className="text-[#5A635E]">Budget used</span>
                <span
                  className={`font-medium tabular-nums ${
                    overBudget ? 'text-[#B43F2B]' : 'text-[#173D32]'
                  }`}
                >
                  {formatPaise(totalSpendPaise, trip.currency)} /{' '}
                  {formatPaise(trip.budget_paise, trip.currency)}
                </span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#EFECE3]">
                <div
                  className={`h-full rounded-full transition-all ${
                    overBudget ? 'bg-[#D97248]' : 'bg-[#173D32]'
                  }`}
                  style={{ width: `${budgetPct}%` }}
                />
              </div>
            </div>
          )}
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-t border-[#EFECE3] pt-3.5 text-xs text-[#5A635E]">
          <span className="inline-flex items-center gap-1.5">
            <Calendar className="h-3.5 w-3.5 text-[#7A837E]" />
            {startText && endText
              ? `${startText} – ${endText}`
              : startText
              ? `From ${startText}`
              : 'Dates flexible'}
          </span>

          <div className="flex items-center gap-3.5">
            {activeMemberCount > 0 && (
              <span className="inline-flex items-center gap-1 text-[#5A635E]">
                <Users className="h-3.5 w-3.5 text-[#7A837E]" />
                {activeMemberCount}
              </span>
            )}
            <span className="inline-flex items-center gap-1 font-medium text-[#173D32]">
              <Route className="h-3.5 w-3.5" />
              {stopCount} {stopCount === 1 ? 'stop' : 'stops'}
            </span>
            <span className="font-semibold text-[#252B28] tabular-nums">
              {formatPaise(totalSpendPaise, trip.currency)}
            </span>
          </div>
        </div>
      </div>
    </Link>
  );
}
