import { getCurrencySymbol } from '../route/travelModes.js';

export const EXPENSE_CATEGORIES = [
  { value: 'food', label: 'Food & Drinks' },
  { value: 'stay', label: 'Stay & Lodging' },
  { value: 'transport', label: 'Transport' },
  { value: 'activity', label: 'Activities & Tickets' },
  { value: 'shopping', label: 'Shopping' },
  { value: 'other', label: 'Other' },
];

export function getExpenseCategoryMeta(category) {
  return EXPENSE_CATEGORIES.find((c) => c.value === category) || EXPENSE_CATEGORIES[5];
}

/**
 * Deterministically converts a decimal currency string/number (e.g. "125.50")
 * into integer paise (12550) without IEEE-754 floating-point drift.
 */
export function parseAmountToPaise(input) {
  if (input === null || input === undefined) {
    return { valid: false, paise: null, error: 'Amount is required.' };
  }

  const raw = String(input).trim();
  if (!raw) {
    return { valid: false, paise: null, error: 'Amount is required.' };
  }

  if (!/^\d+(\.\d{1,2})?$/.test(raw)) {
    return {
      valid: false,
      paise: null,
      error: 'Enter a valid non-negative amount with up to 2 decimal places.',
    };
  }

  const [wholePart, fracPart = ''] = raw.split('.');
  const paddedFrac = fracPart.padEnd(2, '0');
  const paise = Number(wholePart) * 100 + Number(paddedFrac);

  if (!Number.isSafeInteger(paise)) {
    return { valid: false, paise: null, error: 'Amount is too large.' };
  }

  return { valid: true, paise, error: null };
}

export function paiseToAmountString(paise) {
  if (paise === null || paise === undefined || !Number.isFinite(Number(paise))) {
    return '0.00';
  }
  const intPaise = Math.round(Number(paise));
  const sign = intPaise < 0 ? '-' : '';
  const abs = Math.abs(intPaise);
  const whole = Math.floor(abs / 100);
  const frac = String(abs % 100).padStart(2, '0');
  return `${sign}${whole}.${frac}`;
}

export function formatPaise(paise, currencyCode = 'INR') {
  const symbol = getCurrencySymbol(currencyCode);
  const intPaise = Math.round(Number(paise || 0));
  const sign = intPaise < 0 ? '-' : '';
  const abs = Math.abs(intPaise);
  const whole = Math.floor(abs / 100);
  const frac = String(abs % 100).padStart(2, '0');
  const formattedWhole = whole.toLocaleString('en-IN');
  return `${sign}${symbol}${formattedWhole}.${frac}`;
}

/**
 * Splits `totalPaise` equally across `participantIds` using integer division.
 * Distributes the remainder (+1 paisa each) to the first `totalPaise % n` participants
 * so the sum of shares always equals `totalPaise`.
 */
export function calculateEqualSplit(totalPaise, participantIds = []) {
  if (!Number.isInteger(totalPaise) || totalPaise <= 0) {
    throw new Error('Expense total must be a positive integer in paise.');
  }

  const uniqueParticipants = [...new Set(participantIds.filter(Boolean))];
  if (uniqueParticipants.length === 0) {
    throw new Error('Select at least one participant to split the expense.');
  }

  const count = uniqueParticipants.length;
  const baseShare = Math.floor(totalPaise / count);
  const remainder = totalPaise % count;

  return uniqueParticipants.map((userId, index) => ({
    user_id: userId,
    amount_paise: baseShare + (index < remainder ? 1 : 0),
  }));
}

/**
 * Validates and builds exact-amount shares in integer paise.
 * Ensures every selected participant has an integer share >= 0 and
 * the sum of shares matches `totalPaise` exactly.
 */
export function validateAndBuildExactShares(
  totalPaise,
  participantIds = [],
  exactPaiseByUserId = {}
) {
  if (!Number.isInteger(totalPaise) || totalPaise <= 0) {
    return {
      valid: false,
      shares: [],
      totalSharesPaise: 0,
      differencePaise: totalPaise || 0,
      error: 'Expense total must be greater than 0.',
    };
  }

  const uniqueParticipants = [...new Set(participantIds.filter(Boolean))];
  if (uniqueParticipants.length === 0) {
    return {
      valid: false,
      shares: [],
      totalSharesPaise: 0,
      differencePaise: totalPaise,
      error: 'Select at least one participant.',
    };
  }

  const shares = [];
  let totalSharesPaise = 0;

  for (const userId of uniqueParticipants) {
    const amount = exactPaiseByUserId[userId];
    if (!Number.isInteger(amount) || amount < 0) {
      return {
        valid: false,
        shares: [],
        totalSharesPaise: 0,
        differencePaise: totalPaise,
        error: 'Each selected participant must have a valid non-negative share amount.',
      };
    }
    shares.push({ user_id: userId, amount_paise: amount });
    totalSharesPaise += amount;
  }

  const differencePaise = totalPaise - totalSharesPaise;

  if (differencePaise !== 0) {
    return {
      valid: false,
      shares,
      totalSharesPaise,
      differencePaise,
      error:
        differencePaise > 0
          ? `Exact shares are short by ${paiseToAmountString(differencePaise)}.`
          : `Exact shares exceed total by ${paiseToAmountString(Math.abs(differencePaise))}.`,
    };
  }

  return {
    valid: true,
    shares,
    totalSharesPaise,
    differencePaise: 0,
    error: null,
  };
}

function toDayKey(dateLike) {
  const d = new Date(dateLike);
  if (Number.isNaN(d.getTime())) return null;
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/**
 * Checks whether a trip member was active at `expenseDateInput`
 * using their `joined_at` and `left_at` timestamps.
 */
export function isMemberEligibleAt(member, expenseDateInput) {
  if (!member?.joined_at) return false;

  const isDateOnly =
    typeof expenseDateInput === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(expenseDateInput.trim());

  if (isDateOnly) {
    const expenseDay = expenseDateInput.trim();
    const joinedDay = toDayKey(member.joined_at);
    const leftDay = member.left_at ? toDayKey(member.left_at) : null;
    if (!joinedDay) return false;
    return joinedDay <= expenseDay && (leftDay === null || leftDay >= expenseDay);
  }

  const expenseMs = new Date(expenseDateInput || Date.now()).getTime();
  const joinedMs = new Date(member.joined_at).getTime();
  const leftMs = member.left_at ? new Date(member.left_at).getTime() : null;

  if (Number.isNaN(expenseMs) || Number.isNaN(joinedMs)) return false;

  return joinedMs <= expenseMs && (leftMs === null || leftMs >= expenseMs);
}

/**
 * Evaluates all trip members for participation in an expense at `expenseDateInput`.
 * Non-admins can only select timestamp-eligible members; admins can explicitly
 * include members who joined later or left earlier.
 */
export function evaluateMemberEligibility(members = [], expenseDateInput, options = {}) {
  const { isAdmin = false, adminIncludedIds = [] } = options;
  const adminIncludedSet = new Set(adminIncludedIds);

  return members.map((member) => {
    const eligibleByTimestamp = isMemberEligibleAt(member, expenseDateInput);

    let statusReason = 'eligible';
    if (!eligibleByTimestamp) {
      const expenseMs = new Date(expenseDateInput || Date.now()).getTime();
      const joinedMs = new Date(member.joined_at).getTime();
      statusReason = joinedMs > expenseMs ? 'joined_later' : 'left_earlier';
    }

    const isAdminIncluded = !eligibleByTimestamp && adminIncludedSet.has(member.user_id);

    return {
      ...member,
      eligibleByTimestamp,
      statusReason,
      isAdminIncluded,
      canSelect: eligibleByTimestamp || isAdmin,
    };
  });
}

/**
 * Returns default selected participant user IDs for a given expense timestamp
 * based on member `joined_at` and `left_at` timestamps.
 */
export function getAutoSelectedParticipantIds(members = [], expenseDateInput) {
  return members
    .filter((member) => isMemberEligibleAt(member, expenseDateInput))
    .map((member) => member.user_id);
}

/**
 * Computes deterministic trip-wide totals, category breakdown, and per-member
 * paid, share, and net balance in integer paise.
 */
export function summarizeTripExpenses(expenses = [], shares = [], members = []) {
  const totalTripPaise = expenses.reduce((sum, exp) => sum + (exp.amount_paise || 0), 0);
  const totalFixedCostPaise = expenses
    .filter((exp) => exp.is_fixed_cost)
    .reduce((sum, exp) => sum + (exp.amount_paise || 0), 0);

  const categoryTotalsPaise = {};
  for (const cat of EXPENSE_CATEGORIES) {
    categoryTotalsPaise[cat.value] = 0;
  }
  for (const exp of expenses) {
    const key = categoryTotalsPaise[exp.category] !== undefined ? exp.category : 'other';
    categoryTotalsPaise[key] += exp.amount_paise || 0;
  }

  const paidMap = new Map();
  const shareMap = new Map();

  for (const exp of expenses) {
    paidMap.set(exp.paid_by, (paidMap.get(exp.paid_by) || 0) + (exp.amount_paise || 0));
  }

  for (const share of shares) {
    shareMap.set(share.user_id, (shareMap.get(share.user_id) || 0) + (share.amount_paise || 0));
  }

  const memberIds = new Set([
    ...members.map((m) => m.user_id),
    ...paidMap.keys(),
    ...shareMap.keys(),
  ]);

  const memberBalances = [...memberIds].map((userId) => {
    const paidPaise = paidMap.get(userId) || 0;
    const sharePaise = shareMap.get(userId) || 0;
    return {
      user_id: userId,
      paidPaise,
      sharePaise,
      netPaise: paidPaise - sharePaise,
    };
  });

  const totalRegularCostPaise = totalTripPaise - totalFixedCostPaise;

  return {
    totalTripPaise,
    totalFixedCostPaise,
    totalRegularCostPaise,
    expenseCount: expenses.length,
    categoryTotalsPaise,
    memberBalances,
  };
}
