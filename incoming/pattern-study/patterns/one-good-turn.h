// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: One Good Turn
// Author:  patternflow-lab
// Lineage: original, pattern round 727. Which blade an LED lies in is one number, its angle about a far point plus a wave that runs out from there
// Twin:    incoming/pattern-study/patterns/one-good-turn.js (the JavaScript is the source of truth)
//
// The device's copy of One Good Turn, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. A step, sixty times a second, moves six angles. A picture begins with
// one table, the light of a whole turn in 1024 steps summed up from its start,
// about forty multiplies a step. Then every fourth LED of every fourth row is
// given its place in the turn, a CORDIC of 11 steps, one of 4 and a divide at each
// of 561 places. An LED in between is three additions and the difference of
// two sums for each colour, so a blade costs the same however
// wide it is. Only the LEDs under the thread are worked out one by one. Nothing
// is a float but the knobs, and nothing is allocated after setup(). PFMem gives
// 20 KB for the table and the places, and the sines and the colours are 7 KB of
// statics.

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
const char* const KNOB_LABELS[4] = {"Bend", "Blades", "Cut", "Hue"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W_ = FRAME_W, H_ = FRAME_H, TICK = 16667;  // a tick is in microseconds, 60 a second
constexpr uint32_t QUARTER = 1073741824;
constexpr int32_t ARMS = 5;  // as many threads go round the far point
constexpr uint32_t TURN = 3400000, ORBIT = 148100, WAVE = 353200, SWELL = 262000, SWAY = 1367000, DRIFT = 239000;  // one comes by every half minute or so, and the point goes round in eight
constexpr int32_t FREQ = 72967, BENT = 91750, MOST = 170394;  // how fast the wave runs outward, and how much of an arm it bends the blades by, 2^18 for a whole one
constexpr int32_t ACROSS = 17, DOWN = 33, SUMS = 1281;  // the places, and the steps of the table with a quarter of a turn over
constexpr int32_t ATAN[11] = {536870912, 316933406, 167458907, 85004756, 42667331, 21354465, 10679838, 5340245, 2670163, 1335087, 667544};  // the turns of a CORDIC, 2^32 a whole one
constexpr uint32_t BLADES[5][6] = {  // five sets, the new blade first
  {0xadec8a, 0x51e0a0, 0x5ae3c6, 0x3bc0cf, 0x4388cc, 0x4f4fb7},
  {0xcadef1, 0x71a3d8, 0x416ec6, 0x4247bd, 0x5937ad, 0x472282},
  {0xeed0f2, 0xbc81d9, 0x8f53c9, 0x6539b4, 0x4339a6, 0x2d4186},
  {0xf2d5cb, 0xdc8997, 0xca4876, 0xaf317d, 0x812b86, 0x542a7b},
  {0xe09b88, 0xd06653, 0xc64444, 0xc12e51, 0x9f235e, 0x732469},
};
constexpr uint32_t THREADS[5][6] = {  // and the thread each goes with, dark to hot
  {0x000000, 0x4b1c10, 0xb86433, 0xdc984e, 0xe9c27d, 0xf4e3b0},
  {0x000000, 0x481628, 0xac4558, 0xd77a84, 0xe4a79f, 0xf2d5cb},
  {0x000000, 0x592814, 0xba8135, 0xe8c168, 0xf1de94, 0xf8f2be},
  {0x000000, 0x592814, 0xba8135, 0xe8c168, 0xf1de94, 0xf8f2be},
  {0x000000, 0x23145b, 0x4f2faf, 0x7549c4, 0x9d76d3, 0xc9b0e6},
};

float bendK = 0.0f, bladesK = 2.0f, cutK = 0.0f, hueK = 0.06f;  // where the Lab opens them

static int16_t SIN[1281];
static uint32_t dyes[512], thread_[512];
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
  uint32_t h = (n * 374761393u) ^ 0x5bd2239au;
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
    turn += TURN + (uint32_t)(sine(sway) * 93 + rush * 65536);  // it lingers and then goes on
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
  static float* const knob[4] = {&bendK, &bladesK, &cutK, &hueK};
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

static void dye(uint32_t* T, const uint32_t (*all)[6], int32_t t, bool far) {  // 512 colours between the ones the last knob chooses, from the new blade to the oldest, or for the thread from dim to hot. There the stronger light wins, as the mean of two far colours is grey
  const uint32_t *A = all[t >> 8], *B = all[imin(4, (t >> 8) + 1)];
  const int32_t r = far ? clip(((t & 255) - 96) * 4, 0, 256) : t & 255, a = imin(256, 512 - r * 2), b = imin(256, r * 2);
  for (int32_t i = 0; i < 512; i++) {
    const int32_t v = i * 5, n = v >> 9, f = (v & 511) >> 1;
    uint32_t c = 0;
    for (int32_t k = 16; k >= 0; k -= 8) {
      const int32_t g = mix((A[n] >> k) & 255, (A[n + 1] >> k) & 255, f), h = mix((B[n] >> k) & 255, (B[n + 1] >> k) & 255, f);
      c = (c << 8) | (uint32_t)(far ? imax((g * a) >> 8, (h * b) >> 8) : mix(g, h, r));
    }
    T[i] = c;
  }
}

static void lay() {  // the light of one arm all the way round, 1024 steps, eight blades of 128, summed up from the start
  const uint32_t gold = thread_[312];
  const int32_t now = (int32_t)(turn >> 16) >> 6, on = now >> 7, part = (int32_t)(turn >> 16) & 8191;
  const int32_t stay = k_[1] < 512 ? mix(820, 1440, k_[1] - 256) : mix(1440, 1912, k_[1] - 512), inv = 16777216 / (stay - ((imax(0, -k_[0]) * stay * 36) >> 16));  // how many blades stay, 256ths, a few less of the straight ones as they are wider
  const int32_t lots = k_[1] - 512, aged = 205 + ((lots * (lots < 0 ? 110 : 16)) >> 8);  // with a few of them each stays brighter
  const int32_t down = imax(0, -k_[2]), melt = (down * (768 + down)) >> 10, cut = imax(0, k_[2]), dusk = (imax(0, lots) * 105) >> 8, open = 256 - ((cut * 150) >> 8), soak = 140 + ((melt * 290 + imax(0, lots) * 0) >> 8), keep = 256 - ((melt * 140 + (lots < 0 ? -lots * 110 : -lots * 430)) >> 8), fade = mix(lots < 0 ? 124 : mix(124, 106, lots), 78, melt);
  int32_t r = 0, g = 0, b = 0, was = -1, high = 0;
  int32_t* s = sum_;
  for (int32_t j = 0; j < 1024; j++, s += 3) {
    s[0] = r, s[1] = g, s[2] = b;
    const int32_t loc = j & 127, back = (now - j) & 1023, m = (on - (j >> 7)) & 7, nth = m ? m : j > now ? 8 : 0;  // the blade it is of, counted back from the thread
        const int32_t flat = nth * 256 + (part >> 5), old = imin(1024, (mix(flat, back * 2, melt) * inv) >> 14);  // how far gone that blade is, 1024 for out
    if (old >= 1024) continue;
    const int32_t under = 127 - loc, deep = (under * under) >> 6;  // how far in under the one before it
    const int32_t slit = cut ? clip((open - iabs(2 * loc - 127) * 2) * 6, 0, 256) : 256;  // the cut takes a blade away from both its edges
    const int32_t lain = (imin(256, flat) * (256 - imax(melt, cut))) >> 8, shade = 256 - ((((deep * (108 + ((dusk * (imin(256, old) - 64)) >> 8))) >> 8) * lain) >> 8);  // once it is laid it goes down at its old edge, in light and further on in colour, and stays high at its new one
    if (old != was) was = old, high = (ease(imin(256, ((1024 - old) * fade) >> 8)) * (256 - ((((old * old) >> 10) * aged) >> 10))) >> 8;  // one for all of a blade
    const int32_t v = (high * ((shade * slit) >> 8)) >> 8;
    const uint32_t c = dyes[imin(511, (((old >> 1) * keep) >> 8) + ((((under * 11570) >> 15) * 420 * lain) >> 16))];
    const int32_t warm = back < soak ? (ease(((soak - back) * 256) / soak) * 200) >> 8 : 0;  // the thread still shines on what it has just laid
    r += (mix(c >> 16, gold >> 16, warm) * v) >> 4, g += (mix((c >> 8) & 255, (gold >> 8) & 255, warm) * v) >> 4, b += (mix(c & 255, gold & 255, warm) * v) >> 4;  // 16ths
  }
  for (int32_t i = 0; i <= 256; i++, s += 3) s[0] = r + sum_[i * 3], s[1] = g + sum_[i * 3 + 1], s[2] = b + sum_[i * 3 + 2];  // and a quarter of it once more
}

void draw() {
  if (!sum_ || !node || !near_) return;
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  const int32_t own = clip(((k_[3] - 15) * 1087) >> 8, 0, 1023), tone = clip(own + ((sine(drift) * 36) >> 14), 0, 1023);  // the first set as far as 0.06, where the knob opens, and the blades drift a little way to the next and back in five minutes
  if (hue != tone * 1024 + own) hue = tone * 1024 + own, dye(dyes, BLADES, tone, false), dye(thread_, THREADS, own, true);
  lay();
  const int32_t x0 = 8192 + ((cosine(orbit) * 15360) >> 14), y0 = 16384 + ((sine(orbit) * 25088) >> 14);  // the far point
  const int32_t amp = (((k_[0] < 0 ? mix(BENT, 0, -k_[0]) : mix(BENT, MOST, k_[0])) >> 4) * (192 + ((sine(swell) * 64) >> 14))) >> 4;
  for (int32_t j = 0, n = 0; j < DOWN; j++)
    for (int32_t i = 0; i < ACROSS; i++, n++) {
      const Polar p = polar((i * 1024 - x0) * 64, (j * 1024 - y0) * 64);
      const uint32_t w = (uint32_t)(p.r >> 6) * (uint32_t)FREQ + wave;
      node[n] = p.a * (uint32_t)ARMS + (uint32_t)sine(w) * (uint32_t)amp;
      near_[n] = longer(213609040 / (p.r >> 6), ((amp >> 4) * ((cosine(w) * 7163) >> 14)) >> 12) >> 4;
    }
  const int32_t now = (int32_t)(turn >> 16);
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
        const int32_t off = (int16_t)(now - p);  // how far behind the thread it lies
        if (hi[1] == lo[1] && hi[2] == lo[2] && hi[0] == lo[0] && (off <= -g * 2 || off >= g * 3)) continue;  // the dark
        int32_t R = ((hi[0] - lo[0]) * over) >> 20, G = ((hi[1] - lo[1]) * over) >> 20, B = ((hi[2] - lo[2]) * over) >> 20;
        if (off > -g * 2 && off < g * 3) {
          const int32_t far = (off * 256) / g, core = ease(clip(clip(170 + ((g * 90) >> 10), 170, 350) - iabs(far - 90), 0, 256));
          const uint32_t c = thread_[255 + ((core * 130) >> 8)];  // the thread itself, two LEDs wide, and thicker where it goes slowly
          R = mix(R, c >> 16, core), G = mix(G, (c >> 8) & 255, core), B = mix(B, c & 255, core);
        }
        if ((R | G | B) & 0xf0) PFCanvas::setPixel(x, y, (uint8_t)R, (uint8_t)G, (uint8_t)B);  // under 16 the panel shows nothing
      }
    }
  }
  PFCanvas::present();
}
}  // namespace OneGoodTurn
