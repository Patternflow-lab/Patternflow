// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Prominence
// Author:  patternflow-lab
// Lineage: solar prominences and coronal rain seen in hydrogen-alpha light, the kink instability of a twisted flux rope, post-flare loops, drawn as quadratic B-spline strokes into one emission buffer that a colour table reads
// Twin:    incoming/pattern-study/patterns/prominence.js (the JavaScript is the source of truth)
//
// The device's copy of Prominence, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
//
// Cost. A frame clears one 16-bit emission buffer of 8192 entries, then fills
// the disc below the limb with two reads of a 64 by 64 network tile for each
// LED and the haze above it, one column at a time. Thirty-two spicule pairs add
// a short run of LEDs above the limb. Each standing arch draws up to six
// threads, and a thread is two half passes: the steep part a sample to every
// row, the shallow part a sample to every column, each sample a quadratic
// B-spline of three entries along the thread's thin axis, with a table read for
// the arch's curve and one for its brightness. Rain knots add a 3 by 3 splat
// and four trailing ones. The last pass reads the colour table once per LED
// and writes the 8192 LEDs. No libm call runs after setup(), nothing is
// allocated after it, and the statics come to about 20 KB; the emission buffer
// comes from PFMem.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace Prominence {
const char* NAME = "Prominence";
const char* const KNOB_LABELS[4] = {"Span", "Twist", "Rain", "Heat"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int NA = 5;   // arch slots
constexpr int NT = 6;   // threads in a slot, at most
constexpr int NB = 24;  // rain knots
constexpr int NF = 8;   // flashes on the limb
constexpr int SECOND = 1000000;

// knobs, opening where the Lab opens them
float kSpan = 0.0f;
float kTwist = 2.0f;
float kRain = 0.0f;
float kHeat = 0.06f;

static inline int clampi(int v, int a, int b) { return v < a ? a : (v > b ? b : v); }
static inline int iabs(int v) { return v < 0 ? -v : v; }
static inline int imin(int a, int b) { return a < b ? a : b; }
static inline int imax(int a, int b) { return a > b ? a : b; }

// ---------------------------------------------------------------- tables
static int16_t SIN[4096];  // Q14, 4096 steps a turn (Bhaskara's rational formula)
static int16_t SQ[256];
static uint8_t SIGU[256], SIGC[256], BRT[256];
static uint8_t QW0[16], QW1[16], QW2[16];
static int16_t LIMB[W];
static uint8_t NET[64 * 64];
static uint8_t HAZE[32], PLG[64], FLH[24], SPP[256], SPH[32], SPR[32], SPO[32];
static const int ANCH[5] = {0, 128, 384, 704, 1023};
static const uint8_t BAND[3][5][3] = {
  {{0, 0, 0}, {58, 3, 6}, {190, 24, 18}, {255, 105, 48}, {255, 235, 205}},
  {{0, 0, 0}, {52, 26, 2}, {170, 98, 8}, {255, 185, 55}, {255, 244, 205}},
  {{0, 0, 0}, {30, 8, 62}, {104, 48, 196}, {196, 156, 255}, {255, 250, 255}},
};
static const int SLOT_A[5] = {300, 190, 128, 166, 104};
static const int SLOT_H[5] = {290, 168, 92, 132, 70};

static int isqrt(int n) {
  int r = 0, bit = 1 << 30;
  while (bit > n) bit >>= 2;
  while (bit != 0) {
    if (n >= r + bit) {
      n -= r + bit;
      r = (r >> 1) + bit;
    } else r >>= 1;
    bit >>= 2;
  }
  return r;
}
static uint32_t hsh(int a, int b) {
  uint32_t h = (uint32_t)a * 374761393u + (uint32_t)b * 668265263u;
  h = (h ^ (h >> 13)) * 1274126177u;
  h ^= h >> 16;
  return h & 255u;
}
// t over life in 1/256, kept inside 32 bits
static inline int ratio(int t, int life) {
  const int r = ((t >> 8) * 256) / (life >> 8);
  return r < 256 ? r : 256;
}

// ---------------------------------------------------------------- state
static bool inited = false;
static bool ready = false;
static uint32_t rs;
static uint32_t pp[5];
static int spanS, twS, rainS, heatS, hqCur;
static int erUs;
static uint8_t sMode[NA];
static int32_t sT[NA], sLife[NA], sWait[NA], sX[NA], sRa[NA], sRh[NA], sLean[NA];
static uint8_t sNt[NA];
static int32_t sTurn[NA], sG[NA];
static uint16_t sPh[NA * NT], sGt[NA * NT];
static int16_t sSp[NA * NT];
static uint32_t sSw1[NA], sSw2[NA];
static int32_t sR1[NA], sR2[NA], sEx[NA];
static int8_t bSl[NB];
static uint8_t bTh[NB];
static int32_t bPos[NB], bVel[NB];
static int bAcc;
static int32_t fX[NF], fE[NF], fR[NF];
static int32_t dX[NA], dY[NA], dAL[NA], dAR[NA], dH[NA], dTw[NA], dG[NA], dTn[NA];
static uint8_t dNt[NA];
static int spread, thrK, gainK, discK, hazeK, spK;
static uint16_t* E = nullptr;  // the emission buffer, from PFMem
static uint8_t PAL[1024 * 3];

static uint32_t rnd() {
  uint32_t s = rs;
  s ^= s << 13;
  s ^= s >> 17;
  s ^= s << 5;
  rs = s;
  return rs;
}

static void buildPal(int hq) {
  // hq 0..64: 0 to 32 hydrogen-alpha to gold, 32 to 64 gold to hot
  const int lo = hq <= 32 ? 0 : 1;
  const int m = hq <= 32 ? hq * 8 : (hq - 32) * 8;
  int seg = 0;
  for (int e = 0; e < 1024; e++) {
    while (seg < 3 && e > ANCH[seg + 1]) seg++;
    const int e0 = ANCH[seg], e1 = ANCH[seg + 1];
    const int t = ((e - e0) * 256) / (e1 - e0);
    for (int c = 0; c < 3; c++) {
      const int a0 = BAND[lo][seg][c], a1 = BAND[lo][seg + 1][c];
      const int b0 = BAND[lo + 1][seg][c], b1 = BAND[lo + 1][seg + 1][c];
      const int va = a0 + (((a1 - a0) * t) >> 8);
      const int vb = b0 + (((b1 - b0) * t) >> 8);
      PAL[e * 3 + c] = (uint8_t)(va + (((vb - va) * m) >> 8));
    }
  }
}

void setup() {
  for (int i = 0; i < 2048; i++) {
    const int q = i * (2048 - i);
    const int v = (int)(((int64_t)262144 * q) / (20971520 - 4 * q));
    SIN[i] = (int16_t)v;
    SIN[i + 2048] = (int16_t)(-v);
  }
  for (int i = 0; i < 256; i++) SQ[i] = (int16_t)((isqrt((65025 - i * i) * 256) * 256) / 4080);
  for (int i = 0; i < 256; i++) {
    int k = 0;
    const int target = (i * 16384) / 255;
    while (k < 1024 && SIN[k] < target) k++;
    SIGU[i] = (uint8_t)imin(255, k >> 2);
    int c = 0;
    while (c < 1024 && SIN[(c + 1024) & 4095] > target) c++;
    SIGC[i] = (uint8_t)imin(255, c >> 2);
  }
  for (int i = 0; i < 256; i++) {
    const int r = 255 - i;
    BRT[i] = (uint8_t)(120 + ((135 * ((r * r) >> 8)) >> 8));
  }
  for (int d = 0; d < 16; d++) {
    const int w0 = (128 * (16 - d) * (16 - d) + 128) >> 8;
    const int w2 = (128 * d * d + 128) >> 8;
    QW0[d] = (uint8_t)w0;
    QW2[d] = (uint8_t)w2;
    QW1[d] = (uint8_t)(256 - w0 - w2 > 255 ? 255 : 256 - w0 - w2);
  }
  for (int x = 0; x < W; x++) LIMB[x] = (int16_t)(1568 + ((2 * x - 63) * (2 * x - 63)) / 70);
  {
    uint8_t JX[16], JY[16];
    for (int i = 0; i < 16; i++) {
      JX[i] = (uint8_t)(hsh(i, 3) >> 5);
      JY[i] = (uint8_t)(hsh(i, 9) >> 5);
    }
    for (int y = 0; y < 64; y++)
      for (int x = 0; x < 64; x++) {
        int f1 = 1 << 30, f2 = 1 << 30;
        const int cx = x >> 4, cy = y >> 4;
        for (int j = -1; j <= 1; j++)
          for (int i = -1; i <= 1; i++) {
            const int gx = (cx + i + 4) & 3, gy = (cy + j + 4) & 3;
            const int px = (cx + i) * 16 + 4 + JX[gy * 4 + gx];
            const int py = (cy + j) * 16 + 4 + JY[gy * 4 + gx];
            const int d = (x - px) * (x - px) + (y - py) * (y - py);
            if (d < f1) { f2 = f1; f1 = d; } else if (d < f2) f2 = d;
          }
        const int e = isqrt(f2 * 64) - isqrt(f1 * 64);
        NET[y * 64 + x] = (uint8_t)clampi(255 - e * 9, 0, 255);
      }
  }
  for (int i = 0; i < 32; i++) HAZE[i] = (uint8_t)((255 * 20 * 2 + 20 + i * i) / (2 * (20 + i * i)));
  for (int i = 0; i < 64; i++) PLG[i] = (uint8_t)((255 * (64 - i) * (64 - i) * 2 + 4096) >> 13);
  for (int i = 0; i < 24; i++) FLH[i] = (uint8_t)((255 * 14 * 2 + 14 + i * i) / (2 * (14 + i * i)));
  for (int i = 0; i < 256; i++) SPP[i] = 0;
  for (int i = 0; i < 170; i++) SPP[i] = (uint8_t)isqrt(((4 * i * (170 - i) * 255) / 28900) * 255);
  for (int i = 0; i < 32; i++) {
    SPH[i] = (uint8_t)(3 + (int)(hsh(i, 41) % 8u));
    SPR[i] = (uint8_t)(20 + (int)(hsh(i, 77) % 55u));
    SPO[i] = (uint8_t)hsh(i, 5);
  }
  if (!E) E = (uint16_t*)PFMem::alloc(W * H * 2);

  rs = 0x1b5e3c27u;
  pp[0] = 0x13000000u; pp[1] = 0x91000000u; pp[2] = 0x54000000u; pp[3] = 0x2a000000u; pp[4] = 0xc7000000u;
  spanS = 128; twS = 128; rainS = 128; heatS = 0; hqCur = -1;
  ready = false;
  erUs = 44 * SECOND;
  for (int i = 0; i < NA; i++) {
    sMode[i] = 0; sT[i] = 0; sLife[i] = 0; sWait[i] = 0; sX[i] = 0; sRa[i] = 0; sRh[i] = 0; sLean[i] = 0;
    sNt[i] = 0; sTurn[i] = 0; sG[i] = 0; sSw1[i] = 0; sSw2[i] = 0; sR1[i] = 0; sR2[i] = 0; sEx[i] = 0;
    dX[i] = 0; dY[i] = 0; dAL[i] = 0; dAR[i] = 0; dH[i] = 0; dTw[i] = 0; dG[i] = 0; dTn[i] = 0; dNt[i] = 0;
  }
  for (int i = 0; i < NA * NT; i++) { sPh[i] = 0; sGt[i] = 0; sSp[i] = 0; }
  for (int b = 0; b < NB; b++) { bSl[b] = -1; bTh[b] = 0; bPos[b] = 0; bVel[b] = 0; }
  bAcc = 0;
  for (int i = 0; i < NF; i++) { fX[i] = 0; fE[i] = 0; fR[i] = 0; }
  spread = 0; thrK = 0; gainK = 256; discK = 256; hazeK = 0; spK = 256;
  for (int i = 0; i < 1024 * 3; i++) PAL[i] = 0;
  inited = E != nullptr;
}

static void spawn(int i) {
  const uint32_t r = rnd();
  const uint32_t r2 = rnd();
  sMode[i] = 1;
  sT[i] = 0;
  sLife[i] = 34 * SECOND + (int)((r >> 8) & 0xffffu) * 580;
  sRa[i] = (SLOT_A[i] * (205 + (int)((r >> 4) & 100u))) >> 8;
  sRh[i] = (SLOT_H[i] * (215 + (int)((r >> 12) & 82u))) >> 8;
  sLean[i] = (int)((r2 >> 4) & 255u) - 128;
  sNt[i] = (uint8_t)(4 + (int)((r2 >> 12) & 1u));
  sTurn[i] = 70 + (int)((r2 >> 14) & 63u);
  sG[i] = 0;
  sSw1[i] = r;
  sSw2[i] = r2;
  sR1[i] = 100 + (int)((r2 >> 20) & 90u);
  sR2[i] = 150 + (int)((r >> 20) & 127u);
  const int nt = sNt[i];
  for (int j = 0; j < NT; j++) {
    sPh[i * NT + j] = (uint16_t)((hsh(i * 16 + j, (int)((r >> 3) & 255u)) << 4) & 4095u);
    sGt[i * NT + j] = (uint16_t)(190 + (int)(hsh(j, (int)((r >> 9) & 255u)) >> 2));
    const int tj = nt > 1 ? ((2 * j - (nt - 1)) * 256) / (nt - 1) : 0;
    sSp[i * NT + j] = (int16_t)(tj + ((int)(hsh(i * 8 + j, 17) >> 3) - 16));
  }
  // the feet go where the others are not: the best of six tries
  const int aq = 112 + ((spanS * 336) >> 8);
  const int a = (aq * sRa[i]) >> 8;
  int best = 0, bestD = -1;
  for (int k = 0; k < 6; k++) {
    const uint32_t rr = rnd();
    const int lo = clampi(a + 48, 48, 600), hi = clampi(1008 - a - 48, 400, 960);
    const int x = lo + ((((int)((rr >> 8) & 0xffffu)) * (hi - lo)) >> 16);
    int dmin = 1 << 20;
    for (int o = 0; o < NA; o++) {
      if (o == i || sMode[o] == 0) continue;
      const int d = iabs(x - sX[o]);
      if (d < dmin) dmin = d;
    }
    if (dmin > bestD) { bestD = dmin; best = x; }
  }
  sX[i] = best;
}

static void addFlash(int x, int e, int rad) {
  int k = -1, lowest = 1 << 30;
  for (int i = 0; i < NF; i++) {
    if (fE[i] < lowest) { lowest = fE[i]; k = i; }
  }
  if (k < 0) return;
  fX[k] = x;
  fE[k] = e;
  fR[k] = rad;
}

// the arch's drawn size, from the knobs and its own multipliers
static void derive() {
  const int aq = 112 + ((spanS * 336) >> 8);
  const int hq = 1024 - (((aq - 112) * 3) >> 1);
  const int tw = twS;
  for (int i = 0; i < NA; i++) {
    const int m = sMode[i];
    if (m == 0) { dG[i] = 0; continue; }
    int a = (aq * sRa[i]) >> 8;
    int h = (hq * sRh[i]) >> 8;
    const int s1 = SIN[(sSw1[i] >> 20) & 4095], s2 = SIN[(sSw2[i] >> 20) & 4095];
    h += (h * s1) >> 16;
    a += (a * s2) >> 16;
    // the feet creep the way the arch leans, a little more than a LED in ten seconds
    int x = sX[i] + ((s2 * 66) >> 14) + (m == 1 ? (sLean[i] * (sT[i] >> 12)) >> 14 : 0);
    int g = sG[i];
    // and in its calm life an arch brightens and dims over half a minute on its own
    if (m == 1) g = (g * (256 + (s1 >> 8))) >> 8;
    int twAmp = 8 + ((tw * 72) >> 8);
    int turn = sTurn[i];
    const int t = sT[i];
    if (m == 2) {
      const int s = ratio(t, sLife[i]);
      const int e = (s * s) >> 8;
      h += (h * e * 300) >> 16;
      a += (a * e) >> 9;
      twAmp = imin(90, twAmp + ((twAmp * e * 2) >> 8));
      turn += (e * 40) >> 8;
      g = g + ((e * 330) >> 8);
    } else if (m == 3) {
      const int s = ratio(t, 3500000);
      const int e = (s * s) >> 8;
      h = h * 3 + ((h * e * 6) >> 8);
      a += (a * (s + e)) >> 9;
      twAmp = 90;
      turn += 40 + (s >> 3);
      g = clampi(600 - ((s * 600) >> 8), 0, 600);
    } else if (m == 4) {
      const int s = ratio(t, 12 * SECOND);
      h = ((sEx[i] * (256 - (((256 - s) * (256 - s)) >> 8))) >> 8) + 40;
      a = (a * 190) >> 8;
      twAmp = 6;
      turn = 60;
    }
    if (m == 1 && h > 1150) h = 1150;
    if (h > 30000) h = 30000;
    const int lean = sLean[i];
    dAL[i] = (a * (256 - lean)) >> 8;
    dAR[i] = (a * (256 + lean)) >> 8;
    const int ae = imax(dAL[i], dAR[i]);
    if (x < ae + 40) x = ae + 40;
    if (x > 1008 - ae - 40) x = 1008 - ae - 40;
    if (x < 48) x = 48;
    dX[i] = x;
    dY[i] = LIMB[x >> 4] + 8;
    dH[i] = h;
    dTw[i] = twAmp;
    dTn[i] = turn;
    dG[i] = g;
    dNt[i] = m == 4 ? 5 : sNt[i];
  }
}

static void step(int us, float kS, float kT, float kR, float kH) {
  // the knobs, smoothed so that a turn of one slides the picture and does not jump it
  const int spanT = PFMath::ifloor((kS + 1.0f) * 128.0f + 0.5f);
  const int twT = PFMath::ifloor(kT * 64.0f + 0.5f);
  const int rainT = PFMath::ifloor((kR + 1.0f) * 128.0f + 0.5f);
  const int heatT = PFMath::ifloor(kH * 256.0f + 0.5f);
  spanS += (spanT - spanS) >> 3;
  twS += (twT - twS) >> 3;
  rainS += (rainT - rainS) >> 3;
  heatS += (heatT - heatS) >> 3;
  if (iabs(spanT - spanS) < 8) spanS = spanT;
  if (iabs(twT - twS) < 8) twS = twT;
  if (iabs(rainT - rainS) < 8) rainS = rainT;
  if (iabs(heatT - heatS) < 8) heatS = heatT;
  const int heat = heatS;
  spread = 36 - ((heat * 18) >> 8);
  gainK = 256 + ((heat * 70) >> 8);
  discK = 256 - ((heat * 205) >> 8);
  hazeK = 40 + ((heat * 190) >> 8);
  spK = 256 - ((heat * 200) >> 8);
  thrK = 230 + ((rainS * 540) >> 8) + ((imin(256, twS) * 110) >> 8);

  pp[0] += (uint32_t)us * 1887u;
  pp[1] += (uint32_t)us * 1048u;
  pp[2] += (uint32_t)us * 23u;
  pp[3] += (uint32_t)us * 17u;
  pp[4] += (uint32_t)us;

  const int want = clampi(5 - ((spanS * 3) / 256), 2, 5);
  erUs -= us;
  int erOn = 0;
  for (int i = 0; i < NA; i++) if (sMode[i] >= 2) erOn = 1;

  for (int i = 0; i < NA; i++) {
    const int m = sMode[i];
    if (m == 0) {
      sWait[i] -= us;
      if (sWait[i] <= 0 && i < want) spawn(i);
      continue;
    }
    sT[i] += us;
    sSw1[i] += (uint32_t)(us * sR1[i]);
    sSw2[i] += (uint32_t)(us * sR2[i]);
    if (m == 1) {
      const int t = sT[i];
      int tg = 256;
      if (t < 6 * SECOND) tg = ratio(t, 6 * SECOND);
      const int lifeEnd = sLife[i] - 5 * SECOND;
      if (t > lifeEnd) tg = imax(0, ratio(sLife[i] - t, 5 * SECOND));
      if (i >= want) tg = 0;
      if (sG[i] < tg) sG[i] = imin(tg, sG[i] + ((us * 256) / (6 * SECOND)) + 1);
      else if (sG[i] > tg) sG[i] = imax(tg, sG[i] - ((us * 256) / (2 * SECOND)) - 1);
      if ((t > sLife[i] || i >= want) && sG[i] <= 0) {
        sMode[i] = 0;
        sWait[i] = 1500000 + (int)((rnd() >> 12) % 5000000u);
      }
    } else if (m == 2) {
      if (sT[i] >= sLife[i]) {
        sMode[i] = 3;
        sT[i] = 0;
        addFlash(dX[i] - dAL[i], 900, 9);
        addFlash(dX[i] + dAR[i], 900, 9);
      }
    } else if (m == 3) {
      if (sT[i] >= 3500000) {
        addFlash(dX[i] - dAL[i], 1023, 9);
        addFlash(dX[i] + dAR[i], 1023, 9);
        sMode[i] = 4;
        sT[i] = 0;
        sEx[i] = ((sRh[i] * 700) >> 8) + 120;
        sG[i] = 600;
      }
    } else if (m == 4) {
      sG[i] = imax(0, 600 - ((ratio(sT[i], 30 * SECOND) * 600) >> 8));
      if (sT[i] >= 30 * SECOND) {
        sMode[i] = 0;
        sWait[i] = 2000000 + (int)((rnd() >> 12) % 6000000u);
        sG[i] = 0;
      }
    }
  }
  if (erUs <= 0) {
    if (!erOn) {
      int pick = -1;
      const uint32_t r = rnd();
      for (int k = 0; k < NA; k++) {
        const int i = (int)((uint32_t)k + (r >> 9)) % NA;
        if (sMode[i] == 1 && sT[i] > 12 * SECOND && sG[i] >= 250 && i < 3) { pick = i; break; }
      }
      if (pick >= 0) {
        sX[pick] += (sLean[pick] * (sT[pick] >> 12)) >> 14;  // it keeps where it has crept to
        sMode[pick] = 2;
        sT[pick] = 0;
        sLife[pick] = 13 * SECOND - ((twS * 32000) >> 8);
        for (int b = 0; b < NB; b++) if (bSl[b] == pick) bSl[b] = -1;
        const uint32_t r2 = rnd();
        const int tq = 256 - imin(256, twS);
        const int mean = 24 * SECOND + tq * tq * 1900;
        erUs = (mean >> 8) * (154 + (int)((r2 >> 8) & 205u));
      } else erUs = 2 * SECOND;
    } else erUs = 2 * SECOND;
  }

  // the flashes die down
  for (int i = 0; i < NF; i++) {
    if (fE[i] > 0) {
      fE[i] -= (fE[i] * us) / (fR[i] > 6 ? 1600000 : 500000);
      fE[i] -= (us >> 9);
      if (fE[i] < 6) fE[i] = 0;
    }
  }

  // the rain: knots leave the top of a thread and run down a leg
  const int hot = heatS;
  const int kq = rainS;
  int rateMilli = kq < 128 ? (kq * 1400) >> 7 : 1400 + (((kq - 128) * 4200) >> 7);
  rateMilli = (rateMilli * (256 - ((hot * 170) >> 8))) >> 8;
  bAcc += (us >> 4) * rateMilli;
  const int need = 1000 * (SECOND >> 4);
  if (bAcc >= need) {
    bAcc -= need;
    if (bAcc > need) bAcc = 0;
    int slot = -1, tries = 0;
    const uint32_t r = rnd();
    while (tries < NA) {
      const int i = (int)((uint32_t)tries + (r >> 10)) % NA;
      if (sMode[i] == 1 && sG[i] > 140) { slot = i; break; }
      tries++;
    }
    if (slot >= 0) {
      for (int b = 0; b < NB; b++) {
        if (bSl[b] < 0) {
          bSl[b] = (int8_t)slot;
          bTh[b] = (uint8_t)((r >> 4) % (uint32_t)sNt[slot]);
          bPos[b] = 24000 + (int)((r >> 12) & 0xffu) * 70;
          bVel[b] = (int)((r >> 20) & 0x3ffu) * 3 - 1500;
          break;
        }
      }
    }
  }
  for (int b = 0; b < NB; b++) {
    const int sl = bSl[b];
    if (sl < 0) continue;
    if (sMode[sl] != 1) { bSl[b] = -1; continue; }
    const int idx = (bPos[b] >> 5) & 4095;
    const int cosv = SIN[(idx + 1024) & 4095];
    const int hq = imax(160, dH[sl]);
    const int acc = -((cosv * (4672000 / hq)) >> 14);
    int v = bVel[b] + ((acc * us) / SECOND);
    v -= ((v >> 8) * us) / 7812;
    v = clampi(v, -42000, 42000);
    bVel[b] = v;
    bPos[b] += ((v >> 4) * us) / 62500;
    if (bPos[b] < 500 || bPos[b] > 65036) {
      const bool right = bPos[b] < 32768;
      addFlash(right ? dX[sl] + dAR[sl] : dX[sl] - dAL[sl], (420 * sG[sl]) >> 8, 4);
      bSl[b] = -1;
    }
  }
  derive();
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &kSpan, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &kTwist, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &kRain, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &kHeat, 0.0f, 1.0f, 1.0f / 48.0f);
  if (!inited) return;
  const float v0 = kSpan < -1.0f ? -1.0f : kSpan > 1.0f ? 1.0f : kSpan;
  const float v1 = kTwist < 0.0f ? 0.0f : kTwist > 4.0f ? 4.0f : kTwist;
  const float v2 = kRain < -1.0f ? -1.0f : kRain > 1.0f ? 1.0f : kRain;
  const float v3 = kHeat < 0.0f ? 0.0f : kHeat > 1.0f ? 1.0f : kHeat;
  if (!ready) {
    ready = true;
    spanS = PFMath::ifloor((v0 + 1.0f) * 128.0f + 0.5f);
    twS = PFMath::ifloor(v1 * 64.0f + 0.5f);
    rainS = PFMath::ifloor((v2 + 1.0f) * 128.0f + 0.5f);
    heatS = PFMath::ifloor(v3 * 256.0f + 0.5f);
    // the first twenty seconds are lived before the first frame, so it opens on arches that have grown
    for (int i = 0; i < NA; i++) { sMode[i] = 0; sWait[i] = 0; }
    for (int k = 0; k < 600; k++) step(33333, v0, v1, v2, v3);
  }
  int us = (int)(dt * 1000000.0f + 0.5f);
  if (us > 66666) us = 66666;
  if (us < 0) us = 0;
  step(us, v0, v1, v2, v3);
  const int hq = (heatS * 64 + 128) >> 8;
  if (hq != hqCur) { hqCur = hq; buildPal(hq); }
}

// ---------------------------------------------------------------- drawing
static inline void splatX(int y, int xq, int v) {
  if (y < 0 || y >= H) return;
  const int c = (xq + 8) >> 4;
  const int d = xq - c * 16 + 8;
  const int w0 = QW0[d], w1 = QW1[d], w2 = QW2[d];
  const int base = y * W + c;
  if (c - 1 >= 0 && c - 1 < W) E[base - 1] += (uint16_t)((v * w0) >> 8);
  if (c >= 0 && c < W) E[base] += (uint16_t)((v * w1) >> 8);
  if (c + 1 >= 0 && c + 1 < W) E[base + 1] += (uint16_t)((v * w2) >> 8);
}

static inline void splatY(int x, int yq, int v) {
  if (x < 0 || x >= W) return;
  const int c = (yq + 8) >> 4;
  const int d = yq - c * 16 + 8;
  const int w0 = QW0[d], w1 = QW1[d], w2 = QW2[d];
  if (c - 1 >= 0 && c - 1 < H) E[(c - 1) * W + x] += (uint16_t)((v * w0) >> 8);
  if (c >= 0 && c < H) E[c * W + x] += (uint16_t)((v * w1) >> 8);
  if (c + 1 >= 0 && c + 1 < H) E[(c + 1) * W + x] += (uint16_t)((v * w2) >> 8);
}

static void splat2(int xq, int yq, int v) {
  const int cx = (xq + 8) >> 4, dx = xq - cx * 16 + 8;
  const int cy = (yq + 8) >> 4, dy = yq - cy * 16 + 8;
  const int wx[3] = {QW0[dx], QW1[dx], QW2[dx]}, wy[3] = {QW0[dy], QW1[dy], QW2[dy]};
  for (int j = 0; j < 3; j++) {
    const int y = cy - 1 + j;
    if (y < 0 || y >= H) continue;
    const int vy = (v * wy[j]) >> 8;
    for (int i = 0; i < 3; i++) {
      const int x = cx - 1 + i;
      if (x < 0 || x >= W) continue;
      E[y * W + x] += (uint16_t)((vy * wx[i]) >> 8);
    }
  }
}

// one thread of an arch: one half after the other, steep part by rows, shallow part by columns
static void drawThread(int xc, int yb, int aL, int aR, int Hh, int am, int turn, int tph, int g, int fph) {
  for (int side = 1; side >= -1; side -= 2) {
    int aa = side > 0 ? aR : aL;
    if (aa < 24) aa = 24;
    const int dd = isqrt(aa * aa + Hh * Hh);
    const int ust = clampi((255 * Hh) / dd, 1, 255);
    const int cst = clampi((255 * aa) / dd, 1, 255);
    // steep part, a sample to every row
    for (int y = yb >> 4; y >= 0; y--) {
      const int dyq = yb - (y << 4);
      if (dyq < 0) continue;
      if (dyq > Hh) break;
      const int ui = imin(255, (dyq * 255) / Hh);
      if (ui > ust) break;
      const int sg = SIGU[ui];
      const int xo = (aa * SQ[ui]) >> 8;
      const int psi = ((((side > 0 ? sg : 512 - sg) * turn) >> 2) + tph) & 4095;
      const int o = (am * SIN[psi]) >> 14;
      const int xs = xc + side * (xo + o);
      const int fl = 200 + (SIN[((sg << 4) + fph) & 4095] >> 7);
      const int v = (((BRT[sg] * fl) >> 8) * g) >> 8;
      splatX(y, xs, v);
    }
    // shallow part, a sample to every column
    int X = side > 0 ? (xc + 15) >> 4 : (xc - 1) >> 4;
    for (; X >= 0 && X < W; X += side) {
      const int dxq = side > 0 ? (X << 4) - xc : xc - (X << 4);
      if (dxq < 0) continue;
      if (dxq > aa) break;
      const int ci = (dxq * 255) / aa;
      if (ci > cst) continue;
      const int sg = SIGC[ci];
      const int yq = yb - ((Hh * SQ[ci]) >> 8);
      const int psi = ((((side > 0 ? sg : 512 - sg) * turn) >> 2) + tph) & 4095;
      const int o = (am * SIN[psi]) >> 14;
      const int fl = 200 + (SIN[((sg << 4) + fph) & 4095] >> 7);
      const int v = (((BRT[sg] * fl) >> 8) * g) >> 8;
      splatY(X, yq - o, v);
    }
  }
}

static void beadXY(int sl, int thr, int pos, int* ox, int* oy) {
  const int tj = sSp[sl * NT + thr];
  const int idx = (pos >> 5) & 4095;
  const int sn = SIN[idx], cs = SIN[(idx + 1024) & 4095];
  const bool right = idx < 1024;
  const int a = right ? dAR[sl] : dAL[sl];
  const int aj = a + ((tj * spread) >> 8);
  const int hj = (dH[sl] * (256 + ((tj * 70) >> 8))) >> 8;
  const int sg = right ? idx >> 2 : (2047 - idx) >> 2;
  const int psi = ((((right ? sg : 512 - sg) * dTn[sl]) >> 2) + sPh[sl * NT + thr] + (int)(pp[1] >> 20)) & 4095;
  const int o = (dTw[sl] * SIN[psi]) >> 14;
  *ox = dX[sl] + ((aj * cs) >> 14) + ((o * cs) >> 14);
  *oy = dY[sl] - ((hj * sn) >> 14) - ((o * sn) >> 14);
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!inited || !E) {
    PFCanvas::present();
    return;
  }
  memset(E, 0, W * H * 2);

  // the disc, the haze and the fringe, a column at a time
  const int ox1 = (int)((pp[2] >> 21) & 63u), oy1 = (int)((pp[3] >> 22) & 63u);
  const int ox2 = 63 - (int)((pp[3] >> 21) & 63u), oy2 = (int)((pp[2] >> 23) & 63u);
  const uint32_t ts = pp[4];
  for (int x = 0; x < W; x++) {
    const int lr = LIMB[x] >> 4;
    for (int y = lr + 1; y < H; y++) {
      const int d = y - lr;
      const int n1 = NET[((y + oy1) & 63) * 64 + ((x + ox1) & 63)];
      const int n2 = NET[((y * 2 + oy2) & 63) * 64 + ((x * 2 + ox2) & 63)];
      int v = (n1 * 160 + n2 * 96) >> 8;
      v = 100 + ((((v * v) >> 8) * 260) >> 8);
      const int dk = 256 - imin(d * 6, 120);
      // bright patches drift over the disc on two slow waves that never line up
      const int wv = 256 + ((SIN[(x * 56 + y * 24 + (int)(pp[2] >> 19)) & 4095] * 80) >> 14) + ((SIN[(x * 30 - y * 40 + (int)(pp[3] >> 18)) & 4095] * 60) >> 14);
      E[y * W + x] = (uint16_t)(((((v * dk) >> 8) * discK >> 8) * wv) >> 8);
    }
    for (int i = 1; i < 32; i++) {
      const int y = lr - i;
      if (y < 0) break;
      E[y * W + x] += (uint16_t)((HAZE[i] * hazeK) >> 9);
    }
  }
  // the spicules, a pair of columns each
  for (int gi = 0; gi < 32; gi++) {
    const int ph = (int)(((ts >> 10) * (uint32_t)SPR[gi]) / 977u) + SPO[gi];
    const int prof = SPP[ph & 255];
    const int hs = (((SPH[gi] * spK) >> 8) * prof) >> 8;
    for (int c = 0; c < 2; c++) {
      const int x = gi * 2 + c;
      const int lr = LIMB[x] >> 4;
      for (int i = 0; i <= hs; i++) {
        const int y = lr - i;
        if (y < 0) break;
        const int f0 = hs > 0 ? 255 - ((i * 255) / (hs + 1)) : 255;
        const int f = (f0 * f0) >> 8;
        const int v = (f * (c == 0 ? 4 : 3) * (90 + (SPO[gi] >> 3))) >> 9;
        E[y * W + x] += (uint16_t)v;
      }
    }
  }
  // the glow at a foot of every standing arch
  for (int i = 0; i < NA; i++) {
    if (dG[i] <= 0) continue;
    const int g = dG[i];
    for (int f = 0; f < 2; f++) {
      const int fx = (dX[i] + (f ? dAR[i] : -dAL[i]) + 8) >> 4;
      const int fy = dY[i] >> 4;
      for (int dy = -6; dy <= 3; dy++) {
        const int y = fy + dy;
        if (y < 0 || y >= H) continue;
        for (int dx = -9; dx <= 9; dx++) {
          const int x = fx + dx;
          if (x < 0 || x >= W) continue;
          const int q = (dx * dx + 4 * dy * dy) >> 2;
          if (q >= 64) continue;
          E[y * W + x] += (uint16_t)((PLG[q] * g * 30) >> 14);
        }
      }
    }
  }
  // the threads
  for (int i = 0; i < NA; i++) {
    if (dG[i] <= 0) continue;
    const int nt = dNt[i];
    for (int j = 0; j < nt; j++) {
      const int tj = sSp[i * NT + j];
      const int hj = (dH[i] * (256 + ((tj * 70) >> 8))) >> 8;
      const int add = (tj * spread) >> 8;
      const int gt = (sGt[i * NT + j] * dG[i]) >> 8;
      const int gg = (((gt * gainK) >> 8) * thrK) >> 7;
      const int tph = (sPh[i * NT + j] + (int)(pp[1] >> 20)) & 4095;
      const int fph = (int)(pp[0] >> 20) + sPh[i * NT + j] * 3;
      drawThread(dX[i], dY[i], dAL[i] + add, dAR[i] + add, imax(hj, 96), dTw[i], dTn[i], tph, gg, fph);
    }
  }
  // the rain
  int bx = 0, by = 0;
  for (int b = 0; b < NB; b++) {
    const int sl = bSl[b];
    if (sl < 0) continue;
    const int g = (dG[sl] * gainK) >> 8;
    beadXY(sl, bTh[b], bPos[b], &bx, &by);
    splat2(bx, by, (g * 1400) >> 8);
    const int sgn = bVel[b] > 0 ? -1 : 1;
    const int sp = imin(60, iabs(bVel[b]) >> 7);
    for (int k = 1; k <= 4; k++) {
      beadXY(sl, bTh[b], bPos[b] + sgn * k * (sp * 16 + 90), &bx, &by);
      splat2(bx, by, (g * (700 >> k)) >> 8);
    }
  }
  // the flashes along the limb
  for (int k = 0; k < NF; k++) {
    const int e = fE[k];
    if (e <= 0) continue;
    const int fx = (fX[k] + 8) >> 4;
    const int rad = fR[k] > 6 ? 20 : 11;
    for (int dy = -2; dy <= 2; dy++) {
      const int wy = dy == 0 ? 256 : iabs(dy) == 1 ? 150 : 50;
      for (int dx = -rad; dx <= rad; dx++) {
        const int x = fx + dx;
        if (x < 0 || x >= W) continue;
        const int y = (LIMB[x] >> 4) + dy - 1;
        if (y < 0 || y >= H) continue;
        const int dd = iabs(dx) * (fR[k] > 6 ? 1 : 2);
        E[y * W + x] += (uint16_t)((((FLH[imin(23, dd)] * e) >> 8) * wy) >> 8);
      }
    }
  }
  for (int y = 0; y < H; y++) {
    for (int x = 0; x < W; x++) {
      int e = E[y * W + x];
      if (e > 1023) e = 1023;
      const int f = e * 3;
      PFCanvas::setPixel(x, y, PAL[f], PAL[f + 1], PAL[f + 2]);
    }
  }
  PFCanvas::present();
}
}  // namespace Prominence
