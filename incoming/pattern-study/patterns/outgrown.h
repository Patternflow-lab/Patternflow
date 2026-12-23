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
// Cost. COST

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
static const uint32_t PAINTS[12][5] = {
    {0xe81420, 0xffe4a4, 0x30085c, 0xffb010, 0xff7a10},
    {0xffa800, 0xfff0a0, 0xb00838, 0xe81c28, 0x1450e0},
    {0xf83c90, 0xfff0c8, 0x380c80, 0xffc820, 0x10b8d0},
    {0xffeec0, 0xe81c30, 0x1034a8, 0xf89810, 0xe01c30},
    {0xff5c08, 0xfff0b0, 0x5a0830, 0x10ccb8, 0x8c18d0},
    {0xe09000, 0xfff090, 0x803000, 0xfff0c0, 0xffd840},
    {0x0840d8, 0xffd840, 0x040c48, 0xe8f0ff, 0xff2c50},
    {0x009868, 0xffecb0, 0x043048, 0xffa818, 0xf83418},
    {0x7c10c0, 0xff90c8, 0x180850, 0x30e8d0, 0xffac18},
    {0x1818a0, 0x30d8f0, 0x060838, 0xff5030, 0xffc830},
    {0x00a8c8, 0xfff4c0, 0x082078, 0xff4870, 0xffb818},
    {0x80cc10, 0xfffbc8, 0x065848, 0xff3888, 0xff8010},
};
constexpr uint32_t HOT = 0xfff0c0;

struct Shell {
  int32_t a, v;               // its age, and how fast it is getting older
  int32_t rho, w, h, amp, tip;  // where its rims stand and how big it is this frame
  int32_t kind, paint, n, ph, sp;
  uint32_t dim;
  uint32_t* lut;
  uint8_t* tile;
};

float seamK = 0.0f, nestK = 2.0f, partK = 0.0f, swellK = 0.06f;  // where the Lab opens them

static uint32_t* BUF = nullptr;
static uint8_t *BROAD = nullptr, *CAPS = nullptr;
static Shell shells[SL];
static int16_t SINE[1024], PROF[KINDS][257];
static uint16_t TURN[256];
static int16_t OUTW[256], WAVE[256], LIT[256], GLOSS[256], DEEP[256], LEAN[64], DIP[256];
static int32_t SWING[256];
static uint8_t COL[256];
static uint32_t rs = 1;
static int32_t acc = 0, k1 = 0, k3 = 0, k4 = 0, want = 512, nq = 512, head = 0, wait = 60, more = 0, cold = 0;
static int32_t last0 = 99, last1 = 99, lastF = 9, lastM = 9, bg[3] = {0, 0, 0};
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
  uint32_t* luts = (uint32_t*)PFMem::alloc(SL * (256 * 4 + ROWS * COLS));
  uint8_t* tiles = (uint8_t*)(luts + SL * 256);
  for (int32_t i = 0; i < SL; i++) {
    shells[i].lut = luts + i * 256;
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
    }
  // Across a shell, from its left edge at 0 to its right at 255: how far round it that is, how far it stands out towards
  // us, how far the seam may swing there (the petals close up towards the edge, where they would be slivers), how much of
  // the lamp it gets and throws back, and how much of the lamp gets to it inside
  for (int32_t i = 0, a = -256; i < 256; i++) {
    const int32_t x = i * 2 - 255;
    while (a < 255 && SINE[(a + 1) & 1023] <= x * 64) a++;
    const int32_t s = SINE[a & 1023];
    TURN[i] = (uint16_t)((a + 256) * 64 + (x * 64 - s) * 64 / imax(SINE[(a + 1) & 1023] - s, 1));  // 65536 to the turn
    OUTW[i] = (int16_t)isqrt(65536 - x * x);
    WAVE[i] = (int16_t)imin(OUTW[i] * 4 / 3, 256);
    const int32_t l = (OUTW[i] * 215 - x * 150) >> 8, e = clip(iabs(x) - 205, 0, 50);  // up and to the left
    LIT[i] = (int16_t)clip(112 + l + (x > 0 ? e * 2 : 0), 112, 256);
    const int32_t g = x + 122, h = x - 190;
    GLOSS[i] = (int16_t)(clip(330 * 330 / (330 + g * g) - 40, 0, 256) + clip(80 * 260 / (260 + h * h) - 14, 0, 256));
    DEEP[i] = (int16_t)clip(120 + ((x * 90 + OUTW[i] * 60) >> 8), 0, 256);
  }
  for (int32_t i = 0; i < 64; i++) LEAN[i] = (int16_t)(256 * 256 / isqrt(65536 + i * i * 4096));  // what a height is worth across a line that climbs i / 4 LEDs a LED
  for (int32_t i = 0; i < 8 * CUT * COLS + 15 * REST; i++) BROAD[i] = 0;
  for (int32_t r = 0; r < ROWS; r++)
    for (int32_t x = 0; x < COLS; x++) {
      const int32_t px = iabs(x * 2 - 31) * 5, po = 160 - px, py = r * 10;
      if (r < CUT)
        for (int32_t m = 0; m < 8; m++) broad(BROAD + (m * CUT + r) * COLS + x, m, px, po, py);
      else
        for (int32_t b = 0; b < 15; b++) caps(CAPS + b * REST + (r - CUT) * COLS + x, b, px, po, py);
    }
}

static void born(int32_t i) {
  Shell& c = shells[i];
  c.a = c.v = 0;
  c.kind = rnd(KINDS);
  if (c.kind == lastF) c.kind = (c.kind + 1) % KINDS;
  lastF = c.kind;
  // warm and cold paint by turns, so that each stands out from what held it
  cold ^= 6;
  int32_t p = cold + rnd(6);
  if (p == last0 || p == last1) p = cold + ((p - cold + 1 + rnd(3)) % 6);
  last1 = last0;
  last0 = p;
  c.paint = p;
  const uint32_t* P = PAINTS[p];
  c.dim = mix(0, mix(P[0], P[2], 128), 80);
  for (int32_t t = 0; t < 256; t++) c.lut[t] = mix(P[t >> 6], P[(t >> 4) & 3], (uint32_t)((t & 15) * 256 / 15));
  int32_t m = rnd(8);
  if (m == lastM) m = (m + 1) % 8;
  lastM = m;
  const int32_t b = m == 5 ? 12 : rnd(12);
  memcpy(c.tile, BROAD + m * CUT * COLS, CUT * COLS);
  memcpy(c.tile + CUT * COLS, CAPS + b * (ROWS - CUT) * COLS, (ROWS - CUT) * COLS);
  c.n = 7 + rnd(4);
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
    c.ph = (c.ph + c.sp) & 65535;
    to = c.a + ONE;
  }
  const uint32_t* P = PAINTS[shells[(head + 1) % SL].paint];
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
  const int32_t bent = k3 < 0 ? (u * u) >> 12 : isqrt(u << 12);
  const int32_t e = 13300 + k3 * 16;
  c.rho = (e * (u + (((bent - u) * iabs(k3)) >> 8))) >> 12;
  if (q > 4096) c.rho += (imin(q - 4096, 8192) * 24000) >> 12;
  const int32_t w1 = 20 * 256 + k4 * 10;
  if (a < 4096) {
    const int32_t z = 4096 - imax(a, 0);
    c.w = (w1 * (4096 - ((((z * z) >> 12) * 3400) >> 12))) >> 12;
  } else {
    c.w = w1 + (((34 * 256 - w1) * u) >> 12);
  }
  c.h = (c.w * SHAPES[c.kind][33]) >> 8;
  c.amp = (((c.h * (k1 + 256)) >> 9) * (k1 + 256) * 6) >> 13;  // the seam's petals, up to 3 parts in 8 of the way to the pole
  c.amp = imin(c.amp, e * 200 / nq);                           // and no further than the next rim
  c.tip = clip(c.rho / 190, 0, 96);                            // how much we look into a rim, from half way up
}

// One half of a shell, its outside or its inside, on rows y0 to y1. sg is 1 for the lower half and -1 for the upper
template <bool inside>
static void half(const Shell& c, int32_t sg, int32_t y0, int32_t y1, int32_t heat, int32_t rn) {
  y0 = imax(y0, 0);
  y1 = imin(y1, H);
  if (y0 >= y1) return;
  const int16_t* P = PROF[c.kind];
  const int32_t cy = 64 * 256 + sg * c.rho, tw = (c.w * c.tip) >> 8;
  const int32_t kp = 128 * 65536 / c.h, kr = ROWS * 65536 / c.h, ph = ((c.ph + sg * (c.rho >> 1)) * c.n) >> 8;
  const uint8_t* tile = c.tile;
  const uint32_t *lut = c.lut, *paint = PAINTS[c.paint];
  const uint32_t rim = paint[3], line = paint[2], inner = mix(paint[4], HOT, (uint32_t)heat), dim = c.dim;
  const int32_t lip = 200 + imin(c.rho >> 3, 300), shift = sg < 0 ? 192 : 64;
  // across it: how far its curve moves it down the panel, how the seam swings, and the column of the painting
  for (int32_t i = 0; i < 256; i++) {
    const int32_t w = (((inside ? 65536 - TURN[i] : TURN[i]) * c.n) >> 8) + ph, o = (tw * OUTW[i]) >> 8;
    DIP[i] = (int16_t)(inside ? -o : o);
    SWING[i] = sg * WAVE[i] * (SINE[(w & 255) << 2] >> 6);
    COL[i] = (uint8_t)(((w + shift) & 255) >> 3);
  }
  for (int32_t y = y0; y < y1; y++) {
    const int32_t Y = (y * 256 + 128 - cy) * sg, yi = 128 + ((sg * Y * kp) >> 16);
    if (yi < 0 || yi > 256) continue;
    const int32_t r = (c.w * P[yi]) >> 8;
    if (r < 128) continue;
    const int32_t step = 127 * 65536 / r, A = (c.amp * clip(256 - ((Y * kp) >> 15), 0, 300)) >> 8;
    // what stands round it keeps the lamp off it: a long shadow under the rim above, a short one in the cup below
    const int32_t sh = clip(imin(132 + ((y * 256 - 16384 + rn) >> 4), 150 + ((16384 + rn - y * 256) >> 3)), 132, 256);
    const int32_t rl = (clip(360 - yi, 205, 256) * sh) >> 8, rg = (clip(330 - iabs(yi - 84) * 3, 40, 256) * sh) >> 8;
    const int32_t x0 = imax((8192 - r) >> 8, 0), x1 = imin((8192 + r + 255) >> 8, W);
    int32_t X = x0 * 256 + 128 - 8192, at = 128 * 65536 + X * step, was = 1 << 20;
    uint32_t* p = BUF + y * W + x0;
    for (const uint32_t* const end = BUF + y * W + x1; p < end; p++, X += 256, at += step * 256) {
      const int32_t i = clip(at >> 16, 0, 255), z = Y - DIP[i], e = z - ((A * SWING[i]) >> 16);
      const int32_t d = (e * LEAN[was == 1 << 20 ? 0 : imin(iabs(e - was) >> 6, 63)]) >> 8, cov = imin(imin(d + 128, r + 128 - iabs(X)), 256);
      was = e;
      if (cov <= 0) continue;
      uint32_t col;
      if (inside) {
        col = mix(dim, inner, (uint32_t)imax((DEEP[i] * clip(256 - (d >> 5), 60, 256)) >> 8, heat));
        if (d < 384) col = mix(rim, col, (uint32_t)clip(d - 128, 0, 256));
      } else {
        col = lut[tile[imin((iabs(z) * kr) >> 16, 63) * COLS + COL[i]]];
        if (d < lip + 600) col = mix(mix(rim, line, (uint32_t)clip(d - lip, 0, 256)), col, (uint32_t)clip(d - lip - 344, 0, 256));  // the lip, and the line under it
        col = mix(dim, col, (uint32_t)((LIT[i] * rl) >> 8));
        int32_t g = (GLOSS[i] * rg) >> 8;
        if (heat && d < 2048) g = imin(g + ((heat * (2048 - imax(d, 0))) >> 12), 256);
        if (g > 0) col = mix(col, 0xffffffu, (uint32_t)g);
      }
      *p = cov < 256 ? mix(*p, col, (uint32_t)cov) : col;
    }
  }
}
// the light that gets out when one cracks
static int32_t glow(const Shell& c) { return clip(imin((c.a - ONE) >> 3, 300 - ((c.a - ONE) >> 7)), 0, 256); }

void draw() {
  if (!BUF) return;
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  const uint32_t b0 = (uint32_t)((bg[0] >> 8) | (bg[1] & 0xff00) | ((bg[2] & 0xff00) << 8));
  for (int32_t y = 0; y < H; y += 2) {
    const int32_t dy = ((y - 63) * (y - 63)) >> 2;
    uint32_t* p = BUF + y * W;
    for (int32_t x = 0; x < W; x += 2) p[x] = p[x + 1] = mix(0, b0, (uint32_t)(40 + 200 * 500 / (500 + dy + (x - 31) * (x - 31))));
    memcpy(p + W, p, W * 4);
  }
  Shell* o[SL - 1];
  constexpr int32_t M = SL - 1;
  for (int32_t j = 0; j < M; j++) {
    o[j] = &shells[(head + 1 + j) % SL];
    place(*o[j]);
  }
  // the insides from the outermost in, then the outsides from the innermost out
  for (int32_t j = M - 1; j >= 0; j--) {
    const Shell& c = *o[j];
    if (c.a <= ONE + 400 || c.rho > 100 * 256) continue;
    const int32_t reach = ((c.w * c.tip) >> 8) + c.amp + 300, h = glow(c);
    half<true>(c, -1, (16384 - c.rho - reach) >> 8, (16384 - c.rho + c.amp + 400) >> 8, h, 40000);
    half<true>(c, 1, (16384 + c.rho - c.amp - 400) >> 8, ((16384 + c.rho + reach) >> 8) + 1, h, 40000);
  }
  for (int32_t j = 0; j < M; j++) {
    const Shell& c = *o[j];
    const Shell* n = j + 1 < M ? o[j + 1] : nullptr;
    if (c.a < 2000) continue;
    const int32_t rn = n ? n->rho : 40000, ra = n ? ((n->w * n->tip) >> 8) + n->amp + 300 : 0;  // where the next one out hides it
    const int32_t h = c.a > ONE ? glow(c) : clip((ONE - c.a) >> 8, 0, 256);
    half<false>(c, -1, imax((16384 - c.rho - c.h) >> 8, (16384 - rn - ra) >> 8), (16384 - c.rho + c.amp + 400) >> 8, h, rn);
    half<false>(c, 1, (16384 + c.rho - c.amp - 400) >> 8, imin(((16384 + c.rho + c.h) >> 8) + 1, ((16384 + rn + ra) >> 8) + 1), h, rn);
  }
  const uint32_t* p = BUF;
  for (int32_t y = 0; y < H; y++)
    for (int32_t x = 0; x < W; x++, p++) PFCanvas::setPixel(x, y, (uint8_t)(*p >> 16), (uint8_t)(*p >> 8), (uint8_t)*p);
  PFCanvas::present();
}
}  // namespace Outgrown
