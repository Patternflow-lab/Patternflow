// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Narrows
// Author:  patternflow-lab
// Lineage: original, pattern round 429
// Twin:    incoming/pattern-study/patterns/narrows.js (the JavaScript is the source of truth)
//
// The device's copy of Narrows, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integers, and every table is built from integer
// arithmetic so this copy and the JavaScript build the same ones. A frame
// grows the discs by a feed that breathes on a 37 s wave, pushes the touching
// pairs apart twice (a bounding-box test first, and when Stick is 0 a pair
// that does not overlap stops before its integer square root) and picks the
// most squeezed. Then each disc stamps its distance field into a frame of
// 16-bit distances, only over the LEDs within three LEDs of its edge: a row's
// span from a 2048-entry square-root table, the part more than three LEDs
// inside filled without measuring, and an LED already deep in another disc
// skipped. The frame is summed into 4x4 LED blocks and each block's light is
// the lamp over its own way out, one division a block. A flood ring reads its
// distance from a table by the block distance squared. An LED then costs two
// bilinear pairs (light and the lamp's warmth), one shore table read and one
// read of a colour table baked for sixteen steps of warmth. The heaviest knob
// setting, all four at their tops, comes to about 11 ms on the estimate.
// No libm call runs after setup(), nothing is allocated after it, and PFMem
// gives the 16 KB distance frame.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace Narrows {
const char* NAME = "Narrows";
const char* const KNOB_LABELS[4] = {"Hold", "Discs", "Stick", "Order"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = FRAME_W;
constexpr int H = FRAME_H;
constexpr int BW = 16;              // 4x4 LED blocks across
constexpr int BH = 32;              // and down
constexpr int MAXD = 72;            // discs at most
constexpr int M4 = 48;              // how far past its edge a disc is drawn, 1/16 LED
constexpr int RIMW = 40;            // how deep the light reaches into a disc's rim, 1/16 LED
constexpr int32_t CAP12 = 28 * 4096;  // the largest radius, 1/4096 LED
constexpr int32_t EDGE = 8 * 256;     // how far the sheet runs past the panel, 1/256 LED

// knobs, opening where the Lab opens them
float holdK = 0.0f;
float discsK = 2.0f;
float stickK = 0.0f;
float orderK = 0.06f;

static uint16_t SQ[2048];
static uint16_t RIMT[RIMW + 1];
static uint16_t EDGET[M4 + 1];
static uint16_t RINGT[48];
static uint8_t TONE[16 * 256 * 3];
static uint16_t DQ[1536];
static const int GOFF = 448;
static uint16_t OPT[GOFF + M4 + 1];
static uint16_t GT[GOFF + M4 + 1];
static uint8_t BX0[W];
static uint16_t FX[W];

static int n = 0;
static int32_t dX[MAXD], dY[MAXD], dR[MAXD], dG[MAXD], dS[MAXD];
static uint8_t dP[MAXD];
static int32_t fX[4], fY[4], fA[4], fE[4];
static int32_t coolT = 0, spawnT = 0;
static uint32_t lamp1 = 0x2f6b1c00u, lamp2 = 0x81a3e700u, lamp3 = 0x5c0d4a00u, lamp4 = 0xd3e95100u;
static uint32_t breath = 0x40000000u;
static bool warm = false;
static int32_t holdV = 0, target = 0, capV = CAP12, stickV = 0, orderV = 0;

static int16_t* S = nullptr;  // from PFMem: distance to the nearest disc edge, 1/16 LED
static int32_t OPEN[BW * BH];
static int32_t IB[BW * BH];
static int32_t IR[BW];
static uint8_t WB[BW * BH];
static int32_t WR[BW];

static int32_t isqrt(uint32_t v) {
  if (v == 0) return 0;
  uint32_t r = 0;
  uint32_t b = 1u << ((31 - __builtin_clz(v)) & ~1);
  while (b != 0) {
    if (v >= r + b) {
      v -= r + b;
      r = (r >> 1) + b;
    } else
      r >>= 1;
    b >>= 2;
  }
  return (int32_t)r;
}

// a smooth wave from a 16-bit phase, -16384..16384, from Bhaskara's approximation
static int32_t wave(uint32_t p) {
  p &= 65535u;
  const bool neg = p >= 32768u;
  const int32_t h = (int32_t)((p & 32767u) >> 6);
  const int32_t v = h * (512 - h);
  const int32_t q = (int32_t)(((int64_t)v * 262144) / (1310720 - 4 * v));
  return neg ? -q : q;
}

// 2^(e / 2048) in 1/4096, e from -6144 to 6144, from a cubic on each octave
static int32_t expo(int32_t e) {
  int sh = 0;
  while (e < 0) {
    e += 2048;
    sh--;
  }
  while (e >= 2048) {
    e -= 2048;
    sh++;
  }
  const int32_t f = e;
  int32_t v = 4096 + ((f * 1425) >> 11);
  v += (((f * f) >> 11) * 463) >> 11;
  v += (((((f * f) >> 11) * f) >> 11) * 160) >> 11;
  return sh >= 0 ? v << sh : v >> -sh;
}

static void spawn() {
  int32_t bx = 0, by = 0, best = -(1 << 30);
  for (int k = 0; k < 10; k++) {
    const int32_t x = (int32_t)((((esp_random() >> 16) * (uint32_t)(W * 256 + 2 * EDGE)) >> 16)) - EDGE;
    const int32_t y = (int32_t)((((esp_random() >> 16) * (uint32_t)(H * 256 + 2 * EDGE)) >> 16)) - EDGE;
    int32_t m = 1 << 30;
    for (int i = 0; i < n; i++) {
      if (dP[i]) continue;
      const int32_t dx = x - dX[i];
      const int32_t dy = y - dY[i];
      const int32_t s = isqrt((uint32_t)(dx * dx + dy * dy)) - (dR[i] >> 4);
      if (s < m) m = s;
    }
    if (m > best) {
      best = m;
      bx = x;
      by = y;
    }
  }
  const int i = n++;
  dX[i] = bx;
  dY[i] = by;
  dR[i] = 2048;
  dP[i] = 0;
  dS[i] = 0;
  const int32_t u = (int32_t)(esp_random() >> 20) - 2048;
  const int32_t e = (u * (4096 - orderV)) >> 12;
  dG[i] = (1070 * expo(e * 2)) >> 12;
}

static void removeDisc(int i) {
  const int j = --n;
  dX[i] = dX[j];
  dY[i] = dY[j];
  dR[i] = dR[j];
  dG[i] = dG[j];
  dP[i] = dP[j];
  dS[i] = dS[j];
}

static void burst(int i) {
  dP[i] = 1;
  int k = 0;
  for (int f = 1; f < 4; f++)
    if (fA[f] > fA[k]) k = f;
  fX[k] = dX[i] >> 10;
  fY[k] = dY[i] >> 10;
  fA[k] = 0;
  const int32_t r8 = dR[i] >> 4;
  const int32_t e = (r8 * r8) >> 12;
  fE[k] = e < 1280 ? e : 1280;
}

static void step(int32_t us) {
  const int32_t bm = 256 + ((wave(breath >> 16) * 230) >> 14);  // the feed breathes
  for (int i = 0; i < n; i++) {
    if (dP[i]) {
      dR[i] -= (40 * 4096 * (us >> 4)) >> 16;
      if (dR[i] <= 0) {
        removeDisc(i);
        i--;
      }
      continue;
    }
    if (dR[i] < capV) {
      dR[i] += (((dG[i] * bm) >> 8) * (us >> 4)) / dR[i];
      if (dR[i] > capV) dR[i] = capV;
    }
  }
  const int32_t stick = stickV;
  for (int it = 0; it < 2; it++) {
    const bool last = it == 1;
    if (last)
      for (int i = 0; i < n; i++) dS[i] = 0;
    for (int i = 0; i < n; i++) {
      if (dP[i]) continue;
      const int32_t ri = dR[i] >> 4;
      for (int j = i + 1; j < n; j++) {
        if (dP[j]) continue;
        const int32_t rj = dR[j] >> 4;
        const int32_t rr = ri + rj;
        const int32_t lim = rr + 1024;
        const int32_t dx = dX[j] - dX[i];
        if (dx > lim || dx < -lim) continue;
        const int32_t dy = dY[j] - dY[i];
        if (dy > lim || dy < -lim) continue;
        const int32_t d2 = dx * dx + dy * dy;
        if (d2 >= lim * lim) continue;
        if (stick == 0 && d2 >= rr * rr) continue;
        int32_t d = isqrt((uint32_t)d2);
        if (d == 0) d = 1;
        const int32_t ov = rr - d;
        int32_t f;
        if (ov > 0) {
          f = ov >> 1;
          if (last) {
            dS[i] += ov;
            dS[j] += ov;
          }
        } else if (stick > 0)
          f = -((stick * (1024 + ov)) >> 16);
        else
          f = (-stick * (1024 + ov)) >> 16;
        if (f == 0) continue;
        const int32_t wi = (rj << 8) / (rr + 1);
        const int32_t mx = (dx * f) / d;
        const int32_t my = (dy * f) / d;
        dX[i] -= (mx * wi) >> 8;
        dY[i] -= (my * wi) >> 8;
        dX[j] += (mx * (256 - wi)) >> 8;
        dY[j] += (my * (256 - wi)) >> 8;
      }
    }
    for (int i = 0; i < n; i++) {
      if (dP[i]) continue;
      const int32_t r8 = dR[i] >> 4;
      int32_t lo = r8 - EDGE;
      int32_t hi = W * 256 + EDGE - r8;
      if (lo > hi) lo = hi = W * 128;
      if (dX[i] < lo) {
        if (last) dS[i] += lo - dX[i];
        dX[i] = lo;
      } else if (dX[i] > hi) {
        if (last) dS[i] += dX[i] - hi;
        dX[i] = hi;
      }
      lo = r8 - EDGE;
      hi = H * 256 + EDGE - r8;
      if (lo > hi) lo = hi = H * 128;
      if (dY[i] < lo) {
        if (last) dS[i] += lo - dY[i];
        dY[i] = lo;
      } else if (dY[i] > hi) {
        if (last) dS[i] += dY[i] - hi;
        dY[i] = hi;
      }
    }
  }
  int live = 0, worst = -1;
  int32_t wv = 0;
  for (int i = 0; i < n; i++) {
    if (dP[i]) continue;
    live++;
    if (dR[i] < 4096) continue;
    const int32_t v = dS[i];
    if (v > wv) {
      wv = v;
      worst = i;
    }
  }
  coolT -= us;
  if (worst >= 0 && coolT <= 0 && (wv > holdV || live > target)) {
    burst(worst);
    coolT = 250000;
    live--;
  }
  spawnT -= us;
  if (live < target && n < MAXD && spawnT <= 0) {
    spawn();
    spawnT = 90000;
  }
  for (int f = 0; f < 4; f++)
    if (fA[f] < 4000000) fA[f] += us;
  lamp1 += (uint32_t)us * 59u;
  lamp2 += (uint32_t)us * 23u;
  lamp3 += (uint32_t)us * 41u;
  lamp4 += (uint32_t)us * 17u;
  breath += (uint32_t)us * 116u;
}

void setup() {
  if (!S) S = (int16_t*)PFMem::alloc((size_t)W * H * sizeof(int16_t));
  for (int i = 0; i < 2048; i++) SQ[i] = (uint16_t)isqrt((uint32_t)i * 128u);
  for (int k = 0; k <= RIMW; k++) {
    const int32_t t = 256 - (k * 256) / RIMW;
    RIMT[k] = (uint16_t)((((t * t) >> 8) * 110) >> 8);
  }
  for (int k = 0; k <= M4; k++) {
    const int32_t t = 256 - (k * 256) / M4;
    EDGET[k] = (uint16_t)(56 + ((((t * t) >> 8) * 584) >> 8));
  }
  for (int k = 0; k < 48; k++) {
    const int32_t t = 256 - (k * k * 256) / (48 * 48);
    RINGT[k] = (uint16_t)((t * t) >> 8);
  }
  for (int q = 0; q < 1536; q++) DQ[q] = (uint16_t)isqrt((uint32_t)q << 8);
  for (int32_t sv = -GOFF; sv <= M4; sv++) {
    const int32_t o = sv >= 8 ? EDGET[sv] : sv > -8 ? ((sv + 8) * EDGET[sv < 0 ? 0 : sv]) >> 4 : 0;
    OPT[sv + GOFF] = (uint16_t)o;
    GT[sv + GOFF] = (uint16_t)(o + (sv < 8 && sv > -RIMW ? RIMT[sv > 0 ? 0 : -sv] : 0));
  }
  for (int x = 0; x < W; x++) {
    const int32_t u = 64 * x - 96;
    BX0[x] = (uint8_t)(u < 0 ? 0 : (u >> 8) > BW - 2 ? BW - 2 : u >> 8);
    FX[x] = (uint16_t)(u < 0 ? 0 : (u >> 8) > BW - 2 ? 255 : u & 255);
  }
  {
    const int32_t KB[3] = {150, 60, 20};
    const int32_t KW[3] = {20, 60, 150};
    for (int l = 0; l < 16; l++) {
      const int32_t wv = (l * 256) / 15;
      for (int i = 0; i < 256; i++) {
        const int32_t L = i * 2;
        for (int c = 0; c < 3; c++) {
          const int32_t b = (255 * L * L) / (L * L + KB[c] * KB[c]);
          const int32_t w = (255 * L * L) / (L * L + KW[c] * KW[c]);
          TONE[(l * 256 + i) * 3 + c] = (uint8_t)((b * (256 - wv) + w * wv) >> 8);
        }
      }
    }
  }
  n = 0;
  for (int f = 0; f < 4; f++) {
    fX[f] = fY[f] = fE[f] = 0;
    fA[f] = 4000000;
  }
  coolT = spawnT = 0;
  lamp1 = 0x2f6b1c00u;
  lamp2 = 0x81a3e700u;
  lamp3 = 0x5c0d4a00u;
  lamp4 = 0xd3e95100u;
  breath = 0x40000000u;
  warm = false;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &holdK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &discsK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &stickK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &orderK, 0.0f, 1.0f, 1.0f / 48.0f);
  int32_t k1 = PFMath::ifloor(holdK * 4096.0f);
  int32_t k3 = PFMath::ifloor(stickK * 4096.0f);
  int32_t k4 = PFMath::ifloor(orderK * 4096.0f);
  k1 = k1 < -4096 ? -4096 : k1 > 4096 ? 4096 : k1;
  k3 = k3 < -4096 ? -4096 : k3 > 4096 ? 4096 : k3;
  k4 = k4 < 0 ? 0 : k4 > 4096 ? 4096 : k4;
  holdV = 64 + (((k1 + 4096) * 704) >> 13);
  int32_t k2 = PFMath::ifloor(discsK * 4096.0f);
  k2 = k2 < 0 ? 0 : k2 > 16384 ? 16384 : k2;
  target = k2 <= 8192 ? 10 + (k2 * 9 + 2048) / 4096 : 28 + ((k2 - 8192) * 6 + 2048) / 4096;
  const int32_t mean = isqrt((uint32_t)(199491584 / target));
  capV = ((mean * (9830 - ((k4 * 4506) >> 12))) >> 12) << 4;
  if (capV > CAP12) capV = CAP12;
  stickV = k3;
  orderV = k4;
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  if (us > 50000) us = 50000;
  if (!warm) {
    warm = true;
    for (int k = 0; k < 900; k++) step(33333);
  }
  step(us);
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!S || !warm) {
    PFCanvas::present();
    return;
  }
  for (int i = 0; i < W * H; i++) S[i] = M4;
  // stamp each disc's distance field inside its circle of reach
  for (int i = 0; i < n; i++) {
    const int32_t cx = dX[i] >> 4;
    const int32_t cy = dY[i] >> 4;
    const int32_t r4 = dR[i] >> 8;
    const int32_t reach = r4 + M4;
    int32_t y0 = (cy - reach) >> 4;
    int32_t y1 = (cy + reach) >> 4;
    if (y0 < 0) y0 = 0;
    if (y1 > H - 1) y1 = H - 1;
    for (int32_t py = y0; py <= y1; py++) {
      const int32_t dy = py * 16 + 8 - cy;
      int32_t h2 = reach * reach - dy * dy;
      if (h2 < 0) continue;
      h2 >>= 7;
      const int32_t hw = SQ[h2 > 2047 ? 2047 : h2];
      int32_t x0 = (cx - hw) >> 4;
      int32_t x1 = (cx + hw) >> 4;
      if (x0 < 0) x0 = 0;
      if (x1 > W - 1) x1 = W - 1;
      const int32_t dy2 = dy * dy;
      // deep inside the disc (3 LED in from its edge) nothing shows: fill it without measuring
      int32_t xi0 = x1 + 1;
      int32_t xi1 = x1;
      if (r4 >= 80) {
        const int32_t ri = r4 - 48;
        const int32_t hi2 = ri * ri - dy2;
        if (hi2 > 0) {
          const int32_t hwi = SQ[hi2 >> 7];
          xi0 = (cx - hwi + 7) >> 4;
          xi1 = (cx + hwi - 8) >> 4;
          if (xi0 < x0) xi0 = x0;
          if (xi1 > x1) xi1 = x1;
          if (xi1 < xi0) {
            xi0 = x1 + 1;
            xi1 = x1;
          }
        }
      }
      int16_t* row = S + py * W;
      for (int32_t px = x0; px < xi0; px++) {
        if (row[px] <= -40) continue;
        const int32_t dx = px * 16 + 8 - cx;
        int32_t k = (dx * dx + dy2 + 64) >> 7;
        if (k > 2047) k = 2047;
        const int32_t s = (int32_t)SQ[k] - r4;
        if (s < row[px]) row[px] = (int16_t)s;
      }
      for (int32_t px = xi0; px <= xi1; px++) row[px] = -48;
      for (int32_t px = xi1 + 1; px <= x1; px++) {
        if (row[px] <= -40) continue;
        const int32_t dx = px * 16 + 8 - cx;
        int32_t k = (dx * dx + dy2 + 64) >> 7;
        if (k > 2047) k = 2047;
        const int32_t s = (int32_t)SQ[k] - r4;
        if (s < row[px]) row[px] = (int16_t)s;
      }
    }
  }
  // how much way out each block gives the light: open area, weighted by how near a shore it is
  for (int b = 0; b < BW * BH; b++) OPEN[b] = 0;
  for (int y = 0; y < H; y++) {
    int32_t* row = OPEN + (y >> 2) * BW;
    const int16_t* sp = S + y * W;
    for (int x = 0; x < W; x++) row[x >> 2] += OPT[sp[x] + GOFF];
  }
  // the lamp under the sheet wanders on four slow clocks
  const int32_t lx = 128 + ((wave(lamp1 >> 16) * 26) >> 14) * 4 + ((wave(lamp2 >> 16) * 8) >> 14) * 4;
  const int32_t ly = 256 + ((wave(lamp3 >> 16) * 44) >> 14) * 4 + ((wave(lamp4 >> 16) * 14) >> 14) * 4;
  for (int by = 0; by < BH; by++)
    for (int bx = 0; bx < BW; bx++) {
      const int32_t dx = (bx * 16 + 8 - lx) >> 2;
      const int32_t dy = (by * 16 + 8 - ly) >> 2;
      int32_t t = 256 - ((dx * dx + dy * dy) * 256) / 8100;
      if (t < 0) t = 0;
      const int32_t lamp = 90 + ((((t * t) >> 8) * 166) >> 8);
      int32_t op = OPEN[by * BW + bx];
      if (op < 40) op = 40;
      int32_t v = (lamp * 1280) / op;
      if (v > 8000) v = 8000;
      IB[by * BW + bx] = v;
      const int32_t w1 = (t * t) >> 8;
      WB[by * BW + bx] = (uint8_t)((((w1 * w1) >> 8) * 240) >> 8);
    }
  // floods: a ring of released light running out from each hole
  for (int f = 0; f < 4; f++) {
    const int32_t age = fA[f];
    if (age >= 2000000) continue;
    const int32_t front = (age * 201) >> 20;
    const int32_t fade = 256 - (age * 256) / 2000000;
    const int32_t amp = (fE[f] * ((fade * fade) >> 8)) >> 8;
    const int32_t out2 = (front + 48) * (front + 48);
    for (int by = 0; by < BH; by++) {
      const int32_t dy = by - fY[f];
      if (((dy * dy) << 8) >= out2) continue;
      for (int bx = 0; bx < BW; bx++) {
        const int32_t dx = bx - fX[f];
        const int32_t q = dx * dx + dy * dy;
        const int32_t d2 = q << 8;
        if (d2 >= out2) continue;
        const int32_t k = (int32_t)DQ[q] - front;
        int32_t w = 40;  // what the ring leaves behind it
        if (k > -48) {
          w = RINGT[k < 0 ? -k : k];
          if (k < 0 && w < 40) w = 40;
        }
        IB[by * BW + bx] += (amp * w) >> 8;
      }
    }
  }
  // shade: the block light, smoothed between block centres, through the gaps and onto the rims
  for (int y = 0; y < H; y++) {
    const int32_t t = 64 * y - 96;
    int32_t by0 = t >> 8;
    int32_t fy = t & 255;
    if (by0 < 0) {
      by0 = 0;
      fy = 0;
    } else if (by0 > BH - 2) {
      by0 = BH - 2;
      fy = 255;
    }
    for (int bx = 0; bx < BW; bx++) {
      IR[bx] = (IB[by0 * BW + bx] * (256 - fy) + IB[(by0 + 1) * BW + bx] * fy) >> 8;
      WR[bx] = (WB[by0 * BW + bx] * (256 - fy) + WB[(by0 + 1) * BW + bx] * fy) >> 8;
    }
    const int16_t* sp = S + y * W;
    for (int x = 0; x < W; x++) {
      const int32_t bx0 = BX0[x];
      const int32_t fx = FX[x];
      const int32_t I = (IR[bx0] * (256 - fx) + IR[bx0 + 1] * fx) >> 8;
      int32_t idx = (I * (int32_t)GT[sp[x] + GOFF]) >> 12;
      if (idx > 255) idx = 255;
      const int32_t lv = (((WR[bx0] * (256 - fx) + WR[bx0 + 1] * fx) >> 8) + 8) >> 4;
      const uint8_t* c = TONE + ((lv << 8) + idx) * 3;
      PFCanvas::setPixel(x, y, c[0], c[1], c[2]);
    }
  }
  PFCanvas::present();
}
}  // namespace Narrows
