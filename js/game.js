// Round ("shift") state. No DOM here: the UI drives it and renders the results.
import { TIERS } from './config.js';
import { sampleRarer } from './matcher.js';

/**
 * Score one response.
 * status: 'answer' (typed and submitted), 'pass' or 'timeout'.
 */
export function judge(prompt, input, status = 'answer') {
  const text = String(input || '').trim().slice(0, 60);
  const base = { id: prompt.id, input: text, name: '', tier: -1, points: 0, status, fuzzy: false, reason: '' };
  if (status !== 'answer') return base;

  const r = prompt.matcher.match(text);
  if (r.kind === 'blank') return { ...base, status: 'pass' };
  if (r.kind === 'hit') {
    return {
      ...base,
      status: 'correct',
      name: r.entry.name,
      tier: r.entry.tier,
      points: TIERS[r.entry.tier].points,
      fuzzy: r.fuzzy,
    };
  }
  return { ...base, status: 'wrong', reason: r.kind === 'wrong' ? r.reason : '' };
}

export class Round {
  /**
   * @param {object} o
   * @param {'daily'|'overtime'} o.mode
   * @param {Array} o.prompts  prompt objects from data.js
   * @param {string} [o.dateKey]
   * @param {number} [o.shift]
   * @param {Array}  [o.answers] answers already given (resuming a Daily Shift)
   */
  constructor({ mode, prompts, dateKey = null, shift = null, answers = [] }) {
    this.mode = mode;
    this.prompts = prompts;
    this.dateKey = dateKey;
    this.shift = shift;
    this.answers = answers.slice(0, prompts.length);
  }

  get index() {
    return this.answers.length;
  }

  get current() {
    return this.prompts[this.index] || null;
  }

  get done() {
    return this.answers.length >= this.prompts.length;
  }

  get score() {
    return this.answers.reduce((sum, a) => sum + a.points, 0);
  }

  // `extra` carries per-prompt details such as rejected guesses ({ misses: [...] }).
  respond(input, status = 'answer', extra = {}) {
    if (this.done) return null;
    const a = { ...judge(this.current, input, status), ...extra };
    this.answers.push(a);
    return a;
  }

  // Answers the player could have given that would have scored higher.
  rarerFor(answer, count = 3) {
    const prompt = this.prompts.find((p) => p.id === answer.id);
    if (!prompt) return [];
    const entries = prompt.matcher.entries;
    const mine = entries.find((e) => e.name === answer.name) || null;
    return sampleRarer(entries, answer.tier, mine, count);
  }

  result() {
    return {
      mode: this.mode,
      date: this.dateKey,
      shift: this.shift,
      score: this.score,
      ids: this.prompts.map((p) => p.id),
      answers: this.answers.map((a) => ({ ...a })),
    };
  }
}
