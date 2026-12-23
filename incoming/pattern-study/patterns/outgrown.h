// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Outgrown
// Author:  patternflow-lab
// Lineage: original, pattern round 670
// Twin:    incoming/pattern-study/patterns/outgrown.js (the JavaScript is the source of truth)
// Round:   670
//
// The device's copy of Outgrown, in the form Pattern Lab's C++ export writes: one namespace with NAME, KNOB_LABELS,
// setup(), update() and draw(). Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer. setup() takes 93 KB from the heap in four pieces: a frame, the two banks of painting,
// where every rim crosses every column, and a tile and 256 colours for each of the eight shells. A frame goes across the
// panel column by column and paints only what no shell in front hides, so five shells round the middle one cost about a
// third more than two do. An LED on a shell is a look at its tile, one at its colours, and the lamp. A new shell copies
// its painting out of the banks once. No libm call runs after setup().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace Outgrown {
const char* NAME = "Outgrown";
const char* const KNOB_LABELS[4] = {"Seam", "Nest", "Part", "Swell"};

constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = 64, H = 128, N = W * H;
constexpr int32_t TICK = 16667;  // 60 ticks a second
// shells at once, and the painting on one: half a repeat mirrored, from the seam to the pole
constexpr int32_t SL = 8, COLS = 32, ROWS = 64, CUT = 40;
constexpr int32_t ONE = 65536;  // the age of a shell: 0 still hidden, ONE whole in the middle, 2 ONE open round the next
// The shapes they are turned to: how far out the wood is at 33 heights, -cos(pi j / 32) down the shell, 256 at the
// seam, and then how tall one is for its width
constexpr int32_t KINDS = 7;
static const int16_t SHAPES[KINDS][34] = {
    {0, 21, 42, 62, 83, 103, 122, 141, 159, 177, 193, 208, 221, 233, 243, 251, 256, 259, 259, 257, 252, 244, 233, 219, 203, 184, 162, 139, 113, 86, 58, 29, 0, 415},
    {0, 29, 57, 84, 110, 135, 158, 179, 197, 213, 227, 237, 245, 251, 254, 256, 256, 256, 254, 251, 245, 237, 227, 213, 197, 179, 158, 135, 110, 84, 57, 29, 0, 302},
    {7, 26, 51, 76, 99, 120, 139, 154, 166, 174, 176, 173, 173, 202, 226, 244, 256, 264, 267, 266, 261, 253, 241, 226, 208, 188, 166, 141, 115, 87, 59, 30, 7, 499},
    {0, 12, 26, 41, 57, 75, 92, 110, 128, 146, 164, 181, 198, 214, 229, 243, 256, 243, 229, 214, 198, 181, 164, 146, 128, 110, 92, 75, 57, 41, 26, 12, 0, 499},
    {0, 2, 6, 10, 16, 24, 35, 51, 71, 96, 126, 157, 189, 217, 240, 253, 256, 254, 249, 242, 234, 222, 209, 194, 178, 159, 139, 118, 96, 73, 49, 25, 0, 448},
    {0, 19, 39, 59, 80, 104, 129, 149, 158, 161, 176, 207, 227, 219, 212, 235, 256, 240, 220, 232, 245, 227, 197, 183, 182, 174, 153, 125, 97, 71, 47, 24, 0, 384},
    {0, 19, 37, 55, 73, 90, 106, 121, 136, 149, 162, 176, 190, 207, 226, 243, 256, 263, 264, 260, 252, 242, 228, 212, 194, 174, 153, 130, 105, 80, 54, 27, 0, 448},
};
// base, light, dark, rim, inside
static const uint32_t PAINTS[16][5] = {
    {0xe81420, 0xffe4a4, 0x30085c, 0xffb010, 0xff7a10},
    {0xffa800, 0xfff0a0, 0xb00838, 0xe81c28, 0x1450e0},
    {0xf83c90, 0xfff0c8, 0x380c80, 0xffc820, 0x10b8d0},
    {0xffeec0, 0xe81c30, 0x1034a8, 0xf89810, 0xe01c30},
    {0xff5c08, 0xfff0b0, 0x5a0830, 0x10ccb8, 0x8c18d0},
    {0xe09000, 0xfff090, 0x803000, 0xfff0c0, 0xffd840},
    {0xff8468, 0xffffd8, 0x8c0c48, 0x18c0e8, 0x2438d0},
    {0xc80868, 0xffb8a0, 0x28063c, 0xffd030, 0x10c890},
    {0x0840d8, 0xffd840, 0x040c48, 0xe8f0ff, 0xff2c50},
    {0x009868, 0xffecb0, 0x043048, 0xffa818, 0xf83418},
    {0x7c10c0, 0xff90c8, 0x180850, 0x30e8d0, 0xffac18},
    {0x1818a0, 0x30d8f0, 0x060838, 0xff5030, 0xffc830},
    {0x00a8c8, 0xfff4c0, 0x082078, 0xff4870, 0xffb818},
    {0x80cc10, 0xfffbc8, 0x065848, 0xff3888, 0xff8010},
    {0x70d0ff, 0x2030d0, 0x081470, 0xff4890, 0xff9020},
    {0x00c868, 0xf8ff90, 0x003c50, 0xffe0f0, 0xc020a0},
};
constexpr uint32_t HOT = 0xfff4d0;

struct Shell {
  int32_t a, v;               // its age, and how fast it is getting older
  int32_t rho, w, h, amp, tip, edge;  // where its rims stand and how big it is this frame
  int32_t kind, size, n, ph, sp;
  int32_t reach, k0, k1;        // how far its rims swing, and the rows it is on
  bool open, on;
  uint32_t pal[5], dim, lip[24];
  uint32_t* lut;
  uint8_t* tile;
};

float seamK = 0.0f, nestK = 2.0f, partK = 0.0f, swellK = 0.06f;  // where the Lab opens them

static uint32_t* BUF = nullptr;
static uint8_t *BROAD = nullptr, *CAPS = nullptr;
static Shell shells[SL];
static int16_t SINE[1024], PROF[KINDS][257];
// what a place across a shell is: how far it stands out, how much of the lamp it gets and throws back, and how far round
struct Place {
  int16_t out, lit, gloss;
  uint16_t turn;
};
static Place ACROSS[256];
static int16_t WAVE[256], DEEP[256], LEAN[64], REACH[64], PETAL[256];
static uint8_t GLOW[32 * 64];
static uint32_t HAZE[60];
// The halves of them all, two a shell, along each column of LEDs. A row k is counted from the middle of the
// panel out, so that both halves of a shell read the same. FRONT and BACK are where its rim crosses the column on our side
// and on the far one, and FS and BS how steeply; RAD is how wide it is at row k; and it is solid from row TOP to row END,
// and gone by row GONE, in the columns that far from the middle
constexpr int32_t M = SL;
static int16_t *FRONT = nullptr, *BACK = nullptr, *RAD = nullptr;
static uint8_t FS[M * 2 * W], BS[M * 2 * W];
static int8_t FRONTA[M * 2 * W], FRONTB[M * 2 * W], BACKA[M * 2 * W], BACKB[M * 2 * W], HOLEA[M * 2 * W], HOLEB[M * 2 * W];
static int8_t TOP[M * 2 * 32], END[M * 2 * 32], GONE[M * 2 * 32];
// a row of the half in hand: how fast it goes across, how far down the painting it is, what it gets of the lamp and of the
// gloss, and how wide it is
struct Row {
  int32_t step;
  int16_t q, lamp, gloss, wide;
};
static Row ROWS_AT[H];
static int32_t WIDEST[KINDS];
static uint32_t rs = 1;
static int32_t acc = 0, k1 = 0, k3 = 0, k4 = 0, want = 512, nq = 512, head = 0, wait = 60, more = 0, cold = 0;
static int32_t past[4] = {99, 99, 99, 99}, lastF = 9, lastM = 9, bg[3] = {0, 0, 0};
static bool init = false;

static inline int32_t iabs(int32_t v) { return v < 0 ? -v : v; }
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static int32_t knob256(float v, int32_t lo, int32_t hi) { return clip(PFMath::ifloor(v * 256.0f), lo, hi); }
static int32_t isqrt(int32_t v) {
  int32_t r = 0, b = 1 << 30;
  while (b > v) b >>= 2;
  while (b) {
    if (v >= r + b) {
      v -= r + b;
      r = (r >> 1) + b;
    } else {
      r >>= 1;
    }
    b >>= 2;
  }
  return r;
}
static int32_t rnd(int32_t m) {
  rs ^= rs << 13;
  rs ^= rs >> 17;
  rs ^= rs << 5;
  return (int32_t)(rs >> 16) % m;
}
static inline uint32_t mix(uint32_t a, uint32_t b, uint32_t k) {
  const uint32_t z = 256u - k;
  return ((((a & 0xff00ffu) * z + (b & 0xff00ffu) * k) >> 8) & 0xff00ffu) | ((((a & 0xff00u) * z + (b & 0xff00u) * k) >> 8) & 0xff00u);
}

static uint32_t over(uint32_t a, uint32_t b) {
  uint32_t v = 0;
  for (int32_t i = 0; i < 24; i += 8) v |= (uint32_t)imax((int32_t)((a >> i) & 255u) - (int32_t)((b >> i) & 255u), 0) << i;
  return v;
}

// ---- the painting. A texel is two of the shell's four colours and how much of the second, 2 + 2 + 4 bits. It is drawn
// in 16ths of a LED on a middling shell: px from the middle of a repeat, po from its edge, py from where it is widest
static void lay(uint8_t* t, int32_t k, int32_t d) {  // colour k, where d says how far inside it is
  const int32_t m = d + 8;
  if (m <= 0) return;
  const int32_t u = (*t & 15) > 7 ? (*t >> 4) & 3 : *t >> 6;
  *t = (uint8_t)(m >= 15 ? k * 80 : (u << 6) | (k << 4) | m);
}
static int32_t span(int32_t y, int32_t a, int32_t b) { return imin(y - a, b - y); }
static int32_t dot(int32_t x, int32_t y, int32_t r) { return r - isqrt(x * x + y * y); }
static int32_t leaf(int32_t x, int32_t y, int32_t a, int32_t b, int32_t w) {
  return y < a || y > b ? -99 : w * 4 * (y - a) * (b - y) / ((b - a) * (b - a)) - x;
}
static void stripes(uint8_t* t, int32_t px, int32_t po) {  // from pole to pole
  lay(t, 1, 82 - px);
  lay(t, 2, 24 - po);
}
// the broad band either side of the middle, eight of them
static void broad(uint8_t* t, int32_t m, int32_t px, int32_t po, int32_t py) {
  const int32_t up = iabs(py - 215);
  switch (m) {
    case 0:  // leaves
      lay(t, 1, leaf(px, py, 72, 390, 112));
      lay(t, 2, leaf(px, py, 130, 330, 52));
      lay(t, 3, leaf(po, py, 230, 400, 34));
      break;
    case 1:  // teeth, one inside another
      lay(t, 2, 330 - py - ((px * 3) >> 1));
      lay(t, 1, 252 - py - ((px * 3) >> 1));
      lay(t, 3, 172 - py - ((px * 3) >> 1));
      break;
    case 2:  // medallions
      lay(t, 2, span(py, 60, 350));
      lay(t, 1, dot(px, py - 205, 92));
      lay(t, 0, dot(px, py - 205, 62));
      lay(t, 3, dot(px, py - 205, 32));
      break;
    case 3:  // fans
      lay(t, 1, dot(po, py - 60, 220));
      lay(t, 2, dot(po, py - 60, 172));
      lay(t, 3, dot(po, py - 60, 122));
      lay(t, 0, dot(po, py - 60, 74));
      break;
    case 4:  // diamonds
      lay(t, 1, span(py, 60, 370));
      lay(t, 2, 140 - up - px);
      lay(t, 3, 74 - up - px);
      break;
    case 5: stripes(t, px, po); break;
    case 6:  // flowers of six
      lay(t, 2, span(py, 60, 370));
      lay(t, 1, dot(px, up - 66, 44));
      lay(t, 1, dot(px - 58, up - 33, 44));
      lay(t, 3, dot(px, py - 215, 34));
      break;
    default: lay(t, 1, span(py, 92, 116));  // nothing but the paint
  }
}
// and past it the narrow one with the cap, five in three colours
static void caps(uint8_t* t, int32_t b, int32_t px, int32_t po, int32_t py) {
  const int32_t k = b / 3;
  if (k == 0) {
    lay(t, 2, span(py, 410, 440));
    lay(t, 1, span(py, 460, 510));
  } else if (k == 1) {
    lay(t, 1, dot(px, py - 460, 48));
  } else if (k == 2) {
    lay(t, 1, 26 - iabs(py - 420 - (px >> 1)));
  }
  if (k == 4) stripes(t, px, po);
  else lay(t, 1 + b % 3, py - 550);
}

void setup() {
  if (BUF) return;
  constexpr int32_t REST = (ROWS - CUT) * COLS;
  BUF = (uint32_t*)PFMem::alloc(N * 4);
  BROAD = (uint8_t*)PFMem::alloc(8 * CUT * COLS + 15 * REST);
  CAPS = BROAD + 8 * CUT * COLS;
  FRONT = (int16_t*)PFMem::alloc(M * 2 * (W + W + H) * 2);
  BACK = FRONT + M * 2 * W;
  RAD = BACK + M * 2 * W;
  uint32_t* luts = (uint32_t*)PFMem::alloc(SL * (512 * 4 + ROWS * COLS));
  uint8_t* tiles = (uint8_t*)(luts + SL * 512);
  for (int32_t i = 0; i < SL; i++) {
    shells[i].lut = luts + i * 512;
    shells[i].tile = tiles + i * ROWS * COLS;
  }
  // Bhaskara's sine, 1024 to the turn, Q14
  for (int32_t a = 0; a < 1024; a++) {
    const int32_t p = a & 511, q = p * (512 - p), v = (int32_t)((int64_t)65536 * q / (327680 - q));
    SINE[a] = (int16_t)(a < 512 ? v : -v);
  }
  for (int32_t k = 0; k < KINDS; k++)
    for (int32_t i = 0, j = 0; i < 257; i++) {
      const int32_t y = i * 128 - 16384;
      while (j < 31 && -SINE[((j + 1) * 16 + 256) & 1023] < y) j++;
      const int32_t a = -SINE[(j * 16 + 256) & 1023], b = -SINE[((j + 1) * 16 + 256) & 1023];
      PROF[k][i] = (int16_t)(SHAPES[k][j] + (SHAPES[k][j + 1] - SHAPES[k][j]) * clip(y - a, 0, b - a) / (b - a));
      WIDEST[k] = imax(WIDEST[k], PROF[k][i]);
    }
  // Across a shell, from its left edge at 0 to its right at 255: how far round it that is, how far it stands out towards
  // us, how far the seam may swing there (the petals close up towards the edge, where they would be slivers), how much of
  // the lamp it gets and throws back, and how much of the lamp gets to it inside
  for (int32_t i = 0, a = -256; i < 256; i++) {
    const int32_t x = i * 2 - 255;
    while (a < 255 && SINE[(a + 1) & 1023] <= x * 64) a++;
    const int32_t s = SINE[a & 1023];
    ACROSS[i].turn = (uint16_t)((a + 256) * 64 + (x * 64 - s) * 64 / imax(SINE[(a + 1) & 1023] - s, 1));  // 65536 to the turn
    const int32_t out = isqrt(65536 - x * x);
    ACROSS[i].out = (int16_t)out;
    WAVE[i] = (int16_t)imin(out * 4 / 3, 256);
    const int32_t l = (out * 215 - x * 150) >> 8, e = clip(iabs(x) - 205, 0, 50);  // up and to the left
    ACROSS[i].lit = (int16_t)clip(112 + l + (x > 0 ? e * 2 : 0), 112, 256);
    const int32_t g = x + 122, h = x - 190;
    ACROSS[i].gloss = (int16_t)(clip(330 * 330 / (330 + g * g) - 40, 0, 256) + clip(80 * 260 / (260 + h * h) - 14, 0, 256));
    DEEP[i] = (int16_t)clip(120 + ((x * 90 + out * 60) >> 8), 0, 256);
  }
  // what a height is worth across a line that climbs i / 4 LEDs a LED, and how far up and down the line is half a LED wide
  for (int32_t i = 0; i < 64; i++) {
    REACH[i] = (int16_t)(isqrt(65536 + i * i * 4096) >> 1);
    LEAN[i] = (int16_t)(128 * 256 / REACH[i]);
  }
  // a seam's way up and down, 256 to the petal: they are narrower than what is between them
  for (int32_t i = 0; i < 256; i++) PETAL[i] = (int16_t)(((SINE[i * 4] >> 6) * (256 - clip(SINE[i * 4] >> 8, -44, 64))) >> 8);
  // the light behind them all, at every other LED
  for (int32_t x = 0; x < W; x += 2)
    for (int32_t y = 0; y < H; y += 2) GLOW[x * 32 + (y >> 1)] = (uint8_t)(50 * 500 / (500 + (((y - 63) * (y - 63)) >> 2) + (x - 31) * (x - 31)));
  for (int32_t i = 0; i < 8 * CUT * COLS + 15 * REST; i++) BROAD[i] = 0;
  for (int32_t r = 0; r < ROWS; r++)
    for (int32_t x = 0; x < COLS; x++) {
      const int32_t px = iabs(x * 2 - 31) * 5, po = 160 - px, py = r * 10;
      if (r < CUT)
        for (int32_t m = 0; m < 8; m++) broad(BROAD + (m * COLS + x) * CUT + r, m, px, po, py);
      else
        for (int32_t b = 0; b < 15; b++) caps(CAPS + b * REST + x * (ROWS - CUT) + r - CUT, b, px, po, py);
    }
}

static void born(int32_t i) {
  Shell& c = shells[i];
  c.a = c.v = 0;
  c.kind = rnd(KINDS);
  if (c.kind == lastF) c.kind = (c.kind + 1) % KINDS;
  lastF = c.kind;
  // warm and cold paint by turns, so that each stands out from what held it
  cold ^= 8;
  int32_t p = cold + rnd(8);
  while (p == past[0] || p == past[1] || p == past[2] || p == past[3]) p = cold + ((p + 1) & 7);
  for (int32_t t = 3; t > 0; t--) past[t] = past[t - 1];
  past[0] = p;
  // no two are quite one paint, nor one size
  const int32_t q = cold + rnd(8);
  const uint32_t much = (uint32_t)rnd(64);
  uint32_t* const P = c.pal;
  for (int32_t t = 0; t < 5; t++) P[t] = mix(PAINTS[p][t], PAINTS[q][t], much);
  c.size = 232 + rnd(45);
  // the paint is kept as what the lamp adds to what it looks like in the dark
  c.dim = mix(0, mix(P[0], P[2], 128), 80);
  for (int32_t t = 0; t < 256; t++) {
    const uint32_t v = over(mix(P[t >> 6], P[(t >> 4) & 3], (uint32_t)((t & 15) * 256 / 15)), c.dim);
    c.lut[t * 2] = v & 0xff00ffu;  // red and blue, and green
    c.lut[t * 2 + 1] = (v >> 8) & 255u;
  }
  // from the rim in: the lip, and the line under it
  for (int32_t t = 0; t < 24; t++) c.lip[t] = over(mix(P[3], P[2], (uint32_t)imin(t * 16, 256)), c.dim);
  int32_t m = rnd(8);
  if (m == lastM) m = (m + 1) % 8;
  lastM = m;
  const int32_t b = m == 5 ? 12 : rnd(12);
  for (int32_t x = 0; x < COLS; x++) {
    memcpy(c.tile + x * ROWS, BROAD + (m * COLS + x) * CUT, CUT);
    memcpy(c.tile + x * ROWS + CUT, CAPS + (b * COLS + x) * (ROWS - CUT), ROWS - CUT);
  }
  c.n = 7 + rnd(3);
  c.ph = rnd(65536);
  c.sp = (40 + rnd(40)) * (cold ? 1 : -1);
}
static void beat() {
  head = (head + SL - 1) % SL;
  born(head);
  if (more > 0) more--;
  else if (rnd(100) < 16) more = 2;
  wait = more ? 34 : 100 + rnd(80);
}
static void tick() {
  if (--wait <= 0) beat();
  nq += clip(want - nq, -12, 12);
  // the one in the middle strains before it goes, and each push reaches the next one out a little later
  int32_t to = ONE + (wait < 44 ? (44 - wait) * 70 : 0);
  for (int32_t j = 1; j < SL; j++) {
    Shell& c = shells[(head + j) % SL];
    c.v += (((to - c.a) >> 4) * 62) >> 8;
    c.v -= (c.v * 38) >> 8;
    c.a += c.v;
    if (j == 1 && c.a > to) {
      c.a = to;  // the whole one stops when it is as big as it gets
      c.v = 0;
    }
    c.ph = (c.ph + c.sp) & 65535;
    to = c.a + ONE;
  }
  // and what is inside it shows as soon as there is a crack
  shells[head].a = clip((shells[(head + 1) % SL].a - ONE) * 3, 0, 12000);
  const uint32_t* P = shells[(head + 1) % SL].pal;
  const uint32_t b = mix(P[2], P[4], 40);
  for (int32_t i = 0; i < 3; i++) bg[i] += ((int32_t)((b >> (i * 8)) & 255u) * 256 - bg[i]) >> 5;
}

void update(float dt, const InputFrame& input) {
  if (!BUF) return;
  PFParams::apply(input, 0, &seamK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &nestK, 1.0f, 5.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &partK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &swellK, -1.0f, 1.0f, 2.0f / 48.0f);
  k1 = knob256(seamK, -256, 256);
  want = clip(PFMath::ifloor(nestK + 0.5f), 1, 5) * 256;
  k3 = knob256(partK, -256, 256);
  k4 = knob256(swellK, -256, 256);
  if (!init) {
    init = true;
    rs = esp_random();
    if (!rs) rs = 1;
    nq = want;
    for (int32_t j = SL - 1; j >= 0; j--) {
      head = j;
      born(j);
      shells[j].a = j * ONE;
    }
    wait = 72;
  }
  acc += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  while (acc >= TICK) {
    acc -= TICK;
    tick();
  }
}

// how far each rim stands from the middle, and how wide the shell is, 256ths of a LED
static void place(Shell& c) {
  const int32_t a = c.a >> 4, q = a > 4096 ? (a - 4096) * 256 / nq : 0, u = imin(q, 4096);
  const int32_t bent = k3 < 0 ? (u * u) >> 12 : k3 ? isqrt(u << 12) : 0;
  const int32_t e = 13300 + k3 * 16;
  c.rho = (e * (u + (((bent - u) * iabs(k3)) >> 8))) >> 12;
  if (q > 4096) c.rho += (imin(q - 4096, 8192) * 24000) >> 12;
  const int32_t w1 = ((20 * 256 + k4 * 10) * c.size) >> 8;
  if (a < 4096) {
    const int32_t z = 4096 - imax(a, 0);
    c.w = (w1 * (4096 - ((((z * z) >> 12) * 3400) >> 12))) >> 12;
  } else {
    c.w = w1 + (((34 * 256 - w1) * u) >> 12);
  }
  c.h = (c.w * SHAPES[c.kind][33]) >> 8;
  c.amp = (((c.h * (k1 + 256)) >> 9) * (k1 + 512) * 3) >> 13;  // the seam's petals, up to a quarter of the way to the pole
  c.amp = imin(c.amp, e * 110 / nq);  // and no further than half way to the next rim
  c.edge = imin(imin((c.rho >> 1) - 256, 200 + (c.rho >> 3)), e * 20 / nq);  // how wide its lip is: there is none until it opens
  c.tip = clip(c.rho / 190, 0, 96);  // how much we look into a rim, from half way up
}

static int32_t row(int32_t v) { return (v + 127) >> 8; }  // the first row whose middle is past v
static int32_t wide(const Shell& c) { return imin((c.w * WIDEST[c.kind] + 255) >> 8, 8191); }  // as far out as it gets
static void rims(const Shell& c, int32_t h, int32_t sg, bool back) {
  static int32_t l[W + 2];  // a rim, with a column to spare at both ends
  const int32_t tw = (c.w * c.tip) >> 8, ph = sg * (c.ph + sg * (c.rho >> 1)) * c.n, at = back ? -1 : 1, way = sg * at * c.n;
  int16_t* to = (back ? BACK : FRONT) + h * W;
  uint8_t* st = (back ? BS : FS) + h * W;
  const int32_t x0 = (8192 - wide(c)) >> 8, x1 = W - x0, step = 127 * 65536 / c.w;
  for (int32_t x = x0, i16 = 128 * 65536 + (x0 * 256 - 8064) * step; x < x1; x++, i16 += step * 256) {
    const int32_t i = clip(i16 >> 16, 0, 255);
    l[x + 1] = c.rho + at * ((tw * ACROSS[i].out) >> 8) + ((c.amp * WAVE[i] * PETAL[((ph + way * ACROSS[i].turn) >> 8) & 255]) >> 16);
  }
  l[x0] = l[x0 + 1];
  l[x1 + 1] = l[x1];
  int8_t *from = (back ? BACKA : FRONTA) + h * W, *full = (back ? BACKB : FRONTB) + h * W;
  const auto put = [&](int32_t x, int32_t v, int32_t s) {
    to[x] = (int16_t)v;
    st[x] = (uint8_t)s;
    from[x] = (int8_t)clip(row(v - REACH[s]), -64, 64);
    full[x] = (int8_t)clip(row(v + REACH[s]), -64, 64);
  };
  for (int32_t x = 0; x < x0; x++) {
    put(x, c.rho, 0);
    put(W - 1 - x, c.rho, 0);
  }
  for (int32_t x = x0; x < x1; x++) put(x, l[x + 1], imin(iabs(l[x + 2] - l[x]) >> 7, 63));
}
static void shape(Shell& c, int32_t h, int32_t sg) {
  const int32_t kp = 128 * 65536 / c.h;
  const int16_t* P = PROF[c.kind];
  int16_t* R = RAD + h * H + 64;
  int8_t *top = TOP + h * 32, *end = END + h * 32, *gone = GONE + h * 32;
  const int32_t k0 = clip((c.rho - c.reach) >> 8, -64, 62) & ~1, k1 = clip((((c.rho + c.h) >> 8) + 2) & ~1, k0 + 2, 64), kc = clip(c.rho >> 8, k0, k1 - 1);
  for (int32_t k = k0; k < k1; k++) {
    const int32_t yi = 128 + ((sg * (k * 256 + 128 - c.rho) * kp) >> 16), r = yi < 0 || yi > 256 ? 0 : (c.w * P[yi]) >> 8;
    R[k] = (int16_t)(r < 128 ? 0 : r);
  }
  int32_t n = 32;
  for (int32_t k = kc; k < k1; k++)
    while (n > R[k] >> 8) end[--n] = (int8_t)k;
  while (n > 0) end[--n] = (int8_t)k1;
  for (int32_t k = k1 - 1; k >= kc; k--)
    while (n < 32 && n < (R[k] + 255) >> 8) gone[n++] = (int8_t)(k + 1);
  while (n < 32) gone[n++] = (int8_t)kc;
  for (int32_t k = kc - 1; k >= k0; k--)
    while (n > R[k] >> 8) top[--n] = (int8_t)(k + 1);
  while (n > 0) top[--n] = (int8_t)k0;
  c.k0 = k0;
  c.k1 = k1;
  rims(c, h, sg, false);
  if (c.open) rims(c, h, sg, true);
}

static inline uint32_t lamp(uint32_t dim, uint32_t col, uint32_t l) { return dim + ((((col & 0xff00ffu) * l) >> 8) & 0xff00ffu) + ((((col & 0xff00u) * l) >> 8) & 0xff00u); }
static inline uint32_t gloss(uint32_t dim, uint32_t white, uint32_t col, int32_t l, int32_t g) { return lamp(dim, col, (uint32_t)((l * (256 - g)) >> 8)) + (((uint32_t)g * white) >> 8) * 0x10101u; }
// The outside of a half as one column of LEDs meets it: the painting there, the lamp, and the colour it has in the dark
struct Coat {
  const uint8_t* tile;
  const uint32_t* lut;
  uint32_t dim, white;
  int32_t n, ph, tw, X, ax;
};
// the painting down a column, p the LED of row r. EDGE is where the shell may end
template <bool EDGE>
static __attribute__((noinline)) void paint(const Coat& c, uint32_t* p, const int32_t sg, const Row* r, const Row* const last) {
  const uint32_t* const lut = c.lut;
  const uint8_t* const tile = c.tile;
  const int32_t ph = c.ph, n = c.n, tw = c.tw, X = c.X;
  for (; r < last; r++, p += sg) {
    int32_t i = (128 * 65536 + X * r->step) >> 16, cov = 256;
    if (EDGE) {
      cov = r->wide - c.ax;
      if (cov <= 0) continue;
      i = clip(i, 0, 255);
    }
    const Place& a = ACROSS[i];
    const uint32_t* const q = lut + tile[(((a.turn * n + ph) >> 5) & 0x7c0) + (iabs(r->q - ((tw * a.out) >> 8)) >> 8)] * 2;
    uint32_t l = (uint32_t)((a.lit * r->lamp) >> 8), add = c.dim;
    if (a.gloss) {
      const uint32_t g = (uint32_t)(a.gloss * r->gloss) >> 8;
      l = (l * (256u - g)) >> 8;
      add += ((g * c.white) >> 8) * 0x10101u;
    }
    const uint32_t col = ((q[0] * l) >> 8 & 0xff00ffu) + (q[1] * l & 0xff00u) + add;
    *p = EDGE && cov < 256 ? mix(*p, col, (uint32_t)cov) : col;
  }
}
// the lip, and the line under it: as far as d inside the rim is short of deep. Gives back the row it got to
static __attribute__((noinline)) const Row* edge(const Coat& c, uint32_t* p, const int32_t sg, const Row* r, const Row* const last, const uint32_t* const lips, int32_t d, const int32_t lean, const int32_t deep, const Place& a) {
  const int32_t L = a.lit, G = a.gloss, ax = c.ax, lip = deep - 384;
  for (; r < last && d < deep; r++, d += lean, p += sg) {
    const int32_t cov = imin(r->wide - ax, d + 128);
    if (cov <= 0) continue;
    uint32_t col = lips[imax(d - lip, 0) >> 4];
    const int32_t l = (L * r->lamp) >> 8;
    col = G ? gloss(c.dim, c.white, col, l, (G * r->gloss) >> 8) : lamp(c.dim, col, (uint32_t)l);
    *p = cov < 256 ? mix(*p, col, (uint32_t)cov) : col;
  }
  return r;
}
// where what is inside a half hides it, all of them together. m is the next one in, on this side
static void hole(const Shell* m, int32_t h) {
  int8_t *A = HOLEA + h * W, *B = HOLEB + h * W;
  if (!m) {
    memset(A, 64, W);
    memset(B, 64, W);
    return;
  }
  const int8_t *f = FRONTB + h * W - 128, *g = BACKB + h * W - 128, *top = TOP + h * 32 - 64, *end = END + h * 32 - 64;
  for (int32_t x = 0; x < W; x++) {
    const int32_t q = x < 32 ? 31 - x : x - 32, a1 = h > 3 ? A[x - 128] : 64, b1 = h > 3 ? B[x - 128] : 64;
    int32_t a = imax(m->open ? imin(f[x], g[x]) : f[x], top[q]), b = end[q];
    if (b <= a) {
      a = a1;
      b = b1;
    } else if (a1 < b1 && a <= b1 && a1 <= b) {
      a = imin(a, a1);
      b = imax(b, b1);
    }
    A[x] = (int8_t)a;
    B[x] = (int8_t)b;
  }
}
// as far as the rim of the next one out hides it
static void outside(const Shell& c, const Shell* n, int32_t h, int32_t sg, int32_t heat) {
  static uint32_t hot[24];
  const int16_t *R = RAD + h * H + 64, *F = FRONT + h * W;
  const uint8_t* S = FS + h * W;
  const int32_t kp = 128 * 65536 / c.h, rn = n ? n->rho : 40000, lip = c.edge, deep = lip + 384;
  const uint32_t* lips = c.lip;
  if (heat) {
    for (int32_t t = 0; t < 24; t++) hot[t] = mix(c.lip[t], 0xffffffu, (uint32_t)((heat * (44 - t)) >> 6));
    lips = hot;
  }
  const int32_t kr = ROWS * 65536 / (c.h + 520), young = c.a < ONE ? (heat * 7) >> 3 : 0;
  const uint32_t dim = mix(c.dim, HOT, (uint32_t)young);  // one just born glows, all of it, and cools to its paint as it grows
  const int32_t most = imax(imax((int32_t)(dim >> 16), (int32_t)((dim >> 8) & 255u)), (int32_t)(dim & 255u));  // and what it leaves for the gloss
  Coat o = {c.tile, c.lut, dim, (uint32_t)(255 - most), c.n, (c.ph + sg * (c.rho >> 1)) * c.n + (sg < 0 ? 49152 : 16384), (((c.w * c.tip) >> 8) * kr) >> 8, 0, 0};
  const int32_t last = n ? imin(c.k1, row(n->rho + n->reach)) : c.k1;
  for (int32_t k = c.k0; k < last; k++) {
    const int32_t y = sg * (k * 256 + 128), yi = 128 + ((sg * (k * 256 + 128 - c.rho) * kp) >> 16);
    // what stands round it keeps the lamp off it: a long shadow under the rim above, a short one in the cup below
    const int32_t sh = clip(imin(132 + ((y + rn) >> 4), 150 + ((rn - y) >> 3)), 132, 256);
    ROWS_AT[k + 64] = {127 * 65536 / imax(R[k], 128), (int16_t)(((k * 256 + 128 - c.rho) * kr) >> 8), (int16_t)((((clip(360 - yi, 205, 256) * sh) >> 8) * (256 - young)) >> 8), (int16_t)((clip(330 - iabs(yi - 84) * 3, 0, 256) * sh) >> 8), R[k]};
  }
  const int32_t x0 = (8192 - wide(c)) >> 8, step = 127 * 65536 / c.w;
  for (int32_t x = x0; x < W - x0; x++) {
    const int32_t a = h * 32 + (x < 32 ? 31 - x : x - 32), f = F[x], lean = LEAN[S[x]];
    int32_t end = imin(GONE[a], last), k = imax(FRONTA[h * W + x], c.k0);
    if (n) {
      const int32_t t = imax(FRONTB[h * W + 128 + x], TOP[a + 64]);
      if (t < END[a + 64]) end = imin(end, t);
    }
    if (k >= end) continue;
    o.X = x * 256 - 8064;
    o.ax = iabs(o.X) - 128;
    const int32_t i = clip((128 * 65536 + o.X * step) >> 16, 0, 255);
    uint32_t* const p = BUF + x * H + (sg < 0 ? 63 : 64);
    const Row* const at = ROWS_AT + 64;
    k = (int32_t)(edge(o, p + sg * k, sg, at + k, at + end, lips, (((128 - f) * lean) >> 8) + k * lean, lean, deep, ACROSS[i]) - at);
    // down the middle of it, and where it turns away from us
    const int32_t top = imin(TOP[a], end), solid = imin(END[a], end);
    if (k < top) paint<true>(o, p + sg * k, sg, at + k, at + top);
    k = imax(k, top);
    if (k < solid) paint<false>(o, p + sg * k, sg, at + k, at + solid);
    k = imax(k, solid);
    if (k < end) paint<true>(o, p + sg * k, sg, at + k, at + end);
  }
}
// and the inside, but for what the next one in hides
static void inside(const Shell& c, int32_t h, int32_t sg, int32_t heat) {
  const int16_t* R = RAD + h * H + 64;
  const uint32_t dim = c.dim, inner = over(mix(c.pal[4], HOT, (uint32_t)heat), dim), rim = c.pal[3];
  const int32_t x0 = (8192 - wide(c)) >> 8, step = 127 * 65536 / c.w, least = heat >> 2;
  uint32_t depth[65];
  for (uint32_t l = 0; l <= 64; l++) depth[l] = lamp(dim, inner, l * 4);
  for (int32_t x = x0; x < W - x0; x++) {
    const int32_t a = h * 32 + (x < 32 ? 31 - x : x - 32), o = h * W + x, f = BACK[o];
    const int32_t t = imax(FRONTB[o], TOP[a]), end = imin(GONE[a], t < END[a] ? t : c.k1);
    int32_t k = imax(BACKA[o], c.k0), stop = imin(end, HOLEA[o]);
    if (k >= stop) {
      k = imax(k, HOLEB[o]);
      stop = end;
      if (k >= stop) continue;
    }
    const int32_t X = x * 256 - 8064, ax = iabs(X) - 128, lean = LEAN[BS[o]], lit = DEEP[clip((128 * 65536 + X * step) >> 16, 0, 255)], by = row(f + 3 * REACH[BS[o]]), d0 = ((128 - f) * lean) >> 8;
    uint32_t* const p = BUF + x * H + (sg < 0 ? 63 : 64);
    const auto some = [&](int32_t to) {
      for (; k < to; k++) {
        const int32_t d = d0 + k * lean, cov = imin(d + 128, R[k] - ax);
        if (cov <= 0) continue;
        uint32_t col = depth[imax((lit * imax(256 - (d >> 5), 60)) >> 10, least)];
        if (k < by) col = mix(rim, col, (uint32_t)clip(d - 128, 0, 256));
        p[sg * k] = cov < 256 ? mix(p[sg * k], col, (uint32_t)cov) : col;
      }
    };
    for (;;) {
      some(imin(imax(by, TOP[a]), stop));
      uint32_t* q = p + sg * k;
      const int32_t sure = imin(END[a], stop);
      for (int32_t d = d0 + k * lean; k < sure; k++, d += lean, q += sg) *q = depth[imax((lit * imax(256 - (d >> 5), 60)) >> 10, least)];
      some(stop);
      if (stop == end) break;
      k = imax(k, HOLEB[o]);
      stop = end;
      if (k >= stop) break;
    }
  }
}
// the light that gets out when one cracks
static int32_t glow(const Shell& c) { return clip(imin((c.a - ONE) >> 3, 300 - ((c.a - ONE) >> 7)), 0, 256); }

void draw() {
  if (!BUF) return;
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  const uint32_t b0 = (uint32_t)((bg[0] >> 8) | (bg[1] & 0xff00) | ((bg[2] & 0xff00) << 8));
  for (int32_t i = 0; i < 60; i++) HAZE[i] = mix(0, b0, (uint32_t)(40 + i * 4));
  const uint8_t* g = GLOW;
  for (int32_t x = 0; x < W; x += 2) {
    uint32_t *q = BUF + x * H, *const end = q + H;
    for (; q < end; q += 2) q[0] = q[1] = HAZE[*g++];
    memcpy(end, end - H, H * 4);
  }
  Shell* o[M];
  for (int32_t j = 0; j < M; j++) {
    Shell& c = shells[(head + j) % SL];
    o[j] = &c;
    place(c);
    c.open = c.a > ONE + 400;
    c.reach = ((c.w * c.tip) >> 8) + c.amp + 300;
    c.on = c.a >= 2000 && c.rho - c.reach < 16384;
    if (!c.on) continue;
    shape(c, j * 2, -1);
    shape(c, j * 2 + 1, 1);
    if (!c.open) continue;
    const Shell* m = j && o[j - 1]->on ? o[j - 1] : nullptr;
    hole(m, j * 2);
    hole(m, j * 2 + 1);
  }
  // the insides from the outermost in, then the outsides from the innermost out
  for (int32_t j = M - 1; j >= 0; j--) {
    const Shell& c = *o[j];
    if (!c.on || !c.open) continue;
    inside(c, j * 2, -1, glow(c));
    inside(c, j * 2 + 1, 1, glow(c));
  }
  for (int32_t j = 0; j < M; j++) {
    const Shell &c = *o[j], *n = j + 1 < M && o[j + 1]->on ? o[j + 1] : nullptr;
    const int32_t h = c.a > ONE ? glow(c) : clip((ONE - c.a) >> 7, 0, 256);
    if (!c.on) continue;
    outside(c, n, j * 2, -1, h);
    outside(c, n, j * 2 + 1, 1, h);
  }
  for (int32_t x = 0; x < W; x++) {
    const uint8_t* p = (const uint8_t*)(BUF + x * H);  // blue first
    for (int32_t y = 0; y < H; y++) PFCanvas::setPixel(x, y, p[y * 4 + 2], p[y * 4 + 1], p[y * 4]);
  }
  PFCanvas::present();
}
}  // namespace Outgrown
