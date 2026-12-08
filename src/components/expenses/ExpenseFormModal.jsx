'use client';

import { useMemo, useState } from 'react';
import {
  AlertCircle,
  CalendarClock,
  CheckCircle2,
  Loader2,
  MapPin,
  Pin,
  Route,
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
import { formatRouteLegLabel } from '@/lib/expenses/destinationSummary';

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
  legs = [],
  defaultStopId = null,
  defaultRouteLegId = null,
  currency = 'INR',
  currentUserId,
  isAdmin = false,
  onClose,
  onSubmit,
}) {
  const defaultLocalDate = toDateTimeLocal(initialExpense?.incurred_at);
  const initialIso = toIsoFromLocal(defaultLocalDate);

  const orderedStops = useMemo(
    () => [...stops].sort((a, b) => (a.stop_order ?? 0) - (b.stop_order ?? 0)),
    [stops]
  );
  const orderedLegs = useMemo(
    () => [...legs].sort((a, b) => (a.leg_order ?? 0) - (b.leg_order ?? 0)),
    [legs]
  );
  const stopTitleMap = useMemo(
    () => new Map(orderedStops.map((s) => [s.id, s.title])),
    [orderedStops]
  );

  const initialLinkType = initialExpense?.stop_id
    ? 'stop'
    : initialExpense?.route_leg_id
    ? 'leg'
    : defaultStopId
    ? 'stop'
    : defaultRouteLegId
    ? 'leg'
    : 'none';

  const [title, setTitle] = useState(initialExpense?.title || '');
  const [amountInput, setAmountInput] = useState(
    initialExpense ? paiseToAmountString(initialExpense.amount_paise) : ''
  );
  const [category, setCategory] = useState(initialExpense?.category || 'food');
  const [incurredLocal, setIncurredLocal] = useState(defaultLocalDate);
  const [isFixedCost, setIsFixedCost] = useState(Boolean(initialExpense?.is_fixed_cost));
  const [linkType, setLinkType] = useState(initialLinkType);
  const [stopId, setStopId] = useState(
    initialExpense?.stop_id || defaultStopId || orderedStops[0]?.id || ''
  );
  const [routeLegId, setRouteLegId] = useState(
    initialExpense?.route_leg_id || defaultRouteLegId || orderedLegs[0]?.id || ''
  );
  const [paidBy, setPaidBy] = useState(
    initialExpense?.paid_by || currentUserId || members[0]?.user_id || ''
  );
  const [splitType, setSplitType] = useState(
    initialExpense?.split_type === 'exact' ? 'exact' : 'equal'
  );
  const [description, setDescription] = useState(initialExpense?.description || '');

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
      setSelectedIds(getAutoSelectedParticipantIds(uniqueMembers, nextIso));
      return;
    }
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
        stopId: linkType === 'stop' && stopId ? stopId : null,
        routeLegId: linkType === 'leg' && routeLegId ? routeLegId : null,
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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#10261F]/55 p-4 backdrop-blur-xs">
      <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-[#E4DED0] bg-white p-6 shadow-2xl">
        <div className="mb-5 flex items-start justify-between gap-3 border-b border-[#EFECE3] pb-4">
          <div>
            <h2 className="font-editorial text-2xl text-[#252B28]">
              {mode === 'edit' ? 'Edit Expense' : 'Record New Expense'}
            </h2>
            <p className="mt-0.5 text-xs text-[#5A635E]">
              Stored in exact integer paise so shares always sum cleanly to the bill total.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-[#5A635E] transition hover:bg-[#F7F4EC] hover:text-[#252B28]"
            aria-label="Close modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {error && (
          <div className="mb-4 flex items-start gap-2 rounded-xl border border-[#B43F2B]/25 bg-[#FFF7F5] px-3.5 py-2.5 text-sm text-[#8F2D1D]">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[#5A635E]">
                Title *
              </label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Homestay Advance Booking, Highway Toll, Dinner"
                className="w-full rounded-xl border border-[#DFD8C8] bg-[#FCFBF7] px-3.5 py-2.5 text-sm text-[#252B28] outline-none focus:border-[#173D32] focus:bg-white focus:ring-2 focus:ring-[#173D32]/15"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[#5A635E]">
                Amount ({currency}) *
              </label>
              <input
                type="text"
                inputMode="decimal"
                required
                value={amountInput}
                onChange={(e) => setAmountInput(e.target.value)}
                placeholder="e.g., 1250.50"
                className="w-full rounded-xl border border-[#DFD8C8] bg-[#FCFBF7] px-3.5 py-2.5 text-sm text-[#252B28] tabular-nums outline-none focus:border-[#173D32] focus:bg-white focus:ring-2 focus:ring-[#173D32]/15"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[#5A635E]">
                Category *
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full rounded-xl border border-[#DFD8C8] bg-[#FCFBF7] px-3.5 py-2.5 text-sm text-[#252B28] outline-none focus:border-[#173D32] focus:bg-white focus:ring-2 focus:ring-[#173D32]/15"
              >
                {EXPENSE_CATEGORIES.map((cat) => (
                  <option key={cat.value} value={cat.value}>
                    {cat.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[#5A635E]">
                Date & Time *
              </label>
              <div className="relative">
                <CalendarClock className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#7A837E]" />
                <input
                  type="datetime-local"
                  required
                  value={incurredLocal}
                  onChange={(e) => handleDateChange(e.target.value)}
                  className="w-full rounded-xl border border-[#DFD8C8] bg-[#FCFBF7] py-2.5 pr-3 pl-10 text-sm text-[#252B28] outline-none focus:border-[#173D32] focus:bg-white focus:ring-2 focus:ring-[#173D32]/15"
                />
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[#5A635E]">
                Paid By *
              </label>
              <select
                value={paidBy}
                onChange={(e) => setPaidBy(e.target.value)}
                className="w-full rounded-xl border border-[#DFD8C8] bg-[#FCFBF7] px-3.5 py-2.5 text-sm text-[#252B28] outline-none focus:border-[#173D32] focus:bg-white focus:ring-2 focus:ring-[#173D32]/15"
              >
                {uniqueMembers.map((member) => (
                  <option key={member.user_id} value={member.user_id}>
                    {getMemberDisplayName(member)}
                    {member.user_id === currentUserId ? ' (You)' : ''}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-2 rounded-xl border border-[#E4DED0] bg-[#FCFBF7] px-3.5 py-3">
              <label className="flex cursor-pointer items-center gap-2.5 text-sm font-medium text-[#252B28]">
                <input
                  type="checkbox"
                  checked={isFixedCost}
                  onChange={(e) => setIsFixedCost(e.target.checked)}
                  className="h-4 w-4 rounded border-[#DFD8C8] accent-[#173D32]"
                />
                <Pin className="h-4 w-4 text-[#173D32]" />
                <span>Fixed cost entered in advance (hotel, bus, group pass)</span>
              </label>
            </div>

            {(orderedStops.length > 0 || orderedLegs.length > 0) && (
              <div className="sm:col-span-2 rounded-xl border border-[#E4DED0] bg-[#FCFBF7] p-3.5">
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold uppercase tracking-wider text-[#5A635E]">
                    Link to Itinerary{' '}
                    <span className="font-normal lowercase text-[#8E9690]">(optional)</span>
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-[#EFECE3] p-1 text-xs">
                  <button
                    type="button"
                    onClick={() => setLinkType('none')}
                    className={`rounded-lg px-2.5 py-1.5 font-medium transition ${
                      linkType === 'none'
                        ? 'bg-white text-[#252B28] shadow-2xs'
                        : 'text-[#5A635E] hover:text-[#252B28]'
                    }`}
                  >
                    General Trip
                  </button>
                  <button
                    type="button"
                    disabled={orderedStops.length === 0}
                    onClick={() => {
                      setLinkType('stop');
                      if (!stopId && orderedStops[0]?.id) setStopId(orderedStops[0].id);
                    }}
                    className={`inline-flex items-center justify-center gap-1 rounded-lg px-2.5 py-1.5 font-medium transition disabled:cursor-not-allowed disabled:opacity-45 ${
                      linkType === 'stop'
                        ? 'bg-white text-[#173D32] shadow-2xs'
                        : 'text-[#5A635E] hover:text-[#252B28]'
                    }`}
                  >
                    <MapPin className="h-3.5 w-3.5" />
                    Destination
                  </button>
                  <button
                    type="button"
                    disabled={orderedLegs.length === 0}
                    onClick={() => {
                      setLinkType('leg');
                      if (!routeLegId && orderedLegs[0]?.id) setRouteLegId(orderedLegs[0].id);
                    }}
                    className={`inline-flex items-center justify-center gap-1 rounded-lg px-2.5 py-1.5 font-medium transition disabled:cursor-not-allowed disabled:opacity-45 ${
                      linkType === 'leg'
                        ? 'bg-white text-[#8F431F] shadow-2xs'
                        : 'text-[#5A635E] hover:text-[#252B28]'
                    }`}
                  >
                    <Route className="h-3.5 w-3.5" />
                    Travel Leg
                  </button>
                </div>

                {linkType === 'stop' && orderedStops.length > 0 && (
                  <div className="mt-2.5">
                    <select
                      value={stopId}
                      onChange={(e) => setStopId(e.target.value)}
                      aria-label="Related destination stop"
                      className="w-full rounded-xl border border-[#DFD8C8] bg-white px-3 py-2 text-sm text-[#252B28] outline-none focus:border-[#173D32]"
                    >
                      {orderedStops.map((s, idx) => (
                        <option key={s.id} value={s.id}>
                          {idx + 1}. {s.title}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {linkType === 'leg' && orderedLegs.length > 0 && (
                  <div className="mt-2.5">
                    <select
                      value={routeLegId}
                      onChange={(e) => setRouteLegId(e.target.value)}
                      aria-label="Related travel leg"
                      className="w-full rounded-xl border border-[#DFD8C8] bg-white px-3 py-2 text-sm text-[#252B28] outline-none focus:border-[#173D32]"
                    >
                      {orderedLegs.map((leg, idx) => (
                        <option key={leg.id} value={leg.id}>
                          Leg {idx + 1}: {formatRouteLegLabel(leg, stopTitleMap)}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Split Method */}
          <div>
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <label className="text-xs font-semibold uppercase tracking-wider text-[#5A635E]">
                Split Method
              </label>
              {splitType === 'exact' && (
                <button
                  type="button"
                  onClick={handlePrefillEqualInExactMode}
                  className="text-xs font-semibold text-[#173D32] hover:underline"
                >
                  Prefill equal amounts
                </button>
              )}
            </div>
            <div className="grid grid-cols-2 rounded-xl bg-[#EFECE3] p-1">
              <button
                type="button"
                onClick={() => setSplitType('equal')}
                className={`rounded-lg py-2 text-sm font-medium transition ${
                  splitType === 'equal'
                    ? 'bg-white text-[#252B28] shadow-xs'
                    : 'text-[#5A635E] hover:text-[#252B28]'
                }`}
              >
                Equal Split
              </button>
              <button
                type="button"
                onClick={() => setSplitType('exact')}
                className={`rounded-lg py-2 text-sm font-medium transition ${
                  splitType === 'exact'
                    ? 'bg-white text-[#252B28] shadow-xs'
                    : 'text-[#5A635E] hover:text-[#252B28]'
                }`}
              >
                Exact Amounts
              </button>
            </div>
          </div>

          {/* Participants & Timestamp Eligibility */}
          <div className="rounded-2xl border border-[#E4DED0] bg-[#FCFBF7] p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Users className="h-4 w-4 text-[#173D32]" />
                <span className="text-sm font-semibold text-[#252B28]">
                  Participants ({selectedIds.length} selected)
                </span>
              </div>

              <button
                type="button"
                onClick={handleSelectAutoEligible}
                className="text-xs font-semibold text-[#173D32] hover:underline"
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
                        ? 'border-[#173D32]/30 bg-white'
                        : 'border-[#E4DED0] bg-[#F7F4EC]/70'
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
                        className="h-4 w-4 rounded border-[#DFD8C8] accent-[#173D32] disabled:cursor-not-allowed"
                      />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-sm font-medium text-[#252B28]">
                            {getMemberDisplayName(member)}
                          </span>
                          {member.user_id === paidBy && (
                            <span className="rounded-md bg-[#EFECE3] px-2 py-0.5 text-[11px] font-semibold text-[#5A635E]">
                              Payer
                            </span>
                          )}
                          {member.eligibleByTimestamp ? (
                            <span className="rounded-md bg-[#D5E4D4] px-2 py-0.5 text-[11px] font-medium text-[#173D32]">
                              Eligible
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded-md bg-[#FDF1EA] px-2 py-0.5 text-[11px] font-medium text-[#8F431F]">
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
                          <span className="text-sm font-semibold text-[#252B28] tabular-nums">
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
                            className="w-28 rounded-lg border border-[#DFD8C8] bg-white px-2.5 py-1.5 text-right text-sm font-medium text-[#252B28] tabular-nums outline-none focus:border-[#173D32]"
                          />
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {parsedTotal.valid && parsedTotal.paise > 0 && (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#E4DED0] pt-2.5 text-xs">
                {splitPreview.valid ? (
                  <span className="inline-flex items-center gap-1.5 font-semibold text-[#173D32]">
                    <CheckCircle2 className="h-4 w-4" />
                    Shares match total ({formatPaise(parsedTotal.paise, currency)})
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 font-semibold text-[#8F431F]">
                    <AlertCircle className="h-4 w-4" />
                    {splitPreview.error}
                  </span>
                )}
              </div>
            )}
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[#5A635E]">
              Notes <span className="font-normal lowercase text-[#8E9690]">(optional)</span>
            </label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Receipt ref, booking ID, or context..."
              className="w-full rounded-xl border border-[#DFD8C8] bg-[#FCFBF7] px-3.5 py-2 text-sm text-[#252B28] outline-none focus:border-[#173D32] focus:bg-white focus:ring-2 focus:ring-[#173D32]/15"
            />
          </div>

          <div className="flex items-center justify-end gap-2.5 border-t border-[#EFECE3] pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-[#DFD8C8] px-4 py-2 text-sm font-medium text-[#5A635E] transition hover:bg-[#F7F4EC]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || !splitPreview.valid}
              className="inline-flex items-center gap-2 rounded-xl bg-[#173D32] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#112E26] disabled:cursor-not-allowed disabled:opacity-60"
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
