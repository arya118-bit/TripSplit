import { createBrowserClient } from '@supabase/ssr';
import {
  getSupabaseConfig,
  getSupabaseCookieOptions,
  isSupabaseConfigured,
} from './config';

export function createClient() {
  if (!isSupabaseConfigured()) {
    throw new Error(
      'Supabase is not configured. Please set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY.'
    );
  }
  const { url, anonKey } = getSupabaseConfig();
  const isHttps =
    typeof window !== 'undefined' && window.location?.protocol === 'https:';

  return createBrowserClient(url, anonKey, {
    cookieOptions: getSupabaseCookieOptions(isHttps),
  });
}
