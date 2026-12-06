// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Green Room
// Author:  patternflow-lab
// Lineage: the tunnel map of a tube seen from inside, one polar table for the panel and a mouth radius for every angle; light through water by thickness (Beer-Lambert); the drawing original, pattern round 375
// Twin:    incoming/pattern-study/patterns/green-room.js (the JavaScript is the source of truth)
//
// The device's copy of Green Room, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. setup() fills two 16 KB tables from PFMem, the angle of every LED
// round the centre of the tunnel and 262144 over its distance, takes a 24 KB
// picture, builds the sine, noise, streak, glare and palette tables and runs
// the droplets and the section clock for three seconds, all integers. A frame
// builds a 129-entry mouth radius, then for each LED reads its angle and its
// distance, finds where the wall is by one multiply, and either reads a bilinear
// tile, a few small tables and a palette entry for the wall or a palette entry
// for the sky and sea, and adds the droplets. No libm call runs, nothing is
// allocated after setup(), and the statics come to about 21 KB. The clocks are
// 32-bit integers that wrap by themselves and the droplets and the section step
// in fixed 8 ms steps.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace GreenRoom {
const char* NAME = "Green Room";
const char* const KNOB_LABELS[4] = {"Hollow", "Lip", "Chop", "Tint"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int STEP_US = 8000;
constexpr int VXH = 64;
constexpr int VYH = 112;
constexpr int NP = 64;

// knobs, opening where the Lab opens them
float hollowK = 0.0f;
float lipK = 2.0f;
float chopK = 0.0f;
float sunK = 0.06f;

int16_t SIN[1024];  // Q14, 1024 steps a turn

static uint16_t* TH = nullptr;  // angle of every LED round the centre, from PFMem
static uint16_t* IR = nullptr;  // 262144 over its distance in eighths of an LED, from PFMem
static uint8_t* FB = nullptr;   // what the panel gets every frame, from PFMem

int32_t S0[129];
int32_t S1[129];
uint8_t LIPB[129];
int32_t RMQ[129];
int32_t THP[129];
int32_t LGT[129];
int32_t COSA[129];
uint8_t FLR[129];
int32_t SINA[129];

uint8_t NZ1[256];
uint8_t STK[256];
uint8_t TEXF[4096];
uint8_t TEXC[4096];
uint8_t TMPT[4096];
uint8_t GLT[1024];
uint8_t EXPT[256];
uint16_t PATHW[256];
uint16_t FLT[1024];

uint8_t PW[256 * 3];
uint8_t PS[256 * 3];
uint8_t PE[256 * 3];
uint8_t PAL_A[768];
uint8_t PAL_B[768];

int32_t PAn[NP];
int32_t PZn[NP];
int32_t PVn[NP];
int32_t PRn[NP];
int32_t PBn[NP];
int32_t PKn[NP];

bool built = false;
uint32_t tr = 0u, tms = 0u, flClk = 0u, hs = 0u;
int acc = 0;
int hollow = 128, lip = 128, chop = 128, sunI = 15;
int palSun = -1;
int fr3 = 0;
bool primed = false;
int lobeA = 0, lobeK = 0;
int ev = 0, evc = 9000, evd = 1, amp = 0, closeout = 0, pinch = 0, flash = 0, wo = 0;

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

static int gb(int a, int c, int w) {
  int d = (a - c) & 4095;
  if (d > 2048) d -= 4096;
  return (256 * w * w) / (w * w + d * d);
}

static int ell(int hw, int hh, int c, int sn) {
  const int cc = (hh * c) >> 6;
  const int ss = (hw * sn) >> 6;
  const int den = isqrt(cc * cc + ss * ss);
  return (hw * hh * 2048) / den;
}

static inline int lerpi(int a, int b, int t) { return a + (((b - a) * t) >> 8); }

static void stops(uint8_t* tbl, const int (*st)[4], int n) {
  for (int i = 0; i < 256; i++) {
    int s = 0;
    while (s < n - 2 && i > st[s + 1][0]) s++;
    const int* a = st[s];
    const int* b = st[s + 1];
    const int span = b[0] - a[0];
    const int t = span > 0 ? ((i - a[0]) * 256) / span : 0;
    tbl[i * 3] = (uint8_t)lerpi(a[1], b[1], t);
    tbl[i * 3 + 1] = (uint8_t)lerpi(a[2], b[2], t);
    tbl[i * 3 + 2] = (uint8_t)lerpi(a[3], b[3], t);
  }
}

static void blur64(uint8_t* dst, const uint8_t* src) {
  for (int y = 0; y < 64; y++)
    for (int x = 0; x < 64; x++) {
      int s = 0;
      for (int dy = -1; dy <= 1; dy++)
        for (int dx = -1; dx <= 1; dx++) s += src[((y + dy) & 63) * 64 + ((x + dx) & 63)];
      dst[y * 64 + x] = (uint8_t)(s / 9);
    }
}

static void build(uint32_t seed) {
  rs = seed | 1u;
  for (int i = 0; i < 8; i++) rnd();
  for (int y = 0; y < FRAME_H; y++) {
    for (int x = 0; x < FRAME_W; x++) {
      const int dx = 2 * x + 1 - VXH;
      const int dy = 2 * y + 1 - VYH;
      const int i = y * FRAME_W + x;
      TH[i] = (uint16_t)iang(-dy, dx);
      const int rq = isqrt(16 * (dx * dx + dy * dy));
      const int v = rq < 5 ? 65535 : 262144 / rq;
      IR[i] = (uint16_t)(v > 65535 ? 65535 : v);
    }
  }
  for (int i = 0; i <= 128; i++) {
    const int a = (i * 32) & 4095;
    const int c = SIN[((a >> 2) + 256) & 1023];
    const int sn = SIN[(a >> 2) & 1023];
    COSA[i] = c;
    SINA[i] = sn;
    int m = ell(34, 32, c, sn);
    m = (m * (256 - ((56 * gb(a, 3072, 700)) >> 8))) >> 8;
    m = (m * (256 + ((30 * gb(a, 0, 600)) >> 8))) >> 8;
    S0[i] = m;
    m = ell(17, 54, c, sn);
    m = (m * (256 - ((70 * gb(a, 3072, 700)) >> 8))) >> 8;
    m = (m * (256 + ((36 * gb(a, 0, 600)) >> 8))) >> 8;
    S1[i] = m;
    const int lb = gb(a, 1700, 760);
    LIPB[i] = (uint8_t)(lb > 255 ? 255 : lb);
    const int fb = gb(a, 3072, 760);
    FLR[i] = (uint8_t)(fb > 255 ? 255 : fb);
  }
  for (int i = 0; i < 256; i++) NZ1[i] = (uint8_t)(rnd() & 255u);
  for (int i = 0; i < 256; i++) {
    const int v = (NZ1[(i + 255) & 255] + 2 * NZ1[i] + NZ1[(i + 1) & 255]) >> 2;
    STK[i] = (uint8_t)(v < 150 ? 0 : ((v - 150) * 3 > 255 ? 255 : (v - 150) * 3));
  }
  for (int p = 0; p < 2; p++) {
    uint8_t t[256];
    for (int i = 0; i < 256; i++) t[i] = (uint8_t)((NZ1[(i + 255) & 255] + 2 * NZ1[i] + NZ1[(i + 1) & 255]) >> 2);
    for (int i = 0; i < 256; i++) NZ1[i] = t[i];
  }
  for (int i = 0; i < 4096; i++) TEXF[i] = (uint8_t)(rnd() & 255u);
  for (int p = 0; p < 2; p++) {
    blur64(TMPT, TEXF);
    for (int i = 0; i < 4096; i++) TEXF[i] = TMPT[i];
  }
  for (int i = 0; i < 4096; i++) {
    const int v = 128 + (TEXF[i] - 128) * 4;
    TEXF[i] = (uint8_t)(v < 0 ? 0 : v > 255 ? 255 : v);
  }
  blur64(TMPT, TEXF);
  for (int i = 0; i < 4096; i++) TEXC[i] = TMPT[i];
  blur64(TMPT, TEXC);
  for (int i = 0; i < 4096; i++) TEXC[i] = TMPT[i];
  for (int i = 0; i < 1024; i++) {
    const int r2 = i * 16;
    const int halo = (255 * 700) / (700 + r2);
    const int k = (255 * 30) / (30 + r2);
    const int g = ((halo * 170) >> 8) + ((k * k) >> 8);
    GLT[i] = (uint8_t)(g > 255 ? 255 : g);
  }
  for (int i = 0; i < 256; i++) PATHW[i] = (uint16_t)(256 / (1 + i));
  for (int i = 0; i < 1024; i++) FLT[i] = (uint16_t)(65536 / (256 + i * 3));
  for (int i = 0; i < 256; i++) EXPT[i] = (uint8_t)((255 * 256) / (256 + i * 2 + ((i * i) >> 7)));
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

static void spawn(int i, bool burst) {
  PAn[i] = (int32_t)(rnd() & 4095u);
  if (burst) {
    PZn[i] = 4000 - (int32_t)(rnd() % 80u);
    PVn[i] = 7000 + (int32_t)(rnd() % 6000u);
    PRn[i] = 10 + (int32_t)(rnd() % 90u);
    PBn[i] = 150 + (int32_t)(rnd() % 105u);
    PKn[i] = 1;
  } else {
    PZn[i] = 700 + (int32_t)(rnd() % 3400u);
    PVn[i] = 600 + (int32_t)(rnd() % 900u);
    PRn[i] = 30 + (int32_t)(rnd() % 200u);
    PBn[i] = 90 + (int32_t)(rnd() % 150u);
    PKn[i] = 0;
  }
}

void step() {
  for (int i = 0; i < NP; i++) {
    if (PBn[i] == 0) continue;
    PZn[i] -= (PVn[i] * 131) >> 14;
    if (PZn[i] < 300) {
      if (PKn[i] == 1) {
        PBn[i] = 0;
      } else {
        spawn(i, false);
        PZn[i] = 4000 - (int32_t)(rnd() % 400u);
      }
    }
  }
  evc -= 8;
  if (flash > 0) flash -= 3;
  if (wo > 0) wo -= 2;
  if (ev == 0) {
    pinch = 0;
    if (evc <= 0) {
      ev = 1;
      evd = 3400 + (int)(rnd() % 2200u);
      evc = evd;
      amp = 120 + (int)(rnd() % 120u);
      closeout = (rnd() % 5u) == 0u ? 1 : 0;
      if (closeout) amp = 236;
      lobeA = (int)(rnd() & 4095u);
      lobeK = 90 + (int)(rnd() % 166u);
    }
  } else if (ev == 1) {
    const int f = 256 - (((evc < 0 ? 0 : evc) * 256) / evd);
    const int e = (f * f * (768 - 2 * f)) >> 16;
    pinch = (amp * e) >> 8;
    if (evc <= 0) {
      ev = 2;
      evc = closeout ? 1400 : 600;
      if (closeout) wo = 255;
      else flash = 255;
      int n = 0;
      for (int i = 0; i < NP && n < 40; i++) {
        if (PBn[i] == 0 || PKn[i] == 0) {
          spawn(i, true);
          n++;
        }
      }
    }
  } else if (ev == 2) {
    pinch = amp;
    if (evc <= 0) {
      ev = 3;
      evd = closeout ? 3200 : 5200;
      evc = evd;
    }
  } else {
    const int f = ((evc < 0 ? 0 : evc) * 256) / evd;
    const int e = (f * f * (768 - 2 * f)) >> 16;
    pinch = (amp * e) >> 8;
    if (evc <= 0) {
      ev = 0;
      pinch = 0;
      evc = 36000 + (int)(rnd() % 70000u);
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
  if (!TH) TH = (uint16_t*)PFMem::alloc(FRAME_W * FRAME_H * 2);
  if (!IR) IR = (uint16_t*)PFMem::alloc(FRAME_W * FRAME_H * 2);
  if (!FB) FB = (uint8_t*)PFMem::alloc(FRAME_W * FRAME_H * 3);
  if (!TH || !IR || !FB) return;
  build(esp_random());
  hs = rnd() & 0xffffu;
  for (int i = 0; i < NP; i++) spawn(i, false);
  built = true;
  primed = false;
  fr3 = 0;
  // start part way through a section so the first frame is a living one
  tms = 20000u + (rnd() % 20000u);
  for (int i = 0; i < 400; i++) step();
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &hollowK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &lipK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &chopK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &sunK, 0.0f, 1.0f, 1.0f / 48.0f);
  hollow = PFMath::ifloor((hollowK + 1.0f) * 128.0f);
  lip = PFMath::ifloor(lipK * 64.0f);
  chop = PFMath::ifloor((chopK + 1.0f) * 128.0f);
  sunI = PFMath::ifloor(sunK * 256.0f);

  const uint32_t us = (uint32_t)(dt * 1000000.0f + 0.5f);
  tr += us;
  const uint32_t ms = tr / 1000u;
  tr -= ms * 1000u;
  tms += ms;
  const int spd = 28 + ((wander(tms, 8, 13000u, hs) * 26) >> 8);
  flClk += us * (uint32_t)spd;
  fr3 = fr3 == 2 ? 0 : fr3 + 1;
  acc += (int)us;
  if (acc > 8 * STEP_US) acc = 8 * STEP_US;
  while (acc >= STEP_US) {
    step();
    acc -= STEP_US;
  }
}

static const int WL[9][4] = {{0, 6, 22, 30}, {40, 6, 44, 56}, {85, 6, 92, 88}, {125, 18, 142, 98}, {160, 80, 188, 88}, {195, 180, 214, 94}, {225, 244, 232, 130}, {245, 255, 246, 186}, {255, 255, 252, 232}};
static const int WH[9][4] = {{0, 6, 24, 36}, {40, 6, 52, 70}, {85, 8, 104, 108}, {125, 24, 162, 128}, {160, 94, 208, 154}, {195, 184, 234, 174}, {225, 238, 248, 206}, {245, 250, 255, 232}, {255, 255, 255, 246}};
static const int SL[4][4] = {{0, 56, 100, 172}, {120, 110, 158, 206}, {200, 196, 208, 204}, {255, 255, 222, 160}};
static const int SH[4][4] = {{0, 50, 112, 184}, {120, 110, 178, 220}, {200, 204, 228, 234}, {255, 255, 248, 220}};
static const int EL[4][4] = {{0, 6, 46, 62}, {100, 16, 112, 116}, {200, 84, 176, 152}, {255, 255, 238, 182}};
static const int EH[4][4] = {{0, 6, 60, 84}, {100, 20, 138, 136}, {200, 114, 204, 182}, {255, 255, 252, 222}};

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!built || !TH || !IR || !FB) {
    PFCanvas::present();
    return;
  }
  if (palSun != sunI) {
    palSun = sunI;
    const int hi = sunI;
    stops(PAL_A, WL, 9);
    stops(PAL_B, WH, 9);
    for (int i = 0; i < 768; i++) PW[i] = (uint8_t)lerpi(PAL_A[i], PAL_B[i], hi);
    stops(PAL_A, SL, 4);
    stops(PAL_B, SH, 4);
    for (int i = 0; i < 768; i++) PS[i] = (uint8_t)lerpi(PAL_A[i], PAL_B[i], hi);
    stops(PAL_A, EL, 4);
    stops(PAL_B, EH, 4);
    for (int i = 0; i < 768; i++) PE[i] = (uint8_t)lerpi(PAL_A[i], PAL_B[i], hi);
  }

  const uint32_t t = tms;
  const int w0 = wander(t, 0, 11000u, hs), w1 = wander(t, 1, 9000u, hs), w2 = wander(t, 2, 8000u, hs);
  const int w3 = wander(t, 3, 12000u, hs), w4 = wander(t, 4, 13000u, hs), w5 = wander(t, 5, 14000u, hs);
  const int w6 = wander(t, 6, 7000u, hs), w7 = wander(t, 7, 15000u, hs), w9 = wander(t, 9, 10000u, hs);
  const int w10 = wander(t, 10, 9000u, hs), w11 = wander(t, 11, 16000u, hs), w12 = wander(t, 12, 12000u, hs);
  const int roll = w2 - 128;
  const int SZ = 214 + ((w0 * 48) >> 8);
  const int EC = (w3 - 128) >> 2;
  const int EF = (w9 - 128) >> 3;
  const int PP = pinch;
  const int HK = hollow;
  const int LB = (pinch * lobeK) >> 8;
  const int LD = ((lip * (230 + (w1 >> 2))) >> 8);
  const int rg = (int)(t >> 9);
  const int rg2 = (int)(t >> 8);
  const int cs = chop;
  for (int i = 0; i <= 128; i++) {
    const int a = (i * 32) & 4095;
    const int base = S0[i] + (((S1[i] - S0[i]) * HK) >> 8);
    int r = (base * SZ) >> 8;
    const int rag = 200 + (NZ1[(i * 2 + rg) & 255] >> 2);
    const int lp = (((LIPB[i] * LD) >> 8) * rag) >> 8;
    r = (r * (256 - lp)) >> 8;
    r = (r * (256 + ((EC * COSA[i]) >> 14) + ((EF * SINA[i]) >> 14))) >> 8;
    r = (r * (256 + (((NZ1[(i * 3 + rg2) & 255] - 128) * cs) >> 10))) >> 8;
    r = (r * (276 - ((cs * 48) >> 8))) >> 8;
    r = (r * (256 - PP)) >> 8;
    RMQ[i] = r < 20 ? 20 : r;
    THP[i] = 120 - ((100 * gb(a, 1650, 520)) >> 8) + ((34 * gb(a, 3072, 600)) >> 8);
    LGT[i] = 100 + ((150 * gb(a, 1500 + ((w5 - 128) << 1), 800)) >> 8) + ((60 * gb(a, 3072 + ((w11 - 128) << 2), 900)) >> 8) + ((LB * gb(a, lobeA, 700)) >> 8) + ((wo * 60) >> 8);
  }
  const int sxh = -10 + ((w7 - 128) >> 3), syh = -2 + ((w4 - 128) >> 5);
  const int hy = 10 + ((w4 - 128) >> 5);
  const int GN = 220 + ((w10 * 72) >> 8);
  const int HZ = (w12 - 128) >> 2;
  const int RF = cs >= 128 ? 0 : ((128 - cs) * 2 > 255 ? 255 : (128 - cs) * 2);
  const int fl = (int)(flClk >> 14);
  const int wedge1 = (int)(((t >> 6) + (uint32_t)(w6 << 1)) & 255u);
  const int wedge2 = (int)(((0u - (t >> 7)) + (uint32_t)(w7 << 1)) & 255u);
  const int woh = wo;
  const int AW1 = 60 + ((cs * 240) >> 8), AW2 = 20 + ((cs * 160) >> 8);
  const bool all = !primed;
  const int ph = fr3;
  for (int y = 0; y < FRAME_H; y++) {
    if (!all && (y + ph) % 3 != 0) continue;
    const int dyh = 2 * y + 1 - VYH;
    for (int x = 0; x < FRAME_W; x++) {
      const int i = y * FRAME_W + x;
      const int dxh = 2 * x + 1 - VXH;
      const int a = (TH[i] + roll) & 4095;
      const int idx = a >> 5, fr = a & 31;
      const int rm = RMQ[idx] + (((RMQ[idx + 1] - RMQ[idx]) * fr) >> 5);
      const int s = (rm * IR[i]) >> 6;
      int r, g, b;
      if (s >= 4096) {
        const int gd = ((dxh - sxh) * (dxh - sxh) + (dyh - syh) * (dyh - syh)) >> 2;
        const int gl = GLT[gd > 1023 ? 1023 : gd];
        if (dyh < hy) {
          const int hg = hy - dyh;
          int k = 255 - (hg > 70 ? 255 : (hg * hg) >> 5) - (hg > 70 ? 0 : hg);
          const int cl = TEXC[(((hg >> 2) & 63) << 6) | (((dxh >> 3) + (fl >> 10)) & 63)];
          k += (cl - 128) >> 4;
          k = k + (gl >> 1) + HZ;
          k = k < 0 ? 0 : k > 255 ? 255 : k;
          r = PS[k * 3];
          g = PS[k * 3 + 1];
          b = PS[k * 3 + 2];
          if (gl > 100) {
            const int q = (gl - 100) * 2;
            r += q;
            g += q;
            b += q >> 1;
          }
          if (gd < 10) {
            r = 255;
            g = 252;
            b = 226;
          }
        } else {
          const int dep = dyh - hy;
          int k = 150 - (dep > 40 ? 70 : dep * 2);
          const int bw = TEXC[((((dep * dep) >> 3) + (fl >> 9)) & 63) << 6 | ((dxh >> 3) & 63)];
          k += (bw - 128) >> 2;
          const int gs = TEXF[((((dep * 3) + (fl >> 8)) & 63) << 6) | (((dxh + 128) >> 1) & 63)];
          const int pq = ((dxh - sxh) * (dxh - sxh)) >> 5;
          const int pathw = pq > 255 ? 0 : PATHW[pq];
          if (gs > 140) k += ((gs - 140) * (30 + pathw)) >> 7;
          k += (gl >> 2) + (HZ >> 1);
          k = k < 0 ? 0 : k > 255 ? 255 : k;
          r = PE[k * 3];
          g = PE[k * 3 + 1];
          b = PE[k * 3 + 2];
          if (k > 230) {
            const int q = (k - 230) * 3;
            r += q;
            g += q;
            b += q >> 1;
          }
          if (RF > 0) {
            const int dd = dep > 35 ? 70 : dep * 2;
            int k2 = 255 - ((dd * dd) >> 5) - dd;
            k2 += ((bw - 128) >> 2) + HZ;
            k2 = k2 < 0 ? 0 : k2 > 255 ? 255 : k2;
            r += (((PS[k2 * 3] * 110) >> 8) - r) * RF >> 8;
            g += (((PS[k2 * 3 + 1] * 210) >> 8) - g) * RF >> 8;
            b += (((PS[k2 * 3 + 2] * 220) >> 8) - b) * RF >> 8;
          }
        }
        const int e = s - 4096;
        if (e < 120) {
          const int q = (120 - e) * 2;
          r += (q * 200) >> 8;
          g += (q * 220) >> 8;
          b += (q * 160) >> 8;
        }
      } else {
        const int sq = s;
        const int ti = ((a >> 6) + (w6 >> 2)) & 63;
        const int zq = ((sq * 14) >> 4) + (fl >> 1);
        const int tzi = (zq >> 8) & 63, tzf = zq & 255;
        const int tf = (a & 63) << 2;
        const int v00 = TEXC[(tzi << 6) | ti], v10 = TEXC[(tzi << 6) | ((ti + 1) & 63)];
        const int v01 = TEXC[(((tzi + 1) & 63) << 6) | ti], v11 = TEXC[(((tzi + 1) & 63) << 6) | ((ti + 1) & 63)];
        const int va = v00 + (((v10 - v00) * tf) >> 8), vb = v01 + (((v11 - v01) * tf) >> 8);
        const int tex = va + (((vb - va) * tzf) >> 8);
        const int thp = THP[idx] + (((THP[idx + 1] - THP[idx]) * fr) >> 5);
        const int lg = LGT[idx] + (((LGT[idx + 1] - LGT[idx]) * fr) >> 5);
        const int wa = (a + ((sq * 120) >> 12)) >> 4;
        const int w1v = NZ1[(wa + wedge1) & 255], w2v = NZ1[((wa * 2) + wedge2) & 255];
        const int rz = (zq + NZ1[(a >> 4) & 255] * 2) & 255;
        const int ring = (rz < 128 ? rz : 255 - rz) - 64;
        int thk = thp + (((tex - 128) * (20 + ((cs * 230) >> 8))) >> 8) + (((w1v - 128) * AW1) >> 8) + (((w2v - 128) * AW2) >> 8) + ((ring * (10 + (cs >> 1))) >> 7);
        thk = thk < 0 ? 0 : thk > 255 ? 255 : thk;
        const int df = ((60 + ((sq * 196) >> 12)) * GN) >> 8;
        int L = (lg * EXPT[thk]) >> 8;
        const int mw = SIN[((sq >> 4) + (fl >> 6)) & 1023] >> 12;
        const int sk = STK[(((a + ((sq * 300) >> 12)) >> 4) + mw) & 255];
        L += (sk * lg * (330 - cs)) >> 18;
        const int fsw = FLR[idx];
        if (fsw > 8) {
          const int sk2 = STK[((((a * 3) + ((sq * 500) >> 12)) >> 4) + mw + wedge1) & 255];
          L += (fsw * (((sk2 * 3) >> 2) + (sq >> 5) + ((ring + 64) >> 2))) >> 9;
        }
        L += ((TEXF[(((zq >> 5) & 63) << 6) | ((a >> 5) & 63)] - 128) * cs) >> 10;
        if (L < 0) L = 0;
        L = 22 + ((L * df) >> 8);
        if (sq > 3500) L += ((sq - 3500) * lg) >> 12;
        if (L > 255) L = 255;
        r = PW[L * 3];
        g = PW[L * 3 + 1];
        b = PW[L * 3 + 2];
      }
      if (woh > 0) {
        const int wf = (woh * (96 + (TEXC[((((y + (fl >> 8)) & 63) << 6) | (x & 63))] >> 1))) >> 7;
        r += ((255 - r) * wf) >> 9;
        g += ((255 - g) * wf) >> 9;
        b += ((255 - b) * wf) >> 9;
      }
      const int o = i * 3;
      FB[o] = (uint8_t)(r > 255 ? 255 : r);
      FB[o + 1] = (uint8_t)(g > 255 ? 255 : g);
      FB[o + 2] = (uint8_t)(b > 255 ? 255 : b);
    }
  }
  primed = true;
  const int fk = flash;
  for (int y = 0; y < FRAME_H; y++) {
    int f = y * FRAME_W * 3;
    const int dy = y - 56;
    for (int x = 0; x < FRAME_W; x++, f += 3) {
      if (fk > 0) {
        const int dx = x - 32;
        const int d2 = (dx * dx + dy * dy) >> 2;
        const int kk = (fk * FLT[d2 > 1023 ? 1023 : d2]) >> 8;
        const int r = FB[f] + ((kk * 120) >> 8), g = FB[f + 1] + ((kk * 130) >> 8), b = FB[f + 2] + ((kk * 100) >> 8);
        PFCanvas::setPixel(x, y, r > 255 ? 255 : r, g > 255 ? 255 : g, b > 255 ? 255 : b);
      } else {
        PFCanvas::setPixel(x, y, FB[f], FB[f + 1], FB[f + 2]);
      }
    }
  }
  for (int i = 0; i < NP; i++) {
    const int pb = PBn[i];
    if (pb == 0) continue;
    const int a = PAn[i];
    const int idx = a >> 5, fr = a & 31;
    const int rm = RMQ[idx] + (((RMQ[idx + 1] - RMQ[idx]) * fr) >> 5);
    const int rq = (rm * PRn[i] * 16) / PZn[i];
    const int ai = (a >> 2) & 1023;
    const int dxh = (rq * SIN[(ai + 256) & 1023]) >> 16;
    const int dyh = (rq * SIN[ai]) >> 16;
    const int px = (VXH + dxh) >> 1, py = (VYH - dyh) >> 1;
    const int big = PKn[i] == 1 ? 1 : PZn[i] < 900 ? 1 : 0;
    for (int ddy = 0; ddy <= big; ddy++)
      for (int ddx = 0; ddx <= big; ddx++) {
        const int qx = px + ddx, qy = py + ddy;
        if (qx < 0 || qx >= FRAME_W || qy < 0 || qy >= FRAME_H) continue;
        const int o = (qy * FRAME_W + qx) * 3;
        int r = FB[o], g = FB[o + 1], b = FB[o + 2];
        if (fk > 0) {
          const int dx = qx - 32, dy = qy - 56;
          const int d2 = (dx * dx + dy * dy) >> 2;
          const int kk = (fk * FLT[d2 > 1023 ? 1023 : d2]) >> 8;
          r += (kk * 120) >> 8;
          g += (kk * 130) >> 8;
          b += (kk * 100) >> 8;
        }
        r += (pb * 230) >> 8;
        g += (pb * 240) >> 8;
        b += (pb * 190) >> 8;
        PFCanvas::setPixel(qx, qy, r > 255 ? 255 : r, g > 255 ? 255 : g, b > 255 ? 255 : b);
      }
  }
  PFCanvas::present();
}
}  // namespace GreenRoom
