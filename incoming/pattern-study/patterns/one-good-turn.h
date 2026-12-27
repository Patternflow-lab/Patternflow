// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: One Good Turn
// Author:  patternflow-lab
// Lineage: original, pattern round 727. Which band an LED lies in is one number, its angle about a far point plus a wave that runs out from there
// Twin:    incoming/pattern-study/patterns/one-good-turn.js (the JavaScript is the source of truth)
//
// The device's copy of One Good Turn, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. A step, sixty times a second, moves six angles. A picture begins with
// one table, the light of a whole turn in 1024 steps summed up from its start,
// about a dozen multiplies a step where there is light. Then every fourth LED of
// every fourth row is given its place in the turn, a CORDIC of 11 steps, one of 4
// and a divide at each of 561 places. An LED in between is three additions and
// the difference of two sums for each colour, so a band costs the same however
// wide it is, and an LED in the dark stops at the difference. Nothing is a float
// but the knobs, and nothing is allocated after setup(). PFMem gives 20 KB for
// the table and the places, and the sines and the colours are 6 KB of statics.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace OneGoodTurn {
const char* NAME = "One Good Turn";
const char* const KNOB_LABELS[4] = {"Bend", "Bands", "Cut", "Hue"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W_ = FRAME_W, H_ = FRAME_H, TICK = 16667;  // a tick is in microseconds, 60 a second
constexpr uint32_t QUARTER = 1073741824;
constexpr int32_t ARMS = 3;  // as many fronts go round the far point
constexpr uint32_t TURN = 2300000, ORBIT = 148100, WAVE = 353200, SWELL = 262000, SWAY = 1367000, DRIFT = 239000;  // one comes by every half minute or so, and the point goes round in eight
constexpr int32_t FREQ = 72967, BENT = 55050, MOST = 114033;  // how fast the wave runs outward, and how much of an arm it bends the bands by, 2^18 for a whole one
constexpr int32_t ACROSS = 17, DOWN = 33, SUMS = 1281;  // the places, and the steps of the table with a quarter of a turn over
constexpr int32_t ATAN[11] = {536870912, 316933406, 167458907, 85004756, 42667331, 21354465, 10679838, 5340245, 2670163, 1335087, 667544};  // the turns of a CORDIC, 2^32 a whole one
constexpr int32_t FROM[5 + 1] = {0, 256, 340, 590, 700, 1024};  // where each of the five bands begins, no two next to each other as wide
constexpr uint32_t BANDS[5][6] = {  // five sets, the new band first
  {0x84e4c9, 0x53d6c2, 0x3bc0cf, 0x3198ce, 0x3c6dc5, 0x3a49b3},
  {0xa9cce9, 0x6293d3, 0x4161c3, 0x5243be, 0x6e3ab6, 0x5e228a},
  {0xebb5e2, 0xd871c0, 0xbe4cb4, 0x9a41b7, 0x6f33aa, 0x482588},
  {0xeab9b9, 0xd57081, 0xc24260, 0xa72b66, 0x7f2675, 0x501f6e},
  {0xebc492, 0xda8e55, 0xcc5e39, 0xbf3c3a, 0x992745, 0x641c46},
};

float bendK = 0.0f, bandsK = 2.0f, cutK = 0.0f, hueK = 0.06f;  // where the Lab opens them

static int16_t SIN[1281];
static uint32_t dyes[512];
static int32_t* sum_ = nullptr;   // red, green and blue of each step, summed up
static uint32_t* node = nullptr;  // where in its arm every fourth LED lies, 2^32 a whole one
static int32_t* near_ = nullptr;  // and how fast that changes from an LED to the next, 65536 a whole one
static uint32_t turn = 0, orbit = 0, wave = 0, swell = 0, sway = 0, drift = 0;
static int32_t k_[4], want[4], acc = 0, run_ = 0, rush = 0, hue = -1;
static uint32_t over_[256];  // 65536 over so many steps
static bool first = true;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t iabs(int32_t v) { return v < 0 ? -v : v; }
static inline int32_t mix(int32_t a, int32_t b, int32_t t) { return a + (((b - a) * t) >> 8); }
static inline int32_t ease(int32_t v) { return (v * v * (768 - 2 * v)) >> 16; }
static inline int32_t sine(uint32_t a) {  // Q14, between the steps too
  const uint32_t i = a >> 22;
  return SIN[i] * 4 + (((SIN[i + 1] - SIN[i]) * (int32_t)((a >> 14) & 255)) >> 6);
}
static inline int32_t cosine(uint32_t a) { return sine(a + QUARTER); }
static uint32_t hash(uint32_t n) {
  uint32_t h = (n * 374761393u) ^ 0x5be9c8f9u;
  h = (h ^ (h >> 13)) * 1103515245u;
  return h ^ (h >> 16);
}

struct Polar { uint32_t a; int32_t r; };
static inline Polar polar(int32_t x, int32_t y) {  // the angle of a place and how far off it is, 1.6468 times too far
  uint32_t a = 0;
  if (x < 0) a = 0x80000000u, x = -x, y = -y;
  for (int32_t i = 0; i < 11; i++) {
    const int32_t u = x >> i, v = y >> i, m = y > 0 ? 0 : -1;  // forwards or back, without a jump
    x += (v ^ m) - m, y -= (u ^ m) - m, a += (uint32_t)((ATAN[i] ^ m) - m);
  }
  return {a, x};
}
static inline int32_t longer(int32_t x, int32_t y) {  // only how long it is, just as much too long
  x = iabs(x);
  for (int32_t i = 0; i < 4; i++) {
    const int32_t u = x >> i, v = y >> i, m = y > 0 ? 0 : -1;
    x += (v ^ m) - m, y -= (u ^ m) - m;
  }
  return x;
}

static void step(int32_t ticks) {
  for (int32_t n = 0; n < ticks; n++) {
    for (int32_t i = 0; i < 4; i++) { const int32_t d = want[i] - k_[i], e = d >> 3; k_[i] += e ? e : (d > 0 ? 1 : 0); }
    run_ -= (run_ + 31) >> 5, rush += (run_ - rush) >> 3;  // a tap
    turn += TURN + (uint32_t)(sine(sway) * 66 + rush * 65536);  // it lingers and then goes on
    orbit += ORBIT, wave += WAVE, swell += SWELL, sway += SWAY, drift += DRIFT;
  }
}

void setup() {
  if (!sum_) sum_ = (int32_t*)PFMem::alloc(SUMS * 3 * sizeof(int32_t));
  if (!node) node = (uint32_t*)PFMem::alloc(ACROSS * DOWN * sizeof(uint32_t));
  if (!near_) near_ = (int32_t*)PFMem::alloc(ACROSS * DOWN * sizeof(int32_t));
  if (!sum_ || !node || !near_) return;
  for (int32_t i = 0; i <= 512; i++) {  // Q12, Bhaskara's rational sine, a turn and a quarter so that the cosine reads from the same table
    const int32_t v = i * (512 - i), q = (int32_t)(((int64_t)v * 65536) / (1310720 - 4 * v));
    SIN[i] = (int16_t)q, SIN[i + 512] = (int16_t)-q;
    if (i <= 256) SIN[i + 1024] = (int16_t)q;
  }
  for (int32_t i = 1; i < 256; i++) over_[i] = 65536u / (uint32_t)i;
  first = true, acc = 0, run_ = 0, rush = 0, hue = -1;
}

void update(float dt, const InputFrame& input) {
  if (!sum_ || !node || !near_) return;
  static float* const knob[4] = {&bendK, &bandsK, &cutK, &hueK};
  static const float RANGE[4][2] = {{-1.0f, 1.0f}, {1.0f, 3.0f}, {-1.0f, 1.0f}, {0.0f, 1.0f}};
  for (int32_t i = 0; i < 4; i++) {
    const float lo = RANGE[i][0], hi = RANGE[i][1];
    PFParams::apply(input, i, knob[i], lo, hi, (hi - lo) / 48.0f);
    want[i] = clip(PFMath::ifloor(*knob[i] * 256.0f + 0.5f), i == 1 ? 256 : i == 3 ? 0 : -256, i == 1 ? 768 : 256);
  }
  if (first) {
    first = false;
    const uint32_t seed = esp_random();
    for (int32_t i = 0; i < 4; i++) k_[i] = want[i];
    turn = hash(seed), orbit = hash(seed + 1), wave = hash(seed + 2), swell = hash(seed + 3), sway = hash(seed + 4), drift = hash(seed + 5);
  }
  if (input.btnPressed[0]) run_ = 900;
  acc += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  const int32_t due = acc / TICK;
  if (due) acc -= due * TICK, step(due);
}

static void dye(int32_t t) {  // 512 colours from the new band to the oldest, between the two sets the last knob stands between
  const uint32_t *A = BANDS[t >> 8], *B = BANDS[imin(4, (t >> 8) + 1)];
  const int32_t r = t & 255;
  for (int32_t i = 0; i < 512; i++) {
    const int32_t v = i * 5, n = v >> 9, f = (v & 511) >> 1;
    uint32_t c = 0;
    for (int32_t k = 16; k >= 0; k -= 8) c = (c << 8) | (uint32_t)mix(mix((A[n] >> k) & 255, (A[n + 1] >> k) & 255, f), mix((B[n] >> k) & 255, (B[n + 1] >> k) & 255, f), r);
    dyes[i] = c;
  }
}

static void lay() {  // the light of one arm all the way round, 1024 steps, summed up from the start
  const int32_t now = (int32_t)(turn >> 16) >> 6;
  int32_t on = 4;
  while (FROM[on] > now) on--;
  const int32_t done = (((int32_t)(turn >> 16) - FROM[on] * 64) * 4) / (FROM[on + 1] - FROM[on]);  // how much of the new band is laid, 256ths
  const int32_t more = imax(0, k_[1] - 512), lots = (more * (768 + more)) >> 10;  // eased, so the last quarter of the turn shows too
  const int32_t stay = k_[1] < 512 ? mix(600, 945, k_[1] - 256) : mix(945, 1279, lots);  // how many bands stay, 256ths
  const int32_t low = imax(0, -k_[2]), fade = mix(560, 330, low), aged = mix(mix(80, 125, lots), 256, low), cut = imax(0, k_[2]), shift = mix(135, 0, low), dark = mix(mix(205, 60, low), 120, cut), gap = mix(44, 66, lots);  // how much dark is left behind a band, in steps of the table
  int32_t r = 0, g = 0, b = 0;
  int32_t* s = sum_;
  for (int32_t n = 0; n < 5; n++) {
    const int32_t end = FROM[n + 1], per = 65536 / (end - FROM[n]), m = (on - n + 5) % 5;  // the band it is of, counted back from the new one
    const int32_t wide = 256 - ((gap * per) >> 8), open = cut ? mix(wide, 72, cut) : mix(wide, 256, low), whole = 65536 / open;  // the dark is as wide behind a narrow band as behind a broad one
    int32_t was = -1, old = 0, high = 0;
    for (int32_t j = FROM[n]; j < end; j++, s += 3) {
      s[0] = r, s[1] = g, s[2] = b;
      const int32_t nth = m ? m : j > now ? 5 : 0, back = (now - j) & 1023;
      if (nth != was || low) was = nth, old = (mix(nth * 256 + done, (back * 500) >> 8, low) * 1024) / stay, high = old >= 1024 ? 0 : (ease(imin(256, ((1024 - old) * fade) >> 8)) * (256 - ((((old * old) >> 10) * aged) >> 10))) >> 8;  // how far gone that is, 1024 for out
      if (old >= 1024) continue;
      const int32_t deep = ((nth ? end - 1 - j : now - j) * per) >> 8, slit = ((open < 256 ? clip((open - deep) * 8, 0, 256) : 256) * (back < 193 ? ease(imin(256, ((back * mix(700, 520, low)) >> 7) + cut)) : 256)) >> 8;  // how far behind its front edge this lies
      const int32_t lean = imin(256, (deep * whole) >> 8), round = (lean * lean * dark) >> 16;
      const int32_t v = (high * (((256 - round) * slit) >> 8)) >> 8;
      const uint32_t c = dyes[imin(511, (old >> 1) + ((deep * shift) >> 8))];  // each is brightest at its front edge
      r += ((int32_t)(c >> 16) * v) >> 4, g += ((int32_t)((c >> 8) & 255) * v) >> 4, b += ((int32_t)(c & 255) * v) >> 4;  // 16ths
    }
  }
  for (int32_t i = 0; i <= 256; i++, s += 3) s[0] = r + sum_[i * 3], s[1] = g + sum_[i * 3 + 1], s[2] = b + sum_[i * 3 + 2];  // and a quarter of it once more
}

void draw() {
  if (!sum_ || !node || !near_) return;
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  const int32_t own = clip(((k_[3] - 15) * 1087) >> 8, 0, 1023), tone = clip(own + ((sine(drift) * 36) >> 14), 0, 1023);  // the first set as far as 0.06, where the knob opens, and the colours drift a little way to the next and back in five minutes
  if (hue != tone * 1024 + own) hue = tone * 1024 + own, dye(tone);
  lay();
  const int32_t x0 = 8192 + ((cosine(orbit) * 15360) >> 14), y0 = 16384 + ((sine(orbit) * 25088) >> 14);  // the far point
  const int32_t less = imax(0, -k_[0]), unbent = (less * (384 - (less >> 1))) >> 8;  // eased, so the straight end comes apart slowly
  const int32_t amp = (((less ? mix(BENT, 0, unbent) : mix(BENT, MOST, k_[0])) >> 4) * (192 + ((sine(swell) * 64) >> 14))) >> 4;
  for (int32_t j = 0, n = 0; j < DOWN; j++)
    for (int32_t i = 0; i < ACROSS; i++, n++) {
      const Polar p = polar((i * 1024 - x0) * 64, (j * 1024 - y0) * 64);
      const uint32_t w = (uint32_t)(p.r >> 6) * (uint32_t)FREQ + wave;
      node[n] = p.a * (uint32_t)ARMS + (uint32_t)sine(w) * (uint32_t)amp;
      near_[n] = longer(128165424 / (p.r >> 6), ((amp >> 4) * ((cosine(w) * 7163) >> 14)) >> 12) >> 4;
    }
  for (int32_t y = 0; y < H_; y++) {
    const uint32_t* N = node + (y >> 2) * ACROSS;
    const int32_t* E = near_ + (y >> 2) * ACROSS;
    const int32_t t = y & 3;
    uint32_t b = N[0] + (uint32_t)(((int32_t)(N[ACROSS] - N[0]) >> 2) * t);
    int32_t v = E[0] * 4 + (E[ACROSS] - E[0]) * t;
    for (int32_t i = 0, x = 0; i < 16; i++) {
      const uint32_t a = b;
      const int32_t u = v;
      b = N[i + 1] + (uint32_t)(((int32_t)(N[i + 1 + ACROSS] - N[i + 1]) >> 2) * t), v = E[i + 1] * 4 + (E[i + 1 + ACROSS] - E[i + 1]) * t;
      const int32_t d = (int32_t)(b - a) >> 2, e = (v - u) >> 2;
      for (int32_t z = 0; z < 4; z++, x++) {
        const int32_t p = (int32_t)((a + (uint32_t)(d * z)) >> 16), g = imax(64, (u + e * z) >> 2), wide = clip(g >> 6, 4, 255), from = ((p >> 6) - (wide >> 1)) & 1023, over = (int32_t)over_[wide];  // as much of the table as an LED covers
        const int32_t *lo = sum_ + from * 3, *hi = lo + wide * 3;
        if (hi[1] == lo[1] && hi[2] == lo[2] && hi[0] == lo[0]) continue;  // the dark
        const int32_t R = ((hi[0] - lo[0]) * over) >> 20, G = ((hi[1] - lo[1]) * over) >> 20, B = ((hi[2] - lo[2]) * over) >> 20;
        if ((R | G | B) & 0xf0) PFCanvas::setPixel(x, y, (uint8_t)R, (uint8_t)G, (uint8_t)B);  // under 16 the panel shows nothing
      }
    }
  }
  PFCanvas::present();
}
}  // namespace OneGoodTurn
