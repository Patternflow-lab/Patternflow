// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Bubble Wand
// Author:  patternflow-lab
// Lineage: original, pattern round 510; a cylinder of film longer than its circumference is unstable (Plateau, 1873; Rayleigh, 1879), bubbles that touch meet at 120 degrees (Plateau's laws), and a film's colour is the interference of light reflected from its two faces
// Twin:    incoming/pattern-study/patterns/bubble-wand.js (the JavaScript is the source of truth)
//
// The device's copy of Bubble Wand, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Every body is laid into a power buffer first: a bubble is a
// stretched disc found with two adds a LED, the tube and the pieces are
// capsules between nodes with one divide a LED. A LED keeps the body whose
// power is lowest there, which is what puts a flat wall between two
// bubbles that cling. Then one pass shades each lit LED with three sine
// reads for the swirl, two film colour lookups and two light lookups from
// 64 by 64 tables. The frame buffers come from PFMem, about 120 KB. The
// physics steps 8 ms at a time over 24 bubbles, a 48-node tube and four
// pieces. No libm call runs after setup(); the statics come to about 26 KB.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace BubbleWand {
const char* NAME = "Bubble Wand";
const char* const KNOB_LABELS[4] = {"Loop", "Glycerin", "Cling", "Sag"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int STEP = 8;
constexpr int MB = 24;
constexpr int MT = 48;
constexpr int MF = 4;
constexpr int FN = 48;
constexpr int MS = 48;
constexpr int NONE = 255;
constexpr int TUBE = 24;
constexpr int NB = 29;
constexpr int SP = 10240;
constexpr int SPM = 717;
constexpr int DRN = 150;
static const int32_t LIFE[5] = {4000, 12000, 30000, 45000, 60000};
static const int32_t DRAIN[5] = {2500, 6000, 14000, 26000, 40000};
static const int32_t PRT[5] = {500, 800, 1200, 1800, 2600};

// knobs, opening where the Lab opens them
float loopK = 0.0f;
float glycerin = 2.0f;
float cling = 0.0f;
float sagK = 0.06f;

int32_t SIN[1024];
uint8_t COLR[256], COLG[256], COLB[256];
int32_t CT[256];
uint8_t EF[4096], EB[4096];
uint8_t BGR[H], BGG[H], BGB[H];
uint8_t GLO[192];
int32_t RCP[512];

uint8_t* FB = nullptr;
int16_t* PB = nullptr;
uint8_t* IDB = nullptr;
uint8_t* ID2 = nullptr;
int8_t* US = nullptr;
int8_t* VS = nullptr;
uint16_t* HS = nullptr;
int32_t* AS = nullptr;
uint8_t* BGF = nullptr; // the night behind, worked out once
static int16_t RX0[H], RX1[H]; // the LEDs some body claimed, row by row

static uint32_t rs = 1;
static bool built = false;
static bool first = true;
static bool filled = false;
static uint32_t tr = 0;
static uint32_t tms = 0;
static int32_t acc = 0;
static int32_t k1s = 0, k2s = 2048, k3s = 0, k4s = 0;
// the wand
static int32_t lx, ly, R, Rt, ws, wt, Lt, dn, sc, tph, dph, thx, gust, gustT, gustMs;
// the tube
static int nt = 0;
static int32_t tx[MT], ty[MT], tvx[MT], tvy[MT], trb[MT], tA[MT], tp[MT], th[MT], ts[MT];
// pieces
static int32_t fn[MF], fR[MF];
static int32_t fx[MF * FN], fy[MF * FN], fvx[MF * FN], fvy[MF * FN], fr[MF * FN], fh[MF * FN], fs[MF * FN];
// bubbles
static uint8_t ba[MB];
static int32_t bx[MB], by[MB], bvx[MB], bvy[MB], br[MB], bs[MB], bsv[MB], bw2[MB], bc[MB], bn[MB], bh[MB], bag[MB], bl[MB], bp[MB], bhx[MB], bhy[MB], bk[MB];
static uint8_t ps[MB * MB];
static uint8_t nl[MB];
// spray
static int32_t sx[MS], sy[MS], svx[MS], svy[MS], sl[MS];
// swirl waves of every body this frame
static int32_t K1X[NB], K1Y[NB], K2X[NB], K2Y[NB], P1[NB], P2[NB];
static int32_t GEO[4];
static int32_t GM[MB * 4]; // each bubble's GEO, worked out once a frame

static uint32_t rnd() {
  rs ^= rs << 13;
  rs ^= rs >> 17;
  rs ^= rs << 5;
  return rs;
}

static int32_t isqrt(int64_t n) {
  if (n <= 0) return 0;
  int64_t x = 64;
  while (x * x < n) x *= 2;
  int64_t y = (x + n / x) >> 1;
  while (y < x) {
    x = y;
    y = (x + n / x) >> 1;
  }
  return (int32_t)x;
}

static int32_t icbrt(int32_t n) {
  int32_t lo = 0;
  int32_t hi = 1291;
  while (lo < hi) {
    const int32_t m = (lo + hi + 1) >> 1;
    if ((int64_t)m * m * m <= n) lo = m;
    else hi = m - 1;
  }
  return lo;
}

static int32_t lampOf(int u, int v, int c) {
  int d = (-115 * u - 141 * v + 179 * c) >> 8;
  if (d <= 0) return 0;
  if (d > 256) d = 256;
  const int d2 = (d * d) >> 8;
  const int d4 = (d2 * d2) >> 8;
  const int d8 = (d4 * d4) >> 8;
  const int d16 = (d8 * d8) >> 8;
  return (d16 * d8) >> 8;
}

static int filmCh(int he, const int* L) {
  int s = 0;
  for (int k = 0; k < 3; k++) {
    const int v = SIN[((1362 * he) / L[k]) & 1023];
    s += (v * v) >> 14;
  }
  return ((s / 3) * 255) >> 14;
}

static void tables() {
  for (int i = 0; i < 512; i++) {
    const int64_t v = (int64_t)i * (512 - i);
    const int32_t q = (int32_t)((v * 262144) / (1310720 - 4 * v));
    SIN[i] = q;
    SIN[i + 512] = -q;
  }
  static const int LR[3] = {610, 640, 670};
  static const int LG[3] = {515, 540, 565};
  static const int LB[3] = {440, 460, 480};
  for (int i = 0; i < 256; i++) {
    const int he = i * 8 + 4;
    const int r = filmCh(he, LR);
    const int g = filmCh(he, LG);
    const int b = filmCh(he, LB);
    const int y = (r * 77 + g * 150 + b * 29) >> 8;
    COLR[i] = (uint8_t)((r * 3 + y) >> 2);
    COLG[i] = (uint8_t)((g * 3 + y) >> 2);
    COLB[i] = (uint8_t)((b * 3 + y) >> 2);
  }
  for (int i = 0; i < 256; i++) CT[i] = isqrt(65536 - (i * 14471) / 100);
  for (int iv = 0; iv < 64; iv++)
    for (int iu = 0; iu < 64; iu++) {
      const int u = iu * 8 + 4 - 256;
      const int v = iv * 8 + 4 - 256;
      int r2 = u * u + v * v;
      if (r2 > 65536) r2 = 65536;
      const int c = isqrt(65536 - r2);
      const int lb = ((256 - c) * (256 - c)) >> 8;
      const int F = 96 + ((160 * lb) >> 8);
      const int skyF = 256 - ((v + 256) >> 1);
      const int skyB = 256 - ((256 - v) >> 1);
      const int Lf = 80 + ((140 * skyF) >> 8) + ((lampOf(u, v, c) * 700) >> 8);
      const int Lb = 80 + ((140 * skyB) >> 8) + ((lampOf(-u, -v, c) * 700) >> 8);
      const int f = (F * Lf) >> 8;
      const int b = (((F * Lb) >> 8) * 150) >> 8;
      EF[iv * 64 + iu] = (uint8_t)(f > 255 ? 255 : f);
      EB[iv * 64 + iu] = (uint8_t)(b > 255 ? 255 : b);
    }
  for (int y = 0; y < H; y++) {
    BGR[y] = (uint8_t)(4 + (y >> 4));
    BGG[y] = (uint8_t)(4 + (y >> 5));
    BGB[y] = (uint8_t)(12 + (y >> 3));
  }
  RCP[0] = 0;
  for (int i = 1; i < 512; i++) RCP[i] = 65536 / i;
  for (int i = 0; i < 192; i++) {
    const int t = i < 96 ? 96 - i : 0;
    GLO[i] = (uint8_t)((t * t) >> 8);
  }
}

// knob 2 in 0..4096 picks along a five-entry table
static int32_t lerp5(const int32_t* T, int32_t k) {
  const int32_t i = k >> 10;
  if (i >= 4) return T[4];
  const int32_t f = k & 1023;
  return T[i] + (((T[i + 1] - T[i]) * f) >> 10);
}

static inline int32_t tsh(uint32_t t, uint32_t m, int s) { return ((int32_t)(t * m)) >> s; }

// the air at a place, Q12 LED a step
static int32_t airX(int32_t x, int32_t y) {
  const uint32_t t = tms;
  const int32_t w1 = SIN[tsh(t, 7u, 8) & 1023];
  const int32_t w2 = SIN[(tsh(t, 11u, 8) + 300) & 1023];
  const int32_t e = SIN[((y >> 12) * 24 + tsh(t, 5u, 8)) & 1023];
  const int32_t w0 = SIN[(tsh(t, 1u, 9) + 700) & 1023];
  return ((w0 * 40 + w1 * 45 + w2 * 20 + e * 60) >> 14) - ((((x >> 12) - 32) * 5) >> 1) + (gust >> 4);
}
static int32_t airY(int32_t x) {
  const uint32_t t = tms;
  const int32_t e = SIN[((x >> 12) * 20 - tsh(t, 3u, 8)) & 1023];
  return 165 + ((e * 55) >> 14);
}

static void burst(int i);

static void clearPairs(int i) {
  for (int j = 0; j < MB; j++) {
    if (ps[i * MB + j] == 2) {
      nl[j]--;
      bsv[j] += 500;
    }
    ps[i * MB + j] = 0;
    ps[j * MB + i] = 0;
  }
  nl[i] = 0;
}

static int freeBubble() {
  for (int i = 0; i < MB; i++)
    if (!ba[i]) return i;
  int o = 0;
  for (int i = 1; i < MB; i++)
    if (bag[i] > bag[o]) o = i;
  burst(o);
  clearPairs(o);
  ba[o] = 0;
  return o;
}

static void spray(int32_t x, int32_t y, int n) {
  for (int k = 0; k < n; k++) {
    int s = -1;
    for (int j = 0; j < MS; j++)
      if (sl[j] <= 0) {
        s = j;
        break;
      }
    if (s < 0) return;
    sx[s] = x + (((int32_t)(rnd() % 9u) - 4) << 12);
    sy[s] = y + (((int32_t)(rnd() % 5u) - 2) << 12);
    svx[s] = (int32_t)(rnd() % 400u) - 200;
    svy[s] = -((int32_t)(rnd() % 260u) + 40);
    sl[s] = 300 + (int32_t)(rnd() % 400u);
  }
}

static void burst(int i) {
  if (ba[i] != 1) return;
  ba[i] = 2;
  bp[i] = 0;
  const int32_t a = 3584 + (int32_t)(rnd() % 1800u);
  bhx[i] = (SIN[((a >> 4) + 256) & 1023] * 230) >> 14;
  bhy[i] = (SIN[(a >> 4) & 1023] * 230) >> 14;
  const int32_t r = br[i] >> 8;
  spray(bx[i] + bhx[i] * r * 16, by[i] + bhy[i] * r * 16, 5 + (r >> 2));
  for (int j = 0; j < MB; j++)
    if (ps[i * MB + j] == 2) {
      ps[i * MB + j] = 1;
      ps[j * MB + i] = 1;
      nl[i]--;
      nl[j]--;
      bsv[j] += 700;
    }
}

static void makeBubble(int32_t x, int32_t y, int32_t vx, int32_t vy, int32_t r, int32_t h, int32_t stretch, int32_t cx, int32_t cy) {
  const int i = freeBubble();
  ba[i] = 1;
  bx[i] = x;
  by[i] = y;
  bvx[i] = vx;
  bvy[i] = vy;
  br[i] = r;
  bs[i] = stretch;
  bsv[i] = 0;
  const int32_t P = 300 + 25 * (r >> 8);
  bw2[i] = 10350000 / (P * P);
  bc[i] = cx;
  bn[i] = cy;
  bh[i] = h;
  bag[i] = 0;
  const int32_t life = lerp5(LIFE, k2s);
  bl[i] = (life * (600 + (int32_t)(rnd() % 800u))) / 1000;
  bp[i] = 0;
  bk[i] = (int32_t)(rnd() & 1023u);
  nl[i] = 0;
  for (int j = 0; j < MB; j++) {
    ps[i * MB + j] = 0;
    ps[j * MB + i] = 0;
  }
}

static int32_t radiusAt(int j) {
  const int32_t rb = trb[j];
  int32_t r = rb + ((rb * ((tA[j] * SIN[tp[j] & 1023]) >> 14)) >> 14);
  if (r < 64) r = 64;
  return r;
}

// cut the tube at node k: the older part pulls round, the newer part stays on the loop
static void pinch(int k) {
  const int n = nt;
  if (k >= 2) {
    int f = -1;
    for (int q = 0; q < MF; q++)
      if (fn[q] == 0) {
        f = q;
        break;
      }
    if (f >= 0 && (ty[k >> 1] >> 12) < H + 8) {
      int32_t V = 0;
      for (int j = 0; j < k; j++) {
        const int o = f * FN + j;
        fx[o] = tx[j];
        fy[o] = ty[j];
        fvx[o] = tvx[j];
        fvy[o] = tvy[j];
        fr[o] = radiusAt(j);
        fh[o] = th[j];
        fs[o] = ts[j];
        const int32_t r4 = fr[o] >> 4;
        V += (r4 * r4 * 8) >> 8;
      }
      fn[f] = k;
      int32_t Rr = icbrt(V * 978) << 4;
      if (Rr > (26 << 8)) Rr = 26 << 8;
      if (Rr < (3 << 8)) Rr = 3 << 8;
      fR[f] = Rr;
    }
  }
  int m = 0;
  for (int j = k + 1; j < n; j++, m++) {
    tx[m] = tx[j];
    ty[m] = ty[j];
    tvx[m] = tvx[j];
    tvy[m] = tvy[j];
    trb[m] = trb[j];
    tA[m] = tA[j];
    tp[m] = tp[j];
    th[m] = th[j];
    ts[m] = ts[j];
  }
  nt = m;
}

static void wand() {
  const int32_t k1 = k1s;
  const uint32_t t = tms;
  lx = (32 << 12) + ((SIN[(tsh(t, 1u, 9) + 700) & 1023] * 10 + SIN[tsh(t, 3u, 8) & 1023] * 5 + SIN[(tsh(t, 8u, 8) + 200) & 1023] * 3) >> 2);
  ly = (15 << 12) + ((SIN[(tsh(t, 5u, 8) + 600) & 1023] * 3) >> 3);
  const int32_t Rmax = k1 < 0 ? 1408 + ((k1 * 768) >> 12) : 1408 + ((k1 * 640) >> 12);
  if (ws == 0) {
    wt -= STEP;
    if (wt <= 0) {
      ws = 1;
      Rt = (Rmax * (900 + (int32_t)(rnd() % 200u))) / 1000;
      int32_t L = k1 < 0 ? 4 + (((k1 + 4096) * 30) >> 12) : 34 + ((k1 * 60) >> 12);
      if (rnd() % 6u == 0) L = (L * 7) >> 2;
      Lt = L;
      dph = 655360 / (9 * Rt) + 1;
      tph = (int32_t)(rnd() & 1023u);
      dn = 0;
    }
  } else if (ws == 1) {
    R += Rt / 30;
    if (R >= Rt) {
      R = Rt;
      ws = 2;
    }
  } else if (ws == 2) {
    if (dn >= Lt || nt >= MT - 1) ws = 3;
  } else {
    R -= Rt / 40;
    if (R <= 384) {
      R = 0;
      if (nt > 0) pinch(nt);
      ws = 0;
      wt = k1 < 0 ? 150 + (int32_t)(rnd() % 250u) : 300 + (int32_t)(rnd() % 600u);
    }
  }
}

static void tube() {
  const int32_t k1 = k1s;
  const int32_t sag = (k4s * 100) >> 12;
  const int32_t jet = k1 < 0 ? 560 - ((k1 * 150) >> 12) : 560;
  const int32_t gro = (65536 * STEP) / lerp5(PRT, k2s);
  if ((ws == 1 || ws == 2) && R > 512 && nt < MT) {
    bool far = true;
    if (nt > 0) {
      const int64_t dx = (tx[nt - 1] - lx) >> 4;
      const int64_t dy = (ty[nt - 1] - ly) >> 4;
      far = dx * dx + dy * dy >= (int64_t)(SP >> 4) * (SP >> 4);
    }
    if (far) {
      const int j = nt++;
      dn++;
      ts[j] = sc;
      sc = (sc + 40) & 65535;
      tx[j] = lx;
      ty[j] = ly + 2048;
      tvx[j] = airX(lx, ly);
      tvy[j] = jet;
      trb[j] = R;
      tA[j] = 500 + (int32_t)(rnd() % 300u);
      tp[j] = tph;
      tph = (tph + dph) & 1023;
      const int32_t lo = 180 + ((k2s * 120) >> 10);
      thx += (int32_t)(rnd() % 61u) - 30;
      if (thx < lo) thx = lo;
      if (thx > lo + 400) thx = lo + 400;
      th[j] = thx << 4;
    }
  }
  const int n = nt;
  if (n == 0) return;
  for (int j = n - 3 < 0 ? 0 : n - 3; j < n; j++)
    if (trb[j] > R + 256 && ws == 3) trb[j] += (R - trb[j]) >> 3;
  for (int j = 0; j < n; j++) {
    const int32_t ax = airX(tx[j], ty[j]);
    int32_t ay = airY(tx[j]) + sag;
    const int32_t d = (abs(tx[j] - lx) + abs(ty[j] - ly)) >> 12;
    if (d < 40) ay += ((jet - 165) * (40 - d)) / 40;
    tvx[j] += ((ax - tvx[j]) * 30) >> 8;
    tvy[j] += ((ay - tvy[j]) * 30) >> 8;
    tx[j] += tvx[j];
    ty[j] += tvy[j];
    int32_t A = tA[j] + ((((tA[j] * gro) >> 16) * 1408) / trb[j]);
    if (A > 16384) A = 16384;
    tA[j] = A;
    th[j] -= (th[j] * 3) >> 12;
  }
  for (int j = n - 2; j >= 0; j--) {
    const int32_t dx = tx[j] - tx[j + 1];
    const int32_t dy = ty[j] - ty[j + 1];
    const int64_t d2 = (int64_t)(dx >> 4) * (dx >> 4) + (int64_t)(dy >> 4) * (dy >> 4);
    if (d2 > (int64_t)SPM * SPM) {
      const int32_t d = isqrt(d2);
      tx[j] = tx[j + 1] + (((dx >> 4) * SPM) / d) * 16;
      ty[j] = ty[j + 1] + (((dy >> 4) * SPM) / d) * 16;
    }
  }
  for (int j = 1; j < n - 1; j++) {
    tx[j] += ((tx[j - 1] + tx[j + 1] - 2 * tx[j]) * 40) >> 8;
    ty[j] += ((ty[j - 1] + ty[j + 1] - 2 * ty[j]) * 40) >> 8;
  }
  for (int j = 1; j < n - 3; j++) {
    const int32_t r = radiusAt(j);
    if (r < ((trb[j] * 77) >> 8) && r <= radiusAt(j - 1) && r <= radiusAt(j + 1)) {
      pinch(j);
      return;
    }
  }
  if (nt > 0 && (ty[0] >> 12) > H + 30) pinch(1);
}

static void pieces() {
  for (int f = 0; f < MF; f++) {
    const int n = fn[f];
    if (n == 0) continue;
    const int o = f * FN;
    int32_t cx = 0, cy = 0, vx = 0, vy = 0, hs = 0;
    for (int j = 0; j < n; j++) {
      cx += fx[o + j] >> 4;
      cy += fy[o + j] >> 4;
      vx += fvx[o + j];
      vy += fvy[o + j];
      hs += fh[o + j];
    }
    cx = (cx / n) << 4;
    cy = (cy / n) << 4;
    vx = vx / n;
    vy = vy / n;
    const int32_t sag = (k4s * 100) >> 12;
    int32_t spread = 0;
    for (int j = 0; j < n; j++) {
      const int p = o + j;
      const int32_t ax = airX(fx[p], fy[p]);
      const int32_t ay = airY(fx[p]) + sag;
      fvx[p] += ((ax - fvx[p]) * 12) >> 8;
      fvy[p] += ((ay - fvy[p]) * 12) >> 8;
      fvx[p] += ((cx - fx[p]) * 3) >> 10;
      fvy[p] += ((cy - fy[p]) * 3) >> 10;
      fvx[p] -= (fvx[p] - vx) >> 4;
      fvy[p] -= (fvy[p] - vy) >> 4;
      fx[p] += fvx[p];
      fy[p] += fvy[p];
      fr[p] += ((fR[f] - fr[p]) * 10) >> 8;
      fh[p] -= (fh[p] * 3) >> 12;
      const int32_t d = (abs(fx[p] - cx) + abs(fy[p] - cy)) >> 4;
      if (d > spread) spread = d;
    }
    for (int j = 1; j < n; j++) {
      const int p = o + j;
      const int32_t dx = fx[p] - fx[p - 1];
      const int32_t dy = fy[p] - fy[p - 1];
      const int64_t d2 = (int64_t)(dx >> 4) * (dx >> 4) + (int64_t)(dy >> 4) * (dy >> 4);
      if (d2 > (int64_t)SPM * SPM) {
        const int32_t d = isqrt(d2);
        fx[p] = fx[p - 1] + (((dx >> 4) * SPM) / d) * 16;
        fy[p] = fy[p - 1] + (((dy >> 4) * SPM) / d) * 16;
      }
    }
    if (spread < ((fR[f] * 90) >> 8) || n < 2) {
      const int32_t ex = (fx[o + n - 1] - fx[o]) >> 8;
      const int32_t ey = (fy[o + n - 1] - fy[o]) >> 8;
      const int32_t el = isqrt((int64_t)ex * ex + (int64_t)ey * ey);
      int32_t c = 16384;
      int32_t s = 0;
      if (el > 0) {
        c = (ex * 16384) / el;
        s = (ey * 16384) / el;
      }
      const int32_t stretch = (((spread * 4096) / fR[f]) * 3) >> 1;
      makeBubble(cx, cy, vx, vy, fR[f], hs / n, stretch, c, s);
      fn[f] = 0;
    } else if ((cy >> 12) > H + 40)
      fn[f] = 0;
  }
}

static void bubbles() {
  const int32_t sag = (k4s * 100) >> 12;
  const int32_t k3 = k3s;
  const int32_t cu = (k3 + 4096) >> 1;
  const int32_t pcl = (cu * cu) >> 12;
  const int32_t drn = (1048576 * STEP) / lerp5(DRAIN, k2s);
  for (int i = 0; i < MB; i++) {
    if (!ba[i]) continue;
    if (ba[i] == 2) {
      bp[i] += STEP;
      if (bp[i] >= 160) {
        clearPairs(i);
        ba[i] = 0;
      }
      continue;
    }
    const int32_t rl = br[i] >> 8;
    const int32_t kd = 256 / (rl + 6);
    const int32_t k = bk[i];
    const int32_t ax = airX(bx[i], by[i]) + (((k & 63) - 32) << 1);
    const int32_t ay = airY(bx[i]) + sag + (((k >> 6) & 15) - 7) * 7;
    bvx[i] += ((ax - bvx[i]) * kd) >> 8;
    bvy[i] += ((ay - bvy[i]) * kd) >> 8;
    bsv[i] += -((bs[i] * bw2[i]) >> 12) - ((bsv[i] * 60) >> 12);
    bs[i] += bsv[i];
    if (bs[i] < -1500) bs[i] = -1500;
    if (bs[i] > 6000) bs[i] = 6000;
    bag[i] += STEP;
    bh[i] -= (bh[i] * drn) >> 20;
    const int32_t top = ((bh[i] >> 4) * (256 - DRN)) >> 8;
    if (bag[i] > bl[i] || top < 18) burst(i);
  }
  for (int i = 0; i < MB; i++) {
    if (ba[i] != 1) continue;
    for (int j = i + 1; j < MB; j++) {
      if (ba[j] != 1) continue;
      const int32_t dx = (bx[j] - bx[i]) >> 4;
      const int32_t dy = (by[j] - by[i]) >> 4;
      const int32_t rs2 = br[i] + br[j];
      const int q = i * MB + j;
      const int32_t far = rs2 * 2;
      if (abs(dx) > far || abs(dy) > far) {
        if (ps[q] == 2) {
          nl[i]--;
          nl[j]--;
        }
        ps[q] = 0;
        ps[j * MB + i] = 0;
        continue;
      }
      const int32_t d2 = dx * dx + dy * dy;
      const int32_t d = isqrt(d2) + 1;
      if (ps[q] == 2) {
        const int32_t ri = br[i];
        const int32_t rj = br[j];
        const int32_t d0 = isqrt(ri * ri + rj * rj - ri * rj);
        const int32_t corr = ((d - d0) * 40) >> 8;
        const int32_t mx = (dx * corr) / d;
        const int32_t my = (dy * corr) / d;
        bx[i] += mx * 8;
        by[i] += my * 8;
        bx[j] -= mx * 8;
        by[j] -= my * 8;
        const int32_t avx = (bvx[i] + bvx[j]) >> 1;
        const int32_t avy = (bvy[i] + bvy[j]) >> 1;
        bvx[i] += (avx - bvx[i]) >> 3;
        bvy[i] += (avy - bvy[i]) >> 3;
        bvx[j] += (avx - bvx[j]) >> 3;
        bvy[j] += (avy - bvy[j]) >> 3;
        if (d > rs2) {
          ps[q] = 0;
          ps[j * MB + i] = 0;
          nl[i]--;
          nl[j]--;
        }
        continue;
      }
      if (d >= rs2) {
        ps[q] = 0;
        ps[j * MB + i] = 0;
        if (d < far) {
          const int32_t ac = k3 > 0 ? (k3 * 6) >> 12 : (k3 * 4) >> 12;
          const int32_t gx = (dx * ac) / d;
          const int32_t gy = (dy * ac) / d;
          bvx[i] += gx;
          bvy[i] += gy;
          bvx[j] -= gx;
          bvy[j] -= gy;
        }
        continue;
      }
      if (ps[q] == 0) {
        ps[q] = 1;
        ps[j * MB + i] = 1;
        if (nl[i] < 3 && nl[j] < 3 && (int32_t)(rnd() % 4096u) < pcl) {
          ps[q] = 2;
          ps[j * MB + i] = 2;
          nl[i]++;
          nl[j]++;
          bsv[i] += 300;
          bsv[j] += 300;
          continue;
        }
      }
      const int32_t ov = rs2 - d;
      const int32_t mx = (dx * ov) / d;
      const int32_t my = (dy * ov) / d;
      bx[i] -= mx * 8;
      by[i] -= my * 8;
      bx[j] += mx * 8;
      by[j] += my * 8;
      const int32_t rvx = bvx[j] - bvx[i];
      const int32_t rvy = bvy[j] - bvy[i];
      const int32_t vn = (rvx * dx + rvy * dy) / d;
      if (vn < 0) {
        const int32_t ix = (vn * dx) / d;
        const int32_t iy = (vn * dy) / d;
        bvx[i] += (ix * 3) >> 2;
        bvy[i] += (iy * 3) >> 2;
        bvx[j] -= (ix * 3) >> 2;
        bvy[j] -= (iy * 3) >> 2;
      }
    }
  }
  for (int i = 0; i < MB; i++) {
    if (ba[i] != 1) continue;
    bx[i] += bvx[i];
    by[i] += bvy[i];
    const int32_t x = bx[i] >> 12;
    const int32_t y = by[i] >> 12;
    const int32_t r = (br[i] >> 8) + 6;
    if (x < -r || x > W + r || y < -r - 20 || y > H + r) {
      clearPairs(i);
      ba[i] = 0;
    }
  }
  for (int s = 0; s < MS; s++) {
    if (sl[s] <= 0) continue;
    sl[s] -= STEP;
    svy[s] += 6;
    sx[s] += svx[s];
    sy[s] += svy[s];
  }
}

static void step() {
  tms += STEP;
  gustMs -= STEP;
  if (gustMs <= 0) {
    const int32_t sgn = (int32_t)(rnd() % 2u) * 2 - 1;
    gustT = sgn * (1200 + (int32_t)(rnd() % 1200u));
    gustMs = 30000 + (int32_t)(rnd() % 40000u);
  }
  gust += (gustT - gust) >> 6;
  gustT -= gustT >> 7;
  wand();
  tube();
  pieces();
  bubbles();
}

static void prefill() {
  for (int i = 0; i < 2750; i++) step();
  filled = true;
}

void setup() {
  if (!FB) FB = (uint8_t*)PFMem::alloc(W * H * 3);
  if (!PB) PB = (int16_t*)PFMem::alloc(W * H * sizeof(int16_t));
  if (!IDB) IDB = (uint8_t*)PFMem::alloc(W * H);
  if (!ID2) ID2 = (uint8_t*)PFMem::alloc(W * H);
  if (!US) US = (int8_t*)PFMem::alloc(W * H);
  if (!VS) VS = (int8_t*)PFMem::alloc(W * H);
  if (!HS) HS = (uint16_t*)PFMem::alloc(W * H * sizeof(uint16_t));
  if (!AS) AS = (int32_t*)PFMem::alloc(W * H * sizeof(int32_t));
  if (!BGF) BGF = (uint8_t*)PFMem::alloc(W * H * 3);
  tables();
  if (BGF)
    for (int y = 0; y < H; y++)
      for (int x = 0; x < W; x++) {
        const int gl = GLO[x + y];
        const int r = BGR[y] + gl;
        const int g = BGG[y] + ((gl * 3) >> 2);
        const int b = BGB[y] + (gl >> 1);
        uint8_t* q = BGF + (y * W + x) * 3;
        q[0] = (uint8_t)(r > 255 ? 255 : r);
        q[1] = (uint8_t)(g > 255 ? 255 : g);
        q[2] = (uint8_t)(b > 255 ? 255 : b);
      }
  for (int i = 0; i < W * H; i++) {
    PB[i] = 32767;
    IDB[i] = NONE;
    ID2[i] = NONE;
  }
  tms = 0;
  acc = 0;
  k1s = 0;
  k2s = 2048;
  k3s = 0;
  k4s = 0;
  lx = 32 << 12;
  ly = 15 << 12;
  R = Rt = 0;
  ws = 0;
  wt = 300;
  Lt = 40;
  dn = 0;
  sc = 0;
  tph = 0;
  dph = 28;
  thx = 620;
  gust = gustT = 0;
  gustMs = 40000;
  nt = 0;
  for (int f = 0; f < MF; f++) fn[f] = fR[f] = 0;
  for (int i = 0; i < MB; i++) {
    ba[i] = 0;
    nl[i] = 0;
    bk[i] = 0;
  }
  for (int i = 0; i < MB * MB; i++) ps[i] = 0;
  for (int s = 0; s < MS; s++) sl[s] = 0;
  rs = esp_random() | 1u;
  for (int i = 0; i < 8; i++) rnd();
  tms = rnd() & 0xffffu;
  wt = 200 + (int32_t)(rnd() % 400u);
  gustMs = 20000 + (int32_t)(rnd() % 30000u);
  tr = 0;
  first = true;
  filled = false;
  built = true;
}

static void advance(float dt) {
  if (!built || !FB || !PB || !IDB || !ID2 || !US || !VS || !HS || !AS || !BGF) return;
  const float k1 = loopK < -1.0f ? -1.0f : loopK > 1.0f ? 1.0f : loopK;
  const float k2 = glycerin < 0.0f ? 0.0f : glycerin > 4.0f ? 4.0f : glycerin;
  const float k3 = cling < -1.0f ? -1.0f : cling > 1.0f ? 1.0f : cling;
  const float k4 = sagK < -1.0f ? -1.0f : sagK > 1.0f ? 1.0f : sagK;
  tr += (uint32_t)(dt * 1000000.0f + 0.5f);
  uint32_t msu = tr / 1000u;
  if (msu > 250u) msu = 250u;
  tr -= (tr / 1000u) * 1000u;
  const int ms = (int)msu;
  const int32_t t1 = PFMath::ifloor(k1 * 4096.0f);
  const int32_t t2 = PFMath::ifloor(k2 * 1024.0f);
  const int32_t t3 = PFMath::ifloor(k3 * 4096.0f);
  const int32_t t4 = PFMath::ifloor(k4 * 4096.0f);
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
  if (!filled) prefill();
  acc += ms;
  while (acc >= STEP) {
    acc -= STEP;
    step();
  }
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &loopK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &glycerin, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &cling, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &sagK, -1.0f, 1.0f, 2.0f / 48.0f);
  advance(dt);
}

// one body claims a LED if its power there is the lowest: bubbles that cling share a wall
static inline void claim(int px, int id, int32_t p, int32_t us, int32_t vs, int32_t h, int32_t as) {
  if (p < PB[px]) {
    if (IDB[px] != NONE && IDB[px] != id) ID2[px] = IDB[px];
    PB[px] = (int16_t)p;
    IDB[px] = (uint8_t)id;
    const int ry = px >> 6;
    const int rx = px & 63;
    if (rx < RX0[ry]) RX0[ry] = (int16_t)rx;
    if (rx > RX1[ry]) RX1[ry] = (int16_t)rx;
    US[px] = (int8_t)(us > 254 ? 127 : us < -256 ? -128 : us >> 1);
    VS[px] = (int8_t)(vs > 254 ? 127 : vs < -256 ? -128 : vs >> 1);
    HS[px] = (uint16_t)h;
    AS[px] = as;
  } else if (IDB[px] != id)
    ID2[px] = (uint8_t)id;
}

// the matrix that takes a LED offset in Q4 to the unit disc in Q8, and r^2 in Q4
static void bubbleGeom(int i) {
  const int32_t e = 4096 + bs[i];
  const int32_t r = br[i];
  const int32_t a = ((r * e) >> 12) + 1;
  const int32_t b = ((r << 12) / e) + 1;
  const int32_t ia = 16777216 / a;
  const int32_t ib = 16777216 / b;
  const int32_t c = bc[i];
  const int32_t s = bn[i];
  const int32_t c2 = (c * c) >> 14;
  const int32_t s2 = (s * s) >> 14;
  const int32_t cs = (c * s) >> 14;
  GEO[0] = ((c2 * ia) >> 14) + ((s2 * ib) >> 14);
  GEO[1] = (cs * (ia - ib)) >> 14;
  GEO[2] = ((s2 * ia) >> 14) + ((c2 * ib) >> 14);
  GEO[3] = (r * r) >> 12;
}

// the power of bubble i at LED (x, y), or 1 when it is outside
static int32_t powerAt(int i, int x, int y) {
  const int32_t* g = GM + i * 4;
  const int32_t dx4 = x * 16 + 8 - (bx[i] >> 8);
  const int32_t dy4 = y * 16 + 8 - (by[i] >> 8);
  const int32_t us = (g[0] * dx4 + g[1] * dy4) >> 12;
  const int32_t vs = (g[1] * dx4 + g[2] * dy4) >> 12;
  const int32_t r2 = us * us + vs * vs;
  if (r2 >= 65536) return 1;
  return ((r2 - 65536) * g[3]) >> 16;
}

static void drawBubble(int i) {
  bubbleGeom(i);
  for (int k = 0; k < 4; k++) GM[i * 4 + k] = GEO[k];
  const int32_t m11 = GEO[0];
  const int32_t m12 = GEO[1];
  const int32_t m22 = GEO[2];
  const int32_t r2q = GEO[3];
  const int32_t e = 4096 + bs[i];
  const int32_t r = br[i];
  int32_t ext = e > 4096 ? (r * e) >> 12 : (r << 12) / e;
  ext = (ext >> 8) + 2;
  const int cx = bx[i] >> 12;
  const int cy = by[i] >> 12;
  const int x0 = cx - ext < 0 ? 0 : cx - ext;
  const int x1 = cx + ext > W - 1 ? W - 1 : cx + ext;
  const int y0 = cy - ext < 0 ? 0 : cy - ext;
  const int y1 = cy + ext > H - 1 ? H - 1 : cy + ext;
  const int32_t bx4 = bx[i] >> 8;
  const int32_t by4 = by[i] >> 8;
  const int32_t h = bh[i] >> 4;
  for (int y = y0; y <= y1; y++) {
    const int32_t dy4 = y * 16 + 8 - by4;
    const int32_t dx4 = x0 * 16 + 8 - bx4;
    int32_t au = m11 * dx4 + m12 * dy4;
    int32_t av = m12 * dx4 + m22 * dy4;
    int px = y * W + x0;
    for (int x = x0; x <= x1; x++, px++, au += m11 * 16, av += m12 * 16) {
      const int32_t us = au >> 12;
      const int32_t vs = av >> 12;
      const int32_t rr = us * us + vs * vs;
      if (rr >= 65536) continue;
      claim(px, i, ((rr - 65536) * r2q) >> 16, us, vs, h, vs);
    }
  }
}

static void drawSegment(int id, int32_t ax4, int32_t ay4, int32_t ra, int32_t ha, int32_t sa, int32_t bx4, int32_t by4, int32_t rb, int32_t hb, int32_t sb) {
  const int32_t rm = ra > rb ? ra : rb;
  const int32_t ext = (rm >> 8) + 2;
  int x0 = (ax4 < bx4 ? ax4 : bx4) >> 4;
  int x1 = (ax4 > bx4 ? ax4 : bx4) >> 4;
  int y0 = (ay4 < by4 ? ay4 : by4) >> 4;
  int y1 = (ay4 > by4 ? ay4 : by4) >> 4;
  x0 -= ext;
  x1 += ext;
  y0 -= ext;
  y1 += ext;
  if (x0 < 0) x0 = 0;
  if (y0 < 0) y0 = 0;
  if (x1 > W - 1) x1 = W - 1;
  if (y1 > H - 1) y1 = H - 1;
  if (x0 > x1 || y0 > y1) return;
  const int32_t ex = bx4 - ax4;
  const int32_t ey = by4 - ay4;
  const int32_t L2 = ex * ex + ey * ey;
  const int32_t iL = L2 > 0 ? 268435456 / L2 : 0;
  int32_t ds = (sb - sa) & 65535;
  if (ds > 32767) ds -= 65536;
  for (int y = y0; y <= y1; y++) {
    const int32_t py = y * 16 + 8 - ay4;
    for (int x = x0; x <= x1; x++) {
      const int32_t pxq = x * 16 + 8 - ax4;
      const int32_t dot = pxq * ex + py * ey;
      int32_t t = 0;
      if (L2 > 0 && dot > 0) t = dot >= L2 ? 4096 : (dot * iL) >> 16;
      const int32_t dx = pxq - ((ex * t) >> 12);
      const int32_t dy = py - ((ey * t) >> 12);
      const int32_t r = ra + (((rb - ra) * t) >> 12);
      const int32_t r4 = r >> 4;
      if (abs(dx) > r4 || abs(dy) > r4) continue;
      const int32_t ir = r4 < 512 ? RCP[r4] : 65536 / r4;
      const int32_t us = (dx * ir) >> 8;
      const int32_t vs = (dy * ir) >> 8;
      const int32_t rr = us * us + vs * vs;
      if (rr >= 65536) continue;
      const int32_t h = ha + (((hb - ha) * t) >> 12);
      claim(y * W + x, id, ((rr - 65536) * ((r * r) >> 12)) >> 16, us, vs, h >> 4, (sa + ((ds * t) >> 12)) * 2);
    }
  }
}

static inline void addPx(int x, int y, int r, int g, int b) {
  if (x < 0 || x >= W || y < 0 || y >= H) return;
  uint8_t* p = FB + (y * W + x) * 3;
  const int Rr = p[0] + r;
  const int G = p[1] + g;
  const int B = p[2] + b;
  p[0] = (uint8_t)(Rr > 255 ? 255 : Rr);
  p[1] = (uint8_t)(G > 255 ? 255 : G);
  p[2] = (uint8_t)(B > 255 ? 255 : B);
}

// one soft point at (x, y) in Q4, split between four LEDs
static void dot(int32_t x0, int32_t y0, int r, int g, int b) {
  const int32_t x = x0 - 8;
  const int32_t y = y0 - 8;
  const int xi = x >> 4;
  const int yi = y >> 4;
  const int fx2 = x & 15;
  const int fy2 = y & 15;
  const int w00 = ((16 - fx2) * (16 - fy2)) >> 2;
  const int w10 = (fx2 * (16 - fy2)) >> 2;
  const int w01 = ((16 - fx2) * fy2) >> 2;
  const int w11 = (fx2 * fy2) >> 2;
  addPx(xi, yi, (r * w00) >> 8, (g * w00) >> 8, (b * w00) >> 8);
  addPx(xi + 1, yi, (r * w10) >> 8, (g * w10) >> 8, (b * w10) >> 8);
  addPx(xi, yi + 1, (r * w01) >> 8, (g * w01) >> 8, (b * w01) >> 8);
  addPx(xi + 1, yi + 1, (r * w11) >> 8, (g * w11) >> 8, (b * w11) >> 8);
}

// a soft line from (ax, ay) to (bx, by) in Q4, half a LED a step, split between four LEDs
static void soft(int32_t ax, int32_t ay, int32_t bx2, int32_t by2, int r, int g, int b) {
  const int32_t dx = bx2 - ax;
  const int32_t dy = by2 - ay;
  const int32_t n = ((abs(dx) > abs(dy) ? abs(dx) : abs(dy)) >> 3) + 1;
  for (int32_t k = 0; k <= n; k++) {
    const int32_t x = ax + (dx * k) / n - 8;
    const int32_t y = ay + (dy * k) / n - 8;
    const int xi = x >> 4;
    const int yi = y >> 4;
    const int fx2 = x & 15;
    const int fy2 = y & 15;
    const int w00 = ((16 - fx2) * (16 - fy2)) >> 2;
    const int w10 = (fx2 * (16 - fy2)) >> 2;
    const int w01 = ((16 - fx2) * fy2) >> 2;
    const int w11 = (fx2 * fy2) >> 2;
    addPx(xi, yi, (r * w00) >> 8, (g * w00) >> 8, (b * w00) >> 8);
    addPx(xi + 1, yi, (r * w10) >> 8, (g * w10) >> 8, (b * w10) >> 8);
    addPx(xi, yi + 1, (r * w01) >> 8, (g * w01) >> 8, (b * w01) >> 8);
    addPx(xi + 1, yi + 1, (r * w11) >> 8, (g * w11) >> 8, (b * w11) >> 8);
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!built || !FB || !PB || !IDB || !ID2 || !US || !VS || !HS || !AS || !BGF) {
    PFCanvas::present();
    return;
  }
  if (!filled) advance(0.0f);
  for (int y = 0; y < H; y++) {
    RX0[y] = W;
    RX1[y] = -1;
  }
  const uint32_t t = tms;
  for (int b = 0; b < NB; b++) {
    const int32_t k = b < MB ? bk[b] : b * 97;
    const int32_t a1 = (k + tsh(t, 2u, 8)) & 1023;
    const int32_t a2 = (k * 3 + 400 - tsh(t, 3u, 8)) & 1023;
    K1X[b] = SIN[(a1 + 256) & 1023] >> 4;
    K1Y[b] = SIN[a1] >> 4;
    K2X[b] = (SIN[(a2 + 256) & 1023] * 3) >> 6;
    K2Y[b] = (SIN[a2] * 3) >> 6;
    P1[b] = (k * 7 + tsh(t, 5u, 8)) & 1023;
    P2[b] = (k * 13 - tsh(t, 4u, 8)) & 1023;
  }
  for (int i = 0; i < MB; i++)
    if (ba[i]) drawBubble(i);
  for (int f = 0; f < MF; f++) {
    const int n = fn[f];
    const int o = f * FN;
    for (int j = 0; j + 1 < n;) {
      const int a = o + j;
      int s = 1 + (fr[a] >> 9);
      if (s > 5) s = 5;
      if (s < (n + 5) / 6) s = (n + 5) / 6;
      if (j + s > n - 1) s = n - 1 - j;
      const int b = a + s;
      drawSegment(TUBE + 1 + f, fx[a] >> 8, fy[a] >> 8, fr[a], fh[a], fs[a], fx[b] >> 8, fy[b] >> 8, fr[b], fh[b], fs[b]);
      j += s;
    }
    if (n == 1) drawSegment(TUBE + 1 + f, fx[o] >> 8, fy[o] >> 8, fr[o], fh[o], fs[o], fx[o] >> 8, fy[o] >> 8, fr[o], fh[o], fs[o]);
  }
  for (int j = 0; j + 1 < nt;) {
    const int32_t ra = radiusAt(j);
    int s = 1 + (ra >> 9);
    if (s > 5) s = 5;
    if (j + s > nt - 1) s = nt - 1 - j;
    const int k = j + s;
    drawSegment(TUBE, tx[j] >> 8, ty[j] >> 8, ra, th[j], ts[j], tx[k] >> 8, ty[k] >> 8, radiusAt(k), th[k], ts[k]);
    j = k;
  }
  if (nt > 0 && R > 256) drawSegment(TUBE, tx[nt - 1] >> 8, ty[nt - 1] >> 8, radiusAt(nt - 1), th[nt - 1], ts[nt - 1], lx >> 8, ly >> 8, R, thx << 4, sc);
  // the background is copied whole; only the LEDs a body claimed are shaded
  for (int y = 0; y < H; y++) {
    memcpy(FB + y * W * 3, BGF + y * W * 3, W * 3);
    const int xe = RX1[y];
    int px = y * W + RX0[y];
    uint8_t* o = FB + px * 3;
    for (int x = RX0[y]; x <= xe; x++, px++, o += 3) {
      const int id = IDB[px];
      if (id != NONE) {
        int Rr = o[0];
        int G = o[1];
        int B = o[2];
        const int32_t us = US[px] * 2;
        const int32_t vs = VS[px] * 2;
        int32_t ri = (us * us + vs * vs) >> 8;
        if (ri > 255) ri = 255;
        bool show = true;
        bool rim = false;
        if (id < MB && ba[id] == 2) {
          const int32_t hr = (bp[id] * 563) / 160;
          const int32_t hx = us - bhx[id];
          const int32_t hy = vs - bhy[id];
          const int32_t hd = hx * hx + hy * hy;
          if (hd < hr * hr) show = false;
          else if (hd < (hr + 40) * (hr + 40)) rim = true;
        }
        if (show) {
          const int32_t h = HS[px];
          const int32_t hd = (h * (256 + ((DRN * vs) >> 8))) >> 8;
          const int32_t as = AS[px];
          const int32_t s1 = SIN[(((us * K1X[id] + as * K1Y[id]) >> 8) + P1[id]) & 1023];
          const int32_t s2 = SIN[(((us * K2X[id] + as * K2Y[id]) >> 8) + P2[id]) & 1023];
          const int32_t sw = (s1 + s2) >> 6;
          const int32_t hf = hd + ((hd * sw) >> 12);
          const int32_t s3 = SIN[(((-us * K1Y[id] + as * K2X[id]) >> 8) + P2[id] + 300) & 1023];
          const int32_t hb = hd + ((hd * (s3 >> 5)) >> 12);
          int32_t cf = (hf * CT[ri]) >> 11;
          int32_t cb = (hb * CT[ri]) >> 11;
          if (cf > 255) cf = 255;
          if (cb > 255) cb = 255;
          if (cf < 0) cf = 0;
          if (cb < 0) cb = 0;
          int iu = (us + 256) >> 3;
          int iv = (vs + 256) >> 3;
          if (iu > 63) iu = 63;
          if (iv > 63) iv = 63;
          if (iu < 0) iu = 0;
          if (iv < 0) iv = 0;
          const int ef = EF[iv * 64 + iu];
          const int eb = EB[iv * 64 + iu];
          Rr += (COLR[cf] * ef + COLR[cb] * eb) >> 8;
          G += (COLG[cf] * ef + COLG[cb] * eb) >> 8;
          B += (COLB[cf] * ef + COLB[cb] * eb) >> 8;
          if (rim) {
            Rr += 120;
            G += 120;
            B += 130;
          }
          const int id2 = ID2[px];
          if (id < MB && id2 < MB && ps[id * MB + id2] == 2) {
            const int32_t p2 = powerAt(id2, x, y);
            if (p2 <= 0) {
              const int32_t ddx = (bx[id2] - bx[id]) >> 8;
              const int32_t ddy = (by[id2] - by[id]) >> 8;
              const int32_t dd = isqrt((int64_t)ddx * ddx + (int64_t)ddy * ddy) + 1;
              const int32_t del = ((p2 - PB[px]) * 8) / dd;
              if (del < 16) {
                const int32_t wv = 16 - del;
                const int32_t hw = ((bh[id] + bh[id2]) >> 6) * 3;
                const int32_t ci = (hw >> 3) > 255 ? 255 : hw >> 3;
                Rr += (COLR[ci] * wv * 12) >> 8;
                G += (COLG[ci] * wv * 12) >> 8;
                B += (COLB[ci] * wv * 12) >> 8;
              }
            }
          }
        }
        PB[px] = 32767;
        IDB[px] = NONE;
        ID2[px] = NONE;
        o[0] = (uint8_t)(Rr > 255 ? 255 : Rr);
        o[1] = (uint8_t)(G > 255 ? 255 : G);
        o[2] = (uint8_t)(B > 255 ? 255 : B);
      }
    }
  }
  const int32_t lx4 = lx >> 8;
  const int32_t ly4 = ly >> 8;
  const int32_t R4 = R >> 4;
  const int32_t sp = R4 > 40 ? R4 : 40;
  soft(lx4 - sp, ly4, lx4 - (sp >> 1) - 40, -32, 140, 92, 52);
  soft(lx4 + sp, ly4, lx4 + (sp >> 1) + 40, -32, 140, 92, 52);
  for (int a = 0; a < 64; a++) {
    const int32_t c = SIN[(a * 16 + 256) & 1023];
    const int32_t s = SIN[(a * 16) & 1023];
    const int32_t x = lx4 + ((c * sp) >> 14);
    const int32_t y = ly4 + ((s * ((sp * 5) >> 4)) >> 14) + (sp > 48 ? 0 : 6);
    dot(x, y, 240, 208, 160);
  }
  for (int s = 0; s < MS; s++) {
    if (sl[s] <= 0) continue;
    const int v = sl[s] > 255 ? 255 : sl[s];
    dot(sx[s] >> 8, sy[s] >> 8, (v * 3) >> 1, (v * 3) >> 1, v * 2);
  }
  const uint8_t* p = FB;
  for (int y = 0; y < FRAME_H; y++)
    for (int x = 0; x < FRAME_W; x++, p += 3) PFCanvas::setPixel(x, y, p[0], p[1], p[2]);
  PFCanvas::present();
}
}  // namespace BubbleWand
