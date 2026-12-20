// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Jumadeung
// Author:  patternflow-lab
// Lineage: the jumadeung, the Korean revolving lantern whose candle drives a paper vane; original, pattern round 634
// Twin:    incoming/pattern-study/patterns/jumadeung.js (the JavaScript is the source of truth)
// Round:   634
//
// The device's copy of Jumadeung, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer. setup() builds a Bhaskara sine, each column's
// bearing on the shade, the hole pattern and the paper's colour, and takes
// about 86 KB from the heap in one piece: the five rings' cut paper as signed
// distances, one byte a texel, and the mask, the chamfer distances and the
// sums it builds them from. Once the rings are built the mask and the
// distances hold the least and the most of the four texels each sample reads.
// The first update() builds the rings and runs 180 ticks before the panel
// opens. A tick burns the candle, moves the draught, the flicker and the
// twist, and turns the five rings. A frame works out which texel each column
// sees on each ring, the row of each ring each row of the shade sees, the
// light down the shade and the ribs. Then, row by row and ring by ring, it
// reads the near side for every LED of the shade and the far side, which the
// paper blurs, for every other column of every other row, passing over paper
// too far from a figure to shade it and paper deep inside one, and only the
// rest reads four texels. It ran about 6.9 ms at the opening and 9.2 ms at
// the heaviest setting on the PC's estimate. No libm call runs after setup().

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

namespace Jumadeung {
const char* NAME = "Jumadeung";
const char* const KNOB_LABELS[4] = {"Fretwork", "Rings", "Wick", "Stand"};

constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = 64, H = 128;
constexpr int32_t TICK = 16667;  // 60 ticks a second
constexpr int32_t PRE = 180;     // ticks run before the panel opens
constexpr int32_t R = 28;        // shade radius, LEDs
constexpr int32_t CXH = 63;      // shade axis, half-LEDs from the left
constexpr int32_t TOP = 10, BOT = 118;  // shade rows TOP..BOT-1
constexpr int32_t PADV = 6;      // texture rows of empty paper above and below each ring's band
constexpr int32_t NR = 5;
constexpr int32_t HP = 4;        // the hole lattice's pitch, texels

// rings, in the order Rings adds them: mountains, moons, pines, clouds, birds
static const int32_t RR[NR] = {3523, 1802, 2867, 2376, 3195};  // radius over the shade's, Q12
static const int32_t NU[NR] = {151, 77, 123, 102, 137};         // texels round the ring
static const int32_t Y0[NR] = {84, 54, 62, 48, 26};             // top of the band, world rows
static const int32_t NV[NR] = {28, 32, 34, 24, 34};             // band height
static const int32_t GEAR[NR] = {4096, -2531, 3412, 5210, -4657};  // turns per turn of the vane, Q12
static const int32_t NVP[NR] = {28 + 2 * PADV, 32 + 2 * PADV, 34 + 2 * PADV, 24 + 2 * PADV, 34 + 2 * PADV};
static const int32_t TOFF[NR + 1] = {
    0,
    151 * 40,
    151 * 40 + 77 * 44,
    151 * 40 + 77 * 44 + 123 * 46,
    151 * 40 + 77 * 44 + 123 * 46 + 102 * 36,
    151 * 40 + 77 * 44 + 123 * 46 + 102 * 36 + 137 * 46,
};
constexpr int32_t TEXN = 151 * 40 + 77 * 44 + 123 * 46 + 102 * 36 + 137 * 46;
static const int32_t ROFF[NR + 1] = {0, 40, 84, 130, 166, 212};  // each ring's first row among all the rings' rows
constexpr int32_t MASKN = 4 * 137 * 46;  // the largest ring's mask at two cells a world unit
constexpr int32_t ACCN = 137 * 46;       // and its texels
static_assert(TEXN <= MASKN, "the bounds live where the mask was");

static const int32_t CANDLE = 24 << 16;               // a new candle, world units Q16
static const int32_t BURN[3] = {30, 48, 78};          // Q16 world units a tick, by Wick
static const int32_t HEAT[3] = {118, 190, 250};       // the flame's heat by Wick
static const int32_t GUST[3] = {5400, 3600, 1900};    // mean ticks between draughts, by Wick
static const int32_t STAND[3] = {116, 100, 64};       // where the candle stands, world rows

float fretK = 0.0f, ringsK = 2.0f, wickK = 0.0f, standK = 0.06f;  // where the Lab opens them

static int16_t SIN[4096];
static int32_t AZF[W], LC[W];
static int32_t XL = W, XR = 0;  // the columns the shade covers
static int32_t TUF[NR * W], TUB[NR * W];
static uint8_t HD[HP * 8 * HP * 16];
static uint8_t PAL[1024 * 3];
static int32_t RQ[64];  // the wall's light by how far past the shade's edge, Q16
static int8_t RMIN[212];
static int32_t PH[NR], RV[NR * H], OFF[NR * 2], KB[NR * 2], TH[NR * 2], DT[NR * 2], LV[H], RIB[W];
static int32_t CX[W], CI[W], TF[W], TB[W], TBW[W];
static int16_t IU[NR * 2 * W], IU1[NR * 2 * W];  // the texel each column sees on each ring this frame
static uint8_t FU[NR * 2 * W], HU[NR * 2 * W];   // how far along it, and where in the hole lattice
static bool tablesBuilt = false;

static int8_t* TEX = nullptr;    // each ring's figures as a signed distance, Q2 world units
static int8_t* MN = nullptr;     // the least of the four texels each sample reads, once the rings are built
static int8_t* MX = nullptr;     // and the most
static uint8_t* DM = nullptr;    // chamfer distances while the rings are built
static uint8_t* MM = nullptr;    // and the mask they are measured on
static int16_t* ACC = nullptr;   // and the sums of the two halves

static int32_t init = 0, acc = 0, heat = 0, om = 0, tw = 0, twv = 0, dl = 0, dlv = 0, rw = 0;
static int32_t fl = 256, cand = 0, mode = 0, mt = 0, gustT = 0, gust = 0;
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
static inline int32_t iabs(int32_t v) { return v < 0 ? -v : v; }
static inline int32_t sn(int32_t a) { return SIN[a & 4095]; }
static inline int32_t cs(int32_t a) { return SIN[(a + 1024) & 4095]; }

static int32_t isqrt(int32_t n) {
  if (n <= 0) return 0;
  int32_t x = n, y = (x + 1) >> 1;
  while (y < x) {
    x = y;
    y = (x + n / x) >> 1;
  }
  return x;
}

static void tables() {
  if (tablesBuilt) return;
  if (!TEX) {
    uint8_t* m = (uint8_t*)PFMem::alloc((size_t)ACCN * 2 + (size_t)TEXN + (size_t)MASKN * 2);
    if (!m) return;
    ACC = (int16_t*)m;
    TEX = (int8_t*)(m + (size_t)ACCN * 2);
    DM = (uint8_t*)(TEX + TEXN);
    MM = DM + MASKN;
    MN = (int8_t*)DM;  // the mask and the distances are done with by then
    MX = (int8_t*)MM;
  }
  // Bhaskara's sine, 4096 to the turn, Q14
  for (int32_t a = 0; a < 4096; a++) {
    const int32_t p = a & 2047, q = p * (2048 - p);
    const int32_t v = (int32_t)((int64_t)16 * q * 16384 / (20971520 - 4 * q));
    SIN[a] = (int16_t)(a < 2048 ? v : -v);
  }
  // the bearing of each column on the shade, 65536 to the turn, 0 facing the viewer
  for (int32_t x = 0; x < W; x++) {
    const int32_t dxh = 2 * x + 1 - 64 - (CXH - 63);
    const int32_t lim = 2 * R;
    AZF[x] = 0;
    LC[x] = 0;
    if (iabs(dxh) >= lim + 1) continue;
    if (x < XL) XL = x;
    XR = x + 1;
    const int32_t cl = dxh < -lim ? -lim : dxh > lim ? lim : dxh;
    const int32_t sv = cl * 16384 / lim;
    int32_t lo = -1024, hi = 1024;
    while (hi - lo > 1) {
      const int32_t mm = (lo + hi) >> 1;
      if (sn(mm) <= sv)
        lo = mm;
      else
        hi = mm;
    }
    const int32_t a = lo;
    const int32_t s0 = sn(a), s1 = sn(a + 1);
    const int32_t fr = s1 > s0 ? (sv - s0) * 16 / (s1 - s0) : 0;
    AZF[x] = (a * 16 + (fr > 15 ? 15 : fr < 0 ? 0 : fr)) & 65535;
    LC[x] = 204 + (((cs(a) >> 6) * 52) >> 8);
  }
  for (int32_t i = 0; i < NR; i++)
    for (int32_t x = 0; x < W; x++) {
      TUF[i * W + x] = (AZF[x] * NU[i]) >> 8;
      TUB[i * W + x] = (((32768 - AZF[x]) & 65535) * NU[i]) >> 8;
    }
  // how far each point is from the nearest hole's centre, Q2 world units
  static const int32_t HC[6][2] = {
      {HP * 4, HP * 4}, {HP * 4, HP * 20}, {0, HP * 12}, {HP * 8, HP * 12}, {0, -HP * 4}, {HP * 8, -HP * 4},
  };
  for (int32_t j = 0; j < HP * 16; j++)
    for (int32_t i = 0; i < HP * 8; i++) {
      int32_t best = 1 << 30;
      for (int32_t c = 0; c < 6; c++) {
        const int32_t dx = 2 * i + 1 - 2 * HC[c][0], dy = 2 * j + 1 - 2 * HC[c][1];
        const int32_t d = dx * dx + dy * dy;
        if (d < best) best = d;
      }
      HD[j * HP * 8 + i] = (uint8_t)(isqrt(best) >> 2);
    }
  for (int32_t e = 0; e < 64; e++) RQ[e] = (40 << 16) / (40 + e * e);
  // the warm paper, by light 0..1023
  static const int32_t K[7][4] = {
      {0, 0, 0, 0}, {60, 15, 8, 4}, {170, 56, 30, 14}, {340, 124, 80, 44},
      {560, 196, 142, 88}, {780, 238, 196, 138}, {1023, 255, 236, 200},
  };
  for (int32_t v = 0; v < 1024; v++) {
    int32_t k = 0;
    while (k < 5 && v > K[k + 1][0]) k++;
    const int32_t f = (v - K[k][0]) * 256 / (K[k + 1][0] - K[k][0]);
    for (int32_t c = 0; c < 3; c++) PAL[v * 3 + c] = (uint8_t)(K[k][c + 1] + (((K[k + 1][c + 1] - K[k][c + 1]) * f) >> 8));
  }
  tablesBuilt = true;
}

// ---- the cut paper: a point (q, p) in quarter units against figure motif m; true where there is paper
static bool paper(int32_t m, int32_t q, int32_t p) {
  const int32_t nu = NU[m], nv = NV[m];
  if (p < 0 || p >= nv * 4) return false;
  if (m == 0) {
    // a range of mountains: one tall peak and lower ones round it
    const int32_t a = q * 1024 / nu;
    const int32_t r1 = 16384 - iabs(sn(a + 300)), r2 = 16384 - iabs(sn(a * 3 + 1900));
    const int32_t p1 = (r1 * r1) >> 14, p2 = (r2 * r2) >> 14;
    const int32_t hq = 30 + ((p1 * 50 + p2 * 22 + sn(a * 11 + 700) * 5) >> 14);
    return p >= nv * 4 - hq;
  }
  if (m == 1) {
    // three moons: full, gibbous and a thin crescent
    static const int32_t C[3][6] = {
        {8, 12, 34, 0, 0, 0},
        {31, 20, 24, 24, 0, 37},
        {57, 15, 29, 13, -3, 27},
    };
    for (int32_t c = 0; c < 3; c++) {
      int32_t du = q - C[c][0] * 4;
      if (du > nu * 2) du -= nu * 4;
      if (du < -nu * 2) du += nu * 4;
      const int32_t dv = p - C[c][1] * 4;
      if (du * du + dv * dv > C[c][2] * C[c][2]) continue;
      if (C[c][5]) {
        const int32_t bu = du - C[c][3] * 4, bv = dv - C[c][4] * 4;
        if (bu * bu + bv * bv < C[c][5] * C[c][5]) continue;
      }
      return true;
    }
    return false;
  }
  if (m == 2) {
    // pines: a bent trunk and domed pads of needles held out from it
    static const int32_t T[7][3] = {
        {6, 25, 3}, {24, 19, -2}, {41, 28, 4}, {60, 16, 1}, {77, 23, -3}, {95, 30, 2}, {111, 18, -1},
    };
    for (int32_t t = 0; t < 7; t++) {
      const int32_t tu = T[t][0], th = T[t][1], lean = T[t][2];
      int32_t du = q - tu * 4;
      if (du > nu * 2) du -= nu * 4;
      if (du < -nu * 2) du += nu * 4;
      const int32_t up = nv * 4 - p;
      if (up < 0 || up > th * 4 + 8) continue;
      const int32_t cx = lean * up * up / (th * 160);
      if (iabs(du - cx) <= (up < th * 2 ? 3 : 2) && up <= th * 4 - 4) return true;
      for (int32_t k = 0; k < 4; k++) {
        const int32_t hy = th * 4 - 6 - k * 10;
        if (hy < th + 12) break;
        const int32_t side = (k + t) & 1 ? 1 : -1;
        const int32_t px = lean * hy * hy / (th * 160) + (k == 0 ? 0 : side * (3 + k * 3));
        const int32_t a = 11 + k * 5, b = 8;
        const int32_t ex = du - px, ey = up - hy;
        if (ey < -2) continue;
        if (ex * ex * (b * b) + ey * ey * (a * a) <= a * a * b * b) return true;
      }
    }
    return false;
  }
  if (m == 3) {
    // three clouds apart from each other: puffs on a flat underside
    static const int32_t C[3][3] = {{12, 12, 3}, {47, 18, 2}, {79, 10, 3}};
    for (int32_t c = 0; c < 3; c++) {
      const int32_t cu = C[c][0], base = C[c][1], np = C[c][2];
      int32_t du = q - cu * 4;
      if (du > nu * 2) du -= nu * 4;
      if (du < -nu * 2) du += nu * 4;
      const int32_t dv = p - base * 4;
      if (dv > 0) continue;
      for (int32_t k = 0; k < np; k++) {
        const int32_t ox = (k * 2 - (np - 1)) * 9 + ((c * 7 + k * 5) % 5) - 2;
        const int32_t rr = 10 + ((k * 3 + c) % 3) * 3 + (k == (np >> 1) ? 6 : 0);
        const int32_t oy = -rr + 6;
        const int32_t ex = du - ox, ey = dv - oy;
        if (ex * ex + ey * ey <= rr * rr) return true;
      }
    }
    return false;
  }
  // m == 4: a loose skein of birds, each wing rising to its elbow and drooping to the tip
  for (int32_t b = 0; b < 7; b++) {
    const int32_t bu = (b * 19 + ((b * 37) % 7)) * 4 + 6, bv = (9 + ((b * 5) % 9) + iabs(b - 3) * 3) * 4;
    int32_t du = q - bu;
    if (du > nu * 2) du -= nu * 4;
    if (du < -nu * 2) du += nu * 4;
    const int32_t sp = 18 + ((b * 3) % 4) * 3;
    const int32_t ad = iabs(du);
    if (ad > sp) continue;
    const int32_t el = sp * 2 / 5;
    const int32_t line = ad <= el ? bv - ad * 9 / 10 : bv - el * 9 / 10 + (ad - el) * 2 / 5;
    const int32_t th = 5 - ad * 4 / sp;
    if (iabs(p - line) <= th) return true;
  }
  return false;
}

static void buildRing(int32_t m) {
  const int32_t nu = NU[m], nvp = NVP[m];
  const int32_t mw = nu * 2, mh = nvp * 2;
  for (int32_t cy = 0; cy < mh; cy++)
    for (int32_t cx = 0; cx < mw; cx++) MM[cy * mw + cx] = paper(m, 2 * cx + 1, 2 * cy + 1 - PADV * 4) ? 1 : 0;
  // chamfer 3-4 distance from each cell to the nearest cell of the other kind, wrapping round
  for (int32_t pass = 0; pass < 2; pass++) {
    const int32_t want = pass;
    for (int32_t k = 0; k < mw * mh; k++) DM[k] = MM[k] == want ? 250 : 0;
    for (int32_t rep = 0; rep < 2; rep++) {
      for (int32_t cy = 0; cy < mh; cy++)
        for (int32_t cx = 0; cx < mw; cx++) {
          const int32_t k = cy * mw + cx;
          int32_t d = DM[k];
          if (d == 0) continue;
          const int32_t xl = cx == 0 ? mw - 1 : cx - 1, xr = cx == mw - 1 ? 0 : cx + 1;
          int32_t e = DM[cy * mw + xl] + 3;
          if (e < d) d = e;
          if (cy > 0) {
            const int32_t o = (cy - 1) * mw;
            e = DM[o + cx] + 3;
            if (e < d) d = e;
            e = DM[o + xl] + 4;
            if (e < d) d = e;
            e = DM[o + xr] + 4;
            if (e < d) d = e;
          }
          DM[k] = (uint8_t)d;
        }
      for (int32_t cy = mh - 1; cy >= 0; cy--)
        for (int32_t cx = mw - 1; cx >= 0; cx--) {
          const int32_t k = cy * mw + cx;
          int32_t d = DM[k];
          if (d == 0) continue;
          const int32_t xl = cx == 0 ? mw - 1 : cx - 1, xr = cx == mw - 1 ? 0 : cx + 1;
          int32_t e = DM[cy * mw + xr] + 3;
          if (e < d) d = e;
          if (cy < mh - 1) {
            const int32_t o = (cy + 1) * mw;
            e = DM[o + cx] + 3;
            if (e < d) d = e;
            e = DM[o + xl] + 4;
            if (e < d) d = e;
            e = DM[o + xr] + 4;
            if (e < d) d = e;
          }
          DM[k] = (uint8_t)d;
        }
    }
    // keep the half of the signed distance this pass found, in half chamfer steps
    for (int32_t tv = 0; tv < nvp; tv++)
      for (int32_t tu = 0; tu < nu; tu++) {
        int32_t sum = 0;
        for (int32_t j = 0; j < 2; j++)
          for (int32_t i = 0; i < 2; i++) {
            const int32_t kk = (2 * tv + j) * mw + 2 * tu + i;
            if (MM[kk] == want) sum += want ? -(2 * DM[kk] - 3) : 2 * DM[kk] - 3;
          }
        const int32_t o = tv * nu + tu;
        if (pass == 0)
          ACC[o] = (int16_t)sum;
        else
          ACC[o] = (int16_t)(ACC[o] + sum);
      }
  }
  // to Q2 world units: a chamfer step of 3 is half a world unit
  for (int32_t k = 0; k < nu * nvp; k++) {
    const int32_t s = ACC[k];
    const int32_t v = (s + (s >= 0 ? 6 : -6)) / 12;
    TEX[TOFF[m] + k] = (int8_t)(v > 127 ? 127 : v < -127 ? -127 : v);
  }
}

// the least and the most of the four texels each sample reads, and the least along each row,
// so a frame can pass over paper too far from a figure to shade and paper deep inside one
static void bounds(int32_t m) {
  const int32_t nu = NU[m], nvp = NVP[m], T = TOFF[m];
  for (int32_t tv = 0; tv < nvp; tv++) {
    int32_t rm = 127;
    const int32_t v1 = tv + 1 < nvp ? tv + 1 : tv;
    for (int32_t tu = 0; tu < nu; tu++) {
      const int32_t u1 = tu + 1 == nu ? 0 : tu + 1;
      const int32_t a = TEX[T + tv * nu + tu], b = TEX[T + tv * nu + u1], c = TEX[T + v1 * nu + tu], d = TEX[T + v1 * nu + u1];
      int32_t lo = a, hi = a;
      if (b < lo) lo = b;
      if (c < lo) lo = c;
      if (d < lo) lo = d;
      if (b > hi) hi = b;
      if (c > hi) hi = c;
      if (d > hi) hi = d;
      MN[T + tv * nu + tu] = (int8_t)lo;
      MX[T + tv * nu + tu] = (int8_t)hi;
      if (lo < rm) rm = lo;
    }
    RMIN[ROFF[m] + tv] = (int8_t)rm;
  }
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

static void tick() {
  // the candle
  int32_t hT = at3(HEAT, k3);
  if (mode == 0) {
    cand -= at3(BURN, k3);
    if (cand <= 0) {
      cand = 0;
      mode = 1;
      mt = 200;
    }
  } else if (mode == 1) {
    // guttering: the flame drowns in its own wax
    hT = (hT * (mt + 40)) >> 8;
    if (--mt <= 0) {
      mode = 2;
      mt = 170;
    }
  } else if (mode == 2) {
    hT = 0;
    if (--mt <= 0) {
      mode = 3;
      mt = 150;
      cand = CANDLE;
    }
  } else {
    // lit again: a match flares, then the flame climbs the new wick
    const int32_t u = 150 - mt;
    hT = u < 24 ? 170 : (hT * (u > 120 ? 256 : 60 + ((u - 24) * 2))) >> 8;
    if (--mt <= 0) mode = 0;
  }
  // draughts
  if (--gustT <= 0) {
    const int32_t g = at3(GUST, k3);
    gustT = (g >> 1) + rndi(g);
    const int32_t side = rnd() & 1 ? 1 : -1;
    dlv += side * (300 + rndi(400));
    gust = 256;
  }
  if (gust > 0) {
    hT = (hT * (256 - (gust >> 2))) >> 8;
    gust -= 3;
  }
  heat += (hT - heat) >> 4;
  // the flame's flicker: three tones and a wander
  const int32_t amp = 6 + ((k3 + 256) >> 5) + (mode == 1 ? 24 : 0) + (gust >> 4);
  rw += rndi(17) - 8 - (rw >> 4);
  const int32_t f = (sn((int32_t)(tk * 362u)) * 10 + sn((int32_t)(tk * 593u)) * 7 + sn((int32_t)(tk * 877u)) * 5) >> 14;
  fl = 256 + (((f + (rw >> 2)) * amp) >> 4);
  // the flame sways and leans, Q8 world units
  dlv += rndi(9) - 4 - (dl >> 7);
  dlv -= dlv >> 4;
  dl += dlv >> 2;
  // the vane: it turns once the heat beats the axle's friction
  const int32_t omT = heat > 70 ? (heat - 70) * 46 : 0;
  om += (omT - om) >> 7;
  for (int32_t i = 0; i < NR; i++) PH[i] = (PH[i] + ((om * GEAR[i]) >> 12)) & 0xffffff;
  // the lantern twists on its cord
  twv += -(tw >> 17) - (twv >> 11) + (rndi(33) - 16) * 8;
  tw += twv;
  tk++;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &fretK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &ringsK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &wickK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &standK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!tablesBuilt || !TEX) return;
  k1 = knob256(fretK, -256, 256);
  k2 = knob256(ringsK, 0, 1024);
  k3 = knob256(wickK, -256, 256);
  k4 = knob256(standK, -256, 256);
  if (!init) {
    rs = rnd32() | 1u;
    rs ^= rnd32() & 0xffff0000u;
    if (rs == 0) rs = 1;
    for (int32_t m = 0; m < NR; m++) buildRing(m);
    for (int32_t m = 0; m < NR; m++) bounds(m);
    cand = (CANDLE >> 8) * (90 + rndi(140));
    for (int32_t i = 0; i < NR; i++) PH[i] = (int32_t)(rnd() & 0xffffffu);
    tw = (rndi(2001) - 1000) << 10;
    gustT = 600 + rndi(1800);
    heat = at3(HEAT, k3);
    om = heat > 70 ? (heat - 70) * 46 : 0;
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

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!tablesBuilt || !TEX || !init) {
    for (int32_t p = 0; p < W * H; p++) PFCanvas::setPixel(p & 63, p >> 6, 0, 0, 0);
    PFCanvas::present();
    return;
  }
  const int32_t nr = 1 + ((k2 + 128) >> 8);
  const int32_t nrr = nr > NR ? NR : nr;
  // the flame
  const int32_t yc = ((at3(STAND, k4) - 2) << 8) - (cand >> 8) - ((fl - 256) >> 2);  // Q8 world rows
  const int32_t B = (heat * fl) >> 8;  // the flame's light
  const int32_t sz = 70 + ((heat * (52 + ((k3 + 256) >> 2))) >> 8);  // the flame's size, Q8 world
  // the twist and each ring's bearing
  const int32_t twa = (tw >> 8) & 65535;
  // the holes: Fretwork above the middle opens them, below it fattens the figures
  const int32_t hr = k1 > 0 ? k1 * 7 / 256 : 0;  // hole radius, Q2 world
  const int32_t fat = k1 < 0 ? -k1 * 6 / 256 : 0;
  for (int32_t i = 0; i < nrr; i++) {
    const int32_t nuq = NU[i] << 8;
    const int32_t ph = ((PH[i] >> 8) + twa) & 65535;
    const int32_t base = (ph * NU[i]) >> 8;
    const int32_t lat = (dl * (4096 - RR[i])) >> 12;
    int32_t of = (base + lat) % nuq;
    if (of < 0) of += nuq;
    int32_t ob = (base - lat) % nuq;
    if (ob < 0) ob += nuq;
    OFF[i * 2] = of;
    OFF[i * 2 + 1] = ob;
    // the texel each column sees on this ring this frame, near side and far side
    for (int32_t side = 0; side < 2; side++) {
      const int32_t* TU = side ? TUB : TUF;
      const int32_t off = side ? ob : of, o = (i * 2 + side) * W;
      for (int32_t x = XL; x < XR; x++) {
        int32_t tu = TU[i * W + x] + off;
        if (tu >= nuq) tu -= nuq;
        const int32_t iu = tu >> 8;
        IU[o + x] = (int16_t)iu;
        IU1[o + x] = (int16_t)(iu + 1 == NU[i] ? 0 : iu + 1);
        FU[o + x] = (uint8_t)(tu & 255);
        HU[o + x] = (uint8_t)((tu & ((HP << 8) - 1)) >> 5);
      }
    }
    // the penumbra: the flame's size times what is left of the way to the shade, and the paper's own blur
    const int32_t bl = 3 + (((sz * (4096 - RR[i])) >> 12) >> 5);
    for (int32_t side = 0; side < 2; side++) {
      const int32_t kb = (128 << 8) / (bl + side * 7);
      KB[i * 2 + side] = kb;
      // paper this far outside a figure throws no shadow, and this far inside one throws all of it
      const int32_t t = (32768 + kb - 1) / kb;
      TH[i * 2 + side] = (t > 40 ? 40 : t) + fat;
      DT[i * 2 + side] = hr ? -1000 : fat - (32513 + kb - 1) / kb;
    }
    // the row of the band each row of the shade sees, Q8 texels
    const int32_t y0 = (Y0[i] - PADV) << 8;
    for (int32_t y = 0; y < H; y++) {
      const int32_t d = (y << 8) + 128 - yc;
      RV[i * H + y] = yc + (((d >> 4) * RR[i]) >> 8) - y0;
    }
  }
  // light along the shade, falling away from the flame's height
  for (int32_t y = 0; y < H; y++) {
    const int32_t d = ((y << 8) + 128 - yc) >> 4;
    LV[y] = (B * 692224) / (692224 + d * d);
  }
  // the ribs, eight bamboo strips inside the paper
  for (int32_t x = 0; x < W; x++) RIB[x] = 256;
  for (int32_t k = 0; k < 8; k++) {
    const int32_t a = (((k << 13) + twa) & 65535) >> 4;
    if (cs(a) <= 0) continue;
    const int32_t xr = CXH + ((sn(a) * 2 * R) >> 14);
    for (int32_t x = 0; x < W; x++) {
      const int32_t d = iabs(2 * x + 1 - xr);
      if (d < 3) {
        const int32_t v = 256 - (3 - d) * 110 / 3;
        if (v < RIB[x]) RIB[x] = v;
      }
    }
  }
  // each column's paper: darker towards the limbs and at a rib, and where its grain is
  const int32_t tw9 = twa >> 9;
  for (int32_t x = XL; x < XR; x++) {
    CX[x] = (LC[x] * RIB[x]) >> 8;
    CI[x] = (((AZF[x] >> 9) + tw9) & 127) * 131;
  }
  for (int32_t y = 0; y < H; y++) {
    if (y < TOP || y >= BOT) {
      for (int32_t x = 0; x < W; x++) {
        int32_t r = 0, g = 0, b = 0;
        const int32_t ax = iabs(2 * x + 1 - CXH);
        if ((y >= TOP - 4 && y < TOP) || (y >= BOT && y < BOT + 4)) {
          if (ax <= 2 * R + 2) {
            // the lacquered rims, lit at the lip that faces the paper
            const int32_t lip = y == TOP - 1 || y == BOT ? 1 : 0;
            const int32_t l = (LV[y == TOP - 1 || y < TOP ? TOP : BOT - 1] * (lip ? 60 : 14)) >> 8;
            r = 20 + l;
            g = 10 + (l >> 1);
            b = 6 + (l >> 3);
          }
        } else if (y < TOP - 4 && ax <= 1) {
          r = 22;
          g = 14;
          b = 8;
        } else {
          // the room: a little light on the wall behind
          const int32_t ex = ax > 2 * R ? (ax - 2 * R) >> 1 : 0;
          const int32_t yy = y < TOP ? TOP : BOT - 1;
          const int32_t h = ((LV[yy] * RQ[ex]) >> 16) >> (y < TOP - 4 || y >= BOT + 4 ? 2 : 1);
          r = (h * 90) >> 8;
          g = (h * 34) >> 8;
          b = (h * 10) >> 8;
        }
        PFCanvas::setPixel(x, y, (uint8_t)r, (uint8_t)g, (uint8_t)b);
      }
      continue;
    }
    const int32_t lvy = LV[y];
    // the wall either side of the shade
    for (int32_t x = 0; x < W; x++) {
      if (x == XL) x = XR;
      if (x >= W) break;
      const int32_t ex = (iabs(2 * x + 1 - CXH) - 2 * R) >> 1;
      const int32_t h = ((lvy * RQ[ex]) >> 16) >> 1;
      PFCanvas::setPixel(x, y, (uint8_t)((h * 90) >> 8), (uint8_t)((h * 34) >> 8), (uint8_t)((h * 10) >> 8));
    }
    // the shadows, ring by ring: the near side in every column of every row, the far side, which
    // the paper blurs, in every other column of every other row
    const int32_t odd = y & 1;
    for (int32_t x = XL; x < XR; x++) TF[x] = 256;
    if (!odd)
      for (int32_t x = XL; x < XR; x++) TB[x] = 256;
    for (int32_t i = 0; i < nrr; i++) {
      const int32_t tv = RV[i * H + y];
      if (tv < 0 || tv >= (NVP[i] - 1) << 8) continue;
      const int32_t iv = tv >> 8, fv = tv & 255;
      const int32_t thf = TH[i * 2], thb = TH[i * 2 + 1];
      if (RMIN[ROFF[i] + iv] >= ((odd || thf > thb) ? thf : thb)) continue;
      const int32_t nu = NU[i];
      const int32_t r0 = TOFF[i] + iv * nu;
      const int8_t* t0 = TEX + r0;
      const int8_t* t1 = t0 + nu;
      const int8_t* m0 = MN + r0;
      const int8_t* x0 = MX + r0;
      const uint8_t* hrow = HD + ((tv & ((HP << 9) - 1)) >> 5) * HP * 8;
      for (int32_t side = 0; side < (odd ? 1 : 2); side++) {
        int32_t* T = side ? TB : TF;
        const int32_t o = (i * 2 + side) * W, kb = KB[i * 2 + side];
        const int16_t* iup = IU + o;
        const int32_t th = TH[i * 2 + side], dt = DT[i * 2 + side];
        for (int32_t x = XL; x < XR; x += 1 + side) {
          const int32_t iu = iup[x];
          if (m0[iu] >= th) continue;
          if (x0[iu] <= dt) {
            T[x] = (T[x] * 24) >> 8;
            continue;
          }
          const int32_t fu = FU[o + x], iu1 = IU1[o + x];
          const int32_t a0 = t0[iu], a1 = t0[iu1], b0 = t1[iu], b1 = t1[iu1];
          const int32_t ta = a0 + (((a1 - a0) * fu) >> 8), tb = b0 + (((b1 - b0) * fu) >> 8);
          int32_t sd = ta + (((tb - ta) * fv) >> 8) - fat;
          if (hr > sd) {
            // a hole, kept a world unit back from the figure's outline so the cut leaves a rim
            int32_t hd = hr - hrow[HU[o + x]];
            if (hd > -sd - 4) hd = -sd - 4;
            if (hd > sd) sd = hd;
          }
          int32_t al = 128 - ((sd * kb) >> 8);
          if (al <= 0) continue;
          if (al > 256) al = 256;
          T[x] = (T[x] * (256 - ((al * 232) >> 8))) >> 8;
        }
      }
    }
    if (!odd)
      for (int32_t x = XL; x < XR; x += 2) {
        const int32_t w = TB[x] * 56 + (22 << 8);
        TBW[x] = w;
        TBW[x + 1] = w;
      }
    // the paper, lit through what is left
    const int32_t rb = (y >> 1) * 977, l9 = lvy * 9;
    for (int32_t x = XL; x < XR; x++) {
      const int32_t tr = (TF[x] * 200 + TBW[x]) >> 8;
      const int32_t pn = 238 + (int32_t)(((uint32_t)(CI[x] + rb) * 2654435761u >> 24) & 31);
      int32_t v = (((l9 * CX[x]) >> 8) * tr) >> 8;
      v = (v * pn) >> 9;
      if (v > 1023) v = 1023;
      const int32_t o = v * 3;
      PFCanvas::setPixel(x, y, PAL[o], PAL[o + 1], PAL[o + 2]);
    }
  }
  PFCanvas::present();
}
void setup() { tables(); }
}  // namespace Jumadeung
