// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Night Glow
// Author:  patternflow-lab
// Lineage: original, pattern round 371; the night glow of a balloon fiesta; each envelope a pear shape turned on a vertical axis, its panels laid by arcsine so they bunch at the edge, lit by a burner under the mouth whose light is a short attack and a long decay
// Twin:    incoming/pattern-study/patterns/night-glow.js (the JavaScript is the source of truth)
//
// The device's copy of Night Glow, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. setup() builds the tables once: an arcsine, the pear's outline, the
// light up the cloth, the colour wheel, the halo falloffs, a flame ramp, the
// sky and the ridge. It then fills the sky with balloons and runs three
// hundred 20 ms steps. A frame paints the sky and the field into a 24 KB
// buffer from PFMem, then each balloon from far to near: its halo, one add
// per LED in a ring around the cloth, each distance stepped out once for the
// left side and the right; its cloth, where an LED costs one reciprocal
// multiply, one arcsine read, one panel pick and three multiplies; and a few
// LEDs of flame. The copy to the panel skips an LED whose channels are all
// under 20, which the panel shows dark anyway. The balloons step in integers, a few hundred operations. No
// libm call runs, nothing is allocated after setup(), and the statics come to
// about 12.6 KB.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace NightGlow {
const char* NAME = "Night Glow";
const char* const KNOB_LABELS[4] = {"Gores", "Burn", "Fleet", "Hue"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int STEP_US = 20000;
constexpr int NB = 18;
constexpr int RY = 104;

// knobs, opening where the Lab opens them
float goresK = 0.0f;
float burnK = 2.0f;
float fleetK = 0.0f;
float hueK = 0.06f;

int16_t SIN[1024];  // Q14, 1024 steps a turn
int16_t ASQ[257];
int16_t PROF[256], LV[256], CV[256], LE[256];
int16_t HUE[768];
int16_t SKYR[FRAME_H], SKYG[FRAME_H], SKYB[FRAME_H];
int16_t GRR[FRAME_H], GRG[FRAME_H], GRB[FRAME_H];
int16_t RIDGE[FRAME_W];
const int RH[3] = {6, 9, 13};
int16_t HAL[3][14];
int16_t FLM[256 * 3];
const int8_t SEQ[32] = {0, 3, 0, 3, 0, 3, 0, 3, 0, 3, 2, 3, 0, 3, 2, 3, 1, 3, 0, 3, 1, 3, 0, 3, 0, 1, 3, 1, 0, 1, 3, 1};
const int CB[3] = {190, 220, 256};
const int WSH[3] = {1, 2, 4};
const int WAMP[3] = {4, 8, 10};
static uint8_t* FB = nullptr;  // the frame as it is built, from PFMem
int16_t STX[20], STY[20], STB[20], STP[20];
int16_t GLX[24], GLY[24], GLB[24], GLP[24];

int32_t BA[NB], BCLS[NB], BW[NB];
int32_t BX[NB], BY[NB], BVX[NB], BYT[NB], BVT[NB], BDEC[NB];
int32_t BSC[NB];
int32_t BHUE[NB], BOFF1[NB], BOFF2[NB], BPT[NB];
int32_t BPH[NB], BTH[NB], BSPD[NB];
int32_t BG[NB], BHL[NB];
int32_t BBT[NB], BBD[NB], BCH[NB], BAGE[NB];
int32_t BFADE[NB];
int COLR[4], COLG[4], COLB[4];

bool built = false;
int acc = 0;
int age = 0;
int G = 11, dq = 128, k3q = 128, m3 = 256, target = 7, hk = 15, amb = 18, sp = 60, kl = 0, chain = 3000;

uint32_t rs = 1;
inline uint32_t rnd() {
  rs ^= rs << 13;
  rs ^= rs >> 17;
  rs ^= rs << 5;
  return rs;
}
inline int rr(int n) { return (int)((rnd() >> 8) % (uint32_t)n); }

int isqrt(int n) {
  int r = 0, b = 1 << 30;
  while (b > n) b >>= 2;
  while (b) {
    if (n >= r + b) {
      n -= r + b;
      r = (r >> 1) + b;
    } else r >>= 1;
    b >>= 2;
  }
  return r;
}

void build() {
  int t = 0;
  for (int a = 0; a <= 256; a++) {
    while (t < 256 && (SIN[t] >> 6) < a) t++;
    ASQ[a] = (int16_t)t;
  }
  for (int v = 0; v < 256; v++) {
    if (v <= 100) {
      const int d = ((100 - v) * 256) / 100;
      PROF[v] = (int16_t)isqrt(65536 - d * d);
    } else {
      const int tq = ((v - 100) * 256) / 155;
      PROF[v] = (int16_t)(77 + ((179 * (65536 - tq * tq)) >> 16));
    }
    LV[v] = (int16_t)(120 + ((136 * v) >> 8));
    const int c = v < 110 ? 0 : v - 110;
    CV[v] = (int16_t)((c * c * 255) / 21025);
    LE[v] = (int16_t)(256 - ((v * v) >> 9));
    if (v > 231) LE[v] = (int16_t)((LE[v] * (256 - (v - 231) * 8)) >> 8);
  }
  for (int h = 0; h < 256; h++) {
    const int s = h * 6, seg = s >> 8, f = s & 255;
    int r = 0, g = 0, b = 0;
    if (seg == 0) { r = 255; g = f; }
    else if (seg == 1) { r = 255 - f; g = 255; }
    else if (seg == 2) { g = 255; b = f; }
    else if (seg == 3) { g = 255 - f; b = 255; }
    else if (seg == 4) { r = f; b = 255; }
    else { r = 255; b = 255 - f; }
    HUE[h * 3] = (int16_t)r;
    HUE[h * 3 + 1] = (int16_t)g;
    HUE[h * 3 + 2] = (int16_t)b;
  }
  for (int c = 0; c < 3; c++) {
    const int R = RH[c];
    for (int d = 0; d < 14; d++) HAL[c][d] = (int16_t)(d < R ? ((R - d) * (R - d) * 255) / (R * R) : 0);
  }
  for (int k = 0; k < 256; k++) {
    FLM[k * 3] = 255;
    FLM[k * 3 + 1] = (int16_t)(k < 240 ? 240 - k : 0);
    FLM[k * 3 + 2] = (int16_t)(k < 67 ? 200 - 3 * k : 0);
  }
  const int stops[5][4] = {{0, 2, 3, 10}, {50, 4, 6, 18}, {86, 14, 10, 22}, {100, 50, 28, 18}, {104, 92, 50, 22}};
  for (int y = 0; y < FRAME_H; y++) {
    int s = 0;
    while (s < 3 && y > stops[s + 1][0]) s++;
    const int* a = stops[s];
    const int* b = stops[s + 1];
    int f = ((y - a[0]) * 256) / (b[0] - a[0]);
    f = f < 0 ? 0 : f > 256 ? 256 : f;
    SKYR[y] = (int16_t)(a[1] + (((b[1] - a[1]) * f) >> 8));
    SKYG[y] = (int16_t)(a[2] + (((b[2] - a[2]) * f) >> 8));
    SKYB[y] = (int16_t)(a[3] + (((b[3] - a[3]) * f) >> 8));
    const int gy = y - RY;
    const int gf = gy < 0 ? 256 : gy > 16 ? 0 : 256 - gy * 16;
    GRR[y] = (int16_t)(4 + ((40 * gf) >> 8));
    GRG[y] = (int16_t)(3 + ((20 * gf) >> 8));
    GRB[y] = (int16_t)(4 + ((8 * gf) >> 8));
  }
  int pts[9];
  for (int k = 0; k <= 8; k++) pts[k] = 100 + rr(7);
  for (int x = 0; x < FRAME_W; x++) {
    const int k = x >> 3, f = (x & 7) * 32;
    RIDGE[x] = (int16_t)((pts[k] * (256 - f) + pts[k + 1] * f) >> 8);
  }
  for (int i = 0; i < 20; i++) {
    STX[i] = (int16_t)rr(FRAME_W);
    STY[i] = (int16_t)rr(88);
    STB[i] = (int16_t)(40 + rr(70));
    STP[i] = (int16_t)rr(1024);
  }
  for (int i = 0; i < 24; i++) {
    GLX[i] = (int16_t)rr(FRAME_W);
    GLY[i] = (int16_t)(109 + rr(17));
    GLB[i] = (int16_t)(50 + rr(60));
    GLP[i] = (int16_t)rr(1024);
  }
}

void setKnobs(float k1, float k2, float k3, float k4) {
  k1 = k1 < -1.0f ? -1.0f : k1 > 1.0f ? 1.0f : k1;
  k2 = k2 < 0.0f ? 0.0f : k2 > 4.0f ? 4.0f : k2;
  k3 = k3 < -1.0f ? -1.0f : k3 > 1.0f ? 1.0f : k3;
  k4 = k4 < 0.0f ? 0.0f : k4 > 1.0f ? 1.0f : k4;
  G = 3 + PFMath::ifloor((k1 + 1.0f) * 8.0f);
  dq = PFMath::ifloor(k2 * 64.0f);
  k3q = PFMath::ifloor((k3 + 1.0f) * 128.0f);
  hk = PFMath::ifloor(k4 * 256.0f) & 255;
  amb = 40 + ((dq * 110) >> 8);
  if (k3q <= 128) {
    m3 = 400 - ((k3q * 144) >> 7);
    target = 1 + ((k3q * 6) >> 7);
  } else {
    m3 = 256 - (((k3q - 128) * 97) >> 7);
    target = 7 + (((k3q - 128) * 9) >> 7);
  }
}

int freeSlot() {
  for (int i = 0; i < NB; i++)
    if (!BA[i]) return i;
  return -1;
}

void spawn(int i, bool initial) {
  int cls;
  const int r = rr(100);
  if (target <= 2) cls = 2;
  else {
    cls = r < 30 ? 0 : r < 75 ? 1 : 2;
    int n0 = 0, n1 = 0, n2 = 0;
    for (int j = 0; j < NB; j++) {
      if (BA[j] == 1 || BA[j] == 2) {
        if (BCLS[j] == 0) n0++;
        else if (BCLS[j] == 1) n1++;
        else n2++;
      }
    }
    const int d0 = (target * 30 + 50) / 100 - n0, d1 = (target * 45 + 50) / 100 - n1, d2 = (target * 25 + 50) / 100 - n2;
    if ((cls == 0 ? d0 : cls == 1 ? d1 : d2) <= 0) cls = d2 >= d1 && d2 >= d0 ? 2 : d1 >= d0 ? 1 : 0;
  }
  int fill = 0;
  if (!initial && cls < 2) fill = rr(100) < 50 ? 1 : 0;
  BCLS[i] = cls;
  BW[i] = cls == 0 ? 5 + rr(3) : cls == 1 ? 9 + rr(4) : 15 + rr(6);
  BHUE[i] = rr(256);
  BPT[i] = rr(4);
  BOFF1[i] = 22 + (rr(90) >> 1);
  BOFF2[i] = 90 + rr(120);
  BPH[i] = rr(1024);
  BTH[i] = rr(65536);
  {
    const int sg = rr(2) ? 1 : -1;
    const int sm = 12 + rr(40);
    BSPD[i] = sg * sm;
  }
  BG[i] = initial ? rr(30000) : 0;
  BHL[i] = BG[i];
  BBT[i] = 20 + rr(400);
  BBD[i] = 0;
  BCH[i] = 0;
  BAGE[i] = 0;
  BFADE[i] = 255;
  const int mag = cls == 0 ? 2 + rr(3) : cls == 1 ? 3 + rr(4) : 5 + rr(5);
  int dir = rr(2) ? 1 : -1;
  if (!initial) {
    int nl = 0, nr = 0;
    for (int j = 0; j < NB; j++)
      if (BA[j] == 1 || BA[j] == 2) {
        if ((BX[j] >> 8) < 32) nl++;
        else nr++;
      }
    if (nl < nr) dir = 1;
    else if (nr < nl) dir = -1;
  }
  BVX[i] = dir * mag;
  BVT[i] = BVX[i];
  BDEC[i] = 0;
  BYT[i] = (cls == 0 ? 94 + rr(10) : cls == 1 ? 62 + rr(34) : 60 + rr(50)) << 8;
  if (fill) {
    BA[i] = 1;
    BSC[i] = 22000;
    BX[i] = (10 + rr(44)) << 8;
    BY[i] = (RY + 6) << 8;
    {
      const int sg = rr(2) ? 1 : -1;
      const int sm = 1 + rr(2);
      BVX[i] = sg * sm;
    }
    BVT[i] = BVX[i];
    BBT[i] = 5;
  } else {
    BA[i] = 2;
    BSC[i] = 65536;
    BY[i] = BYT[i];
    if (initial) {
      const int wi = (BW[i] * m3) >> 8;
      const int c0 = rr(8);
      int bx = 32, bs = -1000;
      for (int k = 0; k < 8; k++) {
        const int c = 6 + ((c0 + k) & 7) * 7;
        int sc = 99;
        for (int j = 0; j < NB; j++) {
          if (BA[j] != 2) continue;
          const int dj = (BX[j] >> 8) - c;
          const int e = (dj < 0 ? -dj : dj) - ((BW[j] * m3) >> 8) - wi;
          if (e < sc) sc = e;
        }
        if (sc > bs) { bs = sc; bx = c; }
      }
      const int jt = rr(5);
      BX[i] = (bx + jt - 2) * 256;
    }
    else {
      const int wm = ((BW[i] * m3) >> 8) + 3;
      BX[i] = dir > 0 ? -(wm * 256) : (FRAME_W + wm) * 256;
    }
  }
}

void step() {
  age++;
  const int wind = (SIN[((uint32_t)((uint32_t)age * 7u) >> 6) & 1023u] + SIN[((uint32_t)((uint32_t)age * 11u) >> 6) & 1023u]) >> 1;
  int nact = 0;
  for (int i = 0; i < NB; i++) {
    const int a = BA[i];
    if (!a) continue;
    BAGE[i]++;
    if (BBD[i] > 0) {
      BBD[i]--;
      BG[i] += (65535 - BG[i]) >> 3;
    } else {
      BG[i] -= BG[i] >> 5;
      BBT[i]--;
      if (BBT[i] <= 0) {
        BBD[i] = 18 + rr(40) + (dq >> 3) + (BCH[i] ? 30 : 0);
        BCH[i] = 0;
        const int base = 230400 / (64 + 2 * dq);
        BBT[i] = (base >> 1) + rr(base);
        if (rr(100) < 25) BBT[i] = 25 + rr(25);
      }
    }
    if (a == 1 && BBT[i] > 60) BBT[i] = 20 + rr(40);
    BHL[i] += (BG[i] - BHL[i]) >> 7;
    BTH[i] = (BTH[i] + BSPD[i]) & 65535;
    const int cls = BCLS[i];
    BX[i] += BVX[i] + ((wind * WSH[cls]) >> 14);
    if (a == 1) {
      BSC[i] += 65;
      if (BSC[i] >= 65536) {
        BSC[i] = 65536;
        BA[i] = 2;
      }
    } else if (a == 2) {
      const int bob = (SIN[(((age * 3) >> 4) + BPH[i]) & 1023] * 768) >> 14;
      const int wander = (SIN[((((age * 5) >> 6) + BPH[i] * 3) & 1023)] * WAMP[cls]) >> 6;
      const int tgt = BYT[i] + bob + wander - ((BHL[i] * 1024) >> 16);
      int dy = (tgt - BY[i]) >> 6;
      dy = dy > 8 ? 8 : dy < -8 ? -8 : dy;
      BY[i] += dy;
    } else {
      BY[i] -= 6;
      BFADE[i] -= 4;
      if (BFADE[i] <= 0) {
        BA[i] = 0;
        continue;
      }
    }
    if ((age & 15) == 0) {
      if (BVX[i] < BVT[i]) BVX[i]++;
      else if (BVX[i] > BVT[i]) BVX[i]--;
    }
    const int x = BX[i] >> 8;
    if (!BDEC[i]) {
      if ((x < 0 && BVT[i] < 0) || (x > FRAME_W - 1 && BVT[i] > 0)) {
        BDEC[i] = 1;
        if (rr(100) < 70) BVT[i] = -BVT[i];
      }
    } else if (x > 8 && x < FRAME_W - 9) BDEC[i] = 0;
    const int wm = ((BW[i] * m3) >> 8) + 4;
    if ((x < -wm && BVX[i] < 0) || (x > FRAME_W + wm && BVX[i] > 0)) {
      BA[i] = 0;
      continue;
    }
    if (BA[i] != 3) nact++;
  }
  chain--;
  if (chain <= 0) {
    if (dq >= 24) {
      const int d = rr(4);
      for (int i = 0; i < NB; i++) {
        if (BA[i] != 1 && BA[i] != 2) continue;
        const int x = BX[i] >> 8, y = BY[i] >> 8;
        const int px = x < 0 ? 0 : x > 63 ? 63 : x;
        const int py = (y < 0 ? 0 : y > 127 ? 127 : y) >> 1;
        const int proj = d == 0 ? px : d == 1 ? 63 - px : d == 2 ? py : 63 - py;
        BBT[i] = 1 + proj * 3;
        BBD[i] = 0;
        BCH[i] = 1;
      }
    }
    chain = ((3000 + rr(1200)) * 128) / (dq + 32);
  }
  if (nact < target) {
    sp--;
    if (sp <= 0) {
      const int f = freeSlot();
      if (f >= 0) spawn(f, false);
      sp = 120 + rr(300);
    }
  } else if (nact > target) {
    kl--;
    if (kl <= 0) {
      int best = -1, bs = 1 << 30;
      for (int i = 0; i < NB; i++) {
        if (BA[i] != 2) continue;
        const int sc = BCLS[i] * 100000 - BAGE[i];
        if (sc < bs) {
          bs = sc;
          best = i;
        }
      }
      if (best >= 0) BA[best] = 3;
      kl = 60;
    }
  }
}

void setup() {
  for (int i = 0; i < 512; i++) {
    const int64_t v = (int64_t)i * (512 - i);
    const int q = (int)((v * 262144) / (1310720 - 4 * v));
    SIN[i] = (int16_t)q;
    SIN[i + 512] = (int16_t)(-q);
  }
  if (!FB) FB = (uint8_t*)PFMem::alloc(FRAME_W * FRAME_H * 3);
  if (!FB) return;
  built = false;
  acc = 0;
  age = 0;
  G = 11;
  dq = 128;
  k3q = 128;
  m3 = 256;
  target = 7;
  hk = 15;
  amb = 18;
  sp = 60;
  kl = 0;
  chain = 3000;
  const uint32_t seed = esp_random();
  rs = seed | 1u;
  build();
  setKnobs(0.0f, 2.0f, 0.0f, 0.06f);
  for (int i = 0; i < NB; i++) BA[i] = 0;
  for (int i = 0; i < target; i++) spawn(i, true);
  built = true;
  for (int i = 0; i < 300; i++) step();
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &goresK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &burnK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &fleetK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &hueK, 0.0f, 1.0f, 1.0f / 48.0f);
  if (!built || !FB) return;
  setKnobs(goresK, burnK, fleetK, hueK);
  const uint32_t us = (uint32_t)(dt * 1000000.0f + 0.5f);
  acc += (int)us;
  if (acc > 8 * STEP_US) acc = 8 * STEP_US;
  while (acc >= STEP_US) {
    step();
    acc -= STEP_US;
  }
}

inline void addPx(int x, int y, int r, int g, int b) {
  uint8_t* p = FB + (y * FRAME_W + x) * 3;
  int v = p[0] + r;
  p[0] = (uint8_t)(v > 255 ? 255 : v);
  v = p[1] + g;
  p[1] = (uint8_t)(v > 255 ? 255 : v);
  v = p[2] + b;
  p[2] = (uint8_t)(v > 255 ? 255 : v);
}

void drawBalloon(int i) {
  const int cls = BCLS[i];
  const int gl = BG[i] >> 8;
  const int fade = BFADE[i];
  const int bsf = (CB[cls] * fade) >> 8;
  const int Wb = (BW[i] * m3 * (BSC[i] >> 8)) >> 16;
  if (Wb < 2) return;
  const int Hh = (Wb * (240 + G * 7)) >> 7;
  const int cx = (BX[i] + 128) >> 8;
  const int ym = (BY[i] + 128) >> 8;
  const int top = ym - Hh;
  const int hd = ((age * (64 + (BPH[i] & 63))) >> 10) * (BSPD[i] < 0 ? -1 : 1);
  const int h0 = (BHUE[i] + hk + hd) & 255;
  const int h1 = (h0 + BOFF1[i]) & 255, h2 = (h0 + ((BOFF2[i] - 90) >> 3) - 6) & 255;
  COLR[0] = HUE[h0 * 3]; COLG[0] = HUE[h0 * 3 + 1]; COLB[0] = HUE[h0 * 3 + 2];
  COLR[1] = HUE[h1 * 3]; COLG[1] = HUE[h1 * 3 + 1]; COLB[1] = HUE[h1 * 3 + 2];
  COLR[2] = 255; COLG[2] = 214; COLB[2] = 150;
  COLR[3] = (HUE[h2 * 3] * 82) >> 8; COLG[3] = (HUE[h2 * 3 + 1] * 82) >> 8; COLB[3] = (HUE[h2 * 3 + 2] * 82) >> 8;
  const int br = 256 + ((SIN[(((age * (14 + (BHUE[i] & 15))) >> 6) + BPH[i] * 5) & 1023] * 80) >> 14);
  {
    const int R = RH[cls];
    const int ha = ((((amb * br * 5) >> 11) + (gl >> 1)) * bsf) >> 8;
    const int ar = (COLR[0] + COLR[1] + 255) / 3, ag = (COLG[0] + COLG[1] + 190) / 3, ab = (COLB[0] + COLB[1] + 120) / 3;
    const int hr = (ar * ha) >> 8, hg = (ag * ha) >> 8, hb = (ab * ha) >> 8;
    const int16_t* hal = HAL[cls];
    const int y0 = top - R < 0 ? 0 : top - R, y1 = ym + R > FRAME_H - 1 ? FRAME_H - 1 : ym + R;
    const int wEnd = (PROF[255] * Wb) >> 8;
    for (int y = y0; y <= y1; y++) {
      int wy, dyy;
      if (y < top) { wy = 0; dyy = top - y; }
      else if (y > ym) { wy = wEnd; dyy = y - ym; }
      else { wy = (PROF[((y - top) * 255) / Hh] * Wb) >> 8; dyy = 0; }
      if (dyy >= R) continue;
      const int dh = dyy >> 1;
      const int dxm = dyy + dh < R ? R - 1 - dh : 2 * (R - 1 - dyy) + 1;
      if (dyy > 0) {
        const int a = hal[dyy];
        const int pr = (hr * a) >> 8, pg = (hg * a) >> 8, pb = (hb * a) >> 8;
        const int xs = cx - wy < 0 ? 0 : cx - wy, xe = cx + wy > FRAME_W - 1 ? FRAME_W - 1 : cx + wy;
        for (int x = xs; x <= xe; x++) addPx(x, y, pr, pg, pb);
      }
      for (int dx = 1; dx <= dxm; dx++) {
        const int a = hal[dx > dyy ? dx + dh : dyy + (dx >> 1)];
        const int pr = (hr * a) >> 8, pg = (hg * a) >> 8, pb = (hb * a) >> 8;
        const int xl = cx - wy - dx, xr = cx + wy + dx;
        if (xl >= 0 && xl < FRAME_W) addPx(xl, y, pr, pg, pb);
        if (xr >= 0 && xr < FRAME_W) addPx(xr, y, pr, pg, pb);
      }
    }
  }
  const int gcap = ((Wb * 3) >> 2) + 3;
  const int Gb = G > gcap ? gcap : G;
  const int pt = BPT[i] * 8, th = BTH[i] >> 6, ambc = ((amb + (amb >> 1) + (amb >> 2)) * br) >> 8;
  const int ya = top < 0 ? 0 : top, yb = ym > FRAME_H - 1 ? FRAME_H - 1 : ym;
  for (int y = ya; y <= yb; y++) {
    const int v = ((y - top) * 255) / Hh;
    int wy = (PROF[v] * Wb) >> 8;
    if (wy < 1) wy = 1;
    const int iw = 65536 / wy;
    const int lrow = ((ambc + ((gl * LV[v]) >> 8)) * bsf) >> 8;
    const int crow = ((((gl * gl) >> 8) * CV[v]) >> 8) * bsf >> 8;
    const int xa = cx - wy < 0 ? 0 : cx - wy, xb = cx + wy > FRAME_W - 1 ? FRAME_W - 1 : cx + wy;
    uint8_t* row = FB + y * FRAME_W * 3;
    for (int x = xa; x <= xb; x++) {
      const int u = ((x - cx) * iw) >> 8;
      int au = u < 0 ? -u : u;
      if (au > 255) au = 255;
      const int phi = u < 0 ? -ASQ[au] : ASQ[au];
      const int tt = ((phi + th) & 1023) * Gb;
      const int idx = tt >> 10;
      int fq = tt & 1023;
      if (fq > 512) fq = 1024 - fq;
      const int seam = fq < 128 ? 256 - (((128 - fq) * 3) >> 1) : 256;
      const int slot = SEQ[pt + (idx & 7)];
      const int lum = (((lrow * LE[au]) >> 8) * seam) >> 8;
      const int core = (crow * (256 - au)) >> 8;
      const int r = ((COLR[slot] * lum) >> 8) + ((core * 255) >> 8);
      const int g = ((COLG[slot] * lum) >> 8) + ((core * 200) >> 8);
      const int b = ((COLB[slot] * lum) >> 8) + ((core * 120) >> 8);
      uint8_t* p = row + x * 3;
      p[0] = (uint8_t)(r > 255 ? 255 : r);
      p[1] = (uint8_t)(g > 255 ? 255 : g);
      p[2] = (uint8_t)(b > 255 ? 255 : b);
    }
  }
  if (gl > 20) {
    const int fh = 2 + ((Wb * gl) >> 9);
    const int fw = 1 + (Wb >> 3);
    const int fr = (SIN[(age * 53 + BPH[i]) & 1023] * 2) >> 14;
    for (int k = 0; k < fh; k++) {
      const int y = ym + 1 + k;
      if (y >= FRAME_H) break;
      const int t8 = (k * 255) / fh;
      const int hw = (fw * (256 - t8)) >> 8;
      const int sway = (fr * k) >> 3;
      const int inten = ((255 - t8) * gl >> 8) * fade >> 8;
      for (int dx = -hw; dx <= hw; dx++) {
        const int x = cx + dx + sway;
        if (x < 0 || x >= FRAME_W) continue;
        const int e = dx < 0 ? -dx : dx;
        const int ii = hw == 0 ? inten : (inten * (hw + 1 - e)) / (hw + 1);
        addPx(x, y, (FLM[t8 * 3] * ii) >> 8, (FLM[t8 * 3 + 1] * ii) >> 8, (FLM[t8 * 3 + 2] * ii) >> 8);
      }
    }
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!built || !FB) {
    PFCanvas::present();
    return;
  }
  for (int y = 0; y < FRAME_H; y++) {
    uint8_t* row = FB + y * FRAME_W * 3;
    const uint32_t sr = (uint32_t)SKYR[y], sg = (uint32_t)SKYG[y], sb = (uint32_t)SKYB[y];
    if (y < 100 || y >= 107) {
      // above the ridge or well below it the whole row is one colour: four LEDs are three words
      const uint32_t cr = y < 100 ? sr : (uint32_t)GRR[y], cg = y < 100 ? sg : (uint32_t)GRG[y], cb = y < 100 ? sb : (uint32_t)GRB[y];
      const uint32_t w0 = cr | (cg << 8) | (cb << 16) | (cr << 24);
      const uint32_t w1 = cg | (cb << 8) | (cr << 16) | (cg << 24);
      const uint32_t w2 = cb | (cr << 8) | (cg << 16) | (cb << 24);
      uint32_t* r32 = (uint32_t*)row;
      for (int k = 0; k < FRAME_W / 4; k++) {
        r32[0] = w0;
        r32[1] = w1;
        r32[2] = w2;
        r32 += 3;
      }
      continue;
    }
    const uint8_t gr = (uint8_t)GRR[y], gg = (uint8_t)GRG[y], gb = (uint8_t)GRB[y];
    for (int x = 0; x < FRAME_W; x++) {
      uint8_t* p = row + x * 3;
      if (y >= RIDGE[x]) {
        p[0] = gr;
        p[1] = gg;
        p[2] = gb;
      } else {
        p[0] = (uint8_t)sr;
        p[1] = (uint8_t)sg;
        p[2] = (uint8_t)sb;
      }
    }
  }
  const int a8 = age;
  for (int i = 0; i < 20; i++) {
    const int b = (STB[i] * (192 + ((SIN[((a8 * 3 >> 1) + STP[i]) & 1023] * 64) >> 14))) >> 8;
    addPx(STX[i], STY[i], b >> 1, b >> 1, b);
    if (STX[i] + 1 < FRAME_W) addPx(STX[i] + 1, STY[i], b >> 2, b >> 2, b >> 1);
  }
  for (int i = 0; i < 24; i++) {
    const int b = (GLB[i] * (200 + ((SIN[((a8 * 7 >> 1) + GLP[i]) & 1023] * 56) >> 14))) >> 8;
    addPx(GLX[i], GLY[i], b, (b * 150) >> 8, (b * 60) >> 8);
    if (GLX[i] + 1 < FRAME_W) addPx(GLX[i] + 1, GLY[i], (b * 180) >> 8, (b * 90) >> 8, (b * 30) >> 8);
  }
  for (int c = 0; c < 3; c++)
    for (int i = 0; i < NB; i++)
      if (BA[i] && BCLS[i] == c) drawBalloon(i);
  for (int y = 0; y < FRAME_H; y++) {
    const uint8_t* row = FB + y * FRAME_W * 3;
    for (int x = 0; x < FRAME_W; x++) {
      const uint8_t* p = row + x * 3;
      if (p[0] > 19 || p[1] > 19 || p[2] > 19) PFCanvas::setPixel(x, y, p[0], p[1], p[2]);
    }
  }
  PFCanvas::present();
}
}  // namespace NightGlow
