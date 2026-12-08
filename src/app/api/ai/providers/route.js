import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { isValidProviderId } from '@/lib/ai/providers';
import {
  getProviderMetadataSummary,
  maskApiKeyLast4,
  readUserKeyStore,
  writeUserKeyCookie,
} from '@/lib/ai/server/serverKeys';

async function loadUserDbConfigs(supabase, userId) {
  try {
    const { data, error } = await supabase
      .from('ai_provider_configs')
      .select('provider_id, preferred_model, has_user_key, key_last4')
      .eq('user_id', userId);
    if (error) return [];
    return data || [];
  } catch {
    return [];
  }
}

export async function GET() {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
    }

    const dbConfigs = await loadUserDbConfigs(supabase, user.id);
    const providers = await getProviderMetadataSummary(dbConfigs);

    return NextResponse.json({ providers });
  } catch (err) {
    return NextResponse.json(
      { error: err?.message || 'Failed to load AI provider status.' },
      { status: 500 }
    );
  }
}

export async function POST(request) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
    }

    const body = await request.json().catch(() => null);
    const providerId = body?.providerId;
    const action = body?.action || 'save';

    if (!isValidProviderId(providerId)) {
      return NextResponse.json({ error: 'Invalid AI provider.' }, { status: 400 });
    }

    const store = await readUserKeyStore();

    if (action === 'clear') {
      delete store[providerId];
      await writeUserKeyCookie(store);

      await supabase
        .from('ai_provider_configs')
        .upsert(
          {
            user_id: user.id,
            provider_id: providerId,
            has_user_key: false,
            key_last4: null,
          },
          { onConflict: 'user_id,provider_id' }
        );

      const dbConfigs = await loadUserDbConfigs(supabase, user.id);
      const providers = await getProviderMetadataSummary(dbConfigs);
      return NextResponse.json({ ok: true, providers });
    }

    const apiKey = typeof body?.apiKey === 'string' ? body.apiKey.trim() : '';
    const preferredModel =
      typeof body?.preferredModel === 'string' ? body.preferredModel.trim() : null;

    if (apiKey) {
      if (apiKey.length < 10) {
        return NextResponse.json(
          { error: 'Please enter a valid API key.' },
          { status: 400 }
        );
      }
      store[providerId] = { apiKey };
      await writeUserKeyCookie(store);
    }

    // Store ONLY non-secret metadata in Supabase
    await supabase
      .from('ai_provider_configs')
      .upsert(
        {
          user_id: user.id,
          provider_id: providerId,
          preferred_model: preferredModel,
          has_user_key: Boolean(store[providerId]?.apiKey),
          key_last4: store[providerId]?.apiKey
            ? maskApiKeyLast4(store[providerId].apiKey)
            : null,
        },
        { onConflict: 'user_id,provider_id' }
      );

    const dbConfigs = await loadUserDbConfigs(supabase, user.id);
    const providers = await getProviderMetadataSummary(dbConfigs);

    return NextResponse.json({ ok: true, providers });
  } catch (err) {
    return NextResponse.json(
      { error: err?.message || 'Could not save provider settings.' },
      { status: 500 }
    );
  }
}
