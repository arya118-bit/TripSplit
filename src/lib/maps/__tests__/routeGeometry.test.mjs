import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildLegCacheKey,
  buildSchematicConnector,
  buildSequentialRouteLegs,
  formatDistanceMeters,
  getModeVisualStyle,
  isValidLatLng,
} from '../routeGeometry.js';
import { resolveLegGeometry } from '../serverRouting.js';
import {
  computeDeleteStopPlan,
  computeInsertStopPlan,
  computeReorderStopPlan,
} from '../../route/routePlanner.js';

test('isValidLatLng strictly rejects null, empty, NaN, and out-of-range coordinates', () => {
  assert.equal(isValidLatLng(null, 72.8), false);
  assert.equal(isValidLatLng(19.0, undefined), false);
  assert.equal(isValidLatLng('', ''), false);
  assert.equal(isValidLatLng(NaN, 72.8), false);
  assert.equal(isValidLatLng(91, 0), false);
  assert.equal(isValidLatLng(-90.1, 0), false);
  assert.equal(isValidLatLng(19, 181), false);
  assert.equal(isValidLatLng(19, -180.5), false);

  assert.equal(isValidLatLng(19.076, 72.8777), true);
  assert.equal(isValidLatLng(0, 0), true);
  assert.equal(isValidLatLng(-33.8688, 151.2093), true);
});

test('getModeVisualStyle covers all 6 modes and marks train/flight as non-OSRM schematic', () => {
  const styles = ['car', 'bus', 'train', 'flight', 'bike', 'walk'].map((m) =>
    getModeVisualStyle(m)
  );
  const colors = new Set(styles.map((s) => s.color));
  assert.equal(colors.size, 6);

  assert.equal(getModeVisualStyle('car').supportsOsrm, true);
  assert.equal(getModeVisualStyle('bus').supportsOsrm, true);
  assert.equal(getModeVisualStyle('bike').supportsOsrm, true);
  assert.equal(getModeVisualStyle('walk').supportsOsrm, true);
  assert.equal(getModeVisualStyle('train').supportsOsrm, false);
  assert.equal(getModeVisualStyle('flight').supportsOsrm, false);
});

test('buildSchematicConnector builds curved arcs for flight/train and straight fallback for car', () => {
  const mumbai = [19.076, 72.8777];
  const delhi = [28.6139, 77.209];

  const flightCurve = buildSchematicConnector(mumbai, delhi, 'flight');
  assert.ok(flightCurve.length > 10);
  assert.deepEqual(flightCurve[0].map((v) => Number(v.toFixed(4))), [19.076, 72.8777]);
  assert.deepEqual(flightCurve[flightCurve.length - 1].map((v) => Number(v.toFixed(4))), [
    28.6139,
    77.209,
  ]);

  const trainCurve = buildSchematicConnector(mumbai, delhi, 'train');
  assert.ok(trainCurve.length > 10);

  const carFallback = buildSchematicConnector(mumbai, delhi, 'car');
  assert.deepEqual(carFallback, [mumbai, delhi]);

  assert.deepEqual(buildSchematicConnector([null, 72], delhi, 'flight'), []);
});

test('resolveLegGeometry never fabricates distances or times for train, flight, or missing coords', async () => {
  const trainRoute = await resolveLegGeometry({
    id: 'l-train',
    fromLat: 19.076,
    fromLon: 72.8777,
    toLat: 18.5204,
    toLon: 73.8567,
    transportMode: 'train',
  });
  assert.equal(trainRoute.geometryType, 'schematic');
  assert.equal(trainRoute.routed, false);
  assert.equal(trainRoute.distanceMeters, null);
  assert.equal(trainRoute.durationMinutes, null);
  assert.ok(trainRoute.coordinates.length >= 2);

  const flightRoute = await resolveLegGeometry({
    id: 'l-flight',
    fromLat: 18.5204,
    fromLon: 73.8567,
    toLat: 15.2993,
    toLon: 74.124,
    transportMode: 'flight',
  });
  assert.equal(flightRoute.geometryType, 'schematic');
  assert.equal(flightRoute.routed, false);
  assert.equal(flightRoute.distanceMeters, null);
  assert.equal(flightRoute.durationMinutes, null);

  const invalidRoute = await resolveLegGeometry({
    id: 'l-bad',
    fromLat: null,
    fromLon: 72.8777,
    toLat: 15.2993,
    toLon: 74.124,
    transportMode: 'car',
  });
  assert.equal(invalidRoute.geometryType, 'unavailable');
  assert.deepEqual(invalidRoute.coordinates, []);
});

test('5-stop route handles insert, reorder, delete, mode changes, and missing coords safely', () => {
  const stops5 = [
    { id: 's1', trip_id: 't1', title: 'Mumbai', stop_order: 0, latitude: 19.076, longitude: 72.8777 },
    { id: 's2', trip_id: 't1', title: 'Lonavala', stop_order: 1, latitude: 18.7557, longitude: 73.4091 },
    { id: 's3', trip_id: 't1', title: 'Pune', stop_order: 2, latitude: 18.5204, longitude: 73.8567 },
    { id: 's4', trip_id: 't1', title: 'Kolhapur', stop_order: 3, latitude: 16.705, longitude: 74.2433 },
    { id: 's5', trip_id: 't1', title: 'Goa', stop_order: 4, latitude: 15.2993, longitude: 74.124 },
  ];
  const legs4 = [
    { id: 'l1', trip_id: 't1', from_stop_id: 's1', to_stop_id: 's2', transport_mode: 'car', leg_order: 0 },
    { id: 'l2', trip_id: 't1', from_stop_id: 's2', to_stop_id: 's3', transport_mode: 'bus', leg_order: 1 },
    { id: 'l3', trip_id: 't1', from_stop_id: 's3', to_stop_id: 's4', transport_mode: 'train', leg_order: 2 },
    { id: 'l4', trip_id: 't1', from_stop_id: 's4', to_stop_id: 's5', transport_mode: 'flight', leg_order: 3 },
  ];

  const seq = buildSequentialRouteLegs(stops5, legs4);
  assert.equal(seq.length, 4);
  assert.equal(seq.every((l) => l.canPlot), true);
  assert.deepEqual(
    seq.map((l) => l.transportMode),
    ['car', 'bus', 'train', 'flight']
  );

  // Missing coordinates on intermediate stop s3 blocks only legs touching s3
  const withMissing = stops5.map((s) =>
    s.id === 's3' ? { ...s, latitude: null, longitude: null } : s
  );
  const seqMissing = buildSequentialRouteLegs(withMissing, legs4);
  assert.equal(seqMissing[0].canPlot, true); // s1 -> s2
  assert.equal(seqMissing[1].canPlot, false); // s2 -> s3
  assert.equal(seqMissing[2].canPlot, false); // s3 -> s4
  assert.equal(seqMissing[3].canPlot, true); // s4 -> s5

  // Insert between two stops preserves 6 stops & reconciles 5 legs
  const satara = { id: 's-satara', trip_id: 't1', title: 'Satara', stop_order: 99, latitude: 17.6805, longitude: 74.0183 };
  const afterInsert = computeInsertStopPlan(stops5, legs4, satara, 3, {
    incomingMode: 'bike',
    outgoingMode: 'walk',
  });
  assert.equal(afterInsert.nextStops.length, 6);
  const seqAfterInsert = buildSequentialRouteLegs(afterInsert.nextStops, afterInsert.nextLegs);
  assert.equal(seqAfterInsert.length, 5);
  assert.equal(seqAfterInsert[2].transportMode, 'bike');
  assert.equal(seqAfterInsert[3].transportMode, 'walk');

  // Reorder updates map legs cleanly
  const afterReorder = computeReorderStopPlan(afterInsert.nextStops, afterInsert.nextLegs, 3, 2);
  const seqAfterReorder = buildSequentialRouteLegs(afterReorder.nextStops, afterReorder.nextLegs);
  assert.equal(seqAfterReorder.length, 5);
  assert.equal(afterReorder.nextStops[2].id, 's-satara');

  // Delete middle stop bridges adjacent stops cleanly
  const afterDelete = computeDeleteStopPlan(stops5, legs4, 's2');
  const seqAfterDelete = buildSequentialRouteLegs(afterDelete.nextStops, afterDelete.nextLegs);
  assert.equal(afterDelete.nextStops.length, 4);
  assert.equal(seqAfterDelete.length, 3);
  assert.equal(seqAfterDelete[0].fromStop.id, 's1');
  assert.equal(seqAfterDelete[0].toStop.id, 's3');
});

test('buildLegCacheKey and formatDistanceMeters behave deterministically', () => {
  assert.equal(
    buildLegCacheKey(19.07604123, 72.87771234, 18.52041, 73.85672, 'cab'),
    '19.07604,72.87771->18.52041,73.85672:car'
  );
  assert.equal(formatDistanceMeters(null), null);
  assert.equal(formatDistanceMeters(850), '850 m');
  assert.equal(formatDistanceMeters(145200), '145 km');
  assert.equal(formatDistanceMeters(12450), '12.5 km');
});
