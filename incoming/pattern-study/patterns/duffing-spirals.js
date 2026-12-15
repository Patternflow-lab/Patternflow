// ===== Patternflow pattern =====
// Title:   Duffing Spirals
// Family:  duffing
// Idea:    Every LED is one starting point of a damped ball in a double well, shown on the phase plane with the well's two bottoms top and bottom: the ball rolls, loses energy and ends in one well or the other, so amber and blue-violet arms wind round the saddle, and the damping, the tilt of the wells and the window slowly drift, so the turns wind up and unwind and one arm swells while the other thins.
// Author:  patternflow-lab
// Date:    2026-12-02
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the Duffing oscillator x'' + delta x' - x + x^3 = b, a damped ball in the double well V = x^4/4 - x^2/2 - bx (Georg Duffing, 1918, in his book on forced oscillations with variable natural frequency, from memory); the basins of attraction of its two stable points, bounded by the stable manifold of the saddle at the top of the hump, which winds out in two interleaved spirals as the damping falls (Celso Grebogi, Edward Ott and James Yorke on final-state sensitivity and basin boundaries, 1983; Yoshisuke Ueda on the forced Duffing equation, 1979; both from memory); simplified: the field is rebuilt in row slices every 0.22 s and two builds are crossfaded, and the shade is n plus E/dE at the last crossing of the saddle line, dE from a table of integrated half swings, not an exact distance to the separatrix
// Round:   328
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Damping=0.5..4, Tilt=-0.25..0.25, Window=0..1
//
// Knob 1: Hue. 0 to 1, opening at 0. Turns both basin colours round the wheel with their brightness kept; at 0 the top well is amber and the bottom one blue-violet.
// Knob 2: Damping. 0.5 to 4, opening at 2. The centre of the damping delta: 0.07 at 0.5, 0.12 at the opening, 0.24 at 4, which the slow clocks swing by up to 1.5 times either way. At the opening window a row across the top of the panel crosses 6 colour edges at 0.07, 4 at 0.12 and 2 at 0.24: low, the arms wind in as many thin turns, high, one fat arm of each colour makes a single turn.
// Knob 3: Tilt. -0.25 to 0.25, opening at 0. The tilt b of the wells, held under 0.3 by a tanh (the wells vanish at 0.385): at 0 they are twins, at 0.25 the top well is deep and its amber basin swells while the bottom one is left a thin violet tongue, at -0.25 the other way round. The clocks add up to 0.15 more, so at 0 one arm still swells while the other thins.
// Knob 4: Window. 0 to 1, opening at 0.06. How much of the phase plane the panel shows: at 0 the window is 0.82 of the base, x from -1.6 to 1.6 along the long axis and v from -1.2 to 1.2 across, so a few bold arms fill it; at 1 it is 1.45 of the base, x to 2.8 and v to 2.2, and at the opening damping the long axis crosses 19 colour edges where it crossed 3.
//
// The picture. The panel is the phase plane of
//   x'' = x - x^3 + b - delta x'
// with the position x up the long axis, 128 LED, and the velocity v across, 64 LED, the two stable
// points near x = +1 and x = -1 at the middle of the top and the bottom half. The window sways
// by up to 0.28 rad, so the figure leans a little and straightens again. Each LED integrates its own
// start (x, v) with RK4 at a step of 0.15 until the energy E = v^2/2 + x^4/4 - x^2/2 - bx falls
// below the energy of the saddle, which traps the ball on one side of it, and takes the colour of
// that side: amber for x above the saddle, blue-violet for x below. Starts already trapped are the
// two oval wells; the arms are the starts that swing over the hump n times first, each swing
// costing the energy dE that damping takes in one half swing, about delta (2 + 1.6 E). The edge of
// an arm is the stable manifold of the saddle, the starts that arrive at it with no energy to spare.
// The shade. c = n + E_last / dE is the swing count made continuous: E_last is the energy over the
// saddle at the last crossing and dE the loss of one half swing from it (a table of 32 integrated
// half swings per side, rebuilt with every field). It runs up by 1 from the edge of one arm to the
// edge of the next and is the same on both sides of that edge, so a bright band at
// frac(c + phase) = 0.5 crosses the border between amber and violet without a break. Two bands
// run at once, one per unit of c and a finer, fainter one per half unit, each with a phase that
// moves on its own clock (0.26 and 0.15 turns a second, each wobbling by up to a half on periods
// of 24 to 67 s), so the light flows inward across the arms like a barber pole and the two never
// fall back into step. A bright core, 2 to 3 LED, marks each stable point and swells and dims on a
// clock of its own (5.3 s and 7.9 s). Where an arm is thinner than about 3 LED the bands lose their
// contrast, so the outer turns stay plain and the corners stay lit.
// The lobes. Thirty-six soft lobes, each 26 to 48 LED wide and 40 to 76 tall, wander over the
// panel on clocks of their own (13 to 68 s the place, 9 to 45 s the strength). Sixteen push the
// phase of the bands by up to 0.9 of a turn, so the light runs faster in one stretch of an arm and
// slower in the next; ten lift or lower the shade by 0.14; ten turn the hue by about 0.03 of the
// wheel, at most 0.09, so amber drifts toward red or gold and violet toward blue or magenta in
// patches. None of them is tied to a knob.
// What moves. The damping delta is the knob's centre times exp(0.24 sin(2 pi t / 52.5) +
// 0.15 sin(2 pi t / 25.1)), so the spiral winds up and unwinds in about 25 s; the tilt gains
// 0.09 sin(2 pi t / 91.2) and 0.06 sin(2 pi t / 30.2); the window breathes by 5 % (43.7 s) and
// 3 % (17.3 s), slides by 0.1 along the long axis (63.1 s) and 0.07 across it (57.7 s) and turns
// by 0.2 rad (75.9 s) and 0.08 rad (36.3 s), each with a quicker, smaller partner. No period
// divides another. The delta is held between zoom / 19 and zoom / 3.8, so a small window never
// goes flat and a wide one never fills with 1 LED ribbons.
// The cost. A full field is 8192 RK4 runs, 5 to 25 ms, so it is built in row slices, 128 rows in
// 0.22 s (up to three times faster while a knob moves), and the picture mixes the last two builds.

const W = 64, H = 128, N = W * H;
const { floor, abs, exp, sqrt, sin, cos, min, max, PI, pow, round, log } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const mix = (a, b, t) => a + (b - a) * t;
const sstep = (e0, e1, v) => {
  const t = cl((v - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};

const OPEN = [0, 2, 0, 0.06];
const HS = 0.15; // RK4 step
const MAXSTEP = 420; // a start not settled by then hovers at the saddle: an arm's edge
const TB = 0.22; // seconds to build one field
const NT = 32, EMAX = 16, E0 = 0.004; // the half-swing loss table: E_i = E0 + EMAX (i / 31)^2
const HX = 1.9, HV = 1.5; // half extent along x (the long axis) and v (across) at zoom 1
const BMAX = 0.3; // the wells vanish at |b| = 0.385

// clock phases, picked for the opening picture
const PH = { d1: 0.35, d2: 2.1, b1: 1.2, b2: 4.0, z1: 0.6, z2: 3.3, r1: 0.9, r2: 5.1, x1: 2.6, x2: 0.5, v1: 1.7, v2: 3.9, f1: 0.4, f2: 4.4, f3: 1.1, f4: 3.7 };

// ---- colours (Hue turns them all round the wheel, luma kept) ------------------------------
const AMB = { flank: [158, 92, 6], mid: [255, 140, 16], peak: [255, 236, 168], core: [255, 250, 226] };
const VIO = { flank: [32, 19, 104], mid: [104, 84, 255], peak: [214, 206, 255], core: [244, 240, 255] };
let m00 = 1, m01 = 0, m02 = 0, m10 = 0, m11 = 1, m12 = 0, m20 = 0, m21 = 0, m22 = 1;
function setHue(h) {
  const c = cos(TAU * h), s = sin(TAU * h);
  const i0 = 0.596, i1 = -0.274, i2 = -0.322, q0 = 0.211, q1 = -0.523, q2 = 0.312;
  const ri0 = c * i0 - s * q0, ri1 = c * i1 - s * q1, ri2 = c * i2 - s * q2;
  const rq0 = s * i0 + c * q0, rq1 = s * i1 + c * q1, rq2 = s * i2 + c * q2;
  m00 = 0.299 + 0.956 * ri0 + 0.621 * rq0; m01 = 0.587 + 0.956 * ri1 + 0.621 * rq1; m02 = 0.114 + 0.956 * ri2 + 0.621 * rq2;
  m10 = 0.299 - 0.272 * ri0 - 0.647 * rq0; m11 = 0.587 - 0.272 * ri1 - 0.647 * rq1; m12 = 0.114 - 0.272 * ri2 - 0.647 * rq2;
  m20 = 0.299 - 1.106 * ri0 + 1.703 * rq0; m21 = 0.587 - 1.106 * ri1 + 1.703 * rq1; m22 = 0.114 - 1.106 * ri2 + 1.703 * rq2;
}
const rot = (v) => [
  cl(m00 * v[0] + m01 * v[1] + m02 * v[2], 0, 255),
  cl(m10 * v[0] + m11 * v[1] + m12 * v[2], 0, 255),
  cl(m20 * v[0] + m21 * v[1] + m22 * v[2], 0, 255),
];
// RAMP[h][w] holds 256 colours for the shade g in 0..1: flank at 0.12, the plain colour at 0.55, the
// pale crest at 1; w is 0 for the left (violet) well and 1 for the right (amber) one. The seven h
// are the same ramp turned by -0.09 to 0.09 of the wheel in steps of 0.03, so that drifting lobes
// can tint parts of the picture with the hue between two of them.
const NH = 7, HSTEP = 0.03;
const RAMP = [];
for (let h = 0; h < NH; h++) RAMP.push([new Float32Array(256 * 3), new Float32Array(256 * 3)]);
const CORE = [[0, 0, 0], [0, 0, 0]];
let palHue = -1;
function buildPalette(h0) {
  const sets = [VIO, AMB];
  for (let h = 0; h < NH; h++) {
    setHue(h0 + (h - 3) * HSTEP);
    for (let w = 0; w < 2; w++) {
      const fl = rot(sets[w].flank), md = rot(sets[w].mid), pk = rot(sets[w].peak);
      const R = RAMP[h][w];
      for (let i = 0; i < 256; i++) {
        const g = i / 255;
        let a, b, t;
        if (g < 0.55) { a = fl; b = md; t = sstep(0.12, 0.55, g); } else { a = md; b = pk; t = (g - 0.55) / 0.45; }
        for (let k = 0; k < 3; k++) R[i * 3 + k] = a[k] + (b[k] - a[k]) * t;
      }
      if (h === 3) CORE[w] = rot(sets[w].core);
    }
  }
  palHue = h0;
}
// crest profiles: wide for the main band, narrow for the fine one
const RID1 = new Float32Array(257), RID2 = new Float32Array(257);
for (let i = 0; i <= 256; i++) {
  const u = i / 256 - 0.5;
  RID1[i] = exp(-(u * u) / (2 * 0.17 * 0.17));
  RID2[i] = exp(-(u * u) / (2 * 0.13 * 0.13));
}

// ---- the parameters of one build ---------------------------------------------------------------
function knobs(kv) {
  const hue = (((+kv[0] || 0) % 1) + 1) % 1;
  const dk = cl(kv[1] === undefined ? 2 : +kv[1], 0.5, 4);
  const tk = cl(+kv[2] || 0, -0.25, 0.25);
  const wk = cl(kv[3] === undefined ? 0.06 : +kv[3], 0, 1);
  return { hue, d: 0.07 * pow(0.24 / 0.07, (dk - 0.5) / 3.5), tilt: tk, win: 0.82 + 0.63 * wk };
}

// where every drifting thing stands at time t
function paramsAt(t, kn) {
  let d = kn.d * exp(0.24 * sin((TAU * t) / 52.5 + PH.d1) + 0.15 * sin((TAU * t) / 25.1 + PH.d2));
  // the tilt is pushed through a tanh so that a knob at its end still swings with the clocks
  const bx = kn.tilt + 0.09 * sin((TAU * t) / 91.2 + PH.b1) + 0.06 * sin((TAU * t) / 30.2 + PH.b2);
  const b = BMAX * Math.tanh(bx / BMAX);
  const z = kn.win * (1 + 0.05 * sin((TAU * t) / 43.7 + PH.z1) + 0.03 * sin((TAU * t) / 17.3 + PH.z2));
  d = cl(d, max(0.05, z / 19), min(0.32, z / 3.8));
  const th = 0.2 * sin((TAU * t) / 75.9 + PH.r1) + 0.08 * sin((TAU * t) / 36.3 + PH.r2);
  const X0 = 0.1 * sin((TAU * t) / 63.1 + PH.x1) + 0.04 * sin((TAU * t) / 20.9 + PH.x2);
  const V0 = 0.07 * sin((TAU * t) / 57.7 + PH.v1) + 0.03 * sin((TAU * t) / 23.3 + PH.v2);
  return { d, b, z, th, X0, V0 };
}

// the saddle, the map from LED to (x, v), the stable points and the half-swing loss tables
function setupBuild(P) {
  const b = P.b;
  let xs = -b;
  for (let k = 0; k < 24; k++) xs -= (xs * xs * xs - xs - b) / (3 * xs * xs - 1);
  P.xs = xs;
  P.Us = 0.25 * xs * xs * xs * xs - 0.5 * xs * xs - b * xs;
  // the two stable points: the outer roots of x^3 - x = b
  const root = (x) => {
    for (let k = 0; k < 24; k++) x -= (x * x * x - x - b) / (3 * x * x - 1);
    return x;
  };
  P.xr = root(1.1);
  P.xl = root(-1.1);
  // pixel (i, j) -> p = (i - 31.5) / 32, q = (j - 63.5) / 64;  (v, x) = R(th) (HV z p, -HX z q) + (V0, X0)
  const c = cos(P.th), s = sin(P.th), hv = HV * P.z, hx = HX * P.z;
  P.vp = (c * hv) / 32; P.vq = (s * hx) / 64; P.xp = (s * hv) / 32; P.xq = (-c * hx) / 64;
  // tables: the energy lost in one half swing from the saddle line at energy E, for each side
  P.dE = [new Float32Array(NT), new Float32Array(NT)];
  for (let w = 0; w < 2; w++) {
    const side = w ? 1 : -1, tab = P.dE[w];
    const ok = [];
    for (let i = 0; i < NT; i++) {
      const E = E0 + EMAX * (i / (NT - 1)) * (i / (NT - 1));
      tab[i] = halfSwing(P, side, E);
      if (tab[i] > 0) ok.push(i);
    }
    if (ok.length >= 2) {
      const i0 = ok[0], i1 = ok[1];
      const Ea = E0 + EMAX * (i0 / (NT - 1)) * (i0 / (NT - 1)), Eb = E0 + EMAX * (i1 / (NT - 1)) * (i1 / (NT - 1));
      for (let i = 0; i < i0; i++) {
        const E = E0 + EMAX * (i / (NT - 1)) * (i / (NT - 1));
        tab[i] = max(0.3 * tab[i0], tab[i0] + ((tab[i1] - tab[i0]) * (E - Ea)) / (Eb - Ea));
      }
    } else {
      for (let i = 0; i < NT; i++) tab[i] = P.d * (2 + 1.6 * (E0 + EMAX * (i / (NT - 1)) * (i / (NT - 1))));
    }
  }
  return P;
}

// one half swing: from the saddle line at energy E over the saddle, out on one side and back to
// the line; the energy it lost, or -1 when the ball never comes back
function halfSwing(P, side, E) {
  const d = P.d, b = P.b, xs = P.xs, Us = P.Us, h2 = HS / 2, h6 = HS / 6;
  let x = xs, v = side * sqrt(2 * E);
  for (let st = 0; st < 700; st++) {
    const k1x = v, k1v = x - x * x * x + b - d * v;
    let x2 = x + h2 * k1x, v2 = v + h2 * k1v;
    const k2x = v2, k2v = x2 - x2 * x2 * x2 + b - d * v2;
    x2 = x + h2 * k2x; v2 = v + h2 * k2v;
    const k3x = v2, k3v = x2 - x2 * x2 * x2 + b - d * v2;
    x2 = x + HS * k3x; v2 = v + HS * k3v;
    const k4x = v2, k4v = x2 - x2 * x2 * x2 + b - d * v2;
    const xn = x + h6 * (k1x + 2 * k2x + 2 * k3x + k4x), vn = v + h6 * (k1v + 2 * k2v + 2 * k3v + k4v);
    const En = 0.5 * vn * vn + 0.25 * xn * xn * xn * xn - 0.5 * xn * xn - b * xn - Us;
    if (En < -0.002) return -1;
    if ((xn - xs) * side <= 0) {
      const Eo = 0.5 * v * v + 0.25 * x * x * x * x - 0.5 * x * x - b * x - Us;
      const th = (xs - x) / (xn - x);
      return E - (Eo + th * (En - Eo));
    }
    x = xn; v = vn;
  }
  return -1;
}

// the loss of one half swing from energy E (over the saddle) into the well w
function lossAt(P, w, E) {
  const tab = P.dE[w];
  const u = sqrt(max(0, E - E0) / EMAX) * (NT - 1);
  const i = min(NT - 2, floor(u));
  return tab[i] + (tab[i + 1] - tab[i]) * min(1.5, u - i);
}

// ---- the field --------------------------------------------------------------------------------
function mkField() {
  return { s: new Int8Array(N), c: new Float32Array(N), busy: new Float32Array(N), P: null };
}

function buildRows(F, y0, y1) {
  const P = F.P, d = P.d, b = P.b, xs = P.xs, Us = P.Us, h2 = HS / 2, h6 = HS / 6;
  const Vo = P.V0, Xo = P.X0;
  for (let j = y0; j < y1; j++) {
    const q = j - 63.5;
    for (let i = 0; i < W; i++) {
      const p = i - 31.5;
      let x = Xo + P.xp * p + P.xq * q, v = Vo + P.vp * p + P.vq * q;
      let side = x > xs ? 1 : -1;
      let E = 0.5 * v * v + 0.25 * x * x * x * x - 0.5 * x * x - b * x - Us;
      let Ek = E, n = 0;
      for (let st = 0; st < MAXSTEP; st++) {
        if (E < -0.002) break;
        const k1x = v, k1v = x - x * x * x + b - d * v;
        let x2 = x + h2 * k1x, v2 = v + h2 * k1v;
        const k2x = v2, k2v = x2 - x2 * x2 * x2 + b - d * v2;
        x2 = x + h2 * k2x; v2 = v + h2 * k2v;
        const k3x = v2, k3v = x2 - x2 * x2 * x2 + b - d * v2;
        x2 = x + HS * k3x; v2 = v + HS * k3v;
        const k4x = v2, k4v = x2 - x2 * x2 * x2 + b - d * v2;
        const xn = x + h6 * (k1x + 2 * k2x + 2 * k3x + k4x), vn = v + h6 * (k1v + 2 * k2v + 2 * k3v + k4v);
        const En = 0.5 * vn * vn + 0.25 * xn * xn * xn * xn - 0.5 * xn * xn - b * xn - Us;
        const ns = xn > xs ? 1 : -1;
        if (ns !== side) {
          n++;
          side = ns;
          Ek = E + ((xs - x) / (xn - x)) * (En - E);
        }
        x = xn; v = vn; E = En;
      }
      const w = side > 0 ? 1 : 0, k = j * W + i;
      F.s[k] = w;
      F.c[k] = n + Ek / lossAt(P, w, max(Ek, 0));
    }
  }
}

// how fast the shade changes from LED to LED: where an arm is thinner than about 3 LED the bands
// would only alias, so their contrast is taken down there
function busyPass(F) {
  const c = F.c, bz = F.busy;
  const wr = (v) => v - round(v);
  for (let j = 0; j < H; j++) {
    const jm = j > 0 ? j - 1 : 0, jp = j < H - 1 ? j + 1 : H - 1;
    for (let i = 0; i < W; i++) {
      const im = i > 0 ? i - 1 : 0, ip = i < W - 1 ? i + 1 : W - 1;
      const gx = wr(c[j * W + ip] - c[j * W + im]) / (ip - im);
      const gy = wr(c[jp * W + i] - c[jm * W + i]) / (jp - jm);
      bz[j * W + i] = sstep(0.2, 0.46, sqrt(gx * gx + gy * gy));
    }
  }
}

function initState(kn) {
  const st = { t: 0, hue: -1, kn, fa: mkField(), fb: mkField(), fc: mkField(), rows: 0, credit: 0, since: 0, span: TB, phi1: 0.2, phi2: 0.6, boost: 0 };
  const P = setupBuild(paramsAt(0, kn));
  st.fa.P = P;
  buildRows(st.fa, 0, H);
  busyPass(st.fa);
  st.fb.P = P; st.fb.s.set(st.fa.s); st.fb.c.set(st.fa.c); st.fb.busy.set(st.fa.busy);
  st.fc.P = null;
  return st;
}

// ---- the drifting lobes ----------------------------------------------------------------------
// Thirty-six soft lobes, each with a place, a size and a sign on clocks of its own (periods 9 to 67 s,
// none a multiple of another). Sixteen of them push the phase of the bands, so the light runs faster
// in one part of the arms and slower in the next, ten lift or lower the shade and ten turn the hue
// a little, by about 0.03 of the wheel in a typical lobe and at most 0.09. They are computed on a
// 4 LED grid and spread over the panel by bilinear taps.
const NL = 36, CW = 17, CH = 33;
const LOBE = [];
{
  let a = 0x2f6e2b1;
  const r = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  for (let k = 0; k < NL; k++) {
    LOBE.push({
      kind: k < 16 ? 0 : k < 26 ? 1 : 2,
      cx: 8 + 48 * r(), cy: 10 + 108 * r(), ax: 6 + 14 * r(), ay: 10 + 24 * r(),
      wx: TAU / (13 + 55 * r()), wy: TAU / (17 + 50 * r()), px: TAU * r(), py: TAU * r(),
      sx: 13 + 11 * r(), sy: 20 + 18 * r(),
      ws: TAU / (9 + 36 * r()), ps: TAU * r(), sg: r() < 0.5 ? 1 : -1,
    });
  }
}
const GP = new Float32Array(CW * CH), GB = new Float32Array(CW * CH), GH = new Float32Array(CW * CH);
const EX = new Float32Array(CW), EY = new Float32Array(CH);
function lobesStep(t) {
  GP.fill(0);
  GB.fill(0);
  GH.fill(0);
  for (const L of LOBE) {
    const cx = L.cx + L.ax * sin(L.wx * t + L.px), cy = L.cy + L.ay * sin(L.wy * t + L.py);
    const st = 0.5 + 0.5 * sin(L.ws * t + L.ps), s = L.sg * (st * st * 1.6 - 0.35);
    for (let a = 0; a < CW; a++) { const dx = (4 * a - cx) / L.sx; EX[a] = exp(-0.5 * dx * dx); }
    for (let b = 0; b < CH; b++) { const dy = (4 * b - cy) / L.sy; EY[b] = s * exp(-0.5 * dy * dy); }
    const G = L.kind === 0 ? GP : L.kind === 1 ? GB : GH;
    for (let b = 0; b < CH; b++) {
      const e = EY[b];
      if (abs(e) < 0.004) continue;
      for (let a = 0; a < CW; a++) G[b * CW + a] += e * EX[a];
    }
  }
}
const PSI = new Float32Array(N), BET = new Float32Array(N), HUE = new Float32Array(N);
function spread() {
  for (let j = 0; j < H; j++) {
    const gy = (j + 0.5) / 4, b0 = min(CH - 2, floor(gy)), fy = gy - b0;
    for (let i = 0; i < W; i++) {
      const gx = (i + 0.5) / 4, a0 = min(CW - 2, floor(gx)), fx = gx - a0, o = b0 * CW + a0;
      const w00 = (1 - fx) * (1 - fy), w10 = fx * (1 - fy), w01 = (1 - fx) * fy, w11 = fx * fy;
      const k = j * W + i;
      PSI[k] = GP[o] * w00 + GP[o + 1] * w10 + GP[o + CW] * w01 + GP[o + CW + 1] * w11;
      BET[k] = GB[o] * w00 + GB[o + 1] * w10 + GB[o + CW] * w01 + GB[o + CW + 1] * w11;
      HUE[k] = GH[o] * w00 + GH[o + 1] * w10 + GH[o + CW] * w01 + GH[o + CW + 1] * w11;
    }
  }
}

// ---- the update -------------------------------------------------------------------------------
export function setup(params) {
  params.st = null;
}

export function update(dt, input, params) {
  const kv = (input && input.knobValues) || OPEN;
  const kn = knobs(kv);
  if (!params.st) params.st = initState(kn);
  const st = params.st;
  st.kn = kn;
  if (abs(kn.hue - palHue) > 0.0005) buildPalette(kn.hue);
  const h = cl(dt || 0, 0, 0.1);
  st.t += h;
  st.since += h;
  const t = st.t;
  // the two band phases, each a rate with its own wobble, integrated
  const r1 = 0.26 * (1 + 0.32 * sin((TAU * t) / 31.7 + PH.f1) + 0.18 * sin((TAU * t) / 53.9 + PH.f2));
  const r2 = 0.15 * (1 + 0.3 * sin((TAU * t) / 23.9 + PH.f3) + 0.2 * sin((TAU * t) / 67.1 + PH.f4));
  st.phi1 += r1 * h;
  st.phi2 += r2 * h;
  lobesStep(t);
  // build the next field in row slices; faster while the knobs are away from the shown field
  const tg = paramsAt(t, kn), sh = st.fb.P;
  const away = abs(log(tg.d / sh.d)) * 1.5 + abs(tg.b - sh.b) * 5 + abs(log(tg.z / sh.z)) * 2.5;
  st.boost += (cl(away * 9, 0, 2) - st.boost) * (1 - exp(-h / 0.15));
  st.credit += (h / TB) * (1 + st.boost) * H;
  let todo = floor(st.credit);
  st.credit -= todo;
  while (todo > 0) {
    const F = st.fc;
    if (!F.P) F.P = setupBuild(paramsAt(t, kn));
    const n = min(todo, H - st.rows);
    buildRows(F, st.rows, st.rows + n);
    st.rows += n;
    todo -= n;
    if (st.rows >= H) {
      busyPass(F);
      // the finished build becomes the newest, the newest the older one, and the older one's
      // storage is the next to fill
      const old = st.fa;
      st.fa = st.fb;
      st.fb = F;
      st.fc = old;
      st.fc.P = null;
      st.rows = 0;
      st.span = max(0.08, st.since);
      st.since = 0;
    }
  }
}

// ---- drawing ----------------------------------------------------------------------------------
const OR = new Float32Array(N), OG = new Float32Array(N), OB = new Float32Array(N);

export function draw(display, params) {
  if (!params.st) update(0, { knobValues: OPEN }, params);
  const st = params.st;
  if (palHue < 0) buildPalette(st.kn ? st.kn.hue : 0);
  const A = st.fa, B = st.fb;
  const al = cl(st.since / st.span, 0, 1), al0 = 1 - al;
  const p1 = st.phi1, p2 = st.phi2;
  const sa = A.s, sb = B.s, ca = A.c, cb = B.c, ba = A.busy, bb = B.busy;
  spread();
  for (let k = 0; k < N; k++) {
    const ps = PSI[k], bt = 0.14 * BET[k];
    // the hue of this LED: a position between two of the seven ramps
    const hp = cl(3 + (0.033 * HUE[k]) / HSTEP, 0, NH - 1.001), h0 = floor(hp), hf = hp - h0;
    // older field
    let u1 = ca[k] + p1 + 0.9 * ps; u1 -= floor(u1);
    let u2 = 2 * ca[k] + p2 - 0.5 * ps; u2 -= floor(u2);
    let a = ba[k];
    let g = 0.2 + bt + (0.5 * RID1[(u1 * 256) | 0] + 0.3 * RID2[(u2 * 256) | 0]) * (1 - 0.9 * a) + 0.2 * a;
    let ii = ((cl(g, 0, 1) * 255) | 0) * 3;
    let wa = sa[k];
    let Ra = RAMP[h0][wa], Rb = RAMP[h0 + 1][wa];
    const r0 = Ra[ii] + (Rb[ii] - Ra[ii]) * hf, g0 = Ra[ii + 1] + (Rb[ii + 1] - Ra[ii + 1]) * hf, b0 = Ra[ii + 2] + (Rb[ii + 2] - Ra[ii + 2]) * hf;
    // newer field
    u1 = cb[k] + p1 + 0.9 * ps; u1 -= floor(u1);
    u2 = 2 * cb[k] + p2 - 0.5 * ps; u2 -= floor(u2);
    a = bb[k];
    g = 0.2 + bt + (0.5 * RID1[(u1 * 256) | 0] + 0.3 * RID2[(u2 * 256) | 0]) * (1 - 0.9 * a) + 0.2 * a;
    ii = ((cl(g, 0, 1) * 255) | 0) * 3;
    wa = sb[k];
    Ra = RAMP[h0][wa]; Rb = RAMP[h0 + 1][wa];
    const r1 = Ra[ii] + (Rb[ii] - Ra[ii]) * hf, g1 = Ra[ii + 1] + (Rb[ii + 1] - Ra[ii + 1]) * hf, b1 = Ra[ii + 2] + (Rb[ii + 2] - Ra[ii + 2]) * hf;
    OR[k] = r0 * al0 + r1 * al; OG[k] = g0 * al0 + g1 * al; OB[k] = b0 * al0 + b1 * al;
  }
  // the cores of the two stable points
  const t = st.t;
  for (let w = 0; w < 2; w++) {
    const pulse = w ? 0.85 + 0.15 * sin((TAU * t) / 5.3 + 0.8) : 0.85 + 0.15 * sin((TAU * t) / 7.9 + 2.9);
    const c0 = locate(A.P, w), c1 = locate(B.P, w);
    const cx = mix(c0[0], c1[0], al), cy = mix(c0[1], c1[1], al);
    const co = CORE[w];
    const x0 = max(0, floor(cx - 6)), x1 = min(W - 1, floor(cx + 6)), y0 = max(0, floor(cy - 6)), y1 = min(H - 1, floor(cy + 6));
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const dx = x - cx, dy = y - cy, r2 = dx * dx + dy * dy;
        const k = clamp01(pulse * (1.0 * exp(-r2 / (2 * 1.0 * 1.0)) + 0.34 * exp(-r2 / (2 * 3.0 * 3.0))));
        const i = y * W + x;
        OR[i] = mix(OR[i], co[0], k); OG[i] = mix(OG[i], co[1], k); OB[i] = mix(OB[i], co[2], k);
      }
  }
  for (let i = 0; i < N; i++) display.setPixel(i % W, (i / W) | 0, cl(OR[i], 0, 255) | 0, cl(OG[i], 0, 255) | 0, cl(OB[i], 0, 255) | 0);
}

// the LED a stable point of build P falls on
function locate(P, w) {
  const x = (w ? P.xr : P.xl) - P.X0, v = 0 - P.V0;
  const det = P.vp * P.xq - P.vq * P.xp;
  const p = (v * P.xq - P.vq * x) / det, q = (P.vp * x - P.xp * v) / det;
  return [p + 31.5, q + 63.5];
}
