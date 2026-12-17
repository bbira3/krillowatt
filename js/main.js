// Krillowatt: boot, screen flow, timer and input handling.
import { ROUND_SIZE, PROMPT_SECONDS, REVEAL_SECONDS, MAX_SCORE, TIERS, CHARGE_STEP_MS } from './config.js';
import { loadPrompts } from './data.js';
import { Round } from './game.js';
import { localDateKey, shiftNumber, dailyShiftIds, addDays, BROAD_PER_SHIFT, msUntilNextLocalMidnight, formatCountdown } from './dates.js';
import { shuffle } from './rng.js';
import * as store from './storage.js';
import { City } from './city.js';
import { icon } from './sprites.js';
import { sfx, unlockAudio, setSoundEnabled } from './sound.js';
import { shareText, copyText } from './share.js';
import * as ui from './ui.js';
import * as fx from './fx.js';

const app = document.getElementById('app');
let DATA = null;
let city = null;
let countdownTimer = null;
let play = null; // active round state

window.__krillowattBooted = true;

// ---- helpers ---------------------------------------------------------------

function stopAll() {
  if (play) {
    cancelAnimationFrame(play.raf);
    clearTimeout(play.deadlineTimer);
    clearTimeout(play.autoTimer);
    clearTimeout(play.slamTimer);
    document.removeEventListener('keydown', play.onKey);
  }
  play = null;
  clearInterval(countdownTimer);
  countdownTimer = null;
}

function mount(html) {
  stopAll();
  app.innerHTML = html;
  window.scrollTo(0, 0);
}

function todayKey() {
  return localDateKey();
}

// How well this shift is going: points so far out of the most possible so far.
// The city's brightness follows it, so a strong run glows and a weak one stays dark.
function shiftPerformance(round) {
  const n = round.answers.length;
  return n ? round.score / (n * TIERS[TIERS.length - 1].points) : 0.12;
}

// How built-up the city is: every shift starts as a small town, and points make it grow.
function cityGrowth(score) {
  return 0.2 + 0.8 * (score / MAX_SCORE);
}

// Dusk at the first prompt, midnight by the last.
function phaseFor(round) {
  return round.prompts.length > 1 ? Math.min(1, round.index / (round.prompts.length - 1)) : 1;
}

function dateLabel(key) {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d)
    .toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })
    .toUpperCase();
}

function startCountdown() {
  const el = app.querySelector('[data-countdown]');
  if (!el) return;
  const startKey = todayKey();
  const update = () => {
    if (todayKey() !== startKey) {
      clearInterval(countdownTimer);
      const p = el.closest('.countdown');
      p.innerHTML = '';
      const btn = document.createElement('button');
      btn.className = 'btn btn-primary';
      btn.dataset.action = 'home';
      btn.textContent = 'NEW SHIFT READY';
      p.appendChild(btn);
      return;
    }
    el.textContent = formatCountdown(msUntilNextLocalMidnight());
  };
  update();
  countdownTimer = setInterval(update, 1000);
}

function promptsForIds(ids) {
  return ids.map((id) => DATA.byId.get(id)).filter(Boolean);
}

// Daily Shift: mostly broad prompts any engineer can answer, plus a couple of
// specialist ones. Expert prompts never appear in the Daily.
function dailyIdsFor(key) {
  const pool = DATA.prompts.filter((p) => !p.expert);
  return dailyShiftIds(pool.filter((p) => p.broad), pool.filter((p) => !p.broad), key);
}

// ---- home ------------------------------------------------------------------

function showHome() {
  const key = todayKey();
  const state = store.get();
  const progress = store.dailyProgress(key);
  mount(
    ui.homeHtml({
      shift: shiftNumber(key),
      dateLabel: dateLabel(key),
      daily: { result: store.dailyResult(key), progress: progress ? progress.answers.length : 0 },
      streak: store.currentStreak(key),
      best: state.daily.maxStreak,
      warnings: DATA.warnings,
    })
  );
  // A teaser of the evolving city: evening, with some of the landmarks switched on.
  city.scene({ seed: 'home', power: 0.55, growth: 0.62, ambient: true, phase: 0.55, features: [0, 0, 1, 2, 3] });
  startCountdown();
}

// ---- starting rounds -------------------------------------------------------

function startDaily() {
  const key = todayKey();
  const done = store.dailyResult(key);
  if (done) return showResults(done, { fresh: false });

  let progress = store.dailyProgress(key);
  let prompts = progress ? promptsForIds(progress.ids) : [];
  if (prompts.length < ROUND_SIZE) {
    // new shift (or the data changed under a saved one): deal today's prompts
    const ids = dailyIdsFor(key);
    prompts = promptsForIds(ids);
    progress = { date: key, ids, answers: progress ? progress.answers.slice(0, 0) : [], index: 0, startedAt: null };
    store.saveDailyProgress(progress);
  }
  const round = new Round({ mode: 'daily', prompts, dateKey: key, shift: shiftNumber(key), answers: progress.answers });
  playRound(round, progress);
}

function startOvertime() {
  const key = todayKey();
  const state = store.get();
  const recent = new Set(state.overtime.recent);
  // Keep today's Daily (until it's played) and the next few out of Overtime, so practice never spoils them.
  const heldBack = new Set(store.dailyResult(key) ? [] : dailyIdsFor(key));
  for (let d = 1; d <= 3; d++) for (const id of dailyIdsFor(addDays(key, d))) heldBack.add(id);
  const all = state.settings.expert ? DATA.prompts : DATA.prompts.filter((p) => !p.expert);
  // Same mix as the Daily: mostly broad prompts, the rest specialist (or expert, if on).
  const fresh = all.filter((p) => !recent.has(p.id) && !heldBack.has(p.id));
  const chosen = [
    ...shuffle(fresh.filter((p) => p.broad)).slice(0, BROAD_PER_SHIFT),
    ...shuffle(fresh.filter((p) => !p.broad)).slice(0, ROUND_SIZE - BROAD_PER_SHIFT),
  ];
  // Top up from anything not yet used if a pool ran short.
  for (const fallback of [fresh, all.filter((p) => !heldBack.has(p.id)), all]) {
    for (const p of shuffle(fallback)) if (chosen.length < ROUND_SIZE && !chosen.includes(p)) chosen.push(p);
  }
  const prompts = shuffle(chosen);
  store.noteOvertimePrompts(prompts.map((p) => p.id));
  playRound(new Round({ mode: 'overtime', prompts, dateKey: key }), null);
}

// ---- playing ---------------------------------------------------------------

function playRound(round, progress) {
  mount(ui.playHtml(round));
  // answers: when resuming, rebuild what's already switched on
  city.scene({ seed: `${round.mode}:${round.dateKey}`, power: shiftPerformance(round), growth: cityGrowth(round.score), phase: phaseFor(round), answers: round.answers });
  play = { round, progress, raf: 0, deadlineTimer: 0, autoTimer: 0, answered: false, lastSecond: null, onKey: null };
  play.onKey = (e) => {
    if (!play || !play.answered || e.repeat) return;
    if (e.key === 'Enter' || e.key === ' ') {
      if (e.target.closest && e.target.closest('button') && e.key === ' ') return; // native button handles space
      e.preventDefault();
      advance();
    }
  };
  document.addEventListener('keydown', play.onKey);
  nextPrompt();
}

function persistProgress(extra = {}) {
  if (!play || play.round.mode !== 'daily') return;
  const p = play.progress;
  Object.assign(p, { answers: play.round.answers, index: play.round.index }, extra);
  store.saveDailyProgress(p);
}

function nextPrompt() {
  const { round } = play;
  if (round.done) return finishRound();
  const prompt = round.current;
  city.setPhase(phaseFor(round));
  play.answered = false;
  play.lastSecond = null;

  app.querySelector('[data-count]').textContent = String(round.index + 1);
  app.querySelector('[data-pips]').innerHTML = ui.pipsHtml(round.answers, round.prompts.length, round.index);
  app.querySelector('[data-category]').innerHTML = `${icon(prompt.icon, 2)}<span>${ui.esc(prompt.category.toUpperCase())}</span>`;
  app.querySelector('[data-prompt-text]').textContent = prompt.text;
  const hint = app.querySelector('[data-hint]');
  hint.textContent = prompt.hint || '';
  hint.hidden = !prompt.hint;
  const card = app.querySelector('[data-prompt-card]');
  card.querySelector('.stamp')?.remove();
  card.className = 'panel prompt-card';
  void card.offsetWidth;
  card.classList.add('enter');

  // Daily timers are wall-clock based and saved, so refreshing can't buy time.
  let startedAt = Date.now();
  if (round.mode === 'daily') {
    const p = play.progress;
    if (p.startedAt && p.index === round.index) startedAt = p.startedAt;
    persistProgress({ startedAt });
  }
  play.deadline = startedAt + PROMPT_SECONDS * 1000;

  const zone = app.querySelector('[data-zone]');
  zone.innerHTML = ui.answerFormHtml();
  const input = zone.querySelector('#answer');
  const suggest = zone.querySelector('[data-suggest]');
  const tip = zone.querySelector('[data-tip]');
  const tries = zone.querySelector('[data-tries]');
  play.misses = [];
  const shownAt = performance.now();
  const nudge = (el) => {
    el.classList.remove('shake');
    void el.offsetWidth;
    el.classList.add('shake');
  };

  // Typo corrections are never applied silently: the player must confirm them.
  let pending = null;
  const clearPending = () => {
    pending = null;
    suggest.hidden = true;
    tip.hidden = false;
  };
  const acceptPending = () => {
    if (!pending) return;
    const value = pending;
    clearPending();
    respond(value, 'answer');
  };

  // Check a guess. A close miss shows "Did you mean…?"; pressing Enter again accepts it.
  const attempt = (raw) => {
    const value = raw.trim();
    if (!value) {
      // The Enter that pressed NEXT can land on this fresh input; ignore it.
      if (performance.now() - shownAt < 400) return;
      nudge(input);
      ui.toast('Type an answer, or press PASS.');
      return;
    }
    if (pending) {
      acceptPending(); // second Enter: take the suggestion
      return;
    }
    const match = prompt.matcher.match(value);
    if (match.kind === 'hit' && match.fuzzy) {
      pending = value;
      suggest.querySelector('[data-accept]').textContent = match.entry.name;
      suggest.hidden = false;
      tip.hidden = true;
      sfx.click();
      return;
    }
    if (match.kind === 'hit') {
      respond(value, 'answer');
      return;
    }
    // Not on the grid: no penalty, clear the box and keep the clock running.
    if (!play.misses.some((m) => m.toLowerCase() === value.toLowerCase())) play.misses.push(value);
    input.value = '';
    nudge(input);
    sfx.reject();
    tip.classList.add('bad');
    tip.innerHTML = `<b>${ui.esc(value)}</b>${
      match.kind === 'wrong' && match.reason ? `: ${ui.esc(match.reason)}` : " isn't on our grid."
    } Try again!`;
    tries.innerHTML = play.misses.map((m) => `<span class="try">${ui.esc(m)}</span>`).join('');
    tries.hidden = false;
  };

  zone.querySelector('[data-form]').addEventListener('submit', (e) => {
    e.preventDefault();
    attempt(input.value);
  });
  // Changing the guess dismisses a showing suggestion. (Uses 'input', not 'beforeinput':
  // Enter fires a line-break beforeinput, which must not cancel the suggestion.)
  input.addEventListener('input', () => {
    if (pending && input.value.trim() !== pending) clearPending();
  });
  input.addEventListener('keydown', (e) => {
    if (pending && e.key === 'Tab') {
      e.preventDefault();
      acceptPending();
    }
  });
  suggest.querySelector('[data-accept]').addEventListener('click', acceptPending);
  zone.querySelector('[data-action="pass"]').addEventListener('click', () => respond('', 'pass'));

  if (play.deadline <= Date.now()) {
    respond('', 'timeout');
    return;
  }
  input.focus({ preventScroll: true });
  tickTimer();
  play.deadlineTimer = setTimeout(() => respond(input.value, 'timeout'), play.deadline - Date.now() + 30);
}

function tickTimer() {
  if (!play || play.answered) return;
  const left = play.deadline - Date.now();
  const secs = Math.max(0, Math.ceil(left / 1000));
  const timer = app.querySelector('.timer');
  if (timer && secs !== play.lastSecond) {
    play.lastSecond = secs;
    timer.querySelector('.timer-num').textContent = String(secs);
    const cells = timer.querySelectorAll('.cell');
    cells.forEach((c, i) => c.classList.toggle('on', i < secs));
    timer.classList.toggle('ok', secs > 10);
    timer.classList.toggle('warn', secs <= 10 && secs > 5);
    timer.classList.toggle('danger', secs <= 5);
    if (secs <= 5 && secs > 0) sfx.tick(secs <= 3);
  }
  if (left <= 0) {
    respond(app.querySelector('#answer')?.value || '', 'timeout');
    return;
  }
  play.raf = requestAnimationFrame(tickTimer);
}

function respond(input, status) {
  if (!play || play.answered) return;
  play.answered = true;
  cancelAnimationFrame(play.raf);
  clearTimeout(play.deadlineTimer);

  const { round } = play;
  const before = round.score;
  const answer = round.respond(input, status, { misses: play.misses ? play.misses.slice() : [] });
  play.hot = answer.tier >= 3 ? (play.hot || 0) + 1 : 0; // run of Megawatt-or-better answers
  persistProgress({ startedAt: null });

  if (answer.status === 'correct') sfx.correct(answer.tier, CHARGE_STEP_MS);
  else if (answer.status === 'timeout') sfx.timeout();
  else sfx.wrong();

  // Charge the battery cell by cell, then slam the tier in. Rarer = longer charge, bigger hit.
  const chargeMs = fx.chargeMs(answer.tier);
  play.readyAt = performance.now() + chargeMs + 150;
  play.slamTimer = setTimeout(() => {
    if (!play) return;
    fx.stamp(app.querySelector('[data-prompt-card]'), answer);
    city.setPower(shiftPerformance(round));
    city.setGrowth(cityGrowth(round.score));
    if (answer.tier < 0) {
      // Miss: the breaker trips, the UI drains of colour, a block goes dark.
      city.brownout();
      city.breaker();
      fx.trip();
      return;
    }
    city.unlock(answer.tier);
    const scoreEl = app.querySelector('[data-score]');
    const meterEl = app.querySelector('.reveal-meter');
    fx.jolt(answer.tier);
    fx.burst(meterEl, answer.tier);
    fx.floatPoints(scoreEl, answer.tier);
    fx.countUp(scoreEl, before, round.score);
    fx.callout(answer.tier, play.hot);
    if (meterEl) {
      const r = meterEl.getBoundingClientRect();
      city.electrify(r.left + r.width / 2, r.top + r.height / 2, answer.tier, play.hot);
    }
    if (answer.tier >= TIERS.length - 1) city.surge(1800);
  }, chargeMs);

  app.querySelector('[data-pips]').innerHTML = ui.pipsHtml(round.answers, round.prompts.length, round.index);
  app.querySelectorAll('.timer .cell').forEach((c) => c.classList.remove('on'));
  if (status === 'timeout') {
    app.querySelector('.timer-num').textContent = '0';
    app.querySelector('.timer').className = 'timer danger';
  }

  const settings = store.get().settings;
  const zone = app.querySelector('[data-zone]');
  zone.innerHTML = ui.revealHtml(answer, round.rarerFor(answer), { isLast: round.done, autoAdvance: settings.autoAdvance });
  const next = zone.querySelector('[data-action="next"]');
  next.addEventListener('click', advance);
  next.focus({ preventScroll: true });

  if (settings.autoAdvance) {
    const bar = zone.querySelector('.auto-bar span');
    bar.style.animationDuration = `${REVEAL_SECONDS}s`;
    bar.style.animationDelay = `${chargeMs}ms`;
    play.autoTimer = setTimeout(advance, chargeMs + REVEAL_SECONDS * 1000);
    const reveal = zone.querySelector('[data-reveal]');
    // Touching the reveal pauses auto-advance so the player can read it.
    reveal.addEventListener('pointerdown', (e) => {
      if (e.target.closest('[data-action="next"]')) return;
      clearTimeout(play?.autoTimer);
      reveal.querySelector('.auto-bar')?.classList.add('paused');
    });
  }
}

function advance() {
  if (!play || !play.answered) return;
  if (performance.now() < play.readyAt) return; // let the tier land before moving on
  clearTimeout(play.autoTimer);
  sfx.click();
  nextPrompt();
}

function finishRound() {
  const { round } = play;
  const result = round.result();
  if (round.mode === 'daily') store.recordDaily(round.dateKey, result);
  else store.recordOvertime(result);
  sfx.finish(result.score >= 360);
  showResults(result, { fresh: true });
}

// ---- results ---------------------------------------------------------------

function showResults(result, { fresh }) {
  const rows = result.answers.map((answer, i) => {
    const prompt = DATA.byId.get(answer.id || result.ids[i]);
    return { prompt, text: prompt ? prompt.text : answer.id, answer };
  });
  mount(ui.resultsHtml(result, rows, { fresh }));
  // Fresh: keep the city you just built and let midnight fall. Otherwise rebuild it from the result.
  if (fresh) {
    city.setPhase(1);
    if (result.answers.some((a) => a.tier === TIERS.length - 1)) setTimeout(() => city.surge(1600), 900);
  } else {
    city.scene({ seed: `${result.mode}:${result.date}`, phase: 1, power: result.score / MAX_SCORE, growth: cityGrowth(result.score), answers: result.answers });
  }

  app.querySelectorAll('[data-row]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const li = btn.closest('.row');
      const detail = li.querySelector('.row-detail');
      const open = btn.getAttribute('aria-expanded') === 'true';
      if (!open && !detail.innerHTML) detail.innerHTML = ui.rowDetailHtml(rows[Number(btn.dataset.row)].prompt);
      btn.setAttribute('aria-expanded', String(!open));
      detail.hidden = open;
    });
  });
  app.querySelector('[data-action="share"]')?.addEventListener('click', () => shareResult(result));
  if (result.mode === 'daily') startCountdown();
}

async function shareResult(result) {
  const text = shareText(result);
  if (await copyText(text)) ui.toast('Copied to clipboard! Paste it anywhere.');
  else {
    ui.openModal('SHARE', ui.shareFallbackHtml(text));
    const ta = document.querySelector('.share-text');
    ta?.focus();
    ta?.select();
  }
}

// ---- modals ----------------------------------------------------------------

function openHelp() {
  ui.openModal('HOW TO PLAY', ui.helpHtml(), { onClose: () => store.markHelpSeen() });
}

function openStats() {
  ui.openModal('STATS', ui.statsHtml(store.get(), store.currentStreak(todayKey())));
}

function openSettings() {
  ui.openModal('SETTINGS', ui.settingsHtml(store.get().settings, store.storageAvailable));
}

function refreshSoundButton() {
  const on = store.get().settings.sound;
  const btn = document.getElementById('btn-sound');
  btn.innerHTML = icon(on ? 'soundOn' : 'soundOff', 3);
  btn.setAttribute('aria-label', on ? 'Mute sound' : 'Unmute sound');
  btn.setAttribute('aria-pressed', String(!on));
}

function setSetting(name, value) {
  store.setSetting(name, value);
  if (name === 'sound') {
    setSoundEnabled(value);
    if (value) {
      unlockAudio();
      sfx.click();
    }
    refreshSoundButton();
  }
}

function leaveToHome() {
  if (play && !play.round.done) {
    const msg =
      play.round.mode === 'daily'
        ? 'Leave this shift? Your answers are saved, but the clock on the current prompt keeps running.'
        : 'Abandon this Overtime round?';
    if (!window.confirm(msg)) return;
  }
  showHome();
}

// ---- wiring ----------------------------------------------------------------

function wire() {
  document.getElementById('btn-help').innerHTML = icon('help', 3);
  document.getElementById('btn-stats').innerHTML = icon('stats', 3);
  document.getElementById('btn-settings').innerHTML = icon('gear', 3);
  document.getElementById('brand-bolt').innerHTML = icon('bolt', 2);
  refreshSoundButton();

  document.getElementById('btn-help').addEventListener('click', openHelp);
  document.getElementById('btn-stats').addEventListener('click', openStats);
  document.getElementById('btn-settings').addEventListener('click', openSettings);
  document.getElementById('btn-sound').addEventListener('click', () => setSetting('sound', !store.get().settings.sound));
  document.getElementById('brand').addEventListener('click', leaveToHome);
  document.getElementById('modal-close').addEventListener('click', ui.closeModal);
  document.getElementById('modal').addEventListener('click', (e) => {
    if (e.target.id === 'modal') ui.closeModal(); // click on backdrop
  });

  document.getElementById('modal-body').addEventListener('click', (e) => {
    const sw = e.target.closest('[data-setting]');
    if (sw) {
      const name = sw.dataset.setting;
      const value = !store.get().settings[name];
      setSetting(name, value);
      sw.classList.toggle('on', value);
      sw.setAttribute('aria-checked', String(value));
      sw.textContent = value ? 'ON' : 'OFF';
      return;
    }
    if (e.target.closest('[data-action="reset"]')) {
      if (window.confirm('Reset all Krillowatt progress on this device? This cannot be undone.')) {
        store.resetAll();
        ui.closeModal();
        ui.toast('Progress reset.');
        if (!play) showHome();
      }
    }
  });

  app.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    const action = btn.dataset.action;
    if (action === 'daily') startDaily();
    else if (action === 'overtime') startOvertime();
    else if (action === 'daily-results') startDaily();
    else if (action === 'home') showHome();
  });

  const unlock = () => unlockAudio();
  window.addEventListener('pointerdown', unlock, { passive: true });
  window.addEventListener('keydown', unlock);
}

async function boot() {
  city = new City(document.getElementById('city-bg'));
  store.load();
  setSoundEnabled(store.get().settings.sound);
  wire();
  try {
    DATA = await loadPrompts();
  } catch (err) {
    app.innerHTML = `<div class="panel fatal" role="alert"><h2>POWER FAILURE</h2><p>Couldn't load the prompt data (${ui.esc(
      err.message
    )}).</p><p class="muted">If you opened index.html straight from disk, serve the folder over HTTP instead. See the README.</p></div>`;
    return;
  }
  if (DATA.prompts.length < ROUND_SIZE) {
    app.innerHTML = `<div class="panel fatal" role="alert"><h2>NOT ENOUGH PROMPTS</h2><p>Krillowatt needs at least ${ROUND_SIZE} valid prompts; found ${DATA.prompts.length}.</p></div>`;
    return;
  }
  showHome();
  if (!store.get().seenHelp) openHelp();
  if (!store.storageAvailable) ui.toast("Storage is blocked: progress won't be saved.", 4000);
}

boot();
