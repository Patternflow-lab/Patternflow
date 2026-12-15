// ===== Patternflow pattern =====
// Title:   Yardangs
// Family:  aeolian
// Idea:    A steady wind sandblasts a layered rock plateau seen from above into long fish-shaped ridges, blunt where the wind meets them and tapering downwind, in parallel rows with corridors between, while the wind wanders and the whole field of ridges slides downwind past the panel.
// Author:  patternflow-lab
// Date:    2026-11-29
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: yardangs, the wind-cut ridges of the Lut Desert in Iran, the Qaidam basin in China and Medusae Fossae on Mars (the word is Turkic, from yar, a steep bank, and came to English with Sven Hedin's Lop Nor reports of about 1903, from memory); a sand load that grows over soft rock, is shed on hard rock and is held off by the wind shadow of a taller ridge follows the sand-flux picture of Ralph Bagnold (1941, from memory); the fish outlines are original drawing, pattern round 285
// Round:   285
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Wind=0.8..4, Bearing=-1..1, Cap=-1..1
//
// Knob 1: Hue. Turns every colour once round the wheel about the grey axis, so the sum of the channels stays put. At 0 the cap rock is terracotta, the flanks the sun reaches are peach, the benches ochre, the corridor floors pale sand and the shade teal-violet.
// Knob 2: Wind. 0.8 to 4, opening at 2. How hard the wind blows. It sets how fast the rock is cut and how fast the whole field slides downwind past the panel: 0.48 LED a second at 0.8, 1.2 at 2, 2.4 at 4, before a gust of up to 50 percent either way. The two grow together, so a stronger wind shows the same landscape sooner and does not flatten it.
// Knob 3: Bearing. -1 to 1, opening at 0. Which way the wind blows, 36 + 75 K3 degrees from straight down the panel toward the lower left: -39 at -1, 36 at 0, 111 at 1. The ridges lie along that line, blunt end upwind. Turning the knob runs the model up to 36 times faster for a few seconds, so the old ridges slide off along the new line and new ones come in from the new upwind edge; it takes about 3 s to settle.
// Knob 4: Cap. -1 to 1, opening at 0.06. How much harder the cap rock is than the soft rock under it. The cap wears at 0.018 x 14 ^ -K4 of the soft rate (0.25 at -1, 0.0013 at 1), a flank collapses above a slope of 0.17 x 1.7 ^ K4 a LED, new ridges come in 16 percent wider at 1 than at 0, and the relief is drawn 1.3 ^ K4 times as tall. At -1 the ridges are low and fluted with wide pale floors between; at 1 they are fat with sharp cliffs.
//
// The model. A height grid of 64 x 128 cells, one per LED, over a stack of layers by elevation: a cap 0.8 to 1.0, soft rock 0.54 to 0.8, a thin bed 0.4 to 0.54, soft rock 0.2 to 0.4, a thin bed 0.1 to 0.2, soft rock to -0.05 and a hard floor below. The beds wear twice as fast as the cap. Hardness is a table lookup of the cell's elevation, so a cell that sinks out of a hard layer falls fast to the top of the next one.
// Each step sweeps the grid along the wind, one row (or column, whichever the wind runs along more) at a time, and reads the upwind value by linear interpolation. Three things travel with the sweep. A shadow plane that falls 0.022 a LED from every high cell; a cell under it is sheltered by exp(-9 x depth). A sand load that starts at 0 on the upwind edge, gains 0.05 a LED over soft rock up to 1.4 and loses 6 percent a LED over hard rock, with a flux of 0.35 added to it so that clean wind still cuts. And the abrasion itself, load x (0.2 + exposure) x shelter x softness, where exposure is the slope facing the wind over 0.16.
// A cell lower than the cross-wind mean of four samples, 4 and 8.5 LED either side, is a corridor and gets up to 1.8 times the flux, a cell higher gets 0.2 times. That is what keeps the rows parallel. Weathering is a diffusion of 0.0015 and a collapse of any slope past 0.17, both scaled with the wind. The step is 1/30 s and the abrasion is 0.0003 a step in soft rock at wind 1.
// The ground slides downwind by whole cells, 0.6 LED a second at wind 1, and a fresh strip of rock is laid in at the upwind edge. I draw the fresh rock as rows of fish 11.5 LED apart across the wind, one fish to a 72 LED cell, 42 to 72 LED long and 6 to 9 LED wide, with a round nose over the first 16 percent and a taper after it, each on a pedestal 1.3 LED wider and a floor at 0.12. Those outlines are mine and are not measured from any real field. The wind cuts them from then on: flanks that face it wear back, the sheltered lee stays, tails shorten and ridges pinch into mesas.
// The wind bearing wanders from the knob's line by three sines of 16, 12 and 7 degrees with periods of 71, 113 and 197 s and random phases, zero at the opening, and its strength by up to 50 percent over 53 and 89 s. The wander drives the abrasion and the shelter only. The sliding and the fresh fish follow the knob alone, so the ridges are cut across the grain a little and never lie in one line for long. Before the first frame the model runs 420 steps at 10 times speed, about 140 s, so the opening shows developed ridges.
// What is drawn. Hill-shade from the upper left at 35 degrees, a cast shadow along the 45 degree diagonal, and an 11 x 11 ambient-occlusion term, with the relief drawn 4.5 LED to one unit of elevation. Colour comes from the elevation: pale sand under 0.1, ochre between, rust at the beds, terracotta on the cap, peach where the face looks at the sun, teal-violet in shade. The panel raises saturation 1.62 times, so I take 18 percent of it out first.

const W = 64, H = 128, N = W * H;
const { floor, exp, sin, cos, sqrt, min, max, abs, PI } = Math;
const TAU = 2 * PI;
const DT = 1 / 30;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sm = (a, b, v) => ((v = cl((v - a) / (b - a), 0, 1)), v * v * (3 - 2 * v));
const mx = (a, b, t) => a + (b - a) * t;

// ---- constants, explained in the header
const ISH = 9;          // shelter: exp(-depth * ISH)
const SLOPE = 0.022;    // the shadow plane of the wind falls this much per LED
const GM = 0.16;        // slope facing the wind at which exposure saturates
const BASE = 0.2;       // exposure on a face that does not face the wind
const Q0 = 0.35, QMAX = 1.4, PK = 0.05, LAM = 0.06;
const KE0 = 0.0003;     // abrasion per step in soft rock at wind 1
const V0 = 0.6;         // LED a second at wind 1
const KD = 0.0015, KT = 0.08;
const RP = 11.5, CL = 72;   // fish lattice: rows across the wind, cells along it
const LIT = 0.54;        // a flat sunlit face shows this share of its colour
const DES = 0.82;        // the panel raises saturation 1.62 times, so I take a share of it out first
const ZS = 4.5;          // relief exaggeration of the shading

// ---- the stack: hardness by elevation, each interval [lo, hi, factor on the cap hardness]
const LUTN = 400, H0 = -0.3, H1 = 1.5, LS = (LUTN - 1) / (H1 - H0);
const SOFT = new Float32Array(LUTN);
const ALB = new Float32Array(LUTN * 3);
const BEDS = [[0.8, 1.0, 1], [0.4, 0.54, 2], [0.1, 0.2, 2], [-9, -0.05, 6]];
function strata(ecap) {
  for (let k = 0; k < LUTN; k++) {
    const e = H0 + k / LS;
    let v = 1;
    for (const b of BEDS) {
      const ind = sm(b[0] - 0.025, b[0] + 0.025, e) * (1 - sm(b[1] - 0.025, b[1] + 0.025, e));
      v = mx(v, min(1, ecap * b[2]), ind);
    }
    SOFT[k] = v;
  }
}
// albedo by elevation: floor sand, ochre, rust beds, pale ochre, peach cap
const AL = [[-0.3, 1.0, 0.84, 0.66], [0.08, 1.0, 0.84, 0.66], [0.15, 0.92, 0.6, 0.34], [0.27, 1.0, 0.84, 0.54], [0.4, 1.0, 0.72, 0.34], [0.54, 0.98, 0.68, 0.32], [0.62, 1.0, 0.84, 0.55], [0.7, 1.0, 0.78, 0.46], [0.8, 0.86, 0.36, 0.22], [1.5, 0.84, 0.34, 0.21]];
for (let k = 0; k < LUTN; k++) {
  const e = H0 + k / LS;
  let j = 1;
  while (j < AL.length - 1 && e > AL[j][0]) j++;
  const a = AL[j - 1], b = AL[j], f = sm(a[0], b[0], e);
  for (let c = 0; c < 3; c++) ALB[k * 3 + c] = mx(a[c + 1], b[c + 1], f);
}

// ---- a hash for the fish lattice
function hash(i, j, s) {
  let n = Math.imul(i | 0, 0x27d4eb2d) ^ Math.imul(j | 0, 0x165667b1) ^ Math.imul(s | 0, 0x9e3779b1);
  n = Math.imul(n ^ (n >>> 15), 0x85ebca6b);
  n = Math.imul(n ^ (n >>> 13), 0xc2b2ae35);
  n ^= n >>> 16;
  n = Math.imul(n, 0x2c1b3c6d);
  n ^= n >>> 12;
  return (n >>> 0) / 4294967296;
}
// the width of a fish at s along its length: a round nose, then a long taper
const NS = 0.16;
function fw(s, w0) {
  if (s <= 0 || s >= 1) return 0;
  if (s < NS) { const q = 1 - s / NS; return w0 * sqrt(1 - q * q); }
  return w0 * Math.pow(1 - (s - NS) / (1 - NS), 1.15);
}
// fresh rock at a rock coordinate: rows of fish-shaped caps on pedestals, laid along the wind it was cut for
function fresh(S, rx, ry) {
  const u = rx * S.dx + ry * S.dy, v = rx * S.cx + ry * S.cy;
  let cap = 0, ped = 0;
  const j0 = floor(v / RP);
  for (let j = j0 - 1; j <= j0 + 1; j++) {
    const off = hash(j, 11, S.seed) * CL;
    const k = floor((u - off) / CL);
    const r1 = hash(j * 7 + 3, k, S.seed + 5), r2 = hash(j * 13 + 1, k, S.seed + 9), r3 = hash(j * 5 + 7, k, S.seed + 13), r4 = hash(j * 3 + 5, k, S.seed + 17);
    const len = CL * (0.58 + 0.42 * r1);
    const st = k * CL + off + (CL - len) * r2 * 0.9;
    const cv = (j + 0.5) * RP + (r3 - 0.5) * 4;
    const w0 = (3 + 1.6 * r4) * S.fat;
    const dv = abs(v - cv);
    const wc = fw((u - st) / len, w0);
    if (wc > 0) {
      const ca = sm(-1.5, 1.5, wc - dv) * sm(0, 1.5, wc), q = min(1, dv / wc);
      cap = max(cap, ca * (1 - 0.2 * q * q - 0.1 * (u - st) / len));
    }
    const wp = fw((u - st + 5) / (len + 13), w0 + 1.3);
    if (wp > 0) ped = max(ped, sm(-1.5, 1.5, wp - dv) * sm(0, 1.5, wp));
  }
  return 0.12 + 0.38 * ped + 0.47 * cap;
}

export function setup(params) {
  const S = {
    t: 0, first: true, k: null, hd: 36, fat: 1, ox: 0, oy: 0, ax: 0, ay: 0, seed: floor(Math.random() * 1e6),
    h: new Float32Array(N), h2: new Float32Array(N), sp: new Float32Array(N), q: new Float32Array(N), d: new Float32Array(N),
    dx: 0, dy: 1, cx: 1, cy: 0, ecap: -1, boost: 0, pk: [0, 2, 0, 0.06], ph: [], T0: 0,
  };
  for (let i = 0; i < 8; i++) S.ph.push(Math.random() * TAU);
  params.s = S;
}

// ---- per step wind
let TAL = 0.17, wx = 0, wy = 1, cx = 1, cy = 0, KE = 0, TX = [0, 0, 0, 0], TY = [0, 0, 0, 0];
const TAPS = [-8.5, -4, 4, 8.5];

function wander(S, tau) {
  const p = S.ph;
  const f = (A, P, k) => A * (sin((TAU * tau) / P + p[k]) - sin(p[k]));
  return f(16, 71, 0) + f(12, 113, 1) + f(7, 197, 2);
}
function gust(S, tau) {
  const p = S.ph;
  return 1 + 0.15 * (sin((TAU * tau) / 53 + p[3]) - sin(p[3])) + 0.1 * (sin((TAU * tau) / 89 + p[4]) - sin(p[4]));
}

function bil(h, px, py) {
  px = px < 0 ? 0 : px > W - 1.001 ? W - 1.001 : px;
  py = py < 0 ? 0 : py > H - 1.001 ? H - 1.001 : py;
  const x0 = px | 0, y0 = py | 0, fx = px - x0, fy = py - y0, i = y0 * W + x0;
  return (h[i] * (1 - fx) + h[i + 1] * fx) * (1 - fy) + (h[i + W] * (1 - fx) + h[i + W + 1] * fx) * fy;
}

function cellAt(S, i, x, y, Su, Qu, len) {
  const h = S.h, hi = h[i];
  let Sn = Su - SLOPE * len;
  if (hi > Sn) Sn = hi;
  S.sp[i] = Sn;
  const sf = exp(-(Sn - hi) * ISH);
  const xl = x > 0 ? i - 1 : i, xr = x < W - 1 ? i + 1 : i, yu = y > 0 ? i - W : i, yd = y < H - 1 ? i + W : i;
  const gw = 0.5 * (wx * (h[xr] - h[xl]) + wy * (h[yd] - h[yu]));
  const e = gw > 0 ? (gw > GM ? 1 : gw / GM) : 0;
  let hm = 0;
  for (let k = 0; k < 4; k++) hm += bil(h, x + TX[k], y + TY[k]);
  const cu = cl((hm * 0.25 - hi) / 0.3, -1, 1);
  const corr = 1 + 0.8 * cu;
  let li = ((hi - H0) * LS) | 0;
  li = li < 0 ? 0 : li > LUTN - 1 ? LUTN - 1 : li;
  const so = SOFT[li];
  const ex = BASE + e;
  S.d[i] = -min(0.06, KE * (Qu + Q0) * ex * sf * so * corr);
  let Qn = Qu * (1 - LAM * len * (1 - so)) + PK * len * so * sf * ex * (1 - Qu / QMAX);
  Qn *= 1 - 0.08 * (1 - sf);
  S.q[i] = Qn < 0 ? 0 : Qn;
}

function sweep(S) {
  const q = S.q, sp = S.sp;
  const ax = abs(wx), ay = abs(wy);
  if (ay >= ax) {
    const sy = wy > 0 ? 1 : -1, tx = wx / ay, len = 1 / ay;
    for (let r = 0; r < H; r++) {
      const y = sy > 0 ? r : H - 1 - r, yp = y - sy;
      for (let x = 0; x < W; x++) {
        const i = y * W + x, sx = x - tx;
        let Su = -9, Qu = 0;
        if (yp >= 0 && yp < H && sx >= 0 && sx <= W - 1) {
          const x0 = sx | 0, f = sx - x0, x1 = x0 < W - 1 ? x0 + 1 : x0, b = yp * W;
          Su = sp[b + x0] * (1 - f) + sp[b + x1] * f;
          Qu = q[b + x0] * (1 - f) + q[b + x1] * f;
        }
        cellAt(S, i, x, y, Su, Qu, len);
      }
    }
  } else {
    const sx = wx > 0 ? 1 : -1, ty = wy / ax, len = 1 / ax;
    for (let c = 0; c < W; c++) {
      const x = sx > 0 ? c : W - 1 - c, xp = x - sx;
      for (let y = 0; y < H; y++) {
        const i = y * W + x, syy = y - ty;
        let Su = -9, Qu = 0;
        if (xp >= 0 && xp < W && syy >= 0 && syy <= H - 1) {
          const y0 = syy | 0, f = syy - y0, y1 = y0 < H - 1 ? y0 + 1 : y0;
          Su = sp[y0 * W + xp] * (1 - f) + sp[y1 * W + xp] * f;
          Qu = q[y0 * W + xp] * (1 - f) + q[y1 * W + xp] * f;
        }
        cellAt(S, i, x, y, Su, Qu, len);
      }
    }
  }
}

function relax(S, m, wf) {
  const h = S.h, g = S.h2, d = S.d;
  const kd = min(0.2, KD * m * wf), kt = min(0.18, KT * m * wf);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x, c = h[i] + d[i];
      const l = (x > 0 ? h[i - 1] + d[i - 1] : c), r = (x < W - 1 ? h[i + 1] + d[i + 1] : c);
      const u = (y > 0 ? h[i - W] + d[i - W] : c), b = (y < H - 1 ? h[i + W] + d[i + W] : c);
      let dd = kd * (l + r + u + b - 4 * c);
      let t = 0;
      let z = l - c; t += z > TAL ? z - TAL : z < -TAL ? z + TAL : 0;
      z = r - c; t += z > TAL ? z - TAL : z < -TAL ? z + TAL : 0;
      z = u - c; t += z > TAL ? z - TAL : z < -TAL ? z + TAL : 0;
      z = b - c; t += z > TAL ? z - TAL : z < -TAL ? z + TAL : 0;
      dd += kt * t;
      const v = c + dd;
      g[i] = v < -0.1 ? -0.1 : v;
    }
  }
  S.h = g; S.h2 = h;
}

function shiftX(S, s) {
  const h = S.h;
  S.ox += s;
  for (let y = 0; y < H; y++) {
    const row = y * W;
    if (s > 0) { h.copyWithin(row + 1, row, row + W - 1); h[row] = fresh(S, -S.ox, y - S.oy); }
    else { h.copyWithin(row, row + 1, row + W); h[row + W - 1] = fresh(S, W - 1 - S.ox, y - S.oy); }
  }
}
function shiftY(S, s) {
  const h = S.h;
  S.oy += s;
  if (s > 0) { h.copyWithin(W, 0, N - W); for (let x = 0; x < W; x++) h[x] = fresh(S, x - S.ox, -S.oy); }
  else { h.copyWithin(0, W, N); for (let x = 0; x < W; x++) h[N - W + x] = fresh(S, x - S.ox, H - 1 - S.oy); }
}

function setFrame(S) {
  const ar = (S.hd * PI) / 180;
  S.dx = -sin(ar); S.dy = cos(ar); S.cx = cos(ar); S.cy = sin(ar);
}

function step(S, m) {
  const K = S.k;
  S.t += DT * m;
  const tau = S.t - S.T0;
  const hdT = 36 + 75 * cl(K[2], -1, 1);
  S.hd += (hdT - S.hd) * (1 - exp(-(DT * m) / 0.8));
  setFrame(S);
  const a = S.hd + wander(S, tau), ar = (a * PI) / 180;
  wx = -sin(ar); wy = cos(ar); cx = cos(ar); cy = sin(ar);
  for (let k = 0; k < 4; k++) { TX[k] = TAPS[k] * cx; TY[k] = TAPS[k] * cy; }
  const wind = cl(K[1], 0.3, 6) * gust(S, tau);
  KE = KE0 * wind * m;
  const ecap = 0.018 * Math.pow(14, -K[3]);
  TAL = 0.17 * Math.pow(1.7, K[3]);
  S.fat = 1 + 0.16 * K[3];
  if (abs(ecap - S.ecap) > 1e-4) { S.ecap = ecap; strata(ecap); }
  sweep(S);
  relax(S, m, wind * 0.5);
  const v = V0 * wind * DT * m, sr = (S.hd * PI) / 180;
  S.ax += -sin(sr) * v; S.ay += cos(sr) * v;
  while (S.ax >= 1) { shiftX(S, 1); S.ax -= 1; }
  while (S.ax <= -1) { shiftX(S, -1); S.ax += 1; }
  while (S.ay >= 1) { shiftY(S, 1); S.ay -= 1; }
  while (S.ay <= -1) { shiftY(S, -1); S.ay += 1; }
}

export function update(dt, input, params) {
  if (!params.s) setup(params);
  const S = params.s, kv = (input && input.knobValues) || [0, 2, 0, 0.06], d = cl(dt || 0, 0, 0.1);
  if (!S.k) S.k = [0, 2, 0, 0.06];
  const al = S.first ? 1 : 1 - exp(-d / 0.35);
  for (let i = 0; i < 4; i++) if (isFinite(kv[i])) S.k[i] += (kv[i] - S.k[i]) * al;
  if (S.first) {
    S.first = false;
    const WU = 420, M = 10;
    S.T0 = WU * DT * M;
    S.hd = 36 + 75 * cl(S.k[2], -1, 1);
    setFrame(S);
    for (let i = 0; i < N; i++) S.h[i] = fresh(S, i % W, floor(i / W));
    S.t = 0;
    for (let n = 0; n < WU; n++) step(S, M);
    S.acc = 0; S.boost = 0;
  }
  else S.boost = S.boost * exp(-d / 1.8) + 20 * abs(S.k[2] - S.pk[2]) + 6 * abs(S.k[3] - S.pk[3]) + 1.5 * abs(S.k[1] - S.pk[1]);
  for (let i = 0; i < 4; i++) S.pk[i] = S.k[i];
  // a turned knob runs the model fast for a moment, up to 36 times
  const m = 1 + 35 * cl(S.boost / 6, 0, 1), n = m > 24 ? 4 : m > 12 ? 3 : m > 5 ? 2 : 1;
  S.acc += d;
  while (S.acc >= DT) { for (let q = 0; q < n; q++) step(S, m / n); S.acc -= DT; }
}

// ---- the picture
const LX = -0.579, LY = -0.579, LZ = 0.574;
export function draw(display, params) {
  const S = params.s;
  if (!S || !S.k) return;
  const h = S.h, K = S.k;
  const shd = S.sp, lp = S.q, t1 = S.d, ao = S.h2;
  const zs = ZS * Math.pow(1.3, K[3]), drop = 0.99 / zs;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      let pl = -9;
      if (x > 0 && y > 0) pl = lp[i - W - 1] - drop;
      lp[i] = h[i] > pl ? h[i] : pl;
      shd[i] = sm(0, 0.12, pl - h[i]);
    }
  }
  // ambient occlusion: how far a cell lies under the mean of its 11 x 11 neighbourhood
  for (let y = 0; y < H; y++) {
    let acc = 0;
    const b = y * W;
    for (let x = -5; x <= 5; x++) acc += h[b + (x < 0 ? 0 : x)];
    for (let x = 0; x < W; x++) {
      t1[b + x] = acc / 11;
      const xa = x + 6 > W - 1 ? W - 1 : x + 6, xb = x - 5 < 0 ? 0 : x - 5;
      acc += h[b + xa] - h[b + xb];
    }
  }
  for (let x = 0; x < W; x++) {
    let acc = 0;
    for (let y = -5; y <= 5; y++) acc += t1[(y < 0 ? 0 : y) * W + x];
    for (let y = 0; y < H; y++) {
      const i = y * W + x;
      ao[i] = cl(1 - 2 * (acc / 11 - h[i]), 0.2, 1);
      const ya = y + 6 > H - 1 ? H - 1 : y + 6, yb = y - 5 < 0 ? 0 : y - 5;
      acc += t1[ya * W + x] - t1[yb * W + x];
    }
  }
  const ang = K[0] * TAU, c = cos(ang), s = sin(ang), kk = (1 - c) / 3, hh = s / sqrt(3);
  const m00 = c + kk, m01 = kk - hh, m02 = kk + hh, m10 = kk + hh, m12 = kk - hh, m20 = kk - hh, m21 = kk + hh;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x, hi = h[i];
      const xl = x > 0 ? i - 1 : i, xr = x < W - 1 ? i + 1 : i, yu = y > 0 ? i - W : i, yd = y < H - 1 ? i + W : i;
      const gx = 0.5 * (h[xr] - h[xl]) * zs, gy = 0.5 * (h[yd] - h[yu]) * zs;
      let lam = (LZ - LX * gx - LY * gy) / sqrt(1 + gx * gx + gy * gy) / LZ;
      lam = lam < 0 ? 0 : lam > 1.6 ? 1.6 : lam;
      const sl = min(1, sqrt(gx * gx + gy * gy) / 0.9);
      const t = lam * 0.8 * (1 - 0.8 * shd[i]) * (0.3 + 0.7 * ao[i]) * (1 - 0.3 * sl);
      let li = ((hi - H0) * LS) | 0;
      li = li < 0 ? 0 : li > LUTN - 1 ? LUTN - 1 : li;
      const ar = ALB[li * 3], ag = ALB[li * 3 + 1], ab = ALB[li * 3 + 2];
      // shade is a teal-violet that keeps a little of the rock, light is the rock itself
      const sr = 0.07 + 0.14 * ar, sg = 0.17 + 0.12 * ag, sb = 0.32 + 0.1 * ab;
      const LF = LIT + 0.16 * (1 - sm(0.1, 0.24, hi));
      const f = sm(0.04, 0.7, t), hl = cl((t - 0.8) / 0.3, 0, 1);
      let r = sr + (ar * LF - sr) * f, g = sg + (ag * LF * 0.97 - sg) * f, b = sb + (ab * LF * 0.92 - sb) * f;
      r = mx(r, 0.98, 0.9 * hl); g = mx(g, 0.8, 0.9 * hl); b = mx(b, 0.66, 0.9 * hl);
      const yl = 0.299 * r + 0.587 * g + 0.114 * b;
      r = yl + (r - yl) * DES; g = yl + (g - yl) * DES; b = yl + (b - yl) * DES;
      let R2 = m00 * r + m01 * g + m02 * b, G2 = m10 * r + m00 * g + m12 * b, B2 = m20 * r + m21 * g + m00 * b;
      R2 = R2 < 0 ? 0 : R2 > 1 ? 1 : R2; G2 = G2 < 0 ? 0 : G2 > 1 ? 1 : G2; B2 = B2 < 0 ? 0 : B2 > 1 ? 1 : B2;
      display.setPixel(x, y, (R2 * 255) | 0, (G2 * 255) | 0, (B2 * 255) | 0);
    }
  }
}
