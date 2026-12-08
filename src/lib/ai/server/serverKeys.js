import crypto from 'node:crypto';
import { cookies } from 'next/headers';
import { AI_PROVIDER_CATALOG, isValidProviderId } from '../providers.js';

const COOKIE_NAME = 'tripsplit_ai_user_keys';

function getEncryptionKey() {
  const secret = process.env.AI_KEY_ENCRYPTION_SECRET?.trim();
  if (!secret) return null;
  return crypto.createHash('sha256').update(secret).digest();
}

function sealPayload(obj) {
  const json = JSON.stringify(obj);
  const key = getEncryptionKey();
  if (!key) {
    return `plain.${Buffer.from(json, 'utf8').toString('base64url')}`;
  }
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(json, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `enc.${iv.toString('base64url')}.${tag.toString('base64url')}.${encrypted.toString('base64url')}`;
}

function unsealPayload(rawCookie) {
  if (!rawCookie || typeof rawCookie !== 'string') return {};
  try {
    if (rawCookie.startsWith('plain.')) {
      const b64 = rawCookie.slice(6);
      return JSON.parse(Buffer.from(b64, 'base64url').toString('utf8'));
    }
    if (rawCookie.startsWith('enc.')) {
      const key = getEncryptionKey();
      if (!key) return {};
      const [, ivB64, tagB64, dataB64] = rawCookie.split('.');
      const decipher = crypto.createDecipheriv(
        'aes-256-gcm',
        key,
        Buffer.from(ivB64, 'base64url')
      );
      decipher.setAuthTag(Buffer.from(tagB64, 'base64url'));
      const decrypted = Buffer.concat([
        decipher.update(Buffer.from(dataB64, 'base64url')),
        decipher.final(),
      ]);
      return JSON.parse(decrypted.toString('utf8'));
    }
  } catch {
    return {};
  }
  return {};
}

export async function readUserKeyStore() {
  const cookieStore = await cookies();
  const raw = cookieStore.get(COOKIE_NAME)?.value;
  const parsed = unsealPayload(raw);
  return parsed && typeof parsed === 'object' ? parsed : {};
}

export async function writeUserKeyCookie(store) {
  const cookieStore = await cookies();
  const sealed = sealPayload(store);
  cookieStore.set(COOKIE_NAME, sealed, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 60 * 60 * 24 * 30,
  });
}

export function maskApiKeyLast4(apiKey) {
  if (!apiKey || apiKey.length < 4) return '••••';
  return `••••${apiKey.slice(-4)}`;
}

export function getEnvCredentialsForProvider(providerId) {
  switch (providerId) {
    case 'openai': {
      const apiKey = process.env.OPENAI_API_KEY?.trim();
      return apiKey ? { apiKey } : null;
    }
    case 'anthropic': {
      const apiKey = process.env.ANTHROPIC_API_KEY?.trim();
      return apiKey ? { apiKey } : null;
    }
    case 'gemini': {
      const apiKey =
        process.env.GEMINI_API_KEY?.trim() || process.env.GOOGLE_GEMINI_API_KEY?.trim();
      return apiKey ? { apiKey } : null;
    }
    default:
      return null;
  }
}

/**
 * Resolves credentials on the server only. Never returns raw secrets to clients.
 */
export async function resolveProviderCredentials(providerId) {
  if (!isValidProviderId(providerId)) {
    return { configured: false, source: 'none', credentials: null };
  }

  const envCreds = getEnvCredentialsForProvider(providerId);
  if (envCreds) {
    return {
      configured: true,
      source: 'server',
      credentials: envCreds,
      keyLast4: maskApiKeyLast4(envCreds.apiKey),
    };
  }

  const userStore = await readUserKeyStore();
  const userEntry = userStore?.[providerId];

  if (userEntry?.apiKey) {
    return {
      configured: true,
      source: 'user',
      credentials: { apiKey: userEntry.apiKey },
      keyLast4: maskApiKeyLast4(userEntry.apiKey),
    };
  }

  return { configured: false, source: 'none', credentials: null };
}

export async function getProviderMetadataSummary(dbConfigs = []) {
  const userStore = await readUserKeyStore();
  const dbByProvider = new Map(dbConfigs.map((c) => [c.provider_id, c]));

  return AI_PROVIDER_CATALOG.map((provider) => {
    const envCreds = getEnvCredentialsForProvider(provider.id);
    const userEntry = userStore?.[provider.id];
    const dbMeta = dbByProvider.get(provider.id);

    const hasUserKey = Boolean(userEntry?.apiKey);
    const configured = Boolean(envCreds) || hasUserKey;
    const source = envCreds ? 'server' : hasUserKey ? 'user' : 'none';

    const validModelIds = new Set(provider.models.map((m) => m.id));
    const preferredModel = validModelIds.has(dbMeta?.preferred_model)
      ? dbMeta.preferred_model
      : provider.defaultModel;

    return {
      ...provider,
      configured,
      source,
      preferredModel,
      keyHint: envCreds
        ? maskApiKeyLast4(envCreds.apiKey)
        : hasUserKey
        ? maskApiKeyLast4(userEntry.apiKey)
        : null,
    };
  });
}
