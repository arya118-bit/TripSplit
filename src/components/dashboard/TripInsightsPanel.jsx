'use client';

import { useMemo, useState } from 'react';
import {
  Compass,
  Info,
  MapPin,
  Pencil,
  Receipt,
  TrendingUp,
  Users,
  Wallet,
} from 'lucide-react';
import { formatPaise, summarizeTripExpenses } from '@/lib/expenses/expenseCalculations';
import { summarizeExpensesByDestination } from '@/lib/expenses/destinationSummary';
import { buildTripFairnessReport } from '@/lib/settlements/explainableFairness';
import { TravelModeIcon } from '@/components/route/TravelModeSelector';
import MemberBalanceExplanationModal from '@/components/settlements/MemberBalanceExplanationModal';
import ExpenditureCharts from './ExpenditureCharts';

export default function TripInsightsPanel({
  trip,
  stops = [],
  subLocations = [],
  legs = [],
  members = [],
  expenses = [],
  shares = [],
  currentUserId,
  isAdmin = false,
  onOpenBudgetModal,
  onNavigateTab,
}) {
  const [explainedUserId, setExplainedUserId] = useState(null);

  const memberNameMap = useMemo(() => {
    const map = new Map();
    for (const m of members) {
      if (!map.has(m.user_id)) {
        const display =
          m.profile?.full_name?.trim() || m.profile?.email?.split('@')[0] || 'Member';
        map.set(m.user_id, display);
      }
    }
    return map;
  }, [members]);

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

  const fairnessReport = useMemo(() => {
    try {
      return buildTripFairnessReport(expenses, shares, members);
    } catch {
      return null;
    }
  }, [expenses, shares, members]);

  const estimatedItineraryCostPaise = useMemo(
    () =>
      subLocations.reduce((sum, s) => {
        const val = Number(s.estimated_cost);
        return Number.isFinite(val) && val > 0 ? sum + Math.round(val * 100) : sum;
      }, 0),
    [subLocations]
  );

  const hasBudget = Number.isInteger(trip.budget_paise) && trip.budget_paise > 0;
  const totalSpent = expenseSummary.totalTripPaise;
  const remainingBudget = hasBudget ? trip.budget_paise - totalSpent : null;
  const budgetUtilisationPct = hasBudget
    ? Math.round((totalSpent / trip.budget_paise) * 1000) / 10
    : 0;
  const cappedPct = Math.min(100, Math.max(0, budgetUtilisationPct));
  const isOverBudget = hasBudget && totalSpent > trip.budget_paise;

  const maxMemberMagnitude = useMemo(() => {
    if (!fairnessReport?.memberBreakdowns?.length) return 1;
    return Math.max(
      1,
      ...fairnessReport.memberBreakdowns.map((b) =>
        Math.max(b.paidPaise || 0, b.consumedPaise || 0)
      )
    );
  }, [fairnessReport]);

  const selectedBreakdown =
    explainedUserId && fairnessReport
      ? fairnessReport.breakdownByUserId.get(explainedUserId) || null
      : null;

  return (
    <div className="space-y-6">
      {/* Budget Utilisation & Itinerary Cost Overview */}
      <section className="rounded-2xl border border-[#E4DED0] bg-white p-5 shadow-[0_2px_10px_rgba(23,61,50,0.03)] sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-[#5A635E]">
              Financial Health
            </p>
            <h2 className="font-editorial mt-1 flex items-center gap-2 text-2xl text-[#252B28]">
              <Wallet className="h-5 w-5 text-[#173D32]" />
              Budget Utilisation & Pace
            </h2>
          </div>

          {isAdmin && onOpenBudgetModal && (
            <button
              type="button"
              onClick={onOpenBudgetModal}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#DFD8C8] bg-[#FCFBF7] px-3.5 py-2 text-xs font-semibold text-[#173D32] transition hover:bg-[#D5E4D4]/50"
            >
              <Pencil className="h-3.5 w-3.5" />
              {hasBudget ? 'Adjust Trip Budget' : 'Set Trip Budget'}
            </button>
          )}
        </div>

        {hasBudget ? (
          <div className="mt-5 space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div className="rounded-xl border border-[#E4DED0] bg-[#FCFBF7] p-4">
                <p className="text-xs font-medium text-[#5A635E]">Total Trip Budget</p>
                <p className="mt-1 font-editorial text-2xl text-[#252B28] tabular-nums">
                  {formatPaise(trip.budget_paise, trip.currency)}
                </p>
              </div>
              <div className="rounded-xl border border-[#E4DED0] bg-[#FCFBF7] p-4">
                <p className="text-xs font-medium text-[#5A635E]">Spent to Date</p>
                <p className="mt-1 font-editorial text-2xl text-[#173D32] tabular-nums">
                  {formatPaise(totalSpent, trip.currency)}
                </p>
                <p className="mt-0.5 text-xs text-[#5A635E] tabular-nums">
                  {budgetUtilisationPct}% of budget used
                </p>
              </div>
              <div
                className={`rounded-xl border p-4 ${
                  isOverBudget
                    ? 'border-[#EBA77E] bg-[#FDF1EA]'
                    : 'border-[#B9D1B8] bg-[#EEF6EE]'
                }`}
              >
                <p
                  className={`text-xs font-medium ${
                    isOverBudget ? 'text-[#8F431F]' : 'text-[#173D32]'
                  }`}
                >
                  {isOverBudget ? 'Over Budget By' : 'Remaining Budget'}
                </p>
                <p
                  className={`mt-1 font-editorial text-2xl tabular-nums ${
                    isOverBudget ? 'text-[#8F431F]' : 'text-[#173D32]'
                  }`}
                >
                  {formatPaise(Math.abs(remainingBudget), trip.currency)}
                </p>
                <p className="mt-0.5 text-xs text-[#5A635E]">
                  {isOverBudget ? 'Exceeds planned cap' : 'Available within budget'}
                </p>
              </div>
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between text-xs">
                <span className="font-medium text-[#5A635E]">Utilisation Progress</span>
                <span
                  className={`font-semibold tabular-nums ${
                    isOverBudget ? 'text-[#B43F2B]' : 'text-[#173D32]'
                  }`}
                >
                  {budgetUtilisationPct}%
                </span>
              </div>
              <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#EFECE3]">
                <div
                  className={`h-full rounded-full transition-all duration-500 ${
                    isOverBudget ? 'bg-[#D97248]' : 'bg-[#173D32]'
                  }`}
                  style={{ width: `${cappedPct}%` }}
                />
              </div>
            </div>
          </div>
        ) : (
          <div className="mt-4 grid grid-cols-1 gap-4 rounded-xl border border-dashed border-[#DFD8C8] bg-[#FCFBF7] p-5 sm:grid-cols-3 sm:items-center">
            <div className="sm:col-span-2">
              <p className="text-sm font-semibold text-[#252B28]">No trip budget set yet</p>
              <p className="mt-0.5 text-xs leading-relaxed text-[#5A635E]">
                {isAdmin
                  ? 'Set a target budget to monitor real-time utilisation, remaining allowance, and overspending across your group.'
                  : 'A trip admin can set a budget cap to track remaining allowance here.'}
              </p>
            </div>
            <div className="text-left sm:text-right">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#5A635E]">
                Planned Sights Est.
              </p>
              <p className="mt-0.5 font-editorial text-xl text-[#252B28] tabular-nums">
                {formatPaise(estimatedItineraryCostPaise, trip.currency)}
              </p>
            </div>
          </div>
        )}

        {hasBudget && estimatedItineraryCostPaise > 0 && (
          <p className="mt-3 flex items-center gap-1.5 text-xs text-[#5A635E]">
            <Compass className="h-3.5 w-3.5 text-[#173D32]" />
            Planned sightseeing estimates total{' '}
            <span className="font-semibold text-[#252B28] tabular-nums">
              {formatPaise(estimatedItineraryCostPaise, trip.currency)}
            </span>{' '}
            across {subLocations.length} itinerary places.
          </p>
        )}
      </section>

      {/* Category-wise & Day-wise Expenditure Charts */}
      <ExpenditureCharts
        expenses={expenses}
        currency={trip.currency}
        onAddExpenseClick={onNavigateTab ? () => onNavigateTab('expenses') : undefined}
      />

      {/* Individual Spending Comparison */}
      <section className="rounded-2xl border border-[#E4DED0] bg-white p-5 shadow-[0_2px_10px_rgba(23,61,50,0.03)] sm:p-6">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-editorial flex items-center gap-2 text-xl text-[#252B28]">
              <Users className="h-4 w-4 text-[#173D32]" />
              Individual Spending Comparison
            </h2>
            <p className="mt-0.5 text-xs text-[#5A635E]">
              Compare what each member paid up front against their actual share consumed. Click any
              member for full breakdown.
            </p>
          </div>
          <div className="flex items-center gap-4 text-[11px] font-medium text-[#5A635E]">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-xs bg-[#173D32]" />
              Paid
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-xs bg-[#EBA77E]" />
              Consumed Share
            </span>
          </div>
        </div>

        {!fairnessReport?.memberBreakdowns?.length ? (
          <div className="rounded-xl border border-dashed border-[#DFD8C8] bg-[#FCFBF7] p-8 text-center text-xs text-[#5A635E]">
            Add members and log expenses to see individual spending comparisons.
          </div>
        ) : (
          <div className="space-y-3">
            {fairnessReport.memberBreakdowns.map((row) => {
              const name = memberNameMap.get(row.user_id) || 'Member';
              const paidPct = Math.round((row.paidPaise / maxMemberMagnitude) * 100);
              const consumedPct = Math.round((row.consumedPaise / maxMemberMagnitude) * 100);
              const isPos = row.netPaise > 0;
              const isNeg = row.netPaise < 0;

              return (
                <button
                  key={row.user_id}
                  type="button"
                  onClick={() => setExplainedUserId(row.user_id)}
                  className="w-full rounded-xl border border-[#E4DED0] bg-[#FCFBF7] p-4 text-left transition hover:border-[#173D32]/35 hover:bg-white"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#173D32] text-xs font-semibold text-white">
                        {name.slice(0, 2).toUpperCase()}
                      </span>
                      <div>
                        <p className="text-sm font-semibold text-[#252B28]">
                          {name}
                          {row.user_id === currentUserId && (
                            <span className="ml-1.5 text-xs font-normal text-[#5A635E]">(You)</span>
                          )}
                        </p>
                        <p className="text-[11px] text-[#5A635E]">{row.statusLabel}</p>
                      </div>
                    </div>

                    <span
                      className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold tabular-nums ${
                        isPos
                          ? 'bg-[#D5E4D4] text-[#173D32]'
                          : isNeg
                          ? 'bg-[#FDF1EA] text-[#8F431F]'
                          : 'bg-[#EFECE3] text-[#5A635E]'
                      }`}
                    >
                      {isPos ? '+' : ''}
                      {formatPaise(row.netPaise, trip.currency)}
                      <Info className="h-3 w-3 opacity-70" />
                    </span>
                  </div>

                  <div className="mt-3 space-y-2">
                    <div className="flex items-center gap-3 text-xs">
                      <span className="w-20 shrink-0 text-[#5A635E]">Paid</span>
                      <div className="h-2 flex-1 overflow-hidden rounded-full bg-[#EFECE3]">
                        <div
                          className="h-full rounded-full bg-[#173D32]"
                          style={{ width: `${row.paidPaise > 0 ? Math.max(paidPct, 3) : 0}%` }}
                        />
                      </div>
                      <span className="w-24 shrink-0 text-right font-semibold text-[#252B28] tabular-nums">
                        {formatPaise(row.paidPaise, trip.currency)}
                      </span>
                    </div>

                    <div className="flex items-center gap-3 text-xs">
                      <span className="w-20 shrink-0 text-[#5A635E]">Consumed</span>
                      <div className="h-2 flex-1 overflow-hidden rounded-full bg-[#EFECE3]">
                        <div
                          className="h-full rounded-full bg-[#EBA77E]"
                          style={{
                            width: `${row.consumedPaise > 0 ? Math.max(consumedPct, 3) : 0}%`,
                          }}
                        />
                      </div>
                      <span className="w-24 shrink-0 text-right font-semibold text-[#252B28] tabular-nums">
                        {formatPaise(row.consumedPaise, trip.currency)}
                      </span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* Destination-wise Expenditure Breakdown */}
      <section className="rounded-2xl border border-[#E4DED0] bg-white p-5 shadow-[0_2px_10px_rgba(23,61,50,0.03)] sm:p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-editorial flex items-center gap-2 text-xl text-[#252B28]">
              <MapPin className="h-4 w-4 text-[#173D32]" />
              Destination-Wise Expenditure
            </h2>
            <p className="mt-0.5 text-xs text-[#5A635E]">
              Spending distribution across primary route stops, transit legs, and unassigned items
            </p>
          </div>
          {onNavigateTab && (
            <button
              type="button"
              onClick={() => onNavigateTab('expenses')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#173D32] hover:underline"
            >
              <TrendingUp className="h-3.5 w-3.5" />
              Open Expenses →
            </button>
          )}
        </div>

        <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="rounded-xl border border-[#B9D1B8] bg-[#EEF6EE] px-4 py-3">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#173D32]">
              Destination Stops
            </p>
            <p className="mt-1 font-editorial text-xl text-[#252B28] tabular-nums">
              {formatPaise(destinationSummary.stopTripPaise, trip.currency)}
            </p>
          </div>
          <div className="rounded-xl border border-[#EBA77E]/60 bg-[#FDF1EA] px-4 py-3">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#8F431F]">
              Travel Legs
            </p>
            <p className="mt-1 font-editorial text-xl text-[#252B28] tabular-nums">
              {formatPaise(destinationSummary.legTripPaise, trip.currency)}
            </p>
          </div>
          <div className="rounded-xl border border-[#E4DED0] bg-[#FCFBF7] px-4 py-3">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#5A635E]">
              General / Unassigned
            </p>
            <p className="mt-1 font-editorial text-xl text-[#252B28] tabular-nums">
              {formatPaise(destinationSummary.unassignedTripPaise, trip.currency)}
            </p>
          </div>
        </div>

        {destinationSummary.destinationSummaryGroups.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[#DFD8C8] bg-[#FCFBF7] p-8 text-center text-xs text-[#5A635E]">
            Plan stops or log expenses to inspect destination-level expenditure.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
            {destinationSummary.destinationSummaryGroups.map((group) => (
              <div
                key={group.key}
                className="flex flex-col justify-between rounded-xl border border-[#E4DED0] bg-[#FCFBF7] p-4"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-start gap-2.5">
                      {group.type === 'stop' ? (
                        <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#173D32] text-[11px] font-bold text-white">
                          {group.stopOrder + 1}
                        </span>
                      ) : group.type === 'leg' ? (
                        <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#FDF1EA] text-[#8F431F]">
                          <TravelModeIcon mode={group.transportMode} className="h-3.5 w-3.5" />
                        </span>
                      ) : (
                        <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#EFECE3] text-[#5A635E]">
                          <Receipt className="h-3.5 w-3.5" />
                        </span>
                      )}

                      <div className="min-w-0">
                        <h3 className="truncate text-sm font-semibold text-[#252B28]">
                          {group.title}
                        </h3>
                        <p className="truncate text-[11px] text-[#5A635E]">
                          {group.subtitle} · {group.expenseCount}{' '}
                          {group.expenseCount === 1 ? 'expense' : 'expenses'}
                        </p>
                      </div>
                    </div>

                    <div className="shrink-0 text-right tabular-nums">
                      <p className="text-sm font-bold text-[#252B28]">{group.formattedTotal}</p>
                      <p className="text-[11px] text-[#5A635E]">{group.percentageOfTrip}% of trip</p>
                    </div>
                  </div>

                  <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-[#EFECE3]">
                    <div
                      className={`h-full rounded-full ${
                        group.type === 'stop'
                          ? 'bg-[#173D32]'
                          : group.type === 'leg'
                          ? 'bg-[#EBA77E]'
                          : 'bg-[#6E7772]'
                      }`}
                      style={{
                        width: `${group.totalPaise > 0 ? Math.max(group.percentageOfTrip, 2) : 0}%`,
                      }}
                    />
                  </div>
                </div>

                {group.categoryBreakdown.length > 0 ? (
                  <div className="mt-3 flex flex-wrap gap-1.5 border-t border-[#E4DED0] pt-2.5">
                    {group.categoryBreakdown.map((cat) => (
                      <span
                        key={cat.category}
                        className="inline-flex items-center gap-1.5 rounded-md border border-[#E4DED0] bg-white px-2 py-0.5 text-[11px] text-[#5A635E]"
                      >
                        <span
                          className="h-1.5 w-1.5 rounded-full"
                          style={{ backgroundColor: cat.color }}
                        />
                        <span className="font-medium text-[#252B28]">{cat.label}</span>
                        <span className="font-semibold text-[#173D32] tabular-nums">
                          {cat.formatted}
                        </span>
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="mt-3 border-t border-[#E4DED0] pt-2 text-[11px] text-[#8E9690]">
                    No expenses linked to this destination yet
                  </p>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {selectedBreakdown && (
        <MemberBalanceExplanationModal
          breakdown={selectedBreakdown}
          allBreakdowns={fairnessReport?.memberBreakdowns || []}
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
