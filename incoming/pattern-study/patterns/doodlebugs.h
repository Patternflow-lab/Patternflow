// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Doodlebugs
// Author:  patternflow-lab
// Lineage: original, pattern round 546; the pit-building antlion larva (Myrmeleon), whose pits stand at the sand's angle of repose and are spread out over the ground because each larva's flung sand falls into the pits around it
// Twin:    incoming/pattern-study/patterns/doodlebugs.js (the JavaScript is the source of truth)
//
// The device's copy of Doodlebugs, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer, and every table is built from integers so the
// JavaScript builds the same ones. The sand runs 30 ticks a second: up to 36
// larvae keeping or seeking pits, up to 46 pits, ten ants, 96 grains in the
// air, and four rows of the sand's height map softened each tick. A frame
// lights every LED of the open sand from its slope (the height map's and two
// sets of wind ripples read from a 256-step profile), multiplies in a 17 x 33
// grid of cloud shade, then draws each pit as a cone over its disc: depth
// from a square-root table, a unit normal from a reciprocal table, the rim's
// shadow from a chord table. No libm call runs after setup(), nothing is
// allocated after it, and the frame, the height map, the depth buffer and
// the two distance tables come from PFMem.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace Doodlebugs {
const char* NAME = "Doodlebugs";
const char* const KNOB_LABELS[4] = {"Hunger", "Larvae", "Room", "Sun"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int NPX = W * H;
constexpr int32_t TICK = 33333;
constexpr int WARM = 600;
constexpr int MAXP = 46;
constexpr int MAXL = 36;
constexpr int MAXA = 10;
constexpr int MAXG = 96;
constexpr int MAXK = 8;
constexpr int32_t SLOPE = 182;
static const int32_t MOUND[16] = {1, 2, 2, 1, 2, 4, 4, 2, 2, 4, 4, 2, 1, 2, 2, 1};
static const int32_t LARV[5] = {0, 5, 12, 24, 36};

// knobs, opening where the Lab opens them
float hungerK = 0.0f;
float larvaeK = 2.0f;
float roomK = 0.0f;
float sunK = 0.06f;

static int32_t SIN[1024];
static int32_t CIRC[257];
static int32_t INVN[256];
static int32_t INVS = 0;
static int32_t SMO[257];
static int32_t GROOVE[56];
static int32_t PROF[256], DPROF[256];
static int32_t* SQT = nullptr;
static int32_t* RC = nullptr;
static bool tabled = false;

static int16_t* BH = nullptr;
static int16_t* ZB = nullptr;
static int16_t* WARP = nullptr;
static int8_t* ALB = nullptr;
static uint8_t* RM = nullptr;
static uint8_t* FB = nullptr;
static uint16_t* LIT = nullptr;
static uint16_t* PL = nullptr;
static uint16_t* PA = nullptr;
static uint16_t* PC = nullptr;
static int32_t dk[MAXP * 5];
static int16_t DX0[H], DX1[H];
static int32_t rk[10];
static int32_t cgT = -9;
static int16_t LUT[288 * 3];
static int16_t PLUT[257 * 3];
static int16_t KLUT[257 * 3];
static int32_t CC[17];
static int32_t CG[17 * 33];

static int init = 0;
static int32_t acc = 0, tk = 0, seed = 0;
static int32_t k1 = 0, k2 = 512, k3 = 0, k4 = 15;
static uint8_t pa[MAXP], pq[MAXP];
static int32_t px[MAXP], py[MAXP], pr[MAXP], pt[MAXP], pf[MAXP], po[MAXP], pw[MAXP];
static uint8_t la[MAXL];
static int32_t lp[MAXL], lx[MAXL], ly[MAXL], lh[MAXL], lt[MAXL], lw[MAXL], ls[MAXL];
static int32_t lf[MAXL], lb[MAXL], lk[MAXL], lj[MAXL], lq[MAXL];
static uint8_t aa[MAXA];
static int32_t ax[MAXA], ay[MAXA], ah[MAXA], ag[MAXA], at[MAXA];
static int32_t antT = 0;
static uint8_t ga[MAXG], gk[MAXG];
static int32_t gx[MAXG], gy[MAXG], gu[MAXG], gv[MAXG], gT[MAXG], gt[MAXG];
static uint8_t ka[MAXK];
static int32_t kx[MAXK], ky[MAXK], kt[MAXK];
static int32_t wind = 0, windT = 20, gustT = 0, gustL = 0;
static int32_t rdA = 0, raA = 0, rdB = 256, raB = 0, rs = 0, rph = 0;
static int32_t cdir = 0, cxw = 0, cyw = 0, az0 = 0, ph1 = 0, ph2 = 0, ph3 = 0;
static int32_t row = 0;

static inline int32_t sinq(int32_t a) { return SIN[a & 1023]; }
static inline int32_t cosq(int32_t a) { return SIN[(a + 256) & 1023]; }
static inline uint32_t rnd32() { return esp_random(); }
static inline int32_t rndi(int32_t m) { return (int32_t)(((rnd32() >> 16) * (uint32_t)m) >> 16); }
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }

static int32_t isqrt(int32_t n) {
  int32_t r = 0, b = 1 << 30;
  while (b > n) b >>= 2;
  while (b) {
    if (n >= r + b) { n -= r + b; r = (r >> 1) + b; } else r >>= 1;
    b >>= 2;
  }
  return r;
}

static void tables() {
  for (int i = 0; i < 512; i++) {
    const int32_t v = i * (512 - i);
    const int32_t q = (int32_t)(((int64_t)v * 262144) / (1310720 - 4 * v));
    SIN[i] = q;
    SIN[i + 512] = -q;
  }
  for (int j = 0; j < 4096; j++) {
    SQT[j] = isqrt(j << 12);
    RC[j] = j ? 16777216 / isqrt(j << 16) : 0;
  }
  for (int i = 0; i <= 256; i++) CIRC[i] = isqrt(65536 - i * i);
  for (int i = 0; i < 256; i++) INVN[i] = 16777216 / isqrt((256 + i) << 16);
  INVS = INVN[(SLOPE * SLOPE) >> 8];
  for (int i = 0; i <= 256; i++) SMO[i] = (i * i * (768 - 2 * i)) >> 16;
  for (int k = 0; k < 56; k++) {
    const int32_t dq = isqrt(k * 32);
    GROOVE[k] = 0;
    if (dq < 22) GROOVE[k] = -((22 * (484 - dq * dq)) / 484);
    else if (dq < 42) { const int32_t t = dq - 22; GROOVE[k] = (8 * t * (20 - t)) / 100; }
  }
  {
    int32_t raw[256];
    for (int i = 0; i < 256; i++) raw[i] = i < 192 ? -128 + (i * 256) / 192 : 128 - (i - 192) * 4;
    for (int i = 0; i < 256; i++) {
      int32_t sum = 0;
      for (int k = -12; k <= 12; k++) sum += raw[(i + k) & 255];
      PROF[i] = sum / 25;
    }
    for (int i = 0; i < 256; i++) DPROF[i] = (PROF[(i + 1) & 255] - PROF[(i - 1) & 255]) * 8;
  }
  tabled = true;
}

static inline int32_t hsh(int32_t x, int32_t y, int32_t sd) {
  uint32_t h = (uint32_t)x * 374761393u + (uint32_t)y * 668265263u + (uint32_t)sd * 1103515245u;
  h = (h ^ (h >> 15)) * 2246822519u;
  h ^= h >> 13;
  return (int32_t)(h & 255);
}
static int32_t vnoise(int32_t xq, int32_t yq, int sh, int32_t sd) {
  const int32_t cx = xq >> (8 + sh), cy = yq >> (8 + sh);
  const int32_t fx = SMO[(xq >> sh) & 255], fy = SMO[(yq >> sh) & 255];
  const int32_t a = hsh(cx, cy, sd), b = hsh(cx + 1, cy, sd), c = hsh(cx, cy + 1, sd), d = hsh(cx + 1, cy + 1, sd);
  const int32_t top = a + (((b - a) * fx) >> 8), bot = c + (((d - c) * fx) >> 8);
  return top + (((bot - top) * fy) >> 8);
}

static void reset() {
  init = 0; acc = 0; tk = 0; seed = 0;
  k1 = 0; k2 = 512; k3 = 0; k4 = 15;
  for (int p = 0; p < MAXP; p++) { pa[p] = 0; pq[p] = 0; px[p] = py[p] = pr[p] = pt[p] = pf[p] = po[p] = pw[p] = 0; }
  for (int l = 0; l < MAXL; l++) { la[l] = 0; lp[l] = lx[l] = ly[l] = lh[l] = lt[l] = lw[l] = ls[l] = 0; lf[l] = lb[l] = lk[l] = lj[l] = lq[l] = 0; }
  for (int a = 0; a < MAXA; a++) { aa[a] = 0; ax[a] = ay[a] = ah[a] = ag[a] = at[a] = 0; }
  antT = 0;
  for (int g = 0; g < MAXG; g++) { ga[g] = 0; gk[g] = 0; gx[g] = gy[g] = gu[g] = gv[g] = gT[g] = gt[g] = 0; }
  for (int k = 0; k < MAXK; k++) { ka[k] = 0; kx[k] = ky[k] = kt[k] = 0; }
  wind = 0; windT = 20; gustT = 0; gustL = 0;
  rdA = 0; raA = 0; rdB = 256; raB = 0; rs = 0; rph = 0;
  cdir = 0; cxw = 0; cyw = 0; az0 = 0; ph1 = ph2 = ph3 = 0;
  row = 0;
  for (int i = 0; i < NPX; i++) { BH[i] = 0; ZB[i] = 0; WARP[i] = 0; ALB[i] = 0; RM[i] = 0; LIT[i] = 0; PL[i] = 0; PA[i] = 0; PC[i] = 0; }
  for (int k = 0; k < MAXP * 5; k++) dk[k] = 0;
  for (int y = 0; y < H; y++) { DX0[y] = 0; DX1[y] = 0; }
  for (int k = 0; k < 10; k++) rk[k] = 0;
  cgT = -9;
}

static bool ready() { return BH && ZB && WARP && ALB && RM && FB && SQT && RC && LIT && PL && PA && PC; }

void setup() {
  if (!SQT) SQT = (int32_t*)PFMem::alloc(4096 * sizeof(int32_t));
  if (!RC) RC = (int32_t*)PFMem::alloc(4096 * sizeof(int32_t));
  if (!BH) BH = (int16_t*)PFMem::alloc(NPX * sizeof(int16_t));
  if (!ZB) ZB = (int16_t*)PFMem::alloc(NPX * sizeof(int16_t));
  if (!WARP) WARP = (int16_t*)PFMem::alloc(NPX * sizeof(int16_t));
  if (!ALB) ALB = (int8_t*)PFMem::alloc(NPX);
  if (!RM) RM = (uint8_t*)PFMem::alloc(NPX);
  if (!FB) FB = (uint8_t*)PFMem::alloc(NPX * 3);
  if (!LIT) LIT = (uint16_t*)PFMem::alloc(NPX * sizeof(uint16_t));
  if (!PL) PL = (uint16_t*)PFMem::alloc(NPX * sizeof(uint16_t));
  if (!PA) PA = (uint16_t*)PFMem::alloc(NPX * sizeof(uint16_t));
  if (!PC) PC = (uint16_t*)PFMem::alloc(NPX * sizeof(uint16_t));
  if (!ready()) return;
  if (!tabled) tables();
  reset();
}

static int32_t knob256(float v, int32_t lo, int32_t hi) {
  const int32_t q = PFMath::ifloor(v * 256.0f);
  return q < lo ? lo : q > hi ? hi : q;
}

static int32_t wantR(int l) {
  int32_t r = k1 < 0 ? 2048 + ((k1 * 1280) >> 8) : 2048 + ((k1 * 1536) >> 8);
  r = (r * ls[l]) >> 8;
  if (k3 < 0) r = (r * (256 - ((k3 * 128) >> 8))) >> 8;
  if (lf[l] > 0) r = (r * 3) >> 2;
  return r > 4032 ? 4032 : r;
}
static int32_t capF() {
  return k3 < 0 ? 128 - ((k3 * 54) >> 8) : 128 - ((k3 * 70) >> 8);
}
static int32_t nearest2(int32_t x, int32_t y, int skip) {
  int32_t best = 1 << 30;
  for (int p = 0; p < MAXP; p++) {
    if (!pa[p] || p == skip) continue;
    const int32_t dx = (px[p] - x) >> 4, dy = (py[p] - y) >> 4;
    const int32_t d2 = dx * dx + dy * dy;
    if (d2 < best) best = d2;
  }
  return best;
}
static int freePit() {
  for (int p = 0; p < MAXP; p++) if (!pa[p]) return p;
  return -1;
}
static void startPit(int l, int32_t x, int32_t y, int32_t r) {
  const int p = freePit();
  if (p < 0) return;
  pa[p] = 1; px[p] = x; py[p] = y; pr[p] = r; pt[p] = r; pf[p] = 0;
  po[p] = l; pq[p] = 0; pw[p] = 0;
  lp[l] = p; lb[l] = 0;
  lj[l] = rndi(8);
  lq[l] = 450 + rndi(750);
}
static void spawnLarva(int l) {
  la[l] = 1; lp[l] = -1;
  ls[l] = 205 + rndi(116);
  lf[l] = 0; lb[l] = 0; lk[l] = 0; lw[l] = 0;
  lh[l] = rndi(1024); lt[l] = 0;
  int32_t bx = 0, by = 0, bd = -1;
  for (int c = 0; c < 12; c++) {
    const int32_t x = (5 + rndi(54)) * 256 + 128;
    const int32_t y = (5 + rndi(118)) * 256 + 128;
    const int32_t d = nearest2(x, y, -1);
    if (d > bd) { bd = d; bx = x; by = y; }
  }
  lx[l] = bx; ly[l] = by;
  startPit(l, bx, by, 256);
}
static void leavePit(int l, int quick) {
  const int p = lp[l];
  if (p >= 0) { po[p] = -1; pq[p] = (uint8_t)quick; }
  lp[l] = -1;
}
static void dirty(int32_t x0, int32_t x1, int32_t y0, int32_t y1) {
  if (y0 < 0) y0 = 0;
  if (y1 > H - 1) y1 = H - 1;
  if (x0 < 0) x0 = 0;
  if (x1 > W - 1) x1 = W - 1;
  for (int32_t y = y0; y <= y1; y++) {
    if (x0 < DX0[y]) DX0[y] = (int16_t)x0;
    if (x1 > DX1[y]) DX1[y] = (int16_t)x1;
  }
}
static void smoothDisc(int32_t cxp, int32_t cyp, int32_t R) {
  const int32_t r = (R >> 8) + 1, cx = cxp >> 8, cy = cyp >> 8, r2 = (R >> 4) * (R >> 4);
  dirty(cx - r, cx + r, cy - r, cy + r);
  for (int32_t y = cy - r; y <= cy + r; y++)
    for (int32_t x = cx - r; x <= cx + r; x++) {
      if (x < 0 || x >= W || y < 0 || y >= H) continue;
      const int32_t dx = ((x << 8) + 128 - cxp) >> 4, dy = ((y << 8) + 128 - cyp) >> 4;
      if (dx * dx + dy * dy < r2) RM[y * W + x] = 0;
    }
}
static void throwGrain(int32_t x, int32_t y, int32_t ang, int32_t dist, int husk) {
  for (int g = 0; g < MAXG; g++) {
    if (ga[g]) continue;
    const int32_t T = 6 + (dist >> 9);
    ga[g] = 1; gx[g] = x; gy[g] = y; gT[g] = T; gt[g] = 0; gk[g] = (uint8_t)husk;
    gu[g] = ((cosq(ang) >> 6) * dist) / (T << 8);
    gv[g] = ((sinq(ang) >> 6) * dist) / (T << 8);
    return;
  }
}
static void flick(int l, int p, int32_t aim) {
  (void)l;
  const int32_t n = 1 + rndi(3) + (k1 > 128 ? 1 : 0);
  const int32_t reach = 1536 + (k1 + 256) * 12;
  const int32_t base = aim >= 0 ? aim : rndi(1024);
  const int32_t spread = aim >= 0 ? 90 : 400;
  for (int32_t i = 0; i < n; i++) {
    const int32_t a = base + rndi(spread) - (spread >> 1);
    const int32_t dist = pr[p] + 256 + rndi(reach);
    const int32_t x = px[p] + rndi(256) - 128;
    const int32_t y = py[p] + rndi(256) - 128;
    throwGrain(x, y, a, dist, 0);
  }
  pf[p] = pf[p] > 96 ? pf[p] - 96 : 0;
  pw[p] = 4;
}
static void landGrain(int g) {
  const int32_t x = gx[g] + gu[g] * gT[g], y = gy[g] + gv[g] * gT[g];
  if (gk[g]) {
    for (int k = 0; k < MAXK; k++) if (!ka[k]) { ka[k] = 1; kx[k] = x; ky[k] = y; kt[k] = 0; break; }
    return;
  }
  for (int p = 0; p < MAXP; p++) {
    if (!pa[p]) continue;
    const int32_t dx = (x - px[p]) >> 4, dy = (y - py[p]) >> 4, r = pr[p] >> 4;
    if (dx * dx + dy * dy < r * r) { pf[p] += 80; return; }
  }
  const int32_t cx = x >> 8, cy = y >> 8;
  dirty(cx - 2, cx + 3, cy - 2, cy + 3);
  for (int oy = -1; oy < 3; oy++)
    for (int ox = -1; ox < 3; ox++) {
      const int32_t xx = cx + ox, yy = cy + oy;
      if (xx < 0 || xx >= W || yy < 0 || yy >= H) continue;
      const int i = yy * W + xx;
      RM[i] = RM[i] > 40 ? RM[i] - 40 : 0;
      const int32_t v = BH[i] + MOUND[(oy + 1) * 4 + ox + 1];
      BH[i] = (int16_t)(v > 700 ? 700 : v);
    }
}
static void plough(int l) {
  const int32_t x = lx[l], y = ly[l];
  const int32_t cx = x >> 8, cy = y >> 8;
  dirty(cx - 4, cx + 4, cy - 4, cy + 4);
  for (int oy = -3; oy <= 3; oy++)
    for (int ox = -3; ox <= 3; ox++) {
      const int32_t xx = cx + ox, yy = cy + oy;
      if (xx < 0 || xx >= W || yy < 0 || yy >= H) continue;
      const int32_t dx = ((xx << 8) + 128 - x) >> 4, dy = ((yy << 8) + 128 - y) >> 4;
      const int32_t d2 = dx * dx + dy * dy;
      if (d2 >= 1764) continue;
      const int i = yy * W + xx;
      const int32_t g = GROOVE[d2 >> 5];
      if (g < 0) { if (BH[i] > g) BH[i] = (int16_t)g; RM[i] = 0; }
      else if (g > 0) { if (BH[i] < g) BH[i]++; RM[i] = RM[i] >> 1; }
    }
}
static int32_t angleOf(int32_t dx, int32_t dy) {
  const int32_t ax_ = dx < 0 ? -dx : dx, ay_ = dy < 0 ? -dy : dy;
  if (ax_ == 0 && ay_ == 0) return 0;
  int32_t a;
  if (ax_ >= ay_) a = (ay_ * 128) / ax_; else a = 256 - (ax_ * 128) / ay_;
  if (dx < 0) a = 512 - a;
  if (dy < 0) a = 1024 - a;
  return a & 1023;
}

static void tick() {
  tk++;
  if (--gustT <= 0) {
    if (gustL > 0) { gustL = 0; windT = 18; gustT = 1800 + rndi(4500); }
    else {
      gustL = 1;
      windT = 170 + rndi(80);
      gustT = 150 + rndi(300);
      const int32_t d = rndi(1024);
      rs = raA < raB ? 0 : 1;
      if (rs == 0) rdA = d; else rdB = d;
    }
  }
  wind += (windT - wind) >> 5;
  if (windT > wind) wind++;
  if (wind > 70) {
    const int32_t g = (wind - 70) >> 5;
    if (rs == 0) { raA = imin(256, raA + g); if ((tk & 3) == 0 && raB > 0) raB--; }
    else { raB = imin(256, raB + g); if ((tk & 3) == 0 && raA > 0) raA--; }
    rph = (rph + (wind >> 2)) & 65535;
  } else if ((tk & 63) == 0) {
    if (raA > 0) raA--;
    if (raB > 0) raB--;
  }
  if ((tk & 63) == 0) cdir = (cdir + rndi(41) - 20) & 1023;
  const int32_t cs = 24 + (wind >> 4);
  cxw = (cxw + ((cosq(cdir) * cs) >> 14)) & 16777215;
  cyw = (cyw + ((sinq(cdir) * cs) >> 14)) & 16777215;
  ph1 = (ph1 + 5) & 65535; ph2 = (ph2 + 2) & 65535; ph3 = (ph3 + 6) & 65535;

  const int32_t want = LARV[(k2 + 128) >> 8];
  int32_t alive = 0;
  for (int l = 0; l < MAXL; l++) alive += la[l];
  if (alive < want) {
    for (int l = 0; l < MAXL; l++) if (!la[l]) { spawnLarva(l); break; }
  } else if (alive > want) {
    for (int l = MAXL - 1; l >= 0; l--) if (la[l]) { leavePit(l, 1); la[l] = 0; break; }
  }

  const int32_t cf = capF();
  for (int l = 0; l < MAXL; l++) {
    if (!la[l]) continue;
    if (lf[l] > 0) lf[l]--;
    const int p = lp[l];
    if (p < 0) {
      lw[l]++;
      if ((tk & 15) == 0) lt[l] = lt[l] + rndi(9) - 4;
      if (lt[l] > 9) lt[l] = 9; else if (lt[l] < -9) lt[l] = -9;
      lh[l] = (lh[l] + lt[l]) & 1023;
      const int32_t x = lx[l], y = ly[l];
      if (x < 1024 || x > (W - 4) * 256 || y < 1024 || y > (H - 4) * 256) {
        const int32_t tx = (W * 128) - x, ty = (H * 128) - y;
        const int32_t a = (cosq(lh[l]) >> 8) * (tx >> 8) + (sinq(lh[l]) >> 8) * (ty >> 8);
        if (a < 0) lh[l] = (lh[l] + 24) & 1023;
      }
      lx[l] += (cosq(lh[l]) * 21) >> 14;
      ly[l] += (sinq(lh[l]) * 21) >> 14;
      plough(l);
      if (lw[l] > 150 && (tk & 7) == 0) {
        const int32_t w = wantR(l);
        const int32_t d2 = nearest2(lx[l], ly[l], -1);
        const int32_t room = (isqrt(d2) * 16 * cf) >> 8;
        if (room * 8 >= w * 7 || lw[l] > 750) startPit(l, lx[l], ly[l], 256);
      }
      continue;
    }
    const int32_t w = wantR(l);
    const int32_t nn = isqrt(nearest2(px[p], py[p], p)) * 16;
    const int32_t cap = (nn * cf) >> 8;
    int32_t tgt = w < cap ? w : cap;
    if (tgt < 768) tgt = 768;
    pt[p] = tgt;
    const bool grow = pr[p] < tgt - 64;
    if (pr[p] < tgt) pr[p] = imin(tgt, pr[p] + 22);
    else if (pr[p] > tgt) pr[p] = imax(tgt, pr[p] - 12);
    int32_t aim = -1;
    for (int a = 0; a < MAXA; a++) {
      if (aa[a] != 1) continue;
      const int32_t dx = (ax[a] - px[p]) >> 4, dy = (ay[a] - py[p]) >> 4, r = pr[p] >> 4;
      if (dx * dx + dy * dy < r * r) {
        aim = angleOf(dx, dy);
        break;
      }
    }
    const int32_t D = (pr[p] * SLOPE) >> 10;
    const int32_t fill = pf[p] >> 4;
    if (--lj[l] <= 0) {
      int32_t next;
      if (aim >= 0) next = 4;
      else if (grow) next = 3;
      else if (fill > 4) next = 6;
      else next = 40 - ((k1 * 20) >> 8) + rndi(70);
      flick(l, p, aim);
      lj[l] = next;
    }
    if (lk[l] > 0 && --lk[l] == 0) {
      const int32_t ang = rndi(1024);
      const int32_t dist = pr[p] + 768 + rndi(1024);
      throwGrain(px[p], py[p], ang, dist, 1);
      pw[p] = 6;
    }
    if (cap * 2 < w) lb[l] += 2;
    if (fill * 3 > D) lb[l] += 1;
    else if (lb[l] > 0) lb[l]--;
    if (lf[l] == 0 && --lq[l] <= 0) lb[l] = 361;
    if (lb[l] > 360) {
      leavePit(l, 0);
      lx[l] = px[p]; ly[l] = py[p];
      lh[l] = rndi(1024);
      lt[l] = rndi(9) - 4;
      lw[l] = 0; lb[l] = 0;
    }
  }

  const int32_t wf = (wind * wind) >> 12;
  for (int p = 0; p < MAXP; p++) {
    if (!pa[p]) continue;
    if (pw[p] > 0) pw[p]--;
    pf[p] += wf;
    if (po[p] < 0) pf[p] += pq[p] ? 160 : 24;
    const int32_t D = (pr[p] * SLOPE) >> 10;
    if ((pf[p] >> 4) >= D) {
      if (po[p] < 0) { pa[p] = 0; smoothDisc(px[p], py[p], pr[p]); }
      else pf[p] = D << 4;
    }
  }

  for (int g = 0; g < MAXG; g++) {
    if (!ga[g]) continue;
    if (++gt[g] >= gT[g]) { landGrain(g); ga[g] = 0; }
  }
  for (int k = 0; k < MAXK; k++) if (ka[k] && ++kt[k] > 1800 + (wind << 1)) ka[k] = 0;

  if (--antT <= 0) {
    antT = 90 + rndi(180);
    for (int a = 0; a < MAXA; a++) {
      if (aa[a]) continue;
      const int32_t e = rndi(4);
      int32_t x, y, h;
      if (e == 0) { x = rndi(W << 8); y = -256; h = 256; }
      else if (e == 1) { x = rndi(W << 8); y = (H << 8) + 255; h = 768; }
      else if (e == 2) { x = -256; y = rndi(H << 8); h = 0; }
      else { x = (W << 8) + 255; y = rndi(H << 8); h = 512; }
      aa[a] = 1; ax[a] = x; ay[a] = y;
      ah[a] = (h + rndi(300) - 150) & 1023;
      ag[a] = 12 + rndi(18); at[a] = 0;
      break;
    }
  }
  for (int a = 0; a < MAXA; a++) {
    if (!aa[a]) continue;
    if (aa[a] == 2) {
      if (++at[a] > 50) aa[a] = 0;
      continue;
    }
    ah[a] = (ah[a] + rndi(41) - 20) & 1023;
    int32_t vx = (cosq(ah[a]) * 26) >> 14, vy = (sinq(ah[a]) * 26) >> 14;
    for (int p = 0; p < MAXP; p++) {
      if (!pa[p]) continue;
      const int32_t dx = ax[a] - px[p], dy = ay[a] - py[p];
      const int32_t ex = dx >> 4, ey = dy >> 4, r = pr[p] >> 4;
      const int32_t e2 = ex * ex + ey * ey;
      if (e2 >= r * r) continue;
      const int32_t D = (pr[p] * SLOPE) >> 10;
      if ((pf[p] >> 4) * 4 > D * 3) break;
      const int32_t j = e2 >> 4;
      const int32_t rc = RC[j > 4095 ? 4095 : j];
      const int32_t nx = (dx * rc) >> 10, ny = (dy * rc) >> 10;
      vx = ((vx * 5) >> 4) + ((nx * (ag[a] - 22)) >> 12);
      vy = ((vy * 5) >> 4) + ((ny * (ag[a] - 22)) >> 12);
      if (j < 20 && po[p] >= 0) {
        aa[a] = 2; at[a] = 0; ax[a] = px[p]; ay[a] = py[p];
        const int l = po[p];
        lf[l] = 1800;
        lk[l] = 240 + rndi(240);
        lq[l] = 450 + rndi(750);
        pw[p] = 50;
      }
      break;
    }
    if (aa[a] != 1) continue;
    ax[a] += vx; ay[a] += vy;
    if (ax[a] < -512 || ax[a] > (W << 8) + 512 || ay[a] < -512 || ay[a] > (H << 8) + 512) aa[a] = 0;
  }
  for (int a = 0; a < MAXA; a++) {
    if (aa[a] != 1) continue;
    for (int g = 0; g < MAXG; g++) {
      if (!ga[g] || gt[g] != gT[g] - 1) continue;
      const int32_t x = gx[g] + gu[g] * gT[g], y = gy[g] + gv[g] * gT[g];
      const int32_t dx = (x - ax[a]) >> 4, dy = (y - ay[a]) >> 4;
      if (dx * dx + dy * dy < 900) ag[a] = ag[a] > 4 ? ag[a] - 2 : 2;
    }
  }

  const int rows = wind > 100 ? 8 : 4;
  const int dec = wind > 100 ? 5 : 7;
  const int32_t rr = wind > 90 ? (wind - 90) >> 3 : 0;
  for (int n = 0; n < rows; n++) {
    const int y = row;
    row = (row + 1) % H;
    const int up = y > 0 ? -W : 0, dn = y < H - 1 ? W : 0;
    int32_t h0 = W, h1 = -1, m0 = W, m1 = -1;
    for (int x = 0; x < W; x++) {
      const int i = y * W + x;
      const int32_t c = BH[i];
      const int32_t lf_ = x > 0 ? BH[i - 1] : c, rt = x < W - 1 ? BH[i + 1] : c;
      int32_t v = c + ((lf_ + rt + BH[i + up] + BH[i + dn] - 4 * c) >> 4);
      v -= v >> dec;
      if (v != c) { BH[i] = (int16_t)v; if (x < h0) h0 = x; h1 = x; }
      if (rr && RM[i] < 255) { const int32_t m = RM[i] + rr; RM[i] = (uint8_t)(m > 255 ? 255 : m); if (x < m0) m0 = x; m1 = x; }
    }
    if (h1 >= 0) dirty(h0 - 1, h1 + 1, y - 1, y + 1);
    if (m1 >= 0) dirty(m0, m1, y, y);
  }
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &hungerK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &larvaeK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &roomK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &sunK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!ready()) return;
  k1 = knob256(hungerK, -256, 256);
  k2 = knob256(larvaeK, 0, 1024);
  k3 = knob256(roomK, -256, 256);
  k4 = knob256(sunK, -256, 256);
  if (!init) {
    init = 1;
    seed = rndi(65536);
    for (int y = 0; y < H; y++)
      for (int x = 0; x < W; x++) {
        const int i = y * W + x;
        const int32_t xq = x << 8, yq = y << 8;
        WARP[i] = (int16_t)((vnoise(xq, yq, 4, seed) - 128) * 3 + ((vnoise(xq, yq, 3, seed + 1) - 128) >> 1));
        RM[i] = 255;
        ALB[i] = (int8_t)(((vnoise(xq, yq, 2, seed + 2) * 3) >> 5) + (vnoise(xq, yq, 4, seed + 3) >> 4) - 19);
      }
    for (int y = 0; y < H; y++) { DX0[y] = 0; DX1[y] = W - 1; }
    rk[0] = -1;
    az0 = rndi(1024);
    ph1 = rndi(65536);
    ph2 = rndi(65536);
    ph3 = rndi(65536);
    cdir = rndi(1024);
    cxw = rndi(1 << 20);
    cyw = rndi(1 << 20);
    gustT = 600 + rndi(2400);
    wind = 18;
    rdA = rndi(1024);
    raA = 90 + rndi(70);
    rdB = rndi(1024);
    rs = 1;
    antT = 30;
    const int32_t n = LARV[(k2 + 128) >> 8];
    for (int l = 0; l < n; l++) {
      spawnLarva(l);
      const int p = lp[l];
      if (rndi(4) == 0) {
        leavePit(l, 1);
        if (p >= 0) pa[p] = 0;
        lw[l] = rndi(120);
      } else {
        const int32_t rq = (wantR(l) * (150 + rndi(100))) >> 8;
        if (p >= 0) pr[p] = rq;
      }
    }
    for (int t = 0; t < WARM; t++) tick();
  }
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  acc += us;
  while (acc >= TICK) {
    acc -= TICK;
    tick();
  }
}

static inline void put(int x, int y, int32_t r, int32_t g, int32_t b) {
  if (x < 0 || x >= W || y < 0 || y >= H) return;
  const int q = (y * W + x) * 3;
  FB[q] = (uint8_t)r; FB[q + 1] = (uint8_t)g; FB[q + 2] = (uint8_t)b;
}
static inline void lighten(int x, int y, int32_t k) {
  if (x < 0 || x >= W || y < 0 || y >= H) return;
  const int q = (y * W + x) * 3;
  FB[q] = (uint8_t)(FB[q] + (((255 - FB[q]) * k) >> 8));
  FB[q + 1] = (uint8_t)(FB[q + 1] + (((255 - FB[q + 1]) * k) >> 8));
  FB[q + 2] = (uint8_t)(FB[q + 2] + (((255 - FB[q + 2]) * k) >> 8));
}
static inline void darken(int x, int y, int32_t k) {
  if (x < 0 || x >= W || y < 0 || y >= H) return;
  const int q = (y * W + x) * 3;
  FB[q] = (uint8_t)((FB[q] * k) >> 8); FB[q + 1] = (uint8_t)((FB[q + 1] * k) >> 8); FB[q + 2] = (uint8_t)((FB[q + 2] * k) >> 8);
}
static inline int32_t rndj(int a, int k) { return ((hsh(tk >> 1, a, k) & 255) - 128) * 3; }

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!ready() || !init) {
    PFCanvas::present();
    return;
  }
  const int32_t el = k4 < 0 ? 58 + ((k4 * 40) >> 8) : 58 + ((k4 * 107) >> 8);
  const int32_t az = (az0 + ((sinq(ph1 >> 6) * 70) >> 14) + ((sinq(ph2 >> 6) * 40) >> 14)) & 1023;
  const int32_t se = sinq(el), ce = cosq(el);
  const int32_t ux = cosq(az), uy = sinq(az);
  const int32_t Lx = (ux * ce) >> 16, Ly = (uy * ce) >> 16, Lz = se >> 2;
  const int32_t tanE = (se * 256) / ce;
  const int32_t f = el < 80 ? 0 : el > 205 ? 256 : ((el - 80) * 256) / 125;
  const int32_t lo = el > 80 ? 0 : el < 18 ? 256 : ((80 - el) * 256) / 62;
  const int32_t KR = 66 - ((lo * 12) >> 8) + ((f * 44) >> 8), KG = 72 - ((lo * 13) >> 8) + ((f * 43) >> 8), KB = 104 - ((lo * 2) >> 8) + ((f * 36) >> 8);
  const int32_t TR = 206 + ((lo * 2) >> 8) + ((f * 10) >> 8), TG = 192 - ((lo * 14) >> 8) + ((f * 16) >> 8), TB = 168 - ((lo * 20) >> 8) + ((f * 28) >> 8);
  int32_t litF = (Lz * INVN[0]) >> 16;
  if (litF < 16) litF = 16;
  const int32_t SR = ((TR - KR) * 256) / litF, SG = ((TG - KG) * 256) / litF, SB = ((TB - KB) * 256) / litF;
  const int32_t over = 256 - litF < 32 ? 32 : 256 - litF;
  const int32_t HR = ((255 - TR) * 256) / over, HG = ((236 - TG) * 256) / over, HB = ((192 - TB) * 256) / over;
  const int32_t QG = ((224 - TG) * 256) / over, QB = ((160 - TB) * 256) / over;
  const int32_t cov = 70 + ((sinq(ph3 >> 6) * 24) >> 14);
  const int32_t thr = 255 - cov;
  if (tk - cgT >= 4 || tk < cgT) {
    cgT = tk;
    for (int gy = 0; gy < 33; gy++)
      for (int gx_ = 0; gx_ < 17; gx_++) {
        const int32_t xq = (gx_ << 10) + cxw, yq = (gy << 10) + cyw;
        const int32_t v = (vnoise(xq, yq, 5, seed + 7) * 2 + vnoise(xq, yq, 4, seed + 8)) / 3;
        const int32_t m = v - thr;
        CG[gy * 17 + gx_] = m <= -24 ? 256 : m >= 24 ? 150 : 256 - ((m + 24) * 106) / 48;
      }
  }
  const int32_t kAx = (20 * cosq(rdA)) >> 14, kAy = (20 * sinq(rdA)) >> 14;
  const int32_t kBx = (20 * cosq(rdB)) >> 14, kBy = (20 * sinq(rdB)) >> 14;
  const int32_t aA = (22 * raA) >> 8, aB = (22 * raB) >> 8;
  const int32_t rp = rph >> 8;
  if (rk[0] != aA || rk[1] != aB || rk[2] != rp || rk[3] != kAx || rk[4] != kAy || rk[5] != kBx || rk[6] != kBy ||
      rk[7] != Lx || rk[8] != Ly || rk[9] != Lz) {
    rk[0] = aA; rk[1] = aB; rk[2] = rp; rk[3] = kAx; rk[4] = kAy; rk[5] = kBx; rk[6] = kBy; rk[7] = Lx; rk[8] = Ly; rk[9] = Lz;
    for (int y = 0; y < H; y++) { DX0[y] = 0; DX1[y] = W - 1; }
  }
  const int32_t L8 = Lz << 8;
  for (int p = 0; p < MAXP; p++) {
    int32_t R = 0, zq = 0, X = 0, Y = 0, sl = 0;
    if (pa[p]) {
      const int32_t Rr = pr[p] & ~31;
      if (Rr >= 256) {
        const int32_t D = (Rr * SLOPE) >> 10;
        int32_t zf, sp = SLOPE;
        if (po[p] >= 0) zf = (((pf[p] >> 4) - D) >> 3) << 3;
        else {
          const int32_t rem = D - (pf[p] >> 4);
          sp = rem > 0 ? (((SLOPE * rem) / D) >> 3) << 3 : 0;
          zf = -((Rr * sp) >> 10);
        }
        if (zf < -1) { R = Rr; zq = zf; X = px[p]; Y = py[p]; sl = sp; }
      }
    }
    const int k = p * 5;
    if (R != dk[k] || zq != dk[k + 1] || X != dk[k + 2] || Y != dk[k + 3] || sl != dk[k + 4]) {
      if (dk[k]) dirty((dk[k + 2] - dk[k]) >> 8, (dk[k + 2] + dk[k]) >> 8, (dk[k + 3] - dk[k]) >> 8, (dk[k + 3] + dk[k]) >> 8);
      if (R) dirty((X - R) >> 8, (X + R) >> 8, (Y - R) >> 8, (Y + R) >> 8);
      dk[k] = R; dk[k + 1] = zq; dk[k + 2] = X; dk[k + 3] = Y; dk[k + 4] = sl;
    }
  }

  const int32_t ua = ux << 8, ub = uy << 8;
  for (int y = 0; y < H; y++) {
    const int32_t sa = DX0[y], sb = DX1[y];
    if (sa > sb) continue;
    DX0[y] = W; DX1[y] = -1;
    for (int32_t x = sa; x <= sb; x++) {
      const int i = y * W + x;
      const int32_t c = BH[i];
      const int32_t lf_ = x > 0 ? BH[i - 1] : c, rt = x < W - 1 ? BH[i + 1] : c;
      const int32_t up = y > 0 ? BH[i - W] : c, dn = y < H - 1 ? BH[i + W] : c;
      int32_t gxs = (rt - lf_) * 2, gys = (dn - up) * 2;
      const int32_t rm = RM[i];
      if (aA && rm) {
        const int32_t ia = (x * kAx + y * kAy + (WARP[i] >> 2) + rp) & 255;
        const int32_t d = (aA * DPROF[ia] * rm) >> 8;
        gxs += (d * kAx) >> 9; gys += (d * kAy) >> 9;
      }
      if (aB && rm) {
        const int32_t ib = (x * kBx + y * kBy + (WARP[i] >> 2) + rp) & 255;
        const int32_t d = (aB * DPROF[ib] * rm) >> 8;
        gxs += (d * kBx) >> 9; gys += (d * kBy) >> 9;
      }
      int32_t g2 = (gxs * gxs + gys * gys) >> 8;
      if (g2 > 255) g2 = 255;
      int32_t lit = (((L8 - gxs * Lx - gys * Ly) >> 8) * INVN[g2]) >> 16;
      if (lit < 0) lit = 0; else if (lit > 256) lit = 256;
      LIT[i] = (uint16_t)((lit * (256 + ALB[i])) >> 8);
      ZB[i] = 32767; PC[i] = 0;
    }
    for (int p = 0; p < MAXP; p++) {
      const int k = p * 5;
      const int32_t R = dk[k];
      if (!R) continue;
      const int32_t pcy = dk[k + 3], dy = (y << 8) + 128 - pcy;
      if (dy >= R || dy <= -R) continue;
      const int32_t zf = dk[k + 1], pcx = dk[k + 2], sl = dk[k + 4], inv = INVN[(sl * sl) >> 8];
      int32_t oq = (sl * 384) / SLOPE;
      if (oq > 256) oq = 256;
      const int32_t R2 = R * R, dy2 = dy * dy;
      int32_t x0 = (pcx - R) >> 8, x1 = (pcx + R) >> 8;
      if (x0 < sa) x0 = sa;
      if (x1 > sb) x1 = sb;
      if (x0 > x1) continue;
      const int32_t invR = 16777216 / R;
      const int32_t dx0 = (x0 << 8) + 128 - pcx;
      int32_t aq = dx0 * ux + dy * uy, bq = dy * ux - dx0 * uy;
      for (int32_t x = x0; x <= x1; x++, aq += ua, bq -= ub) {
        const int32_t dx = (x << 8) + 128 - pcx;
        const int32_t d2 = dx * dx + dy2;
        if (d2 >= R2) continue;
        const int32_t j = d2 >> 12;
        int32_t z = -(((R - SQT[j]) * sl) >> 10);
        int flat = 0;
        if (z <= zf) { z = zf; flat = 1; }
        const int i = y * W + x;
        if (z >= ZB[i]) continue;
        ZB[i] = (int16_t)z;
        int32_t lq_;
        if (flat) lq_ = Lz;
        else {
          const int32_t rc = RC[j];
          const int32_t nx = (dx * rc) >> 10, ny = (dy * rc) >> 10;
          const int32_t rd = (nx * Lx + ny * Ly) >> 12;
          lq_ = ((Lz - ((sl * rd) >> 8)) * inv) >> 12;
        }
        int32_t lit = lq_ >> 4;
        if (lit < 0) lit = 0;
        const int32_t a = aq >> 14, b = bq >> 14;
        int32_t ci = ((b < 0 ? -b : b) * invR) >> 16;
        if (ci > 256) ci = 256;
        const int32_t t = ((R * CIRC[ci]) >> 8) - a;
        const int32_t dep = -z * 4;
        const int32_t m = ((t * tanE) >> 8) - dep;
        const int32_t sf = m >= 128 ? 256 : m <= -128 ? 0 : m + 128;
        lit = (lit * sf) >> 8;
        int32_t amb = 256 - (dep >> 3);
        if (amb < 120) amb = 120;
        const int32_t cv = R - SQT[j];
        PL[i] = (uint16_t)(lit > 256 ? 256 : lit);
        PA[i] = (uint16_t)amb;
        PC[i] = (uint16_t)(((cv < 256 ? cv : 256) * oq) >> 8);
      }
    }
  }
  for (int le = 0; le < 288; le++) {
    int32_t r, g, b;
    if (le > litF) {
      const int32_t e = le - litF;
      r = TR + ((HR * e) >> 8); g = TG + ((HG * e) >> 8); b = TB + ((HB * e) >> 8);
    } else { r = ((SR * le) >> 8) + KR; g = ((SG * le) >> 8) + KG; b = ((SB * le) >> 8) + KB; }
    LUT[le * 3] = (int16_t)(r > 255 ? 255 : r);
    LUT[le * 3 + 1] = (int16_t)(g > 255 ? 255 : g);
    LUT[le * 3 + 2] = (int16_t)(b > 255 ? 255 : b);
  }
  for (int v = 0; v <= 256; v++) {
    const int q = v * 3;
    if (v > litF) {
      const int32_t e = v - litF;
      PLUT[q] = (int16_t)(TR - KR + ((HR * e) >> 8));
      PLUT[q + 1] = (int16_t)(TG - KG + ((QG * e) >> 8));
      PLUT[q + 2] = (int16_t)(TB - KB + ((QB * e) >> 8));
    } else {
      PLUT[q] = (int16_t)((SR * v) >> 8);
      PLUT[q + 1] = (int16_t)((SG * v) >> 8);
      PLUT[q + 2] = (int16_t)((SB * v) >> 8);
    }
    KLUT[q] = (int16_t)((KR * v) >> 8);
    KLUT[q + 1] = (int16_t)((KG * v) >> 8);
    KLUT[q + 2] = (int16_t)((KB * v) >> 8);
  }

  for (int y = 0; y < H; y++) {
    const int32_t fy = (y & 3) << 6;
    const int r0 = (y >> 2) * 17, r1 = r0 + 17;
    for (int gx_ = 0; gx_ < 17; gx_++) CC[gx_] = CG[r0 + gx_] + (((CG[r1 + gx_] - CG[r0 + gx_]) * fy) >> 8);
    for (int x = 0; x < W; x++) {
      const int i = y * W + x;
      const int gx_ = x >> 2;
      const int32_t cl = CC[gx_] + (((CC[gx_ + 1] - CC[gx_]) * ((x & 3) << 6)) >> 8);
      const int u = ((LIT[i] * cl) >> 8) * 3;
      int32_t r = LUT[u], g = LUT[u + 1], b = LUT[u + 2];
      const int32_t cv = PC[i];
      if (cv) {
        const int up = ((PL[i] * cl) >> 8) * 3, uk = PA[i] * 3;
        int32_t pr_ = PLUT[up] + KLUT[uk], pg_ = PLUT[up + 1] + KLUT[uk + 1], pb_ = PLUT[up + 2] + KLUT[uk + 2];
        if (pr_ > 255) pr_ = 255;
        if (pg_ > 255) pg_ = 255;
        if (pb_ > 255) pb_ = 255;
        if (cv < 256) {
          r += ((pr_ - r) * cv) >> 8; g += ((pg_ - g) * cv) >> 8; b += ((pb_ - b) * cv) >> 8;
        } else { r = pr_; g = pg_; b = pb_; }
      }
      const int q = i * 3;
      FB[q] = (uint8_t)r; FB[q + 1] = (uint8_t)g; FB[q + 2] = (uint8_t)b;
    }
  }
  for (int p = 0; p < MAXP; p++) {
    if (!pa[p] || pw[p] <= 0 || po[p] < 0) continue;
    const int cx = px[p] >> 8, cy = py[p] >> 8;
    darken(cx, cy, 90); darken(cx + 1, cy, 140);
  }

  const int32_t tq = tanE < 40 ? 40 : tanE;
  const int32_t shx = (-ux * 256) / tq, shy = (-uy * 256) / tq;
  for (int k = 0; k < MAXK; k++) {
    if (!ka[k]) continue;
    darken(kx[k] >> 8, ky[k] >> 8, 120);
  }
  for (int a = 0; a < MAXA; a++) {
    if (!aa[a]) continue;
    int32_t x = ax[a], y = ay[a];
    if (aa[a] == 2) { x += rndj(a, 0); y += rndj(a, 1); }
    const int32_t hx = (cosq(ah[a]) * 230) >> 14, hy = (sinq(ah[a]) * 230) >> 14;
    darken((x + (shx >> 7)) >> 8, (y + (shy >> 7)) >> 8, 200);
    put((x + hx) >> 8, (y + hy) >> 8, 46, 26, 18);
    put((x - hx) >> 8, (y - hy) >> 8, 30, 16, 12);
  }
  for (int g = 0; g < MAXG; g++) {
    if (!ga[g]) continue;
    const int32_t t = gt[g], T = gT[g];
    const int32_t x = gx[g] + gu[g] * t, y = gy[g] + gv[g] * t;
    const int32_t hgt = (t * (T - t) * 1280) / (T * T);
    darken((x + ((shx * hgt) >> 14)) >> 8, (y + ((shy * hgt) >> 14)) >> 8, 200);
    if (gk[g]) put(x >> 8, y >> 8, 60, 40, 30);
    else lighten(x >> 8, y >> 8, 120);
  }

  for (int y = 0; y < H; y++)
    for (int x = 0; x < W; x++) {
      const int q = (y * W + x) * 3;
      PFCanvas::setPixel(x, y, FB[q], FB[q + 1], FB[q + 2]);
    }
  PFCanvas::present();
}

}  // namespace Doodlebugs
