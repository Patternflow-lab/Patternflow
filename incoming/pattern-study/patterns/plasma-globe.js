// ===== Patternflow pattern =====
// Title:   Plasma Globe
// Family:  plasmaglobe
// Idea:    The inside of a plasma globe close up: a white-hot electrode ball at the middle of the panel sends thin jagged discharge filaments out through violet haze, they fork, flicker and re-route every few tenths of a second, and where fingers touch the glass most of them bend over and merge into one thick bright bundle ending in a glowing pad.
// Author:  patternflow-lab
// Date:    2026-12-03
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the plasma globe or Tesla globe (Nikola Tesla's high-frequency discharge tubes of the 1890s, the toy by Bill Parker, 1971, from memory); the streamer picture after Townsend and Meek's streamer theory of breakdown (about 1940, from memory); the rendering is original
// Round:   331
// ===============================
// @matrix 64x128
// @knobs Fingers=1..4, Forks=0..1, Pressure=0..1, Gas=0..1
//
// Knob 1: Fingers. 1 to 4, opening at 1. How many fingers touch the glass: at 1 one bundle of filaments runs to one glowing pad, at 2 there are two bundles on opposite sides, at 4 four, and between whole numbers the next pad fades in while its pull on the filaments grows from nothing to full; a quarter of the filaments stay free at every setting.
// Knob 2: Forks. 0 to 1, opening at 1. How often a filament branches: at 0 every filament is a bare wire, at 0.5 two or three side branches hang off each, and at 1 five, each with up to two twigs of its own.
// Knob 3: Pressure. 0 to 1, opening at 0. The gas pressure: at 0 there are 6 fat, slow, hazy filaments with a wide soft halo and a lot of haze, and at 1 there are 38 hair-thin ones that re-route every 0.15 to 0.45 s, with little haze and fewer, shorter branches.
// Knob 4: Gas. 0 to 1, opening at 0.06. The colour of the gas: argon violet-pink at 0, xenon blue and cyan at 0.33, helium pink-white at 0.67, neon orange-red at 1. A plain colour knob, so it does not change the shape.
//
// Every filament is a polyline of about 1.7 LED spacing that starts at the edge of the electrode ball in the
// middle of the panel (x 32, y 64) and ends either at a free point 100 LED away in a random direction or, when
// it is bound to a finger, on that finger's pad. Its sideways offset is a sum of three travelling sines (7.5 LED
// across at Pressure 0, 4 at 1) times a ramp that grows from the ball and, for a bound filament, shrinks back
// to nothing at the pad, so a bundle fans out in the middle and pinches into the pad. A fine kink of up to 1
// LED is added to every vertex from value noise on a clock of its own. A filament lives 0.5 to 1.4 units and a
// unit lasts 1.7 s at Pressure 0 and 0.31 s at 1; when it ends a new one is drawn with a new target, new
// phases and a new set of forks, and the old one fades out over 0.1 s while the new one fades in over 0.09 s.
// Which finger a filament goes to comes from a ticket it carries from birth, so turning Fingers moves them
// at once: the lowest 25 percent of tickets (more when there are few filaments, never fewer than two
// filaments) are free, the rest are shared among the fingers by weight, finger n weighing 1 down to 0 as
// Fingers goes from n+1 to n.
// Forks: each filament has five slots on its main path, each at a fixed place, a fixed side (0.35 to 1.0 rad
// off the path), a length of 9 to 31 LED and its own bend. Slot j shows when Forks passes (j + 0.5) / 5 and
// grows to full length over a sixth of the knob; each shows two twigs of 5 to 14 LED above 0.5.
// Drawing: each vertex splats three Gaussians that add up along the polyline, scaled by the arc length they
// stand for so the ridge has the same height wherever the line kinks: a core of 1.0 LED sigma (0.8 at high
// pressure), white-hot; a mid layer of 2.6 LED (1.6) in the gas colour, on a grid of 2 by 2 LED; and a halo
// on a grid of 4 by 4 LED, blurred 2 to 6 times by a 1 2 1 filter, that carries the glow. The haze is a slow
// moving radial field over the same grid. Colour is added per channel and passed through 1 - exp(-x) with a
// gamma of 0.8, so crossings brighten without going flat white. The electrode is a disc of 4 LED radius with
// a coverage edge and a flicker of a few percent; a pad is a core of 2.6 LED sigma, a glow of 4.5 and 9, and
// three soft rings that travel outwards at 6 LED a second. The fingers sit on the rim of the panel, 26 LED
// from the centre across and 54 up and down, and each wanders on two sines of 41 to 109 s.

const W = 64, H = 128, N = W * H, CX = 32, CY = 64;
const { floor, ceil, exp, sqrt, sin, cos, atan2, min, max, abs, PI, pow } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const sm = (a, b, x) => { const t = cl((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const rnd = () => Math.random();
const F32 = (n) => new Float32Array(n);

function hash(n) {
  n = Math.imul(n ^ (n >>> 15), 0x2c1b3c6d);
  n = Math.imul(n ^ (n >>> 12), 0x297a2d39);
  n ^= n >>> 15;
  return (n >>> 0) / 4294967296;
}
// value noise in -1..1 at vertex k of a filament with seed s, at time tt
function vnoise(s, k, tt) {
  const i = floor(tt), f = tt - i, u = f * f * (3 - 2 * f);
  const b = Math.imul(k, 374761393) + s;
  const a0 = hash(b + Math.imul(i, 668265263)), a1 = hash(b + Math.imul(i + 1, 668265263));
  return (a0 + (a1 - a0) * u) * 2 - 1;
}

// value noise in -1..1 along a filament (x in lattice units) and in time
function vn2(s, x, tt) {
  const i = floor(x), fx = x - i, ux = fx * fx * (3 - 2 * fx);
  const j = floor(tt), ft = tt - j, ut = ft * ft * (3 - 2 * ft);
  const b = Math.imul(i, 374761393) + s, c = Math.imul(i + 1, 374761393) + s;
  const a0 = hash(b + Math.imul(j, 668265263)), a1 = hash(b + Math.imul(j + 1, 668265263));
  const b0 = hash(c + Math.imul(j, 668265263)), b1 = hash(c + Math.imul(j + 1, 668265263));
  const v0 = a0 + (a1 - a0) * ut, v1 = b0 + (b1 - b0) * ut;
  return (v0 + (v1 - v0) * ux) * 2 - 1;
}

// the same with straight runs between lattice points along the line: kinks instead of curves
function vl(s, x, tt) {
  const i = floor(x), fx = x - i;
  const j = floor(tt), ft = tt - j, ut = ft * ft * (3 - 2 * ft);
  const b = Math.imul(i, 374761393) + s, c = Math.imul(i + 1, 374761393) + s;
  const a0 = hash(b + Math.imul(j, 668265263)), a1 = hash(b + Math.imul(j + 1, 668265263));
  const b0 = hash(c + Math.imul(j, 668265263)), b1 = hash(c + Math.imul(j + 1, 668265263));
  const v0 = a0 + (a1 - a0) * ut, v1 = b0 + (b1 - b0) * ut;
  return (v0 + (v1 - v0) * fx) * 2 - 1;
}

const GLN = 256, GLS = GLN / 9;
const G = F32(GLN + 1);
for (let i = 0; i < GLN; i++) G[i] = exp(-0.5 * (i + 0.5) / GLS);

// grids: core on the LED grid, mid on 2 by 2 LED cells, halo on 4 by 4 LED cells
const MW = 32, MH = 64, HW = 16, HH = 32;
const TMN = 1024;
const TM = F32(TMN + 1);
let tmGamma = -1;
function tmSet(g) {
  if (abs(g - tmGamma) < 0.004) return;
  tmGamma = g;
  for (let i = 0; i <= TMN; i++) TM[i] = pow(1 - exp(-i / 256), g);
}
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

const R0 = 3, SP = 1.25, MAXV = 130, HP = 0.4;
const FO = 0.1, FI = 0.09;
const BASE = [-1.2, 1.95, 0.8, -2.3];

// gas colours, each as [core, mid, halo]: argon, xenon, helium, neon
const GAS = [
  [[1.0, 0.82, 1.0], [0.8, 0.18, 1.0], [0.5, 0.1, 0.9]],
  [[0.85, 0.97, 1.0], [0.2, 0.55, 1.0], [0.08, 0.3, 0.9]],
  [[1.0, 0.92, 0.95], [1.0, 0.3, 0.62], [0.8, 0.16, 0.5]],
  [[1.0, 0.78, 0.5], [1.0, 0.3, 0.05], [0.9, 0.14, 0.03]],
];

const ex = F32(64);
const MX = F32(MAXV), MY = F32(MAXV), MWd = F32(MAXV), MI = F32(MAXV);
const FX = F32(48), FY = F32(48), FW = F32(48), FIn = F32(48);
const SX = F32(32), SY = F32(32), SW = F32(32), SI = F32(32);

function rimPoint(th, out, rs) {
  const c = cos(th), s = sin(th);
  let d = 54 * rs;
  if (abs(c) > 1e-3) d = min(d, 26 * rs / abs(c));
  if (abs(s) > 1e-3) d = min(d, 56 * rs / abs(s));
  out[0] = CX + c * d; out[1] = CY + s * d;
}

function newFork(depth) {
  const sgn = rnd() < 0.5 ? -1 : 1;
  const f = {
    th: 0, s0: 0.18 + rnd() * 0.72, side: sgn, dev: 0.35 + rnd() * 0.65,
    len: 14 + rnd() * 30, curv: (rnd() - 0.5) * 0.05, ph: rnd() * TAU, om: (rnd() < 0.5 ? -1 : 1) * (1.2 + rnd() * 1.8),
    subs: null,
  };
  if (depth === 0) {
    f.subs = [];
    for (let s = 0; s < 2; s++) {
      const q = newFork(1);
      q.th = 0.5 + rnd() * 0.45; q.s0 = 0.3 + rnd() * 0.5; q.len = 5 + rnd() * 9;
      f.subs.push(q);
    }
  }
  return f;
}

// which finger a ticket goes to, -1 for none (the free share is the lowest tickets)
function bindOf(u, P) {
  if (u < P.fsh) return -1;
  const q = (u - P.fsh) / (1 - P.fsh) * P.sw;
  let cum = 0;
  for (let n = 0; n < 4; n++) { cum += wts[n]; if (q < cum) return n; }
  return 3;
}

// how active the gas is in the direction th: three slow waves round the ball
function act(P, th) {
  const v = 1 + 0.42 * (0.8 * sin(th + P.sa[0]) + 0.6 * sin(2 * th + P.sa[1]) + 0.4 * sin(3 * th + P.sa[2]));
  return v < 0.4 ? 0.4 : v > 1.6 ? 1.6 : v;
}

function spawn(P) {
  P.sc++;
  const u0 = rnd();
  let ang0 = ((P.sc * 0.381966 + rnd() * 0.06) % 1) * TAU;
  if (bindOf(u0, P) < 0) {
    // a free filament takes the biggest gap among the free ones alive, best of six tries
    let best = -1;
    for (let c = 0; c < 6; c++) {
      const a = rnd() * TAU;
      let dmin = 9;
      for (let i = 0; i < P.fil.length; i++) {
        const o = P.fil[i];
        if (o.dying >= 0 || o.fcur >= 0) continue;
        let d = abs(o.ang - a) % TAU; if (d > PI) d = TAU - d;
        if (d < dmin) dmin = d;
      }
      dmin *= act(P, a);
      if (dmin > best) { best = dmin; ang0 = a; }
    }
  }
  const f = {
    u: u0, ang: ang0, wid: 0.88 + rnd() * 0.3, inten: 0.75 + rnd() * 0.5,
    left: 0.5 + rnd() * 0.9, age: 0, dying: -1, clk: rnd() * 50, jclk: rnd() * 100,
    seed: (rnd() * 1e9) | 0, fcur: -1, blend: 0, reach: 55 + rnd() * 70, fan: ((P.sc * 0.618034 + rnd() * 0.05) % 1 - 0.5) * 3,
    amp: [1 * (0.7 + rnd() * 0.5), 0.55 * (0.7 + rnd() * 0.5), 0.3 * (0.7 + rnd() * 0.5)],
    cyc: [0.7 + rnd() * 0.6, 1.6 + rnd(), 3.2 + rnd() * 1.8],
    ph: [rnd() * TAU, rnd() * TAU, rnd() * TAU],
    om: [(rnd() < 0.5 ? -1 : 1) * (0.9 + rnd() * 0.6), (rnd() < 0.5 ? -1 : 1) * (1.7 + rnd() * 0.8), (rnd() < 0.5 ? -1 : 1) * (2.9 + rnd() * 1.2)],
    forks: [],
  };
  for (let j = 0; j < 6; j++) {
    const k = newFork(0);
    k.th = (j + 0.2 + rnd() * 0.6) / 6 * 0.92;
    f.forks.push(k);
  }
  if (P) { f.fcur = -1; }
  return f;
}

export function setup(params) {
  params.t = 0;
  params.sc = (rnd() * 100) | 0;
  params.fil = [];
  params.core = F32(N);
  params.mid = F32(MW * MH);
  params.halo = F32(HW * HH);
  params.haloA = F32(HW * HH);
  params.haloB = F32(HW * HH);
  params.tmp = F32(HW * HH);
  params.hzf = F32(HW * HH);
  params.nzc = F32(HW * HH);
  params.cr = F32(N); params.cg = F32(N); params.cb = F32(N);
  params.fing = [];
  for (let f = 0; f < 4; f++) {
    params.fing.push({
      p1: rnd() * TAU, p2: rnd() * TAU, p3: rnd() * TAU, p4: rnd() * TAU,
      w1: TAU / (41 + rnd() * 30), w2: TAU / (67 + rnd() * 42), w3: TAU / (17 + rnd() * 9), w4: TAU / (53 + rnd() * 31),
      a1: 0.42 + rnd() * 0.08, a2: 0.26 + rnd() * 0.06, a3: 0.1,
      x: CX, y: CY, w: 0, rp: rnd() * 7,
    });
  }
  params.sa = [rnd() * TAU, rnd() * TAU, rnd() * TAU];
  params.sw3 = [TAU / (31 + rnd() * 25), -TAU / (21 + rnd() * 16), TAU / (14 + rnd() * 10)];
  params.g1 = rnd() * TAU; params.g2 = rnd() * TAU; params.g3 = rnd() * TAU; params.g4 = rnd() * TAU;
  params.nf = 6; params.fsh = 0.37;
  params.k = [1, 1, 0, 0.06];
  params.col = [[1, 1, 1], [1, 1, 1], [1, 1, 1]];
  params.swell = 1; params.flick = 1;
  params.sigC = 1; params.sigM = 2.6; params.hq = 0; params.hg = 1; params.hzA = 0.4; params.hzS = 34;
  params.ampS = 1; params.fqS = 1; params.spS = 1; params.jA = 1; params.rate = 0.6; params.slots = 5; params.lenS = 1;
  params.rimp = [0, 0];
  params.rd2 = F32(N);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const rx = x + 0.5 - CX, ry = (y + 0.5 - CY) * 0.8; params.rd2[y * W + x] = rx * rx + ry * ry; }
  params.first = true;
  // bilinear tables
  const mk = (n, g, cell) => {
    const i0 = new Int16Array(n), i1 = new Int16Array(n), fr = F32(n);
    for (let x = 0; x < n; x++) {
      const gx = (x + 0.5) / cell - 0.5, a = floor(gx);
      i0[x] = cl(a, 0, g - 1); i1[x] = cl(a + 1, 0, g - 1); fr[x] = gx - a;
    }
    return [i0, i1, fr];
  };
  params.tabHx = mk(W, HW, 4); params.tabHy = mk(H, HH, 4);
  params.tabMx = mk(W, MW, 2); params.tabMy = mk(H, MH, 2);
}

function weightsOf(Fv, out) {
  out[0] = 1; out[1] = cl(Fv - 1, 0, 1); out[2] = cl(Fv - 2, 0, 1); out[3] = cl(Fv - 3, 0, 1);
}
const wts = [1, 0, 0, 0];

function step(dt, P) {
  const k = P.k;
  const Fv = cl(k[0], 1, 4), fk = cl(k[1], 0, 1), p = cl(k[2], 0, 1), g = cl(k[3], 0, 1);
  P.t += dt;
  const t = P.t;
  for (let i = 0; i < 3; i++) P.sa[i] += dt * P.sw3[i];

  // pressure-derived constants
  P.ampS = lerp(1, 0.6, p);
  P.fqS = lerp(0.85, 1.5, p);
  P.spS = lerp(0.5, 1.7, p);
  P.jA = lerp(0.9, 1.5, p);
  P.rate = lerp(0.59, 3.2, pow(p, 0.8));
  P.slots = 6 - 4.2 * p;
  P.lenS = lerp(1, 0.5, p);
  P.sigC = lerp(0.76, 0.68, p);
  P.sigM = lerp(1.3, 1.1, p);
  P.hq = 1 - p;
  P.hg = lerp(0.3, 0.14, p);
  P.hzA = lerp(0.1, 0.04, p);
  P.hzS = lerp(30, 24, p);
  P.fk = fk; P.fk0 = p; P.gam = lerp(1.05, 1.4, p);
  P.gc = lerp(1.6, 1.05, p); P.gm = lerp(0.45, 0.3, p); P.gi = lerp(1, 0.62, p);

  // slow clocks: swell, flicker
  P.swell = 1 + 0.1 * sin(t * TAU / 37.3 + P.g1) + 0.07 * sin(t * TAU / 71.9 + P.g2) + 0.06 * sin(t * TAU / 23.1 + P.g3);
  P.flick = 1 + 0.05 * sin(t * 13.1 + P.g3) + 0.03 * sin(t * 29.7 + P.g4);

  // gas colour
  const gs = g * 3, gi = min(2, floor(gs)), gf = sm(0, 1, gs - gi);
  for (let c = 0; c < 3; c++)
    for (let m = 0; m < 3; m++) P.col[c][m] = lerp(GAS[gi][c][m], GAS[gi + 1][c][m], gf);

  const nT = Math.round(8 + 18 * pow(p, 1.1) + (1 + 2 * p) * (sin(t * TAU / 43 + P.g3) + sin(t * TAU / 71 + P.g4)) * 0.6);
  // fingers
  weightsOf(Fv, wts);
  for (let f = 0; f < 4; f++) {
    const F = P.fing[f];
    const th = BASE[f] + F.a1 * sin(F.w1 * t + F.p1) + F.a2 * sin(F.w2 * t + F.p2) + F.a3 * sin(F.w3 * t + F.p3);
    rimPoint(th, P.rimp, 0.78 + 0.22 * sin(F.w4 * t + F.p4));
    F.x = P.rimp[0]; F.y = P.rimp[1]; F.w = wts[f];
    F.rp += dt * 6;
  }
  const sw = wts[0] + wts[1] + wts[2] + wts[3];
  P.sw = sw;
  P.fsh = 1 - min(0.75, (3 + 1.5 * p) * sw / nT);

  // pool: target count
  P.nf = nT;
  const fil = P.fil;
  let live = 0;
  for (let i = 0; i < fil.length; i++) if (fil[i].dying < 0) live++;
  while (live < nT) { fil.push(spawn(P)); live++; }
  if (live > nT) {
    // retire extras, chosen at random
    let extra = live - nT, tries = 0;
    while (extra > 0 && tries < 400) {
      const f = fil[(rnd() * fil.length) | 0]; tries++;
      if (f.dying < 0) { f.dying = 0; extra--; }
    }
  }

  const bl = 1 - exp(-dt * 6);
  for (let i = fil.length - 1; i >= 0; i--) {
    const f = fil[i];
    f.age += dt;
    f.clk += dt * P.spS;
    f.jclk += dt * lerp(3.2, 6.5, p);
    if (f.dying < 0) {
      f.left -= dt * P.rate;
      if (f.left <= 0) f.dying = 0;
    } else {
      f.dying += dt;
      if (f.dying >= FO) { fil[i] = fil[fil.length - 1]; fil.pop(); continue; }
    }
    const fd = bindOf(f.u, P);
    let target = 0;
    if (fd === f.fcur && fd >= 0) target = wts[fd];
    if (f.age <= dt * 1.5 && f.blend === 0) { f.fcur = fd; f.blend = fd >= 0 ? wts[fd] : 0; }
    else {
      f.blend += (target - f.blend) * bl;
      if (f.blend < 0.02 && fd !== f.fcur) { f.fcur = fd; f.blend = 0; }
    }
  }
  // replacements for those that just died
  live = 0;
  for (let i = 0; i < fil.length; i++) if (fil[i].dying < 0) live++;
  while (live < nT) { fil.push(spawn(P)); live++; }
}

export function update(dt, input, params) {
  dt = dt > 0.1 ? 0.1 : dt;
  const kv = input.knobValues || [0, 2, 0, 0.06];
  const k = params.k;
  k[0] = kv[0]; k[1] = kv[1]; k[2] = kv[2]; k[3] = kv[3];
  if (params.first) {
    params.first = false;
    // the globe has been running for a while: stagger the filaments and let the clocks go round
    step(1 / 30, params);
    for (const f of params.fil) { f.left *= rnd(); f.age = 1 + rnd(); f.clk += rnd() * 20; }
    for (let i = 0; i < 20; i++) step(1 / 30, params);
  }
  step(dt, params);
}

// ---------------------------------------------------------------------------------------------------

function splat(buf, gw, gh, cell, px, py, sig, amp) {
  const R = 3 * sig / cell;
  const gx = px / cell - 0.5, gy = py / cell - 0.5;
  const x0 = max(0, ceil(gx - R)), x1 = min(gw - 1, floor(gx + R));
  const y0 = max(0, ceil(gy - R)), y1 = min(gh - 1, floor(gy + R));
  if (x1 < x0 || y1 < y0) return;
  const kk = cell * cell / (sig * sig) * GLS;
  for (let i = x0; i <= x1; i++) { const d = i - gx, q = (d * d * kk) | 0; ex[i - x0] = q < GLN ? G[q] : 0; }
  for (let j = y0; j <= y1; j++) {
    const d = j - gy, q = (d * d * kk) | 0;
    if (q >= GLN) continue;
    const a = amp * G[q], row = j * gw;
    for (let i = x0; i <= x1; i++) buf[row + i] += a * ex[i - x0];
  }
}

function deposit(buf, px, py, m) {
  const gx = px / 4 - 0.5, gy = py / 4 - 0.5;
  const x0 = floor(gx), y0 = floor(gy), fx = gx - x0, fy = gy - y0;
  const xa = cl(x0, 0, HW - 1), xb = cl(x0 + 1, 0, HW - 1), ya = cl(y0, 0, HH - 1), yb = cl(y0 + 1, 0, HH - 1);
  buf[ya * HW + xa] += m * (1 - fx) * (1 - fy);
  buf[ya * HW + xb] += m * fx * (1 - fy);
  buf[yb * HW + xa] += m * (1 - fx) * fy;
  buf[yb * HW + xb] += m * fx * fy;
}

function stroke(P, X, Y, Wd, I, n, alpha) {
  const core = P.core, mid = P.mid, halo = P.halo;
  const sC = P.sigC, sM = P.sigM;
  for (let k = 0; k < n; k++) {
    const x = X[k], y = Y[k];
    if (x < -8 || x > W + 8 || y < -8 || y > H + 8) continue;
    const a = k > 0 ? k : 0, b = k < n - 1 ? k + 1 : k;
    const pa = k > 0 ? k - 1 : k;
    let dl = 0;
    if (k > 0) dl += sqrt((X[k] - X[pa]) ** 2 + (Y[k] - Y[pa]) ** 2);
    if (k < n - 1) dl += sqrt((X[b] - X[k]) ** 2 + (Y[b] - Y[k]) ** 2);
    dl = (k > 0 && k < n - 1) ? dl * 0.5 : dl;
    const w = Wd[k], inten = (I[k] > 0.14 ? (I[k] - 0.14) * 1.16 : 0) * alpha;
    if (inten < 0.01) continue;
    const sc = max(0.66, sC * w), sm2 = max(1.5, sM * w);
    const ac = dl / (sc * 2.5066) * inten;
    const am = dl / (sm2 * 2.5066) * inten;
    splat(core, W, H, 1, x, y, sc, ac);
    splat(mid, MW, MH, 2, x, y, sm2, am);
    deposit(halo, x, y, dl * inten * w * 0.1);
  }
}

function blur(src, dst, tmp, passes) {
  // repeated 1 2 1 filters, edge cells keep their weight
  if (src !== dst) dst.set(src);
  for (let n = 0; n < passes; n++) {
    for (let y = 0; y < HH; y++) {
      for (let x = 0; x < HW; x++) {
        const c = y * HW + x, l = x > 0 ? c - 1 : c, r = x < HW - 1 ? c + 1 : c;
        tmp[c] = 0.25 * dst[l] + 0.5 * dst[c] + 0.25 * dst[r];
      }
    }
    for (let y = 0; y < HH; y++) {
      const ya = y > 0 ? y - 1 : y, yb = y < HH - 1 ? y + 1 : y;
      for (let x = 0; x < HW; x++) dst[y * HW + x] = 0.25 * tmp[ya * HW + x] + 0.5 * tmp[y * HW + x] + 0.25 * tmp[yb * HW + x];
    }
  }
}

function exitDist(ux, uy) {
  let t = 1e9;
  if (ux > 1e-4) t = min(t, (W + 14 - CX) / ux); else if (ux < -1e-4) t = min(t, (-14 - CX) / ux);
  if (uy > 1e-4) t = min(t, (H + 14 - CY) / uy); else if (uy < -1e-4) t = min(t, (-14 - CY) / uy);
  return t;
}

function branch(P, sx, sy, ang, len, curv, ph, om, clk, w0, i0, wob, X, Y, Wd, I, seed, jclk) {
  // grows from (sx, sy) along heading ang for len LED; returns the vertex count
  const m = max(2, min(X.length - 1, ceil(len / 1.8)));
  const st = len / m;
  let x = sx, y = sy;
  X[0] = x; Y[0] = y; Wd[0] = w0; I[0] = i0;
  for (let k = 1; k <= m; k++) {
    const d = k * st, u = k / m;
    const a = ang + curv * d + wob * (0.7 * sin(0.3 * d + ph + om * clk) + 0.3 * sin(0.75 * d + 1.7 * ph - 1.3 * om * clk));
    x += cos(a) * st; y += sin(a) * st;
    const j = (1.4 * vl(seed, d / 6, jclk) + 0.3 * vnoise(seed, k, jclk)) * P.jA;
    X[k] = x - sin(a) * j; Y[k] = y + cos(a) * j;
    Wd[k] = w0 * (1 - 0.25 * u); I[k] = i0 * (1 - 0.7 * u);
  }
  return m + 1;
}

function drawFilament(P, f, alpha) {
  const col = P;
  // endpoint
  const fcur = f.fcur;
  let exx, eyy;
  const fx = CX + 100 * cos(f.ang), fy = CY + 100 * sin(f.ang);
  const b = f.blend;
  if (fcur >= 0 && b > 0) {
    const F = P.fing[fcur];
    exx = fx + (F.x - fx) * b; eyy = fy + (F.y - fy) * b;
  } else { exx = fx; eyy = fy; }
  const dx = exx - CX, dy = eyy - CY, Lt = sqrt(dx * dx + dy * dy);
  const ux = dx / Lt, uy = dy / Lt, vx = -uy, vy = ux;
  const Lv = min(Lt, exitDist(ux, uy));
  let n = ceil((Lv - R0) / SP);
  n = cl(n, 4, MAXV - 1);
  const step_ = (Lv - R0) / n;
  const clk = f.clk, jc = f.jclk;
  const ac = act(P, atan2(dy, dx));
  const A0 = 5 * P.ampS, fq = TAU / 60 * P.fqS;
  const a0 = f.amp[0] * A0, a1 = f.amp[1] * A0, a2 = f.amp[2] * A0;
  const q0 = f.cyc[0] * fq, q1 = f.cyc[1] * fq, q2 = f.cyc[2] * fq;
  const p0 = f.ph[0] + f.om[0] * clk, p1 = f.ph[1] + f.om[1] * clk, p2 = f.ph[2] + f.om[2] * clk;
  const bs = b > 0 ? b : 0;
  for (let k = 0; k <= n; k++) {
    const d = R0 + k * step_, s = d / Lt;
    const sb = min(1, s * bs);
    const env = (1 - exp(-(d - R0) / 12)) * sqrt(1 - sb);
    const om1 = 1 - sb, jr = min(1, (d - R0) / 8) * P.jA;
    const lat = env * (a0 * sin(q0 * d + p0) + a1 * sin(q1 * d + p1) + a2 * sin(q2 * d + p2))
      + bs * f.fan * (d - R0) * om1 * om1
      + jr * (2.4 * vl(f.seed, d / 8, jc) + 1.15 * vl(f.seed + 7, d / 3.2, jc * 1.3) + 0.4 * vnoise(f.seed, k, jc));
    MX[k] = CX + ux * d + vx * lat; MY[k] = CY + uy * d + vy * lat;
    const pad = sm(0.55, 1, sb);
    MWd[k] = f.wid * (1 + 0.3 * pad) * (1 - 0.25 * min(1, d / 90));
    MI[k] = f.inten * P.gi * ac * (1 - 0.45 * cl((d - 15) / 85, 0, 1)) * (1 + 0.2 * pad) * (1 - 0.45 * P.fk0 * (1 - sm(0, 16, d - R0))) * (1 - (1 - bs) * sm(f.reach * 0.75, f.reach, d));
  }
  const m = n + 1;
  stroke(P, MX, MY, MWd, MI, m, alpha);

  // forks
  const fk = P.fk;
  if (fk > 0.001) {
    for (let j = 0; j < 6; j++) {
      const F = f.forks[j];
      const k0 = cl(round(F.s0 * (m - 1)), 3, m - 3);
      if (k0 >= m - 2) continue;
      const a = cl((fk - F.th) * 6, 0, 1) * cl(P.slots - j, 0, 1) * (1 - sm(0.45, 0.8, (R0 + k0 * step_) / Lt * bs)) * (1 - 0.7 * bs);
      if (a < 0.02) continue;
      const tx = MX[k0 + 1] - MX[k0 - 1], ty = MY[k0 + 1] - MY[k0 - 1];
      const ang = atan2(ty, tx) + F.side * F.dev;
      const len = F.len * P.lenS * (0.4 + 0.6 * a);
      const nb = branch(P, MX[k0], MY[k0], ang, len, F.curv, F.ph, F.om, clk, MWd[k0] * 0.85, MI[k0] * 0.78, 0.22, FX, FY, FW, FIn, f.seed + j * 977, jc);
      stroke(P, FX, FY, FW, FIn, nb, alpha * a);
      if (fk > 0.5) {
        for (let s = 0; s < 2; s++) {
          const Q = F.subs[s];
          const a2_ = cl((fk - Q.th) * 5, 0, 1) * a * (1 - 0.8 * P.fk0);
          if (a2_ < 0.03) continue;
          const kq = cl(round(Q.s0 * (nb - 1)), 1, nb - 2);
          const tx2 = FX[min(nb - 1, kq + 1)] - FX[kq - 1], ty2 = FY[min(nb - 1, kq + 1)] - FY[kq - 1];
          const ang2 = atan2(ty2, tx2) + Q.side * Q.dev;
          const nq = branch(P, FX[kq], FY[kq], ang2, Q.len * P.lenS * (0.4 + 0.6 * a2_), Q.curv, Q.ph, Q.om, clk, FW[kq] * 0.9, FIn[kq] * 0.7, 0.2, SX, SY, SW, SI, f.seed + j * 977 + s * 31 + 5, jc);
          stroke(P, SX, SY, SW, SI, nq, alpha * a * a2_);
        }
      }
    }
  }
}

const round = Math.round;

export function draw(display, params, time) {
  const P = params;
  tmSet(P.gam);
  const core = P.core, mid = P.mid, halo = P.halo;
  core.fill(0); mid.fill(0); halo.fill(0);
  const cr = P.cr, cg = P.cg, cb = P.cb;
  cr.fill(0); cg.fill(0); cb.fill(0);
  const [cc, mc, hc] = P.col;

  // filaments
  for (let i = 0; i < P.fil.length; i++) {
    const f = P.fil[i];
    let al = sm(0, FI, f.age);
    if (f.dying >= 0) al *= 1 - sm(0, FO, f.dying);
    if (al < 0.01) continue;
    drawFilament(P, f, al * P.swell);
  }

  // halo and haze on the 4 LED grid
  // the halo is the deposits blurred 2 times (tight) and 6 times (wide); Pressure mixes the two
  const A2 = P.haloA, B6 = P.haloB;
  blur(halo, A2, P.tmp, 2);
  blur(A2, B6, P.tmp, 4);
  const hgain = P.hg;
  const q = P.hq;
  const hz2 = P.hzf, nzc = P.nzc;
  const t = P.t;
  for (let j = 0; j < HH; j++) {
    for (let i = 0; i < HW; i++) {
      const c = j * HW + i, x = i * 4 + 2, y = j * 4 + 2;
      nzc[c] = 1 + 0.3 * sin(x * 0.11 + t * 0.31 + P.g1) * sin(y * 0.09 - t * 0.23 + P.g2) + 0.2 * sin((x + y) * 0.07 + t * 0.17 + P.g3);
      hz2[c] = hgain * ((1 - q) * A2[c] + q * B6[c] * 1.9);
    }
  }
  const hzk = GLS / (P.hzS * P.hzS), hzA = P.hzA * P.swell, RD2 = P.rd2;

  // electrode ball
  const fl = P.flick;
  const rb = 4.1 * fl;
  for (let y = CY - 20; y <= CY + 20; y++) {
    for (let x = CX - 20; x <= CX + 20; x++) {
      const dx = x + 0.5 - CX, dy = y + 0.5 - CY, r2 = dx * dx + dy * dy, r = sqrt(r2);
      const i = y * W + x;
      const disc = cl(rb + 0.5 - r, 0, 1);
      const hot = disc * (2.2 + 1.5 * (1 - cl(r / rb, 0, 1)));
      const glow = exp(-r2 / (2 * 4.2 * 4.2)) * 0.75 * fl;
      const wide = exp(-r2 / (2 * 6 * 6)) * 0.3;
      cr[i] += hot * cc[0] + glow * mc[0] + wide * hc[0];
      cg[i] += hot * cc[1] + glow * mc[1] + wide * hc[1];
      cb[i] += hot * cc[2] + glow * mc[2] + wide * hc[2];
    }
  }

  // finger pads
  for (let f = 0; f < 4; f++) {
    const F = P.fing[f];
    if (F.w < 0.01) continue;
    const w = F.w * P.swell;
    const px = F.x, py = F.y;
    const x0 = max(0, floor(px - 22)), x1 = min(W - 1, ceil(px + 22));
    const y0 = max(0, floor(py - 22)), y1 = min(H - 1, ceil(py + 22));
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const dx = x + 0.5 - px, dy = y + 0.5 - py, r2 = dx * dx + dy * dy;
        if (r2 > 484) continue;
        const r = sqrt(r2);
        const core_ = exp(-r2 / (2 * 2.8 * 2.8)) * 0.8 * w;
        const mid_ = exp(-r2 / (2 * 4.2 * 4.2)) * 0.7 * w;
        const gl = exp(-r2 / (2 * 8 * 8)) * 0.3 * w;
        const ring = max(0, cos((r - F.rp) * TAU / 7));
        const rp = ring * ring * exp(-r / 8) * 0.55 * w * sm(3, 6, r);
        const i = y * W + x;
        cr[i] += core_ * cc[0] + (mid_ + rp) * mc[0] + gl * hc[0];
        cg[i] += core_ * cc[1] + (mid_ + rp) * mc[1] + gl * hc[1];
        cb[i] += core_ * cc[2] + (mid_ + rp) * mc[2] + gl * hc[2];
      }
    }
  }

  // compose
  const [hx0, hx1, hfx] = P.tabHx, [hy0, hy1, hfy] = P.tabHy;
  const [mx0, mx1, mfx] = P.tabMx, [my0, my1, mfy] = P.tabMy;
  const gm = P.gm, gc = P.gc;
  for (let y = 0; y < H; y++) {
    const ha = hy0[y] * HW, hb = hy1[y] * HW, hfy_ = hfy[y];
    const ma = my0[y] * MW, mb = my1[y] * MW, mfy_ = mfy[y];
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const hf = hfx[x];
      const h0 = hz2[ha + hx0[x]] * (1 - hf) + hz2[ha + hx1[x]] * hf;
      const h1 = hz2[hb + hx0[x]] * (1 - hf) + hz2[hb + hx1[x]] * hf;
      const n0 = nzc[ha + hx0[x]] * (1 - hf) + nzc[ha + hx1[x]] * hf;
      const n1 = nzc[hb + hx0[x]] * (1 - hf) + nzc[hb + hx1[x]] * hf;
      const qz = (RD2[i] * hzk) | 0;
      const hv = h0 + (h1 - h0) * hfy_ + (qz < GLN ? hzA * G[qz] * (n0 + (n1 - n0) * hfy_) : 0);
      const mf = mfx[x];
      const m0 = mid[ma + mx0[x]] * (1 - mf) + mid[ma + mx1[x]] * mf;
      const m1 = mid[mb + mx0[x]] * (1 - mf) + mid[mb + mx1[x]] * mf;
      const mv = (m0 + (m1 - m0) * mfy_) * gm;
      const cv = core[i] * gc;
      const rr = cr[i] + hv * hc[0] + mv * mc[0] + cv * cc[0];
      const gg = cg[i] + hv * hc[1] + mv * mc[1] + cv * cc[1];
      const bb = cb[i] + hv * hc[2] + mv * mc[2] + cv * cc[2];
      const dth = (BAYER[(y & 3) * 4 + (x & 3)] - 7.5) / 16;
      const mx = rr > gg ? (rr > bb ? rr : bb) : (gg > bb ? gg : bb);
      const mi = (mx * 256) | 0;
      const mt = TM[mi < TMN ? mi : TMN];
      const hs = mx > 1e-4 ? mt / mx : 0;
      const ir = (rr * 256) | 0, ig = (gg * 256) | 0, ib = (bb * 256) | 0;
      const R = 255 * (HP * rr * hs + (1 - HP) * TM[ir < TMN ? ir : TMN]) + dth;
      const Gc = 255 * (HP * gg * hs + (1 - HP) * TM[ig < TMN ? ig : TMN]) + dth;
      const B = 255 * (HP * bb * hs + (1 - HP) * TM[ib < TMN ? ib : TMN]) + dth;
      display.setPixel(x, y, R < 0 ? 0 : R > 255 ? 255 : R | 0, Gc < 0 ? 0 : Gc > 255 ? 255 : Gc | 0, B < 0 ? 0 : B > 255 ? 255 : B | 0);
    }
  }
}
