// Extra city life, mixed into City.prototype (see city.js):
//  - electrify(): big answers send lightning across the rooftops while every
//    window in the city flashes (rainbow for Krillowatt)
//  - rooftop windmills and the Krillowatt Tower crown
//  - a blimp and passing planes
import { TIERS } from './config.js';

const RAINBOW = ['#ff4d6d', '#ff8a3d', '#ffd23f', '#3ccf74', '#3ee6ff', '#4f9cf0', '#d36bff'];
const clamp01 = (v) => Math.max(0, Math.min(1, v));

export const cityLife = {
  electrify(cssX, cssY, tier, streak = 0) {
    if (this.reduced || tier < 2) return;
    const now = performance.now();
    const x = cssX / this.scale;
    const y = cssY / this.scale;
    const hot = Math.min(3, streak);
    const arcs = Math.round([0, 0, 3, 6, 10, 16][tier] * (1 + hot * 0.35));
    const span = 350 + tier * 170;
    for (let i = 0; i < arcs; i++) this.pendingArcs.push({ at: now + (i / arcs) * span, x, y, tier });
    const pulses = tier >= 5 ? 4 : tier >= 4 ? 3 : tier >= 3 ? 2 : 1;
    const strength = Math.min(1, 0.4 + (tier - 2) * 0.17 + hot * 0.1);
    for (let i = 0; i < pulses; i++) {
      this.flashes.push({ start: now + 80 + i * 230, dur: 650, color: tier >= 5 ? 'rainbow' : TIERS[tier].color, strength: strength * (1 - i * 0.12) });
    }
    if (tier >= 4) this.surgeUntil = now + 500 + (tier - 3) * 400;
  },

  // Jagged bolt from a point to a rooftop, with a side branch.
  makeArc(x0, y0, x1, y1, tier) {
    const len = Math.hypot(x1 - x0, y1 - y0);
    const n = Math.max(4, Math.round(len / 7));
    const jag = 2 + tier * 0.6;
    const pts = [[x0, y0]];
    for (let i = 1; i < n; i++) {
      const t = i / n;
      pts.push([x0 + (x1 - x0) * t + (Math.random() - 0.5) * jag * 2, y0 + (y1 - y0) * t + (Math.random() - 0.5) * jag * 2]);
    }
    pts.push([x1, y1]);
    const branches = [];
    if (n > 5) {
      const from = pts[Math.floor(n * (0.3 + Math.random() * 0.4))];
      const bl = [[...from]];
      let [bx, by] = from;
      const ang = Math.atan2(y1 - y0, x1 - x0) + (Math.random() < 0.5 ? -1 : 1) * (0.6 + Math.random() * 0.6);
      for (let i = 0; i < 3 + Math.floor(Math.random() * 3); i++) {
        bx += Math.cos(ang) * 6 + (Math.random() - 0.5) * 4;
        by += Math.sin(ang) * 6 + (Math.random() - 0.5) * 4;
        bl.push([bx, by]);
      }
      branches.push(bl);
    }
    return { pts, branches, color: tier >= 5 ? RAINBOW[Math.floor(Math.random() * RAINBOW.length)] : TIERS[tier].color, born: performance.now(), life: 160 + Math.random() * 90, hit: [x1, y1] };
  },

  stepLife(now, dt) {
    // release queued arcs
    if (this.pendingArcs.length) {
      const due = this.pendingArcs.filter((a) => now >= a.at);
      this.pendingArcs = this.pendingArcs.filter((a) => now < a.at);
      for (const a of due) {
        const roofs = this.roofs || [];
        if (!roofs.length) continue;
        // prefer rooftops away from the battery so bolts fly across the city
        let target = roofs[Math.floor(Math.random() * roofs.length)];
        for (let k = 0; k < 3; k++) {
          const c = roofs[Math.floor(Math.random() * roofs.length)];
          if (Math.hypot(c[0] - a.x, c[1] - a.y) > Math.hypot(target[0] - a.x, target[1] - a.y)) target = c;
        }
        this.arcs.push(this.makeArc(a.x, a.y, target[0], target[1], a.tier));
        // and sometimes a second hop from that roof to a neighbour
        if (Math.random() < 0.5) {
          const near = roofs[Math.floor(Math.random() * roofs.length)];
          if (Math.hypot(near[0] - target[0], near[1] - target[1]) < 90) this.arcs.push(this.makeArc(target[0], target[1], near[0], near[1], a.tier));
        }
      }
    }
    this.arcs = this.arcs.filter((a) => now - a.born < a.life);
    this.flashes = this.flashes.filter((f) => now < f.start + f.dur);

    // a blimp once the city has grown, and the odd plane
    if (this.shownGrowth > 0.5) {
      this.blimp.x += dt * 0.006;
      if (this.blimp.x > this.W + 30) this.blimp.x = -30;
    }
    if (now > this.nextPlane) {
      const dir = Math.random() < 0.5 ? 1 : -1;
      this.planes.push({ x: dir > 0 ? -6 : this.W + 6, y: 4 + Math.random() * this.H * 0.16, dir, speed: 0.025 + Math.random() * 0.015 });
      this.nextPlane = now + 9000 + Math.random() * 9000;
    }
    for (const p of this.planes) p.x += p.dir * p.speed * dt;
    this.planes = this.planes.filter((p) => p.x > -10 && p.x < this.W + 10);

    // flying cars zip over the rooftops once the city goes futuristic
    const fl = this.futureLevel();
    this.flyers = this.flyers || [];
    const want = fl > 0.4 ? Math.round(2 + fl * 7) : 0;
    if (this.flyers.length < want && Math.random() < 0.04) {
      const dir = Math.random() < 0.5 ? 1 : -1;
      this.flyers.push({
        x: dir > 0 ? -8 : this.W + 8,
        y: this.H * (0.08 + Math.random() * 0.7),
        dir,
        rise: (Math.random() - 0.5) * 0.008,
        speed: 0.02 + Math.random() * 0.03,
        color: RAINBOW[Math.floor(Math.random() * RAINBOW.length)],
      });
    }
    for (const f of this.flyers) {
      f.x += f.dir * f.speed * dt;
      f.y += f.rise * dt;
    }
    this.flyers = this.flyers.filter((f) => f.x > -12 && f.x < this.W + 12);
  },

  // Recolour the window mask for a flash (cached per colour).
  tintMask(color) {
    if (this.tintColor === color) return this.tint;
    const t = this.tctx;
    t.globalCompositeOperation = 'source-over';
    t.clearRect(0, 0, this.W, this.H);
    t.drawImage(this.mask, 0, 0);
    t.globalCompositeOperation = 'source-in';
    t.fillStyle = color;
    t.fillRect(0, 0, this.W, this.H);
    t.globalCompositeOperation = 'source-over';
    this.tintColor = color;
    return this.tint;
  },

  drawElectric(now) {
    const { ctx, W, H } = this;
    if (!this.flashes.length && !this.arcs.length) return;
    ctx.globalCompositeOperation = 'lighter';
    for (const f of this.flashes) {
      const t = (now - f.start) / f.dur;
      if (t < 0 || t >= 1) continue;
      const flick = Math.floor((now - f.start) / 45) % 3 === 1 ? 0.6 : 1;
      const a = f.strength * (1 - t) ** 1.6 * flick;
      const color = f.color === 'rainbow' ? RAINBOW[Math.floor(now / 70) % RAINBOW.length] : f.color;
      const tint = this.tintMask(color);
      // every window in the city lights up, with a soft halo around it
      ctx.globalAlpha = a;
      ctx.drawImage(tint, 0, 0);
      ctx.globalAlpha = a * 0.45;
      ctx.drawImage(tint, -1, 0);
      ctx.drawImage(tint, 1, 0);
      ctx.drawImage(tint, 0, -1);
      ctx.drawImage(tint, 0, 1);
      ctx.globalAlpha = a * 0.14;
      ctx.fillStyle = color;
      ctx.fillRect(0, 0, W, H);
    }
    for (const arc of this.arcs) {
      const fade = clamp01(1 - (now - arc.born) / arc.life);
      for (const path of [arc.pts, ...arc.branches]) {
        // glow
        ctx.globalAlpha = 0.45 * fade;
        ctx.strokeStyle = arc.color;
        ctx.lineWidth = 3;
        ctx.beginPath();
        path.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
        ctx.stroke();
      }
      ctx.globalAlpha = fade;
      for (const path of [arc.pts, ...arc.branches]) {
        for (let i = 1; i < path.length; i++) this.dline(path[i - 1][0], path[i - 1][1], path[i][0], path[i][1], '#fdf6ff', 1e9);
      }
      // strike flash on the roof
      const [hx, hy] = arc.hit;
      ctx.globalAlpha = 0.8 * fade;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(Math.round(hx) - 1, Math.round(hy) - 1, 3, 3);
      ctx.globalAlpha = 0.35 * fade;
      ctx.fillStyle = arc.color;
      ctx.fillRect(Math.round(hx) - 3, Math.round(hy) - 2, 7, 5);
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  },

  drawMills(now, motion) {
    const speed = 0.002 + 0.006 * this.shownPower;
    for (const b of this.buildings) {
      if (!b.mill || b.dark) continue;
      const [x, y] = b.mill;
      const d = b.d + 0.05;
      for (let i = 1; i <= 7; i++) this.dot(x, y - i, '#8790c0', d);
      const a0 = motion ? now * speed + b.id : b.id;
      for (let k = 0; k < 3; k++) {
        const a = a0 + (k * Math.PI * 2) / 3;
        for (let r = 1; r <= 4; r++) this.dot(x + Math.cos(a) * r, y - 7 + Math.sin(a) * r * 0.9, '#e8ebff', d);
      }
      this.dot(x, y - 7, '#ffffff', d);
    }
  },

  drawSpire(now, motion) {
    const s = this.spireTower;
    if (!s || !s.hc || !s.topAt) return;
    const [x, y] = s.topAt;
    const g = this.shownGrowth;
    if (g < 0.6) return;
    // rainbow crown of lights
    for (let k = 0; k < 10; k++) {
      const c = RAINBOW[(k + Math.floor(now / 140)) % RAINBOW.length];
      this.dot(x - 9 + k * 2, y + 1 + Math.abs(k - 4.5) * 0.5, c, s.d + 0.1);
    }
    for (let i = 1; i <= 10; i++) this.dot(x, y - i, '#c9d1ff', s.d + 0.1);
    if (!motion || Math.floor(now / 600) % 2 === 0) this.dot(x, y - 11, '#ff4d6d', s.d + 0.1);
    // a light beam into the sky for a top run
    if (g > 0.85) {
      const { ctx } = this;
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = `rgba(211, 107, 255, ${0.1 + 0.08 * Math.sin(now / 300)})`;
      ctx.beginPath();
      ctx.moveTo(x - 1, y - 11);
      ctx.lineTo(x + 1, y - 11);
      ctx.lineTo(x + 7, 0);
      ctx.lineTo(x - 7, 0);
      ctx.closePath();
      ctx.fill();
      ctx.globalCompositeOperation = 'source-over';
    }
  },

  drawSkyLife(now, motion) {
    const { ctx } = this;
    // flying cars: a neon body, a white headlight and a fading light trail
    for (const f of this.flyers || []) {
      const x = Math.round(f.x);
      const y = Math.round(f.y);
      for (let k = 1; k <= 8; k++) {
        ctx.globalAlpha = 0.5 * (1 - k / 9);
        ctx.fillStyle = f.color;
        ctx.fillRect(x - f.dir * (k + 1), y + Math.round(-f.rise * k * 40), 1, 1);
      }
      ctx.globalAlpha = 1;
      ctx.fillStyle = f.color;
      ctx.fillRect(x - 1, y, 3, 1);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(x + f.dir * 2, y, 1, 1);
      ctx.fillStyle = '#1b1533';
      ctx.fillRect(x - 1, y + 1, 3, 1);
    }
    // planes: a white body with blinking red/green nav lights
    for (const p of this.planes) {
      const x = Math.round(p.x);
      const y = Math.round(p.y);
      ctx.fillStyle = '#c9d1ff';
      ctx.fillRect(x - 1, y, 3, 1);
      if (Math.floor(now / 400) % 2 === 0) {
        ctx.fillStyle = p.dir > 0 ? '#3ccf74' : '#ff4d6d';
        ctx.fillRect(x - 2, y, 1, 1);
      }
      if (Math.floor(now / 400) % 2 === 1) {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(x + 2, y, 1, 1);
      }
    }
    // blimp with a scrolling neon banner
    if (this.shownGrowth > 0.5) {
      const bx = Math.round(this.blimp.x);
      const by = Math.round(this.H * 0.1 + (motion ? Math.sin(now / 1500) * 2 : 0));
      for (let r = -3; r <= 3; r++) {
        const half = Math.round(Math.sqrt(1 - (r / 3.6) ** 2) * 10);
        ctx.fillStyle = r < -1 ? '#9aa0c8' : r > 1 ? '#5b6390' : '#7a82b0';
        ctx.fillRect(bx - half, by + r, half * 2, 1);
      }
      ctx.fillStyle = '#3a416b';
      ctx.fillRect(bx - 2, by + 4, 5, 2);
      ctx.fillStyle = '#ffd23f';
      ctx.fillRect(bx - 1, by + 5, 1, 1);
      for (let i = 0; i < 8; i++) {
        ctx.fillStyle = RAINBOW[(i + Math.floor(now / 160)) % RAINBOW.length];
        ctx.fillRect(bx - 6 + i + (i > 3 ? 1 : 0), by, 1, 1);
      }
      if (Math.floor(now / 700) % 2 === 0) {
        ctx.fillStyle = '#ff4d6d';
        ctx.fillRect(bx + 10, by, 1, 1);
      }
    }
  },
};
