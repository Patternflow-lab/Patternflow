// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Dirty Thunder
// Author:  patternflow-lab
// Lineage: original, pattern round 394; the near-vent and plume discharges of an ash column as McNutt and Williams sorted them (2010) and the 2022 Hunga Tonga eruption
// Twin:    incoming/pattern-study/patterns/dirty-thunder.js (the JavaScript is the source of truth)
//
// The device's copy of Dirty Thunder, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integers. setup() builds the tables once: the sine, a
// ball seen from the front (cover, thickness, depth), a 32 by 32 grain, the
// falloffs for a bolt, a flash, the vent's glow and fresh ash cooling, the
// glow round the crater, the island's ridge, the lava and the moon. The
// column is sixty-four billows. Each is a ball stamped through its own box:
// two grain reads rough up its edge, one table read gives its depth, and a
// billow's light (the vent's glow, a flash's, its own heat) is worked out
// once for the billow and not per LED. A bolt is a list of up to forty
// segments; each is stamped as a distance to a line inside its own box and
// the brightest value is kept, so a corner does not shine twice. No libm
// call runs after setup() and nothing is allocated.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace DirtyThunder {
const char* NAME = "Dirty Thunder";
const char* const KNOB_LABELS[4] = {"Vigor", "Charge", "Shear", "Magma"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = FRAME_W;
constexpr int H = FRAME_H;
constexpr int NPX = W * H;
constexpr int NL = 56;
constexpr int NB = 4;
constexpr int NSEG = 40;
constexpr int NST = 18;
constexpr int VX = 32;
constexpr int VY = 103;
constexpr int SEA = 117;

// knobs, opening where the Lab opens them
float vigorK = 0.0f;
float chargeK = 2.0f;
float shearK = 0.0f;
float magmaK = 0.06f;

static int16_t SIN[1024];  // Q14, 1024 steps a turn

static uint32_t rs = 1u;
static uint32_t rnd() {
  rs ^= rs << 13;
  rs ^= rs >> 17;
  rs ^= rs << 5;
  return rs;
}

static uint32_t hashv(int x, int y, int s) {
  uint32_t h = (uint32_t)x * 0x27d4eb2du ^ (uint32_t)y * 0x165667b1u ^ (uint32_t)s * 0x9e3779b1u;
  h = (h ^ (h >> 15)) * 0x85ebca6bu;
  h = (h ^ (h >> 13)) * 0xc2b2ae35u;
  return h ^ (h >> 16);
}

static inline int phase(uint32_t t, uint32_t m) {
  return (int)(((t * m) >> 16) & 1023u);
}

static inline int fadeq(int f) {
  return (f * f * (768 - 2 * f)) >> 16;
}

static int vn(int x, int y, int cx, int cy, int s, int nx, int ny) {
  const int ix = x / cx;
  const int iy = y / cy;
  const int fx = fadeq(((x - ix * cx) * 256) / cx);
  const int fy = fadeq(((y - iy * cy) * 256) / cy);
  int ix1 = ix + 1;
  int iy1 = iy + 1;
  int ia = ix;
  int ib = iy;
  if (nx) {
    ia %= nx;
    ix1 %= nx;
  }
  if (ny) {
    ib %= ny;
    iy1 %= ny;
  }
  const int a = (int)(hashv(ia, ib, s) & 255u);
  const int b = (int)(hashv(ix1, ib, s) & 255u);
  const int c = (int)(hashv(ia, iy1, s) & 255u);
  const int d = (int)(hashv(ix1, iy1, s) & 255u);
  const int top = a + (((b - a) * fx) >> 8);
  const int bot = c + (((d - c) * fx) >> 8);
  return top + (((bot - top) * fy) >> 8);
}

static int isqrt(int n) {
  int r = 0;
  int b = 1 << 30;
  while (b > n) b >>= 2;
  while (b != 0) {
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
static inline int smooth256(int t) {
  return (t * t * (768 - 2 * t)) >> 16;
}
static inline int cl255(int v) {
  return v < 0 ? 0 : v > 255 ? 255 : v;
}

// tables
static int AT[64], TG[64], NZT[64];
static uint8_t SQT[5601];
static uint8_t HZT[64 * 64];
static uint16_t HENV[128];
static uint32_t UNC[H];
static uint8_t GR[1024];
static int BT[128], FALL[64], MAGF[128], HEAT[256], HALO[256], VGT[64], RF[32];
static int TOP[W];
static int SKYR[H], SKYG[H], SKYB[H];
static int STX[NST], STY[NST], STB[NST], STC[NST];
static const int STCOL[4][3] = {{255, 255, 255}, {190, 210, 255}, {255, 225, 190}, {255, 255, 255}};
static uint8_t* HM = nullptr;    // the glow round the crater
static uint8_t* CM = nullptr;    // moonlight along the ridge of the cone
static uint8_t* LV = nullptr;    // lava on the face of the cone
static uint8_t* MOONM = nullptr;  // the moon and its haze
static uint8_t* BUF = nullptr;   // the frame, three channels, clamped
static uint8_t* BIM = nullptr;   // the brightest bolt value at each LED
static int16_t* ACC = nullptr;   // the billows' light before the sky behind them is added
static uint8_t* COV = nullptr;   // how much of each LED the billows already cover, 0 to 255
static bool tabled = false;

static const int ENVE[3][6] = {{50, 90, 400, 400, 400, 400}, {70, 130, 200, 260, 520, 520}, {50, 100, 150, 220, 260, 700}};
static const int ENV0[3][6] = {{255, 140, 0, 0, 0, 0}, {0, 255, 90, 230, 60, 0}, {255, 40, 255, 50, 230, 120}};
static const int ENV1[3][6] = {{255, 0, 0, 0, 0, 0}, {255, 90, 230, 60, 0, 0}, {200, 40, 200, 50, 200, 0}};
static const int DUR[3] = {90, 520, 700};

static int envAt(int kind, int age) {
  int s = 0;
  for (int k = 0; k < 6; k++) {
    const int e = ENVE[kind][k];
    if (age < e) {
      const int a = ENV0[kind][k];
      return a + (((ENV1[kind][k] - a) * (age - s)) / (e - s));
    }
    s = e;
  }
  return 0;
}

static void decay(int* o, int n, int ratio) {
  int v = 255 * 256;
  for (int i = 0; i < n; i++) {
    o[i] = v >> 8;
    v = (v * ratio) >> 8;
  }
}

static void buildTables() {
  for (int i = 0; i < 512; i++) {
    const int v = i * (512 - i);
    const int q = (int)(((int64_t)v * 262144) / (1310720 - 4 * v));
    SIN[i] = (int16_t)q;
    SIN[i + 512] = (int16_t)-q;
  }
  for (int ri = 0; ri < 64; ri++) {
    const int r2 = ri * 64 + 32;
    AT[ri] = r2 <= 2700 ? 255 : r2 >= 3800 ? 0 : smooth256(((3800 - r2) * 256) / 1100);
    const int nz = r2 < 4096 ? isqrt((4096 - r2) * 16) : 0;
    TG[ri] = 70 + ((nz * 186) >> 8);
    NZT[ri] = nz;
  }
  for (int v = 0; v <= 5600; v++) SQT[v] = (uint8_t)isqrt(v);
  for (int y = 0; y < 64; y++) {
    for (int x = 0; x < 64; x++) HZT[y * 64 + x] = (uint8_t)((vn(x, y, 8, 8, 31, 8, 8) * 5 + vn(x, y, 4, 4, 32, 16, 16) * 3) >> 3);
  }
  for (int y = 0; y < 128; y++) HENV[y] = (uint16_t)(y < 30 ? 90 + ((y * 166) / 30) : y < 76 ? 256 : (256 - (y - 76) * 6 > 96 ? 256 - (y - 76) * 6 : 96));
  {
    static int tmp[1024];
    int mn = 255;
    int mx = 0;
    for (int y = 0; y < 32; y++) {
      for (int x = 0; x < 32; x++) {
        const int g = (vn(x, y, 8, 8, 5, 4, 4) * 4 + vn(x, y, 4, 4, 6, 8, 8) * 3 + vn(x, y, 2, 2, 7, 16, 16)) >> 3;
        tmp[y * 32 + x] = g;
        if (g < mn) mn = g;
        if (g > mx) mx = g;
      }
    }
    for (int i = 0; i < 1024; i++) GR[i] = (uint8_t)(((tmp[i] - mn) * 255) / (mx - mn));
  }
  decay(BT, 128, 239);
  decay(FALL, 64, 205);
  decay(MAGF, 128, 250);
  decay(HEAT, 256, 253);
  decay(HALO, 256, 250);
  decay(VGT, 64, 232);
  decay(RF, 32, 218);
  for (int y = 0; y < H; y++) {
    for (int x = 0; x < W; x++) {
      const int dx = x - VX;
      const int dy = y - 104;
      const int q = (dx * dx * 3 + dy * dy * 2) >> 5;
      HM[y * W + x] = (uint8_t)(q > 255 ? 0 : HALO[q]);
    }
  }
  for (int x = 0; x < W; x++) {
    const int ax = x < VX ? VX - x : x - VX;
    int top;
    if (ax <= 1) top = 106;
    else if (ax <= 3) top = 103;
    else top = 103 + (((ax - 3) * 27) >> 6) + (((vn(x, 0, 5, 1, 91, 0, 0) - 128) * 3) >> 7);
    TOP[x] = top > 116 ? 116 : top;
  }
  memset(CM, 0, NPX);
  for (int x = 0; x < W; x++) {
    const int base = x < VX ? 255 : 120;
    for (int d = 0; d < 5; d++) {
      const int y = TOP[x] + d;
      if (y < SEA) CM[y * W + x] = (uint8_t)((base * (5 - d)) / 5);
    }
  }
  memset(LV, 0, NPX);
  {
    static const int sx[3] = {31, 33, 33};
    static const int dr[3] = {-17, 12, 3};
    for (int k = 0; k < 3; k++) {
      int xq = sx[k] * 16;
      for (int y = 106; y <= 116; y++) {
        xq += dr[k] + (int)(hashv(y, k, 3) & 31u) - 16;
        if ((hashv(y, k, 4) & 7u) == 0u) continue;
        const int x = xq >> 4;
        if (x < 0 || x > 63 || y < TOP[x]) continue;
        const int v = 255 - (y - 106) * 14;
        const int i = y * W + x;
        if (v > LV[i]) LV[i] = (uint8_t)v;
        if (x + 1 < W && (v >> 1) > LV[i + 1]) LV[i + 1] = (uint8_t)(v >> 1);
      }
    }
  }
  for (int y = 0; y < H; y++) {
    const int f = y > 116 ? 116 : y;
    SKYR[y] = 3 + ((f * 12) / 116);
    SKYG[y] = 4 + ((f * 10) / 116);
    SKYB[y] = 13 + ((f * 22) / 116);
  }
  for (int y = 0; y < H; y++) {
    for (int x = 0; x < W; x++) {
      const int dx = x - 13;
      const int dy = y - 21;
      const int d2 = dx * dx + dy * dy;
      int v = d2 < 14 ? (HALO[d2 * 10 > 255 ? 255 : d2 * 10] >> 1) : 0;
      const int q = d2 >> 2;
      const int hz = q > 255 ? 0 : (HALO[q] >> 3);
      v = v > hz ? v : hz;
      MOONM[y * W + x] = (uint8_t)v;
    }
  }
  for (int s = 0; s < NST; s++) {
    const uint32_t h = hashv(s, 0, 17);
    STX[s] = (int)(h & 63u);
    STY[s] = 2 + (int)((h >> 6) & 0xffffu) % 92;
    STB[s] = 70 + (int)((h >> 13) & 63u) + (int)((h >> 20) & 31u);
    STC[s] = (int)((h >> 26) & 3u);
  }
  tabled = true;
}

// the billows
static int32_t LX[NL], LY[NL], LR[NL], LVX[NL], LVY[NL], LAGE[NL], LLIFE[NL], LSEED[NL], LMODE[NL], LALIVE[NL], LOX[NL], LOY[NL], LRG[NL];
// the bolts
static int32_t BON[NB], BT0[NB], BKIND[NB], BPOW[NB], BN[NB], BI[NB];
static int32_t SGX0[NB * NSEG], SGY0[NB * NSEG], SGX1[NB * NSEG], SGY1[NB * NSEG], SGW[NB * NSEG];
static int32_t LPX[NB * 4], LPY[NB * 4], LPS[NB * 4];

static bool built = false;
static bool first = true;
static int fr = 0;
static uint32_t tms = 0u;
static uint32_t tr = 0u;
static int hd = 0;
static int tv = 0, tc = 2048, tw = 0, tm = 61;
static int vS = 0, cS = 2048, wS = 0, mS = 61;
static int spAcc = 0, spIv = 400;
static uint32_t nextB = 0u, nextV = 0u;
static int bk = 0;
static int hn = 0;
static int dr = 0;
static int hxa = 0;
static int hxb = 0;
static int vb = 256;

static void spawn() {
  const int u = vS + 1024;
  const int i = hd;
  hd = i + 1 == NL ? 0 : i + 1;
  const int jx = (int)((rnd() >> 8) % 11u) - 5;
  LX[i] = (VX + jx) * 256 + (int)(rnd() & 255u);
  LY[i] = (VY - 1) * 256;
  const int rv = 176 + (int)(rnd() & 127u);
  LR[i] = ((896 + ((u * 640) >> 11)) * rv) >> 8;
  LRG[i] = ((230 + (u >> 4)) * (190 + (int)(rnd() & 127u))) >> 8;
  LVX[i] = 0;
  LVY[i] = -(2304 + ((u * 1792) >> 11));
  LAGE[i] = 0;
  LLIFE[i] = 0;
  LMODE[i] = 0;
  const uint32_t r = rnd();
  LSEED[i] = (int)((r >> 8) & 255u);
  LOX[i] = (int)((r >> 16) & 31u);
  LOY[i] = (int)((r >> 21) & 31u);
  LALIVE[i] = 1;
}

static void stepLobes(int ms) {
  const int aw = wS < 0 ? -wS : wS;
  const int ease = (ms > 64 ? 64 : ms) * 2;
  const int u = vS + 1024;
  for (int i = 0; i < NL; i++) {
    if (!LALIVE[i]) continue;
    LAGE[i] += ms;
    const int age = LAGE[i];
    const int h = VY * 256 - LY[i];
    const int seed = LSEED[i];
    const int ph = ((age * 5 + seed * 131) >> 5) & 1023;
    const int sw = (SIN[ph] * 520) >> 14;
    int wind = ((wS + dr) * 3072) >> 10;
    int wsc = h / 30;
    wsc = wsc < 0 ? 0 : wsc > 256 ? 256 : wsc;
    wind = (wind * wsc) >> 8;
    if (LMODE[i] == 0) {
      int frac = (h * 256) / hn;
      frac = frac < 0 ? 0 : frac;
      int q = 256 - frac;
      q = q < 0 ? 0 : q;
      int vt = -(((2304 + ((u * 1792) >> 11)) * q * q) >> 16);
      vt = (vt * (256 - ((aw * 100) >> 10))) >> 8;
      LVY[i] += ((vt - LVY[i]) * ease) >> 8;
      LVX[i] += ((wind + sw - LVX[i]) * ease) >> 8;
      LR[i] += ((LRG[i] * ms) >> 10);
      const int rmax = 3300 + u;
      if (LR[i] > rmax) LR[i] = rmax;
      if (frac >= 232 || age > 24000) {
        LMODE[i] = 1;
        LLIFE[i] = age + 7000 + (seed & 15) * 250;
      }
    } else {
      const int dir = (seed & 1) ? 1 : -1;
      const int sp = (3 + ((seed >> 1) & 3)) * 256;
      LVY[i] += ((-64 - LVY[i]) * ease) >> 8;
      LVX[i] += ((wind + dir * sp - LVX[i]) * ease) >> 9;
      LR[i] += ((150 * ms) >> 10);
      const int rmax = 4100 + u;
      if (LR[i] > rmax) LR[i] = rmax;
      if (age >= LLIFE[i]) LALIVE[i] = 0;
    }
    LX[i] += (LVX[i] * ms * 66) >> 16;
    LY[i] += (LVY[i] * ms * 66) >> 16;
    if (LY[i] < -(LR[i] + 256)) LALIVE[i] = 0;
  }
}

static void addSeg(int b, int ax, int ay, int bx, int by, int w) {
  const int n = BN[b];
  if (n >= NSEG) return;
  const int k = b * NSEG + n;
  SGX0[k] = ax;
  SGY0[k] = ay;
  SGX1[k] = bx;
  SGY1[k] = by;
  SGW[k] = w;
  BN[b] = n + 1;
}
static void disp(int b, int ax, int ay, int bx, int by, int depth, int w, int amp) {
  if (depth == 0) {
    addSeg(b, ax, ay, bx, by, w);
    return;
  }
  const int dx = bx - ax;
  const int dy = by - ay;
  const int r = (int)(rnd() & 255u) - 128;
  const int mx = ((ax + bx) >> 1) + ((-dy * r * amp) >> 16);
  const int my = ((ay + by) >> 1) + ((dx * r * amp) >> 16);
  disp(b, ax, ay, mx, my, depth - 1, w, amp);
  disp(b, mx, my, bx, by, depth - 1, w, amp);
}
static int pickBolt(uint32_t t, int kind) {
  const int b = bk;
  bk = b + 1 == NB ? 0 : b + 1;
  BON[b] = 1;
  BT0[b] = (int32_t)t;
  BKIND[b] = kind;
  BN[b] = 0;
  return b;
}
static void setLP(int b, int k, int x, int y, int s) {
  LPX[b * 4 + k] = x >> 4;
  LPY[b * 4 + k] = y >> 4;
  LPS[b * 4 + k] = s;
}
static void fireBolt(uint32_t t, int kind) {
  const int b = pickBolt(t, kind);
  if (kind == 0) {
    const int sx = (VX + (int)(rnd() % 7u) - 3) * 16;
    const int sy = (101 + (int)(rnd() % 3u)) * 16;
    const int ex = sx + (((int)(rnd() % 13u) - 6) * 16);
    const int ey = sy - ((4 + (int)(rnd() % 8u)) * 16);
    disp(b, sx, sy, ex, ey, 1, 255, 150);
    BPOW[b] = 190 + (int)(rnd() & 63u);
    setLP(b, 0, sx, sy, 255);
    setLP(b, 1, ex, ey, 150);
    setLP(b, 2, sx, sy, 0);
    setLP(b, 3, sx, sy, 0);
    return;
  }
  if (kind == 1) {
    int li = -1;
    for (int tries = 0; tries < 8 && li < 0; tries++) {
      const int j = (int)(rnd() % (uint32_t)NL);
      if (LALIVE[j]) li = j;
    }
    int sx = VX * 16;
    int sy = 70 * 16;
    if (li >= 0) {
      sx = LX[li] >> 4;
      sy = LY[li] >> 4;
    }
    const int ex = sx + (((int)(rnd() % 41u) - 20) * 16);
    const int ey = sy + (((int)(rnd() % 23u) - 11) * 16);
    disp(b, sx, sy, ex, ey, 2, 200, 130);
    const int nb = 1 + (int)(rnd() % 2u);
    for (int q = 0; q < nb; q++) {
      const int j = (int)(rnd() % (uint32_t)BN[b]);
      const int vx = SGX1[b * NSEG + j];
      const int vy = SGY1[b * NSEG + j];
      const int dir = (rnd() & 1u) ? 1 : -1;
      const int bx2 = vx + dir * (4 + (int)(rnd() % 8u)) * 16;
      const int by2 = vy + (((int)(rnd() % 11u) - 5) * 16);
      disp(b, vx, vy, bx2, by2, 1, 130, 140);
    }
    BPOW[b] = 130 + (int)(rnd() % 90u);
    setLP(b, 0, sx, sy, 255);
    setLP(b, 1, (sx + ex) >> 1, (sy + ey) >> 1, 230);
    setLP(b, 2, ex, ey, 200);
    setLP(b, 3, sx, sy, 0);
    return;
  }
  const int sy = 32 + (int)(rnd() % 40u);
  int ax = VX * 256;
  int cnt = 0;
  int sum = 0;
  for (int j = 0; j < NL; j++) {
    if (LALIVE[j] && LY[j] > (sy - 10) * 256 && LY[j] < (sy + 10) * 256) {
      sum += LX[j];
      cnt++;
    }
  }
  if (cnt > 0) ax = sum / cnt;
  const int sx = (ax >> 8) + ((int)(rnd() % 15u) - 7);
  const int dir = (rnd() & 1u) ? 1 : -1;
  int ex = sx + dir * (6 + (int)(rnd() % 22u));
  ex = ex < 2 ? 2 : ex > 61 ? 61 : ex;
  const int ey = (rnd() & 3u) == 0u ? SEA + 1 + (int)(rnd() % 3u) : TOP[ex];
  disp(b, sx * 16, sy * 16, ex * 16, ey * 16, 3, 255, 120);
  const int nb = 1 + (int)(rnd() % 3u);
  for (int q = 0; q < nb; q++) {
    const int j = 1 + (int)(rnd() % 6u);
    const int vx = SGX1[b * NSEG + j];
    const int vy = SGY1[b * NSEG + j];
    const int d2 = (rnd() & 1u) ? 1 : -1;
    int ey2 = vy + (6 + (int)(rnd() % 12u)) * 16;
    ey2 = ey2 > 117 * 16 ? 117 * 16 : ey2;
    const int bx2 = vx + d2 * (5 + (int)(rnd() % 10u)) * 16;
    disp(b, vx, vy, bx2, ey2, 2, 150, 130);
  }
  BPOW[b] = 200 + (int)(rnd() % 56u);
  setLP(b, 0, sx * 16, sy * 16, 255);
  setLP(b, 1, SGX1[b * NSEG + 1], SGY1[b * NSEG + 1], 210);
  setLP(b, 2, SGX1[b * NSEG + 3], SGY1[b * NSEG + 3], 140);
  setLP(b, 3, ex * 16, ey * 16, 60);
}

static void stepBolts(uint32_t t) {
  for (int b = 0; b < NB; b++) {
    if (BON[b] && (int32_t)(t - (uint32_t)BT0[b]) >= DUR[BKIND[b]]) BON[b] = 0;
  }
  const int c = cS;
  if ((int32_t)(t - nextB) >= 0) {
    const int pc = 12 + ((c >> 8) << 1);
    const int kind = ((int)(rnd() & 255u) < pc) ? 2 : 1;
    fireBolt(t, kind);
    const int base = ((5200 >> (c >> 10)) * (1024 - ((c & 1023) >> 1))) >> 10;
    const int sm = 256 + ((SIN[phase(t, 9587u)] * 90) >> 14) + ((SIN[phase(t, 6101u)] * 60) >> 14);
    const int iv = (((base * (128 + (int)(rnd() & 255u))) >> 8) * 256) / sm;
    nextB = t + (uint32_t)iv;
  }
  if ((int32_t)(t - nextV) >= 0) {
    fireBolt(t, 0);
    const int base = ((3000 >> (c >> 10)) * (1024 - ((c & 1023) >> 1))) >> 10;
    const int iv = (base * (128 + (int)(rnd() & 255u))) >> 8;
    nextV = t + (uint32_t)iv;
  }
}

static void step(int ms) {
  tms += (uint32_t)ms;
  const uint32_t t = tms;
  const int a = ms > 256 ? 256 : ms;
  vS += ((tv - vS) * a) >> 10;
  cS += ((tc - cS) * a) >> 10;
  wS += ((tw - wS) * a) >> 10;
  mS += ((tm - mS) * a) >> 10;
  const int u = vS + 1024;
  const int aw = wS < 0 ? -wS : wS;
  const int pulse = ((SIN[phase(t, 3948u)] * 3) >> 2) + ((SIN[phase(t, 2165u)] * 3) >> 2);
  int h = ((40 * 256 + ((u * 60 * 256) >> 11)) * (256 - ((aw * 60) >> 10))) >> 8;
  h = (h * (256 + (pulse >> 9))) >> 8;
  hn = h;
  // two slow swings of the wind, and the vent breathing on a 70 second turn
  dr = ((SIN[phase(t, 683u)] * 5 + SIN[phase(t, 1531u)] * 3) * 60) >> 17;
  vb = 256 + ((SIN[phase(t, 960u)] * 90) >> 14);
  // the wind carries the veil of cloud as it carries the ash
  hxa = (int32_t)((uint32_t)hxa + (uint32_t)(ms * (53 + ((wS + dr) >> 3))));
  hxb = (int32_t)((uint32_t)hxb - (uint32_t)(ms * (37 + ((wS + dr) >> 4))));
  spAcc += ms;
  const int iv = ((590 - ((u * 250) >> 11)) * (320 - (vb >> 2))) >> 8;
  while (spAcc >= spIv) {
    spAcc -= spIv;
    spawn();
    spIv = (iv * (192 + (int)(rnd() & 127u))) >> 8;
  }
  stepLobes(ms);
  stepBolts(t);
}

void setup() {
  if (!HM) HM = (uint8_t*)PFMem::alloc((size_t)NPX);
  if (!LV) LV = (uint8_t*)PFMem::alloc((size_t)NPX);
  if (!CM) CM = (uint8_t*)PFMem::alloc((size_t)NPX);
  if (!MOONM) MOONM = (uint8_t*)PFMem::alloc((size_t)NPX);
  if (!BUF) BUF = (uint8_t*)PFMem::alloc((size_t)NPX * 3);
  if (!BIM) BIM = (uint8_t*)PFMem::alloc((size_t)NPX);
  if (!COV) COV = (uint8_t*)PFMem::alloc((size_t)NPX);
  if (!ACC) ACC = (int16_t*)PFMem::alloc((size_t)NPX * 3 * 2);
  if (!HM || !LV || !CM || !MOONM || !BUF || !BIM || !COV || !ACC) return;
  buildTables();
  if (!tabled) return;
  memset(BIM, 0, NPX);
  memset(COV, 0, NPX);
  memset(ACC, 0, (size_t)NPX * 3 * 2);
  rs = esp_random() | 1u;
  for (int i = 0; i < 8; i++) rnd();
  tms = 30000u + (rnd() & 8191u);
  memset(LALIVE, 0, sizeof(LALIVE));
  memset(BON, 0, sizeof(BON));
  first = true;
  fr = 0;
  tr = 0u;
  hd = 0;
  tv = 0;
  tc = 2048;
  tw = 0;
  tm = 61;
  vS = 0;
  cS = 2048;
  wS = 0;
  mS = 61;
  spAcc = 0;
  spIv = 400;
  nextB = 0u;
  nextV = 0u;
  bk = 0;
  hn = 0;
  dr = 0;
  hxa = 0;
  hxb = 0;
  vb = 256;
  built = true;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &vigorK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &chargeK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &shearK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &magmaK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!built || !HM) return;
  tv = PFMath::ifloor(vigorK * 1024.0f);
  tc = PFMath::ifloor(chargeK * 1024.0f);
  tw = PFMath::ifloor(shearK * 1024.0f);
  tm = PFMath::ifloor(magmaK * 1024.0f);
  const uint32_t us = (uint32_t)(dt * 1000000.0f + 0.5f);
  tr += us;
  uint32_t msu = tr / 1000u;
  if (msu > 250u) msu = 250u;
  tr -= (tr / 1000u) * 1000u;
  const int ms = (int)msu;
  if (first) {
    first = false;
    vS = tv;
    cS = tc;
    wS = tw;
    mS = tm;
    nextB = tms + 2000u;
    nextV = tms + 500u;
    spIv = 200;
    for (int n = 0; n < 340; n++) step(50);
    memset(BON, 0, sizeof(BON));
    nextB = tms + 900u;
  }
  step(ms);
}

static inline int lcol(int v, int c) {
  return v < 128 ? (c * v) >> 7 : c + (((255 - c) * (v - 128)) >> 7);
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!built || !HM) {
    PFCanvas::present();
    return;
  }
  const uint32_t t = tms;
  const int mg = ((mS + 1024) * 255) >> 11;
  const int MCr = 150 + (((255 - 150) * mg) >> 8);
  const int MCg = 60 + (((110 - 60) * mg) >> 8);
  const int MCb = 90 + (((18 - 90) * mg) >> 8);
  const int FCr = 255 - ((135 * mg) >> 8);
  const int FCg = 150 + ((30 * mg) >> 8);
  const int FCb = 235 + ((20 * mg) >> 8);
  const int AMr = 6 + ((3 * mg) >> 8);
  const int AMg = 6 - ((mg * 2) >> 8);
  const int AMb = 11 - ((6 * mg) >> 8);
  int fg = 0;
  for (int b = 0; b < NB; b++) {
    BI[b] = 0;
    if (!BON[b]) continue;
    const int k = BKIND[b];
    const int e = envAt(k, (int32_t)(t - (uint32_t)BT0[b]));
    const int inten = (e * BPOW[b]) >> 8;
    BI[b] = inten;
    fg += (inten * (k == 2 ? 120 : k == 1 ? 36 : 10)) >> 8;
  }
  fg = fg > 255 ? 255 : fg;
  const int haloK = (mg * 190 * vb) >> 16;
  const int hsR = (MCr * haloK) >> 8;
  const int hsG = (MCg * haloK) >> 8;
  const int hsB = (MCb * haloK) >> 8;
  const int hlR = (MCr * haloK) >> 10;
  const int hlG = (MCg * haloK) >> 10;
  const int hlB = (MCb * haloK) >> 10;
  const int flr = (fg * FCr) >> 8;
  const int flg = (fg * FCg) >> 8;
  const int flb = (fg * FCb) >> 8;
  const int sh = (int)(t >> 6);
  // the veil of thin cloud thickens and thins over a minute or two, and lightning inside it lights it
  const int sk = 256 + ((SIN[phase(t, 1213u)] * 70 + SIN[phase(t, 479u)] * 45) >> 14);
  const int hzk = ((256 + fg) * sk) >> 8;
  const int ox1 = (hxa >> 16) & 63;
  const int oy1 = ((int32_t)(t * 11u) >> 16) & 63;
  const int ox2 = (hxb >> 16) & 63;
  const int oy2 = ((int32_t)(t * 17u) >> 16) & 63;
  const int hzR = 28 + ((28 * mg) >> 8);
  const int hzG = 32 + ((4 * mg) >> 8);
  const int hzB = 52 - ((20 * mg) >> 8);
  const int amp = (cS * 60) >> 12;
  // a quarter of the LEDs are painted anew each frame, one in four of a 2 by 2 lattice
  // whose odd rows lean by one; the rest keep what they had. The first frame paints all four.
  const int passes = fr == 0 ? 4 : 1;
  for (int pass = 0; pass < passes; pass++) {
    const int ph = passes == 4 ? pass : fr & 3;
    const int ry = ph >> 1;
    const int cp = ph & 1;
    for (int y = ry; y < H; y += 2) UNC[y] = 0xFFFFFFFFu;
    // the billows, nearest first: a pixel that is nearly covered is left alone
    for (int j = NL - 1; j >= 0; j--) {
      const int i = (hd + j) % NL;
      if (!LALIVE[i]) continue;
      const int lr = LR[i];
      const int age = LAGE[i];
      const int cx = LX[i] >> 8;
      const int cy = LY[i] >> 8;
      const int dxv = cx < VX ? VX - cx : cx - VX;
      const int dyv = cy < VY ? VY - cy : cy - VY;
      const int dv = dxv > dyv ? dxv + (dyv >> 1) : dyv + (dxv >> 1);
      const int hi = age >> 6;
      const int dvs = (dv * (352 - mg)) >> 8;
      int fm = (HEAT[hi > 255 ? 255 : hi] * 128 + MAGF[dvs > 127 ? 127 : dvs] * 128) >> 8;
      const int mb = (mg * 2 * vb) >> 8;
      fm = (fm * mb) >> 8;
      fm = (fm * (200 + (LSEED[i] & 63))) >> 8;
      const int hv = HEAT[hi > 255 ? 255 : hi];
      const int hot = (((hv * hv) >> 8) * mb) >> 8;
      int ff = 0;
      for (int b = 0; b < NB; b++) {
        const int bi = BI[b];
        if (bi == 0) continue;
        int sum = 0;
        for (int k = 0; k < 4; k++) {
          const int s = LPS[b * 4 + k];
          if (s == 0) continue;
          const int dx = cx - LPX[b * 4 + k];
          const int dy = cy - LPY[b * 4 + k];
          const int q = (dx * dx + dy * dy) >> 6;
          sum += (s * FALL[q > 63 ? 63 : q]) >> 8;
        }
        ff += (sum * bi) >> 8;
      }
      const int s0 = (int)(hashv(i, (int)(t >> 7), 41) & 255u);
      const int s1 = (int)(hashv(i, (int)(t >> 7) + 1, 41) & 255u);
      const int sn = s0 + (((s1 - s0) * ((int)(t & 127u) * 2)) >> 8);
      const int sp = sn > 128 ? (sn - 128) * 2 : 0;
      ff += (sp * amp) >> 8;
      ff = ff > 255 ? 255 : ff;
      int la = 235;
      const int left = LMODE[i] == 1 ? LLIFE[i] - age : 99999;
      if (left < 3000) la = (235 * left) / 3000;
      const int mw = hot >= 256 ? 0 : 256 - hot;
      const int hoR = (hot * MCr) >> 8;
      const int hoG = (hot * MCg) >> 8;
      const int hoB = (hot * MCb) >> 8;
      const int fmR = (fm * MCr) >> 8;
      const int fmG = (fm * MCg) >> 8;
      const int fmB = (fm * MCb) >> 8;
      const int ffR = (ff * FCr) >> 8;
      const int ffG = (ff * FCg) >> 8;
      const int ffB = (ff * FCb) >> 8;
      const int rl = lr < 512 ? 512 : lr;
      const int KQ = 4194304 / rl;
      int fl = 256 + ((rl - 2600) >> 4);
      fl = fl < 256 ? 256 : fl > 430 ? 430 : fl;
      const int KV = (KQ * fl) >> 8;
      const int rpx = (rl >> 8) + 2;
      const int rpy = (((rl * 256) / fl) >> 8) + 2;
      const int ya = cy - rpy > 0 ? cy - rpy : 0;
      const int yb = cy + rpy < H - 1 ? cy + rpy : H - 1;
      const int xa = cx - rpx > 0 ? cx - rpx : 0;
      const int xb = cx + rpx < W - 1 ? cx + rpx : W - 1;
      const int ox = LOX[i];
      const int oy = LOY[i];
      for (int y = ya + ((ry - ya) & 1); y <= yb; y += 2) {
        const int vq = ((y * 256 + 128 - LY[i]) * KV) >> 16;
        const int rem = 5600 - vq * vq;
        if (rem < 0) continue;
        const int dxq = (((SQT[rem] + 2) * rl) >> 6) + 256;
        const int xlo = xa > ((LX[i] - dxq - 128) >> 8) ? xa : ((LX[i] - dxq - 128) >> 8);
        const int xhi = xb < ((LX[i] + dxq - 128) >> 8) ? xb : ((LX[i] + dxq - 128) >> 8);
        const int par = (cp - (y >> 1)) & 1;
        const int jlo = (xlo - par + 1) >> 1;
        const int cnt = ((xhi - par) >> 1) - jlo + 1;
        if (cnt <= 0) continue;
        uint32_t m = (cnt >= 32 ? 0xFFFFFFFFu : ((1u << cnt) - 1u)) << jlo;
        m &= UNC[y];
        if (m == 0u) continue;
        const int gy = (((vq >> 2) + oy) & 31) << 5;
        const int row = y * W;
        while (m != 0u) {
          const int jb = __builtin_ctz(m);
          m &= m - 1u;
          const int x = (jb << 1) + par;
          const int cv = COV[row + x];
          const int uq = ((x * 256 + 128 - LX[i]) * KQ) >> 16;
          const int r2 = uq * uq + vq * vq;
          if (r2 > 5600) continue;
          const int g = GR[(((uq >> 2) + ox) & 31) | gy];
          const int g2 = GR[(((uq >> 1) + oy) & 31) | ((((vq >> 1) + ox) & 31) << 5)];
          int q = r2 + ((g - 128) * 9) + ((g2 - 128) * 6);
          if (q >= 4096) continue;
          if (q < 0) q = 0;
          const int ri = q >> 6;
          const int a = (AT[ri] * la) >> 8;
          if (a == 0) continue;
          const int nz = NZT[ri];
          int lb = cl255(((vq * 840) >> 8) + ((nz * 146) >> 8));
          lb = (lb * lb) >> 8;
          int mo = cl255((((-141 * uq) - (141 * vq)) >> 6) + ((nz * 159) >> 8));
          mo = (mo * mo) >> 8;
          const int tgv = TG[ri];
          const int gm = 70 + ((g * 186) >> 8);
          const int lbm = (lb * gm) >> 8;
          const int tgm = (tgv * gm) >> 8;
          const int mom = (((mo * (150 + (g >> 1))) >> 8) * mw) >> 8;
          const int cr = cl255(AMr + ((lbm * fmR) >> 8) + ((tgm * (ffR + hoR)) >> 8) + ((mom * 120) >> 8));
          const int cg = cl255(AMg + ((lbm * fmG) >> 8) + ((tgm * (ffG + hoG)) >> 8) + ((mom * 140) >> 8));
          const int cb = cl255(AMb + ((lbm * fmB) >> 8) + ((tgm * (ffB + hoB)) >> 8) + ((mom * 190) >> 8));
          const int w = (a * (256 - cv)) >> 8;
          const int k = (row + x) * 3;
          ACC[k] += (int16_t)((cr * w) >> 8);
          ACC[k + 1] += (int16_t)((cg * w) >> 8);
          ACC[k + 2] += (int16_t)((cb * w) >> 8);
          const int nc = cv + w;
          COV[row + x] = (uint8_t)nc;
          if (nc >= 228) UNC[y] &= ~(1u << jb);
        }
      }
    }
    for (int s = 0; s < NST; s++) {
      const int i = STY[s] * W + STX[s];
      if (STY[s] >= TOP[STX[s]] || (((STY[s] & 1) << 1) | ((STX[s] + (STY[s] >> 1)) & 1)) != ph) continue;
      const int* c = STCOL[STC[s]];
      const int tw2 = 200 + ((SIN[(phase(t, (uint32_t)(1561 + s * 211)) + s * 37) & 1023] * 55) >> 14);
      const int bb = (STB[s] * tw2) >> 8;
      const int wv = 256 - COV[i];
      ACC[i * 3] += (int16_t)((((c[0] * bb) >> 8) * wv) >> 8);
      ACC[i * 3 + 1] += (int16_t)((((c[1] * bb) >> 8) * wv) >> 8);
      ACC[i * 3 + 2] += (int16_t)((((c[2] * bb) >> 8) * wv) >> 8);
    }
    for (int y = ry; y < H; y += 2) {
      const int hy1 = ((y + oy1) & 63) << 6;
      const int hy2 = ((((y * 3) >> 1) + oy2) & 63) << 6;
      const int hk = (hzk * HENV[y]) >> 8;
      const int sr = SKYR[y] + ((flr * (y + 30)) >> 9);
      const int sg = SKYG[y] + ((flg * (y + 30)) >> 9);
      const int sb = SKYB[y] + ((flb * (y + 30)) >> 9);
      for (int x = (cp - (y >> 1)) & 1; x < W; x += 2) {
        const int i = y * W + x;
        const int k = i * 3;
        const int hm = HM[i];
        int r, g, b;
        if (y < TOP[x]) {
          const int mn = MOONM[i];
          int hz = ((HZT[hy1 | ((x + ox1) & 63)] + HZT[hy2 | ((((x * 3) >> 1) + ox2) & 63)]) >> 1) - 100;
          hz = ((hz & ~(hz >> 31)) * 5 * hk) >> 8;
          r = sr + ((hm * hsR) >> 8) + ((mn * 215) >> 8) + ((hz * hzR) >> 8);
          g = sg + ((hm * hsG) >> 8) + ((mn * 225) >> 8) + ((hz * hzG) >> 8);
          b = sb + ((hm * hsB) >> 8) + ((mn * 250) >> 8) + ((hz * hzB) >> 8);
        } else if (y < SEA) {
          const int lv = LV[i];
          const int cm = CM[i];
          r = 5 + ((hm * hlR) >> 8) + (flr >> 2) + ((cm * 36) >> 8);
          g = 4 + ((hm * hlG) >> 8) + (flg >> 2) + ((cm * 42) >> 8);
          b = 6 + ((hm * hlB) >> 8) + (flb >> 2) + ((cm * 64) >> 8);
          if (lv != 0) {
            const int fl = (lv * (170 + (int)(hashv(i, sh >> 2, 3) & 85u)) * mg) >> 16;
            r += (fl * 255) >> 8;
            g += (fl * 90) >> 8;
            b += (fl * 14) >> 8;
          }
        } else {
          const int ax = x < VX ? VX - x : x - VX;
          const int rp = (int)(hashv(y, (x + (sh >> 1)) >> 1, 9) & 255u);
          const int rf = (((RF[ax > 31 ? 31 : ax] * (110 + rp) * mg) >> 16) * vb) >> 8;
          r = 2 + ((rf * MCr) >> 8) + (flr >> 3);
          g = 4 + ((rf * MCg) >> 8) + (flg >> 3);
          b = 11 + ((rf * MCb) >> 8) + (flb >> 3);
        }
        const int wv = 256 - COV[i];
        r = ACC[k] + ((r * wv) >> 8);
        g = ACC[k + 1] + ((g * wv) >> 8);
        b = ACC[k + 2] + ((b * wv) >> 8);
        BUF[k] = (uint8_t)(r > 255 ? 255 : r);
        BUF[k + 1] = (uint8_t)(g > 255 ? 255 : g);
        BUF[k + 2] = (uint8_t)(b > 255 ? 255 : b);
        ACC[k] = 0;
        ACC[k + 1] = 0;
        ACC[k + 2] = 0;
        COV[i] = 0;
      }
    }
    // the crater
    {
      const int vg = ((((70 + ((mg * 185) >> 8)) * (200 + (int)(hashv((int)(t >> 5), 3, 5) & 55u))) >> 8) * vb) >> 8;
      for (int dy = -9; dy <= 9; dy++) {
        const int y = VY + 1 + dy;
        for (int dx = -12; dx <= 12; dx++) {
          const int x = VX + dx;
          const int q = (dx * dx * 3 + dy * dy * 4) >> 2;
          if (q > 63) continue;
          if ((((y & 1) << 1) | ((x + (y >> 1)) & 1)) != ph) continue;
          const int v = (VGT[q] * vg) >> 8;
          const int k = (y * W + x) * 3;
          const int cr = BUF[k] + ((v * (MCr + 40 > 255 ? 255 : MCr + 40)) >> 8);
          const int cg = BUF[k + 1] + ((v * MCg) >> 8);
          const int cb = BUF[k + 2] + ((v * MCb) >> 8);
          BUF[k] = (uint8_t)(cr > 255 ? 255 : cr);
          BUF[k + 1] = (uint8_t)(cg > 255 ? 255 : cg);
          BUF[k + 2] = (uint8_t)(cb > 255 ? 255 : cb);
        }
      }
    }
  }
  // the bolts
  int y0 = H;
  int y1 = -1;
  for (int b = 0; b < NB; b++) {
    const int bi = BI[b];
    if (bi == 0) continue;
    for (int n = 0; n < BN[b]; n++) {
      const int k = b * NSEG + n;
      const int ax = SGX0[k];
      const int ay = SGY0[k];
      const int bx = SGX1[k];
      const int by = SGY1[k];
      const int w = (SGW[k] * bi) >> 8;
      if (w == 0) continue;
      const int ex = bx - ax;
      const int ey = by - ay;
      const int len = isqrt(ex * ex + ey * ey);
      const int ux = len > 0 ? (ex * 256) / len : 0;
      const int uy = len > 0 ? (ey * 256) / len : 0;
      const int xa = ((ax < bx ? ax : bx) >> 4) - 3 > 0 ? ((ax < bx ? ax : bx) >> 4) - 3 : 0;
      const int xb = ((ax > bx ? ax : bx) >> 4) + 3 < W - 1 ? ((ax > bx ? ax : bx) >> 4) + 3 : W - 1;
      const int ya = ((ay < by ? ay : by) >> 4) - 3 > 0 ? ((ay < by ? ay : by) >> 4) - 3 : 0;
      const int yb = ((ay > by ? ay : by) >> 4) + 3 < H - 1 ? ((ay > by ? ay : by) >> 4) + 3 : H - 1;
      if (ya < y0) y0 = ya;
      if (yb > y1) y1 = yb;
      for (int y = ya; y <= yb; y++) {
        const int py = y * 16 + 8;
        for (int x = xa; x <= xb; x++) {
          const int px = x * 16 + 8;
          const int rx = px - ax;
          const int ry = py - ay;
          const int s = (rx * ux + ry * uy) >> 8;
          int d2;
          if (s < 0) {
            d2 = rx * rx + ry * ry;
          } else if (s > len) {
            d2 = (px - bx) * (px - bx) + (py - by) * (py - by);
          } else {
            const int p = (rx * uy - ry * ux) >> 8;
            d2 = p * p;
          }
          const int q = d2 >> 5;
          if (q >= 128) continue;
          const int v = (BT[q] * w) >> 8;
          const int i = y * W + x;
          if (v > BIM[i]) BIM[i] = (uint8_t)v;
        }
      }
    }
  }
  for (int y = 0; y < H; y++) {
    if (y >= y0 && y <= y1) {
      for (int x = 0; x < W; x++) {
        const int i = y * W + x;
        const int k = i * 3;
        int r = BUF[k];
        int g = BUF[k + 1];
        int b = BUF[k + 2];
        const int v = BIM[i];
        if (v != 0) {
          BIM[i] = 0;
          r += lcol(v, FCr);
          g += lcol(v, FCg);
          b += lcol(v, FCb);
          r = r > 255 ? 255 : r;
          g = g > 255 ? 255 : g;
          b = b > 255 ? 255 : b;
        }
        PFCanvas::setPixel(x, y, (uint8_t)r, (uint8_t)g, (uint8_t)b);
      }
    } else {
      for (int x = 0; x < W; x++) {
        const int k = (y * W + x) * 3;
        PFCanvas::setPixel(x, y, BUF[k], BUF[k + 1], BUF[k + 2]);
      }
    }
  }
  fr++;
  PFCanvas::present();
}
}  // namespace DirtyThunder
