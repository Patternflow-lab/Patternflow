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
const NB = 720; // the most birds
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
  GLX[x] = Math.floor(256 / (1 + (d * d) / 180));
}
const RIDGE = new Int32Array(W); // how high the reeds and trees stand over the horizon
for (let x = 0; x < W; x++) {
  const a = hash(x >> 2, 3, 11) & 7;
  const b = hash((x + 2) >> 2, 3, 11) & 7;
  const f = (x & 3) * 2 + 1;
  const base = ((a * (8 - f) + b * f) >> 3) >> 1;
  RIDGE[x] = 1 + base + (hash(x, 5, 3) & 1);
}
const STX = new Int32Array(24); // stars for blue hour
const STY = new Int32Array(24);
for (let i = 0; i < 24; i++) {
  STX[i] = hash(i, 1, 17) & 63;
  STY[i] = 2 + (hash(i, 2, 17) % 60);
}

function buildSky(dq) {
  // dq 0..256
  for (let y = 0; y < H; y++) {
    let s = 0;
    while (s < 4 && y >= STOPY[s + 1]) s++;
    const y0 = STOPY[s], y1 = STOPY[s + 1];
    const f = y >= y1 ? 256 : y <= y0 ? 0 : Math.floor(((y - y0) * 256) / (y1 - y0));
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
    GLY[y] = dh < 0 ? 0 : Math.floor(256 / (1 + (dh * dh) / 300));
  }
}

const ALP = new Int32Array(64); // how much of the light one bird takes out, by depth
for (let z = 0; z < 64; z++) ALP[z] = 230 - ((z * 90) >> 6);
// a bird's footprint: four taps a side that always sum to 256, for 16 positions between two LEDs
const WBK = new Int32Array(64);
for (let k = 0; k < 16; k++) {
  const t = (k + 0.5) / 16;
  const w0 = ((1 - t) * (1 - t) * (1 - t)) / 6;
  const w1 = (3 * t * t * t - 6 * t * t + 4) / 6;
  const w2 = (-3 * t * t * t + 3 * t * t + 3 * t + 1) / 6;
  WBK[k * 4] = Math.round(w0 * 256);
  WBK[k * 4 + 1] = Math.round(w1 * 256);
  WBK[k * 4 + 2] = Math.round(w2 * 256);
  WBK[k * 4 + 3] = 256 - WBK[k * 4] - WBK[k * 4 + 1] - WBK[k * 4 + 2];
}
// the body is thickest in the middle and tapers to both ends: 0..255 along 1024 steps
const ENV = new Int32Array(1024);
for (let s = 0; s < 1024; s++) ENV[s] = isqrt(4 * s * (1023 - s)) >> 2;
// the fright's shape in time: a quick rise and a slow fall, 240 steps of 10 ms
const PUL = new Int32Array(240);
for (let i = 0; i < 240; i++) {
  const p = i < 20 ? Math.floor((i * 255) / 20) : Math.floor(((239 - i) * 255) / 219);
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
    tr: 0, tms: 0,
    dq: -1,
    n: 450, ntar: 450,
    ivl: 12000,
    wamp: 256, wk: 256,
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
  st.nextEv = st.tms + 4000;
  st.dq = -1;
  st.built = true;
}

// the long clocks that carry the whole body, as phase in 1024ths of a turn from the time in ms
function phase(t, m) {
  return (Math.imul(t, m) >>> 16) & 1023;
}

const CEN = new Int32Array(4);
// where the middle of the body is, and which way it lies, at time t: Q8 x, y, z and the direction
function centre(t) {
  CEN[0] = (32 << 8) + ((SIN[phase(t, 808)] * 6) >> 5) + ((SIN[phase(t, 1428)] * 4) >> 5);
  CEN[1] = (50 << 8) + ((SIN[phase(t, 1100)] * 11) >> 5) + ((SIN[phase(t, 2314)] * 4) >> 5);
  CEN[2] = (32 << 8) + ((SIN[phase(t, 1814)] * 9) >> 5);
  CEN[3] = (700 + ((SIN[phase(t, 950)] * 420) >> 14)) & 1023;
}

const SPN = new Int32Array(3);
// a point on the body at s (0..1023) at time t, Q8 x, y, z, with no bunching and no thickness
function spine(s, t, wamp, wk) {
  centre(t);
  const along = ((s - 512) * 48) >> 2;
  const ddx = SIN[(CEN[3] + 256) & 1023], ddy = SIN[CEN[3] & 1023];
  let x = CEN[0] + ((along * ddx) >> 14);
  let y = CEN[1] + ((along * ddy) >> 14);
  x += (SIN[(phase(t, 6101) + ((s * wk * 18) >> 8)) & 1023] * ((12 * wamp) >> 1)) >> 14;
  x += (SIN[(phase(t, 9193) - ((s * wk * 38) >> 8)) & 1023] * ((4 * wamp) >> 1)) >> 14;
  y += (SIN[(phase(t, 3948) + ((s * wk * 13) >> 8)) & 1023] * ((20 * wamp) >> 1)) >> 14;
  y += (SIN[(phase(t, 7400) - ((s * wk * 30) >> 8)) & 1023] * ((6 * wamp) >> 1)) >> 14;
  SPN[0] = x;
  SPN[1] = y;
  SPN[2] = CEN[2] + ((SIN[(phase(t, 6100) + ((s * wk * 24) >> 8)) & 1023] * ((12 * wamp) >> 1)) >> 14);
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
  st.ntar = 150 + ((flq * 570) >> 8);
  st.ivl = fq === 0 ? 0 : 5000 + (((256 - fq) * (256 - fq) * 25000) >> 16);
  st.wamp = 90 + ((gq * 190) >> 8);
  st.wk = 150 + ((gq * 150) >> 8);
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
  if (st.n < st.ntar) st.n = st.n + 4 > st.ntar ? st.ntar : st.n + 4;
  else if (st.n > st.ntar) st.n = st.n - 4 < st.ntar ? st.ntar : st.n - 4;

  // a falcon is sent after a bird at a point along the body, at a time that is its own
  if (st.ivl > 0 && ((t - st.nextEv) | 0) >= 0) {
    const slot = ((t - st.evT[0]) | 0) > ((t - st.evT[1]) | 0) ? 0 : 1;
    st.evK++;
    const h = hash(st.evK, 7, 5);
    const sHit = 150 + (h % 724);
    spine(sHit, (t + 1100) >>> 0, st.wamp, st.wk);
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
    st.evNX[slot] = side ? 1 : -1;
    st.evNY[slot] = slant > 0 ? -1 : 1;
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
  const wamp = st.wamp, wk = st.wk;
  const tk = t >> 5;

  centre(t);
  const cx = CEN[0], cy = CEN[1], cz = CEN[2];
  const ddx = SIN[(CEN[3] + 256) & 1023], ddy = SIN[CEN[3] & 1023];
  const ph1 = phase(t, 6101), ph2 = phase(t, 9193), ph3 = phase(t, 3948), ph4 = phase(t, 7400), ph5 = phase(t, 6100);
  const phr = phase(t, 4400), pht = phase(t, 2900), phd = phase(t, 5300);
  const A1 = (12 * wamp) >> 1, A2 = (4 * wamp) >> 1, A3 = (20 * wamp) >> 1, A4 = (6 * wamp) >> 1, A5 = (12 * wamp) >> 1;
  // which falcon events are alive
  const e0 = (t - st.evT[0]) | 0, e1 = (t - st.evT[1]) | 0;
  for (let i = 0; i < n; i++) {
    const s = BS[i];
    const along = ((s - 512) * 48) >> 2;
    // density waves: the birds bunch and spread as a wave runs down the body
    const sb = s + ((SIN[(phd + s * 3) & 1023] * 40) >> 14);
    let x = cx + ((along * ddx) >> 14);
    let y = cy + ((along * ddy) >> 14);
    let z = cz;
    x += (SIN[(ph1 + ((sb * wk * 18) >> 8)) & 1023] * A1) >> 14;
    x += (SIN[(ph2 - ((sb * wk * 38) >> 8)) & 1023] * A2) >> 14;
    y += (SIN[(ph3 + ((sb * wk * 13) >> 8)) & 1023] * A3) >> 14;
    y += (SIN[(ph4 - ((sb * wk * 30) >> 8)) & 1023] * A4) >> 14;
    z += (SIN[(ph5 + ((sb * wk * 24) >> 8)) & 1023] * A5) >> 14;
    // how thick the body is here: tapering to the ends, breathing along its length
    let rad = (((ENV[s] * (200 + ((SIN[(phr + ((s * 5) >> 1)) & 1023] * 70) >> 14))) >> 8) * 1000) >> 8; // Q8 LEDs
    // the fright: a bird is reached a while after the one the falcon was after
    let alarm = 0, push = 0, pushy = 0;
    for (let e = 0; e < 2; e++) {
      const u = (e === 0 ? e0 : e1) - Math.abs(s - st.evS[e]) * 2;
      if (u >= 0 && u < 2400) {
        const a = PUL[(u / 10) | 0];
        if (a > alarm) alarm = a;
        push += a * st.evNX[e];
        pushy += a * st.evNY[e];
      }
    }
    rad = (rad * (256 + alarm * 2)) >> 8;
    const rf = BR[i];
    const th = (BT[i] + pht + s * 2) & 1023;
    const ox = (((rf * rad) >> 8) * SIN[th]) >> 14;
    const oy = (((rf * rad) >> 8) * SIN[(th + 256) & 1023]) >> 14;
    x += ox + ((push * 18) >> 5);
    y += ((oy * 3) >> 2) + ((pushy * 8) >> 5);
    z += ox;
    // the sky has walls that give a little: past them a bird is squeezed, not stopped
    if (x < 2304) x = 2304 - ((1536 * (2304 - x)) / (3840 - x) | 0);
    else if (x > 14080) x = 14080 + ((1536 * (x - 14080)) / (x - 12544) | 0);
    if (y < 2304) y = 2304 - ((1536 * (2304 - y)) / (3840 - y) | 0);
    else if (y > 24576) y = 24576 + ((1536 * (y - 24576)) / (y - 23040) | 0);
    let zq = z >> 8;
    zq = zq < 0 ? 0 : zq > 63 ? 63 : zq;

    const ix = x >> 8, iy = y >> 8;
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
      for (let q = 0; q < 4; q++) {
        const qx = fx - ((st.fvx[e] * q) >> 12), qy = fy - ((st.fvy[e] * q) >> 12);
        for (let dy = 0; dy < 2; dy++)
          for (let dx = 0; dx < 2; dx++) {
            const X = qx + dx, Y = qy + dy;
            if (X >= 0 && X < W && Y >= 0 && Y < HZ) cov[Y * W + X] += 255;
          }
      }
    }
  }
  const dq = st.dq < 0 ? 0 : st.dq;
  const gcol = 256 - ((dq * 200) >> 8);
  const starA = dq > 128 ? (dq - 128) * 2 : 0;
  for (let y = 0; y < H; y++) {
    const r0 = SKR[y], g0 = SKG[y], b0 = SKB[y];
    const gy = GLY[y];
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
      if (cov[STY[i] * W + STX[i]] === 0) {
        const tw = 160 + ((hash(i, tk >> 3, 9) & 3) << 5);
        const v = (starA * tw) >> 9;
        display.setPixel(STX[i], STY[i], (200 * v) >> 8, (210 * v) >> 8, (255 * v) >> 8);
      }
    }
  }
}
