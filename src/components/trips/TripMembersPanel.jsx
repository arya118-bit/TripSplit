'use client';

import { useState } from 'react';
import { Check, Copy, Shield, UserCheck, UserMinus, Users } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import {
  fetchTripMembers,
  markTripMemberLeft,
  updateTripMemberRole,
} from '@/lib/supabase/expenses';

function formatTimestamp(isoString) {
  if (!isoString) return 'Active';
  return new Intl.DateTimeFormat('en-IN', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(isoString));
}

export default function TripMembersPanel({
  trip,
  members = [],
  currentUserId,
  isAdmin = false,
  onMembersUpdated,
}) {
  const [copied, setCopied] = useState(false);
  const [busyId, setBusyId] = useState(null);
  const [error, setError] = useState('');

  async function handleCopy() {
    await navigator.clipboard.writeText(trip.invite_code);
    setCopied(true);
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
    } catch (err) {
      setError(err?.message || 'Could not update member status.');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-base font-bold text-slate-900">Invite Friends to {trip.title}</h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Share this code so friends can join from the Trips dashboard. Their join/leave timestamps control automatic expense eligibility.
          </p>
        </div>

        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex shrink-0 items-center gap-2 rounded-xl border border-teal-200 bg-teal-50 px-4 py-2 text-sm font-bold text-teal-800 transition hover:bg-teal-100"
        >
          {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
          {copied ? `Copied ${trip.invite_code}` : `Code: ${trip.invite_code}`}
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      <div className="rounded-2xl border border-slate-200 bg-white p-5">
        <div className="mb-4 flex items-center gap-2">
          <Users className="h-4 w-4 text-teal-600" />
          <h3 className="text-sm font-bold text-slate-900">
            Trip Roster ({members.length})
          </h3>
        </div>

        <div className="divide-y divide-slate-100">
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
                className="flex flex-col gap-3 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-slate-900">
                      {name} {isSelf && <span className="text-xs font-normal text-slate-500">(You)</span>}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                        member.role === 'admin'
                          ? 'bg-teal-50 text-teal-800'
                          : 'bg-slate-100 text-slate-700'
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
                      <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-medium text-amber-800">
                        Left Trip
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-xs text-slate-500">
                    Joined: {formatTimestamp(member.joined_at)} · Left:{' '}
                    {member.left_at ? formatTimestamp(member.left_at) : 'Active'}
                  </p>
                </div>

                {isAdmin && isActive && (
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={busyId === member.id}
                      onClick={() => handleToggleRole(member)}
                      className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
                    >
                      {member.role === 'admin' ? 'Demote to Member' : 'Make Admin'}
                    </button>
                    {!isSelf && (
                      <button
                        type="button"
                        disabled={busyId === member.id}
                        onClick={() => handleMarkLeft(member)}
                        className="inline-flex items-center gap-1 rounded-lg border border-rose-200 px-3 py-1.5 text-xs font-medium text-rose-700 transition hover:bg-rose-50 disabled:opacity-50"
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
