import {
  formatPaise,
  getExpenseCategoryMeta,
  summarizeTripExpenses,
} from './expenseCalculations.js';
import {
  formatRouteLegLabel,
  summarizeExpensesByDestination,
} from './destinationSummary.js';
import { evaluateBudgetPulse } from './budgetPulse.js';
import { buildTripSettlementPlan } from '../settlements/settlementEngine.js';
import { getTravelModeMeta } from '../route/travelModes.js';
import { formatCalendarDate } from '../dates/formatDate.js';

function roundOneDecimal(numerator, denominator) {
  if (!denominator || denominator <= 0) return 0;
  return Math.round((numerator * 1000) / denominator) / 10;
}

function getMemberDisplayName(member) {
  return (
    member?.profile?.full_name?.trim() ||
    member?.profile?.email?.split('@')[0] ||
    'Member'
  );
}

function toYmd(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function parseYmdUtcMs(ymd) {
  if (!ymd || typeof ymd !== 'string') return null;
  const match = ymd.slice(0, 10).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;
  return Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
}

/**
 * Determine trip schedule status strictly from start_date / end_date.
 * Pass `nowDate = null` on SSR to keep initial HTML deterministic.
 */
export function getTripCompletionState(trip, nowDate = null) {
  const startDate = trip?.start_date ? String(trip.start_date).slice(0, 10) : null;
  const endDate = trip?.end_date ? String(trip.end_date).slice(0, 10) : null;

  const startMs = parseYmdUtcMs(startDate);
  const endMs = parseYmdUtcMs(endDate);
  const durationDays =
    startMs !== null && endMs !== null && endMs >= startMs
      ? Math.round((endMs - startMs) / 86_400_000) + 1
      : null;

  if (!nowDate || !(nowDate instanceof Date) || Number.isNaN(nowDate.getTime())) {
    return {
      isCompleted: false,
      status: startDate || endDate ? 'scheduled' : 'unscheduled',
      startDate,
      endDate,
      durationDays,
    };
  }

  const todayYmd = toYmd(nowDate);
  if (endDate && endDate < todayYmd) {
    return {
      isCompleted: true,
      status: 'completed',
      startDate,
      endDate,
      durationDays,
    };
  }
  if (startDate && startDate > todayYmd) {
    return {
      isCompleted: false,
      status: 'upcoming',
      startDate,
      endDate,
      durationDays,
    };
  }
  if (startDate || endDate) {
    return {
      isCompleted: false,
      status: 'ongoing',
      startDate,
      endDate,
      durationDays,
    };
  }

  return {
    isCompleted: false,
    status: 'unscheduled',
    startDate: null,
    endDate: null,
    durationDays: null,
  };
}

/**
 * Build a deterministic, factual Trip Wrapped recap strictly from stored trip,
 * route, member, expense, and share data. Zero invented metrics.
 */
export function buildTripWrapped({
  trip = {},
  stops = [],
  subLocations = [],
  legs = [],
  members = [],
  expenses = [],
  shares = [],
  nowDate = null,
} = {}) {
  const currency = trip?.currency || 'INR';
  const completion = getTripCompletionState(trip, nowDate);

  const orderedStops = [...stops].sort(
    (a, b) => (a.stop_order ?? 0) - (b.stop_order ?? 0) || String(a.id).localeCompare(String(b.id))
  );
  const orderedLegs = [...legs].sort(
    (a, b) => (a.leg_order ?? 0) - (b.leg_order ?? 0) || String(a.id).localeCompare(String(b.id))
  );

  const stopTitleMap = new Map(orderedStops.map((s) => [s.id, s.title]));
  const legLabelMap = new Map(
    orderedLegs.map((l) => [l.id, formatRouteLegLabel(l, stopTitleMap)])
  );

  // Deduplicate member rows by user_id (preferring active row, retaining earliest join)
  const memberByUser = new Map();
  for (const m of members) {
    const existing = memberByUser.get(m.user_id);
    if (!existing) {
      memberByUser.set(m.user_id, {
        ...m,
        displayName: getMemberDisplayName(m),
        earliestJoinedAt: m.joined_at || null,
      });
    } else {
      const preferCurrent = !m.left_at && Boolean(existing.left_at);
      const earliestJoinedAt =
        existing.earliestJoinedAt && m.joined_at
          ? existing.earliestJoinedAt < m.joined_at
            ? existing.earliestJoinedAt
            : m.joined_at
          : existing.earliestJoinedAt || m.joined_at || null;
      memberByUser.set(m.user_id, {
        ...(preferCurrent ? m : existing),
        displayName: preferCurrent ? getMemberDisplayName(m) : existing.displayName,
        earliestJoinedAt,
      });
    }
  }
  const uniqueMembers = [...memberByUser.values()];
  const activeMembers = uniqueMembers.filter((m) => !m.left_at);

  const expenseSummary = summarizeTripExpenses(expenses, shares, members);
  const totalSpentPaise = expenseSummary.totalTripPaise;
  const fixedCostPaise = expenseSummary.totalFixedCostPaise;
  const regularCostPaise = totalSpentPaise - fixedCostPaise;

  const destinationSummary = summarizeExpensesByDestination({
    expenses,
    stops: orderedStops,
    legs: orderedLegs,
    currency,
    includeEmptyStops: false,
  });

  const budgetPulse = evaluateBudgetPulse({
    budgetPaise: trip?.budget_paise ?? null,
    expenses,
    currency,
  });

  let settlementPlan = null;
  let settlementError = null;
  try {
    settlementPlan = buildTripSettlementPlan(expenses, shares, members);
  } catch (err) {
    settlementError = err?.message || 'Unable to compute settlement summary.';
  }

  // Per-member counts & contributions
  const paidCountByUser = new Map();
  const sharedCountByUser = new Map();
  for (const exp of expenses) {
    if (exp?.paid_by) {
      paidCountByUser.set(exp.paid_by, (paidCountByUser.get(exp.paid_by) || 0) + 1);
    }
  }
  for (const s of shares) {
    if (s?.user_id) {
      sharedCountByUser.set(s.user_id, (sharedCountByUser.get(s.user_id) || 0) + 1);
    }
  }

  const totalConsumedSum = expenseSummary.memberBalances.reduce(
    (sum, b) => sum + (b.sharePaise ?? 0),
    0
  );

  const contributions = expenseSummary.memberBalances
    .map((bal) => {
      const meta = memberByUser.get(bal.user_id);
      const consumedPaise = bal.sharePaise ?? 0;
      return {
        user_id: bal.user_id,
        displayName: meta?.displayName || 'Member',
        role: meta?.role || 'member',
        isActive: meta ? !meta.left_at : true,
        joined_at: meta?.earliestJoinedAt || meta?.joined_at || null,
        left_at: meta?.left_at || null,
        paidPaise: bal.paidPaise,
        formattedPaid: formatPaise(bal.paidPaise, currency),
        paidPercent: roundOneDecimal(bal.paidPaise, totalSpentPaise),
        consumedPaise,
        formattedConsumed: formatPaise(consumedPaise, currency),
        consumedPercent: roundOneDecimal(consumedPaise, totalConsumedSum || totalSpentPaise),
        netPaise: bal.netPaise,
        formattedNet: `${bal.netPaise > 0 ? '+' : ''}${formatPaise(bal.netPaise, currency)}`,
        paidExpenseCount: paidCountByUser.get(bal.user_id) || 0,
        sharedExpenseCount: sharedCountByUser.get(bal.user_id) || 0,
      };
    })
    .sort((a, b) => b.paidPaise - a.paidPaise || b.consumedPaise - a.consumedPaise || a.displayName.localeCompare(b.displayName));

  const topContributor =
    contributions.length > 0 && contributions[0].paidPaise > 0 ? contributions[0] : null;

  // Most expensive major destination (stop) & sorted destination breakdown
  const nonEmptyStops = destinationSummary.stopGroups
    .filter((g) => g.totalPaise > 0)
    .sort((a, b) => b.totalPaise - a.totalPaise || (a.stopOrder ?? 0) - (b.stopOrder ?? 0));
  const mostExpensiveDestination = nonEmptyStops[0] || null;

  const destinationBreakdown = [...destinationSummary.groups].sort(
    (a, b) => b.totalPaise - a.totalPaise || a.title.localeCompare(b.title)
  );

  // Biggest single expense
  let biggestRaw = null;
  for (const exp of expenses) {
    const amt = Number(exp?.amount_paise || 0);
    if (!biggestRaw || amt > Number(biggestRaw.amount_paise || 0)) {
      biggestRaw = exp;
    }
  }
  const biggestExpense = biggestRaw
    ? {
        id: biggestRaw.id,
        title: biggestRaw.title,
        amountPaise: Number(biggestRaw.amount_paise || 0),
        formattedAmount: formatPaise(Number(biggestRaw.amount_paise || 0), currency),
        category: biggestRaw.category || 'other',
        categoryLabel: getExpenseCategoryMeta(biggestRaw.category).label,
        paidByName: memberByUser.get(biggestRaw.paid_by)?.displayName || 'Member',
        incurred_at: biggestRaw.incurred_at,
        dateLabel: biggestRaw.incurred_at
          ? formatCalendarDate(biggestRaw.incurred_at, {
              month: 'short',
              day: 'numeric',
              year: 'numeric',
            }) || ''
          : '',
        locationLabel: biggestRaw.stop_id
          ? stopTitleMap.get(biggestRaw.stop_id) || null
          : biggestRaw.route_leg_id
          ? legLabelMap.get(biggestRaw.route_leg_id) || null
          : null,
        participantCount: Array.isArray(biggestRaw.participant_ids)
          ? biggestRaw.participant_ids.length
          : 0,
      }
    : null;

  // Day-wise spending highlights (grouped deterministically by UTC YYYY-MM-DD)
  const dayBuckets = new Map();
  let earliestExpenseMs = null;

  for (const exp of expenses) {
    if (!exp?.incurred_at) continue;
    const ms = new Date(exp.incurred_at).getTime();
    if (!Number.isNaN(ms)) {
      if (earliestExpenseMs === null || ms < earliestExpenseMs) {
        earliestExpenseMs = ms;
      }
    }
    const dateKey = String(exp.incurred_at).slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) continue;

    const existing = dayBuckets.get(dateKey) || {
      dateKey,
      totalPaise: 0,
      expenseCount: 0,
      categoryTotals: new Map(),
      topExpense: null,
    };
    const amt = Number(exp.amount_paise || 0);
    existing.totalPaise += amt;
    existing.expenseCount += 1;

    const cat = exp.category || 'other';
    existing.categoryTotals.set(cat, (existing.categoryTotals.get(cat) || 0) + amt);
    if (!existing.topExpense || amt > existing.topExpense.amountPaise) {
      existing.topExpense = { title: exp.title, amountPaise: amt };
    }
    dayBuckets.set(dateKey, existing);
  }

  const days = [...dayBuckets.values()]
    .sort((a, b) => a.dateKey.localeCompare(b.dateKey))
    .map((bucket) => {
      let topCat = 'other';
      let topCatPaise = -1;
      for (const [cat, val] of bucket.categoryTotals.entries()) {
        if (val > topCatPaise) {
          topCat = cat;
          topCatPaise = val;
        }
      }
      return {
        dateKey: bucket.dateKey,
        label:
          formatCalendarDate(bucket.dateKey, {
            month: 'short',
            day: 'numeric',
          }) || bucket.dateKey,
        fullDateLabel:
          formatCalendarDate(bucket.dateKey, {
            month: 'short',
            day: 'numeric',
            year: 'numeric',
          }) || bucket.dateKey,
        totalPaise: bucket.totalPaise,
        formattedTotal: formatPaise(bucket.totalPaise, currency),
        expenseCount: bucket.expenseCount,
        topCategory: topCat,
        topCategoryLabel: getExpenseCategoryMeta(topCat).label,
        topExpenseTitle: bucket.topExpense?.title || '',
        sharePercent: roundOneDecimal(bucket.totalPaise, totalSpentPaise),
      };
    });

  const sortedDaysBySpend = [...days].sort(
    (a, b) => b.totalPaise - a.totalPaise || a.dateKey.localeCompare(b.dateKey)
  );
  const peakSpendingDay = sortedDaysBySpend[0] || null;
  const lightestSpendingDay =
    sortedDaysBySpend.length > 1 ? sortedDaysBySpend[sortedDaysBySpend.length - 1] : null;
  const averagePerActiveDayPaise =
    days.length > 0 ? Math.round(totalSpentPaise / days.length) : 0;

  // Itinerary & travel modes statistics (strictly from stored rows)
  const modeCounts = new Map();
  let trackedDistanceMeters = 0;
  let hasTrackedDistance = false;
  for (const leg of orderedLegs) {
    const mode = leg?.transport_mode || 'other';
    modeCounts.set(mode, (modeCounts.get(mode) || 0) + 1);
    const d = Number(leg?.distance_meters);
    if (Number.isFinite(d) && d > 0) {
      trackedDistanceMeters += d;
      hasTrackedDistance = true;
    }
  }
  const travelModesUsed = [...modeCounts.entries()]
    .map(([mode, count]) => ({
      mode,
      label: getTravelModeMeta(mode).label,
      shortLabel: getTravelModeMeta(mode).shortLabel,
      count,
    }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));

  const visitedPlacesCount = subLocations.filter((s) => Boolean(s?.is_completed)).length;

  // Factual late-join / early-exit participation notes based on actual timestamps
  const lateJoinerNames =
    earliestExpenseMs !== null
      ? uniqueMembers
          .filter((m) => {
            const jMs = m.earliestJoinedAt ? new Date(m.earliestJoinedAt).getTime() : NaN;
            return !Number.isNaN(jMs) && jMs > earliestExpenseMs;
          })
          .map((m) => m.displayName)
      : [];
  const earlyExitNames = uniqueMembers
    .filter((m) => Boolean(m.left_at))
    .map((m) => m.displayName);

  const memberCountForAverage = uniqueMembers.length;
  const perMemberAveragePaise =
    memberCountForAverage > 0 ? Math.round(totalSpentPaise / memberCountForAverage) : 0;
  const averageExpensePaise =
    expenses.length > 0 ? Math.round(totalSpentPaise / expenses.length) : 0;

  const formattedTransfers = (settlementPlan?.transfers || []).map((t) => ({
    ...t,
    fromName: memberByUser.get(t.fromUserId)?.displayName || 'Member',
    toName: memberByUser.get(t.toUserId)?.displayName || 'Member',
    formattedAmount: formatPaise(t.amountPaise, currency),
  }));
  const totalTransferVolumePaise = formattedTransfers.reduce(
    (sum, t) => sum + t.amountPaise,
    0
  );

  return {
    tripMeta: {
      id: trip?.id || '',
      title: trip?.title || 'Untitled Trip',
      origin: trip?.origin || orderedStops[0]?.title || '',
      destination:
        trip?.destination ||
        (orderedStops.length > 1 ? orderedStops[orderedStops.length - 1]?.title : '') ||
        '',
      currency,
      completion,
    },
    totals: {
      totalSpentPaise,
      formattedTotalSpent: formatPaise(totalSpentPaise, currency),
      fixedCostPaise,
      formattedFixedCost: formatPaise(fixedCostPaise, currency),
      regularCostPaise,
      formattedRegularCost: formatPaise(regularCostPaise, currency),
      expenseCount: expenses.length,
      averageExpensePaise,
      formattedAverageExpense: formatPaise(averageExpensePaise, currency),
      perMemberAveragePaise,
      formattedPerMemberAverage: formatPaise(perMemberAveragePaise, currency),
      activeMemberCount: activeMembers.length,
      totalMemberCount: uniqueMembers.length,
    },
    budget: budgetPulse,
    contributions,
    topContributor,
    mostExpensiveDestination,
    destinationBreakdown,
    highestSpendingCategory: budgetPulse.highestSpendingCategory,
    categoryBreakdown: budgetPulse.categoryTotals,
    biggestExpense,
    dayWiseHighlights: {
      days,
      activeSpendingDays: days.length,
      peakSpendingDay,
      lightestSpendingDay,
      averagePerActiveDayPaise,
      formattedAveragePerActiveDay: formatPaise(averagePerActiveDayPaise, currency),
    },
    itineraryHighlights: {
      majorStopsCount: orderedStops.length,
      nestedPlacesCount: subLocations.length,
      visitedPlacesCount,
      routeLegsCount: orderedLegs.length,
      trackedDistanceMeters: hasTrackedDistance ? trackedDistanceMeters : null,
      travelModesUsed,
      stopTitles: orderedStops.map((s) => s.title),
    },
    settlementSummary: {
      error: settlementError,
      transferCount: formattedTransfers.length,
      transfers: formattedTransfers,
      totalTransferVolumePaise,
      formattedTotalTransferVolume: formatPaise(totalTransferVolumePaise, currency),
      isSettled: Boolean(settlementPlan) && formattedTransfers.length === 0,
      isBalanced: Boolean(settlementPlan) && settlementPlan.netBalanceSumPaise === 0,
    },
    membershipNotes: {
      lateJoinersCount: lateJoinerNames.length,
      earlyExitsCount: earlyExitNames.length,
      lateJoinerNames,
      earlyExitNames,
    },
  };
}

/**
 * Format a clean, shareable plain-text Trip Wrapped summary for clipboard or .txt download.
 */
export function formatTripWrappedText(wrapped) {
  if (!wrapped) return '';
  const { tripMeta, totals, budget, mostExpensiveDestination, highestSpendingCategory, biggestExpense, dayWiseHighlights, contributions, itineraryHighlights, settlementSummary } = wrapped;

  const lines = [
    `TRIPSPLIT — TRIP WRAPPED`,
    `========================================`,
    `Trip: ${tripMeta.title}`,
  ];

  if (tripMeta.origin || tripMeta.destination) {
    lines.push(`Route: ${[tripMeta.origin, tripMeta.destination].filter(Boolean).join(' → ')}`);
  }
  if (tripMeta.completion.startDate || tripMeta.completion.endDate) {
    const dur = tripMeta.completion.durationDays
      ? ` (${tripMeta.completion.durationDays} ${tripMeta.completion.durationDays === 1 ? 'day' : 'days'})`
      : '';
    lines.push(
      `Dates: ${tripMeta.completion.startDate || 'TBD'} to ${tripMeta.completion.endDate || 'TBD'}${dur}`
    );
  }

  lines.push(
    ``,
    `EXPENDITURE SUMMARY`,
    `----------------------------------------`,
    `Total Group Spend: ${totals.formattedTotalSpent} (${totals.expenseCount} expenses)`,
    `Fixed / Advance: ${totals.formattedFixedCost} | Regular: ${totals.formattedRegularCost}`,
    `Travelers: ${totals.totalMemberCount} total (${totals.activeMemberCount} active)`,
    `Avg per Traveler: ${totals.formattedPerMemberAverage}`
  );

  if (budget?.hasBudget) {
    lines.push(
      `Budget: ${budget.formattedBudget} (${budget.percentage}% used — ${budget.statusLabel})`
    );
    lines.push(
      budget.isOverBudget
        ? `Over Budget By: ${budget.formattedOverspent}`
        : `Remaining Budget: ${budget.formattedRemaining}`
    );
  }

  lines.push(``, `TOP HIGHLIGHTS`, `----------------------------------------`);
  if (mostExpensiveDestination) {
    lines.push(
      `Most Expensive Destination: ${mostExpensiveDestination.title} (${mostExpensiveDestination.formattedTotal} · ${mostExpensiveDestination.percentageOfTrip}%)`
    );
  }
  if (highestSpendingCategory) {
    lines.push(
      `Highest Spending Category: ${highestSpendingCategory.label} (${highestSpendingCategory.formattedTotal} · ${highestSpendingCategory.percentageOfSpent}%)`
    );
  }
  if (biggestExpense) {
    lines.push(
      `Largest Single Expense: ${biggestExpense.title} — ${biggestExpense.formattedAmount} (paid by ${biggestExpense.paidByName})`
    );
  }
  if (dayWiseHighlights.peakSpendingDay) {
    lines.push(
      `Peak Spending Day: ${dayWiseHighlights.peakSpendingDay.fullDateLabel} (${dayWiseHighlights.peakSpendingDay.formattedTotal} across ${dayWiseHighlights.peakSpendingDay.expenseCount} expenses)`
    );
  }

  if (itineraryHighlights.majorStopsCount > 0) {
    lines.push(
      ``,
      `ITINERARY STATS`,
      `----------------------------------------`,
      `Major Stops: ${itineraryHighlights.majorStopsCount} (${itineraryHighlights.stopTitles.join(' → ')})`,
      `Nested Places: ${itineraryHighlights.nestedPlacesCount} (${itineraryHighlights.visitedPlacesCount} visited)`
    );
    if (itineraryHighlights.travelModesUsed.length > 0) {
      lines.push(
        `Travel Modes: ${itineraryHighlights.travelModesUsed
          .map((m) => `${m.label} (${m.count})`)
          .join(', ')}`
      );
    }
  }

  if (contributions.length > 0) {
    lines.push(``, `INDIVIDUAL CONTRIBUTIONS`, `----------------------------------------`);
    for (const c of contributions) {
      const tag = c.isActive ? '' : ' [left early]';
      lines.push(
        `- ${c.displayName}${tag}: Paid ${c.formattedPaid} (${c.paidPercent}%) | Share ${c.formattedConsumed} | Net ${c.formattedNet}`
      );
    }
  }

  if (dayWiseHighlights.days.length > 0) {
    lines.push(``, `DAY-WISE SPENDING`, `----------------------------------------`);
    for (const d of dayWiseHighlights.days) {
      lines.push(
        `- ${d.fullDateLabel}: ${d.formattedTotal} (${d.expenseCount} ${
          d.expenseCount === 1 ? 'expense' : 'expenses'
        }, top: ${d.topCategoryLabel})`
      );
    }
  }

  lines.push(``, `SETTLEMENT PLAN`, `----------------------------------------`);
  if (settlementSummary.isSettled) {
    lines.push(`All balances are settled (0 transfers required).`);
  } else {
    for (const t of settlementSummary.transfers) {
      lines.push(`- ${t.fromName} → ${t.toName}: ${t.formattedAmount}`);
    }
  }

  lines.push(``, `Generated deterministically by TripSplit.`);
  return lines.join('\n');
}
