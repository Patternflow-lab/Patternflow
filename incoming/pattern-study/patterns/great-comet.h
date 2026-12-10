// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Great Comet
// Author:  patternflow-lab
// Lineage: the great comets McNaught (C/2006 P1) fanning its striated tail over the Pacific after sunset in January 2007 and NEOWISE (C/2020 F3) with its two tails in July 2020, from memory, not checked; the dust tail is drawn by turning every LED back into the grain size and the ejection time of the dust that lies there, the syndynes and synchrones of Bessel (1836) and Bredikhin (1877) made quantitative by Finson and Probstein (1968); the ion tail's rays and its disconnection events after Niedner and Brandt (1978); original, pattern round 401
// Twin:    incoming/pattern-study/patterns/great-comet.js (the JavaScript is the source of truth)
//
// The device's copy of Great Comet, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integers. setup() builds the tables once: the sine,
// 2^x and log2 on eight bits of mantissa, two tone curves, the grain-size
// window, the ion tail's row, fold and brightness by distance, the coma, and
// it runs 130 seconds of the comet so the history is full when it opens.
// A frame steps the comet's clock (a row of the ion tail every 50 ms, a bin of
// dust every half second) and works out the sky by row. Then one pass over
// the panel. Which grains lie on a LED and when they left the nucleus only
// change with Plane, Grain and Twilight, so those are kept per LED in two
// 16 KB buffers from PFMem and worked out again only when one of the three
// moves: two log2 per LED (a count of leading zeros and a table), the grain
// size, the ejection time and the brightness as sums of logs, one 2^x. In the
// pass a LED in the dust wedge reads its two words, two history taps and one
// tone. A LED ahead of the head reads the ion conveyor at its row and angle,
// four bytes. The coma and the stars are tables in small boxes. No libm call
// runs after setup() and nothing is allocated after it.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace GreatComet {
const char* NAME = "Great Comet";
const char* const KNOB_LABELS[4] = {"Plane", "Grain", "Wind", "Twilight"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = FRAME_W;
constexpr int H = FRAME_H;
constexpr int NQ = 256;   // dust history, one bin every half second
constexpr int NI = 128;   // ion tail rows, one every 50 ms
constexpr int NJ = 32;    // angle bins across the ion tail
constexpr int NR = 12;    // rays in the ion tail
constexpr int NS = 14;    // stars
constexpr int NLF = 112;  // grain-size window, sixteenths of a doubling
constexpr int RIDGE0 = 118;
constexpr int AR = 43;    // the anti-sun direction, 1024 steps a turn clockwise from up
constexpr int NSQ = 960;

// knobs, opening where the Lab opens them
float planeK = 0.0f;
float grainK = 2.0f;
float windK = 0.0f;
float twiK = 0.06f;

static int16_t SIN[1024];
static int32_t EXPF[257];
static uint8_t LG[256];
static uint8_t TONE[1024];
static uint8_t DTONE[1024];
static int16_t LFT[NLF];
static const int DR[8] = {232, 240, 248, 255, 255, 255, 255, 255};
static const int DG[8] = {238, 240, 242, 242, 238, 234, 230, 226};
static const int DB[8] = {255, 248, 238, 228, 218, 208, 200, 192};
static int16_t DINV[NSQ];
static int32_t RS[NSQ];
static uint16_t ENV[NSQ];
static int16_t TRI[33];
static uint16_t COMA[256];
static uint8_t NUC[256];

static bool built = false;
static bool first = true;
static uint32_t tr = 0u;
static uint32_t tms = 0u;
static int seedv = 0;
static int k1s = 0, k2s = 0, k3s = 0, k4s = 0;
static int nt = 0, iacc = 0;
// dust history
static int16_t LQ[NQ];
static int qb = 0;
static int lvl = 0, lvlT = 0, lvlN = 0, fl0 = 0, fl1 = 0, flP = 0, spA = 0, spN = 0, obA = 0, obN = 0;
// ion tail
static uint8_t G[NI * NJ];
static int gb = 0;
static int16_t PSI[NI];
static int psi = 0, psiT = 0, psiN = 0, deN = 0, deE = 0, deG = 256;
static uint8_t rOn[NR];
static int rTh[NR], rDt[NR], rA[NR], rAge[NR], rLife[NR], rKn[NR];
// stars
static int sx[NS], sy[NS], sm[NS], sph[NS], spr[NS], sc[NS];
static int16_t sw[NS * 9];
static int16_t ridge[W];
static int ridgeTop = 0;  // the highest the ridge reaches, Q4 rows
static int koLo = 0, koHi = 0;  // the kinks' extremes this frame
static int stc[W * 3];         // the stars' light on the row being drawn
// the dust per LED: ejection time (Q4 half seconds) and grain colour, and the log brightness without the history
static uint16_t* DT = nullptr;
static int16_t* DL = nullptr;
static int dk1 = -1, dk2 = -1, dk4 = -1;
// per frame
static int KO[NI];
static int16_t skR[H], skG[H], skB[H], swR[H], swG[H], swB[H], exR[H], exG[H], exB[H], skL[H];
static int16_t AZ[W];
static int stv[NS];
static int hx = 0, hy = 0, m00 = 0, m01 = 0, m10 = 0, m11 = 0, ax = 0, ay = 0, nx = 0, ny = 0;
static int lbLo = 0, ks = 256, ig = 256, cg = 256, rsk = 256;

static uint32_t rs = 1u;
static uint32_t rnd() {
  rs ^= rs << 13;
  rs ^= rs >> 17;
  rs ^= rs << 5;
  return rs;
}
static inline int rr(int n) { return (int)(rnd() % (uint32_t)n); }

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

static int isqrt(int n) {
  if (n <= 0) return 0;
  int x = 1;
  while (x * x <= n) x <<= 1;
  int lo = x >> 1;
  int hi = x;
  while (hi - lo > 1) {
    const int m = (lo + hi) >> 1;
    if (m * m <= n) lo = m;
    else hi = m;
  }
  return lo;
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
  for (int n = 0; n < 1024; n++) {
    const int l = n * 8 - 4096;
    const int xg = lin((l * 180) >> 8, 12);
    TONE[n] = (uint8_t)(((int64_t)236 * xg) / (4096 + xg));
    const int xd = lin((l * 240) >> 8, 12);
    DTONE[n] = (uint8_t)(((int64_t)228 * xd) / (4096 + xd));
  }
  for (int i = 0; i < NLF; i++) {
    int tap = 32768;
    const int e0 = 20;
    const int e1 = 40;
    if (i < e0) tap = 16384 - SIN[(256 + (i * 512) / e0) & 1023];
    else if (i >= NLF - e1) tap = 16384 - SIN[(256 + ((NLF - 1 - i) * 512) / e1) & 1023];
    int l = tap > 0 ? log2q((uint32_t)tap) - 15 * 256 : -4096;
    if (l < -4096) l = -4096;
    LFT[i] = (int16_t)l;
  }
  for (int sq = 0; sq < NSQ; sq++) {
    DINV[sq] = (int16_t)(isqrt(1638400 + 10240 * sq) - 1280);
    const int s4 = sq < 4 ? 4 : sq;
    RS[sq] = (int32_t)(((int64_t)524288 * (240 + s4)) / (240 * s4));
    const int rise = sq < 16 ? sq * 16 : 256;
    const int fall = lin(-((sq * 256) / (4 * 95)), 8);
    ENV[sq] = (uint16_t)((rise * fall) >> 8);
  }
  for (int i = 0; i <= 32; i++) {
    const int c = i > 26 ? -16384 : SIN[(256 + (i * 512) / 26) & 1023];
    TRI[i] = (int16_t)((16384 + c) >> 7);
  }
  for (int n = 0; n < 256; n++) {
    int c = (300 * 28) / (28 + n) - 30;
    if (c < 0) c = 0;
    COMA[n] = (uint16_t)c;
    NUC[n] = (uint8_t)(n < 16 ? ((16 - n) * (16 - n) * 255) / 256 : 0);
  }
}

static void spawnRay(int k, bool center) {
  rOn[k] = 1;
  rAge[k] = 0;
  if (center) {
    rTh[k] = 16 * 256 + (rr(257) - 128);
    rDt[k] = 0;
    rA[k] = 150 + rr(60);
    rLife[k] = 120 + rr(120);
  } else {
    const int a = rr(9 * 256);
    const int b = rr(9 * 256);
    rTh[k] = 16 * 256 + a + b - 9 * 256;
    rDt[k] = (rr(9) - 4) * 2;
    rA[k] = 60 + rr(196);
    rLife[k] = 30 + rr(110);
  }
  rKn[k] = rr(1024);
}

// one bin of dust production, every half second
static void qStep() {
  qb = (qb + 1) & (NQ - 1);
  if (nt >= lvlN) {
    lvlT = rr(257) - 128;
    lvlN = nt + 400 + rr(800);
  }
  lvl += (lvlT - lvl) >> 5;
  flP++;
  if (flP >= 4) {
    fl0 = fl1;
    fl1 = rr(321) - 160;
    flP = 0;
  }
  const int fl = fl0 + (((fl1 - fl0) * flP) >> 2);
  if (nt >= spN) {
    spA = 480 + rr(320);
    spN = nt + 100 + rr(300);
  } else spA = (spA * 3) >> 2;
  if (nt >= obN) {
    obA = 480 + rr(160);
    obN = nt + 2000 + rr(2000);
  } else obA = (obA * 15) >> 4;
  LQ[qb] = (int16_t)(lvl + fl + spA + obA);
}

// one row of the ion tail, every 50 ms
static void ionStep() {
  nt++;
  if (deE == 0 && nt >= deN) {
    deE = nt + 50 + rr(30);
    for (int k = 0; k < NR; k++)
      if (rOn[k] && rLife[k] - rAge[k] > 6) rLife[k] = rAge[k] + 6;
  }
  if (deE != 0) {
    deG = deG > 40 ? deG - 40 : 0;
    if (nt >= deE) {
      deE = 0;
      deN = nt + 800 + rr(1200);
      psiT = rr(241) - 120;
      psi = psiT;
    }
  } else deG = deG < 244 ? deG + 12 : 256;
  if (nt >= psiN) {
    psiT = rr(161) - 80;
    psiN = nt + 100 + rr(400);
  }
  psi += ((psiT - psi) * 3) >> 5;
  int n = 0;
  for (int k = 0; k < NR; k++) {
    if (!rOn[k]) continue;
    rAge[k]++;
    if (rAge[k] >= rLife[k]) {
      rOn[k] = 0;
      continue;
    }
    rTh[k] += rDt[k];
    if (rTh[k] < 256 || rTh[k] > 31 * 256) rOn[k] = 0;
    else n++;
  }
  if (deE == 0) {
    if (!rOn[0]) spawnRay(0, true);
    if (n < 7 && rr(4) == 0) {
      for (int k = 1; k < NR; k++) {
        if (!rOn[k]) {
          spawnRay(k, false);
          break;
        }
      }
    }
  }
  gb = (gb + 1) & (NI - 1);
  uint8_t* row = G + gb * NJ;
  int acc[NJ];
  for (int j = 0; j < NJ; j++) acc[j] = 0;
  for (int k = 0; k < NR; k++) {
    if (!rOn[k]) continue;
    const int age = rAge[k];
    const int left = rLife[k] - age;
    int e = age < left ? age : left;
    e = e > 10 ? 256 : (e * 256) / 10;
    rKn[k] = (rKn[k] + 37 + k * 5) & 1023;
    const int kn = 176 + (SIN[rKn[k]] >> 8);
    const int a = (((rA[k] * e) >> 8) * kn) >> 8;
    const int th = rTh[k];
    const int j0 = (th >> 8) - 2;
    for (int j = j0; j <= j0 + 4; j++) {
      if (j < 0 || j >= NJ) continue;
      int d = j * 256 + 128 - th;
      if (d < 0) d = -d;
      d >>= 4;
      if (d > 32) continue;
      acc[j] += (a * TRI[d]) >> 8;
    }
  }
  for (int j = 0; j < NJ; j++) {
    const int v = (acc[j] * deG) >> 8;
    row[j] = (uint8_t)(v > 255 ? 255 : v);
  }
  PSI[gb] = (int16_t)psi;
  if (nt % 10 == 0) qStep();
}

static const int LC = 1556;  // log2 of 67.5 in Q8: tau in half seconds is Y / (c X) with c = 1/33.75 s
static void buildDust() {
  for (int y = 0; y < H; y++) {
    const int v = y * 16 + 8 - hy;
    const int u = 8 - hx;
    int Xa = m00 * u + m01 * v;
    int Ya = m10 * u + m11 * v;
    const int dX = m00 * 16;
    const int dY = m10 * 16;
    for (int x = 0; x < W; x++) {
      const int p = y * W + x;
      DT[p] = 0xffff;
      if (Xa > 0 && Ya > 0) {
        const int lx = log2q((uint32_t)Xa) - 4096;
        const int ly = log2q((uint32_t)Ya) - 4096;
        const int ltb = ly - lx + LC;
        if (ltb < 2048) {
          const int lts = ltb - 256;
          const int lb = lx - 2 * lts;
          const int wi = (lb - lbLo) >> 4;
          if (wi >= 0 && wi < NLF) {
            DT[p] = (uint16_t)(lin(ltb, 4) | ((7 - (wi * 8) / NLF) << 12));
            DL[p] = (int16_t)(LFT[wi] - ((lx * 3) >> 1) - 2 * lts + 4300);
          }
        }
      }
      Xa += dX;
      Ya += dY;
    }
  }
}

void setup() {
  buildTables();
  if (!DT) DT = (uint16_t*)PFMem::alloc(W * H * sizeof(uint16_t));
  if (!DL) DL = (int16_t*)PFMem::alloc(W * H * sizeof(int16_t));
  if (DT)
    for (int p = 0; p < W * H; p++) DT[p] = 0xffff;
  dk1 = dk2 = dk4 = -1;
  rs = esp_random() | 1u;
  for (int i = 0; i < 8; i++) rnd();
  seedv = (int)(rnd() & 0xffffu);
  tms = 30000u + (rnd() & 8191u);
  first = true;
  tr = 0u;
  k1s = k2s = k3s = k4s = 0;
  nt = 0;
  iacc = 0;
  qb = 0;
  lvl = lvlT = lvlN = fl0 = fl1 = flP = spA = spN = obA = obN = 0;
  gb = 0;
  psi = psiT = psiN = deN = deE = 0;
  deG = 256;
  for (int i = 0; i < NQ; i++) LQ[i] = 0;
  for (int i = 0; i < NI * NJ; i++) G[i] = 0;
  for (int i = 0; i < NI; i++) PSI[i] = 0;
  for (int k = 0; k < NR; k++) {
    rOn[k] = 0;
    rTh[k] = rDt[k] = rA[k] = rAge[k] = rLife[k] = rKn[k] = 0;
  }
  // the ridge: three slow hills and a few small notches
  const int p1 = rr(1024);
  const int p2 = rr(1024);
  const int p3 = rr(1024);
  for (int x = 0; x < W; x++) {
    int y = RIDGE0 * 16 + 8;
    y += (SIN[(p1 + x * 9) & 1023] * 40) >> 14;
    y += (SIN[(p2 + x * 23) & 1023] * 18) >> 14;
    y += (SIN[(p3 + x * 61) & 1023] * 6) >> 14;
    ridge[x] = (int16_t)y;
  }
  ridgeTop = ridge[0];
  for (int x = 1; x < W; x++)
    if (ridge[x] < ridgeTop) ridgeTop = ridge[x];
  // stars: a few, placed away from one another
  for (int s = 0; s < NS; s++) {
    int x = 0;
    int y = 0;
    for (int tries = 0; tries < 20; tries++) {
      x = 32 + rr(60 * 16);
      y = 48 + rr(100 * 16);
      bool ok = true;
      for (int q = 0; q < s; q++) {
        const int dx = (x - sx[q]) >> 4;
        const int dy = (y - sy[q]) >> 4;
        if (dx * dx + dy * dy < 100) ok = false;
      }
      if (ok) break;
    }
    sx[s] = x;
    sy[s] = y;
    sm[s] = 60 + rr(170);
    sph[s] = rr(1024);
    spr[s] = 9 + rr(23);
    sc[s] = rr(4);
    const int cx = x >> 4;
    const int cy = y >> 4;
    for (int dy = -1; dy <= 1; dy++) {
      for (int dx = -1; dx <= 1; dx++) {
        const int ex = (cx + dx) * 16 + 8 - x;
        const int ey = (cy + dy) * 16 + 8 - y;
        const int d2 = (ex * ex + ey * ey) >> 4;
        sw[s * 9 + (dy + 1) * 3 + dx + 1] = (int16_t)(d2 < 1024 ? lin(-d2 * 26, 8) : 0);
      }
    }
  }
  // fill the history: about two minutes of dust and the whole ion tail, an outburst a minute or so back
  lvlN = 0;
  spN = 40;
  obN = 2600 - 1200 - rr(600);
  deN = 2600 + 400 + rr(400);
  psiN = 0;
  deG = 256;
  for (int i = 0; i < 2600; i++) ionStep();
  for (int x = 0; x < W; x++) {
    const int e = lin(-((x * 256) / 14), 8);
    AZ[x] = (int16_t)(40 + ((300 * e) >> 8));
  }
  built = DT != nullptr && DL != nullptr;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &planeK, 0.0f, 1.0f, 1.0f / 48.0f);
  PFParams::apply(input, 1, &grainK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &windK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &twiK, 0.0f, 1.0f, 1.0f / 48.0f);
  if (!built) return;
  const float k1 = planeK < 0.0f ? 0.0f : planeK > 1.0f ? 1.0f : planeK;
  const float k2 = grainK < 0.0f ? 0.0f : grainK > 4.0f ? 4.0f : grainK;
  const float k3 = windK < -1.0f ? -1.0f : windK > 1.0f ? 1.0f : windK;
  const float k4 = twiK < 0.0f ? 0.0f : twiK > 1.0f ? 1.0f : twiK;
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
  iacc += ms;
  while (iacc >= 50) {
    ionStep();
    iacc -= 50;
  }
  const uint32_t t = tms;
  hx = 18 * 16 + ((k4s * 5 * 16) >> 12);
  hy = 106 * 16 - ((k4s * 40 * 16) >> 12);
  // the lag along the orbit seen from E above the plane
  const int sE = 16384 - ((k1s * 15237) >> 12);  // sin E falls evenly from 1 to sin 4 degrees
  const int rx = SIN[AR];
  const int ry = -SIN[(AR + 256) & 1023];
  const int pa = (sE * 14975) >> 14;
  const int lx = ((pa * -ry) >> 14) - ((rx * 6664) >> 14);
  const int ly = ((pa * rx) >> 14) - ((ry * 6664) >> 14);
  const int det = (rx * ly - ry * lx) >> 14;
  m00 = (ly * 4096) / det;
  m01 = (-lx * 4096) / det;
  m10 = (-ry * 4096) / det;
  m11 = (rx * 4096) / det;
  const int lbc = -1280 + (((2048 - k2s) * 461) >> 10);
  lbLo = lbc - NLF * 8;
  if (k1s != dk1 || k2s != dk2 || k4s != dk4) {
    dk1 = k1s;
    dk2 = k2s;
    dk4 = k4s;
    buildDust();
  }
  const int lean = 24 - ((k3s * 20) >> 12);
  const int ai = (AR + lean) & 1023;
  ax = SIN[ai] >> 2;
  ay = -SIN[(ai + 256) & 1023] >> 2;
  nx = -ay;
  ny = ax;
  ks = 256 + ((k3s * 200) >> 12);
  ig = 300 + ((k3s * 240) >> 12);
  rsk = 256 - ((k3s * 120) >> 12);
  const int ia = iacc;
  koLo = 1 << 30;
  koHi = -(1 << 30);
  for (int i = 0; i < NI; i++) {
    const int a = i * 50 + ia;
    const int d16 = (a * 16) / 50 + (a * a) / 25000;
    const int ps = (PSI[(gb - i) & (NI - 1)] * ks) >> 8;
    const int k = (d16 * ps) >> 12;
    KO[i] = k;
    if (k < koLo) koLo = k;
    if (k > koHi) koHi = k;
  }
  cg = 256 + ((obA * 3) >> 2);
  const int dep = 13 * 256 - ((k4s * 11 * 256) >> 12);
  const int lS = -((dep * 256) / (256 * 3));
  for (int y = 0; y < H; y++) {
    int h = RIDGE0 * 16 - (y * 16 + 8);
    if (h < 0) h = 0;
    const int lw = lS + 760 - ((h + 32) * 256) / (16 * 2);
    const int lc = lS + 260 - (h * 256) / (16 * 22);
    const int nw = (lw + 4096) >> 3;
    const int nc = (lc + 4096) >> 3;
    const int iw = lw < -4000 ? 0 : TONE[nw > 1023 ? 1023 : nw];
    const int ic = lc < -4000 ? 0 : TONE[nc > 1023 ? 1023 : nc];
    const int hr = h > 16 * 60 ? 256 : (h * 256) / (16 * 60);
    swR[y] = (int16_t)((iw * 255) >> 8);
    swG[y] = (int16_t)((iw * 110) >> 8);
    swB[y] = (int16_t)((iw * 20) >> 8);
    skR[y] = (int16_t)(1 + ((ic * (22 - ((16 * hr) >> 8))) >> 8));
    skG[y] = (int16_t)(2 + ((ic * (96 - ((70 * hr) >> 8))) >> 8));
    skB[y] = (int16_t)(5 + ((ic * (150 - ((40 * hr) >> 8))) >> 8));
    skL[y] = (int16_t)((iw * 2 + ic * 3) >> 2);
    const int e = 256 - lin(-(((h + 24) * 256) / (16 * 9)), 8);
    exR[y] = (int16_t)e;
    exG[y] = (int16_t)((e * (e + 768)) >> 10);
    exB[y] = (int16_t)((e * (e + 256)) >> 9);
  }
  for (int s = 0; s < NS; s++) {
    const int y = sy[s] >> 4;
    const int ph = (sph[s] + (int)((t * (uint32_t)spr[s]) >> 9)) & 1023;
    int v = sm[s] - skL[y] * 2;
    if (v < 0) v = 0;
    v = (v * (200 + (SIN[ph] >> 8))) >> 8;
    v = (v * exR[y]) >> 8;
    stv[s] = v;
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!built) {
    PFCanvas::present();
    return;
  }
  const int qacc16 = (((nt % 10) * 50 + iacc) * 16) / 500;
  const int iacc16 = (iacc * 16) / 50;
  for (int y = 0; y < FRAME_H; y++) {
    const int v = y * 16 + 8 - hy;
    int u = 8 - hx;
    int sa = ax * u + ay * v;
    int wa = nx * u + ny * v;
    const int ds = ax * 16;
    const int dw = nx * 16;
    const int eR = exR[y];
    const int eG = exG[y];
    const int eB = exB[y];
    const int vv = v * v;
    const bool comaRow = v > -160 && v < 160;
    // the ion tail reaches no column outside i0..i1: its widest fold on this row and the kinks' extremes
    int i0 = W;
    int i1 = -1;
    const int saE = sa + ds * (W - 1);
    const int sm = sa > saE ? sa : saE;
    if (sm > 0) {
      int sqm = sm >> 14;
      if (sqm > NSQ - 1) sqm = NSQ - 1;
      const int B = (252 << 20) / (RS[sqm] * rsk) + 2;
      const int wlo = (koLo - B) * 4096;
      const int whi = (koHi + B) * 4096 + 4095;
      if (dw > 0) {
        i0 = (wlo - wa) / dw - 1;
        i1 = (whi - wa) / dw + 1;
      } else if (dw < 0) {
        i0 = (whi - wa) / dw - 1;
        i1 = (wlo - wa) / dw + 1;
      } else if (wa >= wlo && wa <= whi) {
        i0 = 0;
        i1 = W - 1;
      }
    }
    // stars on this row, added up by column before the pass
    uint64_t smask = 0;
    for (int s = 0; s < NS; s++) {
      const int dy = y - (sy[s] >> 4);
      if (dy < -1 || dy > 1 || stv[s] <= 0) continue;
      const int cx = sx[s] >> 4;
      const int c = sc[s];
      for (int dx = -1; dx <= 1; dx++) {
        const int x = cx + dx;
        if (x < 0 || x >= W) continue;
        const int wv = (sw[s * 9 + (dy + 1) * 3 + dx + 1] * stv[s]) >> 8;
        const int r = c == 0 ? (wv * 200) >> 8 : c == 3 ? wv : (wv * 235) >> 8;
        const int g = c == 0 ? (wv * 220) >> 8 : c == 3 ? (wv * 226) >> 8 : (wv * 240) >> 8;
        const int b = c == 0 ? wv : c == 3 ? (wv * 186) >> 8 : (wv * 230) >> 8;
        if ((smask >> x) & 1u) {
          stc[x * 3] += r;
          stc[x * 3 + 1] += g;
          stc[x * 3 + 2] += b;
        } else {
          stc[x * 3] = r;
          stc[x * 3 + 1] = g;
          stc[x * 3 + 2] = b;
          smask |= (uint64_t)1 << x;
        }
      }
    }
    const int sR = skR[y], sG = skG[y], sB = skB[y];
    const int wR = swR[y], wG = swG[y], wB = swB[y];
    const bool warm = (wR | wG | wB) != 0;
    const int py = y * 16 + 8;
    const bool nearRidge = py > ridgeTop - 8;
    const uint16_t* dtr = DT + y * W;
    const int16_t* dlr = DL + y * W;
    for (int x = 0; x < FRAME_W; x++, sa += ds, wa += dw, u += 16) {
      // under the ridge: ground, whatever is behind it
      const int rg = ridge[x];
      if (nearRidge && py >= rg + 8) {
        PFCanvas::setPixel(x, y, 1, 1, 2);
        continue;
      }
      int r = sR, g = sG, b = sB;
      if (warm) {
        r += (wR * AZ[x]) >> 8;
        g += (wG * AZ[x]) >> 8;
        b += (wB * AZ[x]) >> 8;
      }
      int cr = 0, cgg = 0, cb = 0;
      // dust: the history at the time this LED's grains left the nucleus
      const int dt = dtr[x];
      if (dt != 0xffff) {
        int ti16 = (dt & 4095) - qacc16;
        if (ti16 < 0) ti16 = 0;
        const int ti = ti16 >> 4;
        if (ti < NQ - 1) {
          const int fr = ti16 & 15;
          int q = (LQ[(qb - ti) & (NQ - 1)] * (16 - fr) + LQ[(qb - ti - 1) & (NQ - 1)] * fr) >> 4;
          if (ti > NQ - 40) q -= (ti - (NQ - 40)) * 48;
          int n = (q + dlr[x] + 4096) >> 3;
          if (n > 0) {
            if (n > 1023) n = 1023;
            const int d = DTONE[n];
            const int k = dt >> 12;
            cr += (d * DR[k]) >> 8;
            cgg += (d * DG[k]) >> 8;
            cb += (d * DB[k]) >> 8;
          }
        }
      }
      // ion tail: the conveyor row at this distance and the ray bin at this angle
      if (x >= i0 && x <= i1 && sa > 0) {
        const int sq = sa >> 14;
        if (sq < NSQ) {
          int i16 = DINV[sq] - iacc16;
          if (i16 < 0) i16 = 0;
          const int i = i16 >> 4;
          if (i < NI) {
            const int w16 = (wa >> 12) - KO[i];
            const int j16 = ((((w16 * RS[sq]) >> 12) * rsk) >> 8) + 248;
            if (j16 >= 0 && j16 < (NJ - 1) * 16) {
              const int j = j16 >> 4;
              const int fj = j16 & 15;
              const uint8_t* bs = G + ((gb - i) & (NI - 1)) * NJ;
              const int gv = (bs[j] * (16 - fj) + bs[j + 1] * fj) >> 4;
              const int iv = (((gv * ENV[sq]) >> 8) * ig) >> 8;
              cr += (iv * 46) >> 8;
              cgg += (iv * 112) >> 8;
              cb += (iv * 255) >> 8;
            }
          }
        }
      }
      // coma and nucleus
      if (comaRow && u > -160 && u < 160) {
        const int n = (u * u + vv) >> 6;
        if (n < 256) {
          const int c = (COMA[n] * cg) >> 8;
          cr += (c * 96) >> 8;
          cgg += (c * 230) >> 8;
          cb += (c * 150) >> 8;
          const int nu = NUC[n];
          cr += nu;
          cgg += nu;
          cb += (nu * 220) >> 8;
        }
      }
      // stars
      if ((smask >> x) & 1u) {
        cr += stc[x * 3];
        cgg += stc[x * 3 + 1];
        cb += stc[x * 3 + 2];
      }
      if (cr | cgg | cb) {
        r += (cr * eR) >> 8;
        g += (cgg * eG) >> 8;
        b += (cb * eB) >> 8;
      }
      // the ridge's edge
      if (nearRidge && py > rg - 8) {
        const int f = rg + 8 - py;
        r = 1 + (((r - 1) * f) >> 4);
        g = 1 + (((g - 1) * f) >> 4);
        b = 2 + (((b - 2) * f) >> 4);
      }
      PFCanvas::setPixel(x, y, (uint8_t)(r > 255 ? 255 : r), (uint8_t)(g > 255 ? 255 : g), (uint8_t)(b > 255 ? 255 : b));
    }
  }
  PFCanvas::present();
}
}  // namespace GreatComet
