'use client';

import { useCallback, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  ArrowRight,
  ArrowRightLeft,
  Award,
  BarChart2,
  Calendar,
  Check,
  Copy,
  LayoutDashboard,
  Link2,
  Loader2,
  MapPin,
  Pencil,
  Receipt,
  RefreshCw,
  Route,
  Settings2,
  Sparkles,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { updateTripBudget, updateTripDetails } from '@/lib/supabase/trips';
import { SUPPORTED_CURRENCIES, getCurrencySymbol } from '@/lib/route/travelModes';
import {
  formatPaise,
  paiseToAmountString,
  parseAmountToPaise,
} from '@/lib/expenses/expenseCalculations';
import { formatCalendarDateRange } from '@/lib/dates/formatDate';
import { useToast } from '@/components/ui/ToastProvider';
import DestinationImage from '@/components/ui/DestinationImage';
import { getDestinationImage } from '@/lib/ui/destinationMedia';
import TripOverviewDashboard from '@/components/dashboard/TripOverviewDashboard';
import TripInsightsPanel from '@/components/dashboard/TripInsightsPanel';
import TripWrappedPanel from '@/components/dashboard/TripWrappedPanel';
import RoutePlanner from '@/components/route/RoutePlanner';
import ExpenseTracker from '@/components/expenses/ExpenseTracker';
import SettlementPlanPanel from '@/components/settlements/SettlementPlanPanel';
import TripMembersPanel from '@/components/trips/TripMembersPanel';
import AiTravelAssistant from '@/components/ai/AiTravelAssistant';

function normalizeWorkspaceTab(rawTab) {
  switch (rawTab) {
    case 'route':
    case 'itinerary':
      return 'itinerary';
    case 'expenses':
      return 'expenses';
    case 'settle':
    case 'balances':
      return 'balances';
    case 'insights':
      return 'insights';
    case 'wrapped':
    case 'recap':
      return 'wrapped';
    case 'members':
      return 'members';
    case 'ai':
      return 'ai';
    case 'overview':
    default:
      return 'overview';
  }
}

export default function TripWorkspace({
  initialTrip,
  initialStops,
  initialSubLocations = [],
  subLocationsMigrationWarning = '',
  initialLegs,
  initialMembers,
  initialExpenses,
  initialShares,
  initialAiData = null,
  userId,
  initialTab = 'overview',
}) {
  const router = useRouter();
  const toast = useToast();

  const [trip, setTrip] = useState(initialTrip);
  const [prevInitialTrip, setPrevInitialTrip] = useState(initialTrip);
  const [stops, setStops] = useState(initialStops);
  const [prevInitialStops, setPrevInitialStops] = useState(initialStops);
  const [subLocations, setSubLocations] = useState(initialSubLocations);
  const [prevInitialSubLocations, setPrevInitialSubLocations] = useState(initialSubLocations);
  const [legs, setLegs] = useState(initialLegs);
  const [prevInitialLegs, setPrevInitialLegs] = useState(initialLegs);
  const [members, setMembers] = useState(initialMembers);
  const [prevInitialMembers, setPrevInitialMembers] = useState(initialMembers);
  const [expenses, setExpenses] = useState(initialExpenses);
  const [prevInitialExpenses, setPrevInitialExpenses] = useState(initialExpenses);
  const [shares, setShares] = useState(initialShares);
  const [prevInitialShares, setPrevInitialShares] = useState(initialShares);

  if (prevInitialTrip !== initialTrip) {
    setPrevInitialTrip(initialTrip);
    setTrip(initialTrip);
  }
  if (prevInitialStops !== initialStops) {
    setPrevInitialStops(initialStops);
    setStops(initialStops);
  }
  if (prevInitialSubLocations !== initialSubLocations) {
    setPrevInitialSubLocations(initialSubLocations);
    setSubLocations(initialSubLocations);
  }
  if (prevInitialLegs !== initialLegs) {
    setPrevInitialLegs(initialLegs);
    setLegs(initialLegs);
  }
  if (prevInitialMembers !== initialMembers) {
    setPrevInitialMembers(initialMembers);
    setMembers(initialMembers);
  }
  if (prevInitialExpenses !== initialExpenses) {
    setPrevInitialExpenses(initialExpenses);
    setExpenses(initialExpenses);
  }
  if (prevInitialShares !== initialShares) {
    setPrevInitialShares(initialShares);
    setShares(initialShares);
  }

  const [activeTab, setActiveTab] = useState(() => normalizeWorkspaceTab(initialTab));
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [pendingLocationFilter, setPendingLocationFilter] = useState('all');

  // Budget Modal
  const [showBudgetModal, setShowBudgetModal] = useState(false);
  const [budgetInput, setBudgetInput] = useState('');
  const [savingBudget, setSavingBudget] = useState(false);
  const [budgetError, setBudgetError] = useState('');

  // Edit Trip Details Modal
  const [showEditTripModal, setShowEditTripModal] = useState(false);
  const [editTitle, setEditTitle] = useState('');
  const [editOrigin, setEditOrigin] = useState('');
  const [editDestination, setEditDestination] = useState('');
  const [editStartDate, setEditStartDate] = useState('');
  const [editEndDate, setEditEndDate] = useState('');
  const [editCurrency, setEditCurrency] = useState('INR');
  const [editDescription, setEditDescription] = useState('');
  const [savingTrip, setSavingTrip] = useState(false);
  const [editTripError, setEditTripError] = useState('');

  function selectTab(nextTab) {
    const normalized = normalizeWorkspaceTab(nextTab);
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

  function handleSyncWorkspace() {
    setRefreshing(true);
    router.refresh();
    toast.info('Synced latest trip data');
    setTimeout(() => setRefreshing(false), 700);
  }

  const activeMembers = useMemo(
    () => members.filter((m) => !m.left_at),
    [members]
  );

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

  const hasBudget = Number.isInteger(trip.budget_paise) && trip.budget_paise > 0;
  const remainingBudgetPaise = hasBudget ? trip.budget_paise - totalSpendPaise : null;
  const isOverBudget = hasBudget && remainingBudgetPaise < 0;

  const heroPhoto = getDestinationImage(
    trip.destination || trip.origin || trip.title,
    0
  );

  async function handleCopyInvite() {
    if (!trip?.invite_code) return;
    try {
      await navigator.clipboard.writeText(trip.invite_code);
      setCopiedCode(true);
      toast.success('Invite code copied', `Share ${trip.invite_code} with your group.`);
      setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      toast.error('Could not copy invite code');
    }
  }

  async function handleCopyInviteLink() {
    if (!trip?.invite_code || typeof window === 'undefined') return;
    const link = `${window.location.origin}/trips?join=${encodeURIComponent(trip.invite_code)}`;
    try {
      await navigator.clipboard.writeText(link);
      setCopiedLink(true);
      toast.success('Invite link copied', link);
      setTimeout(() => setCopiedLink(false), 1800);
    } catch {
      toast.error('Could not copy invite link');
    }
  }

  function openBudgetModal() {
    setBudgetInput(hasBudget ? paiseToAmountString(trip.budget_paise) : '');
    setBudgetError('');
    setShowBudgetModal(true);
  }

  function openEditTripModal() {
    setEditTitle(trip.title || '');
    setEditOrigin(trip.origin || '');
    setEditDestination(trip.destination || '');
    setEditStartDate(trip.start_date || '');
    setEditEndDate(trip.end_date || '');
    setEditCurrency(trip.currency || 'INR');
    setEditDescription(trip.description || '');
    setEditTripError('');
    setShowEditTripModal(true);
  }

  async function handleSaveBudget(e) {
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

    setSavingBudget(true);
    try {
      const supabase = createClient();
      const updated = await updateTripBudget(
        supabase,
        trip.id,
        nextBudgetPaise,
        trip.updated_at || null
      );
      setTrip((prev) => ({
        ...prev,
        budget_paise: updated.budget_paise,
        updated_at: updated.updated_at,
      }));
      setShowBudgetModal(false);
      toast.success(
        nextBudgetPaise ? 'Trip budget saved' : 'Trip budget cleared',
        nextBudgetPaise ? formatPaise(nextBudgetPaise, trip.currency) : ''
      );
      router.refresh();
    } catch (err) {
      if (err?.code === 'CONCURRENT_MODIFICATION') {
        router.refresh();
      }
      setBudgetError(err?.message || 'Could not update budget.');
    } finally {
      setSavingBudget(false);
    }
  }

  async function handleSaveTripDetails(e) {
    e.preventDefault();
    setEditTripError('');
    if (!editTitle.trim()) {
      setEditTripError('Trip title is required.');
      return;
    }
    if (editStartDate && editEndDate && editEndDate < editStartDate) {
      setEditTripError('End date must be on or after start date.');
      return;
    }

    setSavingTrip(true);
    try {
      const supabase = createClient();
      const updated = await updateTripDetails(supabase, trip.id, {
        title: editTitle,
        origin: editOrigin,
        destination: editDestination,
        startDate: editStartDate || null,
        endDate: editEndDate || null,
        currency: editCurrency,
        description: editDescription,
        expectedUpdatedAt: trip.updated_at || null,
      });
      setTrip(updated);
      setShowEditTripModal(false);
      toast.success('Trip details updated', updated.title);
      router.refresh();
    } catch (err) {
      if (err?.code === 'CONCURRENT_MODIFICATION') {
        router.refresh();
      }
      setEditTripError(err?.message || 'Could not update trip details.');
    } finally {
      setSavingTrip(false);
    }
  }

  const navItems = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    {
      id: 'itinerary',
      label: 'Itinerary',
      count: stops.length,
      icon: Route,
    },
    {
      id: 'expenses',
      label: 'Expenses',
      count: expenses.length,
      icon: Receipt,
    },
    { id: 'balances', label: 'Balances', icon: ArrowRightLeft },
    { id: 'insights', label: 'Insights', icon: BarChart2 },
    { id: 'wrapped', label: 'Trip Wrapped', icon: Award },
    {
      id: 'members',
      label: 'Members',
      count: activeMembers.length,
      icon: Users,
    },
  ];

  return (
    <div className="space-y-6">
      {/* Top Breadcrumb Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/trips"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-[#5A635E] transition hover:text-[#173D32]"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to All Trips
        </Link>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleSyncWorkspace}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#DFD8C8] bg-white px-3 py-1.5 text-xs font-semibold text-[#5A635E] transition hover:bg-[#FCFBF7] hover:text-[#173D32]"
            title="Pull latest changes from other trip members"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            Sync
          </button>
          {isAdmin && (
            <>
              <button
                type="button"
                onClick={openEditTripModal}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#DFD8C8] bg-white px-3 py-1.5 text-xs font-semibold text-[#252B28] transition hover:bg-[#FCFBF7]"
              >
                <Settings2 className="h-3.5 w-3.5 text-[#173D32]" />
                Edit Trip
              </button>
              <button
                type="button"
                onClick={openBudgetModal}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#DFD8C8] bg-white px-3 py-1.5 text-xs font-semibold text-[#252B28] transition hover:bg-[#FCFBF7]"
              >
                <Pencil className="h-3.5 w-3.5 text-[#173D32]" />
                {hasBudget ? 'Edit Budget' : 'Set Budget'}
              </button>
            </>
          )}
          <button
            type="button"
            onClick={handleCopyInvite}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#DFD8C8] bg-white px-3 py-1.5 text-xs font-semibold text-[#252B28] transition hover:bg-[#FCFBF7]"
          >
            {copiedCode ? (
              <>
                <Check className="h-3.5 w-3.5 text-[#173D32]" />
                Copied {trip.invite_code}
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5 text-[#7A837E]" />
                Invite: {trip.invite_code}
              </>
            )}
          </button>
          <button
            type="button"
            onClick={handleCopyInviteLink}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#DFD8C8] bg-white px-3 py-1.5 text-xs font-semibold text-[#173D32] transition hover:bg-[#FCFBF7]"
            title="Copy shareable invite link"
          >
            {copiedLink ? <Check className="h-3.5 w-3.5" /> : <Link2 className="h-3.5 w-3.5" />}
            {copiedLink ? 'Link Copied' : 'Invite Link'}
          </button>
        </div>
      </div>

      {/* Top Cover Banner */}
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
                {(trip.origin || trip.destination) && (
                  <span className="inline-flex items-center gap-1.5 rounded-md bg-black/30 px-2.5 py-1 backdrop-blur-xs">
                    <MapPin className="h-3.5 w-3.5 text-[#EBA77E]" />
                    <span>{trip.origin || 'Origin'}</span>
                    <ArrowRight className="h-3 w-3 opacity-75" />
                    <span>{trip.destination || 'Destination'}</span>
                  </span>
                )}
                <span className="inline-flex items-center gap-1.5 rounded-md bg-black/30 px-2.5 py-1 backdrop-blur-xs">
                  <Calendar className="h-3.5 w-3.5 text-[#EBA77E]" />
                  {formatCalendarDateRange(trip.start_date, trip.end_date)}
                </span>
                <span className="rounded-md bg-black/30 px-2.5 py-1 font-mono text-[11px] backdrop-blur-xs">
                  {trip.currency} ({getCurrencySymbol(trip.currency)})
                </span>
              </div>

              <h1 className="font-editorial mt-3 text-3xl leading-tight tracking-tight text-white sm:text-4xl">
                {trip.title}
              </h1>

              {trip.description && (
                <p className="mt-1.5 line-clamp-2 text-sm text-[#D5E4D4]/90">
                  {trip.description}
                </p>
              )}
            </div>

            {/* Member Avatars & Invite Trigger */}
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex -space-x-2">
                {activeMembers.slice(0, 5).map((member) => {
                  const display =
                    member.profile?.full_name?.trim() ||
                    member.profile?.email?.split('@')[0] ||
                    'M';
                  return (
                    <span
                      key={member.id}
                      title={display}
                      className="flex h-9 w-9 items-center justify-center rounded-full border-2 border-[#173D32] bg-[#D5E4D4] text-xs font-bold text-[#173D32]"
                    >
                      {display.slice(0, 2).toUpperCase()}
                    </span>
                  );
                })}
                {activeMembers.length > 5 && (
                  <span className="flex h-9 w-9 items-center justify-center rounded-full border-2 border-[#173D32] bg-[#255546] text-xs font-semibold text-white">
                    +{activeMembers.length - 5}
                  </span>
                )}
              </div>

              <button
                type="button"
                onClick={handleCopyInvite}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#EBA77E] px-3.5 py-2 text-xs font-semibold text-[#1E2421] transition hover:bg-[#E49668]"
              >
                {copiedCode ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                {copiedCode ? 'Copied Code' : 'Invite Travelers'}
              </button>
            </div>
          </div>
        </DestinationImage>
      </section>

      {/* 4 Workspace Summary Cards */}
      <section className="grid grid-cols-2 gap-3.5 lg:grid-cols-4 lg:gap-4">
        <div className="rounded-2xl border border-[#E4DED0] bg-white p-4 shadow-[0_2px_10px_rgba(23,61,50,0.03)] sm:p-5">
          <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-[#5A635E]">
            <span>Total Expenditure</span>
            <Receipt className="h-4 w-4 text-[#173D32]" />
          </div>
          <p className="mt-2 font-editorial text-2xl text-[#252B28] tabular-nums sm:text-3xl">
            {formatPaise(totalSpendPaise, trip.currency)}
          </p>
          <p className="mt-1 text-xs text-[#5A635E]">
            {expenses.length} logged {expenses.length === 1 ? 'expense' : 'expenses'}
          </p>
        </div>

        <div className="rounded-2xl border border-[#E4DED0] bg-white p-4 shadow-[0_2px_10px_rgba(23,61,50,0.03)] sm:p-5">
          <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-[#5A635E]">
            <span>{isOverBudget ? 'Over Budget' : 'Remaining Budget'}</span>
            <Wallet className={`h-4 w-4 ${isOverBudget ? 'text-[#B43F2B]' : 'text-[#173D32]'}`} />
          </div>
          {hasBudget ? (
            <>
              <p
                className={`mt-2 font-editorial text-2xl tabular-nums sm:text-3xl ${
                  isOverBudget ? 'text-[#B43F2B]' : 'text-[#173D32]'
                }`}
              >
                {formatPaise(Math.abs(remainingBudgetPaise), trip.currency)}
              </p>
              <p className="mt-1 text-xs text-[#5A635E] tabular-nums">
                of {formatPaise(trip.budget_paise, trip.currency)} cap
              </p>
            </>
          ) : (
            <>
              <p className="mt-2 font-editorial text-2xl text-[#7A837E] sm:text-3xl">Not set</p>
              <div className="mt-1 text-xs text-[#5A635E]">
                {isAdmin ? (
                  <button
                    type="button"
                    onClick={openBudgetModal}
                    className="font-semibold text-[#173D32] hover:underline"
                  >
                    + Set trip budget
                  </button>
                ) : (
                  'No budget cap set'
                )}
              </div>
            </>
          )}
        </div>

        <div className="rounded-2xl border border-[#E4DED0] bg-white p-4 shadow-[0_2px_10px_rgba(23,61,50,0.03)] sm:p-5">
          <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-[#5A635E]">
            <span>Members</span>
            <Users className="h-4 w-4 text-[#C76C41]" />
          </div>
          <p className="mt-2 font-editorial text-2xl text-[#252B28] tabular-nums sm:text-3xl">
            {activeMembers.length}
          </p>
          <p className="mt-1 text-xs text-[#5A635E]">
            Active {activeMembers.length === 1 ? 'traveler' : 'travelers'}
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
            {subLocations.length} nested {subLocations.length === 1 ? 'place' : 'places'} ·{' '}
            {legs.length} {legs.length === 1 ? 'leg' : 'legs'}
          </p>
        </div>
      </section>

      {/* Mobile / Tablet Compact Navigation Strip */}
      <nav
        aria-label="Trip sections"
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
              {typeof item.count === 'number' && (
                <span
                  className={`rounded-md px-1.5 py-0.5 text-[10px] ${
                    isActive ? 'bg-white/15 text-white' : 'bg-[#EFECE3] text-[#5A635E]'
                  }`}
                >
                  {item.count}
                </span>
              )}
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => selectTab('ai')}
          className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
            activeTab === 'ai'
              ? 'bg-[#173D32] text-white'
              : 'text-[#5A635E] hover:bg-[#F7F4EC] hover:text-[#252B28]'
          }`}
        >
          <Sparkles className="h-3.5 w-3.5" />
          <span>AI Planner</span>
        </button>
      </nav>

      {/* Desktop Sidebar + Workspace Content */}
      <div className="grid grid-cols-1 gap-7 lg:grid-cols-[240px_minmax(0,1fr)]">
        <aside className="hidden lg:block">
          <nav
            aria-label="Trip workspace navigation"
            className="sticky top-24 space-y-1.5 rounded-2xl border border-[#E4DED0] bg-white p-3 shadow-[0_2px_10px_rgba(23,61,50,0.03)]"
          >
            <p className="px-3 pt-1 pb-1.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-[#7A837E]">
              Workspace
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

            <div className="my-2 border-t border-[#EFECE3] pt-2">
              <p className="px-3 pb-1.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-[#7A837E]">
                Co-Pilot
              </p>
              <button
                type="button"
                onClick={() => selectTab('ai')}
                className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-medium transition ${
                  activeTab === 'ai'
                    ? 'bg-[#173D32] text-white shadow-2xs'
                    : 'text-[#5A635E] hover:bg-[#F7F4EC] hover:text-[#252B28]'
                }`}
              >
                <Sparkles className="h-4 w-4 shrink-0" />
                <span>AI Assistant</span>
              </button>
            </div>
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
              currentUserId={userId}
              isAdmin={isAdmin}
              onOpenBudgetModal={openBudgetModal}
              onNavigateTab={(tab) => selectTab(tab)}
              onFilterExpensesByLocation={handleFilterExpensesByLocation}
            />
          )}

          {activeTab === 'itinerary' && (
            <RoutePlanner
              initialTrip={trip}
              initialStops={stops}
              initialSubLocations={subLocations}
              subLocationsMigrationWarning={subLocationsMigrationWarning}
              initialLegs={legs}
              expenses={expenses}
              userId={userId}
              embedded
              onStopsUpdated={(nextStops, nextLegs) => {
                setStops(nextStops);
                setLegs(nextLegs);
                router.refresh();
              }}
              onSubLocationsUpdated={(nextSubLocations) => {
                setSubLocations(nextSubLocations);
                router.refresh();
              }}
            />
          )}

          {activeTab === 'expenses' && (
            <ExpenseTracker
              trip={trip}
              members={members}
              stops={stops}
              legs={legs}
              expenses={expenses}
              shares={shares}
              currentUserId={userId}
              isAdmin={isAdmin}
              initialLocationFilter={pendingLocationFilter}
              onLocationFilterConsumed={clearPendingLocationFilter}
              onOpenBudgetModal={openBudgetModal}
              onOpenInsights={() => selectTab('insights')}
              onExpensesUpdated={(nextExpenses, nextShares) => {
                setExpenses(nextExpenses);
                setShares(nextShares);
                router.refresh();
              }}
            />
          )}

          {activeTab === 'balances' && (
            <SettlementPlanPanel
              trip={trip}
              members={members}
              expenses={expenses}
              shares={shares}
              currentUserId={userId}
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
              currentUserId={userId}
              isAdmin={isAdmin}
              onOpenBudgetModal={openBudgetModal}
              onNavigateTab={(tab) => selectTab(tab)}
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
              onNavigateTab={(tab) => selectTab(tab)}
            />
          )}

          {activeTab === 'ai' && (
            <AiTravelAssistant
              trip={trip}
              stops={stops}
              subLocations={subLocations}
              legs={legs}
              members={members}
              userId={userId}
              initialAiData={initialAiData}
              onRouteUpdated={(nextStops, nextLegs) => {
                setStops(nextStops);
                setLegs(nextLegs);
                router.refresh();
              }}
              onSubLocationsUpdated={(nextSubLocations) => {
                setSubLocations(nextSubLocations);
                router.refresh();
              }}
              onViewRoute={() => selectTab('itinerary')}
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
      </div>

      {/* Budget Update Modal */}
      {showBudgetModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#10261F]/55 p-4 backdrop-blur-xs">
          <form
            onSubmit={handleSaveBudget}
            className="w-full max-w-md rounded-2xl border border-[#E4DED0] bg-white p-6 shadow-2xl"
          >
            <div className="mb-4 flex items-start justify-between gap-3 border-b border-[#EFECE3] pb-3.5">
              <div>
                <h2 className="font-editorial text-2xl text-[#252B28]">Trip Budget</h2>
                <p className="mt-0.5 text-xs text-[#5A635E]">
                  Track group spending against a shared cap ({trip.currency}). Leave blank to clear.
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
                Budget Amount ({getCurrencySymbol(trip.currency)})
              </label>
              <input
                type="text"
                inputMode="decimal"
                value={budgetInput}
                onChange={(e) => setBudgetInput(e.target.value)}
                placeholder={`e.g., ${getCurrencySymbol(trip.currency)} 45000`}
                className="w-full rounded-xl border border-[#DFD8C8] bg-[#FCFBF7] px-4 py-2.5 text-sm text-[#252B28] tabular-nums outline-none focus:border-[#173D32] focus:bg-white focus:ring-2 focus:ring-[#173D32]/15"
              />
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
                disabled={savingBudget}
                className="inline-flex items-center gap-2 rounded-xl bg-[#173D32] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#112E26] disabled:opacity-60"
              >
                {savingBudget && <Loader2 className="h-4 w-4 animate-spin" />}
                Save Budget
              </button>
            </div>
          </form>
        </div>
      )}
      {/* Edit Trip Details Modal */}
      {showEditTripModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#10261F]/55 p-4 backdrop-blur-xs">
          <form
            onSubmit={handleSaveTripDetails}
            className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-[#E4DED0] bg-white p-6 shadow-2xl"
          >
            <div className="mb-4 flex items-start justify-between gap-3 border-b border-[#EFECE3] pb-3.5">
              <div>
                <h2 className="font-editorial text-2xl text-[#252B28]">Edit Trip Details</h2>
                <p className="mt-0.5 text-xs text-[#5A635E]">
                  Update shared trip metadata visible to all group members.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowEditTripModal(false)}
                className="rounded-lg p-1.5 text-[#5A635E] hover:bg-[#F7F4EC]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {editTripError && (
              <div className="mb-4 rounded-xl border border-[#B43F2B]/25 bg-[#FFF7F5] px-3.5 py-2.5 text-xs text-[#8F2D1D]">
                {editTripError}
              </div>
            )}

            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-[#5A635E]">
                  Trip Title *
                </label>
                <input
                  type="text"
                  required
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  className="w-full rounded-xl border border-[#DFD8C8] bg-[#FCFBF7] px-3.5 py-2 text-sm text-[#252B28] outline-none focus:border-[#173D32] focus:bg-white"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-[#5A635E]">
                  Origin
                </label>
                <input
                  type="text"
                  value={editOrigin}
                  onChange={(e) => setEditOrigin(e.target.value)}
                  placeholder="Starting city"
                  className="w-full rounded-xl border border-[#DFD8C8] bg-[#FCFBF7] px-3.5 py-2 text-sm text-[#252B28] outline-none focus:border-[#173D32] focus:bg-white"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-[#5A635E]">
                  Primary Destination
                </label>
                <input
                  type="text"
                  value={editDestination}
                  onChange={(e) => setEditDestination(e.target.value)}
                  placeholder="Destination city"
                  className="w-full rounded-xl border border-[#DFD8C8] bg-[#FCFBF7] px-3.5 py-2 text-sm text-[#252B28] outline-none focus:border-[#173D32] focus:bg-white"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-[#5A635E]">
                  Start Date
                </label>
                <input
                  type="date"
                  value={editStartDate}
                  onChange={(e) => setEditStartDate(e.target.value)}
                  className="w-full rounded-xl border border-[#DFD8C8] bg-[#FCFBF7] px-3.5 py-2 text-sm text-[#252B28] outline-none focus:border-[#173D32] focus:bg-white"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-[#5A635E]">
                  End Date
                </label>
                <input
                  type="date"
                  value={editEndDate}
                  onChange={(e) => setEditEndDate(e.target.value)}
                  className="w-full rounded-xl border border-[#DFD8C8] bg-[#FCFBF7] px-3.5 py-2 text-sm text-[#252B28] outline-none focus:border-[#173D32] focus:bg-white"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-[#5A635E]">
                  Currency
                </label>
                <select
                  value={editCurrency}
                  onChange={(e) => setEditCurrency(e.target.value)}
                  className="w-full rounded-xl border border-[#DFD8C8] bg-[#FCFBF7] px-3.5 py-2 text-sm text-[#252B28] outline-none focus:border-[#173D32] focus:bg-white"
                >
                  {SUPPORTED_CURRENCIES.map((opt) => (
                    <option key={opt.code} value={opt.code}>
                      {opt.name} ({opt.symbol})
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-[#5A635E]">
                  Description
                </label>
                <textarea
                  rows={2}
                  value={editDescription}
                  onChange={(e) => setEditDescription(e.target.value)}
                  placeholder="Optional overview, trip goals, or booking notes..."
                  className="w-full rounded-xl border border-[#DFD8C8] bg-[#FCFBF7] px-3.5 py-2 text-sm text-[#252B28] outline-none focus:border-[#173D32] focus:bg-white"
                />
              </div>
            </div>

            <div className="mt-5 flex items-center justify-end gap-2.5 border-t border-[#EFECE3] pt-4">
              <button
                type="button"
                onClick={() => setShowEditTripModal(false)}
                className="rounded-xl border border-[#DFD8C8] px-4 py-2 text-sm font-medium text-[#5A635E] hover:bg-[#F7F4EC]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingTrip}
                className="inline-flex items-center gap-2 rounded-xl bg-[#173D32] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#112E26] disabled:opacity-60"
              >
                {savingTrip && <Loader2 className="h-4 w-4 animate-spin" />}
                Save Changes
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
