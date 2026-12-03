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
// Knob 4: Drift. 0 to 1, opening at 0.06. How far the three targets the fitness is measured against wander from their resting poses and how fast: at 0 each gene strays about 0.1 of its range with a memory of 11 s, so the bright spots of the colour landscape move slowly around the map; at 1 about 0.3 with a memory of 5.5 s, the spots sweep across the silhouette, stale elites turn dark and are replaced, and colour churns through the whole figure.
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
// own (a bell of 0.15 per gene, drawn when the terrain starts) plus a wander: each gene's wander is a
// mean-reverting random walk with a std of 0.55, held to +-1.3, scaled by 1.2 x (0.16 + 0.30 x Drift), and
// run at (1.1 + 1.1 x Drift) / 12 per second. It never repeats. The targets ease toward their positions at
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
// 0.09 of the ramp, so settled cells still shimmer. A cell eases toward its colour at 7 per second and, below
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
//
// Numbers. Everything runs in integers so the device twin (elite-map.h) draws the same pictures from the same
// random draws: genes are 0 to 65535, phases 65536 to the turn, fitness Q13, time in microseconds. The sine is a
// parabola with one correction step (under 0.1 percent off), not Math.sin. A Gaussian is the sum of four 7-bit
// pieces of one 32-bit draw, centred, with a std of 74 of 512, so every random number costs one draw and
// setup() draws none. The twin's esp_random() stands where Math.random() does here.

const W = 64, H = 128, NG = 8, NT = 3, MAXC = 2048, NBIN = 128;
const NGENES = [0, 6, 8, 8];
// Mutation scale per terrain, Q8 (0.55, 3, 3.2)
const SIGQ8 = [0, 141, 768, 819];
// resting pose of the targets per terrain, Q16
const MEAN = [
  null,
  [32768, 32768, 32768, 32768, 32768, 32768, 32768, 32768],
  [32768, 42598, 42598, 39322, 36044, 32768, 32768, 32768],
  [40632, 32768, 32768, 32768, 19661, 32768, 32768, 32768],
];
const ARM_L = [2540, 492, 410, 287, 205, 164]; // Q12, 0.62 0.12 0.10 0.07 0.05 0.04
const ROT_M = [1, -3, 5, -7];
const ROT_A = [32768, 20972, 7864, 3932]; // Q16, 0.50 0.32 0.12 0.06

// colour ramp, 256 steps built from these stops with integer steps
const STOP_POS = [0, 43, 87, 133, 184, 224, 255];
const STOP_COL = [[30, 14, 82], [74, 20, 128], [136, 30, 168], [214, 36, 140], [255, 110, 40], [255, 190, 70], [255, 236, 170]];
const EMPTY = [12, 8, 30];
const RAMP = new Uint8Array(256 * 3);
for (let i = 0; i < 256; i++) {
  let s = 0;
  while (s < 5 && i > STOP_POS[s + 1]) s++;
  const a = STOP_COL[s], b = STOP_COL[s + 1], span = STOP_POS[s + 1] - STOP_POS[s];
  for (let c = 0; c < 3; c++) RAMP[i * 3 + c] = a[c] + ((((b[c] - a[c]) * (i - STOP_POS[s])) / span) | 0);
}

// one 32-bit random draw; the twin's esp_random()
const rnd32 = () => Math.floor(Math.random() * 4294967296);

// a draw as a bell: four 7-bit pieces summed, centred, a std of about 74
const bell = (r) => (r & 127) + ((r >>> 7) & 127) + ((r >>> 14) & 127) + ((r >>> 21) & 127) - 254;

function isqrt(n) {
  let r = 0, b = 1 << 30;
  while (b > n) b >>= 2;
  while (b) {
    if (n >= r + b) {
      n -= r + b;
      r = (r >> 1) + b;
    } else r >>= 1;
    b >>= 2;
  }
  return r;
}

// sine of a phase (65536 to the turn) in Q14: a parabola with one correction step, error under 0.1 percent
function isin(p) {
  p &= 65535;
  const t = p & 32767;
  let y = (t * (32768 - t)) >> 14;
  y += ((((y * y) >> 14) - y) * 3686) >> 14;
  return p < 32768 ? y : -y;
}
const icos = (p) => isin(p + 16384);

// genome -> behaviour, written to BX, BY (Q16 of the panel's width and height)
let BX = 0, BY = 0;
function behave(t, g, o) {
  if (t === 1) {
    let a = 0, x = 0, y = 0;
    for (let i = 0; i < 6; i++) {
      a = (a + g[o + i] - 32768) & 65535;
      x += ARM_L[i] * icos(a);
      y += ARM_L[i] * isin(a);
    }
    BX = 32768 + (((x >> 12) * 2035) >> 10);
    BY = 32768 + (((y >> 12) * 2035) >> 10);
  } else if (t === 2) {
    const th = g[o];
    let x = 0, y = 0;
    for (let j = 0; j < 4; j++) {
      const ph = (ROT_M[j] * th + (j > 0 ? ((g[o + 4 + j] - 32768) * 9387) >> 16 : 0)) & 65535;
      const f = 5243 + ((g[o + 1 + j] * 15073) >> 14);
      const a = (ROT_A[j] * f) >> 16;
      x += (a * icos(ph)) >> 14;
      y += (a * isin(ph)) >> 14;
    }
    BX = 32768 + ((((x - y) >> 1) * 31785) >> 15);
    BY = 32768 + ((((x + y) >> 1) * 31785) >> 15);
  } else {
    const low = g[o + 4] > 32768;
    let rho = 2621 + ((g[o] * 15729) >> 14) + (((g[o + 7] - 32768) * 3932) >> 16);
    rho = rho < 0 ? 0 : rho > 65535 ? 65535 : rho;
    const arm = g[o + 2] >= 32768 ? 32768 : 0;
    const tw = ((rho >> 1) * (31294 + (((g[o + 1] - 32768) * 8343) >> 16))) >> 15;
    const offs = ((((g[o + 3] - 32768) * 13559) >> 16) * (26214 + ((rho * 9830) >> 14))) >> 16;
    const ang = (arm + (low ? -tw : tw) + offs) & 65535;
    const rc = (rho * icos(ang)) >> 14, rs = (rho * isin(ang)) >> 14;
    BX = 32768 + (((rc >> 1) * 32571) >> 15) + (((g[o + 5] - 32768) * 3277) >> 16);
    BY = (low ? 48824 : 16712) + (((rs >> 1) * 16253) >> 15) + (((g[o + 6] - 32768) * 1638) >> 16);
  }
}

// squared distance (shifted down by 3 bits a gene) to the nearest of the three targets
function dist(P, g, o) {
  const ng = P.ng, tau = P.tau;
  let best = 0x7fffffff;
  for (let k = 0; k < NT; k++) {
    let s = 0;
    const t0 = k * NG;
    for (let i = 0; i < ng; i++) {
      const d = (g[o + i] - tau[t0 + i]) >> 3;
      s += d * d;
    }
    if (s < best) best = s;
  }
  return best;
}
// root mean square of such a sum, Q13
const rmsOf = (P, s) => isqrt((s / P.ng) | 0);
// fitness, Q13: 1 - 3.1 x rms
const fitOf = (rms) => 8192 - ((rms * 25395) >> 13);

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

function clearAll(P) {
  for (let c = 0; c < MAXC; c++) {
    P.has[c] = 0; P.flash[c] = 0; P.dying[c] = 0; P.val[c] = 0;
  }
  P.nf = 0;
}

// the cell a behaviour falls in, or -1
function cellOf(P) {
  if (BX < 0 || BX >= 65536 || BY < 0 || BY >= 65536) return -1;
  return ((BY * P.rows) >> 16) * P.cols + ((BX * P.cols) >> 16);
}

function setGrid(P, cols) {
  // keep every elite and put it into the new grid, the fitter one where two meet
  const n = P.nf;
  const tmp = P.tmp;
  for (let i = 0; i < n; i++) {
    const c = P.list[i];
    for (let k = 0; k < NG; k++) tmp[i * NG + k] = P.gen[c * NG + k];
  }
  clearAll(P);
  P.cols = cols;
  P.rows = cols * 2;
  P.cells = cols * cols * 2;
  for (let i = 0; i <= cols; i++) P.ex[i] = ((i * 128 + cols) / (2 * cols)) | 0;
  for (let j = 0; j <= P.rows; j++) P.ey[j] = ((j * 128 + cols) / (2 * cols)) | 0;
  const pitch = ((64 * 256) / cols) | 0;
  P.pitch = pitch;
  P.gapDepth = Math.max(0, Math.min(256, (((pitch - 742) * 256) / 307) | 0));
  P.blur = Math.max(0, Math.min(115, (((922 - pitch) * 256) / 410) | 0));
  P.rate = 60 + (((P.cells * 3) / 10) | 0);
  for (let i = 0; i < n; i++) {
    behave(P.terr, tmp, i * NG);
    const c = cellOf(P);
    if (c < 0) continue;
    if (!P.has[c]) {
      addCell(P, c);
      for (let k = 0; k < NG; k++) P.gen[c * NG + k] = tmp[i * NG + k];
    } else if (dist(P, tmp, i * NG) < dist(P, P.gen, c * NG)) {
      for (let k = 0; k < NG; k++) P.gen[c * NG + k] = tmp[i * NG + k];
    }
  }
  P.snapVal = true;
}

function seed(P) {
  const m = MEAN[P.terr];
  const g = P.child;
  for (let tries = 0; tries < 80; tries++) {
    for (let i = 0; i < NG; i++) {
      const v = m[i] + (((bell(rnd32()) * 9175) / 74) | 0);
      g[i] = v < 1311 ? 1311 : v > 64224 ? 64224 : v;
    }
    behave(P.terr, g, 0);
    if (BX >= 3277 && BX < 62259 && BY >= 3277 && BY < 62259) break;
  }
  let c = cellOf(P);
  if (c < 0) c = (P.rows >> 1) * P.cols + (P.cols >> 1);
  for (let k = 0; k < NG; k++) P.gen[c * NG + k] = g[k];
  addCell(P, c);
  P.val[c] = 32768;
}

// three targets, each a pose of its own around the terrain's resting pose
function newTargets(P) {
  for (let j = 0; j < NT * NG; j++) P.off[j] = ((bell(rnd32()) * 9830) / 74) | 0;
}

function targetAt(P, us, drift16) {
  const m = MEAN[P.terr];
  const amp = 12583 + ((drift16 * 23593) >> 16);
  const spd = 1100 + ((drift16 * 1153) >> 16);
  const rev = ((us * spd) / 187500) | 0;
  const kick = (isqrt(2 * rev * 65536) * 36045) >> 16;
  for (let n = 0; n < NT; n++) {
    for (let i = 0; i < P.ng; i++) {
      const j = n * NG + i;
      let w = P.wv[j];
      w += -((w * rev) >> 16) + (((kick * bell(rnd32())) / 74) | 0);
      w = w < -85197 ? -85197 : w > 85197 ? 85197 : w;
      P.wv[j] = w;
      const v = m[i] + P.off[j] + (((w >> 1) * amp) >> 15);
      P.tauT[j] = v < 1966 ? 1966 : v > 63570 ? 63570 : v;
    }
  }
}

function tnorm(P, f13) {
  const span = Math.max(983, P.hi - P.lo);
  const t = (((f13 - P.lo) * 65536) / span) | 0;
  return t < 0 ? 0 : t > 65535 ? 65535 : t;
}

function step(P) {
  const ng = P.ng, sg = P.sigma, G = P.child;
  const pc = P.list[Math.floor((rnd32() * P.nf) / 4294967296)];
  const po = pc * NG;
  P.jit[pc] = ((bell(rnd32()) * 5900) / 74) | 0;
  const hit = Math.floor((rnd32() * ng) / 4294967296);
  for (let i = 0; i < ng; i++) {
    const r = rnd32();
    let v = P.gen[po + i];
    if (i === hit || r >>> 31) {
      v += ((bell(r) * sg) / 74) | 0;
      if (v < 0) v = -v;
      if (v > 65535) v = 131070 - v;
      v = v < 0 ? 0 : v > 65535 ? 65535 : v;
    }
    G[i] = v;
  }
  behave(P.terr, G, 0);
  const c = cellOf(P);
  if (c < 0) return;
  const sc = dist(P, G, 0);
  if (!P.has[c]) {
    addCell(P, c);
    for (let k = 0; k < NG; k++) P.gen[c * NG + k] = G[k];
    P.flash[c] = 255;
    P.dying[c] = 0;
    P.val[c] = tnorm(P, fitOf(rmsOf(P, sc)));
  } else {
    const se = dist(P, P.gen, c * NG);
    if (sc < se) {
      for (let k = 0; k < NG; k++) P.gen[c * NG + k] = G[k];
      const gain = ((rmsOf(P, se) - rmsOf(P, sc)) * 25395) >> 13;
      let fl = 77 + (gain >> 3);
      fl = fl > 255 ? 255 : fl;
      if (fl > P.flash[c]) P.flash[c] = fl;
    }
  }
}

function meteor(P) {
  if (P.nf < 40) return;
  const c0 = P.list[Math.floor((rnd32() * P.nf) / 4294967296)];
  const mx = c0 % P.cols, my = (c0 / P.cols) | 0;
  const r = rnd32();
  let rq = 1966 + (((r >>> 16) * 3769) >>> 16); // radius in LED, Q8: 0.12 to 0.35 of the width
  const reach = (isqrt(P.nf * 20861) * P.pitch) >> 8;
  const rmax = ((reach * 141) >> 8) + 768;
  if (rq > rmax) rq = rmax;
  const r2 = rq * rq, p2 = P.pitch * P.pitch;
  for (let i = P.nf - 1; i >= 0; i--) {
    if (P.nf <= 12) break;
    const c = P.list[i];
    const dx = (c % P.cols) - mx, dy = ((c / P.cols) | 0) - my;
    if ((dx * dx + dy * dy) * p2 < r2) {
      removeCell(P, c);
      P.dying[c] = 255;
      P.flash[c] = 255;
    }
  }
}

// one slice of simulated time: the targets, a batch of steps, the meteor clock
function sim(P, us, drift16, direct) {
  targetAt(P, us, drift16);
  const a = direct ? 65536 : Math.min(65536, ((us * 262) / 1000) | 0);
  for (let j = 0; j < NT * NG; j++) {
    if (a >= 65536) P.tau[j] = P.tauT[j];
    else P.tau[j] += ((P.tauT[j] - P.tau[j]) * a) >> 16;
  }
  P.acc += P.rate * us;
  const n = (P.acc / 1000000) | 0;
  P.acc -= n * 1000000;
  if (P.nf > 0) for (let i = 0; i < n; i++) step(P);
  P.mt -= us;
  if (P.mt <= 0) {
    meteor(P);
    P.mt = 9000000 + (rnd32() >>> 12) * 29;
  }
}

// fitness for every elite, and the smoothed 4th to 98.5th percentile the colours are stretched between
function normalise(P, us, direct) {
  const hist = P.hist, nf = P.nf;
  if (nf < 2) return;
  hist.fill(0);
  for (let i = 0; i < nf; i++) {
    const c = P.list[i];
    const f = fitOf(rmsOf(P, dist(P, P.gen, c * NG)));
    P.fit[c] = f;
    let b = (((f + 4915) * 128) / 13107) | 0;
    b = b < 0 ? 0 : b > NBIN - 1 ? NBIN - 1 : b;
    hist[b]++;
  }
  let acc = 0, lo = -4915, hi = 8192, gotLo = false;
  const qlo = (nf * 41) >> 10, qhi = (nf * 1009) >> 10;
  for (let b = 0; b < NBIN; b++) {
    acc += hist[b];
    if (!gotLo && acc >= qlo) { lo = -4915 + (((b * 13107) / 128) | 0); gotLo = true; }
    if (acc >= qhi) { hi = -4915 + ((((b + 1) * 13107) / 128) | 0); break; }
  }
  if (hi < lo + 983) hi = lo + 983;
  if (direct) {
    P.lo = lo;
    P.hi = hi;
  } else {
    const a = (us * 2863) >> 16;
    P.lo += ((lo - P.lo) * a) >> 16;
    P.hi += ((hi - P.hi) * a) >> 16;
  }
}

export function setup(params) {
  const P = params;
  P.gen = new Uint16Array(MAXC * NG);
  P.tmp = new Uint16Array(MAXC * NG);
  P.has = new Uint8Array(MAXC);
  P.list = new Int16Array(MAXC);
  P.pos = new Int16Array(MAXC);
  P.val = new Int32Array(MAXC);
  P.flash = new Uint8Array(MAXC);
  P.dying = new Uint8Array(MAXC);
  P.fit = new Int16Array(MAXC);
  P.jit = new Int16Array(MAXC);
  P.cr = new Uint8Array(MAXC);
  P.cg = new Uint8Array(MAXC);
  P.cb = new Uint8Array(MAXC);
  P.ex = new Int16Array(33);
  P.ey = new Int16Array(65);
  P.child = new Int32Array(NG);
  P.hist = new Int32Array(NBIN);
  P.tau = new Int32Array(NT * NG);
  P.tauT = new Int32Array(NT * NG);
  P.off = new Int32Array(NT * NG);
  P.wv = new Int32Array(NT * NG);
  P.fb = new Uint8Array(W * H * 3);
  P.snap = new Uint8Array(W * H * 3);
  P.xf = 0;
  P.nf = 0;
  P.acc = 0;
  P.mt = 14000000;
  P.lo = 1638;
  P.hi = 7373;
  P.sigma = 0;
  P.snapVal = false;
  P.terr = 1;
  P.ng = 6;
  P.cols = 12;
  P.rows = 24;
  P.cells = 288;
  P.ready = false;
}

// play `seconds` of growth at once (more when Mutation is small, up to `cap`), then settle the colours where they are
function warm(P, seconds, cap, drift16, slow) {
  const us = 50000;
  const n = Math.min(cap * 20, (seconds * 20 * slow) >> 8);
  const hold = n - 400;
  for (let i = 0; i < n; i++) {
    // no meteor in the last 20 s of the warm-up, so the picture opens on a grown map
    if (i >= hold && P.mt < 1000000) P.mt = 1000000;
    sim(P, us, drift16, true);
  }
  P.mt = 9000000 + (rnd32() >>> 12) * 5;
  normalise(P, us, true);
  P.snapVal = true;
}

export function update(dt, input, params) {
  const P = params;
  const k = (input && input.knobValues) || [1, 2, 12, 0.06];
  let us = Math.floor(dt * 1000000 + 0.5);
  if (us > 50000) us = 50000;
  if (us <= 0) us = 33333;
  const terrK = Math.floor(Math.max(1, Math.min(3, k[0])) * 256 + 0.5);
  const terrR = (terrK + 128) >> 8;
  const k2q = Math.floor(Math.max(1, Math.min(8, k[1])) * 256 + 0.5);
  const cols = Math.max(12, Math.min(32, Math.floor(k[2] + 0.5)));
  const drift16 = Math.floor(Math.max(0, Math.min(1, k[3])) * 65536 + 0.5);

  // Mutation: 0.02 x K^1.25 of the gene range, times the terrain's scale, Q16
  const s1 = isqrt(k2q << 8), s2 = isqrt(s1 << 8);
  const p125 = (k2q * s2) >> 8;
  const slow = Math.max(256, (155904 / p125) | 0);
  const sigmaOf = (t) => ((p125 * SIGQ8[t]) / 50) | 0;

  if (!P.ready) {
    P.ready = true;
    P.terr = terrR;
    P.ng = NGENES[P.terr];
    P.sigma = sigmaOf(P.terr);
    setGrid(P, cols);
    for (let j = 0; j < NT * NG; j++) P.wv[j] = ((bell(rnd32()) * 36045) / 74) | 0;
    newTargets(P);
    targetAt(P, 50000, drift16);
    for (let j = 0; j < NT * NG; j++) P.tau[j] = P.tauT[j];
    seed(P);
    warm(P, 75, 300, drift16, slow);
  } else if (terrR !== P.terr && Math.abs(terrK - P.terr * 256) > 143) {
    P.snap.set(P.fb);
    P.xf = 65535;
    P.terr = terrR;
    P.ng = NGENES[P.terr];
    P.sigma = sigmaOf(P.terr);
    clearAll(P);
    newTargets(P);
    targetAt(P, 50000, 0);
    for (let j = 0; j < NT * NG; j++) P.tau[j] = P.tauT[j];
    seed(P);
    warm(P, 15, 75, drift16, slow);
  } else if (cols !== P.cols) {
    setGrid(P, cols);
    normalise(P, us, true);
  }

  P.sigma = sigmaOf(P.terr);
  sim(P, us, drift16, false);
  normalise(P, us, false);

  // colours
  const cells = P.cells, span = Math.max(983, P.hi - P.lo), blur = P.blur;
  const ease = (us * 30065) >> 16, fadeF = (us * 67) >> 16, fadeD = (us * 49) >> 16;
  const snapAll = P.snapVal;
  P.snapVal = false;
  const cn = P.cols;
  for (let c = 0; c < cells; c++) {
    let r, g, b;
    if (P.has[c]) {
      let t = ((((P.fit[c] - P.lo) * 65536) / span) | 0) + P.jit[c];
      t = t < 0 ? 0 : t > 65535 ? 65535 : t;
      if (snapAll) P.val[c] = t;
      else P.val[c] += ((t - P.val[c]) * ease) >> 16;
      let tv = P.val[c];
      if (blur > 0) {
        // fine cells lean toward their filled neighbours so a large Mutation does not scatter into confetti
        const x = c % cn;
        let sum = 0, cnt = 0;
        if (x > 0 && P.has[c - 1]) { sum += P.val[c - 1]; cnt++; }
        if (x < cn - 1 && P.has[c + 1]) { sum += P.val[c + 1]; cnt++; }
        if (c >= cn && P.has[c - cn]) { sum += P.val[c - cn]; cnt++; }
        if (c + cn < cells && P.has[c + cn]) { sum += P.val[c + cn]; cnt++; }
        if (cnt > 0) tv += (((((sum / cnt) | 0) - tv) * blur) >> 8);
      }
      const i = (tv >> 8) * 3;
      r = RAMP[i]; g = RAMP[i + 1]; b = RAMP[i + 2];
    } else {
      r = EMPTY[0]; g = EMPTY[1]; b = EMPTY[2];
      const d = P.dying[c];
      if (d > 0) {
        const i = (P.val[c] >> 8) * 3;
        r += ((RAMP[i] - r) * d) >> 8; g += ((RAMP[i + 1] - g) * d) >> 8; b += ((RAMP[i + 2] - b) * d) >> 8;
        P.dying[c] = d > fadeD ? d - fadeD : 0;
      }
    }
    const fl = P.flash[c];
    if (fl > 0) {
      const m = (153 * fl) >> 8;
      r += ((255 - r) * m) >> 8; g += ((255 - g) * m) >> 8; b += ((255 - b) * m) >> 8;
      P.flash[c] = fl > fadeF ? fl - fadeF : 0;
    }
    P.cr[c] = r; P.cg[c] = g; P.cb[c] = b;
  }
  if (P.xf > 0) P.xf = P.xf > ((us * 7158) >> 16) ? P.xf - ((us * 7158) >> 16) : 0;
}

export function draw(display, params) {
  const P = params;
  if (!P.ready) {
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) display.setPixel(x, y, 0, 0, 0);
    return;
  }
  const fb = P.fb, cols = P.cols, rows = P.rows, ex = P.ex, ey = P.ey;
  const keep = 256 - P.gapDepth;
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
          const m = gy || x === x1 - 1 ? keep : 256;
          fb[o++] = (r * m) >> 8; fb[o++] = (g * m) >> 8; fb[o++] = (b * m) >> 8;
        }
      }
    }
  }
  const xf8 = P.xf >> 8;
  const e = (xf8 * xf8 * (768 - 2 * xf8)) >> 16;
  const sn = P.snap;
  let o = 0;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++, o += 3) {
      let r = fb[o], g = fb[o + 1], b = fb[o + 2];
      if (e > 0) {
        r += ((sn[o] - r) * e) >> 8; g += ((sn[o + 1] - g) * e) >> 8; b += ((sn[o + 2] - b) * e) >> 8;
      }
      display.setPixel(x, y, r, g, b);
    }
  }
}
