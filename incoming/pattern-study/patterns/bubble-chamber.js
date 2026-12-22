// ===== Patternflow pattern =====
// Title:   Bubble Chamber
// Family:  bubblechamber
// Idea:    Event pictures from a bubble chamber in a magnetic field: a beam track runs in and breaks into a star, a neutral particle decays into a V and a photon into a pair of mirror curls, and the field bends every trail into an arc that winds into an inward spiral as the particle slows, each event drawing itself out and then clearing as the chamber expands.
// Author:  patternflow-lab
// Date:    2026-12-01
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 302; after the liquid-hydrogen bubble chamber (Donald Glaser, 1952) and its event photographs, with the V0 decays and conversion pairs found in them (George Rochester and Clifford Butler, 1947, in cloud chamber pictures)
// Round:   304
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Pace=0.5..4, Field=-1..1, Energy=-1..1
//
// Knob 1: Hue. Turns every colour round the wheel. At 0 a positive track is cyan with a warm white core, a negative one magenta with a rose core, a heavy slow proton pale yellow, and the fog a cold blue.
// Knob 2: Pace. 0.5 to 4, opening at 2. How fast events come and how fast a track draws itself out: at 4 a new event starts about every second and a trail is drawn in a second or two; at 0.5 one starts about every six seconds, each is drawn out slowly and stays on the panel for twenty seconds or so before it clears.
// Knob 3: Field. -1 to 1, opening at 0. The magnet: the curvature of every track is four times as great at 1 as at 0 and four times less at -1. At -1 the fast tracks run nearly straight and only the soft electrons curl; at 0 they bow into long arcs; at 1 every track winds into a spiral and a bunch of beam tracks thins to one. The vertices stay where they are and the arcs swing round them as you turn.
// Knob 4: Energy. -1 to 1, opening at 0. The beam's energy, which stiffens every track but the knock-on electrons. At -1 an interaction throws out two slow prongs at wide angles that curl tight; at 0 three; at 1 five fast ones crowd into a narrow forward jet of long arcs, and a V decay closes up. The prongs fade in and out as you turn.

const W = 64, H = 128, NPX = W * H;
const { floor, min, max, exp, sqrt, sin, cos, atan2, pow, log, PI } = Math;
const TAU = 2 * PI;
const rnd = () => Math.random();
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sstep = (a, b, x) => {
  const t = cl((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const lerp = (a, b, t) => a + (b - a) * t;
const f32 = (n) => new Float32Array(n);

const SUB = 1 / 30;      // one step of the clock
const PRE = 40;          // seconds run before the first frame
const RMIN = 4.6;        // a track stops when its radius of curl is down to this many LEDs
const RK = 2.15;         // reach of a track's soft edge: about 2.3 LEDs between its half-bright sides
const MAXN = 190;        // points kept each side of a track's anchor
const MAXEV = 7;         // events alive at once
const NL = 48, LU = 1.3; // colour tables: entries, and the level they run up to

// ---- colour ---------------------------------------------------------------
function hsv(h, s, v, out, o) {
  h = (h - floor(h)) * 6;
  const i = floor(h) % 6, f = h - floor(h), p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  out[o] = i === 0 || i === 5 ? v : i === 1 ? q : i === 4 ? t : p;
  out[o + 1] = i === 1 || i === 2 ? v : i === 0 ? t : i === 3 ? q : p;
  out[o + 2] = i === 3 || i === 4 ? v : i === 2 ? t : i === 5 ? q : p;
}
// A dim colour on the red-orange-yellow stretch of the wheel reads brown on the panel, so it is lifted and paled there.
function dim(h, s, v, out, o) {
  const c = h - floor(h), b = c > 0.9 ? sstep(0.9, 0.97, c) : 1 - sstep(0.16, 0.26, c);
  hsv(h, s * (1 - 0.45 * b * (1 - v)), min(1, v * (1 + 1.1 * b * (1 - v))), out, o);
}
// Keys of [level, hue, saturation, value] for the four kinds of light: a positive track, a negative one, a heavy proton, a flash.
const KEYS = [
  [[0, 0.56, 0.95, 0], [0.1, 0.55, 0.95, 0.24], [0.4, 0.52, 0.9, 0.64], [0.75, 0.5, 0.6, 0.97], [1.05, 0.12, 0.22, 1], [1.3, 0.1, 0.12, 1]],
  [[0, 0.86, 0.95, 0], [0.1, 0.88, 0.95, 0.24], [0.4, 0.9, 0.85, 0.64], [0.75, 0.93, 0.55, 0.97], [1.05, 0.03, 0.2, 1], [1.3, 0.05, 0.1, 1]],
  [[0, 0.13, 0.9, 0], [0.1, 0.13, 0.9, 0.26], [0.4, 0.13, 0.72, 0.72], [0.75, 0.14, 0.45, 0.97], [1.05, 0.15, 0.15, 1], [1.3, 0.15, 0.08, 1]],
  [[0, 0.58, 0.6, 0], [0.15, 0.56, 0.55, 0.3], [0.5, 0.55, 0.35, 0.75], [1, 0.12, 0.12, 1], [1.3, 0.1, 0.06, 1]],
];
const TMP = f32(6);
const SIN = f32(256).map((_, i) => sin((TAU * i) / 256));
function buildLuts(lut, hoff) {
  for (let k = 0; k < 4; k++) {
    const keys = KEYS[k], out = lut[k];
    for (let e = 0; e < NL; e++) {
      const u = (e * LU) / (NL - 1);
      let j = 0;
      while (j < keys.length - 2 && u > keys[j + 1][0]) j++;
      const a = keys[j], b = keys[j + 1], f = cl((u - a[0]) / (b[0] - a[0]), 0, 1);
      // between two keys the colours are mixed as light
      dim(a[1] + hoff, a[2], a[3], TMP, 0);
      dim(b[1] + hoff, b[2], b[3], TMP, 3);
      for (let q = 0; q < 3; q++) out[e * 3 + q] = TMP[q] + (TMP[q + 3] - TMP[q]) * f;
    }
  }
}

// ---- tracks ---------------------------------------------------------------
// A track is a charged particle in a uniform field. It is anchored at a point and a heading, and runs back from it (where it was
// faster) and forward (where it slows). Its radius of curl is p / (q B), and it loses momentum as it goes, so the radius shrinks by
// lam LEDs for each LED travelled: a stiff track bows, a soft one winds into an inward spiral and stops at RMIN. The shape is
// worked out again every frame from the field now on the knob, which is why a turn of Field swings every arc about its anchor.
// q charge, R1 radius at field 1, lam loss, rs smallest starting radius, Lb and Lf the lengths back and forward, kind colour
// (0 positive, 1 negative, 2 heavy), I brightness, w width, v drawing speed in LEDs a second, par and ps the track and arc length it
// branches from, idx the rank that Energy gates on, cone whether Energy narrows its angle from the others.
function mk(o) {
  return Object.assign({ q: 1, R1: 80, lam: 0.02, rs: 7.5, Lb: 0, Lf: 0, kind: 0, I: 1, w: 1, v: 80, par: -1, ps: 0, ax: 0, ay: 0, th0: 0, phi: 0,
    idx: -1, bi: -1, cone: 1, fixed: 0, t0: 0, dur: 1, vis: 1, ph1: rnd() * TAU, ph2: rnd() * TAU, t0e: 0 }, o);
}
const lamOf = (tr, ra) => max(tr.lam, 0.1 * sstep(34, 16, ra));
// How long the event takes to draw this track at field 1 and energy 1, which is all the clock needs.
function est(tr) {
  const ra = max(tr.rs, tr.R1), lam = lamOf(tr, ra);
  const L = min(tr.Lf, (ra - RMIN) / lam) + tr.Lb;
  return cl(L / tr.v, 0.45, 3.4);
}
function logu(a, b, u) {
  return exp(lerp(log(a), log(b), u));
}

// One trace per track, reused each frame. s is the arc length from the track's first end.
const TR = Array.from({ length: 64 }, () => ({ x: f32(2 * MAXN + 2), y: f32(2 * MAXN + 2), s: f32(2 * MAXN + 2), n: 0, ia: 0, len: 0, stop: false, ok: false }));
const FX = f32(MAXN), FY = f32(MAXN), BX = f32(MAXN), BY = f32(MAXN);
function trace(P, tr, ra, lam, ax, ay, th0) {
  const q = tr.q;
  let x = ax, y = ay, th = th0, s = 0, nf = 0, nb = 0, ang = 0;
  P.stop = false;
  while (s < tr.Lf && nf < MAXN) {
    const rm = ra - lam * s;
    if (rm < RMIN) {
      P.stop = true;
      break;
    }
    const ds = cl(0.3 * rm, 0.9, 2.4), dth = (q * ds) / (rm - 0.5 * lam * ds);
    // a track that has come full circle without the next turn clearing the last by a few LEDs ends there
    ang += ds / rm;
    if (ang > 6.6 && TAU * rm * lam < 4.6) break;
    th += 0.5 * dth;
    x += cos(th) * ds;
    y += sin(th) * ds;
    th += 0.5 * dth;
    s += ds;
    FX[nf] = x;
    FY[nf++] = y;
    if (x < -6 || x > 70 || y < -6 || y > 134) break;
  }
  x = ax; y = ay; th = th0; s = 0; ang = 0;
  while (s < tr.Lb && nb < MAXN) {
    const rm = ra + lam * s, ds = cl(0.3 * rm, 0.9, 2.4), dth = (q * ds) / (rm + 0.5 * lam * ds);
    ang += ds / rm;
    if (ang > 6.6 && TAU * rm * lam < 4.6) break;
    th -= 0.5 * dth;
    x -= cos(th) * ds;
    y -= sin(th) * ds;
    th -= 0.5 * dth;
    s += ds;
    BX[nb] = x;
    BY[nb++] = y;
    if (x < -6 || x > 70 || y < -6 || y > 134) break;
  }
  const { x: px, y: py, s: ps } = P;
  let n = 0;
  for (let i = nb - 1; i >= 0; i--, n++) {
    px[n] = BX[i];
    py[n] = BY[i];
  }
  P.ia = n;
  px[n] = ax;
  py[n++] = ay;
  for (let i = 0; i < nf; i++, n++) {
    px[n] = FX[i];
    py[n] = FY[i];
  }
  ps[0] = 0;
  for (let i = 1; i < n; i++) ps[i] = ps[i - 1] + sqrt((px[i] - px[i - 1]) ** 2 + (py[i] - py[i - 1]) ** 2);
  P.n = n;
  P.len = ps[n - 1];
  P.ok = n > 1;
}

// ---- events ---------------------------------------------------------------
// A place for the next event: the best of a handful of tries, far from where the last few were.
function spot(st, yLo, yHi) {
  let best = null, bs = -1;
  for (let k = 0; k < 10; k++) {
    const x = 11 + 42 * rnd(), y = yLo + (yHi - yLo) * rnd();
    let d = 99;
    for (const p of st.spots) d = min(d, (p[0] - x) ** 2 + ((p[1] - y) * 0.8) ** 2);
    if (d > bs) {
      bs = d;
      best = [x, y];
    }
  }
  st.spots.push(best);
  if (st.spots.length > 5) st.spots.shift();
  return best;
}
const sign = () => (rnd() < 0.5 ? -1 : 1);

// A knock-on electron: it leaves its parent at a slant and, being an electron, always curls the same way, away from the track.
function addDelta(ev, parent, lo, hi) {
  const tr = mk({
    q: -1, R1: 1.7 + 0.6 * rnd(), rs: 7.5, lam: 0.1, Lf: 40, kind: 1, I: 0.9, w: 0.95, v: 50, fixed: 1,
    par: parent, ps: lo + (hi - lo) * rnd(), phi: (rnd() < 0.85 ? -1 : 1) * (0.75 + 0.35 * rnd()), cone: 0,
  });
  tr.dur = est(tr);
  ev.tr.push(tr);
}

// A beam track runs in and an interaction at its end throws out prongs: fast ones in a forward jet, slow ones wide, a proton or two.
function mkStar(st, ev, p, th0) {
  const vx = p[0], vy = p[1], along = rnd() < 0.78;
  // the beam comes from the nearer end and runs towards the middle of the panel, so the jet has room
  const th = th0 ?? (along ? (vy < 64 ? PI / 2 : -PI / 2) + (rnd() - 0.5) * 0.9 : (vx < 32 ? 0 : PI) + (rnd() - 0.5) * 0.6);
  const qb = sign();
  const beam = mk({ q: qb, R1: 95 + 55 * rnd(), lam: 0.02, Lb: 40 + 40 * rnd(), ax: vx, ay: vy, th0: th, kind: qb > 0 ? 0 : 1, I: 0.74, w: 0.92, v: 95, cone: 0 });
  beam.dur = est(beam);
  ev.tr.push(beam);
  ev.tv = beam.dur;
  const t1 = beam.dur + 0.04, s0 = sign();
  for (let i = 0; i < 6; i++) {
    const rank = Math.ceil(i / 2), mag = 0.16 + 0.36 * rank + 0.2 * rnd(), s = i % 2 ? -s0 : s0;
    const soft = sstep(0.3, 1.9, mag), heavy = i > 1 && mag > 0.8 && rnd() < 0.3;
    let q = i < 2 ? (i ? -qb : qb) : sign(), R1 = logu(95, 4, soft * (0.75 + 0.5 * rnd())), kind = q > 0 ? 0 : 1, lam = 0.02 + 0.05 * soft;
    if (heavy) { q = 1; kind = 2; R1 = 7 + 8 * rnd(); lam = 0.1; }
    if (i === 2) R1 = 13 + 5 * rnd(); // one prong is always soft enough to wind in
    const tr = mk({ q, R1, lam, Lf: 70 + 110 * rnd(), ax: vx, ay: vy, th0: th, phi: s * mag, kind, I: 1, w: heavy ? 1.05 : 1, v: heavy ? 45 : 40 + 50 * (1 - soft), idx: i, t0: t1 + 0.05 * i });
    tr.dur = est(tr);
    ev.tr.push(tr);
  }
  if (rnd() < 0.6) addDelta(ev, 0, -0.6 * beam.Lb, -9);
  return beam.dur + 2.2;
}

// A neutral particle leaves no track and decays: two opposite tracks start from nothing, a V that the field opens into two curls.
function mkV0(st, ev, p, th0) {
  // each arm lies on the side it curls away to, so the field opens the V and the arms do not cross
  const th = th0 ?? rnd() * TAU, proton = rnd() < 0.6;
  const a = mk({
    q: 1, R1: logu(60, 130, rnd()), lam: 0.03, Lf: 120, ax: p[0], ay: p[1], th0: th, phi: 0.18 + 0.2 * rnd(), kind: proton ? 2 : 0,
    w: proton ? 1.05 : 1, v: 70,
  });
  const b = mk({ q: -1, R1: logu(30, 80, rnd()), lam: 0.05, Lf: 130, ax: p[0], ay: p[1], th0: th, phi: -(0.3 + 0.3 * rnd()), kind: 1, v: 48, t0: 0.02 });
  a.dur = est(a);
  b.dur = est(b);
  ev.tr.push(a, b);
  ev.tv = 0;
  if (rnd() < 0.4) addDelta(ev, 0, 14, 40);
  return max(a.dur, b.dur) + 0.3;
}

// A photon makes a pair from one point: an electron and a positron curl away opposite ways as mirror images.
function mkGamma(st, ev, p, th0) {
  const th = th0 ?? rnd() * TAU, R = 4.2 + 6 * rnd(), r2 = R * (0.75 + 0.5 * rnd());
  const a = mk({ q: 1, R1: R, lam: 0.1, rs: 8.5, Lf: 150, ax: p[0], ay: p[1], th0: th, phi: 0.06 + 0.08 * rnd(), kind: 0, I: 0.98, v: 44, cone: 0 });
  const b = mk({ q: -1, R1: r2, lam: 0.1, rs: 8.5, Lf: 150, ax: p[0], ay: p[1], th0: th, phi: -(0.06 + 0.08 * rnd()), kind: 1, I: 0.98, v: 44, cone: 0, t0: 0.03 });
  a.dur = est(a);
  b.dur = est(b);
  ev.tr.push(a, b);
  ev.tv = 0;
  return max(a.dur, b.dur) + 0.3;
}

// A few beam tracks cross the chamber side by side, bowed alike, and one of them throws off a knock-on electron.
function mkBunch(st, ev, p, th0) {
  const th = th0 ?? (rnd() < 0.8 ? PI / 2 + (rnd() - 0.5) * 0.9 : (rnd() < 0.5 ? 0 : PI) + (rnd() - 0.5) * 0.6);
  const n = 2 + (rnd() < 0.5 ? 1 : 0), q = sign(), R = 80 + 55 * rnd(), nx = -sin(th), ny = cos(th), gap = 9 + 5 * rnd();
  let end = 0;
  for (let i = 0; i < n; i++) {
    const o = (i - (n - 1) / 2) * gap + (rnd() - 0.5) * 3;
    const tr = mk({ q, R1: R * (0.92 + 0.16 * rnd()), lam: 0.015, Lb: 170, Lf: 170, ax: p[0] + nx * o, ay: p[1] + ny * o, th0: th + (rnd() - 0.5) * 0.04, kind: q > 0 ? 0 : 1, I: 0.8, w: 0.94, v: 125, cone: 0, bi: i, t0: 0.3 * i });
    tr.dur = 1.5 + 0.2 * rnd();
    end = max(end, tr.t0 + tr.dur);
    ev.tr.push(tr);
  }
  ev.tv = -1;
  const k = floor(rnd() * n);
  addDelta(ev, k, 12, 70);
  if (rnd() < 0.3) addDelta(ev, (k + 1) % n, -60, -12);
  return end + 0.4;
}

function spawn(st, type, yLo, yHi, a0, at, th) {
  const kinds = [mkStar, mkV0, mkGamma, mkBunch];
  if (type < 0) {
    const r = rnd();
    type = r < 0.36 ? 0 : r < 0.6 ? 1 : r < 0.78 ? 2 : 3;
    if (type === st.last && rnd() < 0.7) type = (type + 1 + floor(rnd() * 3)) % 4;
  }
  st.last = type;
  const p = at ? (st.spots.push(at), at) : spot(st, yLo ?? 14, yHi ?? 114), ev = { type, a: a0 || 0, tr: [], tv: -1, vx: p[0], vy: p[1], fs: 0, fd: 2.3 + 0.9 * rnd(), gain: 0.84 + 0.26 * rnd(), hj: 0.07 * (rnd() - 0.5), lut: [0, 1, 2, 3].map(() => f32(NL * 3)) };
  const td = kinds[type](st, ev, p, th);
  for (const tr of ev.tr) if (tr.idx >= 0) tr.vis = sstep(0.3, 0.8, st.nv - tr.idx);
  for (const tr of ev.tr) if (tr.bi >= 0) tr.vis = sstep(0.3, 0.8, st.nb - tr.bi);
  ev.fs = td + 0.8 + 1.0 * rnd();
  if (ev.tv >= 0) ev.vamp = type === 2 ? 0.7 : 1;
  st.ev.push(ev);
}

// ---- state ----------------------------------------------------------------
const OPEN = [0, 2, 0, 0.06];
function derive(st, k) {
  const u4 = (cl(k[3], -1, 1) + 1) / 2;
  st.kt = pow(cl(k[1], 0.5, 4) / 2, 0.85);
  st.Bt = pow(4, cl(k[2], -1, 1));
  st.ES = pow(2, (2 * u4 - 1) * 0.85);
  st.nv = 1.6 + 3.2 * u4;
  st.cone = 1.3 - 0.65 * u4;
  st.nb = 3.4 - 2.2 * sstep(1.5, 3.5, st.Bt);
}

export function setup(params) {
  const st = {
    t: 0, init: false, acc: 0, k: OPEN.slice(), ev: [], spots: [], last: -1, sp: 0, gap: 2, kt: 1, Bt: 1, B: 1, ES: 1, nv: 3.6, cone: 1,
    R: f32(NPX), G: f32(NPX), B_: f32(NPX), FOG: f32(NPX), TB: f32(NPX), TL: new Int32Array(NPX),
    fp: Array.from({ length: 3 }, () => [rnd() * TAU, rnd() * TAU]),
    hp: [rnd() * TAU, rnd() * TAU], FS: [f32(W), f32(W), f32(W)], FC: [f32(W), f32(W), f32(W)], GS: [f32(H), f32(H), f32(H)], GC: [f32(H), f32(H), f32(H)],
  };
  params.st = st;
}

function simStep(st, dt) {
  const kt = st.kt;
  st.t += dt;
  for (const ev of st.ev) {
    ev.a += dt * kt;
    for (const tr of ev.tr) {
      if (tr.idx < 0 && tr.bi < 0) continue;
      // Energy gates the prongs of a star; a strong field thins a bunch of beam tracks to one, since side-by-side spirals only clutter
      const target = tr.idx >= 0 ? sstep(0.3, 0.8, st.nv - tr.idx) : sstep(0.3, 0.8, st.nb - tr.bi);
      tr.vis += (target - tr.vis) * (1 - exp(-dt / 0.3));
    }
  }
  st.ev = st.ev.filter((ev) => ev.a < ev.fs + ev.fd);
  st.sp += dt * kt;
  let live = 0;
  for (const ev of st.ev) if (ev.a < ev.fs) live++;
  if ((st.sp >= st.gap || live < 2 || st.ev.length < 3) && st.ev.length < MAXEV && st.sp > 0.7) {
    spawn(st, -1);
    st.sp = 0;
    st.gap = (1.7 + 2.3 * rnd()) / pow(kt, 0.2);
  }
}

export function update(dt, input, params) {
  if (!params.st) setup(params);
  const st = params.st, kv = (input && input.knobValues) || OPEN, d = cl(dt || 0, 0, 0.1);
  st.k = [cl(kv[0], 0, 1), cl(kv[1], 0.5, 4), cl(kv[2], -1, 1), cl(kv[3], -1, 1)];
  derive(st, st.k);
  if (!st.init) {
    st.init = true;
    st.B = st.Bt;
    // Run the first seconds before the first frame, then lay out three events at different stages: a star with its beam
    // track, a V decay and a pair, so the panel opens on long arcs, a spiral and a vertex.
    for (let t = 0; t < PRE; t += SUB) simStep(st, SUB);
    st.ev = [];
    st.spots = [];
    spawn(st, 0, 0, 0, 2.3, [14, 66], 0.1);
    spawn(st, 1, 0, 0, 1.5, [46, 22], 1.9);
    spawn(st, 2, 0, 0, 0.9, [50, 112], -1.9);
    st.sp = 0;
    st.gap = 3.2;
  }
  const a = 1 - exp(-d / 0.12);
  st.B += (st.Bt - st.B) * a;
  st.acc += d;
  while (st.acc >= SUB) {
    simStep(st, SUB);
    st.acc -= SUB;
  }
}

// ---- drawing --------------------------------------------------------------
// One track as a chain of soft segments; the brightest of the overlapping segments wins at each LED, so the track keeps one brightness.
function drawTrack(st, P, tr, sh, ib, wf, lut) {
  const { x, y, s, n } = P, TB = st.TB, TL = st.TL, R = RK * wf * tr.w, R2 = R * R, iR2 = 1 / R2, len = P.len;
  const tail = P.stop ? 1 : 0, p1 = tr.ph1, p2 = tr.ph2, full = sh >= len - 0.01, bph = p1 * 40.7;
  let nt = 0;
  const lev = (u) => {
    let v = ib * (1 + 0.2 * sin(u * 0.55 + p1) + 0.12 * sin(u * 0.93 + p2));
    if (tail) v *= 1 + 0.4 * sstep(0.6 * len, len, u);
    if (!full) v *= 1 + 0.35 * exp((u - sh) / 4);
    return v * (0.55 + 0.45 * sstep(0, 5, u));
  };
  for (let i = 0; i < n - 1; i++) {
    const s0 = s[i];
    if (s0 >= sh) break;
    let s1 = s[i + 1], ax = x[i], ay = y[i], bx = x[i + 1], by = y[i + 1];
    if (s1 > sh) {
      const f = (sh - s0) / (s1 - s0);
      bx = ax + (bx - ax) * f;
      by = ay + (by - ay) * f;
      s1 = sh;
    }
    const x0 = max(0, floor(min(ax, bx) - R)), x1 = min(W - 1, floor(max(ax, bx) + R)), y0 = max(0, floor(min(ay, by) - R)), y1 = min(H - 1, floor(max(ay, by) + R));
    if (x0 > x1 || y0 > y1) continue;
    const ex = bx - ax, ey = by - ay, l2 = ex * ex + ey * ey, il2 = l2 > 1e-6 ? 1 / l2 : 0, v0 = lev(s0), v1 = lev(s1);
    for (let py = y0; py <= y1; py++)
      for (let px = x0; px <= x1; px++) {
        const cx = px + 0.5 - ax, cy = py + 0.5 - ay, u = cl((cx * ex + cy * ey) * il2, 0, 1), dx = cx - u * ex, dy = cy - u * ey, d2 = dx * dx + dy * dy;
        if (d2 >= R2) continue;
        const w = 1 - d2 * iR2, bd = 1 + 0.2 * SIN[(((s0 + u * (s1 - s0)) * 75.4 + bph) | 0) & 255], v = w * w * bd * (v0 + (v1 - v0) * u), o = py * W + px;
        if (v > TB[o]) {
          if (TB[o] === 0) TL[nt++] = o;
          TB[o] = v;
        }
      }
  }
  const FOG = st.FOG, Rr = st.R, Gg = st.G, Bb = st.B_;
  for (let i = 0; i < nt; i++) {
    const o = TL[i], v = cl(TB[o] * (0.78 + 0.6 * FOG[o]), 0, LU - 0.001), f = (v * (NL - 1)) / LU, e = floor(f), fr = f - e, j = e * 3;
    TB[o] = 0;
    // overlapping tracks add only into the headroom, so a crossing stays two colours and a vertex does not blow out
    const k = 1 - 0.65 * min(1, max(Rr[o], Gg[o], Bb[o]));
    Rr[o] += (lut[j] + (lut[j + 3] - lut[j]) * fr) * k;
    Gg[o] += (lut[j + 1] + (lut[j + 4] - lut[j + 1]) * fr) * k;
    Bb[o] += (lut[j + 2] + (lut[j + 5] - lut[j + 2]) * fr) * k;
  }
}

function blob(st, cx, cy, rr, amp, lut) {
  const x0 = max(0, floor(cx - rr)), x1 = min(W - 1, floor(cx + rr)), y0 = max(0, floor(cy - rr)), y1 = min(H - 1, floor(cy + rr)), r2 = rr * rr;
  for (let y = y0; y <= y1; y++)
    for (let x = x0; x <= x1; x++) {
      const dx = x + 0.5 - cx, dy = y + 0.5 - cy, d2 = dx * dx + dy * dy;
      if (d2 >= r2) continue;
      const w = 1 - d2 / r2, v = cl(w * w * amp, 0, LU - 0.001), f = (v * (NL - 1)) / LU, e = floor(f), fr = f - e, j = e * 3, o = y * W + x;
      st.R[o] += lut[j] + (lut[j + 3] - lut[j]) * fr;
      st.G[o] += lut[j + 1] + (lut[j + 4] - lut[j + 1]) * fr;
      st.B_[o] += lut[j + 2] + (lut[j + 5] - lut[j + 2]) * fr;
    }
}

// Where the arc length s along a trace lies, and which way it heads there.
function at(P, s, out) {
  const { x, y, s: ps, n } = P;
  let j = 1;
  while (j < n - 1 && ps[j] < s) j++;
  const f = cl((s - ps[j - 1]) / max(1e-6, ps[j] - ps[j - 1]), 0, 1);
  out[0] = x[j - 1] + (x[j] - x[j - 1]) * f;
  out[1] = y[j - 1] + (y[j] - y[j - 1]) * f;
  out[2] = atan2(y[j] - y[j - 1], x[j] - x[j - 1]);
}
const AT = f32(3);

// The ground: a cold fog that drifts on three slow waves that share no ratio.
const FW = [[0.083, 0.047, 0.171], [-0.052, 0.069, 0.131], [0.031, -0.091, 0.213]];
function fog(st) {
  const t = st.t, fs = st.FS, fc = st.FC, gs = st.GS, gc = st.GC;
  for (let k = 0; k < 3; k++) {
    const w = FW[k], p = st.fp[k];
    for (let x = 0; x < W; x++) {
      fs[k][x] = sin(w[0] * x + w[2] * t + p[0]);
      fc[k][x] = cos(w[0] * x + w[2] * t + p[0]);
    }
    for (let y = 0; y < H; y++) {
      gs[k][y] = sin(w[1] * y + p[1]);
      gc[k][y] = cos(w[1] * y + p[1]);
    }
  }
  // the fog stays cold whatever the hue knob says: it swings between green-teal, blue and violet, never through the browns
  const col = f32(3);
  hsv(0.58 + 0.3 * sin(TAU * st.hoff), 0.8, 1, col, 0);
  const FOG = st.FOG, R = st.R, G = st.G, B = st.B_;
  for (let y = 0, o = 0; y < H; y++)
    for (let x = 0; x < W; x++, o++) {
      const f = cl(0.5 + 0.17 * (fs[0][x] * gc[0][y] + fc[0][x] * gs[0][y] + fs[1][x] * gc[1][y] + fc[1][x] * gs[1][y] + fs[2][x] * gc[2][y] + fc[2][x] * gs[2][y]), 0, 1);
      FOG[o] = f;
      const v = 0.04 + 0.11 * f;
      R[o] = col[0] * v;
      G[o] = col[1] * v;
      B[o] = col[2] * v;
    }
}

export function draw(display, params) {
  const st = params.st;
  if (!st) return;
  if (!st.init) update(0, { knobValues: st.k }, params);
  const t = st.t;
  st.hoff = st.k[0] + 0.018 * sin(TAU * 0.0123 * t + st.hp[0]) + 0.012 * sin(TAU * 0.0217 * t + st.hp[1]);
  fog(st);
  const B = st.B, ES = st.ES, cone = st.cone;
  let np = 0;
  for (const ev of st.ev) {
    const ss = sstep(0, ev.fd, ev.a - ev.fs), fade = pow(1 - ss, 1.35) * ev.gain, wf = 1 + 0.35 * ss, built = [];
    buildLuts(ev.lut, st.hoff + ev.hj);
    for (let i = 0; i < ev.tr.length; i++) {
      const tr = ev.tr[i];
      built.push(null);
      if (tr.vis < 0.1 || np >= TR.length) continue;
      let ax = tr.ax, ay = tr.ay, th = tr.th0 + tr.phi * (tr.cone ? cone : 1), t0 = tr.t0;
      if (tr.par >= 0) {
        const P = built[tr.par], pt = ev.tr[tr.par];
        if (!P || !P.ok) continue;
        const sa = P.s[P.ia] + tr.ps;
        if (sa < 4 || sa > P.len - 6) continue;
        at(P, sa, AT);
        ax = AT[0];
        ay = AT[1];
        th = AT[2] + tr.phi;
        t0 = pt.t0e + (pt.dur * sa) / P.len + 0.03;
      }
      tr.t0e = t0;
      const ra = max(tr.rs, (tr.R1 * (tr.fixed ? 1 : ES)) / B), lam = lamOf(tr, ra), P = TR[np++];
      trace(P, tr, ra, lam, ax, ay, th);
      built[i] = P;
      if (!P.ok) continue;
      const sh = P.len * cl((ev.a - t0) / tr.dur, 0, 1);
      if (sh < (tr.par >= 0 ? 6 : 3)) continue;
      drawTrack(st, P, tr, sh, tr.I * tr.vis * fade * 0.88, wf, ev.lut[tr.kind]);
    }
    if (ev.tv >= 0) {
      const age = ev.a - ev.tv;
      if (age > 0) {
        const amp = (0.95 * exp(-age / 0.4) + 0.2 * exp(-age / 2.2)) * ev.vamp * fade;
        if (amp > 0.03) blob(st, ev.vx, ev.vy, 3.9 * wf, amp, ev.lut[3]);
      }
    }
  }
  // soft knee so a bright core keeps its colour instead of clipping to white
  const knee = (v) => (v < 190 ? v : 190 + 65 * (1 - exp(-(v - 190) / 65)));
  const R = st.R, G = st.G, Bl = st.B_;
  for (let o = 0, y = 0; y < H; y++)
    for (let x = 0; x < W; x++, o++) display.setPixel(x, y, floor(knee(R[o] * 255)), floor(knee(G[o] * 255)), floor(knee(Bl[o] * 255)));
}
