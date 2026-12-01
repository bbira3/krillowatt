// Markup builders and small DOM helpers. Everything that ends up in innerHTML
// goes through esc(), including prompt data and anything the player typed.
import { TIERS, MAX_SCORE, ROUND_SIZE, PROMPT_SECONDS, CHARGE_STEP_MS, tierInfo, ratingFor } from './config.js';
import { icon, meter, mascot, tierSquare } from './sprites.js';

export const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export const $ = (sel, root = document) => root.querySelector(sel);

// ---- toast & modal ---------------------------------------------------------

let toastTimer = null;
export function toast(message, ms = 2400) {
  const el = $('#toast');
  if (!el) return;
  el.textContent = message;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), ms);
}

export function openModal(title, bodyHtml, { onClose } = {}) {
  const dlg = $('#modal');
  $('#modal-title').textContent = title;
  $('#modal-body').innerHTML = bodyHtml;
  dlg.onclose = () => onClose && onClose();
  if (typeof dlg.showModal === 'function') {
    if (!dlg.open) dlg.showModal();
  } else {
    dlg.setAttribute('open', '');
  }
  return dlg;
}

export function closeModal() {
  const dlg = $('#modal');
  if (typeof dlg.close === 'function' && dlg.open) dlg.close();
  else dlg.removeAttribute('open');
}

// ---- shared bits -----------------------------------------------------------

const tierClass = (tier) => (tier >= 0 ? `tier-${tier}` : 'tier-miss');

export function pipsHtml(answers, total, currentIndex) {
  let out = '';
  for (let i = 0; i < total; i++) {
    const a = answers[i];
    const cls = a ? tierClass(a.tier) : i === currentIndex ? 'current' : 'todo';
    out += `<span class="pip ${cls}" aria-hidden="true"></span>`;
  }
  return `<div class="pips" role="img" aria-label="Prompt ${Math.min(currentIndex + 1, total)} of ${total}">${out}</div>`;
}

export function timerHtml() {
  let cells = '';
  for (let i = 0; i < PROMPT_SECONDS; i++) cells += '<span class="cell"></span>';
  return `<div class="timer ok" role="timer" aria-live="off">
    <span class="timer-icon">${icon('clock', 2)}</span>
    <div class="timer-cells">${cells}</div>
    <span class="timer-num">${PROMPT_SECONDS}</span>
  </div>`;
}

export function tierChip(tier, text = '') {
  const t = tierInfo(tier);
  return `<span class="chip ${tierClass(tier)}">${esc(text || t.name)}</span>`;
}

// ---- home ------------------------------------------------------------------

export function homeHtml({ shift, dateLabel, daily, streak, best, warnings }) {
  let dailyBody;
  if (daily.result) {
    const r = daily.result;
    dailyBody = `
      <div class="daily-done">
        <div class="done-score"><span class="num">${r.score}</span><span class="of">/${MAX_SCORE}</span></div>
        <div class="squares">${r.answers.map((a) => tierSquare(a.tier, 4)).join('')}</div>
      </div>
      <button class="btn btn-primary big" data-action="daily-results">${icon('stats', 2)} VIEW RESULTS</button>
      <p class="countdown">NEXT SHIFT IN <span data-countdown>--:--:--</span></p>`;
  } else if (daily.progress) {
    dailyBody = `
      <button class="btn btn-primary big" data-action="daily">${icon('play', 3)} RESUME ${daily.progress}/${ROUND_SIZE}</button>`;
  } else {
    dailyBody = `
      <button class="btn btn-primary big" data-action="daily">${icon('play', 3)} CLOCK IN</button>`;
  }

  const warn = warnings.length
    ? `<div class="panel warn-panel" role="alert"><b>Some prompt data didn't load:</b><ul>${warnings
        .map((w) => `<li>${esc(w)}</li>`)
        .join('')}</ul></div>`
    : '';

  return `
  <section class="screen home" aria-labelledby="home-title">
    <div class="hero">
      ${mascot(5)}
      <div class="hero-text">
        <h1 id="home-title" class="title" aria-label="Krillowatt"><span>KRILLO</span><span>WATT</span></h1>
      </div>
    </div>

    <div class="panel card daily-card">
      <div class="card-head">
        <span class="label">${icon('bolt', 2)} DAILY SHIFT #${shift}</span>
        <span class="date">${esc(dateLabel)}</span>
      </div>
      ${dailyBody}
    </div>

    <div class="panel card overtime-card">
      <div class="card-head"><span class="label">${icon('flame', 2)} OVERTIME</span></div>
      <button class="btn big" data-action="overtime">${icon('play', 3)} START OVERTIME</button>
    </div>

    <p class="streak-line">${icon('flame', 2)} STREAK <b>${streak}</b> <span class="sep">·</span> BEST <b>${best}</b></p>
    ${warn}
  </section>`;
}

// ---- play ------------------------------------------------------------------

export function playHtml(round) {
  const label = round.mode === 'daily' ? `SHIFT #${round.shift}` : 'OVERTIME';
  return `
  <section class="screen play" aria-label="Krillowatt round">
    <div class="hud">
      <span class="hud-mode">${label}</span>
      <span class="hud-count">PROMPT <b data-count>1</b>/${round.prompts.length}</span>
      <span class="hud-score">SCORE <b data-score>${round.score}</b></span>
    </div>
    <div data-pips>${pipsHtml(round.answers, round.prompts.length, round.index)}</div>
    <div class="panel prompt-card" data-prompt-card>
      <div class="category" data-category></div>
      <h2 class="prompt-text" data-prompt-text></h2>
      <p class="hint" data-hint></p>
    </div>
    <div data-timer>${timerHtml()}</div>
    <div class="answer-zone" data-zone></div>
  </section>`;
}

export function answerFormHtml() {
  return `
    <form class="answer-form" data-form autocomplete="off">
      <label class="sr-only" for="answer">Your answer</label>
      <input id="answer" name="answer" type="text" inputmode="text" maxlength="60"
        autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false"
        enterkeyhint="send" placeholder="Type an answer…" />
      <button class="btn btn-primary zap" type="submit">${icon('bolt', 2)} ZAP</button>
    </form>
    <div class="suggest" data-suggest hidden>
      <span class="suggest-q">Did you mean</span>
      <span><button class="suggest-btn" type="button" data-accept></button>?</span>
      <span class="suggest-keys"><kbd>ENTER</kbd> again to accept</span>
    </div>
    <div class="form-foot">
      <button class="btn btn-ghost small" type="button" data-action="pass">PASS</button>
      <span class="form-tip" data-tip aria-live="polite"></span>
    </div>
    <div class="tries" data-tries hidden></div>`;
}

export function revealHtml(answer, rarer, { isLast, autoAdvance }) {
  const t = tierInfo(answer.tier);
  let headline;
  let said = '';
  if (answer.status === 'correct') {
    headline = `<div class="tier-name">${esc(t.name.toUpperCase())}</div><div class="pts"><span class="rarity">${esc(
      t.rarity.toUpperCase()
    )}</span> +${t.points}</div>`;
    // Only say "counted as" when it adds something (typo fix or alias), not for case or plurals.
    const typed = answer.input.toLowerCase();
    const canon = (answer.name || '').toLowerCase();
    const shown = canon && (answer.fuzzy || ![canon, `${canon}s`, `${canon}es`].includes(typed));
    said = shown ? `<p class="said"><b>${esc(answer.input)}</b> → counted as <b>${esc(answer.name)}</b></p>` : '';
  } else {
    const title = { timeout: "TIME'S UP", pass: 'PASSED', wrong: 'NO POWER' }[answer.status] || 'NO POWER';
    headline = `<div class="tier-name">${title}</div><div class="pts">+0</div>`;
    if (answer.status === 'wrong') {
      said = `<p class="said"><b>${esc(answer.input)}</b>${answer.reason ? `: ${esc(answer.reason)}` : " isn't on our grid."}</p>`;
    } else if (answer.status === 'timeout') {
      said = '<p class="said">The breaker tripped before you found one.</p>';
    }
  }
  if (answer.status !== 'correct' && answer.misses && answer.misses.length) {
    said += `<p class="said tried">Tried: ${answer.misses
      .map((m) => `<s>${esc(m)}</s>`)
      .join(', ')}</p>`;
  }

  const heading =
    answer.tier >= TIERS.length - 1 ? 'OTHER KRILLOWATT ANSWERS' : answer.tier >= 0 ? 'RARER FINDS' : 'YOU COULD HAVE SAID';
  const chips = rarer.length
    ? `<div class="rarer"><h3>${heading}</h3><ul>${rarer
        .map((e) => `<li>${tierChip(e.tier, e.name)}<span class="chip-unit">${TIERS[e.tier].points}</span></li>`)
        .join('')}</ul></div>`
    : '';

  return `
    <div class="panel reveal ${tierClass(answer.tier)}" data-reveal aria-live="polite" style="--charge:${
      answer.tier >= 0 ? (answer.tier + 1) * CHARGE_STEP_MS : 0
    }ms">
      <div class="reveal-top">
        ${meter(answer.tier, 4, 'reveal-meter', { charge: true, stepMs: CHARGE_STEP_MS })}
        <div class="reveal-head">${headline}</div>
      </div>
      ${said}
      ${chips}
      <div class="reveal-actions">
        <button class="btn btn-primary" data-action="next">${isLast ? 'SEE RESULTS' : 'NEXT'} ${icon('play', 2)}</button>
        ${autoAdvance ? '<div class="auto-bar" aria-hidden="true"><span></span></div>' : ''}
      </div>
    </div>`;
}

// ---- results ---------------------------------------------------------------

export function resultsHtml(result, rows, { fresh }) {
  const title = result.mode === 'daily' ? `SHIFT #${result.shift} COMPLETE` : 'OVERTIME COMPLETE';
  const rating = ratingFor(result.score);
  const list = rows
    .map(
      (r, i) => `
      <li class="row ${tierClass(r.answer.tier)}">
        <button class="row-main" type="button" aria-expanded="false" data-row="${i}">
          <span class="row-n">${i + 1}</span>
          <span class="row-q">${esc(r.text)}</span>
          <span class="row-a">${
            r.answer.name || r.answer.input || (r.answer.misses || []).length
              ? esc(r.answer.name || r.answer.input || r.answer.misses.join(', '))
              : '<i>no answer</i>'
          }</span>
          <span class="row-t">${meter(r.answer.tier, 2)}<b>${r.answer.points}</b></span>
        </button>
        <div class="row-detail" hidden></div>
      </li>`
    )
    .join('');

  const actions =
    result.mode === 'daily'
      ? `<button class="btn btn-primary" data-action="share">${icon('share', 2)} SHARE</button>
         <button class="btn" data-action="home">${icon('home', 2)} HOME</button>`
      : `<button class="btn btn-primary" data-action="overtime">${icon('play', 2)} ANOTHER ROUND</button>
         <button class="btn" data-action="share">${icon('share', 2)} SHARE</button>
         <button class="btn" data-action="home">${icon('home', 2)} HOME</button>`;

  return `
  <section class="screen results ${fresh ? 'fresh' : ''}" aria-labelledby="results-title">
    <h1 id="results-title" class="results-title">${title}</h1>
    <div class="panel score-panel">
      <div class="big-score"><span class="num" data-final-score>${result.score}</span><span class="of">/${MAX_SCORE}</span></div>
      <div class="rating">${esc(rating.name.toUpperCase())}</div>
      <div class="squares">${result.answers.map((a) => tierSquare(a.tier, 5)).join('')}</div>
    </div>
    <div class="actions">${actions}</div>
    ${result.mode === 'daily' ? '<p class="countdown">NEXT SHIFT IN <span data-countdown>--:--:--</span></p>' : ''}
    <h2 class="section-title">BREAKDOWN</h2>
    <ol class="breakdown">${list}</ol>
  </section>`;
}

export function rowDetailHtml(prompt) {
  if (!prompt) return '<p class="muted">This prompt is no longer in the data files.</p>';
  const byTier = TIERS.map(() => []);
  for (const e of prompt.matcher.entries) byTier[e.tier].push(e.name);
  return byTier
    .map((names, t) => {
      if (!names.length) return '';
      const sample = names.slice(0, 6);
      const more = names.length - sample.length;
      return `<div class="detail-tier">${tierChip(t)}<span>${sample.map(esc).join(', ')}${
        more > 0 ? ` <i>+${more} more</i>` : ''
      }</span></div>`;
    })
    .join('');
}

// ---- modals ----------------------------------------------------------------

export function helpHtml() {
  const rows = TIERS.map(
    (t, i) => `<tr class="tier-${i}"><td>${meter(i, 2)}</td><td>${esc(t.name)}</td><td class="pts">${t.points}</td></tr>`
  ).join('');
  return `
    <p>Every prompt has <b>lots</b> of correct answers. Common answers earn a trickle of power. Rare ones light up the city.</p>
    <ul class="rules">
      <li>${icon('bolt', 2)} <span>${ROUND_SIZE} prompts per shift, <b>${PROMPT_SECONDS} seconds</b> each.</span></li>
      <li>${icon('check', 2)} <span><b>Keep guessing</b>: wrong answers cost nothing but time. Your first correct answer locks in.</span></li>
      <li>${icon('cross', 2)} <span>Pass or run out of time and you score 0.</span></li>
      <li>${icon('help', 2)} <span>Plurals, capitals and "the" don't matter. Close to a real answer? We'll suggest it: press <b>ENTER</b> again (or tap it) to accept.</span></li>
    </ul>
    <table class="tier-table"><thead><tr><th></th><th>Tier</th><th>Points</th></tr></thead><tbody>${rows}</tbody></table>
    <p><b>Daily Shift:</b> the same ${ROUND_SIZE} prompts for everyone, once per day. Come back tomorrow to keep your streak.</p>
    <p><b>Overtime:</b> unlimited random rounds. Today's Daily prompts are held back until you've played them. Turn on <b>Expert prompts</b> in Settings for the specialist ones.</p>
    <p class="muted">Rarity tiers are curated estimates of how many players would think of each answer.</p>`;
}

export function statsHtml(state, streak) {
  const d = state.daily;
  const o = state.overtime;
  const avg = (total, n) => (n ? Math.round(total / n) : 0);
  const tile = (label, value) => `<div class="stat"><b>${value}</b><span>${label}</span></div>`;
  const dist = (counts) => {
    const max = Math.max(1, ...counts);
    const labels = ['Miss', ...TIERS.map((t) => t.unit)];
    return `<div class="dist">${counts
      .map((c, i) => {
        const tier = i - 1;
        const w = Math.round((c / max) * 100);
        return `<div class="dist-row ${tierClass(tier)}"><span class="dist-label">${labels[i]}</span><span class="dist-bar"><span style="width:${Math.max(w, c ? 4 : 0)}%"></span></span><span class="dist-n">${c}</span></div>`;
      })
      .join('')}</div>`;
  };
  return `
    <h3 class="stat-head">${icon('bolt', 2)} DAILY SHIFTS</h3>
    <div class="stat-grid">
      ${tile('Shifts', d.played)}${tile('Streak', streak)}${tile('Best streak', d.maxStreak)}${tile('Avg score', avg(d.totalScore, d.played))}${tile('Best score', d.bestScore)}
    </div>
    ${dist(d.tierCounts)}
    <h3 class="stat-head">${icon('flame', 2)} OVERTIME</h3>
    <div class="stat-grid">
      ${tile('Rounds', o.played)}${tile('Avg score', avg(o.totalScore, o.played))}${tile('Best score', o.bestScore)}
    </div>
    ${o.played ? dist(o.tierCounts) : ''}`;
}

export function settingsHtml(settings, storageOk) {
  const toggle = (name, label, on, note) => `
    <label class="setting">
      <span><b>${label}</b><small>${note}</small></span>
      <button class="switch ${on ? 'on' : ''}" type="button" role="switch" aria-checked="${on}" data-setting="${name}">${on ? 'ON' : 'OFF'}</button>
    </label>`;
  return `
    ${toggle('sound', 'Sound effects', settings.sound, 'Chiptune bleeps for answers and the timer.')}
    ${toggle('autoAdvance', 'Auto-advance', settings.autoAdvance, 'Move to the next prompt a few seconds after each reveal.')}
    ${toggle('expert', 'Expert prompts', settings.expert, 'Add the specialist prompts (truss types, CPU instruction sets…) to Overtime.')}
    <div class="setting danger">
      <span><b>Reset progress</b><small>Clears streaks, stats and today's result on this device.</small></span>
      <button class="btn small" type="button" data-action="reset">RESET</button>
    </div>
    ${storageOk ? '' : '<p class="muted">Your browser is blocking storage, so progress lasts only until you close this tab.</p>'}`;
}

export function shareFallbackHtml(text) {
  return `<p>Copy your result below:</p><textarea class="share-text" readonly rows="5">${esc(text)}</textarea>`;
}
