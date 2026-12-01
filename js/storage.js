// Player progress in localStorage. Every access is wrapped so the game still
// runs (in memory only) when storage is blocked, full or unavailable.
import { TIERS } from './config.js';
import { addDays } from './dates.js';

const KEY = 'krillowatt:v1';
const KEEP_RESULTS = 120; // days of daily history to keep

const emptyCounts = () => new Array(TIERS.length + 1).fill(0); // [miss, ...tiers]

function defaults() {
  return {
    version: 1,
    settings: { sound: true, autoAdvance: true, expert: false },
    seenHelp: false,
    daily: {
      results: {}, // dateKey -> { shift, score, answers: [...] }
      progress: null, // in-progress shift for today
      lastDate: null,
      streak: 0,
      maxStreak: 0,
      played: 0,
      totalScore: 0,
      bestScore: 0,
      tierCounts: emptyCounts(),
    },
    overtime: {
      played: 0,
      totalScore: 0,
      bestScore: 0,
      tierCounts: emptyCounts(),
      recent: [], // recently used prompt ids, newest last
    },
  };
}

// Merge stored data onto defaults so older or partial saves still load.
function merge(base, extra) {
  if (!extra || typeof extra !== 'object' || Array.isArray(extra)) return base;
  for (const k of Object.keys(base)) {
    if (!(k in extra)) continue;
    const b = base[k];
    const e = extra[k];
    if (b && typeof b === 'object' && !Array.isArray(b) && e && typeof e === 'object' && !Array.isArray(e)) {
      base[k] = Object.keys(b).length ? merge(b, e) : e;
    } else if (Array.isArray(b) ? Array.isArray(e) : typeof b === typeof e || b === null) {
      base[k] = e;
    }
  }
  return base;
}

let state = defaults();
export let storageAvailable = false;

export function load() {
  try {
    const raw = window.localStorage.getItem(KEY);
    storageAvailable = true;
    if (raw) state = merge(defaults(), JSON.parse(raw));
  } catch {
    storageAvailable = false;
    state = defaults();
  }
  return state;
}

export function save() {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

export function get() {
  return state;
}

export function resetAll() {
  const settings = state.settings;
  state = defaults();
  state.settings = settings;
  state.seenHelp = true;
  save();
}

export function setSetting(name, value) {
  state.settings[name] = value;
  save();
}

export function markHelpSeen() {
  state.seenHelp = true;
  save();
}

// ---- Daily Shift ---------------------------------------------------------

export function dailyResult(dateKey) {
  return state.daily.results[dateKey] || null;
}

export function dailyProgress(dateKey) {
  const p = state.daily.progress;
  return p && p.date === dateKey ? p : null;
}

export function saveDailyProgress(progress) {
  state.daily.progress = progress;
  save();
}

// Streak still "alive" only if the last completed shift was today or yesterday.
export function currentStreak(todayKey) {
  const d = state.daily;
  if (!d.lastDate) return 0;
  return d.lastDate === todayKey || d.lastDate === addDays(todayKey, -1) ? d.streak : 0;
}

export function recordDaily(dateKey, result) {
  const d = state.daily;
  if (d.results[dateKey]) return; // one result per day
  d.results[dateKey] = result;
  d.progress = null;
  d.played += 1;
  d.totalScore += result.score;
  d.bestScore = Math.max(d.bestScore, result.score);
  for (const a of result.answers) d.tierCounts[a.tier + 1] += 1;
  if (d.lastDate && addDays(d.lastDate, 1) === dateKey) d.streak += 1;
  else if (d.lastDate !== dateKey) d.streak = 1;
  d.lastDate = dateKey;
  d.maxStreak = Math.max(d.maxStreak, d.streak);

  const keys = Object.keys(d.results).sort();
  for (const k of keys.slice(0, Math.max(0, keys.length - KEEP_RESULTS))) delete d.results[k];
  save();
}

// ---- Overtime ------------------------------------------------------------

export function recordOvertime(result) {
  const o = state.overtime;
  o.played += 1;
  o.totalScore += result.score;
  o.bestScore = Math.max(o.bestScore, result.score);
  for (const a of result.answers) o.tierCounts[a.tier + 1] += 1;
  save();
}

export function noteOvertimePrompts(ids, keep = 28) {
  const o = state.overtime;
  o.recent = [...o.recent.filter((id) => !ids.includes(id)), ...ids].slice(-keep);
  save();
}
