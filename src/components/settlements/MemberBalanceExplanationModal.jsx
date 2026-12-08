'use client';

import {
  ArrowRight,
  Ban,
  Calculator,
  Calendar,
  CheckCircle2,
  CreditCard,
  Receipt,
  ShieldCheck,
  TrendingDown,
  TrendingUp,
  X,
} from 'lucide-react';
import {
  formatPaise,
  getExpenseCategoryMeta,
} from '@/lib/expenses/expenseCalculations';
import { formatIsoDateTime } from '@/lib/dates/formatDate';
import { useIsClient } from '@/hooks/useIsClient';

function getStatusStyles(status) {
  if (status === 'creditor') {
    return {
      badge: 'bg-[#D5E4D4] text-[#173D32] border-[#B9D1B8]',
      banner: 'border-[#B9D1B8] bg-[#EEF6EE]',
      netText: 'text-[#173D32]',
      Icon: TrendingUp,
      label: 'Owed Money',
    };
  }
  if (status === 'debtor') {
    return {
      badge: 'bg-[#F9E1D3] text-[#8F431F] border-[#EBA77E]',
      banner: 'border-[#EBA77E] bg-[#FDF1EA]',
      netText: 'text-[#8F431F]',
      Icon: TrendingDown,
      label: 'Owes Money',
    };
  }
  return {
    badge: 'bg-[#EFECE3] text-[#5A635E] border-[#DFD8C8]',
    banner: 'border-[#E4DED0] bg-[#FCFBF7]',
    netText: 'text-[#5A635E]',
    Icon: CheckCircle2,
    label: 'Settled',
  };
}

export default function MemberBalanceExplanationModal({
  breakdown,
  allBreakdowns = [],
  memberNameMap,
  currency = 'INR',
  currentUserId,
  onSelectUser,
  onClose,
}) {
  const isClient = useIsClient();

  if (!breakdown) return null;

  const getName = (uid) => memberNameMap?.get(uid) || 'Member';
  const formatDate = (iso) =>
    formatIsoDateTime(iso, {
      timeZone: isClient ? undefined : 'UTC',
      includeYear: true,
    });

  const memberName = getName(breakdown.user_id);
  const isSelf = breakdown.user_id === currentUserId;
  const styles = getStatusStyles(breakdown.status);
  const StatusIcon = styles.Icon;

  const verdictText =
    breakdown.status === 'creditor'
      ? `${memberName} paid ${formatPaise(
          breakdown.netPaise,
          currency
        )} more than their consumed shares and is owed ${formatPaise(
          breakdown.netPaise,
          currency
        )}.`
      : breakdown.status === 'debtor'
      ? `${memberName} consumed ${formatPaise(
          Math.abs(breakdown.netPaise),
          currency
        )} more than they paid and owes ${formatPaise(
          Math.abs(breakdown.netPaise),
          currency
        )}.`
      : `${memberName}'s total paid matches their total consumed shares — balance is completely settled.`;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#10261F]/55 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="fairness-modal-title"
    >
      <div className="max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-2xl border border-[#E4DED0] bg-white p-6 shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-[#EFECE3] pb-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2
                id="fairness-modal-title"
                className="font-editorial text-2xl text-[#252B28]"
              >
                Balance Breakdown: {memberName}
                {isSelf && (
                  <span className="ml-1.5 font-sans text-sm font-medium text-[#5A635E]">
                    (You)
                  </span>
                )}
              </h2>
              <span
                className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-0.5 text-xs font-semibold ${styles.badge}`}
              >
                <StatusIcon className="h-3.5 w-3.5" />
                {styles.label}
              </span>
            </div>
            <p className="mt-1 text-xs text-[#5A635E]">
              Computed strictly from saved trip expenses and participant shares.
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close explanation"
            className="rounded-lg p-1.5 text-[#5A635E] transition hover:bg-[#F7F4EC] hover:text-[#252B28]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Member Quick Switcher */}
        {allBreakdowns.length > 1 && onSelectUser && (
          <div className="mt-4 flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-[11px] font-semibold uppercase tracking-wider text-[#7A837E]">
              Inspect member:
            </span>
            {allBreakdowns.map((item) => {
              const active = item.user_id === breakdown.user_id;
              return (
                <button
                  key={item.user_id}
                  type="button"
                  onClick={() => onSelectUser(item.user_id)}
                  className={`rounded-lg border px-2.5 py-1 text-xs font-semibold transition ${
                    active
                      ? 'border-[#173D32] bg-[#173D32] text-white'
                      : 'border-[#DFD8C8] bg-[#FCFBF7] text-[#5A635E] hover:bg-[#F7F4EC]'
                  }`}
                >
                  {getName(item.user_id)}
                  {item.user_id === currentUserId ? ' (You)' : ''}
                </button>
              );
            })}
          </div>
        )}

        {/* Formula Banner */}
        <div className={`mt-4 rounded-2xl border p-4 ${styles.banner}`}>
          <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#5A635E]">
            <Calculator className="h-4 w-4 text-[#173D32]" />
            Balance Formula
          </div>

          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-white/90 bg-white p-3">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#5A635E]">
                1. Total Paid
              </p>
              <p className="font-editorial mt-1 text-2xl text-[#252B28] tabular-nums">
                {formatPaise(breakdown.paidPaise, currency)}
              </p>
              <p className="text-[11px] text-[#5A635E]">
                Across {breakdown.paidExpenses.length}{' '}
                {breakdown.paidExpenses.length === 1 ? 'expense' : 'expenses'} fronted
              </p>
            </div>

            <div className="rounded-xl border border-white/90 bg-white p-3">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#5A635E]">
                2. Total Consumed (Share)
              </p>
              <p className="font-editorial mt-1 text-2xl text-[#252B28] tabular-nums">
                {formatPaise(breakdown.consumedPaise, currency)}
              </p>
              <p className="text-[11px] text-[#5A635E]">
                Across {breakdown.includedExpenses.length} included{' '}
                {breakdown.includedExpenses.length === 1 ? 'expense' : 'expenses'}
              </p>
            </div>

            <div className="rounded-xl border border-white/90 bg-white p-3">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#5A635E]">
                3. Net Balance (Paid − Consumed)
              </p>
              <p className={`font-editorial mt-1 text-2xl tabular-nums ${styles.netText}`}>
                {breakdown.netPaise > 0 ? '+' : ''}
                {formatPaise(breakdown.netPaise, currency)}
              </p>
              <p className="text-[11px] font-medium text-[#5A635E]">{styles.label}</p>
            </div>
          </div>

          <p className="mt-3 text-xs font-medium text-[#252B28]">{verdictText}</p>
        </div>

        <div className="mt-5 space-y-5">
          {/* Expenses Paid */}
          <section className="rounded-xl border border-[#E4DED0] p-4">
            <div className="mb-3 flex items-center justify-between gap-2">
              <h3 className="flex items-center gap-2 text-sm font-bold text-[#252B28]">
                <CreditCard className="h-4 w-4 text-[#173D32]" />
                Expenses Paid by {memberName} ({breakdown.paidExpenses.length})
              </h3>
              <span className="text-xs font-bold text-[#252B28] tabular-nums">
                {formatPaise(breakdown.paidPaise, currency)}
              </span>
            </div>

            {breakdown.paidExpenses.length === 0 ? (
              <p className="text-xs text-[#5A635E]">
                {memberName} did not pay upfront for any trip expenses.
              </p>
            ) : (
              <ul className="divide-y divide-[#EFECE3]">
                {breakdown.paidExpenses.map((item) => {
                  const catMeta = getExpenseCategoryMeta(item.expense.category);
                  return (
                    <li
                      key={item.expense.id}
                      className="flex flex-col gap-1.5 py-2.5 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-sm font-semibold text-[#252B28]">
                            {item.expense.title}
                          </span>
                          <span className="rounded-md bg-[#EFECE3] px-2 py-0.5 text-[11px] font-medium text-[#5A635E]">
                            {catMeta.label}
                          </span>
                          {!item.isAlsoConsumer && (
                            <span className="rounded-md bg-[#FDF1EA] px-2 py-0.5 text-[11px] font-semibold text-[#8F431F]">
                              Paid for others only
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[11px] text-[#5A635E]">
                          <span className="inline-flex items-center gap-1">
                            <Calendar className="h-3 w-3" />
                            {formatDate(item.expense.incurred_at)}
                          </span>
                          <span>· Split among {item.participantCount}</span>
                        </p>
                      </div>
                      <span className="shrink-0 text-sm font-bold text-[#173D32] tabular-nums">
                        +{formatPaise(item.amountPaise, currency)}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {/* Included Expenses */}
          <section className="rounded-xl border border-[#E4DED0] p-4">
            <div className="mb-3 flex items-center justify-between gap-2">
              <h3 className="flex items-center gap-2 text-sm font-bold text-[#252B28]">
                <Receipt className="h-4 w-4 text-[#173D32]" />
                Included in {memberName}&apos;s Share ({breakdown.includedExpenses.length})
              </h3>
              <span className="text-xs font-bold text-[#252B28] tabular-nums">
                {formatPaise(breakdown.consumedPaise, currency)}
              </span>
            </div>

            {breakdown.includedExpenses.length === 0 ? (
              <p className="text-xs text-[#5A635E]">
                {memberName} has no consumed expense shares in this trip.
              </p>
            ) : (
              <ul className="divide-y divide-[#EFECE3]">
                {breakdown.includedExpenses.map((item) => {
                  const catMeta = getExpenseCategoryMeta(item.expense.category);
                  const payerName = getName(item.expense.paid_by);
                  return (
                    <li
                      key={item.expense.id}
                      className="flex flex-col gap-1.5 py-2.5 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-sm font-semibold text-[#252B28]">
                            {item.expense.title}
                          </span>
                          <span className="rounded-md bg-[#EFECE3] px-2 py-0.5 text-[11px] font-medium text-[#5A635E]">
                            {catMeta.label}
                          </span>
                          <span className="rounded-md bg-[#EEF6EE] px-2 py-0.5 text-[11px] font-semibold text-[#173D32] capitalize">
                            {item.expense.split_type} split
                          </span>
                          {item.isAdminOverride && (
                            <span className="inline-flex items-center gap-0.5 rounded-md bg-[#FDF1EA] px-2 py-0.5 text-[11px] font-semibold text-[#8F431F]">
                              <ShieldCheck className="h-3 w-3" />
                              Admin override
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 text-[11px] text-[#5A635E]">
                          Total bill {formatPaise(item.expense.amount_paise, currency)} · Paid by{' '}
                          <strong className="font-semibold text-[#252B28]">
                            {item.paidByMe ? `${payerName} (You/Paid)` : payerName}
                          </strong>{' '}
                          · {item.participantCount} participants ·{' '}
                          {formatDate(item.expense.incurred_at)}
                        </p>
                      </div>
                      <span className="shrink-0 text-sm font-bold text-[#252B28] tabular-nums">
                        −{formatPaise(item.sharePaise, currency)}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {/* Excluded Expenses */}
          <section className="rounded-xl border border-[#E4DED0] bg-[#FCFBF7] p-4">
            <div className="mb-3 flex items-center justify-between gap-2">
              <h3 className="flex items-center gap-2 text-sm font-bold text-[#252B28]">
                <Ban className="h-4 w-4 text-[#7A837E]" />
                Excluded from {memberName}&apos;s Share ({breakdown.excludedExpenses.length})
              </h3>
              <span className="text-xs font-semibold text-[#5A635E] tabular-nums">
                {formatPaise(0, currency)} share
              </span>
            </div>

            {breakdown.excludedExpenses.length === 0 ? (
              <p className="text-xs text-[#5A635E]">
                {memberName} was included in all logged trip expenses.
              </p>
            ) : (
              <ul className="divide-y divide-[#E4DED0]">
                {breakdown.excludedExpenses.map((item) => {
                  const payerName = getName(item.expense.paid_by);
                  return (
                    <li
                      key={item.expense.id}
                      className="flex flex-col gap-1.5 py-2.5 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-sm font-semibold text-[#5A635E]">
                            {item.expense.title}
                          </span>
                          <span className="rounded-md bg-[#EFECE3] px-2 py-0.5 text-[11px] font-medium text-[#5A635E]">
                            {item.reasonLabel}
                          </span>
                        </div>
                        <p className="mt-0.5 text-[11px] text-[#5A635E]">
                          Total bill {formatPaise(item.expense.amount_paise, currency)} · Paid by{' '}
                          {payerName} · {formatDate(item.expense.incurred_at)}
                        </p>
                      </div>
                      <span className="shrink-0 text-xs font-semibold text-[#7A837E] tabular-nums">
                        {formatPaise(0, currency)}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {/* Resulting Settlement Transfers */}
          {(breakdown.incomingTransfers.length > 0 ||
            breakdown.outgoingTransfers.length > 0) && (
            <section className="rounded-xl border border-[#B9D1B8] bg-[#EEF6EE]/60 p-4">
              <h3 className="mb-2.5 text-sm font-bold text-[#252B28]">
                Resulting Settlement Transfers
              </h3>
              <ul className="space-y-2">
                {breakdown.incomingTransfers.map((t, idx) => (
                  <li
                    key={`in-${t.fromUserId}-${idx}`}
                    className="flex items-center justify-between rounded-lg border border-[#B9D1B8] bg-white px-3 py-2 text-xs"
                  >
                    <span className="flex items-center gap-1.5 font-medium text-[#252B28]">
                      <strong>{getName(t.fromUserId)}</strong>
                      <ArrowRight className="h-3.5 w-3.5 text-[#173D32]" />
                      <strong className="text-[#173D32]">{memberName}</strong>
                    </span>
                    <span className="font-bold text-[#173D32] tabular-nums">
                      +{formatPaise(t.amountPaise, currency)}
                    </span>
                  </li>
                ))}
                {breakdown.outgoingTransfers.map((t, idx) => (
                  <li
                    key={`out-${t.toUserId}-${idx}`}
                    className="flex items-center justify-between rounded-lg border border-[#EBA77E] bg-white px-3 py-2 text-xs"
                  >
                    <span className="flex items-center gap-1.5 font-medium text-[#252B28]">
                      <strong className="text-[#8F431F]">{memberName}</strong>
                      <ArrowRight className="h-3.5 w-3.5 text-[#8F431F]" />
                      <strong>{getName(t.toUserId)}</strong>
                    </span>
                    <span className="font-bold text-[#8F431F] tabular-nums">
                      −{formatPaise(t.amountPaise, currency)}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
