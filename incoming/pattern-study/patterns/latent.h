// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Latent
// Author:  patternflow-lab
// Lineage: original, pattern round 449; the breath test for latent fingermarks, where condensation shows grease that is invisible on dry glass
// Twin:    incoming/pattern-study/patterns/latent.js (the JavaScript is the source of truth)
//
// The device's copy of Latent, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste
// it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integers, so this copy and the JavaScript draw the same
// LEDs. A step lays each growing breath's dome into a 32 by 64 grid of fog
// cells through a reciprocal and a table, raises the cold band along the
// bottom edge column by column, walks each finger in four quarter steps and
// presses a 5 by 5 LED dab of grease from a table at every quarter LED of
// its path, thins every fog cell by the dry rate while counting the fogged
// ones, and every 26 steps wears every LED's grease down one level. A frame
// turns each fog cell into how much it scatters (one table read and a
// multiply), adds the three lamps' wide glow into each cell inside their
// reach, and works out the lamps' sharp cores only on the few rows they
// touch. Each LED then blends four cells of fog and glow, and only an LED
// under fog reads its grease through a 256-entry table: no grease lays the
// fog whole, full grease leaves the glass clear, and only the rest mixes.
// The fog (8 KB), grease (8 KB), the glass's unevenness (4 KB), the frame's
// fog (8 KB) and the cells' glow (12 KB) are allocated once in setup(),
// which also builds every table. No libm call runs, and nothing is
// allocated after setup().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace Latent {
const char* NAME = "Latent";
const char* const KNOB_LABELS[4] = {"Hand", "Breath", "Dry", "Memory"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = FRAME_W;
constexpr int H = FRAME_H;
constexpr int FW = 32;  // the fog is kept in 2 by 2 LED cells
constexpr int FH = 64;
constexpr int FN = FW * FH;
constexpr int32_t TICK = 33333;  // microseconds a step
constexpr int WARM = 1500;       // steps run before the first frame: 50 s
constexpr int AGEP = 26;         // every this many steps the grease on the glass wears down one level
constexpr int NBR = 8;           // breaths growing at once, at most
constexpr int NFI = 2;           // fingers drawing at once
constexpr int NLI = 3;           // lamps behind the glass

constexpr int32_t BR2 = 409600;  // a lamp's glow in fog is gone 40 LEDs out
constexpr int32_t CR2 = 1474;    // its sharp core 2.4 LEDs out

// the lamps: the ring of colours each one drifts round out of 255, where each wanders and how far, and how fast, in phase per step
static const int32_t PAL[18] = {255, 150, 52, 255, 70, 120, 170, 80, 255, 60, 120, 255, 40, 200, 200, 255, 210, 150};
static const int32_t LCX[3] = {21, 42, 30};
static const int32_t LCY[3] = {24, 66, 106};
static const int32_t LAX[3] = {20, 19, 22};
static const int32_t LAY[3] = {30, 38, 28};
static const int32_t LRX[3] = {431, 337, 509};
static const int32_t LRY[3] = {283, 397, 223};
static const int32_t LRI[3] = {613, 787, 457};
static const int32_t LRC[3] = {149, 113, 181};
// the fog's own colour where no lamp reaches it, and the dark of clear glass, in 0..2047
static const int32_t AMB[3] = {118, 134, 172};
static const int32_t BASE[3] = {6, 8, 18};
// the hand's four ways of moving, at Hand -1, -1/3, 1/3 and 1 (see the JavaScript)
static const int32_t HAND[4][6] = {
    {16, 0, 150, 48000, 256, 0},
    {58, 0, 82, 37500, 0, 0},
    {29, 80, 80, 52000, 0, 0},
    {0, 26, 26, 31000, 0, 48},
};
// how fast the fog dries, out of 4096 of thickness a step, over Dry in eighths
static const int32_t DRY[9] = {14, 18, 24, 31, 40, 52, 70, 98, 140};
// the oldest grease that still keeps the fog off, over Memory in sixteenths
static const int32_t THR[17] = {236, 205, 180, 160, 142, 126, 112, 99, 87, 76, 66, 56, 46, 37, 28, 18, 8};

static int16_t SIN[1024];
static uint8_t TONE[2048];
static int16_t FOGV[512];
static int16_t DOME[1025];
static uint8_t GREASE[576];
static int16_t BLOOM[800];
static int16_t CORE[369];

static int32_t* F = nullptr;    // fog thickness, 4096 is full
static uint8_t* G = nullptr;    // grease, 255 fresh
static int16_t* TEX = nullptr;  // the glass's own unevenness, 200..256
static int32_t* CFV = nullptr;  // one frame's fog by cell
static int16_t* CB = nullptr;   // one frame's lamp glow by cell, red, green, blue

static uint32_t seed = 1;
static int32_t bx[NBR], by[NBR], br[NBR], bt[NBR], ba[NBR];
static int32_t fon[NFI], fx[NFI], fy[NFI], fh[NFI], fp[NFI], fl[NFI], fn[NFI], fd[NFI], fox[NFI], foy[NFI];
static int32_t lx[NLI], ly[NLI], li[NLI], lp[NLI * 4], lc[NLI * 3];
static int32_t age = 0, bwait = 0, swait = 0, wwait = 0;
static int32_t wx = 0, wy = 0, wdx = 0, wdy = 0, wt = 0;
static int32_t cp1 = 0, cp2 = 0, cp3 = 0;
static int32_t cov = 0;
static int32_t k1V = 0, k2V = 8192, k3V = 0, k4V = 245;
static int32_t tacc = 0;
static bool inited = false;
static int32_t HP[6];
static int32_t VIS[256];
static int32_t VF[FW], V0[FW], V1[FW], V2[FW];
static int32_t RC0[W], RC1[W], RC2[W];
static int32_t LC[NLI * 3];

float handK = 0.0f, breathK = 2.0f, dryK = 0.0f, memoryK = 0.06f;  // where the Lab opens them

static inline uint32_t rnd32() { return esp_random(); }
static inline uint32_t nextR() {
  uint32_t s = seed;
  s ^= s << 13;
  s ^= s >> 17;
  s ^= s << 5;
  seed = s;
  return s;
}
static inline int32_t rndInt(int32_t n) { return (int32_t)(((nextR() >> 16) * (uint32_t)n) >> 16); }
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }
static int32_t clampI(int32_t v, int32_t lo, int32_t hi) { return v < lo ? lo : v > hi ? hi : v; }
// a phase is 2^20 to a turn
static inline int32_t sinP(int32_t p) { return SIN[(p >> 10) & 1023]; }
static inline int32_t cosP(int32_t p) { return SIN[((p >> 10) + 256) & 1023]; }
// a triangle wave in Q14 with the sine's phase
static inline int32_t triP(int32_t p) {
  const int32_t u = (p >> 4) & 65535;
  if (u < 16384) return u;
  if (u < 49152) return 32768 - u;
  return u - 65536;
}

void setup() {
  {
    // sine in Q14 from a Taylor series in Q24 integers, the same steps as the JavaScript
    const int64_t ONE = 16777216;
    for (int i = 0; i <= 256; i++) {
      const int64_t x = ((int64_t)i * 26353590) / 256;
      const int64_t x2 = (x * x) / ONE;
      int64_t t = ONE - x2 / 72;
      t = ONE - ((x2 * t) / ONE) / 42;
      t = ONE - ((x2 * t) / ONE) / 20;
      t = ONE - ((x2 * t) / ONE) / 6;
      SIN[i] = (int16_t)((((x * t) / ONE) + 512) / 1024);
    }
    for (int j = 1; j <= 256; j++) SIN[256 + j] = SIN[256 - j];
    for (int j = 1; j < 512; j++) SIN[512 + j] = (int16_t)(-SIN[j]);
  }
  // light to the LED, 0..2047 to 0..255: straight at first, then bending over so a bright bloom does not clip
  for (int32_t i = 0; i < 2048; i++) TONE[i] = (uint8_t)((i * 255 * 2648) / (2048 * (i + 600)));
  // how much a cell of fog scatters, 0..256, by its thickness in sixteenths of 4096
  for (int32_t i = 0; i < 512; i++) {
    const int32_t s = imin(256, (i * 16 * 256) / 3200);
    FOGV[i] = (int16_t)((s * (512 - s)) >> 8);
  }
  // a breath's dome by squared distance over squared radius in 1024ths
  for (int32_t q = 0; q <= 1024; q++) DOME[q] = (int16_t)(1024 - q);
  // the grease a fingertip leaves, by squared distance in sixteenths of an LED
  for (int32_t d = 0; d < 576; d++) {
    int32_t g = 0;
    if (d < 256)
      g = 255;
    else if (d < 576)
      g = 255 - ((d - 256) * 255) / 320;
    GREASE[d] = (uint8_t)g;
  }
  // a lamp's light scattered by fog, and seen sharp through clear glass
  for (int32_t i = 0; i < 800; i++) {
    const int32_t q = 4096 - (i * 4096) / 800;
    BLOOM[i] = (int16_t)((((q * q) >> 12) * q) >> 12);
  }
  for (int32_t i = 0; i < 369; i++) {
    const int32_t q = 4096 - (i * 4096) / 369;
    CORE[i] = (int16_t)((q * q) >> 12);
  }
  if (!F) {
    F = (int32_t*)PFMem::alloc(FN * sizeof(int32_t));
    G = (uint8_t*)PFMem::alloc(W * H);
    TEX = (int16_t*)PFMem::alloc(FN * sizeof(int16_t));
    CFV = (int32_t*)PFMem::alloc(FN * sizeof(int32_t));
    CB = (int16_t*)PFMem::alloc(FN * 3 * sizeof(int16_t));
  }
  if (F) memset(F, 0, FN * sizeof(int32_t));
  if (G) memset(G, 0, W * H);
}

static void initWorld() {
  seed = rnd32() | 1u;
  for (int i = 0; i < FN; i++) TEX[i] = (int16_t)(200 + rndInt(57));
  for (int l = 0; l < NLI * 4; l++) lp[l] = rndInt(1024) << 10;
  bwait = 10 + rndInt(40);
  swait = 600 + rndInt(1500);
  wwait = 1200 + rndInt(2400);
  cp1 = rndInt(1024) << 10;
  cp2 = rndInt(1024) << 10;
  cp3 = rndInt(1024) << 10;
  cov = 0;
}

// a breath: three lobes round (x, y) in sixteenths of an LED, radius r, laying thickness a over n steps
static void breathe(int32_t x, int32_t y, int32_t r, int32_t a, int32_t n) {
  for (int k = 0; k < 3; k++) {
    int s = -1;
    for (int j = 0; j < NBR; j++)
      if (bt[j] <= 0) {
        s = j;
        break;
      }
    if (s < 0) return;
    const int32_t rr = (r * (176 + rndInt(80))) >> 8;
    bx[s] = x + (((rndInt(512) - 256) * r) >> 9);
    by[s] = y + (((rndInt(512) - 256) * r) >> 9);
    br[s] = rr;
    bt[s] = n;
    ba[s] = a / n;
  }
}

// one more step of each breath that is still growing
static void grow() {
  for (int j = 0; j < NBR; j++) {
    if (bt[j] <= 0) continue;
    bt[j]--;
    const int32_t r = br[j];
    const int32_t r2 = r * r;
    const int32_t inv = 1073741824 / r2;
    const int32_t a = ba[j];
    const int32_t cx0 = imax(0, (bx[j] - r) >> 5);
    const int32_t cx1 = imin(FW - 1, (bx[j] + r) >> 5);
    const int32_t cy0 = imax(0, (by[j] - r) >> 5);
    const int32_t cy1 = imin(FH - 1, (by[j] + r) >> 5);
    for (int32_t cy = cy0; cy <= cy1; cy++) {
      const int32_t dy = cy * 32 + 16 - by[j];
      const int32_t dy2 = dy * dy;
      if (dy2 >= r2) continue;
      for (int32_t cx = cx0; cx <= cx1; cx++) {
        const int32_t dx = cx * 32 + 16 - bx[j];
        const int32_t d2 = dx * dx + dy2;
        if (d2 >= r2) continue;
        const int32_t q = (d2 * inv) >> 20;
        const int i = cy * FW + cx;
        const int32_t f = F[i] + ((a * DOME[q]) >> 10);
        F[i] = f > 8191 ? 8191 : f;
      }
    }
  }
}

// a finger lands at (x, y) in LEDs
static void touch(int32_t x, int32_t y) {
  for (int f = 0; f < NFI; f++) {
    if (fon[f]) continue;
    fon[f] = 1;
    fx[f] = x << 8;
    fy[f] = y << 8;
    fh[f] = rndInt(1024) << 10;
    fp[f] = 0;
    fl[f] = 75 + rndInt(75);
    fn[f] = 0;
    fd[f] = 0;
    return;
  }
}

// the hand's way of moving now, between the two of the four that Hand sits between
static void handParams() {
  const int32_t u = (k1V + 4096) * 3;
  int32_t k = u >> 13;
  if (k > 2) k = 2;
  const int32_t t = u - (k << 13);
  for (int i = 0; i < 6; i++) HP[i] = HAND[k][i] + (((HAND[k + 1][i] - HAND[k][i]) * t) >> 13);
}

// where the finger touches, in 256ths of an LED, at its path point plus the swing
static void fingerAt(int f, int32_t& ox, int32_t& oy) {
  const int32_t p = fp[f];
  const int32_t gr = (HP[5] * (p >> 10)) >> 10;
  const int32_t a = HP[1] + gr;
  const int32_t b = HP[2] + gr;
  const int32_t c = cosP(p);
  const int32_t s = sinP(p) + (((triP(p) - sinP(p)) * HP[4]) >> 8);
  const int32_t along = (a * c) >> 10;
  const int32_t across = (b * s) >> 10;
  const int32_t hc = cosP(fh[f]);
  const int32_t hs = sinP(fh[f]);
  ox = fx[f] + ((along * hc - across * hs) >> 14);
  oy = fy[f] + ((along * hs + across * hc) >> 14);
}

// grease from one touch at (x, y) in 256ths of an LED
static void stamp(int32_t x, int32_t y) {
  const int32_t x0 = imax(0, (x >> 8) - 2);
  const int32_t x1 = imin(W - 1, (x >> 8) + 2);
  const int32_t y0 = imax(0, (y >> 8) - 2);
  const int32_t y1 = imin(H - 1, (y >> 8) + 2);
  for (int32_t yy = y0; yy <= y1; yy++) {
    const int32_t dy = ((yy << 8) + 128 - y) >> 4;
    const int32_t dy2 = dy * dy;
    if (dy2 >= 576) continue;
    for (int32_t xx = x0; xx <= x1; xx++) {
      const int32_t dx = ((xx << 8) + 128 - x) >> 4;
      const int32_t d2 = dx * dx + dy2;
      if (d2 >= 576) continue;
      const uint8_t g = GREASE[d2];
      const int i = yy * W + xx;
      if (G[i] < g) G[i] = g;
    }
  }
}

static void drawFingers() {
  for (int f = 0; f < NFI; f++) {
    if (!fon[f]) continue;
    for (int sub = 0; sub < 4; sub++) {
      // the path point drifts on and its heading wanders, and turns back off the edges of the glass
      fh[f] = (fh[f] + ((rndInt(2049) - 1024) << 2)) & 1048575;
      const int32_t hc = cosP(fh[f]);
      const int32_t hs = sinP(fh[f]);
      fx[f] += (HP[0] * hc) >> 14;
      fy[f] += (HP[0] * hs) >> 14;
      if ((fx[f] < 2560 && hc < 0) || (fx[f] > 13824 && hc > 0)) fh[f] = (524288 - fh[f]) & 1048575;
      if ((fy[f] < 2560 && hs < 0) || (fy[f] > 30208 && hs > 0)) fh[f] = (1048576 - fh[f]) & 1048575;
      fp[f] += HP[3] >> 2;
      int32_t x, y;
      fingerAt(f, x, y);
      if (x < 256) x = 256;
      if (x > 16127) x = 16127;
      if (y < 256) y = 256;
      if (y > 32511) y = 32511;
      if (fd[f]) {
        // fill the gap from the last touch in quarter-LED steps
        const int32_t dx = x - fox[f];
        const int32_t dy = y - foy[f];
        const int32_t ax = dx < 0 ? -dx : dx;
        const int32_t ay = dy < 0 ? -dy : dy;
        const int32_t n = ((ax > ay ? ax : ay) >> 6) + 1;
        for (int32_t k = 1; k <= n; k++) stamp(fox[f] + (dx * k) / n, foy[f] + (dy * k) / n);
      } else {
        stamp(x, y);
      }
      fox[f] = x;
      foy[f] = y;
      fd[f] = 1;
    }
    fn[f]++;
    if (fn[f] >= fl[f]) fon[f] = 0;
  }
}

static void step() {
  age++;
  handParams();
  // breaths: small ones often, big ones seldom
  const int32_t bq = k2V >> 2;
  // when little of the glass is fogged the next breath comes sooner
  bwait -= cov < (FN >> 2) ? 3 : 1;
  if (bwait <= 0) {
    const int32_t r = 128 + ((bq * 512) >> 12);
    // of three places, the breath lands on the one with the least fog
    int32_t x = 0, y = 0, best = 1 << 30;
    for (int c = 0; c < 3; c++) {
      const int32_t cx = 64 + rndInt(896);
      const int32_t cy = 96 + rndInt(1856);
      const int32_t f = F[(cy >> 5) * FW + (cx >> 5)];
      if (f < best) {
        best = f;
        x = cx;
        y = cy;
      }
    }
    breathe(x, y, r, 5600, 12);
    if (rndInt(4) < 3) {
      const int32_t tx = (x + (((rndInt(512) - 256) * r) >> 9)) >> 4;
      const int32_t ty = (y + (((rndInt(512) - 256) * r) >> 9)) >> 4;
      touch(tx, ty);
    }
    const int32_t mean = 28 + ((bq * 70) >> 12);
    bwait = mean + rndInt(mean);
  }
  // now and then a long sigh fogs most of the glass at once
  if (--swait <= 0) {
    breathe(512, 1024, 1040 + rndInt(240), 7200, 18);
    const int32_t tx = 16 + rndInt(32);
    touch(tx, 24 + rndInt(80));
    swait = 1200 + rndInt(1800);
  }
  // and now and then a sleeve wipes a broad band clean, grease and all
  if (wt > 0) {
    wt--;
    wx += wdx;
    wy += wdy;
    const int32_t cx = wx >> 4;
    const int32_t cy = wy >> 4;
    for (int32_t y = imax(0, cy - 10); y <= imin(H - 1, cy + 10); y++)
      for (int32_t x = imax(0, cx - 10); x <= imin(W - 1, cx + 10); x++) {
        const int32_t dx = x - cx;
        const int32_t dy = y - cy;
        if (dx * dx + dy * dy > 100) continue;
        G[y * W + x] >>= 3;
        F[(y >> 1) * FW + (x >> 1)] >>= 1;
      }
  } else if (--wwait <= 0) {
    const int32_t fromLeft = rndInt(2);
    wx = fromLeft ? -160 : 1184;
    wy = 160 + rndInt(1728);
    wdx = fromLeft ? 70 : -70;
    wdy = rndInt(41) - 20;
    wt = 20;
    wwait = 1800 + rndInt(2400);
  }
  grow();
  drawFingers();
  // the cold bottom edge of the glass holds a band of fog that rises and falls, lower the faster the glass dries
  cp1 = (cp1 + 361) & 1048575;
  cp2 = (cp2 + 853) & 1048575;
  cp3 = (cp3 + 227) & 1048575;
  const int32_t hb = 288 + ((224 * sinP(cp1)) >> 14) + ((128 * sinP(cp2)) >> 14) - ((k3V * 160) >> 12);
  if (hb > 0)
    for (int32_t cx = 0; cx < FW; cx++) {
      // its top, in sixteenths of an LED, waves along the glass
      const int32_t e = (H << 4) - hb + ((64 * sinP(cp3 + cx * 24576)) >> 14) + ((32 * sinP(cx * 57344 - cp2)) >> 14);
      for (int32_t cy = FH - 1; cy >= 0; cy--) {
        const int32_t d = cy * 32 + 16 - e;
        if (d <= -64) break;
        const int32_t fl = imin(4800, (d + 64) * 30);
        const int i = cy * FW + cx;
        if (F[i] < fl) F[i] = fl;
      }
    }
  // the fog dries
  const int32_t u = (k3V + 4096) >> 10;
  const int32_t fr = (k3V + 4096) & 1023;
  const int32_t dry = u >= 8 ? DRY[8] : DRY[u] + (((DRY[u + 1] - DRY[u]) * fr) >> 10);
  int32_t n = 0;
  for (int i = 0; i < FN; i++) {
    const int32_t f = F[i] - dry;
    F[i] = f > 0 ? f : 0;
    if (f > 1024) n++;
  }
  cov = n;
  // the grease wears
  if (age % AGEP == 0)
    for (int i = 0; i < W * H; i++)
      if (G[i]) G[i]--;
  // the lamps behind the glass wander
  for (int l = 0; l < NLI; l++) {
    lp[l * 4] = (lp[l * 4] + LRX[l]) & 1048575;
    lp[l * 4 + 1] = (lp[l * 4 + 1] + LRY[l]) & 1048575;
    lp[l * 4 + 2] = (lp[l * 4 + 2] + LRI[l]) & 1048575;
    lp[l * 4 + 3] = (lp[l * 4 + 3] + LRC[l]) & 1048575;
  }
}

static void placeLamps() {
  for (int l = 0; l < NLI; l++) {
    lx[l] = (LCX[l] << 4) + ((LAX[l] * sinP(lp[l * 4])) >> 10);
    ly[l] = (LCY[l] << 4) + ((LAY[l] * sinP(lp[l * 4 + 1])) >> 10);
    li[l] = 200 + ((56 * sinP(lp[l * 4 + 2])) >> 14);
    // its colour, between two of the six round the ring
    const int32_t c = lp[l * 4 + 3] * 6;
    const int32_t k = c >> 20;
    const int32_t t = (c >> 12) & 255;
    const int32_t a = k * 3;
    const int32_t b = k >= 5 ? 0 : a + 3;
    for (int ch = 0; ch < 3; ch++) lc[l * 3 + ch] = PAL[a + ch] + (((PAL[b + ch] - PAL[a + ch]) * t) >> 8);
  }
}

static void readKnobs() {
  k1V = clampI(PFMath::ifloor(handK * 4096.0f), -4096, 4096);
  k2V = clampI(PFMath::ifloor(breathK * 4096.0f), 0, 16384);
  k3V = clampI(PFMath::ifloor(dryK * 4096.0f), -4096, 4096);
  k4V = clampI(PFMath::ifloor(memoryK * 4096.0f), 0, 4096);
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &handK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &breathK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &dryK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &memoryK, 0.0f, 1.0f, 1.0f / 48.0f);
  if (!F || !G || !TEX || !CFV || !CB) return;
  readKnobs();
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  if (us > 100000) us = 100000;
  if (!inited) {
    inited = true;
    initWorld();
    for (int k = 0; k < WARM; k++) step();
    // the first frame opens on a breath
    breathe(512, 960, 448, 6400, 10);
    touch(32, 60);
  }
  tacc += us;
  while (tacc >= TICK) {
    tacc -= TICK;
    step();
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!F || !CB || !inited) {
    PFCanvas::present();
    return;
  }
  placeLamps();
  for (int i = 0; i < FN; i++) CFV[i] = (FOGV[F[i] >> 4] * TEX[i]) >> 8;
  // the grease that keeps the fog off: none at the threshold, rising so that a line keeps the fog off fully for its first 60% and then fades
  const int32_t u = k4V >> 8;
  const int32_t thr = u >= 16 ? THR[16] : THR[u] + (((THR[u + 1] - THR[u]) * (k4V & 255)) >> 8);
  for (int32_t g = 0; g < 256; g++) {
    const int32_t d = g - thr;
    VIS[g] = d <= 0 ? 0 : imin(256, (d * 410) / (255 - thr));
  }
  // each lamp's glow, wide and soft, reckoned by cell
  memset(CB, 0, FN * 3 * sizeof(int16_t));
  for (int l = 0; l < NLI; l++) {
    const int32_t lv = li[l];
    const int32_t cr = (lc[l * 3] * lv) >> 8;
    const int32_t cg = (lc[l * 3 + 1] * lv) >> 8;
    const int32_t cb = (lc[l * 3 + 2] * lv) >> 8;
    LC[l * 3] = cr;
    LC[l * 3 + 1] = cg;
    LC[l * 3 + 2] = cb;
    const int32_t px = lx[l];
    const int32_t py = ly[l];
    const int32_t cy0 = imax(0, (py - 640) >> 5);
    const int32_t cy1 = imin(FH - 1, (py + 640) >> 5);
    const int32_t cx0 = imax(0, (px - 640) >> 5);
    const int32_t cx1 = imin(FW - 1, (px + 640) >> 5);
    for (int32_t cy = cy0; cy <= cy1; cy++) {
      const int32_t dy = cy * 32 + 16 - py;
      const int32_t dy2 = dy * dy;
      if (dy2 >= BR2) continue;
      int16_t* row = CB + cy * FW * 3;
      for (int32_t cx = cx0; cx <= cx1; cx++) {
        const int32_t dx = cx * 32 + 16 - px;
        const int32_t d2 = dx * dx + dy2;
        if (d2 >= BR2) continue;
        const int32_t bl = BLOOM[d2 >> 9];
        int16_t* c = row + cx * 3;
        c[0] = (int16_t)(c[0] + ((bl * cr) >> 11));
        c[1] = (int16_t)(c[1] + ((bl * cg) >> 11));
        c[2] = (int16_t)(c[2] + ((bl * cb) >> 11));
      }
    }
  }
  for (int32_t y = 0; y < H; y++) {
    // the four cells round each LED, 3/4 of its own and 1/4 of the next nearest both ways: first down the column, then along the row
    const int32_t cy = y >> 1;
    const int32_t ny = (y & 1) ? imin(FH - 1, cy + 1) : imax(0, cy - 1);
    const int32_t* f0r = CFV + cy * FW;
    const int32_t* f1r = CFV + ny * FW;
    const int16_t* c0r = CB + cy * FW * 3;
    const int16_t* c1r = CB + ny * FW * 3;
    for (int c = 0; c < FW; c++) {
      VF[c] = f0r[c] * 3 + f1r[c];
      V0[c] = c0r[c * 3] * 3 + c1r[c * 3];
      V1[c] = c0r[c * 3 + 1] * 3 + c1r[c * 3 + 1];
      V2[c] = c0r[c * 3 + 2] * 3 + c1r[c * 3 + 2];
    }
    // the lamps' sharp cores, on the few rows they reach
    const int32_t yc = y * 16 + 8;
    bool cores = false;
    for (int l = 0; l < NLI; l++) {
      const int32_t dy = yc - ly[l];
      const int32_t dy2 = dy * dy;
      if (dy2 >= CR2) continue;
      if (!cores) {
        memset(RC0, 0, sizeof(RC0));
        memset(RC1, 0, sizeof(RC1));
        memset(RC2, 0, sizeof(RC2));
        cores = true;
      }
      const int32_t px = lx[l];
      const int32_t x0 = imax(0, (px - 39) >> 4);
      const int32_t x1 = imin(W - 1, (px + 39) >> 4);
      for (int32_t x = x0; x <= x1; x++) {
        const int32_t dx = x * 16 + 8 - px;
        const int32_t d2 = dx * dx + dy2;
        if (d2 >= CR2) continue;
        const int32_t co = CORE[d2 >> 2];
        RC0[x] += (co * LC[l * 3]) >> 9;
        RC1[x] += (co * LC[l * 3 + 1]) >> 9;
        RC2[x] += (co * LC[l * 3 + 2]) >> 9;
      }
    }
    const uint8_t* gr = G + y * W;
    for (int32_t x = 0; x < W; x++) {
      const int32_t cx = x >> 1;
      const int32_t nx = (x & 1) ? imin(FW - 1, cx + 1) : imax(0, cx - 1);
      const int32_t fc = (VF[cx] * 3 + VF[nx]) >> 4;
      const int32_t b0 = (V0[cx] * 3 + V0[nx]) >> 4;
      const int32_t b1 = (V1[cx] * 3 + V1[nx]) >> 4;
      const int32_t b2 = (V2[cx] * 3 + V2[nx]) >> 4;
      // clear glass: the dark, each lamp's sharp core and a faint glow; fog: its own pale light and the lamps' glow spread wide
      int32_t r = BASE[0] + (b0 >> 3);
      int32_t g = BASE[1] + (b1 >> 3);
      int32_t b = BASE[2] + (b2 >> 3);
      if (cores) {
        r += RC0[x];
        g += RC1[x];
        b += RC2[x];
      }
      if (fc > 0) {
        const int32_t v = VIS[gr[x]];
        const int32_t f0 = AMB[0] + b0;
        const int32_t f1 = AMB[1] + b1;
        const int32_t f2 = AMB[2] + b2;
        if (v == 0) {
          // no grease here: the fog lies whole
          r += ((f0 - r) * fc) >> 8;
          g += ((f1 - g) * fc) >> 8;
          b += ((f2 - b) * fc) >> 8;
        } else if (v < 256) {
          const int32_t fv = (fc * (256 - v)) >> 8;
          const int32_t rim = (fc * ((v * (256 - v)) >> 8)) >> 8;
          r += (((f0 - r) * fv) >> 8) + ((f0 * rim) >> 7);
          g += (((f1 - g) * fv) >> 8) + ((f1 * rim) >> 7);
          b += (((f2 - b) * fv) >> 8) + ((f2 * rim) >> 7);
        }
      }
      if (r > 2047) r = 2047;
      if (g > 2047) g = 2047;
      if (b > 2047) b = 2047;
      PFCanvas::setPixel(x, y, TONE[r], TONE[g], TONE[b]);
    }
  }
  PFCanvas::present();
}
}  // namespace Latent
