// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Sillage
// Author:  patternflow-lab
// Lineage: original, pattern round 687; light painting with a soft rod, whose two ways of bending are damped springs shaken by its own motion, on a field of light that is carried upward; the light laid down is a power of how fast each part moves sideways, so it gathers where the veil is seen edge on, and it decays like a phosphor
// Twin:    incoming/pattern-study/patterns/sillage.js (the JavaScript is the source of truth)
//
// The device's copy of Sillage, in the form Pattern Lab's C++ export writes: one
// namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it into
// Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integers. The light is one 32-bit word an LED, the gold end's
// in the low half and the violet end's in the high. A tick, 60 a second, takes a
// little off every word that is not dark in half of the rows, two multiplies each,
// then lays the rod down once: 160 places along it, each some twenty multiplies and
// four words written. Only a rod just swung by a tap is laid down more than once a
// tick, eight times at most. A row is drawn from two rows of the light, added up
// from the left; an LED is then four looks into the sums, one division, to know
// which end its light came from, and two tables. LEDs beside the veil are not
// visited. setup() builds the sine, the rod's tables and the colours and turns the
// rod for its first fifteen seconds. PFMem gives 83.5 KB, 50.5 for the light and 33
// for the colours. No libm, and nothing allocated after setup().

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
const char* const KNOB_LABELS[4] = {"Bend", "Turn", "Rise", "Comb"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = 64, H = 128, R = 202, N = W * R;  // the light lies on a band of R rows that is carried up behind the panel; the rest are under it, where the rod is
constexpr int32_t TICK = 16667;            // microseconds, 60 ticks a second
constexpr int32_t M = 160, FINE = 4;       // places along the rod that lay light, and how many ways they are shifted from tick to tick
constexpr int32_t SOURCE = 38400;          // how far down the rod is, Q8 LEDs: under the panel
constexpr int32_t LEN = 11200;             // Q8 LEDs; half the rod is three quarters of this lying across and less on end, so that it stays out of sight
constexpr int32_t RISES = 10900, SWING = 1250, HASTE = 384;  // how far the light climbs in a tick, 65536ths of an LED; how fast the rod turns, Q12 radians a second; and how much faster on end, Q8
constexpr uint32_t FULL = 52000;           // 2048 to a unit of light; a place this bright takes no more, and none takes more than a quarter of that at once, so 16 bits hold it
// one end of the rod, its middle and the other end: where the light is low, where it is full, and where it is hottest
static const uint32_t DIM_[3] = {0x98385a, 0x7c2064, 0x40208c}, LOW_[3] = {0xe89858, 0xd04888, 0x7038c4}, HOT_[3] = {0xfff0d0, 0xffc8dc, 0xccb8ff};
// how far the clocks go in a tick, 2^32 to a turn: three for where the rod is, three for its turning, two for its length, two for the pleats, one for which part of it is bright, one for where its colours meet and two for where the veil is gathered
static const uint32_t PACE[14] = {3200000, 1500000, 3955400, 1265200, 485400, 1717100, 414600, 1229750, 829200, 1941600, 911300, 719300, 653100, 977900};

float bendK = 0.0f, turnK = 2.0f, riseK = 0.0f, combK = 0.06f;  // where the Lab opens them

static int16_t SIN[1025];  // Q14, Bhaskara's rational sine
// along the rod: how far out, the two ways it bends, how much light, and how much of it is the violet end's
static int16_t OUT_[M * FINE], BOW[M * FINE], ESS[M * FINE], LIT[M * FINE], FAR_[M * FINE];
static uint16_t LAY[2048];
static int16_t SIDE[W];  // the light thins toward the two sides of the panel, so that nothing is cut off there
static uint8_t SEEN[2048];
static int32_t A_[W + 1], B_[W + 1];  // one row of the light, each end's added up from the left
static uint32_t *F = nullptr, *TINT = nullptr;
static uint32_t ph[14], ang = 0;
static int32_t want[4], is_[4];  // where the knobs are and where the veil has them, Q8
static int32_t acc = 0, odd = 0, up = 0, x_ = 0, ox = 0, vx = 0, turn_ = 0, kick = 0, q1 = 0, q2 = 0, v1 = 0, v2 = 0, grain = 0, rush = 0, time_ = 256, reach = 0, quick = 0, wide = 0, flat = 0, much = 256, rise_ = 0, wind = 0, fade = 0, even = 0, comb_ = 0;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t mag(int32_t v) { return v < 0 ? -v : v; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }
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
static int32_t place() { return 8192 + ((reach * ((104 * clockSin(0) + 96 * clockSin(1) + 56 * clockSin(2)) >> 8)) >> 14); }
static inline void drop(int32_t o, int32_t a, int32_t b, int32_t w) {
  const uint32_t v = F[o];
  if ((v & 65535) < FULL && (v >> 16) < FULL) F[o] = v + (uint32_t)((a * w + 128) >> 8) + ((uint32_t)((b * w + 128) >> 8) << 16);
}
static void lay(int32_t x, int32_t a, int32_t b1, int32_t b2, int32_t subs) {
  const int32_t c = cos16(a), d = sin16(a);
  const int32_t arm = (((LEN * (wide - ((40 * ((d * d) >> 14)) >> 14))) >> 8) * (256 + ((44 * clockSin(6) + 24 * clockSin(7)) >> 14))) >> 8;
  // the faster it turns the more it draws its arms in, so that its ends do not outrun the light
  const int32_t r = imin(2047, ((mag(turn_) * arm) >> 12) * 875 / rise_), len = arm * 256 / root(65536 + r * r);
  const int32_t side = (wind * c - vx * d) >> 14, give = (len >> 2) * time_ / (10 * subs);
  const int32_t r0 = up >> 16, f0 = (up & 65535) >> 8, c1 = ph[8] >> 16, c2 = ph[9] >> 16, c3 = ph[10] >> 16, tilt = (240 * clockSin(11)) >> 14;
  grain = (grain + 3) & 3;
  for (int32_t i = grain; i < M * FINE; i += FINE) {
    const int32_t p = imax(0, even + ((comb_ * (sin16(i * 540 + c1) + sin16(i * 870 - c2))) >> 15) + ((75 * sin16(i * 150 + c3)) >> 14)), lit = (LIT[i] * ((p * p) >> 7)) >> 8;
    if (!lit) continue;
    const int32_t u = (OUT_[i] * len) >> 14, b = (((BOW[i] * b1 + ESS[i] * b2) >> 14) * len) >> 14;
    const int32_t px = x + ((c * u - d * b) >> 14) - 128, py = SOURCE + ((d * u + c * b) >> 14) - 128 + f0, X = px >> 8, Y = py >> 8;
    if (X < 0 || Y < 0 || X > W - 2 || Y > R - 4) continue;
    const int32_t g = imin(13000, (((((give * LAY[imin(2047, mag(side + ((turn_ * u) >> 12)) >> 5)]) >> 12) * lit) >> 8) * SIDE[X]) >> 12), gb = (g * FAR_[clip(i + tilt, 0, M * FINE - 1)]) >> 8, ga = g - gb;
    const int32_t fx = px & 255, fy = py & 255, w3 = (fx * fy) >> 8, w2 = fy - w3, w1 = fx - w3, w0 = 256 - fx - w2;
    const int32_t row = Y + r0 < R ? Y + r0 : Y + r0 - R, o = row * W + X, o2 = row + 1 < R ? o + W : X;
    drop(o, ga, gb, w0), drop(o + 1, ga, gb, w1), drop(o2, ga, gb, w2), drop(o2 + 1, ga, gb, w3);
  }
}
// where the knobs are, Q8; they are followed over half a second, so that the rod does not leap when one is spun
static void hand(int32_t i, float v, int32_t a, int32_t b) {
  const int32_t q = clip(PFMath::ifloor(v * 256.0f), a, b);
  if (q != want[i]) want[i] = q, rush = 900;
}
static void readKnobs() { hand(0, bendK, -256, 256), hand(1, turnK, 0, 1024), hand(2, riseK, -256, 256), hand(3, combK, -256, 256); }
static void follow(int32_t by) {
  int32_t moved = 0;
  for (int32_t i = 0; i < 4; i++) {
    const int32_t d = clip(want[i] - is_[i], i == 1 ? -2 * by : -by, i == 1 ? 2 * by : by);
    is_[i] += d, moved |= d;
  }
  if (!moved) return;
  const int32_t k1 = is_[0], k2 = is_[1], k3 = is_[2], k4 = is_[3];
  reach = 6200 + ((k1 * (k1 < 0 ? 5600 : 1000)) >> 8);
  quick = 490 + ((k1 * (k1 < 0 ? 414 : 420)) >> 8);
  wide = 190 - ((k1 * (k1 < 0 ? 40 : 65)) >> 8);
  much = k2 < 512 ? 40 + ((k2 * 216) >> 9) : 256 + (((k2 - 512) * 480) >> 9);
  flat = k2 < 512 ? 300 + (((512 - k2) * 1200) >> 9) : (300 * (1024 - k2)) >> 9;
  rise_ = RISES + ((k3 * (k3 < 0 ? 5700 : 11000)) >> 8);
  wind = (rise_ * 27) >> 6;
  fade = 12 + ((rise_ * 7) >> 10);  // the veil fades over the same height however fast it climbs
  // smooth cloth, then pleats, then threads
  even = 191 - ((k4 * (k4 < 0 ? 40 : 125)) >> 8);
  comb_ = 80 + ((k4 * (k4 < 0 ? 80 : 215)) >> 8);
}
static void step() {
  follow(8);
  // a turned knob hurries everything along until the change has climbed the panel, and then the veil takes its time again
  rush = imax(0, rush - 4);
  time_ += (256 + imin(470, rush) - time_) >> 4;
  const uint32_t keep = 65536 - ((fade * time_) >> 7);
  // every other row fades in one tick and the rest in the next, each by two ticks' worth
  odd = W - odd;
  for (int32_t r = odd; r < N; r += 2 * W)
    for (int32_t i = r; i < r + W; i++) {
      const uint32_t v = F[i];
      if (v) F[i] = (((v & 65535) * keep) >> 16) | (((v >> 16) * keep) & 0xffff0000u);
    }
  for (int32_t k = 0; k < 14; k++) ph[k] += (PACE[k] >> 8) * (uint32_t)(k < 3 ? (quick * time_) >> 8 : time_);
  // the row that has gone off the top comes back dark at the bottom
  const int32_t top = up >> 16;
  up += (rise_ * time_) >> 8;
  if (up >> 16 != top)
    for (int32_t i = 0; i < W; i++) F[top * W + i] = 0;
  if (up >> 16 >= R) up -= R * 65536;
  x_ = place();
  // speeds are in the rod's own slow time, Q8 LEDs and Q12 radians
  vx = (((((3393 * clockCos(0) + 1468 * clockCos(1) + 2262 * clockCos(2)) >> 14) * reach) >> 14) * quick) >> 8;
  kick -= (kick + 219) / 220;
  // it swings one way and then the other: faster while it stands on end, where the veil is thin, than while it lies across, where a quick tip would outrun the light and fold it to a point
  const uint32_t was = ang;
  const int32_t w = clip(2 * ((104 * clockCos(3) + 96 * clockCos(4) + 56 * clockCos(5)) >> 8), -16384, 16384), d = sin16(was >> 16);
  turn_ = ((((((SWING * ((w * (49152 - ((w * w) >> 14))) >> 15)) >> 14) * much) >> 8) * (256 + ((HASTE * ((d * d) >> 14)) >> 14))) >> 8) - ((flat * sin16(was >> 15)) >> 14) + kick;
  const int32_t by = ((turn_ * time_) >> 8) * 1530;
  ang += (uint32_t)by;
  // the rod gives as it is moved: it bows against the light that streams past it, and its ends lag behind the turn
  const int32_t a = ang >> 16, side = (wind * cos16(a) - vx * sin16(a)) >> 14, f1 = clip(-13 * side, -98304, 98304), f2 = clip(-14 * turn_, -98304, 98304), o1 = q1, o2 = q2;
  const int32_t h1 = (601 * time_) >> 8, h2 = (961 * time_) >> 8, h3 = (1802 * time_) >> 8;
  v1 += ((f1 - q1) * h3 - v1 * h2) >> 16, q1 += (v1 * h1) >> 16;
  v2 += ((f2 - q2) * h3 - v2 * h2) >> 16, q2 += (v2 * h1) >> 16;
  const int32_t n = 1 + imin(7, mag(turn_) >> 12), part = by / n;  // when it goes fast it is laid down more than once between ticks
  for (int32_t k = 1; k <= n; k++) lay(ox + (x_ - ox) * k / n, (int32_t)((was + (uint32_t)(part * k)) >> 16), (o1 + (q1 - o1) * k / n) >> 2, (o2 + (q2 - o2) * k / n) >> 2, n);
  ox = x_;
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
    const int32_t u = PFMath::ifloor((float)((2 * i + 1 - M * FINE) * 128) / 5.0f), s = (u * u) >> 14, e = ease(((16384 - mag(u)) * 256) >> 13);
    OUT_[i] = u;
    BOW[i] = s - 5406;
    ESS[i] = (s * u) >> 14;
    LIT[i] = e * (e + 128) / 384;
    FAR_[i] = ease((u + 16384) >> 7);
  }
  for (int32_t x = 0; x < W; x++) SIDE[x] = ease((2 * imin(x, W - 2 - x) + 1) * 256 / 12);
  // light laid in a second by how fast the rod goes sideways, by eighths of an LED: speed to the three quarters, Q8, 256 at ten LEDs a second
  for (int32_t i = 0; i < 2048; i++) {
    const int32_t v = i * 32 + 154;
    LAY[i] = root(v * (root(v * 16384) >> 1)) * 256 / 2879;
  }
  uint32_t p = 1u << 24;
  for (int32_t i = 0; i < 2048; i++) SEEN[i] = imin(255, 256 - (p >> 16)), p -= (p * 179u) >> 16;
  for (int32_t f = 0; f <= 32; f++)
    for (int32_t l = 0; l < 256; l++) {
      const int32_t k = f < 16 ? 0 : 1, t = f - 16 * k, e = imin(256, (l * (230 + ((56 * l) >> 8))) >> 8), w = ease(l * 256 / 170), h = (ease((l - 159) * 256 / 97) * 230) >> 8;
      uint32_t c = 0;
      for (int32_t s = 16; s >= 0; s -= 8) {
        const int32_t di = (((DIM_[k] >> s) & 255) * (16 - t) + ((DIM_[k + 1] >> s) & 255) * t) >> 4, lo = (((LOW_[k] >> s) & 255) * (16 - t) + ((LOW_[k + 1] >> s) & 255) * t) >> 4, hi = (((HOT_[k] >> s) & 255) * (16 - t) + ((HOT_[k + 1] >> s) & 255) * t) >> 4;
        c = c << 8 | (uint32_t)(((((((di * (256 - w) + lo * w) >> 8) * e) >> 8) * (256 - h) + hi * h) >> 8));
      }
      TINT[f * 256 + l] = c;
    }
  for (int32_t i = 0; i < N; i++) F[i] = 0;
  readKnobs(), follow(1024), rush = 0;
  for (int32_t k = 0; k < 12; k++) ph[k] = esp_random();
  ang = esp_random();
  for (int32_t k = 12; k < 14; k++) ph[k] = esp_random();
  ox = x_ = place();
  for (int32_t i = 0; i < 900; i++) step();
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &bendK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &turnK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &riseK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &combK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!F || !TINT) return;
  readKnobs();
  if (input.btnPressed[0]) kick = 8000, rush = 900;
  acc += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  while (acc >= TICK) acc -= TICK, step();
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (F && TINT) {
    const uint32_t f = (up & 65535) >> 8, e = 256 - f;
    // the veil draws together on its way up, to a quarter of its width; mid is where across the panel, sixteenths of an LED
    const int32_t mid = 512 + ((180 * clockSin(12) + 108 * clockSin(13)) >> 14), from = 4096 + mid * 8;
    int32_t p = (up >> 16) * W;
    for (int32_t y = 0; y < H; y++) {
      const int32_t q = p + W < N ? p + W : 0;  // the light climbs by less than an LED at a time, so each LED sees two rows of it
      // the light of the row added up from the left, so that however much of it falls to one LED, two looks are enough
      int32_t a = 0, b = 0, l = W, r = -1;
      for (int32_t x = 0; x < W; x++) {
        const uint32_t v = F[p + x], z = F[q + x];
        if (v | z) a += ((v & 65535) * e + (z & 65535) * f) >> 8, b += ((v >> 16) * e + (z >> 16) * f) >> 8, l = imin(l, x), r = x;
        A_[x + 1] = a, B_[x + 1] = b;
      }
      p = q;
      if (r < 0) continue;
      // m is how much of the row one LED stands for and w how much it gathers, never less than an LED and a half, so that a bright edge runs smoothly
      const int32_t m = 65536 / (72 + y * (325 + y) * 204 / 57640), w = imax(m, 400), inv = 65536 / w, off = ((mid * m) >> 4) - from;
      const int32_t x0 = imax(0, (l * 256 + off - w) / m - 1), x1 = imin(W - 1, (r * 256 + 256 + off + w) / m + 1);
      for (int32_t x = x0; x <= x1; x++) {
        const int32_t u = from + (((16 * x + 8 - mid) * m) >> 4), u0 = clip(u - (w >> 1), 0, 16383), u1 = clip(u + (w >> 1), 0, 16383), i = u0 >> 8, k = u1 >> 8, g = u0 & 255, h = u1 & 255;
        const int32_t c0 = ((B_[k] - B_[i] + (((B_[k + 1] - B_[k]) * h) >> 8) - (((B_[i + 1] - B_[i]) * g) >> 8)) * inv) >> 8, n = (((A_[k] - A_[i] + (((A_[k + 1] - A_[k]) * h) >> 8) - (((A_[i + 1] - A_[i]) * g) >> 8)) * inv) >> 8) + c0;
        if (n < 120) continue;
        const uint32_t c = TINT[c0 * 32 / n * 256 + SEEN[imin(2047, n >> 3)]];
        PFCanvas::setPixel(x, y, c >> 16, (c >> 8) & 255, c & 255);
      }
    }
  }
  PFCanvas::present();
}
}  // namespace Sillage
