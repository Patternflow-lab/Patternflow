// ===== Patternflow pattern =====
// Title:   Night Fleet
// Family:  lightshow
// Idea:    A fleet of lit drones lifts off a dark field and flies, figure after figure, through a night sky, each figure a rotating point set (concentric rings, a helix, a sphere of latitude and longitude dots, a wave ribbon, a superformula flower, a galaxy of arms, a sheet that folds) whose parameters are drawn afresh every time, with the old and new sets paired in sorted order so no two flight paths tangle, the departures spread out by a relay and each drone flying a gently bowed, eased arc to its place, where the fleet hovers, turns and breathes until a spare replaces a failing drone and the next figure is called.
// Author:  patternflow-lab
// Date:    2026-12-04
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: drone light shows, a fleet of small lit quadcopters flying choreographed figures in the night sky (since the 2010s, year from memory); the flight model, the figures and the drawing original, pattern round 343
// Round:   343
// ===============================
// @matrix 64x128
// @knobs Figure=1..7, Fleet=0.5..4.2, Relay=0..1, Streak=0..1
//
// Knob 1: Figure. Which figure the fleet makes, an integer from 1 to 7 (rounded): 1 a sphere of latitude and longitude dots, 2 two to five concentric rings (fewer with a small fleet), 3 a single, double or triple helix, 4 a superformula flower of one to three layers, 5 a wave ribbon of three to five strands, 6 a galaxy of two to four arms, 7 a sheet of dots that folds. It opens at 1. Turn it and a quarter second later the whole fleet flies to a new figure of that kind; the figures after that are drawn at random, never the same twice running.
// Knob 2: Fleet. How many drones fly, 0.5 to 4.2 times 48 in steps of 8: 24 at 0.5, 96 at the opening 2, 200 at 4.2. Few drones make a constellation of far-apart dots, many fuse into a line of light. Turn it and the fleet flies to a new figure of the same kind: new drones rise from the ground, extra ones go down and out.
// Knob 3: Relay. How the departures are spread, 0 to 1. At 0 every drone leaves at once, the fleet bursts from one figure into the next; up to 0.33 they leave top to bottom, from 0.33 to 0.67 from the middle outward in a ripple, from 0.67 up in a spiral order, and the spread itself grows from nothing at 0 to 3.2 s at 1, so the waiting drones hang in place and peel away. It opens at 0, and the first lift-off from the field is spread over a further 0.9 s whatever the knob says.
// Knob 4: Streak. The long-exposure tail, 0 to 1. At 0 each drone is a bare dot; at the opening 0.06 it trails about 0.2 s of its path (4 samples), 0.25 gives 9 samples, 0.5 gives 13 and 1 gives the full 18, 0.8 s of its flight as a streak of light.
//
// The picture. A deep indigo night with a low violet horizon and a black field below it. Every drone is a warm lamp, a 2 by 2 LED core with a soft one LED halo, drawn at a quarter of a LED. Each figure has its own mood, warm white at the start, then gold, rose, ice blue, lilac and mint, in two shades along the figure, and the colours of the old figure blend into the new one as the drones fly.
//
// The fleet. A figure is a table of up to 200 points in a local frame, turned by three angles (a spin, a nod and a lean) with a weak perspective, breathing a few per cent, and twisted about its axis by a weight each point carries, so the rings of one figure turn against each other, the lines of latitude of a sphere shear, a helix tightens and loosens, a sheet folds. A flight takes the drone from where it was frozen, eased, along a bowed arc to where its point is now, because the figure keeps turning while it flies. Adjacent drones in the pairing bow opposite ways. Between flights the fleet hovers 3 to 6.4 s with a sway of a third of a LED; now and then one drone flickers out, falls, and a spare from the field rises to its place.
//
// The pairing. The drones to use and the new figure's points are each sorted by the same 16-bit key (height and then side, or angle and then distance, or side and then height, chosen at random) with two stable counting passes, and the i-th drone gets the i-th point, so the paths run side by side and do not cross. When the fleet is bigger or smaller the drones that stay are chosen evenly down the sorted order.
//
// The device twin, night-fleet.h, draws the same frames: everything is integer arithmetic on tables built at load (a sine, an easing, the blob and the trail kernels at a quarter of a LED, the superformula curves cut into equal arc lengths), the clocks count microseconds, every drone's own luck is a hash of its number and a seed, and every random number is one 32-bit draw, so a .h that draws esp_random() where this draws Math.random() matches it frame for frame.

const W = 64;
const H = 128;
const NMAX = 200;
const HIST = 20; // trail samples kept
const LMAX = 18; // longest trail, in samples
const NEAR = 3; // how many samples of it are drawn as a full blob
const SAMPLE_US = 45000;
const HOVER_MIN = 3100000;
const HOVER_SPAN = 3300000;

// sine in Q14, 1024 steps a turn
const SIN = new Int16Array(1024);
for (let i = 0; i < 1024; i++) SIN[i] = Math.round(Math.sin((i * 2 * Math.PI) / 1024) * 16384);
// smoothstep in Q8, and the bow of an arc, sin(pi e) in Q8
const EASE = new Int16Array(257);
const BUMP = new Int16Array(257);
for (let i = 0; i <= 256; i++) {
  EASE[i] = (i * i * (768 - 2 * i)) >> 16;
  BUMP[i] = SIN[(i * 2) & 1023] >> 6;
}

// the trail length for a Streak of s/1024: the longest L whose threshold ((2L-1)/36)^2 is not above it
const TRAIL_AT = new Int16Array(LMAX + 1);
for (let l = 1; l <= LMAX; l++) TRAIL_AT[l] = (((2 * l - 1) * (2 * l - 1) * 1024) / 1296) | 0;

function isqrt(v) {
  let r = 0;
  let b = 1 << 30;
  while (b > v) b >>= 2;
  while (b) {
    if (v >= r + b) {
      v -= r + b;
      r = (r >> 1) + b;
    } else r >>= 1;
    b >>= 2;
  }
  return r;
}

// the angle of (dx, dy) in 1024 steps a turn, by the share of the L1 norm
function pang(dx, dy) {
  const ax = dx < 0 ? -dx : dx;
  const ay = dy < 0 ? -dy : dy;
  const s = ax + ay;
  if (s === 0) return 0;
  const p = ((ay * 256) / s) | 0;
  if (dy >= 0) return dx >= 0 ? p : 512 - p;
  return dx < 0 ? 512 + p : (1024 - p) & 1023;
}

function mix(x) {
  x = Math.imul(x ^ (x >>> 16), 0x7feb352d);
  x = Math.imul(x ^ (x >>> 15), 0x846ca68b);
  return (x ^ (x >>> 16)) >>> 0;
}

// the drone, a blob 5 by 5 LED: weight 0..255 by the distance in 1/32 LED, 2 by 2 core at full, a halo out to 2.4 LED
function blobW(d2) {
  const dq = isqrt(d2 * 16);
  if (dq <= 22) return 255;
  if (dq <= 42) return 255 - (((dq - 22) * 115) / 20 | 0);
  if (dq < 77) {
    const t = 77 - dq;
    return ((140 * t * t) / 1225) | 0;
  }
  return 0;
}
// the trail, a blob 3 by 3 LED out to 1.5 LED
function trailW(d2) {
  const dq = isqrt(d2 * 16);
  if (dq >= 48) return 0;
  const t = 48 - dq;
  return ((255 * t * t) / 2304) | 0;
}
// both at 16 quarter-LED offsets: sub-position (sx, sy), then the pixels around the one the drone is in
const BK = new Uint8Array(16 * 25);
const TK = new Uint8Array(16 * 9);
for (let sy = 0; sy < 4; sy++)
  for (let sx = 0; sx < 4; sx++) {
    for (let dy = -2; dy <= 2; dy++)
      for (let dx = -2; dx <= 2; dx++) {
        const ex = 8 * dx + 3 - 2 * sx;
        const ey = 8 * dy + 3 - 2 * sy;
        BK[(sy * 4 + sx) * 25 + (dy + 2) * 5 + dx + 2] = blobW(ex * ex + ey * ey);
        if (dx >= -1 && dx <= 1 && dy >= -1 && dy <= 1) TK[(sy * 4 + sx) * 9 + (dy + 1) * 3 + dx + 1] = trailW(ex * ex + ey * ey);
      }
  }

// the moods: two RGB shades along a figure
const MOOD = [
  255, 205, 140, 255, 238, 205, // warm white
  255, 168, 52, 255, 226, 132, // gold
  255, 98, 142, 255, 178, 204, // rose
  112, 184, 255, 222, 246, 255, // ice
  152, 112, 255, 216, 188, 255, // lilac
  72, 228, 170, 192, 255, 226, // mint
];

// the sky: a deep indigo, lighter and more violet towards a low horizon, and a black field under it
const BG = new Uint8Array(H * 3);
for (let y = 0; y < H; y++) {
  let r, g, b;
  if (y >= 118) {
    r = 2; g = 2; b = 7;
  } else if (y < 72) {
    r = 2 + ((4 * y) / 72 | 0); g = 3 + ((6 * y) / 72 | 0); b = 11 + ((15 * y) / 72 | 0);
  } else {
    const u = y - 72;
    r = 6 + ((13 * u) / 45 | 0); g = 9 + ((9 * u) / 45 | 0); b = 26 + ((22 * u) / 45 | 0);
  }
  BG[y * 3] = r; BG[y * 3 + 1] = g; BG[y * 3 + 2] = b;
}

// the superformula curves, cut into 256 steps of equal arc length: m petals, n1, n2 = n3, in Q12 with the longest radius 4096
const SFM = [5, 6, 8, 7, 5, 9, 6, 7];
const SFN1 = [0.7, 0.7, 0.7, 0.4, 0.5, 0.7, 0.4, 2];
const SFN2 = [3, 3, 3, 1.5, 1.2, 3, 1.5, 4];
const SFX = new Int16Array(8 * 256);
const SFY = new Int16Array(8 * 256);
{
  const rx = new Int16Array(1024);
  const ry = new Int16Array(1024);
  const cum = new Int32Array(1025);
  for (let s = 0; s < 8; s++) {
    let rmax = 0;
    const rs = [];
    for (let i = 0; i < 1024; i++) {
      const th = (i * 2 * Math.PI) / 1024;
      const a = Math.abs(Math.cos((SFM[s] * th) / 4));
      const b = Math.abs(Math.sin((SFM[s] * th) / 4));
      const r = Math.pow(Math.pow(a, SFN2[s]) + Math.pow(b, SFN2[s]), -1 / SFN1[s]);
      rs.push(r);
      if (r > rmax) rmax = r;
    }
    for (let i = 0; i < 1024; i++) {
      const r = (rs[i] * 4096) / rmax;
      rx[i] = Math.round((r * SIN[(i + 256) & 1023]) / 16384);
      ry[i] = Math.round((r * SIN[i]) / 16384);
    }
    cum[0] = 0;
    for (let i = 0; i < 1024; i++) {
      const j = (i + 1) & 1023;
      cum[i + 1] = cum[i] + Math.abs(rx[j] - rx[i]) + Math.abs(ry[j] - ry[i]);
    }
    const tot = cum[1024];
    let i = 0;
    for (let q = 0; q < 256; q++) {
      const target = ((tot * q) / 256) | 0;
      while (i < 1023 && cum[i + 1] <= target) i++;
      SFX[s * 256 + q] = rx[i];
      SFY[s * 256 + q] = ry[i];
    }
  }
}

// one 32-bit random draw; the twin's esp_random()
const rnd32 = () => Math.floor(Math.random() * 4294967296);
const rr = (lo, hi) => lo + ((rnd32() >>> 8) % (hi - lo + 1));

const cnt256 = new Int32Array(256);
const tmpS = new Int16Array(NMAX);
// the indices 0..n-1 in ascending order of a 16-bit key, equal keys in index order
function sortIdx(keys, n, out) {
  cnt256.fill(0);
  for (let i = 0; i < n; i++) cnt256[keys[i] & 255]++;
  let s = 0;
  for (let b = 0; b < 256; b++) {
    const c = cnt256[b];
    cnt256[b] = s;
    s += c;
  }
  for (let i = 0; i < n; i++) tmpS[cnt256[keys[i] & 255]++] = i;
  cnt256.fill(0);
  for (let i = 0; i < n; i++) cnt256[(keys[i] >> 8) & 255]++;
  s = 0;
  for (let b = 0; b < 256; b++) {
    const c = cnt256[b];
    cnt256[b] = s;
    s += c;
  }
  for (let j = 0; j < n; j++) {
    const i = tmpS[j];
    out[cnt256[(keys[i] >> 8) & 255]++] = i;
  }
}

// n shared out among k weights, the largest remainders taking the extras
const remA = new Int32Array(16);
function apportion(w, k, n, out) {
  let tot = 0;
  for (let j = 0; j < k; j++) tot += w[j];
  let got = 0;
  for (let j = 0; j < k; j++) {
    const raw = n * w[j];
    out[j] = (raw / tot) | 0;
    remA[j] = raw - out[j] * tot;
    got += out[j];
  }
  while (got < n) {
    let best = 0;
    for (let j = 1; j < k; j++) if (remA[j] > remA[best]) best = j;
    out[best]++;
    remA[best] = -1;
    got++;
  }
}

function newState() {
  return {
    ready: false, kind: 0, m: 0, n: 96, mood: 5, first: true,
    legOn: false, hover: 0, evt: 0, seed: 0,
    knobFig: 0, knobN: 0, seenFig: 0, seenN: 0, pend: 0, relay: 0,
    slot: new Int16Array(NMAX), fl: new Int32Array(NMAX), dur: new Int32Array(NMAX), arc: new Int8Array(NMAX), fail: new Uint8Array(NMAX),
    sx: new Int32Array(NMAX), sy: new Int32Array(NMAX), sl: new Int16Array(NMAX),
    sr: new Uint8Array(NMAX), sg: new Uint8Array(NMAX), sb: new Uint8Array(NMAX),
    X: new Int32Array(NMAX), Y: new Int32Array(NMAX), L: new Int16Array(NMAX),
    cr: new Uint8Array(NMAX), cg: new Uint8Array(NMAX), cb: new Uint8Array(NMAX),
    hx: new Uint16Array(NMAX), hy: new Uint16Array(NMAX),
    // the figure's points: local Q6 coordinates, twist weight, wave phase, colour index
    PX: new Int16Array(NMAX), PY: new Int16Array(NMAX), PZ: new Int16Array(NMAX),
    PG: new Int8Array(NMAX), PW: new Uint16Array(NMAX), PC: new Uint8Array(NMAX),
    pal: new Int16Array(6),
    M: new Int32Array(9),
    cx: 8192, cy: 16384, breath: 256, twNow: 0, wNow: 0, waveAmp: 0,
    y0: 0, yPh: 0, yRate: 0, yAmp: 0, yK: 0, yOs: 0,
    t0: 0, tAmp: 0, tK: 0, tOs: 0,
    r0: 0, rRate: 0, rPh: 0,
    twMode: 0, twRate: 0, twLin: 0, twAmp: 0, twK: 0, twOs: 0,
    wK: 0, wPh: 0, bA: 0, bK: 0, bPh: 0,
    swX: 0, swY: 0, tickAcc: 0, hp: 0, trailL: 0,
    hxs: new Int16Array(HIST * NMAX), hys: new Int16Array(HIST * NMAX),
    acc: new Uint8Array(W * H * 3),
    // scratch for pairing
    kP: new Int32Array(NMAX), kD: new Int32Array(NMAX), ordP: new Int16Array(NMAX), ordD: new Int16Array(NMAX),
    air: new Int16Array(NMAX), gnd: new Int16Array(NMAX), sel: new Int16Array(NMAX), mv: new Int16Array(NMAX),
    newSlot: new Int16Array(NMAX), wt: new Int32Array(16), ct: new Int32Array(16),
  };
}

function motionReset(st) {
  st.y0 = 0; st.yRate = 0; st.yAmp = 0; st.yK = 0;
  st.t0 = 0; st.tAmp = 0; st.tK = 0;
  st.r0 = 0; st.rRate = 0;
  st.twMode = 0; st.twRate = 0; st.twAmp = 0; st.twK = 0; st.twLin = 0;
  st.waveAmp = 0; st.wK = 0;
  st.bA = 12; st.bK = 600;
}

function put(st, k, x, y, z, g, w, c) {
  st.PX[k] = x; st.PY[k] = y; st.PZ[k] = z; st.PG[k] = g; st.PW[k] = w; st.PC[k] = c;
}

const cosq = (a) => SIN[(a + 256) & 1023];
const sinq = (a) => SIN[a & 1023];

// 1: a sphere of latitude and longitude dots
function genOrb(st, m) {
  const R = 1560;
  let L = isqrt(((m * 785) / 1000) | 0);
  L = L < 3 ? 3 : L > 12 ? 12 : L;
  for (let j = 0; j < L; j++) st.wt[j] = 200 + cosq((((2 * j + 1) * 256) / L | 0) - 256);
  apportion(st.wt, L, m, st.ct);
  const a0 = rnd32() >>> 22;
  let k = 0;
  for (let j = 0; j < L; j++) {
    const phi = (((2 * j + 1) * 256) / L | 0) - 256;
    const y = (R * sinq(phi)) >> 14;
    const r = (R * cosq(phi)) >> 14;
    const mj = st.ct[j];
    const g = (((2 * j + 1 - L) * 110) / L) | 0;
    const c = ((j * 255) / (L - 1)) | 0;
    for (let t = 0; t < mj; t++) {
      const a = (a0 + ((j & 1) ? ((512 / mj) | 0) : 0) + (((t * 1024) / mj) | 0)) & 1023;
      put(st, k++, (r * cosq(a)) >> 14, y, (r * sinq(a)) >> 14, g, 0, c);
    }
  }
  const sg = rnd32() >>> 31 ? -1 : 1;
  st.yRate = sg * rr(170, 300);
  st.t0 = rr(-100, 100);
  st.tAmp = rr(12, 36);
  st.tK = rr(250, 450);
  st.r0 = rr(0, 1023);
  st.twMode = 1;
  st.twRate = (rnd32() >>> 31 ? -1 : 1) * rr(2, 4);
  st.cy = 16384 + rr(-16, 16) * 256;
}

// 2: three to six concentric rings, turning against each other, flat or stacked into a cone
function genRings(st, m) {
  const cap = m < 40 ? 2 : m < 85 ? 3 : m < 141 ? 4 : 5;
  const R = cap - (rr(0, 2) === 0 && cap > 2 ? 1 : 0);
  const dy = rr(-3, 3) * 64;
  const a0 = rnd32() >>> 22;
  const sg = rnd32() >>> 31 ? -1 : 1;
  for (let j = 0; j < R; j++) st.wt[j] = 384 + ((1344 * j) / (R - 1) | 0);
  apportion(st.wt, R, m, st.ct);
  let k = 0;
  for (let j = 0; j < R; j++) {
    const h = mix(st.seed + j * 77);
    const r = st.wt[j] + ((h & 63) - 32);
    const y = ((2 * j - (R - 1)) * dy) >> 1;
    const mj = st.ct[j];
    let g = (((j & 1) ? 1 : -1) * sg * (50 + 16 * j));
    g = g > 127 ? 127 : g < -127 ? -127 : g;
    const c = ((j * 255) / (R - 1)) | 0;
    const ao = (h >>> 8) & 1023;
    for (let t = 0; t < mj; t++) {
      const a = (a0 + ao + (((t * 1024) / mj) | 0)) & 1023;
      put(st, k++, (r * cosq(a)) >> 14, y, (r * sinq(a)) >> 14, g, 0, c);
    }
  }
  st.t0 = rr(165, 235);
  st.tAmp = rr(14, 34);
  st.tK = rr(250, 450);
  st.r0 = rr(0, 1023);
  st.yAmp = rr(50, 110);
  st.yK = rr(300, 520);
  st.twMode = 1;
  st.twRate = (rnd32() >>> 31 ? -1 : 1) * rr(2, 4);
  st.cy = 16384 + rr(-16, 16) * 256;
}

// 3: a helix, double helix or triple helix standing upright, its pitch breathing
function genHelix(st, m) {
  const pick = rr(0, 9);
  const S = pick < 2 ? 1 : pick < 7 ? 2 : 3;
  const r0 = rr(11, 17) * 64;
  const taper = rr(-100, 100);
  const turns = rr(190, 330);
  const a0 = rnd32() >>> 22;
  const H0 = 2900;
  for (let s = 0; s < S; s++) st.wt[s] = 1000;
  apportion(st.wt, S, m, st.ct);
  let k = 0;
  for (let s = 0; s < S; s++) {
    const ms = st.ct[s];
    for (let t = 0; t < ms; t++) {
      const u = ((2 * t + 1) * 256 / (2 * ms)) | 0; // 0..255
      const y = -H0 + (((2 * H0) * u) >> 8);
      const r = r0 + ((r0 * taper * (u - 128)) >> 15);
      const a = (a0 + ((s * 1024 / S) | 0) + ((u * turns) / 25 | 0)) & 1023;
      const c = S === 1 ? u : ((s * 255) / (S - 1) | 0);
      put(st, k++, (r * cosq(a)) >> 14, y, (r * sinq(a)) >> 14, ((y * 127) / H0) | 0, 0, c);
    }
  }
  st.yRate = (rnd32() >>> 31 ? -1 : 1) * rr(150, 280);
  st.t0 = rr(-40, 40);
  st.tAmp = rr(16, 40);
  st.tK = rr(250, 450);
  st.r0 = rr(-50, 50);
  st.twMode = 2;
  st.twAmp = rr(70, 150);
  st.twK = rr(360, 640);
  st.cy = 16384;
}

// 4: a superformula flower of one to three layers, the layers turning against each other
function genBloom(st, m) {
  let Ly = rr(1, 3);
  if (m < 30) Ly = 1;
  else if (m < 60 && Ly > 2) Ly = 2;
  const shape = rr(0, 7);
  const petals = SFM[shape];
  const SC = [256, 160, 88];
  for (let l = 0; l < Ly; l++) st.wt[l] = SC[l];
  apportion(st.wt, Ly, m, st.ct);
  const ph = rr(0, 255);
  const sg = rnd32() >>> 31 ? -1 : 1;
  let k = 0;
  for (let l = 0; l < Ly; l++) {
    const ml = st.ct[l];
    const R = (1700 * SC[l]) >> 8;
    const rot = ((l * 512) / petals) | 0;
    const y = (l - ((Ly - 1) >> 1)) * 130;
    const g = Ly === 1 ? 0 : (l === 0 ? 0 : ((l & 1) ? 1 : -1) * sg * 70);
    const c = ((l * 255) / (Ly > 1 ? Ly - 1 : 1)) | 0;
    for (let t = 0; t < ml; t++) {
      const q = (ph + ((t * 256) / ml | 0)) & 255;
      const fx = (SFX[shape * 256 + q] * R) >> 12;
      const fy = (SFY[shape * 256 + q] * R) >> 12;
      const cs = cosq(rot), sn = sinq(rot);
      put(st, k++, (fx * cs - fy * sn) >> 14, y, (fx * sn + fy * cs) >> 14, g, 0, c);
    }
  }
  st.t0 = rr(235, 256);
  st.tAmp = rr(20, 40);
  st.tK = rr(250, 450);
  st.r0 = rr(0, 1023);
  st.yAmp = rr(30, 70);
  st.yK = rr(300, 520);
  st.twMode = 1;
  st.twRate = (rnd32() >>> 31 ? -1 : 1) * rr(2, 4);
  st.cy = 16384 + rr(-12, 12) * 256;
}

// 5: three to six strands of a wave ribbon, the wave running along it
function genRibbon(st, m) {
  const R = rr(3, 5);
  const sp = rr(8, 11) * 64;
  const zs = rr(-3, 3) * 64;
  const cyc = rr(120, 220);
  const rowPh = rr(40, 150);
  for (let j = 0; j < R; j++) st.wt[j] = 1000;
  apportion(st.wt, R, m, st.ct);
  const X = 1700;
  let k = 0;
  for (let j = 0; j < R; j++) {
    const mj = st.ct[j];
    const y = ((2 * j - (R - 1)) * sp) >> 1;
    const z = ((2 * j - (R - 1)) * zs) >> 1;
    const c = ((j * 255) / (R - 1)) | 0;
    for (let t = 0; t < mj; t++) {
      const x = -X + (((2 * t + 1) * X) / mj | 0);
      const w = ((((2 * t + 1) * cyc * 512) / (mj * 100)) | 0) + j * rowPh;
      put(st, k++, x, y, z, 0, w & 1023, c);
    }
  }
  st.waveAmp = rr(4, 7) * 64;
  st.wK = (rnd32() >>> 31 ? -1 : 1) * rr(1100, 2000);
  st.yAmp = rr(70, 120);
  st.yK = rr(220, 360);
  st.t0 = rr(-40, 40);
  st.tAmp = rr(20, 40);
  st.tK = rr(250, 450);
  st.r0 = rr(-60, 60);
  st.cy = 16384 + rr(-10, 10) * 256;
}

// 6: a galaxy of two to four arms round a bright core
function genGalaxy(st, m) {
  const A = rr(2, 4);
  const core = m / 12 < 3 ? 3 : (m / 12) | 0;
  const wind = ((A === 4 ? 3 : 4) * rr(520, 1000)) >> 2;
  const mA = m - core;
  for (let a = 0; a < A; a++) st.wt[a] = 1000;
  apportion(st.wt, A, mA, st.ct);
  let k = 0;
  for (let t = 0; t < core; t++) {
    const h = mix(st.seed + t * 31 + 5);
    const r = 40 + (h & 255);
    const a = (h >>> 12) & 1023;
    put(st, k++, (r * cosq(a)) >> 14, ((h >>> 22) & 63) - 32, (r * sinq(a)) >> 14, 110, 0, 0);
  }
  for (let a = 0; a < A; a++) {
    const ma = st.ct[a];
    for (let t = 0; t < ma; t++) {
      const h = mix(st.seed + (a * 211 + t) * 17 + 91);
      const tq = ((2 * t + 1) * 256 / (2 * ma)) | 0;
      const f = (115 * tq + ((141 * ((tq * tq) >> 8)))) >> 8;
      const r = 320 + (((1856 - 320) * f) >> 8) + ((h & 63) - 32);
      const ang = ((a * 1024 / A) | 0) + ((wind * tq) >> 8) + ((h >>> 8) & 15) - 8;
      put(st, k++, (r * cosq(ang)) >> 14, ((h >>> 16) & 63) - 32, (r * sinq(ang)) >> 14, ((256 - tq) * 110) >> 8, 0, tq);
    }
  }
  st.t0 = rr(150, 215);
  st.tAmp = rr(14, 30);
  st.tK = rr(250, 450);
  st.r0 = rr(0, 1023);
  st.yAmp = rr(30, 60);
  st.yK = rr(300, 520);
  st.twMode = 1;
  st.twRate = (rnd32() >>> 31 ? -1 : 1) * rr(2, 4);
  st.cy = 16384 + rr(-12, 12) * 256;
}

// 7: a sheet of dots that folds along a hinge, or curls
function genFold(st, m) {
  let cols = isqrt(((m * 6) / 10) | 0);
  cols = cols < 3 ? 3 : cols;
  const rows = ((m + cols - 1) / cols) | 0;
  const mode = rr(0, 2);
  const xs = rr(-8, 8) * 64;
  const X = 1650, Y = 2800;
  let k = 0;
  for (let r = 0; r < rows; r++) {
    const inRow = r < rows - 1 ? cols : m - (rows - 1) * cols;
    const y = Y - ((2 * Y * r) / (rows - 1) | 0);
    for (let c = 0; c < inRow; c++) {
      const x = -X + (((2 * X) * (2 * c + 1)) / (2 * inRow) | 0) - xs;
      let g;
      if (mode === 0) g = x < 0 ? 127 : 0;
      else if (mode === 1) g = x < 0 ? Math.min(127, ((-x * 127) / 1700) | 0) : 0;
      else g = Math.max(-127, Math.min(127, ((x * 127) / 1700) | 0));
      put(st, k++, x, y, 0, g, 0, ((c * 255) / (inRow > 1 ? inRow - 1 : 1)) | 0);
    }
  }
  st.twMode = 2;
  st.twAmp = rr(220, 330);
  st.twK = rr(450, 700);
  st.yAmp = rr(60, 130);
  st.yK = rr(200, 330);
  st.t0 = rr(-40, 40);
  st.tAmp = rr(20, 40);
  st.tK = rr(300, 500);
  st.r0 = rr(-60, 60);
  st.cy = 16384;
}

function genFigure(st, kind, n) {
  motionReset(st);
  st.kind = kind;
  st.m = n;
  st.mood = st.first ? 0 : (st.mood + 1 + ((rnd32() >>> 8) % 5)) % 6;
  for (let c = 0; c < 6; c++) st.pal[c] = MOOD[st.mood * 6 + c];
  st.cx = 8192 + rr(-1, 1) * 256;
  st.seed = rnd32();
  st.bK = 480 + ((st.seed >>> 24) % 200);
  switch (kind) {
    case 1: genOrb(st, n); break;
    case 2: genRings(st, n); break;
    case 3: genHelix(st, n); break;
    case 4: genBloom(st, n); break;
    case 5: genRibbon(st, n); break;
    case 6: genGalaxy(st, n); break;
    default: genFold(st, n);
  }
  const yp = rnd32();
  st.yPh = kind === 5 || kind === 7 ? 0 : yp;
  st.yOs = rnd32();
  st.tOs = rnd32();
  st.rPh = 0;
  st.twOs = rnd32();
  st.wPh = rnd32();
  st.bPh = rnd32();
}

// the pose of the figure now: the matrix, the twist, the wave and the breath
function pose(st) {
  const yaw = (st.y0 + (st.yPh >>> 22) + ((st.yAmp * SIN[st.yOs >>> 22]) >> 14)) & 1023;
  const tilt = (st.t0 + ((st.tAmp * SIN[st.tOs >>> 22]) >> 14)) & 1023;
  const roll = (st.r0 + (st.rPh >>> 22)) & 1023;
  const cy = cosq(yaw), sy = sinq(yaw);
  const cp = cosq(tilt), sp = sinq(tilt);
  const cr = cosq(roll), sr = sinq(roll);
  const a10 = (sp * sy) >> 14, a12 = -((sp * cy) >> 14);
  const a20 = -((cp * sy) >> 14), a22 = (cp * cy) >> 14;
  const M = st.M;
  M[0] = (cr * cy - sr * a10) >> 14;
  M[1] = (-sr * cp) >> 14;
  M[2] = (cr * sy - sr * a12) >> 14;
  M[3] = (sr * cy + cr * a10) >> 14;
  M[4] = (cr * cp) >> 14;
  M[5] = (sr * sy + cr * a12) >> 14;
  M[6] = a20;
  M[7] = sp;
  M[8] = a22;
  st.twNow = st.twMode === 1 ? st.twLin : st.twMode === 2 ? (st.twAmp * SIN[st.twOs >>> 22]) << 2 : 0;
  st.wNow = st.wPh >>> 22;
  st.breath = 256 + ((st.bA * SIN[st.bPh >>> 22]) >> 14);
}

let pX = 0, pY = 0, pL = 0;
// where figure point s is on the screen now (Q8), and how bright it is
function project(st, s) {
  let x = st.PX[s], y = st.PY[s], z = st.PZ[s];
  const g = st.PG[s];
  if (g !== 0 && st.twNow !== 0) {
    const a = (g * (st.twNow >> 8)) >> 15;
    const c = cosq(a), n = sinq(a);
    const nx = (x * c - z * n) >> 14;
    z = (x * n + z * c) >> 14;
    x = nx;
  }
  if (st.waveAmp !== 0) y += (st.waveAmp * SIN[(st.PW[s] + st.wNow) & 1023]) >> 14;
  const M = st.M;
  const rx = (M[0] * x + M[1] * y + M[2] * z) >> 14;
  const ry = (M[3] * x + M[4] * y + M[5] * z) >> 14;
  const rz = (M[6] * x + M[7] * y + M[8] * z) >> 14;
  let ps = 256 + ((rz * 273) >> 13);
  ps = (ps * st.breath) >> 8;
  pX = st.cx + ((rx * ps) >> 6);
  pY = st.cy - ((ry * ps) >> 6);
  const l = 190 + (rz >> 4);
  pL = l < 90 ? 90 : l > 256 ? 256 : l;
}

// the key a drone or a point is paired and ordered by, 16 bits
function keyOf(st, type, x, y) {
  let p, q;
  if (type === 0) {
    p = y >> 7; q = x >> 6;
  } else if (type === 1) {
    const dx = x - st.cx, dy = y - 16384;
    p = pang(dx, dy) >> 2;
    q = ((dx < 0 ? -dx : dx) + (dy < 0 ? -dy : dy)) >> 7;
  } else {
    p = x >> 6; q = y >> 7;
  }
  p = p < 0 ? 0 : p > 255 ? 255 : p;
  q = q < 0 ? 0 : q > 255 ? 255 : q;
  return (p << 8) | q;
}

// a leg: the fleet's drones are frozen where they are, a new figure is drawn, and every drone gets a point, a departure and a flight
function startLeg(st, kind, n) {
  for (let i = 0; i < NMAX; i++) {
    st.sx[i] = st.X[i]; st.sy[i] = st.Y[i]; st.sl[i] = st.L[i];
    st.sr[i] = st.cr[i]; st.sg[i] = st.cg[i]; st.sb[i] = st.cb[i];
    st.fail[i] = 0;
  }
  genFigure(st, kind, n);
  const keyType = (rnd32() >>> 8) % 3;
  const seed = rnd32();
  const first = st.first;
  const F = first ? 3300000 + ((rnd32() >>> 8) % 600000) : 1900000 + ((rnd32() >>> 8) % 700000);
  pose(st);
  for (let k = 0; k < n; k++) {
    project(st, k);
    st.kP[k] = keyOf(st, keyType, pX, pY);
  }
  // who flies: the drones in the air first, the rest from the ground
  let na = 0, ng = 0;
  for (let i = 0; i < NMAX; i++) {
    if (st.slot[i] >= 0) st.air[na++] = i;
    else st.gnd[ng++] = i;
  }
  let ns = 0;
  if (na >= n) {
    for (let j = 0; j < na; j++) st.kD[j] = keyOf(st, keyType, st.sx[st.air[j]], st.sy[st.air[j]]);
    sortIdx(st.kD, na, st.ordD);
    for (let j = 0; j < n; j++) st.sel[ns++] = st.air[st.ordD[((j * na) / n) | 0]];
  } else {
    for (let j = 0; j < na; j++) st.sel[ns++] = st.air[j];
    for (let j = 0; j < n - na; j++) st.sel[ns++] = st.gnd[j];
  }
  for (let j = 0; j < n; j++) st.kD[j] = keyOf(st, keyType, st.sx[st.sel[j]], st.sy[st.sel[j]]);
  sortIdx(st.kD, n, st.ordD);
  sortIdx(st.kP, n, st.ordP);
  for (let i = 0; i < NMAX; i++) st.newSlot[i] = -1;
  for (let j = 0; j < n; j++) st.newSlot[st.sel[st.ordD[j]]] = st.ordP[j];
  // who moves: those with a point now or in the air a moment ago
  let nm = 0;
  for (let i = 0; i < NMAX; i++) {
    if (st.slot[i] >= 0 || st.newSlot[i] >= 0) st.mv[nm++] = i;
  }
  // the order of departure, by the Relay's mode
  const mode = st.relay < 341 ? 0 : st.relay < 683 ? 1 : 2;
  const spread = st.relay * 3125;
  for (let j = 0; j < nm; j++) {
    const i = st.mv[j];
    const dx = st.sx[i] - 8192, dy = st.sy[i] - 16384;
    const dist = ((dx < 0 ? -dx : dx) + (dy < 0 ? -dy : dy)) >> 7;
    let key;
    if (mode === 0) key = st.sy[i] >> 7;
    else if (mode === 1) key = dist;
    else key = (pang(dx, dy) >> 2) + dist;
    st.kD[j] = mode === 2 ? key & 255 : key < 0 ? 0 : key > 255 ? 255 : key;
  }
  sortIdx(st.kD, nm, st.ordD);
  for (let i = 0; i < NMAX; i++) {
    st.slot[i] = st.newSlot[i];
    st.fl[i] = 1;
    st.dur[i] = 1;
  }
  for (let r = 0; r < nm; r++) {
    const i = st.mv[st.ordD[r]];
    const h = mix(seed + i * 40503);
    let dep = ((spread * r) / nm) | 0;
    if (first) dep += (h >>> 4) % 900000;
    st.dur[i] = (F * (210 + (h & 63))) >> 8;
    st.fl[i] = -dep;
    st.arc[i] = (r & 1 ? 1 : -1) * (22 + ((h >>> 8) & 31));
  }
  st.legOn = true;
  st.first = false;
}

// a drone's sample points for the trail, every SAMPLE_US
function sample(st) {
  st.hp = (st.hp + 1) % HIST;
  const o = st.hp * NMAX;
  for (let i = 0; i < NMAX; i++) {
    st.hxs[o + i] = st.X[i] >> 2;
    st.hys[o + i] = st.Y[i] >> 2;
  }
}

function placeAll(st) {
  const sw = st.swX >>> 22, sv = st.swY >>> 22;
  const p0r = st.pal[0], p0g = st.pal[1], p0b = st.pal[2];
  const dr = st.pal[3] - p0r, dg = st.pal[4] - p0g, db = st.pal[5] - p0b;
  for (let i = 0; i < NMAX; i++) {
    const f = st.fl[i], d = st.dur[i];
    const e = f <= 0 ? 0 : f >= d ? 256 : EASE[((f << 8) / d) | 0];
    let px, py, pl, pr, pg, pb;
    if (e === 0) {
      px = st.sx[i]; py = st.sy[i]; pl = st.sl[i];
      pr = st.sr[i]; pg = st.sg[i]; pb = st.sb[i];
    } else {
      let tx, ty, tl, tr, tg, tb;
      const s = st.slot[i];
      if (s >= 0) {
        project(st, s);
        tx = pX; ty = pY; tl = pL;
        const c = st.PC[s];
        tr = p0r + ((dr * c) >> 8); tg = p0g + ((dg * c) >> 8); tb = p0b + ((db * c) >> 8);
      } else {
        tx = 1280 + (i % 20) * 727; ty = 30464 + ((i / 20) | 0) * 205; tl = 0;
        tr = st.sr[i]; tg = st.sg[i]; tb = st.sb[i];
      }
      const sx = st.sx[i], sy = st.sy[i];
      px = sx + (((tx - sx) * e) >> 8);
      py = sy + (((ty - sy) * e) >> 8);
      if (e < 256) {
        const bump = BUMP[e], arc = st.arc[i];
        px += ((((sy - ty) * arc) >> 8) * bump) >> 8;
        py += ((((tx - sx) * arc) >> 8) * bump) >> 8;
      }
      pl = st.sl[i] + (((tl - st.sl[i]) * e) >> 8);
      pr = st.sr[i] + (((tr - st.sr[i]) * e) >> 8);
      pg = st.sg[i] + (((tg - st.sg[i]) * e) >> 8);
      pb = st.sb[i] + (((tb - st.sb[i]) * e) >> 8);
      if (st.fail[i] && e < 256) {
        const q = e * 4 > 256 ? 256 : e * 4;
        pl = (st.sl[i] * (256 - q)) >> 8;
        if ((f >> 16) & 1) pl = (pl * 100) >> 8;
      }
    }
    px += (SIN[(st.hx[i] + sw) & 1023] * 85) >> 14;
    py += (SIN[(st.hy[i] + sv) & 1023] * 85) >> 14;
    st.X[i] = px; st.Y[i] = py;
    st.L[i] = pl < 0 ? 0 : pl > 256 ? 256 : pl;
    st.cr[i] = pr; st.cg[i] = pg; st.cb[i] = pb;
  }
}

export function setup(params) {
  params.st = newState();
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  const kv = (input && input.knobValues) || [1, 2, 0, 0.06];
  let fk = Math.floor(kv[0] + 0.5);
  fk = fk < 1 ? 1 : fk > 7 ? 7 : fk;
  let nf = Math.floor(kv[1] * 6 + 0.5);
  nf = nf < 3 ? 3 : nf > 25 ? 25 : nf;
  const relay = kv[2] < 0 ? 0 : kv[2] > 1 ? 1 : kv[2];
  const strk = kv[3] < 0 ? 0 : kv[3] > 1 ? 1 : kv[3];
  st.relay = Math.floor(relay * 1024);
  const s1024 = Math.floor(strk * 1024);
  let tl = 0;
  while (tl < LMAX && TRAIL_AT[tl + 1] <= s1024) tl++;
  st.trailL = tl;
  const us = Math.round(dt * 1e6);

  if (!st.ready) {
    st.ready = true;
    for (let i = 0; i < NMAX; i++) {
      st.hx[i] = rnd32() >>> 22;
      st.hy[i] = rnd32() >>> 22;
      st.slot[i] = -1;
      st.X[i] = 1280 + (i % 20) * 727;
      st.Y[i] = 30464 + ((i / 20) | 0) * 205;
      st.cr[i] = 255; st.cg[i] = 205; st.cb[i] = 140;
    }
    st.knobFig = fk; st.knobN = nf * 8;
    st.seenFig = fk; st.seenN = nf * 8;
    st.n = nf * 8;
    startLeg(st, fk, st.n);
    for (let t = 0; t < HIST; t++)
      for (let i = 0; i < NMAX; i++) {
        st.hxs[t * NMAX + i] = st.X[i] >> 2;
        st.hys[t * NMAX + i] = st.Y[i] >> 2;
      }
  } else {
    // a turn of Figure or Fleet calls a new figure once the knob has rested for a quarter second
    const kn = nf * 8;
    if (fk !== st.seenFig || kn !== st.seenN) {
      st.seenFig = fk;
      st.seenN = kn;
      st.pend = 0;
    } else if (fk !== st.knobFig || kn !== st.knobN) {
      st.pend += us;
      if (st.pend >= 250000) {
        const kind = fk !== st.knobFig ? fk : st.kind;
        st.knobFig = fk;
        st.knobN = kn;
        st.n = kn;
        startLeg(st, kind, kn);
      }
    }
  }

  // the clocks
  st.yPh = (st.yPh + Math.imul(us, st.yRate)) >>> 0;
  st.yOs = (st.yOs + Math.imul(us, st.yK)) >>> 0;
  st.tOs = (st.tOs + Math.imul(us, st.tK)) >>> 0;
  st.rPh = (st.rPh + Math.imul(us, st.rRate)) >>> 0;
  st.twLin = (st.twLin + Math.imul(us, st.twRate)) | 0;
  st.twOs = (st.twOs + Math.imul(us, st.twK)) >>> 0;
  st.wPh = (st.wPh + Math.imul(us, st.wK)) >>> 0;
  st.bPh = (st.bPh + Math.imul(us, st.bK)) >>> 0;
  st.swX = (st.swX + Math.imul(us, 1593)) >>> 0;
  st.swY = (st.swY + Math.imul(us, 1259)) >>> 0;
  for (let i = 0; i < NMAX; i++) {
    const f = st.fl[i];
    if (f < st.dur[i]) st.fl[i] = f + us;
  }
  pose(st);
  placeAll(st);

  st.tickAcc += us;
  while (st.tickAcc >= SAMPLE_US) {
    st.tickAcc -= SAMPLE_US;
    sample(st);
  }

  if (st.legOn) {
    let busy = false;
    for (let i = 0; i < NMAX; i++)
      if (st.fl[i] < st.dur[i]) {
        busy = true;
        break;
      }
    if (!busy) {
      st.legOn = false;
      st.hover = HOVER_MIN + ((rnd32() >>> 8) % HOVER_SPAN);
      st.evt = 900000 + ((rnd32() >>> 8) % 1200000);
    }
  } else {
    st.hover -= us;
    st.evt -= us;
    if (st.evt <= 0) {
      st.evt = 3500000 + ((rnd32() >>> 8) % 3000000);
      spare(st);
    }
    if (st.hover <= 0) {
      let kind = 1 + ((rnd32() >>> 8) % 7);
      if (kind === st.kind) kind = (kind % 7) + 1;
      startLeg(st, kind, st.n);
    }
  }
}

// a drone gives out: it flickers, dims and falls to the field, and a spare rises to its place
function spare(st) {
  let v = -1, sp = -1;
  const from = (rnd32() >>> 8) % NMAX;
  for (let j = 0; j < NMAX; j++) {
    const i = (from + j) % NMAX;
    if (st.slot[i] >= 0 && st.fl[i] >= st.dur[i]) {
      v = i;
      break;
    }
  }
  for (let i = 0; i < NMAX; i++)
    if (st.slot[i] < 0 && st.fl[i] >= st.dur[i]) {
      sp = i;
      break;
    }
  if (v < 0 || sp < 0) return;
  st.slot[sp] = st.slot[v];
  st.slot[v] = -1;
  st.sx[v] = st.X[v]; st.sy[v] = st.Y[v]; st.sl[v] = st.L[v];
  st.sr[v] = st.cr[v]; st.sg[v] = st.cg[v]; st.sb[v] = st.cb[v];
  st.fail[v] = 1;
  st.fl[v] = 0; st.dur[v] = 1900000; st.arc[v] = 20;
  st.sx[sp] = st.X[sp]; st.sy[sp] = st.Y[sp]; st.sl[sp] = 0;
  st.sr[sp] = st.cr[sp]; st.sg[sp] = st.cg[sp]; st.sb[sp] = st.cb[sp];
  st.fail[sp] = 0;
  st.fl[sp] = -500000; st.dur[sp] = 2300000; st.arc[sp] = (rnd32() >>> 31 ? 1 : -1) * 45;
}

export function draw(display, params) {
  if (!params.st || !params.st.ready) update(0, null, params);
  const st = params.st;
  const acc = st.acc;
  acc.fill(0);
  const Lt = st.trailL;
  for (let i = 0; i < NMAX; i++) {
    const lum = st.L[i];
    if (lum < 8) continue;
    const cr = st.cr[i], cg = st.cg[i], cb = st.cb[i];
    if (Lt > 0) {
      let ax = st.X[i] >> 2, ay = st.Y[i] >> 2;
      for (let j = 1; j <= Lt; j++) {
        const o = ((st.hp - (j - 1) + HIST) % HIST) * NMAX + i;
        const bx = st.hxs[o], by = st.hys[o];
        const dx = bx - ax, dy = by - ay;
        const len = (dx < 0 ? -dx : dx) + (dy < 0 ? -dy : dy);
        if (len < 40) continue; // not far enough from the last one drawn: wait for a later sample
        const steps = 1 + ((len / 90) | 0);
        const w = ((((lum * 230 * (Lt + 1 - j)) / ((Lt + 1) * 256)) | 0) * (len < 64 ? len : 64)) >> 6;
        if (w < 6) {
          ax = bx; ay = by;
          continue;
        }
        for (let s = 1; s <= steps; s++) {
          const qx = ax + ((dx * s) / steps | 0), qy = ay + ((dy * s) / steps | 0);
          if (j <= NEAR) {
            // the bright end of the streak: a blob 3 by 3 LED
            const ix = qx >> 6, iy = qy >> 6;
            const k = (((qy >> 4) & 3) * 4 + ((qx >> 4) & 3)) * 9;
            for (let yy = -1; yy <= 1; yy++) {
              const y = iy + yy;
              if (y < 0 || y >= H) continue;
              for (let xx = -1; xx <= 1; xx++) {
                const x = ix + xx;
                if (x < 0 || x >= W) continue;
                const v = (TK[k + (yy + 1) * 3 + xx + 1] * w) >> 8;
                if (!v) continue;
                const o3 = (y * W + x) * 3;
                let t = acc[o3] + ((cr * v) >> 8); acc[o3] = t > 255 ? 255 : t;
                t = acc[o3 + 1] + ((cg * v) >> 8); acc[o3 + 1] = t > 255 ? 255 : t;
                t = acc[o3 + 2] + ((cb * v) >> 8); acc[o3 + 2] = t > 255 ? 255 : t;
              }
            }
          } else {
            // the fading end: the same light shared between the four LEDs it falls among
            const ux = qx - 32, uy = qy - 32;
            const ix = ux >> 6, iy = uy >> 6, fx = ux & 63, fy = uy & 63;
            for (let q = 0; q < 4; q++) {
              const x = ix + (q & 1), y = iy + (q >> 1);
              if (x < 0 || x >= W || y < 0 || y >= H) continue;
              const v = (w * ((q & 1 ? fx : 64 - fx) * (q >> 1 ? fy : 64 - fy))) >> 12;
              if (!v) continue;
              const o3 = (y * W + x) * 3;
              let t = acc[o3] + ((cr * v) >> 8); acc[o3] = t > 255 ? 255 : t;
              t = acc[o3 + 1] + ((cg * v) >> 8); acc[o3 + 1] = t > 255 ? 255 : t;
              t = acc[o3 + 2] + ((cb * v) >> 8); acc[o3 + 2] = t > 255 ? 255 : t;
            }
          }
        }
        ax = bx; ay = by;
      }
    }
    const X = st.X[i], Y = st.Y[i];
    const ix = X >> 8, iy = Y >> 8;
    const k = (((Y >> 6) & 3) * 4 + ((X >> 6) & 3)) * 25;
    for (let yy = -2; yy <= 2; yy++) {
      const y = iy + yy;
      if (y < 0 || y >= H) continue;
      for (let xx = -2; xx <= 2; xx++) {
        const x = ix + xx;
        if (x < 0 || x >= W) continue;
        const b = BK[k + (yy + 2) * 5 + xx + 2];
        if (!b) continue;
        const v = (b * lum) >> 8;
        const hot = (((v * v) >> 8) * 80) >> 8;
        const o3 = (y * W + x) * 3;
        let t = acc[o3] + ((cr * v) >> 8) + hot; acc[o3] = t > 255 ? 255 : t;
        t = acc[o3 + 1] + ((cg * v) >> 8) + hot; acc[o3 + 1] = t > 255 ? 255 : t;
        t = acc[o3 + 2] + ((cb * v) >> 8) + hot; acc[o3 + 2] = t > 255 ? 255 : t;
      }
    }
  }
  for (let y = 0; y < H; y++) {
    const br = BG[y * 3], bg = BG[y * 3 + 1], bb = BG[y * 3 + 2];
    for (let x = 0; x < W; x++) {
      const o3 = (y * W + x) * 3;
      let r = acc[o3] + br, g = acc[o3 + 1] + bg, b = acc[o3 + 2] + bb;
      r = r > 255 ? 255 : r; g = g > 255 ? 255 : g; b = b > 255 ? 255 : b;
      display.setPixel(x, y, r, g, b);
    }
  }
}
