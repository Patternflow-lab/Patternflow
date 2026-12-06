// ===== Patternflow pattern =====
// Title:   Culm
// Family:  bamboo
// Idea:    A bamboo grove seen against a low sun, six ranks of stems from a pale haze-washed rank far back to a dark blurred stem at the glass, each stem a drifting culm with joints and a gold rim of bloom, while gusts cross the grove as slow fronts that lean the stems in turn and let them ring back.
// Author:  patternflow-lab
// Date:    2026-12-06
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: damped bending of a standing stem under a gust front, one oscillator per culm; painter's order with aerial perspective; the drawing original, pattern round 369
// Round:   369
// ===============================
// @matrix 64x128
// @knobs Grove=-1..1, Gust=0..4, Haze=-1..1, Sun=0..1
//
// Knob 1: Grove. How many stems stand. At -1 a few fat stems stand far apart and the sun fills the gaps; at 0, the opening, a grove with a bright lane or two; at 1 a thicket where every rank is full and only slivers of the sun get through. Stems grow in from thin as the knob passes them, none pops.
// Knob 2: Gust. How hard the wind blows. At 0 the grove hangs still and only a faint breath moves it; at 2, the opening, gust fronts lean the near stems a few LEDs and the far ones less; at 4 every front bends the grove half over and it rings for seconds.
// Knob 3: Haze. How much air stands between the ranks. At -1 the air is clear, the far ranks are as dark as the near ones and the sun is a hard disc; at 0, the opening, the far ranks go gold-green and the glare spreads; at 1 the haze is thick and the sunbeams show between the stems.
// Knob 4: Sun. How high the sun stands behind the grove. At 0 it hangs low, orange, a disc in the stems; at 0.06, the opening, it sits a hand above the middle; at 1 it is overhead, beyond the top of the panel, and pale light falls in shafts between the stems.
//
// The grove. Sixty-four stems in six ranks, from twenty-two thin ones at the back to three wide ones at the front, placed once at load from one 32-bit draw. Each has its own lean, a slow wobble, a spacing of joints and a natural period of swing. Knob 1 turns stems on by a rank of their own, so the set thins evenly.
//
// The wind. Three gust fronts cross the panel left to right on clocks of 60, 80 and 116 seconds, each with its own slow strength, so now and then two meet and the grove bends further than any one of them would send it. Each stem is a damped oscillator and rings back after a front passes. A faint breath runs through all of them out of step.
//
// The light. A glare table around the sun, two layers of fan-shaped beams drifting on their own clocks, a haze palette from deep green through gold to white, and a mist of 81 nodes on a nine by nine grid that each swing on two rates of their own between 13 and 85 seconds a turn, so the light between the stems drifts in patches and no two frames a minute apart are alike. A stem is its dark body, a rim that takes its colour from the haze behind it, and the haze mixed in by rank, so the far stems are pale and the near ones black.
//
// The device twin, culm.h, draws the same frames: every clock is a 32-bit integer in microseconds, the oscillators step in fixed 8 ms steps in integers, and the one random draw is made by esp_random() where this draws Math.random().

const W = 64;
const H = 128;
const NL = 6;
const NC = 64;
const STEP_US = 8000;

// sine in Q14, 1024 steps a turn, from Bhaskara's rational approximation in integers (within 0.2%),
// so that the table is the same bit for bit on the device and in the browser
const SIN = new Int32Array(1024);
for (let i = 0; i < 512; i++) {
  const v = i * (512 - i);
  const q = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = q;
  SIN[i + 512] = -q;
}

// the ranks, back to front: stems in the thicket, width in Q4 LEDs, edge softness in Q4 (half ramp), sway scale in Q8, fog in Q8
const LN = [22, 16, 11, 7, 5, 3];
const LW = [30, 44, 62, 86, 118, 172];
const LS = [8, 10, 14, 20, 28, 48];
const LA = [90, 140, 205, 282, 384, 560];
const LF = [110, 84, 58, 36, 20, 8];
const LSH = [40, 34, 24, 12, 4, 0]; // the softness the haze adds, by rank, in Q4 at full haze
const SOFT = [0, 0, 0, 0, 0, 0]; // edge softness this frame
const IS = [0, 0, 0, 0, 0, 0]; // 32768 / softness this frame, by rank
// a stem's lit side and its shadow side by rank
const LIT = [
  [40, 86, 46],
  [30, 70, 34],
  [20, 52, 24],
  [13, 36, 16],
  [8, 24, 10],
  [4, 12, 6],
];
const SHD = [
  [12, 30, 18],
  [9, 22, 13],
  [6, 16, 9],
  [4, 11, 6],
  [2, 7, 4],
  [1, 3, 2],
];

const BX = new Int16Array(NC); // base centre, Q4 LEDs
const WQ = new Int16Array(NC); // width, Q4
const LY = new Uint8Array(NC); // rank
const RK = new Uint8Array(NC); // the order stems switch on in
const LEAN = new Int16Array(NC); // lean over the whole height, Q4
const CUR = new Int16Array(NC); // wobble amplitude, Q4
const CPH = new Uint16Array(NC);
const CFQ = new Uint8Array(NC);
const NODEM = new Uint32Array(NC * 4); // a bit a row: this row is a joint
const W2 = new Int32Array(NC); // omega squared, Q8
const CZ = new Int32Array(NC); // damping, Q8
const TPH = new Uint16Array(NC); // the stem's own turn in the breath
const D = new Int32Array(NC); // tip displacement, Q8 LEDs
const V = new Int32Array(NC); // its speed, Q8 LEDs a second
const P = new Int16Array(NC); // how far on this stem is, 0..255, this frame
const TIP = new Int32Array(NC); // tip displacement as drawn, Q4

const BEND = new Int16Array(H); // how a stem bends by row, 0 at the foot to 256 at the top
const TAPER = new Int16Array(H); // width by row
const RCP = new Int32Array(256); // reciprocal for the fan of beams
const RHW = new Int32Array(1024); // reciprocal of a half width in Q4, Q16
const GLT = new Uint8Array(1024); // glare by squared distance over 16
const BEAM = new Uint8Array(256);
const LEAFT = new Uint8Array(1024); // a 32 by 32 tile of leaf and gap, 0..255
const BEAM2 = new Uint8Array(256);
// the mist: a grid of nine by nine nodes, eight LEDs across and sixteen down, each swinging on two clocks of its own
const GP = new Int32Array(81);
const NV = new Int32Array(9);
const MA = new Uint32Array(81), MB = new Uint32Array(81), PA0 = new Uint32Array(81), PB0 = new Uint32Array(81);
const HR = new Uint8Array(256);
const HG = new Uint8Array(256);
const HB = new Uint8Array(256);
const DX2 = new Int32Array(W);
const ROW = new Int32Array(W * 3);
const COL = new Int32Array(12); // a stem's four band colours on this row
const FOG = new Int32Array(NL);
const FB = new Uint8Array(W * H * 3); // what the panel gets every frame
const BGFB = new Uint8Array(W * H * 3); // the haze and the far ranks, a row at a time

// the band lightness across a stem, shadow edge to lit edge, and the rim on the lit edge
const LTB = [34, 92, 160, 232];
const RIMT = [24, 0, 0, 200];
const NF = 49; // stems 0..48 are the three far ranks, drawn into BGFB; the rest are drawn over it

// per-frame values the row functions read
let LJX = 0;
let PM = 0;
// the leaf fall: ten leaves that let go one after another once every 148 seconds and drift down through the grove
const NLF = 10;
const LX = new Int32Array(NLF), LR = new Int32Array(NLF), LP = new Int32Array(NLF);
let SX = 0, SY = 0, GK = 0, BK = 0, BP1 = 0, BP2 = 0, RDY2 = 0, RRCP = 0, RRB = 0;

let rs = 1;
const rnd = () => {
  rs = (rs ^ (rs << 13)) >>> 0;
  rs = (rs ^ (rs >>> 17)) >>> 0;
  rs = (rs ^ (rs << 5)) >>> 0;
  return rs;
};
const rnd32 = () => Math.floor(Math.random() * 4294967296);

const lerp = (a, b, t) => a + (((b - a) * t) >> 8);

// one stop of a palette at index i, into tr, tg, tbl
let tr = 0, tg = 0, tbl = 0;
function stopAt(stops, i) {
  let s = 0;
  while (s < stops.length - 2 && i > stops[s + 1][0]) s++;
  const a = stops[s], b = stops[s + 1];
  const span = b[0] - a[0];
  const t = span > 0 ? (((i - a[0]) * 256) / span) | 0 : 0;
  tr = lerp(a[1], b[1], t);
  tg = lerp(a[2], b[2], t);
  tbl = lerp(a[3], b[3], t);
}

// the haze palette by the sun: low, middle, high
const HAZE = [
  [[0, 3, 7, 4], [50, 12, 28, 12], [100, 52, 70, 28], [150, 128, 128, 52], [200, 208, 184, 96], [235, 250, 228, 160], [255, 255, 250, 222]],
  [[0, 3, 9, 8], [50, 10, 32, 24], [100, 40, 84, 40], [150, 104, 138, 52], [200, 190, 200, 96], [235, 248, 240, 170], [255, 255, 252, 232]],
  [[0, 3, 10, 12], [50, 9, 38, 34], [100, 30, 96, 64], [150, 84, 152, 80], [200, 168, 214, 130], [235, 230, 246, 196], [255, 255, 255, 242]],
];

function vdc(k) {
  let r = 0, f = 128;
  while (k > 0) {
    if (k & 1) r += f;
    k >>= 1;
    f >>= 1;
  }
  return r;
}

function build(seed) {
  rs = (seed | 1) >>> 0;
  for (let i = 0; i < 8; i++) rnd();
  let c = 0;
  for (let l = 0; l < NL; l++) {
    const n = LN[l];
    const gap = (1216 / n) | 0;
    for (let k = 0; k < n; k++) {
      LY[c] = l;
      const jm = (gap * 7 / 10) | 0;
      const jit = (rnd() % jm) - (jm >> 1);
      BX[c] = -40 + k * gap + (gap >> 1) + jit;
      WQ[c] = LW[l] + (rnd() % (LW[l] >> 2)) - (LW[l] >> 3);
      RK[c] = vdc(k) + (l * 29) % 31;
      LEAN[c] = (rnd() % 120) - 60;
      CUR[c] = 4 + (rnd() % (6 + l * 2));
      CPH[c] = rnd() & 1023;
      CFQ[c] = 3 + (rnd() % 4);
      const sp = 11 + l * 2 + (rnd() % 9);
      const off = rnd() % 30;
      for (let y = 0; y < H; y++) if ((off + y) % sp < 1 + (l >> 1)) NODEM[c * 4 + (y >> 5)] |= 1 << (y & 31);
      const fi = rnd() % 16;
      W2[c] = 2048 + fi * 280;
      CZ[c] = 170 + fi * 9;
      TPH[c] = rnd() & 1023;
      D[c] = 0;
      V[c] = 0;
      c++;
    }
  }
  for (let y = 0; y < H; y++) {
    const u = (127 - y) * 256;
    const q = (u / 127) | 0;
    BEND[y] = (q * q) >> 8;
    TAPER[y] = 232 + ((y * 48) >> 7);
  }
  for (let i = 0; i < 256; i++) RCP[i] = i > 0 ? Math.floor(65536 / i) : 65536;
  for (let i = 1; i < 1024; i++) RHW[i] = Math.floor(65536 / i);
  RHW[0] = 65536;
  // glare: a broad halo and a hard core, both rational so they are the same on the device
  for (let i = 0; i < 1024; i++) {
    const r2 = i * 16;
    const halo = Math.floor((255 * 700) / (700 + r2));
    const k = Math.floor((255 * 30) / (30 + r2));
    const core = (k * k) >> 8;
    const g = ((halo * 170) >> 8) + core;
    GLT[i] = g > 255 ? 255 : g;
  }
  // two scales of fan beams: smooth noise from the generator
  for (let t = 0; t < 2; t++) {
    const n = t === 0 ? 24 : 9;
    const pts = [];
    for (let i = 0; i < n; i++) pts.push(rnd() & 255);
    const tbl = t === 0 ? BEAM : BEAM2;
    for (let i = 0; i < 256; i++) {
      const f = i * n;
      const i0 = (f >> 8) % n, i1 = (i0 + 1) % n, fr = f & 255;
      const a = pts[i0], b = pts[i1];
      const s = (fr * fr * (768 - 2 * fr)) >> 16;
      const v = a + (((b - a) * s) >> 8);
      tbl[i] = v > 255 ? 255 : v;
    }
  }
  // the leaf tile: noise blurred twice and stretched, so the leaves are blobs of three or four cells
  for (let i = 0; i < 1024; i++) LEAFT[i] = rnd() & 255;
  for (let pass = 0; pass < 2; pass++) {
    const tmp = new Uint8Array(1024);
    for (let y = 0; y < 32; y++)
      for (let x = 0; x < 32; x++) {
        let sum = 0;
        for (let dy = -1; dy <= 1; dy++)
          for (let dx = -1; dx <= 1; dx++) sum += LEAFT[((y + dy) & 31) * 32 + ((x + dx) & 31)];
        tmp[y * 32 + x] = (sum / 9) | 0;
      }
    for (let i = 0; i < 1024; i++) LEAFT[i] = tmp[i];
  }
  for (let i = 0; i < 1024; i++) {
    const v = 128 + (LEAFT[i] - 128) * 5;
    LEAFT[i] = v < 0 ? 0 : v > 255 ? 255 : v;
  }
  // each mist node gets two rates between 13 and 85 seconds a turn, so no two frames of a minute are alike
  for (let i = 0; i < 81; i++) {
    MA[i] = 90 + (rnd() % 230);
    MB[i] = 50 + (rnd() % 130);
    PA0[i] = ((rnd() & 1023) << 22) >>> 0;
    PB0[i] = ((rnd() & 1023) << 22) >>> 0;
  }
  for (let i = 0; i < NLF; i++) {
    LX[i] = 4 + (rnd() % 56);
    LR[i] = i * 120 + (rnd() % 90);
    LP[i] = rnd() & 1023;
  }
}

function newState() {
  return {
    built: false,
    sun1: 0x20000000, sun2: 0x70000000, hz1: 0x10000000, hz2: 0x90000000,
    g0: 0x30000000, g1: 0x80000000, g2: 0xc0000000, e0: 0x10000000, e1: 0x60000000, e2: 0xa0000000,
    tb: 0, bm1: 0, bm2: 0x40000000, mc: 0, lf: 0xf1f00000,
    acc: 0, pal: -1, fr: 0, primed: false,
    grove: 256, gust: 128, haze: 128, sun: 15,
  };
}

export function setup(params) {
  params.st = newState();
  build(rnd32());
  params.st.built = true;
  // the stems start already swaying: the wind is run for a few seconds before the first frame
  params.st.gust = 128;
  for (let i = 0; i < 500; i++) step(params.st);
}

// one physics step of 8 ms: the wind at each stem, then its oscillator
function step(st) {
  const gk = st.gust;
  const a0 = 64 + (((SIN[st.e0 >>> 22] + 16384) * 192) >> 15);
  const a1 = 64 + (((SIN[st.e1 >>> 22] + 16384) * 192) >> 15);
  const a2 = 64 + (((SIN[st.e2 >>> 22] + 16384) * 192) >> 15);
  const x0 = -24 + (((st.g0 >>> 16) * 300) >> 16);
  const x1 = -24 + (((st.g1 >>> 16) * 300) >> 16);
  const x2 = -24 + (((st.g2 >>> 16) * 300) >> 16);
  const tb = st.tb >>> 22;
  for (let c = 0; c < NC; c++) {
    const cx = BX[c] >> 4;
    let g = 0;
    let dx = cx - x0;
    let b = dx > 0 ? 256 - dx * 40 : 256 + (dx * 9);
    if (b > 0) g += (b * a0) >> 8;
    dx = cx - x1;
    b = dx > 0 ? 256 - dx * 40 : 256 + (dx * 9);
    if (b > 0) g += (b * a1) >> 8;
    dx = cx - x2;
    b = dx > 0 ? 256 - dx * 40 : 256 + (dx * 9);
    if (b > 0) g += (b * a2) >> 8;
    const breath = 30 + ((SIN[(tb + TPH[c]) & 1023] * 18) >> 14);
    const wind = ((g * 3) >> 3) + breath;
    // the displacement the wind would hold the stem at, Q8 LEDs, then the force that holds it there
    const target = (gk * wind) >> 5;
    const force = (W2[c] * target) >> 8;
    const a = force - ((W2[c] * D[c]) >> 8) - ((CZ[c] * V[c]) >> 8);
    V[c] += (a * 131) >> 14;
    D[c] += (V[c] * 131) >> 14;
  }
}

export function update(dt, input, params) {
  if (!params.st || !params.st.built) setup(params);
  const st = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const k1 = kv[0] < -1 ? -1 : kv[0] > 1 ? 1 : kv[0];
  const k2 = kv[1] < 0 ? 0 : kv[1] > 4 ? 4 : kv[1];
  const k3 = kv[2] < -1 ? -1 : kv[2] > 1 ? 1 : kv[2];
  const k4 = kv[3] < 0 ? 0 : kv[3] > 1 ? 1 : kv[3];
  st.grove = Math.floor(70 + (k1 + 1) * 120);
  st.gust = Math.floor(k2 * 64);
  st.haze = Math.floor((k3 + 1) * 128);
  st.sun = Math.floor(k4 * 256);

  const us = Math.round(dt * 1e6);
  st.sun1 = (st.sun1 + Math.imul(us, 19)) >>> 0;
  st.sun2 = (st.sun2 + Math.imul(us, 29)) >>> 0;
  st.hz1 = (st.hz1 + Math.imul(us, 23)) >>> 0;
  st.hz2 = (st.hz2 + Math.imul(us, 41)) >>> 0;
  st.g0 = (st.g0 + Math.imul(us, 71)) >>> 0;
  st.g1 = (st.g1 + Math.imul(us, 53)) >>> 0;
  st.g2 = (st.g2 + Math.imul(us, 37)) >>> 0;
  st.e0 = (st.e0 + Math.imul(us, 13)) >>> 0;
  st.e1 = (st.e1 + Math.imul(us, 17)) >>> 0;
  st.e2 = (st.e2 + Math.imul(us, 11)) >>> 0;
  st.tb = (st.tb + Math.imul(us, 211)) >>> 0;
  st.bm1 = (st.bm1 + Math.imul(us, 7)) >>> 0;
  st.bm2 = (st.bm2 - Math.imul(us, 5)) >>> 0;
  st.mc = (st.mc + us) >>> 0;
  st.lf = (st.lf + Math.imul(us, 29)) >>> 0;

  st.fr = (st.fr + 1) | 0;
  st.acc += us;
  if (st.acc > 8 * STEP_US) st.acc = 8 * STEP_US;
  while (st.acc >= STEP_US) {
    step(st);
    st.acc -= STEP_US;
  }
}

// the haze's brightness index at column x of the row set up by rowSetup()
function lumAt(x) {
  let gi = (DX2[x] + RDY2) >> 4;
  gi = gi > 1023 ? 1023 : gi;
  const gl = (GLT[gi] * GK) >> 8;
  const rc = (((x - SX) * RRCP) >> 7) & 255;
  const bm = (BEAM[(rc + BP1) & 255] + BEAM2[(rc * 3 + BP2) & 255]) >> 1;
  const bmv = ((bm - 96) * BK * (gl + 40)) >> 16;
  const fx = x & 7;
  const pv = (NV[x >> 3] * (8 - fx) + NV[(x >> 3) + 1] * fx) >> 3;
  const lum = RRB + gl + (bmv > 0 ? bmv : bmv >> 1) + ((pv * PM) >> 14);
  return lum < 0 ? 0 : lum > 255 ? 255 : lum;
}

function rowSetup(y) {
  const ky = y >> 4, fy = y & 15;
  for (let g = 0; g < 9; g++) NV[g] = (GP[ky * 9 + g] * (16 - fy) + GP[ky * 9 + 9 + g] * fy) >> 4;
  const dy = y - SY;
  RDY2 = dy * dy;
  const ady = (dy < 0 ? -dy : dy) + 16;
  RRCP = RCP[ady > 255 ? 255 : ady];
  let b = 128 - ((y * 56) >> 7) + ((ST_HZK * 36) >> 8);
  const m = y - 108;
  if (m > -20 && m < 20) b += 20 - (m < 0 ? -m : m);
  if (y > 116) b -= (y - 116) * 4;
  RRB = b;
}
let ST_HZK = 0;

// the canopy over the top of the panel: leaves darken the haze, thick at the top and gone by row 50
function leafAt(lum, x, y) {
  const v = LEAFT[(((y * 7) >> 3) & 31) * 32 + ((((x * 7) >> 3) + LJX) & 31)];
  let cov = (v - (120 + ((y * 5) >> 1))) * 5;
  if (cov <= 0) return lum;
  cov = cov > 255 ? 255 : cov;
  return lum - ((lum * cov) >> 9) - (cov >> 3);
}

// paint the stems c0 up to c1 on row y over ROW, back to front
function paintStems(y, c0, c1) {
  for (let c = c0; c < c1; c++) {
    const p = P[c];
    if (p === 0) continue;
    const l = LY[c];
    const node = (NODEM[c * 4 + (y >> 5)] >>> (y & 31)) & 1;
    const cx = BX[c] + ((LEAN[c] * (127 - y)) >> 7) + ((CUR[c] * SIN[(y * CFQ[c] + CPH[c]) & 1023]) >> 14) + ((TIP[c] * BEND[y]) >> 8);
    let hw = (WQ[c] * TAPER[y]) >> 9;
    hw = (hw * (192 + (p >> 2))) >> 8;
    if (node) hw += 3 + l;
    const soft = SOFT[l];
    let x0 = (cx - hw - soft) >> 4;
    let x1 = (cx + hw + soft) >> 4;
    if (x0 < 0) x0 = 0;
    if (x1 > W - 1) x1 = W - 1;
    if (x1 < x0) continue;
    // the haze behind the stem's middle sets its rim and its fog
    const lum = lumAt(cx < 0 ? 0 : cx > 1023 ? 63 : cx >> 4);
    const hr = HR[lum], hg = HG[lum], hb = HB[lum];
    const rimK = (lum + 40 > 255 ? 255 : lum + 40);
    const fog = FOG[l];
    const lit = LIT[l], shd = SHD[l];
    // which side is lit turns over smoothly across four LEDs either side of the sun, so a stem that sways through it does not flip in one frame
    let sw = 128 + (SX * 16 - cx) * 2;
    sw = sw < 0 ? 0 : sw > 256 ? 256 : sw;
    for (let k = 0; k < 4; k++) {
      const lt = LTB[3 - k] + (((LTB[k] - LTB[3 - k]) * sw) >> 8);
      let r = shd[0] + (((lit[0] - shd[0]) * lt) >> 8);
      let g = shd[1] + (((lit[1] - shd[1]) * lt) >> 8);
      let b = shd[2] + (((lit[2] - shd[2]) * lt) >> 8);
      if (node) {
        r += 16;
        g += 22;
        b += 6;
      }
      const rim = (((RIMT[k] * sw + RIMT[3 - k] * (256 - sw)) >> 8) * rimK) >> 8;
      r += ((hr - r) * rim) >> 8;
      g += ((hg - g) * rim) >> 8;
      b += ((hb - b) * rim) >> 8;
      COL[k * 3] = r + (((hr - r) * fog) >> 8);
      COL[k * 3 + 1] = g + (((hg - g) * fog) >> 8);
      COL[k * 3 + 2] = b + (((hb - b) * fog) >> 8);
    }
    const ihw = RHW[hw > 1023 ? 1023 : hw];
    const is = IS[l];
    const edge = hw - soft;
    for (let x = x0; x <= x1; x++) {
      const d = (x << 4) + 8 - cx;
      const ad = d < 0 ? -d : d;
      let a;
      if (ad <= edge) a = p;
      else {
        a = ((hw + soft - ad) * is) >> 8;
        if (a <= 0) continue;
        a = ((a > 255 ? 255 : a) * p) >> 8;
      }
      let t = ((d + hw) * ihw) >> 9;
      t = t < 0 ? 0 : t > 255 ? 255 : t;
      const o = x * 3, q = (t >> 6) * 3;
      if (a >= 255) {
        ROW[o] = COL[q];
        ROW[o + 1] = COL[q + 1];
        ROW[o + 2] = COL[q + 2];
      } else {
        ROW[o] += ((COL[q] - ROW[o]) * a) >> 8;
        ROW[o + 1] += ((COL[q + 1] - ROW[o + 1]) * a) >> 8;
        ROW[o + 2] += ((COL[q + 2] - ROW[o + 2]) * a) >> 8;
      }
    }
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.built) update(0, null, params);
  const st = params.st;

  // the sun's place and the air this frame
  const sunH = st.sun;
  SX = 32 + ((SIN[st.sun1 >>> 22] * 10) >> 14) + ((SIN[st.sun2 >>> 22] * 6) >> 14);
  SY = 62 - ((150 * sunH) >> 8);
  const hz = st.haze + ((SIN[st.hz1 >>> 22] * 22) >> 14) + ((SIN[st.hz2 >>> 22] * 14) >> 14);
  const hzk = hz < 0 ? 0 : hz > 256 ? 256 : hz;
  ST_HZK = hzk;
  const fogScale = 40 + ((hzk * 420) >> 8);
  for (let l = 0; l < NL; l++) {
    const f = (LF[l] * fogScale) >> 8;
    FOG[l] = f > 240 ? 240 : f;
    SOFT[l] = LS[l] + ((hzk * LSH[l]) >> 8);
    IS[l] = (32768 / SOFT[l]) | 0;
  }
  GK = 70 + ((hzk * 190) >> 8);
  BK = 10 + ((hzk * 290) >> 8);
  LJX = (SIN[st.tb >>> 22] * st.gust) >> 17;
  PM = 34 + ((hzk * 90) >> 8);
  for (let i = 0; i < 81; i++) {
    const a = SIN[(Math.imul(st.mc, MA[i]) + PA0[i]) >>> 22];
    const b = SIN[(Math.imul(st.mc, MB[i]) + PB0[i]) >>> 22];
    GP[i] = (a + b) >> 1;
  }
  BP1 = st.bm1 >>> 22;
  BP2 = st.bm2 >>> 22;

  // the haze palette: low sun to high sun, built again only when the sun knob moves
  if (st.pal !== sunH) {
    st.pal = sunH;
    const s = sunH < 128 ? sunH * 2 : (sunH - 128) * 2;
    const ss = s > 255 ? 255 : s;
    const a = sunH < 128 ? 0 : 1;
    for (let i = 0; i < 256; i++) {
      stopAt(HAZE[a], i);
      const ar = tr, ag = tg, ab = tbl;
      stopAt(HAZE[a + 1], i);
      HR[i] = lerp(ar, tr, ss);
      HG[i] = lerp(ag, tg, ss);
      HB[i] = lerp(ab, tbl, ss);
    }
  }
  for (let x = 0; x < W; x++) {
    const d = x - SX;
    DX2[x] = d * d;
  }
  for (let c = 0; c < NC; c++) {
    let p = (st.grove - RK[c]) * 4;
    p = p < 0 ? 0 : p > 255 ? 255 : p;
    P[c] = p;
    TIP[c] = (D[c] * LA[LY[c]]) >> 12;
  }

  // a frame refreshes a quarter of the rows for the near stems and a sixteenth for the haze and the far ones;
  // the panel gets the whole picture every frame from FB, and the first frame draws every row
  const all = !st.primed;
  const fp = st.fr & 15, np = st.fr & 3;
  for (let y = 0; y < H; y++) {
    const doFar = all || (y & 15) === fp;
    const doNear = all || (y & 3) === np;
    if (!doFar && !doNear) continue;
    rowSetup(y);
    const ro = y * W * 3;
    if (doFar) {
      for (let x = 0; x < W; x++) {
        let lum = lumAt(x);
        if (y < 50) lum = leafAt(lum < 0 ? 0 : lum, x, y);
        lum = lum < 0 ? 0 : lum;
        ROW[x * 3] = HR[lum];
        ROW[x * 3 + 1] = HG[lum];
        ROW[x * 3 + 2] = HB[lum];
      }
      paintStems(y, 0, NF);
      for (let i = 0; i < W * 3; i++) BGFB[ro + i] = ROW[i] > 255 ? 255 : ROW[i] < 0 ? 0 : ROW[i];
    }
    if (doNear) {
      if (!doFar) for (let i = 0; i < W * 3; i++) ROW[i] = BGFB[ro + i];
      paintStems(y, NF, NC);
      for (let i = 0; i < W * 3; i++) FB[ro + i] = ROW[i] > 255 ? 255 : ROW[i] < 0 ? 0 : ROW[i];
    }
  }
  st.primed = true;
  for (let y = 0; y < H; y++) {
    let f = y * W * 3;
    for (let x = 0; x < W; x++, f += 3) display.setPixel(x, y, FB[f], FB[f + 1], FB[f + 2]);
  }
  // the leaf fall: a dark leaf with a bright glint, over the picture and not in it
  const u = st.lf >>> 18;
  for (let i = 0; i < NLF; i++) {
    const a = (u - LR[i]) & 16383;
    if (a >= 1500) continue;
    const ly = (a * 85) >> 10;
    const lx = LX[i] + ((SIN[(a * 3 + LP[i]) & 1023] * (4 + (i & 3))) >> 14) + ((a * st.gust) >> 14);
    const wide = (a >> 5) & 1;
    const lw = wide ? 3 : 2, lh = wide ? 2 : 3;
    for (let dy = 0; dy < lh; dy++)
      for (let dx = 0; dx < lw; dx++) {
        const px = lx + dx, py = ly + dy;
        if (px < 0 || px >= W || py < 0 || py >= H) continue;
        if (dx === lw - 1 && dy === lh - 1) continue;
        const f = (py * W + px) * 3;
        if (dx === 0 && dy === 0) display.setPixel(px, py, Math.min(255, (FB[f] >> 1) + 70), Math.min(255, (FB[f + 1] >> 1) + 80), (FB[f + 2] >> 1) + 10);
        else display.setPixel(px, py, FB[f] >> 2, FB[f + 1] >> 2, FB[f + 2] >> 2);
      }
  }
}
