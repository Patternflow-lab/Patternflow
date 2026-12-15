// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Sprung
// Author:  patternflow-lab
// Lineage: the mousetrap chain reaction, the demonstration of a fission chain with mousetraps and ping-pong balls; original, pattern round 511; each snapped trap throws its balls on ballistic arcs that bounce with a restitution, a ball that lands hard enough on a set trap snaps it, and snapped traps are set again one by one, so the floor is a branching process held near its critical point by the resetting
// Twin:    incoming/pattern-study/patterns/sprung.js (the JavaScript is the source of truth)
//
// The device's copy of Sprung, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. The physics is integer and per ball, never per LED: up to 512 loose
// balls in 1/65536 LED, stepped in slices of at most 8 ms, each landing
// looking up its trap by row and column. A frame fills a 64 x 128 albedo
// buffer with the floor's mottle, stamps the 91 traps from two 6 x 4
// pictures, rasterises every ball and its shadow only inside its own box
// (a disc's edge by the linear distance to the rim, its shading and
// highlight from tables), and a last pass multiplies each LED by the lamp's
// pool, read from a table by squared distance, and adds the glints. No libm
// call runs after setup(); setup() takes 40 KB from PFMem (the albedo, the
// glints and the floor) and the statics come to about 21 KB. The clocks are
// 32-bit integers that wrap by themselves.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace Sprung {
const char* NAME = "Sprung";
const char* const KNOB_LABELS[4] = {"Throw", "Balls", "Rearm", "Bounce"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int Q = 65536;
constexpr int NCX = 7;
constexpr int NCY = 14;
constexpr int NT = (NCY >> 1) * (2 * NCX - 1);  // 91: seven rows of 7 and seven of 6
constexpr int NB = 256;
constexpr int G = 5;
constexpr int HC = 96;
constexpr int HL = 104;
constexpr int R0 = 72;
constexpr int VTRIG = 300;
constexpr int VREST = 260;
constexpr int ZSEAT = 40000;
constexpr int NLUT = 1200;

static const int8_t SEAT[5][10] = {
    {0, 0, 0, 0, 0, 0, 0, 0, 0, 0},
    {-23, 0, 23, 0, 0, 0, 0, 0, 0, 0},
    {-23, 11, 23, 11, 0, -14, 0, 0, 0, 0},
    {-23, -13, 23, -13, -23, 13, 23, 13, 0, 0},
    {-28, -15, 28, -15, -28, 15, 28, 15, 0, 0},
};
static const int REARM[9] = {52000, 39000, 29000, 20500, 14000, 10200, 7400, 5400, 4000};
static const uint8_t TRAP_SET[24] = {3, 3, 3, 3, 3, 3, 1, 4, 1, 1, 4, 1, 1, 1, 5, 5, 1, 1, 2, 1, 1, 1, 1, 2};
static const uint8_t TRAP_SPRUNG[24] = {2, 1, 1, 1, 1, 2, 1, 4, 1, 1, 4, 1, 1, 1, 5, 5, 1, 1, 3, 3, 3, 3, 3, 3};
static const uint8_t MAT[36] = {0, 0, 0, 150, 116, 74, 104, 76, 46, 168, 170, 178, 96, 96, 104, 186, 146, 64,
                                0, 0, 0, 84,  64,  42, 58,  42, 28, 110, 112, 120, 56, 56, 62,  112, 88,  40};
static const uint8_t BALL[2][3] = {{236, 233, 222}, {250, 128, 34}};

// knobs, opening where the Lab opens them
float throwK = 0.0f;
float balls = 2.0f;
float rearm = 0.0f;
float bounce = 0.06f;

int16_t SIN[1024];
int16_t LUT[NLUT];
int32_t PER[80];
int32_t SHD[80];
int16_t NZ[257];

uint8_t* A = nullptr;   // albedo, 64 x 128 x 3, from PFMem
uint8_t* E = nullptr;   // glints, 64 x 128, from PFMem
uint8_t* FLOOR = nullptr;  // the floor, 64 x 128 x 3, from PFMem

uint32_t rs = 1u;
int seedv = 0;
bool built = false, first = true, filled = false;
uint32_t tr = 0u;
int k1s = 0, k3s = 0, k4s = 0;
int nb = 3;
int32_t hx[NT], hy[NT], tx[NT], ty[NT];
uint8_t ts[NT], tc[NT];
int32_t tf[NT], ta[NT], tp[NT], tq[NT];
uint8_t bs[NB], bc[NB];
int32_t bx[NB], by[NB], bz[NB];
int16_t bvx[NB], bvy[NB], bvz[NB], bl[NB];
int cur = 0;
int dropT = 4000;
uint32_t lp1 = 0u, lp2 = 0u;
int32_t lx = 32 * Q, ly = 64 * Q;

static uint32_t hashv(int x, int y, int s) {
  uint32_t h = (uint32_t)x * 0x27d4eb2du ^ (uint32_t)y * 0x165667b1u ^ (uint32_t)s * 0x9e3779b1u;
  h = (h ^ (h >> 15)) * 0x85ebca6bu;
  h = (h ^ (h >> 13)) * 0xc2b2ae35u;
  return h ^ (h >> 16);
}

static uint32_t rnd() {
  rs ^= rs << 13;
  rs ^= rs >> 17;
  rs ^= rs << 5;
  return rs;
}

static int isqrtv(int n) {
  if (n <= 0) return 0;
  uint32_t x = (uint32_t)n;
  uint32_t y = (x + 1u) >> 1;
  while (y < x) {
    x = y;
    y = (x + (uint32_t)n / x) >> 1;
  }
  return (int)x;
}

static inline int rowStart(int j) { return (j >> 1) * (2 * NCX - 1) + ((j & 1) ? NCX : 0); }

static void buildTables() {
  for (int i = 0; i < 512; i++) {
    const int v = i * (512 - i);
    const int q = (int)(((int64_t)v * 262144) / (1310720 - 4 * v));
    SIN[i] = (int16_t)q;
    SIN[i + 512] = (int16_t)-q;
  }
  for (int i = 0; i < NLUT; i++) {
    const int d2 = i * 32;
    LUT[i] = (int16_t)(80 + (240 * 1600) / (1600 + d2));
  }
  for (int z = 0; z < 80; z++) {
    PER[z] = (HC * 65536) / (HC - z);
    SHD[z] = (z * 65536) / (HL - z);
  }
  for (int i = 0; i <= 256; i++) NZ[i] = (int16_t)(150 + (106 * isqrtv((256 - i) * 256)) / 256);
}

void setup() {
  if (!A) A = (uint8_t*)PFMem::alloc((size_t)W * H * 3);
  if (!E) E = (uint8_t*)PFMem::alloc((size_t)W * H);
  if (!FLOOR) FLOOR = (uint8_t*)PFMem::alloc((size_t)W * H * 3);
  buildTables();
  rs = esp_random() | 1u;
  for (int i = 0; i < 8; i++) rnd();
  seedv = (int)(rnd() & 0xffffu);
  const int s = seedv;
  for (int t = 0; t < NT; t++) {
    ts[t] = 0;
    tf[t] = 0;
    tp[t] = 0;
    tq[t] = 0;
  }
  for (int j = 0; j < NCY; j++) {
    const int odd = j & 1;
    for (int i = 0; i < NCX - odd; i++) {
      const int t = rowStart(j) + i;
      const int jx = (int)(hashv(i, j, s) % 157u) - 78;
      const int jy = (int)(hashv(i, j + 50, s) % 105u) - 52;
      hx[t] = ((2 * i + 1 + odd) * W * Q) / (2 * NCX) + jx * 1024;
      hy[t] = ((2 * j + 1) * H * Q) / (2 * NCY) + jy * 1024;
      tx[t] = hx[t];
      ty[t] = hy[t];
      tc[t] = (hashv(i, j + 100, s) % 4u) == 0u ? 1 : 0;
      ta[t] = 100000;
    }
  }
  if (FLOOR) {
    for (int y = 0; y < H; y++) {
      for (int x = 0; x < W; x++) {
        const int m = (int)(hashv(x >> 2, y >> 2, s + 7) & 15u) + (int)(hashv(x >> 3, y >> 3, s + 9) & 15u) + (int)(hashv(x, y, s + 11) & 7u);
        const int p = (y * W + x) * 3;
        FLOOR[p] = (uint8_t)(20 + (m >> 2));
        FLOOR[p + 1] = (uint8_t)(23 + (m >> 2));
        FLOOR[p + 2] = (uint8_t)(32 + (m >> 2));
      }
    }
  }
  for (int i = 0; i < NB; i++) {
    bs[i] = 0;
    bc[i] = 0;
    bx[i] = by[i] = bz[i] = 0;
    bvx[i] = bvy[i] = bvz[i] = 0;
    bl[i] = 0;
  }
  cur = 0;
  dropT = 4000;
  lx = 32 * Q;
  ly = 64 * Q;
  lp1 = hashv(1, 1, s);
  lp2 = hashv(2, 1, s);
  tr = 0u;
  first = true;
  filled = false;
  built = true;
}

static int newBall() {
  for (int k = 0; k < NB; k++) {
    const int i = (cur + k) % NB;
    if (bs[i] == 0) {
      cur = (i + 1) % NB;
      return i;
    }
  }
  int best = -1;
  int blv = 1 << 30;
  for (int i = 0; i < NB; i++) {
    if (bs[i] == 2 && bl[i] < blv) {
      blv = bl[i];
      best = i;
    }
  }
  return best;
}

static int rearmBase(int k3) {
  const int u = (k3 + 4096) * 8;
  int seg = u >> 13;
  if (seg > 7) seg = 7;
  const int f = u - (seg << 13);
  return REARM[seg] + (((REARM[seg + 1] - REARM[seg]) * f) >> 13);
}

static void snap(int t) {
  ts[t] = 1;
  tf[t] = 200;
  tp[t] = 0;
  tq[t] = 32768 + (int)(rnd() % 65537u);
  const int k1 = k1s;
  const int vh = k1 < 0 ? 1180 + ((k1 * 260) >> 12) : 1180 + ((k1 * 1000) >> 12);
  const int vz = k1 < 0 ? 2490 + ((k1 * 990) >> 12) : 2490 + ((k1 * 1250) >> 12);
  const int n = nb;
  const int8_t* seat = SEAT[n - 1];
  for (int b = 0; b < n; b++) {
    const int i = newBall();
    if (i < 0) break;
    bs[i] = 1;
    bc[i] = tc[t];
    bx[i] = tx[t] + seat[2 * b] * 4096;
    by[i] = ty[t] + seat[2 * b + 1] * 4096;
    bz[i] = ZSEAT;
    const int a = (int)(rnd() & 1023u);
    const int f = 128 + (int)(rnd() % 208u);
    const int fz = 192 + (int)(rnd() % 116u);
    const int v = (vh * f) >> 8;
    bvx[i] = (int16_t)((v * SIN[(a + 256) & 1023]) >> 14);
    bvy[i] = (int16_t)((v * SIN[a]) >> 14);
    bvz[i] = (int16_t)((vz * fz) >> 8);
    bl[i] = 0;
  }
  int dx = tx[t] + ((int)(rnd() % 196609u) - 98304);
  int dy = ty[t] + ((int)(rnd() % 131073u) - 65536);
  if (dx < hx[t] - 163840) dx = hx[t] - 163840;
  if (dx > hx[t] + 163840) dx = hx[t] + 163840;
  if (dy < hy[t] - 98304) dy = hy[t] - 98304;
  if (dy > hy[t] + 98304) dy = hy[t] + 98304;
  tx[t] = dx;
  ty[t] = dy;
}

static int trapAt(int x, int y) {
  // a ball inside the box is never below the floor's first row, so the
  // division truncates the way Math.floor does
  int j = (y * NCY) / (H * Q);
  if (j < 0) j = 0;
  if (j >= NCY) j = NCY - 1;
  const int odd = j & 1;
  const int num = (x * 2 - odd * 599186) * NCX;
  int i = num >= 0 ? num / (2 * W * Q) : -1;
  if (i < 0) i = 0;
  if (i >= NCX - odd) i = NCX - odd - 1;
  const int t = rowStart(j) + i;
  const int dx = x - tx[t];
  const int dy = y - ty[t];
  if (dx > -262144 && dx < 262144 && dy > -196608 && dy < 196608) return t;
  return -1;
}

static void dropBall(int x, int y, int z) {
  const int i = newBall();
  if (i < 0) return;
  bs[i] = 1;
  bc[i] = (rnd() & 3u) ? 0 : 1;
  bx[i] = x;
  by[i] = y;
  bz[i] = z;
  bvx[i] = (int16_t)((int)(rnd() % 161u) - 80);
  bvy[i] = (int16_t)((int)(rnd() % 161u) - 80);
  bvz[i] = 0;
  bl[i] = 0;
}

static void step(int ms, bool drops) {
  const int e = 108 + ((k4s * 76) >> 12);
  const int base = rearmBase(k3s);
  const int inc = 67108864 / base;
  lp1 += (uint32_t)ms * 81037u;
  lp2 += (uint32_t)ms * 51733u;
  lx = 32 * Q + SIN[lp1 >> 22] * 80;
  ly = 64 * Q + SIN[lp2 >> 22] * 176;
  for (int t = 0; t < NT; t++) {
    if (tf[t] > 0) tf[t] -= ms;
    if (ta[t] < 100000) ta[t] += ms;
    if (ts[t] == 1) {
      tp[t] += (ms * inc) >> 10;
      if (tp[t] >= tq[t]) {
        ts[t] = 0;
        ta[t] = 0;
        tc[t] = (rnd() & 3u) == 0u ? 1 : 0;
      }
    }
  }
  if (drops) {
    dropT -= ms;
    if (dropT <= 0) {
      dropT = 3000 + (int)(rnd() % 7000u);
      const int x = (6 + (int)(rnd() % 52u)) * Q + (int)(rnd() & 0xffffu);
      const int y = (6 + (int)(rnd() % 116u)) * Q + (int)(rnd() & 0xffffu);
      dropBall(x, y, 34 * Q);
    }
  }
  int left = ms;
  const int lo = R0 * 1024;
  while (left > 0) {
    const int h = left > 8 ? 8 : left;
    left -= h;
    for (int i = 0; i < NB; i++) {
      const int s = bs[i];
      if (s == 0) continue;
      if (s == 2) {
        bl[i] = (int16_t)(bl[i] - h);
        if (bl[i] <= 0) {
          bs[i] = 0;
          continue;
        }
        int vx = bvx[i];
        int vy = bvy[i];
        if (vx == 0 && vy == 0) continue;
        bx[i] += vx * h;
        by[i] += vy * h;
        vx -= (vx * h) >> 8;
        vy -= (vy * h) >> 8;
        if (vx > -6 && vx < 6 && vy > -6 && vy < 6) {
          vx = 0;
          vy = 0;
        }
        bvx[i] = (int16_t)vx;
        bvy[i] = (int16_t)vy;
      } else {
        bvz[i] = (int16_t)(bvz[i] - G * h);
        bx[i] += bvx[i] * h;
        by[i] += bvy[i] * h;
        bz[i] += bvz[i] * h;
        if (bz[i] <= 0) {
          const int hit = -bvz[i];
          if (hit > VTRIG) {
            const int t = trapAt(bx[i], by[i]);
            if (t >= 0 && ts[t] == 0 && ta[t] > 300) snap(t);
          }
          const int up = (hit * e) >> 8;
          bz[i] = 0;
          bvx[i] = (int16_t)((bvx[i] * 205) >> 8);
          bvy[i] = (int16_t)((bvy[i] * 205) >> 8);
          if (up < VREST) {
            bs[i] = 2;
            bvz[i] = 0;
            bl[i] = (int16_t)(5000 + (int)(rnd() % 6000u));
          } else {
            bvz[i] = (int16_t)up;
          }
        }
      }
      if (bx[i] < lo) {
        bx[i] = 2 * lo - bx[i];
        bvx[i] = (int16_t)(-((bvx[i] * 180) >> 8));
      } else if (bx[i] > W * Q - lo) {
        bx[i] = 2 * (W * Q - lo) - bx[i];
        bvx[i] = (int16_t)(-((bvx[i] * 180) >> 8));
      }
      if (by[i] < lo) {
        by[i] = 2 * lo - by[i];
        bvy[i] = (int16_t)(-((bvy[i] * 180) >> 8));
      } else if (by[i] > H * Q - lo) {
        by[i] = 2 * (H * Q - lo) - by[i];
        bvy[i] = (int16_t)(-((bvy[i] * 180) >> 8));
      }
    }
  }
}

static void prefill() {
  for (int k = 0; k < 1500; k++) step(40, true);
  for (int k = 0; k < 600; k++) step(40, false);
  lp2 = (rnd() & 1u) ? 0u : 0x80000000u;
  lx = 32 * Q + SIN[lp1 >> 22] * 80;
  ly = 64 * Q + SIN[lp2 >> 22] * 176;
  int t = -1;
  int best = 1 << 30;
  for (int c = 0; c < NT; c++) {
    if (ts[c] != 0) continue;
    const int dx = (tx[c] - lx) >> 16;
    const int dy = (ty[c] - ly) >> 16;
    const int d = dx * dx + dy * dy;
    if (d < best) {
      best = d;
      t = c;
    }
  }
  if (t < 0) t = (int)(rnd() % (uint32_t)NT);
  dropBall(tx[t], ty[t], 9 * Q);
  for (int k = 0; k < 140; k++) step(25, false);
  dropT = 5000;
  filled = true;
}

static void advance(float dt) {
  if (!built) return;
  const float k1 = throwK < -1.0f ? -1.0f : throwK > 1.0f ? 1.0f : throwK;
  const float k2 = balls < 0.0f ? 0.0f : balls > 4.0f ? 4.0f : balls;
  const float k3 = rearm < -1.0f ? -1.0f : rearm > 1.0f ? 1.0f : rearm;
  const float k4 = bounce < -1.0f ? -1.0f : bounce > 1.0f ? 1.0f : bounce;
  tr += (uint32_t)(dt * 1000000.0f + 0.5f);
  uint32_t msu = tr / 1000u;
  if (msu > 100u) msu = 100u;
  tr -= (tr / 1000u) * 1000u;
  const int ms = (int)msu;
  const int t1 = PFMath::ifloor(k1 * 4096.0f);
  const int t3 = PFMath::ifloor(k3 * 4096.0f);
  const int t4 = PFMath::ifloor(k4 * 4096.0f);
  nb = 1 + PFMath::ifloor(k2 + 0.5f);
  if (first) {
    first = false;
    k1s = t1;
    k3s = t3;
    k4s = t4;
  } else {
    k1s += ((t1 - k1s) * ms) / 300;
    k3s += ((t3 - k3s) * ms) / 300;
    k4s += ((t4 - k4s) * ms) / 300;
  }
  if (!filled) prefill();
  if (ms > 0) step(ms, true);
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &throwK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &balls, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &rearm, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &bounce, -1.0f, 1.0f, 2.0f / 48.0f);
  advance(dt);
}

static void shadow(int x, int y, int z) {
  const int zl = z >> 16;
  const int k = SHD[zl > 60 ? 60 : zl];
  const int sx = x + ((((x - lx) >> 10) * k) >> 6);
  const int sy = y + ((((y - ly) >> 10) * k) >> 6);
  const int rsd = 96 + (zl << 1);
  const int wd = 48 + (zl << 1);
  const int str = (150 * 16) / (16 + zl);
  const int cx = sx >> 10;
  const int cy = sy >> 10;
  const int rr = rsd + (wd >> 1);
  const int x0 = (cx - rr) >> 6;
  const int x1 = (cx + rr) >> 6;
  const int y0 = (cy - rr) >> 6;
  const int y1 = (cy + rr) >> 6;
  const int r2 = rsd * rsd;
  const int inv = 65536 / ((2 * rsd * wd) >> 6);
  for (int py = y0 < 0 ? 0 : y0; py <= y1 && py < H; py++) {
    const int dy = (py << 6) + 32 - cy;
    for (int px = x0 < 0 ? 0 : x0; px <= x1 && px < W; px++) {
      const int dx = (px << 6) + 32 - cx;
      int c = ((((r2 - dx * dx - dy * dy) >> 6) * inv) >> 8) + 128;
      if (c <= 0) continue;
      if (c > 256) c = 256;
      const int d = 256 - ((str * c) >> 8);
      const int p = (py * W + px) * 3;
      A[p] = (uint8_t)((A[p] * d) >> 8);
      A[p + 1] = (uint8_t)((A[p + 1] * d) >> 8);
      A[p + 2] = (uint8_t)((A[p + 2] * d) >> 8);
    }
  }
}

static void ball(int x, int y, int z, int col, int alpha) {
  const int zl = z >> 16;
  const int pk = PER[zl > 60 ? 60 : zl];
  const int cx = (32 * 64) + ((((x >> 10) - 32 * 64) * pk) >> 16);
  const int cy = (64 * 64) + ((((y >> 10) - 64 * 64) * pk) >> 16);
  const int r = (R0 * pk) >> 16;
  const int r2 = r * r;
  const int inv = 65536 / r;
  const int ir2 = 16777216 / r2;
  int hxl = (lx >> 10) - cx;
  int hyl = (ly >> 10) - cy;
  hxl = (hxl * r) >> 9;
  hyl = (hyl * r) >> 9;
  const int lim = (r * 5) >> 4;
  if (hxl > lim) hxl = lim;
  if (hxl < -lim) hxl = -lim;
  if (hyl > lim) hyl = lim;
  if (hyl < -lim) hyl = -lim;
  const uint8_t* c = BALL[col];
  const int up = zl * 3;
  const int x0 = (cx - r - 32) >> 6;
  const int x1 = (cx + r + 32) >> 6;
  const int y0 = (cy - r - 32) >> 6;
  const int y1 = (cy + r + 32) >> 6;
  for (int py = y0 < 0 ? 0 : y0; py <= y1 && py < H; py++) {
    const int dy = (py << 6) + 32 - cy;
    for (int px = x0 < 0 ? 0 : x0; px <= x1 && px < W; px++) {
      const int dx = (px << 6) + 32 - cx;
      const int d2 = dx * dx + dy * dy;
      int cov = (((r2 - d2) * inv) >> 15) + 128;
      if (cov <= 0) continue;
      if (cov > 256) cov = 256;
      cov = (cov * alpha) >> 8;
      int q = (d2 * ir2) >> 16;
      if (q > 256) q = 256;
      const int sh = NZ[q];
      const int p = (py * W + px) * 3;
      const int a0 = (c[0] * sh) >> 8;
      const int a1 = (c[1] * sh) >> 8;
      const int a2 = (c[2] * sh) >> 8;
      A[p] = (uint8_t)(A[p] + (((a0 - A[p]) * cov) >> 8));
      A[p + 1] = (uint8_t)(A[p + 1] + (((a1 - A[p + 1]) * cov) >> 8));
      A[p + 2] = (uint8_t)(A[p + 2] + (((a2 - A[p + 2]) * cov) >> 8));
      const int ex = dx - hxl;
      const int ey = dy - hyl;
      int s = 96 + up - (((ex * ex + ey * ey) * ir2) >> 15);
      if (s > 0) {
        s = (s * cov) >> 8;
        if (s > 255) s = 255;
        const int pe = py * W + px;
        if (s > E[pe]) E[pe] = (uint8_t)s;
      }
    }
  }
}

// a ball on the floor or sitting on a trap, with its shadow in the same pass
static void floorBall(int x, int y, int col, int alpha) {
  const int cx = x >> 10;
  const int cy = y >> 10;
  int hxl = (((lx >> 10) - cx) * R0) >> 9;
  int hyl = (((ly >> 10) - cy) * R0) >> 9;
  if (hxl > 22) hxl = 22;
  if (hxl < -22) hxl = -22;
  if (hyl > 22) hyl = 22;
  if (hyl < -22) hyl = -22;
  const uint8_t* c = BALL[col];
  const int x0 = (cx - 120) >> 6;
  const int x1 = (cx + 120) >> 6;
  const int y0 = (cy - 120) >> 6;
  const int y1 = (cy + 120) >> 6;
  for (int py = y0 < 0 ? 0 : y0; py <= y1 && py < H; py++) {
    const int dy = (py << 6) + 32 - cy;
    for (int px = x0 < 0 ? 0 : x0; px <= x1 && px < W; px++) {
      const int dx = (px << 6) + 32 - cx;
      const int d2 = dx * dx + dy * dy;
      int k = ((((9216 - d2) >> 6) * 455) >> 8) + 128;
      if (k <= 0) continue;
      if (k > 256) k = 256;
      const int d = 256 - ((((150 * k) >> 8) * alpha) >> 8);
      const int p = (py * W + px) * 3;
      A[p] = (uint8_t)((A[p] * d) >> 8);
      A[p + 1] = (uint8_t)((A[p + 1] * d) >> 8);
      A[p + 2] = (uint8_t)((A[p + 2] * d) >> 8);
      int cov = (((5184 - d2) * 910) >> 15) + 128;
      if (cov <= 0) continue;
      if (cov > 256) cov = 256;
      cov = (cov * alpha) >> 8;
      int q = (d2 * 3236) >> 16;
      if (q > 256) q = 256;
      const int sh = NZ[q];
      A[p] = (uint8_t)(A[p] + (((((c[0] * sh) >> 8) - A[p]) * cov) >> 8));
      A[p + 1] = (uint8_t)(A[p + 1] + (((((c[1] * sh) >> 8) - A[p + 1]) * cov) >> 8));
      A[p + 2] = (uint8_t)(A[p + 2] + (((((c[2] * sh) >> 8) - A[p + 2]) * cov) >> 8));
      const int ex = dx - hxl;
      const int ey = dy - hyl;
      int s = 96 - (((ex * ex + ey * ey) * 3236) >> 15);
      if (s > 0) {
        s = (s * cov) >> 8;
        const int pe = py * W + px;
        if (s > E[pe]) E[pe] = (uint8_t)s;
      }
    }
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!built || !A || !E || !FLOOR) {
    PFCanvas::present();
    return;
  }
  if (!filled) advance(0.0f);
  memcpy(A, FLOOR, (size_t)W * H * 3);
  memset(E, 0, (size_t)W * H);

  for (int t = 0; t < NT; t++) {
    const uint8_t* pat = ts[t] == 0 ? TRAP_SET : TRAP_SPRUNG;
    const int mo = ts[t] == 0 ? 0 : 18;
    const int x0 = (tx[t] >> 16) - 3;
    const int y0 = (ty[t] >> 16) - 2;
    for (int v = 0; v < 4; v++) {
      const int py = y0 + v;
      if (py < 0 || py >= H) continue;
      for (int u = 0; u < 6; u++) {
        const int px = x0 + u;
        if (px < 0 || px >= W) continue;
        const int m = pat[v * 6 + u];
        if (m == 0) continue;
        const int p = (py * W + px) * 3;
        A[p] = MAT[mo + m * 3];
        A[p + 1] = MAT[mo + m * 3 + 1];
        A[p + 2] = MAT[mo + m * 3 + 2];
      }
    }
    const int sy = y0 + 4;
    if (sy < H) {
      for (int u = 1; u < 7; u++) {
        const int px = x0 + u;
        if (px < 0 || px >= W) continue;
        const int p = (sy * W + px) * 3;
        A[p] = (uint8_t)((A[p] * 150) >> 8);
        A[p + 1] = (uint8_t)((A[p + 1] * 150) >> 8);
        A[p + 2] = (uint8_t)((A[p + 2] * 150) >> 8);
      }
    }
  }

  const int n = nb;
  const int8_t* seat = SEAT[n - 1];
  for (int i = 0; i < NB; i++) {
    if (bs[i] != 2) continue;
    const int al = bl[i] >= 2000 ? 256 : (bl[i] * 256) / 2000;
    floorBall(bx[i], by[i], bc[i], al);
  }
  for (int t = 0; t < NT; t++) {
    if (ts[t] != 0) continue;
    const int al = ta[t] >= 400 ? 256 : (ta[t] * 256) / 400;
    for (int b = 0; b < n; b++) floorBall(tx[t] + seat[2 * b] * 4096, ty[t] + seat[2 * b + 1] * 4096, tc[t], al);
  }
  for (int i = 0; i < NB; i++)
    if (bs[i] == 1) shadow(bx[i], by[i], bz[i]);
  for (int i = 0; i < NB; i++)
    if (bs[i] == 1) ball(bx[i], by[i], bz[i], bc[i], 256);

  for (int t = 0; t < NT; t++) {
    const int f = tf[t];
    if (f <= 0) continue;
    const int b = (f * 255) / 200;
    const int cx = tx[t] >> 16;
    const int cy = (ty[t] >> 16) + 1;
    for (int k = -3; k <= 3; k++) {
      const int v = k == 0 ? b : (b * (4 - (k < 0 ? -k : k))) >> 2;
      const int px = cx + k;
      if (px >= 0 && px < W && cy >= 0 && cy < H && v > E[cy * W + px]) E[cy * W + px] = (uint8_t)v;
      const int py = cy + (k >> 1);
      if (k != 0 && (k == -2 || k == 2) && py >= 0 && py < H && cx >= 0 && cx < W) {
        const int w = b >> 1;
        const int pe = py * W + cx;
        if (w > E[pe]) E[pe] = (uint8_t)w;
      }
    }
  }

  const int lxi = lx >> 16;
  const int lyi = ly >> 16;
  for (int y = 0; y < FRAME_H; y++) {
    const int dy = y - lyi;
    const int dy2 = dy * dy;
    int dx = -lxi;
    for (int x = 0; x < FRAME_W; x++, dx++) {
      int li = (dx * dx + dy2) >> 5;
      if (li >= NLUT) li = NLUT - 1;
      const int L = LUT[li];
      const int p = (y * W + x) * 3;
      const int e = E[y * W + x];
      int r = ((A[p] * L) >> 8) + e;
      int g = ((A[p + 1] * L) >> 8) + ((e * 240) >> 8);
      int b = ((A[p + 2] * L) >> 8) + ((e * 210) >> 8);
      if (r > 255) r = 255;
      if (g > 255) g = 255;
      if (b > 255) b = 255;
      PFCanvas::setPixel(x, y, (uint8_t)r, (uint8_t)g, (uint8_t)b);
    }
  }
  PFCanvas::present();
}
}  // namespace Sprung
