// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Only the Cloth Knows
// Author:  patternflow-lab
// Lineage: original, pattern round 671
// Twin:    incoming/pattern-study/patterns/only-the-cloth-knows.js (the JavaScript is the source of truth)
// Round:   671
//
// The device's copy of Only the Cloth Knows, in the form Pattern Lab's C++ export writes: one namespace with NAME,
// KNOB_LABELS, setup(), update() and draw(). Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer. setup() takes 173 KB from the heap in four pieces: the 18 by 18 threads, the tables with two
// cloths laid flat and their colours, two walls, and a frame with 8 LEDs more all round. The cloth moves 30 times a second,
// and that is a third of a frame. Between its threads it is put on as dots, about 9,000 a frame, each no more than an LED from
// the next, and an LED keeps the nearest: how near, which dye and how lit are one word, so that is one comparison. What the
// near end of the cloth hides is not dotted. The next cloth and its wall are made two rows and two columns at a tick while
// this one is still on; made at once they held up a frame three times as long. No libm call runs after setup().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace OnlyTheClothKnows {
const char* NAME = "Only the Cloth Knows";
const char* const KNOB_LABELS[4] = {"Corners", "Hidden", "Starch", "Haunt"};

constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = 64, H = 128, N = 18, NN = N * N;
constexpr int32_t TICK = 33333;           // 30 ticks a second, and the frames between are drawn between
constexpr int32_t LEN = 1470;             // from thread to thread, 256 to a LED
constexpr int32_t CP = 222, SP = 128;     // we look down on it by 30 degrees
constexpr int32_t YP = 131 * 256, RP = 23 * 256;  // the pedestal: how far down its top is, and how wide
constexpr int32_t NF = 512, NC = 12, TX = 64, ROW = 512, INK = 4;  // a dye is a row of 512 lights
constexpr int32_t CELL = (TX - 1) * 1024 / (N - 1);         // of the print, 1024 to a dot of it
constexpr int32_t PED0 = 96, LOW = H - PED0;                // the pedestal is in the rows from here down
constexpr int32_t EX = 8, COL = H + EX * 2;                 // so many LEDs more all round, and a column with them

// dark, body and light of a dye
static const uint32_t DYE[NC][3] = {
    {0x40000c, 0xe8102c, 0xffa090},
    {0x001448, 0x1450ff, 0x9cc8ff},
    {0x003018, 0x00b464, 0xb4ffc8},
    {0x280048, 0xa028ff, 0xe8b8ff},
    {0x482000, 0xff9c0a, 0xffec9c},
    {0x4c0028, 0xff2c88, 0xffc0dc},
    {0x003040, 0x0ac8dc, 0xc8fcff},
    {0x38304c, 0xf4ecff, 0xffffff},
    {0x3c0c00, 0xff5a14, 0xffc896},
    {0x0c1030, 0x2c3c78, 0x8ca0e0},
    {0x3c3000, 0xffdc1e, 0xfff8b4},
    {0x181028, 0x4a3468, 0xb090d8},
};
// the dyes of a cloth, its print, its hem and its lining, and then the wall behind it, far from the light and near, for each way round
static const uint32_t CUTS[NC][8] = {
    {0, 4, 7, 6, 0x031e3a, 0x670fbe, 0x3a3a03, 0x0d9e7a},
    {1, 7, 10, 5, 0x3a3a03, 0x9e0d9e, 0x03033a, 0x9e0d9e},
    {2, 10, 7, 8, 0x3a0303, 0x9e550d, 0x3a3a03, 0x3b0fbe},
    {3, 7, 6, 4, 0x1a030e, 0x9e0d31, 0x3a033a, 0x0d9e9e},
    {4, 0, 7, 1, 0x033a03, 0x0d9e9e, 0x1a030e, 0x1d095a},
    {5, 7, 10, 2, 0x033a03, 0x0f0fbe, 0x1a0303, 0x7a9e0d},
    {6, 1, 7, 0, 0x3a0303, 0x9e0d9e, 0x03033a, 0x358435},
    {7, 0, 1, 0, 0x03033a, 0x0d9e9e, 0x3a0303, 0x3b0fbe},
    {8, 7, 9, 6, 0x033a3a, 0x9e0d9e, 0x3a0303, 0x1d5a09},
    {10, 1, 5, 3, 0x033a03, 0x0b840b, 0x1e033a, 0x686674},
    {9, 8, 10, 8, 0x033a3a, 0x7a9e0d, 0x3a033a, 0x7a9e0d},
    {7, 5, 10, 2, 0x03033a, 0x0f0fbe, 0x3a3a03, 0x0f3bbe},
};
// where the light on the wall comes from, how strong it is, and how fast it dies away
static const int16_t LAMP[5][4] = {{32, 150, 330, 21}, {-20, 30, 330, 25}, {32, 44, 300, 40}, {84, 90, 330, 25}, {32, -30, 330, 21}};
// what stands under the cloth: where up to five are, how wide and how tall, in LEDs
static const int8_t STAND[5][5][4] = {
    {{0, 0, 19, 98}},
    {{-15, -1, 10, 104}, {15, 1, 9, 96}},
    {{0, -4, 7, 104}, {-19, 2, 7, 92}, {19, 3, 7, 96}},
    {{-8, -4, 5, 102}, {9, -2, 5, 98}, {-23, 4, 5, 88}, {23, 3, 5, 92}},
    {{0, -5, 5, 103}, {-12, 0, 4, 95}, {12, 0, 4, 98}, {-24, 4, 4, 88}, {24, 4, 4, 91}},
};

struct Thread {
  int32_t x, y, z;
};
struct Thing {
  int32_t x, y, z, w, h, a, a0, c, s, r, tip, ph, turn, k, hop, up, low, v, pin, mx, my, mz, da;
};

static float cornersK = 0.0f, hiddenK = 2.0f, starchK = 0.0f, hauntK = 0.06f;  // where the Lab opens them
static int32_t k1, k2 = 2, k3, k4 = 15, starched = 999;
static uint32_t rs = 1;
static bool started = false;
static int32_t acc = 0, now_ = 0, mid = 0, end_ = 0, how = 0, nth = 0, next = 0, ready = 0, flip = 1, handX = 0, handY = 0, sideways = 0;
static Thing things[5];
static int16_t SINE[1024], PULL[NF], BEND[NF], STIFF[NF], BACK[512];
static uint16_t RT[1024], NRM[1024];
static int32_t IN[17];
// from the heap: the cloth now, a tick ago and which way it faces, then the frame
static Thread *P = nullptr, *Q = nullptr, *F = nullptr;
static int32_t *REST = nullptr, *DEPTH = nullptr, *SX = nullptr, *SEEN = nullptr;
static int16_t* LIT = nullptr;
static uint16_t *TEX = nullptr, *TEX2 = nullptr, *LINING = nullptr;
static uint8_t *PED = nullptr, *HOLD = nullptr;
static uint32_t *RAMP = nullptr, *RAMP2 = nullptr, *ROOM = nullptr, *ROOM2 = nullptr;

static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t iabs(int32_t v) { return v < 0 ? -v : v; }
static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t wmul(int32_t a, int32_t b) { return (int32_t)((uint32_t)a * (uint32_t)b); }  // it may go round
static inline int32_t wadd(int32_t a, int32_t b) { return (int32_t)((uint32_t)a + (uint32_t)b); }
static inline int32_t sine(int32_t a) { return SINE[a & 1023]; }
static inline int32_t cosine(int32_t a) { return SINE[(a + 256) & 1023]; }
static int32_t rnd(int32_t m) {
  rs ^= rs << 13;
  rs ^= rs >> 17;
  rs ^= rs << 5;
  return (int32_t)((rs >> 16) % (uint32_t)m);
}
static int32_t isqrt(int32_t n) {
  int32_t r = 0, b = 1 << 30;
  while (b > n) b >>= 2;
  while (b) {
    if (n >= r + b) {
      n -= r + b;
      r = (r >> 1) + b;
    } else {
      r >>= 1;
    }
    b >>= 2;
  }
  return r;
}
static inline uint32_t mix(uint32_t a, uint32_t b, uint32_t k) {
  const uint32_t z = 256 - k;
  return ((((a & 0xff00ff) * z + (b & 0xff00ff) * k) >> 8) & 0xff00ff) | ((((a & 0xff00) * z + (b & 0xff00) * k) >> 8) & 0xff00);
}

static int32_t together(int32_t i, int32_t rest) { return imax(-1400, 2048 - isqrt((rest << 21) / (i * 2 + 1)) * 2); }

// ---- cloths
static void shades(uint32_t* R, const uint32_t* d) {
  for (int32_t i = 0; i < ROW; i++) {
    const int32_t l = clip(i - 88, 0, 335);
    R[i] = l < 192 ? mix(d[0], d[1], l * 4 / 3) : l < 272 ? mix(d[1], d[2], (l - 192) >> 1) : mix(mix(d[1], d[2], 40), d[2], (l - 272) * 4);
  }
}
// The next cloth and its wall are made while this one is still on, a piece at a tick, so that no frame has to wait for them.
static int32_t cutOf(int32_t n) { return n * 5 % NC; }
static int32_t lampOf(int32_t n) { return n * 2 % 5; }
static void print(int32_t y) {  // a row of the cloth laid flat, 64 by 64
  const int32_t k = next;
  uint16_t* t = TEX2 + y * TX;
  for (int32_t x = 0; x < TX; x++) {
    const int32_t ax = iabs(x * 2 - 63), ay = iabs(y * 2 - 63), m = imax(ax, ay);
    int32_t q = 0;
    if (k == 0) {  // a border
      q = m > 48 ? 1 : 0;
    } else if (k == 1) {  // a windowpane
      const bool a = x % 11 < 2, b = y % 11 < 2;
      q = a && b ? 2 : a || b ? 1 : 0;
    } else if (k == 2) {  // stripes
      q = x % 8 < 3 ? 1 : 0;
    } else if (k == 3) {  // dots
      const int32_t e = (x & 15) * 2 - 15, f = ((x & 16 ? y + 8 : y) & 15) * 2 - 15;
      q = e * e + f * f < 58 ? 1 : 0;
    } else if (k == 4) {  // a sun
      const int32_t h = isqrt(ax * ax + ay * ay);
      q = h < 12 ? 2 : h < 24 ? 0 : h < 32 ? 1 : h < 48 ? 0 : 1;
    } else {  // a scarf
      const int32_t d = ax + ay;
      q = d < 20 ? 2 : d < 30 ? 1 : d < 62 ? 0 : d < 74 ? 1 : 0;
    }
    if (k && m > 57) q = 2;  // a hem
    *t++ = (uint16_t)(q * ROW);
  }
}
static void room(int32_t x) {  // a column of the wall and the pedestal
  const int32_t n = nth + 1;
  const uint32_t *c = CUTS[cutOf(n)] + 4 + ((n / NC) & 1) * 2, dim = c[0], lit = c[1], tint = mix(0xc8b8a8, lit, 90);
  const int16_t* p = LAMP[lampOf(n)];
  uint32_t* q = ROOM2 + x * H;
  for (int32_t y = 0; y < H; y++) {
    const int32_t e = y < PED0 ? 0 : PED[x * LOW + y - PED0], ax = x - p[0], ay = y - p[1];
    if (e) *q++ = e < 128 ? mix(0x20182c, tint, e * 2) : mix(0x100818, 0x80688c, (e - 128) * 2);
    else *q++ = mix(dim, lit, clip(p[2] - ((isqrt((ax * ax + ay * ay) << 6) * p[3]) >> 6), 0, 256));
  }
}
template <typename T>
static inline void trade(T*& a, T*& b) {
  T* const c = a;
  a = b;
  b = c;
}
static void ahead() {
  if (ready >= 64) return;
  const int32_t n = nth + 1, flop = (n / NC) & 1;  // every other time round the dyes change places
  if (!(ready & 15)) {
    const int32_t j = ready >> 4;
    shades(RAMP2 + j * ROW, DYE[CUTS[cutOf(n)][j < 2 ? j ^ flop : j]]);
  }
  print(ready);
  room(ready++);
}
static inline int32_t nearness(int32_t y, int32_t z) { return ((z * CP - y * SP) >> 9) + 10240; }  // how near something is, 128 to a LED

void setup() {
  if (SEEN) return;
  P = (Thread*)PFMem::alloc(NN * ((int32_t)sizeof(Thread) * 3 + 4 * 6 + 2 + 1));
  REST = (int32_t*)PFMem::alloc((600 + W * LOW + INK * ROW * 2) * 4 + (TX * TX * 2 + TX) * 2 + W * LOW);
  ROOM = (uint32_t*)PFMem::alloc(W * H * 4 * 2);
  int32_t* frame = (int32_t*)PFMem::alloc((W + EX * 2) * COL * 4);
  if (!P || !REST || !ROOM || !frame) return;
  Q = P + NN;
  F = Q + NN;
  SX = (int32_t*)(F + NN);
  LIT = (int16_t*)(SX + NN * 6);
  HOLD = (uint8_t*)(LIT + NN);
  DEPTH = REST + 600;
  RAMP = (uint32_t*)(DEPTH + W * LOW);
  RAMP2 = RAMP + INK * ROW;
  TEX = (uint16_t*)(RAMP2 + INK * ROW);
  TEX2 = TEX + TX * TX;
  LINING = TEX2 + TX * TX;
  ROOM2 = ROOM + W * H;
  PED = (uint8_t*)(LINING + TX);
  for (int32_t i = 0; i < TX; i++) LINING[i] = 3 * ROW;
  for (int32_t i = 0; i < 512; i++) {
    const int32_t v = i * (512 - i), q = imin(256, v * 4096 / (1310720 - 4 * v));
    SINE[i] = (int16_t)q;
    SINE[i + 512] = (int16_t)-q;
  }
  // how much of the way two threads go to each other, by the square of how far apart they are
  for (int32_t i = 0; i < NF; i++) PULL[i] = (int16_t)together(i, LEN * LEN >> 13);
  // one over a root: a corner is round by the first, and a normal is made one long by the second
  for (int32_t i = 0; i < 1024; i++) {
    RT[i] = (uint16_t)imin(65535, 8388608 / isqrt((i * 2 + 1) << 15));
    NRM[i] = (uint16_t)imin(65535, 16777216 / isqrt((i * 2 + 1) << 16));
  }
  // how far two threads can be from each other, squared, by how many there are between, and how much of the way back
  for (int32_t i = 0; i < 600; i++) REST[i] = i * ((LEN * LEN) >> 12);
  for (int32_t i = 0; i < 512; i++) BACK[i] = i < 128 ? 0 : (int16_t)(4096 - isqrt((256 << 20) / (i * 2 + 1)) * 4);
  IN[0] = 0;
  for (int32_t i = 1; i < 17; i++) IN[i] = 65536 / i;
  // the pedestal: how near it is, and how lit: 0 none, to 127 its top, from 128 its side
  for (int32_t x = 0, o = 0; x < W; x++)
    for (int32_t k = 0; k < LOW; k++, o++) {
      const int32_t dx = x * 2 - 63, h2 = 2116 - dx * dx, ey = (PED0 + k - ((YP * CP) >> 16)) * 2;
      PED[o] = 0;
      DEPTH[o] = 0;
      if (h2 <= 0) continue;
      const int32_t h = isqrt(h2), d = h >> 1;
      if (ey < -d) continue;
      if (ey <= d) {
        PED[o] = (uint8_t)(1 + (clip(236 - ((dx * dx) >> 4) - ey * 3, 40, 252) >> 1));
        DEPTH[o] = (nearness(YP, ey * 256) - 200) * 65536;
      } else {
        PED[o] = (uint8_t)(128 + (clip(200 - (dx + 63) * 2, 20, 252) >> 1));
        DEPTH[o] = (nearness(YP + 4096, h * 128) - 200) * 65536;
      }
    }
  SEEN = frame;
}

static void others() {  // whoever is there next
  flip = rnd(2) ? 1 : -1;
  for (Thing& t : things) {
    t.k = 92 + rnd(15);
    t.a0 = t.a = rnd(1024);
    t.turn = rnd(1024);
    t.ph = rnd(1024);
    t.hop = 60 + rnd(60);
    t.w = t.h = t.up = t.v = 0;
    t.pin = -1;
  }
}
static void thrown() {
  while (ready < 64) ahead();
  trade(TEX, TEX2);
  trade(RAMP, RAMP2);
  trade(ROOM, ROOM2);
  ready = 0;
  nth++;
  next = rnd(6);
  now_ = 0;
  mid = 140 + rnd(50);
  end_ = mid + 150 + rnd(60);
  how = rnd(3);
  others();
  const int32_t a = rnd(1024), c = cosine(a), n = sine(a), tx = rnd(60) - 30, tz = rnd(60) - 30, f = rnd(1024), g = rnd(1024);
  for (int32_t j = 0, q = 0; j < N; j++)
    for (int32_t i = 0; i < N; i++, q++) {
      const int32_t u = (i * 2 - N + 1) * (LEN >> 1), v = (j * 2 - N + 1) * (LEN >> 1), x = (u * c - v * n) >> 8, z = (u * n + v * c) >> 8;
      P[q].x = 8192 + x;
      P[q].y = -4096 + ((x * tx + z * tz) >> 8) + (sine(i * 62 + f) + sine(j * 53 + g)) * 3;
      P[q].z = z;
      Q[q] = P[q];
      Q[q].y -= 700;
      HOLD[q] = 0;
    }
}
static void starch() {
  starched = k3;
  const int32_t k = k3 + 256, b = (k * k) >> 10;
  for (int32_t i = 0; i < NF; i++) {
    const int32_t v = together(i, LEN * LEN * 9 >> 16), u = together(i, (LEN * LEN >> 8) * 25 >> 9);
    BEND[i] = (int16_t)(v > 0 ? v : (v * b) >> 8);
    STIFF[i] = (int16_t)((imin(u, 0) * imax(k3, 0)) >> 8);
  }
}
static void stir() {  // what they do
  const int32_t h = k4 + 256;
  const bool gone = (now_ >= mid && now_ < mid + 34) || (how == 2 && now_ > end_ - 44);  // they can be gone before the cloth is
  const int32_t close = clip(520 - now_ * 3, 256, 380);  // once the cloth is on them they draw together, so that it hangs between
  if (now_ == mid) others();
  const int32_t wide = k1 < 0 ? -k1 >> 2 : 0, high = k1 > 0 ? k1 >> 3 : 0;  // the round ones are stout, the spires tall
  for (int32_t i = 0; i < 5; i++) {
    Thing& t = things[i];
    const int8_t* p = STAND[k2 - 1][i];
    const bool on = i < k2, up = on && !gone;
    const int32_t ox = t.x, oy = t.y, oz = t.z, w = up ? p[2] * (256 + wide) : 0, tall = up ? p[3] * (256 + high) * t.k / 100 : 0;
    if (now_ == 1 || gone) {
      t.w = w;
      t.h = tall;
    }
    if (now_ == mid + 34) {  // the next one gets up out of the pedestal
      t.w = w;
      t.h = t.low = tall;
    }
    t.low -= imin(560, ((t.low >> 3) + 7) & -8);
    t.w += (w - t.w) >> 3;
    t.h += (tall - t.h) >> 3;
    t.ph += 7 + i;
    const int32_t sway = (sine(t.ph) * h) >> 8, nod = (sine(t.ph * 2 + 300) * h) >> 8, bob = (sine(t.ph + (t.ph >> 1) + 200) * h) >> 6;
    if (t.up > 0 || t.v < 0) {  // it jumps
      t.v += 70;
      t.up -= t.v;
      if (t.up <= 0) t.up = t.v = 0;
    } else if (--t.hop < 0) {
      t.hop = 30 + rnd(70);
      const int32_t v = 200 + rnd(200);
      if (h > 200) {
        t.v = -((h * v) >> 8);
        t.up = 1;
      }
    }
    if (on) {
      t.x = 8192 + p[0] * flip * close + sway * 2;
      t.z = p[1] * 256 + nod * 2;
    }
    t.y = YP - (t.h >> 1) + t.low - t.up - bob;
    const int32_t a = t.a0 + ((sine(t.ph + t.turn) * h) >> 9);
    t.da = (a - t.a) * 3;
    t.a = a;
    t.c = cosine(a);
    t.s = sine(a);
    t.mx = t.x - ox;
    t.my = t.y - oy;
    t.mz = t.z - oz;
    const int32_t half = imin(t.w, t.h >> 1);
    t.r = (half * (56 - ((k1 * (k1 < 0 ? 200 : 20)) >> 8))) >> 8;
    t.tip = k1 > 0 && t.w > 900 ? (k1 * clip(256 - 900 * 256 / t.w, 0, 230)) >> 8 : 0;
    if (t.h < 2048 || t.w < 512) t.pin = -1;
  }
}

// ---- the cloth
static inline void pull(Thread& a, Thread& b, int32_t sh, const int16_t* f) {
  const int32_t dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
  const uint32_t d = (uint32_t)(dx * dx + dy * dy + dz * dz) >> sh;
  const int32_t k = f[d < (uint32_t)NF ? d : (uint32_t)NF - 1], mx = (dx * k) >> 12, my = (dy * k) >> 12, mz = (dz * k) >> 12;
  a.x += mx;
  a.y += my;
  a.z += mz;
  b.x -= mx;
  b.y -= my;
  b.z -= mz;
}
template <int32_t BY, int32_t SH>
static void across(const int16_t* f) {  // each thread and the one BY on, two rows of them that do not touch at a time
  for (Thread* p = P; p < P + NN; p += N)
    for (int32_t k = 0; k < 2; k++)
      for (int32_t i = k * BY; i < N - BY; i += BY * 2)
        for (int32_t e = i; e < i + BY && e < N - BY; e++) pull(p[e], p[e + BY], SH, f);
}
template <int32_t BY, int32_t SH>
static void down(const int16_t* f, int32_t i0, int32_t i1, int32_t j1) {
  for (int32_t j = 0; j < j1; j++)
    for (Thread *p = P + j * N + i0, *const e = P + j * N + i1; p < e; p++) pull(p[0], p[BY], SH, f);
}
static void pins() {  // the thread on the top of each thing stays there, and no other gets farther from it than there is cloth between them
  for (const Thing& t : things) {
    if (t.pin < 0) continue;
    const int32_t x = t.x, y = t.y - (t.h >> 1), z = t.z, pi = t.pin % N, pj = t.pin / N;
    P[t.pin] = {x, y, z};
    Thread* p = P;
    for (int32_t j = 0; j < N; j++) {
      const int32_t jj = (j - pj) * (j - pj);
      for (int32_t i = 0; i < N; i++, p++) {
        const int32_t dx = p->x - x, dy = p->y - y, dz = p->z - z, m = (dx * dx + dy * dy + dz * dz) >> 12, e = REST[(i - pi) * (i - pi) + jj];
        if (m <= e) continue;
        const int32_t f = BACK[imin(511, (m << 7) / e)];
        p->x -= (dx * f) >> 12;
        p->y -= (dy * f) >> 12;
        p->z -= (dz * f) >> 12;
      }
    }
  }
}
static void touch(Thing& t) {  // the threads that are inside it come out, and stay with it
  const int32_t w = t.w, h = t.h >> 1, c = t.c, n = t.s, r = t.r, flat = w - r, hy = h - r, reach = w + (w >> 1), r2 = r * r, ir = (1 << 26) / imax(1, r2 >> 8);
  if (h < 1024 || w < 512) return;
  const int32_t slope = flat * t.tip / (h >> 3);
  int32_t best = t.pin < 0 ? 1200 : 0;
  for (int32_t q = 0; q < NN; q++) {
    const int32_t dx = P[q].x - t.x, dz = P[q].z - t.z, dy = P[q].y - t.y;
    if (dy > h || dy < -h || dx > reach || dx < -reach || dz > reach || dz < -reach) continue;
    int32_t lx = (dx * c + dz * n) >> 8, lz = (dz * c - dx * n) >> 8, ly = dy;
    const int32_t wide = flat - ((((h - dy) >> 4) * slope) >> 8);  // a spire is narrower the higher
    const int32_t ax = iabs(lx) - wide, az = iabs(lz) - wide, ay = iabs(ly) - hy;
    if (ax >= r || az >= r || ay >= r) continue;
    if (ax <= 0 && ay <= 0 && az <= 0) {
      if (dy < 0 && ay + 2048 >= imax(ax, az)) ly = -h;
      else if (ax > az) lx = lx < 0 ? -wide - r : wide + r;
      else lz = lz < 0 ? -wide - r : wide + r;
    } else {
      const int32_t ex = imax(ax, 0), ey = imax(ay, 0), ez = imax(az, 0), d2 = ex * ex + ey * ey + ez * ez;
      if (d2 >= r2) continue;
      const int32_t k = RT[imin(1023, ((d2 >> 8) * ir) >> 16)];  // how far it is to go over how far it is, 1024 to one
      if (ex) {
        const int32_t e = wide + imin(r, (ex * k) >> 10);
        lx = lx < 0 ? -e : e;
      }
      if (ey) {
        const int32_t e = hy + imin(r, (ey * k) >> 10);
        ly = ly < 0 ? -e : e;
      }
      if (ez) {
        const int32_t e = wide + imin(r, (ez * k) >> 10);
        lz = lz < 0 ? -e : e;
      }
    }
    if (ly < -hy) {
      const int32_t m = imax(iabs(lx), iabs(lz));
      if (m < best) {
        best = m;
        t.pin = q;
      }
    }
    int32_t x = t.x + ((lx * c - lz * n) >> 8), z = t.z + ((lz * c + lx * n) >> 8), y = t.y + ly;
    if (HOLD[q]) {  // it goes where the thing under it goes
      x += ((Q[q].x + t.mx - ((dz * t.da) >> 9) - x) * 180) >> 8;
      y += ((Q[q].y + t.my - y) * 180) >> 8;
      z += ((Q[q].z + t.mz + ((dx * t.da) >> 9) - z) * 180) >> 8;
    }
    P[q] = {x, y, z};
    HOLD[q] = 2;
  }
}
static void table() {
  for (int32_t q = 0; q < NN; q++) {
    if (P[q].y <= YP) continue;
    const int32_t dx = P[q].x - 8192, dz = P[q].z;
    if (iabs(dx) >= RP || iabs(dz) >= RP) continue;
    const int32_t d2 = (dx * dx + dz * dz) >> 12;
    if (d2 >= (RP * RP) >> 12) continue;
    if (Q[q].y < YP + 256) {
      P[q].y = YP;
      HOLD[q] = 2;
    } else {
      const int32_t k = RT[imin(1023, (d2 << 10) / ((RP * RP) >> 12))];
      P[q].x = 8192 + ((dx * k) >> 10);
      P[q].z = (dz * k) >> 10;
    }
  }
}
static void normals() {  // which way the cloth faces, and how lit that is: the lamp is up on the left, before it
  for (int32_t j = 0, q = 0; j < N; j++)
    for (int32_t i = 0; i < N; i++, q++) {
      const Thread &a = P[i ? q - 1 : q], &b = P[i < N - 1 ? q + 1 : q], &c = P[j ? q - N : q], &d = P[j < N - 1 ? q + N : q];
      const int32_t su = i && i < N - 1 ? 1 : 2, sv = j && j < N - 1 ? 1 : 2;
      const int32_t ux = (b.x - a.x) * su, uy = (b.y - a.y) * su, uz = (b.z - a.z) * su, vx = (d.x - c.x) * sv, vy = (d.y - c.y) * sv, vz = (d.z - c.z) * sv;
      int32_t nx = (uy * vz - uz * vy) >> 10, ny = (uz * vx - ux * vz) >> 10, nz = (ux * vy - uy * vx) >> 10;
      if (iabs(nx) + iabs(ny) + iabs(nz) > 40000) {  // pulled far out of shape
        nx >>= 6;
        ny >>= 6;
        nz >>= 6;
      }
      int32_t m = (nx * nx + ny * ny + nz * nz) >> 17;
      if (m > 1023) {
        nx >>= 2;
        ny >>= 2;
        nz >>= 2;
        m >>= 4;
      }
      const int32_t k = NRM[imin(m, 1023)];
      nx = (nx * k) >> 16;
      ny = (ny * k) >> 16;
      nz = (nz * k) >> 16;
      F[q] = {nx, ny, nz};
      LIT[q] = (int16_t)clip((nx * -152 + ny * -118 + nz * 154) >> 3, -8191, 8191);
    }
}
static void tick() {
  now_++;
  const bool off = now_ >= end_;
  if (starched != k3) starch();
  stir();
  if (now_ == end_) {
    handX = how == 1 ? rnd(2) * (N - 1) : N >> 1;
    handY = how == 1 ? rnd(2) * (N - 1) : N >> 1;
    sideways = how == 1 ? (P[handY * N + handX].x < 8192 ? -90 : 90) : 0;
  }
  if (off)
    for (Thing& t : things) t.pin = -1;
  int32_t lowest = -1;
  const int32_t M = (N >> 1) * N + (N >> 1), ax = off ? 0 : (things[0].x - P[M].x) >> 5, az = off ? 0 : (things[0].z - P[M].z) >> 5;  // it finds them
  for (int32_t j = 0, q = 0; j < N; j++)
    for (int32_t i = 0; i < N; i++, q++) {
      Thread &p = P[q], &o = Q[q];
      int32_t vx = p.x - o.x, vy = p.y - o.y, vz = p.z - o.z;
      const int32_t nx = F[q].x, ny = F[q].y, nz = F[q].z, d = (vx * nx + vy * ny + vz * nz) >> 10;  // the air it has to push aside
      vx -= ((d * nx) >> 10) + (vx >> 5);
      vy -= ((d * ny) >> 8) + (vy >> 6);
      vz -= ((d * nz) >> 10) + (vz >> 5);
      if (HOLD[q]) {
        HOLD[q]--;
        vx >>= 1;
        vz >>= 1;
      }
      o.x = p.x + ax;
      o.y = p.y;
      o.z = p.z + az;
      if (off) {  // it is whipped away, and the pull runs out through the cloth from the hand
        const int32_t far = imax(iabs(i - handX), iabs(j - handY));
        HOLD[q] = 0;
        if (far < (now_ - end_ + 1) * 3) {
          vy = imax(vy - 300, -1100);
          vx = clip(vx + sideways, -600, 600);
        }
      }
      p.x = o.x + vx;
      p.y += vy + 84;
      p.z = o.z + vz;
      lowest = imax(lowest, p.y * CP + p.z * SP);
    }
  for (int32_t it = 0; it < 2; it++) {
    if (!it) {
      across<3, 16>(BEND);
      down<3 * N, 16>(BEND, 0, N, N - 3);
      if (now_ & 1) down<N + 1, 14>(PULL, 0, N - 1, N - 1);  // cornerwise, one way at a tick
      else down<N - 1, 14>(PULL, 1, N, N - 1);
    } else if (k3 > 0) {
      across<5, 17>(STIFF);
      down<5 * N, 17>(STIFF, 0, N, N - 5);
    }
    across<1, 13>(PULL);
    down<N, 13>(PULL, 0, N, N - 1);
  }
  pins();
  for (Thing& t : things) touch(t);
  table();
  normals();
  if (now_ > 40) {
    ahead();
    ahead();
  }
  if (off && (lowest < 0 || now_ > end_ + 70)) {  // the last of it has gone out at the top
    thrown();
    normals();
  }
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &cornersK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &hiddenK, 1.0f, 5.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &starchK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &hauntK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!SEEN) return;
  k1 = clip(PFMath::ifloor(cornersK * 256.0f + 0.5f), -256, 256);
  k2 = clip(PFMath::ifloor(hiddenK + 0.5f), 1, 5);
  k3 = clip(PFMath::ifloor(starchK * 256.0f + 0.5f), -256, 256);
  k4 = clip(PFMath::ifloor(hauntK * 256.0f + 0.5f), -256, 256);
  if (!started) {
    started = true;
    rs = esp_random() | 1;
    nth = rnd(120);
    next = rnd(6);
    thrown();
    normals();
    for (int32_t i = 0; i < 40; i++) tick();
  }
  acc += clip((int32_t)(dt * 1000000.0f + 0.5f), 0, 100000);
  while (acc >= TICK) {
    acc -= TICK;
    tick();
  }
}

// ---- drawing: the cloth is dotted on, close enough to leave no LED out, and every LED keeps the nearest dot: how near
// in the high bits, then which dye and how lit in the low eleven
static void patch(int32_t a, int32_t i, int32_t j) {  // four threads, and the cloth between them
  const int32_t *SY = SX + NN, *SZ = SY + NN, *AT = SZ + NN * 3, b = a + 1, c = a + N, d = c + 1, za = SZ[a], zb = SZ[b], zc = SZ[c], zd = SZ[d];
  if ((AT[a] | AT[b] | AT[c] | AT[d]) < 0) return;
  if ((SEEN[AT[a]] >> 16) > za + 150 && (SEEN[AT[b]] >> 16) > zb + 150 && (SEEN[AT[c]] >> 16) > zc + 150 && (SEEN[AT[d]] >> 16) > zd + 150) return;  // behind something
  const int32_t xa = SX[a], ya = SY[a], ux = SX[b] - xa, uy = SY[b] - ya, vx = SX[c] - xa, vy = SY[c] - ya, tx = SX[d] - SX[c], ty = SY[d] - SY[c], ex = SX[d] - SX[b], ey = SY[d] - SY[b];
  const int32_t m = (imax(iabs(ux) + iabs(uy), iabs(tx) + iabs(ty)) + 180) >> 8, n = (imax(iabs(vx) + iabs(vy), iabs(ex) + iabs(ey)) + 180) >> 8;
  if (m > 16 || n > 16 || !m || !n) return;
  const int32_t face = wadd(wmul(ux + tx, vy + ey), -wmul(uy + ty, vx + ex));
  const bool side = face < 0;
  const int32_t back = (side ? 1400 : 0) + (iabs(face) < 1500000 ? 1400 : 0);  // of two layers that lie together the lining is under, and what is seen edge on
  const int32_t *L = side ? SZ + NN * 2 : SZ + NN, im = IN[m], jn = IN[n];
  // from dot to dot along the cloth and across it: where on the panel, how near, and where on the print and how lit
  const int32_t wx = ((((tx - ux) * jn) >> 16) * im) >> 16, wy = ((((ty - uy) * jn) >> 16) * im) >> 16, mx = (ux * im) >> 16, my = (uy * im) >> 16, nx = (vx * jn) >> 16, ny = (vy * jn) >> 16;
  const int32_t zu = ((zb - za + zd - zc) * im) >> 12, zv = ((zc - za + zd - zb) * jn) >> 12, la = L[a], lb = L[b], lc = L[c], ld = L[d], luv = ((((ld - lc - lb + la) * im) >> 12) * jn) >> 16, lv = (((lc - la) * jn) >> 12) + (luv >> 1);
  const int32_t cu = (CELL * im) >> 16, cv = (CELL * jn) >> 16, du = zu * 2048, dv = zv * 2048, dw = wadd(wmul(wx, 65536), wy), dn = wadd(wmul(nx, 65536), ny);
  int32_t q = wadd(wmul(xa + ((mx + nx) >> 1), 65536), ya + ((my + ny) >> 1)), step = wadd(wmul(mx + (wx >> 1), 65536), my + (wy >> 1));
  const int32_t g0 = i * CELL + 512 + (cu >> 1);
  int32_t z = ((za * 3 + zb + zc - zd - back) * 8 + ((zu + zv) >> 1)) * 2048, lu = (((lb - la) * im) >> 12) + (luv >> 1), l = la * 16 + ((lu + lv) >> 1), v = j * CELL + 512 + (cv >> 1);
  for (int32_t k = 0; k < n; k++) {
    const uint16_t* T = side ? LINING : TEX + (v >> 10) * TX;
    const int32_t dy = du + (lu >> 4);
    int32_t p = q, y = z + (l >> 4), g = g0;
    for (int32_t e = 0; e < m; e++) {
      int32_t* o = SEEN + ((uint32_t)p >> 24) * COL + ((p >> 8) & 255);
      const int32_t t = y + T[g >> 10];
      const int32_t was = *o;
      *o = t > was ? t : was;
      p = wadd(p, step);
      y += dy;
      g += cu;
    }
    q = wadd(q, dn);
    step = wadd(step, dw);
    z += dv;
    l += lv;
    lu += luv;
    v += cv;
  }
}

static inline void put(int32_t x, int32_t y, const uint32_t* colour) {
  const uint8_t* c = (const uint8_t*)colour;  // blue first
  PFCanvas::setPixel(x, y, c[2], c[1], c[0]);
}
void draw() {
  if (!SEEN) return;
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  const int32_t f = acc * 256 / TICK;
  int32_t *SY = SX + NN, *SZ = SY + NN, *LF = SZ + NN, *LB = LF + NN, *AT = LB + NN;
  memset(SEEN, 0, (W + EX * 2) * COL * 4);
  for (int32_t x = 0; x < W; x++) memcpy(SEEN + (x + EX) * COL + EX + PED0, DEPTH + x * LOW, LOW * 4);
  int32_t left = COL * 256, right = 0, top = COL * 256, foot = 0;
  for (int32_t q = 0; q < NN; q++) {
    const Thread &p = P[q], &o = Q[q];
    const int32_t x = o.x + (((p.x - o.x) * f) >> 8), y = o.y + (((p.y - o.y) * f) >> 8), z = o.z + (((p.z - o.z) * f) >> 8), l = LIT[q];
    const int32_t a = x + EX * 256, b = ((y * CP + z * SP) >> 8) + EX * 256;
    SX[q] = a;
    SY[q] = b;
    SZ[q] = nearness(y, z);
    left = imin(left, a);
    right = imax(right, a);
    top = imin(top, b);
    foot = imax(foot, b);
    AT[q] = a < 320 || a >= (W + EX * 2) * 256 - 320 || b < 320 || b >= COL * 256 - 320 ? -1 : (a >> 8) * COL + (b >> 8);
    LF[q] = clip((l * 3 >> 6) + 74, 24, 496);
    LB[q] = clip((l * -3 >> 6) + 60, 24, 496);
  }
  // the near end of it first, and then what that hides need not be drawn
  const int32_t fj = SZ[N >> 1] > SZ[NN - (N >> 1)] ? 0 : N - 2, fi = SZ[(N >> 1) * N] > SZ[(N >> 1) * N + N - 1] ? 0 : N - 2;
  for (int32_t j = 0; j < N - 1; j++)
    for (int32_t i = 0; i < N - 1; i++) {
      const int32_t u = iabs(fi - i), v = iabs(fj - j);
      patch(v * N + u, u, v);
    }
  // the cloth is nowhere past these, and there the wall can be put straight on
  const int32_t x0 = (left >> 8) - EX - 1, x1 = (right >> 8) - EX + 2, y0 = clip((top >> 8) - EX - 1, 0, H), y1 = clip((foot >> 8) - EX + 2, y0, H);
  for (int32_t x = 0; x < W; x++) {
    const uint32_t* B = (iabs(x * 2 - 63) < now_ * 5 ? ROOM : ROOM2) + x * H;  // the last wall parts in the middle like a curtain, and the next is behind it
    const bool in = x >= x0 && x < x1;
    const int32_t *q = SEEN + (x + EX) * COL + EX, a = in ? y0 : H, b = in ? y1 : H;
    int32_t y = 0;
    for (; y < a; y++) put(x, y, B + y);
    for (; y < b; y++) {
      int32_t v = q[y] & 2047;
      if (!v) {  // a gap of one LED in the cloth is closed
        v = q[y - 1] & 2047;
        if (!v || !(q[y + 1] & 2047)) {
          v = q[y - COL] & 2047;
          if (!(q[y + COL] & 2047)) v = 0;
        }
      } else if (v >= 3 * ROW) {  // and a lining one LED wide between the cloth and the wall is the cloth's
        const int32_t l = q[y - COL] & 2047, r = q[y + COL] & 2047, u = q[y - 1] & 2047, d = q[y + 1] & 2047;
        if (!r && l && l < 3 * ROW) v = l;
        else if (!l && r && r < 3 * ROW) v = r;
        else if (!u && d && d < 3 * ROW) v = d;
        else if (!d && u && u < 3 * ROW) v = u;
      }
      put(x, y, v ? RAMP + v : B + y);
    }
    for (; y < H; y++) put(x, y, B + y);
  }
  PFCanvas::present();
}
}  // namespace OnlyTheClothKnows
