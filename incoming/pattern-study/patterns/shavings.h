// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Shavings
// Author:  patternflow-lab
// Lineage: hand planing and the figure of plain-sawn and quarter-sawn timber; original, pattern round 619
// Twin:    incoming/pattern-study/patterns/shavings.js (the JavaScript is the source of truth)
// Round:   619
//
// The device's copy of Shavings, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer. setup() builds a Bhaskara sine, the shading
// across a shaving's roll and two value-noise tables from a hash, and takes
// 92 KB from the heap in one piece: a square-root table, the ring table, the
// two noise tables, and for each LED of the board its colour in full light,
// the depth it was last drawn at and maple's curl there. The statics come to
// about 18 KB. The plane moves at 30 ticks a second, and a tick only moves the
// blade or picks the next lane. A frame draws the face again only where the
// plane has lowered it since the last frame, or all of it when a knob or a new
// board changes the figure. There an LED costs a table square root, the knots
// within reach of it, a few table reads and about a dozen multiplies; every
// other LED is its kept colour times its column's light. The first update()
// planes the board for 900 ticks before the panel opens. No libm call runs
// after setup().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace Shavings {
const char* NAME = "Shavings";
const char* const KNOB_LABELS[4] = {"Timber", "Knots", "Sawn", "Growth"};

constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = 64, H = 128, N = W * H;
constexpr int32_t TICK = 33333;  // 30 ticks a second
constexpr int32_t PRE = 900;     // ticks of planing before the panel opens: thirty seconds
constexpr int32_t BX0 = 5, BX1 = 58;  // the board's edge columns
constexpr int32_t RMQ = 4096;    // the ring table reaches 256 LEDs from the heart, Q4
constexpr int32_t NYR = 96;      // years in a log
constexpr int32_t NKN = 12;      // knots at most
constexpr int32_t DMAX = 640;    // planed this deep, Q4, the board is done
constexpr uint32_t D1 = 238600u;   // the window light's round: ten minutes
constexpr uint32_t D2 = 1663000u;  // the light's swing over maple: a turn in 86 s
constexpr uint32_t D3 = 1006000u;  // the light's small drift: a turn in 142 s

// the five timbers at -1, -1/2, 0, 1/2 and 1: maple, pine, oak, cherry, walnut
static const int32_t T_ER[5] = {238, 242, 228, 224, 132}, T_EG[5] = {218, 212, 178, 142, 86}, T_EB[5] = {176, 146, 104, 98, 58};  // earlywood
static const int32_t T_LR[5] = {200, 170, 100, 124, 52}, T_LG[5] = {166, 80, 54, 54, 30}, T_LB[5] = {124, 28, 22, 34, 18};  // latewood
static const int32_t T_RW[5] = {76, 116, 84, 66, 76};     // a ring's width, Q4 LEDs
static const int32_t T_LS[5] = {140, 104, 112, 132, 120};  // where the latewood starts in the ring, of 256
static const int32_t T_CON[5] = {150, 256, 246, 200, 220};  // how dark the latewood gets, of 256
static const int32_t T_RAY[5] = {0, 0, 230, 50, 20};       // ray flecks
static const int32_t T_CRL[5] = {210, 0, 0, 30, 70};       // curl
static const int32_t T_SAP[5] = {0, 30, 40, 110, 230};     // how pale the sapwood is
static const int32_t SAPC[3] = {222, 192, 144};             // sapwood
static const int32_t BENCH[3] = {50, 54, 62};  // the bench under the board: cool, so the timber stands off it
static const int32_t KSLOT[NKN] = {2, 8, 5, 10, 0, 6, 3, 11, 1, 7, 4, 9};  // the bands down the board the knots take, the first two far apart
static const int32_t NKT[5] = {0, 1, 2, 6, 12};
static const int32_t WAND[3] = {6, 40, 200};      // how far the rings wander
static const int32_t GROW[3] = {124, 256, 520};    // how wide they grow
static const int32_t EVEN[3] = {40, 256, 420};     // and how unevenly

float timberK = 0.0f, knotsK = 2.0f, sawnK = 0.0f, growthK = 0.06f;  // where the Lab opens them

static int16_t SIN[4096];
// a shaving's roll seen from above, Q8 from its foot at the blade to its top: how far round
// the roll that is, 4096 to the turn, and how brightly the window up the board lights it there
static int16_t RA[257], RL[257];
static int32_t RCP[256];    // 65536 over a radius, by sixteenths of an LED
static int32_t COL[256 * 3];  // the timber's ramp from earlywood to latewood
static int32_t LATE[256];     // and the profile through a ring
static int32_t LC[W * 3];     // each column's light
static uint16_t* SQT = nullptr;  // the heap block: square roots, Q5,
static uint8_t* RT = nullptr;    // each radius: how far into the ramp,
static int8_t* WA = nullptr;  // the rings' wander, a lattice 16 LEDs apart,
static int8_t* WF = nullptr;  // ray flecks and fine figure, 8 apart,
static uint8_t* ALB = nullptr;  // the face in the window's full light, by board row,
static int16_t* CDP = nullptr;  // the depth each LED of it was drawn at, -1 for none,
static int8_t* CRL = nullptr;   // and maple's curl there, half its strength
static bool tablesBuilt = false;

static int32_t init = 0, acc = 0;
static uint32_t tc = 0, rs = 1;
static int32_t k1 = 0, k2 = 512, k3 = 0, k4 = 15, nk = 2;
static uint32_t w1 = 0, w2 = 0, w3 = 0;
// the board: its heart's place and slant, Q4 and Q12, and where it sits in the noise
static int32_t bpu = 0, bsu = 0, bsv = 0, br0 = 0, rsh = 0, tx = 0, ty = 0;
static int32_t YF[NYR], YD[NYR];  // each year's width, Q8 of the timber's, and how dark its latewood, of 256
// each knot: where it meets the face at the top, how its branch slants, Q8 per depth, its size, and the depth it surfaces at
static int32_t KX[NKN], KY[NKN], KSU[NKN], KSV[NKN], KR0[NKN], KG[NKN], KS[NKN], KD[NKN];
static int32_t DEP[W];  // how deep each column is planed, Q4
static int32_t FRS[W];  // a fresh lane's sheen, of 256
static int32_t DF[W], DF2[W];  // the face the figure is cut from: now, and once the stroke is done
static int32_t sk = 0, sx0 = 0, sx1 = 0, sby = 0, ssp = 0, ltg = 0, swait = 40, srun = 0;  // the stroke, and the depth it takes its lane to
static int32_t sld = 0, sph = 0;  // the board sliding off (1) or on (2), and how far, of 256
// where the last lane started, which way the sweep goes, and how deep it takes the face
static int32_t lx = BX0 - 18, ldir = 1, tgt = 0;
static int32_t bn = 0;  // boards so far
// what the face was last drawn for: the knobs, the board
static int32_t c1 = -9999, c3 = -9999, c4 = -9999, cn = -1, cb = -1;
// the knots and eyes cut by one column at one depth
static int32_t kd = -1;
static int32_t KV[NKN], KCY[NKN], KIY[NKN], KKR[NKN], KDX[NKN];
struct Geo {
  int32_t phi, kst, PU, PV, a1, ray, crl, sap, sap0;
};

static int32_t knob256(float v, int32_t lo, int32_t hi) {
  const int32_t k = PFMath::ifloor(v * 256.0f);
  return k < lo ? lo : k > hi ? hi : k;
}
static inline int32_t iabs(int32_t v) { return v < 0 ? -v : v; }
// a knob across five anchors at -1, -1/2, 0, 1/2 and 1 (v is Q8, -256..256)
static inline int32_t at5(const int32_t* T, int32_t v) {
  const int32_t p = v + 256, i = p >= 512 ? 3 : p >> 7, f = p - (i << 7);
  return T[i] + (T[i + 1] - T[i]) * f / 128;
}
// a knob between three anchors at -1, 0 and 1
static inline int32_t at3(const int32_t* T, int32_t v) {
  return v < 0 ? T[0] + (T[1] - T[0]) * (v + 256) / 256 : T[1] + (T[2] - T[1]) * v / 256;
}
static inline int32_t COS(int32_t a) { return SIN[(a + 1024) & 4095]; }

static int32_t isqrt(int32_t n) {
  int32_t r = 0, b = 1 << 30;
  while (b > n) b >>= 2;
  while (b != 0) {
    if (n >= r + b) {
      n -= r + b;
      r = (r >> 1) + b;
    } else r >>= 1;
    b >>= 2;
  }
  return r;
}

// square roots by table: anything from 4096 up is cut down by an even shift to land in it
static inline int32_t fsq(int32_t n) {
  if (n < 4096) return SQT[n] >> 5;
  const int32_t e = (32 - __builtin_clz((uint32_t)n) - 11) >> 1;
  return ((int32_t)SQT[n >> (e << 1)] << e) >> 5;
}

// a hash of two lattice points and a salt, -127..127
static int32_t hsh(int32_t i, int32_t j, int32_t s) {
  uint32_t h = ((uint32_t)i * 0x27d4eb2du) ^ ((uint32_t)j * 0x165667b1u) ^ ((uint32_t)s * 0x9e3779b9u);
  h = (h ^ (h >> 15)) * 0x2c1b3c6du;
  h = (h ^ (h >> 12)) * 0x297a2d39u;
  h = h ^ (h >> 15);
  return (int32_t)(h % 255u) - 127;
}
// a 128 by 128 value-noise table that wraps, its lattice 2^k apart, smoothstepped
static void vtab(int8_t* T, int32_t k, int32_t salt) {
  int32_t S[16];
  const int32_t n = 1 << k, L = 128 >> k, M = L - 1;
  for (int32_t i = 0; i < n; i++) {
    const int32_t t = i * 256 / n;
    S[i] = (t * t * (768 - 2 * t)) >> 16;
  }
  for (int32_t y = 0; y < 128; y++)
    for (int32_t x = 0; x < 128; x++) {
      const int32_t gx = x >> k, gy = y >> k, fx = S[x & (n - 1)], fy = S[y & (n - 1)];
      const int32_t a = hsh(gx, gy, salt), b = hsh((gx + 1) & M, gy, salt), c = hsh(gx, (gy + 1) & M, salt), d = hsh((gx + 1) & M, (gy + 1) & M, salt);
      const int32_t top = a + (((b - a) * fx) >> 8), bot = c + (((d - c) * fx) >> 8);
      T[y * 128 + x] = (int8_t)(top + (((bot - top) * fy) >> 8));
    }
}

static void tables() {
  if (tablesBuilt) return;
  if (!WA) {
    uint8_t* m = (uint8_t*)PFMem::alloc((size_t)4096 * 2 + RMQ + (size_t)128 * 128 * 2 + (size_t)N * 3 + (size_t)N * 2 + N);
    if (!m) return;
    SQT = (uint16_t*)m;
    RT = (uint8_t*)(SQT + 4096);
    WA = (int8_t*)(RT + RMQ);
    WF = WA + 128 * 128;
    ALB = (uint8_t*)(WF + 128 * 128);
    CDP = (int16_t*)(ALB + N * 3);
    CRL = (int8_t*)(CDP + N);
  }
  // Bhaskara's sine, 4096 to the turn, Q14
  for (int32_t a = 0; a < 4096; a++) {
    const int32_t p = a & 2047, q = p * (2048 - p);
    const int32_t v = (int32_t)((int64_t)16 * q * 16384 / (20971520 - 4 * q));
    SIN[a] = (int16_t)(a < 2048 ? v : -v);
  }
  for (int32_t q = 0, a = 0; q <= 256; q++) {
    while (a < 2048 && COS(a) > 16384 - q * 128) a++;
    RA[q] = (int16_t)a;
    const int32_t dot = (-7373 * COS(a) + 14582 * SIN[a]) >> 14;
    RL[q] = (int16_t)(96 + (dot > 0 ? (dot * 200) >> 14 : 0) + (dot > 15000 ? (dot - 15000) * 70 / 1384 : 0));
  }
  for (int32_t m = 0; m < 4096; m++) SQT[m] = (uint16_t)isqrt(m << 10);
  for (int32_t i = 0; i < 256; i++) RCP[i] = 65536 / (i * 16 + 8);
  vtab(WA, 4, 11);
  vtab(WF, 3, 37);
  tablesBuilt = true;
}

static inline uint32_t rnd32() { return esp_random(); }
static inline uint32_t rnd() {
  uint32_t x = rs;
  x ^= x << 13;
  x ^= x >> 17;
  x ^= x << 5;
  rs = x;
  return rs;
}
static inline int32_t rndi(int32_t k) { return (int32_t)(((rnd() >> 16) * (uint32_t)k) >> 16); }

void setup() { tables(); }

static void newBoard() {
  bpu = rndi(321) - 160;
  bsu = rndi(401) - 200;
  {
    const int32_t m = 440 + rndi(420);
    bsv = m * (rndi(2) ? 1 : -1);
  }
  br0 = 1040 + rndi(480);
  rsh = rndi(1600);
  tx = rndi(128);
  ty = rndi(128);
  int32_t f = 256;
  for (int32_t i = 0; i < NYR; i++) {
    f += rndi(161) - 80;
    f += (256 - f) >> 2;
    YF[i] = f < 150 ? 150 : f > 380 ? 380 : f;
    YD[i] = 200 + rndi(57);
  }
  for (int32_t k = 0; k < NKN; k++) {
    KY[k] = (4 + KSLOT[k] * 10 + rndi(8)) * 16;
    KX[k] = (BX0 + 7 + rndi(BX1 - BX0 - 13)) * 16 + 8;
    KSU[k] = rndi(129) - 64;
    KSV[k] = 40 + rndi(120);
    KR0[k] = 30 + rndi(30);
    KG[k] = 24 + rndi(42);
    // a quarter of the branches start below the face and surface as it goes down
    if (rndi(4) == 0) KS[k] = 40 + rndi(520);
    else KS[k] = -64;
    KD[k] = rndi(3) == 0 ? 1 : 0;
  }
  for (int32_t x = 0; x < W; x++) {
    DEP[x] = 0;
    FRS[x] = 0;
  }
  tgt = 14;
  bn++;
}

// the timber's ramp from earlywood to latewood, the profile through a ring, and for each
// radius how far into the ramp the board's rings put it, as wide and as uneven as the tree grew them
static void tone(int32_t kk, int32_t kg) {
  const int32_t er = at5(T_ER, kk), eg = at5(T_EG, kk), eb = at5(T_EB, kk);
  const int32_t lr = at5(T_LR, kk), lg = at5(T_LG, kk), lb = at5(T_LB, kk);
  for (int32_t t = 0; t < 256; t++) {
    COL[t * 3] = er + (((lr - er) * t) >> 8);
    COL[t * 3 + 1] = eg + (((lg - eg) * t) >> 8);
    COL[t * 3 + 2] = eb + (((lb - eb) * t) >> 8);
  }
  const int32_t ls = at5(T_LS, kk), con = at5(T_CON, kk), top = 236;
  for (int32_t f = 0; f < 256; f++) {
    int32_t v;
    if (f < ls) v = 0;
    else if (f < top) {
      const int32_t p = (f - ls) * 256 / (top - ls);
      v = (p * p * (768 - 2 * p)) >> 16;
    } else v = 256 - (f - top) * 256 / (256 - top);
    LATE[f] = (v * con) >> 8;
  }
  const int32_t rw = (at5(T_RW, kk) * at3(GROW, kg)) >> 8, ev = at3(EVEN, kg);
  int32_t r = 0, y = 0;
  while (r < RMQ) {
    int32_t w = (rw * (256 + (((YF[y % NYR] - 256) * ev) >> 8))) >> 8;
    if (w < 24) w = 24;
    const int32_t yd = YD[y % NYR];
    for (int32_t i = 0; i < w && r < RMQ; i++, r++) RT[r] = (uint8_t)((LATE[i * 256 / w] * yd) >> 8);
    y++;
  }
}

static void tick() {
  tc++;
  w1 += D1;
  w2 += D2;
  w3 += D3;
  for (int32_t x = 0; x < W; x++) FRS[x] -= FRS[x] >> 5;
  // the board sliding off the bench and the next one on
  if (sld) {
    sph += 5;
    if (sph >= 256) {
      if (sld == 1) {
        newBoard();
        sld = 2;
        sph = 0;
      } else {
        sld = 0;
        sph = 0;
        swait = 30;
      }
    }
    return;
  }
  if (!sk) {
    if (--swait > 0) return;
    // the next lane overlaps the last by about half the iron, 22 to 29 LEDs wide; the planer
    // works across the board and back, keeping it flat, so the face goes down a sweep at a time
    const int32_t iw = 22 + rndi(8);
    const int32_t step = (iw >> 1) + rndi(5);
    int32_t x0 = lx + ldir * step;
    if (ldir > 0 && x0 + iw > BX1 + 5) {
      x0 = BX1 + 5 - iw;
      ldir = -1;
      tgt += 14 + rndi(6);
    } else if (ldir < 0 && x0 < BX0 - 4) {
      x0 = BX0 - 4;
      ldir = 1;
      tgt += 14 + rndi(6);
    }
    lx = x0;
    sx0 = x0 < BX0 ? BX0 : x0;
    sx1 = x0 + iw - 1 > BX1 ? BX1 : x0 + iw - 1;
    sby = (H + 2) * 16;
    ssp = 38 + rndi(20);
    ltg = tgt + rndi(5) - 2;
    sk = 1;
    return;
  }
  sby -= ssp;
  for (int32_t x = sx0; x <= sx1; x++) FRS[x] = 256;
  if (sby < -10 * 16) {
    int32_t m = 0;
    for (int32_t x = sx0; x <= sx1; x++)
      if (DEP[x] < ltg) DEP[x] = ltg;
    for (int32_t x = BX0; x <= BX1; x++) m += DEP[x];
    sk = 0;
    srun++;
    // runs of strokes, a pause to sight along the board, and now and then a longer one to hone
    if (rndi(60) == 0) swait = 180 + rndi(90);
    else if (srun >= 4 + rndi(5)) {
      srun = 0;
      swait = 40 + rndi(70);
    } else swait = 6 + rndi(12);
    if (m / (BX1 - BX0 + 1) > DMAX) {
      sld = 1;
      sph = 0;
    }
  }
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &timberK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &knotsK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &sawnK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &growthK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!tablesBuilt || !WA) return;
  k1 = knob256(timberK, -256, 256);
  k2 = knob256(knotsK, 0, 1024);
  k3 = knob256(sawnK, -256, 256);
  k4 = knob256(growthK, -256, 256);
  nk = NKT[(k2 + 128) >> 8];
  if (!init) {
    init = 1;
    rs = rnd32() | 1u;
    rs ^= rnd32() & 0xffff0000u;
    if (rs == 0) rs = 1;
    w1 = rnd();
    w2 = rnd();
    w3 = rnd();
    newBoard();
    // the board has been planed a while already, three sweeps down
    for (int32_t x = BX0; x <= BX1; x++) DEP[x] = 40;
    tgt = 54;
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

// the knots one column cuts at depth d: which of them reach it, and their size there
static void cutAt(int32_t x, int32_t d, const Geo& G) {
  kd = d;
  for (int32_t k = 0; k < NKN; k++) {
    KV[k] = 0;
    if (k >= nk || d < KS[k]) continue;
    // a branch is thickest where it leaves the trunk, so its knot shrinks as the face goes down
    int32_t kr = KR0[k] + ((KG[k] * (DMAX - d)) >> 9);
    if (KS[k] >= 0 && (d - KS[k]) * 3 < kr) kr = (d - KS[k]) * 3;
    if (kr < 8) continue;
    const int32_t au = (kr * G.kst) >> 8, ay = kr + (kr >> 2);
    const int32_t cx = KX[k] + ((KSU[k] * d) >> 8), cy = KY[k] - ((KSV[k] * d) >> 8);
    const int32_t dx = ((x * 16 + 8 - cx) * (65536 / au)) >> 8;  // Q8 of the knot's radius
    if (dx >= 1024 || dx <= -1024) continue;
    KV[k] = 1;
    KCY[k] = cy;
    KIY[k] = 65536 / ay;
    KKR[k] = kr;
    KDX[k] = dx * dx;
  }
}

// one LED of the face at depth d, in the window's full light
static void face(int32_t x, int32_t yb, int32_t d, const Geo& G) {
  const int32_t p = yb * W + x, o = p * 3;
  const int32_t yq = yb * 16 + 8 - 1024;
  const int32_t pu = G.PU + ((bsu * yq) >> 12), pv = G.PV + ((bsv * yq) >> 12);
  const int32_t du = x * 16 - 504 - pu, dv = pv - d;
  const int32_t r = fsq(du * du + dv * dv);
  // knots pull the rings round them
  int32_t def = 0, kn = 0;
  for (int32_t k = 0; k < nk; k++) {
    if (!KV[k]) continue;
    const int32_t dy = ((yb * 16 + 8 - KCY[k]) * KIY[k]) >> 8;
    if (dy >= 1024 || dy <= -1024) continue;
    const int32_t q2 = KDX[k] + dy * dy;
    if (q2 >= 1048576) continue;
    const int32_t q = fsq(q2);  // 256 at the knot's edge
    if (q < 256) kn = KD[k] && q > 206 ? 199 : 1 + ((q * 190) >> 8);
    const int32_t b = 1024 - q;
    def -= (((b * b) >> 10) * KKR[k]) >> 8;
  }
  // the rings wander through the log
  const int32_t cq = dv + yb * 4 + ty * 16, iy = cq >> 4, fy = (cq & 15) << 4, ix = ((du >> 4) + tx) & 127;
  const int32_t wa0 = WA[(iy & 127) * 128 + ix], wa1 = WA[((iy + 1) & 127) * 128 + ix];
  int32_t rr = r + (((((wa0 << 8) + (wa1 - wa0) * fy) >> 8) * G.a1) >> 7) + def + rsh;
  rr = rr < 0 ? 0 : rr >= RMQ ? RMQ - 1 : rr;
  const int32_t t = RT[rr];
  int32_t cr = COL[t * 3], cg = COL[t * 3 + 1], cbl = COL[t * 3 + 2];
  // walnut and cherry keep a pale band of sapwood towards the bark
  if (G.sap && r > G.sap0) {
    const int32_t m = r - G.sap0 > 160 ? G.sap : (r - G.sap0) * G.sap / 160;
    cr += ((SAPC[0] - cr) * m) >> 8;
    cg += ((SAPC[1] - cg) * m) >> 8;
    cbl += ((SAPC[2] - cbl) * m) >> 8;
  }
  int32_t g = 256;
  // oak's rays show as flecks where the face runs along the radius
  if (G.ray) {
    const int32_t fl = WF[(((rr >> 3) + tx) & 127) * 128 + ((yb * 3 + ty) & 127)];
    if (fl > 40) g += ((((fl - 40) * ((iabs(du) * RCP[r >= 4096 ? 255 : r >> 4]) >> 8)) >> 8) * G.ray) >> 8;
  }
  if (kn) {
    if (kn == 199) g = (g * 60) >> 8;  // the bark round a dead knot
    else {
      // a knot: the branch's own wood, dark and reddish, in rings of its own
      const int32_t ring = (SIN[(kn * 60) & 4095] >> 10) + 16;
      cr = (COL[690] * (150 + ring)) >> 8;
      cg = (COL[691] * (118 + ring)) >> 8;
      cbl = (COL[692] * (100 + ring)) >> 8;
    }
  }
  const int32_t R = (cr * g) >> 8, Gc = (cg * g) >> 8, B = (cbl * g) >> 8;
  ALB[o] = (uint8_t)(R > 255 ? 255 : R);
  ALB[o + 1] = (uint8_t)(Gc > 255 ? 255 : Gc);
  ALB[o + 2] = (uint8_t)(B > 255 ? 255 : B);
  // maple's curl: stripes across the board that the light turns over, arching round a knot
  CRL[p] = (int8_t)(G.crl ? ((int32_t)SIN[(((yb * 700 - def * 44) & 4095) + WF[((yb >> 1) & 127) * 128 + ((x * 3) & 127)] * 6) & 4095] * G.crl) >> 15 : 0);
  CDP[p] = (int16_t)d;
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!init || !WA) {
    for (int y = 0; y < H; y++)
      for (int x = 0; x < W; x++) PFCanvas::setPixel(x, y, 0, 0, 0);
    PFCanvas::present();
    return;
  }
  // the face is kept between frames and drawn again only where the plane has lowered it,
  // or all of it when a knob turns or a new board comes in
  if (k1 != c1 || k4 != c4 || bn != cb) tone(k1, k4);
  if (k1 != c1 || k3 != c3 || k4 != c4 || nk != cn || bn != cb) {
    for (int32_t p = 0; p < N; p++) CDP[p] = -1;
    c1 = k1;
    c3 = k3;
    c4 = k4;
    cn = nk;
    cb = bn;
  }
  // where the heart lies under the face's middle: Sawn turns it round to the side, or lifts it to just under the face
  Geo G;
  G.phi = k3 < 0 ? (-k3 * 1024) >> 8 : 0;
  // quarter-sawn, a knot is cut along its branch and draws out across the board
  G.kst = 256 + (k3 < 0 ? -k3 * 2 : 0);
  const int32_t rk = k3 > 0 ? br0 - (((br0 - 40) * k3) >> 8) : br0;
  G.PU = ((bpu * COS(G.phi)) >> 14) + ((SIN[G.phi] * rk) >> 14);
  G.PV = (COS(G.phi) * rk) >> 14;
  // how far the rings wander, Q4 per 128 of the table
  G.a1 = at3(WAND, k4);
  G.ray = at5(T_RAY, k1);
  G.crl = at5(T_CRL, k1);
  G.sap = at5(T_SAP, k1);
  G.sap0 = br0 + 400;
  // the board sliding: how far down its rows are drawn, LEDs
  int32_t off = 0;
  if (sld == 1) off = (sph * sph * 132) >> 16;
  else if (sld == 2) {
    const int32_t p = 256 - sph;
    off = -((p * p * 132) >> 16);
  }
  // the window light: warmer and cooler through its round, swinging slowly enough to turn maple's stripes
  const int32_t LG = 248 + ((SIN[w1 >> 20] * 8) >> 14), LB = 228 + ((SIN[((w1 >> 20) + 1024) & 4095] * 18) >> 14);
  const int32_t lsw = SIN[w2 >> 20];
  const int32_t ldr = (SIN[w3 >> 20] * 10) >> 14;
  // each column's light: the window on the left, the sheen of a fresh lane, the step down into a lane
  for (int32_t x = BX0; x <= BX1; x++) {
    int32_t l = 226 - (((x - BX0) * 34) >> 6) + ldr + ((FRS[x] * 22) >> 8);
    if (x > BX0 && DEP[x] > DEP[x - 1] + 2) l -= 12;
    if (x < BX1 && DEP[x] > DEP[x + 1] + 2) l += 6;
    if (x == BX0) l += 14;
    else if (x == BX1) l -= 40;
    LC[x * 3] = l;
    LC[x * 3 + 1] = (l * LG) >> 8;
    LC[x * 3 + 2] = (l * LB) >> 8;
  }
  // the stroke: the blade's row, and the shaving rolling up ahead of it
  const bool st = sk && !sld;
  const int32_t blade = st ? sby >> 4 : -999;
  // the figure is cut from a smooth face, each column the mean of the nine round it; behind
  // the blade it is already the face the stroke will leave, so nothing jumps when it ends
  for (int32_t x = BX0; x <= BX1; x++) {
    int32_t a = 0, b = 0;
    for (int32_t j = x - 4; j <= x + 4; j++) {
      const int32_t c = j < BX0 ? BX0 : j > BX1 ? BX1 : j;
      const int32_t v = DEP[c];
      a += v;
      b += st && c >= sx0 && c <= sx1 && v < ltg ? ltg : v;
    }
    DF[x] = a / 9;
    DF2[x] = b / 9;
  }
  int32_t cd = 0, yt = 0, ye = -999, rph = 0;
  if (st) {
    // the roll grows as the shaving winds onto it, and turns as it goes
    const int32_t trav = (H + 2) * 16 - sby;
    cd = 32 + isqrt(trav << 3);
    if (cd > 150) cd = 150;
    yt = (sby - cd) >> 4;
    ye = sby >> 4;
    rph = trav * 3;
  }
  // a shaving is thin and paler than the face it came off
  const int32_t er = COL[0] + ((255 - COL[0]) >> 3), eg = COL[1] + ((255 - COL[1]) >> 3), eb = COL[2] + ((255 - COL[2]) >> 3);
  for (int32_t x = 0; x < W; x++) {
    kd = -1;
    const bool lane = st && x >= sx0 && x <= sx1;
    const bool edge = x == sx0 || x == sx1;
    const bool side = st && (x == sx1 + 1 || x == sx1 + 2);  // the roll's shadow falls to the right
    for (int32_t y = 0; y < H; y++) {
      const int32_t yb = y - off;
      if (x < BX0 || x > BX1 || yb < 0 || yb >= H) {
        // the bench
        const int32_t n = WF[((y * 3) & 127) * 128 + ((x * 5) & 127)] >> 4;
        PFCanvas::setPixel(x, y, (uint8_t)(BENCH[0] + n), (uint8_t)(BENCH[1] + n), (uint8_t)(BENCH[2] + n));
        continue;
      }
      if (lane && y >= yt && y <= ye) {
        // the shaving's roll: dark where it faces the blade, bright where it faces the window,
        // and the edges of the ribbon wound on it turning as it rolls
        int32_t q = (sby - y * 16 - 8) * 256 / cd;
        q = q < 0 ? 0 : q > 256 ? 256 : q;
        int32_t b = RL[q] - (edge ? 50 : 0);
        if (SIN[((((RA[q] * cd) >> 8) + rph) * 9) & 4095] > 9000) b = (b * 176) >> 8;
        const int32_t R = (er * b) >> 8, Gc = (((eg * b) >> 8) * LG) >> 8, B = (((eb * b) >> 8) * LB) >> 8;
        PFCanvas::setPixel(x, y, (uint8_t)(R > 255 ? 255 : R), (uint8_t)(Gc > 255 ? 255 : Gc), (uint8_t)(B > 255 ? 255 : B));
        continue;
      }
      const int32_t d = yb > blade ? DF2[x] : DF[x];
      const int32_t p = yb * W + x, o = p * 3;
      if (CDP[p] != d) {
        if (kd != d) cutAt(x, d, G);
        face(x, yb, d, G);
      }
      int32_t lr = LC[x * 3], lg = LC[x * 3 + 1], lb = LC[x * 3 + 2];
      if (G.crl) {
        const int32_t gc = 256 + ((CRL[p] * lsw) >> 15);
        lr = (lr * gc) >> 8;
        lg = (lg * gc) >> 8;
        lb = (lb * gc) >> 8;
      }
      int32_t R = (ALB[o] * lr) >> 8, Gc = (ALB[o + 1] * lg) >> 8, B = (ALB[o + 2] * lb) >> 8;
      R = R > 255 ? 255 : R;
      Gc = Gc > 255 ? 255 : Gc;
      B = B > 255 ? 255 : B;
      // the roll's shadow on the face, behind it and to its right
      int32_t sh = 256;
      if (lane && y > ye && y <= ye + 3 && x > sx0) sh = 120 + (y - ye) * 34;
      else if (side && y > yt && y <= ye + 1) sh = x == sx1 + 1 ? 150 : 200;
      if (sh < 256) {
        R = (R * sh) >> 8;
        Gc = (Gc * sh) >> 8;
        B = (B * sh) >> 8;
      }
      PFCanvas::setPixel(x, y, (uint8_t)R, (uint8_t)Gc, (uint8_t)B);
    }
  }
  PFCanvas::present();
}
}  // namespace Shavings
