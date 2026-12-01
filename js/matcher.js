// Answer matching: normalisation, aliases, plurals, typo tolerance.
// Pure functions, no DOM, so the data validator and tests can import this too.
import { TIER_KEYS } from './config.js';
import { shuffle } from './rng.js';

const FOLD = { ß: 'ss', æ: 'ae', ø: 'o', œ: 'oe', ł: 'l', đ: 'd', ð: 'd', þ: 'th', ı: 'i' };

/**
 * Reduce text to a comparison key: lowercase ASCII letters, digits, "+" and "#"
 * (so C, C++ and C# stay different), no spaces or punctuation, no leading
 * article, no possessive "'s", and minus any per-prompt filler words such as
 * "bridge" in "suspension bridge".
 */
export function normalize(text, strip = []) {
  return normalizeWords(text, strip).join('');
}

// Same normalisation, but kept as separate words (used for phrase matching).
export function normalizeWords(text, strip = []) {
  let t = String(text ?? '')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();
  t = t.replace(/[ßæøœłđðþı]/g, (c) => FOLD[c]);
  t = t.trim().replace(/^(the|a|an)\s+/, '');
  t = t.replace(/['’‘`´]s\b/g, '');
  t = t.replace(/&/g, ' and ');
  t = t.replace(/[^a-z0-9+#]+/g, ' ').trim();
  t = t.replace(/^(a |an |the )?(type|kind|sort|form) of /, ''); // "a type of gear pump"
  let words = t ? t.split(' ') : [];
  if (strip.length && words.length) {
    const kept = words.filter((w) => !strip.includes(w));
    if (kept.length) words = kept;
  }
  return words;
}

// "Display Name|alias|alias" -> { name, aliases }
export function parseEntry(raw) {
  const aliases = String(raw)
    .split('|')
    .map((s) => s.trim())
    .filter(Boolean);
  return { name: aliases[0] || '', aliases };
}

// Optimal string alignment distance (Levenshtein + adjacent transposition),
// giving up early once it is sure the distance exceeds `max`.
export function editDistance(a, b, max = Infinity) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const rows = a.length + 1;
  const cols = b.length + 1;
  let prev2 = null;
  let prev = Array.from({ length: cols }, (_, j) => j);
  for (let i = 1; i < rows; i++) {
    const cur = new Array(cols);
    cur[0] = i;
    let rowMin = cur[0];
    for (let j = 1; j < cols; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
      if (prev2 && i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        v = Math.min(v, prev2[j - 2] + 1);
      }
      cur[j] = v;
      if (v < rowMin) rowMin = v;
    }
    if (rowMin > max) return max + 1;
    prev2 = prev;
    prev = cur;
  }
  return prev[cols - 1];
}

// How many typos to forgive, by length. Every correction is confirmed by the player.
function typoAllowance(len) {
  if (len >= 10) return 3;
  if (len >= 6) return 2;
  if (len >= 4) return 1;
  return 0;
}

// Singular/plural variants of a normalised key, most likely first.
function variantsOf(n) {
  const out = [];
  if (n.endsWith('ies') && n.length > 4) out.push(n.slice(0, -3) + 'y');
  if (n.endsWith('es') && n.length > 3) out.push(n.slice(0, -2));
  if (n.endsWith('s') && n.length > 2) out.push(n.slice(0, -1));
  out.push(n + 's');
  return out;
}

// Find the single closest key within the typo allowance. Ties between
// different targets are treated as "no match" rather than guessing.
function fuzzyFind(n, map) {
  const max = typoAllowance(n.length);
  if (!max) return null;
  let best = max + 1;
  let found = new Set();
  for (const [key, target] of map) {
    if (key.length < 4) continue;
    const d = editDistance(n, key, Math.min(max, best));
    if (d < best) {
      best = d;
      found = new Set([target]);
    } else if (d === best && d <= max) {
      found.add(target);
    }
  }
  return best <= max && found.size === 1 ? [...found][0] : null;
}

/**
 * Find a known answer inside a longer guess, allowing typos per phrase:
 * "K-type thermocouple" contains "thermocouple"; "the tacoma narows bridge
 * collapse" contains "tacoma narrows". Prefers the closest, then longest, match.
 */
function findPhrase(words, phrases) {
  if (words.length < 2) return null;
  let best = null;
  for (const p of phrases) {
    if (p.size >= words.length) continue;
    const allow = typoAllowance(p.key.length);
    for (let i = 0; i + p.size <= words.length; i++) {
      const window = words.slice(i, i + p.size).join('');
      if (Math.abs(window.length - p.key.length) > allow) continue;
      const d = editDistance(window, p.key, allow);
      if (d > allow) continue;
      if (!best || d < best.d || (d === best.d && p.key.length > best.len)) best = { d, len: p.key.length, entry: p.entry };
    }
  }
  return best ? best.entry : null;
}

/**
 * Build a matcher for one prompt from its data. Returns the index plus a list
 * of `problems` (duplicates, empty aliases) for the validator to report.
 */
export function buildMatcher(prompt) {
  const strip = (prompt.strip || []).map((w) => normalize(w)).filter(Boolean);
  const keys = new Map();
  const phrases = []; // { words, key, entry } for "K-type thermocouple" -> "Thermocouple"
  const byWordSet = new Map(); // sorted words -> entry, for "diode zener" -> "Zener diode"
  const byWord = new Map(); // single word -> entries using it, for "nikola" -> "Nikola Tesla"
  const entries = [];
  const problems = [];
  const answers = prompt.answers || {};

  for (const tierKey of Object.keys(answers)) {
    if (!TIER_KEYS.includes(tierKey)) problems.push(`unknown tier "${tierKey}"`);
  }

  TIER_KEYS.forEach((tierKey, tier) => {
    const list = answers[tierKey] || [];
    if (!Array.isArray(list)) {
      problems.push(`"${tierKey}" should be a list`);
      return;
    }
    for (const raw of list) {
      const { name, aliases } = parseEntry(raw);
      if (!name) {
        problems.push(`empty answer in ${tierKey}`);
        continue;
      }
      const entry = { name, tier, aliases };
      entries.push(entry);
      for (const alias of aliases) {
        const k = normalize(alias, strip);
        if (!k) {
          problems.push(`"${alias}" has no letters or digits after normalising`);
          continue;
        }
        const prev = keys.get(k);
        if (prev && prev !== entry) {
          problems.push(
            `"${alias}" (${tierKey}) clashes with "${prev.name}" (${TIER_KEYS[prev.tier]})`
          );
          continue;
        }
        keys.set(k, entry);
        const ws = normalizeWords(alias, strip);
        if (k.length >= 3) phrases.push({ key: k, size: ws.length, entry });
        if (ws.length > 1) {
          const sorted = [...ws].sort().join('');
          byWordSet.set(sorted, byWordSet.has(sorted) && byWordSet.get(sorted) !== entry ? null : entry);
          for (const w of ws) {
            if (w.length < 4) continue;
            if (!byWord.has(w)) byWord.set(w, new Set());
            byWord.get(w).add(entry);
          }
        }
      }
    }
  });

  const wrong = new Map();
  for (const [rawAliases, reason] of Object.entries(prompt.wrong || {})) {
    for (const alias of parseEntry(rawAliases).aliases) {
      const k = normalize(alias, strip);
      if (!k) continue;
      if (keys.has(k)) {
        problems.push(`wrong-answer "${alias}" is also listed as a correct answer`);
        continue;
      }
      wrong.set(k, String(reason));
    }
  }

  function match(input) {
    const n = normalize(input, strip);
    if (!n) return { kind: 'blank' };
    if (keys.has(n)) return { kind: 'hit', entry: keys.get(n), fuzzy: false };
    if (wrong.has(n)) return { kind: 'wrong', reason: wrong.get(n) };
    const variants = variantsOf(n);
    for (const v of variants) if (keys.has(v)) return { kind: 'hit', entry: keys.get(v), fuzzy: false };
    for (const v of variants) if (wrong.has(v)) return { kind: 'wrong', reason: wrong.get(v) };
    const near = fuzzyFind(n, keys);
    if (near) return { kind: 'hit', entry: near, fuzzy: true };
    const words = normalizeWords(input, strip);
    // same words, different order: "diode zener" -> "Zener diode"
    if (words.length > 1) {
      const e = byWordSet.get([...words].sort().join(''));
      if (e) return { kind: 'hit', entry: e, fuzzy: true };
    }
    // an unfinished word: "thermocoup" -> "Thermocouple"
    if (n.length >= 5) {
      const found = new Set();
      for (const [key, entry] of keys) if (key.startsWith(n) && key.length - n.length <= 10) found.add(entry);
      if (found.size === 1) return { kind: 'hit', entry: [...found][0], fuzzy: true };
    }
    // a known answer inside a longer guess: "K-type thermocouple" -> "Thermocouple"
    const inside = findPhrase(words, phrases);
    if (inside) return { kind: 'hit', entry: inside, fuzzy: true };
    // one distinctive word of a longer answer: "nikola" -> "Nikola Tesla"
    if (words.length === 1 && n.length >= 4 && byWord.get(n)?.size === 1) {
      return { kind: 'hit', entry: [...byWord.get(n)][0], fuzzy: true };
    }
    const nearWrong = fuzzyFind(n, wrong);
    if (nearWrong) return { kind: 'wrong', reason: nearWrong };
    return { kind: 'miss' };
  }

  return { entries, keys, wrong, problems, match };
}

/**
 * Up to `count` answers rarer than `tier` (one per tier, rarest first, then
 * topping up from the rarest tiers). If the player already hit the top tier,
 * show other top-tier answers instead.
 */
export function sampleRarer(entries, tier, exclude = null, count = 3, rand = Math.random) {
  const top = TIER_KEYS.length - 1;
  const byTier = TIER_KEYS.map(() => []);
  for (const e of entries) if (e !== exclude) byTier[e.tier].push(e);
  if (tier >= top) return shuffle(byTier[top], rand).slice(0, count);

  const pools = [];
  for (let t = top; t > tier; t--) pools.push(shuffle(byTier[t], rand));
  const out = [];
  let added = true;
  while (out.length < count && added) {
    added = false;
    for (const pool of pools) {
      if (out.length >= count) break;
      const e = pool.shift();
      if (e) {
        out.push(e);
        added = true;
      }
    }
  }
  return out.sort((a, b) => b.tier - a.tier);
}
