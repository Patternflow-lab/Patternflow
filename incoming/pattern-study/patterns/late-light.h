// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Late Light
// Author:  patternflow-lab
// Lineage: original, pattern round 705; the light of one lamp through a pierced wall on a slanting plane (central projection), with a half shadow that widens as it falls
// Twin:    incoming/pattern-study/patterns/late-light.js (the JavaScript is the source of truth)
//
// The device's copy of Late Light, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integers. A tick, 60 a second, moves four knobs, eight
// slow angles and the lamp. The wall is two tables, 4096 places along it and
// 736 up it, and they are worked out again only while a knob moves and for
// two thirds of a second when another window goes by. A frame makes one row of
// 705 places down the floor, two divisions for every second one. An LED then takes three
// multiplies to find where at the wall its light came through, four lookups to
// see what is there, and where it is lit five multiplies more. A round corner
// adds a root from a table, and the leaves add a lookup between four places of
// an 8 KB tile. An LED on a bar or on bare wall stops after the lookups. No
// libm, no division for an LED, and nothing is allocated after setup().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace LateLight {
const char* NAME = "Late Light";
const char* const KNOB_LABELS[4] = {"Cut", "Panes", "Leaves", "Fall"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t TICK = 16667;  // microseconds, 60 ticks a second
constexpr int32_t NZ = 704;      // how far down the floor it goes, quarter LEDs
constexpr int32_t NV = 736;      // eighths of a LED up the wall
constexpr int32_t WALL = 13;
constexpr int32_t GLIDE = 215;    // how far the lamp goes by in a tick, 2048ths of a LED
constexpr int32_t OPEN_ = 279500;  // which windows are there at the start
static const uint8_t ROW[16] = {20, 14, 24, 18, 22, 15, 27, 15, 20, 23, 13, 22, 18, 24, 15, 14};   // LEDs of glass in the sixteen windows of the wall
static const uint8_t HIGH_[16] = {54, 54, 54, 45, 54, 36, 54, 54, 54, 54, 45, 54, 54, 54, 45, 54};  // and how high each one is
static const uint8_t PANE[5] = {80, 18, 10, 7, 5}, BAR[5] = {122, 110, 88, 64, 42};               // LEDs across one pane, and half a bar between two in 64ths
static const int16_t PANED[5] = {2880, 960, 576, 411, 288}, SLAT[5] = {960, 576, 320, 240, 192};   // Q6, one pane and the bar over it, or one slat
static const uint8_t FIRST[8] = {213, 36, 39, 115, 31, 19, 91, 208};                               // where the eight slow angles start, 256ths of a turn
static const uint32_t GO[8] = {1431655, 2008417, 995211, 1318007, 1154000, 640000, 3009721, 2263823};
static const uint32_t DYE[6] = {0x000000, 0x07151a, 0x1c4c54, 0x846a68, 0xe8ae7c, 0xfcecd4};

float cutK = 0.0f, panesK = 2.0f, leavesK = 0.0f, fallK = 0.06f;  // where the Lab opens them

static int16_t DU[4096], DV[NV], TP[512], HP[512], hv_;  // how far inside a pane each place is, along the wall and up it, Q6 LED, where its window ends, and how far in the middle of a pane is
static uint8_t GU[4096], GV[NV];           // how clear the glass is there
static int16_t F[NZ + 1], V[NZ + 1], I_[NZ + 1], R[NZ + 1], T[NZ + 1];
static int16_t SIN[1025], NEAR_[1024], SOFT[257], SH[256];
static uint32_t LUT[256];
static uint8_t* LF = nullptr;  // the leaves, 128 by 64
static uint32_t ph[8];
static int32_t k_[4], want[4], off, lap, px, pv, flare, acc, busy;
static bool fresh = true;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t mix(int32_t a, int32_t b, int32_t t) { return a + (((b - a) * t) >> 8); }
// the sine and cosine of an angle in 65536ths of a turn, Q14
static inline int32_t sin16(int32_t a) {
  const int32_t i = (a >> 6) & 1023;
  return SIN[i] + (((SIN[i + 1] - SIN[i]) * (a & 63)) >> 6);
}
static inline int32_t cos16(int32_t a) { return sin16(a + 16384); }
static inline int32_t slow(int32_t i) { return sin16((int32_t)(ph[i] >> 16)); }
// the root of n, bit by bit
static int32_t root(uint32_t n) {
  uint32_t r = 0;
  for (uint32_t b = 32768; b; b >>= 1)
    if ((r + b) * (r + b) <= n) r += b;
  return (int32_t)r;
}
// a root good to a four hundredth
static inline int32_t quick(uint32_t n) {
  const int32_t s = n < 1024 ? 0 : (23 - __builtin_clz(n)) & ~1;
  return ((int32_t)NEAR_[n >> s] << (s >> 1)) >> 8;
}

void setup() {
  if (!LF) LF = (uint8_t*)PFMem::alloc(8192);
  for (int32_t i = 0; i <= 512; i++) {
    const int32_t v = i * (512 - i), q = (int32_t)(((int64_t)v * 262144) / (1310720 - 4 * v));
    SIN[i] = q;
    SIN[i + 512] = -q;
  }
  for (int32_t i = 0; i < 1024; i++) NEAR_[i] = root((uint32_t)i * 65536u);
  for (int32_t i = 0; i <= 256; i++) SOFT[i] = (i * i * (768 - 2 * i)) >> 16;
  for (int32_t v = 0; v < 256; v++) {
    const int32_t n = imin(4, v / 51), t = v - n * 51;
    LUT[v] = 0;
    for (int32_t s = 16; s >= 0; s -= 8) {
      const int32_t a = (DYE[n] >> s) & 255, b = (DYE[n + 1] >> s) & 255;
      LUT[v] |= (uint32_t)(a + (((b - a) * t * 5) >> 8)) << s;
    }
  }
  fresh = true;
}

// The leaves: how near each place is to the nearest gap between them, 255 in the middle of a gap.
static void grow() {
  int16_t* n = V;  // 384 places nobody needs yet
  for (int32_t i = 0; i < 128; i++) {
    const uint32_t r = esp_random();
    n[i * 3] = 64 + ((r & 255) >> 1), n[i * 3 + 1] = 64 + (((r >> 8) & 255) >> 1), n[i * 3 + 2] = 18 + ((r >> 16) & 15);
  }
  for (int32_t y = 0; y < 64; y++)
    for (int32_t x = 0; x < 128; x++) {
      int32_t most = 0;
      for (int32_t b = -1; b < 2; b++)
        for (int32_t a = -1; a < 2; a++) {
          const int32_t c = (x >> 3) + a, r = (y >> 3) + b, m = ((r & 7) * 16 + (c & 15)) * 3, dx = x * 32 - c * 256 - n[m], dy = y * 32 - r * 256 - n[m + 1];
          most = imax(most, 255 - ((quick((uint32_t)(dx * dx + dy * dy)) * n[m + 2]) >> 5));
        }
      LF[y * 128 + x] = most;
    }
}

template <typename A>
static inline void set(A& at, int32_t d, bool hard) {
  at = hard ? d : at + ((d - at) >> 2);
}
// The windows, as how far inside a pane each place along the wall and up it is.
static void glaze(bool hard) {
  const int32_t k1 = k_[0] >> 8, k2 = clip(((k_[1] >> 8) + 128) >> 8, 0, 4), k3 = k_[2] >> 8;
  const bool slats = k1 < -128;
  const int32_t bare = clip((k3 - 80) * 2, 0, 256), melt = 256 - bare;
  const int32_t thin = k1 < 0 ? 256 + k1 : 256 - (k1 >> 1), gu = slats ? 64 : (((BAR[k2] * thin) >> 8) * melt) >> 8;
  const int32_t tall = 256 + clip(-(k_[3] >> 8), 0, 256);
  const int32_t big = k1 > 128 ? 400 : 256, up = slats ? SLAT[k2] : (PANED[k2] * big) >> 8, gv = ((slats ? up >> 2 : k1 > 0 ? (BAR[k2] * thin) >> 8 : BAR[k2]) * melt) >> 8;
  const int32_t wall = WALL - ((k1 < 0 ? -k1 * 12 : k1 * 7) >> 8);
  for (int32_t j = 0, i = 0; j < 16; j++) {
    const int32_t own = ROW[j] + WALL - wall, wide = own * 64, cols = slats ? 1 : imax(1, ((own * 256) / big + (PANE[k2] >> 1)) / PANE[k2]), pane = ((wide / cols) >> 3) << 3;
    // a window gets another height while it is out of sight, half a lap away
    const int32_t high = HIGH_[(j + (((lap * 16 + (off >> 16) + 8 - j) >> 4) * 5)) & 15] * 64, top = mix((imax(1, (high + (up >> 1)) / up) * (up >> 3) * tall) >> 8, 1000, bare);
    for (int32_t u = 0; u < ROW[j] + WALL; u++) {
      set(TP[((i >> 3) + u - (wall >> 1)) & 511], top, hard);  // it ends halfway along the wall, so the soft edge of the next one ends where that one does
      set(HP[(i >> 3) + u], mix((pane >> 1) - gu, 600, bare), hard);
    }
    const int32_t side = 256 - ((((j * 5) % 7) * 10 * (256 - bare)) >> 8);
    int32_t w = 0;
    for (int32_t u = 0; u < wide; u += 8, i++, w += 8) {
      if (w >= pane && u + pane <= wide) w -= pane;
      set(DU[i], mix((w < pane - w ? w : pane - w) - gu, 300, bare), hard);
      set(GU[i], mix(((255 - ((((w * 256) / pane) * 100) >> 8)) * side) >> 8, 180, bare), hard);
    }
    for (int32_t u = 0; u < wall * 64; u += 8, i++) {
      set(DU[i], mix(-imin(u, wall * 64 - u) - gu, 300, bare), hard);
      set(GU[i], 200, hard);
    }
  }
  hv_ = mix((up >> 1) - gv, 600, bare);  // where a round window has its cross
  for (int32_t i = 0, w = 0; i < NV; i++, w += 8) {
    if (w >= up) w -= up;
    set(DV[i], mix(imin(w, up - w) - gv, 300, bare), hard);
    set(GV[i], mix(255 - ((((w * 256) / up) * 80) >> 8), 220, bare), hard);
  }
}
static void step() {
  const int32_t by = off >> 16;
  for (int32_t i = 0; i < 4; i++) {
    const int32_t d = (want[i] - k_[i]) >> 2;
    if (d) k_[i] += d, busy = 40;
  }
  for (int32_t i = 0; i < 8; i++) ph[i] += GO[i];
  off += GLIDE;
  if (off >= 1048576) off -= 1048576, lap++;
  // a push sets the lamp swinging, and it comes to rest
  pv += (-px * 5 - pv * 3) >> 9;
  px += pv;
  if (flare) flare--;
  // the windows are worked out again while a knob moves and when another one goes by
  if (off >> 16 != by) busy = 40;
  if (busy) busy--, glaze(false);
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &cutK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &panesK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &leavesK, 0.0f, 1.0f, 1.0f / 48.0f);
  PFParams::apply(input, 3, &fallK, -1.0f, 1.0f, 2.0f / 48.0f);
  want[0] = clip(PFMath::ifloor(cutK * 256.0f + 0.5f), -256, 256) * 256;
  want[1] = clip(PFMath::ifloor(panesK * 256.0f + 0.5f), 0, 1024) * 256;
  want[2] = clip(PFMath::ifloor(leavesK * 256.0f + 0.5f), 0, 256) * 256;
  want[3] = clip(PFMath::ifloor(fallK * 256.0f + 0.5f), -256, 256) * 256;
  if (!LF) return;
  if (fresh) {
    fresh = false;
    lap = px = pv = flare = acc = busy = 0;
    for (int32_t i = 0; i < 8; i++) ph[i] = ((uint32_t)FIRST[i] << 24) + (esp_random() >> 6);
    off = OPEN_ + (int32_t)(esp_random() >> 19);
    for (int32_t i = 0; i < 4; i++) k_[i] = want[i];
    grow();
    glaze(true);
  }
  if (input.btnPressed[0]) pv += px < 0 ? 900 : -900, flare = 150;
  acc += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  for (; acc >= TICK; acc -= TICK) step();
}

// Down the floor, every quarter LED: how much of a LED there is one at the window (F, Q10), how high up the wall its light came through (V), how bright it is (I_), how sharp its edges (R), and where among the leaves (T).
static void cast() {
  const int32_t k4 = k_[3] >> 8;
  const int32_t up = 66 * 256 + ((slow(2) * 3800) >> 14) - (k4 > 0 ? (k4 * 8200) >> 8 : 0), z = 68 * 256 + ((slow(3) * 6000) >> 14);  // the lamp, how high and how far behind the wall, Q8 LED
  const int32_t tilt = 256 + (k4 > 0 ? (k4 * 180) >> 8 : k4), rise = k4 < 0 ? -k4 : 0;                                                   // 256 is a floor, 0 a wall that faces the windows
  const int32_t k3 = k_[2] >> 8, lit = 256 + flare, nod = up * 2 + (sin16((int32_t)(ph[7] >> 16) + 9000) >> 6);
  int32_t f = 0, next = 0, sharp = 0;
  for (int32_t i = 0; i <= NZ; i++) {
    const int32_t at = i * 64;
    if (i & 1) {
      f = (f + next) >> 1;
    } else {
      f = i ? next : (z * 16384) / (z + 1536 + rise * 16);
      next = (z * 16384) / (z + 1536 + (((at + 128) * tilt) >> 8) + rise * 16);
      sharp = 16384 / ((((16384 - f) * 380) >> 14) + ((f * 270) >> 14));
    }
    F[i] = f >> 4;
    V[i] = clip((((up * (15180 - f)) >> 14) + (rise ? ((((20500 - ((at * rise) >> 8)) * rise) >> 8) * f) >> 14 : 0)) >> 5, 0, NV - 1);
    I_[i] = (((lit * (200 + ((f * 240) >> 14))) >> 8) * imin(256, i * 12)) >> 8;  // it comes up out of the dark over the first five LEDs
    R[i] = sharp;
    if (k3) T[i] = (nod - ((up * F[i] * 3) >> 11)) & 16383;
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!LF) return;
  const int32_t k1 = k_[0] >> 8, k3 = k_[2] >> 8, cut = imin(k3 * 4 - 40, 118 + ((k3 * 86) >> 8)), bare = clip((k3 - 80) * 2, 0, 256), round = 40 + (k1 > 0 ? (k1 * 460 * (256 - bare)) >> 16 : 0), half = (((k1 - 96) * 5) >> 2) - 160;
  const bool cross = k1 > 96;
  for (int32_t i = 0; i < 256; i++) SH[i] = SOFT[clip((((i - cut) * (256 + k3)) >> 7) + 128, 0, 256)];
  cast();
  const int32_t lx = ((slow(0) * 1800 + slow(1) * 1200) >> 14) + px, lean = (slow(4) * 6000 + slow(5) * 3000) >> 14, ca = cos16(lean), sa = sin16(lean);
  const int32_t base = (off >> 4) + (lx >> 1), wave = (off >> 5) + lx + ((slow(6) * 300 + slow(7) * 200) >> 14);
  for (int32_t y = 0; y < FRAME_H; y++) {
    // along the wall and away from it, Q14 LED, turned about a place under the middle of the panel's top edge
    int32_t X = -32 * ca + (y - 56) * sa, Z = 32 * sa + (y + 2) * ca + 98304;
    for (int32_t x = 0; x < FRAME_W; x++, X += ca, Z -= sa) {
      const int32_t i = Z >> 12;
      if (i < 0 || i >= NZ) continue;
      const int32_t v = V[i], f = F[i] + (((F[i + 1] - F[i]) * ((Z >> 4) & 255)) >> 8);
      const int32_t q = (((X >> 6) - lx) * f) >> 11, u = ((base + q) >> 4) & 4095, a = DU[u];
      if (a < -140) continue;
      const int32_t t = (TP[u >> 3] - v) * 8 - 64, b = t < DV[v] ? t : DV[v];
      if (b < -140) continue;
      int32_t d = a < round && b < round ? round - quick((uint32_t)((round - a) * (round - a) + (round - b) * (round - b))) : a < b ? a : b;
      if (cross) d = imin(d, imin(HP[u >> 3] - a, hv_ - b) - half);
      const int32_t c = 128 + ((d * R[i]) >> 6);
      if (c <= 0) continue;
      int32_t gap = 256;
      if (k3) {
        const int32_t g = wave + q * 3, j = (g >> 8) & 127, j1 = (j + 1) & 127, m = g & 255;
        const uint8_t *r0 = LF + (T[i] >> 8) * 128, *r1 = LF + (((T[i] >> 8) * 128 + 128) & 8191);
        gap = SH[mix(mix(r0[j], r0[j1], m), mix(r1[j], r1[j1], m), T[i] & 255)];
        if (!gap) continue;
      }
      int32_t w = ((((c >= 256 ? I_[i] : (SOFT[c] * I_[i]) >> 8) * GU[u]) >> 8) * GV[v]) >> 8;
      if (k3) w = (w * gap) >> 8;
      const uint32_t l = LUT[w < 255 ? w : 255];
      if (l) PFCanvas::setPixel(x, y, l >> 16, (l >> 8) & 255, l & 255);
    }
  }
  PFCanvas::present();
}
}  // namespace LateLight
