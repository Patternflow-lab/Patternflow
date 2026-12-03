// ===== Patternflow pattern =====
// Title:   Error Diffusion
// Family:  errordiffusion
// Idea:    A slow landscape of soft lights is rounded to a few flat tones one cell at a time in a snake-like raster scan, and each rounding error is handed to the cells not yet visited by a kernel's weights, so the panel shows the worms, sand and strands that the kernel draws while the lights drift under it.
// Author:  patternflow-lab
// Date:    2026-12-03
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: error diffusion (Robert W. Floyd and Louis Steinberg, 1976, from memory); the wider kernels of Jarvis, Judice and Ninke (1976, from memory), Stucki (1981, from memory), Burkes (Daniel Burkes, 1988, from memory) and Sierra (Frankie Sierra, 1989, from memory); Atkinson's dither (Bill Atkinson, Macintosh, early 1980s, from memory); the serpentine scan (Robert Ulichney, 1987, from memory); the landscape, the strand kernel and the hysteresis original, pattern round 335
// Round:   335
// ===============================
// @matrix 64x128
// @knobs Kernel=0..6, Retain=0.5..1, Steps=-2..2, Cell=-1..2
//
// Knob 1: Kernel. The table of weights an error is handed out by, blended between seven neighbours with every blend summing to 1: 0 Floyd-Steinberg (4 neighbours, tight worms), 1 Atkinson, 2 Burkes, 3 Sierra, 4 Stucki, 5 Jarvis-Judice-Ninke (12 neighbours, fine sand) and 6 a strand kernel of my own that sends everything along the row, so the rows stop talking to each other and the grain pulls into long vertical stems. It opens at 0.
// Knob 2: Retain. The share of each rounding error that is handed on, 0.5 to 1. At 1, the opening, every error goes to a neighbour and the tones keep their share of the light; at 0.5 half of it is dropped, so light areas burn out to the top tone, dark ones sink to the bottom, and the middle shrinks to a thin rim of grain, the hard contrast of Atkinson's dither.
// Knob 3: Steps. How many flat tones the light is rounded to, from 2 at -2 to 6 at 2, opening at 4 (navy, teal, sand, warm white). Each is a tone of the fixed ramp, navy, blue, teal, sea green, sand, cream. At 2 the picture is a one-bit screen of navy and cream; at 6 the bands are so thin that the grain only shows on their edges.
// Knob 4: Cell. How many LEDs a cell is across, 1 at -1, 2 at 0, 3 at 1, 4 at 2, opening at 2. The scan, the kernel and the memory all run on cells, so a bigger cell is a coarser grid with fewer, larger worms; at 1 the grid is 8192 cells of single LEDs and the grain is fine noise.
//
// The picture. A 0 to 1 light field: four big soft lumps (a compact cubic falloff of squared distance, 30 to 44 LEDs across) wander and breathe over a slow slope and one ridge of light. Every part moves on clocks of its own (29 integer clocks of 38 to 187 s), so the same landscape never comes back.
// The scan. The grid is read row by row, left to right then right to left, the way a printer would. Each cell adds the error that reached it to its light, rounds the sum to the nearest tone, and passes the difference on by the kernel to the next cell of the row and the two rows below.
// The memory. A cell that is on the edge of two tones keeps the tone it had last frame unless the sum moves a fifth of a step past the middle, so a worm creeps by a cell at a time and does not boil.
//
// The device twin, error-diffusion.h, draws the same frames: everything is integer arithmetic on tables built at load (a sine, a falloff, a kernel for each of 256 settings of the Kernel knob), errors are 16-bit integers in thousandths of a tone step, and the clocks count microseconds.

const W = 64;
const H = 128;
const NB = 4;
const NP = 29;
const HYST = 200;
const BASE = 40;

// sine in Q14, 1024 steps a turn, as the rational Bhaskara approximation in integers
const SIN = new Int16Array(1024);
for (let p = 0; p < 1024; p++) {
  const x = p & 511, X = x * (512 - x), d = 327680 - X;
  const s = Math.floor((65536 * X + (d >> 1)) / d);
  SIN[p] = p < 512 ? s : -s;
}
// a lump's section against squared distance, Q10: (1 - s)^2 (1 + s) for s = d / r, a hill with a rounded point
const FALL = new Uint16Array(2049);
for (let i = 0; i < 1024; i++) {
  const s = Math.floor(Math.sqrt(i * 1024));
  FALL[i] = ((1024 - s) * (1024 - s) * (1024 + s)) >> 20;
}
// the light's contrast and soft limits, Q10: stretched 1.3 times about the middle, then eased into 0 and 1024 over 100 either side
const CURVE = new Uint16Array(1281);
for (let i = 0; i < 1281; i++) {
  const y = 512 + Math.floor(((i - 128 - 512) * 10) / 10), k = 100;
  let v;
  if (y < -k) v = 0;
  else if (y < k) v = Math.floor(((y + k) * (y + k)) / (4 * k));
  else if (y <= 1024 - k) v = y;
  else if (y <= 1024 + k) v = 1024 - Math.floor(((1024 + k - y) * (1024 + k - y)) / (4 * k));
  else v = 1024;
  CURVE[i] = v;
}
// the ridge's section against distance in eighths of an LED, Q10
const RID0 = new Uint16Array(128);
for (let k = 0; k < 128; k++) {
  const u = (k * k) >> 4;
  RID0[k] = ((1024 - u) * (1024 - u) * (1024 - u)) >> 20;
}

// the kernels, over twelve neighbours: (1,0) (2,0), then (-2..2, 1), then (-2..2, 2)
const TDX = [1, 2, -2, -1, 0, 1, 2, -2, -1, 0, 1, 2];
const TDY = [0, 0, 1, 1, 1, 1, 1, 2, 2, 2, 2, 2];
const KA = [
  [7, 0, 0, 3, 5, 1, 0, 0, 0, 0, 0, 0], // Floyd-Steinberg, 1976
  [1, 1, 0, 1, 1, 1, 0, 0, 0, 1, 0, 0], // Atkinson, early 1980s
  [8, 4, 2, 4, 8, 4, 2, 0, 0, 0, 0, 0], // Burkes, 1988
  [5, 3, 2, 4, 5, 4, 2, 0, 2, 3, 2, 0], // Sierra, 1989
  [8, 4, 2, 4, 8, 4, 2, 1, 2, 4, 2, 1], // Stucki, 1981
  [7, 5, 3, 5, 7, 5, 3, 1, 3, 5, 3, 1], // Jarvis, Judice and Ninke, 1976
  [12, 4, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], // strand, original
];
const KN = KA.map((k) => {
  const s = k.reduce((a, b) => a + b, 0);
  return k.map((v) => Math.floor((v * 65536) / s));
});
// for each of 256 settings of the knob: the blend of two neighbours, summing to 256, nonzero weights first
const TW = new Uint8Array(256 * 12);
const TI = new Uint8Array(256 * 12);
const TN = new Uint8Array(256);
for (let pos = 0; pos < 256; pos++) {
  const kq = pos * 6, seg = Math.floor(kq / 255), f = kq - seg * 255, b = seg < 6 ? seg + 1 : 6;
  const w = new Int32Array(12);
  let sum = 0;
  for (let t = 0; t < 12; t++) {
    const q = Math.floor(((255 - f) * KN[seg][t] + f * KN[b][t]) / 255);
    w[t] = (q + 128) >> 8;
    sum += w[t];
  }
  w[0] += 256 - sum;
  let n = 0;
  for (let t = 0; t < 12; t++)
    if (w[t] > 0) {
      TW[pos * 12 + n] = w[t];
      TI[pos * 12 + n] = t;
      n++;
    }
  TN[pos] = n;
}

// the tone ramp: navy, blue, teal, sea green, sand, cream; Steps picks from it
const RAMP = [14, 22, 74, 18, 66, 136, 16, 134, 142, 130, 190, 168, 224, 206, 176, 250, 244, 232];
const PICK = [[], [], [0, 5], [0, 2, 5], [0, 2, 4, 5], [0, 1, 2, 4, 5], [0, 1, 2, 3, 4, 5]];

// the clocks, in units of 2^32 per second of 1e6: periods of 4294.967 / inc seconds
const INC = [
  57, 73, 49, 83, 89, 41, 103, 67, 43, 79, 53, 97, 61, 71, 47, 101, 59, 107, 37, 109, 113, 31, 29, 91, 77, 39, 33, 51, 45,
];
// one lump: centre (LED), wander on two clocks each way (LED), radius (LED), breathing radius, level (Q10) and breathing level
const LUMP = [
  [20, 24, 14, 5, 20, 6, 36, 46, 6, 620, 140],
  [46, 52, 14, 5, 20, 6, 34, 46, 6, 600, 140],
  [18, 84, 14, 5, 20, 6, 38, 48, 6, 620, 140],
  [46, 110, 14, 5, 20, 6, 34, 44, 6, 600, 140],
];

const rnd32 = () => Math.floor(Math.random() * 4294967296);

function newState() {
  const st = {
    cell: 0, gw: 0, gh: 0, S: 0, pos: -1, ret: 256,
    T: new Uint8Array(W * H),
    GX: new Uint8Array(W), GY: new Uint8Array(H),
    X8: new Int16Array(W), Y8: new Int16Array(H),
    IX: new Int16Array(NB * W), IY: new Int16Array(NB * H),
    SLX: new Int16Array(W), SLY: new Int16Array(H),
    RXg: new Int16Array(W), RYg: new Int16Array(H),
    RID: new Int16Array(128),
    E: [new Int16Array(W + 4), new Int16Array(W + 4), new Int16Array(W + 4)],
    ph: new Uint32Array(NP),
    pal: new Uint8Array(18),
    amp: new Int32Array(NB),
    tw: new Int32Array(12), tdy: new Int32Array(12), tdxF: new Int32Array(12), tdxR: new Int32Array(12), tn: 0,
    ready: false,
  };
  for (let k = 0; k < NP; k++) st.ph[k] = rnd32();
  return st;
}

// the grid of cells for c LEDs a side, centred on the panel; every cell starts without a memory
function cut(st, c) {
  const gw = Math.floor((W + c - 1) / c), gh = Math.floor((H + c - 1) / c);
  const ox = (gw * c - W) >> 1, oy = (gh * c - H) >> 1;
  st.cell = c;
  st.gw = gw;
  st.gh = gh;
  for (let x = 0; x < W; x++) st.GX[x] = Math.floor((x + ox) / c);
  for (let y = 0; y < H; y++) st.GY[y] = Math.floor((y + oy) / c);
  for (let i = 0; i < gw; i++) st.X8[i] = 8 * (i * c - ox) + 4 * c;
  for (let i = 0; i < gh; i++) st.Y8[i] = 8 * (i * c - oy) + 4 * c;
  st.T.fill(255);
}

function tones(st, S) {
  st.S = S;
  const pick = PICK[S];
  for (let j = 0; j < S; j++) for (let c = 0; c < 3; c++) st.pal[j * 3 + c] = RAMP[pick[j] * 3 + c];
  st.T.fill(255);
}

export function setup(params) {
  params.st = newState();
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  const kv = (input && input.knobValues) || [0, 1, 0, 0];
  const kernel = kv[0] < 0 ? 0 : kv[0] > 6 ? 6 : kv[0];
  const retain = kv[1] < 0.5 ? 0.5 : kv[1] > 1 ? 1 : kv[1];
  const steps = kv[2] < -2 ? -2 : kv[2] > 2 ? 2 : kv[2];
  const cellk = kv[3] < -1 ? -1 : kv[3] > 2 ? 2 : kv[3];
  const pos = Math.floor(kernel * 42.5 + 0.5);
  const ret = Math.floor(retain * 256 + 0.5);
  const S = 4 + Math.floor(steps + 0.5);
  const c = 2 + Math.floor(cellk + 0.5);
  if (c !== st.cell) cut(st, c);
  if (S !== st.S) tones(st, S);

  // the kernel for this frame: its nonzero weights scaled by Retain
  const n = TN[pos];
  st.tn = n;
  for (let k = 0; k < n; k++) {
    const t = TI[pos * 12 + k];
    st.tw[k] = (TW[pos * 12 + k] * ret + 128) >> 8;
    st.tdy[k] = TDY[t];
    st.tdxF[k] = TDX[t];
    st.tdxR[k] = -TDX[t];
  }

  const us = Math.round(dt * 1e6);
  const ph = st.ph;
  for (let k = 0; k < NP; k++) ph[k] = (ph[k] + us * INC[k]) >>> 0;
  const sn = (k) => SIN[ph[k] >>> 22];
  const gw = st.gw, gh = st.gh, X8 = st.X8, Y8 = st.Y8;

  // the lumps: where they stand, how wide, how bright, as tables along each axis
  for (let b = 0; b < NB; b++) {
    const L = LUMP[b], q = b * 6;
    const cx = L[0] * 8 + ((L[2] * 8 * sn(q)) >> 14) + ((L[3] * 8 * sn(q + 1)) >> 14);
    const cy = L[1] * 8 + ((L[4] * 8 * sn(q + 2)) >> 14) + ((L[5] * 8 * sn(q + 3)) >> 14);
    const rx = L[6] * 8 + ((L[8] * 8 * sn(q + 4)) >> 14);
    const ry = L[7] * 8 + ((L[8] * 8 * sn(q + 4)) >> 14);
    st.amp[b] = L[9] + ((L[10] * sn(q + 5)) >> 14);
    const rx2 = rx * rx, ry2 = ry * ry;
    for (let i = 0; i < gw; i++) {
      const d = X8[i] - cx, a = d < 0 ? -d : d;
      st.IX[b * W + i] = a >= rx ? 1024 : Math.floor((a * a * 1024) / rx2);
    }
    for (let i = 0; i < gh; i++) {
      const d = Y8[i] - cy, a = d < 0 ? -d : d;
      st.IY[b * H + i] = a >= ry ? 1024 : Math.floor((a * a * 1024) / ry2);
    }
  }
  // the slope: a tilt of the whole field whose direction wanders
  {
    const th = (200 + ((150 * sn(24)) >> 14)) & 1023;
    const as = 560 + ((200 * sn(25)) >> 14);
    const kx = (as * SIN[(th + 256) & 1023]) >> 14, ky = (as * SIN[th]) >> 14;
    for (let i = 0; i < gw; i++) st.SLX[i] = ((X8[i] - 256) * kx) >> 10;
    for (let i = 0; i < gh; i++) st.SLY[i] = ((Y8[i] - 512) * ky) >> 10;
  }
  // the ridge: a band of light, 28 LEDs across, whose angle, place and strength wander
  {
    const al = (130 + ((190 * sn(26)) >> 14)) & 1023;
    const cr = (SIN[(al + 256) & 1023] * 683) >> 10, sr = (SIN[al] * 683) >> 10;
    const rho = (30 * 8 * sn(27)) >> 14;
    const ar = 220 + ((200 * sn(28)) >> 14);
    for (let i = 0; i < gw; i++) st.RXg[i] = ((X8[i] - 256) * cr) >> 14;
    for (let i = 0; i < gh; i++) st.RYg[i] = (((Y8[i] - 512) * sr) >> 14) - rho;
    for (let k = 0; k < 128; k++) st.RID[k] = (RID0[k] * ar) >> 10;
  }

  // the scan
  const T = st.T, E = st.E, tw = st.tw, tdy = st.tdy, IX = st.IX, IY = st.IY;
  const a0 = st.amp[0], a1 = st.amp[1], a2 = st.amp[2], a3 = st.amp[3];
  for (let r = 0; r < 3; r++) E[r].fill(0);
  const S1 = S - 1, top = S - 2;
  for (let gy = 0; gy < gh; gy++) {
    const rev = gy & 1;
    const y0 = IY[gy], y1 = IY[H + gy], y2 = IY[2 * H + gy], y3 = IY[3 * H + gy];
    const sly = st.SLY[gy], ryg = st.RYg[gy];
    const tdx = rev ? st.tdxR : st.tdxF;
    const e0 = E[0], base = gy * gw;
    for (let s = 0; s < gw; s++) {
      const gx = rev ? gw - 1 - s : s;
      // the light here, Q10 of full scale
      let v = BASE + ((a0 * FALL[IX[gx] + y0] + a1 * FALL[IX[W + gx] + y1] + a2 * FALL[IX[2 * W + gx] + y2] + a3 * FALL[IX[3 * W + gx] + y3]) >> 10);
      v += st.SLX[gx] + sly;
      let t = st.RXg[gx] + ryg;
      t = t < 0 ? -t : t;
      v += st.RID[t > 127 ? 127 : t];
      v += 128;
      v = CURVE[v < 0 ? 0 : v > 1280 ? 1280 : v];
      // round it with what has reached this cell, leaning to last frame's tone
      const vp = v * S1 + e0[gx + 2];
      let j0 = vp >> 10;
      j0 = j0 < 0 ? 0 : j0 > top ? top : j0;
      const p = T[base + gx];
      const th = p === 255 ? 512 : p > j0 ? 512 - HYST : 512 + HYST;
      const j = vp - (j0 << 10) >= th ? j0 + 1 : j0;
      T[base + gx] = j;
      let e = vp - (j << 10);
      e = e < -1024 ? -1024 : e > 1024 ? 1024 : e;
      for (let k = 0; k < n; k++) E[tdy[k]][gx + 2 + tdx[k]] += (e * tw[k] + 128) >> 8;
    }
    // the next row's errors become this row's
    const spent = E[0];
    E[0] = E[1];
    E[1] = E[2];
    E[2] = spent;
    spent.fill(0);
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.gw) update(0, null, params);
  const st = params.st;
  const T = st.T, pal = st.pal, gw = st.gw;
  for (let y = 0; y < H; y++) {
    const base = st.GY[y] * gw;
    for (let x = 0; x < W; x++) {
      const k = T[base + st.GX[x]] * 3;
      display.setPixel(x, y, pal[k], pal[k + 1], pal[k + 2]);
    }
  }
}
