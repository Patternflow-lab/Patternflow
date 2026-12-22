// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: More Edge Than Middle
// Author:  patternflow-lab
// Lineage: original, pattern round 662
// Twin:    incoming/pattern-study/patterns/more-edge-than-middle.js (the JavaScript is the source of truth)
// Round:   662
//
// The device's copy of More Edge Than Middle, in the form Pattern Lab's C++
// export writes: one namespace with NAME, KNOB_LABELS, setup(), update() and
// draw(). Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer. setup() takes 149 KB in one piece from the heap: what lies nearest at each LED, the
// frame before, the water, the painted backs, every worm's colours from shade to light, and the sine. PFMem takes
// PSRAM first. A frame lays out up to 572 points a worm and fills in between them with points an LED apart or closer,
// each one a compare and a store. No LED is drawn finer than once a frame: the edges are smooth because a frame is
// half itself and half the frame before, which stood half an LED to one side. The water changes sixteen rows every other tick.
// No libm call runs after setup().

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

namespace MoreEdgeThanMiddle {
const char* NAME = "More Edge Than Middle";
const char* const KNOB_LABELS[4] = {"Frill", "Worms", "Stroke", "Pleats"};

constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = 64, H = 128, N = W * H;
constexpr int32_t TICK = 16667;            // 60 ticks a second
constexpr int32_t ND = 7;                  // places for worms: five, and two on their way out
constexpr int32_t NR = 49, NC = 15;        // ribs down the largest body and points along a rib, edge to edge
constexpr int32_t NT = 9;                  // coats
constexpr int32_t NM = 40;                 // specks adrift in the water

float frillK = 0.0f, wormsK = 2.0f, strokeK = 0.0f, pleatsK = 0.06f;  // where the Lab opens them

// by how many swim: how long a body is and how wide to one side, LEDs Q8, and ribs, a few more for every ruffle,
// and points to a side
static const int32_t LONG[5] = {23600, 20400, 16800, 14400, 12600};
static const int32_t WIDE[5] = {6900, 5500, 4500, 3800, 3300};
static const int32_t RIBS[5] = {13, 9, 9, 8, 7};
static const int32_t SIDE[5] = {6, 5, 4, 4, 3};
// and how much of the water it takes up, of 33
static const int32_t ROOM[5] = {16, 11, 7, 5, 4};
// the coats: back, back lit, mark, rim, inside the rim, belly, belly rim, spare
static const uint32_t COATS[NT][8] = {
    {0x9c0c22, 0xd82a30, 0xf08a60, 0xfff4e4, 0xf0648c, 0xf08478, 0xfff0e0, 0x600818},  // the Spanish dancer
    {0x2a48c8, 0x4a86f0, 0xff8a1c, 0x3a1470, 0xd8e6ff, 0x9cbcf4, 0x5a30a0, 0xfff2d8},  // blue, an orange line down it
    {0x181026, 0x30204a, 0xf4e040, 0xff7a10, 0xffc030, 0x8a62b0, 0xff9a40, 0x0c0818},  // black and yellow
    {0xb01448, 0xe03468, 0xffe8f0, 0x5a18a8, 0xb890f0, 0xf0a0c0, 0x7a40c8, 0x700c30},  // crimson with white dots
    {0x2c0e30, 0x5a1c54, 0x8a3070, 0xa01840, 0xff8a24, 0xb070a8, 0xff70a8, 0xff70a8},  // velvet, three rims
    {0xe8d8b0, 0xfff4d8, 0x20140c, 0xf07818, 0x20140c, 0xffe8c8, 0xf09038, 0xf09028},  // tiger
    {0x0c7c84, 0x20b8ac, 0xf8e048, 0xffe030, 0x083848, 0x8ce0cc, 0xffe868, 0x083848},  // sea green with yellow dots
    {0x3a1430, 0x62204c, 0xf088a8, 0xf4c8d0, 0x201020, 0xd89cb0, 0xffe0e4, 0xfff0e8},  // the Persian carpet
    {0xe89a10, 0xffc830, 0xfff0c0, 0x7a1cb0, 0xf4f0ff, 0xffdc90, 0x9a48d0, 0xb03c10},  // gold with a purple hem
};
static const uint32_t SEA[7] = {0x00081c, 0x001236, 0x002458, 0x00447e, 0x0070a4, 0x0aa4c4, 0x5cd8e0};

struct Worm {
  bool on, out;
  int32_t x, y, a, av;         // where its middle is, LEDs Q12, which way it swims, and how fast that turns, Q4
  int32_t tx, ty, tl;          // where it is bound and for how long
  int32_t ph, g, rest, next;   // its beat, how hard it beats, how long it glides, and till it glides again
  int32_t roll, rv, loop, whole, flip;  // how far it leans over, how far through a somersault it is, half or whole, and which way it bucks
  int32_t sw, coat, deep, sz, life, lv;  // a slow sway, its coat, how deep it swims, its size
  uint32_t* RAMP;
};

struct Speck {
  int32_t x, y, vx, vy, h;  // LEDs Q12, and how bright
};
static Speck M[NM];
static int32_t* CB = nullptr;  // an LED: how near what covers it is << 16, whose it is << 10, which colour << 6, how lit
static uint32_t *LAST, *RAMPS; // the frame before, 0 where it was water, and every worm's colours
static uint8_t *TEX, *DEEP;    // the backs, and the water, a place in WATER
static int16_t* SINE;
static int16_t GIRTH[66], X[NR * NC], Y[NR * NC], Z[NR * NC];  // a body's points from its nose, LEDs Q8
static uint8_t HB[NR * NC], HF[NR * NC];                        // how bright its back and its belly are there
static uint16_t LEAN[256];
static uint8_t BACK[65], BELLY[65];
static uint32_t WATER[256];
static int32_t B[W + 64], PER[24];
static Worm D[ND];
static uint32_t rs = 1, t = 0, fr = 0;
static int32_t WORN[NT], came = 0;  // which of all that came last wore a coat
static int32_t acc = 0, k1 = 0, k2 = 512, k3 = 0, k4 = 15;
static bool init = false;

static inline int32_t iabs(int32_t v) { return v < 0 ? -v : v; }
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
// angles are 65536 to the turn
static inline int32_t sn(int32_t a) { return SINE[(a >> 4) & 4095]; }
static inline int32_t cs(int32_t a) { return SINE[((a >> 4) + 1024) & 4095]; }
static int32_t rnd(int32_t n) {
  rs = rs * 1664525u + 1013904223u;
  return (int32_t)(((rs >> 16) * (uint32_t)n) >> 16);
}
static uint32_t mix(uint32_t a, uint32_t b, int32_t k) {
  uint32_t v = 0;
  for (int32_t s = 16; s >= 0; s -= 8) {
    const int32_t p = (int32_t)((a >> s) & 255u), q = (int32_t)((b >> s) & 255u);
    v |= (uint32_t)(p + (((q - p) * k) >> 8)) << s;
  }
  return v;
}

// value noise for the blotches, 0..255
static int32_t hash(int32_t x, int32_t y) {
  uint32_t h = (uint32_t)x * 374761393u + (uint32_t)y * 668265263u;
  h = (h ^ (h >> 13)) * 1274126177u;
  return (int32_t)((h ^ (h >> 16)) & 255u);
}
static int32_t noise(int32_t x, int32_t y) {
  const int32_t i = x >> 4, j = y >> 4, f = x & 15, g = y & 15;
  const int32_t a = hash(i, j) * (16 - f) + hash(i + 1, j) * f, b = hash(i, j + 1) * (16 - f) + hash(i + 1, j + 1) * f;
  return (a * (16 - g) + b * g) >> 8;
}
// dots in staggered rows
static bool dot(int32_t u, int32_t v, int32_t su, int32_t sv, int32_t r2) {
  const int32_t j = v / sv, x = (u + (j & 1 ? su >> 1 : 0)) % su, dx = x * 2 - su + 1, dy = (v % sv) * 2 - sv + 1;
  return dx * dx + dy * dy < r2 * 4;
}
// Which of a coat's colours lies u 128ths down the body and v 32nds out from the middle.
static int32_t dye(int32_t c, int32_t u, int32_t v) {
  const int32_t a = 31 - v, n = noise(u * 3 + c * 97, v * 3 + c * 41);
  switch (c) {
    case 0: return a < 3 ? 3 : a < 6 ? 4 : n > 158 ? 2 : n > 110 ? 1 : 0;
    case 1: return a < 3 ? 3 : a < 5 ? 4 : v < 3 ? 2 : v < 5 ? 7 : n > 120 ? 1 : 0;
    case 2: return a < 5 ? 3 : a < 7 ? 4 : ((v * 3 + (SINE[(u * 97) & 4095] >> 10) + (n >> 4) + 4) >> 4) & 1 ? 2 : n > 120 ? 1 : 0;
    case 3: return a < 3 ? 3 : a < 6 ? 4 : dot(u, v, 10, 8, 6) ? 2 : n > 120 ? 1 : 0;
    case 4: return a < 3 ? 3 : a < 6 ? 7 : a < 9 ? 4 : v < 2 ? 2 : n > 128 ? 1 : 0;
    case 5: {
      const int32_t w = (u + (SINE[(v * 260 + 300) & 4095] >> 12) + (n >> 5)) % 13;
      return a < 3 ? 3 : v > 9 && w < 5 ? 2 : v < 7 && n > 118 ? 7 : n > 130 ? 1 : 0;
    }
    case 6: return a < 3 ? 3 : a < 5 ? 4 : dot(u, v, 14, 11, 10) ? 2 : dot(u, v, 14, 11, 22) ? 7 : n > 126 ? 1 : 0;
    case 7: return a < 2 ? 3 : a < 5 ? 4 : v < 2 ? 2 : (u + (v >> 1)) % 12 < 4 && v > 4 ? 2 : n > 126 ? 1 : 0;
    default: return a < 4 ? 3 : a < 6 ? 4 : v < 2 ? 7 : n > 170 ? 2 : n > 118 ? 1 : 0;
  }
}

void setup() {
  if (CB) return;
  int32_t* m = (int32_t*)PFMem::alloc((N * 2 + 6 * W) * 4 + (ND * 1024 + 64) * 4 + 4096 * 2 + NT * 4096 + N);
  if (!m) return;
  m += 6 * W;  // the light comes from above, and six rows above the panel nothing keeps it off
  LAST = (uint32_t*)m + N;
  for (int32_t i = 0; i < NT; i++) WORN[i] = -99;
  RAMPS = LAST + N;
  for (int32_t i = 0; i < ND; i++) {
    D[i].on = false;
    D[i].RAMP = RAMPS + i * 1024;
  }
  SINE = (int16_t*)(RAMPS + ND * 1024 + 64);
  TEX = (uint8_t*)(SINE + 4096);
  DEEP = TEX + NT * 4096;
  for (int32_t i = 1; i < 24; i++) PER[i] = 65536 / i;
  // Bhaskara's sine, 4096 to the turn, Q14
  for (int32_t a = 0; a < 4096; a++) {
    const int32_t p = a & 2047, q = p * (2048 - p), v = 16384 * (q >> 4) / ((5242880 - q) >> 6);
    SINE[a] = (int16_t)(a < 2048 ? v : -v);
  }
  // how wide a body is from head to tail, 256ths of its widest, by 64ths of its length
  for (int32_t i = 0; i <= 64; i++) {
    const int32_t q = i < 22 ? 22 - i : 0, r = i > 34 ? i - 34 : 0;
    GIRTH[i] = (int16_t)(256 - q * q * q * 128 / 10648 - r * r * 236 / 900);
  }
  GIRTH[65] = GIRTH[64];
  for (int32_t c = 0; c < NT; c++)
    for (int32_t u = 0; u < 128; u++)
      for (int32_t v = 0; v < 32; v++) TEX[c * 4096 + u * 32 + v] = (uint8_t)dye(c, u, v);
  // how much of the light a slope of q in 32 keeps, 256ths: 1 over the square root of 1 + slope squared
  for (int32_t q = 0, r = 0; q < 256; q++) {
    while ((r + 1) * (r + 1) <= (1024 + q * q) * 64) r++;
    LEAN[q] = (uint16_t)(65536 / r);
  }
  // how bright a back and a belly are by how far they face the light, -256 to 256 in eights
  for (int32_t i = 0; i <= 64; i++) {
    const int32_t d = i - 32;
    BACK[i] = (uint8_t)clip(9 + (d > 0 ? d * 5 / 4 : d >> 2) + (d > 26 ? (d - 26) * 3 : 0), 3, 63);
    BELLY[64 - i] = (uint8_t)(16 + (d > 0 ? d : iabs(d) >> 1));
  }
  // the water, dark below to lit above
  for (int32_t i = 0; i < 256; i++) WATER[i] = mix(SEA[i * 6 / 256], SEA[i * 6 / 256 + 1], i * 6 % 256);
  // the specks, from hardly there to a pale crumb
  for (int32_t i = 0; i < 64; i++) RAMPS[ND * 1024 + i] = mix(0x0a4c84u, 0xd8f4e8u, i * 3);
  CB = m;
}

// A worm's colours from shade to full light, seen through the water it swims in: eight for its back, and after them
// its belly under each of those, where a mark shows through.
static const int32_t THROUGH[8] = {0, 16, 80, 0, 0, 0, 0, 56};
static void dress(Worm& d) {
  const uint32_t* C = COATS[d.coat];
  for (int32_t m = 0; m < 16; m++) {
    const uint32_t c = m < 8 ? C[m] : m == 11 ? C[6] : mix(C[5], C[m - 8], THROUGH[m - 8]);
    const uint32_t lit = mix(c, 0xfffaf0u, 40 + (int32_t)(((c >> 16) + ((c >> 8) & 255u)) >> 2));  // a dark skin shines less
    for (int32_t i = 0; i < 64; i++) {
      const uint32_t v = i < 40 ? mix(0x04102cu, c, 40 + i * 216 / 40) : mix(c, lit, (i - 40) * 10);
      d.RAMP[m * 64 + i] = mix(v, 0x00507cu, d.deep * 22);
    }
  }
}

static int32_t wanted() { return (k2 + 128) >> 8; }

// sends a worm in, or sets it down in the picture when the piece begins
static void enter(Worm& d, int32_t here) {
  const int32_t n = wanted();
  d.on = true;
  d.out = false;
  d.lv = n - 1;
  // a coat nobody is wearing, nor the last six that came
  came++;
  for (int32_t q = 0; q < 24; q++) {
    d.coat = rnd(NT);
    bool same = q < 16 && came - WORN[d.coat] < 7;
    for (const Worm& e : D)
      if (&e != &d && e.on && e.coat == d.coat) same = true;
    if (!same) break;
  }
  WORN[d.coat] = came;
  // a depth nobody is swimming at
  int32_t used = 0;
  for (const Worm& e : D)
    if (&e != &d && e.on) used |= 1 << e.deep;
  d.deep = 0;
  while ((used >> d.deep) & 1) d.deep++;
  d.sz = 266 - d.deep * 12 - rnd(40);
  const int32_t from = rnd(d.lv < 2 ? 3 : 4), half = LONG[d.lv] >> 1;  // which side it comes in from: below, above, left or right
  if (here) {
    d.x = (n < 2 ? 32 : (here & 1 ? 18 : 38) + rnd(8)) * 4096;
    d.y = (20 + (here * 2 - 1) * 44 / n + rnd(8)) * 4096;
    d.a = 49152 + rnd(12000) - 6000 + (here & 1) * 32768;
  } else if (from < 3) {
    const bool up = from != 1;
    d.x = (10 + rnd(44)) * 4096;
    d.y = up ? H * 4096 + half * 16 + 24576 : -(half * 16) - 24576;
    d.a = up ? 49152 : 16384;
  } else {
    const int32_t r = rnd(2);
    d.x = r ? W * 4096 + half * 16 + 24576 : -(half * 16) - 24576;
    d.y = (24 + rnd(80)) * 4096;
    d.a = r ? 32768 : 0;
  }
  d.a &= 65535;
  d.av = 0;
  d.tl = 0;
  d.ph = rnd(65536);
  d.g = 256;
  d.rest = 0;
  d.next = 240 + rnd(500);
  d.roll = rnd(12000) - 6000;
  d.rv = 0;
  d.loop = 0;
  d.whole = 0;
  d.flip = 1;
  d.sw = rnd(65536);
  d.life = 800 + rnd(700);
  dress(d);
}

static inline int32_t nearest(int32_t a) { return ((a + 32768) & 65535) - 32768; }  // a turn, the short way round

// how far over a place u down a body is, 65536 to the turn: a somersault runs down it from the head
static int32_t over(const Worm& d, int32_t u) {
  if (!d.loop) return 0;
  const int32_t v = 16384 - cs(clip(d.loop - (u >> 1), 0, 65536) >> 1);
  return d.whole ? v * 2 : v;
}

static void swim(Worm& d) {
  const int32_t half = (LONG[d.lv] >> 1) * 16;
  // where to next
  if (--d.tl <= 0) {
    int32_t best = -1;
    d.ty = (d.y < H * 2048 ? 92 : 12) + rnd(24);
    for (int32_t q = 0; q < 4; q++) {
      const int32_t x = 12 + rnd(40);
      int32_t v = 99;
      for (const Worm& e : D)
        if (&e != &d && e.on) v = imin(v, iabs(x - e.tx));
      if (v > best) {
        best = v;
        d.tx = x;
      }
    }
    d.tl = 260 + rnd(200);
    if (d.out) {
      // off by the nearer end
      d.ty = d.y < H * 2048 ? -300 : H + 300;
      d.tl = 9999;
    }
  }
  if (!d.out && --d.life <= 0) {
    d.out = true;
    d.tl = 0;
  }
  const int32_t ex = d.tx - (d.x >> 12), ey = d.ty - (d.y >> 12);
  // which side of its nose that is, and how far
  const int32_t side = ey * cs(d.a) - ex * sn(d.a), fore = ex * cs(d.a) + ey * sn(d.a);
  const int32_t to = d.loop ? 0 : fore > 0 && iabs(side) < (fore >> 1) ? (iabs(side) / ((fore >> 10) + 1)) >> 3 : 64, want = side > 0 ? to : -to;
  // There is no room to turn round in. What lies behind it, it reaches by going head over tail.
  if (fore < 0 && iabs(side) < -fore && !d.loop) {
    d.loop = 1;
    d.whole = 0;
  }
  d.av += (want * 34 - d.av) >> 5;
  d.a = (d.a + (d.av >> 4)) & 65535;
  // it beats, and now and then it lets go, spreads out and sinks
  if (d.rest > 0) {
    d.rest--;
    d.g += (40 - d.g) >> 5;
    d.y += 260;
    if (d.rest == 0) d.g = 400;
  } else {
    d.g += d.g > 256 ? -1 : (287 - d.g) >> 5;
    if (--d.next <= 0) {
      if (rnd(5) < 2 && !d.loop) d.loop = d.whole = 1;
      else d.rest = 70 + rnd(80);
      d.next = 380 + rnd(700);
    }
  }
  // how much of its middle's way goes along the panel while it turns over
  int32_t along = 16384;
  if (d.loop) {
    along = cs(over(d, 32768));
    d.loop += d.whole ? 400 : 560;
    if (d.loop > 98304) {
      d.loop = 0;
      if (!d.whole) {
        // head over tail and on its back is the same as the other way round and rolled over
        d.a ^= 32768;
        d.roll ^= 32768;
        d.flip = -d.flip;
      }
    }
  }
  if (!d.out && d.life < 5000) {
    // it is loath to leave
    const int32_t x = d.x >> 12, y = d.y >> 12;
    d.x += (x < 20 ? 20 - x : x > 44 ? 44 - x : 0) * 64;
    d.y += (y < 34 ? 34 - y : y > 94 ? 94 - y : 0) * 64;
  }
  const int32_t v = ((((400 + d.lv * 20) * d.g) >> 8) * (100 - iabs(want))) >> 6;
  d.x += (((cs(d.a) * v) >> 13) * (along >> 4)) >> 10;
  d.y += (((sn(d.a) * v) >> 13) * (along >> 4)) >> 10;
  d.ph = (d.ph + (((800 + d.lv * 80) * d.g) >> 8)) & 0xffffff;
  d.sw = (d.sw + 97 + d.deep * 9) & 0xffffff;
  // it leans into its turns and sways, and with its sides out of step it goes on turning over
  const int32_t lean = ((sn(d.sw) * 7000) >> 14) + ((sn((d.sw * 5) >> 1) * 2600) >> 14) + d.av * 2;
  if (k3 > 96) d.rv += ((k3 - 96) * 3 - d.rv) >> 5;
  else d.rv += ((nearest(lean - d.roll) >> 6) - d.rv) >> 3;
  d.roll = (d.roll + d.rv) & 65535;
  // gone
  if (d.out) {
    const int32_t m = half + 40960;
    if (d.x < -m || d.x > W * 4096 + m || d.y < -m || d.y > H * 4096 + m) d.on = false;
  }
}

// the water: light from above, in shafts that wander. It changes slowly, so every other tick does sixteen rows
static void water(int32_t y0) {
  for (int32_t i = 0; i < W + 64; i++) {
    const uint32_t v = (uint32_t)i;
    const int32_t a = sn((int32_t)(v * 900u + t * 21u)) + sn((int32_t)(v * 1493u - t * 13u + 20000u)), b = sn((int32_t)(v * 577u - t * 9u + 7000u));
    B[i] = a > 0 && b > 0 ? ((a >> 7) * (b >> 7)) >> 7 : 0;
  }
  uint8_t* o = DEEP + y0 * W;
  // clouds go over
  const int32_t cloud = 146 + ((sn((int32_t)(t * 11u)) * 22 + sn((int32_t)(t * 29u + 9000u)) * 12) >> 14);
  for (int32_t y = y0; y < y0 + 16; y++) {
    const int32_t g = cloud - y + ((y * y) >> 9), f = H - y;
    const int32_t* shaft = B + ((y * 100) >> 8);
    for (int32_t x = 0; x < W; x++) *o++ = (uint8_t)clip(g + ((shaft[x] * f) >> 8), 0, 255);
  }
}

// The specks sink, and a worm that swims by leaves them going the other way. Every other tick.
static void drift() {
  for (Speck& m : M) {
    m.vx -= m.vx >> 4;
    m.vy += (60 + m.h * 4 - m.vy) >> 4;
    m.x = (m.x + m.vx) & 0x3ffff;
    m.y += m.vy;
    if (m.y & ~0x7ffff) {
      // out at the bottom and in at the top, somewhere else
      m.y &= 0x7ffff;
      m.x = rnd(W) * 4096;
    }
  }
  for (const Worm& d : D)
    if (d.on) {
      const int32_t px = (cs(d.a) * d.g) >> 15, py = (sn(d.a) * d.g) >> 15;
      for (Speck& m : M) {
        const int32_t dx = (m.x - d.x) >> 12, dy = (m.y - d.y) >> 12;
        if (iabs(dx) + iabs(dy) < 30) {
          m.vx -= px;
          m.vy -= py;
        }
      }
    }
}

static void tick() {
  t++;
  if (t & 1) water((int32_t)((t >> 1) & 7) * 16);
  else drift();
  const int32_t n = wanted();
  int32_t in = 0, room = 33 - ROOM[n - 1];
  for (Worm& d : D)
    if (d.on) {
      room -= ROOM[d.lv];
      // one far too big or too small for the company makes way
      if (!d.out && iabs(d.lv - n + 1) > 1) {
        d.out = true;
        d.tl = 0;
      }
      if (!d.out) in++;
    }
  if (in < n) {
    if (room >= 0)
      for (Worm& d : D)
        if (!d.on) {
          enter(d, 0);
          break;
        }
  } else if (in > n)
    for (Worm& d : D)
      if (d.on && !d.out) {
        d.out = true;
        d.tl = 0;
        break;
      }
  for (Worm& d : D)
    if (d.on) swim(d);
}

static int32_t knob256(float v, int32_t lo, int32_t hi) { return clip(PFMath::ifloor(v * 256.0f), lo, hi); }

void update(float dt, const InputFrame& input) {
  if (!CB) return;
  PFParams::apply(input, 0, &frillK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &wormsK, 1.0f, 5.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &strokeK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &pleatsK, -1.0f, 1.0f, 2.0f / 48.0f);
  k1 = knob256(frillK, -256, 256);
  k2 = knob256(wormsK, 256, 1280);
  k3 = knob256(strokeK, -256, 256);
  k4 = knob256(pleatsK, -256, 256);
  if (!init) {
    rs = esp_random();
    if (!rs) rs = 1;
    init = true;
    const int32_t n = wanted();
    for (int32_t i = 0; i < n; i++) enter(D[i], i + 1);
    for (int32_t y = 0; y < H; y += 16) water(y);
    for (Speck& m : M) {
      m.x = rnd(W) * 4096;
      m.y = rnd(H) * 4096;
      m.h = rnd(64);
    }
  }
  acc += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  while (acc >= TICK) {
    acc -= TICK;
    tick();
  }
}

// lays out a body's points and how each faces the light, and returns how many ribs it took
static int32_t build(const Worm& d) {
  const int32_t lv = d.lv, nv = SIDE[lv];
  const int32_t kf = k1 + 256, kp = k4 + 256;  // 0..512
  const int32_t len = (LONG[lv] * d.sz) >> 8, wide = (((((WIDE[lv] * d.sz) >> 8) * (1105 - ((kf * 5) >> 4))) >> 10) * (940 + ((kp * 5) >> 4))) >> 10;
  const int32_t g = imin(d.g, 256);
  const int32_t frill = ((((3400 + kf * 54) * (90 + ((g * 166) >> 8))) >> 8) * (kp < 271 ? 3182 - kp * 4 : 2640 - kp * 2)) >> 11;  // how far the edge curls, 65536 to the turn
  const int32_t waves = ((78000 + kp * 256 + ((kp * kp * 3) >> 2)) * (16 - lv)) >> 4;  // ruffles down a side, Q16, fewer on a small one
  const int32_t nu = RIBS[lv] + ((waves * (20 - lv)) >> 18);
  const int32_t reach = imin(frill, 30000) >> 4;  // and how far it slides along the body
  const int32_t flat = 8 + ((kp * (180 - (kf >> 2))) >> 9);                 // how much of the half width from the middle stays flat, 256ths
  const int32_t lag = (32768 * (k3 + 256)) >> 9;                            // how far one side is behind the other
  const int32_t buck = 900 + (k3 < 0 ? 2300 - k3 * 30 : (256 - k3) * 2300 / 256);  // how far the whole body bucks
  const int32_t bend = clip(d.av * 7, -16000, 16000);
  const int32_t seg = len / nu, ear = (nv + 1) >> 1;
  // by how far out a point is: how much of the curl it has, in the middle of the step to it and at it, 256ths
  int32_t E[8], F[8];
  for (int32_t j = 1; j <= nv; j++) {
    const int32_t m = (j * 2 - 1) * 128 / nv, q = j * 256 / nv;
    const int32_t e = m > flat ? (m - flat) * 256 / (256 - flat) : 0, f = q > flat ? (q - flat) * 256 / (256 - flat) : 0;
    E[j] = (e * e) >> 8;
    F[j] = (f * f) >> 8;
  }
  // each point's place on the rib before, how far out and how far up, and which way that rib leant
  int32_t RB[NC], QB[NC], sx = 0, sy = 0, sz = 0, rb = 0;
  const int32_t ks = 2097152 / seg;
  for (int32_t i = 0; i <= nu; i++) {
    const int32_t u = i * 65536 / nu;  // Q16 down the body
    const int32_t pu = ((u >> 8) * (waves >> 8)) & 0xffffff, ph = pu - d.ph;
    const int32_t an = d.a + ((bend * (32768 - u)) >> 16);
    const int32_t pt = over(d, u) + ((sn(((u * 5) >> 2) - (d.ph >> 1)) * buck) >> 14) * d.flip;
    const int32_t ro = d.roll + ((sn(ph + 9000) * (k3 + 256) * 9) >> 14);
    const int32_t ca = cs(an), sa = sn(an), cp = cs(pt), sp = sn(pt), cr = cs(ro), sr = sn(ro);
    const int32_t Tx = (ca * cp) >> 14, Ty = (sa * cp) >> 14, Tz = sp;
    const int32_t Ax = (-sp * ca) >> 14, Ay = (-sp * sa) >> 14, Az = cp;  // up out of a body that does not lean
    const int32_t Nx = (-sa * cr + Ax * sr) >> 14, Ny = (ca * cr + Ay * sr) >> 14, Nz = (Az * sr) >> 14;
    const int32_t Ux = (Ax * cr + sa * sr) >> 14, Uy = (Ay * cr - ca * sr) >> 14, Uz = (Az * cr) >> 14;
    const int32_t gi = u >> 10, gw = (wide * (GIRTH[gi] + (((GIRTH[gi + 1] - GIRTH[gi]) * ((u >> 2) & 255)) >> 8))) >> 8;
    // the light, from above and a little to the left, along each of the three, 256ths
    const int32_t Ln = (Nz * 179 - Nx * 90 - Ny * 159) >> 14, Lu = (Uz * 179 - Ux * 90 - Uy * 159) >> 14, Lt = (Tz * 179 - Tx * 90 - Ty * 159) >> 14;
    const int32_t turn = i ? ro - rb : 0;
    rb = ro;
    const int32_t row = i * NC + nv, st = (gw * PER[nv]) >> 16;
    const int32_t brow = i ? 0 : wide >> 3;  // its nose is round
    X[row] = (int16_t)(sx + ((Tx * brow) >> 14));
    Y[row] = (int16_t)(sy + ((Ty * brow) >> 14));
    Z[row] = (int16_t)(sz + ((Tz * brow) >> 14));
    HB[row] = BACK[clip((Lu + 256) >> 3, 0, 64)];
    HF[row] = BELLY[clip((Lu + 256) >> 3, 0, 64)];
    const int32_t tame = 110 + ((sn(u >> 1) * 146) >> 14);  // less ruffle at the two ends
    for (int32_t sd = -1; sd < 2; sd += 2) {
      const int32_t pp = ph + (sd < 0 ? lag : 0) + (sn((d.sw >> 1) + (u >> 1)) >> 3);
      const int32_t c = (((sn(pp) * frill) >> 14) * tame) >> 8, ax = (((((cs(pp) * reach) >> 14) * tame) >> 8) * gw) >> 8;
      int32_t r = 0, h = 0;
      for (int32_t j = 1; j <= nv; j++) {
        const int32_t th = (c * E[j]) >> 7, co = cs(th), si = sn(th);
        r += co;
        h += si;
        const int32_t R = sd * ((r * st) >> 14), Q = (h * st) >> 14;
        int32_t A = ((ax * F[j] * 5) >> 14) + (brow ? brow * (nv - j) / nv : 0);
        // two ears at the front, folds of the edge that it feels its way with
        if (i < 2 && j == ear) A += i ? wide >> 4 : wide >> 2;
        const int32_t p = row + sd * j;
        X[p] = (int16_t)(sx + ((Nx * R + Ux * Q + Tx * A) >> 14));
        Y[p] = (int16_t)(sy + ((Ny * R + Uy * Q + Ty * A) >> 14));
        Z[p] = (int16_t)(sz + ((Nz * R + Uz * Q + Tz * A) >> 14));
        // how steeply it climbs from the rib before, in 32nds, and what that leaves of the light
        const int32_t o = nv + sd * j, dR = i ? R - RB[o] - ((((Q * turn) >> 14) * 25) >> 4) : 0, dQ = i ? Q - QB[o] + ((((R * turn) >> 14) * 25) >> 4) : 0;
        RB[o] = R;
        QB[o] = Q;
        const int32_t e = clip((((co * dQ - sd * si * dR) >> 14) * ks) >> 16, -255, 255), k = LEAN[iabs(e)];
        const int32_t l = clip(((((((co * Lu - sd * si * Ln) >> 14) * k) >> 8) + ((((Lt * k) >> 8) * e) >> 5)) + 256) >> 3, 0, 64);
        HB[p] = BACK[l];
        HF[p] = BELLY[l];
      }
    }
    sx -= (Tx * seg) >> 14;
    sy -= (Ty * seg) >> 14;
    sz -= (Tz * seg) >> 14;
  }
  return nu;
}

// Lays a body down as points close enough together that no LED between them is missed. The nearest at an LED stays.
static void paint(int32_t n) {
  const Worm& d = D[n];
  const int32_t nu = build(d), nv = SIDE[d.lv];
  const uint8_t* T = TEX + d.coat * 4096;
  const int32_t base = ((6 - d.deep) * 2200 + 1100) * 65536 + n * 1024;
  // The middle rib goes to where the worm is, a quarter of an LED to one side in one frame and to the other in the next.
  const int32_t mid = (nu >> 1) * NC + nv, q = fr & 1 ? 64 : -64;
  const int32_t ox = (d.x >> 4) - X[mid] - ((sn(d.a) * q) >> 14), oy = (d.y >> 4) - Y[mid] + ((cs(d.a) * q) >> 14), oz = Z[mid] * 4;
  const int32_t du = 32768 / nu, dv = 8192 / nv;
  int32_t* const buf = CB;
  for (int32_t i = 0; i < nu; i++) {
    const int32_t u0 = i * 32768 / nu;
    int32_t a = i * NC, b = a + NC, ax = X[b] - X[a], ay = Y[b] - Y[a];
    for (int32_t j = 0; j < nv * 2; j++, a++, b++) {
      // two sides down the body, a and b, and two across it, c and e
      const int32_t bx = X[b + 1] - X[a + 1], by = Y[b + 1] - Y[a + 1], cx = X[a + 1] - X[a], cy = Y[a + 1] - Y[a], ex = X[b + 1] - X[b], ey = Y[b + 1] - Y[b];
      const int32_t x = X[a] + ox, y = Y[a] + oy, px = ax, py = ay;
      ax = bx;
      ay = by;
      if (x < -2048 || x > 18432 || y < -2048 || y > 34816) continue;
      const bool back = (px + bx) * (cy + ey) - (py + by) * (cx + ex) < 0;
      const int32_t ku = clip((imax(iabs(px) + iabs(py), iabs(bx) + iabs(by)) * 233 + 65280) >> 16, 1, 20), kv = clip((imax(iabs(cx) + iabs(cy), iabs(ex) + iabs(ey)) * 233 + 65280) >> 16, 1, 20);
      const int32_t ru = PER[ku], rv = PER[kv];
      const uint8_t* const G = back ? HB : HF;
      const int32_t h = G[a], ha = G[b] - h, hc = G[a + 1] - h, he = G[b + 1] - G[b];
      // steps down either side and across, then half of how the step across changes on the way down
      const int32_t dax = (px * ru) >> 16, day = (py * ru) >> 16, sx = (cx * rv) >> 16, sy = (cy * rv) >> 16;
      const int32_t tx = ((((bx - px) * ru) >> 16) * rv) >> 17, ty = ((((by - py) * ru) >> 16) * rv) >> 17;
      const int32_t dh = (ha * ru) >> 8, sh = (hc * rv) >> 8, th = ((((he - hc) * ru) >> 8) * rv) >> 17;
      const uint32_t dA = ((uint32_t)(day + ty) << 16) + (uint32_t)(dax + tx), dS = ((uint32_t)ty << 17) + (uint32_t)(tx * 2);
      uint32_t A = ((uint32_t)(y + ((day + sy + ty) >> 1)) << 16) + (uint32_t)(x + ((dax + sx + tx) >> 1)), St = ((uint32_t)(sy + ty) << 16) + (uint32_t)(sx + tx);
      const int32_t vv = (dv * rv) >> 16, v0 = j < nv ? (nv - j) * dv - (vv >> 1) : (j - nv) * dv + (vv >> 1), vs = j < nv ? -vv : vv;
      int32_t VA = (h * 256 + ((dh + sh + th) >> 1)) * 65536 + v0, VS = (sh + th) * 65536 + vs;
      const int32_t at = base + (back ? 0 : 512) + ((Z[a] + Z[b] + Z[a + 1] + Z[b + 1] - oz) >> 7) * 65536, us = (du * ru) >> 16;
      for (int32_t k = 0, u = u0 + (us >> 1); k < ku; k++, u += us) {
        const uint8_t* const R = T + (u >> 8) * 32;
        uint32_t w = A;
        int32_t v = VA;
        for (int32_t m = 0; m < kv; m++, w += St, v += VS) {
          if (w & 0x8000c000u) continue;
          int32_t* const o = buf + (((w >> 18) & 0x1fc0u) | ((w >> 8) & 63u));
          const int32_t c = at + R[(v >> 8) & 255] * 64 + (v >> 24);
          *o = imax(*o, c);
        }
        A += dA;
        St += dS;
        VA += (dh + th) * 65536;
        VS += th * 131072;
      }
    }
  }
}

static void frame() {
  memset(CB, 0, N * 4);
  for (const Speck& m : M) CB[(m.y >> 12) * W + (m.x >> 12)] = ND * 1024 + m.h;
  for (int32_t i = 0; i < ND; i++)
    if (D[i].on) paint(i);
}

// the colour at an LED, 0 where it is water
static inline uint32_t shade(int32_t p) {
  const int32_t c = CB[p], n = CB[p - 6 * W];
  const uint32_t v = RAMPS[c & 0x1fff], dark = ((v >> 1) & 0x7f7f7fu) + ((v >> 4) & 0x0f0f0fu);
  // whatever swims nearer keeps the light off
  return !c ? 0 : (n > c) & (((n ^ c) & 0x1c00) != 0) ? dark : v;
}

void draw() {
  if (!CB || !init) return;
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  // the first frame has none before it, and makes one
  if (!fr) {
    frame();
    for (int32_t p = 0; p < N; p++) LAST[p] = shade(p);
    fr = 1;
  }
  frame();
  for (int32_t y = 0, p = 0; y < H; y++)
    for (int32_t x = 0; x < W; x++, p++) {
      const uint32_t w = WATER[DEEP[p]], l = LAST[p];
      uint32_t o = w;
      if (l | (uint32_t)CB[p]) {
        const uint32_t v = shade(p), a = v ? v : w, b = l ? l : w;
        LAST[p] = v;
        // half this frame and half the last, which stood half an LED to one side of it
        o = (a & b) + (((a ^ b) >> 1) & 0x7f7f7fu);
      }
      PFCanvas::setPixel(x, y, (uint8_t)(o >> 16), (uint8_t)(o >> 8), (uint8_t)o);
    }
  if (++fr == 65536) fr = 2;
  PFCanvas::present();
}
}  // namespace MoreEdgeThanMiddle
