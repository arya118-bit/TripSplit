import heroCoastalJourney from '@/assets/images/hero_coastal_journey_1796726970687.jpg';
import destMistyHighlands from '@/assets/images/dest_misty_highlands_1796726970526.jpg';
import destHeritagePalace from '@/assets/images/dest_heritage_palace_1796726969188.jpg';
import destCoastalCove from '@/assets/images/dest_coastal_cove_1796726970840.jpg';
import destAlpineLake from '@/assets/images/dest_alpine_lake_1796726972143.jpg';

export const HERO_JOURNEY_IMAGE = heroCoastalJourney;

const DESTINATION_GALLERY = [
  { key: 'highlands', image: destMistyHighlands, alt: 'Misty emerald highlands and tea estates' },
  { key: 'heritage', image: destHeritagePalace, alt: 'Warm sandstone heritage courtyard and reflecting pool' },
  { key: 'coastal', image: destCoastalCove, alt: 'Sunlit palm-fringed coastal cove at dusk' },
  { key: 'alpine', image: destAlpineLake, alt: 'Tranquil mountain lake and wooden pier' },
];

const KEYWORD_MAP = [
  {
    keywords: ['ooty', 'munnar', 'coorg', 'kodai', 'kodaikanal', 'hill', 'mountain', 'shimla', 'manali', 'darjeeling', 'wayanad', 'valley', 'tea', 'chikmagalur'],
    index: 0,
  },
  {
    keywords: ['mysore', 'mysuru', 'jaipur', 'udaipur', 'palace', 'bangalore', 'bengaluru', 'hampi', 'delhi', 'agra', 'jodhpur', 'varanasi', 'heritage', 'fort'],
    index: 1,
  },
  {
    keywords: ['goa', 'konkan', 'gokarna', 'beach', 'coast', 'pondicherry', 'puducherry', 'varkala', 'kovalam', 'andaman', 'mumbai', 'island', 'sea', 'bay'],
    index: 2,
  },
  {
    keywords: ['lake', 'kashmir', 'ladakh', 'alleppey', 'nainital', 'udaipur', 'forest', 'kerala', 'europe', 'swiss', 'alps', 'river'],
    index: 3,
  },
];

function stableHash(str) {
  let hash = 0;
  for (let i = 0; i < str.length; i += 1) {
    hash = (hash * 31 + str.charCodeAt(i)) >>> 0;
  }
  return hash;
}

export function getDestinationImage(label = '', fallbackSeed = 0) {
  const normalized = String(label || '').toLowerCase();
  if (normalized) {
    for (const entry of KEYWORD_MAP) {
      if (entry.keywords.some((kw) => normalized.includes(kw))) {
        return DESTINATION_GALLERY[entry.index];
      }
    }
    const idx = stableHash(normalized) % DESTINATION_GALLERY.length;
    return DESTINATION_GALLERY[idx];
  }
  const safeIndex = Math.abs(Number(fallbackSeed) || 0) % DESTINATION_GALLERY.length;
  return DESTINATION_GALLERY[safeIndex];
}
