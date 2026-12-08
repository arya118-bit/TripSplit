import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateEqualSplit,
  validateAndBuildExactShares,
  getAutoSelectedParticipantIds,
  evaluateMemberEligibility,
  summarizeTripExpenses,
} from '../expenseCalculations.js';
import { summarizeExpensesByDestination } from '../destinationSummary.js';
import { evaluateBudgetPulse } from '../budgetPulse.js';
import { buildTripWrapped } from '../tripWrapped.js';
import {
  buildTripSettlementPlan,
  simplifyDebtsGreedy,
} from '../../settlements/settlementEngine.js';
import { buildTripFairnessReport } from '../../settlements/explainableFairness.js';
import { computeInsertStopPlan } from '../../route/routePlanner.js';
import { normalizeTravelMode, getTravelModeMeta } from '../../route/travelModes.js';
import { formatDistanceMeters } from '../../maps/routeGeometry.js';
import { createSampleDemoTripData } from '../../demo/sampleTripData.js';

describe('Competition Edge Cases & Fairness Guarantees', () => {
  const members = [
    { user_id: 'a', role: 'admin', joined_at: '2026-02-01T06:00:00Z', left_at: null },
    { user_id: 'b', role: 'member', joined_at: '2026-02-01T06:00:00Z', left_at: '2026-02-03T09:00:00Z' },
    { user_id: 'c', role: 'member', joined_at: '2026-02-02T12:00:00Z', left_at: null },
  ];

  it('1. excludes late joiner automatically before joined_at with joined_later fairness reason', () => {
    const autoIds = getAutoSelectedParticipantIds(members, '2026-02-01T10:00:00Z');
    assert.deepEqual(autoIds, ['a', 'b']);

    const eligibility = evaluateMemberEligibility(members, '2026-02-01T10:00:00Z', { isAdmin: false });
    const cStatus = eligibility.find((m) => m.user_id === 'c');
    assert.equal(cStatus.eligibleByTimestamp, false);
    assert.equal(cStatus.statusReason, 'joined_later');
    assert.equal(cStatus.canSelect, false);

    const adminEligibility = evaluateMemberEligibility(members, '2026-02-01T10:00:00Z', {
      isAdmin: true,
      adminIncludedIds: ['c'],
    });
    const cAdmin = adminEligibility.find((m) => m.user_id === 'c');
    assert.equal(cAdmin.canSelect, true);
    assert.equal(cAdmin.isAdminIncluded, true);
  });

  it('2. excludes early-exit member after left_at with left_earlier fairness reason', () => {
    const autoIds = getAutoSelectedParticipantIds(members, '2026-02-03T12:00:00Z');
    assert.deepEqual(autoIds, ['a', 'c']);

    const expenses = [
      {
        id: 'after-exit',
        title: 'Dinner after B left',
        amount_paise: 100_000,
        paid_by: 'a',
        incurred_at: '2026-02-03T18:00:00Z',
        participant_ids: ['a', 'c'],
      },
    ];
    const shares = [
      { expense_id: 'after-exit', user_id: 'a', amount_paise: 50_000 },
      { expense_id: 'after-exit', user_id: 'c', amount_paise: 50_000 },
    ];
    const report = buildTripFairnessReport(expenses, shares, members);
    const bBreakdown = report.breakdownByUserId.get('b');
    assert.equal(bBreakdown.excludedExpenses.length, 1);
    assert.equal(bBreakdown.excludedExpenses[0].reasonCode, 'left_earlier');
    assert.equal(bBreakdown.netPaise, 0);
  });

  it('3. marks unselected eligible participants as not_in_split', () => {
    const expenses = [
      {
        id: 'subset',
        title: 'Optional Rafting',
        amount_paise: 200_000,
        paid_by: 'a',
        incurred_at: '2026-02-02T15:00:00Z', // all 3 eligible
        participant_ids: ['a', 'c'],
      },
    ];
    const shares = [
      { expense_id: 'subset', user_id: 'a', amount_paise: 100_000 },
      { expense_id: 'subset', user_id: 'c', amount_paise: 100_000 },
    ];
    const report = buildTripFairnessReport(expenses, shares, members);
    const bBreakdown = report.breakdownByUserId.get('b');
    assert.equal(bBreakdown.excludedExpenses[0].reasonCode, 'not_in_split');
  });

  it('4. supports both payer-included and payer-excluded (paid_for_others) expenses', () => {
    const expenses = [
      {
        id: 'for-others',
        title: 'Souvenirs for A & C',
        amount_paise: 160_000,
        paid_by: 'b',
        incurred_at: '2026-02-02T16:00:00Z',
        participant_ids: ['a', 'c'],
      },
    ];
    const shares = [
      { expense_id: 'for-others', user_id: 'a', amount_paise: 80_000 },
      { expense_id: 'for-others', user_id: 'c', amount_paise: 80_000 },
    ];
    const report = buildTripFairnessReport(expenses, shares, members);
    const b = report.breakdownByUserId.get('b');
    assert.equal(b.paidPaise, 160_000);
    assert.equal(b.consumedPaise, 0);
    assert.equal(b.netPaise, 160_000);
    assert.equal(b.excludedExpenses[0].reasonCode, 'paid_for_others');
  });

  it('5. distributes uneven equal splits in exact integer paise with zero drift', () => {
    const split = calculateEqualSplit(100_000, ['a', 'b', 'c']);
    assert.deepEqual(
      split.map((s) => s.amount_paise),
      [33_334, 33_333, 33_333]
    );
    assert.equal(
      split.reduce((s, x) => s + x.amount_paise, 0),
      100_000
    );
  });

  it('6. validates exact custom splits strictly (accepts exact match, rejects mismatch)', () => {
    const bad = validateAndBuildExactShares(100_000, ['a', 'b'], { a: 60_000, b: 39_999 });
    assert.equal(bad.valid, false);
    assert.equal(bad.differencePaise, 1);

    const good = validateAndBuildExactShares(100_000, ['a', 'b'], { a: 60_000, b: 40_000 });
    assert.equal(good.valid, true);
    assert.equal(good.differencePaise, 0);
  });

  it('7. simplifies circular debt (A→B→C→A) down to zero or minimal transfers', () => {
    // Perfect cycle: A paid 500 for B, B paid 500 for C, C paid 500 for A
    const expenses = [
      { id: 'c1', amount_paise: 50_000, paid_by: 'a' },
      { id: 'c2', amount_paise: 50_000, paid_by: 'b' },
      { id: 'c3', amount_paise: 50_000, paid_by: 'c' },
    ];
    const shares = [
      { expense_id: 'c1', user_id: 'b', amount_paise: 50_000 },
      { expense_id: 'c2', user_id: 'c', amount_paise: 50_000 },
      { expense_id: 'c3', user_id: 'a', amount_paise: 50_000 },
    ];
    const plan = buildTripSettlementPlan(expenses, shares, members);
    assert.equal(plan.isBalanced, true);
    assert.equal(plan.transfers.length, 0);

    // Unequal 4-person balances produce <= N - 1 transfers
    const transfers = simplifyDebtsGreedy([
      { user_id: 'u1', netPaise: 70_000 },
      { user_id: 'u2', netPaise: 30_000 },
      { user_id: 'u3', netPaise: -45_000 },
      { user_id: 'u4', netPaise: -55_000 },
    ]);
    assert.ok(transfers.length <= 3);
    assert.equal(
      transfers.reduce((s, t) => s + t.amountPaise, 0),
      100_000
    );
  });

  it('8. inserts intermediate stop preserving sequential stop_order & reconnecting route legs', () => {
    const stops = [
      { id: 's1', trip_id: 't1', title: 'Delhi', stop_order: 0 },
      { id: 's3', trip_id: 't1', title: 'Manali', stop_order: 1 },
    ];
    const legs = [
      { id: 'l1', trip_id: 't1', from_stop_id: 's1', to_stop_id: 's3', transport_mode: 'bus', leg_order: 0 },
    ];
    const plan = computeInsertStopPlan(
      stops,
      legs,
      { id: 's2', trip_id: 't1', title: 'Chandigarh' },
      1,
      { incomingMode: 'train', outgoingMode: 'car' }
    );

    assert.deepEqual(
      plan.nextStops.map((s) => [s.id, s.stop_order]),
      [
        ['s1', 0],
        ['s2', 1],
        ['s3', 2],
      ]
    );
    assert.equal(plan.legsToDelete.length, 1);
    assert.equal(plan.legsToDelete[0].id, 'l1');
    assert.equal(plan.nextLegs.length, 2);
    assert.equal(plan.nextLegs[0].transport_mode, 'train');
    assert.equal(plan.nextLegs[1].transport_mode, 'car');
  });

  it('9. normalizes travel modes safely and resolves metadata', () => {
    assert.equal(normalizeTravelMode('train'), 'train');
    assert.equal(normalizeTravelMode('unknown-mode'), 'car');
    assert.equal(getTravelModeMeta('flight').shortLabel.length > 0, true);
  });

  it('10. keeps historical stored shares immutable when a member exits later', () => {
    const expense = {
      id: 'past-exp',
      title: 'Day 1 Stay',
      amount_paise: 200_000,
      paid_by: 'a',
      incurred_at: '2026-02-01T14:00:00Z',
    };
    const shares = [
      { expense_id: 'past-exp', user_id: 'a', amount_paise: 100_000 },
      { expense_id: 'past-exp', user_id: 'b', amount_paise: 100_000 },
    ];

    const beforeExit = buildTripSettlementPlan([expense], shares, [
      { user_id: 'a', joined_at: '2026-02-01T06:00:00Z', left_at: null },
      { user_id: 'b', joined_at: '2026-02-01T06:00:00Z', left_at: null },
    ]);
    const afterExit = buildTripSettlementPlan([expense], shares, [
      { user_id: 'a', joined_at: '2026-02-01T06:00:00Z', left_at: null },
      { user_id: 'b', joined_at: '2026-02-01T06:00:00Z', left_at: '2026-02-02T08:00:00Z' },
    ]);

    assert.deepEqual(afterExit.balances, beforeExit.balances);
    assert.deepEqual(afterExit.transfers, beforeExit.transfers);
  });

  it('11. summarizeTripExpenses returns accurate totalRegularCostPaise & fixed bug regression checks', () => {
    const summary = summarizeTripExpenses(
      [
        { id: '1', amount_paise: 300_000, category: 'stay', paid_by: 'a', is_fixed_cost: true },
        { id: '2', amount_paise: 125_000, category: 'food', paid_by: 'b', is_fixed_cost: false },
      ],
      [
        { expense_id: '1', user_id: 'a', amount_paise: 150_000 },
        { expense_id: '1', user_id: 'b', amount_paise: 150_000 },
        { expense_id: '2', user_id: 'a', amount_paise: 62_500 },
        { expense_id: '2', user_id: 'b', amount_paise: 62_500 },
      ],
      members.slice(0, 2)
    );
    assert.equal(summary.totalTripPaise, 425_000);
    assert.equal(summary.totalFixedCostPaise, 300_000);
    assert.equal(summary.totalRegularCostPaise, 125_000);

    // Regression check for IEEE-754 rounding in formatDistanceMeters
    assert.equal(formatDistanceMeters(12450), '12.5 km');
  });

  it('12. Sample Demo Trip dataset satisfies every financial, fairness, budget, and recap invariant', () => {
    const demo = createSampleDemoTripData();
    assert.equal(demo.stops.length, 4);
    assert.equal(demo.legs.length, 3);
    assert.equal(demo.members.length, 5);
    assert.equal(demo.expenses.length, 12);

    // Every expense's shares sum strictly to amount_paise
    for (const exp of demo.expenses) {
      const expShares = demo.shares.filter((s) => s.expense_id === exp.id);
      const sum = expShares.reduce((acc, s) => acc + s.amount_paise, 0);
      assert.equal(sum, exp.amount_paise, `Shares mismatch for ${exp.id}`);
    }

    // Total spend = ₹50,450.00 (5,045,000 paise)
    const expSummary = summarizeTripExpenses(demo.expenses, demo.shares, demo.members);
    assert.equal(expSummary.totalTripPaise, 5_045_000);
    assert.equal(
      expSummary.totalFixedCostPaise + expSummary.totalRegularCostPaise,
      expSummary.totalTripPaise
    );

    // Smart Budget Pulse = 84.1% of ₹60,000.00, triggering 50% & 75% alerts
    const pulse = evaluateBudgetPulse({
      budgetPaise: demo.trip.budget_paise,
      expenses: demo.expenses,
      currency: demo.trip.currency,
    });
    assert.equal(pulse.percentage, 84.1);
    assert.deepEqual(pulse.reachedThresholds, [50, 75]);
    assert.equal(pulse.isWithinBudget, true);

    // Most expensive destination = Coorg (Madikeri) at ₹19,250.00 (1,925,000 paise)
    const destSummary = summarizeExpensesByDestination({
      expenses: demo.expenses,
      stops: demo.stops,
      legs: demo.legs,
      currency: demo.trip.currency,
    });
    assert.equal(destSummary.mostExpensiveDestination.title, 'Coorg (Madikeri)');
    assert.equal(destSummary.mostExpensiveDestination.totalPaise, 1_925_000);

    // Fairness ledger & settlement invariants
    const fairness = buildTripFairnessReport(demo.expenses, demo.shares, demo.members);
    assert.equal(fairness.plan.isBalanced, true);
    assert.ok(fairness.plan.transfers.length <= demo.members.length - 1);

    const meera = fairness.breakdownByUserId.get('demo-user-meera');
    assert.ok(
      meera.excludedExpenses.some((e) => e.expense.id === 'demo-exp-1' && e.reasonCode === 'joined_later')
    );

    const rohan = fairness.breakdownByUserId.get('demo-user-rohan');
    assert.ok(
      rohan.excludedExpenses.some((e) => e.expense.id === 'demo-exp-12' && e.reasonCode === 'left_earlier')
    );
    assert.ok(
      rohan.excludedExpenses.some((e) => e.expense.id === 'demo-exp-6' && e.reasonCode === 'paid_for_others')
    );

    // Trip Wrapped completes cleanly with balanced settlement
    const wrapped = buildTripWrapped({
      trip: demo.trip,
      stops: demo.stops,
      subLocations: demo.subLocations,
      legs: demo.legs,
      members: demo.members,
      expenses: demo.expenses,
      shares: demo.shares,
      nowDate: new Date(2026, 5, 1),
    });
    assert.equal(wrapped.tripMeta.completion.isCompleted, true);
    assert.equal(wrapped.settlementSummary.isBalanced, true);
    assert.equal(wrapped.mostExpensiveDestination.title, 'Coorg (Madikeri)');
  });
});
