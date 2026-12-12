// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Frosted Pane
// Author:  patternflow-lab
// Lineage: original, pattern round 435; a diffusing pane blurs what lies behind it in proportion to its distance, as a frosted shower door does
// Twin:    incoming/pattern-study/patterns/frosted-pane.js (the JavaScript is the source of truth)
//
// The device's copy of Frosted Pane, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integers, so this copy and the JavaScript draw the same
// LEDs. Up to twelve shapes are laid over the pane far to near. For each, a
// 128-step profile against the square of the distance to its spine is read
// from a 17 by 53 table of the blurred disc (the Rice distribution's CDF,
// worked out once off the panel), with the table's two rows for the shape's
// size blended once. Each LED in the shape's box, which turns with the shape,
// then costs two multiply-adds for the distance, one table read and three
// multiplies to lay the colour on, and a row stops where it leaves the shape.
// Shapes blurred by two LEDs or more are laid on buffers of half the panel's
// resolution, a quarter of the LEDs, and lifted onto the full ones once,
// before the first sharper shape. A shape pressed on the glass is laid twice,
// its sharp contact patch over its soft body. About 6 ms a frame on the board
// at the opening, and 10.4 ms with every knob at its maximum.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace FrostedPane {
const char* NAME = "Frosted Pane";
const char* const KNOB_LABELS[4] = {"Frost", "Crowd", "Lean", "Form"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = FRAME_W;
constexpr int H = FRAME_H;
constexpr int NMAX = 12;          // shapes kept, the Crowd knob shows the first three to twelve
constexpr int32_t TICK = 16667;   // the world steps 60 times a second
constexpr int WARM = 90;          // steps run before the first frame
constexpr int32_t SIG0 = 96;      // the least blur, 3/8 of an LED in Q8, so every edge is smooth
constexpr int32_t ZC = 5243;      // depth (Q16) under which a shape presses on the glass
constexpr int NPAL = 6;

// Gaussian blur of a disc, b = R/sigma at 17 rows 0..8 by 1/2 and t = (d - R)/sigma at 53 columns
// -8..5 by 1/4, out of 255
static const uint8_t COV[901] = {
  0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,
  30,30,30,30,30,30,30,30,30,30,30,30,30,30,30,30,30,30,30,30,30,30,30,30,30,30,30,30,30,30,30,29,27,23,19,14,10,7,5,3,2,1,0,0,0,0,0,0,0,0,0,0,0,
  100,100,100,100,100,100,100,100,100,100,100,100,100,100,100,100,100,100,100,100,100,100,100,100,100,100,100,100,100,98,91,81,68,55,42,30,21,14,8,5,3,1,1,0,0,0,0,0,0,0,0,0,0,
  172,172,172,172,172,172,172,172,172,172,172,172,172,172,172,172,172,172,172,172,172,172,172,172,172,172,172,169,161,148,131,111,91,71,53,38,26,17,10,6,3,2,1,0,0,0,0,0,0,0,0,0,0,
  220,220,220,220,220,220,220,220,220,220,220,220,220,220,220,220,220,220,220,220,220,220,220,220,220,218,212,201,186,168,147,124,101,79,59,42,29,19,12,7,4,2,1,0,0,0,0,0,0,0,0,0,0,
  244,244,244,244,244,244,244,244,244,244,244,244,244,244,244,244,244,244,244,244,244,244,244,243,239,233,224,212,196,177,155,131,107,84,63,45,31,20,12,7,4,2,1,0,0,0,0,0,0,0,0,0,0,
  252,252,252,252,252,252,252,252,252,252,252,252,252,252,252,252,252,252,252,252,252,252,250,248,244,238,229,216,200,181,159,135,110,87,65,47,32,21,13,8,4,2,1,1,0,0,0,0,0,0,0,0,0,
  254,254,254,254,254,254,254,254,254,254,254,254,254,254,254,254,254,254,254,254,254,253,252,249,245,239,231,219,203,184,162,138,113,89,67,48,33,22,13,8,4,2,1,1,0,0,0,0,0,0,0,0,0,
  255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,254,254,252,250,246,241,232,220,205,186,164,140,115,90,68,49,34,22,14,8,5,2,1,1,0,0,0,0,0,0,0,0,0,
  255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,254,254,253,250,247,241,233,221,206,187,165,141,116,92,69,50,35,23,14,8,5,2,1,1,0,0,0,0,0,0,0,0,0,
  255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,254,254,253,251,247,242,234,222,207,188,167,142,117,93,70,51,35,23,14,8,5,3,1,1,0,0,0,0,0,0,0,0,0,
  255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,254,254,253,251,247,242,234,223,208,189,168,143,118,94,71,51,35,23,15,9,5,3,1,1,0,0,0,0,0,0,0,0,0,
  255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,254,254,253,251,248,242,235,223,209,190,168,144,119,94,72,52,36,24,15,9,5,3,1,1,0,0,0,0,0,0,0,0,0,
  255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,254,253,251,248,243,235,224,209,191,169,145,120,95,72,52,36,24,15,9,5,3,1,1,0,0,0,0,0,0,0,0,0,
  255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,254,253,251,248,243,235,224,210,191,170,145,120,95,73,53,36,24,15,9,5,3,1,1,0,0,0,0,0,0,0,0,0,
  255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,254,253,251,248,243,235,224,210,192,170,146,121,96,73,53,37,24,15,9,5,3,1,1,0,0,0,0,0,0,0,0,0,
  255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,254,253,251,248,243,236,225,210,192,170,146,121,96,73,53,37,24,15,9,5,3,1,1,0,0,0,0,0,0,0,0,0};

static const uint8_t PAL[NPAL][15] = {
  {240, 64, 40, 40, 90, 240, 255, 196, 30, 20, 190, 170, 235, 100, 170},
  {40, 220, 210, 120, 240, 160, 255, 110, 90, 50, 110, 250, 250, 230, 90},
  {170, 90, 255, 255, 110, 200, 70, 210, 255, 220, 170, 255, 255, 200, 150},
  {170, 240, 60, 255, 220, 40, 255, 140, 40, 40, 210, 200, 250, 250, 220},
  {255, 90, 60, 255, 170, 60, 230, 50, 120, 255, 220, 150, 120, 80, 255},
  {120, 230, 200, 80, 160, 255, 230, 240, 250, 160, 120, 255, 80, 250, 150},
};
static const int32_t MILK[3] = {200, 214, 240};

static int32_t PAVG[NPAL * 3];
static int32_t PERS[257];
static int32_t GRAD[H];
static int32_t SIN[1024];

float frostK = 0.0f, crowdK = 2.0f, leanK = 0.0f, formK = 0.06f;  // where the Lab opens them

static bool inited = false;
static int32_t acc = 0;
static int32_t sx_[NMAX], sy_[NMAX], sx1[NMAX], sy1[NMAX], stx[NMAX], sty[NMAX], stt[NMAX];
static int32_t sz[NMAX], sz1[NMAX], stz[NMAX], szt[NMAX], stouch[NMAX];
static int32_t sr[NMAX], slm[NMAX], shm[NMAX], sre[NMAX], srh[NMAX], sang[NMAX], sav[NMAX];
static int32_t sci[NMAX], sop[NMAX], scr[NMAX], scg[NMAX], scb[NMAX];
static int32_t pc = 0, palT = 0, hzr = 0, hzg = 0, hzb = 0;
static int32_t k1V = 0, k2V = 8192, k3V = 0, k4V = 246;
static int ord[NMAX];
static int32_t zk[NMAX];

static int16_t* RB = nullptr;
static int16_t* GB = nullptr;
static int16_t* BB = nullptr;
// the far shapes, blurred by two LEDs or more, are laid at half the panel's resolution and lifted once
constexpr int W2 = W >> 1;
constexpr int H2 = H >> 1;
static int16_t* RH = nullptr;
static int16_t* GH = nullptr;
static int16_t* BH = nullptr;
static int32_t SQK[128];
static int32_t LUT[128];

static inline uint32_t rnd32() { return esp_random(); }
static inline int32_t rndInt(int32_t n) { return (int32_t)(((rnd32() >> 16) * (uint32_t)n) >> 16); }

static int32_t isqrt(int32_t n) {
  int32_t r = 0;
  int32_t b = 1 << 30;
  while (b > n) b >>= 2;
  while (b != 0) {
    if (n >= r + b) {
      n -= r + b;
      r = (r >> 1) + b;
    } else {
      r >>= 1;
    }
    b >>= 2;
  }
  return r;
}

void setup() {
  for (int p = 0; p < NPAL; p++)
    for (int c = 0; c < 3; c++) {
      int32_t s = 0;
      for (int k = 0; k < 5; k++) s += PAL[p][k * 3 + c];
      PAVG[p * 3 + c] = s / 5;
    }
  for (int i = 0; i <= 256; i++) PERS[i] = (4096 * 512) / (512 + i);
  for (int y = 0; y < H; y++) GRAD[y] = 300 - ((y * 150) >> 7);
  const int64_t ONE = 16777216;
  for (int i = 0; i <= 256; i++) {
    const int64_t x = ((int64_t)i * 26353590) / 256;
    const int64_t x2 = (x * x) / ONE;
    int64_t t = ONE - x2 / 72;
    t = ONE - ((x2 * t) / ONE) / 42;
    t = ONE - ((x2 * t) / ONE) / 20;
    t = ONE - ((x2 * t) / ONE) / 6;
    SIN[i] = (int32_t)((((x * t) / ONE) + 512) / 1024);
  }
  for (int j = 1; j <= 256; j++) SIN[256 + j] = SIN[256 - j];
  for (int j = 1; j < 512; j++) SIN[512 + j] = -SIN[j];
  for (int k = 0; k < 128; k++) SQK[k] = isqrt((2 * k + 1) * 65536);
  if (!RB) {
    RB = (int16_t*)PFMem::alloc(W * H * 2);
    GB = (int16_t*)PFMem::alloc(W * H * 2);
    BB = (int16_t*)PFMem::alloc(W * H * 2);
    RH = (int16_t*)PFMem::alloc(W2 * H2 * 2);
    GH = (int16_t*)PFMem::alloc(W2 * H2 * 2);
    BH = (int16_t*)PFMem::alloc(W2 * H2 * 2);
  }
  inited = false;
  acc = 0;
}

static void place(int i, int n) {
  int32_t best = -1;
  for (int c = 0; c < 3; c++) {
    const int32_t cx = 6 + rndInt(52);
    const int32_t cy = 6 + rndInt(116);
    int32_t m = 1 << 30;
    for (int j = 0; j < n; j++) {
      if (j == i) continue;
      const int32_t dx = cx - (stx[j] >> 16);
      const int32_t dy = cy - (sty[j] >> 16);
      const int32_t d = dx * dx + dy * dy;
      if (d < m) m = d;
    }
    if (m > best) {
      best = m;
      stx[i] = cx << 16;
      sty[i] = cy << 16;
    }
  }
}

static void initWorld() {
  pc = rndInt(NPAL);
  palT = 4200 + rndInt(4200);
  for (int i = 0; i < NMAX; i++) {
    place(i, i);
    sx_[i] = sx1[i] = stx[i];
    sy_[i] = sy1[i] = sty[i];
    stt[i] = 120 + rndInt(480);
    sr[i] = 1280 + rndInt(1920);
    slm[i] = 768 + rndInt(2304);
    shm[i] = 1843 + rndInt(942);
    sre[i] = rndInt(4096);
    srh[i] = rndInt(4096);
    sang[i] = rndInt(65536);
    const int32_t m = 8 + rndInt(24);
    sav[i] = rndInt(2) ? m : -m;
    sci[i] = rndInt(5);
    sop[i] = pc;
    scr[i] = PAL[pc][sci[i] * 3] << 8;
    scg[i] = PAL[pc][sci[i] * 3 + 1] << 8;
    scb[i] = PAL[pc][sci[i] * 3 + 2] << 8;
    if (i == 0) {
      sz[i] = sz1[i] = stz[i] = 0;
      szt[i] = 240 + rndInt(120);
      stouch[i] = 1;
    } else {
      sz[i] = sz1[i] = stz[i] = 5243 + rndInt(60293);
      szt[i] = 60 + rndInt(420);
      stouch[i] = 0;
    }
  }
  hzr = PAVG[pc * 3] * 10 + 18 * 256;
  hzg = PAVG[pc * 3 + 1] * 10 + 20 * 256;
  hzb = PAVG[pc * 3 + 2] * 10 + 26 * 256;
}

static void retarget(int i) {
  int touching = 0;
  for (int j = 0; j < NMAX; j++)
    if (j != i && stouch[j]) touching++;
  const int32_t k3 = k3V;
  const int32_t p = 737 + ((k3 * 491) >> 12);
  if (touching < 2 && rndInt(4096) < p) {
    stz[i] = 0;
    szt[i] = 420 + rndInt(240);
    stouch[i] = 1;
  } else {
    const int32_t u = rndInt(4096);
    const int32_t nearZ = (u * u) >> 12;
    const int32_t farZ = 4096 - (((4096 - u) * (4096 - u)) >> 12);
    const int32_t zz = k3 >= 0 ? u + (((nearZ - u) * k3) >> 12) : u + (((farZ - u) * -k3) >> 12);
    stz[i] = 5243 + ((zz * 60293) >> 12);
    szt[i] = 300 + rndInt(540);
    stouch[i] = 0;
  }
}

static void step() {
  if (--palT <= 0) {
    pc = (pc + 1 + rndInt(NPAL - 1)) % NPAL;
    palT = 4200 + rndInt(4200);
  }
  hzr += (PAVG[pc * 3] * 10 + 18 * 256 - hzr) >> 8;
  hzg += (PAVG[pc * 3 + 1] * 10 + 20 * 256 - hzg) >> 8;
  hzb += (PAVG[pc * 3 + 2] * 10 + 26 * 256 - hzb) >> 8;
  for (int i = 0; i < NMAX; i++) {
    if (--stt[i] <= 0) {
      place(i, (1023 + ((k2V * 576) >> 12)) >> 8);
      stt[i] = 360 + rndInt(600);
    }
    sx1[i] += (stx[i] - sx1[i]) >> 7;
    sx_[i] += (sx1[i] - sx_[i]) >> 7;
    sy1[i] += (sty[i] - sy1[i]) >> 7;
    sy_[i] += (sy1[i] - sy_[i]) >> 7;
    if (--szt[i] <= 0) retarget(i);
    sz1[i] += (stz[i] - sz1[i]) >> 6;
    sz[i] += (sz1[i] - sz[i]) >> 6;
    sang[i] = (sang[i] + sav[i]) & 65535;
    if (sz[i] > 49152) sop[i] = pc;
    const int c = sci[i] * 3;
    scr[i] += ((PAL[sop[i]][c] << 8) - scr[i]) >> 6;
    scg[i] += ((PAL[sop[i]][c + 1] << 8) - scg[i]) >> 6;
    scb[i] += ((PAL[sop[i]][c + 2] << 8) - scb[i]) >> 6;
  }
}

static int32_t clampI(int32_t v, int32_t lo, int32_t hi) { return v < lo ? lo : v > hi ? hi : v; }

static void readKnobs() {
  k1V = clampI(PFMath::ifloor(frostK * 4096.0f), -4096, 4096);
  k2V = clampI(PFMath::ifloor(crowdK * 4096.0f), 0, 16384);
  k3V = clampI(PFMath::ifloor(leanK * 4096.0f), -4096, 4096);
  k4V = clampI(PFMath::ifloor(formK * 4096.0f), -4096, 4096);
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &frostK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &crowdK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &leanK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &formK, -1.0f, 1.0f, 2.0f / 48.0f);
  readKnobs();
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  if (us > 100000) us = 100000;
  if (!inited) {
    inited = true;
    initWorld();
    for (int k = 0; k < WARM; k++) step();
  }
  acc += us;
  while (acc >= TICK) {
    acc -= TICK;
    step();
  }
}

// blurred coverage of a disc, 0..255. covSet blends the two table rows for a radius r8 and a blur s8
// (Q8 LEDs) into one row (Q8) in slot j, and cov reads slot j at distance d8 from the disc's middle
static int32_t CB[2 * 53], CINV[2], CR8[2], CS8[2];
static void covSet(int j, int32_t r8, int32_t s8) {
  const int32_t bq = (r8 << 9) / s8;
  int32_t row = 15 * 53;
  int32_t fr = 256;
  if (bq < 4096) {
    row = (bq >> 8) * 53;
    fr = bq & 255;
  }
  const int o = j * 53;
  for (int c = 0; c < 53; c++) {
    const int32_t a = COV[row + c];
    CB[o + c] = a * 256 + ((int32_t)COV[row + 53 + c] - a) * fr;
  }
  CINV[j] = (1 << 20) / s8;
  CR8[j] = r8;
  CS8[j] = s8;
}
static inline int32_t cov(int j, int32_t d8) {
  int32_t q = d8 - CR8[j] + (CS8[j] << 3);
  if (q < 0) q = 0;
  const int32_t cq = (q * CINV[j]) >> 10;
  int32_t col, fc;
  if (cq >= 13312) {
    col = 51;
    fc = 256;
  } else {
    col = cq >> 8;
    fc = cq & 255;
  }
  const int o = j * 53 + col;
  const int32_t a = CB[o];
  return (a * 256 + (CB[o + 1] - a) * fc) >> 16;
}

static void layer(int32_t sx4, int32_t sy4, int32_t r8, int32_t ri8, int32_t l8, int32_t s8, int32_t ang,
                  int32_t cr, int32_t cg, int32_t cb, int32_t w8, int32_t om, int lo) {
  const int32_t c8r = cr << 8;
  const int32_t c8g = cg << 8;
  const int32_t c8b = cb << 8;
  const int32_t dm8 = r8 + 3 * s8 + 64;
  const int32_t D2 = (dm8 * dm8) >> 8;
  const int32_t KM = (128 << 16) / D2;
  covSet(0, r8, s8);
  if (ri8) covSet(1, ri8, s8);
  // six blurs past the hole's edge the hole no longer shows
  const int32_t hz = ri8 ? ri8 + 6 * s8 : 0;
  for (int k = 0; k < 128; k++) {
    const int32_t d8 = (SQK[k] * dm8) >> 12;
    int32_t v = cov(0, d8);
    if (d8 < hz) v -= cov(1, d8);
    v = (v * w8) >> 8;
    LUT[k] = v < 0 ? 0 : v > 255 ? 255 : v;
  }
  const int32_t a10 = ang >> 6;
  const int32_t ca = SIN[(a10 + 256) & 1023];
  const int32_t sa = SIN[a10];
  // the box round a bar turned by ang: its half length shows across by cos and down by sin
  const int32_t ex4 = (dm8 + ((l8 * (ca < 0 ? -ca : ca)) >> 14)) >> 4;
  const int32_t ey4 = (dm8 + ((l8 * (sa < 0 ? -sa : sa)) >> 14)) >> 4;
  int32_t xa = (sx4 - ex4) >> 4;
  int32_t xb = ((sx4 + ex4) >> 4) + 1;
  int32_t ya = (sy4 - ey4) >> 4;
  int32_t yb = ((sy4 + ey4) >> 4) + 1;
  if (xa < 0) xa = 0;
  if (ya < 0) ya = 0;
  if (xb > W - 1) xb = W - 1;
  if (yb > H - 1) yb = H - 1;
  if (xa > xb || ya > yb) return;
  const int32_t l4 = l8 >> 4;
  const int sh = lo;
  if (sh) {
    xa &= ~1;
    ya &= ~1;
  }
  int16_t* const R = sh ? RH : RB;
  int16_t* const G = sh ? GH : GB;
  int16_t* const B = sh ? BH : BB;
  const int stp = 1 << sh;
  const int32_t half = 8 << sh;
  const int32_t dca = ca << (4 + sh);
  const int32_t dsa = sa << (4 + sh);
  for (int32_t y = ya; y <= yb; y += stp) {
    const int32_t dy4 = (y << 4) + half - sy4;
    const int32_t dx4 = (xa << 4) + half - sx4;
    int32_t uq = dx4 * ca + dy4 * sa;
    int32_t vq = dy4 * ca - dx4 * sa;
    const int ob = sh ? (y >> 1) * W2 : y * W;
    // a row crosses the shape once, so it ends where it first comes back out
    bool inn = false;
    for (int32_t x = xa; x <= xb; x += stp, uq += dca, vq -= dsa) {
      const int32_t u4 = uq >> 14;
      const int32_t v4 = vq >> 14;
      int32_t e = (u4 < 0 ? -u4 : u4) - l4;
      if (e < 0) e = 0;
      const int32_t d2 = e * e + v4 * v4;
      if (d2 >= D2) {
        if (inn) break;
        continue;
      }
      inn = true;
      const int32_t a = LUT[(d2 * KM) >> 16];
      if (!a) continue;
      const int o = ob + (x >> sh);
      R[o] += ((c8r - R[o] * om) * a) >> 16;
      G[o] += ((c8g - G[o] * om) * a) >> 16;
      B[o] += ((c8b - B[o] * om) * a) >> 16;
    }
  }
}

// the pane's own glow, on the full buffers or the half ones
static void ground(int lo) {
  const int32_t hr = hzr >> 8;
  const int32_t hg = hzg >> 8;
  const int32_t hb = hzb >> 8;
  const int w = lo ? W2 : W;
  const int h = lo ? H2 : H;
  int16_t* const R = lo ? RH : RB;
  int16_t* const G = lo ? GH : GB;
  int16_t* const B = lo ? BH : BB;
  for (int y = 0; y < h; y++) {
    const int32_t g = lo ? (GRAD[2 * y] + GRAD[2 * y + 1]) >> 1 : GRAD[y];
    const int16_t r = (int16_t)((hr * g) >> 8);
    const int16_t gg = (int16_t)((hg * g) >> 8);
    const int16_t b = (int16_t)((hb * g) >> 8);
    const int o = y * w;
    for (int x = 0; x < w; x++) {
      R[o + x] = r;
      G[o + x] = gg;
      B[o + x] = b;
    }
  }
}

// the half buffers onto the full ones, each LED 9/16 its own cell, 3/16 each of the two beside it and 1/16 the
// corner: down first into one row of cells, then across into two LEDs a cell
static int32_t TR[W2], TG[W2], TB[W2];
static void lift() {
  for (int y = 0; y < H; y++) {
    const int c0 = y >> 1;
    int c1 = (y & 1) ? c0 + 1 : c0 - 1;
    if (c1 < 0) c1 = 0;
    if (c1 > H2 - 1) c1 = H2 - 1;
    const int p = c0 * W2;
    const int q = c1 * W2;
    for (int e = 0; e < W2; e++) {
      TR[e] = 3 * RH[p + e] + RH[q + e];
      TG[e] = 3 * GH[p + e] + GH[q + e];
      TB[e] = 3 * BH[p + e] + BH[q + e];
    }
    int o = y * W;
    for (int e = 0; e < W2; e++, o += 2) {
      const int el = e > 0 ? e - 1 : 0;
      const int er = e < W2 - 1 ? e + 1 : W2 - 1;
      const int32_t r3 = 3 * TR[e];
      const int32_t g3 = 3 * TG[e];
      const int32_t b3 = 3 * TB[e];
      RB[o] = (int16_t)((r3 + TR[el]) >> 4);
      GB[o] = (int16_t)((g3 + TG[el]) >> 4);
      BB[o] = (int16_t)((b3 + TB[el]) >> 4);
      RB[o + 1] = (int16_t)((r3 + TR[er]) >> 4);
      GB[o + 1] = (int16_t)((g3 + TG[er]) >> 4);
      BB[o + 1] = (int16_t)((b3 + TB[er]) >> 4);
    }
  }
}

static int32_t zeff(int32_t z, int32_t k3) {
  const int32_t u = z >> 4;
  const int32_t t = k3 >= 0 ? (u * u) >> 12 : 4096 - (((4096 - u) * (4096 - u)) >> 12);
  const int32_t m = k3 >= 0 ? k3 : -k3;
  return (u + (((t - u) * m) >> 12)) << 4;
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  const int32_t k1 = k1V;
  const int32_t smax = k1 <= 0 ? 1792 + ((k1 * 1664) >> 12) : 1792 + ((k1 * 2304) >> 12);
  const int32_t cnt8 = 768 + ((k2V * 576) >> 12);
  const int32_t f = (k4V + 4096) >> 1;
  // a shape the Crowd knob has only part let in waits further back in the haze, by as much as it is not yet in
  for (int i = 0; i < NMAX; i++) {
    const int32_t w8 = clampI(cnt8 - (i << 8), 0, 256);
    zk[i] = sz[i] + ((65536 - sz[i]) >> 8) * (256 - w8);
  }
  for (int i = 0; i < NMAX; i++) {
    int j = i;
    while (j > 0 && zk[ord[j - 1]] < zk[i]) {
      ord[j] = ord[j - 1];
      j--;
    }
    ord[j] = i;
  }
  // 0 before anything is laid, 1 while the far shapes go on the half buffers, 2 once they are lifted
  int ph = 0;
  for (int n = 0; n < NMAX; n++) {
    const int i = ord[n];
    int32_t w8 = cnt8 - (i << 8);
    if (w8 <= 0) continue;
    if (w8 > 256) w8 = 256;
    const int32_t z = zeff(zk[i], k3V);
    const int32_t pers = PERS[z >> 8];
    const int32_t sx4 = (2097152 + ((((sx_[i] - 2097152) >> 4) * pers) >> 8)) >> 12;
    const int32_t sy4 = (4194304 + ((((sy_[i] - 4194304) >> 4) * pers) >> 8)) >> 12;
    const int32_t cc = z < ZC ? ((ZC - z) << 12) / ZC : 0;
    const int32_t r8 = (sr[i] * pers) >> 12;
    const int32_t fe = clampI(2 * f - sre[i], 0, 4096);
    const int32_t l8 = (((slm[i] * fe) >> 12) * pers) >> 12;
    // no hoops below Form 0.2; above it each shape opens at its own point, all of them by 1
    const int32_t fh = clampI((f - 2458 - ((srh[i] * 1126) >> 12)) * 8, 0, 4096);
    int32_t ri8 = (r8 * ((shm[i] * fh) >> 12)) >> 12;
    if (ri8 > r8 - 640) ri8 = r8 - 640;
    if (ri8 < 256) ri8 = 0;
    const int32_t s8 = SIG0 + (((smax - SIG0) * ((z >> 4) + 205)) >> 12);
    const int32_t mix = clampI(((s8 - SIG0) * 1086) >> 10, 0, 1843);
    int32_t cr = scr[i] >> 8;
    int32_t cg = scg[i] >> 8;
    int32_t cb = scb[i] >> 8;
    cr += ((MILK[0] - cr) * mix) >> 12;
    cg += ((MILK[1] - cg) * mix) >> 12;
    cb += ((MILK[2] - cb) * mix) >> 12;
    int32_t gq = (s8 << 8) / r8;
    if (gq > 256) gq = 256;
    const int32_t gain = 256 + gq;
    int32_t om = 256 - ((z * 5) >> 10);
    if (om < 0) om = 0;
    const int lo = ph != 2 && s8 >= 512 ? 1 : 0;
    if (ph == 0) {
      ground(lo);
      ph = lo ? 1 : 2;
    } else if (ph == 1 && !lo) {
      lift();
      ph = 2;
    }
    layer(sx4, sy4, r8, ri8, l8, s8, sang[i], cr, cg, cb, (w8 * gain) >> 8, om, lo);
    if (cc) {
      const int32_t k = (cc * 3) >> 2;
      int32_t po, pi;
      if (ri8) {
        const int32_t mid = (r8 + ri8) >> 1;
        po = mid + (((r8 - mid) * k) >> 12);
        pi = mid - (((mid - ri8) * k) >> 12);
      } else {
        po = (r8 * k) >> 12;
        pi = 0;
      }
      if (po - pi > 64) {
        if (ph == 1) {
          lift();
          ph = 2;
        }
        const int32_t pr = clampI(cr + ((cr * cc) >> 14), 0, 255);
        const int32_t pg = clampI(cg + ((cg * cc) >> 14), 0, 255);
        const int32_t pb = clampI(cb + ((cb * cc) >> 14), 0, 255);
        layer(sx4, sy4, po, pi, l8, SIG0, sang[i], pr, pg, pb, w8, 256, 0);
      }
    }
  }
  if (ph == 0) ground(0);
  else if (ph == 1) lift();
  for (int y = 0, o = 0; y < H; y++)
    for (int x = 0; x < W; x++, o++) {
      int32_t r = RB[o];
      int32_t g = GB[o];
      int32_t b = BB[o];
      // light that has piled up past full keeps its colour and comes down whole
      const int32_t m = r > g ? (r > b ? r : b) : g > b ? g : b;
      if (m > 255) {
        const int32_t q = (255 << 12) / m;
        r = (r * q) >> 12;
        g = (g * q) >> 12;
        b = (b * q) >> 12;
      }
      PFCanvas::setPixel(x, y, r, g, b);
    }
  PFCanvas::present();
}
}  // namespace FrostedPane
