// ===== Patternflow pattern =====
// Title:   Geodesic Forest
// Family:  firstpassage
// Idea:    Fronts spread over a lattice whose every link has a random travel time, each node wetted at its exact first-passage time from the nearest ignition, and the shortest-path tree that carries them back to their roots is drawn as cream threads that merge into trunks.
// Author:  patternflow-lab
// Date:    2026-12-02
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: first-passage percolation (J. M. Hammersley and D. J. A. Welsh, 1965) and the Richardson growth model (1973), coalescing geodesics and the competition interface (C. M. Newman 1995; P. Ferrari and L. Pimentel 2005), Dijkstra's shortest paths (1959); simplified
// Round:   324
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Ignitions=0.5..4, Disorder=0.9..2.4, Memory=-1..1
//
// Knob 1: Hue. 0 to 1, opening at 0. Turns every colour round the wheel with its brightness kept; at 0 the fronts burn gold-white and age through amber, coral and magenta to violet over an ink-violet and deep-ember ground, and the threads are cream turning warm as their tree ages.
// Knob 2: Ignitions. 0.5 to 4, opening at 2. About how many new fires are lit in ten seconds, more while the panel lies dry or few fronts are young; few give wide territories with long trunks, many a crowded mosaic of small ones cut by dark seams.
// Knob 3: Disorder. 0.9 to 2.4, opening at 0.9. The spread of the travel times (the sigma of a log-normal); at 0.9 the rings are rough but round and the threads run nearly straight from their root, at 2.4 the fronts tear and leap ahead along fast highways and the threads wander and merge.
// Knob 4: Memory. -1 to 1, opening at 0.06. How long a node stays wet, 8 s at -1, 16.7 s at the opening and 32 s at 1, each territory living half to nearly twice that; short memory leaves thin rings with short threads on a dry ground, long memory keeps big territories and whole trees standing.

// The model: a 32 x 64 lattice of nodes 2 LED apart, each joined to its 8 neighbours. Every link holds
// a standard normal g; its travel time is its length (1 or sqrt 2) times exp(sigma g), scaled by the
// asymptotic front speed measured on a 201 x 201 lattice so the front moves about 6 LED a second at
// any sigma. Ignitions arrive as a Poisson process and a multi-source Dijkstra with a binary heap, on
// the Lab's clock, wets each node at its first-passage time with its parent and owner (ignition). The
// parent links are the shortest-path tree, and a node's count of wet descendants sets its thread.
// Simplified: a node dries after a lifetime (Memory times a factor drawn per territory) and its links
// are drawn afresh; a node is reached again only by a front still moving, never by the territory that
// held it last (or one front would chase its own tail as a spiral), and a node three quarters through
// its life may be taken by another territory's front; a fire spreads for at most its lifetime; the
// ignition rate leans up while the panel is dry or few fronts are young. g is clipped to +-3.

const W = 64, H = 128, NPX = W * H;
const NX = 32, NY = 64, NN = NX * NY;
const { floor, exp, sqrt, log, sin, cos, min, max, PI } = Math;
const TAU = 2 * PI, SQ2 = Math.SQRT2;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const rnd = () => Math.random();

// the 8 directions; links are stored once, at the node they leave towards E, S, SE or SW
const DX = [1, 0, 1, -1, -1, 0, -1, 1], DY = [0, 1, 1, 1, 0, -1, -1, -1];
const LEN = [1, 1, SQ2, SQ2, 1, 1, SQ2, SQ2];
const NB = new Int32Array(NN * 8), LK = new Int32Array(NN * 8);
for (let v = 0; v < NN; v++) {
  const x = v % NX, y = (v / NX) | 0;
  for (let d = 0; d < 8; d++) {
    const nx = x + DX[d], ny = y + DY[d];
    if (nx < 0 || ny < 0 || nx >= NX || ny >= NY) { NB[v * 8 + d] = -1; LK[v * 8 + d] = -1; continue; }
    const u = ny * NX + nx;
    NB[v * 8 + d] = u;
    LK[v * 8 + d] = d < 4 ? d * NN + v : (d - 4) * NN + u;
  }
}

// asymptotic front speed in nodes per unit of exp(sigma g), against sigma (measured, see above)
const SIG_T = [0, 0.3, 0.6, 0.9, 1.2, 1.5, 1.8, 2.1, 2.5];
const SPD_T = [1, 1.17, 1.53, 2.0, 2.79, 3.65, 4.9, 6.4, 8.9];
function speedOf(s) {
  for (let i = 1; i < SIG_T.length; i++)
    if (s <= SIG_T[i]) { const f = (s - SIG_T[i - 1]) / (SIG_T[i] - SIG_T[i - 1]); return SPD_T[i - 1] + (SPD_T[i] - SPD_T[i - 1]) * f; }
  return SPD_T[SPD_T.length - 1];
}
const NODE_SPEED = 3; // nodes a second, 6 LED
const LBASE = 16; // Memory's lifetime at knob 0, in seconds; the knob doubles or halves it
const DRYLEAN = 3, LEAN0 = 0.6; // how hard the ignition rate leans on the dry share
const TWIST = 0.3; // the spread of the territories' own hue turns
const LAMP = 0.16; // how strongly the wandering light shades the panel
const UOLD = 0.75; // a wet node this far into its lifetime can be taken by another territory's front
const YK = 6, YT = 0.15; // fires come up to 1 + YK times faster while less than YT of the panel is young
const FRONTMAX = 32; // a fire spreads for at most its lifetime and at most this many seconds, so no front circles for ever
const TMAX = 4; // the slowest link, in seconds a unit length

let spare = 0, hasSpare = false;
function gauss() {
  if (hasSpare) { hasSpare = false; return spare; }
  const u = rnd() || 1e-9, v = rnd(), r = sqrt(-2 * log(u));
  spare = r * sin(TAU * v); hasSpare = true;
  return cl(r * cos(TAU * v), -3, 3);
}

// ---- colours: a ramp over a node's age as a share of its lifetime, two variants mixed per territory
const RAMP_A = [[0, 255, 214, 120], [0.06, 255, 150, 60], [0.22, 240, 92, 104], [0.5, 194, 40, 150], [0.78, 120, 34, 166], [1, 78, 28, 146]];
const RAMP_B = [[0, 255, 200, 96], [0.06, 255, 136, 52], [0.22, 244, 104, 86], [0.5, 176, 36, 160], [0.78, 104, 36, 172], [1, 68, 30, 150]];
const HOT = [255, 238, 196];
const DRY = [18, 10, 46];
const EMBER = [112, 20, 44];
const CREAM = [255, 240, 206];
const WARM = [255, 138, 92];
const INK = [26, 8, 54];
const FLASH = [255, 226, 170];

function ramp(R, u, out, o) {
  let i = 1;
  while (i < R.length - 1 && u > R[i][0]) i++;
  const a = R[i - 1], b = R[i], f = cl((u - a[0]) / (b[0] - a[0]), 0, 1);
  for (let c = 0; c < 3; c++) out[o + c] = a[c + 1] + (b[c + 1] - a[c + 1]) * f;
}
// hue turn that keeps luma (the usual RGB rotation matrix)
function hueMat(turn) {
  const c = cos(turn * TAU), s = sin(turn * TAU);
  return [0.213 + c * 0.787 - s * 0.213, 0.715 - c * 0.715 - s * 0.715, 0.072 - c * 0.072 + s * 0.928,
    0.213 - c * 0.213 + s * 0.143, 0.715 + c * 0.285 + s * 0.14, 0.072 - c * 0.072 - s * 0.283,
    0.213 - c * 0.213 - s * 0.787, 0.715 - c * 0.715 + s * 0.715, 0.072 + c * 0.928 + s * 0.072];
}
function turnRGB(m, r, g, b, out, o) {
  out[o] = cl(m[0] * r + m[1] * g + m[2] * b, 0, 255);
  out[o + 1] = cl(m[3] * r + m[4] * g + m[5] * b, 0, 255);
  out[o + 2] = cl(m[6] * r + m[7] * g + m[8] * b, 0, 255);
}
const LUTN = 256;
function buildColours(st, hue) {
  const m = hueMat(hue), tmp = new Float32Array(3);
  for (let i = 0; i < LUTN; i++) {
    const u = i / (LUTN - 1);
    ramp(RAMP_A, u, tmp, 0); turnRGB(m, tmp[0], tmp[1], tmp[2], st.lutA, i * 3);
    ramp(RAMP_B, u, tmp, 0); turnRGB(m, tmp[0], tmp[1], tmp[2], st.lutB, i * 3);
  }
  turnRGB(m, HOT[0], HOT[1], HOT[2], st.hot, 0);
  turnRGB(m, DRY[0], DRY[1], DRY[2], st.dry, 0);
  turnRGB(m, EMBER[0], EMBER[1], EMBER[2], st.ember, 0);
  turnRGB(m, CREAM[0], CREAM[1], CREAM[2], st.cream, 0);
  turnRGB(m, WARM[0], WARM[1], WARM[2], st.warm, 0);
  turnRGB(m, INK[0], INK[1], INK[2], st.ink, 0);
  turnRGB(m, FLASH[0], FLASH[1], FLASH[2], st.flash, 0);
  st.hue = hue;
}

// ---- state -----------------------------------------------------------------------
const HCAP = 1 << 16;
function makeState() {
  const st = {
    T: 0, haz: 0, lastWet: 0, rate: 0.2, sig: 0.9, L: LBASE, owner: 0,
    g: new Float32Array(4 * NN),
    wet: new Uint8Array(NN), arr: new Float64Array(NN), par: new Int32Array(NN), own: new Int32Array(NN),
    dryAt: new Float64Array(NN).fill(-1e9), dtone: new Float32Array(NN).fill(0.5), sub: new Float32Array(NN), dep: new Int32Array(NN), rt: new Int32Array(NN), ec: new Float64Array(NN), cut: new Float64Array(NN), sx: new Float32Array(NN), sy: new Float32Array(NN), last: new Int32Array(NN), seam: new Uint8Array(NN), res: new Float32Array(NN * 3),
    nWet: 0, dK: new Float64Array(4 * NN), dA: new Float64Array(4 * NN), dV: new Int32Array(4 * NN), dn: 0, dL: -1, ord: new Float64Array(NN), nOrd: 0,
    hT: new Float64Array(HCAP), hA: new Float64Array(HCAP), hV: new Int32Array(HCAP), hP: new Int32Array(HCAP), hO: new Int32Array(HCAP), hn: 0,
    lz: new Float32Array(LGX * LGY), ownW: new Float32Array(4096), ownT: new Float64Array(4096), ownF: new Float32Array(4096).fill(1), ownC: new Float32Array(4096), flashes: [],
    lutA: new Float32Array(LUTN * 3), lutB: new Float32Array(LUTN * 3),
    hot: new Float32Array(3), dry: new Float32Array(3), ember: new Float32Array(3), cream: new Float32Array(3), warm: new Float32Array(3), flash: new Float32Array(3), hue: -1,
    nc: new Float32Array(NN * 3), nb: new Float32Array(NN * 3), buf: new Float32Array(NPX * 3), thr: new Float32Array(NPX), tws: new Float32Array(NPX), hal: new Float32Array(NPX), ink: new Float32Array(3),
  };
  for (let i = 0; i < 4 * NN; i++) st.g[i] = gauss();
  for (let i = 0; i < LGX * LGY; i++) st.lz[i] = gauss();
  return st;
}

function heapPush(st, t, v, p, pa, o) {
  if (st.hn >= HCAP) return;
  const hT = st.hT, hA = st.hA, hV = st.hV, hP = st.hP, hO = st.hO;
  let i = st.hn++;
  while (i > 0) {
    const q = (i - 1) >> 1;
    if (hT[q] <= t) break;
    hT[i] = hT[q]; hA[i] = hA[q]; hV[i] = hV[q]; hP[i] = hP[q]; hO[i] = hO[q];
    i = q;
  }
  hT[i] = t; hA[i] = pa; hV[i] = v; hP[i] = p; hO[i] = o;
}
function heapPop(st) {
  const hT = st.hT, hA = st.hA, hV = st.hV, hP = st.hP, hO = st.hO;
  const n = --st.hn;
  if (n <= 0) return;
  const t = hT[n], a = hA[n], v = hV[n], p = hP[n], o = hO[n];
  let i = 0;
  for (;;) {
    let c = 2 * i + 1;
    if (c >= n) break;
    if (c + 1 < n && hT[c + 1] < hT[c]) c++;
    if (hT[c] >= t) break;
    hT[i] = hT[c]; hA[i] = hA[c]; hV[i] = hV[c]; hP[i] = hP[c]; hO[i] = hO[c];
    i = c;
  }
  hT[i] = t; hA[i] = a; hV[i] = v; hP[i] = p; hO[i] = o;
}

// the drying heap, keyed by drying time; the arrival filed with an entry tells a stale one apart
function dryPush(st, k, v, a) {
  if (st.dn >= 4 * NN) { refile(st); return; }
  const dK = st.dK, dA = st.dA, dV = st.dV;
  let i = st.dn++;
  while (i > 0) {
    const q = (i - 1) >> 1;
    if (dK[q] <= k) break;
    dK[i] = dK[q]; dA[i] = dA[q]; dV[i] = dV[q];
    i = q;
  }
  dK[i] = k; dA[i] = a; dV[i] = v;
}
function dryPop(st) {
  const dK = st.dK, dA = st.dA, dV = st.dV;
  const n = --st.dn;
  if (n <= 0) return;
  const k = dK[n], a = dA[n], v = dV[n];
  let i = 0;
  for (;;) {
    let c = 2 * i + 1;
    if (c >= n) break;
    if (c + 1 < n && dK[c + 1] < dK[c]) c++;
    if (dK[c] >= k) break;
    dK[i] = dK[c]; dA[i] = dA[c]; dV[i] = dV[c];
    i = c;
  }
  dK[i] = k; dA[i] = a; dV[i] = v;
}
const lifeOf = (st, v) => st.L * st.ownF[st.own[v] & 4095];
// a new fire may start in a node half through another territory's life; a front takes one at UOLD
const sparkable = (st, u, o) => (st.wet[u] ? st.own[u] !== o && st.T - st.arr[u] >= 0.5 * lifeOf(st, u) : st.last[u] !== o);
const open = (st, u, o, t) => (st.wet[u] ? st.own[u] !== o && t - st.arr[u] >= UOLD * lifeOf(st, u) : st.last[u] !== o);
// a new Memory files every wet node again under its new drying time
function refile(st) {
  st.dn = 0; st.dL = st.L;
  for (let v = 0; v < NN; v++) if (st.wet[v]) dryPush(st, st.arr[v] + lifeOf(st, v), v, st.arr[v]);
}

// a node is wetted: it is filed for drying and offers itself to every dry neighbour
function settle(st, v, t, p, o) {
  st.wet[v] = 1; st.arr[v] = t; st.par[v] = p; st.own[v] = o; st.lastWet = t; st.nWet++; st.cut[v] = NaN;
  dryPush(st, t + lifeOf(st, v), v, t);
  const inv = speedOf(st.sig) / NODE_SPEED, sig = st.sig, g = st.g;
  for (let d = 0; d < 8; d++) {
    const u = NB[v * 8 + d];
    if (u < 0 || (st.wet[u] ? st.own[u] === o : st.last[u] === o)) continue;
    heapPush(st, t + LEN[d] * min(exp(sig * g[LK[v * 8 + d]]) * inv, TMAX), u, v, t, o);
  }
}
// a node dries: its links are drawn afresh
function dryNode(st, v, t) {
  st.nWet--;
  st.wet[v] = 0; st.dryAt[v] = t; st.last[v] = st.own[v]; st.dtone[v] = st.ownW[st.own[v] & 4095];
  for (let d = 0; d < 8; d++) { const l = LK[v * 8 + d]; if (l >= 0) st.g[l] = gauss(); }
}
function ignite(st, t) {
  let v = -1;
  const o = st.owner + 1;
  for (let k = 0; k < 24 && v < 0; k++) { const c = floor(rnd() * NN); if (sparkable(st, c, o)) v = c; }
  if (v < 0) {
    const s0 = floor(rnd() * NN);
    for (let k = 0; k < NN; k++) { const c = (s0 + k) % NN; if (sparkable(st, c, o)) { v = c; break; } }
  }
  if (v < 0) return;
  st.owner = o;
  if (st.wet[v]) dryNode(st, v, t);
  st.ownW[o & 4095] = rnd();
  st.ownT[o & 4095] = t;
  st.ownF[o & 4095] = cl(exp(0.5 * gauss()), 0.5, 1.8);
  st.ownC[o & 4095] = (rnd() - 0.3) * TWIST * TAU;
  settle(st, v, t, -1, o);
  st.flashes.push([(v % NX) * 2 + 1, ((v / NX) | 0) * 2 + 1, t]);
  if (st.flashes.length > 12) st.flashes.shift();
}

function knobsOf(st, k) {
  st.sig = cl(k[2], 0.3, 2.5);
  st.L = LBASE * Math.pow(2, cl(k[3], -1, 1));
  st.rate = cl(k[1], 0.1, 6) / 10;
}

// advance the clock, taking drying, arrivals and ignitions in time order; the ignition hazard left
// over carries across steps
function step(st, dt) {
  const end = st.T + dt;
  if (st.L !== st.dL) refile(st);
  const dr = 1 - st.nWet / NN;
  const { wet, arr, own, ownF } = st, yl = 0.35 * st.L;
  let ys = 0;
  for (let v = 0; v < NN; v++) if (wet[v] && st.T - arr[v] < yl * ownF[own[v] & 4095]) ys++;
  ys /= NN;
  const re = st.rate * cl(DRYLEAN * dr / (1.05 - dr), LEAN0, 30) * cl(1 + YK * (YT - ys) / YT, 1, 1 + YK);
  let tI = st.T + st.haz / re;
  for (;;) {
    while (st.dn > 0 && !(st.wet[st.dV[0]] && st.arr[st.dV[0]] === st.dA[0])) dryPop(st);
    const tD = st.dn > 0 ? st.dK[0] : Infinity;
    const tH = st.hn > 0 ? st.hT[0] : Infinity;
    if (tD <= tH && tD <= tI) {
      if (tD > end) break;
      const v = st.dV[0];
      dryPop(st);
      dryNode(st, v, max(tD, st.T));
    } else if (tH <= tI) {
      if (tH > end) break;
      const v = st.hV[0], p = st.hP[0], pa = st.hA[0], o = st.hO[0];
      heapPop(st);
      if (st.wet[p] && st.arr[p] === pa && tH - st.ownT[o & 4095] < min(FRONTMAX, st.L * st.ownF[o & 4095]) && open(st, v, o, tH)) {
        if (st.wet[v]) dryNode(st, v, tH);
        settle(st, v, tH, p, o);
      }
    } else {
      if (tI > end) break;
      ignite(st, tI);
      tI += -log(rnd() || 1e-9) / re;
    }
  }
  st.T = end;
  st.haz = (tI - end) * re;
  // nothing has been wetted for a while: the next fire comes within a second or so
  if (end - st.lastWet > 1.2 && st.haz > re * 1.2) st.haz = re * (0.3 + rnd());
}

export function setup(params) {
  params.st = null;
  hasSpare = false;
}

export function update(dt, input, params) {
  const k = (input && input.knobValues) || [0, 2, 0.9, 0.06];
  let st = params.st;
  if (!st) {
    st = params.st = makeState();
    knobsOf(st, k);
    // start mid-story: thirty to seventy-five seconds of the model at these knobs, stopping at the first
    // moment after thirty when a young tree of some size stands on the panel
    for (let i = 0; i < 750; i++) {
      step(st, 0.1); wanderLight(st, 0.1);
      if (i >= 300 && i % 10 === 9 && youngTrees(st) >= 100) break;
    }
  }
  knobsOf(st, k);
  const hue = k[0] - floor(k[0]);
  if (hue !== st.hue) buildColours(st, hue);
  const d = cl(dt || 0, 0, 0.5);
  step(st, d);
  wanderLight(st, d);
}

// ---- drawing ---------------------------------------------------------------------
// LED column x and row y read the node grid at (x - 0.5) / 2, (y - 0.5) / 2
const IX = new Int32Array(W), FX = new Float32Array(W), IY = new Int32Array(H), FY = new Float32Array(H);
for (let x = 0; x < W; x++) { const g = cl((x - 0.5) / 2, 0, NX - 1.001); IX[x] = floor(g); FX[x] = g - floor(g); }
for (let y = 0; y < H; y++) { const g = cl((y - 0.5) / 2, 0, NY - 1.001); IY[y] = floor(g); FY[y] = g - floor(g); }

const SMIN = 16, SMAX = 500;
// three plane waves over the node grid for the ground, wavelengths 70 to 120 LED
const WAVE = new Float32Array(NN * 3);
for (let v = 0; v < NN; v++) {
  const x = (v % NX) * 2, y = ((v / NX) | 0) * 2;
  WAVE[v * 3] = TAU * (x * 0.6 + y * 0.8) / 90;
  WAVE[v * 3 + 1] = TAU * (x * -0.85 + y * 0.53) / 70;
  WAVE[v * 3 + 2] = TAU * (x * 0.2 - y * 0.98) / 120;
}
// the wet nodes in order of arrival (a parent always comes before its children), then the subtree
// sizes summed from the newest back to the oldest
function subtrees(st) {
  const { ord, sub, par, wet, arr } = st;
  let n = 0;
  for (let v = 0; v < NN; v++) if (wet[v]) { ord[n++] = floor(arr[v] * 1e4) * 4096 + v; sub[v] = 1; }
  st.nOrd = n;
  ord.subarray(0, n).sort();
  for (let k = n - 1; k >= 0; k--) {
    const v = ord[k] % 4096, p = par[v];
    if (p >= 0 && wet[p] && arr[p] < arr[v]) sub[p] += sub[v];
  }
  // and, oldest first, the root each node still hangs from, its depth below it and the time its tree
  // was first cut from the ignition (ec, infinite while it still hangs from the ignition itself)
  const dep = st.dep, rt = st.rt, ec = st.ec, cut = st.cut;
  for (let k = 0; k < n; k++) {
    const v = ord[k] % 4096, p = par[v];
    if (p >= 0 && wet[p] && arr[p] < arr[v]) { dep[v] = dep[p] + 1; rt[v] = rt[p]; ec[v] = ec[p]; continue; }
    dep[v] = 0; rt[v] = v;
    if (p < 0) { ec[v] = Infinity; continue; }
    if (cut[v] !== cut[v]) cut[v] = ec[p] < st.T ? ec[p] : st.T;
    ec[v] = cut[v];
  }
}

// a coarse light over the panel, 5 by 9 points 16 LED apart, each wandering on its own (an
// Ornstein-Uhlenbeck walk with a 25 s memory), read at every node; it never comes back to a state
const LGX = 5, LGY = 9, LIGHT = new Float32Array(NN);
function wanderLight(st, dt) {
  const z = st.lz, a = exp(-dt / 25), b = sqrt(1 - a * a);
  for (let i = 0; i < z.length; i++) z[i] = z[i] * a + b * gauss();
}
function readLight(st) {
  const z = st.lz;
  for (let v = 0; v < NN; v++) {
    const gx = ((v % NX) * 2 + 1) / 16, gy = (((v / NX) | 0) * 2 + 1) / 16;
    const i = min(LGX - 2, floor(gx)), j = min(LGY - 2, floor(gy)), fx = gx - i, fy = gy - j, o = j * LGX + i;
    const zz = (z[o] * (1 - fx) + z[o + 1] * fx) * (1 - fy) + (z[o + LGX] * (1 - fx) + z[o + LGX + 1] * fx) * fy;
    LIGHT[v] = exp(LAMP * zz);
  }
}

function nodeColours(st) {
  const { wet, arr, own, seam, nc, lutA, lutB, hot, dry, ember, dryAt, dtone, ownW, ownF, ownC, ink, res } = st;
  const T = st.T, invL = 1 / st.L;
  seam.fill(0);
  for (let v = 0; v < NN; v++) {
    if (!wet[v]) continue;
    const x = v % NX;
    if (x < NX - 1 && wet[v + 1] && own[v + 1] !== own[v]) { seam[v] = 1; seam[v + 1] = 1; }
    if (v + NX < NN && wet[v + NX] && own[v + NX] !== own[v]) { seam[v] = 1; seam[v + NX] = 1; }
  }
  const e0 = (LUTN - 1) * 3;
  // the dry ground is ink-violet or a deep ember: each patch keeps a tone from the territory that last
  // held it, mixed with three slow waves of unrelated periods; the wet colours breathe under two more
  const p0 = TAU * T / 41, p1 = TAU * T / 59 + 1.3, p2 = TAU * T / 83 + 4.1, p3 = TAU * T / 47 + 2.2, p4 = TAU * T / 67 + 0.7;
  for (let v = 0; v < NN; v++) {
    const o = v * 3;
    if (wet[v]) {
      const a = T - arr[v], u = a * invL / ownF[own[v] & 4095];
      const oi = own[v] & 4095, i = min(LUTN - 1, (u * (LUTN - 1)) | 0) * 3, w = ownW[oi];
      let r = lutA[i] + (lutB[i] - lutA[i]) * w, g = lutA[i + 1] + (lutB[i + 1] - lutA[i + 1]) * w, b = lutA[i + 2] + (lutB[i + 2] - lutA[i + 2]) * w;
      // each territory's colours are turned a little its own way round the wheel (in the YIQ chroma plane)
      const Y = 0.299 * r + 0.587 * g + 0.114 * b, I0 = 0.596 * r - 0.274 * g - 0.322 * b, Q0 = 0.211 * r - 0.523 * g + 0.312 * b;
      const th = ownC[oi], c = cos(th), sn = sin(th), I = I0 * c - Q0 * sn, Q = I0 * sn + Q0 * c;
      r = cl(Y + 0.956 * I + 0.621 * Q, 0, 255); g = cl(Y - 0.272 * I - 0.647 * Q, 0, 255); b = cl(Y - 1.106 * I + 1.703 * Q, 0, 255);
      const h = 0.9 * exp(-a / 0.7);
      r += (hot[0] - r) * h; g += (hot[1] - g) * h; b += (hot[2] - b) * h;
      // a seam darkens as it ages: fronts that have just met still burn together
      if (seam[v]) { const k = 0.85 * cl((u - 0.04) * 5, 0, 1); r += (ink[0] - r) * k; g += (ink[1] - g) * k; b += (ink[2] - b) * k; }
      res[o] = r; res[o + 1] = g; res[o + 2] = b;
      const sh = LIGHT[v] * (1 + 0.06 * (sin(WAVE[v * 3 + 1] + p3) + sin(WAVE[v * 3 + 2] - p4)));
      nc[o] = r * sh; nc[o + 1] = g * sh; nc[o + 2] = b * sh;
    } else {
      const f = cl(-0.05 + 1.1 * dtone[v] + 2 * (LIGHT[v] - 1) + 0.14 * (sin(WAVE[v * 3] + p0) + sin(WAVE[v * 3 + 1] - p1) + sin(WAVE[v * 3 + 2] + p2)), 0, 1);
      // the territory that held it fades from its last colour (seams and all) in a second or two
      const rr = exp(-(T - dryAt[v]) / 1.5);
      const r = (dry[0] + (ember[0] - dry[0]) * f) * LIGHT[v], g = (dry[1] + (ember[1] - dry[1]) * f) * LIGHT[v], b = (dry[2] + (ember[2] - dry[2]) * f) * LIGHT[v];
      nc[o] = r + (res[o] - r) * rr;
      nc[o + 1] = g + (res[o + 1] - g) * rr;
      nc[o + 2] = b + (res[o + 2] - b) * rr;
    }
  }
}

// a soft 1-2-1 blur of the node colours, across then down
function blurNodes(st) {
  const a = st.nc, b = st.nb;
  for (let y = 0; y < NY; y++)
    for (let x = 0; x < NX; x++) {
      const o = (y * NX + x) * 3, l = (y * NX + max(0, x - 1)) * 3, r = (y * NX + min(NX - 1, x + 1)) * 3;
      for (let c = 0; c < 3; c++) b[o + c] = 0.25 * a[l + c] + 0.5 * a[o + c] + 0.25 * a[r + c];
    }
  for (let y = 0; y < NY; y++)
    for (let x = 0; x < NX; x++) {
      const o = (y * NX + x) * 3, u = (max(0, y - 1) * NX + x) * 3, d = (min(NY - 1, y + 1) * NX + x) * 3;
      for (let c = 0; c < 3; c++) a[o + c] = 0.25 * b[u + c] + 0.5 * b[o + c] + 0.25 * b[d + c];
    }
}

function field(st) {
  const a = st.nc, buf = st.buf;
  for (let y = 0; y < H; y++) {
    const j = IY[y], fy = FY[y];
    for (let x = 0; x < W; x++) {
      const i = IX[x], fx = FX[x];
      const o0 = (j * NX + i) * 3, o1 = o0 + 3, o2 = o0 + NX * 3, o3 = o2 + 3;
      const w0 = (1 - fx) * (1 - fy), w1 = fx * (1 - fy), w2 = (1 - fx) * fy, w3 = fx * fy;
      const p = (y * W + x) * 3;
      buf[p] = a[o0] * w0 + a[o1] * w1 + a[o2] * w2 + a[o3] * w3;
      buf[p + 1] = a[o0 + 1] * w0 + a[o1 + 1] * w1 + a[o2 + 1] * w2 + a[o3 + 1] * w3;
      buf[p + 2] = a[o0 + 2] * w0 + a[o1 + 2] * w1 + a[o2 + 2] * w2 + a[o3 + 2] * w3;
    }
  }
}

// one thread: a capsule between two smoothed thread points. Each LED keeps the strongest cover (times
// the thread's alpha a), the cream share k of the thread that gave it (the rest is a warm peach, which
// twigs and ageing trees lean to) and a wider ink halo that sets the thread off its ground
function capsule(st, ax, ay, bx, by, rad, a, k) {
  const thr = st.thr, tws = st.tws, hal = st.hal;
  const x0 = max(0, floor(min(ax, bx) - rad - 2)), x1 = min(W - 1, floor(max(ax, bx) + rad + 2));
  const y0 = max(0, floor(min(ay, by) - rad - 2)), y1 = min(H - 1, floor(max(ay, by) + rad + 2));
  const dx = bx - ax, dy = by - ay, ll = dx * dx + dy * dy + 1e-6;
  for (let y = y0; y <= y1; y++)
    for (let x = x0; x <= x1; x++) {
      const px = x + 0.5 - ax, py = y + 0.5 - ay;
      const s = cl((px * dx + py * dy) / ll, 0, 1);
      const ex = px - dx * s, ey = py - dy * s;
      const e = sqrt(ex * ex + ey * ey), i = y * W + x;
      const c = cl(rad + 0.5 - e, 0, 1) * a, h = cl(rad + 1.7 - e, 0, 1) * a * k;
      if (c > thr[i]) { thr[i] = c; tws[i] = k; }
      if (h > hal[i]) hal[i] = h;
    }
}
// how many wet nodes carry a thread of a tree that still hangs from its ignition and is young
function youngTrees(st) {
  subtrees(st);
  let n = 0;
  for (let k = 0; k < st.nOrd; k++) {
    const v = st.ord[k] % 4096, r = st.rt[v];
    if (st.sub[v] >= SMIN && st.par[r] < 0 && st.T - st.arr[r] < 0.5 * st.L * st.ownF[st.own[v] & 4095]) n++;
  }
  return n;
}
const live = (st, p, v) => p >= 0 && st.wet[p] && st.arr[p] < st.arr[v];
function threads(st) {
  const { ord, sub, par, wet, arr, own, ownF, dep, sx, sy } = st;
  st.thr.fill(0); st.hal.fill(0);
  const T = st.T, invL = 1 / st.L, lr = 1 / log(SMAX / SMIN);
  // each node's thread point is smoothed a little along its geodesic: (node + 2 parent + grandparent) / 4,
  // so the lattice's zigzag reads as a curve, not a staircase
  for (let k = 0; k < st.nOrd; k++) {
    const v = ord[k] % 4096, p = par[v];
    let x = (v % NX) * 2 + 1, y = ((v / NX) | 0) * 2 + 1;
    if (live(st, p, v)) {
      const px = (p % NX) * 2 + 1, py = ((p / NX) | 0) * 2 + 1, g = par[p];
      if (live(st, g, p)) { x = (x + 2 * px + (g % NX) * 2 + 1) / 4; y = (y + 2 * py + ((g / NX) | 0) * 2 + 1) / 4; } else { x = (x + px) / 2; y = (y + py) / 2; }
    }
    sx[v] = x; sy[v] = y;
  }
  for (let k = 0; k < st.nOrd; k++) {
    const v = ord[k] % 4096, p = par[v];
    if (p < 0 || !wet[p] || arr[p] >= arr[v] || sub[v] < 0.7 * SMIN) continue;
    const s = cl(log(sub[v] / SMIN) * lr, 0, 1);
    // a whole tree ages with its root: it turns from cream to warm and fades as one, and it fades too
    // near its root and at its twig ends
    const u = (T - arr[st.rt[v]]) * invL / ownF[own[v] & 4095];
    const life = cl((1.05 - u) / 0.2, 0, 1);
    // a tree cut from its ignition (the oldest nodes dry first) fades out over a share of its lifetime
    const lf = st.L * ownF[own[v] & 4095], cutFade = cl(1 - (T - st.ec[v]) / (1 + 0.12 * lf), 0, 1);
    const a = min(1, 2 * life) * cl((dep[v] - 1) / 4, 0, 1) * cl((sub[v] - 0.7 * SMIN) / (0.5 * SMIN), 0, 1) * cutFade;
    if (a <= 0.02) continue;
    capsule(st, sx[v], sy[v], sx[p], sy[p], 1 + 0.6 * s, a, life * (0.55 + 0.45 * cl((sub[v] - SMIN) / (2 * SMIN), 0, 1)));
  }
}

export function draw(display, params) {
  if (!params.st) update(0, { knobValues: [0, 2, 0.9, 0.06] }, params);
  const st = params.st, buf = st.buf, thr = st.thr, tws = st.tws, hal = st.hal, cr = st.cream, wm = st.warm, ink = st.ink, fl = st.flash;
  subtrees(st);
  readLight(st);
  nodeColours(st);
  blurNodes(st);
  field(st);
  threads(st);
  for (let i = 0; i < NPX; i++) {
    const h = 0.45 * hal[i], c = thr[i];
    if (h <= 0 && c <= 0) continue;
    const p = i * 3, k = tws[i];
    let r = buf[p], g = buf[p + 1], b = buf[p + 2];
    r += (ink[0] - r) * h; g += (ink[1] - g) * h; b += (ink[2] - b) * h;
    buf[p] = r + (wm[0] + (cr[0] - wm[0]) * k - r) * c;
    buf[p + 1] = g + (wm[1] + (cr[1] - wm[1]) * k - g) * c;
    buf[p + 2] = b + (wm[2] + (cr[2] - wm[2]) * k - b) * c;
  }
  // a fresh ignition flashes: a soft disc that widens and fades in a second and a half
  for (const f of st.flashes) {
    const age = st.T - f[2];
    if (age < 0 || age > 1.5) continue;
    const rad = 3 + 6 * age, amp = exp(-age / 0.45);
    const x0 = max(0, floor(f[0] - rad - 2)), x1 = min(W - 1, floor(f[0] + rad + 2));
    const y0 = max(0, floor(f[1] - rad - 2)), y1 = min(H - 1, floor(f[1] + rad + 2));
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const dx = x + 0.5 - f[0], dy = y + 0.5 - f[1];
        const a = amp * cl(1 - sqrt(dx * dx + dy * dy) / rad, 0, 1);
        if (a <= 0) continue;
        const p = (y * W + x) * 3;
        buf[p] += (fl[0] - buf[p]) * a; buf[p + 1] += (fl[1] - buf[p + 1]) * a; buf[p + 2] += (fl[2] - buf[p + 2]) * a;
      }
  }
  for (let i = 0; i < NPX; i++) {
    const p = i * 3;
    display.setPixel(i % W, (i / W) | 0, cl(buf[p], 0, 255) | 0, cl(buf[p + 1], 0, 255) | 0, cl(buf[p + 2], 0, 255) | 0);
  }
}
