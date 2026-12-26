// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Common Ground
// Author:  patternflow-lab
// Lineage: original, pattern round 720; flat discs leaning in space and drawn as the ellipses they are seen as, by how far each LED is inside the edge, and the light of two of them multiplied
// Twin:    incoming/pattern-study/patterns/common-ground.js (the JavaScript is the source of truth)
//
// The device's copy of Common Ground, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. A pane is worked out once a frame, as the three numbers of its
// ellipse: three square roots and six divides for each. The panel is then drawn a
// row at a time into two lines of 64 sums, one of rose light and one of green. A
// row of a pane costs one square root and one divide to find where the pane
// begins and ends there, so an LED outside it costs nothing. An LED well
// inside is seven products and one look-up, for how much of the lamp it sees.
// Within five LEDs of the edge it is a few more: how far the edge is, by the
// ellipse's own sum over its slope, and what the rim holds there. The two lines
// are multiplied and the colour mixed once an LED, at the end of the row.
// Nothing here is a float but the knobs, and nothing is allocated after setup().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace CommonGround {
const char* NAME = "Common Ground";
const char* const KNOB_LABELS[4] = {"Facing", "Panes", "Meet", "Film"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W_ = FRAME_W, H_ = FRAME_H, TICK = 16667, MOST = 7, ANGLES = 30, LIT = 2048;  // microseconds, 60 ticks a second; how many panes at most
constexpr int32_t WIDE[MOST] = {6900, 7500, 6300, 5700, 6500, 5000, 5300};  // half the width of each pane, 256ths of an LED
constexpr int32_t COOL[MOST] = {1, 0, 0, 1, 1, 0, 0};  // which of them are green
constexpr int32_t SIDE[MOST] = {1500, -1400, -1700, 1900, 1800, -1700, -1600}, ROAM[MOST] = {900, 1100, 1000, 900, 1000, 800, 900}, STRAY[MOST] = {1500, 1700, 1900, 1800, 1600, 1500, 1500};  // how far to the side each hangs, and how far it strays up and down, and across
constexpr int32_t DOWN[MOST] = {5, 3, 1, 0, 2, 4, 6}, ORDER[MOST] = {0, 1, 2, 3, 4, 5, 6};  // who hangs under whom, and who turns first when they are flicked
constexpr uint32_t ROSE[5] = {0x000000, 0x24131a, 0x7c4456, 0xd48c98, 0xffe2e2};  // what a level of light looks like where rose is the stronger
constexpr uint32_t JADE[5] = {0x000000, 0x0f1e18, 0x36624f, 0x80b49c, 0xdcf6ea};  // where green is
constexpr uint32_t CREAM[5] = {0x000000, 0x221c16, 0x746452, 0xdcc4a6, 0xfff6e4};  // and where there is as much of the one as of the other
constexpr uint32_t GO[ANGLES] = {3460000, 2950000, 4040000, 3220000, 4330000, 3640000, 3890000, 1920000, 2290000, 2760000, 2090000, 3060000, 2490000, 2610000, 1550000, 1790000, 2110000, 1640000, 2440000, 1940000, 2260000, 3720000, 0u - 3370000u, 4480000, 0u - 4000000u, 4770000, 0u - 4260000u, 4130000, 1070000, 830000};  // the slow angles, 4294967296ths of a turn in a tick: how far each pane leans, where it is across, where it is up and down, which way it leans, which side the light is on, and where the row is drawn together
constexpr uint32_t FROM[ANGLES] = {310000000u, 1900000000u, 3000000000u, 800000000u, 2500000000u, 1100000000u, 3600000000u, 600000000u, 2300000000u, 3700000000u, 1300000000u, 400000000u, 3100000000u, 1700000000u, 700000000u, 2900000000u, 1800000000u, 3900000000u, 200000000u, 2200000000u, 1200000000u, 400000000u, 1500000000u, 2700000000u, 3300000000u, 900000000u, 3500000000u, 2100000000u, 0u, 2100000000u};  // where they start

float facingK = 0.0f, panesK = 2.0f, meetK = 0.0f, filmK = 0.06f;  // where the Lab opens them

static uint32_t *ONE = nullptr, *TWO = nullptr, *BOTH = nullptr;
static int16_t SIN[1025], EDGE[256], RIM[256], LAMP[512], UNDER[193];
static uint16_t PART[LIT];
static int32_t k_[4], want[4], wait_[MOST], owed[MOST], acc = 0;
static uint32_t ph[ANGLES];
static bool first = true;

struct Pane {
  int32_t* to;  // the line its light goes into
  int32_t up, r, cx, cy, a, b, c, inv, gain, all, skew, led, deep;  // whether the light is from below or from above, half its width, its middle, the three numbers of its ellipse, one over its width, how bright it is, and what a row of it needs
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
  if (ONE && !TWO) TWO = ramp(JADE);
  if (TWO && !BOTH) BOTH = ramp(CREAM);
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
  for (int32_t i = 0; i < 512; i++) LAMP[i] = (int16_t)(((i * i) >> 9));  // the light on the glass, from the dark side to the lit one
  for (int32_t i = 0; i < LIT; i++) PART[i] = (uint16_t)65536 / imax(2, i);
  for (int32_t i = 0; i < MOST; i++) wait_[i] = -1, owed[i] = 0;
  first = true, acc = 0;
}

static void step() {
  for (int32_t i = 0; i < 4; i++) {
    const int32_t d = want[i] - k_[i], e = d >> 3;
    k_[i] += e ? e : d > 0 ? 1 : 0;
  }
  for (int32_t i = 0; i < ANGLES; i++) ph[i] += GO[i];
  for (int32_t i = 0; i < MOST; i++) {  // a flick goes out from the middle, and each pane turns all the way over once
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
  int32_t rose[W_], jade[W_];
  Pane panes[MOST];
  int32_t n = 0;
  const int32_t lx = (sin14((int32_t)(ph[28] >> 16)) * 11000) >> 14, many = k_[1] < 512 ? 2 * k_[1] + 256 : k_[1] + 768, apart = 1720 - ((k_[2] * (k_[2] < 0 ? 400 : 700)) >> 8) - ((imax(0, 512 - k_[1]) * 480) >> 8), film = 60 + ((k_[3] * (k_[3] < 0 ? 60 : 110)) >> 8);  // which side the light is on; three panes, five, seven; how far apart they hang, and three hang nearer; how much a pane shows alone
  for (int32_t z = 0, over = 0; z < MOST; z++) {
    const int32_t i = DOWN[z], on = clip(many - i * 256, 0, 256), place = (((over + (on >> 1)) * 4096) / many);  // how far down the row, 4096ths
    if (!on) continue;
    over += on;
    const int32_t w = (int32_t)(ph[29] >> 16) + place * 9, swell = sin14(w), r = ((WIDE[i] - (((k_[1] - 512) * WIDE[i]) >> 11)) * (4096 + ((swell * 640) >> 14))) >> 12;  // the more there are, the smaller; and where the row is drawn together they are larger
    const int32_t cx = SIDE[i] + ((sin14((int32_t)(ph[7 + i] >> 16)) * STRAY[i]) >> 14), cy = (((place - 2048) * apart) >> 8) + ((sin14(w + 16384) * 1400) >> 14) + ((sin14((int32_t)(ph[14 + i] >> 16)) * ROAM[i]) >> 14);
    const int32_t lean = 8000 + ((sin14((int32_t)(ph[i] >> 16)) * 2300) >> 14), tip = k_[0] < 0 ? mix(lean, 12000 + (lean >> 3), -k_[0]) : mix(lean, 3000 + (lean >> 3), k_[0]);  // how far it leans, 16384ths of a quarter turn
    const int32_t turn = tip + owed[i], flat = sin14(turn + 16384), face = root(flat * flat + 3000000), away = iabs(sin14(turn));  // how much of it faces you, how much is turned away
    const int32_t slant = ((away * 4096) / face);  // how far the depth of a point on it runs per LED, Q12
    const int32_t b = (int32_t)(ph[21 + i] >> 16), kx = (slant * (sin14(b + 16384) >> 2)) >> 12, ky = (slant * (sin14(b) >> 2)) >> 12;  // and which way
    // The pane is where a*x*x + 2*b*x*y + c*y*y < 1, with x and y in half widths.
    const int32_t a = 1024 + ((kx * kx) >> 14), bb = (kx * ky) >> 14, c = 1024 + ((ky * ky) >> 14), inv = (268435456 / r);  // Q10
    const int32_t thin = imax(256, (r * face) >> 14), five = imin(4096, (4915200 / thin)), core = root(16777216 + five * five) - five;  // half its short side, five LEDs of it, Q12, and how far out the light of the edge no longer reaches
    const int32_t gain = ((80000 / root((imin(256, face >> 6) + 40) << 8)) * on) >> 8;  // the light gathers as it narrows
    panes[n++] = {COOL[i] ? jade : rose, COOL[i] ? -11000 : 11000, r, 8064 + cx, 16256 + cy, a, bb, c, inv, gain, a + c - 1024, ((-bb * 256) / a), inv >> 8, 4096 - ((core * core) >> 12)};
  }
  for (int32_t y = 0; y < H_; y++) {
    for (int32_t x = 0; x < W_; x++) rose[x] = 0, jade[x] = 0;
    for (int32_t i = 0; i < n; i++) {
      const Pane& o = panes[i];
      const int32_t dy = y * 256 - o.cy;
      if (iabs(dy) > o.r + 256) continue;
      const int32_t Y = (dy * o.inv) >> 16, in1 = imax(0, iabs(Y) - o.led), D = o.a * 16 - ((((in1 * in1) >> 12) * o.all) >> 8);  // the row in half widths, Q12, and how much of the pane is on it, Q14
      if (D <= 0) continue;
      const int32_t half = ((root(D) * o.r * 8) / o.a) + 384 + iabs(o.skew), mid = o.cx + ((o.skew * dy) >> 8), x0 = imax(0, (mid - half) >> 8), x1 = imin(W_ - 1, (mid + half + 255) >> 8);
      const int32_t a = o.a, b = o.b, bY = b * Y, cY = o.c * Y, r = o.r, gain = o.gain, left = o.cx, inv = o.inv, deep = o.deep, shine = Y * o.up;
      int32_t* const to = o.to;
      for (int32_t x = x0; x <= x1; x++) {
        const int32_t X = ((x * 256 - left) * inv) >> 16, u = (a * X + bY) >> 10, v = (b * X + cY) >> 10;  // half the slope of the sum
        if (iabs(u) > 90000 || iabs(v) > 90000) continue;
        const int32_t F = 4096 - ((X * u + Y * v) >> 12);  // 4096 in the middle, 0 at the edge
        const int32_t l = LAMP[clip(310 + ((((X * lx + shine) >> 12) * 5) >> 8), 0, 511)];  // from below on the rose ones, from above on the green, and from one side on both
        if (F > deep) {
          to[x] += (l * gain) >> 8;
          continue;
        }
        const int32_t g = imax(1, ((u >> 3) * (u >> 3) + (v >> 3) * (v >> 3)) >> 6), m = (31 - __builtin_clz((uint32_t)g)) & ~1, q = m >= 6 ? g >> (m - 6) : g << (6 - m);  // 64 to 255
        const int32_t d = (imax(-16384, F) * ((r * UNDER[q - 64]) >> 13)) >> (10 + (m >> 1));  // LEDs inside the edge, 32nds
        if (d <= -29) continue;
        const int32_t j = imin(255, d + 32);
        to[x] += (((EDGE[j] * (l + ((RIM[j] * (l + 90)) >> 8))) >> 8) * gain) >> 8;
      }
    }
    for (int32_t x = 0; x < W_; x++) {
      const int32_t p = rose[x], b = jade[x], v = imin(LIT - 1, (((p * 2 + b * 3) * film) >> 9) + ((p * b * 3) >> 11));  // little of either, and much of the two together
      if (v < 24) continue;  // under what the panel shows
      const int32_t s = p + b < LIT ? 0 : 3, q = imin(512, ((b >> s) * PART[imin(LIT - 1, (p + b) >> s)]) >> 7);  // how much of the light is green, 512ths
      const uint32_t c = q < 256 ? blend(ONE[v], BOTH[v], (uint32_t)q) : blend(BOTH[v], TWO[v], (uint32_t)(q - 256));
      PFCanvas::setPixel(x, y, (uint8_t)(c >> 16), (uint8_t)(c >> 8), (uint8_t)c);
    }
  }
  PFCanvas::present();
}
}  // namespace CommonGround
