// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Drawn Out
// Author:  patternflow-lab
// Lineage: string-pull painting, the studio craft of drawing an inked string out from under a pressed sheet, pattern round 663
// Twin:    incoming/pattern-study/patterns/drawn-out.js (the JavaScript is the source of truth)
// Round:   663
//
// The device's copy of Drawn Out, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer. setup() takes 344 KB in one piece from the heap: the paper in half LEDs with the way its
// silk runs, the same settled to whole LEDs for this sheet and the one going, and a layer for the strings. PFMem takes
// PSRAM first. Only the half LEDs a string swept over since the last tick are settled again, and the paper for the next
// sheet is wiped over forty ticks. The first update pulls one whole throw before it shows anything, about a quarter of
// a second by the estimate. No libm call runs after setup().

#pragma once
#include <Arduino.h>
#include <string.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace DrawnOut {
const char* NAME = "Drawn Out";
const char* const KNOB_LABELS[4] = {"Coil", "Strings", "Tug", "Soak"};

constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = 64, H = 128, N = W * H;
constexpr int32_t CW = 128, CH = 256, CN = CW * CH;  // the paper in half LEDs
constexpr int32_t MN = 150, MS = 5;                  // points in the longest string, and strings at once
constexpr int32_t TICK = 16667;                      // 60 ticks a second
constexpr int32_t D = 2560;                          // between two points, 1024 to the LED
constexpr int32_t PLAN = 0, LAY = 1, BEAT = 2, PULL = 3, REST = 4;
constexpr int32_t SLIDE_T = 54;  // ticks a finished sheet takes to go
constexpr int32_t WIPE_T = 40;   // and ticks the paper under it takes to be wiped
constexpr int32_t NS = 10;
static const int32_t COUNT[MS] = {150, 124, 104, 90, 78};  // points in each string, by how many strings there are
static const int32_t RAD[MS] = {20, 16, 13, 11, 9};        // and how wide a loop is, LEDs
// sheets: the paper, then three dyes, each from the tail to the head
static const uint32_t SHEETS[NS][7] = {
    {0x000000, 0xff3a5e, 0xffb43c, 0x2a5cff, 0x40e8d8, 0xb43cff, 0xff78b4},
    {0x2a0624, 0xff7a1e, 0xffe678, 0xe0207a, 0xff9ab0, 0x12a0b4, 0xa0f0dc},
    {0x02262a, 0x14b478, 0xe6f06e, 0xf0508c, 0xffc8a0, 0x1e6ee6, 0x8cdcff},
    {0x1c1040, 0x6e3cff, 0xf08cff, 0xff4632, 0xffb450, 0x00b4c8, 0xc8ffdc},
    {0x3a0a0e, 0xf02846, 0xffa08c, 0xffaa14, 0xfff0a0, 0x7832dc, 0xf0a0f0},
    {0x081038, 0xfa5a14, 0xffdc82, 0x1450f0, 0x78c8ff, 0xf0f0ff, 0x6e96ff},
    {0x0c1c60, 0xffffff, 0xffc83c, 0xff5a3c, 0xffd2b4, 0x28c8ff, 0xdcffff},
    {0x044038, 0xffe6a0, 0xff8c1e, 0xf0f0dc, 0x8ce6c8, 0xdc1e50, 0xff9678},
    {0x000000, 0xe6e6ff, 0x5a64c8, 0xdc1428, 0xff8c78, 0xfff0d2, 0xc89650},
    {0x34104a, 0xffd23c, 0xff6e78, 0x32dcaa, 0xf0ffb4, 0xff50c8, 0xffc8f0},
};

float coilK = 0.0f, stringsK = 2.0f, tugK = 0.0f, soakK = 0.06f;  // where the Lab opens them

static uint32_t* CO = nullptr;  // the paper: colour, and the cosine and sine of twice the way the silk runs
static int8_t *CC, *CS;
static uint32_t *PX, *QX;  // the same in whole LEDs, for this sheet and for the one going
static int8_t *PC, *PS, *QC, *QS;
static uint16_t* list;  // LEDs swept over since they were last settled
static uint8_t *dirty, *OV, *OJ;
static int32_t nl = 0;
static int16_t SINE[1024];
static uint16_t CAP[512];  // how much of the pull is left when the string has turned so many 16ths of a radian, Q8
static int32_t X[MS][MN], Y[MS][MN], OX[MN], OY[MN];
static int32_t seed[MS], dye[MS], pulled[MS], go[MS], done[MS], dir[MS], age[MS], goalX[MS], goalY[MS], sway[MS];
static int32_t occ[32], GX[W], GY[H];
static uint32_t cord[MS], rs = 1, gs = 1, t = 0;
static int32_t acc = 0, k1 = 0, k2 = 512, k3 = 0, k4 = 15;
static int32_t n = 2, cnt = 112, phase = PLAN, then = LAY, pj = 0, pt = 0, sheet = 0, next = 0, off = 0, slide = 0, wiped = 0, last = 0, hurry = 0, p1 = 0, kind = 0, throws = 0, dyeAt = 0;
static bool init = false;
static uint32_t inkC;  // what the patch being filled is filled with: colour, how thick, the way its silk runs
static int32_t inkA, inkC2, inkS2;

static inline int32_t iabs(int32_t v) { return v < 0 ? -v : v; }
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
// angles are 65536 to the turn
static inline int32_t sn(int32_t a) { return SINE[(a >> 6) & 1023]; }
static inline int32_t cs(int32_t a) { return SINE[((a >> 6) + 256) & 1023]; }
static inline uint32_t mix(uint32_t a, uint32_t b, uint32_t k) {
  const uint32_t z = 256u - k;
  return ((((a & 0xff00ffu) * z + (b & 0xff00ffu) * k) >> 8) & 0xff00ffu) | ((((a & 0xff00u) * z + (b & 0xff00u) * k) >> 8) & 0xff00u);
}
static int32_t isqrt(int32_t v) {
  int32_t r = 0, b = 1 << 30;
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
static inline int32_t shake(uint32_t& r, int32_t m) {
  r ^= r << 13;
  r ^= r >> 17;
  r ^= r << 5;
  return (int32_t)(r >> 16) % m;
}
static int32_t rnd(int32_t m) { return shake(rs, m); }
static int32_t gr(int32_t m) { return shake(gs, m); }
static int32_t knob256(float v, int32_t lo, int32_t hi) { return clip(PFMath::ifloor(v * 256.0f), lo, hi); }

void setup() {
  if (CO) return;
  uint8_t* p = (uint8_t*)PFMem::alloc(CN * 6 + N * 19);
  if (!p) return;
  memset(p, 0, CN * 6 + N * 19);
  CO = (uint32_t*)p;
  PX = CO + CN;
  QX = PX + N;
  list = (uint16_t*)(QX + N);
  CC = (int8_t*)(list + N);
  CS = CC + CN;
  PC = CS + CN;
  PS = PC + N;
  QC = PS + N;
  QS = QC + N;
  dirty = (uint8_t*)(QS + N);
  OV = dirty + N;
  OJ = OV + N;
  // Bhaskara's sine, 1024 to the turn, Q14
  for (int32_t i = 0; i < 512; i++) {
    const int32_t v = i * (512 - i), q = (int32_t)((int64_t)v * 262144 / (1310720 - 4 * v));
    SINE[i] = (int16_t)q;
    SINE[i + 512] = (int16_t)-q;
  }
  uint32_t v = 65536;
  for (int32_t i = 0; i < 512; i++) {
    CAP[i] = (uint16_t)(v >> 8);
    v = (uint32_t)(((uint64_t)v * 65046) >> 16);
  }
}

// lays string j out from its seed; gives back how far it strays off the panel
static int32_t gen(int32_t j, int32_t sd, bool mark) {
  gs = (uint32_t)sd | 1u;
  gr(9);
  gr(9);
  const int32_t k = k1 + 256, R0 = RAD[n - 1], gx = goalX[j], gy = goalY[j];
  int32_t x, y, a;
  const int32_t sp = (j * 2 + 1 - n) * 20 / n, e = kind == 3 ? (j + throws) & 1 : kind == 2 ? 2 + ((j + throws) & 1) : kind;
  if (e < 2) {
    x = 32 + sp + gr(15) - 7;
    y = e ? -5 : 133;
    a = e ? 16384 : -16384;
  } else {
    x = e == 2 ? -5 : 69;
    y = 64 + sp * 2 + gr(49) - 24;
    a = e == 2 ? 0 : 32768;
  }
  dir[j] = a + 32768;
  x *= 1024;
  y *= 1024;
  const int32_t sw = 700 + gr(900), swing = sw * (gr(2) * 2 - 1), sw0 = gr(256), sw1 = 1500 + gr(1400);
  int32_t left = 0, bend = 0, grow = 0, el = 0, eph = 0, eh = 1, tw = 0, stray = 0, sign = 0;
  bool lead = true, arc = false;
  const int32_t T0 = 17000 + ((k * 66000) >> 9);  // how far a loop turns
  for (int32_t i = 0; i < cnt; i++) {
    X[j][i] = x;
    Y[j][i] = y;
    const int32_t lx = x >> 10, ly = y >> 10;
    if (!lead) {
      if (mark) occ[(clip(ly, 0, 127) >> 4) * 4 + (clip(lx, 0, 63) >> 4)]++;
      stray += imax(0, imax(3 - lx, lx - 60)) + imax(0, imax(5 - ly, ly - 122));
    }
    if (lead) {
      const int32_t dx = gx - lx, dy = gy - ly, d2 = dx * dx + dy * dy;
      const int32_t cr = (cs(a) * dy - sn(a) * dx) >> 10, dt = cs(a) * dx + sn(a) * dy;
      bend = (dt < 0 ? (cr < 0 ? -1500 : 1500) : clip(cr * 3, -1300, 1300)) + ((swing * sn(sw0 * 256 + i * sw1)) >> 14);
      left = 1;
      if (d2 < 150 || i * 9 > cnt * 4) {
        lead = false;
        left = 0;
        arc = false;
      }
    }
    if (!lead && left <= 0) {
      if (arc) {
        arc = false;
        left = 2 + gr(4) + ((512 - k) >> 6);
        bend = -(bend >> 2);
        grow = 0;
      } else {
        arc = true;
        const int32_t r = imax(5, R0 * (340 - ((k * 150) >> 9)) * (75 + gr(60)) / 25600);  // LEDs
        const int32_t nx = -sn(a), ny = cs(a);
        int32_t bc = 1 << 30, bs = 1;
        for (int32_t q = -1; q <= 1; q += 2) {
          const int32_t cx = lx + ((q * nx * r) >> 14), cy = ly + ((q * ny * r) >> 14);
          int32_t c = gr(20) + (q == sign ? 10 : 0);
          c += imax(0, imax(r + 2 - cx, cx + r - 61)) * 12 + imax(0, imax(r + 4 - cy, cy + r - 120)) * 9;
          c += occ[(clip(cy, 0, 127) >> 4) * 4 + (clip(cx, 0, 63) >> 4)] * 2;
          if (c < bc) {
            bc = c;
            bs = q;
          }
        }
        sign = bs;
        bend = bs * (26077 / r);  // 65536 / 2 pi * 2.5 LEDs
        left = (T0 + gr(12000)) / iabs(bend) + 1;
        grow = gr(3) - 1;
        el = 60 + gr(110);
        eph = gr(256) << 8;
        eh = 1 + gr(2);
        tw = 0;
      }
    }
    if (arc && !lead) {
      a += (bend * (256 + ((el * sn(tw * eh + eph)) >> 14))) >> 8;
      tw += bend;
      bend += (bend * grow) >> 5;
    } else a += bend;
    left--;
    x += (cs(a) * D) >> 14;
    y += (sn(a) * D) >> 14;
  }
  return stray;
}
static void plan(int32_t j) {
  // where on the paper there is least so far, and the farther from the hand the better
  const int32_t e = kind == 3 ? (j + throws) & 1 : kind;
  int32_t gb = 1 << 30, gc = 0;
  for (int32_t c = 0; c < 32; c++) {
    const int32_t cy = c >> 2, far = e == 0 ? cy : e == 1 ? 7 - cy : 3;
    const int32_t v = occ[c] * 5 + rnd(26) + far * 3 + (cy == 0 || cy == 7 ? 8 : 0);
    if (v < gb) {
      gb = v;
      gc = c;
    }
  }
  goalX[j] = 14 + (gc & 3) * 12;
  goalY[j] = 12 + (gc >> 2) * 15;
  int32_t best = 1 << 30, bs = 0;
  const int32_t hi = rnd(65536), base = (hi << 14) | rnd(16384);
  for (int32_t c = 0; c < 6; c++) {
    const int32_t sd = base + c * 7919, v = gen(j, sd, false);
    if (v < best) {
      best = v;
      bs = sd;
    }
  }
  seed[j] = bs;
  gen(j, bs, true);
  sway[j] = rnd(3) ? 0 : 3000 + rnd(4000);
}
// how the strings of a throw lie is worked out one string a tick, and then the throw goes on to the phase it is for
static void newThrow(int32_t to) {
  n = clip((k2 + 128) >> 8, 1, 5);
  cnt = COUNT[n - 1];
  p1 = k1;
  for (int32_t j = 0; j < n; j++) {
    dye[j] = dyeAt++ % 3;
    pulled[j] = done[j] = age[j] = 0;
    go[j] = 4 + j * 26 + rnd(14);
  }
  phase = PLAN;
  then = to;
  pj = 0;
  throws++;
  hurry = 0;
}
// the halves of LEDs are wiped for the next sheet while the finished one, kept in whole LEDs, still lies there
static void wipe(int32_t to) {
  const uint32_t p = SHEETS[next][0];
  for (int32_t i = wiped; i < to; i++) CO[i] = p;
  memset(CC + wiped, 0, to - wiped);
  memset(CS + wiped, 0, to - wiped);
  wiped = to;
}
template <typename T>
static inline void trade(T*& a, T*& b) {
  T* c = a;
  a = b;
  b = c;
}
// the finished sheet is drawn off towards the hand, and on the one under it the next strings are already being pulled
static void newSheet() {
  if (wiped < CN) wipe(CN);
  wiped = 0;
  trade(PX, QX);
  trade(PC, QC);
  trade(PS, QS);
  for (int32_t i = 0; i < N; i++) PX[i] = SHEETS[next][0];
  memset(PC, 0, N);
  memset(PS, 0, N);
  sheet = next;
  off = kind;
  slide = 1;
  kind = (kind + 1 + rnd(3)) & 3;
  throws = 0;
  dyeAt = rnd(3);
  memset(occ, 0, sizeof occ);
  newThrow(PULL);
}

static inline void dab(int32_t x, int32_t y) {
  const int32_t i = y * CW + x, l = (y >> 1) * W + (x >> 1);
  CO[i] = mix(CO[i], inkC, (uint32_t)inkA);
  CC[i] = (int8_t)((CC[i] * (256 - inkA) + inkC2 * inkA) >> 8);
  CS[i] = (int8_t)((CS[i] * (256 - inkA) + inkS2 * inkA) >> 8);
  if (!dirty[l]) {
    dirty[l] = 1;
    list[nl++] = (uint16_t)l;
  }
}
// one triangle of swept paper, corners in 16ths of a half LED
static void tri(int32_t ax, int32_t ay, int32_t bx, int32_t by, int32_t cx, int32_t cy) {
  const int32_t ar = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
  if (!ar) return;
  if (ar < 0) {
    const int32_t qx = bx, qy = by;
    bx = cx;
    by = cy;
    cx = qx;
    cy = qy;
  }
  const int32_t x0 = imax(0, (imin(ax, imin(bx, cx)) + 7) >> 4), x1 = imin(CW - 1, (imax(ax, imax(bx, cx)) - 8) >> 4);
  const int32_t y0 = imax(0, (imin(ay, imin(by, cy)) + 7) >> 4), y1 = imin(CH - 1, (imax(ay, imax(by, cy)) - 8) >> 4);
  if (x0 > x1 || y0 > y1) return;
  const int32_t e0 = ay - by, f0 = bx - ax, e1 = by - cy, f1 = cx - bx, e2 = cy - ay, f2 = ax - cx;
  const int32_t b0 = e0 > 0 || (e0 == 0 && f0 > 0) ? 0 : -1, b1 = e1 > 0 || (e1 == 0 && f1 > 0) ? 0 : -1, b2 = e2 > 0 || (e2 == 0 && f2 > 0) ? 0 : -1;
  const int32_t px = x0 * 16 + 8, py = y0 * 16 + 8;
  int32_t r0 = e0 * (px - ax) + f0 * (py - ay) + b0, r1 = e1 * (px - bx) + f1 * (py - by) + b1, r2 = e2 * (px - cx) + f2 * (py - cy) + b2;
  for (int32_t y = y0; y <= y1; y++) {
    int32_t w0 = r0, w1 = r1, w2 = r2;
    for (int32_t x = x0; x <= x1; x++) {
      if ((w0 | w1 | w2) >= 0) dab(x, y);
      w0 += e0 * 16;
      w1 += e1 * 16;
      w2 += e2 * 16;
    }
    r0 += f0 * 16;
    r1 += f1 * 16;
    r2 += f2 * 16;
  }
}
static void settle() {
  for (int32_t k = 0; k < nl; k++) {
    const int32_t l = list[k], i = (l >> 6) * 2 * CW + (l & 63) * 2;
    dirty[l] = 0;
    const uint32_t a = CO[i], b = CO[i + 1], c = CO[i + CW], d = CO[i + CW + 1];
    const uint32_t rb = (a & 0xff00ffu) + (b & 0xff00ffu) + (c & 0xff00ffu) + (d & 0xff00ffu), g = (a & 0xff00u) + (b & 0xff00u) + (c & 0xff00u) + (d & 0xff00u);
    PX[l] = ((rb >> 2) & 0xff00ffu) | ((g >> 2) & 0xff00u);
    PC[l] = (int8_t)((CC[i] + CC[i + 1] + CC[i + CW] + CC[i + CW + 1]) >> 2);
    PS[l] = (int8_t)((CS[i] + CS[i + 1] + CS[i + CW] + CS[i + CW + 1]) >> 2);
  }
  nl = 0;
}
// a string with more paint than it can hold prints the line it was laid in before it moves, a quarter of it a tick
static void blot(int32_t j, int32_t k) {
  const int32_t w = k4 * 7;  // 1024ths of a LED
  if (w < 256) return;
  const uint32_t c0 = SHEETS[sheet][1 + dye[j] * 2], c1 = SHEETS[sheet][2 + dye[j] * 2];
  inkA = 256;
  int32_t px = 0, py = 0, qx = 0, qy = 0;
  const int32_t from = imax(0, ((cnt * k) >> 2) - 1), to = (cnt * (k + 1)) >> 2;
  for (int32_t i = from; i < to; i++) {
    const int32_t x = X[j][i], y = Y[j][i], i0 = i ? i - 1 : 0, i1 = i < cnt - 1 ? i + 1 : i;
    const int32_t dx = X[j][i1] - X[j][i0], dy = Y[j][i1] - Y[j][i0], l = imax(1, isqrt(dx * dx + dy * dy)), nx = -dy * w / l, ny = dx * w / l;
    const int32_t ax = (x + nx) >> 5, ay = (y + ny) >> 5, bx = (x - nx) >> 5, by = (y - ny) >> 5;
    if (i > from) {
      const int32_t l2 = imax(1, (dx * dx + dy * dy) >> 7);
      inkC = mix(c0, c1, (uint32_t)(i * 256 / cnt));
      inkC2 = clip((dx * dx - dy * dy) / l2, -127, 127);
      inkS2 = clip(2 * dx * dy / l2, -127, 127);
      tri(px, py, ax, ay, bx, by);
      tri(px, py, bx, by, qx, qy);
    }
    px = ax;
    py = ay;
    qx = bx;
    qy = by;
  }
}
static void pull(int32_t j) {
  int32_t *const x = X[j], *const y = Y[j];
  const int32_t v = imin(1750, 260 + age[j] * (hurry ? 60 : 22));
  age[j]++;
  memcpy(OX, x, cnt * sizeof(int32_t));
  memcpy(OY, y, cnt * sizeof(int32_t));
  // the pull draws every bend in, the bends nearest the hand hardest, and the string slides up its own groove
  const int32_t ten = 4 + (((k3 + 256) * 110) >> 9), f = v * 256 / D, rub = 256 - ((k3 * 216) >> 8);
  for (int32_t it = 0; it < 2; it++) {
    int32_t turn = 0, px = x[0], py = y[0];
    for (int32_t i = 1; i < cnt - 1; i++) {
      const int32_t qx = x[i], qy = y[i], ax = qx - px, ay = qy - py, bx = x[i + 1] - qx, by = y[i + 1] - qy;
      turn += ((iabs(ax * by - ay * bx) >> 10) * 41) >> 10;
      const int32_t k = (ten * CAP[imin(511, (turn * rub) >> 12)]) >> 8;
      x[i] = qx + ((k * (bx - ax) + 128) >> 8);
      y[i] = qy + ((k * (by - ay) + 128) >> 8);
      px = qx;
      py = qy;
    }
  }
  for (int32_t i = cnt - 1; i > 0; i--) {
    x[i] += ((x[i - 1] - x[i]) * f + 128) >> 8;
    y[i] += ((y[i - 1] - y[i]) * f + 128) >> 8;
  }
  const int32_t hand = dir[j] + ((sway[j] * sn(age[j] * 900)) >> 14);
  x[0] += (v * cs(hand)) >> 14;
  y[0] += (v * sn(hand)) >> 14;
  for (int32_t i = 1; i < cnt; i++) {
    const int32_t dx = x[i] - x[i - 1], dy = y[i] - y[i - 1], l2 = dx * dx + dy * dy;
    if (l2 > D * D) {
      const int32_t l = isqrt(l2);
      x[i] = x[i - 1] + dx * D / l;
      y[i] = y[i - 1] + dy * D / l;
    }
  }
  pulled[j] += v;
  const uint32_t c0 = SHEETS[sheet][1 + dye[j] * 2], c1 = SHEETS[sheet][2 + dye[j] * 2];
  bool live = false;
  // Soak: what a tick lays down, how deep and how wide the bare gaps between two marks of the twist are, and how far apart the marks
  const int32_t wet = k4 + 256, dry = 512 - wet;
  const int32_t load = 240 + ((wet * 300) >> 9), deep = (dry * dry) >> 10, turns = 40 - ((dry * 18) >> 9);
  const int32_t bare = ((dry * 150) >> 9) - 130 + ((imin(256, pulled[j] / (cnt * 10)) * dry) >> 10);
  for (int32_t i = 0; i < cnt - 1; i++) {
    const int32_t x0 = OX[i], y0 = OY[i], x1 = OX[i + 1], y1 = OY[i + 1], x2 = x[i + 1], y2 = y[i + 1], x3 = x[i], y3 = y[i];
    if (x2 > -2048 && x2 < 67584 && y2 > -2048 && y2 < 133120) live = true;
    else if (x3 < -4096 || x3 > 69632 || y3 < -4096 || y3 > 135168) continue;
    const int32_t dx = x1 - x0, dy = y1 - y0, l2 = dx * dx + dy * dy;
    const int32_t sd = iabs((x3 + x2 - x0 - x1) * dy - (y3 + y2 - y0 - y1) * dx) >> 12;  // how far it went sideways
    if (sd < 6) continue;
    // the twist of the string prints as it turns over; where it hardly moves the marks run into one
    const int32_t wave = sn(((pulled[j] * turns) >> 4) + i * 700) >> 6, amp = imin(256, sd * 2), rib = (wave * amp) >> 8;
    const int32_t gap = 256 - clip((wave - bare) * 3, 0, 256);
    int32_t al = imin(load * 300 / (sd + 150), imin(256, (sd - 6) * 9));
    al = (al * (256 - ((((gap * amp) >> 8) * deep) >> 8))) >> 8;
    inkA = clip(al, 0, 256);
    if (!inkA) continue;
    inkC = mix(c0, c1, (uint32_t)(i * 256 / cnt));
    const int32_t l7 = imax(1, l2 >> 7), c2 = clip((dx * dx - dy * dy) / l7, -127, 127), s2 = clip(2 * dx * dy / l7, -127, 127);
    // a rib leans the sheen
    inkC2 = clip(c2 - ((s2 * rib) >> 9), -127, 127);
    inkS2 = clip(s2 + ((c2 * rib) >> 9), -127, 127);
    const int32_t a0 = x0 >> 5, a1 = y0 >> 5, d0 = x2 >> 5, d1 = y2 >> 5;
    tri(a0, a1, x1 >> 5, y1 >> 5, d0, d1);
    tri(a0, a1, d0, d1, x3 >> 5, y3 >> 5);
  }
  if (!live) done[j] = 1;
}
static void lastThrow() {
  last = 1;
  wiped = 0;
  next = (sheet + 1 + rnd(NS - 4)) % NS;
}
static void tick() {
  t++;
  pt++;
  if (slide && ++slide > SLIDE_T) slide = 0;
  if (phase == PLAN) {
    plan(pj++);
    if (pj == n) {
      phase = then;
      pt = 0;
    }
  } else if (phase == LAY) {
    if (pt > 50) {
      phase = BEAT;
      pt = 0;
    }
  } else if (phase == BEAT) {
    if (pt > 24) {
      phase = PULL;
      pt = 0;
    }
  } else if (phase == PULL) {
    bool all = true;
    for (int32_t j = 0; j < n; j++) {
      if (done[j]) continue;
      all = false;
      const int32_t w = pt - go[j];
      if (w > 0) pull(j);
      else if (w > -4) blot(j, w + 3);
    }
    settle();
    if (all) {
      phase = REST;
      pt = 0;
      last = 0;
      if (hurry || throws * n >= 5 || throws >= 3) lastThrow();
    }
  } else {
    if (last && wiped < CN) wipe(imin(CN, CN * pt / (hurry ? 10 : WIPE_T)));
    if (pt > (hurry ? 10 : last ? 200 : 20)) {
      if (last) newSheet();
      else newThrow(LAY);
    }
  }
}
// a knob that changes how strings are laid: strings still lying are laid over again, and a pull under way is the sheet's last
static void turned() {
  const int32_t m = clip((k2 + 128) >> 8, 1, 5), d = iabs(k1 - p1);
  if (m == n && d < 6) return;
  if (phase < PULL) {
    if (m != n) {
      throws--;
      newThrow(phase == PLAN ? then : phase);
    } else if (phase != PLAN) {
      p1 = k1;
      for (int32_t j = 0; j < n; j++) gen(j, seed[j], false);
      if (phase == BEAT) pt = 0;
    }
  } else if (m != n || d > 24) {
    hurry = 1;
    if (phase == REST && !last) lastThrow();
  }
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &coilK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &stringsK, 1.0f, 5.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &tugK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &soakK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!CO) return;
  k1 = knob256(coilK, -256, 256);
  k2 = knob256(stringsK, 256, 1280);
  k3 = knob256(tugK, -256, 256);
  k4 = knob256(soakK, -256, 256);
  if (!init) {
    rs = esp_random() | 1u;
    init = true;
    next = rnd(NS);
    kind = rnd(4);
    newSheet();
    slide = 0;
    while (phase != REST) tick();
    newThrow(LAY);
    while (phase != PULL) tick();
  }
  turned();
  acc += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  while (acc >= TICK) {
    acc -= TICK;
    tick();
  }
}

static inline void put(int32_t l, int32_t w, int32_t j) {
  OV[l] = (uint8_t)imin(255, OV[l] + ((w * 180) >> 16));
  OJ[l] = (uint8_t)j;
}
void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!CO) {
    PFCanvas::present();
    return;
  }
  memset(OV, 0, N);
  // the strings, a LED and a half wide
  if (phase != PLAN && phase != REST) {
    for (int32_t j = 0; j < n; j++) {
      if (done[j]) continue;
      const int32_t from = phase == LAY ? imax(0, cnt - pt * cnt / 46) : 0;
      cord[j] = mix(mix(SHEETS[sheet][1 + dye[j] * 2], SHEETS[sheet][2 + dye[j] * 2], 128), 0xffffffu, 150);
      for (int32_t i = from; i < cnt - 1; i++) {
        int32_t x = X[j][i], y = Y[j][i];
        const int32_t dx = (X[j][i + 1] - x) >> 2, dy = (Y[j][i + 1] - y) >> 2;
        for (int32_t q = 0; q < 4; q++, x += dx, y += dy) {
          const int32_t u = (x >> 2) - 128, v = (y >> 2) - 128, ix = u >> 8, iy = v >> 8, fx = u & 255, fy = v & 255;
          if (ix < 0 || iy < 0 || ix >= W - 1 || iy >= H - 1) continue;
          const int32_t l = iy * W + ix;
          put(l, (256 - fx) * (256 - fy), j);
          put(l + 1, fx * (256 - fy), j);
          put(l + W, (256 - fx) * fy, j);
          put(l + W + 1, fx * fy, j);
        }
      }
    }
  }
  const int32_t lamp = 9000 + (sn((int32_t)(t * 41u)) >> 1), CL = cs(lamp) >> 6, SL = sn(lamp) >> 6;  // Q8
  // the lamp hangs over one part of the sheet and wanders
  const int32_t lx = 32 + ((22 * sn((int32_t)(t * 23u + 20000u))) >> 14), ly = 64 + ((50 * sn((int32_t)(t * 17u))) >> 14);
  for (int32_t x = 0; x < W; x++) GX[x] = 256 - (((x - lx) * (x - lx)) >> 5);
  for (int32_t y = 0; y < H; y++) GY[y] = 256 - (((y - ly) * (y - ly)) >> 7);
  // the finished sheet goes slowly at first
  int32_t ox = 0, oy = 0;
  if (slide) {
    const int32_t e = slide * slide;
    if (off < 2) oy = e * (H + 12) / (SLIDE_T * SLIDE_T);
    else ox = e * (W + 12) / (SLIDE_T * SLIDE_T);
    if (off == 1) oy = -oy;
    if (off == 2) ox = -ox;
  }
  const uint32_t under = SHEETS[sheet][0];
  for (int32_t y = 0, p = 0; y < H; y++) {
    const int32_t gy = GY[y], sy = y - oy;
    for (int32_t x = 0; x < W; x++, p++) {
      const int32_t sx = x - ox;
      uint32_t c;
      int32_t c2, s2, dim = 256, v = OV[p], sd = p > W ? OV[p - W - 1] : 0;
      if (slide && sx >= 0 && sx < W && sy >= 0 && sy < H) {
        const int32_t l = sy * W + sx;
        c = QX[l];
        c2 = QC[l];
        s2 = QS[l];
        v = sd = 0;
      } else {
        c = PX[p];
        c2 = PC[p];
        s2 = PS[p];
        if (slide) dim = imin(256, 70 + imax(imax(-sx, sx - W + 1), imax(-sy, sy - H + 1)) * 18);  // its shadow
      }
      int32_t r = (int32_t)(c >> 16), g = (int32_t)((c >> 8) & 255u), b = (int32_t)(c & 255u);
      int32_t sh = c == under || !(c2 | s2) ? 256 : ((190 + ((c2 * CL + s2 * SL) >> 8)) * ((GX[x] * gy) >> 8)) >> 8;
      sh = (sh * dim) >> 8;
      const int32_t gl = imax(0, sh - 256);
      r = ((r * sh) >> 8) + gl;
      g = ((g * sh) >> 8) + gl;
      b = ((b * sh) >> 8) + gl;
      if (sd) {
        const int32_t k = 256 - ((sd * 170) >> 8);
        r = (r * k) >> 8;
        g = (g * k) >> 8;
        b = (b * k) >> 8;
      }
      if (v) {
        const uint32_t k = cord[OJ[p]];
        r += (((int32_t)(k >> 16) - r) * v) >> 8;
        g += (((int32_t)((k >> 8) & 255u) - g) * v) >> 8;
        b += (((int32_t)(k & 255u) - b) * v) >> 8;
      }
      PFCanvas::setPixel(x, y, (uint8_t)imin(255, r), (uint8_t)imin(255, g), (uint8_t)imin(255, b));
    }
  }
  PFCanvas::present();
}
}  // namespace DrawnOut
