// ===== Patternflow pattern =====
// Title:   Photon Lanes
// Family:  photonstats
// Idea:    Three lanes of light scroll down the panel, thermal, laser and a single emitter, each with haze and the clicks of two detectors; a soft lens joins every pair of clicks that land together, and under each lane the delay histogram built from those pairs grows a peak, stays flat or digs a hole.
// Author:  patternflow-lab
// Date:    2026-11-29
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: intensity interferometry (Robert Hanbury Brown and Richard Twiss, 1956, from memory), the quantum theory of optical coherence and g2 (Roy Glauber, 1963, from memory), photon antibunching in resonance fluorescence (Jeff Kimble, Mario Dagenais and Leonard Mandel, 1977, from memory), the Ornstein-Uhlenbeck process (1930, from memory) for chaotic light and a renewal process for the emitter, original drawing, pattern round 284
// Round:   284
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Rate=0.5..3, Coherence=-1..1, Window=0.02..0.1
//
// Knob 1: Hue. Turns all three lights once round the wheel about the grey axis, so the sum of the channels stays put: amber, blue-white and green from the left at 0 and again at 1.
// Knob 2: Rate. 0.5 to 3, opening at 2. Each detector counts 2.5 K photons a second from the thermal and the laser lane, 1.25 to 7.5, 5 at the opening. The scroll runs 26 (K / 2)^0.35 rows a second, 16 to 30, so the raster holds about 3.3 s at the opening. The emitter is pumped 1.5 K / 2 times as hard as it decays, so it emits 1.9 a second at 0.5, 4.3 at the opening and 5 at 3, and its hole narrows a little as the pump goes up.
// Knob 3: Coherence. -1 to 1, opening at 0. Scales every time the physics owns by c = exp(0.8 K), 0.45 to 2.2. The thermal intensity forgets itself in 0.5 c s, so the bunching peak is a spike at -1 and fills the lane at 1, and the amber bursts shorten or lengthen with it. The emitter's lifetime is 0.14 c s, so its hole goes from two LED wide to the whole lane and its flashes follow.
// Knob 4: Window. 0.02 to 0.1 s, opening at 0.06. The coincidence window and the width of one histogram bin: the lane's 20 columns are 20 bins of this width, so the delay axis runs 0.2 s a side at 0.02 and 1 s a side at 0.1. An A and a B click closer than half of it are joined by a lens, and the lens is as thick, as bowed and as bright as the window is wide, which at the widest is a glow 8 LED tall. Narrow zooms in on the peak and the hole, wide shows them as spikes and joins more clicks.
//
// The model. A beam falls on a 50/50 splitter and two detectors, A and B, count. Each photon goes to A or B with probability one half. The histogram of tB - tA over all pairs, divided by what two unrelated streams of the same rates would give, is g2(tau). Thermal light is a complex Gaussian field z that wanders as an Ornstein-Uhlenbeck process with memory tc, stepped exactly, so the intensity |z|^2 has mean 1 and an exponential spread,
// and photons arrive at the rate r |z|^2. That is bunching: g2 = 1 + exp(-2 |tau| / tc), 2 at zero delay. Laser light has constant intensity and Poisson clicks, g2 = 1. The emitter is a renewal process: after each emission it waits an exponential time for the pump and an exponential time for the decay, so two photons never leave it together and g2 = 1 - exp(-(p + d) tau), 0 at zero delay: antibunching.
// The clicks are drawn one by one at 240 steps a second (a Bernoulli draw a step, close to Poisson while the chance a step is small; the emitter's times are exact), so the picture is the process itself and nothing in it is a loop.
// The histogram is kept in 261 bins of 10 ms, +-1.3 s, and every new click is paired once with the earlier clicks of the other detector. g2 is that histogram over what two unrelated streams with the same counts would give, nA nB dt / T, where nA and nB are the clicks on each detector and T the time they were counted in. The counts are the measured ones, as in a lab, so a thermal lane whose intensity drifted high for ten seconds does not lift the whole curve.
// All the sums forget with exponential weight, 20 s for thermal and laser and 60 s for the emitter, which has fewer pairs, and longer at a low Rate. A change in tc or in the emitter's lifetime cuts them by exp(-3 |d ln|) so the new shape shows in seconds. Window only reads the fine bins in wider or narrower bins (a triangle of half width 1.25 bins, never under 35 ms), so it answers at once. The first update runs 60 s of the process.
// What is drawn for the eye: the haze behind a lane is 1 - exp(-0.9 I) of the lane's light on a faint wash, the laser's turned down, and the emitter's haze is its wave packet, 1.35 exp(-t / 1.4 life), squared and scaled so it flashes and goes dark between, as a glow round the emitter and not across the lane. The beam of each lane wanders sideways by up to about 3 LED as it scrolls, and so does each detector's track,
// by two slow sines of their own plus a nudge for each click, so no two clicks stand on a vertical line. A click is a blob 2 to 4 LED across, its size a fixed hash of its time. A coincidence is a soft S-shaped lens from the A blob to the B blob with a glow round it, leaning one way if A clicked first and the other if B did, and thinned where they crowd.
// The scene fades with age to half at the bottom of the raster. The histogram is shown from 0 to 2.1 with its crest lit, a faint bar at g2 = 1, and a glint on the bin each new pair lands in. The wash under the haze and the histogram zone keeps every corner lit and carries no physics. The time scale is a few hundred times slower than real thermal light, whose coherence time is picoseconds, and the clicks are about ten a second where a lab counts millions.

const W = 64, H = 128;
const { floor, exp, log, sqrt, sin, cos, min, max, abs, round, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sm = (a, b, v) => ((v = cl((v - a) / (b - a), 0, 1)), v * v * (3 - 2 * v));
const mx = (a, b, t) => a + (b - a) * t;

const NL = 3, LX = [0, 22, 44], LWD = 20;      // lane left edges and width
const RH = 86;                                 // rows of the time raster
const HB = 127.7, HHP = 38, GM = 2.1;          // the histogram's floor, its full height, the g2 that reaches it
const DL = 0.01, JB = 130, NB = 2 * JB + 1;    // fine bins of the delay histogram
const HS = 1 / 240, RING = 2048, RMASK = RING - 1;
const KEEP = 6.6, TF = (JB + 0.49) * DL;
const TAUF = [20, 20, 60];                     // forgetting time of each lane's sums
const BASE = [[1.0, 0.5, 0.06], [0.58, 0.72, 0.92], [0.22, 1.0, 0.34]];
const WASH = [0.14, 0.14, 0.21], WASHH = [0.22, 0.22, 0.34];   // under the haze, and in the histogram zone

let gSp = 0, gHas = false;
function gauss() {
  if (gHas) { gHas = false; return gSp; }
  let u, v, s;
  do { u = 2 * Math.random() - 1; v = 2 * Math.random() - 1; s = u * u + v * v; } while (s >= 1 || s === 0);
  const f = sqrt((-2 * log(s)) / s);
  gSp = v * f; gHas = true;
  return u * f;
}
const expo = (mean) => -mean * log(1 - Math.random());

// a queue of click times: oldest first
const QN = 256, QM = QN - 1;
const mkq = () => ({ t: new Float64Array(QN), h: 0, n: 0 });
function qpush(q, t) {
  q.t[(q.h + q.n) & QM] = t;
  if (q.n < QN) q.n++; else q.h = (q.h + 1) & QM;
}
const qget = (q, i) => q.t[(q.h + i) & QM];
function qprune(q, t0) { while (q.n > 0 && q.t[q.h] < t0) { q.h = (q.h + 1) & QM; q.n--; } }
// hashes of a click's own time give it a fixed size and a fixed nudge, so nothing is stored per click
const hsh = (t, k) => { const h = sin(t * 127.1 + 311.7 * k) * 43758.5453; return h - floor(h); };
// each detector's track wanders across its lane with two slow sines of its own, in rad a second
const TW = [[2.3, 3.1], [2.7, 1.9], [3.3, 2.5]];
function clickX(S, L, det, tk) {
  const w = TW[L][det], q = (L * 2 + det) * 2;
  return LX[L] + (det ? 15 : 5) + 1.9 * sin(w * tk + S.tph[q]) + 0.95 * sin(2.63 * w * tk + S.tph[q + 1]) + 1.2 * (hsh(tk, 1) - 0.5);
}

export function setup(params) {
  const S = {
    n: 0, t: 0, acc: 0, first: true, k: null,
    zr: [0, 0, 0], zi: [0, 0, 0], ie: 0, tn: 0,
    ring: [new Float32Array(RING), new Float32Array(RING), new Float32Array(RING)], hs: [0, 1, 0], h2: 0,
    qa: [mkq(), mkq(), mkq()], qb: [mkq(), mkq(), mkq()],
    Hh: [new Float32Array(NB), new Float32Array(NB), new Float32Array(NB)],
    nA: [0, 0, 0], nB: [0, 0, 0], tw: [0, 0, 0],
    gl: new Float32Array(NL * LWD),
    pz: [0, 0, 0], tph: Array.from({ length: 12 }, () => Math.random() * TAU), hph: Array.from({ length: 6 }, () => Math.random() * TAU),
    // derived from the knobs
    v: 24, c: 1, tz: 0.5, life: 0.14, pE: 1, dE: 1, rd: [6, 6, 2], dw: 0.06,
    // drawing
    R: new Float32Array(W * H), G: new Float32Array(W * H), B: new Float32Array(W * H),
    hb: new Float32Array(NL * (RH + 6)), hz: new Float32Array(NL * (RH + 6)), hp: new Float32Array(NL * LWD), gv: new Float32Array(NL * LWD),
    lc: [[0, 0, 0], [0, 0, 0], [0, 0, 0]],
  };
  params.s = S;
}

// everything the knobs set, from the smoothed knob values
function derive(S) {
  const K = S.k;
  const m = K[1] / 2;
  S.v = 26 * Math.pow(m, 0.35);
  S.c = exp(0.8 * K[2]);
  S.tz = 0.5 * S.c;
  S.life = 0.14 * S.c;
  S.dE = 1 / S.life;
  S.pE = 1.5 * m * S.dE;
  const rE = 1 / (1 / S.pE + 1 / S.dE);          // emissions a second
  S.rd[0] = 2.5 * K[1]; S.rd[1] = 2.5 * K[1]; S.rd[2] = rE / 2;
  S.dw = K[3];
}

function photon(S, L, t) {
  const isA = Math.random() < 0.5;
  const mine = isA ? S.qa[L] : S.qb[L], other = isA ? S.qb[L] : S.qa[L];
  const Hh = S.Hh[L], dw = S.dw, gl = S.gl;
  for (let i = other.n - 1; i >= 0; i--) {
    const age = t - qget(other, i);
    if (age > TF) break;
    const tau = isA ? -age : age;                // tB - tA
    Hh[round(tau / DL) + JB] += 1;
    const col = floor(tau / dw + 10);
    if (col >= 0 && col < LWD) { const q = L * LWD + col; gl[q] = min(2.2, gl[q] + 1); }
  }
  if (isA) S.nA[L] += 1; else S.nB[L] += 1;
  qpush(mine, t);
}

function step(S) {
  S.n++;
  const t = S.n * HS, ix = S.n & RMASK;
  // thermal: z is a complex Ornstein-Uhlenbeck process of memory tz, mean |z|^2 = 1
  {
    const rho = exp(-HS / S.tz), sg = sqrt((1 - rho * rho) * 0.5);
    S.zr[0] = rho * S.zr[0] + sg * gauss();
    S.zi[0] = rho * S.zi[0] + sg * gauss();
    const I = S.zr[0] * S.zr[0] + S.zi[0] * S.zi[0];
    S.hs[0] += (I - S.hs[0]) * 0.075;
    S.ring[0][ix] = S.hs[0];
    let x = 2 * S.rd[0] * I * HS;
    while (x > 0) { if (Math.random() < (x < 1 ? x : 1)) photon(S, 0, t - HS * Math.random()); x -= 1; }
  }
  // laser: constant intensity, Poisson clicks
  {
    S.ring[1][ix] = 1;
    let x = 2 * S.rd[1] * HS;
    while (x > 0) { if (Math.random() < (x < 1 ? x : 1)) photon(S, 1, t - HS * Math.random()); x -= 1; }
  }
  // emitter: wait for the pump, wait for the decay, emit; the wave packet fades with the lifetime
  {
    S.ie *= exp(-HS / (1.4 * S.life));
    while (S.tn <= t) {
      const te = S.tn;
      photon(S, 2, te);
      S.ie += 1.35 * exp(-(t - te) / (1.4 * S.life));
      S.tn = te + expo(1 / S.pE) + expo(1 / S.dE);
    }
    S.hs[2] += (S.ie - S.hs[2]) * 0.07;
    S.h2 += (S.hs[2] - S.h2) * 0.12;
    S.ring[2][ix] = S.h2;
  }
  S.t = t;
  for (let L = 0; L < NL; L++) S.tw[L] += HS;
  for (let L = 0; L < NL; L++) { qprune(S.qa[L], t - KEEP); qprune(S.qb[L], t - KEEP); }
}

function advance(S, d) {
  derive(S);
  // a change in the shape of g2 cuts the old sums, so the new shape shows quickly
  const tzv = S.tz, wv = 1 / (S.pE + S.dE);
  for (const [L, val] of [[0, tzv], [2, wv]]) {
    if (S.pz[L] > 0) {
      const f = exp(-3 * abs(log(val / S.pz[L])));
      if (f < 0.9999) { const Hh = S.Hh[L]; for (let j = 0; j < NB; j++) Hh[j] *= f; S.nA[L] *= f; S.nB[L] *= f; S.tw[L] *= f; }
    }
    S.pz[L] = val;
  }
  for (let L = 0; L < NL; L++) {
    const f = exp(-d / (TAUF[L] * cl(2 / S.k[1], 1, 3))), Hh = S.Hh[L];
    for (let j = 0; j < NB; j++) Hh[j] *= f;
    S.nA[L] *= f; S.nB[L] *= f; S.tw[L] *= f;
  }
  const gd = exp(-d / 0.16);
  for (let i = 0; i < NL * LWD; i++) S.gl[i] *= gd;
  S.acc += d;
  while (S.acc >= HS) { step(S); S.acc -= HS; }
}

export function update(dt, input, params) {
  if (!params.s) setup(params);
  const S = params.s, kv = (input && input.knobValues) || [0, 2, 0, 0.06], d = cl(dt || 0, 0, 0.1);
  if (!S.k) S.k = [0, 2, 0, 0.06];
  const al = S.first ? 1 : 1 - exp(-d / 0.35);
  for (let i = 0; i < 4; i++) if (isFinite(kv[i])) S.k[i] += (kv[i] - S.k[i]) * al;
  if (S.first) {
    S.first = false;
    derive(S);
    S.zr[0] = gauss() * 0.7071; S.zi[0] = gauss() * 0.7071;
    S.tn = expo(1 / S.pE) + expo(1 / S.dE);
    // 60 s of the process before the first frame, so the sums and the history are full
    for (let n = 0; n < 1800; n++) advance(S, 1 / 30);
    S.acc = 0;
  }
  advance(S, d);
}

// ---- the picture
// a small gaussian blob added to the buffers
function blob(S, x0, y0, sx, sy, r, g, b, rx, ry) {
  const R = S.R, G = S.G, B = S.B;
  const xa = max(0, floor(x0 - rx)), xb = min(W - 1, floor(x0 + rx)), ya = max(0, floor(y0 - ry)), yb = min(H - 1, floor(y0 + ry));
  const is = -0.5 / (sx * sx), js = -0.5 / (sy * sy);
  for (let y = ya; y <= yb; y++) {
    const dy = y + 0.5 - y0, gy = exp(dy * dy * js);
    if (gy < 0.01) continue;
    for (let x = xa; x <= xb; x++) {
      const dx = x + 0.5 - x0, a = exp(dx * dx * is) * gy;
      if (a < 0.01) continue;
      const i = y * W + x;
      R[i] += r * a; G[i] += g * a; B[i] += b * a;
    }
  }
}

export function draw(display, params) {
  const S = params.s;
  if (!S || !S.k) return;
  const K = S.k, R = S.R, G = S.G, B = S.B;
  const T = S.t + S.acc, v = S.v, dw = S.dw;
  R.fill(0); G.fill(0); B.fill(0);
  // the three lights, turned about the grey axis by Hue
  const ang = K[0] * TAU, cs = cos(ang), sn = sin(ang), kk = (1 - cs) / 3, hh = sn / sqrt(3);
  for (let L = 0; L < NL; L++) {
    const [r0, g0, b0] = BASE[L];
    const o = S.lc[L];
    o[0] = max(0, (cs + kk) * r0 + (kk - hh) * g0 + (kk + hh) * b0);
    o[1] = max(0, (kk + hh) * r0 + (cs + kk) * g0 + (kk - hh) * b0);
    o[2] = max(0, (kk - hh) * r0 + (kk + hh) * g0 + (cs + kk) * b0);
  }
  const NR = RH + 6;
  for (let L = 0; L < NL; L++) {
    const lc = S.lc[L], ring = S.ring[L], x0 = LX[L], hz = S.hz;
    // haze rows from the history of the intensity
    const gain = L === 1 ? 0.42 : 1;
    for (let y = 0; y < NR; y++) {
      const f = (T - (y + 0.5) / v) / HS, i0 = floor(f), a = f - i0;
      let I = (ring[i0 & RMASK] * (1 - a) + ring[(i0 + 1) & RMASK] * a) * gain;
      if (L === 2) I = 1.9 * I * I;     // the emitter's light is a flash, dark between
      const w0 = WASH[L], lit = w0 + 0.62 * (1 - exp(-0.9 * I));
      const bl = sm(RH - 12, RH + 1, y);
      hz[L * NR + y] = mx(w0 + (lit - w0) * (1 - 0.45 * sm(0, RH, y)), WASHH[L], bl);
      S.hb[L * NR + y] = mx(w0, WASHH[L], bl);
    }
    const xa = max(0, x0 - 8), xb = min(W - 1, x0 + LWD + 7), cx0 = x0 + LWD / 2;
    for (let y = 0; y < H; y++) {
      const val = y < NR ? hz[L * NR + y] : WASHH[L], vb = y < NR ? S.hb[L * NR + y] : val;
      // the beam's centre wanders with time as it scrolls, so no band across a lane has a straight, square edge
      const sg2 = 8 + 40 * cl((val - vb) / 0.5, 0, 1);   // a strong flash spreads wide, its tail narrows to a teardrop
      const tr = T - (y + 0.5) / v, sh = y < NR ? (1.7 * sin(1.7 * tr + S.hph[L]) + 1.1 * sin(3.1 * tr + S.hph[L + 3])) * (1 - sm(RH - 12, RH + 1, y)) : 0;
      for (let x = xa; x <= xb; x++) {
        const ax = abs(x + 0.5 - cx0 - sh);
        const lp = (1 - sm(6.8, 10.8, ax)) * 0.7 + 0.3 * (1 - sm(11.5, 16, ax));
        // the emitter's flashes are a glow round the emitter, not a stripe across the lane
        const pr = L === 2 ? 0.2 + 0.8 * exp(-0.5 * ax * ax / sg2) : 1;
        const p = lp * (vb + (val - vb) * pr);
        if (p < 0.003) continue;
        const i = y * W + x;
        R[i] += lc[0] * p; G[i] += lc[1] * p; B[i] += lc[2] * p;
      }
    }
    // the clicks: blobs of 2 to 4 LED on two tracks that wander across the lane
    const cr = mx(lc[0], 1, 0.55), cg = mx(lc[1], 1, 0.55), cb = mx(lc[2], 1, 0.55);
    for (let det = 0; det < 2; det++) {
      const q = det === 0 ? S.qa[L] : S.qb[L];
      for (let i = 0; i < q.n; i++) {
        const tk = qget(q, i), y = (T - tk) * v;
        if (y > RH + 3) continue;
        const fa = 1 - 0.55 * sm(0, RH, y), xj = clickX(S, L, det, tk);
        const sz = 0.82 + 0.88 * Math.pow(hsh(tk, 2), 3), sy = sz * (0.75 + 0.4 * hsh(tk, 3));
        blob(S, xj, y, sz, sy, cr * 1.35 * fa, cg * 1.35 * fa, cb * 1.35 * fa, 2.6 * sz, 2.6 * sy);
        blob(S, xj, y, 2.1 * sz, 2.3 * sy, lc[0] * 0.2 * fa, lc[1] * 0.2 * fa, lc[2] * 0.2 * fa, 5.5 * sz, 6 * sy);
      }
    }
    // the coincidences: an A click and a B click inside the window, joined by a soft S-shaped lens
    const qa = S.qa[L], qb = S.qb[L], half = 0.5 * dw, wv = dw * v;
    const wr = mx(lc[0], 1, 0.65), wg = mx(lc[1], 1, 0.65), wb = mx(lc[2], 1, 0.65);
    let lastY = 999;
    for (let i = 0; i < qa.n; i++) {
      const ta = qget(qa, i);
      if ((T - ta) * v > RH + 3) continue;
      for (let j = qb.n - 1; j >= 0; j--) {
        const tb = qget(qb, j), d = tb - ta;
        if (d > half) continue;
        if (d < -half) break;
        const ya = (T - ta) * v, yb = (T - tb) * v, ym = 0.5 * (ya + yb);
        if (ym > RH + 3) break;
        if (abs(lastY - ym) < 2.2) continue;   // a crowd of coincidences is thinned
        lastY = ym;
        const fa = 1 - 0.55 * sm(0, RH, ym);
        const xa2 = clickX(S, L, 0, ta), xb2 = clickX(S, L, 1, tb);
        const bow = (d < 0 ? -1 : 1) * (1.4 + 1.8 * wv) * (0.7 + 0.6 * hsh(ta, 5));   // the S leans one way if A came first and the other if B did
        const dx = xb2 - xa2, dy = yb - ya, len = sqrt(dx * dx + dy * dy), n = max(8, round(len * 1.3)), ds = len / n;
        const th = 0.45 + 0.55 * wv;
        for (let k = 0; k <= n; k++) {
          const u = k / n, sn2 = sin(PI * u), sg = 0.5 + th * sn2;
          const am = min(0.6, 0.92 * ds / (2.5 * sg)) * fa;
          blob(S, xa2 + u * dx, ya + u * dy + bow * sin(TAU * u), sg, sg, wr * am, wg * am, wb * am, 2.6 * sg, 2.6 * sg);
        }
        // the body of the lens
        const am2 = (0.1 + 0.26 * wv) * fa, sy2 = 0.7 + 0.35 * abs(bow) + 0.7 * wv;
        blob(S, xa2 + 0.5 * dx, ym, 0.3 * abs(dx) + 1.2, sy2, lc[0] * am2, lc[1] * am2, lc[2] * am2, 0.75 * abs(dx) + 3, 3 * sy2 + 2);
      }
    }
    // the histogram under the lane: columns are bins of the window's width
    const Hh = S.Hh[L], gv = S.gv, hp = S.hp, unit = S.tw[L] > 0.5 ? S.nA[L] * S.nB[L] * DL / S.tw[L] : 0;
    for (let c = 0; c < LWD; c++) {
      const tc = (c + 0.5 - LWD / 2) * dw;
      const kh = max(1.25 * dw, 0.035);
      const ja = round((tc - kh) / DL) + JB, jb = round((tc + kh) / DL) + JB;
      let nu = 0, de = 0;
      for (let j = max(0, ja); j <= min(NB - 1, jb); j++) {
        const w = 1 - abs((j - JB) * DL - tc) / kh;
        if (w <= 0) continue;
        nu += w * Hh[j]; de += w * unit;
      }
      gv[L * LWD + c] = de > 1e-6 ? nu / de : 1;
    }
    for (let c = 0; c < LWD; c++) {
      const a = gv[L * LWD + max(0, c - 1)], b = gv[L * LWD + c], d2 = gv[L * LWD + min(LWD - 1, c + 1)];
      hp[L * LWD + c] = cl((0.25 * a + 0.5 * b + 0.25 * d2) / GM, 0, 1.08) * HHP;
    }
    const y1 = HB - HHP / GM;
    const gl = S.gl;
    for (let c = 0; c < LWD; c++) {
      const x = x0 + c, ys = HB - hp[L * LWD + c], g = gl[L * LWD + c];
      for (let y = RH + 2; y < H; y++) {
        const yc = y + 0.5, dp = yc - ys;
        const fill = sm(-0.6, 0.6, dp) * (0.12 + 0.78 * exp(-max(dp, 0) / 9));
        const crest = exp(-0.5 * dp * dp / 1.4) * (0.9 + 0.9 * g);
        const glow = dp < 0 ? 0.3 * exp(dp / 4) : 0;
        const lvl = 0.3 * exp(-0.5 * (yc - y1) * (yc - y1) / 0.8);
        const t = fill + glow, i = y * W + x;
        R[i] += lc[0] * t + cr * crest + mx(lc[0], 1, 0.5) * lvl;
        G[i] += lc[1] * t + cg * crest + mx(lc[1], 1, 0.5) * lvl;
        B[i] += lc[2] * t + cb * crest + mx(lc[2], 1, 0.5) * lvl;
      }
    }
  }
  for (let i = 0, p = W * H; i < p; i++) {
    const r = 1 - exp(-R[i]), g = 1 - exp(-G[i]), b = 1 - exp(-B[i]);
    const x = i % W, y = (i / W) | 0;
    display.setPixel(x, y, (r * 255) | 0, (g * 255) | 0, (b * 255) | 0);
  }
}
