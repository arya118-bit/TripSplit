'use client';

import { useState } from 'react';
import { CheckCircle2, KeyRound, Loader2, Shield, Trash2, X } from 'lucide-react';

export default function ProviderSettingsModal({
  providers = [],
  initialProviderId = 'openai',
  onClose,
  onUpdated,
}) {
  const [providerId, setProviderId] = useState(initialProviderId);
  const selected = providers.find((p) => p.id === providerId) || providers[0];

  const [apiKey, setApiKey] = useState('');
  const [preferredModel, setPreferredModel] = useState(
    selected?.preferredModel || selected?.defaultModel || ''
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [savedNotice, setSavedNotice] = useState('');

  function handleProviderSwitch(nextId) {
    setProviderId(nextId);
    const next = providers.find((p) => p.id === nextId);
    setPreferredModel(next?.preferredModel || next?.defaultModel || '');
    setApiKey('');
    setError('');
    setSavedNotice('');
  }

  async function handleSave(e) {
    e.preventDefault();
    setError('');
    setSavedNotice('');
    setSaving(true);

    try {
      const res = await fetch('/api/ai/providers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'save',
          providerId,
          apiKey: apiKey.trim(),
          preferredModel,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || 'Could not save provider settings.');
      }
      onUpdated(data.providers || []);
      setApiKey('');
      setSavedNotice(`${selected?.name} settings saved securely in an HttpOnly server cookie.`);
    } catch (err) {
      setError(err?.message || 'Failed to save provider settings.');
    } finally {
      setSaving(false);
    }
  }

  async function handleClearUserKey() {
    setError('');
    setSavedNotice('');
    setSaving(true);

    try {
      const res = await fetch('/api/ai/providers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'clear',
          providerId,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || 'Could not clear key.');
      }
      onUpdated(data.providers || []);
      setSavedNotice(`Cleared personal key for ${selected?.name}.`);
    } catch (err) {
      setError(err?.message || 'Failed to clear personal key.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#173D32]/40 p-4 backdrop-blur-xs">
      <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-[#E4DED0] bg-white p-5 shadow-xl sm:p-6">
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 font-editorial text-xl text-[#252B28]">
              <KeyRound className="h-5 w-5 text-[#173D32]" />
              AI Provider API Settings
            </h2>
            <p className="mt-1 text-xs text-[#616A65]">
              Configure your own API key if no server environment key is set. Keys are stored only in an HttpOnly server cookie—never in browser storage or database tables.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-[#616A65] transition hover:bg-[#F7F4EC] hover:text-[#252B28]"
            aria-label="Close settings"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {error && (
          <div className="mb-4 rounded-xl border border-[#E8B7A6] bg-[#FDF1EA] px-3.5 py-2.5 text-sm text-[#8F431F]">
            {error}
          </div>
        )}

        {savedNotice && (
          <div className="mb-4 flex items-center gap-2 rounded-xl border border-[#BDD3BC] bg-[#EDF5EC] px-3.5 py-2.5 text-sm text-[#173D32]">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-[#173D32]" />
            <span>{savedNotice}</span>
          </div>
        )}

        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label className="mb-1.5 block text-sm font-medium text-[#252B28]">
              Provider
            </label>
            <select
              value={providerId}
              onChange={(e) => handleProviderSwitch(e.target.value)}
              className="w-full rounded-xl border border-[#DFD8C8] bg-[#FCFBF7] px-3.5 py-2.5 text-sm text-[#252B28] outline-none focus:border-[#173D32]"
            >
              {providers.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.configured ? `Configured via ${p.source}` : 'Not configured'})
                </option>
              ))}
            </select>
          </div>

          {selected?.source === 'server' && (
            <div className="flex items-start gap-2 rounded-xl border border-[#BDD3BC] bg-[#EDF5EC] px-3.5 py-2.5 text-xs text-[#173D32]">
              <Shield className="mt-0.5 h-4 w-4 shrink-0 text-[#173D32]" />
              <span>
                An administrator server key ({selected.keyHint}) is already configured via environment variable. You can still update your preferred model below.
              </span>
            </div>
          )}

          <div>
            <label className="mb-1.5 block text-sm font-medium text-[#252B28]">
              Preferred Model
            </label>
            <select
              value={preferredModel}
              onChange={(e) => setPreferredModel(e.target.value)}
              className="w-full rounded-xl border border-[#DFD8C8] bg-[#FCFBF7] px-3.5 py-2.5 text-sm text-[#252B28] outline-none focus:border-[#173D32]"
            >
              {(selected?.models || []).map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1.5 block text-sm font-medium text-[#252B28]">
              Personal API Key{' '}
              {selected?.source === 'user' && selected?.keyHint ? (
                <span className="text-xs font-semibold text-[#173D32]">
                  (Current: {selected.keyHint})
                </span>
              ) : (
                <span className="text-xs font-normal text-[#616A65]">
                  (optional if server key exists)
                </span>
              )}
            </label>
            <input
              type="password"
              autoComplete="off"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder={`Paste your ${selected?.name} API key`}
              className="w-full rounded-xl border border-[#DFD8C8] bg-[#FCFBF7] px-3.5 py-2.5 text-sm text-[#252B28] outline-none focus:border-[#173D32]"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#ECE6D8] pt-3">
            {selected?.source === 'user' ? (
              <button
                type="button"
                disabled={saving}
                onClick={handleClearUserKey}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#E8B7A6] px-3 py-2 text-xs font-semibold text-[#8F431F] transition hover:bg-[#FDF1EA] disabled:opacity-50"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Remove Personal Key
              </button>
            ) : (
              <span />
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl border border-[#DFD8C8] px-4 py-2 text-sm font-medium text-[#252B28] transition hover:bg-[#F7F4EC]"
              >
                Close
              </button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-2 rounded-xl bg-[#173D32] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#102B23] disabled:opacity-60"
              >
                {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                Save Settings
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
