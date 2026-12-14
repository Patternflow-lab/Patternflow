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
// tower top down once: each glass lays what fell into it on its top band or as
// a new band (six at most), spills what is over the brim from the top bands
// and hands half to each glass below, and leaks from the bottom band into the
// tray (64-bit colour sums). A frame paints the glow the liquid throws on the
// wall from a 9 by 17 grid drawn on a line between, the tray, then each glass
// row by row from a table of its half widths, each row's colour read off the
// bands it crosses, two rising bubbles, the stems, and the falling threads.
// setup() builds the sine and allocates the frame (24 KB) once; the first
// update() sets the tower and runs 90 s of pouring. No libm call runs, and
// nothing is allocated after setup().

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
constexpr int32_t PRE = 5400;    // steps run before the first frame, 90 s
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

// every glass: its volume, its mean colour (256ths) for the glow, and the colours of what it spilt and leaked last
static int32_t VOL[MAXB], CR[MAXB], CG[MAXB], CB[MAXB];
static int32_t OCR[MAXB], OCG[MAXB], OCB[MAXB];
static int32_t KCR[MAXB], KCG[MAXB], KCB[MAXB];
// the liquid in a glass lies in bands, the oldest at the bottom: each band's volume and colour, and how many
constexpr int NL = 6;
constexpr int32_t MERGE = 40 << 8;  // what comes in this near the top band's colour, summed over the channels, joins it
static int32_t LV[MAXB * NL], LR[MAXB * NL], LG[MAXB * NL], LB[MAXB * NL];
static int32_t NB[MAXB];
// the old tower while the tiers change
static int32_t OLV[MAXB * NL], OLR[MAXB * NL], OLG[MAXB * NL], OLB[MAXB * NL];
static int32_t ONB[MAXB];
static int32_t OC[MAXB * 9];
// the colour of each wet row of the glass being drawn
static int32_t RR[MAXD], RG[MAXD], RB[MAXD];
// what comes in this step, and the spill, leak and pour smoothed
static int32_t INV[MAXB];
static int64_t INR[MAXB], ING[MAXB], INB[MAXB];
static int32_t OVS[MAXB], LKS[MAXB], HIT[MAXB];
// the bowl, a row at a time from the rim: half width, 256ths of an LED, and the area of the bottom k rows
static int32_t WB[MAXD];
static int32_t CUM[MAXD + 1];
// the glow the liquid throws on the wall, on a grid of 8 LEDs
static int32_t GLR[GW * GH], GLG[GW * GH], GLB[GW * GH];
static int32_t ROWR[GW], ROWG[GW], ROWB[GW];
static uint8_t* FB = nullptr;  // the frame, three bytes an LED
constexpr int NBUB = 2;        // bubble trails a glass
constexpr int32_t BUB = 190;   // how far a bubble lifts the liquid toward white, 256ths

static uint32_t seed = 1;
static bool inited = false;
static int32_t tacc = 0, t = 0, n = 0, D = 2, P8 = 0, TH8 = 0, CAP = 0, rref = 1;
static int32_t pal = 0, mode = 0, timer = 0, glug = 0, ph1 = 0, ph2 = 0, ph3 = 0, flow = 4096, spot = 32768;
static int32_t aim = 8192, top8 = 0, head8 = 128 << 8, vtop = 0, vhead = 0, target = 0, rate = 0;
static int64_t tray = 0;
static int32_t tr = 0, tg = 0, tb = 0;
static int32_t k1V = 0, k2V = 4096, k3V = 0, k4V = 245, k2S = 4096;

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
  k2S = k2;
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

// new glasses when Coupe turns: each band keeps its share of the glass
static void reshape() {
  const int32_t oldCap = CAP;
  shape();
  for (int32_t b = 0; b < idx(n, 0); b++) {
    int32_t m = 0;
    int32_t v = 0;
    for (int32_t k = 0; k < NB[b]; k++) {
      const int32_t lv = (int32_t)(((int64_t)LV[b * NL + k] * CAP) / oldCap);
      if (lv <= 0) continue;
      LV[b * NL + m] = lv;
      LR[b * NL + m] = LR[b * NL + k];
      LG[b * NL + m] = LG[b * NL + k];
      LB[b * NL + m] = LB[b * NL + k];
      v += lv;
      m++;
    }
    NB[b] = m;
    VOL[b] = v;
  }
}

// a new tower when the tiers change: each glass takes what the glass at the same place in the old one held
static void retier(int32_t nn) {
  const int32_t old = n;
  const int32_t oldCap = CAP;
  for (int k = 0; k < MAXB * NL; k++) {
    OLV[k] = LV[k];
    OLR[k] = LR[k];
    OLG[k] = LG[k];
    OLB[k] = LB[k];
  }
  for (int b = 0; b < MAXB; b++) {
    ONB[b] = NB[b];
    OC[b * 9] = CR[b];
    OC[b * 9 + 1] = CG[b];
    OC[b * 9 + 2] = CB[b];
    OC[b * 9 + 3] = OCR[b];
    OC[b * 9 + 4] = OCG[b];
    OC[b * 9 + 5] = OCB[b];
    OC[b * 9 + 6] = KCR[b];
    OC[b * 9 + 7] = KCG[b];
    OC[b * 9 + 8] = KCB[b];
  }
  n = nn;
  shape();
  for (int32_t r = 0; r < n; r++) {
    const int32_t ro = old > 1 ? (r * (old - 1) + ((n - 1) >> 1)) / imax(1, n - 1) : 0;
    for (int32_t i = 0; i <= r; i++) {
      const int32_t io = r > 0 ? (i * ro + (r >> 1)) / r : 0;
      const int32_t s = idx(ro, io);
      const int32_t b = idx(r, i);
      // the bands, each scaled to the new glass, the ones that come to nothing dropped
      int32_t m = 0;
      int32_t v = 0;
      for (int32_t k = 0; k < ONB[s]; k++) {
        const int32_t lv = oldCap > 0 ? (int32_t)(((int64_t)OLV[s * NL + k] * CAP) / oldCap) : 0;
        if (lv <= 0) continue;
        LV[b * NL + m] = lv;
        LR[b * NL + m] = OLR[s * NL + k];
        LG[b * NL + m] = OLG[s * NL + k];
        LB[b * NL + m] = OLB[s * NL + k];
        v += lv;
        m++;
      }
      NB[b] = m;
      VOL[b] = v;
      CR[b] = OC[s * 9];
      CG[b] = OC[s * 9 + 1];
      CB[b] = OC[s * 9 + 2];
      OCR[b] = OC[s * 9 + 3];
      OCG[b] = OC[s * 9 + 4];
      OCB[b] = OC[s * 9 + 5];
      KCR[b] = OC[s * 9 + 6];
      KCG[b] = OC[s * 9 + 7];
      KCB[b] = OC[s * 9 + 8];
      OVS[b] = 0;
      LKS[b] = 0;
      HIT[b] = 0;
    }
  }
  for (int32_t b = idx(n, 0); b < MAXB; b++) {
    VOL[b] = 0;
    NB[b] = 0;
  }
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
    NB[b] = 0;
    CR[b] = 0;
    CG[b] = 0;
    CB[b] = 0;
    OCR[b] = 0;
    OCG[b] = 0;
    OCB[b] = 0;
    KCR[b] = 0;
    KCG[b] = 0;
    KCB[b] = 0;
  }
  pal = rndInt(NPAL);
  mode = 0;  // 0 pouring, 1 between bottles
  timer = 300 + rndInt(300);
  glug = 0;
  ph1 = rndInt(65536);
  ph2 = rndInt(65536);
  ph3 = rndInt(65536);
  flow = 3072 + rndInt(4096);  // how fast this bottle pours, 4096ths
  spot = rndInt(65536);        // which glass in reach it is poured into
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
  else if (k2V != k2S) reshape();
  t++;
  const uint32_t tu = (uint32_t)t;
  // the pourer
  if (--timer <= 0) {
    if (mode == 0) {
      mode = 1;
      timer = 180 + rndInt(240);
    } else {
      mode = 0;
      timer = 480 + rndInt(720);
      pal = (pal + 1 + rndInt(NPAL - 1)) % NPAL;
      ph3 = rndInt(65536);
      flow = 3072 + rndInt(4096);
      spot = rndInt(65536);
    }
  }
  if (mode == 0 && glug <= 0 && rndInt(1500) == 0) glug = 24;
  rate = 0;
  if (mode == 0) {
    const int32_t s = (sinA(tu * 37u + (uint32_t)ph1) + sinA(tu * 13u + (uint32_t)ph2)) >> 1;  // Q14
    rate = (((rref * (2662 + ((s * 1434) >> 14))) >> 12) * flow) >> 12;
    if (glug > 0) {
      rate = (rate * 5) >> 1;
      glug--;
    }
  }
  // where it lands: the top glass or a glass on the tower's edge, as far out as Aim reaches, and about it
  int32_t amp;
  const int32_t a0 = (P8 * 2250) >> 12;
  if (k4V <= 0) amp = (a0 * (k4V + 4096)) >> 12;
  else amp = a0 + ((((30 << 8) - a0) * k4V) >> 12);
  const int32_t R = (amp * 4096) / (P8 >> 1);  // how many glasses out it reaches, 4096ths
  // past the opening the pourer leans out to the tower's far edges
  const int32_t u = spot & 32767;
  const int32_t q = 32768 - u;
  const int32_t far = 32768 - ((((q * q) >> 15) * q) >> 15);
  const int32_t m = k4V > 0 ? u + (((far - u) * k4V) >> 12) : u;
  const int32_t pm = (int32_t)(((int64_t)m * R) / 32768);
  const int32_t pos = spot >= 32768 ? pm : -pm;
  const int32_t kk = imax(1 - n, imin(n - 1, (pos + 2048) >> 12));
  const int32_t wv = (sinA(tu * 11u + (uint32_t)ph3) * 3 + sinA(tu * 29u + (uint32_t)ph1 + (uint32_t)ph3)) >> 2;
  aim = 8192 + ((kk * P8) >> 1) + ((((WB[0] * 1800) >> 12) * wv) >> 14);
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
  if (k3V <= 0) lam = (20 * (k3V + 4096)) >> 12;
  else lam = 20 + ((140 * ((k3V * k3V) >> 12)) >> 12);
  for (int32_t r = 0; r < n; r++) {
    for (int32_t i = 0; i <= r; i++) {
      const int32_t b = idx(r, i);
      const int32_t base = b * NL;
      int32_t v = VOL[b];
      const int32_t inv = INV[b];
      if (inv > 0) {
        // what comes in floats on top: it joins the top band when its colour is near, else lies on it as a band of its own
        const int32_t ir = (int32_t)(INR[b] / inv);
        const int32_t ig = (int32_t)(ING[b] / inv);
        const int32_t ib = (int32_t)(INB[b] / inv);
        const int32_t top = base + NB[b] - 1;
        if (NB[b] > 0 && iabs(LR[top] - ir) + iabs(LG[top] - ig) + iabs(LB[top] - ib) < MERGE) {
          const int64_t lv = LV[top];
          LR[top] = (int32_t)((LR[top] * lv + INR[b]) / (lv + inv));
          LG[top] = (int32_t)((LG[top] * lv + ING[b]) / (lv + inv));
          LB[top] = (int32_t)((LB[top] * lv + INB[b]) / (lv + inv));
          LV[top] = (int32_t)(lv + inv);
        } else {
          if (NB[b] == NL) {
            // no room for another band: the two oldest run together
            const int64_t a0 = LV[base];
            const int64_t a1 = LV[base + 1];
            LR[base] = (int32_t)((LR[base] * a0 + LR[base + 1] * a1) / (a0 + a1));
            LG[base] = (int32_t)((LG[base] * a0 + LG[base + 1] * a1) / (a0 + a1));
            LB[base] = (int32_t)((LB[base] * a0 + LB[base + 1] * a1) / (a0 + a1));
            LV[base] = (int32_t)(a0 + a1);
            for (int k = 1; k < NL - 1; k++) {
              LV[base + k] = LV[base + k + 1];
              LR[base + k] = LR[base + k + 1];
              LG[base + k] = LG[base + k + 1];
              LB[base + k] = LB[base + k + 1];
            }
            NB[b]--;
          }
          const int32_t k = base + NB[b];
          LV[k] = inv;
          LR[k] = ir;
          LG[k] = ig;
          LB[k] = ib;
          NB[b]++;
        }
        v += inv;
      }
      // over the brim goes the top, band by band
      int32_t over = 0;
      int64_t sr = 0;
      int64_t sg = 0;
      int64_t sb = 0;
      if (v > CAP) {
        over = v - CAP;
        int32_t need = over;
        while (need > 0) {
          const int32_t k = base + NB[b] - 1;
          const int32_t take = imin(need, LV[k]);
          sr += (int64_t)LR[k] * take;
          sg += (int64_t)LG[k] * take;
          sb += (int64_t)LB[k] * take;
          LV[k] -= take;
          need -= take;
          if (LV[k] == 0) NB[b]--;
        }
        v = CAP;
        OCR[b] = (int32_t)(sr / over);
        OCG[b] = (int32_t)(sg / over);
        OCB[b] = (int32_t)(sb / over);
      }
      // and out of the pinhole the bottom
      int32_t lk = (int32_t)(((int64_t)v * lam + 65535) / 65536);
      if (lk > v) lk = v;
      if (lk > 0) {
        int32_t need = lk;
        int64_t kr = 0;
        int64_t kg = 0;
        int64_t kb = 0;
        while (need > 0) {
          const int32_t take = imin(need, LV[base]);
          kr += (int64_t)LR[base] * take;
          kg += (int64_t)LG[base] * take;
          kb += (int64_t)LB[base] * take;
          LV[base] -= take;
          need -= take;
          if (LV[base] == 0) {
            for (int32_t k = 0; k < NB[b] - 1; k++) {
              LV[base + k] = LV[base + k + 1];
              LR[base + k] = LR[base + k + 1];
              LG[base + k] = LG[base + k + 1];
              LB[base + k] = LB[base + k + 1];
            }
            NB[b]--;
          }
        }
        KCR[b] = (int32_t)(kr / lk);
        KCG[b] = (int32_t)(kg / lk);
        KCB[b] = (int32_t)(kb / lk);
        // the hollow stem takes it down to the tray
        trayIn += lk;
        trayR += kr;
        trayG += kg;
        trayB += kb;
        v -= lk;
      }
      VOL[b] = v;
      if (v > 0) {
        int64_t mr = 0;
        int64_t mg = 0;
        int64_t mb = 0;
        for (int32_t k = base; k < base + NB[b]; k++) {
          mr += (int64_t)LR[k] * LV[k];
          mg += (int64_t)LG[k] * LV[k];
          mb += (int64_t)LB[k] * LV[k];
        }
        CR[b] = (int32_t)(mr / v);
        CG[b] = (int32_t)(mg / v);
        CB[b] = (int32_t)(mb / v);
      }
      const int32_t os = (int32_t)(((int64_t)over * 4096) / rref < 16384 ? ((int64_t)over * 4096) / rref : 16384);
      const int32_t ls = (int32_t)(((int64_t)lk * 32768) / rref < 16384 ? ((int64_t)lk * 32768) / rref : 16384);
      OVS[b] += (os - OVS[b]) >> 3;
      LKS[b] += (ls - LKS[b]) >> 4;
      HIT[b] += ((b == target && rate > 0 ? 4096 : 0) - HIT[b]) >> 3;
      const int32_t down = over;
      if (down > 0) {
        const int64_t cr = OCR[b];
        const int64_t cg = OCG[b];
        const int64_t cb = OCB[b];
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
    // and on past any pause, so the first frame has a bottle pouring
    for (int32_t k = 0; k < PRE || mode == 1; k++) step();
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
      // the colour of each wet row, from the bands it crosses
      {
        const int32_t base = b * NL;
        int32_t k = 0;
        int32_t bl = 0;
        for (int32_t q = 0; q < D; q++) {
          const int32_t lo = CUM[q];
          const int32_t hi = imin(CUM[q + 1], VOL[b]);
          if (hi <= lo) break;
          while (k < NB[b] - 1 && bl + LV[base + k] <= lo) {
            bl += LV[base + k];
            k++;
          }
          int64_t ar = 0;
          int64_t ag = 0;
          int64_t ab = 0;
          int32_t kk = k;
          int32_t kl = bl;
          while (kk < NB[b] && kl < hi) {
            const int32_t kh = kl + LV[base + kk];
            const int32_t ov = imin(kh, hi) - imax(kl, lo);
            ar += (int64_t)LR[base + kk] * ov;
            ag += (int64_t)LG[base + kk] * ov;
            ab += (int64_t)LB[base + kk] * ov;
            kl = kh;
            kk++;
          }
          const int32_t j = D - 1 - q;
          RR[j] = (int32_t)(ar / (hi - lo)) >> 8;
          RG[j] = (int32_t)(ag / (hi - lo)) >> 8;
          RB[j] = (int32_t)(ab / (hi - lo)) >> 8;
        }
      }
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
            ir = (RR[j] * s) >> 8;
            ig = (RG[j] * s) >> 8;
            ib = (RB[j] * s) >> 8;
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
      // bubbles rising from the bottom of the bowl to the surface
      {
        const int32_t wet0 = spart > 0 ? srow : srow + 1;
        const int32_t L = D - wet0;
        if (L >= 3) {
          for (int32_t k = 0; k < NBUB; k++) {
            const uint32_t h = (uint32_t)(b * 3 + k + 1) * 2654435761u;
            const uint32_t sp = 30 + (h & 31);  // 256ths of a row a step
            const int32_t up = (int32_t)((((uint32_t)t * sp >> 8) + (h >> 12)) % (uint32_t)L);
            const int32_t j = D - 1 - up;
            const int32_t y = rim + j;
            if (y < 0 || y >= H) continue;
            const int32_t side = k == 0 ? -1 : 1;
            const int32_t off = side * ((WB[j] * (900 + (int32_t)((h >> 5) & 511))) >> 12) + ((sinA((uint32_t)t * 700u + h) * 80) >> 14);
            const int32_t x = (cx + off) >> 8;
            if (x < 0 || x >= W) continue;
            const int32_t i3 = (y * W + x) * 3;
            put(i3, FB[i3] + (((255 - FB[i3]) * BUB) >> 8), FB[i3 + 1] + (((255 - FB[i3 + 1]) * BUB) >> 8), FB[i3 + 2] + (((255 - FB[i3 + 2]) * BUB) >> 8));
            // and the fainter wake under it
            if (up > 0 && y + 1 < H) {
              const int32_t i4 = i3 + W * 3;
              put(i4, FB[i4] + (((255 - FB[i4]) * BUB) >> 10), FB[i4 + 1] + (((255 - FB[i4 + 1]) * BUB) >> 10), FB[i4 + 2] + (((255 - FB[i4 + 2]) * BUB) >> 10));
            }
          }
        }
      }
      // the stem and the foot, lit by what runs down it
      const int32_t sx = cx >> 8;
      const int32_t lk = LKS[b];
      const int32_t kr = KCR[b] >> 8;
      const int32_t kg = KCG[b] >> 8;
      const int32_t kb = KCB[b] >> 8;
      for (int32_t y = rim + D; y < foot; y++) {
        if (y < 0 || y >= H) continue;
        addPx(sx, y, 20 + ((kr * lk) >> 13), 22 + ((kg * lk) >> 13), 26 + ((kb * lk) >> 13));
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
        thread(x8, w8, rim, y1, OCR[b], OCG[b], OCB[b], br, b * 9000 + s * 3000);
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
