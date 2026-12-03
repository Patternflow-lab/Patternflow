// ===== Patternflow pattern =====
// Title:   Loopover
// Family:  toy
// Idea:    A picture of two sets of soft crossing stripes is cut into square tiles on a torus, and bands of rows or columns slide one tile along at a time, wrapping round the edges, while a random walk on the list of slides made decides whether the next one adds to the scramble or takes the last one back, so the picture breaks into a patchwork, heals for a moment and breaks again.
// Author:  patternflow-lab
// Date:    2026-12-03
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: Loopover, the torus sliding puzzle (Cary Huang, 2018, year from memory); the walk on the move stack and the drawing original, pattern round 331
// Round:   331
// ===============================
// @matrix 64x128
// @knobs Disorder=-1..1, Tiles=1..4, Twist=0..1, Band=0..1
//
// Knob 1: Disorder. How far the scramble wanders from the picture. Each slide either takes the last one back or makes a new one, and Disorder sets the odds: at -1 twenty-four in twenty-five slides undo, so the picture is whole nearly all the time and a slip heals at once; at 0, the opening, it is a fair coin, and the patchwork deepens and heals in long uneven swings; at 1 only one slide in twenty-five is undone and the picture stays a deep patchwork (never more than 512 slides from whole). When the last slide is undone the whole picture holds for 0.9 s.
// Knob 2: Tiles. How the picture is cut: 2 tiles across at 1 (32 LED tiles, 8 in all), 4 across at 2, the opening (16 LED, 32 tiles), 8 across from 2.5 (8 LED) and 16 across at 4 (4 LED, 512 tiles). Changing it puts every tile home and makes new slides at once, 12 at the opening Disorder, none at -1 and 148 at 1, so the new cut opens about as scrambled as 160 slides of the walk would leave it, whatever the random draws.
// Knob 3: Twist. The share of slides that turn every tile they carry a quarter turn, from none at 0, the opening, to all at 1. Undoing a slide turns its tiles back. A turned tile stands its stripes the other way, so with Twist up the patchwork becomes a weave of stripes at right angles to each other.
// Knob 4: Band. How many neighbouring rows or columns one slide carries together: one at the opening 0.06, up to half the picture at 1 (four of eight rows, two of four columns at the opening cut). Narrow bands fray the picture into thin offset strips; wide ones shear it in big blocks.
//
// The picture. Two sets of soft stripes, teal and coral on a deep indigo ground, cream where they cross. Each set turns, slides and changes its spacing on clocks of its own (47, 62, 71, 83, 114 s and stripe slides of 9.7 and 13.1 s), so the whole picture never comes back the same.
//
// The slides. A slide moves a band of rows or columns of tiles one tile along, eased over 0.3 s, with 0.06 s between slides. The tile pushed off one edge comes back in at the other. Every slide made is kept on a stack; the next slide either pops the stack and undoes the top one exactly (band and twist included) or draws a new one at random and pushes it.
//
// The device twin, loopover.h, draws the same frames: everything below is integer arithmetic on tables built at load (a sine, a stripe profile and a 16 by 16 palette of every mix of the two stripe sets), the clocks count microseconds, and every random number is one 32-bit draw, so a .h that draws esp_random() where this draws Math.random() matches it frame for frame.

const W = 64;
const H = 128;
const GLIDE_US = 300000;
const GAP_US = 60000;
const REST_US = 900000;
const MAX_STACK = 512;

// sine in Q14, 1024 steps a turn
const SIN = new Int32Array(1024);
for (let i = 0; i < 1024; i++) SIN[i] = Math.round(Math.sin((i * 2 * Math.PI) / 1024) * 16384);
// a stripe's cross-section: triangle position 0..255 to weight 0..15, soft edges, a third of the period lit
const BAND = new Uint8Array(256);
for (let i = 0; i < 256; i++) {
  let v = (((i - 96) * 255) / 80) | 0;
  v = v < 0 ? 0 : v > 255 ? 255 : v;
  BAND[i] = ((v * v * (765 - 2 * v)) / 65025) >> 4;
}
// every mix of the two stripe weights: indigo ground, teal stripes, coral over them, cream where they cross
const COL = new Uint8Array(16 * 16 * 3);
{
  const BG = [10, 8, 34], CA = [0, 168, 160], CB = [246, 96, 52], CX = [255, 226, 170];
  for (let a = 0; a < 16; a++)
    for (let b = 0; b < 16; b++) {
      const wA = a * 17, wB = b * 17, wX = (wA * wB) >> 8;
      for (let c = 0; c < 3; c++) {
        let v = BG[c] + (((CA[c] - BG[c]) * wA) >> 8);
        v += ((CB[c] - v) * wB) >> 8;
        v += ((CX[c] - v) * wX) >> 9;
        COL[(a * 16 + b) * 3 + c] = v;
      }
    }
}

// one 32-bit random draw; the twin's esp_random()
const rnd32 = () => Math.floor(Math.random() * 4294967296);

function newState() {
  return {
    cols: 0, logC: 0, tw: 0, logT: 0,
    perm: new Int16Array(512), rot: new Uint8Array(512), stack: new Int32Array(MAX_STACK), depth: 0,
    move: -1, prog: 0, wait: 0, undoing: false,
    undo16: 32768, twist16: 0, band16: 0,
    // 32-bit clocks
    oA1: 0x11111111, oA2: 0x6a09e667, oB1: 0x3c6ef372, oP1: 0x510e527f, oP2: 0x1f83d9ab, sA: 0, sB: 0x9b05688c,
  };
}

// a move: bit 0 column (else row), bit 1 backward, bit 2 twists, the first line from bit 3, how many lines from bit 9
function apply(st, m) {
  const C = st.cols, R = 2 * C, col = m & 1, back = (m >> 1) & 1, twist = (m >> 2) & 1, idx = (m >> 3) & 63, lines = m >> 9;
  const perm = st.perm, rot = st.rot, turn = back ? 3 : 1;
  for (let j = 0; j < lines; j++) {
    if (!col) {
      const base = ((idx + j) & (R - 1)) * C;
      if (!back) {
        const t = perm[base + C - 1];
        for (let c = C - 1; c > 0; c--) perm[base + c] = perm[base + c - 1];
        perm[base] = t;
      } else {
        const t = perm[base];
        for (let c = 0; c < C - 1; c++) perm[base + c] = perm[base + c + 1];
        perm[base + C - 1] = t;
      }
      if (twist) for (let c = 0; c < C; c++) rot[perm[base + c]] = (rot[perm[base + c]] + turn) & 3;
    } else {
      const x = (idx + j) & (C - 1);
      if (!back) {
        const t = perm[(R - 1) * C + x];
        for (let r = R - 1; r > 0; r--) perm[r * C + x] = perm[(r - 1) * C + x];
        perm[x] = t;
      } else {
        const t = perm[x];
        for (let r = 0; r < R - 1; r++) perm[r * C + x] = perm[(r + 1) * C + x];
        perm[(R - 1) * C + x] = t;
      }
      if (twist) for (let r = 0; r < R; r++) rot[perm[r * C + x]] = (rot[perm[r * C + x]] + turn) & 3;
    }
  }
}

function nextMove(st) {
  let undo;
  if (st.depth === 0) undo = false;
  else if (st.depth === MAX_STACK) undo = true;
  else undo = rnd32() >>> 16 < st.undo16;
  if (undo) {
    st.depth--;
    st.move = st.stack[st.depth] ^ 2; // the same slide backward, its twist undone with it
    st.undoing = true;
  } else push(st);
  st.prog = 0;
}

// a new slide, drawn at random and kept on the stack
function push(st) {
  const col = rnd32() >>> 31;
  const n = col ? st.cols : 2 * st.cols;
  const idx = Math.floor((rnd32() * n) / 4294967296);
  const back = rnd32() >>> 31;
  const twist = rnd32() >>> 16 < st.twist16 ? 1 : 0;
  const lines = 1 + ((st.band16 * (n - 1)) >> 16);
  st.move = col | (back << 1) | (twist << 2) | (idx << 3) | (lines << 9);
  st.stack[st.depth++] = st.move;
  st.undoing = false;
}

// How deep the walk stands when a cut opens: none at Disorder -1, 12 slides at
// 0 and 148 at 1, about where 160 slides of the walk end up. Made as new slides
// rather than walked, so the opening does not hang on the random draws.
function opening(undo16) {
  const drift = 65536 - 2 * undo16;
  return drift >= 0 ? 12 + ((drift * 148) >> 16) : Math.max(0, 12 - ((-drift * 14) >> 16));
}

function cut(st, logC) {
  st.cols = 1 << logC;
  st.logC = logC;
  st.logT = 6 - logC;
  st.tw = 1 << st.logT;
  for (let i = 0; i < 512; i++) {
    st.perm[i] = i;
    st.rot[i] = 0;
  }
  st.depth = 0;
  // the scramble the walk would have reached, made at once
  const deep = opening(st.undo16);
  for (let i = 0; i < deep; i++) {
    push(st);
    apply(st, st.move);
  }
  st.move = -1;
  st.prog = 0;
  st.wait = 0;
}

export function setup(params) {
  params.st = newState();
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const disorder = kv[0] < -1 ? -1 : kv[0] > 1 ? 1 : kv[0];
  let logC = Math.floor(kv[1] + 0.5);
  logC = logC < 1 ? 1 : logC > 4 ? 4 : logC;
  const twist = kv[2] < 0 ? 0 : kv[2] > 1 ? 1 : kv[2];
  const band = kv[3] < 0 ? 0 : kv[3] > 1 ? 1 : kv[3];
  st.undo16 = Math.floor((0.5 - 0.46 * disorder) * 65536);
  st.twist16 = Math.floor(twist * 65536);
  st.band16 = Math.floor(band * 32768);
  if (logC !== st.logC) cut(st, logC);

  const us = Math.round(dt * 1e6);
  st.oA1 = (st.oA1 + Math.imul(us, 91)) >>> 0;
  st.oA2 = (st.oA2 + Math.imul(us, 38)) >>> 0;
  st.oB1 = (st.oB1 + Math.imul(us, 60)) >>> 0;
  st.oP1 = (st.oP1 + Math.imul(us, 69)) >>> 0;
  st.oP2 = (st.oP2 + Math.imul(us, 52)) >>> 0;
  st.sA = (st.sA + Math.imul(us, 443)) >>> 0;
  st.sB = (st.sB - Math.imul(us, 328)) >>> 0;

  if (st.move >= 0) {
    st.prog += us;
    if (st.prog >= GLIDE_US) {
      apply(st, st.move);
      st.move = -1;
      st.wait = st.undoing && st.depth === 0 ? REST_US : GAP_US;
    }
  } else {
    st.wait -= us;
    if (st.wait <= 0) nextMove(st);
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.cols) update(0, null, params);
  const st = params.st;
  const C = st.cols, R = 2 * C, logC = st.logC, logT = st.logT, tw = st.tw, tm = tw - 1;
  const perm = st.perm, rot = st.rot;

  // this frame's stripes: direction (Q14), spacing (Q16 phase a LED) and slide
  const aA = (150 + ((70 * SIN[st.oA1 >>> 22]) >> 14) + ((30 * SIN[st.oA2 >>> 22]) >> 14)) & 1023;
  const aB = (724 + ((90 * SIN[st.oB1 >>> 22]) >> 14)) & 1023;
  const ca = SIN[(aA + 256) & 1023], sa = SIN[aA];
  const cb = SIN[(aB + 256) & 1023], sb = SIN[aB];
  const fA = (16777216 / (14 * 256 + ((4 * 256 * SIN[st.oP1 >>> 22]) >> 14))) | 0;
  const fB = (16777216 / (23 * 256 + ((6 * 256 * SIN[st.oP2 >>> 22]) >> 14))) | 0;
  const pA = st.sA >>> 16, pB = st.sB >>> 16;

  // the slide in progress: which rows or columns, and how far along, in LED
  let mCol = -1, mRow = -1, lines = 0, off = 0;
  if (st.move >= 0) {
    let s = ((st.prog * 256) / GLIDE_US) | 0;
    s = s > 256 ? 256 : s;
    const ease = (s * s * (768 - 2 * s)) >> 16;
    off = (ease * tw) >> 8;
    if ((st.move >> 1) & 1) off = -off;
    lines = st.move >> 9;
    if (st.move & 1) mCol = (st.move >> 3) & 63;
    else mRow = (st.move >> 3) & 63;
  }

  for (let y = 0; y < H; y++) {
    const rowMoves = mRow >= 0 && (((y >> logT) - mRow) & (R - 1)) < lines;
    for (let x = 0; x < W; x++) {
      let xs = x, ys = y;
      if (rowMoves) xs = (x - off + W) & (W - 1);
      else if (mCol >= 0 && (((x >> logT) - mCol) & (C - 1)) < lines) ys = (y - off + H) & (H - 1);
      const id = perm[((ys >> logT) << logC) + (xs >> logT)];
      const lx = xs & tm, ly = ys & tm;
      let sx, sy;
      switch (rot[id]) {
        case 0: sx = lx; sy = ly; break;
        case 1: sx = ly; sy = tm - lx; break;
        case 2: sx = tm - lx; sy = tm - ly; break;
        default: sx = tm - ly; sy = lx;
      }
      const X = ((id & (C - 1)) << logT) + sx - 32;
      const Y = ((id >> logC) << logT) + sy - 64;
      const u = (((((X * ca + Y * sa) >> 6) * fA) >> 8) + pA) & 0xffff;
      const v = (((((X * cb + Y * sb) >> 6) * fB) >> 8) + pB) & 0xffff;
      const k = ((BAND[u < 32768 ? u >> 7 : (65535 - u) >> 7] << 4) + BAND[v < 32768 ? v >> 7 : (65535 - v) >> 7]) * 3;
      display.setPixel(x, y, COL[k], COL[k + 1], COL[k + 2]);
    }
  }
}
