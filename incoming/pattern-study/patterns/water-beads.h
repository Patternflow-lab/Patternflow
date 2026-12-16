// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Water Beads
// Author:  patternflow-lab
// Lineage: original, pattern round 535; superabsorbent polyacrylate gel swelling in water (Flory-Rehner), drawn as a power diagram of pressed discs
// Twin:    incoming/pattern-study/patterns/water-beads.js (the JavaScript is the source of truth)
//
// The device's copy of Water Beads, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer, and every table is built from integers so the
// JavaScript builds the same ones. A frame moves at most 160 beads, kept
// sorted by height, and pushes every pressed pair apart twice by
// 1 - d^2/(r1+r2)^2, with no square root and one division a pair. It draws
// in three passes. Each bead stamps its coloured shadow and focus onto a
// copy of the dish, from 16 rings of r^2. Each bead writes its depth
// r^2 - d^2 into a buffer that keeps the deepest bead and the runner-up at
// each LED, and nothing clears that buffer: the first bead to reach an LED
// sets it. Then one shade per LED: the dish seen through that bead's lens,
// the light at that place on a bead from a 64 x 64 table, the bead's tint
// and rim from its own 16 rings, the seam. Along a row the shade adds to
// dx * iv and dx * lens while the bead stays the same; the JavaScript works
// each LED out whole and gets the same values. No libm call runs after
// setup(), nothing is allocated after it, and the statics are 25.8 KB.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace WaterBeads {
const char* NAME = "Water Beads";
const char* const KNOB_LABELS[4] = {"Soak", "Beads", "Clear", "Stir"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int NPX = W * H;
constexpr int MAXB = 160;
constexpr int32_t SEED = 333;
constexpr int32_t LIFT_US = 900000;
constexpr int32_t DROP_US = 1100000;
constexpr int32_t SINK_US = 900000;
constexpr int32_t CRACK_US = 1400000;
static const int COUNTS[5] = {10, 18, 30, 44, 56};

// knobs, opening where the Lab opens them
float soakK = 0.0f;
float beadsK = 2.0f;
float clearK = 0.0f;
float stirK = 0.06f;

static int32_t SIN[1024];
static uint8_t NZ[257];
static uint8_t RIM[257];
static uint8_t RIMH[257];
static uint8_t SHP[257];
static uint8_t CAP[257];
static uint8_t GLT[257];
static const int32_t DYE[8][3] = {
    {250, 70, 84}, {255, 150, 52}, {250, 226, 72}, {110, 226, 92},
    {70, 214, 200}, {84, 132, 255}, {168, 96, 250}, {255, 118, 192},
};
static bool tabled = false;

static uint8_t* BASE = nullptr;
static uint8_t* Bd = nullptr;
static int32_t* zb = nullptr;
static int32_t* z2 = nullptr;
static uint8_t* zi = nullptr;

static inline int32_t sinq(int32_t a) { return SIN[a & 1023]; }
static inline int32_t cosq(int32_t a) { return SIN[(a + 256) & 1023]; }

static int32_t isqrt(int32_t n) {
  if (n <= 0) return 0;
  int32_t bit = 1 << ((31 - __builtin_clz((uint32_t)n)) & ~1), res = 0;
  while (bit) {
    if (n >= res + bit) {
      n -= res + bit;
      res = (res >> 1) + bit;
    } else {
      res >>= 1;
    }
    bit >>= 2;
  }
  return res;
}

static void tables() {
  for (int i = 0; i < 512; i++) {
    const int32_t v = i * (512 - i);
    const int32_t q = (int32_t)(((int64_t)v * 262144) / (1310720 - 4 * v));
    SIN[i] = q;
    SIN[i + 512] = -q;
  }
  for (int i = 0; i <= 256; i++) {
    const int32_t z = isqrt((256 - i) * 256);
    NZ[i] = (uint8_t)(z > 255 ? 255 : z);
  }
  for (int i = 0; i <= 256; i++) {
    const int32_t e = 255 - NZ[i];
    const int32_t e2 = (e * e) >> 8, e4 = (e2 * e2) >> 8;
    RIM[i] = (uint8_t)((e4 * 230) >> 8);
    const int32_t b = i < 196 ? 0 : i > 244 ? (256 - i) * 21 : ((i - 196) * 255) / 48;
    RIMH[i] = (uint8_t)(b > 255 ? 255 : b);
    SHP[i] = (uint8_t)(i < 128 ? 230 : ((256 - i) * 230) >> 7);
    const int32_t c = i < 64 ? 255 - ((i * i) >> 4) : 0;
    CAP[i] = (uint8_t)(c < 0 ? 0 : c);
  }
  for (int i = 0; i <= 256; i++) {
    int32_t q = i;
    for (int k = 0; k < 6; k++) q = (q * q) >> 8;
    GLT[i] = (uint8_t)(q > 255 ? 255 : q);
  }
  tabled = true;
}

static void dish() {
  for (int y = 0; y < H; y++)
    for (int x = 0; x < W; x++) {
      const int32_t dx = x - 12, dy = y - 20;
      int32_t l = 118 + (120 * 9000) / (9000 + dx * dx + dy * dy);
      if (x < 3) l = (l * (150 + x * 35)) >> 8;
      if (y < 3) l = (l * (150 + y * 35)) >> 8;
      if (x > W - 3) l += (x - (W - 3)) * 22;
      if (y > H - 3) l += (y - (H - 3)) * 22;
      l = l > 255 ? 255 : l;
      const int i = (y * W + x) * 3;
      BASE[i] = (uint8_t)((l * 236) >> 8);
      BASE[i + 1] = (uint8_t)((l * 240) >> 8);
      BASE[i + 2] = (uint8_t)((l * 248) >> 8);
    }
}

static inline uint32_t rnd32() { return esp_random(); }
static inline int32_t rndi(int32_t n) { return (int32_t)(((rnd32() >> 16) * (uint32_t)n) >> 16); }

// the beads
static int32_t bx[MAXB], by[MAXB], bf[MAXB], bu[MAXB], br[MAXB], bt[MAXB], bph[MAXB], bfq[MAXB], bca[MAXB];
static uint8_t bc[MAXB], bst[MAXB];
static int nb = 0, nt = 0;
static int32_t Rb = 0;
static int32_t k1 = 0, k3 = 0, k4 = 0;
static int32_t scoopT = 0, scx = 0, scy = 0, srad = 0, dropN = 0, dropT = 0, crackT = 0;
static uint32_t oW = 0, oS1 = 0x1d000000u, oS2 = 0x6a000000u;
// per frame, per bead
static int32_t PX[MAXB], PY[MAXB], PR[MAXB], IV[MAXB], TR[MAXB], TG[MAXB], TB[MAXB], AL[MAXB];
// what follows Clear: a bead's shading by where on it an LED falls (64 x 64 cells across it), its shadow by r^2
static int32_t tm = -1;
static uint8_t* SPT = nullptr;
static uint16_t* SPW = nullptr;
static uint16_t SHM[257], CAM[257];
// each bead's light through it in 16 rings of r^2: its dye, deeper where it is thicker, and its rim
static uint8_t TL[MAXB * 48];

static int32_t baseRadius() {
  const int32_t phi = k1 >= 0 ? 205 + ((k1 * 60) >> 8) : 205 + ((k1 * 125) >> 8);
  const int32_t r2 = (phi * 2097152) / (804 * nt);
  return isqrt(r2 * 256);
}

static int spawn(int32_t x, int32_t y, int32_t f) {
  if (nb >= MAXB) return -1;
  const int i = nb++;
  bx[i] = x;
  by[i] = y;
  bf[i] = f;
  bu[i] = 200 + rndi(112);
  br[i] = SEED + (((((Rb * bu[i]) >> 8) - SEED) * (f >> 4)) >> 12);
  bc[i] = (uint8_t)rndi(8);
  bst[i] = 1;
  bt[i] = 0;
  bph[i] = rndi(1024);
  bfq[i] = 40 + rndi(120);
  bca[i] = 0;
  return i;
}

static void removeBead(int i) {
  const int j = --nb;
  if (i != j) {
    bx[i] = bx[j]; by[i] = by[j]; bf[i] = bf[j]; bu[i] = bu[j]; br[i] = br[j];
    bc[i] = bc[j]; bst[i] = bst[j]; bt[i] = bt[j]; bph[i] = bph[j]; bfq[i] = bfq[j]; bca[i] = bca[j];
  }
}

static void sizes() {
  for (int i = 0; i < nb; i++) {
    if (bst[i] == 2) continue;
    const int32_t rm = (Rb * bu[i]) >> 8;
    br[i] = SEED + (((rm - SEED) * (bf[i] >> 4)) >> 12);
  }
}

// pressed beads push each other apart; positions are Q12, the pushing is done in Q8. The beads are
// kept sorted by height so each one looks down only as far as a bead can reach, and a pair pushes in
// proportion to 1 - d^2/(r1+r2)^2, which wants no square root.
static uint8_t ord[MAXB];
static int ordN = -1;

static void relax() {
  const int n = nb;
  if (ordN != n) {
    for (int a = 0; a < n; a++) ord[a] = (uint8_t)a;
    ordN = n;
  }
  for (int a = 1; a < n; a++) {
    const uint8_t i = ord[a];
    const int32_t yi = by[i];
    int b = a - 1;
    while (b >= 0 && by[ord[b]] > yi) {
      ord[b + 1] = ord[b];
      b--;
    }
    ord[b + 1] = i;
  }
  int32_t rmax = 0;
  for (int i = 0; i < n; i++)
    if (bst[i] != 2 && br[i] > rmax) rmax = br[i];
  for (int a = 0; a < n; a++) {
    const int i = ord[a];
    if (bst[i] == 2) continue;
    const int32_t ri = br[i], reach = ri + rmax;
    for (int b = a + 1; b < n; b++) {
      const int j = ord[b];
      const int32_t dy = (by[j] >> 4) - (by[i] >> 4);
      if (dy >= reach) break;
      if (bst[j] == 2) continue;
      const int32_t rr = ri + br[j];
      if (dy >= rr || -dy >= rr) continue;
      const int32_t dx = (bx[j] >> 4) - (bx[i] >> 4);
      if (dx >= rr || -dx >= rr) continue;
      const int32_t d2 = dx * dx + dy * dy, rr2 = rr * rr;
      if (d2 >= rr2) continue;
      int32_t ex = dx, ey = dy, f = (rr2 - d2) / (rr2 >> 8);
      if (d2 < 64) {
        ex = ((i * 37 + j * 11) & 1) ? rr : -rr;
        ey = 0;
        f = 256;
      }
      const int32_t px = ((ex * f * 3) >> 12) * 16, py = ((ey * f * 3) >> 12) * 16;
      bx[i] -= px; by[i] -= py; bx[j] += px; by[j] += py;
    }
  }
  for (int i = 0; i < n; i++) {
    const int32_t ri = br[i] << 4;
    if (bx[i] < ri) bx[i] = ri;
    if (bx[i] > (W << 12) - ri) bx[i] = (W << 12) - ri;
    if (by[i] < ri) by[i] = ri;
    if (by[i] > (H << 12) - ri) by[i] = (H << 12) - ri;
  }
}

static void splitBead(int i) {
  const int32_t x = bx[i], y = by[i], r = br[i], a0 = bca[i], u = (bu[i] * 150) >> 8, f = bf[i];
  const uint8_t c = bc[i];
  bst[i] = 1;
  bt[i] = 0;
  bu[i] = u;
  const int32_t off = (r * 108) >> 8;
  bx[i] = x + ((cosq(a0 + 171) * off) >> 10);
  by[i] = y + ((sinq(a0 + 171) * off) >> 10);
  for (int k = 1; k < 3; k++) {
    const int32_t a = a0 + 171 + k * 341;
    const int j = spawn(x + ((cosq(a) * off) >> 10), y + ((sinq(a) * off) >> 10), f);
    if (j >= 0) {
      bu[j] = u;
      bc[j] = c;
    }
  }
}

static void step(int32_t us, bool events) {
  const int n0 = nb;
  oW += (uint32_t)us;
  oS1 += (uint32_t)us * 23u;
  oS2 += (uint32_t)us * 14u;
  Rb = baseRadius();
  const int32_t alpha = (us * 195) >> 16;
  for (int i = n0 - 1; i >= 0; i--) {
    const uint8_t st = bst[i];
    if (st == 1 || st == 3 || st == 4) bf[i] += ((65536 - bf[i]) * alpha) >> 16;
    if (st == 2) {
      bt[i] += us;
      if (bt[i] >= LIFT_US) removeBead(i);
    } else if (st == 3) {
      bt[i] += us;
      if (bt[i] >= SINK_US) {
        bst[i] = 1;
        bt[i] = 0;
      }
    } else if (st == 4) {
      bt[i] += us;
      if (bt[i] >= CRACK_US) splitBead(i);
    }
  }
  sizes();
  const int32_t kst = k4 + 256;
  const int32_t gam = (((((kst * kst) >> 10) * kst) >> 9) * 36000) >> 8;
  const int32_t cin = ((k4 > 0 ? k4 : 0) * 40000) >> 8;
  const int32_t cx = (32 << 4) + ((sinq((int32_t)(oS1 >> 22)) * 224) >> 14);
  const int32_t cy = (64 << 4) + ((sinq((int32_t)(oS2 >> 22)) * 640) >> 14);
  const int32_t u4 = us >> 4;
  const int32_t wv = (1229 * u4) >> 16;
  const uint32_t clk = oW >> 12;
  for (int i = 0; i < nb; i++) {
    if (bst[i] == 2) continue;
    const int32_t a = (bph[i] + (int32_t)((clk * (uint32_t)bfq[i]) >> 8)) & 1023;
    int32_t vx = (cosq(a) * wv) >> 14, vy = (sinq(a) * wv) >> 14;
    if (gam) {
      const int32_t dx = (bx[i] >> 8) - cx, dy = (by[i] >> 8) - cy;
      const int32_t den = dx * dx + dy * dy + 25600;
      const int32_t tx = (-dy * 65536 - dx * cin) / den, ty = (dx * 65536 - dy * cin) / den;
      vx += (((tx * gam) >> 8) * u4) >> 16;
      vy += (((ty * gam) >> 8) * u4) >> 16;
    }
    bx[i] += vx;
    by[i] += vy;
  }
  relax();
  relax();
  if (!events) return;
  scoopT -= us;
  if (scoopT <= 0) {
    scoopT = 7000000 + rndi(6000) * 1000;
    const int32_t sx = (10 + rndi(44)) << 12, sy = (12 + rndi(104)) << 12;
    const int32_t rad = (Rb * 2) << 4;
    int32_t area = 0;
    for (int i = 0; i < nb; i++) {
      if (bst[i] == 2) continue;
      const int32_t dx = (bx[i] - sx) >> 8, dy = (by[i] - sy) >> 8, rr = rad >> 8;
      if (dx * dx + dy * dy < rr * rr && bst[i] != 4) {
        bst[i] = 2;
        bt[i] = 0;
      } else {
        area += bu[i] * bu[i];
      }
    }
    scx = sx;
    scy = sy;
    srad = rad;
    const int32_t want = ((nt << 16) - area + 65535) >> 16;
    dropN = want > 0 ? (want > 8 ? 8 : want) : 0;
    dropT = DROP_US;
  }
  if (dropN > 0) {
    dropT -= us;
    if (dropT <= 0) {
      const int32_t rr = (srad * 3) >> 2;
      for (int k = 0; k < dropN; k++) {
        const int32_t a = rndi(1024), d = (rndi(256) * (rr >> 4)) >> 8;
        int32_t x = scx + ((cosq(a) * d) >> 10), y = scy + ((sinq(a) * d) >> 10);
        x = x < (3 << 12) ? 3 << 12 : x > (61 << 12) ? 61 << 12 : x;
        y = y < (3 << 12) ? 3 << 12 : y > (125 << 12) ? 125 << 12 : y;
        const int i = spawn(x, y, 0);
        if (i >= 0) {
          bst[i] = 3;
          bt[i] = rndi(300) * 1000;
        }
      }
      dropN = 0;
    }
  }
  crackT -= us;
  if (crackT <= 0) {
    crackT = 30000000 + rndi(30000) * 1000;
    int best = -1;
    int32_t bs = 0;
    for (int i = 0; i < nb; i++) {
      if (bst[i] != 1 || bf[i] < 56000) continue;
      const int32_t sc = br[i] + rndi(400);
      if (sc > bs) {
        bs = sc;
        best = i;
      }
    }
    if (best >= 0 && br[best] > 900) {
      bst[best] = 4;
      bt[best] = 0;
      bca[best] = rndi(1024);
    }
  }
}

static void refill(int count) {
  nt = count;
  nb = 0;
  Rb = baseRadius();
  for (int k = 0; k < count; k++) {
    const int32_t g = 256 - rndi(256);
    const int32_t x = (2 + rndi(60)) << 12;
    const int32_t y = (2 + rndi(124)) << 12;
    spawn(x, y, 65536 - (((g * g) >> 8) << 8));
  }
  Rb = baseRadius();
  sizes();
  for (int k = 0; k < 60; k++) relax();
  scoopT = 2000000 + rndi(4000) * 1000;
  dropN = 0;
  crackT = 12000000 + rndi(30000) * 1000;
  for (int k = 0; k < 40; k++) step(100000, false);
}

void setup() {
  if (!tabled) tables();
  if (!BASE) {
    BASE = (uint8_t*)PFMem::alloc(NPX * 3);
    if (BASE) dish();
  }
  if (!Bd) Bd = (uint8_t*)PFMem::alloc(NPX * 3);
  if (!SPT) SPT = (uint8_t*)PFMem::alloc(4096);
  if (!SPW) SPW = (uint16_t*)PFMem::alloc(4096 * sizeof(uint16_t));
  if (!zb) zb = (int32_t*)PFMem::alloc(NPX * sizeof(int32_t));
  if (!z2) z2 = (int32_t*)PFMem::alloc(NPX * sizeof(int32_t));
  if (!zi) zi = (uint8_t*)PFMem::alloc(NPX);
  nb = 0;
  nt = 0;
  ordN = -1;
  oW = 0;
  oS1 = 0x1d000000u;
  oS2 = 0x6a000000u;
  tm = -1;
}

static bool ready() { return BASE && Bd && SPT && SPW && zb && z2 && zi; }

static int32_t knob256(float v) { return v < -1.0f ? -256 : v > 1.0f ? 256 : PFMath::ifloor(v * 256.0f); }

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &soakK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &beadsK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &clearK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &stirK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!ready()) return;
  k1 = knob256(soakK);
  k3 = knob256(clearK);
  k4 = knob256(stirK);
  int li = PFMath::ifloor(beadsK + 0.5f);
  li = li < 0 ? 0 : li > 4 ? 4 : li;
  if (COUNTS[li] != nt) refill(COUNTS[li]);
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  step(us, true);
}

static inline uint8_t c8(int32_t v) { return (uint8_t)(v > 255 ? 255 : v < 0 ? 0 : v); }

static void shadeTables(int32_t m, int32_t gm, int32_t dim, int32_t caus) {
  tm = m;
  for (int cv = 0; cv < 64; cv++)
    for (int cu = 0; cu < 64; cu++) {
      const int32_t u = (cu << 3) - 252, v = (cv << 3) - 252;
      const int c = (cv << 6) | cu;
      int32_t q = (u * u + v * v) >> 8;
      q = q > 256 ? 256 : q;
      const int32_t nz = NZ[q];
      SPT[c] = (uint8_t)(q > 255 ? 15 : q >> 4);
      const int32_t lit = (-(u * -150 + v * -200)) >> 8;
      int32_t w = lit > 0 ? (((RIMH[q] * lit) >> 8) * m) >> 8 : 0;
      const int32_t hd = (u * -70 + v * -93 + nz * 228) >> 8;
      w += hd > 0 ? (GLT[hd > 256 ? 256 : hd] * gm) >> 8 : 0;
      SPW[c] = (uint16_t)w;
    }
  for (int q = 0; q <= 256; q++) {
    SHM[q] = (uint16_t)(256 - ((dim * SHP[q]) >> 8));
    CAM[q] = (uint16_t)((CAP[q] * caus) >> 8);
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!ready() || !nt) {
    PFCanvas::present();
    return;
  }
  const int n = nb;
  int32_t m = 150 - ((k3 * 130) >> 8);
  if (m > 256) m = 256;
  const int32_t cmax = 230 - ((k3 * 110) >> 8);
  const int32_t dim = 30 + ((m * 90) >> 8), caus = (m * 380) >> 8, lens = (m * 220) >> 8, gm = 60 + ((m * 196) >> 8);
  if (m != tm) shadeTables(m, gm, dim, caus);
  for (int i = 0; i < n; i++) {
    int32_t r = br[i], al = 256;
    if (bst[i] == 2) {
      const int32_t t = ((bt[i] >> 10) * 256) / (LIFT_US >> 10);
      r += (r * t) >> 10;
      al = 256 - t;
    }
    PX[i] = bx[i] >> 4;
    PY[i] = by[i] >> 4;
    PR[i] = r;
    AL[i] = al;
    IV[i] = 1048576 / r;
    const int32_t conc = (cmax * 1600) / (1600 + br[i]);
    const int32_t* d = DYE[bc[i]];
    TR[i] = 256 - (((256 - d[0]) * conc) >> 8);
    TG[i] = 256 - (((256 - d[1]) * conc) >> 8);
    TB[i] = 256 - (((256 - d[2]) * conc) >> 8);
    for (int l = 0; l < 16; l++) {
      const int qm = (l << 4) + 8;
      const int32_t th = 128 + (NZ[qm] >> 1), rd = 256 - ((RIM[qm] * m) >> 8);
      uint8_t* o = TL + i * 48 + l * 3;
      const int32_t lr = ((256 - (((256 - TR[i]) * th) >> 8)) * rd) >> 8;
      const int32_t lg = ((256 - (((256 - TG[i]) * th) >> 8)) * rd) >> 8;
      const int32_t lb = ((256 - (((256 - TB[i]) * th) >> 8)) * rd) >> 8;
      o[0] = (uint8_t)(lr > 255 ? 255 : lr);
      o[1] = (uint8_t)(lg > 255 ? 255 : lg);
      o[2] = (uint8_t)(lb > 255 ? 255 : lb);
    }
  }
  // the dish with every bead's coloured shadow and focus on it
  memcpy(Bd, BASE, NPX * 3);
  for (int i = 0; i < n; i++) {
    // the shadow starts under the bead and falls away from the lamp, four fifths of its width
    const int32_t al = AL[i], r = (PR[i] * 205) >> 8;
    const int32_t ox = PX[i] + ((PR[i] * 96) >> 8), oy = PY[i] + ((PR[i] * 128) >> 8);
    int32_t x0 = (ox - r) >> 8, x1 = (ox + r) >> 8, y0 = (oy - r) >> 8, y1 = (oy + r) >> 8;
    if (x0 < 0) x0 = 0;
    if (x1 > W - 1) x1 = W - 1;
    if (y0 < 0) y0 = 0;
    if (y1 > H - 1) y1 = H - 1;
    const int32_t iv = 1048576 / r;
    const int32_t sr = 256 - (((256 - TR[i]) * 3) >> 2), sg = 256 - (((256 - TG[i]) * 3) >> 2), sb = 256 - (((256 - TB[i]) * 3) >> 2);
    const int32_t dm = (dim * al) >> 8, ca = (caus * al) >> 8;
    const int32_t tr = TR[i], tg = TG[i], tb = TB[i];
    const bool full = al == 256;
    int32_t FS[48];
    for (int l = 0; l < 16; l++) {
      const int qm = (l << 4) + 8;
      const int32_t sh = full ? SHM[qm] : 256 - ((dm * SHP[qm]) >> 8);
      FS[l * 3] = (sh * sr) >> 8;
      FS[l * 3 + 1] = (sh * sg) >> 8;
      FS[l * 3 + 2] = (sh * sb) >> 8;
    }
    for (int32_t y = y0; y <= y1; y++) {
      const int32_t v = ((((y << 8) + 128 - oy) * iv) >> 12);
      for (int32_t x = x0; x <= x1; x++) {
        const int32_t u = ((((x << 8) + 128 - ox) * iv) >> 12);
        const int32_t q = (u * u + v * v) >> 8;
        if (q >= 256) continue;
        const int k = (y * W + x) * 3;
        const int32_t* f = FS + (q >> 4) * 3;
        const int32_t r0 = ((int32_t)Bd[k] * f[0]) >> 8, g0 = ((int32_t)Bd[k + 1] * f[1]) >> 8, b0 = ((int32_t)Bd[k + 2] * f[2]) >> 8;
        if (q < 64) {
          const int32_t cp = full ? CAM[q] : (CAP[q] * ca) >> 8;
          const int32_t r1 = r0 + ((cp * tr) >> 8), g1 = g0 + ((cp * tg) >> 8), b1 = b0 + ((cp * tb) >> 8);
          Bd[k] = (uint8_t)(r1 > 255 ? 255 : r1);
          Bd[k + 1] = (uint8_t)(g1 > 255 ? 255 : g1);
          Bd[k + 2] = (uint8_t)(b1 > 255 ? 255 : b1);
        } else {
          Bd[k] = (uint8_t)r0;
          Bd[k + 1] = (uint8_t)g0;
          Bd[k + 2] = (uint8_t)b0;
        }
      }
    }
  }
  // the dimple the eddy pulls in the water's surface: a dark eye on the dish with a bright ring round it
  {
    const int32_t kst = k4 + 256, q4 = (kst * kst) >> 10;
    const int32_t amp = (q4 * 200) >> 8, rd = 48 + ((q4 * 144) >> 8), rd2 = rd * rd;
    const int32_t cx = (32 << 4) + ((sinq((int32_t)(oS1 >> 22)) * 224) >> 14);
    const int32_t cy = (64 << 4) + ((sinq((int32_t)(oS2 >> 22)) * 640) >> 14);
    int32_t x0 = (cx - rd) >> 4, x1 = (cx + rd) >> 4, y0 = (cy - rd) >> 4, y1 = (cy + rd) >> 4;
    if (x0 < 0) x0 = 0;
    if (x1 > W - 1) x1 = W - 1;
    if (y0 < 0) y0 = 0;
    if (y1 > H - 1) y1 = H - 1;
    if (amp > 0)
      for (int32_t y = y0; y <= y1; y++)
        for (int32_t x = x0; x <= x1; x++) {
          const int32_t dx = (x << 4) + 8 - cx, dy = (y << 4) + 8 - cy;
          const int32_t t = ((dx * dx + dy * dy) << 8) / rd2;
          if (t >= 256) continue;
          const int kb = (y * W + x) * 3;
          if (t < 192) {
            const int32_t mul = 256 - (amp * (192 - t)) / 192;
            Bd[kb] = (uint8_t)((Bd[kb] * mul) >> 8);
            Bd[kb + 1] = (uint8_t)((Bd[kb + 1] * mul) >> 8);
            Bd[kb + 2] = (uint8_t)((Bd[kb + 2] * mul) >> 8);
          } else {
            const int32_t e = t - 224, a = (amp * (32 - (e < 0 ? -e : e))) >> 6;
            Bd[kb] = c8(Bd[kb] + a);
            Bd[kb + 1] = c8(Bd[kb + 1] + a);
            Bd[kb + 2] = c8(Bd[kb + 2] + a);
          }
        }
  }
  // the ripple a seed sends out as it lands, on the water over the dish
  for (int i = 0; i < n; i++) {
    if (bst[i] != 3) continue;
    const int32_t t = ((bt[i] >> 10) * 256) / (SINK_US >> 10);
    const int32_t rr = 256 + t * 9, X = PX[i], Y = PY[i];
    int32_t x0 = (X - rr - 512) >> 8, x1 = (X + rr + 512) >> 8, y0 = (Y - rr - 512) >> 8, y1 = (Y + rr + 512) >> 8;
    if (x0 < 0) x0 = 0;
    if (x1 > W - 1) x1 = W - 1;
    if (y0 < 0) y0 = 0;
    if (y1 > H - 1) y1 = H - 1;
    const int32_t amp = ((256 - t) * 70) >> 8;
    const int32_t lo = rr > 400 ? (rr - 400) * (rr - 400) : 0, hi = (rr + 400) * (rr + 400);
    for (int32_t y = y0; y <= y1; y++)
      for (int32_t x = x0; x <= x1; x++) {
        const int32_t dx = (x << 8) + 128 - X, dy = (y << 8) + 128 - Y;
        const int32_t d2 = dx * dx + dy * dy;
        if (d2 <= lo || d2 >= hi) continue;
        int32_t e = isqrt(d2) - rr;
        e = e < 0 ? -e : e;
        if (e >= 400) continue;
        const int32_t a = (amp * (400 - e)) / 400;
        const int kb = (y * W + x) * 3;
        Bd[kb] = c8(Bd[kb] + a);
        Bd[kb + 1] = c8(Bd[kb + 1] + a);
        Bd[kb + 2] = c8(Bd[kb + 2] + a);
      }
  }
  // which bead is on top at each LED: the deepest r^2 - d^2, and the runner-up for the seams
  memset(zi, 255, NPX);
  for (int i = 0; i < n; i++) {
    const int32_t r = PR[i], X = PX[i], Y = PY[i], r2 = r * r;
    int32_t x0 = (X - r) >> 8, x1 = (X + r) >> 8, y0 = (Y - r) >> 8, y1 = (Y + r) >> 8;
    if (x0 < 0) x0 = 0;
    if (x1 > W - 1) x1 = W - 1;
    if (y0 < 0) y0 = 0;
    if (y1 > H - 1) y1 = H - 1;
    for (int32_t y = y0; y <= y1; y++) {
      const int32_t dy = (y << 8) + 128 - Y, ry = r2 - dy * dy;
      if (ry <= 0) continue;
      for (int32_t x = x0; x <= x1; x++) {
        const int32_t dx = (x << 8) + 128 - X;
        const int32_t p = ry - dx * dx;
        if (p <= 0) continue;
        const int k = y * W + x;
        if (zi[k] == 255) {
          zb[k] = p;
          z2[k] = 0;
          zi[k] = (uint8_t)i;
        } else if (p > zb[k]) {
          z2[k] = zb[k];
          zb[k] = p;
          zi[k] = (uint8_t)i;
        } else if (p > z2[k]) {
          z2[k] = p;
        }
      }
    }
  }
  // each LED: the dish, or the dish seen through the bead on top. Along a row the LEDs of one bead
  // come in runs, so a run keeps that bead's constants and steps dx * iv and dx * lens by adding;
  // every LED gets the value the JavaScript gives it.
  const int32_t lens256 = lens << 8;
  for (int y = 0; y < H; y++) {
    int pi = -1;
    int32_t dx = 0, dy = 0, iv = 0, ivs = 0, pu = 0, pl = 0, al = 256, len = 0;
    int cvrow = 0, rowS = 0;
    const uint8_t* tl = TL;
    bool crack = false;
    for (int x = 0; x < W; x++) {
      const int k = y * W + x, i = zi[k];
      const int kb = k * 3;
      if (i == 255) {
        PFCanvas::setPixel(x, y, Bd[kb], Bd[kb + 1], Bd[kb + 2]);
        pi = -1;
        continue;
      }
      if (i != pi) {
        pi = i;
        iv = IV[i];
        ivs = iv << 8;
        dx = (x << 8) + 128 - PX[i];
        dy = (y << 8) + 128 - PY[i];
        pu = dx * iv;
        pl = dx * lens;
        // inside the disc |dx| < r, so each cell index is 0..63
        cvrow = ((((((dy * iv) >> 12) + 256) >> 3) & 63) << 6);
        int32_t sy = y - ((dy * lens) >> 16);
        sy = sy < 0 ? 0 : sy > H - 1 ? H - 1 : sy;
        rowS = sy * W;
        tl = TL + i * 48;
        al = AL[i];
        crack = bst[i] == 4;
        if (crack) {
          const int32_t ct = bt[i] > CRACK_US ? CRACK_US : bt[i];
          len = (PR[i] * (ct >> 10)) / (CRACK_US >> 10);
        }
      } else {
        dx += 256;
        pu += ivs;
        pl += lens256;
      }
      const int c = cvrow | ((((pu >> 12) + 256) >> 3) & 63);
      int32_t sx = x - (pl >> 16);
      sx = sx < 0 ? 0 : sx > W - 1 ? W - 1 : sx;
      const int ks = (rowS + sx) * 3;
      const uint8_t* o = tl + SPT[c] * 3;
      int32_t cr = ((int32_t)Bd[ks] * o[0]) >> 8, cg = ((int32_t)Bd[ks + 1] * o[1]) >> 8, cb = ((int32_t)Bd[ks + 2] * o[2]) >> 8;
      const int32_t zz = z2[k];
      if (zz > 0) {
        const int32_t dl = (((zb[k] - zz) >> 8) * iv) >> 14;
        if (dl < 256) {
          const int32_t sm = 256 - (((256 - dl) * m) >> 9);
          cr = (cr * sm) >> 8;
          cg = (cg * sm) >> 8;
          cb = (cb * sm) >> 8;
        }
      }
      const int32_t w = SPW[c];
      cr += w;
      cg += w;
      cb += (w * 240) >> 8;
      if (crack) {
        for (int cc = 0; cc < 3; cc++) {
          const int32_t a = bca[i] + 171 + cc * 341;
          const int32_t ex = cosq(a), ey = sinq(a);
          const int32_t along = (dx * ex + dy * ey) >> 14;
          if (along < 0 || along > len) continue;
          int32_t perp = (dx * ey - dy * ex) >> 14;
          perp = perp < 0 ? -perp : perp;
          if (perp < 300) {
            const int32_t cw = ((300 - perp) * (90 + (m >> 1))) >> 8;
            cr += cw;
            cg += cw;
            cb += cw;
          }
        }
      }
      if (al < 256) {
        cr = Bd[kb] + (((cr - (int32_t)Bd[kb]) * al) >> 8);
        cg = Bd[kb + 1] + (((cg - (int32_t)Bd[kb + 1]) * al) >> 8);
        cb = Bd[kb + 2] + (((cb - (int32_t)Bd[kb + 2]) * al) >> 8);
      }
      PFCanvas::setPixel(x, y, (uint8_t)(cr > 255 ? 255 : cr), (uint8_t)(cg > 255 ? 255 : cg), (uint8_t)(cb > 255 ? 255 : cb));
    }
  }
  PFCanvas::present();
}
}  // namespace WaterBeads
