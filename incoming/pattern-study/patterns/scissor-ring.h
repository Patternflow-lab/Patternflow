// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Scissor Ring
// Author:  patternflow-lab
// Lineage: Hoberman circle, the expanding ring of angulated scissor links (Chuck Hoberman, around 1990, year from memory); the solution as a ring of triangles through the centre, its winding into star polygons and the drawing original, pattern round 346
// Twin:    incoming/pattern-study/patterns/scissor-ring.js (the JavaScript is the source of truth)
//
// The device's copy of Scissor Ring, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Nothing is stepped: the pins of a ring are a closed form of one
// unfolding angle, so update() reads a 1024-step sine (Q14, linear between
// entries) four times a unit and calls no libm. The frame is built in a 24 KB
// buffer from PFMem. The ground and the glow cost a LED two multiplies and a
// table read. An arm is painted only over the slanted strip it covers, found
// from its direction with a slope and a half width, so an arm costs two
// divides and a LED in it a projection, a squared distance, a table read and
// nine multiplies; the round caps are a clamp, so there is no square root. A
// pin is a 4 by 4 box of table reads. The opening draws 24 arms and about 2300
// LEDs of them. With 16 units, the sharpest bend and two to four rings the
// arms crowd, and the profile steps down to a thinner one to keep the frame
// under about 15 ms in that corner. setup() builds the sine, the arm and pin
// profiles in three sizes, the two colour ramps and the glow, the only libm
// calls in the file. The statics come to about 14 KB. The clocks are 32-bit
// integers that wrap by themselves.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace ScissorRing {
const char* NAME = "Scissor Ring";
const char* const KNOB_LABELS[4] = {"Units", "Kink", "Tiers", "Reach"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

// knobs, opening where the Lab opens them
float units = 6.0f;
float kink = 2.0f;
float tiers = 2.0f;
float reach = 0.06f;

int16_t SIN[1025];       // Q14, 1024 steps a turn and one more for the interpolation
uint16_t COV[3 * 256];   // an arm's cross-section by squared distance, three sizes
uint16_t SHD[3 * 256];   // and its shade
uint16_t PIVOT[3 * 256]; // a pivot's disc
uint16_t TIP[3 * 256];   // an end pin's disc
uint16_t SHA[3 * 256];   // shade times coverage, so a LED is p * (256 - coverage) + colour * SHA
static const int ARM_R[3] = {370, 410, 460};  // the reach of an arm's profile in Q8 LEDs, by size
uint8_t CT[2 * 64 * 3];  // colour along an arm from pivot to pin: gold, teal
uint8_t GLOW[256 * 3];   // the glow by squared distance over the ring's radius
uint8_t* fb = nullptr;   // the frame being built, 64 by 128 by 3, from PFMem

static const int BG[3] = {3, 6, 28};
static const int LAY_CY[4][4] = {{64, 0, 0, 0}, {33, 99, 0, 0}, {22, 63, 105, 0}, {19, 48, 79, 110}};
static const int LAY_S[4][4] = {{29, 0, 0, 0}, {29, 24, 0, 0}, {19, 16, 20, 0}, {13, 11, 14, 12}};
static const uint32_t RATE_A[4] = {380, 328, 288, 248};
static const uint32_t RATE_B[4] = {98, 84, 113, 91};
static const int32_t RATE_T[4] = {44, -33, 38, -29};

int N = 0, M = 0, T = 0, h16 = 0;
int span14 = 0, uhi15 = 0;
uint32_t fa[4] = {0x0c4e3a71u, 0x8c07d4e5u, 0x51a9c20bu, 0xd3e6718fu};
uint32_t fbk[4] = {0x2a7e90c3u, 0x07f1a5d9u, 0x9a3c6e47u, 0xe18b2f05u};
uint32_t th[4] = {0x13579bdfu, 0xbd5f3a79u, 0x6c0e2a41u, 0xf2a1d8c3u};
int rayO[16], rayP[16];
int32_t ox[64], oy[64], xx[64], xy[64], yx[64], yy[64];
int armLen[4], rcpL[4], invL[4], lvl[4];
uint8_t own[FRAME_H];
int32_t dy2[FRAME_H];
int invR2[4];

inline float sstep(float x) {
  x = x < 0.0f ? 0.0f : x > 1.0f ? 1.0f : x;
  return x * x * (3.0f - 2.0f * x);
}

inline int sinq(int p) {
  p &= 0xffff;
  const int i = p >> 6, f = p & 63;
  return (SIN[i] * (64 - f) + SIN[i + 1] * f) >> 6;
}
inline int cosq(int p) { return sinq(p + 16384); }

void setup() {
  for (int i = 0; i <= 1024; i++)
    SIN[i] = (int16_t)PFMath::ifloor(sinf((float)i * (TWO_PI / 1024.0f)) * 16384.0f + 0.5f);
  static const float HALF[3] = {0.9f, 1.05f, 1.25f};
  static const float PR[3] = {0.75f, 1.1f, 1.45f};
  static const float TR[3] = {0.0f, 0.8f, 1.2f};
  for (int l = 0; l < 3; l++) {
    for (int i = 0; i < 256; i++) {
      const float d = sqrtf(((float)i + 0.5f) * 2048.0f) / 256.0f;
      COV[l * 256 + i] = (uint16_t)PFMath::ifloor(256.0f * (1.0f - sstep((d - (HALF[l] - 0.5f)) / 1.0f)) + 0.5f);
      const float q = d / (HALF[l] + 0.15f);
      SHD[l * 256 + i] = (uint16_t)PFMath::ifloor(150.0f + 106.0f * (1.0f - powf(q < 1.0f ? q : 1.0f, 1.5f)) + 0.5f);
      const float e = sqrtf(((float)i + 0.5f) * 1024.0f) / 256.0f;
      PIVOT[l * 256 + i] = (uint16_t)PFMath::ifloor(256.0f * (1.0f - sstep((e - (PR[l] - 0.5f)) / 1.0f)) + 0.5f);
      TIP[l * 256 + i] = TR[l] > 0.0f ? (uint16_t)PFMath::ifloor(256.0f * (1.0f - sstep((e - (TR[l] - 0.5f)) / 1.0f)) + 0.5f) : 0;
    }
  }
  for (int i = 0; i < 3 * 256; i++) SHA[i] = (uint16_t)((SHD[i] * COV[i] + 128) >> 8);
  static const int PALE[2][3] = {{255, 244, 196}, {196, 248, 238}};
  static const int END[2][3] = {{240, 168, 30}, {0, 196, 188}};
  for (int k = 0; k < 2; k++)
    for (int i = 0; i < 64; i++) {
      const int w = PFMath::ifloor(256.0f * sstep((float)i / 40.0f) + 0.5f);
      for (int c = 0; c < 3; c++) CT[(k * 64 + i) * 3 + c] = (uint8_t)(PALE[k][c] + (((END[k][c] - PALE[k][c]) * w) >> 8));
    }
  static const int GC[3] = {12, 54, 104};
  for (int i = 0; i < 256; i++) {
    int g = 255 - i;
    g = (g * g) >> 8;
    g = (g * (g + 255)) >> 9;
    for (int c = 0; c < 3; c++) GLOW[i * 3 + c] = (uint8_t)((GC[c] * g) >> 8);
  }
  if (!fb) fb = (uint8_t*)PFMem::alloc(FRAME_W * FRAME_H * 3);
}

// the half-step rays of a ring of n units whose links reach over m of them
inline void setRays(int n, int m) {
  N = n;
  M = m;
  h16 = (m << 15) / n;
  for (int k = 0; k < n; k++) {
    rayO[k] = (k << 16) / n;
    rayP[k] = ((2 * k + m) << 15) / n;
  }
}

// which ring owns each row and how far it is from that ring's centre, and the glow radius of each ring
inline void setLayout(int t) {
  T = t;
  const int* cy = LAY_CY[t - 1];
  const int* s = LAY_S[t - 1];
  for (int y = 0; y < FRAME_H; y++) {
    int o = 0;
    for (int i = 0; i + 1 < t; i++) {
      const int edge = (cy[i] + s[i] + cy[i + 1] - s[i + 1]) >> 1;
      if (y >= edge) o = i + 1;
    }
    own[y] = (uint8_t)o;
    const int d = 2 * y + 1 - 2 * cy[o];
    dy2[y] = (d * d * (t == 1 ? 4 : 16)) >> 4;
  }
  for (int i = 0; i < t; i++) {
    const int R = ((s[i] * 5) >> 2) + 3;
    invR2[i] = (255 << 16) / (4 * R * R);
  }
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &units, 6.0f, 16.0f, 10.0f / 48.0f);
  PFParams::apply(input, 1, &kink, 0.5f, 3.0f, 2.5f / 48.0f);
  PFParams::apply(input, 2, &tiers, 2.0f, 4.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &reach, 0.0f, 1.0f, 1.0f / 48.0f);
  int n = PFMath::ifloor(units + 0.5f);
  n = n < 6 ? 6 : n > 16 ? 16 : n;
  const float kc = kink < 0.5f ? 0.5f : kink > 3.0f ? 3.0f : kink;
  const int kq = PFMath::ifloor(kc * 65536.0f + 0.5f);
  int m = (kq * n + 205887) / 411775;
  const int mMax = (n - 1) >> 1;
  m = m < 1 ? 1 : m > mMax ? mMax : m;
  int t = PFMath::ifloor(tiers + 0.5f);
  t = t < 2 ? 2 : t > 4 ? 4 : t;
  const float rc = reach < 0.0f ? 0.0f : reach > 1.0f ? 1.0f : reach;
  const int r14 = PFMath::ifloor(rc * 16384.0f + 0.5f);
  span14 = 5900 + ((r14 * 10484) >> 14);
  uhi15 = 27500 + ((r14 * 5268) >> 14);
  if (n != N || m != M) setRays(n, m);
  if (t != T) setLayout(t);

  const uint32_t us = (uint32_t)(dt * 1000000.0f + 0.5f);
  for (int i = 0; i < 4; i++) {
    fa[i] += us * RATE_A[i];
    fbk[i] += us * RATE_B[i];
    th[i] += (uint32_t)((int32_t)us * RATE_T[i]);
  }

  // the pins of every ring from its unfolding angle
  const int wmax = 16384 - h16;
  const int whi = (wmax * 940) / 1000, wlo = (wmax * 80) / 1000;
  const int* cyL = LAY_CY[T - 1];
  const int* sL = LAY_S[T - 1];
  for (int i = 0; i < T; i++) {
    const int wave = (sinq((int)(fa[i] >> 16)) * 10 + sinq((int)(fbk[i] >> 16)) * 6) >> 4;
    const int s15 = wave + 16384;
    const int u15 = uhi15 - ((uhi15 * ((span14 * s15) >> 14)) >> 15);
    const int w = wlo + (((whi - wlo) * u15) >> 15);
    const int S8 = sL[i] * 256, cx8 = 32 * 256, cy8 = cyL[i] * 256;
    const int rho = (S8 * cosq(w)) >> 14;
    const int rX = (S8 * cosq(h16 - w)) >> 14;
    const int rY = (S8 * cosq(h16 + w)) >> 14;
    const int len = (S8 * sinq(h16)) >> 14;
    const int L = len < 512 ? 512 : len;
    armLen[i] = L;
    rcpL[i] = (1 << 24) / L;
    invL[i] = (63 << 16) / L;
    int l = len >= 1536 ? 2 : len >= 896 ? 1 : 0;
    const int load = (T * N * len) >> 8;
    if (l > 0 && load > 560) l--;
    if (l > 0 && load > 800) l--;
    lvl[i] = l;
    const int turn = (int)(th[i] >> 16);
    const int b = i * 16;
    for (int k = 0; k < N; k++) {
      const int po = turn + rayO[k], pp = turn + rayP[k];
      const int co = cosq(po), so = sinq(po), cp = cosq(pp), sp = sinq(pp);
      ox[b + k] = cx8 + ((rho * co) >> 14);
      oy[b + k] = cy8 + ((rho * so) >> 14);
      xx[b + k] = cx8 + ((rX * cp) >> 14);
      xy[b + k] = cy8 + ((rX * sp) >> 14);
      yx[b + k] = cx8 + ((rY * cp) >> 14);
      yy[b + k] = cy8 + ((rY * sp) >> 14);
    }
  }
}

// One arm, a rounded segment from the pivot (ax, ay) to a pin (px, py), all in Q8 LEDs,
// L its length with rL = 2^24 / L and iL = 63 * 2^16 / L, kind 0 gold or 1 teal. Each row is
// walked only across the slanted strip the arm covers, found from the arm's direction
// (ux, uy) in Q12 by a slope and a half width, so the arm costs two divides and no more.
inline void drawArm(int ax, int ay, int px, int py, int L, int rL, int iL, int kind, int tb) {
  const int ux = ((px - ax) * rL) >> 12, uy = ((py - ay) * rL) >> 12;
  const int R = ARM_R[tb >> 8], Mg = 6;
  const int aux = ux < 0 ? -ux : ux, auy = uy < 0 ? -uy : uy;
  const bool usePerp = auy >= 1024, useAlong = aux >= 1024;
  int slopeP = 0, wP = 0, slopeA = 0, cLo = 0, cHi = 0;
  if (usePerp) {
    const int rc = (1 << 24) / auy;
    const int q = (ux * rc) >> 12;
    slopeP = uy < 0 ? -q : q;
    wP = (R * rc) >> 12;
  }
  if (useAlong) {
    const int rc = (1 << 24) / aux;
    const int q = (uy * rc) >> 12;
    const int q1 = (R * rc) >> 12, q2 = ((L + R) * rc) >> 12;
    if (ux > 0) {
      slopeA = q;
      cLo = -q1;
      cHi = q2;
    } else {
      slopeA = -q;
      cLo = -q2;
      cHi = q1;
    }
  }
  int y0 = ((ay < py ? ay : py) - R) >> 8, y1 = ((ay > py ? ay : py) + R) >> 8;
  y0 = y0 < 0 ? 0 : y0;
  y1 = y1 > FRAME_H - 1 ? FRAME_H - 1 : y1;
  const int ct = kind * 192;
  const int dA = ux * 256, dP = uy * 256;
  for (int y = y0; y <= y1; y++) {
    const int ry = (y << 8) + 128 - ay;
    int lo = -1073741824, hi = 1073741824;
    if (usePerp) {
      const int c = (ry * slopeP) >> 12;
      lo = c - wP;
      hi = c + wP;
    }
    if (useAlong) {
      const int d = (ry * slopeA) >> 12;
      if (cLo - d > lo) lo = cLo - d;
      if (cHi - d < hi) hi = cHi - d;
    }
    int xs = (ax + lo - 128 - Mg) >> 8, xe = ((ax + hi - 128 + Mg) >> 8) + 1;
    xs = xs < 0 ? 0 : xs;
    xe = xe > FRAME_W - 1 ? FRAME_W - 1 : xe;
    const int rx = (xs << 8) + 128 - ax;
    int al = rx * ux + ry * uy, pe = ry * ux - rx * uy;
    uint8_t* p = fb + (y * FRAME_W + xs) * 3;
    for (int x = xs; x <= xe; x++, al += dA, pe -= dP, p += 3) {
      const int along = al >> 12, perp = pe >> 12;
      int da = 0;
      if (along < 0) da = along;
      else if (along > L) da = along - L;
      const int idx = (da * da + perp * perp) >> 11;
      if (idx > 255) continue;
      const int a = COV[tb + idx];
      if (a == 0) continue;
      const int sa = SHA[tb + idx], ia = 256 - a;
      const int ac = along < 0 ? 0 : along > L ? L : along;
      int tt = (ac * iL) >> 16;
      tt = tt > 63 ? 63 : tt;
      const int c = ct + tt * 3;
      p[0] = (uint8_t)((p[0] * ia + CT[c] * sa) >> 8);
      p[1] = (uint8_t)((p[1] * ia + CT[c + 1] * sa) >> 8);
      p[2] = (uint8_t)((p[2] * ia + CT[c + 2] * sa) >> 8);
    }
  }
}

// a white pin at (cx, cy) in Q8 LEDs with a disc profile
inline void drawPin(int cx, int cy, const uint16_t* tab) {
  int x0 = (cx - 512) >> 8, x1 = (cx + 512) >> 8;
  int y0 = (cy - 512) >> 8, y1 = (cy + 512) >> 8;
  x0 = x0 < 0 ? 0 : x0;
  y0 = y0 < 0 ? 0 : y0;
  x1 = x1 > FRAME_W - 1 ? FRAME_W - 1 : x1;
  y1 = y1 > FRAME_H - 1 ? FRAME_H - 1 : y1;
  for (int y = y0; y <= y1; y++) {
    const int dy = (y << 8) + 128 - cy;
    for (int x = x0; x <= x1; x++) {
      const int dx = (x << 8) + 128 - cx;
      const int idx = (dx * dx + dy * dy) >> 10;
      if (idx > 255) continue;
      const int a = tab[idx];
      if (a == 0) continue;
      uint8_t* p = fb + (y * FRAME_W + x) * 3;
      p[0] = (uint8_t)(p[0] + (((255 - p[0]) * a) >> 8));
      p[1] = (uint8_t)(p[1] + (((255 - p[1]) * a) >> 8));
      p[2] = (uint8_t)(p[2] + (((255 - p[2]) * a) >> 8));
    }
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (N == 0 || !fb) {
    PFCanvas::present();
    return;
  }

  // ground and glow
  uint8_t* o = fb;
  for (int y = 0; y < FRAME_H; y++) {
    const int r = own[y], d2 = dy2[y], inv = invR2[r];
    for (int x = 0; x < FRAME_W; x++) {
      const int dx = 2 * x + 1 - 64;
      const int idx = ((dx * dx + d2) * inv) >> 16;
      if (idx > 255) {
        o[0] = (uint8_t)BG[0];
        o[1] = (uint8_t)BG[1];
        o[2] = (uint8_t)BG[2];
      } else {
        o[0] = (uint8_t)(BG[0] + GLOW[idx * 3]);
        o[1] = (uint8_t)(BG[1] + GLOW[idx * 3 + 1]);
        o[2] = (uint8_t)(BG[2] + GLOW[idx * 3 + 2]);
      }
      o += 3;
    }
  }

  // each ring: the arms of every link, then the pins
  for (int i = 0; i < T; i++) {
    const int b = i * 16, L = armLen[i], rL = rcpL[i], iL = invL[i], lv = lvl[i], tb = lv * 256;
    for (int k = 0; k < N; k++) {
      const int j = b + ((k - M + N) % N);
      const int ax = ox[b + k], ay = oy[b + k];
      // link 1 runs from the inner pin of the unit m back to the outer pin of this one, link 2 the other way
      drawArm(ax, ay, yx[j], yy[j], L, rL, iL, 1, tb);
      drawArm(ax, ay, xx[b + k], xy[b + k], L, rL, iL, 0, tb);
      drawArm(ax, ay, xx[j], xy[j], L, rL, iL, 0, tb);
      drawArm(ax, ay, yx[b + k], yy[b + k], L, rL, iL, 1, tb);
    }
    if (lv > 0)
      for (int k = 0; k < N; k++) {
        drawPin(xx[b + k], xy[b + k], TIP + tb);
        drawPin(yx[b + k], yy[b + k], TIP + tb);
      }
    for (int k = 0; k < N; k++) drawPin(ox[b + k], oy[b + k], PIVOT + tb);
  }

  const uint8_t* q = fb;
  for (int y = 0; y < FRAME_H; y++)
    for (int x = 0; x < FRAME_W; x++) {
      PFCanvas::setPixel(x, y, q[0], q[1], q[2]);
      q += 3;
    }
  PFCanvas::present();
}
}  // namespace ScissorRing
