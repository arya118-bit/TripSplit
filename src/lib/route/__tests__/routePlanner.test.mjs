import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeDeleteStopPlan,
  computeDurationFromTimes,
  computeInsertStopPlan,
  computeReorderStopPlan,
  formatDuration,
  reconcileRouteLegs,
} from '../routePlanner.js';

const makeStop = (id, title, stopOrder, tripId = 'trip-1') => ({
  id,
  trip_id: tripId,
  title,
  stop_order: stopOrder,
});

const makeLeg = (id, fromId, toId, mode, legOrder, tripId = 'trip-1') => ({
  id,
  trip_id: tripId,
  from_stop_id: fromId,
  to_stop_id: toId,
  transport_mode: mode,
  leg_order: legOrder,
});

test('inserting a new stop between two existing stops updates route order and travel segments', () => {
  // Initial route: Mumbai (0) -> Goa (1) via Train
  const stops = [
    makeStop('stop-mumbai', 'Mumbai', 0),
    makeStop('stop-goa', 'Goa', 1),
  ];
  const legs = [
    makeLeg('leg-1', 'stop-mumbai', 'stop-goa', 'train', 0),
  ];

  const newStop = makeStop('stop-pune', 'Pune', 99);

  // Insert Pune at index 1 (between Mumbai and Goa) with independent travel modes
  const plan = computeInsertStopPlan(stops, legs, newStop, 1, {
    incomingMode: 'car',
    outgoingMode: 'bus',
  });

  // 1. Stop order must be [Mumbai(0), Pune(1), Goa(2)]
  assert.deepEqual(
    plan.nextStops.map((s) => ({ id: s.id, stop_order: s.stop_order })),
    [
      { id: 'stop-mumbai', stop_order: 0 },
      { id: 'stop-pune', stop_order: 1 },
      { id: 'stop-goa', stop_order: 2 },
    ]
  );

  // 2. Old direct leg (Mumbai -> Goa) must be marked for deletion
  assert.deepEqual(
    plan.legsToDelete.map((l) => l.id),
    ['leg-1']
  );

  // 3. New consecutive travel segments must be Mumbai -> Pune (car) and Pune -> Goa (bus)
  assert.deepEqual(
    plan.nextLegs.map((l) => ({
      from: l.from_stop_id,
      to: l.to_stop_id,
      mode: l.transport_mode,
      order: l.leg_order,
    })),
    [
      { from: 'stop-mumbai', to: 'stop-pune', mode: 'car', order: 0 },
      { from: 'stop-pune', to: 'stop-goa', mode: 'bus', order: 1 },
    ]
  );
  assert.equal(plan.legsToInsert.length, 2);
});

test('inserting between stops preserves unaffected travel segments in a multi-stop route', () => {
  const stops = [
    makeStop('s1', 'Delhi', 0),
    makeStop('s2', 'Jaipur', 1),
    makeStop('s3', 'Udaipur', 2),
  ];
  const legs = [
    makeLeg('l1', 's1', 's2', 'train', 0),
    makeLeg('l2', 's2', 's3', 'flight', 1),
  ];

  const ajmer = makeStop('s-ajmer', 'Ajmer', 0);
  // Insert Ajmer between Jaipur (1) and Udaipur (2) -> index 2
  const plan = computeInsertStopPlan(stops, legs, ajmer, 2, {
    incomingMode: 'car',
    outgoingMode: 'bike',
  });

  assert.deepEqual(
    plan.nextStops.map((s) => `${s.title}:${s.stop_order}`),
    ['Delhi:0', 'Jaipur:1', 'Ajmer:2', 'Udaipur:3']
  );

  // Delhi -> Jaipur must be preserved with its original ID and 'train' mode
  assert.equal(plan.nextLegs[0].id, 'l1');
  assert.equal(plan.nextLegs[0].transport_mode, 'train');
  assert.equal(plan.nextLegs[0].leg_order, 0);

  // Jaipur -> Udaipur replaced by Jaipur -> Ajmer (car) and Ajmer -> Udaipur (bike)
  assert.deepEqual(plan.legsToDelete.map((l) => l.id), ['l2']);
  assert.deepEqual(
    plan.nextLegs.slice(1).map((l) => ({
      from: l.from_stop_id,
      to: l.to_stop_id,
      mode: l.transport_mode,
      order: l.leg_order,
    })),
    [
      { from: 's2', to: 's-ajmer', mode: 'car', order: 1 },
      { from: 's-ajmer', to: 's3', mode: 'bike', order: 2 },
    ]
  );
});

test('reordering stops updates stop_order and reconciles legs', () => {
  const stops = [
    makeStop('s1', 'Stop A', 0),
    makeStop('s2', 'Stop B', 1),
    makeStop('s3', 'Stop C', 2),
  ];
  const legs = [
    makeLeg('l1', 's1', 's2', 'walk', 0),
    makeLeg('l2', 's2', 's3', 'bus', 1),
  ];

  // Move Stop C (index 2) to index 1 -> [A, C, B]
  const plan = computeReorderStopPlan(stops, legs, 2, 1);

  assert.deepEqual(
    plan.nextStops.map((s) => `${s.id}:${s.stop_order}`),
    ['s1:0', 's3:1', 's2:2']
  );
  assert.deepEqual(
    plan.nextLegs.map((l) => `${l.from_stop_id}->${l.to_stop_id}:${l.leg_order}`),
    ['s1->s3:0', 's3->s2:1']
  );
  assert.deepEqual(plan.legsToDelete.map((l) => l.id), ['l1', 'l2']);
});

test('deleting an intermediate stop bridges remaining stops cleanly', () => {
  const stops = [
    makeStop('s1', 'Stop A', 0),
    makeStop('s2', 'Stop B', 1),
    makeStop('s3', 'Stop C', 2),
  ];
  const legs = [
    makeLeg('l1', 's1', 's2', 'flight', 0),
    makeLeg('l2', 's2', 's3', 'car', 1),
  ];

  const plan = computeDeleteStopPlan(stops, legs, 's2');

  assert.deepEqual(
    plan.nextStops.map((s) => `${s.id}:${s.stop_order}`),
    ['s1:0', 's3:1']
  );
  assert.deepEqual(
    plan.nextLegs.map((l) => ({
      from: l.from_stop_id,
      to: l.to_stop_id,
      mode: l.transport_mode,
      order: l.leg_order,
    })),
    [{ from: 's1', to: 's3', mode: 'flight', order: 0 }]
  );
});

test('reconcileRouteLegs returns empty legs when fewer than 2 stops remain', () => {
  const stops = [makeStop('s1', 'Only Stop', 0)];
  const legs = [makeLeg('l1', 's1', 's2', 'car', 0)];
  const plan = reconcileRouteLegs(stops, legs);
  assert.equal(plan.nextLegs.length, 0);
  assert.deepEqual(plan.legsToDelete.map((l) => l.id), ['l1']);
});

test('duration helpers format and calculate minutes accurately', () => {
  assert.equal(formatDuration(45), '45m');
  assert.equal(formatDuration(120), '2h');
  assert.equal(formatDuration(155), '2h 35m');
  assert.equal(
    computeDurationFromTimes('2026-12-10T10:00:00Z', '2026-12-10T12:45:00Z'),
    165
  );
  assert.equal(
    computeDurationFromTimes('2026-12-10T12:00:00Z', '2026-12-10T10:00:00Z'),
    null
  );
});
