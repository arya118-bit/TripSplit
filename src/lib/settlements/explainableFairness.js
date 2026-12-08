import { isMemberEligibleAt } from '../expenses/expenseCalculations.js';
import { buildTripSettlementPlan } from './settlementEngine.js';

/**
 * Resolves why a member does not have a share in an expense using only
 * saved trip membership timestamps and payer metadata.
 */
function resolveExclusionReason(expense, member, userId) {
  if (expense?.paid_by === userId) {
    return {
      code: 'paid_for_others',
      label: 'Paid for other members (excluded from your share)',
    };
  }

  if (member?.joined_at && !isMemberEligibleAt(member, expense?.incurred_at)) {
    const expenseMs = new Date(expense?.incurred_at || Date.now()).getTime();
    const joinedMs = new Date(member.joined_at).getTime();
    if (!Number.isNaN(expenseMs) && !Number.isNaN(joinedMs) && joinedMs > expenseMs) {
      return {
        code: 'joined_later',
        label: 'Joined trip after this expense',
      };
    }
    return {
      code: 'left_earlier',
      label: 'Left trip before this expense',
    };
  }

  return {
    code: 'not_in_split',
    label: 'Not included in this expense split',
  };
}

/**
 * Builds an explainable fairness breakdown for every trip member directly on top
 * of the deterministic settlement engine (`buildTripSettlementPlan`).
 * Introduces zero new financial rules and preserves all settlement transfers and balances.
 */
export function buildTripFairnessReport(expenses = [], shares = [], members = []) {
  const plan = buildTripSettlementPlan(expenses, shares, members);

  const memberMap = new Map();
  for (const m of members) {
    if (!m?.user_id) continue;
    const existing = memberMap.get(m.user_id);
    if (!existing || (!m.left_at && existing.left_at)) {
      memberMap.set(m.user_id, m);
    }
  }

  const sharesByExpenseId = new Map();
  for (const share of shares) {
    if (!share?.expense_id) continue;
    const list = sharesByExpenseId.get(share.expense_id) || [];
    list.push(share);
    sharesByExpenseId.set(share.expense_id, list);
  }

  const memberBreakdowns = plan.balances.map((balance) => {
    const userId = balance.user_id;
    const member = memberMap.get(userId) || null;

    const paidExpenses = [];
    const includedExpenses = [];
    const excludedExpenses = [];

    for (const expense of expenses) {
      const expenseShares = sharesByExpenseId.get(expense.id) || [];
      const userShares = expenseShares.filter((s) => s.user_id === userId);
      const hasShare = userShares.length > 0;
      const memberSharePaise = userShares.reduce(
        (sum, s) => sum + (s.amount_paise || 0),
        0
      );
      const participantCount =
        expenseShares.length > 0
          ? new Set(expenseShares.map((s) => s.user_id)).size
          : expense.participant_ids?.length || 0;
      const paidByMe = expense.paid_by === userId;
      const isAdminOverride = Boolean(
        expense.admin_included_member_ids?.includes(userId)
      );

      if (paidByMe) {
        paidExpenses.push({
          expense,
          amountPaise: expense.amount_paise || 0,
          participantCount,
          isAlsoConsumer: hasShare,
          memberSharePaise,
        });
      }

      if (hasShare) {
        includedExpenses.push({
          expense,
          sharePaise: memberSharePaise,
          paidByMe,
          paidAmountPaise: paidByMe ? expense.amount_paise || 0 : 0,
          netImpactPaise: (paidByMe ? expense.amount_paise || 0 : 0) - memberSharePaise,
          participantCount,
          isAdminOverride,
        });
      } else {
        const reason = resolveExclusionReason(expense, member, userId);
        excludedExpenses.push({
          expense,
          paidByMe,
          paidAmountPaise: paidByMe ? expense.amount_paise || 0 : 0,
          participantCount,
          reasonCode: reason.code,
          reasonLabel: reason.label,
        });
      }
    }

    const incomingTransfers = plan.transfers.filter((t) => t.toUserId === userId);
    const outgoingTransfers = plan.transfers.filter((t) => t.fromUserId === userId);

    const statusLabel =
      balance.status === 'creditor'
        ? 'Owed Money'
        : balance.status === 'debtor'
        ? 'Owes Money'
        : 'Settled';

    return {
      user_id: userId,
      member,
      paidPaise: balance.paidPaise,
      consumedPaise: balance.sharePaise,
      sharePaise: balance.sharePaise,
      netPaise: balance.netPaise,
      status: balance.status,
      statusLabel,
      paidExpenses,
      includedExpenses,
      excludedExpenses,
      incomingTransfers,
      outgoingTransfers,
    };
  });

  const breakdownByUserId = new Map(
    memberBreakdowns.map((entry) => [entry.user_id, entry])
  );

  return {
    plan,
    memberBreakdowns,
    breakdownByUserId,
    owedMembers: memberBreakdowns.filter((b) => b.status === 'creditor'),
    owingMembers: memberBreakdowns.filter((b) => b.status === 'debtor'),
    settledMembers: memberBreakdowns.filter((b) => b.status === 'settled'),
  };
}
