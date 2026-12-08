'use client';

import { useMemo, useState } from 'react';
import {
  AlertCircle,
  CalendarClock,
  CheckCircle2,
  Loader2,
  Pin,
  ShieldAlert,
  Users,
  X,
} from 'lucide-react';
import {
  EXPENSE_CATEGORIES,
  calculateEqualSplit,
  evaluateMemberEligibility,
  formatPaise,
  getAutoSelectedParticipantIds,
  isMemberEligibleAt,
  paiseToAmountString,
  parseAmountToPaise,
  validateAndBuildExactShares,
} from '@/lib/expenses/expenseCalculations';

function toDateTimeLocal(isoString) {
  const date = isoString ? new Date(isoString) : new Date();
  if (Number.isNaN(date.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours()
  )}:${pad(date.getMinutes())}`;
}

function toIsoFromLocal(localValue) {
  if (!localValue) return new Date().toISOString();
  const d = new Date(localValue);
  return Number.isNaN(d.getTime()) ? new Date().toISOString() : d.toISOString();
}

function getMemberDisplayName(member) {
  return (
    member?.profile?.full_name?.trim() ||
    member?.profile?.email?.split('@')[0] ||
    'Member'
  );
}

export default function ExpenseFormModal({
  mode = 'add',
  initialExpense = null,
  initialShares = [],
  members = [],
  stops = [],
  currency = 'INR',
  currentUserId,
  isAdmin = false,
  onClose,
  onSubmit,
}) {
  const defaultLocalDate = toDateTimeLocal(initialExpense?.incurred_at);
  const initialIso = toIsoFromLocal(defaultLocalDate);

  const [title, setTitle] = useState(initialExpense?.title || '');
  const [amountInput, setAmountInput] = useState(
    initialExpense ? paiseToAmountString(initialExpense.amount_paise) : ''
  );
  const [category, setCategory] = useState(initialExpense?.category || 'food');
  const [incurredLocal, setIncurredLocal] = useState(defaultLocalDate);
  const [isFixedCost, setIsFixedCost] = useState(Boolean(initialExpense?.is_fixed_cost));
  const [stopId, setStopId] = useState(initialExpense?.stop_id || '');
  const [paidBy, setPaidBy] = useState(
    initialExpense?.paid_by || currentUserId || members[0]?.user_id || ''
  );
  const [splitType, setSplitType] = useState(
    initialExpense?.split_type === 'exact' ? 'exact' : 'equal'
  );
  const [description, setDescription] = useState(initialExpense?.description || '');

  // Deduplicate trip_members by user_id (prefer active row, else latest joined_at)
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

  const [selectedIds, setSelectedIds] = useState(() => {
    if (initialExpense && initialShares.length > 0) {
      return initialShares.map((s) => s.user_id);
    }
    return getAutoSelectedParticipantIds(uniqueMembers, initialIso);
  });

  const [exactInputs, setExactInputs] = useState(() => {
    const map = {};
    for (const share of initialShares) {
      map[share.user_id] = paiseToAmountString(share.amount_paise);
    }
    return map;
  });

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [hasManualSelection, setHasManualSelection] = useState(mode === 'edit');

  const incurredIso = useMemo(() => toIsoFromLocal(incurredLocal), [incurredLocal]);

  const evaluatedMembers = useMemo(
    () =>
      evaluateMemberEligibility(uniqueMembers, incurredIso, {
        isAdmin,
        adminIncludedIds: selectedIds,
      }),
    [uniqueMembers, incurredIso, isAdmin, selectedIds]
  );

  const parsedTotal = useMemo(() => parseAmountToPaise(amountInput), [amountInput]);

  // Live deterministic split preview
  const splitPreview = useMemo(() => {
    if (!parsedTotal.valid || parsedTotal.paise <= 0) {
      return { valid: false, shares: [], error: parsedTotal.error || 'Enter a positive amount.' };
    }
    if (selectedIds.length === 0) {
      return { valid: false, shares: [], error: 'Select at least one participant.' };
    }

    if (splitType === 'equal') {
      try {
        const shares = calculateEqualSplit(parsedTotal.paise, selectedIds);
        return { valid: true, shares, error: null };
      } catch (err) {
        return { valid: false, shares: [], error: err.message };
      }
    }

    const exactPaiseByUser = {};
    for (const uid of selectedIds) {
      const parsedShare = parseAmountToPaise(exactInputs[uid] ?? '0');
      if (!parsedShare.valid) {
        return {
          valid: false,
          shares: [],
          differencePaise: parsedTotal.paise,
          error: parsedShare.error,
        };
      }
      exactPaiseByUser[uid] = parsedShare.paise;
    }

    return validateAndBuildExactShares(parsedTotal.paise, selectedIds, exactPaiseByUser);
  }, [parsedTotal, selectedIds, splitType, exactInputs]);

  const shareByUserId = useMemo(
    () => new Map((splitPreview.shares || []).map((s) => [s.user_id, s.amount_paise])),
    [splitPreview.shares]
  );

  function handleDateChange(nextLocal) {
    setIncurredLocal(nextLocal);
    const nextIso = toIsoFromLocal(nextLocal);
    if (!hasManualSelection) {
      // Automatically select eligible trip members based on joining/leaving timestamps
      setSelectedIds(getAutoSelectedParticipantIds(uniqueMembers, nextIso));
      return;
    }
    // Preserve manual/admin selections; for non-admins, drop anyone no longer eligible
    if (!isAdmin) {
      const eligibleSet = new Set(
        uniqueMembers.filter((m) => isMemberEligibleAt(m, nextIso)).map((m) => m.user_id)
      );
      setSelectedIds((prev) => prev.filter((id) => eligibleSet.has(id)));
    }
  }

  function handleSelectAutoEligible() {
    setHasManualSelection(false);
    setSelectedIds(getAutoSelectedParticipantIds(uniqueMembers, incurredIso));
  }

  function toggleParticipant(member) {
    if (!member.canSelect) return;
    setHasManualSelection(true);
    setSelectedIds((prev) =>
      prev.includes(member.user_id)
        ? prev.filter((id) => id !== member.user_id)
        : [...prev, member.user_id]
    );
  }

  function handlePrefillEqualInExactMode() {
    if (!parsedTotal.valid || parsedTotal.paise <= 0 || selectedIds.length === 0) return;
    const equalShares = calculateEqualSplit(parsedTotal.paise, selectedIds);
    const nextInputs = { ...exactInputs };
    for (const s of equalShares) {
      nextInputs[s.user_id] = paiseToAmountString(s.amount_paise);
    }
    setExactInputs(nextInputs);
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');

    if (!title.trim()) {
      setError('Expense title is required.');
      return;
    }
    if (!parsedTotal.valid || parsedTotal.paise <= 0) {
      setError(parsedTotal.error || 'Amount must be greater than 0.');
      return;
    }
    if (!paidBy) {
      setError('Select who paid for this expense.');
      return;
    }
    if (!splitPreview.valid) {
      setError(splitPreview.error || 'Please verify participant shares.');
      return;
    }

    // Track any participants explicitly included by an Admin outside their timestamp window
    const ineligibleSelected = evaluatedMembers
      .filter((m) => selectedIds.includes(m.user_id) && !m.eligibleByTimestamp)
      .map((m) => m.user_id);

    if (ineligibleSelected.length > 0 && !isAdmin) {
      setError('Only trip admins can include members outside their active membership window.');
      return;
    }

    setSubmitting(true);
    try {
      await onSubmit({
        title: title.trim(),
        amountPaise: parsedTotal.paise,
        category,
        incurredAt: incurredIso,
        isFixedCost,
        stopId: stopId || null,
        paidBy,
        splitType,
        description: description.trim() || null,
        shares: splitPreview.shares,
        adminIncludedMemberIds: ineligibleSelected,
      });
      onClose();
    } catch (err) {
      setError(err?.message || 'Could not save expense.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
      <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-5 shadow-xl sm:p-6">
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              {mode === 'edit' ? 'Edit Expense' : 'Add Expense'}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Stored in exact integer paise so shares always sum cleanly to the total.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
            aria-label="Close modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {error && (
          <div className="mb-4 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="mb-1.5 block text-sm font-medium text-slate-700">
                Title *
              </label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Homestay Advance Booking, Highway Toll, Dinner"
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-teal-500 focus:ring-2 focus:ring-teal-500/20"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-sm font-medium text-slate-700">
                Amount ({currency}) *
              </label>
              <input
                type="text"
                inputMode="decimal"
                required
                value={amountInput}
                onChange={(e) => setAmountInput(e.target.value)}
                placeholder="e.g., 1250.50"
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-teal-500 focus:ring-2 focus:ring-teal-500/20"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-sm font-medium text-slate-700">
                Category *
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-teal-500 focus:ring-2 focus:ring-teal-500/20"
              >
                {EXPENSE_CATEGORIES.map((cat) => (
                  <option key={cat.value} value={cat.value}>
                    {cat.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-sm font-medium text-slate-700">
                Date & Time *
              </label>
              <div className="relative">
                <CalendarClock className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="datetime-local"
                  required
                  value={incurredLocal}
                  onChange={(e) => handleDateChange(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 py-2.5 pr-3 pl-9 text-sm text-slate-900 outline-none focus:border-teal-500 focus:ring-2 focus:ring-teal-500/20"
                />
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-sm font-medium text-slate-700">
                Paid By *
              </label>
              <select
                value={paidBy}
                onChange={(e) => setPaidBy(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-teal-500 focus:ring-2 focus:ring-teal-500/20"
              >
                {uniqueMembers.map((member) => (
                  <option key={member.user_id} value={member.user_id}>
                    {getMemberDisplayName(member)}
                    {member.user_id === currentUserId ? ' (You)' : ''}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-2 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3">
              <label className="flex cursor-pointer items-center gap-2.5 text-sm font-medium text-slate-800">
                <input
                  type="checkbox"
                  checked={isFixedCost}
                  onChange={(e) => setIsFixedCost(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-teal-600 focus:ring-teal-500"
                />
                <Pin className="h-4 w-4 text-teal-600" />
                <span>Fixed cost entered in advance (hotel, bus, group pass)</span>
              </label>

              {stops.length > 0 && (
                <select
                  value={stopId}
                  onChange={(e) => setStopId(e.target.value)}
                  aria-label="Related stop"
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700 outline-none focus:border-teal-500"
                >
                  <option value="">Any / General Trip</option>
                  {stops.map((s) => (
                    <option key={s.id} value={s.id}>
                      Stop: {s.title}
                    </option>
                  ))}
                </select>
              )}
            </div>
          </div>

          {/* Split Mode */}
          <div>
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <label className="text-sm font-medium text-slate-700">Split Method</label>
              {splitType === 'exact' && (
                <button
                  type="button"
                  onClick={handlePrefillEqualInExactMode}
                  className="text-xs font-semibold text-teal-700 hover:text-teal-800"
                >
                  Prefill equal amounts
                </button>
              )}
            </div>
            <div className="grid grid-cols-2 rounded-xl bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => setSplitType('equal')}
                className={`rounded-lg py-2 text-sm font-medium transition ${
                  splitType === 'equal'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Equal Split
              </button>
              <button
                type="button"
                onClick={() => setSplitType('exact')}
                className={`rounded-lg py-2 text-sm font-medium transition ${
                  splitType === 'exact'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Exact Amounts
              </button>
            </div>
          </div>

          {/* Participants & Timestamp Eligibility */}
          <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Users className="h-4 w-4 text-teal-600" />
                <span className="text-sm font-semibold text-slate-900">
                  Participants ({selectedIds.length} selected)
                </span>
              </div>

              <button
                type="button"
                onClick={handleSelectAutoEligible}
                className="text-xs font-semibold text-teal-700 hover:text-teal-800"
              >
                Auto-select by timestamp
              </button>
            </div>

            <div className="space-y-2">
              {evaluatedMembers.map((member) => {
                const isSelected = selectedIds.includes(member.user_id);
                const computedShare = shareByUserId.get(member.user_id);

                return (
                  <div
                    key={member.user_id}
                    className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2.5 transition ${
                      isSelected
                        ? 'border-teal-200 bg-white'
                        : 'border-slate-200/80 bg-slate-100/60'
                    }`}
                  >
                    <label
                      className={`flex flex-1 items-center gap-2.5 ${
                        member.canSelect ? 'cursor-pointer' : 'cursor-not-allowed opacity-70'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={isSelected}
                        disabled={!member.canSelect}
                        onChange={() => toggleParticipant(member)}
                        className="h-4 w-4 rounded border-slate-300 text-teal-600 focus:ring-teal-500 disabled:cursor-not-allowed"
                      />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-sm font-medium text-slate-900">
                            {getMemberDisplayName(member)}
                          </span>
                          {member.user_id === paidBy && (
                            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600">
                              Payer
                            </span>
                          )}
                          {member.eligibleByTimestamp ? (
                            <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
                              Eligible
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800">
                              <ShieldAlert className="h-3 w-3" />
                              {member.statusReason === 'joined_later'
                                ? 'Joined later'
                                : 'Left earlier'}
                              {isAdmin ? ' · Admin can include' : ' · Admin only'}
                            </span>
                          )}
                        </div>
                      </div>
                    </label>

                    {isSelected && (
                      <div className="flex items-center gap-2">
                        {splitType === 'equal' ? (
                          <span className="text-sm font-semibold text-slate-800">
                            {computedShare !== undefined
                              ? formatPaise(computedShare, currency)
                              : '—'}
                          </span>
                        ) : (
                          <input
                            type="text"
                            inputMode="decimal"
                            value={exactInputs[member.user_id] ?? ''}
                            onChange={(e) =>
                              setExactInputs((prev) => ({
                                ...prev,
                                [member.user_id]: e.target.value,
                              }))
                            }
                            placeholder="0.00"
                            aria-label={`Exact share for ${getMemberDisplayName(member)}`}
                            className="w-28 rounded-lg border border-slate-200 px-2.5 py-1.5 text-right text-sm font-medium text-slate-900 outline-none focus:border-teal-500"
                          />
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Share Validation Footer */}
            {parsedTotal.valid && parsedTotal.paise > 0 && (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-2.5 text-xs">
                {splitPreview.valid ? (
                  <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700">
                    <CheckCircle2 className="h-4 w-4" />
                    Shares match total ({formatPaise(parsedTotal.paise, currency)})
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 font-semibold text-amber-700">
                    <AlertCircle className="h-4 w-4" />
                    {splitPreview.error}
                  </span>
                )}
              </div>
            )}
          </div>

          <div>
            <label className="mb-1.5 block text-sm font-medium text-slate-700">
              Notes <span className="text-xs font-normal text-slate-400">(optional)</span>
            </label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Receipt ref, booking ID, or context..."
              className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm text-slate-900 outline-none focus:border-teal-500 focus:ring-2 focus:ring-teal-500/20"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || !splitPreview.valid}
              className="inline-flex items-center gap-2 rounded-xl bg-teal-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-teal-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
              {mode === 'edit' ? 'Save Expense' : 'Add Expense'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
