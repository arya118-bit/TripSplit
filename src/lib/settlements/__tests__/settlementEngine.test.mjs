import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateEqualSplit } from '../../expenses/expenseCalculations.js';
import {
  buildTripSettlementPlan,
  calculateMemberBalances,
  partitionCreditorsAndDebtors,
  simplifyDebtsGreedy,
} from '../settlementEngine.js';

/** Helper: verifies that applying `transfers` settles every member's net balance to 0. */
function assertTransfersSettleAllBalances(balances, transfers) {
  const netAfter = new Map(balances.map((b) => [b.user_id, b.netPaise]));

  for (const t of transfers) {
    assert.ok(Number.isInteger(t.amountPaise) && t.amountPaise > 0);
    assert.notEqual(t.fromUserId, t.toUserId);
    netAfter.set(t.fromUserId, (netAfter.get(t.fromUserId) || 0) + t.amountPaise);
    netAfter.set(t.toUserId, (netAfter.get(t.toUserId) || 0) - t.amountPaise);
  }

  for (const [uid, remaining] of netAfter.entries()) {
    assert.equal(remaining, 0, `Expected remaining balance for ${uid} to be 0, got ${remaining}`);
  }
}

test('2-member trip: calculates paid, share, net balance, and single transfer', () => {
  const members = [{ user_id: 'alice' }, { user_id: 'bob' }];
  const expenses = [{ id: 'e1', paid_by: 'alice', amount_paise: 12000 }];
  const shares = [
    { expense_id: 'e1', user_id: 'alice', amount_paise: 6000 },
    { expense_id: 'e1', user_id: 'bob', amount_paise: 6000 },
  ];

  const plan = buildTripSettlementPlan(expenses, shares, members);

  assert.equal(plan.isBalanced, true);
  assert.equal(plan.netBalanceSumPaise, 0);
  assert.deepEqual(plan.creditors, [{ user_id: 'alice', amountPaise: 6000 }]);
  assert.deepEqual(plan.debtors, [{ user_id: 'bob', amountPaise: 6000 }]);
  assert.deepEqual(plan.transfers, [
    { fromUserId: 'bob', toUserId: 'alice', amountPaise: 6000 },
  ]);
  assertTransfersSettleAllBalances(plan.balances, plan.transfers);
});

test('3-member trip with mixed payers, positive/negative balances, and settled member', () => {
  const members = [{ user_id: 'a' }, { user_id: 'b' }, { user_id: 'c' }];
  // a pays 30000 split equally among a, b, c (10000 each)
  // b pays 10000 for b only (b's own snack) -> b net = 0
  const expenses = [
    { id: 'e1', paid_by: 'a', amount_paise: 30000 },
    { id: 'e2', paid_by: 'b', amount_paise: 10000 },
    { id: 'e3', paid_by: 'b', amount_paise: 20000 }, // b pays 20000 split a(10000), c(10000)
  ];
  const shares = [
    { expense_id: 'e1', user_id: 'a', amount_paise: 10000 },
    { expense_id: 'e1', user_id: 'b', amount_paise: 10000 },
    { expense_id: 'e1', user_id: 'c', amount_paise: 10000 },
    { expense_id: 'e2', user_id: 'b', amount_paise: 10000 },
    { expense_id: 'e3', user_id: 'a', amount_paise: 10000 },
    { expense_id: 'e3', user_id: 'c', amount_paise: 10000 },
  ];

  const plan = buildTripSettlementPlan(expenses, shares, members);
  const byId = Object.fromEntries(plan.balances.map((x) => [x.user_id, x]));

  // a: paid 30000, share 20000 -> +10000 (creditor)
  // b: paid 30000, share 20000 -> +10000 (creditor)
  // c: paid 0, share 20000 -> -20000 (debtor)
  assert.equal(byId.a.netPaise, 10000);
  assert.equal(byId.b.netPaise, 10000);
  assert.equal(byId.c.netPaise, -20000);
  assert.equal(plan.netBalanceSumPaise, 0);
  assert.equal(plan.transfers.length, 2);
  assertTransfersSettleAllBalances(plan.balances, plan.transfers);
});

test('5-member complex trip settles in at most N - 1 transactions with zero net sum', () => {
  const members = [
    { user_id: 'm1' },
    { user_id: 'm2' },
    { user_id: 'm3' },
    { user_id: 'm4' },
    { user_id: 'm5' },
  ];
  const expenses = [
    { id: 'e1', paid_by: 'm1', amount_paise: 50000 },
    { id: 'e2', paid_by: 'm2', amount_paise: 25000 },
    { id: 'e3', paid_by: 'm3', amount_paise: 15000 },
  ];
  const shares = [
    ...calculateEqualSplit(50000, ['m1', 'm2', 'm3', 'm4', 'm5']).map((s) => ({
      expense_id: 'e1',
      ...s,
    })),
    ...calculateEqualSplit(25000, ['m1', 'm2', 'm3', 'm4', 'm5']).map((s) => ({
      expense_id: 'e2',
      ...s,
    })),
    ...calculateEqualSplit(15000, ['m3', 'm4', 'm5']).map((s) => ({
      expense_id: 'e3',
      ...s,
    })),
  ];

  const plan = buildTripSettlementPlan(expenses, shares, members);
  assert.equal(plan.isBalanced, true);
  assert.equal(plan.netBalanceSumPaise, 0);
  assert.ok(plan.transfers.length <= members.length - 1);
  assertTransfersSettleAllBalances(plan.balances, plan.transfers);
});

test('handles pure 3-way circular debt (cancels completely to 0 transactions)', () => {
  const members = [{ user_id: 'a' }, { user_id: 'b' }, { user_id: 'c' }];
  // a pays 10000 for b, b pays 10000 for c, c pays 10000 for a
  const expenses = [
    { id: 'e1', paid_by: 'a', amount_paise: 10000 },
    { id: 'e2', paid_by: 'b', amount_paise: 10000 },
    { id: 'e3', paid_by: 'c', amount_paise: 10000 },
  ];
  const shares = [
    { expense_id: 'e1', user_id: 'b', amount_paise: 10000 },
    { expense_id: 'e2', user_id: 'c', amount_paise: 10000 },
    { expense_id: 'e3', user_id: 'a', amount_paise: 10000 },
  ];

  const plan = buildTripSettlementPlan(expenses, shares, members);

  assert.equal(plan.netBalanceSumPaise, 0);
  assert.equal(plan.creditors.length, 0);
  assert.equal(plan.debtors.length, 0);
  assert.equal(plan.settled.length, 3);
  assert.deepEqual(plan.transfers, []);
});

test('handles asymmetric 4-way circular debt and eliminates redundant edges', () => {
  const members = [{ user_id: 'a' }, { user_id: 'b' }, { user_id: 'c' }, { user_id: 'd' }];
  // a->b 40000, b->c 25000, c->d 15000, d->a 10000
  const expenses = [
    { id: 'e1', paid_by: 'a', amount_paise: 40000 },
    { id: 'e2', paid_by: 'b', amount_paise: 25000 },
    { id: 'e3', paid_by: 'c', amount_paise: 15000 },
    { id: 'e4', paid_by: 'd', amount_paise: 10000 },
  ];
  const shares = [
    { expense_id: 'e1', user_id: 'b', amount_paise: 40000 },
    { expense_id: 'e2', user_id: 'c', amount_paise: 25000 },
    { expense_id: 'e3', user_id: 'd', amount_paise: 15000 },
    { expense_id: 'e4', user_id: 'a', amount_paise: 10000 },
  ];

  const plan = buildTripSettlementPlan(expenses, shares, members);
  // Net: a=+30000, b=-15000, c=-10000, d=-5000 -> 3 direct transfers to 'a'
  assert.equal(plan.netBalanceSumPaise, 0);
  assert.equal(plan.transfers.length, 3);
  assert.deepEqual(plan.transfers, [
    { fromUserId: 'b', toUserId: 'a', amountPaise: 15000 },
    { fromUserId: 'c', toUserId: 'a', amountPaise: 10000 },
    { fromUserId: 'd', toUserId: 'a', amountPaise: 5000 },
  ]);
  assertTransfersSettleAllBalances(plan.balances, plan.transfers);
});

test('handles uneven rounding splits in paise without losing a single paisa', () => {
  const members = [{ user_id: 'u1' }, { user_id: 'u2' }, { user_id: 'u3' }];
  // Three uneven expenses paid by different members
  const expenses = [
    { id: 'e1', paid_by: 'u1', amount_paise: 10000 }, // ₹100.00 / 3
    { id: 'e2', paid_by: 'u2', amount_paise: 5000 }, // ₹50.00 / 3
    { id: 'e3', paid_by: 'u3', amount_paise: 100 }, // ₹1.00 / 3
  ];
  const shares = [
    ...calculateEqualSplit(10000, ['u1', 'u2', 'u3']).map((s) => ({ expense_id: 'e1', ...s })),
    ...calculateEqualSplit(5000, ['u1', 'u2', 'u3']).map((s) => ({ expense_id: 'e2', ...s })),
    ...calculateEqualSplit(100, ['u1', 'u2', 'u3']).map((s) => ({ expense_id: 'e3', ...s })),
  ];

  const plan = buildTripSettlementPlan(expenses, shares, members);

  assert.equal(plan.totalPaidPaise, 15100);
  assert.equal(plan.totalSharesPaise, 15100);
  assert.equal(plan.isBalanced, true);
  assert.equal(plan.netBalanceSumPaise, 0);
  assertTransfersSettleAllBalances(plan.balances, plan.transfers);
});

test('partitionCreditorsAndDebtors and simplifyDebtsGreedy enforce zero-sum balance', () => {
  const bal = calculateMemberBalances(
    [{ id: 'e1', paid_by: 'u1', amount_paise: 1000 }],
    [{ expense_id: 'e1', user_id: 'u2', amount_paise: 900 }],
    [{ user_id: 'u1' }, { user_id: 'u2' }]
  );

  assert.equal(bal.isBalanced, false);
  assert.equal(bal.netBalanceSumPaise, 100);

  const partitioned = partitionCreditorsAndDebtors(bal.balances);
  assert.equal(partitioned.creditors.length, 1);
  assert.equal(partitioned.debtors.length, 1);

  assert.throws(() => simplifyDebtsGreedy(bal.balances), /must equal 0 paise/);
});
