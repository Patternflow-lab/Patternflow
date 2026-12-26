// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Full Circle
// Author:  patternflow-lab
// Lineage: original, pattern round 720; flat discs leaning in space and drawn as the ellipses they are seen as, by how far each LED is inside the edge
// Twin:    incoming/pattern-study/patterns/full-circle.js (the JavaScript is the source of truth)
//
// The device's copy of Full Circle, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. A pane is worked out once a frame, as the three numbers of its
// ellipse: a square root and four divides for each. The panel is then drawn a
// row at a time into two lines of 64 sums, one of rose light and one of blue. A
// row of a pane costs one square root and one divide to find where the pane
// begins and ends there, so an LED outside it costs nothing. An LED inside is
// about a dozen products and three look-ups: how far it is from the edge, by
// the ellipse's own sum over its slope, and how much of the lamp it sees. The
// colour is mixed once an LED, at the end of the row. Nothing here is a float
// but the knobs, and nothing is allocated after setup().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace FullCircle {
const char* NAME = "Full Circle";
const char* const KNOB_LABELS[4] = {"Facing", "Panes", "Meet", "Film"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W_ = FRAME_W, H_ = FRAME_H, TICK = 16667, MOST = 7, ANGLES = 29, LIT = 2048;  // microseconds, 60 ticks a second; how many panes at most
constexpr int32_t WIDE[MOST] = {6700, 6000, 5000, 4700, 2600, 2800, 2900};  // half the width of each pane, 256ths of an LED
constexpr int32_t COOL[MOST] = {0, 1, 0, 1, 1, 1, 0};  // which of them are blue
constexpr int32_t HOME_[MOST] = {-4300, 3200, 10000, -10300, 6500, -6700, 700};  // where each hangs, 256ths of an LED under the middle
constexpr int32_t LIFT[MOST] = {-5400, 3900, 11700, -11600, 8300, -8300, -900};  // and where when they are apart
constexpr int32_t SIDE[MOST] = {500, -900, 1100, 1900, -4000, -4000, 4600}, ROAM[MOST] = {1500, 1700, 1500, 1300, 1700, 1900, 2000}, STRAY[MOST] = {1300, 1500, 2200, 2600, 1900, 1900, 1700};  // how far to the side, and how far each strays up and down, and across
constexpr int32_t ORDER[MOST] = {1, 2, 4, 0, 6, 3, 5};  // who turns first when they are flicked
constexpr uint32_t ROSE[5] = {0x000000, 0x24141a, 0x744456, 0xd07c98, 0xffdce8};  // what a level of the rose glass's light looks like
constexpr uint32_t BLUE_[5] = {0x000000, 0x121b1d, 0x34575c, 0x70a4ac, 0xd8f2f6};  // and of the blue's
constexpr uint32_t PEARL[5] = {0x000000, 0x201c1e, 0x685d60, 0xb8a9ac, 0xf8f1ee};  // and where there is as much of the one as of the other
constexpr uint32_t GO[ANGLES] = {2770000, 2360000, 3230000, 2580000, 3470000, 2910000, 3110000, 1540000, 1830000, 2210000, 1670000, 2450000, 1990000, 2090000, 1240000, 1430000, 1690000, 1310000, 1950000, 1550000, 1810000, 2980000, 0u - 2700000u, 3590000, 0u - 3200000u, 3820000, 0u - 3410000u, 3310000, 1070000};  // the slow angles, 4294967296ths of a turn in a tick: how far each pane leans, where it is across, where it is up and down, which way it leans, and where the light is
constexpr uint32_t FROM[ANGLES] = {310000000u, 1900000000u, 3000000000u, 800000000u, 2500000000u, 1100000000u, 3600000000u, 600000000u, 2300000000u, 3700000000u, 1300000000u, 400000000u, 3100000000u, 1700000000u, 700000000u, 2900000000u, 1800000000u, 3900000000u, 200000000u, 2200000000u, 1200000000u, 400000000u, 1500000000u, 2700000000u, 3300000000u, 900000000u, 3500000000u, 2100000000u, 0u};  // where they start

float facingK = 0.0f, panesK = 2.0f, meetK = 0.0f, filmK = 0.06f;  // where the Lab opens them

static uint32_t *ONE = nullptr, *TWO = nullptr, *BOTH = nullptr;
static int16_t SIN[1025], EDGE[256], RIM[256], LAMP[512], UNDER[193];
static uint16_t PART[LIT];
static int32_t k_[4], want[4], wait_[MOST], owed[MOST], acc = 0;
static uint32_t ph[ANGLES];
static bool first = true;

struct Pane {
  int32_t* to;  // the line its light goes into
  int32_t up, r, cx, cy, a, b, c, inv, gain, all, skew, led, deep;  // which lamp it sees, half its width, its middle, the three numbers of its ellipse, one over its width, how bright it is, and what a row of it needs
};

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t iabs(int32_t v) { return v < 0 ? -v : v; }
static inline int32_t mix(int32_t a, int32_t b, int32_t t) { return a + (((b - a) * t) >> 8); }
static inline int32_t sin14(int32_t a) {
  const int32_t i = (a >> 6) & 1023;
  return SIN[i] + (((SIN[i + 1] - SIN[i]) * (a & 63)) >> 6);
}
static uint32_t hash(uint32_t n) {
  uint32_t h = (n * 374761393u) ^ 0x5bd1e995u;
  h = (h ^ (h >> 13)) * 1103515245u;
  return h ^ (h >> 16);
}
static int32_t root(int32_t of) {
  const uint32_t v = (uint32_t)of;
  uint32_t r = 0;
  for (uint32_t b = v ? 1u << ((31 - __builtin_clz(v)) >> 1) : 0u; b; b >>= 1)
    if ((r + b) * (r + b) <= v) r += b;
  return (int32_t)r;
}
static int32_t ease(int32_t a, int32_t b, int32_t v) {
  const int32_t u = clip(imax(0, v - a) * 256 / (b - a), 0, 256);
  return (u * u * (768 - 2 * u)) >> 16;
}
// The colours of a sum of light, which saturates the way film does.
static uint32_t* ramp(const uint32_t* S) {
  uint32_t* C = (uint32_t*)PFMem::alloc(LIT * sizeof(uint32_t));
  uint32_t e = 16777216;
  for (int32_t i = 0; C && i < LIT; i++) {
    const int32_t light = 1023 - (int32_t)(((uint64_t)e * 1023) / 16777216), n = light >> 8, f = light & 255;
    e = (uint32_t)(((uint64_t)e * 65392) / 65536);
    C[i] = 0;
    for (int32_t b = 16; b >= 0; b -= 8) {
      const int32_t p = (S[n] >> b) & 255, q = (S[n + 1] >> b) & 255;
      C[i] = (C[i] << 8) | (uint32_t)(p + (((q - p) * f) >> 8));
    }
  }
  return C;
}

void setup() {
  if (!ONE) ONE = ramp(ROSE);
  if (ONE && !TWO) TWO = ramp(BLUE_);
  if (TWO && !BOTH) BOTH = ramp(PEARL);
  if (!BOTH) return;
  for (int32_t i = 0; i <= 512; i++) {  // Bhaskara's rational sine
    const int32_t v = i * (512 - i), q = (int32_t)(((int64_t)v * 262144) / (1310720 - 4 * v));
    SIN[i] = (int16_t)q, SIN[i + 512] = (int16_t)-q;
  }
  for (int32_t i = 0; i < 193; i++) UNDER[i] = (int16_t)(4194304 / root((i + 64) << 12));  // one over the root of 1 to 4 in 64ths: 8192 for 1
  for (int32_t i = 0; i < 256; i++) {
    EDGE[i] = (int16_t)ease(-29, 29, i - 32);  // how much of an LED the glass covers, from an LED outside the edge inward, 32nds of an LED; 256ths
    RIM[i] = (int16_t)((ease(-20, 38, i - 32) * (256 - ease(40, 150, i - 32))) >> 8);  // the light the edge itself holds
  }
  for (int32_t i = 0; i < 512; i++) LAMP[i] = (int16_t)((i * i) >> 9);  // the light on the glass, from the dark side to the lit one
  for (int32_t i = 0; i < LIT; i++) PART[i] = (uint16_t)imin(65535, 65536 / imax(1, i));
  for (int32_t i = 0; i < MOST; i++) wait_[i] = -1, owed[i] = 0;
  first = true, acc = 0;
}

static void step() {
  for (int32_t i = 0; i < 4; i++) {
    const int32_t d = want[i] - k_[i], e = d >> 3;
    k_[i] += e ? e : d > 0 ? 1 : 0;
  }
  for (int32_t i = 0; i < ANGLES; i++) ph[i] += GO[i];
  for (int32_t i = 0; i < MOST; i++) {  // a flick goes round them, and each pane turns all the way over once
    if (wait_[i] >= 0 && !wait_[i]--) owed[i] += 65536;
    owed[i] -= (owed[i] + 63) >> 6;
  }
}

void update(float dt, const InputFrame& input) {
  if (!BOTH) return;
  static float* const knob[4] = {&facingK, &panesK, &meetK, &filmK};
  static const float RANGE[4][2] = {{-1.0f, 1.0f}, {1.0f, 4.0f}, {-1.0f, 1.0f}, {-1.0f, 1.0f}};
  for (int32_t i = 0; i < 4; i++) {
    const float lo = RANGE[i][0], hi = RANGE[i][1];
    PFParams::apply(input, i, knob[i], lo, hi, (hi - lo) / 48.0f);
    want[i] = clip(PFMath::ifloor(*knob[i] * 256.0f + 0.5f), i == 1 ? 256 : -256, i == 1 ? 1024 : 256);
  }
  if (first) {
    first = false;
    const uint32_t seed = esp_random();
    for (uint32_t i = 0; i < (uint32_t)ANGLES; i++) ph[i] = FROM[i] + (hash(seed + i) >> 5);  // near the pose it opens best in, never quite the same
    for (int32_t i = 0; i < 4; i++) k_[i] = want[i];
  }
  if (input.btnPressed[0])
    for (int32_t i = 0; i < MOST; i++) wait_[i] = ORDER[i] * 9;
  acc += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  while (acc >= TICK) acc -= TICK, step();
}

static inline uint32_t blend(uint32_t a, uint32_t b, uint32_t t) {  // of two colours, 256ths
  return ((((a & 0xff00ffu) * (256u - t) + (b & 0xff00ffu) * t) >> 8) & 0xff00ffu) | ((((a & 0xff00u) * (256u - t) + (b & 0xff00u) * t) >> 8) & 0xff00u);
}

void draw() {
  if (!BOTH) return;
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  int32_t rose[W_], blue[W_];
  Pane panes[MOST];
  int32_t n = 0;
  const int32_t far = imax(0, -k_[2]), near = imax(0, k_[2]), glass = 256 + ((k_[3] * (k_[3] < 0 ? 256 : 200)) >> 8) - ((near * 140) >> 8), hoop = 150 - ((k_[3] * 90) >> 8);
  const int32_t lx = 5200 + ((sin14((int32_t)(ph[28] >> 16)) * 7400) >> 14), many = k_[1] < 512 ? 2 * k_[1] + 256 : k_[1] + 768;  // three, five, seven
  for (int32_t i = 0; i < MOST; i++) {
    const int32_t on = clip(many - i * 256, 0, 256);
    if (!on) continue;
    const int32_t r = mix(WIDE[i] - (((k_[1] - 512) * WIDE[i]) >> 11), 3400 + (WIDE[i] >> 1), near);  // the more there are, the smaller
    int32_t cx = SIDE[i] + ((sin14((int32_t)(ph[7 + i] >> 16)) * STRAY[i]) >> 14), cy = (sin14((int32_t)(ph[14 + i] >> 16)) * ROAM[i]) >> 14;
    cx = mix(mix(cx, cx >> 1, near), (cx * 3) >> 1, far), cy = mix(mix(HOME_[i] + cy, (HOME_[i] >> 2) + (cy >> 1), near), LIFT[i] + (cy >> 1), far);
    const int32_t lean = 7700 + ((sin14((int32_t)(ph[i] >> 16)) * 3300) >> 14), tip = k_[0] < 0 ? mix(lean, 12000 + (lean >> 3), -k_[0]) : mix(lean, 3000 + (lean >> 3), k_[0]);  // how far it is tipped, 16384ths of a quarter turn, on K1
    const int32_t turn = tip + owed[i], flat = sin14(turn + 16384), face = root(flat * flat + 3000000), away = iabs(sin14(turn));  // how much of it faces you, how much is turned away
    const int32_t slant = (away * 4096) / face;  // how far the depth of a point on it runs per LED, Q12
    const int32_t t = (int32_t)(ph[21 + i] >> 16), kx = (slant * (sin14(t + 16384) >> 2)) >> 12, ky = (slant * (sin14(t) >> 2)) >> 12;  // and which way
    const int32_t open = imin(256, face >> 6);
    // The pane is where a*x*x + 2*b*x*y + c*y*y < 1, with x and y in half widths.
    Pane& o = panes[n++];
    o.to = COOL[i] ? blue : rose, o.up = COOL[i] ? -5 : 5, o.r = r, o.cx = 8064 + cx, o.cy = 16256 + cy;
    o.a = 1024 + ((kx * kx) >> 14), o.b = (kx * ky) >> 14, o.c = 1024 + ((ky * ky) >> 14), o.inv = 268435456 / r;  // Q10
    o.gain = ((80000 / root((open + 40) << 8)) * on) >> 8;  // the light gathers as it narrows
    o.all = o.a + o.c - 1024, o.skew = (-o.b * 256) / o.a, o.led = o.inv >> 8;
    const int32_t thin = imax(256, (r * face) >> 14), five = imin(4096, 4915200 / thin), core = root(16777216 + five * five) - five;  // half its short side, five LEDs of it, Q12, and how far out the light of the edge no longer reaches
    o.deep = 4096 - ((core * core) >> 12);
  }
  for (int32_t y = 0; y < H_; y++) {
    for (int32_t x = 0; x < W_; x++) rose[x] = 0, blue[x] = 0;
    for (int32_t i = 0; i < n; i++) {
      const Pane& o = panes[i];
      const int32_t dy = y * 256 - o.cy;
      if (iabs(dy) > o.r + 256) continue;
      const int32_t Y = (dy * o.inv) >> 16, in1 = imax(0, iabs(Y) - o.led), D = o.a * 16 - ((((in1 * in1) >> 12) * o.all) >> 8);  // the row in half widths, Q12, and how much of the pane is on it, Q14
      if (D <= 0) continue;
      const int32_t half = (root(D) * o.r * 8) / o.a + 384 + iabs(o.skew), mid = o.cx + ((o.skew * dy) >> 8), x0 = imax(0, (mid - half) >> 8), x1 = imin(W_ - 1, (mid + half + 255) >> 8);
      const int32_t a = o.a, b = o.b, bY = b * Y, cY = o.c * Y, r = o.r, up = o.up, gain = o.gain, left = o.cx, inv = o.inv, deep = o.deep, shine = Y * 13000;
      int32_t* const to = o.to;
      for (int32_t x = x0; x <= x1; x++) {
        const int32_t X = ((x * 256 - left) * inv) >> 16, u = (a * X + bY) >> 10, v = (b * X + cY) >> 10;  // half the slope of the sum
        if (iabs(u) > 90000 || iabs(v) > 90000) continue;
        const int32_t F = 4096 - ((X * u + Y * v) >> 12);  // 4096 in the middle, 0 at the edge
        const int32_t l = LAMP[clip(250 + ((((X * lx + shine) >> 12) * up) >> 8), 0, 511)];  // from below on the rose ones, from above on the blue
        if (F > deep) {
          to[x] += ((((6 + l) * glass) >> 8) * gain) >> 8;
          continue;
        }
        const int32_t g = imax(1, ((u >> 3) * (u >> 3) + (v >> 3) * (v >> 3)) >> 6), m = (31 - __builtin_clz((uint32_t)g)) & ~1, q = m >= 6 ? g >> (m - 6) : g << (6 - m);  // 64 to 255
        const int32_t d = (imax(-16384, F) * ((r * UNDER[q - 64]) >> 13)) >> (10 + (m >> 1));  // LEDs inside the edge, 32nds
        if (d <= -29) continue;
        const int32_t j = imin(255, d + 32);
        to[x] += (((EDGE[j] * ((((6 + l) * glass) >> 8) + ((((RIM[j] * (l + 20)) >> 8) * hoop) >> 8))) >> 8) * gain) >> 8;
      }
    }
    for (int32_t x = 0; x < W_; x++) {
      const int32_t p = rose[x], b = blue[x], v = imin(LIT - 1, p > b ? p + (b >> 1) : b + (p >> 1));  // the second light counts for half, so nothing burns where they cross
      if (v < 24) continue;  // under what the panel shows
      const int32_t s = p + b < LIT ? 0 : 3, q = imin(512, ((b >> s) * PART[imin(LIT - 1, (p + b) >> s)]) >> 7);  // how much of the light is blue, 512ths
      const uint32_t c = q < 256 ? blend(ONE[v], BOTH[v], (uint32_t)q) : blend(BOTH[v], TWO[v], (uint32_t)(q - 256));
      PFCanvas::setPixel(x, y, (uint8_t)(c >> 16), (uint8_t)(c >> 8), (uint8_t)c);
    }
  }
  PFCanvas::present();
}
}  // namespace FullCircle
