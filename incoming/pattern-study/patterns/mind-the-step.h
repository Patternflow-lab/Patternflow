// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Mind the Step
// Author:  patternflow-lab
// Lineage: original, pattern round 701; the distance to a square, cut into steps by a phase that runs outwards, each side lit as a plane of its own
// Twin:    incoming/pattern-study/patterns/mind-the-step.js (the JavaScript is the source of truth)
//
// The device's copy of Mind the Step, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integers. A tick is a sixtieth of a second and moves
// at most 28 flights, a few additions each. To draw, each row keeps the
// flights that reach it, newest first, and an LED goes down that list until
// one covers it: two additions turn the panel's axes into the flight's own and
// the larger of the two is how far out it lies. Then one multiplication gives
// the step, and one look into a table of 8192 colours (32 KB from PFMem) gives
// the light on it. Only an LED on the very rim of a flight goes on to the next
// one down and mixes the two. Dishes and fans take one more table and a few
// multiplications. The colours are worked out again only while Flights or
// Hollow is turned. The quarter of a minute the flights have been at it before
// anyone looks is run by the first update(). No libm, and nothing allocated
// after setup().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace MindTheStep {
const char* NAME = "Mind the Step";
const char* const KNOB_LABELS[4] = {"Cut", "Flights", "Hollow", "March"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = 64, H = 128;
constexpr int32_t TICK = 16667;  // microseconds, 60 ticks a second
constexpr int32_t MOST = 28;     // flights there is room for
constexpr int32_t SOFT = 1536;   // how far a flight's shadow falls, Q8 LEDs
constexpr int32_t ENDLESS = 1 << 28;
// Eight steps in the light, the same eight in the dark, and the edge of a step in the dark, in the light and full in the lamp.
static const uint32_t LIGHT[8] = {0x06606c, 0x0a8c94, 0x40d0c8, 0x0a8c94, 0x06606c, 0x044850, 0x043840, 0x044850};
static const uint32_t DARK[8] = {0x3c1880, 0x5020a0, 0x6c38c8, 0x5020a0, 0x3c1880, 0x2c1060, 0x200c4c, 0x2c1060};
static const uint32_t EDGE[3] = {0xb85c30, 0xffa868, 0xfff0cc};
// at each whole turn of Flights: how many, how far one reaches in LEDs, how deep a step is in Q8 LEDs, and the ticks from one flight to the next
static const int32_t COUNT[5] = {3, 6, 10, 14, 20}, REACH[5] = {100, 72, 54, 34, 25}, STEP[5] = {3328, 2688, 2176, 1728, 1344}, EVERY[5] = {170, 130, 100, 66, 42};
constexpr int32_t QUARTER = 1073741824, EIGHTH = 536870912;  // of a turn, 2^32 to a whole one

float cutK = 0.0f, flightsK = 2.0f, hollowK = 0.0f, marchK = 0.06f;  // where the Lab opens them

struct Flight {
  int32_t hx, hy, sy, x, y;  // where it fell, its place in the march, and where it is, Q8 LEDs
  uint32_t a, ph;            // how it is turned, and where its steps are, 65536 to a step
  int32_t spin, hand, r, size, rate, age;
};
static Flight F[MOST];  // the oldest first
struct Seen {
  int32_t c, d, lu, lv, r, far_, u, v, hand;
  uint32_t ph;
  int32_t lit[4];
};
static Seen see[MOST];           // the newest first
static uint32_t* LUT = nullptr;  // every colour there is
static int16_t SIN[257];         // Q14, Bhaskara's rational sine
static uint32_t OVER[1280];      // one over a distance in eighths of an LED, Q16
static int32_t k[4];
static int32_t n = 0, hollow_ = 9999, step_ = 0, acc = 0, next_ = 30, slot = 0, lamp = 0;
static bool begun = false;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t least(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t most(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t size_(int32_t v) { return v < 0 ? -v : v; }
// the sine of an angle in 65536ths of a turn
static inline int32_t sin16(int32_t a) {
  const int32_t i = (a >> 8) & 255;
  return SIN[i] + (((SIN[i + 1] - SIN[i]) * (a & 255)) >> 8);
}
static inline int32_t over(int32_t d) { return OVER[least(1279, d >> 5)]; }
static inline int32_t along(const int32_t* T, int32_t v) {
  const int32_t i = least(3, v >> 8);
  return T[i] + (((T[i + 1] - T[i]) * (v - i * 256)) >> 8);
}
static inline int32_t mid(int32_t a, int32_t b, int32_t q) { return a + (((b - a) * q) >> 8); }
// q of 32 parts of the colour b in the colour a
static inline uint32_t blend(uint32_t a, uint32_t b, uint32_t q) {
  const uint32_t rb = ((a & 0xff00ff) * (32 - q) + (b & 0xff00ff) * q) >> 5, g = ((a & 0xff00) * (32 - q) + (b & 0xff00) * q) >> 5;
  return (rb & 0xff00ff) | (g & 0xff00);
}

// Every colour there is: which of the eight steps, how squarely its side faces the lamp in 32nds, and how far across the step from its edge in 32nds.
static void paint(int32_t hollow, int32_t step) {
  hollow_ = hollow, step_ = step;
  const int32_t solid = hollow < 0 ? -hollow : 0, slab = 256 - (hollow > 0 ? (hollow * 244) >> 8 : 0);
  const int32_t line = 59000 / step;  // half the edge, which is close to two LEDs wide, in 256ths of the step
  int32_t edge[32], sink[32], ahead[32];
  for (int32_t f = 0; f < 32; f++) {
    const int32_t at = f * 8 + 4, off = most(0, size_(at - line) - line);
    edge[f] = (most(0, 256 - off * 10) * (256 - solid)) >> 8, sink[f] = 290 - ((at * 150) >> 8), ahead[f] = (at * solid) >> 8;
  }
  for (int32_t l = 0; l < 32; l++) {
    const int32_t lit = (l * 264) >> 5, hot = (lit * lit) >> 8, bright = 80 + ((lit * 190) >> 8);
    const int32_t dim = ((150 + (solid >> 2) + ((lit * (170 + (solid >> 1))) >> 8)) * slab) >> 8;
    int32_t rim[3];
    for (int32_t s = 0; s < 3; s++) {
      const int32_t q = s * 8;
      rim[s] = (mid(mid((EDGE[0] >> q) & 255, (EDGE[1] >> q) & 255, lit), (EDGE[2] >> q) & 255, hot) * bright) >> 8;
    }
    for (int32_t t = 0; t < 8; t++) {
      const int32_t w = (t + 1) & 7;
      uint32_t* const out = LUT + ((t << 10) | (l << 5));
      for (int32_t f = 0; f < 32; f++) out[f] = 0;
      for (int32_t s = 0; s < 3; s++) {
        const int32_t q = s * 8, d0 = (DARK[t] >> q) & 255, d1 = (DARK[w] >> q) & 255, l0 = (LIGHT[t] >> q) & 255, l1 = (LIGHT[w] >> q) & 255;
        for (int32_t f = 0; f < 32; f++) {
          const int32_t a = (((mid(mid(d0, d1, ahead[f]), mid(l0, l1, ahead[f]), lit) * dim) >> 8) * sink[f]) >> 8;
          out[f] |= (uint32_t)clip(mid(a, rim[s], edge[f]), 0, 255) << q;
        }
      }
    }
  }
}

// how far the flights have fallen in for the march, and how far they stand upright, of 256
static int32_t fallen() {
  const int32_t v = clip((k[3] >> 8) - 20, 0, 236);
  return v + ((v * 22) >> 8);
}
static int32_t upright() {
  const int32_t v = clip(-20 - (k[0] >> 8), 0, 236);
  return most(fallen(), v + ((v * 22) >> 8));
}
static void shift() {
  n--;
  for (int32_t i = 0; i < n; i++) F[i] = F[i + 1];
}
// A new flight, in the one of six places furthest from the last three; or in the middle, and large.
static void begin(bool great) {
  int32_t hx = 0, hy = 0, best = -1;
  for (int32_t i = 0; i < 6; i++) {
    const uint32_t h = esp_random();
    const int32_t x = 512 + (int32_t)(((h & 0xffff) * 15) >> 6), y = 1024 + (int32_t)(((h >> 16) * 15) >> 5);
    int32_t d = 1 << 30;
    for (int32_t j = most(0, n - 3); j < n; j++) d = least(d, size_(F[j].hx - x) + size_(F[j].hy - y));
    if (d > best) best = d, hx = x, hy = y;
  }
  const uint32_t h = esp_random(), g = esp_random();
  const int32_t line = fallen();
  if (great) hx = 8192, hy = 16384;
  if (n == MOST) shift();
  slot = (slot + 1) % 6;
  Flight& f = F[n++];
  f.hx = hx, f.hy = hy, f.sy = slot * 6656 - 256;
  f.x = hx + (((8192 - hx) * line) >> 8), f.y = hy + (((f.sy - hy) * line) >> 8);
  f.a = h, f.spin = (h & 1 ? 1 : -1) * (700000 + (int32_t)((h >> 8) & 0xffff) * 14), f.hand = h & 2 ? 1 : -1;
  f.r = 0, f.size = great ? 900 : 180 + (int32_t)(((g & 255) * 150) >> 8), f.ph = g, f.rate = 640 + (int32_t)((g >> 8) & 383), f.age = 0;
}
static void tick(const int32_t* want) {
  for (int32_t i = 0; i < 4; i++) k[i] += (want[i] - k[i]) >> 3;
  const int32_t k1 = k[0] >> 8, k2 = (k[1] + 128) >> 8, count = along(COUNT, k2), line = fallen(), square = upright();
  const uint32_t way = line > 0 ? EIGHTH : 0;
  const int32_t reach = (along(REACH, k2) * (256 - ((k1 * (k1 > 0 ? 80 : 50)) >> 8))) >> 2;  // dishes are smaller, and the maze is larger
  lamp = (lamp + 1) & 4095;
  if (n < count) next_ = least(next_, 10);
  if (--next_ <= 0) begin(false), next_ = along(EVERY, k2);
  for (int32_t i = 0; i < n; i++) {
    Flight& f = F[i];
    const int32_t full = (reach * f.size) >> 6, off = (int32_t)((f.a + EIGHTH - way) & (QUARTER - 1)) - EIGHTH;  // from the nearest quarter turn
    f.a += (uint32_t)((f.spin >> 8) * (256 - square) - (off >> 12) * square);
    f.x += (f.hx + (((8192 - f.hx) * line) >> 8) - f.x) >> 3, f.y += (f.hy + (((f.sy - f.hy) * line) >> 8) - f.y) >> 3;
    f.ph -= (uint32_t)(f.rate + most(0, 90 - f.age) * 24);
    if (f.age < 90) f.age++;
    if (i == 1 && n > count) f.r += 1200;  // the oldest but one runs out under all the others and becomes the floor
    else f.r += (((full - f.r) * 9) >> 8) + (full > f.r ? 20 : 0);
  }
  if (n > count && n > 1 && F[1].r > 46000) shift();
}

void setup() {
  if (!LUT) LUT = (uint32_t*)PFMem::alloc(8192 * sizeof(uint32_t));
  for (int32_t i = 0; i <= 128; i++) {
    const int32_t v = i * (128 - i), q = v * 65536 / (20480 - v);
    SIN[i] = q;
    SIN[i + 128] = -q;
  }
  for (int32_t i = 0; i < 1280; i++) OVER[i] = 65536 / (i + 1);
  n = 0, begun = false;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &cutK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &flightsK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &hollowK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &marchK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!LUT) return;
  const int32_t want[4] = {
    clip(PFMath::ifloor(cutK * 256.0f + 0.5f), -256, 256) * 256,
    clip(PFMath::ifloor(flightsK * 256.0f + 0.5f), 0, 1024) * 256,
    clip(PFMath::ifloor(hollowK * 256.0f + 0.5f), -256, 256) * 256,
    clip(PFMath::ifloor(marchK * 256.0f + 0.5f), -256, 256) * 256,
  };
  if (!begun) {
    begun = true;
    for (int32_t i = 0; i < 4; i++) k[i] = want[i];
    n = acc = slot = lamp = step_ = 0, hollow_ = 9999, next_ = 30;
    for (int32_t i = 0; i < 900; i++) tick(want);  // a quarter of a minute before anyone looks
  }
  if (input.btnPressed[0]) begin(true), next_ = 100;
  acc += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  while (acc >= TICK) acc -= TICK, tick(want);
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!begun) {
    PFCanvas::present();
    return;
  }
  const int32_t cut = (k[0] + 128) >> 8, round = most(0, cut), hollow = (k[2] + 128) >> 8, march = (k[3] + 128) >> 8, step = along(STEP, (k[1] + 128) >> 8);
  if (hollow != hollow_ || step != step_) paint(hollow, step);
  // the fan: how many edges go out through each side, and how much of the steps still runs round
  const int32_t fan = march < -20 ? -20 - march : 0, arms = fan ? 1 + (fan > 85 ? 1 : 0) + (fan > 170 ? 1 : 0) : 0;
  const int32_t per = (256 * most(0, 256 - ((fan * 280) >> 8)) * 256) / step;
  // the lamp hangs to the upper left and swings
  const int32_t la = 45056 + (sin16(lamp << 4) >> 2), lx = sin16(la + 16384), ly = sin16(la);
  // Cut also slides the steps along, three quarters of one to each side.
  for (int32_t i = 0; i < n; i++) {
    const Flight& f = F[n - 1 - i];
    Seen& q = see[i];
    const int32_t a = f.a >> 16;
    q.c = sin16(a + 16384), q.d = sin16(a), q.lu = (lx * q.c + ly * q.d) >> 14, q.lv = (ly * q.c - lx * q.d) >> 14;
    const int32_t face[4] = {-q.lv, q.lu, q.lv, -q.lu};  // how squarely its top, right, bottom and left sides face the lamp
    for (int32_t j = 0; j < 4; j++) q.lit[j] = clip((face[j] * 15 + 294912) >> 11, 0, 255);
    const bool floor = i == n - 1;  // the oldest is the floor and has no end
    q.ph = f.ph + (uint32_t)(cut * 192), q.hand = f.hand, q.r = floor ? ENDLESS : f.r, q.far_ = floor ? ENDLESS : f.r + (f.r >> 1) + SOFT;
  }
  const Seen* row[MOST];
  for (int32_t y = 0; y < H; y++) {
    int32_t m = 0;
    for (int32_t i = 0; i < n; i++) {
      const Flight& f = F[n - 1 - i];
      Seen& q = see[i];
      const int32_t dx = 128 - f.x, dy = y * 256 + 128 - f.y;
      if (size_(dy) > q.far_) continue;
      q.u = (dx * q.c + dy * q.d) >> 6, q.v = (dy * q.c - dx * q.d) >> 6;
      row[m++] = &q;
    }
    for (int32_t x = 0; x < W; x++) {
      int32_t r = 0, g = 0, b = 0, left = 256, shade = 256;
      for (int32_t j = 0; j < m; j++) {
        const Seen& q = *row[j];
        const int32_t u = (q.u + x * 4 * q.c) >> 8, v = (q.v - x * 4 * q.d) >> 8, au = size_(u), av = size_(v), wide = most(au, av);
        int32_t d = wide;  // how far out, to a square's side
        if (round) {
          const int32_t t = (least(au, av) * over(wide)) >> 13;  // to a circle it is longer by the slope, Q8
          d += ((((wide * t) >> 8) * (10 + ((96 * t) >> 8)) >> 8) * round) >> 8;
        }
        const int32_t in = q.r - d;
        if (in <= -SOFT) continue;
        const int32_t side = au > av ? (u > 0 ? 1 : 3) : v > 0 ? 2 : 0;
        int32_t lit = q.lit[side];
        if (in <= 0) {
          shade = least(shade, 256 - (((SOFT + in) * (220 - (lit >> 1)) * 43) >> 16));
          continue;
        }
        if (round) lit += ((clip((((u * q.lu + v * q.lv) >> 12) * over(d) >> 16) + 140, 0, 255) - lit) * round) >> 8;
        uint32_t p = ((uint32_t)(d * per) >> 8) + q.ph;
        if (arms) p += (uint32_t)(clip((((side == 0 ? u : side == 1 ? v : side == 2 ? -u : -v) * over(wide)) >> 6) + 32768, 0, 65535) * arms * q.hand);
        const uint32_t face = (((p >> 16) & 7) << 10) | ((uint32_t)(lit >> 3) << 5);
        uint32_t dye = LUT[face | ((p >> 11) & 31)];
        if (in < 640) dye = in < 384 ? LUT[face] : blend(dye, LUT[face], (640 - in) >> 3);  // a flight ends in an edge too
        const int32_t w = least(in, left), z = (w * shade) >> 8;
        r += ((int32_t)(dye >> 16) * z) >> 8, g += ((int32_t)((dye >> 8) & 255) * z) >> 8, b += ((int32_t)(dye & 255) * z) >> 8;
        left -= w, shade = 256;
        if (left <= 0) break;
      }
      PFCanvas::setPixel(x, y, r, g, b);
    }
  }
  PFCanvas::present();
}
}  // namespace MindTheStep
