// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Alabaster
// Author:  patternflow-lab
// Lineage: original, pattern round 703; the stone is value noise bent by value noise (domain warping), its veins the places where a second field crosses zero, and light is let through by Beer's law
// Twin:    incoming/pattern-study/patterns/alabaster.js (the JavaScript is the source of truth)
//
// The device's copy of Alabaster, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integers. The stone is worked out once, at every second
// LED, in a loop of 68 rows of 34; a new row, five noises a cell, is cut every
// 1.6 seconds, and all of them again only while Fold is turned. A frame takes
// two rows of the stone for each row of LEDs, and each LED reads four tables
// and does four multiplies for the two lamps. The tables of how light falls and
// how dark a vein is are built again when their knobs move. All of it, 21 KB,
// is statics. No libm, and nothing allocated at all.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace Alabaster {
const char* NAME = "Alabaster";
const char* const KNOB_LABELS[4] = {"Veins", "Lamp", "Second", "Fold"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = 64, H = 128;
constexpr int32_t GX = 34, GY = 68;  // the stone is kept at every second LED, as a loop of rows the panel slides along
constexpr int32_t REACH = 3400;      // how far from a lamp there is light, in steps of four square LEDs
// The two lights on the stone, from none to full.
static const uint32_t CANDLE[7] = {0x000000, 0x1e1002, 0x56340a, 0xa06c1c, 0xd8a044, 0xf4d08c, 0xfff0cc};
static const uint32_t DUSK[7] = {0x000000, 0x100c22, 0x302054, 0x604688, 0x9a80ba, 0xc8b4e0, 0xf0e8f8};
static const int32_t RATE[5] = {171, 109, 139, 83, 47};  // turns, in 2^32nds a microsecond

float veinsK = 0.0f, lampK = 2.0f, secondK = 0.0f, foldK = 0.06f;  // where the Lab opens them

static int16_t SIN[1025];            // Q14, Bhaskara's rational sine
static int16_t FALL[512];            // e to the minus q, q in 64ths, Q12
static uint32_t HONEY[256], MAUVE[256];  // ten bits a channel, so that two add without a carry
static int16_t VEIN[GY][GX];
static uint8_t THICK[GY][GX];
static uint8_t LINE[1024];
static uint16_t DEEP[256];
static int16_t SHINE[REACH];
static uint32_t ph[5], seed;
static int32_t k1, k3, fold, wide, last, at, part, flare, up;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t mag(int32_t v) { return v < 0 ? -v : v; }
static inline int32_t wrap(uint32_t v) { return (int32_t)v; }
// the sine of an angle in 65536ths of a turn
static int32_t sin16(int32_t a) {
  const int32_t i = (a >> 6) & 1023;
  return SIN[i] + (((SIN[i + 1] - SIN[i]) * (a & 63)) >> 6);
}
static inline int32_t fall(int32_t q) { return q > 511 ? 0 : FALL[q]; }
static int32_t root(int32_t v) {
  int32_t r = 0;
  for (int32_t b = 1 << 14; b; b >>= 1)
    if ((r + b) * (r + b) <= v) r += b;
  return r;
}
static void pour(const uint32_t* P, uint32_t* out) {
  for (int32_t i = 0; i < 256; i++) {
    const int32_t to = i * 6, k = imin(5, to >> 8), f = to - k * 256;
    uint32_t c = 0;
    for (int32_t j = 16; j >= 0; j -= 8) {
      const int32_t a = (P[k] >> j) & 255, b = (P[k + 1] >> j) & 255;
      c = c * 1024 + (uint32_t)(a + (((b - a) * f) >> 8));
    }
    out[i] = c;
  }
}

// a number from -32768 to 32767 that belongs to one corner of a grid
static inline int32_t corner(int32_t x, int32_t y) {
  uint32_t h = (uint32_t)(x & 65535) * 374761393u + (uint32_t)(y & 65535) * 668265263u;
  h = (h ^ (h >> 13)) * 1274126177u;
  return (int32_t)((h ^ (h >> 16)) & 65535u) - 32768;
}
// and smoothly between the corners; x and y Q16
static int32_t noise(int32_t x, int32_t y) {
  const int32_t X = x >> 16, Y = y >> 16, a = (x >> 8) & 255, b = (y >> 8) & 255;
  const int32_t u = (a * a * (768 - 2 * a)) >> 16, v = (b * b * (768 - 2 * b)) >> 16;
  const int32_t p = corner(X, Y), q = corner(X, Y + 1), m = p + (((corner(X + 1, Y) - p) * u) >> 8), n = q + (((corner(X + 1, Y + 1) - q) * u) >> 8);
  return m + (((n - m) * v) >> 8);
}

// one row of the stone, two LEDs of it
static void cut(int32_t j) {
  const int32_t bend = 232 + ((fold * 150) >> 8), y = wrap((uint32_t)j * 5400u + seed), o = ((j % GY) + GY) % GY;
  for (int32_t i = 0; i < GX; i++) {
    const int32_t x = i * 5400;
    const int32_t u = wrap((uint32_t)x + (uint32_t)((noise(x + 196608, y) * bend) >> 7));
    const int32_t v = wrap((uint32_t)y + (uint32_t)((noise(x + 589824, wrap((uint32_t)y + 327680u)) * bend) >> 7));
    VEIN[o][i] = (int16_t)((noise(wrap((uint32_t)u + (uint32_t)(u >> 1)), wrap((uint32_t)v + (uint32_t)(v >> 1))) >> 3) + (noise(wrap((uint32_t)(u >> 2) * 13u), wrap((uint32_t)(v >> 2) * 13u)) >> 4));  // Q12
    THICK[o][i] = (uint8_t)clip(82 + (noise(wrap((uint32_t)u + 458752u), wrap((uint32_t)v + 131072u)) >> 8), 0, 255);
  }
}

static inline int32_t line(int32_t d) { return fall(imin(511, (mag(d) * 7) >> 6)) >> 4; }

// what the knobs decide once: the cut of the stone, how dark its veins are, and how wide the light falls
static void turned() {
  const int32_t n1 = clip(PFMath::ifloor(veinsK * 256.0f), -256, 256), n2 = clip(PFMath::ifloor(lampK * 256.0f), 0, 1024), n4 = clip(PFMath::ifloor(foldK * 256.0f), -256, 256) >> 3;
  k3 = clip(PFMath::ifloor(secondK * 256.0f), -256, 256);
  if (n4 * 8 != fold) {
    fold = n4 * 8;
    for (int32_t j = 0; j < GY - 2; j++) cut(at + j);
    last = at + GY - 3;
  }
  while (last - at < GY - 3) cut(++last);
  if (n1 != k1) {
    // How dark the stone is by how far it is from a vein: one vein where the field crosses zero, and as the knob turns up one more on either side.
    k1 = n1;
    const int32_t deep = 98 + ((k1 * (k1 < 0 ? 90 : 44)) >> 8), more = k1 > 0 ? (k1 * 104) >> 8 : 0;
    for (int32_t i = 0; i < 1024; i++) {
      const int32_t n = i * 8, sum = line(n) * deep + line((n - 2100) * 2) * more;
      LINE[i] = (uint8_t)imin(255, fall(imin(511, sum >> 7)) >> 4);
    }
  }
  const int32_t w = ((((11 * 256 + n2 * 5) * (256 + ((flare * 200) >> 16))) >> 8) >> 3) * 8;  // how wide the light falls, Q8 LEDs
  if (w != wide) {
    wide = w;
    const int32_t per = (int32_t)(17179869184LL / (w * w)), far = 3813004 / w;  // 64 / w squared and 64 / 1.1 w
    for (int32_t i = 0; i < REACH; i++) {
      const int32_t near = fall(imin(511, (i * 4 * per) >> 12)), broad = fall(imin(511, (root(i * 1024) * far) >> 12));
      SHINE[i] = (int16_t)((near * 285 + broad * 48) >> 12);
    }
  }
}

void setup() {
  for (int32_t i = 0; i <= 512; i++) {
    const int32_t v = i * (512 - i), q = (int32_t)(((int64_t)v * 262144) / (1310720 - 4 * v));
    SIN[i] = (int16_t)q;
    SIN[i + 512] = (int16_t)-q;
  }
  uint32_t v = 268435456u;
  for (int32_t i = 0; i < 512; i++) {
    FALL[i] = (int16_t)((v + 32768u) >> 16);
    v = (uint32_t)(((uint64_t)v * 64520u) >> 16);
  }
  pour(CANDLE, HONEY);
  pour(DUSK, MAUVE);
  for (int32_t i = 0; i < 256; i++) DEEP[i] = (uint16_t)(fall((i * 83) >> 8) >> 4);  // what a thickness lets through, Q8
  for (int32_t i = 0; i < 5; i++) ph[i] = esp_random();
  seed = esp_random() >> 5;
  k1 = fold = 9999;
  wide = last = at = part = flare = up = 0;
  turned();
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &veinsK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &lampK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &secondK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &foldK, -1.0f, 1.0f, 2.0f / 48.0f);
  const int32_t us = clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  for (int32_t i = 0; i < 5; i++) ph[i] += (uint32_t)us * (uint32_t)RATE[i];
  // the slab goes by, a little over one LED a second
  part += us;
  while (part >= 1600000) {
    part -= 1600000;
    at++;
  }
  if (input.btnPressed[0]) up = 300000;
  if (up > 0) {
    up -= us;
    flare = imin(65536, flare + ((us * 14) >> 6));
  } else {
    flare -= flare * (us >> 6) / 20000;
  }
  turned();
}

static inline int32_t slow(int32_t i, int32_t by) { return (sin16((int32_t)(ph[i] >> 16)) * by) >> 14; }
static inline int32_t ease(int32_t v) { return (v * v * (768 - 2 * v)) >> 16; }

// one LED: what the vein and the thickness let through, of each lamp's light there
static inline __attribute__((always_inline)) void dot(int32_t x, int32_t y, int32_t v, int32_t t, int32_t qa, int32_t qb, int32_t warm, int32_t cold) {
  const int32_t pass = LINE[imin(1023, mag(v) >> 3)] * DEEP[t];
  uint32_t c = 0;
  if (qa < REACH) c = HONEY[imin(255, (((pass * SHINE[qa]) >> 8) * warm) >> 16)];
  if (qb < REACH) c += MAUVE[imin(255, (((pass * SHINE[qb]) >> 8) * cold) >> 16)];
  const int32_t R = imin(255, (int32_t)(c >> 20)), G = imin(255, (int32_t)((c >> 10) & 1023)), B = imin(255, (int32_t)(c & 1023));
  if (R > 15 || G > 15 || B > 15) PFCanvas::setPixel(x, y, R, G, B);
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  // where the two lamps are, sixteenths of an LED, and how much each gives, Q8
  const int32_t ax = 504 + slow(0, 250), ay = 930 + slow(1, 560), bx = 504 - slow(2, 290), by = 1080 - slow(3, 600);
  const int32_t more = (flare * 90) >> 16;
  const int32_t warm = ((256 - ease(clip(((k3 - 96) * 410) >> 8, 0, 256))) * (256 + more)) >> 8, cold = (ease(clip(k3 + 128 + slow(4, 60), 0, 256)) * (256 + more)) >> 8;
  const int32_t slip = part / 6250;  // 256ths of a row of the stone
  int32_t V[GX], T[GX], XA[W], XB[W];
  for (int32_t x = 0; x < W; x++) XA[x] = (x * 16 - ax) * (x * 16 - ax), XB[x] = (x * 16 - bx) * (x * 16 - bx);
  for (int32_t y = 0; y < H; y++) {
    const int32_t pos = y * 128 + slip, j = at + (pos >> 8), f = pos & 255;
    const int32_t a = ((j % GY) + GY) % GY, b = a + 1 < GY ? a + 1 : 0;
    const int16_t *va = VEIN[a], *vb = VEIN[b];
    const uint8_t *ta = THICK[a], *tb = THICK[b];
    for (int32_t i = 0; i < GX; i++) {
      V[i] = va[i] * 256 + (vb[i] - va[i]) * f;
      T[i] = ta[i] * 256 + (tb[i] - ta[i]) * f;
    }
    const int32_t da = ((y * 16 - ay) * 13) >> 4, db = ((y * 16 - by) * 13) >> 4, ya = da * da, yb = db * db;
    for (int32_t i = 0; i < W / 2; i++) {
      dot(2 * i, y, V[i] >> 8, T[i] >> 8, (XA[2 * i] + ya) >> 10, (XB[2 * i] + yb) >> 10, warm, cold);
      dot(2 * i + 1, y, (V[i] + V[i + 1]) >> 9, (T[i] + T[i + 1]) >> 9, (XA[2 * i + 1] + ya) >> 10, (XB[2 * i + 1] + yb) >> 10, warm, cold);
    }
  }
  PFCanvas::present();
}
}  // namespace Alabaster
