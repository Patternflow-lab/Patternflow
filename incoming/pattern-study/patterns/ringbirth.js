// ===== Patternflow pattern =====
// Title:   Ringbirth
// Family:  ringbirth
// Idea:    A rocky planet half lit from above whose small icy moons spiral in one at a time until the planet's tide pulls each apart inside the Roche limit, so the moon stretches, breaks into a bright clump, and the clump is sheared by the Kepler rate into a long arc that winds itself into a tightening spiral and at last into a banded ring, while older rings drift inward, spread and rain onto the night side in sparks, the oldest thins away when a new one needs its place, thin clouds run ahead of the turning ground, the planet's shadow cuts the rings behind it and the rings lay a thin shadow across the day side.
// Author:  patternflow-lab
// Date:    2026-12-11
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the fate of Phobos, which tides draw in until it breaks into a ring (Black and Mittal, 2015) and the ring and moon cycle that may have made it (Hesselbrock and Minton, 2017), and rings made from a moon torn apart near its planet (Canup, 2010), all from memory and not checked; the planet, its moons and its colours are made up; every bit of debris turns at the Kepler rate of its own radius, so a clump becomes a trailing spiral, and a ring's brightness is single scattering in a layer of optical depth tau, mu0 over mu0 plus mu times one minus e to the minus tau over mu0 plus tau over mu; original, pattern round 424
// Round:   424
// ===============================
// @matrix 64x128
// @knobs Tilt=-1..1, Sun=0..4, Roche=-1..1, Viscosity=-1..1
//
// Knob 1: Tilt. How far the rings are opened to you. At -1 you look along the ring plane, the rings are a thin bright line through the planet and their shadow is a broad band on it; at 0 they open about thirty degrees into a tall ellipse; at 1 they open past forty-five degrees and the spirals unroll into wide ovals.
// Knob 2: Sun. Where the Sun stands. At 0 it is behind you, the planet is full and the icy rings shine back at you; at 2 it is above the planet and lights its upper half; at 4 it is behind the planet, which shrinks to a crescent, and the fresh dusty debris of a new break glows in forward scattering while the old icy rings go dim.
// Knob 3: Roche. Where the Roche limit sits. At -1 it is close in at 1.7 times the planet's radius, moons come near before they break, and the rings hug the planet and wind fast; at 0 it is at 2.4 radii; at 1 it is far out at 3.1 radii and the rings sprawl and wind slowly.
// Knob 4: Viscosity. How fast the debris spreads. At -1 the rings stay narrow and sharp and keep their fine ringlets for minutes; at 0 they widen over a few minutes and drift inward; at 1 every arc smears quickly into a broad soft sheet that slides in and rains onto the planet in many sparks.

const W = 64;
const H = 128;
const R = 240; // the planet's radius in sixteenths of an LED
const R2 = R * R;
const CXQ = 512; // the planet's centre, sixteenths of an LED
const CYQ = 1024;
const NS = 6; // debris streams kept
const NL = 128; // bins across a stream, from its inner edge to its outer edge
const NLB = NL + 1;
const NM = 16; // sparks of ring rain kept
const RMAX = 960; // the farthest ring radius drawn, sixteenths of an LED
const HALO = 45000; // how long the dust of a break lasts, ms

// sine in Q14, 1024 steps a turn, from Bhaskara's rational approximation in integers
const SIN = new Int32Array(1024);
for (let i = 0; i < 512; i++) {
  const v = i * (512 - i);
  const q = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = q;
  SIN[i + 512] = -q;
}
// the sine of an angle in 1/65536 of a turn, interpolated
function sin16(a) {
  const i = (a >> 6) & 1023;
  const f = a & 63;
  const s0 = SIN[i];
  const s1 = SIN[(i + 1) & 1023];
  return s0 + (((s1 - s0) * f) >> 6);
}
function cos16(a) {
  return sin16(a + 16384);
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

function isqrt(n) {
  if (n <= 0) return 0;
  let x = 1;
  while (x * x <= n) x *= 2;
  let lo = Math.floor(x / 2);
  let hi = x;
  while (hi - lo > 1) {
    const m = Math.floor((lo + hi) / 2);
    if (m * m <= n) lo = m;
    else hi = m;
  }
  return lo;
}

// the angle of a ratio q/256, in steps of a 1024 turn, from 0 to 128, found by walking the sine table
const ATN = new Int32Array(257);
(function () {
  let j = 0;
  for (let q = 0; q <= 256; q++) {
    while (j < 128 && SIN[j + 1] * 256 <= q * SIN[(j + 1 + 256) & 1023]) j++;
    let k = j;
    if (j < 128) {
      const e0 = q * SIN[(j + 256) & 1023] - SIN[j] * 256;
      const e1 = SIN[j + 1] * 256 - q * SIN[(j + 1 + 256) & 1023];
      if (e1 < e0) k = j + 1;
    }
    ATN[q] = k;
  }
})();
// the reciprocal of a whole number in Q24, so that a ratio is one multiply
const RCP = new Int32Array(520);
for (let i = 1; i < 520; i++) RCP[i] = Math.floor(16777216 / i);
// the angle of (u, v) in steps of a 1024 turn; both must be under 520 in size
function atan2q(v, u) {
  const ax = u < 0 ? -u : u;
  const ay = v < 0 ? -v : v;
  if (ax === 0 && ay === 0) return 0;
  let a;
  if (ay <= ax) a = ATN[(ay * RCP[ax]) >> 16];
  else a = 256 - ATN[(ax * RCP[ay]) >> 16];
  if (u < 0) a = 512 - a;
  if (v < 0) a = 1024 - a;
  return a & 1023;
}
// the arc sine of q/256 (q from -256 to 256) as a row of a 64-row latitude map, walked off the sine table
const ASN = new Int32Array(513);
(function () {
  let j = -256;
  for (let q = -256; q <= 256; q++) {
    // the largest angle j (1024 a turn, -256..256) whose sine is at most q/256
    while (j < 256 && SIN[(j + 1 + 1024) & 1023] <= q * 64) j++;
    let row = ((j + 256) * 64) >> 9;
    if (row > 63) row = 63;
    ASN[q + 256] = row;
  }
})();

// r from r squared / 256 (sixteenths of an LED), and the planet's depth from the screen distance squared / 16
const SQ = new Int32Array(((RMAX * RMAX) >> 8) + 2);
for (let i = 0; i < SQ.length; i++) SQ[i] = isqrt(i * 256 + 128);
const ZT = new Int32Array((R2 >> 4) + 2);
for (let i = 0; i < ZT.length; i++) ZT[i] = isqrt(Math.max(0, R2 - i * 16 - 8));

// e to the minus x/64 in Q15, and from it one minus e^-x (Q8, 0..255) and e^-x (Q8, 0..256)
const EX = new Int32Array(1024);
const OMX = new Int32Array(1024);
const EXT = new Int32Array(1024);
(function () {
  EX[0] = 32768;
  for (let i = 0; i < 1023; i++) EX[i + 1] = (EX[i] * 32260) >> 15;
  for (let i = 0; i < 1024; i++) {
    OMX[i] = ((32768 - EX[i]) * 255) >> 15;
    EXT[i] = (EX[i] + 64) >> 7;
  }
})();

// the Kepler rate by radius: steps of a 2^24 turn per millisecond (2^16 a turn in Q8), one row every quarter LED out from the planet's edge
const NOM = 200;
const OMR = new Int32Array(NOM);
(function () {
  // one turn in 9 s at the planet's edge, falling as r to the minus three halves
  const base = Math.floor((65536 * 256) / 9000);
  for (let i = 0; i < NOM; i++) {
    const r = R + i * 4 + 2;
    const q = Math.floor((R * 65536) / r); // R/r in Q16
    const q15 = Math.floor((q * isqrt(q * 65536)) / 65536); // (R/r)^1.5 in Q16
    OMR[i] = Math.floor((base * q15) / 65536);
  }
})();
function omegaAt(r) {
  let i = (r - R) >> 2;
  if (i < 0) i = 0;
  if (i >= NOM) i = NOM - 1;
  return OMR[i];
}

// the radial profile of a stream by distance from its middle in 64ths of its half width, peak 256, and its angular profile the same way
const RP = new Int32Array(65);
const AP = new Int32Array(65);
const HP = new Int32Array(65);
let APMEAN = 0;
(function () {
  for (let i = 0; i <= 64; i++) {
    // radial: flat-topped, soft shouldered: (1 - (i/64)^2)^2
    const q = 4096 - ((i * i) >> 0);
    RP[i] = (q * q) >> 16;
    // angular: a raised cosine, from 256 to 0
    AP[i] = (16384 + SIN[(i * 8 + 256) & 1023]) >> 7;
  }
  RP[64] = 0;
  AP[64] = 0;
  for (let i = 0; i <= 64; i++) {
    // the haze: peaked, (1 - i/64)^3
    const q = 64 - i;
    HP[i] = (q * q * q) >> 10;
  }
  let s = 0;
  for (let i = 0; i < 64; i++) s += AP[i];
  APMEAN = s >> 6;
})();

// a radial texture of ringlets, 256 steps: value noise on cells of 16 and 6 bins, so a stream 128 bins wide holds eight to twenty ringlets, sharpened so the gaps go dark
const TXR = new Int32Array(256);
(function () {
  for (let i = 0; i < 256; i++) {
    const a = hash(i >> 4, 1, 911) & 255;
    const b = hash(((i >> 4) + 1) & 15, 1, 911) & 255;
    const f = (i & 15) << 4;
    const sm = (((f * f) >> 8) * (768 - 2 * f)) >> 8;
    const j = Math.floor(i / 6);
    const c = hash(j, 2, 912) & 255;
    const d = hash(j + 1 === 43 ? 0 : j + 1, 2, 912) & 255;
    const g = Math.floor(((i - j * 6) * 256) / 6);
    const sg = (((g * g) >> 8) * (768 - 2 * g)) >> 8;
    let v = ((a + (((b - a) * sm) >> 8)) * 140 + (c + (((d - c) * sg) >> 8)) * 116) >> 8;
    v = 128 + (((v - 128) * 600) >> 8);
    TXR[i] = v < 0 ? 0 : v > 255 ? 255 : v;
  }
})();

// the ground: a 128 by 64 map of longitude by latitude, value noise of three octaves made into a colour index
const TEX = new Uint8Array(128 * 64);
function vn2(x, y, lg, nx, seed) {
  const ix = x >> lg;
  const iy = y >> lg;
  const m = (1 << lg) - 1;
  const fx = (x & m) << (8 - lg);
  const fy = (y & m) << (8 - lg);
  const sx = (((fx * fx) >> 8) * (768 - 2 * fx)) >> 8;
  const sy = (((fy * fy) >> 8) * (768 - 2 * fy)) >> 8;
  const jx = (ix + 1) & (nx - 1);
  const a = hash(ix, iy, seed) & 255;
  const b = hash(jx, iy, seed) & 255;
  const c = hash(ix, iy + 1, seed) & 255;
  const d = hash(jx, iy + 1, seed) & 255;
  const p = a + (((b - a) * sx) >> 8);
  const q = c + (((d - c) * sx) >> 8);
  return p + (((q - p) * sy) >> 8);
}
(function () {
  for (let y = 0; y < 64; y++) {
    for (let x = 0; x < 128; x++) {
      let v = (vn2(x, y, 4, 8, 301) * 140 + vn2(x, y, 3, 16, 302) * 76 + vn2(x, y, 2, 32, 303) * 40) >> 8;
      v = 128 + (((v - 128) * 400) >> 8);
      // polar frost
      const pole = y < 7 ? 7 - y : y > 56 ? y - 56 : 0;
      v += pole * 30;
      TEX[y * 128 + x] = v < 0 ? 0 : v > 255 ? 255 : v;
    }
  }
})();

// thin bright cloud streaks stretched along the latitudes, as cover from 0 to 200, kept off the frosted poles
const CLD = new Uint8Array(128 * 64);
function vne(x, y, lx, ly, nx, seed) {
  const ix = x >> lx;
  const iy = y >> ly;
  const fx = (x & ((1 << lx) - 1)) << (8 - lx);
  const fy = (y & ((1 << ly) - 1)) << (8 - ly);
  const sx = (((fx * fx) >> 8) * (768 - 2 * fx)) >> 8;
  const sy = (((fy * fy) >> 8) * (768 - 2 * fy)) >> 8;
  const jx = (ix + 1) & (nx - 1);
  const a = hash(ix, iy, seed) & 255;
  const b = hash(jx, iy, seed) & 255;
  const c = hash(ix, iy + 1, seed) & 255;
  const d = hash(jx, iy + 1, seed) & 255;
  const p = a + (((b - a) * sx) >> 8);
  const q = c + (((d - c) * sx) >> 8);
  return p + (((q - p) * sy) >> 8);
}
(function () {
  for (let y = 0; y < 64; y++) {
    const band = y < 10 || y > 53 ? 0 : y < 16 ? (y - 10) * 42 : y > 47 ? (53 - y) * 42 : 256;
    for (let x = 0; x < 128; x++) {
      const v = (vne(x, y, 4, 2, 8, 401) * 160 + vne(x, y, 3, 1, 16, 402) * 96) >> 8;
      let c = (v - 120) * 3;
      c = c < 0 ? 0 : c > 200 ? 200 : c;
      CLD[y * 128 + x] = (c * band) >> 8;
    }
  }
})();

// colour ramps: the ground by albedo index, the ice of the rings, the dust
const GR = new Int32Array(256);
const GG = new Int32Array(256);
const GB = new Int32Array(256);
function ramp(or, og, ob, st, cr, cg, cb) {
  const n = st.length;
  for (let s = 0; s + 1 < n; s++) {
    const w = st[s + 1] - st[s];
    for (let i = 0; i < w; i++) {
      or[st[s] + i] = cr[s] + ((((cr[s + 1] - cr[s]) * i) / w) | 0);
      og[st[s] + i] = cg[s] + ((((cg[s + 1] - cg[s]) * i) / w) | 0);
      ob[st[s] + i] = cb[s] + ((((cb[s + 1] - cb[s]) * i) / w) | 0);
    }
  }
  or[255] = cr[n - 1];
  og[255] = cg[n - 1];
  ob[255] = cb[n - 1];
}
// soot-dark carbon ground, charcoal, taupe, pale stone, frost
ramp(GR, GG, GB, [0, 90, 150, 200, 235, 255], [34, 88, 150, 204, 234, 244], [32, 84, 138, 192, 230, 246], [38, 86, 124, 172, 224, 252]);
const ICE = [190, 222, 255];
const DUST = [255, 198, 134];

// a soft round glow by squared distance / 16 in sixteenths of an LED, for sparks
const MG = new Int32Array(160);
for (let i = 0; i < 160; i++) MG[i] = Math.floor((256 * 10) / (10 + i * i));

function newState() {
  return {
    built: false,
    first: true,
    tr: 0,
    tms: 0,
    seed: 0,
    k1s: 0, k2s: 2048, k3s: 0, k4s: 0,
    nextEp: 0, ep: 0,
    dE: 0, dRl: 0, dPs: 0, dB: 0,
    tdE: 0, tdRl: 0, tdPs: 0, tdB: 0,
    spin: 0,
    cspin: 0,
    // streams
    son: new Int32Array(NS), sron: new Int32Array(NS), sret: new Int32Array(NS), st0: new Int32Array(NS), sf: new Int32Array(NS), sw0: new Int32Array(NS), sa0: new Int32Array(NS), sdec: new Int32Array(NS),
    sth: new Int32Array(NS), sm0: new Int32Array(NS), sd0: new Int32Array(NS), ssd: new Int32Array(NS), ssh: new Int32Array(NS),
    turn: new Int32Array(NS * NLB),
    // per frame, per stream
    pf: new Int32Array(NS), pw: new Int32Array(NS), piw: new Int32Array(NS), pa: new Int32Array(NS), pia: new Int32Array(NS),
    plam: new Int32Array(NS), pamp: new Int32Array(NS), pdu: new Int32Array(NS), ptx: new Int32Array(NS),
    page: new Int32Array(NS), phw: new Int32Array(NS), phiw: new Int32Array(NS), pha: new Int32Array(NS), phia: new Int32Array(NS), phamp: new Int32Array(NS),
    live: new Int32Array(NS), nlive: 0,
    // the moon
    mon: 0, mf: 0, mfb: 0, mth: 0, msz: 0, mspawn: 0, nextMoon: 0, mcount: 0,
    // sparks
    kon: new Int32Array(NM), kt: new Int32Array(NM), klon: new Int32Array(NM), klat: new Int32Array(NM), klife: new Int32Array(NM), kamp: new Int32Array(NM),
    ki: 0, rainAcc: 0,
    // per frame
    sE: 0, cE: 0, sR: 0, cR: 0, Lu: 0, Lv: 0, Ln: 0, invSE: 0, ku: 0, kv: 0, kx: 0, imu: 0, imu0: 0,
    Z: 312, invZ: 0, icr: 0, icg: 0, icb: 0, dcr: 0, dcg: 0, dcb: 0, gain: 256,
    // the moon on the screen
    mvis: 0, msx: 0, msy: 0, mdep: 0, mrad: 0, mel: 256, mtx: 0, mty: 0, mlit: 256, mfade: 256,
    // the dust puff of a fresh break, on the screen
    npf: 0, pfx: new Int32Array(NS), pfy: new Int32Array(NS), pfi: new Int32Array(NS), pfa: new Int32Array(NS), pfd: new Int32Array(NS),
  };
}

export function setup(params) {
  const st = newState();
  params.st = st;
  rs = (rnd32() | 1) >>> 0;
  for (let i = 0; i < 8; i++) rnd();
  st.seed = rnd() & 0xffff;
  st.tms = 40000 + (rnd() & 8191);
  st.spin = (rnd() & 65535) << 8;
  st.cspin = (rnd() & 65535) << 8;
  st.built = true;
}

// the viscosity: how far a stream's half width has grown at an age (ms), Q12 of the Roche zone, and how far it has drifted in
function grow(age, kv) {
  // kv from 64 (stiff) to 768 (runny), Q8; growth goes as the square root of age
  let a = age >> 6;
  if (a > 65535) a = 65535;
  const sq = isqrt(a * 256); // 0..4096
  return (sq * kv) >> 10;
}

function startStream(st, slot, t, f0, w0, a0, th, m0, du) {
  st.son[slot] = 1;
  st.st0[slot] = t | 0;
  st.sf[slot] = f0 << 8;
  st.sw0[slot] = w0;
  st.sdec[slot] = 0;
  st.sa0[slot] = a0;
  st.sth[slot] = th & 65535;
  st.sm0[slot] = m0;
  st.sd0[slot] = du;
  st.ssd[slot] = hash(slot, t & 0xffff, st.seed) & 255;
  st.ssh[slot] = 0;
  st.sron[slot] = 0;
  const b = slot * NLB;
  for (let i = 0; i < NLB; i++) st.turn[b + i] = 0;
}

function freeSlot(st) {
  for (let s = 0; s < NS; s++) if (!st.son[s]) return s;
  // the oldest goes
  let best = 0;
  let bestAge = -1;
  for (let s = 0; s < NS; s++) {
    const age = (st.tms - st.st0[s]) | 0;
    if (age > bestAge) {
      bestAge = age;
      best = s;
    }
  }
  return best;
}

function spawnMoon(st, t) {
  const h = hash(st.mcount, 41, st.seed);
  st.mcount++;
  st.mon = 1;
  st.mf = (4500 + (h & 1023)) << 8; // 1.10 to 1.35 of the Roche limit, Q20
  st.mfb = 2100 + ((h >>> 10) & 1023) + ((h >>> 20) & 1023); // where this one breaks: 0.51 to 1.0
  st.mth = ((h >>> 3) & 65535) << 8;
  st.msz = 30 + ((h >>> 22) & 15); // radius, sixteenths of an LED
  st.mspawn = t | 0;
  // when every slot is taken, the oldest ring thins away while this moon falls
  let full = true;
  for (let s = 0; s < NS; s++) if (!st.son[s] || st.sron[s]) full = false;
  if (full) {
    let best = 0;
    let bestAge = -1;
    for (let s = 0; s < NS; s++) {
      const age = (t - st.st0[s]) | 0;
      if (age > bestAge) {
        bestAge = age;
        best = s;
      }
    }
    st.sron[best] = 1;
    st.sret[best] = t | 0;
  }
}

function breakMoon(st, t) {
  const s = freeSlot(st);
  const h = hash(st.mcount, 43, st.seed);
  // the clump: as wide as the moon, a little narrower in angle than the moon looks
  const mf = st.mf >> 8;
  const rr = R + ((mf * st.Z) >> 12);
  const w0 = Math.floor((st.msz * 4096 * 9) / (st.Z * 8));
  const a0 = Math.floor((st.msz * 10430 * 9) / (rr * 8)); // the moon's angular radius, 2^16 a turn
  const m0 = 150 + ((st.msz - 26) * 6) + (h & 31);
  startStream(st, s, t, mf, w0, a0, st.mth >> 8, m0, 180 + ((h >>> 8) & 63));
  st.mon = 0;
  // the oldest ring gives way only when a moon comes, so a sky full of broad old rings calls the next moon sooner and a bare one keeps it waiting
  let P = 0;
  for (let q = 0; q < NS; q++) {
    if (!st.son[q]) continue;
    const amp = st.pamp[q] < 600 ? st.pamp[q] : 600;
    const rq = R + ((st.pf[q] * st.Z) >> 12);
    P += (((amp * st.pw[q]) >> 8) * (rq >> 4) * (st.pa[q] >> 8)) >> 10;
  }
  let wq = 4000 + (hash(st.mcount, 44, st.seed) % 10000) + (6900 - P) * 10;
  if (wq < 2000) wq = 2000;
  if (wq > 34000) wq = 34000;
  st.nextMoon = (t + wq) >>> 0;
}

// prepare a stream for the frame: its middle, half width, angular half width and the peak optical depth
function prepStream(st, s, t, kv) {
  const age = (t - st.st0[s]) | 0;
  // the width grows with age, and the viscosity widens or narrows it at once
  const w = ((st.sw0[s] + grow(age, 300)) * (110 + ((kv * 3) >> 3))) >> 8;
  const f = st.sf[s] >> 8;
  const Z = st.Z;
  const wu = (w * Z) >> 12; // sixteenths of an LED
  // windings across the stream so far: shear in 2^24 turns
  const nw = st.ssh[s] >> 16; // Q8 windings
  // the pitch of one winding, sixteenths of an LED
  let pitch = nw > 0 ? Math.floor((wu * 512) / nw) : 1 << 20;
  if (pitch < 1) pitch = 1;
  // collisions spread the clump along its orbit; an arm thinner than about an LED and a half is spread to that
  let ag2 = age >> 4;
  if (ag2 > 200000) ag2 = 200000;
  let a = st.sa0[s] + ((ag2 * 3) >> 4);
  const amin = pitch < 32768 ? Math.floor((32768 * 24) / pitch) : 0;
  if (a < amin) a = amin;
  if (a > 32768) a = 32768;
  // the mass left: the ring loses mass to the planet faster when it runs
  let ml = st.sm0[s];
  let dec = st.sdec[s] >> 8;
  if (dec > 1023) dec = 1023;
  ml = (ml * EXT[dec]) >> 8;
  // a spread ring is thinner than a clump, but not in full proportion, so old rings stay in sight
  let amp = Math.floor((ml * 18000) / ((wu > 8 ? wu : 8) * isqrt(a)));
  // a ring giving way to the next thins away over 16 s
  if (st.sron[s]) {
    const g = (t - st.sret[s]) | 0;
    amp = g >= 16000 ? 0 : ((amp * (16000 - g)) / 16000) | 0;
  }
  st.pf[s] = f;
  st.pw[s] = w;
  st.piw[s] = Math.floor(16777216 / (w > 16 ? w : 16));
  st.pa[s] = a;
  st.pia[s] = Math.floor((64 * 65536) / a);
  st.plam[s] = a > 16384 ? ((a - 16384) >> 6) : 0;
  st.pamp[s] = amp;
  // dust settles out of a ring in about a minute and a half
  let dd = age >> 9;
  if (dd > 1023) dd = 1023;
  st.pdu[s] = 12 + ((st.sd0[s] * EXT[(dd * 3) >> 2 > 1023 ? 1023 : (dd * 3) >> 2]) >> 8);
  // ringlets come up as a ring ages, and stay sharper when it is stiff
  let tx = age >> 10;
  if (tx > 256) tx = 256;
  st.ptx[s] = (tx * (900 - kv)) >> 10;
  // the dust thrown out by the break: a wide warm haze round the clump that shears with it and clears in 45 s
  st.page[s] = age;
  if (age < HALO) {
    const wh = st.sw0[s] * 2 + ((age * 3) >> 6);
    const ah = st.sa0[s] * 6 + ((age * 3) >> 3);
    st.phw[s] = wh;
    st.phiw[s] = Math.floor(16777216 / wh);
    st.pha[s] = ah > 32768 ? 32768 : ah;
    st.phia[s] = Math.floor((64 * 65536) / st.pha[s]);
    let e = HALO - age;
    e = Math.floor((e * e) / (HALO * HALO / 256 | 0));
    if (age < 400) e = (e * age) / 400 | 0;
    st.phamp[s] = (e * 300) >> 8;
  } else st.phamp[s] = 0;
  return amp;
}

// the debris by radius for the frame: what does not hang on the angle is worked out once for each of the 720 radii, and a ring spread all the way round is summed outright
const NRR = RMAX - R;
const NPOOL = 2048;
const RRS = new Int32Array(NRR + 1); // where each radius starts in the pool
const FTI = new Int32Array(NRR); // the depth of rings spread all the way round, ice and dust
const FTD = new Int32Array(NRR);
const PS = new Int32Array(NPOOL); // the stream, and 8 for its haze
const PC = new Int32Array(NPOOL); // the depth before the angle
const PP = new Int32Array(NPOOL); // the angle the stream's middle has turned to at this radius
// for a radius only spread rings cover, the ring's light worked out once: brightness, ice and dust colour, and what it lets through
const FBB = new Int32Array(NRR);
const FCR = new Int32Array(NRR);
const FCG = new Int32Array(NRR);
const FCB = new Int32Array(NRR);
const FTV = new Int32Array(NRR);
function buildRadial(st) {
  let flo = 1 << 30;
  let fhi = -(1 << 30);
  const n = st.nlive;
  for (let k = 0; k < n; k++) {
    const s = st.live[k];
    const ww = st.phamp[s] > 0 && st.phw[s] > st.pw[s] ? st.phw[s] : st.pw[s];
    if (st.pf[s] - ww < flo) flo = st.pf[s] - ww;
    if (st.pf[s] + ww > fhi) fhi = st.pf[s] + ww;
  }
  const invZ = st.invZ;
  let np = 0;
  for (let i = 0; i < NRR; i++) {
    RRS[i] = np;
    let fti = 0;
    let ftd = 0;
    const fq = (i * invZ) >> 16;
    if (fq > flo && fq < fhi) {
      const omr = omegaAt(R + i);
      for (let k = 0; k < n; k++) {
        const s = st.live[k];
        const dl = fq - st.pf[s];
        const ha = st.phamp[s];
        if (ha > 0) {
          const wh = st.phw[s];
          if (dl > -wh && dl < wh) {
            let hi = ((dl < 0 ? -dl : dl) * st.phiw[s]) >> 18;
            if (hi > 64) hi = 64;
            const hc = (ha * HP[hi]) >> 8;
            if (hc > 0 && np < NPOOL) {
              PS[np] = s | 8;
              PC[np] = hc;
              PP[np] = (st.sth[s] + ((omr * st.page[s]) >> 8)) & 65535;
              np++;
            }
          }
        }
        const w = st.pw[s];
        if (dl <= -w || dl >= w) continue;
        const lb = ((dl * st.piw[s]) >> 12) + 4096; // 64ths of a bin, 0 .. 128*64
        const b = lb >> 6;
        let ai = lb - 4096;
        ai = (ai < 0 ? -ai : ai) >> 6;
        if (ai > 64) ai = 64;
        let rad = RP[ai];
        const ctx = st.ptx[s];
        if (ctx > 0) rad = (rad * (256 - ctx + ((ctx * TXR[(b + st.ssd[s]) & 255]) >> 8))) >> 8;
        const c0 = (st.pamp[s] * rad) >> 8;
        if (c0 === 0) continue;
        if (st.plam[s] >= 256) {
          const c = (c0 * APMEAN) >> 8;
          fti += c;
          ftd += (c * st.pdu[s]) >> 8;
        } else if (np < NPOOL) {
          const fr = lb & 63;
          const base = s * NLB + b;
          const t0 = st.turn[base];
          const t1 = st.turn[base + (b < NL ? 1 : 0)];
          const d = ((t1 - t0 + 8388608) & 16777215) - 8388608;
          const turned = ((t0 >> 8) + (((d >> 8) * fr) >> 6)) & 65535;
          PS[np] = s;
          PC[np] = c0;
          PP[np] = (st.sth[s] + turned) & 65535;
          np++;
        }
      }
    }
    FTI[i] = fti;
    FTD[i] = ftd;
    if (fti > 0) {
      let xx = (fti * st.kx) >> 10;
      if (xx > 1023) xx = 1023;
      FBB[i] = OMX[xx];
      const qd = Math.floor((ftd * 256) / fti);
      const qi = 256 - qd;
      FCR[i] = (qi * st.icr + qd * st.dcr) >> 8;
      FCG[i] = (qi * st.icg + qd * st.dcg) >> 8;
      FCB[i] = (qi * st.icb + qd * st.dcb) >> 8;
      let xt = (fti * st.imu) >> 10;
      if (xt > 1023) xt = 1023;
      FTV[i] = 256 - EXT[xt];
    }
  }
  RRS[NRR] = np;
  // the farthest any debris reaches, with two LEDs to spare, or 0 when there is none
  if (n === 0) return 0;
  const far = R + ((fhi * st.Z) >> 12) + 32;
  return far < RMAX + 32 ? far : RMAX + 32;
}

// the optical depth at radius R + i and angle th (2^16 a turn); returns ice + dust and sets DU to the dust part
let DU = 0;
function tauAt(st, i, th) {
  let ti = FTI[i];
  let td = FTD[i];
  const e1 = RRS[i + 1];
  for (let e = RRS[i]; e < e1; e++) {
    const s = PS[e] & 7;
    let ph = (th - PP[e]) & 65535;
    if (ph >= 32768) ph = 65536 - ph;
    if (PS[e] & 8) {
      if (ph < st.pha[s]) {
        let j = (ph * st.phia[s]) >> 16;
        if (j > 64) j = 64;
        const c = (PC[e] * AP[j]) >> 8;
        ti += c;
        td += c;
      }
      continue;
    }
    let ang = 0;
    if (ph < st.pa[s]) {
      let j = (ph * st.pia[s]) >> 16;
      if (j > 64) j = 64;
      ang = AP[j];
    }
    const lam = st.plam[s];
    if (lam > 0) ang = ((256 - lam) * ang + lam * APMEAN) >> 8;
    if (ang === 0) continue;
    const c = (PC[e] * ang) >> 8;
    ti += c;
    td += (c * st.pdu[s]) >> 8;
  }
  DU = td;
  return ti;
}

function pickEpoch(st) {
  const h = hash(st.ep, 77, st.seed);
  st.tdE = ((h & 255) - 128) * 6; // about +-4 degrees of tilt
  st.tdRl = (((h >>> 8) & 255) - 128) * 10; // about +-7 degrees of roll
  st.tdPs = (((h >>> 16) & 255) - 128) * 12; // about +-8 degrees of the Sun's bearing
  st.tdB = (((h >>> 24) & 255) - 128) * 5; // about +-3.5 degrees of its height
}

function stepSystem(st, t, ms, kv, kdr) {
  // drift inward and lose mass at the rate the viscosity sets
  // the streams: turn every bin at the Kepler rate of where it is now
  const Z = st.Z;
  let n = 0;
  for (let s = 0; s < NS; s++) {
    if (!st.son[s]) continue;
    st.sf[s] -= (kdr * ms) >> 10;
    st.sdec[s] += ((kv + 64) * ms) >> 13;
    const amp = prepStream(st, s, t, kv);
    const age = (t - st.st0[s]) | 0;
    if ((amp < 3 && age > 60000) || age > 1500000 || (st.pf[s] + st.pw[s] < 0) || (st.sron[s] && ((t - st.sret[s]) | 0) >= 16000)) {
      st.son[s] = 0;
      continue;
    }
    st.live[n++] = s;
    const f = st.pf[s];
    const w = st.pw[s];
    const base = s * NLB;
    let oIn = 0;
    let oOut = 0;
    for (let i = 0; i < NLB; i++) {
      const fl = f + (((i - 64) * w) >> 6);
      const r = R + ((fl * Z) >> 12);
      const om = omegaAt(r);
      if (i === 0) oIn = om;
      if (i === NL) oOut = om;
      st.turn[base + i] = (st.turn[base + i] + om * ms) & 16777215;
    }
    let sh = st.ssh[s] + (oIn - oOut) * ms;
    if (sh > 1073741823) sh = 1073741823;
    st.ssh[s] = sh;
  }
  st.nlive = n;
  // the moon
  if (st.mon) {
    // tides pull it in faster the closer it comes
    const gap = (st.mf >> 8) - st.mfb + 300;
    st.mf -= Math.floor((ms * 24000) / (gap > 200 ? gap : 200));
    const r = R + (((st.mf >> 8) * Z) >> 12);
    st.mth = (st.mth + omegaAt(r) * ms) & 16777215;
    if ((st.mf >> 8) <= st.mfb) {
      // it comes apart where it can be seen: out of the planet's shadow and not behind it
      const th = st.mth >> 8;
      const mu = (r * cos16(th)) >> 14;
      const mv = (r * sin16(th)) >> 14;
      const dot = (mu * st.Lu + mv * st.Lv) >> 14;
      const shad = dot < 0 && r * r - dot * dot < R2 + 2 * R * 48;
      const xp = (mv * st.sE) >> 14;
      const hid = mv < 0 && xp * xp + mu * mu < (R + 48) * (R + 48);
      if (!shad && !hid) breakMoon(st, t);
      else st.mf = st.mfb << 8;
    }
  } else if (((t - st.nextMoon) | 0) >= 0) {
    spawnMoon(st, t);
  }
}

export function update(dt, input, params) {
  if (!params.st || !params.st.built) setup(params);
  const st = params.st;
  const kv0 = (input && input.knobValues) || [0, 2, 0, 0.06];
  const k1 = kv0[0] < -1 ? -1 : kv0[0] > 1 ? 1 : kv0[0];
  const k2 = kv0[1] < 0 ? 0 : kv0[1] > 4 ? 4 : kv0[1];
  const k3 = kv0[2] < -1 ? -1 : kv0[2] > 1 ? 1 : kv0[2];
  const k4 = kv0[3] < -1 ? -1 : kv0[3] > 1 ? 1 : kv0[3];
  st.tr += Math.round(dt * 1e6);
  let ms = Math.floor(st.tr / 1000);
  if (ms > 250) ms = 250;
  st.tr -= Math.floor(st.tr / 1000) * 1000;
  st.tms = (st.tms + ms) >>> 0;
  const t = st.tms;
  const t1 = Math.floor(k1 * 4096);
  const t2 = Math.floor(k2 * 1024);
  const t3 = Math.floor(k3 * 4096);
  const t4 = Math.floor(k4 * 4096);
  if (st.first) {
    st.k1s = t1;
    st.k2s = t2;
    st.k3s = t3;
    st.k4s = t4;
  } else {
    st.k1s += (((t1 - st.k1s) * ms) / 300) | 0;
    st.k2s += (((t2 - st.k2s) * ms) / 300) | 0;
    st.k3s += (((t3 - st.k3s) * ms) / 300) | 0;
    st.k4s += (((t4 - st.k4s) * ms) / 300) | 0;
    st.dE += (((st.tdE - st.dE) * ms) / 4000) | 0;
    st.dRl += (((st.tdRl - st.dRl) * ms) / 4000) | 0;
    st.dPs += (((st.tdPs - st.dPs) * ms) / 4000) | 0;
    st.dB += (((st.tdB - st.dB) * ms) / 4000) | 0;
  }
  // the Roche zone: from the planet's edge to the Roche limit, sixteenths of an LED
  st.Z = 336 + ((st.k3s * 168) >> 12); // the limit at 1.7R .. 3.1R, 2.4R at the opening
  st.invZ = Math.floor(268435456 / st.Z); // Q12 of the zone per sixteenth, << 16
  // viscosity, Q8: growth and drift
  const kv = 300 + ((st.k4s * 236) >> 12) + (st.k4s > 0 ? ((st.k4s * 230) >> 12) : 0); // 64 .. 766
  const kdr = 1406 + (((kv - 300) * 875) >> 8); // drift rate, 600 .. 3000
  if (st.first) {
    st.first = false;
    st.nextEp = (t + 9000) >>> 0;
    pickEpoch(st);
    st.dE = st.tdE;
    st.dRl = st.tdRl;
    st.dPs = st.tdPs;
    st.dB = st.tdB;
    // the system as it stood: three rings of different ages and a moon on its way in, run forward from the past
    const t0 = (t - 600000) | 0;
    const ages = [560000, 300000, 140000, 22000];
    const fs = [3700, 2900, 3500, 3950];
    st.mcount = 7;
    st.nextMoon = (t + 100000) >>> 0;
    let tt = t0;
    let ai = 0;
    for (let step = 0; step < 2400; step++) {
      tt = (tt + 250) | 0;
      const ago = (t - tt) | 0;
      while (ai < ages.length && ago <= ages[ai]) {
        const h = hash(ai, 45, st.seed);
        const s = freeSlot(st);
        const msz = 28 + (h & 11);
        const rr = R + ((fs[ai] * st.Z) >> 12);
        startStream(st, s, tt, fs[ai], Math.floor((msz * 4096 * 9) / (st.Z * 8)), Math.floor((msz * 10430 * 9) / (rr * 8)), (h >>> 8) & 65535, 160 + (h & 63), 180 + ((h >>> 20) & 63));
        ai++;
      }
      stepSystem(st, tt, 250, kv, kdr);
      st.mon = 0;
    }
    // the next moon is already on its way
    spawnMoon(st, t);
    st.mf = 4400 << 8;
    st.nextMoon = (t + 60000) >>> 0;
  }
  if (((t - st.nextEp) | 0) >= 0) {
    st.ep++;
    pickEpoch(st);
    st.nextEp = (t + 9000 + (hash(st.ep, 79, st.seed) % 8000)) >>> 0;
  }
  stepSystem(st, t, ms, kv, kdr);
  // the planet turns once in 64 s and its clouds once in 37 s
  st.spin = (st.spin + ms * 262) & 16777215;
  st.cspin = (st.cspin + ms * 453) & 16777215;
  // the camera and the Sun
  let eA = 5461 + ((st.k1s * 4005) >> 12) + st.dE; // 30 +- 22 degrees
  if (eA < 728) eA = 728;
  const rA = 3640 + st.dRl; // roll, about 20 degrees
  const k2s = st.k2s;
  let psi = k2s < 2048 ? 14563 - (((k2s * 8192) / 2048) | 0) : 6371 - ((((k2s - 2048) * 20934) / 2048) | 0); // 80, 35, -80 degrees
  psi += st.dPs;
  const bA = 3095 + st.dB; // the Sun's height over the ring plane, about 17 degrees
  st.sE = sin16(eA);
  st.cE = cos16(eA);
  st.sR = sin16(rA);
  st.cR = cos16(rA);
  const cB = cos16(bA);
  const sB = sin16(bA);
  st.Lu = -((cB * cos16(psi & 65535)) >> 14);
  st.Lv = (cB * sin16(psi & 65535)) >> 14;
  st.Ln = sB;
  st.invSE = Math.floor(67108864 / st.sE);
  const Ln = st.Ln < 800 ? 800 : st.Ln;
  st.ku = Math.floor((st.Lu * 4096) / Ln);
  st.kv = Math.floor((st.Lv * 4096) / Ln);
  st.imu0 = Math.floor(4194304 / Ln); // 1/mu0, Q8
  st.imu = Math.floor(4194304 / st.sE); // 1/mu, Q8
  st.kx = st.imu0 + st.imu;
  const fgeo = Math.floor((Ln * 256) / (Ln + st.sE)); // mu0 / (mu0 + mu), Q8
  // phase: ice throws light back, dust throws it forward
  const ca = (st.Lv * st.cE + Ln * st.sE) >> 14; // cos of the phase angle, Q14
  const pice = 120 + (((ca + 16384) * 136) >> 15);
  const q = (16384 - ca) >> 7;
  const q2 = (q * q) >> 8;
  const q4 = (q2 * q2) >> 8;
  const q8 = (q4 * q4) >> 8;
  const pdu = 150 + ((q4 * 200) >> 8) + ((q8 * 1000) >> 8);
  const gi = (fgeo * pice * 15) >> 10; // Q8 overall on the ice
  const gd = (fgeo * pdu * 15) >> 10;
  st.icr = (ICE[0] * gi) >> 8;
  st.icg = (ICE[1] * gi) >> 8;
  st.icb = (ICE[2] * gi) >> 8;
  st.dcr = (DUST[0] * gd) >> 8;
  st.dcg = (DUST[1] * gd) >> 8;
  st.dcb = (DUST[2] * gd) >> 8;
  // ring rain: debris whose inner edge has reached the air falls as sparks
  let flux = 0;
  for (let k = 0; k < st.nlive; k++) {
    const s = st.live[k];
    const fin = st.pf[s] - st.pw[s];
    if (fin < 400) {
      const over = 400 - fin > 2000 ? 2000 : 400 - fin;
      flux += (st.pamp[s] * over) >> 8;
    }
  }
  st.rainAcc += (flux * ms) >> 4;
  while (st.rainAcc >= 120000) {
    st.rainAcc -= 120000;
    const e = st.ki;
    st.ki = e + 1 === NM ? 0 : e + 1;
    const h = hash(st.ki + st.ep * 31, t & 0xffff, st.seed);
    st.kon[e] = 1;
    st.kt[e] = t | 0;
    st.klon[e] = h & 65535;
    st.klat[e] = ((h >>> 16) & 1023) - 512; // +-5 degrees, 2^16 a turn
    st.klife[e] = 400 + ((h >>> 26) << 4);
    st.kamp[e] = 150 + ((h >>> 8) & 105);
    if (st.rainAcc > 400000) st.rainAcc = 400000;
  }
  // the dust puff where a moon has just come apart, carried round with the clump
  st.npf = 0;
  for (let k = 0; k < st.nlive; k++) {
    const s = st.live[k];
    const age = (t - st.st0[s]) | 0;
    if (age >= 7000) continue;
    const thc = (st.sth[s] + (st.turn[s * NLB + 64] >> 8)) & 65535;
    const rc = R + ((st.pf[s] * st.Z) >> 12);
    const pu = (rc * cos16(thc)) >> 14;
    const pv = (rc * sin16(thc)) >> 14;
    const xp = (pv * st.sE) >> 14;
    const n = st.npf;
    st.pfx[n] = CXQ + ((xp * st.cR - pu * st.sR) >> 14);
    st.pfy[n] = CYQ + ((xp * st.sR + pu * st.cR) >> 14);
    st.pfd[n] = pv;
    const rad = 48 + ((age * 16) / 7000 | 0); // 3 to 4 LEDs
    st.pfi[n] = Math.floor(4194304 / (rad * rad));
    let a = 7000 - age;
    a = (a * a) / 191406 | 0; // 256 at the break, falling as the square
    // and a white-hot flash over the first second and a half, up to 600 more
    if (age < 1500) a += ((1500 - age) * (1500 - age)) / 3750 | 0;
    if (age < 300) a = (a * age) / 300 | 0;
    const dot = (pu * st.Lu + pv * st.Lv) >> 14;
    if (dot < 0 && rc * rc - dot * dot < R2) a = a >> 3;
    st.pfa[n] = a;
    st.npf = n + 1;
  }
  // the moon on the screen
  st.mvis = 0;
  if (st.mon) {
    const mf = st.mf >> 8;
    const r = R + ((mf * st.Z) >> 12);
    const th = st.mth >> 8;
    const mu = (r * cos16(th)) >> 14;
    const mv = (r * sin16(th)) >> 14;
    const xp = (mv * st.sE) >> 14;
    const yp = mu;
    st.mdep = (mv * st.cE) >> 14;
    st.msx = CXQ + ((xp * st.cR - yp * st.sR) >> 14);
    st.msy = CYQ + ((xp * st.sR + yp * st.cR) >> 14);
    st.mrad = st.msz;
    // tidal stretch over the last part of the fall
    let near = st.mfb + 500 - mf;
    near = near < 0 ? 0 : near > 500 ? 500 : near;
    st.mel = 256 + ((near * 360) / 500 | 0);
    // the direction of travel on the screen
    const tu = -sin16(th);
    const tv = cos16(th);
    const txp = (tv * st.sE) >> 14;
    const typ = tu;
    let dx = (txp * st.cR - typ * st.sR) >> 14;
    let dy = (txp * st.sR + typ * st.cR) >> 14;
    const dl = isqrt(dx * dx + dy * dy);
    st.mtx = dl > 0 ? Math.floor((dx * 16384) / dl) : 16384;
    st.mty = dl > 0 ? Math.floor((dy * 16384) / dl) : 0;
    // in the planet's shadow?
    const dot = (mu * st.Lu + mv * st.Lv) >> 14;
    let lit = 256;
    if (dot < 0) {
      const perp = r * r - dot * dot;
      if (perp < R2) lit = 0;
      else if (perp < R2 + 2 * R * 12) lit = Math.floor(((perp - R2) * 256) / (2 * R * 12));
    }
    st.mlit = lit;
    // fade in after it is born
    const ag = (t - st.mspawn) | 0;
    st.mfade = ag > 2000 ? 256 : (ag * 256 / 2000) | 0;
    st.mvis = 1;
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.built) update(0, null, params);
  const st = params.st;
  const sE = st.sE;
  const cE = st.cE;
  const sR = st.sR;
  const cR = st.cR;
  const Lu = st.Lu;
  const Lv = st.Lv;
  const Ln = st.Ln;
  const invSE = st.invSE;
  const ku = st.ku;
  const kvv = st.kv;
  const kx = st.kx;
  const imu = st.imu;
  const imu0 = st.imu0;
  const t = st.tms;
  const spin = st.spin >> 8;
  const cspin = st.cspin >> 8;
  // the sparks on the screen
  const kx8 = [];
  for (let e = 0; e < NM; e++) {
    if (!st.kon[e]) continue;
    const age = (t - st.kt[e]) | 0;
    if (age < 0 || age >= st.klife[e]) {
      st.kon[e] = 0;
      continue;
    }
    const cl = cos16(st.klat[e] & 65535);
    const sl = sin16(st.klat[e] & 65535);
    const lon = st.klon[e];
    const pu = (((R * cl) >> 14) * cos16(lon)) >> 14;
    const pv = (((R * cl) >> 14) * sin16(lon)) >> 14;
    const pn = (R * sl) >> 14;
    const z = (pv * cE + pn * sE) >> 14;
    if (z < 0) continue;
    const xp = (pv * sE - pn * cE) >> 14;
    const yp = pu;
    const sx = CXQ + ((xp * cR - yp * sR) >> 14);
    const sy = CYQ + ((xp * sR + yp * cR) >> 14);
    // a quick flash and a slower fade
    const f = age < 80 ? ((age * 256) / 80) | 0 : (((st.klife[e] - age) * 256) / (st.klife[e] - 80)) | 0;
    kx8.push(sx, sy, (st.kamp[e] * f) >> 8);
  }
  const nk = kx8.length / 3;
  const mvis = st.mvis;
  const msx = st.msx;
  const msy = st.msy;
  const mrad = st.mrad;
  const mel = st.mel;
  const mtx = st.mtx;
  const mty = st.mty;
  const mbox = (mrad * mel) >> 8;
  const npf = st.npf;
  const far = buildRadial(st);
  // the rows anything can light: the planet with its sparks, the debris, the moon and the puffs
  let ylo = CYQ - R - 64;
  let yhi = CYQ + R + 64;
  if (far > 0) {
    if (CYQ - far < ylo) ylo = CYQ - far;
    if (CYQ + far > yhi) yhi = CYQ + far;
  }
  if (mvis) {
    if (msy - mbox - 24 < ylo) ylo = msy - mbox - 24;
    if (msy + mbox + 24 > yhi) yhi = msy + mbox + 24;
  }
  for (let k = 0; k < npf; k++) {
    if (st.pfy[k] - 160 < ylo) ylo = st.pfy[k] - 160;
    if (st.pfy[k] + 160 > yhi) yhi = st.pfy[k] + 160;
  }
  // the debris on the screen is an ellipse; along a row it spans pc +- hw (sixteenths of an LED), found
  // with a wider reach so the rounding of xp and v can never put a lit LED outside it
  const fr2 = far > RMAX ? RMAX * RMAX : far * far;
  const ec = cR / 16384;
  const es = sR / 16384;
  const ek = invSE / 4096;
  const eA = es * es + ek * ek * ec * ec;
  const en = (ec * ec + es * es) * (ec * ec + es * es) * ek * ek;
  const eF = far + 24 + 2 * ek;
  const eP = (ec * es * (ek * ek - 1)) / eA;
  for (let y = 0; y < H; y++) {
    if (y * 16 + 8 <= ylo || y * 16 + 8 >= yhi) continue;
    const sy = y * 16 + 8 - CYQ;
    const mrow = mvis && (y * 16 + 8 - msy) * (y * 16 + 8 - msy) < (mbox + 24) * (mbox + 24);
    // the sparks and puffs that reach this row
    let kmask = 0;
    for (let k = 0; k < nk; k++) {
      const dy = y * 16 + 8 - kx8[3 * k + 1];
      if (dy > -48 && dy < 48) kmask |= 1 << k;
    }
    let pmask = 0;
    for (let k = 0; k < npf; k++) {
      const dy = y * 16 + 8 - st.pfy[k];
      if (dy > -160 && dy < 160) pmask |= 1 << k;
    }
    // the columns anything can light on this row
    let lo = 1 << 20;
    let hi = -(1 << 20);
    if (far > 0) {
      const d4 = eF * eF * eA - sy * sy * en;
      if (d4 > 0) {
        const hw = isqrt(Math.floor(d4 / (eA * eA))) + 1;
        const pc = Math.floor(-sy * eP);
        lo = pc - hw;
        hi = pc + hw;
      }
    }
    if (sy * sy < R2) {
      const hd = isqrt(R2 - sy * sy) + 1;
      if (-hd < lo) lo = -hd;
      if (hd > hi) hi = hd;
    }
    for (let k = 0; k < nk; k++) {
      if (!((kmask >> k) & 1)) continue;
      if (kx8[3 * k] - CXQ - 48 < lo) lo = kx8[3 * k] - CXQ - 48;
      if (kx8[3 * k] - CXQ + 48 > hi) hi = kx8[3 * k] - CXQ + 48;
    }
    for (let k = 0; k < npf; k++) {
      if (!((pmask >> k) & 1)) continue;
      if (st.pfx[k] - CXQ - 160 < lo) lo = st.pfx[k] - CXQ - 160;
      if (st.pfx[k] - CXQ + 160 > hi) hi = st.pfx[k] - CXQ + 160;
    }
    if (mrow) {
      if (msx - CXQ - mbox - 24 < lo) lo = msx - CXQ - mbox - 24;
      if (msx - CXQ + mbox + 24 > hi) hi = msx - CXQ + mbox + 24;
    }
    if (hi < lo) continue;
    let xa = ((lo + CXQ - 8) >> 4) - 1;
    let xb = ((hi + CXQ - 8) >> 4) + 2;
    if (xa < 0) xa = 0;
    if (xb > W) xb = W;
    for (let x = xa; x < xb; x++) {
      const sx = x * 16 + 8 - CXQ;
      const xp = (sx * cR + sy * sR) >> 14;
      const yp = (sy * cR - sx * sR) >> 14;
      const d2 = sx * sx + sy * sy;
      const inDisk = d2 < R2;
      let r = 0;
      let g = 0;
      let bl = 0;
      // the rings
      let ringR = 0;
      let ringG = 0;
      let ringB = 0;
      let tv = 0;
      const u = yp;
      const v = (xp * invSE) >> 12;
      if (!(inDisk && v < 0) && v > -RMAX && v < RMAX) {
        const rr2 = u * u + v * v;
        if (rr2 < fr2 && rr2 > R2) {
          const ri = SQ[rr2 >> 8] - R;
          let bb = 0;
          let cr = 0;
          let cg = 0;
          let cb = 0;
          if (RRS[ri + 1] > RRS[ri]) {
            const ti = tauAt(st, ri, atan2q(v >> 1, u >> 1) << 6);
            if (ti > 0) {
              let xx = (ti * kx) >> 10;
              if (xx > 1023) xx = 1023;
              bb = OMX[xx];
              const qd = Math.floor((DU * 256) / ti);
              const qi = 256 - qd;
              cr = (qi * st.icr + qd * st.dcr) >> 8;
              cg = (qi * st.icg + qd * st.dcg) >> 8;
              cb = (qi * st.icb + qd * st.dcb) >> 8;
              if (inDisk) {
                let xt = (ti * imu) >> 10;
                if (xt > 1023) xt = 1023;
                tv = 256 - EXT[xt];
              }
            }
          } else if (FTI[ri] > 0) {
            bb = FBB[ri];
            cr = FCR[ri];
            cg = FCG[ri];
            cb = FCB[ri];
            if (inDisk) tv = FTV[ri];
          }
          if (bb > 0) {
            // the planet's shadow
            const dot = (u * Lu + v * Lv) >> 14;
            if (dot < 0) {
              const perp = rr2 - dot * dot;
              if (perp < R2) bb = 0;
              else if (perp < R2 + 5760) bb = (bb * (((perp - R2) * 256) / 5760 | 0)) >> 8;
            }
            ringR = (bb * cr) >> 8;
            ringG = (bb * cg) >> 8;
            ringB = (bb * cb) >> 8;
          }
        }
      }
      if (inDisk) {
        const z = ZT[d2 >> 4];
        const pu = yp;
        const pv = (xp * sE + z * cE) >> 14;
        const pn = (z * sE - xp * cE) >> 14;
        const nl = (pu * Lu + pv * Lv + pn * Ln) >> 14; // n.L times R
        let pr = 0;
        let pg = 0;
        let pb = 0;
        let lit = nl + 10;
        if (lit > 0) {
          // the shadow of the rings: follow the sunbeam from here to the ring plane
          let tr = 256;
          if (pn < 0) {
            const qu = pu - ((pn * ku) >> 12);
            const qv = pv - ((pn * kvv) >> 12);
            if (qu > -RMAX && qu < RMAX && qv > -RMAX && qv < RMAX) {
              const q2 = qu * qu + qv * qv;
              if (q2 < RMAX * RMAX && q2 > R2) {
                const qi = SQ[q2 >> 8] - R;
                const ts = RRS[qi + 1] > RRS[qi] ? tauAt(st, qi, atan2q(qv >> 1, qu >> 1) << 6) : FTI[qi];
                if (ts > 0) {
                  let xs = (ts * imu0) >> 10;
                  if (xs > 1023) xs = 1023;
                  tr = EXT[xs];
                }
              }
            }
          }
          // the ground
          const az = atan2q(pv, pu);
          const lon = (az + (spin >> 6)) & 1023;
          let qa = (pn * 256) / R | 0;
          qa = qa < -256 ? -256 : qa > 256 ? 256 : qa;
          const row = ASN[qa + 256];
          const al = TEX[row * 128 + (lon >> 3)];
          let gr = GR[al];
          let gg = GG[al];
          let gb = GB[al];
          // the clouds, racing ahead of the ground
          const cv = CLD[row * 128 + (((az + (cspin >> 6)) & 1023) >> 3)];
          if (cv > 0) {
            gr += ((240 - gr) * cv) >> 8;
            gg += ((242 - gg) * cv) >> 8;
            gb += ((246 - gb) * cv) >> 8;
          }
          let lv = (lit * 300) / (R + 10) | 0;
          if (lv > 256) lv = 256;
          lv = (lv * tr) >> 8;
          pr = (gr * lv) >> 8;
          pg = (gg * lv) >> 8;
          pb = (gb * lv) >> 8;
          // thin air at the limb on the day side
          const lim = 256 - ((z * 256) / R | 0);
          const hz = (((lim * lim) >> 8) * lv) >> 8;
          pr += (hz * 40) >> 8;
          pg += (hz * 90) >> 8;
          pb += (hz * 170) >> 8;
        }
        r = ((pr * (256 - tv)) >> 8) + ringR;
        g = ((pg * (256 - tv)) >> 8) + ringG;
        bl = ((pb * (256 - tv)) >> 8) + ringB;
      } else {
        r = ringR;
        g = ringG;
        bl = ringB;
      }
      // the sparks of ring rain
      for (let k = 0; kmask >> k; k++) {
        if (!((kmask >> k) & 1)) continue;
        const dx = x * 16 + 8 - kx8[3 * k];
        if (dx <= -48 || dx >= 48) continue;
        const dy = y * 16 + 8 - kx8[3 * k + 1];
        if (dy <= -48 || dy >= 48) continue;
        const qq = (dx * dx + dy * dy) >> 4;
        if (qq >= 160) continue;
        const lv = (MG[qq] * kx8[3 * k + 2]) >> 8;
        r += lv;
        g += (lv * 200) >> 8;
        bl += (lv * 120) >> 8;
      }
      // the dust puff of a fresh break
      for (let k = 0; pmask >> k; k++) {
        if (!((pmask >> k) & 1)) continue;
        const dx = x * 16 + 8 - st.pfx[k];
        if (dx <= -160 || dx >= 160) continue;
        const dy = y * 16 + 8 - st.pfy[k];
        if (dy <= -160 || dy >= 160) continue;
        if (inDisk && st.pfd[k] < 0) continue;
        let qq = ((dx * dx + dy * dy) * st.pfi[k]) >> 16;
        qq = qq * 2;
        if (qq >= 1023) continue;
        const lv = (EXT[qq] * st.pfa[k]) >> 8;
        r += lv;
        g += (lv * 196) >> 8;
        bl += (lv * 132) >> 8;
      }
      // the moon
      if (mrow) {
        const dx = x * 16 + 8 - msx;
        const dy = y * 16 + 8 - msy;
        const al = (dx * mtx + dy * mty) >> 14;
        const ac = (dy * mtx - dx * mty) >> 14;
        const ae = (al * 256) / mel | 0;
        const q = ae * ae + ac * ac;
        const m2 = mrad * mrad;
        if (q < m2 && !(inDisk && st.mdep < 0)) {
          const mz = isqrt(m2 - q);
          // the moon's surface: n.L with n in screen space; L on the screen from the ring frame
          const lxs = ((Lv * sE - Ln * cE) >> 14);
          const lys = Lu;
          const lzs = (Lv * cE + Ln * sE) >> 14;
          const lx = (lxs * cR - lys * sR) >> 14;
          const ly = (lxs * sR + lys * cR) >> 14;
          let ml = ((dx * lx + dy * ly + mz * lzs) >> 14) * 256 / mrad | 0;
          if (ml < 0) ml = 0;
          if (ml > 256) ml = 256;
          ml = (((ml * st.mlit) >> 8) * st.mfade) >> 8;
          const edge = m2 - q < 2 * mrad * 8 ? ((m2 - q) * 256) / (2 * mrad * 8) | 0 : 256;
          const cov = (edge * st.mfade) >> 8;
          r = ((r * (256 - cov)) >> 8) + ((ml * 210) >> 8);
          g = ((g * (256 - cov)) >> 8) + ((ml * 224) >> 8);
          bl = ((bl * (256 - cov)) >> 8) + ((ml * 236) >> 8);
        }
      }
      if (r > 0 || g > 0 || bl > 0) display.setPixel(x, y, r > 255 ? 255 : r, g > 255 ? 255 : g, bl > 255 ? 255 : bl);
    }
  }
}
