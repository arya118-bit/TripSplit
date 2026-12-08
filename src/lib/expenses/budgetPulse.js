import {
  formatPaise,
  getExpenseCategoryMeta,
} from './expenseCalculations.js';

export const BUDGET_ALERT_THRESHOLDS = [50, 75, 90, 100];

/**
 * Deterministic one-decimal percentage using integer-scaled rounding to avoid
 * IEEE-754 half-up drift (e.g., 12.45 rounding to 12.4).
 */
function roundPercentageOneDecimal(numerator, denominator) {
  if (!denominator || denominator <= 0) return 0;
  return Math.round((numerator * 1000) / denominator) / 10;
}

/**
 * Build deterministic Smart Budget Pulse metrics, threshold alerts (50%, 75%,
 * 90%, 100%, and over-budget), and highest-spending category from real stored
 * trip expenses (integer paise).
 *
 * @param {object} params
 * @param {number|null|undefined} params.budgetPaise
 * @param {Array<object>} [params.expenses]
 * @param {string} [params.currency]
 */
export function evaluateBudgetPulse({
  budgetPaise = null,
  expenses = [],
  currency = 'INR',
} = {}) {
  const safeExpenses = Array.isArray(expenses) ? expenses : [];
  let totalSpentPaise = 0;
  let fixedSpentPaise = 0;
  const categoryMap = new Map();

  for (const exp of safeExpenses) {
    const amount = Number(exp?.amount_paise || 0);
    if (!Number.isFinite(amount) || amount < 0) continue;
    totalSpentPaise += amount;
    if (exp?.is_fixed_cost) {
      fixedSpentPaise += amount;
    }

    const catKey = exp?.category || 'other';
    const existing = categoryMap.get(catKey) || {
      category: catKey,
      label: getExpenseCategoryMeta(catKey).label,
      totalPaise: 0,
      expenseCount: 0,
    };
    existing.totalPaise += amount;
    existing.expenseCount += 1;
    categoryMap.set(catKey, existing);
  }

  const regularSpentPaise = totalSpentPaise - fixedSpentPaise;

  const categoryTotals = [...categoryMap.values()]
    .sort((a, b) => b.totalPaise - a.totalPaise || a.label.localeCompare(b.label))
    .map((entry) => ({
      ...entry,
      formattedTotal: formatPaise(entry.totalPaise, currency),
      percentageOfSpent:
        totalSpentPaise > 0
          ? roundPercentageOneDecimal(entry.totalPaise, totalSpentPaise)
          : 0,
    }));

  const highestSpendingCategory =
    categoryTotals.length > 0 && categoryTotals[0].totalPaise > 0
      ? categoryTotals[0]
      : null;

  const normalizedBudget =
    budgetPaise !== null && budgetPaise !== undefined && Number.isFinite(Number(budgetPaise))
      ? Math.round(Number(budgetPaise))
      : null;

  const hasBudget = normalizedBudget !== null && normalizedBudget > 0;

  if (!hasBudget) {
    return {
      hasBudget: false,
      currency,
      budgetPaise: normalizedBudget,
      formattedBudget: normalizedBudget === 0 ? formatPaise(0, currency) : null,
      totalSpentPaise,
      formattedTotalSpent: formatPaise(totalSpentPaise, currency),
      fixedSpentPaise,
      formattedFixedSpent: formatPaise(fixedSpentPaise, currency),
      regularSpentPaise,
      formattedRegularSpent: formatPaise(regularSpentPaise, currency),
      remainingPaise: null,
      formattedRemaining: null,
      overspentPaise: 0,
      formattedOverspent: formatPaise(0, currency),
      percentage: null,
      progressPercent: 0,
      isWithinBudget: true,
      isAtLimit: false,
      isOverBudget: false,
      status: 'unset',
      statusLabel: 'No budget set',
      reachedThresholds: [],
      highestReachedThreshold: null,
      milestones: [],
      alerts: [],
      activeAlert: null,
      highestSpendingCategory,
      categoryTotals,
    };
  }

  const remainingPaise = normalizedBudget - totalSpentPaise;
  const isOverBudget = totalSpentPaise > normalizedBudget;
  const isAtLimit = totalSpentPaise === normalizedBudget;
  const isWithinBudget = totalSpentPaise <= normalizedBudget;
  const overspentPaise = isOverBudget ? totalSpentPaise - normalizedBudget : 0;
  const percentage = roundPercentageOneDecimal(totalSpentPaise, normalizedBudget);
  const progressPercent = Math.min(100, Math.max(0, percentage));

  // Exact integer comparison prevents floating-point miss at exact milestones
  const milestones = BUDGET_ALERT_THRESHOLDS.map((threshold) => {
    const reached = totalSpentPaise * 100 >= normalizedBudget * threshold;
    const thresholdAmountPaise = Math.round((normalizedBudget * threshold) / 100);
    return {
      threshold,
      reached,
      amountPaise: thresholdAmountPaise,
      formattedAmount: formatPaise(thresholdAmountPaise, currency),
      label: `${threshold}%`,
    };
  });

  const reachedThresholds = milestones.filter((m) => m.reached).map((m) => m.threshold);
  const highestReachedThreshold =
    reachedThresholds.length > 0 ? reachedThresholds[reachedThresholds.length - 1] : null;

  const alerts = [];
  if (isOverBudget) {
    alerts.push({
      id: 'exceeded',
      threshold: 100,
      exceeded: true,
      level: 'exceeded',
      title: `Budget exceeded (${percentage}%)`,
      message: `Group spending is ${formatPaise(overspentPaise, currency)} over the ${formatPaise(
        normalizedBudget,
        currency
      )} trip budget.`,
    });
  } else if (reachedThresholds.includes(100)) {
    alerts.push({
      id: '100',
      threshold: 100,
      exceeded: false,
      level: 'critical',
      title: '100% of budget reached',
      message: `Spending has reached the exact ${formatPaise(
        normalizedBudget,
        currency
      )} budget limit with ${formatPaise(0, currency)} remaining.`,
    });
  }

  if (reachedThresholds.includes(90)) {
    alerts.push({
      id: '90',
      threshold: 90,
      exceeded: false,
      level: 'warning',
      title: '90% budget alert',
      message: isOverBudget
        ? `Passed the 90% milestone (${formatPaise(
            Math.round(normalizedBudget * 0.9),
            currency
          )}).`
        : `Only ${formatPaise(Math.max(remainingPaise, 0), currency)} left before reaching the group budget.`,
    });
  }

  if (reachedThresholds.includes(75)) {
    alerts.push({
      id: '75',
      threshold: 75,
      exceeded: false,
      level: 'caution',
      title: '75% budget alert',
      message: isOverBudget
        ? `Passed the 75% milestone (${formatPaise(
            Math.round(normalizedBudget * 0.75),
            currency
          )}).`
        : `${percentage}% of the budget is used. ${formatPaise(
            Math.max(remainingPaise, 0),
            currency
          )} remains.`,
    });
  }

  if (reachedThresholds.includes(50)) {
    alerts.push({
      id: '50',
      threshold: 50,
      exceeded: false,
      level: 'info',
      title: '50% budget milestone',
      message: `Crossed halfway (${formatPaise(
        Math.round(normalizedBudget * 0.5),
        currency
      )}) of the ${formatPaise(normalizedBudget, currency)} budget.`,
    });
  }

  const activeAlert = alerts[0] || null;

  let status = 'healthy';
  let statusLabel = 'Within budget';
  if (isOverBudget) {
    status = 'exceeded';
    statusLabel = 'Exceeding budget';
  } else if (isAtLimit) {
    status = 'limit';
    statusLabel = 'Budget limit reached';
  } else if (reachedThresholds.includes(90)) {
    status = 'warning';
    statusLabel = 'Near budget limit';
  } else if (reachedThresholds.includes(75)) {
    status = 'caution';
    statusLabel = 'Approaching limit';
  } else if (reachedThresholds.includes(50)) {
    status = 'info';
    statusLabel = 'Within budget · Halfway';
  }

  return {
    hasBudget: true,
    currency,
    budgetPaise: normalizedBudget,
    formattedBudget: formatPaise(normalizedBudget, currency),
    totalSpentPaise,
    formattedTotalSpent: formatPaise(totalSpentPaise, currency),
    fixedSpentPaise,
    formattedFixedSpent: formatPaise(fixedSpentPaise, currency),
    regularSpentPaise,
    formattedRegularSpent: formatPaise(regularSpentPaise, currency),
    remainingPaise,
    formattedRemaining: formatPaise(Math.max(remainingPaise, 0), currency),
    overspentPaise,
    formattedOverspent: formatPaise(overspentPaise, currency),
    percentage,
    progressPercent,
    isWithinBudget,
    isAtLimit,
    isOverBudget,
    status,
    statusLabel,
    reachedThresholds,
    highestReachedThreshold,
    milestones,
    alerts,
    activeAlert,
    highestSpendingCategory,
    categoryTotals,
  };
}

/**
 * Detect whether adding or editing an expense caused spending to cross a new
 * budget threshold (50%, 75%, 90%, 100%, or exceeding >100%).
 */
export function detectCrossedBudgetThreshold({
  previousSpentPaise = 0,
  nextSpentPaise = 0,
  budgetPaise = null,
  currency = 'INR',
} = {}) {
  const budget = Number(budgetPaise || 0);
  if (!Number.isFinite(budget) || budget <= 0) return null;
  if (nextSpentPaise <= previousSpentPaise) return null;

  if (previousSpentPaise <= budget && nextSpentPaise > budget) {
    const over = nextSpentPaise - budget;
    return {
      threshold: 100,
      exceeded: true,
      level: 'exceeded',
      message: `Budget exceeded by ${formatPaise(over, currency)} (${roundPercentageOneDecimal(
        nextSpentPaise,
        budget
      )}% of budget).`,
    };
  }

  for (let i = BUDGET_ALERT_THRESHOLDS.length - 1; i >= 0; i -= 1) {
    const t = BUDGET_ALERT_THRESHOLDS[i];
    const wasReached = previousSpentPaise * 100 >= budget * t;
    const isNowReached = nextSpentPaise * 100 >= budget * t;
    if (!wasReached && isNowReached) {
      const rem = Math.max(budget - nextSpentPaise, 0);
      return {
        threshold: t,
        exceeded: false,
        level: t === 100 ? 'critical' : t === 90 ? 'warning' : t === 75 ? 'caution' : 'info',
        message:
          t === 100
            ? `Budget alert: 100% of your ${formatPaise(budget, currency)} trip budget has been reached.`
            : `Budget alert: Reached ${t}% of your trip budget (${formatPaise(
                rem,
                currency
              )} remaining).`,
      };
    }
  }

  return null;
}
