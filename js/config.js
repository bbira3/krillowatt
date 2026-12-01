// Game rules and tunables. Content lives in /data; this file is the rulebook.

export const ROUND_SIZE = 7; // prompts per shift
export const PROMPT_SECONDS = 20; // timer per prompt
export const REVEAL_SECONDS = 6; // auto-advance delay after a reveal

// Daily Shift #1 falls on this local date. Shift numbers count up from here.
export const EPOCH = '2026-11-30';

// Link included in the share text. Leave empty to use the address the game is
// served from (e.g. https://<user>.github.io/krillowatt/).
export const SHARE_URL = '';

// Rarity tiers, lowest to highest. `key` is the name used in data files.
export const TIERS = [
  { key: 'milliwatt', name: 'Milliwatt', unit: 'mW', points: 10, emoji: '⬜', color: '#a9aec8', rarity: 'Common' },
  { key: 'watt', name: 'Watt', unit: 'W', points: 25, emoji: '🟦', color: '#4f9cf0', rarity: 'Uncommon' },
  { key: 'kilowatt', name: 'Kilowatt', unit: 'kW', points: 40, emoji: '🟩', color: '#3ccf74', rarity: 'Rare' },
  { key: 'megawatt', name: 'Megawatt', unit: 'MW', points: 60, emoji: '🟨', color: '#ffd23f', rarity: 'Very rare' },
  { key: 'gigawatt', name: 'Gigawatt', unit: 'GW', points: 80, emoji: '🟧', color: '#ff8a3d', rarity: 'Ultra rare' },
  { key: 'krillowatt', name: 'Krillowatt', unit: 'KrW', points: 100, emoji: '🟪', color: '#d36bff', rarity: 'Legendary' },
];

export const MISS = { key: 'miss', name: 'No power', unit: '—', points: 0, emoji: '⬛', color: '#3a3f5c', rarity: '' };

// The reveal "charges" the battery one cell at a time before announcing the tier.
export const CHARGE_STEP_MS = 150;

export const TIER_KEYS = TIERS.map((t) => t.key);
export const MAX_SCORE = ROUND_SIZE * TIERS[TIERS.length - 1].points;

export function tierInfo(index) {
  return index >= 0 && index < TIERS.length ? TIERS[index] : MISS;
}

// Results-screen titles, by minimum score.
export const RATINGS = [
  { min: 700, name: 'Krillowatt Reactor' },
  { min: 560, name: 'Chief Engineer' },
  { min: 460, name: 'Grid Operator' },
  { min: 360, name: 'Power Surge' },
  { min: 260, name: 'Steady Current' },
  { min: 160, name: 'Flickering Bulb' },
  { min: 1, name: 'Brownout' },
  { min: 0, name: 'Total Blackout' },
];

export function ratingFor(score) {
  return RATINGS.find((r) => score >= r.min) || RATINGS[RATINGS.length - 1];
}
