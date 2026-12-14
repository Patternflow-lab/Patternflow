// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Brimful
// Author:  patternflow-lab
// Lineage: the champagne tower, each glass spilling half its overflow to each of the two below it, as in the puzzle of which glass fills first; original code, pattern round 475.
// Twin:    incoming/pattern-study/patterns/brimful.js (the JavaScript is the source of truth)
//
// The device's copy of Brimful, in the form Pattern Lab's C++ export writes: one
// namespace with NAME, KNOB_LABELS, setup(), update() and draw().
//
// Cost. Everything is integers, so this copy and the JavaScript draw the same
// LEDs. A step, 60 a second, moves the pourer and the pour, then walks the
// tower top down once: each glass takes what fell into it, mixes the colour by
// volume (64-bit sums), spills what is over the brim, leaks through its
// pinhole and hands half of both to each glass below, the bottom tier to the
// tray. A frame paints the glow the liquid throws on the wall from a 9 by 17
// grid drawn on a line between, the tray, then each glass row by row from a
// table of its half widths, the stems, and the falling threads. setup() builds
// the sine and allocates the frame (24 KB) once; the first update() sets the
// tower and runs 40 s of pouring. No libm call runs, and nothing is allocated
// after setup().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace Brimful {
const char* NAME = "Brimful";
const char* const KNOB_LABELS[4] = {"Tiers", "Coupe", "Leak", "Aim"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = FRAME_W;
constexpr int H = FRAME_H;
constexpr int32_t TICK = 16667;  // microseconds a step, 60 steps a second
constexpr int32_t PRE = 2400;    // steps run before the first frame, 40 s
constexpr int MAXB = 45;         // glasses at most
constexpr int MAXD = 40;         // rows a bowl can be deep
constexpr int32_t Y0 = 9;        // the rim row of the top glass
constexpr int32_t FLOOR = 123;   // the rim row of the tray the tower stands in
constexpr int GW = 9;
constexpr int GH = 17;
constexpr int32_t NPAL = 7;

float tiersK = 0.0f, coupeK = 2.0f, leakK = 0.0f, aimK = 0.06f;  // where the Lab opens them

static int16_t SIN[4096];
// the bottles, in the order the pourer walks round them
static const int32_t PAL[21] = {
    255, 166, 34,   // amber
    255, 92,  60,   // coral
    255, 60,  132,  // rose
    168, 84,  255,  // violet
    64,  158, 255,  // sky
    40,  226, 150,  // mint
    196, 228, 52,   // lime
};

// every glass: its volume and colour (256ths), what comes in this step, and the spill, leak and pour smoothed
static int32_t VOL[MAXB], CR[MAXB], CG[MAXB], CB[MAXB];
static int32_t INV[MAXB];
static int64_t INR[MAXB], ING[MAXB], INB[MAXB];
static int32_t OVS[MAXB], LKS[MAXB], HIT[MAXB];
static int32_t OV[MAXB], OR[MAXB], OG[MAXB], OB[MAXB];  // the old tower while the tiers change
// the bowl, a row at a time from the rim: half width, 256ths of an LED, and the area of the bottom k rows
static int32_t WB[MAXD];
static int32_t CUM[MAXD + 1];
// the glow the liquid throws on the wall, on a grid of 8 LEDs
static int32_t GLR[GW * GH], GLG[GW * GH], GLB[GW * GH];
static int32_t ROWR[GW], ROWG[GW], ROWB[GW];
static uint8_t* FB = nullptr;  // the frame, three bytes an LED

static uint32_t seed = 1;
static bool inited = false;
static int32_t tacc = 0, t = 0, n = 0, D = 2, P8 = 0, TH8 = 0, CAP = 0, rref = 1;
static int32_t pal = 0, mode = 0, timer = 0, glug = 0, ph1 = 0, ph2 = 0, ph3 = 0;
static int32_t aim = 8192, top8 = 0, head8 = 128 << 8, vtop = 0, vhead = 0, target = 0, rate = 0;
static int64_t tray = 0;
static int32_t tr = 0, tg = 0, tb = 0;
static int32_t k1V = 0, k2V = 4096, k3V = 0, k4V = 245;

static bool ready() { return FB; }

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
static inline int32_t iabs(int32_t a) { return a < 0 ? -a : a; }
// angles are 65536ths of a turn, taken round 2^32 the way the JavaScript's >> takes them
static inline int32_t sinA(uint32_t a) { return SIN[(a >> 4) & 4095]; }

static int64_t isqrt(int64_t v) {
  if (v <= 0) return 0;
  int64_t lo = 0;
  int64_t hi = 1;
  while (hi * hi <= v) hi *= 2;
  while (hi - lo > 1) {
    const int64_t m = (lo + hi) / 2;
    if (m * m <= v) lo = m;
    else hi = m;
  }
  return lo;
}

void setup() {
  {
    // sine in Q14 from a Taylor series in Q24 integers, the same steps as the JavaScript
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
  if (!FB) FB = (uint8_t*)PFMem::alloc(W * H * 3);
  inited = false;
  tacc = 0;
}

static void readKnobs() {
  k1V = imax(-4096, imin(4096, PFMath::ifloor(tiersK * 4096.0f)));
  k2V = imax(0, imin(8192, PFMath::ifloor(coupeK * 2048.0f)));
  k3V = imax(-4096, imin(4096, PFMath::ifloor(leakK * 4096.0f)));
  k4V = imax(-4096, imin(4096, PFMath::ifloor(aimK * 4096.0f)));
}

static inline int32_t tiersOf(int32_t k1) { return 3 + (((k1 + 4096) * 6 + 4096) >> 13); }
static inline int32_t idx(int32_t r, int32_t i) { return ((r * (r + 1)) >> 1) + i; }

// the shape of the glasses for this many tiers and this Coupe
static void shape() {
  P8 = (64 << 8) / n;
  TH8 = ((FLOOR - Y0) << 8) / n;
  const int32_t k2 = k2V;
  // half width at the rim as 4096ths of the pitch, and depth as 4096ths of a tier: flute, bowl, coupe
  int32_t hwf;
  int32_t df;
  if (k2 <= 4096) {
    hwf = 1230 + (((1720 - 1230) * k2) >> 12);
    df = 2540 + (((1720 - 2540) * k2) >> 12);
  } else {
    hwf = 1720 + (((1966 - 1720) * (k2 - 4096)) >> 12);
    df = 1720 + (((980 - 1720) * (k2 - 4096)) >> 12);
  }
  const int32_t hw8 = (P8 * hwf) >> 12;
  int32_t d = (TH8 * df + (1 << 19)) >> 20;
  if (d < 2) d = 2;
  if (d > MAXD) d = MAXD;
  D = d;
  for (int32_t j = 0; j < D; j++) {
    const int32_t u = ((2 * j + 1) << 12) / (2 * D);
    const int32_t u2 = (u * u) >> 12;
    const int32_t u6 = (((u2 * u2) >> 12) * u2) >> 12;
    const int32_t A = (int32_t)isqrt(16777216 - (int64_t)u * u);     // a circle
    const int32_t B = (int32_t)isqrt(16777216 - (int64_t)u6 * 4096);  // a flute's straight sides
    const int32_t C = (A + 4096 - u) >> 1;                            // a saucer
    const int32_t f = k2 <= 4096 ? B + (((A - B) * k2) >> 12) : A + (((C - A) * (k2 - 4096)) >> 12);
    int32_t w = (hw8 * f) >> 12;
    if (w < 96) w = 96;
    WB[j] = w;
  }
  CUM[0] = 0;
  for (int32_t k = 1; k <= D; k++) CUM[k] = CUM[k - 1] + 2 * WB[D - k];
  CAP = CUM[D];
  rref = imax(1, (CAP * 874) >> 16);  // a full pour, a step
}

// a new tower when the tiers change: each glass takes what the glass at the same place in the old one held
static void retier(int32_t nn) {
  const int32_t old = n;
  const int32_t oldCap = CAP;
  for (int b = 0; b < MAXB; b++) {
    OV[b] = VOL[b];
    OR[b] = CR[b];
    OG[b] = CG[b];
    OB[b] = CB[b];
  }
  n = nn;
  shape();
  for (int32_t r = 0; r < n; r++) {
    const int32_t ro = old > 1 ? (r * (old - 1) + ((n - 1) >> 1)) / imax(1, n - 1) : 0;
    for (int32_t i = 0; i <= r; i++) {
      const int32_t io = r > 0 ? (i * ro + (r >> 1)) / r : 0;
      const int32_t s = idx(ro, io);
      const int32_t b = idx(r, i);
      VOL[b] = oldCap > 0 ? (int32_t)(((int64_t)OV[s] * CAP) / oldCap) : 0;
      CR[b] = OR[s];
      CG[b] = OG[s];
      CB[b] = OB[s];
      OVS[b] = 0;
      LKS[b] = 0;
      HIT[b] = 0;
    }
  }
  for (int32_t b = idx(n, 0); b < MAXB; b++) VOL[b] = 0;
}

static void step();

static void begin() {
  seed = rnd32() | 1u;
  t = 0;
  n = 0;
  CAP = 0;
  n = tiersOf(k1V);
  shape();
  for (int b = 0; b < MAXB; b++) {
    VOL[b] = 0;
    CR[b] = 0;
    CG[b] = 0;
    CB[b] = 0;
  }
  pal = rndInt(NPAL);
  mode = 0;  // 0 pouring, 1 between bottles
  timer = 300 + rndInt(300);
  glug = 0;
  ph1 = rndInt(65536);
  ph2 = rndInt(65536);
  ph3 = rndInt(65536);
  aim = 8192;
  top8 = 0;  // where the pour stream starts, and where its head has reached
  head8 = 128 << 8;
  vtop = 0;
  vhead = 0;
  target = 0;  // the glass the pour lands in, -1 the tray
  tray = 0;
  tr = 0;
  tg = 0;
  tb = 0;
}

// the row a glass's surface is in (from the rim) and how much of that row is liquid, 256ths
static void surface(int32_t v, int32_t& row, int32_t& part) {
  int32_t k = 0;
  while (k < D && CUM[k + 1] <= v) k++;
  if (k >= D) {
    row = 0;
    part = 256;
    return;
  }
  const int32_t j = D - 1 - k;
  row = j;
  part = ((v - CUM[k]) * 256) / (2 * WB[j]);
}

static void step() {
  const int32_t nn = tiersOf(k1V);
  if (nn != n) retier(nn);
  t++;
  const uint32_t tu = (uint32_t)t;
  // the pourer
  if (--timer <= 0) {
    if (mode == 0) {
      mode = 1;
      timer = 180 + rndInt(240);
    } else {
      mode = 0;
      timer = 900 + rndInt(900);
      pal = (pal + 1 + rndInt(2) + NPAL) % NPAL;
      ph3 = rndInt(65536);
    }
  }
  if (mode == 0 && glug <= 0 && rndInt(1500) == 0) glug = 24;
  rate = 0;
  if (mode == 0) {
    const int32_t s = (sinA(tu * 37u + (uint32_t)ph1) + sinA(tu * 13u + (uint32_t)ph2)) >> 1;  // Q14
    rate = (rref * (2662 + ((s * 1434) >> 14))) >> 12;
    if (glug > 0) {
      rate = (rate * 5) >> 1;
      glug--;
    }
  }
  // where it lands
  int32_t amp;
  const int32_t a0 = (P8 * 2250) >> 12;
  if (k4V <= 0) amp = (a0 * (k4V + 4096)) >> 12;
  else amp = a0 + ((((30 << 8) - a0) * k4V) >> 12);
  const int32_t wv = (sinA(tu * 11u + (uint32_t)ph3) * 3 + sinA(tu * 29u + (uint32_t)ph1 + (uint32_t)ph3)) >> 2;
  aim = 8192 + ((amp * wv) >> 14);
  target = -1;
  for (int32_t r = 0; r < n && target < 0; r++) {
    const int32_t left = 8192 - (((r + 1) * P8) >> 1);
    if (aim < left) continue;
    const int32_t i = (aim - left) / P8;
    if (i > r) continue;
    const int32_t cx = left + i * P8 + (P8 >> 1);
    if (iabs(aim - cx) < WB[0]) target = idx(r, i);
  }
  // the stream's two ends fall once the pour stops, and its head falls when it starts
  if (rate > 0) {
    top8 = 0;
    vtop = 0;
    if (head8 < (128 << 8)) {
      vhead += 30;
      head8 += vhead;
    }
  } else {
    vtop += 30;
    top8 += vtop;
    if (top8 >= head8) {
      head8 = 0;
      vhead = 0;
    }
  }
  // the liquid, tier by tier
  for (int b = 0; b < MAXB; b++) {
    INV[b] = 0;
    INR[b] = 0;
    ING[b] = 0;
    INB[b] = 0;
  }
  const int64_t pr = PAL[pal * 3] << 8;
  const int64_t pg = PAL[pal * 3 + 1] << 8;
  const int64_t pb = PAL[pal * 3 + 2] << 8;
  int64_t trayIn = 0;
  int64_t trayR = 0;
  int64_t trayG = 0;
  int64_t trayB = 0;
  if (rate > 0) {
    if (target >= 0) {
      INV[target] += rate;
      INR[target] += pr * rate;
      ING[target] += pg * rate;
      INB[target] += pb * rate;
    } else {
      trayIn += rate;
      trayR += pr * rate;
      trayG += pg * rate;
      trayB += pb * rate;
    }
  }
  int32_t lam;
  if (k3V <= 0) lam = (109 * (k3V + 4096)) >> 12;
  else lam = 109 + ((437 * k3V) >> 12);
  for (int32_t r = 0; r < n; r++) {
    for (int32_t i = 0; i <= r; i++) {
      const int32_t b = idx(r, i);
      int32_t v = VOL[b] + INV[b];
      if (INV[b] > 0) {
        CR[b] = (int32_t)(((int64_t)CR[b] * VOL[b] + INR[b]) / v);
        CG[b] = (int32_t)(((int64_t)CG[b] * VOL[b] + ING[b]) / v);
        CB[b] = (int32_t)(((int64_t)CB[b] * VOL[b] + INB[b]) / v);
      }
      int32_t over = 0;
      if (v > CAP) {
        over = v - CAP;
        v = CAP;
      }
      int32_t lk = (int32_t)(((int64_t)v * lam + 65535) / 65536);
      if (lk > v) lk = v;
      v -= lk;
      VOL[b] = v;
      const int32_t os = (int32_t)(((int64_t)over * 4096) / rref < 16384 ? ((int64_t)over * 4096) / rref : 16384);
      const int32_t ls = (int32_t)(((int64_t)lk * 32768) / rref < 16384 ? ((int64_t)lk * 32768) / rref : 16384);
      OVS[b] += (os - OVS[b]) >> 3;
      LKS[b] += (ls - LKS[b]) >> 4;
      HIT[b] += ((b == target && rate > 0 ? 4096 : 0) - HIT[b]) >> 3;
      const int32_t down = over + lk;
      if (down > 0) {
        const int64_t cr = CR[b];
        const int64_t cg = CG[b];
        const int64_t cb = CB[b];
        if (r + 1 < n) {
          const int32_t h = down / 2;
          const int32_t c1 = idx(r + 1, i);
          INV[c1] += h;
          INR[c1] += cr * h;
          ING[c1] += cg * h;
          INB[c1] += cb * h;
          const int32_t c2 = c1 + 1;
          INV[c2] += down - h;
          INR[c2] += cr * (down - h);
          ING[c2] += cg * (down - h);
          INB[c2] += cb * (down - h);
        } else {
          trayIn += down;
          trayR += cr * down;
          trayG += cg * down;
          trayB += cb * down;
        }
      }
    }
  }
  // the tray catches what the bottom tier spills and drains
  if (trayIn > 0) {
    const int64_t v = tray + trayIn;
    tr = (int32_t)(((int64_t)tr * tray + trayR) / v);
    tg = (int32_t)(((int64_t)tg * tray + trayG) / v);
    tb = (int32_t)(((int64_t)tb * tray + trayB) / v);
    tray = v;
  }
  tray -= (tray * 300 + 65535) / 65536;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &tiersK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &coupeK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &leakK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &aimK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!ready()) return;
  readKnobs();
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  if (us > 100000) us = 100000;
  if (!inited) {
    inited = true;
    begin();
    for (int32_t k = 0; k < PRE; k++) step();
  }
  tacc += us;
  while (tacc >= TICK) {
    tacc -= TICK;
    step();
  }
}

// -------- drawing --------

static inline void put(int32_t i, int32_t r, int32_t g, int32_t b) {
  FB[i] = (uint8_t)(r > 255 ? 255 : r);
  FB[i + 1] = (uint8_t)(g > 255 ? 255 : g);
  FB[i + 2] = (uint8_t)(b > 255 ? 255 : b);
}
static inline void addPx(int32_t x, int32_t y, int32_t r, int32_t g, int32_t b) {
  if (x < 0 || x >= W || y < 0 || y >= H) return;
  const int32_t i = (y * W + x) * 3;
  put(i, FB[i] + r, FB[i + 1] + g, FB[i + 2] + b);
}

// a falling thread of liquid from row y0 to row y1 about x8, w8 wide, its colour in 256ths, brightness 4096ths
static void thread(int32_t x8, int32_t w8, int32_t y0, int32_t y1, int32_t cr, int32_t cg, int32_t cb, int32_t br, int32_t ph) {
  const int32_t xa = x8 - (w8 >> 1);
  const int32_t xb = x8 + (w8 >> 1);
  const int32_t c0 = xa >> 8;
  const int32_t c1 = (xb - 1) >> 8;
  for (int32_t y = y0; y < y1; y++) {
    if (y < 0 || y >= H) continue;
    const int32_t bead = 3072 + (sinA((uint32_t)(y * 2900) - (uint32_t)t * 4100u + (uint32_t)ph) >> 4);
    const int32_t k = (br * bead) >> 12;
    for (int32_t c = c0; c <= c1; c++) {
      const int32_t lo = imax(xa, c * 256);
      const int32_t hi = imin(xb, (c + 1) * 256);
      if (hi <= lo) continue;
      const int32_t cov = ((hi - lo) * k) >> 8;
      addPx(c, y, (cr * cov) >> 20, (cg * cov) >> 20, (cb * cov) >> 20);
    }
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!ready() || !inited) {
    PFCanvas::present();
    return;
  }
  // the glow the liquid throws on the wall behind
  for (int g = 0; g < GW * GH; g++) {
    GLR[g] = 0;
    GLG[g] = 0;
    GLB[g] = 0;
  }
  for (int32_t r = 0; r < n; r++) {
    const int32_t ry = Y0 + ((r * TH8) >> 8) + (D >> 1);
    for (int32_t i = 0; i <= r; i++) {
      const int32_t b = idx(r, i);
      const int32_t cx = 8192 + (((2 * i - r) * P8) >> 1);
      const int32_t f = (int32_t)(((int64_t)VOL[b] * 4096) / CAP);
      const int32_t gx = cx >> 11;
      const int32_t gy = ry >> 3;
      const int32_t lr = CR[b] >> 8;
      const int32_t lg = CG[b] >> 8;
      const int32_t lb = CB[b] >> 8;
      for (int32_t dy = -2; dy <= 2; dy++) {
        for (int32_t dx = -2; dx <= 2; dx++) {
          const int32_t x = gx + dx;
          const int32_t y = gy + dy;
          if (x < 0 || x >= GW || y < 0 || y >= GH) continue;
          const int32_t d2 = dx * dx + dy * dy;
          const int32_t wgt = (f * (d2 == 0 ? 40 : d2 <= 2 ? 22 : 8)) >> 12;
          const int32_t g = y * GW + x;
          GLR[g] += lr * wgt;
          GLG[g] += lg * wgt;
          GLB[g] += lb * wgt;
        }
      }
    }
  }
  for (int32_t y = 0; y < H; y++) {
    const int32_t gy = y >> 3;
    const int32_t fy = y & 7;
    for (int32_t gx = 0; gx < GW; gx++) {
      const int32_t a = gy * GW + gx;
      const int32_t c = imin(GH - 1, gy + 1) * GW + gx;
      ROWR[gx] = (GLR[a] * (8 - fy) + GLR[c] * fy) >> 3;
      ROWG[gx] = (GLG[a] * (8 - fy) + GLG[c] * fy) >> 3;
      ROWB[gx] = (GLB[a] * (8 - fy) + GLB[c] * fy) >> 3;
    }
    const int32_t br = 10 + ((y * 8) >> 7);
    const int32_t bg = 7 + ((y * 4) >> 7);
    const int32_t bb = 16 + ((y * 6) >> 7);
    int32_t i = y * W * 3;
    for (int32_t gx = 0; gx < 8; gx++) {
      int32_t vr = ROWR[gx] << 3;
      int32_t vg = ROWG[gx] << 3;
      int32_t vb = ROWB[gx] << 3;
      const int32_t er = ROWR[gx + 1] - ROWR[gx];
      const int32_t eg = ROWG[gx + 1] - ROWG[gx];
      const int32_t eb = ROWB[gx + 1] - ROWB[gx];
      for (int j = 0; j < 8; j++, i += 3, vr += er, vg += eg, vb += eb) put(i, br + (vr >> 13), bg + (vg >> 13), bb + (vb >> 13));
    }
  }
  // the tray
  {
    const int64_t fq = ((int64_t)tray * 4096) / ((int64_t)CAP * 2);
    const int32_t f = (int32_t)(fq < 4096 ? fq : 4096);
    for (int32_t y = FLOOR; y < H; y++) {
      for (int32_t x = 0; x < W; x++) {
        const int32_t i = (y * W + x) * 3;
        if (y == FLOOR) {
          const int32_t v = 40 + ((x * 30) >> 6);
          put(i, v, v + 4, v + 10);
        } else {
          const int32_t k = (f * (230 - (y - FLOOR) * 30)) >> 12;
          const int32_t s = 18 + ((sinA((uint32_t)(x * 3100 + y * 900) + (uint32_t)t * 600u) * 10) >> 14);
          put(i, ((tr * k) >> 16) + s, ((tg * k) >> 16) + s, ((tb * k) >> 16) + s + 6);
        }
      }
    }
  }
  // the glasses
  for (int32_t r = 0; r < n; r++) {
    const int32_t rim = Y0 + ((r * TH8) >> 8);
    const int32_t foot = Y0 + (((r + 1) * TH8) >> 8) - 1;
    for (int32_t i = 0; i <= r; i++) {
      const int32_t b = idx(r, i);
      const int32_t cx = 8192 + (((2 * i - r) * P8) >> 1);
      int32_t srow;
      int32_t spart;
      surface(VOL[b], srow, spart);
      const int32_t lr = CR[b] >> 8;
      const int32_t lg = CG[b] >> 8;
      const int32_t lb = CB[b] >> 8;
      for (int32_t j = 0; j < D; j++) {
        const int32_t y = rim + j;
        if (y < 0 || y >= H) continue;
        const int32_t w = WB[j];
        const int32_t x0 = (cx - w - 256) >> 8;
        const int32_t x1 = (cx + w + 255) >> 8;
        const bool wet = j > srow || (j == srow && spart > 0);
        const int32_t wpart = j > srow ? 256 : j == srow ? spart : 0;
        for (int32_t x = x0; x <= x1; x++) {
          if (x < 0 || x >= W) continue;
          const int32_t px = (x << 8) + 128;
          const int32_t dx = px - cx;
          const int32_t edge = w - iabs(dx);
          if (edge < -256) continue;
          const int32_t i3 = (y * W + x) * 3;
          // the glass wall: a highlight down the left, dimmer on the right
          const int32_t hl = dx < 0 ? 64 + (80 * (D - j)) / D : 34;
          int32_t gr = (hl * 210) >> 8;
          int32_t gg = (hl * 230) >> 8;
          int32_t gb = hl;
          if (j == 0) {
            gr += dx < 0 ? 90 : 50;
            gg += dx < 0 ? 90 : 50;
            gb += dx < 0 ? 90 : 50;
          }
          if (edge < 0) {
            const int32_t cov = 256 + edge;
            put(i3, FB[i3] + ((gr * cov) >> 9), FB[i3 + 1] + ((gg * cov) >> 9), FB[i3 + 2] + ((gb * cov) >> 9));
            continue;
          }
          // inside: liquid below the surface, the empty glass above
          int32_t ir;
          int32_t ig;
          int32_t ib;
          if (wet) {
            const int32_t deep = j - srow;
            int32_t s = 256 - deep * 6;
            if (dx < -(w >> 1) && dx > -((w * 5) >> 3)) s += 40;
            if (s < 150) s = 150;
            ir = (lr * s) >> 8;
            ig = (lg * s) >> 8;
            ib = (lb * s) >> 8;
            if (j == srow || (j == srow + 1 && spart < 128)) {
              ir += (255 - ir) >> 2;
              ig += (255 - ig) >> 2;
              ib += (255 - ib) >> 2;
            }
            if (wpart < 256) {
              ir = (ir * wpart + 12 * (256 - wpart)) >> 8;
              ig = (ig * wpart + 13 * (256 - wpart)) >> 8;
              ib = (ib * wpart + 18 * (256 - wpart)) >> 8;
            }
          } else {
            ir = 12;
            ig = 13;
            ib = 18;
          }
          if (edge < 256) {
            const int32_t k = 256 - edge;
            ir = (ir * edge + imin(255, gr + (ir >> 1)) * k) >> 8;
            ig = (ig * edge + imin(255, gg + (ig >> 1)) * k) >> 8;
            ib = (ib * edge + imin(255, gb + (ib >> 1)) * k) >> 8;
          }
          put(i3, ir, ig, ib);
        }
      }
      // the stem and the foot, lit by what runs down it
      const int32_t sx = cx >> 8;
      const int32_t lk = LKS[b];
      for (int32_t y = rim + D; y < foot; y++) {
        if (y < 0 || y >= H) continue;
        addPx(sx, y, 20 + ((lr * lk) >> 13), 22 + ((lg * lk) >> 13), 26 + ((lb * lk) >> 13));
      }
      const int32_t fw = (P8 * 1100) >> 12;
      for (int32_t x = (cx - fw) >> 8; x <= (cx + fw) >> 8; x++) addPx(x, foot, 34, 38, 46);
    }
  }
  // what spills over the rims, and the pour
  for (int32_t r = 0; r < n; r++) {
    const int32_t rim = Y0 + ((r * TH8) >> 8);
    for (int32_t i = 0; i <= r; i++) {
      const int32_t b = idx(r, i);
      const int32_t os = OVS[b];
      if (os < 40) continue;
      const int32_t cx = 8192 + (((2 * i - r) * P8) >> 1);
      const int32_t w8 = 160 + imin(360, (os * 360) >> 12);
      const int32_t br = imin(4096, 1200 + os);
      for (int32_t s = -1; s <= 1; s += 2) {
        const int32_t x8 = cx + s * (WB[0] + 96);
        int32_t y1;
        if (r + 1 < n) {
          const int32_t c = idx(r + 1, s < 0 ? i : i + 1);
          int32_t srow;
          int32_t spart;
          surface(VOL[c], srow, spart);
          y1 = Y0 + (((r + 1) * TH8) >> 8) + srow + 1;
        } else {
          y1 = FLOOR + 1;
        }
        thread(x8, w8, rim, y1, CR[b], CG[b], CB[b], br, b * 9000 + s * 3000);
      }
    }
  }
  if (head8 > top8) {
    int32_t y1 = H;
    if (target >= 0) {
      int32_t r = 0;
      while (idx(r + 1, 0) <= target) r++;
      int32_t srow;
      int32_t spart;
      surface(VOL[target], srow, spart);
      y1 = Y0 + ((r * TH8) >> 8) + srow + 1;
    } else {
      y1 = FLOOR + 1;
    }
    const int32_t ye = imin(y1, head8 >> 8);
    const int32_t c = pal * 3;
    thread(aim, 420, top8 >> 8, ye, PAL[c] << 8, PAL[c + 1] << 8, PAL[c + 2] << 8, 3600, 777);
  }
  for (int32_t y = 0; y < FRAME_H; y++) {
    const uint8_t* px = FB + y * W * 3;
    for (int32_t x = 0; x < FRAME_W; x++) {
      PFCanvas::setPixel(x, y, px[0], px[1], px[2]);
      px += 3;
    }
  }
  PFCanvas::present();
}
}  // namespace Brimful
