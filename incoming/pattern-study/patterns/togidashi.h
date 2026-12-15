// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Togidashi
// Author:  patternflow-lab
// Lineage: original, pattern round 514; togidashi maki-e, the Japanese lacquer technique in which gold sprinkled onto wet lacquer is buried under further coats and polished out again with charcoal until it lies flush, and negoro, black lacquer over red that wears through to the red with use
// Twin:    incoming/pattern-study/patterns/togidashi.js (the JavaScript is the source of truth)
//
// The device's copy of Togidashi, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Each LED keeps what lies on it: how much gold, how many coats of
// black over that gold, how many over the red, how wet it is and how dull
// the stone left it. A frame reads those five bytes, looks the gold's colour
// at its depth up in a table of 256 that is rebuilt only when Layers moves,
// and multiplies once. The lamp's reflection is worked out once a column and
// once a row and multiplied at each LED. The physics steps 20 ms at a time:
// the lacquer dries over the whole panel, the brush stamps one disc, the dust
// falls in one disc, the stone grinds in one disc of at most 29 by 29 LEDs,
// and a new coat passes about a row a step. The buffers come from PFMem,
// 80 KB; the statics come to about 15 KB. No libm call runs after setup(),
// and setup() itself uses none.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace Togidashi {
const char* NAME = "Togidashi";
const char* const KNOB_LABELS[4] = {"Brush", "Layers", "Polish", "Flakes"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int STEP = 20;
constexpr int COAT = 256;
constexpr int PREFILL = 5200;
constexpr int TRAIL = 20;

// knobs, opening where the Lab opens them
float brushK = 0.0f;
float layersK = 2.0f;
float polishK = 0.0f;
float flakesK = 0.06f;

static const int32_t T16[65] = {
    0, 53660, 55312, 56302, 57015, 57575, 58036, 58428, 58771, 59074, 59347, 59595, 59823, 60032, 60227, 60409,
    60580, 60741, 60893, 61037, 61175, 61305, 61430, 61550, 61664, 61775, 61881, 61983, 62082, 62177, 62269, 62359,
    62446, 62530, 62611, 62691, 62768, 62843, 62917, 62988, 63058, 63126, 63193, 63258, 63322, 63384, 63445, 63505,
    63563, 63620, 63677, 63732, 63786, 63839, 63892, 63943, 63993, 64043, 64092, 64140, 64187, 64233, 64279, 64324,
    64368,
};

static int32_t SIN[1024];
static uint8_t SQ[8192];
static uint8_t REDL[64];
static uint8_t EDGE[64];
static int32_t GCOL[256];
static uint8_t HLC[W];
static uint8_t HLR[H];
static int32_t TX[TRAIL], TY[TRAIL];
static uint8_t TV[TRAIL];
static int32_t RA[H]; // the step each row last had a coat
static const int32_t SM[8] = {0, 10, 40, 81, 128, 175, 216, 246}; // smoothstep over eight LEDs

uint8_t* GOLD = nullptr; // how much gold lies on each LED
uint16_t* GD = nullptr;  // how much black lies over that gold, COAT a coat
uint16_t* BK = nullptr;  // how much black lies over the red coat
uint8_t* WET = nullptr;  // how wet the lacquer is
uint8_t* MT = nullptr;   // the grey left by the stone
uint8_t* FM = nullptr;   // each LED's own grain of dust
uint8_t* FB = nullptr;   // and the flake it falls in, in two by two blocks
uint8_t* TH = nullptr;   // how thin the lacquer lies, a smooth field

static uint32_t rs = 1;
static bool built = false, first = true, filled = false, tabled = false;
static uint32_t tr = 0;
static int32_t acc = 0;
static int32_t now = 0;
static int32_t k1s = 0, k2s = 2048, k3s = 0, k4s = 0;
static int32_t glev = -1;
// the brush
static int32_t bmode = 0, bwait = 0, nstr = 3, jstr = 0, rq4b = 24, gap = 0, vel = 128;
static int32_t sx = 0, sy = 0, sa = 0, k0 = 0, ka = 0, kw = 0, kp = 0, kg = 0, len = 0;
static int32_t bx = 0, by = 0, ba = 0, bs = 0, ph = 0, tipx = 0, tipy = 0;
static bool drawn = false;
static int32_t tpos = 0;
// the coat
static int32_t cclock = 0, cfront = -1, cfrom = 0, cto = H, cend = 0;
// the stone
static int32_t pclock = 0, pleft = 0, px = 0, py = 0, pa = 0, pturn = 0, pr = 0;

static inline uint32_t rnd() {
  uint32_t x = rs;
  x ^= x << 13;
  x ^= x >> 17;
  x ^= x << 5;
  rs = x;
  return x;
}
static inline int32_t sinA(int32_t a) { return SIN[(a >> 6) & 1023]; }
static inline int32_t cosA(int32_t a) { return SIN[((a >> 6) + 256) & 1023]; }

static void tables() {
  // sine in Q14, from Bhaskara's rational approximation in integers
  for (int i = 0; i < 512; i++) {
    const int32_t v = i * (512 - i);
    const int32_t q = (int32_t)(((int64_t)v * 262144) / (1310720 - 4 * v));
    SIN[i] = q;
    SIN[i + 512] = -q;
  }
  // SQ[n] is the root of 4n in Q4
  int32_t r = 0;
  for (int n = 0; n < 8192; n++) {
    while ((r + 1) * (r + 1) <= 4 * n) r++;
    SQ[n] = r > 255 ? 255 : (uint8_t)r;
  }
  for (int i = 0; i < 64; i++) {
    const int32_t u = 63 - i;
    REDL[i] = (uint8_t)((u * u * 255) / 3969);
    const int32_t e = i >= 48 ? 0 : 48 - i;
    EDGE[i] = (uint8_t)((e * e * 255) / 2304);
  }
  tabled = true;
}

void setup() {
  if (!GOLD) GOLD = (uint8_t*)PFMem::alloc(W * H);
  if (!GD) GD = (uint16_t*)PFMem::alloc(W * H * sizeof(uint16_t));
  if (!BK) BK = (uint16_t*)PFMem::alloc(W * H * sizeof(uint16_t));
  if (!WET) WET = (uint8_t*)PFMem::alloc(W * H);
  if (!MT) MT = (uint8_t*)PFMem::alloc(W * H);
  if (!FM) FM = (uint8_t*)PFMem::alloc(W * H);
  if (!FB) FB = (uint8_t*)PFMem::alloc(W * H);
  if (!TH) TH = (uint8_t*)PFMem::alloc(W * H);
  if (!GOLD || !GD || !BK || !WET || !MT || !FM || !FB || !TH) return;
  if (!tabled) tables();
  rs = esp_random() | 1u;
  for (int i = 0; i < 8; i++) rnd();
  for (int i = 0; i < W * H; i++) {
    GOLD[i] = 0;
    GD[i] = 0;
    WET[i] = 0;
    MT[i] = 0;
    FM[i] = (uint8_t)(rnd() & 255);
    BK[i] = 3 * COAT;
  }
  for (int y = 0; y < H; y += 2) {
    for (int x = 0; x < W; x += 2) {
      const uint8_t f = (uint8_t)(rnd() & 255);
      FB[y * W + x] = f;
      FB[y * W + x + 1] = f;
      FB[(y + 1) * W + x] = f;
      FB[(y + 1) * W + x + 1] = f;
    }
  }
  // the lacquer lies unevenly: a smooth field on an eight LED lattice, read from the dust grains
  for (int y = 0; y < H; y++) {
    const int r0 = (y & ~7) * W;
    const int r1 = ((y + 8) & 127 & ~7) * W;
    const int32_t wy = SM[y & 7];
    for (int x = 0; x < W; x++) {
      const int c0 = x & ~7;
      const int c1 = (x + 8) & 63 & ~7;
      const int32_t wx = SM[x & 7];
      const int32_t top = (FM[r0 + c0] * (256 - wx) + FM[r0 + c1] * wx) >> 8;
      const int32_t bot = (FM[r1 + c0] * (256 - wx) + FM[r1 + c1] * wx) >> 8;
      TH[y * W + x] = (uint8_t)((top * (256 - wy) + bot * wy) >> 8);
    }
  }
  for (int i = 0; i < TRAIL; i++) {
    TX[i] = 0;
    TY[i] = 0;
    TV[i] = 0;
  }
  for (int y = 0; y < H; y++) RA[y] = 0;
  tpos = 0;
  glev = -1;
  bmode = 0;
  nstr = 3;
  jstr = 0;
  rq4b = 24;
  gap = 0;
  vel = 128;
  drawn = false;
  cfront = -1;
  cfrom = 0;
  cto = H;
  cend = 0;
  pleft = 0;
  cclock = 900 + (int32_t)(rnd() % 600u);
  pclock = 300 + (int32_t)(rnd() % 400u);
  bwait = 10;
  now = 0;
  tr = 0;
  acc = 0;
  k1s = 0;
  k2s = 2048;
  k3s = 0;
  k4s = 0;
  first = true;
  filled = false;
  built = true;
}

// the gold's colour at each depth, built when Layers moves
static void buildGold(int32_t lev) {
  glev = lev;
  const int32_t t16 = T16[lev];
  int32_t v = 16384;
  for (int d = 0; d < 256; d++) {
    const int32_t g = v >> 6;
    const int32_t m = d < 48 ? d : 48;
    const int32_t r = 236 - (m * 76) / 48;
    const int32_t gg = 184 - (m * 120) / 48;
    const int32_t b = 92 - (m * 78) / 48;
    GCOL[d] = ((r * g) >> 8) | (((gg * g) >> 8) << 10) | (((b * g) >> 8) << 20);
    v = (v * t16) >> 16;
    if (v < 16) v = 0;
  }
}

static void placeTip() {
  const int32_t o = jstr * gap - (((nstr - 1) * gap) >> 1);
  tipx = bx - ((sinA(ba) * o) >> 14);
  tipy = by + ((cosA(ba) * o) >> 14);
}

static void startLine() {
  bx = sx;
  by = sy;
  ba = sa;
  bs = 0;
  ph = kp;
  drawn = false;
  placeTip();
}

// a new drawing: a set of lines side by side along one bending path that comes in from an edge
static void newDrawing() {
  const int32_t u = (k1s + 4096) >> 5;
  rq4b = 9 + ((u * u * u * 71) >> 24);
  nstr = 6 - ((u * 5 + 128) >> 8);
  if (nstr < 1) nstr = 1;
  gap = (rq4b * 2 + 36) * 16;
  vel = 150 - ((u * 64) >> 8);
  const int32_t e = (int32_t)(rnd() & 3u);
  const int32_t t = (int32_t)(rnd() & 65535u);
  int32_t a = 0;
  if (e == 0) {
    sx = (4 + ((t * 56) >> 16)) << 8;
    sy = -2 * 256;
    a = 16384;
  } else if (e == 1) {
    sx = (4 + ((t * 56) >> 16)) << 8;
    sy = (H + 1) << 8;
    a = 49152;
  } else if (e == 2) {
    sx = -2 * 256;
    sy = (6 + ((t * 116) >> 16)) << 8;
    a = 0;
  } else {
    sx = (W + 1) << 8;
    sy = (6 + ((t * 116) >> 16)) << 8;
    a = 32768;
  }
  sa = (a + ((int32_t)(rnd() & 16383u) - 8192)) & 65535;
  k0 = (int32_t)(rnd() % 361u) - 180;
  ka = 120 + (int32_t)(rnd() % 260u);
  kw = 700 + (int32_t)(rnd() % 900u);
  kp = (int32_t)(rnd() & 65535u);
  kg = (rnd() & 7u) == 0 ? 3 + (int32_t)(rnd() % 4u) : 0;
  if (kg && (rnd() & 1u)) kg = -kg;
  len = (60 + (int32_t)(rnd() % 90u)) << 8;
  jstr = 0;
  startLine();
  bmode = 1;
}

// lay wet lacquer in a disc at the tip
static void stamp(int32_t rq4) {
  const int32_t cx = tipx >> 4;
  const int32_t cy = tipy >> 4;
  const int32_t ext = (rq4 >> 4) + 2;
  const int32_t x0 = (cx >> 4) - ext;
  const int32_t y0 = (cy >> 4) - ext;
  for (int32_t y = y0; y <= y0 + 2 * ext; y++) {
    if (y < 0 || y >= H) continue;
    const int32_t dy = y * 16 + 8 - cy;
    for (int32_t x = x0; x <= x0 + 2 * ext; x++) {
      if (x < 0 || x >= W) continue;
      const int32_t dx = x * 16 + 8 - cx;
      const int32_t d2 = dx * dx + dy * dy;
      if (d2 >= 32768) continue;
      const int32_t d = SQ[d2 >> 2];
      int32_t c = (rq4 + 8 - d) * 16;
      if (c <= 0) continue;
      if (c > 255) c = 255;
      const int i = y * W + x;
      if (c > WET[i]) WET[i] = (uint8_t)c;
    }
  }
}

// the dust that falls a little behind the brush sticks where the lacquer is wet
static void dust(int32_t cxq8, int32_t cyq8, int32_t rq4) {
  const int32_t cx = cxq8 >> 4;
  const int32_t cy = cyq8 >> 4;
  const int32_t rc = rq4 + 40;
  const int32_t rec = 65536 / rc;
  const int32_t ext = (rc >> 4) + 1;
  const int32_t x0 = (cx >> 4) - ext;
  const int32_t y0 = (cy >> 4) - ext;
  const int32_t c = (k4s + 4096) >> 5;
  const int32_t cc = c > 128 ? (c - 128) * 2 : 0;
  const int32_t tl = cc < 64 ? 0 : ((cc - 64) * 200) >> 8;
  const int32_t rate = 40 + ((c * 40) >> 8);
  for (int32_t y = y0; y <= y0 + 2 * ext; y++) {
    if (y < 0 || y >= H) continue;
    const int32_t dy = y * 16 + 8 - cy;
    for (int32_t x = x0; x <= x0 + 2 * ext; x++) {
      if (x < 0 || x >= W) continue;
      const int i = y * W + x;
      const int32_t w = WET[i];
      if (w < 48) continue;
      const int32_t dx = x * 16 + 8 - cx;
      const int32_t d2 = dx * dx + dy * dy;
      if (d2 >= 32768) continue;
      const int32_t d = SQ[d2 >> 2];
      if (d >= rc) continue;
      if (FB[i] < tl) continue;
      const int32_t fall = ((((rc - d) * rec) >> 8) * (256 - ((FM[i] * c) >> 10))) >> 8;
      if (GD[i] > 0) {
        GD[i] = 0;
        GOLD[i] = 0;
      }
      if (BK[i] < COAT) BK[i] = COAT;
      int32_t g = GOLD[i] + ((((fall * w) >> 8) * rate) >> 8);
      if (g > 255) g = 255;
      GOLD[i] = (uint8_t)g;
    }
  }
}

static void brush() {
  if (bmode == 0) {
    if (bwait > 0) {
      bwait--;
      return;
    }
    newDrawing();
  }
  const int32_t s8 = bs >> 8;
  int32_t k = k0 + ((ka * sinA(ph)) >> 14) + ((kg * s8 * s8) >> 6);
  if (k > 1600) k = 1600;
  if (k < -1600) k = -1600;
  const int32_t v = vel;
  ba = (ba + ((k * v) >> 8)) & 65535;
  ph = (ph + ((kw * v) >> 8)) & 65535;
  bx += (cosA(ba) * v) >> 14;
  by += (sinA(ba) * v) >> 14;
  bs += v;
  placeTip();
  const int32_t u = (bs << 8) / len;
  int32_t p = 256;
  if (u < 26) p = 90 + (u * 166) / 26;
  else if (u > 210) p = 256 - ((u - 210) * 170) / 46;
  if (p < 60) p = 60;
  const int32_t rq4 = (rq4b * p) >> 8;
  const bool inside = tipx > -(4 << 8) && tipx < (W + 4) << 8 && tipy > -(4 << 8) && tipy < (H + 4) << 8;
  if (inside) {
    stamp(rq4);
    drawn = true;
  }
  TX[tpos] = tipx;
  TY[tpos] = tipy;
  TV[tpos] = inside ? (uint8_t)rq4 : 0;
  tpos = (tpos + 1) % TRAIL;
  if (bs >= len || (!inside && drawn) || (!inside && bs > 40 << 8)) {
    jstr++;
    if (jstr >= nstr) {
      bmode = 0;
      bwait = 100 + (int32_t)(rnd() % 200u);
    } else {
      startLine();
    }
  }
}

static void coat() {
  if (cfront < 0) {
    cclock--;
    if (cclock <= 0) {
      // a coat is a band of half the panel or more, laid from its top edge down
      // over the row that has waited longest
      const int32_t span = 64 + (int32_t)(rnd() % 65u);
      int32_t yo = 0;
      for (int y = 1; y < H; y++)
        if (RA[y] < RA[yo]) yo = y;
      int32_t c0 = yo - (int32_t)(rnd() % (uint32_t)span);
      int32_t c1 = c0 + span;
      if (c0 < 0) c0 = 0;
      if (c1 > H) c1 = H;
      cfrom = c0;
      cto = c1;
      for (int32_t y = c0; y < c1; y++) RA[y] = now;
      cfront = c0 << 8;
      cclock = 750 + (int32_t)(rnd() % 350u);
    }
    return;
  }
  const int32_t r0 = cfront >> 8;
  cfront += 276;
  int32_t r1 = cfront >> 8;
  if (r1 > cto) r1 = cto;
  for (int32_t y = r0; y < r1; y++) {
    for (int x = 0; x < W; x++) {
      const int i = y * W + x;
      const int32_t b = BK[i] + COAT;
      BK[i] = (uint16_t)(b > 8 * COAT ? 8 * COAT : b);
      if (GOLD[i]) {
        const int32_t g = GD[i] + COAT;
        if (g > 8 * COAT) GOLD[i] = 0;
        GD[i] = (uint16_t)(GOLD[i] ? g : 0);
      }
    }
  }
  if ((cfront >> 8) >= cto + 10) {
    cfront = -1;
    cend = now;
  }
}

static void stone() {
  const int32_t u3 = (k3s + 4096) >> 5;
  if (pleft <= 0) {
    if (u3 < 16) return;
    pclock--;
    if (pclock > 0) return;
    pclock = 1700 - u3 * 4 + (int32_t)(rnd() % 500u);
    pleft = 260 + u3 + (int32_t)(rnd() % 200u);
    px = (8 + (int32_t)(rnd() % 48u)) << 8;
    py = (10 + (int32_t)(rnd() % 108u)) << 8;
    pa = (int32_t)(rnd() & 65535u);
    pturn = (int32_t)(rnd() % 301u) - 150;
    pr = 128 + ((u3 * 96) >> 8);
  }
  pleft--;
  pa = (pa + pturn) & 65535;
  px += (cosA(pa) * 80) >> 14;
  py += (sinA(pa) * 80) >> 14;
  if (px < 6 << 8) {
    pa = (32768 - pa) & 65535;
    px = 6 << 8;
  }
  if (px > (W - 6) << 8) {
    pa = (32768 - pa) & 65535;
    px = (W - 6) << 8;
  }
  if (py < 8 << 8) {
    pa = (65536 - pa) & 65535;
    py = 8 << 8;
  }
  if (py > (H - 8) << 8) {
    pa = (65536 - pa) & 65535;
    py = (H - 8) << 8;
  }
  const int32_t sc = (int32_t)(((uint32_t)now * 2731u) & 65535u);
  const int32_t cx = (px + ((cosA(sc) * 384) >> 14)) >> 4;
  const int32_t cy = (py + ((sinA(sc) * 384) >> 14)) >> 4;
  const int32_t rec = 65536 / pr;
  const int32_t rate = 2 + ((u3 * 14) >> 8);
  const int32_t ext = (pr >> 4) + 1;
  const int32_t x0 = (cx >> 4) - ext;
  const int32_t y0 = (cy >> 4) - ext;
  for (int32_t y = y0; y <= y0 + 2 * ext; y++) {
    if (y < 0 || y >= H) continue;
    const int32_t dy = y * 16 + 8 - cy;
    for (int32_t x = x0; x <= x0 + 2 * ext; x++) {
      if (x < 0 || x >= W) continue;
      const int32_t dx = x * 16 + 8 - cx;
      const int32_t d2 = dx * dx + dy * dy;
      if (d2 >= 32768) continue;
      const int32_t d = SQ[d2 >> 2];
      if (d >= pr) continue;
      const int32_t f = ((pr - d) * rec) >> 8;
      const int i = y * W + x;
      // it wears through first where the lacquer is thin
      int32_t hm = 224 + (TH[i] - 128) * 3;
      if (hm < 16) hm = 16;
      if (hm > 512) hm = 512;
      const int32_t cut = (f * rate * hm) >> 16;
      const int32_t m = (f * 220) >> 8;
      if (m > MT[i]) MT[i] = (uint8_t)m;
      if (cut <= 0) continue;
      BK[i] = (uint16_t)(BK[i] > cut ? BK[i] - cut : 0);
      if (GOLD[i]) {
        if (GD[i] > 0) GD[i] = (uint16_t)(GD[i] > cut ? GD[i] - cut : 0);
        else if (BK[i] == 0) GOLD[i] = (uint8_t)(GOLD[i] > cut ? GOLD[i] - cut : 0);
      }
    }
  }
}

static void step() {
  now++;
  const int32_t lev = (k2s + 32) >> 6;
  if (lev != glev) buildGold(lev > 64 ? 64 : lev);
  for (int i = 0; i < W * H; i++) {
    const uint8_t w = WET[i];
    if (w) WET[i] = w > 3 ? w - 3 : 0;
  }
  if ((now & 1) == 0) {
    for (int i = 0; i < W * H; i++)
      if (MT[i]) MT[i]--;
  }
  brush();
  const int32_t k = tpos;
  if (TV[k]) dust(TX[k], TY[k], TV[k]);
  coat();
  stone();
}

static void prefill() {
  for (int i = 0; i < PREFILL; i++) step();
  // the first frame has fresh gold on it and the brush at work
  for (int i = 0; i < 1500 && (cfront >= 0 || now - cend < 600 || cclock < 400 || bmode == 0); i++) step();
  if (bmode == 0) bwait = 0;
  filled = true;
}

static void advance(float dt) {
  if (!built || !GOLD || !GD || !BK || !WET || !MT || !FM || !FB || !TH) return;
  const float k1 = brushK < -1.0f ? -1.0f : brushK > 1.0f ? 1.0f : brushK;
  const float k2 = layersK < 0.0f ? 0.0f : layersK > 4.0f ? 4.0f : layersK;
  const float k3 = polishK < -1.0f ? -1.0f : polishK > 1.0f ? 1.0f : polishK;
  const float k4 = flakesK < -1.0f ? -1.0f : flakesK > 1.0f ? 1.0f : flakesK;
  tr += (uint32_t)(dt * 1000000.0f + 0.5f);
  uint32_t msu = tr / 1000u;
  if (msu > 250u) msu = 250u;
  tr -= (tr / 1000u) * 1000u;
  const int32_t ms = (int32_t)msu;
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
  PFParams::apply(input, 0, &brushK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &layersK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &polishK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &flakesK, -1.0f, 1.0f, 2.0f / 48.0f);
  advance(dt);
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!built || !GOLD || !GD || !BK || !WET || !MT || !FM || !FB || !TH) {
    PFCanvas::present();
    return;
  }
  if (!filled) advance(0.0f);
  const uint8_t* const gold = GOLD;
  const uint16_t* const gd = GD;
  const uint16_t* const bk = BK;
  const uint8_t* const wet = WET;
  const uint8_t* const mt = MT;
  const uint8_t* const fm = FM;
  const uint8_t* const fb = FB;
  const int32_t c4 = (k4s + 4096) >> 5;
  const int32_t fk = (c4 * c4) >> 6;
  // the lamp's reflection, a soft window that wanders over the lacquer
  const int32_t hx = 32 * 4 + ((SIN[(((uint32_t)now * 293u) >> 10) & 1023u] * 88) >> 14);
  const int32_t hy = 64 * 4 + ((SIN[((((uint32_t)now * 184u) >> 10) + 300u) & 1023u] * 210) >> 14);
  for (int x = 0; x < W; x++) {
    int32_t d = x * 4 + 2 - hx;
    if (d < 0) d = -d;
    d -= 30;
    HLC[x] = d <= 0 ? 255 : d >= 64 ? 0 : EDGE[d];
  }
  for (int y = 0; y < H; y++) {
    int32_t d = y * 4 + 2 - hy;
    if (d < 0) d = -d;
    d = (d >> 1) - 26;
    HLR[y] = d <= 0 ? 255 : d >= 64 ? 0 : EDGE[d];
  }
  const int32_t cf = cfront;
  const int32_t cf0 = cfrom;
  const int32_t cf1 = cto;
  const int32_t dk = tpos;
  const int32_t drq = TV[dk];
  const int32_t dcx = TX[dk] >> 6;
  const int32_t dcy = TY[dk] >> 6;
  const int32_t dext = (drq >> 2) + 14;
  const uint32_t sparkT = (uint32_t)(now >> 2);
  const int32_t spk = 3 + (c4 >> 6);
  for (int y = 0; y < H; y++) {
    const int32_t hr = HLR[y];
    int32_t sheen = 0;
    if (cf >= 0 && y >= cf0 && y < cf1) {
      const int32_t dd = (cf >> 8) - y;
      if (dd > 0 && dd < 10) sheen = (10 - dd) * 5;
    }
    for (int x = 0; x < W; x++) {
      const int i = y * W + x;
      const int32_t hl = (HLC[x] * hr) >> 8;
      const int32_t m = mt[i];
      int32_t base = ((hl * (255 - m)) >> 8) * 44 + m * 20;
      base >>= 8;
      int32_t r = base + sheen;
      int32_t g = r;
      int32_t b = r;
      const int32_t bkv = bk[i] + (fb[i] >> 1);
      if (bkv < COAT) {
        const int32_t rl = REDL[bkv >> 2];
        r += (rl * 128) >> 8;
        g += (rl * 22) >> 8;
        b += (rl * 16) >> 8;
      }
      int32_t gv = gold[i];
      if (gv) {
        // what the gold is: smooth powder, or dust that settles mottled, or flakes that lie two by two
        const int32_t n = (fm[i] * (256 - c4) + fb[i] * c4) >> 8;
        int32_t mg = 256 + (((n - 128) * fk) >> 8);
        if (mg < 24) mg = 24;
        gv = (gv * mg) >> 8;
        const int32_t di = gd[i] >> 4;
        const int32_t P = GCOL[di > 255 ? 255 : di];
        r += ((P & 1023) * gv) >> 8;
        g += (((P >> 10) & 1023) * gv) >> 8;
        b += ((P >> 20) * gv) >> 8;
        if (di < 8) {
          const int32_t sp = (((hl * (8 - di)) >> 3) * gv) >> 8;
          r += (sp * 60) >> 8;
          g += (sp * 56) >> 8;
          b += (sp * 44) >> 8;
          const int32_t phs = (int32_t)(((uint32_t)fb[i] * 3u + fm[i] + sparkT) & 255u);
          if (phs < spk) {
            const int32_t kk = 3 - (phs > 3 ? 3 : phs);
            r += 40 * kk;
            g += 36 * kk;
            b += 24 * kk;
          }
        }
      }
      // wet lacquer shines a little, and the drawing lacquer is red until the gold hides it
      const int32_t w = wet[i];
      if (w) {
        const int32_t s = (w * (10 + (hl >> 4))) >> 8;
        const int32_t e = (w * (256 - (gv > 255 ? 256 : gv))) >> 8;
        r += s + ((e * 120) >> 8);
        g += s + ((e * 26) >> 8);
        b += s + ((e * 14) >> 8);
      }
      if (r > 255) r = 255;
      if (g > 255) g = 255;
      if (b > 255) b = 255;
      PFCanvas::setPixel(x, y, (uint8_t)r, (uint8_t)g, (uint8_t)b);
    }
  }
  // the glitter of the falling dust
  if (drq) {
    const int32_t x0 = (dcx - dext) >> 2;
    const int32_t x1 = (dcx + dext) >> 2;
    const int32_t y0 = (dcy - dext) >> 2;
    const int32_t y1 = (dcy + dext) >> 2;
    const uint32_t t37 = sparkT * 37u;
    for (int32_t y = y0 < 0 ? 0 : y0; y <= (y1 >= H ? H - 1 : y1); y++) {
      for (int32_t x = x0 < 0 ? 0 : x0; x <= (x1 >= W ? W - 1 : x1); x++) {
        const uint32_t h = ((uint32_t)(x * 73 + y * 151) + t37) * 2654435761u >> 24;
        if (h < 10u) PFCanvas::setPixel(x, y, 255, 214, 140);
      }
    }
  }
  PFCanvas::present();
}
}  // namespace Togidashi
