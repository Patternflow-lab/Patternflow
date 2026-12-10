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
// Cost. Everything is integers. setup() builds the tables once: the sine,
// 2^x and log2 on eight bits of mantissa, the cosine of each of 600 bins of
// distance from the Sun (64 to a doubling, so a LED finds its bin with one
// count of leading zeros), the broad lobe and the ice clouds' lobe on those
// bins, how much a ray shows at each, per row the air mass and where the
// cloud deck lies, an arctangent by ratio, the tone and the colour ratio
// curve, and it weaves the 128 x 32 cloud deck. A frame works out the red and
// blue Henyey-Greenstein lobes on the 600 bins only when the dust's size
// moves, mixes them with the broad lobe (three multiplies a bin), a light
// factor for each colour on each of 106 sky rows, and the 512 rays from the
// deck. In the pass a sky LED reads its bin and three lobes and multiplies
// them by its row; a LED above the Sun reads its angle from the ratio table
// and its ray; a LED where the deck lies reads four texels; then three log2
// (a count of leading zeros and a table), one tone and three ratios. No
// libm call runs after setup() and nothing is allocated after it.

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
constexpr int NW = 32;
constexpr int NBD = 5;
constexpr int NS = 8;
constexpr int ND = 2;
constexpr int NT = 1200;
constexpr int NRAT = 640;
constexpr int SX = 488;
constexpr int EXPO = -1100;
constexpr int CLX = -700;
constexpr int TMID = -768;
constexpr int TSLOPE = 480;

float dustK = 0.0f, duskK = 2.0f, cloudsK = 0.0f, finesK = 0.06f;  // where the Lab opens them

static int16_t SIN[1024];
static int32_t EXPF[257];
static uint8_t LG[256];
static int16_t COSB[NB];
static int16_t MS[NB];
static uint16_t ICE[NB];
static uint8_t RF[NB];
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
static int ph1 = 0, ph2 = 0, ph3 = 0, ph4 = 0;
// the cloud deck
static uint8_t CT[NU * NW];
static uint32_t scroll = 0u;
static int col = 0;
static int bwc[NBD], bdw[NBD], bam[NBD], bdr[NBD], bkw[NBD], blf[NBD], bag[NBD];
static uint32_t brp[NBD], brk[NBD], bfp[NBD], bfk[NBD];
// the colour lobes and the light by row
static int hgKey = -1;
static uint16_t HR[NB], HG[NB], HB[NB], PR[NB], PG[NB], PB[NB];
static int32_t RR[H], RG[H], RB[H], INVR[H];
static uint8_t RAY[512];
static int rays = 0, clR = 0, clG = 0, clB = 0, thr = 255, gain = 0, sy = 0;
static int sunR = 0, sunG = 0, sunB = 0;
static int sunw[9];
static int dvR = 0, dvG = 0, dvB = 0;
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
    ICE[b] = (uint16_t)((lin(lhg(26214, c), 10) * 3 + lin(lhg(9830, c), 10)) >> 2);
    const int r = lin(b * 4 + 2 - 512, 4);
    int f = r < 80 ? 0 : r < 256 ? ((r - 80) * 255) / 176 : 255;
    if (r > 640) f = r > 1760 ? 0 : (f * (1760 - r)) / 1120;
    RF[b] = (uint8_t)f;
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
    int wz = hy * 102;
    if (wz > (NW - 1) * 256) wz = (NW - 1) * 256;
    WZ[y] = (int16_t)wz;
    DU[y] = (int16_t)(1310720 / (40 + hy * 2));
    HWC[y] = (int16_t)(ev < 640 ? 0 : ev < 1280 ? ((ev - 640) * 256) / 640 : ev < 6656 ? 256 : ev < 8704 ? ((8704 - ev) * 256) / 2048 : 0);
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
  bwc[j] = 256 + rr((NW - 6) * 256);
  bdw[j] = 300 + rr(480);
  bam[j] = 150 + rr(106);
  bdr[j] = rr(25) - 12;
  brp[j] = (uint32_t)rr(1024) << 16;
  brk[j] = (uint32_t)(20 + rr(40)) << 16;
  bfp[j] = (uint32_t)rr(1024) << 16;
  bfk[j] = (uint32_t)(90 + rr(120)) << 16;
  bkw[j] = rr(97) - 48;
  blf[j] = 40 + rr(100);
  bag[j] = 0;
}

// the next column of the cloud deck, woven from the bands where they are now
static void weave(int u) {
  for (int w = 0; w < NW; w++) {
    int acc = 0;
    const int wq = w * 256 + 128;
    for (int j = 0; j < NBD; j++) {
      int dd = wq - bwc[j];
      if (dd < 0) dd = -dd;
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
    brp[j] += brk[j];
    bfp[j] += bfk[j];
    bag[j]++;
    if (bag[j] >= blf[j] || bwc[j] < 0 || bwc[j] > NW * 256) newBand(j);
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

void setup() {
  buildTables();
  first = true;
  tr = 0u;
  k1s = k2s = k3s = k4s = 0;
  hgKey = -1;
  rs = esp_random() | 1u;
  for (int i = 0; i < 8; i++) rnd();
  tms = 30000u + (rnd() & 8191u);
  ph1 = (int)(rnd() & 0x3ffffffu);
  ph2 = (int)(rnd() & 0x3ffffffu);
  ph3 = (int)(rnd() & 0x3ffffffu);
  ph4 = (int)(rnd() & 0x3ffffffu);
  const int p1 = rr(1024);
  const int p2 = rr(1024);
  const int p3 = rr(1024);
  for (int x = 0; x < W; x++) {
    int h = 40;
    h += (SIN[(p1 + x * 7) & 1023] * 22) >> 14;
    h += (SIN[(p2 + x * 19) & 1023] * 10) >> 14;
    h += (SIN[(p3 + x * 53) & 1023] * 4) >> 14;
    rim[x] = HZ * 16 - h;
  }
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
  if (first) {
    first = false;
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

  ph1 = (ph1 + ms * 945) & 0x3ffffff;
  ph2 = (ph2 + ms * 594) & 0x3ffffff;
  ph3 = (ph3 + ms * 1428) & 0x3ffffff;
  ph4 = (ph4 + ms * 389) & 0x3ffffff;
  const int w1 = SIN[(ph1 >> 16) & 1023];
  const int w2 = SIN[(ph2 >> 16) & 1023];
  const int w3 = SIN[(ph3 >> 16) & 1023];

  const int tauL = -132 + ((k1s * (k1s < 0 ? 512 : 384)) >> 12) + ((w1 * 30) >> 14) + ((w2 * 20) >> 14);
  const int alpha = k4s <= 0 ? (-77 * (4096 + k4s)) >> 12 : -77 + ((486 * k4s) >> 12);
  const int tLR = tauL - ((alpha * 62) >> 8);
  const int tLG = tauL;
  const int tLB = tauL + ((alpha * 74) >> 8);
  const int tauR = lin(tLR, 8);
  const int tauG = lin(tLG, 8);
  const int tauB = lin(tLB, 8);
  const int f4 = k4s < 0 ? -k4s : k4s;
  const int gR = k4s < 0 ? 21627 + (((26870 - 21627) * f4) >> 12) : 21627 + (((11469 - 21627) * f4) >> 12);
  const int gB = k4s < 0 ? 26870 + (((26870 - 26870) * f4) >> 12) : 26870 + (((16384 - 26870) * f4) >> 12);
  const int gG = (gR + gB) >> 1;
  const int oR = k4s < 0 ? 248 + (((232 - 248) * f4) >> 12) : 248 + (((236 - 248) * f4) >> 12);
  const int oG = k4s < 0 ? 230 + (((225 - 230) * f4) >> 12) : 230 + (((241 - 230) * f4) >> 12);
  const int oB = k4s < 0 ? 205 + (((214 - 205) * f4) >> 12) : 205 + (((251 - 205) * f4) >> 12);
  const int key = (gR >> 6) * 1024 + (gB >> 6);
  if (key != hgKey) {
    hgKey = key;
    const int qR = (gR >> 6) << 6;
    const int qB = (gB >> 6) << 6;
    for (int b = 0; b < NB; b++) {
      const int c = COSB[b];
      const int hr = lin(lhg(qR, c), 10);
      const int hb = lin(lhg(qB, c), 10);
      HR[b] = (uint16_t)hr;
      HB[b] = (uint16_t)hb;
      HG[b] = (uint16_t)((hr + hb) >> 1);
    }
  }
  const int beta = 256 - lin(-((tauG * 222) >> 8), 8);
  const int mR = (oR * oR) >> 8;
  const int mG = (oG * oG) >> 8;
  const int mB = (oB * oB) >> 8;
  for (int b = 0; b < NB; b++) {
    const int ms2 = MS[b];
    PR[b] = (uint16_t)(((256 - beta) * HR[b] + beta * ((ms2 * mR) >> 8)) >> 8);
    PG[b] = (uint16_t)(((256 - beta) * HG[b] + beta * ((ms2 * mG) >> 8)) >> 8);
    PB[b] = (uint16_t)(((256 - beta) * HB[b] + beta * ((ms2 * mB) >> 8)) >> 8);
  }

  const int es = 2304 - ((k2s * 666) >> 10) - ((k2s * k2s) >> 13);
  sy = HZ * 16 - (es >> 3);
  const int dep = es < 0 ? -es : 0;
  int msun = 5691;
  if (es > 0) {
    const int iq = (es * 8) / 45;
    msun = 4194304 / (sinq4(iq) + 737);
  }
  const int meff = (msun * 115) >> 8;
  const int sR = 256 - ((oR * gR) >> 15);
  const int sG = 256 - ((oG * gG) >> 15);
  const int sB = 256 - ((oB * gB) >> 15);
  const int tsR = (tauR * sR) >> 8;
  const int tsG = (tauG * sG) >> 8;
  const int tsB = (tauB * sB) >> 8;
  const int lX = ((((tsG * meff) >> 8) * 369 * 180) >> 16) + ((dep * 110) >> 8) + EXPO;
  const int lOR = log2q((uint32_t)oR) - 2048;
  const int lOG = log2q((uint32_t)oG) - 2048;
  const int lOB = log2q((uint32_t)oB) - 2048;
  for (int y = 0; y < HZ; y++) {
    const int mv = MV[y];
    const int ev = EV[y];
    const int my = (meff * (256 - ((MUV[y] * 140) >> 14))) >> 8;
    const int lTR = -((((tsR * my) >> 8) * 369) >> 8) - ((dep * 120) >> 8);
    const int lTG = -((((tsG * my) >> 8) * 369) >> 8) - ((dep * 120) >> 8);
    const int lTB = -((((tsB * my) >> 8) * 369) >> 8) - ((dep * 120) >> 8);
    int lS = 0;
    if (dep > 0) {
      const int num = ev + 102;
      const int den = ((dep * 90) >> 8) + 51;
      if (num < den) lS = log2q((uint32_t)num) - log2q((uint32_t)den);
    }
    const int xR = (tauR * mv) >> 8;
    const int xG = (tauG * mv) >> 8;
    const int xB = (tauB * mv) >> 8;
    const int vR = log2q((uint32_t)(32768 - lin(-((xR * 259) >> 8), 15) + 1)) - 3840;
    const int eR = xR > 1536 ? 1536 : xR;
    const int eG = xG > 1536 ? 1536 : xG;
    const int eB = xB > 1536 ? 1536 : xB;
    const int vG = log2q((uint32_t)(32768 - lin(-((xG * 259) >> 8), 15) + 1)) - 3840;
    const int vB = log2q((uint32_t)(32768 - lin(-((xB * 259) >> 8), 15) + 1)) - 3840;
    const int lR = lOR + lTR + vR - ((eR * 60) >> 8) + lS + lX;
    const int lG = lOG + lTG + vG - ((eG * 60) >> 8) + lS + lX;
    const int lB = lOB + lTB + vB - ((eB * 60) >> 8) + lS + lX;
    RR[y] = lin(lR > 512 ? 512 : lR, 12);
    RG[y] = lin(lG > 512 ? 512 : lG, 12);
    RB[y] = lin(lB > 512 ? 512 : lB, 12);
  }
  for (int y = HZ; y < H; y++) {
    const int f = lin(-(y - HZ) * 90 - 900, 8);
    RR[y] = (RR[HZ - 1] * f) >> 8;
    RG[y] = (RG[HZ - 1] * f) >> 8;
    RB[y] = (RB[HZ - 1] * f) >> 8;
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
  dvR = RR[HZ - 1];
  dvG = RG[HZ - 1];
  dvB = RB[HZ - 1];
  stv = es > 768 ? 0 : es < -768 ? 256 : ((768 - es) * 256) / 1536;

  const int vu = 8 + ((w3 * 4) >> 14);
  const uint32_t sc0 = scroll >> 16;
  scroll += (uint32_t)(ms * vu);
  const uint32_t sc1 = scroll >> 16;
  int n = (int)((sc1 - sc0) & 0xffffu);
  while (n-- > 0) {
    col = (col + 1) & (NU - 1);
    weave((col + 64) & (NU - 1));
  }
  thr = 150 - ((k3s * 120) >> 12);
  if (thr > 255) thr = 255;
  gain = k3s <= -4000 ? 0 : 2;
  int lc = lX + CLX - ((((tsG * meff) >> 8) * 120) >> 8);
  if (dep > 1792) lc -= (dep - 1792) * 2;
  clR = lin(lc > 768 ? 768 : lc, 12);
  clG = (clR * 250) >> 8;
  clB = (clR * 246) >> 8;
  rays = gain > 0 ? 56 + ((k3s * 30) >> 12) : 0;
  const int o0 = 2 * NU;
  const int o1 = 3 * NU;
  const int su = (int)(scroll >> 8);
  for (int i = 0; i < 512; i++) {
    const int u = su + (i - 256) * 40;
    const int d = (deck(u - 160, o0, o1, 128) + 2 * deck(u, o0, o1, 128) + deck(u + 160, o0, o1, 128)) >> 2;
    int s = (d - thr + 50) * 3;
    s = s < 0 ? 0 : s > 255 ? 255 : s;
    RAY[i] = (uint8_t)((s * rays) >> 8);
  }
  for (int y = 0; y < H; y++) {
    const int dy = sy - (y * 16 + 8);
    INVR[y] = dy >= 32 ? 1048576 / dy : 0;
  }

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
  if (!built) {
    PFCanvas::present();
    return;
  }
  const int su = (int)(scroll >> 8);
  for (int y = 0; y < FRAME_H; y++) {
    const int dyq = y * 16 + 8 - sy;
    const int dy2 = dyq * dyq;
    const int RRy = RR[y];
    const int RGy = RG[y];
    const int RBy = RB[y];
    const int inv = INVR[y];
    const bool sky = y < HZ;
    const int hw = sky ? HWC[y] : 0;
    const int wz = WZ[y];
    const int o0 = (wz >> 8) * NU;
    const int o1 = ((wz >> 8) + 1 > NW - 1 ? NW - 1 : (wz >> 8) + 1) * NU;
    const int fw = wz & 255;
    const int du = DU[y];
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
    for (int x = 0; x < FRAME_W; x++) {
      const int dxq = x * 16 + 8 - SX;
      const int r2 = (dxq * dxq + dy2) >> 4;
      int b = r2 > 0 ? log2q((uint32_t)r2) >> 3 : 0;
      if (b >= NB) b = NB - 1;
      int r = (PR[b] * RRy) >> 10;
      int g = (PG[b] * RGy) >> 10;
      int bl = (PB[b] * RBy) >> 10;
      const int rg = rim[x];
      const int py = y * 16;
      const int cov = sky ? (rg - py >= 16 ? 16 : rg - py <= 0 ? 0 : rg - py) : 0;
      if (cov > 0) {
        if (inv > 0 && RF[b] > 0) {
          int q = (dxq * inv) >> 14;
          q = q < -512 ? -512 : q > 512 ? 512 : q;
          const int sh = (RAY[ATN[q + 512] + 256] * RF[b]) >> 8;
          const int m = 256 - sh;
          r = (r * m) >> 8;
          g = (g * m) >> 8;
          bl = (bl * m) >> 8;
        }
        if (hw > 0 && gain > 0) {
          const int d = deck(su + (((x - 32) * du) >> 8), o0, o1, fw);
          int c = (d - thr) * gain;
          if (c > 0) {
            if (c > 255) c = 255;
            c = (c * hw) >> 8;
            const int lit = ICE[b];
            r += (c * ((lit * clR) >> 12)) >> 8;
            g += (c * ((lit * clG) >> 12)) >> 8;
            bl += (c * ((lit * clB) >> 12)) >> 8;
          }
        }
        if (x < 32 ? (mlo >> x) & 1u : (mhi >> (x - 32)) & 1u) {
          r += stc[x * 3];
          g += stc[x * 3 + 1];
          bl += stc[x * 3 + 2];
        }
        if (cov < 16) {
          const int gr = (PR[b] * RR[HZ]) >> 10;
          const int gg = (PG[b] * RG[HZ]) >> 10;
          const int gb = (PB[b] * RB[HZ]) >> 10;
          r = (r * cov + gr * (16 - cov)) >> 4;
          g = (g * cov + gg * (16 - cov)) >> 4;
          bl = (bl * cov + gb * (16 - cov)) >> 4;
        }
      } else if (sky) {
        r = (PR[b] * RR[HZ]) >> 10;
        g = (PG[b] * RG[HZ]) >> 10;
        bl = (PB[b] * RB[HZ]) >> 10;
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
          r = ((r * (256 - (den >> 1))) >> 8) + ((((PR[b] * dvR) >> 10) * den) >> 8);
          g = ((g * (256 - (den >> 1))) >> 8) + ((((PG[b] * dvG) >> 10) * den) >> 8);
          bl = ((bl * (256 - (den >> 1))) >> 8) + ((((PB[b] * dvB) >> 10) * den) >> 8);
        }
      }
      const int lr = log2q((uint32_t)(r + 1));
      const int lg = log2q((uint32_t)(g + 1));
      const int lb = log2q((uint32_t)(bl + 1));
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
      PFCanvas::setPixel(x, y, (uint8_t)((v * RAT[kr]) >> 8), (uint8_t)((v * RAT[kg]) >> 8), (uint8_t)((v * RAT[kb]) >> 8));
    }
  }
  PFCanvas::present();
}
}  // namespace BlueSunset
