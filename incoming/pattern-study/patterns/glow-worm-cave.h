// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Glow Worm Cave
// Author:  patternflow-lab
// Lineage: the glow-worm caves of New Zealand and Australia (Arachnocampa, whose lanterns go out when the cave is startled, from memory); the lights sit on a hashed grid of cells in a pinhole projection of the ceiling, so the whole cave is a pure function of the clock; original, pattern round 391
// Twin:    incoming/pattern-study/patterns/glow-worm-cave.js (the JavaScript is the source of truth)
//
// The device's copy of Glow Worm Cave, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integers. setup() builds the tables once (sine, a tile
// of rock, the two colour ramps, the glow at the far end of the cave, and for
// every pixel above the horizon where it lies on the arch of the roof) and
// takes 55 KB of PFMem for the two colour maps and those pixel tables. A
// frame walks four layers of hashed cells, a few hundred of them lit, and for
// each worm that is lit does one projection with a few divisions, then lays
// its pool of light into a map half the panel's size and its bright core into
// the full-size maps. One pass over the roof reads the pools back with
// bilinear weights, lays the rock tile over them in perspective and adds the
// glow; the river is the top of the map read back upside down, shaken by two
// ripples; one pass turns the maps into colour. No libm call runs after
// setup() and nothing is allocated.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace GlowWormCave {
const char* NAME = "Glow Worm Cave";
const char* const KNOB_LABELS[4] = {"Colony", "Hush", "Stream", "Fed"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = FRAME_W;
constexpr int H = FRAME_H;
constexpr int NPX = W * H;
constexpr int HZ = 72;           // the horizon
constexpr int FXQ = 46 * 256;    // focal length in LEDs, Q8
constexpr int ZMIN = 40;         // nearest a light is drawn, Q4 (16 to a unit)
constexpr int ER = 150;          // how far a noise carries, Q4
constexpr int HC = 176;          // the ceiling's height over the boat at the middle of the cave
constexpr int EYE = 16;
constexpr int HZW = HZ * W;
constexpr int LW = 32;           // the pools of light are laid in a map half the panel's size, with a cell of margin all round
constexpr int LH = 36;
constexpr int LS = 34;
constexpr int LR = 38;

// knobs, opening where the Lab opens them
float colonyK = 0.0f;
float hushK = 2.0f;
float streamK = 0.0f;
float fedK = 0.06f;

static const int BZ[5] = {40, 90, 190, 390, 740};
static const int BC[4] = {9, 18, 36, 72};

static int16_t SIN[1024];  // Q14
static int16_t HP[257];
static int16_t CP[257];
static uint8_t TEX[4096];
static uint8_t PG[3072];
static uint8_t PB[3072];
static int32_t HF[LS * LR];

static uint32_t rs = 1u;
static uint32_t rnd() {
  rs ^= rs << 13;
  rs ^= rs >> 17;
  rs ^= rs << 5;
  return rs;
}

static uint32_t hashv(int x, int y, int s) {
  uint32_t h = (uint32_t)x * 0x27d4eb2du ^ (uint32_t)y * 0x165667b1u ^ (uint32_t)s * 0x9e3779b1u;
  h = (h ^ (h >> 15)) * 0x85ebca6bu;
  h = (h ^ (h >> 13)) * 0xc2b2ae35u;
  return h ^ (h >> 16);
}

static int isqrt(int v) {
  int r = 0, b = 1 << 30;
  while (b > v) b >>= 2;
  while (b != 0) {
    if (v >= r + b) {
      v -= r + b;
      r = (r >> 1) + b;
    } else {
      r >>= 1;
    }
    b >>= 2;
  }
  return r;
}

// value noise on a lattice of 1 << sh texels, wrapped over the 64 by 64 tile
static int vn(int x, int y, int sh, int s) {
  const int cs = (1 << sh) - 1;
  const int ix = x >> sh, iy = y >> sh;
  const int fx = (x & cs) << (8 - sh), fy = (y & cs) << (8 - sh);
  const int sx = (fx * fx * (768 - 2 * fx)) >> 16, sy = (fy * fy * (768 - 2 * fy)) >> 16;
  const int n = (64 >> sh) - 1;
  const int a = (int)(hashv(ix & n, iy & n, s) & 255u), b = (int)(hashv((ix + 1) & n, iy & n, s) & 255u);
  const int c = (int)(hashv(ix & n, (iy + 1) & n, s) & 255u), d = (int)(hashv((ix + 1) & n, (iy + 1) & n, s) & 255u);
  const int top = a + (((b - a) * sx) >> 8), bot = c + (((d - c) * sx) >> 8);
  return top + (((bot - top) * sy) >> 8);
}

// a colour ramp of 1024 steps from piecewise linear stops: position, r, g, b
static void grad(uint8_t* out, const int (*stops)[4], int n) {
  for (int k = 0; k + 1 < n; k++) {
    const int* a = stops[k];
    const int* b = stops[k + 1];
    for (int i = a[0]; i <= b[0]; i++)
      for (int c = 0; c < 3; c++) out[i * 3 + c] = (uint8_t)(a[1 + c] + (((b[1 + c] - a[1 + c]) * (i - a[0])) / (b[0] - a[0])));
  }
}

// pixel tables, allocated in setup()
static int16_t* ag = nullptr;
static int16_t* ab = nullptr;
static uint8_t* HAZE = nullptr;
static int16_t* AZ = nullptr;
static int16_t* AX = nullptr;

static bool tablesBuilt = false;

static void buildTables() {
  if (tablesBuilt) return;
  tablesBuilt = true;
  for (int i = 0; i < 512; i++) {
    const int64_t v = (int64_t)i * (512 - i);
    const int q = (int)((v * 262144) / (1310720 - 4 * v));
    SIN[i] = (int16_t)q;
    SIN[i + 512] = (int16_t)(-q);
  }
  for (int t = 0; t <= 256; t++) {
    HP[t] = (int16_t)(((256 - t) * (256 - t)) >> 8);
    CP[t] = (int16_t)(((256 - t) * (256 - t) * (256 - t)) >> 16);
  }
  for (int y = 0; y < 64; y++)
    for (int x = 0; x < 64; x++) {
      const int v = (vn(x, y, 3, 41) * 5 + vn(x, y, 2, 42) * 3 + vn(x, y, 1, 43) * 2) / 10;
      int a = 128 + (((v - 128) * 5) >> 1);
      a = a < 0 ? 0 : a > 255 ? 255 : a;
      const int k = abs(vn(x, y, 3, 77) - 128);
      const int c = k < 9 ? (9 - k) * 24 : 0;
      a -= c;
      TEX[y * 64 + x] = (uint8_t)(a < 0 ? 0 : a);
    }
  static const int SG[6][4] = {{0, 0, 0, 0}, {60, 0, 10, 12}, {200, 2, 70, 62}, {450, 30, 190, 150}, {750, 150, 250, 205}, {1023, 235, 255, 240}};
  static const int SB[6][4] = {{0, 0, 0, 0}, {60, 0, 6, 16}, {200, 4, 40, 110}, {450, 40, 120, 230}, {750, 150, 200, 255}, {1023, 225, 240, 255}};
  grad(PG, SG, 6);
  grad(PB, SB, 6);
}

// where the axis of the cave runs sideways at distance zq, Q4
static int bend(int zq) {
  const int a = (int)(((uint32_t)zq * 15u) >> 4) & 1023;
  const int b = ((int)(((uint32_t)zq * 33u) >> 4) + 300) & 1023;
  return ((SIN[a] * 52) >> 14) + ((SIN[b] * 18) >> 14);
}

// state
bool built = false;
static uint32_t tr = 0u, tms = 0u;
static int seedv = 0;
static int zqv = 0, zacc = 0, vq8 = 176;
static int pk = 250, rcap = 2048, ivl = 20000, dks = 190, dzT = -15360, rhk = 29, ampF = 250, ramp = 130, tlk = 256, ambk = 85, alq = 256;
static uint32_t nextEv = 7000u;
static int evK = 0;
static uint32_t evT[4];
static int evX[4], evZ[4], evH[4];

// one light's pool of light on the roof, in the half-size map; the rock is laid over it afterwards
static void halo(int sx, int sy, int R8, int A) {
  const int cx = sx >> 1, cy = sy >> 1, r = R8 >> 1;
  const int S = (r * r) >> 8;
  const int rcp = 16777216 / S;
  int x0 = (cx - r) >> 8, x1 = (cx + r) >> 8, y0 = (cy - r) >> 8, y1 = (cy + r) >> 8;
  if (x0 < 0) x0 = 0;
  if (y0 < 0) y0 = 0;
  if (x1 > LW - 1) x1 = LW - 1;
  if (y1 > LH - 1) y1 = LH - 1;
  for (int py = y0; py <= y1; py++) {
    const int dy = py * 256 + 128 - cy;
    const int dy2 = dy * dy;
    int i = (py + 1) * LS + x0 + 1;
    for (int px = x0; px <= x1; px++, i++) {
      const int dx = px * 256 + 128 - cx;
      const int d2 = (dx * dx + dy2) >> 8;
      if (d2 < S) HF[i] += (HP[(d2 * rcp) >> 16] * A) >> 8;
    }
  }
}

// one light's bright core, full size, in the two colour maps
static void core(int sx, int sy, int rc8, int coreA, int wd) {
  const int Sc = (rc8 * rc8) >> 8;
  const int rcc = 16777216 / Sc;
  int x0 = (sx - rc8) >> 8, x1 = (sx + rc8) >> 8, y0 = (sy - rc8) >> 8, y1 = (sy + rc8) >> 8;
  if (x0 < 0) x0 = 0;
  if (y0 < 0) y0 = 0;
  if (x1 > W - 1) x1 = W - 1;
  if (y1 > H - 1) y1 = H - 1;
  for (int py = y0; py <= y1; py++) {
    const int dy = py * 256 + 128 - sy;
    const int dy2 = dy * dy;
    for (int px = x0; px <= x1; px++) {
      const int dx = px * 256 + 128 - sx;
      const int d2 = (dx * dx + dy2) >> 8;
      if (d2 < Sc) {
        const int v = (CP[(d2 * rcc) >> 16] * coreA) >> 8;
        if (v > 0) {
          const int i = py * W + px;
          const int g = (v * (256 - wd)) >> 8;
          ag[i] = (int16_t)(ag[i] + g);
          ab[i] = (int16_t)(ab[i] + (v - g));
        }
      }
    }
  }
}

// the sticky thread a worm hangs below itself, with beads on it, spread over two columns so that it slides smoothly
static void strand(int sx, int sy, int len, int wd, int a, int bph) {
  const int cx = (sx - 128) >> 8, fr = (sx - 128) & 255;
  const int cy = (sy - 128) >> 8, fy = (sy - 128) & 255;
  for (int k = 2; k <= len + 1; k++) {
    int v = (a * (256 - (((k - 1) * 256) / (len + 1)))) >> 8;
    if (((k + bph) & 3) == 0) v += v >> 1;
    const int g = (v * (256 - wd)) >> 8;
    const int vb = v - g;
    for (int j = 0; j < 2; j++) {
      const int py = cy + k + j;
      if (py < 0 || py >= H) continue;
      const int wy = j ? fy : 256 - fy;
      for (int c = 0; c < 2; c++) {
        const int px = cx + c;
        if (px < 0 || px >= W) continue;
        const int wx = c ? fr : 256 - fr;
        const int wgt = (wx * wy) >> 8;
        const int i = py * W + px;
        ag[i] = (int16_t)(ag[i] + ((g * wgt) >> 8));
        ab[i] = (int16_t)(ab[i] + ((vb * wgt) >> 8));
      }
    }
  }
}

void setup() {
  buildTables();
  if (!ag) ag = (int16_t*)PFMem::alloc((size_t)NPX * 2);
  if (!ab) ab = (int16_t*)PFMem::alloc((size_t)NPX * 2);
  if (!HAZE) HAZE = (uint8_t*)PFMem::alloc((size_t)HZW);
  if (!AZ) AZ = (int16_t*)PFMem::alloc((size_t)HZW * 2);
  if (!AX) AX = (int16_t*)PFMem::alloc((size_t)HZW * 2);
  if (!ag || !ab || !HAZE || !AZ || !AX) return;
  for (int y = 0; y < HZ; y++)
    for (int x = 0; x < W; x++) {
      const int dx = x - 32, dy = y - HZ;
      HAZE[y * W + x] = (uint8_t)(22000 / (200 + dx * dx * 5 + dy * dy * 10));
      AZ[y * W + x] = 0;
      AX[y * W + x] = 0;
      if (y >= HZ - 2) continue;
      const int num = 2 * x + 1 - 64, den = 2 * (HZ - y) - 1;
      const int R2 = ((num * num) << 16) / (den * den);
      const int T = ((R2 >> 4) * HC) >> 5;
      if (T > 200000) continue;
      const int s12 = isqrt((4096 + T) * 4096);
      const int hh = (2 * HC * 4096) / (4096 + s12);
      AZ[y * W + x] = (int16_t)(hh * 92 / den);
      AX[y * W + x] = (int16_t)(num * hh / den);
    }
  rs = esp_random() | 1u;
  for (int i = 0; i < 8; i++) rnd();
  seedv = (int)(rnd() & 0xffffu);
  zqv = 4000 + (int)(rnd() & 8191u);
  tms = 20000u + (rnd() & 8191u);
  tr = 0u;
  zacc = 0;
  vq8 = 176;
  pk = 250;
  rcap = 2048;
  ivl = 20000;
  dks = 190;
  dzT = -15360;
  rhk = 29;
  ampF = 250;
  ramp = 130;
  tlk = 256;
  ambk = 85;
  alq = 256;
  evK = 0;
  for (int e = 0; e < 4; e++) {
    evT[e] = (uint32_t)(-99999);
    evX[e] = evZ[e] = evH[e] = 0;
  }
  nextEv = tms + 7000u;
  built = true;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &colonyK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &hushK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &streamK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &fedK, 0.0f, 1.0f, 1.0f / 48.0f);
  if (!built) return;
  const int cq = PFMath::ifloor((colonyK + 1.0f) * 128.0f);
  const int hq = PFMath::ifloor(hushK * 64.0f);
  const int gq = PFMath::ifloor((streamK + 1.0f) * 128.0f);
  const int fq = PFMath::ifloor(fedK * 256.0f);
  pk = 70 + ((cq * 400) >> 8);
  rcap = 2560 - ((cq * 1024) >> 8);
  vq8 = 64 + ((gq * gq * 448) >> 16);
  ramp = 60 + ((gq * 340) >> 8);
  ivl = hq == 0 ? 0 : 5000 + (((256 - hq) * (256 - hq) * 60000) >> 16);
  dks = 120 + ((hq * 136) >> 8);
  dzT = ((hq * hq * 6) >> 4) - 20480;
  rhk = 50 - ((fq * 28) >> 8);
  ampF = 300 - ((fq * 220) >> 8);
  ambk = 110 - ((fq * 55) >> 8);
  tlk = 330 - ((fq * 190) >> 8);
  const uint32_t us = (uint32_t)(dt * 1000000.0f + 0.5f);
  tr += us;
  uint32_t msu = tr / 1000u;
  if (msu > 250u) msu = 250u;
  tr -= (tr / 1000u) * 1000u;
  tms += msu;
  const uint32_t t = tms;
  zacc += vq8 * (int)msu;
  const int stp = zacc / 16000;
  zqv += stp;
  zacc -= stp * 16000;
  // a noise starts somewhere ahead in the cave, at a time that is its own
  if (ivl > 0 && (int32_t)(t - nextEv) >= 0) {
    int slot = 0;
    for (int e = 1; e < 4; e++)
      if ((int32_t)(t - evT[e]) > (int32_t)(t - evT[slot])) slot = e;
    evK++;
    const uint32_t h = hashv(evK, 7, 5 + seedv);
    const int z0 = zqv + 140 + (int)(h % 360u);
    evT[slot] = t;
    evZ[slot] = z0;
    evX[slot] = bend(z0) + (int)((h >> 10) & 127u) - 64;
    evH[slot] = 24 + (int)((h >> 17) & 63u);
    nextEv = t + (uint32_t)((ivl * (60 + (int)(hashv(evK, 9, 5 + seedv) % 80u))) / 100);
  }
  if (ivl == 0) nextEv = t + 3000u;
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!built || !ag) {
    PFCanvas::present();
    return;
  }
  for (int i = 0; i < NPX; i++) {
    ag[i] = 0;
    ab[i] = 0;
  }
  for (int i = 0; i < LS * LR; i++) HF[i] = 0;
  const uint32_t t = tms;
  const int zq = zqv;
  const int seed = seedv;
  const int bc = bend(zq);
  const int sl = (bend(zq + 16) - bend(zq - 16)) * 8;
  const int wavePh = (int)(((uint32_t)t * 1393u) >> 16);
  const int rh = rhk;
  int alSum = 0, alWt = 0;
  for (int bd = 0; bd < 4; bd++) {
    const int cw = BC[bd];
    const int zlo = BZ[bd], zhi = BZ[bd + 1];
    const int wlo = bd ? zlo / 9 : 8, whi = bd < 3 ? zhi / 9 : 40;
    const int iz0 = (zq + zlo - wlo) / cw, iz1 = (zq + zhi + whi) / cw;
    const int nx = (((9 * (zhi + whi)) / 10) + 70) / cw;
    for (int iz = iz0; iz <= iz1; iz++)
      for (int ix = -nx; ix <= nx; ix++) {
        const int pf = 120 + (((int)(hashv(ix >> 1, iz >> 1, seed + 5 + bd) & 255u) * 136) >> 8);
        for (int s = 0; s < 3; s++) {
          const uint32_t h = hashv(ix, iz, seed + s * 977 + bd * 131);
          int thr = ((pk - s * 128) * pf) >> 8;
          thr = thr > 256 ? 256 : thr;
          int ap = (thr - (int)(h & 255u)) * 12;
          if (ap <= 0) continue;
          if (ap > 256) ap = 256;
          const int Z = iz * cw + ((((int)((h >> 16) & 255u)) * cw) >> 8);
          const int zr = Z - zq;
          if (zr < ZMIN) continue;
          int la = bd ? (zr - (zlo - wlo)) * 256 / (2 * wlo) : (zr - ZMIN) * 256 / 16;
          la = la < 0 ? 0 : la > 256 ? 256 : la;
          int lb = (zhi + whi - zr) * 256 / (2 * whi);
          lb = lb < 0 ? 0 : lb > 256 ? 256 : lb;
          const int lod = (la * lb) >> 8;
          if (lod == 0) continue;
          const int X = ix * cw + ((((int)((h >> 8) & 255u)) * cw) >> 8);
          const int hq = HC - ((X * X) >> 7) + ((((int)((h >> 24) & 255u) - 128) * 13) >> 7);
          if (hq < 10) continue;
          const int bz = bend(Z);
          const int xr = X + bz - bc - ((sl * zr) >> 8);
          const int sx = 8192 + (FXQ * xr / zr);
          int R8 = rh * FXQ / zr;
          R8 = R8 > rcap ? rcap : R8 < 512 ? 512 : R8;
          if (sx + R8 < 0 || sx - R8 > W * 256) continue;
          const int sy = HZ * 256 - (FXQ * hq / zr);
          if (sy + R8 < 0) continue;
          const uint32_t h2 = hashv(ix, iz, seed + 3 + s * 977 + bd * 131);
          const int base = 150 + (int)(h2 & 127u);
          const int m = 2600 + (int)((h2 >> 7) & 4095u);
          const int ph = (int)((((uint32_t)t * (uint32_t)m) >> 16) + ((h2 >> 19) & 1023u)) & 1023;
          const int wph = (wavePh + Z * 3) & 1023;
          const int f = 176 + ((SIN[ph] * 40 + SIN[wph] * 40) >> 14);
          const uint32_t h3 = hashv(ix, iz, seed + 9 + s * 977 + bd * 131);
          // some of the colony rests, each worm on its own slow turn
          int al = (SIN[((int)(((uint32_t)t * (uint32_t)(700 + (int)((h3 & 31u) << 4))) >> 16) + (int)(h3 >> 18)) & 1023] - dzT) >> 4;
          al = al < 0 ? 0 : al > 256 ? 256 : al;
          const int Xw = X + bz;
          for (int e = 0; e < 4; e++) {
            const int age = (int32_t)(t - evT[e]);
            if (age < 0 || age > 24000) continue;
            const int ex = Xw - evX[e], ez = Z - evZ[e], eh = hq - evH[e];
            const int d = isqrt(ex * ex + ez * ez + eh * eh);
            if (d >= ER) continue;
            const int u = age - ((d * 1000) >> 7);
            if (u < 0) continue;
            const int dark = ((2500 + (int)((h3 >> 5) & 8191u)) * dks) >> 8;
            int ae = 256;
            if (u < 160) {
              ae = 256 - ((u * 205) >> 7);
            } else if (u < 160 + dark) {
              ae = 0;
            } else if (u < 160 + dark + 2400) {
              const int r = ((u - 160 - dark) * 109) >> 10;
              ae = (r * r * (768 - 2 * r)) >> 16;
            }
            // the noise dies away toward the edge of its sphere, and a worm it reaches never goes quite out
            if (d > 100) ae = 256 - (((256 - ae) * ((ER - d) * 5)) >> 8);
            ae = ae < 44 ? 44 : ae;
            al = (al * ae) >> 8;
          }
          alSum += al * lod;
          alWt += lod;
          if (al == 0) continue;
          const int ZA = 256 - ((zr * 100) >> 10);
          int amp = (base * f) >> 8;
          amp = (amp * ZA) >> 8;
          amp = (amp * lod) >> 8;
          amp = (amp * al) >> 8;
          amp = (amp * ap) >> 8;
          amp = (amp * ampF) >> 8;
          int wd = (zr - 80) >> 1;
          wd = wd < 0 ? 0 : wd > 256 ? 256 : wd;
          int rc8 = 3 * FXQ / zr;
          rc8 = rc8 < 280 ? 280 : rc8 > 800 ? 800 : rc8;
          halo(sx, sy, R8, (amp * 3) >> 2);
          core(sx, sy, rc8, amp * 5, wd);
          const int tlen = (FXQ * ((tlk * (10 + (int)((h2 >> 29) << 1))) >> 8) / zr) >> 8;
          if (tlen >= 3) strand(sx, sy, tlen > 24 ? 24 : tlen, wd, (amp >> 1) + 70, (int)((h2 >> 3) & 3u));
        }
      }
  }

  // the rock is lit by the colony, so it goes dark when the worms do
  const int alAvg = alWt > 0 ? alSum / alWt : 256;
  alq += (alAvg - alq) >> 3;
  const int aml = 64 + ((alq * 192) >> 8);
  // the roof, one pass: the pools of light read back from the half-size map, the rock tile laid over them in perspective, a little light on the rock from everything, and the glow at the far end
  for (int y = 0; y < HZ; y++) {
    const int lrow = ((y >> 1) + 1) * LS + 1;
    const int m = (y & 1) ? LS : -LS;
    for (int x = 0; x < W; x++) {
      const int i = y * W + x;
      const int li = lrow + (x >> 1);
      const int n = (x & 1) ? 1 : -1;
      int lt = (9 * HF[li] + 3 * HF[li + n] + 3 * HF[li + m] + HF[li + n + m]) >> 4;
      if (lt > 160) lt = 160 + ((lt - 160) >> 1);
      const int z = AZ[i];
      int a = ag[i];
      int b = ab[i] + ((HAZE[i] * aml) >> 8);
      if (z != 0 && z <= 300) {
        const int tx = TEX[((((zq + z) >> 3) & 63) << 6) | (((AX[i] + 640) >> 3) & 63)];
        const int fz = z > 200 ? ((300 - z) * 256) / 100 : 256;
        a += (((tx * fz * ambk) >> 16) * aml) >> 8;
        if (lt > 0) {
          const int v = (lt * (24 + ((tx * 232) >> 8))) >> 8;
          int wd = ((z - 60) * 21) >> 4;
          wd = wd < 0 ? 0 : wd > 256 ? 256 : wd;
          const int g = (v * (256 - wd)) >> 8;
          a += g;
          b += v - g;
        }
      } else if (lt > 0) {
        b += (lt * 140) >> 8;
      }
      ag[i] = (int16_t)a;
      ab[i] = (int16_t)b;
    }
  }
  // the river: the roof upside down, shaken sideways and a little up and down by two sets of ripples
  for (int y = HZ + 1; y < H; y++) {
    const int k = y - HZ;
    const int ph0 = (int)((((uint32_t)t * 3011u) >> 16) + (uint32_t)(y * 53)) & 1023;
    const int ph1 = (int)((((uint32_t)t * 1721u) >> 16) - (uint32_t)(y * 29) + 400u) & 1023;
    const int rf = 200 - ((k * 100) >> 6);
    for (int x = 0; x < W; x++) {
      const int dx = ((SIN[(ph0 + x * 17) & 1023] + SIN[(ph1 + x * 9) & 1023]) * ramp) >> 22;
      const int dy = (SIN[(ph1 + x * 21) & 1023] * ramp) >> 24;
      const int sy = HZ - ((k * 15) >> 4) + dy, sx = x + dx;
      if (sy < 0 || sy >= HZ || sx < 0 || sx >= W) continue;
      const int j = sy * W + sx;
      const int i = y * W + x;
      ag[i] = (int16_t)((ag[j] * rf) >> 8);
      ab[i] = (int16_t)((ab[j] * rf) >> 8);
    }
  }
  for (int y = 0; y < H; y++)
    for (int x = 0; x < W; x++) {
      const int i = y * W + x;
      int a = ag[i], b = ab[i];
      if ((a | b) < 24) {
        PFCanvas::setPixel(x, y, 0, 0, 0);
        continue;
      }
      a = a > 1023 ? 1023 : a;
      b = b > 1023 ? 1023 : b;
      int r = PG[a * 3] + PB[b * 3];
      int g = PG[a * 3 + 1] + PB[b * 3 + 1];
      int bl = PG[a * 3 + 2] + PB[b * 3 + 2];
      r = r > 255 ? 255 : r;
      g = g > 255 ? 255 : g;
      bl = bl > 255 ? 255 : bl;
      PFCanvas::setPixel(x, y, (uint8_t)r, (uint8_t)g, (uint8_t)bl);
    }
  PFCanvas::present();
}
}  // namespace GlowWormCave
