// ===== Patternflow pattern =====
// Title:   Onion Layers
// Family:  convexlayers
// Idea:    Every frame the convex layers of 40 to 160 wandering points are peeled out for real, hull after hull until nothing is left, and the panel paints the nested polygons as bands of a teal-to-gold ramp with glowing 2 LED edges, bright corner dots, a halo on the deepest layer and a dim glow outside, while the cloud drifts from blob to disc to ring, splits in two, grows far outliers and has points thrown out and called back.
// Author:  patternflow-lab
// Date:    2026-12-02
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: convex layers, or onion peeling (Chazelle, On the convex layers of a planar set, 1985, from memory), the same peeling as an ordering of multivariate data (Barnett, The ordering of multivariate data, 1976, from memory), the layer number as a cheap stand-in for halfspace depth (Tukey, Mathematics and the picturing of data, 1975, from memory), the monotone chain hull (Andrew, Another efficient algorithm for convex hulls in two dimensions, 1979, from memory). Original here: the cloud that never stops morphing (three radial quantile functions blended, clusters, tails, thrown and merged points), the colour by depth held back by polygon size, the glow that leans from each edge into its band, the glow outside; pattern round 318.
// Round:   318
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Speed=0.3..3, Shape=-1..1, Points=-1..1
//
// Knob 1: Hue. 0 to 1, opening at 0. Turns the ramp round the wheel about the grey axis, brightness kept. At 0 the outside is ink teal and the bands run green, lime, pale gold at the core; turning up it passes olive, brown and amber quickly (0.1 to 0.3), is rose near 0.35, violet at 0.5, blue at 0.75 and teal again at 1. It drifts 0.035 of a turn either way by itself.
// Knob 2: Speed. 0.3 to 3, opening at 2. How fast the points move, spring, wander and are thrown: at 0.3 they are 7 times slower than at 2, at 3 one and a half times quicker. The slow drift of the shape speeds up only from 0.83 to 1.1 times.
// Knob 3: Shape. -1 to 1, opening at 0. A Gaussian blob at -1, a uniform disc or rounded square at 0, a thin annulus at 1, where the layers crowd into a rim round one big flat polygon. The shape also wanders 0.5 either way about the knob, folded back at the ends, so at an end the nearest shapes still come by; with 68 points the mean layer count is 8.5 at -1, 7.9 at 0 and 7.1 at 1.
// Knob 4: Points. -1 to 1, opening at 0.06. 40 points at -1, 68 where it opens, 160 at 1, one gained or lost every 0.1 s: a new point appears on top of another and drifts off, a leaving one first walks into its nearest neighbour. 40 points make 3 to 7 layers, 160 make 10 to 18.
//
// The model. Each frame the layers are computed again from the true positions: the points sorted by x, Andrew's monotone chain for the hull of what is left, those points taken out, again. A point on the line of a hull edge is no corner and falls to the next layer. The last layer is a triangle, a segment or a point. A point has an angle (a random walk) and a radial rank U that wanders slowly; its radius comes from three quantile functions at the same U, Rayleigh for a Gaussian blob, the square root of U for a uniform disc, a band near 1 of width 0.07 to 0.32 for an annulus, blended by the shape, and a factor from 2 to 6 turns the circle toward a rounded square. Now and then the shape grows two clusters or a heavy tail (the bulk pulled in, the few points of high rank pushed out several times over). It is stretched along a wandering axis and sheared a little, then scaled so the second largest x and y reach about 0.9 of the half panel, a little less or more as it breathes. Every number is a sum of three sines with periods (60 s to 7 min) that do not divide each other. Each point rides a damped spring toward its place, with a little noise. Every 5 to 12 s a point of the outer two layers is thrown toward a corner and the spring brings it back.
// Where it leaves the maths. A layer is exact each frame, but with 68 points some point changes layer in 29 of every 30 frames, so the picture goes through a 40 ms exponential filter: a corner changing hands is softened, no polygon is morphed into another. Positions pass a soft wall past 0.78 of the half panel (nothing reaches 0.98), so the layers are those of the squashed cloud, which is what is drawn. The layer number orders points by hull depth and is not Tukey depth. The panel is an affine map of the unit square, which convex layers do not notice.
// What is drawn. The band inside layer d takes the ramp at (d - 1) over the layer count (at least 5), held to the greens while the polygon is nearly as big as the hull, each depth swelling on its own clock (17 to 53 s), neighbours 9% apart, under a tint of 7 slow plane waves (24 to 61 LED). Edges are anti-aliased lines 2 LED across, pale mint at 62%, with a glow leaning 4 LED into the band, faded to 55% where bands are thinner than about 4 LED (the hull never). Every point is the corner of one layer, so each corner is a dot 3.4 LED across with a faint glow. A gold halo wraps the middle of the deepest layer. Outside the hull the ramp goes on down to a dim teal with distance, brighter when the cloud covers less of the panel. Colours are written as they should look on the panel and sent with chroma divided by 1.62.

const W = 64, H = 128, NPIX = W * H;
const { floor, ceil, abs, exp, sin, cos, sqrt, log, pow, tanh, round, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sst = (a, b, x) => {
  const t = cl((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

const MAXN = 160, MAXL = 80;
const CX = 32, CY = 64, RX = 30.5, RY = 62.5;   // the panel as a unit square: u, v in -1..1
const OM = 2.0, GA = 3.2;                        // the spring that pulls a point to its place in the shape
const SIGP = 0.055;                              // how far a point wanders off that place, in half panels
const KNEE = 0.78, LIMIT = 0.98;                 // soft wall at the panel edge
const T0 = 3422;                                // where the slow clock of the shape starts
const PRE_RUN = 26;                              // seconds the cloud is run before the first frame

// ---- the colours
const PRE = 1 / 1.62;
let m00 = 1, m01 = 0, m02 = 0, m10 = 0, m11 = 1, m12 = 0, m20 = 0, m21 = 0, m22 = 1;
function setHue(h) {
  const c = cos(TAU * h), s = sin(TAU * h);
  const a = 0.299, b = 0.587, d = 0.114;
  const i0 = 0.596, i1 = -0.274, i2 = -0.322, q0 = 0.211, q1 = -0.523, q2 = 0.312;
  const ri0 = c * i0 - s * q0, ri1 = c * i1 - s * q1, ri2 = c * i2 - s * q2;
  const rq0 = s * i0 + c * q0, rq1 = s * i1 + c * q1, rq2 = s * i2 + c * q2;
  m00 = a + 0.956 * ri0 + 0.621 * rq0; m01 = b + 0.956 * ri1 + 0.621 * rq1; m02 = d + 0.956 * ri2 + 0.621 * rq2;
  m10 = a - 0.272 * ri0 - 0.647 * rq0; m11 = b - 0.272 * ri1 - 0.647 * rq1; m12 = d - 0.272 * ri2 - 0.647 * rq2;
  m20 = a - 1.106 * ri0 + 1.703 * rq0; m21 = b - 1.106 * ri1 + 1.703 * rq1; m22 = d - 1.106 * ri2 + 1.703 * rq2;
}
function rot(c) {
  const y = 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2];
  const r = y + (c[0] - y) * PRE, g = y + (c[1] - y) * PRE, b = y + (c[2] - y) * PRE;
  return [
    cl(m00 * r + m01 * g + m02 * b, 0, 255),
    cl(m10 * r + m11 * g + m12 * b, 0, 255),
    cl(m20 * r + m21 * g + m22 * b, 0, 255),
  ];
}
// t = -0.35 is the far ambient, 0 the outermost band, 1 the core
const RAMP = [
  [-0.35, 14, 46, 56],
  [0.00, 22, 70, 72],
  [0.25, 26, 104, 92],
  [0.50, 44, 140, 96],
  [0.72, 96, 172, 78],
  [0.88, 188, 208, 90],
  [1.00, 250, 232, 150],
];
const TLO = -0.35, THI = 1.0;
const NL = 256;
const PALE = [225, 248, 228];
const GOLD = [255, 226, 140];

function fillRamp(lut) {
  for (let i = 0; i <= NL; i++) {
    const t = TLO + (THI - TLO) * i / NL;
    let k = 0;
    while (k < RAMP.length - 2 && t > RAMP[k + 1][0]) k++;
    const a = RAMP[k], b = RAMP[k + 1];
    const u = cl((t - a[0]) / (b[0] - a[0]), 0, 1);
    const c = rot([a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u, a[3] + (b[3] - a[3]) * u]);
    lut[i * 3] = c[0]; lut[i * 3 + 1] = c[1]; lut[i * 3 + 2] = c[2];
  }
}
const rampAt = (lut, t, out, o) => {
  const f = cl((t - TLO) / (THI - TLO), 0, 1) * NL;
  const i = floor(f), u = f - i, j = i < NL ? i + 1 : NL;
  out[o] = lut[i * 3] + (lut[j * 3] - lut[i * 3]) * u;
  out[o + 1] = lut[i * 3 + 1] + (lut[j * 3 + 1] - lut[i * 3 + 1]) * u;
  out[o + 2] = lut[i * 3 + 2] + (lut[j * 3 + 2] - lut[i * 3 + 2]) * u;
};

// ---- profiles looked up by squared distance
const NP = 256, LR = 5.5, LR2 = LR * LR;             // lines reach 5.5 LED
const LINE_LUT = new Float32Array(NP + 1);           // outside a polygon's edge
const INNER_LUT = new Float32Array(NP + 1);          // inside it, with a glow that leans into the band
for (let i = 0; i <= NP; i++) {
  const d2 = LR2 * i / NP, d = sqrt(d2);
  const base = (0.82 * exp(-d2 / (2 * 0.8 * 0.8)) + 0.2 * exp(-d2 / (2 * 2.0 * 2.0))) * sst(3.2, 2.2, d);
  LINE_LUT[i] = base;
  INNER_LUT[i] = Math.max(base, 0.34 * exp(-d / 2.6) * sst(5.5, 4.2, d));
}
const DR = 4.4, DR2 = DR * DR;                       // dots and their faint glow reach 4.4 LED
const DOT_LUT = new Float32Array(NP + 1);
for (let i = 0; i <= NP; i++) {
  const d = sqrt(DR2 * i / NP);
  const core = sst(0, 1, (1.7 - d) / 1.0);
  DOT_LUT[i] = Math.max(core, 0.3 * exp(-d * d / (2 * 1.7 * 1.7)));
}
const HR = 30, HR2 = HR * HR;
const HALO_LUT = new Float32Array(NP + 1);
for (let i = 0; i <= NP; i++) {
  const d2 = HR2 * i / NP;
  HALO_LUT[i] = 0.55 * exp(-d2 / (2 * 6 * 6)) + 0.2 * exp(-d2 / (2 * 14 * 14));
}

const fr = (v) => v - floor(v);

// ---- random numbers
function gz() {
  let u = Math.random();
  if (u < 1e-9) u = 1e-9;
  return sqrt(-2 * log(u)) * cos(TAU * Math.random());
}

// ---- a soft tint that drifts over the bands
// Seven plane waves, 24 to 61 LED long, each running at a speed and in a direction of its own.
const NWV = 7;
const WV = [];
for (let k = 0; k < NWV; k++) {
  const lam = 24 + 37 * ((k * 0.6180339887 + 0.21) % 1);                 // wavelength in LED
  const dir = TAU * ((k * 0.7548776662 + 0.11) % 1);
  const per = 31 + 53 * ((k * 0.5698402910 + 0.43) % 1);                 // seconds a wave takes to go by
  WV.push({ kx: TAU / lam * cos(dir), ky: TAU / lam * sin(dir) * 0.5, w: TAU / per, ph: TAU * ((k * 0.3247179572 + 0.77) % 1), a: 0.075 * (0.7 + 0.6 * ((k * 0.4142135624) % 1)) });
}

// ---- the slow drivers of the shape
// Driver i is three sines whose periods do not divide each other (from 60 s up to 7 min), a sum in -1..1.
const D_TILT = 0, D_ELONG = 1, D_FU = 2, D_FV = 3, D_SQ = 4, D_KAP = 5, D_CLUS = 6, D_TAIL = 7, D_THICK = 8, D_SHEAR = 9, D_ISO = 10, D_CU = 11, D_CV = 12;
const mix3 = (T, i) => {
  const p = 60 + 8 * i;
  return 0.5 * sin(TAU * T / p + 2.399963 * i) + 0.3 * sin(TAU * T / (p * 1.6180339) + 4.1 * i) + 0.2 * sin(TAU * T / (p * 2.7182818) + 1.3 * i);
};

// ---- state
function initState(kv) {
  const F = (n) => new Float64Array(n), G = (n) => new Float32Array(n), I = (n) => new Int16Array(n), B = (n) => new Uint8Array(n);
  return {
    T: T0, rt: 0, dt: 1 / 30, ks: kv.slice(), hue: -9, palCol: null,
    px: F(MAXN), py: F(MAXN), vx: F(MAXN), vy: F(MAXN), ph: F(MAXN), zu: F(MAXN), zc: F(MAXN), zt: F(MAXN),
    u0: F(MAXN), v0: F(MAXN), X: F(MAXN), Y: F(MAXN), scr: F(MAXN),
    alive: B(MAXN), dying: B(MAXN), buddy: I(MAXN),
    gu: 1, gv: 1, mp: { th: 0, e: 1, fu: 0.7, fv: 0.7, sq: 0, kap: 0.5, cw: 0, tw: 0, thick: 0.12, cu: 0, cv: 0, sh: 0, iso: 0 },
    spawnT: 0, flingT: 6,
    ord: I(MAXN), ordN: 0, rem: I(MAXN), hs: I(2 * MAXN + 4), taken: new Int32Array(MAXN), stamp: 0,
    layerOf: I(MAXN), lv: I(MAXN + 4), ls: I(MAXL + 2), K: 0, Ka: 0, Ks: 6,
    core: [32, 64], haloS: 0, cover: 0.5, ambG: 1, area: F(MAXL + 2), perim: F(MAXL + 2),
    lineS: G(MAXL + 2), dotS: G(MAXL + 2),
    // drawing
    ramp: G((NL + 1) * 3), amb: G(80 * 3), bandT: G(MAXL + 2), bandF: G(MAXL + 2),
    bandCol: G((MAXL + 2) * 3), lineCol: G((MAXL + 2) * 3), dotCol: G((MAXL + 2) * 3), haloCol: [0, 0, 0],
    xl: G(MAXL * H), xr: G(MAXL * H), diff: I(W + 2), en: G(MAXN * 3),
    dep: B(NPIX), lineI: G(NPIX), lineK: B(NPIX), dotI: G(NPIX), dotK: B(NPIX), haloI: G(NPIX),
    out: G(NPIX * 3), outOk: false,
    wsx: G(NWV * W), wcx: G(NWV * W), wsy: G(NWV * H), wcy: G(NWV * H),
  };
}

function clampKnobs(kv) {
  return [cl(kv[0], 0, 1), cl(kv[1], 0.3, 3), cl(kv[2], -1, 1), cl(kv[3], -1, 1)];
}
// 40 to 160 points, the knob reaching 68 where the Lab opens it
const pointsFor = (k) => round(k < 0.06 ? 68 * exp(log(68 / 40) * (k - 0.06) / 1.06) : 68 * exp(log(160 / 68) * (k - 0.06) / 0.94));

// ---- the shape
function evalMorph(st) {
  const T = st.T, mp = st.mp;
  mp.th = 2.6 * mix3(T, D_TILT) + 0.013 * T;
  mp.e = exp(0.55 * mix3(T, D_ELONG));
  mp.fu = 0.88 + 0.17 * mix3(T, D_FU);
  mp.fv = 0.93 + 0.15 * mix3(T, D_FV);
  mp.sq = cl(0.45 + 0.7 * mix3(T, D_SQ), 0, 1);
  // the shape wanders about the knob (-1 blob, 0 disc, 1 ring) and is folded back at the ends, so a knob at an end still sees its neighbours
  const kz = (st.ks[2] + 1) * 0.5 + 0.5 * mix3(T, D_KAP);
  mp.kap = cl(kz < 0 ? -kz : kz > 1 ? 2 - kz : kz, 0, 1);
  mp.sh = 0.35 * mix3(T, D_SHEAR);
  mp.iso = 0.85 * sst(-0.25, 0.55, mix3(T, D_ISO));
  // a cloud smaller than the panel may sit off its middle, by no more than the room it has
  const ru = Math.max(0, 1 - mp.fu), rv = Math.max(0, 1 - mp.fv);
  mp.cu = cl(0.5 * mix3(T, D_CU), -ru, ru);
  mp.cv = cl(0.5 * mix3(T, D_CV), -rv, rv);
  mp.thick = 0.07 + 0.25 * (0.5 + 0.5 * mix3(T, D_THICK));
  mp.cw = sst(0.24, 0.56, mix3(T, D_CLUS));
  mp.tw = sst(0.32, 0.64, mix3(T, D_TAIL));
}

// the place of point i in the shape, before the panel's own scale
function placeOf(st, i) {
  const mp = st.mp;
  const U = cl(1 / (1 + exp(-1.702 * st.zu[i])), 0.004, 0.996);
  const kap = mp.kap;
  let rho;
  const rD = sqrt(U);
  if (kap < 0.5) {
    const a = kap * 2;
    const rG = 0.46 * sqrt(-2 * log(1 - U));
    rho = rG + (rD - rG) * a;
  } else {
    const a = (kap - 0.5) * 2;
    const rR = 1 - mp.thick + mp.thick * U;
    rho = rD + (rR - rD) * a;
  }
  const ph = st.ph[i];
  const c = cos(ph), s = sin(ph);
  const p = 2 + 4 * mp.sq;
  const ac = abs(c), as = abs(s);
  const g = 1 / pow(pow(ac, p) + pow(as, p), 1 / p);
  let a = rho * g * c, b = rho * g * s;
  const cw = mp.cw;
  if (cw > 0.001) {
    const cs = tanh(2.5 * st.zc[i]) * 0.72;
    a = a + (cs + 0.6 * a - a) * cw;
    b = b + (0.6 * b - b) * cw;
  }
  const tw = mp.tw;
  if (tw > 0.001) {
    const f = (1 - 0.45 * tw) * (1 + tw * 5 * Math.max(0, st.zt[i] - 1.45));
    a *= f; b *= f;
  }
  const e = mp.e;
  const sx = a * e, sy = b / e;
  const ct = cos(mp.th), stt = sin(mp.th);
  const vv = sx * stt + sy * ct;
  st.u0[i] = sx * ct - sy * stt + mp.sh * vv;
  st.v0[i] = vv;
}

// the value that is the r-th largest of the first n of scr (r from 1)
function rankTop(scr, n, r) {
  for (let j = 0; j < r; j++) {
    let bi = j;
    for (let i = j + 1; i < n; i++) if (scr[i] > scr[bi]) bi = i;
    const t = scr[j]; scr[j] = scr[bi]; scr[bi] = t;
  }
  return scr[r - 1];
}

function fitGains(st, h, snap) {
  const mp = st.mp, scr = st.scr;
  let n = 0;
  for (let i = 0; i < MAXN; i++) if (st.alive[i] && !st.dying[i]) n++;
  if (n < 3) return;
  const r = 2;
  let m = 0;
  for (let i = 0; i < MAXN; i++) if (st.alive[i] && !st.dying[i]) scr[m++] = abs(st.u0[i]);
  const eu = Math.max(0.05, rankTop(scr, m, r));
  m = 0;
  for (let i = 0; i < MAXN; i++) if (st.alive[i] && !st.dying[i]) scr[m++] = abs(st.v0[i]);
  const ev = Math.max(0.05, rankTop(scr, m, r));
  // the cloud is stretched to fill the panel from side to side and top to bottom, or, as iso rises, kept in its own proportions
  const gu0 = mp.fu / eu, gv0 = mp.fv / ev, gi = Math.min(gu0, gv0);
  const gu = pow(gu0, 1 - mp.iso) * pow(gi, mp.iso), gv = pow(gv0, 1 - mp.iso) * pow(gi, mp.iso);
  const a = snap ? 1 : 1 - exp(-h / 2.2);
  st.gu += (gu - st.gu) * a;
  st.gv += (gv - st.gv) * a;
}

// ---- the cloud
function placeAll(st) {
  for (let i = 0; i < MAXN; i++) if (st.alive[i]) placeOf(st, i);
}

// a random point that is alive and not on its way out; with maxLayer, one of the outer layers if it can be found
function pick(st, maxLayer) {
  for (let tries = 0; tries < 60; tries++) {
    const j = (Math.random() * MAXN) | 0;
    if (st.alive[j] && !st.dying[j] && (maxLayer === 0 || tries > 40 || st.layerOf[j] <= maxLayer)) return j;
  }
  return -1;
}

// a new point appears on top of another one, with nearly its latents, and drifts away from it
function spawnPoint(st) {
  let i = 0;
  while (i < MAXN && st.alive[i]) i++;
  if (i >= MAXN) return;
  const b = pick(st, 0);
  if (b < 0) {
    st.px[i] = 0; st.py[i] = 0; st.vx[i] = 0; st.vy[i] = 0;
    st.ph[i] = Math.random() * TAU; st.zu[i] = gz(); st.zc[i] = gz(); st.zt[i] = gz();
  } else {
    st.px[i] = st.px[b] + 0.006 * gz(); st.py[i] = st.py[b] + 0.003 * gz();
    st.vx[i] = st.vx[b]; st.vy[i] = st.vy[b];
    st.ph[i] = st.ph[b] + 0.05 * gz(); st.zu[i] = st.zu[b] + 0.15 * gz();
    st.zc[i] = st.zc[b] + 0.15 * gz(); st.zt[i] = st.zt[b] + 0.15 * gz();
  }
  st.alive[i] = 1; st.dying[i] = 0; st.buddy[i] = -1;
}

function nearestOther(st, i) {
  let best = -1, bd = 1e9;
  for (let j = 0; j < MAXN; j++) {
    if (j === i || !st.alive[j] || st.dying[j]) continue;
    const dx = (st.px[j] - st.px[i]) * RX, dy = (st.py[j] - st.py[i]) * RY, d = dx * dx + dy * dy;
    if (d < bd) { bd = d; best = j; }
  }
  return best;
}

// a point is sent to its nearest neighbour and goes out when it gets there
function killPoint(st) {
  const i = pick(st, 0);
  if (i < 0) return;
  const b = nearestOther(st, i);
  if (b >= 0) { st.dying[i] = 1; st.buddy[i] = b; }
}

// a point of the outer two layers is thrown toward a corner of the panel, fast, and the spring brings it home
function flingPoint(st) {
  const i = pick(st, 2);
  if (i < 0) return;
  let tx = (Math.random() < 0.5 ? -1 : 1) * 0.95, ty = (Math.random() < 0.5 ? -1 : 1) * 0.97;
  if (abs(tx - st.px[i]) + abs(ty - st.py[i]) < 0.5) { tx = -tx; ty = -ty; }
  const dx = tx - st.px[i], dy = ty - st.py[i], sp = (2.5 + 1.2 * Math.random()) / (sqrt(dx * dx + dy * dy) || 1);
  st.vx[i] += sp * dx; st.vy[i] += sp * dy;
}

// one step of the cloud; h is the seconds of cloud time
function stepCloud(st, h, snap) {
  const mp = st.mp;
  // latents: the angle diffuses round the shape, the radial place and the other two wander slowly
  const sq = sqrt(h);
  const ringness = cl((mp.kap - 0.6) / 0.4, 0, 1);
  const sigp = SIGP * (1 - 0.55 * ringness);
  const sa = sigp * OM * sqrt(2 * GA);
  const au = exp(-h / 12), bu = sqrt(1 - au * au);
  const ac = exp(-h / 18), bc = sqrt(1 - ac * ac);
  const at = exp(-h / 10), bt = sqrt(1 - at * at);
  for (let i = 0; i < MAXN; i++) {
    if (!st.alive[i]) continue;
    st.ph[i] += 0.3 * sq * gz();
    st.zu[i] = st.zu[i] * au + bu * gz();
    st.zc[i] = st.zc[i] * ac + bc * gz();
    st.zt[i] = st.zt[i] * at + bt * gz();
  }
  placeAll(st);
  fitGains(st, h, snap);
  const gu = st.gu, gv = st.gv;
  for (let i = 0; i < MAXN; i++) {
    if (!st.alive[i]) continue;
    let qx, qy, om, ga, sg;
    if (st.dying[i]) {
      let b = st.buddy[i];
      if (b < 0 || !st.alive[b] || st.dying[b]) { b = nearestOther(st, i); st.buddy[i] = b; }
      if (b < 0) { st.alive[i] = 0; continue; }
      qx = st.px[b]; qy = st.py[b]; om = 3.5; ga = 5.5; sg = 0;
      const dx = (st.px[i] - qx) * RX, dy = (st.py[i] - qy) * RY;
      if (dx * dx + dy * dy < 0.5) { st.alive[i] = 0; st.dying[i] = 0; continue; }
    } else {
      qx = gu * st.u0[i] + mp.cu; qy = gv * st.v0[i] + mp.cv; om = OM; ga = GA; sg = sa;
    }
    st.vx[i] += (om * om * (qx - st.px[i]) - ga * st.vx[i]) * h + sg * sq * gz();
    st.vy[i] += (om * om * (qy - st.py[i]) - ga * st.vy[i]) * h + sg * sq * gz();
    st.px[i] += st.vx[i] * h;
    st.py[i] += st.vy[i] * h;
  }
}

const softClip = (u) => {
  const a = u < 0 ? -u : u;
  if (a < KNEE) return u;
  const c = KNEE + (LIMIT - KNEE) * tanh((a - KNEE) / (LIMIT - KNEE));
  return u < 0 ? -c : c;
};

// ---- convex layers
const cross = (X, Y, a, b, c) => (X[b] - X[a]) * (Y[c] - Y[a]) - (Y[b] - Y[a]) * (X[c] - X[a]);

let SX = null, SY = null;
const byX = (a, b) => SX[a] - SX[b] || SY[a] - SY[b];
function buildOrder(st) {
  let m = 0;
  for (let i = 0; i < MAXN; i++) if (st.alive[i]) st.ord[m++] = i;
  SX = st.X; SY = st.Y;
  st.ord.subarray(0, m).sort(byX);
  st.ordN = m;
}

function peel(st) {
  const X = st.X, Y = st.Y, rem = st.rem, hs = st.hs, lv = st.lv, ls = st.ls, taken = st.taken, layerOf = st.layerOf;
  let m = st.ordN;
  for (let j = 0; j < m; j++) rem[j] = st.ord[j];
  let K = 0, vc = 0;
  ls[0] = 0;
  st.stamp++;
  const stamp = st.stamp;
  while (m > 0) {
    let h = 0;
    if (K >= MAXL - 1) {                       // cannot happen with 160 points; the rest go in one last layer
      for (let j = 0; j < m; j++) hs[h++] = rem[j];
    } else if (m <= 2) {
      for (let j = 0; j < m; j++) hs[h++] = rem[j];
    } else {
      let k = 0;
      for (let j = 0; j < m; j++) {
        const p = rem[j];
        while (k >= 2 && cross(X, Y, hs[k - 2], hs[k - 1], p) <= 0) k--;
        hs[k++] = p;
      }
      const t = k + 1;
      for (let j = m - 2; j >= 0; j--) {
        const p = rem[j];
        while (k >= t && cross(X, Y, hs[k - 2], hs[k - 1], p) <= 0) k--;
        hs[k++] = p;
      }
      h = Math.max(1, k - 1);
    }
    for (let j = 0; j < h; j++) { const p = hs[j]; lv[vc++] = p; taken[p] = stamp; layerOf[p] = K + 1; }
    K++;
    ls[K] = vc;
    let w = 0;
    for (let j = 0; j < m; j++) if (taken[rem[j]] !== stamp) rem[w++] = rem[j];
    m = w;
  }
  st.K = K;
  let Ka = 0;
  for (let k = 0; k < K; k++) if (ls[k + 1] - ls[k] >= 3) Ka = k + 1;
  st.Ka = Ka;
  // the middle of the deepest layer
  const a = ls[K - 1], b = ls[K];
  let cx = 0, cy = 0;
  for (let j = a; j < b; j++) { cx += X[lv[j]]; cy += Y[lv[j]]; }
  st.core[0] = cx / (b - a); st.core[1] = cy / (b - a);
  // where the bands are thin (area over perimeter) lines and dots are drawn fainter, so a crowded cloud stays a clean stack of colours
  const area = st.area, perim = st.perim;
  for (let k = 0; k < K; k++) {
    const a0 = ls[k], b0 = ls[k + 1];
    let A = 0, P = 0;
    if (b0 - a0 >= 3) {
      for (let j = a0; j < b0; j++) {
        const p = lv[j], q = lv[j + 1 < b0 ? j + 1 : a0];
        A += X[p] * Y[q] - X[q] * Y[p];
        const dx = X[q] - X[p], dy = Y[q] - Y[p];
        P += sqrt(dx * dx + dy * dy);
      }
    }
    area[k] = 0.5 * abs(A); perim[k] = P;
  }
  area[K] = 0; perim[K] = 0;
  st.haloS = Ka > 0 ? sqrt(area[Ka - 1]) : 0;
  for (let k = 0; k < K; k++) {
    const inner = perim[k] > 1e-6 ? (area[k] - area[k + 1]) / perim[k] : 0;
    const outer = k > 0 && perim[k - 1] > 1e-6 ? (area[k - 1] - area[k]) / perim[k - 1] : 9;
    const w = Math.min(inner, outer);
    const f = sst(1.4, 4.4, w);
    st.lineS[k + 1] = k === 0 ? 1 : 0.55 + 0.45 * f;
    st.dotS[k + 1] = 0.7 + 0.3 * f;
  }
}

function geometry(st) {
  const X = st.X, Y = st.Y;
  for (let i = 0; i < MAXN; i++) {
    if (!st.alive[i]) continue;
    X[i] = CX + RX * softClip(st.px[i]);
    Y[i] = CY + RY * softClip(st.py[i]);
  }
  buildOrder(st);
  peel(st);
}

// ---- hooks
function refreshColours(st) {
  const k1 = st.ks[0];
  // the knob turns the ramp round the wheel, quickly through the olive and brown that dark teal, lime and gold turn into
  const hue = 0.65 * k1 + 0.3 * sst(0.1, 0.32, k1) + 0.035 * (0.6 * sin(TAU * st.rt / 131 + 0.9) + 0.4 * sin(TAU * st.rt / 211 + 4.2));
  if (abs(hue - st.hue) > 0.0012) {
    st.hue = hue;
    setHue(hue);
    fillRamp(st.ramp);
    const amb = st.amb;
    for (let i = 0; i < 80; i++) {
      const t = -0.03 - 0.32 * (1 - exp(-i / 16));
      rampAt(st.ramp, t, amb, i * 3);
    }
    const pa = rot(PALE), go = rot(GOLD);
    st.palCol = pa;
    st.haloCol[0] = go[0]; st.haloCol[1] = go[1]; st.haloCol[2] = go[2];
  }
}

function bandColours(st) {
  const Kd = Math.max(st.Ks, 5);
  const n = Math.min(st.K, MAXL) + 1;
  const pa = st.palCol;
  for (let d = 1; d <= n; d++) {
    // every depth swells and fades on a clock of its own, from 17 to 53 s, so a stack of many layers is not one smooth ramp
    const wob = sin(TAU * st.T / (17 + 36 * fr(d * 0.7548776662 + 0.1234)) + TAU * fr(d * 0.5698402910 + 0.37));
    // the warm end of the ramp belongs to small polygons: a polygon that is nearly as big as the hull stays in the greens
    const sz = st.area[0] > 1 ? sqrt(st.area[d - 1] / st.area[0]) : 0;
    const cap = 0.15 + 1.1 * pow(1 - sz, 0.7);
    const t = cl(Math.min((d - 1) / (Kd - 1), cap) + 0.15 * wob, 0, 1);
    st.bandT[d] = t;
    const f = d & 1 ? 1.09 : 0.91;                 // neighbouring bands differ a little so that the layers read
    st.bandF[d] = f;
    rampAt(st.ramp, t, st.bandCol, d * 3);
    st.bandCol[d * 3] *= f; st.bandCol[d * 3 + 1] *= f; st.bandCol[d * 3 + 2] *= f;
  }
  for (let d = 1; d <= n; d++) {
    for (let c = 0; c < 3; c++) {
      const b = st.bandCol[d * 3 + c];
      const lc = b + (pa[c] - b) * 0.62;
      st.lineCol[d * 3 + c] = lc;
      st.dotCol[d * 3 + c] = lc + (pa[c] - lc) * 0.8;
    }
  }
}

export function setup(params) {
  params.st = null;
}

export function update(dt, input, params) {
  const kv = clampKnobs((input && input.knobValues) || [0, 2, 0, 0.06]);
  let st = params.st;
  if (!st) {
    st = params.st = initState(kv);
    const n0 = pointsFor(kv[3]);
    refreshColours(st);
    evalMorph(st);
    for (let i = 0; i < n0; i++) {
      st.alive[i] = 1; st.buddy[i] = -1;
      st.ph[i] = Math.random() * TAU; st.zu[i] = gz(); st.zc[i] = gz(); st.zt[i] = gz();
    }
    placeAll(st);
    fitGains(st, 1, true);
    for (let i = 0; i < n0; i++) {
      st.px[i] = st.gu * st.u0[i] + st.mp.cu; st.py[i] = st.gv * st.v0[i] + st.mp.cv;
      st.vx[i] = 0.1 * gz(); st.vy[i] = 0.1 * gz();
    }
    const sp = cl(kv[1] / 2, 0.15, 1.5);
    const steps = round(PRE_RUN * 30);
    for (let s = 0; s < steps; s++) {
      st.T += (0.8 + 0.2 * sp) / 30;
      evalMorph(st);
      stepCloud(st, sp / 30, false);
      st.flingT -= 1 / 30;
      if (st.flingT <= 0) { flingPoint(st); st.flingT = 5 + 7 * Math.random(); }
    }
    geometry(st);
    st.Ks = st.Ka;
    return;
  }
  const d = cl(dt || 0, 0, 0.1);
  const sm = (tau) => 1 - exp(-d / tau);
  st.ks[0] = kv[0];
  st.ks[1] += (kv[1] - st.ks[1]) * sm(0.2);
  st.ks[2] += (kv[2] - st.ks[2]) * sm(0.3);
  st.ks[3] = kv[3];
  const sp = cl(st.ks[1] / 2, 0.15, 1.5);
  st.rt += d;
  st.dt = d;
  st.T += d * (0.8 + 0.2 * sp);
  evalMorph(st);
  refreshColours(st);
  // the number of points follows the knob one at a time
  const nT = pointsFor(st.ks[3]);
  let na = 0;
  for (let i = 0; i < MAXN; i++) if (st.alive[i] && !st.dying[i]) na++;
  st.spawnT += d;
  while (st.spawnT > 0.1) {
    st.spawnT -= 0.1;
    if (na < nT) { spawnPoint(st); na++; } else if (na > nT) { killPoint(st); na--; }
  }
  st.flingT -= d * sp;
  if (st.flingT <= 0) { flingPoint(st); st.flingT = 5 + 7 * Math.random(); }
  stepCloud(st, d * sp, false);
  geometry(st);
  st.Ks += (st.Ka - st.Ks) * sm(0.6);
}

// ---- drawing
function put(display, x, y, r, g, b) {
  const m = r > g ? (r > b ? r : b) : (g > b ? g : b);
  if (m > 225) { const s = 225 / m; r *= s; g *= s; b *= s; }
  display.setPixel(x, y, (r + 0.5) | 0, (g + 0.5) | 0, (b + 0.5) | 0);
}

function fillDepth(st) {
  const K = st.K, ls = st.ls, lv = st.lv, X = st.X, Y = st.Y, xl = st.xl, xr = st.xr;
  const n = Math.min(K, MAXL);
  for (let k = 0; k < n; k++) {
    xl.fill(1e9, k * H, k * H + H);
    xr.fill(-1e9, k * H, k * H + H);
  }
  for (let k = 0; k < n; k++) {
    const a = ls[k], b = ls[k + 1];
    if (b - a < 3) continue;
    const base = k * H;
    for (let j = a; j < b; j++) {
      const p = lv[j], q = lv[j + 1 < b ? j + 1 : a];
      const ax = X[p], ay = Y[p], bx = X[q], by = Y[q];
      if (ay === by) continue;
      const y0 = ay < by ? ay : by, y1 = ay < by ? by : ay;
      const r0 = Math.max(0, ceil(y0 - 0.5)), r1 = Math.min(H - 1, floor(y1 - 0.5));
      const sl = (bx - ax) / (by - ay);
      for (let y = r0; y <= r1; y++) {
        const x = ax + (y + 0.5 - ay) * sl;
        if (x < xl[base + y]) xl[base + y] = x;
        if (x > xr[base + y]) xr[base + y] = x;
      }
    }
  }
  const dep = st.dep, diff = st.diff;
  let lit = 0;
  for (let y = 0; y < H; y++) {
    diff.fill(0);
    for (let k = 0; k < n; k++) {
      const a = xl[k * H + y], b = xr[k * H + y];
      if (a > b) continue;
      let x0 = ceil(a - 0.5), x1 = floor(b - 0.5);
      if (x0 < 0) x0 = 0;
      if (x1 > W - 1) x1 = W - 1;
      if (x1 >= x0) { diff[x0]++; diff[x1 + 1]--; }
    }
    let c = 0;
    for (let x = 0; x < W; x++) { c += diff[x]; dep[y * W + x] = c; if (c > 0) lit++; }
  }
  st.cover = lit / NPIX;
}

function splatSeg(st, ax, ay, bx, by, k, inner) {
  const dx = bx - ax, dy = by - ay;
  const len2 = dx * dx + dy * dy;
  if (len2 < 1e-6) return;
  const inv = 1 / len2;
  const lineI = st.lineI, lineK = st.lineK;
  const steep = abs(dy) >= abs(dx);
  const sl = steep ? dx / dy : dy / dx;
  const reach = LR * sqrt(1 + sl * sl);
  const a0 = steep ? (ay < by ? ay : by) : (ax < bx ? ax : bx);
  const a1 = steep ? (ay < by ? by : ay) : (ax < bx ? bx : ax);
  const lim = steep ? H - 1 : W - 1, lim2 = steep ? W - 1 : H - 1;
  let i0 = floor(a0 - LR), i1 = ceil(a1 + LR);
  if (i0 < 0) i0 = 0;
  if (i1 > lim) i1 = lim;
  for (let i = i0; i <= i1; i++) {
    const ic = i + 0.5;
    const yy = ic < a0 ? a0 : ic > a1 ? a1 : ic;
    const c = steep ? ax + (yy - ay) * sl : ay + (yy - ax) * sl;
    let j0 = floor(c - reach), j1 = ceil(c + reach);
    if (j0 < 0) j0 = 0;
    if (j1 > lim2) j1 = lim2;
    for (let j = j0; j <= j1; j++) {
      const px = steep ? j + 0.5 : ic, py = steep ? ic : j + 0.5;
      let t = ((px - ax) * dx + (py - ay) * dy) * inv;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const qx = ax + t * dx - px, qy = ay + t * dy - py;
      const d2 = qx * qx + qy * qy;
      if (d2 >= LR2) continue;
      const lut = inner && dx * (py - ay) - dy * (px - ax) > 0 ? INNER_LUT : LINE_LUT;
      const v = lut[(d2 * (NP / LR2)) | 0];
      const o = steep ? i * W + j : j * W + i;
      if (v > lineI[o]) { lineI[o] = v; lineK[o] = k; }
    }
  }
}

// a round profile stamped on the panel: the largest value wins, or, with k = 0, the values add up
function splatRound(buf, kbuf, lut, R, x, y, k, amp) {
  const R2 = R * R, ix = NP / R2;
  const x0 = Math.max(0, floor(x - R)), x1 = Math.min(W - 1, ceil(x + R));
  const y0 = Math.max(0, floor(y - R)), y1 = Math.min(H - 1, ceil(y + R));
  for (let j = y0; j <= y1; j++) {
    const dy = j + 0.5 - y;
    for (let i = x0; i <= x1; i++) {
      const dx = i + 0.5 - x, d2 = dx * dx + dy * dy;
      if (d2 >= R2) continue;
      const v = amp * lut[(d2 * ix) | 0], o = j * W + i;
      if (k === 0) buf[o] += v;
      else if (v > buf[o]) { buf[o] = v; kbuf[o] = k; }
    }
  }
}

export function draw(display, params) {
  if (!params.st) update(0, { knobValues: [0, 2, 0, 0.06] }, params);
  const st = params.st;
  const K = Math.min(st.K, MAXL), ls = st.ls, lv = st.lv, X = st.X, Y = st.Y;
  bandColours(st);
  fillDepth(st);
  st.lineI.fill(0); st.dotI.fill(0); st.haloI.fill(0);
  for (let k = 0; k < K; k++) {
    const a = ls[k], b = ls[k + 1], kc = k + 1;
    if (b - a >= 2) {
      const last = b - a === 2 ? b - 1 : b;
      for (let j = a; j < last; j++) {
        const p = lv[j], q = lv[j + 1 < b ? j + 1 : a];
        splatSeg(st, X[p], Y[p], X[q], Y[q], kc, b - a >= 3);
      }
    }
    for (let j = a; j < b; j++) splatRound(st.dotI, st.dotK, DOT_LUT, DR, X[lv[j]], Y[lv[j]], kc, 1);
  }
  splatRound(st.haloI, null, HALO_LUT, HR * cl(st.haloS / 22, 0.8, 2), st.core[0], st.core[1], 0, 0.3);

  // the outer hull as half-planes, for the glow outside it
  const a0 = ls[0], b0 = ls[1], n1 = b0 - a0;
  const ex = st.en;
  let ne = 0;
  if (n1 >= 3) {
    for (let j = a0; j < b0; j++) {
      const p = lv[j], q = lv[j + 1 < b0 ? j + 1 : a0];
      const dx = X[q] - X[p], dy = Y[q] - Y[p];
      const l = sqrt(dx * dx + dy * dy);
      if (l < 1e-6) continue;
      const nx = dy / l, ny = -dx / l;
      ex[ne * 3] = nx; ex[ne * 3 + 1] = ny; ex[ne * 3 + 2] = nx * X[p] + ny * Y[p];
      ne++;
    }
  }
  const al = 1 - exp(-st.dt / 0.04);
  const out = st.out, dep = st.dep, amb = st.amb, bandCol = st.bandCol, lineCol = st.lineCol, dotCol = st.dotCol;
  const lineI = st.lineI, lineK = st.lineK, dotI = st.dotI, dotK = st.dotK, haloI = st.haloI, hc = st.haloCol;
  // the glow outside the cloud is brighter where the cloud covers less, so the picture's brightness does not swing with its size
  st.ambG += ((1 + 0.6 * (1 - st.cover)) - st.ambG) * (1 - exp(-st.dt / 1.5));
  const ag = st.ambG;
  const first = !st.outOk;
  const ramp = st.ramp, tScale = NL / (THI - TLO), tBase = TLO * tScale;
  // the tint's sin(kx x + ky y + w t + ph) as products of a column part and a row part
  const wsx = st.wsx, wcx = st.wcx, wsy = st.wsy, wcy = st.wcy;
  for (let k = 0; k < NWV; k++) {
    const v = WV[k], p0 = v.w * st.rt + v.ph;
    for (let x = 0; x < W; x++) { const a = v.kx * (x - 31.5) + p0; wsx[k * W + x] = sin(a); wcx[k * W + x] = cos(a); }
    for (let y = 0; y < H; y++) { const a = v.ky * (y - 63.5); wsy[k * H + y] = sin(a) * v.a; wcy[k * H + y] = cos(a) * v.a; }
  }
  const gain = 1 + 0.03 * (0.6 * sin(TAU * st.rt / 37.1 + 1.2) + 0.4 * sin(TAU * st.rt / 61.7 + 4.0));
  for (let y = 0; y < H; y++) {
    const py = y + 0.5;
    for (let x = 0; x < W; x++) {
      const p = y * W + x, d = dep[p];
      let r, g, b;
      if (d === 0) {
        let dist = -1e9;
        const px = x + 0.5;
        for (let e = 0; e < ne; e++) {
          const v = ex[e * 3] * px + ex[e * 3 + 1] * py - ex[e * 3 + 2];
          if (v > dist) dist = v;
        }
        const ai = dist < 0 ? 0 : dist > 78 ? 78 : (dist + 0.5) | 0;
        r = amb[ai * 3] * ag; g = amb[ai * 3 + 1] * ag; b = amb[ai * 3 + 2] * ag;
      } else {
        // a soft tint, a few plane waves, drifts over the bands
        let tint = 0;
        for (let k = 0; k < NWV; k++) tint += wsx[k * W + x] * wcy[k * H + y] + wcx[k * W + x] * wsy[k * H + y];
        let ix = ((st.bandT[d] + tint) * tScale - tBase) | 0;
        ix = ix < 0 ? 0 : ix > NL ? NL : ix;
        const fb = st.bandF[d];
        r = ramp[ix * 3] * fb; g = ramp[ix * 3 + 1] * fb; b = ramp[ix * 3 + 2] * fb;
      }
      const li = lineI[p];
      if (li > 0.003) {
        const k3 = lineK[p] * 3;
        const q = li * st.lineS[lineK[p]];
        r += (lineCol[k3] - r) * q; g += (lineCol[k3 + 1] - g) * q; b += (lineCol[k3 + 2] - b) * q;
      }
      const di = dotI[p];
      if (di > 0.003) {
        const k3 = dotK[p] * 3;
        const q = di * st.dotS[dotK[p]];
        r += (dotCol[k3] - r) * q; g += (dotCol[k3 + 1] - g) * q; b += (dotCol[k3 + 2] - b) * q;
      }
      const hi = haloI[p];
      if (hi > 0.003) {
        r += hc[0] * hi * 0.35; g += hc[1] * hi * 0.35; b += hc[2] * hi * 0.35;
      }
      r *= gain; g *= gain; b *= gain;
      const o = p * 3;
      if (first) { out[o] = r; out[o + 1] = g; out[o + 2] = b; }
      else { out[o] += (r - out[o]) * al; out[o + 1] += (g - out[o + 1]) * al; out[o + 2] += (b - out[o + 2]) * al; }
      put(display, x, y, out[o], out[o + 1], out[o + 2]);
    }
  }
  st.outOk = true;
}
