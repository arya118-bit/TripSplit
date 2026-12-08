const RUNTIME_GLOBAL_KEY = '__TRIPSPLIT_SUPABASE_CONFIG__';

export function setRuntimeSupabaseConfig(config) {
  if (!config || !config.url || !config.anonKey) return;
  globalThis[RUNTIME_GLOBAL_KEY] = {
    url: String(config.url).trim(),
    anonKey: String(config.anonKey).trim(),
  };
}

const PLACEHOLDER_VALUES = new Set([
  'your-supabase-project-url',
  'your-supabase-anon-key',
  'your_supabase_url',
  'your_supabase_anon_key',
]);

function pickConfiguredValue(envVal, runtimeVal) {
  const trimmedEnv = typeof envVal === 'string' ? envVal.trim() : '';
  if (trimmedEnv && !PLACEHOLDER_VALUES.has(trimmedEnv.toLowerCase())) {
    return trimmedEnv;
  }
  const trimmedRuntime = typeof runtimeVal === 'string' ? runtimeVal.trim() : '';
  if (trimmedRuntime && !PLACEHOLDER_VALUES.has(trimmedRuntime.toLowerCase())) {
    return trimmedRuntime;
  }
  return '';
}

export function getSupabaseConfig() {
  const runtime = globalThis[RUNTIME_GLOBAL_KEY];
  const rawUrl = pickConfiguredValue(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    runtime?.url
  );
  const anonKey = pickConfiguredValue(
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    runtime?.anonKey
  );

  let url = rawUrl;
  try {
    url = new URL(rawUrl).origin;
  } catch {
    url = rawUrl.replace(/\/+$/, '');
  }

  return { url, anonKey };
}

export function isSupabaseConfigured() {
  const { url, anonKey } = getSupabaseConfig();
  return Boolean(url && anonKey && /^https?:\/\//i.test(url));
}

/**
 * Inside HTTPS cross-origin iframes (such as AI Studio previews), browsers reject
 * SameSite=Lax cookies. Use SameSite=None; Secure on HTTPS origins while keeping
 * SameSite=Lax on plain HTTP localhost.
 */
export function getSupabaseCookieOptions(isHttps) {
  return isHttps
    ? { path: '/', sameSite: 'none', secure: true, partitioned: true }
    : { path: '/', sameSite: 'lax', secure: false };
}
