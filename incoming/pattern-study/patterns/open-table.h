// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Open Table
// Author:  patternflow-lab
// Lineage: Coriolis, Theorie mathematique des effets du jeu de billard (1835), pattern round 633
// Twin:    incoming/pattern-study/patterns/open-table.js (the JavaScript is the source of truth)
// Round:   633
//
// The device's copy of Open Table, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer. setup() builds the sphere's depth, the
// highlight, the lamp's falloff and the unlit table, and takes about 90 KB
// from the heap in one piece: the table, its kinds, the light, the burn marks
// and the frame. A tick moves sixteen balls in four steps, tests each pair
// once a step and lays at most four LEDs of burn for a skidding ball. A frame
// lights the table, cuts six pockets, lays three soft shadows and a ball of
// 121 LEDs for each of up to sixteen balls and, while the cue is down, walks
// only the rows the cue and its shadow cross, a few LEDs either side of its
// line. The light is worked out again only when the lamp has swung, on the
// even columns with the odd ones between. The first update() plays the game
// until the fifth shot is being lined up. No libm call runs after setup().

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

namespace OpenTable {
const char* NAME = "Open Table";
const char* const KNOB_LABELS[4] = {"Pockets", "Rack", "English", "Stroke"};

constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = 64, H = 128, N = W * H;
constexpr int32_t TICK = 16667;
constexpr int32_t NB = 16;  // ball slots: 0 is the cue ball
constexpr int32_t Q = 4096; // positions and speeds, Q12 LEDs (speeds per tick)
constexpr int32_t R8 = 1024; // ball radius, Q8 LEDs
constexpr int32_t D8 = 2048;
constexpr int32_t XL = 9 * Q, XR = 55 * Q, YT = 14 * Q, YB = 114 * Q;
constexpr int32_t PREMAX = 4800;
constexpr int32_t MUS = 96, MUR = 5, EC = 212;
constexpr int32_t LH = 26;

float pocketsK = 0.0f, rackK = 2.0f, englishK = 0.0f, strokeK = 0.06f;  // where the Lab opens them

static const uint8_t BC[9][3] = {
    {236, 232, 218}, {250, 186, 12}, {24, 58, 214}, {214, 26, 22}, {112, 40, 164},
    {252, 104, 12},  {56, 168, 6},  {128, 22, 26}, {22, 22, 26},
};
static const uint8_t DOT[3] = {206, 24, 30};
static int32_t SZ[257];
static int32_t SP[257];
static int32_t LT[2048];
static bool tablesBuilt = false;

static uint8_t* TB = nullptr;   // the table, unlit
static uint8_t* KIND = nullptr; // 0 floor, 1 rail, 2 cushion, 3 cloth
static uint16_t* LM = nullptr;  // light, Q8
static uint16_t* MK = nullptr;  // burn marks
static uint8_t* FB = nullptr;   // the frame

static int32_t X[NB], Y[NB], VX[NB], VY[NB], WX[NB], WY[NB], AX[NB], AY[NB], AZ[NB], T[NB], SL[NB];
static int32_t BX[NB], BY[NB], BZ[NB];  // a second axis, square to the first: the cue ball's dots
static uint8_t ON[NB], PK[NB];
static int32_t PX[6], PY[6], PR[6];
static int32_t pk = -1000, my0 = 0, my1 = 0, mx0 = 0, mx1 = 0, ms = 0;
static uint32_t rs = 1;
static int32_t tk = 0, acc = 0, init = 0, nb = 9, ph = 0, pt = 0, wait_ = 60;
static int32_t adx = 0, ady = -4096, off = 0, strokes = 0, pow_ = 0, eng = 0, brk = 0, nextRack = 0;
static int32_t lsx = 0, lsy = 0, lvx = 0, lvy = 0,  // the lamp's sway, Q12 LEDs
    lamp = -1, shots = 0, cbx = 0, cby = 0;
static int32_t k1 = 0, k2 = 512, k3 = 0, k4 = 15;

static int32_t knob256(float v, int32_t lo, int32_t hi) {
  const int32_t k = PFMath::ifloor(v * 256.0f);
  return k < lo ? lo : k > hi ? hi : k;
}
static inline int32_t at3(const int32_t* A, int32_t v) {
  return v < 0 ? A[0] + (A[1] - A[0]) * (v + 256) / 256 : A[1] + (A[2] - A[1]) * v / 256;
}
static inline int32_t iabs(int32_t v) { return v < 0 ? -v : v; }
// n below 2^32, as the JavaScript's isqrt takes it
static int32_t isqrtu(uint32_t n) {
  if (n == 0) return 0;
  uint32_t r = 0, b = 1u << 30;
  while (b > n) b >>= 2;
  while (b) {
    if (n >= r + b) {
      n -= r + b;
      r = (r >> 1) + b;
    } else r >>= 1;
    b >>= 2;
  }
  return (int32_t)r;
}
static int32_t isqrt(int32_t n0) {
  if (n0 <= 0) return 0;
  uint32_t n = (uint32_t)n0, r = 0, b = 1u << 30;
  while (b > n) b >>= 2;
  while (b) {
    if (n >= r + b) {
      n -= r + b;
      r = (r >> 1) + b;
    } else r >>= 1;
    b >>= 2;
  }
  return (int32_t)r;
}
static inline uint32_t hash(int32_t x, int32_t y) {
  uint32_t h = (uint32_t)x * 374761393u + (uint32_t)y * 668265263u;
  h = (h ^ (h >> 13)) * 1274126177u;
  return h ^ (h >> 16);
}

static void tables() {
  if (tablesBuilt) return;
  if (!TB) {
    uint8_t* m = (uint8_t*)PFMem::alloc((size_t)N * 3 + (size_t)N + (size_t)N * 2 + (size_t)N * 2 + (size_t)N * 3);
    if (!m) return;
    LM = (uint16_t*)m;
    MK = LM + N;
    TB = (uint8_t*)(MK + N);
    KIND = TB + N * 3;
    FB = KIND + N;
  }
  for (int32_t i = 0; i <= 256; i++) SZ[i] = isqrt((256 - i) * 65536);
  for (int32_t i = 0; i <= 256; i++) {
    const int32_t v2 = (i * i) >> 8, v4 = (v2 * v2) >> 8, v8 = (v4 * v4) >> 8, v16 = (v8 * v8) >> 8;
    SP[i] = (((v16 * v8) >> 8) * 210) >> 8;
  }
  for (int32_t i = 0; i < 2048; i++) {
    const int32_t d2 = i * 16, h2 = LH * LH;
    const int32_t s = isqrt((d2 + h2) * 256);
    const int32_t c = LH * 16 * 4096 / s;
    LT[i] = (((c * c) >> 12) * c) >> 12;
  }
  for (int32_t y = 0; y < H; y++)
    for (int32_t x = 0; x < W; x++) {
      const int32_t p = y * W + x;
      int32_t k = 3;
      if (y < 4 || y >= 124) k = 0;
      else if (x < 3 || x >= 61 || y < 8 || y >= 120) k = 1;
      else if (x < 5 || x >= 59 || y < 10 || y >= 118) k = 2;
      KIND[p] = (uint8_t)k;
      const uint32_t h = hash(x, y);
      int32_t r = 0, g = 0, b = 0;
      if (k == 3) {
        const int32_t n = (int32_t)(h & 15) - 8;
        r = 10 + (n >> 2);
        g = 118 + n;
        b = 80 + (n >> 1);
      } else if (k == 2) {
        r = 16;
        g = 140;
        b = 96;
      } else if (k == 1) {
        const int32_t gr = (int32_t)(hash(y >> 2, x) & 31) - 16;
        const uint32_t along = x < 3 || x >= 61 ? hash(x, y >> 3) : hash(x >> 3, y);
        const int32_t gn = ((int32_t)(along & 15) - 8) + gr;
        r = 118 + gn;
        g = 58 + (gn >> 1);
        b = 24;
      } else {
        r = 26;
        g = 20;
        b = 16;
      }
      TB[p * 3] = (uint8_t)r;
      TB[p * 3 + 1] = (uint8_t)g;
      TB[p * 3 + 2] = (uint8_t)b;
    }
  // diamonds on the rails
  int32_t dia[36][2];
  int32_t nd = 0;
  for (int32_t kx = 1; kx <= 3; kx++) {
    dia[nd][0] = 5 + ((54 * kx) >> 2), dia[nd][1] = 5, nd++;
    dia[nd][0] = 5 + ((54 * kx) >> 2), dia[nd][1] = 122, nd++;
  }
  static const int32_t KY[6] = {1, 2, 3, 5, 6, 7};
  for (int32_t j = 0; j < 6; j++) {
    dia[nd][0] = 1, dia[nd][1] = 10 + ((108 * KY[j]) >> 3), nd++;
    dia[nd][0] = 62, dia[nd][1] = 10 + ((108 * KY[j]) >> 3), nd++;
  }
  for (int32_t j = 0; j < nd; j++) {
    const int32_t p = dia[j][1] * W + dia[j][0];
    TB[p * 3] = 230;
    TB[p * 3 + 1] = 222;
    TB[p * 3 + 2] = 196;
  }
  tablesBuilt = true;
}

static inline uint32_t rnd32() { return esp_random(); }
static inline uint32_t rnd() {
  uint32_t x = rs;
  x ^= x << 13;
  x ^= x >> 17;
  x ^= x << 5;
  rs = x;
  return x;
}
static inline int32_t rndi(int32_t k) { return (int32_t)(((rnd() >> 16) * (uint32_t)k) >> 16); }

// the player steps up once the cue ball has stopped and the rest are only creeping
static bool moving() {
  for (int32_t i = 0; i < NB; i++) {
    const int32_t o = ON[i];
    if (o == 2 || o == 3 || o == 4 || o == 5) return true;
    if (o != 1) continue;
    if (i == 0) {
      if ((VX[0] | VY[0] | WX[0] | WY[0]) != 0) return true;
    } else if (iabs(VX[i]) + iabs(VY[i]) > 500) return true;
  }
  return false;
}

static void setBall(int32_t i, int32_t x, int32_t y) {
  X[i] = x;
  Y[i] = y;
  VX[i] = VY[i] = WX[i] = WY[i] = 0;
  const uint32_t a = rnd(), b = rnd();
  AX[i] = ((int32_t)(a & 0xffff) - 32768) >> 2;
  AY[i] = ((int32_t)(a >> 16) - 32768) >> 2;
  AZ[i] = ((int32_t)(b & 0xffff) - 32768) >> 2;
  const int32_t l = isqrt(AX[i] * AX[i] + AY[i] * AY[i] + AZ[i] * AZ[i]);
  if (l < 512) {
    AX[i] = 0;
    AY[i] = 0;
    AZ[i] = 16384;
  } else {
    AX[i] = AX[i] * 16384 / l;
    AY[i] = AY[i] * 16384 / l;
    AZ[i] = AZ[i] * 16384 / l;
  }
  int32_t bx, by, bz;
  if (iabs(AX[i]) > 12000) bx = -AZ[i], by = 0, bz = AX[i];
  else bx = 0, by = AZ[i], bz = -AY[i];
  int32_t lb = isqrt(bx * bx + by * by + bz * bz);
  if (!lb) lb = 1;
  BX[i] = bx * 16384 / lb;
  BY[i] = by * 16384 / lb;
  BZ[i] = bz * 16384 / lb;
}

// is the cloth clear for a ball here
static bool clearAt(int32_t x, int32_t y, int32_t skip) {
  for (int32_t j = 0; j < NB; j++) {
    if (j == skip || ON[j] == 0 || ON[j] == 4) continue;
    const int32_t dx = (X[j] - x) >> 4, dy = (Y[j] - y) >> 4;
    if (iabs(dx) < 2150 && iabs(dy) < 2150 && dx * dx + dy * dy < 2150 * 2150) return false;
  }
  return true;
}

static void pockets() {
  static const int32_t PC3[3] = {52, 72, 112}, PS3[3] = {48, 64, 104};
  const int32_t pc = at3(PC3, k1), ps = at3(PS3, k1);
  const int32_t cx = 24 + ((pc * 141) >> 8), cy = cx + 80, sx = 8 + (ps >> 1);
  PX[0] = PX[2] = cx;
  PX[1] = PX[3] = 1024 - cx;
  PY[0] = PY[1] = cy;
  PY[2] = PY[3] = 2048 - cy;
  PX[4] = sx;
  PX[5] = 1024 - sx;
  PY[4] = PY[5] = 1024;
  PR[0] = PR[1] = PR[2] = PR[3] = pc;
  PR[4] = PR[5] = ps;
  my0 = (cy + pc + 64) << 8;
  my1 = (2048 - cy - pc - 64) << 8;
  mx0 = (cx + pc + 64) << 8;
  mx1 = (1024 - cx - pc - 64) << 8;
  ms = (ps + 8) << 8;
  pk = k1;
}

// the racks: a triangle for 3, 6 and 15, a diamond for 9, a cut triangle for 12
static const int8_t RACKS[45][2] = {
    {0, 0}, {-1, 1}, {1, 1},
    {0, 0}, {-1, 1}, {1, 1}, {-2, 2}, {0, 2}, {2, 2},
    {0, 0}, {-1, 1}, {1, 1}, {-2, 2}, {0, 2}, {2, 2}, {-1, 3}, {1, 3}, {0, 4},
    {0, 0}, {-1, 1}, {1, 1}, {-2, 2}, {0, 2}, {2, 2}, {-3, 3}, {-1, 3}, {1, 3}, {3, 3}, {-2, 4}, {2, 4},
    {0, 0}, {-1, 1}, {1, 1}, {-2, 2}, {0, 2}, {2, 2}, {-3, 3}, {-1, 3}, {1, 3}, {3, 3}, {-4, 4}, {-2, 4}, {0, 4}, {2, 4}, {4, 4},
};
static const int32_t RACK0[5] = {0, 3, 9, 18, 30};

static void rack() {
  const int32_t n = nb;
  const int8_t(*pos)[2] = RACKS + RACK0[n / 3 - 1];
  int32_t ord[NB];
  for (int32_t i = 1; i <= n; i++) ord[i - 1] = i;
  for (int32_t i = n - 1; i > 0; i--) {
    const int32_t j = rndi(i + 1);
    const int32_t t = ord[i];
    ord[i] = ord[j];
    ord[j] = t;
  }
  for (int32_t i = 1; i < NB; i++) ON[i] = 0;
  for (int32_t k = 0; k < n; k++) {
    const int32_t b = ord[k];
    setBall(b, 32 * Q + pos[k][0] * 16466, 70 * Q - pos[k][1] * 28508);
    ON[b] = 5;
    T[b] = 0;
  }
  setBall(0, (24 + rndi(17)) * Q, 106 * Q);
  ON[0] = 5;
  T[0] = 0;
  brk = 1;
}

static void plan() {
  const int32_t cx = X[0], cy = Y[0];
  int32_t best = -1, bx = 0, by = 0, bq = -1000000000;
  if (brk) {
    int32_t hx = 32 * Q, hy = 70 * Q;
    for (int32_t i = 1; i < NB; i++)
      if (ON[i] == 1 && Y[i] > hy - Q) hx = X[i], hy = Y[i];
    bx = hx + (rndi(1025) - 512) * 2;
    by = hy + 4 * Q;
    best = 1;
  } else {
    for (int32_t tries = 0; tries < 12; tries++) {
      const int32_t i = 1 + rndi(NB - 1);
      if (ON[i] != 1) continue;
      for (int32_t p = 0; p < 6; p++) {
        int32_t ux = PX[p] * 256 - X[i], uy = PY[p] * 256 - Y[i];
        const int32_t ul = isqrt(((ux >> 6) * (ux >> 6) + (uy >> 6) * (uy >> 6))) << 6;
        if (ul < Q) continue;
        ux = ux * 64 / (ul >> 6);
        uy = uy * 64 / (ul >> 6);
        const int32_t gx = X[i] - ux * 8, gy = Y[i] - uy * 8;
        const int32_t ax = gx - cx, ay = gy - cy;
        const int32_t al = isqrt(((ax >> 6) * (ax >> 6) + (ay >> 6) * (ay >> 6))) << 6;
        if (al < Q) continue;
        const int32_t cut = ((ax >> 6) * (ux >> 6) + (ay >> 6) * (uy >> 6)) / (al >> 6);
        const int32_t q = cut * 8 - (al >> 12) - (ul >> 13) + rndi(160);
        if (q > bq) {
          bq = q;
          best = i;
          bx = gx;
          by = gy;
        }
      }
    }
  }
  if (best < 0) {
    bx = (12 + rndi(40)) * Q;
    by = (16 + rndi(96)) * Q;
  }
  int32_t ax = bx - cx, ay = by - cy;
  const int32_t al = isqrt((ax >> 6) * (ax >> 6) + (ay >> 6) * (ay >> 6));
  if (al == 0) {
    ax = 0;
    ay = -64;
  }
  const int32_t l = al ? al : 64;
  adx = (ax >> 6) * 4096 / l;
  ady = (ay >> 6) * 4096 / l;
  const int32_t e = rndi(213) - 106;
  const int32_t ndx = adx - ((ady * e) >> 12), ndy = ady + ((adx * e) >> 12);
  int32_t nl = isqrt(ndx * ndx + ndy * ndy);
  if (!nl) nl = 4096;
  adx = ndx * 4096 / nl;
  ady = ndy * 4096 / nl;
  if (brk) {
    static const int32_t BP[3] = {12000, 20000, 24000};
    pow_ = at3(BP, k4);
  } else {
    static const int32_t SP3[3] = {1400, 4600, 10500};
    const int32_t base = at3(SP3, k4);
    pow_ = base + base * (rndi(513) - 256) / 900;
  }
  const int32_t j = rndi(513) - 256;
  int32_t f = ((k3 * 333) >> 8) + (((256 - iabs(k3)) * j * 205) >> 16);
  eng = f;
  strokes = brk ? 1 : 2 + rndi(2);
  cbx = X[0] >> 4;
  cby = Y[0] >> 4;
}

static void strike() {
  VX[0] = (adx * pow_) >> 12;
  VY[0] = (ady * pow_) >> 12;
  WX[0] = (VX[0] * eng) >> 8;
  WY[0] = (VY[0] * eng) >> 8;
  int32_t lt = brk ? 14000 : 9000;
  if (pow_ > lt && rndi(10000) < pow_ - lt) {
    lvx += (rndi(513) - 256) * 16;
    lvy += (rndi(769) - 384) * 16;
  }
  brk = 0;
  shots++;
}

static void burn(int32_t bx, int32_t by, int32_t sl) {
  const int32_t add = sl > 12288 ? 384 : sl >> 5;
  const int32_t x0 = (bx - 128) >> 8, y0 = (by - 128) >> 8;
  const int32_t fx = (bx - 128) & 255, fy = (by - 128) & 255;
  for (int32_t j = 0; j < 2; j++) {
    const int32_t y = y0 + j;
    if (y < 10 || y >= 118) continue;
    const int32_t wy = j ? fy : 256 - fy;
    for (int32_t q = 0; q < 2; q++) {
      const int32_t x = x0 + q;
      if (x < 5 || x >= 59) continue;
      const int32_t w = (wy * (q ? fx : 256 - fx)) >> 8;
      const int32_t p = y * W + x;
      const int32_t v = MK[p] + ((add * w) >> 8);
      MK[p] = (uint16_t)(v > 3000 ? 3000 : v);
    }
  }
}

static void tick() {
  if (ph == 0) {
    if (!moving()) {
      if (wait_ > 0) wait_--;
      else if (tk >= nextRack) {
        for (int32_t i = 0; i < NB; i++)
          if (ON[i] == 1) ON[i] = 4, T[i] = 0;
        ph = 5;
        pt = 0;
        nextRack = tk + 60 * (300 + rndi(180));
      } else if (ON[0] == 0) {
        for (int32_t t = 0; t < 40; t++) {
          const int32_t x = (10 + rndi(44)) * Q, y = (60 + rndi(52)) * Q;
          if (clearAt(x, y, 0)) {
            setBall(0, x, y);
            break;
          }
        }
        ON[0] = 5;
        T[0] = 0;
        wait_ = 20;
      } else {
        int32_t left = 0;
        for (int32_t i = 1; i < NB; i++)
          if (ON[i] == 1) left++;
        if (left * 3 < nb * 2) {
          ph = 6;
          pt = 0;
        } else {
          plan();
          ph = 1;
          pt = 0;
          off = 90 * 256;
        }
      }
    }
  } else if (ph == 1) {
    pt++;
    const int32_t f = 256 - pt * 256 / 40;
    off = 3 * 256 + ((((f * f) >> 8) * 87 * 256) >> 8);
    if (pt >= 40) ph = 2, pt = 0;
  } else if (ph == 2) {
    pt++;
    const int32_t per = 34;
    const int32_t c = pt % per;
    const int32_t a = c < per / 2 ? c : per - c;
    off = 3 * 256 + a * 60;
    if (pt >= per * strokes) ph = 3, pt = 0;
  } else if (ph == 3) {
    pt++;
    if (pt <= 22) off = 3 * 256 + pt * 110;
    else if (pt <= 27) off = 3 * 256 + 22 * 110 - (pt - 22) * (22 * 110 + 200) / 5;
    if (pt == 27) {
      off = 0;
      strike();
    }
    if (pt > 27) off = -((pt - 27) * 60 > 400 ? 400 : (pt - 27) * 60);
    if (pt >= 40) ph = 4, pt = 0;
  } else if (ph == 4) {
    pt++;
    off += pt * 20;
    if (pt >= 44) {
      ph = 0;
      wait_ = 20 + rndi(50);
    }
  } else if (ph == 5) {
    pt++;
    if (pt == 26) rack();
    if (pt > 60) {
      ph = 0;
      wait_ = 20;
    }
  } else if (ph == 6) {
    if (pt % 14 == 0) {
      int32_t i = 1;
      while (i < NB && !(i <= nb && ON[i] == 0)) i++;
      if (i < NB) {
        setBall(i, (12 + rndi(41)) * Q, 121 * Q);
        const int32_t sp = 1800 + rndi(2600);
        const int32_t sx = rndi(2049) - 1024;
        VX[i] = (sx * sp) >> 12;
        VY[i] = -sp;
        WX[i] = VX[i];
        WY[i] = VY[i];
        ON[i] = 3;
      } else {
        ph = 0;
        wait_ = 40;
      }
    }
    pt++;
  }

  for (int32_t sub = 0; sub < 4; sub++) {
    for (int32_t i = 0; i < NB; i++) {
      const int32_t o = ON[i];
      if (o != 1 && o != 3) continue;
      X[i] += VX[i] >> 2;
      Y[i] += VY[i] >> 2;
      const int32_t kx = WX[i] / 16, ky = WY[i] / 16;
      if (kx | ky) {
        const int32_t ax = AX[i], ay = AY[i], az = AZ[i];
        AX[i] = ax + ((kx * az) >> 12);
        AY[i] = ay + ((ky * az) >> 12);
        AZ[i] = az - ((ky * ay + kx * ax) >> 12);
        const int32_t l2 = AX[i] * AX[i] + AY[i] * AY[i] + AZ[i] * AZ[i];
        const int32_t f = (805306368 - l2) >> 15;
        AX[i] = (AX[i] * f) >> 14;
        AY[i] = (AY[i] * f) >> 14;
        AZ[i] = (AZ[i] * f) >> 14;
        const int32_t bx = BX[i], by = BY[i], bz = BZ[i];
        int32_t nbx = bx + ((kx * bz) >> 12), nby = by + ((ky * bz) >> 12), nbz = bz - ((ky * by + kx * bx) >> 12);
        const int32_t dt = (nbx * AX[i] + nby * AY[i] + nbz * AZ[i]) >> 14;
        nbx -= (dt * AX[i]) >> 14;
        nby -= (dt * AY[i]) >> 14;
        nbz -= (dt * AZ[i]) >> 14;
        const int32_t m2 = nbx * nbx + nby * nby + nbz * nbz;
        const int32_t g = (805306368 - m2) >> 15;
        BX[i] = (nbx * g) >> 14;
        BY[i] = (nby * g) >> 14;
        BZ[i] = (nbz * g) >> 14;
      }
      if (o == 3) {
        if (Y[i] < 113 * Q) ON[i] = 1;
        continue;
      }
      if (SL[i] > 600) burn(X[i] >> 4, Y[i] >> 4, SL[i]);
      const int32_t y = Y[i], x = X[i];
      const bool my = y < my0 || y > my1 || iabs(y - 64 * Q) < ms;
      const bool mx = x < mx0 || x > mx1;
      if (x < XL && !my && VX[i] < 0) {
        X[i] = 2 * XL - x;
        VX[i] = -((VX[i] * EC) >> 8);
        VY[i] = (VY[i] * 236) >> 8;
        WX[i] = -(WX[i] >> 1);
      } else if (x > XR && !my && VX[i] > 0) {
        X[i] = 2 * XR - x;
        VX[i] = -((VX[i] * EC) >> 8);
        VY[i] = (VY[i] * 236) >> 8;
        WX[i] = -(WX[i] >> 1);
      }
      if (y < YT && !mx && VY[i] < 0) {
        Y[i] = 2 * YT - y;
        VY[i] = -((VY[i] * EC) >> 8);
        VX[i] = (VX[i] * 236) >> 8;
        WY[i] = -(WY[i] >> 1);
      } else if (y > YB && !mx && VY[i] > 0) {
        Y[i] = 2 * YB - y;
        VY[i] = -((VY[i] * EC) >> 8);
        VX[i] = (VX[i] * 236) >> 8;
        WY[i] = -(WY[i] >> 1);
      }
      const int32_t nx0 = X[i], ny0 = Y[i];
      if (nx0 < 20 * Q || nx0 > 44 * Q || ny0 < 26 * Q || ny0 > 102 * Q) {
        int32_t bp = 0, bd = 1 << 30;
        for (int32_t p = 0; p < 6; p++) {
          const int32_t dx = (nx0 >> 8) - PX[p], dy = (ny0 >> 8) - PY[p];
          const int32_t d = dx * dx + dy * dy;
          if (d < bd) bd = d, bp = p;
        }
        const int32_t pr = PR[bp];
        if (bd < pr * pr) {
          ON[i] = 2;
          T[i] = 0;
          PK[i] = (uint8_t)bp;
        } else if (nx0 < 5 * Q || nx0 > 59 * Q || ny0 < 10 * Q || ny0 > 118 * Q) {
          if (bd < (pr + 24) * (pr + 24)) {
            int32_t d = isqrt(bd);
            if (!d) d = 1;
            const int32_t gx = (PX[bp] - (nx0 >> 8)) * 48 / d, gy = (PY[bp] - (ny0 >> 8)) * 48 / d;
            VX[i] += gx;
            VY[i] += gy;
            WX[i] += gx;
            WY[i] += gy;
          } else {
            if (nx0 < 5 * Q) X[i] = 10 * Q - nx0, VX[i] = (-VX[i] * 150) >> 8, WX[i] = -(WX[i] >> 1);
            else if (nx0 > 59 * Q) X[i] = 118 * Q - nx0, VX[i] = (-VX[i] * 150) >> 8, WX[i] = -(WX[i] >> 1);
            if (ny0 < 10 * Q) Y[i] = 20 * Q - ny0, VY[i] = (-VY[i] * 150) >> 8, WY[i] = -(WY[i] >> 1);
            else if (ny0 > 118 * Q) Y[i] = 236 * Q - ny0, VY[i] = (-VY[i] * 150) >> 8, WY[i] = -(WY[i] >> 1);
          }
        }
      }
    }
    for (int32_t i = 0; i < NB; i++) {
      if (ON[i] != 1) continue;
      for (int32_t j = i + 1; j < NB; j++) {
        if (ON[j] != 1) continue;
        const int32_t dx = (X[j] - X[i]) >> 4, dy = (Y[j] - Y[i]) >> 4;
        if (dx >= D8 || dx <= -D8 || dy >= D8 || dy <= -D8) continue;
        const int32_t d2 = dx * dx + dy * dy;
        if (d2 >= D8 * D8) continue;
        int32_t d = isqrt(d2);
        if (!d) d = 1;
        const int32_t nx = dx * 4096 / d, ny = dy * 4096 / d;
        const int32_t rel = ((VX[i] - VX[j]) * nx + (VY[i] - VY[j]) * ny) >> 12;
        if (rel > 0) {
          const int32_t J = (rel * 247) >> 8;
          const int32_t jx = (J * nx) >> 12, jy = (J * ny) >> 12;
          VX[i] -= jx;
          VY[i] -= jy;
          VX[j] += jx;
          VY[j] += jy;
        }
        const int32_t ov = D8 - d;
        const int32_t px = (ov * nx) >> 9, py = (ov * ny) >> 9;
        X[i] -= px;
        Y[i] -= py;
        X[j] += px;
        Y[j] += py;
      }
    }
  }
  for (int32_t i = 0; i < NB; i++) {
    const int32_t o = ON[i];
    SL[i] = 0;
    if (o == 2) {
      T[i]++;
      const int32_t p = PK[i];
      X[i] += (PX[p] * 256 - X[i]) >> 2;
      Y[i] += (PY[p] * 256 - Y[i]) >> 2;
      if (T[i] >= 12) ON[i] = 0;
      continue;
    }
    if (o == 4) {
      if (++T[i] >= 24) ON[i] = 0;
      continue;
    }
    if (o == 5) {
      if (++T[i] >= 24) ON[i] = 1;
      continue;
    }
    if (o != 1 && o != 3) continue;
    const int32_t sx = VX[i] - WX[i], sy = VY[i] - WY[i];
    if (sx | sy) {
      // a hard stroke's draw can slip past 46340, whose square int32_t cannot hold
      const uint32_t ax = (uint32_t)iabs(sx), ay = (uint32_t)iabs(sy);
      const int32_t sl = isqrtu(ax * ax + ay * ay);
      SL[i] = sl;
      if (sl * 2 <= MUS * 7) {
        VX[i] = WX[i] + sx * 5 / 7;
        VY[i] = WY[i] + sy * 5 / 7;
        WX[i] = VX[i];
        WY[i] = VY[i];
      } else {
        const int32_t fx = sx * MUS / sl, fy = sy * MUS / sl;
        VX[i] -= fx;
        VY[i] -= fy;
        WX[i] += (fx * 5) >> 1;
        WY[i] += (fy * 5) >> 1;
      }
    } else if (VX[i] | VY[i]) {
      const int32_t vl = isqrt(VX[i] * VX[i] + VY[i] * VY[i]);
      if (vl <= MUR) VX[i] = VY[i] = WX[i] = WY[i] = 0;
      else {
        VX[i] -= VX[i] * MUR / vl;
        VY[i] -= VY[i] * MUR / vl;
        WX[i] = VX[i];
        WY[i] = VY[i];
      }
    }
  }
  if ((tk & 31) == 0) {
    for (int32_t p = 0; p < N; p++)
      if (MK[p]) MK[p] -= (uint16_t)((MK[p] + 255) >> 8);
  }
  lvx -= lsx >> 6;
  lvy -= lsy >> 6;
  lvx -= lvx / 900 + (lvx > 0 ? 1 : lvx < 0 ? -1 : 0);
  lvy -= lvy / 900 + (lvy > 0 ? 1 : lvy < 0 ? -1 : 0);
  lsx += lvx >> 2;
  lsy += lvy >> 2;
  if (iabs(lvx) < 128 && iabs(lsx) < 256) lvx = lsx = 0;
  if (iabs(lvy) < 128 && iabs(lsy) < 256) lvy = lsy = 0;
  tk++;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &pocketsK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &rackK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &englishK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &strokeK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!tablesBuilt || !TB) return;
  k1 = knob256(pocketsK, -256, 256);
  k2 = knob256(rackK, 0, 1024);
  k3 = knob256(englishK, -256, 256);
  k4 = knob256(strokeK, -256, 256);
  const int32_t n = 3 + 3 * ((k2 + 128) >> 8);
  if (k1 != pk) pockets();
  if (!init) {
    rs = rnd32() | 1u;
    rs ^= rnd32() & 0xffff0000u;
    if (rs == 0) rs = 1;
    nb = n;
    memset(MK, 0, (size_t)N * 2);
    rack();
    for (int32_t i = 0; i < NB; i++)
      if (ON[i] == 5) ON[i] = 1;
    nextRack = 60 * (300 + rndi(180));
    wait_ = 4;
    init = 1;
    for (int32_t t = 0; t < PREMAX && !(shots >= 4 && ph == 1); t++) tick();
  }
  if (n != nb) {
    nb = n;
    ph = 5;
    pt = 0;
    for (int32_t i = 0; i < NB; i++)
      if (ON[i] == 1) ON[i] = 4, T[i] = 0;
  }
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  acc += us;
  while (acc >= TICK) {
    acc -= TICK;
    tick();
  }
}

// the light, worked out on the even columns and averaged between them
static void light() {
  const int32_t ox = lsx >> 8, oy = lsy >> 8;
  int32_t py2[3];
  for (int32_t y = 0; y < H; y++) {
    for (int32_t k = 0; k < 3; k++) {
      const int32_t py = y * 16 + 8 - (37 + 27 * k) * 16 - oy;
      py2[k] = py * py;
    }
    uint16_t* row = LM + y * W;
    for (int32_t x = 0; x < W; x += 2) {
      const int32_t px = x * 16 + 8 - 512 - ox;
      const int32_t p2 = px * px;
      int32_t l = 0;
      for (int32_t k = 0; k < 3; k++) {
        const int32_t d2 = (p2 + py2[k]) >> 12;
        l += d2 < 2048 ? LT[d2] : 0;
      }
      const int32_t v = 52 + ((l * 2040) >> 16);  // over the room's own light
      row[x] = (uint16_t)(v > 256 ? 256 : v);
    }
    for (int32_t x = 1; x < W - 1; x += 2) row[x] = (uint16_t)((row[x - 1] + row[x + 1]) >> 1);
    row[W - 1] = row[W - 2];
  }
}

static inline void shade(int32_t o, int32_t m) {
  FB[o] = (uint8_t)((FB[o] * m) >> 8);
  FB[o + 1] = (uint8_t)((FB[o + 1] * m) >> 8);
  FB[o + 2] = (uint8_t)((FB[o + 2] * m) >> 8);
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!tablesBuilt || !TB || !init) {
    for (int32_t p = 0; p < N; p++) PFCanvas::setPixel(p & 63, p >> 6, 0, 0, 0);
    PFCanvas::present();
    return;
  }
  const int32_t lk = (lsx >> 8) * 4096 + (lsy >> 8);
  if (lk != lamp) {
    light();
    lamp = lk;
  }
  for (int32_t p = 0; p < N; p++) {
    const int32_t k = KIND[p];
    int32_t l = LM[p];
    if (k == 0) l = l >> 2;
    else if (k == 1) l = (l * 200) >> 8;
    const int32_t o = p * 3;
    const int32_t m = MK[p];
    if (m) {
      const int32_t a = m > 1024 ? 1024 : m;
      FB[o] = (uint8_t)(((TB[o] + ((120 * a) >> 10)) * l) >> 8);
      FB[o + 1] = (uint8_t)(((TB[o + 1] + ((70 * a) >> 10)) * l) >> 8);
      FB[o + 2] = (uint8_t)(((TB[o + 2] + ((80 * a) >> 10)) * l) >> 8);
    } else {
      FB[o] = (uint8_t)((TB[o] * l) >> 8);
      FB[o + 1] = (uint8_t)((TB[o + 1] * l) >> 8);
      FB[o + 2] = (uint8_t)((TB[o + 2] * l) >> 8);
    }
  }
  for (int32_t x = 5; x < 59; x++) {
    shade((10 * W + x) * 3, 150);
    shade((117 * W + x) * 3, 150);
  }
  for (int32_t y = 10; y < 118; y++) {
    shade((y * W + 5) * 3, 150);
    shade((y * W + 58) * 3, 150);
  }
  // the pockets
  for (int32_t p = 0; p < 6; p++) {
    const int32_t pr = PR[p], pcx = PX[p], pcy = PY[p];
    const int32_t ri = pr - 8, ro = pr + 8, rl = pr + 28;
    const int32_t x0 = (pcx - rl) >> 4, x1 = (pcx + rl) >> 4, y0 = (pcy - rl) >> 4, y1 = (pcy + rl) >> 4;
    for (int32_t y = y0; y <= y1; y++) {
      if (y < 4 || y >= 124) continue;
      for (int32_t x = x0; x <= x1; x++) {
        if (x < 0 || x >= W) continue;
        const int32_t dx = x * 16 + 8 - pcx, dy = y * 16 + 8 - pcy;
        const int32_t d2 = dx * dx + dy * dy;
        if (d2 >= rl * rl) continue;
        const int32_t q = y * W + x, o = q * 3;
        if (d2 < ri * ri) {
          FB[o] = FB[o + 1] = FB[o + 2] = 0;
        } else if (d2 < ro * ro) {
          shade(o, (d2 - ri * ri) * 256 / (ro * ro - ri * ri));
        } else if (KIND[q] != 3) {
          const int32_t l = LM[q];
          const int32_t m = (rl * rl - d2) * 256 / (rl * rl - ro * ro);
          FB[o] = (uint8_t)(FB[o] + (((((52 * l) >> 8) - FB[o]) * m) >> 8));
          FB[o + 1] = (uint8_t)(FB[o + 1] + (((((32 * l) >> 8) - FB[o + 1]) * m) >> 8));
          FB[o + 2] = (uint8_t)(FB[o + 2] + (((((20 * l) >> 8) - FB[o + 2]) * m) >> 8));
        }
      }
    }
  }
  const int32_t lx = 32 * 256 + (lsx >> 4), lyc = lsy >> 4;
  // shadows: one for each shade, as dark as that shade's share of the ball's light
  int32_t SW[3], SXo[3], SYo[3];
  for (int32_t i = 0; i < NB; i++) {
    const int32_t o0 = ON[i];
    if (o0 == 0) continue;
    int32_t a = 256;
    if (o0 == 2) a = 256 - T[i] * 21;
    else if (o0 == 4) a = 256 - T[i] * 10;
    else if (o0 == 5) a = T[i] * 10;
    if (a <= 0) continue;
    const int32_t bx = X[i] >> 4, by = Y[i] >> 4;
    int32_t sum = 0;
    for (int32_t k = 0; k < 3; k++) {
      const int32_t dx = bx - lx, dy = by - ((37 + 27 * k) * 256 + lyc);
      const int32_t d2 = ((dx >> 4) * (dx >> 4) + (dy >> 4) * (dy >> 4)) >> 12;
      SW[k] = d2 < 2048 ? LT[d2] : 0;
      sum += SW[k];
      int32_t ox = dx * 47 / 256, oy = dy * 47 / 256;
      if (ox > 2048) ox = 2048;
      if (ox < -2048) ox = -2048;
      if (oy > 2048) oy = 2048;
      if (oy < -2048) oy = -2048;
      SXo[k] = bx + ox + 128;
      SYo[k] = by + oy + 128;
    }
    if (sum == 0) continue;
    for (int32_t k = 0; k < 3; k++) {
      const int32_t dk = SW[k] * 218 / sum;
      if (dk < 8) continue;
      const int32_t cx = SXo[k], cy = SYo[k];
      const int32_t x0 = (cx >> 8) - 6, y0 = (cy >> 8) - 6;
      for (int32_t y = y0; y <= y0 + 12; y++) {
        if (y < 0 || y >= H) continue;
        for (int32_t x = x0; x <= x0 + 12; x++) {
          if (x < 0 || x >= W) continue;
          const int32_t dx = x * 256 + 128 - cx, dy = y * 256 + 128 - cy;
          const int32_t r2 = (dx * dx + dy * dy) >> 8;
          if (r2 >= 7744) continue;
          int32_t c = r2 <= 3136 ? 256 : (7744 - r2) * 256 / 4608;
          c = (c * a) >> 8;
          shade((y * W + x) * 3, 256 - ((c * dk) >> 8));
        }
      }
    }
  }
  // the balls
  for (int32_t i = 0; i < NB; i++) {
    const int32_t o0 = ON[i];
    if (o0 == 0) continue;
    int32_t a = 256;
    if (o0 == 2) a = 256 - T[i] * 21;
    else if (o0 == 4) a = 256 - T[i] * 10;
    else if (o0 == 5) a = T[i] * 10;
    if (a <= 0) continue;
    const int32_t bx = X[i] >> 4, by = Y[i] >> 4;
    const int32_t bxi = bx >> 8, byi = by >> 8;
    const int32_t loc = LM[(byi < 0 ? 0 : byi > H - 1 ? H - 1 : byi) * W + (bxi < 0 ? 0 : bxi > W - 1 ? W - 1 : bxi)];
    const int32_t sh = by < 50 * 256 ? 0 : by < 77 * 256 ? 1 : 2;
    int32_t Lx = (lx - bx) >> 4, Ly = ((37 + 27 * sh) * 256 + lyc - by) >> 4, Lz = LH * 16;
    int32_t ll = isqrt(Lx * Lx + Ly * Ly + Lz * Lz);
    if (!ll) ll = 1;
    Lx = Lx * 4096 / ll;
    Ly = Ly * 4096 / ll;
    Lz = Lz * 4096 / ll;
    int32_t Hx = Lx, Hy = Ly, Hz = Lz + 4096;
    ll = isqrt(Hx * Hx + Hy * Hy + Hz * Hz);
    if (!ll) ll = 1;
    Hx = Hx * 4096 / ll;
    Hy = Hy * 4096 / ll;
    Hz = Hz * 4096 / ll;
    const int32_t num = i == 0 ? 0 : i == 8 ? 8 : i > 8 ? i - 8 : i;
    const bool stripe = i > 8;
    const uint8_t* base = BC[num];
    const uint8_t* white = BC[0];
    const int32_t ax = AX[i], ay = AY[i], az = AZ[i];
    // the cue ball is the television kind, six red dots so the spin shows
    const int32_t ex = BX[i], ey = BY[i], ez = BZ[i];
    const int32_t fx = (ay * ez - az * ey) >> 14, fy = (az * ex - ax * ez) >> 14, fz = (ax * ey - ay * ex) >> 14;
    const int32_t lv = (loc * 3 + 256) >> 2;
    const int32_t x0 = (bx >> 8) - 5, y0 = (by >> 8) - 5;
    for (int32_t y = y0; y <= y0 + 10; y++) {
      if (y < 0 || y >= H) continue;
      for (int32_t x = x0; x <= x0 + 10; x++) {
        if (x < 0 || x >= W) continue;
        const int32_t dx = x * 256 + 128 - bx, dy = y * 256 + 128 - by;
        const int32_t r2 = dx * dx + dy * dy;
        if (r2 >= 1327104) continue;
        int32_t cov = r2 <= 802816 ? 256 : (1327104 - r2) / 2048;
        cov = (cov * a) >> 8;
        int32_t ri = r2 >> 12;
        if (ri > 256) ri = 256;
        const int32_t nz = SZ[ri];
        const int32_t nx = dx << 2, ny = dy << 2;
        const int32_t d = (nx * ax + ny * ay + nz * az) >> 12;
        const uint8_t* c = base;
        if (i == 0) {
          c = white;
          const int32_t d2 = (nx * ex + ny * ey + nz * ez) >> 12, d3 = (nx * fx + ny * fy + nz * fz) >> 12;
          if (d > 15800 || d < -15800 || d2 > 15800 || d2 < -15800 || d3 > 15800 || d3 < -15800) c = DOT;
        } else if (stripe) c = d > 9000 || d < -9000 ? white : base;
        else if (d > 14600) c = white;
        int32_t ndl = (nx * Lx + ny * Ly + nz * Lz) >> 12;
        if (ndl < 0) ndl = 0;
        int32_t ndh = (nx * Hx + ny * Hy + nz * Hz) >> 12;
        if (ndh < 0) ndh = 0;
        const int32_t sp = SP[ndh >> 4];
        const int32_t dif = 40 + ((ndl * 216) >> 12);
        int32_t r = ((((c[0] * dif) >> 8) * lv) >> 8) + ((sp * lv) >> 8);
        int32_t g = ((((c[1] * dif) >> 8) * lv) >> 8) + ((sp * lv) >> 8);
        int32_t b = ((((c[2] * dif) >> 8) * lv) >> 8) + ((sp * lv) >> 8);
        if (r > 255) r = 255;
        if (g > 255) g = 255;
        if (b > 255) b = 255;
        const int32_t o = (y * W + x) * 3;
        FB[o] = (uint8_t)(FB[o] + (((r - FB[o]) * cov) >> 8));
        FB[o + 1] = (uint8_t)(FB[o + 1] + (((g - FB[o + 1]) * cov) >> 8));
        FB[o + 2] = (uint8_t)(FB[o + 2] + (((b - FB[o + 2]) * cov) >> 8));
      }
    }
  }
  // the cue
  if (ph >= 1 && ph <= 4) {
    const int32_t dx = adx, dy = ady;
    const int32_t tx = cbx - ((dx * (R8 + off)) >> 12), ty = cby - ((dy * (R8 + off)) >> 12);
    // the butt end, for the rows the cue crosses
    const int32_t uy = ty - ((dy * 38400) >> 12);
    const int32_t ady = iabs(dy);
    const int32_t hw = ady >= 1024 ? 600 * 4096 / ady : 0;
    for (int32_t pass = 0; pass < 2; pass++) {
      const int32_t sx = pass == 0 ? 300 : 0, sy = pass == 0 ? 420 : 0;
      int32_t ya = ((ty < uy ? ty : uy) + sy - 1100) >> 8, yb = ((ty > uy ? ty : uy) + sy + 1100) >> 8;
      if (ya < 0) ya = 0;
      if (yb > H - 1) yb = H - 1;
      for (int32_t y = ya; y <= yb; y++) {
        int32_t xa = 0, xb = W - 1;
        if (hw) {
          const int32_t pc = (y * 256 + 128 - ty - sy) * dx / dy + tx + sx - 128;
          xa = (pc - hw) >> 8;
          xb = ((pc + hw) >> 8) + 1;
          if (xa < 0) xa = 0;
          if (xb > W - 1) xb = W - 1;
        }
        for (int32_t x = xa; x <= xb; x++) {
          const int32_t px = x * 256 + 128 - tx - sx, py = y * 256 + 128 - ty - sy;
          const int32_t t = -((px * dx + py * dy) >> 12);
          if (t < -200 || t > 150 * 256) continue;
          const int32_t e = (px * dy - py * dx) >> 12;
          const int32_t rad = 200 + t * 230 / (150 * 256);
          const int32_t ae = iabs(e);
          if (ae >= rad + 128) continue;
          int32_t cov = ae <= rad - 128 ? 256 : rad + 128 - ae;
          if (t < 0) cov = cov * (200 + t) / 200;
          const int32_t o = (y * W + x) * 3;
          if (pass == 0) {
            shade(o, 256 - ((cov * 110) >> 8));
            continue;
          }
          int32_t r, g, b;
          if (t < 100) r = 70, g = 120, b = 200;
          else if (t < 700) r = 232, g = 230, b = 220;
          else if (t < 92 * 256) r = 214, g = 176, b = 112;
          else if (t < 118 * 256) r = 30, g = 26, b = 24;
          else r = 80, g = 30, b = 22;
          int32_t sh = 256 - iabs(e + (rad >> 1)) * 140 / (rad + 1);
          if (sh < 48) sh = 48;
          const int32_t lv = (LM[y * W + x] * 3 + 256) >> 2;
          r = (((r * sh) >> 8) * lv) >> 8;
          g = (((g * sh) >> 8) * lv) >> 8;
          b = (((b * sh) >> 8) * lv) >> 8;
          FB[o] = (uint8_t)(FB[o] + (((r - FB[o]) * cov) >> 8));
          FB[o + 1] = (uint8_t)(FB[o + 1] + (((g - FB[o + 1]) * cov) >> 8));
          FB[o + 2] = (uint8_t)(FB[o + 2] + (((b - FB[o + 2]) * cov) >> 8));
        }
      }
    }
  }
  for (int32_t p = 0; p < N; p++) {
    const int32_t o = p * 3;
    PFCanvas::setPixel(p & 63, p >> 6, FB[o], FB[o + 1], FB[o + 2]);
  }
  PFCanvas::present();
}
void setup() { tables(); }
}  // namespace OpenTable
