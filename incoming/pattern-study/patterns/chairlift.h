// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Chairlift
// Author:  patternflow-lab
// Lineage: original, pattern round 347; the detachable grip chairlift (grips that let go of the rope in the station and take it again after it, from memory)
// Twin:    incoming/pattern-study/patterns/chairlift.js (the JavaScript is the source of truth)
//
// The device's copy of Chairlift, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything after setup() is integer arithmetic on tables setup() builds
// (a 1024-step sine, the weight of one soft dab by distance, the light of a lamp
// by distance and its colour on air and on snow). The night is baked once into a
// 24 KB frame from PFMem; a frame copies it, lays the lamplight into an 8 KB
// layer, tints the lit LEDs, then draws about 180 rope dabs, a few dozen dabs a
// tower, up to 24 chairs of a few rectangles each and a few dozen dabs of stars,
// glints, snow and plumes into a second 24 KB frame and copies that out. A model tick
// (1/60 s, two a frame at the Lab's 30 fps) moves each chair along the loop
// table with a few multiplies and one swing update, and spends one random draw
// each time a chair reaches a tower, a grip or a station. The first update runs
// the model forty seconds ahead. No libm call runs after setup(), nothing is
// allocated after it, and the statics come to about 14 KB. The clocks are 32-bit
// integers that wrap by themselves.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace Chairlift {
const char* NAME = "Chairlift";
const char* const KNOB_LABELS[4] = {"Seats", "Towers", "Gale", "Gap"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64, H = 128;
constexpr int NCH = 24;
constexpr int NSM = 256;
constexpr int TICK_US = 16666;
constexpr int PRE_TICKS = 2400;
constexpr int VLB = 72;
constexpr int FST = 96;
constexpr int PRE = 2, POST = 2, RD = 9, RU = 11;
constexpr int HG = 3;
constexpr int MAXS = 6 * 65536 + 32768;
constexpr int KS = 20, CS = 64, GA = 2;
constexpr int SAGK = 26;
constexpr int MS = 10, MA = 12;
constexpr int A0X = 7 * 256, A0Y = 105 * 256, A1X = 45 * 256, A1Y = 39 * 256;
constexpr int WH = 8 * 256;
constexpr int RB = WH >> 1;

// knobs, opening where the Lab opens them
float seatsK = 2.0f;
float towersK = 2.0f;
float galeK = 0.0f;
float gapK = 0.06f;

int16_t SIN[1024];
uint16_t KT[448];
uint8_t KG[100];
uint8_t LA[256 * 3];
uint8_t LS[256 * 3];
int16_t G[W];
uint8_t* bg = nullptr;  // the night, baked, from PFMem
uint8_t* fb = nullptr;  // the frame being built, from PFMem
uint8_t* lt = nullptr;  // the lamplight, from PFMem

static const int16_t PROF[16] = {-512, 256, -768, 0, 512, -1024, 256, -256, 0, 512, -768, 256, -512, 512, 0, -256};
static const int8_t JIT[16] = {4, -6, 8, -3, 0, 7, -8, 3, -5, 6, -2, 9, -7, 2, -4, 5};

bool ready = false;
int acc = 0, T = 0, ns = 0, lpq = 0, lap = 0, seats = 0, wch = 0, ntar = 0, galeq = 0, gapq = 0, htk = 0, tg = 0, adj = 0;
int32_t px[NSM], py[NSM];
int16_t txs[NSM];
uint8_t bmp[NSM], spn[NSM], evt[NSM], zn[NSM];
uint16_t fsp[NSM];
int32_t tvx[8], tvy[8];
int cux = 0, cuy = 0, clx = 0, cly = 0, ox = 0, oy = 0;
int n = 0;
uint8_t on[NCH], fade[NCH], al[NCH], mask[NCH];
int8_t ahead[NCH];
int32_t q[NCH], sw[NCH], sv[NCH], mu[NCH], vxp[NCH], cxs[NCH], cys[NCH];
uint32_t c1 = 0x2545f491u, c2 = 0x4f1bbcdcu, c3 = 0x1b873593u, c4 = 0x6a09e667u, c5 = 0x3c6ef372u, c6 = 0x510e527fu, c7 = 0x1f83d9abu, c8 = 0x9b05688cu;
int rp = 0, rq = 0, vl = VLB, wg = 0;
int32_t wx[16];
int32_t dX[200], dY[200], dc[201];
uint8_t dB[200], dS[200], dZ[200];
int nd = 0;
int32_t swa[16];

// ---- helpers -------------------------------------------------------------------

static inline int clampi(int v, int a, int b) { return v < a ? a : (v > b ? b : v); }

static int isqrt(int v0) {
  int v = v0, r = 0, b = 1 << 30;
  while (b > v) b >>= 2;
  while (b) {
    if (v >= r + b) {
      v -= r + b;
      r = (r >> 1) + b;
    } else {
      r >>= 1;
    }
    b >>= 2;
  }
  return r;
}

static inline uint32_t hash32(uint32_t x) {
  x = (x ^ (x >> 16)) * 0x7feb352du;
  x = (x ^ (x >> 15)) * 0x846ca68bu;
  return x ^ (x >> 16);
}

static inline void addp(int x, int y, int b, int sp, int z) {
  dX[nd] = x;
  dY[nd] = y;
  dB[nd] = (uint8_t)b;
  dS[nd] = (uint8_t)sp;
  dZ[nd] = (uint8_t)z;
  nd++;
}

void setup() {
  for (int i = 0; i < 1024; i++)
    SIN[i] = (int16_t)PFMath::ifloor(sinf((float)i * (TWO_PI / 1024.0f)) * 16384.0f + 0.5f);
  for (int d = 0; d < 448; d++) {
    const int t = ((448 - d) * 256) / 448;
    KT[d] = (uint16_t)((t * t * (768 - 2 * t)) >> 16);
  }
  for (int i = 0; i < 100; i++) {
    const int rq2 = isqrt(i * 256);
    const int u = clampi(((152 - rq2) * 256) / 152, 0, 256);
    KG[i] = (uint8_t)(((u * u) >> 8) > 255 ? 255 : (u * u) >> 8);
  }
  for (int i = 0; i < 256; i++) {
    LA[i * 3] = (uint8_t)((i * 244) >> 8);
    LA[i * 3 + 1] = (uint8_t)((i * 204) >> 8);
    LA[i * 3 + 2] = (uint8_t)((i * 150) >> 8);
    LS[i * 3] = (uint8_t)((i * 110) >> 8);
    LS[i * 3 + 1] = (uint8_t)((i * 140) >> 8);
    LS[i * 3 + 2] = (uint8_t)((i * 190) >> 8);
  }
  {
    static const int X[11] = {0, 8, 14, 20, 28, 36, 44, 49, 53, 58, 63};
    static const int Y[11] = {126, 125, 124, 118, 104, 90, 72, 61, 55, 54, 53};
    for (int x = 0; x < W; x++) {
      int s = 0;
      while (s < 11 - 2 && x > X[s + 1]) s++;
      G[x] = (int16_t)(Y[s] + (((Y[s + 1] - Y[s]) * (x - X[s])) / (X[s + 1] - X[s])));
    }
  }
  if (!bg) bg = (uint8_t*)PFMem::alloc(W * H * 3);
  if (!fb) fb = (uint8_t*)PFMem::alloc(W * H * 3);
  if (!lt) lt = (uint8_t*)PFMem::alloc(W * H);
  ready = false;
  acc = 0;
  T = 0;
  ns = 0;
  adj = 0;
  rp = 0;
  rq = 0;
  for (int k = 0; k < 16; k++) wx[k] = 0;
}

// ---- the loop ------------------------------------------------------------------

static void zone(int a0, int na, int ev) {
  const int start = (a0 - PRE - RD + ns * 2) % ns, Z = RD + PRE + na + POST + RU;
  for (int r = 0; r < Z; r++) {
    const int j = (start + r) % ns;
    int f;
    if (r < RD) {
      const int t = (r * 256) / RD;
      f = 256 - (((256 - FST) * ((t * t * (768 - 2 * t)) >> 16)) >> 8);
    } else if (r < RD + PRE + na + POST) {
      f = FST;
    } else {
      const int t = ((r - RD - PRE - na - POST) * 256) / RU;
      f = FST + (((256 - FST) * ((t * t * (768 - 2 * t)) >> 16)) >> 8);
    }
    fsp[j] = (uint16_t)f;
  }
  evt[start] = 2;
  evt[(a0 + (na >> 1)) % ns] = (uint8_t)ev;
  evt[(start + Z) % ns] = 3;
}

// The rope's path as a table of samples a LED apart: up the line, round the upper bullwheel, down the other line, round
// the lower one.
static void build(int Tn) {
  T = Tn;
  const int cx = A1X - A0X, cy = A1Y - A0Y;
  const int Lc = isqrt(cx * cx + cy * cy);
  const int dxq = (cx * 16384) / Lc, dyq = (cy * 16384) / Lc;
  const int nxq = -dyq, nyq = dxq;
  ox = (nxq * WH) >> 14;
  oy = (nyq * WH) >> 14;
  cux = A1X + ((nxq * RB) >> 14);
  cuy = A1Y + ((nyq * RB) >> 14);
  clx = A0X + ((nxq * RB) >> 14);
  cly = A0Y + ((nyq * RB) >> 14);
  int vx[8], vy[8];
  vx[0] = A0X; vy[0] = A0Y; vx[T + 1] = A1X; vy[T + 1] = A1Y;
  for (int k = 1; k <= T; k++) {
    const int u = ((k * 256) / (T + 1)) + JIT[(T * 5 + k) & 15];
    const int dev = PROF[(T * 3 + k) & 15];
    vx[k] = A0X + ((cx * u) >> 8) + ((nxq * dev) >> 14);
    vy[k] = A0Y + ((cy * u) >> 8) + ((nyq * dev) >> 14);
    tvx[k] = vx[k];
    tvy[k] = vy[k];
  }
  nd = 0;
  for (int j = 0; j <= T; j++) {
    const int x0 = vx[j], y0 = vy[j], ex = vx[j + 1] - x0, ey = vy[j + 1] - y0;
    const int sag = (isqrt(ex * ex + ey * ey) * SAGK) >> 8;
    for (int m = 0; m < MS; m++) {
      const int t8 = (m * 256) / MS, par = (t8 * (256 - t8)) >> 6;
      addp(x0 + ((ex * t8) >> 8), y0 + ((ey * t8) >> 8) + ((sag * par) >> 8), par > 255 ? 255 : par, j, 0);
    }
  }
  addp(A1X, A1Y, 0, 0, 1);
  const int nu = nd;
  for (int m = 1; m < MA; m++) {
    const int idx = (m * 512) / MA, cs = SIN[(idx + 256) & 1023], sn = SIN[idx];
    const int ux = (-nxq * cs + dxq * sn) >> 14, uy = (-nyq * cs + dyq * sn) >> 14;
    addp(cux + ((RB * ux) >> 14), cuy + ((RB * uy) >> 14), 0, 15, 1);
  }
  const int dn0 = nd;
  for (int i = nu - 1; i >= 0; i--) addp(dX[i] + ox, dY[i] + oy, dB[i], i == nu - 1 ? 15 : dS[i] + 8, i == 0 ? 3 : 2);
  for (int m = 1; m < MA; m++) {
    const int idx = (m * 512) / MA, cs = SIN[(idx + 256) & 1023], sn = SIN[idx];
    const int ux = (nxq * cs - dxq * sn) >> 14, uy = (nyq * cs - dyq * sn) >> 14;
    addp(clx + ((RB * ux) >> 14), cly + ((RB * uy) >> 14), 0, 15, 3);
  }
  dc[0] = 0;
  for (int i = 0; i < nd; i++) {
    const int k = i + 1 == nd ? 0 : i + 1;
    const int ex = dX[k] - dX[i], ey = dY[k] - dY[i];
    dc[i + 1] = dc[i] + isqrt(ex * ex + ey * ey);
  }
  const int lp = dc[nd];
  ns = clampi((lp + 128) >> 8, 8, NSM - 1);
  lpq = ns * 256;
  int seg = 0;
  for (int j = 0; j < ns; j++) {
    const int s = (j * lp) / ns;
    while (seg < nd - 1 && dc[seg + 1] <= s) seg++;
    const int k = seg + 1 == nd ? 0 : seg + 1;
    const int sl = dc[seg + 1] - dc[seg], d = s - dc[seg];
    px[j] = dX[seg] + (sl ? (d * (dX[k] - dX[seg])) / sl : 0);
    py[j] = dY[seg] + (sl ? (d * (dY[k] - dY[seg])) / sl : 0);
    bmp[j] = (uint8_t)(dB[seg] + (sl ? (d * (dB[k] - dB[seg])) / sl : 0));
    spn[j] = dS[seg];
    zn[j] = dZ[seg];
    evt[j] = 0;
  }
  for (int j = 0; j < ns; j++) txs[j] = (int16_t)((px[j + 1 == ns ? 0 : j + 1] - px[j == 0 ? ns - 1 : j - 1]) >> 1);
  // a tower's sheave train jolts a chair on each rope
  for (int k = 1; k <= T; k++) {
    const int iu = ((dc[k * MS] * ns) + (lp >> 1)) / lp;
    const int id = ((dc[dn0 + (nu - 1 - k * MS)] * ns) + (lp >> 1)) / lp;
    evt[iu % ns] = 1;
    evt[id % ns] = 1;
  }
  int a0u = -1, nau = 0, a0l = -1, nal = 0;
  for (int j = 0; j < ns; j++) {
    if (zn[j] == 1) {
      if (a0u < 0) a0u = j;
      nau++;
    }
    if (zn[j] == 3) {
      if (a0l < 0) a0l = j;
      nal++;
    }
  }
  for (int j = 0; j < ns; j++) fsp[j] = 256;
  zone(a0u, nau, 5);
  zone(a0l, nal, 4);
  int lp2 = 0;
  for (int j = 0; j < ns; j++) lp2 += 1048576 / (VLB * (int)fsp[j]);
  lap = lp2 >> 4;
}

// ---- the chairs ----------------------------------------------------------------

static void plan() {
  const int w = wch;
  const int hmin = ((((w * 256 + 640) * 256) / (VLB * FST)) * 282) >> 8;
  const int h = (hmin * (256 + ((gapq * 600) >> 8))) >> 8;
  htk = h;
  tg = h * VLB;
  ntar = clampi(lap / h, 2, NCH - 2);
}

static void place() {
  n = ntar;
  for (int i = 0; i < NCH; i++) {
    on[i] = 0;
    fade[i] = 0;
    al[i] = 255;
  }
  for (int i = 0; i < ntar; i++) {
    on[i] = 1;
    ahead[i] = (int8_t)(i + 1 == ntar ? 0 : i + 1);
    q[i] = ((i * lpq) / ntar) + (int)((esp_random() >> 24) << 2);
    if (q[i] >= lpq) q[i] -= lpq;
    sw[i] = 0;
    sv[i] = 0;
    mu[i] = 256;
    vxp[i] = 0;
    mask[i] = 0;
  }
}

static int seatMask(uint32_t r) {
  int mk = 0;
  for (int k = 0; k < seats; k++)
    if (((r >> (k * 4)) & 15u) < 12u) mk |= 1 << k;
  return mk;
}

static void tick() {
  c1 += (uint32_t)TICK_US * 472u;
  c2 += (uint32_t)TICK_US * 682u;
  c3 += (uint32_t)TICK_US * 367u;
  c4 += (uint32_t)TICK_US * 810u;
  c5 += (uint32_t)TICK_US * 544u;
  c6 += (uint32_t)TICK_US * 914u;
  c7 += (uint32_t)TICK_US * 2527u;
  c8 += (uint32_t)TICK_US * 1385u;
  const int VL = VLB + ((SIN[c1 >> 22] * 6) >> 14) + ((SIN[c2 >> 22] * 4) >> 14);
  vl = VL;
  rp = (rp + VL) & 0xfffff;
  rq = (rq + VL) & 0xfffff;
  const int ge = 28 + ((galeq * 228) >> 8);
  const int g3 = (int)(c3 >> 22), g4 = (int)(c4 >> 22);
  wg = (SIN[g3] * 10 + SIN[g4] * 6) >> 4;
  const int wv = ((wg + 2000 > 0 ? wg + 2000 : 0) * ge) >> 14;
  for (int k = 0; k < 16; k++) wx[k] = (wx[k] + ((wv * (150 + (int)((hash32((uint32_t)(k + 77)) >> 24) & 127u))) >> 8)) % (88 * 256);

  const int gmin = (wch + 2) * 256;
  for (int i = 0; i < NCH; i++) {
    if (!on[i]) continue;
    int qi = q[i];
    const int j = qi >> 8, fr = qi & 255, j2 = j + 1 == ns ? 0 : j + 1;
    const int f0 = fsp[j], fq = f0 + (((fsp[j2] - f0) * fr) >> 8);
    const int mm = 256 + (((256 - fq) * (mu[i] - 256)) >> 8);
    int dq = (((VL * fq) >> 8) * mm) >> 8;
    const int a = ahead[i];
    int gap = q[a] - qi;
    if (gap <= 0) gap += lpq;
    const int room = (gap - gmin) >> 2;
    if (dq > room) dq = room < 0 ? 0 : room;
    qi += dq;
    if (qi >= lpq) qi -= lpq;
    q[i] = qi;
    const int jn = qi >> 8;
    const int vxn = (dq * txs[jn]) >> 8;
    const int ax = vxn - vxp[i];
    vxp[i] = vxn;
    int s = sw[i], v = sv[i];
    const int t = ((((SIN[(g3 + (qi >> 6)) & 1023] * 10 + SIN[(g4 + (qi >> 5) * 3) & 1023] * 6) >> 4) + 3000) * ge) >> 8;
    v += ((t * 1400) >> 14) - ((s * KS) >> 12) - ((v * CS) >> 12) - ax * GA * 256;
    if (jn != j) {
      const int e = evt[jn];
      if (e) {
        const uint32_t r = esp_random();
        const int sg = (r & 1u) ? 1 : -1;
        if (e == 1) {
          v += sg * (3000 + (int)((r >> 1) & 2047u));
        } else if (e == 2) {
          const int tgap = gap - tg;
          int mv = 256 + ((tgap * 128) / (tg > 0 ? tg : 1));
          mv += (int)((r >> 8) & 63u) - 32;
          mu[i] = clampi(mv, 170, 340);
          v += sg * (3400 + (int)((r >> 1) & 1023u) * 2);
        } else if (e == 3) {
          v += sg * (5000 + (int)((r >> 1) & 2047u) * 2);
        } else if (e == 4) {
          mask[i] = (uint8_t)seatMask(r);
        } else if (e == 5) {
          mask[i] = 0;
        }
      }
    }
    s += v;
    if (s > MAXS) {
      s = MAXS;
      if (v > 0) v = 0;
    } else if (s < -MAXS) {
      s = -MAXS;
      if (v < 0) v = 0;
    }
    sw[i] = s;
    sv[i] = v;
    if (fade[i] == 1) {
      al[i] = (uint8_t)(al[i] + 8 > 255 ? 255 : al[i] + 8);
      if (al[i] == 255) fade[i] = 0;
    } else if (fade[i] == 2) {
      if (al[i] <= 8) {
        on[i] = 0;
        fade[i] = 0;
        for (int p = 0; p < NCH; p++)
          if (on[p] && ahead[p] == i) ahead[p] = ahead[i];
        n--;
      } else {
        al[i] = (uint8_t)(al[i] - 8);
      }
    }
  }
  // chairs come on and go off as the knobs ask, one every half second
  if (++adj >= 30) {
    adj = 0;
    int live = 0;
    for (int i = 0; i < NCH; i++)
      if (on[i] && fade[i] != 2) live++;
    if (live < ntar && n < NCH) {
      int best = -1, bgp = -1;
      for (int i = 0; i < NCH; i++) {
        if (!on[i]) continue;
        int g = q[ahead[i]] - q[i];
        if (g <= 0) g += lpq;
        if (g > bgp) {
          bgp = g;
          best = i;
        }
      }
      int c = 0;
      while (c < NCH && on[c]) c++;
      if (best >= 0 && c < NCH) {
        on[c] = 1;
        fade[c] = 1;
        al[c] = 0;
        ahead[c] = ahead[best];
        ahead[best] = (int8_t)c;
        q[c] = (q[best] + (bgp >> 1)) % lpq;
        sw[c] = 0;
        sv[c] = 0;
        mu[c] = 256;
        vxp[c] = 0;
        mask[c] = 0;
        n++;
      }
    } else if (live > ntar && live > 2) {
      int c = -1;
      for (int i = NCH - 1; i >= 0; i--)
        if (on[i] && fade[i] == 0) {
          c = i;
          break;
        }
      if (c >= 0) fade[c] = 2;
    }
  }
}

// ---- the night -----------------------------------------------------------------

static int cone(const int* xs, const int* ys, const int* ss, int cnt, int x) {
  int m = 999;
  for (int i = 0; i < cnt; i++) {
    const int d = x > xs[i] ? x - xs[i] : xs[i] - x;
    const int y = ys[i] + ((ss[i] * d) >> 8);
    if (y < m) m = y;
  }
  return m;
}

static void house(int x0, int y0, int w, int h) {
  for (int y = y0; y < y0 + h; y++)
    for (int x = x0; x < x0 + w; x++) {
      const int p = (y * W + x) * 3;
      const bool roof = y == y0;
      bg[p] = roof ? 70 : 16;
      bg[p + 1] = roof ? 84 : 20;
      bg[p + 2] = roof ? 140 : 46;
    }
  for (int x = x0 + 2; x + 1 < x0 + w - 1; x += 4)
    for (int y = y0 + 3; y < y0 + 5; y++)
      for (int k = 0; k < 2; k++) {
        const int p = (y * W + x + k) * 3;
        bg[p] = 70;
        bg[p + 1] = 176;
        bg[p + 2] = 186;
      }
}

// the mountain, the ridges and the sky, baked once
static void bake() {
  static const int SKY[5][4] = {{0, 2, 2, 10}, {30, 6, 6, 28}, {60, 18, 12, 58}, {90, 50, 22, 84}, {127, 64, 24, 86}};
  static const int BX[4] = {0, 17, 31, 47}, BY[4] = {41, 52, 35, 45}, BS[4] = {190, 170, 210, 170};
  static const int FX[5] = {6, 24, 41, 58, 70}, FY[5] = {44, 56, 36, 50, 52}, FS[5] = {230, 210, 260, 220, 200};
  static const int MX[4] = {0, 18, 34, 50}, MY[4] = {86, 92, 100, 106}, MSL[4] = {300, 260, 240, 220};
  static const int NX[2] = {0, 10}, NY[2] = {112, 118}, NSL[2] = {280, 200};
  for (int x = 0; x < W; x++) {
    const int rb = cone(BX, BY, BS, 4, x);
    const int rf = cone(FX, FY, FS, 5, x);
    const int rm = cone(MX, MY, MSL, 4, x);
    const int rn = cone(NX, NY, NSL, 2, x);
    for (int y = 0; y < H; y++) {
      const int p = (y * W + x) * 3;
      int s = 0;
      while (s < 5 - 2 && y > SKY[s + 1][0]) s++;
      const int span = SKY[s + 1][0] - SKY[s][0], dd0 = clampi(y - SKY[s][0], 0, span);
      int r = SKY[s][1] + (((SKY[s + 1][1] - SKY[s][1]) * dd0) / span);
      int g = SKY[s][2] + (((SKY[s + 1][2] - SKY[s][2]) * dd0) / span);
      int b = SKY[s][3] + (((SKY[s + 1][3] - SKY[s][3]) * dd0) / span);
      const int mx = x - 13, my = y - 17, d2 = mx * mx + my * my;
      if (d2 < 484) {
        const int d = isqrt(d2 * 256) >> 4;
        const int wgt = ((22 - d) * (22 - d) * 256) / 484;
        r += (58 * wgt) >> 8;
        g += (68 * wgt) >> 8;
        b += (120 * wgt) >> 8;
        if (d2 < 11) {
          r = 236; g = 240; b = 255;
        } else if (d2 < 17) {
          r = 150; g = 160; b = 210;
        }
      }
      if (y >= rb) {
        const int dd = y - rb;
        const int lit = dd < 2 ? 34 - dd * 17 : 0;
        r = 17 + lit; g = 13 + lit; b = 48 + lit * 2;
      }
      if (y >= rf) {
        const int dd = y - rf;
        const int lit = dd < 2 ? 36 - dd * 18 : 0;
        r = 12 + lit; g = 10 + lit; b = 34 + lit * 2;
      }
      if (y >= rm) {
        const int dd = y - rm;
        const int lit = dd < 1 ? 14 : 0;
        r = 8 + lit; g = 7 + lit; b = 26 + lit * 2;
      }
      if (y >= rn) {
        r = 5; g = 6; b = 20;
      }
      if (y >= G[x]) {
        const int d = y - G[x];
        const int t = d > 40 ? 40 : d;
        const int band = (SIN[(((y * 256 + x * 445) >> 3) & 1023)] + 16384) >> 11;
        r = 34 - ((t * 28) / 40) + (band >> 2);
        g = 50 - ((t * 40) / 40) + (band >> 2);
        b = 94 - ((t * 66) / 40) + (band >> 2);
      }
      bg[p] = (uint8_t)r;
      bg[p + 1] = (uint8_t)g;
      bg[p + 2] = (uint8_t)b;
    }
  }
  house(2, 112, 15, 11);
  house(46, 45, 16, 10);
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &seatsK, 2.0f, 6.0f, 4.0f / 48.0f);
  PFParams::apply(input, 1, &towersK, 1.0f, 5.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &galeK, 0.0f, 1.0f, 1.0f / 48.0f);
  PFParams::apply(input, 3, &gapK, 0.0f, 1.0f, 1.0f / 48.0f);
  seats = clampi(PFMath::ifloor(seatsK + 0.5f), 2, 6);
  const int Tn = clampi(PFMath::ifloor(towersK + 0.5f), 1, 5);
  galeq = clampi(PFMath::ifloor(galeK * 256.0f + 0.5f), 0, 256);
  gapq = clampi(PFMath::ifloor(gapK * 256.0f + 0.5f), 0, 256);
  wch = 2 * seats;
  if (Tn != T) {
    const int old = ns;
    build(Tn);
    // the loop is a different length: the chairs keep their share of it
    if (ready && old)
      for (int i = 0; i < NCH; i++)
        if (on[i]) q[i] = (((q[i] >> 4) * ns) / old) << 4;
  }
  plan();
  if (!ready) {
    bake();
    place();
    for (int k = 0; k < PRE_TICKS; k++) tick();
    ready = true;
    return;
  }
  acc += (int)(dt * 1000000.0f + 0.5f);
  int steps = 0;
  while (acc >= TICK_US && steps < 8) {
    acc -= TICK_US;
    tick();
    steps++;
  }
  if (acc >= TICK_US) acc = 0;
}

// ---- the frame -----------------------------------------------------------------

// screen one colour over three bytes of the frame
static inline void put(uint8_t* f, int p, int r, int g, int b) {
  const int dr = f[p], dg = f[p + 1], db = f[p + 2];
  f[p] = (uint8_t)(dr + r - ((dr * r + 255) >> 8));
  f[p + 1] = (uint8_t)(dg + g - ((dg * g + 255) >> 8));
  f[p + 2] = (uint8_t)(db + b - ((db * b + 255) >> 8));
}

static void rect(uint8_t* f, int x0, int y0, int w, int h, int r, int g, int b) {
  for (int y = y0; y < y0 + h; y++) {
    if (y < 0 || y >= H) continue;
    for (int x = x0; x < x0 + w; x++) {
      if (x < 0 || x >= W) continue;
      const int p = (y * W + x) * 3;
      f[p] = (uint8_t)r;
      f[p + 1] = (uint8_t)g;
      f[p + 2] = (uint8_t)b;
    }
  }
}

// one soft dab at (X, Y), Q8 LED
static void stamp(uint8_t* f, int X, int Y, int r, int g, int b) {
  const int ix = X >> 8, iy = Y >> 8, fx = X & 255, fy = Y & 255;
  const int d0 = 128 - fx, d1 = d0 - 256;
  const int wx[4] = {KT[d1 < 0 ? -d1 : d1], KT[d0 < 0 ? -d0 : d0], KT[d0 + 256], d0 + 512 < 448 ? KT[d0 + 512] : 0};
  const int e0 = 128 - fy, e1 = e0 - 256;
  const int wy[4] = {KT[e1 < 0 ? -e1 : e1], KT[e0 < 0 ? -e0 : e0], KT[e0 + 256], e0 + 512 < 448 ? KT[e0 + 512] : 0};
  for (int j = 0; j < 4; j++) {
    const int y = iy - 1 + j;
    if (y < 0 || y >= H || wy[j] == 0) continue;
    const int w = wy[j];
    int p = (y * W + ix - 1) * 3;
    for (int k = 0; k < 4; k++, p += 3) {
      const int x = ix - 1 + k;
      if (x < 0 || x >= W) continue;
      const int ww = (wx[k] * w) >> 8;
      if (ww == 0) continue;
      put(f, p, (r * ww) >> 8, (g * ww) >> 8, (b * ww) >> 8);
    }
  }
}

static void line(uint8_t* f, int X0, int Y0, int X1, int Y1, int r, int g, int b) {
  const int dx = X1 - X0, dy = Y1 - Y0;
  const int a = dx < 0 ? -dx : dx, c = dy < 0 ? -dy : dy;
  const int nn = ((a > c ? a : c) >> 8) + 1;
  for (int i = 0; i <= nn; i++) stamp(f, X0 + (dx * i) / nn, Y0 + (dy * i) / nn, r, g, b);
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!ready || !fb || !bg || !lt) {
    PFCanvas::present();
    return;
  }
  memcpy(fb, bg, W * H * 3);
  memset(lt, 0, W * H);

  // sway of each span of rope
  const int ge = 28 + ((galeq * 228) >> 8);
  for (int k = 0; k < 16; k++) {
    const int mix = (SIN[((int)(c5 >> 22) + k * 151) & 1023] * 9 + SIN[((int)(c6 >> 22) + k * 277) & 1023] * 7) >> 4;
    swa[k] = (((mix * ge) >> 8) * 1024) >> 14;
  }

  // lamplight: every chair puts a pool on the air round it and on the snow under it
  const int w = wch;
  for (int i = 0; i < NCH; i++) {
    if (!on[i]) continue;
    const int qq = q[i], j = qq >> 8, fr = qq & 255, j2 = j + 1 == ns ? 0 : j + 1;
    int X = px[j] + (((px[j2] - px[j]) * fr) >> 8), Y = py[j] + (((py[j2] - py[j]) * fr) >> 8);
    X += (bmp[j] * swa[spn[j]]) >> 8;
    const int s8 = sw[i] >> 8;
    const int rise = (((s8 * s8) >> 8) / 12);
    cxs[i] = X + s8;
    cys[i] = Y - rise;
  }
  for (int i = 0; i < NCH; i++) {
    if (!on[i]) continue;
    const int cx = (cxs[i] + 128) >> 8, cy = ((cys[i] + 128) >> 8) + HG + 2;
    const int amp = ((al[i] * (170 + w * 6)) >> 8);
    for (int dy = -9; dy <= 9; dy++) {
      const int y = cy + dy;
      if (y < 0 || y >= H) continue;
      for (int dx = -9; dx <= 9; dx++) {
        const int x = cx + dx;
        if (x < 0 || x >= W) continue;
        const int d2 = dx * dx + dy * dy;
        if (d2 > 90) continue;
        const int p = y * W + x;
        const int v = lt[p] + ((KG[d2] * amp) >> 8);
        lt[p] = (uint8_t)(v > 255 ? 255 : v);
      }
    }
    // and a pool where it falls on the snow below
    for (int dx = -7; dx <= 7; dx++) {
      const int x = cx + dx;
      if (x < 0 || x >= W) continue;
      const int gy = G[x], dv = gy - cy;
      if (dv <= 0 || dv >= 44) continue;
      const int v = ((((KG[dx * dx] * amp) >> 8) * (44 - dv)) / 44);
      for (int r = 0; r < 3; r++) {
        if (gy + r >= H) break;
        const int p = (gy + r) * W + x, u = lt[p] + ((v * (256 - r * 80)) >> 8);
        lt[p] = (uint8_t)(u > 255 ? 255 : u);
      }
    }
  }
  for (int y = 0; y < H; y++)
    for (int x = 0; x < W; x++) {
      const int v = lt[y * W + x];
      if (!v) continue;
      const int p = (y * W + x) * 3;
      if (y >= G[x]) put(fb, p, LS[v * 3], LS[v * 3 + 1], LS[v * 3 + 2]);
      else put(fb, p, LA[v * 3], LA[v * 3 + 1], LA[v * 3 + 2]);
    }

  // stars
  for (int k = 0; k < 12; k++) {
    const uint32_t h = hash32((uint32_t)(k * 7 + 3));
    const int sx = 2 + (int)(h % 60u), sy = 3 + (int)((h >> 8) % 40u);
    const int mx = sx - 13, my = sy - 17;
    if (mx * mx + my * my < 90) continue;
    const int v = 150 + ((SIN[(((int)(c8 >> 22) + k * 97) & 1023)] * 90) >> 14);
    stamp(fb, sx * 256 + 128, sy * 256 + 128, (v * 150) >> 8, (v * 165) >> 8, (v * 230) >> 8);
  }

  // glitter on the snow
  for (int k = 0; k < 10; k++) {
    const uint32_t h = hash32((uint32_t)(k * 13 + 9));
    const int sx = 20 + (int)(h % 44u), sy = G[sx] + 6 + (int)((h >> 8) % 40u);
    if (sy >= H) continue;
    const int v = (SIN[(((int)(c8 >> 22) * 2 + k * 131) & 1023)] + 16384) >> 7;
    const int v2 = (v * v) >> 9;
    stamp(fb, sx * 256 + 128, sy * 256 + 128, (v2 * 150) >> 8, (v2 * 190) >> 8, (v2 * 255) >> 8);
  }

  // snow blown off the slope
  for (int k = 0; k < 16; k++) {
    const uint32_t h = hash32((uint32_t)(k + 5));
    const int thr = 40 + (((int)(h & 255u) * 150) >> 8);
    const int a = clampi((ge - thr) * 3, 0, 255);
    if (!a) continue;
    const int len = 8 + (int)((h >> 8) & 7u), off = 4 - (int)((h >> 12) & 15u);
    const int x0 = (wx[k] >> 8) - 12;
    for (int i = 0; i < len; i++) {
      const int x = x0 - i;
      if (x < 0 || x >= W) continue;
      const int y = G[x] - off, v = (a * (len - i)) / len;
      for (int dy = 0; dy < 2; dy++) {
        const int yy = y + dy;
        if (yy < 0 || yy >= H) continue;
        put(fb, (yy * W + x) * 3, (v * 160) >> 8, (v * 184) >> 8, (v * 236) >> 8);
      }
    }
  }

  // snow guns at the foot of the slope
  for (int k = 0; k < 3; k++) {
    const int gx = 18 + k * 5, gy = G[gx];
    rect(fb, gx, gy - 4, 2, 4, 40, 52, 84);
    rect(fb, gx, gy - 5, 2, 1, 150, 220, 232);
    for (int nn = 0; nn < 9; nn++) {
      const int u = (((int)(c7 >> 22) + nn * 114 + k * 331) & 1023);
      const uint32_t h = hash32((uint32_t)(k * 16 + nn));
      const int wd = 9 + (int)(h & 7u), vy = 11 + (int)((h >> 4) & 7u);
      const int lean = (((wg + 3000) * ge) >> 14) * 6 >> 4;
      const int x = gx * 256 + 256 + ((u * wd * 256) >> 10) + ((((u * u) >> 10) * lean) >> 10);
      const int y = (gy - 4) * 256 - ((u * vy * 256) >> 10) + ((((u * u) >> 10) * vy * 256) >> 10);
      const int a = ((1023 - u) * (150 + (int)((h >> 8) & 63u)) >> 10);
      stamp(fb, x, y, (a * 160) >> 8, (a * 230) >> 8, (a * 240) >> 8);
    }
  }

  // the rope, with a glint running along it at the rope's own speed
  for (int j = 0; j < ns; j++) {
    const int X = px[j] + ((bmp[j] * swa[spn[j]]) >> 8), Y = py[j];
    const bool glint = ((j * 256 - rp) & 2047) < 640;
    if (glint) stamp(fb, X, Y, 90, 106, 146);
    else stamp(fb, X, Y, 44, 56, 92);
  }

  // the towers
  for (int k = 1; k <= T; k++) {
    const int ux = tvx[k], uy = tvy[k];
    const int dx = ux + ox, dy = uy + oy;
    const int mx = (ux + dx) >> 1, my = (uy + dy) >> 1;
    const int gx = clampi(mx >> 8, 0, W - 1);
    line(fb, mx - 512, G[gx] * 256, mx, my, 34, 44, 76);
    line(fb, ux, uy, dx, dy, 30, 40, 70);
    rect(fb, (ux >> 8) - 1, (uy >> 8) - 1, 3, 2, 96, 116, 164);
    rect(fb, (dx >> 8) - 1, (dy >> 8) - 1, 3, 2, 96, 116, 164);
    const int bon = ((int)(c7 >> 22) + k * 211) & 1023;
    if (bon < 300) rect(fb, (ux >> 8) - 1, (uy >> 8) - 3, 2, 2, 255, 24, 24);
    else rect(fb, (ux >> 8) - 1, (uy >> 8) - 3, 2, 2, 90, 10, 14);
  }

  // the bullwheels turn at the rope's speed
  {
    const int an = ((rq * 163) >> 10) & 1023;
    for (int wl = 0; wl < 2; wl++) {
      const int cx = wl ? cux : clx, cy = wl ? cuy : cly;
      rect(fb, (cx >> 8) - 1, (cy >> 8) - 1, 2, 2, 120, 140, 190);
      for (int sp = 0; sp < 3; sp++) {
        const int a = (an + sp * 341) & 1023;
        const int c = SIN[(a + 256) & 1023], sn = SIN[a];
        for (int rr = 1; rr <= 3; rr++) stamp(fb, cx + ((c * rr * 256) >> 14), cy + ((sn * rr * 256) >> 14), 52, 64, 100);
      }
    }
  }

  // the chairs
  for (int i = 0; i < NCH; i++) {
    if (!on[i]) continue;
    const int alp = al[i];
    const int cx = cxs[i], cy = cys[i];
    const int j = q[i] >> 8;
    const int pxs = (px[j] + ((bmp[j] * swa[spn[j]]) >> 8) + 128) >> 8, pys = (py[j] + 128) >> 8;
    const int bx = ((cx + 128) >> 8) - (w >> 1), by = ((cy + 128) >> 8) + HG;
    const int bxc = bx + (w >> 1);
    for (int r = 0; r < HG; r++) {
      const int x = pxs + (((bxc - pxs) * (r + 1)) / HG), y = pys + r + 1;
      rect(fb, x, y, 1, 1, (90 * alp) >> 8, (108 * alp) >> 8, (150 * alp) >> 8);
    }
    const int fq = fsp[j];
    if (fq > 160) {
      const int sp = fq - 160;
      for (int k = 1; k <= 3; k++) {
        const int jj = (j - k * 2 + ns * 2) % ns;
        const int a = (sp * (4 - k) * alp) >> 10;
        stamp(fb, cx + px[jj] - px[j], by * 256 + 128 + py[jj] - py[j], (255 * a) >> 8, (176 * a) >> 8, (64 * a) >> 8);
      }
    }
    if (seats == 6) rect(fb, bx + 1, by - 1, w - 2, 1, (60 * alp) >> 8, (190 * alp) >> 8, (200 * alp) >> 8);
    for (int k = 0; k < w; k++)
      rect(fb, bx + k, by, 1, 1, (255 * alp) >> 8, ((k & 1 ? 150 : 214) * alp) >> 8, ((k & 1 ? 44 : 100) * alp) >> 8);
    rect(fb, bx, by + 1, w, 2, (240 * alp) >> 8, (164 * alp) >> 8, (52 * alp) >> 8);
    rect(fb, bx, by + 3, w, 1, (206 * alp) >> 8, (132 * alp) >> 8, (40 * alp) >> 8);
    for (int k = 0; k < seats; k++)
      if (mask[i] & (1 << k)) rect(fb, bx + k * 2, by + 1, 2, 2, (14 * alp) >> 8, (10 * alp) >> 8, (34 * alp) >> 8);
  }

  for (int y = 0; y < H; y++)
    for (int x = 0; x < W; x++) {
      const int p = (y * W + x) * 3;
      PFCanvas::setPixel(x, y, fb[p], fb[p + 1], fb[p + 2]);
    }
  PFCanvas::present();
}
}  // namespace Chairlift
