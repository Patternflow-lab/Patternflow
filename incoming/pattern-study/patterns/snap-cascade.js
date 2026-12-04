// ===== Patternflow pattern =====
// Title:   Snap Cascade
// Family:  brittlesnap
// Idea:    Dry brittle rods held at both ends bow slowly until the most bent spot snaps, and the release bends both halves past the limit again, so each rod breaks into pieces that tumble out of the frame while new rods slide in from the top.
// Author:  patternflow-lab
// Date:    2026-12-03
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: fragmentation of bent dry spaghetti by cascading cracks (Basile Audoly and Sebastien Neukirch, 2005, year from memory); twisting it first so it breaks in two (Ronald Heisser and others, 2018, year from memory); the beam model and the drawing original, pattern round 338
// Round:   338
// ===============================
// @matrix 64x128
// @knobs Twist=0..1, Rods=1..4, Clamp=-1..1, Brittle=-1..1
//
// Knob 1: Twist. How far each rod is twisted before it is bent. At 0, the opening, a rod breaks into three to seven pieces, four or five most often. Turning it up winds a pale helical stripe round every rod (one turn in 80 LED at 0.1, in 8 LED at 1) and raises the bending a crack needs: three to five pieces at 0.25, mostly two at 0.5, and from 0.75 every rod breaks cleanly in two.
// Knob 2: Rods. How many rods stand side by side: 3 rods 8 LED thick at 1, 6 rods 4.5 LED thick at 2 (the opening), 9 and 12 rods 3 LED thick at 3 and 4. A crowded row mostly bows one way, so it nests instead of crossing.
// Knob 3: Clamp. How the ends are held. At 0 they are pinned and the rods bow into a C. Towards -1 a steel press pushes each rod at its middle and the C sharpens into a V (three-point bending), mostly four pieces. Towards 1 the ends are clamped square and the rods bend into an S or a W and break in two to five.
// Knob 4: Brittle. At -1 a rod bows 27 percent of its length before it cracks and breaks into two to four long pieces, mostly three. At 0.06, the opening, it bows about 15 percent and each crack throws two or three 2x2 crumbs. At 1 it snaps from a 4 percent bow into six to nine short shards with five or six crumbs a crack.
//
// After the first crack each half is a beam stepped with the explicit beam equation, cracking again where it bends past a node's strength. The twin, snap-cascade.h, is integer-exact.

const W = 64, H = 128, N = 32, M = 31;
const STEP = 8333, MAXR = 12, MAXF = 64, MAXC = 80, MAXL = 24;
const WARP0 = 24, WMAX = 3072, SLIDE_US = 1100000, CASC_US = 2400000, QUIET_US = 700000, FLASH_US = 260000, PRIME_US = 1600000;
const GRAV = 28, LAM = 51, VSC = 9;
const EMPTY = 0, SLIDE = 1, LOAD = 2, CASC = 3;
const OPEN = [0, 2, 0, 0.06];
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const ab = (v) => (v < 0 ? -v : v);

// sin(pi x), x in 1/4096 of a half turn, Q14, by Bhaskara's formula in integers
function sinpi(x) {
  const h = x & 4095, p = h * (4096 - h), s = Math.floor((p * 262144) / (83886080 - 4 * p));
  return x & 4096 ? -s : s;
}
const SIN = new Int32Array(1024);
for (let i = 0; i < 1024; i++) SIN[i] = sinpi(i << 3);
function isqrt(n) {
  let r = 0, b = 1 << 30;
  while (b > n) b >>= 2;
  for (; b !== 0; b >>= 2) if (n >= r + b) { n -= r + b; r = (r >> 1) + b; } else r >>= 1;
  return r;
}
// atan of 0..1 (Q12) in 1/65536 turn; the angle of (x, y) from +y
const atq = (r) => 2 * r + ((2848 * ((r * (4096 - r)) >> 12)) >> 12);
function iatan2(x, y) {
  const ax = ab(x), ay = ab(y);
  if (ax === 0 && ay === 0) return 0;
  const a = ax <= ay ? atq(((ax << 12) / ay) | 0) : 16384 - atq(((ay << 12) / ax) | 0);
  if (y >= 0) return x >= 0 ? a : (65536 - a) & 65535;
  return x >= 0 ? 32768 - a : 32768 + a;
}

// across a rod, t = -1..1 as 0..256: surface depth and angle
const SQ = new Int32Array(257), PHI = new Int32Array(257);
for (let i = 0, t, a; i <= 256; i++) {
  t = (i - 128) * 2; SQ[i] = isqrt(65536 - t * t); a = iatan2(t, SQ[i]); PHI[i] = a > 32768 ? a - 65536 : a;
}
// how much wider a leaning rod is across a row
const SECT = new Int32Array(256);
for (let s = 0; s < 256; s++) SECT[s] = isqrt(65536 + s * 4 * (s * 4));
// the stripe across one turn
const STR = new Int32Array(256);
for (let i = 0, d; i < 256; i++) STR[i] = (d = i < 128 ? i : 256 - i) < 18 ? 256 : d < 42 ? (((42 - d) * 256) / 24) | 0 : 0;
// wheat by the light on it
const RR = new Int32Array(257), RG = new Int32Array(257), RB = new Int32Array(257);
for (let l = 0; l <= 256; l++) {
  const k = 50 + ((l * 206) >> 8), sp = l > 190 ? ((l - 190) * (l - 190)) >> 5 : 0;
  RR[l] = cl(((226 * k) >> 8) + sp, 0, 255); RG[l] = cl(((190 * k) >> 8) + sp, 0, 255); RB[l] = cl(((112 * k) >> 8) + ((sp * 3) >> 2), 0, 255);
}
// a flash by squared distance, out to 7 LED
const FL = new Int32Array(800);
for (let d = 0, q; d < 800; d++) FL[d] = (((q = d < 784 ? 784 - d : 0) * q / 2401) | 0) + (d < 40 ? (40 - d) * 6 : 0);
const CRUMB = [238, 210, 150, 222, 186, 110, 196, 158, 90, 246, 228, 180];
// buckled shapes: V, C, S, W and an imperfection
const SHP = new Int32Array(5 * N);
for (let i = 0; i < N; i++) {
  const s = (((i < M - i ? i : M - i) * 4096) / M) | 0, u = ((i * 4096) / M) | 0, s1 = sinpi(u);
  SHP[i] = 3 * s - 4 * ((((s * s) >> 12) * s) >> 12);
  SHP[N + i] = s1 >> 2;
  SHP[2 * N + i] = (sinpi(2 * u) * s1) >> 16;
  SHP[3 * N + i] = (sinpi(3 * u) * s1) >> 16;
  SHP[4 * N + i] = sinpi(2 * u) >> 2;
}
for (let m = 0; m < 5; m++) {
  let mx = 1;
  for (let i = 0; i < N; i++) mx = ab(SHP[m * N + i]) > mx ? ab(SHP[m * N + i]) : mx;
  for (let i = 0; i < N; i++) SHP[m * N + i] = ((SHP[m * N + i] * 4096) / mx) | 0;
}
const MODEF = [0, 0, 160, 120];

// the twin's esp_random()
const rnd32 = () => Math.floor(Math.random() * 4294967296);
function hash(x) {
  x = Math.imul(x ^ (x >>> 16), 0x7feb352d);
  x = Math.imul(x ^ (x >>> 15), 0x846ca68b | 0);
  return (x ^ (x >>> 16)) >>> 0;
}

// rods, pieces, crumbs, flashes, and the nodes of every rod
const ARR = [["rs rt rd rT rx ry rl rsg rmo rep rsd ra rb rwp rwa rq rnk ras rpx rpa rys rg rdt rdb rtw rsp", MAXR], ["fa fx fy fvx fvy fth fom fhl fq fdn fsp", MAXF], ["ca cx cy cvx cvy cq csh", MAXC], ["la lx ly lage", MAXL], ["w v thr", MAXR * N]];
function newState() {
  const st = { n: 0, tw: 0, e: 0, bt: 135, primed: false, acc: 0, sw: 0, rad: 512 };
  st.c = new Uint32Array([0x2545f491, 0x1b873593, 0x6a09e667, 0x3c6ef372, 0x510e527f, 0x9b05688c, 0x1f83d9ab]);
  for (const [ks, n] of ARR) for (const k of ks.split(" ")) st[k] = new Int32Array(n);
  return st;
}
// clocks: lengths, load times, light, light, band, band, row bow
const CLK = [29, 41, 37, 23, 19, 53, 61];

function spawn(st, j) {
  const r1 = rnd32(), r2 = rnd32(), r3 = rnd32(), r4 = rnd32();
  const L = cl(82 * 256 + ((7680 * SIN[st.c[0] >>> 22]) >> 14) + (((r1 >>> 16) * 14336) >>> 16) - 7168, 12288, 31744);
  st.rl[j] = L; st.ry[j] = 512 + (((r2 >>> 16) * (31744 - L)) >>> 16);
  const sw = st.sw;
  st.rx[j] = (((2 * j + 1) * sw) >> 1) + ((((r3 & 255) - 128) * ((sw / 3) | 0)) >> 7);
  // crowded rows bow one way; a bow that would leave the panel turns in
  const reach = (L >> 8) * (69 - ((st.bt * 58) >> 8)) + 512;
  const sg = ((r3 >>> 10) & 255) < (12 - st.n) * 28 ? ((r3 >>> 8) & 1 ? 1 : -1) : SIN[st.c[6] >>> 22] >= 0 ? 1 : -1;
  st.rsg[j] = st.rx[j] - reach < 0 ? 1 : st.rx[j] + reach > 16384 ? -1 : sg;
  st.rmo[j] = (r3 >>> 9) & 1 ? 2 : 3; st.rep[j] = ((r3 >>> 18) & 1023) - 512; st.rsd[j] = r4 | 0;
  const tb = 5600000 + ((37500 * SIN[st.c[1] >>> 22]) >> 8);
  st.rT[j] = (tb >> 8) * (154 + (((r2 & 255) * 205) >> 8));
  st.rs[j] = SLIDE; st.rt[j] = 0; st.rd[j] = SLIDE_US;
}

function layout(st, n) {
  st.n = n; st.sw = (16384 / n) | 0;
  st.rad = cl((st.sw * 54) >> 8, 384, 1024);
  for (let j = 0; j < MAXR; j++) st.rs[j] = EMPTY;
  // every rod already loading, each at its own stage
  for (let j = 0; j < n; j++) {
    spawn(st, j);
    const r = rnd32();
    st.rs[j] = LOAD; st.rt[j] = (st.rT[j] >> 8) * (46 + ((((j * 158 + (r >>> 26)) & 255) * 190) >> 8));
  }
}

// the bow (Q12 LED) at which rod j snaps
function ampStar(st, j) {
  const e = st.e, frac = 69 - ((st.bt * 58) >> 8);
  const fac = e < 0 ? 256 - ((26 * -e) >> 8) : 256 - (((256 - MODEF[st.rmo[j]]) * e) >> 8);
  return (((st.rl[j] * frac) >> 4) * fac) >> 8;
}
function shapeInto(st, j, A, out, o) {
  const e = st.e, m = st.rmo[j] * N, sg = st.rsg[j], ep = st.rep[j];
  for (let i = 0; i < N; i++) {
    const c = SHP[N + i];
    let s = e < 0 ? c + (((SHP[i] - c) * -e) >> 8) : c + (((SHP[m + i] - c) * e) >> 8);
    s += (ep * SHP[4 * N + i]) >> 12;
    out[o + i] = sg * ((A * s) >> 12);
  }
}
const loadF = (st, j) => cl(((st.rt[j] * 16) / ((st.rT[j] >> 8) | 1)) | 0, 0, 4096);
function loadAmp(st, j) {
  const f = loadF(st, j);
  return (ampStar(st, j) * ((isqrt(f << 12) + f) >> 1)) >> 12;
}
const shorten = (A, L) => (((((A >> 4) * (A >> 4)) / L) | 0) * 614) >> 8;
// how near a free end the next crack may open
function shield(st, j, c) {
  const h = hash((st.rsd[j] ^ Math.imul(st.rnk[j] * 2 + c + 1, 0x85ebca6b)) >>> 0);
  return cl(5 - ((st.bt * 4) >> 8), 2, 5) + (((h >>> 16) * 3) >>> 16);
}

// a crack: a flash and crumbs
function burst(st, j, x8, y8) {
  for (let l = 0; l < MAXL; l++)
    if (!st.la[l]) { st.la[l] = 1; st.lx[l] = x8; st.ly[l] = y8; st.lage[l] = 0; break; }
  const cnt = ((st.bt * 5) >> 8) + (rnd32() >>> 31), q = cl((st.rwp[j] / 12) | 0, 1, 256);
  for (let k = 0; k < cnt; k++) {
    const r = rnd32();
    for (let c = 0; c < MAXC; c++)
      if (!st.ca[c]) {
        st.ca[c] = 1; st.cx[c] = x8 << 4; st.cy[c] = y8 << 4;
        st.cvx[c] = ((r & 1023) - 512) * 3; st.cvy[c] = -(((r >>> 10) & 1023) * 2) - 300;
        st.cq[c] = q; st.csh[c] = r >>> 30;
        break;
      }
  }
}
function crackAt(st, j, i) {
  const o = j * N, len = st.ry[j] + st.rl[j] - st.rys[j];
  burst(st, j, st.rx[j] + ((st.w[o + i] + st.w[o + i + 1]) >> 5), st.rys[j] + ((((2 * i + 1) * len) / (2 * M)) | 0));
}

function snap(st, j) {
  const A = ampStar(st, j), o = j * N, w = st.w, thr = st.thr;
  shapeInto(st, j, A, w, o);
  for (let i = 0; i < N; i++) st.v[o + i] = 0;
  st.ras[j] = A;
  st.rpx[j] = st.rx[j] + ((w[o + 15] + w[o + 16]) >> 5);
  st.rpa[j] = st.e < 0 ? cl(-st.e * 2, 0, 256) : 0;
  st.rys[j] = st.ry[j] + shorten(A, st.rl[j]);
  st.rg[j] = st.e < 0 ? -256 : -256 + 2 * st.e;
  // flawed strengths; the first crack where bending over strength is highest
  const flaw = 102 + st.bt, seed = st.rsd[j] >>> 0;
  for (let i = 0; i < N; i++) thr[o + i] = 1024 - (((hash((seed + Math.imul(i + 1, 0x9e3779b9)) >>> 0) >>> 16) * flaw) >>> 16);
  let k = 2, kk = 1;
  for (let i = 2; i <= M - 3; i++) {
    const c = ab(w[o + i - 1] - 2 * w[o + i] + w[o + i + 1]);
    if (c * thr[o + k] > kk * thr[o + i]) { k = i; kk = c; }
  }
  const kc = ((kk * 1024) / thr[o + k]) | 0;
  const R = 320 - ((st.bt * 102) >> 8) + ((77 * st.tw) >> 8) + ((300 * st.tw * st.tw) >> 16);
  for (let i = 0; i < N; i++) thr[o + i] = (((kc * thr[o + i]) >> 10) * R) >> 8;
  st.ra[j] = k; st.rb[j] = k + 1; st.rwp[j] = WARP0; st.rwa[j] = 0; st.rq[j] = 0; st.rnk[j] = 1;
  st.rs[j] = CASC; st.rt[j] = 0; st.rtw[j] = st.tw << 5; st.rsp[j] = (j * 9000) & 65535;
  st.rdt[j] = shield(st, j, 0);
  st.rdb[j] = shield(st, j, 1);
  crackAt(st, j, k);
}

// nodes i0..i1 fly off as a stick
function makeFrag(st, j, i0, i1, kick) {
  const o = j * N, w = st.w, v = st.v, yT = st.rys[j], len = st.ry[j] + st.rl[j] - yT, hy = (len / M) | 0;
  let sx = 0, sy = 0, sv = 0, num = 0, den = 0;
  for (let i = i0; i <= i1; i++) {
    const d = 2 * i - i0 - i1;
    sx += st.rx[j] + (w[o + i] >> 4);
    sy += yT + (((len * i) / M) | 0);
    sv += v[o + i];
    num += v[o + i] * d;
    den += d * d;
  }
  const cnt = i1 - i0 + 1, r = rnd32();
  let f = 0;
  while (f < MAXF && st.fa[f]) f++;
  if (f === MAXF) return;
  st.fa[f] = 1; st.fx[f] = ((sx * 16) / cnt) | 0; st.fy[f] = ((sy * 16) / cnt) | 0;
  st.fth[f] = iatan2((w[o + i1] >> 4) - (w[o + i0] >> 4), (((len * i1) / M) | 0) - (((len * i0) / M) | 0));
  st.fhl[f] = (cnt * hy) >> 1;
  let vx = ((sv / cnt) | 0) * VSC, om = den ? (((((num * 2) / den) | 0) * 5868) / hy) | 0 : 0;
  if (kick) {
    const spd = (st.ras[j] >> 6) + 600;
    vx -= st.rsg[j] * ((spd * (128 + ((r >>> 24) & 127))) >> 8);
    st.fvy[f] = -(((r & 4095) * spd) >> 12) - 120;
    om += ((r >>> 12) & 1023) - 512;
    st.fq[f] = cl((st.rwp[j] / 12) | 0, 1, 256);
  } else {
    vx >>= 2;
    om = (om >> 2) + ((r >>> 12) & 127) - 64;
    st.fvy[f] = ((r & 1023) - 512) >> 1;
    st.fq[f] = 256;
  }
  st.fvx[f] = vx; st.fom[f] = om; st.fdn[f] = st.rtw[j]; st.fsp[f] = st.rsp[j];
}

// one explicit beam step on a stub from its clamp to its free end
const X = new Int32Array(N + 6), D4 = new Int32Array(N);
function beamStub(st, o, fixed, free, dir, g, mu) {
  const w = st.w, v = st.v, n = (free - fixed) * dir;
  X[0] = (g * w[o + fixed + 2 * dir] + 128) >> 8;
  X[1] = (g * w[o + fixed + dir] + 128) >> 8;
  for (let t = 0; t <= n; t++) X[t + 2] = w[o + fixed + t * dir];
  const wa = w[o + free], wb = w[o + free - dir], wc = w[o + free - 2 * dir];
  X[n + 3] = 2 * wa - wb; X[n + 4] = 4 * wa - 4 * wb + wc;
  for (let t = 1; t <= n; t++) D4[t] = X[t] - 4 * X[t + 1] + 6 * X[t + 2] - 4 * X[t + 3] + X[t + 4];
  for (let t = 1; t <= n; t++) {
    const i = o + fixed + t * dir;
    let vi = v[i] - ((D4[t] * LAM + 128) >> 8);
    vi -= (vi * mu + 32768) >> 16;
    v[i] = vi; w[i] += vi;
  }
}

function beam(st, j) {
  const o = j * N, w = st.w, thr = st.thr, mu = 393 - ((st.bt * 327) >> 8);
  beamStub(st, o, 0, st.ra[j], 1, st.rg[j], mu);
  beamStub(st, o, M, st.rb[j], -1, st.rg[j], mu);
  const a = st.ra[j];
  for (let i = a - st.rdt[j]; i >= 2; i--)
    if (ab(w[o + i - 1] - 2 * w[o + i] + w[o + i + 1]) > thr[o + i]) {
      makeFrag(st, j, i + 1, a, true);
      st.ra[j] = i; st.rnk[j]++; st.rq[j] = 0; st.rdt[j] = shield(st, j, 0);
      crackAt(st, j, i);
      break;
    }
  const b = st.rb[j];
  for (let i = b + st.rdb[j]; i <= M - 2; i++)
    if (ab(w[o + i - 1] - 2 * w[o + i] + w[o + i + 1]) > thr[o + i]) {
      makeFrag(st, j, b, i - 1, true);
      st.rb[j] = i; st.rnk[j]++; st.rq[j] = 0; st.rdb[j] = shield(st, j, 1);
      crackAt(st, j, i - 1);
      break;
    }
}

function cascade(st, j) {
  st.rq[j] += STEP;
  const wp = cl(st.rwp[j] + (st.rwp[j] >> 5) + 1, 0, WMAX);
  st.rwp[j] = wp; st.rwa[j] += wp;
  while (st.rwa[j] >= 256) { st.rwa[j] -= 256; beam(st, j); }
  const q = (wp / 12) | 0;
  st.rtw[j] -= ((st.rtw[j] >> 5) * q) >> 8;
  st.rsp[j] = (st.rsp[j] + ((st.rtw[j] * q) >> 9)) & 65535;
  if (st.rt[j] >= CASC_US && st.rq[j] >= QUIET_US) {
    makeFrag(st, j, 0, st.ra[j], false);
    makeFrag(st, j, st.rb[j], M, false);
    st.rs[j] = EMPTY; st.rt[j] = 0; st.rd[j] = 300000 + (rnd32() >>> 22) * 1000;
  }
}

function step(st) {
  for (let j = 0; j < st.n; j++) {
    st.rt[j] += STEP;
    const s = st.rs[j];
    if (s === EMPTY) { if (st.rt[j] >= st.rd[j]) spawn(st, j); }
    else if (s === SLIDE) { if (st.rt[j] >= st.rd[j]) { st.rs[j] = LOAD; st.rt[j] = 0; } }
    else if (s === LOAD) { if (st.rt[j] >= st.rT[j]) snap(st, j); }
    else cascade(st, j);
  }
  for (let f = 0; f < MAXF; f++) {
    if (!st.fa[f]) continue;
    const q = (st.fq[f] = cl(st.fq[f] + (st.fq[f] >> 5) + 1, 0, 256));
    st.fvy[f] += (GRAV * q) >> 8; st.fx[f] += (st.fvx[f] * q) >> 8; st.fy[f] += (st.fvy[f] * q) >> 8;
    st.fth[f] = (st.fth[f] + ((st.fom[f] * q) >> 8)) & 65535;
    st.fsp[f] = (st.fsp[f] + ((st.fdn[f] * q) >> 10)) & 65535;
    const x8 = st.fx[f] >> 4, y8 = st.fy[f] >> 4, hl = st.fhl[f];
    if (y8 - hl > 33280 || x8 + hl < -512 || x8 - hl > 16896 || y8 < -40960) st.fa[f] = 0;
  }
  for (let c = 0; c < MAXC; c++) {
    if (!st.ca[c]) continue;
    const q = (st.cq[c] = cl(st.cq[c] + (st.cq[c] >> 5) + 1, 0, 256));
    st.cvy[c] += (GRAV * q) >> 8; st.cx[c] += (st.cvx[c] * q) >> 8; st.cy[c] += (st.cvy[c] * q) >> 8;
    if (st.cy[c] > 552960 || st.cx[c] < -8192 || st.cx[c] > 270336) st.ca[c] = 0;
  }
  for (let l = 0; l < MAXL; l++) if (st.la[l] && (st.lage[l] += STEP) >= FLASH_US) st.la[l] = 0;
}

function advance(st, us) {
  for (let k = 0; k < 7; k++) st.c[k] = st.c[k] + Math.imul(us, CLK[k]);
  st.acc += us;
  while (st.acc >= STEP) { st.acc -= STEP; step(st); }
}

export function setup(params) {
  params.st = newState();
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st, kv = (input && input.knobValues) || OPEN;
  st.tw = Math.floor(cl(kv[0], 0, 1) * 256);
  const n = cl(Math.floor(cl(kv[1], 1, 4) * 3 + 0.5), 3, 12);
  st.e = Math.floor(cl(kv[2], -1, 1) * 256);
  st.bt = cl(Math.floor((cl(kv[3], -1, 1) + 1) * 128), 0, 256);
  if (n !== st.n) layout(st, n);
  if (!st.primed) { st.primed = true; advance(st, PRIME_US); }
  advance(st, cl(Math.round(dt * 1e6), 0, 200000));
}

// ---- drawing ----
const FB = new Uint8Array(W * H * 3), WS = new Int32Array(N), GLW = new Int32Array(N);
let LX = 0, LY = 0;
const LZ = 200;

function put(o, r, g, b, cov) {
  FB[o] += ((r - FB[o]) * cov) >> 8; FB[o + 1] += ((g - FB[o + 1]) * cov) >> 8; FB[o + 2] += ((b - FB[o + 2]) * cov) >> 8;
}
function rodPix(o, ti, lp, ph, sstr, gl, cov) {
  const lam = cl((((ti - 128) << 1) * lp + SQ[ti] * LZ) >> 8, 0, 256);
  let r = RR[lam], g = RG[lam], b = RB[lam];
  const sw = sstr ? (STR[(ph >> 8) & 255] * sstr) >> 8 : 0;
  if (sw) {
    const k = 120 + ((lam * 136) >> 8);
    r += ((((252 * k) >> 8) - r) * sw) >> 8; g += ((((238 * k) >> 8) - g) * sw) >> 8; b += ((((204 * k) >> 8) - b) * sw) >> 8;
  }
  if (gl) { r += ((255 - r) * gl) >> 8; g += ((246 - g) * gl) >> 8; b += ((222 - b) * gl) >> 8; }
  put(o, r, g, b, cov);
}

function drawClamp(st, j, y8, alpha) {
  const half = st.rad + cl((st.sw / 5) | 0, 0, 512), yc = y8 >> 8;
  const xa = cl((st.rx[j] - half) >> 8, 0, W - 1), xb = cl((st.rx[j] + half) >> 8, 0, W - 1);
  for (let y = yc - 1; y <= yc + 1; y++) {
    if (y < 0 || y >= H) continue;
    const top = y === yc - 1;
    for (let x = xa; x <= xb; x++) put((y * W + x) * 3, top ? 120 : 72, top ? 132 : 82, top ? 148 : 96, alpha);
  }
}

// the press of three-point bending
function drawPress(st, j, xm, ym, alpha) {
  const rad = st.rad, nr = ((rad * 3) >> 2) + 256, cx = xm - st.rsg[j] * (rad + nr), e = nr + 256;
  const xa = cl((cx - e) >> 8, 0, W - 1), xb = cl((cx + e) >> 8, 0, W - 1), ya = cl((ym - e) >> 8, 0, H - 1), yb = cl((ym + e) >> 8, 0, H - 1);
  for (let y = ya; y <= yb; y++) {
    const dy = (y << 8) + 128 - ym;
    for (let x = xa; x <= xb; x++) {
      const dx = (x << 8) + 128 - cx, cov = nr + 128 - isqrt(dx * dx + dy * dy);
      if (cov <= 0) continue;
      const lit = cl(190 - ((((dx + dy) * 70) / nr) | 0), 90, 300);
      put((y * W + x) * 3, (112 * lit) >> 8, (126 * lit) >> 8, (146 * lit) >> 8, (cl(cov, 0, 256) * alpha) >> 8);
    }
  }
}

function drawRod(st, j) {
  const s = st.rs[j], x0 = st.rx[j], rad = st.rad;
  let yT, yB = st.ry[j] + st.rl[j], a = M, b = 0, cut = false, dens = st.tw << 5, sp = (j * 9000) & 65535;
  GLW.fill(0);
  if (s === SLIDE) {
    const e1 = 256 - cl((((st.rt[j] >> 4) * 256) / (SLIDE_US >> 4)) | 0, 0, 256), off = ((yB + 1024) * ((e1 * e1) >> 8)) >> 8;
    yT = st.ry[j] - off; yB -= off; WS.fill(0);
  } else if (s === LOAD) {
    const A = loadAmp(st, j);
    shapeInto(st, j, A, WS, 0);
    yT = st.ry[j] + shorten(A, st.rl[j]);
    const f = loadF(st, j) >> 4, p2 = (f * f) >> 8, p4 = (p2 * p2) >> 8;
    let mx = 1;
    for (let i = 1; i < M; i++) if ((GLW[i] = ab(WS[i - 1] - 2 * WS[i] + WS[i + 1])) > mx) mx = GLW[i];
    for (let i = 1; i < M; i++) GLW[i] = ((((((GLW[i] * 256) / mx) | 0) * p4) >> 8) * 110) >> 8;
  } else {
    const o = j * N;
    yT = st.rys[j];
    for (let i = 0; i < N; i++) WS[i] = st.w[o + i];
    a = st.ra[j]; b = st.rb[j]; cut = true; dens = st.rtw[j]; sp = st.rsp[j];
    for (let i = 1; i < M; i++) {
      if (i >= a && i <= b) continue;
      const r = (((ab(WS[i - 1] - 2 * WS[i] + WS[i + 1]) * 256) / (st.thr[o + i] | 1)) | 0) - 170;
      GLW[i] = r < 0 ? 0 : cl(r * 3, 0, 220);
    }
    for (let i = 1, prev = 0, c; i < M; i++, prev = c) GLW[i] = (prev + 2 * (c = GLW[i]) + GLW[i + 1]) >> 2;
  }
  const len = yB - yT;
  if (len <= 0) return;
  if (s === LOAD && st.e < 0) drawPress(st, j, x0 + ((WS[15] + WS[16]) >> 5), yT + (len >> 1), cl(-st.e * 2, 0, 256));
  else if (s === CASC && st.rpa[j] && st.rt[j] < 600000) drawPress(st, j, st.rpx[j], yT + (len >> 1), ((st.rpa[j] * (600000 - st.rt[j])) / 600000) | 0);
  const inv = ((M << 24) / len) | 0, invHy = (262144 / (((len / M) | 0) | 1)) | 0, sstr = cl((dens >> 5) * 3, 0, 256);
  const y0 = cl((yT + 127) >> 8, 0, H - 1), y1 = cl((yB - 128) >> 8, 0, H - 1);
  for (let y = y0; y <= y1; y++) {
    const p = (y << 8) + 128 - yT;
    if (p < 0 || p > len) continue;
    const u = (p * inv) >> 16;
    let i = u >> 8, f = u & 255, wa, wb, ni;
    if (i >= M) { i = M - 1; f = 256; }
    if (cut && u > (a << 8) + 128 && u < (b << 8) - 128) continue;
    if (cut && u <= (a << 8) + 128) {
      if (i >= a) { wa = WS[a]; wb = 2 * WS[a] - WS[a - 1]; f = u - (a << 8); i = a; }
      else { wa = WS[i]; wb = WS[i + 1]; }
      ni = cl(i + (f >> 7), 0, a);
    } else if (cut) {
      if (i < b) { wa = 2 * WS[b] - WS[b + 1]; wb = WS[b]; }
      else { wa = WS[i]; wb = WS[i + 1]; }
      ni = cl(i + (f >> 7), b, M);
    } else {
      wa = WS[i]; wb = WS[i + 1]; ni = i + (f >> 7);
    }
    const dw = wb - wa, xc = x0 + ((wa + ((dw * f) >> 8)) >> 4);
    const hw = (rad * SECT[cl((ab(dw) * invHy) >> 16, 0, 255)]) >> 8, invHw = ((128 << 16) / hw) | 0;
    const xa = cl((xc - hw) >> 8, 0, W - 1), xb = cl((xc + hw) >> 8, 0, W - 1), gl = GLW[ni], pd = ((p * dens) >> 8) + sp;
    for (let x = xa; x <= xb; x++) {
      const dx = (x << 8) + 128 - xc, cov = hw + 128 - ab(dx);
      if (cov <= 0) continue;
      const ti = cl(128 + ((dx * invHw) >> 16), 0, 256);
      rodPix((y * W + x) * 3, ti, LX, pd + PHI[ti], sstr, gl, cl(cov, 0, 256));
    }
  }
}

function drawFrag(st, f) {
  const cx = st.fx[f] >> 4, cy = st.fy[f] >> 4, hl = st.fhl[f], rad = st.rad, ai = (st.fth[f] >> 6) & 1023;
  const dx = SIN[ai], dy = SIN[(ai + 256) & 1023];
  const ex = ((hl * ab(dx)) >> 14) + rad + 256, ey = ((hl * ab(dy)) >> 14) + rad + 256;
  if (cx + ex < 0 || cx - ex >= W * 256 || cy + ey < 0 || cy - ey >= H * 256) return;
  const xa = cl((cx - ex) >> 8, 0, W - 1), xb = cl((cx + ex) >> 8, 0, W - 1), ya = cl((cy - ey) >> 8, 0, H - 1), yb = cl((cy + ey) >> 8, 0, H - 1);
  const lp = (LX * dy - LY * dx) >> 14, invR = ((128 << 16) / rad) | 0, dens = st.fdn[f], sp = st.fsp[f], sstr = cl((dens >> 5) * 3, 0, 256);
  for (let y = ya; y <= yb; y++) {
    const ry = (y << 8) + 128 - cy;
    for (let x = xa; x <= xb; x++) {
      const rx = (x << 8) + 128 - cx, al = (rx * dx + ry * dy) >> 14, pe = (rx * dy - ry * dx) >> 14;
      const ca = hl + 128 - ab(al), cp = rad + 128 - ab(pe);
      if (ca <= 0 || cp <= 0) continue;
      const ti = cl(128 + ((pe * invR) >> 16), 0, 256);
      rodPix((y * W + x) * 3, ti, lp, ((al * dens) >> 8) + PHI[ti] + sp, sstr, 0, cl(ca < cp ? ca : cp, 0, 256));
    }
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.n) update(0, null, params);
  const st = params.st, c = st.c;
  const ai = (864 + ((100 * SIN[c[2] >>> 22]) >> 14) + ((40 * SIN[c[3] >>> 22]) >> 14)) & 1023;
  LX = (SIN[ai] * 158) >> 14;
  LY = -((SIN[(ai + 256) & 1023] * 158) >> 14);
  // slate ground and a drifting warm band
  const yc = 16384 + ((14336 * SIN[c[4] >>> 22]) >> 14), bi = 180 + ((76 * SIN[c[5] >>> 22]) >> 14);
  for (let y = 0; y < H; y++) {
    const dy = ((y << 8) + 128 - yc) >> 8, bw = 1600 - dy * dy, k = bw < 0 ? 0 : ((((bw * 256) / 1600) | 0) * bi) >> 8;
    const r = 38 - ((y * 13) >> 7) + ((26 * k) >> 8), g = 44 - ((y * 15) >> 7) + ((20 * k) >> 8), b = 54 - ((y * 18) >> 7) + ((10 * k) >> 8);
    for (let x = 0, o = y * W * 3; x < W; x++, o += 3) { FB[o] = r; FB[o + 1] = g; FB[o + 2] = b; }
  }
  for (let j = 0; j < st.n; j++) if (st.rs[j] !== EMPTY) drawRod(st, j);
  for (let j = 0; j < st.n; j++) {
    const s = st.rs[j];
    if (s === EMPTY) continue;
    const al = s === SLIDE ? cl((((st.rt[j] >> 4) * 256) / (SLIDE_US >> 4)) | 0, 0, 256) : 256;
    drawClamp(st, j, s === SLIDE ? st.ry[j] : s === LOAD ? st.ry[j] + shorten(loadAmp(st, j), st.rl[j]) : st.rys[j], al);
    drawClamp(st, j, st.ry[j] + st.rl[j], al);
  }
  for (let f = 0; f < MAXF; f++) if (st.fa[f]) drawFrag(st, f);
  for (let k = 0; k < MAXC; k++) {
    if (!st.ca[k]) continue;
    const px = st.cx[k] >> 12, py = st.cy[k] >> 12, q = st.csh[k] * 3;
    for (let yy = 0; yy < 2; yy++)
      for (let xx = 0; xx < 2; xx++) {
        const x = px + xx, y = py + yy, lift = xx + yy === 0 ? 18 : 0;
        if (x < 0 || x >= W || y < 0 || y >= H) continue;
        const o = (y * W + x) * 3;
        FB[o] = cl(CRUMB[q] + lift, 0, 255); FB[o + 1] = CRUMB[q + 1] + lift; FB[o + 2] = CRUMB[q + 2] + lift;
      }
  }
  for (let l = 0; l < MAXL; l++) {
    if (!st.la[l]) continue;
    const I = 256 - (((st.lage[l] * 256) / FLASH_US) | 0), I2 = (I * I) >> 8, fx = st.lx[l], fy = st.ly[l];
    const xa = cl((fx >> 8) - 7, 0, W - 1), xb = cl((fx >> 8) + 7, 0, W - 1), ya = cl((fy >> 8) - 7, 0, H - 1), yb = cl((fy >> 8) + 7, 0, H - 1);
    for (let y = ya; y <= yb; y++) {
      const dy = (y << 8) + 128 - fy;
      for (let x = xa; x <= xb; x++) {
        const dx = (x << 8) + 128 - fx, add = (FL[cl((dx * dx + dy * dy) >> 12, 0, 799)] * I2) >> 8;
        if (!add) continue;
        const o = (y * W + x) * 3;
        FB[o] = cl(FB[o] + ((255 * add) >> 8), 0, 255); FB[o + 1] = cl(FB[o + 1] + ((238 * add) >> 8), 0, 255); FB[o + 2] = cl(FB[o + 2] + ((204 * add) >> 8), 0, 255);
      }
    }
  }
  for (let y = 0, o = 0; y < H; y++) for (let x = 0; x < W; x++, o += 3) display.setPixel(x, y, FB[o], FB[o + 1], FB[o + 2]);
}
