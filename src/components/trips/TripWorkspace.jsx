'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  ArrowRightLeft,
  Calendar,
  Check,
  Copy,
  LayoutDashboard,
  MapPin,
  Receipt,
  Route,
  Sparkles,
  Users,
} from 'lucide-react';
import { getCurrencySymbol } from '@/lib/route/travelModes';
import { formatPaise } from '@/lib/expenses/expenseCalculations';
import TripOverviewDashboard from '@/components/dashboard/TripOverviewDashboard';
import RoutePlanner from '@/components/route/RoutePlanner';
import ExpenseTracker from '@/components/expenses/ExpenseTracker';
import SettlementPlanPanel from '@/components/settlements/SettlementPlanPanel';
import TripMembersPanel from '@/components/trips/TripMembersPanel';
import AiTravelAssistant from '@/components/ai/AiTravelAssistant';

function formatDateRange(start, end) {
  if (!start && !end) return 'Dates flexible';
  const fmt = (d) =>
    new Intl.DateTimeFormat('en-IN', { month: 'short', day: 'numeric', year: 'numeric' }).format(
      new Date(`${d}T00:00:00`)
    );
  if (start && end) return `${fmt(start)} – ${fmt(end)}`;
  return start ? `From ${fmt(start)}` : `Until ${fmt(end)}`;
}

export default function TripWorkspace({
  initialTrip,
  initialStops,
  initialLegs,
  initialMembers,
  initialExpenses,
  initialShares,
  initialAiData = null,
  userId,
  initialTab = 'overview',
}) {
  const router = useRouter();
  const [trip] = useState(initialTrip);
  const [stops, setStops] = useState(initialStops);
  const [legs, setLegs] = useState(initialLegs);
  const [members, setMembers] = useState(initialMembers);
  const [expenses, setExpenses] = useState(initialExpenses);
  const [shares, setShares] = useState(initialShares);
  const [activeTab, setActiveTab] = useState(
    ['overview', 'route', 'expenses', 'settle', 'ai', 'members'].includes(initialTab)
      ? initialTab
      : 'overview'
  );
  const [copiedCode, setCopiedCode] = useState(false);

  useEffect(() => {
    setStops(initialStops);
  }, [initialStops]);

  useEffect(() => {
    setLegs(initialLegs);
  }, [initialLegs]);

  useEffect(() => {
    setMembers(initialMembers);
  }, [initialMembers]);

  useEffect(() => {
    setExpenses(initialExpenses);
  }, [initialExpenses]);

  useEffect(() => {
    setShares(initialShares);
  }, [initialShares]);

  function selectTab(nextTab) {
    setActiveTab(nextTab);
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      url.searchParams.set('tab', nextTab);
      window.history.replaceState(null, '', `${url.pathname}${url.search}`);
    }
  }

  const isAdmin = useMemo(
    () =>
      members.some(
        (m) => m.user_id === userId && m.role === 'admin' && !m.left_at
      ),
    [members, userId]
  );

  const totalSpendPaise = useMemo(
    () => expenses.reduce((sum, e) => sum + (e.amount_paise || 0), 0),
    [expenses]
  );

  async function handleCopyInvite() {
    if (!trip?.invite_code) return;
    await navigator.clipboard.writeText(trip.invite_code);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 1800);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/trips"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 transition hover:text-slate-900"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to My Trips
        </Link>

        <button
          type="button"
          onClick={handleCopyInvite}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
        >
          {copiedCode ? (
            <>
              <Check className="h-3.5 w-3.5 text-emerald-600" />
              Copied {trip.invite_code}
            </>
          ) : (
            <>
              <Copy className="h-3.5 w-3.5 text-slate-400" />
              Invite: {trip.invite_code}
            </>
          )}
        </button>
      </div>

      {/* Shared Trip Header */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs sm:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-bold tracking-tight text-slate-900">{trip.title}</h1>
              <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700">
                {trip.currency} ({getCurrencySymbol(trip.currency)})
              </span>
              {isAdmin && (
                <span className="rounded-full bg-teal-50 px-2.5 py-0.5 text-xs font-semibold text-teal-800">
                  Trip Admin
                </span>
              )}
            </div>

            <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-sm text-slate-600">
              {(trip.origin || trip.destination) && (
                <span className="inline-flex items-center gap-1.5">
                  <MapPin className="h-4 w-4 text-teal-600" />
                  <span>
                    {trip.origin || 'Origin'} → {trip.destination || 'Destination'}
                  </span>
                </span>
              )}
              <span className="inline-flex items-center gap-1.5">
                <Calendar className="h-4 w-4 text-slate-400" />
                <span>{formatDateRange(trip.start_date, trip.end_date)}</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Route className="h-4 w-4 text-slate-400" />
                <span>
                  {stops.length} {stops.length === 1 ? 'stop' : 'stops'} · {legs.length}{' '}
                  {legs.length === 1 ? 'leg' : 'legs'}
                </span>
              </span>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-left sm:text-right">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              Total Spent
            </p>
            <p className="text-xl font-bold text-slate-900">
              {formatPaise(totalSpendPaise, trip.currency)}
            </p>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="mt-5 flex gap-2 overflow-x-auto border-t border-slate-100 pt-4 pb-1">
          <button
            type="button"
            onClick={() => selectTab('overview')}
            className={`inline-flex shrink-0 items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition ${
              activeTab === 'overview'
                ? 'bg-teal-600 text-white shadow-xs'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <LayoutDashboard className="h-4 w-4" />
            Overview
          </button>

          <button
            type="button"
            onClick={() => selectTab('route')}
            className={`inline-flex shrink-0 items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition ${
              activeTab === 'route'
                ? 'bg-teal-600 text-white shadow-xs'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <Route className="h-4 w-4" />
            Route & Stops ({stops.length})
          </button>

          <button
            type="button"
            onClick={() => selectTab('expenses')}
            className={`inline-flex shrink-0 items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition ${
              activeTab === 'expenses'
                ? 'bg-teal-600 text-white shadow-xs'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <Receipt className="h-4 w-4" />
            Expenses ({expenses.length})
          </button>

          <button
            type="button"
            onClick={() => selectTab('settle')}
            className={`inline-flex shrink-0 items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition ${
              activeTab === 'settle'
                ? 'bg-teal-600 text-white shadow-xs'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <ArrowRightLeft className="h-4 w-4" />
            Settle Up
          </button>

          <button
            type="button"
            onClick={() => selectTab('ai')}
            className={`inline-flex shrink-0 items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition ${
              activeTab === 'ai'
                ? 'bg-teal-600 text-white shadow-xs'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <Sparkles className="h-4 w-4" />
            AI Assistant
          </button>

          <button
            type="button"
            onClick={() => selectTab('members')}
            className={`inline-flex shrink-0 items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition ${
              activeTab === 'members'
                ? 'bg-teal-600 text-white shadow-xs'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <Users className="h-4 w-4" />
            Members ({members.filter((m) => !m.left_at).length})
          </button>
        </div>
      </section>

      {activeTab === 'overview' && (
        <TripOverviewDashboard
          trip={trip}
          stops={stops}
          legs={legs}
          members={members}
          expenses={expenses}
          shares={shares}
          currentUserId={userId}
          onNavigateTab={(tab) => selectTab(tab)}
        />
      )}

      {activeTab === 'route' && (
        <RoutePlanner
          initialTrip={trip}
          initialStops={stops}
          initialLegs={legs}
          userId={userId}
          embedded
          onStopsUpdated={(nextStops, nextLegs) => {
            setStops(nextStops);
            setLegs(nextLegs);
            router.refresh();
          }}
        />
      )}

      {activeTab === 'expenses' && (
        <ExpenseTracker
          trip={trip}
          members={members}
          stops={stops}
          expenses={expenses}
          shares={shares}
          currentUserId={userId}
          isAdmin={isAdmin}
          onExpensesUpdated={(nextExpenses, nextShares) => {
            setExpenses(nextExpenses);
            setShares(nextShares);
            router.refresh();
          }}
        />
      )}

      {activeTab === 'settle' && (
        <SettlementPlanPanel
          trip={trip}
          members={members}
          expenses={expenses}
          shares={shares}
          currentUserId={userId}
        />
      )}

      {activeTab === 'ai' && (
        <AiTravelAssistant
          trip={trip}
          stops={stops}
          legs={legs}
          members={members}
          userId={userId}
          initialAiData={initialAiData}
          onRouteUpdated={(nextStops, nextLegs) => {
            setStops(nextStops);
            setLegs(nextLegs);
            router.refresh();
          }}
          onViewRoute={() => selectTab('route')}
        />
      )}

      {activeTab === 'members' && (
        <TripMembersPanel
          trip={trip}
          members={members}
          currentUserId={userId}
          isAdmin={isAdmin}
          onMembersUpdated={(nextMembers) => {
            setMembers(nextMembers);
            router.refresh();
          }}
        />
      )}
    </div>
  );
}
