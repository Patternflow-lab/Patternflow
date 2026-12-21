// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Drop Curtain
// Author:  patternflow-lab
// Lineage: the digital water curtain, a row of solenoid valves that drops water by a bitmap (Julius Popp's bit.fall prints words this way), from memory; original code, pattern round 576
// Twin:    incoming/pattern-study/patterns/drop-curtain.js (the JavaScript is the source of truth)
//
// The device's copy of Drop Curtain, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. The curtain is 84 ticks of valve history for each of the 64 LED
// columns, one byte each, and a 16-bit colour sum for every LED, 53 KB that
// setup() takes from PFMem. A tick works out one row of valves and moves the
// basin's 64 springs. A frame walks each column's history once, drawing a
// drop, a jet between two drops or a streak, then adds the glow, the basin
// and the valve bar. Every number is an integer; the tables are built from
// integers in setup() so the JavaScript builds the same ones. No libm call
// runs after setup() and nothing is allocated after it.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace DropCurtain {
const char* NAME = "Drop Curtain";
const char* const KNOB_LABELS[4] = {"Aim", "Valves", "Wind", "Shutter"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int32_t TICK_US = 33333;
constexpr int32_t Y0 = 4;
constexpr int32_t YB = 114;
constexpr int32_t FALL = 72;
constexpr int NA = 84;
constexpr int PREWARM = 330;
constexpr int32_t SP[5] = {8, 4, 3, 2, 1};
constexpr int32_t JW[5] = {3, 2, 2, 1, 1};
constexpr int MIST_TOP = 18;
constexpr int GLOW_TOP = 50;
constexpr int32_t HUE_RATE = 50;
constexpr int32_t BAR[4] = {38, 58, 40, 18};

// knobs, opening where the Lab opens them
float aimK = 0.0f;
float valvesK = 2.0f;
float windK = 0.0f;
float shutterK = 0.06f;

static int32_t YT[NA + 2];
static int16_t SIN[1024];
static int32_t LR[H];
static int32_t MF[MIST_TOP];
static int32_t GL[YB - GLOW_TOP];

// from PFMem
static uint8_t* hist = nullptr;   // W x NA: 0 none, 1 picture, 2 stray, 3 stuck
static uint16_t* acc16 = nullptr; // W x H x 3

static uint8_t openV[W];
static int32_t F[NA];
static int32_t DR[NA + 1];
static int32_t wh[W], wv[W], foam[W], mist[W];
static int32_t whS[W], foamS[W], mistS[W];
static int32_t CX[W * 3];
static int32_t BM[H];
static int32_t lampL[3], lampR[3];

static int init = 0;
static int32_t acc = 0;
static uint32_t rs = 1;
static int32_t T = 0;
static int32_t wind = 0, gust = 0, gustV = 0;
// the program
static int32_t mode = 0, modeLeft = 0, lastMode = -1;
static int32_t item = 0, itemT = 0, itemJ = 0, gap = 0;
static int32_t kind = 0, neg = 0, cx = 0, cx2 = -1, fw = 32, fh = 32, invW = 0, yaQ = 0, amax = 0;
static int32_t nd = 0, dp[3], dv[3], dw = 3, wk = 0, wt = 0, wth = 0;
static int32_t stuckX = -1, stuckOpen = 0, stuckLeft = 0, nextStuck = 0;
// the lamps
static int32_t hue = 0;
static int32_t pA = 0, pB = 0, pC = 0, pD = 0, pE = 0;
static int32_t fog = 280;
static int32_t lxL = 16, lxR = 47;
// knobs, as the tick reads them
static int32_t aim = 128, nv = 2, wk3 = 256, sh = 256;

static inline uint32_t rnd32() { return esp_random(); }

static void consts() {
  for (int a = 0; a < NA + 2; a++) YT[a] = (Y0 << 8) + (a * a * 28160) / 5184;
  for (int i = 0; i < 512; i++) {
    const int64_t v = (int64_t)i * (512 - i);
    const int32_t q = (int32_t)((v * 262144) / (1310720 - 4 * v));
    SIN[i] = (int16_t)q;
    SIN[i + 512] = (int16_t)-q;
  }
  for (int y = 0; y < H; y++) {
    const int32_t t = y < Y0 ? 0 : y > YB ? 256 : ((y - Y0) * 256) / (YB - Y0);
    LR[y] = 84 + ((t * t * 172) >> 16);
  }
  for (int i = 0; i < MIST_TOP; i++) {
    const int32_t t = MIST_TOP - i;
    MF[i] = (t * t * 256) / (MIST_TOP * MIST_TOP);
  }
  for (int y = GLOW_TOP; y < YB; y++) {
    const int32_t t = y - GLOW_TOP;
    GL[y - GLOW_TOP] = (t * t * 40) / ((YB - GLOW_TOP) * (YB - GLOW_TOP));
  }
}

static inline uint32_t hash(uint32_t a, uint32_t b) {
  uint32_t h = (a * 0x9e3779b1u) ^ (b * 0x85ebca77u);
  h ^= h >> 15;
  h *= 0x2c1b3c6du;
  h ^= h >> 12;
  return h;
}

static inline uint32_t rnd() {
  uint32_t x = rs;
  x ^= x << 13;
  x ^= x >> 17;
  x ^= x << 5;
  rs = x;
  return x;
}
// a draw in [0, n)
static inline int32_t rn(int32_t n) { return (int32_t)((rnd() >> 8) % (uint32_t)n); }

static void hsv(int32_t h, int32_t sat, int32_t val, int32_t* out) {
  h = ((h % 1536) + 1536) % 1536;
  const int32_t i = h >> 8, f = h & 255;
  const int32_t p = (val * (255 - sat)) >> 8;
  const int32_t q = (val * (255 - ((sat * f) >> 8))) >> 8;
  const int32_t t = (val * (255 - ((sat * (255 - f)) >> 8))) >> 8;
  int32_t r, g, b;
  if (i == 0) { r = val; g = t; b = p; }
  else if (i == 1) { r = q; g = val; b = p; }
  else if (i == 2) { r = p; g = val; b = t; }
  else if (i == 3) { r = p; g = q; b = val; }
  else if (i == 4) { r = t; g = p; b = val; }
  else { r = val; g = p; b = q; }
  out[0] = r;
  out[1] = g;
  out[2] = b;
}

static int32_t knob256(float v, int32_t lo, int32_t hi) {
  const int32_t q = PFMath::ifloor(v * 256.0f);
  return q < lo ? lo : q > hi ? hi : q;
}

static void setKnobs() {
  aim = (knob256(aimK, -256, 256) + 256) >> 1;
  int32_t n = (knob256(valvesK, 0, 1024) + 128) >> 8;
  nv = n > 4 ? 4 : n;
  wk3 = knob256(windK, -256, 256) + 256;
  sh = knob256(shutterK, -256, 256) + 256;
}

static int32_t ageAt(int32_t yQ) {
  int32_t a = 0;
  while (a < NA && YT[a] < yQ) a++;
  return a;
}

// is the point (u, v) of the picture, each -256..256 across its box, water?
static bool shape(int32_t k, int32_t u, int32_t v) {
  const int32_t au = u < 0 ? -u : u, av = v < 0 ? -v : v;
  const int32_t r2 = u * u + v * v;
  switch (k) {
    case 0: return r2 >= 25190 && r2 <= 62915;
    case 1: return (r2 >= 40000 && r2 <= 65536) || (r2 >= 5600 && r2 <= 17000);
    case 2: return au + av >= 168 && au + av <= 256;
    case 3: return r2 <= 59000;
    case 4: return (((((u + 256) * 3) >> 8) + (((v + 256) * 3) >> 8)) & 1) == 0;
    case 5: return ((((v + 256) * 7) >> 9) & 1) == 0;
    case 6: {
      const int32_t c = ((int32_t)SIN[((u * 3) >> 1) & 1023] * 115) >> 14;
      const int32_t d = v - c;
      return d > -60 && d < 60;
    }
    case 7: return ((((v + 512 - ((au * 160) >> 8)) * 3) >> 8) & 1) == 0;
    case 8: {
      const int32_t e = ((v + 230) * 150) >> 8;
      return v > -230 && v < 240 && au < e && (au > e - 64 || v > 176);
    }
    case 9: {
      const int32_t cu = (((u + 256) * 4) & 511) - 256, cv = (((v + 256) * 4) & 511) - 256;
      return cu * cu + cv * cv < 30000;
    }
    case 10: {
      const int32_t d = au - av;
      return d > -56 && d < 56;
    }
    default: {
      const int32_t m = au > av ? au : av;
      return m >= 186;
    }
  }
}

static void newMode() {
  int32_t m;
  do {
    const int32_t r = rn(100);
    m = r < 38 ? 0 : r < 62 ? 1 : r < 86 ? 2 : 3;
  } while (m == lastMode);
  lastMode = m;
  mode = m;
  if (m == 0) modeLeft = 750 + rn(600);
  else if (m == 1) modeLeft = 480 + rn(360);
  else if (m == 2) modeLeft = 390 + rn(300);
  else modeLeft = 420 + rn(300);
  item = 0;
  gap = 8 + rn(20);
  if (m == 3) {
    item = 3;
    itemT = 0;
    itemJ = 36 + rn(18);
  }
}

static void newFigure(int32_t ng) {
  item = 1;
  itemT = 0;
  neg = ng;
  kind = rn(12);
  fh = 28 + rn(34);
  const bool pair = !ng && rn(5) == 0;
  if (pair) {
    fw = 20 + rn(10);
    cx = 2 + (fw >> 1) + rn(4);
    cx2 = W - 2 - (fw >> 1) - rn(4);
  } else {
    fw = 30 + rn(34);
    const int32_t room = W - 2 - fw;
    cx = 1 + (fw >> 1) + (room > 0 ? rn(room + 1) : 0);
    cx2 = -1;
  }
  invW = 131072 / fw;
  const int32_t hh = fh >> 1;
  const int32_t ylo = Y0 + hh + 3, yhi = YB - hh - 2;
  const int32_t ya = ylo + (((yhi - ylo) * aim) >> 8);
  yaQ = ya << 8;
  amax = ageAt((ya + hh) << 8);
  const int32_t amin = ageAt((ya - hh) << 8);
  itemJ = amax - amin + 1;
}

static void newSweep() {
  item = 2;
  itemT = 0;
  if (rn(3) == 0) {
    nd = 0;
    wk = 10 + rn(40);
    const int32_t sg = rn(2) ? 1 : -1;
    wt = sg * (6 + rn(22));
    wth = 3000 + rn(9000);
  } else {
    nd = 1 + rn(3);
    for (int i = 0; i < nd; i++) {
      dp[i] = rn(W) << 8;
      const int32_t sg = rn(2) ? 1 : -1;
      dv[i] = sg * (110 + rn(400));
    }
    dw = 2 + rn(4);
  }
  itemJ = 45 + rn(75);
}

static void lamps();

static void valves() {
  memset(openV, 0, sizeof(openV));
  const int32_t sp = SP[nv], jw = JW[nv], off = sp >> 1;
  if (modeLeft <= 0) newMode();
  modeLeft--;
  if (item == 0) {
    if (gap > 0) gap--;
    else if (mode == 0) newFigure(0);
    else if (mode == 2) newSweep();
    else newFigure(1);
  }
  const int32_t stray = 520;
  for (int32_t x = off; x < W; x += sp) {
    int32_t on = 0;
    if (item == 1) {
      const int32_t d = YT[amax - itemT] - yaQ;
      const int32_t v = d / (fh >> 1);
      if (v >= -256 && v <= 256) {
        int32_t u = ((x - cx) * invW) >> 8;
        bool inBox = u >= -256 && u <= 256;
        if (!inBox && cx2 >= 0) {
          u = ((x - cx2) * invW) >> 8;
          inBox = u >= -256 && u <= 256;
        }
        const bool w = inBox && shape(kind, u, v);
        on = neg ? (w ? 0 : 1) : (w ? 1 : 0);
      }
    } else if (item == 2) {
      if (nd == 0) {
        on = SIN[(x * wk + itemT * wt) & 1023] > wth ? 1 : 0;
      } else {
        for (int i = 0; i < nd; i++) {
          const int32_t dd = (x << 8) - dp[i];
          if (dd > -(dw << 7) && dd < (dw << 7)) on = 1;
        }
      }
    } else if (item == 3) {
      on = 1;
    }
    if (!on && rn(stray) == 0) on = 2;
    if (x == stuckX) on = stuckOpen ? 3 : 0;
    if (on)
      for (int32_t j = 0; j < jw && x + j < W; j++) openV[x + j] = (uint8_t)on;
  }
  if (item == 2 && nd > 0) {
    for (int i = 0; i < nd; i++) {
      dp[i] += dv[i];
      if (dp[i] < 0) { dp[i] = -dp[i]; dv[i] = -dv[i]; }
      if (dp[i] > ((W - 1) << 8)) { dp[i] = ((W - 1) << 9) - dp[i]; dv[i] = -dv[i]; }
    }
  }
  if (item) {
    itemT++;
    if (itemT >= itemJ) {
      const int32_t was = item;
      item = 0;
      gap = was == 3 ? 0 : (mode == 1 || mode == 3) ? 6 + rn(16) : 3 + rn(14);
    }
  }
}

static void step() {
  T++;
  const int32_t slot = T % NA;
  if (stuckLeft > 0) {
    stuckLeft--;
    if (stuckLeft == 0) stuckX = -1;
  } else if (--nextStuck <= 0) {
    const int32_t sp = SP[nv];
    stuckX = (sp >> 1) + sp * rn((W - 1 - (sp >> 1)) / sp + 1);
    stuckOpen = rn(2);
    stuckLeft = 240 + rn(600);
    nextStuck = 1500 + rn(2400);
  }
  valves();
  for (int x = 0; x < W; x++) hist[x * NA + slot] = openV[x];
  const int32_t wkk = wk3 - 256;
  const int32_t aw = wkk < 0 ? -wkk : wkk;
  gustV += ((rn(513) - 256) * aw) >> 9;
  gustV = (gustV * 248) / 256;
  gust += gustV;
  gust = (gust * 250) / 256;
  wind += ((wkk * 7) - wind) >> 5;
  F[slot] = (wind >> 2) + ((gust * aw) >> 15);
  int32_t dL = 0;
  for (int32_t a = 1; a <= FALL; a++) dL += a * F[(T - a + 1 + NA * 4) % NA];
  const int32_t land = (T - FALL + NA * 4) % NA;
  for (int x = 0; x < W; x++) {
    if (hist[x * NA + land]) {
      const int32_t xx = x + ((dL + 32768) >> 16);
      if (xx >= 0 && xx < W) {
        wv[xx] -= 140;
        foam[xx] += 60;
        mist[xx] += 26;
      }
    }
  }
  for (int x = 0; x < W; x++) {
    const int32_t l = wh[x > 0 ? x - 1 : 0], r = wh[x < W - 1 ? x + 1 : W - 1];
    wv[x] += (l + r - 2 * wh[x]) / 8;
  }
  for (int x = 0; x < W; x++) {
    wv[x] = (wv[x] * 250) / 256;
    wh[x] += wv[x] / 2;
    wh[x] = (wh[x] * 254) / 256;
  }
  int32_t pf = foam[0], pm = mist[0];
  for (int x = 0; x < W; x++) {
    const int32_t nf = x < W - 1 ? foam[x + 1] : foam[x], nm = x < W - 1 ? mist[x + 1] : mist[x];
    const int32_t f = (pf + 2 * foam[x] + nf) >> 2, m = (pm + 2 * mist[x] + nm) >> 2;
    pf = foam[x];
    pm = mist[x];
    foam[x] = (f * 232) >> 8;
    mist[x] = (m * 250) >> 8;
  }
  for (int x = 0; x < W; x++) {
    int32_t d = wh[x] - whS[x];
    if (d > 24 || d < -24) whS[x] += d / 2;
    d = foam[x] - foamS[x];
    if (d > 3 || d < -3) foamS[x] += d / 2;
    d = mist[x] - mistS[x];
    if (d > 3 || d < -3) mistS[x] += d / 2;
  }
  hue = (hue + HUE_RATE) % (1536 << 8);
  pA = (pA + 120) & 262143;
  pB = (pB + 98) & 262143;
  pC = (pC + 90) & 262143;
  pD = (pD + 67) & 262143;
  pE = (pE + 44) & 262143;
  fog = 280 + (((int32_t)SIN[pE >> 8] * 200) >> 14);
  if ((T & 3) == 0) lamps();
}

static void lamps() {
  int32_t a[3];
  const int32_t hL = hue >> 8;
  const int32_t off = 520 + (((int32_t)SIN[pC >> 8] * 300) >> 14);
  const int32_t sat = 200 + (((int32_t)SIN[pD >> 8] * 30) >> 14);
  hsv(hL, sat, 255, a);
  for (int c = 0; c < 3; c++) lampL[c] = a[c];
  hsv(hL + off, sat, 255, a);
  for (int c = 0; c < 3; c++) lampR[c] = a[c];
  lxL = 16 + (((int32_t)SIN[pA >> 8] * 10) >> 14);
  lxR = 47 + (((int32_t)SIN[pB >> 8] * 10) >> 14);
  const int32_t span = lxR - lxL;
  for (int x = 0; x < W; x++) {
    int32_t u = ((x - lxL) * 256) / span;
    u = u < 0 ? 0 : u > 256 ? 256 : u;
    for (int c = 0; c < 3; c++) CX[x * 3 + c] = lampL[c] + (((lampR[c] - lampL[c]) * u) >> 8);
  }
}

static void first() {
  rs = rnd32() | 1u;
  rs = rs ^ (rnd32() & 0xffff0000u);
  nextStuck = 900 + rn(1800);
  hue = rn(1536) << 8;
  pA = rn(1024) << 8;
  pB = rn(1024) << 8;
  pC = rn(1024) << 8;
  pD = rn(1024) << 8;
  pE = rn(1024) << 8;
  mode = 0;
  lastMode = 0;
  modeLeft = 600 + rn(400);
  gap = 0;
}

static void reset() {
  T = 0;
  acc = 0;
  wind = gust = gustV = 0;
  mode = 0; modeLeft = 0; lastMode = -1;
  item = 0; itemT = 0; itemJ = 0; gap = 0;
  kind = 0; neg = 0; cx = 0; cx2 = -1; fw = 32; fh = 32; invW = 0; yaQ = 0; amax = 0;
  nd = 0; dw = 3; wk = 0; wt = 0; wth = 0;
  for (int i = 0; i < 3; i++) dp[i] = dv[i] = 0;
  stuckX = -1; stuckOpen = 0; stuckLeft = 0; nextStuck = 0;
  hue = 0;
  pA = pB = pC = pD = pE = 0;
  fog = 280;
  lxL = 16; lxR = 47;
  memset(openV, 0, sizeof(openV));
  for (int i = 0; i < NA; i++) F[i] = 0;
  for (int i = 0; i <= NA; i++) DR[i] = 0;
  for (int x = 0; x < W; x++) wh[x] = wv[x] = foam[x] = mist[x] = whS[x] = foamS[x] = mistS[x] = 0;
  if (hist) memset(hist, 0, (size_t)W * NA);
}

void setup() {
  consts();
  if (!hist) hist = (uint8_t*)PFMem::alloc((size_t)W * NA);
  if (!acc16) acc16 = (uint16_t*)PFMem::alloc((size_t)W * H * 3 * 2);
  init = 0;
  reset();
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &aimK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &valvesK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &windK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &shutterK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!hist || !acc16) return;
  setKnobs();
  if (!init) {
    init = 1;
    first();
    for (int t = 0; t < PREWARM; t++) step();
  }
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  acc += us;
  while (acc >= TICK_US) {
    acc -= TICK_US;
    step();
  }
}

static inline void add(int32_t i, int32_t r, int32_t g, int32_t b) {
  acc16[i] = (uint16_t)(acc16[i] + r);
  acc16[i + 1] = (uint16_t)(acc16[i + 1] + g);
  acc16[i + 2] = (uint16_t)(acc16[i + 2] + b);
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!init || !hist || !acc16) {
    for (int y = 0; y < FRAME_H; y++)
      for (int x = 0; x < FRAME_W; x++) PFCanvas::setPixel(x, y, 0, 0, 0);
    PFCanvas::present();
    return;
  }
  memset(acc16, 0, (size_t)W * H * 3 * 2);
  const int32_t fr = (acc * 256) / TICK_US;
  DR[0] = 0;
  for (int32_t a = 1; a <= NA; a++) DR[a] = DR[a - 1] + a * F[(T - a + 1 + NA * 4) % NA];
  const int32_t wkk = wk3 - 256;
  const int32_t aw = wkk < 0 ? -wkk : wkk;
  const int32_t E = sh < 256 ? sh : 256 + (sh - 256) * 3;
  const bool strobe = E < 256;
  const int32_t ph = strobe ? 0 : fr;
  const int32_t yA = 29 + ((61 * aim) >> 8);
  for (int32_t y = 0; y < H; y++) {
    const int32_t d = y - yA, ad = d < 0 ? -d : d;
    BM[y] = ad < 7 ? (7 - ad) * (7 - ad) * 3 : 0;
  }
  for (int32_t x = 0; x < W; x++) {
    const int32_t hb = x * NA;
    const int32_t cr = CX[x * 3], cg = CX[x * 3 + 1], cb = CX[x * 3 + 2];
    int32_t yUp = -1, qUp = 0, dUp = 0;
    for (int32_t a = 0; a < NA; a++) {
      const int32_t slot = (T - a + NA * 4) % NA;
      const int32_t k = hist[hb + slot];
      if (!k) {
        yUp = -1;
        continue;
      }
      const int32_t t0 = T - a;
      if (a < FALL) {
        const int32_t yq = YT[a] + (((YT[a + 1] - YT[a]) * ph) >> 8);
        const int32_t vq = YT[a + 1] - YT[a];
        const int32_t y = yq >> 8;
        const bool down = !strobe && a + 1 < NA && hist[hb + ((T - a - 1 + NA * 4) % NA)] != 0;
        const uint32_t hj = hash((uint32_t)x, (uint32_t)t0);
        const int32_t a1 = a > 0 ? a - 1 : 0;
        int32_t dx = DR[a] + (((DR[a + 1] - DR[a]) * ph) >> 8);
        int32_t dx1 = DR[a1] + (((DR[a1 + 1] - DR[a1]) * ph) >> 8);
        if (aw) {
          const uint32_t q = (uint32_t)(t0 >> 3);
          const int32_t r = t0 & 7;
          const int32_t n = ((int32_t)(hash((uint32_t)x, q) & 255) * (8 - r) + (int32_t)(hash((uint32_t)x, q + 1) & 255) * r) >> 3;
          dx += ((n - 128) * aw * a * a) >> 9;
          dx1 += ((n - 128) * aw * a1 * a1) >> 9;
        }
        const int32_t xi = x + ((dx + 32768) >> 16);
        const int32_t up = strobe ? -1 : yUp, qu = qUp, du = dUp;
        yUp = y;
        qUp = yq;
        dUp = dx;
        if (xi < 0 || xi >= W) continue;
        const int32_t kf = k == 2 ? 200 : 256;
        int32_t from, f0, df;
        if (up >= 0) {
          const int32_t dq = yq - qu;
          for (int32_t yy = up + 1; yy <= y && yy < YB; yy++) {
            if (yy < 0) continue;
            const int32_t xx = x + ((du + ((dx - du) * ((yy << 8) - qu)) / dq + 32768) >> 16);
            if (xx < 0 || xx >= W) continue;
            const int32_t l = (((LR[yy] * kf) >> 8) * 200) >> 8, bm = (BM[yy] * kf) >> 8;
            add((yy * W + xx) * 3, ((cr * l) >> 8) + bm, ((cg * l) >> 8) + bm, ((cb * l) >> 8) + bm);
          }
          from = y + 1;
          f0 = 0;
          df = 0;
        } else {
          from = (yq - ((vq * E) >> 8)) >> 8;
          df = y - from;
          f0 = df ? 70 : 220;
        }
        for (int32_t yy = from < 0 ? 0 : from; yy <= y && yy < YB; yy++) {
          const int32_t f = df ? f0 + (150 * (df - (y - yy))) / df : f0;
          const int32_t xx = x + ((dx + ((dx1 - dx) * (yq - (yy << 8))) / vq + 32768) >> 16);
          if (xx < 0 || xx >= W) continue;
          const int32_t l = (((LR[yy] * kf) >> 8) * f) >> 8, bm = (((BM[yy] * kf) >> 8) * f) >> 8;
          add((yy * W + xx) * 3, ((cr * l) >> 8) + bm, ((cg * l) >> 8) + bm, ((cb * l) >> 8) + bm);
        }
        if (!down && y < YB) {
          const int32_t g2 = k == 3 ? 70 : 22 + (int32_t)((hj >> 8) & 31);
          add((y * W + xi) * 3, g2, g2, g2);
        }
      } else {
        yUp = -1;
        const uint32_t hj = hash((uint32_t)t0, (uint32_t)(x + 977));
        if ((hj & 3) != 0) continue;
        const int32_t t = a - FALL;
        const int32_t v0 = 40 + (int32_t)((hj >> 4) & 127);
        const int32_t sx = x + ((DR[FALL] + 32768) >> 16), vx = (int32_t)((hj >> 12) & 15) - 7;
        const int32_t l = 150 - t * 10;
        for (int32_t b = 0; b < 2 && b <= t; b++) {
          const int32_t tb = t - b;
          const int32_t up = (v0 * tb - 3 * tb * tb) >> 8;
          if (up < 0) continue;
          const int32_t xi = sx + ((vx * tb) >> 4);
          const int32_t y = YB - 1 - up;
          if (xi < 0 || xi >= W || y < 0) continue;
          const int32_t lb = b ? l >> 1 : l, wb = b ? 12 : 30;
          add((y * W + xi) * 3, ((cr * lb) >> 8) + wb, ((cg * lb) >> 8) + wb, ((cb * lb) >> 8) + wb);
        }
      }
    }
  }
  for (int32_t y = GLOW_TOP; y < YB; y++) {
    const int32_t g = (GL[y - GLOW_TOP] * fog) >> 8;
    const int32_t i = YB - 1 - y;
    for (int32_t x = 0; x < W; x++) {
      int32_t l = g;
      if (i < MIST_TOP) {
        int32_t m = (((mistS[x] * MF[i]) >> 9) * fog) >> 8;
        m = m > 48 ? 48 + ((m - 48) >> 2) : m;
        l += m;
      }
      add((y * W + x) * 3, (CX[x * 3] * l) >> 8, (CX[x * 3 + 1] * l) >> 8, (CX[x * 3 + 2] * l) >> 8);
    }
  }
  for (int32_t x = 0; x < W; x++) {
    int32_t caus = (whS[x < W - 1 ? x + 1 : x] + whS[x > 0 ? x - 1 : x] - 2 * whS[x]) >> 2;
    caus = caus < -24 ? -24 : caus > 70 ? 70 : caus;
    const int32_t fo = foamS[x] > 255 ? 255 : foamS[x];
    for (int32_t y = YB; y < H; y++) {
      const int32_t dep = y - YB;
      int32_t l;
      if (dep == 0) l = 70 + (fo >> 1);
      else if (dep == 1) l = 40 + (fo >> 2);
      else {
        const int32_t dl = x - lxL, dr = x - lxR;
        const int32_t sp = 4 + ((H - y) >> 1);
        const int32_t gl = 220 - ((dl * dl) << 4) / (sp * sp);
        const int32_t gr = 220 - ((dr * dr) << 4) / (sp * sp);
        l = gl > gr ? gl : gr;
        l = l < 18 ? 18 : l;
        l = (l * (16 + dep)) >> 5;
        l += (caus * (16 - dep)) >> 4;
        l = l < 20 ? 20 : l > 255 ? 255 : l;
      }
      const int32_t w = dep <= 1 ? fo >> 2 : 0;
      add((y * W + x) * 3, ((CX[x * 3] * l) >> 8) + w, ((CX[x * 3 + 1] * l) >> 8) + w, ((CX[x * 3 + 2] * l) >> 8) + w);
    }
  }
  const int32_t sp = SP[nv], off = sp >> 1;
  for (int32_t y = 0; y < Y0; y++) {
    const int32_t v = BAR[y], u = y >= 2 ? 26 : 0;
    for (int32_t x = 0; x < W; x++) add((y * W + x) * 3, v + ((CX[x * 3] * u) >> 8), v + ((CX[x * 3 + 1] * u) >> 8), v + 4 + ((CX[x * 3 + 2] * u) >> 8));
  }
  const int32_t jw = JW[nv];
  for (int32_t x = off; x < W; x += sp) {
    for (int32_t j = 0; j < jw && x + j < W; j++) {
      const int32_t i = ((Y0 - 1) * W + x + j) * 3;
      if (openV[x + j]) add(i, 120 + (CX[(x + j) * 3] >> 2), 120 + (CX[(x + j) * 3 + 1] >> 2), 120 + (CX[(x + j) * 3 + 2] >> 2));
      else add(i, 30, 30, 34);
    }
  }
  for (int y = 0; y < H; y++) {
    for (int x = 0; x < W; x++) {
      const int i = (y * W + x) * 3;
      const int32_t r = acc16[i], g = acc16[i + 1], b = acc16[i + 2];
      PFCanvas::setPixel(x, y, (uint8_t)(r > 255 ? 255 : r), (uint8_t)(g > 255 ? 255 : g), (uint8_t)(b > 255 ? 255 : b));
    }
  }
  PFCanvas::present();
}
}  // namespace DropCurtain
