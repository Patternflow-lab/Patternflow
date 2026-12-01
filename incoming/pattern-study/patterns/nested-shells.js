// ===== Patternflow pattern =====
// Title:   Nested Shells
// Family:  nestedsampling
// Idea:    Three boxes stacked on the panel each run Skilling's nested sampling on a likelihood landscape of Gaussian peaks, rings and crescents, where live points hold a softly lit region L > L* whose bright contour shrinks by 1/N in ln volume at every death, each dead point stays as an ember coloured by ln X so shells pile up like tree rings round the peaks, the region splits into islands at the saddles, and at the end the posterior weights L dX flare once as light before a new landscape starts on the box's own clock.
// Author:  patternflow-lab
// Date:    2026-12-01
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 304; after nested sampling (John Skilling, 2004), with the constrained random walk of its early implementations and the Gaussian shell test problem (Farhan Feroz, Mike Hobson and Michael Bridges, 2009)
// Round:   306
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Live=0..3, Peaks=-1..1, Pace=0.03..0.2
//
// Knob 1: Hue. Turns the arc of colours that runs from the first deaths to the last once round the wheel over the range, so the fill, the contour, the embers and the flash change colour together. At 0 the arc runs from violet through magenta to gold.
// Knob 2: Live. 0 to 3, opening at 2. How many live points each box holds, 20 at 0, 122 at 2 and 300 at 3. With few the points are big and each death takes 5% of the volume, so the shells are a few bright embers and a peak with one live point can be lost, with many the contour shrinks smoothly and the embers pack into a grain.
// Knob 3: Peaks. -1 to 1, opening at 0. How crowded and how thin the landscape is. At -1 a box holds one broad hill, ring or crescent, at 0 two to four, and at 1 four to six thin ones, so the region splits into more islands. Turning it re-rolls the landscapes box by box within a second or two.
// Knob 4: Pace. 0.03 to 0.2, opening near 0.06. How fast the volume shrinks, in e-folds of ln X a second: 0.1 at 0.03, 0.2 at 0.06 and 0.66 at 0.2. At the opening the three boxes take about 25, 35 and 50 seconds to go from the whole box to a few peaks.

const W = 64, H = 128, NPX = W * H;
const BH = [41, 42, 41], BY = [0, 43, 87];        // three boxes with two dark rows between them
const NMAX = 300, DMAX = 4200, NPAL = 40, NFX = 16;
const BF = [1.03, 0.74, 0.54];                     // each box's pace against the knob: about 25, 35 and 50 s a run at the opening
const EREF = 7;                                    // e-folds that carry the colour from violet to gold
const TAUE = 6.5;                                  // an ember keeps 1/e of its light over this many e-folds
const GAPT = 3.6;                                  // seconds from the end of a run to the next landscape, at the opening pace
const { floor, ceil, min, max, abs, exp, log, sqrt, sin, cos, atan2, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sstep = (a, b, x) => {
  const t = cl((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
// slow wanderers in each box: the hue of its palette, its pace, the breathing of its light
const OUT = [22, 17, 16];
const lse = (a, c) => (a > c ? a + log(1 + exp(c - a)) : c + log(1 + exp(a - c)));

// ---- random ---------------------------------------------------------------
function rnd(st) {
  let t = (st.rs = (st.rs + 0x6d2b79f5) >>> 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const gs = (st) => (rnd(st) + rnd(st) + rnd(st) - 1.5) * 2;

export function setup(params) {
  params.st = {
    init: false, t: 0, rs: (Math.random() * 4294967296) >>> 0,
    k: [0, 2, 0, 0.06], ks: [0, 2, 0, 0.06], N: 122, q: 0.6, rate: 0.2, gs: 1, boxes: [],
    R: new Float32Array(NPX), G: new Float32Array(NPX), B: new Float32Array(NPX),
  };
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
// the arc of an ember's life: violet, magenta, rose, amber, gold, by how deep in ln X it fell
const PU = [0, 0.3, 0.55, 0.75, 1], PH = [0.68, 0.8, 0.9, 1.0, 1.1], PS = [0.85, 0.85, 0.7, 0.55, 0.7];
function buildPal(st, b) {
  const h0 = st.ks[0] + b.hoff + 0.07 * b.ou[0];
  for (let i = 0; i < NPAL; i++) {
    const u = i / (NPAL - 1);
    let s = 0;
    while (s < 3 && u > PU[s + 1]) s++;
    const f = (u - PU[s]) / (PU[s + 1] - PU[s]);
    hsv(h0 + 0.68 + (PH[s] + (PH[s + 1] - PH[s]) * f - 0.68) * b.span, PS[s] + (PS[s + 1] - PS[s]) * f, 1);
    b.pal[i * 3] = cr; b.pal[i * 3 + 1] = cg; b.pal[i * 3 + 2] = cb;
  }
}

// ---- the likelihood ---------------------------------------------------------
// ln L of a box is the log of a sum of up to six parts. A peak is a Gaussian, tilted and a little oval.
// A ring is a Gaussian shell, exp(-(r - R)^2 / 2w^2), and a crescent is that shell held to one side by a
// von Mises weight exp(k (cos(theta - phi) - 1)). Eight numbers each: kind, centre, four shape numbers, ln height.
const tmp = new Float64Array(8);
function lik(b, x, y) {
  const c = b.comp, nc = b.nc;
  let m = -1e30;
  for (let k = 0; k < nc; k++) {
    const o = k * 8, dx = x - c[o + 1], dy = y - c[o + 2];
    let e;
    if (c[o] === 0) {
      const u = dx * c[o + 3] + dy * c[o + 4], v = dy * c[o + 3] - dx * c[o + 4];
      e = 0.5 * (u * u * c[o + 5] + v * v * c[o + 6]);
    } else {
      const r = sqrt(dx * dx + dy * dy) - c[o + 3];
      e = r * r * c[o + 4];
      if (c[o + 5] > 0) e += c[o + 5] * (1 - cos(atan2(dy, dx) - c[o + 6]));
    }
    tmp[k] = c[o + 7] - e;
    if (tmp[k] > m) m = tmp[k];
  }
  let s = 0;
  for (let k = 0; k < nc; k++) s += exp(tmp[k] - m);
  return m + log(s);
}

// a new landscape; c in 0..1 is how crowded and how thin it is
function genLand(st, b, c) {
  const comp = b.comp, h = b.h, nc = cl(Math.round(1 + 4.5 * c + (rnd(st) - 0.5) * 1.6), 1, 6);
  const px = [], py = [];
  b.nc = nc;
  for (let k = 0; k < nc; k++) {
    const o = k * 8, q = rnd(st);
    const kind = q < (k === 0 ? 0.34 : 0.17) ? 1 : q < (k === 0 ? 0.58 : 0.34) ? 2 : 0;
    comp[o + 7] = k === 0 ? 0 : -(0.4 + 2.6 * rnd(st)) * (0.35 + 0.65 * c);
    if (kind === 0) {
      const sg = (6.4 - 3.4 * c) * (0.7 + 0.6 * rnd(st)), ov = 1 + 0.7 * c * rnd(st), th = rnd(st) * PI;
      let x = 0, y = 0;
      for (let t = 0; t < 30; t++) {
        x = 5 + 54 * rnd(st); y = 5 + (h - 10) * rnd(st);
        let ok = true;
        for (let j = 0; j < px.length; j++) if ((x - px[j]) ** 2 + (y - py[j]) ** 2 < 144) ok = false;
        if (ok) break;
      }
      px.push(x); py.push(y);
      comp[o] = 0; comp[o + 1] = x; comp[o + 2] = y;
      comp[o + 3] = cos(th); comp[o + 4] = sin(th); comp[o + 5] = 1 / (sg * sg * ov); comp[o + 6] = ov / (sg * sg);
    } else {
      const R = kind === 1 ? 7.5 + 7 * rnd(st) : 9 + 6 * rnd(st), w = (3.4 - 1.7 * c) * (0.8 + 0.4 * rnd(st));
      comp[o] = 1;
      comp[o + 1] = R + 3 + (58 - 2 * R) * rnd(st); comp[o + 2] = R + 3 + (h - 6 - 2 * R) * rnd(st);
      comp[o + 3] = R; comp[o + 4] = 1 / (2 * w * w);
      comp[o + 5] = kind === 1 ? 0 : 1.2 + 2.8 * rnd(st); comp[o + 6] = rnd(st) * TAU;
    }
  }
}

// ln L on every LED, its gradient (so the contour can be drawn two LEDs wide whatever its slope) and
// each LED's own ln volume: the share of the box with a higher L
function buildGrid(b) {
  const h = b.h, n = b.n_px, LL = b.LL;
  for (let y = 0, p = 0; y < h; y++) for (let x = 0; x < W; x++, p++) LL[p] = lik(b, x + 0.5, y + 0.5);
  const srt = Float32Array.from(LL).sort();
  for (let y = 0, p = 0; y < h; y++)
    for (let x = 0; x < W; x++, p++) {
      const a = x > 0 ? LL[p - 1] : LL[p], c = x < W - 1 ? LL[p + 1] : LL[p];
      const d = y > 0 ? LL[p - W] : LL[p], e = y < h - 1 ? LL[p + W] : LL[p];
      const gx = (c - a) / ((x > 0 ? 1 : 0) + (x < W - 1 ? 1 : 0)), gy = (e - d) / ((y > 0 ? 1 : 0) + (y < h - 1 ? 1 : 0));
      b.GG[p] = max(0.06, sqrt(gx * gx + gy * gy));
      let lo = 0, hi = n;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (srt[mid] < LL[p]) lo = mid + 1; else hi = mid;
      }
      const up = cl(-log(max(0.5, n - lo - 0.5) / n) / 7.5, 0, 1);
      b.UP[p] = up;
      b.GL[p] = 0.07 * exp(-4 * (1 - up));
    }
}

// ---- the sampler ------------------------------------------------------------
let wx = 0, wy = 0, wl = 0;
// a copy of a live point walks inside L > L*: a Metropolis walk whose steps are the live points' own spread
// times a factor that rises on every accepted move and falls on every refused one, so it settles near 40% accepted
function walk(st, b, x, y, l, ls) {
  const sx = b.sc * b.sdx, sy = b.sc * b.sdy, h = b.h;
  let acc = 0;
  for (let t = 0; t < 14 && acc < 5; t++) {
    const nx = x + sx * gs(st), ny = y + sy * gs(st);
    if (nx < 0 || nx >= W || ny < 0 || ny >= h) { b.sc *= 0.975; continue; }
    const nl = lik(b, nx, ny);
    if (nl > ls) { x = nx; y = ny; l = nl; acc++; b.sc *= 1.04; } else b.sc *= 0.975;
  }
  b.sc = cl(b.sc, 0.01, 2.2);
  wx = x; wy = y; wl = l;
}

function spread(b) {
  const n = b.n, lx = b.lx, ly = b.ly;
  let mx = 0, my = 0, vx = 0, vy = 0;
  for (let i = 0; i < n; i++) { mx += lx[i]; my += ly[i]; }
  mx /= n; my /= n;
  for (let i = 0; i < n; i++) { vx += (lx[i] - mx) ** 2; vy += (ly[i] - my) ** 2; }
  b.sdx = max(0.35, sqrt(vx / n)); b.sdy = max(0.35, sqrt(vy / n));
}

function minLL(b) {
  let m = b.ll[0];
  for (let i = 1; i < b.n; i++) if (b.ll[i] < m) m = b.ll[i];
  return m;
}

// one death and one birth. Returns false when the run is over, which is never before the volume is under 1% of the box:
// then the evidence still to come, at best the highest live L times the volume left, has fallen under a share of the
// evidence gathered (Skilling's stopping rule), or the volume is a few LEDs.
function nsStep(st, b) {
  const n = b.n, ll = b.ll, lx = b.lx, ly = b.ly;
  let m = 0, hi = ll[0];
  for (let i = 1; i < n; i++) {
    const v = ll[i];
    if (v < ll[m]) m = i; else if (v > hi) hi = v;
  }
  const lo = ll[m];
  if (b.lnX < -5 && (hi + b.lnX < b.lz + b.lnEps || b.lnX < b.lnEnd)) return false;
  const lp = b.lnX, dX = exp(lp) * (1 - exp(-1 / n));
  b.lnX -= 1 / n;
  b.lz = lse(b.lz, lo + log(dX));
  if (b.nd < DMAX) {
    const k = b.nd++;
    b.dx[k] = lx[m]; b.dy[k] = ly[m]; b.dl[k] = lo; b.dw[k] = dX;
  }
  const u = cl(-b.lnX / EREF, 0, 1);
  ember(b, lx[m], ly[m], u);
  const f = b.fx, o = (b.fi++ % NFX) * 4;
  f[o] = lx[m]; f[o + 1] = ly[m]; f[o + 2] = 0; f[o + 3] = u;
  let j = (rnd(st) * (n - 1)) | 0;
  if (j >= m) j++;
  walk(st, b, lx[j], ly[j], ll[j], lo);
  lx[m] = wx; ly[m] = wy; ll[m] = wl;
  return true;
}

// the number of live points follows the knob during a run: new ones are born inside the contour, old ones removed at random
function adjustN(st, b, N) {
  if (N > b.n) {
    const ls = minLL(b);
    spread(b);
    for (let k = b.n; k < N; k++) {
      const j = (rnd(st) * b.n) | 0;
      walk(st, b, b.lx[j], b.ly[j], b.ll[j], ls);
      b.lx[k] = wx; b.ly[k] = wy; b.ll[k] = wl;
    }
    b.n = N;
  } else
    while (b.n > N) {
      const j = (rnd(st) * b.n) | 0, e = --b.n;
      b.lx[j] = b.lx[e]; b.ly[j] = b.ly[e]; b.ll[j] = b.ll[e];
    }
}

// ---- boxes ------------------------------------------------------------------
function makeBox(st, i) {
  const h = BH[i], n = W * h;
  const b = {
    i, h, y0: BY[i], n: 0, n_px: n, nc: 0, comp: new Float64Array(48),
    LL: new Float32Array(n), GG: new Float32Array(n), UP: new Float32Array(n), GL: new Float32Array(n),
    lx: new Float64Array(NMAX), ly: new Float64Array(NMAX), ll: new Float64Array(NMAX),
    dx: new Float32Array(DMAX), dy: new Float32Array(DMAX), dl: new Float64Array(DMAX), dw: new Float64Array(DMAX), nd: 0,
    EM: new Float32Array(n * 3), P: new Float32Array(n), pt: 99, fx: new Float32Array(NFX * 4), fi: 0,
    pal: new Float32Array(NPAL * 3), fg: new Float32Array(12), ou: [gs(st), gs(st), gs(st)],
    mode: 0, vis: 0, ft: 0, tRun: 0, acc: 0, sc: 0.4, sdx: 18, sdy: 12, lnX: 0, lz: -1e30, lnEps: -2, lnEnd: -7, pace: 1,
    lstar: 0, ld: 0, k3: 0, fw: 0.05 + 0.06 * rnd(st), fp: rnd(st) * TAU, hoff: 0, span: 1, gain: 1, q: 0.6,
    ct: new Float32Array(W * 3 * 2), rt: new Float32Array(h * 3 * 2),
  };
  for (let k = 0; k < 3; k++) {
    b.fg[k * 4] = (rnd(st) < 0.5 ? -1 : 1) * TAU / (50 + 80 * rnd(st));
    b.fg[k * 4 + 1] = (rnd(st) < 0.5 ? -1 : 1) * TAU / (34 + 56 * rnd(st));
    b.fg[k * 4 + 2] = (rnd(st) < 0.5 ? -1 : 1) * (0.04 + 0.1 * rnd(st));
    b.fg[k * 4 + 3] = rnd(st) * TAU;
  }
  return b;
}

function newRun(st, b) {
  genLand(st, b, (st.k[2] + 1) / 2);
  buildGrid(b);
  const N = st.N;
  b.n = N; b.nd = 0; b.lnX = 0; b.lz = -1e30; b.sc = 0.4; b.acc = 0; b.tRun = 0; b.mode = 0;
  for (let i = 0; i < N; i++) {
    b.lx[i] = W * rnd(st); b.ly[i] = b.h * rnd(st);
    b.ll[i] = lik(b, b.lx[i], b.ly[i]);
  }
  spread(b);
  b.pace = BF[b.i] * (0.82 + 0.36 * rnd(st));
  b.lnEps = log(0.04 + 0.16 * rnd(st));
  b.lnEnd = -(6.2 + 1.2 * rnd(st));
  b.hoff = (b.i - 1) * 0.03 + (rnd(st) - 0.5) * 0.08;
  b.span = 0.85 + 0.3 * rnd(st);
  b.gain = 0.85 + 0.35 * rnd(st);
  b.k3 = st.k[2];
  b.lstar = b.ld = minLL(b);
  b.fx.fill(0);
  for (let i = 2; i < b.fx.length; i += 4) b.fx[i] = 9;
}

// the ember a death leaves: a soft dot whose colour is the colour of its ln X
function ember(b, x, y, u) {
  const q = b.q, s = 1.25 - 0.4 * q, a = (0.95 - 0.5 * q) * (0.12 + 0.88 * u * u);
  const ci = ((u * (NPAL - 1) + 0.5) | 0) * 3, pal = b.pal, EM = b.EM, h = b.h;
  const r = ceil(2.2 * s), inv = 1 / (2 * s * s);
  const x0 = floor(x), y0 = floor(y);
  for (let py = max(0, y0 - r); py <= min(h - 1, y0 + r); py++)
    for (let px = max(0, x0 - r); px <= min(W - 1, x0 + r); px++) {
      const dx = px + 0.5 - x, dy = py + 0.5 - y, w = a * exp(-(dx * dx + dy * dy) * inv), o = (py * W + px) * 3;
      EM[o] += pal[ci] * w; EM[o + 1] += pal[ci + 1] * w; EM[o + 2] += pal[ci + 2] * w;
    }
}

function decayEmbers(b, dE, d, fast) {
  const f = fast ? exp(-d / 1.0) : exp(-dE / TAUE - d / 45), EM = b.EM;
  for (let i = 0; i < EM.length; i++) EM[i] *= f;
}

// at the end of a run the dead and the last live points are weighed by L dX, and the weights, blurred, are the posterior
function posterior(b) {
  const P = b.P, h = b.h;
  P.fill(0);
  let lm = -1e30, wm = 0;
  for (let k = 0; k < b.nd; k++) if (b.dl[k] > lm) lm = b.dl[k];
  for (let i = 0; i < b.n; i++) if (b.ll[i] > lm) lm = b.ll[i];
  const wl_ = exp(b.lnX) / b.n;
  for (let k = 0; k < b.nd; k++) wm = max(wm, exp(b.dl[k] - lm) * b.dw[k]);
  for (let i = 0; i < b.n; i++) wm = max(wm, exp(b.ll[i] - lm) * wl_);
  const splat = (x, y, w) => {
    if (w < 1e-3 * wm) return;
    const x0 = floor(x), y0 = floor(y);
    for (let py = max(0, y0 - 3); py <= min(h - 1, y0 + 3); py++)
      for (let px = max(0, x0 - 3); px <= min(W - 1, x0 + 3); px++) {
        const dx = px + 0.5 - x, dy = py + 0.5 - y;
        P[py * W + px] += (w / wm) * exp(-(dx * dx + dy * dy) / 2.2);
      }
  };
  for (let k = 0; k < b.nd; k++) splat(b.dx[k], b.dy[k], exp(b.dl[k] - lm) * b.dw[k]);
  for (let i = 0; i < b.n; i++) splat(b.lx[i], b.ly[i], exp(b.ll[i] - lm) * wl_);
  let pm = 1e-9;
  for (let p = 0; p < P.length; p++) pm = max(pm, P[p]);
  for (let p = 0; p < P.length; p++) P[p] = Math.pow(P[p] / pm, 0.6);
}

function endRun(st, b, post) {
  b.mode = 1;
  b.ft = post ? 0 : GAPT - 1 - 0.3 * b.i;
  if (post) { posterior(b); b.pt = 0; }
}

// ---- state ----------------------------------------------------------------
function stepBox(st, b, d) {
  // the end of a run, the flash and the gap run on a clock that goes faster when the pace is up
  const ds = d / st.gs;
  b.pt += ds;
  for (let i = 0; i < 3; i++) b.ou[i] += (-b.ou[i] * d) / OUT[i] + sqrt((2 * d) / OUT[i]) * gs(st);
  b.q = st.q;
  buildPal(st, b);
  for (let i = 0; i < NFX; i++) b.fx[i * 4 + 2] += d;
  if (b.mode === 0) {
    b.vis = min(1, b.vis + d / 1.8);
    b.tRun += d;
    if (st.N !== b.n) adjustN(st, b, st.N);
    spread(b);
    b.acc += st.rate * b.pace * exp(0.12 * b.ou[1]) * b.n * d;
    const ns = min(floor(b.acc), 48);
    b.acc = min(b.acc - ns, 1);
    const l0 = b.lnX;
    for (let s = 0; s < ns; s++)
      if (!nsStep(st, b)) { endRun(st, b, true); break; }
    decayEmbers(b, l0 - b.lnX, d, false);
    if (b.mode === 0) b.lstar = minLL(b);
    // a turn of the Peaks knob ends this box's run early and starts it on a new landscape, box by box
    if (b.mode === 0 && b.tRun > 2 && abs(st.k[2] - b.k3) > 0.1) endRun(st, b, false);
  } else {
    b.ft += ds;
    b.vis = max(0, b.vis - ds / 1.2);
    decayEmbers(b, 0, ds, true);
    if (b.ft >= GAPT) newRun(st, b);
  }
  b.ld += (b.lstar - b.ld) * (1 - exp(-d / 0.07));
}

export function update(dt, input, params) {
  if (!params.st) setup(params);
  const st = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  st.k = [cl(kv[0], 0, 1), cl(kv[1], 0, 3), cl(kv[2], -1, 1), cl(kv[3], 0.03, 0.2)];
  const d = cl(dt || 0, 0, 0.1);
  if (!st.init) {
    st.init = true;
    st.ks = st.k.slice();
  } else {
    const a = 1 - exp(-d / 0.2);
    st.ks[1] += (st.k[1] - st.ks[1]) * a;
    st.ks[3] += (st.k[3] - st.ks[3]) * a;
    st.ks[0] = st.k[0];
  }
  st.N = Math.round(20 * Math.pow(15, st.ks[1] / 3));
  st.q = log(st.N / 20) / log(15);
  st.rate = 3.33 * st.ks[3];
  st.gs = cl(sqrt(0.2 / st.rate), 0.55, 1.2);
  if (!st.boxes.length) {
    // the three boxes begin at different depths, 1.4, 0.5 and 3.2 e-folds into their runs
    const start = [-1.4, -0.5, -3.2];
    for (let i = 0; i < 3; i++) {
      const b = makeBox(st, i);
      st.boxes.push(b);
      newRun(st, b);
      b.vis = 1;
      buildPal(st, b);
      const tgt = start[i] * (0.85 + 0.3 * rnd(st)), chunk = ceil(b.n / 6);
      for (let c = 0; c < 4000 && b.lnX > tgt; c++) {
        if (c % 24 === 0) spread(b);
        if (!nsStep(st, b)) break;
        if (c % chunk === chunk - 1) decayEmbers(b, chunk / b.n, 0, false);
      }
      b.lstar = b.ld = minLL(b);
    }
  }
  st.t += d;
  for (let i = 0; i < 3; i++) stepBox(st, st.boxes[i], d);
}

// ---- drawing --------------------------------------------------------------
function drawBox(st, b) {
  const { R, G, B } = st, h = b.h, y0 = b.y0, pal = b.pal, EM = b.EM, t = st.t;
  const u = cl(-b.lnX / EREF, 0, 1), iu = (u * (NPAL - 1) + 0.5) | 0, ld = b.ld, vis = b.vis, br0 = exp(0.3 * b.ou[2]);
  const ur = pal[iu * 3], ug = pal[iu * 3 + 1], ub = pal[iu * 3 + 2];
  // a slow fog behind everything: three drifting waves of light, each its own size and speed
  const ct = b.ct, rt = b.rt, fg = b.fg;
  for (let k = 0; k < 3; k++) {
    for (let x = 0; x < W; x++) { const a = fg[k * 4] * x + fg[k * 4 + 2] * t + fg[k * 4 + 3]; ct[(k * W + x) * 2] = sin(a); ct[(k * W + x) * 2 + 1] = cos(a); }
    for (let y = 0; y < h; y++) { const a = fg[k * 4 + 1] * y; rt[(k * h + y) * 2] = sin(a); rt[(k * h + y) * 2 + 1] = cos(a); }
  }
  // the fog's own colour slides along the palette, violet to rose and back, on a beat of about a minute
  const fi = ((0.1 + 0.34 * (0.5 + 0.5 * sin(b.fw * t + b.fp))) * (NPAL - 1) | 0) * 3, fr = pal[fi], fgc = pal[fi + 1], fb = pal[fi + 2];
  const { LL, GG, UP, GL, P } = b;
  const pe = b.pt < 0.7 ? sstep(0, 0.7, b.pt) : exp(-(b.pt - 0.7) / 1.4), showP = b.pt < 9 && pe > 0.003;
  const ei = (NPAL - 1) * 3, er = pal[ei], eg = pal[ei + 1], eb = pal[ei + 2];
  for (let y = 0, p = 0; y < h; y++) {
    const row = (y0 + y) * W;
    for (let x = 0; x < W; x++, p++) {
      const d = (LL[p] - ld) / GG[p];
      const inn = sstep(-1.3, 1.3, d), rim = exp(-0.69 * d * d), up = UP[p];
      let fs = 0;
      for (let k = 0; k < 3; k++) fs += ct[(k * W + x) * 2] * rt[(k * h + y) * 2 + 1] + ct[(k * W + x) * 2 + 1] * rt[(k * h + y) * 2];
      const fv = 0.5 + fs / 6, fog = 0.14 * sstep(0.28, 0.75, fv);
      // the lit region: a calm fill that is a little brighter deeper in, with the contour as a bright line on its edge
      const fu = u + 0.35 * (up - u), fj = ((cl(fu, 0, 1) * (NPAL - 1) + 0.5) | 0) * 3;
      const bf = vis * b.gain * br0 * (inn * (0.05 + 0.17 * Math.pow(up, 1.4)) + (1 - inn) * GL[p]), br = vis * br0 * rim * 0.65;
      let r = pal[fj] * bf + ur * br + fr * fog, g = pal[fj + 1] * bf + ug * br + fgc * fog, bl = pal[fj + 2] * bf + ub * br + fb * fog;
      const e = p * 3;
      r += EM[e] * br0; g += EM[e + 1] * br0; bl += EM[e + 2] * br0;
      if (showP) {
        const v = P[p] * pe;
        r += (er * (1 - 0.5 * v) + 0.5 * v) * v; g += (eg * (1 - 0.5 * v) + 0.5 * v) * v; bl += (eb * (1 - 0.5 * v) + 0.5 * v) * v;
      }
      const o = row + x;
      R[o] = r; G[o] = g; B[o] = bl;
    }
  }
  // the live points: bright dots, bigger and brighter when there are few of them
  // where the cloud shrinks into a small region only as many points are drawn as keep about 3.5 LEDs apart; the rest are still alive but hidden in the glow
  const q = b.q, rr = 1.35 - 0.4 * q, il = (0.85 - 0.25 * q) * vis, nd = min(b.n, max(8, ceil((exp(b.lnX) * b.n_px) / 13)));
  const lr = ur + (1 - ur) * 0.45, lg = ug + (1 - ug) * 0.45, lb = ub + (1 - ub) * 0.45;
  const rc = ceil(rr + 1);
  for (let i = 0; i < nd; i++) {
    const x = b.lx[i], y = b.ly[i], xi = floor(x), yi = floor(y);
    for (let py = max(0, yi - rc); py <= min(h - 1, yi + rc); py++)
      for (let px = max(0, xi - rc); px <= min(W - 1, xi + rc); px++) {
        const dx = px + 0.5 - x, dy = py + 0.5 - y, a = cl((rr + 0.6 - sqrt(dx * dx + dy * dy)) / 1.2, 0, 1) * il;
        if (a <= 0) continue;
        const o = (y0 + py) * W + px;
        R[o] += lr * a; G[o] += lg * a; B[o] += lb * a;
      }
  }
  // the last few deaths flash white as they go
  for (let k = 0; k < NFX; k++) {
    const age = b.fx[k * 4 + 2], a0 = exp(-age / 0.28) * 0.9 * vis;
    if (a0 < 0.03) continue;
    const x = b.fx[k * 4], y = b.fx[k * 4 + 1], xi = floor(x), yi = floor(y);
    for (let py = max(0, yi - 2); py <= min(h - 1, yi + 2); py++)
      for (let px = max(0, xi - 2); px <= min(W - 1, xi + 2); px++) {
        const dx = px + 0.5 - x, dy = py + 0.5 - y, a = a0 * exp(-(dx * dx + dy * dy) / 1.6), o = (y0 + py) * W + px;
        R[o] += a; G[o] += a * 0.93; B[o] += a * 0.9;
      }
  }
}

// past 0.7 the brightest channel is eased towards 1 and the others follow it, so a crowd of embers saturates in its own colour and does not wash to white
const knee = (v) => (v < 0.7 ? 1 : (0.7 + 0.3 * (1 - exp(-(v - 0.7) / 0.3))) / v);

export function draw(display, params) {
  const st = params.st;
  if (!st) return;
  if (!st.init) update(0, { knobValues: st.k }, params);
  const { R, G, B } = st;
  R.fill(0); G.fill(0); B.fill(0);
  for (let i = 0; i < 3; i++) drawBox(st, st.boxes[i]);
  for (let y = 0, o = 0; y < H; y++)
    for (let x = 0; x < W; x++, o++)
    {
      const k = knee(max(R[o], G[o], B[o])) * 255;
      display.setPixel(x, y, (R[o] * k + 0.5) | 0, (G[o] * k + 0.5) | 0, (B[o] * k + 0.5) | 0);
    }
}
