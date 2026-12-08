'use client';

import { useMemo } from 'react';
import {
  ArrowRight,
  ArrowRightLeft,
  CheckCircle2,
  Clock,
  MapPin,
  Pin,
  Receipt,
  Route,
  Shield,
  Users,
  Wallet,
} from 'lucide-react';
import {
  formatPaise,
  getExpenseCategoryMeta,
  summarizeTripExpenses,
} from '@/lib/expenses/expenseCalculations';
import { formatDuration } from '@/lib/route/routePlanner';
import { getTravelModeMeta } from '@/lib/route/travelModes';
import { TravelModeIcon } from '@/components/route/TravelModeSelector';
import { buildTripSettlementPlan } from '@/lib/settlements/settlementEngine';
import ExpenditureCharts from './ExpenditureCharts';

function formatShortDateTime(isoString) {
  if (!isoString) return '';
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('en-IN', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(d);
}

export default function TripOverviewDashboard({
  trip,
  stops = [],
  legs = [],
  members = [],
  expenses = [],
  shares = [],
  currentUserId,
  onNavigateTab,
}) {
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

  const expenseSummary = useMemo(
    () => summarizeTripExpenses(expenses, shares, members),
    [expenses, shares, members]
  );

  const settlementState = useMemo(() => {
    try {
      return { plan: buildTripSettlementPlan(expenses, shares, members), error: '' };
    } catch (err) {
      return { plan: null, error: err?.message || 'Unable to compute settlement.' };
    }
  }, [expenses, shares, members]);

  const perActiveMemberPaise =
    activeMembers.length > 0
      ? Math.round(expenseSummary.totalTripPaise / activeMembers.length)
      : 0;

  const recentExpenses = expenses.slice(0, 5);
  const getName = (uid) => memberMap.get(uid)?.displayName || 'Member';

  return (
    <div className="space-y-6">
      {/* 1. Travel-Finance KPI Strip */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
          <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-slate-500">
            <span>Total Trip Spend</span>
            <Wallet className="h-4 w-4 text-teal-600" />
          </div>
          <p className="mt-2 text-2xl font-bold text-slate-900">
            {formatPaise(expenseSummary.totalTripPaise, trip.currency)}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Across {expenseSummary.expenseCount}{' '}
            {expenseSummary.expenseCount === 1 ? 'expense' : 'expenses'}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
          <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-slate-500">
            <span>Fixed / Advance</span>
            <Pin className="h-4 w-4 text-indigo-600" />
          </div>
          <p className="mt-2 text-2xl font-bold text-slate-900">
            {formatPaise(expenseSummary.totalFixedCostPaise, trip.currency)}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Pre-booked stays, travel & passes
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
          <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-slate-500">
            <span>Avg per Member</span>
            <Users className="h-4 w-4 text-amber-600" />
          </div>
          <p className="mt-2 text-2xl font-bold text-slate-900">
            {formatPaise(perActiveMemberPaise, trip.currency)}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {activeMembers.length} active {activeMembers.length === 1 ? 'member' : 'members'}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
          <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-slate-500">
            <span>Route & Settlements</span>
            <Route className="h-4 w-4 text-sky-600" />
          </div>
          <p className="mt-2 text-2xl font-bold text-slate-900">
            {stops.length} {stops.length === 1 ? 'Stop' : 'Stops'}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {legs.length} {legs.length === 1 ? 'leg' : 'legs'} ·{' '}
            {settlementState.plan?.transfers.length ?? 0} pending{' '}
            {(settlementState.plan?.transfers.length ?? 0) === 1 ? 'transfer' : 'transfers'}
          </p>
        </div>
      </section>

      {/* 2. Category-wise & Day-wise Expenditure Charts */}
      <ExpenditureCharts
        expenses={expenses}
        currency={trip.currency}
        onAddExpenseClick={() => onNavigateTab('expenses')}
      />

      {/* 3. Route Timeline & Individual Balances / Settlement Summary */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Route Timeline Preview */}
        <section className="flex flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
          <div className="mb-4 flex items-center justify-between gap-2">
            <div>
              <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
                <Route className="h-4 w-4 text-teal-600" />
                Route Timeline
              </h2>
              <p className="text-xs text-slate-500">
                Ordered stops and assigned travel modes
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('route')}
              className="text-xs font-semibold text-teal-700 hover:text-teal-800"
            >
              Manage Route →
            </button>
          </div>

          {stops.length === 0 ? (
            <div className="flex flex-1 flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50/60 p-8 text-center">
              <MapPin className="h-7 w-7 text-slate-400" />
              <p className="mt-2 text-sm font-semibold text-slate-700">No stops planned yet</p>
              <button
                type="button"
                onClick={() => onNavigateTab('route')}
                className="mt-3 rounded-lg bg-teal-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-700"
              >
                Plan Route
              </button>
            </div>
          ) : (
            <ol className="space-y-2">
              {stops.map((stop, idx) => {
                const nextStop = idx < stops.length - 1 ? stops[idx + 1] : null;
                const leg = nextStop ? legByPair.get(`${stop.id}->${nextStop.id}`) : null;
                const modeMeta = leg ? getTravelModeMeta(leg.transport_mode) : null;
                const duration = formatDuration(stop.duration_minutes);

                return (
                  <li key={stop.id}>
                    <div className="flex items-start gap-3 rounded-xl border border-slate-100 bg-slate-50/70 px-3.5 py-2.5">
                      <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-teal-600 text-[11px] font-bold text-white">
                        {idx + 1}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="truncate text-sm font-semibold text-slate-900">
                            {stop.title}
                          </span>
                          {duration && (
                            <span className="inline-flex items-center gap-1 rounded-md bg-white px-2 py-0.5 text-[11px] font-medium text-slate-600 ring-1 ring-slate-200">
                              <Clock className="h-3 w-3 text-slate-400" />
                              {duration}
                            </span>
                          )}
                        </div>
                        {(stop.arrival_at || stop.departure_at) && (
                          <p className="mt-0.5 text-[11px] text-slate-500">
                            {stop.arrival_at ? `Arr ${formatShortDateTime(stop.arrival_at)}` : ''}
                            {stop.arrival_at && stop.departure_at ? ' · ' : ''}
                            {stop.departure_at
                              ? `Dep ${formatShortDateTime(stop.departure_at)}`
                              : ''}
                          </p>
                        )}
                      </div>
                    </div>

                    {nextStop && (
                      <div className="my-1 ml-6 flex items-center gap-2 border-l-2 border-dashed border-teal-200 py-1 pl-4 text-[11px] text-slate-500">
                        <span className="inline-flex items-center gap-1 rounded-full bg-teal-50 px-2 py-0.5 font-medium text-teal-800">
                          <TravelModeIcon
                            mode={leg?.transport_mode}
                            className="h-3 w-3"
                          />
                          {modeMeta?.shortLabel || 'Car/Cab'}
                        </span>
                        <span className="truncate">to {nextStop.title}</span>
                      </div>
                    )}
                  </li>
                );
              })}
            </ol>
          )}
        </section>

        {/* Individual Balances & Settlement Summary */}
        <section className="flex flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
          <div className="mb-4 flex items-center justify-between gap-2">
            <div>
              <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
                <ArrowRightLeft className="h-4 w-4 text-teal-600" />
                Balances & Settlement Summary
              </h2>
              <p className="text-xs text-slate-500">
                Individual net balances and minimum transfers to settle
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('settle')}
              className="text-xs font-semibold text-teal-700 hover:text-teal-800"
            >
              Full Settlement →
            </button>
          </div>

          {settlementState.error || !settlementState.plan ? (
            <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-xs text-red-700">
              {settlementState.error || 'Could not compute balances.'}
            </div>
          ) : (
            <div className="space-y-4">
              {/* Individual Balances */}
              <div className="space-y-2">
                {settlementState.plan.balances.map((bal) => {
                  const isPos = bal.netPaise > 0;
                  const isNeg = bal.netPaise < 0;

                  return (
                    <div
                      key={bal.user_id}
                      className="flex items-center justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50/70 px-3.5 py-2"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-slate-900">
                          {getName(bal.user_id)}
                          {bal.user_id === currentUserId && (
                            <span className="ml-1 text-xs font-normal text-slate-500">
                              (You)
                            </span>
                          )}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          Paid {formatPaise(bal.paidPaise, trip.currency)} · Share{' '}
                          {formatPaise(bal.sharePaise, trip.currency)}
                        </p>
                      </div>
                      <span
                        className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-bold ${
                          isPos
                            ? 'bg-emerald-100 text-emerald-800'
                            : isNeg
                            ? 'bg-rose-100 text-rose-800'
                            : 'bg-slate-200 text-slate-700'
                        }`}
                      >
                        {isPos ? '+' : ''}
                        {formatPaise(bal.netPaise, trip.currency)}
                      </span>
                    </div>
                  );
                })}
              </div>

              {/* Settlement Transfers */}
              <div className="border-t border-slate-100 pt-3">
                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Who Pays Whom ({settlementState.plan.transfers.length})
                </p>

                {settlementState.plan.transfers.length === 0 ? (
                  <div className="flex items-center gap-2 rounded-xl bg-emerald-50/70 px-3.5 py-2.5 text-xs font-medium text-emerald-800">
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                    All settled up — no transfers required.
                  </div>
                ) : (
                  <ul className="space-y-2">
                    {settlementState.plan.transfers.map((t, idx) => (
                      <li
                        key={`${t.fromUserId}-${t.toUserId}-${idx}`}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-teal-100 bg-teal-50/40 px-3.5 py-2 text-xs"
                      >
                        <span className="flex items-center gap-1.5 font-medium text-slate-800">
                          <span className="font-bold text-slate-900">
                            {getName(t.fromUserId)}
                          </span>
                          <ArrowRight className="h-3.5 w-3.5 text-teal-600" />
                          <span className="font-bold text-slate-900">
                            {getName(t.toUserId)}
                          </span>
                        </span>
                        <span className="font-bold text-teal-700">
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

      {/* 4. Recent Expense History & Members List */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Expense History */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs lg:col-span-2">
          <div className="mb-4 flex items-center justify-between gap-2">
            <div>
              <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
                <Receipt className="h-4 w-4 text-teal-600" />
                Recent Expense History
              </h2>
              <p className="text-xs text-slate-500">
                Latest logged expenses and split details
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('expenses')}
              className="text-xs font-semibold text-teal-700 hover:text-teal-800"
            >
              View All ({expenses.length}) →
            </button>
          </div>

          {recentExpenses.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50/60 p-8 text-center">
              <Receipt className="h-7 w-7 text-slate-400" />
              <p className="mt-2 text-sm font-semibold text-slate-700">No expenses logged yet</p>
              <button
                type="button"
                onClick={() => onNavigateTab('expenses')}
                className="mt-3 rounded-lg bg-teal-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-700"
              >
                Add First Expense
              </button>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {recentExpenses.map((exp) => {
                const catMeta = getExpenseCategoryMeta(exp.category);
                return (
                  <div
                    key={exp.id}
                    className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="truncate text-sm font-semibold text-slate-900">
                          {exp.title}
                        </span>
                        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                          {catMeta.label}
                        </span>
                        {exp.is_fixed_cost && (
                          <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-indigo-700">
                            Fixed
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-xs text-slate-500">
                        Paid by {getName(exp.paid_by)} · {formatShortDateTime(exp.incurred_at)} ·{' '}
                        {exp.participant_ids?.length || 0} participants
                      </p>
                    </div>

                    <span className="shrink-0 text-sm font-bold text-slate-900">
                      {formatPaise(exp.amount_paise, exp.currency || trip.currency)}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Members List */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
          <div className="mb-4 flex items-center justify-between gap-2">
            <div>
              <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
                <Users className="h-4 w-4 text-teal-600" />
                Members ({activeMembers.length})
              </h2>
              <p className="text-xs text-slate-500">Trip roles & status</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('members')}
              className="text-xs font-semibold text-teal-700 hover:text-teal-800"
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
                  className="flex items-center justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50/70 px-3 py-2"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-slate-900">
                      {name}
                      {member.user_id === currentUserId && (
                        <span className="ml-1 text-xs font-normal text-slate-500">(You)</span>
                      )}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {isActive ? 'Active member' : 'Left trip'}
                    </p>
                  </div>

                  <span
                    className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                      member.role === 'admin'
                        ? 'bg-teal-50 text-teal-800'
                        : 'bg-slate-200/70 text-slate-700'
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
    </div>
  );
}
