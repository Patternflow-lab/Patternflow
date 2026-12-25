// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Widdershins
// Author:  patternflow-lab
// Lineage: original, pattern round 696; the phase of a product of poles and zeros in the complex plane, wound by its own logarithm, with the arms cut into petals along the logarithm
// Twin:    incoming/pattern-study/patterns/widdershins.js (the JavaScript is the source of truth)
//
// The device's copy of Widdershins, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integers. The phase is worked out at every second LED
// each way, 2145 nodes: the arrows from a node to the whirlpools are multiplied
// as complex numbers, and one angle and two logarithms are looked up for what
// comes out. Two whirlpools need one product. At K1 max there are eight, and
// their products are followed along a row, and from row to row, by adding
// differences, sixteen additions of 64 bits a node. The four LEDs of a node
// read their phase and their place along the arm as averages of the nodes round
// them, find the arm in a table of 512 that is made each frame, their light in
// a picture of one petal, 64 by 64, and their colour in one of 192: about
// twenty operations. Four that are all dark are not drawn. The petal is mixed
// anew only while Cut turns, 4096 cells. A heart is eighty LEDs at most.
// setup() takes 21 KB from PFMem for the logarithms and the three pictures.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace Widdershins {
const char* NAME = "Widdershins";
const char* const KNOB_LABELS[4] = {"Poles", "Wind", "Cut", "Arms"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t NX = 33, NY = 65, NODES = NX * NY;  // the phase is worked out at every second LED and read between
constexpr int32_t TICK = 16667;                       // microseconds, 60 ticks a second
constexpr int32_t MOST = 8;                           // whirlpools
constexpr int32_t MIDX = 504, MIDY = 1016;            // the middle of the panel, 16ths of an LED
constexpr int32_t CLOCKS = 12;
constexpr int32_t SLOTS = 512;
constexpr int32_t CELLS = 4096;  // a piece of an arm, 64 along and 64 across
// how fast each clock runs, 2^32 to a turn
static const uint32_t RATE[CLOCKS] = {1000000, 700000, 1710000, 2230000, 1370000, 3570000, 910000, 2470000, 2890000, 1930000, 1490000, 610000};
static const uint32_t PAINT[4][5] = {
    {0x000000, 0x5a1838, 0xd8607c, 0xf8c0b0, 0xfff0e0},
    {0x000000, 0x0c3c34, 0x3c9c80, 0xa8e0c0, 0xf4fff0},
    {0x000000, 0x40185c, 0xa858b8, 0xe8acdc, 0xfff0f8},
    {0x000000, 0x5c2c08, 0xd88820, 0xfcd070, 0xfff4d0},  // the heart of a flower
};

float polesK = 0.0f, windK = 2.0f, cutK = 0.0f, armsK = 0.06f;  // where the Lab opens them

static int16_t SIN[1025];             // Q14, Bhaskara's rational sine
static uint16_t ATAN[1025];           // the angle whose tangent is i / 1024, 65536ths of a turn
static int32_t LOG_[1025];            // half the logarithm of 1 + i / 1024, Q8, in the unit that makes a turn of angle and a turn of logarithm the same length
static uint16_t OVER[1024];           // one over 1024 + i
static uint16_t PER[1440];            // one over a slope
static uint8_t SHELL[64];             // how light an uncut arm is across itself
static uint8_t *PETAL = nullptr, *PEBBLE = nullptr;  // and a petal, and a pebble
static uint32_t COL[256];

static int16_t TH[NODES];  // the angle and the logarithm the whirlpools add up to at each node
static int32_t* LN = nullptr;
// for each 512th of a turn of the phase: its paint, and where in its arm it is, across and along
struct Slot {
  int16_t along;
  uint8_t across, hue;
};
static Slot SLOT[SLOTS];
static uint8_t* CELL = nullptr;  // the piece Cut asks for, and which Cut that was
static int32_t cut = 999;
static uint32_t ph[CLOCKS], turn_ = 0;
static int32_t k_[4], want[5], px[MOST], py[MOST];
static int32_t pools = 2, arms = 1536, run_ = 0, kick = 0, kv = 0, acc = 0;
static bool fresh = true;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t iabs(int32_t v) { return v < 0 ? -v : v; }
// the sine and cosine of an angle in 65536ths of a turn
static inline int32_t sin16(int32_t a) {
  const int32_t i = (a >> 6) & 1023;
  return SIN[i] + (((SIN[i + 1] - SIN[i]) * (a & 63)) >> 6);
}
static inline int32_t cos16(int32_t a) { return sin16(a + 16384); }
static inline int32_t at16(int32_t i) { return (int32_t)(ph[i] >> 16); }
static int32_t swing(int32_t i, int32_t by) { return (sin16(at16(i)) * by) >> 14; }
// the root of n, bit by bit
static int32_t root(uint32_t n) {
  uint32_t r = 0;
  for (uint32_t b = 32768; b; b >>= 1)
    if ((r + b) * (r + b) <= n) r += b;
  return (int32_t)r;
}

void setup() {
  if (!LN) LN = (int32_t*)PFMem::alloc(NODES * sizeof(int32_t));
  if (!CELL) CELL = (uint8_t*)PFMem::alloc(CELLS * 3);
  PETAL = CELL + CELLS, PEBBLE = PETAL + CELLS;
  for (int32_t i = 0; i <= 512; i++) {
    const int32_t v = i * (512 - i), q = (int32_t)(((int64_t)v * 262144) / (1310720 - 4 * v));
    SIN[i] = q, SIN[i + 512] = -q;
  }
  for (int32_t i = 0, v = 2048; i <= 1024; i++) {
    ATAN[i] = v >> 12;
    v += (int32_t)(((int64_t)41722 * 4194304) / (4194304 + (2 * i + 1) * (2 * i + 1)));
  }
  LOG_[0] = 0;
  for (int32_t i = 0; i < 1024; i++) LOG_[i + 1] = LOG_[i] + 2670177 / (2049 + 2 * i), OVER[i] = 33554432 / (1024 + i);
  for (int32_t i = 0; i < 1440; i++) PER[i] = 524288 / (32 * i + 16);
  for (int32_t j = 0; j < 64; j++) {
    const int32_t f = j * 4 + 2, v = f - 128, o = imax(0, f - 80);
    SHELL[j] = (((o * (175 + o) * 255) / 61250) * clip((255 - f) * 20, 0, 255)) >> 8;
    const int32_t dome = clip(((root(imax(0, 15876 - v * v)) * 22) >> 4) - 40, 0, 128);  // an arm is round across
    for (int32_t i = 0; i < 64; i++) {
      const int32_t u = i * 4 + 2, r = (u + ((((v * v) >> 7) * 20) >> 4)) & 255;  // along a petal, whose tip is an arc
      PETAL[i * 64 + j] = ((r > 236 ? (255 - r) * 13 : (imax(0, r - 60) * 255) / 176) * dome) >> 7;
      const int32_t d = (u - 128) * (u - 128) + v * v, high = clip(((root(imax(0, 14400 - d) * 4) * 3) >> 2) + ((f + u - 228) >> 1), 30, 255);
      PEBBLE[i * 64 + j] = (high * clip((112 - root(d)) * 20, 0, 255)) >> 8;
    }
  }
  // what a panel would not show is left out
  for (int32_t i = 0; i < 256; i++) {
    const uint32_t* P = PAINT[i >> 6];
    const int32_t l = i & 63, k = imin(3, l >> 4), f = l - 16 * k;
    uint32_t c = 0;
    int32_t most = 0;
    for (int32_t s = 16; s >= 0; s -= 8) {
      const int32_t a = (P[k] >> s) & 255, b = (P[k + 1] >> s) & 255, v = a + (((b - a) * f) >> 4);
      c |= (uint32_t)v << s;
      most = imax(most, v);
    }
    COL[i] = most < 20 ? 0 : c;
  }
  for (int32_t i = 0; i < CLOCKS; i++) ph[i] = esp_random();
  turn_ = esp_random();
  ph[1] = 1073741824u + (ph[1] >> 4) + (ph[1] & 1u) * 2147483648u;  // it opens wound up, one way or the other
  run_ = kick = kv = acc = 0, cut = 999;
  fresh = true;
}

static void step() {
  for (int32_t i = 0; i < CLOCKS; i++) ph[i] += RATE[i];
  for (int32_t i = 0; i < 4; i++) k_[i] += (want[i] - k_[i]) >> 3;
  arms += (want[4] - arms) >> 3;
  if (iabs(want[4] - arms) < 8) arms = want[4];
  turn_ += 500000u;
  run_ = (run_ + 110) & 0xffffff;
  kv -= (kick >> 8) + (kv >> 5);
  kick += kv;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &polesK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &windK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &cutK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &armsK, -1.0f, 1.0f, 2.0f / 48.0f);
  const int32_t k1 = clip(PFMath::ifloor(polesK * 256.0f), -256, 256), k4 = clip(PFMath::ifloor(armsK * 256.0f), -256, 256);
  want[0] = k1 * 256;
  want[1] = clip(PFMath::ifloor(windK * 256.0f), 0, 1024) * 256;
  want[2] = clip(PFMath::ifloor(cutK * 256.0f), -256, 256) * 256;
  want[3] = k4 * 256;
  want[4] = imax(512, ((k4 < 0 ? 1536 + k4 * 4 : 1536 + k4 * 8) - imax(0, k1) + 128) & -256);
  if (fresh) {
    for (int32_t i = 0; i < 4; i++) k_[i] = want[i];
    arms = want[4];
  }
  fresh = false;
  if (input.btnPressed[0]) kv = clip(kv + (kick + kv >= 0 ? 26000 : -26000), -52000, 52000);
  acc += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  while (acc >= TICK) acc -= TICK, step();
}

// Where the whirlpools stand. Two circle each other, slowly while they stand one over the other and fast while they lie side by side. Turned down, they part until both are out of sight. Turned up, three pairs
// more are born, each in one point, where its two undo each other, and all eight walk to their places.
static void place(int32_t k1) {
  const int32_t o0 = at16(0) + swing(2, 4500), o = o0 + ((sin16(o0 * 2) * 4600) >> 14), far_ = k1 < 0 ? (((k1 * k1) >> 8) * 2900) >> 8 : 0, most = (far_ * 3) >> 2;
  const int32_t rx = 360 + swing(3, 60), ry = 630 + swing(4, 130), mx = MIDX + swing(5, 60), my = MIDY + swing(6, 150);
  px[0] = mx + ((cos16(o) * (rx + far_)) >> 14);
  py[0] = my + ((sin16(o) * (ry + far_)) >> 14);
  px[1] = mx - ((cos16(o) * (rx + most)) >> 14);
  py[1] = my - ((sin16(o) * (ry + most)) >> 14);
  pools = 2;
  if (k1 <= 0) return;
  const int32_t e = (k1 * k1 * (768 - 2 * k1)) >> 16;
  for (int32_t r = 0, i = 2; r < 4; r++) {
    const int32_t y = MIDY - 768 + r * 512, left = r & 1;  // which of the row stands on the left
    for (int32_t c = 0; c < 2; c++) {
      const int32_t g = r == 1 ? c : i++, a = at16(7) + r * 14000 + c * 30000;
      const int32_t tx = MIDX + (c == left ? -256 : 256) + ((sin16(a) * 64) >> 14), ty = y + ((cos16(a) * 80) >> 14);
      const int32_t bx = r == 1 ? px[c] : MIDX, by = r == 1 ? py[c] : y;
      px[g] = bx + (((tx - bx) * e) >> 8);
      py[g] = by + (((ty - by) * e) >> 8);
    }
  }
  pools = 8;
}

// What a row of nodes needs: the product of the arrows from a node to four whirlpools is a polynomial, so along a row it is known from
// its first five values, and each next one is four additions. The rows follow one another the same way. The numbers are whole and
// stay under 2^47.
static void lead(int32_t w0, int32_t Y, int64_t* re, int64_t* im) {
  for (int32_t i = 0; i < 5; i++) {
    // the first two fit in 32 bits
    const int32_t ax = i * 32 - px[w0], ay = Y - py[w0], bx = i * 32 - px[w0 + 2], by = Y - py[w0 + 2];
    int64_t x = ax * bx - ay * by, y = ax * by + ay * bx;
    for (int32_t w = w0 + 4; w < MOST; w += 2) {
      const int32_t dx = i * 32 - px[w], dy = Y - py[w];
      const int64_t t = x * dx - y * dy;
      y = x * dy + y * dx, x = t;
    }
    re[i] = x, im[i] = y;
  }
  for (int32_t d = 1; d < 5; d++)
    for (int32_t i = 4; i >= d; i--) re[i] -= re[i - 1], im[i] -= im[i - 1];
}
// the next node's product
static inline void next(int64_t* v) { v[0] += v[1], v[1] += v[2], v[2] += v[3], v[3] += v[4]; }
// how far a number of up to 48 bits moves down to have fourteen
static inline int32_t down(int64_t x, int64_t y) {
  const int64_t a = x < 0 ? -x : x, b = y < 0 ? -y : y;
  return 50 - __builtin_clzll((uint64_t)(a | b | 1));
}
static inline int32_t shift(int64_t v, int32_t c) { return c >= 0 ? (int32_t)(v >> c) : (int32_t)v * (1 << -c); }

// The angle and the logarithm at a node. The arrows from it back to the whirlpools have been multiplied as complex numbers, the even ones
// into a and the odd ones into b, eight of them brought down to fourteen bits; the angle and the logarithm are those of a / b.
static inline void node(int32_t n, int32_t ax, int32_t ay, int32_t bx, int32_t by, int32_t e) {
  const int32_t x0 = ax * bx + ay * by, y0 = ay * bx - ax * by, z = __builtin_clz((uint32_t)(iabs(x0) | iabs(y0) | 1)) - 2;
  const int32_t u = (iabs(x0) << z) >> 9, v = (iabs(y0) << z) >> 9;
  const bool flat = u >= v;
  const int32_t big = flat ? u : v, small = flat ? v : u;  // big has twenty-one bits
  int32_t a = ATAN[((small >> 5) * OVER[(big >> 10) & 1023]) >> 20];
  a = flat ? a : 16384 - a;
  a = x0 < 0 ? 32768 - a : a;
  const uint32_t p = ax * ax + ay * ay + 1, q = bx * bx + by * by + 1;
  const int32_t g = __builtin_clz(p), h = __builtin_clz(q);
  TH[n] = y0 < 0 ? -a : a;
  LN[n] = ((e + h - g) * LOG_[1024] + LOG_[((p << g) >> 21) & 1023] - LOG_[((q << h) >> 21) & 1023]) >> 8;
}
static void layTwo() {
  for (int32_t Y = 0, n = 0; Y < NY * 32; Y += 32)
    for (int32_t X = 0; X < NX * 32; X += 32, n++) node(n, X - px[0], Y - py[0], X - px[1], Y - py[1], 0);
}
static void layMany() {
  int64_t row[5][20], v[20];  // the five differences along a row, of the two parts of a and of b
  for (int32_t r = 0; r < 5; r++) lead(0, r * 32, row[r], row[r] + 5), lead(1, r * 32, row[r] + 10, row[r] + 15);
  for (int32_t d = 1; d < 5; d++)
    for (int32_t r = 4; r >= d; r--)
      for (int32_t i = 0; i < 20; i++) row[r][i] -= row[r - 1][i];
  for (int32_t j = 0, n = 0; j < NY; j++) {
    for (int32_t i = 0; i < 20; i++) v[i] = row[0][i];
    for (int32_t i = 0; i < NX; i++, n++) {
      const int32_t c = down(v[0], v[5]), d = down(v[10], v[15]);
      node(n, shift(v[0], c), shift(v[5], c), shift(v[10], d), shift(v[15], d), (c - d) * 2);
      next(v), next(v + 5), next(v + 10), next(v + 15);
    }
    for (int32_t r = 0; r < 4; r++)
      for (int32_t i = 0; i < 20; i++) row[r][i] += row[r + 1][i];
  }
}

// Once round the phase, cut into arms. They swell and shrink a little, each in its own time, and one that is on its way in or out is a sliver.
static int32_t width(int32_t j, int32_t n) {
  const int32_t w = 256 + ((sin16(at16(8) + j * 25000) * 80) >> 14);
  return j == n - 1 ? (w * (arms - j * 256)) >> 8 : w;
}
static void wrap(int32_t wind) {
  const int32_t n = (arms + 255) >> 8, run = run_ >> 8;
  int32_t all = 0;
  for (int32_t j = 0; j < n; j++) all += width(j, n);
  for (int32_t j = 0, i = 0, sum = 0, from = 0; j < n; j++) {
    sum += width(j, n);
    const int32_t to = (sum * 65536) / all, inv = 16777216 / imax(1, to - from), hue = j == n - 1 && j % 3 == 0 ? 1 : j % 3;
    for (; i * 128 < to; i++) {
      const int32_t f = ((i * 128 - from) * inv) >> 16;
      SLOT[i] = {(int16_t)(((f * wind) >> 10) + j * 128 - run), (uint8_t)(f >> 2), (uint8_t)(hue * 64)};
    }
    from = to;
  }
}

// the piece an arm is cut into: a petal, on its way to being uncut or a pebble
static void carve(int32_t k3) {
  if (cut == k3) return;
  cut = k3;
  const int32_t t = iabs(k3);
  for (int32_t i = 0; i < CELLS; i++) CELL[i] = PETAL[i] + ((((k3 < 0 ? SHELL[i & 63] : PEBBLE[i]) - PETAL[i]) * t) >> 8);
}

static inline uint32_t led(int32_t phase, int32_t l, int32_t lit) {
  const Slot& s = SLOT[(phase & 65535) >> 7];
  return COL[s.hue + ((CELL[(((l + s.along) & 252) << 4) | s.across] * lit) >> 10)];
}
static inline void put(int32_t x, int32_t y, uint32_t c) { PFCanvas::setPixel(x, y, c >> 16, (c >> 8) & 255, c & 255); }
static void paint() {
  const int32_t wide = 16777216 / arms;
  for (int32_t j = 0; j < NY - 1; j++) {
    const int16_t* t = TH + j * NX;
    const int32_t* n = LN + j * NX;
    for (int32_t i = 0; i < NX - 1; i++, t++, n++) {
      const int32_t a = *t, dx = (int16_t)(t[1] - a), dy = (int16_t)(t[NX] - a);
      const int32_t ax = iabs(dx), ay = iabs(dy), slope = ax > ay ? ax + ((3 * ay) >> 3) : ay + ((3 * ax) >> 3);
      const int32_t lit = clip((((wide * PER[slope >> 5]) >> 14) - 28) * 8, 0, 256);  // by how wide an arm is here, 16ths of an LED: down the whirlpool it goes dark
      if (!lit) continue;
      const int32_t dd = (int16_t)(t[NX + 1] - a), l = *n;
      const uint32_t c0 = led(a, l, lit), c1 = led(a + (dx >> 1), (l + n[1]) >> 1, lit), c2 = led(a + (dy >> 1), (l + n[NX]) >> 1, lit);
      const uint32_t c3 = led(a + ((dx + dy + dd) >> 2), (l + n[1] + n[NX] + n[NX + 1]) >> 2, lit);
      if (!(c0 | c1 | c2 | c3)) continue;  // nothing here a panel would show
      const int32_t x = i * 2, y = j * 2;
      put(x, y, c0), put(x + 1, y, c1), put(x, y + 1, c2), put(x + 1, y + 1, c3);
    }
  }
}

// In the eye of each whirlpool, where the petals are too small for the panel, sits a round golden heart with a dark LED round it. It
// is as wide as the hole where an arm is too thin to draw, up to 4.5 LEDs. Wound tighter than that it closes, and leaves the hole dark.
// Two that are just born have none until they have parted.
static void hearts(int32_t wind) {
  const int32_t wound = root(1048576 + wind * wind), hole = (((((arms * wound) >> 10) * 44) >> 8) * 10430) >> 16, full = imin(imin(hole, 72), 130 - hole);
  for (int32_t w = 0; w < pools; w++) {
    int32_t r = full;
    for (int32_t v = 0; v < pools; v++)
      if (v != w) r = imin(r, (imax(iabs(px[v] - px[w]), iabs(py[v] - py[w])) * 6) >> 4);
    if (r < 13) continue;
    const int32_t glow = imin(256, (r - 12) * 16), inv = 16777216 / (r * r), R = r + 14, x1 = imin(FRAME_W - 1, (px[w] + R) >> 4), y1 = imin(FRAME_H - 1, (py[w] + R) >> 4);
    for (int32_t y = imax(0, (py[w] - R + 15) >> 4); y <= y1; y++)
      for (int32_t x = imax(0, (px[w] - R + 15) >> 4); x <= x1; x++) {
        const int32_t dx = x * 16 - px[w], dy = y * 16 - py[w], d = dx * dx + dy * dy;
        if (d > R * R) continue;
        const int32_t t = (d * inv) >> 16;
        put(x, y, t > 255 ? 0 : COL[192 + ((((((256 - t) * 7) >> 5) + 5) * glow) >> 8)]);  // light in the middle, dark at the rim
      }
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  const int32_t k1 = (k_[0] + 128) >> 8, k2 = (k_[1] + 128) >> 8, k3 = (k_[2] + 128) >> 8;
  place(k1);
  if (pools == 2) layTwo();
  else layMany();
  // how far the arms are wound, Q10: it swings from one hand to the other, and holds still only when wound tight
  const int32_t base = k2 < 512 ? (k2 * 1230) >> 9 : 1230 + (((k2 - 512) * 2050) >> 9), hold = clip(k2 - 512, 0, 512);
  int32_t sway = clip((sin16(at16(1) + swing(9, 6000)) * 3) >> 1, -16384, 16384);
  sway += ((14500 + swing(9, 1800) - sway) * hold) >> 9;
  const int32_t wind = clip(((base * sway) >> 14) + (kick >> 6), -9000, 9000);
  wrap(wind);
  // the lanes the arms straighten into, phase to an LED
  const int32_t lane = k1 < 0 ? -k1 : 0, la = 7000 + swing(10, 5000), lx = (cos16(la) * lane * 4) >> 14, ly = (sin16(la) * lane * 4) >> 14;
  const int32_t turn = (int32_t)(turn_ >> 16);
  // and how far along its arm a node is, 256 to a piece
  const int32_t beads = (arms * (1024 + (imin(12000000, wind * wind) >> 10))) >> 12;
  for (int32_t j = 0, n = 0; j < NY; j++) {
    int32_t at = turn - 32 * lx + (j * 2 - 64) * ly;
    for (int32_t i = 0; i < NX; i++, n++, at += 2 * lx) {
      const int32_t l = clip(LN[n], -200000, 200000);
      TH[n] += at - ((l * wind) >> 10);
      LN[n] = ((l >> 2) * beads) >> 12;
    }
  }
  carve(k3);
  paint();
  hearts(wind);
  PFCanvas::present();
}
}  // namespace Widdershins
