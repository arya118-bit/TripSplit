'use client';

import { Calendar, MapPin, Pencil, Pin, Route, ShieldCheck, Trash2 } from 'lucide-react';
import { formatPaise, getExpenseCategoryMeta } from '@/lib/expenses/expenseCalculations';
import { formatIsoDateTime } from '@/lib/dates/formatDate';
import { useIsClient } from '@/hooks/useIsClient';

export default function ExpenseCard({
  expense,
  shares = [],
  memberNameMap,
  stopTitleMap,
  legLabelMap,
  currency = 'INR',
  canEdit = false,
  canDelete = false,
  busy = false,
  onEdit,
  onDelete,
}) {
  const isClient = useIsClient();
  const formatDateTime = (isoString) =>
    formatIsoDateTime(isoString, {
      timeZone: isClient ? undefined : 'UTC',
      includeYear: true,
    });

  const categoryMeta = getExpenseCategoryMeta(expense.category);
  const payerName = memberNameMap.get(expense.paid_by) || 'Member';
  const payerInitials = payerName.slice(0, 2).toUpperCase();
  const adminIncludedSet = new Set(expense.admin_included_member_ids || []);
  const linkedStopTitle = expense.stop_id ? stopTitleMap?.get(expense.stop_id) : null;
  const linkedLegLabel = expense.route_leg_id ? legLabelMap?.get(expense.route_leg_id) : null;

  const participantCount = shares.length || expense.participant_ids?.length || 0;
  const payerOnlySelf =
    shares.length === 1 && shares[0]?.user_id === expense.paid_by;

  return (
    <div className="rounded-2xl border border-[#E4DED0] bg-white p-4 shadow-[0_2px_10px_rgba(23,61,50,0.03)] transition hover:border-[#C9C1AF] sm:p-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 items-start gap-3">
          {/* Payer Avatar */}
          <span
            title={`Paid by ${payerName}`}
            className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#D5E4D4] text-xs font-bold text-[#173D32]"
          >
            {payerInitials}
          </span>

          <div className="min-w-0 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-base font-semibold text-[#252B28]">{expense.title}</h3>
              <span className="rounded-md bg-[#EFECE3] px-2 py-0.5 text-[11px] font-medium text-[#5A635E]">
                {categoryMeta.label}
              </span>
              <span className="rounded-md bg-[#EEF6EE] px-2 py-0.5 text-[11px] font-semibold text-[#173D32] capitalize">
                {expense.split_type} split
              </span>
              {expense.is_fixed_cost && (
                <span className="inline-flex items-center gap-1 rounded-md bg-[#FDF1EA] px-2 py-0.5 text-[11px] font-semibold text-[#8F431F]">
                  <Pin className="h-3 w-3" />
                  Fixed / Advance
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1 text-xs text-[#5A635E]">
              <span>
                Paid by <strong className="font-semibold text-[#252B28]">{payerName}</strong>
              </span>
              <span className="inline-flex items-center gap-1">
                <Calendar className="h-3.5 w-3.5 text-[#8E9690]" />
                {formatDateTime(expense.incurred_at)}
              </span>
              <span
                className={`font-medium ${
                  payerOnlySelf ? 'text-[#5A635E]' : 'text-[#173D32]'
                }`}
              >
                {payerOnlySelf
                  ? 'Personal (settled)'
                  : `Shared · ${participantCount} ${
                      participantCount === 1 ? 'person' : 'people'
                    }`}
              </span>
              {linkedStopTitle && (
                <span className="inline-flex items-center gap-1 font-medium text-[#173D32]">
                  <MapPin className="h-3.5 w-3.5" />
                  {linkedStopTitle}
                </span>
              )}
              {linkedLegLabel && (
                <span className="inline-flex items-center gap-1 font-medium text-[#8F431F]">
                  <Route className="h-3.5 w-3.5" />
                  {linkedLegLabel}
                </span>
              )}
            </div>

            {expense.description && (
              <p className="text-xs leading-relaxed text-[#5A635E]">{expense.description}</p>
            )}
          </div>
        </div>

        <div className="flex items-center justify-between gap-3 sm:flex-col sm:items-end">
          <div className="text-left sm:text-right">
            <span className="font-editorial text-2xl text-[#252B28] tabular-nums">
              {formatPaise(expense.amount_paise, expense.currency || currency)}
            </span>
            <p className="text-[11px] font-medium text-[#173D32]">Paid</p>
          </div>

          {(canEdit || canDelete) && (
            <div className="flex items-center gap-1">
              {canEdit && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={onEdit}
                  aria-label={`Edit ${expense.title}`}
                  className="rounded-lg p-1.5 text-[#5A635E] transition hover:bg-[#F7F4EC] hover:text-[#173D32] disabled:opacity-40"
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
                  className="rounded-lg p-1.5 text-[#5A635E] transition hover:bg-[#FFF2EE] hover:text-[#B43F2B] disabled:opacity-40"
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
        <div className="mt-3.5 flex flex-wrap gap-1.5 border-t border-[#EFECE3] pt-3">
          {shares.map((share) => {
            const name = memberNameMap.get(share.user_id) || 'Member';
            const isAdminOverride = adminIncludedSet.has(share.user_id);

            return (
              <span
                key={share.id || share.user_id}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#E4DED0] bg-[#FCFBF7] px-2.5 py-1 text-xs text-[#5A635E]"
              >
                <span className="font-medium text-[#252B28]">{name}:</span>
                <span className="font-semibold text-[#173D32] tabular-nums">
                  {formatPaise(share.amount_paise, expense.currency || currency)}
                </span>
                {isAdminOverride && (
                  <span
                    title="Included explicitly by Trip Admin"
                    className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-[#8F431F]"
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
