// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Magnetic Zenith
// Author:  patternflow-lab
// Lineage: auroral rays follow the geomagnetic field, so the vanishing point of the rays is the magnetic zenith and the corona forms when it is overhead (Carl Størmer, The Polar Aurora, 1955; years from memory); the ray-sheet projection and the drawing original, pattern round 352
// Twin:    incoming/pattern-study/patterns/magnetic-zenith.js (the JavaScript is the source of truth)
//
// The device's copy of Magnetic Zenith, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
//
// Cost. To be measured.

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
constexpr int NV = 9;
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

static const int UK[NV] = {0, 6, 16, 32, 56, 88, 130, 190, 256};
static const int PROQ[NV][3] = {{140, 90, 140}, {130, 255, 150}, {70, 235, 110}, {40, 185, 90}, {28, 135, 76}, {20, 86, 60}, {14, 50, 46}, {8, 18, 26}, {0, 0, 0}};
static const int PROR[NV][3] = {{0, 0, 0}, {0, 0, 0}, {0, 0, 0}, {20, 0, 0}, {50, -20, 0}, {90, -30, 0}, {120, -30, 0}, {100, -16, 0}, {0, 0, 0}};
static const int PHIK[5] = {250, 340, 470, 640, 1024};
static const int RADK[5] = {3200, 2700, 2200, 1300, 600};
static const int THMK[5] = {200, 480, 700, 1250, 2025};

// ---------------------------------------------------------------- state
bool inited = false;
int gq = 128, sq = 128, cq = 128, fq = 15;
uint32_t cF1 = 0x1a000000u, cF2 = 0x6c000000u, cF3 = 0xb4000000u, cB1 = 0x20000000u, cB2 = 0x81000000u, cB3 = 0xd2000000u;
uint32_t cD1 = 0x55000000u, cD2 = 0x0c000000u, cPl = 0x38000000u, cG = 0x77000000u, cL = 0x42000000u;
int bwait = 14000000, bage = -1;
int16_t sx[NS], sy[NS], sz[NS];
uint32_t sph[NS];
uint8_t sbr[NS];
uint16_t* acc = nullptr;  // the light of the frame being built, from PFMem

int ZS[NV], ZC[NV], ZK[NV], PRO[NV * 3];
int vu[NV], vv[NV], vok[NV], vr[NV], vg[NV], vb[NV];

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
  fq = PFMath::ifloor(folds * 256.0f + 0.5f);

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
static void seg(int au, int av, int ar, int ag, int ab, int bu, int bv, int br, int bg, int bb, int dz) {
  const int du = bu - au, dv = bv - av;
  const int adu = iabs(du), adv = iabs(dv);
  const int major = adu > adv ? adu : adv;
  const int n = (major + 255) >> 8;
  if (n == 0 || n > 700) return;
  if ((au < -512 && bu < -512) || (au > 16896 && bu > 16896) || (av < -512 && bv < -512) || (av > 33280 && bv > 33280)) return;
  int wt = (dz * 256) / (n * 40);
  if (wt > 700) wt = 700;
  const int su = (du * 256) / n, sv = (dv * 256) / n;
  const int sr = ((br - ar) * 256) / n, sg = ((bg - ag) * 256) / n, sb = ((bb - ab) * 256) / n;
  int pu = au * 256 + (su >> 1), pv = av * 256 + (sv >> 1);
  int cr = ar * 256 + (sr >> 1), cg = ag * 256 + (sg >> 1), cb = ab * 256 + (sb >> 1);
  const bool vert = adv >= adu;
  for (int j = 0; j < n; j++) {
    const int qu = pu >> 8, qv = pv >> 8;
    int x, y, fx;
    if (vert) {
      y = qv >> 8;
      const int m = qu - 128;
      x = m >> 8;
      fx = m & 255;
    } else {
      x = qu >> 8;
      const int m = qv - 128;
      y = m >> 8;
      fx = m & 255;
    }
    const int r = ((cr >> 8) * wt) >> 8, g = ((cg >> 8) * wt) >> 8, b = ((cb >> 8) * wt) >> 8;
    if (vert) {
      if (y >= 0 && y < H) {
        if (x >= 0 && x < W) {
          const int p = (y * W + x) * 3, w = 256 - fx;
          acc[p] += (uint16_t)((r * w) >> 8);
          acc[p + 1] += (uint16_t)((g * w) >> 8);
          acc[p + 2] += (uint16_t)((b * w) >> 8);
        }
        if (x + 1 >= 0 && x + 1 < W) {
          const int p = (y * W + x + 1) * 3;
          acc[p] += (uint16_t)((r * fx) >> 8);
          acc[p + 1] += (uint16_t)((g * fx) >> 8);
          acc[p + 2] += (uint16_t)((b * fx) >> 8);
        }
      }
    } else if (x >= 0 && x < W) {
      if (y >= 0 && y < H) {
        const int p = (y * W + x) * 3, w = 256 - fx;
        acc[p] += (uint16_t)((r * w) >> 8);
        acc[p + 1] += (uint16_t)((g * w) >> 8);
        acc[p + 2] += (uint16_t)((b * w) >> 8);
      }
      if (y + 1 >= 0 && y + 1 < H) {
        const int p = ((y + 1) * W + x) * 3;
        acc[p] += (uint16_t)((r * fx) >> 8);
        acc[p + 1] += (uint16_t)((g * fx) >> 8);
        acc[p + 2] += (uint16_t)((b * fx) >> 8);
      }
    }
    pu += su;
    pv += sv;
    cr += sr;
    cg += sg;
    cb += sb;
  }
}

static int kf(const int* t, int g) { return g >= 256 ? t[4] : t[g >> 6] + (((t[(g >> 6) + 1] - t[g >> 6]) * (g & 63)) >> 6); }

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!inited || !acc) {
    PFCanvas::present();
    return;
  }
  memset(acc, 0, W * H * 3 * 2);
  const int g = gq, s = sq, ce = cq, fo = fq;

  // ---- the camera and the ring the curtain stands on
  const int phi = kf(PHIK, g);
  const int sP = SIN[phi & 4095], cP = SIN[(phi + 1024) & 4095];
  const int R0 = kf(RADK, g);
  const int thm = kf(THMK, g);
  const int nray = 130 + ((158 * (g < 128 ? g : 128)) >> 7);
  const int zt = 2200 + ((ce * 3600) >> 8);
  for (int k = 0; k < NV; k++) {
    const int z = Z0 + (((zt - Z0) * UK[k]) >> 8);
    ZK[k] = z;
    ZS[k] = (z * sP) >> 14;
    ZC[k] = (z * cP) >> 14;
    const int red = clampi((ce - 150) * 2 + (s >> 3), 0, 256);
    for (int c = 0; c < 3; c++) PRO[k * 3 + c] = clampi(PROQ[k][c] + ((PROR[k][c] * red) >> 8), 0, 255);
  }
  // the folds
  const int burst = bage >= 0 ? BE[imin(255, bage / 43000)] : 0;
  const int famp = 28 + ((fo * 70) >> 8) + ((s * 30) >> 8) + ((burst * 30) >> 8);
  const int lq = 330 + ((fo * 560) >> 8);
  const int ph1 = (int)(cF1 >> 20), ph2 = (int)(cF2 >> 20), ph3 = (int)(cF3 >> 20);
  const int a1 = famp, a2 = (famp * 150) >> 8, a3 = (famp * 90) >> 8;

  // ---- how bright each ray is
  const int c1 = (NR >> 1) + ((SIN[(cB1 >> 20) & 4095u] * 100) >> 14);
  const int c2 = (NR >> 1) + ((SIN[(cB2 >> 20) & 4095u] * 110) >> 14);
  const int c3 = (NR >> 1) + ((SIN[(cB3 >> 20) & 4095u] * 90) >> 14);
  const int o1 = (int)(cD1 >> 17), o2 = (int)(cD2 >> 17);
  const int pp = (int)(cPl >> 20);
  const int fl = (int)(cL >> 20);
  const int fa = 40 + ((s * 90) >> 8);
  const int gain = 260 + ((s * 200) >> 8) + ((burst * 150) >> 8);
  const int surgeC = bage >= 0 ? (int)(((int64_t)bage * NR) / 5000000) : -999;

  for (int n = 0; n < nray; n++) {
    const int i = (n * (NR - 1)) / (nray - 1);
    const int th = -thm + (2 * thm * n) / (nray - 1);
    const int sT = SIN[th & 4095], cT = SIN[(th + 1024) & 4095];
    const int arg = (((R0 * th) >> 6) * lq) >> 10;
    const int fr = (a1 * SIN[(arg + ph1) & 4095] + a2 * SIN[(arg * 2 + ph2) & 4095]) >> 14;
    const int tg = (a3 * SIN[(((arg * 3) >> 1) + ph3) & 4095]) >> 14;
    const int rr = R0 + ((R0 * fr) >> 8);
    const int tx = (R0 * tg) >> 8;
    const int X = ((rr * sT) >> 14) + ((tx * cT) >> 14);
    const int Y = ((rr * cT) >> 14) - ((tx * sT) >> 14);
    const int a = (Y * cP) >> 14, b = (Y * sP) >> 14;
    const int fx = FQ * 256 * X;
    int any = 0;
    for (int k = 0; k < NV; k++) {
      const int cf = a + ZS[k];
      if (cf < 240) {
        vok[k] = 0;
        continue;
      }
      vok[k] = 1;
      any++;
      vu[k] = 8192 + fx / cf;
      vv[k] = 16384 - (FQ * 256 * (ZC[k] - b)) / cf;
    }
    if (any < 2) continue;

    // brightness of this ray
    int env = 100 + ((BUMP[clampi((iabs(i - c1) * 256) / 44, 0, 255)] * 130) >> 8) + ((BUMP[clampi((iabs(i - c2) * 256) / 60, 0, 255)] * 110) >> 8) + ((BUMP[clampi((iabs(i - c3) * 256) / 34, 0, 255)] * 90) >> 8);
    if (surgeC > -999) env += (BUMP[clampi((iabs(i - surgeC) * 256) / 26, 0, 255)] * burst) >> 8;
    const int sa = vn(VN1, i * 64 + o1), sb = vn(VN2, i * 170 + o2);
    const int stri = 30 + (((sa * 3 + sb) * 225) >> 10);
    const int pulse = 200 + ((SIN[(pp + i * 23) & 4095] * (30 + ((s * 90) >> 8))) >> 14);
    const int amp = (((env * stri) >> 8) * ((pulse * gain) >> 8)) >> 8;
    for (int k = 0; k < NV; k++) {
      const int m = k == 0 ? 256 : 256 + ((SIN[(fl + i * 29 - k * 290) & 4095] * fa) >> 14);
      const int am = (amp * m) >> 8;
      vr[k] = (am * PRO[k * 3]) >> 8;
      vg[k] = (am * PRO[k * 3 + 1]) >> 8;
      vb[k] = (am * PRO[k * 3 + 2]) >> 8;
    }
    for (int k = 0; k < NV - 1; k++) {
      if (!vok[k] || !vok[k + 1]) continue;
      seg(vu[k], vv[k], vr[k], vg[k], vb[k], vu[k + 1], vv[k + 1], vr[k + 1], vg[k + 1], vb[k + 1], ZK[k + 1] - ZK[k]);
    }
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
      const int p = (y1 * W + x1) * 3, aa = (br * w) >> 8;
      acc[p] += (uint16_t)aa;
      acc[p + 1] += (uint16_t)aa;
      acc[p + 2] += (uint16_t)(aa + (aa >> 2));
    }
  }

  // ---- the sky, and what shows: one pass of 1-2-1 across
  for (int y = 0, p = 0; y < FRAME_H; y++) {
    const int sk = 3 + (y >> 5);
    for (int x = 0; x < FRAME_W; x++, p += 3) {
      const int l = x > 0 ? p - 3 : p, r2 = x < W - 1 ? p + 3 : p;
      const int ar = ((int)acc[l] + 2 * (int)acc[p] + (int)acc[r2]) >> 2, ag = ((int)acc[l + 1] + 2 * (int)acc[p + 1] + (int)acc[r2 + 1]) >> 2, ab = ((int)acc[l + 2] + 2 * (int)acc[p + 2] + (int)acc[r2 + 2]) >> 2;
      const int r = TONE[imin(4095, ar)], gg = TONE[imin(4095, ag)], bb = TONE[imin(4095, ab)];
      PFCanvas::setPixel(x, y, imin(255, r + (sk >> 1)), imin(255, gg + sk), imin(255, bb + sk * 3));
    }
  }
  PFCanvas::present();
}
}  // namespace MagneticZenith
