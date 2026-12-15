// ===== Patternflow pattern =====
// Title:   Graphite Staging
// Family:  graphitestaging
// Idea:    Seen edge on, a graphite crystal of twenty-five gaps between graphene sheets takes lithium in from its left and right edges and gives it back, the lithium filling every gap, every second, every third or every fourth as the cell voltage rises and falls, each filling in its own colour, gold, red, blue-violet and dark blue.
// Author:  patternflow-lab
// Date:    2026-12-02
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: staging in graphite intercalation compounds (Walter Rudorff and Ulrich Hofmann, 1938), the domain model of staged compounds (Daumas and Herold, 1969), the voltage plateaus of lithium in graphite and the colours of the stages, LiC6 gold, LiC12 red, then blue and dark blue (Dahn, 1991; Ohzuku, 1993), and the lattice gas whose repulsion falls with the number of sheets between two lithium ions (Safran, 1980; Kirczenow, 1984), all from memory
// Round:   313
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Rate=0..4, Coupling=-1..1, Temperature=0..1
//
// Knob 1: Hue. Turns every colour once round the wheel over the range. At 0 they are the real ones, gold for every gap filled, red for every second, blue-violet for every third and dark blue for every fourth. The stack also drifts up to 0.115 of the wheel on two clocks of 143.7 s and 93.1 s, the silver of the sheets tints on a third of 77.9 s and the electrolyte edges and the empty gaps on two more, so the knob sets where the colour is and not where it stays.
// Knob 2: Rate. 0 to 4, opening at 2. How fast the cell voltage moves and how fast lithium hops. At the opening a leg from one turning point to the next takes 20 to 70 s and the lithium makes 14 sweeps a frame. At 4 the voltage runs 2.1 times as fast and the hopping 1.4 times, so the fronts fall behind the bulk and leave mixes of stages and legs last 10 to 34 s. At 0 the voltage creeps at a twentieth of the opening speed, a leg takes 7 to 23 minutes, and the lithium still makes 3 sweeps a frame, so the edges keep shimmering and the domain walls creep.
// Knob 3: Coupling. -1 to 1, opening at 0. How hard two lithium ions in gaps above one another push apart, times 0.58 at -1 and 1.73 at 1, with the voltage that fills each stage scaled the same. At -1 the push is weak against the noise, the stages smear, bands end ragged and the colours between two stages mix in orange and magenta. At 1 the push is strong, the stages are sharp, the domains are long, and a wall between two of them stays where it formed for minutes.
// Knob 4: Temperature. 0 to 1, opening at 0.06. The noise of the lattice gas, 0.09 at 0, 0.137 at the opening and 0.45 at 1, against a push of 2.0 between neighbouring gaps. At 0 the bands end in clean edges and the walls are still. At the opening the ends of a band wander a site or two. At 1 the ends fray, single ions wander through the empty gaps, the domain walls wander with them and about nine tenths of the panel is lit.
//
// The model. A lattice gas. Twenty-five gaps of thirty sites, a gap 4 LED tall and a site 2 LED wide, a sheet a 1 LED line between two gaps. A site holds one lithium ion or none. Two ions side by side in a gap attract by 0.3, so lithium gathers in runs. Two ions at the same place in gaps k apart repel by 2.0, 0.6, 0.3, 0.1 and 0.1 for k = 1 to 5, which is what makes lithium skip gaps: for one column alone the lowest energy is every sixth gap from a chemical potential mu of 0.02, every fourth from 0.32, every third from 0.92, every second from 1.52 to 4.7 and, after mixtures of pairs and singles, every gap from 6.2, as in the plateaus of lithium in graphite. Ions hop along a gap (Metropolis), one hop in twenty goes to the next gap, and the end site of every gap swaps ions with the electrolyte at mu. Nothing in the code is told what a stage is.
// The drive. A progress p from 0 to 4.4 maps to mu through the plateaus. p moves in legs of 20 to 70 s to turning points in the stage 4, 3 and 2 plateaus, one leg in eight to nearly empty (0.35 to 0.7) or to every gap filled (4.15 and over), with a rest of 3 to 20 s after half the legs and a wander of mu on top, so the cell never retraces. Each gap has a mouth on each edge and the voltage a mouth sees is the cell's plus an offset in p of about 2.3 rms, made of three slow waves along the stack and of ten knots a side that wander over about 20 s, so some gaps run a stage ahead of others and the left edge is not the right. This is the one thing added to the lattice gas, and it is what keeps the stack from being one stage at a time. Both edges start their own stripes, and where the fronts from the left and the right meet in different gaps they stop at a domain wall.
// The picture. A site is lit by its occupation smoothed over 0.22 s, in the colour of its stage: the mean of the gap to the next lithium above and the next below in its column, from gold at 1 through red, blue-violet and dark blue to a steel blue for single ions, blended where it is not a whole number. Slow clouds of light move in the bands, two broad glints of raking light slide over the stack, the empty gaps are near black, a full gap bleeds light into the sheet lines beside it, and the electrolyte edges flash where an ion crosses.

const W = 64, H = 128;
const { floor, min, max, abs, exp, sqrt, sin, pow, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
// smooth value noise in three dimensions, for the slow clouds of light in the bands
function hash3(i, j, k) {
  let h = (Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(k, 1274126177)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1442695041);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function vn3(x, y, z) {
  const xi = floor(x), yi = floor(y), zi = floor(z);
  let xf = x - xi, yf = y - yi, zf = z - zi;
  xf = xf * xf * (3 - 2 * xf); yf = yf * yf * (3 - 2 * yf); zf = zf * zf * (3 - 2 * zf);
  const l = (a, b, t) => a + (b - a) * t;
  return l(
    l(l(hash3(xi, yi, zi), hash3(xi + 1, yi, zi), xf), l(hash3(xi, yi + 1, zi), hash3(xi + 1, yi + 1, zi), xf), yf),
    l(l(hash3(xi, yi, zi + 1), hash3(xi + 1, yi, zi + 1), xf), l(hash3(xi, yi + 1, zi + 1), hash3(xi + 1, yi + 1, zi + 1), xf), yf), zf);
}

const G = 25, L = 30, PAD = 5;
const PITCH = 5, Y0 = 1;   // a sheet line every 5 LED, the first on row 1, a gap of 4 LED between two sheets
const J1 = 2.0, J2 = 0.6, J3 = 0.3, J4 = 0.1, J5 = 0.1;
const EPS = 0.3;           // attraction of two ions side by side in a gap
const PVERT = 0.05;        // share of hops that go to the next gap
const BT = 0.15;           // temperature at the opening
const KNOT = [[0, -0.4], [0.5, 0.15], [0.6, 0.32], [1.6, 0.92], [2.6, 1.52], [3.5, 4.5], [4.1, 6.0], [4.4, 6.4]]; // progress p to mu at coupling 1
const PMAX = 4.4;
const OUK = 10;            // knots of the wandering offset along the stack

function rnd(st) {
  let t = (st.rs = (st.rs + 0x6d2b79f5) >>> 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const muOf = (p) => {
  for (let k = 1; k < KNOT.length; k++) {
    if (p <= KNOT[k][0]) {
      const a = KNOT[k - 1], b = KNOT[k];
      return a[1] + (b[1] - a[1]) * (p - a[0]) / (b[0] - a[0]);
    }
  }
  return KNOT[KNOT.length - 1][1];
};

export function setup(params) {
  const st = {
    init: false, time: 0, rs: (Math.random() * 4294967296) >>> 0,
    k: [0, 2, 0, 0.06], ks: [0, 2, 0, 0.06],
    n: new Uint8Array((G + 2 * PAD) * L),
    rho: new Float32Array(G * L), stg: new Float32Array(G * L), ss2: new Float32Array(G * L),
    fl: new Float32Array(G * 2), mug: new Float64Array(2 * G), ou: new Float64Array(2 * OUK),
    acc: 0, tw: 0,
    p: 0.1, v: 0, vcmd: 0.056, tgt: 2.9, dir: 1, mode: 0, tmode: 0, wob: 0, pre: false,
    ph: [],
    EX: new Float32Array(G * W * 3), SC: new Float32Array(L * 3),
  };
  for (let i = 0; i < 10; i++) st.ph.push(rnd(st) * TAU);
  st.rho.fill(0); st.stg.fill(5);
  params.st = st;
}

// a new leg: up or down to a random turning point, in 20 to 70 s
// turning points sit in the plateaus: p 0.7-1.5 is stage 4, 1.7-2.5 stage 3, 2.7-3.5 stage 2, 4.2 and over every gap
function newLeg(st) {
  const p = st.p;
  let up = rnd(st) < 0.5;
  if (p > 3.9) up = false; else if (p < 0.9) up = true; else if (rnd(st) < 0.65) up = st.dir < 0;
  st.dir = up ? 1 : -1;
  let tg = p;
  for (let tries = 0; tries < 8 && abs(tg - p) < 0.8; tries++) {
    const r = rnd(st), q = rnd(st);
    if (up) tg = r < 0.14 ? 4.15 + 0.25 * q : r < 0.48 ? 2.75 + 0.75 * q : r < 0.79 ? 1.75 + 0.75 * q : 0.9 + 0.5 * q;
    else tg = r < 0.11 ? 0.35 + 0.35 * q : r < 0.42 ? 0.9 + 0.5 * q : r < 0.75 ? 1.75 + 0.75 * q : 2.75 + 0.75 * q;
    if ((tg > p) !== up) tg = p;
  }
  if (abs(tg - p) < 0.8) tg = up ? min(PMAX, p + 1.2) : max(0.35, p - 1.2);
  const dur = exp(Math.log(20) + rnd(st) * (Math.log(70) - Math.log(20)));
  st.tgt = tg;
  st.vcmd = cl((tg - p) / dur, -4 / 18, 4 / 18);
  st.mode = 0;
}

function driveStep(st, dt, vs) {
  if (st.mode === 0) {
    st.v += (st.vcmd - st.v) * (1 - exp(-dt / 2.5));
    st.p += st.v * dt * vs;
    if ((st.vcmd > 0 && st.p >= st.tgt) || (st.vcmd < 0 && st.p <= st.tgt)) {
      st.p = st.tgt;
      if (rnd(st) < 0.5) { st.mode = 1; st.tmode = 3 + 17 * rnd(st); st.vcmd = 0; } else newLeg(st);
    }
  } else {
    st.v += (0 - st.v) * (1 - exp(-dt / 1.5));
    st.p += st.v * dt * vs;
    st.tmode -= dt * max(0.3, vs);
    if (st.tmode <= 0) newLeg(st);
  }
  st.p = cl(st.p, -0.15, PMAX + 0.1);
}

// one Monte Carlo sweep of the lattice gas
function sweep(st, mug, T, cs) {
  const n = st.n, fl = st.fl;
  const a1 = J1 * cs, a2 = J2 * cs, a3 = J3 * cs, a4 = J4 * cs, a5 = J5 * cs, eps = EPS * cs;
  const lim = 14 * T, N = G * L;
  const L2 = 2 * L, L3 = 3 * L, L4 = 4 * L, L5 = 5 * L;
  // the push on a site from the ions above and below it in its column
  const col = (b) => a1 * (n[b - L] + n[b + L]) + a2 * (n[b - L2] + n[b + L2]) + a3 * (n[b - L3] + n[b + L3]) + a4 * (n[b - L4] + n[b + L4]) + a5 * (n[b - L5] + n[b + L5]);
  for (let a = 0; a < N; a++) {
    const g = (rnd(st) * G) | 0, i = (rnd(st) * L) | 0;
    const b = (g + PAD) * L + i;
    if (rnd(st) < PVERT) {
      const dg = rnd(st) < 0.5 ? 1 : -1, g2 = g + dg;
      if (g2 < 0 || g2 >= G) continue;
      const b2 = b + dg * L;
      if (n[b] === n[b2]) continue;
      const src = n[b] ? b : b2, dst = n[b] ? b2 : b;
      const inS = (i > 0 ? n[src - 1] : 0) + (i < L - 1 ? n[src + 1] : 0);
      const inD = (i > 0 ? n[dst - 1] : 0) + (i < L - 1 ? n[dst + 1] : 0);
      const dE = col(dst) - a1 - col(src) - eps * (inD - inS);
      if (dE <= 0 || (dE < lim && rnd(st) < exp(-dE / T))) { n[src] = 0; n[dst] = 1; }
    } else {
      const d = rnd(st) < 0.5 ? 1 : -1, i2 = i + d;
      if (i2 < 0 || i2 >= L || !n[b] || n[b + d]) continue;
      const b2 = b + d;
      const nb = i - d >= 0 && i - d < L ? n[b - d] : 0, nf = i2 + d >= 0 && i2 + d < L ? n[b2 + d] : 0;
      const dE = col(b2) - col(b) - eps * (nf - nb);
      if (dE <= 0 || (dE < lim && rnd(st) < exp(-dE / T))) { n[b] = 0; n[b2] = 1; }
    }
  }
  for (let g = 0; g < G; g++) {
    for (let side = 0; side < 2; side++) {
      if (rnd(st) > 0.5) continue;
      const i = side ? L - 1 : 0, b = (g + PAD) * L + i;
      const dIns = col(b) - eps * (side ? n[b - 1] : n[b + 1]) - mug[g * 2 + side];
      const dE = n[b] ? -dIns : dIns;
      if (dE <= 0 || (dE < lim && rnd(st) < exp(-dE / T))) { n[b] ^= 1; fl[g * 2 + side] += 1; }
    }
  }
}

function step(st, dt) {
  const k = st.k, ks = st.ks;
  const ke = 1 - exp(-dt / 0.5);
  for (let i = 0; i < 4; i++) ks[i] += (k[i] - ks[i]) * ke;
  st.time += dt;
  const u = st.pre ? 1 : ks[1] / 2;
  const vs = 0.05 + 0.95 * pow(u, 1.1);        // how fast the voltage moves
  const sw = 3 + 11 * pow(u, 0.6);             // sweeps a frame at 30 frames a second
  const cs = exp(0.55 * ks[2]);                // coupling 0.58 .. 1.73
  const T = BT * (0.6 + 2.4 * pow(ks[3], 0.72)) / 1.0;
  driveStep(st, dt, vs);
  // mu: the plateau map plus a slow wander
  st.wob += (-st.wob * dt / 6 + 0.25 * sqrt(dt) * (rnd(st) + rnd(st) + rnd(st) - 1.5));
  // every gap has two mouths, and the voltage each sees is the cell's plus an offset in progress that wanders slowly from gap to gap and from side to side
  const ph = st.ph, K = OUK, dw = dt * (0.5 + 0.5 * vs), tau = 22, kk = sqrt(2 * dw / tau) * 2.0;
  st.tw += dw;
  for (let q = 0; q < 2 * K; q++) st.ou[q] += -st.ou[q] * dw / tau + kk * (rnd(st) + rnd(st) + rnd(st) - 1.5) * 2;
  for (let g = 0; g < G; g++) {
    const w = 1.25 * sin(TAU * (g / 23.7 + st.tw / 71.3) + ph[0]) + 0.85 * sin(TAU * (g / 15.1 - st.tw / 47.9) + ph[1]) + 0.7 * sin(TAU * (g / 38.3 + st.tw / 113.7) + ph[2]);
    const u = g / (G - 1) * (K - 1), k0 = min(K - 2, floor(u));
    let f = u - k0; f = f * f * (3 - 2 * f);
    for (let side = 0; side < 2; side++) {
      const o = side * K + k0;
      const d = w * (side ? -0.8 : 1) + st.ou[o] + (st.ou[o + 1] - st.ou[o]) * f;
      st.mug[g * 2 + side] = cs * muOf(st.p + d) + 0.05 * st.wob * cs;
    }
  }
  st.acc += sw * dt * 30;
  const ns = floor(st.acc);
  st.acc -= ns;
  for (let s = 0; s < ns; s++) sweep(st, st.mug, T, cs);
  // smooth occupation, stage of each lit site
  const e = 1 - exp(-dt / 0.22), es = 1 - exp(-dt / 0.3);
  const rho = st.rho, stg = st.stg, n = st.n, fl = st.fl;
  for (let g = 0; g < G; g++) {
    const o = g * L, b = (g + PAD) * L;
    for (let i = 0; i < L; i++) rho[o + i] += (n[b + i] - rho[o + i]) * e;
  }
  for (let i = 0; i < L; i++) {
    let prev = -1, prevS = 0;
    for (let g = 0; g < G; g++) {
      if (n[(g + PAD) * L + i] === 0) continue;
      // find the next lit gap below
      let nx = -1;
      for (let h = g + 1; h < G; h++) if (n[(h + PAD) * L + i]) { nx = h; break; }
      const da = prev >= 0 ? g - prev : 0, db = nx >= 0 ? nx - g : 0;
      const s = da && db ? 0.5 * (da + db) : da || db || 5;
      const o = g * L + i;
      if (rho[o] < 0.45) stg[o] = cl(s, 1, 5); else stg[o] += (cl(s, 1, 5) - stg[o]) * es;
      prev = g;
    }
  }
  const ef = exp(-dt / 0.35);
  for (let q = 0; q < G * 2; q++) fl[q] *= ef;
}

export function update(dt, input, params) {
  if (!params.st) setup(params);
  const st = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  st.k = [cl(kv[0], 0, 1), cl(kv[1], 0, 4), cl(kv[2], -1, 1), cl(kv[3], 0, 1)];
  if (!st.init) {
    st.init = true;
    st.ks = st.k.slice();
    // the cell has been cycling for a while already
    st.pre = true;
    for (let i = 0; i < 1100; i++) step(st, 1 / 30);
    st.pre = false;
  }
  step(st, cl(dt || 0, 0, 0.1));
}

// ---- colour --------------------------------------------------------------
// stage 1..5 to a hue (unwrapped, in turns), saturation and value
const SH = [0.118, -0.005, -0.265, -0.375, -0.40];
const SS = [0.78, 0.95, 0.86, 0.92, 0.55];
const SV = [0.86, 0.88, 0.95, 1.0, 0.85];
let cr = 0, cg = 0, cb = 0;
function hsv(h, s, v) {
  h = (h - floor(h)) * 6;
  const i = floor(h) % 6, f = h - floor(h), p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  cr = i === 0 || i === 5 ? v : i === 1 ? q : i === 4 ? t : p;
  cg = i === 1 || i === 2 ? v : i === 0 ? t : i === 3 ? q : p;
  cb = i === 3 || i === 4 ? v : i === 2 ? t : i === 5 ? q : p;
}

export function draw(display, params) {
  const st = params.st;
  if (!st) return;
  if (!st.init) update(0, { knobValues: st.k }, params);
  const t = st.time, ph = st.ph;
  // colour clocks, none of whose periods divides another: the stack hue, the sheet tint, the brightness of the lithium and of the sheets
  const hc = st.ks[0] + 0.07 * sin(TAU * t / 143.7 + ph[0]) + 0.045 * sin(TAU * t / 93.1 + ph[1]);
  const hs = 0.6 + st.ks[0] + 0.45 * sin(TAU * t / 77.9 + ph[2]);
  const ss = 0.2 + 0.08 * sin(TAU * t / 111.3 + ph[3]);
  const sv = 0.38 + 0.07 * sin(TAU * t / 53.3 + ph[4]);
  const bl = 1 + 0.09 * sin(TAU * t / 61.3 + ph[6]) + 0.05 * sin(TAU * t / 107.9 + ph[7]);
  // two broad slanted glints of raking light that wander over the stack on clocks of their own
  const c1 = 64 + 80 * sin(TAU * t / 47.3 + ph[0]) + 26 * sin(TAU * t / 31.1 + ph[3]);
  const c2 = 64 + 80 * sin(TAU * t / 73.9 + ph[1]) + 20 * sin(TAU * t / 19.7 + ph[4]);
  const sd = st.ph[5] * 3;
  const { EX, rho, stg, fl, ss2 } = st;
  // stage seen through the neighbours in the gap, so a single odd site does not speckle
  for (let g = 0; g < G; g++) {
    for (let i = 0; i < L; i++) {
      const o = g * L + i;
      let wa = 0, sa = 0;
      for (let d = -2; d <= 2; d++) {
        const j = i + d;
        if (j < 0 || j >= L) continue;
        const w = (3 - abs(d)) * rho[g * L + j] * rho[g * L + j];
        wa += w; sa += w * stg[g * L + j];
      }
      ss2[o] = wa > 1e-4 ? sa / wa : stg[o];
    }
  }
  // sheet silver, the dark of an empty gap, the electrolyte
  hsv(hs, ss, sv);
  const SR = cr * 255, SG = cg * 255, SB = cb * 255;
  hsv(st.ks[0] + 0.64 + 0.09 * sin(TAU * t / 101.3 + ph[5]), 0.75, 0.07 + 0.012 * sin(TAU * t / 131.9 + ph[8]));
  const DR = cr * 255, DG = cg * 255, DB = cb * 255;
  hsv(st.ks[0] + 0.58 + 0.12 * sin(TAU * t / 103.7 + ph[9]), 0.28, 0.95);
  const ER = cr * 255, EG = cg * 255, EB = cb * 255;
  // emission of every site, then of every gap at every x
  const SC = st.SC;
  for (let g = 0; g < G; g++) {
    for (let i = 0; i < L; i++) {
      const o = g * L + i, r = rho[o];
      let s = cl(ss2[o], 1, 5) - 1;
      const k0 = min(3, floor(s)), f = s - k0;
      const h = SH[k0] + (SH[k0 + 1] - SH[k0]) * f + hc;
      const sa = SS[k0] + (SS[k0 + 1] - SS[k0]) * f, va = SV[k0] + (SV[k0 + 1] - SV[k0]) * f;
      hsv(h, sa, min(1, va * r * bl));
      SC[i * 3] = cr * 255; SC[i * 3 + 1] = cg * 255; SC[i * 3 + 2] = cb * 255;
    }
    const base = g * W * 3;
    for (let x = 0; x < W; x++) {
      let u = (x + 0.5 - 3) / 2;
      let i0 = floor(u), f = u - i0;
      if (i0 < 0) { i0 = 0; f = 0; }
      if (i0 >= L - 1) { i0 = L - 2; f = 1; }
      f = f * f * (3 - 2 * f);
      const a = i0 * 3, b = a + 3, o = base + x * 3;
      const cm = 0.72 + 0.56 * vn3(x / 13 + 0.07 * t, g * 0.8 + sd, t / 8);
      EX[o] = (SC[a] + (SC[b] - SC[a]) * f) * cm;
      EX[o + 1] = (SC[a + 1] + (SC[b + 1] - SC[a + 1]) * f) * cm;
      EX[o + 2] = (SC[a + 2] + (SC[b + 2] - SC[a + 2]) * f) * cm;
    }
  }
  const WR = [0.75, 1.0, 1.0, 0.75];
  for (let y = 0; y < H; y++) {
    // layout: sheet k at y = 1 + 5k, gap g in rows 2 + 5g .. 5 + 5g
    let kind, g = -1, k = -1, r = 0, mf = 1;
    if (y < Y0) { kind = 2; mf = 0.5; k = 0; }
    else if (y > Y0 + PITCH * G) { kind = 2; mf = 0.5; k = G; }
    else if ((y - Y0) % PITCH === 0) { kind = 1; k = (y - Y0) / PITCH; }
    else { kind = 0; g = floor((y - Y0) / PITCH); r = (y - Y0) % PITCH - 1; }
    for (let x = 0; x < W; x++) {
      let R, Gc, B;
      const side = x < 2 ? 0 : x >= W - 2 ? 1 : -1;
      const q1 = (y + 0.3 * (x - 32) - c1) / 13, q2 = (y - 0.25 * (x - 32) - c2) / 8;
      const gl = 0.32 * exp(-q1 * q1) + 0.28 * exp(-q2 * q2);
      if (kind === 0) {
        R = DR; Gc = DG; B = DB;
        const hl = r === 1 || r === 2 ? 0.015 : 0.04;
        R += hl * SR; Gc += hl * SG; B += hl * SB;
        const o = (g * W + x) * 3, w = WR[r];
        R += w * EX[o] * (1 + gl); Gc += w * EX[o + 1] * (1 + gl); B += w * EX[o + 2] * (1 + gl);
      } else {
        R = SR * mf * (1 + 2 * gl); Gc = SG * mf * (1 + 2 * gl); B = SB * mf * (1 + 2 * gl);
        if (kind === 1) {
          if (k > 0) { const o = ((k - 1) * W + x) * 3; R += 0.5 * EX[o]; Gc += 0.5 * EX[o + 1]; B += 0.5 * EX[o + 2]; }
          if (k < G) { const o = (k * W + x) * 3; R += 0.5 * EX[o]; Gc += 0.5 * EX[o + 1]; B += 0.5 * EX[o + 2]; }
        } else if (k === 0) {
          const o = x * 3; R += 0.25 * mf * EX[o]; Gc += 0.25 * mf * EX[o + 1]; B += 0.25 * mf * EX[o + 2];
        } else {
          const o = ((G - 1) * W + x) * 3; R += 0.25 * mf * EX[o]; Gc += 0.25 * mf * EX[o + 1]; B += 0.25 * mf * EX[o + 2];
        }
      }
      if (side >= 0) {
        let f;
        if (kind === 0) f = 0.5 + 0.5 * min(1, fl[g * 2 + side] * 0.7);
        else if (kind === 1) f = 0.5 + 0.5 * min(1, 0.35 * ((k > 0 ? fl[(k - 1) * 2 + side] : 0) + (k < G ? fl[k * 2 + side] : 0)));
        else f = 0.5;
        f *= (x === 0 || x === W - 1) ? 0.6 : 1;
        R = R * 0.3 + ER * f; Gc = Gc * 0.3 + EG * f; B = B * 0.3 + EB * f;
      }
      display.setPixel(x, y, R > 255 ? 255 : R, Gc > 255 ? 255 : Gc, B > 255 ? 255 : B);
    }
  }
}
