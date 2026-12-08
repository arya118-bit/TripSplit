import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';

export async function GET(request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get('code');
  const tokenHash = searchParams.get('token_hash');
  const type = searchParams.get('type');
  const upstreamError = searchParams.get('error_description') || searchParams.get('error');
  const rawNext = searchParams.get('next') ?? '/trips';
  const safeNext =
    rawNext.startsWith('/') && !rawNext.startsWith('//') ? rawNext : '/trips';

  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      return NextResponse.redirect(new URL(safeNext, origin));
    }
    const failUrl = new URL('/login', origin);
    failUrl.searchParams.set('error', error.message || 'auth_callback_failed');
    return NextResponse.redirect(failUrl);
  }

  if (tokenHash && type) {
    const supabase = await createClient();
    const { error } = await supabase.auth.verifyOtp({
      type,
      token_hash: tokenHash,
    });
    if (!error) {
      return NextResponse.redirect(new URL(safeNext, origin));
    }
    const failUrl = new URL('/login', origin);
    failUrl.searchParams.set('error', error.message || 'auth_callback_failed');
    return NextResponse.redirect(failUrl);
  }

  const failUrl = new URL('/login', origin);
  failUrl.searchParams.set('error', upstreamError || 'auth_callback_failed');
  return NextResponse.redirect(failUrl);
}
