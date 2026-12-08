import { createServerClient } from '@supabase/ssr';
import { cookies, headers } from 'next/headers';
import { connection } from 'next/server';
import {
  getSupabaseConfig,
  getSupabaseCookieOptions,
  isSupabaseConfigured,
} from './config';

function createUnconfiguredServerClient() {
  const err = new Error(
    'Supabase is not configured. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY.'
  );
  return {
    auth: {
      getUser: async () => ({ data: { user: null }, error: err }),
      exchangeCodeForSession: async () => ({ data: { session: null }, error: err }),
      verifyOtp: async () => ({ data: { session: null }, error: err }),
    },
  };
}

export async function createClient() {
  await connection();
  if (!isSupabaseConfigured()) {
    return createUnconfiguredServerClient();
  }
  const [cookieStore, headerStore] = await Promise.all([cookies(), headers()]);
  const { url, anonKey } = getSupabaseConfig();
  const forwardedProto = headerStore.get('x-forwarded-proto') || '';
  const originHeader = headerStore.get('origin') || '';
  const isHttps =
    forwardedProto.split(',')[0].trim() === 'https' ||
    originHeader.startsWith('https://');

  return createServerClient(url, anonKey, {
    cookieOptions: getSupabaseCookieOptions(isHttps),
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) =>
            cookieStore.set(name, value, options)
          );
        } catch {
          // Safe to ignore when called from a Server Component
        }
      },
    },
  });
}
