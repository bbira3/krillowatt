#!/usr/bin/env node
// Unit tests for the pure game logic:  node tools/test.mjs
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { normalize, buildMatcher, editDistance, sampleRarer } from '../js/matcher.js';
import { dailyPromptIds, dailyMixIds, dailyShiftIds, SPACED_FROM, shiftNumber, addDays, daysBetween, formatCountdown } from '../js/dates.js';
import { seededRandom, shuffle } from '../js/rng.js';
import { judge, Round } from '../js/game.js';
import { ROUND_SIZE } from '../js/config.js';

let passed = 0;
let failed = 0;
function test(name, fn) {
  try {
    fn();
    passed++;
  } catch (e) {
    failed++;
    console.log(`✗ ${name}\n  ${e.message}`);
  }
}

// ---- normalisation ---------------------------------------------------------
test('normalize keeps + and # apart', () => {
  assert.equal(normalize('C++'), 'c++');
  assert.equal(normalize('C#'), 'c#');
  assert.notEqual(normalize('C'), normalize('C++'));
});
test('normalize strips accents, case, punctuation, articles, possessives', () => {
  assert.equal(normalize('  The Ångström '), 'angstrom');
  assert.equal(normalize("Hooke's law"), 'hookelaw');
  assert.equal(normalize('Cable-stayed'), 'cablestayed');
  assert.equal(normalize('Straße'), 'strasse');
});
test('normalize strip words', () => {
  assert.equal(normalize('Suspension bridge', ['bridge']), 'suspension');
  assert.equal(normalize('Bridge', ['bridge']), 'bridge');
});
test('edit distance', () => {
  assert.equal(editDistance('tesla', 'telsa'), 1);
  assert.equal(editDistance('kitten', 'sitting'), 3);
  assert.equal(editDistance('abc', 'abc'), 0);
});

// ---- matcher ---------------------------------------------------------------
const sample = {
  id: 'langs',
  prompt: 'Name a programming language',
  strip: ['language', 'programming'],
  answers: {
    milliwatt: ['Python', 'JavaScript|JS'],
    watt: ['C', 'C++|cpp'],
    kilowatt: ['C#|c sharp', 'Haskell'],
    megawatt: ['Fortran'],
    gigawatt: ['Prolog'],
    krillowatt: ['Malbolge', 'Brainfuck|bf'],
  },
  wrong: { html: 'Markup, not programming.' },
};
const m = buildMatcher(sample);

test('matcher has no problems for clean data', () => assert.deepEqual(m.problems, []));
test('exact and alias hits', () => {
  assert.equal(m.match('python').entry.name, 'Python');
  assert.equal(m.match('JS').entry.name, 'JavaScript');
  assert.equal(m.match('c sharp').entry.tier, 2);
  assert.equal(m.match('C').entry.name, 'C');
  assert.equal(m.match('c++').entry.name, 'C++');
});
test('strip words and plurals', () => {
  assert.equal(m.match('Haskell programming language').entry.name, 'Haskell');
  assert.equal(m.match('Pythons').entry.name, 'Python');
});
test('typo tolerance only for longer words', () => {
  const r = m.match('Haskel');
  assert.equal(r.kind, 'hit');
  assert.equal(r.fuzzy, true);
  assert.equal(m.match('Cobol').kind, 'miss');
  assert.equal(m.match('D').kind, 'miss');
});
test('wrong-answer explanations', () => {
  const r = m.match('HTML');
  assert.equal(r.kind, 'wrong');
  assert.match(r.reason, /Markup/);
});
test('blank input', () => assert.equal(m.match('   ').kind, 'blank'));
test('duplicate detection', () => {
  const bad = buildMatcher({ id: 'x', prompt: 'x', answers: { milliwatt: ['Steel'], watt: ['steel'] } });
  assert.equal(bad.problems.length, 1);
});
test('sampleRarer returns only rarer tiers, rarest first', () => {
  const rarer = sampleRarer(m.entries, 1, null, 3, seededRandom('t'));
  assert.equal(rarer.length, 3);
  assert.ok(rarer.every((e) => e.tier > 1));
  assert.ok(rarer[0].tier >= rarer[rarer.length - 1].tier);
  const top = sampleRarer(m.entries, 5, m.entries.find((e) => e.name === 'Malbolge'));
  assert.deepEqual(top.map((e) => e.name), ['Brainfuck']);
});

// ---- scoring & rounds -------------------------------------------------------
const prompt = { id: 'langs', text: 'x', matcher: m };
test('judge scoring', () => {
  assert.equal(judge(prompt, 'Python').points, 10);
  assert.equal(judge(prompt, 'Malbolge').points, 100);
  assert.equal(judge(prompt, 'Cobol').points, 0);
  assert.equal(judge(prompt, 'Malbolge', 'timeout').points, 0);
  assert.equal(judge(prompt, '', 'answer').status, 'pass');
});
test('round flow', () => {
  const r = new Round({ mode: 'overtime', prompts: [prompt, prompt] });
  r.respond('Prolog');
  assert.equal(r.score, 80);
  r.respond('nope');
  assert.ok(r.done);
  assert.equal(r.result().answers.length, 2);
  assert.equal(r.respond('again'), null);
});

// ---- dates & daily selection -----------------------------------------------
test('date arithmetic across DST and leap years', () => {
  assert.equal(addDays('2027-03-13', 1), '2027-03-14');
  assert.equal(addDays('2028-02-28', 1), '2028-02-29');
  assert.equal(daysBetween('2026-11-30', '2027-11-30'), 365);
  assert.equal(shiftNumber('2026-11-30'), 1);
  assert.equal(formatCountdown(3723000), '01:02:03');
});
const ids = Array.from({ length: 60 }, (_, i) => `p${String(i).padStart(2, '0')}`);
test('daily picks are deterministic and order-independent', () => {
  const a = dailyPromptIds(ids, '2027-01-15');
  const b = dailyPromptIds(shuffle(ids, seededRandom('x')), '2027-01-15');
  assert.deepEqual(a, b);
  assert.equal(a.length, ROUND_SIZE);
  assert.equal(new Set(a).size, ROUND_SIZE);
});
test('no repeats within a deck cycle', () => {
  const perCycle = Math.floor(ids.length / ROUND_SIZE);
  const seen = new Set();
  for (let d = 0; d < perCycle; d++) for (const id of dailyPromptIds(ids, addDays('2026-11-30', d))) {
    assert.ok(!seen.has(id), `repeat of ${id} on day ${d}`);
    seen.add(id);
  }
});
test('daily mix: 5 broad + 2 specialist, deterministic', () => {
  const broad = ids.slice(0, 40);
  const spec = ids.slice(40);
  const a = dailyMixIds(broad, spec, '2027-02-02');
  assert.deepEqual(a, dailyMixIds([...broad].reverse(), [...spec].reverse(), '2027-02-02'));
  assert.equal(a.filter((id) => broad.includes(id)).length, 5);
  assert.equal(a.filter((id) => spec.includes(id)).length, 2);
  assert.equal(new Set(a).size, ROUND_SIZE);
});
const broadPool = ids.slice(0, 40).map((id) => ({ id }));
const specPool = ids.slice(40).map((id) => ({ id }));
test('spaced daily: past days keep the original deck deal', () => {
  const before = addDays(SPACED_FROM, -1);
  assert.deepEqual(dailyShiftIds(broadPool, specPool, before), dailyMixIds(ids.slice(0, 40), ids.slice(40), before));
});
test('spaced daily: no prompt comes back within 60% of its pool', () => {
  const lastSeen = new Map();
  for (let d = 0; d < 120; d++) {
    const key = addDays(SPACED_FROM, d);
    const day = dailyShiftIds(broadPool, specPool, key);
    assert.equal(new Set(day).size, ROUND_SIZE);
    assert.equal(day.filter((id) => ids.slice(0, 40).includes(id)).length, 5);
    for (const id of day) {
      const gap = lastSeen.has(id) ? d - lastSeen.get(id) : Infinity;
      const pool = ids.slice(0, 40).includes(id) ? 40 / 5 : 20 / 2;
      assert.ok(gap >= Math.floor(pool * 0.6), `${id} came back after ${gap} days`);
      lastSeen.set(id, d);
    }
  }
});
test('spaced daily: adding prompts with a future date leaves earlier days alone', () => {
  const later = addDays(SPACED_FROM, 30);
  const extra = [...broadPool, { id: 'new1', added: later }, { id: 'new2', added: later }];
  for (let d = 0; d < 30; d += 7) {
    const key = addDays(SPACED_FROM, d);
    assert.deepEqual(dailyShiftIds(extra, specPool, key), dailyShiftIds(broadPool, specPool, key));
  }
});
test('different days differ', () => {
  assert.notDeepEqual(dailyPromptIds(ids, '2027-01-15'), dailyPromptIds(ids, '2027-01-16'));
});

// ---- real data smoke test --------------------------------------------------
const dataDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'data');
const packs = JSON.parse(await readFile(join(dataDir, 'packs.json'), 'utf8')).packs;
const all = [];
for (const f of packs) all.push(...JSON.parse(await readFile(join(dataDir, 'packs', f), 'utf8')).prompts);
const find = (id) => buildMatcher(all.find((p) => p.id === id));
test('real data: spot checks', () => {
  assert.equal(find('si-units').match('metre').entry.name, 'Meter');
  assert.equal(find('si-units').match('gram').kind, 'wrong');
  assert.equal(find('bridge-types').match('suspension bridge').entry.name, 'Suspension');
  assert.equal(find('famous-engineers').match('Telsa').entry.name, 'Nikola Tesla');
  assert.equal(find('http-status-codes').match('418').entry.tier, 1);
  assert.equal(find('high-melting').match('aluminum').kind, 'wrong');
  assert.equal(find('programming-languages').match('c++').entry.name, 'C++');
  assert.equal(find('eponymous-laws').match("Hooke's Law").entry.tier, 0);
});
test('real data: answers inside longer guesses are suggested', () => {
  const r = find('sensors').match('K-type thermocouple');
  assert.equal(r.kind, 'hit');
  assert.equal(r.entry.name, 'Thermocouple');
  assert.equal(r.fuzzy, true);
  assert.equal(find('famous-bridges').match('the golden gate in san francisco').entry.name, 'Golden Gate');
  assert.equal(find('engine-types').match('stirlin').entry.name, 'Stirling');
  assert.equal(find('programming-languages').match('banana bread').kind, 'miss');
});
test('real data: forgiving suggestions', () => {
  const name = (id, text) => find(id).match(text).entry?.name;
  assert.equal(name('sensors', 'thermocoup'), 'Thermocouple'); // unfinished word
  assert.equal(name('semiconductor-devices', 'diode zener'), 'Zener diode'); // word order
  assert.equal(name('famous-engineers', 'nikola'), 'Nikola Tesla'); // one distinctive word
  assert.equal(name('gear-types', 'a type of spur gear'), 'Spur'); // "type of"
  assert.equal(name('engine-types', 'turbofna'), 'Turbofan'); // typo
});

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
