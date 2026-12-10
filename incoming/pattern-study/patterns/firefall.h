// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Firefall
// Author:  patternflow-lab
// Lineage: The Firefall of Horsetail Fall in Yosemite, which glows orange for a few minutes on some evenings in February when the setting sun slips under the clouds (from memory); the water's path is the wind's history integrated over the time each drop has been falling, original, pattern round 384
// Twin:    incoming/pattern-study/patterns/firefall.js (the JavaScript is the source of truth)
//
// The device's copy of Firefall, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. setup() builds the tables once, with no libm: the 64 by 64 noise,
// the water's 512 by 64 streak table, the cliff's lightness, and the colour
// ramps. Three buffers come from PFMem, 44 KB. After setup() nothing is
// allocated and no libm call runs. The wind and the flow are sampled sixteen
// times a second into rings, and each frame the running sums of the wind give
// every row of the fall its sideways place: the wind of the time that row's
// water has been falling, so a gust travels down the ribbon at the speed of
// the water. A frame then does a few table reads per row (place, width,
// thickness, where the sun reaches, which streaks it reads) and per LED a
// table read for the rock, and in the ribbon's width four more for the
// streaks. The mist at the foot is worked out in the last 38 rows only, and a
// ledge's spray in the rows around it. The clouds are two noise fields read at
// a point every four LEDs, one frame in four, and each row interpolates that
// grid once so an LED only reads the result. All arithmetic is integer and the
// clocks are 32-bit integers that wrap by themselves.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace Firefall {
const char* NAME = "Firefall";
const char* const KNOB_LABELS[4] = {"Wind", "Flow", "Sunline", "Tiers"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int CX = 32;  // the column the fall starts in
constexpr int Y0 = 24;  // the row it leaves the lip
constexpr int YB = 112;  // the row it lands
constexpr int LEN = YB - Y0;
constexpr int NS = 96;  // samples of wind kept, sixteen a second

// knobs, opening where the Lab opens them
float windK = 0.0f;
float flowK = 2.0f;
float sunK = 0.0f;
float tierK = 0.06f;

int16_t SIN[1024];  // Q14, 1024 steps a turn
uint8_t RIM[FRAME_W];  // the row the cliff's top edge is on, by column
uint8_t SMT[257];
uint8_t PROF[384];  // the ribbon's density across, by Q8 fraction of its half width
uint8_t HAL[256];  // the glow the water throws on the rock, by half LEDs from its middle
uint8_t MST[512];  // the mist's shape by squared distance in Q8
uint8_t DRP[LEN + 1];  // how far the wind has had hold of the water, by rows fallen
int32_t IDXQ[LEN + 1];  // sixteenths of a second a drop has fallen in Q8, by rows fallen
uint8_t WLR[256];  // lit water: colour by brightness
uint8_t WLG[256];
uint8_t WLB[256];
uint8_t WCR[256];  // water in shadow
uint8_t WCG[256];
uint8_t WCB[256];
uint8_t KCR[256];  // rock in shadow
uint8_t KCG[256];
uint8_t KCB[256];
uint8_t KWR[256];  // rock the sun reaches
uint8_t KWG[256];
uint8_t KWB[256];
int32_t SUNX[FRAME_W];  // how much of the low sun reaches the cliff, by column, Q8
int32_t TOFF[5];  // where each tier starts, Q8 LEDs from the middle
int32_t TTM[5];  // each tier's own stretch of the streak table

int32_t WR[128];  // the wind, a ring of samples
int32_t FR[128];  // the flow at the lip, a ring of samples
int32_t PW[NS + 2];  // running sums of the wind, newest first
int32_t XC[FRAME_H];  // where the ribbon is in this row, Q8 LEDs
int32_t HW[FRAME_H];  // its half width, Q8
int32_t INV[FRAME_H];
int32_t DEN[FRAME_H];  // how much water there is in this row
int32_t LGT[FRAME_H];  // how much sun reaches the water in this row, after the clouds
int32_t LBR[FRAME_H];  // how far the sun's edge has let the cliff light up in this row, before the clouds
int32_t DG[17 * 33];  // where the clouds let the sun onto the cliff, a point every four LEDs, 0 to 255
int32_t VG[33];  // the cloud field down the fall's column, a point every four rows
int32_t RW[17];  // the DG row for the row being drawn
int32_t QR[64];  // how much sun lands on the cliff in each column of the row being drawn
int32_t LSH[FRAME_H];  // how light or dark the cliff is on this row where a ledge juts out, Q8
static const int LEDGE[12] = {300, 340, 370, 370, 300, 130, 120, 150, 185, 215, 240, 252};  // from three rows above a ledge to eight below
int32_t SPS[FRAME_H];  // the spray a ledge throws up, by row
int32_t SPX[FRAME_H];  // and where it is, Q8
int32_t TR0[FRAME_H];  // the row's place in the streak table
int32_t TR1[FRAME_H];
int32_t TFR[FRAME_H];
uint8_t RK[FRAME_H];  // 0 rock and sky, 1 the fall, 2 a ledge
int32_t LDA[FRAME_H];  // for a ledge row, where the water that landed on it is, Q8
int32_t LDB[FRAME_H];  // and where the next drop starts
int32_t EY2[FRAME_H];  // the mist's squared distance down the plume, Q8
int32_t SKR[40];
int32_t SKG[40];
int32_t SKB[40];

static const int WLIT[6][4] = {{0, 96, 30, 14}, {60, 176, 70, 22}, {120, 246, 128, 38}, {180, 255, 186, 68}, {230, 255, 228, 138}, {255, 255, 248, 212}};
static const int WSHD[4][4] = {{0, 22, 32, 58}, {90, 70, 98, 146}, {180, 148, 184, 222}, {255, 216, 232, 252}};
static const int RSHD[4][4] = {{0, 3, 4, 10}, {90, 11, 14, 32}, {180, 22, 27, 54}, {255, 44, 52, 80}};
static const int SWARM[4][4] = {{0, 14, 16, 56}, {110, 72, 38, 92}, {200, 214, 104, 70}, {256, 255, 164, 62}};
static const int SCOOL[2][4] = {{0, 10, 12, 38}, {256, 52, 70, 120}};
static const int RSUN[4][4] = {{0, 24, 8, 8}, {90, 118, 46, 20}, {180, 222, 108, 36}, {255, 255, 178, 70}};

static uint8_t* TN2 = nullptr;  // smooth noise on a torus 64 texels across
static uint8_t* WT = nullptr;  // the water's streaks: 512 sixteenths of a second by 64 lanes
static uint8_t* ROCK = nullptr;  // the cliff face's lightness

static uint32_t rs = 1u;
static uint32_t rnd() {
  rs ^= rs << 13;
  rs ^= rs >> 17;
  rs ^= rs << 5;
  return rs;
}

// state
bool built = false;
uint32_t tms = 0u, tr = 0u;
int clkFr = 0, clkN = 0;
int wS = 80, wLean = 0;
int gNext = 0, gStart = 0, gDur = 0, gAmp = 0;
int sNext = 0, sStart = 0, sDur = 0, sAmp = 0;
int nT = 1;
int rockLit = 0, skyWarm = 128;
int xi = 8192, mstr = 128, mwx = 2400, minv = 7000, mx = 0, mdx = 0, spw = 2400, spi = 7000, cf = 0, hg = 252;

static int CR = 0, CG = 0, CB = 0;

static uint32_t hashv(int x, int y, int s) {
  uint32_t h = (uint32_t)x * 0x27d4eb2du ^ (uint32_t)y * 0x165667b1u ^ (uint32_t)s * 0x9e3779b1u;
  h = (h ^ (h >> 15)) * 0x85ebca6bu;
  h = (h ^ (h >> 13)) * 0xc2b2ae35u;
  return h ^ (h >> 16);
}

// value noise on a torus of P cells, 0 to 255
static int vnoise(int tx, int ty, int P, int s) {
  const int gx = tx * P, gy = ty * P;
  const int ix = gx >> 8, iy = gy >> 8;
  int fx = gx & 255, fy = gy & 255;
  fx = (fx * fx * (768 - 2 * fx)) >> 16;
  fy = (fy * fy * (768 - 2 * fy)) >> 16;
  const int ix1 = ix + 1 == P ? 0 : ix + 1;
  const int iy1 = iy + 1 == P ? 0 : iy + 1;
  const int a = (int)(hashv(ix, iy, s) & 255u), b = (int)(hashv(ix1, iy, s) & 255u);
  const int c = (int)(hashv(ix, iy1, s) & 255u), d = (int)(hashv(ix1, iy1, s) & 255u);
  const int top = a * (256 - fx) + b * fx;
  const int bot = c * (256 - fx) + d * fx;
  return (top * (256 - fy) + bot * fy) >> 16;
}

// value noise on the plane at Q8 lattice coordinates, no wrap, 0 to 255
static int vq(int xq, int yq, int s) {
  const int ix = xq >> 8, iy = yq >> 8;
  int fx = xq & 255, fy = yq & 255;
  fx = (fx * fx * (768 - 2 * fx)) >> 16;
  fy = (fy * fy * (768 - 2 * fy)) >> 16;
  const int a = (int)(hashv(ix, iy, s) & 255u), b = (int)(hashv(ix + 1, iy, s) & 255u);
  const int c = (int)(hashv(ix, iy + 1, s) & 255u), d = (int)(hashv(ix + 1, iy + 1, s) & 255u);
  const int top = a * (256 - fx) + b * fx;
  const int bot = c * (256 - fx) + d * fx;
  return (top * (256 - fy) + bot * fy) >> 16;
}

// value noise along a clock: p is a phase in Q16 cells that wraps with the 32-bit clock, 0 to 255
static int nz1(uint32_t u, int s) {
  const uint32_t i = u >> 16;
  int f = (int)((u & 0xffffu) >> 8);
  f = (f * f * (768 - 2 * f)) >> 16;
  const int a = (int)(hashv((int)i, 0, s) & 255u), b = (int)(hashv((int)((i + 1u) & 0xffffu), 0, s) & 255u);
  return (a * (256 - f) + b * f) >> 8;
}

static int isqrt(int v) {
  int r = 0;
  while ((r + 1) * (r + 1) <= v) r++;
  return r;
}

static int smooth(int v) {
  v = v < 0 ? 0 : v > 256 ? 256 : v;
  return (v * v * (768 - 2 * v)) >> 16;
}

// piecewise linear through keys {x, r, g, b} ascending
static void ramp(const int (*keys)[4], int n, int x) {
  if (x <= keys[0][0]) {
    CR = keys[0][1];
    CG = keys[0][2];
    CB = keys[0][3];
    return;
  }
  for (int i = 1; i < n; i++) {
    if (x <= keys[i][0]) {
      const int* k0 = keys[i - 1];
      const int* k1 = keys[i];
      const int f = ((x - k0[0]) * 256) / (k1[0] - k0[0]);
      CR = k0[1] + (((k1[1] - k0[1]) * f) >> 8);
      CG = k0[2] + (((k1[2] - k0[2]) * f) >> 8);
      CB = k0[3] + (((k1[3] - k0[3]) * f) >> 8);
      return;
    }
  }
  CR = keys[n - 1][1];
  CG = keys[n - 1][2];
  CB = keys[n - 1][3];
}

static void buildTables() {
  for (int i = 0; i <= 256; i++) SMT[i] = (uint8_t)(smooth(i) > 255 ? 255 : smooth(i));
  for (int u = 0; u < 384; u++) {
    int p = (65536 - u * u) >> 8;
    if (p < 0) p = 0;
    const int q = (p * p) >> 8;
    PROF[u] = (uint8_t)(q > 255 ? 255 : q);
  }
  for (int i = 0; i < 256; i++) {
    const int cut = 256 - smooth(((i - 14) * 256) / 26);
    HAL[i] = (uint8_t)((((255 * 120) / (120 + i * i)) * cut) >> 8);
  }
  for (int d = 0; d <= LEN; d++) DRP[d] = (uint8_t)(smooth((d * 256) / 18) > 255 ? 255 : smooth((d * 256) / 18));
  for (int i = 0; i < 512; i++) {
    const int s = smooth(256 - i);
    MST[i] = (uint8_t)(s > 255 ? 255 : s);
  }
  for (int d = 0; d <= LEN; d++) IDXQ[d] = isqrt(59 * d * 65536);
  for (int i = 0; i < 256; i++) {
    ramp(WLIT, 6, i);
    WLR[i] = (uint8_t)CR; WLG[i] = (uint8_t)CG; WLB[i] = (uint8_t)CB;
    ramp(WSHD, 4, i);
    WCR[i] = (uint8_t)CR; WCG[i] = (uint8_t)CG; WCB[i] = (uint8_t)CB;
    ramp(RSHD, 4, i);
    KCR[i] = (uint8_t)CR; KCG[i] = (uint8_t)CG; KCB[i] = (uint8_t)CB;
    ramp(RSUN, 4, i > 205 ? 255 : i + 50);
    KWR[i] = (uint8_t)CR; KWG[i] = (uint8_t)CG; KWB[i] = (uint8_t)CB;
  }
  for (int y = 0; y < 64; y++) {
    for (int x = 0; x < 64; x++) TN2[y * 64 + x] = (uint8_t)((vnoise(x * 4, y * 4, 8, 61) * 3 + vnoise(x * 4, y * 4, 16, 62)) >> 2);
  }
  // the streaks: for each lane a smooth run of values over 32 seconds that closes on itself
  for (int ln = 0; ln < 64; ln++) {
    for (int t = 0; t < 512; t++) {
      const int i1 = t >> 3, f1 = (t & 7) * 32;
      const int s1 = (f1 * f1 * (768 - 2 * f1)) >> 16;
      const int a1 = (int)(hashv(i1, ln, 71) & 255u), b1 = (int)(hashv((i1 + 1) & 63, ln, 71) & 255u);
      const int n1 = (a1 * (256 - s1) + b1 * s1) >> 8;
      const int i2 = t >> 2, f2 = (t & 3) * 64;
      const int s2 = (f2 * f2 * (768 - 2 * f2)) >> 16;
      const int a2 = (int)(hashv(i2, ln, 72) & 255u), b2 = (int)(hashv((i2 + 1) & 127, ln, 72) & 255u);
      const int n2 = (a2 * (256 - s2) + b2 * s2) >> 8;
      int v = ((n1 * 2 + n2) / 3) - 70;
      v = v * 3;
      WT[t * 64 + ln] = (uint8_t)(v < 0 ? 0 : v > 255 ? 255 : v);
    }
  }
  // the cliff: streaks where water has run, laid over blocks and strata
  for (int y = 0; y < FRAME_H; y++) {
    for (int x = 0; x < FRAME_W; x++) {
      const int a = vq(x * 190, y * 21, 51);
      const int b = vq(x * 60, y * 40, 52);
      const int c = vq(x * 20, y * 90, 54);
      const int g = vq(x * 500, y * 420, 53);
      int v = ((a * 4 + b * 2 + c + g) / 8) - 112;
      v = 64 + v * 2;
      ROCK[y * FRAME_W + x] = (uint8_t)(v < 0 ? 0 : v > 255 ? 255 : v);
    }
  }
  for (int x = 0; x < FRAME_W; x++) {
    int r = 17 + ((vnoise((x * 4) & 255, 10, 7, 31) - 128) >> 4);
    const int dx = x > CX ? x - CX : CX - x;
    if (dx <= 2) r = Y0;
    else if (dx <= 4) r = r < Y0 - 3 ? Y0 - 3 : r;
    RIM[x] = (uint8_t)r;
  }
  for (int x = 0; x < FRAME_W; x++) SUNX[x] = 256 - ((x * 100) >> 6);
}

static void pushSample(int n) {
  // gusts
  if (gDur == 0 && n >= gNext) {
    gStart = n;
    gDur = 24 + (int)(rnd() % 32u);
    const int amp = 60 + ((wS * 100) >> 8) + (int)(rnd() % 40u);
    const int al = wLean < 0 ? -wLean : wLean;
    int sign;
    if (al > 20) sign = wLean < 0 ? -1 : 1;
    else sign = (rnd() & 1u) ? 1 : -1;
    gAmp = sign * amp;
  }
  int g = 0;
  if (gDur != 0) {
    const int i = n - gStart;
    if (i >= gDur) {
      gDur = 0;
      gNext = n + 80 + (((240 - wS) * 200) >> 8) + (int)(rnd() % 240u);
    } else {
      g = (SIN[(i * 512) / gDur] * gAmp) >> 14;
    }
  }
  const int n1 = nz1((uint32_t)n * 3724u, 41);
  const int n2 = nz1((uint32_t)n * 1138u, 42);
  const int n3 = nz1((uint32_t)n * 9300u, 43);
  const int n4 = nz1((uint32_t)n * 90u, 44);  // the breeze's own slow turning, a lull and a lean every minute or so
  WR[n & 127] = wLean + (((n1 - 128) * wS) >> 8) + (((n2 - 128) * wS) >> 9) + (((n3 - 128) * wS) >> 10) + (((n4 - 128) * 80) >> 8) + g;
  // surges in the flow
  if (sDur == 0 && n >= sNext) {
    sStart = n;
    sDur = 36 + (int)(rnd() % 40u);
    sAmp = 130 + (int)(rnd() % 120u);
  }
  int sg = 0;
  if (sDur != 0) {
    const int i = n - sStart;
    if (i >= sDur) {
      sDur = 0;
      sNext = n + 300 + (int)(rnd() % 500u);
    } else {
      sg = (SIN[(i * 512) / sDur] * sAmp) >> 14;
    }
  }
  const int f1 = nz1((uint32_t)n * 2300u, 47);
  const int f2 = nz1((uint32_t)n * 7800u, 48);
  FR[n & 127] = 256 + (((f1 - 128) * 90) >> 8) + (((f2 - 128) * 40) >> 8) + sg;
}

// bilinear read of the 64 by 64 noise at Q8 texel coordinates
static int samp2(int xq, int yq) {
  const int ix = (xq >> 8) & 63, iy = (yq >> 8) & 63;
  const int ix1 = (ix + 1) & 63, iy1 = (iy + 1) & 63;
  const int fx = xq & 255, fy = yq & 255;
  const int top = TN2[iy * 64 + ix] * (256 - fx) + TN2[iy * 64 + ix1] * fx;
  const int bot = TN2[iy1 * 64 + ix] * (256 - fx) + TN2[iy1 * 64 + ix1] * fx;
  return (top * (256 - fy) + bot * fy) >> 16;
}

void setup() {
  // Bhaskara's rational sine in integers, so the table matches the browser's bit for bit
  for (int i = 0; i < 512; i++) {
    const int64_t v = (int64_t)i * (512 - i);
    const int q = (int)((v * 262144) / (1310720 - 4 * v));
    SIN[i] = (int16_t)q;
    SIN[i + 512] = (int16_t)(-q);
  }
  if (!TN2) TN2 = (uint8_t*)PFMem::alloc(4096);
  if (!WT) WT = (uint8_t*)PFMem::alloc((size_t)512 * 64);
  if (!ROCK) ROCK = (uint8_t*)PFMem::alloc((size_t)FRAME_W * FRAME_H);
  if (!TN2 || !WT || !ROCK) return;
  rs = esp_random() | 1u;
  for (int i = 0; i < 8; i++) rnd();
  tms = 0u;
  tr = 0u;
  wS = 80;
  wLean = 0;
  gNext = 0;
  gStart = 0;
  gDur = 0;
  gAmp = 0;
  sNext = 0;
  sStart = 0;
  sDur = 0;
  sAmp = 0;
  nT = 1;
  rockLit = 0;
  skyWarm = 128;
  xi = 8192;
  mstr = 128;
  mwx = 2400;
  cf = 0;
  minv = 7000;
  mx = 0;
  mdx = 0;
  buildTables();
  for (int i = 0; i < 5; i++) {
    if (i == 0) TOFF[i] = 0;
    else TOFF[i] = ((int)(rnd() % 13u) - 6) * 256;
    TTM[i] = (int)(rnd() & 511u) << 8;
  }
  gNext = 1040 + (int)(rnd() % 120u);
  sNext = 1200 + (int)(rnd() % 300u);
  clkN = 904;
  clkFr = 0;
  for (int n = 905; n <= 1000; n++) {
    clkN = n;
    pushSample(n);
  }
  built = true;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &windK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &flowK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &sunK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &tierK, 0.0f, 1.0f, 1.0f / 48.0f);
  if (!built || !TN2 || !WT || !ROCK) return;
  const int lean = PFMath::ifloor(windK * 100.0f);
  const int absLean = lean < 0 ? -lean : lean;
  const int S = 80 + ((absLean * 160) / 100);
  const int fl = PFMath::ifloor(flowK * 64.0f);
  const int fa = 56 + ((fl * 200) >> 8) > 255 ? 255 : 56 + ((fl * 200) >> 8);
  const int tiers = PFMath::ifloor(tierK * 5.0f);
  const int nTiers = 1 + (tiers > 4 ? 4 : tiers);
  const int s3 = PFMath::ifloor(sunK * 128.0f);
  const uint32_t us = (uint32_t)(dt * 1000000.0f + 0.5f);
  tr += us;
  uint32_t msu = tr / 1000u;
  tr -= msu * 1000u;
  if (msu > 250u) msu = 250u;
  tms += msu;
  const uint32_t t = tms;
  const int ms = (int)msu;
  wS = S;
  wLean = lean;
  nT = nTiers;
  hg = 96 + fa;  // the glow on the rock grows with the flow

  // the wind and the flow are sampled sixteen times a second
  const int acc = clkFr + ((ms * 1049) >> 8);
  const int steps = acc >> 8;
  clkFr = acc & 255;
  for (int k = 0; k < steps; k++) {
    clkN++;
    pushSample(clkN);
  }
  const int n = clkN;
  const int fr = clkFr;  // how far into the newest sample the clock is
  PW[0] = 0;
  for (int j = 0; j < NS; j++) PW[j + 1] = PW[j] + WR[(n - j) & 127];
  const int w0 = WR[n & 127];

  // where the sun's edge lies, and the clouds that cut it
  int tm;
  if (s3 < 0) tm = 24 + (((s3 + 128) * 96) >> 7);
  else tm = 120 + ((s3 * 40) >> 7);
  tm += (SIN[(t * 61u >> 16) & 1023u] * 8) >> 14;
  tm += (SIN[(t * 97u >> 16) & 1023u] * 5) >> 14;
  rockLit = 200 + (s3 > 0 ? -((s3 * 100) >> 7) : (s3 * 200) >> 7);
  skyWarm = 80 + (((s3 + 128) * 170) >> 8);
  const int cphA = (int)(t * 4800u >> 16);  // a texel in three and a half seconds
  const int cphB = (int)(t * 6600u >> 16);
  const int cphC = (int)(t * 3000u >> 16);
  // clouds: two drifting fields, read every four LEDs. The sun lands on the cliff where they thin.
  const int thr = 128 - ((s3 * 54) >> 7);
  const bool grid = (cf & 3) == 0;  // the clouds creep, so the field is read one frame in four
  cf = (cf + 1) & 3;
  for (int gy = 0; gy <= 32 && grid; gy++) {
    for (int gx = 0; gx <= 16; gx++) {
      const int n1 = samp2(gx * 900 + cphA - lean * 20, gy * 720 + cphC);
      const int n2 = samp2(gx * 1400 + 1024 - cphB - lean * 32, gy * 1100 + 4096 + (cphA >> 1));
      const int v = (n1 * 3 + n2 * 2) / 5;
      int d = (v - thr) * 6;
      d = d < 0 ? 0 : d > 255 ? 255 : d;
      DG[gy * 17 + gx] = (d * SUNX[gx > 15 ? 63 : gx * 4]) >> 8;
      if (gx == 8) VG[gy] = v;
    }
  }
  for (int y = 0; y < FRAME_H; y++) {
    const int v = (((tm - y) * 256) / 14) + 128;
    const int lb = SMT[v < 0 ? 0 : v > 256 ? 256 : v];
    const int gy = y >> 2, fy = y & 3;
    const int cv = (VG[gy] * (4 - fy) + VG[gy + 1] * fy) >> 2;
    int cn = (100 - cv) * 8;
    cn = cn < 0 ? 0 : cn > 255 ? 255 : cn;
    LGT[y] = (lb * (256 - ((cn * 235) >> 8))) >> 8;
    LBR[y] = lb;
  }

  // the rows: where the water is, how wide, how thick, and which bit of the streak table it reads
  for (int y = 0; y < FRAME_H; y++) RK[y] = 0;
  const int hwBase = 150 + fa * 3;
  const int hwSlope = 6 + (fa >> 5);
  const int brk = ((256 - fa) * 3) >> 1;
  const int dnf = fa + (fa < 156 ? ((156 - fa) * 100) >> 7 : 0);  // a thin fall still shines
  for (int i = 0; i < nT; i++) {
    const int a = Y0 + ((i * LEN) / nT);
    const int b = Y0 + (((i + 1) * LEN) / nT);
    const int offq = TOFF[i];
    for (int y = a; y < b; y++) {
      const int d = y - a;
      RK[y] = 1;
      const int h8 = IDXQ[d] - fr;
      int c, fe;
      if (h8 <= 0) {
        c = 0;
        fe = FR[n & 127];
      } else if (h8 <= fr) {
        c = (h8 * w0) >> 8;
        fe = FR[n & 127];
      } else {
        const int g8 = h8 - fr;
        const int kk = g8 >> 8, ff = g8 & 255;
        c = ((fr * w0) >> 8) + PW[kk + 1] - PW[1] + ((WR[(n - kk - 1) & 127] * ff) >> 8);
        const int k = h8 >> 8, f2 = h8 & 255;
        fe = (FR[(n - k) & 127] * (256 - f2) + FR[(n - k - 1) & 127] * f2) >> 8;
      }
      XC[y] = CX * 256 + offq + ((((c * 10) >> 4) * DRP[d]) >> 8);
      const int hw = hwBase + ((d * hwSlope * 256) >> 8) + (fe > 256 ? ((fe - 256) * 3) : 0);
      HW[y] = hw;
      INV[y] = (1 << 24) / hw;
      int dn = (dnf * fe) >> 8;
      dn = (dn * (256 - ((d * brk) >> 8))) >> 8;
      dn = dn > 255 ? 255 : dn < 0 ? 0 : dn;
      if (b - y <= 8) dn = (dn * ((b - y) * 28 + 32)) >> 8;
      DEN[y] = dn;
      const uint32_t s8u = ((uint32_t)n << 8) + (uint32_t)fr - (uint32_t)IDXQ[d] + (uint32_t)TTM[i];
      const int s8 = (int)s8u;
      TR0[y] = ((s8 >> 8) & 511) * 64;
      TR1[y] = (((s8 >> 8) + 1) & 511) * 64;
      TFR[y] = s8 & 255;
    }
    if (i > 0) {
      // a ledge: the water that landed spreads along it to where the next drop starts
      RK[a - 1] = 2;
      RK[a] = 2;
      LDA[a - 1] = XC[a - 2];
      LDB[a - 1] = XC[a + 1];
      LDA[a] = XC[a - 2];
      LDB[a] = XC[a + 1];
    }
  }

  // sky rows
  for (int y = 0; y < 40; y++) {
    const int tt = y >= 22 ? 256 : (y * 256) / 22;
    ramp(SWARM, 4, tt);
    const int wr = CR, wg = CG, wbv = CB;
    ramp(SCOOL, 2, tt);
    SKR[y] = CR + (((wr - CR) * skyWarm) >> 8);
    SKG[y] = CG + (((wg - CG) * skyWarm) >> 8);
    SKB[y] = CB + (((wbv - CB) * skyWarm) >> 8);
  }

  // the mist where the water lands
  xi = XC[YB - 1];
  const int fb = FR[n & 127];
  int ms2 = (fa * 3 * (fb > 128 ? fb : 128)) >> 9;
  ms2 = ms2 > 400 ? 400 : ms2;
  mstr = ms2;
  mwx = 900 + fa * 12;
  minv = (1 << 24) / mwx;
  const int rup = 8 + ((fa * 10) >> 8);
  const int rdn = 12 + ((fa * 10) >> 8);
  for (int y = 90; y < FRAME_H; y++) {
    const int dy = y - 108;
    const int ey = dy < 0 ? ((-dy * 256) / rup) : ((dy * 256) / rdn);
    EY2[y] = (ey * ey) >> 8;
  }
  // spray where the water lands on a ledge, and the rock that juts out there
  for (int y = 0; y < FRAME_H; y++) {
    SPS[y] = 0;
    LSH[y] = 256;
  }
  spw = 2400 + fa * 10;
  spi = (1 << 24) / spw;
  int sps = (ms2 * 300) >> 8;
  if (sps > 260) sps = 260;
  for (int i = 1; i < nT; i++) {
    const int a = Y0 + ((i * LEN) / nT);
    const int sx = XC[a - 2];
    for (int k = 0; k < 12; k++) LSH[a - 3 + k] = LEDGE[k];
    for (int dy = -16; dy <= 9; dy++) {
      const int s = ((dy < 0 ? (16 + dy) * 16 : 252 - dy * 28) * sps) >> 8;
      if (s > SPS[a + dy]) {
        SPS[a + dy] = s;
        SPX[a + dy] = sx;
      }
    }
  }
  mx = (int)(t * 40000u >> 16);
  mdx = (SIN[(t * 733u >> 16) & 1023u] * 600) >> 14;
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!built || !TN2 || !WT || !ROCK) {
    PFCanvas::present();
    return;
  }
  for (int y = 0; y < FRAME_H; y++) {
    const int rk = RK[y];
    const int light = LGT[y];
    const int xc = XC[y];
    const int hw = HW[y];
    const int inv = INV[y];
    const int dn0 = DEN[y];
    const int lr = (LBR[y] * rockLit) >> 8;
    int nzx = -1, nzv = 0, qx = -1, qv = 0, skx = -1, skv = 0;
    const int sp = SPS[y];
    int slo = 64, shi = -1;  // the columns a ledge's spray can reach in this row
    int vr = 0, vg = 0, vb = 0;  // and its colour in this row's light
    if (sp > 0) {
      vr = (WLR[170] * light + WCR[170] * (256 - light)) >> 8;
      vg = (WLG[170] * light + WCG[170] * (256 - light)) >> 8;
      vb = (WLB[170] * light + WCB[170] * (256 - light)) >> 8;
      slo = (SPX[y] - spw - 256) >> 8;
      shi = (SPX[y] + spw + 256) >> 8;
      if (slo < 0) slo = 0;
      if (shi > 63) shi = 63;
    }
    int mlo = 64, mhi = -1;  // the columns the mist can reach in this row
    if (y >= 90) {
      mlo = (xi - mwx - 512) >> 8;
      mhi = (xi + mwx + 512) >> 8;
      if (mlo < 0) mlo = 0;
      if (mhi > 63) mhi = 63;
    }
    if (lr > 0) {
      const int gy = y >> 2, fy = y & 3;
      for (int g = 0; g < 17; g++) RW[g] = (((DG[gy * 17 + g] * (4 - fy) + DG[gy * 17 + 17 + g] * fy) >> 2) * lr) >> 8;
      for (int g = 0; g < 16; g++) {
        const int a = RW[g], b = RW[g + 1], x4 = g * 4;
        QR[x4] = a;
        QR[x4 + 1] = (a * 3 + b) >> 2;
        QR[x4 + 2] = (a + b) >> 1;
        QR[x4 + 3] = (a + b * 3) >> 2;
      }
    }
    const int t0 = TR0[y], t1 = TR1[y], tf = TFR[y];
    const int hdn = (((dn0 * light) >> 8) * hg) >> 8;
    const int lsh = LSH[y];
    for (int x = 0; x < FRAME_W; x++) {
      int r, g, b;
      if (y < Y0 && y < RIM[x]) {  // no cliff top reaches below the lip's row
        // sky
        const int sy = y < 40 ? y : 39;
        if ((x & 62) != skx) {
          skx = x & 62;
          skv = samp2(skx * 70 + (mx >> 3), y * 150 + 2000);
        }
        const int sn = 120 + (skv >> 1);
        r = (SKR[sy] * sn) >> 8;
        g = (SKG[sy] * sn) >> 8;
        b = (SKB[sy] * sn) >> 8;
      } else {
        const int lum = ROCK[y * FRAME_W + x];
        r = KCR[lum];
        g = KCG[lum];
        b = KCB[lum];
        if (lr > 0) {
          const int q = QR[x];
          if (q > 0) {
            r += (KWR[lum] * q) >> 8;
            g += (KWG[lum] * q) >> 8;
            b += (KWB[lum] * q) >> 8;
          }
        }
        if (rk != 0) {
          const int dxq = x * 256 + 128 - xc;
          const int a = dxq < 0 ? -dxq : dxq;
          if (lsh != 256) {
            const int ws = 256 - (a >> 5);
            if (ws > 0) {
              const int f = 256 + (((lsh - 256) * ws) >> 8);
              r = (r * f) >> 8;
              g = (g * f) >> 8;
              b = (b * f) >> 8;
            }
          }
          // glow on the rock
          if (a < 5120) {
            const int h = (HAL[a >> 7] * hdn) >> 9;
            if (h > 0) {
              const int hr = (h * (96 + (lum >> 1))) >> 8;
              r += hr;
              g += (hr * 115) >> 8;
              b += (hr * 28) >> 8;
            }
          }
          if (rk == 2) {
            const int lo = (LDA[y] < LDB[y] ? LDA[y] : LDB[y]) - 512;
            const int hi = (LDA[y] < LDB[y] ? LDB[y] : LDA[y]) + 512;
            const int xq = x * 256 + 128;
            if (xq > lo && xq < hi) {
              const int e2 = xq < lo + 768 ? xq - lo : xq > hi - 768 ? hi - xq : 768;
              const int fb = (e2 * 255) / 768;
              const int fl = WT[t0 + ((x * 3) & 63)];
              int wbf = 96 + (fl >> 2) + (fb >> 2);
              wbf = wbf > 255 ? 255 : wbf;
              const int fr = (WLR[wbf] * light + WCR[wbf] * (256 - light)) >> 8;
              const int fg = (WLG[wbf] * light + WCG[wbf] * (256 - light)) >> 8;
              const int fbl = (WLB[wbf] * light + WCB[wbf] * (256 - light)) >> 8;
              const int al = (fb * 230) >> 8;
              r = (r * (256 - al) + fr * al) >> 8;
              g = (g * (256 - al) + fg * al) >> 8;
              b = (b * (256 - al) + fbl * al) >> 8;
            }
          }
          if (a < ((hw * 346) >> 8)) {
            const int lq = dxq + 40 * 256;
            const int ln = lq >> 8, lf = lq & 255;
            const int a00 = WT[t0 + ln], a10 = WT[t0 + ln + 1], a01 = WT[t1 + ln], a11 = WT[t1 + ln + 1];
            const int top = a00 * (256 - lf) + a10 * lf;
            const int bot = a01 * (256 - lf) + a11 * lf;
            const int stk = ((top * (256 - tf) + bot * tf) >> 16);
            int uq = (a * inv) >> 16;
            uq += ((stk - 128) * 50) >> 8;
            const int pr = uq < 0 ? PROF[0] : uq > 383 ? 0 : PROF[uq];
            const int dn = (pr * dn0) >> 8;
            if (dn > 0) {
              int wb = (dn * (130 + ((stk * 150) >> 8))) >> 8;
              wb = wb > 255 ? 255 : wb;
              const int wr = (WLR[wb] * light + WCR[wb] * (256 - light)) >> 8;
              const int wg = (WLG[wb] * light + WCG[wb] * (256 - light)) >> 8;
              const int wbl = (WLB[wb] * light + WCB[wb] * (256 - light)) >> 8;
              int al = dn + (dn >> 1);
              al = al > 256 ? 256 : al;
              r = (r * (256 - al) + wr * al) >> 8;
              g = (g * (256 - al) + wg * al) >> 8;
              b = (b * (256 - al) + wbl * al) >> 8;
            }
          }
        }
      }
      if (x >= mlo && x <= mhi) {
        const int dxm = x * 256 + 128 - xi;
        const int am = dxm < 0 ? -dxm : dxm;
        const int ex = (am * minv) >> 16;
        const int e = ((ex * ex) >> 8) + EY2[y];
        if (e < 256) {
          if ((x & 62) != nzx) {
            nzx = x & 62;  // the mist's grain is wider than two LEDs, so a pair shares one read
            nzv = samp2(nzx * 100 + mdx + 5000, y * 100 + 20000 - mx);
          }
          int c = nzv * 3 - 250;
          c = c < 0 ? 0 : c > 255 ? 255 : c;
          const int e2 = e < 128 ? e * 2 : 256;
          const int core = e2 < 256 ? (MST[e2] * 70) >> 8 : 0;
          int m = ((((MST[e] * c) >> 8) + core) * mstr) >> 8;
          if (m > 255) m = 255;
          if (m > 0) {
            const int mb = 110 + (m >> 1);
            const int mr = (WLR[mb] * light + WCR[mb] * (256 - light)) >> 8;
            const int mg = (WLG[mb] * light + WCG[mb] * (256 - light)) >> 8;
            const int mbl = (WLB[mb] * light + WCB[mb] * (256 - light)) >> 8;
            r += (mr * m) >> 9;
            g += (mg * m) >> 9;
            b += (mbl * m) >> 9;
          }
        }
      }
      if (x >= slo && x <= shi) {
        const int dxs = x * 256 + 128 - SPX[y];
        const int ex = ((dxs < 0 ? -dxs : dxs) * spi) >> 16;
        const int e = (ex * ex) >> 8;
        if (e < 256) {
          if ((x & 62) != qx) {
            qx = x & 62;
            qv = samp2(qx * 100 + mdx + 12000, y * 100 + 26000 - mx);
          }
          int c = qv * 2 - 70;
          c = c < 0 ? 0 : c > 255 ? 255 : c;
          int m = ((((MST[e] * c) >> 8) + (MST[e] >> 1)) * sp) >> 8;
          if (m > 255) m = 255;
          r += (vr * m * 11) >> 12;
          g += (vg * m * 11) >> 12;
          b += (vb * m * 11) >> 12;
        }
      }
      PFCanvas::setPixel(x, y, (uint8_t)(r > 255 ? 255 : r), (uint8_t)(g > 255 ? 255 : g), (uint8_t)(b > 255 ? 255 : b));
    }
  }
  PFCanvas::present();
}
}  // namespace Firefall
