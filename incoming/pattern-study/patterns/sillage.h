// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Sillage
// Author:  patternflow-lab
// Lineage: original, pattern round 687; light painting with a soft rod, whose two ways of bending are damped springs shaken by its own motion; the light laid down is a power of how fast each part moves sideways, so it gathers on the envelope of the rod's positions, and it decays like a phosphor
// Twin:    incoming/pattern-study/patterns/sillage.js (the JavaScript is the source of truth)
//
// The device's copy of Sillage, in the form Pattern Lab's C++ export writes: one
// namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it into
// Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integers. The light is one 32-bit word an LED, the gold end's
// in the low half and the violet end's in the high. A tick, 60 a second, takes a
// little off every word that is not dark, two multiplies each, then lays the rod down
// once: 160 places along it, each some twenty multiplies and four words written. Only
// a rod just swung by a tap is laid down more than once a tick, eight times at most.
// Drawing an LED is one division, to know which end its light came from, and two
// tables; LEDs under the panel's first step are not drawn. setup() builds the sine,
// the rod's tables and the colours and turns the rod for its first fifteen seconds.
// PFMem gives 66 KB, half for the light and half for the colours. No libm, and
// nothing allocated after setup().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace Sillage {
const char* NAME = "Sillage";
const char* const KNOB_LABELS[4] = {"Bend", "Turn", "Linger", "Part"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = 64, H = 128, N = W * H;
constexpr int32_t TICK = 16667;            // microseconds, 60 ticks a second
constexpr int32_t M = 160, FINE = 4;       // places along the rod that lay light, and how many ways they are shifted from tick to tick
constexpr int32_t LEN = 11200;             // half the rod, Q8 LEDs
constexpr uint32_t FULL = 60000;           // 2048 to a unit of light; a place this bright takes no more
// one end of the rod, its middle and the other end; and the same three where the light is hottest
static const uint32_t LOW_[3] = {0xe06a28, 0xc83a6c, 0x4a34a8}, HOT_[3] = {0xffd890, 0xffb0b8, 0xb0a8f0};
// how far the clocks go in a tick, 2^32 to a turn: three each for where the rod is, across and down, and for its turning, and one for its length
static const uint32_t PACE[10] = {1942500, 1190600, 2412600, 1801500, 1229750, 2334250, 1265200, 485400, 1717100, 414600};

float bendK = 0.0f, turnK = 2.0f, lingerK = 0.0f, partK = 0.06f;  // where the Lab opens them

static int16_t SIN[1025];  // Q14, Bhaskara's rational sine
// along the rod: how far out, the two ways it bends, how much light, and how much of it is the violet end's
static int16_t OUT_[M * FINE], BOW[M * FINE], ESS[M * FINE], LIT[M * FINE], FAR_[M * FINE], part_[M * FINE];
static uint16_t LAY[2048];
static int16_t SIDE[W];  // the light thins toward the two sides of the panel, so that nothing is cut off there
static uint8_t RISE[2048];
static uint32_t *F = nullptr, *TINT = nullptr;
static uint32_t ph[10], ang = 0;
static int32_t acc = 0, k4 = -999, x_ = 0, y_ = 0, ox = 0, oy = 0, vx = 0, vy = 0, turn_ = 0, kick = 0, q1 = 0, q2 = 0, v1 = 0, v2 = 0, grain = 0, soft = 256, much = 256, fade = 120, gain = 256;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t mag(int32_t v) { return v < 0 ? -v : v; }
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
// the sine of an angle in 65536ths of a turn
static inline int32_t sin16(int32_t a) {
  const int32_t i = (a >> 6) & 1023;
  return SIN[i] + (((SIN[i + 1] - SIN[i]) * (a & 63)) >> 6);
}
static inline int32_t cos16(int32_t a) { return sin16(a + 16384); }
static inline int32_t clockSin(int32_t k) { return sin16((int32_t)(ph[k] >> 16)); }
static inline int32_t clockCos(int32_t k) { return cos16((int32_t)(ph[k] >> 16)); }
static int32_t ease(int32_t v) { return v <= 0 ? 0 : v >= 256 ? 256 : (v * v * (768 - 2 * v)) >> 16; }
static int32_t root(uint32_t v) {
  uint32_t r = 0;
  for (uint32_t b = 32768; b; b >>= 1)
    if ((r + b) * (r + b) <= v) r += b;
  return (int32_t)r;
}

// three clocks of one thing, added up: Q14
static int32_t sway(int32_t k) { return (128 * clockSin(k) + 82 * clockSin(k + 1) + 46 * clockSin(k + 2)) >> 8; }
static inline void drop(int32_t o, int32_t a, int32_t b, int32_t w) {
  const uint32_t v = F[o];
  if ((v & 65535) < FULL && (v >> 16) < FULL) F[o] = v + (uint32_t)((a * w + 128) >> 8) + ((uint32_t)((b * w + 128) >> 8) << 16);
}
static void lay(int32_t x, int32_t y, int32_t a, int32_t b1, int32_t b2, int32_t subs) {
  const int32_t c = cos16(a), d = sin16(a), len = (((LEN * (138 + ((118 * ((d * d) >> 14)) >> 14))) >> 8) * (256 + ((38 * clockSin(9)) >> 14))) >> 8;
  const int32_t side = (vy * c - vx * d) >> 14, give = (((len >> 2) * (256 + (kick >> 6))) >> 8) * gain / (10 * subs);
  grain = (grain + 3) & 3;
  for (int32_t i = grain; i < M * FINE; i += FINE) {
    const int32_t lit = (LIT[i] * part_[i]) >> 8;
    if (!lit) continue;
    const int32_t u = (OUT_[i] * len) >> 14, b = (((BOW[i] * b1 + ESS[i] * b2) >> 14) * len) >> 14;
    const int32_t px = x + ((c * u - d * b) >> 14) - 128, py = y + ((d * u + c * b) >> 14) - 128, X = px >> 8, Y = py >> 8;
    if (X < 0 || Y < 0 || X > W - 2 || Y > H - 2) continue;
    const int32_t g = (((((give * LAY[imin(2047, mag(side + ((turn_ * u) >> 12)) >> 5)]) >> 12) * lit) >> 8) * SIDE[X]) >> 12, gb = (g * FAR_[i]) >> 8, ga = g - gb;
    const int32_t fx = px & 255, fy = py & 255, w3 = (fx * fy) >> 8, w2 = fy - w3, w1 = fx - w3, w0 = 256 - fx - w2, o = Y * W + X;
    drop(o, ga, gb, w0), drop(o + 1, ga, gb, w1), drop(o + W, ga, gb, w2), drop(o + W + 1, ga, gb, w3);
  }
}
static void place() {
  x_ = 8192 + ((2300 * sway(0)) >> 14);
  y_ = 16384 + ((11264 * sway(3)) >> 14);
}
static void step() {
  const uint32_t keep = 65536 - fade - (kick >> 4);  // a swung rod sheds its old light, so that the whorl shows
  for (int32_t i = 0; i < N; i++) {
    const uint32_t v = F[i];
    if (v) F[i] = (((v & 65535) * keep) >> 16) | (((v >> 16) * keep) & 0xffff0000u);
  }
  for (int32_t k = 0; k < 10; k++) ph[k] += PACE[k];
  place();
  // speeds are in the rod's own slow time, Q8 LEDs and Q12 radians
  vx = (356 * clockCos(0) + 140 * clockCos(1) + 159 * clockCos(2)) >> 14;
  vy = (1619 * clockCos(3) + 706 * clockCos(4) + 755 * clockCos(5)) >> 14;
  kick -= (kick + 90) / 91;
  turn_ = (((1500 + ((1100 * clockCos(6) + 500 * clockCos(7) + 372 * clockCos(8)) >> 14)) * much) >> 8) + kick;
  const uint32_t was = ang;
  ang += (uint32_t)(turn_ * 1530);
  // the rod gives as it is moved: it bows against the air ahead of it, and its ends lag behind the turn
  const int32_t a = ang >> 16, side = (vy * cos16(a) - vx * sin16(a)) >> 14, f1 = clip(-((side * soft) >> 8) * 13, -98304, 98304), f2 = clip(-((turn_ * soft) >> 8) * 14, -98304, 98304), o1 = q1, o2 = q2;
  v1 += ((f1 - q1) * 1802 - v1 * 961) >> 16, q1 += (v1 * 601) >> 16;
  v2 += ((f2 - q2) * 1802 - v2 * 961) >> 16, q2 += (v2 * 601) >> 16;
  const int32_t n = 1 + imin(7, mag(turn_) >> 12), part = (turn_ * 1530) / n;  // when it goes fast it is laid down more than once between ticks
  for (int32_t k = 1; k <= n; k++) lay(ox + (x_ - ox) * k / n, oy + (y_ - oy) * k / n, (int32_t)((was + (uint32_t)(part * k)) >> 16), (o1 + (q1 - o1) * k / n) >> 2, (o2 + (q2 - o2) * k / n) >> 2, n);
  ox = x_, oy = y_;
}
static void setPart(int32_t v) {
  if (v == k4) return;
  k4 = v;
  for (int32_t i = 0; i < M * FINE; i++) {
    const int32_t u = mag(OUT_[i]) >> 6, e = k4 < 0 ? ease((150 - u) * 256 / 150) : ease((u - 100) * 256 / 110);
    part_[i] = 256 + ((((e * 450) >> 8) - 256) * mag(k4) >> 8);
  }
}
static void readKnobs() {
  const int32_t k1 = clip(PFMath::ifloor(bendK * 256.0f), -256, 256), k2 = clip(PFMath::ifloor(turnK * 256.0f), 0, 1024), k3 = clip(PFMath::ifloor(lingerK * 256.0f), -256, 256);
  soft = 256 + ((k1 * (k1 < 0 ? 700 : 760)) >> 8);
  much = k2 < 512 ? 40 + ((k2 * 216) >> 9) : 256 + (((k2 - 512) * 300) >> 9);
  fade = 120 - ((k3 * (k3 < 0 ? 300 : 90)) >> 8);
  // the longer the light stays, the more folds lie over each other: each is laid thinner
  gain = 256 - ((k3 > 0 ? k3 * 130 : 0) >> 8);
  setPart(clip(PFMath::ifloor(partK * 256.0f), -256, 256));
}

void setup() {
  if (!F) F = (uint32_t*)PFMem::alloc(N * sizeof(uint32_t));
  if (!TINT) TINT = (uint32_t*)PFMem::alloc(33 * 256 * sizeof(uint32_t));
  if (!F || !TINT) return;
  for (int32_t i = 0; i <= 512; i++) {
    const int32_t v = i * (512 - i), q = (int32_t)(((int64_t)v * 262144) / (1310720 - 4 * v));
    SIN[i] = q;
    SIN[i + 512] = -q;
  }
  for (int32_t i = 0; i < M * FINE; i++) {
    const int32_t u = PFMath::ifloor((float)((2 * i + 1 - M * FINE) * 128) / 5.0f), s = (u * u) >> 14;
    OUT_[i] = u;
    BOW[i] = s - 5406;
    ESS[i] = (s * u) >> 14;
    LIT[i] = ease(((16384 - mag(u)) * 256) >> 12);
    FAR_[i] = ease((u + 16384) >> 7);
  }
  for (int32_t x = 0; x < W; x++) SIDE[x] = ease((2 * imin(x, W - 2 - x) + 1) * 256 / 12);
  // light laid in a second by how fast the rod goes sideways, by eighths of an LED: speed to the three quarters, Q8, 256 at ten LEDs a second
  for (int32_t i = 0; i < 2048; i++) {
    const int32_t v = i * 32 + 154;
    LAY[i] = root(v * (root(v * 16384) >> 1)) * 256 / 2879;
  }
  uint32_t p = 1u << 24;
  for (int32_t i = 0; i < 2048; i++) RISE[i] = imin(255, 256 - (p >> 16)), p -= (p * 179u) >> 16;
  for (int32_t f = 0; f <= 32; f++)
    for (int32_t l = 0; l < 256; l++) {
      const int32_t k = f < 16 ? 0 : 1, t = f - 16 * k, e = imin(256, (l * (230 + ((56 * l) >> 8))) >> 8), h = (ease((l - 159) * 256 / 97) * 230) >> 8;
      uint32_t c = 0;
      for (int32_t s = 16; s >= 0; s -= 8) {
        const int32_t lo = (((LOW_[k] >> s) & 255) * (16 - t) + ((LOW_[k + 1] >> s) & 255) * t) >> 4, hi = (((HOT_[k] >> s) & 255) * (16 - t) + ((HOT_[k + 1] >> s) & 255) * t) >> 4;
        c = c << 8 | (uint32_t)((((lo * e) >> 8) * (256 - h) + hi * h) >> 8);
      }
      TINT[f * 256 + l] = c;
    }
  for (int32_t i = 0; i < N; i++) F[i] = 0;
  readKnobs();
  for (int32_t k = 0; k < 10; k++) ph[k] = esp_random();
  ang = esp_random();
  place();
  ox = x_, oy = y_;
  for (int32_t i = 0; i < 900; i++) step();
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &bendK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &turnK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &lingerK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &partK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!F || !TINT) return;
  readKnobs();
  if (input.btnPressed[0]) kick = 31000;
  acc += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  while (acc >= TICK) acc -= TICK, step();
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (F && TINT) {
    const uint32_t* p = F;
    for (int32_t y = 0; y < H; y++)
      for (int32_t x = 0; x < W; x++) {
        const uint32_t v = *p++;
        if (!v) continue;
        const uint32_t b = v >> 16, n = (v & 65535) + b;
        if (n < 120) continue;
        const uint32_t c = TINT[b * 32 / n * 256 + RISE[n >> 3 < 2047 ? n >> 3 : 2047]];
        PFCanvas::setPixel(x, y, c >> 16, (c >> 8) & 255, c & 255);
      }
  }
  PFCanvas::present();
}
}  // namespace Sillage
