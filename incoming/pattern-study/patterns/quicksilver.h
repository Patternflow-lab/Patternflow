// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Quicksilver
// Author:  patternflow-lab
// Lineage: original, pattern round 556; mercury does not wet stone, so a drop under its capillary length (about 2 mm) stands as a sphere and a bigger one spreads into a flat puddle with a rounded rim, and a horizontal mirror shows what is overhead at the place it lies
// Twin:    incoming/pattern-study/patterns/quicksilver.js (the JavaScript is the source of truth)
//
// The device's copy of Quicksilver, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer, and every table is built from integers so the
// JavaScript builds the same ones. The tray runs 30 ticks a second: up to 120
// bodies of mercury rolled by the hand's tilt, pulled into the grooves, and
// tested pair by pair for touching. A frame copies the slate with its sheen,
// rebuilt only when the tilt's step, the sky's brightness or the grooves
// change, darkens a ring round each body, then lights each LED a body covers as a
// mirror: its distance from the middle over the radius from a square-root
// table, the surface's slope from where that falls on the flat or the rim,
// and the reflected ray's reach across the ceiling, its share of ceiling,
// wall and slab, from four tables by slope. The ceiling is drawn where the
// ray lands: skylight with clouds from a tiling noise buffer, plaster,
// beams and the lamp's glow from a table. No libm call runs after setup(),
// nothing is allocated after it, and the frame, the slate and its copy with
// the sheen, the sheen, the clouds and the square-root table come from PFMem.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace Quicksilver {
const char* NAME = "Quicksilver";
const char* const KNOB_LABELS[4] = {"Tap", "Grooves", "Rock", "Dish"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int NPX = W * H;
constexpr int32_t TICK = 33333;
constexpr int WARM = 450;
constexpr int MAXB = 120;
constexpr int32_t X0 = 2 << 8, X1 = 62 << 8, Y0 = 2 << 8, Y1 = 126 << 8;
constexpr int32_t TOTAL = 1400 * 16;
constexpr int32_t AMIN = 5 * 16;
constexpr int32_t LC = 563;
constexpr int32_t HC = 36;
constexpr int32_t FMAX = 80 * 16;
constexpr int32_t MAXV = 2048;
constexpr int32_t SKX0 = 17, SKX1 = 47, SKY0 = -26, SKY1 = 72;
constexpr int32_t NSK = SKY1 - SKY0;
constexpr int32_t LX = 34, LY = 100;
static const int32_t GRN[5] = {0, 1, 2, 3, 4};
static const int32_t GRV[5][4][3] = {
  {{0, 0, 0}, {0, 0, 0}, {0, 0, 0}, {0, 0, 0}},
  {{32, 64, 176}, {0, 0, 0}, {0, 0, 0}, {0, 0, 0}},
  {{32, 60, 176}, {32, 60, 336}, {0, 0, 0}, {0, 0, 0}},
  {{18, 64, 192}, {32, 64, 192}, {46, 64, 192}, {0, 0, 0}},
  {{32, 40, 128}, {32, 88, 128}, {20, 64, 384}, {44, 64, 384}},
};

// knobs, opening where the Lab opens them
float tapK = 0.0f;
float groovesK = 2.0f;
float rockK = 0.0f;
float dishK = 0.06f;

static int32_t SIN[1024];
static int32_t RU[520];
static int32_t FT[257], FW[257], WC[257], WW[257];
static int32_t SKR[NSK], SKG[NSK], SKB[NSK];
static int32_t LG[200];
static int32_t SMO[257];
static uint16_t* SQ12 = nullptr;
static bool tabled = false;

static uint8_t* SL = nullptr;
static uint8_t* SH = nullptr;
static uint8_t* CN = nullptr;
static uint8_t* SB = nullptr;
static uint8_t* FB = nullptr;
static int32_t sbx = 0, sby = 0, sbk = -1;

static int32_t init = 0, acc = 0, seed = 0;
static int32_t k1 = 0, k2 = 512, k3 = 0, k4 = 15, ngs = -1;
static uint8_t ba[MAXB];
static int32_t bx[MAXB], by[MAXB], bu[MAXB], bv[MAXB], bA[MAXB], bR[MAXB], bw[MAXB], bp[MAXB], bc[MAXB];
static int32_t gx = 0, gy = 0, ph1 = 0, ph2 = 0, ph3 = 0, ph4 = 0, phs = 0;
static int32_t tx = 0, ty = 0;
static int32_t tapT = 0, jolT = 0;
static int32_t cxo = 0, cyo = 0, ph5 = 0;
static int32_t cr = 0, cg = 0, cb = 0;

static inline int32_t sinq(int32_t a) { return SIN[a & 1023]; }
static inline int32_t cosq(int32_t a) { return SIN[(a + 256) & 1023]; }
static inline uint32_t rnd32() { return esp_random(); }
static inline int32_t rndi(int32_t m) { return (int32_t)(((rnd32() >> 16) * (uint32_t)m) >> 16); }
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }

static int32_t isqrt(int32_t n) {
  int32_t r = 0, b = 1 << 30;
  while (b > n) b >>= 2;
  while (b) {
    if (n >= r + b) { n -= r + b; r = (r >> 1) + b; } else r >>= 1;
    b >>= 2;
  }
  return r;
}

static void tables() {
  for (int i = 0; i < 512; i++) {
    const int32_t v = i * (512 - i);
    const int32_t q = (int32_t)(((int64_t)v * 262144) / (1310720 - 4 * v));
    SIN[i] = q;
    SIN[i + 512] = -q;
  }
  for (int i = 0; i < 16384; i++) SQ12[i] = (uint16_t)isqrt(i << 4);
  for (int i = 0; i < 520; i++) RU[i] = i ? 65536 / i : 65536;
  for (int nr = 0; nr <= 256; nr++) {
    const int32_t nz = isqrt(65536 - nr * nr);
    const int32_t rz = ((2 * nz * nz) >> 8) - 256;
    const int32_t rh = (2 * nz * nr) >> 8;
    FT[nr] = rz > 16 ? imin(FMAX, (HC * 16 * rh) / rz) : FMAX;
    FW[nr] = imin(256, (FT[nr] * 256) / (24 * 16));
    if (rz >= 64) { WC[nr] = 256; WW[nr] = 0; }
    else if (rz >= 0) { WC[nr] = rz * 4; WW[nr] = 256 - rz * 4; }
    else if (rz >= -128) { WC[nr] = 0; WW[nr] = 256 + rz * 2; }
    else { WC[nr] = 0; WW[nr] = 0; }
  }
  for (int i = 0; i < NSK; i++) {
    const int32_t t = (i * 256) / (NSK - 1);
    SKR[i] = 110 + ((t * 96) >> 8);
    SKG[i] = 160 + ((t * 70) >> 8);
    SKB[i] = 232 + ((t * 20) >> 8);
  }
  for (int i = 0; i < 200; i++) LG[i] = (256 * 24) / (24 + i * 2);
  for (int i = 0; i <= 256; i++) SMO[i] = (i * i * (768 - 2 * i)) >> 16;
  tabled = true;
}

static inline int32_t hsh(int32_t x, int32_t y, int32_t sd) {
  uint32_t h = (uint32_t)x * 374761393u + (uint32_t)y * 668265263u + (uint32_t)sd * 1103515245u;
  h = (h ^ (h >> 15)) * 2246822519u;
  h ^= h >> 13;
  return (int32_t)(h & 255);
}
static int32_t tnoise(int32_t x, int32_t y, int sh, int32_t sd) {
  const int32_t cw = 64 >> sh, ch = 128 >> sh;
  const int32_t cx = x >> sh, cy = y >> sh;
  const int32_t fx = SMO[((x << 8) >> sh) & 255], fy = SMO[((y << 8) >> sh) & 255];
  const int32_t a = hsh(cx % cw, cy % ch, sd), b = hsh((cx + 1) % cw, cy % ch, sd);
  const int32_t c = hsh(cx % cw, (cy + 1) % ch, sd), d = hsh((cx + 1) % cw, (cy + 1) % ch, sd);
  const int32_t top = a + (((b - a) * fx) >> 8), bot = c + (((d - c) * fx) >> 8);
  return top + (((bot - top) * fy) >> 8);
}

static inline int32_t radiusOf(int32_t a) { return isqrt(a * 1304); }

static int freeBody() {
  for (int i = 0; i < MAXB; i++) if (!ba[i]) return i;
  return -1;
}
static void setBody(int i, int32_t x, int32_t y, int32_t u, int32_t v, int32_t a) {
  const int32_t R = radiusOf(a);
  x = x < X0 + R ? X0 + R : x > X1 - R ? X1 - R : x;
  y = y < Y0 + R ? Y0 + R : y > Y1 - R ? Y1 - R : y;
  ba[i] = 1; bx[i] = x; by[i] = y; bu[i] = u; bv[i] = v;
  bA[i] = a; bR[i] = R; bw[i] = 0; bp[i] = 0; bc[i] = 0;
}

static void buildSlate(int32_t n) {
  for (int y = 0; y < H; y++)
    for (int x = 0; x < W; x++) {
      const int q = (y * W + x) * 3;
      const int32_t t = 230 + ((tnoise(x, y, 3, seed) * 30) >> 8) + ((tnoise(x, y, 1, seed + 1) * 18) >> 8) - 24;
      int32_t r = (34 * t) >> 8, g = (38 * t) >> 8, b = (46 * t) >> 8;
      for (int k = 0; k < GRN[n]; k++) {
        const int32_t gxx = GRV[n][k][0], gyy = GRV[n][k][1], ga = GRV[n][k][2];
        const int32_t p = ((((x << 8) + 128 - (gxx << 8)) * -sinq(ga)) + (((y << 8) + 128 - (gyy << 8)) * cosq(ga))) >> 14;
        const int32_t ap = p < 0 ? -p : p;
        if (ap < 300) { r = 14; g = 15; b = 19; }
        else if (ap < 520) {
          if (p > 0) { r = 50; g = 54; b = 62; } else { r = 20; g = 22; b = 27; }
        }
      }
      if (x < 1 || x >= W - 1 || y < 1 || y >= H - 1) { r = 10; g = 10; b = 12; }
      else if (x < 2 || y < 2) { r = 74; g = 78; b = 88; }
      else if (x >= W - 2 || y >= H - 2) { r = 18; g = 19; b = 23; }
      SL[q] = (uint8_t)r; SL[q + 1] = (uint8_t)g; SL[q + 2] = (uint8_t)b;
    }
  ngs = n;
  sbk = -1;
}

static void burst(int i, int32_t si) {
  const int32_t A = bA[i], R = bR[i];
  int32_t n = 2 + rndi(2 + (si >> 8));
  while (n > 1 && A / n < AMIN) n--;
  if (n < 2) return;
  int32_t wts[4] = {0, 0, 0, 0};
  int32_t sum = 0;
  for (int k = 0; k < n; k++) { wts[k] = 64 + rndi(192); sum += wts[k]; }
  const int32_t a0 = rndi(1024);
  const int32_t cx = bx[i], cy = by[i], cu = bu[i], cv = bv[i];
  int32_t left = A;
  const int32_t spare = A - n * AMIN;
  const int32_t speed = 300 + ((si * 900) >> 8);
  for (int k = 0; k < n; k++) {
    const int32_t a = k == n - 1 ? left : AMIN + (spare * wts[k]) / sum;
    left -= a;
    const int j = k == 0 ? i : freeBody();
    if (j < 0) { bA[i] += a; bR[i] = radiusOf(bA[i]); continue; }
    const int32_t ang = (a0 + (k * 1024) / n + rndi(64)) & 1023;
    const int32_t off = (R * 3) >> 2;
    setBody(j, cx + ((cosq(ang) * off) >> 14), cy + ((sinq(ang) * off) >> 14),
            cu + ((cosq(ang) * speed) >> 14), cv + ((sinq(ang) * speed) >> 14), a);
    bc[j] = 18;
    bw[j] = 28;
  }
}

static void rap(int32_t px, int32_t py, int32_t S, int wide) {
  for (int i = 0; i < MAXB; i++) {
    if (!ba[i]) continue;
    const int32_t dx = (bx[i] - px) >> 8, dy = (by[i] - py) >> 8;
    const int32_t d = (dx < 0 ? -dx : dx) + (dy < 0 ? -dy : dy);
    const int32_t si = (S * 256) / (256 + d * (wide ? 3 : 12));
    const int32_t R = bR[i];
    if (((R * si) >> 8) > 400 && bA[i] >= AMIN * 2 && !bc[i]) {
      burst(i, si);
    } else {
      const int32_t ang = rndi(1024), m = (si * 700) >> 8;
      bu[i] += (cosq(ang) * m) >> 14;
      bv[i] += (sinq(ang) * m) >> 14;
    }
  }
}

static void pour() {
  int32_t left = TOTAL;
  int i = 0;
  while (left > AMIN && i < 70) {
    int32_t a;
    if (rndi(4) == 0) a = 40 * 16 + rndi(120 * 16);
    else a = AMIN + rndi(16 * 16);
    if (a > left) a = left;
    left -= a;
    const int32_t x = X0 + 1024 + rndi(X1 - X0 - 2048);
    const int32_t y = Y0 + 1024 + rndi(Y1 - Y0 - 2048);
    setBody(i, x, y, 0, 0, a);
    i++;
  }
  if (left > 0 && i > 0) { bA[0] += left; bR[0] = radiusOf(bA[0]); }
}

static void tick() {
  ph1 = (ph1 + 61) & 65535; ph2 = (ph2 + 37) & 65535; ph3 = (ph3 + 47) & 65535; ph4 = (ph4 + 26) & 65535;
  phs = (phs + 310) & 65535;
  const int32_t a1 = k3 < 0 ? 10 + ((k3 * 8) >> 8) : 10 - ((k3 * 4) >> 8);
  const int32_t a2 = k3 > 0 ? (k3 * 15) >> 8 : 0;
  const int32_t wx = (sinq(ph1 >> 6) + ((sinq(ph2 >> 6) * 154) >> 8)) >> 4;
  const int32_t wy = (cosq(ph3 >> 6) + ((sinq(ph4 >> 6) * 154) >> 8)) >> 4;
  gx = ((wx * a1) >> 10) + ((cosq(phs >> 6) * a2) >> 14);
  gy = ((wy * a1) >> 10) + ((sinq(phs >> 6) * a2) >> 14);
  {
    const int32_t qx = gx * 56, qy = gy * 56;
    if (qx - (tx << 8) > 192 || qx - (tx << 8) < -192) tx = (qx + 128) >> 8;
    if (qy - (ty << 8) > 192 || qy - (ty << 8) < -192) ty = (qy + 128) >> 8;
  }
  const int32_t kd = (k4 * 130) >> 8;
  const int gn = ngs < 0 ? 2 : ngs;

  for (int i = 0; i < MAXB; i++) {
    if (!ba[i]) continue;
    const int32_t R = bR[i];
    int32_t ax = gx - (((bx[i] - (32 << 8)) * kd) >> 16);
    int32_t ay = gy - (((by[i] - (64 << 8)) * kd) >> 16);
    int32_t u = bu[i], v = bv[i];
    int32_t pin = 4000 / R;
    if (R < 820) {
      for (int k = 0; k < GRN[gn]; k++) {
        const int32_t nx = -sinq(GRV[gn][k][2]), ny = cosq(GRV[gn][k][2]);
        const int32_t p = (((bx[i] - (GRV[gn][k][0] << 8)) * nx) + ((by[i] - (GRV[gn][k][1] << 8)) * ny)) >> 14;
        if (p > -620 && p < 620) {
          ax -= (p * nx) >> 19; ay -= (p * ny) >> 19;
          const int32_t vp = ((u * nx) + (v * ny)) >> 14;
          u -= (vp * nx) >> 16; v -= (vp * ny) >> 16;
          pin = pin >> 2;
        }
      }
    }
    const int32_t aa = (ax < 0 ? -ax : ax) + (ay < 0 ? -ay : ay);
    const int32_t sp = (u < 0 ? -u : u) + (v < 0 ? -v : v);
    if (sp < 24 && aa < pin) { u = 0; v = 0; }
    else {
      u += ax; v += ay;
      const int32_t c = 4 + (R >> 8);
      u -= (u * c) >> 8; v -= (v * c) >> 8;
      if (u > MAXV) u = MAXV; else if (u < -MAXV) u = -MAXV;
      if (v > MAXV) v = MAXV; else if (v < -MAXV) v = -MAXV;
    }
    int32_t x = bx[i] + (u >> 4), y = by[i] + (v >> 4);
    if (x < X0 + R) { x = X0 + R; if (u < 0) u = 0; }
    else if (x > X1 - R) { x = X1 - R; if (u > 0) u = 0; }
    if (y < Y0 + R) { y = Y0 + R; if (v < 0) v = 0; }
    else if (y > Y1 - R) { y = Y1 - R; if (v > 0) v = 0; }
    bx[i] = x; by[i] = y; bu[i] = u; bv[i] = v;
    if (bc[i] > 0) bc[i]--;
    bw[i] = bw[i] < 6 ? 0 : (bw[i] * 246) >> 8;
    bp[i] = (bp[i] + 32) & 1023;
  }

  for (int again = 1; again;) {
  again = 0;
  for (int i = 0; i < MAXB; i++) {
    if (!ba[i] || bc[i]) continue;
    for (int j = i + 1; j < MAXB; j++) {
      if (!ba[j] || bc[j]) continue;
      const int32_t rr = ((bR[i] + bR[j]) * 245) >> 8;
      const int32_t dx = bx[j] - bx[i], dy = by[j] - by[i];
      if (dx >= rr || dx <= -rr || dy >= rr || dy <= -rr) continue;
      if (dx * dx + dy * dy >= rr * rr) continue;
      const int32_t A = bA[i] + bA[j];
      bx[i] = (bx[i] * bA[i] + bx[j] * bA[j]) / A;
      by[i] = (by[i] * bA[i] + by[j] * bA[j]) / A;
      bu[i] = (bu[i] * bA[i] + bu[j] * bA[j]) / A;
      bv[i] = (bv[i] * bA[i] + bv[j] * bA[j]) / A;
      bA[i] = A; bR[i] = radiusOf(A);
      bw[i] = imin(40, bw[i] + 32); bp[i] = 0;
      ba[j] = 0;
      again = 1;
    }
  }
  }

  if (--jolT <= 0) {
    jolT = 2400 + rndi(3600);
    const int32_t px = X0 + rndi(X1 - X0);
    const int32_t py = Y0 + rndi(Y1 - Y0);
    rap(px, py, 256, 1);
  }
  if (k1 > -230) {
    if (--tapT <= 0) {
      const int32_t mean = k1 < 0 ? 240 + ((-k1) * (-k1) * 1560) / 52900 : 240 - (k1 * 216) / 256;
      tapT = (mean >> 1) + rndi(mean);
      const int32_t S = 190 + ((k1 * 60) >> 8);
      const int32_t px = X0 + rndi(X1 - X0);
      const int32_t py = Y0 + rndi(Y1 - Y0);
      rap(px, py, S, 0);
    }
  }

  cxo = (cxo + 3) & 16383; cyo = (cyo + 7) & 32767; ph5 = (ph5 + 11) & 65535;
}

static void reset() {
  init = 0; acc = 0; seed = 0;
  k1 = 0; k2 = 512; k3 = 0; k4 = 15; ngs = -1;
  for (int i = 0; i < MAXB; i++) { ba[i] = 0; bx[i] = by[i] = bu[i] = bv[i] = bA[i] = bR[i] = bw[i] = bp[i] = bc[i] = 0; }
  gx = gy = ph1 = ph2 = ph3 = ph4 = phs = 0;
  tx = ty = 0;
  tapT = jolT = 0;
  cxo = cyo = ph5 = 0;
  sbx = sby = 0; sbk = -1;
  for (int i = 0; i < NPX; i++) { SH[i] = 0; CN[i] = 0; }
  for (int i = 0; i < NPX * 3; i++) { SL[i] = 0; SB[i] = 0; FB[i] = 0; }
}

static bool ready() { return SQ12 && SL && SH && CN && SB && FB; }

void setup() {
  if (!SQ12) SQ12 = (uint16_t*)PFMem::alloc(16384 * sizeof(uint16_t));
  if (!SL) SL = (uint8_t*)PFMem::alloc(NPX * 3);
  if (!SH) SH = (uint8_t*)PFMem::alloc(NPX);
  if (!CN) CN = (uint8_t*)PFMem::alloc(NPX);
  if (!SB) SB = (uint8_t*)PFMem::alloc(NPX * 3);
  if (!FB) FB = (uint8_t*)PFMem::alloc(NPX * 3);
  if (!ready()) return;
  if (!tabled) tables();
  reset();
}

static int32_t knob256(float v, int32_t lo, int32_t hi) {
  const int32_t q = PFMath::ifloor(v * 256.0f);
  return q < lo ? lo : q > hi ? hi : q;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &tapK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &groovesK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &rockK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &dishK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!ready()) return;
  k1 = knob256(tapK, -256, 256);
  k2 = knob256(groovesK, 0, 1024);
  k3 = knob256(rockK, -256, 256);
  k4 = knob256(dishK, -256, 256);
  const int32_t ng = (k2 + 128) >> 8;
  if (!init) {
    init = 1;
    seed = rndi(65536);
    for (int y = 0; y < H; y++)
      for (int x = 0; x < W; x++) {
        const int32_t n = tnoise(x, y, 3, seed + 7) + ((tnoise(x, y, 2, seed + 8) - 128) >> 1);
        CN[y * W + x] = (uint8_t)(n < 0 ? 0 : n > 255 ? 255 : n);
        const int32_t ex = x < SKX0 ? SKX0 - x : x >= SKX1 ? x - SKX1 + 1 : 0;
        const int32_t ey = y < SKY0 ? SKY0 - y : y >= SKY1 ? y - SKY1 + 1 : 0;
        const int32_t e = ex + ey;
        SH[y * W + x] = (uint8_t)(e > 15 ? 0 : 255 - e * 17);
      }
    buildSlate(ng);
    ph1 = rndi(65536); ph2 = rndi(65536); ph3 = rndi(65536); ph4 = rndi(65536);
    phs = rndi(65536); ph5 = rndi(65536);
    cxo = rndi(64 << 8); cyo = rndi(128 << 8);
    tapT = 60 + rndi(120); jolT = 1800 + rndi(3600);
    pour();
    for (int t = 0; t < WARM; t++) tick();
  }
  if (ng != ngs) buildSlate(ng);
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  acc += us;
  while (acc >= TICK) {
    acc -= TICK;
    tick();
  }
}

static void ceiling(int32_t u, int32_t v, int32_t skyK) {
  if (u >= SKX0 && u < SKX1 && v >= SKY0 && v < SKY1) {
    if (u == SKX0 || u == SKX1 - 1 || v == SKY0 || v == SKY1 - 1 || u == 31 || u == 32 || v == 6 || v == 7 || v == 38 || v == 39) {
      cr = 26; cg = 24; cb = 24;
      return;
    }
    const int32_t i = v - SKY0;
    const int32_t c = CN[(((v + (cyo >> 8)) & 127) << 6) + ((u + (cxo >> 8)) & 63)];
    const int32_t k = c > 112 ? (c - 112) * 3 : 0;
    const int32_t kk = k > 255 ? 255 : k;
    cr = ((SKR[i] + (((250 - SKR[i]) * kk) >> 8)) * skyK) >> 8;
    cg = ((SKG[i] + (((250 - SKG[i]) * kk) >> 8)) * skyK) >> 8;
    cb = ((SKB[i] + (((254 - SKB[i]) * kk) >> 8)) * skyK) >> 8;
    return;
  }
  const int32_t ex = u < SKX0 ? SKX0 - u : u >= SKX1 ? u - SKX1 + 1 : 0;
  const int32_t ey = v < SKY0 ? SKY0 - v : v >= SKY1 ? v - SKY1 + 1 : 0;
  int32_t e = ex > ey ? ex + (ey >> 1) : ey + (ex >> 1);
  if (e > 48) e = 48;
  const int32_t pb = 256 - e * 2;
  const int32_t bm = (v + 240) % 12;
  if (bm < 3) {
    const int32_t k = bm == 0 ? 150 : 64;
    cr = ((k - 4) * pb) >> 8; cg = ((k - 2) * pb) >> 8; cb = ((k + 4) * pb) >> 8;
  } else {
    cr = (186 * pb) >> 8; cg = (182 * pb) >> 8; cb = (176 * pb) >> 8;
  }
  const int32_t dl = (u - LX) * (u - LX) + (v - LY) * (v - LY);
  if (dl < 10) { cr = 255; cg = 240; cb = 214; }
  else if (dl < 200) {
    const int32_t g = LG[dl];
    cr += (255 * g) >> 8; cg += (196 * g) >> 8; cb += (128 * g) >> 8;
    if (cr > 255) cr = 255;
    if (cg > 255) cg = 255;
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!ready() || !init) {
    PFCanvas::present();
    return;
  }
  const int32_t skyK = 232 + ((sinq(ph5 >> 6) * 22) >> 14);

  if (tx != sbx || ty != sby || skyK != sbk) {
    sbx = tx; sby = ty; sbk = skyK;
    for (int y = 0; y < H; y++) {
      int32_t sy = y + ty;
      sy = sy < 0 ? 0 : sy > H - 1 ? H - 1 : sy;
      for (int x = 0; x < W; x++) {
        int32_t sx = x + tx;
        sx = sx < 0 ? 0 : sx > W - 1 ? W - 1 : sx;
        const int q = (y * W + x) * 3;
        const int32_t sh = (SH[sy * W + sx] * skyK) >> 8;
        SB[q] = (uint8_t)(SL[q] + ((sh * 14) >> 8));
        SB[q + 1] = (uint8_t)(SL[q + 1] + ((sh * 18) >> 8));
        SB[q + 2] = (uint8_t)(SL[q + 2] + ((sh * 26) >> 8));
      }
    }
  }
  memcpy(FB, SB, NPX * 3);

  for (int i = 0; i < MAXB; i++) {
    if (!ba[i]) continue;
    const int32_t R = bR[i];
    const int32_t band = R < 410 ? R : 410;
    const int32_t reach = R + band;
    const int32_t x0 = imax(0, (bx[i] - reach) >> 8), x1 = imin(W - 1, (bx[i] + reach) >> 8);
    const int32_t y0 = imax(0, (by[i] - reach) >> 8), y1 = imin(H - 1, (by[i] + reach) >> 8);
    const int32_t r2 = (R * R) >> 6, o2 = (reach * reach) >> 6;
    const int32_t invSpan = (116 << 16) / (o2 - r2);
    for (int32_t y = y0; y <= y1; y++) {
      const int32_t dy = (y << 8) + 128 - by[i];
      for (int32_t x = x0; x <= x1; x++) {
        const int32_t dx = (x << 8) + 128 - bx[i];
        const int32_t d2 = (dx * dx + dy * dy) >> 6;
        if (d2 <= r2 || d2 >= o2) continue;
        const int32_t k = 140 + (((d2 - r2) * invSpan) >> 16);
        const int q = (y * W + x) * 3;
        FB[q] = (uint8_t)((FB[q] * k) >> 8);
        FB[q + 1] = (uint8_t)((FB[q + 1] * k) >> 8);
        FB[q + 2] = (uint8_t)((FB[q + 2] * k) >> 8);
      }
    }
  }

  for (int i = 0; i < MAXB; i++) {
    if (!ba[i]) continue;
    const int32_t R = bR[i];
    const int32_t wob = (bw[i] * cosq(bp[i])) >> 14;
    const int32_t sxk = 256 + wob, syk = 256 - wob;
    const int32_t reach = R + (R >> 2) + 256;
    const int32_t x0 = imax(0, (bx[i] - reach) >> 8), x1 = imin(W - 1, (bx[i] + reach) >> 8);
    const int32_t y0 = imax(0, (by[i] - reach) >> 8), y1 = imin(H - 1, (by[i] + reach) >> 8);
    const int32_t R2s = (R * R) >> 6;
    const int32_t invR = (1 << 26) / R2s;
    const int32_t invR1 = (1 << 24) / R;
    const int32_t ui = R > LC ? ((R - LC) << 8) / R : 0;
    const int32_t invRim = 65536 / (256 - ui);
    const int32_t ulim = 256 + (128 << 8) / R;
    const int32_t u2lim = (ulim * ulim) >> 4;
    const int32_t gk = R < 768 ? 256 : R < 1536 ? ((1536 - R) * 256) / 768 : 0;
    for (int32_t y = y0; y <= y1; y++) {
      const int32_t dys = ((((y << 8) + 128 - by[i]) * syk) >> 8);
      for (int32_t x = x0; x <= x1; x++) {
        const int32_t dxs = ((((x << 8) + 128 - bx[i]) * sxk) >> 8);
        const int32_t d2s = (dxs * dxs + dys * dys) >> 6;
        const int32_t u2 = (d2s * invR) >> 14;
        if (u2 >= u2lim || u2 >= 16384) continue;
        const int32_t u = SQ12[u2];
        int32_t al = 128 - (((u - 256) * R) >> 8);
        if (al <= 0) continue;
        if (al > 256) al = 256;
        int32_t nr = u <= ui ? 0 : ((u - ui) * invRim) >> 8;
        if (nr > 256) nr = 256;
        const int32_t ru = RU[u < 1 ? 1 : u];
        const int32_t dirx = ((((dxs * invR1) >> 16) * ru) >> 8), diry = ((((dys * invR1) >> 16) * ru) >> 8);
        const int32_t wc = WC[nr], ww = WW[nr];
        int32_t r = 0, g = 0, b = 0;
        if (wc) {
          const int32_t F = FT[nr];
          ceiling(x + tx + ((dirx * F) >> 12), y + ty + ((diry * F) >> 12), skyK);
          const int32_t wf = FW[nr];
          r += ((cr * (256 - wf) + 150 * wf) >> 8) * wc;
          g += ((cg * (256 - wf) + 148 * wf) >> 8) * wc;
          b += ((cb * (256 - wf) + 146 * wf) >> 8) * wc;
        }
        if (ww) {
          int32_t wn = (-diry - 80) * 2;
          wn = wn < 0 ? 0 : wn > 256 ? 256 : wn;
          const int32_t bar = (((dirx + 256) >> 5) & 3) ? 256 : 120;
          wn = (wn * bar) >> 8;
          r += (64 + (((236 - 64) * wn) >> 8)) * ww;
          g += (60 + (((244 - 60) * wn) >> 8)) * ww;
          b += (58 + (((255 - 58) * wn) >> 8)) * ww;
        }
        const int32_t wd = 256 - wc - ww;
        r += 10 * wd; g += 11 * wd; b += 14 * wd;
        r = (r * 205) >> 16; g = (g * 210) >> 16; b = (b * 222) >> 16;
        if (gk) {
          const int32_t hx = ((dxs * invR1) >> 16) + 77, hy = ((dys * invR1) >> 16) + 115;
          const int32_t h2 = (hx * hx + hy * hy) >> 8;
          if (h2 < 52) {
            const int32_t k = ((52 - h2) * gk) >> 6;
            r += (k * 250) >> 8; g += (k * 250) >> 8; b += (k * 255) >> 8;
            if (r > 255) r = 255;
            if (g > 255) g = 255;
            if (b > 255) b = 255;
          }
        }
        const int q = (y * W + x) * 3;
        FB[q] = (uint8_t)(FB[q] + (((r - FB[q]) * al) >> 8));
        FB[q + 1] = (uint8_t)(FB[q + 1] + (((g - FB[q + 1]) * al) >> 8));
        FB[q + 2] = (uint8_t)(FB[q + 2] + (((b - FB[q + 2]) * al) >> 8));
      }
    }
  }

  for (int y = 0; y < H; y++)
    for (int x = 0; x < W; x++) {
      const int q = (y * W + x) * 3;
      PFCanvas::setPixel(x, y, FB[q], FB[q + 1], FB[q + 2]);
    }
  PFCanvas::present();
}

}  // namespace Quicksilver
