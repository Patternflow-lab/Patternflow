// ===== Patternflow pattern =====
// Title:   Sink Plate
// Family:  acousticblackhole
// Idea:    Two shakers on the left and right edges of a thin plate send bending waves across it, and the plate is dished into two round pits whose thickness falls as a power of the distance from the centre, so the waves slow, bunch up and brighten as they spiral into each pit, orange crests and teal troughs whose wavelength shrinks to two fifths, until a soft damping patch at the bottom of the pit eats them, or, with the patch turned down, they bounce back off the floor and stand in rings.
// Author:  patternflow-lab
// Date:    2026-12-01
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 307; after the acoustic black hole effect for flexural waves in a plate whose thickness falls to zero as a power law (M. A. Mironov, 1988; V. V. Krylov and F. J. B. S. Tilman, 2004), solved here as the Kirchhoff plate equation with the thickness varying over the plate
// Round:   307
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Pitch=0..4, Exponent=2..5, Damping=0..0.1
//
// Knob 1: Hue. Turns the pair of colours, crests and troughs together, one full turn over the range. At 0 the crests are amber and the troughs teal, over a faint indigo plate.
// Knob 2: Pitch. 0 to 4, opening at 2. The frequency of the shakers, which sets the wavelength on the flat plate, from 22 LEDs at 0 to 15 at 4, wandering a fifth either way as the two shakers drift apart. The pits shorten it to two fifths, so the waves in the bottom of a pit run from about 9 LEDs at the low end to 6 at the high end.
// Knob 3: Exponent. 2 to 5, opening at 2. The m of the thickness h = r^m. At 2 the thickness falls gently and the waves bunch up over the whole slope of the pit. Towards 5 the wall is steep and the floor is flat and thin, so the waves turn sharply at the rim and crowd into the floor.
// Knob 4: Damping. 0 to 0.1, opening at 0.06. How much the soft patch in the middle of each pit absorbs. At 0 nothing eats the waves, they bounce back from the floor and stand in rings; at 0.1 the patch takes nearly all of a wave and the middle of the pit stays black.

const W = 64, H = 128, NPX = W * H;
const { floor, min, max, abs, exp, sqrt, sin, cos, pow, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sstep = (a, b, x) => {
  const t = cl((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

// ---- the plate -------------------------------------------------------------
// A cell of the plate is a cell of the panel. The arrays carry two cells of rim all round that stay zero, which is what holds the plate
// at its edge, and the edge itself is a soft frame that eats whatever reaches it, so no wave comes back from the walls.
const PAD = 2, SW = W + 2 * PAD, NSQ = SW * (H + 2 * PAD);
const at = (x, y) => (y + PAD) * SW + x + PAD;

// Time is counted in units where the flat plate has w_tt = -C (1/h) lap(h^3 lap w) with C = 1, so a wave of wavenumber k runs at omega = k^2.
// The step is the symplectic Euler one, stable while omega dt < 2, and the grid's own top is omega = 8.
const DT = 0.16;                 // one step
const RATE = 190;                // steps a second of the panel's time
const MAXSTEP = 24;              // most steps a frame does
const PRE = 2400;                // steps run before the first frame, about twelve seconds of the panel's time

// the pits: centre, radius in LEDs
const PITS = [[30, 40, 20], [34, 98, 16]];
const HMIN = 0.16;               // the plate never gets thinner than this, so the slowest wave is 0.4 of the flat one
const RD = 0.42;                 // the damping patch reaches this far out in a pit, as a share of its radius

// the frame that eats waves at the walls
const FRM_X = 7, FRM_Y = 6, FRM_G = 1.7, BULK = 0.0035;
// a weak spring under the whole plate, omega^2 = FOUND. A plate bends most easily at its longest waves, so the least slow push that
// leaks into the force would swell the whole sheet for many seconds. The spring caps that and leaves the waves alone: at 19 LEDs it
// moves the wavelength by about 2 percent.
const FOUND = 0.001;

// the shakers: each is a line force along a column of the plate near the left or right edge, a Gaussian strip of 7 cells across.
// Along its strip a shaker has eight beams at fixed places, 15 LEDs apart, and the strongest of them leads, so the force moves from
// one place to another by crossfading and never by sliding. A beam that slid along the edge near the speed of the waves would smear
// them over every frequency.
const NSRC = 2;
const SRC_X = [9, 54];
const NBEAM = 8, BEAM_STEP = 15, BEAM_OFF = [10, 17];
const NSIN = 5;                  // sines in a wanderer
const NZ = (3 + NBEAM) * NSRC;   // wanderers: per shaker its wavelength, its tilt and its width, then the strength of each of its beams
const FORCE = 1.2;               // force of a shaker at k = 1; it is scaled up with k^3
const LAM_HI = 22, LAM_LO = 15;  // wavelength of the flat plate at Pitch 0 and Pitch 4

// ---- random ---------------------------------------------------------------
function rnd(st) {
  let t = (st.rs = (st.rs + 0x6d2b79f5) >>> 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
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

export function setup(params) {
  const f64 = (n) => new Float64Array(n);
  const st = {
    init: false, t: 0, rs: (Math.random() * 4294967296) >>> 0,
    k: [0, 2, 2, 0.06], ks: [0, 2, 2, 0.06], mBuilt: -1, dBuilt: -1,
    w: f64(NSQ), v: f64(NSQ), U: f64(NSQ),
    h: f64(NSQ), h3: f64(NSQ), ih: f64(NSQ), gam: f64(NSQ), gbase: f64(NSQ),
    // the picture of the plate itself: bowl shade, rings, the patch
    bowl: new Float32Array(NPX), ring: new Float32Array(NPX), patch: new Float32Array(NPX),
    // the shakers
    bs: f64(NBEAM), z: f64(NZ), wf: f64(NSIN * NZ), wp: f64(NSIN * NZ), ph: f64(NSRC), acc: 0, simT: 0, ramp: 0,
    sIdx: new Int32Array(NSRC * 7 * H), sC0: f64(NSRC * 7 * H), sS0: f64(NSRC * 7 * H), sC1: f64(NSRC * 7 * H), sS1: f64(NSRC * 7 * H),
    amp0: f64(NSRC), amp1: f64(NSRC), om0: f64(NSRC), om1: f64(NSRC),
  };
  // every wanderer is five sines with periods drawn between 5 and 22 s, 10 and 28 for the lean of a beam, so none is smooth only by luck
  // and none comes back.
  for (let i = 0; i < NZ; i++) {
    const slow = i >= NSRC && i < 2 * NSRC;
    for (let j = 0; j < NSIN; j++) { st.wf[NSIN * i + j] = TAU / (slow ? 10 + 18 * rnd(st) : 5 + 17 * rnd(st)); st.wp[NSIN * i + j] = rnd(st) * TAU; }
  }
  for (let i = 0; i < NSRC; i++) st.ph[i] = rnd(st) * TAU;
  for (let s = 0; s < NSRC; s++)
    for (let c = 0; c < 7; c++)
      for (let y = 0; y < H; y++) st.sIdx[s * 7 * H + c * H + y] = at(SRC_X[s] - 3 + c, y);
  // the frame's damping does not depend on a knob
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const ex = max(FRM_X - x, x - (W - 1 - FRM_X), 0) / FRM_X, ey = max(FRM_Y - y, y - (H - 1 - FRM_Y), 0) / FRM_Y;
      st.gbase[at(x, y)] = BULK + FRM_G * max(ex * ex, ey * ey);
    }
  params.st = st;
}

// ---- the thickness ---------------------------------------------------------
// h = HMIN + (1 - HMIN) (r / R)^m inside a pit and 1 outside, smoothed once so the rim has no corner. The picture of the plate is drawn from it:
// a bowl shade that is dark where the plate is thin and lit from the upper left, and rings at even steps of sqrt(h), which is the wavelength.
const hs = new Float64Array(NSQ);
function thick(x, y, m) {
  x = cl(x, 0, W - 1); y = cl(y, 0, H - 1);
  let hv = 1;
  for (let j = 0; j < PITS.length; j++) {
    const dx = x + 0.5 - PITS[j][0], dy = y + 0.5 - PITS[j][1], r = sqrt(dx * dx + dy * dy) / PITS[j][2];
    if (r < 1) hv = min(hv, HMIN + (1 - HMIN) * pow(r, m));
  }
  return hv;
}
function rebuildProfile(st, m) {
  const { h, h3, ih, bowl, ring } = st;
  for (let y = -1; y <= H; y++)
    for (let x = -1; x <= W; x++) hs[at(x, y)] = thick(x, y, m);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const o = at(x, y);
      const v = 0.25 * hs[o] + 0.125 * (hs[o - 1] + hs[o + 1] + hs[o - SW] + hs[o + SW]) + 0.0625 * (hs[o - SW - 1] + hs[o - SW + 1] + hs[o + SW - 1] + hs[o + SW + 1]);
      h[o] = v;
      h3[o] = v * v * v;
      ih[o] = 1 / v;
    }
  // the bowl, from the smooth thickness; the pad of h is its edge value
  for (let y = 0; y < H; y++) {
    h[at(-1, y)] = h[at(0, y)]; h[at(W, y)] = h[at(W - 1, y)];
  }
  for (let x = -1; x <= W; x++) {
    h[at(x, -1)] = h[at(cl(x, 0, W - 1), 0)]; h[at(x, H)] = h[at(cl(x, 0, W - 1), H - 1)];
  }
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const o = at(x, y), p = y * W + x;
      const s = sqrt(h[o]);
      const gx = 0.5 * (sqrt(h[o + 1]) - sqrt(h[o - 1]));
      const gy = 0.5 * (sqrt(h[o + SW]) - sqrt(h[o - SW]));
      const gm = sqrt(gx * gx + gy * gy);
      // lit from the upper left: a slope that faces the light is brighter
      const lit = -(gx + gy) * 0.7071;
      bowl[p] = 0.05 + 0.18 * s + 0.07 * cl(lit / 0.03, -1, 1) * sstep(0, 0.01, gm);
      // rings at even steps of sqrt(h), and the distance to the nearest in LEDs
      let rg = 0;
      if (gm > 0.004 && s < 0.97) {
        const q = s / 0.2, qn = Math.round(q);
        if (qn > 0) { const dq = abs(q - qn) * 0.2 / gm; rg = exp(-dq * dq / 1.1); }
      }
      ring[p] = rg;
    }
  st.mBuilt = m;
}

// ---- the damping patch -----------------------------------------------------
function rebuildDamping(st, d) {
  const { gam, gbase, patch } = st;
  const k = d / 0.1, rd = RD * (0.55 + 0.9 * k);   // a stronger patch is also a wider one
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const o = at(x, y);
      let s = 0;
      for (let j = 0; j < PITS.length; j++) {
        const dx = x + 0.5 - PITS[j][0], dy = y + 0.5 - PITS[j][1], r = sqrt(dx * dx + dy * dy) / PITS[j][2];
        s = max(s, sstep(rd, rd * 0.3, r));
      }
      gam[o] = gbase[o] + 0.3 * k * s;
      patch[y * W + x] = s;
    }
  st.dBuilt = d;
}

// ---- one step of the plate -------------------------------------------------
// f is how far through the frame this step is, 0 to 1. Everything a shaker does is carried from its last frame's value to this one's
// over the frame's steps, and not changed at once, because a force that jumps now and then is a noise at every pitch, and a plate
// answers noise with a slow swell of the whole sheet at wavelengths far longer than the waves.
function step(st, f) {
  const { w, v, U, h3, ih, gam, sIdx, sC0, sS0, sC1, sS1 } = st;
  for (let s = 0; s < NSRC; s++) {
    const g = DT * st.ramp * (st.amp0[s] + f * (st.amp1[s] - st.amp0[s])), fs = g * sin(st.ph[s]), fc = g * cos(st.ph[s]);
    for (let y = 0; y < H; y++)
      for (let c = 0, n = s * 7 * H + y; c < 7; c++, n += H) v[sIdx[n]] += fs * (sC0[n] + f * (sC1[n] - sC0[n])) + fc * (sS0[n] + f * (sS1[n] - sS0[n]));
  }
  for (let y = 0; y < H; y++) {
    let o = (y + PAD) * SW + PAD;
    for (let x = 0; x < W; x++, o++) U[o] = (w[o - 1] + w[o + 1] + w[o - SW] + w[o + SW] - 4 * w[o]) * h3[o];
  }
  for (let y = 0; y < H; y++) {
    let o = (y + PAD) * SW + PAD;
    for (let x = 0; x < W; x++, o++) {
      const F = U[o - 1] + U[o + 1] + U[o - SW] + U[o + SW] - 4 * U[o];
      const vv = (v[o] - DT * (ih[o] * F + FOUND * w[o])) / (1 + DT * gam[o]);
      v[o] = vv;
      w[o] += DT * vv;
    }
  }
}

// the shakers for this frame: the wavelength, the strength along the strip, and the lean. A strip of 7 columns is driven with the
// phase of its shaker plus a lag along the strip that leans the beam, to a tilt of up to about 0.5 rad
function aim(st, first) {
  const { z, sC0, sS0, sC1, sS1 } = st;
  const lam0 = LAM_HI * pow(LAM_LO / LAM_HI, st.ks[1] / 4);
  for (let s = 0; s < NSRC; s++) {
    const lam = lam0 * exp(0.18 * z[s] / sqrt(1 + z[s] * z[s] / 1.7));
    const k = TAU / lam;
    // the wave a line force makes falls as 1 / k^3, so the force rises as k^3 and every pitch has the same height
    st.amp0[s] = first ? 0 : st.amp1[s];
    st.om0[s] = first ? 0 : st.om1[s];
    st.amp1[s] = FORCE * k * k * k;
    st.om1[s] = k * k;
    if (first) { st.amp0[s] = st.amp1[s]; st.om0[s] = st.om1[s]; }
    const zt = z[NSRC + s], beta = k * 0.5 * zt / sqrt(1 + zt * zt) * (s === 0 ? 1 : -1);
    const a0 = 3 * NSRC + s * NBEAM, zw = z[2 * NSRC + s], sy = 8 + 2 * zw / sqrt(1 + zw * zw);
    const n0 = s * 7 * H;
    // the beams share the strip by a soft maximum, so one beam fades out as the next comes up and the total stays about the same
    let zm = -9;
    for (let b = 0; b < NBEAM; b++) zm = max(zm, z[a0 + b]);
    let zs = 0;
    for (let b = 0; b < NBEAM; b++) zs += st.bs[b] = exp(3 * (z[a0 + b] - zm));
    for (let b = 0; b < NBEAM; b++) st.bs[b] /= zs;
    for (let y = 0; y < H; y++) {
      let wt = 0;
      for (let b = 0; b < NBEAM; b++) wt += st.bs[b] * exp(-((y - BEAM_OFF[s] - BEAM_STEP * b) ** 2) / (2 * sy * sy));
      const psi = beta * (y - 64);
      for (let c = 0; c < 7; c++) {
        const n = n0 + c * H + y, gx = exp(-((c - 3) ** 2) / 2.4);
        sC0[n] = first ? 0 : sC1[n];
        sS0[n] = first ? 0 : sS1[n];
        sC1[n] = gx * wt * cos(psi);
        sS1[n] = gx * wt * sin(psi);
        if (first) { sC0[n] = sC1[n]; sS0[n] = sS1[n]; }
      }
    }
  }
}

function wander(st) {
  for (let i = 0; i < NZ; i++) {
    let z = 0;
    for (let j = 0; j < NSIN; j++) z += sin(st.wf[NSIN * i + j] * st.t + st.wp[NSIN * i + j]);
    st.z[i] = z * sqrt(2 / NSIN);   // unit variance
  }
}

function advance(st, d) {
  st.t += d;
  st.acc += d * RATE;
  const n = min(MAXSTEP, floor(st.acc));
  st.acc -= n;
  if (st.acc > 4) st.acc = 0;
  if (n > 0) {
    wander(st);
    aim(st, false);
    stepMany(st, n);
  }
}

function stepMany(st, n) {
  for (let q = 0; q < n; q++) {
    st.simT += DT;
    st.ramp = min(1, st.simT / 60);
    const f = (q + 1) / n;
    for (let s = 0; s < NSRC; s++) st.ph[s] += (st.om0[s] + f * (st.om1[s] - st.om0[s])) * DT;
    step(st, f);
  }
}

export function update(dt, input, params) {
  if (!params.st) setup(params);
  const st = params.st, kv = (input && input.knobValues) || [0, 2, 2, 0.06];
  st.k = [cl(kv[0], 0, 1), cl(kv[1], 0, 4), cl(kv[2], 2, 5), cl(kv[3], 0, 0.1)];
  const d = cl(dt || 0, 0, 0.1);
  if (!st.init) {
    st.init = true;
    st.ks = st.k.slice();
    rebuildProfile(st, st.ks[2]);
    rebuildDamping(st, st.ks[3]);
    // the first picture has been shaking for a while
    wander(st);
    aim(st, true);
    stepMany(st, PRE);
    st.acc = 0;
  }
  const a = 1 - exp(-d / 0.3);
  st.ks[0] = st.k[0];
  for (let i = 1; i < 4; i++) st.ks[i] += (st.k[i] - st.ks[i]) * a;
  if (abs(st.ks[2] - st.mBuilt) > 0.004) rebuildProfile(st, st.ks[2]);
  if (abs(st.ks[3] - st.dBuilt) > 0.0004) rebuildDamping(st, st.ks[3]);
  advance(st, d);
}

// ---- drawing ---------------------------------------------------------------
const GAIN = 0.8;
export function draw(display, params) {
  const st = params.st;
  if (!st) return;
  if (!st.init) update(0, { knobValues: st.k }, params);
  const { w, bowl, ring, patch } = st;
  // the plate itself turns only a third as far as the waves, so it stays a blue to violet metal and never goes the brown of a dim orange
  const hp = 0.07 + st.ks[0], hn = hp + 0.44, hb = 0.63 + 0.3 * st.ks[0], hr = hb + 0.1;
  hsv(hb, 0.42, 1); const br = cr, bg = cg, bb = cb;
  hsv(hr, 0.62, 1); const rr0 = cr, rg0 = cg, rb0 = cb;
  const kd = st.ks[3] / 0.1;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const p = y * W + x, s = w[at(x, y)];
      const a = abs(s) * GAIN, B = 1 - exp(-a);
      // low amplitudes are deep and the high ones go lighter and hotter. The crests get a little more light than the troughs,
      // which an amber needs to read as amber next to a teal
      let vb;
      if (s > 0) { hsv(hp + 0.04 * B, 0.95 - 0.12 * B * B, 1); vb = min(1, 1.4 * pow(B, 1.0)); }
      else { hsv(hn - 0.03 * B, 0.92 - 0.2 * B * B, 1); vb = pow(B, 1.0); }
      const dr = cr * vb, dg = cg * vb, db = cb * vb;
      const bl = bowl[p] * (1 - 0.85 * patch[p] * kd), rg = ring[p] * 0.2;
      const Br = br * bl + rr0 * rg, Bg = bg * bl + rg0 * rg, Bb = bb * bl + rb0 * rg;
      display.setPixel(x, y, Math.round((1 - (1 - dr) * (1 - Br)) * 255), Math.round((1 - (1 - dg) * (1 - Bg)) * 255), Math.round((1 - (1 - db) * (1 - Bb)) * 255));
    }
}
