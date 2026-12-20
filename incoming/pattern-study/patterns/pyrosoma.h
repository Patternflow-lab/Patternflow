// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Pyrosoma
// Author:  patternflow-lab
// Lineage: original, pattern round 629
// Twin:    incoming/pattern-study/patterns/pyrosoma.js (the JavaScript is the source of truth)
// Round:   629
//
// The device's copy of Pyrosoma, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer. setup() builds a Bhaskara sine, an arcsine and
// two rim tables by an integer square root and the light's colours, and takes
// 48.5 KB from the heap in one piece: four values for each of the 2560 zooids,
// a byte more for each, the light one colony's zooids see and the frame. A
// step, every other tick, reads eight neighbours for each zooid of each
// colony. A frame fills the water (the sun's rays only past a quarter of the
// way to shallow) and then visits each colony row by row, only over the
// stretch of the row the tube can reach: for an LED on the tube, two table
// reads find the angle round it, and the light comes from the four zooids
// round that spot on the near wall and the nearest zooid on the far one. The
// first update() runs 720 ticks before the panel opens. No libm call runs
// after setup().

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

namespace Pyrosoma {
const char* NAME = "Pyrosoma";
const char* const KNOB_LABELS[4] = {"Kindle", "Colonies", "Rest", "Depth"};

constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = 64, H = 128, N = W * H;
constexpr int32_t TICK = 16667;  // 60 ticks a second
constexpr int32_t PRE = 720;     // ticks run before the panel opens: twelve seconds
constexpr int32_t NC = 5;        // most colonies
constexpr int32_t NS = 32, NT = 16, NZ = NS * NT;  // zooids along a colony and round it
constexpr int32_t LM = 96;       // the longest colony, LEDs
constexpr int32_t NRY = W + H / 4 + 1;

// the knobs' anchors at -1, 0 and 1
static const int32_t THA[3] = {2200, 1150, 520};  // the charge a zooid flashes at
static const int32_t RSA[3] = {12, 36, 120};      // steps a zooid rests after it flashes, thirty steps a second
static const int32_t DKA[3] = {48, 32, 12};       // how much of its light a zooid loses a step, of 256
static const int32_t XCA[3] = {0, 10, 40};        // the chance a bright colony sets off a near one, a step, of 256
static const int32_t BGT[9] = {0, 2, 6, 3, 14, 34, 26, 92, 150};     // the water at the top
static const int32_t BGB[9] = {0, 0, 1, 0, 3, 10, 6, 36, 76};        // and at the bottom
static const int32_t TNA[9] = {10, 6, 16, 62, 44, 84, 170, 120, 140};  // the tunic in that light
static const int32_t BAA[3] = {40, 104, 140};     // how much of the water the tunic hides, of 256
static const int32_t GGA[3] = {460, 400, 320};    // how bright the light shows against the water
static const int32_t RYA[3] = {0, -60, 200};      // the sun's rays, from a quarter of the way to shallow

// the colony's light, dark to brightest
static const int32_t GK[20] = {0, 0, 0, 0, 48, 0, 34, 50, 112, 0, 120, 150, 176, 30, 210, 200, 255, 170, 255, 235};

float kindleK = 0.0f, coloniesK = 2.0f, restK = 0.0f, depthK = 0.06f;  // where the Lab opens them

static int16_t SIN[4096];
static int16_t ASN[257], RIMG[257], RIMA[257];
static uint8_t GR[256 * 3];
static bool tablesBuilt = false;
static int16_t* L = nullptr;   // a zooid's light
static int16_t* D = nullptr;   // what drives the light up after a flash
static int16_t* Q = nullptr;   // the light it has seen
static int16_t* R = nullptr;   // steps left of its rest
static uint8_t* J = nullptr;   // how much more it needs than the others, of 512
static int32_t* NB = nullptr;  // the light each zooid of one colony sees
static uint8_t* FB = nullptr;  // the frame

static int32_t CX[NC], CY[NC];  // the middle of the colony, Q16
static int32_t HD[NC], HW[NC];  // which way its closed end points, Q8 of 4096 to the turn, and how fast that turns
static int32_t SP[NC];          // how far it swims a tick, Q16
static int32_t RO[NC], RW[NC];  // how far it has rolled, Q8 of 4096 to the turn, and how fast it rolls
static int32_t LN[NC];          // its length, LEDs
static int32_t RA[NC];          // its radius, Q8
static int32_t ZD[NC];          // how far from the eye, 0 near to 255 far
static int32_t MS[NC];          // zooid rows to an LED along it, Q16
static int32_t TT[NC];          // steps to the next touch
static int32_t EL[NC];          // all its light, the last step
static int32_t RB[NC * LM];     // its radius LED by LED along it, Q8
static int32_t IB[NC * LM];     // and one over that, Q24
static int32_t OR[NC];
static int32_t BG[H * 3];
static int32_t RY[NRY];

static int32_t init = 0, acc = 0, nc = 0;
static uint32_t tk = 0, rs = 1;
static int32_t k1 = 0, k2 = 512, k3 = 0, k4 = 15;

static int32_t knob256(float v, int32_t lo, int32_t hi) {
  const int32_t k = PFMath::ifloor(v * 256.0f);
  return k < lo ? lo : k > hi ? hi : k;
}
// a knob across three anchors at -1, 0 and 1 (v is Q8, -256..256)
static inline int32_t at3(const int32_t* A, int32_t v) {
  return v < 0 ? A[0] + (A[1] - A[0]) * (v + 256) / 256 : A[1] + (A[2] - A[1]) * v / 256;
}
// one channel of a colour given at the three anchors
static inline int32_t at3c(const int32_t* A, int32_t c, int32_t v) {
  const int32_t T[3] = {A[c], A[3 + c], A[6 + c]};
  return at3(T, v);
}
static inline int32_t iabs(int32_t v) { return v < 0 ? -v : v; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t COS(int32_t a) { return SIN[(a + 1024) & 4095]; }

// the square root of a non-negative integer, rounded down
static int32_t isqrt(int32_t n) {
  int32_t r = 0, b = 1 << 30;
  while (b > n) b >>= 2;
  while (b != 0) {
    if (n >= r + b) {
      n -= r + b;
      r = (r >> 1) + b;
    } else
      r >>= 1;
    b >>= 2;
  }
  return r;
}

static void tables() {
  if (tablesBuilt) return;
  if (!L) {
    uint8_t* m = (uint8_t*)PFMem::alloc((size_t)NC * NZ * 2 * 4 + (size_t)NC * NZ + (size_t)NZ * 4 + (size_t)N * 3);
    if (!m) return;
    L = (int16_t*)m;
    D = L + NC * NZ;
    Q = D + NC * NZ;
    R = Q + NC * NZ;
    J = (uint8_t*)(R + NC * NZ);
    NB = (int32_t*)(J + NC * NZ);
    FB = (uint8_t*)(NB + NZ);
  }
  // Bhaskara's sine, 4096 to the turn, Q14
  for (int32_t a = 0; a < 4096; a++) {
    const int32_t p = a & 2047, q = p * (2048 - p);
    const int32_t v = (int32_t)((int64_t)16 * q * 16384 / (20971520 - 4 * q));
    SIN[a] = (int16_t)(a < 2048 ? v : -v);
  }
  // where on the tube an LED looks: the angle round it, 4096 to the turn, from how far off the
  // middle line it sits (Q8); and how much brighter the light and the tunic are near the edge,
  // where the eye looks through more of the wall
  for (int32_t u = 0, a = 0; u <= 256; u++) {
    while (a < 1024 && SIN[a] < u * 64) a++;
    ASN[u] = (int16_t)a;
    const int32_t rim = 65536 / isqrt(65536 - u * u + 1500);
    const int32_t g = 170 + (((rim - 256) * 70) >> 8);
    RIMG[u] = (int16_t)(g > 480 ? 480 : g);
    const int32_t t = 90 + (((rim - 256) * 120) >> 8);
    RIMA[u] = (int16_t)(t > 256 ? 256 : t);
  }
  // the light's colours
  for (int32_t k = 0; k < 4; k++) {
    const int32_t a = GK[k * 4], b = GK[k * 4 + 4];
    for (int32_t v = a; v <= b; v++)
      for (int32_t c = 0; c < 3; c++) {
        const int32_t p = GK[k * 4 + 1 + c], q = GK[k * 4 + 5 + c];
        GR[v * 3 + c] = (uint8_t)(p + (q - p) * (v - a) / (b - a));
      }
  }
  memset(L, 0, (size_t)NC * NZ * 2 * 4 + (size_t)NC * NZ + (size_t)NZ * 4);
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

// a colony comes into the water: in lane i of n at the start, anywhere later
static void spawn(int32_t i, int32_t n, bool fresh) {
  const int32_t x = fresh ? 6 + 52 * (2 * i + 1) / (2 * n) - 4 + rndi(9) : 10 + rndi(45);
  CX[i] = x << 16;
  CY[i] = (24 + rndi(81)) << 16;
  const int32_t up = rndi(2);
  HD[i] = ((up ? 1024 : 3072) - 300 + rndi(601)) << 8;
  HW[i] = 0;
  SP[i] = 600 + rndi(1000);
  RO[i] = rndi(4096) << 8;
  const int32_t rw = 100 + rndi(250);
  RW[i] = rndi(2) ? rw : -rw;
  const int32_t z = rndi(256);
  ZD[i] = z;
  const int32_t f = 256 - ((z * 70) >> 8);
  int32_t ln = ((52 + rndi(45)) * f) >> 8;
  if (ln > LM) ln = LM;
  const int32_t ra = (((6 << 8) + rndi(3 << 8)) * f) >> 8;
  LN[i] = ln;
  RA[i] = ra;
  MS[i] = (NS << 16) / ln;
  TT[i] = 20 + rndi(120);
  EL[i] = 0;
  // a rounded closed end, then a tube that widens from three fifths to the whole radius at the
  // open end
  const int32_t r0 = (ra * 154) >> 8, cap = r0 >> 8;
  for (int32_t k = 0; k < LM; k++) {
    int32_t r = ra;
    if (k < cap) {
      const int32_t t = (((k << 8) + 128) << 8) / r0;
      const int32_t e = 256 - t;
      r = (r0 * isqrt(65536 - e * e)) >> 8;
    } else if (k < ln)
      r = r0 + (ra - r0) * (k - cap) / (ln - cap);
    if (r < 64) r = 64;
    RB[i * LM + k] = r;
    IB[i * LM + k] = (1 << 24) / r;
  }
  const int32_t b = i * NZ;
  for (int32_t k = 0; k < NZ; k++) {
    L[b + k] = 0;
    D[b + k] = 0;
    Q[b + k] = 0;
    R[b + k] = 0;
    J[b + k] = (uint8_t)rndi(256);
  }
}

// zooid k of colony c flashes, at full strength or a glimmer
static void flash(int32_t c, int32_t k, int32_t v, int32_t rest) {
  const int32_t p = c * NZ + k;
  if (R[p] > 0) return;
  D[p] = (int16_t)v;
  R[p] = (int16_t)(rest + (J[p] >> 5));
  Q[p] = 0;
}

// a patch three rows long and three zooids round, centred on row i and zooid j
static void touch(int32_t c, int32_t i, int32_t j, int32_t rest) {
  if (i < 1) i = 1;
  if (i > NS - 2) i = NS - 2;
  for (int32_t a = -1; a <= 1; a++)
    for (int32_t b = -1; b <= 1; b++) flash(c, (i + a) * NT + ((j + b) & 15), 255, rest);
}

static void step() {
  const int32_t thr = at3(THA, k1), rest = at3(RSA, k3), xc = at3(XCA, k1), dk = at3(DKA, k1);
  // while every colony is dark, the next brush comes at once
  int32_t all = 0;
  for (int32_t c = 0; c < nc; c++) all += EL[c];
  const int32_t hurry = all < nc * NZ * 24 ? 30 : 1;
  for (int32_t c = 0; c < nc; c++) {
    const int32_t base = c * NZ;
    // the light each zooid sees: its four neighbours twice, the four corners once
    for (int32_t i = 0; i < NS; i++) {
      const int32_t row = base + i * NT;
      for (int32_t j = 0; j < NT; j++) {
        const int32_t jl = (j + 15) & 15, jr = (j + 1) & 15;
        int32_t n = 2 * (L[row + jl] + L[row + jr]);
        if (i > 0) n += 2 * L[row - NT + j] + L[row - NT + jl] + L[row - NT + jr];
        if (i < NS - 1) n += 2 * L[row + NT + j] + L[row + NT + jl] + L[row + NT + jr];
        NB[i * NT + j] = n;
      }
    }
    int32_t el = 0;
    for (int32_t k = 0; k < NZ; k++) {
      const int32_t p = base + k;
      if (R[p] > 0) {
        R[p]--;
        Q[p] = 0;
      } else {
        const int32_t q = Q[p] - (Q[p] >> 2) + NB[k];
        if (q > thr + ((thr * J[p]) >> 9)) {
          D[p] = 255;
          R[p] = (int16_t)(rest + (J[p] >> 5));
          Q[p] = 0;
        } else
          Q[p] = (int16_t)q;
      }
      const int32_t d = D[p];
      int32_t l = L[p];
      if (d > l) l += (d - l) >> 1;
      l -= (l * dk) >> 8;
      L[p] = (int16_t)l;
      D[p] = (int16_t)(d - (d >> 3));
      el += l;
    }
    EL[c] = el;
    // a glimmer somewhere, and now and then something brushes the colony
    if (rndi(8) == 0) flash(c, rndi(NZ), 120, rest);
    TT[c] -= hurry;
    if (TT[c] <= 0) {
      const int32_t ti = rndi(NS);
      touch(c, ti, rndi(NT), rest);
      TT[c] = 40 + rndi(120);
    }
  }
  // a colony alight sets off the colonies near it, on the side that faces it
  for (int32_t c = 0; c < nc; c++) {
    if (EL[c] < NZ * 40) continue;
    for (int32_t e = 0; e < nc; e++) {
      if (e == c) continue;
      const int32_t vx = (CX[c] - CX[e]) >> 8, vy = (CY[c] - CY[e]) >> 8;
      if (iabs(vx) + iabs(vy) > 40 << 8) continue;
      if (rndi(256) >= xc) continue;
      const int32_t h = HD[e] >> 8, ln = LN[e];
      const int32_t ax = -COS(h), ay = -SIN[h];
      // from the closed end of e to the middle of c, Q8
      const int32_t tx = vx - ((COS(h) * ln) >> 7), ty = vy - ((SIN[h] * ln) >> 7);
      int32_t sl = (tx * ax + ty * ay) >> 22;
      if (sl < 1) sl = 1;
      if (sl > ln - 2) sl = ln - 2;
      const int32_t dd = ty * ax - tx * ay;
      const int32_t ph = dd > 0 ? 1024 : 3072;
      touch(e, (sl * MS[e]) >> 16, ((ph + (RO[e] >> 8)) & 4095) >> 8, rest);
    }
  }
}

static void tick() {
  for (int32_t c = 0; c < nc; c++) {
    // a slow wander, turned back towards the middle near the edges
    int32_t hw = HW[c] + rndi(33) - 16;
    hw -= hw >> 6;
    const int32_t x = CX[c] >> 16, y = CY[c] >> 16;
    if (x < 14 || x > 50 || y < 30 || y > 98) {
      const int32_t h = HD[c] >> 8;
      const int32_t vx = (32 << 8) - (CX[c] >> 8), vy = (64 << 8) - (CY[c] >> 8);
      const int32_t cr = (COS(h) >> 4) * vy - (SIN[h] >> 4) * vx;
      hw += cr > 0 ? 24 : -24;
    }
    if (hw > 300) hw = 300;
    if (hw < -300) hw = -300;
    HW[c] = hw;
    HD[c] = (HD[c] + hw) & 1048575;
    const int32_t h = HD[c] >> 8;
    int32_t cx = CX[c] + ((COS(h) * SP[c]) >> 14), cy = CY[c] + ((SIN[h] * SP[c]) >> 14);
    if (cx < -24 * 65536) cx = -24 * 65536;
    if (cx > 88 << 16) cx = 88 << 16;
    if (cy < -24 * 65536) cy = -24 * 65536;
    if (cy > 152 << 16) cy = 152 << 16;
    CX[c] = cx;
    CY[c] = cy;
    RO[c] = (RO[c] + RW[c]) & 1048575;
  }
  if ((tk & 1) == 0) step();
  tk++;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &kindleK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &coloniesK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &restK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &depthK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!tablesBuilt || !L) return;
  k1 = knob256(kindleK, -256, 256);
  k2 = knob256(coloniesK, 0, 1024);
  k3 = knob256(restK, -256, 256);
  k4 = knob256(depthK, -256, 256);
  const int32_t n = 1 + ((k2 + 128) >> 8);
  if (!init) {
    rs = rnd32() | 1u;
    rs ^= rnd32() & 0xffff0000u;
    if (rs == 0) rs = 1;
    for (int32_t i = 0; i < n; i++) spawn(i, n, true);
    nc = n;
    init = 1;
    for (int32_t t = 0; t < PRE; t++) tick();
  }
  if (n != nc) {
    for (int32_t i = nc; i < n; i++) spawn(i, n, false);
    nc = n;
  }
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  acc += us;
  while (acc >= TICK) {
    acc -= TICK;
    tick();
  }
}

// the light of colony base at zooid row iq and angle jq, both Q8, between the four zooids round it
static inline int32_t bil(int32_t base, int32_t iq, int32_t jq) {
  const int32_t i0 = iq >> 8, fi = iq & 255, j0 = jq >> 8, fj = jq & 255, j1 = (j0 + 1) & 15;
  const int32_t r0 = base + i0 * NT, r1 = r0 + NT;
  const int32_t a = L[r0 + j0] * (256 - fj) + L[r0 + j1] * fj;
  const int32_t b = L[r1 + j0] * (256 - fj) + L[r1 + j1] * fj;
  return (a * (256 - fi) + b * fi) >> 16;
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!tablesBuilt || !L || !init) {
    for (int32_t p = 0; p < N; p++) PFCanvas::setPixel(p & 63, p >> 6, 0, 0, 0);
    PFCanvas::present();
    return;
  }
  // the water, lighter towards the top, and the sun's rays when it is shallow
  for (int32_t c = 0; c < 3; c++) {
    const int32_t t = at3c(BGT, c, k4), b = at3c(BGB, c, k4);
    for (int32_t y = 0; y < H; y++) BG[y * 3 + c] = b + (t - b) * (H - 1 - y) / (H - 1);
  }
  const int32_t ry = at3(RYA, k4);
  if (ry > 0) {
    for (int32_t p = 0; p < NRY; p++) {
      const int32_t v = SIN[(p * 110 + tk * 7) & 4095] + SIN[(p * 47 - tk * 5 + 1000) & 4095];
      RY[p] = v > 8000 ? ((((v - 8000) >> 7) * ry) >> 8) : 0;
    }
    for (int32_t y = 0; y < H; y++) {
      const int32_t fy = 256 - 2 * y;
      for (int32_t x = 0; x < W; x++) {
        const int32_t o = (y * W + x) * 3;
        const int32_t r = (RY[x + (y >> 2)] * fy) >> 8;
        const int32_t a = BG[y * 3] + (r >> 2), g = BG[y * 3 + 1] + (r >> 1), b = BG[y * 3 + 2] + r;
        FB[o] = (uint8_t)(a > 255 ? 255 : a);
        FB[o + 1] = (uint8_t)(g > 255 ? 255 : g);
        FB[o + 2] = (uint8_t)(b > 255 ? 255 : b);
      }
    }
  } else
    for (int32_t y = 0; y < H; y++) {
      const uint8_t a = (uint8_t)BG[y * 3], g = (uint8_t)BG[y * 3 + 1], b = (uint8_t)BG[y * 3 + 2];
      for (int32_t o = y * W * 3; o < (y + 1) * W * 3; o += 3) {
        FB[o] = a;
        FB[o + 1] = g;
        FB[o + 2] = b;
      }
    }
  const int32_t tr = at3c(TNA, 0, k4), tg = at3c(TNA, 1, k4), tb = at3c(TNA, 2, k4);
  const int32_t ba = at3(BAA, k4), gg = at3(GGA, k4);
  // far colonies first
  for (int32_t c = 0; c < nc; c++) {
    int32_t k = c;
    while (k > 0 && ZD[OR[k - 1]] < ZD[c]) {
      OR[k] = OR[k - 1];
      k--;
    }
    OR[k] = c;
  }
  for (int32_t n = 0; n < nc; n++) {
    const int32_t c = OR[n];
    const int32_t h = HD[c] >> 8, ln = LN[c], ra = RA[c], ms = MS[c], ro = RO[c] >> 8;
    const int32_t base = c * NZ, rb = c * LM;
    const int32_t zg = (gg * (256 - ((ZD[c] * 120) >> 8))) >> 8;
    const int32_t ax = -COS(h), ay = -SIN[h];
    const int32_t tx = (CX[c] >> 8) + ((COS(h) * ln) >> 7), ty = (CY[c] >> 8) + ((SIN[h] * ln) >> 7);
    const int32_t mx = tx + ((ax * ln) >> 6), my = ty + ((ay * ln) >> 6);
    const int32_t pad = (ra >> 7) + 2;
    int32_t x0 = ((tx < mx ? tx : mx) >> 8) - pad, x1 = ((tx > mx ? tx : mx) >> 8) + pad;
    int32_t y0 = ((ty < my ? ty : my) >> 8) - pad, y1 = ((ty > my ? ty : my) >> 8) + pad;
    if (x0 < 0) x0 = 0;
    if (y0 < 0) y0 = 0;
    if (x1 > W - 1) x1 = W - 1;
    if (y1 > H - 1) y1 = H - 1;
    const int32_t lim = ln << 8;
    const int32_t gx = ax * 256, gy = ay * 256, wr = (ra + 256) << 14, wl = (ln + 1) << 22, w0 = -(1 << 22);
    for (int32_t y = y0; y <= y1; y++) {
      const int32_t dy = (y << 8) + 128 - ty;
      const int32_t dx = (x0 << 8) + 128 - tx;
      const int32_t S0 = dx * ax + dy * ay, D0 = dy * ax - dx * ay;
      // only the stretch of the row the tube can reach: from an LED before the closed end to an
      // LED past the open one, and no farther off the middle line than the widest radius and an LED
      int32_t ka = 0, kb = x1 - x0;
      if (gx > 0) {
        ka = imax(ka, (w0 - S0) / gx - 1);
        kb = imin(kb, (wl - S0) / gx + 1);
      } else if (gx < 0) {
        ka = imax(ka, (wl - S0) / gx - 1);
        kb = imin(kb, (w0 - S0) / gx + 1);
      } else if (S0 < w0 || S0 > wl)
        continue;
      if (gy > 0) {
        ka = imax(ka, (D0 - wr) / gy - 1);
        kb = imin(kb, (D0 + wr) / gy + 1);
      } else if (gy < 0) {
        ka = imax(ka, (-wr - D0) / -gy - 1);
        kb = imin(kb, (wr - D0) / -gy + 1);
      } else if (D0 < -wr || D0 > wr)
        continue;
      int32_t S = S0 + ka * gx, Dd = D0 - ka * gy;
      for (int32_t x = x0 + ka; x <= x0 + kb; x++, S += gx, Dd -= gy) {
        const int32_t s8 = S >> 14;
        if (s8 < 0 || s8 >= lim) continue;
        const int32_t si = s8 >> 8, r = RB[rb + si], d8 = Dd >> 14;
        if (d8 >= r || d8 <= -r) continue;
        const int32_t u = (d8 * IB[rb + si]) >> 16, au = u < 0 ? -u : u;
        const int32_t ph = u < 0 ? -ASN[au] : ASN[au];
        int32_t iq = (s8 * ms) >> 16;
        if (iq > (NS - 1) * 256 - 1) iq = (NS - 1) * 256 - 1;
        const int32_t jf = (ph + ro) & 4095, jb = (2048 - ph + ro) & 4095;
        // the far wall, seen through the near one, from its nearest zooid
        const int32_t f = bil(base, iq, jf), bk = L[base + ((iq + 128) >> 8) * NT + (((jb + 128) >> 8) & 15)];
        // the light sits in the zooids, a little brighter at each one
        const int32_t ti = iabs((iq & 255) - 128), tj = iabs((jf & 255) - 128);
        const int32_t dw = (ti * tj) >> 6;
        const int32_t fl = (f * (110 + ((dw * 146) >> 8))) >> 8;
        int32_t g = ((fl + ((bk * 128) >> 8)) * RIMG[au]) >> 8;
        g = (g * zg) >> 8;
        if (g > 255) g = 255;
        const int32_t al = (ba * RIMA[au]) >> 8;
        const int32_t o = (y * W + x) * 3, gc = g * 3;
        const int32_t a = FB[o] + (((tr - FB[o]) * al) >> 8) + GR[gc];
        const int32_t b = FB[o + 1] + (((tg - FB[o + 1]) * al) >> 8) + GR[gc + 1];
        const int32_t e = FB[o + 2] + (((tb - FB[o + 2]) * al) >> 8) + GR[gc + 2];
        FB[o] = (uint8_t)(a > 255 ? 255 : a < 0 ? 0 : a);
        FB[o + 1] = (uint8_t)(b > 255 ? 255 : b < 0 ? 0 : b);
        FB[o + 2] = (uint8_t)(e > 255 ? 255 : e < 0 ? 0 : e);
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
}  // namespace Pyrosoma
