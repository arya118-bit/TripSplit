export const TRAVEL_MODES = [
  { value: 'car', label: 'Car / Cab', shortLabel: 'Car/Cab' },
  { value: 'bus', label: 'Bus', shortLabel: 'Bus' },
  { value: 'train', label: 'Train', shortLabel: 'Train' },
  { value: 'flight', label: 'Flight', shortLabel: 'Flight' },
  { value: 'bike', label: 'Bike / Two-wheeler', shortLabel: 'Bike' },
  { value: 'walk', label: 'Walking', shortLabel: 'Walk' },
];

const MODE_ALIAS_MAP = {
  cab: 'car',
  other: 'car',
};

export function normalizeTravelMode(mode) {
  if (!mode) return 'car';
  const mapped = MODE_ALIAS_MAP[mode] || mode;
  return TRAVEL_MODES.some((m) => m.value === mapped) ? mapped : 'car';
}

export function getTravelModeMeta(mode) {
  const normalized = normalizeTravelMode(mode);
  return TRAVEL_MODES.find((m) => m.value === normalized) || TRAVEL_MODES[0];
}

export const SUPPORTED_CURRENCIES = [
  { code: 'INR', symbol: '₹', name: 'Indian Rupee (INR)' },
  { code: 'USD', symbol: '$', name: 'US Dollar (USD)' },
  { code: 'EUR', symbol: '€', name: 'Euro (EUR)' },
  { code: 'GBP', symbol: '£', name: 'British Pound (GBP)' },
  { code: 'AED', symbol: 'د.إ', name: 'UAE Dirham (AED)' },
  { code: 'SGD', symbol: 'S$', name: 'Singapore Dollar (SGD)' },
  { code: 'THB', symbol: '฿', name: 'Thai Baht (THB)' },
  { code: 'JPY', symbol: '¥', name: 'Japanese Yen (JPY)' },
];

export function getCurrencySymbol(code) {
  return SUPPORTED_CURRENCIES.find((c) => c.code === code)?.symbol || code || '₹';
}
