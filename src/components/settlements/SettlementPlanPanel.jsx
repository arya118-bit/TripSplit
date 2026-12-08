'use client';

import { useMemo, useState } from 'react';
import {
  ArrowRight,
  ArrowRightLeft,
  Ban,
  Calculator,
  CheckCircle2,
  Info,
  Receipt,
  Scale,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { formatPaise } from '@/lib/expenses/expenseCalculations';
import { buildTripFairnessReport } from '@/lib/settlements/explainableFairness';
import MemberBalanceExplanationModal from './MemberBalanceExplanationModal';

function getMemberCardTheme(status) {
  if (status === 'creditor') {
    return {
      card: 'border-[#B9D1B8] bg-[#EEF6EE]/60',
      badge: 'bg-[#D5E4D4] text-[#173D32]',
      balanceBtn: 'border-[#B9D1B8] bg-white text-[#173D32] hover:bg-[#D5E4D4]/50',
      label: 'Owed Money',
      Icon: TrendingUp,
    };
  }
  if (status === 'debtor') {
    return {
      card: 'border-[#EBA77E]/80 bg-[#FDF1EA]/70',
      badge: 'bg-[#F9E1D3] text-[#8F431F]',
      balanceBtn: 'border-[#EBA77E] bg-white text-[#8F431F] hover:bg-[#FDF1EA]',
      label: 'Owes Money',
      Icon: TrendingDown,
    };
  }
  return {
    card: 'border-[#E4DED0] bg-[#FCFBF7]',
    badge: 'bg-[#EFECE3] text-[#5A635E]',
    balanceBtn: 'border-[#E4DED0] bg-white text-[#5A635E] hover:bg-[#F7F4EC]',
    label: 'Settled',
    Icon: CheckCircle2,
  };
}

export default function SettlementPlanPanel({
  trip,
  members = [],
  expenses = [],
  shares = [],
  currentUserId,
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

  const fairnessState = useMemo(() => {
    try {
      const report = buildTripFairnessReport(expenses, shares, members);
      return { report, error: '' };
    } catch (err) {
      return {
        report: null,
        error: err?.message || 'Unable to compute settlement plan.',
      };
    }
  }, [expenses, shares, members]);

  if (fairnessState.error || !fairnessState.report) {
    return (
      <div className="rounded-2xl border border-[#B43F2B]/25 bg-white p-6 text-sm text-[#8F2D1D]">
        {fairnessState.error || 'Could not compute settlement plan.'}
      </div>
    );
  }

  const {
    plan,
    memberBreakdowns,
    breakdownByUserId,
    owedMembers,
    owingMembers,
    settledMembers,
  } = fairnessState.report;

  const {
    creditors,
    debtors,
    transfers,
    totalPaidPaise,
    netBalanceSumPaise,
    isBalanced,
  } = plan;

  const getName = (userId) => memberNameMap.get(userId) || 'Member';
  const selectedBreakdown = explainedUserId
    ? breakdownByUserId.get(explainedUserId) || null
    : null;

  return (
    <div className="space-y-6">
      {/* Top KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-[#E4DED0] bg-white p-5 shadow-[0_2px_10px_rgba(23,61,50,0.03)]">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#5A635E]">
            Total Paid Across Group
          </p>
          <p className="font-editorial mt-2 text-3xl text-[#252B28] tabular-nums">
            {formatPaise(totalPaidPaise, trip.currency)}
          </p>
        </div>

        <div className="rounded-2xl border border-[#E4DED0] bg-white p-5 shadow-[0_2px_10px_rgba(23,61,50,0.03)]">
          <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#5A635E]">
            <ArrowRightLeft className="h-4 w-4 text-[#173D32]" />
            Minimum Transactions
          </div>
          <p className="font-editorial mt-2 text-3xl text-[#252B28] tabular-nums">
            {transfers.length} {transfers.length === 1 ? 'transfer' : 'transfers'}
          </p>
        </div>

        <div className="rounded-2xl border border-[#E4DED0] bg-white p-5 shadow-[0_2px_10px_rgba(23,61,50,0.03)]">
          <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#5A635E]">
            <Scale className="h-4 w-4 text-[#173D32]" />
            Ledger Balance Check
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <span className="font-editorial text-3xl text-[#252B28] tabular-nums">
              {formatPaise(netBalanceSumPaise, trip.currency)}
            </span>
            {isBalanced && (
              <span className="inline-flex items-center gap-1 rounded-md bg-[#D5E4D4] px-2.5 py-0.5 text-xs font-semibold text-[#173D32]">
                <CheckCircle2 className="h-3.5 w-3.5" />
                Zero-Sum Verified
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Settlement Transfers */}
      <section className="rounded-2xl border border-[#E4DED0] bg-white p-5 shadow-[0_2px_10px_rgba(23,61,50,0.03)] sm:p-6">
        <div className="mb-4 border-b border-[#EFECE3] pb-3.5">
          <h2 className="font-editorial text-2xl text-[#252B28]">Simplified Settlement Plan</h2>
          <p className="mt-0.5 text-xs text-[#5A635E]">
            Deterministic debt simplification eliminates circular IOUs and settles everyone in the
            fewest transfers.
          </p>
        </div>

        {transfers.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[#B9D1B8] bg-[#EEF6EE]/60 p-8 text-center">
            <CheckCircle2 className="mx-auto h-8 w-8 text-[#173D32]" />
            <h3 className="font-editorial mt-2 text-2xl text-[#252B28]">All Settled Up</h3>
            <p className="mt-1 text-xs text-[#5A635E]">
              Everyone&apos;s net balance is {formatPaise(0, trip.currency)}. No payments are
              needed.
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
                      ? 'border-[#EBA77E] bg-[#FDF1EA]/70'
                      : isUserReceiver
                      ? 'border-[#B9D1B8] bg-[#EEF6EE]/70'
                      : 'border-[#E4DED0] bg-[#FCFBF7]'
                  }`}
                >
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <span className="inline-flex h-6 w-6 items-center justify-center rounded-full border border-[#DFD8C8] bg-white text-xs font-bold text-[#252B28]">
                      {idx + 1}
                    </span>
                    <span className="font-semibold text-[#252B28]">
                      {fromName}
                      {isUserPayer && (
                        <span className="ml-1 text-xs font-semibold text-[#8F431F]">(You)</span>
                      )}
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-md border border-[#DFD8C8] bg-white px-2.5 py-0.5 text-xs font-medium text-[#5A635E]">
                      pays
                      <ArrowRight className="h-3.5 w-3.5 text-[#173D32]" />
                    </span>
                    <span className="font-semibold text-[#252B28]">
                      {toName}
                      {isUserReceiver && (
                        <span className="ml-1 text-xs font-semibold text-[#173D32]">(You)</span>
                      )}
                    </span>
                  </div>

                  <span className="font-editorial text-2xl text-[#173D32] tabular-nums">
                    {formatPaise(transfer.amountPaise, trip.currency)}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Visual Status Grouping: Owed Money vs Owes Money vs Settled */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <section className="rounded-2xl border border-[#B9D1B8] bg-white p-5">
          <div className="mb-3 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <TrendingUp className="h-4 w-4 text-[#173D32]" />
              <h3 className="text-sm font-bold text-[#252B28]">
                Owed Money ({creditors.length})
              </h3>
            </div>
            <span className="rounded-md bg-[#D5E4D4] px-2 py-0.5 text-[11px] font-semibold text-[#173D32]">
              Receives
            </span>
          </div>
          {owedMembers.length === 0 ? (
            <p className="text-xs text-[#5A635E]">No members are owed money.</p>
          ) : (
            <ul className="space-y-2">
              {owedMembers.map((m) => (
                <li key={m.user_id}>
                  <button
                    type="button"
                    onClick={() => setExplainedUserId(m.user_id)}
                    className="flex w-full items-center justify-between rounded-xl bg-[#EEF6EE] px-3.5 py-2.5 text-left text-sm transition hover:bg-[#D5E4D4]/70"
                  >
                    <span className="font-medium text-[#252B28]">
                      {getName(m.user_id)}
                      {m.user_id === currentUserId ? ' (You)' : ''}
                    </span>
                    <span className="font-bold text-[#173D32] tabular-nums">
                      +{formatPaise(m.netPaise, trip.currency)}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="rounded-2xl border border-[#EBA77E]/80 bg-white p-5">
          <div className="mb-3 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <TrendingDown className="h-4 w-4 text-[#8F431F]" />
              <h3 className="text-sm font-bold text-[#252B28]">
                Owes Money ({debtors.length})
              </h3>
            </div>
            <span className="rounded-md bg-[#F9E1D3] px-2 py-0.5 text-[11px] font-semibold text-[#8F431F]">
              Pays
            </span>
          </div>
          {owingMembers.length === 0 ? (
            <p className="text-xs text-[#5A635E]">No members owe money.</p>
          ) : (
            <ul className="space-y-2">
              {owingMembers.map((m) => (
                <li key={m.user_id}>
                  <button
                    type="button"
                    onClick={() => setExplainedUserId(m.user_id)}
                    className="flex w-full items-center justify-between rounded-xl bg-[#FDF1EA] px-3.5 py-2.5 text-left text-sm transition hover:bg-[#F9E1D3]/70"
                  >
                    <span className="font-medium text-[#252B28]">
                      {getName(m.user_id)}
                      {m.user_id === currentUserId ? ' (You)' : ''}
                    </span>
                    <span className="font-bold text-[#8F431F] tabular-nums">
                      {formatPaise(m.netPaise, trip.currency)}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="rounded-2xl border border-[#E4DED0] bg-white p-5">
          <div className="mb-3 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-[#5A635E]" />
              <h3 className="text-sm font-bold text-[#252B28]">
                Settled ({settledMembers.length})
              </h3>
            </div>
            <span className="rounded-md bg-[#EFECE3] px-2 py-0.5 text-[11px] font-semibold text-[#5A635E]">
              Even
            </span>
          </div>
          {settledMembers.length === 0 ? (
            <p className="text-xs text-[#5A635E]">No members are currently settled at zero.</p>
          ) : (
            <ul className="space-y-2">
              {settledMembers.map((m) => (
                <li key={m.user_id}>
                  <button
                    type="button"
                    onClick={() => setExplainedUserId(m.user_id)}
                    className="flex w-full items-center justify-between rounded-xl bg-[#FCFBF7] px-3.5 py-2.5 text-left text-sm transition hover:bg-[#EFECE3]"
                  >
                    <span className="font-medium text-[#252B28]">
                      {getName(m.user_id)}
                      {m.user_id === currentUserId ? ' (You)' : ''}
                    </span>
                    <span className="font-bold text-[#5A635E] tabular-nums">
                      {formatPaise(0, trip.currency)}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {/* Explainable Expense Fairness Cards */}
      <section className="rounded-2xl border border-[#E4DED0] bg-white p-5 shadow-[0_2px_10px_rgba(23,61,50,0.03)] sm:p-6">
        <div className="mb-5 flex flex-wrap items-start justify-between gap-2 border-b border-[#EFECE3] pb-3.5">
          <div>
            <h2 className="font-editorial flex items-center gap-2 text-2xl text-[#252B28]">
              <Calculator className="h-5 w-5 text-[#173D32]" />
              Explainable Expense Fairness
            </h2>
            <p className="mt-0.5 text-xs text-[#5A635E]">
              Click any member&apos;s balance to inspect every expense paid, consumed share, and
              excluded expense.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {memberBreakdowns.map((entry) => {
            const theme = getMemberCardTheme(entry.status);
            const StatusIcon = theme.Icon;
            const name = getName(entry.user_id);

            return (
              <article
                key={entry.user_id}
                className={`flex flex-col justify-between rounded-2xl border p-4 sm:p-5 ${theme.card}`}
              >
                <div>
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-base font-semibold text-[#252B28]">
                          {name}
                          {entry.user_id === currentUserId && (
                            <span className="ml-1 text-xs font-normal text-[#5A635E]">(You)</span>
                          )}
                        </h3>
                        <span
                          className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-semibold ${theme.badge}`}
                        >
                          <StatusIcon className="h-3 w-3" />
                          {theme.label}
                        </span>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => setExplainedUserId(entry.user_id)}
                      className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-sm font-bold shadow-2xs transition tabular-nums ${theme.balanceBtn}`}
                      title="Click to see how this balance was calculated"
                    >
                      <span>
                        {entry.netPaise > 0 ? '+' : ''}
                        {formatPaise(entry.netPaise, trip.currency)}
                      </span>
                      <Info className="h-3.5 w-3.5 opacity-80" />
                    </button>
                  </div>

                  <div className="mt-3.5 grid grid-cols-3 gap-2">
                    <div className="rounded-xl border border-[#E4DED0] bg-white px-3 py-2">
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-[#5A635E]">
                        Total Paid
                      </p>
                      <p className="mt-0.5 text-sm font-bold text-[#252B28] tabular-nums">
                        {formatPaise(entry.paidPaise, trip.currency)}
                      </p>
                    </div>
                    <div className="rounded-xl border border-[#E4DED0] bg-white px-3 py-2">
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-[#5A635E]">
                        Consumed
                      </p>
                      <p className="mt-0.5 text-sm font-bold text-[#252B28] tabular-nums">
                        {formatPaise(entry.consumedPaise, trip.currency)}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setExplainedUserId(entry.user_id)}
                      className="rounded-xl border border-[#E4DED0] bg-white px-3 py-2 text-left transition hover:border-[#173D32]"
                    >
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-[#5A635E]">
                        Net Balance
                      </p>
                      <p
                        className={`mt-0.5 text-sm font-bold tabular-nums ${
                          entry.netPaise > 0
                            ? 'text-[#173D32]'
                            : entry.netPaise < 0
                            ? 'text-[#8F431F]'
                            : 'text-[#5A635E]'
                        }`}
                      >
                        {entry.netPaise > 0 ? '+' : ''}
                        {formatPaise(entry.netPaise, trip.currency)}
                      </p>
                    </button>
                  </div>

                  <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    <div className="rounded-xl border border-[#E4DED0] bg-white p-3">
                      <p className="flex items-center gap-1.5 text-xs font-semibold text-[#252B28]">
                        <Receipt className="h-3.5 w-3.5 text-[#173D32]" />
                        Included ({entry.includedExpenses.length})
                      </p>
                      {entry.includedExpenses.length === 0 ? (
                        <p className="mt-1.5 text-[11px] text-[#8E9690]">
                          No expenses included in share.
                        </p>
                      ) : (
                        <ul className="mt-1.5 space-y-1">
                          {entry.includedExpenses.slice(0, 3).map((item) => (
                            <li
                              key={item.expense.id}
                              className="flex items-center justify-between gap-2 text-[11px] text-[#5A635E]"
                            >
                              <span className="truncate">{item.expense.title}</span>
                              <span className="shrink-0 font-semibold text-[#252B28] tabular-nums">
                                {formatPaise(item.sharePaise, trip.currency)}
                              </span>
                            </li>
                          ))}
                          {entry.includedExpenses.length > 3 && (
                            <li className="text-[11px] font-semibold text-[#173D32]">
                              +{entry.includedExpenses.length - 3} more included
                            </li>
                          )}
                        </ul>
                      )}
                    </div>

                    <div className="rounded-xl border border-[#E4DED0] bg-white p-3">
                      <p className="flex items-center gap-1.5 text-xs font-semibold text-[#252B28]">
                        <Ban className="h-3.5 w-3.5 text-[#7A837E]" />
                        Excluded ({entry.excludedExpenses.length})
                      </p>
                      {entry.excludedExpenses.length === 0 ? (
                        <p className="mt-1.5 text-[11px] text-[#8E9690]">
                          Included in all expenses.
                        </p>
                      ) : (
                        <ul className="mt-1.5 space-y-1">
                          {entry.excludedExpenses.slice(0, 3).map((item) => (
                            <li
                              key={item.expense.id}
                              className="flex items-center justify-between gap-2 text-[11px] text-[#5A635E]"
                            >
                              <span className="truncate">{item.expense.title}</span>
                              <span className="shrink-0 text-[10px] font-medium text-[#8E9690] tabular-nums">
                                {formatPaise(0, trip.currency)}
                              </span>
                            </li>
                          ))}
                          {entry.excludedExpenses.length > 3 && (
                            <li className="text-[11px] font-medium text-[#5A635E]">
                              +{entry.excludedExpenses.length - 3} more excluded
                            </li>
                          )}
                        </ul>
                      )}
                    </div>
                  </div>
                </div>

                <div className="mt-3 flex items-center justify-end border-t border-[#E4DED0]/70 pt-2.5">
                  <button
                    type="button"
                    onClick={() => setExplainedUserId(entry.user_id)}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#173D32] hover:underline"
                  >
                    <Calculator className="h-3.5 w-3.5" />
                    How was this balance calculated? →
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {/* Per-Member Detailed Balance Ledger */}
      <section className="rounded-2xl border border-[#E4DED0] bg-white p-5 shadow-[0_2px_10px_rgba(23,61,50,0.03)]">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-editorial text-xl text-[#252B28]">Member Balance Ledger</h3>
          <span className="text-xs text-[#5A635E]">
            Click any member&apos;s balance to view calculation breakdown
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[540px] text-left text-sm">
            <thead>
              <tr className="border-b border-[#E4DED0] text-xs font-semibold uppercase tracking-wider text-[#5A635E]">
                <th className="py-2.5 pr-4">Member</th>
                <th className="py-2.5 pr-4 text-right">Total Paid</th>
                <th className="py-2.5 pr-4 text-right">Total Consumed</th>
                <th className="py-2.5 pr-4 text-right">Included / Excluded</th>
                <th className="py-2.5 pr-4 text-right">Net Balance</th>
                <th className="py-2.5 text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFECE3]">
              {memberBreakdowns.map((b) => {
                const theme = getMemberCardTheme(b.status);
                return (
                  <tr key={b.user_id} className="transition hover:bg-[#FCFBF7]">
                    <td className="py-3 pr-4 font-medium text-[#252B28]">
                      {getName(b.user_id)}
                      {b.user_id === currentUserId && (
                        <span className="ml-1.5 text-xs font-normal text-[#5A635E]">(You)</span>
                      )}
                    </td>
                    <td className="py-3 pr-4 text-right text-[#5A635E] tabular-nums">
                      {formatPaise(b.paidPaise, trip.currency)}
                    </td>
                    <td className="py-3 pr-4 text-right text-[#5A635E] tabular-nums">
                      {formatPaise(b.consumedPaise, trip.currency)}
                    </td>
                    <td className="py-3 pr-4 text-right text-xs text-[#5A635E] tabular-nums">
                      {b.includedExpenses.length} / {b.excludedExpenses.length}
                    </td>
                    <td className="py-3 pr-4 text-right">
                      <button
                        type="button"
                        onClick={() => setExplainedUserId(b.user_id)}
                        className={`inline-flex items-center gap-1 rounded-lg px-2 py-0.5 font-bold underline decoration-dotted underline-offset-4 transition hover:bg-[#F7F4EC] tabular-nums ${
                          b.netPaise > 0
                            ? 'text-[#173D32]'
                            : b.netPaise < 0
                            ? 'text-[#8F431F]'
                            : 'text-[#5A635E]'
                        }`}
                      >
                        {b.netPaise > 0 ? '+' : ''}
                        {formatPaise(b.netPaise, trip.currency)}
                      </button>
                    </td>
                    <td className="py-3 text-right">
                      <span
                        className={`inline-flex rounded-md px-2.5 py-0.5 text-xs font-semibold ${theme.badge}`}
                      >
                        {theme.label}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {selectedBreakdown && (
        <MemberBalanceExplanationModal
          breakdown={selectedBreakdown}
          allBreakdowns={memberBreakdowns}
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
