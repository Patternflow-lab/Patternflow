// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Novaya Zemlya
// Author:  patternflow-lab
// Lineage: original, pattern round 371; the Novaya Zemlya effect, named for the Sun that Willem Barentsz's crew saw two weeks too early there in 1597, where a duct of cold air bends light round the curve of the sea; the view rows are mapped to source rows by three smooth lenses of air and each colour takes its own lens strength, so the upper rim of the Sun goes blue-green
// Twin:    incoming/pattern-study/patterns/novaya-zemlya.js (the JavaScript is the source of truth)
//
// The device's copy of Novaya Zemlya, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. setup() builds the tables once: a sine, an easing curve, the lens
// profile u*exp(-u*u) from an integer exponential, the Sun's disc and glow by
// squared radius, the sky and sea by scene row, soft noise for the clouds, a
// glitter field, and two rings of ice. A 33 ms step moves a dozen wandering
// values, then for each of 128 rows works out the scene row that each of red,
// green and blue looks at (three lenses, one table read and a multiply each).
// A frame then paints each colour of each row on its own. A row with nothing
// in it, which is most of the sky and the dark sea, is one value written 64
// times. A row that meets the Sun, a cloud streak, the ice or the sea costs
// per LED a few table reads, the Sun's one squared radius, and a few blends.
// The copy to the panel skips an LED whose channels are all under 20. No libm
// call runs, nothing is allocated after setup(), and the statics come to about
// 22 KB beside the 24 KB frame from PFMem.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace NovayaZemlya {
const char* NAME = "Novaya Zemlya";
const char* const KNOB_LABELS[4] = {"Layers", "Sun", "Ice", "Hue"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int STEP_US = 33333;
constexpr int HS = 70;
constexpr int HSQ = HS << 8;
constexpr int R2MAX = 400;
constexpr int NW = 15;

// knobs, opening where the Lab opens them
float layersK = 0.0f;
float sunK = 2.0f;
float iceK = 0.0f;
float hueK = 0.06f;

int16_t SIN[1024];  // Q14, 1024 steps a turn
int16_t EASE[257];
int16_t GU[256];
uint8_t COV[R2MAX];
uint8_t DISC[3][R2MAX];
uint8_t GLOW[3][R2MAX];
int16_t HXT[R2MAX + 1];
uint8_t GRAD[3][FRAME_H];
int16_t CLB[16];
int16_t NZC[256];
uint8_t NZ2[64 * 128];
int16_t LITX[64];
int16_t PATH[64];
int16_t HBF[128], RKF[128], HBN[128], RKN[128], HFE[128], HNE[128];
uint8_t WAVP[FRAME_H];
int32_t SR[3][FRAME_H];
int16_t SHX[FRAME_H];
int32_t DD[FRAME_H];

// what wanders: init, low, high, shortest and longest stay in steps
const int WI[NW][5] = {
    {0, -8 * 256, 8 * 256, 500, 1300},
    {32 * 16, 26 * 16, 38 * 16, 400, 1100},
    {(HS - 3) * 256, (HS - 7) * 256, (HS + 1) * 256, 400, 1000},
    {(HS - 13) * 256, (HS - 21) * 256, (HS - 7) * 256, 450, 1100},
    {(HS - 30) * 256, (HS - 44) * 256, (HS - 18) * 256, 500, 1200},
    {1280, 1024, 2304, 400, 1000},
    {1792, 1280, 2816, 450, 1100},
    {2560, 1792, 3584, 500, 1200},
    {230, 0, 256, 350, 1100},
    {170, 0, 256, 350, 1100},
    {120, 0, 256, 350, 1100},
    {256, 128, 384, 600, 1500},
    {(HS - 6) * 256, (HS - 16) * 256, (HS + 2) * 256, 500, 1200},
    {22 * 256, 16 * 256, 30 * 256, 450, 1100},
    {180, 60, 256, 400, 1100},
};
const int AMAX[3] = {14 * 256, 22 * 256, 26 * 256};
const int SKYA[9][4] = {
    {0, 12, 10, 50}, {22, 56, 24, 92}, {44, 150, 50, 108}, {58, 238, 100, 72}, {69, 255, 166, 62},
    {70, 112, 60, 76}, {78, 44, 38, 84}, {96, 12, 26, 64}, {127, 5, 12, 36},
};
const int CT[4] = {HS - 19, HS - 33, HS - 50, HS - 63};
const int CAL[4] = {210, 190, 170, 130};
const int CSP[4] = {24, 17, 11, 7};
const int CPH[4] = {31, 77, 140, 203};

bool built = false;
int acc = 0;
int age = 0;
int wf[NW], wt[NW], wk[NW], wd[NW];
int hk = 15, lsc = 143, lay = 64, sk = 0, gw = 0, fdm = 0, fth = 256, mean = 2304, icek = 128;
int of1 = 0, of2 = 0, ofc = 0;
int far_[3], near_[3], rim_[3], cd_[4][3], cl_[4][3], sea_[3], glit_[3], gcol_[3], tc_[3] = {256, 256, 256};
int gs = 256, ysq = 0, xsq = 0, palHk = -1;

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

// exp(-x) with x in Q12, in Q14: (1 / (1 + x/64)) ^ 64 by six squarings
int expneg(int xq) {
  const int a = xq >> 6;
  int64_t v = ((int64_t)4096 * 65536) / (4096 + a);
  for (int i = 0; i < 6; i++) v = (v * v) / 65536;
  return (int)(v >> 2);
}

// rotate a colour about the grey axis by a / 1024 of a turn, in YIQ
void hrot(int r, int g, int b, int a, int* out) {
  const int y = (77 * r + 150 * g + 29 * b) >> 8;
  const int i = (153 * r - 70 * g - 82 * b) >> 8;
  const int q = (54 * r - 134 * g + 80 * b) >> 8;
  const int c = SIN[(a + 256) & 1023];
  const int s = SIN[a & 1023];
  const int i2 = (i * c - q * s) >> 14;
  const int q2 = (i * s + q * c) >> 14;
  int R = y + ((245 * i2 + 159 * q2) >> 8);
  int G = y + ((-70 * i2 - 166 * q2) >> 8);
  int B = y + ((-283 * i2 + 436 * q2) >> 8);
  out[0] = R < 0 ? 0 : R > 255 ? 255 : R;
  out[1] = G < 0 ? 0 : G > 255 ? 255 : G;
  out[2] = B < 0 ? 0 : B > 255 ? 255 : B;
}

void buildPalette(int h) {
  const int a = ((h - 15) * 4) & 1023;
  int rot[9][4];
  for (int j = 0; j < 9; j++) {
    rot[j][0] = SKYA[j][0];
    hrot(SKYA[j][1], SKYA[j][2], SKYA[j][3], a, &rot[j][1]);
  }
  for (int y = 0; y < FRAME_H; y++) {
    int j = 0;
    while (j < 9 - 2 && y >= rot[j + 1][0]) j++;
    const int span = rot[j + 1][0] - rot[j][0];
    const int t = span ? ((y - rot[j][0]) * 256) / span : 0;
    for (int c = 0; c < 3; c++) GRAD[c][y] = (uint8_t)(rot[j][1 + c] + (((rot[j + 1][1 + c] - rot[j][1 + c]) * t) >> 8));
  }
  hrot(74, 54, 108, a, far_);
  hrot(20, 18, 48, a, near_);
  hrot(255, 196, 120, a, rim_);
  static const int CD[4][3] = {{92, 44, 84}, {70, 34, 96}, {50, 28, 100}, {34, 22, 84}};
  static const int CL[4][3] = {{255, 130, 70}, {236, 110, 110}, {200, 90, 150}, {150, 70, 170}};
  for (int b = 0; b < 4; b++) {
    hrot(CD[b][0], CD[b][1], CD[b][2], a, cd_[b]);
    hrot(CL[b][0], CL[b][1], CL[b][2], a, cl_[b]);
  }
  hrot(190, 90, 70, a, sea_);
  hrot(255, 200, 110, a, glit_);
}

void build() {
  for (int i = 0; i < 512; i++) {
    const int64_t v = (int64_t)i * (512 - i);
    const int q = (int)((v * 262144) / (1310720 - 4 * v));
    SIN[i] = (int16_t)q;
    SIN[i + 512] = (int16_t)(-q);
  }
  for (int i = 0; i <= 256; i++) EASE[i] = (int16_t)((16384 - SIN[(2 * i + 256) & 1023]) >> 1);
  for (int i = 0; i < 256; i++) GU[i] = (int16_t)((i * expneg(i * i)) >> 6);
  const int RD = 9;
  const int cen[3] = {255, 250, 222}, limb[3] = {255, 176, 70};
  for (int r2 = 0; r2 < R2MAX; r2++) {
    const int rq = isqrt(r2 << 8);
    const int cv = (RD * 16 + 8 - rq) * 16;
    COV[r2] = (uint8_t)(cv < 0 ? 0 : cv > 255 ? 255 : cv);
    int p = (r2 * 256) / (RD * RD);
    if (p > 256) p = 256;
    p = (p * p) >> 8;
    for (int c = 0; c < 3; c++) DISC[c][r2] = (uint8_t)(cen[c] + (((limb[c] - cen[c]) * p) >> 8));
    int g = (96 * 256) / (256 + ((r2 * 256) >> 5));
    g += (40 * 256) / (256 + ((r2 * 256) >> 8));
    g = (g * (R2MAX - r2) * 3) / (R2MAX * 2);
    for (int c = 0; c < 3; c++) GLOW[c][r2] = (uint8_t)(g > 255 ? 255 : g);
  }
  for (int k = 0; k <= R2MAX; k++) HXT[k] = (int16_t)isqrt(k << 8);
  for (int k = 0; k < 16; k++) CLB[k] = (int16_t)(k <= 10 ? (SIN[(k * 512) / 10] >> 6) : 0);
  // soft noise: random then three boxes
  int raw[256], tmp[256];
  for (int i = 0; i < 256; i++) raw[i] = rr(256);
  for (int pass = 0; pass < 3; pass++) {
    for (int i = 0; i < 256; i++) tmp[i] = (raw[(i + 255) & 255] + raw[i] * 2 + raw[(i + 1) & 255]) >> 2;
    for (int i = 0; i < 256; i++) raw[i] = tmp[i];
  }
  int lo = 255, hi = 0;
  for (int i = 0; i < 256; i++) {
    if (raw[i] < lo) lo = raw[i];
    if (raw[i] > hi) hi = raw[i];
  }
  for (int i = 0; i < 256; i++) {
    const int nn = ((raw[i] - lo) * 256) / (hi - lo + 1);
    const int t = ((nn - 70) * 256) / 130;
    NZC[i] = (int16_t)(t < 0 ? 0 : t > 256 ? 256 : t);
  }
  for (int i = 0; i < 64 * 128; i++) NZ2[i] = (uint8_t)rr(256);
  for (int i = 0; i < 64; i++) {
    LITX[i] = (int16_t)((256 * 256) / (256 + i * i * 2));
    PATH[i] = (int16_t)((200 * 64) / (64 + i * i));
  }
  for (int i = 0; i < FRAME_H; i++) WAVP[i] = (uint8_t)rr(256);
  // ice: a far shelf with bergs, and near floes, on rings of 128
  for (int i = 0; i < 128; i++) {
    HBF[i] = 0;
    RKF[i] = 255;
    HBN[i] = 0;
    RKN[i] = 255;
  }
  int hh0 = 3 * 256;
  for (int i = 0; i < 128; i++) {
    hh0 += (rr(5) - 2) * 90;
    hh0 = hh0 < 256 ? 256 : hh0 > 7 * 256 ? 7 * 256 : hh0;
    HBF[i] = (int16_t)hh0;
    RKF[i] = (int16_t)(10 + (i % 3) * 8);
  }
  int x = rr(8);
  while (x < 128) {
    const int w = 5 + rr(12);
    const int h = (9 + rr(15)) * 256;
    const int kind = rr(3);
    const int rk = 30 + rr(190);
    for (int i = 0; i < w; i++) {
      int hh;
      if (kind == 1) hh = (h * (w - abs(2 * i - w + 1))) / w;
      else if (kind == 2 && i >= (w >> 1) - 1 && i <= (w >> 1) + 1) hh = h >> 1;
      else hh = h - ((i & 1) * 128);
      if (hh > HBF[(x + i) & 127]) {
        HBF[(x + i) & 127] = (int16_t)hh;
        RKF[(x + i) & 127] = (int16_t)rk;
      }
    }
    x += w + 2 + rr(12);
  }
  x = rr(6);
  while (x < 128) {
    const int w = 3 + rr(8);
    const int h = (2 + rr(5)) * 256;
    const int rk = rr(200);
    for (int i = 0; i < w; i++) {
      const int hh = (i == 0 || i == w - 1) ? (h >> 1) : h - ((rr(3) - 1) * 80);
      HBN[(x + i) & 127] = (int16_t)hh;
      RKN[(x + i) & 127] = (int16_t)rk;
    }
    x += w + 1 + rr(7);
  }
}

int pickEnv() {
  const int r = rr(100);
  if (r < 50) return 10 + rr(50);
  if (r < 85) return 90 + rr(90);
  return 190 + rr(66);
}

void wander() {
  for (int i = 0; i < NW; i++) {
    wk[i]++;
    if (wk[i] >= wd[i]) {
      wf[i] = wt[i];
      wt[i] = (i >= 8 && i <= 10) ? pickEnv() : WI[i][1] + rr(WI[i][2] - WI[i][1]);
      wk[i] = 0;
      wd[i] = WI[i][3] + rr(WI[i][4] - WI[i][3]);
    }
  }
}

inline int wv(int i) {
  const int e = EASE[(wk[i] * 256) / wd[i]];
  return wf[i] + (((wt[i] - wf[i]) * e) >> 14);
}

void setKnobs(float k1, float k2, float k3, float k4) {
  k1 = k1 < -1.0f ? -1.0f : k1 > 1.0f ? 1.0f : k1;
  k2 = k2 < 0.0f ? 0.0f : k2 > 4.0f ? 4.0f : k2;
  k3 = k3 < -1.0f ? -1.0f : k3 > 1.0f ? 1.0f : k3;
  k4 = k4 < 0.0f ? 0.0f : k4 > 1.0f ? 1.0f : k4;
  const int q1 = PFMath::ifloor((k1 + 1.0f) * 128.0f);
  lsc = 30 + ((q1 * 226) >> 8);
  lay = (q1 * q1) >> 8;
  mean = k2 <= 2.0f ? PFMath::ifloor(k2 * 1920.0f) - 1536 : 2304 + PFMath::ifloor((k2 - 2.0f) * 3968.0f);
  icek = PFMath::ifloor((k3 + 1.0f) * 128.0f);
  hk = PFMath::ifloor(k4 * 256.0f) & 255;
}

void iceStep() {
  fdm = icek > 90 ? ((icek - 90) * 90) >> 8 : 0;
  fth = icek > 40 ? 256 - (((icek - 40) * 225) >> 8) : 256;
  for (int i = 0; i < 128; i++) {
    int v = icek - RKF[i];
    v = v < 0 ? 0 : v > 63 ? 63 : v;
    HFE[i] = (int16_t)((HBF[i] * v) >> 6);
    v = icek - RKN[i];
    v = v < 0 ? 0 : v > 63 ? 63 : v;
    HNE[i] = (int16_t)((HBN[i] * v) >> 6);
  }
}

// where the rings stand at the opening: a gap in the far ice under the Sun
void pickOffsets() {
  int best = 1 << 30, bo = 0;
  for (int o = 0; o < 128; o++) {
    int sum = 0;
    for (int x = 20; x <= 44; x++) sum += HFE[(x + o) & 127];
    if (sum < best) {
      best = sum;
      bo = o;
    }
  }
  of1 = bo << 8;
  best = 1 << 30;
  bo = 0;
  for (int o = 0; o < 128; o++) {
    int sum = 0;
    for (int x = 24; x <= 40; x++) sum += HNE[(x + o) & 127];
    if (sum < best) {
      best = sum;
      bo = o;
    }
  }
  of2 = bo << 8;
}

void step() {
  age++;
  wander();
  const int sunRow = HSQ - (mean + wv(0));
  ysq = sunRow;
  xsq = wv(1);
  const int elev = (HSQ - sunRow) >> 4;
  int wsun = elev + 32;
  wsun = wsun < 0 ? 0 : wsun > 256 ? 256 : wsun;
  tc_[0] = 256;
  tc_[1] = 150 + ((wsun * 106) >> 8);
  tc_[2] = 70 + ((wsun * 170) >> 8);
  sk = ((elev - 144) * 20) >> 8;
  const int g2 = elev < 0 ? 0 : elev > 640 ? 640 : elev;
  gw = (g2 * 12) >> 9;
  gs = elev + 80;
  gs = gs < 0 ? 0 : gs > 256 ? 256 : gs;
  gcol_[0] = (256 * tc_[0]) >> 8;
  gcol_[1] = (150 * tc_[1]) >> 8;
  gcol_[2] = (60 * tc_[2]) >> 8;
  const int eye = (SIN[(age * 5) & 1023] * 90) >> 14;
  const int dk = 22 + ((lsc * 30) >> 8);
  const int disp[3] = {256 - dk, 256, 256 + dk};
  for (int y = 0; y < FRAME_H; y++) DD[y] = 0;
  for (int j = 0; j < 3; j++) {
    const int a = wv(2 + j);
    const int w = wv(5 + j);
    const int env = wv(8 + j);
    const int amp = (((AMAX[j] * lsc) >> 8) * env) >> 8;
    const int inv = 4194304 / w;
    for (int y = 0; y < FRAME_H; y++) {
      const int ud = y * 256 + 128 - a;
      const int au = ud < 0 ? -ud : ud;
      int idx = (au * inv) >> 16;
      if (idx > 255) idx = 255;
      const int d = (amp * GU[idx]) >> 14;
      DD[y] += ud < 0 ? d : -d;
    }
  }
  {
    const int c4 = wv(12);
    const int per = wv(13);
    const int amp4 = (((12 * 256 * lay) >> 8) * wv(14)) >> 8;
    const int kp = 67108864 / per;
    const int iw = 4194304 / 11264;
    for (int y = 0; y < FRAME_H; y++) {
      const int ud = y * 256 + 128 - c4;
      const int au = ud < 0 ? -ud : ud;
      int wi = (au * iw) >> 14;
      if (wi > 256) wi = 256;
      const int d = (amp4 * SIN[((ud * kp) >> 16) & 1023]) >> 14;
      DD[y] += (d * (16384 - EASE[wi])) >> 14;
    }
    const int ampG = (((33 * 256 * lay) >> 8) * (128 + (wv(14) >> 1))) >> 8;
    const int invG = 4194304 / 9216;
    for (int y = 0; y < FRAME_H; y++) {
      const int ud = y * 256 + 128 - c4;
      const int au = ud < 0 ? -ud : ud;
      int idx = (au * invG) >> 16;
      if (idx > 255) idx = 255;
      const int d = (ampG * GU[idx]) >> 14;
      DD[y] += ud < 0 ? d : -d;
    }
  }
  const int shamp = 1 + ((lsc * 3) >> 8);
  for (int y = 0; y < FRAME_H; y++) {
    const int base = y * 256 + 128 + eye;
    for (int c = 0; c < 3; c++) {
      int s = base + ((DD[y] * disp[c]) >> 8);
      s = s < 0 ? 0 : s > FRAME_H * 256 - 1 ? FRAME_H * 256 - 1 : s;
      SR[c][y] = s;
    }
    const int nr = y > HS ? y - HS : HS - y;
    const int env = nr > 40 ? 0 : 40 - nr;
    const int sh = SIN[(y * 97 + age * 71) & 1023] + SIN[(y * 61 + 1024 - ((age * 53) & 1023)) & 1023];
    SHX[y] = (int16_t)((sh * ((shamp * env) >> 3)) >> 18);
  }
  iceStep();
  const int dr = wv(11);
  of1 = (of1 + ((dr * 3) >> 7)) & 0x7fff;
  of2 = (of2 + ((dr * 8) >> 7)) & 0x7fff;
  ofc = (ofc + dr) & 0x3ffffff;
}

void setup() {
  built = false;
  acc = 0;
  age = 0;
  for (int i = 0; i < NW; i++) {
    wf[i] = WI[i][0];
    wt[i] = WI[i][0];
    wk[i] = 0;
    wd[i] = 400;
  }
  hk = 15;
  lsc = 143;
  lay = 64;
  sk = 0;
  gw = 0;
  fdm = 0;
  fth = 256;
  mean = 2304;
  icek = 128;
  of1 = 0;
  of2 = 0;
  ofc = 0;
  tc_[0] = tc_[1] = tc_[2] = 256;
  gs = 256;
  ysq = 0;
  xsq = 0;
  palHk = -1;
  const uint32_t seed = esp_random();
  rs = seed | 1u;
  build();
  setKnobs(0.0f, 2.0f, 0.0f, 0.06f);
  buildPalette(hk);
  palHk = hk;
  built = true;
  iceStep();
  pickOffsets();
  for (int i = 0; i < 90; i++) step();
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &layersK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &sunK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &iceK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &hueK, 0.0f, 1.0f, 1.0f / 48.0f);
  if (!built) return;
  setKnobs(layersK, sunK, iceK, hueK);
  if (palHk != hk) {
    buildPalette(hk);
    palHk = hk;
  }
  const uint32_t us = (uint32_t)(dt * 1000000.0f + 0.5f);
  acc += (int)us;
  if (acc > 8 * STEP_US) acc = 8 * STEP_US;
  while (acc >= STEP_US) {
    step();
    acc -= STEP_US;
  }
}

// what the three colours of a row share: the green's row decides where the clouds, the ripples, the glitter and the floes are,
// so only the Sun, the ice and the sky's own colours are told apart by colour
int LX[FRAME_W];
int CA[FRAME_W];
int HFV[FRAME_W];
int HNV[FRAME_W];
int RPT[FRAME_W];
int GLV[FRAME_W];
int FA[FRAME_W];
bool pSea = false, pIce = false, pRip = false, pFlo = false;
int pBi = -1, pGlo = 0, pGhi = 0;

void rowPrep(int y) {
  const bool sea = SR[1][y] >= HSQ;
  int si = SR[1][y] >> 8;
  if (sea) {
    if (si < HS) si = HS;
  } else if (si >= HS) si = HS - 1;
  pSea = sea;
  const int sh = SHX[y];
  const int xsi = xsq >> 4;
  pBi = -1;
  pIce = false;
  pRip = false;
  pGlo = 0;
  pGhi = 0;
  pFlo = false;
  if (!sea) {
    for (int b = 0; b < 4; b++)
      if (si >= CT[b] && si < CT[b] + 11) pBi = b;
    if (pBi >= 0) {
      const int rowBand = (CLB[si - CT[pBi]] * CAL[pBi]) >> 8;
      const int cof = ((ofc * CSP[pBi]) >> 18) + CPH[pBi];
      for (int x = 0; x < FRAME_W; x++) {
        const int xx = x + sh;
        const int ad = xx > xsi ? xx - xsi : xsi - xx;
        LX[x] = LITX[ad > 63 ? 63 : ad];
        CA[x] = (NZC[((xx >> 1) + cof) & 255] * rowBand) >> 8;
      }
    }
    const int lim = HSQ - 24 * 256;
    if (SR[0][y] > lim || SR[1][y] > lim || SR[2][y] > lim) {
      pIce = true;
      const int o1 = of1 >> 8;
      const int o2 = of2 >> 8;
      for (int x = 0; x < FRAME_W; x++) HFV[x] = HFE[(x + sh + o1) & 127];
      if (SR[0][y] > HSQ - 7 * 256 || SR[1][y] > HSQ - 7 * 256 || SR[2][y] > HSQ - 7 * 256)
        for (int x = 0; x < FRAME_W; x++) HNV[x] = HNE[(x + sh + o2) & 127];
    }
    return;
  }
  const int sdepth = si - HS;
  const int seaw = sdepth < 26 ? (26 - sdepth) * 9 : 0;
  const int wph = WAVP[si];
  pRip = seaw > 0;
  pFlo = sdepth < fdm;
  const int pw = 3 + (sdepth >> 2) + gw;
  const int kx = 768 - sdepth * 8;
  const int fyi = ((si >> 1) * 37) & 255;
  const int fofs = of2 >> 8;
  const int rowN = ((si + (age >> 1)) & 127) << 6;
  const int ph = age >> 3;
  const int ag = age >> 4;
  if (gs > 0) {
    pGlo = xsi - sh - pw;
    pGhi = xsi - sh + pw + 1;
    if (pGlo < 0) pGlo = 0;
    if (pGhi > FRAME_W) pGhi = FRAME_W;
  }
  for (int x = 0; x < FRAME_W; x++) {
    const int xx = x + sh;
    const int ad = xx > xsi ? xx - xsi : xsi - xx;
    const int lit = LITX[ad > 63 ? 63 : ad];
    LX[x] = lit;
    if (pRip) RPT[x] = ((NZC[(xx * 3 + wph + ph) & 255] * seaw) >> 8) * lit;
    if (x >= pGlo && x < pGhi) {
      if (ad < pw) {
        const int nz = NZ2[rowN | (((xx >> 1) + ag) & 63)];
        const int pg = (PATH[ad * 2 > 63 ? 63 : ad * 2] * gs) >> 8;
        const int thr = 170 + ad * 7 - gw;
        GLV[x] = (pg << 4) + (nz > thr ? (nz - thr) * gs : 0);
      } else GLV[x] = 0;
    }
    if (pFlo) {
      const int a = NZC[((((xx + fofs) * kx) >> 8) + fyi) & 255] - fth;
      FA[x] = a <= 0 ? 0 : a > 64 ? 256 : a * 4;
    }
  }
}

int Rs[3], Rbase[3], Rdy[3];
bool Rfs[3], Rfo[3];
int RVS[3][FRAME_W];

void rowDraw(int y) {
  rowPrep(y);
  const bool sea = pSea;
  const int sh = SHX[y];
  bool busy = sea || pBi >= 0;
  for (int c = 0; c < 3; c++) {
    const int s = SR[c][y];
    int si = s >> 8;
    if (sea) {
      if (si < HS) si = HS;
    } else if (si >= HS) si = HS - 1;
    int gi = si;
    if (!sea) {
      gi += sk;
      gi = gi < 0 ? 0 : gi > HS - 1 ? HS - 1 : gi;
    }
    Rs[c] = s;
    Rbase[c] = GRAD[c][gi];
    const int dy4 = (s - ysq) >> 4;
    Rdy[c] = dy4;
    Rfs[c] = !sea && dy4 < 448 && dy4 > -448;
    Rfo[c] = !sea && s > HSQ - 24 * 256;
    if (Rfs[c] || Rfo[c]) busy = true;
  }
  if (!busy) {
    const int r = Rbase[0], g = Rbase[1], b = Rbase[2];
    if (r > 19 || g > 19 || b > 19)
      for (int x = 0; x < FRAME_W; x++) PFCanvas::setPixel(x, y, (uint8_t)r, (uint8_t)g, (uint8_t)b);
    return;
  }
  for (int c = 0; c < 3; c++)
    for (int x = 0; x < FRAME_W; x++) RVS[c][x] = Rbase[c];
  for (int c = 0; c < 3; c++) {
    if (!Rfs[c]) continue;
    int* RV = RVS[c];
    const int base = Rbase[c];
    const int dy4 = Rdy[c];
    const int xs4 = xsq;
    const int tcc = tc_[c];
    const int gcc = gcol_[c];
    const int rem = R2MAX - ((dy4 * dy4) >> 8);
    if (rem > 0) {
      const int half = HXT[rem];
      int lo = ((xs4 - half - 8) >> 4) - sh - 1;
      int hi = ((xs4 + half - 8) >> 4) - sh + 2;
      if (lo < 0) lo = 0;
      if (hi > FRAME_W) hi = FRAME_W;
      for (int x = lo; x < hi; x++) {
        const int dx4 = (x + sh) * 16 + 8 - xs4;
        const int r2 = (dx4 * dx4 + dy4 * dy4) >> 8;
        if (r2 < R2MAX) {
          int v = base + ((GLOW[c][r2] * gcc) >> 8);
          const int disc = (DISC[c][r2] * tcc) >> 8;
          v += ((disc - v) * COV[r2]) >> 8;
          RV[x] = v;
        }
      }
    }
  }
  int* A = RVS[0];
  int* B = RVS[1];
  int* C = RVS[2];
  if (pBi >= 0) {
    const int d0 = cd_[pBi][0], d1 = cd_[pBi][1], d2 = cd_[pBi][2];
    const int t0 = cl_[pBi][0] - d0, t1 = cl_[pBi][1] - d1, t2 = cl_[pBi][2] - d2;
    for (int x = 0; x < FRAME_W; x++) {
      const int al = CA[x];
      if (al > 0) {
        const int lit = LX[x];
        A[x] += ((d0 + ((t0 * lit) >> 8) - A[x]) * al) >> 8;
        B[x] += ((d1 + ((t1 * lit) >> 8) - B[x]) * al) >> 8;
        C[x] += ((d2 + ((t2 * lit) >> 8) - C[x]) * al) >> 8;
      }
    }
  }
  for (int c = 0; c < 3; c++) {
    if (!Rfo[c]) continue;
    int* RV = RVS[c];
    const int s = Rs[c];
    const int farc = far_[c], nearc = near_[c], rimc = rim_[c];
    for (int x = 0; x < FRAME_W; x++) {
      int v = RV[x];
      const int hf = HFV[x];
      if (hf > 0) {
        const int d = s - (HSQ - hf);
        if (d > 0) {
          const int cv = d > 256 ? 256 : d;
          int col = farc;
          if (d < 400) col += ((400 - d) * rimc) >> 9;
          v += (((col > 255 ? 255 : col) - v) * cv) >> 8;
        }
      }
      RV[x] = v;
    }
    if (s > HSQ - 7 * 256)
      for (int x = 0; x < FRAME_W; x++) {
        const int hn = HNV[x];
        if (hn > 0) {
          const int d = s - (HSQ - hn);
          if (d > 0) {
            const int cv = d > 256 ? 256 : d;
            int col = nearc;
            if (d < 340) col += ((340 - d) * rimc) >> 10;
            RV[x] += (((col > 255 ? 255 : col) - RV[x]) * cv) >> 8;
          }
        }
      }
  }
  if (sea) {
    const int s0 = sea_[0], s1 = sea_[1], s2 = sea_[2];
    const int g0 = glit_[0], g1 = glit_[1], g2 = glit_[2];
    if (pRip)
      for (int x = 0; x < FRAME_W; x++) {
        const int t = RPT[x];
        A[x] += (t * s0) >> 17;
        B[x] += (t * s1) >> 17;
        C[x] += (t * s2) >> 17;
      }
    for (int x = pGlo; x < pGhi; x++) {
      const int g = GLV[x];
      A[x] += (g * g0) >> 14;
      B[x] += (g * g1) >> 14;
      C[x] += (g * g2) >> 14;
    }
    if (pFlo) {
      const int f0 = far_[0], f1 = far_[1], f2 = far_[2];
      const int m0 = rim_[0], m1 = rim_[1], m2 = rim_[2];
      for (int x = 0; x < FRAME_W; x++) {
        const int a = FA[x];
        if (a > 0) {
          const int lit = LX[x];
          A[x] += ((f0 + ((m0 * lit) >> 9) - A[x]) * a) >> 8;
          B[x] += ((f1 + ((m1 * lit) >> 9) - B[x]) * a) >> 8;
          C[x] += ((f2 + ((m2 * lit) >> 9) - C[x]) * a) >> 8;
        }
      }
    }
  }
  for (int x = 0; x < FRAME_W; x++) {
    const int r = A[x] < 0 ? 0 : A[x] > 255 ? 255 : A[x];
    const int g = B[x] < 0 ? 0 : B[x] > 255 ? 255 : B[x];
    const int b = C[x] < 0 ? 0 : C[x] > 255 ? 255 : C[x];
    if (r > 19 || g > 19 || b > 19) PFCanvas::setPixel(x, y, (uint8_t)r, (uint8_t)g, (uint8_t)b);
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (built) {
    for (int y = 0; y < FRAME_H; y++) rowDraw(y);
  }
  PFCanvas::present();
}
}  // namespace NovayaZemlya
