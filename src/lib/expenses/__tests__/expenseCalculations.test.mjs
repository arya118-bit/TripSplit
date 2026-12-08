import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateEqualSplit,
  evaluateMemberEligibility,
  formatPaise,
  getAutoSelectedParticipantIds,
  isMemberEligibleAt,
  paiseToAmountString,
  parseAmountToPaise,
  summarizeTripExpenses,
  validateAndBuildExactShares,
} from '../expenseCalculations.js';

test('parseAmountToPaise converts decimal strings deterministically without float drift', () => {
  assert.deepEqual(parseAmountToPaise('19.99'), { valid: true, paise: 1999, error: null });
  assert.deepEqual(parseAmountToPaise('100'), { valid: true, paise: 10000, error: null });
  assert.deepEqual(parseAmountToPaise('0.5'), { valid: true, paise: 50, error: null });
  assert.equal(parseAmountToPaise('10.123').valid, false);
  assert.equal(parseAmountToPaise('-5').valid, false);
  assert.equal(paiseToAmountString(1999), '19.99');
  assert.equal(formatPaise(10050, 'INR'), '₹100.50');
});

test('equal split where payer is part of the split and amount divides unevenly', () => {
  // ₹100.00 (10000 paise) split equally among 3 members including payer u1
  const shares = calculateEqualSplit(10000, ['u1', 'u2', 'u3']);

  assert.deepEqual(shares, [
    { user_id: 'u1', amount_paise: 3334 },
    { user_id: 'u2', amount_paise: 3333 },
    { user_id: 'u3', amount_paise: 3333 },
  ]);

  const total = shares.reduce((sum, s) => sum + s.amount_paise, 0);
  assert.equal(total, 10000);
});

test('equal split handles very small uneven amounts (e.g. ₹1.00 among 3 people)', () => {
  const shares = calculateEqualSplit(100, ['u1', 'u2', 'u3']);
  assert.deepEqual(shares, [
    { user_id: 'u1', amount_paise: 34 },
    { user_id: 'u2', amount_paise: 33 },
    { user_id: 'u3', amount_paise: 33 },
  ]);
  assert.equal(shares.reduce((s, x) => s + x.amount_paise, 0), 100);
});

test('equal split where payer is NOT a participant (only selected members participate)', () => {
  // u1 paid ₹250.01 (25001 paise) solely for u2 and u3
  const selectedParticipants = ['u2', 'u3'];
  const shares = calculateEqualSplit(25001, selectedParticipants);

  assert.deepEqual(shares, [
    { user_id: 'u2', amount_paise: 12501 },
    { user_id: 'u3', amount_paise: 12500 },
  ]);
  assert.equal(shares.some((s) => s.user_id === 'u1'), false);
  assert.equal(shares.reduce((s, x) => s + x.amount_paise, 0), 25001);
});

test('exact split validates total shares match expense amount strictly', () => {
  const invalidShort = validateAndBuildExactShares(15000, ['u1', 'u2'], {
    u1: 10000,
    u2: 4000,
  });
  assert.equal(invalidShort.valid, false);
  assert.equal(invalidShort.differencePaise, 1000);

  const invalidOver = validateAndBuildExactShares(15000, ['u1', 'u2'], {
    u1: 10000,
    u2: 6000,
  });
  assert.equal(invalidOver.valid, false);
  assert.equal(invalidOver.differencePaise, -1000);

  const valid = validateAndBuildExactShares(15000, ['u1', 'u2', 'u3'], {
    u1: 7500,
    u2: 5000,
    u3: 2500,
  });
  assert.equal(valid.valid, true);
  assert.equal(valid.totalSharesPaise, 15000);
  assert.equal(valid.differencePaise, 0);
});

test('automatically selects eligible trip members based on joined_at and left_at timestamps', () => {
  const members = [
    {
      user_id: 'admin-1',
      role: 'admin',
      joined_at: '2026-12-01T09:00:00Z',
      left_at: null,
    },
    {
      user_id: 'early-leaver',
      role: 'member',
      joined_at: '2026-12-01T09:00:00Z',
      left_at: '2026-12-03T12:00:00Z',
    },
    {
      user_id: 'late-joiner',
      role: 'member',
      joined_at: '2026-12-05T10:00:00Z',
      left_at: null,
    },
  ];

  // Expense on Dec 2: admin-1 and early-leaver eligible; late-joiner not yet joined
  assert.equal(isMemberEligibleAt(members[0], '2026-12-02T14:00:00Z'), true);
  assert.equal(isMemberEligibleAt(members[1], '2026-12-02T14:00:00Z'), true);
  assert.equal(isMemberEligibleAt(members[2], '2026-12-02T14:00:00Z'), false);

  assert.deepEqual(
    getAutoSelectedParticipantIds(members, '2026-12-02T14:00:00Z'),
    ['admin-1', 'early-leaver']
  );

  // Expense on Dec 6: admin-1 and late-joiner eligible; early-leaver already left
  assert.deepEqual(
    getAutoSelectedParticipantIds(members, '2026-12-06T14:00:00Z'),
    ['admin-1', 'late-joiner']
  );
});

test('admins can explicitly include members in earlier expenses while regular members cannot', () => {
  const members = [
    {
      user_id: 'admin-1',
      role: 'admin',
      joined_at: '2026-12-01T09:00:00Z',
      left_at: null,
    },
    {
      user_id: 'late-joiner',
      role: 'member',
      joined_at: '2026-12-05T10:00:00Z',
      left_at: null,
    },
  ];

  const forRegularMember = evaluateMemberEligibility(members, '2026-12-02T10:00:00Z', {
    isAdmin: false,
  });
  assert.equal(forRegularMember[1].eligibleByTimestamp, false);
  assert.equal(forRegularMember[1].statusReason, 'joined_later');
  assert.equal(forRegularMember[1].canSelect, false);

  const forAdmin = evaluateMemberEligibility(members, '2026-12-02T10:00:00Z', {
    isAdmin: true,
    adminIncludedIds: ['late-joiner'],
  });
  assert.equal(forAdmin[1].eligibleByTimestamp, false);
  assert.equal(forAdmin[1].canSelect, true);
  assert.equal(forAdmin[1].isAdminIncluded, true);
});

test('summarizeTripExpenses computes fixed costs, category totals, and member net balances accurately', () => {
  const members = [
    { user_id: 'u1' },
    { user_id: 'u2' },
    { user_id: 'u3' },
  ];
  const expenses = [
    {
      id: 'e1',
      paid_by: 'u1',
      amount_paise: 10000, // ₹100.00 advance stay (fixed cost)
      category: 'stay',
      is_fixed_cost: true,
    },
    {
      id: 'e2',
      paid_by: 'u2',
      amount_paise: 6000, // ₹60.00 dinner for u1 & u2 only
      category: 'food',
      is_fixed_cost: false,
    },
  ];
  const shares = [
    { expense_id: 'e1', user_id: 'u1', amount_paise: 3334 },
    { expense_id: 'e1', user_id: 'u2', amount_paise: 3333 },
    { expense_id: 'e1', user_id: 'u3', amount_paise: 3333 },
    { expense_id: 'e2', user_id: 'u1', amount_paise: 3000 },
    { expense_id: 'e2', user_id: 'u2', amount_paise: 3000 },
  ];

  const summary = summarizeTripExpenses(expenses, shares, members);

  assert.equal(summary.totalTripPaise, 16000);
  assert.equal(summary.totalFixedCostPaise, 10000);
  assert.equal(summary.categoryTotalsPaise.stay, 10000);
  assert.equal(summary.categoryTotalsPaise.food, 6000);

  const byId = Object.fromEntries(summary.memberBalances.map((b) => [b.user_id, b]));
  assert.equal(byId.u1.paidPaise, 10000);
  assert.equal(byId.u1.sharePaise, 6334);
  assert.equal(byId.u1.netPaise, 3666);

  assert.equal(byId.u2.paidPaise, 6000);
  assert.equal(byId.u2.sharePaise, 6333);
  assert.equal(byId.u2.netPaise, -333);

  assert.equal(byId.u3.paidPaise, 0);
  assert.equal(byId.u3.sharePaise, 3333);
  assert.equal(byId.u3.netPaise, -3333);

  // Conservation check: sum of net balances across all members must equal 0
  const sumNet = summary.memberBalances.reduce((s, b) => s + b.netPaise, 0);
  assert.equal(sumNet, 0);
});
