// ===== Patternflow pattern =====
// Title:   NK Basins
// Family:  nklandscape
// Idea:    Every one of the 8192 LEDs is one of the 2^13 genotypes of a Kauffman NK landscape, wired so that a step to a neighbouring LED flips one locus, and each LED is coloured by the peak that a steepest climb from it reaches, so mirrored patches of one hue mark each basin while the landscape drifts and walkers climb from LED to LED.
// Author:  patternflow-lab
// Date:    2026-12-02
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the NK model of rugged fitness landscapes (Stuart Kauffman and Simon Levin, 1987; Kauffman, The Origins of Order, 1993, from memory), adaptive walks on it (Kauffman and Levin 1987, from memory), the Gray code (Frank Gray, 1953, from memory). Original here: the layout of the 13 loci on the 64 by 128 panel by Gray code, the colouring by the screen position of the peak, the continuous K, the drift and the walkers; pattern round 320.
// Round:   320
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Epistasis K=1..12, Drift=-1..1, Walkers=-1..1
//
// Knob 1: Hue.
// Knob 2: Epistasis K.
// Knob 3: Drift.
// Knob 4: Walkers.

const W = 64, H = 128, NP = W * H;
const { floor, abs, exp, sin, cos, sqrt, pow, min, max, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);

const NL = 13;                  // loci
const REC = 1 / 6;              // seconds between two recomputations of the landscape
const FREQ0 = 0.028, FREQ1 = 0.09; // cycles a second of one table entry, at drift 1
const FLOOR = 0.40;
const LMAX = 0.94;
const WV1 = 0.5, WR = 0.5, GAIN = 1.9;
const TINT = 0.5;
const HSH = 0.45;
const CAP = 238;
const PRE = 1 / 1.62;
const GLOW = 0.5;
const TAUC = 0.8;
const NH = 22;                  // most halos at once
const MAXW = 32;

// ---- layout: genotype <-> pixel ----------------------------------------------------
const gray = (v) => v ^ (v >> 1);
const pix2g = new Uint16Array(NP);
const g2pix = new Uint16Array(NP);
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
  const g = gray(x) | (gray(y) << 6);
  pix2g[y * W + x] = g;
  g2pix[g] = y * W + x;
}

// ---- hash --------------------------------------------------------------------------
function hash(a) {
  a = Math.imul(a ^ (a >>> 16), 0x7feb352d);
  a = Math.imul(a ^ (a >>> 15), 0x846ca68b);
  return (a ^ (a >>> 16)) >>> 0;
}

// ---- colour ------------------------------------------------------------------------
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
function rot(c) {
  const y = 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2];
  const r = y + (c[0] - y) * PRE, g = y + (c[1] - y) * PRE, b = y + (c[2] - y) * PRE;
  return [
    cl(m00 * r + m01 * g + m02 * b, 0, 255),
    cl(m10 * r + m11 * g + m12 * b, 0, 255),
    cl(m20 * r + m21 * g + m22 * b, 0, 255),
  ];
}
// the hue of a basin, by where its peak stands on the panel
const PAL = [
  [0.00, 0, 215, 180],
  [0.17, 20, 135, 255],
  [0.34, 105, 50, 255],
  [0.50, 225, 30, 205],
  [0.65, 255, 45, 120],
  [0.80, 255, 100, 35],
  [1.00, 255, 180, 0],
];
const NC = 256;
function buildPalette(st, hue) {
  setHue(hue);
  const lut = st.pal;
  for (let i = 0; i <= NC; i++) {
    const x = i / NC;
    let k = 0;
    while (k < PAL.length - 2 && x > PAL[k + 1][0]) k++;
    const a = PAL[k], b = PAL[k + 1];
    const u = cl((x - a[0]) / (b[0] - a[0]), 0, 1);
    const c = rot([a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u, a[3] + (b[3] - a[3]) * u]);
    lut[i * 3] = c[0]; lut[i * 3 + 1] = c[1]; lut[i * 3 + 2] = c[2];
  }
  st.hueNow = hue;
}
// the palette position of a peak at pixel p
const uPix = new Uint8Array(NP);
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
  const u = (x / (W - 1) + 0.62 * y / (H - 1)) / 1.62;
  uPix[y * W + x] = cl(((0.5 + (u - 0.5) * 0.9) * NC) | 0, 0, NC);
}

// ---- state -------------------------------------------------------------------------
function initState() {
  const st = {
    seed: (Math.random() * 4294967296) >>> 0,
    mask: new Int32Array(NL * (NL + 1)),
    tseed: new Int32Array(NL * (NL + 1)),
    tab: new Float32Array(NP), L0: new Float32Array(NP), L1: new Float32Array(NP),
    F: new Float32Array(NP), ptr: new Int32Array(NP),
    cur: new Float32Array(NP * 3), buf: new Float32Array(NP * 3), nxt: new Float32Array(NP * 3),
    pal: new Float32Array((NC + 1) * 3), hueNow: -1,
    bmin: new Float32Array(NP), gl: new Float32Array(NP), glp: new Float32Array(NP),
    T: 0, K: 2, acc: 0,
    walkers: [],
  };
  // the neighbours of each locus: a fixed order, so that K+1 loci are the locus and its first K
  let r = 12345;
  const rnd = () => { r = (Math.imul(r, 1664525) + 1013904223) >>> 0; return r / 4294967296; };
  for (let i = 0; i < NL; i++) {
    const others = [];
    for (let j = 0; j < NL; j++) if (j !== i) others.push(j);
    for (let j = others.length - 1; j > 0; j--) { const k = floor(rnd() * (j + 1)); const t = others[j]; others[j] = others[k]; others[k] = t; }
    let m = 1 << i;
    st.mask[i * (NL + 1)] = m;
    for (let k = 1; k <= 12; k++) { m |= 1 << others[k - 1]; st.mask[i * (NL + 1) + k] = m; }
    for (let k = 0; k <= 12; k++) st.tseed[i * (NL + 1) + k] = hash(st.seed + hash(i * 31 + k * 7 + 1));
  }
  for (let i = 0; i < MAXW; i++) st.walkers.push({ g: 0, mode: 4, wait: 0, hop: 0, a: 0, on: false, tr: [-1, -1, -1, -1], ta: [0, 0, 0, 0], ph: 0 });
  return st;
}

// the landscape of one K: each locus looks its contribution up in a table of 2^(K+1) entries, and every entry
// moves on its own slow cycle
function level(st, k, out) {
  const tab = st.tab, T = st.T;
  out.fill(0);
  for (let i = 0; i < NL; i++) {
    const mask = st.mask[i * (NL + 1) + k], sd = st.tseed[i * (NL + 1) + k];
    let m = 0;
    do {
      const h = hash(sd + Math.imul(m, 0x9e3779b1));
      const h2 = hash(h + 0x632be5ab);
      let p = (h & 0xffff) / 65536 + (FREQ0 + ((h >>> 16) / 65536) * (FREQ1 - FREQ0)) * T;
      let q = (h2 & 0xffff) / 65536 + (FREQ0 + ((h2 >>> 16) / 65536) * (FREQ1 - FREQ0)) * T;
      p -= floor(p); q -= floor(q);
      const x = 2 * p - 1, y = 2 * q - 1;
      tab[m] = 2.83 * (x * (1 - (x < 0 ? -x : x)) + y * (1 - (y < 0 ? -y : y)));
      m = (m - mask) & mask;
    } while (m !== 0);
    for (let g = 0; g < NP; g++) out[g] += tab[g & mask];
  }
}

// a slow wash of four plane waves moves the hue index across the panel, by up to 0.2 of the palette
const WS = [
  { lx: 83, ly: 47, T: 37, p: 0.9, a: 0.11 },
  { lx: -61, ly: 109, T: -53, p: 3.8, a: 0.11 },
  { lx: 127, ly: -71, T: 71, p: 5.6, a: 0.09 },
  { lx: 53, ly: 61, T: -29, p: 2.4, a: 0.07 },
];
const WL = [
  { lx: 97, ly: -57, T: 43, p: 1.7, a: 0.09 },
  { lx: 71, ly: 89, T: -61, p: 4.4, a: 0.09 },
  { lx: -113, ly: 67, T: 89, p: 0.3, a: 0.07 },
  { lx: 59, ly: -131, T: -31, p: 5.1, a: 0.05 },
];
const washL = new Float32Array(NP);
const cS = new Float32Array(4 * W), cC = new Float32Array(4 * W), rS = new Float32Array(4 * H), rC = new Float32Array(4 * H);
const wash = new Float32Array(NP);
function buildWash(T) {
  for (let k = 0; k < 4; k++) {
    const w = WS[k];
    for (let x = 0; x < W; x++) { const a = TAU * x / w.lx; cS[k * W + x] = sin(a); cC[k * W + x] = cos(a); }
    for (let y = 0; y < H; y++) { const b = TAU * (y / w.ly - T / w.T) + w.p; rS[k * H + y] = sin(b); rC[k * H + y] = cos(b); }
  }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let g = 0;
    for (let k = 0; k < 4; k++) g += WS[k].a * (cS[k * W + x] * rC[k * H + y] + cC[k * W + x] * rS[k * H + y]);
    wash[y * W + x] = g;
  }
  for (let k = 0; k < 4; k++) {
    const w = WL[k];
    for (let x = 0; x < W; x++) { const a = TAU * x / w.lx; cS[k * W + x] = sin(a); cC[k * W + x] = cos(a); }
    for (let y = 0; y < H; y++) { const b = TAU * (y / w.ly - T / w.T) + w.p; rS[k * H + y] = sin(b); rC[k * H + y] = cos(b); }
  }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let g = 0;
    for (let k = 0; k < 4; k++) g += WL[k].a * (cS[k * W + x] * rC[k * H + y] + cC[k * W + x] * rS[k * H + y]);
    washL[y * W + x] = g;
  }
}

function recompute(st, kv) {
  const K = st.K;
  let k0 = floor(K), f = K - k0;
  if (k0 >= 12) { k0 = 12; f = 0; }
  const F = st.F, L0 = st.L0, L1 = st.L1;
  level(st, k0, L0);
  if (f > 0.003) {
    level(st, k0 + 1, L1);
    const a = cos(f * PI / 2), b = sin(f * PI / 2);
    for (let g = 0; g < NP; g++) F[g] = a * L0[g] + b * L1[g];
  } else F.set(L0);
  let sum = 0, sq = 0;
  for (let g = 0; g < NP; g++) { const v = F[g]; sum += v; sq += v * v; }
  const mu = sum / NP, isd = 1 / sqrt(max(1e-9, sq / NP - mu * mu));
  // steepest ascent, then pointer jumping to the peak
  const ptr = st.ptr;
  let np = 0;
  for (let g = 0; g < NP; g++) {
    let best = g, bf = F[g];
    for (let b = 0; b < NL; b++) { const n = g ^ (1 << b); if (F[n] > bf) { bf = F[n]; best = n; } }
    ptr[g] = best;
    if (best === g) np++;
  }
  for (let it = 0; it < 8; it++) {
    let ch = false;
    for (let g = 0; g < NP; g++) { const q = ptr[ptr[g]]; if (q !== ptr[g]) { ptr[g] = q; ch = true; } }
    if (!ch) break;
  }
  st.nPeaks = np;
  // the highest peaks get a halo
  const top = [];
  for (let g = 0; g < NP; g++) if (ptr[g] === g) {
    if (top.length < NH) { top.push(g); } else {
      let wi = 0;
      for (let j = 1; j < NH; j++) if (F[top[j]] < F[top[wi]]) wi = j;
      if (F[g] > F[top[wi]]) top[wi] = g;
    }
  }
  const T = st.T;
  const pw = 0.09 * sin(TAU * T / 47 + 1.3) + 0.07 * sin(TAU * T / 31 + 4.1) + 0.05 * sin(TAU * T / 73 + 2.2) + 0.03 * sin(TAU * T / 19 + 0.4);
  buildWash(T);
  const bmin = st.bmin;
  bmin.fill(1e9);
  for (let g = 0; g < NP; g++) { const rt = ptr[g]; if (F[g] < bmin[rt]) bmin[rt] = F[g]; }
  const lut = st.pal;
  const nxt = st.nxt;
  const dep = 1 - 0.4 * cl((st.K - 6) / 6, 0, 1);
  for (let p = 0; p < NP; p++) {
    const g = pix2g[p], rt = ptr[g];
    const z = (F[g] - mu) * isd;
    let v1 = cl(0.5 + 0.2 * z, 0, 1);
    v1 = v1 * v1 * (3 - 2 * v1);
    const rel = (F[g] - bmin[rt]) / max(1e-6, F[rt] - bmin[rt]);
    const bb = cl(0.5 + (WV1 * v1 + WR * rel - 0.5) * dep * GAIN, 0, 1);
    const v = (FLOOR + (LMAX - FLOOR) * bb) * (1 + washL[p]);
    const j = cl(uPix[g2pix[rt]] + ((v - 0.6) * HSH + pw + wash[p]) * NC | 0, 0, NC) * 3;
    const sh = (1 - v) * TINT;
    nxt[p * 3] = lut[j] * v + 40 * sh; nxt[p * 3 + 1] = lut[j + 1] * v + 24 * sh; nxt[p * 3 + 2] = lut[j + 2] * v + 90 * sh;
  }
  for (let q = 0; q < top.length; q++) {
    const g = top[q], p = g2pix[g], px = p & 63, py = p >> 6;
    const j = uPix[p] * 3;
    const mx = max(lut[j], lut[j + 1], lut[j + 2], 1), kk = CAP / mx;
    const hr = (lut[j] * kk) * 0.55 + CAP * 0.45, hg = (lut[j + 1] * kk) * 0.55 + CAP * 0.45, hb = (lut[j + 2] * kk) * 0.55 + CAP * 0.45;
    for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) {
      const x = px + dx, y = py + dy;
      if (x < 0 || x >= W || y < 0 || y >= H) continue;
      const rr = sqrt(dx * dx + dy * dy);
      if (rr > 3.3) continue;
      const t = 1 - rr / 3.3;
      const a = t * t * 0.9;
      const o = (y * W + x) * 3;
      nxt[o] += (hr - nxt[o]) * a; nxt[o + 1] += (hg - nxt[o + 1]) * a; nxt[o + 2] += (hb - nxt[o + 2]) * a;
    }
  }
}

// ---- walkers -----------------------------------------------------------------------
function spawn(wk) {
  wk.g = floor(Math.random() * NP) & (NP - 1);
  wk.mode = 0; wk.a = 0; wk.hop = Math.random() * 0.3; wk.wait = 0;
  wk.tr = [-1, -1, -1, -1]; wk.ta = [0, 0, 0, 0];
}

function walkerStep(st, wk, hopLen) {
  const F = st.F;
  const g = wk.g;
  const f0 = F[g];
  let best = -1, bf = f0, nUp = 0, pick = -1;
  for (let b = 0; b < NL; b++) {
    const n = g ^ (1 << b);
    if (F[n] > bf) { bf = F[n]; best = n; }
    if (F[n] > f0) { nUp++; if (Math.random() * nUp < 1) pick = n; }
  }
  if (best < 0) { wk.mode = 1; wk.wait = 1.4 + Math.random() * 2.2; return; }
  const to = Math.random() < 0.45 ? best : pick;
  // leave a trail mark where it was
  for (let i = 3; i > 0; i--) { wk.tr[i] = wk.tr[i - 1]; wk.ta[i] = wk.ta[i - 1]; }
  wk.tr[0] = g2pix[g]; wk.ta[0] = 0;
  wk.g = to;
  wk.mode = 0;
  wk.hop = hopLen;
}

function advanceWalkers(st, d, k4) {
  const u = (cl(k4, -1, 1) + 1) / 2;
  const gl = st.gl;
  const dec = exp(-d / 0.8);
  for (let g = 0; g < NP; g++) gl[g] *= dec;
  const n = Math.round(31 * pow(u, 1.6));
  const hopLen = 0.3 - 0.14 * u;
  for (let i = 0; i < MAXW; i++) {
    const wk = st.walkers[i];
    const want = i < n;
    if (want && !wk.on) { wk.on = true; spawn(wk); }
    if (!want && wk.on) { wk.on = false; wk.mode = 3; }
    if (wk.mode === 3) { wk.a -= d * 3; if (wk.a <= 0) { wk.a = 0; wk.mode = 4; } for (let q = 0; q < 4; q++) wk.ta[q] += d; continue; }
    if (wk.mode === 4) continue;
    for (let q = 0; q < 4; q++) wk.ta[q] += d;
    wk.a = min(1, wk.a + d * 4);
    { const r = st.ptr[wk.g]; gl[r] += (wk.a - gl[r]) * (1 - exp(-d / 0.15)); }
    wk.ph += d;
    if (wk.mode === 0) {
      wk.hop -= d;
      if (wk.hop <= 0) walkerStep(st, wk, hopLen);
    } else if (wk.mode === 1) {
      wk.wait -= d;
      // the landscape drifts: a walker whose peak has gone climbs again
      let up = false;
      for (let b = 0; b < NL; b++) if (st.F[wk.g ^ (1 << b)] > st.F[wk.g]) { up = true; break; }
      if (up) { wk.mode = 0; wk.hop = hopLen; }
      else if (wk.wait <= 0) { wk.mode = 2; }
    } else if (wk.mode === 2) {
      // a restart: fade out where it is, then appear elsewhere
      wk.a -= d * 3;
      if (wk.a <= 0) spawn(wk);
    }
  }
}

function drawWalkers(st, buf) {
  const put = (px, py, r, g, b, a) => {
    if (px < 0 || px >= W || py < 0 || py >= H) return;
    const o = (py * W + px) * 3;
    buf[o] += (r - buf[o]) * a; buf[o + 1] += (g - buf[o + 1]) * a; buf[o + 2] += (b - buf[o + 2]) * a;
  };
  const dim = (px, py, k) => {
    if (px < 0 || px >= W || py < 0 || py >= H) return;
    const o = (py * W + px) * 3;
    buf[o] *= k; buf[o + 1] *= k; buf[o + 2] *= k;
  };
  for (let i = 0; i < MAXW; i++) {
    const wk = st.walkers[i];
    if (wk.mode === 4) continue;
    const p = g2pix[wk.g], px = p & 63, py = p >> 6;
    const al = wk.a;
    if (al <= 0.01) continue;
    // a ring that darkens, so the body stands off the picture
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
      if (abs(dx) < 2 && abs(dy) < 2) continue;
      if (abs(dx) === 2 && abs(dy) === 2) continue;
      dim(px + dx, py + dy, 1 - 0.5 * al);
    }
    for (let q = 3; q >= 0; q--) {
      if (wk.tr[q] < 0) continue;
      const a = (1 - wk.ta[q] / 0.9);
      if (a <= 0) continue;
      const tx = wk.tr[q] & 63, ty = wk.tr[q] >> 6;
      const aa = a * a * 0.7 * al;
      put(tx, ty, 230, 240, 255, aa); put(tx + 1, ty, 230, 240, 255, aa);
      put(tx, ty + 1, 230, 240, 255, aa); put(tx + 1, ty + 1, 230, 240, 255, aa);
    }
    const pulse = wk.mode === 1 ? 0.88 + 0.12 * sin(wk.ph * 5) : 1;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const c = (dx === 0 && dy === 0) ? 1 : 0.8;
      put(px + dx, py + dy, 255 * pulse, 245 * pulse, 225 * pulse, al * c);
    }
  }
}

// ---- hooks -------------------------------------------------------------------------
const knobsOf = (kv) => [cl(kv[0], 0, 1), cl(kv[1], 1, 12), cl(kv[2], -1, 1), cl(kv[3], -1, 1)];

export function setup(params) {
  params.st = null;
}

export function update(dt, input, params) {
  const kv = knobsOf((input && input.knobValues) || [0, 2, 0, 0.06]);
  let st = params.st;
  const d = cl(dt || 0, 0, 0.1);
  if (!st) {
    st = params.st = initState();
    st.K = kv[1];
    st.T = 20;
    buildPalette(st, kv[0]);
    recompute(st, kv);
    st.cur.set(st.nxt);
    for (let i = 0; i < MAXW; i++) { const wk = st.walkers[i]; wk.ph = Math.random() * 6; }
    for (let k = 0; k < 90; k++) advanceWalkers(st, 1 / 30, kv[3]);
    return;
  }
  if (abs(kv[0] - st.hueNow) > 0.002) buildPalette(st, kv[0]);
  st.K += (kv[1] - st.K) * (1 - exp(-d / 0.25));
  st.T += d * 0.7 * 1.5 ** kv[2];
  st.acc += d;
  if (st.acc >= REC) { st.acc -= REC; recompute(st, kv); }
  // what is shown follows the landscape with a lag of about 0.3 s, so a change of basin is a short fade
  const cur = st.cur, nxt = st.nxt, k = 1 - exp(-d / TAUC);
  for (let i = 0; i < NP * 3; i++) cur[i] += (nxt[i] - cur[i]) * k;
  advanceWalkers(st, d, kv[3]);
  // the glow of a walker's basin is looked up by pixel and follows the same lag, so a pixel that changes basin does not jump
  const gl = st.gl, glp = st.glp, ptr = st.ptr, kg = 1 - exp(-d / 0.25);
  for (let p = 0; p < NP; p++) glp[p] += (gl[ptr[pix2g[p]]] - glp[p]) * kg;
}

export function draw(display, params) {
  if (!params.st) update(0, { knobValues: [0, 2, 0, 0.06] }, params);
  const st = params.st;
  const cur = st.cur, buf = st.buf;
  const glp = st.glp;
  for (let p = 0; p < NP; p++) {
    const m = 1 + GLOW * glp[p];
    const o = p * 3;
    buf[o] = cur[o] * m; buf[o + 1] = cur[o + 1] * m; buf[o + 2] = cur[o + 2] * m;
  }
  drawWalkers(st, buf);
  for (let p = 0; p < NP; p++) {
    let r = buf[p * 3], g = buf[p * 3 + 1], b = buf[p * 3 + 2];
    const mx = r > g ? (r > b ? r : b) : (g > b ? g : b);
    if (mx > CAP) { const k = CAP / mx; r *= k; g *= k; b *= k; }
    display.setPixel(p & 63, p >> 6, (r + 0.5) | 0, (g + 0.5) | 0, (b + 0.5) | 0);
  }
}
