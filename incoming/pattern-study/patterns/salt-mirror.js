// ===== Patternflow pattern =====
// Title:   Salt Mirror
// Family:  saltmirror
// Idea:    A salt flat after rain at sunset, the horizon across the middle of the panel: a skin of water mirrors the clouds and the glow, and as it thins the polygon ridges of the salt crust rise through it, row after row toward the horizon, catching the low light, while gusts ruffle the mirror and break the sky in it.
// Author:  patternflow-lab
// Date:    2026-12-05
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 350 (the polygon crust of a salar; no named technique)
// Round:   350
// ===============================
// @matrix 64x128
// @knobs Depth=-1..1, Cells=1..4, Relief=0..1, Dusk=-1..1
//
// Knob 1: Depth. How much water stands on the flat. At -1 it is a film: the crust shows through nearly everywhere, ridges and cell floors together, and only the far rows keep a patchy sheen. At 0, the opening, the water stands in the cell floors and the ridges rise out of it as a net of dry lines, with the horizon a clear mirror. At 1 the water covers the crust and the ground is the sky's reflection, dark and deep, with faint seams under it. The level also breathes a few LED up and down on clocks of 53 and 89 s.
// Knob 2: Cells. How big the polygons of the crust are: 1 makes cells twice as wide as at the opening, a few big plates in the foreground with a smooth far field; 2, the opening, puts about 4 cells across the feet; 4 makes them half as wide, a fine net that melts into haze after a short distance. Changing it rebuilds the ground tables at once.
// Knob 3: Relief. How high the ridges between the cells stand. At 0, the opening, they are low and their flanks barely catch the light; at 1 they are tall, wide, and throw long shadows on the side away from the sun, so the field turns into a hard pattern of lit and shaded facets. Taller ridges also stay dry under deeper water.
// Knob 4: Dusk. The height of the sun, which moves the light and the shadows as well as the colours. At -1 it is blue hour, the sun below the horizon, the sky deep navy and the crust cold and nearly unlit; at 0.06, the opening, the sun sits on the horizon in a sunset of magenta and orange and the ridges are lit from the left, with short shadows to the right; towards 0.45 it is golden hour with the sun higher and the light across the cells; at 1 it is afternoon, the sun high, a blue sky with white clouds and a pale, bright crust with short shadows.
//
// The picture. A sky of three colours with a glow and a sun disc, two octaves of value noise for clouds that run across it, lit from below, and a low range of hills on the horizon. The ground is seen in perspective from standing height: row j under the horizon is a depth of 96/(j + 1/2), and the crust is a jittered grid of cells whose edges are ridges. The mirror is the sky buffer read upside down, with ripples laid on it, and how much of it shows depends on the row (all at the horizon, a third at the feet) and on the water over the crust.
//
// The ground tables. For each LED of the ground rows, buildGround keeps the cell's height and tint, the distance to the nearest cell edge and that edge's direction on the screen. A ridge's height, its steepness, its light and its shadow all come from the edge distance, read through small profile tables. Rows where a cell is under about 5 LED wide are left to haze. Cells rebuilds the tables, 72 rows by 64, nine sites each; on the S3 that is a hitch of about 5 ms, once, when the knob crosses a half step.
//
// Gusts. A gust is an ellipse of ruffled water that drifts over the mirror for 7 to 16 s and breaks the sky in it: it shifts where each LED reads the sky and brightens the ripple crests with the glow. Up to three at once, each drawn at random (position, size, strength, length, drift), a new one every 5 to 20 s.
//
// Clocks. Water 53 s and 89 s, cloud cover 72 s and 113 s, the glow 98 s, the cloud drift on four slow accumulators of 14, 18, 24 and 36 minutes, and three ripple phases that turn in 2.5, 3.8 and 8.9 s. None divide each other, and the gusts are random, so the picture does not return.
//
// Integers only: clocks count microseconds in 32 bits, tables are built at load with integer formulas, and every random number is one 32-bit draw, so the .h draws the same frames to the LED.

const W = 64;
const H = 128;
const HZ = 56; // the horizon: sky rows 0..55, ground rows 56..127
const NG = H - HZ; // 72 ground rows
const FOC = 48; // focal length in LED: a camera at standing height, 77 degrees across
const MAXG = 3; // gusts at once

// ---------------------------------------------------------------- tables
const rnd32 = () => Math.floor(Math.random() * 4294967296);
const clampi = (v, a, b) => (v < a ? a : v > b ? b : v);

// sine in Q14, 1024 steps a turn (Bhaskara's rational formula, integers only)
const SIN = new Int16Array(1024);
for (let i = 0; i < 512; i++) {
  const q = i * (512 - i);
  const v = Math.floor((262144 * q) / (1310720 - 4 * q));
  SIN[i] = v;
  SIN[i + 512] = -v;
}
// smoothstep 0..255 to 0..255
const SM = new Uint8Array(256);
for (let i = 0; i < 256; i++) SM[i] = Math.min(255, Math.floor((i * i * (765 - 2 * i)) / 65025));
// falloffs by a squared distance 0..255: wide glow, disc edge, gust bump, ridge profile
const GL = new Uint8Array(256);
const DS = new Uint8Array(256);
const GB = new Uint8Array(256);
for (let u = 0; u < 256; u++) {
  const a = 256 - u;
  GL[u] = Math.min(255, (a * a) >> 8);
  DS[u] = u <= 96 ? 255 : u >= 160 ? 0 : Math.floor(((160 - u) * 255) / 64);
  GB[u] = Math.min(255, (a * a * (768 - 2 * a)) >> 16);
}
// the ridge across its width in 1/8 of its half-width: height, steepness, a hairline seam
const RH = new Uint8Array(64);
const RS = new Uint8Array(64);
const SEAM = new Uint8Array(64);
for (let qi = 0; qi < 64; qi++) {
  if (qi < 26) {
    const t = Math.floor((qi * 256) / 26);
    const a = 256 - ((t * t) >> 8);
    RH[qi] = Math.min(255, (a * a) >> 8);
    RS[qi] = Math.min(255, (t * a) >> 7);
  }
  if (qi < 12) {
    const v = 256 - Math.floor((qi * 256) / 12);
    SEAM[qi] = Math.min(255, (v * v) >> 8);
  }
}
// water over the crust: how much of a LED's worth of water a depth of 0..31 is
const WT = new Uint8Array(32);
for (let d = 0; d < 32; d++) {
  const t = d >= 16 ? 256 : Math.floor((d * 256) / 16);
  WT[d] = Math.min(255, (t * t * (768 - 2 * t)) >> 16);
}
// value noise lattice, 64 by 64 bytes, wrapping
const NZ = new Uint8Array(4096);
{
  let s = 0x2545f491;
  for (let i = 0; i < 4096; i++) {
    s = Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) >>> 0;
    s = Math.imul(s ^ (s >>> 12), 0x297a2d39) >>> 0;
    NZ[i] = (s ^ (s >>> 15)) >>> 24;
  }
}
// how mirror-like each ground row is: all of it at the horizon, a third at the feet
const FRES = new Uint8Array(NG);
for (let j = 0; j < NG; j++) FRES[j] = 80 + Math.floor((175 * (NG - 1 - j) * (NG - 1 - j)) / ((NG - 1) * (NG - 1)));
// aerial haze on the crust by row
const AER = new Uint8Array(NG);
for (let j = 0; j < NG; j++) AER[j] = clampi((34 - j) * 3, 0, 70);

// five keyframes of the dusk, one per knob stop: blue hour, sunset (the opening), golden hour, afternoon
const KD = [-4096, 246, 1843, 4096];
const P_Z = 0, P_M = 3, P_H = 6, P_GL = 9, P_SUN = 12, P_CL = 15, P_CS = 18, P_LC = 21, P_SC = 24, P_WB = 27;
const P_SX = 30, P_SY = 31, P_LX = 32, P_LZ = 33, P_SLK = 34, P_LUM = 35, P_GK = 36, P_SD = 37, P_CC = 38, P_RG = 39, P_NP = 42;
const KF = [
  // blue hour
  [8, 14, 48, 32, 46, 112, 196, 110, 150, 226, 110, 120, 0, 0, 0, 176, 96, 150, 22, 30, 84, 188, 140, 176, 40, 56, 118, 10, 16, 46,
    10, -8, -88, 241, 0, 140, 150, 0, 104, 22, 26, 70],
  // sunset
  [58, 34, 120, 164, 62, 146, 255, 150, 66, 255, 168, 78, 255, 238, 196, 255, 112, 96, 62, 34, 104, 255, 176, 138, 64, 52, 128, 48, 28, 84,
    18, 3, -71, 246, 225, 180, 255, 255, 100, 104, 58, 122],
  // golden hour
  [56, 86, 186, 150, 140, 214, 255, 206, 132, 255, 204, 116, 255, 246, 214, 255, 196, 150, 118, 108, 172, 255, 226, 176, 120, 138, 200, 44, 66, 118,
    34, 21, 44, 252, 80, 185, 200, 255, 108, 118, 112, 168],
  // afternoon
  [54, 118, 226, 126, 176, 240, 214, 234, 250, 255, 244, 214, 255, 252, 238, 255, 255, 255, 170, 190, 224, 255, 246, 226, 146, 170, 214, 40, 84, 128,
    56, 46, 158, 202, 40, 215, 130, 255, 115, 122, 158, 204],
];

// ---------------------------------------------------------------- state
function newState() {
  return {
    init: false,
    seed: 0,
    cq: 0, c: 59,
    d12: 0, rq: 0, D12: 246,
    ge: new Uint8Array(NG * W), gd: new Uint8Array(NG * W), gt: new Uint8Array(NG * W), gn: new Int8Array(NG * W * 2),
    haze: new Uint16Array(NG), hazeF: new Uint16Array(NG), iw: new Uint16Array(NG), hill: new Int32Array(W),
    sky: new Uint8Array(W * HZ * 3),
    pal: new Int32Array(P_NP),
    // 32-bit clocks
    cW1: 0x13579bdf, cW2: 0x7a3c91e5, cA: 0x2468ace0, cB: 0x9d2c5680, cC: 0x4f1bbd17, cD: 0xc3a5e3a1,
    cT1: 0x5bd1e995, cT2: 0xa1b2c3d4, cG: 0x6a09e667, cR1: 0, cR2: 0x8000000, cR3: 0x30000000,
    wait: 3000000,
    gOn: new Int32Array(MAXG), gX: new Int32Array(MAXG), gY: new Int32Array(MAXG), gVX: new Int32Array(MAXG), gVY: new Int32Array(MAXG),
    gIX: new Int32Array(MAXG), gIY: new Int32Array(MAXG), gAge: new Int32Array(MAXG), gDur: new Int32Array(MAXG), gStr: new Int32Array(MAXG),
    gEnv: new Int32Array(MAXG),
    sxs: new Int32Array(9), szs: new Int32Array(9), sd2: new Int32Array(9),
  };
}

function cellHash(ix, iz, seed) {
  let h = (Math.imul(ix, 0x27d4eb2d) ^ Math.imul(iz, 0x165667b1) ^ seed) | 0;
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

const rampUp = (v, lo, hi) => clampi(Math.floor(((v - lo) * 256) / (hi - lo)), 0, 256);

// The ground seen from a camera at standing height: row j under the horizon is at depth 96/(j + 1/2) and a LED is
// 2/(2j + 1) wide there (camera height 1, focal length 48). Cells are a jittered grid; for each LED the table keeps
// the cell's height and tint, the distance in LED to the nearest cell edge, and that edge's normal on the screen.
// Rows where a cell is under about 5 LED wide or 3 rows deep are left to the haze. Not under 4 ms on the S3.
function buildGround(st, cq) {
  const c = Math.floor(944 / cq); // cell size, Q8 of the camera height; 4 cells across the feet at the opening
  st.c = c;
  const seed = st.seed;
  st.ge.fill(0);
  st.gd.fill(255);
  st.gt.fill(0);
  st.gn.fill(0);
  const sxs = st.sxs, szs = st.szs, sd2 = st.sd2;
  for (let j = 0; j < NG; j++) {
    const R2 = 2 * j + 1;
    const cp8 = (c * R2) >> 6; // a cell's width, Q3 LED
    const v8 = Math.floor((cp8 * R2) / (2 * FOC)); // its depth in rows, Q3
    const detail = Math.min(rampUp(cp8, 22, 44), rampUp(v8, 11, 28));
    const detailF = Math.min(rampUp(cp8, 14, 30), rampUp(v8, 7, 18));
    st.haze[j] = 256 - detail;
    st.hazeF[j] = 256 - detailF;
    const wr8 = clampi(Math.floor((cp8 * 7) / 100), 8, 18);
    st.iw[j] = Math.floor(2048 / wr8);
    if (detailF === 0) continue;
    const zq = Math.floor((512 * FOC) / R2);
    const cz = Math.floor(zq / c);
    for (let x = 0; x < W; x++) {
      const wx = Math.trunc(((2 * x - 63) * 256) / R2);
      const cx = Math.floor((wx + 128 * c) / c) - 128;
      let best = 1 << 30, bk = 4;
      for (let k = 0; k < 9; k++) {
        const ix = cx + (k % 3) - 1, iz = cz + Math.floor(k / 3) - 1;
        const h = cellHash(ix, iz, seed);
        const sx = ix * c + (((26 + (((h & 255) * 205) >> 8)) * c) >> 8);
        const sz = iz * c + (((26 + ((((h >> 8) & 255) * 205) >> 8)) * c) >> 8);
        const dx = wx - sx, dz = zq - sz;
        const d2 = dx * dx + dz * dz;
        sxs[k] = sx; szs[k] = sz; sd2[k] = d2;
        if (d2 < best) { best = d2; bk = k; }
      }
      // the nearest edge in screen distance: the bisector with each other site, distance num / |G|
      let bn = -1, bl = 1, bvx = 0, bvz = 0;
      for (let k = 0; k < 9; k++) {
        if (k === bk) continue;
        const vx = sxs[bk] - sxs[k], vz = szs[bk] - szs[k];
        const num = sd2[k] - best;
        const ax = Math.abs(2 * R2 * vx), ay = Math.abs(4 * FOC * vz);
        const mx = ax > ay ? ax : ay, mn = ax > ay ? ay : ax;
        const len = Math.max(1, (246 * mx + 102 * mn) >> 8);
        if (bn < 0 || num * bl < bn * len) { bn = num; bl = len; bvx = vx; bvz = vz; }
      }
      const i = j * W + x;
      let t4 = Math.floor((bn * 4 * R2) / bl);
      if (t4 > 4095) t4 = 4095;
      st.gd[i] = Math.min(255, (t4 * R2) >> 8);
      st.gn[2 * i] = clampi(Math.trunc((2 * R2 * bvx * 64) / bl), -127, 127);
      st.gn[2 * i + 1] = clampi(Math.trunc((-4 * FOC * bvz * 64) / bl), -127, 127);
      const h = cellHash(cx + (bk % 3) - 1, cz + Math.floor(bk / 3) - 1, seed);
      st.ge[i] = (h >>> 16) & 255;
      st.gt[i] = h >>> 24;
    }
  }
}

// the far shore: a low range of hills on the horizon, heights in Q8 rows, mostly two rows and now and then four
function buildHills(st) {
  const n = new Int32Array(10), m = new Int32Array(18);
  for (let k = 0; k < 10; k++) {
    const r = (cellHash(k, 7, st.seed) >>> 8) % 101;
    n[k] = 200 + Math.floor((r * r * 9) / 100);
  }
  for (let k = 0; k < 18; k++) m[k] = (cellHash(k, 11, st.seed) >>> 8) % 121;
  for (let x = 0; x < W; x++) {
    const k = x >> 3, s = SM[(x & 7) * 32];
    const k2 = x >> 2, s2 = SM[(x & 3) * 64];
    st.hill[x] = n[k] + (((n[k + 1] - n[k]) * s) >> 8) + m[k2] + (((m[k2 + 1] - m[k2]) * s2) >> 8);
  }
}

function spawnGust(st, g) {
  const a = rnd32(), b = rnd32(), d = rnd32();
  const rx = 12 + (((b >>> 24) * 20) >> 8);
  const ry = Math.max(6, (rx * (7 + ((b >>> 20) & 7))) >> 4);
  st.gOn[g] = 1;
  st.gX[g] = (((a >>> 16) * 64) >>> 16) << 10;
  st.gY[g] = (HZ + 2 + ((((a & 0xffff) * 32) >>> 16))) << 10;
  st.gIX[g] = Math.floor(65280 / (rx * rx));
  st.gIY[g] = Math.floor(65280 / (ry * ry));
  st.gStr[g] = 150 + ((((b >>> 16) & 255) * 105) >> 8);
  st.gDur[g] = 7000000 + (b & 0xffff) * 137;
  st.gAge[g] = 0;
  st.gVX[g] = ((d >>> 20) & 4095) - 2048 >> 1;
  st.gVY[g] = (((d >>> 8) & 1023) - 512) >> 2;
}

export function setup(params) {
  params.st = newState();
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  if (!st.init) {
    st.init = true;
    st.seed = rnd32() | 0;
    buildHills(st);
    st.wait = 2500000 + (rnd32() >>> 16) * 100;
  }
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const dep = kv[0] < -1 ? -1 : kv[0] > 1 ? 1 : kv[0];
  const cel = kv[1] < 1 ? 1 : kv[1] > 4 ? 4 : kv[1];
  const rel = kv[2] < 0 ? 0 : kv[2] > 1 ? 1 : kv[2];
  const dus = kv[3] < -1 ? -1 : kv[3] > 1 ? 1 : kv[3];
  st.d12 = Math.floor(dep * 4096 + 0.5);
  st.rq = 51 + Math.floor(rel * 205 + 0.5);
  st.D12 = Math.floor(dus * 4096 + 0.5);
  const cq = Math.floor(cel * 8 + 0.5);
  if (cq !== st.cq) {
    st.cq = cq;
    buildGround(st, cq);
  }

  const us = Math.round(dt * 1e6);
  const add = (a, k) => (a + Math.imul(us, k)) >>> 0;
  st.cW1 = add(st.cW1, 81);
  st.cW2 = add(st.cW2, 48);
  st.cA = add(st.cA, 3);
  st.cB = add(st.cB, 2);
  st.cC = add(st.cC, 5);
  st.cD = add(st.cD, -4);
  st.cT1 = add(st.cT1, 60);
  st.cT2 = add(st.cT2, 38);
  st.cG = add(st.cG, 44);
  st.cR1 = add(st.cR1, 1720);
  st.cR2 = add(st.cR2, -1130);
  st.cR3 = add(st.cR3, 480);

  for (let g = 0; g < MAXG; g++) {
    if (!st.gOn[g]) continue;
    st.gAge[g] += us;
    if (st.gAge[g] >= st.gDur[g]) { st.gOn[g] = 0; continue; }
    st.gX[g] += (st.gVX[g] * us) >> 20;
    st.gY[g] += (st.gVY[g] * us) >> 20;
    const idx = Math.floor(((st.gAge[g] >> 10) * 512) / (st.gDur[g] >> 10)) & 1023;
    st.gEnv[g] = (SIN[idx] * st.gStr[g]) >> 14;
  }
  st.wait -= us;
  if (st.wait <= 0) {
    let slot = -1;
    for (let g = 0; g < MAXG; g++) if (!st.gOn[g]) { slot = g; break; }
    if (slot >= 0) {
      spawnGust(st, slot);
      st.gEnv[slot] = 0;
      st.wait = 5000000 + (rnd32() >>> 16) * 230;
    } else st.wait = 1000000;
  }
}

// value noise at Q16 lattice coordinates
function vnoise(uq, vq) {
  const iu = (uq >> 16) & 63, iv = (vq >> 16) & 63;
  const fu = SM[(uq >> 8) & 255], fv = SM[(vq >> 8) & 255];
  const iu1 = (iu + 1) & 63, iv1 = (iv + 1) & 63;
  const a = NZ[iv * 64 + iu], b = NZ[iv * 64 + iu1], c = NZ[iv1 * 64 + iu], d = NZ[iv1 * 64 + iu1];
  const top = a + (((b - a) * fu) >> 8), bot = c + (((d - c) * fu) >> 8);
  return top + (((bot - top) * fv) >> 8);
}

export function draw(display, params) {
  if (!params.st || !params.st.cq) update(0, null, params);
  const st = params.st;
  const pal = st.pal, sky = st.sky;

  // the dusk: blend the two keyframes either side of the knob
  {
    const D = clampi(st.D12, -4096, 4096);
    const s = D <= KD[1] ? 0 : D <= KD[2] ? 1 : 2;
    const t = clampi(Math.floor(((D - KD[s]) * 256) / (KD[s + 1] - KD[s])), 0, 256);
    const A = KF[s], B = KF[s + 1];
    for (let k = 0; k < P_NP; k++) pal[k] = A[k] + (((B[k] - A[k]) * t) >> 8);
  }

  // ---------------------------------------------------------------- sky
  const sunX = pal[P_SX], sunY = HZ - pal[P_SY];
  const gk = pal[P_GK] + ((SIN[st.cG >>> 22] * 14) >> 14);
  const sdk = pal[P_SD];
  const thr = pal[P_CC] + ((SIN[st.cT1 >>> 22] * 14) >> 14) + ((SIN[st.cT2 >>> 22] * 10) >> 14);
  const uA = st.cA >>> 10, vA = st.cB >>> 10, uB = st.cC >>> 10, vB = st.cD >>> 10;
  const cdBelow = new Uint8Array(W);
  for (let y = HZ - 1; y >= 0; y--) {
    const rho = 2 * (HZ - 1 - y) + 1;
    const tt = Math.floor(((HZ - 1 - y) * 256) / (HZ - 1));
    let gr, gg, gb;
    if (tt < 100) {
      const t = Math.floor((tt * 256) / 100);
      gr = pal[P_H] + (((pal[P_M] - pal[P_H]) * t) >> 8);
      gg = pal[P_H + 1] + (((pal[P_M + 1] - pal[P_H + 1]) * t) >> 8);
      gb = pal[P_H + 2] + (((pal[P_M + 2] - pal[P_H + 2]) * t) >> 8);
    } else {
      const t = Math.floor(((tt - 100) * 256) / 156);
      gr = pal[P_M] + (((pal[P_Z] - pal[P_M]) * t) >> 8);
      gg = pal[P_M + 1] + (((pal[P_Z + 1] - pal[P_M + 1]) * t) >> 8);
      gb = pal[P_M + 2] + (((pal[P_Z + 2] - pal[P_M + 2]) * t) >> 8);
    }
    const ddy = y - sunY;
    const dyw = ddy * ddy;
    const ukRow = Math.floor(150000 / (rho + 22));
    const vRow = Math.floor(66400000 / (rho + 40));
    const amp = 120 + Math.floor((136 * Math.min(rho, 40)) / 40);
    const low = 255 - tt;
    for (let x = 0; x < W; x++) {
      const dx = x - sunX;
      const dd = dx * dx;
      // glow, halo and disc
      const uw = (dd * 3 + dyw * 6) >> 6;
      const gw = uw > 255 ? 0 : GL[uw];
      const uh = (dd * 14 + dyw * 20) >> 5;
      const gh = uh > 255 ? 0 : GL[uh];
      let r = gr, g = gg, b = gb;
      let a = (gw * gk) >> 9;
      r += ((pal[P_GL] - r) * a) >> 8; g += ((pal[P_GL + 1] - g) * a) >> 8; b += ((pal[P_GL + 2] - b) * a) >> 8;
      a = (gh * gk) >> 10;
      r += ((pal[P_SUN] - r) * a) >> 8; g += ((pal[P_SUN + 1] - g) * a) >> 8; b += ((pal[P_SUN + 2] - b) * a) >> 8;
      const ud = ((dd + dyw) * 21) >> 1;
      // clouds: two octaves of value noise, banks that run across the sky
      const xu = (2 * x - 63) * ukRow;
      const n1 = vnoise(xu + uA, vRow + vA);
      const n2 = vnoise(((xu * 9) >> 2) + uB, ((vRow * 5) >> 2) + vB);
      const n = (n1 * 180 + n2 * 76) >> 8;
      let cd = clampi(((n - thr) * 4), 0, 255);
      cd = (SM[cd] * amp) >> 8;
      const edge = clampi((cdBelow[x] - cd) * 2, 0, 255);
      cdBelow[x] = cd;
      if (cd > 0) {
        const lf = clampi(((gw * 170) >> 8) + ((edge * 110) >> 8) + ((low * 50) >> 8), 0, 255);
        const cr = pal[P_CS] + (((pal[P_CL] - pal[P_CS]) * lf) >> 8);
        const cg = pal[P_CS + 1] + (((pal[P_CL + 1] - pal[P_CS + 1]) * lf) >> 8);
        const cb = pal[P_CS + 2] + (((pal[P_CL + 2] - pal[P_CS + 2]) * lf) >> 8);
        const o = (cd * 230) >> 8;
        r += ((cr - r) * o) >> 8; g += ((cg - g) * o) >> 8; b += ((cb - b) * o) >> 8;
      }
      if (ud < 160) {
        a = (((DS[ud] * sdk) >> 8) * (300 - cd)) >> 8;
        a = a > 256 ? 256 : a;
        r += ((pal[P_SUN] - r) * a) >> 8; g += ((pal[P_SUN + 1] - g) * a) >> 8; b += ((pal[P_SUN + 2] - b) * a) >> 8;
      }
      const hc = clampi(st.hill[x] - (HZ - 1 - y) * 256, 0, 256);
      if (hc > 0) {
        const o = (hc * 205) >> 8;
        r += ((pal[P_RG] - r) * o) >> 8; g += ((pal[P_RG + 1] - g) * o) >> 8; b += ((pal[P_RG + 2] - b) * o) >> 8;
      }
      r = clampi(r, 0, 255); g = clampi(g, 0, 255); b = clampi(b, 0, 255);
      const k = (y * W + x) * 3;
      sky[k] = r; sky[k + 1] = g; sky[k + 2] = b;
      display.setPixel(x, y, r, g, b);
    }
  }

  // ---------------------------------------------------------------- ground
  const d12 = st.d12, rq = st.rq, c = st.c;
  const WK = d12 < 0 ? 6 + ((38 * (d12 + 4096)) >> 12) : 44 + ((156 * d12) >> 12);
  const wlev = WK + ((SIN[st.cW1 >>> 22] * 14) >> 14) + ((SIN[st.cW2 >>> 22] * 10) >> 14);
  const Hr = 18 + ((rq * 130) >> 8); // ridge height
  const EBK = 60;
  const iwk = 120 + ((rq * 320) >> 8); // wider ridges as the relief grows
  const ebase = ((st.cq - 16) * 7) >> 1; // small cells hold less water
  const slg = 40 + ((rq * 340) >> 8); // how hard the ridge flanks catch the light
  const crg = (rq * 30) >> 8;
  const seamK = (70 * (256 - rq)) >> 8;
  const shK = 30 + ((rq * 150) >> 8);
  const lumFlat = pal[P_LUM];
  const covFar = clampi(Math.floor(((wlev - ((Hr * st.cq * 2) >> 8) + 4) * 255) / 40), 0, 255);
  const slk = pal[P_SLK];
  const ellQ8 = (((c * slk) >> 8) * rq) >> 8;
  const mirG = 228;
  const tripA = st.cR1 >>> 22, tripB = st.cR2 >>> 22, tripC = st.cR3 >>> 22;
  const wbr = pal[P_WB], wbg = pal[P_WB + 1], wbb = pal[P_WB + 2];
  const lcr = pal[P_LC], lcg = pal[P_LC + 1], lcb = pal[P_LC + 2];
  const scr = pal[P_SC], scg = pal[P_SC + 1], scb = pal[P_SC + 2];
  const hzr = pal[P_H], hzg = pal[P_H + 1], hzb = pal[P_H + 2];
  const gEnv = st.gEnv, gOn = st.gOn;

  for (let j = 0; j < NG; j++) {
    const y = HZ + j, R2 = 2 * j + 1;
    // the light, seen from this row: its direction on the screen and how far a ridge's shadow reaches
    const lsx = (pal[P_LX] * R2) >> 1, lsy = -Math.trunc((pal[P_LZ] * R2 * R2) / (4 * FOC));
    const ax = Math.abs(lsx), ay = Math.abs(lsy);
    const lm = Math.max(1, (246 * (ax > ay ? ax : ay) + 102 * (ax > ay ? ay : ax)) >> 8);
    const lux = Math.trunc((lsx * 64) / lm), luy = Math.trunc((lsy * 64) / lm);
    const sRow = Math.min(255, (ellQ8 * lm) >> 13);
    const ukF = Math.floor(100000 / (R2 + 10)), vF = Math.floor(48000000 / (R2 + 24));
    const lumRow = (lumFlat * (214 + ((42 * j) / (NG - 1) | 0))) >> 8;
    const hz = st.haze[j], hzf = st.hazeF[j], iw = Math.floor((st.iw[j] * 256) / iwk), aer = AER[j], fr = FRES[j];
    // the far crust: what a row of it looks like with the cells melted away
    // which gusts reach this row
    let gn = 0;
    const gi = [0, 0, 0], gdy = [0, 0, 0];
    for (let g = 0; g < MAXG; g++) {
      if (!gOn[g]) continue;
      const dy = y - (st.gY[g] >> 10);
      if (((dy * dy * st.gIY[g]) >> 8) >= 256) continue;
      gi[gn] = g; gdy[gn] = dy * dy * st.gIY[g]; gn++;
    }
    for (let x = 0; x < W; x++) {
      const i = j * W + x;
      const dq = st.gd[i], nx = st.gn[2 * i], ny = st.gn[2 * i + 1];
      const qi0 = (dq * iw) >> 8;
      const qi = qi0 > 63 ? 63 : qi0;
      // the ground's height and where the water stands on it
      const eb = st.ge[i];
      const E = ebase + (((eb + (((128 - eb) * hzf) >> 8)) * EBK) >> 8) + ((((RH[qi] * Hr) >> 8) * (256 - hz)) >> 8);
      const dl = wlev - E;
      let wet = dl <= 0 ? 0 : dl >= 31 ? 255 : WT[dl];
      // the light on the crust
      const ndl = (nx * lux + ny * luy) >> 6;
      let lum = ((((RS[qi] * ndl * slg) >> 14) + ((RH[qi] * crg) >> 8) - ((SEAM[qi] * seamK) >> 8)) * (256 - hz)) >> 8;
      if (ndl < 0) {
        const sl = (sRow * -ndl) >> 6;
        if (dq < sl) {
          const t = sl - dq;
          lum -= (((t > 8 ? shK : (t * shK) >> 3)) * (256 - hz)) >> 8;
        }
      }
      lum = clampi(lumRow + lum, 0, 255);
      lum += lum >> 7;
      let r = scr + (((lcr - scr) * lum) >> 8), g = scg + (((lcg - scg) * lum) >> 8), b = scb + (((lcb - scb) * lum) >> 8);
      const alb = 210 + (((st.gt[i] >> 2) * (256 - hzf) + 32 * hzf) >> 8);
      r = (r * alb) >> 8; g = (g * alb) >> 8; b = (b * alb) >> 8;
      // cells melt into haze with distance
      let cov = covFar;
      if (hzf > 0) {
        const nf = vnoise(((2 * x - 63) * ukF) + 0x7a0000, vF + 0x170000);
        cov = clampi(covFar + (((nf - 128) * 56) >> 6), 0, 255);
      }
      wet += ((cov - wet) * hzf) >> 8;
      r += ((hzr - r) * aer) >> 9; g += ((hzg - g) * aer) >> 9; b += ((hzb - b) * aer) >> 9;
      // under the water: the crust darkens, deep water takes over its colour
      const dd = dl <= 6 ? 0 : dl >= 56 ? 160 : (dl - 6) * 3;
      let ur = (r * 160) >> 8, ug = (g * 160) >> 8, ub = (b * 160) >> 8;
      const dm = (dd * wet) >> 8;
      ur += ((wbr - ur) * dm) >> 8; ug += ((wbg - ug) * dm) >> 8; ub += ((wbb - ub) * dm) >> 8;
      r += ((ur - r) * wet) >> 8; g += ((ug - g) * wet) >> 8; b += ((ub - b) * wet) >> 8;
      // the mirror
      let w = 0;
      for (let q = 0; q < gn; q++) {
        const gg = gi[q];
        const dxg = x - (st.gX[gg] >> 10);
        const u = (dxg * dxg * st.gIX[gg] + gdy[q]) >> 8;
        if (u < 256) w += (GB[u] * gEnv[gg]) >> 8;
      }
      if (w > 255) w = 255;
      const wy = (SIN[(x * 13 + j * 71 + tripA) & 1023] + SIN[(x * 29 - j * 149 + tripB) & 1023]) >> 1;
      const ripY = ((((w * wy) >> 14) * 2000) >> 8) + ((w * 640) >> 8) + ((SIN[(j * 41 + x * 3 + tripC) & 1023] * 70) >> 14);
      const ripX = (((w * SIN[(x * 37 + j * 53 + tripC * 2) & 1023]) >> 14) * 3) >> 8;
      let yq = (((HZ - 1) << 8) - ((j * 166) >> 0)) + ripY;
      let ym = yq >> 8, fy = yq & 255;
      if (ym < 0) { ym = 0; fy = 0; } else if (ym >= HZ - 1) { ym = HZ - 1; fy = 0; }
      let xm = x + ripX;
      xm = xm < 0 ? 0 : xm > 63 ? 63 : xm;
      const k0 = (ym * W + xm) * 3, k1 = k0 + W * 3;
      let mr = sky[k0] + (((sky[k1] - sky[k0]) * fy) >> 8);
      let mg = sky[k0 + 1] + (((sky[k1 + 1] - sky[k0 + 1]) * fy) >> 8);
      let mb = sky[k0 + 2] + (((sky[k1 + 2] - sky[k0 + 2]) * fy) >> 8);
      const mt = 256 - mirG + ((w * 60) >> 8);
      mr = (mr * (256 - mt) + wbr * mt) >> 8; mg = (mg * (256 - mt) + wbg * mt) >> 8; mb = (mb * (256 - mt) + wbb * mt) >> 8;
      const bo = dl <= 8 ? 0 : dl >= 58 ? 255 : ((dl - 8) * 255 / 50) | 0;
      const sh = (((w * (wy > 0 ? wy : 0)) >> 14) * 100) >> 8;
      mr += ((pal[P_GL] - mr) * sh) >> 8; mg += ((pal[P_GL + 1] - mg) * sh) >> 8; mb += ((pal[P_GL + 2] - mb) * sh) >> 8;
      let rho = (((fr + (((255 - fr) * bo) >> 8)) * wet) >> 8);
      if (rho > 222) rho = 222;
      rho -= (rho * w * 60) >> 16;
      r += ((mr - r) * rho) >> 8; g += ((mg - g) * rho) >> 8; b += ((mb - b) * rho) >> 8;
      display.setPixel(x, y, clampi(r, 0, 255), clampi(g, 0, 255), clampi(b, 0, 255));
    }
  }
}
