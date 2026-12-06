// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Lee Wave
// Author:  patternflow-lab
// Lineage: trapped lee waves downwind of a ridge, each cloud layer condensing where the lifted streamline crosses its saturation level (lenticular clouds, Scorer 1949, year from memory); nacreous clouds lit by the sun below the horizon; the picture original, pattern round 354
// Twin:    incoming/pattern-study/patterns/lee-wave.js (the JavaScript is the source of truth)
//
// The device's copy of Lee Wave, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
//
// Cost. A frame goes down the panel a row at a time. A row starts as the sky
// colour of that row, three 64 entry fills, and the 25 stars, the moon and the
// falling star add to it where they are. The seven cloud layers are built once
// a frame, a column each: the phase of the wave, the thickness of the lens
// from one table read (and one read of the streak noise in the lee tail), and
// the top and bottom of the lens. A layer then paints only between its first
// and last cloudy column, and in each column only the rows that column can
// reach, from a table of 448 row pairs. A cloud LED reads the streak noise
// twice, takes the density from a table and does about thirty integer
// multiplies for the light. Clouds dimmer than 6 are not drawn, and the far
// range and the ridge are only walked from the first row they reach. The sine
// table (8 KB) and the streak noise (16 KB) come from PFMem in setup(). No libm
// call runs after setup(), nothing is allocated after it, and the statics come
// to 21.7 KB. On this PC the estimate is 7.4 ms at the opening and 10.6 ms with
// every knob at its top.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace LeeWave {
const char* NAME = "Lee Wave";
const char* const KNOB_LABELS[4] = {"Wind", "Moisture", "Ridge", "Dusk"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int NL = 7;     // cloud layers, the top two are the pearl ones
constexpr int TMAX = 190; // thickest lens, Q4 LEDs

// knobs, opening where the Lab opens them
float kWind = 0.0f;
float kMoist = 2.0f;
float kRidge = 0.0f;
float kDusk = 0.06f;

static inline int clampi(int v, int a, int b) { return v < a ? a : (v > b ? b : v); }

// ---------------------------------------------------------------- tables
int16_t* SIN = nullptr;  // Q14, 4096 steps a turn (Bhaskara's rational formula), from PFMem
uint8_t* FIB = nullptr;  // streaks: value noise stretched along the wind, 64 rows of 256, from PFMem
uint8_t SM[257];         // smoothstep over 256 steps
uint8_t LENS[256];       // the lift of the air by phase of the wave
uint8_t BELL[256];       // how dense a lens is across it, top to bottom
uint8_t RND[TMAX + 1];   // rounded thickness
uint8_t PLATE[256];      // the thin plates inside a lens
uint8_t BP[256];         // the bell and the plates together
int RCP[256];            // 65536 / thickness
uint8_t PAL[256 * 3];    // the pastel spectrum of the pearl layers
uint8_t PEAK[W], FAR[W]; // the near and the far range
uint8_t TWR[H], TWG[H], TWB[H], NTR[H], NTG[H], NTB[H];  // the sky by row, twilight and night

static const int VLX[8] = {5, 11, 14, 31, 37, 44, 52, 58};
static const int VLY[8] = {124, 122, 125, 123, 125, 121, 124, 122};
int STARX[40];           // the stars in the top 60 rows, row by row: the column of each
uint8_t STARK[40];       // and 1 + the way it twinkles
int16_t STARI[61];       // where each row's stars start in the lists

static const int YC[NL] = {90, 77, 64, 51, 39, 26, 13};
static const int LAMM[NL] = {256, 328, 214, 371, 288, 246, 409};
static const int AB[NL] = {300, 310, 320, 330, 340, 250, 260};
static const int DEF[NL] = {150, 135, 120, 105, 90, 52, 46};
static const int PH0[NL] = {300, 2100, 1100, 3300, 700, 2500, 1700};
static const int DRIFT[NL] = {5, -3, 4, -6, 3, 7, -5};
static const int SPD[NL] = {34, 40, 46, 52, 58, 70, 82};

static int hsh(int a, int b) {
  uint32_t h = (uint32_t)a * 374761393u + (uint32_t)b * 668265263u;
  h = (h ^ (h >> 13)) * 1274126177u;
  h ^= h >> 16;
  return (int)(h & 255u);
}

static uint32_t isqrt64(uint64_t n) {
  uint64_t r = 0, bit = (uint64_t)1 << 62;
  while (bit > n) bit >>= 2;
  while (bit) {
    if (n >= r + bit) {
      n -= r + bit;
      r = (r >> 1) + bit;
    } else {
      r >>= 1;
    }
    bit >>= 2;
  }
  return (uint32_t)r;
}

static int vnoise(int cw, int ch, int seed, int x, int y) {
  const int nx = 256 / cw, ny = 64 / ch;
  const int ix = x / cw, iy = y / ch;
  const int fx = ((x % cw) * 256) / cw, fy = ((y % ch) * 256) / ch;
  const int sx = SM[fx];
  const int a = hsh(ix % nx + seed, iy % ny), b = hsh((ix + 1) % nx + seed, iy % ny);
  const int c = hsh(ix % nx + seed, (iy + 1) % ny), d = hsh((ix + 1) % nx + seed, (iy + 1) % ny);
  const int top = a + (((b - a) * sx) >> 8), bot = c + (((d - c) * sx) >> 8);
  return top + (((bot - top) * fy) >> 8);
}

// ---------------------------------------------------------------- state
bool inited = false;
int wq = 128, mq = 128, rq = 128, dq = 136;
uint32_t wph[NL], adv[NL], br[NL];
uint32_t tc = 0, tS = 0x5a000000u;
int evs = 61000000, evm = 39000000, mcnt = 0;
int thq[NL * W], top16[NL * W], bot16[NL * W], phs[NL * W];
int ridge[W], farr[W];
int ry0[NL * W], ry1[NL * W];  // the rows each column's cloud can touch
int xs[NL], xe[NL];  // the first and last column with any cloud in it, by layer
int rb[W], gb[W], bb[W];  // the row being painted
int skr[H], skg[H], skb[H], lcr[H], lcg[H], lcb[H], lit[H], glo[H];

void setup() {
  if (!SIN) SIN = (int16_t*)PFMem::alloc(4096 * 2);
  if (!FIB) FIB = (uint8_t*)PFMem::alloc(64 * 256);
  if (!SIN || !FIB) return;
  for (int i = 0; i < 2048; i++) {
    const int q = i * (2048 - i);
    const int v = (int)(((int64_t)262144 * q) / (20971520 - 4 * q));
    SIN[i] = (int16_t)v;
    SIN[i + 2048] = (int16_t)(-v);
  }
  for (int i = 0; i <= 256; i++) {
    const int v = (i * i * (768 - 2 * i)) >> 16;
    SM[i] = (uint8_t)(v < 255 ? v : 255);
  }
  for (int k = 0; k < 256; k++) {
    const int RISE = 72;
    if (k < RISE) {
      LENS[k] = SM[(k * 256) / RISE];
    } else {
      const int s = ((k - RISE) * 256) / (256 - RISE);
      const int o = 256 - s;
      const int v = (o * o * 255) >> 16;
      LENS[k] = (uint8_t)(v < 255 ? v : 255);
    }
  }
  for (int u = 0; u < 256; u++) {
    const int e = (u - 128) * 2;
    const int e2 = (e * e) >> 8;
    const int e4 = (e2 * e2) >> 8;
    BELL[u] = (uint8_t)clampi(255 - e4, 0, 255);
    const int p = (u * 3) & 255;
    const int tri = p < 128 ? p * 2 : (255 - p) * 2;
    PLATE[u] = (uint8_t)(255 - ((tri * 34) >> 8));
  }
  for (int u = 0; u < 256; u++) BP[u] = (uint8_t)((BELL[u] * PLATE[u]) >> 8);
  for (int t = 0; t <= TMAX; t++) {
    const int x = (t * 65536) / TMAX;
    const int sx = (int)isqrt64((uint64_t)x * 65536ull);
    const int v = (TMAX * ((sx * 166 + x * 90) >> 8)) >> 16;
    RND[t] = (uint8_t)(v < TMAX ? v : TMAX);
  }
  RCP[0] = 0;
  for (int t = 1; t < 256; t++) RCP[t] = 65536 / t;
  for (int y = 0; y < 64; y++) {
    for (int x = 0; x < 256; x++) {
      const int a = vnoise(32, 4, 11, x, y), b = vnoise(16, 2, 53, x, y), c = vnoise(8, 1, 97, x, y);
      const int f = (a * 5 + b * 3 + c * 2) / 10;
      FIB[y * 256 + x] = (uint8_t)clampi((((f - 128) * 17) >> 3) + 128, 0, 255);
    }
  }
  for (int i = 0; i < 256; i++) {
    const int p0 = i & 255, p1 = (i + 85) & 255, p2 = (i + 170) & 255;
    const int t0 = p0 < 128 ? p0 * 2 : (255 - p0) * 2;
    const int t1 = p1 < 128 ? p1 * 2 : (255 - p1) * 2;
    const int t2 = p2 < 128 ? p2 * 2 : (255 - p2) * 2;
    PAL[i * 3] = (uint8_t)(80 + ((t0 * 175) >> 8));
    PAL[i * 3 + 1] = (uint8_t)(80 + ((t1 * 175) >> 8));
    PAL[i * 3 + 2] = (uint8_t)(80 + ((t2 * 175) >> 8));
  }
  {
    int raw[W + 4], fv[W + 4];
    for (int x = 0; x < W + 4; x++) {
      const int xx = x - 2;
      const int d1 = xx < 24 ? 24 - xx : xx - 24;
      const int d2 = xx < 52 ? 52 - xx : xx - 52;
      const int d3 = xx < 6 ? 6 - xx : xx - 6;
      const int a = clampi(255 - d1 * 9, 0, 255);
      const int b = clampi(176 - d2 * 11, 0, 255);
      const int c = clampi(110 - d3 * 9, 0, 255);
      int m = a > b ? a : b;
      if (c > m) m = c;
      raw[x] = m + (hsh(xx, 77) >> 3) - 14;
      const int e1 = xx < 42 ? 42 - xx : xx - 42;
      const int e2 = xx < 12 ? 12 - xx : xx - 12;
      const int f1 = clampi(200 - e1 * 7, 0, 255), f2 = clampi(150 - e2 * 8, 0, 255);
      fv[x] = (f1 > f2 ? f1 : f2) + (hsh(xx, 31) >> 3) - 10;
    }
    for (int x = 0; x < W; x++) {
      PEAK[x] = (uint8_t)clampi((raw[x + 1] + raw[x + 2] * 2 + raw[x + 3]) >> 2, 0, 255);
      FAR[x] = (uint8_t)clampi((fv[x + 1] + fv[x + 2] * 2 + fv[x + 3]) >> 2, 0, 255);
    }
  }
  {
    static const int KY[8] = {0, 28, 56, 78, 92, 104, 116, 127};
    static const int tr[8] = {6, 12, 24, 44, 120, 236, 255, 110};
    static const int tg[8] = {10, 22, 52, 92, 120, 128, 120, 40};
    static const int tb[8] = {38, 84, 128, 146, 128, 64, 30, 20};
    static const int nr[8] = {1, 2, 4, 8, 12, 16, 18, 8};
    static const int ng[8] = {2, 3, 6, 8, 10, 12, 12, 6};
    static const int nb[8] = {8, 12, 20, 26, 26, 22, 18, 10};
    for (int y = 0; y < H; y++) {
      int k = 0;
      while (k < 6 && y >= KY[k + 1]) k++;
      const int t = ((y - KY[k]) * 256) / (KY[k + 1] - KY[k]);
      TWR[y] = (uint8_t)(tr[k] + (((tr[k + 1] - tr[k]) * t) >> 8));
      TWG[y] = (uint8_t)(tg[k] + (((tg[k + 1] - tg[k]) * t) >> 8));
      TWB[y] = (uint8_t)(tb[k] + (((tb[k + 1] - tb[k]) * t) >> 8));
      NTR[y] = (uint8_t)(nr[k] + (((nr[k + 1] - nr[k]) * t) >> 8));
      NTG[y] = (uint8_t)(ng[k] + (((ng[k + 1] - ng[k]) * t) >> 8));
      NTB[y] = (uint8_t)(nb[k] + (((nb[k + 1] - nb[k]) * t) >> 8));
    }
  }
  {
    int n = 0;
    for (int y = 0; y < 60; y++) {
      STARI[y] = (int16_t)n;
      for (int x = 0; x < W; x++) {
        const int h = hsh(x * 3 + 1, y * 5 + 2);
        if (h > 253 && n < 40) {
          STARX[n] = x;
          STARK[n] = (uint8_t)(1 + (h & 3));
          n++;
        }
      }
    }
    STARI[60] = (int16_t)n;
  }
  wq = 128; mq = 128; rq = 128; dq = 136;
  tc = 0; tS = 0x5a000000u;
  evs = 61000000; evm = 39000000; mcnt = 0;
  for (int i = 0; i < NL; i++) {
    wph[i] = (uint32_t)PH0[i] << 20;
    adv[i] = (uint32_t)i * 0x23456789u;
    br[i] = (uint32_t)i * 0x1d2a3b4cu;
  }
  for (int i = 0; i < NL * W; i++) thq[i] = top16[i] = bot16[i] = phs[i] = 0;
  inited = false;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &kWind, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &kMoist, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &kRidge, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &kDusk, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!SIN || !FIB) return;
  wq = PFMath::ifloor((kWind + 1.0f) * 128.0f + 0.5f);
  mq = PFMath::ifloor(kMoist * 64.0f + 0.5f);
  rq = PFMath::ifloor((kRidge + 1.0f) * 128.0f + 0.5f);
  dq = PFMath::ifloor((kDusk + 1.0f) * 128.0f + 0.5f);
  const uint32_t us = (uint32_t)(dt * 1000000.0f + 0.5f);
  const int wind = 90 + (wq >> 1);  // streak speed, 90..218 of 256
  for (int i = 0; i < NL; i++) {
    wph[i] += us * (uint32_t)(DRIFT[i] * 12);
    adv[i] += us * (uint32_t)((SPD[i] * wind) >> 8);
    br[i] += us * (uint32_t)(90 + i * 23);
  }
  tc += us * 311u;
  tS += us * 3000u;
  evs += (int)us;  // a swell every 97 s
  if (evs >= 97000000) evs -= 97000000;
  evm += (int)us;  // a falling star every 41 s
  if (evm >= 41000000) {
    evm -= 41000000;
    mcnt = (mcnt + 1) & 255;
  }
  inited = true;
}

// ---------------------------------------------------------------- draw
void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!inited || !SIN || !FIB) {
    PFCanvas::present();
    return;
  }

  // every 97 s the wave swells for 14 s: the lenses thicken, rise and the pearl clouds flare
  const int sg = evs < 14000000 ? SIN[(evs / 54688) << 3] >> 6 : 0;  // 0..255

  // ---- the shadow of the Earth climbs the sky as the sun sinks: rows above it are in sunlight
  const int ST = 128 - ((dq * 100) >> 8) - ((dq * dq * 52) >> 16);
  const int dsky = clampi(((dq - 40) * 256) / 216, 0, 256);  // twilight to night
  const int hw = clampi(256 - ((dq * 3) >> 1), 0, 256);      // the glow on the horizon
  for (int y = 0; y < H; y++) {
    const int q = ST - y;  // rows above the shadow line
    lit[y] = clampi((q * 256) / 12, 0, 256);
    int r, g, b;
    if (q <= 0) {
      r = 90; g = 30; b = 60;
    } else if (q < 14) {
      const int t = (q * 256) / 14;
      r = 255; g = 60 + ((t * 70) >> 8); b = 30 + ((t * 20) >> 8);
    } else if (q < 46) {
      const int t = ((q - 14) * 256) / 32;
      r = 255; g = 130 + ((t * 80) >> 8); b = 50 + ((t * 100) >> 8);
    } else {
      const int t = clampi(((q - 46) * 256) / 60, 0, 256);
      r = 255 - ((t * 20) >> 8); g = 210 + ((t * 25) >> 8); b = 150 + ((t * 105) >> 8);
    }
    lcr[y] = r; lcg[y] = g; lcb[y] = b;
    glo[y] = (hw * clampi(((y - 36) * 256) / 70, 0, 256)) >> 8;
    const int mist = (((mq * clampi(((y - 56) * 256) / 60, 0, 256)) >> 8) * (288 - dsky)) >> 8;
    skr[y] = TWR[y] + (((NTR[y] - TWR[y]) * dsky) >> 8) + ((mist * 30) >> 8);
    skg[y] = TWG[y] + (((NTG[y] - TWG[y]) * dsky) >> 8) + ((mist * 36) >> 8);
    skb[y] = TWB[y] + (((NTB[y] - TWB[y]) * dsky) >> 8) + ((mist * 46) >> 8);
  }

  // ---- the ridge
  const int rr = 14 + ((rq * 26) >> 8);
  int fMin = H, rMin = H;  // the first rows either range reaches
  for (int x = 0; x < W; x++) {
    ridge[x] = 16 * 118 - ((rr * 16 * PEAK[x]) >> 8);
    farr[x] = 16 * 113 - ((((rr >> 1) + 10) * 16 * FAR[x]) >> 8);
    if ((farr[x] >> 4) < fMin) fMin = farr[x] >> 4;
    if ((ridge[x] >> 4) < rMin) rMin = ridge[x] >> 4;
  }

  // ---- the layers: for every column, where the lens is and how thick
  const int lamBase = 14 * 16 + ((wq * 62 * 16) >> 8);
  const int rf = 80 + ((rq * 176) >> 8);
  const int mo = ((mq * 180) >> 8) + ((sg * 44) >> 8);
  for (int i = 0; i < NL; i++) {
    const int lam = (lamBase * LAMM[i]) >> 8;
    const int k8 = 16777216 / lam;
    const int ph = (int)(wph[i] >> 20);
    const int bs = SIN[(br[i] >> 20) & 4095u];
    const int A = (((((((AB[i] * rf) >> 8) * (256 + (bs >> 8))) >> 8) * (256 + ((sg * 110) >> 8))) >> 8) * (192 + (wq >> 1))) >> 8;
    const int arch = AB[i] >> 4;
    const int mi = i < 5 ? mo : mo >> 2;
    const int o = i * W;
    const int yc16 = YC[i] * 16;
    const int fibRow = ((i * 9 + 5) & 63) * 256;
    const int advB = (int)(adv[i] >> 24);
    int cxs = W, cxe = -1;
    for (int x = 0; x < W; x++) {
      const int th = (((k8 * (x - 32)) >> 8) + ph) & 4095;
      phs[o + x] = th;
      const int lk = th >> 4;
      int T = ((LENS[lk] * A) >> 8) + mi - DEF[i];
      if (T > TMAX) T = TMAX;
      if (T < 0) T = 0;
      if (T > 0 && lk > 80) {
        const int nz = FIB[fibRow + ((x - advB) & 255)];
        const int wm = (lk < 150 ? lk - 80 : 70) * 2;
        T = (T * (256 - wm + ((nz * wm) >> 7))) >> 8;
        if (T > TMAX) T = TMAX;
      }
      T = RND[T];
      thq[o + x] = T;
      if (T > 0) {
        if (x < cxs) cxs = x;
        cxe = x;
      }
      const int eta = (SIN[(th + 1024) & 4095] * arch) >> 14;
      const int c = yc16 - eta;
      top16[o + x] = c - ((T * 158) >> 8);
      bot16[o + x] = c + ((T * 98) >> 8);
      if (T > 0) {
        ry0[o + x] = (top16[o + x] - (i >= 5 ? 64 : 0)) >> 4;
        ry1[o + x] = (bot16[o + x] + (i >= 5 ? 48 : 15)) >> 4;
      } else {
        ry0[o + x] = 1;
        ry1[o + x] = 0;
      }
    }
    xs[i] = cxs;
    xe[i] = cxe;
  }

  // ---- paint
  const int starS = clampi(30 + ((dq * 150) >> 8), 0, 255);
  const int mst = clampi(((dq - 165) * 256) / 65, 0, 256);
  const int mx16 = 47 * 16, my16 = (30 - ((mst * 10) >> 8)) * 16;
  const bool mOn = evm < 1100000;
  int mbx0 = 0, mbx1 = -1, mby0 = 0, mby1 = -1, mEnv = 0;
  int mpx[8], mpy[8];
  if (mOn) {
    const int t = evm / 4297;
    const int dirx = (hsh(mcnt, 3) & 1) ? 1 : -1;
    const int tx = dirx * 26 * 16, ty = 14 * 16;
    const int hx = (12 + (hsh(mcnt, 1) % 40)) * 16 + ((tx * t) >> 8);
    const int hy = (3 + (hsh(mcnt, 2) % 22)) * 16 + ((ty * t) >> 8);
    int xa = hx, xb = hx, ya = hy, yb = hy;
    for (int k = 0; k < 8; k++) {
      mpx[k] = hx - ((tx * k * 14) >> 8);
      mpy[k] = hy - ((ty * k * 14) >> 8);
      if (mpx[k] < xa) xa = mpx[k];
      if (mpx[k] > xb) xb = mpx[k];
      if (mpy[k] < ya) ya = mpy[k];
      if (mpy[k] > yb) yb = mpy[k];
    }
    mbx0 = (xa >> 4) - 2; mbx1 = (xb >> 4) + 2; mby0 = (ya >> 4) - 2; mby1 = (yb >> 4) + 2;
    mEnv = (((t < 32 ? t * 8 : t > 224 ? (255 - t) * 8 : 255)) * (starS + 70)) >> 8;
  } else {
    for (int k = 0; k < 8; k++) mpx[k] = mpy[k] = 0;
  }
  const int tSq = (int)(tS >> 20);
  const int tcq = (int)(tc >> 26);
  for (int y = 0; y < H; y++) {
    const int lt = lit[y];
    const int gl = glo[y];
    const int y16 = y << 4;
    const int sr = skr[y], sgc = skg[y], sbc = skb[y];
    for (int x = 0; x < W; x++) {
      rb[x] = sr; gb[x] = sgc; bb[x] = sbc;
    }
    // stars
    if (y < 60) {
      for (int k = STARI[y]; k < STARI[y + 1]; k++) {
        const int x = STARX[k];
        const int tw = 150 + (SIN[(tSq * STARK[k] + x * 97 + y * 53) & 4095] >> 7);
        const int s = (starS * tw) >> 8;
        rb[x] += s >> 1; gb[x] += s >> 1; bb[x] += s;
      }
    }
    // the falling star
    if (mOn && y >= mby0 && y <= mby1) {
      for (int x = mbx0 < 0 ? 0 : mbx0; x <= mbx1 && x < W; x++) {
        int w = 0;
        for (int k = 0; k < 8; k++) {
          const int dx = x * 16 + 8 - mpx[k], dy = y * 16 + 8 - mpy[k];
          const int d2 = dx * dx + dy * dy;
          if (d2 < 576) {
            const int wk = (((((576 - d2) * (256 - k * 30)) >> 9) * mEnv) >> 8);
            if (wk > w) w = wk;
          }
        }
        if (w > 255) w = 255;
        rb[x] += ((250 - rb[x]) * w) >> 8; gb[x] += ((246 - gb[x]) * w) >> 8; bb[x] += ((236 - bb[x]) * w) >> 8;
      }
    }
    // the moon
    if (mst > 0 && y > 8 && y < 52) {
      for (int x = 32; x < W; x++) {
        const int dx = x * 16 + 8 - mx16, dy = y * 16 + 8 - my16;
        const int d2 = dx * dx + dy * dy;
        if (d2 < 50176) {
          const int h = (((50176 - d2) >> 9) * mst) >> 8;
          rb[x] += (h * 3) >> 4; gb[x] += (h * 4) >> 4; bb[x] += (h * 6) >> 4;
          const int c1 = clampi(128 + (((6889 - d2) * 205) >> 11), 0, 255);
          if (c1 > 0) {
            const int ex = dx - 40, ey = dy + 20;
            const int c2 = clampi(128 + (((5476 - (ex * ex + ey * ey)) * 205) >> 11), 0, 255);
            const int cc = (((c1 * (256 - c2)) >> 8) * mst) >> 8;
            rb[x] += ((236 - rb[x]) * cc) >> 8; gb[x] += ((238 - gb[x]) * cc) >> 8; bb[x] += ((226 - bb[x]) * cc) >> 8;
          }
        }
      }
    }
    // the layers, the far ones first
    for (int i = 0; i < NL; i++) {
      const int yc = YC[i];
      if (y < yc - 11 || y > yc + 11) continue;
      const int cxe = xe[i];
      const int advB = (int)(adv[i] >> 24);
      const int advQ = (int)(adv[i] >> 16);
      for (int x = xs[i]; x <= cxe; x++) {
        const int o = i * W + x;
        if (y < ry0[o] || y > ry1[o]) continue;
        const int T = thq[o];
        const int t16 = top16[o], b16 = bot16[o];
        const int lo = y16 > t16 ? y16 : t16;
        const int hi = y16 + 16 < b16 ? y16 + 16 : b16;
        const int ov = hi - lo;
        if (ov <= 0) {
          if (i >= 5) {
            const int pc = y16 + 8;
            const int dd = pc < t16 ? t16 - pc : pc - b16;
            if (dd < 40 && T > 12) {
              const int hv = ((((40 - dd) * (40 - dd)) >> 3) * (T > 120 ? 120 : T)) >> 8;
              const int hidx = ((phs[o] >> 3) - advB + tcq) & 255;
              const int hl = (hv * lt) >> 8;
              rb[x] += ((((PAL[hidx * 3] * 150 + 255 * 100) >> 8) - rb[x]) * hl) >> 8;
              gb[x] += ((((PAL[hidx * 3 + 1] * 150 + 255 * 100) >> 8) - gb[x]) * hl) >> 8;
              bb[x] += ((((PAL[hidx * 3 + 2] * 150 + 255 * 100) >> 8) - bb[x]) * hl) >> 8;
            }
          }
          continue;
        }
        const int tt = T > 255 ? 255 : T;
        int u = (((lo + hi) - 2 * t16) * RCP[tt]) >> 9;
        u = u < 0 ? 0 : u > 255 ? 255 : u;
        const int xi = x * 256 - advQ;
        const int xr = (xi >> 8) & 255, fr = xi & 255;
        const int row = ((y + i * 17) & 63) * 256;
        const int f0 = FIB[row + xr], f1 = FIB[row + ((xr + 1) & 255)];
        const int f = f0 + (((f1 - f0) * fr) >> 8);
        const int b0 = BP[u];
        int dens = ((b0 * (190 + ((f * 66) >> 8))) >> 8) + (b0 >> 3);
        dens = (dens * (ov * 16 > 255 ? 255 : ov * 16)) >> 8;
        if (dens > 255) dens = 255;
        if (dens < 6) continue;
        int cr, cg, cb;
        if (i < 5) {
          const int sh = (u * u) >> 8;
          const int rim = u > 190 ? (u - 190) * 3 : 0;
          const int li = ((86 + ((sh * 130) >> 8) + rim + ((f - 128) >> 1)) * lt) >> 8;
          const int gg = (gl * sh) >> 8;
          cr = ((lcr[y] * li) >> 8) + ((gg * 150) >> 8) + 16;
          cg = ((lcg[y] * li) >> 8) + ((gg * 64) >> 8) + 13;
          cb = ((lcb[y] * li) >> 8) + ((gg * 28) >> 8) + 34;
          if (lt < 256) {
            const int sk = u < 90 ? (((90 - u) * 3) * (256 - lt)) >> 8 : 0;
            const int ml = (mst * (256 - lt)) >> 8;
            const int mb = (ml * (170 - (u >> 2))) >> 8;
            cr += ((sk * 70) >> 8) + ((mb * 44) >> 8);
            cg += ((sk * 92) >> 8) + ((mb * 52) >> 8);
            cb += ((sk * 134) >> 8) + ((mb * 70) >> 8);
          }
        } else {
          const int idx = ((phs[o] >> 3) - advB + (f >> 3) + (u >> 1) + tcq) & 255;
          const int li = (((176 + (f >> 2)) * lt) >> 8) + ((mst * 64) >> 8) + ((sg * lt) >> 10);
          cr = (((PAL[idx * 3] * 190 + 255 * 66) >> 8) * li) >> 8;
          cg = (((PAL[idx * 3 + 1] * 190 + 255 * 66) >> 8) * li) >> 8;
          cb = (((PAL[idx * 3 + 2] * 190 + 255 * 66) >> 8) * li) >> 8;
        }
        rb[x] += ((cr - rb[x]) * dens) >> 8;
        gb[x] += ((cg - gb[x]) * dens) >> 8;
        bb[x] += ((cb - bb[x]) * dens) >> 8;
      }
    }
    // the far range, hazy, then the near ridge
    if (y >= fMin) {
      const int hz = 256 - dsky;
      for (int x = 0; x < W; x++) {
        const int fc = clampi(y16 + 16 - farr[x], 0, 16) * 16;
        if (fc > 0) {
          const int r = rb[x], g = gb[x], b = bb[x];
          const int fr = 10 + ((r * 70) >> 8) + ((hz * 8) >> 8), fg = 12 + ((g * 70) >> 8) + ((hz * 6) >> 8), fb = 22 + ((b * 80) >> 8) + ((hz * 10) >> 8);
          rb[x] = r + (((fr - r) * fc) >> 8); gb[x] = g + (((fg - g) * fc) >> 8); bb[x] = b + (((fb - b) * fc) >> 8);
        }
      }
    }
    if (y >= rMin) {
      for (int x = 0; x < W; x++) {
        const int rt = ridge[x];
        const int mc = clampi(y16 + 16 - rt, 0, 16) * 16;
        if (mc > 0) {
          int mr = 2, mg = 3, mb = 6;
          if (y16 - rt < 32) {
            const int rl = (hw * (256 - (y16 - rt) * 8)) >> 8;
            mr += (rl * 70) >> 8; mg += (rl * 28) >> 8; mb += (rl * 30) >> 8;
          }
          const int r = rb[x], g = gb[x], b = bb[x];
          rb[x] = r + (((mr - r) * mc) >> 8); gb[x] = g + (((mg - g) * mc) >> 8); bb[x] = b + (((mb - b) * mc) >> 8);
        }
      }
    }
    // a few lit windows at the foot of the range
    if (y >= 118) {
      for (int k = 0; k < 8; k++) {
        if (VLY[k] == y) {
          const int x = VLX[k];
          const int tw = 150 + (SIN[(tSq * (1 + (k & 3)) + k * 517) & 4095] >> 7);
          rb[x] = (190 * tw) >> 8; gb[x] = (120 * tw) >> 8; bb[x] = (40 * tw) >> 8;
        }
      }
    }
    for (int x = 0; x < W; x++) {
      const int r = rb[x], g = gb[x], b = bb[x];
      if (r < 20 && g < 20 && b < 20) continue;
      PFCanvas::setPixel(x, y, (uint8_t)(r > 255 ? 255 : r), (uint8_t)(g > 255 ? 255 : g), (uint8_t)(b > 255 ? 255 : b));
    }
  }
  PFCanvas::present();
}
}  // namespace LeeWave
