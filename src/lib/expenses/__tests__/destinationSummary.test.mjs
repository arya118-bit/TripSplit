import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatRouteLegLabel,
  resolveExpenseGroupKey,
  summarizeExpensesByDestination,
} from '../destinationSummary.js';
import { summarizeTripExpenses } from '../expenseCalculations.js';
import { buildTripSettlementPlan } from '../../settlements/settlementEngine.js';

const STOPS = [
  { id: 'stop-1', title: 'Bangalore', location_name: 'Bengaluru, Karnataka', stop_order: 0 },
  { id: 'stop-2', title: 'Mysore', location_name: 'Mysuru, Karnataka', stop_order: 1 },
  { id: 'stop-3', title: 'Ooty', location_name: 'Ooty, Tamil Nadu', stop_order: 2 },
];

const LEGS = [
  {
    id: 'leg-1',
    from_stop_id: 'stop-1',
    to_stop_id: 'stop-2',
    transport_mode: 'train',
    leg_order: 0,
  },
  {
    id: 'leg-2',
    from_stop_id: 'stop-2',
    to_stop_id: 'stop-3',
    transport_mode: 'car',
    leg_order: 1,
  },
];

test('formatRouteLegLabel resolves origin, destination, and travel mode', () => {
  const stopTitleMap = new Map(STOPS.map((s) => [s.id, s.title]));
  assert.equal(formatRouteLegLabel(LEGS[0], stopTitleMap), 'Bangalore → Mysore (Train)');
  assert.equal(formatRouteLegLabel(LEGS[1], stopTitleMap), 'Mysore → Ooty (Car/Cab)');
});

test('resolveExpenseGroupKey assigns each expense to at most one bucket with unassigned fallback', () => {
  const stopMap = new Map(STOPS.map((s) => [s.id, s]));
  const legMap = new Map(LEGS.map((l) => [l.id, l]));

  assert.equal(resolveExpenseGroupKey({ stop_id: 'stop-1' }, stopMap, legMap), 'stop:stop-1');
  assert.equal(resolveExpenseGroupKey({ route_leg_id: 'leg-2' }, stopMap, legMap), 'leg:leg-2');
  assert.equal(
    resolveExpenseGroupKey({ stop_id: 'stop-1', route_leg_id: 'leg-1' }, stopMap, legMap),
    'stop:stop-1'
  );
  assert.equal(resolveExpenseGroupKey({ stop_id: null, route_leg_id: null }, stopMap, legMap), 'unassigned');
  assert.equal(resolveExpenseGroupKey({ stop_id: 'deleted-stop' }, stopMap, legMap), 'unassigned');
});

test('summarizeExpensesByDestination groups expenses, totals, and category breakdowns accurately without double-counting', () => {
  const expenses = [
    { id: 'e1', stop_id: 'stop-1', route_leg_id: null, category: 'stay', amount_paise: 40000, is_fixed_cost: true },
    { id: 'e2', stop_id: 'stop-1', route_leg_id: null, category: 'food', amount_paise: 10000, is_fixed_cost: false },
    { id: 'e3', stop_id: 'stop-1', route_leg_id: null, category: 'food', amount_paise: 5000, is_fixed_cost: false },
    { id: 'e4', stop_id: null, route_leg_id: 'leg-1', category: 'transport', amount_paise: 15000, is_fixed_cost: true },
    { id: 'e5', stop_id: null, route_leg_id: null, category: 'shopping', amount_paise: 30000, is_fixed_cost: false },
  ];

  const summaryWithEmpty = summarizeExpensesByDestination({
    expenses,
    stops: STOPS,
    legs: LEGS,
    currency: 'INR',
    includeEmptyStops: true,
  });

  assert.equal(summaryWithEmpty.totalTripPaise, 100000);
  assert.equal(summaryWithEmpty.stopTripPaise, 55000);
  assert.equal(summaryWithEmpty.legTripPaise, 15000);
  assert.equal(summaryWithEmpty.unassignedTripPaise, 30000);
  assert.equal(
    summaryWithEmpty.stopTripPaise +
      summaryWithEmpty.legTripPaise +
      summaryWithEmpty.unassignedTripPaise,
    summaryWithEmpty.totalTripPaise
  );

  // Dashboard includes empty stop (Ooty) while ExpenseTracker non-empty list omits it
  assert.equal(summaryWithEmpty.destinationSummaryGroups.length, 5); // 3 stops + 1 leg + 1 unassigned
  assert.equal(summaryWithEmpty.groups.length, 3); // Bangalore + leg-1 + unassigned

  const bangalore = summaryWithEmpty.stopGroups[0];
  assert.equal(bangalore.title, 'Bangalore');
  assert.equal(bangalore.totalPaise, 55000);
  assert.equal(bangalore.fixedPaise, 40000);
  assert.equal(bangalore.regularPaise, 15000);
  assert.equal(bangalore.expenseCount, 3);
  assert.equal(bangalore.percentageOfTrip, 55);
  assert.equal(bangalore.formattedTotal, '₹550.00');
  assert.deepEqual(
    bangalore.categoryBreakdown.map((c) => ({
      category: c.category,
      amountPaise: c.amountPaise,
      count: c.count,
    })),
    [
      { category: 'stay', amountPaise: 40000, count: 1 },
      { category: 'food', amountPaise: 15000, count: 2 },
    ]
  );

  const ooty = summaryWithEmpty.stopGroups[2];
  assert.equal(ooty.title, 'Ooty');
  assert.equal(ooty.totalPaise, 0);
  assert.equal(ooty.expenseCount, 0);
  assert.deepEqual(ooty.categoryBreakdown, []);
});

test('associating stop_id or route_leg_id leaves expense shares and member settlement balances completely unchanged', () => {
  const members = [{ user_id: 'alice' }, { user_id: 'bob' }, { user_id: 'carol' }];
  const baseExpenses = [
    { id: 'e1', paid_by: 'alice', amount_paise: 30000, is_fixed_cost: true, category: 'stay' },
    { id: 'e2', paid_by: 'bob', amount_paise: 15000, is_fixed_cost: false, category: 'transport' },
    { id: 'e3', paid_by: 'carol', amount_paise: 9000, is_fixed_cost: false, category: 'food' },
  ];
  const linkedExpenses = [
    { ...baseExpenses[0], stop_id: 'stop-1', route_leg_id: null },
    { ...baseExpenses[1], stop_id: null, route_leg_id: 'leg-1' },
    { ...baseExpenses[2], stop_id: 'stop-2', route_leg_id: null },
  ];
  const shares = [
    { expense_id: 'e1', user_id: 'alice', amount_paise: 10000 },
    { expense_id: 'e1', user_id: 'bob', amount_paise: 10000 },
    { expense_id: 'e1', user_id: 'carol', amount_paise: 10000 },
    { expense_id: 'e2', user_id: 'alice', amount_paise: 5000 },
    { expense_id: 'e2', user_id: 'bob', amount_paise: 5000 },
    { expense_id: 'e2', user_id: 'carol', amount_paise: 5000 },
    { expense_id: 'e3', user_id: 'alice', amount_paise: 3000 },
    { expense_id: 'e3', user_id: 'bob', amount_paise: 3000 },
    { expense_id: 'e3', user_id: 'carol', amount_paise: 3000 },
  ];

  const baseSummary = summarizeTripExpenses(baseExpenses, shares, members);
  const linkedSummary = summarizeTripExpenses(linkedExpenses, shares, members);
  assert.deepEqual(linkedSummary, baseSummary);

  const baseSettlement = buildTripSettlementPlan(baseExpenses, shares, members);
  const linkedSettlement = buildTripSettlementPlan(linkedExpenses, shares, members);
  assert.deepEqual(linkedSettlement, baseSettlement);
});
