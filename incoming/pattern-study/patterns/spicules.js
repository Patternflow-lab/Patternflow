// ===== Patternflow pattern =====
// Title:   Spicules
// Family:  spicules
// Idea:    Thin jets of plasma shoot up from the bright chromospheric limb at the foot of the panel, climb along ballistic paths, fade and fall back in a forest that never repeats, under a faint red-violet corona with slow pink blooms.
// Author:  patternflow-lab
// Date:    2026-11-29
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: spicules at the solar limb (Angelo Secchi saw them in 1877 and called them a burning prairie, from memory), the slow Type I and fast Type II split (Bart De Pontieu and colleagues, 2007, from memory), original drawing, pattern round 283
// Round:   283
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Activity=0.5..3, Height=-1..1, Lean=-1..1
//
// Knob 1: Hue. Turns the whole picture once round the wheel about the grey axis, so the sum of the three channels stays put: H-alpha crimson and pink with white tips at 0, the same again at 1.
// Knob 2: Activity. 0.5 to 3, opening at 2. How many jets the forest holds standing, 8 + 54 a^1.1 with a = (K - 0.5) / 2.5: 8 at 0.5, 39 at the opening, 62 at 3. The launch rate is the one that would keep that many alive (a jet lives about 4.8 s), pushed up or down by how far the stand is off, so there are no lulls and no floods. The limb and the haze brighten a little with it.
// Knob 3: Height. -1 to 1, opening at 0. The launch speed of every new jet. A Type I jet starts at 22 to 41 LED a second (times 0.72 to 1.2, never over 38) and lives up to 8.4 s, a Type II at 22 to 50 (never over 49) and lives 2.2 to 3.3 s. Over 300 s at the opening the highest Type I reached 80 LED and the highest Type II 111; at -1 they reached 39 and 46. The glow over the limb deepens with it.
// Knob 4: Lean. -1 to 1, opening at 0.06. The tilt of the field the jets follow, 0.18 K horizontal LED for each LED of height on top of the field's own wander of 0.065, so about 15 degrees at the ends, left at -1 and right at 1. The faint rays of the haze lean with it, and the sway about the tilt grows a little with |K|.
//
// The model. Every jet is launched at a point on the limb with a speed v and then moves under one gravity for all of them, height = v t - 0.5 g t^2, g = 9 LED a second squared. A Type I jet climbs, stops and comes back down to the limb, so it lives 2 v / g and peaks at v^2 / 2g;
// it is drawn as a stalk from the limb to its head. A Type II jet is up to twice as fast, drawn thin at 1.7 to 2 LED, and is cut off after 2.2 to 3.3 s because it heats away: a dart with a trail that dims as it climbs, a quarter of them launched a fifth faster than the rest. A launch point is drawn from the network, a slowly drifting
// one-dimensional field of sixteen nodes 6 LED apart that is high in lanes, and a jet is far likelier to start in a lane, so the jets stand in clumps with gaps between them. Each jet leans by the field direction at its place, a smooth function of x that wanders in time, plus the Lean knob, and sways about that at a rate of its own.
// Jets overlap where they are many and their light adds, so a clump is pink where a lone jet is crimson and only the heads are white. Nothing is baked in a loop. The wait to the next launch is five exponential waits in a row over five, so launches are random and not bunched. The first update puts a stand of the wanted size on the limb,
// every jet part way through its life, and runs 20 s more. The network, the limb, the rays and the blooms drift on periods that do not divide.
// What is exact is the ballistic law with one gravity, the split into a slow jet that falls back and a fast one that is cut off, and the launch rule of random times and a density thickened in the lanes. What is drawn for the eye: the compression of time (a real jet lives minutes), the heights, the 1.7 to 2.3 LED widths and tapered tips,
// the colour by heat that is hottest at the head of the youngest and fastest, the flash at a foot that dies in a second, the stand held at a size, the limb band (deep crimson between the lanes, orange-pink along them, a 3 LED pink-white rim, a glow above it) whose lanes are the same field that places the jets, the haze over it with its rays
// (a finer field of sixteen nodes, laid along the lean) and six pink blooms that stand for prominences and for no measured one. A real jet is not a line of one width, and Type II jets in the Sun do not follow a ballistic path; the same law is used for both because it is the simplest one that moves like a jet.

const W = 64, H = 128;
const { floor, ceil, exp, log, sin, cos, sqrt, min, max, abs, pow, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sm = (a, b, v) => ((v = cl((v - a) / (b - a), 0, 1)), v * v * (3 - 2 * v));
const mx = (a, b, t) => a + (b - a) * t;
const rnd = (a, b) => a + (b - a) * Math.random();

const DT = 1 / 30;       // model step
const G = 9;             // one gravity for every jet, LED a second squared
const LB = 108;          // the limb at the middle of the panel
const NN = 16, NSP = 6;  // network nodes, their spacing in LED
const RN = 16, RSP = 6;  // the finer field of the haze rays
const NBL = 6;           // blooms
const GLN = 640;         // the glow table
const NRN = 320;         // the network laid out beyond the panel's sides, for the faint rays of the haze

// colour by heat, as the colour one jet gives at full strength; jets add their optical depth and the sum is taken through exp
const PAL = [[0.2, 0.4, 0.04, 0.12], [0.45, 0.8, 0.1, 0.22], [0.65, 1.0, 0.34, 0.47], [0.85, 1.0, 0.58, 0.68], [1.05, 1.0, 0.8, 0.86], [1.25, 1.0, 0.93, 0.95], [1.5, 1.0, 0.99, 0.99]];
const NQ = 64, QMAX = 1.5, LQ = NQ - 1, LUT = new Float32Array(NQ * 3);
for (let i = 0; i < NQ; i++) {
  const q = (i / (NQ - 1)) * QMAX;
  let c;
  if (q <= PAL[0][0]) c = [PAL[0][1] * q / PAL[0][0], PAL[0][2] * q / PAL[0][0], PAL[0][3] * q / PAL[0][0]];
  else {
    let k = 1;
    while (k < PAL.length - 1 && q > PAL[k][0]) k++;
    const f = (q - PAL[k - 1][0]) / (PAL[k][0] - PAL[k - 1][0]);
    c = [mx(PAL[k - 1][1], PAL[k][1], f), mx(PAL[k - 1][2], PAL[k][2], f), mx(PAL[k - 1][3], PAL[k][3], f)];
  }
  for (let j = 0; j < 3; j++) LUT[i * 3 + j] = -log(1 - min(c[j], 0.985));
}
// the cross-section of a jet, as a share of its width: a core and a faint halo
const NP = 96, PR = new Float32Array(NP);
for (let i = 0; i < NP; i++) {
  const xr = (i + 0.5) / 40;
  PR[i] = 0.96 * exp(-2.77 * xr * xr) + 0.04 * exp(-2.77 * xr * xr / 3.6);
}

export function setup(params) {
  const S = {
    t: 0, acc: 0, first: true, k: null, nl: erl(), ph: [rnd(0, TAU), rnd(0, TAU), rnd(0, TAU), rnd(0, TAU), rnd(0, TAU), rnd(0, TAU)],
    jets: [], nw: [], nv: new Float32Array(NN), rw: [], rv: new Float32Array(RN), mw: [], blooms: [],
    N: new Float32Array(W), lane: new Float32Array(W), yl: new Float32Array(W), ls: new Float32Array(W), NR: new Float32Array(NRN),
    J: new Float32Array(W * H * 3), gl: new Float32Array(GLN), glsh: 0, sxA: new Float32Array(6 * W), cxA: new Float32Array(6 * W), syA: new Float32Array(6), cyA: new Float32Array(6),
  };
  for (let i = 0; i < NN; i++) S.nw.push([TAU / rnd(24, 70), rnd(0, TAU), TAU / rnd(24, 70) / 1.37, rnd(0, TAU)]);
  for (let i = 0; i < RN; i++) S.rw.push([TAU / rnd(22, 60), rnd(0, TAU), TAU / rnd(22, 60) / 1.37, rnd(0, TAU)]);
  // the mottle of the limb band: plane waves at random angles that slide at rates that do not divide
  for (let i = 0; i < 6; i++) S.mw.push({ kx: rnd(0.15, 0.7) * (Math.random() < 0.5 ? -1 : 1), ky: rnd(0.15, 0.7) * (Math.random() < 0.5 ? -1 : 1), sp: rnd(0.07, 0.25) * (Math.random() < 0.5 ? -1 : 1), ph: rnd(0, TAU), a: rnd(0.6, 1) });
  let am = 0;
  for (const w of S.mw) am += w.a;
  for (const w of S.mw) w.a /= am;
  for (let i = 0; i < NBL; i++) S.blooms.push(newBloom(0, true));
  params.s = S;
}

function newBloom(t, aged) {
  const T = rnd(20, 48);
  return { x: rnd(4, 60), y: rnd(6, 80), rx: rnd(7, 12), ry: rnd(12, 22), amp: rnd(0.6, 1), T, t0: aged ? t - rnd(0, T) : t + rnd(0, 8), vx: rnd(-0.12, 0.12), vy: rnd(-0.12, 0.06) };
}

// the wait to the next launch, in units of the mean wait: five exponentials in a row over five, so launches are random but not bunched
function erl() {
  let a = 0;
  for (let i = 0; i < 5; i++) a -= log(1 - Math.random());
  return a / 5;
}

function netTick(S, t) {
  for (let i = 0; i < NN; i++) {
    const w = S.nw[i];
    S.nv[i] = 0.5 + 0.5 * (0.62 * sin(w[0] * t + w[1]) + 0.38 * sin(w[2] * t + w[3]));
  }
  for (let i = 0; i < RN; i++) {
    const w = S.rw[i];
    S.rv[i] = 0.5 + 0.5 * (0.62 * sin(w[0] * t + w[1]) + 0.38 * sin(w[2] * t + w[3]));
  }
}
// the fine field: nodes RSP apart, wrapping, creeping right at 0.07 LED a second
function rayAt(S, x) {
  const f = (x + 0.07 * S.t) / RSP, i0 = floor(f), a = sm(0, 1, f - i0);
  const j0 = ((i0 % RN) + RN) % RN, j1 = (j0 + 1) % RN;
  return mx(S.rv[j0], S.rv[j1], a);
}
// the network at x: nodes NSP apart, wrapping, the whole lattice creeping right at 0.1 LED a second
function netAt(S, x) {
  const f = (x + 0.1 * S.t) / NSP, i0 = floor(f), a = sm(0, 1, f - i0);
  const j0 = ((i0 % NN) + NN) % NN, j1 = (j0 + 1) % NN;
  return mx(S.nv[j0], S.nv[j1], a);
}
const laneOf = (n) => sm(0.3, 0.7, n);

function leanAt(S, x, t, k4) {
  return 0.18 * k4 + 0.04 * sin(0.052 * x + 0.021 * t + S.ph[0]) + 0.025 * sin(0.11 * x - 0.034 * t + S.ph[1]);
}

function launch(S) {
  if (S.jets.length >= 300) return;
  const K = S.k, t = S.t;
  // a point drawn by the network: jets stand in clumps along the lanes and the gaps between lanes stay thin
  let x = 0;
  for (let tr = 0; tr < 12; tr++) {
    x = rnd(0.5, W - 0.5);
    if (Math.random() < 0.2 + 0.8 * laneOf(netAt(S, x))) break;
  }
  const s3 = pow(cl((K[2] + 1) / 2, 0, 1), 0.7);
  const two = Math.random() < 0.38;
  let v, T, w0;
  if (two) {
    v = min(49, mx(22, 50, s3) * rnd(0.85, 1.1) * (Math.random() < 0.25 ? 1.2 : 1));
    T = min(rnd(2.2, 3.3), 0.9 * v / G);
    w0 = rnd(1.7, 2.0);
  } else {
    v = min(38, mx(22, 41, s3) * rnd(0.72, 1.2));
    T = 2 * v / G;
    w0 = rnd(1.9, 2.3);
  }
  S.jets.push({ x0: x, two, t0: t, T, v, w0, dev: rnd(-0.05, 0.05), sw: rnd(0.012, 0.03), om: rnd(0.5, 1.7), ph: rnd(0, TAU), ht: rnd(0.8, 1), am: rnd(0.55, 1) });
}

// how many jets the Activity knob wants standing
const standing = (K1) => 8 + 54 * pow(cl((K1 - 0.5) / 2.5, 0, 1), 1.1);

function stepSim(S) {
  S.t += DT;
  const t = S.t, K = S.k;
  netTick(S, t);
  const J = S.jets;
  for (let i = J.length - 1; i >= 0; i--) if (t - J[i].t0 >= J[i].T) { J[i] = J[J.length - 1]; J.pop(); }
  // the stand is held near its wanted size: the launch rate is the one that would keep it there (a jet lives 4.8 s on average)
  // and is pushed up or down by how far the stand is off, so there are no lulls and no floods
  const nt = standing(K[1]) * (1 + 0.08 * sin(0.113 * t + S.ph[2]) + 0.05 * sin(0.047 * t + S.ph[3]));
  S.nl -= (nt / 4.8) * cl(pow(nt / max(J.length, 1), 1.4), 0.35, 3) * DT;
  while (S.nl <= 0) { S.nl += erl(); launch(S); }
  for (let i = 0; i < NBL; i++) if (t > S.blooms[i].t0 + S.blooms[i].T) S.blooms[i] = newBloom(t, false);
}

export function update(dt, input, params) {
  if (!params.s) setup(params);
  const S = params.s, kv = (input && input.knobValues) || [0, 2, 0, 0.06], d = cl(dt || 0, 0, 0.1);
  if (!S.k) S.k = [0, 2, 0, 0.06];
  const al = S.first ? 1 : 1 - exp(-d / 0.5);
  for (let i = 0; i < 4; i++) if (isFinite(kv[i])) S.k[i] += (kv[i] - S.k[i]) * al;
  if (S.first) {
    S.first = false;
    // a stand of the wanted size at once, every jet part way through its life, then 20 s more
    const n0 = floor(standing(S.k[1]));
    for (let n = 0; n < n0; n++) {
      launch(S);
      const j = S.jets[S.jets.length - 1];
      j.t0 -= rnd(0, 0.95 * j.T);
    }
    for (let n = 0; n < 600; n++) stepSim(S);
    S.acc = 0;
  }
  S.acc += d;
  while (S.acc >= DT) { stepSim(S); S.acc -= DT; }
}

// ---- the picture
function drawJet(S, j, t, k4) {
  const a = t - j.t0;
  if (a < 0) return;
  const u = a / j.T;
  if (u >= 1) return;
  const vel = j.v - G * a, h = j.v * a - 0.5 * G * a * a;
  if (h < 0.6) return;
  const two = j.two, J = S.J;
  let env, w, Lt = 0, hot;
  if (two) {
    env = sm(0, 0.12, a) * (1 - sm(0.55, 1, u));
    w = j.w0 * (0.92 + 0.08 * (1 - u));
    Lt = min(28, 9 + 0.28 * h);
    hot = j.ht * (1 - 0.55 * u);
  } else {
    env = sm(0, 0.4, a) * (1 - sm(0.82, 1, u));
    w = j.w0;
    hot = j.ht * (0.3 + 0.7 * cl(vel / j.v, 0, 1));
  }
  hot *= sm(3, 16, h);   // a jet only a few LED tall is not hot yet
  if (env <= 0.01) return;
  const lean = leanAt(S, j.x0, t, k4) + j.dev + j.sw * (1 + 0.5 * abs(k4)) * sin(j.om * t + j.ph);
  const hl = sqrt(1 + lean * lean);
  const yb = S.yl[cl(floor(j.x0), 0, W - 1)] + 1.5;
  const yTop = yb - h;
  // the foot: the limb flashes round a launch and the flash dies in a second, strongest for the fast ones
  {
    const fa = exp(-a / 0.7) * sm(0, 0.1, a) * (two ? 0.9 : 0.5), fr = two ? 5 : 6, fi = floor(0.55 * LQ + 0.5) * 3;
    for (let y = max(0, floor(yb - 4)); y <= min(H - 1, floor(yb + 4)); y++) {
      const ey = (y + 0.5 - yb) / 3;
      for (let px = max(0, floor(j.x0 - fr * 1.5)); px <= min(W - 1, floor(j.x0 + fr * 1.5)); px++) {
        const ex = (px + 0.5 - j.x0) / fr, g = fa * exp(-1.4 * (ex * ex + ey * ey));
        if (g < 0.01) continue;
        const i = (y * W + px) * 3;
        J[i] += LUT[fi] * g; J[i + 1] += LUT[fi + 1] * g; J[i + 2] += LUT[fi + 2] * g;
      }
    }
  }
  for (let y = max(0, floor(yTop)); y <= min(H - 1, floor(yb)); y++) {
    const cov = cl(min(h, yb - y) - max(0, yb - y - 1), 0, 1);
    if (cov <= 0) continue;
    const s = cl(yb - y - 0.5, 0, h), f = s / h, hd = h - s;
    const ww = max(1.7, w * (1 - 0.4 * pow(f, 1.3))) * (0.82 + 0.18 * sm(0, 3, hd)) * hl;
    const xc = j.x0 + lean * s;
    let q, al;
    if (two) {
      const tr = exp(-hd / Lt);
      al = 0.3 + 0.7 * tr;
      q = 0.56 + 0.85 * hot * tr + 0.06 * exp(-s / 4);
    } else {
      const hg = exp(-(hd / 2.8) * (hd / 2.8));
      al = (0.54 + 0.16 * exp(-s / 9)) * (1 + 0.55 * hot * hg);
      q = 0.54 + 0.07 * f + 0.06 * exp(-s / 4) + 0.9 * hot * hg;
    }
    al *= env * cov * (0.45 + 0.55 * j.am);
    q += 0.14 * (j.am - 0.8);
    const qi = cl(floor((q / QMAX) * (NQ - 1) + 0.5), 0, NQ - 1) * 3;
    const lr = LUT[qi] * al, lg = LUT[qi + 1] * al, lb = LUT[qi + 2] * al;
    const x0 = floor(xc - 2.4 * ww), x1 = floor(xc + 2.4 * ww), row = y * W;
    for (let px = max(0, x0); px <= min(W - 1, x1); px++) {
      const idx = floor((abs(px + 0.5 - xc) / ww) * 40);
      if (idx >= NP) continue;
      const p = PR[idx], i = (row + px) * 3;
      J[i] += lr * p; J[i + 1] += lg * p; J[i + 2] += lb * p;
    }
  }
}

export function draw(display, params) {
  const S = params.s;
  if (!S || !S.k) return;
  const t = S.t, K = S.k, k4 = K[3];
  const J = S.J;
  J.fill(0);
  const N = S.N, lane = S.lane, yl = S.yl, NR = S.NR, ls = S.ls;
  for (let x = 0; x < W; x++) {
    N[x] = netAt(S, x + 0.5);
    lane[x] = laneOf(N[x]);
    const u = (x - 31.5) / 32;
    yl[x] = LB + 3 * u * u + 0.8 * sin(0.17 * x + 0.031 * t + S.ph[4]) + 0.5 * sin(0.071 * x - 0.019 * t + S.ph[5]);
    ls[x] = leanAt(S, x + 0.5, t, k4);
  }
  for (let i = 0; i < NRN; i++) NR[i] = sm(0.1, 0.9, rayAt(S, i * 0.5 - 64));
  for (const j of S.jets) drawJet(S, j, t, k4);
  const act = cl((K[1] - 0.5) / 2.5, 0, 1), s3 = cl((K[2] + 1) / 2, 0, 1), sh = 13 + 20 * s3, rimA = 0.88 + 0.1 * act, hzA = 1.1 + 0.08 * act;
  // the glow above the limb by depth, a table in quarter LED steps
  if (S.glsh !== sh) {
    S.glsh = sh;
    for (let i = 0; i < GLN; i++) S.gl[i] = exp(-i / 4 / sh);
  }
  const gtab = S.gl;
  // the mottle of the limb band: six plane waves, split into x and y parts so no sine is taken per LED
  const mw = S.mw, sxA = S.sxA, cxA = S.cxA;
  for (let q = 0; q < 6; q++) {
    const ph = mw[q].sp * t + mw[q].ph;
    for (let x = 0; x < W; x++) { const a = mw[q].kx * x + ph; sxA[q * W + x] = sin(a); cxA[q * W + x] = cos(a); }
  }
  const bl = [];
  for (const b of S.blooms) {
    const u = (t - b.t0) / b.T;
    if (u <= 0 || u >= 1) continue;
    const e = sin(PI * u);
    bl.push({ cx: b.x + b.vx * (t - b.t0), cy: b.y + b.vy * (t - b.t0), rx: b.rx, ry: b.ry, a: b.amp * e * e, ey2: 0 });
  }
  const ang = K[0] * TAU, c = cos(ang), s = sin(ang), kk = (1 - c) / 3, hh = s / sqrt(3);
  const m00 = c + kk, m01 = kk - hh, m02 = kk + hh, m10 = kk + hh, m12 = kk - hh, m20 = kk - hh, m21 = kk + hh;
  const syA = S.syA, cyA = S.cyA;
  for (let y = 0; y < H; y++) {
    if (y >= LB - 8) for (let q = 0; q < 6; q++) { const a = mw[q].ky * y; syA[q] = sin(a); cyA[q] = cos(a); }
    const act2 = [];
    for (const b of bl) { const ey = (y + 0.5 - b.cy) / b.ry; if (abs(ey) < 2.45) { b.ey2 = ey * ey; act2.push(b); } }
    for (let x = 0; x < W; x++) {
      const d = y + 0.5 - yl[x], ln = lane[x];
      // the haze: deep red-violet, with faint rays that lean with the field, brighter toward the limb and over a network lane
      const gl = d < 0 ? gtab[min(GLN - 1, floor(-d * 4))] : 1;
      const xr = x + 0.5 - ls[x] * (yl[x] - y - 0.5);
      const hz = (0.78 + 0.3 * NR[cl(floor((xr + 64) * 2), 0, NRN - 1)] * (0.6 + 0.4 * gl)) * hzA;
      const gm = gl * (0.55 + 0.45 * ln);
      let br = 0.3 * hz + 0.46 * gm, bg = 0.027 * hz + 0.055 * gm, bb = 0.125 * hz + 0.14 * gm;
      for (let q = 0; q < act2.length; q++) {
        const b = act2[q], ex = (x + 0.5 - b.cx) / b.rx, r2 = ex * ex + b.ey2;
        if (r2 > 6) continue;
        const g = b.a * exp(-1.5 * r2);
        br = 1 - (1 - br) * (1 - 0.2 * g); bg = 1 - (1 - bg) * (1 - 0.035 * g); bb = 1 - (1 - bb) * (1 - 0.11 * g);
      }
      if (d > -3) {
        // the limb band: the chromosphere seen edge on
        const m = sm(-1.2, 1.6, d);
        let mot = 0;
        for (let q = 0; q < 6; q++) mot += mw[q].a * (sxA[q * W + x] * cyA[q] + cxA[q * W + x] * syA[q]);
        const deep = exp(-max(d, 0) / 12);
        // deep crimson between the lanes, orange-pink along them, a little darker toward the foot of the panel
        const body = (1.0 + 0.3 * mot) * (0.9 - 0.2 * cl(d / 22, 0, 1));
        const tl = cl(ln * (0.4 + 0.6 * deep) * (0.8 + 0.4 * mot), 0, 1);
        const dr = mx(0.58 * body, 1.0, tl), dg = mx(0.04 * body, 0.5, tl), db = mx(0.15 * body, 0.45, tl);
        br = mx(br, dr, m); bg = mx(bg, dg, m); bb = mx(bb, db, m);
        // the rim, 3 LED thick and hot pink-white
        const rim = sm(-0.4, 0.8, d) * (1 - sm(2.2, 3.6, d)) * rimA * (0.8 + 0.2 * ln);
        br = 1 - (1 - br) * (1 - rim); bg = 1 - (1 - bg) * (1 - 0.62 * rim); bb = 1 - (1 - bb) * (1 - 0.72 * rim);
      }
      const i = (y * W + x) * 3, jr = J[i], jg = J[i + 1], jb = J[i + 2];
      let r0 = br, g0 = bg, b0 = bb;
      if (jr + jg + jb > 0) { r0 = 1 - (1 - br) * exp(-jr); g0 = 1 - (1 - bg) * exp(-jg); b0 = 1 - (1 - bb) * exp(-jb); }
      let R = m00 * r0 + m01 * g0 + m02 * b0, G2 = m10 * r0 + m00 * g0 + m12 * b0, B = m20 * r0 + m21 * g0 + m00 * b0;
      R = R < 0 ? 0 : R > 1 ? 1 : R; G2 = G2 < 0 ? 0 : G2 > 1 ? 1 : G2; B = B < 0 ? 0 : B > 1 ? 1 : B;
      display.setPixel(x, y, (R * 255) | 0, (G2 * 255) | 0, (B * 255) | 0);
    }
  }
}
