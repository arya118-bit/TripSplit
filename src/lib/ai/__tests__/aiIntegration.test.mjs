import test from 'node:test';
import assert from 'node:assert/strict';
import { AI_PROVIDER_CATALOG, isValidProviderId } from '../providers.js';
import {
  extractJsonObjectFromText,
  parseDurationToMinutes,
  validateAndNormalizeItinerary,
} from '../itinerarySchema.js';
import { buildServerTripContextPrompt } from '../server/providerClient.js';

test('AI_PROVIDER_CATALOG covers OpenAI, Anthropic, and Gemini only', () => {
  assert.deepEqual(
    AI_PROVIDER_CATALOG.map((p) => p.id),
    ['openai', 'anthropic', 'gemini']
  );
  assert.equal(isValidProviderId('openai'), true);
  assert.equal(isValidProviderId('anthropic'), true);
  assert.equal(isValidProviderId('gemini'), true);
  assert.equal(isValidProviderId('azure_foundry'), false);
  assert.equal(isValidProviderId('perplexity'), false);
  assert.equal(isValidProviderId('copilot_consumer'), false);
});

test('extractJsonObjectFromText handles plain JSON, markdown fences, and wrapped text', () => {
  assert.deepEqual(extractJsonObjectFromText('{"trip_summary":"ok","days":[]}'), {
    trip_summary: 'ok',
    days: [],
  });

  const fenced = 'Here is the plan:\n```json\n{"trip_summary":"Great","days":[]}\n```\nEnjoy!';
  assert.deepEqual(extractJsonObjectFromText(fenced), {
    trip_summary: 'Great',
    days: [],
  });

  assert.throws(() => extractJsonObjectFromText('not json at all'), /valid JSON/);
});

test('validateAndNormalizeItinerary validates schema and strips unverified AI coordinates', () => {
  const normalized = validateAndNormalizeItinerary({
    trip_summary: '  Mumbai to Goa coastal trip  ',
    days: [
      {
        day: 1,
        date: '2026-12-15',
        activities: [
          {
            name: 'Tiger Point',
            parent_city: 'Lonavala',
            location: 'Lonavala, Maharashtra',
            latitude: 99.999, // untrusted/hallucinated AI coords must NOT be trusted
            longitude: 73.4,
            description: 'Scenic cliff viewpoint',
            suggested_duration: '1.5 hours',
            category: 'nature',
            estimated_cost: '250',
          },
        ],
      },
    ],
  });

  assert.equal(normalized.trip_summary, 'Mumbai to Goa coastal trip');
  assert.equal(normalized.days.length, 1);
  const act = normalized.days[0].activities[0];
  assert.equal(act.name, 'Tiger Point');
  assert.equal(act.parent_city, 'Lonavala');
  assert.equal(act.latitude, null);
  assert.equal(act.longitude, null);
  assert.equal(act.coord_source, 'none');
  assert.equal(act.duration_minutes, 90);
  assert.equal(act.estimated_cost, 250);

  assert.throws(() => validateAndNormalizeItinerary({ trip_summary: 'x', days: [] }), /non-empty/);
});

test('parseDurationToMinutes converts common AI duration strings deterministically', () => {
  assert.equal(parseDurationToMinutes('2 hours'), 120);
  assert.equal(parseDurationToMinutes('1 hr 30 mins'), 90);
  assert.equal(parseDurationToMinutes('45m'), 45);
  assert.equal(parseDurationToMinutes('invalid'), null);
});

test('buildServerTripContextPrompt includes DB context, nested sub-locations, and targeted refinement instructions', () => {
  const { systemPrompt, userPrompt } = buildServerTripContextPrompt({
    trip: {
      title: 'Rajasthan Loop',
      origin: 'Delhi',
      destination: 'Udaipur',
      start_date: '2026-12-20',
      end_date: '2026-12-23',
      currency: 'INR',
      budget_paise: 4000000,
    },
    stops: [
      { id: 's1', title: 'Delhi', stop_order: 0 },
      { id: 's2', title: 'Jaipur', stop_order: 1, notes: 'Amber Fort' },
      { id: 's3', title: 'Udaipur', stop_order: 2 },
    ],
    subLocations: [
      { id: 'sub1', parent_stop_id: 's2', day_number: 2, name: 'Hawa Mahal' },
    ],
    legs: [
      { from_stop_id: 's1', to_stop_id: 's2', transport_mode: 'train', leg_order: 0 },
      { from_stop_id: 's2', to_stop_id: 's3', transport_mode: 'car', leg_order: 1 },
    ],
    members: [
      { user_id: 'u1', left_at: null },
      { user_id: 'u2', left_at: null },
    ],
    interests: ['Historical places', 'Budget travel'],
    refinementMessage: 'Make Day 2 less hectic',
    currentItinerary: { trip_summary: 'Old', days: [] },
    conversationHistory: [{ role: 'user', message: 'Initial request' }],
  });

  assert.match(systemPrompt, /"trip_summary"/);
  assert.match(systemPrompt, /"parent_city"/);
  assert.match(userPrompt, /Rajasthan Loop/);
  assert.match(userPrompt, /Intermediate Stops: Jaipur/);
  assert.match(userPrompt, /Hawa Mahal/);
  assert.match(userPrompt, /Delhi -> Jaipur via Train/);
  assert.match(userPrompt, /₹40,000\.00/);
  assert.match(userPrompt, /Make Day 2 less hectic/);
  assert.match(userPrompt, /Modify ONLY the relevant day/);
});
