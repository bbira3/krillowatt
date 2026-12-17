#!/usr/bin/env node
// Checks every prompt pack: JSON syntax, ids, tiers, duplicate or clashing
// answers, and per-tier counts. Run from anywhere:  node tools/validate.mjs
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { buildMatcher } from '../js/matcher.js';
import { TIER_KEYS, ROUND_SIZE } from '../js/config.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', 'data');
const verbose = process.argv.includes('--verbose') || process.argv.includes('-v');

let errors = 0;
let warnings = 0;
const err = (msg) => { errors++; console.log(`  ✗ ${msg}`); };
const warn = (msg) => { warnings++; console.log(`  ! ${msg}`); };

async function readJson(file) {
  const text = await readFile(file, 'utf8');
  try {
    return JSON.parse(text);
  } catch (e) {
    const m = /position (\d+)/.exec(e.message);
    if (m) {
      const pos = Number(m[1]);
      const line = text.slice(0, pos).split('\n').length;
      throw new Error(`${e.message} (around line ${line})`);
    }
    throw e;
  }
}

const index = await readJson(join(root, 'packs.json'));
const ids = new Set();
let promptCount = 0;
let answerCount = 0;
const rows = [];

for (const file of index.packs || []) {
  console.log(`\n${file}`);
  let pack;
  try {
    pack = await readJson(join(root, 'packs', file));
  } catch (e) {
    err(`cannot read: ${e.message}`);
    continue;
  }
  if (!pack.name) warn('pack has no "name"');
  for (const p of pack.prompts || []) {
    const label = p.id || '(no id)';
    if (!p.id) err('prompt without "id"');
    else if (!/^[a-z0-9-]+$/.test(p.id)) err(`${label}: id should be lowercase letters, digits and dashes`);
    if (ids.has(p.id)) err(`${label}: duplicate id`);
    ids.add(p.id);
    if (!p.prompt) err(`${label}: missing "prompt" text`);
    if (p.difficulty !== undefined && p.difficulty !== 'expert') err(`${label}: "difficulty" must be "expert" or left out`);
    if (p.broad !== undefined && typeof p.broad !== 'boolean') err(`${label}: "broad" must be true or false`);
    if (p.added !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(p.added)) err(`${label}: "added" must be a date like 2026-12-18`);

    const m = buildMatcher(p);
    for (const problem of m.problems) err(`${label}: ${problem}`);
    const counts = TIER_KEYS.map((_, t) => m.entries.filter((e) => e.tier === t).length);
    counts.forEach((c, t) => { if (!c) warn(`${label}: no ${TIER_KEYS[t]} answers`); });
    if (m.entries.length < 20) warn(`${label}: only ${m.entries.length} answers`);

    promptCount++;
    answerCount += m.entries.length;
    rows.push([label, ...counts, m.entries.length]);
  }
}

if (promptCount < ROUND_SIZE) err(`only ${promptCount} prompts; need at least ${ROUND_SIZE}`);

if (verbose) {
  console.log('\n' + ['prompt', 'mW', 'W', 'kW', 'MW', 'GW', 'KrW', 'total'].map((h, i) => (i ? h.padStart(5) : h.padEnd(28))).join(''));
  for (const r of rows) console.log(r.map((v, i) => (i ? String(v).padStart(5) : String(v).padEnd(28))).join(''));
}

console.log(`\n${promptCount} prompts, ${answerCount} answers, ${errors} error(s), ${warnings} warning(s).`);
process.exit(errors ? 1 : 0);
