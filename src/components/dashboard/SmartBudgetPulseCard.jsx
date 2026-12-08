'use client';

import { useMemo } from 'react';
import {
  AlertTriangle,
  Bell,
  CheckCircle2,
  Pencil,
  Tag,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { evaluateBudgetPulse } from '@/lib/expenses/budgetPulse';

function getStatusStyles(status) {
  switch (status) {
    case 'exceeded':
      return {
        badge: 'bg-[#FFF0ED] text-[#8F2D1D] border border-[#B43F2B]/30',
        bar: 'bg-[#B43F2B]',
        alertBg: 'border-[#B43F2B]/30 bg-[#FFF7F5] text-[#8F2D1D]',
        iconColor: 'text-[#B43F2B]',
      };
    case 'limit':
    case 'warning':
      return {
        badge: 'bg-[#F9E1D3] text-[#8F431F] border border-[#EBA77E]/60',
        bar: 'bg-[#C76C41]',
        alertBg: 'border-[#EBA77E]/80 bg-[#FDF1EA] text-[#8F431F]',
        iconColor: 'text-[#C76C41]',
      };
    case 'caution':
      return {
        badge: 'bg-[#FDF1EA] text-[#8F431F] border border-[#EBA77E]/50',
        bar: 'bg-[#EBA77E]',
        alertBg: 'border-[#EBA77E]/70 bg-[#FDF1EA]/80 text-[#8F431F]',
        iconColor: 'text-[#8F431F]',
      };
    case 'info':
      return {
        badge: 'bg-[#D5E4D4] text-[#173D32] border border-[#B9D1B8]',
        bar: 'bg-[#173D32]',
        alertBg: 'border-[#B9D1B8] bg-[#EEF6EE] text-[#173D32]',
        iconColor: 'text-[#173D32]',
      };
    case 'healthy':
      return {
        badge: 'bg-[#EEF6EE] text-[#173D32] border border-[#B9D1B8]',
        bar: 'bg-[#173D32]',
        alertBg: 'border-[#B9D1B8] bg-[#EEF6EE] text-[#173D32]',
        iconColor: 'text-[#173D32]',
      };
    default:
      return {
        badge: 'bg-[#EFECE3] text-[#5A635E] border border-[#DFD8C8]',
        bar: 'bg-[#173D32]',
        alertBg: 'border-[#E4DED0] bg-[#FCFBF7] text-[#5A635E]',
        iconColor: 'text-[#5A635E]',
      };
  }
}

function getAlertTone(level) {
  if (level === 'exceeded') {
    return 'border-[#B43F2B]/30 bg-[#FFF7F5] text-[#8F2D1D]';
  }
  if (level === 'critical' || level === 'warning') {
    return 'border-[#EBA77E]/80 bg-[#FDF1EA] text-[#8F431F]';
  }
  if (level === 'caution') {
    return 'border-[#EBA77E]/60 bg-[#FCFBF7] text-[#8F431F]';
  }
  return 'border-[#B9D1B8] bg-[#EEF6EE]/80 text-[#173D32]';
}

export default function SmartBudgetPulseCard({
  budgetPaise = null,
  expenses = [],
  currency = 'INR',
  isAdmin = false,
  onEditBudget = null,
  onOpenInsights = null,
  variant = 'full',
}) {
  const pulse = useMemo(
    () => evaluateBudgetPulse({ budgetPaise, expenses, currency }),
    [budgetPaise, expenses, currency]
  );

  const styles = getStatusStyles(pulse.status);

  if (variant === 'compact') {
    if (!pulse.hasBudget) {
      return (
        <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E4DED0] bg-white px-5 py-3.5 shadow-[0_2px_10px_rgba(23,61,50,0.03)]">
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#EFECE3] text-[#173D32]">
              <Wallet className="h-4 w-4" />
            </span>
            <div>
              <p className="text-sm font-semibold text-[#252B28]">Smart Budget Pulse</p>
              <p className="text-xs text-[#5A635E]">
                {pulse.highestSpendingCategory
                  ? `Top category: ${pulse.highestSpendingCategory.label} (${pulse.highestSpendingCategory.formattedTotal}). Set a group budget for 50% / 75% / 90% / 100% alerts.`
                  : 'Set a group budget to track progress and automatic milestone alerts (50%, 75%, 90%, 100%).'}
              </p>
            </div>
          </div>
          {isAdmin && onEditBudget && (
            <button
              type="button"
              onClick={onEditBudget}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#173D32] px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-[#112E26]"
            >
              <Wallet className="h-3.5 w-3.5" />
              Set Budget
            </button>
          )}
        </section>
      );
    }

    return (
      <section className="rounded-2xl border border-[#E4DED0] bg-white p-4 shadow-[0_2px_10px_rgba(23,61,50,0.03)] sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <Wallet className="h-4 w-4 text-[#173D32]" />
            <h2 className="font-editorial text-lg text-[#252B28]">Smart Budget Pulse</h2>
            <span className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${styles.badge}`}>
              {pulse.statusLabel}
            </span>
            <span className="text-xs font-bold text-[#252B28] tabular-nums">
              {pulse.percentage}% used
            </span>
          </div>

          <div className="flex items-center gap-3 text-xs">
            {isAdmin && onEditBudget && (
              <button
                type="button"
                onClick={onEditBudget}
                className="inline-flex items-center gap-1 font-semibold text-[#5A635E] transition hover:text-[#173D32]"
              >
                <Pencil className="h-3 w-3" />
                Edit Budget
              </button>
            )}
            {onOpenInsights && (
              <button
                type="button"
                onClick={onOpenInsights}
                className="font-semibold text-[#173D32] hover:underline"
              >
                Full Pulse →
              </button>
            )}
          </div>
        </div>

        <div className="relative mt-3 h-2.5 w-full overflow-hidden rounded-full bg-[#EFECE3]">
          <div
            className={`h-full rounded-full transition-all duration-300 ${styles.bar}`}
            style={{ width: `${pulse.progressPercent}%` }}
          />
          {[50, 75, 90].map((tick) => (
            <span
              key={tick}
              aria-hidden="true"
              className="pointer-events-none absolute top-0 bottom-0 w-px bg-white/80"
              style={{ left: `${tick}%` }}
            />
          ))}
        </div>

        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-[#5A635E] tabular-nums">
          <span>
            Spent <strong className="text-[#252B28]">{pulse.formattedTotalSpent}</strong> of{' '}
            <strong className="text-[#252B28]">{pulse.formattedBudget}</strong>
          </span>
          <div className="flex flex-wrap items-center gap-3">
            {pulse.highestSpendingCategory && (
              <span>
                Top:{' '}
                <strong className="text-[#252B28]">
                  {pulse.highestSpendingCategory.label} (
                  {pulse.highestSpendingCategory.formattedTotal})
                </strong>
              </span>
            )}
            <span
              className={`font-semibold ${
                pulse.isOverBudget ? 'text-[#B43F2B]' : 'text-[#173D32]'
              }`}
            >
              {pulse.isOverBudget
                ? `${pulse.formattedOverspent} over budget`
                : `${pulse.formattedRemaining} remaining`}
            </span>
          </div>
        </div>

        {pulse.activeAlert && (
          <div
            className={`mt-3 flex items-start gap-2 rounded-xl border px-3 py-2 text-xs ${styles.alertBg}`}
          >
            {pulse.isOverBudget || pulse.activeAlert.threshold >= 90 ? (
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            ) : (
              <Bell className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            )}
            <span>
              <strong className="font-semibold">{pulse.activeAlert.title}:</strong>{' '}
              {pulse.activeAlert.message}
            </span>
          </div>
        )}
      </section>
    );
  }

  // Full variant (Insights)
  return (
    <section className="rounded-2xl border border-[#E4DED0] bg-white p-5 shadow-[0_2px_10px_rgba(23,61,50,0.03)] sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#EFECE3] pb-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-editorial flex items-center gap-2 text-xl text-[#252B28]">
              <Wallet className="h-4 w-4 text-[#173D32]" />
              Smart Budget Pulse
            </h2>
            <span className={`rounded-md px-2.5 py-0.5 text-[11px] font-semibold ${styles.badge}`}>
              {pulse.statusLabel}
            </span>
          </div>
          <p className="mt-0.5 text-xs text-[#5A635E]">
            Live budget health calculated automatically from stored group expenses with alerts at
            50%, 75%, 90%, and 100%.
          </p>
        </div>

        {isAdmin && onEditBudget && (
          <button
            type="button"
            onClick={onEditBudget}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#DFD8C8] bg-[#FCFBF7] px-3.5 py-2 text-xs font-semibold text-[#173D32] transition hover:bg-[#EFECE3]"
          >
            <Pencil className="h-3.5 w-3.5" />
            {pulse.hasBudget ? 'Update Budget' : 'Set Budget'}
          </button>
        )}
      </div>

      {/* 4 Key Figures */}
      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-[#E4DED0] bg-[#FCFBF7] p-3.5">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#5A635E]">
            Total Budget
          </p>
          <p className="mt-1.5 font-editorial text-2xl text-[#252B28] tabular-nums">
            {pulse.hasBudget ? pulse.formattedBudget : 'Not set'}
          </p>
          <p className="mt-0.5 text-[11px] text-[#5A635E]">
            {pulse.hasBudget
              ? pulse.isWithinBudget
                ? 'Group is within budget'
                : 'Group exceeds budget'
              : isAdmin
              ? 'Click Set Budget to enable alerts'
              : 'Ask trip admin to set a target'}
          </p>
        </div>

        <div className="rounded-xl border border-[#E4DED0] bg-[#FCFBF7] p-3.5">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#5A635E]">
            Amount Spent
          </p>
          <p className="mt-1.5 font-editorial text-2xl text-[#252B28] tabular-nums">
            {pulse.formattedTotalSpent}
          </p>
          <p className="mt-0.5 text-[11px] text-[#5A635E] tabular-nums">
            Fixed {pulse.formattedFixedSpent} · Regular {pulse.formattedRegularSpent}
          </p>
        </div>

        <div
          className={`rounded-xl border p-3.5 ${
            pulse.hasBudget && pulse.isOverBudget
              ? 'border-[#B43F2B]/30 bg-[#FFF7F5]'
              : 'border-[#E4DED0] bg-[#FCFBF7]'
          }`}
        >
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#5A635E]">
            {pulse.hasBudget && pulse.isOverBudget ? 'Over Budget By' : 'Remaining Budget'}
          </p>
          <p
            className={`mt-1.5 font-editorial text-2xl tabular-nums ${
              pulse.hasBudget && pulse.isOverBudget ? 'text-[#B43F2B]' : 'text-[#173D32]'
            }`}
          >
            {pulse.hasBudget
              ? pulse.isOverBudget
                ? pulse.formattedOverspent
                : pulse.formattedRemaining
              : '—'}
          </p>
          <p className="mt-0.5 text-[11px] text-[#5A635E] tabular-nums">
            {pulse.hasBudget
              ? `${pulse.percentage}% of total budget utilised`
              : 'Updates automatically per expense'}
          </p>
        </div>

        <div className="rounded-xl border border-[#E4DED0] bg-[#FCFBF7] p-3.5">
          <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-[#5A635E]">
            <span>Top Category</span>
            <Tag className="h-3.5 w-3.5 text-[#C76C41]" />
          </div>
          <p className="mt-1.5 truncate font-editorial text-2xl text-[#252B28]">
            {pulse.highestSpendingCategory ? pulse.highestSpendingCategory.label : 'None yet'}
          </p>
          <p className="mt-0.5 text-[11px] text-[#5A635E] tabular-nums">
            {pulse.highestSpendingCategory
              ? `${pulse.highestSpendingCategory.formattedTotal} (${pulse.highestSpendingCategory.percentageOfSpent}% of spend)`
              : 'Log an expense to analyze'}
          </p>
        </div>
      </div>

      {/* Progress Bar & Threshold Milestones */}
      {pulse.hasBudget ? (
        <div className="mt-5 space-y-4">
          <div>
            <div className="mb-1.5 flex items-center justify-between text-xs">
              <span className="font-semibold text-[#252B28]">Spending Progress</span>
              <span
                className={`font-bold tabular-nums ${
                  pulse.isOverBudget ? 'text-[#B43F2B]' : 'text-[#173D32]'
                }`}
              >
                {pulse.percentage}%
              </span>
            </div>

            <div className="relative h-3.5 w-full overflow-hidden rounded-full bg-[#EFECE3]">
              <div
                className={`h-full rounded-full transition-all duration-300 ${styles.bar}`}
                style={{ width: `${pulse.progressPercent}%` }}
              />
              {[50, 75, 90].map((tick) => (
                <span
                  key={tick}
                  aria-hidden="true"
                  className="pointer-events-none absolute top-0 bottom-0 w-0.5 bg-white/90"
                  style={{ left: `${tick}%` }}
                />
              ))}
            </div>

            <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
              {pulse.milestones.map((m) => (
                <div
                  key={m.threshold}
                  className={`flex items-center justify-between rounded-xl border px-3 py-2 text-xs ${
                    m.reached
                      ? m.threshold >= 90
                        ? 'border-[#EBA77E]/70 bg-[#FDF1EA] text-[#8F431F]'
                        : 'border-[#B9D1B8] bg-[#EEF6EE] text-[#173D32]'
                      : 'border-[#E4DED0] bg-[#FCFBF7] text-[#5A635E]'
                  }`}
                >
                  <span className="inline-flex items-center gap-1.5 font-semibold">
                    {m.reached ? (
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                    ) : (
                      <TrendingUp className="h-3.5 w-3.5 shrink-0 opacity-50" />
                    )}
                    {m.label}
                  </span>
                  <span className="text-[11px] font-medium tabular-nums">{m.formattedAmount}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Generated Threshold Alerts */}
          <div className="border-t border-[#EFECE3] pt-4">
            <div className="mb-2.5 flex items-center justify-between">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#5A635E]">
                Threshold Alerts ({pulse.alerts.length} active)
              </p>
              <span className="text-[11px] text-[#7A837E]">Triggers at 50%, 75%, 90%, 100%</span>
            </div>

            {pulse.alerts.length === 0 ? (
              <div className="flex items-center gap-2 rounded-xl border border-[#B9D1B8] bg-[#EEF6EE]/70 px-3.5 py-2.5 text-xs font-medium text-[#173D32]">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                Comfortable pace — spending is under 50% of the trip budget. No alerts triggered
                yet.
              </div>
            ) : (
              <ul className="space-y-2">
                {pulse.alerts.map((alert) => (
                  <li
                    key={alert.id}
                    className={`flex items-start gap-2.5 rounded-xl border px-3.5 py-2.5 text-xs ${getAlertTone(
                      alert.level
                    )}`}
                  >
                    {alert.level === 'exceeded' ||
                    alert.level === 'critical' ||
                    alert.level === 'warning' ? (
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                    ) : (
                      <Bell className="mt-0.5 h-4 w-4 shrink-0" />
                    )}
                    <div>
                      <p className="font-semibold">{alert.title}</p>
                      <p className="mt-0.5 opacity-90">{alert.message}</p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      ) : (
        <div className="mt-4 rounded-xl border border-dashed border-[#DFD8C8] bg-[#FCFBF7] px-4 py-3 text-xs text-[#5A635E]">
          No group budget target is configured yet.{' '}
          {isAdmin
            ? 'Set a trip budget to monitor utilisation and unlock automatic 50%, 75%, 90%, and 100% spending alerts.'
            : 'The trip admin can set a budget target from this card or the header strip.'}
        </div>
      )}
    </section>
  );
}
