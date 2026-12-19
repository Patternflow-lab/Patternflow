// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Jwibul
// Author:  patternflow-lab
// Lineage: jwibulnori, the fire-can game of Daeboreum, the first full moon of the lunar year in Korea; original, pattern round 622
// Twin:    incoming/pattern-study/patterns/jwibul.js (the JavaScript is the source of truth)
// Round:   622
//
// The device's copy of Jwibul, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer. setup() builds a Bhaskara sine, the coals'
// colours, the fall of a can's light and the soft dots the paths are drawn
// with, and takes about 122 KB from the heap in one piece: each LED's colour
// under the moon and how much light it gives back, the cans' light on the
// ground, the frame before it is clipped, the field's fuel and fire, and the
// sparks. A tick moves every can on its wire, every spark and every can let
// go, and every fourth tick burns the field. A frame adds each can's light
// only over the rows and columns it reaches, lays the field and the fire,
// darkens the children, and stamps the sparks, the flames and the paths the
// eye keeps. The first update() runs 3600 ticks before the panel opens. No
// libm call runs after setup().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace Jwibul {
const char* NAME = "Jwibul";
const char* const KNOB_LABELS[4] = {"Stamina", "Cans", "Stubble", "Swing"};

constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = 64, H = 128, N = W * H;
constexpr int32_t TICK = 8333;  // 120 ticks a second
constexpr int32_t PRE = 3600;   // ticks the children have been out before the panel opens: thirty seconds
constexpr int32_t HZ = 8;       // the horizon's row
constexpr int32_t FQ = 1280;    // the lens: 80 LEDs to the metre at a metre's distance, Q4
constexpr int32_t HC = 1536;    // the eye's height over the field, Q8 metres
constexpr int32_t NK = 9;       // children at most
constexpr int32_t NS = 384;     // sparks at most
constexpr int32_t NG = 6;       // cans let go at most
constexpr int32_t TL = 40;      // the ticks of a can's path the eye keeps
constexpr int32_t GW = 64, GH = 64, GN = GW * GH;  // the field's grid of half-metre cells
constexpr int32_t GU0 = -4096, GV0 = 1024;  // its near left corner, Q8 m
constexpr int32_t LAY = 2000;   // LEDs of the field laid again a frame, at most
constexpr int32_t LR2 = 1048576;  // how far a can's light reaches, squared, Q16 square metres

// the knobs' anchors at -1, 0 and 1
static const int32_t KIDS[5] = {1, 2, 4, 6, 9};
static const int32_t DPA[3] = {300, 960, 3600};  // how long a child pumps, ticks
static const int32_t DRA[3] = {840, 480, 120};   // and rests
static const int32_t KPA[3] = {190, 256, 300};   // how hard, of 256
static const int32_t IGS[3] = {0, 500, 7000};    // a hot spark's chance to light grass where it lands, of 65536
static const int32_t IGC[3] = {0, 500, 5000};    // a fallen can's, every fire step
static const int32_t SPA[3] = {16, 600, 3200};   // a fire's chance to catch the next cell, every step
static const int32_t HDA[3] = {16, 8, 5};        // how fast a fire dies, every step
static const int32_t BTA[3] = {0, 170, 887};     // how far the circles tip from upright, of 4096 a turn
static const int32_t YSA[3] = {0, 800, 300};     // how far they turn from facing us
static const int32_t WARM[3] = {255, 128, 44};   // the coals' light on the straw
static const int32_t FRK[9] = {30, 140, 80, 200, 10, 110, 170, 55, 235};  // the children's depths

// the levee lines
constexpr int32_t LEU = 3584, LEV = 3072, LEW = 90;
constexpr int32_t LOU = 1100, LOV = 2300;

float staminaK = 0.0f, cansK = 2.0f, stubbleK = 0.0f, swingK = 0.06f;  // where the Lab opens them

static int16_t SIN[4096];
static uint8_t HEAT[768];
static int16_t FALL[256];
static int16_t KS[16 * 25], KB[16 * 25], KH[81];
static int16_t SIL[64];
static bool tablesBuilt = false;

// the heap block
static uint8_t* BASE = nullptr;  // each LED under the moon alone
static uint8_t* ALB = nullptr;   // and how much it gives back
static uint16_t* LB = nullptr;   // the cans' light on the ground
static uint16_t* FB = nullptr;   // the frame
static uint8_t* F = nullptr;     // the field's fuel
static uint8_t* FM = nullptr;    // the fuel it grows back to
static uint8_t* HT = nullptr;    // and fire
static uint8_t* LF = nullptr;    // how much is left, of 255
static uint8_t* Q = nullptr;     // and whether the cell is anything but grass
static uint8_t* GB = nullptr;    // the field as the moon and the fire leave it
static uint8_t* GL = nullptr;    // and what it gives back
static int32_t* SU = nullptr;    // the sparks, Q12 m
static int32_t* SH = nullptr;
static int32_t* SV = nullptr;
static int32_t* SVU = nullptr;   // Q16 m a tick
static int32_t* SVH = nullptr;
static int32_t* SVV = nullptr;
static int16_t* SA = nullptr;    // age, life, heat at birth
static int16_t* SL = nullptr;
static int16_t* ST = nullptr;

static int32_t init = 0, acc = 0;
static uint32_t tc = 0, rs = 1;
static int32_t k1 = 0, k2 = 512, k3 = 0, k4 = 15, nk = 4;
// the children
static int32_t KU[NK], KV[NK], KTU[NK], KTV[NK], KBV[NK], KW[NK];
static int32_t KR[NK], KG[NK], KP[NK], KY[NK], KSD[NK];
static int32_t PH[NK], OM[NK], EM[NK], ET[NK], EF[NK], T[NK], SE[NK], RW[NK];
static int32_t CU[NK], CH[NK], CV[NK], VU[NK], VH[NK], VV[NK];
static int32_t TX[NK * TL], TY[NK * TL], TP[NK], TN[NK];
// the cans let go
static int32_t GA[NG], GR[NG], GXU[NG], GXH[NG], GXV[NG], GVU[NG], GVH[NG], GVV[NG], GT[NG], GSE[NG];
static int32_t ns = 0, fstep = 0, ly0 = 0, ly1 = 0;
// the picture
static int32_t VR[H], DUX[H], U0[H];
static int32_t RB[GH];  // how many cells burn in each row of the grid
static int32_t RD0[GH], RD1[GH];  // the cells in each row that changed since the last frame
static int32_t wv = 0, roll = 0;  // how far the wind has carried the clouds, Q8 m, and the rows laid again in turn
static int32_t MR[H];             // the moon on each row through the clouds
static int32_t DX0[H], DX1[H], rp = 0;  // each row's LEDs waiting to be laid, and the row to start at
static int32_t gbok = 0;  // whether the field has been drawn at all
static int32_t PX[2];

static int32_t knob256(float v, int32_t lo, int32_t hi) {
  const int32_t k = PFMath::ifloor(v * 256.0f);
  return k < lo ? lo : k > hi ? hi : k;
}
// a knob across three anchors at -1, 0 and 1 (v is Q8, -256..256)
static inline int32_t at3(const int32_t* A, int32_t v) {
  return v < 0 ? A[0] + (A[1] - A[0]) * (v + 256) / 256 : A[1] + (A[2] - A[1]) * v / 256;
}
static inline int32_t COS(int32_t a) { return SIN[(a + 1024) & 4095]; }
static inline int32_t iabs(int32_t v) { return v < 0 ? -v : v; }
static inline int32_t clampi(int32_t v, int32_t lo, int32_t hi) { return v < lo ? lo : v > hi ? hi : v; }
static inline int32_t fdiv(int32_t a, int32_t b) { return a >= 0 ? a / b : -((-a + b - 1) / b); }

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

static void tables() {
  if (tablesBuilt) return;
  if (!BASE) {
    const size_t sz = (size_t)N * 3 * 2 + (size_t)N * 2 + (size_t)N * 2 + (size_t)N * 3 * 2 + (size_t)GN * 5 + (size_t)NS * 4 * 6 + (size_t)NS * 2 * 3;
    uint8_t* m = (uint8_t*)PFMem::alloc(sz);
    if (!m) return;
    SU = (int32_t*)m;
    SH = SU + NS;
    SV = SH + NS;
    SVU = SV + NS;
    SVH = SVU + NS;
    SVV = SVH + NS;
    LB = (uint16_t*)(SVV + NS);
    FB = LB + N;
    SA = (int16_t*)(FB + N * 3);
    SL = SA + NS;
    ST = SL + NS;
    BASE = (uint8_t*)(ST + NS);
    ALB = BASE + N * 3;
    F = ALB + N;
    FM = F + GN;
    HT = FM + GN;
    LF = HT + GN;
    Q = LF + GN;
    GB = Q + GN;
    GL = GB + N * 3;
  }
  // Bhaskara's sine, 4096 to the turn, Q14
  for (int32_t a = 0; a < 4096; a++) {
    const int32_t p = a & 2047, q = p * (2048 - p);
    const int32_t v = (int32_t)((int64_t)16 * q * 16384 / (20971520 - 4 * q));
    SIN[a] = (int16_t)(a < 2048 ? v : -v);
  }
  // coals by heat, 0..255: dull red, orange, yellow, white
  {
    static const int32_t A[7][4] = {
        {0, 26, 2, 0}, {48, 104, 10, 0}, {96, 196, 38, 4}, {144, 255, 96, 14},
        {192, 255, 166, 54}, {232, 255, 218, 132}, {255, 255, 244, 206},
    };
    for (int32_t t = 0; t < 256; t++) {
      int32_t k = 0;
      while (k < 7 - 2 && t > A[k + 1][0]) k++;
      const int32_t f = (t - A[k][0]) * 256 / (A[k + 1][0] - A[k][0]);
      for (int32_t c = 0; c < 3; c++) HEAT[t * 3 + c] = (uint8_t)(A[k][c + 1] + (((A[k + 1][c + 1] - A[k][c + 1]) * f) >> 8));
    }
  }
  for (int32_t q = 0; q < 256; q++) FALL[q] = (int16_t)((256 * 24 / (24 + q)) * (255 - q) / 255);
  for (int32_t sy = 0; sy < 4; sy++)
    for (int32_t sx = 0; sx < 4; sx++)
      for (int32_t j = 0; j < 5; j++)
        for (int32_t i = 0; i < 5; i++) {
          const int32_t dx = (i - 2) * 16 + 8 - (sx * 4 + 2), dy = (j - 2) * 16 + 8 - (sy * 4 + 2);
          const int32_t d2 = dx * dx + dy * dy;
          const int32_t o = (sy * 4 + sx) * 25 + j * 5 + i;
          int32_t a = 256 - d2 * 256 / 400;
          KS[o] = (int16_t)(a > 0 ? (a * a) >> 8 : 0);
          a = 256 - d2 * 256 / 900;
          KB[o] = (int16_t)(a > 0 ? (a * a) >> 8 : 0);
        }
  for (int32_t j = 0; j < 9; j++)
    for (int32_t i = 0; i < 9; i++) {
      const int32_t d2 = (i - 4) * (i - 4) + (j - 4) * (j - 4);
      const int32_t a = 256 - d2 * 256 / 21;
      KH[j * 9 + i] = (int16_t)(a > 0 ? (a * a) >> 9 : 0);
    }
  for (int32_t k = 0; k < 64; k++) {
    const int32_t hh = k * 333 / 64;
    int32_t w = 0;
    if (hh < 120) w = 26 + hh * 6 / 120;
    else if (hh < 250) w = 38 + (hh - 120) * 10 / 130;
    else if (hh < 266) w = 20;
    else {
      const int32_t d = hh - 299;
      const int32_t r2 = 33 * 33 - d * d;
      w = r2 > 0 ? isqrt(r2) : 0;
    }
    SIL[k] = (int16_t)w;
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
  return rs;
}
static inline int32_t rndi(int32_t k) { return (int32_t)(((rnd() >> 16) * (uint32_t)k) >> 16); }

void setup() { tables(); }

// a point in the field to the panel, Q8 m in, Q4 out; false behind the eye
static bool proj(int32_t u, int32_t h, int32_t v) {
  if (v < 256) return false;
  PX[0] = 512 + FQ * u / v;
  PX[1] = HZ * 16 + FQ * (HC - h) / v;
  return true;
}

// how much of the band [a, b] (Q8 m) lies on a bank, of 256
static int32_t bankCover(int32_t a, int32_t b, int32_t sp, int32_t off) {
  if (b - a > sp) return LEW * 2 * 256 / sp;
  int32_t k = fdiv(a - off + LEW, sp);
  int32_t cov = 0;
  for (int32_t n = 0; n < 3; n++, k++) {
    const int32_t c = off + k * sp, lo = c - LEW, hi = c + LEW;
    const int32_t ov = (b < hi ? b : hi) - (a > lo ? a : lo);
    if (ov > 0) cov += ov;
  }
  const int32_t w = b - a > 1 ? b - a : 1;
  const int32_t r = cov * 256 / w;
  return r > 256 ? 256 : r;
}

// value noise over the grid's cells, on a lattice of L cells, -127..127
static int32_t cellNoise(int32_t i, int32_t j, int32_t L, int32_t salt) {
  const int32_t a = i / L, b = j / L;
  const int32_t fx = (i - a * L) * 256 / L, fy = (j - b * L) * 256 / L;
  const int32_t p00 = hsh(a, b, salt), p10 = hsh(a + 1, b, salt), p01 = hsh(a, b + 1, salt), p11 = hsh(a + 1, b + 1, salt);
  const int32_t pa = p00 + (((p10 - p00) * fx) >> 8), pb = p01 + (((p11 - p01) * fx) >> 8);
  return pa + (((pb - pa) * fy) >> 8);
}

static void build() {
  for (int32_t y = 0; y < H; y++) {
    DX0[y] = W;
    DX1[y] = -1;
  }
  for (int32_t j = 0; j < GH; j++) {
    RD0[j] = GW;
    RD1[j] = -1;
  }
  for (int32_t y = 0; y < H; y++) {
    const int32_t dy = y * 16 + 8 - HZ * 16;
    int32_t v = dy > 0 ? FQ * HC / dy : 30720;
    if (v > 30720) v = 30720;
    VR[y] = v;
    DUX[y] = v * 16 / FQ;
    U0[y] = (8 - 512) * v / FQ;
  }
  // the hills
  for (int32_t x = 0; x < W; x++) {
    const int32_t a = hsh(x >> 3, 0, 11), b = hsh((x >> 3) + 1, 0, 11), f = (x & 7) * 32;
    const int32_t c = hsh(x >> 1, 1, 12);
    const int32_t ridge = 64 + ((a * (256 - f) + b * f) >> 9) + (c >> 4);
    for (int32_t y = 0; y <= HZ; y++) {
      const int32_t o = (y * W + x) * 3;
      int32_t r = 8 + y * 14 / HZ, g = 10 + y * 16 / HZ, bb = 30 + y * 26 / HZ;
      if (y * 16 + 8 >= ridge) {
        const int32_t d = y * 16 + 8 - ridge;
        r = 9;
        g = 11;
        bb = 20 + (d < 16 ? 4 : 0);
      }
      BASE[o] = (uint8_t)r;
      BASE[o + 1] = (uint8_t)g;
      BASE[o + 2] = (uint8_t)bb;
      ALB[y * W + x] = 0;
    }
  }
  // a village's lights
  for (int32_t n = 0; n < 7; n++) {
    const int32_t x = 3 + (hsh(n, 2, 13) + 127) * 58 / 254, y = HZ - 1 + (n & 1);
    const int32_t o = (y * W + x) * 3;
    BASE[o] = 150;
    BASE[o + 1] = 96;
    BASE[o + 2] = 34;
    if (x + 1 < W) {
      BASE[o + 3] = 54;
      BASE[o + 4] = 32;
      BASE[o + 5] = 12;
    }
  }
  // the field under the moon
  for (int32_t y = HZ + 1; y < H; y++) {
    const int32_t v = VR[y];
    const int32_t dyt = y * 16 - HZ * 16, dyb = dyt + 16;
    const int32_t vt = dyt > 0 ? FQ * HC / dyt : 61440, vb = FQ * HC / dyb;
    const int32_t rowBank = bankCover(vb, vt > 61440 ? 61440 : vt, LEV, LOV);
    const int32_t nearK = v < 3584 ? 256 - v * 256 / 3584 : 0;
    int32_t haze = v > 3840 ? (v - 3840) * 256 / 15360 : 0;
    if (haze > 256) haze = 256;
    for (int32_t x = 0; x < W; x++) {
      const int32_t u = U0[y] + x * DUX[y];
      const int32_t colBank = bankCover(u - (DUX[y] >> 1), u + (DUX[y] >> 1), LEU, LOU);
      int32_t bank = rowBank + colBank;
      if (bank > 256) bank = 256;
      const int32_t pu = (u + 65536) >> 8, pv = v >> 8;
      const int32_t fu = ((u + 65536) % 768) * 256 / 768;
      const int32_t iu = pu / 3, iv = pv / 3, fv = (v % 768) * 256 / 768;
      const int32_t p00 = hsh(iu, iv, 3), p10 = hsh(iu + 1, iv, 3), p01 = hsh(iu, iv + 1, 3), p11 = hsh(iu + 1, iv + 1, 3);
      const int32_t pa = p00 + (((p10 - p00) * fu) >> 8), pb = p01 + (((p11 - p01) * fu) >> 8);
      const int32_t patch = pa + (((pb - pa) * fv) >> 8);
      const int32_t tuft = (hsh((u + 65536) / 80, v / 80, 5) * nearK) >> 8;
      const int32_t sr = 50 + (patch >> 4) + (tuft >> 4), sg = 52 + (patch >> 4) + (tuft >> 4), sb = 58 + (patch >> 5) + (tuft >> 5);
      const int32_t lr = 26, lg = 31, lb = 32;
      int32_t r = sr + (((lr - sr) * bank) >> 8), g = sg + (((lg - sg) * bank) >> 8), b = sb + (((lb - sb) * bank) >> 8);
      r += ((24 - r) * haze) >> 8;
      g += ((30 - g) * haze) >> 8;
      b += ((50 - b) * haze) >> 8;
      const int32_t o = (y * W + x) * 3;
      BASE[o] = (uint8_t)clampi(r, 0, 255);
      BASE[o + 1] = (uint8_t)clampi(g, 0, 255);
      BASE[o + 2] = (uint8_t)clampi(b, 0, 255);
      ALB[y * W + x] = (uint8_t)clampi(150 + (patch >> 2) - ((bank * 70) >> 8) - ((haze * 100) >> 8), 0, 255);
    }
  }
  // the grid's fuel
  for (int32_t j = 0; j < GH; j++)
    for (int32_t i = 0; i < GW; i++) {
      const int32_t u = GU0 + i * 128 + 64, v = GV0 + j * 128 + 64;
      int32_t du = (u - LOU) % LEU;
      if (du < 0) du += LEU;
      if (du > LEU >> 1) du = LEU - du;
      int32_t dv = (v - LOV) % LEV;
      if (dv < 0) dv += LEV;
      if (dv > LEV >> 1) dv = LEV - dv;
      const int32_t c = j * GW + i;
      int32_t fm = 90 + (((hsh(i, j, 14) + 127) * 50) >> 8);
      const int32_t wet = cellNoise(i, j, 7, 9) + (cellNoise(i, j, 3, 10) >> 1);
      if (du < 128 || dv < 128) fm = 230;
      else if (wet < -45) fm = 0;
      FM[c] = (uint8_t)fm;
      F[c] = (uint8_t)fm;
      LF[c] = 255;
      Q[c] = 0;
    }
}

static int32_t bandV(int32_t fr) {
  const int32_t yf = 2176 - ((fr * fr) >> 8) * 1664 / 256;
  return (FQ * HC / (yf - HZ * 16)) << 4;
}
static inline int32_t lateral(int32_t v) { return v * 9 / 20 - 2458; }

static void placeKid(int32_t i) {
  const int32_t v = bandV(FRK[i] + rndi(20));
  const int32_t lim = lateral(v);
  const int32_t u = lim > 0 ? (rndi(4097) - 2048) * lim / 2048 : 0;
  KU[i] = KTU[i] = u;
  KBV[i] = KV[i] = KTV[i] = v;
  KW[i] = 240 + rndi(1800);
}

static void newKidCan(int32_t i) {
  PH[i] = 0;
  OM[i] = 0;
  T[i] = 500;
  EM[i] = 1;
  ET[i] = 600 + rndi(600);
}

static void addSpark(int32_t u, int32_t h, int32_t v, int32_t vu, int32_t vh, int32_t vv, int32_t t) {
  if (ns >= NS) return;
  const int32_t n = ns++;
  SU[n] = u;
  SH[n] = h;
  SV[n] = v;
  SVU[n] = vu;
  SVH[n] = vh;
  SVV[n] = vv;
  SA[n] = 0;
  SL[n] = (int16_t)(24 + rndi(60));
  ST[n] = (int16_t)t;
}

// a cell the frame has to draw again
static inline void mark(int32_t c) {
  const int32_t j = c >> 6, i = c & 63;
  if (i < RD0[j]) RD0[j] = i;
  if (i > RD1[j]) RD1[j] = i;
}

// a cell catches
static void ignite(int32_t c, int32_t h) {
  HT[c] = (uint8_t)h;
  RB[c >> 6]++;
  mark(c);
  Q[c] = (uint8_t)((255 - LF[c]) | h);
}

static void fire() {
  fstep++;
  const int32_t spa = at3(SPA, k3), hd = at3(HDA, k3), igc = at3(IGC, k3);
  if (igc > 0)
    for (int32_t g = 0; g < NG; g++) {
      if (GA[g] != 2) continue;
      const int32_t ci = (GXU[g] - (GU0 * 16)) >> 11, cj = (GXV[g] - (GV0 * 16)) >> 11;
      if (ci < 0 || ci >= GW || cj < 0 || cj >= GH) continue;
      const int32_t c = cj * GW + ci;
      if (HT[c] == 0 && F[c] > 16 && rndi(65536) < ((igc * GT[g]) >> 12)) ignite(c, 64);
    }
  for (int32_t j = 0; j < GH; j++) {
    if (RB[j] == 0) continue;
    for (int32_t c = j * GW; c < j * GW + GW; c++) {
      int32_t h = HT[c];
      if (h == 0) continue;
      const int32_t h0 = h, l0 = LF[c];
      int32_t f = F[c];
      const int32_t burn = f > 2 ? 2 : f;
      f -= burn;
      F[c] = (uint8_t)f;
      LF[c] = (uint8_t)(FM[c] ? f * 255 / FM[c] : 255);
      h += burn * 10 - hd - (f == 0 ? 12 : 0);
      h = h < 0 ? 0 : h > 255 ? 255 : h;
      HT[c] = (uint8_t)h;
      if (h == 0) RB[j]--;
      Q[c] = (uint8_t)((255 - LF[c]) | h);
      if (h == 0 || ((h0 ^ h) >> 3) != 0 || ((l0 ^ LF[c]) >> 3) != 0) mark(c);
      if (h > 40 && spa > 0) {
        const int32_t i = c & 63;
        for (int32_t n = 0; n < 4; n++) {
          const int32_t ii = n == 0 ? i - 1 : n == 1 ? i + 1 : i, jj = n == 2 ? j - 1 : n == 3 ? j + 1 : j;
          if (ii < 0 || ii >= GW || jj < 0 || jj >= GH) continue;
          const int32_t nb = jj * GW + ii;
          if (HT[nb] != 0 || F[nb] <= 16) continue;
          if (rndi(65536) < ((((h * spa) >> 8) * F[nb]) >> 8)) ignite(nb, 32);
        }
      }
    }
  }
  if ((fstep & 63) == 0)
    for (int32_t c = 0; c < GN; c++)
      if (HT[c] == 0 && F[c] < FM[c]) {
        F[c]++;
        const int32_t l0 = LF[c];
        LF[c] = (uint8_t)(F[c] * 255 / FM[c]);
        Q[c] = (uint8_t)(255 - LF[c]);
        if (LF[c] == 255 || ((l0 ^ LF[c]) >> 3) != 0) mark(c);
      }
}

static void tick() {
  tc++;
  wv += 4;
  const int32_t beta = at3(BTA, k4), ysp = at3(YSA, k4);
  const int32_t sb = SIN[beta & 4095], cb = COS(beta);
  const int32_t dpa = at3(DPA, k1), dra = at3(DRA, k1), kpa = at3(KPA, k1);
  for (int32_t i = 0; i < NK; i++) {
    const bool on = i < nk;
    const int32_t dxu = KTU[i] - KU[i], dxv = KTV[i] - KV[i];
    if (dxu != 0 || dxv != 0) {
      KU[i] += clampi(dxu, -14, 14);
      KV[i] += clampi(dxv, -14, 14);
    } else if (--KW[i] <= 0) {
      if (rndi(4) == 0) KBV[i] = bandV(i == 0 ? rndi(64) : rndi(256));
      const int32_t v = KBV[i];
      const int32_t lim = lateral(v);
      KTU[i] = lim > 0 ? (rndi(4097) - 2048) * lim / 2048 : 0;
      const int32_t tv = v + (((rndi(513) - 256) * (v >> 2)) >> 8);
      KTV[i] = tv < 14746 ? 14746 : tv;
      KW[i] = 240 + rndi(1200);
    }
    if (--ET[i] <= 0) {
      EM[i] ^= 1;
      ET[i] = (((EM[i] ? dpa : dra) * (154 + rndi(205))) >> 8) + 1;
    }
    const int32_t tgt = EM[i] ? 256 : 20;
    EF[i] += clampi(tgt - EF[i], -3, 3);
    int32_t om = OM[i];
    const int32_t w = iabs(om) >> 8;
    const int32_t dir = om > 0 ? 1 : om < 0 ? -1 : KSD[i];
    const int32_t ph = PH[i];
    const int32_t sp = SIN[ph >> 4];
    om += dir * ((((KP[i] * kpa) >> 8) * EF[i]) >> 8);
    om -= dir * ((w * w * 86) >> 16);
    om -= (om * 55) >> 16;
    om -= (((KG[i] * sp) >> 14) * cb) >> 14;
    OM[i] = om;
    PH[i] = (ph + (om >> 8)) & 65535;
    const int32_t teq = 1200 + w * 4 > 4095 ? 4095 : 1200 + w * 4;
    T[i] += teq > T[i] ? (teq - T[i]) >> 7 : -((T[i] - teq) >> 8);
    const int32_t yaw = (KY[i] * ysp) >> 8;
    const int32_t sy = SIN[yaw & 4095], cy = COS(yaw);
    const int32_t e1u = cy, e1v = sy;
    const int32_t dnu = (-sy * sb) >> 14, dnh = -cb, dnv = (cy * sb) >> 14;
    const int32_t sp2 = SIN[PH[i] >> 4], cp2 = COS(PH[i] >> 4);
    const int32_t R = KR[i];
    const int32_t side = KSD[i] * ((77 * cb) >> 14);
    const int32_t cu = (KU[i] >> 4) + ((side * e1u) >> 14), cv = (KV[i] >> 4) + ((side * e1v) >> 14);
    const int32_t ch = 294 + ((192 * sb) >> 14);
    const int32_t pu = (sp2 * e1u + cp2 * dnu) >> 14, ph2 = (cp2 * dnh) >> 14, pv = (sp2 * e1v + cp2 * dnv) >> 14;
    CU[i] = cu + ((R * pu) >> 14);
    CH[i] = ch + ((R * ph2) >> 14);
    CV[i] = cv + ((R * pv) >> 14);
    const int32_t spd = (((R * OM[i]) >> 13) * 804) >> 10;
    const int32_t tu = (cp2 * e1u - sp2 * dnu) >> 14, th = (-sp2 * dnh) >> 14, tv = (cp2 * e1v - sp2 * dnv) >> 14;
    VU[i] = (spd * tu) >> 14;
    VH[i] = (spd * th) >> 14;
    VV[i] = (spd * tv) >> 14;
    if (!on) {
      TN[i] = 0;
      continue;
    }
    if (proj(CU[i], CH[i], CV[i])) {
      const int32_t p = TP[i] + 1 >= TL ? 0 : TP[i] + 1;
      TP[i] = p;
      TX[i * TL + p] = PX[0];
      TY[i * TL + p] = PX[1];
      if (TN[i] < TL) TN[i]++;
    }
    const int32_t Ti = T[i];
    SE[i] += (((Ti * Ti) >> 12) * w) >> 10;
    while (SE[i] >= 4096) {
      SE[i] -= 4096;
      const int32_t f = 128 + rndi(102);
      const int32_t ro = 200 + rndi(700);
      const int32_t au = (CU[i] << 4) + rndi(400) - 200;
      const int32_t ah = CH[i] << 4;
      const int32_t av = (CV[i] << 4) + rndi(400) - 200;
      const int32_t bu = ((VU[i] * f) >> 8) + ((pu * ro) >> 14) + rndi(875) - 437;
      const int32_t bh = ((VH[i] * f) >> 8) + ((ph2 * ro) >> 14) + rndi(875) - 437;
      const int32_t bv = ((VV[i] * f) >> 8) + ((pv * ro) >> 14) + rndi(875) - 437;
      const int32_t bt = (Ti >> 4) - rndi(40);
      addSpark(au, ah, av, bu, bh, bv, bt);
    }
    if (--RW[i] <= 0) {
      RW[i] = 6000 + rndi(13200);
      if (w > 600) {
        int32_t g = 0;
        while (g < NG && GA[g]) g++;
        if (g < NG) {
          GA[g] = 1;
          GR[g] = 0;
          GXU[g] = CU[i] << 4;
          GXH[g] = CH[i] << 4;
          GXV[g] = CV[i] << 4;
          GVU[g] = VU[i];
          GVH[g] = VH[i] + 1200;
          GVV[g] = VV[i];
          GT[g] = Ti;
          GSE[g] = 0;
          newKidCan(i);
        }
      }
    }
  }
  for (int32_t g = 0; g < NG; g++) {
    if (!GA[g]) continue;
    if (GA[g] == 1) {
      GVH[g] -= 45;
      GVU[g] -= GVU[g] >> 9;
      GVV[g] -= GVV[g] >> 9;
      GXU[g] += GVU[g] >> 4;
      GXH[g] += GVH[g] >> 4;
      GXV[g] += GVV[g] >> 4;
      if (GXH[g] < 400) {
        GXH[g] = 400;
        if (GVH[g] < -1200) {
          GVH[g] = -GVH[g] >> 2;
          GVU[g] >>= 1;
          GVV[g] >>= 1;
        } else GA[g] = 2;
      }
    } else {
      GR[g]++;
      GT[g] -= (GT[g] >> 11) + 1;
      if (GT[g] < 260) GA[g] = 0;
    }
    const int32_t Tg = GT[g];
    const int32_t w = GA[g] == 1 ? (iabs(GVU[g]) + iabs(GVH[g]) + iabs(GVV[g])) >> 4 : 12;
    GSE[g] += (((Tg * Tg) >> 12) * w) >> 10;
    while (GSE[g] >= 4096) {
      GSE[g] -= 4096;
      const int32_t bu = (GVU[g] >> 1) + rndi(1201) - 600;
      const int32_t bh = (GVH[g] >> 1) + rndi(1201) - 300;
      const int32_t bv = (GVV[g] >> 1) + rndi(1201) - 600;
      const int32_t bt = (Tg >> 4) - rndi(40);
      addSpark(GXU[g], GXH[g], GXV[g], bu, bh, bv, bt);
    }
  }
  const int32_t igs = at3(IGS, k3);
  for (int32_t n = 0; n < ns;) {
    SVU[n] -= (SVU[n] * 100) >> 12;
    SVH[n] -= ((SVH[n] * 100) >> 12) + 22;
    SVV[n] -= (SVV[n] * 100) >> 12;
    SU[n] += SVU[n] >> 4;
    SH[n] += SVH[n] >> 4;
    SV[n] += SVV[n] >> 4;
    SA[n]++;
    bool dead = SA[n] >= SL[n];
    if (SH[n] < 0) {
      dead = true;
      const int32_t left = SL[n] - SA[n];
      const int32_t t = ST[n] * left * left / (SL[n] * SL[n]);
      if (t > 60 && igs > 0) {
        const int32_t ci = (SU[n] - (GU0 * 16)) >> 11, cj = (SV[n] - (GV0 * 16)) >> 11;
        if (ci >= 0 && ci < GW && cj >= 0 && cj < GH) {
          const int32_t c = cj * GW + ci;
          if (HT[c] == 0 && F[c] > 16 && rndi(65536) < ((igs * F[c]) >> 8)) ignite(c, 48);
        }
      }
    }
    if (dead) {
      const int32_t m = --ns;
      SU[n] = SU[m];
      SH[n] = SH[m];
      SV[n] = SV[m];
      SVU[n] = SVU[m];
      SVH[n] = SVH[m];
      SVV[n] = SVV[m];
      SA[n] = SA[m];
      SL[n] = SL[m];
      ST[n] = ST[m];
    } else n++;
  }
  if ((tc & 3) == 0) fire();
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &staminaK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &cansK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &stubbleK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &swingK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!tablesBuilt || !BASE) return;
  k1 = knob256(staminaK, -256, 256);
  k2 = knob256(cansK, 0, 1024);
  k3 = knob256(stubbleK, -256, 256);
  k4 = knob256(swingK, -256, 256);
  nk = KIDS[(k2 + 128) >> 8];
  if (!init) {
    rs = rnd32() | 1u;
    rs ^= rnd32() & 0xffff0000u;
    if (rs == 0) rs = 1;
    build();
    for (int32_t i = 0; i < NK; i++) {
      placeKid(i);
      KR[i] = 256 + rndi(64);
      KG[i] = 465000 / KR[i];
      KP[i] = 880 + rndi(280);
      KY[i] = rndi(513) - 256;
      KSD[i] = rndi(2) ? 1 : -1;
      PH[i] = rndi(65536);
      OM[i] = KSD[i] * (60000 + rndi(120000));
      EM[i] = rndi(2);
      ET[i] = 1 + rndi(900);
      EF[i] = EM[i] ? 256 : 20;
      T[i] = 1500 + rndi(2000);
      RW[i] = 1200 + rndi(15000);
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

// the moon through the clouds on the ground v out (Q8 m), of 256
static int32_t shadeAt(int32_t v) {
  const int32_t cv = v + wv;
  int32_t sum = 0;
  for (int32_t o = 0; o < 2; o++) {
    const int32_t L = o == 0 ? 5120 : 2048;
    const int32_t iv = cv / L;
    int32_t f = (cv - iv * L) * 256 / L;
    f = (f * f * (768 - 2 * f)) >> 16;
    const int32_t a = hsh(iv, 0, 41 + o), b = hsh(iv + 1, 0, 41 + o);
    const int32_t val = a + (((b - a) * f) >> 8);
    sum += o == 0 ? val : val >> 1;
  }
  const int32_t d = clampi((sum + 10) * 3, 0, 256);
  int32_t fade = v > 10240 ? 256 - (v - 10240) * 256 / 15360 : 256;
  if (fade < 0) fade = 0;
  return 256 - ((((d * 170) >> 8) * fade) >> 8);
}

// a can's light on the ground round (u, v), h up, Q8 m, of weight w (of 256)
static void light(int32_t u, int32_t h, int32_t v, int32_t w) {
  if (w <= 0) return;
  const int32_t h2 = h * h;
  if (h2 >= LR2) return;
  const int32_t reach = isqrt(LR2 - h2);
  const int32_t vfar = v + reach, vnear = v - reach > 1024 ? v - reach : 1024;
  int32_t y0 = HZ + 1 + ((FQ * HC / vfar - 8) >> 4), y1 = HZ + ((FQ * HC / vnear - 8) >> 4) + 1;
  if (y0 < HZ + 1) y0 = HZ + 1;
  if (y1 > H - 1) y1 = H - 1;
  y0 = (y0 + 1) & ~1;
  for (int32_t y = y0; y <= y1; y += 2) {
    const int32_t dv = VR[y] - v, r2 = LR2 - h2 - dv * dv;
    if (r2 <= 0) continue;
    const int32_t du = isqrt(r2), dux = DUX[y], u0 = U0[y];
    int32_t x0 = (u - du - u0) / dux, x1 = (u + du - u0) / dux + 1;
    if (x0 < 0) x0 = 0;
    x0 = (x0 + 1) & ~1;
    if (x1 > W - 2) x1 = W - 2;
    const int32_t base = dv * dv + h2, d2 = dux * 2;
    int32_t uu = u0 + x0 * dux - u;
    for (int32_t x = x0; x <= x1; x += 2, uu += d2) {
      const int32_t q = (uu * uu + base) >> 12;
      if (q < 256) LB[y * W + x] = (uint16_t)(LB[y * W + x] + ((FALL[q] * w) >> 8));
    }
  }
  if (y0 < ly0) ly0 = y0;
  if (y1 > ly1) ly1 = y1;
}

static inline void addPx(int32_t x, int32_t y, int32_t r, int32_t g, int32_t b) {
  if (x < 0 || x >= W || y < 0 || y >= H) return;
  const int32_t o = (y * W + x) * 3;
  FB[o] = (uint16_t)(FB[o] + r);
  FB[o + 1] = (uint16_t)(FB[o + 1] + g);
  FB[o + 2] = (uint16_t)(FB[o + 2] + b);
}

// a soft dot at (x, y), Q4, colour (r, g, b) at strength k of 256
static void dot(const int16_t* K, int32_t x, int32_t y, int32_t r, int32_t g, int32_t b, int32_t k) {
  const int32_t bx = (x >> 4) - 2, by = (y >> 4) - 2;
  const int32_t ko = (((y & 15) >> 2) * 4 + ((x & 15) >> 2)) * 25;
  const int32_t rk = (r * k) >> 8, gk = (g * k) >> 8, bk = (b * k) >> 8;
  const int32_t e0 = K == KS ? 1 : 0, e1 = 5 - e0;
  for (int32_t j = e0; j < e1; j++) {
    const int32_t yy = by + j;
    if (yy < 0 || yy >= H) continue;
    for (int32_t i = e0; i < e1; i++) {
      const int32_t xx = bx + i;
      if (xx < 0 || xx >= W) continue;
      const int32_t a = K[ko + j * 5 + i];
      if (a == 0) continue;
      const int32_t o = (yy * W + xx) * 3;
      FB[o] = (uint16_t)(FB[o] + ((rk * a) >> 8));
      FB[o + 1] = (uint16_t)(FB[o + 1] + ((gk * a) >> 8));
      FB[o + 2] = (uint16_t)(FB[o + 2] + ((bk * a) >> 8));
    }
  }
}

// LEDs xa..xb of row y as the moon and the fire leave the field
static void layRow(int32_t y, int32_t xa, int32_t xb) {
  const int32_t v = VR[y];
  const int32_t gv = v - GV0 - 64;
  const bool inRow = gv >= 0 && gv < (GH - 1) * 128;
  const int32_t cj = gv >> 7, fy = (gv & 127) << 1;
  const int32_t dux = DUX[y];
  int32_t gu = U0[y] - GU0 - 64 + xa * dux;
  const int32_t mo = MR[y];
  for (int32_t x = xa; x <= xb; x++, gu += dux) {
    const int32_t p = y * W + x, o = p * 3;
    int32_t r = (BASE[o] * mo) >> 8, g = (BASE[o + 1] * mo) >> 8, b = (BASE[o + 2] * mo) >> 8;
    int32_t alb = ALB[p];
    if (inRow && gu >= 0 && gu < (GW - 1) * 128) {
      const int32_t c = cj * GW + (gu >> 7);
      if ((Q[c] | Q[c + 1] | Q[c + GW] | Q[c + GW + 1]) != 0) {
        const int32_t fx = (gu & 127) << 1;
        const int32_t a0 = LF[c], a1 = LF[c + 1], a2 = LF[c + GW], a3 = LF[c + GW + 1];
        if ((a0 & a1 & a2 & a3) != 255) {
          const int32_t ta = a0 + (((a1 - a0) * fx) >> 8), tb = a2 + (((a3 - a2) * fx) >> 8);
          const int32_t left = clampi(((ta + (((tb - ta) * fy) >> 8)) << 1) - 128, 0, 255);
          const int32_t ash = (hsh(x, y, 17) & 3) == 0 ? 60 : 0;
          const int32_t k = 96 + ash + ((left * (160 - ash)) >> 8);
          r = (r * k) >> 8;
          g = (g * k) >> 8;
          b = (b * k) >> 8;
          alb = (alb * k) >> 8;
        }
        const int32_t h0 = HT[c], h1 = HT[c + 1], h2 = HT[c + GW], h3 = HT[c + GW + 1];
        if ((h0 | h1 | h2 | h3) != 0) {
          const int32_t ha = h0 + (((h1 - h0) * fx) >> 8), hb = h2 + (((h3 - h2) * fx) >> 8);
          int32_t t = ha + (((hb - ha) * fy) >> 8);
          if (t > 255) t = 255;
          const int32_t em = (t * (64 + (hsh(x, y, 23) + 127) * 3 / 4)) >> 9;
          r += (HEAT[t * 3] * em) >> 8;
          g += (HEAT[t * 3 + 1] * em) >> 8;
          b += (HEAT[t * 3 + 2] * em) >> 8;
        }
      }
    }
    GB[o] = (uint8_t)(r > 255 ? 255 : r);
    GB[o + 1] = (uint8_t)(g > 255 ? 255 : g);
    GB[o + 2] = (uint8_t)(b > 255 ? 255 : b);
    GL[p] = (uint8_t)alb;
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!init || !BASE) {
    for (int y = 0; y < H; y++)
      for (int x = 0; x < W; x++) PFCanvas::setPixel(x, y, 0, 0, 0);
    PFCanvas::present();
    return;
  }
  memset(LB, 0, (size_t)N * 2);
  ly0 = H;
  ly1 = 0;
  for (int32_t i = 0; i < nk; i++) light(CU[i], CH[i], CV[i], (T[i] * T[i]) >> 16);
  for (int32_t g = 0; g < NG; g++)
    if (GA[g]) light(GXU[g] >> 4, GXH[g] >> 4, GXV[g] >> 4, (GT[g] * GT[g]) >> 16);
  if (ly1 >= ly0) {
    const int32_t ya = ly0, yb = ly1 & ~1;
    for (int32_t y = ya; y <= yb; y += 2) {
      const int32_t o = y * W;
      for (int32_t x = 1; x < W - 1; x += 2) LB[o + x] = (uint16_t)((LB[o + x - 1] + LB[o + x + 1]) >> 1);
      LB[o + W - 1] = LB[o + W - 2];
    }
    for (int32_t y = ya - 1; y <= yb + 1 && y < H; y += 2) {
      const int32_t o = y * W;
      for (int32_t x = 0; x < W; x++) {
        const int32_t a = LB[o - W + x], b = y + 1 < H ? LB[o + W + x] : a;
        LB[o + x] = (uint16_t)((a + b) >> 1);
      }
    }
  }
  for (int32_t y = 0; y <= HZ; y++)
    for (int32_t x = 0; x < W; x++) {
      const int32_t o = (y * W + x) * 3;
      FB[o] = BASE[o];
      FB[o + 1] = BASE[o + 1];
      FB[o + 2] = BASE[o + 2];
    }
  for (int32_t y = HZ + 1; y < H; y++) {
    const int32_t v = VR[y];
    if (!gbok || (y - HZ - 1) % 15 == roll) {
      MR[y] = shadeAt(v);
      DX0[y] = 0;
      DX1[y] = W - 1;
      continue;
    }
    const int32_t gv = v - GV0 - 64;
    if (gv < 0 || gv >= (GH - 1) * 128) continue;
    const int32_t cj = gv >> 7;
    const int32_t d0 = RD0[cj] < RD0[cj + 1] ? RD0[cj] : RD0[cj + 1], d1 = RD1[cj] > RD1[cj + 1] ? RD1[cj] : RD1[cj + 1];
    if (d0 > d1) continue;
    const int32_t dux = DUX[y], gu0 = U0[y] - GU0 - 64;
    int32_t xa = fdiv((d0 - 1) * 128 - gu0, dux);
    if (xa < 0) xa = 0;
    int32_t xb = fdiv((d1 + 1) * 128 - gu0, dux) + 1;
    if (xb > W - 1) xb = W - 1;
    if (xa < DX0[y]) DX0[y] = xa;
    if (xb > DX1[y]) DX1[y] = xb;
  }
  for (int32_t j = 0; j < GH; j++) {
    RD0[j] = GW;
    RD1[j] = -1;
  }
  roll = roll + 1 >= 15 ? 0 : roll + 1;
  int32_t budget = gbok ? LAY : N;
  gbok = 1;
  for (int32_t n = 0; n < H - HZ - 1 && budget > 0; n++) {
    const int32_t y = HZ + 1 + rp;
    rp = rp + 1 >= H - HZ - 1 ? 0 : rp + 1;
    if (DX0[y] > DX1[y]) continue;
    layRow(y, DX0[y], DX1[y]);
    budget -= DX1[y] - DX0[y] + 1;
    DX0[y] = W;
    DX1[y] = -1;
  }
  for (int32_t p = (HZ + 1) * W; p < N; p++) {
    const int32_t o = p * 3;
    int32_t r = GB[o], g = GB[o + 1], b = GB[o + 2];
    const int32_t l = LB[p];
    if (l > 0) {
      int32_t k = (l * GL[p]) >> 8;
      if (k > 400) k = 400;
      r += (WARM[0] * k) >> 8;
      g += (WARM[1] * k) >> 8;
      b += (WARM[2] * k) >> 8;
    }
    FB[o] = (uint16_t)r;
    FB[o + 1] = (uint16_t)g;
    FB[o + 2] = (uint16_t)b;
  }
  // the children
  for (int32_t i = 0; i < nk; i++) {
    const int32_t v8 = KV[i] >> 4;
    if (!proj(KU[i] >> 4, 0, v8)) continue;
    const int32_t xf = PX[0], yf = PX[1];
    const int32_t sc = (FQ << 8) / v8;
    const int32_t ht = (333 * sc) >> 12;
    const int32_t lit = (T[i] * T[i]) >> 18;
    // the side facing the can catches its light
    const int32_t side = TN[i] > 0 ? (TX[i * TL + TP[i]] > xf ? 1 : -1) : 0;
    for (int32_t dy = 0; dy <= ht; dy++) {
      const int32_t y = (yf >> 4) - dy;
      if (y < 0 || y >= H) continue;
      const int32_t k = dy * 64 / (ht + 1);
      const int32_t hw = (SIL[k] * sc) >> 8;
      const int32_t xa = xf - hw, xb = xf + hw;
      const int32_t gap = (k < 22 && ht >= 14) ? hw >> 2 : 0;
      const int32_t xr = side > 0 ? xb >> 4 : xa >> 4;
      for (int32_t x = xa >> 4; x <= xb >> 4; x++) {
        if (x < 0 || x >= W) continue;
        int32_t cov = 256;
        if (x == xa >> 4) cov = 256 - ((xa & 15) << 4);
        if (x == xb >> 4) cov = ((xb & 15) << 4) - (x == xa >> 4 ? 256 - cov : 0);
        if (cov <= 0) continue;
        const int32_t dx = x * 16 + 8 - xf;
        if (gap > 0 && dx < gap && dx > -gap) continue;
        const int32_t o = (y * W + x) * 3;
        const int32_t kk = 256 - ((cov * 236) >> 8);
        int32_t r = ((FB[o] * kk) >> 8) + ((lit * 24 * cov) >> 14);
        int32_t g = ((FB[o + 1] * kk) >> 8) + ((lit * 9 * cov) >> 14);
        int32_t b = ((FB[o + 2] * kk) >> 8) + ((lit * 3 * cov) >> 14);
        if (side != 0 && x == xr) {
          r += (lit * 200 * cov) >> 14;
          g += (lit * 90 * cov) >> 14;
          b += (lit * 24 * cov) >> 14;
        }
        FB[o] = (uint16_t)r;
        FB[o + 1] = (uint16_t)g;
        FB[o + 2] = (uint16_t)b;
      }
    }
  }
  // flames on the burning cells
  for (int32_t c = 0; c < GN; c++) {
    const int32_t h = HT[c];
    if (h < 70) continue;
    const int32_t i = c & 63, j = c >> 6;
    const int32_t u = GU0 + i * 128 + 64, v = GV0 + j * 128 + 64;
    if (!proj(u, 0, v)) continue;
    const int32_t wc = 128 * FQ / v, nt = 1 + (wc >> 6);
    for (int32_t q = 0; q < nt; q++) {
      const int32_t fl = 40 + ((hsh(c * 8 + q, (int32_t)(tc >> 3), 21) + 127) >> 2);
      const int32_t fh = (((h - 70) * fl) >> 7) * FQ / v;
      const int32_t x = (PX[0] - (wc >> 1) + (2 * q + 1) * wc / (2 * nt)) >> 4;
      int32_t y = PX[1] >> 4;
      const int32_t n = fh >> 4;
      for (int32_t k = 0; k <= n; k++, y--) {
        const int32_t a = 256 - k * 256 / (n + 1);
        const int32_t t = (h * a) >> 8;
        addPx(x, y, (HEAT[t * 3] * a) >> 8, (HEAT[t * 3 + 1] * a) >> 8, (HEAT[t * 3 + 2] * a) >> 8);
      }
    }
  }
  // the sparks
  for (int32_t n = 0; n < ns; n++) {
    if (!proj(SU[n] >> 4, SH[n] >> 4, SV[n] >> 4)) continue;
    const int32_t x0 = PX[0], y0 = PX[1];
    if (!proj((SU[n] - ((SVU[n] * 3) >> 4)) >> 4, (SH[n] - ((SVH[n] * 3) >> 4)) >> 4, (SV[n] - ((SVV[n] * 3) >> 4)) >> 4)) continue;
    const int32_t x1 = PX[0], y1 = PX[1];
    const int32_t left = SL[n] - SA[n];
    int32_t t = ST[n] * left * left / (SL[n] * SL[n]);
    if (t <= 8) continue;
    if (t > 255) t = 255;
    const int32_t r = HEAT[t * 3], g = HEAT[t * 3 + 1], b = HEAT[t * 3 + 2];
    addPx((x0 + 8) >> 4, (y0 + 8) >> 4, r, g, b);
    addPx((x0 + x1 + 16) >> 5, (y0 + y1 + 16) >> 5, (r * 150) >> 8, (g * 150) >> 8, (b * 150) >> 8);
    addPx((x1 + 8) >> 4, (y1 + 8) >> 4, (r * 70) >> 8, (g * 70) >> 8, (b * 70) >> 8);
  }
  // the cans let go
  for (int32_t g = 0; g < NG; g++) {
    if (!GA[g]) continue;
    if (!proj(GXU[g] >> 4, GXH[g] >> 4, GXV[g] >> 4)) continue;
    const int32_t t = GT[g] >> 4;
    dot(GXV[g] < 36864 ? KB : KS, PX[0], PX[1], HEAT[t * 3], HEAT[t * 3 + 1], HEAT[t * 3 + 2], 256);
  }
  // the cans in flight, and the rings the eye keeps of them
  for (int32_t i = 0; i < nk; i++) {
    const int32_t n = TN[i];
    if (n < 2) continue;
    const int32_t Tc = T[i] >> 4;
    const int32_t th = Tc + 30 > 255 ? 255 : Tc + 30;
    const int16_t* K = KV[i] < 36864 ? KB : KS;
    int32_t p = TP[i];
    for (int32_t k = 0; k < n - 1; k++) {
      const int32_t q = p - 1 < 0 ? TL - 1 : p - 1;
      const int32_t xa = TX[i * TL + p], ya = TY[i * TL + p], xb = TX[i * TL + q], yb = TY[i * TL + q];
      const int32_t dx = xb - xa, dy = yb - ya;
      int32_t m = (iabs(dx) + iabs(dy)) / 16;
      if (m < 1) m = 1;
      const int32_t ka = 256 - k * 256 / (n - 1), kb = 256 - (k + 1) * 256 / (n - 1);
      int32_t tk = Tc + 10 - k * 130 / (n - 1);
      tk = tk < 0 ? 0 : tk > 255 ? 255 : tk;
      for (int32_t j = 0; j < m; j++) {
        const int32_t kk = ka + (kb - ka) * j / m;
        dot(K, xa + dx * j / m, ya + dy * j / m, HEAT[tk * 3], HEAT[tk * 3 + 1], HEAT[tk * 3 + 2], (kk * 220) >> 8);
      }
      p = q;
    }
    const int32_t xh = TX[i * TL + TP[i]], yh = TY[i * TL + TP[i]];
    dot(K, xh, yh, HEAT[th * 3], HEAT[th * 3 + 1], HEAT[th * 3 + 2], 256);
    const int32_t gl = (T[i] * T[i]) >> 17;
    const int32_t hx = (xh >> 4) - 4, hy = (yh >> 4) - 4;
    for (int32_t j = 0; j < 9; j++)
      for (int32_t ii = 0; ii < 9; ii++) {
        const int32_t a = (KH[j * 9 + ii] * gl) >> 8;
        if (a > 0) addPx(hx + ii, hy + j, (HEAT[th * 3] * a) >> 8, (HEAT[th * 3 + 1] * a) >> 8, (HEAT[th * 3 + 2] * a) >> 8);
      }
  }
  for (int32_t p = 0; p < N; p++) {
    const int32_t o = p * 3;
    const int32_t r = FB[o], g = FB[o + 1], b = FB[o + 2];
    PFCanvas::setPixel(p & 63, p >> 6, (uint8_t)(r > 255 ? 255 : r), (uint8_t)(g > 255 ? 255 : g), (uint8_t)(b > 255 ? 255 : b));
  }
  PFCanvas::present();
}
}  // namespace Jwibul
