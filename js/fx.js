// "Impact" effects for the reveal: the rarer the answer, the bigger the jolt.
import { TIERS, CHARGE_STEP_MS } from './config.js';
import { esc } from './ui.js';

const reducedMotion = () =>
  typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

// How long the battery takes to charge up to this tier before the tier slams in.
export function chargeMs(tier) {
  return tier >= 0 ? (tier + 1) * CHARGE_STEP_MS : 200;
}

function restartClass(el, cls, ms) {
  if (!el) return;
  el.classList.remove(cls);
  void el.offsetWidth;
  el.classList.add(cls);
  setTimeout(() => el.classList.remove(cls), ms);
}

// Rubber-stamp the tier across the prompt card, sized by rarity.
export function stamp(card, answer) {
  if (!card) return;
  card.querySelector('.stamp')?.remove();
  const t = answer.tier;
  const el = document.createElement('div');
  if (t >= 0) {
    const info = TIERS[t];
    el.className = `stamp tier-${t} s${t}`;
    el.innerHTML = `<b>${esc(info.name.toUpperCase())}</b>`;
    card.classList.add('lit', `tier-${t}`);
  } else {
    const label = { timeout: "TIME'S UP", pass: 'PASSED' }[answer.status] || 'NO POWER';
    el.className = 'stamp tier-miss s0';
    el.innerHTML = `<b>${label}</b>`;
  }
  el.setAttribute('aria-hidden', 'true');
  card.appendChild(el);
}

// Tier-coloured flash, screen jolt and (for the very top) a full legendary surge.
export function jolt(tier) {
  if (tier < 0) return;
  const body = document.body;
  const flash = [0, 0.08, 0.14, 0.24, 0.38, 0.6][tier];
  body.style.setProperty('--flash-color', TIERS[tier].color);
  body.style.setProperty('--flash-opacity', String(flash));
  restartClass(body, 'flash', 500);
  if (reducedMotion()) return;
  const level = tier >= 5 ? 3 : tier >= 4 ? 2 : tier >= 3 ? 1 : 0;
  if (level) restartClass(document.getElementById('app'), `jolt-${level}`, 520);
  if (tier >= 5) restartClass(body, 'legendary', 1800);
}

// Pixel sparks bursting out of an element (the reveal battery).
export function burst(anchor, tier) {
  if (!anchor || tier < 2 || reducedMotion()) return;
  const count = [0, 0, 8, 14, 22, 40][tier];
  const rect = anchor.getBoundingClientRect();
  const layer = document.createElement('div');
  layer.className = 'burst';
  layer.style.left = `${rect.left + rect.width / 2}px`;
  layer.style.top = `${rect.top + rect.height / 2}px`;
  const colors = [TIERS[tier].color, '#fff6c8', TIERS[tier].color, '#ffd23f'];
  for (let i = 0; i < count; i++) {
    const s = document.createElement('span');
    const angle = Math.random() * Math.PI * 2;
    const dist = 40 + Math.random() * (50 + tier * 30);
    s.style.setProperty('--dx', `${Math.round(Math.cos(angle) * dist)}px`);
    s.style.setProperty('--dy', `${Math.round(Math.sin(angle) * dist)}px`);
    s.style.background = colors[i % colors.length];
    s.style.animationDelay = `${Math.round(Math.random() * 90)}ms`;
    if (Math.random() < 0.3) s.classList.add('big');
    layer.appendChild(s);
  }
  document.body.appendChild(layer);
  setTimeout(() => layer.remove(), 1200);
}

// "+60" rising from the HUD score, in the tier colour.
export function floatPoints(anchor, tier) {
  if (!anchor || tier < 0) return;
  const rect = anchor.getBoundingClientRect();
  const el = document.createElement('div');
  el.className = `score-pop tier-${tier}`;
  el.textContent = `+${TIERS[tier].points}`;
  el.style.left = `${rect.left + rect.width / 2}px`;
  el.style.top = `${rect.top}px`;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 1100);
}

// Tick a number up from `from` to `to`.
export function countUp(el, from, to, ms = 500) {
  if (!el) return;
  if (reducedMotion() || from === to) {
    el.textContent = String(to);
    return;
  }
  const start = performance.now();
  const step = (now) => {
    const t = Math.min(1, (now - start) / ms);
    el.textContent = String(Math.round(from + (to - from) * t));
    if (t < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
  restartClass(el, 'bump', 400);
}

// Giant screen-wide tier callout for the big hits (Megawatt and up).
export function callout(tier, streak = 0) {
  if (tier < 3) return;
  document.querySelector('.callout')?.remove();
  const el = document.createElement('div');
  el.className = `callout tier-${tier}`;
  el.setAttribute('aria-hidden', 'true');
  const word = esc(TIERS[tier].name.toUpperCase());
  el.innerHTML = `<b>${word}${tier >= 5 ? '!!' : '!'}</b>${streak >= 2 ? `<small>SURGE ×${streak}</small>` : ''}`;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), tier >= 5 ? 1700 : 1200);
}

// A miss: the interface drains of colour for a moment, like the power just dipped.
export function trip() {
  restartClass(document.body, 'tripped', 900);
  if (!reducedMotion()) restartClass(document.getElementById('app'), 'jolt-1', 400);
}
