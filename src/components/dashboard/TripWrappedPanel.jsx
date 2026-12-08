'use client';

import { useMemo, useState } from 'react';
import {
  ArrowRight,
  Award,
  Calendar,
  Check,
  CheckCircle2,
  Copy,
  Download,
  FileText,
  Flame,
  MapPin,
  Receipt,
  Route,
  Sparkles,
  Tag,
  Users,
  Wallet,
} from 'lucide-react';
import {
  buildTripWrapped,
  formatTripWrappedText,
} from '@/lib/expenses/tripWrapped';
import { formatDistanceMeters } from '@/lib/maps/routeGeometry';
import { useIsClient } from '@/hooks/useIsClient';
import { useToast } from '@/components/ui/ToastProvider';
import { TravelModeIcon } from '@/components/route/TravelModeSelector';

function escapeXml(str) {
  return String(str ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function truncateText(str, maxLen) {
  const s = String(str ?? '').trim();
  if (s.length <= maxLen) return s;
  return `${s.slice(0, Math.max(0, maxLen - 1)).trim()}…`;
}

function buildWrappedSvgMarkup(wrapped) {
  const {
    tripMeta,
    totals,
    budget,
    mostExpensiveDestination,
    highestSpendingCategory,
    biggestExpense,
    dayWiseHighlights,
    contributions,
    itineraryHighlights,
    settlementSummary,
  } = wrapped;

  const routeLine =
    tripMeta.origin || tripMeta.destination
      ? [tripMeta.origin, tripMeta.destination].filter(Boolean).join(' → ')
      : itineraryHighlights.stopTitles.join(' → ');

  const dateLine =
    tripMeta.completion.startDate || tripMeta.completion.endDate
      ? `${tripMeta.completion.startDate || 'TBD'} to ${tripMeta.completion.endDate || 'TBD'}${
          tripMeta.completion.durationDays ? ` · ${tripMeta.completion.durationDays} days` : ''
        }`
      : 'Trip Recap';

  const topContributors = contributions.slice(0, 5);
  const contributorRows = topContributors
    .map((c, idx) => {
      const y = 760 + idx * 66;
      const barW = Math.max(8, Math.round((c.paidPercent / 100) * 620));
      return `
        <text x="90" y="${y}" font-family="sans-serif" font-size="22" font-weight="600" fill="#252B28">${escapeXml(
          truncateText(c.displayName, 24)
        )}${c.isActive ? '' : ' (Left early)'}</text>
        <text x="1110" y="${y}" text-anchor="end" font-family="monospace" font-size="21" font-weight="700" fill="#173D32">${escapeXml(
          c.formattedPaid
        )} (${c.paidPercent}%)</text>
        <rect x="90" y="${y + 14}" width="1020" height="12" rx="6" fill="#EFECE3" />
        <rect x="90" y="${y + 14}" width="${Math.min(1020, Math.round((barW / 620) * 1020))}" height="12" rx="6" fill="#173D32" />
      `;
    })
    .join('');

  const topDays = dayWiseHighlights.days.slice(0, 5);
  const maxDayPaise = Math.max(...topDays.map((d) => d.totalPaise), 1);
  const dayRows = topDays
    .map((d, idx) => {
      const y = 1175 + idx * 44;
      const w = Math.max(10, Math.round((d.totalPaise / maxDayPaise) * 580));
      const isPeak = dayWiseHighlights.peakSpendingDay?.dateKey === d.dateKey;
      return `
        <text x="90" y="${y}" font-family="sans-serif" font-size="19" font-weight="600" fill="#252B28">${escapeXml(
          d.label
        )}</text>
        <rect x="230" y="${y - 14}" width="580" height="14" rx="7" fill="#EFECE3" />
        <rect x="230" y="${y - 14}" width="${w}" height="14" rx="7" fill="${
          isPeak ? '#EBA77E' : '#173D32'
        }" />
        <text x="1110" y="${y}" text-anchor="end" font-family="monospace" font-size="19" font-weight="700" fill="${
          isPeak ? '#8F431F' : '#252B28'
        }">${escapeXml(d.formattedTotal)}${isPeak ? ' · Peak' : ''}</text>
      `;
    })
    .join('');

  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="1500" viewBox="0 0 1200 1500">
    <rect width="1200" height="1500" fill="#F7F4EC" />
    <rect x="48" y="48" width="1104" height="330" rx="28" fill="#173D32" />
    <text x="96" y="114" font-family="sans-serif" font-size="18" font-weight="700" letter-spacing="4" fill="#EBA77E">TRIPSPLIT · TRIP WRAPPED</text>
    <text x="96" y="182" font-family="Georgia, serif" font-size="52" fill="#FFFFFF">${escapeXml(
      truncateText(tripMeta.title, 34)
    )}</text>
    <text x="96" y="226" font-family="sans-serif" font-size="22" fill="#D5E4D4">${escapeXml(
      truncateText(routeLine || 'Group Journey', 68)
    )}</text>
    <text x="96" y="262" font-family="sans-serif" font-size="19" fill="#B9D1B8">${escapeXml(
      dateLine
    )}</text>

    <line x1="96" y1="294" x2="1104" y2="294" stroke="#2D5A4B" stroke-width="1.5" />
    <text x="96" y="340" font-family="sans-serif" font-size="16" font-weight="600" letter-spacing="2" fill="#B9D1B8">TOTAL GROUP SPEND</text>
    <text x="360" y="344" font-family="Georgia, serif" font-size="36" fill="#FFFFFF">${escapeXml(
      totals.formattedTotalSpent
    )}</text>
    <text x="1104" y="340" text-anchor="end" font-family="sans-serif" font-size="18" fill="#D5E4D4">${
      totals.expenseCount
    } expenses · ${totals.totalMemberCount} travelers · ${
      itineraryHighlights.majorStopsCount
    } stops</text>

    <!-- Highlight Tiles -->
    <rect x="48" y="408" width="534" height="122" rx="22" fill="#FFFFFF" stroke="#E4DED0" stroke-width="2" />
    <text x="82" y="446" font-family="sans-serif" font-size="14" font-weight="700" letter-spacing="2" fill="#5A635E">MOST EXPENSIVE DESTINATION</text>
    <text x="82" y="486" font-family="Georgia, serif" font-size="30" fill="#252B28">${escapeXml(
      truncateText(mostExpensiveDestination?.title || 'Not linked yet', 24)
    )}</text>
    <text x="82" y="514" font-family="sans-serif" font-size="17" fill="#173D32">${escapeXml(
      mostExpensiveDestination
        ? `${mostExpensiveDestination.formattedTotal} (${mostExpensiveDestination.percentageOfTrip}% of trip)`
        : 'Link expenses to stops'
    )}</text>

    <rect x="618" y="408" width="534" height="122" rx="22" fill="#FFFFFF" stroke="#E4DED0" stroke-width="2" />
    <text x="652" y="446" font-family="sans-serif" font-size="14" font-weight="700" letter-spacing="2" fill="#5A635E">HIGHEST SPENDING CATEGORY</text>
    <text x="652" y="486" font-family="Georgia, serif" font-size="30" fill="#252B28">${escapeXml(
      highestSpendingCategory?.label || 'None logged'
    )}</text>
    <text x="652" y="514" font-family="sans-serif" font-size="17" fill="#8F431F">${escapeXml(
      highestSpendingCategory
        ? `${highestSpendingCategory.formattedTotal} (${highestSpendingCategory.percentageOfSpent}% of spend)`
        : 'No categories yet'
    )}</text>

    <rect x="48" y="554" width="534" height="106" rx="22" fill="#FFFFFF" stroke="#E4DED0" stroke-width="2" />
    <text x="82" y="590" font-family="sans-serif" font-size="14" font-weight="700" letter-spacing="2" fill="#5A635E">LARGEST SINGLE EXPENSE</text>
    <text x="82" y="624" font-family="sans-serif" font-size="22" font-weight="700" fill="#252B28">${escapeXml(
      biggestExpense ? truncateText(biggestExpense.title, 30) : 'None yet'
    )}</text>
    <text x="82" y="648" font-family="sans-serif" font-size="16" fill="#5A635E">${escapeXml(
      biggestExpense
        ? `${biggestExpense.formattedAmount} · paid by ${biggestExpense.paidByName}`
        : ''
    )}</text>

    <rect x="618" y="554" width="534" height="106" rx="22" fill="#FFFFFF" stroke="#E4DED0" stroke-width="2" />
    <text x="652" y="590" font-family="sans-serif" font-size="14" font-weight="700" letter-spacing="2" fill="#5A635E">BUDGET &amp; SETTLEMENT</text>
    <text x="652" y="624" font-family="sans-serif" font-size="22" font-weight="700" fill="${
      budget?.hasBudget && budget.isOverBudget ? '#B43F2B' : '#173D32'
    }">${escapeXml(
      budget?.hasBudget
        ? `${budget.percentage}% of ${budget.formattedBudget} used`
        : `${totals.formattedPerMemberAverage} avg / traveler`
    )}</text>
    <text x="652" y="648" font-family="sans-serif" font-size="16" fill="#5A635E">${escapeXml(
      settlementSummary.isSettled
        ? 'All settled up (0 transfers)'
        : `Simplified to ${settlementSummary.transferCount} settlement ${
            settlementSummary.transferCount === 1 ? 'transfer' : 'transfers'
          }`
    )}</text>

    <!-- Contributions Card -->
    <rect x="48" y="688" width="1104" height="404" rx="24" fill="#FFFFFF" stroke="#E4DED0" stroke-width="2" />
    <text x="90" y="726" font-family="sans-serif" font-size="15" font-weight="700" letter-spacing="2" fill="#5A635E">INDIVIDUAL CONTRIBUTIONS (AMOUNT PAID)</text>
    ${contributorRows}

    <!-- Day-Wise Spending Card -->
    <rect x="48" y="1116" width="1104" height="292" rx="24" fill="#FFFFFF" stroke="#E4DED0" stroke-width="2" />
    <text x="90" y="1148" font-family="sans-serif" font-size="15" font-weight="700" letter-spacing="2" fill="#5A635E">DAY-WISE SPENDING HIGHLIGHTS</text>
    ${
      dayRows ||
      `<text x="90" y="1200" font-family="sans-serif" font-size="18" fill="#5A635E">No dated expenses recorded yet.</text>`
    }

    <text x="600" y="1458" text-anchor="middle" font-family="sans-serif" font-size="16" fill="#7A837E">Calculated deterministically in exact integer paise by TripSplit</text>
  </svg>`;
}

export default function TripWrappedPanel({
  trip,
  stops = [],
  subLocations = [],
  legs = [],
  members = [],
  expenses = [],
  shares = [],
  onNavigateTab = null,
}) {
  const isClient = useIsClient();
  const toast = useToast();
  const [copied, setCopied] = useState(false);
  const [downloadingPng, setDownloadingPng] = useState(false);

  const wrapped = useMemo(
    () =>
      buildTripWrapped({
        trip,
        stops,
        subLocations,
        legs,
        members,
        expenses,
        shares,
        nowDate: isClient ? new Date() : null,
      }),
    [trip, stops, subLocations, legs, members, expenses, shares, isClient]
  );

  const {
    tripMeta,
    totals,
    budget,
    contributions,
    mostExpensiveDestination,
    destinationBreakdown,
    highestSpendingCategory,
    categoryBreakdown,
    biggestExpense,
    dayWiseHighlights,
    itineraryHighlights,
    settlementSummary,
    membershipNotes,
  } = wrapped;

  const isCompleted = tripMeta.completion.isCompleted;
  const maxDayPaise = Math.max(...dayWiseHighlights.days.map((d) => d.totalPaise), 1);

  async function handleCopySummary() {
    const text = formatTripWrappedText(wrapped);
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      toast.success('Trip Wrapped summary copied to clipboard.');
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error('Could not access clipboard. Use Download .TXT instead.');
    }
  }

  function handleDownloadText() {
    const text = formatTripWrappedText(wrapped);
    const slug = (tripMeta.title || 'trip')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${slug || 'trip'}-wrapped.txt`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    toast.success('Downloaded Trip Wrapped text recap.');
  }

  async function handleDownloadPng() {
    setDownloadingPng(true);
    try {
      const svgMarkup = buildWrappedSvgMarkup(wrapped);
      const svgBlob = new Blob([svgMarkup], { type: 'image/svg+xml;charset=utf-8' });
      const svgUrl = URL.createObjectURL(svgBlob);
      const slug = (tripMeta.title || 'trip')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '');

      await new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => {
          try {
            const canvas = document.createElement('canvas');
            canvas.width = 1200;
            canvas.height = 1500;
            const ctx = canvas.getContext('2d');
            if (!ctx) throw new Error('Canvas unavailable');
            ctx.drawImage(img, 0, 0, 1200, 1500);
            URL.revokeObjectURL(svgUrl);
            canvas.toBlob((pngBlob) => {
              if (!pngBlob) {
                reject(new Error('Could not encode PNG'));
                return;
              }
              const pngUrl = URL.createObjectURL(pngBlob);
              const link = document.createElement('a');
              link.href = pngUrl;
              link.download = `${slug || 'trip'}-wrapped.png`;
              document.body.appendChild(link);
              link.click();
              link.remove();
              URL.revokeObjectURL(pngUrl);
              resolve();
            }, 'image/png');
          } catch (err) {
            URL.revokeObjectURL(svgUrl);
            reject(err);
          }
        };
        img.onerror = () => {
          URL.revokeObjectURL(svgUrl);
          reject(new Error('Image rendering failed'));
        };
        img.src = svgUrl;
      });
      toast.success('Downloaded Trip Wrapped PNG card.');
    } catch {
      // Fallback: download crisp SVG card directly
      const svgMarkup = buildWrappedSvgMarkup(wrapped);
      const blob = new Blob([svgMarkup], { type: 'image/svg+xml;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'trip-wrapped.svg';
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      toast.success('Downloaded Trip Wrapped SVG card.');
    } finally {
      setDownloadingPng(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Editorial Hero Recap Banner */}
      <section className="overflow-hidden rounded-2xl border border-[#173D32] bg-[#173D32] p-6 text-white shadow-[0_6px_24px_rgba(23,61,50,0.12)] sm:p-8">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-2xl">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-md bg-white/10 px-2.5 py-1 text-[11px] font-semibold uppercase tracking-widest text-[#EBA77E]">
                <Sparkles className="h-3.5 w-3.5" />
                Trip Wrapped
              </span>
              <span
                className={`rounded-md px-2.5 py-1 text-[11px] font-semibold ${
                  isCompleted
                    ? 'bg-[#D5E4D4] text-[#173D32]'
                    : 'bg-white/15 text-[#F7F4EC]'
                }`}
              >
                {isCompleted ? 'Trip Completed' : 'Live Recap Preview'}
              </span>
            </div>

            <h2 className="mt-3 font-editorial text-3xl leading-tight text-white sm:text-4xl">
              {tripMeta.title}
            </h2>

            <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-sm text-[#D5E4D4]">
              {(tripMeta.origin || tripMeta.destination) && (
                <span className="inline-flex items-center gap-1.5">
                  <MapPin className="h-4 w-4 text-[#EBA77E]" />
                  {[tripMeta.origin, tripMeta.destination].filter(Boolean).join(' → ')}
                </span>
              )}
              {(tripMeta.completion.startDate || tripMeta.completion.endDate) && (
                <span className="inline-flex items-center gap-1.5">
                  <Calendar className="h-4 w-4 text-[#EBA77E]" />
                  {tripMeta.completion.startDate || 'TBD'} – {tripMeta.completion.endDate || 'TBD'}
                  {tripMeta.completion.durationDays
                    ? ` (${tripMeta.completion.durationDays} ${
                        tripMeta.completion.durationDays === 1 ? 'day' : 'days'
                      })`
                    : ''}
                </span>
              )}
            </div>

            {!isCompleted && (
              <p className="mt-2 text-xs text-[#B9D1B8]">
                Generated live from your recorded itinerary and expenses. Once the trip end date
                passes, this becomes your final completed recap.
              </p>
            )}
          </div>

          {/* Share / Export Actions */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleCopySummary}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/25 bg-white/10 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-white/20"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-[#EBA77E]" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? 'Copied' : 'Copy Summary'}
            </button>
            <button
              type="button"
              onClick={handleDownloadText}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/25 bg-white/10 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-white/20"
            >
              <FileText className="h-3.5 w-3.5" />
              Export .TXT
            </button>
            <button
              type="button"
              onClick={handleDownloadPng}
              disabled={downloadingPng}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#EBA77E] px-4 py-2 text-xs font-bold text-[#173D32] transition hover:bg-[#E49668] disabled:opacity-60"
            >
              <Download className="h-3.5 w-3.5" />
              {downloadingPng ? 'Rendering…' : 'Download Card (PNG)'}
            </button>
          </div>
        </div>

        {/* Hero KPI Row */}
        <div className="mt-6 grid grid-cols-2 gap-3 border-t border-white/15 pt-5 lg:grid-cols-4">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#B9D1B8]">
              Total Expenditure
            </p>
            <p className="mt-1 font-editorial text-2xl text-white tabular-nums sm:text-3xl">
              {totals.formattedTotalSpent}
            </p>
            <p className="mt-0.5 text-[11px] text-[#D5E4D4] tabular-nums">
              {totals.expenseCount} logged {totals.expenseCount === 1 ? 'expense' : 'expenses'}
            </p>
          </div>

          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#B9D1B8]">
              Avg per Traveler
            </p>
            <p className="mt-1 font-editorial text-2xl text-white tabular-nums sm:text-3xl">
              {totals.formattedPerMemberAverage}
            </p>
            <p className="mt-0.5 text-[11px] text-[#D5E4D4]">
              {totals.totalMemberCount} total · {totals.activeMemberCount} active
            </p>
          </div>

          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#B9D1B8]">
              Fixed vs Regular
            </p>
            <p className="mt-1 font-editorial text-2xl text-white tabular-nums sm:text-3xl">
              {totals.formattedFixedCost}
            </p>
            <p className="mt-0.5 text-[11px] text-[#D5E4D4] tabular-nums">
              Regular: {totals.formattedRegularCost}
            </p>
          </div>

          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#B9D1B8]">
              {budget.hasBudget ? 'Budget Adherence' : 'Route Footprint'}
            </p>
            <p className="mt-1 font-editorial text-2xl text-[#EBA77E] tabular-nums sm:text-3xl">
              {budget.hasBudget
                ? `${budget.percentage}%`
                : `${itineraryHighlights.majorStopsCount} stops`}
            </p>
            <p className="mt-0.5 text-[11px] text-[#D5E4D4] tabular-nums">
              {budget.hasBudget
                ? budget.isOverBudget
                  ? `${budget.formattedOverspent} over ${budget.formattedBudget}`
                  : `${budget.formattedRemaining} under ${budget.formattedBudget}`
                : `${itineraryHighlights.nestedPlacesCount} nested places`}
            </p>
          </div>
        </div>
      </section>

      {totals.expenseCount === 0 ? (
        <section className="rounded-2xl border border-dashed border-[#DFD8C8] bg-white p-10 text-center">
          <Receipt className="mx-auto h-9 w-9 text-[#8E9690]" />
          <h3 className="mt-3 font-editorial text-xl text-[#252B28]">
            No expenses recorded yet
          </h3>
          <p className="mx-auto mt-1 max-w-md text-sm text-[#5A635E]">
            Trip Wrapped only displays verified metrics from actual logged expenses and itinerary
            data. Add expenses to generate spending highlights and contribution stats.
          </p>
          {onNavigateTab && (
            <button
              type="button"
              onClick={() => onNavigateTab('expenses')}
              className="mt-4 rounded-xl bg-[#173D32] px-4 py-2 text-xs font-semibold text-white hover:bg-[#112E26]"
            >
              Open Expenses
            </button>
          )}
        </section>
      ) : (
        <>
          {/* Top 4 Factual Highlights */}
          <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <div className="rounded-2xl border border-[#E4DED0] bg-white p-5 shadow-[0_2px_10px_rgba(23,61,50,0.03)]">
              <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-[#5A635E]">
                <span>Most Expensive Stop</span>
                <MapPin className="h-4 w-4 text-[#173D32]" />
              </div>
              <p className="mt-2 truncate font-editorial text-2xl text-[#252B28]">
                {mostExpensiveDestination ? mostExpensiveDestination.title : 'Unlinked'}
              </p>
              <p className="mt-1 text-xs text-[#173D32] tabular-nums">
                {mostExpensiveDestination
                  ? `${mostExpensiveDestination.formattedTotal} · ${mostExpensiveDestination.percentageOfTrip}% of trip`
                  : 'Link expenses to a major stop to rank destinations'}
              </p>
            </div>

            <div className="rounded-2xl border border-[#E4DED0] bg-white p-5 shadow-[0_2px_10px_rgba(23,61,50,0.03)]">
              <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-[#5A635E]">
                <span>Top Category</span>
                <Tag className="h-4 w-4 text-[#C76C41]" />
              </div>
              <p className="mt-2 truncate font-editorial text-2xl text-[#252B28]">
                {highestSpendingCategory ? highestSpendingCategory.label : '—'}
              </p>
              <p className="mt-1 text-xs text-[#8F431F] tabular-nums">
                {highestSpendingCategory
                  ? `${highestSpendingCategory.formattedTotal} · ${highestSpendingCategory.percentageOfSpent}% (${highestSpendingCategory.expenseCount} items)`
                  : 'No category data'}
              </p>
            </div>

            <div className="rounded-2xl border border-[#E4DED0] bg-white p-5 shadow-[0_2px_10px_rgba(23,61,50,0.03)]">
              <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-[#5A635E]">
                <span>Peak Spending Day</span>
                <Flame className="h-4 w-4 text-[#C76C41]" />
              </div>
              <p className="mt-2 truncate font-editorial text-2xl text-[#252B28]">
                {dayWiseHighlights.peakSpendingDay
                  ? dayWiseHighlights.peakSpendingDay.label
                  : '—'}
              </p>
              <p className="mt-1 text-xs text-[#5A635E] tabular-nums">
                {dayWiseHighlights.peakSpendingDay
                  ? `${dayWiseHighlights.peakSpendingDay.formattedTotal} across ${dayWiseHighlights.peakSpendingDay.expenseCount} expenses`
                  : 'No dated expenses'}
              </p>
            </div>

            <div className="rounded-2xl border border-[#E4DED0] bg-white p-5 shadow-[0_2px_10px_rgba(23,61,50,0.03)]">
              <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-[#5A635E]">
                <span>Largest Single Bill</span>
                <Award className="h-4 w-4 text-[#173D32]" />
              </div>
              <p className="mt-2 font-editorial text-2xl text-[#252B28] tabular-nums">
                {biggestExpense ? biggestExpense.formattedAmount : '—'}
              </p>
              <p className="mt-1 truncate text-xs text-[#5A635E]">
                {biggestExpense
                  ? `${biggestExpense.title} · paid by ${biggestExpense.paidByName}`
                  : ''}
              </p>
            </div>
          </section>

          {/* Individual Contributions & Day-Wise Spending */}
          <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
            {/* Individual Contributions */}
            <section className="rounded-2xl border border-[#E4DED0] bg-white p-5 shadow-[0_2px_10px_rgba(23,61,50,0.03)] sm:p-6">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-[#EFECE3] pb-3.5">
                <div>
                  <h3 className="font-editorial flex items-center gap-2 text-xl text-[#252B28]">
                    <Users className="h-4 w-4 text-[#173D32]" />
                    Individual Contributions
                  </h3>
                  <p className="text-xs text-[#5A635E]">
                    Exact amount paid upfront vs fair consumed share per traveler
                  </p>
                </div>
                {onNavigateTab && (
                  <button
                    type="button"
                    onClick={() => onNavigateTab('balances')}
                    className="text-xs font-semibold text-[#173D32] hover:underline"
                  >
                    Fairness Ledger →
                  </button>
                )}
              </div>

              <div className="space-y-3.5">
                {contributions.map((member, idx) => {
                  const isPos = member.netPaise > 0;
                  const isNeg = member.netPaise < 0;
                  return (
                    <div
                      key={member.user_id}
                      className="rounded-xl border border-[#E4DED0] bg-[#FCFBF7] p-3.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2.5">
                          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#D5E4D4] text-[11px] font-bold text-[#173D32]">
                            {idx + 1}
                          </span>
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="truncate text-sm font-semibold text-[#252B28]">
                                {member.displayName}
                              </span>
                              {idx === 0 && member.paidPaise > 0 && (
                                <span className="rounded-md bg-[#D5E4D4] px-2 py-0.5 text-[10px] font-semibold text-[#173D32]">
                                  Top Payer
                                </span>
                              )}
                              {!member.isActive && (
                                <span className="rounded-md bg-[#FDF1EA] px-2 py-0.5 text-[10px] font-semibold text-[#8F431F]">
                                  Left early
                                </span>
                              )}
                            </div>
                            <p className="text-[11px] text-[#5A635E] tabular-nums">
                              Paid {member.paidExpenseCount}{' '}
                              {member.paidExpenseCount === 1 ? 'bill' : 'bills'} · Shared in{' '}
                              {member.sharedExpenseCount} · Consumed {member.formattedConsumed}
                            </p>
                          </div>
                        </div>

                        <div className="text-right tabular-nums">
                          <p className="text-sm font-bold text-[#252B28]">
                            {member.formattedPaid}
                          </p>
                          <p
                            className={`text-[11px] font-semibold ${
                              isPos
                                ? 'text-[#173D32]'
                                : isNeg
                                ? 'text-[#8F431F]'
                                : 'text-[#5A635E]'
                            }`}
                          >
                            Net {member.formattedNet}
                          </p>
                        </div>
                      </div>

                      <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-[#EFECE3]">
                        <div
                          className="h-full rounded-full bg-[#173D32]"
                          style={{
                            width: `${
                              member.paidPaise > 0 ? Math.max(member.paidPercent, 3) : 0
                            }%`,
                          }}
                        />
                      </div>
                      <p className="mt-1 text-[10px] text-[#7A837E] tabular-nums">
                        {member.paidPercent}% of total group payments · {member.consumedPercent}%
                        of total group consumption
                      </p>
                    </div>
                  );
                })}
              </div>

              {(membershipNotes.lateJoinersCount > 0 || membershipNotes.earlyExitsCount > 0) && (
                <div className="mt-4 rounded-xl border border-[#E4DED0] bg-[#F7F4EC] px-3.5 py-2.5 text-xs text-[#5A635E]">
                  <span className="font-semibold text-[#252B28]">Participation windows: </span>
                  {membershipNotes.lateJoinersCount > 0 && (
                    <span>
                      Joined after first expense: {membershipNotes.lateJoinerNames.join(', ')}.{' '}
                    </span>
                  )}
                  {membershipNotes.earlyExitsCount > 0 && (
                    <span>Exited early: {membershipNotes.earlyExitNames.join(', ')}.</span>
                  )}
                </div>
              )}
            </section>

            {/* Day-Wise Spending Highlights */}
            <section className="rounded-2xl border border-[#E4DED0] bg-white p-5 shadow-[0_2px_10px_rgba(23,61,50,0.03)] sm:p-6">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-[#EFECE3] pb-3.5">
                <div>
                  <h3 className="font-editorial flex items-center gap-2 text-xl text-[#252B28]">
                    <Calendar className="h-4 w-4 text-[#173D32]" />
                    Day-Wise Spending Highlights
                  </h3>
                  <p className="text-xs text-[#5A635E]">
                    {dayWiseHighlights.activeSpendingDays} active spending{' '}
                    {dayWiseHighlights.activeSpendingDays === 1 ? 'day' : 'days'} · Avg{' '}
                    {dayWiseHighlights.formattedAveragePerActiveDay}/day
                  </p>
                </div>
              </div>

              <div className="space-y-3">
                {dayWiseHighlights.days.map((day) => {
                  const isPeak = dayWiseHighlights.peakSpendingDay?.dateKey === day.dateKey;
                  const widthPct = Math.max(4, Math.round((day.totalPaise / maxDayPaise) * 100));
                  return (
                    <div
                      key={day.dateKey}
                      className={`rounded-xl border px-3.5 py-3 ${
                        isPeak
                          ? 'border-[#EBA77E]/80 bg-[#FDF1EA]/70'
                          : 'border-[#E4DED0] bg-[#FCFBF7]'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-[#252B28]">{day.fullDateLabel}</span>
                          {isPeak && (
                            <span className="rounded-md bg-[#F9E1D3] px-2 py-0.5 text-[10px] font-semibold text-[#8F431F]">
                              Peak Day
                            </span>
                          )}
                          <span className="text-[11px] text-[#5A635E]">
                            {day.expenseCount} {day.expenseCount === 1 ? 'item' : 'items'} · Top:{' '}
                            {day.topCategoryLabel}
                          </span>
                        </div>
                        <span className="font-bold text-[#252B28] tabular-nums">
                          {day.formattedTotal}
                        </span>
                      </div>
                      <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-[#EFECE3]">
                        <div
                          className={`h-full rounded-full ${
                            isPeak ? 'bg-[#C76C41]' : 'bg-[#173D32]'
                          }`}
                          style={{ width: `${widthPct}%` }}
                        />
                      </div>
                      {day.topExpenseTitle && (
                        <p className="mt-1 text-[11px] text-[#5A635E]">
                          Biggest item: {day.topExpenseTitle} ({day.sharePercent}% of total trip)
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          </div>

          {/* Destination & Category Summary + Route & Settlement Recap */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            {/* Destination & Category Breakdown */}
            <section className="rounded-2xl border border-[#E4DED0] bg-white p-5 shadow-[0_2px_10px_rgba(23,61,50,0.03)] sm:p-6">
              <h3 className="font-editorial flex items-center gap-2 border-b border-[#EFECE3] pb-3 text-lg text-[#252B28]">
                <Wallet className="h-4 w-4 text-[#173D32]" />
                Where It Went
              </h3>

              <div className="mt-3.5 space-y-2.5">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#5A635E]">
                  By Destination / Leg
                </p>
                {destinationBreakdown.map((g) => (
                  <div
                    key={g.key}
                    className="flex items-center justify-between gap-2 text-xs tabular-nums"
                  >
                    <span className="truncate text-[#252B28]">
                      {g.title}
                      {mostExpensiveDestination?.key === g.key && (
                        <span className="ml-1.5 rounded bg-[#FDF1EA] px-1.5 py-0.5 text-[10px] font-semibold text-[#8F431F]">
                          Highest
                        </span>
                      )}
                    </span>
                    <span className="shrink-0 font-semibold text-[#173D32]">
                      {g.formattedTotal} ({g.percentageOfTrip}%)
                    </span>
                  </div>
                ))}
              </div>

              <div className="mt-5 space-y-2 border-t border-[#EFECE3] pt-3.5">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#5A635E]">
                  By Category
                </p>
                {categoryBreakdown.map((cat) => (
                  <div
                    key={cat.category}
                    className="flex items-center justify-between gap-2 text-xs tabular-nums"
                  >
                    <span className="text-[#252B28]">{cat.label}</span>
                    <span className="font-semibold text-[#5A635E]">
                      {cat.formattedTotal} ({cat.percentageOfSpent}%)
                    </span>
                  </div>
                ))}
              </div>
            </section>

            {/* Route & Itinerary Stats */}
            <section className="rounded-2xl border border-[#E4DED0] bg-white p-5 shadow-[0_2px_10px_rgba(23,61,50,0.03)] sm:p-6">
              <h3 className="font-editorial flex items-center gap-2 border-b border-[#EFECE3] pb-3 text-lg text-[#252B28]">
                <Route className="h-4 w-4 text-[#173D32]" />
                Journey Statistics
              </h3>

              <div className="mt-3.5 grid grid-cols-2 gap-2.5">
                <div className="rounded-xl border border-[#E4DED0] bg-[#FCFBF7] p-3">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-[#5A635E]">
                    Major Stops
                  </p>
                  <p className="mt-1 font-editorial text-2xl text-[#252B28] tabular-nums">
                    {itineraryHighlights.majorStopsCount}
                  </p>
                </div>
                <div className="rounded-xl border border-[#E4DED0] bg-[#FCFBF7] p-3">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-[#5A635E]">
                    Nested Places
                  </p>
                  <p className="mt-1 font-editorial text-2xl text-[#252B28] tabular-nums">
                    {itineraryHighlights.nestedPlacesCount}
                  </p>
                  {itineraryHighlights.nestedPlacesCount > 0 && (
                    <p className="text-[10px] text-[#173D32]">
                      {itineraryHighlights.visitedPlacesCount} visited
                    </p>
                  )}
                </div>
              </div>

              {itineraryHighlights.trackedDistanceMeters !== null && (
                <p className="mt-3 text-xs text-[#5A635E] tabular-nums">
                  Recorded leg distance:{' '}
                  <strong className="text-[#252B28]">
                    {formatDistanceMeters(itineraryHighlights.trackedDistanceMeters)}
                  </strong>
                </p>
              )}

              {itineraryHighlights.stopTitles.length > 0 && (
                <div className="mt-3.5">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[#5A635E]">
                    Route Sequence
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-[#252B28]">
                    {itineraryHighlights.stopTitles.join(' → ')}
                  </p>
                </div>
              )}

              {itineraryHighlights.travelModesUsed.length > 0 && (
                <div className="mt-3.5">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[#5A635E]">
                    Travel Modes Used
                  </p>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {itineraryHighlights.travelModesUsed.map((m) => (
                      <span
                        key={m.mode}
                        className="inline-flex items-center gap-1 rounded-md bg-[#EEF6EE] px-2 py-1 text-[11px] font-medium text-[#173D32]"
                      >
                        <TravelModeIcon mode={m.mode} className="h-3 w-3" />
                        {m.shortLabel} × {m.count}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </section>

            {/* Settlement Recap */}
            <section className="rounded-2xl border border-[#E4DED0] bg-white p-5 shadow-[0_2px_10px_rgba(23,61,50,0.03)] sm:p-6">
              <div className="flex items-center justify-between gap-2 border-b border-[#EFECE3] pb-3">
                <h3 className="font-editorial text-lg text-[#252B28]">Settlement Recap</h3>
                {settlementSummary.isBalanced && (
                  <span className="rounded-md bg-[#EEF6EE] px-2 py-0.5 text-[10px] font-semibold text-[#173D32]">
                    Zero-sum verified
                  </span>
                )}
              </div>

              {settlementSummary.error ? (
                <p className="mt-3 text-xs text-[#8F2D1D]">{settlementSummary.error}</p>
              ) : settlementSummary.isSettled ? (
                <div className="mt-3.5 flex items-center gap-2 rounded-xl bg-[#EEF6EE] p-3.5 text-xs font-medium text-[#173D32]">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  All group balances are completely settled — 0 transfers needed.
                </div>
              ) : (
                <div className="mt-3.5 space-y-2.5">
                  <p className="text-xs text-[#5A635E]">
                    Simplified into{' '}
                    <strong className="text-[#252B28]">
                      {settlementSummary.transferCount}{' '}
                      {settlementSummary.transferCount === 1 ? 'transfer' : 'transfers'}
                    </strong>{' '}
                    totalling{' '}
                    <strong className="text-[#252B28] tabular-nums">
                      {settlementSummary.formattedTotalTransferVolume}
                    </strong>
                    .
                  </p>
                  <ul className="space-y-2">
                    {settlementSummary.transfers.map((t, idx) => (
                      <li
                        key={`${t.fromUserId}-${t.toUserId}-${idx}`}
                        className="flex items-center justify-between gap-2 rounded-xl border border-[#E4DED0] bg-[#FCFBF7] px-3 py-2 text-xs"
                      >
                        <span className="flex min-w-0 items-center gap-1.5 font-medium text-[#252B28]">
                          <span className="truncate font-semibold">{t.fromName}</span>
                          <ArrowRight className="h-3 w-3 shrink-0 text-[#173D32]" />
                          <span className="truncate font-semibold">{t.toName}</span>
                        </span>
                        <span className="shrink-0 font-bold text-[#173D32] tabular-nums">
                          {t.formattedAmount}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <p className="mt-4 text-[11px] text-[#7A837E]">
                Every figure is computed deterministically in exact integer paise directly from
                your saved expenses and shares.
              </p>
            </section>
          </div>
        </>
      )}
    </div>
  );
}
