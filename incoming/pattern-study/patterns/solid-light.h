// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Solid Light
// Author:  patternflow-lab
// Lineage: solid-light film installations (Anthony McCall, 1973, year from memory); a thin sheet seen through haze is brightest where the view runs along it, so each cone is one table indexed by the slope of the view ray from its apex; the drawing original, pattern round 375
// Twin:    incoming/pattern-study/patterns/solid-light.js (the JavaScript is the source of truth)
//
// The device's copy of Solid Light, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. setup() builds the sine, sqrt, glow and tone tables, a 4 KB haze tile
// and a 24 KB picture from PFMem, and runs the dust and the heads for three
// seconds, all integers. A frame rebuilds, for each of the two cones, the
// tables that follow its drawn arc (257 entries a sheet), one entry per
// row for the slope of the view ray, one per column and row for the circle,
// and the tables that follow the camera and the slope only when either has
// moved. Then each LED reads a slope index with one multiply, two sheet
// entries, a few small tables and a palette entry for each cone, and an LED
// near a circle reads its angle. No libm call runs, nothing is allocated
// after setup(), and the statics come to about 21 KB. The clocks are 32-bit
// integers that wrap by themselves and the heads and the dust step in fixed
// 8 ms steps.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace SolidLight {
const char* NAME = "Solid Light";
const char* const KNOB_LABELS[4] = {"Arc", "Look", "Haze", "Tint"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int NC = 2;
constexpr int NM = 96;
constexpr int STEP_US = 8000;
constexpr int REFX = 512;
constexpr int REFY = 2016;
constexpr int EPSQ = 5200;
static const int CHQ[NC] = {104 * 16, 76 * 16};
static const int WX[NC] = {0, 15 * 16};
static const int WY[NC] = {0, -6 * 16};
static const int WZ[NC] = {0, -10 * 16};
static const int RHO0[NC] = {1040, 850};

// knobs, opening where the Lab opens them
float arcK = 0.0f;
float lookK = 2.0f;
float hazeK = 0.0f;
float tintK = 0.06f;

int16_t SIN[1024];  // Q14, 1024 steps a turn
int32_t SQ[257];
uint8_t HALOT[96];
uint8_t FS[64];
uint8_t RINGP[64];
uint8_t TONE[1024];
uint8_t MOTEP[16];
uint16_t GLT[1024];
uint8_t HG[256];
uint8_t PULSET[16];
uint8_t PAL[NC * 768];

int32_t GF[NC * 257];
int32_t GB[NC * 257];
uint16_t PF[NC * 257];
uint16_t PB[NC * 257];
int16_t WF[NC * 257];
int16_t WB[NC * 257];
int16_t CF[NC * 257];
int16_t CB[NC * 257];
int16_t RGF[NC * 256];
uint8_t ARCP[NC * 256];
int32_t SILW[NC * 2];
int32_t SILA[NC * 2];
int32_t GSIL[NC];
int32_t UMt[NC];
int32_t CK[NC] = {-1, -1};

int32_t AXq[NC], AYq[NC], CYq[NC], RXq[NC], RYq[NC], FBc[NC], KH[NC], HQ[NC], GAIN[NC];
int16_t YQt[NC * FRAME_H];
uint8_t ACT[NC * FRAME_H];
int32_t ROWI[NC * FRAME_W];
int16_t RLO[FRAME_H];  // first and last column written in each row of FB
int16_t RHI[FRAME_H];
int32_t GBMIN[NC];
int32_t KRt[NC * FRAME_H];
int16_t UMYt[NC * FRAME_H];
uint8_t SFt[NC * FRAME_H];
int32_t RY2t[NC * FRAME_H];
int32_t CX2t[NC * FRAME_W];

static uint8_t* TEXC = nullptr;  // 64 by 64 smooth noise tile for the haze, from PFMem
static uint8_t* FB = nullptr;    // what the panel gets every frame, from PFMem
static int32_t* MX = nullptr;    // Q8 LEDs in the room, from PFMem
static int32_t* MY = nullptr;
static int32_t* MZ = nullptr;
static int32_t* MV = nullptr;
static int32_t* MPH = nullptr;
static int32_t* MGX = nullptr;
static int32_t* MGY = nullptr;
static int32_t* MGI = nullptr;

bool built = false;
uint32_t tr = 0u, tms = 0u, hs = 0u;
int acc = 0;
int arc = 128, look = 128, haze = 128, tint = 15;
int palTint = -1, palKey = -1;
int hdr[NC];
int camE = 100;
uint32_t head[NC];
int32_t spd[NC];
int32_t len[NC];
int32_t rho[NC];
int32_t dxs[NC];
int ev = 0, evc = 20000, evd = 1, ec = 0, evn = 0, sg = 0, pp = 0, pa = 0, fa = 0;

static uint32_t rs = 1u;
static inline uint32_t rnd() {
  rs ^= rs << 13;
  rs ^= rs >> 17;
  rs ^= rs << 5;
  return rs;
}

static int isqrt(int n) {
  int r = 0;
  int b = 1 << 30;
  while (b > n) b >>= 2;
  while (b) {
    if (n >= r + b) {
      n -= r + b;
      r = (r >> 1) + b;
    } else {
      r >>= 1;
    }
    b >>= 2;
  }
  return r;
}

static int atanq(int t) {
  const int u = (2097152 + 178 * (4096 - t)) >> 4;
  return (t * u) >> 20;
}

static int iang(int yv, int xv) {
  const int ax = xv < 0 ? -xv : xv;
  const int ay = yv < 0 ? -yv : yv;
  if (ax == 0 && ay == 0) return 0;
  int a;
  if (ay <= ax) a = atanq((ay * 4096) / ax);
  else a = 1024 - atanq((ax * 4096) / ay);
  if (xv < 0) a = 2048 - a;
  if (yv < 0) a = 4096 - a;
  return a & 4095;
}

static inline int lerpi(int a, int b, int t) { return a + (((b - a) * t) >> 8); }

static void hsv(int h, int s, int v, int* o) {
  const int sec = (h >> 8) % 6;
  const int f = h & 255;
  const int p = (v * (255 - s)) >> 8;
  const int q = (v * (255 - ((s * f) >> 8))) >> 8;
  const int t = (v * (255 - ((s * (255 - f)) >> 8))) >> 8;
  if (sec == 0) { o[0] = v; o[1] = t; o[2] = p; }
  else if (sec == 1) { o[0] = q; o[1] = v; o[2] = p; }
  else if (sec == 2) { o[0] = p; o[1] = v; o[2] = t; }
  else if (sec == 3) { o[0] = p; o[1] = q; o[2] = v; }
  else if (sec == 4) { o[0] = t; o[1] = p; o[2] = v; }
  else { o[0] = v; o[1] = p; o[2] = q; }
}

static int hsh(uint32_t k, int id, uint32_t seed) {
  uint32_t h = (k ^ ((uint32_t)(id + 1) * 0x9e3779b1u) ^ seed) * 0x85ebca6bu;
  h ^= h >> 15;
  h *= 0xc2b2ae35u;
  h ^= h >> 13;
  return (int)(h & 255u);
}

static int wander(uint32_t t, int id, uint32_t seg, uint32_t seed) {
  const uint32_t k = t / seg;
  const int f = (int)(((t - k * seg) * 256u) / seg);
  const int a = hsh(k, id, seed), b = hsh(k + 1u, id, seed);
  const int sm = (f * f * (768 - 2 * f)) >> 16;
  return a + (((b - a) * sm) >> 8);
}

static void build(uint32_t seed) {
  rs = seed | 1u;
  for (int i = 0; i < 8; i++) rnd();
  for (int i = 0; i <= 256; i++) {
    const int t14 = (i - 128) * 128;
    SQ[i] = isqrt(268435456 - t14 * t14);
  }
  for (int k = 0; k < 96; k++) {
    const int d = k * 4 - 144;
    const int ww = d < 0 ? 576 : 256;
    HALOT[k] = (uint8_t)((255 * ww) / (ww + d * d));
  }
  for (int i = 0; i < 64; i++) {
    const int s1000 = (i * 1000) / 64 + 8;
    const int v = (256 * 350) / (350 + s1000);
    FS[i] = (uint8_t)(v > 255 ? 255 : v);
  }
  for (int i = 0; i < 64; i++) {
    const int core = (255 * 49) / (49 + i * i);
    const int glow = (70 * 676) / (676 + i * i);
    const int v = core + glow;
    RINGP[i] = (uint8_t)(v > 255 ? 255 : v);
  }
  for (int j = 0; j < 1024; j++) {
    const int v = (300 * 2 * j) / (2 * j + 260);
    TONE[j] = (uint8_t)(v > 255 ? 255 : v);
  }
  for (int i = 0; i < 16; i++) MOTEP[i] = (uint8_t)((255 * 16) / (16 + i * i));
  for (int i = 0; i < 1024; i++) {
    const int g = (255 * 6) / (6 + i) + (110 * 40) / (40 + i);
    GLT[i] = (uint16_t)g;
  }
  for (int i = 0; i < 256; i++) {
    const int th = i * 16 + 8;
    HG[i] = (uint8_t)((160 * 300) / (300 + ((th * th) >> 6)));
  }
  for (int i = 0; i < 16; i++) PULSET[i] = (uint8_t)((255 * 12) / (12 + i * i));
  for (int i = 0; i < 4096; i++) TEXC[i] = (uint8_t)(rnd() & 255u);
  uint8_t* tmp = FB;  // the picture is free until the first frame, so it holds the blur's other half
  for (int p = 0; p < 4; p++) {
    for (int y = 0; y < 64; y++)
      for (int x = 0; x < 64; x++) {
        int s = 0;
        for (int dy = -1; dy <= 1; dy++)
          for (int dx = -1; dx <= 1; dx++) s += TEXC[((y + dy) & 63) * 64 + ((x + dx) & 63)];
        tmp[y * 64 + x] = (uint8_t)(s / 9);
      }
    for (int i = 0; i < 4096; i++) TEXC[i] = tmp[i];
  }
  for (int i = 0; i < 4096; i++) {
    const int v = 128 + ((int)TEXC[i] - 128) * 5;
    TEXC[i] = (uint8_t)(v < 0 ? 0 : v > 255 ? 255 : v);
  }
}

// the tables that depend on how high the camera is and how steep a cone is
static void buildCone(int c, int C, int S, int rho12) {
  const int rho14 = rho12 << 2;
  const int pS = (rho14 * S) >> 14;
  const int a14 = ((C * C) >> 14) - ((pS * pS) >> 14);
  const int sqa = isqrt(a14 << 14);
  UMt[c] = (rho14 << 14) / sqa;
  const int o = c * 257;
  for (int i = 0; i <= 256; i++) {
    const int s14 = SQ[i];
    const int pm = (pS * s14) >> 14;
    const int t14 = (i - 128) * 128;
    for (int k = 0; k < 2; k++) {
      const int num = k == 0 ? C + pm : C - pm;
      const int g14 = (num << 14) / a14;
      const int invg = 268435456 / g14;
      int sn = ((C - invg) * 16384) / pS;
      sn = sn < -16384 ? -16384 : sn > 16384 ? 16384 : sn;
      const int c1 = (t14 * 16384) / sqa;
      const int cs = (c1 * 16384) / g14;
      const int den = isqrt(s14 * s14 + EPSQ * EPSQ);
      const int w8 = (g14 * 256) / den;
      if (k == 0) {
        GF[o + i] = g14;
        PF[o + i] = (uint16_t)iang(sn, cs);
        WF[o + i] = (int16_t)w8;
      } else {
        GB[o + i] = g14;
        PB[o + i] = (uint16_t)iang(sn, cs);
        WB[o + i] = (int16_t)w8;
      }
    }
  }
  int gm = 1 << 30;
  for (int i = 0; i <= 256; i++) if (GB[o + i] < gm) gm = GB[o + i];
  GBMIN[c] = gm;
  // the two edges of the cone seen on the screen
  const int sR = (pS << 14) / C;
  const int cR = isqrt(268435456 - sR * sR);
  const int pr = iang(sR, cR);
  SILA[c * 2] = pr;
  SILA[c * 2 + 1] = (2048 - pr) & 4095;
  GSIL[c] = (C << 14) / a14;
  // how far a unit of the circle's f is, in eighths of an LED, round the circle
  const int rxled = (rho12 * (CHQ[c] >> 4)) >> 12;
  for (int i = 0; i < 256; i++) {
    const int cc = SIN[(i * 4 + 256) & 1023];
    const int ss = SIN[(i * 4) & 1023];
    const int sr10 = (ss << 10) / S;
    const int g2 = ((cc * cc) >> 18) + ((sr10 * sr10) >> 10);
    const int g10 = isqrt(g2 << 10);
    RGF[c * 256 + i] = (int16_t)((rxled * 65536) / (g10 < 1 ? 1 : g10));
  }
}

// the line the projector draws, bright at its head and fading to its tail, by angle behind the head
static void arcTables(int c) {
  const int La = len[c] >> 4;  // 4096 a turn
  const bool full = La >= 3968;
  const int o = c * 256;
  for (int i = 0; i < 256; i++) {
    const int th = i * 16 + 8;
    int p;
    if (full) {
      p = 200 + (HG[i] >> 2);
    } else if (th >= La) {
      p = 0;
    } else {
      const int x = (th * 256) / La;
      p = 256 - ((x * 150) >> 8);
      if (x > 192) p = (p * ((255 - x) * 4)) >> 8;
      p += HG[i];
      if (i >= 248) p = (p * (255 - i) * 36) >> 8;
      if (p > 255) p = 255;
    }
    ARCP[o + i] = (uint8_t)p;
  }
}

static int lenTarget(int c) {
  int base = 5900 + (((65536 - 5900) * arc) >> 8);
  const int fac = (arc < 256 - arc ? arc : 256 - arc) * 2;
  const int w = wander(tms, 20 + c, 17000u + (uint32_t)c * 7000u, hs) - 128;
  base += ((w * 86) * fac) >> 8;
  if (base < 4000) base = 4000;
  if (base > 65536) base = 65536;
  if (ev != 0 && ec == c) base += (((65536 - base) * sg) >> 8);
  return base;
}

// one 8 ms step: the heads, the lengths and the dust, and the surge that shuts a circle now and then
static void step() {
  const uint32_t t = tms;
  for (int c = 0; c < NC; c++) {
    const int wv = wander(t, 40 + c, 9000u + (uint32_t)c * 5000u, hs);
    const int base = c == 0 ? 746900 : -1108400;
    spd[c] = (base * (166 + ((wv * 180) >> 8))) / 256;
    head[c] = head[c] + (uint32_t)spd[c];
    const int tgt = lenTarget(c);
    len[c] += ((tgt - len[c]) * 5) >> 10;
  }
  // dust rises on a slow breeze
  const uint32_t k = t >> 6;
  for (int i = 0; i < NM; i++) {
    MY[i] += MV[i] >> 4;
    MX[i] += (SIN[((k * 3u + (uint32_t)MPH[i]) >> 1) & 1023u] * 3) >> 14;
    MZ[i] += (SIN[((k * 5u + (uint32_t)MPH[i] * 3u) >> 1) & 1023u] * 3) >> 14;
    if (MY[i] > 170 * 256) {
      MX[i] = ((int)(rnd() % 100u) - 50) * 256;
      MZ[i] = ((int)(rnd() % 70u) - 35) * 256;
      MY[i] = -(int)(rnd() % (20u * 256u));
      MV[i] = 2200 + (int)(rnd() % 3400u);
    }
  }
  evc -= 8;
  if (fa > 0) fa -= 2;
  if (ev == 0) {
    sg = 0;
    if (evc <= 0) {
      ev = 1;
      ec = evn & 1;
      evn++;
      evd = 2800;
      evc = evd;
    }
  } else if (ev == 1) {
    const int f = 256 - ((evc < 0 ? 0 : evc) * 256) / evd;
    sg = (f * f * (768 - 2 * f)) >> 16;
    if (evc <= 0) {
      ev = 2;
      evd = 1700;
      evc = evd;
      sg = 256;
      pp = 0;
      pa = 255;
      fa = 255;
    }
  } else if (ev == 2) {
    const int f = 256 - ((evc < 0 ? 0 : evc) * 256) / evd;
    pp = (f * CHQ[ec]) / 256;
    if (evc <= 0) {
      ev = 3;
      evd = 2500;
      evc = evd;
      pa = 0;
    }
  } else if (ev == 3) {
    if (evc <= 0) {
      ev = 4;
      evd = 9000;
      evc = evd;
    }
  } else {
    const int f = ((evc < 0 ? 0 : evc) * 256) / evd;
    sg = (f * f * (768 - 2 * f)) >> 16;
    if (evc <= 0) {
      ev = 0;
      sg = 0;
      evc = 38000 + (int)(rnd() % 52000u);
    }
  }
}

void setup() {
  // Bhaskara's rational sine in integers, so the table matches the browser's bit for bit
  for (int i = 0; i < 512; i++) {
    const int64_t v = (int64_t)i * (512 - i);
    const int q = (int)((v * 262144) / (1310720 - 4 * v));
    SIN[i] = (int16_t)q;
    SIN[i + 512] = (int16_t)(-q);
  }
  if (!TEXC) TEXC = (uint8_t*)PFMem::alloc(4096);
  if (!FB) FB = (uint8_t*)PFMem::alloc(FRAME_W * FRAME_H * 3);
  if (!MX) {
    int32_t* pool = (int32_t*)PFMem::alloc((size_t)(NM * (7 + NC)) * sizeof(int32_t));
    if (pool) {
      MX = pool;
      MY = pool + NM;
      MZ = pool + NM * 2;
      MV = pool + NM * 3;
      MPH = pool + NM * 4;
      MGX = pool + NM * 5;
      MGY = pool + NM * 6;
      MGI = pool + NM * 7;
    }
  }
  if (!TEXC || !FB || !MX) return;
  build(esp_random());
  hs = rnd() & 0xffffu;
  for (int c = 0; c < NC; c++) {
    head[c] = rnd();
    len[c] = 30000;
    CK[c] = -1;
  }
  for (int i = 0; i < NM; i++) {
    MX[i] = ((int)(rnd() % 100u) - 50) * 256;
    MZ[i] = ((int)(rnd() % 70u) - 35) * 256;
    MY[i] = (int)(rnd() % (170u * 256u)) - 20 * 256;
    MV[i] = 2200 + (int)(rnd() % 3400u);
    MPH[i] = (int32_t)(rnd() & 1023u);
  }
  tms = 20000u + (rnd() % 20000u);
  built = true;
  palTint = -1;
  palKey = -1;
  evc = 12000 + (int)(rnd() % 20000u);
  for (int i = 0; i < 400; i++) step();
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &arcK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &lookK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &hazeK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &tintK, 0.0f, 1.0f, 1.0f / 48.0f);
  arc = PFMath::ifloor((arcK + 1.0f) * 128.0f);
  look = PFMath::ifloor(lookK * 64.0f);
  haze = PFMath::ifloor((hazeK + 1.0f) * 128.0f);
  tint = PFMath::ifloor(tintK * 256.0f);

  const uint32_t us = (uint32_t)(dt * 1000000.0f + 0.5f);
  tr += us;
  const uint32_t ms = tr / 1000u;
  tr -= ms * 1000u;
  tms += ms;
  acc += (int)us;
  if (acc > 8 * STEP_US) acc = 8 * STEP_US;
  while (acc >= STEP_US) {
    step();
    acc -= STEP_US;
  }
}

static void palette() {
  const int h0 = (100 + (tint * 1380) / 256) % 1536;
  for (int c = 0; c < NC; c++) {
    const int h = (h0 + c * 700 + hdr[c] + 1536) % 1536;
    int col[3];
    hsv(h, c == 0 ? 215 : 190, 255, col);
    const int white[3] = {255, 252, 244};
    int stops[6][4];
    stops[0][0] = 0; stops[0][1] = 0; stops[0][2] = 0; stops[0][3] = 0;
    static const int lv[4] = {22, 90, 200, 0};
    stops[1][0] = 30;
    stops[2][0] = 90;
    stops[3][0] = 150;
    for (int k = 0; k < 3; k++) {
      stops[1][1 + k] = (col[k] * lv[0]) >> 8;
      stops[2][1 + k] = (col[k] * lv[1]) >> 8;
      stops[3][1 + k] = (col[k] * lv[2]) >> 8;
    }
    stops[4][0] = 210;
    stops[5][0] = 255;
    for (int k = 0; k < 3; k++) {
      stops[4][1 + k] = lerpi(col[k], white[k], 90);
      stops[5][1 + k] = lerpi(col[k], white[k], 210);
    }
    for (int i = 0; i < 256; i++) {
      int s = 0;
      while (s < 4 && i > stops[s + 1][0]) s++;
      const int* a = stops[s];
      const int* b = stops[s + 1];
      const int span = b[0] - a[0];
      const int t = ((i - a[0]) * 256) / span;
      PAL[c * 768 + i * 3] = (uint8_t)lerpi(a[1], b[1], t);
      PAL[c * 768 + i * 3 + 1] = (uint8_t)lerpi(a[2], b[2], t);
      PAL[c * 768 + i * 3 + 2] = (uint8_t)lerpi(a[3], b[3], t);
    }
  }
}

// where each mote is on the screen and how brightly each cone's sheet lights it
static void motes(int C, int S) {
  const int nm = 6 + (((NM - 6) * haze) >> 8);
  const int h0 = (int)(head[0] >> 20), h1 = (int)(head[1] >> 20);
  for (int i = 0; i < NM; i++) {
    MGI[i * 2] = 0;
    MGI[i * 2 + 1] = 0;
    if (i >= nm) continue;
    const int xw = MX[i], yw = MY[i], zw = MZ[i];
    MGX[i] = REFX + (xw >> 4);
    MGY[i] = REFY - ((((yw >> 4) * C) - ((zw >> 4) * S)) >> 14);
    for (int c = 0; c < NC; c++) {
      const int xr = xw - ((WX[c] + dxs[c]) << 4);
      const int yr = yw - (WY[c] << 4);
      const int zr = zw - (WZ[c] << 4);
      if (yr < 2048 || yr >= (HQ[c] << 4)) continue;
      const int r = isqrt(xr * xr + zr * zr);
      const int dr = r - ((rho[c] * yr) >> 12);
      const int ad = dr < 0 ? -dr : dr;
      if (ad >= 384) continue;
      const int phi = iang(zr, xr);
      const int w = ARCP[c * 256 + ((((c == 0 ? h0 : h1) - phi) & 4095) >> 4)];
      if (w == 0) continue;
      int v = (MOTEP[ad >> 5] * w) >> 8;
      v = (v * FS[((yr >> 4) * KH[c]) >> 16]) >> 8;
      int tw = 150 + (SIN[((tms >> 5) + (uint32_t)MPH[i] * 3u) & 1023u] >> 7);
      tw = tw < 20 ? 20 : tw;
      MGI[i * 2 + c] = (v * tw * 5) >> 8;
    }
  }
}

static void prep() {
  const uint32_t t = tms;
  const int sway = wander(t, 50, 21000u, hs) - 128;
  int e = 17 + ((look * 148) >> 8) + (sway >> 3);
  e = (e < 12 ? 12 : e > 170 ? 170 : e) & ~1;
  camE = e;
  const int C = SIN[(e + 256) & 1023], S = SIN[e & 1023];
  for (int c = 0; c < NC; c++) {
    int r = RHO0[c] + (((wander(t, 30 + c, 29000u + 11000u * (uint32_t)c, hs) - 128) * 190) >> 7);
    r &= ~7;
    rho[c] = r;
    dxs[c] = ((wander(t, 60 + c, 25000u + 9000u * (uint32_t)c, hs) - 128) * 100) >> 7;
    const int key = (e << 12) + (r >> 3);
    if (CK[c] != key) {
      CK[c] = key;
      buildCone(c, C, S, r);
    }
    const int hq = CHQ[c];
    HQ[c] = hq;
    const int wx = WX[c] + dxs[c], wy = WY[c], wz = WZ[c];
    AXq[c] = REFX + wx;
    AYq[c] = REFY - ((wy * C - wz * S) >> 14);
    CYq[c] = (hq * C) >> 14;
    const int rx = (r * hq) >> 12;
    int ry = (rx * S) >> 14;
    if (ry < 24) ry = 24;
    RXq[c] = rx;
    RYq[c] = ry;
    int fb = 786432 / ry;
    if (fb > 12288) fb = 12288;
    FBc[c] = fb;
    KH[c] = 4194304 / hq;
    arcTables(c);
    const int hd = (int)(head[c] >> 20);
    const int ao = c * 256;
    const int o = c * 257;
    for (int i = 0; i <= 256; i++) {
      CF[o + i] = (int16_t)((WF[o + i] * ARCP[ao + (((hd - PF[o + i]) & 4095) >> 4)]) >> 8);
      CB[o + i] = (int16_t)((WB[o + i] * ARCP[ao + (((hd - PB[o + i]) & 4095) >> 4)]) >> 8);
    }
    SILW[c * 2] = ARCP[ao + (((hd - SILA[c * 2]) & 4095) >> 4)];
    SILW[c * 2 + 1] = ARCP[ao + (((hd - SILA[c * 2 + 1]) & 4095) >> 4)];
    GAIN[c] = 40 + ((290 * haze) >> 8);
    const int um = UMt[c];
    const int gs = GSIL[c];
    const int kh = KH[c];
    for (int y = 0; y < FRAME_H; y++) {
      const int yo = c * FRAME_H + y;
      const int yq = AYq[c] - (y * 16 + 8);
      if (yq < 24) {
        YQt[yo] = 0;
        KRt[yo] = 0;
        UMYt[yo] = 0;
        SFt[yo] = 0;
        ACT[yo] = 0;
      } else {
        YQt[yo] = (int16_t)yq;
        KRt[yo] = ((((8388608 / yq) * 2048) / um)) * 8;
        UMYt[yo] = (int16_t)((um * yq) >> 14);
        const int hs2 = (yq * gs) >> 14;
        const int si = (hs2 * kh) >> 16;
        SFt[yo] = si < 64 ? FS[si] : 0;
        ACT[yo] = (SFt[yo] != 0 || ((yq * GBMIN[c]) >> 14) < hq) ? 1 : 0;
      }
      const int dyu = yq - CYq[c];
      int rr = (dyu * 4096) / ry;
      rr = rr < -32767 ? -32767 : rr > 32767 ? 32767 : rr;
      RY2t[yo] = (rr * rr) >> 12;
    }
    for (int x = 0; x < FRAME_W; x++) {
      const int dxq = x * 16 + 8 - AXq[c];
      int rr = (dxq * 4096) / rx;
      rr = rr < -32767 ? -32767 : rr > 32767 ? 32767 : rr;
      CX2t[c * FRAME_W + x] = (rr * rr) >> 12;
    }
  }
  // each cone's hue wanders a little, so the room is never quite the colour it was
  const int hr0 = (((wander(t, 72, 19000u, hs) - 128) * 140) >> 7) & ~7;
  const int hr1 = (((wander(t, 73, 23000u, hs) - 128) * 140) >> 7) & ~7;
  const int hk = (hr0 + 256) * 512 + (hr1 + 256);
  if (palTint != tint || palKey != hk) {
    palTint = tint;
    palKey = hk;
    hdr[0] = hr0;
    hdr[1] = hr1;
    palette();
  }
  motes(C, S);
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!built || !TEXC || !FB || !MX) {
    PFCanvas::present();
    return;
  }
  prep();
  const int depth = 20 + ((170 * haze) >> 8);
  const int ox = (int)((tms >> 9) & 63u);
  const int oy = (int)((0u - (tms >> 8)) & 63u);
  const int faK = fa;
  const int hd0 = (int)(head[0] >> 20), hd1 = (int)(head[1] >> 20);
  for (int i = 0; i < FRAME_W * FRAME_H * 3; i++) FB[i] = 0;
  for (int y = 0; y < FRAME_H; y++) {
    for (int i = 0; i < NC * FRAME_W; i++) ROWI[i] = 0;
    int lo = FRAME_W, hi = -1;
    for (int c = 0; c < NC; c++) {
      const int yo = c * FRAME_H + y;
      const int ro = c * FRAME_W;
      const int Yq = YQt[yo];
      const int axq = AXq[c];
      const int hd = c == 0 ? hd0 : hd1;
      if (Yq != 0 && ACT[yo] != 0) {
        const int um = UMYt[yo];
        int xa = (axq - um - 112) >> 4;
        int xb = ((axq + um + 112) >> 4) + 1;
        xa = xa < 0 ? 0 : xa;
        xb = xb > FRAME_W - 1 ? FRAME_W - 1 : xb;
        if (xa < lo) lo = xa;
        if (xb > hi) hi = xb;
        const int gain = GAIN[c];
        const int kh = KH[c];
        const int hq = HQ[c];
        const bool pulse = pa > 0 && ec == c;
        const int sf = SFt[yo];
        for (int x = xa; x <= xb; x++) {
          const int Xq = x * 16 + 8 - axq;
          const int ax = Xq < 0 ? -Xq : Xq;
          int I = 0;
          const int idx = ax <= um + 16 ? (Xq * KRt[yo]) >> 16 : 999;
          if (idx >= -128 && idx <= 128) {
            const int ti = c * 257 + idx + 128;
            const int hF = (Yq * GF[ti]) >> 14;
            if (hF < hq) {
              int fs = FS[(hF * kh) >> 16];
              if (pulse) {
                const int dh = (hF - pp) >> 3;
                if (dh > -16 && dh < 16) fs += (PULSET[dh < 0 ? -dh : dh] * pa) >> 7;
              }
              I += (CF[ti] * fs) >> 8;
            }
            const int hB = (Yq * GB[ti]) >> 14;
            if (hB < hq) {
              int fs = FS[(hB * kh) >> 16];
              if (pulse) {
                const int dh = (hB - pp) >> 3;
                if (dh > -16 && dh < 16) fs += (PULSET[dh < 0 ? -dh : dh] * pa) >> 7;
              }
              I += (CB[ti] * fs) >> 8;
            }
            const int tx = TEXC[(((y + oy) & 63) << 6) | ((x + ox) & 63)];
            const int mod = 256 + (((tx - 128) * depth) >> 8);
            I = (I * gain) >> 8;
            I = (I * mod) >> 8;
          }
          const int d = ax - um;
          if (d > -112 && d < 112) I += (((HALOT[(d + 144) >> 2] * sf) >> 8) * SILW[c * 2 + (Xq < 0 ? 1 : 0)]) >> 9;
          ROWI[ro + x] = I;
        }
      }
      // the circle on the wall: only the columns where it can be
      const int ry2 = RY2t[yo];
      const int fb = FBc[c];
      const int hiF = 4096 + fb - ry2;
      if (hiF > 0) {
        const int loF = 4096 - fb - ry2;
        const int rxq = RXq[c];
        const int xo = (isqrt(hiF * 4096) * rxq) >> 12;
        const int xi = loF > 0 ? (isqrt(loF * 4096) * rxq) >> 12 : -1;
        int nsp = 0;
        int s0 = 0, e0 = 0, s1 = 0, e1 = 0;
        if (xi < 0) {
          s0 = ((axq - xo - 8) >> 4) - 1;
          e0 = ((axq + xo - 8) >> 4) + 1;
          nsp = 1;
        } else {
          s0 = ((axq - xo - 8) >> 4) - 1;
          e0 = ((axq - xi - 8) >> 4) + 1;
          s1 = ((axq + xi - 8) >> 4) - 1;
          e1 = ((axq + xo - 8) >> 4) + 1;
          if (s1 <= e0) {
            e0 = e1;
            nsp = 1;
          } else {
            nsp = 2;
          }
        }
        int lx = -9, lphi = 0;
        for (int sp = 0; sp < nsp; sp++) {
          int xs = sp == 0 ? s0 : s1;
          int xe = sp == 0 ? e0 : e1;
          xs = xs < 0 ? 0 : xs;
          xe = xe > FRAME_W - 1 ? FRAME_W - 1 : xe;
          if (xs < lo) lo = xs;
          if (xe > hi) hi = xe;
          for (int x = xs; x <= xe; x++) {
            const int f = CX2t[c * FRAME_W + x] + ry2;
            if (f > 4096 - fb && f < 4096 + fb) {
              const int Xq = x * 16 + 8 - axq;
              const int dyu = AYq[c] - (y * 16 + 8) - CYq[c];
              // the LED to the right of one just worked out takes its angle
              const int phi = (x & 1) != 0 && x == lx + 1 ? lphi : iang(-dyu * rxq, Xq * RYq[c]);
              lx = x;
              lphi = phi;
              const int w = ARCP[c * 256 + (((hd - phi) & 4095) >> 4)];
              const int dd = ((f - 4096) * RGF[c * 256 + (phi >> 4)]) >> 16;
              const int ad = dd < 0 ? -dd : dd;
              if (ad < 64) ROWI[ro + x] += (RINGP[ad] * w * (3 * 256 + (ec == c ? faK * 3 : 0))) >> 16;
            }
          }
        }
      }
    }
    RLO[y] = (int16_t)lo;
    RHI[y] = (int16_t)hi;
    int o = (y * FRAME_W + (lo < 0 ? 0 : lo)) * 3;
    for (int x = lo; x <= hi; x++, o += 3) {
      const int i0 = ROWI[x], i1 = ROWI[FRAME_W + x];
      if ((i0 | i1) == 0) continue;
      const int t0 = TONE[(i0 >> 1) > 1023 ? 1023 : i0 >> 1];
      const int t1 = TONE[(i1 >> 1) > 1023 ? 1023 : i1 >> 1];
      const int r = PAL[t0 * 3] + PAL[768 + t1 * 3];
      const int g = PAL[t0 * 3 + 1] + PAL[768 + t1 * 3 + 1];
      const int b = PAL[t0 * 3 + 2] + PAL[768 + t1 * 3 + 2];
      FB[o] = (uint8_t)(r > 255 ? 255 : r);
      FB[o + 1] = (uint8_t)(g > 255 ? 255 : g);
      FB[o + 2] = (uint8_t)(b > 255 ? 255 : b);
    }
  }
  // the projectors' flare
  for (int c = 0; c < NC; c++) {
    const int axl = AXq[c] >> 4, ayl = AYq[c] >> 4;
    const int gk = 140 + (len[c] >> 9);
    for (int y = ayl - 14; y <= ayl + 14; y++) {
      if (y < 0 || y >= FRAME_H) continue;
      for (int x = axl - 14; x <= axl + 14; x++) {
        if (x < 0 || x >= FRAME_W) continue;
        const int dx = x * 16 + 8 - AXq[c], dy = y * 16 + 8 - AYq[c];
        const int d2 = (dx * dx + dy * dy) >> 8;
        if (d2 > 200) continue;
        int v = (GLT[d2] * gk) >> 8;
        v = v > 255 ? 255 : v;
        const int o = (y * FRAME_W + x) * 3;
        const int p = c * 768 + v * 3;
        if (x < RLO[y]) RLO[y] = (int16_t)x;
        if (x > RHI[y]) RHI[y] = (int16_t)x;
        const int r = FB[o] + PAL[p], g = FB[o + 1] + PAL[p + 1], b = FB[o + 2] + PAL[p + 2];
        FB[o] = (uint8_t)(r > 255 ? 255 : r);
        FB[o + 1] = (uint8_t)(g > 255 ? 255 : g);
        FB[o + 2] = (uint8_t)(b > 255 ? 255 : b);
      }
    }
  }
  // glints of dust in a sheet, spread over the four LEDs round them
  for (int i = 0; i < NM; i++) {
    for (int c = 0; c < NC; c++) {
      const int gi = MGI[i * 2 + c];
      if (gi < 6) continue;
      const int v = gi > 255 ? 255 : gi;
      const int px = MGX[i] - 8, py = MGY[i] - 8;
      const int x0 = px >> 4, y0 = py >> 4, fx = px & 15, fy = py & 15;
      for (int k = 0; k < 4; k++) {
        const int qx = x0 + (k & 1), qy = y0 + (k >> 1);
        if (qx < 0 || qx >= FRAME_W || qy < 0 || qy >= FRAME_H) continue;
        const int wgt = ((k & 1 ? fx : 16 - fx) * (k >> 1 ? fy : 16 - fy));
        const int o = (qy * FRAME_W + qx) * 3;
        const int p = c * 768 + v * 3;
        if (qx < RLO[qy]) RLO[qy] = (int16_t)qx;
        if (qx > RHI[qy]) RHI[qy] = (int16_t)qx;
        const int r = FB[o] + ((PAL[p] * wgt * 2) >> 8), g = FB[o + 1] + ((PAL[p + 1] * wgt * 2) >> 8), b = FB[o + 2] + ((PAL[p + 2] * wgt * 2) >> 8);
        FB[o] = (uint8_t)(r > 255 ? 255 : r);
        FB[o + 1] = (uint8_t)(g > 255 ? 255 : g);
        FB[o + 2] = (uint8_t)(b > 255 ? 255 : b);
      }
    }
  }
  for (int y = 0; y < FRAME_H; y++) {
    int f = (y * FRAME_W + RLO[y]) * 3;
    for (int x = RLO[y]; x <= RHI[y]; x++, f += 3)
      if ((FB[f] | FB[f + 1] | FB[f + 2]) != 0) PFCanvas::setPixel(x, y, FB[f], FB[f + 1], FB[f + 2]);
  }
  PFCanvas::present();
}
}  // namespace SolidLight
