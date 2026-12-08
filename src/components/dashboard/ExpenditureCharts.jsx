'use client';

import { useMemo, useSyncExternalStore } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { BarChart3, PieChart as PieChartIcon } from 'lucide-react';
import { getCurrencySymbol } from '@/lib/route/travelModes';
import {
  buildCategoryExpenditureData,
  buildDailyExpenditureData,
} from '@/lib/expenses/expenseCharts';

const emptySubscribe = () => () => {};

function useIsClient() {
  return useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );
}

function CategoryTooltip({ active, payload }) {
  if (!active || !payload?.length) return null;
  const item = payload[0]?.payload;
  if (!item) return null;

  return (
    <div className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs shadow-md">
      <p className="font-bold text-slate-900">{item.label}</p>
      <p className="mt-0.5 font-semibold text-teal-700">{item.formatted}</p>
      <p className="text-slate-500">
        {item.percentage}% · {item.count} {item.count === 1 ? 'expense' : 'expenses'}
      </p>
    </div>
  );
}

function DailyTooltip({ active, payload, currency }) {
  if (!active || !payload?.length) return null;
  const item = payload[0]?.payload;
  if (!item) return null;

  return (
    <div className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs shadow-md">
      <p className="font-bold text-slate-900">
        {item.dateLabel} ({item.dayKey})
      </p>
      <p className="mt-1 font-semibold text-slate-900">
        Total: {item.formattedTotal}
      </p>
      {item.regularPaise > 0 && (
        <p className="text-teal-700">Trip Spend: {item.formattedRegular}</p>
      )}
      {item.fixedPaise > 0 && (
        <p className="text-indigo-700">Fixed / Advance: {item.formattedFixed}</p>
      )}
      <p className="mt-0.5 text-slate-500">
        {item.count} {item.count === 1 ? 'expense' : 'expenses'} ({currency})
      </p>
    </div>
  );
}

export default function ExpenditureCharts({
  expenses = [],
  currency = 'INR',
  onAddExpenseClick,
}) {
  const isClient = useIsClient();
  const symbol = getCurrencySymbol(currency);

  const categoryData = useMemo(
    () => buildCategoryExpenditureData(expenses, currency),
    [expenses, currency]
  );

  const dailyData = useMemo(
    () => buildDailyExpenditureData(expenses, currency),
    [expenses, currency]
  );

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      {/* Category-wise Expenditure Chart */}
      <section className="flex flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
        <div className="mb-4 flex items-center justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
              <PieChartIcon className="h-4 w-4 text-teal-600" />
              Category-wise Expenditure
            </h2>
            <p className="text-xs text-slate-500">
              Share of total spending across expense categories
            </p>
          </div>
        </div>

        {categoryData.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50/60 p-8 text-center">
            <PieChartIcon className="h-7 w-7 text-slate-400" />
            <p className="mt-2 text-sm font-semibold text-slate-700">No category data yet</p>
            <p className="mt-1 text-xs text-slate-500">
              Log trip expenses to visualize your spending breakdown by category.
            </p>
            {onAddExpenseClick && (
              <button
                type="button"
                onClick={onAddExpenseClick}
                className="mt-3 rounded-lg bg-teal-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-700"
              >
                Add Expense
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 items-center gap-4 sm:grid-cols-2">
            <div className="h-56 w-full min-w-0">
              {isClient ? (
                <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                  <PieChart>
                    <Pie
                      data={categoryData}
                      dataKey="amount"
                      nameKey="label"
                      cx="50%"
                      cy="50%"
                      innerRadius={48}
                      outerRadius={78}
                      paddingAngle={2}
                      isAnimationActive={false}
                    >
                      {categoryData.map((entry) => (
                        <Cell key={entry.category} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip content={<CategoryTooltip />} />
                  </PieChart>
                </ResponsiveContainer>
              ) : (
                <div className="h-full w-full animate-pulse rounded-xl bg-slate-100" />
              )}
            </div>

            <ul className="space-y-2.5">
              {categoryData.map((row) => (
                <li key={row.category} className="flex items-center justify-between gap-2 text-xs">
                  <div className="flex min-w-0 items-center gap-2">
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-full"
                      style={{ backgroundColor: row.color }}
                    />
                    <span className="truncate font-medium text-slate-700">{row.label}</span>
                  </div>
                  <div className="shrink-0 text-right">
                    <span className="font-bold text-slate-900">{row.formatted}</span>
                    <span className="ml-1.5 text-slate-400">({row.percentage}%)</span>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      {/* Day-wise Expenditure Chart */}
      <section className="flex flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
              <BarChart3 className="h-4 w-4 text-teal-600" />
              Day-wise Expenditure
            </h2>
            <p className="text-xs text-slate-500">
              Daily spending split into trip expenses and advance/fixed costs
            </p>
          </div>
          {dailyData.length > 0 && (
            <div className="flex items-center gap-3 text-[11px] font-medium text-slate-600">
              <span className="inline-flex items-center gap-1">
                <span className="h-2.5 w-2.5 rounded-xs bg-teal-600" />
                Regular
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2.5 w-2.5 rounded-xs bg-indigo-500" />
                Fixed/Advance
              </span>
            </div>
          )}
        </div>

        {dailyData.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50/60 p-8 text-center">
            <BarChart3 className="h-7 w-7 text-slate-400" />
            <p className="mt-2 text-sm font-semibold text-slate-700">No daily spending data yet</p>
            <p className="mt-1 text-xs text-slate-500">
              Expenses grouped by date will appear here automatically.
            </p>
          </div>
        ) : (
          <div className="h-56 w-full min-w-0">
            {isClient ? (
              <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                <BarChart
                  data={dailyData}
                  margin={{ top: 8, right: 8, left: -8, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis
                    dataKey="dateLabel"
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(v) => `${symbol}${v}`}
                  />
                  <Tooltip content={<DailyTooltip currency={currency} />} />
                  <Bar
                    dataKey="regularAmount"
                    stackId="day"
                    fill="#0d9488"
                    radius={[0, 0, 0, 0]}
                    isAnimationActive={false}
                  />
                  <Bar
                    dataKey="fixedAmount"
                    stackId="day"
                    fill="#6366f1"
                    radius={[4, 4, 0, 0]}
                    isAnimationActive={false}
                  />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full w-full animate-pulse rounded-xl bg-slate-100" />
            )}
          </div>
        )}
      </section>
    </div>
  );
}
