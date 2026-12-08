'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  Info,
  Layers,
  List,
  MapPin,
  Pin,
  Plus,
  Receipt,
  Route,
  Users,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import {
  createExpenseWithShares,
  deleteExpenseById,
  fetchTripExpensesAndShares,
  updateExpenseWithShares,
} from '@/lib/supabase/expenses';
import {
  EXPENSE_CATEGORIES,
  formatPaise,
  summarizeTripExpenses,
} from '@/lib/expenses/expenseCalculations';
import { detectCrossedBudgetThreshold } from '@/lib/expenses/budgetPulse';
import { CATEGORY_COLORS } from '@/lib/expenses/expenseCharts';
import {
  formatRouteLegLabel,
  resolveExpenseGroupKey,
  summarizeExpensesByDestination,
} from '@/lib/expenses/destinationSummary';
import { TravelModeIcon } from '@/components/route/TravelModeSelector';
import { buildTripFairnessReport } from '@/lib/settlements/explainableFairness';
import { useToast } from '@/components/ui/ToastProvider';
import MemberBalanceExplanationModal from '@/components/settlements/MemberBalanceExplanationModal';
import SmartBudgetPulseCard from '@/components/dashboard/SmartBudgetPulseCard';
import ExpenseCard from './ExpenseCard';
import ExpenseFormModal from './ExpenseFormModal';

export default function ExpenseTracker({
  trip,
  members = [],
  stops = [],
  legs = [],
  expenses = [],
  shares = [],
  currentUserId,
  isAdmin = false,
  onExpensesUpdated,
  initialLocationFilter = 'all',
  onLocationFilterConsumed = null,
  onOpenBudgetModal = null,
  onOpenInsights = null,
  customHandlers = null,
}) {
  const toast = useToast();
  const [filterCategory, setFilterCategory] = useState('all');
  const [filterLocation, setFilterLocation] = useState(initialLocationFilter || 'all');
  const [prevInitialLocationFilter, setPrevInitialLocationFilter] = useState(
    initialLocationFilter || 'all'
  );
  const [filterParticipant, setFilterParticipant] = useState('all');
  const [filterFromDate, setFilterFromDate] = useState('');
  const [filterToDate, setFilterToDate] = useState('');
  const [onlyFixedCosts, setOnlyFixedCosts] = useState(false);
  const [viewMode, setViewMode] = useState('grouped');
  const [modalState, setModalState] = useState(null);
  const [explainedUserId, setExplainedUserId] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const normalizedIncomingFilter = initialLocationFilter || 'all';
  if (normalizedIncomingFilter !== prevInitialLocationFilter) {
    setPrevInitialLocationFilter(normalizedIncomingFilter);
    if (normalizedIncomingFilter !== 'all') {
      setFilterLocation(normalizedIncomingFilter);
      setViewMode('grouped');
    }
  }

  useEffect(() => {
    if (normalizedIncomingFilter !== 'all' && onLocationFilterConsumed) {
      onLocationFilterConsumed();
    }
  }, [normalizedIncomingFilter, onLocationFilterConsumed]);

  const orderedStops = useMemo(
    () => [...stops].sort((a, b) => (a.stop_order ?? 0) - (b.stop_order ?? 0)),
    [stops]
  );

  const orderedLegs = useMemo(
    () => [...legs].sort((a, b) => (a.leg_order ?? 0) - (b.leg_order ?? 0)),
    [legs]
  );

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

  const memberNameMap = useMemo(() => {
    const map = new Map();
    for (const m of members) {
      const display =
        m.profile?.full_name?.trim() || m.profile?.email?.split('@')[0] || 'Member';
      map.set(m.user_id, display);
    }
    return map;
  }, [members]);

  const stopMap = useMemo(
    () => new Map(orderedStops.map((s) => [s.id, s])),
    [orderedStops]
  );

  const stopTitleMap = useMemo(
    () => new Map(orderedStops.map((s) => [s.id, s.title])),
    [orderedStops]
  );

  const legMap = useMemo(
    () => new Map(orderedLegs.map((l) => [l.id, l])),
    [orderedLegs]
  );

  const legLabelMap = useMemo(
    () =>
      new Map(orderedLegs.map((l) => [l.id, formatRouteLegLabel(l, stopTitleMap)])),
    [orderedLegs, stopTitleMap]
  );

  const sharesByExpenseId = useMemo(() => {
    const map = new Map();
    for (const share of shares) {
      const list = map.get(share.expense_id) || [];
      list.push(share);
      map.set(share.expense_id, list);
    }
    return map;
  }, [shares]);

  const summary = useMemo(
    () => summarizeTripExpenses(expenses, shares, members),
    [expenses, shares, members]
  );

  const categoryTotals = useMemo(() => {
    const map = new Map();
    for (const cat of EXPENSE_CATEGORIES) {
      map.set(cat.value, { ...cat, amountPaise: 0, count: 0 });
    }
    for (const exp of expenses) {
      const key = map.has(exp.category) ? exp.category : 'other';
      const entry = map.get(key);
      entry.amountPaise += Number(exp.amount_paise || 0);
      entry.count += 1;
    }
    return [...map.values()];
  }, [expenses]);

  const fairnessReport = useMemo(() => {
    try {
      return buildTripFairnessReport(expenses, shares, members);
    } catch {
      return null;
    }
  }, [expenses, shares, members]);

  const selectedBreakdown =
    explainedUserId && fairnessReport
      ? fairnessReport.breakdownByUserId.get(explainedUserId) || null
      : null;

  const filteredExpenses = useMemo(
    () =>
      expenses.filter((exp) => {
        if (onlyFixedCosts && !exp.is_fixed_cost) return false;
        if (filterCategory !== 'all' && exp.category !== filterCategory) return false;
        if (filterLocation !== 'all') {
          const groupKey = resolveExpenseGroupKey(exp, stopMap, legMap);
          if (groupKey !== filterLocation) return false;
        }
        if (filterParticipant !== 'all') {
          const expShares = sharesByExpenseId.get(exp.id) || [];
          const involved =
            exp.paid_by === filterParticipant ||
            expShares.some((s) => s.user_id === filterParticipant) ||
            (exp.participant_ids || []).includes(filterParticipant);
          if (!involved) return false;
        }
        if (filterFromDate || filterToDate) {
          const dayKey = String(exp.incurred_at || exp.created_at || '').slice(0, 10);
          if (filterFromDate && dayKey < filterFromDate) return false;
          if (filterToDate && dayKey > filterToDate) return false;
        }
        return true;
      }),
    [
      expenses,
      filterCategory,
      filterLocation,
      filterParticipant,
      filterFromDate,
      filterToDate,
      onlyFixedCosts,
      stopMap,
      legMap,
      sharesByExpenseId,
    ]
  );

  const hasActiveFilters =
    filterCategory !== 'all' ||
    filterLocation !== 'all' ||
    filterParticipant !== 'all' ||
    Boolean(filterFromDate) ||
    Boolean(filterToDate) ||
    onlyFixedCosts;

  const groupedSummary = useMemo(
    () =>
      summarizeExpensesByDestination({
        expenses: filteredExpenses,
        stops: orderedStops,
        legs: orderedLegs,
        currency: trip.currency,
        includeEmptyStops: false,
      }),
    [filteredExpenses, orderedStops, orderedLegs, trip.currency]
  );

  async function refreshFromDb() {
    const supabase = createClient();
    const fresh = await fetchTripExpensesAndShares(supabase, trip.id);
    onExpensesUpdated(fresh.expenses, fresh.shares);
  }

  function notifyBudgetThresholdIfCrossed(previousSpentPaise, nextSpentPaise) {
    const crossed = detectCrossedBudgetThreshold({
      previousSpentPaise,
      nextSpentPaise,
      budgetPaise: trip.budget_paise,
      currency: trip.currency,
    });
    if (!crossed) return;
    if (crossed.exceeded || crossed.threshold >= 90) {
      toast.error(crossed.exceeded ? 'Budget exceeded' : `${crossed.threshold}% budget alert`, crossed.message);
    } else {
      toast.info(`${crossed.threshold}% budget alert`, crossed.message);
    }
  }

  async function handleSaveExpense(payload) {
    const previousSpentPaise = summary.totalTripPaise;
    const prevItemPaise =
      modalState.mode === 'edit' ? Number(modalState.expense?.amount_paise || 0) : 0;
    const expectedNextSpentPaise =
      previousSpentPaise - prevItemPaise + Number(payload.amountPaise || 0);

    setError('');
    setBusy(true);

    try {
      if (customHandlers?.onSaveExpense) {
        await customHandlers.onSaveExpense({
          mode: modalState.mode,
          expense: modalState.expense || null,
          payload,
        });
        toast.success(
          modalState.mode === 'edit' ? 'Demo expense updated' : 'Demo expense added',
          payload.title
        );
        notifyBudgetThresholdIfCrossed(previousSpentPaise, expectedNextSpentPaise);
        return;
      }

      const supabase = createClient();
      if (modalState.mode === 'edit') {
        await updateExpenseWithShares(supabase, {
          expenseId: modalState.expense.id,
          expectedUpdatedAt: modalState.expense.updated_at || null,
          ...payload,
        });
        toast.success('Expense updated', payload.title);
      } else {
        await createExpenseWithShares(supabase, {
          tripId: trip.id,
          currency: trip.currency,
          ...payload,
        });
        toast.success('Expense added', payload.title);
      }
      await refreshFromDb();
      notifyBudgetThresholdIfCrossed(previousSpentPaise, expectedNextSpentPaise);
    } catch (err) {
      if (err?.code === 'CONCURRENT_MODIFICATION' && !customHandlers) {
        await refreshFromDb().catch(() => {});
      }
      throw err;
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteExpense(expense) {
    setError('');
    setBusy(true);

    try {
      if (customHandlers?.onDeleteExpense) {
        await customHandlers.onDeleteExpense(expense);
        toast.info('Demo expense deleted', expense.title);
        return;
      }
      const supabase = createClient();
      await deleteExpenseById(supabase, expense.id);
      await refreshFromDb();
      toast.info('Expense deleted', expense.title);
    } catch (err) {
      setError(err?.message || 'Failed to delete expense.');
    } finally {
      setBusy(false);
    }
  }

  function resetAllFilters() {
    setFilterCategory('all');
    setFilterLocation('all');
    setFilterParticipant('all');
    setFilterFromDate('');
    setFilterToDate('');
    setOnlyFixedCosts(false);
  }

  function renderExpenseCard(expense) {
    const canEdit =
      isAdmin ||
      expense.created_by === currentUserId ||
      expense.paid_by === currentUserId;
    const canDelete = isAdmin || expense.created_by === currentUserId;

    return (
      <ExpenseCard
        key={expense.id}
        expense={expense}
        shares={sharesByExpenseId.get(expense.id) || []}
        memberNameMap={memberNameMap}
        stopTitleMap={stopTitleMap}
        legLabelMap={legLabelMap}
        currency={trip.currency}
        canEdit={canEdit}
        canDelete={canDelete}
        busy={busy}
        onEdit={() =>
          setModalState({
            mode: 'edit',
            expense,
            shares: sharesByExpenseId.get(expense.id) || [],
          })
        }
        onDelete={() => handleDeleteExpense(expense)}
      />
    );
  }

  return (
    <div className="space-y-6">
      {/* Total Expenditure Hero Banner */}
      <section className="rounded-3xl border border-[#E4DED0] bg-[#173D32] p-6 text-white shadow-[0_12px_30px_rgba(23,61,50,0.1)] sm:p-8">
        <div className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#D5E4D4]">
              Total Expenditure
            </p>
            <p className="font-editorial mt-2 text-4xl leading-none tracking-tight text-white tabular-nums sm:text-5xl">
              {formatPaise(summary.totalTripPaise, trip.currency)}
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-[#D5E4D4]">
              <span>
                <strong className="text-white tabular-nums">{summary.expenseCount}</strong> logged{' '}
                {summary.expenseCount === 1 ? 'expense' : 'expenses'}
              </span>
              <span>
                Fixed / Advance:{' '}
                <strong className="text-white tabular-nums">
                  {formatPaise(summary.totalFixedCostPaise, trip.currency)}
                </strong>
              </span>
              <span>
                Regular Trip Spend:{' '}
                <strong className="text-white tabular-nums">
                  {formatPaise(summary.totalRegularCostPaise, trip.currency)}
                </strong>
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setModalState({ mode: 'add' })}
            className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-[#EBA77E] px-5 py-3 text-sm font-semibold text-[#1E2421] shadow-xs transition hover:bg-[#E49668]"
          >
            <Plus className="h-4 w-4" />
            Add Expense
          </button>
        </div>
      </section>

      {/* Compact Smart Budget Pulse */}
      <SmartBudgetPulseCard
        budgetPaise={trip.budget_paise}
        expenses={expenses}
        currency={trip.currency}
        isAdmin={isAdmin}
        onEditBudget={onOpenBudgetModal}
        onOpenInsights={onOpenInsights}
        variant="compact"
      />

      {/* Interactive Category Cards */}
      <section className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {categoryTotals.map((cat) => {
          const isSelected = filterCategory === cat.value;
          const dotColor = CATEGORY_COLORS[cat.value] || CATEGORY_COLORS.other;

          return (
            <button
              key={cat.value}
              type="button"
              onClick={() =>
                setFilterCategory((prev) => (prev === cat.value ? 'all' : cat.value))
              }
              className={`rounded-2xl border p-3.5 text-left transition ${
                isSelected
                  ? 'border-[#173D32] bg-[#EEF6EE] ring-1 ring-[#173D32]/20'
                  : 'border-[#E4DED0] bg-white hover:border-[#C9C1AF]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: dotColor }}
                />
                <span className="text-[11px] font-medium text-[#5A635E] tabular-nums">
                  {cat.count}
                </span>
              </div>
              <p className="mt-2 truncate text-xs font-medium text-[#5A635E]">{cat.label}</p>
              <p className="mt-0.5 text-sm font-bold text-[#252B28] tabular-nums">
                {formatPaise(cat.amountPaise, trip.currency)}
              </p>
            </button>
          );
        })}
      </section>

      {/* Member Paid vs. Consumed Fairness Summary */}
      {(fairnessReport?.memberBreakdowns?.length || summary.memberBalances.length) > 0 && (
        <section className="rounded-2xl border border-[#E4DED0] bg-white p-5 shadow-[0_2px_10px_rgba(23,61,50,0.03)]">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EFECE3] pb-3">
            <h2 className="font-editorial text-xl text-[#252B28]">
              Member Paid vs. Consumed Summary
            </h2>
            <span className="text-xs text-[#5A635E]">
              Click any member&apos;s balance to see included &amp; excluded expenses
            </span>
          </div>
          <div className="mt-3.5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {(fairnessReport?.memberBreakdowns || summary.memberBalances).map((bal) => {
              const name = memberNameMap.get(bal.user_id) || 'Member';
              const netPositive = bal.netPaise > 0;
              const netNegative = bal.netPaise < 0;
              const statusLabel = netPositive
                ? 'Owed Money'
                : netNegative
                ? 'Owes Money'
                : 'Settled';
              const consumedPaise = bal.consumedPaise ?? bal.sharePaise ?? 0;

              return (
                <button
                  key={bal.user_id}
                  type="button"
                  onClick={() => setExplainedUserId(bal.user_id)}
                  className={`flex items-center justify-between rounded-xl border px-3.5 py-3 text-left transition ${
                    netPositive
                      ? 'border-[#B9D1B8] bg-[#EEF6EE]/70 hover:bg-[#EEF6EE]'
                      : netNegative
                      ? 'border-[#EBA77E]/70 bg-[#FDF1EA]/70 hover:bg-[#FDF1EA]'
                      : 'border-[#E4DED0] bg-[#FCFBF7] hover:bg-[#F7F4EC]'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <p className="truncate text-sm font-semibold text-[#252B28]">
                        {name}
                        {bal.user_id === currentUserId && (
                          <span className="ml-1 text-xs font-normal text-[#5A635E]">(You)</span>
                        )}
                      </p>
                      <span
                        className={`rounded-md px-2 py-0.5 text-[10px] font-semibold ${
                          netPositive
                            ? 'bg-[#D5E4D4] text-[#173D32]'
                            : netNegative
                            ? 'bg-[#F9E1D3] text-[#8F431F]'
                            : 'bg-[#EFECE3] text-[#5A635E]'
                        }`}
                      >
                        {statusLabel}
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] text-[#5A635E] tabular-nums">
                      Paid {formatPaise(bal.paidPaise, trip.currency)} · Consumed{' '}
                      {formatPaise(consumedPaise, trip.currency)}
                    </p>
                  </div>
                  <span
                    className={`inline-flex shrink-0 items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-bold tabular-nums ${
                      netPositive
                        ? 'bg-[#D5E4D4] text-[#173D32]'
                        : netNegative
                        ? 'bg-[#F9E1D3] text-[#8F431F]'
                        : 'bg-[#EFECE3] text-[#5A635E]'
                    }`}
                  >
                    {netPositive ? '+' : ''}
                    {formatPaise(bal.netPaise, trip.currency)}
                    <Info className="h-3 w-3 opacity-70" />
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Filter & View Bar */}
      <section className="space-y-3 rounded-2xl border border-[#E4DED0] bg-white p-4 shadow-[0_2px_10px_rgba(23,61,50,0.03)]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex rounded-xl border border-[#E4DED0] bg-[#FCFBF7] p-0.5">
            <button
              type="button"
              onClick={() => setViewMode('grouped')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                viewMode === 'grouped'
                  ? 'bg-[#173D32] text-white shadow-2xs'
                  : 'text-[#5A635E] hover:text-[#252B28]'
              }`}
            >
              <Layers className="h-3.5 w-3.5" />
              By Destination
            </button>
            <button
              type="button"
              onClick={() => setViewMode('list')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                viewMode === 'list'
                  ? 'bg-[#173D32] text-white shadow-2xs'
                  : 'text-[#5A635E] hover:text-[#252B28]'
              }`}
            >
              <List className="h-3.5 w-3.5" />
              All Expenses
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetAllFilters}
                className="text-xs font-semibold text-[#8F431F] hover:underline"
              >
                Reset Filters
              </button>
            )}
            <span className="text-xs text-[#5A635E] tabular-nums">
              Showing {filteredExpenses.length} of {expenses.length}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
          <select
            value={filterCategory}
            onChange={(e) => setFilterCategory(e.target.value)}
            aria-label="Filter by category"
            className="rounded-xl border border-[#DFD8C8] bg-[#FCFBF7] px-3 py-2 text-xs font-medium text-[#252B28] outline-none focus:border-[#173D32]"
          >
            <option value="all">All Categories</option>
            {EXPENSE_CATEGORIES.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </select>

          <div className="relative">
            <Users className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[#7A837E]" />
            <select
              value={filterParticipant}
              onChange={(e) => setFilterParticipant(e.target.value)}
              aria-label="Filter by participant"
              className="w-full rounded-xl border border-[#DFD8C8] bg-[#FCFBF7] py-2 pr-3 pl-8 text-xs font-medium text-[#252B28] outline-none focus:border-[#173D32]"
            >
              <option value="all">All Participants</option>
              {uniqueMembers.map((m) => (
                <option key={m.user_id} value={m.user_id}>
                  {memberNameMap.get(m.user_id) || 'Member'}
                  {m.user_id === currentUserId ? ' (You)' : ''}
                </option>
              ))}
            </select>
          </div>

          <select
            value={filterLocation}
            onChange={(e) => setFilterLocation(e.target.value)}
            aria-label="Filter by destination or travel leg"
            className="rounded-xl border border-[#DFD8C8] bg-[#FCFBF7] px-3 py-2 text-xs font-medium text-[#252B28] outline-none focus:border-[#173D32]"
          >
            <option value="all">All Stops & Legs</option>
            {orderedStops.map((s, idx) => (
              <option key={s.id} value={`stop:${s.id}`}>
                Stop {idx + 1}: {s.title}
              </option>
            ))}
            {orderedLegs.map((leg, idx) => (
              <option key={leg.id} value={`leg:${leg.id}`}>
                Leg {idx + 1}: {formatRouteLegLabel(leg, stopTitleMap)}
              </option>
            ))}
            <option value="unassigned">General / Unassigned</option>
          </select>

          <div className="flex items-center gap-1.5 rounded-xl border border-[#DFD8C8] bg-[#FCFBF7] px-2.5 py-1.5">
            <Calendar className="h-3.5 w-3.5 shrink-0 text-[#7A837E]" />
            <input
              type="date"
              value={filterFromDate}
              onChange={(e) => setFilterFromDate(e.target.value)}
              aria-label="From date"
              className="w-full min-w-0 bg-transparent text-[11px] text-[#252B28] outline-none"
            />
            <span className="text-[#8E9690]">–</span>
            <input
              type="date"
              value={filterToDate}
              onChange={(e) => setFilterToDate(e.target.value)}
              aria-label="To date"
              className="w-full min-w-0 bg-transparent text-[11px] text-[#252B28] outline-none"
            />
          </div>

          <button
            type="button"
            onClick={() => setOnlyFixedCosts((v) => !v)}
            className={`inline-flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium transition ${
              onlyFixedCosts
                ? 'border-[#173D32] bg-[#D5E4D4] text-[#173D32]'
                : 'border-[#DFD8C8] bg-[#FCFBF7] text-[#5A635E] hover:bg-[#F7F4EC]'
            }`}
          >
            <Pin className="h-3.5 w-3.5" />
            Fixed / Advance Only
          </button>
        </div>
      </section>

      {error && (
        <div className="rounded-xl border border-[#B43F2B]/25 bg-[#FFF7F5] px-4 py-3 text-sm text-[#8F2D1D]">
          {error}
        </div>
      )}

      {/* Expense Feed */}
      {filteredExpenses.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#DFD8C8] bg-white p-12 text-center">
          <Receipt className="mx-auto h-8 w-8 text-[#8E9690]" />
          <h3 className="font-editorial mt-3 text-2xl text-[#252B28]">
            {expenses.length === 0
              ? 'No expenses logged yet'
              : 'No expenses match these filters'}
          </h3>
          <p className="mt-1 text-sm text-[#5A635E]">
            {expenses.length === 0
              ? 'Add your first trip expense or advance booking to split costs cleanly.'
              : 'Adjust your category, date, participant, or destination filters to see more.'}
          </p>
          {expenses.length === 0 ? (
            <button
              type="button"
              onClick={() => setModalState({ mode: 'add' })}
              className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-[#173D32] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#112E26]"
            >
              <Plus className="h-4 w-4" />
              Add First Expense
            </button>
          ) : (
            <button
              type="button"
              onClick={resetAllFilters}
              className="mt-4 inline-flex items-center gap-1.5 rounded-xl border border-[#DFD8C8] bg-white px-4 py-2 text-sm font-semibold text-[#252B28] transition hover:bg-[#FCFBF7]"
            >
              Reset Filters
            </button>
          )}
        </div>
      ) : viewMode === 'list' ? (
        <div className="space-y-3">{filteredExpenses.map(renderExpenseCard)}</div>
      ) : (
        <div className="space-y-5">
          {groupedSummary.groups.map((group) => (
            <section
              key={group.key}
              className="rounded-2xl border border-[#E4DED0] bg-white p-5 shadow-[0_2px_10px_rgba(23,61,50,0.03)] sm:p-6"
            >
              {/* Destination / Leg Group Header */}
              <div className="flex flex-col gap-3 border-b border-[#EFECE3] pb-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-start gap-3">
                  {group.type === 'stop' ? (
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#173D32] text-xs font-bold text-white">
                      {group.stopOrder + 1}
                    </span>
                  ) : group.type === 'leg' ? (
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#FDF1EA] text-[#8F431F]">
                      <TravelModeIcon mode={group.transportMode} className="h-4 w-4" />
                    </span>
                  ) : (
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#EFECE3] text-[#5A635E]">
                      <Receipt className="h-4 w-4" />
                    </span>
                  )}

                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-editorial text-xl text-[#252B28]">{group.title}</h3>
                      {groupedSummary.mostExpensiveDestination?.key === group.key &&
                        !hasActiveFilters && (
                          <span className="rounded-md bg-[#F9E1D3] px-2 py-0.5 text-[10px] font-semibold text-[#8F431F]">
                            Most Expensive Destination
                          </span>
                        )}
                      <span
                        className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                          group.type === 'stop'
                            ? 'bg-[#D5E4D4] text-[#173D32]'
                            : group.type === 'leg'
                            ? 'bg-[#FDF1EA] text-[#8F431F]'
                            : 'bg-[#EFECE3] text-[#5A635E]'
                        }`}
                      >
                        {group.type === 'stop' && <MapPin className="h-3 w-3" />}
                        {group.type === 'leg' && <Route className="h-3 w-3" />}
                        {group.subtitle}
                      </span>
                    </div>

                    <p className="mt-0.5 text-xs text-[#5A635E]">
                      {group.expenseCount}{' '}
                      {group.expenseCount === 1 ? 'expense' : 'expenses'} ·{' '}
                      {group.percentageOfTrip}% of {hasActiveFilters ? 'filtered ' : ''}trip spend
                      {group.fixedPaise > 0 &&
                        ` · Includes ${formatPaise(group.fixedPaise, trip.currency)} fixed`}
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-3 sm:justify-end">
                  <div className="text-left sm:text-right">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-[#7A837E]">
                      Group Total
                    </p>
                    <p className="font-editorial text-2xl text-[#252B28] tabular-nums">
                      {group.formattedTotal}
                    </p>
                  </div>

                  {group.type !== 'unassigned' && (
                    <button
                      type="button"
                      onClick={() =>
                        setModalState({
                          mode: 'add',
                          defaultStopId: group.stopId,
                          defaultRouteLegId: group.routeLegId,
                        })
                      }
                      className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-[#173D32]/25 bg-[#EEF6EE] px-3 py-1.5 text-xs font-semibold text-[#173D32] transition hover:bg-[#D5E4D4]"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Add Here
                    </button>
                  )}
                </div>
              </div>

              {/* Category-wise Spending Within This Destination */}
              {group.categoryBreakdown.length > 0 && (
                <div className="mt-4 rounded-xl border border-[#E4DED0] bg-[#FCFBF7] p-3.5">
                  <div className="mb-2 flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-[#5A635E]">
                    <span>Category Breakdown</span>
                    <span>{group.categoryBreakdown.length} categories</span>
                  </div>

                  <div className="mb-2.5 flex h-2 w-full overflow-hidden rounded-full bg-[#EFECE3]">
                    {group.categoryBreakdown.map((cat) => (
                      <div
                        key={cat.category}
                        style={{
                          width: `${Math.max(cat.percentageWithinGroup, 2)}%`,
                          backgroundColor: cat.color,
                        }}
                        title={`${cat.label}: ${cat.formatted} (${cat.percentageWithinGroup}%)`}
                      />
                    ))}
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {group.categoryBreakdown.map((cat) => (
                      <span
                        key={cat.category}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[#E4DED0] bg-white px-2.5 py-1 text-xs text-[#5A635E]"
                      >
                        <span
                          className="h-2 w-2 rounded-full"
                          style={{ backgroundColor: cat.color }}
                        />
                        <span className="font-medium text-[#252B28]">{cat.label}:</span>
                        <span className="font-semibold text-[#173D32] tabular-nums">
                          {cat.formatted}
                        </span>
                        <span className="text-[#8E9690]">({cat.percentageWithinGroup}%)</span>
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {/* Grouped Expense Cards */}
              <div className="mt-4 space-y-3">{group.expenses.map(renderExpenseCard)}</div>
            </section>
          ))}
        </div>
      )}

      {modalState && (
        <ExpenseFormModal
          mode={modalState.mode}
          initialExpense={modalState.expense || null}
          initialShares={modalState.shares || []}
          defaultStopId={modalState.defaultStopId || null}
          defaultRouteLegId={modalState.defaultRouteLegId || null}
          members={members}
          stops={orderedStops}
          legs={orderedLegs}
          currency={trip.currency}
          currentUserId={currentUserId}
          isAdmin={isAdmin}
          onClose={() => setModalState(null)}
          onSubmit={handleSaveExpense}
        />
      )}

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
