// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Ball Lightning
// Author:  patternflow-lab
// Lineage: ball lightning, the glowing sphere people report floating through rooms and woods after a storm (Kugelblitz; Arago collected accounts in 1838, from memory); here a point source in uniform fog, lighting vertical cylinders and a floor; original, pattern round 385
// Twin:    incoming/pattern-study/patterns/ball-lightning.js (the JavaScript is the source of truth)
//
// The device's copy of Ball Lightning, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integers. setup() builds the lookup tables once (sine,
// e to the minus x, a 176-step logarithmic scale of squared distance with the
// inverse cube and the inverse distance cut on it, bark, leaf litter and a
// 64 by 64 value noise) and puts the forty trunks in the wood. When Grove or
// Mist moves a step, the nearest trunk on each of the 64 columns is found
// again by an exact integer cylinder hit, and the mist tables are cut again.
// A frame lights one LED in three, on a slanted lattice that steps along each
// frame, and shows the other two thirds as they were; it lights every LED on
// the first frame, while a flare, a hiss or the stroke is up, in a box round
// the ball and wherever a spark or the arc is. A lit LED reads the face it
// lands on (trunk, ground or open air), the lamp's light on that face, the
// haze round the lamp, the sphere with its turning plasma, the ground's wet
// reflection of it, the moon's glow behind the drifting banks of mist, and the
// stroke, with a few table reads each. No libm call runs after setup() and
// nothing is allocated. PFMem gives 48 KB in setup() (the spark map 8, the
// stroke map 8 and the last colours 32) and the statics come to 29.0 KB. The
// clocks are 32-bit integers that wrap by themselves.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace BallLightning {
const char* NAME = "Ball Lightning";
const char* const KNOB_LABELS[4] = {"Roam", "Mist", "Charge", "Grove"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int NPX = FRAME_W * FRAME_H;
constexpr int CYR = 76;    // the horizon sits on this row
constexpr int FZ = 128;    // focal length in half-LED steps; screen x and y are counted in halves
constexpr int HC = 26;     // the camera's height above the ground, sixteenths of a metre
constexpr int ZMAX = 640;  // how far the wood goes, 40 m
constexpr int NTR = 40;    // trunk slots
constexpr int NSP = 12;    // sparks

// knobs, opening where the Lab opens them
float roamK = 0.0f;
float mistK = 2.0f;
float chargeK = 0.0f;
float groveK = 0.06f;

static int16_t SIN[1024];  // Q14, 1024 steps a turn
static int32_t EXPT[256];  // e to the minus i/32, Q16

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

// the exact floor of a square root, by bits: no libm, same answer as the JavaScript's corrected Math.sqrt
static int isqrt(uint64_t v) {
  uint64_t r = 0, bit = 1ull << 62;
  while (bit > v) bit >>= 2;
  while (bit) {
    if (v >= r + bit) {
      v -= r + bit;
      r = (r >> 1) + bit;
    } else {
      r >>= 1;
    }
    bit >>= 2;
  }
  return (int)r;
}

// a squared distance cut into 176 steps, eight to the octave
static inline int lidx(int v) {
  if (v < 8) return v;
  const int e = 31 - __builtin_clz((uint32_t)v);
  const int i = ((e - 3) << 3) + ((v >> (e - 3)) & 7) + 8;
  return i > 175 ? 175 : i;
}

static int32_t RQ[176];    // and its distance, in units
static int32_t R3[176];    // one over the cube of it, for a lamp's light on a face
static int32_t G0[176];    // and one over the distance, in sixteenths, for the haze

// pieces that depend on the mist, rebuilt when the knob moves a step
static int32_t EXA[176];   // how much of the lamp's light on a face is left after the mist between, Q16
static int32_t GT[176];    // the haze round the lamp
static int32_t ATT[84];    // how much of a face's own colour reaches the eye by depth, Q8
static uint8_t TM[1024];   // brightness out of the sum of lights

// the wood
static int32_t TRX[NTR], TRZ[NTR], TRR[NTR], TRR0[NTR], TRT[NTR];  // TRR0 is a trunk's girth at the opening, which Grove thickens
static int16_t XS[FRAME_W];
static int16_t YS[FRAME_H];
static int16_t ZF[FRAME_H];   // where the ground meets the eye's ray on each row
static int32_t ZC[FRAME_W];   // the nearest trunk on each column
static int32_t NXC[FRAME_W];  // how it faces, Q8
static int32_t NZC[FRAME_W];
static int32_t TNC[FRAME_W];  // its tone
static int32_t BXC[FRAME_W];  // where across it the bark texture reads
static uint8_t BARK[4096];    // bark, 64 across by 64 round
static uint8_t FLN[4096];     // leaf litter on the floor
static uint8_t FOGN[4096];    // smooth value noise on a torus, for wisps of fog and the plasma inside the ball
static int16_t ORBT[256];     // the ball's brightness from its middle (0) to its rim (255)
static int16_t AMBY[FRAME_H]; // the moonlit haze by row, brightest along the horizon
static int16_t MOONT[176];    // the moon's glow in the haze by squared distance across or down the screen, 256 at the middle
static int16_t ENVS[256];     // a flare over a second, 4 ms a step: up fast, down slow
static uint8_t LR[256], LG[256], LB[256];
static bool tablesBuilt = false;

static const int LEMBER[6][4] = {{0, 0, 0, 0}, {30, 60, 6, 4}, {80, 170, 24, 8}, {140, 240, 70, 20}, {200, 255, 130, 56}, {255, 255, 210, 150}};
static const int LGOLD[6][4] = {{0, 0, 0, 0}, {30, 64, 14, 6}, {80, 190, 56, 12}, {140, 255, 126, 36}, {200, 255, 196, 100}, {255, 255, 246, 214}};
static const int LBLUE[6][4] = {{0, 0, 0, 0}, {30, 20, 26, 80}, {80, 70, 100, 210}, {140, 150, 180, 255}, {200, 215, 230, 255}, {255, 250, 252, 255}};

static int CR = 0, CG = 0, CB = 0;
static void ramp(const int (*keys)[4], int n, int x) {
  if (x <= keys[0][0]) {
    CR = keys[0][1];
    CG = keys[0][2];
    CB = keys[0][3];
    return;
  }
  for (int i = 1; i < n; i++) {
    if (x <= keys[i][0]) {
      const int* k0 = keys[i - 1];
      const int* k1 = keys[i];
      const int f = ((x - k0[0]) * 256) / (k1[0] - k0[0]);
      CR = k0[1] + (((k1[1] - k0[1]) * f) >> 8);
      CG = k0[2] + (((k1[2] - k0[2]) * f) >> 8);
      CB = k0[3] + (((k1[3] - k0[3]) * f) >> 8);
      return;
    }
  }
  const int* k = keys[n - 1];
  CR = k[1];
  CG = k[2];
  CB = k[3];
}

// state
static uint8_t* SPK = nullptr;  // sparks and the scorch, one byte an LED
static uint8_t* ARC = nullptr;  // the stroke
static uint32_t* FB = nullptr;  // the colour each LED last got, three bytes
static bool fbv = false;
static int ph = 0;
bool built = false;
static uint32_t tr = 0u, tms = 0u;
static int acc = 0;
static int sk = -1, mk = -1;
static int lx_ = 40 << 12, ly_ = 6 << 12, lz_ = 200 << 12;  // the ball, Q12 units
static int vx_ = 0, vy_ = 0, vz_ = 0;
static int tx_ = 40 << 12, ty_ = 6 << 12, tz_ = 200 << 12;
static int tt = 0;
static int gk = 0, ek = 256, a2 = 100, ang = 0, fl = 0;
static int nact = 24;
static int gq = -1;
static int mx = 30, my = -118, fx = 0, fy = 0, mf = 256;
// flare, hiss, sparks and the stroke
static int sg = 9999, ns = 5000, hs = 0, nh = 7000, hn = 0;
static int spx[NSP], spy[NSP], spz[NSP], svx[NSP], svy[NSP], svz[NSP], slf[NSP], pxp[NSP], pyp[NSP];
static int nsp = 0;
static int stk = -1, nst = 16000;
static int arx[9], ary[9];
static int scx = 0, scy = 0, sct = 99999;

static void rebuildColumns(int n) {
  for (int x = 0; x < FRAME_W; x++) {
    const int xs = XS[x];
    const int a = xs * xs + FZ * FZ;
    int best = ZMAX, bj = -1;
    for (int j = 0; j < n; j++) {
      const int b = xs * TRX[j] + FZ * TRZ[j];
      const int c = TRX[j] * TRX[j] + TRZ[j] * TRZ[j] - TRR[j] * TRR[j];
      const int64_t disc = (int64_t)b * b - (int64_t)a * c;
      if (disc > 0) {
        const int num = b - isqrt((uint64_t)disc);
        if (num > 0) {
          const int z = (FZ * num) / a;
          if (z > 0 && z < best) {
            best = z;
            bj = j;
          }
        }
      }
    }
    ZC[x] = best;
    if (bj < 0) {
      NXC[x] = 0;
      NZC[x] = -256;
      TNC[x] = 0;
      BXC[x] = 0;
    } else {
      const int px = (xs * best) >> 7;
      const int dxn = px - TRX[bj], dzn = best - TRZ[bj];
      int nx = (dxn * 256) / TRR[bj];
      int nz = (dzn * 256) / TRR[bj];
      nx = nx < -256 ? -256 : nx > 256 ? 256 : nx;
      nz = nz < -256 ? -256 : nz > 0 ? 0 : nz;
      NXC[x] = nx;
      NZC[x] = nz;
      TNC[x] = TRT[bj];
      BXC[x] = ((nx + 256) >> 3) + bj * 13;
    }
  }
}

static void buildTables() {
  if (tablesBuilt) return;
  int32_t LREP[176];  // the squared distance each step stands for
  // Bhaskara's rational sine in integers, so the table matches the browser's bit for bit
  for (int i = 0; i < 512; i++) {
    const int64_t v = (int64_t)i * (512 - i);
    const int q = (int)((v * 262144) / (1310720 - 4 * v));
    SIN[i] = (int16_t)q;
    SIN[i + 512] = (int16_t)(-q);
  }
  EXPT[0] = 65536;
  for (int i = 1; i < 256; i++) EXPT[i] = (int32_t)(((uint32_t)EXPT[i - 1] * 63520u) >> 16);
  for (int i = 0; i < 176; i++) {
    if (i < 8) {
      LREP[i] = i < 1 ? 1 : i;
    } else {
      const int e3 = (i - 8) >> 3, m = (i - 8) & 7;
      LREP[i] = ((8 + m) << e3) + ((1 << e3) >> 1);
    }
  }
  for (int i = 0; i < 176; i++) {
    const int v = LREP[i] < 16 ? 16 : LREP[i];
    const int r = isqrt((uint64_t)v);
    RQ[i] = isqrt((uint64_t)LREP[i]);
    R3[i] = (int32_t)(1073741824ll / ((int64_t)v * (r < 1 ? 1 : r)));
    const int r16 = isqrt((uint64_t)LREP[i] * 256u);
    G0[i] = 67108864 / (r16 < 16 ? 16 : r16);
  }
  for (int v = 0; v < 1024; v++) {
    const int o = (v * 330) / (v + 170);
    TM[v] = (uint8_t)(o > 255 ? 255 : o);
  }
  for (int j = 0; j < NTR; j++) {
    const uint32_t zf = (uint32_t)((j * 40503 + 9001) & 65535);
    const int z = 72 + (int)((((zf * zf) >> 16) * 540u) >> 16);
    const int xr = ((z * 9) >> 4) + 24;
    const int u = (int)(hashv(j, 1, 7) & 1023u) - 512;
    TRZ[j] = z;
    TRX[j] = (u * xr) >> 9;
    const int base = 2 + (int)(hashv(j, 2, 7) & 3u);
    const int far = (z >> 6) + 1;
    TRR0[j] = base > far ? base : far;
    TRR[j] = TRR0[j];
    TRT[j] = (int)(hashv(j, 3, 7) & 255u);
  }
  for (int x = 0; x < FRAME_W; x++) XS[x] = 2 * x - 63;
  for (int y = 0; y < FRAME_H; y++) YS[y] = 2 * y + 1 - 2 * CYR;
  for (int y = 0; y < FRAME_H; y++) {
    if (YS[y] > 0) {
      const int z = (FZ * HC) / YS[y];
      ZF[y] = z > ZMAX ? ZMAX : z;
    } else {
      ZF[y] = 32767;
    }
  }
  for (int i = 0; i < 4096; i++) {
    const int x = i & 63, y = i >> 6;
    const int a = (int)(hashv(x, 0, 11) & 255u);
    const int b = (int)(hashv(x >> 1, y >> 2, 12) & 255u);
    BARK[i] = (uint8_t)((a >> 2) + (b >> 1) + 60);
    const int c = (int)(hashv(x, y, 21) & 255u);
    const int d = (int)(hashv(x >> 2, y >> 2, 22) & 255u);
    FLN[i] = (uint8_t)((c >> 2) + (d >> 1) + 60);
  }
  {
    int gv[64];
    for (int i = 0; i < 64; i++) gv[i] = (int)(hashv(i & 7, i >> 3, 31) & 255u);
    for (int y = 0; y < 64; y++) {
      for (int x = 0; x < 64; x++) {
        const int gx = x * 8, gy = y * 8;
        const int ix = gx >> 6, iy = gy >> 6;
        int fxx = (gx & 63) << 2, fyy = (gy & 63) << 2;
        fxx = (fxx * fxx * (768 - 2 * fxx)) >> 16;
        fyy = (fyy * fyy * (768 - 2 * fyy)) >> 16;
        const int ix1 = (ix + 1) & 7, iy1 = (iy + 1) & 7;
        const int a = gv[iy * 8 + ix], b = gv[iy * 8 + ix1], c = gv[iy1 * 8 + ix], d = gv[iy1 * 8 + ix1];
        const int top = a * (256 - fxx) + b * fxx, bot = c * (256 - fxx) + d * fxx;
        FOGN[y * 64 + x] = (uint8_t)((top * (256 - fyy) + bot * fyy) >> 16);
      }
    }
  }
  for (int f = 0; f < 256; f++) {
    const int e = 256 - f;
    ORBT[f] = 620 + ((e * e * 480) >> 16) + (f > 214 ? ((f - 214) * 6) : 0);
  }
  for (int y = 0; y < FRAME_H; y++) {
    const int d = y > CYR ? y - CYR : CYR - y;
    AMBY[y] = 22 + (40 * 484) / (484 + d * d);
  }
  for (int i = 0; i < 176; i++) MOONT[i] = (256 * 2500) / (2500 + LREP[i]);
  for (int i = 0; i < 256; i++) ENVS[i] = i < 24 ? (i * 256) / 24 : (256 * EXPT[(i - 24) >> 2]) >> 16;
  tablesBuilt = true;
}

void setup() {
  buildTables();
  if (!SPK) SPK = (uint8_t*)PFMem::alloc((size_t)NPX);
  if (!ARC) ARC = (uint8_t*)PFMem::alloc((size_t)NPX);
  if (!FB) FB = (uint32_t*)PFMem::alloc((size_t)NPX * 4);
  if (!SPK || !ARC || !FB) return;
  rs = esp_random() | 1u;
  for (int i = 0; i < 8; i++) rnd();
  tr = 0u;
  tms = 0u;
  ph = 0;
  fbv = false;
  for (int j = 0; j < NTR; j++) TRR[j] = TRR0[j];
  acc = 0;
  sk = -1;
  mk = -1;
  ly_ = 6 << 12;
  vx_ = vy_ = vz_ = 0;
  ty_ = 6 << 12;
  tt = 0;
  gk = 0;
  ek = 256;
  a2 = 100;
  ang = 0;
  fl = 0;
  nact = 24;
  gq = -1;
  mx = 30;
  my = -118;
  fx = 0;
  fy = 0;
  mf = 256;
  sg = 9999;
  ns = 5000;
  hs = 0;
  nh = 7000;
  hn = 0;
  nsp = 0;
  stk = -1;
  nst = 16000;
  scx = 0;
  scy = 0;
  sct = 99999;
  rebuildColumns(24);
  lx_ = ((int)(rnd() & 63u) - 32) << 12;
  lz_ = (100 + (int)(rnd() & 63u)) << 12;
  tx_ = lx_;
  tz_ = lz_;
  built = true;
}

// where the ball heads next: a hovering ball changes its mind a little, a darting one anywhere in the wood
static void pickTarget(int roam) {
  const int f = roam < 64 ? 40 : roam < 192 ? 150 : 256;
  const int cx = lx_ >> 12, cz = lz_ >> 12, cy = (ly_ >> 12) + HC;
  const int rz = 72 + (int)(rnd() % 64u);
  const int nz = cz + (((rz - cz) * f) >> 8);
  const int lim = (nz * 4) >> 4;
  const int span = 2 * lim + 1;
  const int rx = (int)(rnd() % (uint32_t)(span < 1 ? 1 : span)) - lim;
  const int nx = cx + (((rx - cx) * f) >> 8);
  const int ry = 22 + (int)(rnd() % 42u);  // height above the ground, units
  tx_ = nx << 12;
  tz_ = nz << 12;
  ty_ = (cy + (((ry - cy) * f) >> 8) - HC) << 12;
  const int dwell = roam < 64 ? 4000 : roam < 192 ? 3000 : 1600;
  tt = dwell + (int)(rnd() % 3500u);
}

// a spark leaves the ball at a few metres a second
static void spawnSpark(int life) {
  if (nsp >= NSP) return;
  const int i = nsp++;
  spx[i] = lx_;
  spy[i] = ly_;
  spz[i] = lz_;
  const int a = (int)(rnd() & 1023u);
  const int b = (int)(rnd() & 255u) - 128;
  const int sp = 120 + (int)(rnd() % 220u);  // Q12 units a millisecond
  svx[i] = (SIN[(a + 256) & 1023] * sp) >> 14;
  svz[i] = (SIN[a] * sp) >> 14;
  svy[i] = (b * sp) >> 8;
  slf[i] = life;
  pxp[i] = -1;
  pyp[i] = -1;
}

// choose a trunk near the ball and the spot on it the stroke lands; false when none is near
static bool strike() {
  const int Lx = lx_ >> 12, Lz = lz_ >> 12;
  const int ovx = (((Lx * FZ) / (Lz < 24 ? 24 : Lz)) + 63) >> 1;  // where the ball is on the panel across
  int bj = -1, bd = 1 << 30;
  for (int j = 0; j < nact; j++) {
    const int ex = TRX[j] - Lx, ez = TRZ[j] - Lz;
    if (ez < -30 || ez > 120) continue;
    const int d = ex * ex + ez * ez;
    if (d < bd && d > 900) {
      // and the spot it would land on has to be on the panel
      const int zv = TRZ[j] - TRR[j];
      const int sd = TRX[j] > Lx ? -1 : 1;
      const int xv = ((((TRX[j] + sd * TRR[j]) * FZ) / (zv < 24 ? 24 : zv)) + 63) >> 1;
      if (xv < 2 || xv > 61 || (xv - ovx < 10 && ovx - xv < 10)) continue;  // far enough from the ball to see the arc
      bd = d;
      bj = j;
    }
  }
  if (bj < 0 || bd > 30000) return false;
  const int zf = TRZ[bj] - TRR[bj];
  const int side = TRX[bj] > Lx ? -1 : 1;
  const int zq = zf < 24 ? 24 : zf;
  const int txs = ((TRX[bj] + side * TRR[bj]) * FZ) / zq;
  const int hy = (int)(rnd() % 70u) - 20;  // metres above the ground, sixteenths, from the stroke's height
  const int tys = (-(hy - HC) * FZ) / zq;
  const int lzc = (lz_ >> 12) < 24 ? 24 : (lz_ >> 12);
  const int oxs = (((lx_ >> 12) * FZ) / lzc), oys = ((-(ly_ >> 12) * FZ) / lzc);
  const int ox = (oxs + 63) >> 1, oy = (oys + 151) >> 1;
  const int tx = (txs + 63) >> 1, ty = (tys + 151) >> 1;
  for (int k = 0; k < 9; k++) {
    int x = ox + (((tx - ox) * k) >> 3);
    int y = oy + (((ty - oy) * k) >> 3);
    if (k > 0 && k < 8) {
      x += (int)(rnd() % 7u) - 3;
      y += (int)(rnd() % 7u) - 3;
    }
    arx[k] = x;
    ary[k] = y;
  }
  scx = tx;
  scy = ty;
  sct = 0;
  return true;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &roamK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &mistK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &chargeK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &groveK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!built || !SPK || !ARC || !FB) return;
  const int roam = PFMath::ifloor((roamK + 1.0f) * 128.0f);  // 0..256
  const int mist0 = PFMath::ifloor(mistK * 64.0f);            // 0..256
  const int chg0 = PFMath::ifloor((chargeK + 1.0f) * 128.0f); // 0..256
  const int grv = PFMath::ifloor((groveK + 1.0f) * 128.0f);  // 0..256
  const uint32_t us = (uint32_t)(dt * 1000000.0f + 0.5f);
  tr += us;
  uint32_t msu = tr / 1000u;
  tr -= msu * 1000u;
  if (msu > 250u) msu = 250u;
  const int ms = (int)msu;
  tms += msu;
  const uint32_t t = tms;
  ph = ph == 2 ? 0 : ph + 1;

  // the weather in the wood and the ball's own charge each drift on a slow clock of their own
  int mist = mist0 + ((SIN[((t * 800u) >> 16) & 1023u] * 56) >> 14);
  mist = mist < 0 ? 0 : mist > 256 ? 256 : mist;
  int chg = chg0 + ((SIN[((t * 1294u) >> 16) & 1023u] * 48) >> 14);
  chg = chg < 0 ? 0 : chg > 256 ? 256 : chg;

  // the wood
  const int gqn = grv >> 3;  // 0..32
  if (gqn != gq) {
    gq = gqn;
    nact = 12 + ((gq * 28) >> 5);
    const int sc = 205 + ((gq * 154) >> 5);  // the trunks thicken as they crowd
    for (int j = 0; j < NTR; j++) TRR[j] = (TRR0[j] * sc) >> 8;
    rebuildColumns(nact);
  }

  // the mist
  if ((mist >> 2) != mk) {
    mk = mist >> 2;
    const int sq = 6 + ((mist * mist * 110) >> 16) + (mist >> 3);  // extinction a metre, Q8
    for (int i = 0; i < 176; i++) {
      int e = (sq * RQ[i]) >> 7;
      if (e > 255) e = 255;
      EXA[i] = EXPT[e];
      GT[i] = (int32_t)(((int64_t)G0[i] * EXPT[e]) / 65536);
    }
    for (int i = 0; i < 84; i++) {
      int e = (sq * (i << 3)) >> 7;
      if (e > 255) e = 255;
      ATT[i] = EXPT[e] >> 8;
    }
    gk = 20 + ((mist * mist * 120) >> 16);
  }

  // the ball's palette
  if ((chg >> 2) != sk) {
    sk = chg >> 2;
    for (int i = 0; i < 256; i++) {
      int r, g, b;
      if (chg < 128) {
        ramp(LEMBER, 6, i);
        const int r0 = CR, g0 = CG, b0 = CB;
        ramp(LGOLD, 6, i);
        r = r0 + (((CR - r0) * chg) >> 7);
        g = g0 + (((CG - g0) * chg) >> 7);
        b = b0 + (((CB - b0) * chg) >> 7);
      } else {
        ramp(LGOLD, 6, i);
        const int r0 = CR, g0 = CG, b0 = CB;
        ramp(LBLUE, 6, i);
        const int f = (chg - 128) << 1;
        r = r0 + (((CR - r0) * f) >> 8);
        g = g0 + (((CG - g0) * f) >> 8);
        b = b0 + (((CB - b0) * f) >> 8);
      }
      LR[i] = (uint8_t)r;
      LG[i] = (uint8_t)g;
      LB[i] = (uint8_t)b;
    }
  }

  // the ball's motion, in steps of 8 ms
  acc += ms;
  hn += ms;
  while (acc >= 8) {
    acc -= 8;
    tt -= 8;
    const int dx = tx_ - lx_, dy = ty_ - ly_, dz = tz_ - lz_;
    const int adx = (dx >> 12) < 0 ? -(dx >> 12) : (dx >> 12);
    const int adz = (dz >> 12) < 0 ? -(dz >> 12) : (dz >> 12);
    if (tt <= 0 || (adx + adz) < 6) pickTarget(roam);
    const int sh = roam < 64 ? 12 : roam < 192 ? 11 : 10;
    const int vmax = roam < 64 ? 40 : roam < 192 ? 110 : 330;  // Q12 units a millisecond
    int wx = dx >> sh, wy = dy >> sh, wz = dz >> sh;
    wx = wx < -vmax ? -vmax : wx > vmax ? vmax : wx;
    wy = wy < -vmax ? -vmax : wy > vmax ? vmax : wy;
    wz = wz < -vmax ? -vmax : wz > vmax ? vmax : wz;
    vx_ += (wx - vx_) >> 5;
    vy_ += (wy - vy_ + 16) >> 5;  // rounded to nearest: floored, a hovering ball kept a small downward speed it never shed
    vz_ += (wz - vz_) >> 5;
    lx_ += vx_ * 8;
    ly_ += vy_ * 8;
    lz_ += vz_ * 8;
    // the floor, in case a dart or a bob takes the ball down to the ground
    if (ly_ < ((8 - HC) << 12)) {
      ly_ = (8 - HC) << 12;
      if (vy_ < 0) vy_ = 0;
    }
    // keep out of the trunks: a ball that would sit inside one is set on the edge of the ring round it, and slides
    for (int j = 0; j < nact; j++) {
      const int rmin = TRR[j] + 8;
      const int exq = lx_ - (TRX[j] << 12), ezq = lz_ - (TRZ[j] << 12);
      const int ex = exq >> 12, ez = ezq >> 12;
      if (ex > -rmin && ex < rmin && ez > -rmin && ez < rmin) {
        const int rq = rmin << 12;
        const int64_t dq2 = (int64_t)exq * exq + (int64_t)ezq * ezq;
        if (dq2 < (int64_t)rq * rq) {
          const int dq = isqrt((uint64_t)dq2);
          if (dq == 0) {
            lx_ += rq;
          } else {
            // and slides round toward the side the target lies on, or it would stay where it pressed
            const int64_t cr = (int64_t)exq * (tz_ - lz_) - (int64_t)ezq * (tx_ - lx_);
            const int sl = cr > 0 ? 400 : -400;
            lx_ = (TRX[j] << 12) + (int)(((int64_t)exq * rq) / dq) + (int)(((int64_t)(-ezq) * sl) / dq);
            lz_ = (TRZ[j] << 12) + (int)(((int64_t)ezq * rq) / dq) + (int)(((int64_t)exq * sl) / dq);
          }
        }
      }
    }
  }

  // the moon's place in the haze, drifting
  mx = ((SIN[((t * 211u) >> 16) & 1023u] * 40) >> 14) + 30;
  my = -118 + ((SIN[((t * 307u) >> 16) & 1023u] * 14) >> 14);
  fx = (int)((t >> 7) & 0xffffu);
  fy = (int)((t >> 9) & 0xffffu);
  mf = 256 + ((SIN[((t * 494u) >> 16) & 1023u] * 72) >> 14);  // the moon comes and goes behind the haze

  // a flare now and then, harder and sooner at a high charge
  if (sg < 1000) sg += ms;
  ns -= ms;
  if (ns <= 0) {
    sg = 0;
    ns = 14000 - ((chg * 8000) >> 8) + (int)(rnd() % 7000u);
    const int n = 5 + ((chg * 5) >> 8);
    for (int i = 0; i < n; i++) {
      const int life = 260 + (int)(rnd() % 520u);
      spawnSpark(life);
    }
  }
  const int env = sg < 1000 ? ENVS[sg >> 2] : 0;
  // a hiss: the light stutters for a second or so
  if (hs > 0) hs -= ms;
  nh -= ms;
  if (nh <= 0) {
    hs = 500 + (int)(rnd() % 900u);
    nh = 9000 - ((chg * 4000) >> 8) + (int)(rnd() % 8000u);
  }
  int hiss = 256;
  const int ti = (int)t;
  if (hs > 0) hiss = 256 + (((((int)(hashv(ti >> 5, 5, 3) & 255u)) - 128) * (80 + ((chg * 90) >> 8))) >> 7);
  if (hs > 0 && (hashv(ti >> 7, 8, 5) & 3u) == 0u && (int)(t & 127u) < ms) {
    const int life = 140 + (int)(rnd() % 200u);
    spawnSpark(life);
  }

  // sparks fly out, slow and fall
  while (hn >= 8) {
    hn -= 8;
    for (int i = 0; i < nsp; i++) {
      spx[i] += svx[i] * 8;
      spy[i] += svy[i] * 8;
      spz[i] += svz[i] * 8;
      svx[i] -= svx[i] >> 6;
      svy[i] -= (svy[i] >> 6) + 1;
      svz[i] -= svz[i] >> 6;
      slf[i] -= 8;
    }
  }
  int w = 0;
  for (int i = 0; i < nsp; i++) {
    if (slf[i] > 0) {
      if (w != i) {
        spx[w] = spx[i];
        spy[w] = spy[i];
        spz[w] = spz[i];
        svx[w] = svx[i];
        svy[w] = svy[i];
        svz[w] = svz[i];
        slf[w] = slf[i];
        pxp[w] = pxp[i];
        pyp[w] = pyp[i];
      }
      w++;
    }
  }
  nsp = w;

  // a stroke from the ball to a trunk, now and then
  int flv = 0;
  if (stk >= 0) {
    stk += ms;
    const int f1 = (256 * EXPT[stk >> 2]) >> 16;
    const int f2 = stk > 90 ? ((200 * EXPT[(stk - 90) >> 2]) >> 16) : 0;
    flv = f1 > f2 ? f1 : f2;
    if (stk > 600) stk = -1;
  }
  nst -= ms;
  if (nst <= 0 && stk < 0) {
    nst = 30000 - ((chg * 14000) >> 8) + (int)(rnd() % 24000u);
    if (strike()) stk = 0;
  }
  if (sct < 1000000000) sct += ms;
  fl = flv;

  // light and size of the ball
  const int br = 256 + ((SIN[((t * 701u) >> 16) & 1023u] * 40) >> 14) + ((SIN[((t * 1613u) >> 16) & 1023u] * 26) >> 14);
  int e1 = (br * (170 + ((chg * 250) >> 8))) >> 8;
  e1 = (e1 * (256 + ((env * 130) >> 8))) >> 8;
  e1 = (e1 * hiss) >> 8;
  ek = e1;
  int a22 = 90 + ((chg * 130) >> 8);
  a22 = (a22 * (256 + ((env * 50) >> 8))) >> 8;
  a2 = a22;
  ang = (int)(((t * 283u) >> 16) & 1023u);
}

static inline void putSpk(uint8_t* buf, int x, int y, int v) {
  if (x < 0 || x >= FRAME_W || y < 0 || y >= FRAME_H) return;
  const int i = y * FRAME_W + x;
  const int n = buf[i] + v;
  buf[i] = (uint8_t)(n > 255 ? 255 : n);
}

static void line(uint8_t* buf, int x0, int y0, int x1, int y1, int v) {
  const int dx = x1 - x0, dy = y1 - y0;
  const int adx = dx < 0 ? -dx : dx, ady = dy < 0 ? -dy : dy;
  const int n = adx > ady ? adx : ady;
  const int nn = n ? n : 1;
  for (int i = 0; i <= n; i++) {
    const int x = x0 + (dx * i) / nn, y = y0 + (dy * i) / nn;
    putSpk(buf, x, y, v);
    putSpk(buf, x + 1, y, v >> 1);
    putSpk(buf, x, y + 1, v >> 1);
  }
}

// what a column holds the same whichever row is drawn: how it is lit and how thick the haze before it is
static int32_t DXV[FRAME_W], HXC[FRAME_W], TND[FRAME_W], TCC[FRAME_W], TGV[FRAME_W], TAT[FRAME_W], MXC[FRAME_W], BKX[FRAME_W], TRM[FRAME_W];  // TRM is the cool light on the side of a trunk that faces the moon

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!built || !SPK || !ARC || !FB) {
    PFCanvas::present();
    return;
  }
  const int Lx = lx_ >> 12, Ly = ly_ >> 12, Lz = lz_ >> 12;
  const int lzc = Lz < 24 ? 24 : Lz;
  const int oxs = (Lx * FZ) / lzc;
  const int oys = (-Ly * FZ) / lzc;
  const int Lm = -2 * HC - Ly;  // the ball's reflection in the wet ground
  const int oys2 = (-Lm * FZ) / lzc;
  const int kq = (lzc * lzc) >> 4;
  const int gkE = (gk * ek) >> 8;
  const int hgt = Ly + HC;  // how high the ball floats
  const int ia2 = 65536 / a2;
  const int ah = a2 * 3;  // the haze's own softening, wider than the sphere
  const int as = (a2 * 3) >> 2;  // the sphere's radius squared, a little inside the glow
  const int ias = 65536 / as;
  const int ao = ATT[(Lz >> 3) > 83 ? 83 : Lz >> 3];
  const int ekf = (ek * (256 + fl * 3)) >> 8;  // the stroke's flash lights faces only
  const int g110 = (gkE * 110) >> 8;
  const int airAt = ATT[80];

  // sparks, the stroke and the scorch go into two small maps first
  memset(SPK, 0, NPX);
  memset(ARC, 0, NPX);
  for (int i = 0; i < nsp; i++) {
    const int z = spz[i] >> 12;
    if (z < 24) continue;
    const int sx = ((((spx[i] >> 12) * FZ) / z) + 63) >> 1;
    const int sy = (((-(spy[i] >> 12) * FZ) / z) + 151) >> 1;
    const int lf = slf[i] > 400 ? 255 : (slf[i] * 255) / 400;
    if (pxp[i] >= 0) line(SPK, pxp[i], pyp[i], sx, sy, (lf * 200) >> 8);
    putSpk(SPK, sx, sy, lf);
    putSpk(SPK, sx + 1, sy, lf >> 1);
    putSpk(SPK, sx, sy + 1, lf >> 1);
    putSpk(SPK, sx + 1, sy + 1, lf >> 1);
    pxp[i] = sx;
    pyp[i] = sy;
  }
  if (stk >= 0 && (stk < 60 || (stk > 90 && stk < 150))) {
    for (int k = 0; k < 8; k++) line(ARC, arx[k], ary[k], arx[k + 1], ary[k + 1], 255);
  }
  if (sct < 16000) {
    const int si = (sct >> 7) > 255 ? 255 : (sct >> 7);
    const int sv = (EXPT[si] * 190) >> 16;
    for (int dy = -2; dy <= 2; dy++) {
      for (int dx = -2; dx <= 2; dx++) {
        const int d = dx * dx + dy * dy;
        if (d < 7) putSpk(SPK, scx + dx, scy + dy, (sv * (7 - d)) / 7);
      }
    }
  }
  const int rah = (isqrt((uint64_t)((a2 * 3) >> 2)) * FZ) / lzc;  // the ball's radius on the screen, in half LEDs
  const int ssc = (24 << 8) / (rah < 1 ? 1 : rah);   // plasma texture cells across the ball

  // a third of the LEDs are shaded a frame, on a slanted lattice that steps along; the rest keep the colour
  // they last got. Every LED is shaded on the first frame, while a flare, a hiss or the stroke is up,
  // and in a box round the ball, and wherever a spark or the arc is.
  const bool full = !fbv || sg < 1000 || hs > 0 || stk >= 0;
  fbv = true;
  const int R = rah + 6;
  int zxa = (oxs - R + 64) >> 1, zxb = (oxs + R + 63) >> 1;
  zxa = zxa < 0 ? 0 : zxa;
  zxb = zxb > FRAME_W - 1 ? FRAME_W - 1 : zxb;

  const int bxo = (int)((tms >> 11) & 63u);  // banks of mist drift across the wood, a cell every two seconds and a half
  const int byo = (int)((tms >> 13) & 63u);
  for (int x = 0; x < FRAME_W; x++) {
    const int xs = XS[x];
    const int dxv = xs - oxs;
    DXV[x] = dxv;
    HXC[x] = (kq * dxv * dxv) >> 10;
    const int dxm = xs - mx;
    MXC[x] = MOONT[lidx(dxm * dxm)];
    BKX[x] = (x + bxo) & 63;
    const int z = ZC[x];
    if (z < ZMAX) {
      const int px = (xs * z) >> 7;
      const int lx = Lx - px, lz = Lz - z;
      TND[x] = (NXC[x] * lx + NZC[x] * lz) >> 8;
      TCC[x] = lx * lx + lz * lz;
      const int dd = z - Lz;
      int vis = 256;
      if (dd < -40) vis = 40;
      else if (dd < 40) vis = 40 + (((dd + 40) * 691) >> 8);
      TGV[x] = (gkE * vis) >> 8;
      TAT[x] = ATT[z >> 3];
      const int nx = NXC[x];
      TRM[x] = nx > 0 ? ((((nx * nx) >> 8) * 100 >> 8) * TAT[x]) >> 8 : 0;
    } else {
      TND[x] = 0;
      TCC[x] = 0;
      TGV[x] = gkE;
      TAT[x] = airAt;
      TRM[x] = 0;
    }
  }

  for (int y = 0; y < FRAME_H; y++) {
    const int ys = YS[y];
    const int zf = ZF[y];
    const int dyv = ys - oys, dyv2 = ys - oys2;
    const int hyr = (kq * dyv * dyv) >> 10;
    const int dym = ys - my;
    const int moonY = MOONT[lidx(dym * dym)];
    const int raf = (((AMBY[y] * (256 + fl)) >> 8) * mf) >> 8;
    const int fyr = fx + (y >> 2);
    const int fnr = ((y * 2 + fy) & 63) << 6;
    const int bkr = (((y >> 1) + byo) & 63) << 6;
    // the ground on this row
    int fgv = 0, fat = 0, frc = 0, flr = 0, d2s = 0;
    if (zf < ZMAX) {
      const int dd = zf - Lz;
      int vis = 256;
      if (dd < -40) vis = 40;
      else if (dd < 40) vis = 40 + (((dd + 40) * 691) >> 8);
      fgv = (gkE * vis) >> 8;
      fat = ATT[zf >> 3];
      const int lzf = Lz - zf;
      frc = hgt * hgt + lzf * lzf;
      flr = ((zf >> 2) & 63) << 6;
      const int d = dyv2 >> 2;
      d2s = d * d;
    }
    const bool inBox = dyv >= -R && dyv <= R;
    int cc = (y * 2 + ph) % 3;
    for (int x = 0; x < FRAME_W; x++, cc = cc == 2 ? 0 : cc + 1) {
      const int i = y * FRAME_W + x;
      if (!(full || cc == 0 || (inBox && x >= zxa && x <= zxb) || SPK[i] || ARC[i])) {
        const uint32_t v = FB[i];
        PFCanvas::setPixel(x, y, (uint8_t)(v & 255u), (uint8_t)((v >> 8) & 255u), (uint8_t)((v >> 16) & 255u));
        continue;
      }
      const int xs = XS[x];
      const int zc = ZC[x];
      const int dxv = DXV[x];
      const int h2 = HXC[x] + hyr;
      const int gl = GT[lidx(h2 + ah)];
      int z, gv, at;
      int sf = 0, ob = 0, rim = 0;
      if (zc < zf) {
        z = zc;
        if (zc < ZMAX) {
          // a trunk
          gv = TGV[x];
          at = TAT[x];
          rim = TRM[x];
          const int nd = TND[x];
          if (nd > 0) {
            const int py = (-ys * zc) >> 7;
            const int ly = Ly - py;
            const int ix = lidx(TCC[x] + ly * ly);
            int dif = (nd * R3[ix]) >> 10;
            if (dif > 4095) dif = 4095;
            dif = (dif * EXA[ix]) >> 16;
            const int bk = BARK[((BXC[x] & 63) << 6) | ((py >> 1) & 63)];
            const int alb = 90 + (TNC[x] >> 2) + (bk >> 1);
            sf = (((dif * ekf) >> 8) * alb) >> 8;
          }
        } else {
          gv = gkE;
          at = airAt;
        }
      } else if (zf < ZMAX) {
        // the ground
        z = zf;
        gv = fgv;
        at = fat;
        const int px = (xs * zf) >> 7;
        const int lx = Lx - px;
        const int ix = lidx(lx * lx + frc);
        int dif = (hgt * R3[ix]) >> 10;
        if (dif > 4095) dif = 4095;
        dif = (dif * EXA[ix]) >> 16;
        const int fl2 = FLN[((px >> 2) & 63) | flr];
        sf = (((dif * ek) >> 8) * (6 + (fl2 >> 3))) >> 8;
        // the ball's reflection in the wet ground, shivering
        const int wob = ((FLN[((x * 5 + y * 3 + fx) & 63) | fnr] >> 5) - 4) << 1;
        const int dxr = dxv + wob;
        const int h22 = (kq * (dxr * dxr + d2s)) >> 10;
        ob += (GT[lidx(h22 + ah)] * g110) >> 16;
        if (h22 < a2) ob += ORBT[(h22 * ia2) >> 8] >> 3;
      } else {
        z = zf;
        gv = gkE;
        at = airAt;
      }
      const int fn = FOGN[((x * 3 + fyr) & 63) | fnr];
      int hz = (gl * gv) >> 16;
      hz = (hz * (200 + (fn >> 2))) >> 8;
      // the sphere itself, with plasma turning inside it
      if (h2 < as && z - Lz > -12) {
        const int f = (h2 * ias) >> 8;  // 0 at the middle, 255 at the rim
        const int a = (ang + (f << 1)) & 1023;
        const int cs = SIN[(a + 256) & 1023], sn = SIN[a];
        const int ru = (((dxv * cs - dyv * sn) >> 14) * ssc) >> 8;
        const int rv = (((dxv * sn + dyv * cs) >> 14) * ssc) >> 8;
        const int pl = FOGN[((ru + 32) & 63) | (((rv + 32) & 63) << 6)];
        ob += (ORBT[f] * (40 + pl)) >> 8;
      }
      ob += SPK[i] * 3;
      int lum = ((sf * at) >> 8) + hz + ((ob * ao) >> 8);
      lum = lum < 0 ? 0 : lum > 1023 ? 1023 : lum;
      const int bo = TM[lum];
      int r = LR[bo], g = LG[bo], b = LB[bo];
      // the moonlit haze, by depth
      int bf = 256 + ((FOGN[BKX[x] | bkr] - 128) * 3);
      bf = bf < 0 ? 0 : bf;
      const int amb = (((((raf * (256 + ((MXC[x] * moonY) >> 8))) >> 8) * (256 - at)) >> 8) * bf) >> 8;
      r += ((amb * 20) >> 5) + (rim >> 2);
      g += ((amb * 38) >> 5) + ((rim * 5) >> 3);
      b += ((amb * 52) >> 5) + rim;
      const int ar = ARC[i];
      if (ar) {
        r += (ar * 200) >> 8;
        g += (ar * 225) >> 8;
        b += ar;
      }
      r = r > 255 ? 255 : r;
      g = g > 255 ? 255 : g;
      b = b > 255 ? 255 : b;
      FB[i] = (uint32_t)r | ((uint32_t)g << 8) | ((uint32_t)b << 16);
      PFCanvas::setPixel(x, y, (uint8_t)r, (uint8_t)g, (uint8_t)b);
    }
  }
  PFCanvas::present();
}
}  // namespace BallLightning
