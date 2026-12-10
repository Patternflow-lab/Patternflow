// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Evening Roost
// Author:  patternflow-lab
// Lineage: starling murmurations over reedbeds at dusk, and the agitation waves that run through a roost when a falcon strikes (Attanasi et al., 2014, from memory); here every bird rides a travelling wave on a ribbon with its own time lag, so the flock is a pure function of the clock; original, pattern round 388
// Twin:    incoming/pattern-study/patterns/evening-roost.js (the JavaScript is the source of truth)
//
// The device's copy of Evening Roost, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integers. setup() builds the tables once (sine, the
// body's taper, a falcon's fright in time, the 4 by 4 footprint of a bird at
// 16 positions between two LEDs, the moon and its glow) and gives each of the
// 1400 birds a place along the body, a distance from its middle and a wing
// beat. A frame does no search and keeps no flock state: it reads the clock,
// puts every bird where the body's waves say it is at that time, and takes
// 16 taps of dark out of a coverage map for each one. The sky, the six bands
// of cloud, the moon and the reeds are written over that map in one pass. No
// libm call runs after setup() and nothing is allocated. PFMem gives the
// 32 KB coverage map in setup() and the statics come to 21 KB.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace EveningRoost {
const char* NAME = "Evening Roost";
const char* const KNOB_LABELS[4] = {"Flock", "Falcon", "Fold", "Dusk"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = FRAME_W;
constexpr int H = FRAME_H;
constexpr int NPX = W * H;
constexpr int NB = 1400;  // the most birds
constexpr int HZ = 104;   // the horizon: the reedbed starts on this row
constexpr int SUNX = 17;
constexpr int MX = 38;    // the moon's box, 20 LEDs a side
constexpr int MY = 12;

// knobs, opening where the Lab opens them
float flockK = 0.0f;
float falconK = 2.0f;
float foldK = 0.0f;
float duskK = 0.06f;

static int16_t SIN[1024];  // Q14, 1024 steps a turn

static uint32_t rs = 1u;
static uint32_t rnd() {
  rs ^= rs << 13;
  rs ^= rs >> 17;
  rs ^= rs << 5;
  return rs;
}

static uint32_t hashv(int x, int y, int s) {
  uint32_t h = (uint32_t)x * 0x27d4eb2du ^ (uint32_t)y * 0x165667b1u ^ (uint32_t)s * 0x9e3779b1u;
  h = (h ^ (h >> 15)) * 0x85ebca6bu;
  h = (h ^ (h >> 13)) * 0xc2b2ae35u;
  return h ^ (h >> 16);
}

// the exact floor of a square root, by bits
static int isqrt(int v) {
  int r = 0, b = 1 << 30;
  while (b > v) b >>= 2;
  while (b != 0) {
    if (v >= r + b) {
      v -= r + b;
      r = (r >> 1) + b;
    } else {
      r >>= 1;
    }
    b >>= 2;
  }
  return r;
}

// the colour of the sky at six heights, at sunset and at blue hour
static const int SK0[18] = {18, 12, 52, 58, 22, 92, 150, 40, 100, 232, 76, 56, 255, 140, 50, 255, 200, 90};
static const int SK1[18] = {6, 8, 30, 14, 18, 60, 40, 40, 110, 90, 60, 130, 150, 90, 120, 190, 120, 110};
static const int STOPY[6] = {0, 26, 52, 75, 92, 104};
static int16_t SKR[H], SKG[H], SKB[H];
static int16_t GLX[W];  // the sun's glow across, Q8
static int16_t GLY[H];  // and by row
static uint8_t RIDGE[W];  // how high the reeds and trees stand over the horizon
static uint8_t STX[24], STY[24];
static uint8_t MOON[400];   // a soft disc 20 LEDs across
static int16_t HALO[1600];  // the glow round it, 40 LEDs across, from MX - 10, MY - 10
static int16_t ALP[64];     // how much of the light one bird takes out, by depth
static int16_t WBK[64];     // a bird's footprint: four taps a side that sum to 256, at 16 positions
static int16_t ENV[1024];   // the body's taper
static uint8_t PUL[320];    // a falcon's fright in time, 10 ms steps

// the clouds: six bands lit from below
static const int CLY[6] = {16, 30, 44, 58, 72, 86};
static const int CLK[6] = {11, 17, 13, 23, 9, 19};
static const int CLK2[6] = {29, 7, 31, 19, 37, 13};
static const int CLM2[6] = {1907, 1307, 2411, 1583, 2203, 1747};
static const int CLM[6] = {1117, 1789, 913, 2243, 1493, 1033};
static const int CLN[6] = {1451, 997, 1801, 1259, 2003, 1637};
static const int CLH[6] = {1361, 2129, 1051, 1693, 1259, 2339};
static uint8_t RB[H];
static int16_t RWT[H];
static int CPH[6], CPH2[6], CAM[6], COFF[6];
static uint8_t CV[6 * W];  // each band's light across the panel, once a frame

// every bird: where along the body it flies, how far from the middle of it, which way round, its wing beat
static int16_t BS[NB];
static uint8_t BR[NB];
static int16_t BT[NB];
static uint8_t BF[NB];

static bool tablesBuilt = false;

// state
static int32_t* cov = nullptr;
bool built = false;
static bool first = true;
static uint32_t tr = 0u, tms = 0u;
static int dqs = -1;
static int nb = 730, ntar = 730;
static int ivl = 12000;
static int lenb = 48, rkb = 1000, wampb = 256, wkb = 256, nvb = 128, efb = 200;
static uint32_t evT[2], nextEv = 0u;
static int evS[2], evNX[2], evNY[2], fxs[2], fys[2], fvx[2], fvy[2];
static int evK = 0;

static inline int phase(uint32_t t, int m) { return (int)(((t * (uint32_t)m) >> 16) & 1023u); }

static int CEN[16];
// where the middle of the body is, and which way it lies, at time t: Q8 x, y, z, the direction,
// and how long and how deep in its folds the body is just now (Q8 factors)
static void centre(uint32_t t) {
  CEN[0] = (32 << 8) + ((SIN[phase(t, 808)] * 5) >> 5) + ((SIN[phase(t, 1428)] * 3) >> 5) + ((SIN[phase(t, 2650)] * 2) >> 5);
  CEN[1] = (64 << 8) + ((SIN[phase(t, 1100)] * 13) >> 5) + ((SIN[phase(t, 2314)] * 5) >> 5) + ((SIN[phase(t, 3400)] * 3) >> 5);
  CEN[2] = (32 << 8) + ((SIN[phase(t, 1814)] * 9) >> 5);
  CEN[3] = (700 + ((SIN[phase(t, 950)] * 420) >> 14)) & 1023;
  CEN[4] = 256 + ((SIN[phase(t, 1237)] * 64) >> 14);
  CEN[5] = 256 + ((SIN[phase(t, 1583)] * 70) >> 14);
  CEN[6] = 256 + ((SIN[phase(t, 1693)] * 90) >> 14);
  CEN[7] = 256 + ((SIN[phase(t, 2087)] * 90) >> 14);
  CEN[8] = 256 + ((SIN[phase(t, 1291)] * 90) >> 14);
  CEN[9] = 256 + ((SIN[phase(t, 2503)] * 90) >> 14);
  CEN[10] = 256 + ((SIN[phase(t, 1877)] * 90) >> 14);
  CEN[11] = 256 + ((SIN[phase(t, 1011)] * 50) >> 14);
  CEN[12] = SIN[phase(t, 1531)];
  CEN[13] = SIN[phase(t, 1979)];
  CEN[14] = 256 + ((SIN[phase(t, 2111)] * 90) >> 14);
}

static int SPN[3];
// a point on the body at s (0..1023) at time t, Q8 x, y, z, with no bunching and no thickness
static void spine(int s, uint32_t t, int ln, int wamp0, int wk0) {
  centre(t);
  const int along = ((s - 512) * ((ln * CEN[4]) >> 8)) >> 2;
  const int wamp = (wamp0 * CEN[5]) >> 8;
  const int wk = (wk0 * CEN[11]) >> 8;
  const int ddx = SIN[(CEN[3] + 256) & 1023], ddy = SIN[CEN[3] & 1023];
  int x = CEN[0] + ((along * ddx) >> 14);
  int y = CEN[1] + ((along * ddy) >> 14);
  const int dd = s - 512;
  const int bow = (((((dd * dd) >> 6) * CEN[12]) >> 14) * 5) >> 3;
  const int sb3 = (((((dd * ((dd * dd) >> 9)) >> 7) * CEN[13]) >> 14) * 3) >> 2;
  const int bend = ((bow + sb3) * wamp) >> 8;
  x += (bend * -ddy) >> 14;
  y += (bend * ddx) >> 14;
  x += (SIN[(phase(t, 6101) + ((s * wk * 18) >> 8)) & 1023] * (((12 * wamp >> 1) * CEN[6]) >> 8)) >> 14;
  x += (SIN[(phase(t, 9193) - ((s * wk * 38) >> 8)) & 1023] * (((4 * wamp >> 1) * CEN[7]) >> 8)) >> 14;
  y += (SIN[(phase(t, 3948) + ((s * wk * 13) >> 8)) & 1023] * (((20 * wamp >> 1) * CEN[8]) >> 8)) >> 14;
  y += (SIN[(phase(t, 7400) - ((s * wk * 30) >> 8)) & 1023] * (((6 * wamp >> 1) * CEN[9]) >> 8)) >> 14;
  SPN[0] = x;
  SPN[1] = y;
  SPN[2] = CEN[2] + ((SIN[(phase(t, 6100) + ((s * wk * 24) >> 8)) & 1023] * (((12 * wamp >> 1) * CEN[10]) >> 8)) >> 14);
}

static void buildSky(int dq) {
  for (int y = 0; y < H; y++) {
    int s = 0;
    while (s < 4 && y >= STOPY[s + 1]) s++;
    const int y0 = STOPY[s], y1 = STOPY[s + 1];
    const int f = y >= y1 ? 256 : y <= y0 ? 0 : (((y - y0) * 256) / (y1 - y0));
    int c[3];
    for (int k = 0; k < 3; k++) {
      const int a0 = SK0[s * 3 + k], b0 = SK0[(s + 1) * 3 + k];
      const int a1 = SK1[s * 3 + k], b1 = SK1[(s + 1) * 3 + k];
      const int v0 = (a0 * (256 - f) + b0 * f) >> 8;
      const int v1 = (a1 * (256 - f) + b1 * f) >> 8;
      c[k] = (v0 * (256 - dq) + v1 * dq) >> 8;
    }
    SKR[y] = (int16_t)c[0];
    SKG[y] = (int16_t)c[1];
    SKB[y] = (int16_t)c[2];
    const int dh = HZ - y;
    GLY[y] = (int16_t)(dh < 0 ? 0 : 76800 / (300 + dh * dh));
  }
}

static void buildTables() {
  if (tablesBuilt) return;
  for (int i = 0; i < 512; i++) {
    const int v = i * (512 - i);
    const int q = (int)(((int64_t)v * 262144) / (1310720 - 4 * v));
    SIN[i] = (int16_t)q;
    SIN[i + 512] = (int16_t)(-q);
  }
  for (int x = 0; x < W; x++) {
    const int d = x > SUNX ? x - SUNX : SUNX - x;
    GLX[x] = (int16_t)(46080 / (180 + d * d));
  }
  for (int x = 0; x < W; x++) {
    const int a = (int)(hashv(x >> 2, 3, 11) & 7u);
    const int b = (int)(hashv((x + 2) >> 2, 3, 11) & 7u);
    const int f = (x & 3) * 2 + 1;
    const int base = ((a * (8 - f) + b * f) >> 3) >> 1;
    RIDGE[x] = (uint8_t)(1 + base + (int)(hashv(x, 5, 3) & 1u));
  }
  for (int i = 0; i < 24; i++) {
    STX[i] = (uint8_t)(hashv(i, 1, 17) & 63u);
    STY[i] = (uint8_t)(2 + (int)(hashv(i, 2, 17) % 60u));
  }
  for (int y = 0; y < 20; y++)
    for (int x = 0; x < 20; x++) {
      const int dx = 2 * x - 19, dy = 2 * y - 19;
      const int d2 = dx * dx + dy * dy;
      MOON[y * 20 + x] = (uint8_t)(d2 <= 196 ? 255 : d2 >= 324 ? 0 : (((324 - d2) * 255) / 128));
    }
  for (int y = 0; y < 40; y++)
    for (int x = 0; x < 40; x++) {
      const int dx = 2 * x - 39, dy = 2 * y - 39;
      const int hv = 56000 / (280 + dx * dx + dy * dy) - 31;  // none at the edge of the box
      HALO[y * 40 + x] = (int16_t)(hv > 0 ? hv : 0);
    }
  for (int z = 0; z < 64; z++) ALP[z] = (int16_t)(230 - ((z * 80) >> 6));
  for (int k = 0; k < 16; k++) {
    const int u = 2 * k + 1;
    const int q0 = 31 - 2 * k;
    WBK[k * 4] = (int16_t)((q0 * q0 * q0 + 384) / 768);
    WBK[k * 4 + 1] = (int16_t)((3 * u * u * u - 192 * u * u + 131072 + 384) / 768);
    WBK[k * 4 + 2] = (int16_t)((-3 * u * u * u + 96 * u * u + 3072 * u + 32768 + 384) / 768);
    WBK[k * 4 + 3] = (int16_t)(256 - WBK[k * 4] - WBK[k * 4 + 1] - WBK[k * 4 + 2]);
  }
  for (int s = 0; s < 1024; s++) ENV[s] = (int16_t)(isqrt(4 * s * (1023 - s)) >> 2);
  for (int i = 0; i < 320; i++) {
    const int p = i < 20 ? ((i * 255) / 20) : (((319 - i) * 255) / 299);
    const int q = (p * (512 - p)) >> 8;
    PUL[i] = (uint8_t)(q > 255 ? 255 : q);
  }
  for (int y = 0; y < H; y++) {
    int b = (y - 16 + 7) / 14;
    b = b < 0 ? 0 : b > 5 ? 5 : b;
    RB[y] = (uint8_t)b;
  }
  tablesBuilt = true;
}

void setup() {
  buildTables();
  if (!cov) cov = (int32_t*)PFMem::alloc((size_t)NPX * 4);
  if (!cov) return;
  rs = esp_random() | 1u;
  for (int i = 0; i < 8; i++) rnd();
  const int seed = (int)(rnd() & 0xffffu);
  for (int i = 0; i < NB; i++) {
    BS[i] = (int16_t)(hashv(i, 1, seed) % 1024u);
    const int r0 = (int)(hashv(i, 2, seed) & 255u);
    BR[i] = (uint8_t)isqrt(r0 << 8);
    BT[i] = (int16_t)(hashv(i, 3, seed) & 1023u);
    BF[i] = (uint8_t)(hashv(i, 4, seed) & 255u);
  }
  first = true;
  tr = 0u;
  tms = 20000u + (rnd() & 8191u);
  dqs = -1;
  nb = 730;
  ntar = 730;
  ivl = 12000;
  lenb = 48;
  rkb = 1000;
  wampb = 256;
  wkb = 256;
  nvb = 128;
  efb = 200;
  evT[0] = evT[1] = (uint32_t)(-99999);
  for (int e = 0; e < 2; e++) evS[e] = evNX[e] = evNY[e] = fxs[e] = fys[e] = fvx[e] = fvy[e] = 0;
  nextEv = tms;
  evK = 0;
  built = true;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &flockK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &falconK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &foldK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &duskK, 0.0f, 1.0f, 1.0f / 48.0f);
  if (!built || !cov) return;
  const int flq = PFMath::ifloor((flockK + 1.0f) * 128.0f);
  const int fq = PFMath::ifloor(falconK * 64.0f);
  const int gq = PFMath::ifloor((foldK + 1.0f) * 128.0f);
  const int dq = PFMath::ifloor(duskK * 256.0f);
  ntar = 30 + ((flq * 1370) >> 8);
  lenb = ((40 + ((flq * 24) >> 8)) * (300 - ((gq * 120) >> 8))) >> 8;
  nvb = fq > 256 ? 256 : fq;
  efb = 150 + ((nvb * 106) >> 8);
  rkb = 600 + ((flq * 900) >> 8);
  ivl = fq == 0 ? 0 : 5000 + (((256 - fq) * (256 - fq) * 25000) >> 16);
  wampb = 12 + ((gq * 500) >> 8);
  wkb = 130 + ((gq * 200) >> 8);
  if (dq != dqs) {
    dqs = dq;
    buildSky(dq);
  }
  const uint32_t us = (uint32_t)(dt * 1000000.0f + 0.5f);
  tr += us;
  uint32_t msu = tr / 1000u;
  if (msu > 250u) msu = 250u;
  tr -= (tr / 1000u) * 1000u;
  tms += msu;
  const uint32_t t = tms;
  if (first) {
    first = false;
    nb = ntar;
  } else if (nb < ntar) {
    nb = nb + 16 > ntar ? ntar : nb + 16;
  } else if (nb > ntar) {
    nb = nb - 16 < ntar ? ntar : nb - 16;
  }

  // a falcon is sent after a bird at a point along the body, at a time that is its own
  if (ivl > 0 && (int32_t)(t - nextEv) >= 0) {
    const int slot = (int32_t)(t - evT[0]) > (int32_t)(t - evT[1]) ? 0 : 1;
    evK++;
    const uint32_t h = hashv(evK, 7, 5);
    const int sHit = 150 + (int)(h % 724u);
    spine(sHit, t + 1100u, lenb, wampb, wkb);
    const int side = (int)((h >> 12) & 1u);
    const int slant = (int)((h >> 14) & 63u) - 32;
    const int vx = side ? -55 : 55;
    evT[slot] = t;
    evS[slot] = sHit;
    fvx[slot] = vx * 256;
    fvy[slot] = slant * 256;
    fxs[slot] = SPN[0] - ((vx * 1100 * 256) / 1000);
    fys[slot] = SPN[1] - ((slant * 1100 * 256) / 1000);
    evNX[slot] = side ? -1 : 1;
    evNY[slot] = slant > 0 ? 1 : -1;
    nextEv = t + (uint32_t)((ivl * (60 + (int)(hashv(evK, 9, 5) % 80u))) / 100);
  }
  if (ivl == 0) nextEv = t + 3000u;
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!built || !cov) {
    PFCanvas::present();
    return;
  }
  for (int i = 0; i < NPX; i++) cov[i] = 0;
  const int n = nb;
  const uint32_t t = tms;
  const int tk = (int32_t)t >> 5;

  centre(t);
  const int wamp = (wampb * CEN[5]) >> 8;
  const int wk = (wkb * CEN[11]) >> 8;
  const int lenq = (lenb * CEN[4]) >> 8;
  const int rk = (((rkb * CEN[14]) >> 8) * (320 - ((nvb * 64) >> 8))) >> 8;
  const int dens = 10 + ((nvb * 360) >> 8);
  const int ef = efb;
  const int breath = 30 + ((nvb * 200) >> 8);
  const int cx = CEN[0], cy = CEN[1], cz = CEN[2];
  const int ddx = SIN[(CEN[3] + 256) & 1023], ddy = SIN[CEN[3] & 1023];
  const int ph1 = phase(t, 6101), ph2 = phase(t, 9193), ph3 = phase(t, 3948), ph4 = phase(t, 7400), ph5 = phase(t, 6100);
  const int phr = phase(t, 4400), pht = phase(t, 2900), phd = phase(t, 5300);
  const int A1 = ((12 * wamp >> 1) * CEN[6]) >> 8, A2 = ((4 * wamp >> 1) * CEN[7]) >> 8, A3 = ((20 * wamp >> 1) * CEN[8]) >> 8;
  const int A4 = ((6 * wamp >> 1) * CEN[9]) >> 8, A5 = ((12 * wamp >> 1) * CEN[10]) >> 8;
  const int e0 = (int32_t)(t - evT[0]), e1 = (int32_t)(t - evT[1]);
  for (int i = 0; i < n; i++) {
    const int s = BS[i];
    const int along = ((s - 512) * lenq) >> 2;
    const int sb = s + ((SIN[(phd + s * 3) & 1023] * dens) >> 14);
    int x = cx + ((along * ddx) >> 14);
    int y = cy + ((along * ddy) >> 14);
    int z = cz;
    const int dd = s - 512;
    const int bow = (((((dd * dd) >> 6) * CEN[12]) >> 14) * 5) >> 3;
    const int sb3 = (((((dd * ((dd * dd) >> 9)) >> 7) * CEN[13]) >> 14) * 3) >> 2;
    const int bend = ((bow + sb3) * wamp) >> 8;
    x += (bend * -ddy) >> 14;
    y += (bend * ddx) >> 14;
    x += (SIN[(ph1 + ((sb * wk * 18) >> 8)) & 1023] * A1) >> 14;
    x += (SIN[(ph2 - ((sb * wk * 38) >> 8)) & 1023] * A2) >> 14;
    y += (SIN[(ph3 + ((sb * wk * 13) >> 8)) & 1023] * A3) >> 14;
    y += (SIN[(ph4 - ((sb * wk * 30) >> 8)) & 1023] * A4) >> 14;
    z += (SIN[(ph5 + ((sb * wk * 24) >> 8)) & 1023] * A5) >> 14;
    int rad = (((ENV[s] * (200 + ((SIN[(phr + ((s * 5) >> 1)) & 1023] * breath) >> 14))) >> 8) * rk) >> 8;
    int alarm = 0, push = 0, pushy = 0;
    for (int e = 0; e < 2; e++) {
      const int ds = s > evS[e] ? s - evS[e] : evS[e] - s;
      const int u = (e == 0 ? e0 : e1) - 1100 - ((ds * 3) >> 1);
      if (u >= 0 && u < 3200) {
        const int a = (PUL[u / 10] * ef) >> 8;
        if (a > alarm) alarm = a;
        push += a * evNX[e];
        pushy += a * evNY[e];
      }
    }
    rad = (rad * (256 + alarm * 4)) >> 8;
    const int rf = BR[i];
    const int th = (BT[i] + pht + s * 2) & 1023;
    const int ox = (((rf * rad) >> 8) * SIN[th]) >> 14;
    const int oy = (((rf * rad) >> 8) * SIN[(th + 256) & 1023]) >> 14;
    x += ox + push * 22;
    y += ((oy * 3) >> 2) + pushy * 8;
    z += ox;
    int zq = z >> 8;
    zq = zq < 0 ? 0 : zq > 63 ? 63 : zq;

    const int ix = x >> 8, iy = y >> 8;
    if (ix < 1 || ix > W - 3 || iy < 1 || iy > H - 3) continue;
    const int kx = ((x & 255) >> 4) << 2, ky = ((y & 255) >> 4) << 2;
    const int ph = (BF[i] + tk * 5) & 15;
    const int flap = 12 + (ph < 8 ? ph : 15 - ph);
    int a = (ALP[zq] * flap) >> 4;
    if (alarm > 0) a = (a * (256 + (alarm >> 1))) >> 8;
    for (int j = 0; j < 4; j++) {
      const int ay = (a * WBK[ky + j]) >> 8;
      int32_t* o = cov + (iy + j - 1) * W + ix - 1;
      o[0] += (ay * WBK[kx]) >> 8;
      o[1] += (ay * WBK[kx + 1]) >> 8;
      o[2] += (ay * WBK[kx + 2]) >> 8;
      o[3] += (ay * WBK[kx + 3]) >> 8;
    }
  }
  // the falcons
  for (int e = 0; e < 2; e++) {
    const int u = e == 0 ? e0 : e1;
    if (u >= 0 && u < 2600) {
      const int fx = (fxs[e] + ((fvx[e] * u) / 1000)) >> 8;
      const int fy = (fys[e] + ((fvy[e] * u) / 1000)) >> 8;
      // a dark dart with a long tapering tail: three LEDs across at the head, two behind
      for (int q = 0; q < 12; q++) {
        const int sz = q < 3 ? 3 : 2;
        const int qx = fx - ((fvx[e] * q) >> 14) - (sz - 2), qy = fy - ((fvy[e] * q) >> 14) - (sz - 2);
        for (int dy = 0; dy < sz; dy++)
          for (int dx = 0; dx < sz; dx++) {
            const int X = qx + dx, Y = qy + dy;
            if (X >= 0 && X < W && Y >= 0 && Y < HZ) cov[Y * W + X] += 255 - q * 14;
          }
      }
    }
  }
  const int dq = dqs < 0 ? 0 : dqs;
  const int clw = 256 - ((dq * 230) >> 8);
  for (int b = 0; b < 6; b++) {
    CPH[b] = phase(t, CLM[b]);
    CPH2[b] = phase(t, CLM2[b]);
    COFF[b] = CLY[b] + ((SIN[phase(t, CLH[b])] * 5) >> 14);
    CAM[b] = (SIN[phase(t, CLN[b])] + 16384) >> 7;
  }
  for (int y = 0; y < H; y++) {
    const int c0 = COFF[RB[y]];
    const int d = y > c0 ? y - c0 : c0 - y;
    RWT[y] = (int16_t)(d >= 8 ? 0 : 256 - d * 32);
  }
  for (int b = 0; b < 6; b++)
    for (int x = 0; x < W; x++) {
      const int w1 = (((SIN[(CPH[b] + x * CLK[b]) & 1023] + 16384) >> 7) * CAM[b]) >> 8;
      const int w2 = (SIN[(CPH2[b] - x * CLK2[b]) & 1023] + 16384) >> 7;
      const int v = (w1 * (128 + (w2 >> 1))) >> 7;
      CV[b * W + x] = (uint8_t)(v > 255 ? 255 : v);
    }
  const int gcol = 256 - ((dq * 200) >> 8);
  const int starA = dq > 128 ? (dq - 128) * 2 : 0;
  for (int y = 0; y < H; y++) {
    const int r0 = SKR[y], g0 = SKG[y], b0 = SKB[y];
    const int gy = GLY[y];
    const int cb = RB[y], cw = RWT[y];
    for (int x = 0; x < W; x++) {
      int r, g, b;
      if (y >= HZ - RIDGE[x]) {
        r = r0 >> 5;
        g = g0 >> 5;
        b = b0 >> 4;
      } else {
        const int gl = (((GLX[x] * gy) >> 8) * gcol) >> 8;
        r = r0 + ((gl * 90) >> 8);
        g = g0 + ((gl * 70) >> 8);
        b = b0 + ((gl * 20) >> 8);
        if (cw > 0) {
          const int c = (((CV[cb * W + x] * cw) >> 8) * clw) >> 8;
          r += (c * 150) >> 8;
          g += (c * 70) >> 8;
          b += (c * 60) >> 8;
        }
        if (starA > 0 && x >= MX - 10 && y >= MY - 10 && y < MY + 30) {
          const int hm = (HALO[(y - MY + 10) * 40 + x - MX + 10] * starA) >> 8;
          r += ((120 - r) * hm) >> 9;
          g += ((130 - g) * hm) >> 9;
          b += ((190 - b) * hm) >> 9;
        }
        if (starA > 0 && x >= MX && x < MX + 20 && y >= MY && y < MY + 20) {
          const int m = (MOON[(y - MY) * 20 + x - MX] * starA) >> 8;
          r += ((236 - r) * m) >> 8;
          g += ((230 - g) * m) >> 8;
          b += ((200 - b) * m) >> 8;
        }
        const int cv = cov[y * W + x];
        const int k = cv > 255 ? 255 : cv;
        r = (r * (256 - k)) >> 8;
        g = (g * (256 - k)) >> 8;
        b = (b * (256 - k)) >> 8;
      }
      r = r > 255 ? 255 : r;
      g = g > 255 ? 255 : g;
      b = b > 255 ? 255 : b;
      PFCanvas::setPixel(x, y, (uint8_t)r, (uint8_t)g, (uint8_t)b);
    }
  }
  if (starA > 0) {
    for (int i = 0; i < 24; i++) {
      const bool onMoon = STX[i] >= MX && STX[i] < MX + 20 && STY[i] >= MY && STY[i] < MY + 20;
      if (!onMoon && cov[STY[i] * W + STX[i]] == 0) {
        const int tw = 160 + ((int)(hashv(i, tk >> 3, 9) & 3u) << 5);
        const int v = (starA * tw) >> 9;
        PFCanvas::setPixel(STX[i], STY[i], (uint8_t)((200 * v) >> 8), (uint8_t)((210 * v) >> 8), (uint8_t)((255 * v) >> 8));
      }
    }
  }
  PFCanvas::present();
}

}  // namespace EveningRoost
