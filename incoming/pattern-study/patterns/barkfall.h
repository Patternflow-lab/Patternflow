// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Barkfall
// Author:  patternflow-lab
// Lineage: exfoliating bark (Platanus, Eucalyptus deglupta, Arbutus), where the cork of a growing trunk splits into plates that the tree drops, each newly bared patch of inner bark then ageing through its own run of colours; original code, pattern round 498
// Twin:    incoming/pattern-study/patterns/barkfall.js (the JavaScript is the source of truth)
//
// The device's copy of Barkfall, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
//
// Cost. Everything is integers, so this copy and the JavaScript draw the same
// LEDs. A step, 60 a second, moves the wind, lays a new piece now and then
// over the oldest of a few LEDs it tries, and sweeps the front of each of up
// to ten rolling pieces across the box of what is still to peel, which
// shrinks as the front passes. The plate edges are worked out again only
// over the strip the front bared and two LEDs round it, four reads an LED or
// six where Curl lifts the rims; a turn of Curl works them out over the whole
// panel once. The step then swings up to 24 tatters and drops up to 64 chips.
// A frame gives each LED of bark its colour from a ramp of age, its grain and
// the light through the leaves, read from a quarter-size grid one row at a
// time, darkens the cracks and draws the rolling lips, then draws the tatters
// as three short tubes each with a shadow and splats the chips over four LEDs.
// setup() builds the sine, the noise and the trunks, 17.9 KB of statics with
// the pieces, tatters and chips, and allocates the noise, the trunks'
// shading, grain and background, each LED's age, tone, brightness and piece,
// and the frame, 152 KB in all, once. Before the first frame the tree has
// shed for two and a half minutes of history and runs twenty seconds more.
// No libm call runs, and nothing is allocated after setup().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace Barkfall {
const char* NAME = "Barkfall";
const char* const KNOB_LABELS[4] = {"Tree", "Plates", "Shed", "Curl"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int32_t W = FRAME_W;
constexpr int32_t H = FRAME_H;
constexpr int32_t N = W * H;
constexpr int32_t TICK = 16667;
constexpr int32_t PRESTEPS = 1200;
constexpr int32_t L = 6000;
constexpr int32_t INVL = 2796;
constexpr int32_t TAU_STEPS = 3600;
constexpr int32_t THR = 120;
constexpr int32_t NPEEL = 10;
constexpr int32_t NT = 24;
constexpr int32_t NC = 64;
constexpr int32_t LW = 16;
constexpr int32_t LH = 32;

static const int32_t STOP[8] = {0, 35, 80, 120, 160, 200, 230, 255};
static const int16_t PLANE[24] = {238, 230, 172, 220, 220, 130, 180, 186, 100, 150, 160, 100, 130, 138, 108, 122, 116, 92, 108, 98, 80, 96, 84, 70};
static const int16_t GUM[24] = {176, 224, 92, 96, 190, 84, 62, 156, 132, 86, 112, 170, 128, 88, 150, 158, 74, 84, 196, 126, 70, 142, 110, 86};
static const int16_t MADRONE[24] = {214, 226, 96, 222, 196, 70, 226, 150, 60, 210, 110, 56, 188, 76, 52, 150, 58, 48, 120, 56, 46, 104, 60, 50};
static const int32_t INNER[3] = {236, 226, 196};
static const int32_t DEAD[3] = {150, 118, 84};

static const int32_t SIZE[11] = {3328, 3072, 2816, 2509, 2202, 1894, 1638, 1382, 1152, 947, 768};
static const int32_t RXF[11] = {294, 280, 266, 250, 230, 205, 180, 160, 140, 122, 108};
static const int32_t RYF[11] = {243, 260, 290, 330, 370, 410, 500, 620, 780, 920, 1075};
static const int32_t SPREAD[11] = {2048, 1700, 1400, 1100, 850, 700, 520, 380, 260, 170, 120};
static const int32_t LENF[11] = {110, 115, 120, 130, 140, 150, 165, 180, 195, 205, 210};
static const int32_t SHEDM[11] = {64, 84, 111, 147, 194, 256, 338, 446, 588, 776, 1024};
static const int32_t HANG[11] = {0, 0, 20, 60, 120, 200, 400, 800, 1600, 3200, 5400};
static const int32_t SHADE[11] = {226, 216, 206, 196, 186, 176, 160, 146, 134, 122, 112};
static const int32_t LIFT[11] = {262, 270, 280, 290, 300, 310, 330, 352, 374, 396, 420};
static const int32_t WIDE[11] = {0, 0, 0, 0, 0, 0, 80, 150, 210, 256, 256};
static const int32_t TLEN[11] = {200, 205, 210, 220, 235, 256, 280, 305, 330, 355, 384};
static const int32_t TPROB[11] = {0, 0, 40, 100, 160, 200, 230, 250, 256, 256, 256};

static int16_t SIN[4096];
static int16_t RAMP[256 * 3];
static int32_t LF[LW * LH];
static int32_t LR[LW];
static uint8_t XA[W];
static int16_t XW[W];
static uint8_t YA[H];
static int16_t YW[H];
static int32_t AREA = 0;

static uint8_t* NZ = nullptr;
static uint8_t* TID = nullptr;  // 0 leaves, 1 the near trunk, 2 and 3 the trunks behind
static uint8_t* SH = nullptr;
static uint8_t* FIB = nullptr;
static uint8_t* BGC = nullptr;
static int32_t* BIRTH = nullptr;
static uint8_t* TONE = nullptr;
static uint16_t* MUL = nullptr;
static uint8_t* PQ = nullptr;   // where a piece's front reaches this LED, 0 when no piece lies on it
static uint8_t* PSL = nullptr;  // which piece, and 128 on its rim
static uint8_t* FB = nullptr;

static uint32_t seed = 1;
static bool inited = false;
static int32_t tacc = 0;
static int32_t now = 0;
static int32_t k1V = 0, k2V = 4096, k3V = 0, k4V = 245;
static float treeK = 0.0f, platesK = 2.0f, shedK = 0.0f, curlK = 0.06f;
static int32_t rk1 = -99999;
static int32_t ek4 = -99999;
static int32_t acc = 0, inc = 0;
static int32_t wa = 0, wb = 0, wc = 0, wind = 0;
static int32_t gust = 0, gustT = 0, gustS = 0, gustL = 0, bigT = 0;
static int32_t lx = 0, ly = 0;
static int32_t dx0 = W, dy0 = H, dx1 = -1, dy1 = -1;

static int32_t pa[NPEEL], pt[NPEEL], pP[NPEEL], pv[NPEEL], pb[NPEEL], pc[NPEEL];
static int32_t px0[NPEEL], py0[NPEEL], px1[NPEEL], py1[NPEEL];
static int32_t sx0[NPEEL], sy0[NPEEL], sx1[NPEEL], sy1[NPEEL];
static int32_t ptone[NPEEL], pold[NPEEL], pax[NPEEL], pay[NPEEL], plen[NPEEL], pwid[NPEEL];

static int32_t ta[NT], tx[NT], ty[NT], tvx[NT], tvy[NT], tl[NT], tw[NT], tang[NT], tav[NT], tcol[NT], tlife[NT];

static int32_t ca[NC], cx[NC], cy[NC], cvx[NC], cvy[NC], cph[NC], cpv[NC], ccol[NC];

static bool ready() { return NZ && TID && SH && FIB && BGC && BIRTH && TONE && MUL && PQ && PSL && FB; }

static inline uint32_t rnd32() { return esp_random(); }
static inline uint32_t nextR() {
  uint32_t s = seed;
  s ^= s << 13;
  s ^= s >> 17;
  s ^= s << 5;
  seed = s;
  return s;
}
static inline int32_t rndInt(int32_t m) { return (int32_t)(((nextR() >> 16) * (uint32_t)m) >> 16); }
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t sinA(int32_t a) { return SIN[(a >> 8) & 4095]; }

static int32_t isqrt(int32_t v) {
  int32_t r = 0;
  int32_t bit = 1 << 30;
  while (bit > v) bit >>= 2;
  while (bit) {
    if (v >= r + bit) {
      v -= r + bit;
      r = (r >> 1) + bit;
    } else {
      r >>= 1;
    }
    bit >>= 2;
  }
  return r;
}

static inline uint32_t hsh(int32_t x, int32_t y) {
  uint32_t h = (uint32_t)x * 374761393u + (uint32_t)y * 668265263u;
  h = (h ^ (h >> 13)) * 1274126177u;
  return h ^ (h >> 16);
}
static inline int32_t smooth(int32_t f) { return (f * f * (768 - 2 * f)) >> 16; }

static void readKnobs() {
  k1V = imax(-4096, imin(4096, PFMath::ifloor(treeK * 4096.0f)));
  k2V = imax(0, imin(8192, PFMath::ifloor(platesK * 2048.0f)));
  k3V = imax(-4096, imin(4096, PFMath::ifloor(shedK * 4096.0f)));
  k4V = imax(-4096, imin(4096, PFMath::ifloor(curlK * 4096.0f)));
}

static int32_t lerpK(const int32_t* tab, int32_t k) {
  const int32_t q = (k + 4096) * 10;
  const int32_t i = q >> 13;
  const int32_t f = q & 8191;
  if (i >= 10) return tab[10];
  return tab[i] + (((tab[i + 1] - tab[i]) * f) >> 13);
}

static void rebuildRamp() {
  if (rk1 == k1V) return;
  rk1 = k1V;
  const int32_t k = k1V;
  const int16_t* lo = k < 0 ? PLANE : GUM;
  const int16_t* hi = k < 0 ? GUM : MADRONE;
  const int32_t f = k < 0 ? (k + 4096) >> 4 : k >> 4;
  int32_t s = 0;
  for (int32_t i = 0; i < 256; i++) {
    while (s < 6 && i > STOP[s + 1]) s++;
    const int32_t g = ((i - STOP[s]) * 256) / (STOP[s + 1] - STOP[s]);
    for (int32_t c = 0; c < 3; c++) {
      const int32_t a = lo[s * 3 + c] + (((hi[s * 3 + c] - lo[s * 3 + c]) * f) >> 8);
      const int32_t b = lo[s * 3 + 3 + c] + (((hi[s * 3 + 3 + c] - lo[s * 3 + 3 + c]) * f) >> 8);
      RAMP[i * 3 + c] = (int16_t)(a + (((b - a) * g) >> 8));
    }
  }
}

static void setRate() {
  const int32_t s = lerpK(SIZE, k2V - 4096);
  const int32_t rx = (s * lerpK(RXF, k1V)) >> 8;
  const int32_t ry = (s * lerpK(RYF, k1V)) >> 8;
  const int32_t area = (804 * ((rx * ry) >> 8)) >> 8;
  const int32_t num = AREA * lerpK(SHEDM, k3V);
  const int32_t q = (int32_t)(((int64_t)num * 256) / area);
  inc = (q * 256) / TAU_STEPS;
}

// -------- pieces --------

static int32_t oldestSpot(int32_t tries) {
  int32_t best = -1;
  int32_t bb = 0;
  for (int32_t k = 0; k < tries; k++) {
    int32_t i = -1;
    for (int32_t a = 0; a < 8 && i < 0; a++) {
      const int32_t j = rndInt(N);
      if (TID[j]) i = j;
    }
    if (i < 0) continue;
    if (best < 0 || BIRTH[i] < bb) {
      best = i;
      bb = BIRTH[i];
    }
  }
  return best;
}

static void dirty(int32_t x0, int32_t y0, int32_t x1, int32_t y1) {
  if (x0 < dx0) dx0 = x0;
  if (y0 < dy0) dy0 = y0;
  if (x1 > dx1) dx1 = x1;
  if (y1 > dy1) dy1 = y1;
}

// lays a piece over the bark round LED c; with slot < 0 it is bared at once at time bt
static int32_t lay(int32_t c, int32_t slot, int32_t bt, int32_t big) {
  const int32_t cX = (c % W) * 256 + 128;
  const int32_t cY = (c / W) * 256 + 128;
  const int32_t tid = TID[c];
  int32_t s = (lerpK(SIZE, k2V - 4096) * (180 + rndInt(152))) >> 8;
  if (big) s = (s * 512) >> 8;
  const int32_t rx = imax(300, (s * lerpK(RXF, k1V)) >> 8);
  const int32_t ry = imax(300, (s * lerpK(RYF, k1V)) >> 8);
  const int32_t rx2 = (rx * rx) >> 8;
  const int32_t ry2 = (ry * ry) >> 8;
  const int32_t spread = lerpK(SPREAD, k1V);
  const int32_t a = (rndInt(2 * spread + 1) - spread) & 4095;
  const int32_t dx = SIN[a] >> 6;
  const int32_t dy = -(SIN[(a + 1024) & 4095] >> 6);
  const int32_t ux = (rx * dx) >> 8;
  const int32_t uy = (ry * dy) >> 8;
  int32_t ext = isqrt(ux * ux + uy * uy);
  ext = (ext * 296) >> 8;
  if (ext < 256) ext = 256;
  const int32_t ox = rndInt(64);
  const int32_t oy = rndInt(128);
  const int32_t tone = rndInt(256);
  const int32_t bx = (rx * 3) >> 1;
  const int32_t by = (ry * 3) >> 1;
  const int32_t x0 = imax(0, (cX - bx) >> 8);
  const int32_t x1 = imin(W - 1, (cX + bx) >> 8);
  const int32_t y0 = imax(0, (cY - by) >> 8);
  const int32_t y1 = imin(H - 1, (cY + by) >> 8);
  const int32_t rim = imin(200, (512 * 256) / imin(rx, ry));
  int32_t n = 0;
  int32_t mx0 = W;
  int32_t my0 = H;
  int32_t mx1 = -1;
  int32_t my1 = -1;
  for (int32_t y = y0; y <= y1; y++)
    for (int32_t x = x0; x <= x1; x++) {
      const int32_t i = y * W + x;
      if (TID[i] != tid || PQ[i]) continue;
      const int32_t ex = x * 256 + 128 - cX;
      const int32_t ey = y * 256 + 128 - cY;
      int32_t q = (((ex * ex) >> 8) * 256) / rx2 + (((ey * ey) >> 8) * 256) / ry2;
      q += ((NZ[((y + oy) & 127) * W + ((x + ox) & 63)] - 128) * 110) >> 7;
      if (q >= 256) continue;
      n++;
      if (x < mx0) mx0 = x;
      if (x > mx1) mx1 = x;
      if (y < my0) my0 = y;
      if (y > my1) my1 = y;
      if (slot < 0) {
        BIRTH[i] = bt;
        TONE[i] = (uint8_t)tone;
        continue;
      }
      int32_t p = 128 + ((((ex * dx + ey * dy) >> 8) * 127) / ext);
      if (p < 1) p = 1;
      if (p > 255) p = 255;
      PQ[i] = (uint8_t)p;
      PSL[i] = (uint8_t)(slot | (q >= 256 - rim ? 128 : 0));
    }
  if (slot < 0) {
    if (n) dirty(mx0, my0, mx1, my1);
    return n;
  }
  const int32_t extL = ext >> 8;
  pa[slot] = 1;
  pt[slot] = 0;
  pP[slot] = 0;
  pc[slot] = 30 + rndInt(30);
  pv[slot] = 65536 / (40 + extL * 6);
  pb[slot] = imin(16000, (2 * 127 * 256) / imax(1, extL));
  px0[slot] = sx0[slot] = mx0;
  py0[slot] = sy0[slot] = my0;
  px1[slot] = sx1[slot] = mx1;
  py1[slot] = sy1[slot] = my1;
  ptone[slot] = tone;
  const int32_t age = now - BIRTH[c];
  pold[slot] = age >= L ? 255 : (age * INVL) >> 16;
  pax[slot] = cX + ((dx * ext) >> 8);
  pay[slot] = cY + ((dy * ext) >> 8);
  plen[slot] = ((2 * ext) >> 8) * lerpK(LENF, k1V);
  int32_t w = (imin(rx, ry) * 80) >> 8;
  if (w < 300) w = 300;
  if (w > 680) w = 680;
  pwid[slot] = w;
  if (n == 0) pa[slot] = 0;
  return n;
}

// the plate edges and each LED's fixed brightness, over a box that changed and two LEDs round it
static void settleBox(int32_t bx0, int32_t by0, int32_t bx1, int32_t by1) {
  const int32_t x0 = imax(0, bx0 - 2);
  const int32_t y0 = imax(0, by0 - 2);
  const int32_t x1 = imin(W - 1, bx1 + 2);
  const int32_t y1 = imin(H - 1, by1 + 2);
  const int32_t shade = lerpK(SHADE, k4V);
  const int32_t lift = lerpK(LIFT, k4V);
  const int32_t wide = lerpK(WIDE, k4V);
  for (int32_t y = y0; y <= y1; y++)
    for (int32_t x = x0; x <= x1; x++) {
      const int32_t i = y * W + x;
      const int32_t t = TID[i];
      if (!t) continue;
      const int32_t b = BIRTH[i];
      int32_t e = 256;
      int32_t lo = 0;
      int32_t hi = 0;
      if (x > 0 && TID[i - 1] == t) {
        const int32_t d = BIRTH[i - 1] - b;
        if (d < -THR) lo = 1;
        else if (d > THR) hi = 1;
      }
      if (y > 0 && TID[i - W] == t) {
        const int32_t d = BIRTH[i - W] - b;
        if (d < -THR) lo = 1;
        else if (d > THR) hi = 1;
      }
      if (lo) {
        e = shade;
      } else if (hi) {
        e = lift;
      } else if (wide) {
        if (x > 1 && TID[i - 2] == t) {
          const int32_t d = BIRTH[i - 2] - b;
          if (d < -THR) lo = 1;
          else if (d > THR) hi = 1;
        }
        if (y > 1 && TID[i - 2 * W] == t) {
          const int32_t d = BIRTH[i - 2 * W] - b;
          if (d < -THR) lo = 1;
          else if (d > THR) hi = 1;
        }
        if (lo) e = 256 - (((256 - shade) * wide) >> 9);
        else if (hi) e = 256 + (((lift - 256) * wide) >> 9);
      }
      MUL[i] = (uint16_t)((((SH[i] * e) >> 8) * (232 + (TONE[i] >> 3))) >> 8);
    }
}

static void settle() {
  if (dx1 < 0) return;
  settleBox(dx0, dy0, dx1, dy1);
  dx0 = W;
  dy0 = H;
  dx1 = -1;
  dy1 = -1;
}

static void spawnTatter(int32_t s) {
  int32_t j = -1;
  for (int32_t k = 0; k < NT; k++)
    if (!ta[k]) {
      j = k;
      break;
    }
  if (j < 0) {
    int32_t lo = 1 << 30;
    for (int32_t k = 0; k < NT; k++)
      if (ta[k] == 1 && tlife[k] < lo) {
        lo = tlife[k];
        j = k;
      }
    if (j < 0) return;
  }
  ta[j] = 1;
  tx[j] = pax[s];
  ty[j] = pay[s];
  tvx[j] = 0;
  tvy[j] = 0;
  tl[j] = imax(512, (plen[s] * lerpK(TLEN, k4V)) >> 8);
  tw[j] = pwid[s];
  tang[j] = rndInt(4000) - 2000;
  tav[j] = 0;
  tcol[j] = pold[s];
  tlife[j] = (lerpK(HANG, k4V) * (192 + rndInt(128))) >> 8;
}

static void spawnChips(int32_t s) {
  const int32_t n = 2 + imin(4, (plen[s] >> 8) >> 2);
  for (int32_t k = 0; k < n; k++) {
    int32_t j = -1;
    for (int32_t m = 0; m < NC; m++)
      if (!ca[m]) {
        j = m;
        break;
      }
    if (j < 0) return;
    const int32_t x0 = px0[s] * 256;
    const int32_t y0 = py0[s] * 256;
    ca[j] = 1;
    cx[j] = x0 + rndInt((px1[s] - px0[s] + 1) * 256);
    cy[j] = y0 + rndInt((py1[s] - py0[s] + 1) * 256);
    cvx[j] = rndInt(120) - 60;
    cvy[j] = -rndInt(60);
    cph[j] = rndInt(4096);
    cpv[j] = 70 + rndInt(140);
    ccol[j] = pold[s];
  }
}

static void step() {
  now++;
  // wind: two slow swells and a flutter, and now and then a gust
  wa = (wa + 760) & 1048575;
  wb = (wb + 286) & 1048575;
  wc = (wc + 2394) & 1048575;
  if (gustS == 0) {
    if (--gustT <= 0) {
      gustS = 1;
      gustL = 360 + rndInt(360);
    }
  } else {
    gustS++;
    const int32_t g = gustS;
    const int32_t l = gustL;
    gust = g < 120 ? (g * 256) / 120 : g < l - 180 ? 256 : g < l ? ((l - g) * 256) / 180 : 0;
    if (g >= l) {
      gustS = 0;
      gust = 0;
      gustT = 3000 + rndInt(5400);
    }
  }
  wind = ((sinA(wa) * 60 + sinA(wb) * 90 + sinA(wc) * 20) >> 14) + ((gust * (140 + (sinA(wc * 3) >> 8))) >> 8);
  lx = (lx + 6 + (wind >> 5)) & 16383;
  ly = (ly + 3) & 32767;

  // shedding
  int32_t in = inc;
  if (gust) in += (in * gust) >> 7;
  acc += in;
  while (acc >= 65536) {
    acc -= 65536;
    int32_t slot = -1;
    for (int32_t k = 0; k < NPEEL; k++)
      if (!pa[k]) {
        slot = k;
        break;
      }
    if (slot < 0) break;
    const int32_t c = oldestSpot(3);
    if (c >= 0 && !PQ[c]) lay(c, slot, 0, 0);
  }
  if (--bigT <= 0) {
    bigT = 7200 + rndInt(7200);
    for (int32_t k = 0; k < NPEEL; k++)
      if (!pa[k]) {
        const int32_t c = oldestSpot(4);
        if (c >= 0 && TID[c] == 1 && !PQ[c]) lay(c, k, 0, 1);
        break;
      }
  }

  // the pieces crack, then roll
  for (int32_t s = 0; s < NPEEL; s++) {
    if (!pa[s]) continue;
    if (pa[s] == 1) {
      if (++pt[s] >= pc[s]) pa[s] = 2;
      continue;
    }
    pP[s] += pv[s];
    const int32_t P = pP[s];
    const bool done = P >= 65536 + pb[s];
    int32_t cx0 = W, cy0 = H, cx1 = -1, cy1 = -1;
    int32_t rx0 = W, ry0 = H, rx1 = -1, ry1 = -1;
    for (int32_t y = sy0[s]; y <= sy1[s]; y++)
      for (int32_t x = sx0[s]; x <= sx1[s]; x++) {
        const int32_t i = y * W + x;
        const int32_t q = PQ[i];
        if (!q || (PSL[i] & 127) != s) continue;
        if (done || q * 256 <= P) {
          BIRTH[i] = now;
          TONE[i] = (uint8_t)ptone[s];
          PQ[i] = 0;
          PSL[i] = 0;
          if (x < cx0) cx0 = x;
          if (x > cx1) cx1 = x;
          if (y < cy0) cy0 = y;
          if (y > cy1) cy1 = y;
        } else {
          if (x < rx0) rx0 = x;
          if (x > rx1) rx1 = x;
          if (y < ry0) ry0 = y;
          if (y > ry1) ry1 = y;
        }
      }
    sx0[s] = rx0;
    sy0[s] = ry0;
    sx1[s] = rx1;
    sy1[s] = ry1;
    if (cx1 >= 0) settleBox(cx0, cy0, cx1, cy1);
    if (done) {
      pa[s] = 0;
      if (rndInt(256) < lerpK(TPROB, k4V)) spawnTatter(s);
      else spawnChips(s);
    }
  }

  // tatters swing on their tops, and let go
  const int32_t hang = lerpK(HANG, k4V);
  for (int32_t j = 0; j < NT; j++) {
    if (!ta[j]) continue;
    if (ta[j] == 1) {
      tlife[j] -= 1 + (gust >> 5);
      if (tlife[j] > hang + 400) tlife[j] = hang + 400;
      const int32_t len = tl[j] >> 8;
      const int32_t push = (wind * 96) / (8 + len);
      tav[j] += ((-tang[j] * 3) >> 8) - (tav[j] >> 5) + (push >> 4);
      tang[j] += tav[j];
      if (tang[j] > 9000) tang[j] = 9000;
      if (tang[j] < -9000) tang[j] = -9000;
      if (tlife[j] <= 0) {
        ta[j] = 2;
        tvx[j] = wind >> 2;
        tvy[j] = 0;
      }
    } else {
      tvy[j] += 6;
      tvy[j] -= tvy[j] >> 5;
      tvx[j] += ((wind >> 3) - tvx[j]) >> 4;
      tx[j] += tvx[j];
      ty[j] += tvy[j];
      tav[j] += (tvx[j] >> 2) - (tav[j] >> 6);
      tang[j] += tav[j];
      if (ty[j] > (H + 24) * 256 || tx[j] < -24 * 256 || tx[j] > (W + 24) * 256) ta[j] = 0;
    }
  }
  // chips tumble down
  for (int32_t j = 0; j < NC; j++) {
    if (!ca[j]) continue;
    cvy[j] += 5;
    cvy[j] -= cvy[j] >> 4;
    cvx[j] += ((wind >> 2) - cvx[j]) >> 4;
    cx[j] += cvx[j];
    cy[j] += cvy[j];
    cph[j] = (cph[j] + cpv[j]) & 4095;
    if (cy[j] > (H + 4) * 256 || cx[j] < -1024 || cx[j] > (W + 4) * 256) ca[j] = 0;
  }
}

static void begin() {
  seed = rnd32() | 1u;
  gustT = 1500 + rndInt(3000);
  bigT = 2400 + rndInt(4800);
  wa = rndInt(65536) << 4;
  wb = rndInt(65536) << 4;
  for (int32_t i = 0; i < N; i++) {
    BIRTH[i] = -2 * L;
    TONE[i] = (uint8_t)rndInt(256);
  }
  // a history: pieces bared over the last two and a half minutes, oldest first
  const int32_t s = lerpK(SIZE, k2V - 4096);
  const int32_t area = imax(1, (804 * ((((s * lerpK(RXF, k1V)) >> 8) * ((s * lerpK(RYF, k1V)) >> 8)) >> 8)) >> 16);
  int32_t n = (AREA * 3) / area;
  if (n > 900) n = 900;
  const int32_t span = (L * 3) >> 1;
  for (int32_t k = 0; k < n; k++) {
    const int32_t c = oldestSpot(2);
    if (c >= 0) lay(c, -1, -span + (k * span) / n, 0);
  }
  dx0 = 0;
  dy0 = 0;
  dx1 = W - 1;
  dy1 = H - 1;
  settle();
  ek4 = k4V;
  for (int32_t k = 0; k < PRESTEPS; k++) step();
}

template <typename T>
static T* grabMem(int32_t count) {
  return (T*)PFMem::alloc(count * (int32_t)sizeof(T));
}

void setup() {
  {
    const int64_t Q24 = 16777216;
    for (int i = 0; i <= 1024; i++) {
      const int64_t x = ((int64_t)i * 26353590) / 1024;
      const int64_t x2 = (x * x) / Q24;
      int64_t tt = Q24 - x2 / 72;
      tt = Q24 - ((x2 * tt) / Q24) / 42;
      tt = Q24 - ((x2 * tt) / Q24) / 20;
      tt = Q24 - ((x2 * tt) / Q24) / 6;
      SIN[i] = (int16_t)((((x * tt) / Q24) + 512) / 1024);
    }
    for (int j = 1; j <= 1024; j++) SIN[1024 + j] = SIN[1024 - j];
    for (int j = 1; j < 2048; j++) SIN[2048 + j] = (int16_t)(-SIN[j]);
  }
  for (int32_t x = 0; x < W; x++) {
    const int32_t fx = x * 64 + 32 - 128;
    XA[x] = (uint8_t)(fx < 0 ? 0 : imin(LW - 2, fx >> 8));
    XW[x] = (int16_t)(fx < 0 ? 0 : (fx >> 8) >= LW - 1 ? 256 : fx & 255);
  }
  for (int32_t y = 0; y < H; y++) {
    const int32_t fy = y * 64 + 32 - 128;
    YA[y] = (uint8_t)(fy < 0 ? 0 : imin(LH - 2, fy >> 8));
    YW[y] = (int16_t)(fy < 0 ? 0 : (fy >> 8) >= LH - 1 ? 256 : fy & 255);
  }
  if (!NZ) NZ = grabMem<uint8_t>(N);
  if (!TID) TID = grabMem<uint8_t>(N);
  if (!SH) SH = grabMem<uint8_t>(N);
  if (!FIB) FIB = grabMem<uint8_t>(N);
  if (!BGC) BGC = grabMem<uint8_t>(N * 3);
  if (!BIRTH) BIRTH = grabMem<int32_t>(N);
  if (!TONE) TONE = grabMem<uint8_t>(N);
  if (!MUL) MUL = grabMem<uint16_t>(N);
  if (!PQ) PQ = grabMem<uint8_t>(N);
  if (!PSL) PSL = grabMem<uint8_t>(N);
  if (!FB) FB = grabMem<uint8_t>(N * 3);
  if (ready()) {
    // a smooth noise that wraps at 64 x 128, two octaves
    for (int32_t y = 0; y < H; y++)
      for (int32_t x = 0; x < W; x++) {
        int32_t v = 0;
        for (int32_t o = 0; o < 2; o++) {
          const int32_t c = o == 0 ? 8 : 4;
          const int32_t cw = W / c;
          const int32_t ch = H / c;
          const int32_t gx = x / c;
          const int32_t gy = y / c;
          const int32_t fx = smooth(((x - gx * c) * 256 + 128) / c);
          const int32_t fy = smooth(((y - gy * c) * 256 + 128) / c);
          const int32_t a = (int32_t)(hsh(gx + o * 101, gy + o * 211) & 255);
          const int32_t b = (int32_t)(hsh(((gx + 1) % cw) + o * 101, gy + o * 211) & 255);
          const int32_t cc = (int32_t)(hsh(gx + o * 101, ((gy + 1) % ch) + o * 211) & 255);
          const int32_t d = (int32_t)(hsh(((gx + 1) % cw) + o * 101, ((gy + 1) % ch) + o * 211) & 255);
          const int32_t top = a + (((b - a) * fx) >> 8);
          const int32_t bot = cc + (((d - cc) * fx) >> 8);
          v += (top + (((bot - top) * fy) >> 8)) * (o == 0 ? 2 : 1);
        }
        v = (v / 3 - 128) * 2 + 128;
        NZ[y * W + x] = (uint8_t)(v < 0 ? 0 : v > 255 ? 255 : v);
      }
    // the trunks: which one an LED shows, how it is lit, the grain of its bark
    AREA = 0;
    for (int32_t y = 0; y < H; y++) {
      const int32_t cxs[3] = {
          29 * 256 + ((SIN[(y * 20 + 700) & 4095] * 768) >> 14),
          59 * 256 + 64 + ((SIN[(y * 13 + 1900) & 4095] * 256) >> 14),
          2 * 256 + ((SIN[(y * 17 + 300) & 4095] * 192) >> 14),
      };
      const int32_t rs[3] = {19 * 256 + y * 3, 5 * 256 + 128, 3 * 256 + 192};
      for (int32_t x = 0; x < W; x++) {
        const int32_t i = y * W + x;
        const int32_t X8 = x * 256 + 128;
        int32_t t = 0;
        int32_t u = 0;
        for (int32_t k = 0; k < 3; k++) {
          const int32_t d = X8 - cxs[k];
          if (d > -rs[k] && d < rs[k]) {
            t = k + 1;
            u = (d * 256) / rs[k];
            break;
          }
        }
        TID[i] = (uint8_t)t;
        if (t) {
          AREA++;
          const int32_t nz = isqrt(65536 - u * u);
          int32_t dot = (-128 * u + 222 * nz) >> 8;
          if (dot < 0) dot = 0;
          int32_t s = 120 + ((dot * 150) >> 8);
          s = (s * (150 + ((nz * 9) >> 4))) >> 8;
          if (t > 1) s = (s * 170) >> 8;
          SH[i] = (uint8_t)(s > 255 ? 255 : s);
          const int32_t cyy = y + (int32_t)(hsh(x, 7) & 63);
          const int32_t g0 = cyy >> 3;
          const int32_t fy = smooth(((cyy & 7) * 256 + 128) >> 3);
          const int32_t a = (int32_t)(hsh(x, g0) & 255);
          const int32_t b = (int32_t)(hsh(x, g0 + 1) & 255);
          int32_t f = 184 + ((((a + (((b - a) * fy) >> 8)) - 128) * 72) >> 8);
          if ((int32_t)(hsh(x >> 1, y * 3 + 11) & 255) < 5) f = (f * 190) >> 8;
          FIB[i] = (uint8_t)(f > 255 ? 255 : f);
          BGC[i * 3] = 0;
          BGC[i * 3 + 1] = 0;
          BGC[i * 3 + 2] = 0;
        } else {
          SH[i] = 0;
          FIB[i] = 0;
          const int32_t n = NZ[(((y >> 1) + 40) & 127) * W + (((x >> 1) + 23) & 63)];
          const int32_t sky = 130 - ((y * 5) >> 3);
          int32_t v = sky + (((n - 128) * 40) >> 8);
          if (v < 24) v = 24;
          BGC[i * 3] = (uint8_t)((v * 150) >> 8);
          BGC[i * 3 + 1] = (uint8_t)((v * 190) >> 8);
          BGC[i * 3 + 2] = (uint8_t)((v * 170) >> 8);
        }
      }
    }
    for (int32_t i = 0; i < N; i++) {
      MUL[i] = 0;
      PQ[i] = 0;
      PSL[i] = 0;
    }
  }
  for (int32_t k = 0; k < NPEEL; k++) pa[k] = 0;
  for (int32_t k = 0; k < NT; k++) ta[k] = 0;
  for (int32_t k = 0; k < NC; k++) ca[k] = 0;
  now = 0;
  rk1 = -99999;
  ek4 = -99999;
  acc = 0;
  inc = 0;
  wa = wb = wc = wind = 0;
  gust = gustT = gustS = gustL = bigT = 0;
  lx = ly = 0;
  dx0 = W;
  dy0 = H;
  dx1 = -1;
  dy1 = -1;
  inited = false;
  tacc = 0;
}

void update(float dtS, const InputFrame& input) {
  PFParams::apply(input, 0, &treeK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &platesK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &shedK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &curlK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!ready()) return;
  readKnobs();
  setRate();
  int32_t us = (int32_t)(dtS * 1000000.0f + 0.5f);
  if (us > 100000) us = 100000;
  if (!inited) {
    inited = true;
    begin();
  }
  if (ek4 != k4V) {
    ek4 = k4V;
    settleBox(0, 0, W - 1, H - 1);
  }
  tacc += us;
  while (tacc >= TICK) {
    tacc -= TICK;
    step();
  }
}

// -------- drawing --------

static int32_t nzAt(int32_t x8, int32_t y8) {
  const int32_t x = x8 >> 8;
  const int32_t y = y8 >> 8;
  const int32_t fx = x8 & 255;
  const int32_t fy = y8 & 255;
  const int32_t a = NZ[(y & 127) * W + (x & 63)];
  const int32_t b = NZ[(y & 127) * W + ((x + 1) & 63)];
  const int32_t c = NZ[((y + 1) & 127) * W + (x & 63)];
  const int32_t d = NZ[((y + 1) & 127) * W + ((x + 1) & 63)];
  const int32_t t = a + (((b - a) * fx) >> 8);
  const int32_t u = c + (((d - c) * fx) >> 8);
  return t + (((u - t) * fy) >> 8);
}

// one length of a tatter; mode -1 darkens the bark under it as a shadow
static void capsule(int32_t ax, int32_t ay, int32_t ex, int32_t ey, int32_t sx, int32_t cyv, int32_t len,
                    int32_t w, bool end, int32_t mode, int32_t orr, int32_t og, int32_t ob) {
  const int32_t x0 = imax(0, (imin(ax, ex) - w - 256) >> 8);
  const int32_t x1 = imin(W - 1, (imax(ax, ex) + w + 256) >> 8);
  const int32_t y0 = imax(0, (imin(ay, ey) - w - 256) >> 8);
  const int32_t y1 = imin(H - 1, (imax(ay, ey) + w + 256) >> 8);
  const int32_t w2 = (w * w) >> 8;
  if (w2 <= 0) return;
  for (int32_t y = y0; y <= y1; y++)
    for (int32_t x = x0; x <= x1; x++) {
      const int32_t px = x * 256 + 128 - ax;
      const int32_t py = y * 256 + 128 - ay;
      const int32_t along = (px * sx + py * cyv) >> 14;
      if (along < 0 || along > len) continue;
      const int32_t across = (px * cyv - py * sx) >> 14;
      if (across >= w || across <= -w) continue;
      const int32_t a2 = (across * across) >> 8;
      if (a2 >= w2) continue;
      const int32_t o = (y * W + x) * 3;
      if (mode < 0) {
        FB[o] = (uint8_t)((FB[o] * 150) >> 8);
        FB[o + 1] = (uint8_t)((FB[o + 1] * 150) >> 8);
        FB[o + 2] = (uint8_t)((FB[o + 2] * 150) >> 8);
        continue;
      }
      const int32_t f = 256 - (a2 * 256) / w2;
      int32_t k = 90 + ((f * 150) >> 8) + (-across * 60) / w;
      if (k < 40) k = 40;
      int32_t r = orr;
      int32_t g = og;
      int32_t b = ob;
      if (end && along > len - w) {
        r = INNER[0];
        g = INNER[1];
        b = INNER[2];
      }
      r = (r * k) >> 8;
      g = (g * k) >> 8;
      b = (b * k) >> 8;
      FB[o] = (uint8_t)(r > 255 ? 255 : r);
      FB[o + 1] = (uint8_t)(g > 255 ? 255 : g);
      FB[o + 2] = (uint8_t)(b > 255 ? 255 : b);
    }
}

// a rolled piece: a tube hanging from its top in three lengths that bend more toward the
// rolled end, lit from the left, tapering, its end pale; it throws a shadow on the bark first
static void tatter(int32_t j) {
  const bool hanging = ta[j] == 1;
  const int32_t len = tl[j] / 3;
  int32_t ax = tx[j];
  int32_t ay = ty[j];
  int32_t ang = tang[j];
  const int32_t bend = (tl[j] >> 8) * ((j & 1) ? 70 : -70);
  const int32_t c = tcol[j] * 3;
  const int32_t orr = (RAMP[c] + DEAD[0]) >> 1;
  const int32_t og = (RAMP[c + 1] + DEAD[1]) >> 1;
  const int32_t ob = (RAMP[c + 2] + DEAD[2]) >> 1;
  for (int32_t k = 0; k < 3; k++) {
    const int32_t a = (ang >> 4) & 4095;
    const int32_t sx = SIN[a];
    const int32_t cyv = SIN[(a + 1024) & 4095];
    const int32_t ex = ax + ((sx * len) >> 14);
    const int32_t ey = ay + ((cyv * len) >> 14);
    const int32_t w = (tw[j] * (256 - k * 40)) >> 8;
    if (hanging) capsule(ax + 400, ay + 300, ex + 400, ey + 300, sx, cyv, len, w, k == 2, -1, 0, 0, 0);
    capsule(ax, ay, ex, ey, sx, cyv, len, w, k == 2, 1, orr, og, ob);
    ax = ex;
    ay = ey;
    ang += bend;
  }
}

// a chip, spread over four LEDs, flashing its pale side as it turns
static void chip(int32_t j) {
  const int32_t x8 = cx[j] - 128;
  const int32_t y8 = cy[j] - 128;
  const int32_t x0 = x8 >> 8;
  const int32_t y0 = y8 >> 8;
  const int32_t fx = x8 & 255;
  const int32_t fy = y8 & 255;
  const int32_t side = (SIN[cph[j]] + 16384) >> 7;
  const int32_t c = ccol[j] * 3;
  const int32_t dr = (RAMP[c] + DEAD[0]) >> 1;
  const int32_t dg = (RAMP[c + 1] + DEAD[1]) >> 1;
  const int32_t db = (RAMP[c + 2] + DEAD[2]) >> 1;
  const int32_t cr = dr + (((INNER[0] - dr) * side) >> 8);
  const int32_t cg = dg + (((INNER[1] - dg) * side) >> 8);
  const int32_t cb = db + (((INNER[2] - db) * side) >> 8);
  for (int32_t k = 0; k < 4; k++) {
    const int32_t xx = x0 + (k & 1);
    const int32_t yy = y0 + (k >> 1);
    if (xx < 0 || xx >= W || yy < 0 || yy >= H) continue;
    const int32_t wgt = (((k & 1) ? fx : 256 - fx) * ((k >> 1) ? fy : 256 - fy)) >> 8;
    const int32_t o = (yy * W + xx) * 3;
    FB[o] = (uint8_t)(FB[o] + (((cr - FB[o]) * wgt) >> 8));
    FB[o + 1] = (uint8_t)(FB[o + 1] + (((cg - FB[o + 1]) * wgt) >> 8));
    FB[o + 2] = (uint8_t)(FB[o + 2] + (((cb - FB[o + 2]) * wgt) >> 8));
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!ready() || !inited) {
    PFCanvas::present();
    return;
  }
  rebuildRamp();
  // the light through the leaves, drifting with the wind
  for (int32_t cyc = 0; cyc < LH; cyc++)
    for (int32_t cxc = 0; cxc < LW; cxc++) {
      const int32_t n = nzAt(cxc * 1024 + lx, cyc * 1024 + ly);
      LF[cyc * LW + cxc] = 196 + (((n - 128) * 120) >> 8);
    }
  for (int32_t y = 0; y < H; y++) {
    const int32_t ya = YA[y];
    const int32_t yw = YW[y];
    for (int32_t cxc = 0; cxc < LW; cxc++) {
      const int32_t a = LF[ya * LW + cxc];
      LR[cxc] = a + (((LF[(ya + 1) * LW + cxc] - a) * yw) >> 8);
    }
    for (int32_t x = 0; x < W; x++) {
      const int32_t i = y * W + x;
      const int32_t o = i * 3;
      const int32_t t = TID[i];
      if (!t) {
        FB[o] = BGC[o];
        FB[o + 1] = BGC[o + 1];
        FB[o + 2] = BGC[o + 2];
        continue;
      }
      const int32_t age = now - BIRTH[i];
      const int32_t idx = age >= L ? 255 : (age * INVL) >> 16;
      const int32_t la = LR[XA[x]];
      const int32_t lf = la + (((LR[XA[x] + 1] - la) * XW[x]) >> 8);
      const int32_t tex = 256 - (((256 - FIB[i]) * (64 + (idx >> 1) + (idx >> 2))) >> 8);
      int32_t m = (((MUL[i] * tex) >> 8) * lf) >> 8;
      if (age < 24) m = (m * (96 + (age * 160) / 24)) >> 8;
      int32_t r = (RAMP[idx * 3] * m) >> 8;
      int32_t g = (RAMP[idx * 3 + 1] * m) >> 8;
      int32_t b = (RAMP[idx * 3 + 2] * m) >> 8;
      const int32_t q = PQ[i];
      if (q) {
        const int32_t s = PSL[i] & 127;
        const int32_t rim = PSL[i] & 128;
        if (pa[s] == 1) {
          if (rim) {
            const int32_t k = 256 - (pt[s] * 140) / pc[s];
            r = (r * k) >> 8;
            g = (g * k) >> 8;
            b = (b * k) >> 8;
          }
        } else if (pa[s] == 2) {
          const int32_t v = q * 256 - pP[s];
          if (v < pb[s]) {
            const int32_t h = (v * 256) / pb[s];
            const int32_t sh = (SH[i] * (200 + (h >> 2))) >> 8;
            if (h < 150) {
              r = (INNER[0] * sh) >> 8;
              g = (INNER[1] * sh) >> 8;
              b = (INNER[2] * sh) >> 8;
            } else {
              const int32_t c = pold[s] * 3;
              r = (RAMP[c] * sh * 3) >> 9;
              g = (RAMP[c + 1] * sh * 3) >> 9;
              b = (RAMP[c + 2] * sh * 3) >> 9;
            }
          } else if (rim) {
            r = (r * 116) >> 8;
            g = (g * 116) >> 8;
            b = (b * 116) >> 8;
          }
        }
      }
      if (t > 1) {
        r = ((r * 150) >> 8) + 12;
        g = ((g * 150) >> 8) + 20;
        b = ((b * 150) >> 8) + 30;
      }
      FB[o] = (uint8_t)(r > 255 ? 255 : r);
      FB[o + 1] = (uint8_t)(g > 255 ? 255 : g);
      FB[o + 2] = (uint8_t)(b > 255 ? 255 : b);
    }
  }
  for (int32_t j = 0; j < NT; j++)
    if (ta[j]) tatter(j);
  for (int32_t j = 0; j < NC; j++)
    if (ca[j]) chip(j);
  for (int32_t y = 0; y < H; y++)
    for (int32_t x = 0; x < W; x++) {
      const int32_t k = (y * W + x) * 3;
      PFCanvas::setPixel(x, y, FB[k], FB[k + 1], FB[k + 2]);
    }
  PFCanvas::present();
}

}  // namespace Barkfall
