// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Ring the Changes
// Author:  patternflow-lab
// Lineage: Euler's disc, the coin that rings faster and faster until it stops dead, after Moffatt, 2000, seen only by its shadows. A ring lit from a point throws an ellipse, so each shadow is worked out whole and not a point at a time. Pattern round 733
// Twin:    incoming/pattern-study/patterns/ring-the-changes.js (the JavaScript is the source of truth)
//
// The device's copy of Ring the Changes, in the form Pattern Lab's C++
// export writes: one namespace with NAME, KNOB_LABELS, setup(), update() and
// draw(). Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. The row is what this is built around. Each shadow is two ellipses, and
// a row only wants to know where each begins and ends, so the edges are put
// down as differences and the row is added up once however many rings there
// are. A ring lying flat has the same shadow under all three lamps and is
// worked out once. Fewer rings are in the air than on the screen for the same
// reason. By incoming/pattern-study/tools/work.ts a frame is about 7.6 ms
// where the knobs open and 11.0 ms at the dearest setting, six thin hoops.
//
// Nothing is a float but the knobs, nothing calls libm, and nothing is
// allocated, in setup() or after it. The ellipses want more than 32 bits, so
// they are worked out in 64, at most thirty-six of them a frame.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace RingTheChanges {
const char* NAME = "Ring the Changes";
const char* const KNOB_LABELS[4] = {"Split", "Rings", "Hole", "Colour"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W_ = FRAME_W, H_ = FRAME_H, TICK = 8333, MOST = 6, FAR_ = 6400, FLAT = 384;  // a tick is in microseconds, 120 a second; rings at most; how far behind the screen the lamps are, 64ths of an LED; and how nearly edge on to a lamp a ring may be
constexpr int32_t LAY[MOST][MOST * 3] = {  // where each ring lies and how wide it is from the middle, in LEDs, for one ring and up to six
  {32, 62, 34},
  {25, 38, 35, 46, 103, 21},
  {21, 30, 31, 49, 75, 18, 20, 106, 23},
  {20, 25, 26, 50, 55, 16, 17, 78, 18, 45, 106, 22},
  {20, 22, 22, 50, 45, 16, 17, 67, 17, 47, 85, 18, 18, 109, 19},
  {20, 20, 21, 49, 38, 16, 16, 59, 16, 46, 74, 17, 18, 94, 17, 47, 111, 17},
};
constexpr uint32_t SETS[3][4] = {  // the three lamps, and the ink where none of them reaches
  {0xf54600, 0x009655, 0x001987, 0x0a0420},
  {0xa90007, 0x04bf00, 0x460064, 0x0a0420},
  {0xac2a01, 0x0d6e00, 0x0003dd, 0x0a0420},
};
constexpr int32_t SOFT[4] = {-3, 1, -1, 3};  // the lamps are not points, so the edge of a shadow is four edges, one for each quarter of a row
constexpr int32_t EDGES = MOST * 3 * 2;

float splitK = 0.0f, ringsK = 2.0f, holeK = 0.0f, colourK = 0.06f;  // where the Lab opens them

static int16_t SIN[1025], ARC[1026];  // Q14: Bhaskara's rational sine, and how wide a circle is so far from its middle
static uint32_t seed = 0, count_ = 0, light[4];
static int32_t k_[4], want[4], x_[MOST], y_[MOST], dx_[MOST], dy_[MOST], r_[MOST], z_[MOST], z0[MOST], top[MOST], tilt[MOST], tilt0[MOST], tilt1[MOST], land[MOST], turn[MOST], way[MOST], mode[MOST], t_[MOST], air[MOST], roll[MOST], lie[MOST];
static int32_t acc = 0, rest = 0, lamp = 0, tone = -1;
static int32_t ey[EDGES], ex[EDGES], lean[EDGES], from[EDGES], till[EDGES], wide[EDGES * 4], tall[EDGES * 4], inv[EDGES * 4];  // each ring's shadow from each lamp is an outer ellipse and an inner one: where its middle is, how far it leans, and four times over, how wide and how tall it is, 64ths of an LED
static int32_t sum[4][W_ + 2], across[3][W_], fall[3][W_];  // a row of LEDs under each lamp: how much more of each is in shadow than of the one before, 256ths. The fourth is for rings lying flat, whose shadow is the same under all three
static uint32_t fullrb[3][W_], fullg[3][W_];  // what a lamp gives where nothing is in its way, for four rows at a time
static bool on[EDGES], first = true;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t mix(int32_t a, int32_t b, int32_t t) { return a + (((b - a) * t) >> 8); }
static inline uint32_t blend(uint32_t a, uint32_t b, int32_t t) {
  const uint32_t u = (uint32_t)t, w = 256 - u;  // red and blue at once, then green
  return ((((a & 0xff00ff) * w + (b & 0xff00ff) * u) >> 8) & 0xff00ff) | ((((a & 0xff00) * w + (b & 0xff00) * u) >> 8) & 0xff00);
}
static inline uint32_t hash() {
  uint32_t h = ((seed + count_++) * 374761393u) ^ 0x5bd1e995u;
  h = (h ^ (h >> 13)) * 1103515245u;
  return h ^ (h >> 16);
}
static int32_t root(uint32_t v) {
  uint32_t r = 0;
  for (uint32_t b = 32768; b; b >>= 1) if ((r + b) * (r + b) <= v) r += b;
  return (int32_t)r;
}
static inline int32_t sine(int32_t a) {  // 65536 to a turn
  const int32_t i = (a >> 6) & 1023;
  return SIN[i] + (((SIN[i + 1] - SIN[i]) * (a & 63)) >> 6);
}
static inline int32_t many() { return clip((k_[1] + 128) >> 8, 1, MOST); }

static void flick(int32_t i, bool hard) {  // up it goes and over, to come down on its rim
  const uint32_t h = hash(), g = hash();
  if (!tilt[i]) turn[i] = (int32_t)(h & 65535u);
  z0[i] = z_[i], tilt0[i] = tilt[i] & 32767, land[i] = 6300 + (int32_t)((h >> 16) & 2047u), tilt1[i] = (k_[2] > 128 ? (tilt0[i] < 16384 ? 0 : 32768) : tilt0[i] < 20000 ? 32768 : 65536) + land[i];  // a thin hoop does not turn over, or its edges going by would flash
  top[i] = hard ? 2800 - (z_[i] >> 1) : 1350 + (int32_t)(g & 511u), air[i] = hard ? 190 + (int32_t)(g & 15u) : 146 + (int32_t)((g >> 9) & 31u);
  dx_[i] = ((int32_t)((g >> 14) & 511u) - 256) * 12, dy_[i] = ((int32_t)((g >> 23) & 511u) - 256) * 12;
  way[i] = h >> 31 ? 1 : -1, roll[i] = 260 + (int32_t)((h >> 27) & 15u) * 5, lie[i] = 24 + (int32_t)((g >> 4) & 31u) + many() * 14, mode[i] = 0, t_[i] = 0;
}
static void step() {
  for (int32_t i = 0; i < 4; i++) { const int32_t d = want[i] - k_[i], e = d >> 4; k_[i] += e ? e : (d > 0 ? 1 : 0); }
  rest -= rest > 0 ? 1 : 0, lamp = (lamp + 26) & 65535;
  const int32_t n = many();
  const int32_t* lay = LAY[n - 1];
  int32_t up = n > 4 ? -1 : 0;  // how many are in the air: one at a time, or two when there are five or six
  for (int32_t i = 0; i < MOST; i++) up += r_[i] && !mode[i] ? 1 : 0;
  for (int32_t i = 0; i < MOST; i++) {
    const int32_t to = i < n ? lay[i * 3 + 2] * 1024 : 0;
    if (!r_[i] && !to) continue;
    if (!r_[i]) x_[i] = lay[i * 3] * 1024, y_[i] = lay[i * 3 + 1] * 1024, z_[i] = 0, tilt[i] = 0, mode[i] = 2, t_[i] = 0, lie[i] = 1;  // one more swells up out of nothing
    r_[i] += clip(to - r_[i], -200, 200);
    if (i < n) x_[i] += (lay[i * 3] * 1024 + dx_[i] - x_[i]) >> (mode[i] ? 6 : 5), y_[i] += (lay[i * 3 + 1] * 1024 + dy_[i] - y_[i]) >> (mode[i] ? 6 : 5);
    const int32_t R = r_[i] >> 4;
    t_[i]++;
    if (mode[i] == 0) {
      const int32_t f = (t_[i] * 4096) / air[i];
      if (t_[i] >= air[i]) mode[i] = 1, t_[i] = 0, tilt[i] = land[i], z_[i] = (R * sine(tilt[i])) >> 14;
      else tilt[i] = tilt0[i] + (((tilt1[i] - tilt0[i]) * f) >> 12), z_[i] = z0[i] + (((((R * sine(land[i])) >> 14) - z0[i]) * f) >> 12) + ((top[i] * ((f * (4096 - f)) >> 12)) >> 10);
    } else if (mode[i] == 1) {
      const int32_t q = t_[i] < roll[i] ? root((uint32_t)(((roll[i] - t_[i]) * 65536) / roll[i])) : 0;  // how far over it still leans, 256ths of what it came down at
      tilt[i] = (land[i] * q) >> 8, z_[i] = (R * sine(tilt[i])) >> 14;
      if (q < 4) mode[i] = 2, t_[i] = 0, tilt[i] = 0, z_[i] = 0;
      else turn[i] = (turn[i] + way[i] * imin(1150, 116480 / root((uint32_t)q << 8))) & 65535;
    } else if (t_[i] >= lie[i] && up < 1) flick(i, false), up++;
  }
}

void setup() {
  for (int32_t i = 0; i < 512; i++) {
    const int32_t v = i * (512 - i), q = imin(16384, (int32_t)(((int64_t)v * 65536) / (327680 - v)));
    SIN[i] = (int16_t)q, SIN[i + 512] = (int16_t)-q;
  }
  SIN[1024] = 0, ARC[1025] = 0;
  for (int32_t i = 0; i <= 1024; i++) ARC[i] = (int16_t)root((uint32_t)(1048576 - i * i) * 256u);
  for (int32_t i = 0; i < MOST; i++) x_[i] = y_[i] = dx_[i] = dy_[i] = r_[i] = z_[i] = z0[i] = top[i] = tilt[i] = tilt0[i] = tilt1[i] = land[i] = turn[i] = way[i] = mode[i] = t_[i] = air[i] = roll[i] = lie[i] = 0;
  for (int32_t l = 0; l < 4; l++) for (int32_t i = 0; i < W_ + 2; i++) sum[l][i] = 0;
  first = true, acc = 0, rest = 0, lamp = 0, tone = -1, seed = 0, count_ = 0;
}

void update(float dt, const InputFrame& input) {
  static float* const knob[4] = {&splitK, &ringsK, &holeK, &colourK};
  static const float RANGE[4][2] = {{-1.0f, 1.0f}, {1.0f, 6.0f}, {-1.0f, 1.0f}, {0.0f, 1.0f}};
  for (int32_t i = 0; i < 4; i++) {
    const float lo = RANGE[i][0], hi = RANGE[i][1];
    PFParams::apply(input, i, knob[i], lo, hi, (hi - lo) / 48.0f);
    want[i] = clip(PFMath::ifloor(*knob[i] * 256.0f + 0.5f), PFMath::ifloor(lo * 256.0f), PFMath::ifloor(hi * 256.0f));
  }
  if (first) {  // the first lies flat and goes up at once, and the others are still rolling
    first = false, seed = esp_random();
    for (int32_t i = 0; i < 4; i++) k_[i] = want[i];
    lamp = (int32_t)(hash() & 65535u);
    const int32_t n = many();
    const int32_t* lay = LAY[n - 1];
    for (int32_t i = 0; i < n; i++) x_[i] = lay[i * 3] * 1024, y_[i] = lay[i * 3 + 1] * 1024, r_[i] = lay[i * 3 + 2] * 1024, mode[i] = i ? 1 : 2, lie[i] = i ? 40 : 8, land[i] = 7000, way[i] = i & 1 ? 1 : -1, roll[i] = 330, t_[i] = i * 40, turn[i] = (lamp + i * 23000) & 65535;
  }
  if (input.btnPressed[0] && !rest) { rest = 190; for (int32_t i = 0; i < MOST; i++) if (r_[i]) flick(i, true); }
  acc += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  while (acc >= TICK) acc -= TICK, step();
}

static void ellipse(int32_t e, int32_t rr, bool outer, int32_t wx, int32_t wy, int32_t wz, int32_t gx, int32_t gy, int32_t m, int32_t sx, int32_t sy, int32_t soft) {  // the cone from a lamp through a ring, cut by the screen: a x^2 + 2b xy + c y^2 + 2p x + 2q y = u
  typedef int64_t L;
  const L far = wx * wx + wy * wy + wz * wz - rr * rr;  // Q12
  const L a = 65536 + ((2 * (L)gx * wx) >> 10) + (((((L)gx * gx) >> 12) * far) >> 24), b = (((L)gy * wx + (L)gx * wy) >> 10) + (((((L)gx * gy) >> 12) * far) >> 24), c = 65536 + ((2 * (L)gy * wy) >> 10) + (((((L)gy * gy) >> 12) * far) >> 24);  // Q16
  const L rm = ((L)(rr * rr) * m) >> 14, p = (rm * gx) >> 20, q = (rm * gy) >> 20, u = (rm * m) >> 14, det = (a * c - b * b) >> 16;  // Q12, and Q16
  on[e] = false;
  if (a <= 0 || det <= 0) return;
  const L x = (b * q - c * p) / det, y = (b * p - a * q) / det, v = u - ((p * x + q * y) >> 12);  // Q12
  if (v <= 0) return;
  const int32_t w = root((uint32_t)((v * 65536) / a)), h = root((uint32_t)((v * ((a * 65536) / det)) >> 16));  // Q6
  on[e] = true, ex[e] = sx + (int32_t)(x >> 6), ey[e] = sy + (int32_t)(y >> 6), lean[e] = (int32_t)((b * 4096) / a);
  for (int32_t j = 0; j < 4; j++) {
    const int32_t d = (soft * SOFT[j]) >> 3, o = e * 4 + j;
    tall[o] = h + (outer ? d : -d), wide[o] = w + (outer ? d : -d), inv[o] = tall[o] > 0 && wide[o] > 0 ? 4194304 / tall[o] : 0;
  }
  from[e] = clip((ey[e] - h - soft) >> 6, 0, H_), till[e] = clip((ey[e] + h + soft) >> 6, -1, H_ - 1);
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (tone != k_[3]) { tone = k_[3]; const int32_t t = imin(511, k_[3] * 2); for (int32_t i = 0; i < 4; i++) light[i] = blend(SETS[t >> 8][i], SETS[(t >> 8) + 1][i], t & 255); }
  const int32_t apart = k_[0] < 0 ? mix(448, 2304, 256 + k_[0]) : mix(2304, 4480, k_[0]), hole = k_[2] < 0 ? mix(0, 133, 256 + k_[2]) : mix(133, 205, k_[2]);
  int32_t lx[3], ly[3];
  for (int32_t l = 0; l < 3; l++) {
    lx[l] = 2048 + ((apart * sine(lamp + l * 21845 + 16384)) >> 14), ly[l] = 4096 + ((((apart * 5) >> 2) * sine(lamp + l * 21845)) >> 14);
    for (int32_t q = 0; q < W_; q++) { const int32_t dx = q - (lx[l] >> 6); across[l][q] = dx * dx * 460; }
  }
  for (int32_t i = 0; i < MOST; i++) for (int32_t l = 0; l < 3; l++) {
    const int32_t e = (i * 3 + l) * 2, R = r_[i] >> 4;
    on[e] = on[e + 1] = false;
    if (R < 64 || (l && !tilt[i] && !z_[i])) continue;
    const int32_t cx = x_[i] >> 4, cy = y_[i] >> 4, cz = z_[i], st = sine(tilt[i]), wx = cx - lx[l], wy = cy - ly[l], wz = cz - FAR_;
    int32_t nx = (st * sine(turn[i] + 16384)) >> 14, ny = (st * sine(turn[i])) >> 14, K = -((nx * wx + ny * wy + sine(tilt[i] + 16384) * wz) >> 14);  // which way it faces, and how squarely the lamp sees it
    if (K < 0) K = -K, nx = -nx, ny = -ny;
    K = imax(K, FLAT);
    const int32_t gx = (nx * 4096) / K, gy = (ny * 4096) / K, m = (FAR_ * 16384) / (FAR_ - cz), soft = (cz * 9) >> 8;  // Q20 and Q14
    const int32_t sx = lx[l] + (int32_t)(((int64_t)wx * m) >> 14), sy = ly[l] + (int32_t)(((int64_t)wy * m) >> 14), inner = imin((R * (i & 1 ? hole - ((hole * (256 - hole) * 180) >> 16) : hole)) >> 8, R - 170);  // every other ring has a smaller hole
    ellipse(e, R, true, wx, wy, wz, gx, gy, m, sx, sy, soft);
    if (inner > 40) ellipse(e + 1, inner, false, wx, wy, wz, gx, gy, m, sx, sy, soft);
  }
  int32_t live[EDGES], under[EDGES], edges = 0;
  for (int32_t e = 0; e < EDGES; e++) if (on[e]) live[edges] = e, under[edges++] = tilt[e / 6] || z_[e / 6] ? (e >> 1) % 3 : 3;
  uint32_t lrb[3], lg[3];
  for (int32_t l = 0; l < 3; l++) lrb[l] = light[l] & 0xff00ff, lg[l] = (light[l] >> 8) & 255;
  const uint32_t irb = (light[3] & 0xff00ff) * 256u, ig = ((light[3] >> 8) & 255) * 256u;
  for (int32_t y = 0; y < H_; y++) {
    if (!(y & 3)) for (int32_t l = 0; l < 3; l++) {  // a lamp lights the screen less the farther off it stands
      const int32_t dy = y - (ly[l] >> 6), down = dy * dy * 220;
      for (int32_t q = 0; q < W_; q++) { const uint32_t f = (uint32_t)imax(150, 256 - ((across[l][q] + down) >> 16)); fall[l][q] = (int32_t)f, fullrb[l][q] = lrb[l] * f, fullg[l][q] = lg[l] * f; }
    }
    for (int32_t n = 0; n < edges; n++) {
      const int32_t e = live[n];
      if (y < from[e] || y > till[e]) continue;
      int32_t* const add = sum[under[n]];
      const int32_t s = e & 1 ? -1 : 1;
      int32_t dy = y * 64 + 8 - ey[e];
      for (int32_t o = e * 4; o < e * 4 + 4; o++, dy += 16) {
        const int32_t up = dy < 0 ? -dy : dy;
        if (up >= tall[o] || !inv[o]) continue;
        const int32_t q = up * inv[o], i = q >> 12, h = (wide[o] * (ARC[i] + (((ARC[i + 1] - ARC[i]) * ((q >> 4) & 255)) >> 8))) >> 14, mid = ex[e] - ((lean[e] * dy) >> 12);
        const int32_t a = clip(mid - h, 0, W_ * 64), b = clip(mid + h, 0, W_ * 64), af = (a & 63) * s, bf = (b & 63) * s;
        int32_t* const pa = add + (a >> 6);
        int32_t* const pb = add + (b >> 6);
        pa[0] += 64 * s - af, pa[1] += af, pb[0] -= 64 * s - bf, pb[1] -= bf;
      }
    }
    int32_t dark[3] = {256, 256, 256};
    for (int32_t q = 0; q < W_; q++) {
      uint32_t rb = irb, g = ig;
      const int32_t flat = sum[3][q];
      sum[3][q] = 0;
      for (int32_t l = 0; l < 3; l++) {
        const int32_t v = dark[l] -= sum[l][q] + flat;
        sum[l][q] = 0;
        if (v >= 256) rb += fullrb[l][q], g += fullg[l][q];
        else if (v > 0) { const uint32_t f = (uint32_t)(fall[l][q] * v) >> 8; rb += lrb[l] * f, g += lg[l] * f; }
      }
      PFCanvas::setPixel(q, y, (uint8_t)(rb >> 24), (uint8_t)(g >> 8), (uint8_t)(rb >> 8));
    }
    for (int32_t l = 0; l < 4; l++) sum[l][W_] = sum[l][W_ + 1] = 0;
  }
  PFCanvas::present();
}
}  // namespace RingTheChanges
