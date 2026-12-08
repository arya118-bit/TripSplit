'use client';

import { useState } from 'react';
import { Check, Copy, Shield, UserCheck, UserMinus, Users } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { formatIsoDateTime } from '@/lib/dates/formatDate';
import { useIsClient } from '@/hooks/useIsClient';
import { useToast } from '@/components/ui/ToastProvider';
import {
  fetchTripMembers,
  markTripMemberLeft,
  updateTripMemberRole,
} from '@/lib/supabase/expenses';

export default function TripMembersPanel({
  trip,
  members = [],
  currentUserId,
  isAdmin = false,
  onMembersUpdated,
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
  const [busyId, setBusyId] = useState(null);
  const [error, setError] = useState('');

  async function handleCopy() {
    await navigator.clipboard.writeText(trip.invite_code);
    setCopied(true);
    toast.success('Invite code copied', trip.invite_code);
    setTimeout(() => setCopied(false), 1800);
  }

  async function refreshMembers() {
    const supabase = createClient();
    const fresh = await fetchTripMembers(supabase, trip.id);
    onMembersUpdated(fresh);
  }

  async function handleToggleRole(member) {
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

  async function handleMarkLeft(member) {
    setError('');
    setBusyId(member.id);
    try {
      const supabase = createClient();
      await markTripMemberLeft(supabase, member.id);
      await refreshMembers();
      toast.info('Member marked as left');
    } catch (err) {
      setError(err?.message || 'Could not update member status.');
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
            Share this code so friends can join from the Trips dashboard. Join and leave timestamps
            automatically guide expense split eligibility.
          </p>
        </div>

        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-[#173D32] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#112E26]"
        >
          {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
          {copied ? `Copied ${trip.invite_code}` : `Code: ${trip.invite_code}`}
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-[#B43F2B]/25 bg-[#FFF7F5] px-4 py-3 text-sm text-[#8F2D1D]">
          {error}
        </div>
      )}

      <div className="rounded-2xl border border-[#E4DED0] bg-white p-5 shadow-[0_2px_10px_rgba(23,61,50,0.03)] sm:p-6">
        <div className="mb-4 flex items-center gap-2 border-b border-[#EFECE3] pb-3.5">
          <Users className="h-4 w-4 text-[#173D32]" />
          <h3 className="font-editorial text-xl text-[#252B28]">
            Trip Roster ({members.length})
          </h3>
        </div>

        <div className="divide-y divide-[#EFECE3]">
          {members.map((member) => {
            const name =
              member.profile?.full_name?.trim() ||
              member.profile?.email?.split('@')[0] ||
              'Member';
            const isActive = !member.left_at;
            const isSelf = member.user_id === currentUserId;

            return (
              <div
                key={member.id}
                className="flex flex-col gap-3 py-3.5 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
              >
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

                {isAdmin && isActive && (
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
                        onClick={() => handleMarkLeft(member)}
                        className="inline-flex items-center gap-1 rounded-xl border border-[#EBA77E] px-3 py-1.5 text-xs font-medium text-[#8F431F] transition hover:bg-[#FDF1EA] disabled:opacity-50"
                      >
                        <UserMinus className="h-3.5 w-3.5" />
                        Mark Left
                      </button>
                    )}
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
