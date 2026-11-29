// ===== Patternflow pattern =====
// Title:   Ice Core
// Family:  icecore
// Idea:    A slab cut down through a polar ice sheet from the snow surface to the bedrock, where every year lays a pale summer layer and a darker winter layer on top, the whole record sinks fast near the surface and ever more slowly toward the bed while the layers thin out, and the lowest third is bent into slow folds.
// Author:  patternflow-lab
// Date:    2026-11-29
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: Nye's steady thinning of an ice sheet, z = H (1 - exp(-a s / H)) (John Nye, 1957, from memory), annual layer counting in the Greenland cores (Willi Dansgaard and the Camp Century core, 1960s, from memory), Milankovitch cycles of 41, 23 and 100 thousand years (Milutin Milankovic 1941, Hays, Imbrie and Shackleton 1976, from memory), original drawing, pattern round 285
// Round:   285
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Snowfall=0.7..4, Depth=-1..1, Shear=-1..1
//
// Knob 1: Hue. Turns every colour once round the wheel about the grey axis. At 0 the firn is milky blue-white, the winter layers are slate, the dust bands are grey, the tephra lines are pink-rose and the deep ice is cobalt.
// Knob 2: Snowfall. 0.7 to 4, opening at 2. The accumulation a, 3.4 K2 LED of ice a year: 2.4 at 0.7, 6.8 at the opening, 13.6 at 4. A year lasts 4 s. The top layers of a year are that thick (each year draws its own 0.45 to 1.75 times it) and the surface sinks at a / 4 LED a second: 0.6, 1.7 and 3.4.
// Knob 3: Depth. -1 to 1, opening at 0. The ice thickness H, 128 x 3 ^ K3 LED: 43 at -1, 128 at the opening, 384 at 1. At 128 the bed is the panel's bottom edge. Thin ice puts the bed high, squeezes the whole record into the top third and leaves bedrock below. Thick ice keeps the layers thick all the way down. The folds are placed for the 128 LED that show, so they sit at the bottom of the panel for any H of 128 or more.
// Knob 4: Shear. -1 to 1, opening at 0.06. How hard the bed drags the ice. The fold amplitude is 0.6 + 29 s ^ 1.2 LED at its peak, with s = (K4 + 1) / 2: 0.6 at -1 (flat strata), 14 at the opening, 29.6 at 1. The folds start at (0.86 - 0.46 s) of the thickness, so at the opening the bottom 38 percent is bent and at 1 the bottom 60 percent is.
//
// The model. Every layer carries an effective age g, the sum of the accumulation weights of the years since it was laid down. At g it sits at depth z = H (1 - exp(-a g / H)). So dz/dt = (a / 4 s) w (1 - z / H): every layer sinks, the speed falls linearly to zero at the bed, and a layer's thickness shrinks like 1 - z / H.
// With a constant accumulation g is the age in years and this is Nye's formula. The weights w change from year to year, and I use their running sum in place of the age. That is not exact, since the real strain rate follows the accumulation of its own year, but it keeps the layers in order.
// Nothing is stored. For each frame the picture walks down the years from the present, and each year is a pure function of its index through an integer hash, so the core is endless and never repeats. Knobs rescale the whole column at once, with a 0.35 s ease.
// One year, in the order it is laid down: a winter layer of 18 to 46 percent of the year (slate), then a summer layer (pale). One year in 13 carries a dust storm of 10 percent of the year between them (dark slate). Every 14 to 40 years a tephra band of 42 percent of the year lies inside the summer layer (pink-rose, sharp edged).
// The tephra years come from blocks of 27 years: the year inside a block is drawn from 7 to 20, which gives gaps of 14 to 40 years.
// Slow weather. Three sines of 22.5, 9.7 and 53 years (90 s, 39 s and 212 s of panel time) stand in for the Milankovitch cycles, and a value noise of 13 years is added so the sines never line up twice. They warm and cool the record: a warm year is thick, clean and bubbly, a cold year is thin and dusty. A value noise of 3.7, 9.1 and 27.3 years stands in for the random walk of the dust load, and one of 5.3 years moves the bubble content.
// Colour. Bubbles make the ice milky. In the firn the bubble content is 0.84 to 1.0. The firn closes off between 0.4 and 1.3 of yc LED, yc = 12 + 0.2 H for an H up to 128 (37.6 at the opening) and 12 + 25.6 + 0.06 (H - 128) above it. Below that a layer holds 0 to 0.95 of its own cloudiness, less with depth. Clear ice goes from sky blue to cobalt with the depth fraction z / H and with the absolute depth. The deep ice is a little darker.
// Every layer's colour changes linearly between its top and its bottom, and the picture integrates those straight lines over each pixel's depth interval, so a layer thinner than one LED turns into a soft blend and never into a flicker.
// Folds. A pixel at (x, y) shows the depth y - d(x, y), with d = A(y) e(x, y) [sin q1 + 0.32 sin (2 q1 + 0.9) + 0.5 sin q2] and a slow bow of the whole slab. A(y) grows by a smoothstep over 0.4 H below the start of the fold zone. The wavelength of q1 is 26 (1 + 0.4 y / 128) LED, 32 at the start of the fold zone and 36 at the bottom, that of q2 is 41, and e is a pinch and swell of 0.56 to 1.0 with a wavelength of 71 LED. Phases and wavelengths wander by sums of slow sines and never run in one direction.
// The fold zone is a little deeper in tone: its light falls by 0.02 + 0.08 s of itself where the fold is full.
// A pixel averages the colour over the depth interval its top and bottom edges map to, at least 0.9 LED wide. Where a fold would turn a column back on itself, a slope under 0.15 is lifted to 0.15 and the excess is taken from the rest of that column's fold zone, so the layers pinch instead of looping.
// Each year's layer is also a little denser in some columns than in others: a value noise along x with a wavelength of 14 to 28 LED, its own for every year, scales the colour by 0.75 to 1.25. It goes where the layer goes, folds included. It fades out where a layer is less than 2.4 LED thick.
// Bed. The layers end at H. Below that come 10 LED of stagnant basal ice and then slate bedrock with a broad, slow mottle. The bow is 5 LED at most at 128 LED and the lowest layers follow it, which makes the bed wavy.
// Everything is mine: the 4 s year, the fold zone's 0.86 and 0.46, the colours, the 3 ^ K3 depth law and the proportions of a year.

const PW = 64, PH = 128;
const { floor, exp, sin, cos, sqrt, min, max, pow, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sm = (a, b, v) => ((v = cl((v - a) / (b - a), 0, 1)), v * v * (3 - 2 * v));
const mx = (a, b, t) => a + (b - a) * t;

const YEAR = 4;          // seconds of panel time a year lasts
const YMAX = 160;        // deepest source row the picture can ask for
const PMAX = 9000;       // pieces of one frame
const BASAL = 10;        // LED of stagnant basal ice between the end of the layers and the rock
const VPEAK = 29;        // fold amplitude at full shear, LED

let SD = 0, MP0 = 0, MP1 = 0, MP2 = 0;
function use(S) { SD = S.seed; MP0 = S.mp[0]; MP1 = S.mp[1]; MP2 = S.mp[2]; }

// an integer hash to 0..1
function hs(n, k) {
  let h = (Math.imul(n | 0, 374761393) + Math.imul(k | 0, 668265263) + SD) | 0;
  h = Math.imul(h ^ (h >>> 15), 2246822519);
  h = Math.imul(h ^ (h >>> 13), 3266489917);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
function vn(x, k) {
  const i = floor(x), f = x - i, s = f * f * (3 - 2 * f);
  return hs(i, k) * (1 - s) + hs(i + 1, k) * s;
}
// the slow weather of the year m, -1 (cold) to 1 (warm)
function mil(m) {
  return cl((0.5 * sin(TAU * m / 22.5 + MP0) + 0.25 * sin(TAU * m / 9.7 + MP1) + 0.3 * sin(TAU * m / 53 + MP2) + 1.1 * (vn(m / 13, 15) - 0.5)) / 0.95, -1, 1);
}

// ---- one year: weight, pieces in the order they are laid down (oldest first)
const P = { om: 1, dust: 0, cw: 0, cs: 0, np: 0, s: new Float64Array(6), e: new Float64Array(6), ty: new Int32Array(6), jt: new Float64Array(6) };
function addPiece(s, e, ty, jt) {
  if (e - s < 0.012) return;
  const i = P.np++;
  P.s[i] = s; P.e[i] = e; P.ty[i] = ty; P.jt[i] = jt;
}
function yearProps(m) {
  const w = mil(m);
  P.om = cl(1 + 0.3 * w + 0.4 * (hs(m, 1) - 0.5), 0.45, 1.75);
  const wf = 0.18 + 0.2 * hs(m, 2) + 0.04 * (1 - w);
  const walk = 0.5 * vn(m / 3.7, 11) + 0.3 * vn(m / 9.1, 12) + 0.2 * vn(m / 27.3, 13);
  P.dust = cl(0.04 - 0.26 * w + 0.85 * (walk - 0.5), 0, 0.85);
  P.cs = cl(0.48 + 0.55 * w + 1.1 * (vn(m / 5.3, 14) - 0.5) + 0.5 * (hs(m, 5) - 0.5), 0, 1); P.cw = hs(m, 6);
  const storm = hs(m, 3) < 0.075;
  const B = floor(m / 27), teph = m - B * 27 === 7 + floor(hs(B, 7) * 14);
  P.np = 0;
  addPiece(0, wf, 0, hs(m, 20) - 0.5);
  let c = wf;
  if (storm) { addPiece(c, c + 0.1, 2, hs(m, 21) - 0.5); c += 0.1; }
  if (teph) {
    const ts = c + (1 - c - 0.42) * (0.15 + 0.7 * hs(m, 8));
    addPiece(c, ts, 1, hs(m, 22) - 0.5);
    addPiece(ts, ts + 0.42, 3, 0);
    addPiece(ts + 0.42, 1, 1, hs(m, 23) - 0.5);
  } else addPiece(c, 1, 1, hs(m, 22) - 0.5);
}

// ---- the colour of a piece at depth y
let HIc = 128, YC = 37.6;
function pcol(o, ty, jt, y) {
  const z = y > HIc ? 1 : y / HIc;
  let r, g, b;
  if (ty === 3) {
    r = 0.9; g = 0.56; b = 0.66;
  } else {
    const fr = 1 - sm(0.4 * YC, 1.3 * YC, y);
    const cloud = ty === 0 ? 0.05 + 0.25 * P.cw : 0.2 + 0.8 * P.cs;
    const bub = cl(fr * (0.84 + 0.16 * cloud) + (1 - fr) * cloud * 0.95 * (1 - 0.15 * z), 0, 1);
    const zd = z + 0.7 * sm(25, 125, y), q = sm(0.04, 0.85, zd);
    r = mx(0.07, 0.05, q); g = mx(0.42, 0.26, q); b = mx(0.92, 0.86, q);
    r = mx(r, 0.92, bub); g = mx(g, 0.96, bub); b = mx(b, 1.0, bub);
    if (ty === 0) {
      const k = mx(0.34, 0.56, fr) + 0.1 * P.cw;
      r = mx(r, 0.34, k); g = mx(g, 0.43, k); b = mx(b, 0.6, k);
    }
    const d = ty === 2 ? 0.94 : cl(P.dust * (ty === 0 ? 1.1 : 0.95), 0, 0.8);
    if (ty === 2) { r = mx(r, 0.26, d); g = mx(g, 0.28, d); b = mx(b, 0.38, d); }
    else { r = mx(r, 0.42, d); g = mx(g, 0.44, d); b = mx(b, 0.54, d); }
    const deep = 1 - 0.08 * sm(0.4, 1.0, zd);
    r *= deep; g *= deep; b *= deep;
  }
  const j = 1 + 0.3 * jt;
  o[0] = r * j; o[1] = g * j; o[2] = b * j;
}

// ---- the table of pieces of one frame, top to bottom
const PY = new Float64Array(PMAX + 2), PYM = new Int32Array(PMAX + 2), PTT = new Int8Array(PMAX + 2);
const C0 = new Float32Array(PMAX * 3 + 3), C1 = new Float32Array(PMAX * 3 + 3);
const FC = new Float64Array(PMAX * 3 + 6);
const LUT = new Int32Array(YMAX * 8 + 400);
let NPC = 0;
const _o = new Float64Array(3), _f0 = new Float64Array(3), _f1 = new Float64Array(3);

function build(S, a, HI) {
  const T = S.t / YEAR + S.t0, N = floor(T), f = T - N;
  HIc = HI; YC = 12 + 0.2 * min(HI, PH) + 0.06 * max(HI - PH, 0);
  const yEnd = min(YMAX, HI * (1 - 0.0012));
  let y = 0, g = 0, n = 0, done = false;
  PY[0] = 0; FC[0] = 0; FC[1] = 0; FC[2] = 0;
  for (let m = N; m > N - 3000 && !done && n < PMAX - 2; m--) {
    yearProps(m);
    for (let p = P.np - 1; p >= 0; p--) {
      let s = P.s[p], e = P.e[p];
      if (m === N) {
        if (s >= f) continue;
        if (e > f) e = f;
      }
      g += (e - s) * P.om;
      const y1 = HI * (1 - exp(-a * g / HI));
      if (y1 - y < 1e-6) continue;
      pcol(_o, P.ty[p], P.jt[p], y);
      const i3 = n * 3;
      C0[i3] = _o[0]; C0[i3 + 1] = _o[1]; C0[i3 + 2] = _o[2];
      pcol(_o, P.ty[p], P.jt[p], y1);
      C1[i3] = _o[0]; C1[i3 + 1] = _o[1]; C1[i3 + 2] = _o[2];
      const h = (y1 - y) * 0.5;
      FC[i3 + 3] = FC[i3] + h * (C0[i3] + C1[i3]);
      FC[i3 + 4] = FC[i3 + 1] + h * (C0[i3 + 1] + C1[i3 + 1]);
      FC[i3 + 5] = FC[i3 + 2] + h * (C0[i3 + 2] + C1[i3 + 2]);
      PYM[n] = m; PTT[n] = P.ty[p];
      n++; PY[n] = y1; y = y1;
      if (y >= yEnd) { done = true; break; }
    }
  }
  if (n === 0) {
    C0[0] = C1[0] = 0.5; C0[1] = C1[1] = 0.6; C0[2] = C1[2] = 0.8;
    PY[1] = 1; FC[3] = 0.5; FC[4] = 0.6; FC[5] = 0.8; PTT[0] = 9; n = 1;
  }
  if (y < HI + BASAL && HI <= YMAX && n < PMAX) {
    const i3 = n * 3, l3 = i3 - 3, h = HI + BASAL - y;
    const bc = [0.17, 0.24, 0.44];
    for (let c = 0; c < 3; c++) {
      C0[i3 + c] = C1[l3 + c]; C1[i3 + c] = bc[c];
      FC[i3 + 3 + c] = FC[i3 + c] + h * 0.5 * (C0[i3 + c] + bc[c]);
    }
    PYM[n] = 0; PTT[n] = 9;
    n++; PY[n] = HI + BASAL;
  }
  NPC = n;
  let i = 0;
  const nl = LUT.length;
  for (let k = 0; k < nl; k++) {
    const yy = k / 8;
    while (i < n - 1 && PY[i + 1] <= yy) i++;
    LUT[k] = i;
  }
}

// integral of the colour from the surface down to depth y
function Fat(y, o) {
  const n = NPC;
  if (y <= 0) { o[0] = C0[0] * y; o[1] = C0[1] * y; o[2] = C0[2] * y; return; }
  const yl = PY[n];
  if (y >= yl) {
    const d = y - yl, l3 = (n - 1) * 3;
    o[0] = FC[n * 3] + C1[l3] * d; o[1] = FC[n * 3 + 1] + C1[l3 + 1] * d; o[2] = FC[n * 3 + 2] + C1[l3 + 2] * d;
    return;
  }
  let k = (y * 8) | 0;
  if (k >= LUT.length) k = LUT.length - 1;
  let i = LUT[k];
  while (i < n - 1 && PY[i + 1] <= y) i++;
  const d = y - PY[i], h = PY[i + 1] - PY[i], q = d * d / (2 * h), i3 = i * 3;
  o[0] = FC[i3] + C0[i3] * d + (C1[i3] - C0[i3]) * q;
  o[1] = FC[i3 + 1] + C0[i3 + 1] * d + (C1[i3 + 1] - C0[i3 + 1]) * q;
  o[2] = FC[i3 + 2] + C0[i3 + 2] * d + (C1[i3 + 2] - C0[i3 + 2]) * q;
}

// ---- state
export function setup(params) {
  params.s = {
    t: 0, first: true, k: [0, 2, 0, 0.06],
    seed: (Math.random() * 1e9) | 0,
    mp: [Math.random() * TAU, Math.random() * TAU, Math.random() * TAU],
    t0: 1000 + floor(Math.random() * 4000) + Math.random(),
    ph: [Math.random() * TAU, Math.random() * TAU, Math.random() * TAU, Math.random() * TAU, Math.random() * TAU, Math.random() * TAU],
  };
}

export function update(dt, input, params) {
  if (!params.s) setup(params);
  const S = params.s, kv = (input && input.knobValues) || [0, 2, 0, 0.06], d = cl(dt || 0, 0, 0.1);
  const al = S.first ? 1 : 1 - exp(-d / 0.35);
  S.first = false;
  for (let i = 0; i < 4; i++) if (isFinite(kv[i])) S.k[i] += (kv[i] - S.k[i]) * al;
  S.t += d;
}

// ---- the picture
const YS = new Float32Array(PW * (PH + 1));
const AY = new Float64Array(PH + 1), K1 = new Float64Array(PH + 1), Q1 = new Float64Array(PH + 1);
const K2 = new Float64Array(PH + 1), Q2 = new Float64Array(PH + 1), QE = new Float64Array(PH + 1), BP = new Float64Array(PH + 1);
const BX = new Float64Array(PW), FZ = new Float64Array(PH);

function rockCol(o, x, y, t, depthBelow) {
  const u = 0.5 + 0.28 * sin(x * 0.16 + 0.9 * sin(y * 0.07 + t * 0.05) + t * 0.045) + 0.28 * sin(y * 0.11 - x * 0.07 + 1.3 - t * 0.06 + 0.8 * sin(x * 0.05 - t * 0.037));
  const glow = exp(-depthBelow / 18);
  const f = 0.64 + 0.72 * u;
  o[0] = (0.3 + 0.1 * glow) * f; o[1] = (0.34 + 0.11 * glow) * f; o[2] = (0.46 + 0.14 * glow) * f;
}

const _r = [0, 0, 0];

export function draw(display, params) {
  const S = params.s;
  if (!S) return;
  use(S);
  const t = S.t, K = S.k;
  const a = 3.4 * cl(K[1], 0.7, 4);
  const HI = PH * pow(3, cl(K[2], -1, 1));
  const sn = (cl(K[3], -1, 1) + 1) / 2;
  build(S, a, HI);

  // fold and bow, per edge row
  const HF = min(HI, PH), HB = min(HI, 150);
  const apk = (0.6 + VPEAK * pow(sn, 1.2)) / 1.8 * (0.35 + 0.65 * HF / PH);
  const yo = (0.86 - 0.46 * sn) * HF, rl = 0.4 * HF;
  const ph = S.ph;
  const w1 = 0.5 * sin(0.043 * t + ph[0]) + 0.35 * sin(0.0173 * t + ph[1]);
  const w2 = 0.5 * sin(0.031 * t + ph[2]) + 0.35 * sin(0.0127 * t + ph[3]);
  const wl = 1 + 0.12 * sin(0.021 * t + ph[4]);
  const we = 0.8 * sin(0.019 * t + ph[5]);
  for (let y = 0; y < PH; y++) FZ[y] = sm(yo, yo + rl, y + 0.5) * (0.02 + 0.08 * sn);
  for (let ye = 0; ye <= PH; ye++) {
    AY[ye] = apk * sm(yo, yo + rl, ye);
    const lam1 = 26 * (1 + 0.4 * min(ye / PH, 1.3)) * wl;
    K1[ye] = TAU / lam1;
    Q1[ye] = w1 * 1.4 + 0.7 * sin(ye / 27 - 0.031 * t + ph[2]);
    K2[ye] = TAU / (41 * (2 - wl));
    Q2[ye] = w2 * 1.4 + 0.6 * sin(ye / 33 + 0.023 * t + ph[0]);
    QE[ye] = ye / 25 + we;
    const u = ye / HB;
    BP[ye] = u * sqrt(u);
  }
  const b1 = 0.6 * sin(0.0151 * t + ph[3]), b2 = 0.7 * sin(0.0209 * t + ph[1]);
  for (let x = 0; x < PW; x++) {
    const xc = x + 0.5;
    BX[x] = 3.4 * sin(TAU * xc / 90 + 1.1 + b1) + 1.6 * sin(TAU * xc / 37 + 0.4 + b2);
  }
  for (let x = 0; x < PW; x++) {
    const xc = x + 0.5, bx = BX[x], base = x * (PH + 1), ke = TAU / 71;
    for (let ye = 0; ye <= PH; ye++) {
      let d = BP[ye] * bx;
      const A = AY[ye];
      if (A > 0.001) {
        const th = K1[ye] * xc + Q1[ye];
        const env = 0.78 + 0.22 * sin(ke * xc + QE[ye]);
        d += A * env * (sin(th) + 0.32 * sin(2 * th + 0.9) + 0.5 * sin(K2[ye] * xc + Q2[ye]));
      }
      YS[base + ye] = ye - d;
    }
  }
  // no fold turns a column back on itself: in the fold zone a slope under 0.15 is lifted to 0.15 and the excess is taken back from the rest of that zone, so the bottom edge stays where it was
  const r0 = max(0, floor(yo));
  for (let x = 0; x < PW; x++) {
    const base = x * (PH + 1);
    let ex = 0, tot = 0;
    for (let ye = r0; ye < PH; ye++) {
      const q = YS[base + ye + 1] - YS[base + ye];
      if (q < 0.15) ex += 0.15 - q;
      tot += max(q, 0.15) - 0.15;
    }
    if (ex > 0 && tot > 0) {
      const lam = ex / tot;
      let acc = YS[base + r0], prev = acc;
      for (let ye = r0; ye < PH; ye++) {
        const nxt = YS[base + ye + 1], q = max(nxt - prev, 0.15);
        prev = nxt;
        acc += q - lam * (q - 0.15);
        YS[base + ye + 1] = acc;
      }
    }
  }

  // hue turn about the grey axis
  const ang = K[0] * TAU, c = cos(ang), s = sin(ang), kk = (1 - c) / 3, hh = s / sqrt(3);
  const m00 = c + kk, m01 = kk - hh, m02 = kk + hh, m10 = kk + hh, m12 = kk - hh, m20 = kk - hh, m21 = kk + hh;
  const GAIN = 0.61, HR = HI + BASAL;

  for (let x = 0; x < PW; x++) {
    const base = x * (PH + 1);
    for (let y = 0; y < PH; y++) {
      let ya = YS[base + y], yb = YS[base + y + 1];
      if (yb < ya) { const q = ya; ya = yb; yb = q; }
      if (yb - ya < 0.9) { const m = (ya + yb) * 0.5; ya = m - 0.45; yb = m + 0.45; }
      Fat(ya, _f0); Fat(yb, _f1);
      const iw = 1 / (yb - ya);
      let r = (_f1[0] - _f0[0]) * iw, g = (_f1[1] - _f0[1]) * iw, b = (_f1[2] - _f0[2]) * iw;
      // each year's layer is a little denser in some columns than in others, 14 LED wide streaks that go where the layer goes
      const ym = (ya + yb) * 0.5;
      if (ym > 0 && ym < PY[NPC]) {
        let i = LUT[min((ym * 8) | 0, LUT.length - 1)];
        while (i < NPC - 1 && PY[i + 1] <= ym) i++;
        const ty = PTT[i];
        if (ty < 3) {
          const am = sm(1.0, 2.4, (PY[i + 1] - PY[i]) / (yb - ya)) * 0.5;
          if (am > 0.001) {
            const mm = PYM[i], f = 1 + am * (vn((x + 0.5) * (0.05 + 0.05 * hs(mm, 32)) + 5.3, 100 + mm) - 0.5);
            r *= f; g *= f; b *= f;
          }
        }
      }
      if (yb > HR) {
        const rf = cl((yb - HR) / (yb - ya), 0, 1);
        rockCol(_r, x, y, t, max(0, ((ya + yb) * 0.5) - HR));
        r = mx(r, _r[0], rf); g = mx(g, _r[1], rf); b = mx(b, _r[2], rf);
      }
      const tn = GAIN * (1 - FZ[y]);
      r = r * tn + 0.012; g = g * tn + 0.018; b = b * tn + 0.03;
      let R2 = m00 * r + m01 * g + m02 * b, G2 = m10 * r + m00 * g + m12 * b, B2 = m20 * r + m21 * g + m00 * b;
      R2 = R2 < 0 ? 0 : R2 > 1 ? 1 : R2; G2 = G2 < 0 ? 0 : G2 > 1 ? 1 : G2; B2 = B2 < 0 ? 0 : B2 > 1 ? 1 : B2;
      display.setPixel(x, y, (R2 * 255) | 0, (G2 * 255) | 0, (B2 * 255) | 0);
    }
  }
}
