// ===== Patternflow pattern =====
// Title:   Barb Split
// Family:  feather
// Idea:    One vane of a peacock feather seen large, its barbs running down and out from a bending shaft with an eye in the middle, where the gusts that bend it tear the hooks between neighbouring barbs from the top down so the vane opens into dark Vs whose barbs flash another colour as they tilt, and the hooks catch again from the bottom up like a zipper once the wind drops.
// Author:  patternflow-lab
// Date:    2026-12-04
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 345; the barbs, barbules and their hooks as the feather literature draws them, and structural colour that changes with the angle, from memory
// Round:   345
// ===============================
// @matrix 64x128
// @knobs Gust=1..4, Hooks=0..4, Eyes=1..3, Curl=-1..1
//
// Knob 1: Gust. How hard the wind blows, from 1 where it opens to 4: the calm between gusts is the same at every setting, but a gust comes about every 17 s and the hardest of them bows the shaft 9.7 LED at the bottom edge and tears 17 of the 68 barbs at 1, against 13.2 LED and 24 barbs at 4.
// Knob 2: Hooks. How well a torn hook catches again and how much it takes to tear one: at 0 a barb needs 5.3 s to close and 30 of the 68 stay open, at 2 where it opens it takes 0.5 s and the vane is whole except in a gust (17 open at the most), at 4 a quarter of a second and no more than 6 open.
// Knob 3: Eyes. How many eyes the vane wears, 1 where it opens to 3: one eye is 40 by 52 LED and three are 28 by 34 each, and a turn to the next whole number slides the eyes into place over 0.8 s.
// Knob 4: Curl. The bend of the shaft and the pitch of the barbs, -1 to 1 with 0.06 where it opens: at -1 the barbs lie 18 degrees below horizontal and the middle of the shaft bulges 20 LED to the left of its ends, at 0 they lie at 32 degrees, at 1 they hang 43 degrees down and it bulges 20 LED to the right.

const W = 64;
const H = 128;
const N = 34; // barbs a side
const TICK_US = 31250; // 32 ticks a second
const PRE_TICKS = 100;
const PRE_CHUNK = 50;
const XR_PAD = 48;
const PADR = 6; // spare rows above and below the frame, so a line near the edge needs no bounds test
const FB0 = PADR * W * 3;
const XR_N = H + 2 * XR_PAD;
const KMAX = 36;
const Y0OFF = -640; // first barb leaves the shaft 40 LED above the panel (Q4)
const PITCH = 80; // 5 LED (Q4)
const STAG = 40;

const isqrt = (n) => {
  let v = n, r = 0, b = 1 << 30;
  while (b > v) b >>= 2;
  while (b) {
    if (v >= r + b) { v -= r + b; r = (r >> 1) + b; } else r >>= 1;
    b >>= 2;
  }
  return r;
};
const clampi = (v, a, b) => (v < a ? a : v > b ? b : v);

const SIN = new Int16Array(1024);
for (let i = 0; i < 1024; i++) SIN[i] = Math.round(Math.sin((i * 2 * Math.PI) / 1024) * 16384);

// a soft-edged cross-section: full to e0 (Q4 from the centre of the line), nothing from e1
function profile(out, e0, e1) {
  for (let i = 0; i < 64; i++) {
    const v = clampi((((e1 - i) * 256) / (e1 - e0)) | 0, 0, 256);
    const s = (v * v * (768 - 2 * v)) >> 16;
    out[i] = s > 255 ? 255 : s;
  }
}
const PROFV = new Uint8Array(64), PROFE = new Uint8Array(64), PROFR = new Uint8Array(64);
profile(PROFV, 9, 29);
profile(PROFE, 16, 36);
profile(PROFR, 12, 30);
// the four rows a plain line reaches, by where its centre falls inside the row (16ths)
const PV4 = new Uint8Array(64);
for (let f = 0; f < 16; f++) {
  PV4[f * 4] = PROFV[16 + f];
  PV4[f * 4 + 1] = PROFV[f];
  PV4[f * 4 + 2] = PROFV[16 - f];
  PV4[f * 4 + 3] = PROFV[32 - f];
}

// piecewise-linear colour ramps: {position, r, g, b}
function ramp(out, stops) {
  for (let i = 0; i < 256; i++) {
    let s = 0;
    while (s < stops.length - 2 && i > stops[s + 1][0]) s++;
    const a = stops[s], b = stops[s + 1];
    const span = b[0] - a[0];
    const d = clampi(i - a[0], 0, span);
    for (let c = 0; c < 3; c++) out[i * 3 + c] = a[c + 1] + ((((b[c + 1] - a[c + 1]) * d) / span) | 0);
  }
}
// the vane's colour by the angle the barb stands at: violet, cobalt, azure, teal, green, gold, bronze
const VANE = new Uint8Array(256 * 3);
ramp(VANE, [[0, 46, 14, 100], [34, 96, 40, 205], [70, 22, 62, 225], [108, 0, 124, 214], [138, 0, 182, 176], [164, 22, 192, 98], [190, 126, 188, 44], [214, 208, 172, 56], [238, 150, 108, 52], [255, 104, 68, 40]]);
// the eye by the ring it is in, centre outward
const EYE = new Uint8Array(256 * 3);
ramp(EYE, [[0, 14, 26, 128], [48, 16, 32, 150], [62, 70, 36, 110], [74, 150, 64, 26], [96, 128, 54, 22], [110, 24, 60, 200], [130, 20, 90, 236], [146, 96, 52, 214], [160, 120, 60, 200], [172, 206, 166, 50], [196, 232, 186, 64], [210, 156, 100, 36], [255, 156, 100, 36]]);
const RHOS = new Uint8Array(512);
for (let i = 0; i < 512; i++) RHOS[i] = Math.min(255, isqrt((i * 48400) >> 8));
const UBASE = new Uint8Array(KMAX + 1);
for (let k = 0; k <= KMAX; k++) UBASE[k] = Math.min(235, k <= 22 ? 34 + k * 5 : 144 + (k - 22) * 12);
const LUMK = new Uint8Array(KMAX + 1);
for (let k = 0; k <= KMAX; k++) LUMK[k] = k >= 8 ? 255 : 150 + ((105 * k) >> 3);

const hash = (a, b) => {
  let h = Math.imul(a ^ 0x9e3779b1, 0x85ebca6b) ^ Math.imul((b + 0x7f4a7c15) | 0, 0xc2b2ae35);
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 12;
  return h >>> 0;
};

// one 32-bit random draw; the twin's esp_random()
const rnd32 = () => Math.floor(Math.random() * 4294967296);

// per-barb constants, a side after a side
const TCV = new Int16Array(2 * N), LUMJ = new Int16Array(2 * N), UJ = new Int16Array(2 * N), LENB = new Int16Array(2 * N);
for (let s = 0; s < 2; s++)
  for (let i = 0; i < N; i++) {
    const o = s * N + i, h = hash(o + 7, 11);
    const c = 6 + ((h >>> 20) % 11);
    TCV[o] = h & 1 ? c : -c;
    LUMJ[o] = 206 + ((h >>> 24) % 50);
    UJ[o] = ((h >>> 3) % 21) - 10;
    LENB[o] = 29 + ((h >>> 27) % 5) + ((SIN[(i * 53 + s * 311) & 1023] * 2) >> 14);
  }

// wind: three waves running down the vane, in barbs, and the clocks that drive everything (per microsecond)
const KA = 1386, KB = 914, KC = 588, KR1 = 704, KR2 = 443, KRP = 1867, KS1 = 248, KS2 = 380, KD1 = 116, KD2 = 81, KD3 = 60;
const S1 = 330382100, S2 = 517466000, S3 = 204522252;
const TOPW = new Int16Array(N);
for (let i = 0; i < N; i++) TOPW[i] = 333 - ((128 * i) / N | 0);

function newState() {
  return {
    ready: false, pre: 0, acc: 0,
    cA: 0x2545f491, cB: 0x4f1bbcdc, cC: 0x1b873593, cR1: 0x6a09e667, cR2: 0x3c6ef372, cRP: 0x510e527f, cS1: 0x1f83d9ab, cS2: 0x9b05688c, cD1: 0x5be0cd19, cD2: 0xcbbb9d5d, cD3: 0x629a292a,
    phase: 0, env: 0, tmr: 0, gStr: 1024, gn: 0, str: new Int16Array(2 * N).fill(256), ow: new Int16Array(2 * N).fill(160),
    hk: new Int16Array(2 * N).fill(1024), om: new Int16Array(2 * N).fill(30), wd: new Int16Array(2 * N), F: new Int16Array(2 * N),
    gs: 205, gt: 205, theta: 70, zip: 20, curl: 0, mq: 160, eyeT: 256, eyeQ: 256, bend: 0, rip: 0, G: 64,
    xr: new Int32Array(XR_N), fb: new Uint8Array(W * (H + 2 * PADR) * 3),
  };
}

function tick(st) {
  st.cA = (st.cA + Math.imul(TICK_US, KA)) >>> 0;
  st.cB = (st.cB + Math.imul(TICK_US, KB)) >>> 0;
  st.cC = (st.cC + Math.imul(TICK_US, KC)) >>> 0;
  st.cR1 = (st.cR1 + Math.imul(TICK_US, KR1)) >>> 0;
  st.cR2 = (st.cR2 + Math.imul(TICK_US, KR2)) >>> 0;
  st.cRP = (st.cRP + Math.imul(TICK_US, KRP)) >>> 0;
  st.cS1 = (st.cS1 + Math.imul(TICK_US, KS1)) >>> 0;
  st.cS2 = (st.cS2 + Math.imul(TICK_US, KS2)) >>> 0;
  st.cD1 = (st.cD1 + Math.imul(TICK_US, KD1)) >>> 0;
  st.cD2 = (st.cD2 + Math.imul(TICK_US, KD2)) >>> 0;
  st.cD3 = (st.cD3 + Math.imul(TICK_US, KD3)) >>> 0;

  // the gust: wait, rise over 1.1 s, hold 1.5 to 3 s, fall over 4.5 s
  if (st.phase === 0) {
    if (--st.tmr <= 0) {
      st.gStr = st.gn === 0 ? 1536 : 600 + (rnd32() >>> 22) % 800;
      // every gust finds a new set of weak hooks
      for (let j = 0; j < 2 * N; j++) {
        const h = hash(j + 5, st.gn + 1);
        st.str[j] = 176 + ((h >>> 8) % 160);
        st.ow[j] = 24 + ((h >>> 18) % 70);
      }
      st.gn++;
      st.phase = 1;
    }
  } else if (st.phase === 1) {
    st.env += 29;
    if (st.env >= 1024) {
      st.env = 1024;
      st.phase = 2;
      st.tmr = st.gn === 1 ? 70 : 48 + (rnd32() >>> 24) % 49;
    }
  } else if (st.phase === 2) {
    if (--st.tmr <= 0) st.phase = 3;
  } else {
    st.env -= 7;
    if (st.env <= 0) {
      st.env = 0;
      st.phase = 0;
      st.tmr = 160 + (rnd32() >>> 22) % 240;
    }
  }
  const gu = ((((st.env * st.env) >> 10) * st.gStr) >> 10);
  const G = 80 + ((gu * st.gs) >> 10);
  const GT = 80 + ((gu * st.gt) >> 10);
  st.G = G;

  // the shaft: swings on two slow clocks, a ripple runs down it
  const osc = (SIN[st.cR1 >>> 22] * 160 + SIN[st.cR2 >>> 22] * 96) >> 14;
  const raw = (osc * G * 400) >> 16;
  st.bend = (raw * 256) / (256 + Math.abs(raw)) | 0;
  st.rip = (G * 19) >> 8;

  if (st.eyeQ < st.eyeT) st.eyeQ = Math.min(st.eyeT, st.eyeQ + 10);
  else if (st.eyeQ > st.eyeT) st.eyeQ = Math.max(st.eyeT, st.eyeQ - 10);

  // wind on every barb, then the hooks
  for (let s = 0; s < 2; s++) {
    const o = s * N;
    const so = s ? 1 : 0;
    for (let i = 0; i < N; i++) {
      const a = SIN[((st.cA - Math.imul(i, S1) + so * 0x5bd1e995) >>> 22) & 1023];
      const b = SIN[((st.cB + Math.imul(i, S2) + so * 0x27d4eb2f) >>> 22) & 1023];
      const c = SIN[((st.cC - Math.imul(i, S3) + so * 0x7f4a7c15) >>> 22) & 1023];
      st.F[o + i] = (a * 120 + b * 80 + c * 56) >> 14;
    }
    for (let i = 0; i < N; i++) {
      st.wd[o + i] = clampi((st.F[o + i] * G * 41) >> 16, -56, 56);
      if (i === N - 1) continue;
      const dF = Math.abs(st.F[o + i + 1] - st.F[o + i]);
      const tg = (((dF * GT) >> 8) * TOPW[i]) >> 8;
      let th = (st.theta * st.str[o + i]) >> 8;
      const hk = st.hk;
      if (i >= 3 && hk[o + i - 3] < 400) th = (th * 190) >> 8; // the tear runs on down the vane
      if (tg > th) {
        // a new tear needs two sound hooks either side, so the vane parts into sheets of three barbs or more
        const md = 2 + (st.str[o + i] & 1);
        let free = hk[o + i] < 1024;
        if (!free) {
          free = true;
          for (let d = 1; d <= md; d++) if ((i - d >= 0 && hk[o + i - d] < 900) || (i + d < N - 1 && hk[o + i + d] < 900)) free = false;
        }
        if (free) hk[o + i] = Math.max(0, hk[o + i] - 96);
      } else if (tg * 5 < th * 3) {
        // the hooks below catch first, so the vane zips shut from the bottom up
        let below = true;
        for (let d = 1; d <= 3; d++) if (i + d < N - 1 && hk[o + i + d] < 900) below = false;
        if (below) hk[o + i] = Math.min(1024, hk[o + i] + st.zip);
      }
      st.om[o + i] += (((st.ow[o + i] * (102 + Math.min(153, tg))) >> 8) - st.om[o + i]) >> 2;
    }
  }
}

export function setup(params) {
  params.st = newState();
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  const kv = (input && input.knobValues) || [1, 2, 1, 0.06];
  const gust = clampi(Math.floor(kv[0] * 256 + 0.5), 256, 1024);
  const hooks = clampi(Math.floor(kv[1] * 256 + 0.5), 0, 1024);
  const eyes = clampi(Math.floor(kv[2] + 0.5), 1, 3);
  const curl = clampi(Math.floor(kv[3] * 256 + 0.5), -256, 256);
  st.gs = (gust * 205) >> 8;
  st.gt = 205 + ((((gust - 256) * 205) / 768) | 0);
  st.theta = 20 + ((hooks * 40) >> 8);
  st.zip = 6 + ((hooks * 30) >> 8);
  st.curl = (curl * 320) >> 8;
  st.mq = 160 + ((curl * 77) >> 8);
  st.eyeT = eyes * 256;

  if (!st.ready) {
    if (st.pre === 0) {
      st.eyeQ = st.eyeT;
      st.phase = 0;
      st.tmr = 20;
    }
    for (let n = 0; n < PRE_CHUNK && st.pre < PRE_TICKS; n++, st.pre++) tick(st);
    if (st.pre >= PRE_TICKS) st.ready = true;
    return;
  }
  const us = Math.round(dt * 1e6);
  st.acc += us;
  let steps = 0;
  while (st.acc >= TICK_US && steps < 8) {
    st.acc -= TICK_US;
    tick(st);
    steps++;
  }
  if (st.acc >= TICK_US) st.acc = 0;
}

export function draw(display, params) {
  if (!params.st) update(0, null, params);
  const st = params.st;
  if (!st.ready) return;
  const fb = st.fb, XR = st.xr;
  for (let p = FB0; p < FB0 + W * H * 3; p += 3) {
    fb[p] = 3;
    fb[p + 1] = 5;
    fb[p + 2] = 13;
  }
  // the shaft, Q4 x for each row from -48 to 175
  const clk = st.cRP >>> 22;
  const bowDrift = (SIN[st.cD2 >>> 22] * 96) >> 14;
  for (let r = 0; r < XR_N; r++) {
    const y = r - XR_PAD;
    let v = 512 + ((SIN[((y + 40) * 5) & 1023] * 40) >> 14);
    const u = y - 64;
    const bow = (u * u < 6400 ? 256 - ((u * u * 41) >> 10) : 0) - 200;
    v += ((st.curl + bowDrift) * bow) >> 8;
    const cy = y < 0 ? 0 : y > 160 ? 160 : y;
    v += (st.bend * ((cy * cy) >> 6)) >> 8;
    v += (SIN[((y * 8) - clk) & 1023] * st.rip) >> 14;
    XR[r] = v;
  }
  // the eyes
  const E = st.eyeQ;
  const rx = 320 - (((E - 256) * 96) >> 9), ry = 416 - (((E - 256) * 144) >> 9);
  const t1 = clampi(E - 256, 0, 256), t2 = clampi(E - 512, 0, 256);
  const pk = [256, (t1 * t1 * (768 - 2 * t1)) >> 16, (t2 * t2 * (768 - 2 * t2)) >> 16];
  const cyk = [E <= 512 ? 1024 - (((E - 256) * 336) >> 8) : 688 - (((E - 512) * 304) >> 8), E <= 512 ? 1024 + (((E - 256) * 416) >> 8) : 1440 - (((E - 512) * 416) >> 8), 1696];
  const eyeDrift = (SIN[st.cD3 >>> 22] * 96) >> 14;
  const eia = [0, 0, 0], eib = [0, 0, 0], ecy = [0, 0, 0];
  const eyeXr = (rx >> 4) + 4;
  let neye = 0, eyeLo = 999, eyeHi = -999;
  for (let k = 0; k < 3; k++) {
    const a = (rx * pk[k]) >> 8, b = (ry * pk[k]) >> 8;
    if (a >= 64 && b >= 64) {
      eia[neye] = Math.floor((1 << 30) / (a * a));
      eib[neye] = Math.floor((1 << 30) / (b * b));
      ecy[neye] = (cyk[k] + eyeDrift + 8) >> 4;
      if (ecy[neye] - (b >> 4) - 4 < eyeLo) eyeLo = ecy[neye] - (b >> 4) - 4;
      if (ecy[neye] + (b >> 4) + 4 > eyeHi) eyeHi = ecy[neye] + (b >> 4) + 4;
      neye++;
    }
  }

  const breath = (SIN[st.cS2 >>> 22] * 9) >> 14;
  const drift = (SIN[(st.cS2 + 0x40000000) >>> 22 & 1023] * 24) >> 14;
  const w = new Int32Array(N), Fd = new Int32Array(N), Bd = new Int32Array(N), Dp = new Int32Array(N), Y0 = new Int32Array(N), XRT = new Int32Array(N), APEX = new Int32Array(N);
  const SL = new Int32Array(N), SB = new Int32Array(N), UB = new Int32Array(N);
  const mq = st.mq + ((SIN[st.cD1 >>> 22] * 14) >> 14);
  for (let s = 0; s < 2; s++) {
    const sgn = s ? -1 : 1, o = s * N;
    w.fill(0);
    Fd.fill(0);
    Bd.fill(0);
    let lo = N, hi = -1;
    for (let i = 0; i < N; i++) {
      const y0 = Y0OFF + i * PITCH + (s ? STAG : 0);
      Y0[i] = y0;
      const ri = clampi(((y0 + 8) >> 4) + XR_PAD, 0, XR_N - 1);
      XRT[i] = XR[ri];
      const tilt = (XR[Math.min(ri + 2, XR_N - 1)] - XR[Math.max(ri - 2, 0)]) << 2;
      APEX[i] = st.hk[o + i] >= 1024 ? 4096 : (st.hk[o + i] * LENB[o + i] * 16) >> 10;
      if (i < N - 1 && st.hk[o + i] < 1024) {
        if (i < lo) lo = i;
        hi = i;
      }
      Dp[i] = 0;
      const shim = ((SIN[((st.cS1 + Math.imul(i, 190000000) + s * 0x3c6ef372) >>> 22) & 1023] * 22) >> 14) + ((SIN[((st.cS2 - Math.imul(i, 90000000)) >>> 22) & 1023] * 14) >> 14);
      SL[i] = mq + st.wd[o + i];
      SB[i] = st.wd[o + i] + ((sgn * tilt) >> 2);
      UB[i] = (((mq - 160) * 180) >> 8) + UJ[o + i] + shim + drift;
    }
    // the gap pass runs only from six barbs above the first torn hook to six below the last: the push is gone by then
    if (hi >= 0) {
      lo = lo > 6 ? lo - 6 : 0;
      hi = hi + 7 < N - 1 ? hi + 7 : N - 1;
    }
    for (let k = 0; k <= KMAX; k++) {
      const kq = k << 4;
      // the gaps the torn hooks open: each pushes the barbs either side of it apart, the push dying away by a third a barb
      if (hi >= 0) {
        for (let j = lo; j < hi; j++) {
          const ww = kq - APEX[j];
          w[j] = ww > 0 ? Math.min(72, (st.om[o + j] * ww) >> 8) : 0;
        }
        Fd[lo] = 0;
        for (let i = lo + 1; i <= hi; i++) Fd[i] = ((Fd[i - 1] * 100) >> 8) + ((w[i - 1] * 128) >> 8);
        Bd[hi] = 0;
        for (let i = hi - 1; i >= lo; i--) Bd[i] = ((Bd[i + 1] * 100) >> 8) + ((w[i] * 128) >> 8);
      }
      for (let i = 0; i < N; i++) {
        const D = Fd[i] - Bd[i];
        const dd = D - Dp[i];
        Dp[i] = D;
        const len = LENB[o + i];
        if (k > len + 1) continue;
        const x = (XRT[i] + sgn * kq + (s ? -8 : 8)) >> 4;
        if (x < 0 || x >= W) continue;
        let yc = Y0[i] + ((SL[i] * k) >> 4) + D;
        const t = k - (len - 8);
        if (t > 0) yc += (TCV[o + i] * t * t) >> 4;
        if (yc < -48 || yc > H * 16 + 40) continue;
        const yr = clampi(yc >> 4, 0, H - 1);
        // how deep in an eye this barb is: the ellipse metric, through the square-root table
        let ev = 255;
        if (yr >= eyeLo && yr <= eyeHi) {
          const dx = clampi(x - ((XR[yr + XR_PAD] + 8) >> 4), -47, 47);
          if (dx >= -eyeXr && dx <= eyeXr) {
            let rr = 511;
            for (let e = 0; e < neye; e++) {
              const dy = clampi(yr - ecy[e], -47, 47);
              const q = (dx * dx * eia[e] + dy * dy * eib[e]) >> 14;
              if (q < rr) rr = q;
            }
            ev = RHOS[rr > 511 ? 511 : rr];
          }
        }
        const sig = SB[i] + (dd << 4);
        const u = clampi(UBASE[k] + ((sig * 200) >> 8) + UB[i], 0, 255);
        let cr = VANE[u * 3], cg = VANE[u * 3 + 1], cb = VANE[u * 3 + 2];
        let b = 255;
        if (ev < 232) {
          const ee = clampi(ev + ((sig * 40) >> 8) + breath, 0, 255);
          b = ev < 214 ? 0 : clampi((ev - 214) * 14, 0, 255);
          const er = EYE[ee * 3], eg = EYE[ee * 3 + 1], eb = EYE[ee * 3 + 2];
          cr = er + (((cr - er) * b) >> 8);
          cg = eg + (((cg - eg) * b) >> 8);
          cb = eb + (((cb - eb) * b) >> 8);
        }
        const fade = clampi((len + 2 - k) * 28, 0, 255);
        let lum = (((LUMK[k] * fade) >> 8) * LUMJ[o + i]) >> 8;
        lum = (lum * (216 + ((SIN[((sig * 5) + (st.cS1 >>> 22) + (i << 5)) & 1023] * 39) >> 14))) >> 8;
        if (ev > 212 && ev < 244) lum = (lum * (255 - Math.max(0, 16 - Math.abs(ev - 228)) * 12)) >> 8;
        cr = (cr * lum) >> 8;
        cg = (cg * lum) >> 8;
        cb = (cb * lum) >> 8;
        const pb0 = FB0 + x * 3;
        if (b === 255) {
          // a plain line reaches four rows
          const rb = (yc - 8) >> 4, f4 = ((yc - 8) & 15) * 4;
          for (let j = 0; j < 4; j++) {
            const wv = PV4[f4 + j];
            const p = pb0 + (rb - 1 + j) * W * 3;
            const pr = (cr * wv) >> 8, pg = (cg * wv) >> 8, pb = (cb * wv) >> 8;
            if (pr > fb[p]) fb[p] = pr;
            if (pg > fb[p + 1]) fb[p + 1] = pg;
            if (pb > fb[p + 2]) fb[p + 2] = pb;
          }
        } else {
          // inside an eye the line is softer and reaches six
          const rb = ((yc - 8) >> 4) - 2;
          for (let j = 0; j < 6; j++) {
            let dl = (rb + j) * 16 + 8 - yc;
            if (dl < 0) dl = -dl;
            const wv = b === 0 ? PROFE[dl] : (PROFV[dl] * b + PROFE[dl] * (255 - b)) >> 8;
            const p = pb0 + (rb + j) * W * 3;
            const pr = (cr * wv) >> 8, pg = (cg * wv) >> 8, pb = (cb * wv) >> 8;
            if (pr > fb[p]) fb[p] = pr;
            if (pg > fb[p + 1]) fb[p + 1] = pg;
            if (pb > fb[p + 2]) fb[p + 2] = pb;
          }
        }
      }
    }
  }
  // the shaft itself, pale bronze
  for (let y = 0; y < H; y++) {
    const xc = XR[y + XR_PAD];
    for (let x = (xc >> 4) - 2; x <= (xc >> 4) + 2; x++) {
      if (x < 0 || x >= W) continue;
      let dl = x * 16 + 8 - xc;
      if (dl < 0) dl = -dl;
      if (dl > 47) continue;
      const wv = PROFR[dl];
      const p = FB0 + (y * W + x) * 3;
      fb[p] += (((150 - fb[p]) * wv) >> 8);
      fb[p + 1] += (((126 - fb[p + 1]) * wv) >> 8);
      fb[p + 2] += (((92 - fb[p + 2]) * wv) >> 8);
    }
  }
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const p = FB0 + (y * W + x) * 3;
      display.setPixel(x, y, fb[p], fb[p + 1], fb[p + 2]);
    }
}
