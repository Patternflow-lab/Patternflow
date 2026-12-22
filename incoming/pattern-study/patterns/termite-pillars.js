// ===== Patternflow pattern =====
// Title:   Termite Pillars
// Family:  termitebuild
// Idea:    Termites seen from above under a low sun carry soil up from below and drop it where a cement pheromone is strong, so the pellets gather into evenly spaced pillars that join into walls, slump to stumps in passing showers and weather away while the nest wanders and the soil brought up changes colour.
// Author:  patternflow-lab
// Date:    2026-12-03
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: Deneubourg's model of pillar building in termites (1977) and the queen's template for the royal chamber (Bonabeau and others, 1998), years from memory; the agents, the soils, the rain and the drawing original, pattern round 337
// Round:   337
// ===============================
// @matrix 64x128
// @knobs Template=0..3, Cement=0..4, Workers=120..480, Rain=0..1
//
// Knob 1: Template. At 0, the opening, nothing but the nest, and the pillars stand in an even lattice round it; at 1 the queen's pheromone, a ring wall 17 LED out round a chamber dug out; at 2 a wind that stretches heaps into ridges; at 3 trails between three food points, dug as galleries and walled on both sides.
// Knob 2: Cement. The pellet's scent: faint and lasting at 0, few pillars far apart; about 12 LED apart at 2, the opening; strong and brief from 3 up, where the pillars join into walls and a labyrinth.
// Knob 3: Workers. 120 at the opening to 480, where the pillars rise four times as fast and crowd together.
// Knob 4: Rain. A shower every 25 to 75 s at 0, every 3 to 10 s at 1 with nearly four times the drops. A band of rows sweeps the panel in 3 to 7 s while the workers shelter, and the soil darkens, then dries from the tops down over 20 s. It slumps slopes steeper than 64 units a LED, so stumps stand, and washes out the pheromone.
//
// The picture. A height field lit from the left by a low sun whose height wanders on 37 and 59 s clocks. Each LED keeps the colour of the soil that built it, grey clay, red laterite, ochre or pale sand as the soil being dug turns on 97 and 151 s clocks; slumped soil mixes where it lands and neighbours run slowly together. The nest wanders on 53 and 131 s across and 79 and 167 s along, so the building moves on and old districts weather under dew. Cloud shadows drift about 3 LED a second, their cover on a 70 s clock. A worker is a dark 2 LED mark.
// The building. A loaded worker turns toward the strongest pheromone 4 LED ahead and drops with a chance that climbs steeply with the pheromone less the crowding. The pellet rolls down faces steeper than soil stands, and its fresh cement feeds the pheromone grid and the wider crowding grid that spaces the pillars, as in Deneubourg's model.
// Time and chance. Steps of 1/60 s, 80 s run ahead at the start, one xorshift seeded by one Math.random() draw, all integer, so termite-pillars.h, seeded from esp_random(), matches frame for frame.

const W = 64;
const H = 128;
const N = W * H;
const CW = 32;
const CH = 64;
const CN = CW * CH;
const STEP = 16666;
const PRIME = 4800; // 80 s run ahead, 800 steps an update
const PRIME_STEP = 800;
const CAP = 480;
const HMAX = 4000;
const TALUS = 200; // the steepest face soil stands, units a LED
const PMAX = 1 << 19;
const XM = W * 256 - 1;
const YM = H * 256 - 1;
const SD = 1024;
const SA = 128;
const TURN = 56;
const SPD = 72;
const DQ = 51;
const PSH = 4;
const ISH = 4;
const KI = 5200;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);

const SIN = new Int32Array(1024);
for (let i = 0; i <= 256; i++) {
  const x = (i * 25736) >> 8;
  const x2 = (x * x) >> 14;
  let t = x;
  let s = x;
  for (let k = 2; k <= 8; k += 2) {
    t = -((((t * x2) >> 14) / (k * (k + 1))) | 0);
    s += t;
  }
  s = s > 16384 ? 16384 : s < 0 ? 0 : s;
  SIN[i] = s;
  SIN[512 - i] = s;
  SIN[(512 + i) & 1023] = -s;
  SIN[(1024 - i) & 1023] = -s;
}

// drop chances a step in 65536, by pheromone and by low crowding
const DROP = new Uint16Array(256);
const BASE = new Uint16Array(256);
for (let i = 0; i < 256; i++) {
  const i4 = i * i * i * i;
  DROP[i] = ((24000 * i4) / (i4 + 65536)) | 0;
  BASE[i] = ((500 * 256) / (256 + i4)) | 0;
}

// a pellet, 3 x 3, and a pick-up, 5 x 5, of 192 units
const KD = new Int32Array([12, 24, 12, 24, 48, 24, 12, 24, 12]);
const KP = new Int32Array(25);
{
  const b = [1, 4, 6, 4, 1];
  let sum = 0;
  for (let j = 0; j < 5; j++)
    for (let i = 0; i < 5; i++) {
      KP[j * 5 + i] = (b[j] * b[i] * 3) >> 2;
      sum += KP[j * 5 + i];
    }
  KP[12] += 192 - sum;
}

const ROOT = new Int32Array(1281);
{
  let r = 0;
  for (let i = 0; i <= 1280; i++) {
    const n = i * 16 * 16;
    while ((r + 1) * (r + 1) <= n) r++;
    ROOT[i] = r;
  }
}
// the queen's template by distance: build, dig, haze
const QB = new Uint8Array(1281);
const QD = new Uint8Array(1281);
const QZ = new Uint8Array(1281);
for (let i = 0; i <= 1280; i++) {
  const d = ROOT[i];
  const off = d > 68 ? d - 68 : 68 - d;
  let b = off <= 12 ? 255 : off >= 28 ? 18 : 255 - (((off - 12) * 237) >> 4);
  if (d < 44) b = 0;
  QB[i] = b;
  QD[i] = d < 40 ? 255 : d < 52 ? 255 - (((d - 40) * 191) / 12 | 0) : 64;
  QZ[i] = d < 64 ? (((64 - d) * 70) >> 6) : 0;
}
const TB = new Uint8Array(512);
const TD = new Uint8Array(512);
const TZ = new Uint8Array(512);
for (let i = 0; i < 512; i++) {
  let r = 0;
  while ((r + 1) * (r + 1) <= i * 16) r++;
  TB[i] = r < 11 ? 0 : r <= 32 ? 255 : r >= 48 ? 18 : 255 - (((r - 32) * 237) >> 4);
  TD[i] = r < 10 ? 255 : 64;
  TZ[i] = r < 12 ? 34 : 0;
}

// light by slope, and the cast shadow by depth under the sun's line
const LIT = new Uint8Array(512);
for (let i = 0; i < 512; i++) {
  const s = i - 256;
  let v = 30 + ((s * 33) >> 7) - ((s * (s < 0 ? -s : s)) >> 12);
  if (s > 0) v = 30 + ((s * 33) >> 7) - ((s * s) >> 11);
  LIT[i] = cl(v, 0, 63);
}
const SHD = new Uint8Array(64);
const LITF = new Uint8Array(512);
const SHDF = new Uint8Array(64);
for (let i = 0; i < 64; i++) SHD[i] = i >= 24 ? 10 : 64 - ((i * 54) / 24 | 0);

// colour by soil (16), height (16) and light (32)
const COL = new Uint8Array(16 * 16 * 32 * 3);
{
  const A = [[128, 108, 96], [172, 74, 48], [192, 134, 62], [204, 172, 124]];
  const PL = [250, 226, 180];
  for (let si = 0; si < 16; si++) {
    const t = si * 17;
    const sg = t < 85 ? 0 : t < 170 ? 1 : 2;
    const f = (((t - sg * 85) * 256) / 85) | 0;
    for (let hb = 0; hb < 16; hb++) {
      const u = hb < 3 ? 0 : (((hb - 3) * 256) / 12) | 0;
      for (let c = 0; c < 3; c++) {
        const a = A[sg][c] + (((A[sg + 1][c] - A[sg][c]) * f) >> 8);
        const m = a + (((((PL[c] - a) * 108) >> 8) * u) >> 8);
        const s = ((m * 100) >> 8) + (c === 2 ? 14 : c === 1 ? 7 : 5);
        let tl = (a * 304) >> 8;
        tl = tl > 255 ? 255 : tl;
        const th = m + (((PL[c] - m) * 150) >> 8);
        const t2 = tl + (((th - tl) * u) >> 8);
        for (let l = 0; l < 32; l++) {
          const q = l * 2;
          let v = q < 32 ? s + (((m - s) * q) >> 5) : m + (((t2 - m) * (q - 32)) >> 5);
          COL[(((si << 4) | hb) * 32 + l) * 3 + c] = cl(v, 0, 255);
        }
      }
    }
  }
}

// cloud shadows: value noise in two octaves, lattices 20 and 10 LED apart
const SM = new Int32Array(256);
for (let f = 0; f < 256; f++) SM[f] = (f * f * (768 - 2 * f)) >> 16;
const CLS = 209715;
function lat(ix, iy, s) {
  let h = Math.imul(ix, 0x27d4eb2d) ^ Math.imul(iy, 0x165667b1) ^ s;
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  return h >>> 24;
}

const CLT = new Uint8Array(18 * 64);
for (let q = 0; q < 18; q++) for (let l = 0; l < 64; l++) CLT[q * 64 + l] = 12 + (((l - 12) * (256 - q * 10)) >> 8);

// wet soil: darker, with a sheen on faces to the sun
const WL = new Uint8Array(16 * 64);
const WS = new Uint8Array(16 * 64);
for (let q = 0; q < 16; q++)
  for (let l = 0; l < 64; l++) {
    WL[q * 64 + l] = l - ((l * q * 17) >> 10);
    WS[q * 64 + l] = ((l > 40 ? l - 40 : 0) * q * 17) >> 7;
  }

// a worker's mark: none, head, the LED behind, head with a pellet
const MR = [256, 176, 186, 156];
const MG = [256, 166, 178, 144];
const MB = [256, 160, 172, 136];

const rnd32 = () => Math.floor(Math.random() * 4294967296);

function newState() {
  return {
    primed: false, ahead: PRIME, acc: 0, seed: 1, tick: 0,
    h: new Int16Array(N), P: new Int32Array(CN), Q: new Int32Array(CN), I: new Int32Array(CN), J: new Int32Array(CN), F: new Int32Array(CN), ibg: 0,
    TM: new Uint8Array(CN), TP: new Uint8Array(CN), TZH: new Uint8Array(CN),
    ax: new Int32Array(CAP), ay: new Int32Array(CAP), ah: new Int32Array(CAP), carry: new Uint8Array(CAP), tw: new Int32Array(CAP),
    n: 120, mode: 0, bg: 0, debt: 0, cut: 0, mark: new Uint8Array(N), kq: 600, emit: 4096,
    rainGap: 5400, rainImp: 40,
    qx: 32 << 8, qy: 64 << 8, qtx: 32 << 8, qty: 64 << 8, qT: 3000,
    fx: new Int32Array(3), fy: new Int32Array(3), ftx: new Int32Array(3), fty: new Int32Array(3), fT: 1800,
    wa: 0, wta: 0, wT: 3000,
    rainT: 3000, rainLeft: 0, rainNow: 0, wet: 0, rowWet: new Int32Array(H), rainRow: 0, rainV: 0, sa: 0x40000000, sb: 0x9e3779b9, hz: new Uint8Array(CN),
    cx: 0, cy: 0, cvx: 0, cvy: 0, cs: 0, sc: 0, lc: new Uint8Array(N), fc: 0, cl: new Uint8Array(CN), lv: new Int16Array(250), rx: new Int16Array(800),
    soil: new Uint8Array(N), era: 128, nx: 32, ny: 64, ck: new Uint32Array(6),
  };
}

function rng(st) {
  let s = st.seed;
  s ^= s << 13;
  s ^= s >>> 17;
  s ^= s << 5;
  st.seed = s >>> 0;
  return st.seed;
}
const below = (st, n) => Math.floor(((rng(st) >>> 16) * n) / 65536);
const mv = (a, t, m) => (t - a > m ? a + m : a - t > m ? a - m : t);

function sense(P, x, y, a) {
  const sx = (x + ((SIN[(a + 256) & 1023] * SD) >> 14)) & XM;
  const sy = (y + ((SIN[a & 1023] * SD) >> 14)) & YM;
  return P[(sx >> 9) + ((sy >> 9) << 5)];
}

function drop(st, lx, ly) {
  const h = st.h;
  for (let k = 0; k < 6; k++) {
    const c = h[ly * W + lx];
    let bq = 0, bv = c;
    for (const q of [ly * W + ((lx - 1) & (W - 1)), ly * W + ((lx + 1) & (W - 1)), ((ly - 1) & (H - 1)) * W + lx, ((ly + 1) & (H - 1)) * W + lx])
      if (h[q] < bv) { bv = h[q]; bq = q; }
    if (c - bv <= TALUS) break;
    lx = bq & (W - 1);
    ly = bq >> 6;
  }
  for (let j = 0; j < 3; j++) {
    const row = ((ly + j - 1) & (H - 1)) * W;
    for (let i = 0; i < 3; i++) {
      const p = row + ((lx + i - 1) & (W - 1));
      const v = h[p] + KD[j * 3 + i];
      h[p] = v > HMAX ? HMAX : v;
      st.soil[p] += ((st.era - st.soil[p]) * KD[j * 3 + i]) >> 6;
    }
  }
}

function pick(st, lx, ly) {
  const h = st.h;
  // off the template the soil comes from below, and the floor settles by it
  if (st.TP[(lx >> 1) + ((ly >> 1) << 5)] <= 64) {
    st.debt += 192;
    return;
  }
  for (let j = 0; j < 5; j++) {
    const row = ((ly + j - 2) & (H - 1)) * W;
    for (let i = 0; i < 5; i++) {
      const p = row + ((lx + i - 2) & (W - 1));
      const v = h[p] - KP[j * 5 + i];
      h[p] = v < 0 ? 0 : v;
    }
  }
}

// n impacts moving (diff - thr) * f / 512 to the lowest neighbour
function slump(st, n, thr, f, c0) {
  const h = st.h;
  for (let k = 0; k < n; k++) {
    const r = rng(st);
    const p = c0 < -999 ? r & (N - 1) : (r & 63) | (((((r >>> 6) & 63) + c0 - 32) & (H - 1)) << 6);
    const x = p & (W - 1), y = p >> 6;
    const c = h[p];
    let q = (y << 6) | ((x - 1) & (W - 1));
    let b = h[q];
    let o = (y << 6) | ((x + 1) & (W - 1));
    if (h[o] < b) { b = h[o]; q = o; }
    o = (((y - 1) & (H - 1)) << 6) | x;
    if (h[o] < b) { b = h[o]; q = o; }
    o = (((y + 1) & (H - 1)) << 6) | x;
    if (h[o] < b) { b = h[o]; q = o; }
    const d = c - b - thr;
    if (d > 0) {
      const m = (d * f) >> 9;
      h[p] = c - m;
      h[q] = b + m;
      st.soil[q] += ((st.soil[p] - st.soil[q]) * (m > 63 ? 64 : m)) >> 8;
    }
  }
}

// TM drop, TP pick-up, TZH haze
function template(st) {
  const TM = st.TM, TP = st.TP, TZ_ = st.TZH;
  if (st.mode === 1) {
    const qx = st.qx >> 8, qy = st.qy >> 8;
    for (let cy = 0; cy < CH; cy++)
      for (let cx = 0; cx < CW; cx++) {
        const dx = cx * 2 + 1 - qx, dy = cy * 2 + 1 - qy;
        let i = (dx * dx + dy * dy) >> 4;
        i = i > 1280 ? 1280 : i;
        const c = cy * CW + cx;
        TM[c] = QB[i];
        TP[c] = QD[i];
        TZ_[c] = QZ[i];
      }
  } else if (st.mode === 3) {
    const ax = [st.fx[0] >> 8, st.fx[1] >> 8, st.fx[2] >> 8];
    const ay = [st.fy[0] >> 8, st.fy[1] >> 8, st.fy[2] >> 8];
    for (let cy = 0; cy < CH; cy++)
      for (let cx = 0; cx < CW; cx++) {
        const px = cx * 2 + 1, py = cy * 2 + 1;
        let best = 1 << 30;
        for (let s = 0; s < 3; s++) {
          const x0 = ax[s], y0 = ay[s], ex = ax[(s + 1) % 3] - x0, ey = ay[(s + 1) % 3] - y0;
          const l2 = ex * ex + ey * ey;
          let t = (px - x0) * ex + (py - y0) * ey;
          t = t < 0 ? 0 : t > l2 ? l2 : t;
          const tq = l2 > 0 ? ((t * 256) / l2) | 0 : 0;
          const dx = px - x0 - ((ex * tq) >> 8), dy = py - y0 - ((ey * tq) >> 8);
          const d2 = dx * dx + dy * dy;
          if (d2 < best) best = d2;
        }
        let i = best;
        i = i > 511 ? 511 : i;
        const c = cy * CW + cx;
        TM[c] = TB[i];
        TP[c] = TD[i];
        TZ_[c] = TZ[i];
      }
  } else {
    TM.fill(255);
    TP.fill(64);
    TZ_.fill(0);
  }
}

// a diffusion pass with decay kq and a pull (axq, ayq) from upwind
function diffuse(src, dst, dq, kq, axq, ayq, sx, sy) {
  let sum = 0;
  for (let cy = 0; cy < CH; cy++) {
    const ru = ((cy - 1) & (CH - 1)) << 5, rc = cy << 5, rd = ((cy + 1) & (CH - 1)) << 5;
    const rw = sy > 0 ? ru : rd;
    for (let cx = 0; cx < CW; cx++) {
      const xl = (cx - 1) & (CW - 1), xr = (cx + 1) & (CW - 1);
      const c = src[rc + cx];
      const s = src[rc + xl] + src[rc + xr] + src[ru + cx] + src[rd + cx];
      let v = c + (((s - 4 * c) * dq) >> 8) - (((c >> 4) * kq) >> 12);
      if (axq) v += ((src[rc + (sx > 0 ? xl : xr)] - c) * axq) >> 8;
      if (ayq) v += ((src[rw + cx] - c) * ayq) >> 8;
      v = cl(v, 0, PMAX);
      dst[rc + cx] = v;
      sum += v;
    }
  }
  return sum;
}

// the soil's clocks (97, 151 s) and the nest's (53, 131, 79, 167 s)
const CK = [737961, 474055, 1350616, 546437, 906111, 428645];
const era = (ck) => 128 + ((SIN[ck[0] >>> 22] * 70) >> 14) + ((SIN[ck[1] >>> 22] * 57) >> 14);

function step(st) {
  st.tick = (st.tick + 1) | 0;
  const h = st.h, P = st.P;
  const emit = st.emit;
  const ck = st.ck;
  for (let j = 0; j < 6; j++) ck[j] += CK[j];
  st.era = era(ck);
  st.nx = 32 + ((SIN[ck[2] >>> 22] * 22) >> 14) + ((SIN[ck[3] >>> 22] * 10) >> 14);
  st.ny = 64 + ((SIN[ck[4] >>> 22] * 40) >> 14) + ((SIN[ck[5] >>> 22] * 20) >> 14);

  for (let i = 0; i < st.n; i++) {
    const r = rng(st);
    let a = st.ah[i];
    const x = st.ax[i], y = st.ay[i];
    const pc = sense(P, x, y, a), pl = sense(P, x, y, a - SA), pr = sense(P, x, y, a + SA);
    if (st.carry[i]) {
      if (pc < pl || pc < pr) a += pl > pr ? -TURN : TURN;
      a += (r & 63) - 32;
    } else {
      if (pc > pl || pc > pr) a += pl < pr ? -TURN : TURN;
      a += (r & 127) - 64;
    }
    a &= 1023;
    const nx = (x + ((SIN[(a + 256) & 1023] * SPD) >> 14)) & XM;
    const ny = (y + ((SIN[a] * SPD) >> 14)) & YM;
    st.ax[i] = nx;
    st.ay[i] = ny;
    st.ah[i] = a;
    const lx = nx >> 8, ly = ny >> 8, c = (lx >> 1) + ((ly >> 1) << 5);
    const ic = st.I[c];
    const k = cl((P[c] - ((ic * (st.mode & 1 ? 96 : 256)) >> 8) - st.bg) >> PSH, 0, 255);
    const ib = cl((ic - st.ibg) >> ISH, 0, 255);
    const u = r >>> 16;
    if (st.carry[i]) {
      if (st.rainLeft === 0 && u < ((DROP[k] + BASE[ib]) * st.TM[c]) >> 8) {
        drop(st, lx, ly);
        const v = st.F[c] + emit;
        st.F[c] = v > PMAX ? PMAX : v;
        st.carry[i] = 0;
        st.ah[i] = (a + 512) & 1023;
        st.tw[i] = 30 + (u & 63);
      }
    } else if (--st.tw[i] <= 0) {
      // surface near the nest, or with a template where it digs more
      let p = rng(st);
      const p2 = rng(st);
      if (st.mode & 1) {
        if (st.TP[((p2 >> 9) & 31) + (((p2 >>> 26) & 63) << 5)] > st.TP[((p >> 9) & 31) + (((p >>> 26) & 63) << 5)]) p = p2;
      } else {
        const ux = (((p >> 8) & 63) - st.nx + 32) & 63, uy = (((p >>> 25) & 127) - st.ny + 64) & 127;
        const vx = (((p2 >> 8) & 63) - st.nx + 32) & 63, vy = (((p2 >>> 25) & 127) - st.ny + 64) & 127;
        if ((vx - 32) * (vx - 32) + (vy - 64) * (vy - 64) < (ux - 32) * (ux - 32) + (uy - 64) * (uy - 64)) p = p2;
      }
      const ex = p & XM, ey = (p >>> 17) & YM;
      st.ax[i] = ex;
      st.ay[i] = ey;
      st.ah[i] = ((p ^ p2) >>> 4) & 1023;
      pick(st, ex >> 8, ey >> 8);
      st.carry[i] = 1;
    }
  }

  // every second step: fresh cement feeds the grids and dries
  if ((st.tick & 1) === 0) {
  const F = st.F;
  for (let c = 0; c < CN; c++) {
    const f = F[c];
    if (f) {
      P[c] += f >> 7;
      st.I[c] += f >> 7;
      const g = f - (st.rainLeft > 0 ? f >> 3 : f >> 8) - 2;
      F[c] = g < 0 ? 0 : g;
    }
  }
  const kq = st.kq + (st.rainLeft > 0 ? 3000 : 0);
  let axq = 0, ayq = 0, sx = 1, sy = 1;
  if (st.mode === 2) {
    const wx = SIN[((st.wa >> 4) + 256) & 1023], wy = SIN[(st.wa >> 4) & 1023];
    axq = ((wx < 0 ? -wx : wx) * 64) >> 14;
    ayq = ((wy < 0 ? -wy : wy) * 64) >> 14;
    sx = wx < 0 ? -1 : 1;
    sy = wy < 0 ? -1 : 1;
  }
  st.bg = diffuse(st.P, st.Q, st.mode === 2 ? 36 : DQ, kq, axq, ayq, sx, sy) >> 11;
  let t = st.P;
  st.P = st.Q;
  st.Q = t;
  diffuse(st.I, st.J, 60, 0, 0, 0, 1, 1);
  st.ibg = diffuse(st.J, st.I, 60, KI + (st.rainLeft > 0 ? 6000 : 0), 0, 0, 1, 1) >> 11;
  }

  slump(st, 8, TALUS, 256, -1000);
  slump(st, 8, 60, 64, -1000);
  // the soil colours run together
  if ((st.tick & 3) === 0) {
    const so = st.soil;
    for (let y = (st.tick >> 2) & 15; y < H; y += 16) {
      const ru = ((y - 1) & (H - 1)) * W, rc = y * W, rd = ((y + 1) & (H - 1)) * W;
      for (let x = 0; x < W; x++)
        so[rc + x] = (so[rc + x] * 4 + so[rc + ((x - 1) & (W - 1))] + so[rc + ((x + 1) & (W - 1))] + so[ru + x] + so[rd + x] + 4) >> 3;
    }
  }
  if ((st.tick & 15) === 0) {
    st.cut = st.debt >> 13;
    st.debt -= st.cut << 13;
  }
  if (st.cut) {
    const h = st.h;
    for (let y = st.tick & 15; y < H; y += 16)
      for (let p = y * W, e = p + W; p < e; p++) {
        const v = h[p] - st.cut;
        h[p] = v < 0 ? 0 : v;
      }
  }
  // showers, and the rows drying
  const RW = st.rowWet;
  if (st.rainLeft > 0) {
    st.rainRow += st.rainV;
    const c = st.rainRow >> 8;
    slump(st, st.rainNow, 64, 192, c);
    for (let y = c - 24; y <= c + 24; y++)
      if (y >= 0 && y < H) RW[y] = RW[y] + 3000 > 65535 ? 65535 : RW[y] + 3000;
    st.rainLeft--;
  } else if (--st.rainT <= 0) {
    st.rainLeft = 180 + below(st, 240);
    const up = below(st, 2);
    const v = (((H + 64) << 8) / st.rainLeft) | 0;
    st.rainRow = up ? (H + 32) << 8 : -32 << 8;
    st.rainV = up ? -v : v;
    st.rainNow = st.rainImp;
    st.rainT = (st.rainGap >> 1) + below(st, st.rainGap);
  }
  let ws = 0;
  for (let y = 0; y < H; y++) {
    const w = RW[y] - (RW[y] >> 9) - 20;
    RW[y] = w < 0 ? 0 : w;
    ws += RW[y];
  }
  st.wet = ws >> 7;

  if (--st.qT <= 0) {
    st.qtx = (12 + below(st, 40)) << 8;
    st.qty = (22 + below(st, 84)) << 8;
    st.qT = 2400 + below(st, 2400);
  }
  st.qx = mv(st.qx, st.qtx, 8);
  st.qy = mv(st.qy, st.qty, 8);
  if (--st.fT <= 0) {
    const j = below(st, 3);
    st.ftx[j] = (6 + below(st, 52)) << 8;
    st.fty[j] = (8 + below(st, 112)) << 8;
    st.fT = 1500 + below(st, 1500);
  }
  for (let j = 0; j < 3; j++) {
    st.fx[j] = mv(st.fx[j], st.ftx[j], 8);
    st.fy[j] = mv(st.fy[j], st.fty[j], 8);
  }
  if (--st.wT <= 0) {
    st.wta = st.wa + ((below(st, 768) - 384) << 4);
    st.wT = 2400 + below(st, 2400);
  }
  st.wa = mv(st.wa, st.wta, 6);

  if ((st.tick & 15) === 0) template(st);
}

function prime(st) {
  st.seed = (rnd32() | 1) >>> 0;
  const pa = below(st, 1024), pb = below(st, 1024);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++)
      st.h[y * W + x] = 900 + ((70 * SIN[(x * 11 + y * 7 + pa) & 1023] + 50 * SIN[(y * 13 - x * 9 + pb) & 1023]) >> 14);
  for (let i = 0; i < CAP; i++) {
    st.ax[i] = rng(st) & XM;
    st.ay[i] = rng(st) & YM;
    st.ah[i] = rng(st) & 1023;
    st.carry[i] = i & 1;
  }
  st.qx = st.qtx = (16 + below(st, 32)) << 8;
  st.qy = st.qty = (30 + below(st, 68)) << 8;
  for (let j = 0; j < 3; j++) {
    st.fx[j] = st.ftx[j] = (6 + below(st, 52)) << 8;
    st.fy[j] = st.fty[j] = (8 + 40 * j + below(st, 32)) << 8;
  }
  st.wa = st.wta = below(st, 1024) << 4;
  st.qT = 2400 + below(st, 2400);
  st.fT = 1500 + below(st, 1500);
  st.wT = 2400 + below(st, 2400);
  st.rainT = 600 + below(st, st.rainGap >> 1);
  for (let j = 0; j < 6; j++) st.ck[j] = rng(st);
  st.era = era(st.ck);
  const pc = below(st, 1024), pd = below(st, 1024);
  st.cx = rng(st);
  st.cy = rng(st);
  st.cs = rng(st) | 0;
  st.cvx = below(st, 2) ? 3 : -3;
  st.cvy = below(st, 2) ? 10 : -10;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const v = st.era + ((48 * SIN[(x * 9 + y * 5 + pc) & 1023] + 32 * SIN[(y * 11 - x * 6 + pd) & 1023]) >> 14);
      st.soil[y * W + x] = cl(v, 0, 255);
    }
  template(st);
}

export function setup(params) {
  params.st = newState();
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  const kv = (input && input.knobValues) || [0, 2, 120, 0.06];
  const tpl = cl(kv[0], 0, 3);
  const cem = cl(kv[1], 0, 4);
  const wrk = cl(kv[2], 120, 480);
  const rain = cl(kv[3], 0, 1);

  let mode = Math.floor(tpl + 0.5);
  mode = mode > 3 ? 3 : mode;
  const modeChanged = mode !== st.mode;
  st.mode = mode;
  // the pheromone's decay a step, 700 to 6200 in 2^16
  const cq = Math.floor(cem * 1024);
  let k = 700 << 4;
  for (let j = 0; j < cq >> 6; j++) k = (k * 1060) >> 10;
  k += ((((k * 1060) >> 10) - k) * (cq & 63)) >> 6;
  st.kq = k >> 4;
  st.emit = 2048 + 2 * cq;
  st.n = Math.floor(wrk);
  const rq = Math.floor(rain * 1024);
  st.rainGap = 3000 - ((2600 * rq) >> 10);
  st.rainImp = 300 + ((800 * rq) >> 10);

  if (!st.primed) {
    st.primed = true;
    prime(st);
  } else if (modeChanged) template(st);
  if (st.ahead > 0) {
    const n = st.ahead < PRIME_STEP ? st.ahead : PRIME_STEP;
    for (let j = 0; j < n; j++) step(st);
    st.ahead -= n;
  }

  let us = Math.round(dt * 1e6);
  us = us > 200000 ? 200000 : us;
  st.sa = (st.sa + Math.imul(us, 116)) >>> 0;
  st.sb = (st.sb + Math.imul(us, 73)) >>> 0;
  // clouds about 3 LED a second, cover on a 70 s clock
  st.sc = (st.sc + Math.imul(us, 61)) >>> 0;
  st.cx = (st.cx + ((us * st.cvx) >> 5)) >>> 0;
  st.cy = (st.cy + ((us * st.cvy) >> 5)) >>> 0;
  st.acc += us;
  while (st.acc >= STEP) {
    st.acc -= STEP;
    step(st);
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.primed) update(0, null, params);
  const st = params.st;
  const h = st.h, P = st.P, TZ_ = st.TZH, soil = st.soil;
  const sun = 255 - (st.wet >> 9);
  const gn = 160 + ((sun * 96) >> 8);
  for (let i = 0; i < 512; i++) LITF[i] = cl(30 + (((LIT[i] - 30) * gn) >> 8), 0, 63);
  for (let i = 0; i < 64; i++) SHDF[i] = 64 - (((64 - SHD[i]) * gn) >> 8);
  const slp = 96 + ((SIN[st.sa >>> 22] * 40) >> 14) + ((SIN[st.sb >>> 22] * 24) >> 14);
  // cloud shade by 2 x 2 cell, in tenths of 256
  const LV = st.lv, CL = st.cl;
  const ix0 = st.cx >>> 21, iy0 = st.cy >>> 21, jx0 = st.cx >>> 20, jy0 = st.cy >>> 20;
  for (let j = 0; j < 9; j++) for (let i = 0; i < 10; i++) LV[j * 10 + i] = lat((ix0 + i) & 2047, (iy0 + j) & 2047, st.cs);
  for (let j = 0; j < 16; j++) for (let i = 0; i < 10; i++) LV[90 + j * 10 + i] = lat((jx0 + i) & 4095, (jy0 + j) & 4095, ~st.cs);
  const RX = st.rx;
  for (let cx = 0; cx < CW; cx++) {
    const X = (st.cx + cx * CLS) >>> 0;
    const i = ((X >>> 21) - ix0) & 2047, sx = SM[(X >>> 13) & 255];
    const q = 90 + (((X >>> 20) - jx0) & 4095), tx = SM[(X >>> 12) & 255];
    for (let j = 0; j < 9; j++) RX[j * 32 + cx] = LV[j * 10 + i] + (((LV[j * 10 + i + 1] - LV[j * 10 + i]) * sx) >> 8);
    for (let j = 0; j < 16; j++) RX[288 + j * 32 + cx] = LV[q + j * 10] + (((LV[q + j * 10 + 1] - LV[q + j * 10]) * tx) >> 8);
  }
  const co = 126 + ((SIN[st.sc >>> 22] * 14) >> 14);
  for (let cy = st.fc ? st.fc & 1 : 0; cy < CH; cy += st.fc ? 2 : 1) {
    const Y = (st.cy + cy * CLS) >>> 0;
    const j = (((Y >>> 21) - iy0) & 2047) * 32, sy = SM[(Y >>> 13) & 255];
    const k = 288 + (((Y >>> 20) - jy0) & 4095) * 32, ty = SM[(Y >>> 12) & 255];
    for (let cx = 0; cx < CW; cx++) {
      const v = RX[j + cx] + (((RX[j + 32 + cx] - RX[j + cx]) * sy) >> 8);
      const v2 = RX[k + cx] + (((RX[k + 32 + cx] - RX[k + cx]) * ty) >> 8);
      const z = (v + ((v2 - 128) >> 1) - co) * 3;
      CL[(cy << 5) + cx] = (cl(z, 0, 170) * 205) >> 11;
    }
  }
  const HZ = st.hz;
  for (let c = 0; c < CN; c++) {
    const z = (P[c] >> 11) + TZ_[c];
    HZ[c] = z > 60 ? 60 : z;
  }
  // the workers' marks; in a shower they shelter
  const mark = st.mark;
  for (let i = 0; i < (st.rainLeft > 0 ? 0 : st.n); i++) {
    const x = st.ax[i] >> 8, y = st.ay[i] >> 8, a = st.ah[i];
    const bx = (x - ((SIN[(a + 256) & 1023] + 8192) >> 14)) & (W - 1);
    const by = (y - ((SIN[a] + 8192) >> 14)) & (H - 1);
    if (!mark[by * W + bx]) mark[by * W + bx] = 2;
    mark[y * W + x] = st.carry[i] ? 3 : 1;
  }

  // the light, a quarter of the rows a frame
  const LC = st.lc, ph = st.fc & 3;
  for (let y = st.fc ? ph : 0; y < H; y += st.fc ? 4 : 1) {
    const ru = ((y - 1) & (H - 1)) * W, rc = y * W, rd = ((y + 1) & (H - 1)) * W;
    let hor = 0;
    for (let x = 40; x < W; x++) {
      const v = h[rc + x];
      hor = hor - slp > v ? hor - slp : v;
    }
    for (let x = 0; x < W; x++) {
      const v = h[rc + x];
      hor = hor - slp > v ? hor - slp : v;
      const dx = h[rc + ((x + 1) & (W - 1))] - h[rc + ((x - 1) & (W - 1))];
      const dy = h[rd + x] - h[ru + x];
      const s = cl((((dx * 3 + dy) * 3) >> 3) + 256, 0, 511);
      let sh = (hor - v) >> 3;
      sh = sh > 63 ? 63 : sh;
      LC[rc + x] = (LITF[s] * SHDF[sh]) >> 6;
    }
  }
  st.fc = (st.fc + 1) >>> 0;

  for (let y = 0; y < H; y++) {
    const rc = y * W, cr = (y >> 1) << 5;
    const wetv = st.rowWet[y] >> 7;
    for (let x = 0; x < W; x++) {
      const v = h[rc + x];
      let l = CLT[(CL[cr + (x >> 1)] << 6) + LC[rc + x]];
      let sp = 0;
      if (wetv > 0) {
        const i = ((cl(wetv - ((v >> 6) << 2), 0, 255) >> 4) << 6) + l;
        sp = WS[i];
        l = WL[i];
      }
      let hb = v >> 8;
      hb = hb > 15 ? 15 : hb;
      const k = (((soil[rc + x] & 240) | hb) * 32 + (l >> 1)) * 3;
      const z = HZ[cr + (x >> 1)];
      let r = COL[k] + z + sp;
      let g = COL[k + 1] + ((z * 140) >> 8) + sp;
      let b = COL[k + 2] + ((z * 30) >> 8) + sp - (sp >> 3);
      const mk = mark[rc + x];
      if (mk) {
        r = (r * MR[mk]) >> 8;
        g = (g * MG[mk]) >> 8;
        b = (b * MB[mk]) >> 8;
        mark[rc + x] = 0;
      }
      display.setPixel(x, y, r > 255 ? 255 : r, g > 255 ? 255 : g, b > 255 ? 255 : b);
    }
  }
}
