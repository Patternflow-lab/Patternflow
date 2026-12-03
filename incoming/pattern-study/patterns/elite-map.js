// ===== Patternflow pattern =====
// Title:   Elite Map
// Family:  qualitydiversity
// Idea:    A MAP-Elites archive filling in live: a mosaic of square cells, one per kind of behaviour, each coloured by the fitness of the best solution found for it (indigo, violet, magenta, orange, pale gold), growing like a colony out of one seed cell into the silhouette of what the solutions can reach, flashing white where a better child takes a cell, while three wandering targets keep every elite going stale and falling meteors wipe out patches that the neighbours then grow back.
// Author:  patternflow-lab
// Date:    2026-12-03
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: MAP-Elites, the quality-diversity algorithm of Jean-Baptiste Mouret and Jeff Clune ("Illuminating search spaces by mapping elites", 2015, from memory); the planar arm with a few joints whose hand position is the behaviour is the standard testbed of that line of work (from memory). The three genome to behaviour maps, the wandering targets, the live re-scoring of elites, the flash, the meteors and the LED rendering are original.
// Round:   331
// ===============================
// @matrix 64x128
// @knobs Terrain=1..3, Mutation=1..8, Cells=12..32, Drift=0..1
//
// Knob 1: Terrain. 1 to 3, opening at 1. Which map from genome to behaviour fills the archive, and so what silhouette the colony takes: at 1 a six-joint planar arm whose hand position is the behaviour (a tall ring with a hole in the middle), at 2 eight numbers fed to four rotors that turn at 1, -3, 5 and -7 times one angle (an X shaped butterfly with four lobes reaching into the corners), at 3 a spiral map (two stacked swirls with two arms each, turning opposite ways). The terrain changes when the knob passes 1.56 or 2.56 going up and 2.44 or 1.44 going down; the colony then restarts from one seed cell, 15 s of growth are played at once, and the old picture dissolves over 0.6 s.
// Knob 2: Mutation. 1 to 8, opening at 2. How far a child's genes stray from its parent's: a Gaussian step of 0.02 x Mutation^1.25 of the gene range, times 0.55 on terrain 1, 3 on terrain 2 and 3.2 on terrain 3 (the arm throws its hand a long way per gene step). On terrain 1 that is 0.011 at 1, 0.026 at 2 and 0.15 at 8. Small steps give smooth colour gradients and a colony that creeps outward a cell at a time; large ones fill cells fast and leave a ragged, speckled archive whose colours jump from cell to cell.
// Knob 3: Cells. 12 to 32, opening at 12. How many cells span the 64 LED width, so the archive resolution and twice that many rows: 12 gives cells 5.3 LED apart (4 to 5 LED squares with a black LED between), 16 gives 4 (3 LED squares), 22 gives 2.9 and above that the gap is gone, 32 gives 2 LED squares merging into a fine mosaic. The archive is rebinned at once and the elites are kept; where two land in one cell the fitter stays.
// Knob 4: Drift. 0 to 1, opening at 0.06. How far the three targets the fitness is measured against wander from their resting poses and how fast: at 0 each gene strays about 0.1 of its range with a memory of 15 s, so the bright spots of the colour landscape move slowly around the map; at 1 about 0.3 with a memory of 5.5 s, the spots sweep across the silhouette, stale elites turn dark and are replaced, and colour churns through the whole figure.
//
// How it works. The archive is a grid of cols x 2 cols square cells covering the whole panel, each cell
// holding at most one elite, a genome of 6 or 8 numbers in 0..1. A step picks a filled cell at random,
// copies its genome, nudges each gene (half of them, and at least one) by the Gaussian of Knob 2, reflected
// at 0 and 1, and works out where the child lands. The map from genome to behaviour (bx, by), both 0 to 1,
// is the terrain. The child takes the cell if it is empty (a new cell, full flash) or if its fitness is at
// least the elite's (a replacement, a flash that grows with the gain).
//
// Fitness is 1 - 3.1 x the root mean square distance from the genome to the nearest of three target
// genomes, so the landscape has three peaks. A target is the terrain's resting pose plus an offset of its
// own (a Gaussian of 0.15 per gene, drawn when the terrain starts) plus a wander: each gene's wander is a
// mean-reverting random walk with a std of 0.55, held to +-1.3, scaled by 1.2 x (0.16 + 0.30 x Drift), and
// run at (0.8 + 1.4 x Drift) / 12 per second. It never repeats. The targets ease toward their positions at
// 4 per second. An elite's fitness is worked out again against the current targets whenever it is shown or
// compared, so the colour landscape follows the targets at once and stale elites lose to fresh children.
// Resting poses: terrain 1 all genes at 0.5 (a straight arm); terrain 2 the rotor sizes at 0.55 to 0.65;
// terrain 3 radius 0.62 and the upper swirl.
//
// Terrain 1: joint angles (gene - 0.5) x 2 pi, link lengths 0.62, 0.12, 0.10, 0.07, 0.05, 0.04; the hand
// (x, y) goes to (0.5 + 0.497 x, 0.5 + 0.497 y) of the panel's width and height, so the disc of reach is
// stretched to fill the portrait panel. The long first link leaves a hole 0.24 of the reach across.
// Terrain 2: g0 is an angle t, g1 to g4 scale four rotors of reach 0.50, 0.32, 0.12 and 0.06 (0.08 to 1
// of each), g5 to g7 shift the phase of the last three by up to 0.45 rad; the sum of rotors turning at 1,
// -3, 5 and -7 times t is turned 45 degrees and stretched by 1.38. Terrain 3: g0 is the radius, g2 picks one
// of two arms (an integer step, which is where leaps between arms come from), g3 is the offset across the
// arm (up to 0.65 rad), g4 picks the upper or the lower swirl, g1 sets the winding (3.0 +- 0.4 rad over the
// radius), g5 to g7 blur the position a little. Each swirl is 64 LED across, one above the other.
//
// The colour of a cell is its fitness stretched between the 4th and 98.5th percentile of all elites
// (smoothed over 1.5 s, at least 0.12 of fitness apart), so the whole ramp is used however settled the
// archive is. Ramp: (30,14,82), (74,20,128), (136,30,168), (214,36,140), (255,110,40), (255,190,70),
// (255,236,170). Each time a cell is picked as parent its colour is re-measured with a Gaussian error of
// 0.05 of the ramp, so settled cells still shimmer. A cell eases toward its colour at 7 per second and, below
// a pitch of 3.6 LED, leans up to 0.45 toward its filled neighbours so a large Mutation does not scatter
// into confetti. An empty cell is (12,8,30). A flash blends a cell 60 percent toward white and fades over
// 0.25 s. Cells are drawn from rounded edges, so at a pitch that is not a whole number some are one LED
// wider. The gap is a black LED on the right and bottom of each cell at a pitch of 4.1 or more and fades
// to nothing at 2.9.
//
// Meteors. Every 9 to 40 s a random filled cell becomes the centre of a circle 7.7 to 22 LED in radius
// (0.12 to 0.35 of the panel width, but at most 0.55 of the archive's own radius plus 3 LED), and the
// elites inside are removed, never leaving fewer than 12 and never struck below 40. They go out in a white
// flash and a 0.35 s fade. The neighbours that survive grow the hole back. They keep coming at every knob
// setting, so no archive ends up frozen and fully polished.
//
// Speed. 60 + 0.3 x (cell count) steps a second: 146 at 12 cells across, 674 at 32. At the first frame 75 s
// of that are played at once (up to 300 s when Mutation is small, so a slow colony is still grown), with no
// meteor in the last 20 s, so the picture opens on a grown map with a living edge.

const W = 64, H = 128, NG = 8, NT = 3, MAXC = 32 * 64, NBIN = 128;
const { floor, sin, cos, sqrt, abs, min, max, exp, PI, random, round } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const gauss = () => (random() + random() + random() + random() - 2) * 1.732;

const NGENES = [0, 6, 8, 8];
const JIT = 0.05;
const SIGS = [0, 0.55, 3, 3.2];
const MEAN = [
  null,
  [0.5, 0.5, 0.5, 0.5, 0.5, 0.5],
  [0.5, 0.65, 0.65, 0.6, 0.55, 0.5, 0.5, 0.5],
  [0.62, 0.5, 0.5, 0.5, 0.3, 0.5, 0.5, 0.5],
];
const ARM_L = [0.62, 0.12, 0.10, 0.07, 0.05, 0.04];
const ROT_M = [1, -3, 5, -7];
const ROT_A = [0.50, 0.32, 0.12, 0.06];

const STOPS = [
  [0, 30, 14, 82], [0.17, 74, 20, 128], [0.34, 136, 30, 168], [0.52, 214, 36, 140],
  [0.72, 255, 110, 40], [0.88, 255, 190, 70], [1, 255, 236, 170],
];
const EMPTY = [12, 8, 30];

const RAMP = new Float32Array(256 * 3);
for (let i = 0; i < 256; i++) {
  const t = i / 255;
  let s = 0;
  while (s < STOPS.length - 2 && t > STOPS[s + 1][0]) s++;
  const a = STOPS[s], b = STOPS[s + 1];
  const f = cl((t - a[0]) / (b[0] - a[0]), 0, 1);
  for (let c = 0; c < 3; c++) RAMP[i * 3 + c] = a[1 + c] + (b[1 + c] - a[1 + c]) * f;
}

// genome -> behaviour, written to BX, BY (0..1, the panel's width and height)
let BX = 0, BY = 0;
function behave(t, g, o) {
  if (t === 1) {
    let a = 0, x = 0, y = 0;
    for (let i = 0; i < 6; i++) {
      a += (g[o + i] - 0.5) * TAU;
      x += ARM_L[i] * cos(a);
      y += ARM_L[i] * sin(a);
    }
    BX = 0.5 + 0.497 * x;
    BY = 0.5 + 0.497 * y;
  } else if (t === 2) {
    const th = g[o] * TAU;
    let x = 0, y = 0;
    for (let j = 0; j < 4; j++) {
      const ph = ROT_M[j] * th + (j > 0 ? 0.9 * (g[o + 4 + j] - 0.5) : 0);
      const a = ROT_A[j] * (0.08 + 0.92 * g[o + 1 + j]);
      x += a * cos(ph);
      y += a * sin(ph);
    }
    BX = 0.5 + 0.485 * (x - y);
    BY = 0.5 + 0.485 * (x + y);
  } else {
    const low = g[o + 4] > 0.5;
    const rho = 0.04 + 0.96 * g[o] + 0.06 * (g[o + 7] - 0.5);
    const arm = floor(g[o + 2] * 2) * PI;
    const tw = (3.0 + 0.8 * (g[o + 1] - 0.5)) * rho;
    const ang = arm + (low ? -tw : tw) + (g[o + 3] - 0.5) * 1.3 * (0.4 + 0.6 * rho);
    BX = 0.5 + 0.497 * rho * cos(ang) + 0.05 * (g[o + 5] - 0.5);
    BY = (low ? 0.745 : 0.255) + 0.248 * rho * sin(ang) + 0.025 * (g[o + 6] - 0.5);
  }
}

function fitness(P, g, o) {
  const ng = P.ng, tau = P.tau;
  let best = 1e9;
  for (let k = 0; k < NT; k++) {
    let s = 0;
    const t0 = k * NG;
    for (let i = 0; i < ng; i++) {
      const d = g[o + i] - tau[t0 + i];
      s += d * d;
    }
    if (s < best) best = s;
  }
  return 1 - sqrt(best / ng) * 3.1;
}

function addCell(P, c) {
  P.pos[c] = P.nf;
  P.list[P.nf++] = c;
  P.has[c] = 1;
}
function removeCell(P, c) {
  const p = P.pos[c];
  const last = P.list[--P.nf];
  P.list[p] = last;
  P.pos[last] = p;
  P.has[c] = 0;
}

function setGrid(P, cols) {
  // keep every elite and put it into the new grid, the fitter one where two meet
  const n = P.nf;
  const tmp = P.tmp;
  for (let i = 0; i < n; i++) {
    const c = P.list[i];
    for (let k = 0; k < NG; k++) tmp[i * NG + k] = P.gen[c * NG + k];
  }
  for (let c = 0; c < MAXC; c++) {
    P.has[c] = 0; P.flash[c] = 0; P.dying[c] = 0; P.val[c] = 0;
  }
  P.nf = 0;
  P.cols = cols;
  P.rows = cols * 2;
  P.cells = cols * cols * 2;
  P.pitch = W / cols;
  for (let i = 0; i <= cols; i++) P.ex[i] = round(i * P.pitch);
  for (let j = 0; j <= P.rows; j++) P.ey[j] = round(j * P.pitch);
  P.gapDepth = cl((P.pitch - 2.9) / 1.2, 0, 1);
  P.rate = 60 + 0.3 * P.cells;
  for (let i = 0; i < n; i++) {
    behave(P.terr, tmp, i * NG);
    if (BX < 0 || BX >= 1 || BY < 0 || BY >= 1) continue;
    const c = floor(BY * P.rows) * cols + floor(BX * cols);
    if (!P.has[c]) {
      addCell(P, c);
      for (let k = 0; k < NG; k++) P.gen[c * NG + k] = tmp[i * NG + k];
    } else if (fitness(P, tmp, i * NG) > fitness(P, P.gen, c * NG)) {
      for (let k = 0; k < NG; k++) P.gen[c * NG + k] = tmp[i * NG + k];
    }
  }
  P.snapVal = true;
}

function seed(P) {
  const m = MEAN[P.terr];
  const g = P.child;
  for (let tries = 0; tries < 80; tries++) {
    for (let i = 0; i < NG; i++) g[i] = cl(m[i % m.length] + 0.14 * gauss(), 0.02, 0.98);
    behave(P.terr, g, 0);
    if (BX >= 0.05 && BX < 0.95 && BY >= 0.05 && BY < 0.95) break;
  }
  const c = floor(BY * P.rows) * P.cols + floor(BX * P.cols);
  for (let k = 0; k < NG; k++) P.gen[c * NG + k] = g[k];
  addCell(P, c);
  P.val[c] = 0.5;
}

function reset(P, terr) {
  P.terr = terr;
  P.ng = NGENES[terr];
  for (let c = 0; c < MAXC; c++) {
    P.has[c] = 0; P.flash[c] = 0; P.dying[c] = 0; P.val[c] = 0;
  }
  P.nf = 0;
  newTargets(P);
  targetAt(P, 0, 0.05);
  for (let j = 0; j < NT * NG; j++) P.tau[j] = P.tauT[j];
  seed(P);
}

// three targets, each a pose of its own around the terrain's resting pose
function newTargets(P) {
  for (let j = 0; j < NT * NG; j++) P.off[j] = 0.15 * gauss();
}

function targetAt(P, drift, dt) {
  const amp = 0.16 + 0.30 * drift;
  const m = MEAN[P.terr];
  // each gene of each target wanders as a mean-reverting random walk with a 12 s memory, std about 0.55, never periodic
  const k = dt * (0.8 + 1.4 * drift);
  const rev = k / 12, kick = sqrt(2 * rev) * 0.55;
  for (let n = 0; n < NT; n++) {
    for (let i = 0; i < P.ng; i++) {
      const j = n * NG + i;
      let w = P.wv[j];
      w += -w * rev + kick * gauss();
      w = w < -1.3 ? -1.3 : w > 1.3 ? 1.3 : w;
      P.wv[j] = w;
      P.tauT[j] = cl(m[i] + P.off[j] + amp * w * 1.2, 0.03, 0.97);
    }
  }
}

function step(P) {
  const ng = P.ng, sg = P.sigma, G = P.child, cols = P.cols, rows = P.rows;
  const pc = P.list[(random() * P.nf) | 0];
  const po = pc * NG;
  P.jit[pc] = JIT * gauss();
  const hit = (random() * ng) | 0;
  for (let i = 0; i < ng; i++) {
    let v = P.gen[po + i];
    if (i === hit || random() < 0.5) {
      v += sg * gauss();
      if (v < 0) v = -v;
      if (v > 1) v = 2 - v;
      if (v < 0) v = 0;
    }
    G[i] = v;
  }
  behave(P.terr, G, 0);
  if (BX < 0 || BX >= 1 || BY < 0 || BY >= 1) return;
  const c = floor(BY * rows) * cols + floor(BX * cols);
  const fc = fitness(P, G, 0);
  if (!P.has[c]) {
    addCell(P, c);
    for (let k = 0; k < NG; k++) P.gen[c * NG + k] = G[k];
    P.flash[c] = 1;
    P.dying[c] = 0;
    P.val[c] = P.fitT(P, fc);
  } else {
    const fe = fitness(P, P.gen, c * NG);
    if (fc > fe) {
      for (let k = 0; k < NG; k++) P.gen[c * NG + k] = G[k];
      const fl = min(1, 0.3 + 4 * (fc - fe));
      if (fl > P.flash[c]) P.flash[c] = fl;
    }
  }
}

function meteor(P) {
  if (P.nf < 40) return;
  const cx0 = P.list[(random() * P.nf) | 0];
  const mx = ((cx0 % P.cols) + 0.5) * P.pitch, my = (floor(cx0 / P.cols) + 0.5) * P.pitch;
  const reach = sqrt((P.nf * P.pitch * P.pitch) / PI);
  const r = min(W * (0.12 + 0.23 * random()), 0.55 * reach + 3);
  const r2 = r * r;
  const keep = 12;
  for (let i = P.nf - 1; i >= 0; i--) {
    if (P.nf <= keep) break;
    const c = P.list[i];
    const x = ((c % P.cols) + 0.5) * P.pitch - mx, y = (floor(c / P.cols) + 0.5) * P.pitch - my;
    if (x * x + y * y < r2) {
      removeCell(P, c);
      P.dying[c] = 1;
      P.flash[c] = 1;
    }
  }
}

// one slice of simulated time: the target, a batch of steps, the meteor clock
function sim(P, dt, drift, direct) {
  targetAt(P, drift, dt);
  const a = direct ? 1 : min(1, dt * 4);
  for (let j = 0; j < NT * NG; j++) P.tau[j] += (P.tauT[j] - P.tau[j]) * a;
  P.acc += P.rate * dt;
  const n = floor(P.acc);
  P.acc -= n;
  if (P.nf > 0) for (let i = 0; i < n; i++) step(P);
  P.mt -= dt;
  if (P.mt <= 0) {
    meteor(P);
    P.mt = 9 + 31 * random();
  }
}

// fitness to ramp position, with the smoothed percentile range
function normalise(P, dt, direct) {
  const hist = P.hist, nf = P.nf;
  if (nf < 2) return;
  hist.fill(0);
  for (let i = 0; i < nf; i++) {
    const c = P.list[i];
    const f = fitness(P, P.gen, c * NG);
    P.fit[c] = f;
    let b = floor(((f + 0.6) / 1.6) * NBIN);
    b = b < 0 ? 0 : b >= NBIN ? NBIN - 1 : b;
    hist[b]++;
  }
  let acc = 0, lo = -0.6, hi = 1.0;
  const qlo = 0.04 * nf, qhi = 0.985 * nf;
  let gotLo = false;
  for (let b = 0; b < NBIN; b++) {
    acc += hist[b];
    if (!gotLo && acc >= qlo) { lo = -0.6 + (b / NBIN) * 1.6; gotLo = true; }
    if (acc >= qhi) { hi = -0.6 + ((b + 1) / NBIN) * 1.6; break; }
  }
  if (hi < lo + 0.12) hi = lo + 0.12;
  const a = direct ? 1 : 1 - exp(-dt / 1.5);
  P.lo += (lo - P.lo) * a;
  P.hi += (hi - P.hi) * a;
}

export function setup(params) {
  const P = params;
  P.gen = new Float32Array(MAXC * NG);
  P.tmp = new Float32Array(MAXC * NG);
  P.has = new Uint8Array(MAXC);
  P.list = new Int16Array(MAXC);
  P.pos = new Int16Array(MAXC);
  P.val = new Float32Array(MAXC);
  P.flash = new Float32Array(MAXC);
  P.dying = new Float32Array(MAXC);
  P.fit = new Float32Array(MAXC);
  P.jit = new Float32Array(MAXC);
  P.cr = new Float32Array(MAXC);
  P.cg = new Float32Array(MAXC);
  P.cb = new Float32Array(MAXC);
  P.ex = new Int16Array(33);
  P.ey = new Int16Array(65);
  P.child = new Float32Array(NG);
  P.hist = new Float32Array(NBIN);
  P.tau = new Float32Array(NT * NG);
  P.tauT = new Float32Array(NT * NG);
  P.off = new Float32Array(NT * NG);
  P.fb = new Uint8ClampedArray(W * H * 3);
  P.snap = new Uint8ClampedArray(W * H * 3);
  P.xf = 0;
  P.nf = 0;
  P.acc = 0;
  P.mt = 14;
  P.lo = 0.2;
  P.hi = 0.9;
  P.sigma = 0.08;
  P.snapVal = false;
  P.terr = 1;
  P.ng = 6;
  P.cols = 12;
  P.fitT = (Q, f) => cl((f - Q.lo) / max(0.12, Q.hi - Q.lo), 0, 1);
  P.wv = new Float32Array(NT * NG);
  for (let j = 0; j < NT * NG; j++) P.wv[j] = 0.55 * gauss();
  P.ready = false;
}

// play `seconds` of growth at once, then settle the colours where they are
function warm(P, seconds, cap, drift) {
  const dt = 0.05;
  const slow = P.sigma > 0 ? 0.0476 * SIGS[P.terr] / P.sigma : 1;
  const n = round(min(cap, seconds * max(1, slow)) / dt);
  const hold = n - round(20 / dt);
  for (let i = 0; i < n; i++) {
    // no meteor in the last 20 s of the warm-up, so the picture opens on a grown map
    if (i >= hold) P.mt = max(P.mt, 1);
    sim(P, dt, drift, true);
  }
  P.mt = 9 + 6 * random();
  normalise(P, dt, true);
  P.snapVal = true;
}

export function update(dt, input, params) {
  const P = params;
  const k = input.knobValues || [1, 2, 12, 0.06];
  if (dt > 0.1) dt = 0.1;
  if (dt <= 0) dt = 1 / 30;
  const terrK = cl(k[0], 1, 3), drift = cl(k[3], 0, 1);
  const cols = cl(round(k[2]), 12, 32);

  if (!P.ready) {
    P.ready = true;
    P.terr = round(terrK);
    P.ng = NGENES[P.terr];
    P.sigma = 0.02 * Math.pow(cl(k[1], 1, 8), 1.25) * SIGS[P.terr];
    setGrid(P, cols);
    P.nf = 0;
    newTargets(P);
    targetAt(P, drift, 0.05);
    for (let j = 0; j < NT * NG; j++) P.tau[j] = P.tauT[j];
    seed(P);
    warm(P, 75, 300, drift);
  } else if (round(terrK) !== P.terr && abs(terrK - P.terr) > 0.56) {
    P.snap.set(P.fb);
    P.xf = 1;
    P.terr = round(terrK);
    P.ng = NGENES[P.terr];
    P.sigma = 0.02 * Math.pow(cl(k[1], 1, 8), 1.25) * SIGS[P.terr];
    reset(P, P.terr);
    warm(P, 15, 75, drift);
  } else if (cols !== P.cols) {
    setGrid(P, cols);
    normalise(P, dt, true);
  }

  P.sigma = 0.02 * Math.pow(cl(k[1], 1, 8), 1.25) * SIGS[P.terr];
  sim(P, dt, drift, false);
  normalise(P, dt, false);

  // colours
  const cells = P.cells, span = max(0.12, P.hi - P.lo), inv = 1 / span;
  const ease = 1 - exp(-dt * 7), fadeF = dt * 4, fadeD = dt * 2.9;
  const blur = cl((3.6 - P.pitch) / 1.6, 0, 0.45);
  const snapAll = P.snapVal;
  P.snapVal = false;
  for (let c = 0; c < cells; c++) {
    let r, g, b;
    if (P.has[c]) {
      let t = (P.fit[c] - P.lo) * inv + P.jit[c];
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      if (snapAll) P.val[c] = t;
      else P.val[c] += (t - P.val[c]) * ease;
      let tv = P.val[c];
      if (blur > 0) {
        // fine cells lean toward their filled neighbours so a large Mutation does not scatter into confetti
        const x = c % P.cols;
        let sum = 0, cnt = 0;
        if (x > 0 && P.has[c - 1]) { sum += P.val[c - 1]; cnt++; }
        if (x < P.cols - 1 && P.has[c + 1]) { sum += P.val[c + 1]; cnt++; }
        if (c >= P.cols && P.has[c - P.cols]) { sum += P.val[c - P.cols]; cnt++; }
        if (c + P.cols < cells && P.has[c + P.cols]) { sum += P.val[c + P.cols]; cnt++; }
        if (cnt > 0) tv += (sum / cnt - tv) * blur;
      }
      const i = floor(tv * 255) * 3;
      r = RAMP[i]; g = RAMP[i + 1]; b = RAMP[i + 2];
    } else {
      r = EMPTY[0]; g = EMPTY[1]; b = EMPTY[2];
      const d = P.dying[c];
      if (d > 0) {
        const i = floor(P.val[c] * 255) * 3;
        r += (RAMP[i] - r) * d; g += (RAMP[i + 1] - g) * d; b += (RAMP[i + 2] - b) * d;
        P.dying[c] = d > fadeD ? d - fadeD : 0;
      }
    }
    const fl = P.flash[c];
    if (fl > 0) {
      const m = 0.6 * fl;
      r += (255 - r) * m; g += (255 - g) * m; b += (255 - b) * m;
      P.flash[c] = fl > fadeF ? fl - fadeF : 0;
    }
    P.cr[c] = r; P.cg[c] = g; P.cb[c] = b;
  }
  if (P.xf > 0) P.xf = P.xf > dt / 0.6 ? P.xf - dt / 0.6 : 0;
}

export function draw(display, params, time) {
  const P = params;
  if (!P.ready) {
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) display.setPixel(x, y, 0, 0, 0);
    return;
  }
  const fb = P.fb, cols = P.cols, rows = P.rows, ex = P.ex, ey = P.ey;
  const keep = 1 - P.gapDepth;
  for (let j = 0; j < rows; j++) {
    const y0 = ey[j], y1 = ey[j + 1];
    for (let i = 0; i < cols; i++) {
      const c = j * cols + i;
      const x0 = ex[i], x1 = ex[i + 1];
      const r = P.cr[c], g = P.cg[c], b = P.cb[c];
      for (let y = y0; y < y1; y++) {
        const gy = y === y1 - 1;
        let o = (y * W + x0) * 3;
        for (let x = x0; x < x1; x++) {
          const m = gy || x === x1 - 1 ? keep : 1;
          fb[o++] = r * m; fb[o++] = g * m; fb[o++] = b * m;
        }
      }
    }
  }
  const xf = P.xf;
  const e = xf * xf * (3 - 2 * xf);
  const sn = P.snap;
  let o = 0;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++, o += 3) {
      let r = fb[o], g = fb[o + 1], b = fb[o + 2];
      if (xf > 0) {
        r += (sn[o] - r) * e; g += (sn[o + 1] - g) * e; b += (sn[o + 2] - b) * e;
      }
      display.setPixel(x, y, r | 0, g | 0, b | 0);
    }
  }
}
