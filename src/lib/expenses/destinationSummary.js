import {
  EXPENSE_CATEGORIES,
  formatPaise,
  getExpenseCategoryMeta,
} from './expenseCalculations.js';
import { CATEGORY_COLORS } from './expenseCharts.js';
import { getTravelModeMeta } from '../route/travelModes.js';

export function formatRouteLegLabel(leg, stopTitleMap) {
  if (!leg) return 'Travel Leg';
  const fromTitle = stopTitleMap?.get(leg.from_stop_id) || 'Origin';
  const toTitle = stopTitleMap?.get(leg.to_stop_id) || 'Destination';
  const modeLabel = getTravelModeMeta(leg.transport_mode).shortLabel;
  return `${fromTitle} → ${toTitle} (${modeLabel})`;
}

export function resolveExpenseGroupKey(expense, stopMap, legMap) {
  if (expense?.stop_id && stopMap.has(expense.stop_id)) {
    return `stop:${expense.stop_id}`;
  }
  if (expense?.route_leg_id && legMap.has(expense.route_leg_id)) {
    return `leg:${expense.route_leg_id}`;
  }
  return 'unassigned';
}

function buildGroupStats(groupMeta, groupExpenses, totalTripPaise, currency) {
  const categoryTotalsPaise = {};
  const categoryCounts = {};
  for (const cat of EXPENSE_CATEGORIES) {
    categoryTotalsPaise[cat.value] = 0;
    categoryCounts[cat.value] = 0;
  }

  let totalPaise = 0;
  let fixedPaise = 0;
  let regularPaise = 0;

  for (const exp of groupExpenses) {
    const amount = Number(exp.amount_paise || 0);
    totalPaise += amount;
    if (exp.is_fixed_cost) {
      fixedPaise += amount;
    } else {
      regularPaise += amount;
    }

    const catKey =
      categoryTotalsPaise[exp.category] !== undefined ? exp.category : 'other';
    categoryTotalsPaise[catKey] += amount;
    categoryCounts[catKey] += 1;
  }

  const categoryBreakdown = [];
  for (const cat of EXPENSE_CATEGORIES) {
    const amountPaise = categoryTotalsPaise[cat.value] || 0;
    if (amountPaise <= 0) continue;
    const meta = getExpenseCategoryMeta(cat.value);
    const percentageWithinGroup =
      totalPaise > 0 ? Math.round((amountPaise / totalPaise) * 1000) / 10 : 0;

    categoryBreakdown.push({
      category: cat.value,
      label: meta.label,
      color: CATEGORY_COLORS[cat.value] || CATEGORY_COLORS.other,
      amountPaise,
      formatted: formatPaise(amountPaise, currency),
      count: categoryCounts[cat.value] || 0,
      percentageWithinGroup,
    });
  }

  categoryBreakdown.sort((a, b) => b.amountPaise - a.amountPaise);

  const percentageOfTrip =
    totalTripPaise > 0
      ? Math.round((totalPaise / totalTripPaise) * 1000) / 10
      : 0;

  return {
    ...groupMeta,
    totalPaise,
    formattedTotal: formatPaise(totalPaise, currency),
    fixedPaise,
    regularPaise,
    expenseCount: groupExpenses.length,
    percentageOfTrip,
    categoryTotalsPaise,
    categoryBreakdown,
    expenses: groupExpenses,
  };
}

/**
 * Groups trip expenses by destination stop or travel leg (with unassigned fallback)
 * without double-counting and without altering individual expense shares or balances.
 */
export function summarizeExpensesByDestination({
  expenses = [],
  stops = [],
  legs = [],
  currency = 'INR',
  includeEmptyStops = true,
} = {}) {
  const orderedStops = [...stops].sort(
    (a, b) => (a.stop_order ?? 0) - (b.stop_order ?? 0)
  );
  const stopMap = new Map(orderedStops.map((s) => [s.id, s]));
  const stopTitleMap = new Map(orderedStops.map((s) => [s.id, s.title]));

  const orderedLegs = [...legs].sort(
    (a, b) => (a.leg_order ?? 0) - (b.leg_order ?? 0)
  );
  const legMap = new Map(orderedLegs.map((l) => [l.id, l]));

  const buckets = new Map();
  for (const s of orderedStops) {
    buckets.set(`stop:${s.id}`, []);
  }
  for (const l of orderedLegs) {
    buckets.set(`leg:${l.id}`, []);
  }
  buckets.set('unassigned', []);

  let totalTripPaise = 0;
  for (const exp of expenses) {
    totalTripPaise += Number(exp.amount_paise || 0);
    const key = resolveExpenseGroupKey(exp, stopMap, legMap);
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key).push(exp);
  }

  const stopGroups = orderedStops.map((stop, idx) =>
    buildGroupStats(
      {
        key: `stop:${stop.id}`,
        type: 'stop',
        stopId: stop.id,
        routeLegId: null,
        stopOrder: idx,
        legOrder: null,
        transportMode: null,
        title: stop.title,
        subtitle:
          stop.location_name && stop.location_name !== stop.title
            ? stop.location_name
            : idx === 0
            ? 'Origin'
            : idx === orderedStops.length - 1 && orderedStops.length > 1
            ? 'Final Destination'
            : `Stop ${idx + 1}`,
      },
      buckets.get(`stop:${stop.id}`) || [],
      totalTripPaise,
      currency
    )
  );

  const legGroups = orderedLegs.map((leg, idx) => {
    const modeMeta = getTravelModeMeta(leg.transport_mode);
    const fromTitle = stopTitleMap.get(leg.from_stop_id) || 'Origin';
    const toTitle = stopTitleMap.get(leg.to_stop_id) || 'Destination';
    return buildGroupStats(
      {
        key: `leg:${leg.id}`,
        type: 'leg',
        stopId: null,
        routeLegId: leg.id,
        stopOrder: null,
        legOrder: idx,
        transportMode: leg.transport_mode,
        title: `${fromTitle} → ${toTitle}`,
        subtitle: `Travel Leg · ${modeMeta.label}`,
      },
      buckets.get(`leg:${leg.id}`) || [],
      totalTripPaise,
      currency
    );
  });

  const unassignedGroup = buildGroupStats(
    {
      key: 'unassigned',
      type: 'unassigned',
      stopId: null,
      routeLegId: null,
      stopOrder: null,
      legOrder: null,
      transportMode: null,
      title: 'General / Unassigned',
      subtitle: 'Trip-wide expenses not tied to a specific stop or travel leg',
    },
    buckets.get('unassigned') || [],
    totalTripPaise,
    currency
  );

  const nonEmptyStopGroups = stopGroups.filter((g) => g.expenseCount > 0);
  const nonEmptyLegGroups = legGroups.filter((g) => g.expenseCount > 0);

  const groups = [
    ...nonEmptyStopGroups,
    ...nonEmptyLegGroups,
    ...(unassignedGroup.expenseCount > 0 ? [unassignedGroup] : []),
  ];

  const destinationSummaryGroups = [
    ...(includeEmptyStops ? stopGroups : nonEmptyStopGroups),
    ...nonEmptyLegGroups,
    ...(unassignedGroup.expenseCount > 0 ? [unassignedGroup] : []),
  ];

  const stopTripPaise = nonEmptyStopGroups.reduce((sum, g) => sum + g.totalPaise, 0);
  const legTripPaise = nonEmptyLegGroups.reduce((sum, g) => sum + g.totalPaise, 0);
  const unassignedTripPaise = unassignedGroup.totalPaise;

  const mostExpensiveDestination =
    [...nonEmptyStopGroups]
      .filter((g) => g.totalPaise > 0)
      .sort((a, b) => b.totalPaise - a.totalPaise || (a.stopOrder ?? 0) - (b.stopOrder ?? 0))[0] ||
    null;

  const mostExpensiveGroup =
    [...groups]
      .filter((g) => g.totalPaise > 0)
      .sort((a, b) => b.totalPaise - a.totalPaise || a.title.localeCompare(b.title))[0] || null;

  return {
    groups,
    destinationSummaryGroups,
    stopGroups,
    legGroups,
    unassignedGroup,
    totalTripPaise,
    stopTripPaise,
    legTripPaise,
    unassignedTripPaise,
    mostExpensiveDestination,
    mostExpensiveGroup,
  };
}
