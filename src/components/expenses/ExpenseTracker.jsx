'use client';

import { useMemo, useState } from 'react';
import { Pin, Plus, Receipt, Wallet } from 'lucide-react';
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
import ExpenseCard from './ExpenseCard';
import ExpenseFormModal from './ExpenseFormModal';

export default function ExpenseTracker({
  trip,
  members = [],
  stops = [],
  expenses = [],
  shares = [],
  currentUserId,
  isAdmin = false,
  onExpensesUpdated,
}) {
  const [filterCategory, setFilterCategory] = useState('all');
  const [onlyFixedCosts, setOnlyFixedCosts] = useState(false);
  const [modalState, setModalState] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const memberNameMap = useMemo(() => {
    const map = new Map();
    for (const m of members) {
      const display =
        m.profile?.full_name?.trim() || m.profile?.email?.split('@')[0] || 'Member';
      map.set(m.user_id, display);
    }
    return map;
  }, [members]);

  const stopTitleMap = useMemo(
    () => new Map(stops.map((s) => [s.id, s.title])),
    [stops]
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

  const filteredExpenses = useMemo(
    () =>
      expenses.filter((exp) => {
        if (onlyFixedCosts && !exp.is_fixed_cost) return false;
        if (filterCategory !== 'all' && exp.category !== filterCategory) return false;
        return true;
      }),
    [expenses, filterCategory, onlyFixedCosts]
  );

  async function refreshFromDb() {
    const supabase = createClient();
    const fresh = await fetchTripExpensesAndShares(supabase, trip.id);
    onExpensesUpdated(fresh.expenses, fresh.shares);
  }

  async function handleSaveExpense(payload) {
    const supabase = createClient();
    setError('');
    setBusy(true);

    try {
      if (modalState.mode === 'edit') {
        await updateExpenseWithShares(supabase, {
          expenseId: modalState.expense.id,
          ...payload,
        });
      } else {
        await createExpenseWithShares(supabase, {
          tripId: trip.id,
          currency: trip.currency,
          ...payload,
        });
      }
      await refreshFromDb();
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteExpense(expense) {
    const supabase = createClient();
    setError('');
    setBusy(true);

    try {
      await deleteExpenseById(supabase, expense.id);
      await refreshFromDb();
    } catch (err) {
      setError(err?.message || 'Failed to delete expense.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Summary Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
            <Wallet className="h-4 w-4 text-teal-600" />
            Total Trip Spend
          </div>
          <p className="mt-2 text-2xl font-bold text-slate-900">
            {formatPaise(summary.totalTripPaise, trip.currency)}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
            <Pin className="h-4 w-4 text-indigo-600" />
            Fixed / Advance Costs
          </div>
          <p className="mt-2 text-2xl font-bold text-slate-900">
            {formatPaise(summary.totalFixedCostPaise, trip.currency)}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
            <Receipt className="h-4 w-4 text-amber-600" />
            Logged Expenses
          </div>
          <p className="mt-2 text-2xl font-bold text-slate-900">{summary.expenseCount}</p>
        </div>
      </div>

      {/* Member Net Balances Preview */}
      {summary.memberBalances.length > 0 && (
        <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
          <h2 className="text-sm font-bold text-slate-900">Member Paid vs. Share Summary</h2>
          <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {summary.memberBalances.map((bal) => {
              const name = memberNameMap.get(bal.user_id) || 'Member';
              const netPositive = bal.netPaise > 0;
              const netNegative = bal.netPaise < 0;

              return (
                <div
                  key={bal.user_id}
                  className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50 px-3.5 py-2.5"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-slate-900">{name}</p>
                    <p className="text-[11px] text-slate-500">
                      Paid {formatPaise(bal.paidPaise, trip.currency)} · Share{' '}
                      {formatPaise(bal.sharePaise, trip.currency)}
                    </p>
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-bold ${
                      netPositive
                        ? 'bg-emerald-100 text-emerald-800'
                        : netNegative
                        ? 'bg-rose-100 text-rose-800'
                        : 'bg-slate-200 text-slate-700'
                    }`}
                  >
                    {netPositive ? '+' : ''}
                    {formatPaise(bal.netPaise, trip.currency)}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Filter & Add Expense Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={filterCategory}
            onChange={(e) => setFilterCategory(e.target.value)}
            aria-label="Filter by category"
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 outline-none focus:border-teal-500"
          >
            <option value="all">All Categories</option>
            {EXPENSE_CATEGORIES.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setOnlyFixedCosts((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium transition ${
              onlyFixedCosts
                ? 'border-indigo-300 bg-indigo-50 text-indigo-800'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            <Pin className="h-3.5 w-3.5" />
            Fixed / Advance Only
          </button>
        </div>

        <button
          type="button"
          onClick={() => setModalState({ mode: 'add' })}
          className="inline-flex items-center gap-1.5 rounded-xl bg-teal-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-teal-700"
        >
          <Plus className="h-4 w-4" />
          Add Expense
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {/* Expense Feed */}
      {filteredExpenses.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
          <Receipt className="mx-auto h-8 w-8 text-slate-400" />
          <h3 className="mt-3 text-base font-semibold text-slate-900">No expenses logged yet</h3>
          <p className="mt-1 text-sm text-slate-500">
            Add your first trip expense or advance booking to split costs accurately.
          </p>
          <button
            type="button"
            onClick={() => setModalState({ mode: 'add' })}
            className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-teal-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-teal-700"
          >
            <Plus className="h-4 w-4" />
            Add First Expense
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredExpenses.map((expense) => {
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
          })}
        </div>
      )}

      {modalState && (
        <ExpenseFormModal
          mode={modalState.mode}
          initialExpense={modalState.expense || null}
          initialShares={modalState.shares || []}
          members={members}
          stops={stops}
          currency={trip.currency}
          currentUserId={currentUserId}
          isAdmin={isAdmin}
          onClose={() => setModalState(null)}
          onSubmit={handleSaveExpense}
        />
      )}
    </div>
  );
}
