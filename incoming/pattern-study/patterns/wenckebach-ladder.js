// ===== Patternflow pattern =====
// Title:   Wenckebach Ladder
// Family:  conductionladder
// Idea:    A cardiac ladder diagram scrolls up the panel as three side by side bands, atria, conducting node and ventricles, where each atrial impulse crosses the node as a slanted line whose lean is its delay and whose colour climbs from teal to apricot as the delay grows, until a beat dies in a bright dead end inside the refractory wedge of the one before, so the ventricles beat in groups of 5:4, 4:3 or 3:2, then in a fixed 2:1, and at the far end of the Reserve knob in a slow escape rhythm that has nothing to do with the atria.
// Author:  patternflow-lab
// Date:    2026-12-02
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: groups of conducted beats with a growing delay and one dropped beat (Karel Frederik Wenckebach, 1899, year from memory), type I and type II second degree block (Woldemar Mobitz, 1924, year from memory), the ladder diagram of an impulse drawn as slanted lines between rows (Thomas Lewis, about 1920, year from memory), node conduction time as a function of the rest before the beat, the restitution curve (studied from the 1960s, authors and years from memory), original, pattern round 321
// Round:   321
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Rate=0.5..3, Reserve=-1..1, Variability=-0.25..1
//
// Knob 1: Hue. 0 to 1, opening at 0. Turns the whole picture round the grey axis once. At 0 the atria are blue-violet, the node slate-plum, the ventricles sea green, the atrial glints lavender, and the ladder lines run from pale teal for a short delay through straw to apricot for a long one.
// Knob 2: Rate. 0.5 to 3, opening at 2. The sinus rate, 40 + 20 times the knob beats a minute: 50 at the left end, 80 at the opening, 100 at the right end. A beat at 80 lasts about a second of panel time. A faster rate leaves the node less rest after each beat, so it moves every grouping below towards the healthy end of Reserve. At a Reserve of 0 the node passes every beat at 50 a minute, groups them 4:3 at 80, and at 100 passes two of every three.
// Knob 3: Reserve. -1 to 1, opening at 0. How much the node has in hand. At 80 a minute, from 1 down to 0.7 nearly every beat crosses and the lines lean a little; around 0.3 to 0.15 one beat in five or six is dropped; at 0 mostly 4:3 with some 5:4 and 3:2; at -0.15 3:2; from -0.4 to -0.75 the node passes every second beat (mostly, and a third beat now and then); at -0.85 every third or fourth; below -0.97 none, so the atria go on at their own rate and the ventricles are fired by their own slow escape beat, one in about 2 s, unrelated to them. The lines are all teal near 1 and warm to apricot as the reserve falls.
// Knob 4: Variability. -0.25 to 1, opening at 0.06. How far the sinus rate wanders and how often an atrial beat comes early. At -0.25 the cycle still swings 9 percent with the breathing and 6.5 and 5 percent with two slower waves, and an early beat comes about once in 80; at 1 the swings are 13, 9.5 and 8 percent, the beat to beat scatter 4.5 percent, and about one beat in five comes early, at half to 0.7 of the cycle. Groups of different sizes then follow one another, and an early beat that lands in the shadow of the last one is dropped.
//
// What is drawn. Time runs down the panel and the record scrolls up, 14 LED rows to a second of heart time (the picture runs 1.3 times slower than the heart). The speed of the record itself drifts by up to 27 percent on three slow waves of about 29, 43 and 71 s. The panel is three bands: atria at x 0 to 20, node at x 21 to 42, ventricles at x 43 to 63. A sinus pacemaker fires the atria at the Rate. An atrial impulse is a soft horizontal glint across the left band, and the ladder line starts where the glint meets the node. The node is a row of 22 cells, one to a LED column, and the impulse crosses it cell by cell. A cell that is reached a time DI after its refractory period ended passes the impulse on after
// (d0 + A exp(-DI / tau)) / 22 seconds, with d0 = 0.24 s, A = 0.58 s and tau = 0.13 s: the less rest, the slower the conduction, and the line leans the more the longer the whole crossing took, from 0.24 s (3.4 rows) to 0.82 s. A cell is refractory for R0 w_i + 0.5 D after it fires, D being the delay it just gave, and w_i climbs from 0.6 at the entrance to 1.4 at the exit. So a beat that comes early is slow, its slowness lengthens the refractory period, and the next beat comes earlier still: each beat of a group arrives with less rest and crosses more slowly than the one before, until one reaches a cell that is still refractory and stops. That cell is where the bright cap is drawn. A blocked impulse leaves no mark on the cells it passed. That is the one thing this node leaves out, concealed conduction, which would make some groups less tidy. The refractory period is the soft mauve wedge under every line, as long as the cell stays deaf, and a dead end is a line that ran into the wedge of the one before. A conducted impulse leaves the node at its right edge and fires a glint across the right band. The ventricles have a pacemaker of their own, held off by every ventricular beat, which fires when none has come for 2.1 s (28 a minute, wandering by about 15 percent). In block it is the only thing that fires them: its glint is pale and wide and begins at the far edge.
// Reserve sets R0 from 0.2 s at 1 to 0.29 at 0.5, 0.39 at 0, 0.68 at -0.3 and 0.88 at -0.5, and below -0.65 adds a rest to the entrance cell, 0.9 s at -0.8, 3 s at -0.9, 14 s at -0.97 and 70 s at -1, which gives the 3:1 and 4:1 blocks and then none. d0, A, tau and R0 each drift by 7 to 18 percent on waves of 37 to 190 s that do not divide one another, so the groups slide from 5:4 to 4:3 and back. Counted over 160 s at 80 a minute and Variability -0.25: Reserve 0.5 passes 90 percent of beats, 0 passes 76 percent, -0.15 about 63, -0.4 about 49, -0.85 about 28, -0.98 about 2.
// The model runs on heart time. The cosmetic parts are these: a dead end goes on 2 to 6 LED as a fading local response before its cap, longer for a beat that was nearer to passing; each glint has a strength that is 0.7 to 1 by the rest before it (a beat after a short rest is the weaker) times a scatter of 0.55 to 1, a width and a slight colour of its own, and each ladder line a strength of 0.66 to 1; and the shading of each band is a set of slow waves through the record, five of brightness and four of tint, so no two stretches of ground look alike. Line colour is the cell's own conduction time, teal at 0.22 s, straw at 0.47 s, apricot at 0.72 s and longer.

const W = 64;
const H = 128;
const { floor, ceil, abs, exp, sin, cos, sqrt, PI, min, max } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const gauss = () => (Math.random() + Math.random() + Math.random() + Math.random() - 2) * 1.7320508;

const NC = 22;                 // node cells, one to a LED column
const XA = 21, XB = 43;        // the two seams between the bands
const RS = 14;                 // LED rows to a second of heart time
const SLOW = 1.3;              // panel seconds to a second of heart time
const KEEP = H / RS / 0.7 + 2.8;   // seconds of heart time a beat is kept
const D0 = 0.24, DA = 0.58, TAUR = 0.13, GREF = 0.5;   // node: shortest delay, longest extra delay, time constant, share of delay in the refractory period
const DMIN = 0.22, DMAX = 0.72;
const NG = 5, NT = 4, NB = NG + NT;   // slow waves of brightness and of tint in each band
const EL0 = 2.1;               // ventricular escape interval
const CAP = 196;
const R0TAB = [[-0.5, 0.88], [-0.3, 0.68], [0, 0.39], [0.5, 0.29], [1, 0.2]];
const XTAB = [[-1, 70], [-0.97, 14], [-0.94, 6], [-0.9, 3], [-0.86, 1.7], [-0.8, 0.9], [-0.72, 0.2], [-0.65, 0]];

// ---- palette -----------------------------------------------------------------------------
const G_ATRIA = [24, 29, 54];
const G_NODE = [44, 37, 52];
const G_VENT = [21, 46, 44];
const D_ATRIA = [10, -5, 0];       // how far each ground's tint sways without changing its brightness: blue to violet
const D_NODE = [7, -3, 0];         // slate-plum to grey-teal
const D_VENT = [7, -3, -5];        // teal to green
const WEDGE = [78, 68, 96];
const RAMP = [[84, 214, 206], [214, 214, 176], [248, 174, 114]];
const ATRIAL = [180, 176, 255];
const VGLINT = [176, 240, 216];
const ESCAPE = [222, 238, 252];
const IVORY = [255, 240, 214];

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

function lin(tab, x) {
  if (x <= tab[0][0]) return tab[0][1];
  for (let i = 1; i < tab.length; i++) {
    if (x <= tab[i][0]) {
      const a = tab[i - 1], b = tab[i];
      return a[1] + ((b[1] - a[1]) * (x - a[0])) / (b[0] - a[0]);
    }
  }
  return tab[tab.length - 1][1];
}

function knobSet(kv) {
  const rate = cl(isFinite(kv[1]) ? kv[1] : 2, 0.5, 3);
  const k4 = cl(isFinite(kv[3]) ? kv[3] : 0.06, -0.25, 1);
  return {
    hue: cl(+kv[0] || 0, 0, 1),
    bpm: 40 + 20 * rate,
    s: cl(isFinite(kv[2]) ? kv[2] : 0, -1, 1),
    v: (k4 + 0.25) / 1.25,
  };
}

// ---- state --------------------------------------------------------------------------------
function initState(kv) {
  const kn = knobSet(kv);
  const st = {
    kn,
    tH: -KEEP - 1,
    T: new Float64Array(NC).fill(-100),     // when each node cell last fired
    DG: new Float64Array(NC),               // the part of its refractory period its own conduction time gave
    w: new Float64Array(NC),
    beats: [],
    vs: [],
    nextA: 0, sinceP: 5, prevPrem: false,
    vLast: 0, EL: EL0, vPrev: -1, aPrev: -1,
    buf: new Float32Array(W * H * 3),
    row: new Float32Array(H),
    nw: [], np: [],
    gw: new Float64Array(NB * 3), ga: new Float64Array(NB * 3), gcos: new Float32Array(NB * 3 * W), gsin: new Float32Array(NB * 3 * W),
    sr: new Float64Array(NB * 3), cr: new Float64Array(NB * 3),
    spA: [0.13, 0.08, 0.06], spW: [TAU / 43, TAU / 71, TAU / 29].map((w) => w * (0.94 + 0.12 * Math.random())), spP: [0, 1, 2].map(() => TAU * Math.random()), prof: new Float32Array(W),
  };
  for (let i = 0; i < NC; i++) st.w[i] = 1 + 0.8 * (i / (NC - 1) - 0.5);
  const per = [37, 61, 89, 127, 191, 4.3, 23.7, 67, 53, 83];
  for (let k = 0; k < per.length; k++) {
    st.nw.push(TAU / (per[k] * (0.92 + 0.16 * Math.random())));
    st.np.push(TAU * Math.random());
  }
  // the shading of each band is a few slow waves through the record, each with its own period and slant
  const gper = [9.1, 13.7, 21.3, 7.3, 31.7, 12.3, 19.9, 8.9, 26.3,
    8.3, 15.9, 27.1, 11.9, 6.7, 9.7, 24.1, 14.3, 33.9,
    10.7, 17.3, 23.9, 7.9, 34.1, 13.1, 8.1, 20.9, 29.3];
  const glam = [38, -62, 27, 44, -29, 56, -33, 70, -24,
    71, -52, 33, 80, -23, 41, -66, 26, -48,
    -52, 33, 80, 24, -45, 58, -30, 64, 35];
  for (let j = 0; j < NB * 3; j++) {
    st.gw[j] = TAU / (gper[j] * (0.92 + 0.16 * Math.random()));
    st.ga[j] = (j % NB < NG ? 0.125 : 0.4) * (0.7 + 0.6 * Math.random());
    const k = TAU / glam[j], p = TAU * Math.random();
    for (let x = 0; x < W; x++) { st.gcos[j * W + x] = cos(k * x + p); st.gsin[j * W + x] = sin(k * x + p); }
  }
  for (let x = 0; x < W; x++) {
    const lo = x < XA ? 0 : x < XB ? XA : XB, hi = x < XA ? XA : x < XB ? XB : W;
    st.prof[x] = 0.86 + 0.28 * sin(PI * (x + 0.5 - lo) / (hi - lo));
  }
  st.nextA = st.tH + 0.3;
  st.vLast = st.tH + 0.2;
  st.EL = escInterval(st, st.vLast);
  while (st.tH < 0) advance(st, 0.02);
  return st;
}

const wave = (st, k, t) => sin(st.nw[k] * t + st.np[k]);

function nodeParams(st, t) {
  const s = st.kn.s;
  return {
    d0: D0 * (1 + 0.09 * wave(st, 0, t) + 0.05 * wave(st, 8, t)),
    A: DA * (1 + 0.07 * wave(st, 3, t)),
    tau: TAUR * (1 + 0.12 * wave(st, 1, t) + 0.06 * wave(st, 4, t)),
    R0: lin(R0TAB, s) * (1 + 0.07 * wave(st, 2, t) + 0.05 * wave(st, 9, t)),
    X: lin(XTAB, s),
    g: GREF,
  };
}

function cycleLen(st, t) {
  const v = st.kn.v;
  const f = 1 + (0.09 + 0.04 * v) * wave(st, 5, t)
    + (0.065 + 0.03 * v) * wave(st, 6, t)
    + (0.05 + 0.03 * v) * wave(st, 7, t)
    + (0.025 + 0.02 * v) * gauss();
  return (60 / st.kn.bpm) * cl(f, 0.72, 1.4);
}

function escInterval(st, t) {
  return EL0 * (1 + 0.09 * sin(0.37 * t + st.np[3]) + 0.05 * sin(0.113 * t + st.np[4]) + 0.03 * gauss());
}

function newBeat(ta, prem, xo) {
  return {
    ta, prem, xo, nb: -1, nact: 0, D: 0, ext: 0, sl: 0, amp: 1, fall: 26, core: 2.3, tone: 1, lf: 1,
    tt: new Float64Array(NC + 1), dl: new Float32Array(NC), rr: new Float32Array(NC), nDG: new Float64Array(NC),
  };
}

// the impulse crosses the node cell by cell; a cell still refractory stops it
function conduct(st, bt) {
  const p = nodeParams(st, bt.ta);
  const T = st.T, DG = st.DG, w = st.w;
  let t = bt.ta, b = -1;
  for (let i = 0; i < NC; i++) {
    const x = i === 0 ? p.X : 0;
    const DI = t - (T[i] + p.R0 * w[i] + DG[i] + x);
    if (DI < 0) { b = i; bt.ext = 2.2 + 3.6 * exp(DI / 0.35) + 1.8 * Math.random(); bt.sl = (p.d0 + 0.9 * p.A) / NC; break; }
    const D = p.d0 + p.A * exp(-DI / p.tau);
    bt.tt[i] = t;
    bt.dl[i] = D;
    bt.nDG[i] = p.g * D;
    bt.rr[i] = p.R0 * w[i] + p.g * D + x;
    t += D / NC;
  }
  bt.nb = b;
  bt.nact = b < 0 ? NC : b;
  bt.tt[bt.nact] = t;
  bt.D = t - bt.ta;
  if (b < 0) for (let i = 0; i < NC; i++) { T[i] = bt.tt[i]; DG[i] = bt.nDG[i]; }
}

function addV(st, t, kind, q) {
  // the beat after a short rest is the weaker one, the beat after a pause the stronger
  const amp = (0.7 + 0.3 * cl((t - st.vPrev - 0.45) / 0.9, 0, 1)) * (0.55 + 0.45 * Math.random());
  st.vPrev = t;
  st.vs.push({ t, kind, q, amp, fall: 14 + 22 * Math.random(), core: kind ? 2.1 + 1.5 * Math.random() : 1.8 + 1.0 * Math.random(), tone: 0.86 + 0.28 * Math.random() });
  if (t > st.vLast) { st.vLast = t; st.EL = escInterval(st, t); }
}

function fireAtrial(st) {
  const bt = newBeat(st.nextA, st.prevPrem, st.prevPrem ? 4 + 12 * Math.random() : 0);
  bt.amp = (0.7 + 0.3 * cl((bt.ta - st.aPrev - 0.3) / 0.5, 0, 1)) * (0.55 + 0.45 * Math.random());
  bt.fall = 14 + 22 * Math.random();
  bt.core = 1.8 + 1.0 * Math.random();
  bt.tone = 0.86 + 0.28 * Math.random();
  bt.lf = 0.66 + 0.34 * Math.random();
  st.aPrev = bt.ta;
  conduct(st, bt);
  st.beats.push(bt);
  if (bt.nb < 0) addV(st, bt.tt[NC], 0, cl((bt.D - DMIN) / (DMAX - DMIN), 0, 1));
  // the next atrial beat: on the cycle, or early now and then, after which the pacemaker starts over
  const v = st.kn.v;
  const CL = cycleLen(st, bt.ta);
  st.sinceP++;
  if (!st.prevPrem && st.sinceP >= 3 && Math.random() < 0.012 + 0.2 * v * sqrt(v)) {
    st.nextA = bt.ta + CL * (0.5 + 0.2 * Math.random());
    st.prevPrem = true;
    st.sinceP = 0;
  } else {
    st.nextA = bt.ta + CL * (st.prevPrem ? 1.04 : 1);
    st.prevPrem = false;
  }
}

function advance(st, dh) {
  st.tH += dh;
  while (st.nextA <= st.tH) fireAtrial(st);
  while (st.vLast + st.EL <= st.tH) addV(st, st.vLast + st.EL, 1, 0);
  const lim = st.tH - KEEP;
  while (st.beats.length && st.beats[0].ta < lim) st.beats.shift();
  while (st.vs.length && st.vs[0].t < lim) st.vs.shift();
}

export function setup(params) {
  params.st = null;
}

export function update(dt, input, params) {
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const st = params.st || (params.st = initState(kv));
  st.kn = knobSet(kv);
  const d = cl(dt || 0, 0, 0.1);
  if (d > 0) advance(st, d / SLOW);
}

// ---- painting -----------------------------------------------------------------------------
let buf = null;
let tNow = 0, yNow = 0;
let spA = null, spW = null, spP = null;
// the record is drawn at a speed that drifts a little (three slow waves, 0.73 to 1.27 of RS), so Y is the
// distance the record has run to the time t
function Y(t) {
  let u = t;
  for (let k = 0; k < 3; k++) u -= spA[k] * cos(spW[k] * t + spP[k]) / spW[k];
  return RS * u;
}
const yOf = (t) => H - 0.5 - (yNow - Y(t));

function blend(i, r, g, b, a) {
  const k = 1 - a;
  buf[i] = buf[i] * k + r * a;
  buf[i + 1] = buf[i + 1] * k + g * a;
  buf[i + 2] = buf[i + 2] * k + b * a;
}

function ramp(q, out) {
  const u = q < 0.5 ? q * 2 : (q - 0.5) * 2;
  const a = q < 0.5 ? RAMP[0] : RAMP[1], b = q < 0.5 ? RAMP[1] : RAMP[2];
  out[0] = a[0] + (b[0] - a[0]) * u + 34;
  out[1] = a[1] + (b[1] - a[1]) * u + 34;
  out[2] = a[2] + (b[2] - a[2]) * u + 34;
}

// a soft horizontal glint across a band, fading with distance from where it starts
function glint(xa, xb, xo, tOrigin, crawl, fall, col, amp, core) {
  for (let x = xa; x < xb; x++) {
    const dx = abs(x + 0.5 - xo);
    const yc = yOf(tOrigin + (crawl * dx) / 21);
    if (yc < -7 || yc > H + 7) return;
    const a = amp * exp(-dx / fall);
    const r0 = max(0, floor(yc - 6.5)), r1 = min(H - 1, ceil(yc + 6.5));
    for (let y = r0; y <= r1; y++) {
      const d = abs(y + 0.5 - yc);
      const k = 1 - (d * d) / (core * core);
      const h = 1 - (d * d) / 36;
      const v = a * ((k > 0 ? 0.85 * k * k : 0) + (h > 0 ? 0.3 * h * h : 0));
      if (v > 0.004) blend((y * W + x) * 3, col[0], col[1], col[2], v > 0.97 ? 0.97 : v);
    }
  }
}

function disc(cx, cy, r, col, a, halo) {
  const reach = r + 4.5;
  const x0 = max(0, floor(cx - reach)), x1 = min(W - 1, floor(cx + reach));
  const y0 = max(0, floor(cy - reach)), y1 = min(H - 1, floor(cy + reach));
  for (let y = y0; y <= y1; y++) {
    const py = y + 0.5 - cy;
    for (let x = x0; x <= x1; x++) {
      const px = x + 0.5 - cx;
      const d = sqrt(px * px + py * py);
      const i = (y * W + x) * 3;
      const hh = 1 - (d * d) / ((r + 4) * (r + 4));
      if (hh > 0) {
        const v = halo * hh * hh;
        buf[i] += col[0] * v; buf[i + 1] += col[1] * v; buf[i + 2] += col[2] * v;
      }
      const c = r + 0.5 - d;
      if (c > 0) blend(i, col[0], col[1], col[2], (c > 1 ? 1 : c) * a);
    }
  }
}

const tmpc = [0, 0, 0];

function paintGround(st) {
  // each band is shaded by its own slow state: the atria by the sinus drift, the node by its recovery drift,
  // the ventricles by the drift of their escape pacemaker
  const t = st.tH;
  const tn = [1 + 0.1 * wave(st, 7, t) + 0.06 * wave(st, 6, t),
    1 + 0.12 * wave(st, 2, t) + 0.07 * wave(st, 9, t),
    1 + 0.1 * sin(0.113 * t + st.np[4]) + 0.06 * sin(0.37 * t + st.np[3])];
  // time ticks: one soft bar a second of heart time, drifting up with the record
  const row = st.row, sr = st.sr, cr = st.cr, gw = st.gw, ga = st.ga, gcos = st.gcos, gsin = st.gsin;
  for (let y = 0; y < H; y++) row[y] = 0.84 + 0.16 * (y / (H - 1));
  for (let k = floor(t - KEEP); k <= ceil(t); k++) {
    const yc = yOf(k);
    for (let y = max(0, floor(yc - 3)); y <= min(H - 1, ceil(yc + 3)); y++) {
      const d = abs(y + 0.5 - yc);
      if (d < 3) row[y] *= 1 + 0.11 * (1 - (d * d) / 9) * (1 - (d * d) / 9);
    }
  }
  for (let y = 0; y < H; y++) {
    const f = row[y];
    const tr = t - (H - 0.5 - (y + 0.5)) / (RS * (1 + spA[0] * sin(spW[0] * t + spP[0])));
    for (let j = 0; j < NB * 3; j++) { sr[j] = sin(gw[j] * tr); cr[j] = cos(gw[j] * tr); }
    for (let x = 0; x < W; x++) {
      const bnd = x < XA ? 0 : x < XB ? 1 : 2;
      const g = bnd === 0 ? G_ATRIA : bnd === 1 ? G_NODE : G_VENT;
      let fld = tn[bnd], tint = 0;
      const j0 = bnd * NB;
      for (let j = j0; j < j0 + NG; j++) fld += ga[j] * (sr[j] * gcos[j * W + x] + cr[j] * gsin[j * W + x]);
      for (let j = j0 + NG; j < j0 + NB; j++) tint += ga[j] * (sr[j] * gcos[j * W + x] + cr[j] * gsin[j * W + x]);
      const dg = bnd === 0 ? D_ATRIA : bnd === 1 ? D_NODE : D_VENT;
      const k = f * st.prof[x] * fld;
      const i = (y * W + x) * 3;
      const r = g[0] + dg[0] * tint, gg = g[1] + dg[1] * tint, bb = g[2] + dg[2] * tint;
      buf[i] = (r > 0 ? r : 0) * k; buf[i + 1] = (gg > 0 ? gg : 0) * k; buf[i + 2] = (bb > 0 ? bb : 0) * k;
    }
  }
}

// the shaded wedge of each fired cell: how long it will stay deaf to the next impulse
function paintWedge(bt, ageF) {
  for (let i = 0; i < bt.nact; i++) {
    const R = bt.rr[i];
    const Rd = min(R, 1.5);
    const ytop = yOf(bt.tt[i]);
    const ybot = yOf(bt.tt[i] + Rd);
    if (ybot < 0 || ytop > H) continue;
    const r0 = max(0, floor(ytop)), r1 = min(H - 1, ceil(ybot));
    const x = XA + i;
    const isp = (Rd / R) / (ybot - ytop + 1e-6);
    for (let y = r0; y <= r1; y++) {
      const a = y + 0.5 - ytop;
      if (a < 0) continue;
      const v = 1 - a * isp;
      if (v <= 0) break;
      const k = 0.6 * (0.4 + 0.6 * v) * ageF;
      const p = (y * W + x) * 3;
      buf[p] += WEDGE[0] * k; buf[p + 1] += WEDGE[1] * k; buf[p + 2] += WEDGE[2] * k;
    }
  }
}

// one column of the ladder line, as thick as 2.4 LED
function column(x, ya, yb, q, a) {
  const yc = 0.5 * (ya + yb), s = yb - ya;
  const kk = 1 / sqrt(1 + s * s);
  const span = 1.75 / kk;
  if (yc - span > H || yc + span < 0) return;
  ramp(q, tmpc);
  const r0 = max(0, floor(yc - span)), r1 = min(H - 1, ceil(yc + span));
  for (let y = r0; y <= r1; y++) {
    const d = abs(y + 0.5 - yc) * kk;
    const c = 1.75 - d;
    if (c > 0) blend((y * W + x) * 3, tmpc[0], tmpc[1], tmpc[2], (c > 1 ? 1 : c) * a);
  }
}

// the ladder line across the node, one column a cell; a blocked impulse goes on as a short fading
// local response, as far as how short of rest the cell was lets it, and ends in a bright cap
function paintLine(bt, ageF) {
  const tt = bt.tt;
  for (let i = 0; i < bt.nact; i++) {
    column(XA + i, yOf(tt[i]), yOf(tt[i + 1]), cl((bt.dl[i] - DMIN) / (DMAX - DMIN), 0, 1), 0.95 * ageF);
  }
  if (bt.nb >= 0) {
    const b = bt.nb;
    const n = min(floor(bt.ext + 0.5), NC - b);
    const t0 = tt[b];
    for (let c = 0; c < n; c++) {
      column(XA + b + c, yOf(t0 + bt.sl * c), yOf(t0 + bt.sl * (c + 1)), 1, 0.95 * ageF * (1 - 0.55 * c / n));
    }
  }
}

export function draw(display, params) {
  if (!params.st) update(0, { knobValues: [0, 2, 0, 0.06] }, params);
  const st = params.st;
  buf = st.buf;
  tNow = st.tH;
  spA = st.spA; spW = st.spW; spP = st.spP;
  yNow = Y(tNow);
  paintGround(st);

  const beats = st.beats;
  for (let k = 0; k < beats.length; k++) {
    const bt = beats[k];
    if (yOf(bt.ta) < -12) continue;
    paintWedge(bt, 0.55 + 0.45 * exp(-(tNow - bt.ta) / 5));
  }
  for (let k = 0; k < beats.length; k++) {
    const bt = beats[k];
    if (yOf(bt.ta) < -12) continue;
    const age = tNow - bt.ta;
    const ageF = 0.66 + 0.34 * exp(-age / 4.5);
    paintLine(bt, ageF * bt.lf);
    // the atrial glint, which starts at the sinus node on the left edge or at an early beat's own place
    const lead = 0.05 * (XA - bt.xo) / XA;
    glint(0, XA, bt.xo, bt.ta - lead, 0.05, bt.fall, bt.prem ? [196, 230, 255] : [ATRIAL[0] * bt.tone, ATRIAL[1], ATRIAL[2]], bt.amp * ageF, bt.core);
    if (bt.nb >= 0) {
      // the dead end: a bright cap where the impulse stopped
      const e = bt.nb;
      const n = min(floor(bt.ext + 0.5), NC - e);
      disc(XA + e + n + 0.4, yOf(bt.tt[e] + bt.sl * n), 1.5, IVORY, 0.95 * ageF, 0.3 * ageF);
    } else if (bt.tt[NC] > tNow) {
      // an impulse still on its way: a bright head at the bottom edge
      let e = 0;
      while (e < NC - 1 && bt.tt[e + 1] <= tNow) e++;
      const f = (tNow - bt.tt[e]) / (bt.tt[e + 1] - bt.tt[e]);
      disc(XA + e + f, yOf(tNow), 1.5, IVORY, 0.9, 0.3);
    }
  }
  const vs = st.vs;
  for (let k = 0; k < vs.length; k++) {
    const v = vs[k];
    if (yOf(v.t) < -12) continue;
    const ageF = 0.66 + 0.34 * exp(-(tNow - v.t) / 4.5);
    if (v.kind === 0) {
      ramp(v.q, tmpc);
      const col = [VGLINT[0] * 0.7 + tmpc[0] * 0.3, VGLINT[1] * 0.7 + tmpc[1] * 0.3, VGLINT[2] * 0.7 + tmpc[2] * 0.3];
      glint(XB, W, XB, v.t, 0.06, v.fall, col, v.amp * ageF, v.core);
    } else {
      glint(XB, W, W, v.t, 0.08, v.fall + 4, [ESCAPE[0] * v.tone, ESCAPE[1], ESCAPE[2]], v.amp * ageF, v.core);
    }
  }

  setHue(st.kn.hue);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 3;
      const r0 = buf[i], g0 = buf[i + 1], b0 = buf[i + 2];
      let r = m00 * r0 + m01 * g0 + m02 * b0;
      let g = m10 * r0 + m11 * g0 + m12 * b0;
      let b = m20 * r0 + m21 * g0 + m22 * b0;
      const mx = r > g ? (r > b ? r : b) : (g > b ? g : b);
      if (mx > 140) { const k = (140 + (CAP - 140) * (1 - exp(-(mx - 140) / (CAP - 140)))) / mx; r *= k; g *= k; b *= k; }
      display.setPixel(x, y, r < 0 ? 0 : (r + 0.5) | 0, g < 0 ? 0 : (g + 0.5) | 0, b < 0 ? 0 : (b + 0.5) | 0);
    }
  }
}
