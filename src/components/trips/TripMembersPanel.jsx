'use client';

import { useState } from 'react';
import {
  Check,
  Copy,
  Link2,
  RotateCcw,
  Shield,
  UserCheck,
  UserMinus,
  Users,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { formatIsoDateTime } from '@/lib/dates/formatDate';
import { useIsClient } from '@/hooks/useIsClient';
import { useToast } from '@/components/ui/ToastProvider';
import {
  fetchTripMembers,
  markTripMemberLeft,
  reactivateTripMember,
  updateTripMemberRole,
} from '@/lib/supabase/expenses';

function toLocalDateTimeInput(date = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours()
  )}:${pad(date.getMinutes())}`;
}

export default function TripMembersPanel({
  trip,
  members = [],
  currentUserId,
  isAdmin = false,
  onMembersUpdated,
  readOnlyDemo = false,
}) {
  const isClient = useIsClient();
  const toast = useToast();
  const formatTimestamp = (isoString) =>
    isoString
      ? formatIsoDateTime(isoString, {
          timeZone: isClient ? undefined : 'UTC',
          includeYear: true,
        })
      : 'Active';
  const [copied, setCopied] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [busyId, setBusyId] = useState(null);
  const [leavingMemberId, setLeavingMemberId] = useState(null);
  const [leaveDateLocal, setLeaveDateLocal] = useState('');
  const [error, setError] = useState('');

  const activeCount = members.filter((m) => !m.left_at).length;
  const exitedCount = members.length - activeCount;

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(trip.invite_code);
      setCopied(true);
      toast.success('Invite code copied', trip.invite_code);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      toast.error('Could not copy invite code');
    }
  }

  async function handleCopyInviteLink() {
    if (typeof window === 'undefined') return;
    const link = `${window.location.origin}/trips?join=${encodeURIComponent(trip.invite_code)}`;
    try {
      await navigator.clipboard.writeText(link);
      setCopiedLink(true);
      toast.success('Shareable invite link copied', link);
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      toast.error('Could not copy invite link');
    }
  }

  async function refreshMembers() {
    const supabase = createClient();
    const fresh = await fetchTripMembers(supabase, trip.id);
    onMembersUpdated(fresh);
  }

  async function handleToggleRole(member) {
    if (readOnlyDemo) return;
    setError('');
    setBusyId(member.id);
    try {
      const supabase = createClient();
      const nextRole = member.role === 'admin' ? 'member' : 'admin';
      await updateTripMemberRole(supabase, member.id, nextRole);
      await refreshMembers();
      toast.success('Member role updated', `Changed to ${nextRole}`);
    } catch (err) {
      setError(err?.message || 'Could not update member role.');
    } finally {
      setBusyId(null);
    }
  }

  function startMarkLeft(member) {
    setError('');
    setLeavingMemberId(member.id);
    setLeaveDateLocal(toLocalDateTimeInput(new Date()));
  }

  async function confirmMarkLeft(member) {
    if (readOnlyDemo) return;
    setError('');
    const chosenDate = leaveDateLocal ? new Date(leaveDateLocal) : new Date();
    if (Number.isNaN(chosenDate.getTime())) {
      setError('Please enter a valid exit date and time.');
      return;
    }
    if (member.joined_at && chosenDate.getTime() < new Date(member.joined_at).getTime()) {
      setError('Exit timestamp cannot be earlier than the member’s join timestamp.');
      return;
    }

    setBusyId(member.id);
    try {
      const supabase = createClient();
      await markTripMemberLeft(supabase, member.id, chosenDate.toISOString());
      await refreshMembers();
      setLeavingMemberId(null);
      toast.info(
        'Member marked as left',
        'Historical expense shares remain unchanged; future expenses exclude them automatically.'
      );
    } catch (err) {
      setError(err?.message || 'Could not update member status.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleReactivate(member) {
    if (readOnlyDemo) return;
    setError('');
    setBusyId(member.id);
    try {
      const supabase = createClient();
      await reactivateTripMember(supabase, member.id);
      await refreshMembers();
      toast.success('Member reactivated');
    } catch (err) {
      setError(err?.message || 'Could not reactivate member.');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 rounded-2xl border border-[#E4DED0] bg-white p-5 shadow-[0_2px_10px_rgba(23,61,50,0.03)] sm:flex-row sm:items-center sm:justify-between sm:p-6">
        <div>
          <h2 className="font-editorial text-2xl text-[#252B28]">
            Invite Friends to {trip.title}
          </h2>
          <p className="mt-1 text-xs text-[#5A635E]">
            Share the invitation code or direct link so friends can join with one click. Join and
            leave timestamps automatically determine expense split eligibility while keeping past
            shares immutable.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-[#173D32] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#112E26]"
          >
            {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
            {copied ? `Copied ${trip.invite_code}` : `Code: ${trip.invite_code}`}
          </button>

          {!readOnlyDemo && (
            <button
              type="button"
              onClick={handleCopyInviteLink}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-[#DFD8C8] bg-[#FCFBF7] px-3.5 py-2.5 text-xs font-semibold text-[#252B28] transition hover:bg-[#EFECE3]"
            >
              {copiedLink ? (
                <Check className="h-3.5 w-3.5 text-[#173D32]" />
              ) : (
                <Link2 className="h-3.5 w-3.5 text-[#173D32]" />
              )}
              {copiedLink ? 'Link Copied' : 'Copy Invite Link'}
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-[#B43F2B]/25 bg-[#FFF7F5] px-4 py-3 text-sm text-[#8F2D1D]">
          {error}
        </div>
      )}

      <div className="rounded-2xl border border-[#E4DED0] bg-white p-5 shadow-[0_2px_10px_rgba(23,61,50,0.03)] sm:p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-[#EFECE3] pb-3.5">
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 text-[#173D32]" />
            <h3 className="font-editorial text-xl text-[#252B28]">
              Trip Roster ({members.length})
            </h3>
          </div>
          <div className="flex items-center gap-2 text-xs">
            <span className="rounded-md bg-[#EEF6EE] px-2 py-0.5 font-semibold text-[#173D32]">
              {activeCount} active
            </span>
            {exitedCount > 0 && (
              <span className="rounded-md bg-[#FDF1EA] px-2 py-0.5 font-semibold text-[#8F431F]">
                {exitedCount} left early
              </span>
            )}
          </div>
        </div>

        <div className="divide-y divide-[#EFECE3]">
          {members.map((member) => {
            const name =
              member.profile?.full_name?.trim() ||
              member.profile?.email?.split('@')[0] ||
              'Member';
            const isActive = !member.left_at;
            const isSelf = member.user_id === currentUserId;
            const isEditingExit = leavingMemberId === member.id;

            return (
              <div key={member.id} className="py-3.5 first:pt-0 last:pb-0">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex items-center gap-3">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#D5E4D4] text-xs font-bold text-[#173D32]">
                      {name.slice(0, 2).toUpperCase()}
                    </span>
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-[#252B28]">
                          {name}{' '}
                          {isSelf && (
                            <span className="text-xs font-normal text-[#5A635E]">(You)</span>
                          )}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                            member.role === 'admin'
                              ? 'bg-[#D5E4D4] text-[#173D32]'
                              : 'bg-[#EFECE3] text-[#5A635E]'
                          }`}
                        >
                          {member.role === 'admin' ? (
                            <Shield className="h-3 w-3" />
                          ) : (
                            <UserCheck className="h-3 w-3" />
                          )}
                          {member.role === 'admin' ? 'Admin' : 'Member'}
                        </span>
                        {!isActive && (
                          <span className="rounded-md bg-[#FDF1EA] px-2 py-0.5 text-[11px] font-medium text-[#8F431F]">
                            Left Trip
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-xs text-[#5A635E]">
                        Joined: {formatTimestamp(member.joined_at)} · Left:{' '}
                        {member.left_at ? formatTimestamp(member.left_at) : 'Active'}
                      </p>
                    </div>
                  </div>

                  {isAdmin && !readOnlyDemo && isActive && (
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={busyId === member.id}
                        onClick={() => handleToggleRole(member)}
                        className="rounded-xl border border-[#DFD8C8] px-3 py-1.5 text-xs font-medium text-[#252B28] transition hover:bg-[#FCFBF7] disabled:opacity-50"
                      >
                        {member.role === 'admin' ? 'Demote to Member' : 'Make Admin'}
                      </button>
                      {!isSelf && (
                        <button
                          type="button"
                          disabled={busyId === member.id}
                          onClick={() =>
                            isEditingExit ? setLeavingMemberId(null) : startMarkLeft(member)
                          }
                          className="inline-flex items-center gap-1 rounded-xl border border-[#EBA77E] px-3 py-1.5 text-xs font-medium text-[#8F431F] transition hover:bg-[#FDF1EA] disabled:opacity-50"
                        >
                          <UserMinus className="h-3.5 w-3.5" />
                          {isEditingExit ? 'Cancel' : 'Mark Left'}
                        </button>
                      )}
                    </div>
                  )}

                  {isAdmin && !readOnlyDemo && !isActive && (
                    <button
                      type="button"
                      disabled={busyId === member.id}
                      onClick={() => handleReactivate(member)}
                      className="inline-flex items-center gap-1 rounded-xl border border-[#B9D1B8] bg-[#EEF6EE] px-3 py-1.5 text-xs font-semibold text-[#173D32] transition hover:bg-[#D5E4D4] disabled:opacity-50"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Reactivate
                    </button>
                  )}
                </div>

                {isEditingExit && (
                  <div className="mt-3 flex flex-wrap items-end gap-2.5 rounded-xl border border-[#EBA77E]/60 bg-[#FDF1EA]/70 p-3">
                    <div className="min-w-[200px] flex-1">
                      <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-[#8F431F]">
                        Exit Date &amp; Time
                      </label>
                      <input
                        type="datetime-local"
                        value={leaveDateLocal}
                        onChange={(e) => setLeaveDateLocal(e.target.value)}
                        className="w-full rounded-lg border border-[#EBA77E] bg-white px-2.5 py-1.5 text-xs text-[#252B28] outline-none focus:border-[#173D32]"
                      />
                    </div>
                    <button
                      type="button"
                      disabled={busyId === member.id}
                      onClick={() => confirmMarkLeft(member)}
                      className="rounded-lg bg-[#8F431F] px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-[#733518] disabled:opacity-50"
                    >
                      Confirm Exit
                    </button>
                    <p className="w-full text-[11px] text-[#5A635E]">
                      Past expense shares remain untouched. New expenses incurred after this
                      timestamp will automatically exclude {name}.
                    </p>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
