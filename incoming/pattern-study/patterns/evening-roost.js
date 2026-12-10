// ===== Patternflow pattern =====
// Title:   Evening Roost
// Family:  starlings
// Idea:    Seven hundred starlings fold and swirl over a dark reedbed against a sunset as one body that twists like a ribbon, thickens and thins along its length, and when a falcon cuts through, the dodge runs bird to bird as a dark wave that bends the flock away and opens it like a lung before it closes again.
// Author:  patternflow-lab
// Date:    2026-12-10
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: starling murmurations (the evening displays over reedbeds; the agitation waves measured in Rome roosts by Attanasi et al., 2014, from memory); here every bird rides a travelling wave on a ribbon with its own time lag, so the whole flock is a pure function of the clock
// Round:   388
// ===============================
// @matrix 64x128
// @knobs Flock=-1..1, Falcon=0..4, Fold=-1..1, Dusk=0..1
//
// Knob 1: Flock. How many birds. At -1 a hundred and fifty make a thin loose ribbon; at 0 about four hundred and fifty; at 1 seven hundred and twenty make a thick dark body.
// Knob 2: Falcon. How often a falcon hunts them. At 0 none comes and the flock only folds; at 2 one strikes about every twelve seconds; at 4 one comes every five.
// Knob 3: Fold. How much the body folds on itself. At -1 it hangs nearly straight and slow; at 0 it swings in long S bends; at 1 it coils into deep loops and a tight dark knot.
// Knob 4: Dusk. How late it is. At 0 the sun has just set and the horizon is gold; at 0.5 the sky is rose and violet; at 1 it is blue hour with stars.

const W = 64;
const H = 128;
const NPX = W * H;
const NB = 1400; // the most birds
const HZ = 104; // the horizon: the reedbed starts on this row

// sine in Q14, 1024 steps a turn, from Bhaskara's rational approximation in integers
const SIN = new Int32Array(1024);
for (let i = 0; i < 512; i++) {
  const v = i * (512 - i);
  const q = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = q;
  SIN[i + 512] = -q;
}

let rs = 1;
const rnd = () => {
  rs = (rs ^ (rs << 13)) >>> 0;
  rs = (rs ^ (rs >>> 17)) >>> 0;
  rs = (rs ^ (rs << 5)) >>> 0;
  return rs;
};
const rnd32 = () => Math.floor(Math.random() * 4294967296);

function hash(x, y, s) {
  let h = Math.imul(x, 0x27d4eb2d) ^ Math.imul(y, 0x165667b1) ^ Math.imul(s, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

function isqrt(v) {
  let r = 0;
  let b = 1 << 30;
  while (b > v) b >>= 2;
  while (b !== 0) {
    if (v >= r + b) {
      v -= r + b;
      r = (r >> 1) + b;
    } else r >>= 1;
    b >>= 2;
  }
  return r;
}

// the colour of the sky at six heights, at sunset and at blue hour, and the sun's glow
const SK0 = [18, 12, 52, 58, 22, 92, 150, 40, 100, 232, 76, 56, 255, 140, 50, 255, 200, 90];
const SK1 = [6, 8, 30, 14, 18, 60, 40, 40, 110, 90, 60, 130, 150, 90, 120, 190, 120, 110];
const STOPY = [0, 26, 52, 75, 92, 104];
const SKR = new Int32Array(H);
const SKG = new Int32Array(H);
const SKB = new Int32Array(H);
const GLX = new Int32Array(W); // the glow's width across, Q8
const GLY = new Int32Array(H); // and its height by row, Q8
const SUNX = 17;
for (let x = 0; x < W; x++) {
  const d = Math.abs(x - SUNX);
  GLX[x] = (46080 / (180 + d * d)) | 0;
}
const RIDGE = new Int32Array(W); // how high the reeds and trees stand over the horizon
for (let x = 0; x < W; x++) {
  const a = hash(x >> 2, 3, 11) & 7;
  const b = hash((x + 2) >> 2, 3, 11) & 7;
  const f = (x & 3) * 2 + 1;
  const base = ((a * (8 - f) + b * f) >> 3) >> 1;
  RIDGE[x] = 1 + base + (hash(x, 5, 3) & 1);
}
// the moon: a soft disc 20 LEDs across, 0..255, put on the sky at MX, MY when it is late
const MX = 38;
const MY = 12;
const MOON = new Int32Array(400);
for (let y = 0; y < 20; y++)
  for (let x = 0; x < 20; x++) {
    const dx = 2 * x - 19, dy = 2 * y - 19; // twice the distance from the middle, in LEDs
    const d2 = dx * dx + dy * dy; // the disc is 8 LEDs in radius, its edge 1 LED wide
    MOON[y * 20 + x] = d2 <= 196 ? 255 : d2 >= 324 ? 0 : (((324 - d2) * 255) / 128) | 0;
  }
const HALO = new Int32Array(1600); // and a glow round it, 40 LEDs across, from MX - 10, MY - 10
for (let y = 0; y < 40; y++)
  for (let x = 0; x < 40; x++) {
    const dx = 2 * x - 39, dy = 2 * y - 39;
    const hv = ((56000 / (280 + dx * dx + dy * dy)) | 0) - 31; // none at the edge of the box
    HALO[y * 40 + x] = hv > 0 ? hv : 0;
  }
const STX = new Int32Array(24); // stars for blue hour
const STY = new Int32Array(24);
for (let i = 0; i < 24; i++) {
  STX[i] = hash(i, 1, 17) & 63;
  STY[i] = 2 + (hash(i, 2, 17) % 60);
}

// six bands of cloud lit from below, each drifting and swelling on its own slow clock
const CLY = [16, 30, 44, 58, 72, 86];
const CLK = [11, 17, 13, 23, 9, 19]; // wave number across, in 1024ths of a turn per LED
const CLK2 = [29, 7, 31, 19, 37, 13]; // a second, finer wave that breaks each band into wisps
const CLM2 = [1907, 1307, 2411, 1583, 2203, 1747]; // its clocks
const CLM = [1117, 1789, 913, 2243, 1493, 1033]; // drift clocks
const CLN = [1451, 997, 1801, 1259, 2003, 1637]; // swell clocks
const RB = new Int32Array(H); // the band a row belongs to
const RWT = new Int32Array(H); // and how much of it is on that row, 0..256
const CLH = [1361, 2129, 1051, 1693, 1259, 2339]; // the bands rise and sink a little, on clocks of their own
const COFF = new Int32Array(6);
for (let y = 0; y < H; y++) {
  let b = ((y - 16 + 7) / 14) | 0;
  b = b < 0 ? 0 : b > 5 ? 5 : b;
  RB[y] = b;
}
const CPH = new Int32Array(6);
const CPH2 = new Int32Array(6);
const CAM = new Int32Array(6);
const CV = new Int32Array(6 * W); // each band's light across the panel, 0..255, once a frame

function buildSky(dq) {
  // dq 0..256
  for (let y = 0; y < H; y++) {
    let s = 0;
    while (s < 4 && y >= STOPY[s + 1]) s++;
    const y0 = STOPY[s], y1 = STOPY[s + 1];
    const f = y >= y1 ? 256 : y <= y0 ? 0 : (((y - y0) * 256) / (y1 - y0)) | 0;
    const c = [0, 0, 0];
    for (let k = 0; k < 3; k++) {
      const a0 = SK0[s * 3 + k], b0 = SK0[(s + 1) * 3 + k];
      const a1 = SK1[s * 3 + k], b1 = SK1[(s + 1) * 3 + k];
      const v0 = (a0 * (256 - f) + b0 * f) >> 8;
      const v1 = (a1 * (256 - f) + b1 * f) >> 8;
      c[k] = (v0 * (256 - dq) + v1 * dq) >> 8;
    }
    SKR[y] = c[0];
    SKG[y] = c[1];
    SKB[y] = c[2];
    const dh = HZ - y;
    GLY[y] = dh < 0 ? 0 : (76800 / (300 + dh * dh)) | 0;
  }
}

const ALP = new Int32Array(64); // how much of the light one bird takes out, by depth
for (let z = 0; z < 64; z++) ALP[z] = 230 - ((z * 80) >> 6);
// a bird's footprint: four taps a side that always sum to 256, for 16 positions between two LEDs
const WBK = new Int32Array(64);
for (let k = 0; k < 16; k++) {
  const u = 2 * k + 1; // the position in 32nds of an LED
  WBK[k * 4] = ((31 - 2 * k) * (31 - 2 * k) * (31 - 2 * k) + 384) / 768 | 0;
  WBK[k * 4 + 1] = (3 * u * u * u - 192 * u * u + 131072 + 384) / 768 | 0;
  WBK[k * 4 + 2] = (-3 * u * u * u + 96 * u * u + 3072 * u + 32768 + 384) / 768 | 0;
  WBK[k * 4 + 3] = 256 - WBK[k * 4] - WBK[k * 4 + 1] - WBK[k * 4 + 2];
}
// the body is thickest in the middle and tapers to both ends: 0..255 along 1024 steps
const ENV = new Int32Array(1024);
for (let s = 0; s < 1024; s++) ENV[s] = isqrt(4 * s * (1023 - s)) >> 2;
// the fright's shape in time: a quick rise and a slow fall, 320 steps of 10 ms
const PUL = new Int32Array(320);
for (let i = 0; i < 320; i++) {
  const p = i < 20 ? ((i * 255) / 20) | 0 : (((319 - i) * 255) / 299) | 0;
  const q = (p * (512 - p)) >> 8;
  PUL[i] = q > 255 ? 255 : q;
}

// every bird: where along the body it flies, how far from the middle of it, which way round, its wing beat
const BS = new Int32Array(NB);
const BR = new Int32Array(NB);
const BT = new Int32Array(NB);
const BF = new Int32Array(NB);
const BZ = new Int32Array(NB);

function newState() {
  return {
    built: false,
    first: true,
    tr: 0, tms: 0,
    dq: -1,
    n: 730, ntar: 730,
    ivl: 12000,
    len: 48, rk: 1000, wamp: 256, wk: 256, nv: 128, ef: 200,
    // falcon events: two at most may be alive together
    evT: [-99999, -99999], evS: [0, 0], evNX: [0, 0], evNY: [0, 0],
    fx: [0, 0], fy: [0, 0], fvx: [0, 0], fvy: [0, 0],
    nextEv: 6000, evK: 0,
    cov: new Int32Array(NPX),
  };
}

export function setup(params) {
  const st = newState();
  params.st = st;
  rs = (rnd32() | 1) >>> 0;
  for (let i = 0; i < 8; i++) rnd();
  const seed = rnd() & 0xffff;
  for (let i = 0; i < NB; i++) {
    // birds are spread along the body in a shuffled order, so that any number of them covers it evenly
    BS[i] = hash(i, 1, seed) % 1024;
    const r0 = hash(i, 2, seed) & 255;
    BR[i] = isqrt(r0 << 8); // 0..255, thicker towards the rim
    BT[i] = hash(i, 3, seed) & 1023;
    BF[i] = hash(i, 4, seed) & 255;
    BZ[i] = hash(i, 5, seed) & 255;
  }
  st.tms = 20000 + (rnd() & 8191);
  st.nextEv = st.tms;
  st.dq = -1;
  st.built = true;
}

// the long clocks that carry the whole body, as phase in 1024ths of a turn from the time in ms
function phase(t, m) {
  return (Math.imul(t, m) >>> 16) & 1023;
}

const CEN = new Int32Array(16);
// where the middle of the body is, and which way it lies, at time t: Q8 x, y, z, the direction,
// and how long and how deep in its folds the body is just now (Q8 factors)
function centre(t) {
  CEN[0] = (32 << 8) + ((SIN[phase(t, 808)] * 5) >> 5) + ((SIN[phase(t, 1428)] * 3) >> 5) + ((SIN[phase(t, 2650)] * 2) >> 5);
  CEN[1] = (64 << 8) + ((SIN[phase(t, 1100)] * 13) >> 5) + ((SIN[phase(t, 2314)] * 5) >> 5) + ((SIN[phase(t, 3400)] * 3) >> 5);
  CEN[2] = (32 << 8) + ((SIN[phase(t, 1814)] * 9) >> 5);
  CEN[3] = (700 + ((SIN[phase(t, 950)] * 420) >> 14)) & 1023;
  CEN[4] = 256 + ((SIN[phase(t, 1237)] * 64) >> 14);
  CEN[5] = 256 + ((SIN[phase(t, 1583)] * 70) >> 14);
  // each wave of the ribbon swells and fades on a clock of its own, and the folds drift tighter and looser
  CEN[6] = 256 + ((SIN[phase(t, 1693)] * 90) >> 14);
  CEN[7] = 256 + ((SIN[phase(t, 2087)] * 90) >> 14);
  CEN[8] = 256 + ((SIN[phase(t, 1291)] * 90) >> 14);
  CEN[9] = 256 + ((SIN[phase(t, 2503)] * 90) >> 14);
  CEN[10] = 256 + ((SIN[phase(t, 1877)] * 90) >> 14);
  CEN[11] = 256 + ((SIN[phase(t, 1011)] * 50) >> 14);
  // the whole body bows like a bow, and in an S, by turns, and is thicker or thinner as a whole
  CEN[12] = SIN[phase(t, 1531)];
  CEN[13] = SIN[phase(t, 1979)];
  CEN[14] = 256 + ((SIN[phase(t, 2111)] * 90) >> 14);
}

const SPN = new Int32Array(3);
// a point on the body at s (0..1023) at time t, Q8 x, y, z, with no bunching and no thickness
function spine(s, t, ln, wamp0, wk0) {
  centre(t);
  const along = ((s - 512) * ((ln * CEN[4]) >> 8)) >> 2;
  const wamp = (wamp0 * CEN[5]) >> 8;
  const wk = (wk0 * CEN[11]) >> 8;
  const ddx = SIN[(CEN[3] + 256) & 1023], ddy = SIN[CEN[3] & 1023];
  let x = CEN[0] + ((along * ddx) >> 14);
  let y = CEN[1] + ((along * ddy) >> 14);
  const dd = s - 512;
  const bow = (((((dd * dd) >> 6) * CEN[12]) >> 14) * 5) >> 3;
  const sb3 = (((((dd * ((dd * dd) >> 9)) >> 7) * CEN[13]) >> 14) * 3) >> 2;
  const bend = ((bow + sb3) * wamp) >> 8;
  x += (bend * -ddy) >> 14;
  y += (bend * ddx) >> 14;
  x += (SIN[(phase(t, 6101) + ((s * wk * 18) >> 8)) & 1023] * (((12 * wamp >> 1) * CEN[6]) >> 8)) >> 14;
  x += (SIN[(phase(t, 9193) - ((s * wk * 38) >> 8)) & 1023] * (((4 * wamp >> 1) * CEN[7]) >> 8)) >> 14;
  y += (SIN[(phase(t, 3948) + ((s * wk * 13) >> 8)) & 1023] * (((20 * wamp >> 1) * CEN[8]) >> 8)) >> 14;
  y += (SIN[(phase(t, 7400) - ((s * wk * 30) >> 8)) & 1023] * (((6 * wamp >> 1) * CEN[9]) >> 8)) >> 14;
  SPN[0] = x;
  SPN[1] = y;
  SPN[2] = CEN[2] + ((SIN[(phase(t, 6100) + ((s * wk * 24) >> 8)) & 1023] * (((12 * wamp >> 1) * CEN[10]) >> 8)) >> 14);
}

export function update(dt, input, params) {
  if (!params.st || !params.st.built) setup(params);
  const st = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const k1 = kv[0] < -1 ? -1 : kv[0] > 1 ? 1 : kv[0];
  const k2 = kv[1] < 0 ? 0 : kv[1] > 4 ? 4 : kv[1];
  const k3 = kv[2] < -1 ? -1 : kv[2] > 1 ? 1 : kv[2];
  const k4 = kv[3] < 0 ? 0 : kv[3] > 1 ? 1 : kv[3];
  const flq = Math.floor((k1 + 1) * 128);
  const fq = Math.floor(k2 * 64);
  const gq = Math.floor((k3 + 1) * 128);
  const dq = Math.floor(k4 * 256);
  st.ntar = 30 + ((flq * 1370) >> 8);
  st.len = ((40 + ((flq * 24) >> 8)) * (300 - ((gq * 120) >> 8))) >> 8;
  st.nv = fq > 256 ? 256 : fq;
  st.ef = 150 + ((st.nv * 106) >> 8); // and the harder each one strikes
  st.rk = 600 + ((flq * 900) >> 8);
  st.ivl = fq === 0 ? 0 : 5000 + (((256 - fq) * (256 - fq) * 25000) >> 16);
  st.wamp = 12 + ((gq * 500) >> 8);
  st.wk = 130 + ((gq * 200) >> 8);
  if (dq !== st.dq) {
    st.dq = dq;
    buildSky(dq);
  }
  st.tr += Math.round(dt * 1e6);
  let ms = Math.floor(st.tr / 1000);
  if (ms > 250) ms = 250;
  st.tr -= Math.floor(st.tr / 1000) * 1000;
  st.tms = (st.tms + ms) >>> 0;
  const t = st.tms;
  // the flock fills in and thins out a few birds a frame
  if (st.first) {
    st.first = false;
    st.n = st.ntar;
  } else if (st.n < st.ntar) st.n = st.n + 16 > st.ntar ? st.ntar : st.n + 16;
  else if (st.n > st.ntar) st.n = st.n - 16 < st.ntar ? st.ntar : st.n - 16;

  // a falcon is sent after a bird at a point along the body, at a time that is its own
  if (st.ivl > 0 && ((t - st.nextEv) | 0) >= 0) {
    const slot = ((t - st.evT[0]) | 0) > ((t - st.evT[1]) | 0) ? 0 : 1;
    st.evK++;
    const h = hash(st.evK, 7, 5);
    const sHit = 150 + (h % 724);
    spine(sHit, (t + 1100) >>> 0, st.len, st.wamp, st.wk);
    // it comes from the left or the right at a slant and is through the body 1.1 s from now
    const side = (h >>> 12) & 1;
    const slant = ((h >>> 14) & 63) - 32; // LED per second, up or down
    const vx = side ? -55 : 55;
    st.evT[slot] = t;
    st.evS[slot] = sHit;
    st.fvx[slot] = vx << 8;
    st.fvy[slot] = slant << 8;
    st.fx[slot] = SPN[0] - (((vx * 1100) << 8) / 1000 | 0);
    st.fy[slot] = SPN[1] - (((slant * 1100) << 8) / 1000 | 0);
    st.evNX[slot] = side ? -1 : 1;
    st.evNY[slot] = slant > 0 ? 1 : -1;
    st.nextEv = (t + (((st.ivl * (60 + (hash(st.evK, 9, 5) % 80))) / 100) | 0)) >>> 0;
  }
  if (st.ivl === 0) st.nextEv = (t + 3000) >>> 0;
}

export function draw(display, params) {
  if (!params.st || !params.st.built) update(0, null, params);
  const st = params.st;
  const cov = st.cov;
  cov.fill(0);
  const n = st.n;
  const t = st.tms;
  const tk = t >> 5;

  centre(t);
  const wamp = (st.wamp * CEN[5]) >> 8;
  const wk = (st.wk * CEN[11]) >> 8;
  const lenq = (st.len * CEN[4]) >> 8;
  const rk = (((st.rk * CEN[14]) >> 8) * (320 - ((st.nv * 64) >> 8))) >> 8; // a flock that is hunted draws in
  const dens = 10 + ((st.nv * 360) >> 8); // how hard the density waves bunch the birds: the more the falcons, the more on edge
  const ef = st.ef;
  const breath = 30 + ((st.nv * 200) >> 8);
  const cx = CEN[0], cy = CEN[1], cz = CEN[2];
  const ddx = SIN[(CEN[3] + 256) & 1023], ddy = SIN[CEN[3] & 1023];
  const ph1 = phase(t, 6101), ph2 = phase(t, 9193), ph3 = phase(t, 3948), ph4 = phase(t, 7400), ph5 = phase(t, 6100);
  const phr = phase(t, 4400), pht = phase(t, 2900), phd = phase(t, 5300);
  const A1 = ((12 * wamp >> 1) * CEN[6]) >> 8, A2 = ((4 * wamp >> 1) * CEN[7]) >> 8, A3 = ((20 * wamp >> 1) * CEN[8]) >> 8;
  const A4 = ((6 * wamp >> 1) * CEN[9]) >> 8, A5 = ((12 * wamp >> 1) * CEN[10]) >> 8;
  // which falcon events are alive
  const e0 = (t - st.evT[0]) | 0, e1 = (t - st.evT[1]) | 0;
  for (let i = 0; i < n; i++) {
    const s = BS[i];
    const along = ((s - 512) * lenq) >> 2;
    // density waves: the birds bunch and spread as a wave runs down the body
    const sb = s + ((SIN[(phd + s * 3) & 1023] * dens) >> 14);
    let x = cx + ((along * ddx) >> 14);
    let y = cy + ((along * ddy) >> 14);
    let z = cz;
    const dd = s - 512;
    const bow = (((((dd * dd) >> 6) * CEN[12]) >> 14) * 5) >> 3;
    const sb3 = (((((dd * ((dd * dd) >> 9)) >> 7) * CEN[13]) >> 14) * 3) >> 2;
    const bend = ((bow + sb3) * wamp) >> 8;
    x += (bend * -ddy) >> 14;
    y += (bend * ddx) >> 14;
    x += (SIN[(ph1 + ((sb * wk * 18) >> 8)) & 1023] * A1) >> 14;
    x += (SIN[(ph2 - ((sb * wk * 38) >> 8)) & 1023] * A2) >> 14;
    y += (SIN[(ph3 + ((sb * wk * 13) >> 8)) & 1023] * A3) >> 14;
    y += (SIN[(ph4 - ((sb * wk * 30) >> 8)) & 1023] * A4) >> 14;
    z += (SIN[(ph5 + ((sb * wk * 24) >> 8)) & 1023] * A5) >> 14;
    // how thick the body is here: tapering to the ends, breathing along its length
    let rad = (((ENV[s] * (200 + ((SIN[(phr + ((s * 5) >> 1)) & 1023] * breath) >> 14))) >> 8) * rk) >> 8; // Q8 LEDs
    // the fright: a bird is reached a while after the one the falcon was after
    let alarm = 0, push = 0, pushy = 0;
    for (let e = 0; e < 2; e++) {
      const u = (e === 0 ? e0 : e1) - 1100 - ((Math.abs(s - st.evS[e]) * 3) >> 1);
      if (u >= 0 && u < 3200) {
        const a = (PUL[(u / 10) | 0] * ef) >> 8;
        if (a > alarm) alarm = a;
        push += a * st.evNX[e];
        pushy += a * st.evNY[e];
      }
    }
    rad = (rad * (256 + alarm * 4)) >> 8;
    const rf = BR[i];
    const th = (BT[i] + pht + s * 2) & 1023;
    const ox = (((rf * rad) >> 8) * SIN[th]) >> 14;
    const oy = (((rf * rad) >> 8) * SIN[(th + 256) & 1023]) >> 14;
    x += ox + push * 22;
    y += ((oy * 3) >> 2) + pushy * 8;
    z += ox;
    let zq = z >> 8;
    zq = zq < 0 ? 0 : zq > 63 ? 63 : zq;

    const ix = x >> 8, iy = y >> 8;
    if (ix < 1 || ix > W - 3 || iy < 1 || iy > H - 3) continue; // out of the picture
    const kx = ((x & 255) >> 4) << 2, ky = ((y & 255) >> 4) << 2;
    // wings: each bird's dark flickers on its own beat
    const ph = (BF[i] + tk * 5) & 15;
    const flap = 12 + (ph < 8 ? ph : 15 - ph);
    let a = (ALP[zq] * flap) >> 4;
    if (alarm > 0) a = (a * (256 + (alarm >> 1))) >> 8;
    for (let j = 0; j < 4; j++) {
      const ay = (a * WBK[ky + j]) >> 8;
      const o = (iy + j - 1) * W + ix - 1;
      cov[o] += (ay * WBK[kx]) >> 8;
      cov[o + 1] += (ay * WBK[kx + 1]) >> 8;
      cov[o + 2] += (ay * WBK[kx + 2]) >> 8;
      cov[o + 3] += (ay * WBK[kx + 3]) >> 8;
    }
  }
  // the falcons
  for (let e = 0; e < 2; e++) {
    const u = e === 0 ? e0 : e1;
    if (u >= 0 && u < 2600) {
      const fx = (st.fx[e] + (((st.fvx[e] * u) / 1000) | 0)) >> 8;
      const fy = (st.fy[e] + (((st.fvy[e] * u) / 1000) | 0)) >> 8;
      // a dark dart with a long tapering tail: three LEDs across at the head, two behind
      for (let q = 0; q < 12; q++) {
        const sz = q < 3 ? 3 : 2;
        const qx = fx - ((st.fvx[e] * q) >> 14) - (sz - 2), qy = fy - ((st.fvy[e] * q) >> 14) - (sz - 2);
        for (let dy = 0; dy < sz; dy++)
          for (let dx = 0; dx < sz; dx++) {
            const X = qx + dx, Y = qy + dy;
            if (X >= 0 && X < W && Y >= 0 && Y < HZ) cov[Y * W + X] += 255 - q * 14;
          }
      }
    }
  }
  const dq = st.dq < 0 ? 0 : st.dq;
  const clw = 256 - ((dq * 230) >> 8);
  for (let b = 0; b < 6; b++) {
    CPH[b] = phase(t, CLM[b]);
    CPH2[b] = phase(t, CLM2[b]);
    COFF[b] = CLY[b] + ((SIN[phase(t, CLH[b])] * 5) >> 14);
    CAM[b] = (SIN[phase(t, CLN[b])] + 16384) >> 7;
  }
  for (let y = 0; y < H; y++) {
    const d = Math.abs(y - COFF[RB[y]]);
    RWT[y] = d >= 8 ? 0 : 256 - d * 32;
  }
  for (let b = 0; b < 6; b++)
    for (let x = 0; x < W; x++) {
      const w1 = (((SIN[(CPH[b] + x * CLK[b]) & 1023] + 16384) >> 7) * CAM[b]) >> 8;
      const w2 = (SIN[(CPH2[b] - x * CLK2[b]) & 1023] + 16384) >> 7;
      const v = (w1 * (128 + (w2 >> 1))) >> 7;
      CV[b * W + x] = v > 255 ? 255 : v;
    }
  const gcol = 256 - ((dq * 200) >> 8);
  const starA = dq > 128 ? (dq - 128) * 2 : 0;
  for (let y = 0; y < H; y++) {
    const r0 = SKR[y], g0 = SKG[y], b0 = SKB[y];
    const gy = GLY[y];
    const cb = RB[y], cw = RWT[y];
    for (let x = 0; x < W; x++) {
      let r, g, b;
      if (y >= HZ - RIDGE[x]) {
        r = r0 >> 5;
        g = g0 >> 5;
        b = b0 >> 4;
      } else {
        const gl = (((GLX[x] * gy) >> 8) * gcol) >> 8;
        r = r0 + ((gl * 90) >> 8);
        g = g0 + ((gl * 70) >> 8);
        b = b0 + ((gl * 20) >> 8);
        if (cw > 0) {
          const c = (((CV[cb * W + x] * cw) >> 8) * clw) >> 8;
          r += (c * 150) >> 8;
          g += (c * 70) >> 8;
          b += (c * 60) >> 8;
        }
        if (starA > 0 && x >= MX - 10 && y >= MY - 10 && y < MY + 30) {
          const hm = (HALO[(y - MY + 10) * 40 + x - MX + 10] * starA) >> 8;
          r += ((120 - r) * hm) >> 9;
          g += ((130 - g) * hm) >> 9;
          b += ((190 - b) * hm) >> 9;
        }
        if (starA > 0 && x >= MX && x < MX + 20 && y >= MY && y < MY + 20) {
          const m = (MOON[(y - MY) * 20 + x - MX] * starA) >> 8;
          r += ((236 - r) * m) >> 8;
          g += ((230 - g) * m) >> 8;
          b += ((200 - b) * m) >> 8;
        }
        const cv = cov[y * W + x];
        const k = cv > 255 ? 255 : cv;
        r = (r * (256 - k)) >> 8;
        g = (g * (256 - k)) >> 8;
        b = (b * (256 - k)) >> 8;
      }
      r = r > 255 ? 255 : r;
      g = g > 255 ? 255 : g;
      b = b > 255 ? 255 : b;
      display.setPixel(x, y, r, g, b);
    }
  }
  if (starA > 0) {
    for (let i = 0; i < 24; i++) {
      const onMoon = STX[i] >= MX && STX[i] < MX + 20 && STY[i] >= MY && STY[i] < MY + 20;
      if (!onMoon && cov[STY[i] * W + STX[i]] === 0) {
        const tw = 160 + ((hash(i, tk >> 3, 9) & 3) << 5);
        const v = (starA * tw) >> 9;
        display.setPixel(STX[i], STY[i], (200 * v) >> 8, (210 * v) >> 8, (255 * v) >> 8);
      }
    }
  }
}
