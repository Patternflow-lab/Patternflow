// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Into the Fold
// Author:  patternflow-lab
// Lineage: original, pattern round 721; a sheet pushed sideways by three slow sine waves and laid on the panel in threads of light, so it is brightest where the sheet folds (a caustic), and the way each patch is turned tells the face from the lining
// Twin:    incoming/pattern-study/patterns/into-the-fold.js (the JavaScript is the source of truth)
//
// The device's copy of Into the Fold, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. The cloth is a net of 425 corners, each three sines and a turn. Of its
// 384 patches the ones off the panel are passed over, about a hundred at the
// opening. The rest are laid down in threads about an LED apart that run down the
// cloth, so the work goes with how much of the panel is covered and not with
// how it is folded: some 1,100 threads and 7,700 LEDs of thread a frame at the
// opening. An LED of thread is three
// products and three sums into a sheet of 16-bit light, one sheet for the face
// and one for the lining. There are two divides to a patch and none to a
// thread, whose length is looked up. The panel is then one pass of look-ups,
// with a divide only where the lining lies over the face.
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

namespace IntoTheFold {
const char* NAME = "Into the Fold";
const char* const KNOB_LABELS[4] = {"Lean", "Twists", "Width", "Hue"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W_ = FRAME_W, H_ = FRAME_H, TICK = 16667, EW = W_ + 4, EH = H_ + 4;  // microseconds, 60 ticks a second; the light is gathered with two LEDs to spare on every side
constexpr int32_t NU = 16, NV = 24, ROW_ = NU + 1, NET = ROW_ * (NV + 1), FULL = 2048;  // the cloth is a net of patches: how many across and how many along
constexpr int32_t KU[3] = {2934, -1956, 4694}, KV[3] = {1568, 2424, -1853};  // three waves run through it: how far each turns from patch to patch across and along, 65536ths of a turn
constexpr int32_t AU[3] = {15, 11, 5}, AV[3] = {2, 3, 1};  // and how far it pushes the cloth to the side and along, LEDs
constexpr uint32_t GO[3] = {1540000u, 1140000u, 1325000u}, FROM[3] = {2587200000u, 3282330000u, 665293704u};  // how fast each turns, 4294967296ths of a turn in a tick, and where it starts
constexpr int32_t THREADS = 205, BELL[9] = {63, 113, 165, 207, 235, 249, 255, 256, 256};  // how thick the cloth is from its edge to its middle, 256ths
constexpr uint32_t FACE[5][5] = {  // what a level of light looks like on the face, for five places of the last knob
  {0x000000, 0x144532, 0x2d9c68, 0x55da90, 0xaaecbd},
  {0x000000, 0x0f2e47, 0x26779c, 0x54b7cd, 0xc2e9f1},
  {0x000000, 0x11185a, 0x2b50ac, 0x5fa1d6, 0xb8dbee},
  {0x000000, 0x201056, 0x5e2da6, 0x9d5ecd, 0xd8b3e8},
  {0x000000, 0x4a0c11, 0xb22d2a, 0xcf634f, 0xe6b098},
};
constexpr uint32_t LINING[5][5] = {  // and on the lining
  {0x000000, 0x324817, 0x86a637, 0xc5e26c, 0xe6f5b7},
  {0x000000, 0x1a4218, 0x4b9841, 0x91d87d, 0xd9f4ca},
  {0x000000, 0x134138, 0x2b9375, 0x6cd9b1, 0xc9f5dd},
  {0x000000, 0x13385d, 0x3080af, 0x71c2e0, 0xc5e9f3},
  {0x000000, 0x201056, 0x5e2da6, 0x9d5ecd, 0xd8b3e8},
};

float leanK = 0.0f, twistsK = 2.0f, widthK = 0.0f, hueK = 0.06f;  // where the Lab opens them

static uint16_t *face = nullptr, *lining = nullptr;
static uint32_t *one = nullptr, *two = nullptr;
static int32_t *netX = nullptr, *netY = nullptr, *netL = nullptr;
static int16_t SIN[1025], LAMP[257], VEIL[257], LEVEL[FULL];
static int32_t k_[4], want[4], acc = 0, hue = -1000;
static uint32_t ph[3];
static int32_t PART[65], OVER[512], TAP[32];
static bool first = true;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t mix(int32_t a, int32_t b, int32_t t) { return a + (((b - a) * t) >> 8); }
static inline int32_t sin14(int32_t a) {
  const int32_t i = (a >> 6) & 1023;
  return SIN[i] + (((SIN[i + 1] - SIN[i]) * (a & 63)) >> 6);
}
static inline int32_t far(int32_t a, int32_t b) {  // how long a side is, near enough
  const int32_t p = a < 0 ? -a : a, q = b < 0 ? -b : b;
  return p > q ? p + ((q * 3) >> 3) : q + ((p * 3) >> 3);
}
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
    C[i] = top > 12 ? c : 0;  // under what the panel shows
  }
}

void setup() {
  if (!face) face = (uint16_t*)PFMem::alloc(EW * EH * sizeof(uint16_t));
  if (face && !lining) lining = (uint16_t*)PFMem::alloc(EW * EH * sizeof(uint16_t));
  if (lining && !one) one = (uint32_t*)PFMem::alloc(1024 * sizeof(uint32_t));
  if (one && !two) two = (uint32_t*)PFMem::alloc(1024 * sizeof(uint32_t));
  if (two && !netX) netX = (int32_t*)PFMem::alloc(NET * 3 * sizeof(int32_t));
  if (!netX) return;
  netY = netX + NET, netL = netY + NET;
  for (int32_t i = 0; i <= 512; i++) {  // Bhaskara's rational sine
    const int32_t v = i * (512 - i), q = (int32_t)(((int64_t)v * 262144) / (1310720 - 4 * v));
    SIN[i] = (int16_t)q, SIN[i + 512] = (int16_t)-q;
  }
  uint32_t a = 16777216, b = 16777216;
  for (int32_t i = 0; i < FULL; i++) {  // light saturates the way film does, a quick part and a slow one, 1023rds
    LEVEL[i] = (int16_t)((757ull * (16777216u - a) + 266ull * (16777216u - b)) / 16777216u);
    if (i >= 20) a = (uint32_t)(((uint64_t)a * 65026) / 65536), b = (uint32_t)(((uint64_t)b * 65472) / 65536);
  }
  for (int32_t i = 0; i < 257; i++) {
    LAMP[i] = (int16_t)(16 + ((((i * i) >> 8) * 400 + i * 45) >> 8));  // the cloth is lit from one side: from its shaded end to its lit one, 256ths
    const int32_t u = clip(imax(0, i - 51) * 256 / 90, 0, 256);
    VEIL[i] = (int16_t)(256 - ((u * u * (768 - 2 * u)) >> 16));  // how much of the face shows through the lining, by the lining's share of the light
  }
  for (int32_t i = 0; i < 65; i++) PART[i] = 65536 / imax(1, i);  // one over a number of threads, 65536ths
  for (int32_t i = 0; i < 512; i++) OVER[i] = 16777216 / (i + 512);  // and one over 512 to 1023, 16777216ths
  for (int32_t i = 0; i < 32; i++) TAP[i] = ((2 * i + 1) * (2 * i + 1)) >> 5;  // how much of a thread falls on the LED beside its own, by how near it runs, 256ths
  first = true, acc = 0, hue = -1000;
}

static void step() {
  for (int32_t i = 0; i < 4; i++) {
    const int32_t d = want[i] - k_[i], e = d >> 3;
    k_[i] += e ? e : d > 0 ? 1 : 0;
  }
  for (int32_t i = 0; i < 3; i++) ph[i] += GO[i];
}

void update(float dt, const InputFrame& input) {
  if (!netX) return;
  static float* const knob[4] = {&leanK, &twistsK, &widthK, &hueK};
  static const float RANGE[4][2] = {{-1.0f, 1.0f}, {1.0f, 4.0f}, {-1.0f, 1.0f}, {-1.0f, 1.0f}};
  for (int32_t i = 0; i < 4; i++) {
    const float lo = RANGE[i][0], hi = RANGE[i][1];
    PFParams::apply(input, i, knob[i], lo, hi, (hi - lo) / 48.0f);
    want[i] = clip(PFMath::ifloor(*knob[i] * 256.0f + 0.5f), i == 1 ? 256 : -256, i == 1 ? 1024 : 256);
  }
  if (first) {
    first = false;
    const uint32_t seed = esp_random();
    for (uint32_t i = 0; i < 3; i++) ph[i] = FROM[i] + (hash(seed + i) >> 5);  // near the pose it opens best in, never quite the same
    for (int32_t i = 0; i < 4; i++) k_[i] = want[i];
  }
  acc += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  while (acc >= TICK) acc -= TICK, step();
}

static inline int32_t iabs(int32_t v) { return v < 0 ? -v : v; }
static inline void add(uint16_t& to, int32_t v) { to = (uint16_t)imin(65535, to + v); }
// One thread of the cloth, laid along the way it runs furthest: an LED at a time, each shared with the LEDs on both sides of it.
static void thread(uint16_t* to, int32_t along, int32_t over, int32_t most, int32_t wide, int32_t p, int32_t q, int32_t pl, int32_t p1, int32_t q1, int32_t ql, int32_t light) {
  const int32_t run = p1 - p;
  if (run < 65536) {  // shorter than an LED, so all of it falls in one place, on the four LEDs round it
    const int32_t u = p + (run >> 1), v = (q + q1) >> 1, m = u >> 16, n = v >> 16;
    if (m < 0 || n < 0 || m >= most || n > wide + 1) return;
    uint16_t* const o = to + m * along + n * over;
    const int32_t e = (light * ((pl + ql) >> 1)) >> 8, right = (e >> 4) * ((u >> 12) & 15), left = e - right, f = (v >> 12) & 15, a = (left >> 4) * f, b = (right >> 4) * f;
    add(o[0], left - a), add(o[along], right - b);
    add(o[over], a), add(o[along + over], b);
    return;
  }
  const int32_t reach = run >> 5, s = 22 - __builtin_clz((uint32_t)reach), inv = OVER[(reach >> s) - 512];  // one over its length
  const int32_t e = ((light >> 2) * inv) >> (11 + s);  // the light on one LED of it, 8192ths
  if (e * imax(pl, ql) < 102400) return;  // too dim to see
  const int32_t slope = (((q1 - q) >> 8) * inv) >> (5 + s), dw = ((e >> 3) * (((ql - pl) * inv) >> (7 + s))) >> 3;  // how far it leans, and how the light changes along it
  int32_t m = (p + 32768) >> 16, end = (p1 + 32768) >> 16;
  const int32_t off = m * 65536 - p;
  int32_t v = q - 32768 + (((slope >> 4) * (off >> 4)) >> 8), w = e * pl + (((dw >> 4) * (off >> 8)) >> 4), part = (off + 32768) >> 8;  // how much of the first LED it covers, 256ths
  if (m < 0) v -= slope * m, w -= dw * m, m = 0, part = 256;
  const int32_t last = end > most ? 256 : (p1 - end * 65536 + 32768) >> 8;
  if (end > most) end = most;
  for (uint16_t* o = to + m * along; m <= end; m++, o += along, v += slope, w += dw, part = 256) {
    const int32_t n = v >> 16;
    if ((uint32_t)n > (uint32_t)wide) continue;
    const int32_t c = m == end ? last : part, lit = imax(0, w >> 8), all = c == 256 ? lit : (lit * c) >> 8, f = (v >> 11) & 31, a = (all * TAP[31 - f]) >> 8, b = (all * TAP[f]) >> 8;
    uint16_t* const i = o + n * over;
    add(i[0], a), add(i[over], all - a - b), add(i[over * 2], b);
  }
}

void draw() {
  if (!netX) return;
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  const int32_t few = imax(0, 512 - k_[1]), many = imax(0, k_[1] - 512) >> 1;  // how far the twists are turned down and up from two, 256ths
  const int32_t often = few ? mix(540, 120, few) : mix(540, 960, many), wide = k_[2] < 0 ? mix(216, 61, -k_[2]) : mix(216, 400, k_[2]);  // how close the waves are along the cloth, and how wide it is, 256ths
  const int32_t push = (wide * 230) >> 8, pu = (push * (few ? mix(256, 166, few) : mix(256, 170, many))) >> 8, pv = (push * mix(256, 128, many)) >> 8;  // how far the waves push it, to the side and along
  const int32_t span = (((159 * wide) >> 8) * (few ? mix(256, 333, few) : mix(256, 154, many)) * 15) >> 10;  // and how wide a patch is, 256ths of an LED
  const int32_t lean = k_[0] < 0 ? mix(-2200, -13600, -k_[0]) : mix(-2200, 8200, k_[0]), ca = sin14(lean + 16384), sa = sin14(lean);
  const int32_t thick = k_[2] < 0 ? mix(232, 109, -k_[2]) : mix(232, 320, k_[2]);  // a narrow cloth is thinner, so it is no brighter

  // The net: every corner pushed by the waves, turned, and set on the panel, 256ths of an LED.
  for (int32_t j = 0, n = 0; j <= NV; j++)
    for (int32_t i = 0; i < ROW_; i++, n++) {
      int32_t a = 0, b = 0;
      for (int32_t w = 0; w < 3; w++) {
        const int32_t q = sin14((int32_t)(ph[w] >> 16) + KU[w] * (i - 8) + ((KV[w] * often) >> 8) * (j - 12));
        a += AU[w] * q, b += AV[w] * q;
      }
      const int32_t u = (i - 8) * span + ((a * pu) >> 14), v = (j - 12) * 1749 + ((b * pv) >> 14);
      netX[n] = 8576 + ((u * ca + v * sa) >> 14), netY[n] = 16768 + ((v * ca - u * sa) >> 14);
      netL[n] = (LAMP[clip(128 + ((a * 21) >> 16), 0, 256)] * BELL[i < 8 ? i : 16 - i]) >> 8;
    }
  // The light: every patch has as much of it as any other, laid down in threads about an LED apart, so where a patch is squeezed it is bright.
  const int32_t light = (16269 * thick) >> 8;  // of one patch
  memset(face, 0, EW * EH * sizeof(uint16_t));
  memset(lining, 0, EW * EH * sizeof(uint16_t));
  for (int32_t j = 0; j < NV; j++) {
    for (int32_t i = 0; i < NU; i++) {
      const int32_t p = j * ROW_ + i, q = p + ROW_, x0 = netX[p], x1 = netX[q], x2 = netX[p + 1], x3 = netX[q + 1], y0 = netY[p], y1 = netY[q], y2 = netY[p + 1], y3 = netY[q + 1];
      if ((x0 < 0 && x1 < 0 && x2 < 0 && x3 < 0) || (y0 < 0 && y1 < 0 && y2 < 0 && y3 < 0)) continue;
      if ((x0 > 17152 && x1 > 17152 && x2 > 17152 && x3 > 17152) || (y0 > 33536 && y1 > 33536 && y2 > 33536 && y3 > 33536)) continue;
      const int32_t ux = (x1 - x0 + x3 - x2) >> 1, uy = (y1 - y0 + y3 - y2) >> 1, reach = imax(64, imax(iabs(ux), iabs(uy)));  // one thread down the patch, and how many LEDs it steps over
      const int32_t apart = imax(iabs(ux * (y2 - y0) - uy * (x2 - x0)), iabs(ux * (y3 - y1) - uy * (x3 - x1))) / reach, broad = imax(far(x2 - x0, y2 - y0), far(x3 - x1, y3 - y1));  // how far it is across all the threads, and how broad the patch is
      const int32_t nv = clip(imax((apart * THREADS) >> 16, (broad * 2) / reach) + 1, 2, 64), part = PART[nv];
      const int32_t each = (light * part) >> 13, ex = (x2 - x0 + x3 - x1) >> 1, ey = (y2 - y0 + y3 - y1) >> 1;
      const int32_t ax = ((x2 - x0) * part) >> 8, ay = ((y2 - y0) * part) >> 8, al = ((netL[p + 1] - netL[p]) * part) >> 8;  // from thread to thread along its upper edge, 65536ths
      const int32_t bx = ((x3 - x1) * part) >> 8, by = ((y3 - y1) * part) >> 8, bl = ((netL[q + 1] - netL[q]) * part) >> 8;  // and along its lower one
      int32_t gx = x0 * 256 + (ax >> 1), gy = y0 * 256 + (ay >> 1), gl = netL[p] * 256 + (al >> 1), hx = x1 * 256 + (bx >> 1), hy = y1 * 256 + (by >> 1), hl = netL[q] * 256 + (bl >> 1);
      for (int32_t r = 0; r < nv; r++, gx += ax, gy += ay, gl += al, hx += bx, hy += by, hl += bl) {
        uint16_t* const to = ((hx - gx) >> 8) * ey - ((hy - gy) >> 8) * ex > 0 ? lining : face;  // which side of the cloth is towards you
        if (iabs(hx - gx) >= iabs(hy - gy)) {
          if (gx <= hx) thread(to, 1, EW, W_ + 3, H_ + 1, gx, gy, gl >> 8, hx, hy, hl >> 8, each);
          else thread(to, 1, EW, W_ + 3, H_ + 1, hx, hy, hl >> 8, gx, gy, gl >> 8, each);
        } else if (gy <= hy) thread(to, EW, 1, H_ + 3, W_ + 1, gy, gx, gl >> 8, hy, hx, hl >> 8, each);
        else thread(to, EW, 1, H_ + 3, W_ + 1, hy, hx, hl >> 8, gy, gx, gl >> 8, each);
      }
    }
  }
  if (hue != k_[3]) {
    hue = k_[3];
    const int32_t u = imin(1023, (k_[3] + 256) * 2), n = u >> 8;
    ramp(one, FACE[n], FACE[n + 1], u & 255), ramp(two, LINING[n], LINING[n + 1], u & 255);
  }
  for (int32_t v = 0; v < H_; v++) {
    const uint16_t *fa = face + (v + 2) * EW + 2, *li = lining + (v + 2) * EW + 2;
    for (int32_t u = 0; u < W_; u++) {
      if (!(fa[u] | li[u])) continue;
      const int32_t a = LEVEL[fa[u] >> 5], b = LEVEL[li[u] >> 5];
      if (a + b < 24) continue;
      uint32_t c = one[a];
      if (b) {
        const uint32_t q = two[b], h = (uint32_t)VEIL[(b * 256) / (a + b)], rb = (((c & 0xff00ffu) * h) >> 8) & 0xff00ffu, gg = (((c & 0xff00u) * h) >> 8) & 0xff00u;  // the lining lies over the face
        const uint32_t cr = (q & 0xff0000u) + (rb & 0xff0000u), cg = (q & 0xff00u) + gg, cb = (q & 0xffu) + (rb & 0xffu);
        c = (cr < 0xff0000u ? cr : 0xff0000u) | (cg < 0xff00u ? cg : 0xff00u) | (cb < 0xffu ? cb : 0xffu);
      }
      if (c) PFCanvas::setPixel(u, v, (uint8_t)(c >> 16), (uint8_t)(c >> 8), (uint8_t)c);
    }
  }
  PFCanvas::present();
}
}  // namespace IntoTheFold
