// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Sastrugi
// Author:  patternflow-lab
// Lineage: original, pattern round 351; sastrugi after the wind-scoured snow ridges of Antarctica and the polar plateaus
// Twin:    incoming/pattern-study/patterns/sastrugi.js (the JavaScript is the source of truth)
//
// The device's copy of Sastrugi, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. No libm call runs after setup() and nothing is random but the few
// draws that seed a new set of ridges. Two things in a frame are dear, and
// each is redone a quarter at a time. The height of the snow is found at the
// 64 LEDs of 77 sample rows (every second row, with 24 rows above the panel so
// shadows reach the top edge); a frame finds every fourth sample row again,
// and per LED and per set of ridges that is three sine reads for the bend of
// the lanes, one lane index by multiplication and two ridge tests, of which
// most fail on a compare. The rows between are the mean of the two beside,
// and a sample row is smoothed 1 2 1. The ridges of a set are a table of 160
// to 240 entries built again each frame (three hashes each). The second pass
// walks all 152 rows from the sun's side with one horizon row, so a shadow is
// one interpolated read and one subtraction per LED, but shades only every
// fourth panel row a frame: slope along the sun from four neighbours and a
// palette read. The other rows are drawn from the colours kept in a frame
// buffer (24 KB, PFMem, with the 10 KB of samples), so a row is never more
// than four frames old. The first frame redoes everything, about four times
// the cost of the others, once at boot. The other statics come to about 22 KB.
// The sine is Bhaskara's rational formula and the roots are integer, so a .h
// compiled here draws the same frames as the JavaScript, LED for LED.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace Sastrugi {
const char* NAME = "Sastrugi";
const char* const KNOB_LABELS[4] = {"Veer", "Crust", "Sun", "Gust"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int M = 24;
constexpr int NJ = 20;
constexpr int NK = 26;
constexpr int LV6 = 704;
constexpr int HLV6 = 352;
constexpr int LVI = 5958;
constexpr int VOFF6 = 6656;

// knobs, opening where the Lab opens them
float veer = 0.0f;
float crust = 2.0f;
float sun = 10.0f;
float gust = 0.06f;

static inline int clampi(int v, int a, int b) { return v < a ? a : (v > b ? b : v); }
static inline int smooth(int t) { return (t * t * (768 - 2 * t)) >> 16; }

static int isqrt(int n) {
  if (n <= 0) return 0;
  int r = 0, bit = 1 << 30;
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
  return r;
}

static uint32_t h32(int a, int b, int c) {
  uint32_t h = (uint32_t)a * 374761393u + (uint32_t)b * 668265263u + (uint32_t)c * 2246822519u;
  h = (h ^ (h >> 13)) * 1274126177u;
  h ^= h >> 16;
  return h;
}

// ---------------------------------------------------------------- tables
int16_t SIN[1024];  // Q14, 1024 steps a turn
uint8_t LANEU[NJ];
uint8_t LANEA[NJ];
uint8_t LANEO[NJ];
int16_t PRF[128];   // a ridge's height down its length, 0..255
int16_t IHW[128];   // 256 over its half-width there, Q8
int16_t CR[256];    // its height across, by distance from the centre line
uint8_t COOL[256 * 3];
uint8_t MIXL[256];
uint8_t AML[256];
uint8_t SUNC[3];
uint8_t AMBC[3];

struct Gen {
  int32_t seed, ang, uo, dri, c, s, rlu, kbase, nk, w, wsc;
  uint32_t drf;
  int16_t rst[NJ * NK];
  int16_t rlen[NJ * NK];
  int32_t ril[NJ * NK];
  int16_t rct[NJ * NK];
  int16_t rwd[NJ * NK];
  int16_t riw[NJ * NK];
  int16_t ram[NJ * NK];
};
Gen A, B;

bool ready = false;
int vq = 0, gq = 15, eidx = 0, wmq = -1, crustQ = -1, hwsc = 256, kp = 128, lsc = 256, eb = 192, ampmax = 136;
int ang = 0, sign = 1, wander = 0;
int32_t tau = 0, tc = 80000000;
uint32_t cL[3] = {0x31000000u, 0x77000000u, 0xd2000000u};
uint32_t cS1 = 0x20000000u, cS2 = 0x91000000u;
constexpr int SW = 64;  // the height of the snow is cut at every LED of every second row: y = -24, -22 .. 128
constexpr int SH = 77;
int16_t* SB = nullptr;  // those samples, 64ths of a LED, from PFMem
uint8_t* FB = nullptr;  // the colours last given to the panel, from PFMem
int16_t lb[4][W];       // four rows of LEDs' heights, a ring
int16_t HZ[2][W + 2];   // the horizon row, with one spare entry each side
int dep[W];             // how far under the horizon each LED of a row lies
bool fresh = true;
int frameNo = 0;

static void buildProfile(int c) {
  const int nq = 92 - ((66 * c) >> 6);
  const int pc = 51 + ((178 * c) >> 6);
  const int sm = 256 - c * 4;
  for (int i = 0; i < 128; i++) {
    const int s = i * 2 + 1;
    int p, hw;
    if (s < nq) {
      const int x = (s * 256) / nq;
      const int lin = x;
      const int rnd = smooth(x);
      p = lin + (((rnd - lin) * sm) >> 8);
      const int d = 256 - x;
      hw = isqrt(65536 - d * d);
    } else {
      const int x = ((s - nq) * 256) / (256 - nq);
      const int u1 = 256 - x;
      const int u2 = (u1 * u1) >> 8;
      p = (u1 * (256 - pc) + u2 * pc) >> 8;
      hw = 140 + (((u1 + isqrt(u1 * 256)) * 116) >> 9);
    }
    PRF[i] = (int16_t)clampi(p, 0, 255);
    const int hd = hw > 16 ? hw : 16;
    const int ih = 65536 / hd;
    IHW[i] = (int16_t)(ih < 4095 ? ih : 4095);
  }
  for (int q = 0; q < 256; q++) {
    const int a = 256 - ((q * q) >> 8);
    const int soft = (a * a) >> 8;
    const int x = clampi(((256 - q) * 256) / 150, 0, 256);
    const int hard = smooth(x);
    CR[q] = (int16_t)clampi(soft + (((hard - soft) * c) >> 6), 0, 255);
  }
}

static void buildSun(int wm) {
  SUNC[0] = 255;
  SUNC[1] = (uint8_t)(226 - ((34 * wm) >> 8));
  SUNC[2] = (uint8_t)(206 - ((42 * wm) >> 8));
  AMBC[0] = 255;
  AMBC[1] = (uint8_t)(178 - ((20 * wm) >> 8));
  AMBC[2] = (uint8_t)(112 - ((12 * wm) >> 8));
  for (int i = 0; i < 256; i++) AML[i] = (uint8_t)((smooth(clampi(((i - 100) * 256) / 150, 0, 256)) * (40 + ((170 * wm) >> 8))) >> 8);
}

void setup() {
  for (int i = 0; i < 512; i++) {
    const int64_t q = (int64_t)i * (512 - i);
    const int v = (int)((262144 * q) / (1310720 - 4 * q));
    SIN[i] = (int16_t)v;
    SIN[i + 512] = (int16_t)(-v);
  }
  for (int j = 0; j < NJ; j++) {
    const uint32_t h = h32(j, 77, 5);
    LANEU[j] = (uint8_t)(h & 255u);
    LANEA[j] = (uint8_t)(150 + (int)(((h >> 8) & 255u) * 106u) / 255);
    LANEO[j] = (uint8_t)(170 + (int)(((h >> 16) & 255u) * 86u) / 255);
  }
  static const int K[6][4] = {{0, 8, 6, 36}, {36, 22, 22, 82}, {74, 80, 94, 146}, {124, 134, 150, 192}, {190, 190, 200, 226}, {255, 226, 232, 244}};
  for (int i = 0; i < 256; i++) {
    int k = 0;
    while (k < 4 && i >= K[k + 1][0]) k++;
    const int* a = K[k];
    const int* b = K[k + 1];
    const int t = ((i - a[0]) * 256) / (b[0] - a[0]);
    for (int c = 0; c < 3; c++) COOL[i * 3 + c] = (uint8_t)(a[c + 1] + (((b[c + 1] - a[c + 1]) * t) >> 8));
    const int m = i < 10 ? 0 : isqrt((i - 6) * 437);
    MIXL[i] = (uint8_t)(m < 235 ? m : 235);
  }
  if (!SB) SB = (int16_t*)PFMem::alloc(SW * SH * 2);
  if (!FB) FB = (uint8_t*)PFMem::alloc(W * H * 3);
  fresh = true;
  frameNo = 0;
  ready = false;
  vq = 0;
  gq = 15;
  eidx = 0;
  wmq = -1;
  crustQ = -1;
  hwsc = 256;
  kp = 128;
  lsc = 256;
  eb = 192;
  ampmax = 136;
  tau = 0;
  tc = 80000000;
  cL[0] = 0x31000000u; cL[1] = 0x77000000u; cL[2] = 0xd2000000u;
  cS1 = 0x20000000u; cS2 = 0x91000000u;
  A.dri = 0; A.drf = 0;
  B.dri = 0; B.drf = 0;
  for (int i = 0; i < NJ * NK; i++) {
    A.ram[i] = 0;
    B.ram[i] = 0;
  }
}

static void begin() {
  ready = true;
  A.seed = (int32_t)esp_random();
  A.uo = (int)(esp_random() >> 22) * 16;
  ang = 80 + (int)(esp_random() >> 26);
  B.seed = (int32_t)esp_random();
  B.uo = (int)(esp_random() >> 22) * 16;
  sign = (esp_random() >> 31) ? 1 : -1;
  wander = 4 + (int)(esp_random() >> 29);
  tc = 56000000 + (int32_t)(esp_random() >> 8);
  tau = tc / 2;
}

static inline int halfTurn() { return (wander + ((vq * 140) >> 8)) >> 1; }
static inline int angA() { return (ang - sign * halfTurn()) & 1023; }
static inline int angB() { return (ang + sign * halfTurn()) & 1023; }

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &veer, 0.0f, 1.0f, 1.0f / 48.0f);
  PFParams::apply(input, 1, &crust, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &sun, 10.0f, 56.0f, 46.0f / 48.0f);
  PFParams::apply(input, 3, &gust, 0.0f, 1.0f, 1.0f / 48.0f);
  vq = (int)(veer * 256.0f + 0.5f);
  gq = (int)(gust * 256.0f + 0.5f);
  const int sunQ = (int)(sun * 16.0f + 0.5f);
  eidx = ((sunQ * 64 + 180) / 360);
  const int cq = (int)(crust * 16.0f + 0.5f);
  const int wm = clampi(256 - ((256 * (sunQ - 160)) / 736), 0, 256);
  if (wm != wmq) {
    wmq = wm;
    buildSun(wm);
  }
  if (cq != crustQ) {
    crustQ = cq;
    buildProfile(cq);
    ampmax = 96 + ((216 * cq) >> 6);
    hwsc = 312 - ((112 * cq) >> 6);
    kp = 64 + ((576 * cq) >> 6);
    lsc = 200 + ((72 * cq) >> 6);
    eb = 120 + ((150 * cq) >> 6);
  }
  if (!ready) begin();

  const uint32_t us = (uint32_t)(dt * 1000000.0f + 0.5f);
  cL[0] += us * 111u;
  cL[1] += us * 73u;
  cL[2] += us * 47u;
  cS1 += us * 40u;
  cS2 += us * 27u;
  A.drf += us * 81u;
  A.dri += (int)(A.drf >> 22);
  A.drf &= 4194303u;
  B.drf += us * 81u;
  B.dri += (int)(B.drf >> 22);
  B.drf &= 4194303u;
  tau += (int32_t)((us * (uint32_t)(218 + ((vq * 450) >> 8))) >> 8);
  if (tau >= tc) {
    const int was = ang + sign * halfTurn();
    A.seed = B.seed;
    A.uo = B.uo;
    A.dri = B.dri;
    A.drf = B.drf;
    B.seed = (int32_t)esp_random();
    B.uo = (int)(esp_random() >> 22) * 16;
    B.dri = 0;
    B.drf = 0;
    sign = (esp_random() >> 31) ? 1 : -1;
    wander = 4 + (int)(esp_random() >> 29);
    ang = (was + sign * halfTurn()) & 1023;
    tc = 56000000 + (int32_t)(esp_random() >> 8);
    tau = 0;
  }
}

// the ridges of one set: a table of lanes by cells along the wind
static void prepGen(Gen& g, int angle, int w) {
  g.c = SIN[(angle + 256) & 1023];
  g.s = SIN[angle & 1023];
  g.w = w;
  g.wsc = 128 + ((330 * gq) >> 8);
  const int lu = 44 * 256 - 22 * gq;
  g.rlu = 67108864 / lu;
  const int ds = g.dri;
  int lo = 1 << 30, hi = -(1 << 30);
  for (int cy = 0; cy < 2; cy++)
    for (int cx = 0; cx < 2; cx++) {
      const int x = cx ? W - 1 : 0, y = cy ? H - 1 : -M;
      const int u6 = ((x - 32) * g.c + (y - 64) * g.s) >> 8;
      const int uc = ((u6 + g.uo - ds) * g.rlu) >> 16;
      if (uc < lo) lo = uc;
      if (uc > hi) hi = uc;
    }
  g.kbase = (lo >> 8) - 2;
  g.nk = clampi((hi >> 8) + 2 - g.kbase + 1, 1, NK);
  const int occQ = 240 - ((70 * gq) >> 8);
  const int lenLo = 200 - ((50 * gq) >> 8);
  const int lenSp = 130 - ((10 * gq) >> 8);
  const int holeQ = (gq * gq * 70) >> 16;
  const int varQ = 64 + ((gq * 160) >> 8);
  for (int j = 0; j < NJ; j++)
    for (int kk = 0; kk < g.nk; kk++) {
      const int r = j * NK + kk;
      const int k = g.kbase + kk;
      const uint32_t h1 = h32(j, k, g.seed);
      if ((int)(h1 & 255u) * 256 >= occQ * (int)LANEO[j]) {
        g.ram[r] = 0;
        continue;
      }
      const uint32_t h2 = h32((int)h1, k, 0x2545f491);
      const uint32_t h3 = h32((int)h2, j, 0x6a09e667);
      const bool hole = (int)(h3 & 255u) < holeQ;
      int len = ((lenLo + (((int)((h1 >> 16) & 255u) * lenSp) >> 8)) * lsc) >> 8;
      if (hole) len = (len * 154) >> 8;
      const int a0 = 255 - (((int)(h1 >> 24) * varQ) >> 8);
      g.rst[r] = (int16_t)(((int)((h1 >> 8) & 255u) * 90) >> 8);
      g.rlen[r] = (int16_t)len;
      g.ril[r] = (128 * 65536) / len;
      g.rct[r] = (int16_t)((((int)(h2 & 255u) - 128) * 64) >> 7);
      const int hw0 = ((150 + (((int)((h2 >> 8) & 255u) * 85) >> 8)) * hwsc) >> 8;
      g.rwd[r] = (int16_t)hw0;
      g.riw[r] = (int16_t)(65536 / hw0);
      const int ph = (int)((h2 >> 16) & 255u) * 4;
      const int cls = (int)((h3 >> 8) & 255u) % 3;
      const int life = 180 + ((76 * SIN[((int)(cL[cls] >> 22) + ph) & 1023]) >> 14);
      int amp = (a0 * ampmax) / 255;
      amp = (amp * (int)LANEA[j]) >> 8;
      amp = (amp * life) >> 8;
      amp = (amp * w) >> 8;
      g.ram[r] = (int16_t)(hole ? -((amp * 200) >> 8) : amp);
    }
}

// the height one set gives at a point, u14 along the wind and v14 across it, Q14 LED
static inline int evalGen(const Gen& g, int u14, int v14) {
  const int u6 = u14 >> 8, v6 = v14 >> 8;
  const int wv = (g.wsc * (((130 * SIN[((u6 * 37) >> 8) & 1023]) >> 14) + ((200 * SIN[(((v6 * 34 + u6 * 8) >> 8) + 300) & 1023]) >> 14) +
                           ((120 * SIN[(((v6 * 61 - u6 * 11) >> 8) + 700) & 1023]) >> 14))) >> 8;
  const int vl = v6 + wv + VOFF6;
  int j = (vl * LVI) >> 22;
  j = j < 0 ? 0 : (j > NJ - 1 ? NJ - 1 : j);
  const int t = vl - j * LV6 - HLV6;
  const int uc = (((u6 + g.uo - g.dri) * g.rlu) >> 16) + LANEU[j];
  const int kk = (uc >> 8) - g.kbase;
  const int f = uc & 255;
  int pos = 0, neg = 0;
  for (int n = 0; n < 2; n++) {
    const int r = j * NK + kk - n;
    const int am = g.ram[r];
    if (am == 0) continue;
    const int rel = f + (n << 8) - g.rst[r];
    if (rel < 0 || rel >= g.rlen[r]) continue;
    int at = t - g.rct[r];
    at = at < 0 ? -at : at;
    if (at >= g.rwd[r]) continue;
    const int idx = (rel * g.ril[r]) >> 16;
    const int qa = (at * g.riw[r]) >> 8;
    const int q = (qa * IHW[idx]) >> 8;
    if (q >= 256) continue;
    const int hv = ((((am < 0 ? -am : am) * PRF[idx]) >> 8) * CR[q]) >> 8;
    if (am > 0) {
      if (hv > pos) pos = hv;
    } else if (hv > neg) {
      neg = hv;
    }
  }
  return pos - neg;
}

// one row of LEDs (yy counts from the top margin row) from the samples: the rows between are the mean of the two beside
static void upRow(int yy, int16_t* out) {
  const int16_t* s0 = SB + (yy >> 1) * SW;
  if (yy & 1) {
    const int16_t* s1 = s0 + SW;
    for (int x = 0; x < W; x++) out[x] = (int16_t)((s0[x] + s1[x]) >> 1);
  } else {
    for (int x = 0; x < W; x++) out[x] = s0[x];
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!ready || !SB || !FB) {
    PFCanvas::present();
    return;
  }
  const int r = (int)(((int64_t)tau * 256) / tc);
  const int wB = smooth(clampi((r * 256) / 150, 0, 256));
  const int wA = 256 - smooth(clampi(((r - 64) * 256) / 176, 0, 256));
  prepGen(A, angA(), wA);
  prepGen(B, angB(), wB);
  const int cA = A.c, sA = A.s, cB = B.c, sB = B.s;
  int cut = (2 * halfTurn() * 512) / 130;
  if (cut > 512) cut = 512;

  // pass 1: the height of the snow, in 64ths of a LED, at every LED of every second row,
  // a quarter of the rows each frame (all of them on the first)
  const int phase = fresh ? -1 : (frameNo & 3);
  fresh = false;
  frameNo++;
  for (int ry = 0; ry < SH; ry++) {
    if (phase >= 0 && (ry & 3) != phase) continue;
    const int yy = 2 * ry - M - 64;
    int uA = -32 * cA + yy * sA, vA = 32 * sA + yy * cA;
    int uB = -32 * cB + yy * sB, vB = 32 * sB + yy * cB;
    int16_t* row = SB + ry * SW;
    int t[W];
    for (int cx = 0; cx < SW; cx++) {
      const int a = wA > 0 ? evalGen(A, uA, vA) : 0;
      const int b = wB > 0 ? evalGen(B, uB, vB) : 0;
      // the newer set cuts into the older, the more the two sets differ in direction
      int h;
      if (a > 0) {
        if (b > 0) {
          const int cutA = a - ((b * cut) >> 8);
          h = cutA > b ? cutA : b;
        } else {
          h = a;
        }
      } else {
        h = b > 0 ? b : 0;
      }
      if (a < 0) h += a;
      if (b < 0) h += b;
      t[cx] = h;
      uA += cA; vA -= sA; uB += cB; vB -= sB;
    }
    // smoothed 1 2 1 along the row, so no ridge is narrower than two LED
    row[0] = (int16_t)((3 * t[0] + t[1]) >> 2);
    for (int x = 1; x < W - 1; x++) row[x] = (int16_t)((t[x - 1] + 2 * t[x] + t[x + 1]) >> 2);
    row[W - 1] = (int16_t)((t[W - 2] + 3 * t[W - 1]) >> 2);
  }

  // the sun
  const int sa1 = (int)(cS1 >> 22), sa2 = (int)(cS2 >> 22);
  const int azi = ((52 * SIN[sa1]) >> 14) + ((33 * SIN[sa2]) >> 14);
  const int dsx = SIN[azi & 1023], cza = SIN[(azi + 256) & 1023], dsy = -cza;
  const int tanQ8 = (dsx * 256) / cza;
  const int e = eidx;
  const int sinE = SIN[e] >> 6, cosE = SIN[(e + 256) & 1023] >> 6;
  const int tanE = (SIN[e] * 256) / SIN[(e + 256) & 1023];
  const int drop = (tanE * ((16384 * 256) / cza)) >> 8;
  const int cm3 = 480 + ((cosE * cosE) >> 8);
  const int bs = sinE;  // the light on flat snow
  const int sh = tanQ8 >> 8, fr = tanQ8 & 255;
  const int sunR = SUNC[0], sunG = SUNC[1], sunB = SUNC[2];
  const int ambR = AMBC[0], ambG = AMBC[1], ambB = AMBC[2];

  // pass 2: down the rows from the sun's side, the horizon row (the margin rows only feed it), and a
  // quarter of the panel's rows shaded each frame; the others are the colours they were given
  int16_t* prev = HZ[0] + 1;
  int16_t* cur = HZ[1] + 1;
  for (int x = -1; x <= W; x++) prev[x] = -20000;
  upRow(0, lb[0]);
  upRow(1, lb[1]);
  for (int yy = 0; yy < H + M; yy++) {
    const int y = yy - M;
    const int16_t* row = lb[yy & 3];
    const int16_t* up = yy > 0 ? lb[(yy - 1) & 3] : row;
    const int16_t* dn = row;
    if (yy < H + M - 1) {
      int16_t* nx = lb[(yy + 1) & 3];
      if (yy > 0) upRow(yy + 1, nx);
      dn = nx;
    }
    const int16_t* pp = prev + sh;
    for (int x = 0; x < W; x++) {
      const int hq = row[x] << 2;
      const int p0 = pp[x];
      const int ph = (p0 + (((pp[x + 1] - p0) * fr) >> 8)) - drop;
      const int d = ph - hq;
      cur[x] = (int16_t)(d > 0 ? ph : hq);
      dep[x] = d > 0 ? d : 0;
    }
    cur[-1] = cur[0];
    cur[W] = cur[W - 1];
    int16_t* tmp = prev;
    prev = cur;
    cur = tmp;
    if (y < 0) continue;
    uint8_t* px = FB + y * W * 3;
    if (phase >= 0 && (y & 3) != phase) {
      for (int x = 0; x < W; x++) PFCanvas::setPixel(x, y, px[x * 3], px[x * 3 + 1], px[x * 3 + 2]);
      continue;
    }
    for (int x = 0; x < W; x++) {
      const int hh = row[x];
      const int xl = x > 0 ? x - 1 : x, xr = x < W - 1 ? x + 1 : x;
      const int gs = ((row[xr] - row[xl]) * dsx + (dn[x] - up[x]) * dsy) >> 14;
      int T = bs - ((gs * cm3) >> 8);
      T = T < 0 ? 0 : (T > 256 ? 256 : T);
      int S = (((dep[xl] + 2 * dep[x] + dep[xr]) >> 2) * kp) >> 8;
      S = S > 256 ? 256 : S;
      const int exc = T - bs;
      T = (T * (256 - S)) >> 8;
      const int L = 36 + (((256 - 36) * T) >> 8) + (hh >> 3) + (exc > 0 ? (exc * eb) >> 8 : 0);
      const int k = (L > 255 ? 255 : (L < 0 ? 0 : L)) * 3;
      int cr = COOL[k], cg = COOL[k + 1], cb = COOL[k + 2];
      if (exc >= 10 && S < 128) {
        const int mx = (MIXL[exc] * (256 - 2 * S)) >> 8;
        cr += ((sunR - cr) * mx) >> 8;
        cg += ((sunG - cg) * mx) >> 8;
        cb += ((sunB - cb) * mx) >> 8;
        if (exc > 100) {
          const int am = (AML[exc] * mx) >> 8;
          cr += ((ambR - cr) * am) >> 8;
          cg += ((ambG - cg) * am) >> 8;
          cb += ((ambB - cb) * am) >> 8;
        }
      }
      px[x * 3] = (uint8_t)cr;
      px[x * 3 + 1] = (uint8_t)cg;
      px[x * 3 + 2] = (uint8_t)cb;
      PFCanvas::setPixel(x, y, (uint8_t)cr, (uint8_t)cg, (uint8_t)cb);
    }
  }
  PFCanvas::present();
}
}  // namespace Sastrugi
