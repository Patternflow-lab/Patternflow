// ===== Patternflow pattern =====
// Title:   Rack Generation
// Family:  gearcutting
// Idea:    A straight-sided rack with trapezoid teeth rolls along the edge of a round steel blank without slipping while the blank turns, and every bit of steel a rack tooth passes through is cut away, so the flanks it leaves are the envelope of the rack's straight sides, an involute, until the finished gear dissolves into a new blank with its own tooth count and its own rack setting, while the whole set-up drifts and rolls slowly about the blank under soft lights that wander.
// Author:  patternflow-lab
// Date:    2026-12-02
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the involute tooth form (Leonhard Euler, 1760s) cut by a rolling straight-sided rack cutter (Robert Willis, 1841), from memory
// Round:   312
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Roll=0.5..4, Shift=-1..1, Teeth=12..32
//
// Knob 1: Hue. Turns the whole palette round the wheel together: a steel blue blank and a copper rack at 0.
// Knob 2: Roll. 0.5 to 4, opening at 2. How fast the rack rolls: at 2 a blank takes about 17 seconds to cut, at 4 about 8, at 0.5 over a minute. A fresh cut glows warm along the flank for about a second, so the faster it rolls the longer the glowing stretch.
// Knob 3: Shift. -1 to 1, opening at 0. The profile shift, how far the rack stands out from the blank. Negative, the teeth come out thin and undercut; positive, thick and pointed. A blank less than a quarter cut changes at once, any other at the next blank.
// Knob 4: Teeth. 12 to 32, opening at 12. How many teeth the next blank gets. At 12 the rack digs under each flank at the root (undercut); at 32 the teeth are fine and regular. A blank less than a quarter cut changes at once, any other at the next blank.

const W = 64, H = 128;
const { floor, min, max, abs, exp, sqrt, sin, cos, tan, PI, round, ceil } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sstep = (a, b, x) => {
  const t = cl((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

// ---- the cut mask: the blank in its own frame, two cells to the LED -----------
const MS = 31, MC = 2, MN = 2 * MS * MC;          // half width in LEDs, cells per LED, cells a side
const AX = new Float32Array(MN);
const R2 = new Float32Array(MN * MN);
for (let i = 0; i < MN; i++) AX[i] = (i + 0.5) / MC - MS;
for (let j = 0; j < MN; j++) for (let i = 0; i < MN; i++) R2[j * MN + i] = AX[i] * AX[i] + AX[j] * AX[j];
const ZERO = new Uint8Array(MN * MN);

const WIN = 72, HWIN = WIN / 2;                   // the square patch of the panel the blank is drawn in
const COV = new Float32Array(WIN * WIN), TMP = new Float32Array(WIN * WIN), BLR = new Float32Array(WIN * WIN);
const FRS = new Float32Array(WIN * WIN), FRB = new Float32Array(WIN * WIN);
const FB = new Float32Array(W * H * 3);

// faint soft bands of light behind the work: a coarse grid, two points wide and sixteen tall, each point swelling and
// fading on a period of its own, smoothed between the points
const HX = 2, HY = 16, HAZE = 0.25;
const HPER = [], HPHI = [];
for (let k = 0; k < HX * HY; k++) {
  HPER.push(23 + ((k * 37) % 53) + 0.31 * k);
  HPHI.push((k * 2.399963) % TAU);
}

// ---- the cutting job --------------------------------------------------------
const PL = 0.55;                                   // radians of blank turn the rack takes to plunge to full depth
const TOT = PL + TAU + 0.9;                        // then a turn more, and the length of the mesh zone, to finish every tooth
const GLOW = 1.1;                                  // seconds a fresh cut keeps glowing

// ---- colour -----------------------------------------------------------------
let cr = 0, cg = 0, cb = 0;
function hsv(h, s, v) {
  h = (h - floor(h)) * 6;
  const i = floor(h) % 6, f = h - floor(h), p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  cr = i === 0 || i === 5 ? v : i === 1 ? q : i === 4 ? t : p;
  cg = i === 1 || i === 2 ? v : i === 0 ? t : i === 3 ? q : p;
  cb = i === 3 || i === 4 ? v : i === 2 ? t : i === 5 ? q : p;
}

export function setup(params) {
  params.st = null;
}

function clampKnobs(kv) {
  return [cl(kv[0], 0, 1), cl(kv[1], 0.5, 4), cl(kv[2], -1, 1), cl(kv[3], 12, 32)];
}

// a new blank: its tooth count from K4, its shift from K3, and the rest wandering on its own
function makeBlank(st, kn) {
  const t = st.t;
  st.aj = st.aj * 0.8 + (Math.random() - 0.5) * 1.6;
  const alpha = cl(21 + 2.8 * sin(TAU * t / 173 + 0.4) + 1.5 * sin(TAU * t / 97 + 2.1) + st.aj, 17, 25);
  const R = 21.6 + 0.9 * sin(TAU * t / 131 + 1.0) + (Math.random() - 0.5) * 3;
  const N = round(cl(kn[3], 12, 32));
  const x = cl(kn[2], -1, 1);
  const m = 2 * R / N;
  const Ro = R + m * (1 + x);                      // the blank is turned to the pitch circle plus one module plus the shift
  const ar = alpha * PI / 180;
  return {
    N, x, alpha, Ro, R, m, p: PI * m, tanA: tan(ar), cosA: cos(ar),
    hold: 1.6 + 0.9 * Math.random(), omJ: 0.92 + 0.16 * Math.random(), phi0: Math.random() * TAU,
  };
}

function freshMask(mask, Ro) {
  for (let k = 0; k < MN * MN; k++) mask[k] = round(255 * cl((Ro - sqrt(R2[k])) * MC + 0.5, 0, 1));
}

function mixGeom(g, a, b, u) {
  for (const k of ["R", "m", "p", "x", "tanA", "cosA"]) g[k] = a[k] + (b[k] - a[k]) * u;
}

// The set-up of the picture: where the work stands, how big, which way the rack lies, and the colours. Every value
// wanders on two sine waves whose periods are all different, so a long watch never meets the same set-up twice.
const SET = [                                     // centre, spread, long period and short period in seconds
  [0, 1.2, 211, 37],      // 0 roll of the whole set-up about the blank, in radians: the rack lies below it or beside it
  [1, 0.1, 97, 23],       // 1 size
  [32, 7, 163, 41],       // 2 centre x
  [62, 12, 103, 43],      // 3 centre y
  [0, 0.09, 137, 47],     // 4 steel hue
  [0, 0.04, 241, 29],     // 5 copper hue
  [1, 0.22, 83, 53],      // 6 steel brightness
  [1, 0.24, 181, 43],     // 7 copper brightness
  [0.45, 0.18, 113, 61],  // 8 steel saturation
  [0.66, 0.14, 271, 19],  // 9 copper saturation
  [0.36, 0.14, 71, 67],    // 10 glow level
  [32, 12, 149, 33],      // 11 glow reach
  [0, 0.07, 223, 59],     // 12 glow hue
  [0, 9, 107, 27],        // 13 glow offset x
  [0, 9, 197, 71],        // 14 glow offset y
  [0.22, 0.11, 127, 39],  // 15 second glow level
  [26, 10, 233, 49],      // 16 second glow reach
  [0.1, 0.1, 173, 25],    // 17 second glow hue
  [0, 15, 89, 57],        // 18 second glow offset x
  [0, 17, 251, 21],       // 19 second glow offset y
  [1, 0.3, 179, 53],      // 20 overall brightness
  [0, 0.5, 151, 37],      // 21 light falling off to the left or the right
  [0, 0.5, 193, 47],      // 22 light falling off to the top or the bottom
  [32, 26, 109, 43],      // 23 a spot of light, where it stands across
  [64, 50, 167, 59],      // 24 and down
  [30, 12, 211, 31],      // 25 how wide it is
  [0.25, 0.25, 137, 53],  // 26 how strong
];
const PHASE = [0.9, 1.4, 0.3, 2.2, 0.5, 2.1, 1.0, 0.2, 1.5, 0.4, 2.8, 2.4, 0.3, 1.1, 0.7, 1.9, 0.6, 2.6, 1.3, 0.8, 0.4, 1.2, 2.0, 0.3, 1.1, 2.0, 0.5];
const PH2 = PHASE.map((p) => 1.7 * p + 0.6);
// The colours of the steel and the copper and the place and colour of the glow start at their centres, so the first
// picture, which is on at about seven seconds, is steel blue and copper with a glow behind it; every other value starts
// anywhere on its waves.
for (const i of [4, 5, 6, 7, 8, 12, 13, 14, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26]) {
  PHASE[i] = -TAU * 7.3 / SET[i][2];
  PH2[i] = -TAU * 7.3 / SET[i][3];
}

function setUp(st) {
  const t = st.t;
  for (let i = 0; i < SET.length; i++) {
    const v = SET[i];
    st.sv[i] = v[0] + v[1] * (0.75 * sin(TAU * t / v[2] + PHASE[i]) + 0.25 * sin(TAU * t / v[3] + PH2[i]));
  }
}

function camera(st) {
  const g = st.g, v = st.sv;
  const th = v[0];
  const D1 = g.R + 1.25 * g.m + barOf(g.m) + 1;            // how far the back of the rack stands from the blank's centre
  const z = min(v[1], 31.2 / max(st.cur.Ro, D1));
  const Dr = D1 * z;
  const sn = Dr * sin(th), cs = Dr * cos(th), Ro = st.cur.Ro * z;
  const rx = max(Ro, sn) + 0.5, lx = max(Ro, -sn) + 0.5, by = max(Ro, cs) + 0.5, ty = max(Ro, -cs) + 0.5;
  g.th = th;
  g.z = z;
  g.cx = cl(v[2], lx, W - rx);
  g.cy = cl(v[3], ty, H - by);
}

function initState(params, kv) {
  const st = {
    t: 0, kn: clampKnobs(kv), roll: 0, aj: 0,
    mask: new Uint8Array(MN * MN), maskN: new Uint8Array(MN * MN), age: new Uint8Array(MN * MN), ageN: new Uint8Array(MN * MN),
    cur: null, A: null, B: null, g: {},
    phase: 0, pt: 0, d2: 0.8, tr: 0, f: 1, f0: 1, thf: 0, thf0: 0, pw: null,
    phi: 0, phiN: 0, ph: 0, dpl: 0, dh: [0, 0], dv: [1, 1], gain: 1, slope: [0, 0], spot: [32, 64, 30, 0.25], hz: new Float32Array(HX * HY), ds: [0.5, 0.66], gl: [0.25, 30, 0, 0, 0], g2: [0.17, 26, 0.1, 0, 0],
    sv: new Array(SET.length).fill(0),
  };
  st.roll = st.kn[1];
  st.cur = makeBlank(st, st.kn);
  st.A = st.cur;
  st.phi = st.cur.phi0;
  st.ph = Math.random() * 7;
  mixGeom(st.g, st.A, st.A, 0);
  setUp(st);
  camera(st);
  freshMask(st.mask, st.cur.Ro);
  params.st = st;
  // the first blank is already a third cut
  let guard = 0;
  while (st.thf < 0.33 * TOT && guard++ < 4000) advance(st, 1 / 30);
  return st;
}

// the thickness of the rack's back, in step with its teeth
const barOf = (m) => 1.8 * m + 2.5;

// how far out the rack stands when it is clear of the blank
const dplMax = (m) => 2.25 * m + 0.9;

// cut the rack's teeth out of a mask with the blank turned to phi, the rack's teeth at phase ph and the rack dpl clear of it
function cutOn(mask, age, b, phi, ph, dpl) {
  const m = b.m, p = b.p, tanA = b.tanA, cosA = b.cosA;
  const c = cos(phi), s = sin(phi);
  const yl = b.R + dpl + b.x * m;                        // the rack's datum line, below the blank's centre
  const yTip = yl - 1.25 * m;
  if (yTip - 0.7 > b.Ro) return;
  const rr = max(0, yTip - 0.7), thr2 = rr * rr;
  const q4 = PI * m / 4;
  const rootV = 1.25 * m;
  for (let j = 0; j < MN; j++) {
    const bj = AX[j];
    const row = j * MN;
    for (let i = 0; i < MN; i++) {
      const k = row + i;
      if (mask[k] === 0 || R2[k] < thr2) continue;
      const a = AX[i];
      const wy = a * s + bj * c;
      if (wy < yTip - 0.5) continue;
      const wx = a * c - bj * s;
      const u = wx / p + ph;
      const fu = (u - round(u)) * p;
      const vd = wy - yl;
      let d;
      if (vd > rootV) d = 1;
      else {
        const hw = q4 + vd * tanA;
        const d1 = (hw - (fu < 0 ? -fu : fu)) * cosA, d2 = vd + rootV;
        d = d1 < d2 ? d1 : d2;
      }
      if (d > -0.3) {
        const v = round(255 * (1 - cl(0.5 + d * MC, 0, 1)));
        if (v < mask[k]) {
          mask[k] = v;
          age[k] = 255;
        }
      }
    }
  }
}

function cutStep(st) {
  cutOn(st.mask, st.age, st.cur, st.phi, st.ph, st.dpl);
}

// The next blank is part cut before it shows, by a rack of its own that rolls round it a few steps a frame while the
// finished gear spins free, so a blank never starts as a plain disc.
function pwBegin(st) {
  const b = makeBlank(st, st.kn);
  st.B = b;
  freshMask(st.maskN, b.Ro);
  st.pw = { phi: b.phi0, ph: 0, thf: 0, tgt: (0.2 + 0.4 * Math.random()) * TOT, done: false };
}

function pwRun(st, steps) {
  const w = st.pw, b = st.B, dphi = 0.2 / b.R, dm = dplMax(b.m);
  for (let i = 0; i < steps && !w.done; i++) {
    w.phi += dphi;
    w.ph += dphi * b.N / TAU;
    w.thf += dphi;
    const f = 1 - sstep(0, PL, w.thf);
    if (f < 0.995) cutOn(st.maskN, st.ageN, b, w.phi, w.ph, f * dm);
    if (w.thf >= w.tgt) w.done = true;
  }
}

function beginOut(st, quick) {
  st.phase = 2;
  st.pt = 0;
  st.d2 = quick ? 0.45 : 0.8;
  st.f0 = st.f;
  if (quick) {
    st.pw = null;
    st.B = makeBlank(st, st.kn);
    freshMask(st.maskN, st.B.Ro);
    st.phiN = st.B.phi0;
  } else {
    while (!st.pw.done) pwRun(st, 40);
    st.phiN = st.pw.phi - 0.4;
  }
}

function substep(st, ds, om) {
  const g = st.g;
  st.phi += om * ds;
  st.ph += om * ds * g.R / g.p;
  if (st.phase === 0) {
    st.thf += om * ds;
    st.f = 1 - sstep(0, PL, st.thf);
    st.dpl = st.f * dplMax(st.cur.m);
    if (st.f < 0.995) cutStep(st);
    if (st.thf >= TOT) {
      st.phase = 1;
      st.pt = 0;
      pwBegin(st);
    }
  } else if (st.phase === 1) {
    st.pt += ds;
    st.f = sstep(0, 0.8, st.pt);
    st.dpl = st.f * dplMax(st.cur.m);
    if (st.pt >= st.cur.hold) beginOut(st, false);
  } else {
    // the finished gear dissolves into the next blank while the rack stands clear and changes its teeth to match
    st.pt += ds;
    const w = st.pw, u = cl(st.pt / st.d2, 0, 1), rem = max(st.d2 - st.pt, ds);
    st.tr = sstep(0, 1, u);
    mixGeom(g, st.A, st.B, st.tr);
    if (w) {
      // the new blank turns so that it arrives where its own rack left it, and the rack's teeth slip into step with its gaps
      st.phiN = w.phi - om * rem;
      const e = w.ph - st.ph - st.B.N / TAU * om * rem;
      st.ph += (e - round(e)) * min(1, ds / rem);
      st.f = 1 - sstep(0.4, 1, u);
    } else {
      st.phiN += om * ds;
      st.f = st.f0 + (1 - st.f0) * sstep(0, 1, min(1, u * 1.6));
    }
    st.dpl = st.f * dplMax(g.m);
    if (st.pt >= st.d2) {
      const old = st.mask;
      st.mask = st.maskN;
      st.maskN = old;
      st.age.fill(0);
      st.cur = st.B;
      st.A = st.B;
      mixGeom(g, st.A, st.A, 0);
      if (w) {
        st.phi = w.phi;
        st.ph = w.ph + round(st.ph - w.ph);
        st.thf = w.thf;
        st.thf0 = w.thf;
        st.f = 0;
      } else {
        st.phi = st.phiN;
        st.thf = 0;
        st.thf0 = 0;
        st.f = 1;
      }
      st.pw = null;
      st.phase = 0; st.tr = 0;
      st.dpl = st.f * dplMax(st.cur.m);
    }
  }
}

function advance(st, d) {
  st.t += d;
  const kn = st.kn;
  st.roll += (kn[1] - st.roll) * (1 - exp(-d / 0.3));
  const om = 0.23 * st.roll * st.cur.omJ * (1 + 0.08 * sin(TAU * st.t / 41 + 0.5) + 0.05 * sin(TAU * st.t / 23 + 2));
  // a change of tooth count or shift is taken at once by a blank that is less than a quarter cut
  if (st.phase === 0 && st.thf - st.thf0 < 0.25 * TOT && (round(kn[3]) !== st.cur.N || abs(kn[2] - st.cur.x) > 0.06)) beginOut(st, true);
  const n = cl(ceil(om * st.g.R * d / 0.2), 1, 12);
  const ds = d / n;
  if (st.pw && !st.pw.done) pwRun(st, 14);
  for (let i = 0; i < n; i++) substep(st, ds, om);
  setUp(st);
  camera(st);
  const age = st.age, dec = 255 * d / GLOW;
  for (let k = 0; k < MN * MN; k++) if (age[k]) age[k] = age[k] > dec ? age[k] - dec : 0;
}

export function update(dt, input, params) {
  const kv = (input && input.knobValues) || [0, 2, 0, 12];
  const st = params.st || initState(params, kv);
  st.kn = clampKnobs(kv);
  advance(st, cl(dt || 0, 0, 0.1));
}

// ---- draw -------------------------------------------------------------------
export function draw(display, params) {
  if (!params.st) update(0, { knobValues: [0, 2, 0, 12] }, params);
  const st = params.st, g = st.g, t = st.t;
  const hue = st.kn[0];
  const v = st.sv;
  st.dh[0] = v[4];
  st.dh[1] = v[5];
  st.dv[0] = v[6];
  st.dv[1] = v[7];
  st.ds[0] = v[8];
  st.ds[1] = v[9];
  st.gl[0] = v[10];
  st.gl[1] = v[11];
  st.gl[2] = v[12];
  st.gl[3] = v[13];
  st.gl[4] = v[14];
  st.g2[0] = v[15];
  st.g2[1] = v[16];
  st.g2[2] = v[17];
  st.g2[3] = v[18];
  st.g2[4] = v[19];
  st.gain = v[20];
  st.slope[0] = v[21];
  st.slope[1] = v[22];
  st.spot = [v[23], v[24], max(v[25], 8), cl(v[26], 0, 0.7)];
  FB.fill(0);
  drawHalo(st, g, hue);
  if (st.phase === 2) {
    const u = st.tr;
    drawBlank(st, g, hue, st.mask, st.age, st.phi, st.cur.Ro, 1 - 0.1 * u, 1 - sstep(0.4, 1, u));
    drawBlank(st, g, hue, st.maskN, ZERO, st.phiN, st.B.Ro, 0.9 + 0.1 * u, sstep(0, 0.6, u));
  } else drawBlank(st, g, hue, st.mask, st.age, st.phi, st.cur.Ro, 1, 1);
  drawRack(st, g, hue);
  const sp = st.spot, k2 = 2 * sp[2] * sp[2];
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const o = (y * W + x) * 3;
      const sx = x + 0.5 - sp[0], sy = y + 0.5 - sp[1];
      // the light on the work: an overall level, a slope across the panel and a spot, kept from burning the colours out
      const P = st.gain * (1 + st.slope[0] * (x - 31.5) / 32 + st.slope[1] * (y - 63.5) / 64) * (1 - sp[3] + sp[3] * 2 * exp(-(sx * sx + sy * sy) / k2));
      const lt = 1.2 * (P < 1 ? max(P, 0.45) : 1 + 0.3 * (1 - exp(-(P - 1) / 0.5)));
      const r = FB[o] * lt, gg = FB[o + 1] * lt, b = FB[o + 2] * lt, top = max(r, gg, b), k = top > 200 ? 200 / top : 1;
      display.setPixel(x, y, round(r * k), round(gg * k), round(b * k));
    }
}

// the bands, in the colour of the glow
function bands(st, hue) {
  const t = st.t;
  hsv(0.58 + hue + 0.5 * st.gl[2] + 0.5 * st.g2[2], 0.5, HAZE);
  const k0 = cr * 255, k1 = cg * 255, k2 = cb * 255;
  const a = st.hz;
  for (let k = 0; k < HX * HY; k++) {
    const q = 0.5 + 0.5 * sin(TAU * t / HPER[k] + HPHI[k]);
    a[k] = q * q;
  }
  for (let y = 0; y < H; y++) {
    const fy = y * (HY - 1) / (H - 1), j = min(HY - 2, floor(fy)), vy = sstep(0, 1, fy - j);
    for (let x = 0; x < W; x++) {
      const fx = x * (HX - 1) / (W - 1), i = min(HX - 2, floor(fx)), vx = fx - i;
      const b = j * HX + i;
      const w = (a[b] * (1 - vx) + a[b + 1] * vx) * (1 - vy) + (a[b + HX] * (1 - vx) + a[b + HX + 1] * vx) * vy;
      const o = (y * W + x) * 3;
      FB[o] = k0 * w; FB[o + 1] = k1 * w; FB[o + 2] = k2 * w;
    }
  }
}

// a soft glow behind the work: a lamp that stands a little to one side and changes its cool colour, and a second, dimmer one
function drawHalo(st, g, hue) {
  bands(st, hue);
  lamp(st, g, st.gl, 0.6 + hue + st.gl[2], 0);
  lamp(st, g, st.g2, 0.6 + hue + st.g2[2], 0);
}

// level, reach, hue offset, then the lamp's offset from the blank's centre; the first lamp sets the pixels and the second adds
function lamp(st, g, a, h, first) {
  const reach = a[1];
  hsv(h, 0.6, a[0]);
  const k0 = cr * 255, k1 = cg * 255, k2 = cb * 255;
  const ro = st.cur.Ro * g.z, hx = g.cx + a[3], hy = g.cy + a[4];
  for (let y = max(0, floor(hy - reach - 2)); y < min(H, ceil(hy + reach + 2)); y++)
    for (let x = 0; x < W; x++) {
      const X = x + 0.5 - hx, Y = y + 0.5 - hy, r = sqrt(X * X + Y * Y);
      const w = 1 - sstep(ro * 0.5, ro + reach - 14, r);
      if (w <= 0) continue;
      const o = (y * W + x) * 3, ww = w * w;
      if (first) {
        FB[o] = k0 * ww; FB[o + 1] = k1 * ww; FB[o + 2] = k2 * ww;
      } else {
        FB[o] += k0 * ww; FB[o + 1] += k1 * ww; FB[o + 2] += k2 * ww;
      }
    }
}

function blur5(src, dst) {
  for (let wy = 0; wy < WIN; wy++)
    for (let wx = 0; wx < WIN; wx++) {
      let a = 0;
      for (let k = -2; k <= 2; k++) {
        const xx = wx + k;
        if (xx >= 0 && xx < WIN) a += src[wy * WIN + xx];
      }
      TMP[wy * WIN + wx] = a / 5;
    }
  for (let wy = 0; wy < WIN; wy++)
    for (let wx = 0; wx < WIN; wx++) {
      let a = 0;
      for (let k = -2; k <= 2; k++) {
        const yy = wy + k;
        if (yy >= 0 && yy < WIN) a += TMP[yy * WIN + wx];
      }
      dst[wy * WIN + wx] = a / 5;
    }
}

// one blank: its coverage from four samples a LED out of the mask, with a rim where the neighbourhood runs out of steel
// and a warm tint on the rim where it was cut a moment ago
function drawBlank(st, g, hue, mask, age, phi, Ro, sc, alpha) {
  if (sc < 0.01 || alpha < 0.004) return;
  const c = cos(phi + g.th), s = sin(phi + g.th), isc = 1 / (sc * g.z);
  const x0 = floor(g.cx) - HWIN, y0 = floor(g.cy) - HWIN;
  const reach = Ro * sc * g.z + 1.5, lim = reach * reach;
  const OF = [-0.25, 0.25];
  for (let wy = 0; wy < WIN; wy++) {
    for (let wx = 0; wx < WIN; wx++) {
      const x = x0 + wx, y = y0 + wy, ci = wy * WIN + wx;
      COV[ci] = 0;
      FRS[ci] = 0;
      if (x < 0 || x >= W || y < 0 || y >= H) continue;
      const X = x + 0.5 - g.cx, Y = y + 0.5 - g.cy;
      if (X * X + Y * Y > lim) continue;
      let acc = 0, fr = 0;
      for (let oy = 0; oy < 2; oy++)
        for (let ox = 0; ox < 2; ox++) {
          const xs = (X + OF[ox]) * isc, ys = (Y + OF[oy]) * isc;
          const fa = (xs * c + ys * s + MS) * MC - 0.5, fb = (-xs * s + ys * c + MS) * MC - 0.5;
          const i0 = floor(fa), j0 = floor(fb);
          if (i0 < 0 || j0 < 0 || i0 >= MN - 1 || j0 >= MN - 1) continue;
          const u = fa - i0, v = fb - j0, k = j0 * MN + i0;
          acc += (mask[k] * (1 - u) + mask[k + 1] * u) * (1 - v) + (mask[k + MN] * (1 - u) + mask[k + MN + 1] * u) * v;
          fr += max(max(age[k], age[k + 1]), max(age[k + MN], age[k + MN + 1]));
        }
      COV[ci] = acc / (4 * 255);
      FRS[ci] = fr / (4 * 255);
    }
  }
  // a box blur five wide gives the share of steel round each LED, which makes the rim. A second one gives the share cut a moment ago.
  blur5(COV, BLR);
  blur5(FRS, FRB);
  const hb = 0.585 + hue + st.dh[0];
  hsv(hb, st.ds[0], 0.5 * st.dv[0]);
  const f0 = cr * 255, f1 = cg * 255, f2 = cb * 255;
  hsv(hb - 0.012, 0.3 * st.ds[0] / 0.5, 0.78);
  const r0 = cr * 255, r1 = cg * 255, r2 = cb * 255;
  hsv(0.09 + hue + st.dh[1], 0.55, 0.8);
  const h0 = cr * 255, h1 = cg * 255, h2 = cb * 255;
  for (let wy = 0; wy < WIN; wy++)
    for (let wx = 0; wx < WIN; wx++) {
      const ci = wy * WIN + wx, C = COV[ci] * alpha;
      if (C < 0.004) continue;
      const x = x0 + wx, y = y0 + wy;
      const X = (x + 0.5 - g.cx) * isc, Y = (y + 0.5 - g.cy) * isc;
      const a = X * c + Y * s, b = -X * s + Y * c;
      const rr = a * a + b * b, r = sqrt(rr);
      // a slow shading that turns with the blank, so its spin shows before the teeth do
      const sh = 1 + (rr > 1 ? (0.11 * (a * a - b * b) + 0.07 * 2 * a * b) / rr * sstep(2, 11, r) : 0);
      let ra = cl(2.4 * (1 - BLR[ci]), 0, 1);
      ra *= 1 - 0.45 * sstep(Ro - 2.4, Ro - 0.9, r);
      const hot = cl(3.4 * FRB[ci], 0, 1) * ra;
      const e0 = r0 + (h0 - r0) * hot, e1 = r1 + (h1 - r1) * hot, e2 = r2 + (h2 - r2) * hot;
      const o = (y * W + x) * 3;
      FB[o] = FB[o] * (1 - C) + ((f0 * sh) * (1 - ra) + e0 * ra) * C;
      FB[o + 1] = FB[o + 1] * (1 - C) + ((f1 * sh) * (1 - ra) + e1 * ra) * C;
      FB[o + 2] = FB[o + 2] * (1 - C) + ((f2 * sh) * (1 - ra) + e2 * ra) * C;
    }
}

// the rack: a bar with trapezoid teeth, seen in its own frame, which the camera roll turns about the blank
function drawRack(st, g, hue) {
  const m = g.m, p = g.p, tanA = g.tanA, cosA = g.cosA;
  const yl = g.R + st.dpl + g.x * m;                      // datum line, rel. centre
  const yRoll = g.R + st.dpl;                             // the rolling line, which is the pitch line
  const q4 = PI * m / 4, rootV = 1.25 * m, barT = barOf(m);
  const cth = cos(g.th), sth = sin(g.th);
  hsv(0.07 + hue + st.dh[1], st.ds[1], 0.68 * st.dv[1]);
  const c0 = cr * 255, c1 = cg * 255, c2 = cb * 255;
  hsv(0.085 + hue + st.dh[1], 0.5, 0.78);
  const l0 = cr * 255, l1 = cg * 255, l2 = cb * 255;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const X0 = (x + 0.5 - g.cx) / g.z, Y0 = (y + 0.5 - g.cy) / g.z;
      const Y = -X0 * sth + Y0 * cth, vd = Y - yl;
      if (vd < -rootV - 1 || vd > rootV + barT + 1) continue;
      const lower = cl(rootV + barT - vd + 0.5, 0, 1);
      if (lower <= 0) continue;
      const X = X0 * cth + Y0 * sth;
      const u = X / p + st.ph;
      const fu = (u - round(u)) * p;
      const dfl = (q4 + vd * tanA - abs(fu)) * cosA;
      const cov = max(cl(min(dfl, vd + rootV) + 0.5, 0, 1), cl(vd - rootV + 0.5, 0, 1)) * lower;
      if (cov <= 0) continue;
      const tone = 1 - 0.45 * cl((vd - rootV) / barT, 0, 1);
      const o = (y * W + x) * 3;
      const k = cov * tone, bl = 1 - cov;
      FB[o] = FB[o] * bl + c0 * k;
      FB[o + 1] = FB[o + 1] * bl + c1 * k;
      FB[o + 2] = FB[o + 2] * bl + c2 * k;
      const lc = cl(1.25 - abs(Y - yRoll), 0, 1);
      if (lc > 0) {
        // the pitch line, a brighter stripe along the rack's teeth
        const w = lc * 0.6 * cov;
        FB[o] = FB[o] * (1 - w) + l0 * w;
        FB[o + 1] = FB[o + 1] * (1 - w) + l1 * w;
        FB[o + 2] = FB[o + 2] * (1 - w) + l2 * w;
      }
    }
  }
}
