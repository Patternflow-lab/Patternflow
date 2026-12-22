// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Salmon Leap
// Author:  patternflow-lab
// Lineage: the salmon's leap at a fall; original, pattern round 636
// Twin:    incoming/pattern-study/patterns/salmon-leap.js (the JavaScript is the source of truth)
// Round:   636
//
// The device's copy of Salmon Leap, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer. setup() builds a Bhaskara sine, an arctangent
// read off it and how long falling water takes to drop each row, and takes
// about 70 KB from the heap in one piece: the wet rock, the frame, the foam
// over each LED and three 64 by 64 textures. The first update() lays the
// rock, the lips and the noise from the seed, using the frame as scratch, and
// runs 360 ticks before the panel opens. A tick works out how thick each fall
// is at each column, moves 160 drops of spray and at most 44 fish. A frame
// lays every LED once, rock, falling water or pool, then draws each fish over
// a square a little wider than it is long and each drop of spray on four
// LEDs. No libm call runs after setup().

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

namespace SalmonLeap {
const char* NAME = "Salmon Leap";
const char* const KNOB_LABELS[4] = {"Falls", "Run", "Spate", "Tint"};

constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = 64, H = 128, N = W * H;
constexpr int32_t TICK = 16667;  // 60 ticks a second
constexpr int32_t PRE = 360;     // ticks run before the panel opens
constexpr int32_t NF = 48;       // fish slots
constexpr int32_t NS = 160;      // spray slots
constexpr int32_t SKY = 6;       // rows of forest and sky over the top pool
constexpr int32_t L0 = 13;       // the top fall's lip
constexpr int32_t GF = 8;        // a fish's gravity, Q8 LEDs a tick a tick
constexpr int32_t GW = 10;       // falling water's, Q8

// the fish's half thickness along its length, tail (0) to snout (31), Q8 LEDs for a fish of
// eleven, how far the tail swings at each point, of 256, and a spawning male's hump
static const int16_t PRO[32] = {300, 330, 250, 150, 110, 120, 170, 220, 260, 300, 330, 355, 375, 390, 400, 405,
                                405, 400, 392, 380, 366, 350, 330, 310, 288, 265, 240, 214, 186, 156, 120, 80};
static const int16_t SW[32] = {256, 240, 222, 204, 186, 168, 150, 132, 114, 98, 84, 70, 58, 48, 40, 32,
                               26, 20, 16, 12, 10, 8, 6, 6, 6, 6, 8, 10, 12, 14, 16, 18};
static const int16_t HUMP[32] = {0, 0, 0, 0, 0, 0, 0, 20, 50, 90, 130, 165, 190, 205, 210, 205,
                                 190, 168, 140, 110, 80, 52, 28, 10, 0, 0, 0, 0, 0, 0, 0, 0};
// the fish's colours, back, flank, belly, head: fresh silver, then spawning red
static const int16_t CS[4][3] = {{52, 78, 104}, {176, 190, 200}, {214, 220, 224}, {70, 92, 112}};
static const int16_t CR[4][3] = {{96, 18, 20}, {196, 34, 30}, {170, 60, 48}, {58, 86, 50}};
static const int32_t DA[3] = {5, 9, 12}, DB[3] = {5, 20, 50}, FLOWA[3] = {170, 390, 700};
// the season's colours, early, in the middle and late: the pool at its top and its bottom, the
// falling water, the woods along the sky
static const int16_t SEA[3][12] = {
    {18, 92, 108, 4, 52, 84, 214, 240, 252, 14, 34, 28},
    {22, 86, 84, 6, 54, 68, 222, 240, 246, 14, 34, 24},
    {86, 70, 30, 46, 34, 12, 244, 236, 204, 96, 72, 16},
};

float fallsK = 0.0f, runK = 2.0f, spateK = 0.0f, tintK = 0.06f;  // where the Lab opens them

static int16_t SIN[4096];
static int16_t AT[257];
static int32_t TAU[H];
static int32_t RC[64];  // 65536 over each reach of the boil under a fall
static bool tablesBuilt = false;

static uint8_t* ROCK = nullptr;  // the wet rock
static uint8_t* FB3 = nullptr;   // the frame
static uint8_t* FM = nullptr;    // how much foam covers each LED this frame
static uint8_t* NZ = nullptr;    // a noise tile
static uint8_t* SM = nullptr;    // and the same smoothed, for foam and churn
static uint8_t* STR = nullptr;   // the streak texture, along the time the water left the lip

// the river
static int32_t LP[3], PB[3], PT[4], PE[4];
static uint8_t RK[H], RI[H];
static int32_t NT[3 * W], TH[3 * W], FBL[3 * W], RH[3 * W];
static uint8_t BH[3 * W];
static int32_t CO[W], TREE[W], WALL[H * 2], CX[W], CY[H];
static int32_t flow = 400, pul = 0, pgo = 0, ptm = 3600, cloud = 0, ctm = 2400, cgo = 0;
// the fish
static uint8_t FO[NF], FS[NF], FL[NF];
static int32_t FX[NF], FY[NF], VX[NF], VY[NF], TX[NF], TY[NF], FT[NF], FN[NF], FD[NF], FP[NF], FA[NF], FR[NF],
    FG[NF], FW[NF], FF[NF];
static int32_t nact = 0, spt = 0;
static int32_t PC[4];  // fish resting in each pool this tick
static int32_t SC[12];          // this frame's season colours
static int32_t LIT[257];        // and its light, for each product of the two ripples
static int32_t FV[257 * 3];     // and the foam's colour in that light
// the spray
static uint8_t SO[NS];
static int32_t SX[NS], SY[NS], SVX[NS], SVY[NS], SL[NS];
static int32_t scur = 0;

static int32_t init = 0, acc = 0;
static uint32_t tk = 0, rs = 1;
static int32_t k1 = 0, k2 = 512, k3 = 0, k4 = 15, kg = -9999;

// how many fish are in the river at each Run: none, sixteen at 2, forty-eight at 4
static inline int32_t runSize(int32_t k) { return k <= 512 ? (k * 16) >> 9 : 16 + (((k - 512) * 32) >> 9); }

static int32_t knob256(float v, int32_t lo, int32_t hi) {
  const int32_t k = PFMath::ifloor(v * 256.0f);
  return k < lo ? lo : k > hi ? hi : k;
}
// a knob across three anchors at -1, 0 and 1 (v is Q8, -256..256)
static inline int32_t at3(const int32_t* A, int32_t v) {
  return v < 0 ? A[0] + (A[1] - A[0]) * (v + 256) / 256 : A[1] + (A[2] - A[1]) * v / 256;
}
static inline int32_t iabs(int32_t v) { return v < 0 ? -v : v; }
static inline int32_t cl8(int32_t v) { return v < 0 ? 0 : v > 255 ? 255 : v; }
static inline int32_t sn(uint32_t a) { return SIN[a & 4095]; }
static inline int32_t cs(uint32_t a) { return SIN[(a + 1024) & 4095]; }
// a sum the JavaScript lets run past 32 bits before it masks it: only the low bits matter
static inline uint32_t U(int32_t v) { return (uint32_t)v; }

static int32_t isqrt(int32_t n) {
  if (n <= 0) return 0;
  int32_t r = 0, b = 1 << 30;
  while (b > n) b >>= 2;
  while (b) {
    if (n >= r + b) {
      n -= r + b;
      r = (r >> 1) + b;
    } else
      r >>= 1;
    b >>= 2;
  }
  return r;
}

static int32_t iatan2(int32_t y, int32_t x) {
  const int32_t ax = iabs(x), ay = iabs(y);
  if (ax == 0 && ay == 0) return 0;
  int32_t a = ax >= ay ? AT[ay * 256 / ax] : 1024 - AT[ax * 256 / ay];
  if (x < 0) a = 2048 - a;
  if (y < 0) a = 4096 - a;
  return a & 4095;
}

static void tables() {
  if (tablesBuilt) return;
  if (!ROCK) {
    uint8_t* m = (uint8_t*)PFMem::alloc((size_t)N * 7 + 64 * 64 * 3);
    if (!m) return;
    ROCK = m;
    FB3 = ROCK + N * 3;
    FM = FB3 + N * 3;
    NZ = FM + N;
    SM = NZ + 64 * 64;
    STR = SM + 64 * 64;
  }
  // Bhaskara's sine, 4096 to the turn, Q14
  for (int32_t a = 0; a < 4096; a++) {
    const int32_t p = a & 2047, q = p * (2048 - p);
    const int32_t v = (int32_t)((int64_t)16 * q * 16384 / (20971520 - 4 * q));
    SIN[a] = (int16_t)(a < 2048 ? v : -v);
  }
  // the angle, of 4096, whose tangent is r/256, for r up to 256, found on the sine above
  for (int32_t r = 0, a = 0; r <= 256; r++) {
    while (a < 512 && sn(a) * 256 < r * cs(a)) a++;
    AT[r] = (int16_t)a;
  }
  // how long falling water takes to drop u rows from a lip, in sixteenths of a tick
  for (int32_t u = 0; u < H; u++) {
    const int32_t v0 = 85, d = v0 * v0 + 2 * GW * 256 * u;
    TAU[u] = (isqrt(d) - v0) * 16 / GW;
  }
  RC[0] = 0;
  for (int32_t r = 1; r < 64; r++) RC[r] = 65536 / r;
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

// everything drawn that does not move: the rock, the lips' notches, the forest, the textures
static void build() {
  for (int32_t i = 0; i < 64 * 64; i++) NZ[i] = (uint8_t)(rnd() >> 24);
  // smooth it: two box blurs five wide, wrapping, then stretched back to 0..255; the frame is
  // the scratch for it
  int16_t* A = (int16_t*)FB3;
  int16_t* B = A + 64 * 64;
  for (int32_t i = 0; i < 64 * 64; i++) A[i] = NZ[i];
  for (int32_t pass = 0; pass < 2; pass++) {
    for (int32_t y = 0; y < 64; y++)
      for (int32_t x = 0; x < 64; x++) {
        int32_t a = 0;
        for (int32_t d = -2; d <= 2; d++) a += A[(y << 6) | ((x + d) & 63)];
        B[(y << 6) | x] = (int16_t)a;
      }
    for (int32_t y = 0; y < 64; y++)
      for (int32_t x = 0; x < 64; x++) {
        int32_t a = 0;
        for (int32_t d = -2; d <= 2; d++) a += B[(((y + d) & 63) << 6) | x];
        A[(y << 6) | x] = (int16_t)(a / 25);
      }
  }
  int32_t mn = 255, mx = 0;
  for (int32_t i = 0; i < 64 * 64; i++) {
    if (A[i] < mn) mn = A[i];
    if (A[i] > mx) mx = A[i];
  }
  for (int32_t i = 0; i < 64 * 64; i++) SM[i] = (uint8_t)((A[i] - mn) * 255 / (mx - mn + 1));
  // the streaks: each column a run of brighter and darker water, smoothed along the fall
  for (int32_t x = 0; x < W; x++) {
    CO[x] = rndi(1024);
    int32_t v = 128;
    for (int32_t j = 0; j < 64; j++) {
      v += rndi(121) - 60;
      v = v < 20 ? 20 : v > 255 ? 255 : v;
      STR[x * 64 + j] = (uint8_t)v;
    }
  }
  // the lips: a V into the lowest notch, with bumps and second notches
  for (int32_t i = 0; i < 3; i++) {
    const int32_t c = i == 1 ? 34 + rndi(14) : 14 + rndi(14);
    const int32_t b1 = 6 + rndi(52);
    const int32_t b2 = 6 + rndi(52);
    const int32_t a1 = rndi(260) - 120;
    const int32_t a2 = rndi(200) - 140;
    for (int32_t x = 0; x < W; x++) {
      const int32_t d = iabs(x - c);
      int32_t v = 150 + d * 21;
      const int32_t e1 = 7 - iabs(x - b1), e2 = 6 - iabs(x - b2);
      if (e1 > 0) v += a1 * e1 * e1 / 49;
      if (e2 > 0) v += a2 * e2 * e2 / 36;
      if (v < 120) v = 120;
      NT[i * W + x] = v;
    }
  }
  // boulders fallen at the foot of each fall
  for (int32_t i = 0; i < 3; i++) {
    int32_t h = 0;
    for (int32_t x = 0; x < W; x++) {
      h += rndi(3) - 1;
      h = h < -2 ? -2 : h > 3 ? 3 : h;
      BH[i * W + x] = (uint8_t)(h > 0 ? h : 0);
    }
  }
  // the gorge walls, wandering a little row by row
  int32_t wl = 3, wr = 3;
  for (int32_t y = 0; y < H; y++) {
    wl += rndi(3) - 1;
    wr += rndi(3) - 1;
    wl = wl < 1 ? 1 : wl > 5 ? 5 : wl;
    wr = wr < 1 ? 1 : wr > 5 ? 5 : wr;
    WALL[y * 2] = wl;
    WALL[y * 2 + 1] = W - 1 - wr;
  }
  // the forest's edge: a run of spruce tips
  for (int32_t x = 0; x < W; x++) TREE[x] = 2 + rndi(2);
  for (int32_t k = 0; k < 9; k++) {
    const int32_t t = rndi(W);
    const int32_t h = 1 + rndi(3);
    for (int32_t x = t - 2; x <= t + 2; x++)
      if (x >= 0 && x < W) {
        const int32_t v = 3 - h + iabs(x - t);
        if (v < TREE[x]) TREE[x] = v;
      }
  }
  // wet slate in beds, lighter and darker in patches drawn out along the beds, with moss in
  // places and the joints between the beds darker; the frame is the scratch again
  uint8_t* mo = FB3;
  for (int32_t i = 0; i < 16 * 32; i++) mo[i] = (uint8_t)rndi(256);
  const int32_t bo = rndi(64);
  for (int32_t y = 0; y < H; y++)
    for (int32_t x = 0; x < W; x++) {
      const int32_t gx = x >> 2, gy = y >> 2, fx = x & 3, fy = y & 3;
      const int32_t g1 = gx + 1 > 15 ? 15 : gx + 1, h1 = gy + 1 > 31 ? 31 : gy + 1;
      const int32_t m0 = mo[gy * 16 + gx] * (4 - fx) + mo[gy * 16 + g1] * fx;
      const int32_t m1 = mo[h1 * 16 + gx] * (4 - fx) + mo[h1 * 16 + g1] * fx;
      const int32_t m = (m0 * (4 - fy) + m1 * fy) >> 4;
      const int32_t n = (SM[((y & 63) << 6) | ((x >> 1) & 63)] * 3 + SM[(((y + 29) & 63) << 6) | ((x + bo) & 63)]) >> 4;
      const int32_t moss = m > 150 ? (m - 150) * 2 : 0;
      int32_t r = 66 + (n >> 1), g = 69 + (n >> 1), b = 63 + (n >> 2);
      r -= moss >> 2;
      g += moss >> 3;
      b -= moss >> 2;
      // a joint between two beds every nine rows, wandering a row or two
      if ((y + (SM[(x + bo) & 63] >> 6) + 900) % 9 == 0) {
        r = (r * 150) >> 8;
        g = (g * 150) >> 8;
        b = (b * 150) >> 8;
      }
      const int32_t o = (y * W + x) * 3;
      ROCK[o] = (uint8_t)cl8(r);
      ROCK[o + 1] = (uint8_t)cl8(g);
      ROCK[o + 2] = (uint8_t)cl8(b);
    }
}

// the steps for this Falls: the middle fall grows, the pools give it room
static void lay() {
  const int32_t d0 = at3(DA, k1), d1 = at3(DB, k1), d2 = d0;
  const int32_t qb = 18;
  const int32_t q0 = (H - L0 - qb - d0 - d1 - d2) / 2;
  LP[0] = L0;
  PB[0] = L0 + d0;
  LP[1] = PB[0] + q0;
  PB[1] = LP[1] + d1;
  LP[2] = PB[1] + (H - L0 - qb - d0 - d1 - d2 - q0);
  PB[2] = LP[2] + d2;
  PT[0] = SKY;
  PE[0] = L0;
  for (int32_t i = 0; i < 3; i++) {
    PT[i + 1] = PB[i];
    PE[i + 1] = i < 2 ? LP[i + 1] : H;
  }
  for (int32_t y = 0; y < H; y++) {
    if (y < SKY) {
      RK[y] = 0;
      RI[y] = 0;
      continue;
    }
    int32_t k = 1, ix = 0;
    for (int32_t i = 0; i < 3; i++) {
      if (y >= LP[i] && y < PB[i]) {
        k = 2;
        ix = i;
      }
    }
    if (k == 1)
      for (int32_t i = 0; i < 4; i++)
        if (y >= PT[i] && y < PE[i]) ix = i;
    RK[y] = (uint8_t)k;
    RI[y] = (uint8_t)ix;
  }
}

static void spray(int32_t x, int32_t y, int32_t vx, int32_t vy, int32_t life) {
  for (int32_t n = 0; n < 8; n++) {
    const int32_t i = scur;
    scur = scur + 1 >= NS ? 0 : scur + 1;
    if (SO[i]) continue;
    SO[i] = 1;
    SX[i] = x;
    SY[i] = y;
    SVX[i] = vx;
    SVY[i] = vy;
    SL[i] = life;
    return;
  }
}
static void splash(int32_t x, int32_t y, int32_t n, int32_t up) {
  for (int32_t k = 0; k < n; k++) {
    const int32_t px = x + (rndi(512) - 256);
    const int32_t vx = rndi(160) - 80;
    const int32_t vy = -(up >> 2) - rndi(up);
    const int32_t life = 20 + rndi(30);
    spray(px, y, vx, vy, life);
  }
}

// a column of a fall where the water is at least so thick, and under a tall fall where it is
// thin enough to swim, or -1
static int32_t pickColumn(int32_t i, int32_t least, int32_t most) {
  int32_t any = -1;
  for (int32_t t = 0; t < 12; t++) {
    const int32_t x = 4 + rndi(W - 8), th = TH[i * W + x];
    int32_t near = 0;
    for (int32_t g = 0; g < NF; g++)
      if (FO[g] && FS[g] == 1 && FL[g] == i + 1 && iabs((TX[g] >> 8) - x) < 5) near = 1;
    if (near) continue;
    if (th >= least) {
      if (th <= most) return x;
      any = x;
    }
  }
  return any;
}

static void cruise(int32_t f, int32_t l, int32_t t) {
  FS[f] = 0;
  FL[f] = (uint8_t)l;
  FT[f] = t;
  TX[f] = (8 + rndi(W - 16)) << 8;
  const int32_t top = PT[l], bot = PE[l];
  const int32_t span = bot - top - 4;
  TY[f] = (top + 2 + (span > 0 ? rndi(span) : 0)) << 8;
}

static void spawn(int32_t f) {
  FO[f] = 1;
  FS[f] = 5;
  FL[f] = 3;
  FX[f] = (8 + rndi(W - 16)) << 8;
  FY[f] = (H + 6) << 8;
  VX[f] = 0;
  VY[f] = -60 - rndi(40);
  FN[f] = 12 + rndi(6);
  FD[f] = rndi(2) ? 1 : -1;
  FP[f] = rndi(4096);
  FA[f] = 3072;
  FR[f] = rndi(129) - 64;
  FG[f] = 160 + rndi(96);
  FT[f] = 0;
  FF[f] = 0;
}

static inline void fpAdd(int32_t f, int32_t v) { FP[f] = (int32_t)(U(FP[f]) + U(v)); }

static void tickFish(int32_t f) {
  const int32_t st = FS[f], l = FL[f];
  int32_t x = FX[f], y = FY[f], vx = VX[f], vy = VY[f];
  if (st == 5) {
    // coming up into the bottom pool from below the panel
    y += vy;
    FA[f] = 3072;
    fpAdd(f, 300);
    if (y < (H - 8) << 8) cruise(f, 3, 60 + rndi(240));
  } else if (st == 0 || st == 1) {
    const int32_t top = PT[l] << 8, bot = (PE[l] - 1) << 8;
    int32_t tx = TX[f], ty = TY[f];
    if (st == 1) {
      // nose up under the fall, into the standing wave, at one of four depths
      ty = (PB[l - 1] + 2 + (f & 3) * 3) << 8;
      // a place it can get to: the wall a row either side of that depth
      const int32_t wy = (ty >> 8) < 1 ? 1 : (ty >> 8) > H - 2 ? H - 2 : (ty >> 8);
      int32_t lo = WALL[wy * 2 - 2], hi = WALL[wy * 2 - 1];
      for (int32_t r = wy; r <= wy + 1; r++) {
        if (WALL[r * 2] > lo) lo = WALL[r * 2];
        if (WALL[r * 2 + 1] < hi) hi = WALL[r * 2 + 1];
      }
      if (tx < (lo + 4) << 8) tx = (lo + 4) << 8;
      if (tx > (hi - 4) << 8) tx = (hi - 4) << 8;
    }
    const int32_t dx = tx - x, dy = ty - y;
    const int32_t amax = st == 1 ? 24 : 10, vmax = st == 1 ? 110 : 60;
    vx += dx > 0 ? amax : -amax;
    if (iabs(dx) < 512) vx = (vx * 200) >> 8;
    vx = vx > vmax ? vmax : vx < -vmax ? -vmax : vx;
    vy = dy / 24;
    vy = vy > 40 ? 40 : vy < -40 ? -40 : vy;
    x += vx;
    y += vy;
    if (st == 0) {
      // keep a body's depth from the nearest fish alongside in the pool, and go on to another
      // depth so as not to come straight back
      for (int32_t g = 0; g < NF; g++) {
        if (g == f || !FO[g] || FL[g] != l || FS[g] > 1) continue;
        const int32_t ey = FY[g] - y;
        if (iabs(FX[g] - x) < 4096 && iabs(ey) < 1280) {
          y += ey > 0 ? -16 : 16;
          int32_t t = y + (ey > 0 ? -1536 : 1536);
          if (t < (PT[l] + 2) << 8) t = (PT[l] + 2) << 8;
          if (t > (PE[l] - 2) << 8) t = (PE[l] - 2) << 8;
          TY[f] = t;
          break;
        }
      }
    }
    if (y < top + 256) y = top + 256;
    if (y > bot) y = bot;
    if (x < (WALL[(y >> 8) * 2] + 4) << 8) x = (WALL[(y >> 8) * 2] + 4) << 8;
    if (x > (WALL[(y >> 8) * 2 + 1] - 4) << 8) x = (WALL[(y >> 8) * 2 + 1] - 4) << 8;
    if (vx > 6)
      FD[f] = 1;
    else if (vx < -6)
      FD[f] = -1;
    fpAdd(f, 90 + iabs(vx) * 3);
    FT[f]--;
    if (st == 0) {
      // swim level, a little nose up or down with the depth change
      const int32_t want = FD[f] > 0 ? 0 : 2048;
      const int32_t tilt = vy * 3 * FD[f];
      FA[f] = (want + tilt) & 4095;
      if (iabs(dx) < 768 && FT[f] > 0) {
        TX[f] = (8 + rndi(W - 16)) << 8;
        TY[f] = (PT[l] + 2 + rndi(PE[l] - PT[l] - 3)) << 8;
      }
      if (FT[f] <= 0) {
        // tired out in a crowded pool, it lets the river take it, tail first, over the next lip
        int32_t down = -1;
        if (l > 0 && FF[f] >= 2 && PC[l] > 12) down = l == 3 ? 8 + rndi(W - 16) : pickColumn(l, 40, 255);
        if (l == 0) {
          FO[f] = 0;
          nact--;
        } else if (down >= 0) {
          FS[f] = 6;
          TX[f] = down << 8;
          VY[f] = 0;
          return;
        } else {
          const int32_t c = pickColumn(l - 1, 24, PB[l - 1] - LP[l - 1] > 28 ? 110 : 255);
          if (c >= 0) {
            FS[f] = 1;
            TX[f] = c << 8;
            FT[f] = 40 + rndi(90);
          } else
            FT[f] = 60 + rndi(120);
        }
      }
    } else {
      // turn head up while waiting, then jump
      const int32_t d = (3072 - FA[f]) & 4095;
      FA[f] = (FA[f] + (d < 2048 ? d / 10 : -((4096 - d) / 10))) & 4095;
      if (FT[f] <= 0 && (iabs(dx) < 512 || FT[f] < -90)) {
        const int32_t i = l - 1;
        const int32_t tc = TH[i * W + (x >> 8)];
        if (tc < 8)
          cruise(f, l, 30 + rndi(100));
        else {
          // a fish jumps as high as it can on the day, half to all of its best, and not much
          // higher than a low step needs
          const int32_t need = (PB[i] - LP[i] + 3) << 8;
          const int32_t cap = FG[f] * 30;  // its best, Q8 LEDs
          int32_t h = (cap * (128 + rndi(129))) >> 8;
          const int32_t over = (need * (300 + rndi(120))) >> 8;
          if (h > over) h = over;
          vy = -isqrt(2 * GF * h);
          vx = rndi(41) - 20;
          FS[f] = 2;
          FW[f] = 0;
          splash(x, y, 8, 220);
        }
      }
    }
  } else if (st == 2 || st == 4) {
    // in the air, or thrown back down the sheet
    const int32_t i = l - 1;
    vy += GF;
    x += vx;
    y += vy;
    if (st == 2) {
      FA[f] = iatan2(vy, vx);
      fpAdd(f, 260);
      const int32_t lip = LP[i] << 8;
      const int32_t col = x >> 8 < 0 ? 0 : x >> 8 > W - 1 ? W - 1 : x >> 8;
      const int32_t th = TH[i * W + col];
      if (vy < 0 && y < lip + (FN[f] << 6)) {
        // over the lip
        FY[f] = lip - 256;
        FX[f] = x;
        VX[f] = 0;
        VY[f] = 0;
        splash(x, lip, 6, 160);
        FF[f] = 0;
        cruise(f, i, i ? 120 + rndi(400) : 50 + rndi(60));
        FY[f] = (PE[i] - 2) << 8;
        return;
      }
      if (vy >= 0 && th > 24) {
        // at the top of the jump: can it swim the rest?
        const int32_t left = (y - lip) >> 8;
        const int32_t reach = (((FG[f] - 110) * (300 - th)) >> 10) + 6;
        if (left <= reach) {
          FS[f] = 3;
          FW[f] = 104 + (FG[f] >> 2);
          vy = 0;
        } else
          FS[f] = 4;
      }
    } else {
      // thrown back: tumble
      FA[f] = (FA[f] + 140) & 4095;
      fpAdd(f, 120);
    }
    if (y >= (PB[i] + 1) << 8 && vy > 0) {
      splash(x, y, 10, 260);
      FX[f] = x;
      FY[f] = y;
      // missed: rest, longer for every miss
      FF[f] = FF[f] < 8 ? FF[f] + 1 : 8;
      cruise(f, l, 150 + rndi(400) + FF[f] * 150);
      TY[f] = y + 512;
      return;
    }
  } else if (st == 6) {
    // carried down the pool, head into the current and the tail slack
    vx += TX[f] > x ? 6 : -6;
    vx = vx > 40 ? 40 : vx < -40 ? -40 : vx;
    vy = vy < 36 ? vy + 1 : 36;
    x += vx;
    y += vy;
    FA[f] = (3072 + (sn(U(FP[f])) >> 9)) & 4095;
    fpAdd(f, 70);
    const int32_t wy = (y >> 8) > H - 1 ? H - 1 : (y >> 8);
    if (x < (WALL[wy * 2] + 4) << 8) x = (WALL[wy * 2] + 4) << 8;
    if (x > (WALL[wy * 2 + 1] - 4) << 8) x = (WALL[wy * 2 + 1] - 4) << 8;
    if (l == 3) {
      if (y > (H + 8) << 8) {
        FO[f] = 0;
        nact--;
        return;
      }
    } else if (y >= (LP[l] - 1) << 8) {
      // over the lip and down the next fall, the way a missed leap comes down
      FS[f] = 4;
      FL[f] = (uint8_t)(l + 1);
      y = LP[l] << 8;
      vy = 20;
      vx = rndi(21) - 10;
    }
  } else if (st == 3) {
    // swimming up through the falling water, tail going hard
    const int32_t i = l - 1;
    const int32_t col = x >> 8 < 0 ? 0 : x >> 8 > W - 1 ? W - 1 : x >> 8;
    const int32_t th = TH[i * W + col];
    const int32_t push = 20 + ((th * 90) >> 8);
    FW[f] -= 1;
    vy = push - FW[f];
    vy = vy > 80 ? 80 : vy;
    y += vy;
    FA[f] = 3072 + (sn(U(FP[f])) >> 8);
    fpAdd(f, 420);
    if (rndi(4) == 0) {
      const int32_t px = x + rndi(1024) - 512;
      const int32_t svx = rndi(120) - 60;
      const int32_t svy = -40 - rndi(60);
      spray(px, y - (FN[f] << 7), svx, svy, 18);
    }
    if (y < (LP[i] << 8) + (FN[f] << 6)) {
      splash(x, LP[i] << 8, 6, 160);
      FX[f] = x;
      FF[f] = 0;
      cruise(f, i, i ? 120 + rndi(400) : 50 + rndi(60));
      FY[f] = (PE[i] - 2) << 8;
      VX[f] = 0;
      VY[f] = 0;
      return;
    }
    if (vy > 30 || th < 6) FS[f] = 4;
  }
  FX[f] = x;
  FY[f] = y;
  VX[f] = vx;
  VY[f] = vy;
}

static void tick() {
  // the river rises after rain upstream and falls away again
  if (--ptm <= 0) {
    pgo = pgo ? 0 : 120 + rndi(240);
    ptm = pgo ? 900 + rndi(1500) : 4000 + rndi(9000);
  }
  pul += pgo > pul ? (pgo - pul + 255) >> 8 : -((pul - pgo + 511) >> 9);
  flow = at3(FLOWA, k3) + pul;
  // a cloud over the sun now and then
  if (--ctm <= 0) {
    cgo = cgo ? 0 : 1;
    ctm = cgo ? 600 + rndi(1800) : 2400 + rndi(6000);
  }
  cloud += cgo ? (cloud < 160 ? 1 : 0) : cloud > 0 ? -1 : 0;
  // how thick each fall is at each column, and blurred
  for (int32_t i = 0; i < 3; i++) {
    for (int32_t x = 0; x < W; x++) {
      const int32_t wob = (sn(U(x * 97) + tk * 23u + U(i * 1300)) + sn(U(x * 61) - tk * 17u)) >> 10;
      const int32_t v = (flow - NT[i * W + x] + wob) * 2;
      TH[i * W + x] = v < 0 ? 0 : v > 255 ? 255 : v;
    }
    for (int32_t x = 0; x < W; x++) {
      int32_t a = 0;
      for (int32_t d = -3; d <= 3; d++) {
        const int32_t q = x + d < 0 ? 0 : x + d > W - 1 ? W - 1 : x + d;
        a += TH[i * W + q];
      }
      FBL[i * W + x] = a / 7;
      const int32_t e = NT[i * W + x] - flow;
      RH[i * W + x] = e <= 0 ? 0 : e >= 240 ? 7 : 1 + e / 40;
    }
  }
  // spray off the foot of each fall
  for (int32_t i = 0; i < 3; i++) {
    const int32_t x = 3 + rndi(W - 6), th = TH[i * W + x];
    if (th > 0 && rndi(256) < th) {
      const int32_t px = (x << 8) + rndi(256);
      const int32_t vx = rndi(100) - 50;
      const int32_t vy = -60 - rndi(90 + (th >> 1));
      const int32_t life = 16 + rndi(24);
      spray(px, (PB[i] - 1) << 8, vx, vy, life);
    }
  }
  for (int32_t i = 0; i < NS; i++) {
    if (!SO[i]) continue;
    SVY[i] += 5;
    SX[i] += SVX[i];
    SY[i] += SVY[i];
    if (--SL[i] <= 0 || SY[i] >= H << 8) SO[i] = 0;
  }
  // the run: keep it at its size, a fish at a time
  const int32_t want = runSize(k2);
  if (spt > 0) spt--;
  if (nact < want && spt == 0) {
    for (int32_t f = 0; f < NF; f++)
      if (!FO[f]) {
        spawn(f);
        nact++;
        break;
      }
    spt = 20 + rndi(50);
  }
  if (nact > want) {
    // the extra ones drop back out of the bottom pool
    for (int32_t f = NF - 1; f >= 0; f--)
      if (FO[f] && FL[f] == 3 && FS[f] == 0) {
        FO[f] = 0;
        nact--;
        break;
      }
  }
  // how full each pool is
  for (int32_t l = 0; l < 4; l++) PC[l] = 0;
  for (int32_t f = 0; f < NF; f++)
    if (FO[f] && FS[f] <= 1) PC[FL[f]]++;
  for (int32_t f = 0; f < NF; f++)
    if (FO[f]) tickFish(f);
  tk++;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &fallsK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &runK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &spateK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &tintK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!tablesBuilt || !ROCK) return;
  k1 = knob256(fallsK, -256, 256);
  k2 = knob256(runK, 0, 1024);
  k3 = knob256(spateK, -256, 256);
  k4 = knob256(tintK, -256, 256);
  if (k1 != kg) {
    kg = k1;
    lay();
  }
  if (!init) {
    rs = rnd32() | 1u;
    rs ^= rnd32() & 0xffff0000u;
    if (rs == 0) rs = 1;
    build();
    ptm = 1800 + rndi(3600);
    ctm = 1200 + rndi(3000);
    // a run already in the river: fish in every pool
    const int32_t want = runSize(k2);
    for (int32_t f = 0; f < want && f < NF; f++) {
      spawn(f);
      nact++;
      const int32_t l = 1 + rndi(3);
      FY[f] = (PT[l] + 2) << 8;
      cruise(f, l, 30 + rndi(400));
      FY[f] = TY[f];
      FX[f] = TX[f];
    }
    init = 1;
    for (int32_t t = 0; t < PRE; t++) tick();
  }
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  acc += us;
  while (acc >= TICK) {
    acc -= TICK;
    tick();
  }
}

static void add(int32_t x, int32_t y, int32_t r, int32_t g, int32_t b) {
  if (x < 0 || x >= W || y < 0 || y >= H) return;
  uint8_t* o = FB3 + (y * W + x) * 3;
  const int32_t R = o[0] + r, G = o[1] + g, B = o[2] + b;
  o[0] = (uint8_t)(R > 255 ? 255 : R);
  o[1] = (uint8_t)(G > 255 ? 255 : G);
  o[2] = (uint8_t)(B > 255 ? 255 : B);
}

// how much of a fish in a pool shows: less the deeper it is, and fading out as it goes on
// upstream from the top pool under the glassy water
static int32_t poolVis(int32_t f) {
  const int32_t l = FL[f];
  int32_t vis = 256 - ((FY[f] >> 8) - PT[l]) * 3;
  vis = vis < 208 ? 208 : vis > 256 ? 256 : vis;
  if (l == 0) {
    const int32_t fade = FT[f] * 4;
    if (fade < vis) vis = fade < 0 ? 0 : fade;
  }
  return vis;
}

// a fish's shadow on the bed of the pool, down and right of it: a soft ellipse
static void drawShadow(int32_t f) {
  uint8_t* const fb = FB3;
  const uint8_t* const fmb = FM;
  const int32_t len = FN[f];
  const int32_t X = FX[f] + 384, Y = FY[f] + 640;
  const int32_t L = len << 7, Hh = len * 400 / 11;
  const int32_t kx = (1 << 24) / L, ky = (1 << 24) / Hh;
  const int32_t ex = (L >> 8) + 1, ey = (Hh >> 8) + 1, cx = X >> 8, cy = Y >> 8;
  const int32_t str = (poolVis(f) * 5) >> 3;
  const int32_t xa = cx - ex < 0 ? 0 : cx - ex, xb = cx + ex > W - 1 ? W - 1 : cx + ex;
  for (int32_t y = cy - ey; y <= cy + ey; y++) {
    if (y < 0 || y >= H || RK[y] != 1) continue;
    const int32_t uy = (((y << 8) + 128 - Y) * ky) >> 16;
    const int32_t e0 = uy * uy;
    if (e0 >= 65536) continue;
    for (int32_t x = xa; x <= xb; x++) {
      const int32_t ux = (((x << 8) + 128 - X) * kx) >> 16;
      const int32_t e = ux * ux + e0;
      if (e >= 65536) continue;
      const int32_t p = y * W + x;
      uint8_t* o = fb + p * 3;
      const int32_t w = (((((65536 - e) >> 8) * str) >> 8) * (255 - fmb[p])) >> 8;
      o[0] = (uint8_t)(o[0] - ((o[0] * w) >> 8));
      o[1] = (uint8_t)(o[1] - ((o[1] * w) >> 8));
      o[2] = (uint8_t)(o[2] - ((o[2] * w) >> 8));
    }
  }
}

static void drawFish(int32_t f) {
  uint8_t* const fb = FB3;
  const uint8_t* const fmb = FM;
  const int32_t st = FS[f];
  const int32_t X = FX[f], Y = FY[f], len = FN[f];
  const int32_t half = len << 7;
  const int32_t a = FA[f], c = cs(a), sa = sn(a);
  const int32_t mir = st <= 1 && FD[f] < 0 ? -1 : 1;
  const int32_t inv = (32 << 16) / (half * 2);
  const int32_t rp0 = k4 + FR[f];
  const int32_t rp = rp0 < -256 ? 0 : rp0 > 256 ? 256 : (rp0 + 256) >> 1;  // 0 silver .. 256 red
  const int32_t hump = (rp * rp) >> 8;
  const int32_t wag = st == 3 ? 260 : st == 2 ? 170 : 120;
  const int32_t fp = FP[f];
  // how much of the fish shows: all of it in the air or a sheet, less the deeper it is in a pool
  const int32_t vis = st <= 1 || st >= 5 ? poolVis(f) : 256;
  const int32_t flash = st == 2 || st == 3 ? (sn(U(fp >> 1)) > 9000 ? ((256 - rp) * 140) >> 8 : 0)
                        : sn(U(fp >> 2)) > 15500   ? ((256 - rp) * 90) >> 8
                                                   : 0;
  // its colours, back, flank, belly and head, each also darkened for the tail, clamped as drawn
  int32_t cr[8][3];
  for (int32_t k = 0; k < 4; k++)
    for (int32_t j = 0; j < 3; j++) {
      int32_t v = CS[k][j] + (((CR[k][j] - CS[k][j]) * rp) >> 8);
      if (k == 1 && flash) v += flash;
      const int32_t dv = (v * 180) >> 8;
      cr[k * 2][j] = v > 255 ? 255 : v;
      cr[k * 2 + 1][j] = dv > 255 ? 255 : dv;
    }
  // its thickness under and over the middle line, and the tail's swing, along its length
  int32_t ht0[32], hu0[32], wo[32];
  int32_t mh = 0;
  for (int32_t i = 0; i < 32; i++) {
    ht0[i] = PRO[i] * len / 11;
    hu0[i] = ht0[i] + ((HUMP[i] * hump) >> 8);
    if (hu0[i] > mh) mh = hu0[i];
    wo[i] = (sn(U(fp) - U(i * 150)) * wag * SW[i]) >> 22;
  }
  const bool under = st <= 1 || st >= 5;
  // one LED of the fish, v across it and iu along it
  auto lay = [&](int32_t x, int32_t y, int32_t v, int32_t iu) {
      const int32_t ht = v < 0 ? hu0[iu] : ht0[iu];
      const int32_t av = iabs(v);
      const int32_t m = ht - av;
      if (m <= -64) return;
      int32_t cov = m >= 64 ? 256 : (m + 64) << 1;
      // the forked tail: a notch in the middle of the fin
      if (iu < 3 && av < 110) cov = cov * av / 110;
      int32_t k = 1;
      if (iu >= 26)
        k = 3;
      else if (v < -(ht >> 2))
        k = 0;
      else if (v > ht >> 1)
        k = 2;
      const int32_t* q = cr[k * 2 + (iu < 5 ? 1 : 0)];
      int32_t r = q[0], g = q[1], b = q[2];
      // the eye
      if (iu == 28 && v < 0 && v > -(ht >> 1) - 40) {
        r = 20;
        g = 20;
        b = 16;
      }
      const int32_t p = y * W + x;
      int32_t w = (cov * vis) >> 8;
      if (under) {
        // in a pool it goes behind the rock: the walls, a ledge out of the water, a boulder
        const int32_t fv = fmb[p];
        if (fv == 255) return;
        w = (w * (255 - (fv >> 2))) >> 8;
      }
      uint8_t* o = fb + p * 3;
      o[0] = (uint8_t)(o[0] + (((r - o[0]) * w) >> 8));
      o[1] = (uint8_t)(o[1] + (((g - o[1]) * w) >> 8));
      o[2] = (uint8_t)(o[2] + (((b - o[2]) * w) >> 8));
  };
  if (st == 0) {
    // cruising, it lies nearly level: a column at a time, and only the rows its body covers there
    const int32_t fd = FD[f];
    for (int32_t x = (X >> 8) - (len >> 1) - 1; x <= (X >> 8) + (len >> 1) + 1; x++) {
      if (x < 0 || x >= W) continue;
      const int32_t dx = (x << 8) + 128 - X;
      const int32_t u = dx * fd;
      if (u <= -half || u >= half) continue;
      const int32_t iu = ((u + half) * inv) >> 16;
      const int32_t vc = ((dx * sa * fd) >> 14) + wo[iu];
      const int32_t ya = ((Y - 128 + vc - hu0[iu] - 64) >> 8) + 1, yb = (Y - 129 + vc + ht0[iu] + 64) >> 8;
      for (int32_t y = ya; y <= yb; y++)
        if (y >= 0 && y < H) lay(x, y, (y << 8) + 128 - Y - vc, iu);
    }
    return;
  }
  // turned any way: the box it fits in, its length, its depth and the tail's swing
  const int32_t Ru = half + 256, Rv = mh + wag + 64, ac = iabs(c), as = iabs(sa);
  const int32_t ex = ((ac * Ru + as * Rv) >> 22) + 1, ey = ((as * Ru + ac * Rv) >> 22) + 1;
  const int32_t x0 = (X >> 8) - ex, x1 = (X >> 8) + ex, y0 = (Y >> 8) - ey, y1 = (Y >> 8) + ey;
  const int32_t xa = x0 < 0 ? 0 : x0, xb = x1 > W - 1 ? W - 1 : x1;
  for (int32_t y = y0; y <= y1; y++) {
    if (y < 0 || y >= H) continue;
    const int32_t dy = (y << 8) + 128 - Y;
    for (int32_t x = xa; x <= xb; x++) {
      const int32_t dx = (x << 8) + 128 - X;
      const int32_t u = (dx * c + dy * sa) >> 14;
      if (u <= -half || u >= half) continue;
      const int32_t iu = ((u + half) * inv) >> 16;
      lay(x, y, ((-dx * sa + dy * c) >> 14) * mir - wo[iu], iu);
    }
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!tablesBuilt || !ROCK || !init) {
    for (int32_t p = 0; p < N; p++) PFCanvas::setPixel(p & 63, p >> 6, 0, 0, 0);
    PFCanvas::present();
    return;
  }
  uint8_t* const fb = FB3;
  uint8_t* const fmb = FM;
  const uint8_t* const rock = ROCK;
  const uint8_t* const sm = SM;
  const uint8_t* const stx = STR;
  const int32_t t = (int32_t)tk;
  // sun through the trees: two slow ripples across and down, multiplied; a cloud flattens it
  for (int32_t x = 0; x < W; x++)
    CX[x] = 8192 + ((sn(U(x * 53) + U((int32_t)(tk * 7u) >> 2)) + sn(U(x * 29) - U((int32_t)(tk * 11u) >> 3) + 900u)) >> 2);
  for (int32_t y = 0; y < H; y++)
    CY[y] = 8192 + ((sn(U(y * 23) + U((int32_t)(tk * 5u) >> 2)) + sn(U(y * 41) - U((int32_t)(tk * 13u) >> 4) + 2100u)) >> 2);
  const int32_t t16 = (int32_t)(tk << 4);
  // the light for each product of the two ripples; under a cloud it all goes to one grey level
  for (int32_t q = 0; q <= 256; q++) {
    const int32_t li = 150 + ((q * 5) >> 3);
    LIT[q] = li + (((180 - li) * cloud) >> 8);
    const int32_t fv = (230 * LIT[q]) >> 8;
    FV[q * 3] = fv;
    FV[q * 3 + 1] = (fv * 250) >> 8;
    FV[q * 3 + 2] = (fv * 248) >> 8;
  }
  // the season
  for (int32_t k = 0; k < 12; k++)
    SC[k] = k4 < 0 ? SEA[1][k] + (SEA[0][k] - SEA[1][k]) * -k4 / 256 : SEA[1][k] + (SEA[2][k] - SEA[1][k]) * k4 / 256;
  const int32_t p0 = SC[0], p1 = SC[1], p2 = SC[2], p3 = SC[3], p4 = SC[4], p5 = SC[5];
  const int32_t w0 = SC[6], w1 = SC[7], w2 = SC[8], t0r = SC[9], t0g = SC[10], t0b = SC[11];
  const int32_t fl = flow, fl7 = flow >> 7;
  for (int32_t y = 0; y < H; y++) {
    const int32_t rk = RK[y], ri = RI[y];
    const int32_t wl = WALL[y * 2], wr = WALL[y * 2 + 1];
    const int32_t cy = CY[y];
    uint8_t* const orow = fb + y * W * 3;
    uint8_t* const frow = fmb + y * W;
    const uint8_t* const krow = rock + y * W * 3;
    if (rk == 0) {
      // sky and the forest's edge
      for (int32_t x = 0; x < W; x++) {
        const int32_t li = LIT[(CX[x] * cy) >> 20];
        int32_t r, g, b;
        if (y < TREE[x]) {
          r = 150 + y * 6;
          g = 176 + y * 4;
          b = 186;
        } else {
          r = t0r;
          g = t0g;
          b = t0b;
        }
        frow[x] = 0;
        uint8_t* o = orow + x * 3;
        o[0] = (uint8_t)cl8((r * li) >> 8);
        o[1] = (uint8_t)cl8((g * li) >> 8);
        o[2] = (uint8_t)cl8((b * li) >> 8);
      }
      continue;
    }
    if (rk == 2) {
      // a fall: the rock face behind, the falling water over it
      const int32_t u = y - LP[ri];
      const int32_t ru = (u << 8) / (PB[ri] - LP[ri]);
      // the face under the ledge is in its shadow at the top
      const int32_t sh = u < 3 ? 120 + u * 30 : 200;
      const uint32_t tph = U(t16) - U(TAU[u]);
      const int32_t md = PB[ri] - y;
      const int32_t* const th0 = TH + ri * W;
      const int32_t* const fb0 = FBL + ri * W;
      for (int32_t x = 0; x < W; x++) {
        const int32_t li = LIT[(CX[x] * cy) >> 20];
        const uint8_t* q = krow + x * 3;
        int32_t r, g, b;
        frow[x] = 0;
        if (x < wl || x > wr) {
          frow[x] = 255;
          r = (q[0] * li) >> 8;
          g = (q[1] * li) >> 8;
          b = (q[2] * li) >> 8;
        } else {
          const int32_t t0 = th0[x], tb = (fb0[x] * ru) >> 8;
          const int32_t th = t0 > tb ? t0 : tb;
          if (th > 0) {
            const uint32_t ph = (tph + U(CO[x])) >> 6;
            const int32_t sv = stx[x * 64 + (ph & 63)];
            int32_t wr2, wg, wb;
            if (u < 2) {
              // the glassy tongue over the lip
              wr2 = 70 + (sv >> 2);
              wg = 120 + (sv >> 2);
              wb = 112 + (sv >> 2);
              if (u == 0) {
                wr2 += 80;
                wg += 70;
                wb += 60;
              }
            } else {
              const int32_t wv = 120 + ((sv * 135) >> 8);
              wr2 = (wv * w0) >> 8;
              wg = (wv * w1) >> 8;
              wb = (wv * w2) >> 8;
            }
            wr2 = (wr2 * li) >> 8;
            wg = (wg * li) >> 8;
            wb = (wb * li) >> 8;
            if (th > 127) {
              // a full sheet: the rock behind it does not show
              r = wr2;
              g = wg;
              b = wb;
            } else {
              const int32_t op = th << 1;
              r = (((q[0] * li) >> 8) * sh) >> 8;
              g = (((q[1] * li) >> 8) * sh) >> 8;
              b = (((q[2] * li) >> 8) * sh) >> 8;
              r += ((wr2 - r) * op) >> 8;
              g += ((wg - g) * op) >> 8;
              b += ((wb - b) * op) >> 8;
            }
          } else {
            // the face under the ledge is in its shadow at the top
            r = (((q[0] * li) >> 8) * sh) >> 8;
            g = (((q[1] * li) >> 8) * sh) >> 8;
            b = (((q[2] * li) >> 8) * sh) >> 8;
          }
          // mist rising off the foot of the fall
          if (md < 8) {
            const int32_t mv = (fb0[x] * (8 - md)) >> 4;
            r += mv;
            g += mv;
            b += mv;
          }
        }
        uint8_t* o = orow + x * 3;
        o[0] = (uint8_t)cl8(r);
        o[1] = (uint8_t)cl8(g);
        o[2] = (uint8_t)cl8(b);
      }
      continue;
    }
    // a pool: green water, white where its fall lands, foam drifting down to the next lip
    const int32_t l = ri;
    const int32_t d = y - PT[l];
    const int32_t depth = PE[l] - PT[l];
    const int32_t fr = d * 256 / depth;
    int32_t pr = p0 + (((p3 - p0) * fr) >> 8);
    int32_t pg = p1 + (((p4 - p1) * fr) >> 8);
    int32_t pb = p2 + (((p5 - p2) * fr) >> 8);
    if (d < 2) {
      pr += 26;
      pg += 30;
      pb += 30;
    }
    if (d == depth - 1) {
      // the front lip, where the water bends over into the next fall
      pr += 30;
      pg += 40;
      pb += 40;
    }
    const int32_t rw = ((depth - d) << 8) / depth;
    const int32_t rr = ((((d << 3) - (t >> 1)) >> 3) & 63) << 6;
    const int32_t n1r = ((d * 3 + (t >> 1)) & 63) << 6;
    const int32_t n2r = l > 0 ? ((((d << 4) - t) >> 4) & 63) << 6 : ((((d << 3) + (t >> 2)) >> 3) & 63) << 6;
    const int32_t thr = 165 - ((fl - 390) >> 4) + ((fr * 70) >> 8);
    // the next ledge can stand at most seven rows out of the water, a boulder three
    const int32_t lip = l < 3 ? LP[l] : 0;
    const bool ledge = l < 3 && y >= lip - 7;
    const bool boulder = l > 0 && d < 3;
    const int32_t* const rh = RH + (l < 3 ? l : 0) * W;
    const uint8_t* const bh = BH + (l > 0 ? l - 1 : 0) * W;
    const int32_t* const thu = TH + (l > 0 ? l - 1 : 0) * W;
    const int32_t* const fbu = FBL + (l > 0 ? l - 1 : 0) * W;
    const int32_t x21 = l * 21;
    int32_t pe = -1, cr = 0, cg = 0, cb = 0, cfm = 0;
    for (int32_t x = 0; x < W; x++) {
      const int32_t li = LIT[(CX[x] * cy) >> 20];
      const uint8_t* q = krow + x * 3;
      uint8_t* o = orow + x * 3;
      if (x < wl || x > wr) {
        frow[x] = 255;
        o[0] = (uint8_t)cl8((q[0] * li) >> 8);
        o[1] = (uint8_t)cl8((q[1] * li) >> 8);
        o[2] = (uint8_t)cl8((q[2] * li) >> 8);
        continue;
      }
      if (ledge && y >= lip - rh[x]) {
        // the next ledge standing out of the water, its top lit
        const int32_t k = y == lip - rh[x] ? 360 : 230;
        o[0] = (uint8_t)cl8((((q[0] * li) >> 8) * k) >> 8);
        o[1] = (uint8_t)cl8((((q[1] * li) >> 8) * k) >> 8);
        o[2] = (uint8_t)cl8((((q[2] * li) >> 8) * k) >> 8);
        frow[x] = 255;
        continue;
      }
      if (boulder && d < bh[x] && thu[x] < 40) {
        // a boulder at the foot of the fall
        o[0] = (uint8_t)cl8((q[0] * li) >> 9);
        o[1] = (uint8_t)cl8((q[1] * li) >> 9);
        o[2] = (uint8_t)cl8((q[2] * li) >> 9);
        frow[x] = 255;
        continue;
      }
      // small waves running down the pool, and the fall's light broken in them; the water and
      // its light are worked out for each pair of columns
      const int32_t xe = x & ~1;
      if (xe != pe) {
        pe = xe;
        const int32_t lq = (CX[xe] * cy) >> 20;
        const int32_t lw = LIT[lq];
        const int32_t rip = sm[((x >> 1) & 63) | rr] - 128;
        int32_t r = pr + (rip >> 4), g = pg + (rip >> 3), b = pb + (rip >> 3);
        int32_t fm = 0;
        if (l > 0) {
          const int32_t fbv = fbu[xe];
          const int32_t rf = (((fbv * rw) >> 8) * (rip > 0 ? 96 + rip : 96)) >> 10;
          r += rf;
          g += rf;
          b += rf;
          // the boil: thick where the water lands, churning
          const int32_t reach = 2 + (fbv >> 5) + fl7;
          if (d < reach) {
            const int32_t n1 = sm[(((xe << 1) + (t >> 2)) & 63) | n1r];
            fm = (((fbv * (reach - d) * RC[reach]) >> 16) * (120 + n1)) >> 8;
          }
          // and rafts of it drifting down the pool
          const int32_t n2 = sm[((xe + x21) & 63) | n2r];
          if (n2 > thr) fm += (n2 - thr) * 4;
        } else {
          // the top pool: glassy, ripples running to the lip
          const int32_t n2 = sm[((xe + (t >> 4)) & 63) | n2r];
          r += 30 + (n2 >> 3);
          g += 36 + (n2 >> 3);
          b += 36 + (n2 >> 3);
        }
        fm = fm > 230 ? 230 : fm;
        r = (r * lw) >> 8;
        g = (g * lw) >> 8;
        b = (b * lw) >> 8;
        if (fm) {
          const int32_t* fv = FV + lq * 3;
          r += ((fv[0] - r) * fm) >> 8;
          g += ((fv[1] - g) * fm) >> 8;
          b += ((fv[2] - b) * fm) >> 8;
        }
        cr = cl8(r);
        cg = cl8(g);
        cb = cl8(b);
        cfm = fm;
      }
      frow[x] = (uint8_t)cfm;
      o[0] = (uint8_t)cr;
      o[1] = (uint8_t)cg;
      o[2] = (uint8_t)cb;
    }
  }
  // the fish under water first, their shadows under them, then the ones in the air over everything
  for (int32_t f = 0; f < NF; f++)
    if (FO[f] && (FS[f] <= 1 || FS[f] >= 5)) drawShadow(f);
  for (int32_t f = 0; f < NF; f++)
    if (FO[f] && (FS[f] <= 1 || FS[f] >= 5)) drawFish(f);
  for (int32_t f = 0; f < NF; f++)
    if (FO[f] && FS[f] >= 2 && FS[f] <= 4) drawFish(f);
  // spray: two LEDs across, white
  for (int32_t i = 0; i < NS; i++) {
    if (!SO[i]) continue;
    const int32_t x = SX[i], y = SY[i];
    const int32_t ix = x >> 8, iy = y >> 8, fx = (x >> 4) & 15, fy = (y >> 4) & 15;
    const int32_t lv = SL[i] > 16 ? 200 : SL[i] * 12;
    const int32_t ax[2] = {16 - fx, fx}, ay[2] = {16 - fy, fy};
    for (int32_t j = 0; j < 2; j++)
      for (int32_t q = 0; q < 2; q++) {
        const int32_t w = (ax[q] * ay[j] * lv) >> 8;
        add(ix + q, iy + j, w, w, w);
      }
  }
  for (int32_t p = 0; p < N; p++) {
    const int32_t o = p * 3;
    PFCanvas::setPixel(p & 63, p >> 6, fb[o], fb[o + 1], fb[o + 2]);
  }
  PFCanvas::present();
}
void setup() { tables(); }
}  // namespace SalmonLeap
