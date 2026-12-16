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
// JavaScript builds the same ones. A frame moves at most 160 beads, pushes
// every pressed pair apart twice (a square root and two divisions a pair),
// and then draws in three passes over each bead's own box: its coloured
// shadow and focus onto a copy of the dish, its depth r^2 - d^2 into a
// buffer that keeps the deepest bead and the runner-up at each LED, and then
// one shade per LED: the dish seen through that bead's lens, tinted, its
// rim, seam and glint. No libm call runs after setup(), nothing is allocated
// after it, and the statics stay under 20 KB.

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
static const int COUNTS[5] = {10, 18, 30, 48, 76};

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
static uint16_t* Bd = nullptr;
static uint8_t* Ob = nullptr;
static int32_t* zb = nullptr;
static int32_t* z2 = nullptr;
static uint8_t* zi = nullptr;

static inline int32_t sinq(int32_t a) { return SIN[a & 1023]; }
static inline int32_t cosq(int32_t a) { return SIN[(a + 256) & 1023]; }

static int32_t isqrt(int32_t n) {
  if (n <= 0) return 0;
  int32_t x = n, y = (x + 1) >> 1;
  while (y < x) {
    x = y;
    y = (x + n / x) >> 1;
  }
  return x;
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
    SHP[i] = (uint8_t)(120 + ((i * 136) >> 8));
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
      int32_t l = 40 + (112 * 5200) / (5200 + dx * dx + dy * dy);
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

static int32_t baseRadius() {
  const int32_t phi = k1 >= 0 ? 205 + ((k1 * 115) >> 8) : 205 + ((k1 * 125) >> 8);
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

static void relax() {
  for (int i = 0; i < nb; i++) {
    if (bst[i] == 2) continue;
    const int32_t ri = br[i];
    for (int j = i + 1; j < nb; j++) {
      if (bst[j] == 2) continue;
      const int32_t rr = ri + br[j];
      const int32_t dx = (bx[j] >> 4) - (bx[i] >> 4);
      if (dx >= rr || -dx >= rr) continue;
      const int32_t dy = (by[j] >> 4) - (by[i] >> 4);
      if (dy >= rr || -dy >= rr) continue;
      const int32_t d2 = dx * dx + dy * dy;
      if (d2 >= rr * rr) continue;
      int32_t d = isqrt(d2);
      int32_t ex = dx, ey = dy;
      if (d < 1) {
        d = 1;
        ex = ((i * 37 + j * 11) & 1) ? 1 : -1;
        ey = 0;
      }
      const int32_t push = ((rr - d) * 3) >> 3;
      const int32_t px = ((ex * push) / d) * 16, py = ((ey * push) / d) * 16;
      bx[i] -= px; by[i] -= py; bx[j] += px; by[j] += py;
    }
  }
  for (int i = 0; i < nb; i++) {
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
  const int32_t gam = ((((kst * kst) >> 10) * 80) >> 8);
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
      const int32_t tx = (-dy * 65536 - dx * 24576) / den, ty = (dx * 65536 - dy * 24576) / den;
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
    int live = 0, lifted = 0;
    for (int i = 0; i < nb; i++) {
      if (bst[i] == 2) continue;
      live++;
      const int32_t dx = (bx[i] - sx) >> 8, dy = (by[i] - sy) >> 8, rr = rad >> 8;
      if (dx * dx + dy * dy < rr * rr && bst[i] != 4) {
        bst[i] = 2;
        bt[i] = 0;
        lifted++;
      }
    }
    scx = sx;
    scy = sy;
    srad = rad;
    const int32_t want = nt - (live - lifted);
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
  if (!Bd) Bd = (uint16_t*)PFMem::alloc(NPX * 3 * sizeof(uint16_t));
  if (!Ob) Ob = (uint8_t*)PFMem::alloc(NPX * 3);
  if (!zb) zb = (int32_t*)PFMem::alloc(NPX * sizeof(int32_t));
  if (!z2) z2 = (int32_t*)PFMem::alloc(NPX * sizeof(int32_t));
  if (!zi) zi = (uint8_t*)PFMem::alloc(NPX);
  nb = 0;
  nt = 0;
  oW = 0;
  oS1 = 0x1d000000u;
  oS2 = 0x6a000000u;
}

static bool ready() { return BASE && Bd && Ob && zb && z2 && zi; }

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
  const int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  step(us, true);
}

static inline uint8_t c8(int32_t v) { return (uint8_t)(v > 255 ? 255 : v < 0 ? 0 : v); }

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
  }
  // the dish with every bead's coloured shadow and focus on it
  for (int k = 0; k < NPX * 3; k++) Bd[k] = BASE[k];
  for (int i = 0; i < n; i++) {
    const int32_t r = PR[i], al = AL[i];
    const int32_t ox = PX[i] + ((r * 150) >> 8), oy = PY[i] + ((r * 200) >> 8);
    int32_t x0 = (ox - r) >> 8, x1 = (ox + r) >> 8, y0 = (oy - r) >> 8, y1 = (oy + r) >> 8;
    if (x0 < 0) x0 = 0;
    if (x1 > W - 1) x1 = W - 1;
    if (y0 < 0) y0 = 0;
    if (y1 > H - 1) y1 = H - 1;
    const int32_t iv = IV[i];
    const int32_t sr = 256 - (((256 - TR[i]) * 3) >> 2), sg = 256 - (((256 - TG[i]) * 3) >> 2), sb = 256 - (((256 - TB[i]) * 3) >> 2);
    const int32_t dm = (dim * al) >> 8, ca = (caus * al) >> 8;
    const int32_t tr = TR[i], tg = TG[i], tb = TB[i];
    for (int32_t y = y0; y <= y1; y++) {
      const int32_t v = ((((y << 8) + 128 - oy) * iv) >> 12);
      for (int32_t x = x0; x <= x1; x++) {
        const int32_t u = ((((x << 8) + 128 - ox) * iv) >> 12);
        const int32_t q = (u * u + v * v) >> 8;
        if (q >= 256) continue;
        const int k = (y * W + x) * 3;
        const int32_t sh = 256 - ((dm * SHP[q]) >> 8);
        const int32_t cp = (CAP[q] * ca) >> 8;
        const int32_t r0 = ((((int32_t)Bd[k] * sh) >> 8) * sr) >> 8;
        const int32_t g0 = ((((int32_t)Bd[k + 1] * sh) >> 8) * sg) >> 8;
        const int32_t b0 = ((((int32_t)Bd[k + 2] * sh) >> 8) * sb) >> 8;
        Bd[k] = (uint16_t)(r0 + ((cp * tr) >> 8));
        Bd[k + 1] = (uint16_t)(g0 + ((cp * tg) >> 8));
        Bd[k + 2] = (uint16_t)(b0 + ((cp * tb) >> 8));
      }
    }
  }
  // which bead is on top at each LED: the deepest r^2 - d^2, and the runner-up for the seams
  memset(zi, 255, NPX);
  memset(zb, 0, NPX * sizeof(int32_t));
  memset(z2, 0, NPX * sizeof(int32_t));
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
        if (p > zb[k]) {
          z2[k] = zb[k];
          zb[k] = p;
          zi[k] = (uint8_t)i;
        } else if (p > z2[k]) {
          z2[k] = p;
        }
      }
    }
  }
  // each LED: the dish, or the dish seen through the bead on top
  for (int y = 0; y < H; y++) {
    for (int x = 0; x < W; x++) {
      const int k = y * W + x, i = zi[k];
      const int kb = k * 3;
      int32_t r, g, b;
      if (i == 255) {
        r = Bd[kb];
        g = Bd[kb + 1];
        b = Bd[kb + 2];
      } else {
        const int32_t dx = (x << 8) + 128 - PX[i], dy = (y << 8) + 128 - PY[i];
        const int32_t iv = IV[i];
        const int32_t u = (dx * iv) >> 12, v = (dy * iv) >> 12;
        int32_t q = (u * u + v * v) >> 8;
        q = q > 256 ? 256 : q;
        const int32_t nz = NZ[q];
        int32_t sx = x - ((dx * lens) >> 16);
        int32_t sy = y - ((dy * lens) >> 16);
        sx = sx < 0 ? 0 : sx > W - 1 ? W - 1 : sx;
        sy = sy < 0 ? 0 : sy > H - 1 ? H - 1 : sy;
        const int ks = (sy * W + sx) * 3;
        const int32_t th = 128 + (nz >> 1);
        const int32_t tr = 256 - (((256 - TR[i]) * th) >> 8), tg = 256 - (((256 - TG[i]) * th) >> 8), tb = 256 - (((256 - TB[i]) * th) >> 8);
        const int32_t rd = 256 - ((RIM[q] * m) >> 8);
        r = ((((int32_t)Bd[ks] * tr) >> 8) * rd) >> 8;
        g = ((((int32_t)Bd[ks + 1] * tg) >> 8) * rd) >> 8;
        b = ((((int32_t)Bd[ks + 2] * tb) >> 8) * rd) >> 8;
        const int32_t zz = z2[k];
        if (zz > 0) {
          const int32_t dl = (((zb[k] - zz) >> 8) * iv) >> 14;
          if (dl < 256) {
            const int32_t sm = ((256 - dl) * m) >> 9;
            r = (r * (256 - sm)) >> 8;
            g = (g * (256 - sm)) >> 8;
            b = (b * (256 - sm)) >> 8;
          }
        }
        const int32_t lit = (-(u * -150 + v * -200)) >> 8;
        int32_t w = lit > 0 ? (((RIMH[q] * lit) >> 8) * m) >> 8 : 0;
        const int32_t hd = (u * -70 + v * -93 + nz * 228) >> 8;
        w += hd > 0 ? (GLT[hd > 256 ? 256 : hd] * gm) >> 8 : 0;
        r += w;
        g += w;
        b += (w * 240) >> 8;
        if (bst[i] == 4) {
          const int32_t ct = bt[i] > CRACK_US ? CRACK_US : bt[i];
          const int32_t len = (PR[i] * (ct >> 10)) / (CRACK_US >> 10);
          for (int c = 0; c < 3; c++) {
            const int32_t a = bca[i] + 171 + c * 341;
            const int32_t ex = cosq(a), ey = sinq(a);
            const int32_t along = (dx * ex + dy * ey) >> 14;
            if (along < 0 || along > len) continue;
            int32_t perp = (dx * ey - dy * ex) >> 14;
            perp = perp < 0 ? -perp : perp;
            if (perp < 300) {
              const int32_t cv = ((300 - perp) * (90 + (m >> 1))) >> 8;
              r += cv;
              g += cv;
              b += cv;
            }
          }
        }
        const int32_t al = AL[i];
        if (al < 256) {
          r = Bd[kb] + (((r - (int32_t)Bd[kb]) * al) >> 8);
          g = Bd[kb + 1] + (((g - (int32_t)Bd[kb + 1]) * al) >> 8);
          b = Bd[kb + 2] + (((b - (int32_t)Bd[kb + 2]) * al) >> 8);
        }
      }
      Ob[kb] = c8(r);
      Ob[kb + 1] = c8(g);
      Ob[kb + 2] = c8(b);
    }
  }
  // the ripple a seed sends out as it lands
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
    for (int32_t y = y0; y <= y1; y++)
      for (int32_t x = x0; x <= x1; x++) {
        const int32_t dx = (x << 8) + 128 - X, dy = (y << 8) + 128 - Y;
        const int32_t d = isqrt(dx * dx + dy * dy);
        int32_t e = d - rr;
        e = e < 0 ? -e : e;
        if (e >= 400) continue;
        const int32_t a = (amp * (400 - e)) / 400;
        const int kb = (y * W + x) * 3;
        Ob[kb] = c8(Ob[kb] + a);
        Ob[kb + 1] = c8(Ob[kb + 1] + a);
        Ob[kb + 2] = c8(Ob[kb + 2] + a);
      }
  }
  for (int y = 0; y < H; y++)
    for (int x = 0; x < W; x++) {
      const int kb = (y * W + x) * 3;
      PFCanvas::setPixel(x, y, Ob[kb], Ob[kb + 1], Ob[kb + 2]);
    }
  PFCanvas::present();
}
}  // namespace WaterBeads
