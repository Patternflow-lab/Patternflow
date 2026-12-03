// ===== Patternflow pattern =====
// Title:   Error Diffusion
// Family:  errordiffusion
// Idea:    A slow landscape of soft lights is rounded to a few flat tones one cell at a time in a snake-like raster scan, and each rounding error is handed to the cells not yet visited by a kernel's weights, so the panel shows the worms and strands that the kernel draws while the lights drift under it.
// Author:  patternflow-lab
// Date:    2026-12-03
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: error diffusion (Robert W. Floyd and Louis Steinberg, 1976, from memory); the wider kernels of Jarvis, Judice and Ninke (1976, from memory), Stucki (1981, from memory), Burkes (Daniel Burkes, 1988, from memory) and Sierra (Frankie Sierra, 1989, from memory); Atkinson's dither (Bill Atkinson, Macintosh, early 1980s, from memory); the serpentine scan (Robert Ulichney, 1987, from memory); the landscape, the strand kernel and the hysteresis original, pattern round 335
// Round:   335
// ===============================
// @matrix 64x128
// @knobs Kernel=0..6, Retain=0.5..1, Steps=-1..3, Cell=-1..2
//
// Knob 1: Kernel. The table of weights an error is handed out by, blended between seven neighbours so that every blend sums to 1: 0 Floyd-Steinberg (4 neighbours: scattered dots and short runs), 1 Atkinson (6), 2 Burkes (7), 3 Sierra (10), 4 Stucki (12), 5 Jarvis-Judice-Ninke (12: the dots join into curling strokes) and 6 a strand kernel of my own that hands the error only to the row below, half of it straight down, so the cells of a row never talk to each other and the grain lines up into long horizontal bars. 64 settings between 0 and 6. It opens at 0.
// Knob 2: Retain. The share of each rounding error that is handed on, 0.5 to 1. At 1, the opening, every error goes to a neighbour and the tones keep their share of the light; at 0.5 half of it is dropped, so the edges between tones turn hard and the grain thins to a narrow rim. Atkinson's own dither drops a quarter, which is Kernel 1 with Retain 0.75.
// Knob 3: Steps. How many flat tones the light is rounded to, 2 at -1 to 6 at 3, opening at 0, which is 3: navy, teal and cream. The six tones of the ramp are navy, blue, teal, sea green, sand and cream, and fewer are taken from it as Steps comes down (4 drops blue and sea green, 2 keeps navy and cream). At 2 the picture is a one-bit screen; at 6 the bands are so thin that the grain shows only on their edges.
// Knob 4: Cell. How many LEDs a cell is across, 1 at -1 to 4 at 2, opening at 0.06, which is 2 (32 by 64 cells). The scan, the kernel and the memory all run on cells, so a bigger cell is a coarser grid with fewer, larger worms; at 1 there are 8192 cells and the grain is fine; at 3 the grid is 22 by 43 and its edge cells are cut short, at 4 it is 16 by 32.
//
// The picture. A 0 to 1 light field: four soft lumps (a falloff of squared distance, 34 to 38 LEDs across and 44 to 48 tall at half height) wander and breathe over a slow slope and one ridge of light about 22 LEDs across. Every part moves on clocks of its own (29 integer clocks of 38 to 148 s), so the same landscape never comes back. The light is read on a grid of its own, as coarse as the cells but never finer than 2 LEDs, so at Cell 1 each reading is shared by a block of 2 by 2 cells.
// The scan. The grid is read row by row, left to right then right to left, the way a printer would. Each cell adds the error that reached it to its light, rounds the sum to the nearest tone, and passes the difference on by the kernel to the next cells of the row and to the two rows below.
// The memory. A cell that is near the edge of two tones keeps the tone it had last frame unless the sum is 240 of 1024, about a quarter of a step, past the halfway line, so a worm creeps by a cell at a time and does not boil.
//
// The device twin, error-diffusion.h, draws the same frames: everything is integer arithmetic on tables built at load (a sine, a falloff, a soft limit, a ridge and a kernel for each of 64 settings of the Kernel knob), errors are 16-bit integers in thousandths of a tone step (1024 to a step), and the clocks count microseconds.

const W = 64;
const H = 128;
const NB = 4;
const NP = 29;
const HYST = 240;
const BASE = 170;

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
// the light's soft limits, Q10: straight in the middle, eased into 0 and 1024 over 128 either side
const CURVE = new Uint16Array(1281);
for (let i = 0; i < 1281; i++) {
  const x = i - 128, k = 128;
  if (x < k) CURVE[i] = Math.floor(((x + k) * (x + k)) / (4 * k));
  else if (x > 1024 - k) CURVE[i] = 1024 - Math.floor(((1024 + k - x) * (1024 + k - x)) / (4 * k));
  else CURVE[i] = x;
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
  [0, 0, 0, 2, 6, 2, 0, 0, 0, 2, 0, 0], // strand, original
];
const KN = KA.map((k) => {
  const s = k.reduce((a, b) => a + b, 0);
  return k.map((v) => Math.floor((v * 65536) / s));
});
// for each of 64 settings of the knob: the blend of two neighbours, summing to 256, nonzero weights first
const TW = new Uint8Array(64 * 12);
const TI = new Uint8Array(64 * 12);
const TN = new Uint8Array(64);
for (let pos = 0; pos < 64; pos++) {
  const kq = pos * 6, seg = Math.floor(kq / 63), f = kq - seg * 63, b = seg < 6 ? seg + 1 : 6;
  const w = new Int32Array(12);
  let sum = 0, big = 0;
  for (let t = 0; t < 12; t++) {
    const q = Math.floor(((63 - f) * KN[seg][t] + f * KN[b][t]) / 63);
    w[t] = (q + 128) >> 8;
    sum += w[t];
    if (w[t] > w[big]) big = t;
  }
  w[big] += 256 - sum;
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
const RAMP = [8, 14, 50, 14, 58, 128, 16, 128, 136, 120, 180, 160, 206, 186, 150, 255, 250, 238];
const PICK = [[], [], [0, 5], [0, 2, 5], [0, 2, 4, 5], [0, 1, 2, 4, 5], [0, 1, 2, 3, 4, 5]];

// the clocks, in units of 2^32 per second of 1e6: periods of 4294.967 / inc seconds
const INC = [
  57, 73, 49, 83, 89, 41, 103, 67, 43, 79, 53, 97, 61, 71, 47, 101, 59, 107, 37, 109, 113, 31, 29, 91, 77, 39, 33, 51, 45,
];
// one lump: centre (LED), wander on two clocks each way (LED), radius (LED), breathing radius, level (Q10) and breathing level
const LUMP = [
  [20, 24, 14, 5, 20, 6, 36, 46, 6, 680, 150],
  [46, 52, 14, 5, 20, 6, 34, 46, 6, 660, 150],
  [18, 84, 14, 5, 20, 6, 38, 48, 6, 680, 150],
  [46, 110, 14, 5, 20, 6, 34, 44, 6, 660, 150],
];

const rnd32 = () => Math.floor(Math.random() * 4294967296);

function newState() {
  const st = {
    cell: 0, gw: 0, gh: 0, fw: 0, fh: 0, S: 0, pos: -1, ret: 256,
    T: new Uint8Array(W * H),
    GX: new Uint8Array(W), GY: new Uint8Array(H),
    X8: new Int16Array(W), Y8: new Int16Array(H),
    IX: new Int16Array(NB * W), IY: new Int16Array(NB * H),
    SLX: new Int16Array(W), SLY: new Int16Array(H),
    RXg: new Int16Array(W), RYg: new Int16Array(H),
    RID: new Int16Array(128),
    VR: new Int16Array(W),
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

// the grid of cells for c LEDs a side, centred on the panel; every cell starts without a memory.
// The light is read on a grid of its own, as coarse as the cells but never finer than 2 LEDs,
// so at Cell 1 each reading of the light is shared by a block of 2 by 2 cells.
function cut(st, c) {
  const gw = Math.floor((W + c - 1) / c), gh = Math.floor((H + c - 1) / c);
  const ox = (gw * c - W) >> 1, oy = (gh * c - H) >> 1;
  const f = c < 2 ? 2 : c;
  const fw = Math.floor((W + f - 1) / f), fh = Math.floor((H + f - 1) / f);
  const fx = (fw * f - W) >> 1, fy = (fh * f - H) >> 1;
  st.cell = c;
  st.gw = gw;
  st.gh = gh;
  st.fw = fw;
  st.fh = fh;
  for (let x = 0; x < W; x++) st.GX[x] = Math.floor((x + ox) / c);
  for (let y = 0; y < H; y++) st.GY[y] = Math.floor((y + oy) / c);
  for (let i = 0; i < fw; i++) st.X8[i] = 8 * (i * f - fx) + 4 * f;
  for (let i = 0; i < fh; i++) st.Y8[i] = 8 * (i * f - fy) + 4 * f;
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
  const steps = kv[2] < -1 ? -1 : kv[2] > 3 ? 3 : kv[2];
  const cellk = kv[3] < -1 ? -1 : kv[3] > 2 ? 2 : kv[3];
  const pos = Math.floor(kernel * 10.5 + 0.5);
  const ret = Math.floor(retain * 256 + 0.5);
  const S = 3 + Math.floor(steps + 0.5);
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
  const gw = st.gw, gh = st.gh, fw = st.fw, fh = st.fh, X8 = st.X8, Y8 = st.Y8;

  // the lumps: where they stand, how wide, how bright, as tables along each axis
  for (let b = 0; b < NB; b++) {
    const L = LUMP[b], q = b * 6;
    const cx = L[0] * 8 + ((L[2] * 8 * sn(q)) >> 14) + ((L[3] * 8 * sn(q + 1)) >> 14);
    const cy = L[1] * 8 + ((L[4] * 8 * sn(q + 2)) >> 14) + ((L[5] * 8 * sn(q + 3)) >> 14);
    const rx = L[6] * 8 + ((L[8] * 8 * sn(q + 4)) >> 14);
    const ry = L[7] * 8 + ((L[8] * 8 * sn(q + 4)) >> 14);
    st.amp[b] = L[9] + ((L[10] * sn(q + 5)) >> 14);
    const rx2 = rx * rx, ry2 = ry * ry;
    for (let i = 0; i < fw; i++) {
      const d = X8[i] - cx, a = d < 0 ? -d : d;
      st.IX[b * W + i] = a >= rx ? 1024 : Math.floor((a * a * 1024) / rx2);
    }
    for (let i = 0; i < fh; i++) {
      const d = Y8[i] - cy, a = d < 0 ? -d : d;
      st.IY[b * H + i] = a >= ry ? 1024 : Math.floor((a * a * 1024) / ry2);
    }
  }
  // the slope: a tilt of the whole field whose direction wanders
  {
    const th = (200 + ((150 * sn(24)) >> 14)) & 1023;
    const as = 560 + ((200 * sn(25)) >> 14);
    const kx = (as * SIN[(th + 256) & 1023]) >> 14, ky = (as * SIN[th]) >> 14;
    for (let i = 0; i < fw; i++) st.SLX[i] = ((X8[i] - 256) * kx) >> 10;
    for (let i = 0; i < fh; i++) st.SLY[i] = ((Y8[i] - 512) * ky) >> 10;
  }
  // the ridge: a band of light, about 22 LEDs across, whose angle, place and strength wander
  {
    const al = (130 + ((190 * sn(26)) >> 14)) & 1023;
    const cr = (SIN[(al + 256) & 1023] * 683) >> 10, sr = (SIN[al] * 683) >> 10;
    const rho = (30 * 8 * sn(27)) >> 14;
    const ar = 220 + ((200 * sn(28)) >> 14);
    for (let i = 0; i < fw; i++) st.RXg[i] = ((X8[i] - 256) * cr) >> 14;
    for (let i = 0; i < fh; i++) st.RYg[i] = (((Y8[i] - 512) * sr) >> 14) - rho;
    for (let k = 0; k < 128; k++) st.RID[k] = (RID0[k] * ar) >> 10;
  }

  // the scan
  const T = st.T, E = st.E, tw = st.tw, tdy = st.tdy, IX = st.IX, IY = st.IY, VR = st.VR;
  const a0 = st.amp[0], a1 = st.amp[1], a2 = st.amp[2], a3 = st.amp[3];
  for (let r = 0; r < 3; r++) E[r].fill(0);
  const S1 = S - 1, top = S - 2;
  const sh = c < 2 ? 1 : 0;
  for (let gy = 0; gy < gh; gy++) {
    // the light along this row of the light's grid, Q10 of full scale; at Cell 1 every other row shares it
    if (!sh || !(gy & 1)) {
      const fy = gy >> sh;
      const y0 = IY[fy], y1 = IY[H + fy], y2 = IY[2 * H + fy], y3 = IY[3 * H + fy];
      const sly = st.SLY[fy], ryg = st.RYg[fy];
      for (let fx = 0; fx < fw; fx++) {
        let v = BASE + ((a0 * FALL[IX[fx] + y0] + a1 * FALL[IX[W + fx] + y1] + a2 * FALL[IX[2 * W + fx] + y2] + a3 * FALL[IX[3 * W + fx] + y3]) >> 10);
        v += st.SLX[fx] + sly;
        let t = st.RXg[fx] + ryg;
        t = t < 0 ? -t : t;
        v += st.RID[t > 127 ? 127 : t];
        v += 128;
        VR[fx] = CURVE[v < 0 ? 0 : v > 1280 ? 1280 : v];
      }
    }
    const rev = gy & 1;
    const tdx = rev ? st.tdxR : st.tdxF;
    const e0 = E[0], base = gy * gw;
    for (let s = 0; s < gw; s++) {
      const gx = rev ? gw - 1 - s : s;
      // round the light with what has reached this cell, leaning to last frame's tone
      const vp = VR[gx >> sh] * S1 + e0[gx + 2];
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
