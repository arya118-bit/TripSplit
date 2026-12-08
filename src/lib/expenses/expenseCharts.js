import {
  EXPENSE_CATEGORIES,
  formatPaise,
  getExpenseCategoryMeta,
} from './expenseCalculations.js';

export const CATEGORY_COLORS = {
  food: '#173D32',
  stay: '#D98254',
  transport: '#3C6E5D',
  activity: '#9C6B3B',
  shopping: '#C46D5E',
  other: '#6E7772',
};

/**
 * Aggregates real expenses by category in integer paise for charting.
 */
export function buildCategoryExpenditureData(expenses = [], currency = 'INR') {
  const totals = new Map();
  for (const cat of EXPENSE_CATEGORIES) {
    totals.set(cat.value, { amountPaise: 0, count: 0 });
  }

  let grandTotalPaise = 0;
  for (const exp of expenses) {
    const key = totals.has(exp.category) ? exp.category : 'other';
    const current = totals.get(key);
    const amount = Number(exp.amount_paise || 0);
    current.amountPaise += amount;
    current.count += 1;
    grandTotalPaise += amount;
  }

  const rows = [];
  for (const [category, stats] of totals.entries()) {
    if (stats.amountPaise <= 0) continue;
    const meta = getExpenseCategoryMeta(category);
    const percentage =
      grandTotalPaise > 0
        ? Math.round((stats.amountPaise / grandTotalPaise) * 1000) / 10
        : 0;

    rows.push({
      category,
      label: meta.label,
      amountPaise: stats.amountPaise,
      amount: Number((stats.amountPaise / 100).toFixed(2)),
      formatted: formatPaise(stats.amountPaise, currency),
      count: stats.count,
      percentage,
      color: CATEGORY_COLORS[category] || CATEGORY_COLORS.other,
    });
  }

  return rows.sort((a, b) => b.amountPaise - a.amountPaise);
}

function getLocalDayKey(isoString, timeZone) {
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return null;
  if (timeZone === 'UTC') {
    const year = d.getUTCFullYear();
    const month = String(d.getUTCMonth() + 1).padStart(2, '0');
    const day = String(d.getUTCDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function formatDayLabel(dayKey) {
  const [y, m, d] = dayKey.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return new Intl.DateTimeFormat('en-IN', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  })
    .format(date)
    .replace(/[\u00a0\u202f]/g, ' ');
}

/**
 * Aggregates real expenses by calendar day in integer paise (separating regular vs fixed/advance).
 */
export function buildDailyExpenditureData(
  expenses = [],
  currency = 'INR',
  timeZone = undefined
) {
  const byDay = new Map();

  for (const exp of expenses) {
    const dayKey = getLocalDayKey(exp.incurred_at || exp.created_at, timeZone);
    if (!dayKey) continue;

    if (!byDay.has(dayKey)) {
      byDay.set(dayKey, {
        dayKey,
        totalPaise: 0,
        regularPaise: 0,
        fixedPaise: 0,
        count: 0,
      });
    }

    const bucket = byDay.get(dayKey);
    const amount = Number(exp.amount_paise || 0);
    bucket.totalPaise += amount;
    if (exp.is_fixed_cost) {
      bucket.fixedPaise += amount;
    } else {
      bucket.regularPaise += amount;
    }
    bucket.count += 1;
  }

  return [...byDay.values()]
    .sort((a, b) => a.dayKey.localeCompare(b.dayKey))
    .map((item) => ({
      ...item,
      dateLabel: formatDayLabel(item.dayKey),
      totalAmount: Number((item.totalPaise / 100).toFixed(2)),
      regularAmount: Number((item.regularPaise / 100).toFixed(2)),
      fixedAmount: Number((item.fixedPaise / 100).toFixed(2)),
      formattedTotal: formatPaise(item.totalPaise, currency),
      formattedRegular: formatPaise(item.regularPaise, currency),
      formattedFixed: formatPaise(item.fixedPaise, currency),
    }));
}
