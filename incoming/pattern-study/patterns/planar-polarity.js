// ===== Patternflow pattern =====
// Title:   Planar Polarity
// Family:  celpolarity
// Idea:    A sheet of about a hundred irregular teal cells each wears a bright amber crescent on one side, neighbours pull one another's crescents into line while a slow tissue-wide cue that wanders pulls them all one way, so the sheet flows into a combed field with swirls and seams where domains meet, and every few seconds a mutant clone of cells loses its crescents and goes grey-violet, the cells round it swing to point at it or away from it in a wave that spreads out cell by cell, and the field heals when the clone fades.
// Author:  patternflow-lab
// Date:    2026-12-01
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: planar cell polarity of the Drosophila wing, the Frizzled and Van Gogh complexes that line up across cell edges (Gubb and Garcia-Bellido, 1982), the domineering non-autonomy of frizzled clones (Vinson and Adler, 1987); pattern round 306
// Round:   308
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Coupling=0.4..4, Cue=0..1, Clone=0.02..0.1
//
// Knob 1: Hue. Turns the whole palette round the wheel together. At 0 the cells are teal shading to sea-green, the crescents amber and a clone grey-violet.
// Knob 2: Coupling. 0.4 to 4, opening at 2. How hard a cell pulls its neighbours' crescents into line. At 0.4 the sheet is a patchwork of small swirls with weak crescents where they cancel, at 4 it is one tight combed field and a clone's wave of re-polarisation crosses it in about a second.
// Knob 3: Cue. 0 to 1, one full turn of the direction the tissue-wide cue points; 0 and 1 are the same direction. Turn it and the whole sheet swings round to the new way in a wave that takes some seconds, while the cells' colour gradient turns with it.
// Knob 4: Clone. 0.02 to 0.1, opening at 0.06. The size of the mutant clones, from a cell or two at 0.02 to a patch of ten at 0.1. The smaller they are the oftener they come, so the sheet is always about as much clone as not.

const W = 64, H = 128, NPX = W * H;
const { floor, ceil, min, max, abs, exp, log, sqrt, sin, cos, atan2, pow, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sstep = (a, b, x) => {
  const t = cl((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

const MARG = 11;          // the sheet goes on this far past every edge of the panel
const RMIN = 7.4;         // no two cell centres closer than this at the start
const NMAX = 190;
const MAXCL = 4;          // most clones at once
const KCUE = 0.46;        // pull of the tissue cue on a cell's polarity
const KCL = 2.4;          // pull of a clone on the cells round it
const LC = 11;            // how far, in LEDs from its edge, a clone reaches
const FRONT = 8.5;        // LEDs a second the re-polarisation front travels
const OPEN = [0, 2, 0, 0.06];

// ---- random ---------------------------------------------------------------
function rnd(st) {
  let t = (st.rs = (st.rs + 0x6d2b79f5) >>> 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const gs = (st) => sqrt(-2 * log(rnd(st) + 1e-12)) * cos(TAU * rnd(st));
// one step of a unit-variance Ornstein-Uhlenbeck process whose memory is tau seconds
const ou = (st, z, d, tau) => {
  const a = exp(-d / tau);
  return z * a + sqrt(1 - a * a) * gs(st);
};

// ---- colour ---------------------------------------------------------------
let cr = 0, cg = 0, cb = 0;
function hsv(h, s, v) {
  h = (h - floor(h)) * 6;
  const i = floor(h) % 6, f = h - floor(h), p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  cr = i === 0 || i === 5 ? v : i === 1 ? q : i === 4 ? t : p;
  cg = i === 1 || i === 2 ? v : i === 0 ? t : i === 3 ? q : p;
  cb = i === 3 || i === 4 ? v : i === 2 ? t : i === 5 ? q : p;
}

// ---- the mosaic ----------------------------------------------------------------
// Cell centres are thrown at random with a least spacing, then nudged two thirds of the way to the middle of their cell twice,
// so the cells are even and never tiny but no two are the same shape. The sheet reaches MARG LEDs past the panel on every side.
function makeSites(st) {
  const x0 = -MARG, y0 = -MARG, ex = W + 2 * MARG, ey = H + 2 * MARG;
  const sx = [], sy = [];
  for (let tries = 0; tries < 40000 && sx.length < NMAX; tries++) {
    const x = x0 + ex * rnd(st), y = y0 + ey * rnd(st);
    let ok = true;
    for (let k = 0; k < sx.length; k++) {
      const dx = sx[k] - x, dy = sy[k] - y;
      if (dx * dx + dy * dy < RMIN * RMIN) { ok = false; break; }
    }
    if (ok) { sx.push(x); sy.push(y); }
  }
  const n = sx.length;
  const ax = new Float64Array(n), ay = new Float64Array(n), an = new Float64Array(n);
  for (let it = 0; it < 2; it++) {
    ax.fill(0); ay.fill(0); an.fill(0);
    for (let y = 0; y < ey; y++)
      for (let x = 0; x < ex; x++) {
        const px = x0 + x + 0.5, py = y0 + y + 0.5;
        let bi = 0, bd = 1e18;
        for (let k = 0; k < n; k++) {
          const dx = sx[k] - px, dy = sy[k] - py, d = dx * dx + dy * dy;
          if (d < bd) { bd = d; bi = k; }
        }
        ax[bi] += px; ay[bi] += py; an[bi]++;
      }
    for (let k = 0; k < n; k++) {
      if (an[k] < 1) continue;
      sx[k] += 0.66 * (ax[k] / an[k] - sx[k]);
      sy[k] += 0.66 * (ay[k] / an[k] - sy[k]);
    }
  }
  return { sx, sy, n };
}

// which cells share an edge, and how long the edge is: the LEDs that sit within one LED of the line between two centres
function makeLinks(st, sx, sy, n) {
  const cnt = new Float32Array(n * n);
  const x0 = -MARG, y0 = -MARG, ex = W + 2 * MARG, ey = H + 2 * MARG;
  for (let y = 0; y < ey; y++)
    for (let x = 0; x < ex; x++) {
      const px = x0 + x + 0.5, py = y0 + y + 0.5;
      let b1 = -1, b2 = -1, d1 = 1e18, d2 = 1e18;
      for (let k = 0; k < n; k++) {
        const dx = sx[k] - px, dy = sy[k] - py, d = dx * dx + dy * dy;
        if (d < d1) { d2 = d1; b2 = b1; d1 = d; b1 = k; }
        else if (d < d2) { d2 = d; b2 = k; }
      }
      const dd = sqrt((sx[b1] - sx[b2]) ** 2 + (sy[b1] - sy[b2]) ** 2);
      if ((d2 - d1) / (2 * dd) < 1) { cnt[b1 * n + b2]++; cnt[b2 * n + b1]++; }
    }
  let sum = 0, m = 0;
  for (let i = 0; i < n; i++)
    for (let j = i + 1; j < n; j++) if (cnt[i * n + j] >= 4) { sum += cnt[i * n + j]; m++; }
  const mean = sum / max(m, 1);
  const start = new Int32Array(n + 1), idx = [], wt = [];
  for (let i = 0; i < n; i++) {
    start[i] = idx.length;
    for (let j = 0; j < n; j++) {
      const c = cnt[i * n + j];
      if (i !== j && c >= 4) { idx.push(j); wt.push(c / mean); }
    }
  }
  start[n] = idx.length;
  return { start, idx: Int16Array.from(idx), wt: Float32Array.from(wt) };
}

export function setup(params) {
  const f64 = (n) => new Float64Array(n);
  const st = {
    init: false, t: 0, rs: (Math.random() * 4294967296) >>> 0,
    k: OPEN.slice(), ks: OPEN.slice(),
    // global fields, each an OU process
    gW: 0, gP1: 0, gP2: 0, gVx: 0, gVy: 0, gG: 0, gS1: 0, gS2: 0, gQ1: 0, gQ2: 0,
    phi0: 1.2, nextClone: 0, clones: [],
  };
  const m = makeSites(st);
  const n = m.n, lk = makeLinks(st, m.sx, m.sy, n);
  st.n = n;
  st.sx = Float64Array.from(m.sx); st.sy = Float64Array.from(m.sy);
  st.cx = Float64Array.from(m.sx); st.cy = Float64Array.from(m.sy);
  st.ls = lk.start; st.li = lk.idx; st.lw = lk.wt; st.ld = new Float32Array(lk.idx.length);
  st.zr = f64(n); st.zi = f64(n); st.z2r = f64(n); st.z2i = f64(n);
  st.nr = f64(n); st.ni = f64(n); st.fr = f64(n); st.fi = f64(n);
  st.dim = f64(n); st.grad = f64(n);
  st.hv = f64(n); st.vv = f64(n); st.wp = f64(n * 8);
  for (let i = 0; i < n; i++) {
    const a = rnd(st) * TAU;
    st.zr[i] = 0.8 * cos(a); st.zi[i] = 0.8 * sin(a);
    st.hv[i] = rnd(st) * 2 - 1; st.vv[i] = rnd(st) * 2 - 1;
    const amp = 0.8 + 0.7 * rnd(st);
    st.wp[i * 8] = amp; st.wp[i * 8 + 1] = 0.07 + 0.15 * rnd(st); st.wp[i * 8 + 2] = rnd(st) * TAU;
    st.wp[i * 8 + 3] = 0.19 + 0.31 * rnd(st); st.wp[i * 8 + 4] = rnd(st) * TAU;
    st.wp[i * 8 + 5] = 0.07 + 0.15 * rnd(st); st.wp[i * 8 + 6] = rnd(st) * TAU;
    st.wp[i * 8 + 7] = 0.19 + 0.31 * rnd(st);
  }
  st.wq = f64(n);
  for (let i = 0; i < n; i++) st.wq[i] = rnd(st) * TAU;
  st.gP1 = rnd(st) * TAU; st.gP2 = rnd(st) * TAU;
  st.gW = gs(st); st.gVx = gs(st); st.gVy = gs(st); st.gG = gs(st); st.gS1 = gs(st); st.gS2 = gs(st);
  st.gQ1 = gs(st); st.gQ2 = gs(st);
  // each LED starts in the cell whose centre is nearest, and then follows the cells as they move
  st.pc = new Int16Array(NPX);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      let bi = 0, bd = 1e18;
      for (let k = 0; k < n; k++) {
        const dx = st.sx[k] - x - 0.5, dy = st.sy[k] - y - 0.5, d = dx * dx + dy * dy;
        if (d < bd) { bd = d; bi = k; }
      }
      st.pc[y * W + x] = bi;
    }
  params.st = st;
}

// ---- the tissue cue --------------------------------------------------------------
// A direction at every point of the sheet: one way overall, bent by two slow plane waves, and a swirl whose centre wanders
// and whose strength changes sign now and then, so the cue now and then has a zero, a point the polarity has to wind round.
const VR = 36, R0 = 10;
function cueAt(st, x, y) {
  const a = st.phi0 + 0.4 * sin(st.k1x * x + st.k1y * y + st.gP1) + 0.28 * sin(st.k2x * x + st.k2y * y + st.gP2);
  let ur = cos(a), ui = sin(a);
  const dx = x - st.vx, dy = y - st.vy, r2 = dx * dx + dy * dy;
  const g = st.gam * exp(-r2 / (2 * VR * VR)) / sqrt(r2 + R0 * R0);
  ur -= g * dy; ui += g * dx;
  cue[0] = ur; cue[1] = ui;
}
const cue = new Float64Array(2);

// ---- the world: cells move, clones come and go, polarity relaxes -------------------------
function spawnClone(st) {
  const R = 2.5 + 140 * st.ks[3];
  for (let tr = 0; tr < 8; tr++) {
    const x = 4 + (W - 8) * rnd(st), y = 4 + (H - 8) * rnd(st);
    let ok = true;
    for (const c of st.clones) if ((c.x - x) ** 2 + (c.y - y) ** 2 < (0.9 * (c.rm + R)) ** 2) ok = false;
    if (!ok) continue;
    const asp = 1 + 0.4 * rnd(st), r = R * (0.8 + 0.45 * rnd(st));
    st.clones.push({
      x, y, a: sqrt(asp) * r, b: r / sqrt(asp), ang: rnd(st) * PI, rm: r,
      sign: rnd(st) < 0.62 ? 1 : -1, born: st.t, life: 8 + 4 * rnd(st), ph: rnd(st) * TAU,
    });
    return;
  }
}

function stepWorld(st, d) {
  const n = st.n, kc = 0.1 * st.ks[1] * st.ks[1];
  st.t += d;
  const t = st.t;
  // global fields
  st.gW = ou(st, st.gW, d, 30);
  st.gVx = ou(st, st.gVx, d, 34); st.gVy = ou(st, st.gVy, d, 38);
  st.gG = ou(st, st.gG, d, 28);
  st.gS1 = ou(st, st.gS1, d, 46); st.gS2 = ou(st, st.gS2, d, 52);
  st.gQ1 = ou(st, st.gQ1, d, 60); st.gQ2 = ou(st, st.gQ2, d, 75);
  st.gP1 += d * (0.09 + 0.05 * st.gQ1); st.gP2 -= d * (0.06 + 0.04 * st.gQ2);
  st.phi0 = 1.2 + TAU * st.ks[2] + 0.85 * st.gW;
  const b1 = 0.8 + 0.3 * st.gQ1, b2 = 2.1 + 0.4 * st.gQ2;
  st.k1x = 0.052 * cos(b1); st.k1y = 0.052 * sin(b1);
  st.k2x = 0.078 * cos(b2); st.k2y = 0.078 * sin(b2);
  st.vx = 32 + 20 * st.gVx; st.vy = 64 + 34 * st.gVy;
  st.gam = 1.6 * Math.tanh(0.8 * st.gG * abs(st.gG));
  const sh1 = 2.6 * st.gS1, sh2 = 1.8 * st.gS2;
  // the cells move: a slow shear of the whole sheet and each cell's own small wander
  for (let i = 0; i < n; i++) {
    const w = st.wp, o = i * 8, sx = st.sx[i], sy = st.sy[i];
    st.cx[i] = sx + sh1 * (sy - 64) / 64 + w[o] * (sin(w[o + 1] * t + w[o + 2]) + 0.6 * sin(w[o + 3] * t + w[o + 4]));
    st.cy[i] = sy + sh2 * (sx - 32) / 32 + w[o] * (sin(w[o + 5] * t + w[o + 6]) + 0.6 * sin(w[o + 7] * t + st.wq[i]));
  }
  // clones: a new one when it is time, old ones go
  if (t >= st.nextClone) {
    const R = 2.5 + 140 * st.ks[3];
    if (st.clones.length < MAXCL) spawnClone(st);
    st.nextClone = t + cl(4.2 * (R / 11) ** 2, 2.2, 9.5) * (0.55 + 0.9 * rnd(st));
  }
  for (let c = st.clones.length - 1; c >= 0; c--) if (t - st.clones[c].born > st.clones[c].life) st.clones.splice(c, 1);
  // what pulls each cell: the cue, and the clones that have reached it
  const mk = 1 - exp(-d / 0.55);
  for (let i = 0; i < n; i++) {
    const x = st.cx[i], y = st.cy[i];
    cueAt(st, x, y);
    let fr = KCUE * cue[0], fi = KCUE * cue[1], tgt = 0;
    for (const c of st.clones) {
      const age = t - c.born, dx = x - c.x, dy = y - c.y, ca = cos(c.ang), sa = sin(c.ang);
      const u1 = (dx * ca + dy * sa) / c.a, u2 = (-dx * sa + dy * ca) / c.b;
      const u = sqrt(u1 * u1 + u2 * u2);
      const dist = sqrt(dx * dx + dy * dy);
      // the clone's cells go dim from its middle outwards, and come back together at the end
      const inside = 1 - sstep(0.88, 1.12, u + 0.12 * sin(3 * atan2(dy, dx) + c.ph));
      const env = sstep(0, 0.7, age - 0.05 * dist) * (1 - sstep(c.life - 1.8, c.life, age));
      if (inside * env > tgt) tgt = inside * env;
      // the cells round it turn to it, or away from it, in a front that spreads out
      const out = max(0, (u - 1) * c.rm);
      const pull = KCL * (1 - sstep(c.life - 3.2, c.life, age)) * sstep(0, 1.2, age) * exp(-out / LC) * sstep(age * FRONT, age * FRONT - 5, out) * (1 - inside);
      if (pull > 0.004) {
        const dir = c.sign > 0 ? -1 : 1;
        fr += pull * dir * dx / max(dist, 0.5); fi += pull * dir * dy / max(dist, 0.5);
      }
    }
    st.fr[i] = fr; st.fi[i] = fi;
    st.dim[i] += (tgt - st.dim[i]) * mk;
    const g = ((x - 32) * cos(st.phi0) + (y - 64) * sin(st.phi0)) / 70;
    st.grad[i] = cl(g, -1.2, 1.2);
  }
  // the polarity of each cell: the pull of its live neighbours, the cue and the clones, the cell's own saturation, and a slow noise
  const a = exp(-d / 1.6), sn = sqrt(1 - a * a) * 0.8;
  for (let i = 0; i < n; i++) {
    st.nr[i] = st.nr[i] * a + sn * gs(st); st.ni[i] = st.ni[i] * a + sn * gs(st);
    const lv = 1 - st.dim[i], zr = st.zr[i], zi = st.zi[i];
    let sr = 0, si = 0;
    for (let e = st.ls[i]; e < st.ls[i + 1]; e++) {
      const j = st.li[e], w = st.lw[e] * (1 - st.dim[j]);
      sr += w * (st.zr[j] - zr); si += w * (st.zi[j] - zi);
    }
    const m2 = zr * zr + zi * zi, g = 1 - m2;
    let dr = kc * sr + st.fr[i] + g * zr + st.nr[i], di = kc * si + st.fi[i] + g * zi + st.ni[i];
    // a cell that has lost its complex lets go of its polarity
    dr = lv * dr - (1 - lv) * 4 * zr; di = lv * di - (1 - lv) * 4 * zi;
    let nr = zr + d * dr, ni = zi + d * di;
    const mm = nr * nr + ni * ni;
    if (mm > 4.84) { const s = 2.2 / sqrt(mm); nr *= s; ni *= s; }
    st.z2r[i] = nr; st.z2i[i] = ni;
  }
  let sw = st.zr; st.zr = st.z2r; st.z2r = sw;
  sw = st.zi; st.zi = st.z2i; st.z2i = sw;
}

export function update(dt, input, params) {
  if (!params.st) setup(params);
  const st = params.st, kv = (input && input.knobValues) || OPEN;
  st.k = [cl(kv[0], 0, 1), cl(kv[1], 0.4, 4), cl(kv[2], 0, 1), cl(kv[3], 0.02, 0.1)];
  const d = cl(dt || 0, 0, 0.1);
  if (!st.init) {
    st.init = true;
    st.ks = st.k.slice();
    st.nextClone = 0.5;
    // the first picture is a sheet that has been going for a while, with clones at different ages
    const h = 1 / 30;
    // the swirl of the cue is held weak while it settles, so the sheet opens as one combed field and the swirl comes later
    for (let f = 0; f < 1100; f++) { st.gG = 0.25; stepWorld(st, h); }
    if (!st.clones.length) { spawnClone(st); if (st.clones.length) st.clones[0].born = st.t - 2.5; }
  }
  const a = 1 - exp(-d / 0.3);
  st.ks[0] = st.k[0];
  st.ks[1] += (st.k[1] - st.ks[1]) * a;
  st.ks[2] += (st.k[2] - st.ks[2]) * a;
  st.ks[3] = st.k[3];
  stepWorld(st, d);
}

// ---- drawing ---------------------------------------------------------------
const BR = new Float32Array(1024), BG = new Float32Array(1024), BB = new Float32Array(1024);
const AMP = new Float32Array(1024), UX = new Float32Array(1024), UY = new Float32Array(1024);

export function draw(display, params) {
  const st = params.st;
  if (!st) return;
  if (!st.init) update(0, { knobValues: st.k }, params);
  const n = st.n, hue = st.ks[0];
  // the cell colours
  hsv(hue + 0.54, 0.95, 0.045);
  const gr = cr, gg = cg, gb = cb;
  hsv(hue + 0.105, 0.97, 1);
  const ar = cr, ag = cg, ab = cb;
  hsv(hue + 0.76, 0.3, 0.3);
  const vr = cr, vg = cg, vb = cb;
  for (let i = 0; i < n; i++) {
    const m = sqrt(st.zr[i] * st.zr[i] + st.zi[i] * st.zi[i]);
    const dm = st.dim[i];
    const am = sstep(0.12, 0.78, m) * (1 - dm);
    AMP[i] = am;
    UX[i] = st.zr[i] / max(m, 1e-6); UY[i] = st.zi[i] / max(m, 1e-6);
    // sea-green toward the high end of the gradient and where the polarity is strong, teal-blue where it is weak
    hsv(hue + 0.525 - 0.045 * st.grad[i] - 0.05 * am + 0.022 * st.hv[i], 0.88, (0.36 + 0.13 * am + 0.05 * st.vv[i]) * (1 + 0.14 * st.grad[i]));
    BR[i] = cr + (vr - cr) * dm; BG[i] = cg + (vg - cg) * dm; BB[i] = cb + (vb - cb) * dm;
  }
  // the distance between linked centres
  for (let i = 0; i < n; i++)
    for (let e = st.ls[i]; e < st.ls[i + 1]; e++) {
      const j = st.li[e];
      st.ld[e] = 0.5 / max(sqrt((st.cx[i] - st.cx[j]) ** 2 + (st.cy[i] - st.cy[j]) ** 2), 1);
    }
  const pc = st.pc, ls = st.ls, li = st.li, cx = st.cx, cy = st.cy, ld = st.ld;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const p = y * W + x, px = x + 0.5, py = y + 0.5;
      let i = pc[p], e1 = 0, dx = 0, dy = 0;
      // each LED stays in its cell unless a neighbour's centre is now nearer; its distance to the nearest edge is the least
      // over the neighbours of the distance to the line half way to them
      for (let it = 0; it < 4; it++) {
        dx = px - cx[i]; dy = py - cy[i];
        const di2 = dx * dx + dy * dy;
        let best = i, bd = di2;
        e1 = 1e9;
        for (let e = ls[i]; e < ls[i + 1]; e++) {
          const j = li[e], ex = px - cx[j], ey = py - cy[j], dj2 = ex * ex + ey * ey;
          const de = (dj2 - di2) * ld[e];
          if (de < e1) e1 = de;
          if (dj2 < bd) { bd = dj2; best = j; }
        }
        if (best === i) break;
        i = best;
      }
      pc[p] = i;
      const e = e1 < 0 ? 0 : e1;
      const d1 = sqrt(dx * dx + dy * dy), am = AMP[i];
      const cd = (dx * UX[i] + dy * UY[i]) / max(d1, 0.6);
      // the body, lighter in the middle and dark at the wall
      const fb = 0.5 + 0.5 * sstep(0.3, 5.2, e), bd2 = sstep(0.25, 1.45, e);
      let r = BR[i] * fb, g = BG[i] * fb, b = BB[i] * fb;
      // the Frizzled crescent hugs the wall on the side the polarity points to, thick in the middle and thin at its tips,
      // and a faint glow of it spills into the cell
      const T = 4.3 * am * sstep(0.3, 0.97, cd);
      const cres = sstep(0, 1, (T - e) / 1.9) * sstep(0.1, 0.95, e);
      const glow = 0.3 * sstep(0, 1, (T + 2.6 - e) / 4.2) * am;
      const k = max(cres, glow);
      r += (ar - r) * k; g += (ag - g) * k; b += (ab - b) * k;
      r = gr + (r - gr) * bd2; g = gg + (g - gg) * bd2; b = gb + (b - gb) * bd2;
      display.setPixel(x, y, Math.round(min(r, 1) * 255), Math.round(min(g, 1) * 255), Math.round(min(b, 1) * 255));
    }
  }
}
