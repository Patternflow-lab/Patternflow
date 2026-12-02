// ===== Patternflow pattern =====
// Title:   Phase Fold
// Family:  phasefolding
// Idea:    Three stacked tiles each fold the irregular observations of one variable star modulo a wandering trial period, glowing dots coloured by age, so at the wrong period the dots shear into a slow cloud and at the true period or its half or double they snap onto the star's light curve, an eclipse with two dips, a sawtooth pulsation or a box-shaped transit.
// Author:  patternflow-lab
// Date:    2026-12-01
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: phase folding of unevenly sampled variable-star photometry, the observer's practice since John Goodricke's period for Algol (1783), and the period searches that score a fold, phase dispersion minimisation (Stellingwerf, 1978) and the Lomb-Scargle periodogram (Lomb, 1976; Scargle, 1982), from memory; the three light curves are textbook shapes, not data
// Round:   309
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Trial=2..6, Scatter=-1..1, Cadence=0..0.12
//
// Knob 1: Hue. Turns the dots and the glow of the true curve round the wheel together, one full turn over the range; the indigo behind the tiles stays. At 0 a new observation is white-hot and cools through cyan and azure to a deep violet as it ages, and the true curve glows pink.
// Knob 2: Trial. 2 to 6, opening at 2. At 2 each of the three tiles wanders its own trial period, between about a third of and three times that star's true period, slowing as it comes near 1/2, 1 or 2 times it. Above 2.3 the wandering stops and one trial period is held for all three, and the knob moves it from 0.32 to 3.2 times the true period, lingering on each resonance: about 2.8 to 3.2 on the half period, 3.9 to 4.4 on the true one, 5.1 to 5.5 on the double.
// Knob 3: Scatter. -1 to 1, opening at 0. The photometric noise, 0.5 LED at -1, 1.05 at the opening and 2.3 at 1 of vertical scatter on each dot, and the dot itself grows from 2.8 to 3.6 LED across with it. Folded right, the curve is a thin bright thread at -1 and a thick ribbon at 1.
// Knob 4: Cadence. 0 to 0.12, opening at 0.06. How many observations are kept, and so how long the baseline is: 200 dots over about 5 cycles of the star at 0, 350 over 8 at the opening and 500 over 12 at 0.12. More dots from further back crowd in at the far edge of the cloud, the resonance gets narrower, and above the opening the scan slows so the oldest dots do not run faster.
//
// The model. Each tile holds the newest 200 to 500 observations of one star as a ring. An observation is a time in cycles of the true period, a brightness read off that star's light curve at the phase of the time, and photometric noise. The times are irregular, about 40 a cycle in all: most of them scattered at random, now and then a run of three to seven two to four LEDs of phase apart, and now and then a gap of one cycle or more. Panel time runs through them at 0.08 cycles a second, so about 3.4 new dots a second arrive on each tile.
// The fold is phase = frac(tc + (t - tc) / r), r the trial period over the true one and tc a pivot 4 cycles behind the newest observation. At r = 1 that is the true phase, so every dot sits on the curve; at any other r the dots slide round the pivot by (t - tc)(1/r - 1) of a cycle, so the older and the newer dots shear apart at a speed that grows with their distance from it. The pivot is why the sheet shears instead of strobing: a fixed epoch would make the phase run away as the data age.
// The three curves, in brightness 0 to 1: an eclipsing binary (flat, a 0.52 deep primary dip, a 0.2 deep secondary half a cycle later, a small ellipsoidal swell), a pulsator (a rise in a tenth of a cycle, a bowed decline over the rest) and a transit (flat, a 0.42 deep box 14 percent of the cycle wide). Folded at half the period the two halves of the cycle lie on top of each other; at double, every dot falls into one of two copies of the curve, by the parity of its cycle.

const W = 64, H = 128, NPX = W * H;
const { floor, ceil, min, max, abs, exp, log, sqrt, sin, cos, tanh, pow, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sstep = (a, b, x) => {
  const t = cl((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const wrap1 = (v) => v - floor(v);
const wrapH = (v) => v - floor(v + 0.5);   // into -0.5 .. 0.5

const NT = 3;            // tiles, one star each
const TH = 40;           // rows a tile is tall
const TSTEP = 44;        // rows from one tile to the next, so a gap of 4
const ROWB = 36;         // row of brightness 0 inside a tile
const ROWH = 32;         // rows brightness 0 to 1 spans
const NCAP = 520;        // observations a tile can hold
const VC = 0.08;         // cycles of the star the data clock runs through in a second
const DENS = 42;         // observations per cycle, on average
const LAM = VC * DENS;   // observations a second
const NMIN = 200, NMAX = 500;
const LP = 4;            // cycles between the newest observation and the pivot of the fold
const SMAX = 1.15;       // the trial period wanders within exp(-SMAX) .. exp(SMAX) times the true one
const RES = [-0.6931472, 0, 0.6931472];   // ln of 1/2, 1 and 2
const RESW = [0.75, 1, 0.75];
const OMEGA = [0.04, 0.044, 0.038];       // ln units a second a tile's trial period moves at, away from a resonance
// where each tile stands at the opening, which way it goes and where it turns, so that the first ten seconds hold a smear and a collapse
const START = [[-0.12, 1, 0.95], [0.34, 1, 1.0], [-0.28, -1, -0.98]];
const STEP = 1 / 30;

// ---- random ---------------------------------------------------------------
function rnd(st) {
  let t = (st.rs = (st.rs + 0x6d2b79f5) >>> 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
function gauss(st) {
  const u = max(1e-6, rnd(st)), v = rnd(st);
  return cl(sqrt(-2 * log(u)) * cos(TAU * v), -2.8, 2.8);
}

// ---- colour ---------------------------------------------------------------
let cr = 0, cg = 0, cb = 0;
function hsv(h, s, v) {
  h = (h - floor(h)) * 6;
  const i = floor(h) % 6, f = h - floor(h), p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  cr = i === 0 || i === 5 ? v : i === 1 ? q : i === 4 ? t : p;
  cg = i === 1 || i === 2 ? v : i === 0 ? t : i === 3 ? q : p;
  cb = i === 3 || i === 4 ? v : i === 2 ? t : i === 5 ? q : p;
}

// ---- the three stars: brightness 0..1 against phase 0..1 --------------------
// an eclipsing binary: flat, a deep primary dip and a shallow secondary half a cycle later
function curveEB(p) {
  const e1 = abs(wrapH(p - 0.22)) / 0.075, e2 = abs(wrapH(p - 0.72)) / 0.075;
  let b = 0.82 - 0.03 * cos(2 * TAU * (p - 0.22));
  if (e1 < 1) b -= 0.52 * pow(1 - e1 * e1, 1.5);
  if (e2 < 1) b -= 0.2 * pow(1 - e2 * e2, 1.5);
  return b;
}
// a pulsating star: a sharp rise and a slow, slightly bowed decline
function curveSaw(p) {
  const s = wrap1(p - 0.14);
  const RISE = 0.1;
  if (s < RISE) { const u = s / RISE; return 0.12 + 0.78 * (1 - (1 - u) * (1 - u)); }
  const u = (s - RISE) / (1 - RISE);
  return 0.9 - 0.78 * pow(u, 0.8);
}
// a transiting planet: flat, one short box-shaped dip
function curveTransit(p) {
  const d = abs(wrapH(p - 0.6)), w = 0.072;
  const e = 1 - sstep(w - 0.013, w + 0.013, d);
  return 0.7 + 0.025 * sin(TAU * p + 1) - 0.42 * e * (1 - 0.16 * min(1, (d / w) * (d / w)));
}
const CURVES = [curveEB, curveSaw, curveTransit];

// ---- the dial of the Trial knob: ln of trial over true period, with plateaus at the resonances ---
const DN = 600;
const DIAL = new Float32Array(DN);
(function buildDial() {
  const N = 3000, cum = new Float64Array(N + 1);
  const sg = 0.006, mass = 0.55;
  for (let i = 0; i < N; i++) {
    const s = -SMAX + ((i + 0.5) / N) * 2 * SMAX;
    let d = 1;
    for (let j = 0; j < 3; j++) { const z = (s - RES[j]) / sg; d += (mass / (sg * 2.5066283)) * exp(-0.5 * z * z); }
    cum[i + 1] = cum[i] + d;
  }
  let k = 0;
  for (let j = 0; j < DN; j++) {
    const tgt = (j / (DN - 1)) * cum[N];
    while (k < N - 1 && cum[k + 1] < tgt) k++;
    const f = (tgt - cum[k]) / max(1e-9, cum[k + 1] - cum[k]);
    DIAL[j] = -SMAX + ((k + f) / N) * 2 * SMAX;
  }
})();
function dialS(x) {
  const f = cl(x, 0, 1) * (DN - 1), i = floor(f), a = f - i;
  return DIAL[i] * (1 - a) + DIAL[min(DN - 1, i + 1)] * a;
}

// how much a tile's wandering slows near a resonance
function slow(s) {
  let m = 0;
  for (let j = 0; j < 3; j++) { const z = (s - RES[j]) / 0.028; m = max(m, RESW[j] * exp(-z * z)); }
  return 1 - 0.9 * m;
}

export function setup(params) {
  const st = {
    init: false, time: 0, rs: (Math.random() * 4294967296) >>> 0,
    k: [0, 2, 0, 0.06], ks: [0, 2, 0, 0.06],
    nv: NMIN + (NMAX - NMIN) * 0.5, sig: 1.05,
    B: new Float32Array(NPX * 3), tl: [],
    lut: new Float32Array(160 * 3),
    mask: [],
  };
  for (let k = 0; k < NT; k++) {
    st.tl.push({
      t: new Float64Array(NCAP), z: new Float32Array(NCAP), yc: new Float32Array(NCAP), born: new Float64Array(NCAP), q: new Float32Array(NCAP),
      n: 0, head: 0, T0: 100 * rnd(st), next: 0, run: 0,
      sw: START[k][0], dir: START[k][1], tgt: START[k][2], vel: 0, s: START[k][0], lock: 0,
    });
    // the curve as a soft ribbon over the tile, from the distance of each LED to it
    const NS = W * 16, sx = new Float32Array(NS), sy = new Float32Array(NS);
    for (let j = 0; j < NS; j++) { sx[j] = (j + 0.5) / 16; sy[j] = ROWB - ROWH * CURVES[k](sx[j] / W); }
    const mk = new Float32Array(W * TH);
    for (let y = 0; y < TH; y++) {
      for (let x = 0; x < W; x++) {
        let m = 1e9;
        const px = x + 0.5, py = y + 0.5;
        for (let j = 0; j < NS; j++) {
          const dx = sx[j] - px;
          if (dx > 4 || dx < -4) continue;
          const dy = sy[j] - py, d2 = dx * dx + dy * dy;
          if (d2 < m) m = d2;
        }
        mk[y * W + x] = exp(-m / 2.2);
      }
    }
    st.mask.push(mk);
  }
  params.st = st;
}

// ---- the observations -------------------------------------------------------
// the gap, in cycles, from one observation to the next: runs of nights close together, gaps between them, a season now and then
function nextGap(st, T) {
  if (T.run > 0) { T.run--; return 0.03 + 0.03 * rnd(st); }
  let g = -0.0042 * log(max(1e-6, rnd(st)));
  if (rnd(st) < 0.012) g += 0.8 + 0.6 * rnd(st);
  if (rnd(st) < 0.07) T.run = 3 + floor(rnd(st) * 5);
  return g;
}

function addObs(st, k, T, t) {
  const i = T.head;
  T.head = (T.head + 1) % NCAP;
  T.n = min(NCAP, T.n + 1);
  T.t[i] = t;
  const p = wrap1(t);
  T.yc[i] = CURVES[k](p);
  let z = gauss(st);
  if (rnd(st) < 0.03) z *= 3.2;           // an outlier now and then
  T.z[i] = z;
  T.born[i] = (t - T.T0) / VC;
  T.q[i] = 0.7 + 0.3 * rnd(st);
}

function pumpData(st) {
  const tnow = st.time * VC;
  for (let k = 0; k < NT; k++) {
    const T = st.tl[k];
    while (T.next <= tnow) {
      addObs(st, k, T, T.T0 + T.next);
      T.next += nextGap(st, T);
    }
  }
}

// ---- time -------------------------------------------------------------------
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const st = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  st.k = [cl(kv[0], 0, 1), cl(kv[1], 2, 6), cl(kv[2], -1, 1), cl(kv[3], 0, 0.12)];
  const d = cl(dt || 0, 0, 0.1);
  if (!st.init) {
    st.init = true;
    st.ks = st.k.slice();
    st.nv = NMIN + (NMAX - NMIN) * (st.k[3] / 0.12);
    st.sig = 1.05 * exp(0.8 * st.k[2]);
    // the first picture has been going for a while: the observations of the last minutes are already in
    st.time = 0;
    for (let k = 0; k < NT; k++) st.tl[k].next = -20 - 0.02 * k;
    pumpData(st);
    stepScan(st, 0);
  }
  const a = 1 - exp(-d / 0.25), a2 = 1 - exp(-d / 0.5);
  st.ks[0] = st.k[0];
  st.ks[1] += (st.k[1] - st.ks[1]) * a;
  st.ks[2] += (st.k[2] - st.ks[2]) * a;
  st.sig = 1.05 * exp(0.8 * st.ks[2]);
  st.ks[3] += (st.k[3] - st.ks[3]) * a2;
  st.nv = NMIN + (NMAX - NMIN) * (st.ks[3] / 0.12);
  let rest = d;
  while (rest > 1e-6) {
    const h = min(rest, STEP);
    st.time += h;
    pumpData(st);
    stepScan(st, h);
    rest -= h;
  }
}

// where a tile's trial period turns next: usually at an end of the range, sometimes part of the way
function pickTarget(st, T) {
  const d = T.dir;
  if (rnd(st) < 0.78) return d * (0.8 + 0.3 * rnd(st));
  const t = T.sw + d * (0.3 + 0.9 * rnd(st));
  return cl(t, -1.1, 1.1);
}

function stepScan(st, h) {
  const nv = st.nv, B = nv / DENS, lever = max(LP, B - LP);
  const speed = pow(LP / lever, 0.6);
  const kd = st.ks[1];
  const m = sstep(2.3, 2.04, kd);      // 1: every tile wanders, 0: one shared trial period is held
  const sp = dialS((kd - 2.3) / 3.7);
  for (let k = 0; k < NT; k++) {
    const T = st.tl[k];
    const tv = T.dir * OMEGA[k] * speed * exp(0.75 * T.sw);
    if (T.vel === 0) T.vel = tv;
    T.vel += (tv - T.vel) * (1 - exp(-h / 1.1));
    T.sw += T.vel * slow(T.sw) * h;
    if ((T.dir > 0 && T.sw >= T.tgt) || (T.dir < 0 && T.sw <= T.tgt)) { T.dir = -T.dir; T.tgt = pickTarget(st, T); }
    T.s = (1 - m) * sp + m * T.sw;
    // how near the fold is to the true period
    const z = T.s / (0.04 / lever);
    T.lock += (exp(-z * z) - T.lock) * (1 - exp(-h / 0.15));
  }
}

// ---- drawing ----------------------------------------------------------------
// the colour of a dot by its age u: white-hot, then cyan, azure and a deep violet, as r g b in 160 steps
function buildLut(st, h0) {
  const L = st.lut;
  for (let i = 0; i < 160; i++) {
    const u = i / 150;
    const e = pow(cl(u, 0, 1), 0.8);
    const hue = h0 + 0.5 + 0.27 * sstep(0, 1, e);
    const sat = 0.5 + 0.48 * sstep(0, 0.12, u);
    const val = 1 - 0.4 * sstep(0.2, 0.95, u);
    hsv(hue, sat, val);
    L[i * 3] = cr; L[i * 3 + 1] = cg; L[i * 3 + 2] = cb;
  }
}

// a glowing dot laid on a tile: a core a couple of LEDs across inside a faint halo, added to what is there
function dot(B, x, y, R, r, g, b, a, ya, yb) {
  const Rh = R * 2.2;
  const x0 = max(0, floor(x - Rh)), x1 = min(W - 1, ceil(x + Rh));
  const y0 = max(ya, floor(y - Rh)), y1 = min(yb, ceil(y + Rh));
  const R2 = R * R, Rh2 = Rh * Rh;
  for (let yy = y0; yy <= y1; yy++) {
    const ey = yy + 0.5 - y;
    for (let xx = x0; xx <= x1; xx++) {
      const ex = xx + 0.5 - x, d2 = ex * ex + ey * ey;
      if (d2 >= Rh2) continue;
      let f = 0;
      if (d2 < R2) { const q = 1 - d2 / R2; f = q * q; }
      const qh = 1 - d2 / Rh2;
      f += 0.16 * qh * qh;
      f *= a;
      const o = (yy * W + xx) * 3;
      B[o] += r * f; B[o + 1] += g * f; B[o + 2] += b * f;
    }
  }
}

export function draw(display, params) {
  const st = params.st;
  if (!st) return;
  if (!st.init) update(0, { knobValues: st.k }, params);
  const B = st.B, L = st.lut, h0 = st.ks[0];
  B.fill(0);
  buildLut(st, h0);
  const nv = st.nv, Leff = nv / LAM;
  const sig = st.sig, Rc = 1.38 + 0.42 * (st.ks[2] + 1) * 0.5;

  for (let k = 0; k < NT; k++) {
    const T = st.tl[k], y0 = k * TSTEP, ya = y0, yb = y0 + TH - 1;
    const r = exp(T.s);
    const tnow = T.T0 + st.time * VC, tc = tnow - LP;
    let idx = T.head;
    const lim = min(T.n, ceil(nv) + 14);
    for (let rank = 0; rank < lim; rank++) {
      idx = (idx - 1 + NCAP) % NCAP;
      const age = st.time - T.born[idx];
      const u = age / Leff;
      let al = sstep(0, 0.3, age) * (1 - sstep(0.78, 1.0, u)) * cl((nv - rank) / 12, 0, 1);
      if (al <= 0.004) continue;
      const ph = wrap1(tc + (T.t[idx] - tc) / r);
      const x = ph * W;
      const by = ROWB - ROWH * T.yc[idx] + sig * T.z[idx];
      const y = y0 + cl(by, 2.4, TH - 2.4);
      const li = cl(floor(u * 150), 0, 159) * 3;
      const flash = 1 + 0.32 * exp(-age / 0.45);
      const R = Rc * flash * (0.9 + 0.2 * T.q[idx]);
      const amp = 0.62 * al * (0.85 + 0.15 * T.q[idx]) * (1 - 0.7 * sstep(0.04, 0.8, u));
      // white-hot for the first seconds, whatever the colour it cools to
      const wh = exp(-age / 1.7);
      const rr = L[li] * (1 - wh) + wh, gg = L[li + 1] * (1 - wh) + wh, bb = L[li + 2] * (1 - wh) + wh;
      dot(B, x, y, R, rr, gg, bb, amp, ya, yb);
      if (x < 6) dot(B, x + W, y, R, rr, gg, bb, amp, ya, yb);
      else if (x > W - 6) dot(B, x - W, y, R, rr, gg, bb, amp, ya, yb);
    }
  }

  // the colour of the true curve, and the indigo of a tile
  hsv(h0 + 0.9, 0.6, 1); const ar = cr, ag = cg, ab = cb;
  hsv(0.68, 0.6, 1); const tr = cr, tg = cg, tb = cb;
  const TK = 1.25;

  for (let y = 0; y < H; y++) {
    const k = floor(y / TSTEP), ly = y - k * TSTEP;
    if (k >= NT || ly >= TH) {
      for (let x = 0; x < W; x++) display.setPixel(x, y, 0, 0, 0);
      continue;
    }
    const T = st.tl[k], lock = T.lock, mk = st.mask[k];
    const bgv = 0.07 + 0.04 * (ly / TH) + 0.05 * lock;
    for (let x = 0; x < W; x++) {
      const o = (y * W + x) * 3;
      let e0 = B[o], e1 = B[o + 1], e2 = B[o + 2];
      // the true curve, lit when the trial period is the true one
      if (lock > 0.01) {
        const gl = 0.65 * lock * mk[ly * W + x];
        e0 += ar * gl; e1 += ag * gl; e2 += ab * gl;
      }
      let rr = 1 - exp(-TK * e0), gg = 1 - exp(-TK * e1), bb = 1 - exp(-TK * e2);
      const br = bgv * tr, bg = bgv * tg, bbl = bgv * tb;
      rr = 1 - (1 - rr) * (1 - br); gg = 1 - (1 - gg) * (1 - bg); bb = 1 - (1 - bb) * (1 - bbl);
      display.setPixel(x, y, (rr * 255 + 0.5) | 0, (gg * 255 + 0.5) | 0, (bb * 255 + 0.5) | 0);
    }
  }
}
