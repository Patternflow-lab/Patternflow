// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Loopover
// Author:  patternflow-lab
// Lineage: Loopover, the torus sliding puzzle (Cary Huang, 2018, year from memory); the walk on the move stack and the drawing original, pattern round 331
// Twin:    incoming/pattern-study/patterns/loopover.js (the JavaScript is the source of truth)
//
// The device's copy of Loopover, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything after setup() is integer arithmetic on three tables setup()
// builds: a 1024-step sine, a stripe profile and a 16 by 16 palette of every
// mix of the two stripe sets, so a LED costs two tile reads, six multiplies
// for the two stripe phases, two profile reads and one palette read, where a
// literal port would blend colours with nine more multiplies. No libm call
// runs after setup(), nothing is allocated, and the statics come to about 6 KB.
// The clocks are 32-bit integers that wrap by themselves.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace Loopover {
const char* NAME = "Loopover";
const char* const KNOB_LABELS[4] = {"Disorder", "Tiles", "Twist", "Band"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int32_t GLIDE_US = 300000;
constexpr int32_t GAP_US = 60000;
constexpr int32_t REST_US = 900000;
constexpr int MAX_STACK = 512;

// knobs, opening where the Lab opens them
float disorder = 0.0f;
float tiles = 2.0f;
float twist = 0.0f;
float band = 0.06f;

int16_t SIN[1024];      // Q14, 1024 steps a turn
uint8_t BAND[256];      // stripe cross-section, 0..15
uint8_t COL[16 * 16 * 3];

int cols = 0, logC = -1, logT = 0, tw = 0;
int16_t perm[512];
uint8_t rot[512];
uint16_t stack[MAX_STACK];   // a move: bit 0 column, bit 1 backward, bit 2 twists, first line from bit 3, lines from bit 9
int depth = 0;
int cur = -1;                // the slide in progress, or -1
bool undoing = false;
int32_t prog = 0, hold = 0;
int undo16 = 32768, twist16 = 0, band16 = 0;
uint32_t oA1 = 0x11111111u, oA2 = 0x6a09e667u, oB1 = 0x3c6ef372u, oP1 = 0x510e527fu, oP2 = 0x1f83d9abu;
uint32_t sA = 0, sB = 0x9b05688cu;

inline void apply(int m) {
  const int C = cols, R = 2 * C, idx = (m >> 3) & 63, lines = m >> 9;
  const bool col = m & 1, back = (m >> 1) & 1, turns = (m >> 2) & 1;
  const int turn = back ? 3 : 1;
  for (int j = 0; j < lines; j++) {
    if (!col) {
      int16_t* row = perm + ((idx + j) & (R - 1)) * C;
      if (!back) {
        const int16_t t = row[C - 1];
        for (int c = C - 1; c > 0; c--) row[c] = row[c - 1];
        row[0] = t;
      } else {
        const int16_t t = row[0];
        for (int c = 0; c < C - 1; c++) row[c] = row[c + 1];
        row[C - 1] = t;
      }
      if (turns)
        for (int c = 0; c < C; c++) rot[row[c]] = (rot[row[c]] + turn) & 3;
    } else {
      const int x = (idx + j) & (C - 1);
      if (!back) {
        const int16_t t = perm[(R - 1) * C + x];
        for (int r = R - 1; r > 0; r--) perm[r * C + x] = perm[(r - 1) * C + x];
        perm[x] = t;
      } else {
        const int16_t t = perm[x];
        for (int r = 0; r < R - 1; r++) perm[r * C + x] = perm[(r + 1) * C + x];
        perm[(R - 1) * C + x] = t;
      }
      if (turns)
        for (int r = 0; r < R; r++) rot[perm[r * C + x]] = (rot[perm[r * C + x]] + turn) & 3;
    }
  }
}

// A new slide, drawn at random and kept on the stack. The JavaScript's
// Math.random() draws, in the same order, as 32-bit draws.
inline void push() {
  const int col = (int)(esp_random() >> 31);
  const int n = col ? cols : 2 * cols;
  const int idx = (int)(((uint64_t)esp_random() * (uint32_t)n) >> 32);
  const int back = (int)(esp_random() >> 31);
  const int turns = (int)(esp_random() >> 16) < twist16 ? 1 : 0;
  const int lines = 1 + ((band16 * (n - 1)) >> 16);
  cur = col | (back << 1) | (turns << 2) | (idx << 3) | (lines << 9);
  stack[depth++] = (uint16_t)cur;
  undoing = false;
}

inline void nextMove() {
  bool undo;
  if (depth == 0) undo = false;
  else if (depth == MAX_STACK) undo = true;
  else undo = (int)(esp_random() >> 16) < undo16;
  if (undo) {
    depth--;
    cur = stack[depth] ^ 2;   // the same slide backward, its twist undone with it
    undoing = true;
  } else {
    push();
  }
  prog = 0;
}

// How deep the walk stands when a cut opens: none at Disorder -1, 12 slides at
// 0 and 148 at 1, about where 160 slides of the walk end up.
inline int opening(int u16) {
  const int drift = 65536 - 2 * u16;
  if (drift >= 0) return 12 + ((drift * 148) >> 16);
  const int d = 12 - ((-drift * 14) >> 16);
  return d < 0 ? 0 : d;
}

inline void cut(int lc) {
  cols = 1 << lc;
  logC = lc;
  logT = 6 - lc;
  tw = 1 << logT;
  for (int i = 0; i < 512; i++) {
    perm[i] = (int16_t)i;
    rot[i] = 0;
  }
  depth = 0;
  // the scramble the walk would have reached, made at once
  const int deep = opening(undo16);
  for (int i = 0; i < deep; i++) {
    push();
    apply(cur);
  }
  cur = -1;
  prog = 0;
  hold = 0;
}

void setup() {
  for (int i = 0; i < 1024; i++)
    SIN[i] = (int16_t)PFMath::ifloor(sinf((float)i * (TWO_PI / 1024.0f)) * 16384.0f + 0.5f);
  for (int i = 0; i < 256; i++) {
    int v = ((i - 96) * 255) / 80;
    v = v < 0 ? 0 : v > 255 ? 255 : v;
    BAND[i] = (uint8_t)(((v * v * (765 - 2 * v)) / 65025) >> 4);
  }
  // every mix of the two stripe weights: indigo ground, teal stripes, coral over them, cream where they cross
  static const int BG[3] = {10, 8, 34}, CA[3] = {0, 168, 160}, CB[3] = {246, 96, 52}, CX[3] = {255, 226, 170};
  for (int a = 0; a < 16; a++)
    for (int b = 0; b < 16; b++) {
      const int wA = a * 17, wB = b * 17, wX = (wA * wB) >> 8;
      for (int c = 0; c < 3; c++) {
        int v = BG[c] + (((CA[c] - BG[c]) * wA) >> 8);
        v += ((CB[c] - v) * wB) >> 8;
        v += ((CX[c] - v) * wX) >> 9;
        COL[(a * 16 + b) * 3 + c] = (uint8_t)v;
      }
    }
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &disorder, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &tiles, 1.0f, 4.0f, 3.0f / 48.0f);
  PFParams::apply(input, 2, &twist, 0.0f, 1.0f, 1.0f / 48.0f);
  PFParams::apply(input, 3, &band, 0.0f, 1.0f, 1.0f / 48.0f);
  int lc = PFMath::ifloor(tiles + 0.5f);
  lc = lc < 1 ? 1 : lc > 4 ? 4 : lc;
  undo16 = (int)((0.5f - 0.46f * disorder) * 65536.0f);
  twist16 = (int)(twist * 65536.0f);
  band16 = (int)(band * 32768.0f);
  if (lc != logC) cut(lc);

  const uint32_t us = (uint32_t)(dt * 1000000.0f + 0.5f);
  oA1 += us * 91u;
  oA2 += us * 38u;
  oB1 += us * 60u;
  oP1 += us * 69u;
  oP2 += us * 52u;
  sA += us * 443u;
  sB -= us * 328u;

  if (cur >= 0) {
    prog += (int32_t)us;
    if (prog >= GLIDE_US) {
      apply(cur);
      cur = -1;
      hold = undoing && depth == 0 ? REST_US : GAP_US;
    }
  } else {
    hold -= (int32_t)us;
    if (hold <= 0) nextMove();
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (cols == 0) {
    PFCanvas::present();
    return;
  }
  const int C = cols, R = 2 * C, lc = logC, lt = logT, tm = tw - 1;

  // this frame's stripes: direction (Q14), spacing (Q16 phase a LED) and slide
  const int aA = (150 + ((70 * SIN[oA1 >> 22]) >> 14) + ((30 * SIN[oA2 >> 22]) >> 14)) & 1023;
  const int aB = (724 + ((90 * SIN[oB1 >> 22]) >> 14)) & 1023;
  const int ca = SIN[(aA + 256) & 1023], sa = SIN[aA];
  const int cb = SIN[(aB + 256) & 1023], sb = SIN[aB];
  const int fA = 16777216 / (14 * 256 + ((4 * 256 * SIN[oP1 >> 22]) >> 14));
  const int fB = 16777216 / (23 * 256 + ((6 * 256 * SIN[oP2 >> 22]) >> 14));
  const int pA = (int)(sA >> 16), pB = (int)(sB >> 16);

  // the slide in progress: which rows or columns, and how far along, in LED
  int mCol = -1, mRow = -1, lines = 0, off = 0;
  if (cur >= 0) {
    int s = (prog * 256) / GLIDE_US;
    s = s > 256 ? 256 : s;
    const int ease = (s * s * (768 - 2 * s)) >> 16;
    off = (ease * tw) >> 8;
    if ((cur >> 1) & 1) off = -off;
    lines = cur >> 9;
    if (cur & 1) mCol = (cur >> 3) & 63;
    else mRow = (cur >> 3) & 63;
  }

  for (int y = 0; y < FRAME_H; y++) {
    const bool rowMoves = mRow >= 0 && (((y >> lt) - mRow) & (R - 1)) < lines;
    for (int x = 0; x < FRAME_W; x++) {
      int xs = x, ys = y;
      if (rowMoves) xs = (x - off + FRAME_W) & (FRAME_W - 1);
      else if (mCol >= 0 && (((x >> lt) - mCol) & (C - 1)) < lines) ys = (y - off + FRAME_H) & (FRAME_H - 1);
      const int id = perm[((ys >> lt) << lc) + (xs >> lt)];
      const int lx = xs & tm, ly = ys & tm;
      int sx, sy;
      switch (rot[id]) {
        case 0: sx = lx; sy = ly; break;
        case 1: sx = ly; sy = tm - lx; break;
        case 2: sx = tm - lx; sy = tm - ly; break;
        default: sx = tm - ly; sy = lx; break;
      }
      const int X = ((id & (C - 1)) << lt) + sx - 32;
      const int Y = ((id >> lc) << lt) + sy - 64;
      const int u = (((((X * ca + Y * sa) >> 6) * fA) >> 8) + pA) & 0xffff;
      const int v = (((((X * cb + Y * sb) >> 6) * fB) >> 8) + pB) & 0xffff;
      const int k = ((BAND[u < 32768 ? u >> 7 : (65535 - u) >> 7] << 4) + BAND[v < 32768 ? v >> 7 : (65535 - v) >> 7]) * 3;
      PFCanvas::setPixel(x, y, COL[k], COL[k + 1], COL[k + 2]);
    }
  }
  PFCanvas::present();
}
}  // namespace Loopover
