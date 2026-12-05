// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Magnetic Zenith
// Author:  patternflow-lab
// Lineage: auroral rays follow the geomagnetic field, so the vanishing point of the rays is the magnetic zenith and the corona forms when it is overhead (Carl Størmer, The Polar Aurora, 1955; years from memory); the ray-sheet projection and the drawing original, pattern round 352
// Twin:    incoming/pattern-study/patterns/magnetic-zenith.js (the JavaScript is the source of truth)
//
// The device's copy of Magnetic Zenith, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
//
// Cost. A frame is 144 rays at the opening (110 at the far arc, 264 under the
// crown), each a vertical line in space whose two ends are projected through
// the camera with two integer divisions apiece, then walked as one straight
// line of at most 75 steps at the opening (120 with Ceiling and Storm at the
// top): a table read for the light, one for the flames, three multiplies and a
// two tap blend into a 48 KB accumulator from PFMem. Rays dimmer than 12 are
// not drawn. The rows no ray or star touched show only the sky, so the last
// pass of a 1-2-1 blur and the tone table runs on the rest, and 48 stars cost
// about 0.4 ms. No libm call runs after setup(), nothing is allocated after it,
// and the statics come to 16.7 KB. On this PC the estimate is 7.6 ms at the
// opening and 11.4 ms with every knob at its top.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace MagneticZenith {
const char* NAME = "Magnetic Zenith";
const char* const KNOB_LABELS[4] = {"Gaze", "Storm", "Ceiling", "Folds"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int NR = 288;
constexpr int LEN = 96;
constexpr int FQ = 76;
constexpr int Z0 = 900;
constexpr int NS = 48;

// knobs, opening where the Lab opens them
float gaze = 0.0f;
float storm = 2.0f;
float ceiling = 0.0f;
float folds = 0.06f;

static inline int clampi(int v, int a, int b) { return v < a ? a : (v > b ? b : v); }
static inline int imin(int a, int b) { return a < b ? a : b; }
static inline int iabs(int a) { return a < 0 ? -a : a; }
static inline int smooth(int t) { return (t * t * (768 - 2 * t)) >> 16; }

// ---------------------------------------------------------------- tables
int16_t SIN[4096];     // Q14, 4096 steps a turn
uint8_t VN1[128];      // value noise along the sheet
uint8_t VN2[128];
uint8_t BUMP[256];     // a patch of brightness, by distance over its width
uint8_t BE[256];       // a break-up over its eleven seconds
uint8_t TONE[4096];    // piled-up light to the 8-bit step
int PRQ[64 * 3];       // the light along a ray by LEDs from its lower edge
int PRD[64];           // the red a high ceiling adds there
int PRO[64 * 3];       // this frame's
int FLM[128];          // this frame's flames along a ray

static const int PHIK[5] = {250, 340, 470, 640, 1024};
static const int RADK[5] = {3200, 2700, 2200, 1300, 600};
static const int THMK[5] = {200, 480, 700, 1250, 2025};
static const int NRAYK[5] = {110, 124, 144, 210, 264};

// twenty-five slow lamps along the sheet, each on a beat of its own, so no two minutes of it look alike
static const int SEGR[25] = {4, 8, 3, 8, 3, 9, 7, 9, 8, 4, 3, 5, 4, 7, 8, 3, 7, 6, 7, 4, 5, 9, 8, 5, 6};
static const int SEGO[25] = {3930, 1371, 2328, 1832, 2959, 4047, 3447, 1974, 3913, 2298, 1380, 89, 96, 1888, 862, 2886, 3791, 2557, 3070, 2096, 1534, 778, 757, 3017, 303};
static int SEG[25];

// ---------------------------------------------------------------- state
bool inited = false;
int gq = 128, sq = 128, cq = 128, fq = 106;
uint32_t cF1 = 0x1a000000u, cF2 = 0x6c000000u, cF3 = 0xb4000000u, cB1 = 0x20000000u, cB2 = 0x81000000u, cB3 = 0xd2000000u;
uint32_t cD1 = 0x55000000u, cD2 = 0x0c000000u, cPl = 0x38000000u, cG = 0x77000000u, cL = 0x42000000u, cA = 0x3c000000u, cH = 0x93000000u, cS = 0x5e000000u;
int bwait = 14000000, bage = -1;
int16_t sx[NS], sy[NS], sz[NS];
uint32_t sph[NS];
uint8_t sbr[NS];
uint16_t* acc = nullptr;  // the light of the frame being built, from PFMem


static int hsh(int a, int b) {
  uint32_t h = (uint32_t)a * 374761393u + (uint32_t)b * 668265263u;
  h = (h ^ (h >> 13)) * 1274126177u;
  h ^= h >> 16;
  return (int)(h & 255u);
}

static int vn(const uint8_t* t, int p) {
  const int i = (p >> 8) & 127;
  const int a = t[i], b = t[(i + 1) & 127];
  return a + (((b - a) * smooth(p & 255)) >> 8);
}

static uint32_t isqrt64(uint64_t n) {
  uint64_t r = 0, bit = (uint64_t)1 << 62;
  while (bit > n) bit >>= 2;
  while (bit) {
    if (n >= r + bit) {
      n -= r + bit;
      r = (r >> 1) + bit;
    } else {
      r >>= 1;
    }
    bit >>= 2;
  }
  return (uint32_t)r;
}

void setup() {
  for (int i = 0; i < 2048; i++) {
    const int q = i * (2048 - i);
    const int v = (int)(((int64_t)262144 * q) / (20971520 - 4 * q));
    SIN[i] = (int16_t)v;
    SIN[i + 2048] = (int16_t)(-v);
  }
  for (int i = 0; i < 128; i++) {
    VN1[i] = (uint8_t)hsh(i, 11);
    VN2[i] = (uint8_t)hsh(i, 23);
  }
  for (int i = 0; i < 256; i++) {
    const int o = 256 - i;
    BUMP[i] = (uint8_t)((o * o * 255) >> 16);
    if (i < 24) {
      BE[i] = (uint8_t)smooth((i * 256) / 24);
    } else {
      BE[i] = (uint8_t)((((o * o) >> 8) * 255) >> 8);
    }
  }
  {
    int e = 65536;
    for (int j = 0; j < 64; j++) {
      int r, g, b;
      if (j == 0) {
        r = 150; g = 100; b = 170;
      } else if (j == 1) {
        r = 130; g = 200; b = 150;
      } else {
        if (j >= 4) e -= (e * 3600) >> 16;
        g = j == 2 ? 235 : (255 * e) >> 16;
        const int m = j < 40 ? j : 40;
        r = (g * (115 - m * 2)) >> 8;
        b = (g * (150 + m * 2)) >> 8;
      }
      PRQ[j * 3] = r;
      PRQ[j * 3 + 1] = g;
      PRQ[j * 3 + 2] = b;
      PRD[j] = j < 40 ? clampi((j - 10) * 6, 0, 180) : 180 - (j - 40) * 2;
    }
  }
  {
    int e = 65536;
    for (int i = 0; i < 4096; i++) {
      TONE[i] = (uint8_t)((255 * (65536 - e)) >> 16);
      e -= (e * 22) >> 12;
    }
  }
  if (!acc) acc = (uint16_t*)PFMem::alloc(W * H * 3 * 2);
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &gaze, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &storm, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &ceiling, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &folds, 0.0f, 1.0f, 1.0f / 48.0f);

  if (!inited) {
    // the stars, scattered once: three draws a star
    for (int k = 0; k < NS; k++) {
      const uint32_t a = esp_random(), b = esp_random(), c = esp_random();
      const int z = 1400 + (int)(((a >> 16) * 14900u) >> 16);
      const int r = (int)isqrt64((uint64_t)(268435456 - z * z));
      const int az = (int)((b >> 20) & 4095u);
      sx[k] = (int16_t)((r * SIN[az]) >> 14);
      sy[k] = (int16_t)((r * SIN[(az + 1024) & 4095]) >> 14);
      sz[k] = (int16_t)z;
      sph[k] = c;
      sbr[k] = (uint8_t)(70 + (int)(((b & 0xffffu) * 150u) >> 16));
    }
  }
  gq = PFMath::ifloor((gaze + 1.0f) * 128.0f + 0.5f);
  sq = PFMath::ifloor(storm * 64.0f + 0.5f);
  cq = PFMath::ifloor((ceiling + 1.0f) * 128.0f + 0.5f);
  fq = PFMath::ifloor(96.0f + folds * 160.0f + 0.5f);

  const uint32_t us = (uint32_t)(dt * 1000000.0f + 0.5f);
  const uint32_t uq = (us * (uint32_t)(170 + ((sq * 170) >> 8))) / 256u;
  cF1 += uq * 226u;
  cF2 -= uq * 330u;
  cF3 += uq * 148u;
  cB1 += uq * 187u;
  cB2 -= uq * 139u;
  cB3 += uq * 253u;
  cD1 += uq * 14u;
  cD2 -= uq * 23u;
  cPl += uq * 1380u;
  cG += uq * 97u;
  cL += uq * 2900u;
  cA += uq * 100u;
  cH -= uq * 81u;
  cS += uq * 48u;

  // break-ups
  if (bage >= 0) {
    bage += (int)us;
    if (bage >= 11000000) bage = -1;
  }
  bwait -= (int)us;
  if (bwait <= 0) {
    if (bage < 0 && sq >= 16) bage = 0;
    const uint32_t a = esp_random();
    const int base = 74000000 - sq * 203125;
    bwait = (base >> 1) + (int)(((uint64_t)(a >> 8) * (uint64_t)(base >> 1)) >> 24);
  }
  inited = true;
}

// ---------------------------------------------------------------- draw
static int kf(const int* t, int g) { return g >= 256 ? t[4] : t[g >> 6] + (((t[(g >> 6) + 1] - t[g >> 6]) * (g & 63)) >> 6); }

// one ray: a straight line on the panel from its lower edge up, carrying the light of PRO
static uint8_t ROWHIT[H];  // the rows a ray or a star touched this frame; the others show only sky
static void ray(int au, int av, int bu, int bv, int amp, int ro, int lcap) {
  const int du = bu - au, dv = bv - av;
  const int adu = iabs(du), adv = iabs(dv);
  const int major = adu > adv ? adu : adv;
  const int n = (major + 255) >> 8;
  if (n == 0 || n > 900) return;
  if ((au < -512 && bu < -512) || (au > 16896 && bu > 16896) || (av < -512 && bv < -512) || (av > 33280 && bv > 33280)) return;
  const int L = n < lcap ? n : lcap;
  const int jt = L > 20 ? L - 20 : 0;
  const int su = (du * 256) / n, sv = (dv * 256) / n;
  int pu = au * 256 + (su >> 1), pv = av * 256 + (sv >> 1);
  const bool vert = adv >= adu;
  for (int j = 0; j < L; j++) {
    const int qu = pu >> 8, qv = pv >> 8;
    int x, y, fx;
    bool ok;
    if (vert) {
      y = qv >> 8;
      const int m = qu - 128;
      x = m >> 8;
      fx = m & 255;
      ok = y >= 0 && y < H && x >= -1 && x < W;
    } else {
      x = qu >> 8;
      const int m = qv - 128;
      y = m >> 8;
      fx = m & 255;
      ok = x >= 0 && x < W && y >= -1 && y < H;
    }
    if (ok) {
      if (vert) ROWHIT[y] = 1;
      else {
        ROWHIT[y < 0 ? 0 : y] = 1;
        if (y + 1 < H) ROWHIT[y + 1] = 1;
      }
      int am = (amp * FLM[(j * 5 + ro) & 127]) >> 8;
      if (j >= jt) am = (am * ((L - j) * 12)) >> 8;
      const int q = (j < 63 ? j : 63) * 3;
      const int r = (PRO[q] * am) >> 8, g = (PRO[q + 1] * am) >> 8, b = (PRO[q + 2] * am) >> 8;
      const int r1 = (r * (256 - fx)) >> 8, g1 = (g * (256 - fx)) >> 8, b1 = (b * (256 - fx)) >> 8;
      int p = (y * W + x) * 3;
      if (vert) {
        if (x >= 0) {
          acc[p] += (uint16_t)r1;
          acc[p + 1] += (uint16_t)g1;
          acc[p + 2] += (uint16_t)b1;
        }
        if (x + 1 < W) {
          p += 3;
          acc[p] += (uint16_t)(r - r1);
          acc[p + 1] += (uint16_t)(g - g1);
          acc[p + 2] += (uint16_t)(b - b1);
        }
      } else {
        if (y >= 0) {
          acc[p] += (uint16_t)r1;
          acc[p + 1] += (uint16_t)g1;
          acc[p + 2] += (uint16_t)b1;
        }
        if (y + 1 < H) {
          p += W * 3;
          acc[p] += (uint16_t)(r - r1);
          acc[p + 1] += (uint16_t)(g - g1);
          acc[p + 2] += (uint16_t)(b - b1);
        }
      }
    }
    pu += su;
    pv += sv;
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!inited || !acc) {
    PFCanvas::present();
    return;
  }
  memset(acc, 0, W * H * 3 * 2);
  memset(ROWHIT, 0, H);
  const int g = gq, s = sq, ce = cq, fo = fq;

  // ---- the camera and the ring the curtain stands on
  const int phi = kf(PHIK, g) + ((SIN[(cH >> 20) & 4095u] * 28) >> 14);
  const int sP = SIN[phi & 4095], cP = SIN[(phi + 1024) & 4095];
  const int R0 = kf(RADK, g);
  const int thm = kf(THMK, g);
  const int pan = (SIN[(cA >> 20) & 4095u] * 80) >> 14;
  const int nray = kf(NRAYK, g);
  const int zt = 2200 + ((ce * 3600) >> 8) + ((s * 900) >> 8);
  const int lcap = 30 + ((ce * 76) >> 8) + ((s * 14) >> 8);
  const int zs0 = (Z0 * sP) >> 14, zc0 = (Z0 * cP) >> 14, zs1 = (zt * sP) >> 14, zc1 = (zt * cP) >> 14;
  const int red = clampi((ce - 150) * 2 + (s >> 3), 0, 256);
  for (int j = 0; j < 64; j++) {
    const int ad = (PRD[j] * red) >> 8;
    PRO[j * 3] = clampi(PRQ[j * 3] + ad, 0, 255);
    PRO[j * 3 + 1] = clampi(PRQ[j * 3 + 1] - (ad >> 2), 0, 255);
    PRO[j * 3 + 2] = PRQ[j * 3 + 2];
  }
  const int fl = (int)(cL >> 20);
  const int fa = 80 + ((s * 100) >> 8);
  for (int q = 0; q < 128; q++) FLM[q] = 256 + ((SIN[(fl + q * 32) & 4095] * fa) >> 14);
  // the folds
  const int burst = bage >= 0 ? BE[imin(255, bage / 43000)] : 0;
  const int famp = ((16 + ((fo * 110) >> 8) + ((s * 30) >> 8) + ((burst * 30) >> 8)) * (g < 128 ? 256 : 256 - (((g - 128) * 120) >> 7))) >> 8;
  const int lq = 330 + ((fo * 560) >> 8);
  const int ph1 = (int)(cF1 >> 20), ph2 = (int)(cF2 >> 20), ph3 = (int)(cF3 >> 20);
  const int a1 = famp, a2 = (famp * 150) >> 8, a3 = (famp * 90) >> 8;

  // ---- how bright each ray is
  const int c1 = (NR >> 1) + ((SIN[(cB1 >> 20) & 4095u] * 100) >> 14);
  const int c2 = (NR >> 1) + ((SIN[(cB2 >> 20) & 4095u] * 110) >> 14);
  const int c3 = (NR >> 1) + ((SIN[(cB3 >> 20) & 4095u] * 90) >> 14);
  const int o1 = (int)(cD1 >> 17), o2 = (int)(cD2 >> 17);
  const int cs = (int)(cS >> 20);
  for (int k = 0; k < 25; k++) SEG[k] = 256 + ((SIN[(cs * SEGR[k] + SEGO[k]) & 4095] * 230) >> 14);
  const int pp = (int)(cPl >> 20);
  const int gain = 300 + ((s * 340) >> 8) + ((ce * 130) >> 8) + ((burst * 150) >> 8);
  const int surgeC = bage >= 0 ? (int)(((int64_t)bage * NR) / 5000000) : -999;

  for (int n = 0; n < nray; n++) {
    const int i = (n * (NR - 1)) / (nray - 1);
    const int thU = -thm + (2 * thm * n) / (nray - 1);
    const int th = thU + pan;
    const int sT = SIN[th & 4095], cT = SIN[(th + 1024) & 4095];
    const int arg = (((R0 * thU) >> 6) * lq) >> 10;
    const int fr = (a1 * SIN[(arg + ph1) & 4095] + a2 * SIN[(arg * 2 + ph2) & 4095]) >> 14;
    const int tg = (a3 * SIN[(((arg * 3) >> 1) + ph3) & 4095]) >> 14;
    const int rr = R0 + ((R0 * fr) >> 8);
    const int tx = (R0 * tg) >> 8;
    const int X = ((rr * sT) >> 14) + ((tx * cT) >> 14);
    const int Y = ((rr * cT) >> 14) - ((tx * sT) >> 14);
    const int a = (Y * cP) >> 14, b = (Y * sP) >> 14;
    const int cf0 = a + zs0, cf1 = a + zs1;
    if (cf0 < 240 || cf1 < 240) continue;
    const int fx = FQ * 256 * X;
    const int u0 = 8192 + fx / cf0, v0 = 16384 - (FQ * 256 * (zc0 - b)) / cf0;
    const int u1 = 8192 + fx / cf1, v1 = 16384 - (FQ * 256 * (zc1 - b)) / cf1;

    // brightness of this ray
    int env = 100 + ((s * 60) >> 8) + ((BUMP[clampi((iabs(i - c1) * 256) / 44, 0, 255)] * 130) >> 8) + ((BUMP[clampi((iabs(i - c2) * 256) / 60, 0, 255)] * 110) >> 8) + ((BUMP[clampi((iabs(i - c3) * 256) / 34, 0, 255)] * 90) >> 8);
    const int lq8 = (i * 6144) / NR, lk = lq8 >> 8;
    env = (env * (SEG[lk] + (((SEG[lk + 1] - SEG[lk]) * (lq8 & 255)) >> 8))) >> 8;
    if (surgeC > -999) env += (BUMP[clampi((iabs(i - surgeC) * 256) / 26, 0, 255)] * burst) >> 8;
    const int sa = vn(VN1, i * 64 + o1), sb = vn(VN2, i * 170 + o2);
    const int stri = 30 + (((sa * 3 + sb) * 225) >> 10);
    const int pulse = 200 + ((SIN[(pp + i * 23) & 4095] * (30 + ((s * 90) >> 8))) >> 14);
    const int amp = (((env * stri) >> 8) * ((pulse * gain) >> 8)) >> 8;
    if (amp < 12) continue;
    ray(u0, v0, u1, v1, amp, (i * 7) & 127, lcap);
  }

  // ---- the stars
  const int cqs = (int)(cG >> 20);
  for (int k = 0; k < NS; k++) {
    const int x = sx[k], y = sy[k], z = sz[k];
    const int cf = ((y * cP) >> 14) + ((z * sP) >> 14);
    if (cf < 240) continue;
    const int cu = ((z * cP) >> 14) - ((y * sP) >> 14);
    const int u = 8192 + (FQ * 256 * x) / cf, v = 16384 - (FQ * 256 * cu) / cf;
    const int px = (u - 128) >> 8, py = (v - 128) >> 8, fx = (u - 128) & 255, fy = (v - 128) & 255;
    const int tw = 200 + ((SIN[(int)(((sph[k] >> 20) + (uint32_t)(cqs * (1 + (k & 3)))) & 4095u)] * 56) >> 14);
    const int br = (sbr[k] * tw) >> 8;
    for (int m = 0; m < 4; m++) {
      const int x1 = px + (m & 1), y1 = py + (m >> 1);
      if (x1 < 0 || x1 >= W || y1 < 0 || y1 >= H) continue;
      const int w = ((((m & 1) ? fx : 256 - fx)) * (((m >> 1) ? fy : 256 - fy))) >> 8;
      ROWHIT[y1] = 1;
      const int p = (y1 * W + x1) * 3, aa = (br * w) >> 8;
      acc[p] += (uint16_t)aa;
      acc[p + 1] += (uint16_t)aa;
      acc[p + 2] += (uint16_t)(aa + (aa >> 2));
    }
  }

  // ---- the sky, and what shows: one pass of 1-2-1 across
  for (int y = 0, p = 0; y < FRAME_H; y++) {
    const int sk = 3 + (y >> 5);
    const int skr = sk >> 1, skb = sk * 3;
    if (!ROWHIT[y]) {
      for (int x = 0; x < FRAME_W; x++) PFCanvas::setPixel(x, y, (uint8_t)skr, (uint8_t)sk, (uint8_t)skb);
      p += W * 3;
      continue;
    }
    int lr = acc[p], lg = acc[p + 1], lb = acc[p + 2];
    int cr = lr, cg = lg, cb = lb;
    for (int x = 0; x < FRAME_W; x++, p += 3) {
      int nr = cr, ng = cg, nb = cb;
      if (x < W - 1) {
        nr = acc[p + 3];
        ng = acc[p + 4];
        nb = acc[p + 5];
      }
      const int ar = (lr + 2 * cr + nr) >> 2, ag = (lg + 2 * cg + ng) >> 2, ab = (lb + 2 * cb + nb) >> 2;
      const int r = TONE[ar < 4095 ? ar : 4095], gg = TONE[ag < 4095 ? ag : 4095], bb = TONE[ab < 4095 ? ab : 4095];
      PFCanvas::setPixel(x, y, imin(255, r + skr), imin(255, gg + sk), imin(255, bb + skb));
      lr = cr; lg = cg; lb = cb;
      cr = nr; cg = ng; cb = nb;
    }
  }
  PFCanvas::present();
}
}  // namespace MagneticZenith
