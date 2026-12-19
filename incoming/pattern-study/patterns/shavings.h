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
// Cost. Everything is integer. setup() builds a Bhaskara sine, the height
// across a roll and three value-noise tables from a hash, and takes about
// 96 KB from the heap in one piece: the three noise tables, how far knots and
// eyes push the rings, what lies inside a knot, and the frame. The statics
// come to about 21 KB. The plane moves at 30 ticks a second, and a tick only
// moves the blade or picks the next lane. A frame builds the ring table again
// only when Timber changes its ring width, lays each knot and eye into its box,
// and then costs at each LED of the board an integer square root, three or
// four table reads and about a dozen multiplies. The first update() planes
// the board for 900 ticks before the panel opens. No libm call runs after
// setup().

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
const char* const KNOB_LABELS[4] = {"Timber", "Knots", "Sawn", "Burl"};

constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = 64, H = 128, N = W * H;
constexpr int32_t TICK = 33333;  // 30 ticks a second
constexpr int32_t PRE = 900;     // ticks of planing before the panel opens: thirty seconds
constexpr int32_t BX0 = 5, BX1 = 58;  // the board's edge columns
constexpr int32_t RMQ = 4096;    // the ring table reaches 256 LEDs from the heart, Q4
constexpr int32_t NYR = 96;      // years in a log
constexpr int32_t NKN = 6;       // knots at most
constexpr int32_t NEY = 14;      // burl eyes
constexpr int32_t DMAX = 448;    // planed this deep, Q4, the board is done
constexpr uint32_t D1 = 238600u;   // the window light's round: ten minutes
constexpr uint32_t D2 = 1663000u;  // the light's swing over maple: a turn in 86 s
constexpr uint32_t D3 = 1006000u;  // the light's small drift: a turn in 142 s

// the five timbers at -1, -1/2, 0, 1/2 and 1: maple, pine, oak, cherry, walnut
static const int32_t T_ER[5] = {236, 242, 226, 224, 132}, T_EG[5] = {212, 210, 176, 140, 86}, T_EB[5] = {168, 140, 104, 96, 60};  // earlywood
static const int32_t T_LR[5] = {206, 196, 148, 156, 72}, T_LG[5] = {168, 106, 88, 72, 40}, T_LB[5] = {116, 40, 40, 44, 30};  // latewood
static const int32_t T_RW[5] = {76, 116, 84, 66, 76};     // a ring's width, Q4 LEDs
static const int32_t T_LS[5] = {150, 128, 146, 160, 150};  // where the latewood starts in the ring, of 256
static const int32_t T_CON[5] = {80, 248, 210, 130, 170};  // how dark the latewood gets, of 256
static const int32_t T_RAY[5] = {0, 0, 230, 50, 20};       // ray flecks
static const int32_t T_CRL[5] = {210, 0, 0, 30, 70};       // curl
static const int32_t T_SAP[5] = {0, 30, 40, 110, 230};     // how pale the sapwood is
static const int32_t SAPC[3] = {222, 192, 144};             // sapwood
static const int32_t BENCH[3] = {30, 20, 15};
static const int32_t KSLOT[NKN] = {1, 4, 2, 5, 0, 3};  // the bands down the board the knots take, the first two far apart
static const int32_t NKT[5] = {0, 1, 2, 4, 6};
static const int32_t WAND[3] = {6, 40, 64};

float timberK = 0.0f, knotsK = 2.0f, sawnK = 0.0f, burlK = 0.06f;  // where the Lab opens them

static int16_t SIN[4096];
static int16_t CYL[257];  // a roll's height across it, Q8 in, 0..128 out
static uint8_t FRT[RMQ], YRT[RMQ];  // each radius: how far through its ring, and its year
static int32_t COL[256 * 3];  // the timber's ramp from earlywood to latewood
static int32_t LATE[256];     // and the profile through a ring
static int8_t* WA = nullptr;  // the heap block: the rings' wander, a lattice 16 LEDs apart,
static int8_t* WB = nullptr;  // a burl's buckling, 4 apart,
static int8_t* WF = nullptr;  // ray flecks and fine figure, 8 apart,
static int16_t* DEF = nullptr;  // how far knots and eyes push the rings, Q4,
static uint8_t* KN = nullptr;   // 1..190 inside a knot by how far from its middle, 199 its bark, 200..214 a burl's eye,
static uint8_t* FB = nullptr;   // and the frame
static bool tablesBuilt = false;

static int32_t init = 0, acc = 0;
static uint32_t tc = 0, rs = 1;
static int32_t k1 = 0, k2 = 512, k3 = 0, k4 = 15, nk = 2;
static uint32_t w1 = 0, w2 = 0, w3 = 0;
// the board: its heart's place and slant, Q4 and Q12, and where it sits in the noise
static int32_t bpu = 0, bsu = 0, bsv = 0, br0 = 0, rsh = 0, tx = 0, ty = 0;
static int32_t YF[NYR], YD[NYR];  // each year's width, Q8 of the timber's, and how dark its latewood, of 256
static int32_t KY[NKN], KA[NKN], KG[NKN], KR[NKN], KD[NKN];
static int32_t EX[NEY], EY[NEY], EZ[NEY], ES[NEY], ER[NEY];
static int32_t DEP[W];  // how deep each column is planed, Q4
static int32_t FRS[W];  // a fresh lane's sheen, of 256
static int32_t sk = 0, sx0 = 0, sx1 = 0, sby = 0, ssp = 0, scut = 0, swait = 40, srun = 0;  // the stroke
static int32_t sld = 0, sph = 0;  // the board sliding off (1) or on (2), and how far, of 256
static int32_t rwb = -1;     // the ring width the table was built for
static int32_t ck = -9999;   // the timber the ramp was made for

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
    uint8_t* m = (uint8_t*)PFMem::alloc((size_t)128 * 128 * 3 + (size_t)N * 2 + N + (size_t)N * 3);
    if (!m) return;
    WA = (int8_t*)m;
    WB = WA + 128 * 128;
    WF = WB + 128 * 128;
    DEF = (int16_t*)(WF + 128 * 128);
    KN = (uint8_t*)(DEF + N);
    FB = KN + N;
  }
  // Bhaskara's sine, 4096 to the turn, Q14
  for (int32_t a = 0; a < 4096; a++) {
    const int32_t p = a & 2047, q = p * (2048 - p);
    const int32_t v = (int32_t)((int64_t)16 * q * 16384 / (20971520 - 4 * q));
    SIN[a] = (int16_t)(a < 2048 ? v : -v);
  }
  for (int32_t q = 0; q <= 256; q++) CYL[q] = (int16_t)isqrt(q * (256 - q));
  vtab(WA, 4, 11);
  vtab(WB, 2, 23);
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
    KY[k] = (6 + KSLOT[k] * 19 + rndi(14)) * 16;
    KA[k] = rndi(801) - 400;
    KG[k] = 8 + rndi(7);
    KR[k] = 40 + rndi(100);
    KD[k] = rndi(3) == 0 ? 1 : 0;
  }
  for (int32_t e = 0; e < NEY; e++) {
    EX[e] = (BX0 + 3 + rndi(BX1 - BX0 - 5)) * 16;
    EY[e] = rndi(128) * 16;
    EZ[e] = rndi(DMAX + 64) - 32;
    ES[e] = 120 + rndi(160);
    ER[e] = 40 + rndi(48);
  }
  for (int32_t x = 0; x < W; x++) {
    DEP[x] = 0;
    FRS[x] = 0;
  }
  rwb = -1;
}

// the ring table: for each radius, how far through its year and which year
static void rings(int32_t rw) {
  int32_t r = 0, y = 0;
  while (r < RMQ) {
    const int32_t w = (rw * YF[y % NYR]) >> 8;
    for (int32_t i = 0; i < w && r < RMQ; i++, r++) {
      FRT[r] = (uint8_t)(i * 256 / w);
      YRT[r] = (uint8_t)(y % NYR);
    }
    y++;
  }
  rwb = rw;
}
// the timber's ramp from earlywood to latewood, and the profile through a ring
static void ramp(int32_t kk) {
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
  ck = kk;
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
    // the next lane: a little to one side of the shallowest, the iron 22 to 29 LEDs wide
    const int32_t iw = 22 + rndi(8);
    int32_t best = BX0, bd = 1 << 30;
    for (int32_t x0 = BX0 - 6; x0 <= BX1 - iw + 7; x0 += 2) {
      int32_t d = 0;
      for (int32_t x = x0; x < x0 + iw; x++) d += DEP[x < BX0 ? BX0 : x > BX1 ? BX1 : x];
      d = d / iw + rndi(12);
      if (d < bd) {
        bd = d;
        best = x0;
      }
    }
    sx0 = best < BX0 ? BX0 : best;
    sx1 = best + iw - 1 > BX1 ? BX1 : best + iw - 1;
    sby = (H + 2) * 16;
    ssp = 38 + rndi(20);
    scut = 5 + rndi(4);
    sk = 1;
    return;
  }
  sby -= ssp;
  for (int32_t x = sx0; x <= sx1; x++) FRS[x] = 256;
  if (sby < -10 * 16) {
    int32_t m = 0;
    for (int32_t x = sx0; x <= sx1; x++) DEP[x] += scut;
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
  PFParams::apply(input, 3, &burlK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!tablesBuilt || !WA) return;
  k1 = knob256(timberK, -256, 256);
  k2 = knob256(knotsK, 0, 1024);
  k3 = knob256(sawnK, -256, 256);
  k4 = knob256(burlK, -256, 256);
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
    // the board has been worked a while: its lanes stand at different depths
    for (int32_t x = BX0; x <= BX1; x++) DEP[x] = 40 + ((x - BX0) >> 3) * 3;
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

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!init || !WA) {
    for (int y = 0; y < H; y++)
      for (int x = 0; x < W; x++) PFCanvas::setPixel(x, y, 0, 0, 0);
    PFCanvas::present();
    return;
  }
  const int32_t rw = at5(T_RW, k1);
  if (rw != rwb) rings(rw);
  if (k1 != ck) ramp(k1);
  const int32_t ray = at5(T_RAY, k1), crl = at5(T_CRL, k1), sap = at5(T_SAP, k1);
  // where the heart lies under the face's middle: below it, beside it, or just under the face
  const int32_t phi = k3 < 0 ? (-k3 * 1024) >> 8 : 0;
  const int32_t rk = k3 > 0 ? br0 - (((br0 - 40) * k3) >> 8) : br0;
  const int32_t PU = ((bpu * COS(phi)) >> 14) + ((SIN[phi] * rk) >> 14);
  const int32_t PV = (COS(phi) * rk) >> 14;
  // how far the rings wander, Q4 per 128 of the table, and how hard a burl buckles them
  const int32_t a1 = at3(WAND, k4), a2 = k4 > 0 ? (k4 * 56) >> 8 : 0;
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
  int32_t dm = 0;
  for (int32_t x = BX0; x <= BX1; x++) dm += DEP[x];
  dm = dm / (BX1 - BX0 + 1);

  // knots and burl eyes: how far they push the rings, and what lies inside a knot
  memset(DEF, 0, (size_t)N * 2);
  memset(KN, 0, (size_t)N);
  for (int32_t k = 0; k < nk; k++) {
    const int32_t ang = (phi + KA[k]) & 4095;
    const int32_t ux = -SIN[ang], uv = -COS(ang);  // the branch, from the heart toward the face, Q14
    if (uv > -1200) continue;  // a branch running along the face is not cut across
    const int32_t ky = KY[k];
    const int32_t pu = PU + ((bsu * (ky - 1024)) >> 12), pv = PV + ((bsv * (ky - 1024)) >> 12);
    const int32_t t = (dm - pv) * 16384 / uv;  // how far out along the branch the face is, Q4
    if (t < 0 || t > 3600) continue;
    const int32_t cu = pu + ((ux * t) >> 14), cy = ky - ((KR[k] * t) >> 8);
    const int32_t kr = 16 + ((KG[k] * t) >> 8);
    int32_t eu = 16384 * 16 / -uv;  // stretched across the face where the branch slants, Q4
    if (eu > 64) eu = 64;
    const int32_t au = (kr * eu) >> 4, ay = kr + (kr >> 2);
    const int32_t cx = (cu + 504) >> 4, cyl = (cy >> 4) + off;
    const int32_t rxl = ((au * 3) >> 4) + 1, ryl = ((ay * 3) >> 4) + 1;
    const int32_t xa = cx - rxl < BX0 ? BX0 : cx - rxl, xb = cx + rxl > BX1 ? BX1 : cx + rxl;
    const int32_t ya = cyl - ryl < 0 ? 0 : cyl - ryl, yb = cyl + ryl > H - 1 ? H - 1 : cyl + ryl;
    const int32_t iau = 65536 / au, iay = 65536 / ay, dead = KD[k];
    for (int32_t y = ya; y <= yb; y++) {
      const int32_t dy = (((y - off) * 16 + 8 - cy) * iay) >> 8;  // Q8 of the knot's radius
      const int32_t dy2 = dy * dy;
      if (dy2 >= 589824) continue;
      for (int32_t x = xa; x <= xb; x++) {
        const int32_t dx = ((x * 16 - 504 - cu) * iau) >> 8;
        const int32_t q2 = dx * dx + dy2;
        if (q2 >= 589824) continue;
        const int32_t p = y * W + x, q = isqrt(q2);  // 256 at the knot's edge
        if (q < 256) KN[p] = (uint8_t)(dead && q > 206 ? 199 : 1 + ((q * 190) >> 8));
        const int32_t b = 768 - q;
        DEF[p] = (int16_t)(DEF[p] - ((((b * b) >> 10) * kr) >> 9));
      }
    }
  }
  if (k4 > 0) {
    for (int32_t e = 0; e < NEY; e++) {
      const int32_t dz = iabs(dm - EZ[e]);
      if (dz >= ES[e]) continue;
      const int32_t st = (ES[e] - dz) * k4 / ES[e];  // of 256
      const int32_t er = 12 + ((ER[e] * st) >> 8);
      const int32_t cx = EX[e] >> 4, cyl = (EY[e] >> 4) + off, rl = ((er * 3) >> 4) + 1;
      const int32_t xa = cx - rl < BX0 ? BX0 : cx - rl, xb = cx + rl > BX1 ? BX1 : cx + rl;
      const int32_t ya = cyl - rl < 0 ? 0 : cyl - rl, yb = cyl + rl > H - 1 ? H - 1 : cyl + rl;
      const int32_t ie = 65536 / er;
      for (int32_t y = ya; y <= yb; y++) {
        const int32_t dy = (((y - off) * 16 + 8 - EY[e]) * ie) >> 8;
        for (int32_t x = xa; x <= xb; x++) {
          const int32_t dx = ((x * 16 + 8 - EX[e]) * ie) >> 8;
          const int32_t q2 = dx * dx + dy * dy;
          if (q2 >= 589824) continue;
          const int32_t q = isqrt(q2), p = y * W + x;
          if (q < 60 && KN[p] == 0) KN[p] = (uint8_t)(200 + (q >> 2));
          const int32_t b = 768 - q;
          DEF[p] = (int16_t)(DEF[p] + ((((b * b) >> 10) * er * st) >> 17));
        }
      }
    }
  }

  // the face, row by row
  const int32_t sap0 = br0 + 400;
  const int32_t blade = sk && !sld ? sby >> 4 : -999;
  for (int32_t y = 0; y < H; y++) {
    const int32_t yb = y - off;
    const int32_t yq = yb * 16 + 8 - 1024;
    const int32_t pu = PU + ((bsu * yq) >> 12), pv = PV + ((bsv * yq) >> 12);
    const int32_t cph = (yb * 700) & 4095;
    for (int32_t x = 0; x < W; x++) {
      uint8_t* P = FB + (y * W + x) * 3;
      if (x < BX0 || x > BX1 || yb < 0 || yb >= H) {
        // the bench
        const int32_t n = WF[((y * 3) & 127) * 128 + ((x * 5) & 127)] >> 4;
        P[0] = (uint8_t)(BENCH[0] + n);
        P[1] = (uint8_t)(BENCH[1] + (n >> 1));
        P[2] = (uint8_t)(BENCH[2] + (n >> 1));
        continue;
      }
      const int32_t p = y * W + x;
      int32_t d = DEP[x];
      if (yb > blade && x >= sx0 && x <= sx1) d += scut;
      const int32_t du = x * 16 - 504 - pu, dv = pv - d;
      const int32_t r = isqrt(du * du + dv * dv);
      // the rings wander through the log, and in a burl they buckle
      const int32_t cq = dv + yb * 4 + ty * 16, iy = cq >> 4, fy = (cq & 15) << 4;
      const int32_t ix = ((du >> 4) + tx) & 127;
      const int32_t wa0 = WA[(iy & 127) * 128 + ix], wa1 = WA[((iy + 1) & 127) * 128 + ix];
      int32_t rr = r + (((((wa0 << 8) + (wa1 - wa0) * fy) >> 8) * a1) >> 7) + DEF[p] + rsh;
      if (a2) rr += (WB[(iy & 127) * 128 + ((ix + tx * 3) & 127)] * a2) >> 6;
      rr = rr < 0 ? 0 : rr >= RMQ ? RMQ - 1 : rr;
      const int32_t t = (LATE[FRT[rr]] * YD[YRT[rr]]) >> 8;
      int32_t cr = COL[t * 3], cg = COL[t * 3 + 1], cb = COL[t * 3 + 2];
      // walnut and cherry keep a pale band of sapwood towards the bark
      if (sap && r > sap0) {
        const int32_t m = r - sap0 > 160 ? sap : (r - sap0) * sap / 160;
        cr += ((SAPC[0] - cr) * m) >> 8;
        cg += ((SAPC[1] - cg) * m) >> 8;
        cb += ((SAPC[2] - cb) * m) >> 8;
      }
      int32_t g = 256;
      // oak's rays show as flecks where the face runs along the radius
      if (ray) {
        const int32_t fl = WF[(((rr >> 3) + tx) & 127) * 128 + ((yb * 3 + ty) & 127)];
        if (fl > 40) g += ((((fl - 40) * (iabs(du) * 256 / (r + 1))) >> 8) * ray) >> 8;
      }
      // maple's curl: stripes across the board that the light turns over
      if (crl) {
        const int32_t wv = WF[((yb >> 1) & 127) * 128 + ((x * 3) & 127)];
        g += ((((int32_t)SIN[(cph + wv * 6) & 4095] * crl) >> 14) * lsw) >> 16;
      }
      const int32_t kn = KN[p];
      if (kn) {
        if (kn >= 200) g = (g * (96 + ((kn - 200) << 2))) >> 8;  // a burl's pin knot
        else if (kn == 199) g = (g * 60) >> 8;  // the bark round a dead knot
        else {
          // a knot: darker, reddish, in rings of its own
          const int32_t ring = (SIN[(kn * 60) & 4095] >> 10) + 16;
          cr = (cr * (120 + ring)) >> 8;
          cg = (cg * (84 + ring)) >> 8;
          cb = (cb * (72 + ring)) >> 8;
        }
      }
      // the window on the left, the sheen of a fresh lane, the step down into a lane
      int32_t l = 226 - (((x - BX0) * 34) >> 6) + ldr + ((FRS[x] * 22) >> 8);
      if (x > BX0 && DEP[x] > DEP[x - 1] + 2) l -= 30;
      if (x < BX1 && DEP[x] > DEP[x + 1] + 2) l += 10;
      if (x == BX0) l += 14;
      else if (x == BX1) l -= 40;
      g = (g * l) >> 8;
      const int32_t R = (((cr * g) >> 8) * 256) >> 8, G = (((cg * g) >> 8) * LG) >> 8, B = (((cb * g) >> 8) * LB) >> 8;
      P[0] = (uint8_t)(R > 255 ? 255 : R);
      P[1] = (uint8_t)(G > 255 ? 255 : G);
      P[2] = (uint8_t)(B > 255 ? 255 : B);
    }
  }

  // the shaving rolling up ahead of the blade, and its shadow on the fresh face behind it
  if (sk && !sld) {
    const int32_t trav = (H + 2) * 16 - sby;
    int32_t cd = 28 + ((isqrt(trav << 4) * 3) >> 2);
    if (cd > 112) cd = 112;
    const int32_t yt = (sby - cd) >> 4, ye = sby >> 4;
    const int32_t er = COL[0], eg = COL[1], eb = COL[2];
    for (int32_t y = yt < 0 ? 0 : yt; y <= ye + 2 && y < H; y++) {
      for (int32_t x = sx0; x <= sx1; x++) {
        uint8_t* P = FB + (y * W + x) * 3;
        if (y > ye) {
          if (x > sx0 + 1) {
            P[0] = (uint8_t)((P[0] * 170) >> 8);
            P[1] = (uint8_t)((P[1] * 170) >> 8);
            P[2] = (uint8_t)((P[2] * 170) >> 8);
          }
          continue;
        }
        int32_t q = (sby - y * 16 - 8) * 256 / cd;
        q = q < 0 ? 0 : q > 256 ? 256 : q;
        const int32_t b = 150 + CYL[q] + (q > 128 ? 24 : 0) - (x == sx0 || x == sx1 ? 40 : 0);
        const int32_t R = (er * b) >> 8, G = (((eg * b) >> 8) * LG) >> 8, B = (((eb * b) >> 8) * LB) >> 8;
        P[0] = (uint8_t)(R > 255 ? 255 : R);
        P[1] = (uint8_t)(G > 255 ? 255 : G);
        P[2] = (uint8_t)(B > 255 ? 255 : B);
      }
    }
  }
  for (int y = 0; y < H; y++)
    for (int x = 0; x < W; x++) {
      const uint8_t* P = FB + (y * W + x) * 3;
      PFCanvas::setPixel(x, y, P[0], P[1], P[2]);
    }
  PFCanvas::present();
}
}  // namespace Shavings
