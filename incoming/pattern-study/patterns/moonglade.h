// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Moonglade
// Author:  patternflow-lab
// Lineage: original, pattern round 718; the glitter path: nine trains of waves in perspective, and an LED is lit by how nearly the water there is tilted to send the moon to the eye
// Twin:    incoming/pattern-study/patterns/moonglade.js (the JavaScript is the source of truth)
//
// The device's copy of Moonglade, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. A row of the panel is one distance over the water. The row works out
// where each of the nine trains of waves stands at its left edge, how far it
// turns from one LED to the next and how steep it still looks from there: two
// divides a train, and a train too fine to see is left out. The trains are
// added up at every fourth LED, one look-up in the sine table and two
// multiplies each, and what they add up to runs straight between. An LED then
// squares two slopes. Water that is turned away from the moon stops there, and
// the rest looks up how much of the moon it sends to the eye, and the colour.
// A stone's ring adds two look-ups and a few multiplies on the rows it
// crosses. Nothing here is a float but the knobs, and nothing is allocated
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

namespace Moonglade {
const char* NAME = "Moonglade";
const char* const KNOB_LABELS[4] = {"Breeze", "Swell", "Eye", "Moon"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W_ = FRAME_W, H_ = FRAME_H, TICK = 16667, WAVES = 9, RINGS = 3;  // microseconds, 60 ticks a second; how many trains of waves, and how many rings at once
constexpr uint32_t HIGH_[5] = {0x000000, 0x060a11, 0x2d3e58, 0x97a5b6, 0xf8ecda};    // what a level of the high moon looks like
constexpr uint32_t LOW_[5] = {0x000000, 0x140c0d, 0x48302c, 0xa07662, 0xe8caa8};     // and of the moon just up
constexpr int32_t LONG_[WAVES] = {87, 148, 210, 271, 333, 394, 456, 517, 579};  // how many waves of a train there are to a stretch of water, 256ths
constexpr int32_t SIDE[WAVES] = {-60, 170, -140, 90, 210, -200, 40, 150, -100};  // how much a train comes from the side, 1024ths
constexpr int32_t TALL[WAVES] = {512, 371, 291, 239, 203, 177, 156, 140, 127};  // how steep it is, 1024ths
constexpr uint32_t GO[4] = {860000, 1490000, 610000, 1130000};  // the slow angles, 4294967296ths of a turn in a tick

float breezeK = 0.0f, swellK = 2.0f, eyeK = 0.0f, moonK = 0.06f;  // where the Lab opens them

static uint32_t *HI = nullptr, *LO = nullptr, *moon = nullptr;
static int16_t SIN[1025], BELL[1024], RING[257], HUSH[257];
static int32_t k_[4], want[4], age[RINGS], next_ = 0, stir = 0, hue = -1, acc;
static uint32_t ph[4], wave[WAVES];
static bool first = true;

struct Ring {
  int32_t R, dv, r, one, amp;  // its radius, how far this row is from its middle, what an LED is here to an LED there, one over the radius, and how steep it is
};

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t iabs(int32_t v) { return v < 0 ? -v : v; }
static inline int32_t sin14(int32_t a) {
  const int32_t i = (a >> 6) & 1023;
  return SIN[i] + (((SIN[i + 1] - SIN[i]) * (a & 63)) >> 6);
}
static uint32_t hash(uint32_t n) {
  uint32_t h = (n * 374761393u) ^ 0x5bd1e995u;
  h = (h ^ (h >> 13)) * 1103515245u;
  return h ^ (h >> 16);
}
static uint32_t* ramp(const uint32_t* S) {
  uint32_t* C = (uint32_t*)PFMem::alloc(1024 * sizeof(uint32_t));
  for (int32_t i = 0; C && i < 1024; i++) {
    const int32_t n = i >> 8, f = i & 255;
    C[i] = 0;
    for (int32_t b = 16; b >= 0; b -= 8) {
      const int32_t p = (S[n] >> b) & 255, q = (S[n + 1] >> b) & 255;
      C[i] = (C[i] << 8) | (uint32_t)(p + (((q - p) * f) >> 8));
    }
  }
  return C;
}
static int32_t root(int32_t v) {
  int32_t r = 0;
  for (int32_t b = 1 << 14; b; b >>= 1)
    if ((r + b) * (r + b) <= v) r += b;
  return r;
}

void setup() {
  if (!moon) {
    HI = ramp(HIGH_);
    if (HI) LO = ramp(LOW_);
    if (LO) moon = (uint32_t*)PFMem::alloc(1024 * sizeof(uint32_t));
    if (!moon) return;
  }
  for (int32_t i = 0; i <= 512; i++) {  // Bhaskara's rational sine
    const int32_t v = i * (512 - i), q = (int32_t)(((int64_t)v * 262144) / (1310720 - 4 * v));
    SIN[i] = (int16_t)q, SIN[i + 512] = (int16_t)-q;
  }
  for (int32_t i = 0, e = 16777216; i < 1024; i++) BELL[i] = (int16_t)(e >> 14), e -= e >> 8;  // e to the minus a 256th of the place, 1024ths
  for (int32_t i = 0; i <= 256; i++) {  // a stone's rings across, the first one out and the rest behind it, quarters of an LED, Q14
    const int32_t d = i - 128;
    RING[i] = (int16_t)((SIN[(d * 14) & 1023] * BELL[imin(1023, (d * d) >> (d > 0 ? 2 : 5))]) >> 10);
    HUSH[i] = BELL[imin(1023, (d * d) >> (d > 0 ? 3 : 4))];  // how much of an LED's light a ring blurs there, 1024ths
  }
  for (int32_t i = 0; i < RINGS; i++) age[i] = 1 << 20;
  first = true, acc = 0, next_ = 0, stir = 0, hue = -1;
}

// How many waves there are to a stretch, 256ths.
static int32_t wide() {
  const int32_t s = k_[1] < 512 ? 100 + (((k_[1] - 256) * 170) >> 8) : 270 + (((k_[1] - 512) * 200) >> 8);
  return k_[2] > 0 ? (s * (256 + k_[2])) >> 8 : s;
}

// How far the water is tilted at one LED: to the side, and toward the eye by
// the long trains and by the short ones.
static inline void slopes(uint32_t* at, const uint32_t* by, const int32_t* side, const int32_t* tilt, int32_t m, int32_t n, int32_t& a, int32_t& b, int32_t& c) {
  int32_t i = 0;
  a = b = c = 0;
  for (; i < m; i++) {
    const int32_t v = SIN[at[i] >> 22];
    at[i] += by[i], a += v * side[i], b += v * tilt[i];
  }
  for (; i < n; i++) {
    const int32_t v = SIN[at[i] >> 22];
    at[i] += by[i], a += v * side[i], c += v * tilt[i];
  }
}

// How much of the path's own light there is so far from its middle.
static inline int32_t dim(int32_t off, int32_t turn) {
  const int32_t p = (off * turn) >> 16;
  return BELL[imin(1023, (p * p) >> 14)];
}

static void step() {
  for (int32_t i = 0; i < 4; i++) {
    const int32_t d = want[i] - k_[i], e = d >> 3;
    k_[i] += e ? e : d > 0 ? 1 : 0;
  }
  for (int32_t i = 0; i < 4; i++) ph[i] += GO[i];
  const int32_t quick = (root(wide() * 256) * (256 + stir)) >> 8;  // long waves run faster than short ones, as on deep water, and all of them for a moment after a stone
  stir -= (stir + 31) >> 5;
  for (int32_t i = 0; i < WAVES; i++) wave[i] += (uint32_t)(root(LONG_[i] * 256) * 130 * quick);
  for (int32_t i = 0; i < RINGS; i++)
    if (age[i] < 1 << 20) age[i]++;
}

void update(float dt, const InputFrame& input) {
  if (!moon) return;
  static float* const knob[4] = {&breezeK, &swellK, &eyeK, &moonK};
  static const float RANGE[4][2] = {{-1.0f, 1.0f}, {1.0f, 4.0f}, {-1.0f, 1.0f}, {-1.0f, 1.0f}};
  for (int32_t i = 0; i < 4; i++) {
    const float lo = RANGE[i][0], hi = RANGE[i][1];
    PFParams::apply(input, i, knob[i], lo, hi, (hi - lo) / 48.0f);
    want[i] = clip(PFMath::ifloor(*knob[i] * 256.0f + 0.5f), i == 1 ? 256 : -256, i == 1 ? 1024 : 256);
  }
  if (first) {
    first = false;
    const uint32_t seed = esp_random();
    for (uint32_t i = 0; i < 4; i++) ph[i] = hash(seed + i);
    for (uint32_t i = 0; i < WAVES; i++) wave[i] = hash(seed + 4 + i);
    for (int32_t i = 0; i < 4; i++) k_[i] = want[i];
  }
  if (input.btnPressed[0]) age[next_] = 0, next_ = (next_ + 1) % RINGS, stir = 640;
  acc += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  while (acc >= TICK) acc -= TICK, step();
}

// The moon's colour for how low it stands, 256ths.
static void tint(int32_t low) {
  if (hue == low) return;
  hue = low;
  for (int32_t i = 0; i < 1024; i++) {
    moon[i] = 0;
    for (int32_t b = 16; b >= 0; b -= 8) {
      const int32_t p = (HI[i] >> b) & 255, q = (LO[i] >> b) & 255;
      moon[i] = (moon[i] << 8) | (uint32_t)(p + (((q - p) * low) >> 8));
    }
  }
}

void draw() {
  if (!moon) return;
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  const int32_t p0 = (int32_t)(ph[0] >> 16), p1 = (int32_t)(ph[1] >> 16), p2 = (int32_t)(ph[2] >> 16), p3 = (int32_t)(ph[3] >> 16);
  const int32_t low = imax(0, -k_[3]), high = imax(0, k_[3]), wind = imax(0, k_[0]);
  tint(low);
  const int32_t top = 2600 - k_[2] * (k_[2] < 0 ? 31 : 36), grow = wide();  // where the far edge of the water is, 256ths of an LED
  const int32_t mid = ((17664 - top) / 102), el = imax(70, mid + 36 + ((k_[3] * 50) >> 8) + ((sin14(p0) * 26) >> 14));  // how near the middle of the panel is, and where the moon would lie on still water
  const int32_t calmer = imax(0, -k_[0]), rough = 195 - ((calmer * 80) >> 8), bend = 20 + ((k_[0] * (k_[0] < 0 ? 20 : 236)) >> 8);  // how far the path winds from side to side, 256ths
  const int32_t mx = 8300 - k_[3] * 4 + ((sin14(p1) * 500) >> 14), span = 256 + ((high * 130) >> 8) - ((low * 90) >> 8) - ((wind * 40) >> 8) - ((calmer * 70) >> 8), lum = 232 + ((sin14(p2) * 24) >> 14);
  const int32_t cy = 78, cx = 30, nc = ((cy * 256 + 1408 - top) / 102);  // where a stone falls
  for (int32_t y = 0; y < H_; y++) {
    const int32_t d = y * 256 + 128 - top;  // from the far edge
    if (d <= 0) continue;
    const int32_t z = (962592768 / (d + 1280)), near = ((d + 1280) / 102);  // how far the water of this row is, Q12, and one over it, 256ths
    const int32_t gust = (rough * (218 + ((sin14(p3 + near * 90) * 64) >> 14))) >> 8;
    int32_t n = 0, m = 0, reach = 2048, side[WAVES], tilt[WAVES];
    uint32_t at[WAVES], by[WAVES];
    for (int32_t i = 0; i < WAVES; i++) {
      const int32_t w = (LONG_[i] * grow) >> 8, u = (w * (z >> 6) * 115) >> 18;  // far waves are too fine to see one by one
      const int32_t h = (((((TALL[i] * gust) >> 8) * (256 + ((k_[0] * (i - 3) * (k_[0] < 0 ? 22 : 0)) >> 8))) >> 8) * (16777216 / (4096 + u * u))) >> 12;
      if (h < 8) continue;
      by[n] = (uint32_t)((w * SIDE[i] * 22) >> 10) * (uint32_t)z, at[n] = (uint32_t)(w * 2249) * (uint32_t)z + wave[i] - by[n] * 32u;
      side[n] = (h * SIDE[i]) >> 10, reach += (iabs(side[n]) * 563) >> 8, tilt[n++] = h;
      if (i < 4) m = n;
    }
    const int32_t turn = (67108864 / (((4400 + near * 19) * span) >> 8)), az0 = (near - el) * 3;  // one over how wide the path is here
    const int32_t keen = 256 + ((imin(near - ((imin(0, k_[2]) * 60) >> 8), 235 - ((imax(0, k_[2]) * 60) >> 8)) * (900 - wind)) >> 8), edge = imin(256, (d * 9) >> 8);  // the far edge is lost in the dark
    const int32_t steep = 300 + near * 7, dark = (4190208 / keen), lost = imax(0, 256 - near), slip = (((((sin14(d * 13 + p0) * 800) >> 14) + ((sin14(d * 29 - p2 * 3) * 520) >> 14)) * (90 + lost)) >> 8) + ((((sin14(d * 4 + p1 * 2) * bend) >> 8) * 3300) >> 14), calm = 256 - (((sin14(d * 21 + p1 * 2) + sin14(d * 9 - p3) + 32768) * 200) >> 24), bright = ((edge * calm) >> 8) * lum;
    int32_t rings = 0;
    Ring o[RINGS];
    for (int32_t i = 0; i < RINGS; i++) {
      const int32_t R = 16 + ((age[i] * 9) >> 2), r = ((nc * 256) / near), dv = ((y - cy) * r * 13) >> 8;  // the ring's radius, eighths of an LED
      if (age[i] >= 420 || iabs(dv) > R + 256) continue;
      o[rings].R = R, o[rings].dv = dv, o[rings].r = r, o[rings].one = (65536 / R), o[rings].amp = (imin(age[i] * 40, 1700) * (420 - age[i])) >> 9, reach += o[rings].amp * 3;
      rings++;
    }
    const int32_t half = ((reach << 8) / turn) + 1, on = (mx + slip) >> 8, x0 = imax(0, on - half) & ~3, x1 = imin(W_ - 1, on + half);
    for (int32_t i = 0; i < n; i++) at[i] += by[i] * (uint32_t)x0, by[i] <<= 2;
    int32_t a, b, c, a4, b4, c4;
    slopes(at, by, side, tilt, m, n, a, b, c);
    const int32_t from = 128 - mx - slip;
    int32_t body = dim(x0 * 256 + from, turn);
    for (int32_t x = x0; x <= x1; x += 4, a = a4, b = b4, c = c4) {  // the waves are added up at every fourth LED, and run straight between
      slopes(at, by, side, tilt, m, n, a4, b4, c4);
      const int32_t da = (a4 - a) >> 2, db = (b4 - b) >> 2, dc = (c4 - c) >> 2, there = dim((x + 4) * 256 + from, turn), slope = (there - body) >> 2;
      for (int32_t q = x; q < x + 4; q++, a += da, b += db, c += dc, body += slope) {
        int32_t sx = a, sz = b + c, blur = 0, sharp = keen, shine = bright;
        for (int32_t j = 0; j < rings; j++) {
          const int32_t R = o[j].R, dv = o[j].dv, r = o[j].r, one = o[j].one, amp = o[j].amp;
          const int32_t du = ((q - cx) * r) >> 5, off = clip(du * du + dv * dv - R * R, -512 * R, 512 * R);
          const int32_t in = 128 + (((off >> 2) * one) >> 16), e = (RING[in] * amp) >> 10;
          sx += e * ((du * one) >> 6), sz += e * ((dv * one) >> 6), blur += (HUSH[in] * amp) >> 10;
        }
        if (blur) blur = imin(1024, blur), sharp -= ((keen - 130) * imin(1024, (blur * 300) >> 8)) >> 10, shine -= (bright * blur) >> 12;
        const int32_t az = az0 - (((sz >> 14) * 243) >> 8), up = (((az * az) >> 8) * steep) >> 8;  // how far the water is from the tilt that would show the moon
        if (!blur && up > dark) continue;  // this water is turned away from it
        const int32_t ax = (((q * 256 + from) * turn) >> 16) - (((sx >> 14) * 563) >> 8), far = up + ((ax * ax) >> 8);
        if (!blur && far > dark) continue;
        const int32_t g = BELL[imin(1023, (imin(16384, far) * sharp) >> 12)];
        const int32_t v = imin(1023, (((g * clip(980 - ((near * 260) >> 8) + (((c >> 14) * (550 + near * 2)) >> 8), 340, 1023) + ((body * clip(500 + (((sz >> 14) * 300) >> 8), 60, 1000)) >> 10) * 240) >> 10) * shine) >> 16);  // the moon is whitest on the small crests, and what the finest ripples scatter lies dim under it all along the path
        if (v < 230) continue;  // under what the panel shows
        PFCanvas::setPixel(q, y, (uint8_t)(moon[v] >> 16), (uint8_t)(moon[v] >> 8), (uint8_t)moon[v]);
      }
      body = there;
    }
  }
  PFCanvas::present();
}
}  // namespace Moonglade
