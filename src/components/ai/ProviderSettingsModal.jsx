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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
      <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-slate-200 bg-white p-5 shadow-xl sm:p-6">
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">
              <KeyRound className="h-5 w-5 text-teal-600" />
              AI Provider API Settings
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Configure your own API key if no server environment key is set. Keys are stored only in an HttpOnly server cookie—never in browser storage or database tables.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            aria-label="Close settings"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {error && (
          <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
            {error}
          </div>
        )}

        {savedNotice && (
          <div className="mb-4 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm text-emerald-800">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" />
            <span>{savedNotice}</span>
          </div>
        )}

        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label className="mb-1.5 block text-sm font-medium text-slate-700">
              Provider
            </label>
            <select
              value={providerId}
              onChange={(e) => handleProviderSwitch(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-teal-500"
            >
              {providers.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.configured ? `Configured via ${p.source}` : 'Not configured'})
                </option>
              ))}
            </select>
          </div>

          {selected?.source === 'server' && (
            <div className="flex items-start gap-2 rounded-xl border border-teal-200 bg-teal-50 px-3.5 py-2.5 text-xs text-teal-900">
              <Shield className="mt-0.5 h-4 w-4 shrink-0 text-teal-700" />
              <span>
                An administrator server key ({selected.keyHint}) is already configured via environment variable. You can still update your preferred model below.
              </span>
            </div>
          )}

          <div>
            <label className="mb-1.5 block text-sm font-medium text-slate-700">
              Preferred Model
            </label>
            <select
              value={preferredModel}
              onChange={(e) => setPreferredModel(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-teal-500"
            >
              {(selected?.models || []).map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1.5 block text-sm font-medium text-slate-700">
              Personal API Key{' '}
              {selected?.source === 'user' && selected?.keyHint ? (
                <span className="text-xs font-semibold text-emerald-700">
                  (Current: {selected.keyHint})
                </span>
              ) : (
                <span className="text-xs font-normal text-slate-400">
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
              className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-teal-500"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
            {selected?.source === 'user' ? (
              <button
                type="button"
                disabled={saving}
                onClick={handleClearUserKey}
                className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50"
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
                className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Close
              </button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-2 rounded-xl bg-teal-600 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-700 disabled:opacity-60"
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
