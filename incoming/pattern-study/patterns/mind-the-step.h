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
// at most 28 flights, a few additions each. To draw, each row takes the
// flights newest first and keeps the stretches of it that nothing covers yet,
// so an LED under a flight is never looked at again, and the row ends when no
// stretch is left. On one side of a square how far out an LED lies grows by
// the same amount from LED to LED: one addition, one multiplication for the
// step, and one look into a table of 8192 colours (32 KB from PFMem). Only an
// LED on the rim of a flight or in its shadow is worked out twice and mixed.
// Dishes take two more tables and three multiplications, and their rows come
// from a table of chords. The colours are worked out again only while Flights
// or Hollow is turned. The quarter of a minute the flights have been at it
// before anyone looks is run by the first update(). No libm, and nothing
// allocated after setup().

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
constexpr int32_t ENDLESS = 1 << 28;
// Eight steps in the light, the same eight in the dark, and the edge of a step in the dark, in the light and full in the lamp.
static const uint32_t LIGHT[8] = {0x06606c, 0x0a8c94, 0x40d0c8, 0x0a8c94, 0x06606c, 0x044850, 0x043840, 0x044850};
static const uint32_t DARK[8] = {0x5c1c90, 0x7828b0, 0x9c44d0, 0x7828b0, 0x5c1c90, 0x481474, 0x380e60, 0x481474};
static const uint32_t EDGE[3] = {0xe87038, 0xffa860, 0xfff0cc};
// at each whole turn of Flights: how many, how far one reaches in LEDs, how deep a step is in Q8 LEDs, how far the shadow falls, and the ticks from one flight to the next
static const int32_t COUNT[5] = {3, 6, 10, 13, 15}, REACH[5] = {100, 72, 58, 34, 27}, STEP[5] = {3328, 2944, 2816, 1728, 1344}, SHADE[5] = {1536, 1536, 1536, 1152, 512}, EVERY[5] = {170, 155, 136, 66, 42};
constexpr int32_t QUARTER = 1073741824, EIGHTH = 536870912;  // of a turn, 2^32 to a whole one

float cutK = 0.0f, flightsK = 2.0f, hollowK = 0.0f, marchK = 0.06f;  // where the Lab opens them

struct Flight {
  int32_t hx, hy, sy, x, y;  // where it fell, its place in the march, and where it is, Q8 LEDs
  uint32_t a, ph;            // how it is turned, and where its steps are, 65536 to a step
  int32_t spin, hand, r, size, rate, age;
};
static Flight F[MOST];  // the oldest first
struct Seen {
  int32_t c, d, r, far_, hand, out, past;
  uint32_t ph;
  int32_t lit[4], dark[4];
};
static Seen see[MOST];           // the newest first
static uint32_t* LUT = nullptr;  // every colour there is
static int16_t SIN[257];         // Q14, Bhaskara's rational sine
static uint32_t OVER[1280];      // one over a distance in eighths of an LED, Q16
static int16_t LONG[257];
static uint16_t CHORD[65];       // half the chord of a circle, by how far from the middle it runs in 64ths, Q8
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

// Every colour there is: how squarely a side faces the lamp in 32nds, which of the eight steps, and how far across the step from its edge in 32nds.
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
    const int32_t lit = (l * 264) >> 5, hot = (lit * lit) >> 8, bright = 176 + ((lit * 94) >> 8);
    const int32_t dim = ((184 + (solid >> 2) + ((lit * (136 + (solid >> 1))) >> 8)) * slab) >> 8;
    int32_t rim[3];
    for (int32_t s = 0; s < 3; s++) {
      const int32_t q = s * 8;
      rim[s] = (mid(mid((EDGE[0] >> q) & 255, (EDGE[1] >> q) & 255, lit), (EDGE[2] >> q) & 255, hot) * bright) >> 8;
    }
    for (int32_t t = 0; t < 8; t++) {
      const int32_t w = (t + 1) & 7;
      uint32_t* const out = LUT + ((l << 8) | (t << 5));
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

// how far the flights have fallen in for the march, and how far they are held on the diagonals, of 256
static int32_t fallen() {
  const int32_t v = clip((k[3] >> 8) - 20, 0, 236);
  return v + ((v * 22) >> 8);
}
static int32_t held() {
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
  f.r = 0, f.size = great ? 900 : 180 + (int32_t)(((g & 255) * 70) >> 8), f.ph = g, f.rate = 640 + (int32_t)((g >> 8) & 383), f.age = 0;
}
static void tick(const int32_t* want) {
  for (int32_t i = 0; i < 4; i++) k[i] += (want[i] - k[i]) >> 3;
  const int32_t k1 = k[0] >> 8, k2 = (k[1] + 128) >> 8, count = along(COUNT, k2), line = fallen(), square = held();
  const int32_t reach = (along(REACH, k2) * (256 - ((k1 * (k1 > 0 ? 80 : -155)) >> 8))) >> 2;  // dishes are smaller, and bands narrow
  const int32_t haste = 4 + (most(0, k2 - 512) >> 7);  // small flights run out sooner
  lamp = (lamp + 1) & 4095;
  if (n < count) next_ = least(next_, 10);
  if (--next_ <= 0) begin(false), next_ = along(EVERY, k2);
  for (int32_t i = 0; i < n; i++) {
    Flight& f = F[i];
    const int32_t full = (reach * f.size) >> 6, off = (int32_t)(f.a & (QUARTER - 1)) - EIGHTH;  // from the nearest diagonal
    f.a += (uint32_t)((f.spin >> 8) * (256 - square) - (off >> 12) * square);
    f.x += (f.hx + (((8192 - f.hx) * line) >> 8) - f.x) >> 3, f.y += (f.hy + (((f.sy - f.hy) * line) >> 8) - f.y) >> 3;
    f.ph -= (uint32_t)(f.rate + most(0, 90 - f.age) * 24);
    if (f.age < 1023) f.age++;
    if (i == 1 && n > count) f.r += 1200;  // the oldest but one runs out under all the others and becomes the floor
    else f.r += (((full - f.r) * haste) >> 8) + (full > f.r ? 10 : 0);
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
  for (int32_t i = 0; i < 65; i++) {
    int32_t q = 0;
    while (q < 256 && q * q < (4096 - i * i) * 16) q++;
    CHORD[i] = q;
  }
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

// where along a row a + x * by stays within end of nothing, a little wide of it
static inline void reach(int32_t a, int32_t by, int32_t end, int32_t& from, int32_t& to) {
  if (by < 0) a = -a, by = -by;
  if (by < 64) {
    if (size_(a) > end + 8192) to = from;
    return;
  }
  from = most(from, (-end - a) / by - 1), to = least(to, (end - a) / by + 2);
}
// the first LED of a row where a + x * by has gone over from above nothing to not, or back
static inline int32_t turn(int32_t a, int32_t by) {
  if (a > 0) return by < 0 ? least(W, (a - by - 1) / -by) : W;
  return by > 0 ? least(W, -a / by + 1) : W;
}

// Of an LED on a rim or in a shadow: how much is still to be covered, the shadow on it, and its light so far.
struct Part {
  int32_t left, shade, red, green, blue;
};
static Part part[W];
static bool parted[W];
static inline Part& partly(int32_t x) {
  if (!parted[x]) parted[x] = true, part[x] = {256, 256, 0, 0, 0};
  return part[x];
}
// Lays a colour on an LED it does not wholly cover, or that something has been laid on, and says whether that filled it.
static inline __attribute__((always_inline)) bool lay(int32_t x, int32_t y, uint32_t dye, int32_t in) {
  Part& o = partly(x);
  const int32_t w = least(in, o.left), z = (w * o.shade) >> 8;
  o.red += ((int32_t)(dye >> 16) * z) >> 8, o.green += ((int32_t)((dye >> 8) & 255) * z) >> 8, o.blue += ((int32_t)(dye & 255) * z) >> 8;
  o.left -= w, o.shade = 256;
  if (o.left) return false;
  PFCanvas::setPixel(x, y, o.red, o.green, o.blue);
  return true;
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!begun) {
    PFCanvas::present();
    return;
  }
  const int32_t cut = (k[0] + 128) >> 8, round = most(0, cut), hollow = (k[2] + 128) >> 8, march = (k[3] + 128) >> 8;
  const int32_t step = along(STEP, (k[1] + 128) >> 8), soft = along(SHADE, (k[1] + 128) >> 8), fade = 65536 / soft;
  if (hollow != hollow_ || step != step_) paint(hollow, step);
  // the fan: how many edges go out through each side, and how much of the steps still runs round
  const int32_t fan = march < -20 ? -20 - march : 0, arms = fan ? 1 + (fan > 85 ? 1 : 0) + (fan > 170 ? 1 : 0) : 0, bar = most(0, -cut);
  // Cut below 0 draws every square out into a band, up to this far past the square's own end, and in a band the fan turns into rungs
  const int32_t stretch = ((bar * bar) >> 8) * 128, rung = fan * bar / step;
  const int32_t per = (256 * most(0, 256 - ((fan * 280) >> 8)) * 256) / step;
  // how much longer the way to a circle's rim is than to a square's side, Q12, by the slope in 256ths
  if (round) for (int32_t t = 0; t < 257; t++) LONG[t] = 4096 + ((((t * (2560 + 96 * t)) >> 12) * round) >> 8);
  const bool dish = round == 256 && !arms;  // a round dish looks the same however it is turned
  // the lamp hangs to the upper left and swings
  const int32_t la = 45056 + (sin16(lamp << 4) >> 2), lx = sin16(la + 16384), ly = sin16(la);
  // The edge of a step takes this many 32nds of it, and goes out as its flight grows old, so what lies on top stands clear of what lies below. Hollow keeps it.
  const int32_t edge = ((118000 / step + 29) >> 3) * (256 - most(0, hollow));
  // Cut also slides the steps along, three quarters of one to each side.
  for (int32_t i = 0; i < n; i++) {
    const Flight& f = F[n - 1 - i];
    Seen& q = see[i];
    const int32_t a = dish ? 0 : f.a >> 16;
    q.c = sin16(a + 16384), q.d = sin16(a);
    const int32_t lu = (lx * q.c + ly * q.d) >> 14, lv = (ly * q.c - lx * q.d) >> 14, face[4] = {-lv, lu, lv, -lu};  // how squarely its top, right, bottom and left sides face the lamp
    for (int32_t j = 0; j < 4; j++) {
      q.lit[j] = clip((face[j] * 15 + 294912) >> 11, 0, 255);
      q.dark[j] = (220 - (mid(q.lit[j], 140, round) >> 1)) * fade;  // a side turned away throws the deeper shadow
    }
    const int32_t past = least(stretch, f.r * 6);
    const bool floor = i == n - 1;  // the oldest is the floor and has no end
    q.ph = f.ph + (uint32_t)(cut * 192), q.hand = f.hand, q.out = (edge * clip(f.age - 60, 0, 256)) >> 16, q.r = floor ? ENDLESS : f.r, q.past = past * 256;
    // how far off a row can be and still meet it: a square by its corner, a circle by its rim and a little over for how roughly that is measured
    const int32_t end = f.r + past;
    q.far_ = floor ? ENDLESS : round == 256 ? end + soft + ((end + soft) >> 6) + 64 : end + (end >> 1) + soft;
  }
  const uint32_t* const dyes = LUT;
  // the stretches of the row still to be covered, before a flight and after it
  static uint8_t bare[2][W + 2][2];
  for (int32_t y = 0; y < H; y++) {
    uint8_t(*open)[2] = bare[0], (*rest)[2] = bare[1];
    int32_t opens = 1;
    open[0][0] = 0, open[0][1] = W;
    for (int32_t x = 0; x < W; x++) parted[x] = false;
    for (int32_t i = 0; i < n && opens; i++) {
      const Flight& f = F[n - 1 - i];
      const Seen& q = see[i];
      const int32_t dx = 128 - f.x, dy = y * 256 + 128 - f.y;
      if (size_(dy) > q.far_) continue;
      const int32_t cu = 4 * q.c, cv = -4 * q.d, U = (dx * q.c + dy * q.d) >> 6, V = (dy * q.c - dx * q.d) >> 6, L = (dx * lx + dy * ly) >> 8;
      int32_t from = open[0][0], to = open[opens - 1][1];
      if (i < n - 1) {
        const int32_t end = q.r + soft;
        if (round == 256) {  // a circle
          const int32_t half = (q.far_ * CHORD[size_(dy) * 64 / q.far_]) >> 8;
          from = most(from, (f.x - half) >> 8), to = least(to, ((f.x + half) >> 8) + 1);
        } else {
          reach(U, cu, (end << 8) + q.past, from, to);
          if (from < to) reach(V, cv, end << 8, from, to);
        }
        if (from >= to) continue;
      }
      // where along the row the flight turns another side to it: on the two diagonals of a square, and in a band on two at each end and along the middle
      const int32_t past = q.past, turns = dish ? 0 : past ? 5 : 2;
      int32_t corner[5];
      if (turns) corner[0] = turn(U - past + V, cu + cv), corner[1] = turn(U - past - V, cu - cv);
      if (turns == 5) corner[2] = turn(U + past + V, cu + cv), corner[3] = turn(U + past - V, cu - cv), corner[4] = turn(V, cv);
      const int32_t radius = q.r, gone = q.out;
      const uint32_t ph = q.ph;
      int32_t rests = 0;
      const auto keep = [&](int32_t a, int32_t b) {  // these are still open
        if (rests && rest[rests - 1][1] == a) rest[rests - 1][1] = b;
        else rest[rests][0] = a, rest[rests++][1] = b;
      };
      const auto cast = [&](int32_t x, int32_t in, int32_t dark) __attribute__((always_inline)) {  // an LED outside, in the shadow or not
        if (in > -soft) {
          Part& o = partly(x);
          o.shade = least(o.shade, 256 - (((soft + in) * dark) >> 16));
        }
        keep(x, x + 1);
      };
      const auto put = [&](int32_t x, int32_t in, uint32_t p, const uint32_t* face) __attribute__((always_inline)) {  // and one inside
        uint32_t dye = face[(p & 224) | (uint32_t)most(p & 31, gone)];
        if (in < 640) dye = in < 384 ? face[p & 224] : blend(dye, face[p & 224], (640 - in) >> 3);  // a flight ends in an edge too
        if (in >= 256 && !parted[x]) PFCanvas::setPixel(x, y, dye >> 16, dye >> 8, dye);
        else if (!lay(x, y, dye, in)) keep(x, x + 1);
      };
      for (int32_t j = 0; j < opens; j++) {
        const int32_t begins = open[j][0], ends = open[j][1], stop = least(ends, to);
        int32_t x = most(begins, from);
        if (x >= stop) {
          keep(begins, ends);
          continue;
        }
        if (x > begins) keep(begins, x);
        if (dish) {
          const int32_t down = size_(dy);
          for (; x < stop; x++) {
            const int32_t across = size_(dx + x * 256), wide = most(across, down), d = (wide * LONG[(least(across, down) * over(wide)) >> 13]) >> 12, in = radius - d;
            if (in <= 0) cast(x, in, q.dark[0]);
            else put(x, in, (((uint32_t)(d * per) >> 8) + ph) >> 11, dyes + ((clip((((L + x * lx) >> 4) * over(d) >> 16) + 140, 0, 255) >> 3) << 8));
          }
        }
        while (x < stop) {
          int32_t here = stop;
          for (int32_t e = 0; e < turns; e++)
            if (corner[e] > x) here = least(here, corner[e]);
          const int32_t u = U + x * cu, v = V + x * cv, end = size_(u) - past;
          const int32_t side = (u > 0 ? end > size_(v) : end >= size_(v)) ? (u > 0 ? 1 : 3) : v > 0 ? 2 : 0;  // top, right, bottom or left
          const int32_t plain = q.lit[side], dark = q.dark[side], out = side == 1 ? cu : side == 2 ? cv : side == 3 ? -cu : -cv;
          int32_t O = side & 1 ? end : size_(v);
          if (!round && !arms) {
            const uint32_t* const face = dyes + ((plain >> 3) << 8);
            for (; x < here; x++, O += out) {
              const int32_t d = O >> 8, in = radius - d;  // how far out, to a square's side, and how far in from the rim
              if (in <= 0) cast(x, in, dark);
              else put(x, in, (((uint32_t)(d * per) >> 8) + ph) >> 11, face);
            }
            continue;
          }
          const int32_t aside = side == 0 ? cu : side == 1 ? cv : side == 2 ? -cu : -cv;
          int32_t A = side == 0 ? u : side == 1 ? v : side == 2 ? -u : -v;
          for (; x < here; x++, O += out, A += aside) {
            const int32_t wide = O >> 8, off = A >> 8, one = over(wide), d = round ? (wide * LONG[(size_(off) * one) >> 13]) >> 12 : wide, in = radius - d;
            if (in <= 0) {
              cast(x, in, dark);
              continue;
            }
            const int32_t lit = round ? plain + (((clip((((L + x * lx) >> 4) * over(d) >> 16) + 140, 0, 255) - plain) * round) >> 8) : plain;
            uint32_t p = ((uint32_t)(d * per) >> 8) + ph;
            if (arms) p += (uint32_t)((((clip(((off * one) >> 6) + 32768, 0, 65535) * arms * (256 - bar)) >> 8) + ((U + x * cu) >> 8) * rung) * q.hand);
            put(x, in, p >> 11, dyes + ((lit >> 3) << 8));
          }
        }
        if (stop < ends) keep(stop, ends);
      }
      opens = rests;
      uint8_t(*const spare)[2] = open;
      open = rest, rest = spare;
    }
  }
  PFCanvas::present();
}
}  // namespace MindTheStep
