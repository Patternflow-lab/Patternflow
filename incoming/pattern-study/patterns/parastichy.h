// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Parastichy
// Author:  patternflow-lab
// Lineage: original, pattern round 536; Douady and Couder's inhibition model of phyllotaxis (1992, 1996) on van Iterson's cylinder (1907)
// Twin:    incoming/pattern-study/patterns/parastichy.js (the JavaScript is the source of truth)
//
// The device's copy of Parastichy, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer, and every table is built from integers so the
// JavaScript builds the same ones. The buds live in a ring of 2048, oldest
// first, and a bud's height is the stem grown since it budded, read off one
// odometer, so growing moves no bud. A budding tries 48 places round the tip
// against the buds within two and a half spacings of it, one table lookup a
// pair and no branch. The draw walks the buds on the front of the stem from
// the oldest, and each LED is shaded once, by the first dome to reach it,
// from a 68 by 68 table of the dome's light and a 32-entry colour table for
// its row. Every other row is drawn afresh each frame into a colour buffer,
// which goes to the panel whole. No libm call runs after setup(), nothing is
// allocated after it, and the statics are about 17 KB.

#pragma once
#include <Arduino.h>
#include <string.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace Parastichy {
const char* NAME = "Parastichy";
const char* const KNOB_LABELS[4] = {"Budding", "Whorl", "Bloom", "Stray"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int NPX = W * H;
constexpr int MAXB = 2048;
constexpr int MASK = MAXB - 1;
constexpr int32_t SR = 28;
constexpr int32_t CS = 176;
constexpr int32_t CS8 = CS * 256;
constexpr int32_t HALF8 = CS8 >> 1;
constexpr int32_t Y0_8 = -12 * 256;
constexpr int32_t YEND8 = (H + 16) * 256;
constexpr int NB = 400;
constexpr int NC1 = 40;
constexpr int32_t V8 = 1024;
constexpr int32_t LX = -115;
constexpr int32_t LY = -141;
constexpr int32_t LZ = 179;
constexpr int STRIPES = 13;
constexpr int32_t CUPUP = 7;

// knobs, opening where the Lab opens them
float buddingK = 0.0f;
float whorlK = 2.0f;
float bloomK = 0.0f;
float strayK = 0.06f;

static int32_t SIN[1024];
static int32_t NZ[257];
static int32_t EXP2[513];
static int32_t SPEC[257];
static int32_t UX8[W];
static int32_t RO[H];
static int32_t RC[H];
static int32_t RQ[H];
static int32_t HW[65];
static int32_t XU[105];
static int32_t ED[257];
static int32_t NBU[NB];
static int32_t NBY[NB];
static int32_t LI[257];
static int32_t LV[32];
constexpr int TN = 68;
constexpr int TO = 34;
static int32_t CSH[W];
static bool tabled = false;

static int32_t* F = nullptr;
static int32_t* bu = nullptr;
static int32_t* bb = nullptr;
static uint8_t* bt = nullptr;
static uint16_t* bs = nullptr;
static int32_t* TAB = nullptr;
static uint8_t* cov = nullptr;
static uint32_t* col = nullptr;
static int32_t* LUT = nullptr;
static int32_t* KT = nullptr;

static int head = 0, tail = 0;
static uint32_t odo = 0;
static int32_t rem = 0, gap = 0, ev = 0;
static uint32_t ph1 = 0, ph2 = 0;
static int32_t sg = 0;
static int32_t k1 = 0, k3 = 0, k4 = 0;
static int nw = 0;
static int32_t paintedYb = -1;
static int fr = 0;
static bool started = false;

static int32_t isqrt32(int32_t n) {
  if (n <= 0) return 0;
  uint32_t v = (uint32_t)n;
  uint32_t bit = 1u << ((31 - __builtin_clz(v)) & ~1);
  uint32_t res = 0;
  while (bit) {
    if (v >= res + bit) {
      v -= res + bit;
      res = (res >> 1) + bit;
    } else {
      res >>= 1;
    }
    bit >>= 2;
  }
  return (int32_t)res;
}

static void tables() {
  for (int i = 0; i < 512; i++) {
    const int64_t v = (int64_t)i * (512 - i);
    const int32_t q = (int32_t)((v * 262144) / (1310720 - 4 * v));
    SIN[i] = q;
    SIN[i + 512] = -q;
  }
  for (int i = 0; i <= 256; i++) NZ[i] = isqrt32((256 - i) * 256);
  EXP2[0] = 32768;
  for (int j = 1; j <= 512; j++) EXP2[j] = (int32_t)(((int64_t)EXP2[j - 1] * 65713) / 65536);
  for (int i = 0; i <= 256; i++) {
    int32_t p = i;
    for (int k = 0; k < 4; k++) p = (p * p) >> 8;
    SPEC[i] = p;
  }
  for (int x = 32; x < W; x++) {
    if (2 * x - 63 > 2 * SR) {
      UX8[x] = 1 << 20;
      UX8[63 - x] = -(1 << 20);
      continue;
    }
    const int32_t t = ((2 * x - 63) * 8192) / SR;
    int a = 0;
    while (SIN[a + 1] <= t) a++;
    const int32_t frac = ((t - SIN[a]) << 8) / (SIN[a + 1] - SIN[a]);
    const int32_t u8 = (((a << 8) + frac) * CS) / 1024;
    UX8[x] = u8;
    UX8[63 - x] = -u8;
  }
  for (int k = 0; k <= 64; k++) HW[k] = isqrt32((4096 - k * k) * 16);
  for (int u = -52; u <= 52; u++) {
    int x = 0;
    while (x < W && UX8[x] < u * 256) x++;
    XU[u + 52] = x;
  }
  for (int q = 0; q <= 256; q++) {
    const int32_t t = q < 140 ? 256 : ((256 - q) * 256) / 116;
    ED[q] = (t * (512 - t)) >> 8;
  }
  for (int i = 0; i <= 256; i++) LI[i] = i < 192 ? i >> 4 : 12 + ((i - 192) >> 2);
  for (int l = 0; l < 32; l++) {
    const int32_t v = l < 12 ? (l << 4) + 8 : 192 + ((l - 12) << 2) + 2;
    LV[l] = v > 256 ? 256 : v;
  }
  for (int x = 0; x < W; x++) {
    const int32_t e = 2 * x - 63;
    if (e > 2 * SR || e < -2 * SR) {
      CSH[x] = 0;
      continue;
    }
    const int32_t t = (e * 8192) / SR;
    const int32_t c14 = isqrt32(268435456 - t * t);
    const int32_t v = (LX * (t >> 6) + LZ * (c14 >> 6)) >> 8;
    CSH[x] = 56 + ((v < 0 ? 0 : v) * 200) / 213;
  }
  tabled = true;
}

static void fTable() {
  for (int i = 0; i < 4096; i++) {
    const int32_t m = i + 13;
    const uint32_t v = (uint32_t)(4294967296ULL / (uint64_t)(m * isqrt32(m << 8)));
    F[i] = v > 1048576u ? 1048576 : (int32_t)v;
  }
  F[4096] = 0;
}

static void scaleTable() {
  for (int ty = 0; ty < TN; ty++) {
    for (int tx = 0; tx < TN; tx++) {
      const int32_t nx = ((tx - TO) << 3) + 4, ny = ((ty - TO) << 3) + 4;
      const int32_t qn = (nx * nx + ny * ny) >> 8;
      if (qn >= 256) {
        TAB[ty * TN + tx] = -1;
        continue;
      }
      int32_t lit = (nx * LX + NZ[qn] * LZ + ny * LY) >> 8;
      lit = lit < 0 ? 0 : lit > 256 ? 256 : lit;
      TAB[ty * TN + tx] = LI[lit] | (ED[qn] << 5) | (qn << 14);
    }
  }
}

static inline uint32_t rnd32() { return esp_random(); }
static inline int32_t rndi(int32_t n) { return (int32_t)(((rnd32() >> 16) * (uint32_t)n) >> 16); }

static inline int32_t yOf(int j) { return Y0_8 + (int32_t)(odo - (uint32_t)bb[j]); }

// the scale spacing in Q4 LED, from Budding and the wander
static int32_t spacing() {
  const int32_t s4 = (188 * EXP2[256 + (k1 < 0 ? (k1 * 154) >> 8 : k1)]) >> 16;
  const int32_t w = 256 + ((SIN[ph1 >> 22] * 60) >> 14) + ((SIN[ph2 >> 22] * 36) >> 14);
  const int32_t sw = (s4 * w) >> 8;
  return sw < 112 ? 112 : sw;
}

static inline int32_t wrapU(int32_t u) { return ((u % CS8) + CS8) % CS8; }

// the press nw evenly spaced buds at u0 would feel from the buds nearby
static int64_t press(int32_t u0, int n, int32_t inv, int32_t r4) {
  int64_t e = 0;
  const int32_t r8 = r4 * 2;
  for (int k = 0; k < nw; k++) {
    const int32_t uk = u0 + (k * CS8) / nw;
    int32_t ek = 0;
    for (int m = 0; m < n; m++) {
      int32_t dx = uk - NBU[m];
      dx -= dx > HALF8 ? CS8 : 0;
      dx += dx < -HALF8 ? CS8 : 0;
      int32_t a = dx >> 4;
      a = a < 0 ? -a : a;
      a = a > r8 ? r8 : a;
      int32_t q = ((a * a + NBY[m]) * inv) >> 16;
      q = q > 4096 ? 4096 : q;
      ek += a <= r4 ? F[q] : 0;
    }
    e += ek;
  }
  return e;
}

// one budding: nw buds round the tip, at the evenly spaced places where the buds nearby press least
static void bud(int32_t s4) {
  const int32_t inv = 16777216 / (s4 * s4);
  const int32_t reach = s4 * 40;
  const int32_t r4 = s4 * 4;
  const int32_t span = CS8 / nw;
  int n = 0;
  for (int j = tail; j != head && n < NB;) {
    j = (j - 1) & MASK;
    const int32_t dy = (int32_t)(odo - (uint32_t)bb[j]);
    if (dy > reach) break;
    const int32_t dy4 = dy >> 4;
    NBU[n] = bu[j];
    NBY[n] = dy4 * dy4;
    n++;
  }
  int64_t best = 0x7fffffff;
  int32_t bc = 0;
  for (int c = 0; c < NC1; c++) {
    const int32_t u0 = (c * span) / NC1;
    const int64_t e = press(u0, n, inv, r4);
    if (e < best) {
      best = e;
      bc = u0;
    }
  }
  const int32_t st = span / NC1;
  const int32_t b0 = bc;
  for (int f = 0; f < 9; f++) {
    if (f == 4) continue;
    const int32_t u0 = b0 + (((f - 4) * st) >> 2);
    const int64_t e = press(u0, n, inv, r4);
    if (e < best) {
      best = e;
      bc = u0;
    }
  }
  const int32_t amp = (s4 * 16 * ((k4 + 256) >> 1)) >> 9;
  const int32_t jit = rndi(2 * amp + 1) - amp;
  for (int k = 0; k < nw; k++) {
    if (((tail + 1) & MASK) == head) head = (head + 1) & MASK;
    bu[tail] = wrapU(bc + (k * CS8) / nw + jit);
    bb[tail] = (int32_t)(odo - (uint32_t)gap);
    bt[tail] = (uint8_t)(rndi(8) + (ev % STRIPES < 5 ? 8 : 0));
    bs[tail] = (uint16_t)s4;
    tail = (tail + 1) & MASK;
  }
  ev = (ev + 1) % 65536;
}

// grow the stem by d8 (Q8 LED), budding on the way
static void grow(int32_t d8) {
  const int32_t s4 = spacing();
  const int32_t ev8 = ((((s4 * s4 * 222) >> 8) * nw) / CS);
  int32_t left = d8;
  while (gap + left >= ev8) {
    const int32_t adv = ev8 - gap;
    odo += (uint32_t)adv;
    left -= adv;
    gap = 0;
    bud(s4);
  }
  odo += (uint32_t)left;
  gap += left;
  while (head != tail && yOf(head) > YEND8) head = (head + 1) & MASK;
}

static void step(int32_t us) {
  ph1 += (uint32_t)(us * 66);
  ph2 += (uint32_t)(us * 24);
  const int32_t sp = V8 + ((V8 * sg) >> 8);
  const int32_t tot = rem + us * sp;
  const int32_t d8 = tot / 1000000;
  rem = tot - d8 * 1000000;
  sg -= (sg * (us >> 8)) >> 13;
  grow(d8);
}

void setup() {
  if (!tabled) tables();
  if (!F) {
    F = (int32_t*)PFMem::alloc(4097 * sizeof(int32_t));
    if (F) fTable();
  }
  if (!bu) bu = (int32_t*)PFMem::alloc(MAXB * sizeof(int32_t));
  if (!bb) bb = (int32_t*)PFMem::alloc(MAXB * sizeof(int32_t));
  if (!bt) bt = (uint8_t*)PFMem::alloc(MAXB);
  if (!bs) bs = (uint16_t*)PFMem::alloc(MAXB * sizeof(uint16_t));
  if (!cov) cov = (uint8_t*)PFMem::alloc(NPX);
  if (!col) col = (uint32_t*)PFMem::alloc(NPX * sizeof(uint32_t));
  if (!LUT) LUT = (int32_t*)PFMem::alloc(H * 32 * sizeof(int32_t));
  if (!KT) {
    KT = (int32_t*)PFMem::alloc(16 * W * sizeof(int32_t));
    if (KT)
      for (int l = 0; l < 16; l++)
        for (int x = 0; x < W; x++) KT[l * W + x] = (((l < 8 ? 172 : 196) + ((l & 7) << 3)) * CSH[x]) >> 8;
  }
  if (!TAB) {
    TAB = (int32_t*)PFMem::alloc(TN * TN * sizeof(int32_t));
    if (TAB) scaleTable();
  }
  head = 0;
  tail = 0;
  odo = 0;
  rem = 0;
  gap = 0;
  ev = 0;
  ph1 = rnd32();
  ph2 = rnd32();
  sg = 0;
  k1 = 0;
  k3 = 0;
  k4 = 0;
  nw = 0;
  paintedYb = -1;
  fr = 0;
  started = false;
}

static bool ready() { return F && bu && bb && bt && bs && TAB && cov && col && LUT && KT; }

static int32_t knob256(float v) { return v < -1.0f ? -256 : v > 1.0f ? 256 : PFMath::ifloor(v * 256.0f); }

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &buddingK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &whorlK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &bloomK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &strayK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!ready()) return;
  const int32_t nk1 = knob256(buddingK);
  int li = PFMath::ifloor(whorlK + 0.5f);
  li = li < 0 ? 0 : li > 4 ? 4 : li;
  k3 = knob256(bloomK);
  k4 = knob256(strayK);
  if (started && (nk1 != k1 || li + 1 != nw)) sg = 768;
  k1 = nk1;
  nw = li + 1;
  if (!started) {
    started = true;
    for (int k = 0; k < 480; k++) step(100000);
    sg = 0;
  }
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  step(us);
}

// the stem's colour down its length runs from young jade at the tip through deep green to gold. Below the bloom line it is dark bronze round open cups;
// each row keeps its colour at the 29 light levels, packed r | g << 8 | b << 16, and the size of its cups
static void paint() {
  const int32_t yb = 140 - (((k3 + 256) * 100) >> 9);
  if (yb == paintedYb) return;
  paintedYb = yb;
  for (int y = 0; y < H; y++) {
    const int32_t a = y < yb - 46 ? 0 : y > yb ? 256 : ((y - yb + 46) * 256) / 46;
    const int32_t o = y < yb ? 0 : y > yb + 24 ? 256 : ((y - yb) * 256) / 24;
    int32_t r = 120 - ((y * 2 * 90) >> 8), g = 220 - ((y * 2 * 70) >> 8), b = 150 - ((y * 2 * 60) >> 8);
    r += ((230 - r) * a) >> 8;
    g += ((160 - g) * a) >> 8;
    b += ((40 - b) * a) >> 8;
    r += ((110 - r) * o) >> 8;
    g += ((52 - g) * o) >> 8;
    b += ((30 - b) * o) >> 8;
    for (int l = 0; l < 32; l++) {
      const int32_t v = LV[l], d = 40 + ((v * 215) >> 8), h = SPEC[v];
      int32_t cr = (r * d + 120 * h) >> 8, cg = (g * d + 130 * h) >> 8, cb = (b * d + 110 * h) >> 8;
      cr = cr > 255 ? 255 : cr;
      cg = cg > 255 ? 255 : cg;
      cb = cb > 255 ? 255 : cb;
      LUT[y * 32 + l] = cr | (cg << 8) | (cb << 16);
    }
    const int32_t cup = o == 0 ? 0 : 20 + ((o * 44) >> 8);
    RO[y] = cup;
    RC[y] = 65536 / (cup + 1);
    RQ[y] = 256 - ((o * 72) >> 8);
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!ready() || !started) {
    PFCanvas::present();
    return;
  }
  paint();
  // every other row is drawn afresh each frame, the first frame all of them; the stem moves an eighth of an LED a frame
  const int par = fr & 1, dy = fr == 0 ? 1 : 2;
  fr = (fr & 1) + 1;
  for (int y = dy == 1 ? 0 : par; y < H; y += dy) memset(col + y * W, 0, W * sizeof(uint32_t));
  // each bud on the front of the stem is a dome two thirds of the spacing it budded at across, the oldest drawn first and each LED
  // taken by the first dome to cover it, so every older scale lies over the base of the younger ones above it
  memset(cov, 0, NPX);
  for (int j = head; j != tail; j = (j + 1) & MASK) {
    int32_t ur = bu[j];
    if (ur > HALF8) ur -= CS8;
    const int32_t rd8 = (bs[j] * 160) >> 4;
    const int32_t front = (CS8 >> 2) + rd8;
    if (ur > front || ur < -front) continue;
    const int32_t by8 = yOf(j);
    int y0 = (by8 - rd8) >> 8, y1 = (by8 + rd8) >> 8;
    if (y1 < 0 || y0 >= H) continue;
    if (y0 < 0) y0 = 0;
    if (y1 > H - 1) y1 = H - 1;
    const int32_t* kt = KT + bt[j] * W;
    const int32_t ird = 16777216 / rd8;
    const int32_t inv1 = 524288 / rd8;
    if (dy == 2 && (y0 & 1) != par) y0++;
    for (int y = y0; y <= y1; y += dy) {
      const int32_t dy8 = (y << 8) + 128 - by8;
      const int32_t ady = dy8 < 0 ? -dy8 : dy8;
      if (ady > rd8) continue;
      const int32_t hw = (rd8 * HW[(ady * ird) >> 18]) >> 8;
      const int32_t ul = ur - hw, uh = ur + hw;
      int ui = (ul >> 8) + 52;
      ui = ui < 0 ? 0 : ui > 104 ? 104 : ui;
      int x = XU[ui];
      while (x < W && UX8[x] < ul) x++;
      const int ty = ((dy8 * inv1) >> 14) + TO;
      const int32_t tyo = ty - TO + CUPUP, qy = tyo * tyo;
      const int32_t* trow = TAB + ty * TN + TO;
      const int32_t* mrow = TAB + (TO - tyo - CUPUP) * TN + TO;
      uint8_t* cr = cov + y * W;
      uint32_t* co = col + y * W;
      const int32_t* lr = LUT + y * 32;
      const int32_t cup = RO[y];
      if (cup == 0) {
        for (; x < W && UX8[x] <= uh; x++) {
          if (cr[x]) continue;
          const int tx = ((UX8[x] - ur) * inv1) >> 14;
          const int32_t T = trow[tx];
          if (T < 0) continue;
          cr[x] = 1;
          const uint32_t m = (uint32_t)((((T >> 5) & 511) * kt[x]) >> 8);
          const uint32_t c = (uint32_t)lr[T & 31];
          co[x] = ((((c & 0xff00ffu) * m) >> 8) & 0xff00ffu) | (((((c >> 8) & 255u) * m) >> 8) << 8);
        }
        continue;
      }
      const int32_t icup = RC[y], gap = RQ[y];
      for (; x < W && UX8[x] <= uh; x++) {
        if (cr[x]) continue;
        const int tx = ((UX8[x] - ur) * inv1) >> 14;
        const int32_t T = trow[tx];
        if (T < 0) continue;
        cr[x] = 1;
        if ((T >> 14) >= gap) continue;
        const int32_t k = kt[x];
        const int32_t qn = (tx * tx + qy) >> 2;
        if (qn >= cup) {
          const uint32_t m = (uint32_t)((((T >> 5) & 511) * k) >> 8);
          const uint32_t c = (uint32_t)lr[T & 31];
          co[x] = ((((c & 0xff00ffu) * m) >> 8) & 0xff00ffu) | (((((c >> 8) & 255u) * m) >> 8) << 8);
          continue;
        }
        // an open scale: a cup whose far wall takes a little light and whose floor glows
        const int32_t Tm = mrow[-tx];
        int32_t r = 0, g = 0, b = 0;
        if (Tm >= 0) {
          const int32_t lv = Tm & 31, c = lr[lv > 11 ? 11 : lv], e = ((Tm >> 5) & 511) >> 1;
          r = ((c & 255) * e) >> 8;
          g = (((c >> 8) & 255) * e) >> 8;
          b = ((c >> 16) * e) >> 8;
        }
        const int32_t gl = 256 - ((qn * icup) >> 8);
        const int32_t g2 = (gl * gl) >> 8, g3 = (g2 * gl) >> 8;
        r += g2;
        g += (60 * g2 + 130 * g3) >> 8;
        b += (20 * g2 + 30 * g3) >> 8;
        r = r > 255 ? 255 : r;
        g = g > 255 ? 255 : g;
        b = b > 255 ? 255 : b;
        co[x] = (uint32_t)(((r * k) >> 8) | (((g * k) >> 8) << 8) | (((b * k) >> 8) << 16));
      }
    }
  }
  const uint32_t* ci = col;
  for (int y = 0; y < H; y++) {
    for (int x = 0; x < W; x++) {
      const uint32_t c = *ci++;
      if (c) PFCanvas::setPixel(x, y, (uint8_t)c, (uint8_t)(c >> 8), (uint8_t)(c >> 16));
    }
  }
  PFCanvas::present();
}

}  // namespace Parastichy
