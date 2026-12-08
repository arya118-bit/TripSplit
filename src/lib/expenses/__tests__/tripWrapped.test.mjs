import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  getTripCompletionState,
  buildTripWrapped,
  formatTripWrappedText,
} from '../tripWrapped.js';

describe('getTripCompletionState', () => {
  it('remains deterministic on SSR when nowDate is null', () => {
    const scheduled = getTripCompletionState(
      { start_date: '2026-02-12', end_date: '2026-02-16' },
      null
    );
    assert.equal(scheduled.isCompleted, false);
    assert.equal(scheduled.status, 'scheduled');
    assert.equal(scheduled.durationDays, 5);

    const unscheduled = getTripCompletionState({}, null);
    assert.equal(unscheduled.status, 'unscheduled');
    assert.equal(unscheduled.durationDays, null);
  });

  it('classifies completed, ongoing, upcoming, and unscheduled trips accurately', () => {
    const now = new Date(2026, 2, 10, 12, 0, 0); // 2026-03-10 local

    const completed = getTripCompletionState(
      { start_date: '2026-02-12', end_date: '2026-02-16' },
      now
    );
    assert.equal(completed.isCompleted, true);
    assert.equal(completed.status, 'completed');
    assert.equal(completed.durationDays, 5);

    const ongoing = getTripCompletionState(
      { start_date: '2026-03-09', end_date: '2026-03-10' },
      now
    );
    assert.equal(ongoing.isCompleted, false);
    assert.equal(ongoing.status, 'ongoing');

    const upcoming = getTripCompletionState(
      { start_date: '2026-04-01', end_date: '2026-04-05' },
      now
    );
    assert.equal(upcoming.isCompleted, false);
    assert.equal(upcoming.status, 'upcoming');

    const none = getTripCompletionState({}, now);
    assert.equal(none.status, 'unscheduled');
  });
});

describe('buildTripWrapped & formatTripWrappedText', () => {
  const members = [
    {
      user_id: 'u1',
      role: 'admin',
      joined_at: '2026-01-10T06:00:00Z',
      left_at: null,
      profile: { full_name: 'Alice', email: 'alice@example.com' },
    },
    {
      user_id: 'u2',
      role: 'member',
      joined_at: '2026-01-10T06:00:00Z',
      left_at: '2026-01-12T08:00:00Z', // early exit
      profile: { full_name: 'Bob', email: 'bob@example.com' },
    },
    {
      user_id: 'u3',
      role: 'member',
      joined_at: '2026-01-11T12:00:00Z', // late joiner
      left_at: null,
      profile: { full_name: 'Cara', email: 'cara@example.com' },
    },
  ];

  const stops = [
    { id: 's1', title: 'Jaipur', stop_order: 0 },
    { id: 's2', title: 'Udaipur', stop_order: 1 },
  ];

  const legs = [
    {
      id: 'l1',
      from_stop_id: 's1',
      to_stop_id: 's2',
      transport_mode: 'train',
      leg_order: 0,
      distance_meters: 393_000,
    },
  ];

  const subLocations = [
    { id: 'sub1', parent_stop_id: 's1', name: 'Amber Fort', is_completed: true },
    { id: 'sub2', parent_stop_id: 's2', name: 'City Palace', is_completed: false },
  ];

  const expenses = [
    {
      id: 'e1',
      title: 'Jaipur Hotel',
      amount_paise: 400_000,
      category: 'stay',
      paid_by: 'u1',
      stop_id: 's1',
      route_leg_id: null,
      incurred_at: '2026-01-10T14:00:00Z',
      is_fixed_cost: true,
      participant_ids: ['u1', 'u2'],
    },
    {
      id: 'e2',
      title: 'Lakeside Resort',
      amount_paise: 600_000,
      category: 'stay',
      paid_by: 'u3',
      stop_id: 's2',
      route_leg_id: null,
      incurred_at: '2026-01-11T15:00:00Z',
      is_fixed_cost: true,
      participant_ids: ['u1', 'u2', 'u3'],
    },
    {
      id: 'e3',
      title: 'Cafe Lunch',
      amount_paise: 150_000,
      category: 'food',
      paid_by: 'u1',
      stop_id: 's2',
      route_leg_id: null,
      incurred_at: '2026-01-12T12:00:00Z',
      is_fixed_cost: false,
      participant_ids: ['u1', 'u3'],
    },
  ];

  const shares = [
    { expense_id: 'e1', user_id: 'u1', amount_paise: 200_000 },
    { expense_id: 'e1', user_id: 'u2', amount_paise: 200_000 },
    { expense_id: 'e2', user_id: 'u1', amount_paise: 200_000 },
    { expense_id: 'e2', user_id: 'u2', amount_paise: 200_000 },
    { expense_id: 'e2', user_id: 'u3', amount_paise: 200_000 },
    { expense_id: 'e3', user_id: 'u1', amount_paise: 75_000 },
    { expense_id: 'e3', user_id: 'u3', amount_paise: 75_000 },
  ];

  it('computes factual Trip Wrapped metrics strictly from stored data', () => {
    const wrapped = buildTripWrapped({
      trip: {
        id: 't1',
        title: 'Rajasthan Winter Escape',
        origin: 'Jaipur',
        destination: 'Udaipur',
        start_date: '2026-01-10',
        end_date: '2026-01-12',
        currency: 'INR',
        budget_paise: 1_500_000,
      },
      stops,
      subLocations,
      legs,
      members,
      expenses,
      shares,
      nowDate: new Date(2026, 2, 1),
    });

    assert.equal(wrapped.tripMeta.completion.isCompleted, true);
    assert.equal(wrapped.totals.totalSpentPaise, 1_150_000);
    assert.equal(wrapped.totals.fixedCostPaise, 1_000_000);
    assert.equal(wrapped.totals.regularCostPaise, 150_000);
    assert.equal(wrapped.totals.expenseCount, 3);
    assert.equal(wrapped.totals.totalMemberCount, 3);
    assert.equal(wrapped.totals.activeMemberCount, 2);

    // Most expensive destination is Udaipur (600k + 150k = 750k vs Jaipur 400k)
    assert.equal(wrapped.mostExpensiveDestination.title, 'Udaipur');
    assert.equal(wrapped.mostExpensiveDestination.totalPaise, 750_000);

    // Top contributor is Cara (paid 600k vs Alice 550k vs Bob 0)
    assert.equal(wrapped.topContributor.displayName, 'Cara');
    assert.equal(wrapped.topContributor.paidPaise, 600_000);

    // Member consumed shares come strictly from sharePaise
    const alice = wrapped.contributions.find((c) => c.user_id === 'u1');
    const bob = wrapped.contributions.find((c) => c.user_id === 'u2');
    const cara = wrapped.contributions.find((c) => c.user_id === 'u3');
    assert.equal(alice.consumedPaise, 475_000);
    assert.equal(bob.consumedPaise, 400_000);
    assert.equal(cara.consumedPaise, 275_000);
    assert.equal(alice.netPaise + bob.netPaise + cara.netPaise, 0);

    // Biggest expense & peak day
    assert.equal(wrapped.biggestExpense.title, 'Lakeside Resort');
    assert.equal(wrapped.dayWiseHighlights.activeSpendingDays, 3);
    assert.equal(wrapped.dayWiseHighlights.peakSpendingDay.dateKey, '2026-01-11');
    assert.equal(wrapped.dayWiseHighlights.lightestSpendingDay.dateKey, '2026-01-12');

    // Itinerary stats
    assert.equal(wrapped.itineraryHighlights.majorStopsCount, 2);
    assert.equal(wrapped.itineraryHighlights.nestedPlacesCount, 2);
    assert.equal(wrapped.itineraryHighlights.visitedPlacesCount, 1);
    assert.equal(wrapped.itineraryHighlights.trackedDistanceMeters, 393_000);
    assert.equal(wrapped.itineraryHighlights.travelModesUsed[0].mode, 'train');

    // Settlement summary balance check
    assert.equal(wrapped.settlementSummary.error, null);
    assert.equal(wrapped.settlementSummary.isBalanced, true);
    assert.equal(wrapped.settlementSummary.isSettled, false);
    assert.equal(wrapped.settlementSummary.totalTransferVolumePaise, 400_000);

    // Membership notes
    assert.deepEqual(wrapped.membershipNotes.lateJoinerNames, ['Cara']);
    assert.deepEqual(wrapped.membershipNotes.earlyExitNames, ['Bob']);

    // Formatted plain-text summary contains core sections and factual figures
    const text = formatTripWrappedText(wrapped);
    assert.match(text, /Rajasthan Winter Escape/);
    assert.match(text, /Udaipur/);
    assert.match(text, /Lakeside Resort/);
    assert.match(text, /Bob \[left early\]/);
    assert.match(text, /Generated deterministically by TripSplit/);
  });

  it('handles empty trips with zero expenses safely without NaN or crashes', () => {
    const wrapped = buildTripWrapped({
      trip: { id: 'empty', title: 'Fresh Plan', currency: 'INR' },
      stops: [],
      subLocations: [],
      legs: [],
      members: [],
      expenses: [],
      shares: [],
    });

    assert.equal(wrapped.totals.totalSpentPaise, 0);
    assert.equal(wrapped.totals.averageExpensePaise, 0);
    assert.equal(wrapped.totals.perMemberAveragePaise, 0);
    assert.equal(wrapped.mostExpensiveDestination, null);
    assert.equal(wrapped.highestSpendingCategory, null);
    assert.equal(wrapped.biggestExpense, null);
    assert.equal(wrapped.dayWiseHighlights.peakSpendingDay, null);
    assert.equal(wrapped.settlementSummary.isSettled, true);
    assert.equal(wrapped.settlementSummary.isBalanced, true);
    assert.match(formatTripWrappedText(wrapped), /All balances are settled/);
  });
});
