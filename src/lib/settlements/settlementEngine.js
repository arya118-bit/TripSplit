/**
 * Deterministic balance calculation and greedy debt simplification engine.
 * All monetary values are integer paise (1 unit = 100 paise).
 */

function assertNonNegativeInteger(value, label) {
  if (!Number.isInteger(value) || value < 0) {
    throw new Error(`${label} must be a non-negative integer in paise.`);
  }
}

/**
 * Calculates each member's total paid, total expense shares, and net balance
 * (`paidPaise - sharePaise`) in integer paise.
 */
export function calculateMemberBalances(expenses = [], shares = [], members = []) {
  const paidByUser = new Map();
  const sharesByUser = new Map();
  let totalPaidPaise = 0;
  let totalSharesPaise = 0;

  for (const exp of expenses) {
    const amount = exp.amount_paise ?? 0;
    assertNonNegativeInteger(amount, 'Expense amount_paise');
    if (exp.paid_by) {
      paidByUser.set(exp.paid_by, (paidByUser.get(exp.paid_by) || 0) + amount);
      totalPaidPaise += amount;
    }
  }

  for (const share of shares) {
    const amount = share.amount_paise ?? 0;
    assertNonNegativeInteger(amount, 'Expense share amount_paise');
    if (share.user_id) {
      sharesByUser.set(share.user_id, (sharesByUser.get(share.user_id) || 0) + amount);
      totalSharesPaise += amount;
    }
  }

  const orderedMemberIds = [];
  const seen = new Set();

  for (const m of members) {
    if (m?.user_id && !seen.has(m.user_id)) {
      seen.add(m.user_id);
      orderedMemberIds.push(m.user_id);
    }
  }
  for (const uid of [...paidByUser.keys(), ...sharesByUser.keys()]) {
    if (!seen.has(uid)) {
      seen.add(uid);
      orderedMemberIds.push(uid);
    }
  }

  const balances = orderedMemberIds.map((userId) => {
    const paidPaise = paidByUser.get(userId) || 0;
    const sharePaise = sharesByUser.get(userId) || 0;
    const netPaise = paidPaise - sharePaise;
    const status = netPaise > 0 ? 'creditor' : netPaise < 0 ? 'debtor' : 'settled';

    return {
      user_id: userId,
      paidPaise,
      sharePaise,
      netPaise,
      status,
    };
  });

  const netBalanceSumPaise = balances.reduce((sum, b) => sum + b.netPaise, 0);

  return {
    balances,
    totalPaidPaise,
    totalSharesPaise,
    netBalanceSumPaise,
    isBalanced: netBalanceSumPaise === 0,
  };
}

/**
 * Separates member balances into sorted creditors (net > 0),
 * debtors (net < 0), and settled (net === 0).
 */
export function partitionCreditorsAndDebtors(balances = []) {
  const creditors = [];
  const debtors = [];
  const settled = [];

  for (const b of balances) {
    if (b.netPaise > 0) {
      creditors.push({ user_id: b.user_id, amountPaise: b.netPaise });
    } else if (b.netPaise < 0) {
      debtors.push({ user_id: b.user_id, amountPaise: Math.abs(b.netPaise) });
    } else {
      settled.push({ user_id: b.user_id, amountPaise: 0 });
    }
  }

  const compareDesc = (a, b) =>
    b.amountPaise - a.amountPaise || String(a.user_id).localeCompare(String(b.user_id));

  creditors.sort(compareDesc);
  debtors.sort(compareDesc);

  return { creditors, debtors, settled };
}

/**
 * Generates a simplified settlement plan (`fromUserId -> toUserId: amountPaise`)
 * using a greedy algorithm (pairing largest debtor with largest creditor at each step).
 * Eliminates circular debts and guarantees at most N - 1 transactions.
 */
export function simplifyDebtsGreedy(balances = []) {
  const netSum = balances.reduce((sum, b) => {
    if (!Number.isInteger(b.netPaise)) {
      throw new Error('All net balances must be integer paise.');
    }
    return sum + b.netPaise;
  }, 0);

  if (netSum !== 0) {
    throw new Error(
      `Cannot generate settlement plan: sum of net balances must equal 0 paise (got ${netSum}).`
    );
  }

  const { creditors, debtors } = partitionCreditorsAndDebtors(balances);
  const activeCreditors = creditors.map((c) => ({ ...c }));
  const activeDebtors = debtors.map((d) => ({ ...d }));

  const compareDesc = (a, b) =>
    b.amountPaise - a.amountPaise || String(a.user_id).localeCompare(String(b.user_id));

  const transfers = [];

  while (activeCreditors.length > 0 && activeDebtors.length > 0) {
    activeCreditors.sort(compareDesc);
    activeDebtors.sort(compareDesc);

    const topCreditor = activeCreditors[0];
    const topDebtor = activeDebtors[0];
    const settleAmount = Math.min(topCreditor.amountPaise, topDebtor.amountPaise);

    if (settleAmount > 0) {
      transfers.push({
        fromUserId: topDebtor.user_id,
        toUserId: topCreditor.user_id,
        amountPaise: settleAmount,
      });
    }

    topCreditor.amountPaise -= settleAmount;
    topDebtor.amountPaise -= settleAmount;

    if (topCreditor.amountPaise === 0) activeCreditors.shift();
    if (topDebtor.amountPaise === 0) activeDebtors.shift();
  }

  return transfers;
}

/**
 * Full deterministic pipeline from expenses, shares, and members to
 * per-member balances, creditors/debtors lists, and minimum settlement transfers.
 */
export function buildTripSettlementPlan(expenses = [], shares = [], members = []) {
  const balanceSummary = calculateMemberBalances(expenses, shares, members);
  const { creditors, debtors, settled } = partitionCreditorsAndDebtors(balanceSummary.balances);
  const transfers = simplifyDebtsGreedy(balanceSummary.balances);

  return {
    ...balanceSummary,
    creditors,
    debtors,
    settled,
    transfers,
  };
}
