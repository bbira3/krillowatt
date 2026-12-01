// Full-screen isometric pixel city that evolves through a shift.
//  - Night falls from dusk (prompt 1) to midnight (prompt 7).
//  - Windows light up with your score.
//  - Landmarks are built but dark; each rarity tier you hit switches one on.
//  - Misses cause brownouts.
// Static geometry is drawn to an offscreen layer (with a depth buffer) only when
// something changes; moving parts are drawn each frame and depth-tested so
// buildings in front correctly hide them.
import { seededRandom } from './rng.js';
import { cityLife } from './city-life.js';

const TW = 8; // half tile width (px)
const TH = 4; // half tile height (px)
const BLOCK = 4; // 3 building tiles + 1 road tile
const SKY = -2; // depth-buffer values
const GROUND = -1;
const FLICKER_MS = 700;
const RISE = 0.2; // how much growth it takes a district to go from empty lot to full height

export const FEATURES = [
  'Porch lights',
  'Streetlights + tram',
  'Neon signs + traffic',
  'Ferris wheel + tower crane',
  'Power station + searchlights',
  'Fusion core: lightning + fireworks',
];

const PAL = {
  ground: '#0f1228',
  road: '#191d3a',
  dash: '#2a3062',
  plaza: '#1c2042',
  paver: '#232850',
  park: '#11261f',
  parkDot: '#173327',
  bodies: ['#2a3160', '#2f2b5e', '#243564', '#33365f', '#2b2a52'],
  lit: ['#ffd23f', '#ffe27a', '#ffb84d', '#fff1b8', '#bfe8ff'],
  steel: '#59618f',
  dormant: '#3a416b',
  beacon: '#ff4d6d',
  neon: ['#ff4d6d', '#3ee6ff', '#d36bff', '#3ccf74'],
  firework: ['#ff4d6d', '#ffd23f', '#3ee6ff', '#d36bff', '#3ccf74', '#fff6c8'],
};

// As the score climbs high, buildings turn into neon-trimmed glass towers.
const FUTURE = [
  { left: '#0f2547', right: '#163a6a', top: '#1d4f86', edge: '#3ee6ff', win: '#1a3560' }, // cyan glass
  { left: '#250f47', right: '#391a6a', top: '#4a2386', edge: '#ff4dd8', win: '#33205e' }, // magenta glass
  { left: '#0c2f3a', right: '#13485a', top: '#1a6075', edge: '#3cff9e', win: '#164050' }, // teal glass
  { left: '#1c1640', right: '#2a2260', top: '#38307e', edge: '#ffd23f', win: '#2a2458' }, // gold trim
];
const NEON_LIT = ['#e8fbff', '#7ef9ff', '#ff8ad8', '#c79bff', '#9dffcf', '#fff3a0'];
const NEON = ['#ff4dd8', '#3ee6ff', '#d36bff', '#3cff9e', '#ffd23f', '#ff4d6d'];

const clamp01 = (v) => Math.max(0, Math.min(1, v));
const hexRgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const rgb = (a) => `rgb(${a.map((v) => Math.max(0, Math.min(255, Math.round(v)))).join(',')})`;
const shade = (hex, f) => rgb(hexRgb(hex).map((v) => v * f));
// Packed RGBA (little-endian) colours for the pixel buffer, cached by string.
const u32cache = new Map();
function u32(color) {
  let v = u32cache.get(color);
  if (v === undefined) {
    const [r, g, b] = color.startsWith('#') ? hexRgb(color) : color.match(/\d+/g).map(Number);
    v = ((255 << 24) | (b << 16) | (g << 8) | r) >>> 0;
    u32cache.set(color, v);
  }
  return v;
}
const U = {
  lit: PAL.lit.map(u32),
  steel: u32(PAL.steel),
  porch: u32('#ffb84d'),
  porch2: u32('#ffe27a'),
  porchOff: u32('#2b2442'),
  trunk: u32('#3a2a2a'),
  leaf: u32('#1d4a35'),
  leafHi: u32('#2a6447'),
  field: u32('#101d1c'),
  fieldRow: u32('#152824'),
  dirt: u32('#241f30'),
  dirtDot: u32('#3a3045'),
  solar: u32('#1c3566'),
  solarHi: u32('#4a7fc8'),
  garden: u32('#1d4a35'),
  gardenHi: u32('#3a8a5a'),
  scaffold: u32('#ff8a3d'),
  future: FUTURE.map((f) => ({ left: u32(f.left), right: u32(f.right), top: u32(f.top), edge: u32(f.edge), win: u32(f.win) })),
  neonLit: NEON_LIT.map(u32),
};

const reducedMotion = () =>
  typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

// Cheap deterministic hash -> [0, 1)
function hash4(a, b, c, d) {
  let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x632be5ab, 0xc2b2ae35);
  h = Math.imul(h ^ (h >>> 13) ^ Math.imul(c + 0x2545f491, 0x27d4eb2f), 0x165667b1);
  h ^= Math.imul(d + 0x7f4a7c15, 0x9e3779b1);
  h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}

export class City {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.layer = document.createElement('canvas');
    this.lctx = this.layer.getContext('2d');
    this.reduced = reducedMotion();
    this.seed = 'home';
    this.levels = new Array(FEATURES.length).fill(0);
    this.onAt = new Array(FEATURES.length).fill(-1e9);
    this.power = 0.5;
    this.shownPower = 0.5;
    this.phaseFrom = this.phaseTo = 0.5;
    this.phaseStart = -1e9;
    this.ambient = false;
    this.cars = [];
    this.steam = [];
    this.fireworks = [];
    this.bolts = [];
    this.browning = [];
    this.dimUntil = 0;
    this.growth = 0.6;
    this.shownGrowth = 0.6;
    this.lastGrowthStep = 0;
    this.arcs = [];
    this.pendingArcs = [];
    this.flashes = [];
    this.blimp = { x: -30 };
    this.planes = [];
    this.nextPlane = 0;
    this.mask = document.createElement('canvas');
    this.mctx = this.mask.getContext('2d');
    this.tint = document.createElement('canvas');
    this.tctx = this.tint.getContext('2d');
    this.flickerUntil = 0;
    this.surgeUntil = 0;
    this.nextFirework = 0;
    this.nextBolt = 0;
    this.nextTwinkle = 0;
    this.twinkleOn = new Map();
    this.lastFrame = 0;
    this.lastPowerStep = 0;
    this.dirty = true;
    this.loop = this.loop.bind(this);
    let t = 0;
    window.addEventListener('resize', () => {
      clearTimeout(t);
      t = setTimeout(() => this.resize(), 150);
    });
    this.resize(true);
    this.raf = requestAnimationFrame(this.loop);
  }

  // ---- public API ------------------------------------------------------------

  // Reset to a fresh scene. `answers` rebuilds unlocks and brownouts from a shift.
  scene({ seed, phase = 1, power = 0, growth = null, ambient = false, features = [], answers = null, animate = false }) {
    const regenerate = seed !== this.seed || !this.buildings;
    this.seed = seed;
    this.ambient = ambient;
    this.levels.fill(0);
    this.onAt.fill(-1e9);
    for (const t of features) if (t >= 0) this.levels[t]++;
    this.power = this.shownPower = clamp01(power);
    this.growth = this.shownGrowth = clamp01(growth ?? power);
    this.setPhase(phase, false);
    this.cars = [];
    this.steam = [];
    this.fireworks = [];
    this.bolts = [];
    this.browning = [];
    this.arcs = [];
    this.pendingArcs = [];
    this.flyers = [];
    this.flashes = [];
    this.dimUntil = 0;
    if (regenerate) this.generate();
    else for (const b of this.buildings) b.dark = false;
    if (this.levels[2]) this.spawnCars();
    if (answers) this.applyAnswers(answers, { animate });
    this.dirty = true;
  }

  // 0 = dusk, 1 = midnight.
  setPhase(p, animate = true) {
    const now = performance.now();
    this.phaseFrom = this.currentPhase(now);
    this.phaseTo = clamp01(p);
    this.phaseStart = animate && !this.reduced ? now : -1e9;
  }

  setPower(fraction, animate = true) {
    const f = clamp01(fraction);
    if (animate && !this.reduced && f > this.shownPower) this.flickerUntil = performance.now() + FLICKER_MS;
    this.power = f;
    if (!animate || this.reduced) {
      this.shownPower = f;
      this.dirty = true;
    }
  }

  // A tier switches on its own landmark and every lower one that's still dark,
  // so a strong run lights up the whole city.
  unlock(tier, animate = true) {
    if (tier < 0 || tier >= FEATURES.length) return;
    const now = performance.now();
    for (let t = 0; t <= tier; t++) {
      if (t !== tier && this.levels[t]) continue;
      this.levels[t]++;
      if (animate) this.onAt[t] = now;
    }
    this.dirty = true;
    if (tier >= 2) this.spawnCars();
    if (tier === 5) this.nextFirework = 0;
  }

  // 0..1: how futuristic the city looks. Starts once the score is strong.
  futureLevel() {
    return clamp01((this.shownGrowth - 0.62) / 0.3);
  }

  // 0..1: how built-up the city is. Districts spread outward and towers climb as it rises.
  setGrowth(g, animate = true) {
    this.growth = clamp01(g);
    if (!animate || this.reduced) {
      this.shownGrowth = this.growth;
      this.dirty = true;
    }
  }

  // A miss trips the breaker: the city sags dark for a moment.
  breaker() {
    if (this.reduced) return;
    this.dimUntil = performance.now() + 1100;
  }

  brownout(instant = false) {
    if (!this.buildings) return;
    const candidates = this.buildings.filter((b) => b.onScreen && b.hc > 0 && !b.dark && !b.house && !b.spire);
    if (!candidates.length) return;
    const seedB = candidates[Math.floor(Math.random() * candidates.length)];
    const group = candidates.filter((b) => Math.abs(b.bx - seedB.bx) + Math.abs(b.by - seedB.by) <= 1).slice(0, 4);
    for (const b of group) {
      if (instant || this.reduced) b.dark = true;
      else this.browning.push({ b, at: performance.now() });
    }
    this.dirty = true;
  }

  applyAnswers(answers, { animate = false, stepMs = 260 } = {}) {
    answers.forEach((a, i) => {
      const apply = () => (a.tier >= 0 ? this.unlock(a.tier, animate) : this.brownout(!animate));
      if (animate) setTimeout(apply, i * stepMs);
      else apply();
    });
  }

  surge(ms = 1200) {
    if (!this.reduced) this.surgeUntil = performance.now() + ms;
  }

  // ---- layout ----------------------------------------------------------------

  resize(force = false) {
    const vw = window.innerWidth || 800;
    const vh = window.innerHeight || 600;
    const scale = Math.max(2, Math.min(6, Math.round(vw / 420)));
    const W = Math.ceil(vw / scale);
    const H = Math.ceil(vh / scale);
    // Ignore small height changes (mobile address bar) to avoid regenerating.
    if (!force && W === this.W && scale === this.scale && H <= this.H && H > this.H - 40) return;
    this.W = W;
    this.H = H;
    this.scale = scale;
    for (const c of [this.canvas, this.layer, this.mask, this.tint]) {
      c.width = W;
      c.height = H;
    }
    this.canvas.style.width = `${W * scale}px`;
    this.canvas.style.height = `${H * scale}px`;
    this.depth = new Float32Array(W * H);
    this.img = this.lctx.createImageData(W, H);
    this.buf = new Uint32Array(this.img.data.buffer);
    this.mimg = this.mctx.createImageData(W, H);
    this.mbuf = new Uint32Array(this.mimg.data.buffer);
    this.tintColor = null;
    const darkCount = this.buildings ? this.buildings.filter((b) => b.dark).length : 0;
    this.generate();
    if (darkCount) for (let i = 0; i < Math.ceil(darkCount / 3); i++) this.brownout(true);
    if (this.levels[2]) this.spawnCars();
    this.dirty = true;
  }

  p(gx, gy) {
    return [Math.round(this.cx + (gx - gy) * TW), Math.round(this.topY + (gx + gy) * TH)];
  }

  toGrid(sx, sy) {
    const a = (sx - this.cx) / TW;
    const b = (sy - this.topY) / TH;
    return [(a + b) / 2, (b - a) / 2];
  }

  generate() {
    const { W, H } = this;
    const rand = seededRandom(`${this.seed}:${W}x${H}`);
    const ri = (a, b) => a + Math.floor(rand() * (b - a + 1));
    this.cx = Math.round(W / 2);
    this.topY = Math.round(-W / 4 - 16);
    const need = ((H - this.topY) / TH + W / (2 * TW)) / 2;
    const blocks = Math.ceil(need / BLOCK) + 2;
    this.M = blocks * BLOCK + 1;


    // Landmarks go beside the content column on wide screens, along the bottom on narrow ones.
    // The game panel sits over the middle of the screen. The city is built as a ring
    // around it: growth starts at the panel's edges, the tallest towers flank it, and
    // every landmark sits where it can be seen.
    const colW = Math.ceil((window.innerWidth >= 720 ? 620 : 700) / this.scale);
    const side = (W - colW) / 2;
    const wide = side >= 42;
    const ui = wide ? { x0: side, x1: W - side, y1: Math.round(H * 0.68) } : { x0: 0, x1: W, y1: Math.round(H * 0.7) };
    this.ui = ui;
    const boxDist = (sx, sy) => Math.hypot(Math.max(ui.x0 - sx, 0, sx - ui.x1) / W, Math.max(sy - ui.y1, 0) / H);
    const hidden = (sx, sy) => sx > ui.x0 + 10 && sx < ui.x1 - 10 && sy < ui.y1 - 10;
    const targets = wide
      ? {
          ferris: [side * 0.5, H * 0.24],
          spire: [side * 0.45, H * 0.56],
          core: [side * 0.5, H * 0.86],
          plant: [W - side * 0.5, H * 0.3],
          site: [W - side * 0.5, H * 0.78],
        }
      : { spire: [W * 0.5, H * 0.87], ferris: [W * 0.2, H * 0.8], plant: [W * 0.78, H * 0.8], core: [W * 0.18, H * 0.95], site: [W * 0.8, H * 0.96] };
    const taken = new Set();
    this.lm = {};
    for (const [name, [sx, sy]] of Object.entries(targets)) {
      const [gx, gy] = this.toGrid(sx, sy);
      let bx = Math.max(0, Math.floor(gx / BLOCK));
      let by = Math.max(0, Math.floor(gy / BLOCK));
      while (taken.has(`${bx},${by}`)) bx++;
      taken.add(`${bx},${by}`);
      const cgx = bx * BLOCK + 2.5;
      const cgy = by * BLOCK + 2.5;
      const [ax, ay] = this.p(cgx, cgy);
      this.lm[name] = { bx, by, gx: bx * BLOCK + 1, gy: by * BLOCK + 1, ax, ay, d: cgx + cgy };
    }
    // Keep the blocks in front of each landmark open so it isn't hidden.
    const open = new Set();
    for (const { bx, by } of Object.values(this.lm)) for (const [dx, dy] of [[1, 0], [0, 1], [1, 1]]) open.add(`${bx + dx},${by + dy}`);

    // Blocks: downtown towers at the back, suburbs at the front, a few parks.
    this.buildings = [];
    this.trees = [];
    this.lamps = [];
    this.parks = [];
    this.plazas = [];
    this.lots = [];
    this.spireTower = null;
    // The town starts around the middle of the screen and spreads outward as it grows.
    const devOf = (sx, sy) => (hidden(sx, sy) ? 0 : clamp01((boxDist(sx, sy) - 0.03) / 0.42) * 0.85);
    let id = 0;
    for (let bx = 0; bx < blocks; bx++) {
      for (let by = 0; by < blocks; by++) {
        const ox = bx * BLOCK + 1;
        const oy = by * BLOCK + 1;
        const [csx, csy] = this.p(ox + 1.5, oy + 1.5);
        if (csx < -60 || csx > W + 60 || csy < -24 || csy > H + 90) continue;
        const [lx, ly] = this.p(bx * BLOCK + 0.5, by * BLOCK + 0.5);
        const dev = devOf(csx, csy);
        if ((bx + by) % 2 === 0 && lx > -4 && lx < W + 4 && ly > -4 && ly < H + 4) this.lamps.push({ gx: bx * BLOCK + 0.5, gy: by * BLOCK + 0.5, x: lx, y: ly, dev });
        if (this.lm.spire && bx === this.lm.spire.bx && by === this.lm.spire.by) {
          // the Krillowatt Tower: a podium now, a spire that rises with a great run
          this.plazas.push({ ox, oy });
          this.buildings.push(this.makeBuilding(id++, ox, oy, 3, 3, 7, rand, { bx, by, dev: 0, eco: null }));
          const tower = this.makeBuilding(id++, ox + 0.5, oy + 0.5, 2, 2, Math.min(130, Math.round(H * 0.62)), rand, { bx, by, dev: 0, spire: true, eco: null, antenna: 0, style: 'tall', bias: 1.3 });
          tower.d += 0.02;
          tower.onScreen = true;
          this.buildings.push(tower);
          this.spireTower = tower;
          continue;
        }
        if (taken.has(`${bx},${by}`)) {
          this.plazas.push({ ox, oy });
          continue;
        }
        if (open.has(`${bx},${by}`) && !taken.has(`${bx},${by}`)) {
          this.parks.push({ ox, oy });
          for (let i = 0; i < 3; i++) this.trees.push({ gx: ox + 0.3 + rand() * 2.4, gy: oy + 0.3 + rand() * 2.4 });
          continue;
        }
        const under = hidden(csx, csy);
        const near = clamp01(1 - boxDist(csx, csy) / 0.32);
        const front = !under && csy > H * 0.86;
        const roll = rand();
        if (roll < 0.09) {
          this.parks.push({ ox, oy });
          for (let i = 0; i < 4; i++) this.trees.push({ gx: ox + 0.3 + rand() * 2.4, gy: oy + 0.3 + rand() * 2.4 });
          continue;
        }
        if (front && roll < 0.5) {
          // suburb: four little houses
          for (const [dx, dy] of [[0, 0], [2, 0], [0, 2], [2, 2]]) {
            this.buildings.push(this.makeBuilding(id++, ox + dx, oy + dy, 1, 1, ri(3, 5), rand, { house: true, bx, by, dev }));
          }
          this.trees.push({ gx: ox + 1.5, gy: oy + 1.5 });
          this.lots.push({ ox, oy, dev });
          continue;
        }
        this.lots.push({ ox, oy, dev });
        const tall = () =>
          under ? 4 + Math.round(rand() * 6) : Math.round(8 + near ** 1.4 * 64 * (0.5 + rand()) + clamp01(1 - csy / H) * 18 * rand());
        const lots = [
          [[0, 0, 3, 3]],
          [[0, 0, 2, 3], [2, 0, 1, 3]],
          [[0, 0, 3, 2], [0, 2, 3, 1]],
          [[0, 0, 1, 3], [1, 0, 1, 3], [2, 0, 1, 3]],
          [[0, 0, 2, 2], [2, 0, 1, 2], [0, 2, 2, 1], [2, 2, 1, 1]],
        ][Math.floor(rand() * 5)];
        for (const [dx, dy, w, d] of lots) {
          const h = Math.max(5, Math.round(tall() * (w * d >= 4 ? 1 : 0.7)));
          this.buildings.push(this.makeBuilding(id++, ox + dx, oy + dy, w, d, h, rand, { bx, by, dev }));
        }
      }
    }
    this.buildings.sort((a, b) => a.d - b.d);
    this.trees.sort((a, b) => a.gx + a.gy - (b.gx + b.gy));
    const signable = this.buildings.filter((b) => b.onScreen && !b.house && b.h > 18);
    for (let i = 0; i < Math.min(6, signable.length); i++) {
      signable[Math.floor(rand() * signable.length)].sign = PAL.neon[i % PAL.neon.length];
    }

    // Roads that are on screen, for traffic and the tram.
    this.roads = [];
    for (let k = 0; k <= blocks; k++) {
      for (const axis of ['x', 'y']) {
        const line = k * BLOCK + 0.5;
        const pts = [0, this.M * 0.25, this.M * 0.5, this.M * 0.75, this.M].map((t) => (axis === 'x' ? this.p(t, line) : this.p(line, t)));
        if (pts.some(([x, y]) => x >= 0 && x < W && y >= 0 && y < H)) this.roads.push({ axis, line });
      }
    }
    const xRoads = this.roads.filter((r) => r.axis === 'x');
    this.tramRoad = xRoads.length
      ? xRoads.reduce((best, r) => (Math.abs(this.p(this.M / 2, r.line)[1] - H * 0.72) < Math.abs(this.p(this.M / 2, best.line)[1] - H * 0.72) ? r : best))
      : null;
    this.tramPos = this.M * 0.3;
    this.dirty = true;
  }

  makeBuilding(id, x0, y0, w, d, h, rand, extra = {}) {
    const base = PAL.bodies[Math.floor(rand() * PAL.bodies.length)];
    const b = {
      id,
      x0,
      y0,
      x1: x0 + w,
      y1: y0 + d,
      h,
      d: x0 + y0 + (w + d) / 2,
      left: shade(base, 0.72),
      right: shade(base, 1.0),
      top: shade(base, 1.12),
      edge: shade(base, 1.45),
      win: shade(base, 1.18),
      style: ['grid', 'grid', 'bands', 'sparse', 'tall'][Math.floor(rand() * 5)],
      bias: 0.7 + rand() * 0.6,
      antenna: !extra.house && h > 30 && rand() < 0.4 ? 3 + Math.floor(rand() * 6) : 0,
      ac: !extra.house && rand() < 0.6,
      eco: extra.house ? null : (() => {
        const r = rand();
        return h >= 24 && r < 0.45 ? 'mill' : r < 0.75 ? 'solar' : 'garden';
      })(),
      ecoAt: 0.3 + rand() * 0.6,
      futureAt: 0.62 + rand() * 0.3,
      futureStyle: Math.floor(rand() * FUTURE.length),
      futureSign: rand() < 0.4,
      dark: false,
      sign: null,
      ...extra,
    };
    if (b.house) {
      b.left = '#2a2442';
      b.right = '#352e55';
      b.top = '#5a2c3a';
      b.edge = '#7a3c48';
      b.porch = rand();
    }
    b.u = { left: u32(b.left), right: u32(b.right), top: u32(b.top), edge: u32(b.edge), win: u32(b.win) };
    const [nx] = this.p(b.x0, b.y0);
    const [ex] = this.p(b.x1, b.y0);
    const [wx] = this.p(b.x0, b.y1);
    const [, ny] = this.p(b.x0, b.y0);
    const [, sy] = this.p(b.x1, b.y1);
    b.onScreen = ex >= 0 && wx < this.W && sy >= 0 && ny - h < this.H;
    b.nx = nx;
    return b;
  }

  // ---- static layer ------------------------------------------------------------
  // Drawn straight into a pixel buffer (much faster than thousands of fillRects),
  // with a matching depth buffer for the moving parts drawn on top each frame.

  renderLayer() {
    const { W, H, depth, buf, mbuf } = this;
    buf.fill(0);
    mbuf.fill(0);
    depth.fill(SKY);
    this.twinkles = [];
    this.roofs = [];
    const g = this.shownGrowth;

    // ground: everything below the map's two far edges
    const ground = u32(PAL.ground);
    for (let x = 0; x < W; x++) {
      const top = Math.max(0, Math.ceil(this.topY + Math.abs(x - this.cx) / 2));
      for (let y = top; y < H; y++) {
        buf[y * W + x] = ground;
        depth[y * W + x] = GROUND;
      }
    }

    // roads: one 8px diagonal band per road line, with a dashed centre line
    const road = u32(PAL.road);
    const fl = this.futureLevel();
    const dash = u32(fl > 0.2 ? rgb(hexRgb(PAL.dash).map((v, i) => v + (hexRgb('#2fd6ff')[i] - v) * Math.min(1, (fl - 0.2) / 0.5))) : PAL.dash);
    const blocks = (this.M - 1) / BLOCK;
    for (let k = 0; k <= blocks; k++) {
      for (const sign of [1, -1]) {
        for (let x = 0; x < W; x++) {
          const y0 = Math.round(this.topY + (sign * (x - this.cx)) / 2 + 2 * TH * k * BLOCK);
          if (y0 + 8 < 0 || y0 >= H) continue;
          for (let y = Math.max(0, y0); y < Math.min(H, y0 + 8); y++) buf[y * W + x] = road;
          if ((x >> 2) % 2 === 0 && y0 + 4 >= 0 && y0 + 4 < H) buf[(y0 + 4) * W + x] = dash;
        }
      }
    }

    for (const p of this.parks) this.diamond(p.ox, p.oy, 3, 3, u32(PAL.park), u32(PAL.parkDot));
    for (const p of this.plazas) this.diamond(p.ox, p.oy, 3, 3, u32(PAL.plaza), u32(PAL.paver));
    // past the edge of town: dark fields; where it's being built: dirt lots
    for (const lot of this.lots) {
      if (g < lot.dev) this.diamond(lot.ox, lot.oy, 3, 3, U.field, U.fieldRow, true);
      else if (g < lot.dev + RISE) this.diamond(lot.ox, lot.oy, 3, 3, U.dirt, U.dirtDot);
    }

    // buildings and trees, back to front
    let ti = 0;
    const litHouses = this.levels[0] ? Math.min(1, 0.35 + 0.3 * this.levels[0]) : 0;
    for (const b of this.buildings) {
      while (ti < this.trees.length && this.trees[ti].gx + this.trees[ti].gy < b.d) this.tree(this.trees[ti++]);
      b.mill = null;
      b.beacon = null;
      b.signAt = null;
      b.vsign = null;
      b.fut = false;
      b.hc = 0;
      if (!b.onScreen) continue;
      if (b.spire) {
        b.hc = Math.round(10 + clamp01((g - 0.5) / 0.42) * (b.h - 10));
        this.prism(b, litHouses, g >= 0.6);
        continue;
      }
      const rise = clamp01((g - b.dev) / RISE);
      if (rise <= 0) continue;
      // downtown towers keep climbing as the city booms
      const boom = b.h > 30 ? 0.65 + 0.55 * g : 1;
      b.hc = Math.max(2, Math.round(b.h * (0.2 + 0.8 * rise) * boom));
      this.prism(b, litHouses, rise >= 1);
    }
    while (ti < this.trees.length) this.tree(this.trees[ti++]);

    this.lctx.putImageData(this.img, 0, 0);
    this.mctx.putImageData(this.mimg, 0, 0);
    this.tintColor = null;
  }

  // Flat diamond of tiles (parks, plazas) with a speckle pattern.
  diamond(ox, oy, w, d, color, dot, stripes = false) {
    const [wx, wy] = this.p(ox, oy + d);
    const [nx, ny] = this.p(ox, oy);
    const [ex] = this.p(ox + w, oy);
    const [sx, sy] = this.p(ox + w, oy + d);
    for (let x = Math.max(0, wx); x < Math.min(this.W, ex); x++) {
      const top = x < nx ? wy - ((x - wx) >> 1) : ny + ((x - nx) >> 1);
      const bot = x < sx ? wy + ((x - wx) >> 1) : sy - ((x - sx) >> 1);
      this.fillCol(x, top, bot - top, color, GROUND);
      if (dot && stripes) {
        for (let y = top; y < bot; y++) if (((x >> 1) + y) % 3 === 0) this.fillCol(x, y, 1, dot, GROUND);
      } else if (dot && x % 3 === 0) for (let y = top + 1 + (x % 2); y < bot; y += 4) this.fillCol(x, y, 1, dot, GROUND);
    }
  }

  fillCol(x, y, h, color, d) {
    if (x < 0 || x >= this.W || h <= 0) return;
    const y0 = Math.max(0, y);
    const y1 = Math.min(this.H, y + h);
    const { buf, depth, W } = this;
    for (let yy = y0, i = y0 * W + x; yy < y1; yy++, i += W) {
      buf[i] = color;
      depth[i] = d;
    }
  }

  prism(b, litHouses, done = true) {
    const h = b.hc;
    const [nx, ny] = this.p(b.x0, b.y0);
    const [ex] = this.p(b.x1, b.y0);
    const [sx, sy] = this.p(b.x1, b.y1);
    const [wx, wy] = this.p(b.x0, b.y1);
    const d = b.d;
    const fut = done && !b.house && !b.dark && this.shownGrowth >= b.futureAt;
    b.fut = fut;
    const lit = b.dark ? 0 : clamp01((fut ? 0.3 : 0.04) + this.shownPower * 0.95 * b.bias);
    const c = fut ? U.future[b.futureStyle] : b.u;
    const style = fut ? 'bands' : b.style;
    const topOf = (x) => (x < nx ? wy - ((x - wx) >> 1) : ny + ((x - nx) >> 1));
    const botOf = (x) => (x < sx ? wy + ((x - wx) >> 1) : sy - ((x - sx) >> 1));

    for (let x = wx; x < sx; x++) this.fillCol(x, wy + ((x - wx) >> 1) - h, h, c.left, d);
    for (let x = sx; x < ex; x++) this.fillCol(x, sy - ((x - sx) >> 1) - h, h, c.right, d);
    for (let x = wx; x < ex; x++) {
      const top = topOf(x);
      const bot = botOf(x);
      this.fillCol(x, top - h, bot - top, c.top, d);
      this.fillCol(x, bot - h - 1, 1, done ? c.edge : U.scaffold, d); // roof edge (orange while under construction)
    }
    this.fillCol(sx, sy - h, h, c.edge, d); // front corner

    if (b.house) {
      const on = b.porch < litHouses;
      this.fillCol(sx + 2, sy - 3, 1, on ? U.porch : U.porchOff, d);
      this.fillCol(wx + 3, wy - 2, 1, on ? U.porch2 : U.porchOff, d);
      return;
    }

    // windows on both faces (also written to the mask used for city-wide flashes)
    const faces = [
      [wx, sx, (x) => wy + ((x - wx) >> 1), 0],
      [sx, ex, (x) => sy - ((x - sx) >> 1), 1],
    ];
    const tall = style === 'tall' ? 2 : 1;
    const { mbuf, W } = this;
    for (const [a, z, base, face] of faces) {
      for (let x = a + 1, ci = 0; x < z - 1; x += 2, ci++) {
        const yb = base(x) - h;
        for (let r = 2, ri = 0; r < h - 2; r += 3, ri++) {
          if (style === 'sparse' && (ci + ri) % 2) continue;
          const on = hash4(b.id, face, ci, style === 'bands' ? ri * 31 + (ci >> 2) : ri) < lit;
          const ti = (b.id + ci + ri) % PAL.lit.length;
          const color = on ? (fut ? U.neonLit[(b.futureStyle + ri) % U.neonLit.length] : U.lit[ti]) : c.win;
          this.fillCol(x, yb + r, tall, color, d);
          if (style === 'bands') this.fillCol(x + 1, yb + r, 1, color, d);
          if (!b.dark && x >= 0 && x < W) {
            for (let k = 0; k < tall; k++) {
              const y = yb + r + k;
              if (y >= 0 && y < this.H) mbuf[y * W + x] = 0xffffffff;
            }
          }
          const tint = fut ? NEON_LIT[(b.futureStyle + ri) % NEON_LIT.length] : PAL.lit[ti];
          if (this.twinkles.length < 1600 && (ci * 7 + ri * 3 + b.id) % 4 === 0) this.twinkles.push({ x, y: yb + r, tint, d, b });
        }
      }
    }

    // roof: green kit appears as the city grows (solar, gardens, windmills), else clutter
    const [rx, ry] = this.p((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2);
    const eco = done && b.eco && this.shownGrowth > b.ecoAt ? b.eco : null;
    if (eco === 'solar' || eco === 'garden') {
      const [base, hi] = eco === 'solar' ? [U.solar, U.solarHi] : [U.garden, U.gardenHi];
      for (let x = wx + 2; x < ex - 2; x++) {
        const top = topOf(x) - h + 1;
        const bot = botOf(x) - h - 1;
        for (let y = top + 1; y < bot - 1; y++) {
          const pat = eco === 'solar' ? ((x >> 1) + y) % 3 === 0 : hash4(x, y, b.id, 7) < 0.25;
          this.fillCol(x, y, 1, pat ? hi : base, d + 0.01);
        }
      }
    } else if (b.ac && !eco) {
      this.fillCol(rx - 2, ry - h - 2, 2, c.edge, d + 0.01);
      this.fillCol(rx - 1, ry - h - 2, 2, c.edge, d + 0.01);
    }
    if (eco === 'mill') b.mill = [rx, ry - h];
    b.beacon = null;
    if (b.antenna && done && h > 20) {
      this.fillCol(rx, ry - h - b.antenna, b.antenna, U.steel, d + 0.01);
      b.beacon = [rx, ry - h - b.antenna - 1];
    }
    if (b.spire) b.topAt = [rx, ry - h];
    if (b.sign || (fut && b.futureSign)) b.signAt = done ? [nx - 3, ny - h - 6] : null;
    // a tall vertical neon sign down the front corner of future towers
    b.vsign = fut && b.futureSign && h > 22 ? [sx + 2, sy - h + 2, Math.min(16, h - 8)] : null;
    if (h > 8) this.roofs.push([rx, ry - h, d]);
  }

  tree(t) {
    const [x, y] = this.p(t.gx, t.gy);
    const d = t.gx + t.gy;
    this.fillCol(x, y - 2, 2, U.trunk, d);
    for (let dx = -1; dx <= 1; dx++) this.fillCol(x + dx, y - 5, 3, U.leaf, d);
    this.fillCol(x, y - 6, 2, U.leafHi, d);
  }

  // ---- per-frame drawing -------------------------------------------------------

  currentPhase(now) {
    const t = clamp01((now - this.phaseStart) / 1200);
    return this.phaseFrom + (this.phaseTo - this.phaseFrom) * t;
  }

  isOn(tier, now) {
    if (!this.levels[tier]) return false;
    if (now - this.onAt[tier] < FLICKER_MS) return Math.random() < 0.55;
    return true;
  }

  // Depth-tested pixel: hidden if a building nearer the viewer is already there.
  dot(x, y, color, d) {
    x = Math.round(x);
    y = Math.round(y);
    if (x < 0 || y < 0 || x >= this.W || y >= this.H) return;
    if (this.depth[y * this.W + x] > d) return;
    this.ctx.fillStyle = color;
    this.ctx.fillRect(x, y, 1, 1);
  }

  dline(x0, y0, x1, y1, color, d) {
    const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
    for (let i = 0; i <= n; i++) this.dot(x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n, color, d);
  }

  loop(now) {
    this.raf = requestAnimationFrame(this.loop);
    if (document.hidden || now - this.lastFrame < 80) return;
    const dt = Math.min(200, now - (this.lastFrame || now));
    this.lastFrame = now;

    // step lit windows toward the target so new lights appear in waves
    if (this.shownPower !== this.power && now - this.lastPowerStep > 120) {
      this.lastPowerStep = now;
      const delta = this.power - this.shownPower;
      this.shownPower = Math.abs(delta) < 0.02 ? this.power : this.shownPower + delta / 2;
      this.dirty = true;
    }
    if (this.shownGrowth !== this.growth && now - this.lastGrowthStep > 90) {
      this.lastGrowthStep = now;
      const delta = this.growth - this.shownGrowth;
      this.shownGrowth = Math.abs(delta) < 0.008 ? this.growth : this.shownGrowth + delta * 0.3;
      this.dirty = true;
    }
    for (const br of this.browning) {
      const t = now - br.at;
      const want = t > 800 ? true : Math.floor(t / 100) % 2 === 1;
      if (br.b.dark !== want) {
        br.b.dark = want;
        this.dirty = true;
      }
    }
    this.browning = this.browning.filter((br) => now - br.at <= 800);

    if (this.dirty) {
      this.dirty = false;
      this.renderLayer();
    }
    this.step(now, dt);
    this.draw(now);
  }

  step(now, dt) {
    this.stepLife(now, dt);
    if (this.reduced) return;
    const M = this.M;
    if (this.levels[1]) this.tramPos = (this.tramPos + dt * (0.0016 + 0.0006 * Math.min(3, this.levels[1]))) % (M + 3);
    for (const c of this.cars) {
      c.t += c.dir * c.speed * dt;
      if (c.t > M + 1) c.t = -1;
      if (c.t < -1) c.t = M + 1;
    }
    if (this.levels[4]) {
      const { ax, ay } = this.lm.plant;
      if (Math.random() < 0.4) this.steam.push({ x: ax - 9 + (Math.random() < 0.5 ? 0 : 14) + Math.random() * 4, y: ay - 26, age: 0 });
      for (const s of this.steam) {
        s.age += dt;
        s.y -= dt * 0.008;
        s.x += dt * 0.004;
      }
      this.steam = this.steam.filter((s) => s.age < 2600).slice(-60);
    }
    if (this.levels[5]) {
      if (now > this.nextFirework) {
        const n = 16 + this.levels[5] * 6;
        this.fireworks.push({
          x: 10 + Math.random() * (this.W - 20),
          y: 8 + Math.random() * this.H * 0.35,
          start: now,
          color: PAL.firework[Math.floor(Math.random() * PAL.firework.length)],
          parts: Array.from({ length: n }, (_, i) => ({ a: (i / n) * Math.PI * 2, v: 0.012 + Math.random() * 0.01 })),
        });
        this.nextFirework = now + 500 + (Math.random() * 900) / this.levels[5];
      }
      this.fireworks = this.fireworks.filter((f) => now - f.start < 1200);
      if (now > this.nextBolt) {
        const { ax, ay } = this.lm.core;
        const x0 = ax + 8;
        const y0 = ay - 30;
        const tx = x0 + (Math.random() - 0.5) * 60;
        const ty = Math.max(0, y0 - 40 - Math.random() * 40);
        const pts = [[x0, y0]];
        for (let i = 1; i <= 7; i++) pts.push([x0 + ((tx - x0) * i) / 7 + (Math.random() - 0.5) * 8, y0 + ((ty - y0) * i) / 7]);
        this.bolts.push({ pts, until: now + 170 });
        this.nextBolt = now + 600 + Math.random() * 1100;
      }
      this.bolts = this.bolts.filter((b) => now < b.until);
    }
  }

  spawnCars() {
    if (!this.roads || !this.roads.length) return;
    const want = Math.min(24, 4 + this.levels[2] * 5);
    while (this.cars.length < want) {
      const road = this.roads[Math.floor(Math.random() * this.roads.length)];
      const dir = Math.random() < 0.5 ? 1 : -1;
      this.cars.push({
        road,
        lane: dir > 0 ? 0.25 : 0.75,
        dir,
        t: Math.random() * this.M,
        speed: 0.0012 + Math.random() * 0.0014,
        color: PAL.neon[this.cars.length % PAL.neon.length],
      });
    }
  }

  draw(now) {
    const { ctx, W, H } = this;
    if (!this.buildings) return;
    const motion = !this.reduced;
    const phase = this.currentPhase(now);

    ctx.drawImage(this.layer, 0, 0);

    // dusk light washes the city warm; as night falls it cools and darkens
    if (phase < 1) {
      ctx.fillStyle = `rgba(255, 140, 100, ${0.12 * (1 - phase)})`;
      ctx.fillRect(0, 0, W, H);
    }
    ctx.fillStyle = `rgba(6, 8, 30, ${0.18 * phase})`;
    ctx.fillRect(0, 0, W, H);

    // How well you're doing sets the mood: a bad run stays gloomy, a great one glows.
    const pw = this.shownPower;
    ctx.fillStyle = `rgba(3, 4, 12, ${0.42 * (1 - pw) * (1 - pw)})`;
    ctx.fillRect(0, 0, W, H);
    const flv = this.futureLevel();
    if (flv > 0) {
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = `rgba(110, 50, 255, ${0.06 * flv})`;
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = `rgba(0, 210, 255, ${0.03 * flv})`;
      ctx.fillRect(0, 0, W, H);
      ctx.globalCompositeOperation = 'source-over';
    }
    if (pw > 0.35) {
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = `rgba(255, 180, 90, ${0.09 * ((pw - 0.35) / 0.65) ** 1.5})`;
      ctx.fillRect(0, 0, W, H);
      ctx.globalCompositeOperation = 'source-over';
    }

    this.drawTwinkles(now, motion);
    this.drawStreet(now, motion);
    this.drawLandmarks(now, motion);
    this.drawRoofs(now, motion);
    this.drawMills(now, motion);
    this.drawSpire(now, motion);
    this.drawSkyLife(now, motion);

    // breaker trip: the whole city sags dark, then recovers
    if (now < this.dimUntil) {
      const t = (this.dimUntil - now) / 1100;
      ctx.fillStyle = `rgba(2, 2, 8, ${0.62 * Math.min(1, t * 1.6)})`;
      ctx.fillRect(0, 0, W, H);
    }

    // searchlights, fireworks and lightning sit above everything
    if (this.isOn(4, now)) {
      const { ax, ay } = this.lm.plant;
      ctx.fillStyle = 'rgba(255, 240, 190, 0.11)';
      [ax + 10, ax - 14].forEach((sx, k) => {
        const a = -Math.PI / 2 + (motion ? Math.sin(now / 1800 + k * 2.2) * 0.6 : k ? 0.35 : -0.35);
        const sy = ay - 6;
        const L = H * 1.2;
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(sx + Math.cos(a - 0.06) * L, sy + Math.sin(a - 0.06) * L);
        ctx.lineTo(sx + Math.cos(a + 0.06) * L, sy + Math.sin(a + 0.06) * L);
        ctx.closePath();
        ctx.fill();
      });
    }
    for (const f of this.fireworks) {
      const age = now - f.start;
      ctx.globalAlpha = clamp01(1 - age / 1200);
      ctx.fillStyle = f.color;
      for (const p of f.parts) {
        const d = p.v * age;
        ctx.fillRect(Math.round(f.x + Math.cos(p.a) * d), Math.round(f.y + Math.sin(p.a) * d + age * age * 0.000008), 1, 1);
      }
      ctx.globalAlpha = 1;
    }
    for (const b of this.bolts) {
      for (let i = 1; i < b.pts.length; i++) this.dline(b.pts[i - 1][0], b.pts[i - 1][1], b.pts[i][0], b.pts[i][1], '#f3e6ff', 1e9);
    }
    this.drawElectric(now);
  }


  drawTwinkles(now, motion) {
    const tw = this.twinkles || [];
    if (!tw.length || !motion) return;
    const flickering = now < this.flickerUntil;
    const surging = now < this.surgeUntil;
    if (this.ambient && now > this.nextTwinkle) {
      this.nextTwinkle = now + 350;
      const t = tw[Math.floor(Math.random() * tw.length)];
      this.twinkleOn.set(t, now + 800 + Math.random() * 1600);
    }
    for (const [t, until] of this.twinkleOn) {
      if (now > until) this.twinkleOn.delete(t);
      else if (!t.b.dark) this.dot(t.x, t.y, Math.random() < 0.5 ? t.tint : t.b.win, t.d);
    }
    if (now < this.dimUntil) {
      for (let i = 0; i < Math.min(200, tw.length); i++) {
        const t = tw[Math.floor(Math.random() * tw.length)];
        this.dot(t.x, t.y, t.b.win, t.d + 0.01);
      }
    }
    if (flickering || surging) {
      const n = surging ? tw.length : Math.min(60, tw.length);
      for (let i = 0; i < n; i++) {
        const t = tw[surging ? i : Math.floor(Math.random() * tw.length)];
        if (!t.b.dark || surging) this.dot(t.x, t.y, Math.random() < 0.6 ? t.tint : '#fff6c8', t.d);
      }
    }
  }

  drawStreet(now, motion) {
    // streetlights at intersections + light pools (tier 1)
    const lampsOn = this.isOn(1, now);
    for (const l of this.lamps) {
      if (l.dev > this.shownGrowth) continue;
      const d = l.gx + l.gy;
      if (lampsOn) {
        this.ctx.globalAlpha = 0.22;
        for (let dx = -4; dx <= 4; dx++) {
          const span = 2 - Math.floor(Math.abs(dx) / 2);
          for (let dy = -span; dy <= span; dy++) this.dot(l.x + dx, l.y + dy, '#ffe27a', d);
        }
        this.ctx.globalAlpha = 1;
      }
      for (let y = 1; y <= 6; y++) this.dot(l.x, l.y - y, PAL.steel, d);
      this.dot(l.x + 1, l.y - 6, lampsOn ? '#fff1b8' : PAL.dormant, d);
    }

    // tram (tier 1)
    if (this.tramRoad) {
      const tramOn = this.isOn(1, now);
      const line = this.tramRoad.line;
      for (let i = 0; i < 26; i++) {
        const g = this.tramPos - i * 0.09;
        const [x, y] = this.p(g, line);
        const d = g + line + 0.3;
        this.dot(x, y - 1, tramOn ? '#c4561c' : '#2c3463', d);
        this.dot(x, y - 2, tramOn ? (i % 3 ? '#e07030' : '#fff1b8') : '#343c6e', d);
        this.dot(x, y - 3, tramOn ? '#9a3f14' : '#2c3463', d);
      }
    }

    // traffic (tier 2)
    const fl = this.futureLevel();
    for (const c of this.cars) {
      const lane = c.road.line - 0.5 + c.lane;
      const at = (t) => (c.road.axis === 'x' ? this.p(t, lane) : this.p(lane, t));
      const [x, y] = at(c.t);
      const d = (c.road.axis === 'x' ? c.t + lane : lane + c.t) + 0.2;
      const [hx, hy] = at(c.t + c.dir * 0.22);
      const [bx, by] = at(c.t - c.dir * 0.22);
      this.dot(x, y - 1, c.color, d);
      this.dot((x + hx) / 2, (y + hy) / 2 - 1, c.color, d);
      this.dot(hx, hy - 1, '#fff6c8', d);
      this.dot(bx, by - 1, '#ff4d6d', d);
      if (fl > 0.3) {
        for (let k = 1; k <= 5; k++) {
          const [tx, ty] = at(c.t - c.dir * (0.22 + k * 0.16));
          this.ctx.globalAlpha = (0.7 - k * 0.12) * fl;
          this.dot(tx, ty - 1, c.color, d);
        }
        this.ctx.globalAlpha = 1;
      }
    }
  }

  drawRoofs(now, motion) {
    const neonOn = this.isOn(2, now);
    const blinkBeacon = !motion || Math.floor(now / 900) % 2 === 0;
    for (const b of this.buildings) {
      if (!b.onScreen) continue;
      if (b.beacon && !b.dark && blinkBeacon) this.dot(b.beacon[0], b.beacon[1], PAL.beacon, b.d + 0.02);
      if (b.signAt) {
        const [x, y] = b.signAt;
        const future = b.fut && b.futureSign;
        const on = !b.dark && (future || neonOn) && (!motion || Math.sin(now / 260 + b.id) > -0.6);
        const color = future ? NEON[(Math.floor(now / 350) + b.id) % NEON.length] : b.sign || NEON[b.id % NEON.length];
        for (let dx = 0; dx < 7; dx++) for (let dy = 0; dy < 3; dy++) this.dot(x + dx, y + dy, on ? (dy === 1 && dx > 0 && dx < 6 ? '#fff6c8' : color) : PAL.dormant, b.d + 0.02);
        this.dot(x + 1, y + 3, PAL.steel, b.d + 0.02);
        this.dot(x + 5, y + 3, PAL.steel, b.d + 0.02);
      }
      if (b.vsign && !b.dark) {
        const [x, y, len] = b.vsign;
        const shift = motion ? Math.floor(now / 110) : 0;
        for (let i = 0; i < len; i++) {
          const col = NEON[(i + shift + b.id) % NEON.length];
          this.dot(x, y + i, col, b.d + 0.03);
          this.dot(x + 1, y + i, i % 3 === 1 ? '#ffffff' : col, b.d + 0.03);
        }
      }
    }
  }

  drawLandmarks(now, motion) {
    this.drawCore(now);
    this.drawSite(now);
    this.drawFerris(now, motion);
    this.drawPlant(now);
  }

  // Generic depth-tested iso box for landmark parts.
  box(gx, gy, w, d, h, colors, depth) {
    const [nx, ny] = this.p(gx, gy);
    const [ex] = this.p(gx + w, gy);
    const [sx, sy] = this.p(gx + w, gy + d);
    const [wx, wy] = this.p(gx, gy + d);
    for (let x = wx; x < ex; x++) {
      const groundTop = x < nx ? wy - ((x - wx) >> 1) : ny + ((x - nx) >> 1);
      const groundBot = x < sx ? wy + ((x - wx) >> 1) : sy - ((x - sx) >> 1);
      for (let y = groundTop - h; y < groundBot - h; y++) this.dot(x, y, colors.top, depth);
      for (let y = groundBot - h; y < groundBot; y++) this.dot(x, y, x < sx ? colors.left : colors.right, depth);
    }
    return { sx, sy, wx, wy, ex, nx, ny };
  }

  drawFerris(now, motion) {
    const { ax, ay, d } = this.lm.ferris;
    const on = this.isOn(3, now);
    const r = 13;
    const cy = ay - r - 4;
    const dd = d + 1;
    this.dline(ax, cy, ax - 7, ay, PAL.steel, dd);
    this.dline(ax, cy, ax + 7, ay, PAL.steel, dd);
    const a0 = on && motion ? now * 0.0005 : 0.3;
    for (let k = 0; k < 10; k++) {
      const a = a0 + (k * Math.PI) / 5;
      this.dline(ax, cy, ax + Math.cos(a) * r, cy + Math.sin(a) * r, on ? '#4a5185' : '#262c52', dd);
    }
    for (let k = 0; k < 64; k++) {
      const a = (k / 64) * Math.PI * 2;
      this.dot(ax + Math.cos(a) * r, cy + Math.sin(a) * r, on ? '#8f98d0' : PAL.dormant, dd);
    }
    for (let k = 0; k < 10; k++) {
      const a = a0 + (k * Math.PI) / 5;
      const color = on ? PAL.firework[(k + Math.floor(now / 400)) % PAL.firework.length] : '#2b3260';
      const x = ax + Math.cos(a) * r;
      const y = cy + Math.sin(a) * r + 1;
      this.dot(x, y, color, dd);
      this.dot(x + 1, y, color, dd);
      this.dot(x, y + 1, color, dd);
      this.dot(x + 1, y + 1, color, dd);
    }
    this.dot(ax, cy, on ? '#fff6c8' : PAL.steel, dd);
  }

  drawSite(now) {
    const s = this.lm.site;
    const on = this.levels[3] > 0;
    const grow = on ? clamp01((now - this.onAt[3]) / 1600) : 0;
    const h = Math.round(8 + (38 + (this.levels[3] - 1) * 6 - 8) * grow);
    const colors = { left: '#1f2550', right: '#2a3163', top: '#39407a' };
    const g = this.box(s.gx + 0.5, s.gy + 0.5, 2, 2, h, colors, s.d);
    const done = on && grow >= 1;
    for (const [a, z, base] of [
      [g.wx, g.sx, (x) => g.wy + ((x - g.wx) >> 1)],
      [g.sx, g.ex, (x) => g.sy - ((x - g.sx) >> 1)],
    ]) {
      for (let x = a + 1; x < z - 1; x += 2) {
        for (let r = 2; r < h - 2; r += 3) this.dot(x, base(x) - h + r, done ? PAL.lit[(x + r) % 4] : '#323a6e', s.d);
      }
    }
    if (!done) for (let x = g.wx; x < g.ex; x += 2) this.dot(x, (x < g.sx ? g.wy + ((x - g.wx) >> 1) : g.sy - ((x - g.sx) >> 1)) - h - 1, '#ff8a3d', s.d);
    // tower crane
    const [mx, my] = this.p(s.gx + 2.8, s.gy + 0.2);
    const mastTop = my - 58;
    this.dline(mx, my, mx, mastTop, PAL.steel, s.d);
    this.dline(mx + 1, my, mx + 1, mastTop, '#454c7a', s.d);
    this.dline(mx - 26, mastTop + 13, mx + 8, mastTop - 4, PAL.steel, s.d + 0.5);
    const hookX = mx - 14;
    const hookTop = mastTop + 7;
    const hookY = Math.max(hookTop + 2, g.ny - h - 6);
    this.dline(hookX, hookTop, hookX, hookY, '#4a5185', s.d + 0.5);
    for (let i = 0; i < 3; i++) this.dot(hookX - 1 + i, hookY + 1, '#ff8a3d', s.d + 0.5);
    if (Math.floor(now / 700) % 2 === 0) this.dot(mx + 8, mastTop - 5, PAL.beacon, s.d + 0.5);
  }

  drawPlant(now) {
    const { ax, ay, d } = this.lm.plant;
    const on = this.isOn(4, now);
    const profile = [9, 9, 8, 8, 7, 7, 7, 6, 6, 6, 6, 6, 6, 6, 7, 7, 7, 8];
    for (const [ox, oy, dd] of [[-9, -4, d - 0.4], [7, 2, d + 0.4]]) {
      const bx = ax + ox;
      const by = ay + oy;
      profile.forEach((hw, i) => {
        const y = by - i;
        for (let x = -hw; x <= hw; x++) this.dot(bx + x, y, x < -hw / 3 ? '#262d58' : x < hw / 3 ? '#303968' : '#3a4478', dd);
      });
      const tw = profile[profile.length - 1];
      for (let x = -tw + 1; x < tw; x++) this.dot(bx + x, by - profile.length, '#151a33', dd);
      if (on) for (let x = -3; x <= 3; x++) this.dot(bx + x, by - 5, '#ffb84d', dd);
    }
    // turbine hall and chimney
    const g = this.box(this.lm.plant.gx + 2.2, this.lm.plant.gy, 0.8, 1.6, 8, { left: '#1f2550', right: '#2a3163', top: '#39407a' }, d + 0.8);
    for (let x = g.sx + 1; x < g.ex - 1; x += 2) this.dot(x, g.sy - ((x - g.sx) >> 1) - 4, on ? '#ffd23f' : '#323a6e', d + 0.8);
    const [cx, cyb] = this.p(this.lm.plant.gx + 2.6, this.lm.plant.gy + 0.4);
    for (let y = 0; y < 30; y++) {
      this.dot(cx, cyb - 8 - y, '#2c3463', d + 0.7);
      this.dot(cx + 1, cyb - 8 - y, '#353e72', d + 0.7);
    }
    if (on && Math.floor(now / 500) % 2 === 0) this.dot(cx, cyb - 39, PAL.beacon, d + 0.7);
    for (const s of this.steam) {
      this.ctx.globalAlpha = clamp01(0.7 - s.age / 3700);
      this.ctx.fillStyle = '#c7cbe0';
      this.ctx.fillRect(Math.round(s.x), Math.round(s.y), s.age > 900 ? 3 : 2, 2);
    }
    this.ctx.globalAlpha = 1;
  }

  drawCore(now) {
    const { ax, ay, d } = this.lm.core;
    const on = this.isOn(5, now);
    const glow = on ? (Math.floor(now / 150) % 2 ? '#d36bff' : '#f0c4ff') : PAL.dormant;
    const R = 10;
    for (let y = 0; y <= R; y++) {
      const half = Math.floor(Math.sqrt(R * R - y * y) + 0.4);
      for (let x = -half; x <= half; x++) {
        const c = x < -half / 3 ? '#232a55' : x < half / 3 ? '#2c3463' : '#363f75';
        this.dot(ax - 4 + x, ay - y, y === 0 ? '#1c2244' : c, d);
      }
    }
    for (let x = -8; x <= 8; x++) this.dot(ax - 4 + x, ay - 3, on ? glow : '#2b3260', d);
    // Tesla coil
    const tx = ax + 8;
    for (let y = 0; y < 28; y++) {
      this.dot(tx, ay - 2 - y, PAL.steel, d + 0.5);
      this.dot(tx + 1, ay - 2 - y, '#454c7a', d + 0.5);
    }
    for (let x = -3; x <= 4; x++) {
      this.dot(tx + x, ay - 30, glow, d + 0.5);
      this.dot(tx + x, ay - 31, glow, d + 0.5);
    }
  }
}


Object.assign(City.prototype, cityLife);
