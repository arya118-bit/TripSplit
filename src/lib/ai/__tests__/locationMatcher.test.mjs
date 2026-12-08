import test from 'node:test';
import assert from 'node:assert/strict';
import {
  inferSuggestedCityLabel,
  matchAllSuggestionsToStops,
  matchSuggestionToMainLocations,
  normalizeCityToken,
} from '../locationMatcher.js';

const SOUTH_INDIA_STOPS = [
  { id: 'stop-blr', title: 'Bangalore', location_name: 'Bengaluru, Karnataka', stop_order: 0 },
  { id: 'stop-mys', title: 'Mysore', location_name: 'Mysuru, Karnataka', stop_order: 1 },
  { id: 'stop-ooty', title: 'Ooty', location_name: 'Udhagamandalam, Tamil Nadu', stop_order: 2 },
];

const SOUTH_INDIA_TRIP = {
  origin: 'Bangalore',
  destination: 'Ooty',
};

test('Test 1 & 2: AI itinerary across Bangalore, Mysore, and Ooty matches every attraction to its parent main location without modifying stops', () => {
  const aiSuggestions = [
    { day_number: 1, name: 'Lalbagh Botanical Garden', parent_city: 'Bangalore', location: 'Lalbagh, Bengaluru, Karnataka' },
    { day_number: 1, name: 'Bangalore Palace', parent_city: 'Bengaluru', location: 'Vasanth Nagar, Bengaluru' },
    { day_number: 1, name: 'Cubbon Park', parent_city: 'Bangalore', location: 'Kasturba Road, Bangalore' },
    { day_number: 2, name: 'ISKCON Temple', parent_city: 'Bangalore', location: 'Rajajinagar, Bengaluru' },
    { day_number: 2, name: 'Vidhana Soudha', parent_city: 'Bangalore', location: 'Ambedkar Veedhi, Bangalore' },
    { day_number: 3, name: 'Mysore Palace', parent_city: 'Mysuru', location: 'Sayyaji Rao Road, Mysuru' },
    { day_number: 3, name: 'Chamundi Hills', parent_city: 'Mysore', location: 'Chamundi Hill, Mysore' },
    { day_number: 4, name: 'Ooty Lake', parent_city: 'Ooty', location: 'Ooty Boat House, Udhagamandalam' },
    { day_number: 4, name: 'Doddabetta Peak', parent_city: 'Ooty', location: 'Doddabetta Rd, Ooty' },
  ];

  const { suggestions, matched, unmatched } = matchAllSuggestionsToStops(
    aiSuggestions,
    SOUTH_INDIA_STOPS,
    SOUTH_INDIA_TRIP
  );

  assert.equal(unmatched.length, 0);
  assert.equal(matched.length, 9);
  assert.equal(SOUTH_INDIA_STOPS.length, 3);

  const blrItems = suggestions.filter((s) => s.matched_stop_id === 'stop-blr');
  const mysItems = suggestions.filter((s) => s.matched_stop_id === 'stop-mys');
  const ootyItems = suggestions.filter((s) => s.matched_stop_id === 'stop-ooty');

  assert.equal(blrItems.length, 5);
  assert.deepEqual(
    blrItems.filter((s) => s.day_number === 1).map((s) => s.sort_order),
    [0, 1, 2]
  );
  assert.deepEqual(
    blrItems.filter((s) => s.day_number === 2).map((s) => s.sort_order),
    [0, 1]
  );
  assert.equal(mysItems.length, 2);
  assert.equal(ootyItems.length, 2);
});

test('Test 3: Additional AI suggestions generated for Bangalore later map strictly under Bangalore (never appended as new main stops)', () => {
  const followUpSuggestions = [
    {
      day_number: 1,
      name: 'Bannerghatta National Park',
      location: 'Bannerghatta Rd, Bengaluru, Karnataka',
    },
    {
      day_number: 2,
      name: 'UB City Mall',
      location: 'Vittal Mallya Rd, Bangalore',
    },
  ];

  const result = matchAllSuggestionsToStops(
    followUpSuggestions,
    SOUTH_INDIA_STOPS,
    SOUTH_INDIA_TRIP
  );

  assert.equal(result.unmatched.length, 0);
  assert.ok(result.matched.every((item) => item.matched_stop_id === 'stop-blr'));
  assert.deepEqual(
    result.matched.map((item) => item.day_number),
    [1, 2]
  );
});

test('Unmatched city suggestions are NOT silently attached to an existing city or appended as main stops', () => {
  const res = matchSuggestionToMainLocations(
    {
      name: 'Abbey Falls',
      parent_city: 'Coorg',
      location: 'Abbey Falls Rd, Madikeri, Kodagu, Karnataka',
    },
    SOUTH_INDIA_STOPS,
    SOUTH_INDIA_TRIP
  );

  assert.equal(res.matched, false);
  assert.equal(res.matchedStopId, null);
  assert.equal(res.parentCityLabel, 'Coorg');
});

test('normalizeCityToken and inferSuggestedCityLabel handle common aliases and comma-separated locations', () => {
  assert.equal(normalizeCityToken('Bengaluru'), 'bangalore');
  assert.equal(normalizeCityToken('Mysuru'), 'mysore');
  assert.equal(normalizeCityToken('Udhagamandalam'), 'ooty');
  assert.equal(
    inferSuggestedCityLabel({ name: 'Abbey Falls', location: 'Abbey Falls, Coorg, Karnataka' }),
    'Coorg'
  );
});
