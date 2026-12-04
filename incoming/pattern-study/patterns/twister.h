// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Twister
// Author:  patternflow-lab
// Lineage: the twister, a demoscene effect of the early 1990s (Amiga and Atari ST, no author recalled, year from memory) and the copper raster bars of the Amiga demos before it (1980s, from memory); the lit jewel faces, the swaying waist and the drawing original, pattern round 346
// Twin:    incoming/pattern-study/patterns/twister.js (the JavaScript is the source of truth)
//
// The device's copy of Twister, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. The column is drawn a row at a time, never a LED at a time. A row is
// Sides sine reads for the corners, one to five spans between them and the
// copper level of the ground, about forty multiplies a row in all, and a LED
// inside a span costs one profile read for the ridge, one for the shoulder,
// one for the glint and nine multiplies; a LED of ground costs one table read
// and three multiplies. setup() builds a 1024-step sine, a 1024-step glint, a
// row profile, a bar profile and a copper ramp; no libm call runs after it,
// nothing is allocated, nothing is cleared as a whole, and the statics come to
// about 8 KB. The thirteen clocks are 32-bit microsecond counts that wrap by
// themselves.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace Twister {
const char* NAME = "Twister";
const char* const KNOB_LABELS[4] = {"Sides", "Wring", "Waist", "Sway"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int BARN = 14;
constexpr int BARMAX = 135;

// knobs, opening where the Lab opens them
float sides = 4.0f;
float wring = 1.0f;
float waist = 0.0f;
float sway = 0.06f;

int16_t SIN[1024];     // Q14, 1024 steps a turn
uint8_t SPEC[1024];    // glint, cos^14 of the angle off the half vector, 0..255
int16_t PROF[FRAME_H]; // radius profile in sixteenths of an LED, +112 at the middle, -112 at the ends
uint8_t BARP[BARN];    // a copper bar's cross-section
uint8_t RAMP[256 * 3]; // ground and copper
int32_t VO[9 * 8];     // corner angles for n sides, 65536ths of a turn
int32_t FO[9 * 8];     // face-centre angles

static const uint8_t PAL[24] = {
  200, 20, 56,    // ruby
  34, 74, 218,    // sapphire
  228, 138, 16,   // amber
  16, 168, 88,    // emerald
  152, 46, 204,   // amethyst
  10, 154, 170,   // teal
  218, 42, 128,   // rose
  166, 178, 30,   // gold-green
};
static const uint8_t RIDGE[16] = {230, 215, 170, 100, 40, 10, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0};
static const int16_t BEV[16] = {256, 240, 215, 190, 175, 170, 172, 180, 195, 212, 228, 240, 248, 254, 256, 256};
static const uint8_t STRK[9] = {255, 244, 215, 165, 105, 55, 20, 4, 0};
static const int16_t DIM[8] = {140, 165, 190, 212, 230, 244, 252, 256};

// what the knobs came to this frame
int n = 4, wr = 256, wst = 0, swq = 77;

// 32-bit clocks
uint32_t ang = 0, pv = 0x2545f491u, pw = 0x4a7c1597u, pt = 0x6d2b79f5u, ps1 = 0x1b873593u, ps2 = 0x85ebca6bu;
uint32_t pb1 = 0x3c6ef372u, pb2 = 0xa54ff53au, pl1 = 0x510e527fu, pl2 = 0x9b05688cu;
uint32_t pa1 = 0x1f83d9abu, pa2 = 0x5be0cd19u, pa3 = 0xcbbb9d5du, pa4 = 0x428a2f98u;

int32_t oR[FRAME_W], oG[FRAME_W], oB[FRAME_W];  // the row as drawn
int32_t bR[FRAME_W], bG[FRAME_W], bB[FRAME_W];  // the ground under it
int32_t vx[8];

void setup() {
  const float pif = 3.14159265f;
  for (int i = 0; i < 1024; i++)
    SIN[i] = (int16_t)PFMath::ifloor(sinf((float)i * (2.0f * pif / 1024.0f)) * 16384.0f + 0.5f);
  for (int i = 0; i < 1024; i++) {
    const float c = cosf((float)i * (2.0f * pif / 1024.0f));
    SPEC[i] = c <= 0.0f ? 0 : (uint8_t)PFMath::ifloor(255.0f * powf(c, 14.0f) + 0.5f);
  }
  for (int y = 0; y < FRAME_H; y++) {
    const int dd = 2 * y - 127;
    PROF[y] = (int16_t)(112 - ((224 * dd * dd + 8192) >> 14));
  }
  for (int d = 0; d < BARN; d++) {
    const float b = 0.5f + 0.5f * cosf((pif * (float)d) / (float)BARN);
    BARP[d] = (uint8_t)PFMath::ifloor(255.0f * powf(b, 1.6f) + 0.5f);
  }
  // near black, brown, copper, bright copper
  static const int P[5][4] = {
    {0, 5, 4, 12}, {64, 60, 30, 18}, {128, 150, 84, 36}, {192, 214, 134, 66}, {255, 255, 206, 140},
  };
  for (int s = 0; s < 4; s++) {
    const int i0 = P[s][0], i1 = P[s + 1][0];
    for (int i = i0; i <= i1; i++)
      for (int c = 0; c < 3; c++)
        RAMP[i * 3 + c] = (uint8_t)(P[s][c + 1] + (((P[s + 1][c + 1] - P[s][c + 1]) * (i - i0)) / (i1 - i0)));
  }
  for (int nn = 3; nn <= 8; nn++)
    for (int k = 0; k < nn; k++) {
      VO[nn * 8 + k] = (k * 65536 + (nn >> 1)) / nn;
      FO[nn * 8 + k] = ((2 * k + 1) * 65536 + nn) / (2 * nn);
    }
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &sides, 4.0f, 8.0f, 4.0f / 48.0f);
  PFParams::apply(input, 1, &wring, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 2, &waist, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &sway, 0.0f, 0.2f, 0.2f / 48.0f);
  n = PFMath::ifloor(sides + 0.5001f);
  wr = PFMath::ifloor(wring * 256.0f + 0.5f);
  wst = PFMath::ifloor(waist * 256.0f + 0.5f);
  swq = PFMath::ifloor(sway * 1280.0f + 0.5f);

  const uint32_t us = (uint32_t)(dt * 1000000.0f + 0.5f);
  pv += us * 116u;
  pw += us * 98u;
  pt += us * 154u;
  ps1 += us * 323u;
  ps2 -= us * 218u;
  pb1 += us * 240u;
  pb2 -= us * 147u;
  pl1 += us * 91u;
  pl2 += us * 186u;
  pa1 += us * 198u;
  pa2 -= us * 144u;
  pa3 += us * 113u;
  pa4 -= us * 171u;
  const int rate = 400 + ((140 * SIN[pv >> 22]) >> 14);
  ang += us * (uint32_t)rate;
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  const int N = n;

  // this frame: spin, twist, lamp and bars
  const int a0 = (int)(ang >> 16);
  const int wrEff = (wr * (256 + ((40 * SIN[pw >> 22]) >> 14))) >> 8;
  const int tSh = (int)(pt >> 22), s1 = (int)(ps1 >> 22), s2 = (int)(ps2 >> 22);
  const int b1 = (int)(pb1 >> 22), b2 = (int)(pb2 >> 22);
  const int L16 = 16384 + ((11832 * SIN[pl1 >> 22]) >> 14) + ((2731 * SIN[pl2 >> 22]) >> 14);
  const int H16 = (L16 + 16384) >> 1;
  const int c0 = 64 + ((50 * SIN[pa1 >> 22]) >> 14);
  const int c1 = 64 + ((50 * SIN[pa2 >> 22]) >> 14);
  const int c2 = 64 + ((50 * SIN[pa3 >> 22]) >> 14);
  const int c3 = 64 + ((50 * SIN[pa4 >> 22]) >> 14);
  const int vo = N * 8;

  for (int y = 0; y < FRAME_H; y++) {
    // the ground: the brightest of four copper bars
    int lv = 0, d = y - c0;
    if (d < 0) d = -d;
    if (d < BARN && BARP[d] > lv) lv = BARP[d];
    d = y - c1;
    if (d < 0) d = -d;
    if (d < BARN && BARP[d] > lv) lv = BARP[d];
    d = y - c2;
    if (d < 0) d = -d;
    if (d < BARN && BARP[d] > lv) lv = BARP[d];
    d = y - c3;
    if (d < 0) d = -d;
    if (d < BARN && BARP[d] > lv) lv = BARP[d];
    lv = (lv * BARMAX) >> 8;
    const int gR = RAMP[lv * 3], gG = RAMP[lv * 3 + 1], gB = RAMP[lv * 3 + 2];

    // the row's turn, radius and centre
    const int twist = (y - 64) * 1024 + ((SIN[(y * 5 + tSh) & 1023] * 11000) >> 14);
    const int a16 = a0 + ((twist * wrEff) >> 8);
    int r16 = 232 + ((wst * PROF[y]) >> 8) + ((20 * SIN[(y * 9 + b1) & 1023]) >> 14) + ((14 * SIN[(y * 5 + b2) & 1023]) >> 14);
    r16 = r16 < 88 ? 88 : r16 > 384 ? 384 : r16;
    const int sw = (10 * SIN[(y * 7 + s1) & 1023] + 6 * SIN[(y * 17 + s2) & 1023]) >> 4;
    const int cx16 = 512 + ((((swq * sw) >> 14) * (496 - r16)) >> 8);

    // the corners, and which is leftmost and rightmost
    int kl = 0, kr = 0;
    for (int k = 0; k < N; k++) {
      const int x = cx16 + ((r16 * SIN[(((a16 + VO[vo + k]) >> 6) + 256) & 1023]) >> 14);
      vx[k] = x;
      if (x < vx[kl]) kl = k;
      if (x > vx[kr]) kr = k;
    }
    const int minX = vx[kl], maxX = vx[kr];

    // the ground, shaded towards the column
    for (int x = 0; x < FRAME_W; x++) {
      const int c = x * 16 + 8;
      const int dist = c < minX ? minX - c : c > maxX ? c - maxX : 0;
      int di = dist >> 4;
      di = di > 7 ? 7 : di;
      const int dm = DIM[di];
      oR[x] = bR[x] = (gR * dm) >> 8;
      oG[x] = bG[x] = (gG * dm) >> 8;
      oB[x] = bB[x] = (gB * dm) >> 8;
    }

    // the faces from the left corner to the right one
    int k = kl;
    for (int g = 0; g < N; g++) {
      const int f = k == 0 ? N - 1 : k - 1;
      const int FL = vx[k], FR = vx[f];
      k = f;
      if (FR > FL) {
        const int psi = a16 + FO[vo + f];
        int lam = SIN[((((psi - L16) >> 6) + 256) & 1023)];
        lam = lam < 0 ? 0 : lam;
        const int shade = 52 + ((lam * 204) >> 14);
        const int fr = (PAL[f * 3] * shade) >> 8, fg = (PAL[f * 3 + 1] * shade) >> 8, fb = (PAL[f * 3 + 2] * shade) >> 8;
        const int hr = fr + (((255 - fr) * 150) >> 8), hg = fg + (((255 - fg) * 150) >> 8), hb = fb + (((255 - fb) * 150) >> 8);
        int fade = (FR - FL - 40) * 4;
        fade = fade < 0 ? 0 : fade > 256 ? 256 : fade;
        const int sa = (SPEC[((psi - H16) >> 6) & 1023] * fade) >> 8;
        const int mid = (FL + FR) >> 1;
        for (int px = FL >> 4, last = (FR - 1) >> 4; px <= last; px++) {
          const int x0 = px * 16;
          const int cov = (FR < x0 + 16 ? FR : x0 + 16) - (FL > x0 ? FL : x0);
          const int c = x0 + 8;
          const int dl = c - FL, dr = FR - c;
          int m = dl < dr ? dl : dr;
          m = m < 0 ? 0 : m;
          int mi = m >> 2;
          mi = mi > 15 ? 15 : mi;
          int dc = c - mid;
          dc = dc < 0 ? -dc : dc;
          const int di = dc >> 2;
          const int s = di < 9 ? (STRK[di] * sa) >> 8 : 0;
          const int bv = BEV[mi], t = RIDGE[mi];
          int r = (fr * bv) >> 8, gg = (fg * bv) >> 8, b = (fb * bv) >> 8;
          r += ((hr - r) * t) >> 8;
          gg += ((hg - gg) * t) >> 8;
          b += ((hb - b) * t) >> 8;
          r += ((255 - r) * s) >> 8;
          gg += ((255 - gg) * s) >> 8;
          b += ((255 - b) * s) >> 8;
          oR[px] += ((r - bR[px]) * cov) >> 4;
          oG[px] += ((gg - bG[px]) * cov) >> 4;
          oB[px] += ((b - bB[px]) * cov) >> 4;
        }
      }
      if (k == kr) break;
    }

    for (int x = 0; x < FRAME_W; x++) PFCanvas::setPixel(x, y, oR[x], oG[x], oB[x]);
  }
  PFCanvas::present();
}
}  // namespace Twister
