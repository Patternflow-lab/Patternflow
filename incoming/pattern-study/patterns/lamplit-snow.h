// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Lamplit Snow
// Author:  patternflow-lab
// Lineage: original, pattern round 356; the circle of confusion of a thin lens for the blur and Beer-Lambert extinction for the fog
// Twin:    incoming/pattern-study/patterns/lamplit-snow.js (the JavaScript is the source of truth)
//
// The device's copy of Lamplit Snow, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
//
// Cost. A frame is built in a 64 by 128 buffer of three 16-bit sums. The sky
// is one colour a row and the snow a pass of one row at a time, each LED
// there reading the two or three lamps near its row from a table of pool
// light and the snow's texture from a 64 by 64 tile. The lamps, their poles
// and the flakes are added on top as discs: a flake is a thin lens's circle of
// confusion, its light a share of the area, and a flake that moves fast is
// drawn as up to six discs along its way. A flake that is off the panel costs
// one division and is never lit. No libm call runs after setup(), nothing is
// allocated after it, and the statics come to 20 KB beside 49 KB from PFMem.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace LamplitSnow {
const char* NAME = "Lamplit Snow";
const char* const KNOB_LABELS[4] = {"Snow", "Wind", "Focus", "Dusk"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int YH = 56;     // the horizon row
constexpr int FL = 56;     // the focal length, in LEDs
constexpr int NL = 6;      // lamps
constexpr int NFM = 288;   // flakes at the most
constexpr int HC8 = 410;   // the camera's height, Q8 metres
constexpr int HC16 = 104858;
constexpr int XL16 = 235930;  // a lamp's way off the road's middle, 3.6 m, Q16
constexpr int XL8 = 922;
constexpr int ZMIN = 78643;   // the nearest a flake lives, 1.2 m, Q16
constexpr int KAP = 100;      // the lens opening, Q8
constexpr int BUD = 6500;     // LEDs the flakes may visit in a frame

// knobs, opening where the Lab opens them
float snow = 0.0f;
float wind = 2.0f;
float focus = 0.0f;
float dusk = 0.06f;

static inline int clampi(int v, int a, int b) { return v < a ? a : (v > b ? b : v); }
static inline int imax(int a, int b) { return a > b ? a : b; }
static inline int d64(int64_t a, int b) { return (int)(a / b); }

// ---------------------------------------------------------------- tables
int16_t SIN[4096];    // Q14, 4096 steps a turn
uint32_t TX[256];     // what is left of a beam after a run of fog, Q16
uint16_t PL[1024];    // the light a lamp puts on the snow by sixteenths of a squared metre
uint16_t GL[256];     // a lamp's halo and veil by the squared distance in halo radii
uint16_t RIM[256];    // a disc is brighter at its rim
uint16_t ISQ[257];    // the square root of a light share
uint8_t TEX[64 * 64]; // the snow's own unevenness
uint8_t VT[64 * 64];  // ribbons of drifting snow
uint8_t TONE[1024];   // light that piled up in a LED to the 8-bit step it is shown at

static const int LZ0[NL] = {327680, 1048576, 1769472, 2490368, 3211264, 3932160};
static const int GUST[8] = {0, 170, 256, 256, 220, 130, 50, 0};

// ---------------------------------------------------------------- state
bool inited = false;
int sq = 128, wq = 128, fq = 128, dq = 15, nfl = 140;
uint32_t pa = 0x31000000u, pv = 0x5a000000u, pw = 0x93000000u, pg = 0x11000000u;
int gage = -1, gwait = 18000000, gamp = 0;
int fage = -1, fwait = 50000000, fwho = 0;
uint32_t cam = 0, wph = 0, pk = 0x4c000000u, pj = 0xa7000000u;
int ws = 0, sqe = 128;
int32_t LZ[NL], LS[NL], LG[NL], LH[NL], LF[NL];
int32_t FX[NFM], FY[NFM], FZ[NFM];
int16_t FV[NFM], FR[NFM], FA[NFM], FS[NFM], FB[NFM], PX[NFM], PY[NFM];
uint32_t FP[NFM];
uint16_t* A = nullptr;  // W * H * 3 sums, Q8

static int hsh(int a, int b) {
  uint32_t h = (uint32_t)a * 374761393u + (uint32_t)b * 668265263u;
  h = (h ^ (h >> 13)) * 1274126177u;
  h ^= h >> 16;
  return (int)(h & 255u);
}

static int isqrt(int n) {
  int r = 0, b = 1 << 28;
  while (b > n) b >>= 2;
  while (b) {
    if (n >= r + b) {
      n -= r + b;
      r = (r >> 1) + b;
    } else {
      r >>= 1;
    }
    b >>= 2;
  }
  return r;
}

static int plRaw(int i) {
  const int t = 1024 + i * 2;
  const int r = ((1 << 28) / t) * 32 / isqrt(t * 16);
  return r * 1024 / t;
}

void setup() {
  for (int i = 0; i < 2048; i++) {
    const int q = i * (2048 - i);
    const int v = (int)(((int64_t)262144 * q) / (20971520 - 4 * q));
    SIN[i] = (int16_t)v;
    SIN[i + 2048] = (int16_t)(-v);
  }
  {
    uint32_t e = 65536u;
    for (int i = 0; i < 256; i++) {
      TX[i] = e;
      e = (e * 63520u) >> 16;
    }
  }
  {
    const int tail = plRaw(1023), top = plRaw(0);
    for (int i = 0; i < 1024; i++) PL[i] = (uint16_t)(((plRaw(i) - tail) * 115) / (top - tail));
  }
  for (int i = 0; i < 256; i++) GL[i] = (uint16_t)(60000 / (256 + i * 70) + 9000 / (300 + i * 6));
  for (int j = 0; j < 256; j++) {
    const int u = (j * j) >> 8;
    RIM[j] = (uint16_t)(215 + ((u * u) >> 10));
  }
  for (int i = 0; i <= 256; i++) ISQ[i] = (uint16_t)isqrt(i * 256);
  {
    uint8_t CN[9 * 9];
    for (int j = 0; j < 9; j++)
      for (int i = 0; i < 9; i++) CN[j * 9 + i] = (uint8_t)hsh(i & 7, (j & 7) + 40);
    for (int y = 0; y < 64; y++) {
      for (int x = 0; x < 64; x++) {
        const int i = x >> 3, j = y >> 3, fx = (x & 7) * 32, fy = (y & 7) * 32;
        const int a = CN[j * 9 + i], b = CN[j * 9 + i + 1], c = CN[(j + 1) * 9 + i], d = CN[(j + 1) * 9 + i + 1];
        const int top = a * 256 + (b - a) * fx, bot = c * 256 + (d - c) * fx;
        const int coarse = (top * 256 + (bot - top) * fy) >> 16;
        TEX[y * 64 + x] = (uint8_t)((coarse * 3 + hsh(x, y + 90)) >> 2);
      }
    }
  }
  {
    uint8_t CV[5 * 33];
    for (int j = 0; j < 33; j++)
      for (int i = 0; i < 5; i++) CV[j * 5 + i] = (uint8_t)hsh(i & 3, (j & 31) + 70);
    for (int y = 0; y < 64; y++) {
      for (int x = 0; x < 64; x++) {
        const int i = x >> 4, j = y >> 1, fx = (x & 15) * 16, fy = (y & 1) * 128;
        const int a = CV[j * 5 + i], b = CV[j * 5 + i + 1], c = CV[(j + 1) * 5 + i], d = CV[(j + 1) * 5 + i + 1];
        const int top = a * 256 + (b - a) * fx, bot = c * 256 + (d - c) * fx;
        const int v = (top * 256 + (bot - top) * fy) >> 16;
        VT[y * 64 + x] = (uint8_t)((v * v) >> 8);
      }
    }
  }
  {
    int e = 65536;
    for (int i = 0; i < 1024; i++) {
      TONE[i] = (uint8_t)((255 * (65536 - e)) >> 16);
      e -= (e * 26) >> 12;
    }
  }
  if (!A) A = (uint16_t*)PFMem::alloc(W * H * 3 * 2);
}

static void spawnFlake(int i, bool initial) {
  const uint32_t a = esp_random();
  const uint32_t b = esp_random();
  const uint32_t c = esp_random();
  const uint32_t d = esp_random();
  const int u = (int)(a >> 20);
  const int s = (((u * u) >> 12) * u) >> 12;
  const int z = ZMIN + ((6348 * s) >> 4);
  const int hw = ((z * 36) >> 6) + 98304;
  const int ym = HC16 + z + 98304;
  FZ[i] = z;
  FX[i] = ((2 * hw) >> 12) * (int)((a >> 8) & 4095u) - hw;
  FY[i] = initial ? (ym >> 12) * (int)(b >> 20) : ym - 16 * (int)(b >> 20);
  FV[i] = 150 + (int)((b >> 8) & 127u);
  FS[i] = 180 + (int)((c >> 20) % 150u);
  FB[i] = 210 + (int)((c >> 8) & 63u);
  FP[i] = c;
  FR[i] = 1000 + (int)((((d >> 20) * 2000u) >> 12));
  FA[i] = 10 + (int)(((((d >> 8) & 2047u) * 35u) >> 11));
  PX[i] = -30000;
}

static void spawnLamp(int k, int zFar) {
  const uint32_t a = esp_random();
  const uint32_t b = esp_random();
  LZ[k] = zFar + 622592 + (int)((a >> 8) % 425984u);
  LS[k] = ((b >> 3) & 1u) ? 1 : -1;
  LG[k] = 130 + (int)((b >> 8) % 120u);
  LH[k] = 419430 + ((int)((b >> 16) & 255u) - 128) * 24;
  LF[k] = 256;
}

static void init() {
  for (int k = 0; k < NL; k++) {
    const uint32_t a = esp_random();
    LZ[k] = LZ0[k] + (int)((a >> 8) % 131072u);
    LS[k] = ((a >> 3) & 1u) ? 1 : -1;
    LG[k] = 130 + (int)((a >> 4) % 120u);
    LH[k] = 419430 + ((int)(a >> 24) - 128) * 24;
    LF[k] = 256;
  }
  for (int i = 0; i < NFM; i++) spawnFlake(i, true);
  inited = true;
}

// the lamp that is the r-th nearest the camera
static int nthNearest(int r) {
  int best = 0;
  for (int k = 0; k < NL; k++) {
    int rank = 0;
    for (int j = 0; j < NL; j++)
      if (LZ[j] < LZ[k] || (LZ[j] == LZ[k] && j < k)) rank++;
    if (rank == r) best = k;
  }
  return best;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &snow, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &wind, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &focus, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &dusk, 0.0f, 1.0f, 1.0f / 48.0f);
  if (!inited) init();

  sq = PFMath::ifloor((snow + 1.0f) * 128.0f + 0.5f);
  wq = PFMath::ifloor(wind * 64.0f + 0.5f);
  fq = PFMath::ifloor((focus + 1.0f) * 128.0f + 0.5f);
  dq = PFMath::ifloor(dusk * 256.0f + 0.5f);

  const uint32_t usu = (uint32_t)(dt * 1000000.0f + 0.5f);
  const int us = (int)usu;
  const int tk = (int)(usu >> 8);
  pk += usu * 17u;
  pj += usu * 37u;
  // the weather: how thick the air is wanders by a fifth of the knob's range either way, over minutes
  sqe = clampi(sq + ((SIN[(pk >> 20) & 4095u] * 48 + SIN[(pj >> 20) & 4095u] * 36) >> 14), 0, 256);
  nfl = 90 + ((sqe * 170) >> 8);
  pa += usu * 29u;
  pv += usu * 13u;
  pw += usu * 31u;
  pg += usu * 47u;

  // a gust now and then, from either side
  if (gage >= 0) {
    gage += us;
    if (gage >= 7000000) gage = -1;
  }
  gwait -= us;
  if (gwait <= 0) {
    if (gage < 0) {
      const uint32_t a = esp_random();
      gage = 0;
      gamp = ((a >> 31) ? 1 : -1) * (300 + (int)(((a >> 8) & 4095u) >> 3));
    }
    gwait = 30000000 + (int)(((uint64_t)(esp_random() >> 8) * 50000000ull) >> 24);
  }
  int genv = 0;
  if (gage >= 0) {
    const int j = gage / 1000000;
    const int f = (gage % 1000000) / 3906;
    genv = GUST[j] + (((GUST[j + 1] - GUST[j]) * f) >> 8);
  }
  const int gust = (gamp * genv) >> 8;
  const int base = (wq - 128) * 6;
  const int sway = SIN[(pg >> 20) & 4095u];
  // how hard the air carries snow along, and where the ribbons it draws have got to
  const int wv = base + gust;
  const int wa = wv < 0 ? -wv : wv;
  ws = clampi((wa * 3) >> 3, 0, 256);
  wph += (uint32_t)((wv * tk * 5) >> 10);

  // the lamp that gutters, and the lamps going by
  if (fage >= 0) {
    fage += us;
    if (fage >= 7000000) {
      fage = -1;
      LF[fwho] = 256;
    } else {
      const int t = fage;
      int g;
      if (t < 500000) g = 256 - ((t * 256) >> 19);
      else if (t < 2300000) g = 0;
      else {
        const int q = ((t - 2300000) * 256) / 4500000;
        g = (q * q) >> 8;
      }
      LF[fwho] = g < 0 ? 0 : (g > 256 ? 256 : g);
    }
  }
  fwait -= us;
  if (fwait <= 0) {
    if (fage < 0) {
      fage = 0;
      fwho = nthNearest((int)((esp_random() >> 8) % 3u));
    }
    fwait = 60000000 + (int)(((uint64_t)(esp_random() >> 8) * 80000000ull) >> 24);
  }

  const int vcam = 220 + ((SIN[(pv >> 20) & 4095u] * 60) >> 14) + ((SIN[(pw >> 20) & 4095u] * 40) >> 14);
  const int dz = (vcam * tk * 67) >> 10;
  cam += (uint32_t)dz;
  // find the farthest lamp, then move them all
  int zf = 0;
  for (int k = 0; k < NL; k++) {
    LZ[k] -= dz;
    if (LZ[k] > zf) {
      zf = LZ[k];
    }
  }
  for (int k = 0; k < NL; k++) {
    if (LZ[k] < 144179) {
      if (k == fwho) fage = -1;
      spawnLamp(k, zf);
      zf = LZ[k];
    }
  }

  const int sg = sway;
  for (int i = 0; i < NFM; i++) {
    FY[i] -= (FV[i] * tk * 67) >> 10;
    const int w = base + gust + ((sg * 120) >> 14) + ((SIN[((pg >> 20) + (uint32_t)(FZ[i] >> 10)) & 4095u] * 90) >> 14);
    FX[i] += (w * tk * 67) >> 10;
    FZ[i] -= ((vcam + (w >> 4)) * tk * 67) >> 10;
    FP[i] += usu * (uint32_t)FR[i];
    const int hw = ((FZ[i] * 36) >> 6) + 98304;
    if (FX[i] > hw) FX[i] -= 2 * hw;
    else if (FX[i] < -hw) FX[i] += 2 * hw;
    if (FY[i] < 0 || FZ[i] < ZMIN) {
      const bool keepY = FY[i] >= 0;
      const int y0 = FY[i];
      spawnFlake(i, false);
      if (keepY) FY[i] = y0;
    }
  }
}

// ---------------------------------------------------------------- draw
static inline int alen(int a, int b) {
  a = a < 0 ? -a : a;
  b = b < 0 ? -b : b;
  return a > b ? a + ((b * 3) >> 3) : b + ((a * 3) >> 3);
}

// one soft disc with a bright rim, added into A: centre and radius Q4, colour already weighed
static void disc(int cx, int cy, int r, int cr, int cg, int cb) {
  const int rr = r + 12;
  const int x0 = clampi((cx - rr) >> 4, 0, W - 1), x1 = clampi((cx + rr) >> 4, 0, W - 1);
  const int y0 = clampi((cy - rr) >> 4, 0, H - 1), y1 = clampi((cy + rr) >> 4, 0, H - 1);
  const int r2 = r * r;
  const int ir = 1048576 / (2 * r);
  const int iu = 16777216 / r2;
  const int lim = (r + 12) * (r + 12);
  for (int y = y0; y <= y1; y++) {
    const int dy = (y << 4) + 8 - cy;
    const int dy2 = dy * dy;
    for (int x = x0; x <= x1; x++) {
      const int dx = (x << 4) + 8 - cx;
      const int d2 = dx * dx + dy2;
      if (d2 >= lim) continue;
      const int s = ((r2 - d2) * ir) >> 20;
      int cov = 128 + s * 21;
      if (cov <= 0) continue;
      if (cov > 256) cov = 256;
      int u = (d2 * iu) >> 16;
      if (u > 255) u = 255;
      const int wt = (RIM[u] * cov) >> 8;
      uint16_t* p = A + (y * W + x) * 3;
      p[0] = (uint16_t)(p[0] + ((cr * wt) >> 8));
      p[1] = (uint16_t)(p[1] + ((cg * wt) >> 8));
      p[2] = (uint16_t)(p[2] + ((cb * wt) >> 8));
    }
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!inited || !A) {
    PFCanvas::present();
    return;
  }
  const int sigma = 49 + ((sqe * sqe * 500) >> 16);
#define NIGHT(a, b) ((a) + ((((b) - (a)) * dq) >> 8))

  // the focus, as an inverse distance Q12
  const int invZf = fq < 128 ? 2560 - ((fq * 1741) >> 7) : 819 - (((fq - 128) * 682) >> 7);

  // the sky, one colour a row
  int SKY[(YH + 1) * 3];
  for (int y = 0; y <= YH; y++) {
    const int t = (y * 256) / YH;
    const int tt = (t * t) >> 8;
    const int hz = ((sigma - 49) * 40) >> 8;
    SKY[y * 3] = NIGHT(4, 14) + (((NIGHT(46, 190) + hz - NIGHT(4, 14)) * tt) >> 8);
    SKY[y * 3 + 1] = NIGHT(6, 30) + (((NIGHT(34, 130) + hz - NIGHT(6, 30)) * tt) >> 8);
    SKY[y * 3 + 2] = NIGHT(18, 84) + (((NIGHT(38, 150) + hz - NIGHT(18, 84)) * tt) >> 8);
  }
  const int amr = NIGHT(13, 60), amg = NIGHT(20, 84), amb = NIGHT(40, 130);
  const int hzr = SKY[YH * 3], hzg = SKY[YH * 3 + 1], hzb = SKY[YH * 3 + 2];
#undef NIGHT

  // the lamps' flickers and where each stands on the panel
  int LX[NL], LY[NL], LT[NL], LN[NL];
  for (int k = 0; k < NL; k++) {
    const int z16 = LZ[k];
    const int zq = z16 >> 8;
    int j = (sigma * zq) >> 15;
    if (j > 255) j = 255;
    LT[k] = (int)(TX[j] >> 8);
    const int br = 256 + ((SIN[((pa >> 20) * (uint32_t)(k + 2) + (uint32_t)(k * 701)) & 4095u] * 40) >> 14);
    LN[k] = (((LG[k] * LF[k]) >> 8) * br) >> 8;
    LX[k] = 512 + d64((int64_t)(FL * 16 * LS[k]) * XL16, z16);
    LY[k] = YH * 16 + d64((int64_t)(FL * 16) * (HC16 - LH[k]), z16);
  }

  // the sky and the snow underfoot
  for (int y = 0; y < H; y++) {
    uint16_t* row = A + y * W * 3;
    if (y <= YH) {
      const int r = SKY[y * 3], g = SKY[y * 3 + 1], b = SKY[y * 3 + 2];
      for (int x = 0; x < W; x++) {
        row[x * 3] = (uint16_t)r;
        row[x * 3 + 1] = (uint16_t)g;
        row[x * 3 + 2] = (uint16_t)b;
      }
      continue;
    }
    if (y > 72 && (y & 1)) continue;
    const int den = y * 16 + 8 - YH * 16;
    const int zq = (FL * HC8 * 16) / den;
    int j = (sigma * zq) >> 15;
    if (j > 255) j = 255;
    const int T = (int)(TX[j] >> 8);
    int na = 0;
    int aX[NL], aD[NL], aN[NL];
    for (int k = 0; k < NL; k++) {
      const int dzq = zq - (LZ[k] >> 8);
      if (dzq > -2048 && dzq < 2048) {
        aX[na] = LS[k] * XL8;
        aD[na] = dzq * dzq;
        aN[na] = LN[k];
        na++;
      }
    }
    const int dX = (zq * 65536) / FL;
    // the lens: tracks and unevenness go soft on the rows that are out of focus
    const int zig = 1048576 / zq;
    const int dfg = zig > invZf ? zig - invZf : invZf - zig;
    const int bl = clampi((((KAP * FL * dfg) >> 16) - 8) * 6, 0, 256);
    const int keep = 256 - ((bl * 110) >> 8);
    // the snow's unevenness shows near, and is gone by nine metres
    const int amt = (clampi(((2304 - zq) * 118) >> 10, 0, 118) * keep) >> 8;
    const int zw = zq + ((int32_t)cam >> 8);
    const int tv = (zw >> 5) & 63, tf = zw & 31;
    for (int x = 0; x < W; x += 2) {
      const int xq = ((2 * x - 63) * dX) >> 17;
      int e = 0;
      for (int a = 0; a < na; a++) {
        const int dx = xq - aX[a];
        const int idx = (dx * dx + aD[a]) >> 12;
        if (idx < 1024) e += (PL[idx] * aN[a]) >> 8;
      }
      int tm = 256;
      if (amt) {
        const int xw = xq + 8192;
        const int tu = (xw >> 5) & 63, tg = xw & 31;
        const int t0 = TEX[tv * 64 + tu], t1 = TEX[tv * 64 + ((tu + 1) & 63)];
        const int t2 = TEX[((tv + 1) & 63) * 64 + tu], t3 = TEX[((tv + 1) & 63) * 64 + ((tu + 1) & 63)];
        const int top = t0 * 32 + (t1 - t0) * tg, bot = t2 * 32 + (t3 - t2) * tg;
        const int tx = (top * 32 + (bot - top) * tf) >> 10;
        tm = 256 + (((tx - 128) * amt) >> 7);
      }
      const int tq0 = xq < 0 ? -xq : xq;
      const int vd = tq0 - 1178;
      const int vk = vd > 0 ? 256 - clampi((vd * 90) >> 8, 0, 110) : 256;
      const int tmv = (tm * vk) >> 8;
      e = (e * tmv) >> 8;
      int r = ((e * 256) >> 8) + ((amr * tmv) >> 10), g = ((e * 176) >> 8) + ((amg * tmv) >> 10), b = ((e * 98) >> 8) + ((amb * tmv) >> 10);
      // two tracks in the snow
      const int td = tq0 - 230;
      if (td > -40 && td < 40) {
        const int dep = ((70 - (((td < 0 ? -td : td) * 70) >> 6)) * keep) >> 8;
        r = (r * (256 - dep)) >> 8;
        g = (g * (256 - dep)) >> 8;
        b = (b * (256 - dep)) >> 8;
      }
      uint16_t* p = row + x * 3;
      p[0] = (uint16_t)((r * T + hzr * (256 - T)) >> 8);
      p[1] = (uint16_t)((g * T + hzg * (256 - T)) >> 8);
      p[2] = (uint16_t)((b * T + hzb * (256 - T)) >> 8);
    }
    for (int x = 1; x < W - 1; x += 2) {
      uint16_t* p = row + x * 3;
      p[0] = (uint16_t)((p[-3] + p[3]) >> 1);
      p[1] = (uint16_t)((p[-2] + p[4]) >> 1);
      p[2] = (uint16_t)((p[-1] + p[5]) >> 1);
    }
    row[63 * 3] = row[62 * 3];
    row[63 * 3 + 1] = row[62 * 3 + 1];
    row[63 * 3 + 2] = row[62 * 3 + 2];
  }

  // the snow's odd rows nearer than the middle take the mean of the two beside them
  for (int y = 73; y < H; y += 2) {
    uint16_t* row = A + y * W * 3;
    const uint16_t* up = row - W * 3;
    const uint16_t* dn = y == H - 1 ? up : row + W * 3;
    for (int q = 0; q < W * 3; q++) row[q] = (uint16_t)((up[q] + dn[q]) >> 1);
  }

  // snow in the wind: ribbons of it streaming across the whole street
  if (ws > 0) {
    for (int y = 0; y < H; y++) {
      const uint8_t* vr = VT + (y >> 1) * 64;
      uint16_t* row = A + y * W * 3;
      for (int x = 0; x < W; x++) {
        const int u = (int)((((uint32_t)(x << 8) + wph) >> 9) & 63u);
        const int d = (vr[u] * ws) >> 8;
        uint16_t* p = row + x * 3;
        p[0] = (uint16_t)(p[0] + ((d * 56) >> 8));
        p[1] = (uint16_t)(p[1] + ((d * 64) >> 8));
        p[2] = (uint16_t)(p[2] + ((d * 90) >> 8));
      }
    }
  }

  // the lamps: halo and veil, then the bulb as a disc
  for (int k = 0; k < NL; k++) {
    const int z16 = LZ[k];
    if (z16 < 144179) continue;
    const int rh = 76300000 / z16;
    if (rh < 24) continue;
    const int rh2 = rh * rh;
    const int ir = 16777216 / rh2;
    const int lx = LX[k], ly = LY[k];
    const int amp = (LN[k] * LT[k]) >> 8;
    const int R = rh * 4;
    const int x0 = clampi((lx - R) >> 4, 0, W - 1), x1 = clampi((lx + R) >> 4, 0, W - 1);
    const int y0 = clampi((ly - R) >> 4, 0, H - 1), y1 = clampi((ly + R) >> 4, 0, H - 1);
    for (int y = y0; y <= y1; y++) {
      const int dy = (y << 4) + 8 - ly;
      const int dy2 = dy * dy;
      for (int x = x0; x <= x1; x++) {
        const int dx = (x << 4) + 8 - lx;
        const int idx = ((dx * dx + dy2) * ir) >> 20;
        if (idx > 255) continue;
        const int g = (GL[idx] * amp) >> 8;
        uint16_t* p = A + (y * W + x) * 3;
        p[0] = (uint16_t)(p[0] + g);
        p[1] = (uint16_t)(p[1] + ((g * 150) >> 8));
        p[2] = (uint16_t)(p[2] + ((g * 62) >> 8));
      }
    }
  }

  // the poles, dark against the light behind them
  for (int k = 0; k < NL; k++) {
    const int z16 = LZ[k];
    if (z16 < 144179 || z16 > 4500000) continue;
    const int px = 512 + d64((int64_t)(FL * 16 * LS[k]) * 262144, z16);
    const int w = imax(14, 6460000 / z16);
    const int ytop = LY[k] >> 4;
    const int ybase = (YH * 16 + d64((int64_t)(FL * 16) * HC16, z16)) >> 4;
    const int x0 = clampi((px - w - 16) >> 4, 0, W - 1), x1 = clampi((px + w + 16) >> 4, 0, W - 1);
    const int y0 = clampi(ytop, 0, H - 1), y1 = clampi(ybase, 0, H - 1);
    const int iw = 65536 / (w + 8);
    for (int x = x0; x <= x1; x++) {
      int dx = (x << 4) + 8 - px;
      dx = dx < 0 ? -dx : dx;
      const int cov = 256 - ((dx * iw) >> 8);
      if (cov <= 0) continue;
      const int keep = 256 - ((205 * cov) >> 8);
      for (int y = y0; y <= y1; y++) {
        uint16_t* p = A + (y * W + x) * 3;
        p[0] = (uint16_t)((p[0] * keep) >> 8);
        p[1] = (uint16_t)((p[1] * keep) >> 8);
        p[2] = (uint16_t)((p[2] * keep) >> 8);
      }
    }
  }

  // the bulbs: sharp, or an out-of-focus disc with the same light spread over its area
  for (int k = 0; k < NL; k++) {
    const int z16 = LZ[k];
    if (z16 < 144179) continue;
    if (76300000 / z16 < 24) continue;
    const int amp = (LN[k] * LT[k]) >> 8;
    const int zi = 268435456 / z16;
    const int df = zi > invZf ? zi - invZf : invZf - zi;
    const int coc = (KAP * FL * df) >> 16;
    const int r0 = imax(16, 11700000 / z16);
    int rd = r0 + coc;
    if (rd > 300) rd = 300;
    const int f = (r0 * r0 * 256) / (rd * rd);
    const int pwr = (amp * (ISQ[ISQ[f > 256 ? 256 : f]] * 3 + 256)) >> 10;
    disc(LX[k], LY[k], rd, (pwr * 600) >> 8, (pwr * 520) >> 8, (pwr * 340) >> 8);
  }

  // the flakes, as many as the frame has time for
  int bud = BUD;
  for (int i = 0; i < nfl; i++) {
    const int z16 = FZ[i];
    const uint32_t ph = FP[i] >> 20;
    const int wob = (FA[i] * SIN[ph & 4095u]) >> 6;
    const int xx = FX[i] + wob;
    const int sx = 512 + d64((int64_t)(FL * 16) * xx, z16);
    const int sy = YH * 16 + d64((int64_t)(FL * 16) * (HC16 - FY[i]), z16);
    const int zi = 268435456 / z16;
    const int df = zi > invZf ? zi - invZf : invZf - zi;
    const int coc = (KAP * FL * df) >> 16;
    const int r0 = imax(11, ((3523584 * FS[i]) >> 8) / z16);
    int rd = r0 > coc ? r0 : coc;
    if (rd > 144) rd = 144;
    if (sx < -rd - 200 || sx > W * 16 + rd + 200 || sy < -rd || sy > H * 16 + rd) {
      PX[i] = -30000;
      continue;
    }
    // the light each lamp puts on it
    int L = 0;
    for (int k = 0; k < NL; k++) {
      int ddx = xx - LS[k] * XL16, ddy = FY[i] - LH[k], ddz = z16 - LZ[k];
      if (ddx > 786432 || ddx < -786432 || ddz > 786432 || ddz < -786432) continue;
      const bool up = ddy > 0;
      if (ddy > 786432) ddy = 786432;
      if (ddy < -786432) ddy = -786432;
      const int q = ((ddx >> 6) * (ddx >> 6) + (ddy >> 6) * (ddy >> 6) + (ddz >> 6) * (ddz >> 6)) >> 8;
      if (q >= 400000) continue;
      int l = 2400000 / (6144 + q);
      if (up) l = (l * 90) >> 8;
      L += (l * LN[k]) >> 8;
    }
    const int f0 = (r0 * r0 * 256) / (rd * rd);
    const int f = (f0 + ISQ[ISQ[f0 > 256 ? 256 : f0]]) >> 1;
    const int lw = (L * FB[i]) >> 8;
    // a flake fades as it lands on the snow and as it comes up to the lens
    const int fyf = FY[i] < 32768 ? (FY[i] * 256) >> 15 : 256;
    const int fzf = z16 < 131072 ? ((z16 - ZMIN) * 256) / 52429 : 256;
    // and thins into the fog with distance, as the lamps do
    int jf = (sigma * (z16 >> 8)) >> 15;
    if (jf > 255) jf = 255;
    const int fd = ((fyf < fzf ? fyf : fzf) * (int)(TX[jf] >> 8)) >> 8;
    const int cr = (((((lw * 700) >> 8) + amr * 7 + amb * 2) * f) >> 8) * fd >> 8;
    const int cg = (((((lw * 480) >> 8) + amg * 7 + amb * 2) * f) >> 8) * fd >> 8;
    const int cb = (((((lw * 260) >> 8) + amb * 9) * f) >> 8) * fd >> 8;
    // moving fast, a flake is a streak: spread it over the way it came this frame
    int n = 1;
    const int px = PX[i], py = PY[i];
    const int sdx = px > -30000 ? (sx - px) * 3 : 0, sdy = px > -30000 ? (sy - py) * 3 : 0;
    if (px > -30000) {
      n = 1 + alen(sdx, sdy) / (rd + 8);
      if (n > 4) n = 4;
    }
    const int vis = ((((rd + 12) * 2) >> 4) + 1) * ((((rd + 12) * 2) >> 4) + 1) * n;
    if (vis > bud) {
      PX[i] = sx;
      PY[i] = sy;
      continue;
    }
    bud -= vis;
    if (n == 1) {
      disc(sx, sy, rd, cr, cg, cb);
    } else {
      const int wr = cr / n, wg = cg / n, wb = cb / n;
      for (int m = 0; m < n; m++) disc(sx - (sdx * m) / n, sy - (sdy * m) / n, rd, wr, wg, wb);
    }
    PX[i] = sx;
    PY[i] = sy;
  }

  for (int y = 0; y < H; y++) {
    const uint16_t* row = A + y * W * 3;
    for (int x = 0; x < W; x++) {
      int r = row[x * 3], g = row[x * 3 + 1], b = row[x * 3 + 2];
      if (r > 1023) r = 1023;
      if (g > 1023) g = 1023;
      if (b > 1023) b = 1023;
      PFCanvas::setPixel(x, y, TONE[r], TONE[g], TONE[b]);
    }
  }
  PFCanvas::present();
}
}  // namespace LamplitSnow
