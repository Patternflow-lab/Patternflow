// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Hot Ice
// Author:  patternflow-lab
// Lineage: original, pattern round 560; the sodium acetate trihydrate of reusable hand warmers ("hot ice"), which stays liquid far below its 58 C melting point until a seed crystal starts it, and the needle spherulites a crystal front grows in an undercooled melt
// Twin:    incoming/pattern-study/patterns/hot-ice.js (the JavaScript is the source of truth)
//
// The device's copy of Hot Ice, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer, and every table is built from integers so the
// JavaScript builds the same ones. The pool is 32 x 64 cells of 2 x 2 LEDs
// and runs 30 ticks a second: the plate warms or cools every cell from the
// three warm spots, and the front freezes only the cells whose tick has come,
// each taken off a ring of 256 tick buckets and putting its eight neighbours
// on it with an integer square root and an angle table; a fast front can take
// several cells in one tick, timed in sixteenths of a tick. Each LED's needle
// shade is hashed once, when it freezes or when Habit turns. A frame builds
// five 256-entry tables for the light and the shade, then gives each LED a few
// table reads and three multiplies. No libm call runs after setup(), nothing
// is allocated after it, and the per-cell and per-LED arrays come from PFMem.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace HotIce {
const char* NAME = "Hot Ice";
const char* const KNOB_LABELS[4] = {"Habit", "Seeds", "Undercool", "Thaw"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int NPX = W * H;
constexpr int CW = 32;
constexpr int CH = 64;
constexpr int NC = CW * CH;
constexpr int32_t TICK = 33333;
constexpr int WARM = 900;
constexpr int NG = 64;
constexpr int NBK = 256;
constexpr int32_t HOT = 120;
static const int32_t SEEDN[5] = {1, 2, 3, 5, 8};
constexpr int NSP = 3;
static const int8_t NBX[8] = {1, -1, 0, 0, 1, -1, 1, -1};
static const int8_t NBY[8] = {0, 0, 1, -1, 1, 1, -1, -1};

float habitK = 0.0f;
float seedsK = 2.0f;
float undercoolK = 0.0f;
float thawK = 0.06f;

static int32_t SIN[1024];
static int32_t AT[257];
static uint8_t LV[256];
static int32_t TRI[256];
static int32_t LEAD[256];
static int32_t FL[64];
static int32_t SET[64];
static int16_t EB[NC];
static int32_t GB[257];
static bool tabled = false;

static uint8_t* G = nullptr;
static uint8_t* SK = nullptr;
static uint8_t* HT = nullptr;
static uint8_t* MT = nullptr;
static int32_t* FT = nullptr;
static int32_t* SA = nullptr;
static uint8_t* SG = nullptr;
static int16_t* SB = nullptr;
static int16_t* NX = nullptr;
static int16_t* PV = nullptr;
static int16_t* TMP = nullptr;
static uint16_t* P = nullptr;
static uint8_t* D = nullptr;
static uint8_t* SV = nullptr;
static uint8_t* FF = nullptr;

static int16_t HD[NBK];
static int32_t init = 0, acc = 0, now = 0;
static int32_t k1 = 0, k2 = 512, k3 = 0, k4 = 15, lk = -999;
static int32_t gx[NG], gy[NG], t0[NG], gv[NG], ga[NG], go[NG], cnt[NG], gq[NG];
static uint32_t gh[NG];
static int32_t gp = 0;
static int32_t spX[NSP], spY[NSP], cX[NSP], cY[NSP], aX[NSP], aY[NSP], fX[NSP], fY[NSP], pX[NSP], pY[NSP];
static int32_t therm = 0, thOn = 0, thT = 0, touchT = 0, knockT = 0, nLiq = 0, nFr = 0;
static int32_t CR[256], CG[256], CB[256], TE[256], ST[256];

static inline int32_t sinq(int32_t a) { return SIN[a & 1023]; }
static inline uint32_t rnd32() { return esp_random(); }
static inline int32_t rndi(int32_t m) { return (int32_t)(((rnd32() >> 16) * (uint32_t)m) >> 16); }

// the angle of (dx, dy) in 4096ths of a turn, 0 along +x and growing toward +y
static inline int32_t ang(int32_t dx, int32_t dy) {
  const int32_t ax = dx < 0 ? -dx : dx, ay = dy < 0 ? -dy : dy;
  if (ax == 0 && ay == 0) return 0;
  int32_t a = ax >= ay ? AT[(ay * 256) / ax] : 1024 - AT[(ax * 256) / ay];
  if (dx < 0) a = 2048 - a;
  if (dy < 0) a = 4096 - a;
  return a & 4095;
}
static inline int32_t isqrt(int32_t n) {
  int32_t r = 0, b = 1 << 30;
  while (b > n) b >>= 2;
  while (b != 0) {
    if (n >= r + b) { n -= r + b; r = (r >> 1) + b; } else r >>= 1;
    b >>= 2;
  }
  return r;
}
static inline uint32_t hsh(uint32_t a, uint32_t b) {
  uint32_t h = ((a ^ 0x2545f491u) * 0x9e3779b1u) ^ b;
  h = (h ^ (h >> 15)) * 0x85ebca6bu;
  h = (h ^ (h >> 13)) * 0xc2b2ae35u;
  return h ^ (h >> 16);
}
// how many needles a fan has at level l: five doubled at each level, and at Habit above 0 fewer and broader, never under three
static inline int32_t nk(int32_t l, int32_t kk) {
  const int32_t n = 5 << l;
  if (kk <= 0) return n;
  const int32_t m = (n * (256 - ((kk * 208) >> 8))) >> 8;
  return m < 3 ? 3 : m;
}

static void tables() {
  for (int i = 0; i < 512; i++) {
    const int32_t v = i * (512 - i);
    const int32_t q = (int32_t)(((int64_t)v * 262144) / (1310720 - 4 * v));
    SIN[i] = q;
    SIN[i + 512] = -q;
  }
  for (int r = 0; r <= 256; r++) AT[r] = (512 * r + ((178 * r * (256 - r)) >> 8)) >> 8;
  for (int d = 0; d < 256; d++) {
    int l = 0;
    while (l < 6 && (4 << l) <= d) l++;
    LV[d] = (uint8_t)l;
  }
  for (int f = 0; f < 256; f++) {
    const int32_t u = (f < 128 ? f : 255 - f) * 2;
    TRI[f] = 256 - (((256 - u) * (256 - u)) >> 8);
  }
  for (int h = 0; h < 256; h++) LEAD[h] = (h * h) >> 8;
  for (int a = 0; a < 64; a++) FL[a] = (255 * (64 - a) * (64 - a)) >> 12;
  for (int a = 0; a < 64; a++) SET[a] = 256 - ((a * 66) >> 6);
  for (int c = 0; c < NC; c++) {
    const int32_t tx = SIN[((c & 31) * 2 + 1) * 8] >> 6, ty = SIN[((c >> 5) * 2 + 1) * 4] >> 6;
    EB[c] = (int16_t)((tx * ty) >> 8);
  }
  for (int i = 0; i <= 256; i++) {
    const int32_t v = 256 - i;
    GB[i] = (v * v * v) >> 16;
  }
  tabled = true;
}

static void unlink(int c) {
  const int b = SB[c];
  if (b < 0) return;
  const int p = PV[c], n = NX[c];
  if (p >= 0) NX[p] = (int16_t)n; else HD[b] = (int16_t)n;
  if (n >= 0) PV[n] = (int16_t)p;
  SB[c] = -1;
}
static void link(int c, int b) {
  const int h = HD[b];
  NX[c] = (int16_t)h;
  PV[c] = -1;
  if (h >= 0) PV[h] = (int16_t)c;
  HD[b] = (int16_t)c;
  SB[c] = (int16_t)b;
}
// put cell c on crystal g's front at time arr, in sixteenths of a tick, unless a front reaches it sooner;
// SB is the cell's bucket, -1 when it is not waiting and -2 while this tick's list is walked
static void schedule(int c, int g, int32_t arr) {
  const int sb = SB[c];
  if (sb != -1) {
    if (arr >= SA[c]) return;
    gq[SG[c]]--;
    if (sb >= 0) unlink(c);
  }
  SA[c] = arr;
  SG[c] = (uint8_t)g;
  gq[g]++;
  if (sb == -2) return;
  int32_t due = arr >> 4;
  if (due < now) due = now;
  if (due - now > NBK - 1) due = now + NBK - 1;
  link(c, due & (NBK - 1));
}

// the time crystal g's needle takes to grow a step at (dx, dy) from its start, d from it, Q8 of the round
// front's: most needles a little faster, a few far faster
static inline int32_t lead(int g, int32_t dx, int32_t dy, int32_t d) {
  const int32_t a = (ang(dx, dy) + go[g]) & 4095;
  const int32_t dl = d >> 4;
  // a needle keeps the lead of the bundle it split from, so a fast bundle shoots out as one arm
  const int32_t lv = LV[dl > 255 ? 255 : dl];
  const int32_t l = lv < 3 ? lv : 3;
  const int32_t k = (a * nk(l, k1)) >> 12;
  return 256 - ((ga[g] * LEAD[hsh(gh[g] + (uint32_t)(l * 7919), (uint32_t)k) & 255]) >> 8);
}

// a frozen LED's needle: its shade, 136 to 255, and where across the needle it lies, 0 to 255
static inline void paint(int i, int g) {
  const int32_t a = (P[i] + go[g]) & 4095, l = LV[D[i]];
  const int32_t u = a * nk(l, k1);
  FF[i] = (uint8_t)((u >> 4) & 255);
  SV[i] = (uint8_t)(136 + (int32_t)(hsh(gh[g] + (uint32_t)(l * 7919), (uint32_t)(u >> 12)) & 119));
}
// Habit changes the needles of all the frost already grown
static void repaint() {
  for (int c = 0; c < NC; c++) {
    const int g = G[c];
    if (g == 0) continue;
    const int i = (c >> 5) * 2 * W + (c & 31) * 2;
    paint(i, g);
    paint(i + 1, g);
    paint(i + W, g);
    paint(i + W + 1, g);
  }
}

static void freeze(int c, int g) {
  G[c] = (uint8_t)g;
  FT[c] = now;
  cnt[g]++;
  const int cx = c & 31, cy = c >> 5;
  for (int j = 0; j < 4; j++) {
    const int x = cx * 2 + (j & 1), y = cy * 2 + (j >> 1);
    const int32_t dx = (x << 4) + 8 - gx[g], dy = (y << 4) + 8 - gy[g];
    const int i = y * W + x;
    P[i] = (uint16_t)ang(dx, dy);
    const int32_t d = isqrt(dx * dx + dy * dy) >> 4;
    D[i] = (uint8_t)(d > 255 ? 255 : d);
    paint(i, g);
  }
  // a cell melts at a heat set by the needle it lies on, so the gaps between needles go first
  {
    const int i = cy * 2 * W + cx * 2 + 1;
    const int32_t a = (P[i] + go[g]) & 4095, l = LV[D[i]];
    const int32_t k = (a * nk(l, k1)) >> 12;
    MT[c] = (uint8_t)(150 + (((int32_t)(hsh(gh[g] + (uint32_t)(l * 7919), (uint32_t)k) & 127) * 105) >> 7));
  }
  // a cell's front time is the later of the round front's and this cell's plus the hop along its needle
  const int32_t ho = 8192 / gv[g], hd = 11584 / gv[g];
  const int32_t tz = t0[g] << 4, sa = SA[c];
  for (int j = 0; j < 8; j++) {
    const int nx = cx + NBX[j], ny = cy + NBY[j];
    if (nx < 0 || nx >= CW || ny < 0 || ny >= CH) continue;
    const int n = ny * CW + nx;
    if (G[n] != 0) continue;
    // warm liquid holds the front back, and freezes from this crystal once it cools
    if (HT[n] >= HOT) { SK[n] = (uint8_t)g; continue; }
    const int32_t dx = ((nx * 2 + 1) << 4) - gx[g], dy = ((ny * 2 + 1) << 4) - gy[g];
    const int32_t d = isqrt(dx * dx + dy * dy);
    const int32_t kf = lead(g, dx, dy, d);
    int32_t arr = tz + (d * kf) / gv[g];
    const int32_t hop = sa + (((j < 4 ? ho : hd) * kf) >> 8);
    if (arr < hop) arr = hop;
    schedule(n, g, arr);
  }
}

// the cells whose tick has come, and any a fast front reaches within the same tick
static void front() {
  const int b = now & (NBK - 1);
  for (;;) {
    int n = 0;
    for (int c = HD[b]; c >= 0; c = NX[c]) { TMP[n++] = (int16_t)c; SB[c] = -2; }
    if (n == 0) break;
    HD[b] = -1;
    for (int j = 0; j < n; j++) {
      const int c = TMP[j];
      SB[c] = -1;
      const int g = SG[c];
      if ((SA[c] >> 4) > now) {
        int32_t due = SA[c] >> 4;
        if (due - now > NBK - 1) due = now + NBK - 1;
        link(c, due & (NBK - 1));
      } else {
        gq[g]--;
        if (G[c] == 0 && HT[c] < HOT) freeze(c, g);
      }
    }
  }
}

// how fast a front runs, Q8 LEDs a tick, and how far its needles lead, Q8
static inline int32_t speed(int32_t kk) {
  return kk <= 0 ? 64 + (((kk + 256) * 128) >> 8) : 192 + ((kk * 768) >> 8);
}
static inline int32_t leadAmp(int32_t ka, int32_t kb) {
  const int32_t base = 96 + (((kb + 256) * 128) >> 9);
  const int32_t a = (base * (256 - ((ka * 96) >> 8))) >> 8;
  return a > 224 ? 224 : a;
}

// a crystal starts in cell c after delay ticks, its front at vm/256 of the usual speed
static void seed(int c, int32_t delay, int32_t vm) {
  int g = 0;
  for (int j = 0; j < NG - 1; j++) {
    const int q = 1 + ((gp + j) % (NG - 1));
    if (cnt[q] == 0 && gq[q] == 0) { g = q; break; }
  }
  if (g == 0) return;
  gp = g;
  gx[g] = (((c & 31) * 2) << 4) + rndi(32);
  gy[g] = (((c >> 5) * 2) << 4) + rndi(32);
  t0[g] = now + delay;
  gv[g] = (speed(k3) * vm) >> 8;
  ga[g] = leadAmp(k1, k3);
  gh[g] = rnd32();
  go[g] = rndi(4096);
  schedule(c, g, (now + 1 + delay) << 4);
}

// n crystals at cool liquid cells, the first now and the rest a moment later
static void touch(int32_t n, int32_t vm) {
  for (int32_t j = 0; j < n; j++) {
    int c = -1;
    for (int t = 0; t < 48; t++) {
      const int q = rndi(NC);
      if (G[q] == 0 && HT[q] < HOT && SB[q] < 0) { c = q; break; }
    }
    if (c < 0) continue;
    const int32_t delay = j == 0 ? 0 : rndi(10);
    seed(c, delay, vm);
  }
}

// the plate: warm spots wander, the thermostat cycles, the cells warm and cool, frost melts
static void heat() {
  if (--thT <= 0) {
    thOn ^= 1;
    if (thOn) thT = 60 + rndi(200) + (((256 - k4) * 100) >> 9);
    else thT = 150 + rndi(270) - (((k4 + 256) * 40) >> 9);
  }
  const int32_t target = thOn ? 256 : 0;
  therm += (target - therm) >> 4;
  const int32_t amp = 90 + (((k4 + 256) * 42) >> 9);
  for (int k = 0; k < NSP; k++) {
    pX[k] += fX[k];
    pY[k] += fY[k];
    spX[k] = cX[k] + ((aX[k] * sinq(pX[k] >> 8)) >> 14);
    spY[k] = cY[k] + ((aY[k] * sinq(pY[k] >> 8)) >> 14);
  }
  const int32_t rr = 8 + (((k4 + 256) * 6) >> 9);
  const int32_t ir = 65536 / (rr * rr), lim = rr * rr * 256;
  const int32_t gain = (amp * therm) >> 8;
  const int32_t base = 40 + (((k4 + 256) * 110) >> 9);
  int32_t liq = 0, fr = 0;
  for (int c = 0; c < NC; c++) {
    const int32_t cx = ((c & 31) << 4) + 8, cy = ((c >> 5) << 4) + 8;
    int32_t w = (base * EB[c]) >> 8;
    for (int k = 0; k < NSP; k++) {
      const int32_t dx = cx - spX[k], dy = cy - spY[k];
      const int32_t d2 = dx * dx + dy * dy;
      if (d2 < lim) w += GB[(d2 * ir) >> 16];
    }
    int32_t h = HT[c] + ((w * gain + (((now + c * 7) & 15) << 8)) >> 12) - 2;
    h = h < 0 ? 0 : h > 255 ? 255 : h;
    const int g = G[c];
    if (g != 0 && h >= MT[c]) {
      G[c] = 0;
      SK[c] = 0;
      cnt[g]--;
      h = 255;
    }
    HT[c] = (uint8_t)h;
    if (G[c] != 0) fr++;
    else if (h < HOT) {
      liq++;
      const int k = SK[c];
      if (k != 0) {
        SK[c] = 0;
        const int x = c & 31;
        if ((x > 0 && G[c - 1] == k) || (x < 31 && G[c + 1] == k) || (c >= CW && G[c - CW] == k) || (c < NC - CW && G[c + CW] == k)) schedule(c, k, (now + 2) << 4);
      }
    }
  }
  nLiq = liq;
  nFr = fr;
}

static void tick() {
  now++;
  heat();
  front();
  if (nLiq >= 600 && touchT > 50) touchT = 50;
  if (--touchT <= 0) {
    if (nLiq >= 320) {
      touch(SEEDN[(k2 + 128) >> 8], 256);
      touchT = 90 + rndi(180);
    } else touchT = 12;
  }
  if (--knockT <= 0) {
    if (nLiq >= 300) {
      const int32_t n = 10 + rndi(8);
      touch(n, 384);
    }
    knockT = 1800 + rndi(2400);
  }
  if (k3 > 0 && nLiq >= 24 && rndi(23040) < k3) touch(1, 256);
}

static bool ready() { return G && SK && HT && MT && FT && SA && SG && SB && NX && PV && TMP && P && D && SV && FF; }

static void reset() {
  for (int c = 0; c < NC; c++) {
    G[c] = 0; SK[c] = 0; HT[c] = 0; MT[c] = 0; FT[c] = 0; SA[c] = 0; SG[c] = 0;
    SB[c] = -1; NX[c] = 0; PV[c] = 0; TMP[c] = 0;
  }
  for (int i = 0; i < NPX; i++) { P[i] = 0; D[i] = 0; SV[i] = 0; FF[i] = 0; }
  for (int b = 0; b < NBK; b++) HD[b] = -1;
  for (int g = 0; g < NG; g++) { gx[g] = 0; gy[g] = 0; t0[g] = 0; gv[g] = 0; ga[g] = 0; gh[g] = 0; go[g] = 0; cnt[g] = 0; gq[g] = 0; }
  for (int k = 0; k < NSP; k++) { spX[k] = 0; spY[k] = 0; cX[k] = 0; cY[k] = 0; aX[k] = 0; aY[k] = 0; fX[k] = 0; fY[k] = 0; pX[k] = 0; pY[k] = 0; }
  init = 0; acc = 0; now = 0; gp = 0; lk = -999;
  therm = 0; thOn = 0; thT = 0; touchT = 0; knockT = 0; nLiq = 0; nFr = 0;
}

void setup() {
  if (!G) G = (uint8_t*)PFMem::alloc(NC);
  if (!SK) SK = (uint8_t*)PFMem::alloc(NC);
  if (!HT) HT = (uint8_t*)PFMem::alloc(NC);
  if (!MT) MT = (uint8_t*)PFMem::alloc(NC);
  if (!FT) FT = (int32_t*)PFMem::alloc(NC * sizeof(int32_t));
  if (!SA) SA = (int32_t*)PFMem::alloc(NC * sizeof(int32_t));
  if (!SG) SG = (uint8_t*)PFMem::alloc(NC);
  if (!SB) SB = (int16_t*)PFMem::alloc(NC * sizeof(int16_t));
  if (!NX) NX = (int16_t*)PFMem::alloc(NC * sizeof(int16_t));
  if (!PV) PV = (int16_t*)PFMem::alloc(NC * sizeof(int16_t));
  if (!TMP) TMP = (int16_t*)PFMem::alloc(NC * sizeof(int16_t));
  if (!P) P = (uint16_t*)PFMem::alloc(NPX * sizeof(uint16_t));
  if (!D) D = (uint8_t*)PFMem::alloc(NPX);
  if (!SV) SV = (uint8_t*)PFMem::alloc(NPX);
  if (!FF) FF = (uint8_t*)PFMem::alloc(NPX);
  if (!ready()) return;
  if (!tabled) tables();
  reset();
}

static int32_t knob256(float v, int32_t lo, int32_t hi) {
  const int32_t q = PFMath::ifloor(v * 256.0f);
  return q < lo ? lo : q > hi ? hi : q;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &habitK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &seedsK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &undercoolK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &thawK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!ready()) return;
  k1 = knob256(habitK, -256, 256);
  k2 = knob256(seedsK, 0, 1024);
  k3 = knob256(undercoolK, -256, 256);
  k4 = knob256(thawK, -256, 256);
  if (k1 != lk) { repaint(); lk = k1; }
  if (!init) {
    init = 1;
    for (int k = 0; k < NSP; k++) {
      cX[k] = (8 + rndi(16)) << 4;
      cY[k] = (10 + rndi(44)) << 4;
      aX[k] = (6 + rndi(8)) << 4;
      aY[k] = (10 + rndi(16)) << 4;
      fX[k] = 70 + rndi(140);
      fY[k] = 70 + rndi(140);
      pX[k] = (int32_t)(rnd32() >> 14);
      pY[k] = (int32_t)(rnd32() >> 14);
    }
    thOn = 1;
    thT = 200 + rndi(200);
    therm = 256;
    touchT = 20;
    knockT = 1200 + rndi(2400);
    for (int t = 0; t < WARM; t++) tick();
    // the opening: the plate melts about half the pool, then cools it, and a touch lands a second in
    thOn = 1;
    thT = 9999;
    for (int t = 0; t < 600 && nFr > 1100; t++) { touchT = 99; tick(); }
    thOn = 0;
    thT = 9999;
    for (int t = 0; t < 240 && nLiq < 700; t++) { touchT = 99; tick(); }
    thT = 90 + rndi(60);
    touchT = 50;
  }
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  acc += us;
  while (acc >= TICK) {
    acc -= TICK;
    tick();
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!ready() || !init) {
    for (int y = 0; y < FRAME_H; y++)
      for (int x = 0; x < FRAME_W; x++) PFCanvas::setPixel(x, y, 0, 0, 0);
    PFCanvas::present();
    return;
  }
  // the lamp on the left swings slowly; the window at the top dims as cloud passes
  const int32_t lw = (sinq(((now % 1597) * 1024) / 1597) * 280) >> 14;
  const int32_t lc = 1024 + ((sinq(((now % 2311) * 1024) / 2311) * 220) >> 14);
  const int32_t iw = 250;
  const int32_t ic = 200 + ((sinq(((now % 1109) * 1024) / 1109) * 70) >> 14) + ((sinq(((now % 677) * 1024) / 677) * 30) >> 14);
  const int32_t bw = k1 > 0 ? k1 : 0;
  const int32_t con = 256 - ((k1 * 96) >> 8);
  const int32_t edge = 120 - ((k1 * 100) >> 8);
  const int32_t cut = k1 < 0 ? ((-k1) * 180) >> 8 : 0;
  for (int a = 0; a < 256; a++) {
    const int32_t sw = SIN[((a * 16 - lw) >> 2) & 1023], sc = SIN[((a * 16 - lc) >> 2) & 1023];
    const int32_t w2 = (sw * sw) >> 20, c2 = (sc * sc) >> 20;
    const int32_t mw = (((w2 * w2) >> 8) * iw) >> 8, mc = (((c2 * c2) >> 8) * ic) >> 8;
    // a needle pointing at angle a: amber from the lamp, blue from the window, and the room's grey
    CR[a] = 255 * mw + 50 * mc + 70 * 256;
    CG[a] = 160 * mw + 150 * mc + 80 * 256;
    CB[a] = 40 * mw + 255 * mc + 96 * 256;
    // dark at a needle's edges, less so for broad blades
    TE[a] = 256 - (((256 - TRI[a]) * edge) >> 8);
    // a needle's shade after Habit's contrast; below 0 only the strongest needles stand
    int32_t sv = 196 + (((a - 196) * con) >> 8);
    sv = sv < 16 ? 16 : sv > 255 ? 255 : sv;
    if (cut > 0) {
      const int32_t e = sv - cut;
      sv = e <= 0 ? 0 : e >= 48 ? sv : (sv * e) / 48;
    }
    ST[a] = sv;
  }
  for (int cy = 0; cy < CH; cy++) {
    for (int cx = 0; cx < CW; cx++) {
      const int c = cy * CW + cx;
      const int g = G[c];
      const int32_t ht = HT[c];
      if (g == 0) {
        // liquid still warm from the plate glows a dull amber and cannot freeze; cooled, it is black
        const int32_t warm = ht > 96 ? ht - 96 : 0;
        const int32_t wr = 2 + ((warm * 72) >> 8), wg = 4 + ((warm * 22) >> 8), wb = 10 - ((warm * 8) >> 8);
        for (int j = 0; j < 4; j++) {
          const int x = cx * 2 + (j & 1), y = cy * 2 + (j >> 1);
          const int32_t sheen = (x + ((127 - y) >> 1)) >> 4;
          PFCanvas::setPixel(x, y, (uint8_t)wr, (uint8_t)(wg + (sheen >> 1)), (uint8_t)(wb + sheen));
        }
        continue;
      }
      const int32_t age = now - FT[c];
      const int32_t ag = age >> 4;
      // warming frost goes thin, and frost settles from white to its colour over half a minute
      const int32_t cf = ((256 - ((ht * 3) >> 2)) * SET[ag > 63 ? 63 : ag]) >> 8;
      const int32_t fl = age < 63 ? FL[age] : 0;
      // a dark seam where two crystals meet
      const int nr = cx < CW - 1 ? G[c + 1] : 0, nd = cy < CH - 1 ? G[c + CW] : 0;
      const bool sr = nr != 0 && nr != g, sd = nd != 0 && nd != g;
      for (int j = 0; j < 4; j++) {
        const int x = cx * 2 + (j & 1), y = cy * 2 + (j >> 1);
        const int i = y * W + x;
        const int32_t f = FF[i];
        const int32_t sv = ST[SV[i]];
        const int32_t ln = (sv * TE[f]) >> 8;
        const int32_t lum = (ln * cf) >> 8;
        // a broad blade is a ridge: one face turned toward the lamp, the other toward the window
        const int32_t ld = bw > 0 ? (P[i] + (((f < 128 ? -560 : 560) * bw) >> 8)) & 4095 : P[i];
        const int q = ld >> 4;
        int32_t r = (lum * CR[q]) >> 16, gg = (lum * CG[q]) >> 16, b = (lum * CB[q]) >> 16;
        if (fl > 0) {
          // fresh frost: the needles go white for a moment as the front passes
          const int32_t wl = 40 + ln;
          r += ((wl - r) * fl) >> 8;
          gg += ((wl + 8 - gg) * fl) >> 8;
          b += ((wl + 20 - b) * fl) >> 8;
        }
        if (((j & 1) && sr) || ((j & 2) && sd)) { r = (r * 160) >> 8; gg = (gg * 160) >> 8; b = (b * 160) >> 8; }
        PFCanvas::setPixel(x, y, (uint8_t)(r > 255 ? 255 : r), (uint8_t)(gg > 255 ? 255 : gg), (uint8_t)(b > 255 ? 255 : b));
      }
    }
  }
  PFCanvas::present();
}

}  // namespace HotIce
