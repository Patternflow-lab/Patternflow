// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Breathing Room
// Author:  patternflow-lab
// Lineage: original, pattern round 723; half planes laid over one another from the back to the front, each lit along its edge by a lamp that travels
// Twin:    incoming/pattern-study/patterns/breathing-room.js (the JavaScript is the source of truth)
//
// The device's copy of Breathing Room, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Where each of the three panes lies is worked out once a frame, with
// some twenty look-ups in one table of sines. After that an LED in a pane is
// two running sums, one for how far in from the edge it is and one for where
// along the edge the lamp stands, one look-up and four multiplies. The edge
// bows because the first sum's own step runs down along the row. Only the
// thirteen LEDs about an edge, ten outside it and three in, read the tables that
// soften it and shade the pane behind, for four multiplies more.
// The two colours are a look-up each for an LED that is lit, out of ramps made
// again when the last knob turns. No divide in the loop, nothing is a float but
// the knobs, and nothing is allocated after setup().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace BreathingRoom {
const char* NAME = "Breathing Room";
const char* const KNOB_LABELS[4] = {"Room", "Reach", "Lean", "Hue"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W_ = FRAME_W, H_ = FRAME_H, TICK = 16667, NP = 3;  // microseconds, 60 ticks a second
// Of every pane: which way it lies from the middle, 65536ths of a turn, which light it takes, which way the third knob leans it, and how much further out than the others it stands, 256ths of an LED.
constexpr int32_t LIES[NP] = {27000, 6200, 50900}, KIND[NP] = {0, 1, 1}, LEAN[NP] = {30, -34, -6}, OUT_[NP] = {-900, 300, 500};
constexpr uint32_t SWAY[NP] = {691000u, 487000u, 569000u}, HEAVE[NP] = {5230000u, 4870000u, 5630000u}, LAMP[NP] = {3370000u, 2230000u, 2570000u};  // how fast each swings, breathes and has its lamp go along its edge, 4294967296ths of a turn in a tick
constexpr uint32_t WAY[7] = {467000u, 389000u, 731000u, 5110000u, 3370000u, 1810000u, 1270000u};  // where the middle of the room wanders, how the whole of it leans, the two waves of its breath, which of the two lesser panes is lit, and how the edges bow
constexpr int32_t NEAR = 80, WHOLE = NEAR + 24;  // how far outside its edge a pane begins to shade what is behind it, and where it is whole, eighths of an LED
constexpr uint32_t WARM[5][5] = {  // what a level of light looks like going up, for five places of the last knob
  {0x000000, 0x102b33, 0x24645f, 0x45a78a, 0xa1d7bd}, // sea green
  {0x000000, 0x301515, 0x804f2c, 0xd3a758, 0xead19f}, // brass
  {0x000000, 0x34131b, 0x833837, 0xd28d57, 0xe8c49b}, // gold out of oxblood
  {0x000000, 0x331324, 0x873849, 0xd17b67, 0xe9bea9}, // coral
  {0x000000, 0x30102e, 0x852f56, 0xce6b78, 0xe6b3b0}, // rose
};
constexpr uint32_t COOL[5][5] = {
  {0x000000, 0x111c3c, 0x264c7b, 0x4c8fbb, 0x9cc8db}, // deep blue
  {0x000000, 0x1a1035, 0x47306c, 0x7b5b9d, 0xbaa1c9}, // dusk
  {0x000000, 0x2a0e18, 0x712a3a, 0xb05e61, 0xd69d93}, // garnet
  {0x000000, 0x231132, 0x5c305e, 0x9e5b85, 0xce9cab}, // plum
  {0x000000, 0x201136, 0x553269, 0x95629a, 0xc89fc2}, // violet
};

float roomK = 0.0f, reachK = 2.0f, leanK = 0.0f, hueK = 0.06f;  // where the Lab opens them

static uint32_t *one = nullptr, *two = nullptr;
static int16_t SIN[1025], EDGE[WHOLE], KEEP[WHOLE], RIM[WHOLE], GLOW[512];
static int32_t k_[4], want[4], acc = 0, hue = -1000, push = 0, back = 0;
static int32_t a_[W_], b_[W_], sx[NP], sy[NP], s0[NP], gx[NP], gy[NP], g0[NP], lit[NP], bow[NP];
static uint32_t sway[NP], heave[NP], lamp[NP], way_[7];
static bool first = true;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t iabs(int32_t v) { return v < 0 ? -v : v; }
static inline int32_t mix(int32_t a, int32_t b, int32_t t) { return a + (((b - a) * t) >> 8); }
static inline int32_t sin14(int32_t a) {
  const int32_t i = (a >> 6) & 1023;
  return SIN[i] + (((SIN[i + 1] - SIN[i]) * (a & 63)) >> 6);
}
static inline int32_t at(uint32_t p) { return sin14((int32_t)(p >> 16)); }
static uint32_t hash(uint32_t n) {
  uint32_t h = (n * 374761393u) ^ 0x5bd1e995u;
  h = (h ^ (h >> 13)) * 1103515245u;
  return h ^ (h >> 16);
}

// The colours of 1024 levels of light, t 256ths of the way from A to B.
static void ramp(uint32_t* C, const uint32_t* A, const uint32_t* B, int32_t t) {
  for (int32_t i = 0; i < 1024; i++) {
    const int32_t n = i >> 8, f = i & 255;
    uint32_t c = 0;
    int32_t top = 0;
    for (int32_t b = 16; b >= 0; b -= 8) {
      const int32_t v = mix(mix((A[n] >> b) & 255, (A[n + 1] >> b) & 255, f), mix((B[n] >> b) & 255, (B[n + 1] >> b) & 255, f), t);
      c = (c << 8) | (uint32_t)v, top = imax(top, v);
    }
    C[i] = top > 14 ? c : 0;  // under what the panel shows
  }
}

void setup() {
  if (!one) one = (uint32_t*)PFMem::alloc(1024 * sizeof(uint32_t));
  if (one && !two) two = (uint32_t*)PFMem::alloc(1024 * sizeof(uint32_t));
  if (!two) return;
  for (int32_t i = 0; i <= 512; i++) {  // Bhaskara's rational sine
    const int32_t v = i * (512 - i), q = (int32_t)(((int64_t)v * 262144) / (1310720 - 4 * v));
    SIN[i] = (int16_t)q, SIN[i + 512] = (int16_t)-q;
  }
  for (int32_t i = 0; i < WHOLE; i++) {  // how much of a pane there is, soft over three LEDs, how much it lets through of what is behind it, 256ths, and how much brighter its very edge is, 1024ths
    const int32_t s = i - NEAR;
    EDGE[i] = (int16_t)clip(s * 12 + 128, 0, 256);
    RIM[i] = (int16_t)(1024 + imax(0, 24 - imax(0, s)) * 10);
    KEEP[i] = (int16_t)(s < -10 ? 256 - (i * i * 150) / 4900 : ((256 - EDGE[i]) * 106) >> 8);  // the shade it casts on the one behind
  }
  for (int32_t i = 0; i < 512; i++) GLOW[i] = (int16_t)(i < 256 ? 690 + ((SIN[i * 4] * 333) >> 14) : 800 + ((SIN[(i - 256) * 4] * 200) >> 14));  // how bright the lamp behind an edge leaves it, 1023rds: the first pane's comes and goes the most
  first = true, acc = 0, hue = -1000, push = 0, back = 0;
}

static void step() {
  for (int32_t i = 0; i < 4; i++) {
    const int32_t d = want[i] - k_[i], e = d >> 3;
    k_[i] += e ? e : d > 0 ? 1 : 0;
  }
  for (int32_t i = 0; i < NP; i++) sway[i] += SWAY[i], heave[i] += HEAVE[i], lamp[i] += LAMP[i];
  for (int32_t i = 0; i < 7; i++) way_[i] += WAY[i];
  push -= push >> 6, back += (push - back) >> 5;  // a tap, and the panes following it
}

void update(float dt, const InputFrame& input) {
  if (!two) return;
  static float* const knob[4] = {&roomK, &reachK, &leanK, &hueK};
  static const float RANGE[4][2] = {{-1.0f, 1.0f}, {0.0f, 3.0f}, {-1.0f, 1.0f}, {-1.0f, 1.0f}};
  for (int32_t i = 0; i < 4; i++) {
    const float lo = RANGE[i][0], hi = RANGE[i][1];
    PFParams::apply(input, i, knob[i], lo, hi, (hi - lo) / 48.0f);
    want[i] = clip(PFMath::ifloor(*knob[i] * 256.0f + 0.5f), i == 1 ? 0 : -256, i == 1 ? 768 : 256);
  }
  if (first) {
    first = false;
    const uint32_t seed = esp_random();
    for (uint32_t i = 0; i < (uint32_t)NP; i++) sway[i] = hash(seed + i), heave[i] = (hash(seed) >> 3) + (hash(seed + i + 3) >> 4), lamp[i] = hash(seed + i + 6);
    for (uint32_t i = 0; i < 7; i++) way_[i] = i < 3 || i > 4 ? hash(seed + i + 9) : 3050000000u + (hash(seed + i + 9) >> 4);  // it starts with the room drawn in and about to open
    for (int32_t i = 0; i < 4; i++) k_[i] = want[i];
  }
  if (input.btnPressed[0]) push = 16384;
  acc += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  while (acc >= TICK) acc -= TICK, step();
}

static inline uint32_t over(uint32_t a, uint32_t b) { return a + b - ((a * b + 128) >> 8); }  // two lights on one LED, which never pass white

void draw() {
  if (!two) return;
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  const int32_t fall = 1048576 / (k_[1] < 512 ? 320 + ((k_[1] * 768) >> 9) : 1088 + k_[1] - 512), cx = 8192 + ((at(way_[0]) * 1300) >> 14), cy = 16384 + ((at(way_[1]) * 3000) >> 14);  // where the middle is, 256ths of an LED
  const int32_t breath = (at(way_[3]) * 1100 + at(way_[4]) * 900) >> 14, room = (k_[0] < 0 ? mix(2800, 0, -k_[0]) : mix(2800, 4500, k_[0])) + breath - ((back * 5) >> 3), turn = (at(way_[2]) * 2800) >> 14;
  for (int32_t i = 0; i < NP; i++) {
    const int32_t w = (LIES[i] + k_[2] * LEAN[i] + turn + ((at(sway[i]) * (i ? 2000 : 4600)) >> 14)) & 65535, x = sin14(w + 16384), y = sin14(w);  // which way out of the room, Q14
    const int32_t wide = iabs(x) + ((iabs(y) * 7) >> 2), far = ((room * wide) >> 14) + ((at(heave[i]) * 1100) >> 14) + OUT_[i];  // the room is longer than it is wide
    lit[i] = i ? 910 + (((i == 1 ? 1 : -1) * at(way_[5]) * 220) >> 14) : 1040 + ((at(way_[6]) * 80) >> 14);  // the first pane leads; of the other two one is always going as the other comes, so the room never shuts
    bow[i] = 600 + ((at(way_[6] + (uint32_t)i * 1431655765u) * 1400) >> 14);  // how far the edge falls back at its ends, 4194304ths of an LED at an LED from its middle
    sx[i] = x, sy[i] = y, s0[i] = (128 - cx) * x + (128 - cy) * y - far * 16384;
    gx[i] = -y * 2700, gy[i] = x * 2700, g0[i] = (int32_t)(lamp[i] - (uint32_t)(cx >> 8) * (uint32_t)gx[i] - (uint32_t)(cy >> 8) * (uint32_t)gy[i]);
  }
  if (hue != k_[3]) {
    hue = k_[3];
    const int32_t u = imin(1023, (k_[3] + 256) * 2), c = u >> 8;
    ramp(one, WARM[c], WARM[c + 1], u & 255), ramp(two, COOL[c], COOL[c + 1], u & 255);
  }
  for (int32_t v = 0; v < H_; v++) {
    memset(a_, 0, sizeof(a_)), memset(b_, 0, sizeof(b_));
    for (int32_t i = NP - 1; i >= 0; i--) {
      int32_t *to = KIND[i] ? b_ : a_, *no = KIND[i] ? a_ : b_;
      const int32_t x = sx[i], y = sy[i], bright = lit[i], from = i ? 256 : 0, bend = bow[i];
      const int32_t along = (y * (cx >> 8) + x * (v - (cy >> 8))) >> 10, more = -((((y * y) >> 14) * bend) >> 13);  // how far along the edge this row begins, 16ths of an LED; the edge bows by the square of it
      uint32_t dx = (uint32_t)(x * 256 + ((((along * y) >> 9) * bend) >> 8) + (more >> 1));
      uint32_t d = (uint32_t)s0[i] + (uint32_t)(v * y * 256) - (uint32_t)(((along * along) >> 8) * bend), g = (uint32_t)g0[i] + (uint32_t)v * (uint32_t)gy[i];
      const uint32_t du = (uint32_t)gx[i];
      for (int32_t u = 0; u < W_; u++, d += dx, dx += (uint32_t)more, g += du) {
        const int32_t m = ((int32_t)d >> 19) + NEAR;
        if (m < 0) continue;
        const int32_t t = imax(0, ((GLOW[from + (int32_t)(g >> 24)] * bright) >> 10) - ((imax(0, m - NEAR) * fall) >> 9)), l = (t * (t + 600) * 38) >> 16;  // the light eases off from the edge into the dark, and where the lamp is weak it does not go as far
        if (m >= WHOLE) to[u] = l, no[u] = 0;
        else to[u] = ((to[u] * KEEP[m]) >> 8) + ((((l * RIM[m]) >> 10) * EDGE[m]) >> 8), no[u] = (no[u] * KEEP[m]) >> 8;
      }
    }
    for (int32_t u = 0; u < W_; u++) {
      if (!(a_[u] | b_[u])) continue;
      const uint32_t p = one[imin(1023, a_[u])], q = two[imin(1023, b_[u])];
      const uint32_t c = !q ? p : !p ? q : (over(p >> 16, q >> 16) << 16) | (over((p >> 8) & 255, (q >> 8) & 255) << 8) | over(p & 255, q & 255);
      if (c) PFCanvas::setPixel(u, v, (uint8_t)(c >> 16), (uint8_t)(c >> 8), (uint8_t)c);
    }
  }
  PFCanvas::present();
}
}  // namespace BreathingRoom
