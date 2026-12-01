// Tiny chiptune bleeps with the Web Audio API. Silent if audio is unavailable.
let ctx = null;
let enabled = true;
let master = null;

export function setSoundEnabled(on) {
  enabled = !!on;
}

export function isSoundEnabled() {
  return enabled;
}

// Browsers only allow audio after a user gesture, so call this from a click/keydown.
export function unlockAudio() {
  if (!enabled) return;
  try {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.12;
      master.connect(ctx.destination);
    }
    if (ctx.state === 'suspended') ctx.resume();
  } catch {
    ctx = null;
  }
}

function tone(freq, start, dur, { type = 'square', vol = 1, slideTo = null } = {}) {
  if (!ctx || !enabled) return;
  const t0 = ctx.currentTime + start;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
  gain.gain.setValueAtTime(0.0001, t0);
  gain.gain.exponentialRampToValueAtTime(vol, t0 + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(gain).connect(master);
  osc.start(t0);
  osc.stop(t0 + dur + 0.02);
}

const NOTES = [523.25, 659.25, 783.99, 1046.5, 1318.5, 1567.98, 2093];

export const sfx = {
  click() {
    tone(880, 0, 0.04, { vol: 0.5 });
  },
  tick(urgent = false) {
    tone(urgent ? 1320 : 990, 0, 0.05, { vol: urgent ? 0.6 : 0.35 });
  },
  // One rising blip per battery cell as it charges, then a hit that grows with the tier.
  correct(tier, stepMs = 150) {
    const step = stepMs / 1000;
    for (let i = 0; i <= tier; i++) tone(NOTES[i], i * step, 0.09, { vol: 0.55 });
    const slam = (tier + 1) * step;
    const chord = [NOTES[tier], NOTES[Math.min(tier + 2, 6)], NOTES[Math.min(tier + 4, 6)] * (tier >= 3 ? 2 : 1)];
    chord.slice(0, tier >= 2 ? 3 : 2).forEach((f) => tone(f, slam, 0.18 + tier * 0.05, { vol: 0.5 + tier * 0.06 }));
    if (tier >= 3) tone(160, slam, 0.35, { type: 'triangle', vol: 0.9, slideTo: 45 }); // thump
    if (tier >= 4) tone(900, slam, 0.4, { type: 'sawtooth', vol: 0.25, slideTo: 2400 }); // zap
    if (tier >= 5) {
      for (let i = 0; i < 10; i++) tone(NOTES[6 - (i % 4)] * 2, slam + 0.2 + i * 0.05, 0.08, { type: 'triangle', vol: 0.45 });
    }
  },
  // A rejected guess: short and low, so retrying feels quick.
  reject() {
    tone(180, 0, 0.12, { type: 'square', vol: 0.35, slideTo: 120 });
  },
  // Misses sound like the power failing: a falling whine and a dull thud.
  wrong() {
    tone(420, 0, 0.6, { type: 'sawtooth', vol: 0.45, slideTo: 50 });
    tone(90, 0.05, 0.4, { type: 'triangle', vol: 0.8, slideTo: 35 });
  },
  timeout() {
    tone(330, 0, 0.1, { vol: 0.5 });
    tone(520, 0.12, 0.7, { type: 'sawtooth', vol: 0.45, slideTo: 45 });
    tone(80, 0.15, 0.45, { type: 'triangle', vol: 0.8, slideTo: 30 });
  },
  finish(good) {
    const seq = good ? [0, 1, 2, 3, 2, 3, 4] : [2, 1, 0];
    seq.forEach((n, i) => tone(NOTES[n], i * 0.11, 0.16, { vol: 0.6 }));
  },
};
