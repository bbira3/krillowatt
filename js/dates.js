// Local-date helpers and the deterministic Daily Shift picker.
import { EPOCH, ROUND_SIZE } from './config.js';
import { seededRandom, shuffle } from './rng.js';

const DAY_MS = 86400000;

const pad = (n) => String(n).padStart(2, '0');

// "YYYY-MM-DD" for the player's local calendar date.
export function localDateKey(date = new Date()) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function keyToUtcMs(key) {
  const [y, m, d] = key.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

// Whole days from a to b (b - a), immune to DST because it works in UTC.
export function daysBetween(aKey, bKey) {
  return Math.round((keyToUtcMs(bKey) - keyToUtcMs(aKey)) / DAY_MS);
}

export function addDays(key, n) {
  const d = new Date(keyToUtcMs(key) + n * DAY_MS);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

export function dayIndex(key) {
  return daysBetween(EPOCH, key);
}

export function shiftNumber(key) {
  return dayIndex(key) + 1;
}

export function msUntilNextLocalMidnight(now = new Date()) {
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 0, 0);
  return Math.max(0, next.getTime() - now.getTime());
}

export function formatCountdown(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${pad(Math.floor(s / 3600))}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`;
}

/**
 * Pick the Daily Shift prompt ids for a date.
 *
 * Prompts are dealt from a seeded "deck": the full set is shuffled once per
 * cycle and dealt ROUND_SIZE at a time, so no prompt repeats until the deck is
 * used up. Ids are sorted first so the order of entries in the data files never
 * matters, only the set of ids.
 */
export function dailyPromptIds(allIds, dateKey, size = ROUND_SIZE, deck = '') {
  const ids = [...new Set(allIds)].sort();
  const tag = deck ? `${deck}:` : '';
  if (ids.length <= size) return shuffle(ids, seededRandom(`krillowatt:${tag}day:${dateKey}`)).slice(0, size);
  const perCycle = Math.floor(ids.length / size);
  const day = dayIndex(dateKey);
  const cycle = Math.floor(day / perCycle);
  const slot = ((day % perCycle) + perCycle) % perCycle;
  const cards = shuffle(ids, seededRandom(`krillowatt:${tag}cycle:${cycle}`));
  return cards.slice(slot * size, slot * size + size);
}

// How many prompts per shift come from the broad pool (any engineer can answer);
// the rest are specialist prompts where people can flex their own field.
export const BROAD_PER_SHIFT = 5;

/**
 * The Daily Shift: BROAD_PER_SHIFT broad prompts plus specialist ones, each dealt
 * from its own deck, then put in a seeded order so the mix varies.
 */
export function dailyMixIds(broadIds, specialistIds, dateKey, size = ROUND_SIZE) {
  const nb = specialistIds.length ? Math.min(BROAD_PER_SHIFT, size, broadIds.length) : size;
  const picked = [...dailyPromptIds(broadIds, dateKey, nb, 'broad'), ...dailyPromptIds(specialistIds, dateKey, size - nb, 'specialist')];
  return shuffle(picked, seededRandom(`krillowatt:order:${dateKey}`));
}
