// ===== Patternflow pattern =====
// Title:   Lucky Frame
// Family:  seeing
// Idea:    A close double star, a gold giant and its blue companion, seen through a large telescope by a fast camera, where the turbulent air breaks each star into a boiling cloud of rainbow speckles, every speckle of one star standing again beside the other at the pair's separation, and now and then the air goes still for a second or two and both snap into small Airy discs with a rainbow ring and spider spikes before the boiling comes back.
// Author:  patternflow-lab
// Date:    2026-12-11
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: stellar speckle interferometry (Antoine Labeyrie, 1970) and the chance of a lucky short exposure (David L. Fried, 1978); the image as the squared Fourier transform of the pupil under a frozen-flow Kolmogorov phase screen (A. N. Kolmogorov, 1941; the Fried parameter r0, D. L. Fried, 1966); all from memory, not checked; original, pattern round 409
// Round:   409
// ===============================
// @matrix 64x128
// @knobs Seeing=-1..1, Pair=0..2.5, Aperture=-1..1, Zenith=0..1
//
// Knob 1: Seeing. How rough the air is, as the Fried length r0 in pupil samples: 16 at -1, 5 at the opening 0 and 2 at 1. At -1 each star is a dancing Airy disc with its first ring broken now and then; at 0 a bright core in a ring of a dozen speckles; at 1 a boiling cloud with no core at all.
// Knob 2: Pair. How far apart the two stars stand: together at 0, 22 LEDs at 1, where every speckle of the gold star has a blue twin inside the same cloud, 44 at the opening 2, where the two clouds touch, and 55 at 2.5, two separate clouds that still keep their cores on the panel when the turning field lays the pair flat.
// Knob 3: Aperture. The telescope's diameter in pupil samples at a fixed air: 12 at -1, 21 at the opening 0 and 30 at 1. A small mirror sees a few large speckles that move as one blob; a large one sees the same cloud cut into many small grains, each about 85/D LEDs wide. The light grows with the mirror's area, 1.8 stops darker at -1 and 1 stop brighter at 1.
// Knob 4: Zenith. How far down the sky the pair is, from overhead at 0 to 80 degrees at 1. Lower down the air draws each speckle out into a short vertical spectrum, blue up and red down, the seeing coarsens as the air gets thicker, and the blue end dims first: at 1 the gold star is a dim red boil and the blue one has nearly gone.
//
// The picture. A pair of stars on a black sky, the line between them turning once in 358 s. The camera sits on an alt-azimuth telescope with no derotator, so the sky turns in the frame while the spider's spikes, which belong to the telescope, stay on the diagonals and the spectra stay upright. The real turn is this fast only for a star passing close to the zenith. Each star is the same image, the squared Fourier transform of the pupil field, placed at the star, a pixel of it 4/3 LED in green and scaled by wavelength (red 1.05, blue 0.955 times the green), and weighted by the star's colour, so every speckle has a red outside and a blue inside.
//
// The air. Two layers of one Kolmogorov phase screen, 128 by 128 samples and periodic, made once from random Fourier coefficients: a slow ground layer at 1.8 samples a second and a fast jet layer at 7.5, each blowing a way of its own that turns slowly (100 and 187 s). The roughness breathes on two clocks (53 and 139 s). A lucky spell comes every 12 to 38 s: the air goes still over 0.6 s, holds for 1.2 to 2.6 s and roughens again over 0.9 s. A gust comes every 50 to 110 s and roughens the jet layer for 5 to 9 s.
//
// The device twin, lucky-frame.h, draws the same frames. Every table is built from integers (the sine and 2^x by Taylor series in Q24, log2 by search in the 2^x table), the frame's FFT is fixed point, radix 4, dividing by 4 at every stage, the clocks are 32-bit and wrap, and every random number is one 32-bit draw, so the two sides agree LED for LED.

const W = 64;
const H = 128;
const N = 64; // the FFT, and the image of one star, N by N
const M = 128; // the phase screen, periodic
const MM = M * M;
const Q24 = 16777216;

// sin of j/1024 turn for j in 0..256, Q14, by its Taylor series in Q24 integers
function sinQuarter(j) {
  const x = j * 102944; // j pi/512 in Q24
  const x2 = Math.floor((x * x) / Q24);
  let term = x, sum = x;
  for (let n = 1; n <= 6; n++) {
    term = Math.floor(Math.floor((term * x2) / Q24) / (2 * n * (2 * n + 1)));
    sum += n & 1 ? -term : term;
  }
  return Math.floor((sum + 512) / 1024);
}
// sine in Q14, 1024 steps a turn
const SIN = new Int32Array(1024);
for (let i = 0; i < 1024; i++) {
  const j = i & 255, q = i >> 8;
  const v = q & 1 ? sinQuarter(256 - j) : sinQuarter(j);
  SIN[i] = q & 2 ? -v : v;
}
// 2^(i/256) in Q14 for i in 0..256, e^(i ln2/256) by its Taylor series in Q24
const EXP2 = new Int32Array(257);
for (let i = 0; i <= 256; i++) {
  const y = i * 45426; // i ln2/256 in Q24
  let term = Q24, sum = Q24;
  for (let n = 1; n <= 12; n++) {
    term = Math.floor(Math.floor((term * y) / Q24) / n);
    sum += term;
  }
  EXP2[i] = Math.floor((sum + 512) / 1024);
}
// 2^(e/256) in Q12 for a signed exponent e
function pow2q12(e) {
  const k = e >> 8;
  const v = EXP2[e & 255];
  return k >= 2 ? v << (k - 2) : v >> (2 - k);
}
// 2^(-e/256) in Q14 for e >= 0
function pow2neg(e) {
  const k = e >> 8, f = e & 255;
  const v = f ? EXP2[256 - f] >> 1 : 16384;
  return k > 14 ? 0 : v >> k;
}
// 256 log2 v for v >= 1, the fraction found in the 2^x table
function log2q8(v) {
  const lg = 31 - Math.clz32(v);
  const m = lg >= 14 ? v >>> (lg - 14) : v << (14 - lg); // 16384..32767
  let lo = 0, hi = 255;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (EXP2[mid] <= m) lo = mid;
    else hi = mid - 1;
  }
  return (lg << 8) + lo;
}
// 32 log2 v for v >= 1, five bits of mantissa
function log32(v) {
  const lg = 31 - Math.clz32(v);
  const mant = lg >= 5 ? (v >>> (lg - 5)) & 31 : (v << (5 - lg)) & 31;
  return (lg << 5) + mant;
}
// integer square root of a non-negative int below 2^31
function isqrt(v) {
  let r = 0, bit = 1 << 30;
  while (bit > v) bit >>= 2;
  while (bit) {
    if (v >= r + bit) {
      v -= r + bit;
      r = (r >> 1) + bit;
    } else r >>= 1;
    bit >>= 2;
  }
  return r;
}
// floor(a / b) for b > 0
const divFloor = (a, b) => Math.floor(a / b);

function bitrev(n, logn) {
  const r = new Int32Array(n);
  for (let i = 0; i < n; i++) {
    let v = 0;
    for (let b = 0; b < logn; b++) v |= ((i >> b) & 1) << (logn - 1 - b);
    r[i] = v;
  }
  return r;
}
const REV128 = bitrev(128, 7);
// base-4 digit reversal of 0..63, the order fft64 reads
const DREV = new Int32Array(64);
for (let i = 0; i < 64; i++) DREV[i] = ((i & 3) << 4) | (i & 12) | (i >> 4);

// The screen's transform, run once: an unscaled in-place radix-2 FFT on 128
// values at off, off+step, ...
function fft128(re, im, off, step) {
  for (let i = 0; i < 128; i++) {
    const j = REV128[i];
    if (j > i) {
      const a = off + i * step, b = off + j * step;
      let t = re[a];
      re[a] = re[b];
      re[b] = t;
      t = im[a];
      im[a] = im[b];
      im[b] = t;
    }
  }
  const end = off + 128 * step;
  for (let h = 1, sh = 9; h < 128; h <<= 1, sh--) {
    const span = h * step, jump = span << 1;
    for (let k = 0; k < h; k++) {
      const ti = k << sh;
      const wr = SIN[(ti + 256) & 1023], wi = -SIN[ti];
      for (let a = off + k * step; a < end; a += jump) {
        const b = a + span;
        const br = re[b], bi = im[b];
        const tr = (Math.imul(br, wr) - Math.imul(bi, wi)) >> 14;
        const tq = (Math.imul(br, wi) + Math.imul(bi, wr)) >> 14;
        const ar = re[a], ai = im[a];
        re[a] = ar + tr;
        im[a] = ai + tq;
        re[b] = ar - tr;
        im[b] = ai - tq;
      }
    }
  }
}

// The frame's transform: a radix-4 FFT on 64 values at off, off+step, ...,
// which stand in base-4 digit-reversed order. Each stage divides by 4, so the
// result is the DFT over 64. The first stage turns by 1, -i, -1 and i only.
function fft64(re, im, off, step) {
  const end = off + 64 * step, s4 = step << 2;
  for (let a = off; a < end; a += s4) {
    const b = a + step, c = b + step, d = c + step;
    const sr = re[a] + re[c], si = im[a] + im[c], dr = re[a] - re[c], di = im[a] - im[c];
    const tr = re[b] + re[d], ti = im[b] + im[d], ur = re[b] - re[d], ui = im[b] - im[d];
    re[a] = (sr + tr) >> 2;
    im[a] = (si + ti) >> 2;
    re[b] = (dr + ui) >> 2;
    im[b] = (di - ur) >> 2;
    re[c] = (sr - tr) >> 2;
    im[c] = (si - ti) >> 2;
    re[d] = (dr - ui) >> 2;
    im[d] = (di + ur) >> 2;
  }
  for (let L = 4, sh = 6; L < 64; L <<= 2, sh -= 2) {
    const s1 = L * step, blk = s1 << 2;
    for (let k = 0; k < L; k++) {
      const t1 = k << sh, t2 = t1 << 1, t3 = t1 + t2;
      const w1r = SIN[(t1 + 256) & 1023], w1i = -SIN[t1];
      const w2r = SIN[(t2 + 256) & 1023], w2i = -SIN[t2];
      const w3r = SIN[(t3 + 256) & 1023], w3i = -SIN[t3];
      for (let a = off + k * step; a < end; a += blk) {
        const b = a + s1, c = b + s1, d = c + s1;
        const r1 = (Math.imul(re[b], w1r) - Math.imul(im[b], w1i)) >> 14, i1 = (Math.imul(re[b], w1i) + Math.imul(im[b], w1r)) >> 14;
        const r2 = (Math.imul(re[c], w2r) - Math.imul(im[c], w2i)) >> 14, i2 = (Math.imul(re[c], w2i) + Math.imul(im[c], w2r)) >> 14;
        const r3 = (Math.imul(re[d], w3r) - Math.imul(im[d], w3i)) >> 14, i3 = (Math.imul(re[d], w3i) + Math.imul(im[d], w3r)) >> 14;
        const sr = re[a] + r2, si = im[a] + i2, dr = re[a] - r2, di = im[a] - i2;
        const tr = r1 + r3, ti = i1 + i3, ur = r1 - r3, ui = i1 - i3;
        re[a] = (sr + tr) >> 2;
        im[a] = (si + ti) >> 2;
        re[b] = (dr + ui) >> 2;
        im[b] = (di - ur) >> 2;
        re[c] = (sr - tr) >> 2;
        im[c] = (si - ti) >> 2;
        re[d] = (dr - ui) >> 2;
        im[d] = (di + ur) >> 2;
      }
    }
  }
}

// one 32-bit random draw; the twin's esp_random()
const rnd32 = () => Math.floor(Math.random() * 4294967296);
// a random whole number of milliseconds below span, as microseconds
const randMs = (span) => Math.floor((rnd32() * span) / 4294967296) * 1000;

// The phase screen: random Fourier coefficients with amplitude
// (k^2 + 1)^(-11/12), the Kolmogorov spectrum rolled off at the screen's own
// size, through an unscaled 128-point FFT both ways. The real part is the
// ground layer and the imaginary part the jet layer, two screens that do not
// know each other. A step of one sample differs by about 720 units.
function makeScreen(SA, SB) {
  let s = rnd32() | 1;
  const next = () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return s >>> 0;
  };
  const gauss = () => {
    const v = next();
    return (v & 255) + ((v >>> 8) & 255) + ((v >>> 16) & 255) + (v >>> 24) - 510;
  };
  for (let ky = 0; ky < M; ky++) {
    const fy = ky < 64 ? ky : ky - M;
    for (let kx = 0; kx < M; kx++) {
      const fx = kx < 64 ? kx : kx - M;
      const k2 = fx * fx + fy * fy;
      const a = k2 ? (2600 * pow2neg(Math.floor((log2q8(k2 + 1) * 11) / 12)) + 8192) >> 14 : 0;
      const gr = gauss(), gi = gauss();
      SA[ky * M + kx] = (gr * a) >> 7;
      SB[ky * M + kx] = (gi * a) >> 7;
    }
  }
  for (let r = 0; r < M; r++) fft128(SA, SB, r * M, 1);
  for (let c = 0; c < M; c++) fft128(SA, SB, c, M);
}

// the tone: 32 log2 of a pixel's brightest channel to its LED level, a
// t^1.5 ramp over nine stops; and 2^24 / (256 + j) rounded up, for the
// share of it the other channels keep
const TONE = new Uint8Array(1024);
const RCP = new Int32Array(256);
{
  const LO = 424, HI = 712;
  for (let q = 0; q < 1024; q++) {
    let t = Math.floor(((q - LO) * 4096) / (HI - LO));
    t = t < 0 ? 0 : t > 4096 ? 4096 : t;
    const t15 = (t * isqrt(t << 12)) >> 12;
    TONE[q] = (236 * t15 + 2048) >> 12;
  }
  for (let j = 0; j < 256; j++) RCP[j] = Math.floor((16777216 + 255 + j) / (256 + j));
}
// the least channel sum the tone lights: below it log32 lands where TONE is 0
let MZ = 0;
{
  let q = 0;
  while (!TONE[q]) q++;
  MZ = (32 + (q & 31)) << ((q >> 5) - 5);
}

// the soft circle a star's image is cut to: whole inside 17 pixels, gone at
// 24; and the span of each row that is inside it
const WIN = new Int32Array(N * N);
const WLO = new Int32Array(N).fill(N), WHI = new Int32Array(N).fill(-1);
for (let y = 0; y < N; y++)
  for (let x = 0; x < N; x++) {
    const r = isqrt(((x - 32) * (x - 32) + (y - 32) * (y - 32)) << 16);
    let t = divFloor((r - 4352) * 256, 1792);
    t = t < 0 ? 0 : t > 256 ? 256 : t;
    const w = 256 - ((t * t * (768 - 2 * t)) >> 16);
    WIN[y * N + x] = w;
    if (w) {
      if (x < WLO[y]) WLO[y] = x;
      if (x > WHI[y]) WHI[y] = x;
    }
  }
// and the columns it spans
let WU0 = N, WU1 = -1;
for (let y = 0; y < N; y++) {
  if (WHI[y] >= 0 && WLO[y] < WU0) WU0 = WLO[y];
  if (WHI[y] > WU1) WU1 = WHI[y];
}

// star colours for red, green and blue: the gold giant and its blue companion
const GOLD = [255, 214, 120];
const BLUE = [92, 150, 255];
// a pixel of a star's image is 4/3 LED in green; the wavelengths' sizes as
// 192 over the scale (red 1.05, green 1, blue 0.955): image pixels a LED, Q8
const INV = [183, 192, 201];

function newState() {
  return {
    SA: new Int32Array(MM), SB: new Int32Array(MM),
    re: new Int32Array(N * N), im: new Int32Array(N * N), img: new Int32Array(N * N),
    AM: new Int32Array(N * N), rowLo: 0, rowHi: -1, kn: 0, apq: -1,
    acc: new Int32Array(W * 3), rb: new Int32Array(6 * N), flux: new Int32Array(6), lo: new Int32Array(N), hi: new Int32Array(N),
    // knobs, quantised to 1/4096
    k1: 0, k2: 8192, k3: 0, k4: 246,
    // 32-bit clocks
    cS1: 0x2b3c4d5e, cS2: 0x71a2b3c4, cR: 0x0e400000, cA: 0x13579bdf, cB: 0x2468ace0,
    // wind positions, 2^32 a screen
    ax: 0, ay: 0x40000000, bx: 0x9e3779b9, by: 0x7f4a7c15,
    // lucky spell: 0 waiting, 1 calming, 2 still, 3 roughening
    lk: 0, lkT: 6000000,
    gu: 0, guT: 40000000, guLen: 0,
    made: false,
  };
}

// The pupil: an anti-aliased annulus of diameter dq (Q8 samples) with a 0.33
// central obstruction and four spider vanes on the diagonals, Q8 amplitude.
function makePupil(st, dq) {
  const R = dq >> 1, Ri = (R * 85) >> 8, vw = (dq * 20) >> 8;
  let lo = N, hi = -1;
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const u = x - 32, v = y - 32;
      const r = isqrt((u * u + v * v) << 16); // Q8
      let a = R - r + 128;
      a = a < 0 ? 0 : a > 256 ? 256 : a;
      let b = r - Ri + 128;
      b = b < 0 ? 0 : b > 256 ? 256 : b;
      a = (a * b) >> 8;
      // Q8 distance to each diagonal, 181/256 for 1/sqrt 2
      let c1 = Math.abs(u - v) * 181 - (vw >> 1) + 128;
      c1 = c1 < 0 ? 0 : c1 > 256 ? 256 : c1;
      let c2 = Math.abs(u + v) * 181 - (vw >> 1) + 128;
      c2 = c2 < 0 ? 0 : c2 > 256 ? 256 : c2;
      a = (((a * c1) >> 8) * c2) >> 8;
      st.AM[y * N + x] = a;
      if (a) {
        if (y < lo) lo = y;
        if (y > hi) hi = y;
      }
    }
  st.rowLo = lo;
  st.rowHi = hi;
  // one scale at every aperture, so the frame's light grows with the area the
  // pupil lets in: a third of the opening's at 12 samples, twice it at 30
  st.kn = 5009;
}

const clampq = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

export function setup(params) {
  params.st = newState();
}

function ensure(params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  if (!st.made) {
    makeScreen(st.SA, st.SB);
    st.made = true;
  }
  return st;
}

// a gust's strength, 0..256, eased in and out over its first and last second
function gustQ8(st) {
  if (!st.gu) return 0;
  let e = Math.min(st.guT, st.guLen - st.guT);
  e = e > 1000000 ? 256 : Math.floor((e * 256) / 1000000);
  return (e * e * (768 - 2 * e)) >> 16;
}

// the lucky spell's stillness, 0..256
function luckQ8(st) {
  let e;
  if (st.lk === 0) return 0;
  if (st.lk === 2) return 256;
  if (st.lk === 1) e = 256 - Math.floor((st.lkT * 256) / 600000);
  else e = Math.floor((st.lkT * 256) / 900000);
  e = e < 0 ? 0 : e > 256 ? 256 : e;
  return (e * e * (768 - 2 * e)) >> 16;
}

export function update(dt, input, params) {
  const st = ensure(params);
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  st.k1 = clampq(Math.floor(kv[0] * 4096 + 0.5), -4096, 4096);
  st.k2 = clampq(Math.floor(kv[1] * 4096 + 0.5), 0, 10240);
  st.k3 = clampq(Math.floor(kv[2] * 4096 + 0.5), -4096, 4096);
  st.k4 = clampq(Math.floor(kv[3] * 4096 + 0.5), 0, 4096);
  // aperture: 12 to 30 samples, 21 at the opening, Q8
  const dq = 21 * 256 + ((st.k3 * 9) >> 4);
  if (dq !== st.apq) {
    st.apq = dq;
    makePupil(st, dq);
  }

  let us = Math.round(dt * 1e6);
  us = us < 0 ? 0 : us > 200000 ? 200000 : us;
  st.cS1 = (st.cS1 + Math.imul(us, 81)) >>> 0;
  st.cS2 = (st.cS2 + Math.imul(us, 31)) >>> 0;
  st.cR = (st.cR + Math.imul(us, 12)) >>> 0;
  st.cA = (st.cA + Math.imul(us, 43)) >>> 0;
  st.cB = (st.cB + Math.imul(us, 23)) >>> 0;

  // lucky spells
  st.lkT -= us;
  if (st.lkT <= 0) {
    if (st.lk === 0) {
      st.lk = 1;
      st.lkT = 600000;
    } else if (st.lk === 1) {
      st.lk = 2;
      st.lkT = 1200000 + randMs(1400);
    } else if (st.lk === 2) {
      st.lk = 3;
      st.lkT = 900000;
    } else {
      st.lk = 0;
      st.lkT = 12000000 + randMs(26000);
    }
  }
  // gusts on the jet layer
  st.guT -= us;
  if (st.guT <= 0) {
    if (st.gu === 0) {
      st.gu = 1;
      st.guLen = 5000000 + randMs(4000);
      st.guT = st.guLen;
    } else {
      st.gu = 0;
      st.guT = 50000000 + randMs(60000);
    }
  }
  const gust = gustQ8(st);

  // wind: the ground layer 1.8 samples a second, the jet 7.5 (more in a gust),
  // each blowing a way that turns on its own clock; 2^32 is one screen
  const thA = (160 + ((90 * SIN[st.cA >>> 22]) >> 14)) & 1023;
  const thB = st.cB >>> 22;
  const vA = 60, vB = (252 * (256 + (gust >> 1))) >> 8;
  st.ax = (st.ax + Math.imul(us, (vA * SIN[(thA + 256) & 1023]) >> 14)) >>> 0;
  st.ay = (st.ay + Math.imul(us, (vA * SIN[thA]) >> 14)) >>> 0;
  st.bx = (st.bx + Math.imul(us, (vB * SIN[(thB + 256) & 1023]) >> 14)) >>> 0;
  st.by = (st.by + Math.imul(us, (vB * SIN[thB]) >> 14)) >>> 0;
}

// a screen value at a Q8 point, bilinear, the screen wrapping at 128
function sample(S, xq, yq) {
  const x0 = (xq >> 8) & 127, y0 = (yq >> 8) & 127, fx = xq & 255, fy = yq & 255;
  const x1 = (x0 + 1) & 127, y1 = (y0 + 1) & 127;
  const top = (S[y0 * M + x0] * (256 - fx) + S[y0 * M + x1] * fx) >> 8;
  const bot = (S[y1 * M + x0] * (256 - fx) + S[y1 * M + x1] * fx) >> 8;
  return (top * (256 - fy) + bot * fy) >> 8;
}

export function draw(display, params) {
  const st = ensure(params);
  if (st.apq < 0) update(0, null, params);
  const SA = st.SA, SB = st.SB, re = st.re, im = st.im, img = st.img, AM = st.AM;

  // the phase gain: r0 from the Seeing knob, coarser toward the horizon,
  // breathing on two clocks, still in a lucky spell; as 256 log2
  let e = st.k1 < 0 ? (st.k1 * 359) >> 12 : (st.k1 * 282) >> 12;
  const z = (st.k4 * 228) >> 12; // zenith angle, 1/1024 turn: 80 degrees at 1
  const cz = SIN[(z + 256) & 1023];
  const sec = divFloor(4194304, cz); // sec z in Q8
  e += (log2q8(sec) - 2048) >> 1; // r0 ~ cos z^(3/5), the gain ~ sec z^(1/2)
  e += (40 * SIN[st.cS1 >>> 22]) >> 14;
  e += (28 * SIN[st.cS2 >>> 22]) >> 14;
  e -= (luckQ8(st) * 660) >> 8;
  // r0 = 5 samples is a phase step of 0.69 radians, 112 in 1/1024 turn, so
  // 0.155 in Q12 for a screen that steps about 720 units: 2^(-687/256)
  const g = pow2q12(e - 687);
  const gust = gustQ8(st);
  const gA = (g * 181) >> 8;
  const gB = (g * (181 + ((gust * 120) >> 8))) >> 8;

  // where the stars stand: the pair's midpoint at the middle of the panel, the
  // line between them turning once in 358 s with the field
  const sep = (st.k2 * 22) >> 4; // Q8 LEDs
  const pa = st.cR >>> 22;
  const dx = (sep * SIN[pa]) >> 15, dy = (sep * SIN[(pa + 256) & 1023]) >> 15;
  const sx0 = 32 * 256 - dx, sx1 = 32 * 256 + dx, sy0 = 64 * 256 - dy, sy1 = 64 * 256 + dy;
  // the image columns some LED of the panel samples, for either star in any
  // channel; the rest of the image is not made
  let ul = 63, ur = 0;
  for (let k = 0; k < 6; k++) {
    const inv = INV[k % 3], u0 = ((-(k >= 3 ? sx1 : sx0) * inv) >> 8) + (32 << 8);
    const ua = u0 >> 8, ub = ((u0 + 63 * inv) >> 8) + 1;
    if (ua < ul) ul = ua;
    if (ub > ur) ur = ub;
  }
  ul = ul < WU0 ? WU0 : ul;
  ur = ur > WU1 ? WU1 : ur;

  // the pupil field, each sample put where the FFT's digit reversal would put it
  re.fill(0);
  im.fill(0);
  const axq = st.ax >>> 17, ayq = st.ay >>> 17, bxq = st.bx >>> 17, byq = st.by >>> 17; // Q8 samples
  for (let y = st.rowLo; y <= st.rowHi; y++) {
    const row = DREV[y] * N;
    for (let x = 0; x < N; x++) {
      const a = AM[y * N + x];
      if (!a) continue;
      const sa = sample(SA, (x << 8) + axq, (y << 8) + ayq);
      const sb = sample(SB, (x << 8) + bxq, (y << 8) + byq);
      const ph = ((Math.imul(sa, gA) >> 12) + (Math.imul(sb, gB) >> 12)) & 1023;
      re[row + DREV[x]] = (a * SIN[(ph + 256) & 1023]) >> 8;
      im[row + DREV[x]] = (a * SIN[ph]) >> 8;
    }
  }
  for (let y = st.rowLo; y <= st.rowHi; y++) fft64(re, im, DREV[y] * N, 1);
  for (let u = ul; u <= ur; u++) fft64(re, im, (u + 32) & 63, N);
  // the image of one star, centred, cut to its circle; below 16 it could
  // not light a LED even with all six samples on it, so it is cut, and each
  // row keeps the span that is lit
  const lo = st.lo, hi = st.hi, kn = st.kn;
  lo.fill(N);
  hi.fill(-1);
  img.fill(0);
  for (let v = 0; v < N; v++) {
    const yr = ((v + 32) & 63) * N;
    const ua = WLO[v] > ul ? WLO[v] : ul, ub = WHI[v] < ur ? WHI[v] : ur;
    for (let u = ua; u <= ub; u++) {
      const p = yr + ((u + 32) & 63);
      const r = re[p], i = im[p];
      const pw = ((r * r + i * i) >> 4) * kn; // under 2^31: a still 30-sample pupil peaks near |F| = 2000, 1.25e9 here
      const q = (v << 6) + u;
      let val = ((pw >> 12) * WIN[q]) >> 8;
      if (val < 16) val = 0;
      else {
        if (u < lo[v]) lo[v] = u;
        if (u > hi[v]) hi[v] = u;
      }
      img[q] = val;
    }
  }

  // dispersion toward the zenith (up), Q8 LEDs, by tan z: red down, blue up
  const tz = divFloor(SIN[z] * 256, cz);
  const dR = (tz * 150) >> 8, dB = -((tz * 180) >> 8);
  // the blue end dims first toward the horizon, by sec z - 1
  const s1 = sec - 256;
  const flux = st.flux;
  for (let c = 0; c < 3; c++) {
    let ext = 256 - ((s1 * (c === 0 ? 23 : c === 1 ? 38 : 62)) >> 8);
    ext = ext < 40 ? 40 : ext;
    const spread = INV[c] * INV[c];
    // a channel's image grows with the wavelength and its light spreads with it
    flux[c] = divFloor(((GOLD[c] * ext) >> 8) * spread, 36864);
    flux[3 + c] = (divFloor(((BLUE[c] * ext) >> 8) * spread, 36864) * 150) >> 8;
  }

  const acc = st.acc, rb = st.rb;
  for (let y = 0; y < H; y++) {
    let xl = W, xh = -1; // the LEDs of this row any image reaches
    for (let k = 0; k < 6; k++) {
      const s = k >= 3 ? 1 : 0, c = k - 3 * s, inv = INV[c];
      const vq = ((((y << 8) - (s ? sy1 : sy0) - (c === 0 ? dR : c === 2 ? dB : 0)) * inv) >> 8) + (32 << 8);
      if (vq < 0 || vq >= 63 << 8) continue;
      const v0 = vq >> 8, fy = vq & 255, o = k * N, r0 = v0 * N, r1 = r0 + N;
      // the lit span of the two image rows, and a dark column either side
      let ua = lo[v0] < lo[v0 + 1] ? lo[v0] : lo[v0 + 1];
      let ub = hi[v0] > hi[v0 + 1] ? hi[v0] : hi[v0 + 1];
      if (ub < 0) continue;
      ua = ua > 0 ? ua - 1 : 0;
      ub = ub < 63 ? ub + 1 : 63;
      const u0 = ((-(s ? sx1 : sx0) * inv) >> 8) + (32 << 8);
      // the LEDs whose sample lands inside that span, and what of the span they read
      let xa = -divFloor(u0 - (ua << 8), inv), xb = divFloor((ub << 8) - 1 - u0, inv);
      xa = xa < 0 ? 0 : xa;
      xb = xb > W - 1 ? W - 1 : xb;
      if (xa > xb) continue;
      if (xa < xl) xl = xa;
      if (xb > xh) xh = xb;
      const ra = (u0 + xa * inv) >> 8, rz = ((u0 + xb * inv) >> 8) + 1;
      for (let u = ra; u <= rz; u++) rb[o + u] = ((img[r0 + u] << 8) + (img[r1 + u] - img[r0 + u]) * fy) >> 8;
      const f = flux[k];
      for (let x = xa; x <= xb; x++) {
        const uq = u0 + x * inv;
        const ui = o + (uq >> 8), fx = uq & 255;
        acc[c * W + x] += (((rb[ui] << 8) + (rb[ui + 1] - rb[ui]) * fx) >> 8) * f;
      }
    }
    for (let x = 0; x < xl; x++) display.setPixel(x, y, 0, 0, 0);
    for (let x = xh + 1; x < W; x++) display.setPixel(x, y, 0, 0, 0);
    for (let x = xl; x <= xh; x++) {
      const r = acc[x], gg = acc[W + x], b = acc[2 * W + x];
      const m = r > gg ? (r > b ? r : b) : gg > b ? gg : b;
      if (m < MZ) {
        display.setPixel(x, y, 0, 0, 0);
        continue;
      }
      const t = TONE[log32(m)];
      // the brightest channel takes the tone, the others their share of it,
      // c / m in Q8 from the top nine bits of each
      const sh = 23 - Math.clz32(m), rc = RCP[(m >>> sh) - 256];
      display.setPixel(x, y, (t * (((r >>> sh) * rc) >> 16)) >> 8, (t * (((gg >>> sh) * rc) >> 16)) >> 8, (t * (((b >>> sh) * rc) >> 16)) >> 8);
    }
    if (xh >= 0) {
      acc.fill(0, xl, xh + 1);
      acc.fill(0, W + xl, W + xh + 1);
      acc.fill(0, 2 * W + xl, 2 * W + xh + 1);
    }
  }
}
