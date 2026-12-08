export const AI_PROVIDER_CATALOG = [
  {
    id: 'openai',
    name: 'OpenAI',
    shortName: 'ChatGPT / GPT',
    tagline: 'GPT models via OpenAI API',
    docsUrl: 'https://platform.openai.com/api-keys',
    envVars: ['OPENAI_API_KEY'],
    defaultModel: 'gpt-4o-mini',
    models: [
      { id: 'gpt-4o-mini', label: 'GPT-4o mini (Fast & Cost-Effective)' },
      { id: 'gpt-4o', label: 'GPT-4o (High Quality)' },
      { id: 'gpt-4.1-mini', label: 'GPT-4.1 mini' },
    ],
    badgeBg: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  {
    id: 'anthropic',
    name: 'Anthropic',
    shortName: 'Claude',
    tagline: 'Claude models via Anthropic API',
    docsUrl: 'https://console.anthropic.com/settings/keys',
    envVars: ['ANTHROPIC_API_KEY'],
    defaultModel: 'claude-3-5-haiku-latest',
    models: [
      { id: 'claude-3-5-haiku-latest', label: 'Claude 3.5 Haiku (Fast)' },
      { id: 'claude-sonnet-4-20250514', label: 'Claude Sonnet 4 (Detailed)' },
      { id: 'claude-3-7-sonnet-latest', label: 'Claude 3.7 Sonnet' },
    ],
    badgeBg: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  {
    id: 'gemini',
    name: 'Google Gemini',
    shortName: 'Gemini',
    tagline: 'Gemini models via Google AI API',
    docsUrl: 'https://aistudio.google.com/apikey',
    envVars: ['GEMINI_API_KEY'],
    defaultModel: 'gemini-3.5-flash-lite',
    models: [
      { id: 'gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash Lite (Fast JSON)' },
      { id: 'gemini-3.5-flash', label: 'Gemini 3.5 Flash (Detailed)' },
      { id: 'gemini-flash-latest', label: 'Gemini Flash Latest' },
    ],
    badgeBg: 'bg-sky-50 text-sky-700 border-sky-200',
  },
];

export const INTEREST_PRESETS = [
  'Adventure',
  'Nature',
  'Historical places',
  'Shopping',
  'Food and restaurants',
  'Photography',
  'Relaxation',
  'Budget travel',
];

export function getProviderCatalogEntry(providerId) {
  return AI_PROVIDER_CATALOG.find((p) => p.id === providerId) || null;
}

export function isValidProviderId(providerId) {
  return AI_PROVIDER_CATALOG.some((p) => p.id === providerId);
}
