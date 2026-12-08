'use client';

import { useMemo } from 'react';
import {
  ArrowRight,
  ArrowRightLeft,
  CheckCircle2,
  Scale,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { formatPaise } from '@/lib/expenses/expenseCalculations';
import { buildTripSettlementPlan } from '@/lib/settlements/settlementEngine';

export default function SettlementPlanPanel({
  trip,
  members = [],
  expenses = [],
  shares = [],
  currentUserId,
}) {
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

  const settlementState = useMemo(() => {
    try {
      const plan = buildTripSettlementPlan(expenses, shares, members);
      return { plan, error: '' };
    } catch (err) {
      return { plan: null, error: err?.message || 'Unable to compute settlement plan.' };
    }
  }, [expenses, shares, members]);

  if (settlementState.error || !settlementState.plan) {
    return (
      <div className="rounded-2xl border border-red-200 bg-white p-6 text-sm text-red-700">
        {settlementState.error || 'Could not compute settlement plan.'}
      </div>
    );
  }

  const {
    balances,
    creditors,
    debtors,
    transfers,
    totalPaidPaise,
    netBalanceSumPaise,
    isBalanced,
  } = settlementState.plan;

  const getName = (userId) => memberMap.get(userId)?.displayName || 'Member';

  return (
    <div className="space-y-6">
      {/* Top KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Total Paid Across Group
          </p>
          <p className="mt-2 text-2xl font-bold text-slate-900">
            {formatPaise(totalPaidPaise, trip.currency)}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
          <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
            <ArrowRightLeft className="h-4 w-4 text-teal-600" />
            Minimum Transactions
          </div>
          <p className="mt-2 text-2xl font-bold text-slate-900">
            {transfers.length} {transfers.length === 1 ? 'transfer' : 'transfers'}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
          <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
            <Scale className="h-4 w-4 text-emerald-600" />
            Ledger Balance Check
          </div>
          <div className="mt-2 flex items-center gap-2">
            <span className="text-2xl font-bold text-slate-900">
              {formatPaise(netBalanceSumPaise, trip.currency)}
            </span>
            {isBalanced && (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                <CheckCircle2 className="h-3.5 w-3.5" />
                Zero-Sum Verified
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Settlement Transfers: Who Pays Whom */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
        <div className="mb-4">
          <h2 className="text-lg font-bold text-slate-900">Simplified Settlement Plan</h2>
          <p className="text-xs text-slate-500">
            Greedy debt simplification eliminates circular debts and settles everyone in the fewest transfers.
          </p>
        </div>

        {transfers.length === 0 ? (
          <div className="rounded-xl border border-dashed border-emerald-200 bg-emerald-50/50 p-6 text-center">
            <CheckCircle2 className="mx-auto h-8 w-8 text-emerald-600" />
            <h3 className="mt-2 text-base font-bold text-slate-900">All Settled Up</h3>
            <p className="mt-1 text-xs text-slate-600">
              Everyone&apos;s net balance is {formatPaise(0, trip.currency)}. No payments are needed.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {transfers.map((transfer, idx) => {
              const fromName = getName(transfer.fromUserId);
              const toName = getName(transfer.toUserId);
              const isUserPayer = transfer.fromUserId === currentUserId;
              const isUserReceiver = transfer.toUserId === currentUserId;

              return (
                <div
                  key={`${transfer.fromUserId}-${transfer.toUserId}-${idx}`}
                  className={`flex flex-col gap-3 rounded-xl border p-4 sm:flex-row sm:items-center sm:justify-between ${
                    isUserPayer
                      ? 'border-rose-200 bg-rose-50/40'
                      : isUserReceiver
                      ? 'border-emerald-200 bg-emerald-50/40'
                      : 'border-slate-200 bg-slate-50/60'
                  }`}
                >
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-white text-xs font-bold text-slate-600 ring-1 ring-slate-200">
                      {idx + 1}
                    </span>
                    <span className="font-bold text-slate-900">
                      {fromName}
                      {isUserPayer && (
                        <span className="ml-1 text-xs font-semibold text-rose-700">(You)</span>
                      )}
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-0.5 text-xs font-medium text-slate-600 ring-1 ring-slate-200">
                      pays
                      <ArrowRight className="h-3.5 w-3.5 text-teal-600" />
                    </span>
                    <span className="font-bold text-slate-900">
                      {toName}
                      {isUserReceiver && (
                        <span className="ml-1 text-xs font-semibold text-emerald-700">(You)</span>
                      )}
                    </span>
                  </div>

                  <span className="text-lg font-extrabold text-teal-700">
                    {formatPaise(transfer.amountPaise, trip.currency)}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Creditors vs Debtors Breakdown */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <section className="rounded-2xl border border-slate-200 bg-white p-5">
          <div className="mb-3 flex items-center gap-2">
            <TrendingUp className="h-4 w-4 text-emerald-600" />
            <h3 className="text-sm font-bold text-slate-900">
              Creditors — Owed Money ({creditors.length})
            </h3>
          </div>
          {creditors.length === 0 ? (
            <p className="text-xs text-slate-500">No creditors.</p>
          ) : (
            <ul className="space-y-2">
              {creditors.map((c) => (
                <li
                  key={c.user_id}
                  className="flex items-center justify-between rounded-xl bg-emerald-50/70 px-3.5 py-2 text-sm"
                >
                  <span className="font-medium text-slate-900">{getName(c.user_id)}</span>
                  <span className="font-bold text-emerald-700">
                    +{formatPaise(c.amountPaise, trip.currency)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5">
          <div className="mb-3 flex items-center gap-2">
            <TrendingDown className="h-4 w-4 text-rose-600" />
            <h3 className="text-sm font-bold text-slate-900">
              Debtors — Owe Money ({debtors.length})
            </h3>
          </div>
          {debtors.length === 0 ? (
            <p className="text-xs text-slate-500">No debtors.</p>
          ) : (
            <ul className="space-y-2">
              {debtors.map((d) => (
                <li
                  key={d.user_id}
                  className="flex items-center justify-between rounded-xl bg-rose-50/70 px-3.5 py-2 text-sm"
                >
                  <span className="font-medium text-slate-900">{getName(d.user_id)}</span>
                  <span className="font-bold text-rose-700">
                    -{formatPaise(d.amountPaise, trip.currency)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {/* Per-Member Detailed Balance Ledger */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5">
        <h3 className="mb-3 text-sm font-bold text-slate-900">Member Balance Ledger</h3>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[480px] text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs font-semibold uppercase tracking-wide text-slate-500">
                <th className="py-2.5 pr-4">Member</th>
                <th className="py-2.5 pr-4 text-right">Total Paid</th>
                <th className="py-2.5 pr-4 text-right">Total Share</th>
                <th className="py-2.5 pr-4 text-right">Net Balance</th>
                <th className="py-2.5 text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {balances.map((b) => (
                <tr key={b.user_id}>
                  <td className="py-3 pr-4 font-medium text-slate-900">
                    {getName(b.user_id)}
                    {b.user_id === currentUserId && (
                      <span className="ml-1.5 text-xs font-normal text-slate-500">(You)</span>
                    )}
                  </td>
                  <td className="py-3 pr-4 text-right text-slate-700">
                    {formatPaise(b.paidPaise, trip.currency)}
                  </td>
                  <td className="py-3 pr-4 text-right text-slate-700">
                    {formatPaise(b.sharePaise, trip.currency)}
                  </td>
                  <td
                    className={`py-3 pr-4 text-right font-bold ${
                      b.netPaise > 0
                        ? 'text-emerald-700'
                        : b.netPaise < 0
                        ? 'text-rose-700'
                        : 'text-slate-600'
                    }`}
                  >
                    {b.netPaise > 0 ? '+' : ''}
                    {formatPaise(b.netPaise, trip.currency)}
                  </td>
                  <td className="py-3 text-right">
                    <span
                      className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize ${
                        b.status === 'creditor'
                          ? 'bg-emerald-100 text-emerald-800'
                          : b.status === 'debtor'
                          ? 'bg-rose-100 text-rose-800'
                          : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {b.status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
