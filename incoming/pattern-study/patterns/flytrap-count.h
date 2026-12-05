// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Flytrap Count
// Author:  patternflow-lab
// Lineage: the Venus flytrap, Dionaea muscipula, which shuts on the second touch of a trigger hair within about twenty seconds (Charles Darwin, Insectivorous Plants, 1875; Rainer Hedrich's group ties the count to a charge that each touch raises and that leaks away, 2016; both from memory); Levy walks (Paul Levy, 1937); the layout, the dew that makes false touches and the drawing original, pattern round 352
// Twin:    incoming/pattern-study/patterns/flytrap-count.js (the JavaScript is the source of truth)
//
// The device's copy of Flytrap Count, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything after setup() is integer arithmetic. setup() bakes the bog
// floor into 8 KB of palette indices, the polar table of every LED within 30
// of a hinge (distance and angle, 7 KB, built with an integer root and an
// integer arctangent), a 1024-step sine, the egg profile of a lobe and the
// palette of a lobe's inside. A frame writes the baked floor once, then each
// trap paints only the LEDs of its own box: one table read for the distance
// and one for the angle, one compare against the lobe's reach at that angle
// (a 129-entry table the trap rebuilds each frame from its opening), and a
// palette read for what the compare lets through. Six traps at 15 LED visit
// at most 7,350 LEDs, one at 27 at most 3,500. The state (48 midges, six traps and
// their 36 hairs) is a few hundred integers, stepped once a frame: each midge
// is a move and a handful of compares, each trap a leak and a timer. No libm
// call runs after setup(), nothing is allocated, and the statics come to about
// 23 KB. The first frame, and the first after Traps changes, runs the count
// for 90 s at 10 steps a second, about 900 steps of the same code. The clocks
// are 32-bit integers.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace FlytrapCount {
const char* NAME = "Flytrap Count";
const char* const KNOB_LABELS[4] = {"Traps", "Memory", "Hairs", "Midges"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int NM = 48;
constexpr int NT = 6;
constexpr int NH = 6;
constexpr int LM = 30;
constexpr int DM = 2 * LM + 1;
constexpr int US_CAP = 100000;
constexpr int OPEN = 0, SNAP = 1, DIGEST = 2, REOPEN = 3;
constexpr int FLY = 1, WALK = 2, LEAVE = 3;
constexpr int SNAP_US = 100000;
constexpr int TMIN_US = 250000;
constexpr int TMAX_US = 5000000;
constexpr int LANDP = 13000;
constexpr int REFRACT_US = 1200000;
constexpr int TOUCH_R2 = 94249;
constexpr int RHO_MAX = 28;
constexpr int PRE_STEPS = 900;
constexpr int PRE_US = 100000;
constexpr int OUT_LO = -3 * 65536;
constexpr int OUT_HX = 67 * 65536;
constexpr int OUT_HY = 131 * 65536;

static const int LBASE[6] = {27, 25, 22, 19, 17, 15};
static const int DXN[6] = {0, 10, 12, 13, 13, 13};
static const int HA[3] = {80, 122, 160};
static const int HB[3] = {-24, 28, -12};
static const int PFR[4] = {87, 133, 110, 154};
static const int RIM[3] = {132, 214, 52};
static const int CIL[3] = {176, 246, 72};
static const int SEAM[3] = {120, 184, 64};
static const int PET[3] = {34, 76, 24};
static const int PETV[3] = {66, 118, 38};

// knobs, opening where the Lab opens them
float traps = 0.0f;
float memory = 2.0f;
float hairs = 0.0f;
float midges = 0.06f;

int16_t SIN[1024];  // Q14, 1024 steps a turn
uint8_t PRQ[DM * DM];
uint8_t PTH[DM * DM];
uint16_t EGG[65];
uint8_t PALI[8 * 4 * 3];
uint8_t TOOTH[512];
int32_t TAU[34];
uint8_t BGI[W * H];
uint8_t BGC[33 * 3];
int32_t LIM[129];
int32_t SHX[W];
int32_t SHY[H];
uint32_t c1 = 0x2545f491u, c2 = 0x9b05688cu, c3 = 0x510e527fu, c4 = 0xc3a5c85cu;

bool ready = false;
int nTrap = 0, nMid = 0;
int32_t tau = 8944000, th = 98304;

int tx[NT], ty[NT], tax[NT], tL[NT];
int tmode[NT], tov[NT], ttw[NT], tchg[NT];
int tT[NT], tDig[NT], tRe[NT];
uint32_t tPh[NT], tPi[NT], tBr[NT], tBi[NT];
int tSf[NT], tDew[NT], tDewA[NT], tDewH[NT], tprey[NT];
int dcx[NT], dcy[NT], dr2[NT];
int ttens[NT], teff[NT], trho[NT];
int hage[NT * NH], hxq[NT * NH], hyq[NT * NH];
int mx[NM], my[NM];
uint8_t mh[NM];
int mspd[NM], mws[NM];
uint8_t mst[NM];
int mtr[NM], mt[NM], mj[NM], mlast[NM];

static inline int clampi(int v, int a, int b) { return v < a ? a : (v > b ? b : v); }
static inline uint32_t rnd32() { return esp_random(); }
// one draw, 0 to n-1
static inline int rr(int n) { return (int)(((uint64_t)(rnd32() >> 16) * (uint64_t)(uint32_t)n) >> 16); }
static inline int smooth(int t) { return (t * t * (768 - 2 * t)) >> 16; }

static int isqrt(int n) {
  if (n <= 0) return 0;
  int r = 0, bit = 1 << 30;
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
  return r;
}

static inline int octant(int t) { return (t * (176620 - 11 * t - (t >> 3))) >> 24; }

static int atan256(int dy, int dx) {
  const int ax = dx < 0 ? -dx : dx;
  const int ay = dy < 0 ? -dy : dy;
  if (ax == 0 && ay == 0) return 0;
  const int a = ay <= ax ? octant((ay * 4096) / ax) : 64 - octant((ax * 4096) / ay);
  if (dx >= 0) return dy >= 0 ? a : (256 - a) & 255;
  return dy >= 0 ? 128 - a : 128 + a;
}

static uint32_t h32(int a, int b, int c) {
  uint32_t h = (uint32_t)a * 374761393u + (uint32_t)b * 668265263u + (uint32_t)c * 2246822519u;
  h = (h ^ (h >> 13)) * 1274126177u;
  h ^= h >> 16;
  return h;
}

static int vnoise(int x, int y, int sh, int seed) {
  const int gx = x >> sh, gy = y >> sh;
  const int m = (1 << sh) - 1;
  const int sx = smooth(((x & m) << 8) >> sh);
  const int sy = smooth(((y & m) << 8) >> sh);
  const int a = (int)(h32(gx, gy, seed) & 255u);
  const int b = (int)(h32(gx + 1, gy, seed) & 255u);
  const int c = (int)(h32(gx, gy + 1, seed) & 255u);
  const int d = (int)(h32(gx + 1, gy + 1, seed) & 255u);
  const int top = a + (((b - a) * sx) >> 8);
  const int bot = c + (((d - c) * sx) >> 8);
  return top + (((bot - top) * sy) >> 8);
}

void setup() {
  for (int i = 0; i < 512; i++) {
    const int64_t q = (int64_t)i * (512 - i);
    const int v = (int)((262144 * q) / (1310720 - 4 * q));
    SIN[i] = (int16_t)v;
    SIN[i + 512] = (int16_t)(-v);
  }
  for (int dy = -LM; dy <= LM; dy++)
    for (int dx = -LM; dx <= LM; dx++) {
      const int i = (dy + LM) * DM + dx + LM;
      const int r = isqrt(16 * (dx * dx + dy * dy));
      PRQ[i] = (uint8_t)(r > 255 ? 255 : r);
      PTH[i] = (uint8_t)atan256(dy, dx);
    }
  for (int d = 0; d <= 64; d++) {
    const int c = SIN[(d * 4 + 256) & 1023];
    const int s = SIN[(d * 4) & 1023];
    const int t1 = (3029 * c) >> 14;
    const int den = ((t1 * c) >> 14) + ((s * s) >> 14);
    EGG[d] = (uint16_t)(den > 0 ? (t1 * 256) / den : 0);
  }
  {
    static const int M[3] = {136, 156, 28};
    static const int O[3] = {186, 62, 30};
    static const int C[3] = {184, 14, 50};
    static const int P[3] = {240, 72, 110};
    static const int PW[8] = {0, 0, 22, 50, 80, 100, 112, 124};
    for (int d = 0; d < 8; d++)
      for (int a = 0; a < 4; a++)
        for (int c = 0; c < 3; c++) {
          int v = d == 0 ? M[c] : (d == 1 ? O[c] : C[c]);
          v += ((P[c] - v) * ((PW[d] * (3 - a)) / 3)) >> 8;
          PALI[(d * 4 + a) * 3 + c] = (uint8_t)((v * (256 - a * 50)) >> 8);
        }
  }
  for (int k = 0; k < 512; k++) TOOTH[k] = k % 10 < 4 ? 1 : 0;
  TAU[0] = 2000000;
  for (int k = 0; k < 33; k++) TAU[k + 1] = (int32_t)(((int64_t)TAU[k] * 71959) >> 16);

  for (int k = 0; k < 16; k++) {
    BGC[k * 3] = (uint8_t)(14 + (40 * k) / 15);
    BGC[k * 3 + 1] = (uint8_t)(10 + (32 * k) / 15);
    BGC[k * 3 + 2] = (uint8_t)(7 + (12 * k) / 15);
    BGC[(16 + k) * 3] = (uint8_t)(26 + (46 * k) / 15);
    BGC[(16 + k) * 3 + 1] = (uint8_t)(44 + (58 * k) / 15);
    BGC[(16 + k) * 3 + 2] = (uint8_t)(10 + (14 * k) / 15);
  }
  BGC[32 * 3] = 9;
  BGC[32 * 3 + 1] = 18;
  BGC[32 * 3 + 2] = 16;
  for (int y = 0; y < H; y++)
    for (int x = 0; x < W; x++) {
      const int n1 = vnoise(x, y, 5, 3);
      const int n2 = vnoise(x, y, 3, 5);
      const int n3 = vnoise(x, y, 2, 7);
      const int sp = (int)(h32(x, y, 9) & 255u);
      const int t = (n1 * 3 + n2 * 3 + n3 * 3 + sp) / 10;
      const int mo = (vnoise(x + 97, y + 31, 3, 11) * 3 + vnoise(x + 5, y + 61, 2, 13) * 2 + (int)(h32(x, y, 15) & 255u)) / 6;
      const int wa = vnoise(x + 41, y + 13, 4, 17);
      int k;
      if (wa > 214 && mo < 160) k = 32;
      else if (mo > 150) k = 16 + clampi(((t - 40) * 17) >> 8, 0, 15);
      else k = clampi(((t - 20) * 17) >> 8, 0, 15);
      BGI[y * W + x] = (uint8_t)k;
    }
}

// ---------------------------------------------------------------- the midges
static void newFlight(int m) {
  mh[m] = (uint8_t)(rnd32() >> 24);
  const uint32_t u = (rnd32() >> 16) + 1;
  const int64_t t = ((int64_t)TMIN_US * 65536) / (int64_t)u;
  mt[m] = t > TMAX_US ? TMAX_US : (int)t;
}

static void setMidge(int m) {
  mspd[m] = 1664 + rr(768);
  mws[m] = 380 + rr(340);
  mst[m] = FLY;
  mlast[m] = -1;
}

static void spawnInside(int m) {
  mx[m] = rr(W * 65536);
  my[m] = rr(H * 65536);
  setMidge(m);
  newFlight(m);
}

static void respawn(int m) {
  const int e = rr(384);
  int base;
  if (e < 64) {
    mx[m] = rr(W * 65536);
    my[m] = -2 * 65536;
    base = 64;
  } else if (e < 128) {
    mx[m] = rr(W * 65536);
    my[m] = 129 * 65536;
    base = 192;
  } else if (e < 256) {
    mx[m] = -2 * 65536;
    my[m] = rr(H * 65536);
    base = 0;
  } else {
    mx[m] = 65 * 65536;
    my[m] = rr(H * 65536);
    base = 128;
  }
  setMidge(m);
  newFlight(m);
  const int jit = rr(97);
  mh[m] = (uint8_t)((base + jit - 48) & 255);
}

static void takeoff(int m, int i) {
  mst[m] = FLY;
  mlast[m] = i;
  newFlight(m);
}

// ---------------------------------------------------------------- the traps
static void geom(int i) {
  int tens = 0;
  if (tmode[i] == OPEN) {
    tens = (int)(((int64_t)tchg[i] * 255) / th);
    if (tens > 255) tens = 255;
    tens = (tens * tens) >> 8;
  }
  ttens[i] = tens;
  const int e = clampi(tov[i] - ttw[i] - ((tens * 24) >> 8) - (((SIN[tBr[i] >> 22] + 16384) * 26) >> 15), 0, 255);
  teff[i] = e;
  const int rho = (RHO_MAX * (e + 1)) >> 8;
  trho[i] = rho;
  const int L = tL[i];
  const int cr = SIN[(rho * 4 + 256) & 1023];
  const int sr = SIN[(rho * 4) & 1023];
  const int ax4 = tax[i] * 4;
  const int cax = SIN[(ax4 + 256) & 1023];
  const int sax = SIN[ax4 & 1023];
  for (int s = 0; s < 2; s++)
    for (int j = 0; j < 3; j++) {
      const int a = HA[j];
      const int b = HB[j];
      const int xl = (a * cr - b * sr) >> 14;
      int yl = (a * sr + b * cr) >> 14;
      if (s == 1) yl = -yl;
      const int wx = (xl * cax - yl * sax) >> 14;
      const int wy = (xl * sax + yl * cax) >> 14;
      const int k = i * NH + s * 3 + j;
      hxq[k] = tx[i] * 256 + wx * L;
      hyq[k] = ty[i] * 256 + wy * L;
    }
}

static void layout() {
  const int n = nTrap;
  const int L0 = LBASE[n - 1];
  const int ymin = L0 + 3;
  const int ymax = H - 1 - L0 - 3;
  int sgn = rr(2) ? 1 : -1;
  for (int i = 0; i < n; i++) {
    int y = n == 1 ? 64 : ymin + ((ymax - ymin) * i) / (n - 1);
    int x = 32 + sgn * DXN[n - 1];
    sgn = -sgn;
    if (n == 1) {
      x += rr(17) - 8;
      y += rr(25) - 12;
    } else {
      x += rr(9) - 4;
      y += rr(7) - 3;
    }
    tx[i] = x;
    ty[i] = y;
    tax[i] = rr(256);
    tL[i] = L0;
    tmode[i] = OPEN;
    tov[i] = 255;
    ttw[i] = 0;
    tchg[i] = 0;
    tT[i] = 0;
    tSf[i] = 0;
    tPh[i] = 0;
    tBr[i] = rnd32();
    const int brp = 9000000 + rr(7000000);
    tBi[i] = (uint32_t)(4294967296ULL / (uint64_t)brp);
    tprey[i] = 0;
    tDew[i] = 3000000 + rr(25000000);
    tDewA[i] = 1000000000;
    tDewH[i] = 0;
    for (int h = 0; h < NH; h++) hage[i * NH + h] = 1000000000;
    const int ax4 = tax[i] * 4;
    const int dx = SIN[(ax4 + 256) & 1023];
    const int dy = SIN[ax4 & 1023];
    dcx[i] = x * 256 + ((dx * L0 * 102) >> 14);
    dcy[i] = y * 256 + ((dy * L0 * 102) >> 14);
    const int dr = L0 * 113;
    dr2[i] = dr * dr;
  }
  for (int m = 0; m < NM; m++)
    if (mst[m] == WALK) takeoff(m, -1);
  for (int i = 0; i < n; i++) geom(i);
}

static void snap(int i);

static void touch(int i, int h) {
  if (tmode[i] != OPEN) return;
  tchg[i] = tchg[i] + 65536 < 300000 ? tchg[i] + 65536 : 300000;
  hage[i * NH + h] = 0;
  int f = (int)(((int64_t)tchg[i] * 255) / th);
  if (f > 255) f = 255;
  const int w = 40 + ((f * 100) >> 8);
  if (w > ttw[i]) ttw[i] = w;
  if (tchg[i] >= th) snap(i);
}

static void snap(int i) {
  tmode[i] = SNAP;
  tT[i] = 0;
  tDig[i] = 20000000 + rr(30000000);
  tRe[i] = 6000000 + rr(4000000);
  const int per = 2800000 + rr(1800000);
  tPi[i] = (uint32_t)(4294967296ULL / (uint64_t)per);
  tSf[i] = 255;
  tchg[i] = 0;
  int caught = 0;
  for (int m = 0; m < NM; m++)
    if (mst[m] == WALK && mtr[m] == i) {
      caught++;
      respawn(m);
    }
  tprey[i] = caught < 4 ? caught : 4;
}

static void trapStep(int i, int us) {
  tchg[i] -= (int)(((int64_t)tchg[i] * us) / tau);
  if (ttw[i] > 0) {
    const int v = ttw[i] - (ttw[i] * us) / 500000 - (us * 255) / 1500000;
    ttw[i] = v < 0 ? 0 : v;
  }
  if (tSf[i] > 0) {
    const int v = tSf[i] - (tSf[i] * us) / 600000 - (us * 255) / 1000000;
    tSf[i] = v < 0 ? 0 : v;
  }
  for (int h = 0; h < NH; h++) {
    const int k = i * NH + h;
    if (hage[k] < 1000000000) hage[k] += us;
  }
  if (tDewA[i] < 1000000000) tDewA[i] += us;
  tPh[i] += tPi[i] * (uint32_t)us;
  tBr[i] += tBi[i] * (uint32_t)us;
  tDew[i] -= us;
  if (tDew[i] <= 0) {
    tDew[i] = 10000000 + rr(40000000);
    if (tmode[i] == OPEN) {
      const int h = rr(NH);
      tDewA[i] = 0;
      tDewH[i] = h;
      touch(i, h);
    }
  }
  const int mode = tmode[i];
  if (mode == SNAP) {
    tT[i] += us;
    if (tT[i] >= SNAP_US) {
      tmode[i] = DIGEST;
      tT[i] = 0;
      tov[i] = 0;
    } else {
      const int s = (tT[i] * 256) / SNAP_US;
      tov[i] = 255 - ((smooth(s) * 255) >> 8);
    }
  } else if (mode == DIGEST) {
    tT[i] += us;
    if (tT[i] >= tDig[i]) {
      tmode[i] = REOPEN;
      tT[i] = 0;
      tprey[i] = 0;
    }
  } else if (mode == REOPEN) {
    tT[i] += us;
    if (tT[i] >= tRe[i]) {
      tmode[i] = OPEN;
      tov[i] = 255;
    } else {
      const int s = (int)(((int64_t)tT[i] * 256) / tRe[i]);
      tov[i] = (smooth(s) * 255) >> 8;
    }
  }
}

static void midgeStep(int m, int us) {
  const int s = mst[m];
  if (s == 0) return;
  const int n = nTrap;
  if (s == WALK) {
    const int i = mtr[m];
    if (tmode[i] != OPEN) {
      takeoff(m, i);
      return;
    }
    const int v = (mws[m] * us) / 3906;
    const int h4 = mh[m] * 4;
    mx[m] += (SIN[(h4 + 256) & 1023] * v) >> 14;
    my[m] += (SIN[h4 & 1023] * v) >> 14;
    mj[m] -= us;
    if (mj[m] <= 0) {
      mj[m] = 150000 + rr(350000);
      const int jit = rr(97);
      mh[m] = (uint8_t)((mh[m] + jit - 48) & 255);
    }
    const int qx = mx[m] >> 8;
    const int qy = my[m] >> 8;
    const int ddx = qx - dcx[i];
    const int ddy = qy - dcy[i];
    if (ddx * ddx + ddy * ddy > dr2[i]) {
      const int jit = rr(49);
      mh[m] = (uint8_t)((mh[m] + 128 + jit - 24) & 255);
    }
    for (int h = 0; h < NH; h++) {
      const int k = i * NH + h;
      if (hage[k] < REFRACT_US) continue;
      const int dx = qx - hxq[k];
      const int dy = qy - hyq[k];
      if (dx * dx + dy * dy < TOUCH_R2) {
        touch(i, h);
        if (mst[m] != WALK) return;
      }
    }
    mt[m] -= us;
    if (mt[m] <= 0) takeoff(m, i);
    return;
  }
  const int v = (mspd[m] * us) / 3906;
  const int h4 = mh[m] * 4;
  mx[m] += (SIN[(h4 + 256) & 1023] * v) >> 14;
  my[m] += (SIN[h4 & 1023] * v) >> 14;
  const int x = mx[m];
  const int y = my[m];
  if (x < OUT_LO || x > OUT_HX || y < OUT_LO || y > OUT_HY) {
    if (s == LEAVE) mst[m] = 0;
    else respawn(m);
    return;
  }
  if (s == LEAVE) return;
  mt[m] -= us;
  if (mt[m] <= 0) newFlight(m);
  const int qx = x >> 8;
  const int qy = y >> 8;
  int over = -1;
  for (int i = 0; i < n; i++) {
    if (tmode[i] != OPEN) continue;
    const int dx = qx - dcx[i];
    const int dy = qy - dcy[i];
    if (dx * dx + dy * dy < dr2[i]) {
      over = i;
      break;
    }
  }
  if (over < 0) {
    mlast[m] = -1;
  } else if (mlast[m] != over) {
    mlast[m] = over;
    if ((int)(rnd32() >> 16) < LANDP) {
      mst[m] = WALK;
      mtr[m] = over;
      mt[m] = 2000000 + rr(6000000);
      mj[m] = 200000;
    }
  }
}

static void stepSim(int us) {
  const int n = nTrap;
  for (int i = 0; i < n; i++) trapStep(i, us);
  for (int m = 0; m < NM; m++) {
    const int s = mst[m];
    if (m < nMid) {
      if (s == 0) respawn(m);
      else if (s == LEAVE) mst[m] = FLY;
    } else if (s == WALK) {
      takeoff(m, -1);
      mst[m] = LEAVE;
    } else if (s == FLY) {
      mst[m] = LEAVE;
    }
  }
  for (int m = 0; m < NM; m++) midgeStep(m, us);
  for (int i = 0; i < n; i++) geom(i);
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &traps, -2.0f, 3.0f, 5.0f / 48.0f);
  PFParams::apply(input, 1, &memory, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &hairs, -1.0f, 2.0f, 3.0f / 48.0f);
  PFParams::apply(input, 3, &midges, -1.0f, 1.0f, 2.0f / 48.0f);
  const int n = clampi(PFMath::ifloor(traps + 3.5f), 1, 6);
  const float pos = memory * 8.0f;
  int k0 = PFMath::ifloor(pos);
  if (k0 > 31) k0 = 31;
  const int fr = (int)((pos - (float)k0) * 256.0f);
  tau = TAU[k0] + (((TAU[k0 + 1] - TAU[k0]) * fr) >> 8);
  th = (int32_t)((1.5f + hairs) * 65536.0f);
  nMid = PFMath::ifloor(10.0f + 19.0f * (midges + 1.0f) + 0.5f);
  if (!ready || n != nTrap) {
    const bool first = !ready;
    nTrap = n;
    layout();
    if (first)
      for (int m = 0; m < nMid; m++) spawnInside(m);
    for (int k = 0; k < PRE_STEPS; k++) stepSim(PRE_US);
    ready = true;
  }
  uint32_t us = (uint32_t)(dt * 1000000.0f + 0.5f);
  if (us > (uint32_t)US_CAP) us = (uint32_t)US_CAP;
  c1 += us * 116u;
  c2 += us * 81u;
  c3 += us * 60u;
  c4 += us * 48u;
  stepSim((int)us);
}

// ---------------------------------------------------------------- the frame
static inline void put(int x, int y, int r, int g, int b) {
  if (x < 0 || y < 0 || x >= W || y >= H) return;
  PFCanvas::setPixel(x, y, (uint8_t)(r > 255 ? 255 : r), (uint8_t)(g > 255 ? 255 : g), (uint8_t)(b > 255 ? 255 : b));
}

static void drawTrap(int i) {
  const int L = tL[i];
  const int Lq = 4 * L;
  const int hx = tx[i], hy = ty[i], ax = tax[i];
  const int rho = trho[i];
  const int mode = tmode[i];
  const int tens = ttens[i];
  const int sf = tSf[i];
  for (int t = 0; t <= 128; t++) {
    const int d = t > rho ? t - rho : rho - t;
    LIM[t] = d <= 64 ? (Lq * EGG[d]) >> 8 : 0;
  }
  const int lim0 = LIM[0];
  int fi = 255;
  int fr = 200 + ((tens * 55) >> 8);
  if (mode == DIGEST) {
    const int p = (SIN[tPh[i] >> 22] + 16384) >> 7;
    const int gl = 150 + (int)(((int64_t)tT[i] * 105) / tDig[i]);
    fi = (gl * (110 + ((p * 145) >> 8))) >> 8;
    fr = 190;
  } else if (mode == REOPEN) {
    fi = 150 + ((tov[i] * 105) >> 8);
    fr = 200;
  } else if (mode == SNAP) {
    fr = 255;
  }
  const int pmax = (Lq * 205) >> 8;
  const int ipm = 65536 / pmax;
  const int rmax = 4 * (L + 2);
  const int x0 = hx - L - 2 > 0 ? hx - L - 2 : 0;
  const int x1 = hx + L + 2 < W - 1 ? hx + L + 2 : W - 1;
  const int y0 = hy - L - 2 > 0 ? hy - L - 2 : 0;
  const int y1 = hy + L + 2 < H - 1 ? hy + L + 2 : H - 1;
  for (int y = y0; y <= y1; y++)
    for (int x = x0; x <= x1; x++) {
      const int idx = (y - hy + LM) * DM + (x - hx + LM);
      const int rq = PRQ[idx];
      if (rq > rmax) continue;
      const int d = (PTH[idx] - ax) & 255;
      const int side = d > 128 ? 1 : 0;
      const int tp = d > 128 ? 256 - d : d;
      const int lm = LIM[tp];
      int r, g, b;
      if (rq <= lm) {
        if (rq < 10) {
          r = PET[0];
          g = PET[1];
          b = PET[2];
        } else if (tp <= 1 && rq <= lim0) {
          r = SEAM[0];
          g = SEAM[1];
          b = SEAM[2];
        } else if (lm - rq < 4) {
          r = (RIM[0] * fr) >> 8;
          g = (RIM[1] * fr) >> 8;
          b = (RIM[2] * fr) >> 8;
          r += ((tens * 70) >> 8) + ((sf * 90) >> 8);
          g += ((tens * 30) >> 8) + ((sf * 60) >> 8);
          b += ((tens * 70) >> 8) + ((sf * 60) >> 8);
        } else {
          int dpt = (lm - rq - 4) >> 2;
          if (dpt > 7) dpt = 7;
          const int dl = tp - rho;
          const int ang = dl < 0 ? -dl : dl;
          int ac = ang >> 4;
          if (ac > 3) ac = 3;
          const int k = (dpt * 4 + ac) * 3;
          r = (PALI[k] * fi) >> 8;
          g = (PALI[k + 1] * fi) >> 8;
          b = (PALI[k + 2] * fi) >> 8;
          const int a0 = dl < 0 ? -dl : dl;
          const int a1 = dl - 9 < 0 ? 9 - dl : dl - 9;
          const int a2 = dl + 9 < 0 ? -dl - 9 : dl + 9;
          if (rq > 16 && (a0 * rq < 90 || a1 * rq < 90 || a2 * rq < 90)) {
            r = (r * 200) >> 8;
            g = (g * 200) >> 8;
            b = (b * 200) >> 8;
            r += (sf * 190) >> 8;
            g += (sf * 130) >> 8;
            b += (sf * 150) >> 8;
          }
          r += (sf * 70) >> 8;
          g += (sf * 40) >> 8;
          b += (sf * 50) >> 8;
        }
      } else if (lm > 0 && rq <= lm + 6 && rq > ((Lq * 90) >> 8) && TOOTH[((tp * rq * 25) >> 10) + side * 5]) {
        r = ((CIL[0] * fr) >> 8) + ((tens * 60) >> 8);
        g = ((CIL[1] * fr) >> 8) + ((tens * 20) >> 8);
        b = ((CIL[2] * fr) >> 8) + ((tens * 50) >> 8);
      } else if (tp >= 104 && rq <= pmax) {
        const int back = 128 - tp;
        const int pa = 17 - ((rq * 12 * ipm) >> 16);
        if (back > pa) continue;
        if (back <= 1 && rq > 12) {
          r = PETV[0];
          g = PETV[1];
          b = PETV[2];
        } else {
          r = PET[0];
          g = PET[1];
          b = PET[2];
        }
      } else {
        continue;
      }
      PFCanvas::setPixel(x, y, (uint8_t)(r > 255 ? 255 : r), (uint8_t)(g > 255 ? 255 : g), (uint8_t)(b > 255 ? 255 : b));
    }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!ready) {
    PFCanvas::present();
    return;
  }
  // light drifting over the floor: broad bands across and down, on four clocks of 37, 53, 71 and 89 s
  const int a1 = (int)(c1 >> 22), a2 = (int)(c2 >> 22), a3 = (int)(c3 >> 22), a4 = (int)(c4 >> 22);
  for (int x = 0; x < W; x++) SHX[x] = (16 * SIN[(a1 + 7 * x) & 1023] + 12 * SIN[(a2 - 4 * x) & 1023]) >> 14;
  for (int y = 0; y < H; y++) SHY[y] = (16 * SIN[(a3 + 5 * y) & 1023] + 12 * SIN[(a4 - 2 * y) & 1023]) >> 14;
  for (int y = 0, p = 0; y < H; y++) {
    const int fy = 256 + SHY[y];
    for (int x = 0; x < W; x++) {
      const int k = BGI[p++] * 3;
      const int f = fy + SHX[x];
      PFCanvas::setPixel(x, y, (uint8_t)((BGC[k] * f) >> 8), (uint8_t)((BGC[k + 1] * f) >> 8), (uint8_t)((BGC[k + 2] * f) >> 8));
    }
  }
  const int n = nTrap;
  for (int i = 0; i < n; i++) drawTrap(i);
  for (int i = 0; i < n; i++) {
    const int mode = tmode[i];
    const int ax4 = tax[i] * 4;
    const int cax = SIN[(ax4 + 256) & 1023];
    const int sax = SIN[ax4 & 1023];
    const int bx = (cax + 8192) >> 14;
    const int by = (sax + 8192) >> 14;
    // prey, seen through the shut lobes
    if (tprey[i] > 0 && mode != REOPEN && mode != OPEN) {
      const int fade = mode == SNAP ? 255 : 255 - (int)(((int64_t)tT[i] * 255) / tDig[i]);
      for (int k = 0; k < tprey[i]; k++) {
        const int f = (tL[i] * PFR[k]) >> 8;
        const int lat = (k & 1) ? 1 : -1;
        const int px = tx[i] + ((cax * f) >> 14) + ((-sax * lat) >> 14) - 1;
        const int py = ty[i] + ((sax * f) >> 14) + ((cax * lat) >> 14) - 1;
        const int r = 120 + (((235 - 120) * fade) >> 8);
        const int g = 10 + (((205 - 10) * fade) >> 8);
        for (int dy = 0; dy < 2; dy++)
          for (int dx = 0; dx < 2; dx++) put(px + dx, py + dy, r, g, 40);
      }
    }
    // trigger hairs
    if (mode == OPEN || mode == SNAP || (mode == REOPEN && tov[i] >= 100)) {
      int cf = (int)(((int64_t)tchg[i] * 255) / th);
      if (cf > 255) cf = 255;
      for (int h = 0; h < NH; h++) {
        const int k = i * NH + h;
        const int px = (hxq[k] + 128) >> 8;
        const int py = (hyq[k] + 128) >> 8;
        const int age = hage[k];
        const int fl = age < 500000 ? 255 - (age * 255) / 500000 : 0;
        int r = 34 + (((150 - 34) * cf) >> 8);
        int g = 98 + (((255 - 98) * cf) >> 8);
        int b = 26 + (((64 - 26) * cf) >> 8);
        r += ((235 - r) * fl) >> 8;
        g += ((255 - g) * fl) >> 8;
        b += ((200 - b) * fl) >> 8;
        put(px - bx, py - by, 24, 60, 18);
        put(px, py, r, g, b);
      }
    }
    // dew
    if (tDewA[i] < 450000) {
      const int k = i * NH + tDewH[i];
      const int px = (hxq[k] + 128) >> 8;
      const int py = (hyq[k] + 128) >> 8;
      const int f = 255 - (tDewA[i] * 255) / 450000;
      const int r = (190 * f) >> 8;
      const int g = (230 * f) >> 8;
      const int b = (255 * f) >> 8;
      for (int dy = 0; dy < 2; dy++)
        for (int dx = 0; dx < 2; dx++) put(px - 1 + dx, py - 1 + dy, r, g, b);
      if (tDewA[i] < 150000) {
        put(px - 3, py, r >> 1, g >> 1, b >> 1);
        put(px + 2, py, r >> 1, g >> 1, b >> 1);
        put(px, py - 3, r >> 1, g >> 1, b >> 1);
        put(px, py + 2, r >> 1, g >> 1, b >> 1);
      }
    }
  }
  for (int m = 0; m < NM; m++) {
    if (mst[m] == 0) continue;
    const int x0 = ((mx[m] + 32768) >> 16) - 1;
    const int y0 = ((my[m] + 32768) >> 16) - 1;
    for (int dy = 0; dy < 2; dy++)
      for (int dx = 0; dx < 2; dx++) put(x0 + dx, y0 + dy, 255, 238, 48);
  }
  PFCanvas::present();
}
}  // namespace FlytrapCount
