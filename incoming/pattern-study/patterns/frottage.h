// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Frottage
// Author:  patternflow-lab
// Lineage: frottage (Max Ernst, 1925); brass rubbing in heelball. Pattern round 483.
// Twin:    incoming/pattern-study/patterns/frottage.js (the JavaScript is the source of truth)
//
// The device's copy of Frottage, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Two steps a frame at 30 frames a second. A step lays one sweep of the
// crayon, at most about 34 by 34 LEDs around it, each tested against the bed
// beneath, and fades the shine on the rows where some is left, about thirty.
// A pull writes a row of the bed every other step, 64 LEDs tested against the
// things lying across it. Drawing reads the wax and the shine once an LED.
// The first update() runs 4800 steps ahead with no shine, about a second on the board.
// The bed, wax and shine buffers are allocated once in setup().
// Everything is integers, so this copy and the JavaScript draw the same LEDs.
// No libm call runs, and nothing is allocated after setup().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace Frottage {
const char* NAME = "Frottage";
const char* const KNOB_LABELS[4] = {"Relief", "Pressure", "Slip", "Reach"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = FRAME_W;
constexpr int H = FRAME_H;
constexpr int32_t TICK = 16667;  // microseconds a step, 60 steps a second
constexpr int R = 144;           // rows in the ring: the panel and 8 above it and 8 below it
constexpr int MAR = 8;
constexpr int NB = (R >> 2) * (W >> 2);  // 4 by 4 blocks the hand keeps count of
constexpr int Z0 = 104;          // the hand works from this panel row
constexpr int Z1 = 126;          // to this one
constexpr int PULL = 16;         // rows the sheet is pulled up at a time
constexpr int32_t PRE = 4800;    // steps run before the first frame, 80 s
constexpr int MAXO = 14;         // things in a layer at once
constexpr int NF = 28;           // numbers a thing keeps

float reliefK = 0.0f, pressureK = 2.0f, slipK = 0.0f, reachK = 0.06f;  // where the Lab opens them

static int16_t SIN[4096];
static int16_t ATN[257];
static int16_t PROF[257];
static int16_t EDGE[32];
static const int16_t CRAY[12] = {206, 172, 112, 206, 138, 104, 176, 186, 202, 136, 178, 156};
static uint8_t CV[NB];
static int32_t OL[MAXO * NF];
static int32_t OT[MAXO * NF];

static uint8_t* HL = nullptr;  // the leaves
static uint8_t* HT = nullptr;  // the lace and cloth
static uint8_t* WA = nullptr;  // how much wax is on the paper
static uint8_t* WR = nullptr;  // and its colour
static uint8_t* WG = nullptr;
static uint8_t* WB = nullptr;
static uint8_t* SH = nullptr;  // how much fresh wax shines

static bool inited = false;
static int32_t tacc = 0;
static uint32_t sb = 1, sh = 2, se = 3;
static int32_t k1V = 0, k2V = 4096, k3V = 0, k4V = 245;
static int32_t top = 0, nyL = 0, nyT = 0, sdL = 0, sdT = 1;
static int32_t px = 0, py = 0, tpx = 0, tpy = 0, pull = 0, band = 0;
static int32_t hx = 32 << 8, hy = 84 << 8, tx = 32 << 8, ty = 84 << 8;
static int32_t th = 0, lean = 1, ph = 0, cx = 32 << 8, cy = 84 << 8;
static int32_t col = 0, edge = 0, nst = 0, mode = 0;
static int32_t pcx = 0, pcy = 0, plen = 0, pT = 1, pt = 0;
static int32_t shLo = 1 << 30, shHi = -1;  // the sheet rows where wax still shines
static bool quiet = false;                  // running ahead before the first frame, where nothing shines

static bool ready() { return HL && HT && WA && WR && WG && WB && SH; }

static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t iabs(int32_t a) { return a < 0 ? -a : a; }
static inline int32_t sin4(int32_t a) { return SIN[a & 4095]; }
static inline int32_t cos4(int32_t a) { return SIN[(a + 1024) & 4095]; }

static int32_t atanQ(int32_t y, int32_t x) {
  if (x <= 0) return y > 0 ? 1024 : 0;
  if (y <= x) return ATN[(y << 8) / x];
  return 1024 - ATN[(x << 8) / y];
}
static int32_t atan2Q(int32_t y, int32_t x) {
  const int32_t a = atanQ(iabs(y), iabs(x));
  if (x >= 0) return y >= 0 ? a : (4096 - a) & 4095;
  return y >= 0 ? 2048 - a : 2048 + a;
}

static int32_t isqrt(int32_t n) {
  if (n <= 0) return 0;
  int32_t lo = 0;
  int32_t hi = 1;
  while (hi * hi <= n) hi *= 2;
  while (hi - lo > 1) {
    const int32_t m = (lo + hi) >> 1;
    if (m * m <= n) lo = m;
    else hi = m;
  }
  return lo;
}

static inline uint32_t rnd32() { return esp_random(); }
static inline uint32_t xs(uint32_t s) {
  s ^= s << 13;
  s ^= s >> 17;
  s ^= s << 5;
  return s;
}
// three streams: the bed, the hand and the happenings, so a knob that changes one leaves the others
static inline uint32_t nb() { return sb = xs(sb); }
static inline uint32_t nh() { return sh = xs(sh); }
static inline uint32_t ne() { return se = xs(se); }
static inline int32_t rb(int32_t n) { return (int32_t)(((nb() >> 16) * (uint32_t)n) >> 16); }
static inline int32_t rh(int32_t n) { return (int32_t)(((nh() >> 16) * (uint32_t)n) >> 16); }

static void readKnobs() {
  k1V = imax(-4096, imin(4096, PFMath::ifloor(reliefK * 4096.0f)));
  k2V = imax(0, imin(8192, PFMath::ifloor(pressureK * 2048.0f)));
  k3V = imax(-4096, imin(4096, PFMath::ifloor(slipK * 4096.0f)));
  k4V = imax(-4096, imin(4096, PFMath::ifloor(reachK * 4096.0f)));
}

// -------- the bed --------

static void place(int li, int32_t kind, int32_t y) {
  int32_t* O = li == 0 ? OL : OT;
  int o = -1;
  for (int k = 0; k < MAXO; k++)
    if (O[k * NF + 15] == 0) {
      o = k * NF;
      break;
    }
  if (o < 0) return;
  const int32_t a = rb(4096);
  O[o] = kind;
  // leaves and cloth each keep to one side and then the other, so they cross less
  int32_t sd;
  if (li == 0) sd = (sdL ^= 1);
  else sd = (sdT ^= 1);
  O[o + 1] = ((sd == 1 ? 4 : 32) + rb(28)) * 16 + 8;
  O[o + 2] = y * 16 + 8;
  O[o + 3] = cos4(a);
  O[o + 4] = sin4(a);
  O[o + 9] = rb(4096);
  int32_t ext = 0;
  if (kind == 0) {
    O[o + 5] = (36 + rb(20)) * 16;
    O[o + 6] = ((O[o + 5] * (44 + rb(30))) >> 8) >> 1;
    O[o + 7] = 96 + rb(32);
    O[o + 8] = 220 + rb(160);
    O[o + 10] = 6 + rb(14);
    ext = (((O[o + 5] >> 4) * 159) >> 8) + 4;
  } else if (kind == 1) {
    O[o + 5] = (19 + rb(8)) * 16;
    O[o + 7] = 96 + rb(28);
    O[o + 8] = 260 + rb(100);
    O[o + 10] = 10 + rb(10);
    const int32_t sp = 620 + rb(120);
    for (int l = 0; l < 5; l++) {
      const int32_t b = a + (l - 2) * sp;
      O[o + 16 + l * 2] = cos4(b);
      O[o + 17 + l * 2] = sin4(b);
    }
    ext = (O[o + 5] >> 4) + 3;
  } else if (kind == 2) {
    O[o + 5] = (17 + rb(8)) * 16;
    ext = (O[o + 5] >> 4) + 4;
  } else if (kind == 3) {
    O[o + 5] = (14 + rb(7)) * 16;
    ext = (O[o + 5] >> 4) + 3;
  } else {
    O[o + 5] = (11 + rb(7)) * 16;
    O[o + 6] = (7 + rb(6)) * 16;
    ext = isqrt((O[o + 5] >> 4) * (O[o + 5] >> 4) + (O[o + 6] >> 4) * (O[o + 6] >> 4)) + 6;
  }
  O[o + 11] = y - ext;
  O[o + 12] = y + ext;
  O[o + 13] = (O[o + 1] >> 4) - ext;
  O[o + 14] = (O[o + 1] >> 4) + ext;
  O[o + 15] = 1;
}

static int32_t willow(const int32_t* O, int o, int32_t u, int32_t v) {
  const int32_t L = O[o + 5];
  const int32_t t = ((u + (L >> 1)) << 8) / L;
  const int32_t av = iabs(v);
  if (t < 0) return t > -60 && av < 10 ? 236 : 0;
  if (t > 256) return 0;
  const int32_t per = O[o + 7];
  const int32_t ph9 = O[o + 9];
  const int32_t hw0 = (O[o + 6] * PROF[t]) >> 8;
  const int32_t tooth = (u + ph9 + per * 64) % per;
  const int32_t hw = t > 24 && t < 240 ? hw0 - (tooth * O[o + 10]) / per : hw0;
  if (av >= hw) return 0;
  int32_t h = 156;
  if (hw - av < 15) h = 204;
  const int32_t w = u - ((av * O[o + 8]) >> 8);
  if (av > 14 && (w + ph9 + per * 64) % per < 26) {
    const int32_t vh = 230 - (av * 40) / (hw0 > 16 ? hw0 : 16);
    if (vh > h) h = vh;
  }
  const int32_t mr = t > 200 ? 18 - ((t - 200) >> 2) : 18;
  if (av < mr) h = 255;
  return h;
}

static int32_t maple(const int32_t* O, int o, int32_t dx, int32_t dy) {
  const int32_t Lm = O[o + 5];
  const int32_t per = O[o + 7];
  const int32_t ph9 = O[o + 9];
  int32_t h = 0;
  for (int l = 0; l < 5; l++) {
    const int32_t c = O[o + 16 + l * 2];
    const int32_t s = O[o + 17 + l * 2];
    const int32_t u = (dx * c + dy * s) >> 14;
    const int32_t len = (Lm * (l == 2 ? 256 : l == 1 || l == 3 ? 214 : 146)) >> 8;
    if (u < 0 || u > len) continue;
    const int32_t v = (dy * c - dx * s) >> 14;
    const int32_t av = iabs(v);
    const int32_t t = (u << 8) / len;
    const int32_t hw0 = (((len * 94) >> 8) * PROF[56 + ((t * 200) >> 8)]) >> 8;
    const int32_t tooth = (u + ph9 + per * 64) % per;
    const int32_t hw = t > 60 ? hw0 - (tooth * O[o + 10]) / per : hw0;
    if (av >= hw) continue;
    int32_t g = 156;
    if (hw - av < 15) g = 204;
    const int32_t w = u - ((av * O[o + 8]) >> 8);
    if (av > 14 && (w + ph9 + per * 64) % per < 24) g = 222;
    if (av < 17 - (t >> 5)) g = 250;
    if (g > h) h = g;
  }
  if (h == 0) {
    const int32_t c = O[o + 20];
    const int32_t s = O[o + 21];
    const int32_t u = -((dx * c + dy * s) >> 14);
    const int32_t v = (dy * c - dx * s) >> 14;
    if (u > 0 && u < ((Lm * 82) >> 8) && v < 10 && v > -10) h = 238;
  }
  return h;
}

static int32_t ginkgo(const int32_t* O, int o, int32_t u, int32_t v) {
  const int32_t Rr = O[o + 5];
  const int32_t av = iabs(v);
  if (u <= 0) return u > -((Rr * 115) >> 8) && av < 9 ? 236 : 0;
  const int32_t a = atanQ(av, u);
  if (a > 600) return 0;
  const int32_t r = isqrt(u * u + v * v);
  int32_t re = (Rr * (236 + (SIN[(a * 13 + O[o + 9]) & 4095] >> 10))) >> 8;
  if (a < 48) re -= (Rr * (48 - a)) >> 8;
  re -= (Rr * ((a - 470) > 0 ? (a - 470) : 0)) >> 9;
  if (r >= re) return 0;
  if (re - r < 15) return 194;
  const int32_t per = r > 200 ? 180 : r > 100 ? 360 : 720;
  if ((a + (O[o + 9] & 63)) % per < ((per * 86) >> 8)) return 214;
  return 156;
}

static int32_t doily(const int32_t* O, int o, int32_t dx, int32_t dy) {
  const int32_t Rr = O[o + 5];
  const int32_t r = isqrt(dx * dx + dy * dy);
  if (r > Rr + 24) return 0;
  const int32_t a = (atan2Q(dy, dx) + O[o + 9]) & 4095;
  const int32_t rn = (r << 8) / Rr;
  const int32_t sc = SIN[(a * 16) & 4095];
  const int32_t re = 230 + ((iabs(sc) * 26) >> 14);
  if (rn > re) return 0;
  if (((re * Rr) >> 8) - r < 20) return 232;
  const int32_t r1 = (Rr * 70) >> 8;
  const int32_t r2 = (Rr * 162) >> 8;
  if (iabs(r - r1) < 14) return 240;
  if (iabs(r - r2) < 14) return 240;
  if (rn < 70) {
    if (rn < 20) return 246;
    const int32_t pe = SIN[(a * 3) & 4095];
    const int32_t pr = 30 + ((iabs(pe) * 34) >> 14);
    return rn < pr ? 214 : 0;
  }
  if (rn < 162) {
    const int32_t sw = 20864 / (r > 16 ? r : 16);
    if (a % 341 < sw) return 206;
    const int32_t q = (a * Rr) >> 9;
    if ((r + q) % 88 < 22 || (r - q + 88 * 64) % 88 < 22) return 188;
    return 0;
  }
  const int32_t ar = SIN[(a * 8) & 4095];
  const int32_t ra = 168 + ((iabs(ar) * 58) >> 14);
  const int32_t d = ((rn - ra) * Rr) >> 8;
  return d < 12 && d > -12 ? 224 : 0;
}

static int32_t cloth(const int32_t* O, int o, int32_t u, int32_t v) {
  const int32_t a = O[o + 5];
  const int32_t b = O[o + 6];
  const int32_t au = iabs(u);
  const int32_t av = iabs(v);
  if (av >= b) return 0;
  const int32_t vv = v + 4096;
  const int32_t iu = vv / 80;
  const bool inU = vv % 80 < 48;
  if (au >= a) {
    const uint32_t fr = ((uint32_t)iu * 2654435761u + (uint32_t)O[o + 9]) % 6u;
    return inU && au < a + (int32_t)fr * 16 + 8 ? 182 : 0;
  }
  const int32_t uu = u + 4096;
  const int32_t iv = uu / 80;
  const bool inV = uu % 80 < 48;
  if (inU && inV) return ((iu + iv) & 1) == 0 ? 232 : 210;
  if (inU || inV) return 192;
  return 0;
}

static void bedRow(int32_t s) {
  const int rr = (s % R) * W;
  for (int32_t x = 0; x < W; x++) {
    const int32_t gv = x * 128 + (SIN[(s * 19) & 4095] >> 5) + (SIN[(s * 53 + x * 97) & 4095] >> 7);
    const uint8_t g = ((gv >> 6) & 15) < 2 ? 100 : 30;
    HL[rr + x] = g;
    HT[rr + x] = g;
  }
  for (int li = 0; li < 2; li++) {
    int32_t* O = li == 0 ? OL : OT;
    uint8_t* B = li == 0 ? HL : HT;
    for (int k = 0; k < MAXO; k++) {
      const int o = k * NF;
      if (O[o + 15] == 0) continue;
      if (O[o + 12] < s) {
        O[o + 15] = 0;
        continue;
      }
      if (O[o + 11] > s) continue;
      const int32_t x0 = O[o + 13] < 0 ? 0 : O[o + 13];
      const int32_t x1 = O[o + 14] > W - 1 ? W - 1 : O[o + 14];
      const int32_t c = O[o + 3];
      const int32_t sn = O[o + 4];
      const int32_t dy = s * 16 + 8 - O[o + 2];
      for (int32_t x = x0; x <= x1; x++) {
        const int32_t dx = x * 16 + 8 - O[o + 1];
        const int32_t kind = O[o];
        int32_t h;
        if (kind == 1) h = maple(O, o, dx, dy);
        else if (kind == 3) h = doily(O, o, dx, dy);
        else {
          const int32_t u = (dx * c + dy * sn) >> 14;
          const int32_t v = (dy * c - dx * sn) >> 14;
          h = kind == 0 ? willow(O, o, u, v) : kind == 2 ? ginkgo(O, o, u, v) : cloth(O, o, u, v);
        }
        if (h > B[rr + x]) B[rr + x] = (uint8_t)h;
      }
    }
  }
}

static void newRow(int32_t s) {
  while (nyL <= s + 44) {
    const int32_t k = rb(8);
    place(0, k < 4 ? 0 : k < 6 ? 1 : 2, nyL);
    nyL += 17 + rb(12);
  }
  while (nyT <= s + 44) {
    place(1, rb(8) < 3 ? 3 : 4, nyT);
    nyT += 21 + rb(14);
  }
  bedRow(s);
  const int rr = (s % R) * W;
  for (int x = 0; x < W; x++) {
    WA[rr + x] = 0;
    WR[rr + x] = 0;
    WG[rr + x] = 0;
    WB[rr + x] = 0;
    SH[rr + x] = 0;
  }
  if ((s & 3) == 0) {
    const int br = ((s >> 2) % (R >> 2)) * (W >> 2);
    for (int bx = 0; bx < W >> 2; bx++) CV[br + bx] = 0;
  }
}

// -------- the hand --------

static inline int32_t reach() { return (3 << 8) + (((k4V + 4096) * 11) >> 5); }
static inline int32_t rate() { return 4800 - (((k4V + 4096) * 1900) >> 13); }
static inline int32_t thresh() { return 200 - ((k2V * 190) >> 13); }

static inline int32_t height(int32_t x, int32_t y) {
  const int i = ((top + y) % R) * W + x;
  const int32_t wl = k1V <= 0 ? 256 : 256 - (k1V >> 4);
  const int32_t wt = k1V >= 0 ? 256 : 256 + (k1V >> 4);
  // the lace and cloth lie over the leaves: a leaf under them only presses up through them a little
  const int32_t t = HT[i];
  const int32_t a = t > 140 ? (HL[i] * ((wl * (256 - ((wt * 140) >> 8))) >> 8)) >> 8 : (HL[i] * wl) >> 8;
  const int32_t b = (t * wt) >> 8;
  return a > b ? a : b;
}

static void sweep(int32_t ax, int32_t ay, int32_t bx, int32_t by) {
  const int32_t uc = cos4(th);
  const int32_t us = sin4(th);
  const int32_t half = 1408;
  const int32_t x0 = ((ax < bx ? ax : bx) - half - 256) >> 8;
  const int32_t x1 = ((ax > bx ? ax : bx) + half + 256) >> 8;
  const int32_t y0 = ((ay < by ? ay : by) - half - 256) >> 8;
  const int32_t y1 = ((ay > by ? ay : by) + half + 256) >> 8;
  const int32_t ddx = bx - ax;
  const int32_t ddy = by - ay;
  const int32_t du = (ddx * uc + ddy * us) >> 14;
  const int32_t dv = (ddy * uc - ddx * us) >> 14;
  const int32_t ulo = (du < 0 ? du : 0) - 128;
  const int32_t uhi = (du > 0 ? du : 0) + 128;
  const int32_t thr = thresh();
  const int32_t inv = (255 << 8) / (256 - thr);
  const int32_t c3 = col * 3;
  const int32_t cr = CRAY[c3];
  const int32_t cg = CRAY[c3 + 1];
  const int32_t cb = CRAY[c3 + 2];
  const int32_t ya = y0 < 0 ? 0 : y0;
  const int32_t yb = y1 > H - 1 ? H - 1 : y1;
  const int32_t xa = x0 < 0 ? 0 : x0;
  const int32_t xb = x1 > W - 1 ? W - 1 : x1;
  for (int32_t y = ya; y <= yb; y++) {
    const int32_t ry = (y << 8) + 128 - ay;
    const int32_t prow = top + y - py;
    const int pr = (prow % R) * W;
    const int brw = (((top + y) >> 2) % (R >> 2)) * (W >> 2);
    for (int32_t x = xa; x <= xb; x++) {
      const int32_t rx = (x << 8) + 128 - ax;
      const int32_t u = (rx * uc + ry * us) >> 14;
      if (u < ulo || u > uhi) continue;
      int32_t v = (ry * uc - rx * us) >> 14;
      if (du != 0) v -= (dv * (u < 0 ? 0 : u > du ? du : u)) / du;
      if (v < -half || v > half) continue;
      const int cb4 = brw + (x >> 2);
      if (CV[cb4] < 255) CV[cb4]++;
      const int32_t e = height(x, y) - thr;
      if (e <= 0) continue;
      const int32_t qx = x - px;
      if (qx < 0 || qx >= W) continue;
      int32_t lv = (e * inv) >> 8;
      if (lv > 255) lv = 255;
      const int32_t al = (EDGE[(((v + half) * 32) / 2817 + edge) & 31] * 5) >> 3;
      const int p = pr + qx;
      const int32_t wa = WA[p];
      const int32_t lay = (al * lv) >> 8;
      if (wa < 6) {
        WR[p] = (uint8_t)cr;
        WG[p] = (uint8_t)cg;
        WB[p] = (uint8_t)cb;
      } else {
        WR[p] = (uint8_t)(WR[p] + (((cr - WR[p]) * lay) >> 8));
        WG[p] = (uint8_t)(WG[p] + (((cg - WG[p]) * lay) >> 8));
        WB[p] = (uint8_t)(WB[p] + (((cb - WB[p]) * lay) >> 8));
      }
      if (lv > wa) WA[p] = (uint8_t)(wa + (((lv - wa) * al) >> 8) + 1);
      if (!quiet) {
        const int32_t s2 = SH[p] + (lay >> 1);
        SH[p] = (uint8_t)(s2 > 255 ? 255 : s2);
        if (lay > 1) {
          if (prow < shLo) shLo = prow;
          if (prow > shHi) shHi = prow;
        }
      }
    }
  }
}

static void patchPos() {
  const int32_t q = (pt * 1024) / pT;
  const int32_t f = q & 511;
  const int32_t tri = ((q >> 9) & 1) ? 256 - f : f - 256;
  const int32_t sv = (plen * tri) >> 8;
  const int32_t su = ((reach() >> 1) * ((pt * 512) / pT - 256)) >> 8;
  const int32_t uc = cos4(th);
  const int32_t us = sin4(th);
  tx = pcx + ((su * uc - sv * us) >> 14);
  ty = pcy + ((su * us + sv * uc) >> 14);
}

static void nextPatch() {
  int32_t best = 1 << 30;
  const int32_t lo = Z0 + 2;
  const int32_t hi = Z1 - 8;
  const int32_t hxi = hx >> 8;
  const int32_t hyi = hy >> 8;
  for (int k = 0; k < 8; k++) {
    const int32_t x = 4 + rh(W - 8);
    const int32_t y = lo + rh(hi - lo);
    const int32_t cv = CV[(((top + y) >> 2) % (R >> 2)) * (W >> 2) + (x >> 2)];
    const int32_t dd = iabs(x - hxi) + iabs(y - hyi);
    const int32_t sc = cv * 4 + (y - Z0) * 3 + dd * 2 + rh(12);
    if (sc < best) {
      best = sc;
      pcx = (x << 8) + 128;
      pcy = (y << 8) + 128;
    }
  }
  th = 1024 + lean * (260 + rh(200)) + rh(120) - 60;
  plen = (9 << 8) + rh(4 << 8);
  pT = (plen * 4) / 96;
  pt = 0;
  mode = 0;
  patchPos();
}

// how well the band at the top of the work is covered: its blocks the crayon has crossed 12 times
static int32_t bandCover() {
  int32_t n = 0;
  for (int by = 0; by < PULL >> 2; by++) {
    const int br = ((((top + Z0) >> 2) + by) % (R >> 2)) * (W >> 2);
    for (int bx = 0; bx < W >> 2; bx++)
      if (CV[br + bx] >= 12) n++;
  }
  return n;
}

static void step() {
  const int32_t slipU = (k3V + 4096) >> 5;
  const int32_t slipP = (slipU * slipU * slipU) >> 8;
  const uint32_t e1 = ne() >> 8;
  const uint32_t e2 = ne() >> 8;
  const uint32_t e3 = ne();
  if ((int32_t)e1 < slipP) {
    const int32_t m = 1 + (int32_t)((e3 >> 8) & 1) + ((slipU * (int32_t)((e3 >> 12) & 3)) >> 8);
    const int32_t d = (int32_t)((e3 >> 16) & 7);
    const int32_t ddx = d == 0 || d == 1 || d == 7 ? 1 : d == 3 || d == 4 || d == 5 ? -1 : 0;
    const int32_t ddy = d >= 1 && d <= 3 ? 1 : d >= 5 ? -1 : 0;
    int32_t nx = tpx + ddx * m;
    int32_t ny = tpy + ddy * m;
    if (nx > 4 || nx < -4) nx = tpx - ddx * m;
    if (ny > 4 || ny < -4) ny = tpy - ddy * m;
    tpx = nx;
    tpy = ny;
  }
  nst++;
  if (px != tpx && (nst & 3) == 0) px += px < tpx ? 1 : -1;
  if (py != tpy && (nst & 3) == 2) py += py < tpy ? 1 : -1;
  if (pull > 0) {
    if ((pull & 1) == 0) {
      top++;
      newRow(top + H + MAR - 1);
    }
    pull--;
    band++;
    if (pull == 0) band = 0;
  } else {
    if (mode == 0) {
      const int32_t dx = tx - hx;
      const int32_t dy = ty - hy;
      const int32_t d = isqrt(dx * dx + dy * dy);
      if (d <= 320) {
        hx = tx;
        hy = ty;
        mode = 1;
        const int32_t off = (reach() * sin4(ph >> 4)) >> 14;
        cx = hx + ((off * cos4(th)) >> 14);
        cy = hy + ((off * sin4(th)) >> 14);
      } else {
        hx += (dx * 320) / d;
        hy += (dy * 320) / d;
      }
    } else {
      pt++;
      patchPos();
      hx = tx;
      hy = ty;
      ph = (ph + rate()) & 65535;
      const int32_t off = (reach() * sin4(ph >> 4)) >> 14;
      const int32_t ncx = hx + ((off * cos4(th)) >> 14);
      const int32_t ncy = hy + ((off * sin4(th)) >> 14);
      sweep(cx, cy, ncx, ncy);
      cx = ncx;
      cy = ncy;
      if (pt >= pT) nextPatch();
    }
    band++;
    if (mode == 0 && (band > 900 || (band > 120 && bandCover() >= 60))) {
      pull = PULL * 2;
      // one pull in four the hand takes another wax and leans its strokes the other way
      if ((e2 & 3) == 0) {
        col = (col + 1 + (int32_t)((e3 >> 4) % 3)) & 3;
        lean = -lean;
        edge = (int32_t)((e3 >> 20) & 31);
      }
    }
  }
  // fresh wax stops shining, on the rows where some still shines
  if (shHi >= shLo) {
    int32_t lo = 1 << 30;
    int32_t hi = -1;
    for (int32_t s = shLo; s <= shHi; s++) {
      const int pr = (s % R) * W;
      int32_t any = 0;
      for (int x = 0; x < W; x++) {
        const int32_t v = SH[pr + x];
        if (v > 0) {
          const int32_t nv = v - (v >> 3) - 1;
          SH[pr + x] = (uint8_t)nv;
          any |= nv;
        }
      }
      if (any != 0) {
        if (s < lo) lo = s;
        hi = s;
      }
    }
    shLo = lo;
    shHi = hi;
  }
}

static void begin() {
  const uint32_t seed = rnd32();
  sb = seed | 1u;
  sh = (seed ^ 0x9e3779b9u) | 2u;
  se = (seed ^ 0x7f4a7c15u) | 4u;
  top = 64;
  nyL = top - MAR - 6;
  nyT = top - MAR - 10;
  sdL = 0;
  sdT = 1;
  for (int k = 0; k < MAXO * NF; k++) {
    OL[k] = 0;
    OT[k] = 0;
  }
  for (int k = 0; k < NB; k++) CV[k] = 0;
  for (int32_t s = top - MAR; s < top + H + MAR; s++) newRow(s);
  col = (int32_t)(ne() & 3);
  edge = (int32_t)((ne() >> 8) & 31);
  lean = (ne() & 1) == 1 ? 1 : -1;
  hx = 32 << 8;
  hy = 84 << 8;
  tx = hx;
  ty = hy;
  th = 0;
  ph = 0;
  cx = 32 << 8;
  cy = 84 << 8;
  px = 0;
  py = 0;
  tpx = 0;
  tpy = 0;
  pull = 0;
  band = 0;
  nst = 0;
  shLo = 1 << 30;
  shHi = -1;
  mode = 0;
  nextPatch();
  // the shine of the last second is all that shows of it, so the run ahead skips the shine till then
  for (int32_t k = 0; k < PRE; k++) {
    quiet = k < PRE - 64;
    step();
  }
  quiet = false;
}

void setup() {
  // sine in Q14 from a Taylor series in Q24 integers, the same steps as the JavaScript
  const int64_t Q24 = 16777216;
  for (int i = 0; i <= 1024; i++) {
    const int64_t x = ((int64_t)i * 26353590) / 1024;
    const int64_t x2 = (x * x) / Q24;
    int64_t tt = Q24 - x2 / 72;
    tt = Q24 - ((x2 * tt) / Q24) / 42;
    tt = Q24 - ((x2 * tt) / Q24) / 20;
    tt = Q24 - ((x2 * tt) / Q24) / 6;
    SIN[i] = (int16_t)((((x * tt) / Q24) + 512) / 1024);
  }
  for (int j = 1; j <= 1024; j++) SIN[1024 + j] = SIN[1024 - j];
  for (int j = 1; j < 2048; j++) SIN[2048 + j] = (int16_t)(-SIN[j]);
  // the angle whose tangent is i/256
  {
    int32_t j = 0;
    for (int32_t i = 0; i <= 256; i++) {
      while (j < 512 && SIN[j] * 256 < i * SIN[1024 - j]) j++;
      ATN[i] = (int16_t)j;
    }
  }
  // a leaf's half width along its length
  for (int32_t t = 0; t <= 256; t++) {
    const int32_t p = (t * (256 - t)) >> 6;
    PROF[t] = (int16_t)imin(256, (((p * (300 - t)) >> 8) * 345) >> 8);
  }
  // the crayon's uneven edge
  for (int32_t i = 0; i < 32; i++) EDGE[i] = (int16_t)(196 + ((SIN[(i * 128 * 3) & 4095] + SIN[(i * 128 * 7 + 600) & 4095]) >> 9));
  if (!HL) {
    HL = (uint8_t*)PFMem::alloc(R * W);
    HT = (uint8_t*)PFMem::alloc(R * W);
    WA = (uint8_t*)PFMem::alloc(R * W);
    WR = (uint8_t*)PFMem::alloc(R * W);
    WG = (uint8_t*)PFMem::alloc(R * W);
    WB = (uint8_t*)PFMem::alloc(R * W);
    SH = (uint8_t*)PFMem::alloc(R * W);
  }
  inited = false;
  tacc = 0;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &reliefK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &pressureK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &slipK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &reachK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!ready()) return;
  readKnobs();
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  if (us > 100000) us = 100000;
  if (!inited) {
    inited = true;
    begin();
  }
  tacc += us;
  while (tacc >= TICK) {
    tacc -= TICK;
    step();
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!ready() || !inited) {
    PFCanvas::present();
    return;
  }
  const int32_t c3 = col * 3;
  const int32_t gr = (CRAY[c3] + 255) >> 1;
  const int32_t gg = (CRAY[c3 + 1] + 255) >> 1;
  const int32_t gb = (CRAY[c3 + 2] + 255) >> 1;
  for (int32_t y = 0; y < H; y++) {
    const int pr = ((top + y - py) % R) * W;
    for (int32_t x = 0; x < W; x++) {
      const int32_t qx = x - px;
      if (qx < 0 || qx >= W) {
        PFCanvas::setPixel(x, y, 0, 0, 0);
        continue;
      }
      const int p = pr + qx;
      const int32_t s2 = SH[p];
      const int32_t a = WA[p];
      const int32_t r = ((WR[p] * a) >> 8) + ((s2 * gr) >> 9);
      const int32_t g = ((WG[p] * a) >> 8) + ((s2 * gg) >> 9);
      const int32_t b = ((WB[p] * a) >> 8) + ((s2 * gb) >> 9);
      PFCanvas::setPixel(x, y, (uint8_t)(r > 255 ? 255 : r), (uint8_t)(g > 255 ? 255 : g), (uint8_t)(b > 255 ? 255 : b));
    }
  }
  PFCanvas::present();
}
}  // namespace Frottage
