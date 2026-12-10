// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Blue Sunset
// Author:  patternflow-lab
// Lineage: the sunset Curiosity's Mastcam took at Gale crater on sol 956 (15 April 2015) and its twilight clouds of early 2023, from memory, not checked; the blue aureole as forward scattering by micron-sized dust that keeps blue light closer to the Sun's direction than red (the explanation Mark Lemmon gave for that image), each colour's lobe a Henyey-Greenstein phase function (Henyey and Greenstein, 1941); original, pattern round 405
// Twin:    incoming/pattern-study/patterns/blue-sunset.js (the JavaScript is the source of truth)
//
// The device's copy of Blue Sunset, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. The picture is integers; only the four knob values come in as
// floats. setup() builds the tables once: the sine, 2^x and log2 on eight
// bits of mantissa, the cosine of each of 600 bins of distance from the Sun
// (64 to a doubling, so a LED finds its bin with one count of leading zeros),
// the broad lobe and the ice clouds' lobe on those bins, per row the air mass
// and where the cloud deck lies, an arctangent by ratio, the tone and the
// colour ratio curve. It weaves the 128 x 48 cloud deck and takes 32 KB from
// PFMem for the sky. When Dust, Dusk or Fines moves, the sky is worked out
// again: the red and blue Henyey-Greenstein lobes on the 600 bins, a light
// for each colour on each row, and the toned colour of all 8192 LEDs into
// those 32 KB. That is about 9 ms on the board, so a frame while one of those
// knobs turns takes about 16 ms. With the knobs still, a frame reads the deck
// once for each of 512 ray angles on three far rows, and once a sky row blends
// the two deck rows that row crosses; a LED then reads its sky colour, its
// ray through the ratio table and its cloud. No libm call runs after setup()
// and nothing is allocated after it.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace BlueSunset {
const char* NAME = "Blue Sunset";
const char* const KNOB_LABELS[4] = {"Dust", "Dusk", "Clouds", "Fines"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int W = 64;
constexpr int H = 128;
constexpr int HZ = 106;
constexpr int NB = 600;
constexpr int NU = 128;
constexpr int NW = 48;
constexpr int NBD = 24;
constexpr int NS = 8;
constexpr int ND = 2;
constexpr int NT = 1200;
constexpr int NRAT = 640;
constexpr int SX = 488;
constexpr int EXPO = -1100;
constexpr int CLX = 1170;
constexpr int TMID = -768;
constexpr int TSLOPE = 480;

float dustK = 0.0f, duskK = 2.0f, cloudsK = 0.0f, finesK = 0.06f;  // where the Lab opens them


static int16_t SIN[1024];
static int32_t EXPF[257];
static uint8_t LG[256];
static int16_t COSB[NB];
static int16_t MS[NB];
static uint16_t ICE[NB];
static int16_t EV[H], MV[H], WZ[H], DU[H], HWC[H], MUV[H];
static int16_t ATN[1025];
static int16_t BUMP[65];
static uint8_t TONE[NT];
static uint16_t RAT[NRAT];

static bool built = false;
static bool first = true;
static uint32_t tr = 0u;
static uint32_t tms = 0u;
static int k1s = 0, k2s = 0, k3s = 0, k4s = 0;
static int ph3 = 0;
// the cloud deck
static uint8_t CT[NU * NW];
static uint32_t scroll = 0u;
static int wsc = 0;
static int col = 0;
static int bwc[NBD], bdw[NBD], bam[NBD], bdr[NBD], bkw[NBD], blf[NBD], bag[NBD];
static uint32_t brp[NBD], brk[NBD], bfp[NBD], bfk[NBD];
// the sky as it stands for the knobs where they are, kept until Dust, Dusk or Fines moves
static int c1 = 0, c2 = 0, c4 = 0;
static uint32_t* SKY = nullptr;  // W * H, 0xBBGGRR, from PFMem
static int16_t LPR[NB], LPG[NB], LPB[NB];
static int16_t LRR[H], LRG[H], LRB[H];
static uint32_t CLT[NB];
static int32_t INVR[H];
static uint8_t RFY[H];
static int16_t RAY[512];
static int16_t RAW[512];
static int VL[32];
static int rays = 0, thr = 255, gain = 0, sy = 0, rimTop = HZ;
static int sunR = 0, sunG = 0, sunB = 0;
static int sunw[9];
static int rim[W];
// stars
static int sx[NS], syy[NS], sm[NS], sc[NS];
static int sw[NS * 9];
static int stv = 0;
static int stc[W * 3];
// dust devils
static int don[ND], ddx[ND], dbase[ND], dh[ND], dw0[ND], dw1[ND], dage[ND], dlife[ND], dvx[ND], dlean[ND], dph[ND];
static int dnext = 0;

static uint32_t rs = 1u;
static uint32_t rnd() {
  rs ^= rs << 13;
  rs ^= rs >> 17;
  rs ^= rs << 5;
  return rs;
}
static inline int rr(int n) { return (int)(rnd() % (uint32_t)n); }

static inline int sinq4(int i) {
  const int a = (i >> 4) & 1023;
  return SIN[a] + (((SIN[(a + 1) & 1023] - SIN[a]) * (i & 15)) >> 4);
}
// log2 of a positive whole number in Q8
static inline int log2q(uint32_t n) {
  const int e = 31 - __builtin_clz(n);
  const int m = e >= 8 ? (int)((n >> (e - 8)) & 255u) : (int)((n << (8 - e)) & 255u);
  return e * 256 + LG[m];
}
// 2^(l/256) in Q(q)
static inline int lin(int l, int q) {
  const int e = l >> 8;
  const int v = EXPF[l & 255];
  const int sh = e + q - 15;
  if (sh >= 16) return v << 16;
  return sh >= 0 ? v << sh : sh > -31 ? v >> -sh : 0;
}
// log2 of the Henyey-Greenstein phase function in Q8, g in Q15, the cosine in Q14
static inline int lhg(int g, int c) {
  const int g2 = (g * g) >> 15;
  const int den = 32768 + g2 - ((2 * g * c) >> 14);
  return log2q((uint32_t)(32768 - g2)) - 3840 - ((3 * (log2q((uint32_t)den) - 3840)) >> 1);
}
// a colour given as the log2 (Q8) of each channel, toned and packed as 0xBBGGRR
static inline uint32_t tl(int lr, int lg, int lb) {
  const int lm = lr > lg ? (lr > lb ? lr : lb) : lg > lb ? lg : lb;
  int it = (lm >> 2) - 200;
  it = it < 0 ? 0 : it >= NT ? NT - 1 : it;
  const int v = TONE[it];
  int kr = (lm - lr) >> 2;
  int kg = (lm - lg) >> 2;
  int kb = (lm - lb) >> 2;
  kr = kr >= NRAT ? NRAT - 1 : kr;
  kg = kg >= NRAT ? NRAT - 1 : kg;
  kb = kb >= NRAT ? NRAT - 1 : kb;
  return (uint32_t)((v * RAT[kr]) >> 8) | ((uint32_t)((v * RAT[kg]) >> 8) << 8) | ((uint32_t)((v * RAT[kb]) >> 8) << 16);
}
// the bin of distance from the Sun of the LED at (x, y)
static inline int binOf(int x, int y, int syq) {
  const int dxq = x * 16 + 8 - SX;
  const int dyq = y * 16 + 8 - syq;
  const int r2 = (dxq * dxq + dyq * dyq) >> 4;
  const int b = r2 > 0 ? log2q((uint32_t)r2) >> 3 : 0;
  return b >= NB ? NB - 1 : b;
}

static void buildTables() {
  for (int i = 0; i < 512; i++) {
    const int64_t v = (int64_t)i * (512 - i);
    const int q = (int)((v * 262144) / (1310720 - 4 * v));
    SIN[i] = (int16_t)q;
    SIN[i + 512] = (int16_t)-q;
  }
  EXPF[0] = 32768;
  for (int k = 0; k < 256; k++) EXPF[k + 1] = (int32_t)(((int64_t)EXPF[k] * 32857 + 16384) >> 15);
  {
    int j = 0;
    for (int m = 0; m < 256; m++) {
      const int t = 32768 + 128 * m;
      while (j < 255 && EXPF[j + 1] <= t) j++;
      LG[m] = (uint8_t)(j < 255 && EXPF[j + 1] - t < t - EXPF[j] ? j + 1 : j);
    }
  }
  for (int b = 0; b < NB; b++) {
    const int th = lin(b * 4 - 380, 4);
    const int c = sinq4(4096 - th);
    COSB[b] = (int16_t)c;
    MS[b] = (int16_t)lin(lhg(8192, c), 10);
    ICE[b] = (uint16_t)((lin(lhg(22938, c), 10) + lin(lhg(6554, c), 10) * 3) >> 2);
  }
  for (int y = 0; y < H; y++) {
    const int ev = (HZ - y) * 128 - 64;
    EV[y] = (int16_t)ev;
    MV[y] = 0;
    WZ[y] = 0;
    DU[y] = 0;
    HWC[y] = 0;
    MUV[y] = 0;
    if (y >= HZ) continue;
    const int iq = (ev * 8) / 45;
    const int s = sinq4(iq);
    MV[y] = (int16_t)(4194304 / (s + 737));
    MUV[y] = (int16_t)s;
    const int hy = HZ - y;
    WZ[y] = (int16_t)(hy * 102);
    DU[y] = (int16_t)(1310720 / (40 + hy * 2));
    HWC[y] = (int16_t)(ev < 640 ? 0 : ev < 1280 ? ((ev - 640) * 256) / 640 : 256);
  }
  for (int i = 0; i <= 1024; i++) {
    const int q = i - 512;
    const int aq = q < 0 ? -q : q;
    int lo = 0;
    int hi = 4096;
    while (hi - lo > 1) {
      const int m = (lo + hi) >> 1;
      if (sinq4(m) * 64 <= aq * sinq4(4096 - m)) lo = m;
      else hi = m;
    }
    const int a = (lo + 8) >> 4;
    ATN[i] = (int16_t)(q < 0 ? -a : a);
  }
  for (int i = 0; i <= 64; i++) {
    const int u = 4096 - i * i;
    BUMP[i] = (int16_t)((u * u) >> 16);
  }
  for (int i = 0; i < NT; i++) {
    const int x = i * 4 - 2272;
    int t = ((x - TMID) * TSLOPE) >> 8;
    if (t > 3584) t = 3584;
    if (t < -3584) t = -3584;
    const int den = 65536 + lin(-t, 16);
    int v = 16711680 / den;
    v = v < 3 ? 0 : v;
    TONE[i] = (uint8_t)v;
  }
  for (int k = 0; k < NRAT; k++) RAT[k] = (uint16_t)lin(-((k * 4 * 218) >> 8), 8);
}

// a new band for the cloud deck: a streak at some distance, its ripples and how long it runs along the wind
static void newBand(int j) {
  bwc[j] = rr(NW * 256);
  bdw[j] = 300 + rr(480);
  bam[j] = 150 + rr(106);
  bdr[j] = rr(25) - 12;
  brp[j] = (uint32_t)rr(1024) << 16;
  brk[j] = (uint32_t)(60 + rr(100)) << 16;
  bfp[j] = (uint32_t)rr(1024) << 16;
  bfk[j] = (uint32_t)(90 + rr(120)) << 16;
  bkw[j] = rr(97) - 48;
  blf[j] = 14 + rr(30);
  bag[j] = 0;
}

// the next column of the cloud deck, woven from the bands where they are now
static void weave(int u) {
  for (int w = 0; w < NW; w++) {
    int acc = 0;
    const int wq = w * 256 + 128;
    for (int j = 0; j < NBD; j++) {
      int dd = (wq - bwc[j]) % (NW * 256);
      if (dd < 0) dd += NW * 256;
      if (dd > NW * 128) dd = NW * 256 - dd;
      const int k = (dd << 6) / bdw[j];
      if (k >= 64) continue;
      const int ag = bag[j];
      const int lf = blf[j];
      int env = ag < 12 ? (ag * 64) / 3 : lf - ag < 12 ? ((lf - ag) * 64) / 3 : 256;
      if (env < 0) env = 0;
      const int clump = 64 + ((96 * (16384 + SIN[(brp[j] >> 16) & 1023])) >> 14);
      const int fib = 140 + ((116 * (16384 + SIN[((int)(bfp[j] >> 16) + w * bkw[j]) & 1023])) >> 15);
      const int rip = (clump * fib) >> 8;
      acc += (((bam[j] * BUMP[k]) >> 8) * rip * env) >> 16;
    }
    CT[w * NU + u] = (uint8_t)(acc > 255 ? 255 : acc);
  }
  for (int j = 0; j < NBD; j++) {
    bwc[j] += bdr[j];
    if (bwc[j] < 0) bwc[j] += NW * 256;
    else if (bwc[j] >= NW * 256) bwc[j] -= NW * 256;
    brp[j] += brk[j];
    bfp[j] += bfk[j];
    bag[j]++;
    if (bag[j] >= blf[j]) newBand(j);
  }
}

// the cloud deck's density at u (Q8 texels) on a row given as its two texture rows and the step between
static inline int deck(int uq, int o0, int o1, int fw) {
  const int u0 = (uq >> 8) & (NU - 1);
  const int u1 = (u0 + 1) & (NU - 1);
  const int fu = uq & 255;
  const int a0 = CT[o0 + u0];
  const int a = a0 + (((CT[o0 + u1] - a0) * fu) >> 8);
  const int b0 = CT[o1 + u0];
  const int b = b0 + (((CT[o1 + u1] - b0) * fu) >> 8);
  return a + (((b - a) * fw) >> 8);
}

static void spawnDevil(int d) {
  don[d] = 1;
  ddx[d] = (6 + rr(52)) * 16;
  const int near = rr(256);
  dbase[d] = (HZ + 1) * 16 + ((near * 9 * 16) >> 8);
  dh[d] = 10 + ((near * 18) >> 8) + rr(5);
  dw0[d] = 14 + ((near * 14) >> 8);
  dw1[d] = 30 + ((near * 40) >> 8);
  dage[d] = 0;
  dlife[d] = 22000 + rr(22000);
  dvx[d] = rr(7) - 3;
  dlean[d] = rr(97) - 48;
  dph[d] = rr(1024);
}

// everything Dust, Dusk and Fines decide: the dust, the Sun, the light by row and colour, and the sky per LED, toned
static void sky(int ka, int kb, int kd) {
  const int tauL = -132 + ((ka * (ka < 0 ? 512 : 384)) >> 12) - (kd > 0 ? (kd * 512) >> 12 : 0);
  const int alpha = kd <= 0 ? (-77 * (4096 + kd)) >> 12 : -77 + ((1101 * kd) >> 12);
  const int tauR = lin(tauL - ((alpha * 62) >> 8), 8);
  const int tauG = lin(tauL, 8);
  const int tauB = lin(tauL + ((alpha * 74) >> 8), 8);
  const int f4 = kd < 0 ? -kd : kd;
  const int gR = kd < 0 ? 21627 + (((26870 - 21627) * f4) >> 12) : 21627 + (((4915 - 21627) * f4) >> 12);
  const int gB = kd < 0 ? 26870 + (((26870 - 26870) * f4) >> 12) : 26870 + (((4915 - 26870) * f4) >> 12);
  const int gG = (gR + gB) >> 1;
  const int oR = kd < 0 ? 248 + (((232 - 248) * f4) >> 12) : 248 + (((250 - 248) * f4) >> 12);
  const int oG = kd < 0 ? 230 + (((225 - 230) * f4) >> 12) : 230 + (((252 - 230) * f4) >> 12);
  const int oB = kd < 0 ? 205 + (((214 - 205) * f4) >> 12) : 205 + (((254 - 205) * f4) >> 12);
  const int qR = (gR >> 6) << 6;
  const int qB = (gB >> 6) << 6;
  const int beta = 256 - lin(-((tauG * 222) >> 8), 8);
  const int mR = (oR * oR) >> 8;
  const int mG = (oG * oG) >> 8;
  const int mB = (oB * oB) >> 8;
  for (int b = 0; b < NB; b++) {
    const int c = COSB[b];
    const int hr = lin(lhg(qR, c), 10);
    const int hb = lin(lhg(qB, c), 10);
    const int hg = (hr + hb) >> 1;
    const int ms2 = MS[b];
    LPR[b] = (int16_t)log2q((uint32_t)((((256 - beta) * hr + beta * ((ms2 * mR) >> 8)) >> 8) + 1));
    LPG[b] = (int16_t)log2q((uint32_t)((((256 - beta) * hg + beta * ((ms2 * mG) >> 8)) >> 8) + 1));
    LPB[b] = (int16_t)log2q((uint32_t)((((256 - beta) * hb + beta * ((ms2 * mB) >> 8)) >> 8) + 1));
  }

  const int es = 2304 - ((kb * 666) >> 10) - ((kb * kb) >> 13);
  sy = HZ * 16 - (es >> 3);
  const int dep = es < 0 ? -es : 0;
  int msun = 5691;
  if (es > 0) {
    const int iq = (es * 8) / 45;
    msun = 4194304 / (sinq4(iq) + 737);
  }
  const int meff = (msun * 115) >> 8;
  const int tsR = (tauR * (256 - ((oR * gR) >> 15))) >> 8;
  const int tsG = (tauG * (256 - ((oG * gG) >> 15))) >> 8;
  const int tsB = (tauB * (256 - ((oB * gB) >> 15))) >> 8;
  const int lX = ((((tsG * meff) >> 8) * 369 * 180) >> 16) + ((dep * 110) >> 8) + EXPO + (kd > 0 ? (kd * 768) >> 12 : 0);
  const int lOR = log2q((uint32_t)oR) - 2048;
  const int lOG = log2q((uint32_t)oG) - 2048;
  const int lOB = log2q((uint32_t)oB) - 2048;
  for (int y = 0; y < HZ; y++) {
    const int mv = MV[y];
    const int ev = EV[y];
    const int my = (meff * (256 - ((MUV[y] * 140) >> 14))) >> 8;
    const int lT = (dep * 120) >> 8;
    int lS = 0;
    if (dep > 0) {
      const int num = ev + 102;
      const int den = ((dep * 90) >> 8) + 51;
      if (num < den) lS = log2q((uint32_t)num) - log2q((uint32_t)den);
    }
    const int xR = (tauR * mv) >> 8;
    const int xG = (tauG * mv) >> 8;
    const int xB = (tauB * mv) >> 8;
    const int lR = lOR - ((((tsR * my) >> 8) * 369) >> 8) - lT + log2q((uint32_t)(32768 - lin(-((xR * 259) >> 8), 15) + 1)) - 3840 - (((xR > 1536 ? 1536 : xR) * 60) >> 8) + lS + lX;
    const int lG = lOG - ((((tsG * my) >> 8) * 369) >> 8) - lT + log2q((uint32_t)(32768 - lin(-((xG * 259) >> 8), 15) + 1)) - 3840 - (((xG > 1536 ? 1536 : xG) * 60) >> 8) + lS + lX;
    const int lB = lOB - ((((tsB * my) >> 8) * 369) >> 8) - lT + log2q((uint32_t)(32768 - lin(-((xB * 259) >> 8), 15) + 1)) - 3840 - (((xB > 1536 ? 1536 : xB) * 60) >> 8) + lS + lX;
    LRR[y] = (int16_t)((lR > 512 ? 512 : lR) + 512);
    LRG[y] = (int16_t)((lG > 512 ? 512 : lG) + 512);
    LRB[y] = (int16_t)((lB > 512 ? 512 : lB) + 512);
  }
  if (kd > 0) {
    for (int b = 0; b < NB; b++) LPG[b] = (int16_t)(LPG[b] + (((((LPR[b] + LPB[b]) >> 1) - LPG[b]) * kd) >> 12));
    for (int y = 0; y < HZ; y++) LRG[y] = (int16_t)(LRG[y] + (((((LRR[y] + LRB[y]) >> 1) - LRG[y]) * kd) >> 12));
  }
  for (int y = HZ; y < H; y++) {
    const int f = (y - HZ) * 90 + 900;
    LRR[y] = (int16_t)(LRR[HZ - 1] - f);
    LRG[y] = (int16_t)(LRG[HZ - 1] - f);
    LRB[y] = (int16_t)(LRB[HZ - 1] - f);
  }
  if (SKY) {
    for (int y = 0; y < H; y++) {
      const int lrr = LRR[y];
      const int lrg = LRG[y];
      const int lrb = LRB[y];
      const int py = y * 16;
      for (int x = 0; x < W; x++) {
        const int b = binOf(x, y, sy);
        uint32_t p = tl(LPR[b] + lrr, LPG[b] + lrg, LPB[b] + lrb);
        if (y < HZ) {
          const int cov = rim[x] - py >= 16 ? 16 : rim[x] - py <= 0 ? 0 : rim[x] - py;
          if (cov < 16) {
            const uint32_t q = tl(LPR[b] + LRR[HZ], LPG[b] + LRG[HZ], LPB[b] + LRB[HZ]);
            p = ((((p & 255u) * (uint32_t)cov + (q & 255u) * (uint32_t)(16 - cov)) >> 4)) |
                ((((((p >> 8) & 255u) * (uint32_t)cov + ((q >> 8) & 255u) * (uint32_t)(16 - cov)) >> 4)) << 8) |
                ((((((p >> 16) & 255u) * (uint32_t)cov + ((q >> 16) & 255u) * (uint32_t)(16 - cov)) >> 4)) << 16);
          }
        }
        SKY[y * W + x] = p;
      }
    }
  }
  const int lDR = -((((tauR * msun) >> 8) * 369) >> 8) + lX + 6900;
  const int lDG = -((((tauG * msun) >> 8) * 369) >> 8) + lX + 6900;
  const int lDB = -((((tauB * msun) >> 8) * 369) >> 8) + lX + 6900;
  const bool vis = es > -96;
  sunR = vis ? lin(lDR > 5632 ? 5632 : lDR, 0) : 0;
  sunG = vis ? lin(lDG > 5632 ? 5632 : lDG, 0) : 0;
  sunB = vis ? lin(lDB > 5632 ? 5632 : lDB, 0) : 0;
  for (int dy = -1; dy <= 1; dy++) {
    for (int dx = -1; dx <= 1; dx++) {
      const int ex = ((SX >> 4) + dx) * 16 + 8 - SX;
      const int ey = ((sy >> 4) + dy) * 16 + 8 - sy;
      const int d2 = (ex * ex + ey * ey) >> 4;
      sunw[(dy + 1) * 3 + dx + 1] = d2 < 1024 ? lin(-d2 * 40, 8) : 0;
    }
  }
  stv = es > 768 ? 0 : es < -768 ? 256 : ((768 - es) * 256) / 1536;
  int lc = lX + CLX - ((((tsG * meff) >> 8) * 460) >> 8);
  if (dep > 1792) lc -= (dep - 1792) * 2;
  const int cl = lin(lc > 768 ? 768 : lc, 12);
  for (int b = 0; b < NB; b++) {
    const int v = (ICE[b] * cl) >> 16;
    const int g = (v * 250) >> 8;
    const int bl = (v * 246) >> 8;
    CLT[b] = (uint32_t)(v > 255 ? 255 : v) | ((uint32_t)(g > 255 ? 255 : g) << 8) | ((uint32_t)(bl > 255 ? 255 : bl) << 16);
  }
  for (int y = 0; y < H; y++) {
    const int dy = sy - (y * 16 + 8);
    INVR[y] = dy >= 32 ? 1048576 / dy : 0;
    int f = dy < 80 ? 0 : dy < 256 ? ((dy - 80) * 255) / 176 : 255;
    if (dy > 640) f = dy > 1760 ? 0 : (f * (1760 - dy)) / 1120;
    RFY[y] = (uint8_t)f;
  }
}

void setup() {
  buildTables();
  if (!SKY) SKY = (uint32_t*)PFMem::alloc(W * H * sizeof(uint32_t));
  first = true;
  tr = 0u;
  k1s = k2s = k3s = k4s = 0;
  rs = esp_random() | 1u;
  for (int i = 0; i < 8; i++) rnd();
  tms = 30000u + (rnd() & 8191u);
  ph3 = (int)(rnd() & 0x3ffffffu);
  const int p1 = rr(1024);
  const int p2 = rr(1024);
  const int p3 = rr(1024);
  int top = HZ * 16;
  for (int x = 0; x < W; x++) {
    int h = 40;
    h += (SIN[(p1 + x * 7) & 1023] * 22) >> 14;
    h += (SIN[(p2 + x * 19) & 1023] * 10) >> 14;
    h += (SIN[(p3 + x * 53) & 1023] * 4) >> 14;
    rim[x] = HZ * 16 - h;
    if (rim[x] < top) top = rim[x];
  }
  rimTop = top >> 4;
  for (int s = 0; s < NS; s++) {
    int x;
    int y;
    if (s == 0) {
      x = 13 * 16 + 5;
      y = 78 * 16 + 9;
    } else {
      x = 24 + rr(60 * 16);
      y = 24 + rr(64 * 16);
    }
    sx[s] = x;
    syy[s] = y;
    sm[s] = s == 0 ? 1500 : 200 + rr(450);
    sc[s] = s == 0 ? 0 : 1 + rr(2);
    const int cx = x >> 4;
    const int cy = y >> 4;
    for (int dy = -1; dy <= 1; dy++) {
      for (int dx = -1; dx <= 1; dx++) {
        const int ex = (cx + dx) * 16 + 8 - x;
        const int ey = (cy + dy) * 16 + 8 - y;
        const int d2 = (ex * ex + ey * ey) >> 4;
        sw[s * 9 + (dy + 1) * 3 + dx + 1] = d2 < 1024 ? lin(-d2 * 26, 8) : 0;
      }
    }
  }
  for (int j = 0; j < NBD; j++) {
    newBand(j);
    bag[j] = rr(blf[j]);
  }
  for (int i = 0; i < NU; i++) weave((65 + i) & (NU - 1));
  scroll = 0u;
  wsc = 0;
  col = 0;
  for (int d = 0; d < ND; d++) don[d] = 0;
  spawnDevil(0);
  dage[0] = 6000 + rr(8000);
  dnext = 9000 + rr(20000);
  built = true;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &dustK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &duskK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &cloudsK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &finesK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!built) return;
  const float k1 = dustK < -1.0f ? -1.0f : dustK > 1.0f ? 1.0f : dustK;
  const float k2 = duskK < 0.0f ? 0.0f : duskK > 4.0f ? 4.0f : duskK;
  const float k3 = cloudsK < -1.0f ? -1.0f : cloudsK > 1.0f ? 1.0f : cloudsK;
  const float k4 = finesK < -1.0f ? -1.0f : finesK > 1.0f ? 1.0f : finesK;
  const uint32_t us = (uint32_t)(dt * 1000000.0f + 0.5f);
  tr += us;
  uint32_t msu = tr / 1000u;
  if (msu > 250u) msu = 250u;
  tr -= (tr / 1000u) * 1000u;
  tms += msu;
  const int ms = (int)msu;
  const int t1 = PFMath::ifloor(k1 * 4096.0f);
  const int t2 = PFMath::ifloor(k2 * 1024.0f);
  const int t3 = PFMath::ifloor(k3 * 4096.0f);
  const int t4 = PFMath::ifloor(k4 * 4096.0f);
  bool fresh = false;
  if (first) {
    first = false;
    fresh = true;
    k1s = t1;
    k2s = t2;
    k3s = t3;
    k4s = t4;
  } else {
    k1s += ((t1 - k1s) * ms) / 300;
    k2s += ((t2 - k2s) * ms) / 300;
    k3s += ((t3 - k3s) * ms) / 300;
    k4s += ((t4 - k4s) * ms) / 300;
  }
  if (fresh || k1s != c1 || k2s != c2 || k4s != c4) {
    c1 = k1s;
    c2 = k2s;
    c4 = k4s;
    sky(k1s, k2s, k4s);
  }

  ph3 = (ph3 + ms * 1428) & 0x3ffffff;
  const int vu = 40 + ((SIN[(ph3 >> 16) & 1023] * 16) >> 14);
  wsc = (wsc + ms * vu) % (NW * 65536);
  const uint32_t sc0 = scroll >> 16;
  scroll += (uint32_t)(ms * vu);
  const uint32_t sc1 = scroll >> 16;
  int n = (int)((sc1 - sc0) & 0xffffu);
  while (n-- > 0) {
    col = (col + 1) & (NU - 1);
    weave((col + 64) & (NU - 1));
  }
  thr = 96 - ((k3s * 84) >> 12);
  if (thr > 255) thr = 255;
  gain = k3s <= -4000 ? 0 : k3s <= 0 ? 2 : 2 + ((k3s * 2) >> 12);
  rays = gain > 0 ? (k3s < 0 ? 32 + ((k3s * 32) >> 12) : 32 + ((k3s * 72) >> 12)) : 0;
  const int su = (int)(scroll >> 8);
  for (int i = 0; i < 512; i++) RAW[i] = 0;
  for (int k = 0; k < 3; k++) {
    const int wr = 384 + k * 512 + (wsc >> 8);
    const int o0 = ((wr >> 8) % NW) * NU;
    const int o1 = (((wr >> 8) + 1) % NW) * NU;
    const int fr = wr & 255;
    for (int i = 0; i < 512; i++) {
      const int d = deck(su + (i - 256) * 40, o0, o1, fr);
      if (d > RAW[i]) RAW[i] = (int16_t)d;
    }
  }
  int mean = 0;
  for (int i = 0; i < 512; i++) {
    const int d = (RAW[i < 4 ? 0 : i - 4] + 2 * RAW[i] + RAW[i > 507 ? 511 : i + 4]) >> 2;
    int s = (d - thr + 50) * 3;
    s = s < 0 ? 0 : s > 255 ? 255 : s;
    RAY[i] = (int16_t)s;
    if (i >= 128 && i < 384) mean += s;
  }
  mean >>= 8;
  for (int i = 0; i < 512; i++) RAY[i] = (int16_t)(((RAY[i] - mean) * rays) >> 8);

  for (int d = 0; d < ND; d++) {
    if (!don[d]) continue;
    dage[d] += ms;
    dph[d] = (dph[d] + ms) & 0xffffff;
    if ((dage[d] & 255) < ms) ddx[d] += dvx[d];
    if (dage[d] >= dlife[d] || ddx[d] < -64 || ddx[d] > W * 16 + 64) don[d] = 0;
  }
  dnext -= ms;
  if (dnext <= 0) {
    dnext = 18000 + rr(37000);
    for (int d = 0; d < ND; d++) {
      if (!don[d]) {
        spawnDevil(d);
        break;
      }
    }
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!built || !SKY) {
    PFCanvas::present();
    return;
  }
  const int su = (int)(scroll >> 8);
  const int wo = wsc >> 8;
  const int lhr = LRR[HZ - 1];
  const int lhgr = LRG[HZ - 1];
  const int lhb = LRB[HZ - 1];
  for (int y = 0; y < FRAME_H; y++) {
    const int inv = INVR[y];
    const int rfy = inv > 0 ? RFY[y] : 0;
    const bool skyRow = y < HZ;
    const bool edge = skyRow && y >= rimTop;
    const int hw = skyRow && gain > 0 ? HWC[y] : 0;
    const int du = DU[y];
    const int ub = (su + ((-32 * du) >> 8)) >> 8;
    bool cloudy = false;
    if (hw > 0) {
      const int wz = WZ[y] + wo;
      const int o0 = ((wz >> 8) % NW) * NU;
      const int o1 = (((wz >> 8) + 1) % NW) * NU;
      const int fw = wz & 255;
      const int n = ((su + ((31 * du) >> 8)) >> 8) - ub + 2;
      for (int k = 0; k < n; k++) {
        const int t = (ub + k) & (NU - 1);
        const int a = CT[o0 + t];
        const int v = a + (((CT[o1 + t] - a) * fw) >> 8);
        VL[k] = v;
        if (v > thr) cloudy = true;
      }
    }
    uint32_t mlo = 0u;
    uint32_t mhi = 0u;
    for (int s = 0; s <= NS; s++) {
      int cx;
      int cy;
      if (s < NS) {
        cx = sx[s] >> 4;
        cy = syy[s] >> 4;
      } else {
        cx = SX >> 4;
        cy = sy >> 4;
      }
      const int ddy = y - cy;
      if (ddy < -1 || ddy > 1) continue;
      for (int ddx2 = -1; ddx2 <= 1; ddx2++) {
        const int x = cx + ddx2;
        if (x < 0 || x >= W) continue;
        int r;
        int g;
        int b;
        if (s < NS) {
          const int wv = (((sw[s * 9 + (ddy + 1) * 3 + ddx2 + 1] * sm[s]) >> 8) * stv) >> 8;
          const int c = sc[s];
          r = c == 0 ? (wv * 170) >> 8 : c == 1 ? (wv * 250) >> 8 : wv;
          g = c == 0 ? (wv * 205) >> 8 : c == 1 ? (wv * 240) >> 8 : (wv * 236) >> 8;
          b = c == 0 ? wv : c == 1 ? (wv * 228) >> 8 : (wv * 205) >> 8;
        } else {
          const int wv = sunw[(ddy + 1) * 3 + ddx2 + 1];
          r = (sunR * wv) >> 8;
          g = (sunG * wv) >> 8;
          b = (sunB * wv) >> 8;
        }
        const uint32_t on = x < 32 ? (mlo >> x) & 1u : (mhi >> (x - 32)) & 1u;
        if (on) {
          stc[x * 3] += r;
          stc[x * 3 + 1] += g;
          stc[x * 3 + 2] += b;
        } else {
          stc[x * 3] = r;
          stc[x * 3 + 1] = g;
          stc[x * 3 + 2] = b;
          if (x < 32) mlo |= 1u << x;
          else mhi |= 1u << (x - 32);
        }
      }
    }
    int dvOn = 0;
    int dxc[ND] = {0, 0};
    int dhw[ND] = {0, 0};
    int dvv[ND] = {0, 0};
    for (int d = 0; d < ND; d++) {
      if (!don[d]) continue;
      const int base = dbase[d];
      const int top = base - dh[d] * 16;
      const int py = y * 16 + 8;
      if (py > base + 8 || py < top) continue;
      const int v = ((base - py) * 256) / (dh[d] * 16);
      const int vv = v < 0 ? 0 : v > 255 ? 255 : v;
      const int wob = (SIN[((dph[d] >> 3) + vv * 3) & 1023] * 10) >> 14;
      dxc[d] = ddx[d] + ((dlean[d] * vv) >> 8) + wob;
      dhw[d] = dw0[d] + (((dw1[d] - dw0[d]) * vv) >> 8);
      dvv[d] = vv;
      dvOn |= 1 << d;
    }
    const uint32_t* row = SKY + y * W;
    for (int x = 0; x < FRAME_W; x++) {
      const uint32_t p = row[x];
      int r = (int)(p & 255u);
      int g = (int)((p >> 8) & 255u);
      int bl = (int)((p >> 16) & 255u);
      int cov = 16;
      if (!skyRow) cov = 0;
      else if (edge) {
        const int c = rim[x] - y * 16;
        cov = c >= 16 ? 16 : c <= 0 ? 0 : c;
      }
      if (cov > 0) {
        if (rfy > 0) {
          int q = ((x * 16 + 8 - SX) * inv) >> 14;
          q = q < -512 ? -512 : q > 512 ? 512 : q;
          const int sh = (RAY[ATN[q + 512] + 256] * rfy) >> 8;
          if (sh != 0) {
            const int m = 256 - sh;
            r = (r * m) >> 8;
            g = (g * m) >> 8;
            bl = (bl * m) >> 8;
            if (r > 255) r = 255;
            if (g > 255) g = 255;
            if (bl > 255) bl = 255;
          }
        }
        if (cloudy) {
          const int u = su + (((x - 32) * du) >> 8);
          const int i = (u >> 8) - ub;
          const int a = VL[i];
          int c = (a + (((VL[i + 1] - a) * (u & 255)) >> 8) - thr) * gain;
          if (c > 0) {
            if (c > 255) c = 255;
            c = (c * hw) >> 8;
            const uint32_t cl = CLT[binOf(x, y, sy)];
            const int lr = (c * (int)(cl & 255u)) >> 8;
            const int lg = (c * (int)((cl >> 8) & 255u)) >> 8;
            const int lb = (c * (int)((cl >> 16) & 255u)) >> 8;
            r += (lr * (255 - r)) >> 8;
            g += (lg * (255 - g)) >> 8;
            bl += (lb * (255 - bl)) >> 8;
          }
        }
        if (x < 32 ? (mlo >> x) & 1u : (mhi >> (x - 32)) & 1u) {
          const uint32_t s = tl(log2q((uint32_t)(stc[x * 3] + 1)), log2q((uint32_t)(stc[x * 3 + 1] + 1)), log2q((uint32_t)(stc[x * 3 + 2] + 1)));
          const int sr = ((int)(s & 255u) * cov) >> 4;
          const int sg = ((int)((s >> 8) & 255u) * cov) >> 4;
          const int sb = ((int)((s >> 16) & 255u) * cov) >> 4;
          r += (sr * (255 - r)) >> 8;
          g += (sg * (255 - g)) >> 8;
          bl += (sb * (255 - bl)) >> 8;
        }
      }
      if (dvOn) {
        for (int d = 0; d < ND; d++) {
          if (!((dvOn >> d) & 1)) continue;
          int dd = x * 16 + 8 - dxc[d];
          if (dd < 0) dd = -dd;
          const int k = (dd * 64) / dhw[d];
          if (k >= 64) continue;
          const int vv = dvv[d];
          const int ag = dage[d];
          const int lf = dlife[d];
          const int env = ag < 4000 ? (ag * 256) / 4000 : lf - ag < 6000 ? ((lf - ag) * 256) / 6000 : 256;
          const int vert = vv < 32 ? 160 + vv * 3 : 256 - ((vv * vv) >> 8);
          const int band = 176 + ((80 * SIN[((dph[d] >> 2) - vv * 9 + k * 5) & 1023]) >> 14);
          const int den = (((BUMP[k] * vert) >> 8) * band * env) >> 16;
          if (den <= 0) continue;
          const int b = binOf(x, y, sy);
          const uint32_t dv = tl(LPR[b] + lhr, LPG[b] + lhgr, LPB[b] + lhb);
          r = ((r * (256 - (den >> 1))) >> 8) + (((int)(dv & 255u) * den) >> 8);
          g = ((g * (256 - (den >> 1))) >> 8) + (((int)((dv >> 8) & 255u) * den) >> 8);
          bl = ((bl * (256 - (den >> 1))) >> 8) + (((int)((dv >> 16) & 255u) * den) >> 8);
          if (r > 255) r = 255;
          if (g > 255) g = 255;
          if (bl > 255) bl = 255;
        }
      }
      PFCanvas::setPixel(x, y, (uint8_t)r, (uint8_t)g, (uint8_t)bl);
    }
  }
  PFCanvas::present();
}
}  // namespace BlueSunset
