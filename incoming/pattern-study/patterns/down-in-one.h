// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Down in One
// Author:  patternflow-lab
// Lineage: The blend tool of drawing programs, which stacks copies of one shaded disc along a line until they are a tube, and the squeeze that carries a mouthful down a throat. Pattern round 732
// Twin:    incoming/pattern-study/patterns/down-in-one.js (the JavaScript is the source of truth)
//
// The device's copy of Down in One, in the form Pattern Lab's C++
// export writes: one namespace with NAME, KNOB_LABELS, setup(), update() and
// draw(). Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. COSTLINE
//
// Nothing is a float but the knobs, nothing calls libm, and nothing is
// allocated, in setup() or after it.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace DownInOne {
const char* NAME = "Down in One";
const char* const KNOB_LABELS[4] = {"Coil", "Rings", "Lumps", "Colour"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W_ = FRAME_W, H_ = FRAME_H, TICK = 16667, TURN = 1 << 24, NIP = TURN >> 9;  // a tick is in microseconds, 60 a second; a turn of the path, and the piece of one it is walked in
constexpr int32_t LONG_ = 230 * 256, MOST = 96, GULPS = 8, COATS = 4, WIDE = 13 * 64;  // the tube, 256ths of an LED; rings at most; lumps at once; colours; the width of the tube from its middle, 64ths of an LED
constexpr int32_t GAP[8] = {2560, 1500, 1200, 1010, 880, 780, 700, 640};  // from one ring to the next, 256ths of an LED
constexpr int32_t LIE[3][4] = {{19, 48, 0, 900}, {13, 46, 11, 950}, {6, 42, 13, 1500}};  // how wide and how tall the big round is, how wide the small one, LEDs, and how many small ones go to a big one, 256ths
constexpr uint32_t DARK = 0x200848;
struct Set { uint32_t ground[2], under, coat[COATS][3]; };
constexpr Set SETS[3] = {  // the ground at the top and at the foot, the shadow on it, and four coats of paint, each from the lit side to the dark side
  {{0xffe4c0, 0xffc8d8}, 0xe06898, {{0xc0ffe8, 0x18b0e0, 0x2828b8}, {0xfff080, 0xff8c28, 0xd01060}, {0xe0d0ff, 0x8858f8, 0x3010a0}, {0xe8ff80, 0x28c878, 0x006080}}},
  {{0xc8f8f0, 0xb0d8ff}, 0x4890d8, {{0xffe0a0, 0xff6850, 0xb01070}, {0xc8e0ff, 0x4870f8, 0x3010a0}, {0xffff90, 0xf8b020, 0xd84020}, {0xffc8e0, 0xf050a0, 0x7018a0}}},
  {{0x181050, 0x300858}, 0x080020, {{0xa0fff0, 0x10a0e0, 0x2018a0}, {0xffe870, 0xff7030, 0xa80860}, {0xffb0e8, 0xb838e0, 0x3810a0}, {0xd8ff78, 0x18b880, 0x004870}}},
};

float coilK = 0.0f, ringsK = 2.0f, lumpsK = 0.0f, colourK = 0.06f;  // where the Lab opens them

static int16_t SIN[1025];
static uint32_t ramp[COATS * 64], ground[H_], under = 0;
static int32_t k_[4], want[4], lie_[4], at_[GULPS], hue_[GULPS];
static int32_t X_[MOST], Y_[MOST], R_[MOST], C_[MOST], B_[MOST];
static int32_t acc = 0, u_ = 0, v_ = 0, gone = 0, dash = 0, wave = 0, pace = 0, rest = 0, slip = 0, born = 0, left = 0, coat_ = 0, gulps = 0, tone = -1, px = 0, py = 0, n_ = 0;
static int32_t bare[W_], red_[W_], green_[W_], blue_[W_], shade[W_];  // one row of LEDs: how much of each is still to be covered, what is on it, and the shadow there
static bool first = true;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t mix(int32_t a, int32_t b, int32_t t) { return a + (((b - a) * t) >> 8); }
static inline int32_t sine(int32_t p) {
  const int32_t i = (p >> 14) & 1023, a = SIN[i];
  return a + (((SIN[i + 1] - a) * ((p >> 6) & 255)) >> 8);
}
static inline uint32_t blend(uint32_t a, uint32_t b, int32_t t) {
  return ((uint32_t)mix((a >> 16) & 255, (b >> 16) & 255, t) << 16) | ((uint32_t)mix((a >> 8) & 255, (b >> 8) & 255, t) << 8) | (uint32_t)mix(a & 255, b & 255, t);
}
static int32_t root(int32_t v) {
  int32_t r = 0;
  for (int32_t b = 2048; b; b >>= 1) if ((r + b) * (r + b) <= v) r += b;
  return r;
}

static void lie() {
  const int32_t w = (k_[0] + 256) >> 1, i = w < 128 ? 0 : 1, t = (w - i * 128) * 2;
  for (int32_t j = 0; j < 4; j++) lie_[j] = mix(LIE[i][j] * (j < 3 ? 256 : 1), LIE[i + 1][j] * (j < 3 ? 256 : 1), t);
}
static void spot(int32_t u, int32_t v) {  // where the path is, 256ths of an LED: a small round riding on a big one
  constexpr int32_t q = TURN >> 2;
  px = 8192 + ((lie_[0] * sine(u) + lie_[2] * sine(v)) >> 14), py = 16384 + ((lie_[1] * sine(u + q) + lie_[2] * sine(v + q)) >> 14);
}
static int32_t gapOf() {
  const int32_t k = clip(k_[1] - 256, 0, 1792), i = k >> 8;
  return i < 7 ? mix(GAP[i], GAP[i + 1], k & 255) : GAP[7];
}
static void gulp() {
  if (gulps == GULPS) gulps--;
  for (int32_t i = gulps; i; i--) at_[i] = at_[i - 1], hue_[i] = hue_[i - 1];
  coat_ = (coat_ + 1) & 3, gulps++, at_[0] = -4600, hue_[0] = coat_, left = 250, dash = imax(dash, 130);  // it lunges as it swallows
}
static void step() {
  for (int32_t i = 0; i < 4; i++) { const int32_t d = want[i] - k_[i], e = d >> 3; k_[i] += e ? e : (d > 0 ? 1 : 0); }
  pace = (pace + 80000) & (TURN - 1), rest -= rest > 0 ? 1 : 0;
  lie(), spot(u_, v_);
  const int32_t x = px, y = py, dv = (NIP * lie_[3]) >> 8;
  spot(u_ + NIP, v_ + dv);
  const int32_t far = imax(40, root((px - x) * (px - x) + (py - y) * (py - y))), go0 = 105 + ((sine(pace) * 45) >> 14) + dash;  // the mouth goes as fast in a tight curl as in a wide one
  const int32_t du = imin((TURN * 8) / lie_[3], (NIP * go0) / far), go = (du * far) >> 15;  // but not round a curl more than twice a second, or it would flash
  dash -= (dash + 15) >> 4, u_ = (u_ + du) & (TURN - 1), v_ = (v_ + (du >> 8) * lie_[3]) & (TURN - 1), gone = imin(LONG_, gone + go), wave = (wave + go * 1700 + 80000) & (TURN - 1);  // the lumps stay where the tube lies, and drift back along it
  const int32_t gap = gapOf();
  slip += imax(0, go - gap / 50);  // the rings creep after the mouth at about one a second and new ones come out of it, or they would run past fast enough to flash
  while (slip >= gap) slip -= gap, born = (born + 1) & 0xffff;
  for (int32_t i = 0; i < gulps; i++) at_[i] += 370;
  while (gulps && at_[gulps - 1] > LONG_ + 6000) gulps--;
  if (--left <= 0) gulp();
}
static void paint() {
  const int32_t t = imin(511, k_[3] * 2), f = t & 255;
  const Set &A = SETS[t >> 8], &B = SETS[(t >> 8) + 1];
  for (int32_t c = 0; c < COATS; c++) {
    uint32_t p[3];
    for (int32_t i = 0; i < 3; i++) p[i] = blend(A.coat[c][i], B.coat[c][i], f);
    for (int32_t i = 0; i < 64; i++) ramp[c * 64 + i] = i < 32 ? blend(p[0], p[1], i * 8) : blend(p[1], p[2], (i - 32) * 8);
  }
  const uint32_t a = blend(A.ground[0], B.ground[0], f), b = blend(A.ground[1], B.ground[1], f);
  for (int32_t y = 0; y < H_; y++) ground[y] = blend(a, b, y * 2);
  under = blend(A.under, B.under, f);
}

void setup() {
  for (int32_t i = 0; i < 512; i++) {  // Q14, Bhaskara's rational sine
    const int32_t v = i * (512 - i), q = imin(16384, (int32_t)(((int64_t)v * 65536) / (327680 - v)));
    SIN[i] = (int16_t)q, SIN[i + 512] = (int16_t)-q;
  }
  SIN[1024] = 0;
  first = true, acc = 0, u_ = 0, v_ = 0, gone = 0, dash = 0, wave = 0, pace = 0, rest = 0, slip = 0, born = 0, left = 0, coat_ = 0, gulps = 0, tone = -1, n_ = 0;
}

void update(float dt, const InputFrame& input) {
  static float* const knob[4] = {&coilK, &ringsK, &lumpsK, &colourK};
  static const float RANGE[4][2] = {{-1.0f, 1.0f}, {1.0f, 8.0f}, {-1.0f, 1.0f}, {0.0f, 1.0f}};
  for (int32_t i = 0; i < 4; i++) {
    const float lo = RANGE[i][0], hi = RANGE[i][1];
    PFParams::apply(input, i, knob[i], lo, hi, (hi - lo) / 48.0f);
    want[i] = clip(PFMath::ifloor(*knob[i] * 256.0f + 0.5f), PFMath::ifloor(lo * 256.0f), PFMath::ifloor(hi * 256.0f));
  }
  if (first) {
    first = false;
    const uint32_t h = esp_random();
    for (int32_t i = 0; i < 4; i++) k_[i] = want[i];
    u_ = (int32_t)(h >> 8) & (TURN - 1), v_ = (int32_t)(h & 0xffffu) << 8, coat_ = (int32_t)(h & 3u), dash = 2200, left = 40;
  }
  if (input.btnPressed[0] && !rest) gulp(), rest = 60;  // a mouthful has to go down before the next
  acc += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  while (acc >= TICK) acc -= TICK, step();
}

// Every ring from the mouth back: where it is and how wide, 64ths of an LED, its coat, and how much of a lump it is.
static int32_t rings() {
  const int32_t gap = gapOf(), l = k_[2];
  const int32_t swell = l < 0 ? mix(150, 0, -l) : 150, bead = l < 0 ? mix(16, 0, -l) : mix(16, 100, l), dv = (NIP * lie_[3]) >> 8;
  int32_t u = u_, v = v_, n = 0, next = 0, along = 0;
  spot(u, v);
  int32_t x = px, y = py;
  for (int32_t g = 0; g < 900 && n < MOST && along <= gone; g++) {
    u = (u - NIP) & (TURN - 1), v = (v - dv) & (TURN - 1), spot(u, v);
    const int32_t dx = px - x, dy = py - y, d = imax(1, root(dx * dx + dy * dy));
    for (; next <= along + d && next <= gone && n < MOST; next = n ? next + gap : slip, n++) {
      const int32_t f = ((next - along) * 256) / d;
      const int32_t beads = mix(0, bead, imin(256, next >> 5));  // the mouth stays as it is
      int32_t b = 0, c = -1;
      for (int32_t j = 0; j < gulps; j++) {
        const int32_t z = (next - at_[j]) >> 4;
        if (c < 0 && z <= 0) c = hue_[j];  // the newest mouthful that has gone by
        if (z > -288 && z < 288) { const int32_t q = 256 - (z * z) / 324; b = imax(b, (q * q) >> 8); }
      }
      X_[n] = (x + ((dx * f) >> 8)) >> 2, Y_[n] = (y + ((dy * f) >> 8)) >> 2, B_[n] = b;
      C_[n] = c >= 0 ? c : gulps ? (hue_[gulps - 1] + 3) & 3 : coat_;
      R_[n] = (WIDE * (256 + ((b * swell) >> 8) + ((sine((wave - next * 1700) & (TURN - 1)) * beads) >> 14) - (beads >> 2))) >> 8;
    }
    along += d, x = px, y = py;
  }
  n_ = n;
  return gap;
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (tone != k_[3]) tone = k_[3], paint();
  lie();
  const int32_t gap = rings(), n = n_, back = (5120 + gap - 1) / gap, skip = (1200 + gap - 1) / gap;  // a ring throws its shadow on what lies 20 LEDs or more further down the tube, and every fifth LED is often enough
  const int32_t drop = gulps && at_[0] < 0 ? hue_[0] : -1;
  for (int32_t y = 0; y < H_; y++) {
    const int32_t cy = y * 64 + 32;
    int32_t open = W_;
    for (int32_t q = 0; q < W_; q++) bare[q] = 256, red_[q] = 0, green_[q] = 0, blue_[q] = 0, shade[q] = 0;
    for (int32_t j = 0; j < n + back && open; j++) {  // from the mouth back, so that an LED is done as soon as it is covered
      const int32_t m = j - back;
      if (m >= 0 && m < n && (born - m + 65536) % skip == 0) {
        const int32_t r = R_[m] + 224, dy = cy - Y_[m] - 300;
        if (dy > -r && dy < r) {
          const int32_t e = r * r - dy * dy, half = root(e), cx = X_[m] + 170, z = imin(W_ - 1, (cx + half - 32) >> 6);
          for (int32_t q = imax(0, (cx - half + 31) >> 6); q <= z; q++) if (bare[q]) {
            const int32_t dx = q * 64 + 32 - cx, v = (e - dx * dx) >> 11;
            if (v > shade[q]) shade[q] = v;
          }
        }
      }
      if (j >= n) continue;
      const int32_t r = R_[j], o = r + 32, dy = cy - Y_[j];
      if (dy <= -o || dy >= o) continue;
      const int32_t e = o * o - dy * dy, half = root(e), cx = X_[j], z = imin(W_ - 1, (cx + half - 32) >> 6), inv = 524288 / r, lump = B_[j] >> 3;
      const uint32_t* const coat = ramp + C_[j] * 64;
      for (int32_t q = imax(0, (cx - half + 31) >> 6); q <= z; q++) {
        if (!bare[q]) continue;
        const int32_t dx = q * 64 + 32 - cx, edge = (((e - dx * dx) >> 6) * inv) >> 14;  // how far inside the rim, 64ths of an LED
        if (edge <= 0) continue;
        const int32_t dim = imin(256, shade[q]);
        int32_t t = 128 + ((((dx * 72 + dy * 118) >> 6) * inv) >> 13);  // from the lit side to the dark side, and more of either at the rim
        if (edge < 170) t += ((t - 128) * (170 - edge)) >> 7;
        uint32_t c = coat[clip(t - lump + (dim >> 1), 0, 255) >> 2];
        if (!j) {  // the mouth, and the paint in it
          const int32_t h = edge - 330;  // a lip five LEDs thick, so the mouth is widest as it swallows
          if (h > 0) c = blend(c, drop < 0 ? blend(DARK, coat[63], clip(128 + ((dx + dy) >> 3), 0, 255)) : ramp[drop * 64 + (clip(t, 0, 255) >> 2)], imin(256, h * 4));
        }
        if (dim) c = blend(c, DARK, (dim * 110) >> 8);
        const int32_t w = (imin(256, edge * 4) * bare[q]) >> 8;
        red_[q] += (int32_t)((c >> 16) & 255) * w, green_[q] += (int32_t)((c >> 8) & 255) * w, blue_[q] += (int32_t)(c & 255) * w, bare[q] -= w;
        if (!bare[q]) open--;
      }
    }
    for (int32_t q = 0; q < W_; q++) {
      const int32_t m = bare[q];
      if (m) {
        const uint32_t c = shade[q] ? blend(ground[y], under, (imin(256, shade[q]) * 150) >> 8) : ground[y];
        red_[q] += (int32_t)((c >> 16) & 255) * m, green_[q] += (int32_t)((c >> 8) & 255) * m, blue_[q] += (int32_t)(c & 255) * m;
      }
      PFCanvas::setPixel(q, y, (uint8_t)(red_[q] >> 8), (uint8_t)(green_[q] >> 8), (uint8_t)(blue_[q] >> 8));
    }
  }
  PFCanvas::present();
}
}  // namespace DownInOne
