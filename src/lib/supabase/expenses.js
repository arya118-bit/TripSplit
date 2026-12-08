export async function fetchTripMembers(supabase, tripId) {
  const { data, error } = await supabase
    .from('trip_members')
    .select(`
      id,
      trip_id,
      user_id,
      role,
      joined_at,
      left_at,
      profile:profiles (
        id,
        full_name,
        email,
        avatar_url,
        upi_id
      )
    `)
    .eq('trip_id', tripId)
    .order('joined_at', { ascending: true });

  if (error) throw error;
  return data || [];
}

export async function fetchTripExpensesAndShares(supabase, tripId) {
  const [expensesRes, sharesRes] = await Promise.all([
    supabase
      .from('expenses')
      .select('*')
      .eq('trip_id', tripId)
      .order('incurred_at', { ascending: false })
      .order('created_at', { ascending: false }),
    supabase
      .from('expense_shares')
      .select('*')
      .eq('trip_id', tripId)
      .order('created_at', { ascending: true }),
  ]);

  if (expensesRes.error) throw expensesRes.error;
  if (sharesRes.error) throw sharesRes.error;

  return {
    expenses: expensesRes.data || [],
    shares: sharesRes.data || [],
  };
}

function isMissingRpcSignatureError(error) {
  const code = error?.code || '';
  const msg = String(error?.message || '').toLowerCase();
  return (
    code === 'PGRST202' ||
    msg.includes('could not find the function') ||
    msg.includes('route_leg_id')
  );
}

export async function createExpenseWithShares(
  supabase,
  {
    tripId,
    title,
    amountPaise,
    paidBy,
    shares,
    category,
    splitType,
    description,
    stopId,
    routeLegId,
    incurredAt,
    isFixedCost,
    adminIncludedMemberIds,
    currency,
  }
) {
  const baseArgs = {
    p_trip_id: tripId,
    p_title: title.trim(),
    p_amount_paise: amountPaise,
    p_paid_by: paidBy,
    p_shares: shares,
    p_category: category || 'other',
    p_split_type: splitType || 'equal',
    p_description: description?.trim() || null,
    p_stop_id: stopId || null,
    p_incurred_at: incurredAt || new Date().toISOString(),
    p_is_fixed_cost: Boolean(isFixedCost),
    p_admin_included_member_ids: adminIncludedMemberIds || [],
    p_currency: currency || null,
  };

  const { data, error } = await supabase.rpc('create_expense_with_shares', {
    ...baseArgs,
    p_route_leg_id: routeLegId || null,
  });

  if (error && isMissingRpcSignatureError(error)) {
    if (routeLegId) {
      throw new Error(
        'Travel-leg linking requires running supabase/migrations/008_expense_route_leg_association.sql in your Supabase SQL Editor.'
      );
    }
    const fallbackRes = await supabase.rpc('create_expense_with_shares', baseArgs);
    if (fallbackRes.error) throw fallbackRes.error;
    return fallbackRes.data;
  }

  if (error) throw error;
  return data;
}

export async function updateExpenseWithShares(
  supabase,
  {
    expenseId,
    title,
    amountPaise,
    paidBy,
    shares,
    category,
    splitType,
    description,
    stopId,
    routeLegId,
    incurredAt,
    isFixedCost,
    adminIncludedMemberIds,
    expectedUpdatedAt = null,
  }
) {
  if (expectedUpdatedAt) {
    const { data: currentRow, error: checkError } = await supabase
      .from('expenses')
      .select('id, updated_at')
      .eq('id', expenseId)
      .maybeSingle();

    if (checkError) throw checkError;
    if (!currentRow) {
      const deletedErr = new Error(
        'This expense was deleted by another member. Refreshing your expense list.'
      );
      deletedErr.code = 'CONCURRENT_MODIFICATION';
      throw deletedErr;
    }
    if (
      currentRow.updated_at &&
      new Date(currentRow.updated_at).getTime() !== new Date(expectedUpdatedAt).getTime()
    ) {
      const conflictErr = new Error(
        'This expense was edited by another member while you had it open. Latest data has been loaded — please review and save again.'
      );
      conflictErr.code = 'CONCURRENT_MODIFICATION';
      throw conflictErr;
    }
  }

  const baseArgs = {
    p_expense_id: expenseId,
    p_title: title.trim(),
    p_amount_paise: amountPaise,
    p_paid_by: paidBy,
    p_shares: shares,
    p_category: category || 'other',
    p_split_type: splitType || 'equal',
    p_description: description?.trim() || null,
    p_stop_id: stopId || null,
    p_incurred_at: incurredAt || new Date().toISOString(),
    p_is_fixed_cost: Boolean(isFixedCost),
    p_admin_included_member_ids: adminIncludedMemberIds || [],
  };

  const { data, error } = await supabase.rpc('update_expense_with_shares', {
    ...baseArgs,
    p_route_leg_id: routeLegId || null,
  });

  if (error && isMissingRpcSignatureError(error)) {
    if (routeLegId) {
      throw new Error(
        'Travel-leg linking requires running supabase/migrations/008_expense_route_leg_association.sql in your Supabase SQL Editor.'
      );
    }
    const fallbackRes = await supabase.rpc('update_expense_with_shares', baseArgs);
    if (fallbackRes.error) throw fallbackRes.error;
    return fallbackRes.data;
  }

  if (error) throw error;
  return data;
}

export async function deleteExpenseById(supabase, expenseId) {
  const { error } = await supabase.from('expenses').delete().eq('id', expenseId);
  if (error) throw error;
}

export async function updateTripMemberRole(supabase, memberRowId, role) {
  const { data, error } = await supabase
    .from('trip_members')
    .update({ role })
    .eq('id', memberRowId)
    .select(`
      id, trip_id, user_id, role, joined_at, left_at,
      profile:profiles (id, full_name, email, avatar_url, upi_id)
    `)
    .single();

  if (error) throw error;
  return data;
}

export async function markTripMemberLeft(supabase, memberRowId, leftAtIso = new Date().toISOString()) {
  const { data, error } = await supabase
    .from('trip_members')
    .update({ left_at: leftAtIso })
    .eq('id', memberRowId)
    .select(`
      id, trip_id, user_id, role, joined_at, left_at,
      profile:profiles (id, full_name, email, avatar_url, upi_id)
    `)
    .single();

  if (error) throw error;
  return data;
}

export async function reactivateTripMember(supabase, memberRowId) {
  const { data, error } = await supabase
    .from('trip_members')
    .update({ left_at: null })
    .eq('id', memberRowId)
    .select(`
      id, trip_id, user_id, role, joined_at, left_at,
      profile:profiles (id, full_name, email, avatar_url, upi_id)
    `)
    .single();

  if (error) throw error;
  return data;
}

