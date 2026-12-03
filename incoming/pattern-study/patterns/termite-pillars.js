// ===== Patternflow pattern =====
// Title:   Termite Pillars
// Family:  termitebuild
// Idea:    Termites seen from above under a low sun carry soil pellets and drop them where a cement pheromone is strong, every pellet giving off more of it, so the drops gather into evenly spaced terracotta pillars that grow, join into walls and are slumped again by passing showers, around whatever template the queen, the wind or the food trails lay down.
// Author:  patternflow-lab
// Date:    2026-12-03
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: Deneubourg's model of pillar building in termites (Jean-Louis Deneubourg, 1977, year from memory) and the queen's template for the royal chamber (Bonabeau and others, 1998, year from memory); the agents, the rain and the drawing original, pattern round 337
// Round:   337
// ===============================
// @matrix 64x128
// @knobs Template=0..3, Cement=0..4, Workers=120..480, Rain=0..1
//
// Knob 1: Template. What organizes the building: at 0, the opening, nothing, and the pillars stand in an even lattice; at 1 the queen's pheromone, fading with distance from her, so the workers build only in a band about 17 LED out and close a ring wall round a royal chamber they dig out; at 2 a steady wind carries the pheromone downwind, so heaps stretch into ridges and parallel walls; at 3 trails between three food points, galleries 5 LED wide that the workers dig, walled on both sides.
// Knob 2: Cement. How strong a fresh pellet's pheromone is against how long it lingers: at 0 a faint, lasting scent and few pillars far apart; at 2, the opening, pillars about 12 LED apart; from 3 up a strong scent gone in a fraction of a second, so the workers build along each other's fresh drops and the pillars join into walls and a labyrinth.
// Knob 3: Workers. How many termites carry soil: 120 at the opening, the minimum, to 480 at the top, where the pillars rise four times as fast, crowd in and join.
// Knob 4: Rain. How often a shower crosses the floor and how hard it slumps the heaps: at 0 one every 25 to 75 s, at 1 one every 3 to 10 s with nearly four times the raindrops, so the pillars are pulled down to low mounds as fast as they rise. A shower is a band about 48 rows deep that sweeps the panel from the top or the bottom in 3 to 7 s: the workers shelter, the soil darkens and shines on faces to the sun, the shadows soften, and the rows dry from the tops down over about 20 s. It washes out the pheromone and the crowding, so building starts again among the old stumps.
//
// The picture. Laterite soil as a height field lit from the left by a low sun: lit faces warm ochre, pillar tops pale sand, faces turned away and the cast shadows cool brown, the floor terracotta. The sun's height wanders on clocks of 37 and 59 s, so the shadows lengthen and shorten. Fresh cement glows faintly warm. Workers are pale 2 LED marks, head and the LED behind it.
//
// The building. A worker with a pellet smells the pheromone 4 LED ahead, to the left and to the right, turns toward the strongest and drops its pellet with a chance that climbs steeply with the pheromone under it less the crowding there (and a small one wherever the crowding is low). The pellet rolls down while the face is steeper than soil stands and lands as a 3 by 3 mound of 192 units, adding to the fresh cement of its 2 by 2 LED cell. The worker wanders off for 0.5 to 1.5 s, then goes down for soil and comes up elsewhere with a new pellet. Fresh cement dries over about 8 s and feeds two 32 by 64 grids: the pheromone, which spreads and fades as Cement sets (the wind adds a pull from upwind), and the crowding, which spreads over two passes to its one and stands for the loaded workers a busy pillar draws in and leaves missing around it in Deneubourg's model; it is what spaces the pillars.
//
// Time and chance. Steps of 1/60 s, the grids every second step, and 80 s run ahead in the first six updates. The queen moves every 40 to 80 s, a food point every 25 to 50 s, the wind turns every 40 to 80 s. All chance is one xorshift seeded by one Math.random() draw and everything is integer on tables built at load, so termite-pillars.h, seeding it from esp_random(), matches frame for frame.

const W = 64;
const H = 128;
const N = W * H;
const CW = 32;
const CH = 64;
const CN = CW * CH;
const STEP = 16666; // us a step
const PRIME = 4800; // steps run ahead at the start, 80 s
const PRIME_STEP = 800; // of them in each of the first six updates
const CAP = 480; // workers at most
const HMAX = 4000;
const TALUS = 200; // the steepest a face of soil stands, units a LED
const PMAX = 1 << 19;
const XM = W * 256 - 1;
const YM = H * 256 - 1;
const SD = 1024; // how far ahead a worker smells, Q8 LED
const SA = 128; // and how far to each side, 1024 a turn
const TURN = 56;
const SPD = 72; // Q8 LED a step
const DQ = 51; // diffusion a step, Q8 (a fifth)
const PSH = 4; // pheromone to the index of the drop table
const ISH = 4; // crowding to the index of the base table
const KI = 5200; // the crowding's decay a step, 2^-16

// sine in Q14, 1024 steps a turn, from an integer Taylor polynomial on the first quarter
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

// the chance a step, in 65536, that a worker drops its pellet (by pheromone) or picks one up
const DROP = new Uint16Array(256);
const BASE = new Uint16Array(256);
for (let i = 0; i < 256; i++) {
  const i4 = i * i * i * i;
  DROP[i] = ((24000 * i4) / (i4 + 65536)) | 0;
  BASE[i] = ((500 * 256) / (256 + i4)) | 0;
}

// a pellet: 3 x 3, 192 units; a pick-up: a shallow 5 x 5 dimple of the same 192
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

// square roots counted out: ROOT[i] = the distance in quarter LED for a squared distance of 16 i
const ROOT = new Int32Array(1281);
{
  let r = 0;
  for (let i = 0; i <= 1280; i++) {
    const n = i * 16 * 16;
    while ((r + 1) * (r + 1) <= n) r++;
    ROOT[i] = r;
  }
}
// the queen's template by distance: where to build (the ring), where to dig (the chamber), the haze
const QB = new Uint8Array(1281);
const QD = new Uint8Array(1281);
const QZ = new Uint8Array(1281);
for (let i = 0; i <= 1280; i++) {
  const d = ROOT[i]; // quarter LED
  const off = d > 68 ? d - 68 : 68 - d; // from 17 LED out
  let b = off <= 12 ? 255 : off >= 28 ? 18 : 255 - (((off - 12) * 237) >> 4);
  if (d < 44) b = 0;
  QB[i] = b;
  QD[i] = d < 40 ? 255 : d < 52 ? 255 - (((d - 40) * 191) / 12 | 0) : 64;
  QZ[i] = d < 64 ? (((64 - d) * 70) >> 6) : 0;
}
// the trails by squared distance to the nearest: the gallery, the walls along it, the haze
const TB = new Uint8Array(512);
const TD = new Uint8Array(512);
const TZ = new Uint8Array(512);
for (let i = 0; i < 512; i++) {
  let r = 0;
  while ((r + 1) * (r + 1) <= i * 16) r++; // quarter LED
  TB[i] = r < 11 ? 0 : r <= 32 ? 255 : r >= 48 ? 18 : 255 - (((r - 32) * 237) >> 4);
  TD[i] = r < 10 ? 255 : 64;
  TZ[i] = r < 12 ? 34 : 0;
}

// light: from the slope across and down to 0..63
const LIT = new Uint8Array(512);
for (let i = 0; i < 512; i++) {
  const s = i - 256; // slope toward the sun
  let v = 30 + ((s * 33) >> 7) - ((s * (s < 0 ? -s : s)) >> 12);
  if (s > 0) v = 30 + ((s * 33) >> 7) - ((s * s) >> 11);
  LIT[i] = v < 0 ? 0 : v > 63 ? 63 : v;
}
// the cast shadow by how far below the sun's line a LED lies
const SHD = new Uint8Array(64);
// the same two under this frame's sky
const LITF = new Uint8Array(512);
const SHDF = new Uint8Array(64);
for (let i = 0; i < 64; i++) SHD[i] = i >= 24 ? 10 : 64 - ((i * 54) / 24 | 0);

// soil colour by height (16) and light (64): cool brown shadow, terracotta, warm ochre, pale sand tops
const COL = new Uint8Array(16 * 64 * 3);
{
  const SH = [[70, 46, 46], [96, 72, 66]];
  const MD = [[150, 80, 54], [196, 140, 96]];
  const LT = [[196, 112, 70], [250, 222, 168]];
  for (let hb = 0; hb < 16; hb++) {
    const u = hb < 3 ? 0 : (((hb - 3) * 256) / 12) | 0;
    for (let l = 0; l < 64; l++)
      for (let c = 0; c < 3; c++) {
        const s = SH[0][c] + (((SH[1][c] - SH[0][c]) * u) >> 8);
        const m = MD[0][c] + (((MD[1][c] - MD[0][c]) * u) >> 8);
        const t = LT[0][c] + (((LT[1][c] - LT[0][c]) * u) >> 8);
        const v = l < 32 ? s + (((m - s) * l) >> 5) : m + (((t - m) * (l - 32)) >> 5);
        COL[(hb * 64 + l) * 3 + c] = v;
      }
  }
}

// one 32-bit random draw; the twin's esp_random()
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
  };
}

// xorshift32
function rng(st) {
  let s = st.seed;
  s ^= s << 13;
  s ^= s >>> 17;
  s ^= s << 5;
  st.seed = s >>> 0;
  return st.seed;
}
// a draw below n
const below = (st, n) => Math.floor(((rng(st) >>> 16) * n) / 65536);

function sense(P, x, y, a) {
  const sx = (x + ((SIN[(a + 256) & 1023] * SD) >> 14)) & XM;
  const sy = (y + ((SIN[a & 1023] * SD) >> 14)) & YM;
  return P[(sx >> 9) + ((sy >> 9) << 5)];
}

function drop(st, lx, ly) {
  const h = st.h;
  // roll down while the face is steeper than the soil stands
  for (let k = 0; k < 6; k++) {
    const c = h[ly * W + lx];
    const xl = (lx - 1) & (W - 1), xr = (lx + 1) & (W - 1), yu = (ly - 1) & (H - 1), yd = (ly + 1) & (H - 1);
    let bx = lx, by = ly, bv = c;
    let v = h[ly * W + xl];
    if (v < bv) { bv = v; bx = xl; by = ly; }
    v = h[ly * W + xr];
    if (v < bv) { bv = v; bx = xr; by = ly; }
    v = h[yu * W + lx];
    if (v < bv) { bv = v; bx = lx; by = yu; }
    v = h[yd * W + lx];
    if (v < bv) { bv = v; bx = lx; by = yd; }
    if (c - bv <= TALUS) break;
    lx = bx;
    ly = by;
  }
  for (let j = 0; j < 3; j++) {
    const row = ((ly + j - 1) & (H - 1)) * W;
    for (let i = 0; i < 3; i++) {
      const p = row + ((lx + i - 1) & (W - 1));
      const v = h[p] + KD[j * 3 + i];
      h[p] = v > HMAX ? HMAX : v;
    }
  }
}

function pick(st, lx, ly) {
  const h = st.h;
  // out of the open floor the soil comes from below, and the whole floor settles by it a row at a time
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

// slump: n impacts, each moving (diff - thr) * f / 512 of a LED's soil to its lowest neighbour
// (all over the floor, or with a band centre c, within 32 rows of it)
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
    }
  }
}

// the template on the pheromone grid: TM how readily a pellet is dropped (255 = fully), TP how readily one is
// picked up (64 = as usual), TZH the haze of the queen's or the trail pheromone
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

// one diffusion pass: dq/256 of the difference from four neighbours, kq/65536 lost, (ax, ay)/256 pulled from upwind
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
      v = v < 0 ? 0 : v > PMAX ? PMAX : v;
      dst[rc + cx] = v;
      sum += v;
    }
  }
  return sum;
}

function step(st) {
  st.tick = (st.tick + 1) | 0;
  const h = st.h, P = st.P;
  const emit = st.emit;

  // the workers
  for (let i = 0; i < st.n; i++) {
    const r = rng(st);
    let a = st.ah[i];
    const x = st.ax[i], y = st.ay[i];
    if (st.carry[i]) {
      const pc = sense(P, x, y, a), pl = sense(P, x, y, a - SA), pr = sense(P, x, y, a + SA);
      if (pc < pl || pc < pr) a += pl > pr ? -TURN : TURN;
      a += (r & 63) - 32;
    } else {
      const pc = sense(P, x, y, a), pl = sense(P, x, y, a - SA), pr = sense(P, x, y, a + SA);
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
    let k = (P[c] - ((ic * (st.mode & 1 ? 96 : 256)) >> 8) - st.bg) >> PSH;
    k = k < 0 ? 0 : k > 255 ? 255 : k;
    let ib = (ic - st.ibg) >> ISH;
    ib = ib < 0 ? 0 : ib > 255 ? 255 : ib;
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
      // down a gallery for soil and up again somewhere else: of two places, the one the template digs more
      let p = rng(st);
      const p2 = rng(st);
      if (st.TP[((p2 >> 9) & 31) + (((p2 >>> 26) & 63) << 5)] > st.TP[((p >> 9) & 31) + (((p >>> 26) & 63) << 5)]) p = p2;
      const ex = p & XM, ey = (p >>> 17) & YM;
      st.ax[i] = ex;
      st.ay[i] = ey;
      st.ah[i] = ((p ^ p2) >>> 4) & 1023;
      pick(st, ex >> 8, ey >> 8);
      st.carry[i] = 1;
    }
  }

  // the grids move every second step. Fresh cement gives off pheromone and dries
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
  // the pheromone: diffusion, decay, the wind; the crowding: wider, slower, no wind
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

  // the soil: faces too steep to stand slump; a shower slumps every slope
  slump(st, 8, TALUS, 256, -1000);
  // the floor settles by the soil taken from below: every LED once in 16 steps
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
  // a shower crosses the floor as a band of rows, from the top or from the bottom; the soil dries row by row
  const RW = st.rowWet;
  if (st.rainLeft > 0) {
    st.rainRow += st.rainV;
    const c = st.rainRow >> 8;
    slump(st, st.rainNow, 12, 192, c);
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

  // the queen, the food points and the wind move now and then
  if (--st.qT <= 0) {
    st.qtx = (12 + below(st, 40)) << 8;
    st.qty = (22 + below(st, 84)) << 8;
    st.qT = 2400 + below(st, 2400);
  }
  st.qx += st.qtx > st.qx ? Math.min(8, st.qtx - st.qx) : -Math.min(8, st.qx - st.qtx);
  st.qy += st.qty > st.qy ? Math.min(8, st.qty - st.qy) : -Math.min(8, st.qy - st.qty);
  if (--st.fT <= 0) {
    const j = below(st, 3);
    st.ftx[j] = (6 + below(st, 52)) << 8;
    st.fty[j] = (8 + below(st, 112)) << 8;
    st.fT = 1500 + below(st, 1500);
  }
  for (let j = 0; j < 3; j++) {
    st.fx[j] += st.ftx[j] > st.fx[j] ? Math.min(8, st.ftx[j] - st.fx[j]) : -Math.min(8, st.fx[j] - st.ftx[j]);
    st.fy[j] += st.fty[j] > st.fy[j] ? Math.min(8, st.fty[j] - st.fy[j]) : -Math.min(8, st.fy[j] - st.fty[j]);
  }
  if (--st.wT <= 0) {
    st.wta = st.wa + ((below(st, 768) - 384) << 4);
    st.wT = 2400 + below(st, 2400);
  }
  st.wa += st.wta > st.wa ? Math.min(6, st.wta - st.wa) : -Math.min(6, st.wa - st.wta);

  if ((st.tick & 7) === 0) template(st);
}

function prime(st) {
  st.seed = (rnd32() | 1) >>> 0;
  // the floor: two long gentle rolls at random phases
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
  template(st);
}

export function setup(params) {
  params.st = newState();
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  const kv = (input && input.knobValues) || [0, 2, 120, 0.06];
  const tpl = kv[0] < 0 ? 0 : kv[0] > 3 ? 3 : kv[0];
  const cem = kv[1] < 0 ? 0 : kv[1] > 4 ? 4 : kv[1];
  const wrk = kv[2] < 120 ? 120 : kv[2] > 480 ? 480 : kv[2];
  const rain = kv[3] < 0 ? 0 : kv[3] > 1 ? 1 : kv[3];

  let mode = Math.floor(tpl + 0.5);
  mode = mode > 3 ? 3 : mode;
  const modeChanged = mode !== st.mode;
  st.mode = mode;
  // Cement: the pheromone's decay a step from 700 in 2^16 at 0 up to 6200 at 4, each 1/64 of the range x1.035
  const cq = Math.floor(cem * 1024);
  let k = 700 << 4;
  for (let j = 0; j < cq >> 6; j++) k = (k * 1060) >> 10;
  k += ((((k * 1060) >> 10) - k) * (cq & 63)) >> 6;
  st.kq = k >> 4;
  st.emit = 2048 + 2 * cq;
  st.n = Math.floor(wrk);
  const rq = Math.floor(rain * 1024);
  st.rainGap = 3000 - ((2600 * rq) >> 10);
  st.rainImp = 400 + ((1100 * rq) >> 10);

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
  st.acc += us;
  while (st.acc >= STEP) {
    st.acc -= STEP;
    step(st);
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.primed) update(0, null, params);
  const st = params.st;
  const h = st.h, P = st.P, TZ_ = st.TZH;
  // under the rain cloud the sun goes: the light flattens and the shadows fade, and come back as it dries
  const sun = 255 - (st.wet >> 9);
  for (let i = 0; i < 512; i++) {
    const v = 30 + (((LIT[i] - 30) * (160 + ((sun * 96) >> 8))) >> 8);
    LITF[i] = v < 0 ? 0 : v > 63 ? 63 : v;
  }
  for (let i = 0; i < 64; i++) SHDF[i] = 64 - (((64 - SHD[i]) * (160 + ((sun * 96) >> 8))) >> 8);
  // the sun's height wanders on two slow clocks, so the shadows lengthen and shorten
  const slp = 96 + ((SIN[st.sa >>> 22] * 40) >> 14) + ((SIN[st.sb >>> 22] * 24) >> 14);
  // the haze of each pheromone cell
  const HZ = st.hz;
  for (let c = 0; c < CN; c++) {
    const z = (P[c] >> 11) + TZ_[c];
    HZ[c] = z > 60 ? 60 : z;
  }
  // the workers, marked for the pass below: the head (3 with a pellet) and the LED behind it
  // (in a shower they shelter underground)
  const mark = st.mark;
  for (let i = 0; i < (st.rainLeft > 0 ? 0 : st.n); i++) {
    const x = st.ax[i] >> 8, y = st.ay[i] >> 8, a = st.ah[i];
    const bx = (x - ((SIN[(a + 256) & 1023] + 8192) >> 14)) & (W - 1);
    const by = (y - ((SIN[a] + 8192) >> 14)) & (H - 1);
    if (!mark[by * W + bx]) mark[by * W + bx] = 2;
    mark[y * W + x] = st.carry[i] ? 3 : 1;
  }

  for (let y = 0; y < H; y++) {
    const ru = ((y - 1) & (H - 1)) * W, rc = y * W, rd = ((y + 1) & (H - 1)) * W;
    // the sun's line: from the left, carried in round the edge from the right half of the row
    let hor = 0;
    for (let x = 40; x < W; x++) {
      const v = h[rc + x];
      hor = hor - slp > v ? hor - slp : v;
    }
    const cr = (y >> 1) << 5;
    const wetv = st.rowWet[y] >> 7; // 0..511
    for (let x = 0; x < W; x++) {
      const v = h[rc + x];
      hor = hor - slp > v ? hor - slp : v;
      const dx = h[rc + ((x + 1) & (W - 1))] - h[rc + ((x - 1) & (W - 1))];
      const dy = h[rd + x] - h[ru + x];
      let s = ((dx * 3 + dy) >> 2) + 256;
      s = s < 0 ? 0 : s > 511 ? 511 : s;
      let l = LITF[s];
      let sh = (hor - v) >> 3;
      sh = sh > 63 ? 63 : sh;
      l = (l * SHDF[sh]) >> 6;
      let hb = v >> 8;
      hb = hb > 15 ? 15 : hb;
      const k = (hb * 64 + l) * 3;
      let r = COL[k], g = COL[k + 1], b = COL[k + 2];
      // the cement's warm haze
      const z = HZ[cr + (x >> 1)];
      r += z;
      g += (z * 140) >> 8;
      b += (z * 30) >> 8;
      // wet soil: darker, a sheen on faces to the sun; the tops dry first
      if (wetv > 0) {
        let w = wetv - (v >> 4);
        if (w > 0) {
          w = w > 255 ? 255 : w;
          const dk = 256 - ((w * 28) >> 8);
          r = (r * dk) >> 8;
          g = (g * dk) >> 8;
          b = (b * dk) >> 8;
          const sp = l > 40 ? ((l - 40) * w) >> 4 : 0;
          r += (sp * 200) >> 8;
          g += (sp * 190) >> 8;
          b += ((sp * 170) >> 8) + (w >> 4);
        }
      }
      // a worker: its head three quarters of the way to pale, the LED behind it half
      const mk = mark[rc + x];
      if (mk) {
        const f = mk === 1 ? 192 : mk === 2 ? 128 : 208;
        r += ((242 - r) * f) >> 8;
        g += ((226 - g) * f) >> 8;
        b += (((mk === 3 ? 150 : 196) - b) * f) >> 8;
        mark[rc + x] = 0;
      }
      display.setPixel(x, y, r > 255 ? 255 : r, g > 255 ? 255 : g, b > 255 ? 255 : b);
    }
  }
}
