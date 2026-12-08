'use client';

import { useCallback, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  ArrowRight,
  ArrowRightLeft,
  Award,
  BarChart2,
  Calendar,
  CheckCircle2,
  Circle,
  Clock,
  Compass,
  FlaskConical,
  LayoutDashboard,
  MapPin,
  Pencil,
  Receipt,
  RotateCcw,
  Route,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { createSampleDemoTripData } from '@/lib/demo/sampleTripData';
import {
  TRAVEL_MODES,
  getCurrencySymbol,
  getTravelModeMeta,
  normalizeTravelMode,
} from '@/lib/route/travelModes';
import { formatDuration } from '@/lib/route/routePlanner';
import { groupSubLocationsByParentAndDay } from '@/lib/route/subLocations';
import { formatDistanceMeters } from '@/lib/maps/routeGeometry';
import {
  formatPaise,
  paiseToAmountString,
  parseAmountToPaise,
} from '@/lib/expenses/expenseCalculations';
import { summarizeExpensesByDestination } from '@/lib/expenses/destinationSummary';
import { formatCalendarDateRange } from '@/lib/dates/formatDate';
import { useToast } from '@/components/ui/ToastProvider';
import DestinationImage from '@/components/ui/DestinationImage';
import { getDestinationImage } from '@/lib/ui/destinationMedia';
import TripOverviewDashboard from '@/components/dashboard/TripOverviewDashboard';
import TripInsightsPanel from '@/components/dashboard/TripInsightsPanel';
import TripWrappedPanel from '@/components/dashboard/TripWrappedPanel';
import ExpenseTracker from '@/components/expenses/ExpenseTracker';
import SettlementPlanPanel from '@/components/settlements/SettlementPlanPanel';
import TripMembersPanel from '@/components/trips/TripMembersPanel';
import LazyTripRouteMap from '@/components/maps/LazyTripRouteMap';
import { TravelModeIcon } from '@/components/route/TravelModeSelector';

function normalizeDemoTab(raw) {
  switch (raw) {
    case 'itinerary':
    case 'expenses':
    case 'balances':
    case 'insights':
    case 'wrapped':
    case 'members':
      return raw;
    default:
      return 'overview';
  }
}

export default function DemoTripWorkspace({ initialTab = 'overview' }) {
  const toast = useToast();
  const [data, setData] = useState(() => createSampleDemoTripData());
  const [activeTab, setActiveTab] = useState(() => normalizeDemoTab(initialTab));
  const [pendingLocationFilter, setPendingLocationFilter] = useState('all');
  const [viewAsUserId, setViewAsUserId] = useState(data.currentUserId);

  // Budget Modal
  const [showBudgetModal, setShowBudgetModal] = useState(false);
  const [budgetInput, setBudgetInput] = useState('');
  const [budgetError, setBudgetError] = useState('');

  const { trip, members, stops, subLocations, legs, expenses, shares } = data;

  const activeMembers = useMemo(
    () => members.filter((m) => !m.left_at),
    [members]
  );

  const isAdmin = useMemo(
    () => members.some((m) => m.user_id === viewAsUserId && m.role === 'admin' && !m.left_at),
    [members, viewAsUserId]
  );

  const totalSpendPaise = useMemo(
    () => expenses.reduce((sum, e) => sum + (e.amount_paise || 0), 0),
    [expenses]
  );

  const hasBudget = Number.isInteger(trip.budget_paise) && trip.budget_paise > 0;
  const remainingBudgetPaise = hasBudget ? trip.budget_paise - totalSpendPaise : null;
  const isOverBudget = hasBudget && remainingBudgetPaise < 0;

  const heroPhoto = getDestinationImage('ooty', 0);

  const destinationSummary = useMemo(
    () =>
      summarizeExpensesByDestination({
        expenses,
        stops,
        legs,
        currency: trip.currency,
        includeEmptyStops: true,
      }),
    [expenses, stops, legs, trip.currency]
  );

  const stopSpendMap = useMemo(
    () => new Map(destinationSummary.stopGroups.map((g) => [g.stopId, g])),
    [destinationSummary.stopGroups]
  );
  const legSpendMap = useMemo(
    () => new Map(destinationSummary.legGroups.map((g) => [g.routeLegId, g])),
    [destinationSummary.legGroups]
  );
  const groupedSubLocations = useMemo(() => {
    const grouped = groupSubLocationsByParentAndDay(stops, subLocations);
    return new Map(grouped.map((g) => [g.stop.id, g]));
  }, [stops, subLocations]);

  function selectTab(nextTab) {
    const normalized = normalizeDemoTab(nextTab);
    setActiveTab(normalized);
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      url.searchParams.set('tab', normalized);
      window.history.replaceState(null, '', `${url.pathname}${url.search}`);
    }
  }

  function handleFilterExpensesByLocation(locationKey) {
    setPendingLocationFilter(locationKey || 'all');
    selectTab('expenses');
  }

  const clearPendingLocationFilter = useCallback(() => {
    setPendingLocationFilter('all');
  }, []);

  function handleResetDemo() {
    const fresh = createSampleDemoTripData();
    setData(fresh);
    setViewAsUserId(fresh.currentUserId);
    toast.info('Sample demo reset', 'Restored original evaluation dataset.');
  }

  function openBudgetModal() {
    setBudgetInput(hasBudget ? paiseToAmountString(trip.budget_paise) : '');
    setBudgetError('');
    setShowBudgetModal(true);
  }

  function handleSaveBudget(e) {
    e.preventDefault();
    setBudgetError('');
    let nextBudgetPaise = null;
    if (budgetInput.trim()) {
      const parsed = parseAmountToPaise(budgetInput);
      if (!parsed.valid) {
        setBudgetError(parsed.error || 'Enter a valid budget amount.');
        return;
      }
      nextBudgetPaise = parsed.paise;
    }
    setData((prev) => ({
      ...prev,
      trip: { ...prev.trip, budget_paise: nextBudgetPaise },
    }));
    setShowBudgetModal(false);
    toast.success(
      nextBudgetPaise ? 'Demo budget updated' : 'Demo budget cleared',
      nextBudgetPaise ? formatPaise(nextBudgetPaise, trip.currency) : ''
    );
  }

  const demoExpenseHandlers = useMemo(
    () => ({
      onSaveExpense: async ({ mode, expense, payload }) => {
        setData((prev) => {
          const nowIso = new Date().toISOString();
          if (mode === 'edit' && expense) {
            const updatedExpense = {
              ...expense,
              title: payload.title,
              amount_paise: payload.amountPaise,
              category: payload.category,
              incurred_at: payload.incurredAt,
              is_fixed_cost: Boolean(payload.isFixedCost),
              stop_id: payload.stopId || null,
              route_leg_id: payload.routeLegId || null,
              paid_by: payload.paidBy,
              split_type: payload.splitType,
              description: payload.description || null,
              participant_ids: payload.shares.map((s) => s.user_id),
              admin_included_member_ids: payload.adminIncludedMemberIds || [],
              updated_at: nowIso,
            };
            const nextExpenses = prev.expenses
              .map((e) => (e.id === expense.id ? updatedExpense : e))
              .sort((a, b) => b.incurred_at.localeCompare(a.incurred_at));
            const nextShares = [
              ...prev.shares.filter((s) => s.expense_id !== expense.id),
              ...payload.shares.map((s, idx) => ({
                id: `${expense.id}-share-edit-${Date.now()}-${idx}`,
                expense_id: expense.id,
                trip_id: prev.trip.id,
                user_id: s.user_id,
                amount_paise: s.amount_paise,
                is_settled: false,
                settled_at: null,
                created_at: nowIso,
              })),
            ];
            return { ...prev, expenses: nextExpenses, shares: nextShares };
          }

          const newId = `demo-exp-custom-${Date.now()}`;
          const newExpense = {
            id: newId,
            trip_id: prev.trip.id,
            title: payload.title,
            amount_paise: payload.amountPaise,
            currency: prev.trip.currency,
            category: payload.category,
            incurred_at: payload.incurredAt,
            is_fixed_cost: Boolean(payload.isFixedCost),
            stop_id: payload.stopId || null,
            route_leg_id: payload.routeLegId || null,
            paid_by: payload.paidBy,
            split_type: payload.splitType,
            description: payload.description || null,
            participant_ids: payload.shares.map((s) => s.user_id),
            admin_included_member_ids: payload.adminIncludedMemberIds || [],
            created_by: viewAsUserId,
            created_at: nowIso,
            updated_at: nowIso,
          };
          const newShares = payload.shares.map((s, idx) => ({
            id: `${newId}-share-${idx + 1}`,
            expense_id: newId,
            trip_id: prev.trip.id,
            user_id: s.user_id,
            amount_paise: s.amount_paise,
            is_settled: false,
            settled_at: null,
            created_at: nowIso,
          }));
          return {
            ...prev,
            expenses: [newExpense, ...prev.expenses].sort((a, b) =>
              b.incurred_at.localeCompare(a.incurred_at)
            ),
            shares: [...prev.shares, ...newShares],
          };
        });
      },
      onDeleteExpense: async (expense) => {
        setData((prev) => ({
          ...prev,
          expenses: prev.expenses.filter((e) => e.id !== expense.id),
          shares: prev.shares.filter((s) => s.expense_id !== expense.id),
        }));
      },
    }),
    [viewAsUserId]
  );

  function handleDemoLegModeChange(legId, nextMode) {
    setData((prev) => ({
      ...prev,
      legs: prev.legs.map((l) =>
        l.id === legId ? { ...l, transport_mode: normalizeTravelMode(nextMode) } : l
      ),
    }));
    toast.success('Demo travel mode updated', getTravelModeMeta(nextMode).label);
  }

  function handleToggleDemoSubLocation(subId) {
    setData((prev) => ({
      ...prev,
      subLocations: prev.subLocations.map((s) =>
        s.id === subId ? { ...s, is_completed: !s.is_completed } : s
      ),
    }));
  }

  const navItems = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'itinerary', label: 'Itinerary', count: stops.length, icon: Route },
    { id: 'expenses', label: 'Expenses', count: expenses.length, icon: Receipt },
    { id: 'balances', label: 'Balances', icon: ArrowRightLeft },
    { id: 'insights', label: 'Insights', icon: BarChart2 },
    { id: 'wrapped', label: 'Trip Wrapped', icon: Award },
    { id: 'members', label: 'Members', count: activeMembers.length, icon: Users },
  ];

  const legByPair = useMemo(
    () => new Map(legs.map((l) => [`${l.from_stop_id}->${l.to_stop_id}`, l])),
    [legs]
  );

  return (
    <div className="min-h-screen bg-[#F7F4EC] text-[#252B28]">
      {/* Top Bar matching editorial header */}
      <header className="sticky top-0 z-30 border-b border-[#E4DED0] bg-[#F7F4EC]/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-5 py-3.5 sm:px-8">
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="flex shrink-0 items-center gap-2 text-[#173D32]"
            >
              <Compass className="h-5 w-5" />
              <span className="font-editorial text-xl tracking-tight">TripSplit</span>
            </Link>
            <span className="inline-flex items-center gap-1 rounded-md border border-[#EBA77E] bg-[#FDF1EA] px-2 py-0.5 text-[11px] font-semibold text-[#8F431F]">
              <FlaskConical className="h-3 w-3" />
              Sample Demo
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/login"
              className="rounded-lg border border-[#D9D2C4] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#252B28] transition hover:bg-[#EFECE3]"
            >
              Sign In
            </Link>
            <Link
              href="/trips"
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#173D32] px-3.5 py-1.5 text-xs font-semibold text-[#F7F4EC] transition hover:bg-[#102B23]"
            >
              Create Real Trip
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-6 px-5 py-6 sm:px-8 sm:py-8">
        {/* Clear Sample Data Disclosure Banner */}
        <div className="flex flex-col gap-3 rounded-2xl border border-[#EBA77E]/80 bg-[#FDF1EA] px-4 py-3.5 text-xs text-[#8F431F] lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-start gap-2.5">
            <FlaskConical className="mt-0.5 h-4 w-4 shrink-0" />
            <div>
              <p className="font-semibold text-[#252B28]">
                Sample Demo Trip — Simulated Data (Changes stay in this browser session)
              </p>
              <p className="mt-0.5 text-[#5A635E]">
                Pre-loaded with 4 cities, nested daily sights, 3 travel modes,{' '}
                <strong>Meera (joined Day 3)</strong>, <strong>Rohan (left Day 4)</strong>, uneven
                splits, exact custom split, payer-for-others, <strong>Smart Budget Pulse</strong>{' '}
                (84.1% used), <strong>Fairness Ledger</strong>, and <strong>Trip Wrapped</strong>.
                Real user accounts and Supabase tables are untouched.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <label className="inline-flex items-center gap-1.5 rounded-xl border border-[#EBA77E]/70 bg-white px-2.5 py-1.5 text-[11px] font-medium text-[#252B28]">
              <span className="text-[#5A635E]">Perspective:</span>
              <select
                value={viewAsUserId}
                onChange={(e) => setViewAsUserId(e.target.value)}
                aria-label="Preview demo as member"
                className="bg-transparent font-semibold text-[#173D32] outline-none"
              >
                {members.map((m) => (
                  <option key={m.user_id} value={m.user_id}>
                    {m.profile.full_name}
                    {m.role === 'admin'
                      ? ' (Admin)'
                      : m.left_at
                      ? ' (Left Day 4)'
                      : m.user_id === 'demo-user-meera'
                      ? ' (Joined Day 3)'
                      : ''}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              onClick={handleResetDemo}
              className="inline-flex items-center gap-1 rounded-xl border border-[#EBA77E] bg-white px-3 py-1.5 text-[11px] font-semibold text-[#8F431F] transition hover:bg-[#F9E1D3]"
            >
              <RotateCcw className="h-3 w-3" />
              Reset Demo
            </button>
          </div>
        </div>

        {/* Breadcrumb + Quick Actions */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-[#5A635E] transition hover:text-[#173D32]"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to Home
          </Link>

          <div className="flex flex-wrap items-center gap-2">
            {isAdmin && (
              <button
                type="button"
                onClick={openBudgetModal}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#DFD8C8] bg-white px-3 py-1.5 text-xs font-semibold text-[#252B28] transition hover:bg-[#FCFBF7]"
              >
                <Pencil className="h-3.5 w-3.5 text-[#173D32]" />
                Adjust Demo Budget
              </button>
            )}
            <button
              type="button"
              onClick={() => selectTab('wrapped')}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#173D32]/25 bg-[#EEF6EE] px-3 py-1.5 text-xs font-semibold text-[#173D32] transition hover:bg-[#D5E4D4]"
            >
              <Award className="h-3.5 w-3.5" />
              View Trip Wrapped
            </button>
          </div>
        </div>

        {/* Cover Banner */}
        <section className="relative overflow-hidden rounded-3xl border border-[#E4DED0] bg-[#173D32] text-white shadow-[0_14px_34px_rgba(23,61,50,0.1)]">
          <DestinationImage
            src={heroPhoto.image?.src || heroPhoto.image}
            alt={`${trip.title} cover`}
            className="min-h-[210px] w-full sm:min-h-[235px]"
          >
            <div className="absolute inset-0 bg-gradient-to-t from-[#10261F]/95 via-[#10261F]/65 to-[#10261F]/35" />
            <div className="relative z-10 flex h-full flex-col justify-between gap-6 p-6 sm:p-8 lg:flex-row lg:items-end">
              <div className="min-w-0 max-w-2xl">
                <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-[#D5E4D4]">
                  <span className="inline-flex items-center gap-1.5 rounded-md bg-black/30 px-2.5 py-1 backdrop-blur-xs">
                    <MapPin className="h-3.5 w-3.5 text-[#EBA77E]" />
                    <span>{trip.origin}</span>
                    <ArrowRight className="h-3 w-3 opacity-75" />
                    <span>{trip.destination}</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5 rounded-md bg-black/30 px-2.5 py-1 backdrop-blur-xs">
                    <Calendar className="h-3.5 w-3.5 text-[#EBA77E]" />
                    {formatCalendarDateRange(trip.start_date, trip.end_date)}
                  </span>
                  <span className="rounded-md bg-[#EBA77E]/25 px-2.5 py-1 text-[11px] font-semibold text-[#F9E1D3] backdrop-blur-xs">
                    DEMO DATASET · {trip.currency} ({getCurrencySymbol(trip.currency)})
                  </span>
                </div>

                <h1 className="font-editorial mt-3 text-3xl leading-tight tracking-tight text-white sm:text-4xl">
                  {trip.title}
                </h1>
                <p className="mt-1.5 text-sm text-[#D5E4D4]/90">{trip.description}</p>
              </div>

              <div className="flex -space-x-2">
                {members.map((member) => (
                  <span
                    key={member.id}
                    title={`${member.profile.full_name}${member.left_at ? ' (Left early)' : ''}`}
                    className={`flex h-9 w-9 items-center justify-center rounded-full border-2 border-[#173D32] text-xs font-bold ${
                      member.left_at
                        ? 'bg-[#F9E1D3] text-[#8F431F]'
                        : 'bg-[#D5E4D4] text-[#173D32]'
                    }`}
                  >
                    {member.profile.full_name.slice(0, 2).toUpperCase()}
                  </span>
                ))}
              </div>
            </div>
          </DestinationImage>
        </section>

        {/* 4 Summary Cards */}
        <section className="grid grid-cols-2 gap-3.5 lg:grid-cols-4 lg:gap-4">
          <div className="rounded-2xl border border-[#E4DED0] bg-white p-4 shadow-[0_2px_10px_rgba(23,61,50,0.03)] sm:p-5">
            <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-[#5A635E]">
              <span>Total Expenditure</span>
              <Receipt className="h-4 w-4 text-[#173D32]" />
            </div>
            <p className="mt-2 font-editorial text-2xl text-[#252B28] tabular-nums sm:text-3xl">
              {formatPaise(totalSpendPaise, trip.currency)}
            </p>
            <p className="mt-1 text-xs text-[#5A635E]">{expenses.length} sample expenses</p>
          </div>

          <div className="rounded-2xl border border-[#E4DED0] bg-white p-4 shadow-[0_2px_10px_rgba(23,61,50,0.03)] sm:p-5">
            <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-[#5A635E]">
              <span>{isOverBudget ? 'Over Budget' : 'Remaining Budget'}</span>
              <Wallet className={`h-4 w-4 ${isOverBudget ? 'text-[#B43F2B]' : 'text-[#173D32]'}`} />
            </div>
            <p
              className={`mt-2 font-editorial text-2xl tabular-nums sm:text-3xl ${
                isOverBudget ? 'text-[#B43F2B]' : 'text-[#173D32]'
              }`}
            >
              {hasBudget ? formatPaise(Math.abs(remainingBudgetPaise), trip.currency) : 'Not set'}
            </p>
            <p className="mt-1 text-xs text-[#5A635E] tabular-nums">
              {hasBudget ? `of ${formatPaise(trip.budget_paise, trip.currency)} cap` : 'No cap set'}
            </p>
          </div>

          <div className="rounded-2xl border border-[#E4DED0] bg-white p-4 shadow-[0_2px_10px_rgba(23,61,50,0.03)] sm:p-5">
            <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-[#5A635E]">
              <span>Members</span>
              <Users className="h-4 w-4 text-[#C76C41]" />
            </div>
            <p className="mt-2 font-editorial text-2xl text-[#252B28] tabular-nums sm:text-3xl">
              {members.length}
            </p>
            <p className="mt-1 text-xs text-[#5A635E]">
              {activeMembers.length} active · 1 left early · 1 late join
            </p>
          </div>

          <div className="rounded-2xl border border-[#E4DED0] bg-white p-4 shadow-[0_2px_10px_rgba(23,61,50,0.03)] sm:p-5">
            <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-[#5A635E]">
              <span>Destinations</span>
              <Route className="h-4 w-4 text-[#173D32]" />
            </div>
            <p className="mt-2 font-editorial text-2xl text-[#252B28] tabular-nums sm:text-3xl">
              {stops.length}
            </p>
            <p className="mt-1 text-xs text-[#5A635E]">
              {subLocations.length} nested sights · {legs.length} legs
            </p>
          </div>
        </section>

        {/* Mobile Nav Strip */}
        <nav
          aria-label="Demo trip sections"
          className="flex gap-1.5 overflow-x-auto rounded-2xl border border-[#E4DED0] bg-white p-2 lg:hidden"
        >
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => selectTab(item.id)}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                  isActive
                    ? 'bg-[#173D32] text-white'
                    : 'text-[#5A635E] hover:bg-[#F7F4EC] hover:text-[#252B28]'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Desktop Sidebar + Content */}
        <div className="grid grid-cols-1 gap-7 lg:grid-cols-[240px_minmax(0,1fr)]">
          <aside className="hidden lg:block">
            <nav
              aria-label="Demo workspace navigation"
              className="sticky top-24 space-y-1.5 rounded-2xl border border-[#E4DED0] bg-white p-3 shadow-[0_2px_10px_rgba(23,61,50,0.03)]"
            >
              <p className="px-3 pt-1 pb-1.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-[#7A837E]">
                Demo Workspace
              </p>
              {navItems.map((item) => {
                const Icon = item.icon;
                const isActive = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => selectTab(item.id)}
                    className={`flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-sm font-medium transition ${
                      isActive
                        ? 'bg-[#173D32] text-white shadow-2xs'
                        : 'text-[#5A635E] hover:bg-[#F7F4EC] hover:text-[#252B28]'
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <Icon className="h-4 w-4 shrink-0" />
                      <span>{item.label}</span>
                    </span>
                    {typeof item.count === 'number' && (
                      <span
                        className={`rounded-md px-2 py-0.5 text-[11px] font-semibold tabular-nums ${
                          isActive ? 'bg-white/15 text-white' : 'bg-[#EFECE3] text-[#5A635E]'
                        }`}
                      >
                        {item.count}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
          </aside>

          <div className="min-w-0">
            {activeTab === 'overview' && (
              <TripOverviewDashboard
                trip={trip}
                stops={stops}
                subLocations={subLocations}
                legs={legs}
                members={members}
                expenses={expenses}
                shares={shares}
                currentUserId={viewAsUserId}
                isAdmin={isAdmin}
                onOpenBudgetModal={openBudgetModal}
                onNavigateTab={selectTab}
                onFilterExpensesByLocation={handleFilterExpensesByLocation}
              />
            )}

            {activeTab === 'itinerary' && (
              <div className="space-y-6">
                <section className="overflow-hidden rounded-2xl border border-[#E4DED0] bg-white p-4 shadow-[0_2px_10px_rgba(23,61,50,0.03)] sm:p-5">
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="font-editorial text-xl text-[#252B28]">
                        Interactive Route Map
                      </h2>
                      <p className="text-xs text-[#5A635E]">
                        4 major destination stops connected by Train, Car/Cab, and Bus
                      </p>
                    </div>
                  </div>
                  <LazyTripRouteMap stops={stops} legs={legs} />
                </section>

                <section className="rounded-2xl border border-[#E4DED0] bg-white p-5 shadow-[0_2px_10px_rgba(23,61,50,0.03)] sm:p-6">
                  <div className="mb-4 border-b border-[#EFECE3] pb-3.5">
                    <h2 className="font-editorial text-2xl text-[#252B28]">
                      Hierarchical City Itinerary
                    </h2>
                    <p className="mt-0.5 text-xs text-[#5A635E]">
                      Each city is a major stop with sightseeing spots nested day-by-day underneath.
                      Try switching travel modes between stops or checking off places.
                    </p>
                  </div>

                  <ol className="space-y-3">
                    {stops.map((stop, idx) => {
                      const nextStop = idx < stops.length - 1 ? stops[idx + 1] : null;
                      const leg = nextStop ? legByPair.get(`${stop.id}->${nextStop.id}`) : null;
                      const stopSpend = stopSpendMap.get(stop.id);
                      const legSpend = leg ? legSpendMap.get(leg.id) : null;
                      const nested = groupedSubLocations.get(stop.id);
                      const duration = formatDuration(stop.duration_minutes);

                      return (
                        <li key={stop.id}>
                          <div className="rounded-2xl border border-[#E4DED0] bg-[#FCFBF7] p-4">
                            <div className="flex flex-wrap items-start justify-between gap-3">
                              <div className="flex items-start gap-3">
                                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#173D32] text-xs font-bold text-white">
                                  {idx + 1}
                                </span>
                                <div>
                                  <h3 className="font-editorial text-xl text-[#252B28]">
                                    {stop.title}
                                  </h3>
                                  <p className="text-xs text-[#5A635E]">{stop.location_name}</p>
                                  {stop.notes && (
                                    <p className="mt-1 text-xs text-[#5A635E]">{stop.notes}</p>
                                  )}
                                </div>
                              </div>

                              <div className="flex flex-wrap items-center gap-2">
                                {duration && (
                                  <span className="inline-flex items-center gap-1 rounded-md border border-[#E4DED0] bg-white px-2 py-0.5 text-[11px] text-[#5A635E]">
                                    <Clock className="h-3 w-3" />
                                    {duration}
                                  </span>
                                )}
                                {stopSpend && stopSpend.totalPaise > 0 && (
                                  <button
                                    type="button"
                                    onClick={() => handleFilterExpensesByLocation(stopSpend.key)}
                                    className="rounded-md bg-[#D5E4D4] px-2.5 py-0.5 text-xs font-semibold text-[#173D32] tabular-nums hover:bg-[#B9D1B8]"
                                  >
                                    {stopSpend.formattedTotal} ({stopSpend.expenseCount}) →
                                  </button>
                                )}
                              </div>
                            </div>

                            {nested && nested.days.length > 0 && (
                              <div className="mt-3.5 space-y-2.5 border-t border-[#E4DED0] pt-3">
                                {nested.days.map((bucket) => (
                                  <div key={bucket.dayNumber}>
                                    <p className="text-[11px] font-semibold uppercase tracking-wider text-[#5A635E]">
                                      Day {bucket.dayNumber} — Sightseeing &amp; Activities
                                    </p>
                                    <ul className="mt-1.5 space-y-1.5">
                                      {bucket.items.map((item) => (
                                        <li key={item.id}>
                                          <button
                                            type="button"
                                            onClick={() => handleToggleDemoSubLocation(item.id)}
                                            className="flex w-full items-center justify-between gap-2 rounded-xl border border-[#E4DED0] bg-white px-3 py-2 text-left text-xs transition hover:border-[#173D32]/40"
                                          >
                                            <span className="flex items-center gap-2 min-w-0">
                                              {item.is_completed ? (
                                                <CheckCircle2 className="h-4 w-4 shrink-0 text-[#173D32]" />
                                              ) : (
                                                <Circle className="h-4 w-4 shrink-0 text-[#8E9690]" />
                                              )}
                                              <span
                                                className={`truncate font-medium ${
                                                  item.is_completed
                                                    ? 'text-[#5A635E] line-through'
                                                    : 'text-[#252B28]'
                                                }`}
                                              >
                                                {item.name}
                                              </span>
                                            </span>
                                            <span className="shrink-0 text-[11px] text-[#7A837E]">
                                              {item.estimated_time}
                                            </span>
                                          </button>
                                        </li>
                                      ))}
                                    </ul>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>

                          {nextStop && leg && (
                            <div className="my-2 ml-7 flex flex-wrap items-center justify-between gap-2 border-l-2 border-dashed border-[#B9D1B8] py-2 pl-4 text-xs">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="inline-flex items-center gap-1 rounded-md bg-[#EEF6EE] px-2.5 py-1 font-semibold text-[#173D32]">
                                  <TravelModeIcon mode={leg.transport_mode} className="h-3.5 w-3.5" />
                                  {getTravelModeMeta(leg.transport_mode).label}
                                </span>
                                <span className="text-[#5A635E]">
                                  to {nextStop.title}
                                  {leg.distance_meters
                                    ? ` · ${formatDistanceMeters(leg.distance_meters)}`
                                    : ''}
                                </span>
                                {legSpend && legSpend.totalPaise > 0 && (
                                  <button
                                    type="button"
                                    onClick={() => handleFilterExpensesByLocation(legSpend.key)}
                                    className="rounded-md bg-[#FDF1EA] px-2 py-0.5 text-[11px] font-semibold text-[#8F431F] tabular-nums hover:bg-[#F9E1D3]"
                                  >
                                    {legSpend.formattedTotal}
                                  </button>
                                )}
                              </div>

                              <select
                                value={normalizeTravelMode(leg.transport_mode)}
                                onChange={(e) => handleDemoLegModeChange(leg.id, e.target.value)}
                                aria-label={`Change travel mode to ${nextStop.title}`}
                                className="rounded-lg border border-[#DFD8C8] bg-white px-2 py-1 text-[11px] font-medium text-[#252B28] outline-none focus:border-[#173D32]"
                              >
                                {TRAVEL_MODES.map((m) => (
                                  <option key={m.value} value={m.value}>
                                    Switch: {m.shortLabel}
                                  </option>
                                ))}
                              </select>
                            </div>
                          )}
                        </li>
                      );
                    })}
                  </ol>
                </section>
              </div>
            )}

            {activeTab === 'expenses' && (
              <ExpenseTracker
                trip={trip}
                members={members}
                stops={stops}
                legs={legs}
                expenses={expenses}
                shares={shares}
                currentUserId={viewAsUserId}
                isAdmin={isAdmin}
                initialLocationFilter={pendingLocationFilter}
                onLocationFilterConsumed={clearPendingLocationFilter}
                onOpenBudgetModal={openBudgetModal}
                onOpenInsights={() => selectTab('insights')}
                customHandlers={demoExpenseHandlers}
                onExpensesUpdated={() => {}}
              />
            )}

            {activeTab === 'balances' && (
              <SettlementPlanPanel
                trip={trip}
                members={members}
                expenses={expenses}
                shares={shares}
                currentUserId={viewAsUserId}
              />
            )}

            {activeTab === 'insights' && (
              <TripInsightsPanel
                trip={trip}
                stops={stops}
                subLocations={subLocations}
                legs={legs}
                members={members}
                expenses={expenses}
                shares={shares}
                currentUserId={viewAsUserId}
                isAdmin={isAdmin}
                onOpenBudgetModal={openBudgetModal}
                onNavigateTab={selectTab}
                onFilterExpensesByLocation={handleFilterExpensesByLocation}
              />
            )}

            {activeTab === 'wrapped' && (
              <TripWrappedPanel
                trip={trip}
                stops={stops}
                subLocations={subLocations}
                legs={legs}
                members={members}
                expenses={expenses}
                shares={shares}
                onNavigateTab={selectTab}
              />
            )}

            {activeTab === 'members' && (
              <TripMembersPanel
                trip={trip}
                members={members}
                currentUserId={viewAsUserId}
                isAdmin={isAdmin}
                readOnlyDemo
                onMembersUpdated={() => {}}
              />
            )}
          </div>
        </div>
      </main>

      {/* Budget Modal */}
      {showBudgetModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#10261F]/55 p-4 backdrop-blur-xs">
          <form
            onSubmit={handleSaveBudget}
            className="w-full max-w-md rounded-2xl border border-[#E4DED0] bg-white p-6 shadow-2xl"
          >
            <div className="mb-4 flex items-start justify-between gap-3 border-b border-[#EFECE3] pb-3.5">
              <div>
                <h2 className="font-editorial text-2xl text-[#252B28]">Adjust Demo Budget</h2>
                <p className="mt-0.5 text-xs text-[#5A635E]">
                  Try setting ₹55,000 (90% alert), ₹50,450 (100% alert), or ₹45,000 (exceeded) to
                  watch Smart Budget Pulse react live.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowBudgetModal(false)}
                className="rounded-lg p-1.5 text-[#5A635E] hover:bg-[#F7F4EC]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {budgetError && (
              <div className="mb-4 rounded-xl border border-[#B43F2B]/25 bg-[#FFF7F5] px-3.5 py-2.5 text-xs text-[#8F2D1D]">
                {budgetError}
              </div>
            )}

            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[#5A635E]">
                Demo Budget Amount ({getCurrencySymbol(trip.currency)})
              </label>
              <input
                type="text"
                inputMode="decimal"
                value={budgetInput}
                onChange={(e) => setBudgetInput(e.target.value)}
                placeholder="e.g., 60000"
                className="w-full rounded-xl border border-[#DFD8C8] bg-[#FCFBF7] px-4 py-2.5 text-sm text-[#252B28] tabular-nums outline-none focus:border-[#173D32] focus:bg-white"
              />
              <div className="mt-2.5 flex flex-wrap gap-1.5 text-[11px]">
                {[
                  { label: '₹1,10,000 (<50%)', val: '110000' },
                  { label: '₹60,000 (84%)', val: '60000' },
                  { label: '₹55,000 (92%)', val: '55000' },
                  { label: '₹48,000 (Over)', val: '48000' },
                ].map((preset) => (
                  <button
                    key={preset.val}
                    type="button"
                    onClick={() => setBudgetInput(preset.val)}
                    className="rounded-lg border border-[#E4DED0] bg-[#FCFBF7] px-2 py-1 font-medium text-[#5A635E] hover:border-[#173D32] hover:text-[#173D32]"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-5 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setShowBudgetModal(false)}
                className="rounded-xl border border-[#DFD8C8] px-4 py-2 text-sm font-medium text-[#5A635E] hover:bg-[#F7F4EC]"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-xl bg-[#173D32] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#112E26]"
              >
                Apply Demo Budget
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
