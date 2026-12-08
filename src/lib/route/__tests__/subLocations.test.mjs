import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeDayDateForTrip,
  computeLocalSightseeingPaths,
  computeMoveSubLocationPlan,
  computeReorderSubLocationPlan,
  groupSubLocationsByParentAndDay,
  normalizeSubLocationCategory,
  sortSubLocations,
} from '../subLocations.js';
import { buildSequentialRouteLegs } from '../../maps/routeGeometry.js';

const MAIN_STOPS = [
  { id: 'blr', title: 'Bangalore', stop_order: 0, latitude: 12.9716, longitude: 77.5946 },
  { id: 'mys', title: 'Mysore', stop_order: 1, latitude: 12.2958, longitude: 76.6394 },
  { id: 'ooty', title: 'Ooty', stop_order: 2, latitude: 11.4102, longitude: 76.695 },
];

const PRIMARY_LEGS = [
  { id: 'l1', from_stop_id: 'blr', to_stop_id: 'mys', transport_mode: 'car', leg_order: 0 },
  { id: 'l2', from_stop_id: 'mys', to_stop_id: 'ooty', transport_mode: 'bus', leg_order: 1 },
];

test('Test 4 & 6: Day-wise nesting keeps Mysore additions under Mysore and separates Day 1 vs Day 2 within Bangalore', () => {
  const initialSubs = [
    { id: 'sub1', parent_stop_id: 'blr', day_number: 1, sort_order: 0, name: 'Lalbagh', is_completed: true },
    { id: 'sub2', parent_stop_id: 'blr', day_number: 1, sort_order: 1, name: 'Bangalore Palace', is_completed: false },
    { id: 'sub3', parent_stop_id: 'blr', day_number: 2, sort_order: 0, name: 'ISKCON Temple', is_completed: false },
    { id: 'sub4', parent_stop_id: 'mys', day_number: 3, sort_order: 0, name: 'Mysore Palace', is_completed: false },
  ];

  const grouped = groupSubLocationsByParentAndDay(MAIN_STOPS, initialSubs);
  assert.equal(grouped.length, 3);

  // Bangalore has Day 1 (2 items) and Day 2 (1 item)
  assert.equal(grouped[0].stop.id, 'blr');
  assert.equal(grouped[0].totalCount, 3);
  assert.equal(grouped[0].completedCount, 1);
  assert.equal(grouped[0].days.length, 2);
  assert.equal(grouped[0].days[0].dayNumber, 1);
  assert.deepEqual(
    grouped[0].days[0].items.map((i) => i.name),
    ['Lalbagh', 'Bangalore Palace']
  );
  assert.equal(grouped[0].days[1].dayNumber, 2);
  assert.deepEqual(
    grouped[0].days[1].items.map((i) => i.name),
    ['ISKCON Temple']
  );

  // Mysore has Day 3 (1 item)
  assert.equal(grouped[1].stop.id, 'mys');
  assert.equal(grouped[1].days[0].dayNumber, 3);

  // Ooty has 0 nested items yet
  assert.equal(grouped[2].stop.id, 'ooty');
  assert.equal(grouped[2].totalCount, 0);

  // Primary intercity route remains untouched (3 stops, 2 legs)
  const seqLegs = buildSequentialRouteLegs(MAIN_STOPS, PRIMARY_LEGS);
  assert.equal(seqLegs.length, 2);
  assert.equal(seqLegs[0].fromStop.id, 'blr');
  assert.equal(seqLegs[0].toStop.id, 'mys');
  assert.equal(seqLegs[1].fromStop.id, 'mys');
  assert.equal(seqLegs[1].toStop.id, 'ooty');
});

test('Test 5: Moving a sub-location from Bangalore to Ooty updates parent, renumbers sort_order, and updates local paths', () => {
  const subs = [
    { id: 'a1', parent_stop_id: 'blr', day_number: 1, sort_order: 0, name: 'Spot A', latitude: 12.95, longitude: 77.58 },
    { id: 'a2', parent_stop_id: 'blr', day_number: 1, sort_order: 1, name: 'Spot B', latitude: 12.99, longitude: 77.59 },
    { id: 'o1', parent_stop_id: 'ooty', day_number: 4, sort_order: 0, name: 'Ooty Lake', latitude: 11.4, longitude: 76.69 },
  ];

  const movePlan = computeMoveSubLocationPlan(subs, 'a1', 'ooty', 4, null);
  const movedA1 = movePlan.nextSubLocations.find((s) => s.id === 'a1');
  const remainingA2 = movePlan.nextSubLocations.find((s) => s.id === 'a2');

  assert.equal(movedA1.parent_stop_id, 'ooty');
  assert.equal(movedA1.day_number, 4);
  assert.equal(movedA1.sort_order, 1);
  assert.equal(remainingA2.sort_order, 0);
  assert.equal(movePlan.changedRows.length, 2);

  // Local sightseeing loop now exists for Ooty (2 spots) and not Bangalore (only 1 spot left)
  const localPaths = computeLocalSightseeingPaths(MAIN_STOPS, movePlan.nextSubLocations);
  assert.equal(localPaths.length, 1);
  assert.equal(localPaths[0].parentStopId, 'ooty');
});

test('Reordering sub-locations within the same city & day updates sort_order cleanly', () => {
  const subs = [
    { id: '1', parent_stop_id: 'blr', day_number: 1, sort_order: 0, name: 'First' },
    { id: '2', parent_stop_id: 'blr', day_number: 1, sort_order: 1, name: 'Second' },
    { id: '3', parent_stop_id: 'blr', day_number: 1, sort_order: 2, name: 'Third' },
  ];

  const plan = computeReorderSubLocationPlan(subs, 'blr', 1, 2, 0);
  const grouped = groupSubLocationsByParentAndDay(MAIN_STOPS, plan.nextSubLocations);
  assert.deepEqual(
    grouped[0].days[0].items.map((i) => i.name),
    ['Third', 'First', 'Second']
  );
});

test('Test 7 & 8: Reload hydration sorting, date computation, category normalization, and independent map path separation', () => {
  const unorderedFromDb = [
    { id: 's2', parent_stop_id: 'blr', day_number: 2, sort_order: 0, name: 'D2 First', latitude: 12.97, longitude: 77.59 },
    { id: 's1b', parent_stop_id: 'blr', day_number: 1, sort_order: 1, name: 'D1 Second', latitude: 12.98, longitude: 77.6 },
    { id: 's1a', parent_stop_id: 'blr', day_number: 1, sort_order: 0, name: 'D1 First', latitude: 12.95, longitude: 77.58 },
  ];

  const sorted = sortSubLocations(unorderedFromDb);
  assert.deepEqual(
    sorted.map((s) => s.id),
    ['s1a', 's1b', 's2']
  );

  assert.equal(computeDayDateForTrip('2026-12-20', 1), '2026-12-20');
  assert.equal(computeDayDateForTrip('2026-12-20', 3), '2026-12-22');
  assert.equal(normalizeSubLocationCategory('Botanical Garden'), 'nature');
  assert.equal(normalizeSubLocationCategory('Palace Tour'), 'history');

  // City & Day filter on local sightseeing paths never affects primary intercity route legs
  const filteredLocal = computeLocalSightseeingPaths(MAIN_STOPS, sorted, {
    cityStopId: 'blr',
    dayNumber: 1,
  });
  assert.equal(filteredLocal.length, 1);
  assert.equal(filteredLocal[0].subLocations.length, 2);
  assert.equal(buildSequentialRouteLegs(MAIN_STOPS, PRIMARY_LEGS).length, 2);
});
