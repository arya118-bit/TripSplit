'use client';

import { useMemo, useState } from 'react';
import {
  ArrowRight,
  ArrowRightLeft,
  Award,
  BarChart2,
  CheckCircle2,
  Clock,
  Info,
  MapPin,
  Pin,
  Receipt,
  Route,
  Shield,
  Sparkles,
  Users,
} from 'lucide-react';
import {
  formatPaise,
  getExpenseCategoryMeta,
  summarizeTripExpenses,
} from '@/lib/expenses/expenseCalculations';
import {
  formatRouteLegLabel,
  summarizeExpensesByDestination,
} from '@/lib/expenses/destinationSummary';
import { getTripCompletionState } from '@/lib/expenses/tripWrapped';
import { formatDuration } from '@/lib/route/routePlanner';
import { groupSubLocationsByParentAndDay } from '@/lib/route/subLocations';
import { getTravelModeMeta } from '@/lib/route/travelModes';
import { formatIsoDateTime } from '@/lib/dates/formatDate';
import { useIsClient } from '@/hooks/useIsClient';
import { TravelModeIcon } from '@/components/route/TravelModeSelector';
import { buildTripFairnessReport } from '@/lib/settlements/explainableFairness';
import MemberBalanceExplanationModal from '@/components/settlements/MemberBalanceExplanationModal';
import SmartBudgetPulseCard from './SmartBudgetPulseCard';

export default function TripOverviewDashboard({
  trip,
  stops = [],
  subLocations = [],
  legs = [],
  members = [],
  expenses = [],
  shares = [],
  currentUserId,
  isAdmin = false,
  onOpenBudgetModal = null,
  onNavigateTab,
  onFilterExpensesByLocation = null,
}) {
  const isClient = useIsClient();
  const [explainedUserId, setExplainedUserId] = useState(null);
  const formatShortDateTime = (isoString) =>
    formatIsoDateTime(isoString, { timeZone: isClient ? undefined : 'UTC' });

  const uniqueMembers = useMemo(() => {
    const byUser = new Map();
    for (const m of members) {
      const existing = byUser.get(m.user_id);
      if (!existing || (!m.left_at && existing.left_at)) {
        byUser.set(m.user_id, m);
      }
    }
    return [...byUser.values()];
  }, [members]);

  const activeMembers = useMemo(
    () => uniqueMembers.filter((m) => !m.left_at),
    [uniqueMembers]
  );

  const memberMap = useMemo(() => {
    const map = new Map();
    for (const m of members) {
      if (!map.has(m.user_id)) {
        const display =
          m.profile?.full_name?.trim() || m.profile?.email?.split('@')[0] || 'Member';
        map.set(m.user_id, { ...m, displayName: display });
      }
    }
    return map;
  }, [members]);

  const legByPair = useMemo(
    () => new Map(legs.map((l) => [`${l.from_stop_id}->${l.to_stop_id}`, l])),
    [legs]
  );

  const groupedByStop = useMemo(() => {
    const grouped = groupSubLocationsByParentAndDay(stops, subLocations);
    return new Map(grouped.map((g) => [g.stop.id, g]));
  }, [stops, subLocations]);

  const expenseSummary = useMemo(
    () => summarizeTripExpenses(expenses, shares, members),
    [expenses, shares, members]
  );

  const destinationSummary = useMemo(
    () =>
      summarizeExpensesByDestination({
        expenses,
        stops,
        legs,
        currency: trip.currency,
        includeEmptyStops: true,
      }),
    [expenses, stops, legs, trip.currency]
  );

  const stopTitleMap = useMemo(
    () => new Map(stops.map((s) => [s.id, s.title])),
    [stops]
  );

  const legLabelMap = useMemo(
    () => new Map(legs.map((l) => [l.id, formatRouteLegLabel(l, stopTitleMap)])),
    [legs, stopTitleMap]
  );

  const stopGroupMap = useMemo(
    () => new Map(destinationSummary.stopGroups.map((g) => [g.stopId, g])),
    [destinationSummary.stopGroups]
  );

  const legGroupMap = useMemo(
    () => new Map(destinationSummary.legGroups.map((g) => [g.routeLegId, g])),
    [destinationSummary.legGroups]
  );

  const memberNameMap = useMemo(() => {
    const map = new Map();
    for (const [uid, entry] of memberMap.entries()) {
      map.set(uid, entry.displayName);
    }
    return map;
  }, [memberMap]);

  const fairnessState = useMemo(() => {
    try {
      const report = buildTripFairnessReport(expenses, shares, members);
      return { report, plan: report.plan, error: '' };
    } catch (err) {
      return {
        report: null,
        plan: null,
        error: err?.message || 'Unable to compute settlement.',
      };
    }
  }, [expenses, shares, members]);

  const perActiveMemberPaise =
    activeMembers.length > 0
      ? Math.round(expenseSummary.totalTripPaise / activeMembers.length)
      : 0;

  const completion = useMemo(
    () => getTripCompletionState(trip, isClient ? new Date() : null),
    [trip, isClient]
  );

  const recentExpenses = expenses.slice(0, 5);
  const getName = (uid) => memberMap.get(uid)?.displayName || 'Member';
  const selectedBreakdown =
    explainedUserId && fairnessState.report
      ? fairnessState.report.breakdownByUserId.get(explainedUserId) || null
      : null;

  return (
    <div className="space-y-6">
      {/* Trip Wrapped Banner (featured when trip is completed) */}
      {completion.isCompleted && (
        <section className="flex flex-col gap-3 rounded-2xl border border-[#173D32] bg-[#173D32] px-5 py-4 text-white shadow-[0_6px_18px_rgba(23,61,50,0.1)] sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/10 text-[#EBA77E]">
              <Sparkles className="h-4 w-4" />
            </span>
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-widest text-[#EBA77E]">
                Trip Completed · Recap Ready
              </p>
              <p className="font-editorial text-xl text-white">
                Your Trip Wrapped is ready to view &amp; share
              </p>
              <p className="text-xs text-[#D5E4D4]">
                See total spend, top destination, individual contributions, day-wise highlights,
                and export a shareable PNG card.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigateTab('wrapped')}
            className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#EBA77E] px-4 py-2.5 text-xs font-bold text-[#173D32] transition hover:bg-[#E49668]"
          >
            <Award className="h-3.5 w-3.5" />
            Open Trip Wrapped
          </button>
        </section>
      )}

      {/* Compact Operational Highlights Strip */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-[#E4DED0] bg-white p-4 shadow-[0_2px_10px_rgba(23,61,50,0.03)]">
          <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-[#5A635E]">
            <span>Fixed / Pre-Booked</span>
            <Pin className="h-4 w-4 text-[#173D32]" />
          </div>
          <p className="mt-2 font-editorial text-2xl text-[#252B28] tabular-nums">
            {formatPaise(expenseSummary.totalFixedCostPaise, trip.currency)}
          </p>
          <p className="mt-0.5 text-xs text-[#5A635E]">Stays, transit & advance tickets</p>
        </div>

        <div className="rounded-2xl border border-[#E4DED0] bg-white p-4 shadow-[0_2px_10px_rgba(23,61,50,0.03)]">
          <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-[#5A635E]">
            <span>Avg per Member</span>
            <Users className="h-4 w-4 text-[#C76C41]" />
          </div>
          <p className="mt-2 font-editorial text-2xl text-[#252B28] tabular-nums">
            {formatPaise(perActiveMemberPaise, trip.currency)}
          </p>
          <p className="mt-0.5 text-xs text-[#5A635E]">
            Across {activeMembers.length} active {activeMembers.length === 1 ? 'member' : 'members'}
          </p>
        </div>

        <div className="flex flex-col justify-between rounded-2xl border border-[#E4DED0] bg-white p-4 shadow-[0_2px_10px_rgba(23,61,50,0.03)]">
          <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-[#5A635E]">
            <span>Settlement Transfers</span>
            <ArrowRightLeft className="h-4 w-4 text-[#173D32]" />
          </div>
          <div className="mt-2 flex items-baseline justify-between gap-2">
            <p className="font-editorial text-2xl text-[#252B28] tabular-nums">
              {fairnessState.plan?.transfers.length ?? 0}{' '}
              {(fairnessState.plan?.transfers.length ?? 0) === 1 ? 'Transfer' : 'Transfers'}
            </p>
            <button
              type="button"
              onClick={() => onNavigateTab('insights')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#173D32] hover:underline"
            >
              <BarChart2 className="h-3.5 w-3.5" />
              Insights
            </button>
          </div>
          <p className="mt-0.5 text-xs text-[#5A635E]">
            {legs.length} route {legs.length === 1 ? 'leg' : 'legs'} · {expenses.length} logged{' '}
            {expenses.length === 1 ? 'expense' : 'expenses'}
          </p>
        </div>
      </section>

      {/* Compact Smart Budget Pulse */}
      <SmartBudgetPulseCard
        budgetPaise={trip.budget_paise}
        expenses={expenses}
        currency={trip.currency}
        isAdmin={isAdmin}
        onEditBudget={onOpenBudgetModal}
        onOpenInsights={() => onNavigateTab('insights')}
        variant="compact"
      />

      {/* Route Timeline Preview & Individual Balances */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        {/* Route Timeline Preview */}
        <section className="flex flex-col rounded-2xl border border-[#E4DED0] bg-white p-5 shadow-[0_2px_10px_rgba(23,61,50,0.03)] sm:p-6">
          <div className="mb-4 flex items-center justify-between gap-2 border-b border-[#EFECE3] pb-3.5">
            <div>
              <h2 className="font-editorial flex items-center gap-2 text-xl text-[#252B28]">
                <Route className="h-4 w-4 text-[#173D32]" />
                Journey Timeline
              </h2>
              <p className="text-xs text-[#5A635E]">
                Primary destinations, nested sights, and travel modes
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('itinerary')}
              className="text-xs font-semibold text-[#173D32] hover:underline"
            >
              Open Itinerary →
            </button>
          </div>

          {stops.length === 0 ? (
            <div className="flex flex-1 flex-col items-center justify-center rounded-xl border border-dashed border-[#DFD8C8] bg-[#FCFBF7] p-8 text-center">
              <MapPin className="h-7 w-7 text-[#8E9690]" />
              <p className="mt-2 text-sm font-semibold text-[#252B28]">No destinations added yet</p>
              <button
                type="button"
                onClick={() => onNavigateTab('itinerary')}
                className="mt-3 rounded-xl bg-[#173D32] px-4 py-2 text-xs font-semibold text-white hover:bg-[#112E26]"
              >
                Plan Itinerary
              </button>
            </div>
          ) : (
            <ol className="space-y-2.5">
              {stops.map((stop, idx) => {
                const nextStop = idx < stops.length - 1 ? stops[idx + 1] : null;
                const leg = nextStop ? legByPair.get(`${stop.id}->${nextStop.id}`) : null;
                const modeMeta = leg ? getTravelModeMeta(leg.transport_mode) : null;
                const duration = formatDuration(stop.duration_minutes);
                const stopGroup = groupedByStop.get(stop.id);
                const nestedTotal = stopGroup?.totalCount || 0;
                const nestedDone = stopGroup?.completedCount || 0;
                const stopSpend = stopGroupMap.get(stop.id);
                const legSpend = leg ? legGroupMap.get(leg.id) : null;

                return (
                  <li key={stop.id}>
                    <div className="flex items-start gap-3 rounded-xl border border-[#E4DED0] bg-[#FCFBF7] px-3.5 py-3">
                      <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#173D32] text-[11px] font-bold text-white">
                        {idx + 1}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="truncate text-sm font-semibold text-[#252B28]">
                            {stop.title}
                          </span>
                          <div className="flex flex-wrap items-center gap-1.5">
                            {stopSpend && stopSpend.totalPaise > 0 && (
                              <span className="rounded-md bg-[#D5E4D4] px-2 py-0.5 text-[11px] font-semibold text-[#173D32] tabular-nums">
                                {stopSpend.formattedTotal}
                              </span>
                            )}
                            {nestedTotal > 0 && (
                              <span className="rounded-md bg-[#EFECE3] px-2 py-0.5 text-[11px] font-medium text-[#252B28]">
                                {nestedTotal} {nestedTotal === 1 ? 'place' : 'places'}
                                {nestedDone > 0 ? ` · ${nestedDone} visited` : ''}
                              </span>
                            )}
                            {duration && (
                              <span className="inline-flex items-center gap-1 rounded-md border border-[#E4DED0] bg-white px-2 py-0.5 text-[11px] text-[#5A635E]">
                                <Clock className="h-3 w-3 text-[#7A837E]" />
                                {duration}
                              </span>
                            )}
                          </div>
                        </div>

                        {(stop.arrival_at || stop.departure_at) && (
                          <p className="mt-1 text-[11px] text-[#5A635E]">
                            {stop.arrival_at ? `Arr ${formatShortDateTime(stop.arrival_at)}` : ''}
                            {stop.arrival_at && stop.departure_at ? ' · ' : ''}
                            {stop.departure_at ? `Dep ${formatShortDateTime(stop.departure_at)}` : ''}
                          </p>
                        )}

                        {stopGroup && stopGroup.days.length > 0 && (
                          <div className="mt-2 space-y-1 border-t border-[#E4DED0] pt-2">
                            {stopGroup.days.map((dayBucket) => (
                              <div key={dayBucket.dayNumber} className="text-[11px] text-[#5A635E]">
                                <span className="font-semibold text-[#252B28]">
                                  Day {dayBucket.dayNumber}:
                                </span>{' '}
                                {dayBucket.items.map((item, i) => (
                                  <span key={item.id}>
                                    {i > 0 ? ', ' : ''}
                                    <span
                                      className={item.is_completed ? 'line-through text-[#8E9690]' : ''}
                                    >
                                      {item.name}
                                    </span>
                                  </span>
                                ))}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>

                    {nextStop && (
                      <div className="my-1 ml-6 flex flex-wrap items-center gap-2 border-l-2 border-dashed border-[#B9D1B8] py-1.5 pl-4 text-[11px] text-[#5A635E]">
                        <span className="inline-flex items-center gap-1 rounded-md bg-[#EEF6EE] px-2 py-0.5 font-medium text-[#173D32]">
                          <TravelModeIcon mode={leg?.transport_mode} className="h-3 w-3" />
                          {modeMeta?.shortLabel || 'Car/Cab'}
                        </span>
                        <span className="truncate">to {nextStop.title}</span>
                        {legSpend && legSpend.totalPaise > 0 && (
                          <span className="rounded-md bg-[#FDF1EA] px-2 py-0.5 font-semibold text-[#8F431F] tabular-nums">
                            {legSpend.formattedTotal}
                          </span>
                        )}
                      </div>
                    )}
                  </li>
                );
              })}
            </ol>
          )}
        </section>

        {/* Balances & Settlement Summary */}
        <section className="flex flex-col rounded-2xl border border-[#E4DED0] bg-white p-5 shadow-[0_2px_10px_rgba(23,61,50,0.03)] sm:p-6">
          <div className="mb-4 flex items-center justify-between gap-2 border-b border-[#EFECE3] pb-3.5">
            <div>
              <h2 className="font-editorial flex items-center gap-2 text-xl text-[#252B28]">
                <ArrowRightLeft className="h-4 w-4 text-[#173D32]" />
                Balances & Settlements
              </h2>
              <p className="text-xs text-[#5A635E]">
                Click any member balance to inspect exact expense shares
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('balances')}
              className="text-xs font-semibold text-[#173D32] hover:underline"
            >
              Full Ledger →
            </button>
          </div>

          {fairnessState.error || !fairnessState.plan ? (
            <div className="rounded-xl border border-[#B43F2B]/25 bg-[#FFF7F5] p-4 text-xs text-[#8F2D1D]">
              {fairnessState.error || 'Could not compute balances.'}
            </div>
          ) : (
            <div className="space-y-4">
              <div className="space-y-2.5">
                {(fairnessState.report?.memberBreakdowns || []).map((bal) => {
                  const isPos = bal.netPaise > 0;
                  const isNeg = bal.netPaise < 0;

                  return (
                    <button
                      key={bal.user_id}
                      type="button"
                      onClick={() => setExplainedUserId(bal.user_id)}
                      className={`flex w-full items-center justify-between gap-2 rounded-xl border px-3.5 py-3 text-left transition ${
                        isPos
                          ? 'border-[#B9D1B8] bg-[#EEF6EE]/70 hover:bg-[#EEF6EE]'
                          : isNeg
                          ? 'border-[#EBA77E]/70 bg-[#FDF1EA]/70 hover:bg-[#FDF1EA]'
                          : 'border-[#E4DED0] bg-[#FCFBF7] hover:bg-[#F7F4EC]'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="truncate text-sm font-semibold text-[#252B28]">
                            {getName(bal.user_id)}
                            {bal.user_id === currentUserId && (
                              <span className="ml-1 text-xs font-normal text-[#5A635E]">
                                (You)
                              </span>
                            )}
                          </p>
                          <span
                            className={`rounded-md px-2 py-0.5 text-[10px] font-semibold ${
                              isPos
                                ? 'bg-[#D5E4D4] text-[#173D32]'
                                : isNeg
                                ? 'bg-[#F9E1D3] text-[#8F431F]'
                                : 'bg-[#EFECE3] text-[#5A635E]'
                            }`}
                          >
                            {bal.statusLabel}
                          </span>
                        </div>
                        <p className="mt-1 text-[11px] text-[#5A635E] tabular-nums">
                          Paid {formatPaise(bal.paidPaise, trip.currency)} · Consumed{' '}
                          {formatPaise(bal.consumedPaise, trip.currency)} ·{' '}
                          {bal.includedExpenses.length} included / {bal.excludedExpenses.length}{' '}
                          excluded
                        </p>
                      </div>
                      <span
                        className={`inline-flex shrink-0 items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-bold tabular-nums ${
                          isPos
                            ? 'bg-[#D5E4D4] text-[#173D32]'
                            : isNeg
                            ? 'bg-[#F9E1D3] text-[#8F431F]'
                            : 'bg-[#EFECE3] text-[#5A635E]'
                        }`}
                      >
                        {isPos ? '+' : ''}
                        {formatPaise(bal.netPaise, trip.currency)}
                        <Info className="h-3 w-3 opacity-70" />
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Settlement Transfers */}
              <div className="border-t border-[#EFECE3] pt-3.5">
                <p className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-[#5A635E]">
                  Suggested Transfers ({fairnessState.plan.transfers.length})
                </p>

                {fairnessState.plan.transfers.length === 0 ? (
                  <div className="flex items-center gap-2 rounded-xl bg-[#EEF6EE] px-3.5 py-2.5 text-xs font-medium text-[#173D32]">
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                    All settled up — no pending transfers.
                  </div>
                ) : (
                  <ul className="space-y-2">
                    {fairnessState.plan.transfers.map((t, idx) => (
                      <li
                        key={`${t.fromUserId}-${t.toUserId}-${idx}`}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E4DED0] bg-[#FCFBF7] px-3.5 py-2.5 text-xs"
                      >
                        <span className="flex items-center gap-1.5 font-medium text-[#252B28]">
                          <span className="font-semibold">{getName(t.fromUserId)}</span>
                          <ArrowRight className="h-3.5 w-3.5 text-[#173D32]" />
                          <span className="font-semibold">{getName(t.toUserId)}</span>
                        </span>
                        <span className="font-bold text-[#173D32] tabular-nums">
                          {formatPaise(t.amountPaise, trip.currency)}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Destination Snapshot */}
      {destinationSummary.destinationSummaryGroups.length > 0 && (
        <section className="rounded-2xl border border-[#E4DED0] bg-white p-5 shadow-[0_2px_10px_rgba(23,61,50,0.03)] sm:p-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-[#EFECE3] pb-3.5">
            <div>
              <h2 className="font-editorial flex items-center gap-2 text-xl text-[#252B28]">
                <MapPin className="h-4 w-4 text-[#173D32]" />
                Destination Spending Snapshot
              </h2>
              <p className="text-xs text-[#5A635E]">
                Expenditure across stops and travel legs
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('insights')}
              className="text-xs font-semibold text-[#173D32] hover:underline"
            >
              Deep Analytics →
            </button>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {destinationSummary.destinationSummaryGroups.slice(0, 6).map((group) => {
              const isMostExpensive =
                destinationSummary.mostExpensiveDestination?.key === group.key;
              const TagEl = onFilterExpensesByLocation && group.expenseCount > 0 ? 'button' : 'div';
              return (
                <TagEl
                  key={group.key}
                  {...(TagEl === 'button'
                    ? {
                        type: 'button',
                        onClick: () => onFilterExpensesByLocation(group.key),
                      }
                    : {})}
                  className={`rounded-xl border p-3.5 text-left transition ${
                    isMostExpensive
                      ? 'border-[#EBA77E] bg-[#FDF1EA]/55'
                      : 'border-[#E4DED0] bg-[#FCFBF7]'
                  } ${
                    TagEl === 'button' ? 'cursor-pointer hover:border-[#173D32]/50 hover:bg-white' : ''
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <p className="truncate text-sm font-semibold text-[#252B28]">
                          {group.title}
                        </p>
                        {isMostExpensive && (
                          <span className="rounded bg-[#F9E1D3] px-1.5 py-0.5 text-[10px] font-semibold text-[#8F431F]">
                            Highest
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-[#5A635E]">
                        {group.expenseCount} {group.expenseCount === 1 ? 'expense' : 'expenses'}
                        {TagEl === 'button' ? ' · Click to filter' : ''}
                      </p>
                    </div>
                    <span className="shrink-0 text-sm font-bold text-[#173D32] tabular-nums">
                      {group.formattedTotal}
                    </span>
                  </div>
                  <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-[#EFECE3]">
                    <div
                      className={`h-full rounded-full ${
                        isMostExpensive ? 'bg-[#C76C41]' : 'bg-[#173D32]'
                      }`}
                      style={{
                        width: `${group.totalPaise > 0 ? Math.max(group.percentageOfTrip, 3) : 0}%`,
                      }}
                    />
                  </div>
                </TagEl>
              );
            })}
          </div>
        </section>
      )}

      {/* Recent Expense History & Members */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <section className="rounded-2xl border border-[#E4DED0] bg-white p-5 shadow-[0_2px_10px_rgba(23,61,50,0.03)] sm:p-6 lg:col-span-2">
          <div className="mb-4 flex items-center justify-between gap-2 border-b border-[#EFECE3] pb-3.5">
            <div>
              <h2 className="font-editorial flex items-center gap-2 text-xl text-[#252B28]">
                <Receipt className="h-4 w-4 text-[#173D32]" />
                Recent Expenses
              </h2>
              <p className="text-xs text-[#5A635E]">Latest logged payments and splits</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('expenses')}
              className="text-xs font-semibold text-[#173D32] hover:underline"
            >
              View All ({expenses.length}) →
            </button>
          </div>

          {recentExpenses.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-[#DFD8C8] bg-[#FCFBF7] p-8 text-center">
              <Receipt className="h-7 w-7 text-[#8E9690]" />
              <p className="mt-2 text-sm font-semibold text-[#252B28]">No expenses logged yet</p>
              <button
                type="button"
                onClick={() => onNavigateTab('expenses')}
                className="mt-3 rounded-xl bg-[#173D32] px-4 py-2 text-xs font-semibold text-white hover:bg-[#112E26]"
              >
                Add First Expense
              </button>
            </div>
          ) : (
            <div className="divide-y divide-[#EFECE3]">
              {recentExpenses.map((exp) => {
                const catMeta = getExpenseCategoryMeta(exp.category);
                const linkedStop = exp.stop_id ? stopTitleMap.get(exp.stop_id) : null;
                const linkedLeg = exp.route_leg_id ? legLabelMap.get(exp.route_leg_id) : null;
                return (
                  <div
                    key={exp.id}
                    className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="truncate text-sm font-semibold text-[#252B28]">
                          {exp.title}
                        </span>
                        <span className="rounded-md bg-[#EFECE3] px-2 py-0.5 text-[11px] font-medium text-[#5A635E]">
                          {catMeta.label}
                        </span>
                        {linkedStop && (
                          <span className="inline-flex items-center gap-1 rounded-md bg-[#EEF6EE] px-2 py-0.5 text-[11px] font-medium text-[#173D32]">
                            <MapPin className="h-2.5 w-2.5" />
                            {linkedStop}
                          </span>
                        )}
                        {linkedLeg && (
                          <span className="inline-flex items-center gap-1 rounded-md bg-[#FDF1EA] px-2 py-0.5 text-[11px] font-medium text-[#8F431F]">
                            <Route className="h-2.5 w-2.5" />
                            {linkedLeg}
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-xs text-[#5A635E]">
                        Paid by {getName(exp.paid_by)} · {formatShortDateTime(exp.incurred_at)} ·{' '}
                        {exp.participant_ids?.length || 0} participants
                      </p>
                    </div>

                    <span className="shrink-0 text-sm font-bold text-[#252B28] tabular-nums">
                      {formatPaise(exp.amount_paise, exp.currency || trip.currency)}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section className="rounded-2xl border border-[#E4DED0] bg-white p-5 shadow-[0_2px_10px_rgba(23,61,50,0.03)] sm:p-6">
          <div className="mb-4 flex items-center justify-between gap-2 border-b border-[#EFECE3] pb-3.5">
            <div>
              <h2 className="font-editorial flex items-center gap-2 text-xl text-[#252B28]">
                <Users className="h-4 w-4 text-[#173D32]" />
                Travelers ({activeMembers.length})
              </h2>
              <p className="text-xs text-[#5A635E]">Roles & participation</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('members')}
              className="text-xs font-semibold text-[#173D32] hover:underline"
            >
              Manage →
            </button>
          </div>

          <ul className="space-y-2.5">
            {uniqueMembers.map((member) => {
              const name = getName(member.user_id);
              const isActive = !member.left_at;
              return (
                <li
                  key={member.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-[#E4DED0] bg-[#FCFBF7] px-3 py-2.5"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#D5E4D4] text-[11px] font-semibold text-[#173D32]">
                      {name.slice(0, 2).toUpperCase()}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-[#252B28]">
                        {name}
                        {member.user_id === currentUserId && (
                          <span className="ml-1 text-xs font-normal text-[#5A635E]">(You)</span>
                        )}
                      </p>
                      <p className="text-[11px] text-[#5A635E]">
                        {isActive ? 'Active member' : 'Left trip'}
                      </p>
                    </div>
                  </div>

                  <span
                    className={`inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                      member.role === 'admin'
                        ? 'bg-[#D5E4D4] text-[#173D32]'
                        : 'bg-[#EFECE3] text-[#5A635E]'
                    }`}
                  >
                    {member.role === 'admin' && <Shield className="h-3 w-3" />}
                    {member.role === 'admin' ? 'Admin' : 'Member'}
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      </div>

      {selectedBreakdown && (
        <MemberBalanceExplanationModal
          breakdown={selectedBreakdown}
          allBreakdowns={fairnessState.report?.memberBreakdowns || []}
          memberNameMap={memberNameMap}
          currency={trip.currency}
          currentUserId={currentUserId}
          onSelectUser={(uid) => setExplainedUserId(uid)}
          onClose={() => setExplainedUserId(null)}
        />
      )}
    </div>
  );
}
