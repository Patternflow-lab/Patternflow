// ===== Patternflow pattern =====
// Title:   Rope Closer
// Family:  ropemaking
// Idea:    Seen from the side, separate strands of manila hang from the top of the panel, run down a wooden cone that gathers them, and close into one laid rope that never stops flowing down the whole height of the panel, its strands winding as a helix that is bright where a strand crosses the front and dark in the grooves, with one strand dyed red.
// Author:  patternflow-lab
// Date:    2026-12-04
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: Rope laying and closing in the ropewalk, hawser-laid and cable-laid rope (traditional rope making); the helical shading and the drawing original, pattern round 340
// Round:   340
// ===============================
// @matrix 64x128
// @knobs Strands=3..7, Lay=0..4, Plies=1..3, Bend=0..1
//
// Knob 1: Strands. How many strands are laid up into the rope, 3 at the opening, up to 7. The rope is 38 LED across with 3 strands and 44 with 7. A strand's band on the front is up to 30 LED wide with 3 strands and 17 with 7, and narrower toward the rope's edges. One of the strands carries the red tracer.
// Knob 2: Lay. How hard the strands are twisted round the rope. At 0 they run at 15 degrees to the rope and one turn takes about 440 LED with 3 strands, so the bands are long shallow slants. At 2, the opening, they run at 36 degrees and a turn takes 160 LED. At 4, a hard lay, they run at 63 degrees, a turn takes 60 LED and the bands lie almost across the rope. A slack lay also wanders more along the rope.
// Knob 3: Plies. What a strand is made of. At 1, the opening, it is a single spun strand with a coarse fibre grain running along it. At 2 and 3 each strand is a small rope of its own, two or three plies wound the other way across it (cable-laid), so the strand face is cut by a finer set of slants that lean against the lay.
// Knob 4: Bend. How far the rope's axis swings from side to side as it runs down. At 0 it hangs dead straight. At the opening, 0.06, it leans up to 6 LED. At 1 it swings up to 20 LED off the middle with 3 strands and 17 with 7, far enough that an edge leaves the panel for a moment. The cone at the top stays put and the swing grows away from it over 46 rows.
//
// The picture. A wooden top, the cone that gathers the strands, fills the first 36 rows: wide at the top edge, narrowing to the width of the rope at its mouth. The strands lie on it as bands with bare wood between, and as the cone narrows the wood between them closes up, until at the mouth they touch and the rope begins. The rope is a cylinder drawn LED by LED. A column gives its place across the radius, a table turns that into the angle round the front, and the strand number and the place within the strand follow from that angle plus a phase that grows with the row: the lay. The phase runs down with the rope at about 7 LED a second, so the strands stream down and sideways the way a laid rope's do. The strands are manila in 7 slightly different tones, one is dyed red, the wall is dark brown with a vertical grain, and a warm lamp at the top left glows on it and moves slowly.
//
// Why it does not come round. Each of these runs on a clock of its own and none divides another: the speed of the flow (three beats of 13.7, 31.3 and 7.9 s), the lay itself breathing by up to half in time (19, 33 and 11 s) and in length along the rope (strands tighten and slacken over 211, 137 and 97 LED), the swing of the axis (waves carried down with the rope and sways that stand on the panel), the rope's width, the lamp, and the red tracer, which every 6 to 16 s fades off its strand and onto another. A random tape rides down with the rope as well. Every 24 LED of rope it draws how that stretch lies: the wear on each strand, the lay, the width, the place of the tracer's stripe.
//
// The device twin, rope-closer.h, draws the same frames: the rows, the tape and the palettes are integer arithmetic and the clocks count microseconds. The tape (3 draws every 24 LED of rope) and a tracer jump (2 draws) take 32-bit numbers, so a .h that draws esp_random() where this draws Math.random(), in the same order, matches it frame for frame.

const W = 64;
const H = 128;
const YC = 36; // the cone's mouth, where the rope begins
const TOPR = 31 * 256; // the cone's radius at the top edge, Q8 LED
const M24 = 0xffffff;
const SEGQ = 24 << 16; // a new stretch of the rope's random tape, 24 LED long, enters at the mouth this often
const BODY = 226; // how much of its sector a strand fills, in 256ths: the rest is the groove between strands

// rope radius in LED by strand count
const RQ = [0, 0, 0, 19, 20, 20, 21, 22];
// 2^32 over a wavelength in LED, for the lengths that run along the rope
const KT1 = Math.round(4294967296 / 211);
const KT2 = Math.round(4294967296 / 137);
const KB1 = Math.round(4294967296 / 127);
const KB2 = Math.round(4294967296 / 79);
const KR1 = Math.round(4294967296 / 83);
const KS1 = Math.round(4294967296 / 143);
const KS2 = Math.round(4294967296 / 91);
// the same per Q16 LED, for the clocks that ride on the flow
// weathering: each strand's light and dark patches along its length, two wavelengths a strand
const KP1 = [61, 73, 89, 67, 97, 79, 83].map((l) => Math.round(4294967296 / l));
const KP2 = [143, 117, 131, 157, 109, 151, 123].map((l) => Math.round(4294967296 / l));
const KP3 = [211, 167, 251, 193, 229, 181, 239].map((l) => Math.round(4294967296 / l));
const KT3 = Math.round(4294967296 / 97);
const KR2 = Math.round(4294967296 / 57);
const KW = [KT1 >> 16, KT2 >> 16, KB1 >> 16, KB2 >> 16, KR1 >> 16];
// clock rates, 2^32 a turn per this many units a microsecond
// 0-2 flow beats, 3-4 swing flow beats, 5-6 sways, 7-9 lamp, 10-11 and 14 lay breathing, 12-13 width, 15-17 lamp strength, 18 lamp warmth
const RATE = [313, 137, 544, 198, 91, 248, 180, 100, 70, 116, 226, 130, 165, 105, 380, 462, 181, 83, 123];

// sine in Q14, 1024 steps a turn
const SIN = new Int16Array(1024);
for (let i = 0; i < 1024; i++) SIN[i] = Math.round(Math.sin((i * 2 * Math.PI) / 1024) * 16384);
// angle round the front of the rope, in 65536ths of a turn, for the column's place across it in 128ths of the radius
const THETA = new Int16Array(257);
for (let i = 0; i < 257; i++) THETA[i] = Math.round((Math.asin((i - 128) / 128) / (2 * Math.PI)) * 65536);
// the lamp on the rope: light for the angle round the front (index 320 is straight on, 64/65536 of a turn a step)
const LIGHT = new Uint8Array(640);
for (let i = 0; i < 640; i++) {
  const th = (((i - 320) * 64) / 65536) * 2 * Math.PI;
  const lam = Math.max(0, Math.cos(th + 0.7));
  const rim = 0.3 * Math.max(0, Math.cos(th - 1.2));
  LIGHT[i] = Math.round(255 * Math.min(1, 0.42 + 0.58 * lam + rim));
}
const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
// a strand's section: round, lit from the left, with a dark groove each side
const SHADE = new Uint8Array(256);
// where on the strand's own circumference a place across it lies, for the plies
const BASEA = new Int16Array(256);
// the same flat, for the fibre grain
const BASEF = new Uint16Array(256);
for (let f = 0; f < 256; f++) {
  const x = (f + 0.5) / 256;
  const beta = (x - 0.5) * Math.PI * 0.94;
  const lam = Math.max(0, Math.cos(beta + 0.5));
  const groove = smooth(0, 0.2, x) * smooth(0, 0.2, 1 - x);
  SHADE[f] = Math.min(255, Math.round(222 * ((0.4 + 0.6 * lam) * (0.14 + 0.86 * groove) + 0.16 * Math.pow(lam, 10) * groove)));
  BASEA[f] = Math.round((Math.asin(2 * x - 1) / (2 * Math.PI)) * 65536);
  BASEF[f] = f << 8;
}
// a ply's section, 0 the fibre grain, 1 the plies
const PLY = new Uint8Array(512);
for (let g = 0; g < 256; g++) {
  const x = (g + 0.5) / 256;
  PLY[g] = Math.round(255 * (0.6 + 0.4 * Math.pow(Math.sin(Math.PI * x), 0.7)));
  const beta = (x - 0.5) * Math.PI * 0.94;
  const lam = Math.max(0, Math.cos(beta + 0.55));
  const bead = Math.pow(Math.sin(Math.PI * x), 1.5);
  PLY[256 + g] = Math.round(255 * (0.08 + 0.92 * (0.4 + 0.6 * lam) * bead));
}
// colour of a strand's cloth for a light value: groove, body, highlight
const TONE = [256, 228, 276, 240, 270, 232, 250];
const BASE = [206, 170, 108], HI = [250, 228, 176], GR = [40, 25, 12];
const RED = [190, 36, 26], REDHI = [255, 118, 84], REDGR = [58, 10, 8];
// a light value 0..189 as a share of 65536 along groove to body, and 190..255 along body to highlight
const T1 = new Int32Array(190);
for (let v = 0; v < 190; v++) T1[v] = ((v * 65536) / 190) | 0;
const T2 = new Int32Array(66);
for (let v = 0; v < 66; v++) T2[v] = ((v * 65536) / 65) | 0;
const ramp = (gr, b, hi, v) => (v < 190 ? gr + (((b - gr) * T1[v]) >> 16) : b + (((hi - b) * T2[v - 190]) >> 16));
const STRIPE = new Uint8Array(256);
for (let f = 0; f < 256; f++) {
  const x = (f + 0.5) / 256;
  STRIPE[f] = Math.round(255 * smooth(0.22, 0.29, x) * (1 - smooth(0.45, 0.52, x)));
}
// how much of each strand's stripe shows: 256 on the strand that carries the tracer
const TRM = new Uint8Array(7 * 384);
function buildTrace(k, w) {
  for (let f = 0; f < 256; f++) TRM[k * 384 + 64 + f] = (STRIPE[f] * w) >> 8;
}
// the palettes as the lamp lights them, by its strength and its warmth: each strand's cloth, the red tracer yarn,
// the bare wood of the cone and the shop wall, every one by light value. A frame rebuilds one quarter of the
// light values, 64 of 256, so a quarter of the table is up to three frames old; the lamp moves over seconds.
const COLK = new Uint8Array(7 * 256 * 3);
const COLR = new Uint8Array(768);
const WOOD = new Uint8Array(768);
const BGP = new Uint8Array(768);
const lit = (v, g) => {
  const x = (v * g) >> 8;
  return x > 255 ? 255 : x;
};
function lampPalettes(gL, cT, N, v0, v1) {
  const gain = [(gL * (256 + cT)) >> 8, gL, (gL * (256 - cT)) >> 8];
  for (let k = 0; k < N; k++)
    for (let c = 0; c < 3; c++) {
      const m = (BASE[c] * TONE[k]) >> 8;
      for (let v = v0; v < v1; v++) COLK[(k * 256 + v) * 3 + c] = lit(ramp(GR[c], m, HI[c], v), gain[c]);
    }
  for (let v = v0; v < v1; v++) {
    for (let c = 0; c < 3; c++) COLR[v * 3 + c] = lit(ramp(REDGR[c], RED[c], REDHI[c], v), gain[c]);
    WOOD[v * 3] = lit(v + (v >> 3), gain[0]);
    WOOD[v * 3 + 1] = lit((v * 150) >> 8, gain[1]);
    WOOD[v * 3 + 2] = lit((v * 84) >> 8, gain[2]);
    BGP[v * 3] = lit(v, gain[0]);
    BGP[v * 3 + 1] = lit((v * 168) >> 8, gain[1]);
    BGP[v * 3 + 2] = lit((v * 98) >> 8, gain[2]);
  }
}
const hash = (i) => {
  let h = Math.imul(i + 1, 2654435761) >>> 0;
  h ^= h >>> 15;
  h = Math.imul(h, 2246822519) >>> 0;
  h ^= h >>> 13;
  return h >>> 0;
};
// vertical grain: wood on the cone and the planks of the wall, about 3 LED across
const WG = new Uint8Array(64);
const AX = new Uint8Array(64);
for (let x = 0; x < 64; x++) {
  const j = (x / 3) | 0, fr = x % 3;
  const a = hash(j) & 255, b = hash(j + 1) & 255;
  const n = (a * (3 - fr) + b * fr) / 3;
  WG[x] = 220 + (((n - 128) / 4) | 0);
  const a2 = hash(j + 91) & 255, b2 = hash(j + 92) & 255;
  const n2 = (a2 * (3 - fr) + b2 * fr) / 3;
  AX[x] = 214 + (((n2 - 128) / 5) | 0) + (((31 - x) * 5) / 31 | 0);
}
// the lamp's glow on the wall, across and down; a rise at the rope's left edge; the rope's shadow on its right
const GX = new Uint8Array(128);
const GY = new Uint8Array(256);
for (let i = 0; i < 128; i++) GX[i] = Math.round(255 * Math.exp(-(((i - 64) / 19) ** 2)));
for (let i = 0; i < 256; i++) GY[i] = Math.round(150 * Math.exp(-(((i - 128) / 31) ** 2)));
const SHAD = new Uint8Array(16);
const HALO = new Uint8Array(16);
for (let d = 0; d < 16; d++) {
  SHAD[d] = d < 14 ? Math.round(12 * (1 - d / 14) ** 2) : 0;
  HALO[d] = d < 9 ? Math.round(20 * (1 - d / 9) ** 2) : 0;
}
// the lay: tan of the angle of the strands to the axis grows from 0.27 to 2.0 over the knob; 2^24 over 2 pi times that
const LAYQ = new Int32Array(66);
for (let i = 0; i < 66; i++) LAYQ[i] = Math.round((16777216 * 0.27 * Math.pow(2.0 / 0.27, Math.min(i, 64) / 64)) / (2 * Math.PI));
// swing amplitude grows as the 0.4 power of the knob
const SQ = new Uint16Array(65);
for (let i = 0; i < 65; i++) SQ[i] = Math.round(256 * Math.pow(i / 64, 0.4));
// the swing is nothing down to the cone's mouth and grows over the next 46 rows
const RAMP = new Uint16Array(128);
// the dark where the cone's mouth shades the rope just below it
const CONTACT = new Uint8Array(128);
const BYR = new Uint8Array(128);
for (let y = 0; y < 128; y++) {
  RAMP[y] = y <= YC ? 0 : Math.round(256 * smooth(0, 46, y - YC));
  CONTACT[y] = y < YC ? 0 : Math.round(40 * (1 - smooth(0, 10, y - YC)));
  BYR[y] = 255 - ((y * 40) >> 7);
}

// one 32-bit random draw; the twin's esp_random()
const rnd32 = () => Math.floor(Math.random() * 4294967296);

// one stretch of tape: how the lay, the width and each strand's tone run along 24 LED of rope, drawn at random
function pushTape(st) {
  st.head = (st.head - 1) & 7;
  const d1 = rnd32(), d2 = rnd32(), d3 = rnd32();
  const o = st.head * 12, t = st.tape;
  t[o] = d1 & 255; t[o + 1] = (d1 >>> 8) & 255; t[o + 2] = (d1 >>> 16) & 255; t[o + 3] = d1 >>> 24;
  t[o + 4] = d2 & 255; t[o + 5] = (d2 >>> 8) & 255; t[o + 6] = (d2 >>> 16) & 255; t[o + 7] = d2 >>> 24;
  t[o + 8] = d3 & 255; t[o + 9] = (d3 >>> 8) & 255; t[o + 10] = (d3 >>> 16) & 255;
}

function newState() {
  const st = {
    N: 0, P: 0, lampsh: 0, lx: 20, ly: 28, palN: 0, fc: 0,
    ck: new Uint32Array([0x2f6e1a95, 0x7d4c0b63, 0x0a9e5f21, 0x51c3d77a, 0x9b3a14ee, 0x3e8d6a02, 0xc1f40b58, 0x66b2e9d1, 0x12a7c4f3, 0xd39058b6, 0x84e1273c, 0x4a05f9be, 0x7c19d3a0, 0xe5b6420f, 0x2b8d7e61, 0x58a3f1c6, 0xd0274b8e, 0x1f6c9a35, 0x93e8057d]),
    mat: new Uint32Array([0, 0x35a1c9e7, 0xb04f2d18, 0x6e7b9a53, 0x1d82f4c0, 0xe2096a7b,
      0x4b1e8d03, 0xa7f2306c, 0x19c5e7b4, 0xd8630a2f, 0x62f9b1d5, 0x0e47c38a, 0xf3a8142e, 0x5d90e6b7, 0x8c2b7f41, 0x31d4a0e9, 0xb6e5593c, 0x7a08d2f6, 0xc4f1683b, 0x2e9c05a7,
      0x93d70c4e, 0x5a2e81f3, 0xe18b46d0, 0x27c4f95a, 0xbd6038e2, 0x4f93a71c, 0x08e5d2b9, 0xa3169c7f, 0x6c8e0b35]),
    tape: new Uint8Array(8 * 12), head: 0, pos: 0, init: false,
    trk: 0, trWait: 5000000,
    wt: new Int16Array(7),
    rowL: new Int32Array(H), rowR: new Int32Array(H), rowH: new Int32Array(H), rowP: new Int32Array(H),
    rowM: new Int32Array(H * 8), rowT: new Int32Array(H), rowLo: new Int32Array(H), rowC: new Int32Array(H), rowRc: new Int32Array(H),
  };
  st.wt[0] = 256;
  for (let k = 0; k < 7; k++) buildTrace(k, st.wt[k]);
  return st;
}

export function setup(params) {
  params.st = newState();
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  const kv = (input && input.knobValues) || [3, 2, 1, 0.06];
  let N = Math.floor(kv[0] + 0.5);
  N = N < 3 ? 3 : N > 7 ? 7 : N;
  let P = Math.floor(kv[2] + 0.5);
  P = P < 1 ? 1 : P > 3 ? 3 : P;
  const lay = kv[1] < 0 ? 0 : kv[1] > 4 ? 4 : kv[1];
  const bend = kv[3] < 0 ? 0 : kv[3] > 1 ? 1 : kv[3];
  const kk = Math.floor(lay * 4096);
  const slack = 256 + ((16384 - kk) >> 6);
  const b6 = Math.floor(bend * 64);
  st.N = N;
  st.P = P;

  const us = Math.round(dt * 1e6);
  const ck = st.ck, mat = st.mat;
  for (let i = 0; i < 19; i++) ck[i] = (ck[i] + Math.imul(us, RATE[i])) >>> 0;

  // how fast the rope runs: the lay and what rides on it, and the swing and the width
  const vL = (1900 * (256 + ((64 * SIN[ck[0] >>> 22]) >> 14) + ((40 * SIN[ck[1] >>> 22]) >> 14) + ((22 * SIN[ck[2] >>> 22]) >> 14))) >> 8;
  const vM = (1900 * (256 + ((46 * SIN[ck[3] >>> 22]) >> 14) + ((30 * SIN[ck[4] >>> 22]) >> 14))) >> 8;
  const dYL = (us * vL) >> 12;
  const dYM = (us * vM) >> 12;

  // the lay, in turns a LED Q24, breathing in time
  const R = RQ[N];
  const li = kk >> 8, lf = kk & 255;
  const lq = LAYQ[li] + (((LAYQ[li + 1] - LAYQ[li]) * lf) >> 8);
  const tau = (lq / R) | 0;
  const tauE = (tau * (256 + ((64 * SIN[ck[10] >>> 22]) >> 14) + ((38 * SIN[ck[11] >>> 22]) >> 14) + ((22 * SIN[ck[14] >>> 22]) >> 14))) >> 8;
  mat[0] = (mat[0] + (Math.floor((tauE * dYL) / 256) % 4294967296)) >>> 0;
  mat[1] = (mat[1] + Math.imul(dYL, KW[0])) >>> 0;
  mat[2] = (mat[2] + Math.imul(dYL, KW[1])) >>> 0;
  mat[3] = (mat[3] + Math.imul(dYM, KW[2])) >>> 0;
  mat[4] = (mat[4] + Math.imul(dYM, KW[3])) >>> 0;
  mat[5] = (mat[5] + Math.imul(dYM, KW[4])) >>> 0;
  for (let k = 0; k < 7; k++) {
    mat[6 + 2 * k] = (mat[6 + 2 * k] + Math.imul(dYL, KP1[k] >> 16)) >>> 0;
    mat[7 + 2 * k] = (mat[7 + 2 * k] + Math.imul(dYL, KP2[k] >> 16)) >>> 0;
    mat[22 + k] = (mat[22 + k] + Math.imul(dYL, KP3[k] >> 16)) >>> 0;
  }
  mat[20] = (mat[20] + Math.imul(dYL, KT3 >> 16)) >>> 0;
  mat[21] = (mat[21] + Math.imul(dYM, KR2 >> 16)) >>> 0;

  // the tape rides down with the rope; a new stretch is drawn each time 24 LED have gone by
  if (!st.init) {
    st.init = true;
    for (let i = 0; i < 8; i++) pushTape(st);
  }
  st.pos += dYL;
  while (st.pos >= SEGQ) {
    st.pos -= SEGQ;
    pushTape(st);
  }

  // the lamp
  st.lampsh = (40 * SIN[ck[9] >>> 22]) >> 14;
  const full = st.palN !== N;
  const v0 = full ? 0 : (st.fc & 3) * 64;
  lampPalettes(256 + ((18 * SIN[ck[15] >>> 22] + 14 * SIN[ck[16] >>> 22] + 10 * SIN[ck[17] >>> 22]) >> 14), (22 * SIN[ck[18] >>> 22]) >> 14, N, v0, full ? 256 : v0 + 64);
  st.palN = N;
  st.fc = (st.fc + 1) & 3;
  st.lx = 20 + ((14 * SIN[ck[7] >>> 22]) >> 14);
  st.ly = 28 + ((16 * SIN[ck[8] >>> 22]) >> 14);

  // the rows
  const R0 = R * 256 + ((420 * SIN[ck[12] >>> 22]) >> 14) + ((280 * SIN[ck[13] >>> 22]) >> 14);
  const amp = (((36 * 256 - R0) * SQ[b6]) >> 8);
  const Hf = mat[0] >>> 8;
  const trow = new Int32Array(H);
  const rho = new Int32Array(H);
  const tapeRow = new Int32Array(H * 12);
  for (let y = 0; y < H; y++) {
    const tt = ((y + 24) << 16) - st.pos;
    const ti = (tt / SEGQ) | 0;
    let fr8 = ((tt - ti * SEGQ) / 6144) | 0;
    fr8 = fr8 > 255 ? 255 : fr8;
    const sm = (fr8 * fr8 * (768 - 2 * fr8)) >> 16;
    const o0 = ((st.head + ti) & 7) * 12, o1 = ((st.head + ti + 1) & 7) * 12;
    for (let f = 0; f < 11; f++) tapeRow[y * 12 + f] = st.tape[o0 + f] + (((st.tape[o1 + f] - st.tape[o0 + f]) * sm) >> 8);
  }
  for (let y = 0; y < H; y++) {
    const dyc = y - YC;
    const sa = SIN[(Math.imul(dyc, KT1) - mat[1]) >>> 22 & 1023], sb = SIN[(Math.imul(dyc, KT2) - mat[2]) >>> 22 & 1023];
    const wob = ((28 * sa) + (20 * sb)) >> 14;
    const sc = SIN[(Math.imul(dyc, KT3) - mat[20]) >>> 22 & 1023];
    const wobA = ((((((30000 * sa) + (22000 * sb) + (14000 * sc)) >> 14) + (tapeRow[y * 12] - 128) * 210)) * slack) >> 8;
    let g = 256;
    if (y < YC) {
      const s = ((y * 256) / YC) | 0;
      g = 90 + ((166 * (s * (512 - s))) >> 16);
    }
    trow[y] = ((((tauE * g) >> 8) * (256 + wob)) >> 8) + wobA;
    rho[y] = R0 + (((220 * SIN[(Math.imul(dyc, KR1) - mat[5]) >>> 22 & 1023]) + (140 * SIN[(Math.imul(dyc, KR2) - mat[21]) >>> 22 & 1023])) >> 14) + (((tapeRow[y * 12 + 1] - 128) * 15) >> 2);
  }
  const hh = new Int32Array(H);
  let h = -Hf & M24;
  hh[YC] = h;
  for (let y = YC + 1; y < H; y++) {
    h = (h + trow[y]) & M24;
    hh[y] = h;
  }
  h = hh[YC];
  for (let y = YC - 1; y >= 0; y--) {
    h = (h - trow[y + 1]) & M24;
    hh[y] = h;
  }
  const kpl = -(1 + (N >> 1));
  const Rm = rho[YC];
  for (let y = 0; y < H; y++) {
    const dyc = y - YC;
    let r = rho[y];
    let cc = BODY;
    if (y < YC) {
      r = Rm + (((TOPR - Rm) * (YC - y)) / YC | 0);
      cc = (BODY * Rm / r) | 0;
    }
    const h16 = (hh[y] >> 8) & 0xffff;
    // the rope's outline rises where a strand rounds its edge
    const argL = (N * ((h16 - 16384) & 0xffff)) & 0xffff;
    const argR = (N * ((h16 + 16384) & 0xffff)) & 0xffff;
    const bL = -((130 * SIN[((argL >> 6) + 256) & 1023]) >> 14);
    const bR = -((130 * SIN[((argR >> 6) + 256) & 1023]) >> 14);
    const bumpL = (bL * cc) >> 8, bumpR = (bR * cc) >> 8;
    // the swing of the axis
    const S = (((108 * SIN[(Math.imul(dyc, KB1) - mat[3]) >>> 22 & 1023]) + (64 * SIN[(Math.imul(dyc, KB2) - mat[4]) >>> 22 & 1023]) + (90 * SIN[(Math.imul(dyc, KS1) + st.ck[5]) >>> 22 & 1023]) + (56 * SIN[(Math.imul(dyc, KS2) + st.ck[6]) >>> 22 & 1023])) >> 8);
    const Sc = S < -16384 ? -16384 : S > 16384 ? 16384 : S;
    const off = (((amp * Sc) >> 14) * RAMP[y]) >> 8;
    const cx = 32 * 256 + off;
    const left = cx - r - bumpL, right = cx + r + bumpR;
    st.rowL[y] = left;
    st.rowR[y] = right;
    st.rowH[y] = h16;
    st.rowP[y] = ((kpl * hh[y]) & M24) >> 8;
    st.rowLo[y] = (256 - cc) >> 1;
    st.rowC[y] = cc;
    st.rowRc[y] = (65536 / cc) | 0;
    st.rowT[y] = (((tapeRow[y * 12 + 9] - 128) * 44) >> 7) + 64;
    for (let k = 0; k < N; k++) {
      const pa = SIN[(Math.imul(dyc, KP1[k]) - mat[6 + 2 * k]) >>> 22 & 1023], pb = SIN[(Math.imul(dyc, KP2[k]) - mat[7 + 2 * k]) >>> 22 & 1023];
      const pc = SIN[(Math.imul(dyc, KP3[k]) - mat[22 + k]) >>> 22 & 1023];
      const wear = 256 + (((60 * pa) + (44 * pb) + (30 * pc)) >> 14) + (((tapeRow[y * 12 + 2 + k] - 128) * 9) >> 4);
      st.rowM[y * 8 + k] = (wear * (256 + (((tapeRow[y * 12 + 10] - 128) * 90) >> 7))) >> 8;
    }
  }

  // the red tracer jumps to another strand now and then, and fades over about 1.2 s
  if (st.trk >= N) st.trk = st.trk % N;
  st.trWait -= us;
  if (st.trWait <= 0) {
    const r = rnd32();
    st.trk = (st.trk + 1 + ((r >>> 8) % (N - 1))) % N;
    st.trWait = 6000000 + (rnd32() >>> 16) * 160;
  }
  const step = Math.max(1, (us * 7) >> 15);
  for (let k = 0; k < 7; k++) {
    const target = k === st.trk ? 256 : 0;
    let w = st.wt[k];
    if (w < target) w = Math.min(target, w + step);
    else if (w > target) w = Math.max(target, w - step);
    if (w !== st.wt[k]) {
      st.wt[k] = w;
      buildTrace(k, w);
    }
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.N) update(0, null, params);
  const st = params.st;
  const N = st.N, P = st.P;
  const mply = P === 1 ? 10 - N : N < 5 ? 2 * P : P + 1;
  const baseT = P === 1 ? BASEF : BASEA;
  const plyOff = P === 1 ? 0 : 256;
  const lampsh = st.lampsh, lx = st.lx, ly = st.ly;

  for (let y = 0; y < H; y++) {
    const left = st.rowL[y], right = st.rowR[y];
    const cxs = (left + right) >> 1, rho = (right - left) >> 1;
    const inv = (8388608 / rho) | 0;
    const u0 = 128 - cxs;
    const hh = st.rowH[y], hp = P === 1 ? 0 : st.rowP[y];
    const lo = st.rowLo[y], cc = st.rowC[y], rc = st.rowRc[y];
    const dk = CONTACT[y], trs = st.rowT[y];
    const xl = left >> 8, xr = right >> 8;
    let covL = (((xl + 1) << 8) - left) >> 4;
    covL = covL > 16 ? 16 : covL;
    let covR = (right - (xr << 8)) >> 4;
    covR = covR > 16 ? 16 : covR;
    const bgRow = BYR[y];
    const gy = GY[y - ly + 128];

    const bg = (x) => {
      let v = ((AX[x] * bgRow * 3) >> 11) + ((GX[x - lx + 64] * gy) >> 10);
      if (x > xr) {
        const d = x - xr;
        if (d < 16) v -= SHAD[d];
      } else if (x < xl) {
        const d = xl - x;
        if (d < 16) v += HALO[d];
      }
      v = v < 0 ? 0 : v > 255 ? 255 : v;
      return [BGP[v * 3], BGP[v * 3 + 1], BGP[v * 3 + 2]];
    };
    const rope = (x) => {
      const u = u0 + (x << 8);
      let i = (u * inv) >> 16;
      i = i < -128 ? -128 : i > 128 ? 128 : i;
      const th = THETA[i + 128];
      const b = LIGHT[(th >> 6) + 320 + lampsh];
      const xs = ((th + hh) & 0xffff) * N;
      const f = (xs >> 8) & 255;
      const k = xs >> 16;
      const fr = f - lo;
      if (fr < 0 || fr >= cc) {
        let v = (((b * WG[x]) >> 8) * (y < YC ? 150 : 46)) >> 8;
        v -= dk >> 1;
        v = v < 0 ? 0 : v;
        return [WOOD[v * 3], WOOD[v * 3 + 1], WOOD[v * 3 + 2]];
      }
      const fb = (fr * rc) >> 8;
      const s = SHADE[fb];
      const g = ((((baseT[fb] + hp) & 0xffff) * mply) >> 8) & 255;
      let v = (b * s) >> 8;
      v = (v * PLY[plyOff + g]) >> 8;
      v = (v * st.rowM[y * 8 + k]) >> 8;
      v = v > 255 ? 255 : v;
      v -= dk;
      v = v < 0 ? 0 : v;
      const o = (k * 256 + v) * 3;
      const w = TRM[k * 384 + fb + trs];
      if (w) return [COLK[o] + (((COLR[v * 3] - COLK[o]) * w) >> 8), COLK[o + 1] + (((COLR[v * 3 + 1] - COLK[o + 1]) * w) >> 8), COLK[o + 2] + (((COLR[v * 3 + 2] - COLK[o + 2]) * w) >> 8)];
      return [COLK[o], COLK[o + 1], COLK[o + 2]];
    };

    for (let x = 0; x < W; x++) {
      let c;
      if (x < xl || x > xr) c = bg(x);
      else if (x === xl || x === xr) {
        const cov = x === xl ? covL : covR;
        const r = rope(x), b = bg(x);
        c = [(r[0] * cov + b[0] * (16 - cov)) >> 4, (r[1] * cov + b[1] * (16 - cov)) >> 4, (r[2] * cov + b[2] * (16 - cov)) >> 4];
      } else c = rope(x);
      display.setPixel(x, y, c[0], c[1], c[2]);
    }
  }
}
