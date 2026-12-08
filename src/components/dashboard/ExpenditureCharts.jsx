'use client';

import { useMemo } from 'react';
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
import { useIsClient } from '@/hooks/useIsClient';
import {
  buildCategoryExpenditureData,
  buildDailyExpenditureData,
} from '@/lib/expenses/expenseCharts';

function CategoryTooltip({ active, payload }) {
  if (!active || !payload?.length) return null;
  const item = payload[0]?.payload;
  if (!item) return null;

  return (
    <div className="rounded-xl border border-[#E4DED0] bg-white px-3.5 py-2.5 text-xs shadow-lg">
      <p className="font-semibold text-[#252B28]">{item.label}</p>
      <p className="mt-0.5 font-semibold text-[#173D32] tabular-nums">{item.formatted}</p>
      <p className="text-[#5A635E]">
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
    <div className="rounded-xl border border-[#E4DED0] bg-white px-3.5 py-2.5 text-xs shadow-lg">
      <p className="font-semibold text-[#252B28]">
        {item.dateLabel} ({item.dayKey})
      </p>
      <p className="mt-1 font-semibold text-[#252B28] tabular-nums">
        Total: {item.formattedTotal}
      </p>
      {item.regularPaise > 0 && (
        <p className="text-[#173D32] tabular-nums">Trip Spend: {item.formattedRegular}</p>
      )}
      {item.fixedPaise > 0 && (
        <p className="text-[#B5653B] tabular-nums">Fixed / Advance: {item.formattedFixed}</p>
      )}
      <p className="mt-0.5 text-[#5A635E]">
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
    () => buildDailyExpenditureData(expenses, currency, isClient ? undefined : 'UTC'),
    [expenses, currency, isClient]
  );

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
      {/* Category-wise Expenditure Chart */}
      <section className="flex flex-col rounded-2xl border border-[#E4DED0] bg-white p-5 shadow-[0_2px_10px_rgba(23,61,50,0.03)] sm:p-6">
        <div className="mb-4 flex items-center justify-between gap-2">
          <div>
            <h2 className="font-editorial flex items-center gap-2 text-xl text-[#252B28]">
              <PieChartIcon className="h-4 w-4 text-[#173D32]" />
              Category-wise Expenditure
            </h2>
            <p className="mt-0.5 text-xs text-[#5A635E]">
              Share of total spending across expense categories
            </p>
          </div>
        </div>

        {categoryData.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center rounded-xl border border-dashed border-[#DFD8C8] bg-[#FCFBF7] p-8 text-center">
            <PieChartIcon className="h-7 w-7 text-[#8E9690]" />
            <p className="mt-2 text-sm font-semibold text-[#252B28]">No category data yet</p>
            <p className="mt-1 text-xs text-[#5A635E]">
              Log trip expenses to visualize your spending breakdown by category.
            </p>
            {onAddExpenseClick && (
              <button
                type="button"
                onClick={onAddExpenseClick}
                className="mt-3 rounded-xl bg-[#173D32] px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-[#112E26]"
              >
                Add Expense
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 items-center gap-5 sm:grid-cols-2">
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
                      innerRadius={50}
                      outerRadius={80}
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
                <div className="h-full w-full animate-pulse rounded-xl bg-[#EFECE3]" />
              )}
            </div>

            <ul className="space-y-3">
              {categoryData.map((row) => (
                <li key={row.category} className="flex items-center justify-between gap-2 text-xs">
                  <div className="flex min-w-0 items-center gap-2">
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-full"
                      style={{ backgroundColor: row.color }}
                    />
                    <span className="truncate font-medium text-[#252B28]">{row.label}</span>
                  </div>
                  <div className="shrink-0 text-right tabular-nums">
                    <span className="font-semibold text-[#252B28]">{row.formatted}</span>
                    <span className="ml-1.5 text-[#7A837E]">({row.percentage}%)</span>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      {/* Day-wise Expenditure Chart */}
      <section className="flex flex-col rounded-2xl border border-[#E4DED0] bg-white p-5 shadow-[0_2px_10px_rgba(23,61,50,0.03)] sm:p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-editorial flex items-center gap-2 text-xl text-[#252B28]">
              <BarChart3 className="h-4 w-4 text-[#173D32]" />
              Day-wise Expenditure
            </h2>
            <p className="mt-0.5 text-xs text-[#5A635E]">
              Daily spending split into trip expenses and advance/fixed costs
            </p>
          </div>
          {dailyData.length > 0 && (
            <div className="flex items-center gap-3 text-[11px] font-medium text-[#5A635E]">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-xs bg-[#173D32]" />
                Regular
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-xs bg-[#EBA77E]" />
                Fixed / Advance
              </span>
            </div>
          )}
        </div>

        {dailyData.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center rounded-xl border border-dashed border-[#DFD8C8] bg-[#FCFBF7] p-8 text-center">
            <BarChart3 className="h-7 w-7 text-[#8E9690]" />
            <p className="mt-2 text-sm font-semibold text-[#252B28]">No daily spending data yet</p>
            <p className="mt-1 text-xs text-[#5A635E]">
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
                  <CartesianGrid strokeDasharray="3 3" stroke="#E8E2D5" vertical={false} />
                  <XAxis
                    dataKey="dateLabel"
                    tick={{ fontSize: 11, fill: '#5A635E' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fontSize: 11, fill: '#5A635E' }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(v) => `${symbol}${v}`}
                  />
                  <Tooltip content={<DailyTooltip currency={currency} />} />
                  <Bar
                    dataKey="regularAmount"
                    stackId="day"
                    fill="#173D32"
                    radius={[0, 0, 0, 0]}
                    isAnimationActive={false}
                  />
                  <Bar
                    dataKey="fixedAmount"
                    stackId="day"
                    fill="#EBA77E"
                    radius={[4, 4, 0, 0]}
                    isAnimationActive={false}
                  />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full w-full animate-pulse rounded-xl bg-[#EFECE3]" />
            )}
          </div>
        )}
      </section>
    </div>
  );
}
