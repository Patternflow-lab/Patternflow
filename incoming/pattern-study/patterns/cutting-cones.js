// ===== Patternflow pattern =====
// Title:   Cutting Cones
// Family:  osteon
// Idea:    A cross-section of compact bone under crossed polarizers that never stops being rebuilt: cutting cones bore round tunnels into the old bone, osteoblasts refill each tunnel from the outside in with one lamella at a time until only a Haversian canal is left, and a newer osteon that cuts across an older one leaves it as a crescent of interstitial lamellae behind a dark cement line.
// Author:  patternflow-lab
// Date:    2026-11-29
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: Haversian remodeling of cortical bone, osteoclasts boring a cutting cone and osteoblasts laying concentric lamellae behind it, the cement line and the interstitial lamellae left by older osteons (Harold Frost, basic multicellular unit, 1960s; Haversian canals, Clopton Havers 1691; from memory), lamellae bright and dark by collagen orientation under crossed polarizers (from memory), targeted remodeling of the oldest bone (from memory), painter's algorithm of overlapping discs, newest on top; the sped-up clock, the radius and speed of the units, the eccentric lamellae, the slowly turning polarizer and the colour ramps are original, pattern round 287
// Round:   287
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Speed=0.6..3.6, Size=-1..1, Lamella=-1..1
//
// Knob 1: Hue. Turns every colour once round the wheel about the grey axis (the sum of the channels stays put). At 0 the lamellae are pale amber, ivory and blue-grey on a deep navy ground.
// Knob 2: Speed. 0.6 to 3.6, opening at 2. How fast the bone is rebuilt. New cutting cones start 0.8 times as often at 0.6 and 1.8 times as often at 3.6 as at the opening, and the cone and the filling run 0.88 to 1.38 times the opening pace, so the whole plate turns over in about 55 s at the bottom, 44 s at the opening and 24 s at the top, with more holes open at once and more freshly laid pale lamellae the higher it goes.
// Knob 3: Size. -1 to 1, opening at 0. The magnification of the plate: an osteon is 9 to 15 LED across the radius at 0, 6.7 to 11 at -1 and 12 to 20 at 1, and the lamellae keep their LED width, so the bigger the osteon the more lamellae it carries. Turned live, the whole plate zooms about its middle at once.
// Knob 4: Lamella. -1 to 1, opening at 0.06. The width of one lamella, 2.0 LED at -1, 3.0 at the opening and 4.3 at 1. Each lamella is one flat tone, bright or dim by the way its collagen runs, so thin lamellae make fine growth rings and thick ones a few bold bands. Turned live, the rings of every osteon already on the plate widen or narrow at once.
//
// The model. The plate is 88 by 176 units, a window of 86 by 171 units at Size -1 and larger than the panel at every other setting. It holds a list of osteons. An osteon has a centre, a radius R of 9 to 15 units, a birth time and a few numbers that set its look. The picture is painted oldest first, so a pixel belongs to the newest osteon that reaches it.
// An osteon goes through three stages on a clock that runs 0.88 to 1.38 times real time with Speed. The cone: for 5 s (with a spread of 0.85 to 1.2) a dark hole grows from the centre out to R, quick at first, with a cyan-white ring at its edge where the osteoclasts work, and it cuts away whatever older osteon it covers. The filling: after a rest of 1 s the osteoblasts lay lamellae from the outside in, one after another, in 23 s (0.8 to 1.25), each new lamella pale for a moment and then settling to its own tone. The canal: a hole of 2.2 to 3.8 LED radius is left for good.
// New cones start at a rate that turns all the bone over in about 44 s at the opening (a real remodeling cycle takes months, and the plate is a time-lapse), and the Poisson draw is smoothed (three-fold gamma) so that cones do not clump. Each cone picks the oldest bone of ten random candidate spots, by the mean age under five points of the candidate, so no corner of the plate stays ancient, and it never starts inside the inner four fifths of an osteon still being built. An osteon that no pixel belongs to any more is dropped. The first frame is already the steady state: the model runs 2.5 turnovers before it shows anything, at the Speed of the opening knob.
// Each lamella is one tone, m + A s, where s runs near plus and minus one and flips sign on most steps, so bright and dim lamellae alternate the way collagen orientation does. The tone goes through a cool ramp (navy, slate blue, blue-grey, near white) and a warm ramp (dark plum, rose-brown, amber, ivory) mixed by a number of the osteon's own, so some osteons are amber and some blue-grey. Under crossed polarizers every lamella also carries a brush along two crossed directions, a bright lamella dark along the arms and a dim one bright along them, 34 percent deep, and the brush swings as the polarizers turn at about 0.07 rad a second with two slow wobbles on top, so it never comes back to the same angle.
// Not physics, drawn for the eye: the ring of light at the cone's edge, the pale rim on each freshly laid lamella, the age tint that mutes old bone toward slate and lowers its contrast, the eccentric lamellae (inner rings shift toward the canal's side by up to 11 percent of R), the rounded bumps on each outline (a second and a third harmonic of up to 13 and 6 percent), the faint rose in the canal that breathes, the zoom of the plate, and the dark groove two LED wide on every boundary between two osteons, which is a cement line only where a newer osteon cut an older one.

const W = 64, H = 128;
const { floor, exp, log, sin, cos, sqrt, min, max, pow, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sm = (a, b, v) => ((v = cl((v - a) / (b - a), 0, 1)), v * v * (3 - 2 * v));
const mx = (a, b, t) => a + (b - a) * t;
const rnd = (a, b) => a + (b - a) * Math.random();

const HX = 44, HY = 88;          // half-size of the plate in units
const GW = 2 * HX, GH = 2 * HY;  // coverage grid, one cell a unit
const AREA = GW * GH;
const A_MEAN = 470;              // mean area of one osteon
const TRES = 44;                 // turnover time of the plate at Speed 2, model seconds
const T_DIG = 5, T_FILL = 23, REST = 1;
const AGE_T = 120;               // age at which bone has gone most of the way to slate
const PRIM_AGE = 4000;
const GAIN = 0.8;

// colour ramps, b from 0 to 1
const COOL = [[0, 0.05, 0.07, 0.18], [0.3, 0.16, 0.24, 0.44], [0.55, 0.38, 0.5, 0.68], [0.8, 0.74, 0.82, 0.9], [1, 0.95, 0.97, 0.96]];
const WARM = [[0, 0.1, 0.07, 0.12], [0.3, 0.34, 0.25, 0.3], [0.55, 0.72, 0.55, 0.32], [0.8, 0.98, 0.8, 0.48], [1, 1, 0.95, 0.78]];
const _c = [0, 0, 0];
function ramp(tab, b) {
  b = cl(b, 0, 1);
  let j = 1;
  while (j < tab.length - 1 && b > tab[j][0]) j++;
  const a = tab[j - 1], c = tab[j], f = (b - a[0]) / (c[0] - a[0]);
  _c[0] = mx(a[1], c[1], f); _c[1] = mx(a[2], c[2], f); _c[2] = mx(a[3], c[3], f);
}
function tone(b, tint, out, o3) {
  ramp(COOL, b); const r0 = _c[0], g0 = _c[1], b0 = _c[2];
  ramp(WARM, b);
  out[o3] = mx(r0, _c[0], tint); out[o3 + 1] = mx(g0, _c[1], tint); out[o3 + 2] = mx(b0, _c[2], tint);
}

const gam3 = () => -(log(1 - Math.random()) + log(1 - Math.random()) + log(1 - Math.random())) / 3;
const cutFrac = (age, td) => { const u = cl(age / td, 0, 1); return 1 - (1 - u) * (1 - u); };

export function setup(params) {
  params.s = {
    T: 0, first: true, k: [0, 2, 0, 0.06], sp: 1, zoom: 1, thick: 2.8, hue: 0,
    spT: 1, zoomT: 1, thickT: 2.8,
    os: [], hz: 0, E: gam3(), pruneAt: 0, psi: 0, rt: 0,
    own: new Int16Array(W * H), dxA: new Float32Array(W * H), dyA: new Float32Array(W * H),
    buf: new Float32Array(W * H * 3), grid: new Int16Array(GW * GH), cnt: new Int32Array(2048),
  };
}

function targets(S) {
  const K = S.k;
  const k2 = cl(K[1], 0.6, 3.6);
  S.spT = k2 < 2 ? 0.8 + 0.2 * (k2 - 0.6) / 1.4 : 1 + 0.8 * (k2 - 2) / 1.6;
  S.zoomT = pow(2, 0.42 * cl(K[2], -1, 1));
  S.thickT = 2 * pow(2.15, (cl(K[3], -1, 1) + 1) / 2);
}

// radius factor of an osteon's outline in the direction (c, s), a unit vector
function shapeF(o, c, s) {
  const c2 = c * c - s * s, s2 = 2 * c * s;
  const c3 = c * (4 * c * c - 3), s3 = s * (3 - 4 * s * s);
  return 1 + o.e2 * (c2 * o.c2c + s2 * o.c2s) + o.e3 * (c3 * o.c3c + s3 * o.c3s);
}

// age of the bone under a point (units), newest osteon first
function ageAt(S, T, x, y) {
  const os = S.os;
  for (let i = os.length - 1; i >= 0; i--) {
    const o = os[i], dx = x - o.cx, dy = y - o.cy, rc = o.R * cutFrac(T - o.t0, o.td);
    if (dx * dx + dy * dy <= rc * rc) return T - o.t0;
  }
  return PRIM_AGE;
}

function birth(S, tb) {
  const R = rnd(9, 15);
  let bx = 0, by = 0, best = -1;
  for (let c = 0; c < 10; c++) {
    const x = rnd(-HX - 3, HX + 3), y = rnd(-HY - 3, HY + 3);
    let bad = false;
    for (const o of S.os) {
      if (tb - o.t0 < o.td + o.tf * 0.95) {
        const dx = x - o.cx, dy = y - o.cy;
        if (dx * dx + dy * dy < 0.64 * o.R * o.R) { bad = true; break; }
      }
    }
    if (bad) continue;
    let sc = 0;
    for (let q = 0; q < 5; q++) {
      const a = rnd(0, TAU), rr = q ? 0.55 * R : 0;
      sc += ageAt(S, tb, x + rr * cos(a), y + rr * sin(a));
    }
    sc *= rnd(0.7, 1.3);
    if (sc > best) { best = sc; bx = x; by = y; }
  }
  if (best < 0) return;
  const p2 = rnd(0, TAU), p3 = rnd(0, TAU), sa = rnd(0, TAU), sh = rnd(0.04, 0.11);
  const o = {
    cx: bx, cy: by, t0: tb, R, td: T_DIG * rnd(0.85, 1.2), tf: T_FILL * rnd(0.8, 1.25),
    e2: rnd(0.04, 0.13), c2c: cos(p2), c2s: sin(p2), e3: rnd(0.02, 0.06), c3c: cos(p3), c3s: sin(p3),
    crel: rnd(0.17, 0.25), shx: sh * cos(sa), shy: sh * sin(sa),
    m: rnd(0.38, 0.6), A: rnd(0.22, 0.34), tint: Math.random(),
    alt: new Float32Array(16), lc: new Float32Array(48),
    sx: 0, sy: 0, Rs: 0, rc: 0, rcut: 0, front: 0, head: 0, nb: 0, kmul: 0,
  };
  let sg = Math.random() < 0.5 ? 1 : -1;
  for (let k = 0; k < 16; k++) { o.alt[k] = sg * rnd(0.6, 1); if (Math.random() < 0.85) sg = -sg; }
  S.os.push(o);
}

// drop osteons that no pixel of the plate belongs to
function prune(S) {
  const g = S.grid, os = S.os, T = S.T, n = os.length;
  g.fill(-1);
  for (let i = 0; i < n; i++) {
    const o = os[i], rc = o.R * cutFrac(T - o.t0, o.td);
    if (rc < 0.5) continue;
    const ext = rc * 1.25 + 1;
    const x0 = max(0, floor(o.cx + HX - ext)), x1 = min(GW - 1, floor(o.cx + HX + ext));
    const y0 = max(0, floor(o.cy + HY - ext)), y1 = min(GH - 1, floor(o.cy + HY + ext));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const dx = x + 0.5 - HX - o.cx, dy = y + 0.5 - HY - o.cy, r = sqrt(dx * dx + dy * dy);
      if (r < 1e-6) { g[y * GW + x] = i; continue; }
      if (r <= rc * shapeF(o, dx / r, dy / r)) g[y * GW + x] = i;
    }
  }
  const cnt = n > S.cnt.length ? (S.cnt = new Int32Array(n * 2)) : S.cnt;
  cnt.fill(0, 0, n);
  for (let p = 0; p < g.length; p++) if (g[p] >= 0) cnt[g[p]]++;
  const keep = [];
  for (let i = 0; i < n; i++) if (cnt[i] > 0 || T - os[i].t0 < os[i].td + 1) keep.push(os[i]);
  S.os = keep;
}

function rate(S) { return (AREA / (A_MEAN * TRES)) * pow(S.sp, 0.45); } // births per model second
function clockRate(S) { return pow(S.sp, 0.55); }                          // model seconds per real second

function advance(S, dm) {
  S.T += dm;
  S.hz += rate(S) * dm;
  while (S.hz >= S.E) { S.hz -= S.E; S.E = gam3(); birth(S, S.T - rnd(0, 0.5) * dm); }
}

function easeKnobs(S, jump, d) {
  const e = (tau) => (jump ? 1 : 1 - exp(-d / tau));
  S.sp += (S.spT - S.sp) * e(0.4);
  S.zoom += (S.zoomT - S.zoom) * e(0.35);
  S.thick += (S.thickT - S.thick) * e(0.3);
  S.hue += (S.k[0] - S.hue) * e(0.3);
}

export function update(dt, input, params) {
  if (!params.s) setup(params);
  const S = params.s, kv = (input && input.knobValues) || [0, 2, 0, 0.06], d = cl(dt || 0, 0, 0.1);
  for (let i = 0; i < 4; i++) if (isFinite(kv[i])) S.k[i] = kv[i];
  targets(S);
  if (S.first) {
    S.first = false;
    easeKnobs(S, true, 0);
    // run the plate to its steady state before the first frame, one model second a step
    const turn = TRES / pow(S.sp, 0.45), steps = floor(2.5 * turn);
    S.T = -steps; S.hz = 0; S.E = gam3();
    for (let n = 0; n < steps; n++) { advance(S, 1); if (n % 12 === 11) prune(S); }
    S.T = 0; S.pruneAt = 2;
    prune(S);
    S.rt = rnd(0, 400);
  } else easeKnobs(S, false, d);
  S.rt += d;
  S.psi = 0.07 * S.rt + 0.9 * sin(0.037 * S.rt + 1) + 0.6 * sin(0.0113 * S.rt + 2);
  advance(S, d * clockRate(S));
  S.pruneAt -= d;
  if (S.pruneAt <= 0) { prune(S); S.pruneAt = 2; }
}

// ---- the picture
export function draw(display, params) {
  const S = params.s;
  if (!S || S.first) return;
  const { os, own, dxA, dyA, buf } = S, T = S.T, z = S.zoom, th = S.thick, n = os.length;

  // per-osteon numbers for this frame
  for (let i = 0; i < n; i++) {
    const o = os[i], age = T - o.t0;
    o.sx = 32 + z * o.cx; o.sy = 64 + z * o.cy; o.Rs = z * o.R;
    o.rc = cl(o.crel * o.Rs, 2.2, 3.8);
    o.rcut = o.Rs * cutFrac(age, o.td);
    const fa = age - o.td - REST;
    const fp = cl(fa / o.tf, 0, 1);
    const D = max(0.01, o.Rs - o.rc);
    const L = max(1, Math.ceil(D / th));
    const x = (1 - pow(1 - fp, 1.5)) * L, m = floor(x);
    o.front = o.Rs - (fp <= 0 ? 0 : fp >= 1 ? D : min(D, th * (m + sm(0.15, 0.85, x - m))));
    o.head = age < o.td ? 1 : exp(-(age - o.td) / 2.2);
    o.nb = fp < 1 ? (fp > 0 ? 1 : 0) : exp(-(fa - o.tf) / 3);
    const old = 1 - exp(-age / AGE_T);
    o.kmul = 0.34 * (1 - 0.3 * old);
    const A = o.A * (1 - 0.45 * old), m0 = o.m * (1 - 0.15 * old), tint = o.tint * (1 - 0.6 * old);
    for (let k = 0; k < 16; k++) tone(cl(m0 + A * o.alt[k], 0.04, 1), tint, o.lc, k * 3);
  }

  // painter: oldest first, the newest osteon that reaches a pixel owns it
  own.fill(-1);
  for (let i = 0; i < n; i++) {
    const o = os[i];
    if (o.rcut < 0.3) continue;
    const ext = o.rcut * 1.25 + 1;
    const x0 = max(0, floor(o.sx - ext)), x1 = min(W - 1, floor(o.sx + ext));
    const y0 = max(0, floor(o.sy - ext)), y1 = min(H - 1, floor(o.sy + ext));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const dx = x + 0.5 - o.sx, dy = y + 0.5 - o.sy, r = sqrt(dx * dx + dy * dy);
      const p = y * W + x;
      if (r < 1e-6 || r <= o.rcut * shapeF(o, dx / r, dy / r)) { own[p] = i; dxA[p] = dx; dyA[p] = dy; }
    }
  }

  // shade
  const cb = cos(2 * S.psi), sb = sin(2 * S.psi);
  const t = T;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const p = y * W + x, q3 = p * 3, i = own[p];
    let r = 0, g = 0, b = 0;
    if (i < 0) {
      // ancient bone, wide wavy bands, only where nothing has been rebuilt yet
      const qq = (y * 0.5 + 3 * sin(x * 0.11 + y * 0.03)) / th, v = 0.24 + 0.14 * ((floor(qq) & 1) ? 1 : 0);
      ramp(COOL, v); r = _c[0] * 0.7; g = _c[1] * 0.7; b = _c[2] * 0.7;
    } else {
      const o = os[i], dx = dxA[p], dy = dyA[p], r0 = sqrt(dx * dx + dy * dy) + 1e-6;
      const tt = min(1, r0 / o.Rs), ex = dx - o.shx * z * (1 - tt), ey = dy - o.shy * z * (1 - tt);
      const rq = sqrt(ex * ex + ey * ey) + 1e-6;
      const eff = rq / shapeF(o, ex / rq, ey / rq);
      if (eff < o.rc) {
        // the canal
        const br = 0.78 + 0.22 * sin(0.7 * t + o.cx);
        r = 0.1 * br; g = 0.06 * br; b = 0.2 * br;
      } else if (eff < o.front) {
        // an open hole, with the ring of the cutting cone at its edge
        const sh = 0.85 + 0.3 * eff / o.Rs;
        r = 0.05 * sh; g = 0.075 * sh; b = 0.2 * sh;
        const hd = o.rcut - eff;
        if (o.head > 0.01 && hd < 2.4) { const w = o.head * 0.8 * (1 - hd / 2.4); r = mx(r, 0.5, w); g = mx(g, 0.9, w); b = mx(b, 1, w); }
      } else {
        // a lamella
        const u = max(0, (o.Rs - eff) / th), k = floor(u), fr = u - k, lo = fr * th, hi = (1 - fr) * th, kk = k & 15;
        const lc = o.lc;
        r = lc[kk * 3]; g = lc[kk * 3 + 1]; b = lc[kk * 3 + 2];
        if (lo < 0.5 && k > 0) { const w = 0.5 - lo, k2 = (k - 1) & 15; r = mx(r, lc[k2 * 3], w); g = mx(g, lc[k2 * 3 + 1], w); b = mx(b, lc[k2 * 3 + 2], w); }
        else if (hi < 0.5 && o.Rs - (k + 1) * th > o.rc) { const w = 0.5 - hi, k2 = (k + 1) & 15; r = mx(r, lc[k2 * 3], w); g = mx(g, lc[k2 * 3 + 1], w); b = mx(b, lc[k2 * 3 + 2], w); }
        const cosb = ((dx * dx - dy * dy) * cb + 2 * dx * dy * sb) / (r0 * r0);
        const f = 1 + o.kmul * (o.alt[kk] > 0 ? cosb : -cosb);
        r *= f; g *= f; b *= f;
        if (o.nb > 0.01) {
          const dd = eff - o.front;
          if (dd < 2.6) { const w = o.nb * 0.7 * exp(-dd / 1.0); r = mx(r, 1, w); g = mx(g, 0.93, w); b = mx(b, 0.75, w); }
        }
      }
    }
    buf[q3] = r * GAIN; buf[q3 + 1] = g * GAIN; buf[q3 + 2] = b * GAIN;
  }

  // the groove on every boundary between two owners, two LED wide
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const p = y * W + x, a = own[p];
    let hit = 0;
    if (x + 1 < W && own[p + 1] !== a) hit = 1;
    if (y + 1 < H && own[p + W] !== a) hit = 1;
    if (hit) {
      const q = x + 1 < W && own[p + 1] !== a ? p + 1 : p + W;
      for (const pp of [p, q]) {
        const o3 = pp * 3, w = 0.78;
        buf[o3] = mx(buf[o3], 0.025, w); buf[o3 + 1] = mx(buf[o3 + 1], 0.035, w); buf[o3 + 2] = mx(buf[o3 + 2], 0.1, w);
      }
    }
  }

  // hue about the grey axis, out
  const ang = S.hue * TAU, c = cos(ang), s = sin(ang), kk2 = (1 - c) / 3, hh = s / sqrt(3);
  const m00 = c + kk2, m01 = kk2 - hh, m02 = kk2 + hh, m10 = kk2 + hh, m12 = kk2 - hh, m20 = kk2 - hh, m21 = kk2 + hh;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const o = (y * W + x) * 3;
    const r = buf[o], g = buf[o + 1], b = buf[o + 2];
    let R2 = m00 * r + m01 * g + m02 * b, G2 = m10 * r + m00 * g + m12 * b, B2 = m20 * r + m21 * g + m00 * b;
    R2 = R2 < 0 ? 0 : R2 > 1 ? 1 : R2; G2 = G2 < 0 ? 0 : G2 > 1 ? 1 : G2; B2 = B2 < 0 ? 0 : B2 > 1 ? 1 : B2;
    display.setPixel(x, y, (R2 * 255) | 0, (G2 * 255) | 0, (B2 * 255) | 0);
  }
}
