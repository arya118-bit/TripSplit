/**
 * Deterministic matching of AI-generated sightseeing suggestions to existing
 * main trip destinations (`stops`). Ensures AI suggestions are nested under
 * their parent city rather than appended as new main route stops.
 */

const CITY_ALIASES = new Map([
  ['bengaluru', 'bangalore'],
  ['bangalore', 'bangalore'],
  ['blr', 'bangalore'],
  ['mysuru', 'mysore'],
  ['mysore', 'mysore'],
  ['udhagamandalam', 'ooty'],
  ['ootacamund', 'ooty'],
  ['ooty', 'ooty'],
  ['bombay', 'mumbai'],
  ['mumbai', 'mumbai'],
  ['madras', 'chennai'],
  ['chennai', 'chennai'],
  ['calcutta', 'kolkata'],
  ['kolkata', 'kolkata'],
  ['cochin', 'kochi'],
  ['kochi', 'kochi'],
  ['pondicherry', 'puducherry'],
  ['puducherry', 'puducherry'],
  ['trivandrum', 'thiruvananthapuram'],
  ['thiruvananthapuram', 'thiruvananthapuram'],
  ['baroda', 'vadodara'],
  ['vadodara', 'vadodara'],
  ['poona', 'pune'],
  ['pune', 'pune'],
  ['banaras', 'varanasi'],
  ['benares', 'varanasi'],
  ['kashi', 'varanasi'],
  ['varanasi', 'varanasi'],
  ['gurugram', 'gurgaon'],
  ['gurgaon', 'gurgaon'],
  ['panjim', 'panaji'],
  ['panaji', 'panaji'],
  ['alleppey', 'alappuzha'],
  ['alappuzha', 'alappuzha'],
  ['kodagu', 'coorg'],
  ['madikeri', 'coorg'],
  ['coorg', 'coorg'],
  ['simla', 'shimla'],
  ['shimla', 'shimla'],
  ['new delhi', 'delhi'],
  ['delhi', 'delhi'],
  ['ncr', 'delhi'],
]);

const GENERIC_REGION_WORDS = new Set([
  'india',
  'karnataka',
  'tamil nadu',
  'kerala',
  'maharashtra',
  'rajasthan',
  'goa',
  'himachal pradesh',
  'uttarakhand',
  'west bengal',
  'district',
  'state',
  'city',
  'town',
  'downtown',
  'city center',
  'old town',
]);

export function normalizeCityToken(value) {
  if (!value || typeof value !== 'string') return '';
  const cleaned = value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleaned) return '';
  return CITY_ALIASES.get(cleaned) || cleaned;
}

function splitLocationSegments(locationStr) {
  if (!locationStr || typeof locationStr !== 'string') return [];
  return locationStr
    .split(/[,/|\-–—]+/)
    .map((part) => normalizeCityToken(part))
    .filter((token) => token.length >= 2 && !GENERIC_REGION_WORDS.has(token));
}

function buildStopMatchers(stops = [], trip = null) {
  return stops.map((stop, idx) => {
    const titleToken = normalizeCityToken(stop.title);
    const locationSegments = splitLocationSegments(stop.location_name || stop.address || '');
    const tokens = new Set();
    if (titleToken) tokens.add(titleToken);
    for (const seg of locationSegments) {
      tokens.add(seg);
    }

    // Also include trip origin/destination aliases on first/last stop if applicable
    if (idx === 0 && trip?.origin) {
      const originTok = normalizeCityToken(trip.origin);
      if (originTok) tokens.add(originTok);
      for (const seg of splitLocationSegments(trip.origin)) tokens.add(seg);
    }
    if (idx === stops.length - 1 && stops.length > 1 && trip?.destination) {
      const destTok = normalizeCityToken(trip.destination);
      if (destTok) tokens.add(destTok);
      for (const seg of splitLocationSegments(trip.destination)) tokens.add(seg);
    }

    // Expand aliases for every token in the set
    for (const t of [...tokens]) {
      const aliased = CITY_ALIASES.get(t);
      if (aliased) tokens.add(aliased);
    }

    return {
      stop,
      primaryToken: titleToken || locationSegments[0] || '',
      tokens: [...tokens].filter(Boolean),
    };
  });
}

function hasWordMatch(haystackNormalized, needleNormalized) {
  if (!haystackNormalized || !needleNormalized || needleNormalized.length < 3) return false;
  if (haystackNormalized === needleNormalized) return true;
  const escaped = needleNormalized.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?:^|\\s)${escaped}(?:$|\\s)`).test(haystackNormalized);
}

/**
 * Extracts a human-readable candidate city name when a suggestion cannot be matched.
 */
export function inferSuggestedCityLabel(suggestion) {
  if (suggestion?.parent_city && String(suggestion.parent_city).trim()) {
    return String(suggestion.parent_city).trim();
  }
  if (suggestion?.parent_city_label && String(suggestion.parent_city_label).trim()) {
    return String(suggestion.parent_city_label).trim();
  }
  const rawLoc = String(suggestion?.location || '').trim();
  if (!rawLoc) return '';
  const parts = rawLoc
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length >= 2) {
    // e.g. "Abbey Falls, Coorg, Karnataka" -> "Coorg" or "Park, City" -> "City"
    const second = parts[1];
    const normSecond = normalizeCityToken(second);
    if (parts.length >= 3 || !GENERIC_REGION_WORDS.has(normSecond)) {
      return GENERIC_REGION_WORDS.has(normSecond) ? parts[0] : second;
    }
    return parts[0];
  }
  return parts[0] || '';
}

/**
 * Matches a single AI suggestion to an existing main location in `stops`.
 * Never silently falls back to a random stop if the suggestion clearly belongs to another city.
 */
export function matchSuggestionToMainLocations(suggestion, stops = [], trip = null) {
  if (!Array.isArray(stops) || stops.length === 0) {
    return {
      matched: false,
      matchedStopId: null,
      matchedStopTitle: null,
      parentCityLabel: inferSuggestedCityLabel(suggestion),
      confidence: 'none',
    };
  }

  const matchers = buildStopMatchers(stops, trip);
  const parentCityRaw =
    suggestion?.parent_city || suggestion?.parent_city_label || '';
  const parentCityNorm = normalizeCityToken(parentCityRaw);
  const locationSegments = splitLocationSegments(suggestion?.location || '');
  const fullLocationNorm = normalizeCityToken(suggestion?.location || '');
  const nameNorm = normalizeCityToken(suggestion?.name || '');

  let bestMatch = null;
  let bestScore = 0;

  for (const matcher of matchers) {
    let score = 0;

    // 1. Direct match against AI-provided parent_city field
    if (parentCityNorm) {
      if (matcher.primaryToken === parentCityNorm) {
        score = Math.max(score, 100);
      } else if (matcher.tokens.includes(parentCityNorm)) {
        score = Math.max(score, 90);
      } else {
        for (const tok of matcher.tokens) {
          if (hasWordMatch(parentCityNorm, tok) || hasWordMatch(tok, parentCityNorm)) {
            score = Math.max(score, 80);
          }
        }
      }
    }

    // 2. Segment-level match in suggestion.location (e.g., "Lalbagh, Bangalore, Karnataka")
    for (const seg of locationSegments) {
      if (matcher.primaryToken === seg) {
        score = Math.max(score, 85);
      } else if (matcher.tokens.includes(seg)) {
        score = Math.max(score, 75);
      } else {
        for (const tok of matcher.tokens) {
          if (hasWordMatch(seg, tok)) {
            score = Math.max(score, 65);
          }
        }
      }
    }

    // 3. Word-boundary match across full location or activity name (e.g. "Bangalore Palace", "Mysore Zoo")
    for (const tok of matcher.tokens) {
      if (hasWordMatch(fullLocationNorm, tok)) {
        score = Math.max(score, 60);
      }
      if (hasWordMatch(nameNorm, tok)) {
        score = Math.max(score, 55);
      }
    }

    // Also match aliases in full location/name (e.g. "Bengaluru Palace" -> token "bangalore")
    if (nameNorm) {
      for (const word of nameNorm.split(' ')) {
        const aliased = CITY_ALIASES.get(word);
        if (aliased && matcher.tokens.includes(aliased)) {
          score = Math.max(score, 58);
        }
      }
    }
    if (fullLocationNorm) {
      for (const word of fullLocationNorm.split(' ')) {
        const aliased = CITY_ALIASES.get(word);
        if (aliased && matcher.tokens.includes(aliased)) {
          score = Math.max(score, 62);
        }
      }
    }

    if (score > bestScore) {
      bestScore = score;
      bestMatch = matcher.stop;
    }
  }

  if (bestMatch && bestScore >= 55) {
    return {
      matched: true,
      matchedStopId: bestMatch.id,
      matchedStopTitle: bestMatch.title,
      parentCityLabel: bestMatch.title,
      confidence: bestScore >= 80 ? 'high' : 'medium',
    };
  }

  return {
    matched: false,
    matchedStopId: null,
    matchedStopTitle: null,
    parentCityLabel: inferSuggestedCityLabel(suggestion) || 'Unmatched location',
    confidence: 'none',
  };
}

/**
 * Maps an array of AI suggestions to existing main locations, preserving day numbers
 * and assigning deterministic sequential sort_order per (matchedStopId, day_number).
 */
export function matchAllSuggestionsToStops(suggestions = [], stops = [], trip = null) {
  const dayParentCounters = new Map();
  const matched = [];
  const unmatched = [];

  const mapped = suggestions.map((item) => {
    const res = matchSuggestionToMainLocations(item, stops, trip);
    let sortOrder = item.sort_order ?? 0;

    if (res.matched && res.matchedStopId) {
      const counterKey = `${res.matchedStopId}:${item.day_number || 1}`;
      const idx = dayParentCounters.get(counterKey) || 0;
      dayParentCounters.set(counterKey, idx + 1);
      sortOrder = idx;
    }

    const enriched = {
      ...item,
      parent_city_label: res.parentCityLabel,
      matched_stop_id: res.matchedStopId,
      match_confidence: res.confidence,
      sort_order: sortOrder,
    };

    if (res.matched) {
      matched.push(enriched);
    } else {
      unmatched.push(enriched);
    }
    return enriched;
  });

  return {
    suggestions: mapped,
    matched,
    unmatched,
  };
}
