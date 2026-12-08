'use client';

import { Calendar, MapPin, Pencil, Pin, ShieldCheck, Trash2 } from 'lucide-react';
import { formatPaise, getExpenseCategoryMeta } from '@/lib/expenses/expenseCalculations';

function formatDateTime(isoString) {
  if (!isoString) return '';
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('en-IN', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(d);
}

export default function ExpenseCard({
  expense,
  shares = [],
  memberNameMap,
  stopTitleMap,
  currency = 'INR',
  canEdit = false,
  canDelete = false,
  busy = false,
  onEdit,
  onDelete,
}) {
  const categoryMeta = getExpenseCategoryMeta(expense.category);
  const payerName = memberNameMap.get(expense.paid_by) || 'Member';
  const adminIncludedSet = new Set(expense.admin_included_member_ids || []);
  const linkedStopTitle = expense.stop_id ? stopTitleMap.get(expense.stop_id) : null;

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs transition hover:border-slate-300 sm:p-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-base font-bold text-slate-900">{expense.title}</h3>
            <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
              {categoryMeta.label}
            </span>
            <span className="rounded-full bg-teal-50 px-2.5 py-0.5 text-xs font-semibold text-teal-800 capitalize">
              {expense.split_type} split
            </span>
            {expense.is_fixed_cost && (
              <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-indigo-700">
                <Pin className="h-3 w-3" />
                Fixed / Advance
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
            <span>
              Paid by <strong className="font-semibold text-slate-700">{payerName}</strong>
            </span>
            <span className="inline-flex items-center gap-1">
              <Calendar className="h-3.5 w-3.5 text-slate-400" />
              {formatDateTime(expense.incurred_at)}
            </span>
            {linkedStopTitle && (
              <span className="inline-flex items-center gap-1 text-teal-700">
                <MapPin className="h-3.5 w-3.5" />
                {linkedStopTitle}
              </span>
            )}
          </div>

          {expense.description && (
            <p className="text-xs text-slate-500">{expense.description}</p>
          )}
        </div>

        <div className="flex items-center justify-between gap-3 sm:flex-col sm:items-end">
          <span className="text-lg font-bold text-slate-900">
            {formatPaise(expense.amount_paise, expense.currency || currency)}
          </span>

          {(canEdit || canDelete) && (
            <div className="flex items-center gap-1">
              {canEdit && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={onEdit}
                  aria-label={`Edit ${expense.title}`}
                  className="rounded-lg p-1.5 text-slate-500 transition hover:bg-slate-100 hover:text-teal-700 disabled:opacity-40"
                >
                  <Pencil className="h-4 w-4" />
                </button>
              )}
              {canDelete && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={onDelete}
                  aria-label={`Delete ${expense.title}`}
                  className="rounded-lg p-1.5 text-slate-500 transition hover:bg-red-50 hover:text-red-600 disabled:opacity-40"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Individual Shares */}
      {shares.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-1.5 border-t border-slate-100 pt-3">
          {shares.map((share) => {
            const name = memberNameMap.get(share.user_id) || 'Member';
            const isAdminOverride = adminIncludedSet.has(share.user_id);

            return (
              <span
                key={share.id || share.user_id}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs text-slate-700"
              >
                <span className="font-medium">{name}:</span>
                <span className="font-semibold text-slate-900">
                  {formatPaise(share.amount_paise, expense.currency || currency)}
                </span>
                {isAdminOverride && (
                  <span
                    title="Included explicitly by Trip Admin"
                    className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-amber-700"
                  >
                    <ShieldCheck className="h-3 w-3" />
                    Admin
                  </span>
                )}
              </span>
            );
          })}
        </div>
      )}
    </div>
  );
}
