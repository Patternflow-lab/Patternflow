// ===== Patternflow pattern =====
// Title:   Last Green
// Family:  leaffall
// Idea:    Every leaf on a branch held up against a low sun keeps its own year, so beside a bud unfolding lime green another leaf is drawing its green back out along its veins toward the stalk, reddening where the sun comes through it and staying yellow where it is thin, browning in from the edge until it lets go and tumbles away, while the light comes through every leaf and darkens wherever two overlap.
// Author:  patternflow-lab
// Date:    2026-12-16
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: autumn leaf senescence, chlorophyll broken down first between the veins and at the margin and its nitrogen drawn out through the veins to the twig, carotenoids left showing and anthocyanins made in sunlit tissue on cold nights; light transmitted through stacked leaves multiplying; original, pattern round 553
// Round:   553
// ===============================
// @matrix 64x128
// @knobs Palm=-1..1, Leaves=0..4, Chill=-1..1, Drought=-1..1
//
// Twin of last-green.js: the same integers in the same order, so the panel
// shows the frames the Lab does. See the JS for what the knobs and the picture do.
//
// Cost: the leaf shapes are four 64 by 64 textures made at the start and
// again, one a frame, while Palm or the count is changing. A frame repaints
// eight rows of the sky where the sun now stands, copies the sky, walks each
// leaf's turned rectangle row by row sampling its texture, and multiplies the
// light by what the leaf lets through. Buffers: the sky and the light, 16 bits
// a channel, the textures, the branch's cover twice and a cover flag per LED,
// 152 KB from PFMem.
#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace LastGreen {
const char* NAME = "Last Green";
const char* const KNOB_LABELS[4] = {"Palm", "Leaves", "Chill", "Drought"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int NPX = W * H;
constexpr int32_t TICK = 16667;
constexpr int WARM = 120;
constexpr int NL = 11;
constexpr int TS = 64;
constexpr int TS2 = TS * TS;
constexpr int I0 = 18;
constexpr int J0 = 32;
constexpr int NV = 4;
constexpr int32_t LMAX = 1023;
constexpr int32_t ON = 0, FALLING = 1, BARE = 2;

static const int32_t LLEN[5] = {46, 38, 32, 28, 25};
static const int32_t LIME[3] = {150, 228, 40};
static const int32_t GREEN[3] = {46, 160, 22};
static const int32_t YEL[3] = {255, 186, 14};
static const int32_t ORA[3] = {255, 100, 8};
static const int32_t RED[3] = {220, 26, 12};
static const int32_t CRIM[3] = {120, 6, 40};
static const int32_t BROWN[3] = {100, 46, 12};
static const int32_t CREAM[3] = {255, 240, 150};
static const int32_t TWIGS[2][8] = {
    {60, -6, 40, 50, 10, 124, 420, 170},
    {36, 62, 52, 74, 66, 108, 260, 120},
};

float palmK = 0.0f;
float leavesK = 2.0f;
float chillK = 0.0f;
float droughtK = 0.06f;

static int16_t SIN[1024];
static int16_t ATAN[257];
static int16_t FALL[256];
static uint8_t TM[LMAX + 1];
static bool tabled = false;

static uint16_t* SKY = nullptr;  // NPX * 3, the sky with the branch painted over it
static uint16_t* LB = nullptr;   // NPX * 3, the light
static uint16_t* TEX = nullptr;  // NV * TS2
static uint8_t* TWA = nullptr;   // NPX, how much of each LED the branch covers
static uint8_t* TWC = nullptr;   // NPX, the LEDs the branch covers outright
static uint8_t* CV = nullptr;    // NPX, the LEDs a leaf already covers this frame
static int16_t GRAD[H * 3];

static int init = 0;
static int32_t acc = 0, tk = 0;
static uint32_t sr = 1, seed = 1;
static int32_t k1 = 0, k2 = 512, k3 = 0, k4 = 15, p = 128, pq = 16, n = 7, c01 = 128, d01 = 128;
static int32_t lay = -1, layp = -1, built = 0, dirty = 0, S = 32;
static int32_t breeze = 0, gust = 0, gamp = 0, cloudT = 0, cloudA = 0, cloudN = 2400, cf = 256, frost = 0;
static int32_t EXT[NV * 3];
static int32_t NXq[NL], NYq[NL], AB[NL], LB0[NL], AJ[NL], A0[NL], LEN[NL], VAR[NL], MIR[NL];
static int32_t P[NL], RATE[NL], PD[NL], SUNE[NL], ST[NL], WAIT[NL], PH[NL * 3];
static int32_t FX[NL], FY[NL], FVY[NL], FA[NL], FS[NL], FT[NL];
static int16_t PAL[NL * 64 * 3];
static int32_t VC[NL * 3];
static int32_t LC7[7], LS7[7], LK7[7], LSD7[7];
static uint32_t sph = 0;
static int32_t srow = 0;
static int32_t SUN[2];

static inline int32_t clampi(int32_t v, int32_t lo, int32_t hi) { return v < lo ? lo : v > hi ? hi : v; }
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t iabs(int32_t a) { return a < 0 ? -a : a; }
static inline int32_t COS(int32_t a) { return SIN[(a + 256) & 1023]; }
static inline uint32_t rnd32() { return esp_random(); }
static int32_t isqrt(int32_t n0) {
  if (n0 <= 0) return 0;
  uint32_t v = (uint32_t)n0;
  uint32_t bit = 1u << ((31 - __builtin_clz(v)) & ~1);
  uint32_t res = 0;
  while (bit) {
    if (v >= res + bit) {
      v -= res + bit;
      res = (res >> 1) + bit;
    } else {
      res >>= 1;
    }
    bit >>= 2;
  }
  return (int32_t)res;
}
static inline uint32_t hash(uint32_t a) {
  a = (a ^ (a >> 16)) * 0x45d9f3bu;
  a = (a ^ (a >> 16)) * 0x45d9f3bu;
  return a ^ (a >> 16);
}
static inline uint32_t xr() {
  uint32_t x = sr;
  x ^= x << 13;
  x ^= x >> 17;
  x ^= x << 5;
  sr = x;
  return x;
}
static inline int32_t rr(int32_t m) { return (int32_t)(((xr() >> 16) * (uint32_t)m) >> 16); }

static int32_t iatan2(int32_t y, int32_t x) {
  if (x == 0 && y == 0) return 0;
  const int32_t ax = iabs(x), ay = iabs(y);
  int32_t a = ay <= ax ? ATAN[(ay * 256) / ax] : 256 - ATAN[(ax * 256) / ay];
  if (x < 0) a = 512 - a;
  return y < 0 ? -a : a;
}

static void tables() {
  for (int i = 0; i < 512; i++) {
    const int64_t v = (int64_t)i * (512 - i);
    const int32_t q = (int32_t)((v * 262144) / (1310720 - 4 * v));
    SIN[i] = (int16_t)q;
    SIN[i + 512] = (int16_t)-q;
  }
  {
    int32_t a = 0;
    for (int k = 0; k <= 256; k++) {
      while (a < 128 && (int32_t)SIN[a] * 256 < k * (int32_t)SIN[a + 256]) a++;
      ATAN[k] = (int16_t)a;
    }
  }
  {
    int32_t f = 16384;
    for (int i = 0; i < 256; i++) {
      FALL[i] = (int16_t)((f + 32) >> 6);
      f = (f * 15880) >> 14;
    }
  }
  for (int i = 0; i <= LMAX; i++) TM[i] = (uint8_t)(i < 170 ? i : 170 + (85 * (i - 170)) / (i - 170 + 85));
  tabled = true;
}

static inline void bez(const int32_t* tw, int32_t t, int32_t* out) {
  const int32_t u = 256 - t;
  const int32_t ax = tw[0] << 8, ay = tw[1] << 8, bx = tw[2] << 8, by = tw[3] << 8, cx = tw[4] << 8, cy = tw[5] << 8;
  const int32_t px = (ax * u + bx * t) >> 8, py = (ay * u + by * t) >> 8;
  const int32_t qx = (bx * u + cx * t) >> 8, qy = (by * u + cy * t) >> 8;
  out[0] = (px * u + qx * t) >> 8;
  out[1] = (py * u + qy * t) >> 8;
}

static int32_t JN[2];
static void twigAt(int w, int32_t t, int32_t* out) {
  bez(TWIGS[w], t, out);
  if (w == 0) {
    out[0] += ((SIN[(t * 5) & 1023] * 420) >> 14) + ((SIN[(t * 13 + 200) & 1023] * 170) >> 14);
  } else {
    out[0] += ((JN[0] * (256 - t)) >> 8) + ((SIN[(t * 7) & 1023] * 260) >> 14);
    out[1] += (JN[1] * (256 - t)) >> 8;
  }
}

// the sky's colour by row, and the branch: how much of each LED it covers, and which it covers outright
static void skyTable() {
  JN[0] = JN[1] = 0;
  twigAt(0, 141, JN);
  JN[0] -= 36 << 8;
  JN[1] -= 62 << 8;
  for (int y = 0; y < H; y++) {
    const int32_t t = (y * 256) / (H - 1);
    const int32_t t2 = (t * t) >> 8;
    GRAD[y * 3] = (int16_t)(10 + ((t2 * 36) >> 8));
    GRAD[y * 3 + 1] = (int16_t)(26 + ((t2 * 52) >> 8));
    GRAD[y * 3 + 2] = (int16_t)(84 + ((t2 * 30) >> 8));
  }
  uint8_t* const TW = TWA;
  memset(TW, 0, NPX);
  int32_t pt[2];
  for (int w = 0; w < 2; w++) {
    const int32_t* tw = TWIGS[w];
    for (int32_t t = 0; t <= 256; t += 2) {
      twigAt(w, t, pt);
      const int32_t r = tw[6] + (((tw[7] - tw[6]) * t) >> 8);
      const int32_t x0 = (pt[0] - r - 256) >> 8, x1 = (pt[0] + r + 256) >> 8, y0 = (pt[1] - r - 256) >> 8, y1 = (pt[1] + r + 256) >> 8;
      for (int32_t y = imax(0, y0); y <= imin(H - 1, y1); y++)
        for (int32_t x = imax(0, x0); x <= imin(W - 1, x1); x++) {
          const int32_t dx = (x << 8) + 128 - pt[0], dy = (y << 8) + 128 - pt[1];
          const int32_t d = isqrt(dx * dx + dy * dy);
          const int32_t a = clampi(r + 128 - d, 0, 255);
          if (a > TW[y * W + x]) TW[y * W + x] = (uint8_t)a;
        }
    }
  }
  for (int i = 0; i < NPX; i++) TWC[i] = TW[i] >= 128 ? 1 : 0;
}

static void sunAt(int32_t* out) {
  const int32_t t = tk, ph = (int32_t)sph;
  out[0] = (22 << 8) + ((SIN[(((t * 47) >> 10) + ph) & 1023] * 3584) >> 14) + ((SIN[(((t * 83) >> 10) + (ph >> 3)) & 1023] * 1792) >> 14);
  out[1] = (88 << 8) + ((SIN[(((t * 29) >> 10) + (ph >> 5)) & 1023] * 4608) >> 14) + ((SIN[(((t * 60) >> 10) + (ph >> 7)) & 1023] * 1536) >> 14);
}

static void skyRows(int32_t y0, int32_t y1) {
  sunAt(SUN);
  const int32_t sx = SUN[0], sy = SUN[1];
  const int32_t hz = c01 < 128 ? (128 - c01) : 0, dp = c01 > 128 ? ((c01 - 128) * 3) >> 2 : 0;
  const int32_t rad2 = 1600 + (128 - c01) * 10, lim = rad2 << 8;
  for (int32_t y = y0; y < y1; y++) {
    int32_t r = GRAD[y * 3], g = GRAD[y * 3 + 1], b = GRAD[y * 3 + 2];
    r += ((92 - r) * hz) >> 8;
    g += ((96 - g) * hz) >> 8;
    b += ((104 - b) * hz) >> 8;
    r -= (r * dp) >> 8;
    g -= (g * dp) >> 8;
    b -= (b * dp) >> 8;
    const int32_t dy = ((y << 8) + 128 - sy) >> 4;
    for (int32_t x = 0; x < W; x++) {
      const int32_t dx = ((x << 8) + 128 - sx) >> 4;
      const int32_t d2 = dx * dx + dy * dy;
      const int32_t f = d2 < lim ? FALL[d2 / rad2] : 0;
      const int32_t pp = y * W + x, q = pp * 3;
      int32_t c0 = r + ((f * 210) >> 8), c1 = g + ((f * 150) >> 8), c2 = b + ((f * 40) >> 8);
      const int32_t a = TWA[pp];
      if (a) {
        c0 += ((34 - c0) * a) >> 8;
        c1 += ((22 - c1) * a) >> 8;
        c2 += ((16 - c2) * a) >> 8;
      }
      SKY[q] = (uint16_t)c0;
      SKY[q + 1] = (uint16_t)c1;
      SKY[q + 2] = (uint16_t)c2;
    }
  }
}

static void reset() {
  init = 0;
  acc = 0;
  tk = 0;
  sr = seed = 1;
  k1 = 0; k2 = 512; k3 = 0; k4 = 15;
  p = 128; pq = 16; n = 7; c01 = 128; d01 = 128;
  lay = -1; layp = -1; built = 0; dirty = 0; S = 32;
  breeze = 0; gust = 0; gamp = 0; cloudT = 0; cloudA = 0; cloudN = 2400; cf = 256; frost = 0;
  for (int i = 0; i < NV * 3; i++) EXT[i] = 0;
  for (int k = 0; k < NL; k++) {
    NXq[k] = NYq[k] = AB[k] = LB0[k] = AJ[k] = A0[k] = LEN[k] = VAR[k] = MIR[k] = 0;
    P[k] = RATE[k] = PD[k] = SUNE[k] = ST[k] = WAIT[k] = 0;
    FX[k] = FY[k] = FVY[k] = FA[k] = FS[k] = FT[k] = 0;
  }
  for (int i = 0; i < NL * 3; i++) PH[i] = VC[i] = 0;
  for (int i = 0; i < NL * 64 * 3; i++) PAL[i] = 0;
  memset(TEX, 0, NV * TS2 * sizeof(uint16_t));
  memset(CV, 0, NPX);
  sph = 0;
  srow = 0;
  SUN[0] = SUN[1] = 0;
}

void setup() {
  if (!tabled) tables();
  if (!SKY) SKY = (uint16_t*)PFMem::alloc(NPX * 3 * sizeof(uint16_t));
  if (!LB) LB = (uint16_t*)PFMem::alloc(NPX * 3 * sizeof(uint16_t));
  if (!TEX) TEX = (uint16_t*)PFMem::alloc(NV * TS2 * sizeof(uint16_t));
  if (!TWA) TWA = (uint8_t*)PFMem::alloc(NPX);
  if (!TWC) TWC = (uint8_t*)PFMem::alloc(NPX);
  if (!CV) CV = (uint8_t*)PFMem::alloc(NPX);
  if (SKY && LB && TEX && TWA && TWC && CV) {
    skyTable();
    reset();
  }
}

static bool ready() { return SKY && LB && TEX && TWA && TWC && CV; }

static int32_t knob256(float v, int32_t lo, int32_t hi) {
  const int32_t q = PFMath::ifloor(v * 256.0f);
  return q < lo ? lo : q > hi ? hi : q;
}

static inline int32_t jit(uint32_t h0, int32_t k, int32_t r) {
  return (int32_t)((hash(h0 + (uint32_t)k * 131u) >> 20) % (uint32_t)(2 * r + 1)) - r;
}

static void buildVariant(int v) {
  const uint32_t h0 = hash(seed + (uint32_t)v * 7919u);
  const int32_t L16 = S * 16;
  const int32_t a1 = clampi(((p - 40) * 256) / 80, 0, 256);
  const int32_t a2 = clampi(((p - 104) * 256) / 80, 0, 256);
  const int32_t a3 = clampi(((p - 176) * 256) / 80, 0, 256);
  int32_t LA[4], LL[4], LWq[4];
  LA[0] = 0;
  LA[1] = 104 + ((p * 40) >> 8) + jit(h0, 3, 5);
  LA[2] = 236 + ((p * 24) >> 8) + jit(h0, 5, 6);
  LA[3] = 352 + jit(h0, 7, 6);
  LL[0] = 256 + jit(h0, 2, 10);
  LL[1] = ((222 + jit(h0, 4, 12)) * a1) >> 8;
  LL[2] = ((170 + jit(h0, 6, 12)) * a2) >> 8;
  LL[3] = ((112 + jit(h0, 8, 10)) * a3) >> 8;
  LWq[0] = 72 + ((p * 28) >> 8) - ((p * p * 40) >> 16) + jit(h0, 1, 4);
  LWq[1] = 62;
  LWq[2] = 66;
  LWq[3] = 74;
  const int NLB = 1 + (LL[1] > 0 ? 2 : 0) + (LL[2] > 0 ? 2 : 0) + (LL[3] > 0 ? 2 : 0);
  {
    int m = 0;
    for (int k = 0; k < 4; k++) {
      if (LL[k] <= 0) continue;
      for (int sd = k == 0 ? 1 : -1; sd <= 1; sd += 2) {
        const int32_t a = (sd * LA[k]) & 1023;
        LC7[m] = COS(a);
        LS7[m] = SIN[a];
        LK7[m] = k;
        LSD7[m] = sd;
        m++;
        if (k == 0) break;
      }
    }
  }
  const int32_t asym = 256 + jit(h0, 9, 16);
  const int32_t teeth = 10 + ((p * 6) >> 8) + jit(h0, 10, 2);
  const int32_t sig = (L16 * (44 - ((p * 10) >> 8))) >> 8;
  const int32_t Dv = (L16 * 44) >> 8;
  const int32_t Dm = (L16 * 56) >> 8;
  const int32_t B16 = (L16 * 30) >> 8;
  uint16_t* const T = TEX + v * TS2;
  const int32_t R16 = ((LL[0] * L16) >> 8) + 16;
  int32_t LK16[4];
  for (int k = 0; k < 4; k++) LK16[k] = (LL[k] * L16) >> 8;
  int32_t umin = TS, umax = 0, vmax = 0;
  for (int i = 0; i < TS; i++) {
    const int32_t U = (i - I0) << 4;
    for (int j = 0; j < TS; j++) {
      const int32_t V = (j - J0) << 4;
      const int32_t r16 = isqrt(U * U + V * V);
      if (r16 > R16) {
        T[i * TS + j] = 0;
        continue;
      }
      int32_t depth = -(1 << 20), bs = 0, bt = 0, bl = 0, bk = 0;
      for (int m = 0; m < NLB; m++) {
        const int32_t k = LK7[m];
        const int32_t sv = (U * LC7[m] + V * LS7[m]) >> 14, tv = (V * LC7[m] - U * LS7[m]) >> 14;
        const int32_t Lk = LK16[k];
        if (sv <= -B16 || sv >= Lk) continue;
        const int32_t u = ((sv + B16) * 256) / (Lk + B16);
        int32_t h = (isqrt(u << 8) * (256 - u) * 10) >> 10;
        h = (h * LWq[k] * Lk) >> 16;
        if ((tv < 0) != (LSD7[m] < 0)) h = (h * asym) >> 8;
        const int32_t saw = (u * teeth) & 255;
        h = (h * (256 - ((saw * 14) >> 8))) >> 8;
        const int32_t at = iabs(tv);
        int32_t d = h - at;
        const int32_t dt = Lk - sv;
        if (dt < d) d = dt;
        if (d > depth) {
          depth = d;
          bs = sv;
          bt = tv;
          bl = Lk;
          bk = k;
        }
      }
      const int32_t cov = clampi(depth + 8, 0, 16);
      if (cov <= 0) {
        T[i * TS + j] = 0;
        continue;
      }
      const int32_t at = iabs(bt);
      const int32_t len = (bl * 15) >> 4;
      int32_t best;
      if (bs > -8 && bs < len) {
        const int32_t wv = 6 + (8 * (len - (bs > 0 ? bs : 0))) / (len + 1);
        best = imax(0, at - wv);
      } else if (bs <= -8) {
        best = imax(0, isqrt(bs * bs + at * at) - 8);
      } else {
        best = imax(0, (bs - len) + at);
      }
      if (bk > 0) best += (best * (256 - (bk == 1 ? a1 : bk == 2 ? a2 : a3))) >> 8;
      int32_t dsec = 1 << 20;
      const int32_t ss = bs - ((at * 230) >> 8);
      if (ss > 0) {
        const int32_t ph = ss % sig;
        dsec = imax(0, ((imin(ph, sig - ph) * 190) >> 8) - 4);
      }
      const int32_t vein = imax(clampi(7 - (best * 7) / 10, 0, 7), clampi(4 - (dsec * 4) / 7, 0, 4));
      const int32_t vm = clampi((best * 256) / Dv, 0, 256);
      const int32_t vs = clampi((dsec * 640) / sig, 0, 256);
      const int32_t mr = clampi(256 - (depth * 256) / Dm, 0, 256);
      const int32_t br = clampi((r16 * 256) / L16, 0, 256);
      const int32_t nz = (int32_t)((hash(h0 + (uint32_t)(i >> 1) * 97u + (uint32_t)(j >> 1) * 7121u) >> 24) % 13u) - 6;
      const int32_t rho = clampi(((vm * 108 + vs * 56 + mr * 52 + br * 40) >> 8) + nz, 0, 255);
      T[i * TS + j] = (uint16_t)((rho << 8) | (vein << 5) | cov);
      if (i < umin) umin = i;
      if (i > umax) umax = i;
      const int32_t aV = j < J0 ? J0 - j : j - J0;
      if (aV > vmax) vmax = aV;
    }
  }
  EXT[v * 3] = umin;
  EXT[v * 3 + 1] = umax + 1;
  EXT[v * 3 + 2] = vmax + 1;
}

static void layout() {
  lay = n;
  layp = pq;
  int32_t pt[2], tan[2];
  const int32_t wo = clampi((p - 128) * 2, 0, 256);
  const int32_t nm = n - (n * 2) / 5;
  const int32_t ns = n - nm;
  for (int k = 0; k < n; k++) {
    const bool onMain = k < nm;
    const int32_t kk = onMain ? k : k - nm, cnt = onMain ? nm : ns;
    const int32_t t0 = onMain ? 26 : 70, span = onMain ? 210 : 180, np = (cnt + 1) >> 1;
    const int32_t tA = t0 + ((kk * 2 + 1) * span) / (cnt * 2);
    const int32_t tO = t0 + ((((kk >> 1) * 2) + 1) * span) / (np * 2);
    const int32_t t = tA + (((tO - tA) * wo) >> 8);
    twigAt(onMain ? 0 : 1, t, pt);
    twigAt(onMain ? 0 : 1, t + 4, tan);
    const int32_t ta = iatan2(tan[1] - pt[1], tan[0] - pt[0]);
    const int32_t side = (kk & 1) ? 1 : -1;
    const uint32_t hj = hash(seed + (uint32_t)k * 977u);
    int32_t a = ta + side * (180 + (int32_t)((hj >> 8) % 70u));
    int32_t d = 256 - a;
    d = ((d + 512) & 1023) - 512;
    a = a + ((d * 50) >> 8);
    NXq[k] = pt[0];
    NYq[k] = pt[1];
    AB[k] = a & 1023;
    A0[k] = (AB[k] + AJ[k]) & 1023;
    LB0[k] = LLEN[(n - 3) >> 1] << 8;
    PH[k * 3] = hj & 1023;
    PH[k * 3 + 1] = (hj >> 10) & 1023;
    PH[k * 3 + 2] = (hj >> 20) & 1023;
  }
}

static void bud(int k) {
  ST[k] = BARE;
  WAIT[k] = 120 + rr(360);
  AJ[k] = rr(100) - 50;
  A0[k] = (AB[k] + AJ[k]) & 1023;
  LEN[k] = (LB0[k] * (216 + rr(72))) >> 8;
  VAR[k] = rr(NV);
  MIR[k] = rr(2);
  P[k] = -32768;
  RATE[k] = 18 + rr(10);
  PD[k] = 86000 + rr(12000);
  SUNE[k] = 96 + rr(160);
}

static void knobs() {
  const int32_t q = (k1 + 256) >> 4;
  n = 3 + 2 * ((k2 + 128) >> 8);
  c01 = (k3 + 256) >> 1;
  d01 = (k4 + 256) >> 1;
  const int32_t s2 = imin(42, LLEN[(n - 3) >> 1]);
  if (q != pq || s2 != S || !built) {
    pq = q;
    S = s2;
    dirty = (1 << NV) - 1;
  }
  p = clampi(pq << 3, 0, 256);
}

static void tick() {
  tk = (tk + 1) & 0xfffff;
  if (gust > 0) {
    gust--;
  } else if (rr(1500) == 0) {
    gust = 60 + rr(120);
    gamp = 120 + rr(200);
  }
  const int32_t sw = 96 + ((SIN[((tk * 3) >> 4) & 1023] * 40) >> 14) + ((SIN[(((tk * 5) >> 5) + 300) & 1023] * 30) >> 14);
  const int32_t g = gust > 0 ? (gamp * SIN[((gust * 512) / 180) & 511]) >> 14 : 0;
  breeze = sw + g;
  if (cloudT > 0) {
    cloudT--;
    const int32_t a = (cloudT * 512) / cloudN;
    cf = 256 - ((cloudA * SIN[a & 511]) >> 14);
  } else {
    cf = 256;
    if (rr(4200) == 0) {
      cloudN = 600 + rr(600);
      cloudT = cloudN;
      cloudA = 120 + rr(100);
    }
  }
  if (frost > 0) {
    frost--;
  } else if (c01 > 160 && rr(9000) < ((c01 - 160) >> 2)) {
    frost = 90;
  }
  const int32_t speed = 200 + ((d01 * 120) >> 8);
  for (int k = 0; k < n; k++) {
    if (ST[k] == BARE) {
      if (--WAIT[k] <= 0) ST[k] = ON;
      continue;
    }
    if (ST[k] == ON) {
      P[k] += (RATE[k] * speed) >> 8;
      const int32_t pd = PD[k] - ((d01 * 14000) >> 8) + (128 - c01) * 128;
      bool drop = P[k] >= pd;
      if (!drop && P[k] > pd - 16000 && (gust > 0 || frost > 0) && rr(90) == 0) drop = true;
      if (drop) {
        ST[k] = FALLING;
        FX[k] = 0;
        FY[k] = 0;
        FVY[k] = 0;
        FA[k] = 0;
        const int32_t sg = rr(2) ? 1 : -1;
        FS[k] = sg * (1 + rr(5));
        FT[k] = rr(1024);
      }
      continue;
    }
    const int32_t cw = COS(FT[k]);
    FVY[k] += 2 + ((6 * iabs(cw)) >> 14) - (FVY[k] >> 4);
    FX[k] += (breeze - 90) >> 3;
    FY[k] += FVY[k];
    FA[k] += FS[k];
    FT[k] += 8 + iabs(FS[k]);
    const int32_t fx = NXq[k] + FX[k];
    if (NYq[k] + FY[k] > ((H + 60) << 8) || fx > ((W + 60) << 8) || fx < -(60 << 8)) bud(k);
  }
}

static void palette(int k) {
  const int32_t Pk = P[k] >> 4;
  int16_t* const pal = PAL + k * 192;
  const int32_t gg = clampi(((Pk + 2048) * 256) / 3600, 0, 256);
  const int32_t GR0 = LIME[0] + (((GREEN[0] - LIME[0]) * gg) >> 8);
  const int32_t GR1 = LIME[1] + (((GREEN[1] - LIME[1]) * gg) >> 8);
  const int32_t GR2 = LIME[2] + (((GREEN[2] - LIME[2]) * gg) >> 8);
  const int32_t sh = (128 - c01) * 6;
  const int32_t gth = Pk < 1434 + sh ? 420 : 420 - ((Pk - 1434 - sh) * 560) / 2457;
  const int32_t bw = 110 - ((c01 * 92) >> 8);
  const int32_t ramp = clampi(((Pk - 1800 - sh) * 256) / 1600, 0, 256);
  const int32_t A = clampi(((((24 + ((c01 * 3) >> 1)) * SUNE[k]) >> 8) * ramp) >> 8, 0, 256);
  int32_t bth = 620 - ((Pk - 3700) * 760) / 2400;
  const int32_t scorch = d01 > 128 ? ((d01 - 128) * clampi(((Pk - 1200) * 256) / 2000, 0, 256)) >> 8 : 0;
  if (bth > 300 - scorch) bth = 300 - scorch;
  for (int ri = 0; ri < 64; ri++) {
    const int32_t r = (ri << 2) + 2;
    const int32_t Rr = (A * clampi(((r - 10) * 256) / 40, 0, 256)) >> 8;
    int32_t c0, c1, c2;
    if (Rr < 128) {
      const int32_t f = Rr << 1;
      c0 = YEL[0] + (((ORA[0] - YEL[0]) * f) >> 8);
      c1 = YEL[1] + (((ORA[1] - YEL[1]) * f) >> 8);
      c2 = YEL[2] + (((ORA[2] - YEL[2]) * f) >> 8);
    } else {
      const int32_t f = (Rr - 128) << 1;
      c0 = ORA[0] + (((RED[0] - ORA[0]) * f) >> 8);
      c1 = ORA[1] + (((RED[1] - ORA[1]) * f) >> 8);
      c2 = ORA[2] + (((RED[2] - ORA[2]) * f) >> 8);
      if (c01 > 150) {
        const int32_t e = clampi(((c01 - 150) * 5 * (Rr - 128)) >> 8, 0, 256);
        c0 += ((CRIM[0] - c0) * e) >> 8;
        c1 += ((CRIM[1] - c1) * e) >> 8;
        c2 += ((CRIM[2] - c2) * e) >> 8;
      }
    }
    const int32_t wg = clampi(((gth - r) * 256) / bw + 128, 0, 256);
    c0 += ((GR0 - c0) * wg) >> 8;
    c1 += ((GR1 - c1) * wg) >> 8;
    c2 += ((GR2 - c2) * wg) >> 8;
    const int32_t wb = clampi(((r - bth) * 256) / 40 + 128, 0, 256);
    c0 += ((BROWN[0] - c0) * wb) >> 8;
    c1 += ((BROWN[1] - c1) * wb) >> 8;
    c2 += ((BROWN[2] - c2) * wb) >> 8;
    pal[ri * 3] = (int16_t)c0;
    pal[ri * 3 + 1] = (int16_t)c1;
    pal[ri * 3 + 2] = (int16_t)c2;
  }
  const int32_t b0 = pal[6], b1 = pal[7], b2 = pal[8];
  const int32_t vw = Pk > 4800 ? 40 : 130;
  VC[k * 3] = b0 + (((CREAM[0] - b0) * vw) >> 8);
  VC[k * 3 + 1] = b1 + (((CREAM[1] - b1) * vw) >> 8);
  VC[k * 3 + 2] = b2 + (((CREAM[2] - b2) * vw) >> 8);
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &palmK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &leavesK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &chillK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &droughtK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!ready()) return;
  k1 = knob256(palmK, -256, 256);
  k2 = knob256(leavesK, 0, 1024);
  k3 = knob256(chillK, -256, 256);
  k4 = knob256(droughtK, -256, 256);
  if (!init) {
    init = 1;
    sr = rnd32() | 1u;
    seed = xr();
    sph = hash(seed + 17u) & 0xfffffu;
  }
  knobs();
  if (lay != n) {
    layout();
    for (int k = 0; k < NL; k++) {
      bud(k);
      ST[k] = ON;
      WAIT[k] = 0;
      P[k] = -20000 + ((((k * 40503) & 65535) * 1719) >> 10);
    }
    for (int t = 0; t < WARM; t++) tick();
    skyRows(0, H);
  } else if (layp != pq) {
    layout();
  }
  if (dirty) {
    for (int v = 0; v < NV; v++)
      if (dirty & (1 << v)) {
        buildVariant(v);
        dirty &= ~(1 << v);
        if (built) break;
      }
    built = 1;
  }
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  acc += us;
  while (acc >= TICK) {
    acc -= TICK;
    tick();
  }
}

static inline void band(int32_t* B, int32_t v0, int32_t dv, int32_t dvy, int32_t lo, int32_t hi) {
  if (dv >= 16 || dv <= -16) {
    B[0] = ((dv > 0 ? lo - v0 : hi - v0) * 256) / dv;
    B[1] = ((dv > 0 ? hi - v0 : lo - v0) * 256) / dv;
    B[2] = (dvy * 256) / dv;
    B[3] = 1;
  } else {
    B[0] = v0;
    B[1] = 0;
    B[2] = dvy;
    B[3] = 0;
  }
}

static void drawLeaf(int k, int32_t bx, int32_t by, int32_t ang, int32_t lenq, int32_t face) {
  const int32_t sdx = (bx - SUN[0]) >> 4, sdy = (by - SUN[1]) >> 4;
  const int32_t su2 = (sdx * sdx + sdy * sdy) / 3136;
  const int32_t hz = c01 < 128 ? 128 - c01 : 0;
  const int32_t dk = (((cf * (150 + ((106 * (su2 < 256 ? FALL[su2] : 0)) >> 8))) >> 8) * (256 - hz)) >> 8;
  const int v = VAR[k];
  const bool mir = MIR[k] != 0;
  const uint16_t* const T = TEX + v * TS2;
  uint16_t* const L = LB;
  uint8_t* const C = CV;
  const int16_t* const pal = PAL + k * 192;
  const int32_t su = (S << 20) / lenq;
  const int32_t c = COS(ang), sn = SIN[ang & 1023];
  const int32_t dudx = (c * su) >> 14, dudy = (sn * su) >> 14;
  const int32_t dvdx = ((((-sn) * su) >> 14) * 256) / face, dvdy = (((c * su) >> 14) * 256) / face;
  const int32_t e0 = EXT[v * 3] - I0, e1 = EXT[v * 3 + 1] - I0, e2 = EXT[v * 3 + 2];
  const int32_t ua = (e0 * lenq) / S, ub = (e1 * lenq) / S, vb = (((e2 * lenq) / S) * face) >> 8;
  int32_t xmin = 1 << 30, xmax = -(1 << 30), ymin = 1 << 30, ymax = -(1 << 30);
  for (int q = 0; q < 4; q++) {
    const int32_t uu = (q & 1) ? ub : ua, vv = (q & 2) ? vb : -vb;
    const int32_t px = bx + ((uu * c - vv * sn) >> 14), py = by + ((uu * sn + vv * c) >> 14);
    if (px < xmin) xmin = px;
    if (px > xmax) xmax = px;
    if (py < ymin) ymin = py;
    if (py > ymax) ymax = py;
  }
  const int32_t x0 = imax(0, xmin >> 8), x1 = imin(W - 1, (xmax >> 8) + 1);
  const int32_t y0 = imax(0, ymin >> 8), y1 = imin(H - 1, (ymax >> 8) + 1);
  if (x0 > x1 || y0 > y1) return;
  const int32_t VC0 = VC[k * 3], VC1 = VC[k * 3 + 1], VC2 = VC[k * 3 + 2];
  const int32_t D0 = (250 * dk) >> 8, D1 = (216 * dk) >> 8, D2 = (130 * dk) >> 8;
  const int32_t Ulo = e0 << 12, Uhi = e1 << 12, Wlo = -((e2 + 1) << 12), Whi = (e2 + 1) << 12;
  const int32_t ox = (x0 << 8) + 128 - bx, oy0 = (y0 << 8) + 128 - by;
  int32_t ur = (ox * dudx + oy0 * dudy) >> 8, wr = (ox * dvdx + oy0 * dvdy) >> 8;
  int32_t BAND[8];
  band(BAND, ur, dudx, dudy, Ulo, Uhi);
  band(BAND + 4, wr, dvdx, dvdy, Wlo, Whi);
  const int32_t jb = mir ? 31 : 32, js = mir ? -1 : 1;
  for (int32_t y = y0; y <= y1; y++, ur += dudy, wr += dvdy) {
    int32_t a = -256, b = 256;
    bool out = false;
    for (int i = 0; i < 2; i++) {
      int32_t* const B = BAND + i * 4;
      if (B[3]) {
        const int32_t la = (B[0] >> 8) - 2, lb = (B[1] >> 8) + 2;
        if (la > a) a = la;
        if (lb < b) b = lb;
        B[0] -= B[2];
        B[1] -= B[2];
      } else {
        const int32_t vr = B[0];
        if (vr + 1024 < (i ? Wlo : Ulo) || vr - 1024 > (i ? Whi : Uhi)) out = true;
        B[0] += B[2];
      }
    }
    if (out) continue;
    const int32_t xa = x0 + a > x0 ? x0 + a : x0, xb = x0 + b < x1 ? x0 + b : x1;
    if (xa > xb) continue;
    int32_t u = ur + dudx * (xa - x0), w = wr + dvdx * (xa - x0);
    for (int32_t x = xa; x <= xb; x++, u += dudx, w += dvdx) {
      const int32_t ii = (u >> 12) + I0, jm = jb + js * (w >> 12);
      if ((ii | jm) & ~63) continue;
      const int32_t tx = T[(ii << 6) + jm];
      const int32_t cov = tx & 31;
      if (cov == 0) continue;
      const int32_t ri = (tx >> 10) * 3, vein = (tx >> 5) & 7;
      int32_t t0 = pal[ri], t1 = pal[ri + 1], t2 = pal[ri + 2];
      if (vein) {
        t0 += ((VC0 - t0) * vein) >> 3;
        t1 += ((VC1 - t1) * vein) >> 3;
        t2 += ((VC2 - t2) * vein) >> 3;
      }
      const int32_t pp = y * W + x, q = pp * 3;
      int32_t l0 = L[q], l1 = L[q + 1], l2 = L[q + 2];
      const int32_t o0 = l0, o1 = l1, o2 = l2;
      if (!C[pp]) {
        l0 += D0;
        l1 += D1;
        l2 += D2;
      }
      const int32_t n0 = (l0 * t0) >> 8, n1 = (l1 * t1) >> 8, n2 = (l2 * t2) >> 8;
      L[q] = (uint16_t)(o0 + (((n0 - o0) * cov) >> 4));
      L[q + 1] = (uint16_t)(o1 + (((n1 - o1) * cov) >> 4));
      L[q + 2] = (uint16_t)(o2 + (((n2 - o2) * cov) >> 4));
      if (cov >= 8) C[pp] = 1;
    }
  }
}

static void drawStalk(int32_t x0, int32_t y0, int32_t x1, int32_t y1, int32_t a) {
  uint16_t* const L = LB;
  const int32_t dx = x1 - x0, dy = y1 - y0;
  const int32_t m = imax(iabs(dx), iabs(dy)) >> 7;
  const int32_t md = m ? m : 1;
  for (int32_t i = 0; i <= m; i++) {
    const int32_t x = (x0 + (dx * i) / md) >> 8, y = (y0 + (dy * i) / md) >> 8;
    if (x < 0 || x >= W || y < 0 || y >= H) continue;
    const int q = (y * W + x) * 3;
    const int32_t l0 = L[q], l1 = L[q + 1], l2 = L[q + 2];
    L[q] = (uint16_t)(l0 + (((70 - l0) * a) >> 8));
    L[q + 1] = (uint16_t)(l1 + (((44 - l1) * a) >> 8));
    L[q + 2] = (uint16_t)(l2 + (((22 - l2) * a) >> 8));
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!ready() || !init) {
    PFCanvas::present();
    return;
  }
  uint16_t* const L = LB;
  skyRows(srow, srow + 8);
  srow = (srow + 8) & (H - 1);
  const int32_t sk = 180 + ((cf * 76) >> 8);
  if (sk == 256)
    memcpy(L, SKY, NPX * 3 * sizeof(uint16_t));
  else
    for (int i = 0; i < NPX * 3; i++) L[i] = (uint16_t)((SKY[i] * sk) >> 8);
  memcpy(CV, TWC, NPX);
  sunAt(SUN);
  const int32_t t = tk, br = breeze;
  const int32_t lp = 288 - ((p * 48) >> 8);
  for (int k = 0; k < n; k++)
    if (ST[k] != BARE) palette(k);
  for (int k = 0; k < n; k++) {
    if (ST[k] != ON) continue;
    const int32_t Pk = P[k] >> 4;
    const int32_t grow = clampi(((Pk + 2048) * 256) / 2048, 0, 256);
    const int32_t ph = PH[k * 3], ph2 = PH[k * 3 + 1], ph3 = PH[k * 3 + 2];
    const int32_t sway = (br * ((SIN[(t * 7 + ph) & 1023] * 3) + (SIN[(((t * 17) >> 1) + ph2) & 1023] * 2))) >> 19;
    const int32_t dd = ((256 - A0[k] + 512) & 1023) - 512;
    const int32_t ang = (A0[k] + sway + ((dd * (((d01 - 100) * 3) >> 2)) >> 8)) & 1023;
    const int32_t tw = ((SIN[(((t * 5) >> 1) + ph3) & 1023] * (50 + (br >> 1))) >> 14) + ((SIN[(t * 11 + ph) & 1023] * (br >> 2)) >> 14);
    const int32_t ct = COS(tw);
    int32_t face = 70 + ((186 * iabs(ct)) >> 14);
    const int32_t curl = d01 > 100 ? ((d01 - 100) * clampi(((Pk - 3800) * 256) / 1600, 0, 256)) >> 8 : 0;
    const int32_t roll = d01 > 100 ? ((d01 - 100) * 165) >> 8 : 0;
    face = (face * (256 - roll - ((curl * 120) >> 8))) >> 8;
    const int32_t open = 60 + ((grow * 196) >> 8);
    face = imax(40, (face * open) >> 8);
    const int32_t lenq = (((LEN[k] * (50 + ((grow * 206) >> 8))) >> 8) * lp) >> 8;
    const int32_t pl = (lenq * 56) >> 8;
    const int32_t bx = NXq[k] + ((pl * COS(ang)) >> 14), by = NYq[k] + ((pl * SIN[ang]) >> 14);
    drawLeaf(k, bx, by, ang, lenq, face);
    drawStalk(NXq[k], NYq[k], bx, by, 210);
  }
  for (int k = 0; k < n; k++) {
    if (ST[k] != BARE) continue;
    const int32_t swell = clampi(256 - (WAIT[k] * 256) / 400, 60, 256);
    const int32_t cx = NXq[k] + ((COS(A0[k]) * 300) >> 14), cy = NYq[k] + ((SIN[A0[k]] * 300) >> 14);
    for (int32_t dy = -2; dy <= 2; dy++)
      for (int32_t dx = -2; dx <= 2; dx++) {
        const int32_t x = (cx >> 8) + dx, y = (cy >> 8) + dy;
        if (x < 0 || x >= W || y < 0 || y >= H) continue;
        const int32_t u = ((dx * dx + dy * dy) * 256 * 256) / (4 * swell + 1);
        if (u >= 256) continue;
        const int32_t a = FALL[u];
        const int q = (y * W + x) * 3;
        const int32_t l0 = L[q], l1 = L[q + 1], l2 = L[q + 2];
        L[q] = (uint16_t)(l0 + (((96 - l0) * a) >> 8));
        L[q + 1] = (uint16_t)(l1 + (((52 - l1) * a) >> 8));
        L[q + 2] = (uint16_t)(l2 + (((34 - l2) * a) >> 8));
      }
  }
  for (int k = 0; k < n; k++) {
    if (ST[k] != FALLING) continue;
    const int32_t sw = SIN[FT[k] & 1023], cc = COS(FT[k]);
    const int32_t ang = (A0[k] + FA[k] + ((sw * 70) >> 14)) & 1023;
    const int32_t face = imax(40, (256 * iabs(cc)) >> 14);
    drawLeaf(k, NXq[k] + FX[k] + ((sw * 1280) >> 14), NYq[k] + FY[k], ang, (LEN[k] * lp) >> 8, face);
  }
  const uint16_t* q = L;
  for (int y = 0; y < FRAME_H; y++)
    for (int x = 0; x < FRAME_W; x++, q += 3)
      PFCanvas::setPixel(x, y, TM[imin(q[0], LMAX)], TM[imin(q[1], LMAX)], TM[imin(q[2], LMAX)]);
  PFCanvas::present();
}
}  // namespace LastGreen
