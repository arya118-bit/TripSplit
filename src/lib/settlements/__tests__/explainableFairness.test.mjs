import test from 'node:test';
import assert from 'node:assert/strict';
import { buildTripSettlementPlan } from '../settlementEngine.js';
import { buildTripFairnessReport } from '../explainableFairness.js';

test('buildTripFairnessReport preserves exact settlement plan and classifies owed, owing, and settled members', () => {
  const members = [
    { user_id: 'alice', joined_at: '2026-01-01T00:00:00.000Z', left_at: null },
    { user_id: 'bob', joined_at: '2026-01-01T00:00:00.000Z', left_at: null },
    { user_id: 'carol', joined_at: '2026-01-01T00:00:00.000Z', left_at: null },
    { user_id: 'dave', joined_at: '2026-01-03T00:00:00.000Z', left_at: null },
  ];

  // e1: Alice pays 30000 split among Alice, Bob, Carol (10000 each). Dave joined after e1.
  // e2: Bob pays 10000 solely for Bob (Bob paid=10000, consumed=10000 -> net=0 on e2).
  // e3: Carol pays 12000 for Bob & Dave (6000 each); Carol paid for others only!
  // e4: Bob pays 12000 for Carol & Dave (6000 each), admin override includes Dave if needed.
  const expenses = [
    {
      id: 'e1',
      title: 'Hotel Stay',
      paid_by: 'alice',
      amount_paise: 30000,
      incurred_at: '2026-01-02T10:00:00.000Z',
      split_type: 'equal',
      admin_included_member_ids: [],
    },
    {
      id: 'e2',
      title: 'Personal Coffee',
      paid_by: 'bob',
      amount_paise: 10000,
      incurred_at: '2026-01-02T12:00:00.000Z',
      split_type: 'exact',
      admin_included_member_ids: [],
    },
    {
      id: 'e3',
      title: 'Cab for Bob & Dave',
      paid_by: 'carol',
      amount_paise: 12000,
      incurred_at: '2026-01-04T09:00:00.000Z',
      split_type: 'equal',
      admin_included_member_ids: [],
    },
    {
      id: 'e4',
      title: 'Dinner',
      paid_by: 'bob',
      amount_paise: 12000,
      incurred_at: '2026-01-04T20:00:00.000Z',
      split_type: 'equal',
      admin_included_member_ids: [],
    },
  ];

  const shares = [
    { expense_id: 'e1', user_id: 'alice', amount_paise: 10000 },
    { expense_id: 'e1', user_id: 'bob', amount_paise: 10000 },
    { expense_id: 'e1', user_id: 'carol', amount_paise: 10000 },
    { expense_id: 'e2', user_id: 'bob', amount_paise: 10000 },
    { expense_id: 'e3', user_id: 'bob', amount_paise: 6000 },
    { expense_id: 'e3', user_id: 'dave', amount_paise: 6000 },
    { expense_id: 'e4', user_id: 'carol', amount_paise: 6000 },
    { expense_id: 'e4', user_id: 'dave', amount_paise: 6000 },
  ];

  // Expected balances:
  // Alice: paid 30000, consumed 10000 -> net +20000 (creditor / Owed Money)
  // Bob:   paid 22000, consumed 26000 -> net -4000  (debtor / Owes Money)
  // Carol: paid 12000, consumed 16000 -> net -4000  (debtor / Owes Money)
  // Dave:  paid 0,     consumed 12000 -> net -12000 (debtor / Owes Money)

  // Add an even member Eve to verify settled bucket too:
  members.push({ user_id: 'eve', joined_at: '2026-01-01T00:00:00.000Z', left_at: null });
  expenses.push({
    id: 'e5',
    title: 'Museum Ticket',
    paid_by: 'eve',
    amount_paise: 5000,
    incurred_at: '2026-01-04T14:00:00.000Z',
    split_type: 'exact',
    admin_included_member_ids: [],
  });
  shares.push({ expense_id: 'e5', user_id: 'eve', amount_paise: 5000 });

  const baselinePlan = buildTripSettlementPlan(expenses, shares, members);
  const report = buildTripFairnessReport(expenses, shares, members);

  assert.deepEqual(report.plan, baselinePlan);

  assert.deepEqual(
    report.owedMembers.map((m) => m.user_id),
    ['alice']
  );
  assert.deepEqual(
    report.owingMembers.map((m) => m.user_id),
    ['bob', 'carol', 'dave']
  );
  assert.deepEqual(
    report.settledMembers.map((m) => m.user_id),
    ['eve']
  );

  for (const b of report.memberBreakdowns) {
    const sumPaid = b.paidExpenses.reduce((s, x) => s + x.amountPaise, 0);
    const sumConsumed = b.includedExpenses.reduce((s, x) => s + x.sharePaise, 0);
    assert.equal(sumPaid, b.paidPaise);
    assert.equal(sumConsumed, b.consumedPaise);
    assert.equal(b.paidPaise - b.consumedPaise, b.netPaise);
    assert.equal(b.includedExpenses.length + b.excludedExpenses.length, expenses.length);
  }

  const carol = report.breakdownByUserId.get('carol');
  assert.equal(carol.statusLabel, 'Owes Money');
  assert.equal(carol.paidExpenses.length, 1);
  assert.equal(carol.paidExpenses[0].isAlsoConsumer, false);
  const carolExcludedE3 = carol.excludedExpenses.find((x) => x.expense.id === 'e3');
  assert.equal(carolExcludedE3.reasonCode, 'paid_for_others');

  const dave = report.breakdownByUserId.get('dave');
  const daveExcludedE1 = dave.excludedExpenses.find((x) => x.expense.id === 'e1');
  assert.equal(daveExcludedE1.reasonCode, 'joined_later');

  const alice = report.breakdownByUserId.get('alice');
  assert.equal(alice.statusLabel, 'Owed Money');
  assert.equal(
    alice.incomingTransfers.reduce((s, t) => s + t.amountPaise, 0),
    20000
  );

  const eve = report.breakdownByUserId.get('eve');
  assert.equal(eve.statusLabel, 'Settled');
  assert.equal(eve.netPaise, 0);
  assert.equal(eve.incomingTransfers.length, 0);
  assert.equal(eve.outgoingTransfers.length, 0);
});

test('buildTripFairnessReport handles empty expense list cleanly', () => {
  const members = [
    { user_id: 'u1', joined_at: '2026-01-01T00:00:00.000Z' },
    { user_id: 'u2', joined_at: '2026-01-01T00:00:00.000Z' },
  ];

  const report = buildTripFairnessReport([], [], members);
  assert.equal(report.settledMembers.length, 2);
  assert.equal(report.owedMembers.length, 0);
  assert.equal(report.owingMembers.length, 0);
  assert.equal(report.memberBreakdowns[0].paidPaise, 0);
  assert.equal(report.memberBreakdowns[0].consumedPaise, 0);
  assert.equal(report.memberBreakdowns[0].netPaise, 0);
});
