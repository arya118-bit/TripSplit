import { formatPaise } from '../../expenses/expenseCalculations.js';
import { formatDuration, sortLegs, sortStops } from '../../route/routePlanner.js';
import { getTravelModeMeta } from '../../route/travelModes.js';
import { validateAndNormalizeItinerary } from '../itinerarySchema.js';
import { getProviderCatalogEntry } from '../providers.js';

export class AiProviderError extends Error {
  constructor(message, { code = 'PROVIDER_ERROR', status = 502, retryable = true } = {}) {
    super(message);
    this.name = 'AiProviderError';
    this.code = code;
    this.status = status;
    this.retryable = retryable;
  }
}

function formatDateTimeLine(isoString) {
  if (!isoString) return null;
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString().replace('T', ' ').slice(0, 16) + ' UTC';
}

function computeTripDaysCount(startDate, endDate) {
  if (!startDate || !endDate) return null;
  const start = new Date(`${startDate}T00:00:00Z`).getTime();
  const end = new Date(`${endDate}T00:00:00Z`).getTime();
  if (Number.isNaN(start) || Number.isNaN(end) || end < start) return null;
  return Math.round((end - start) / 86400000) + 1;
}

export function buildServerTripContextPrompt({
  trip,
  stops = [],
  subLocations = [],
  legs = [],
  members = [],
  interests = [],
  customPreferences = '',
  refinementMessage = '',
  currentItinerary = null,
  conversationHistory = [],
}) {
  const orderedStops = sortStops(stops);
  const orderedLegs = sortLegs(legs);
  const legByPair = new Map(orderedLegs.map((l) => [`${l.from_stop_id}->${l.to_stop_id}`, l]));

  const subByParent = new Map();
  for (const sub of subLocations) {
    if (!subByParent.has(sub.parent_stop_id)) {
      subByParent.set(sub.parent_stop_id, []);
    }
    subByParent.get(sub.parent_stop_id).push(sub);
  }

  const activeTravellers = new Set();
  for (const m of members) {
    if (!m.left_at && m.user_id) activeTravellers.add(m.user_id);
  }
  const travellerCount = Math.max(1, activeTravellers.size);
  const daysCount = computeTripDaysCount(trip?.start_date, trip?.end_date);

  const originText = trip?.origin || orderedStops[0]?.title || 'Not specified';
  const destinationText =
    trip?.destination ||
    (orderedStops.length > 1 ? orderedStops[orderedStops.length - 1]?.title : 'Not specified');
  const intermediateStops =
    orderedStops.length > 2 ? orderedStops.slice(1, -1).map((s) => s.title) : [];

  const dateRangeText =
    trip?.start_date && trip?.end_date
      ? `${trip.start_date} to ${trip.end_date}${daysCount ? ` (${daysCount} days)` : ''}`
      : trip?.start_date
      ? `Starting ${trip.start_date}`
      : trip?.end_date
      ? `Ending ${trip.end_date}`
      : 'Flexible dates (plan a realistic 3-day outline unless stops imply more)';

  const budgetText =
    trip?.budget_paise !== null && trip?.budget_paise !== undefined
      ? formatPaise(trip.budget_paise, trip.currency || 'INR')
      : `Not specified (Base currency: ${trip?.currency || 'INR'})`;

  const stopLines = orderedStops.map((stop, idx) => {
    const parts = [`${idx + 1}. ${stop.title}`];
    if (stop.location_name && stop.location_name !== stop.title) {
      parts.push(`(${stop.location_name})`);
    }
    const details = [];
    if (stop.arrival_at) details.push(`Arrival: ${formatDateTimeLine(stop.arrival_at)}`);
    if (stop.departure_at) details.push(`Departure: ${formatDateTimeLine(stop.departure_at)}`);
    if (stop.duration_minutes) details.push(`Planned stay: ${formatDuration(stop.duration_minutes)}`);
    if (stop.notes) details.push(`Existing notes: ${stop.notes}`);

    const existingSubs = subByParent.get(stop.id) || [];
    const subSummary =
      existingSubs.length > 0
        ? `\n   Already planned places under ${stop.title}: ${existingSubs
            .map((s) => `${s.name} (Day ${s.day_number || 1})`)
            .join(', ')}`
        : '';

    return (
      (details.length > 0 ? `${parts.join(' ')} — ${details.join(' | ')}` : parts.join(' ')) +
      subSummary
    );
  });

  const routeSegmentLines = [];
  for (let i = 0; i < orderedStops.length - 1; i += 1) {
    const from = orderedStops[i];
    const to = orderedStops[i + 1];
    const leg = legByPair.get(`${from.id}->${to.id}`);
    const modeLabel = getTravelModeMeta(leg?.transport_mode || 'car').label;
    routeSegmentLines.push(`- ${from.title} -> ${to.title} via ${modeLabel}`);
  }

  const mainCityList = orderedStops.map((s) => s.title).join(', ');

  const systemPrompt = [
    `You are TripSplit AI, an expert group travel planner.`,
    `You MUST respond with ONLY a single valid JSON object matching this exact schema (no markdown fences, no commentary outside JSON):`,
    `{`,
    `  "trip_summary": "Concise 2-3 sentence summary of the itinerary, pacing, and route strategy.",`,
    `  "days": [`,
    `    {`,
    `      "day": 1,`,
    `      "date": "YYYY-MM-DD or Day 1",`,
    `      "activities": [`,
    `        {`,
    `          "name": "Specific attraction, sightseeing spot, or restaurant name",`,
    `          "parent_city": "Exact main destination city name from the trip route (e.g. ${orderedStops[0]?.title || 'City'})",`,
    `          "location": "Neighborhood / Street, City, State or Country",`,
    `          "latitude": null,`,
    `          "longitude": null,`,
    `          "description": "What to do/eat, why it fits, and any budget-friendly tip.",`,
    `          "suggested_duration": "e.g. 2 hours or 45 mins",`,
    `          "category": "sightseeing | food | restaurant | nature | history | adventure | shopping | relaxation | activity",`,
    `          "estimated_cost": 500`,
    `        }`,
    `      ]`,
    `    }`,
    `  ]`,
    `}`,
    `Rules:`,
    `- Always set "latitude": null and "longitude": null (do not guess coordinates; TripSplit geocodes locations separately).`,
    `- "parent_city" MUST identify the exact main route destination city (${mainCityList || 'Main Destination'}) that the attraction belongs to.`,
    `- "estimated_cost" must be a realistic per-person numeric estimate in ${trip?.currency || 'INR'} or null if free/unknown.`,
    `- Organize activities hierarchically under the existing main route cities in sequence without backtracking, and respect travel modes and travel times between cities.`,
    `- Avoid duplicating already-planned places listed under a main location unless asked to refine them.`,
    `- Include restaurants/local food, sightseeing, durations, and budget-friendly options.`,
  ].join('\n');

  const contextSection = [
    `=== TRIP CONTEXT (FROM DATABASE) ===`,
    `Trip Name: ${trip?.title || 'Group Trip'}`,
    `Starting Location: ${originText}`,
    `Final Destination: ${destinationText}`,
    `Intermediate Stops: ${intermediateStops.length > 0 ? intermediateStops.join(', ') : 'None yet'}`,
    `Main Route Cities (in order): ${mainCityList || 'Not specified'}`,
    `Trip Dates & Duration: ${dateRangeText}`,
    `Number of Travellers: ${travellerCount}`,
    `Budget: ${budgetText}`,
    trip?.description ? `Trip Notes: ${trip.description}` : null,
    ``,
    `=== EXISTING MAIN LOCATIONS, TIMINGS & SUB-LOCATIONS ===`,
    stopLines.length > 0 ? stopLines.join('\n') : 'No stops added yet.',
    ``,
    `=== EXISTING INTERCITY ROUTE & TRAVEL MODES ===`,
    routeSegmentLines.length > 0 ? routeSegmentLines.join('\n') : 'No travel legs defined yet.',
    ``,
    interests.length > 0 || customPreferences?.trim()
      ? `=== TRAVELLER PREFERENCES ===\n${
          interests.length > 0 ? `Interests: ${interests.join(', ')}\n` : ''
        }${customPreferences?.trim() ? `Additional Notes: ${customPreferences.trim()}` : ''}`
      : null,
  ]
    .filter((x) => x !== null)
    .join('\n');

  if (refinementMessage?.trim() && currentItinerary) {
    const recentChat = conversationHistory
      .slice(-6)
      .map((m) => `${m.role.toUpperCase()}: ${m.message}`)
      .join('\n');

    const userPrompt = [
      contextSection,
      ``,
      `=== CURRENT ITINERARY JSON ===`,
      JSON.stringify(currentItinerary),
      recentChat ? `\n=== RECENT CONVERSATION ===\n${recentChat}` : null,
      ``,
      `=== REFINEMENT REQUEST ===`,
      refinementMessage.trim(),
      ``,
      `Modify ONLY the relevant day(s) or activities requested above while preserving unaffected days and existing structure. Return the complete updated itinerary JSON matching the required schema.`,
    ]
      .filter((x) => x !== null)
      .join('\n');

    return { systemPrompt, userPrompt };
  }

  const userPrompt = [
    contextSection,
    ``,
    `Generate a realistic day-wise itinerary with 3 to 5 well-paced activities per day covering our route stops, local food, sightseeing, and practical durations.`,
  ].join('\n');

  return { systemPrompt, userPrompt };
}

function mapHttpError(providerName, status, bodyText) {
  let providerDetail = '';
  try {
    const parsed = JSON.parse(bodyText || '{}');
    providerDetail = parsed?.error?.message || parsed?.message || '';
  } catch {
    providerDetail = '';
  }
  const snippet = (providerDetail || bodyText || '').slice(0, 350).toLowerCase();

  if (status === 401 || status === 403 || snippet.includes('invalid_api_key') || snippet.includes('api key not valid')) {
    return new AiProviderError(
      `${providerName} rejected the API key. Check that your API key is valid and active.`,
      { code: 'INVALID_API_KEY', status: 400, retryable: false }
    );
  }
  if (status === 404) {
    return new AiProviderError(
      providerDetail
        ? `${providerName} model not found: ${providerDetail}`
        : `${providerName} model or endpoint was not found (HTTP 404). Try selecting another model.`,
      { code: 'MODEL_NOT_FOUND', status: 404, retryable: false }
    );
  }
  if (status === 429 || snippet.includes('rate limit') || snippet.includes('quota')) {
    return new AiProviderError(
      `${providerName} rate limit or quota exceeded. Please wait a moment and retry.`,
      { code: 'RATE_LIMITED', status: 429, retryable: true }
    );
  }
  if (
    status === 400 &&
    (snippet.includes('context_length') || snippet.includes('max_tokens') || snippet.includes('token'))
  ) {
    return new AiProviderError(
      `${providerName} request exceeded the model token limit. Try shortening extra notes.`,
      { code: 'TOKEN_LIMIT', status: 400, retryable: false }
    );
  }
  if (status >= 500) {
    return new AiProviderError(
      `${providerName} is temporarily unavailable (HTTP ${status}). Please retry shortly.`,
      { code: 'PROVIDER_UNAVAILABLE', status: 502, retryable: true }
    );
  }

  return new AiProviderError(
    providerDetail
      ? `${providerName} API error (HTTP ${status}): ${providerDetail}`
      : `${providerName} API returned HTTP ${status}.`,
    { code: 'PROVIDER_ERROR', status: 502, retryable: true }
  );
}

async function fetchWithTimeout(url, options, timeoutMs = 45000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } catch (err) {
    if (err?.name === 'AbortError') {
      throw new AiProviderError('The AI provider request timed out. Please retry.', {
        code: 'TIMEOUT',
        status: 504,
        retryable: true,
      });
    }
    throw new AiProviderError('Network error while contacting the AI provider.', {
      code: 'NETWORK_ERROR',
      status: 502,
      retryable: true,
    });
  } finally {
    clearTimeout(timer);
  }
}

async function callOpenAi({ apiKey, model, systemPrompt, userPrompt }) {
  const res = await fetchWithTimeout('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      temperature: 0.4,
      max_tokens: 4096,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
    }),
  });

  if (!res.ok) {
    throw mapHttpError('OpenAI', res.status, await res.text());
  }

  const data = await res.json();
  const choice = data?.choices?.[0];
  if (choice?.finish_reason === 'length') {
    throw new AiProviderError(
      'OpenAI response was truncated due to output token limits. Try fewer days or retry.',
      { code: 'TOKEN_LIMIT', status: 502, retryable: true }
    );
  }
  return choice?.message?.content || '';
}

async function callAnthropic({ apiKey, model, systemPrompt, userPrompt }) {
  const res = await fetchWithTimeout('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model,
      max_tokens: 4096,
      temperature: 0.4,
      system: systemPrompt,
      messages: [{ role: 'user', content: userPrompt }],
    }),
  });

  if (!res.ok) {
    throw mapHttpError('Anthropic Claude', res.status, await res.text());
  }

  const data = await res.json();
  if (data?.stop_reason === 'max_tokens') {
    throw new AiProviderError(
      'Claude response hit the max token limit and was truncated. Please retry.',
      { code: 'TOKEN_LIMIT', status: 502, retryable: true }
    );
  }
  const textBlock = (data?.content || []).find((b) => b.type === 'text');
  return textBlock?.text || '';
}

async function callGemini({ apiKey, model, systemPrompt, userPrompt }) {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent`;

  const res = await fetchWithTimeout(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': apiKey,
    },
    body: JSON.stringify({
      systemInstruction: {
        parts: [{ text: systemPrompt }],
      },
      contents: [
        {
          role: 'user',
          parts: [{ text: userPrompt }],
        },
      ],
      generationConfig: {
        temperature: 0.4,
        maxOutputTokens: 8192,
        responseMimeType: 'application/json',
      },
    }),
  });

  if (!res.ok) {
    throw mapHttpError('Google Gemini', res.status, await res.text());
  }

  const data = await res.json();
  const candidate = data?.candidates?.[0];
  if (candidate?.finishReason === 'MAX_TOKENS') {
    throw new AiProviderError(
      'Gemini response hit the output token limit. Please retry.',
      { code: 'TOKEN_LIMIT', status: 502, retryable: true }
    );
  }
  const textParts = (candidate?.content?.parts || [])
    .filter((p) => !p.thought && typeof p.text === 'string')
    .map((p) => p.text);
  return textParts.join('') || '';
}

/**
 * Invokes the chosen official AI provider API and validates the JSON response.
 */
export async function generateStructuredItinerary({
  providerId,
  model,
  credentials,
  tripContext,
}) {
  const catalogEntry = getProviderCatalogEntry(providerId);
  if (!catalogEntry) {
    throw new AiProviderError('Unsupported AI provider.', {
      code: 'UNSUPPORTED_PROVIDER',
      status: 400,
      retryable: false,
    });
  }

  const chosenModel = model || catalogEntry.defaultModel;
  const { systemPrompt, userPrompt } = buildServerTripContextPrompt(tripContext);

  let rawText = '';
  switch (providerId) {
    case 'openai':
      rawText = await callOpenAi({
        apiKey: credentials.apiKey,
        model: chosenModel,
        systemPrompt,
        userPrompt,
      });
      break;
    case 'anthropic':
      rawText = await callAnthropic({
        apiKey: credentials.apiKey,
        model: chosenModel,
        systemPrompt,
        userPrompt,
      });
      break;
    case 'gemini':
      rawText = await callGemini({
        apiKey: credentials.apiKey,
        model: chosenModel,
        systemPrompt,
        userPrompt,
      });
      break;
    default:
      throw new AiProviderError('Unsupported AI provider.', {
        code: 'UNSUPPORTED_PROVIDER',
        status: 400,
        retryable: false,
      });
  }

  try {
    return validateAndNormalizeItinerary(rawText);
  } catch (err) {
    throw new AiProviderError(
      `Received malformed or incomplete itinerary JSON from ${catalogEntry.name}: ${err.message}`,
      { code: 'MALFORMED_RESPONSE', status: 502, retryable: true }
    );
  }
}
