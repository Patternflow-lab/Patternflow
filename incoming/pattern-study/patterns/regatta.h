// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Regatta
// Author:  patternflow-lab
// Lineage: the windward-leeward yacht race (the oscillating-shift beat of lifts, headers and tacks, and the polar speed curve of a hull); the boat agents, the wind and puff fields and the drawing original, pattern round 352
// Twin:    incoming/pattern-study/patterns/regatta.js (the JavaScript is the source of truth)
//
// The device's copy of Regatta, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. The sim is 14 boats in integers, 60 steps a second whatever the frame
// rate (one step a frame at 60, two at 30). A boat decides every sixth step,
// with six sine reads for the wind ahead of its bow and under it, three for the
// puff it sits in and two divides for the bearings of its mark and of its lean,
// and moves every step on one table read for its polar, a few multiplies and a
// four-byte splat into the wake. The wake fades a column in four a step, 512
// bytes. The frame is one pass over the 8192 LEDs, copied from a sea layer that
// is rebuilt a column in four every frame (three sine reads for the puffs, four
// table reads for the two ripples and one for the palette, an LED), with foam
// composed over the cells the wake lights. Then each boat is drawn over a box
// of about 12 LEDs a side from its coverage in 256ths of an LED, a spinnaker
// over a second box for the boats that fly one, and four marks. No libm call
// runs after setup() (the sine is a series in integers, so it matches the
// JavaScript to the bit), nothing is allocated after setup() (the sea layer and
// the two ripple tables come from PFMem, 40 KB together) and the statics come
// to about 17 KB. Every random draw is esp_random() where the JavaScript draws
// Math.random(), in the same order, and the first update() runs 50 s of steps
// before the first frame.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace Regatta {
const char* NAME = "Regatta";
const char* const KNOB_LABELS[4] = {"Fleet", "Shift", "Puffs", "Course"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int NB = 14;
constexpr int32_t STEP_US = 16666;
constexpr int PRIME = 3000;
constexpr int PEAK = 7000;

// knobs, opening where the Lab opens them
float fleetK = 0.0f;
float shiftK = 2.0f;
float puffsK = 0.0f;
float courseK = 0.06f;

int16_t SIN[2048];     // Q14, 2048 steps a turn
uint16_t ATAN[1025];   // angle of a ratio 0..1 in 1024 steps
uint8_t POL[129];      // hull speed by angle to the true wind
int16_t SAIL[129];     // how far the boom stands out by the same angle
int16_t BELLY[17];
uint8_t SEA[16 * 32 * 3];
uint8_t FT[256];       // the wake must beat this at an LED to show as foam there
uint8_t MC[1480];
uint8_t MS[1480];
uint16_t GAIN[257];
uint8_t* TA = nullptr;    // two ripple tables, 64 by 128 bytes each, from PFMem
uint8_t* TB = nullptr;
uint8_t* SEAL = nullptr;  // the sea as it was last built, 64 by 128 by 3, from PFMem

static const int HW[16] = {140, 270, 333, 371, 397, 397, 389, 371, 346, 307, 261, 218, 166, 115, 77, 38};
static const int KW[16] = {51, 179, 307, 435, 563, 691, 819, 922, 998, 1050, 1075, 1075, 1075, 1050, 966, 640};
static const int KC[3][3] = {{255, 34, 40}, {255, 206, 24}, {240, 24, 196}};
static const int WX[3] = {144, -192, 272};
static const int WY[3] = {112, 128, 416};
static const uint32_t WI[3] = {1733239u, 2584216u, 6015360u};
static const int PX[3] = {288, -384, 160};
static const int PY[3] = {416, 224, -352};
static const uint32_t QI[3] = {5802121u, 699051u, 4291891473u};
static const uint32_t RI[2] = {838861u, 503316u};
static const int RIPA[6][4] = {{1, 13, 0, 5}, {2, 22, 500, 4}, {-3, 17, 900, 4}, {5, 8, 1300, 3}, {-6, 5, 200, 3}, {0, 30, 1700, 2}};
static const int RIPB[6][4] = {{2, 10, 300, 5}, {-1, 19, 1100, 4}, {4, 26, 1700, 3}, {-5, 12, 600, 4}, {3, 6, 1400, 3}, {1, 34, 100, 2}};

// the boats
int32_t bx[NB], by[NB], bth[NB], bdes[NB], bsp[NB], bside[NB], bleg[NB], bgate[NB];
int32_t bk[NB], bup[NB], bdn[NB], bgaze[NB], bhy[NB], bturn[NB], bcol[NB], brad[NB], brho[NB];
int32_t bdelay[NB], block[NB], bspin[NB], bspinT[NB], balpha[NB], bheel[NB], bboost[NB], bphi[NB];
int32_t bpuff[NB], bsa[NB], bage[NB], bbias[NB];
int32_t order[NB];
uint8_t wake[32 * 64];
uint8_t lut[193];

uint32_t wph[3] = {0x2f1a9c40u, 0x7be0a113u, 0x15d3f6e8u};
uint32_t qph[3] = {0x41c0d2a7u, 0x9a3e7710u, 0xe5b1c3d4u};
uint32_t rph[2] = {0x1234abcdu, 0x7654fedcu};
int32_t acc = 0;
int tick = 0, fr = 0;
int nb = 8, amp = 96, ui = -1, c256 = 15, m1a = 0;
bool useM1 = false, primed = false;
int m0x = 0, m0y = 0, m1x = 0, m1y = 0, g0x = 18432, g1x = 47104, gy = 112640;
int tx = 0, ty = 0;
int bgr = 0, bgg = 0, bgb = 0;

inline uint32_t rnd32() { return esp_random(); }
inline int imin(int a, int b) { return a < b ? a : b; }
inline int imax(int a, int b) { return a > b ? a : b; }
inline int iabs(int a) { return a < 0 ? -a : a; }
inline int cosq(int a) { return SIN[(a + 512) & 2047]; }
inline int wrap(int a) { return ((a + 1024) & 2047) - 1024; }

inline int isqrt(int n) {
  int res = 0;
  int bit = 1 << 30;
  while (bit > n) bit >>= 2;
  while (bit != 0) {
    if (n >= res + bit) {
      n -= res + bit;
      res = (res >> 1) + bit;
    } else {
      res >>= 1;
    }
    bit >>= 2;
  }
  return res;
}

// bearing of the vector (x up, y right), clockwise from up
inline int atan2q(int y, int x) {
  const int ax = iabs(x), ay = iabs(y);
  if (ax == 0 && ay == 0) return 0;
  int a;
  if (ay <= ax) a = ATAN[(ay << 10) / ax];
  else a = 512 - ATAN[(ax << 10) / ay];
  if (x < 0) a = 1024 - a;
  if (y < 0) a = 2048 - a;
  return a & 2047;
}

template <typename T>
void curve(T* out, int n, int step, const int* xs, const int* ys, int nk) {
  int k = 0;
  for (int i = 0; i < n; i++) {
    const int a = i * step;
    while (k < nk - 2 && a > xs[k + 1]) k++;
    out[i] = (T)(ys[k] + (((ys[k + 1] - ys[k]) * (a - xs[k])) / (xs[k + 1] - xs[k])));
  }
}

void mkRipple(uint8_t* T, const int wv[][4], int n) {
  for (int x = 0; x < 64; x++)
    for (int y = 0; y < 128; y++) {
      int s = 0;
      for (int k = 0; k < n; k++) s += (SIN[(wv[k][0] * 32 * x + wv[k][1] * 16 * y + wv[k][2]) & 2047] * wv[k][3]) >> 4;
      const int v = 128 + ((s * 8) >> 10);
      T[x * 128 + y] = (uint8_t)(v < 0 ? 0 : v > 255 ? 255 : v);
    }
}

void setup() {
  // sine, a fifth-order series in integers
  for (int i = 0; i <= 512; i++) {
    const int x = (i * 51472) >> 9;
    const int x2 = (x * (x >> 4)) >> 11;
    int t = 32768;
    t = 32768 - (x2 * (t >> 3)) / (72 * 4096);
    t = 32768 - (x2 * (t >> 3)) / (42 * 4096);
    t = 32768 - (x2 * (t >> 3)) / (20 * 4096);
    t = 32768 - (x2 * (t >> 3)) / (6 * 4096);
    int v = (x * t) >> 16;
    if (i == 512) v = 16384;
    SIN[i] = (int16_t)v;
    SIN[1024 - i] = (int16_t)v;
    SIN[1024 + i] = (int16_t)-v;
    if (i > 0) SIN[2048 - i] = (int16_t)-v;
  }
  {
    int a = 0;
    for (int r = 0; r <= 1024; r++) {
      while (a < 256 && SIN[a] * 1024 < r * SIN[a + 512]) a++;
      int best = a;
      if (a > 0) {
        const int hi = SIN[a] * 1024 - r * SIN[a + 512];
        const int lo = r * SIN[a - 1 + 512] - SIN[a - 1] * 1024;
        if (lo < hi) best = a - 1;
      }
      ATAN[r] = (uint16_t)best;
    }
  }
  {
    static const int px[14] = {0, 114, 171, 216, 239, 296, 398, 512, 597, 683, 768, 853, 939, 1024};
    static const int py[14] = {10, 24, 70, 128, 150, 185, 215, 240, 255, 250, 230, 200, 172, 160};
    curve(POL, 129, 8, px, py, 14);
    static const int sx[8] = {0, 200, 250, 340, 512, 700, 853, 1024};
    static const int sy[8] = {130, 140, 170, 230, 320, 400, 460, 480};
    curve(SAIL, 129, 8, sx, sy, 8);
  }
  for (int i = 0; i <= 16; i++) BELLY[i] = (int16_t)(128 + (i <= 7 ? (560 * i) / 7 : (560 * (16 - i)) / 9));
  for (int p = 0; p < 16; p++)
    for (int r = 0; r < 32; r++) {
      const int s = r * 8 + 4;
      const int t = p * 17;
      const int cr = (16 * s) >> 8, cg = 38 + ((80 * s) >> 8), cb = 52 + ((66 * s) >> 8);
      const int pr = (10 * s) >> 8, pg = 12 + ((18 * s) >> 8), pb = 34 + ((40 * s) >> 8);
      int R = cr + (((pr - cr) * t) >> 8);
      int G = cg + (((pg - cg) * t) >> 8);
      int B = cb + (((pb - cb) * t) >> 8);
      if (s > 150) {
        const int e = ((s - 150) * t) >> 7;
        R += e >> 1;
        G += e;
        B += e;
      }
      const int o = (p * 32 + r) * 3;
      SEA[o] = (uint8_t)(R > 255 ? 255 : R);
      SEA[o + 1] = (uint8_t)(G > 255 ? 255 : G);
      SEA[o + 2] = (uint8_t)(B > 255 ? 255 : B);
    }
  for (int i = 0; i < 256; i++) {
    uint32_t h = (uint32_t)i * 374761393u + 668265263u;
    h = (h ^ (h >> 13)) * 1274126177u;
    FT[i] = (uint8_t)(28u + ((((h ^ (h >> 16)) & 127u) * 3u) >> 2));
  }
  for (int i = 0; i < 1480; i++) {
    const int d16 = isqrt(i * 131072);  // distance in 1/4096 LED
    int c = (9421 + 2048 - d16) / 16;
    c = c < 0 ? 0 : c > 256 ? 256 : c;
    const int halo = ((14336 - d16) * 40) / 4096;
    MC[i] = (uint8_t)(c > 255 ? 255 : c > halo ? c : halo < 0 ? 0 : halo);
    const int sh = ((4915 - d16) * 255) / 4096;
    MS[i] = (uint8_t)(sh < 0 ? 0 : sh > 255 ? 255 : sh);
  }
  for (int i = 0; i <= 256; i++) GAIN[i] = (uint16_t)isqrt(i << 8);
  TA = (uint8_t*)PFMem::alloc(64 * 128);
  TB = (uint8_t*)PFMem::alloc(64 * 128);
  SEAL = (uint8_t*)PFMem::alloc(W * H * 3);
  if (TA && TB) {
    mkRipple(TA, RIPA, 6);
    mkRipple(TB, RIPB, 6);
  }
}

// the wind: how far its direction is off the mean at a point, in 2048ths of a turn
inline int windDir(int xq, int yq) {
  const int a1 = ((xq * WX[0] + yq * WY[0]) >> 14) - (int)(wph[0] >> 21);
  const int a2 = ((xq * WX[1] + yq * WY[1]) >> 14) - (int)(wph[1] >> 21);
  const int a3 = ((xq * WX[2] + yq * WY[2]) >> 14) - (int)(wph[2] >> 21);
  const int s = (SIN[a1 & 2047] * 32 + SIN[a2 & 2047] * 20 + SIN[a3 & 2047] * 12) >> 6;
  return (s * amp) >> 14;
}

inline int puffAt(int xq, int yq) {
  const int a1 = ((xq * PX[0] + yq * PY[0]) >> 10) - (int)(qph[0] >> 17);
  const int a2 = ((xq * PX[1] + yq * PY[1]) >> 10) - (int)(qph[1] >> 17);
  const int a3 = ((xq * PX[2] + yq * PY[2]) >> 10) - (int)(qph[2] >> 17);
  const int f = SIN[(a1 >> 4) & 2047] + SIN[(a2 >> 4) & 2047] + SIN[(a3 >> 4) & 2047];
  return lut[(f + 49152) >> 9];
}

void buildLut(int u) {
  const int thr = 150 - ((58 * u) >> 8);
  const int g = GAIN[u];
  for (int i = 0; i < 193; i++) {
    int t = ((i - thr + 12) * 256) / 24;
    t = t < 0 ? 0 : t > 256 ? 256 : t;
    const int s = (t * t * (768 - 2 * t)) >> 16;
    const int v = (s * g) >> 8;
    lut[i] = (uint8_t)(v > 255 ? 255 : v);
  }
}

void marks() {
  const int c = c256;
  m0x = (8192 - 20 * c) << 2;
  m0y = (3584 + 10 * c) << 2;
  m1x = (8192 + 24 * c) << 2;
  m1y = m0y;
  useM1 = c >= 77;
  const int a = (c - 56) * 12;
  m1a = a < 0 ? 0 : a > 255 ? 255 : a;
}

// where boat i steers for on leg `leg`, on side s: beside the mark, on the side the turn will not take it
inline void aim(int i, int leg, int s) {
  const int rho = brho[i];
  if (leg == 0) {
    tx = m0x - (useM1 ? 1 : s) * rho;
    ty = m0y;
  } else if (leg == 1 && useM1) {
    tx = m1x;
    ty = m1y - rho;
  } else {
    tx = (bgate[i] ? g1x : g0x) - s * rho;
    ty = gy;
  }
}

void reroll(int i, int x) {
  const uint32_t r = rnd32();
  const uint32_t r2 = rnd32();
  const uint32_t r3 = rnd32();
  bgate[i] = (x >> 10) + ((((int)(r >> 27) - 16) * 13) >> 4) < 32 ? 0 : 1;
  bhy[i] = 700 + (int)((r2 >> 8) % 1800u);
  brho[i] = 3686 + (int)((r2 >> 20) % 1229u);
  brad[i] = 38 + (int)(r2 & 31u);
  bgaze[i] = 3072 + (int)((r2 >> 14) & 31u) * 760;
  int k = bk[i] + ((int)((r3 >> 4) % 9u) - 4);
  k = k < 226 ? 226 : k > 290 ? 290 : k;
  bk[i] = k;
  const uint32_t r4 = rnd32();
  bbias[i] = (int)(r4 >> 23) - 256;
  bboost[i] = 205 + (int)((r3 >> 20) % 100u);
  if ((r3 >> 28) == 0) bsp[i] = (bsp[i] * 5) >> 3;
}

void decide(int i) {
  const int x = bx[i];
  const int y = by[i];
  const int th = bth[i];
  int s = bside[i];
  int leg = bleg[i];
  aim(i, leg, s);
  const int ddx = (tx - x) >> 6;
  const int ddy = (ty - y) >> 6;
  const int rr = brad[i];
  if (ddx * ddx + ddy * ddy < rr * rr || bage[i] > 7200) {
    if (leg == 0) {
      leg = 1;
      bspinT[i] = 255;
    } else if (leg == 1 && useM1) {
      leg = 2;
    } else {
      leg = 0;
      bspinT[i] = 0;
    }
    bleg[i] = leg;
    bage[i] = 0;
    reroll(i, x);
    aim(i, leg, s);
  }
  const int gz = bgaze[i];
  const int phi = windDir(x + ((SIN[th] * gz) >> 14), y - ((cosq(th) * gz) >> 14));
  const int beta = atan2q(tx - x, y - ty);
  // each boat leans to its own side of the course, further out the further it is from the mark, and the more the wind swings
  const int dxT = tx - x;
  const int dyT = y - ty;
  const int adx = iabs(dxT);
  const int ady = iabs(dyT);
  int off = ((adx > ady ? adx : ady) * 460) >> 10;
  off = off > 24576 ? 24576 : off;
  off = (((off * bbias[i]) >> 8) * amp) / 128;
  const int betaV = atan2q(dxT + off, dyT);
  const int rel = wrap(beta - phi);
  const int twa = iabs(rel);
  const int up = bup[i];
  const int dn = bdn[i];
  int des;
  if (twa < up || twa > dn) {
    const int a = twa < up ? up : dn;
    const int hs = phi + s * a;
    const int ho = phi - s * a;
    bool flip = cosq(ho - betaV) - cosq(hs - betaV) > bhy[i] && block[i] == 0;
    const int sx = SIN[hs & 2047];
    if ((x < 6144 && sx < 0) || (x > 59392 && sx > 0)) flip = true;
    if (flip) {
      s = -s;
      const uint32_t rl = rnd32();
      block[i] = 120 + (int)((rl >> 22) % 150u);
    }
    des = phi + s * a;
  } else {
    s = rel >= 0 ? 1 : -1;
    des = beta;
  }
  bside[i] = s;
  bdes[i] = des & 2047;
  bphi[i] = windDir(x, y);
  bpuff[i] = puffAt(x, y);
  bage[i] += 6;
  block[i] = block[i] > 6 ? block[i] - 6 : 0;
}

inline void splat(int cx, int cy, int w, int d) {
  if (cx < 0 || cx > 31 || cy < 0 || cy > 63) return;
  const int v = (d * (w > 128 ? 256 : w << 1)) >> 8;
  const int o = cx * 64 + cy;
  if (wake[o] < v) wake[o] = (uint8_t)v;
}

void move(int i) {
  int th = bth[i];
  const int d = wrap(bdes[i] - th);
  const int t = bturn[i];
  th = (th + (d > t ? t : d < -t ? -t : d)) & 2047;
  bth[i] = th;
  const int al = wrap(th - bphi[i]);
  const int aa = iabs(al);
  const int hs = SIN[th];
  const int hc = cosq(th);
  int tg = (PEAK * POL[aa >> 3]) >> 8;
  tg = (tg * bk[i]) >> 8;
  tg = (tg * (256 + ((bpuff[i] * 140) >> 8))) >> 8;
  tg = (tg * bboost[i]) >> 8;
  int sp = bsp[i];
  sp += tg > sp ? (tg - sp) >> 6 : (tg - sp) >> 4;
  bsp[i] = sp;
  const int x = bx[i] + ((sp * hs) >> 20);
  const int y = by[i] - ((sp * hc) >> 20);
  bx[i] = x;
  by[i] = y;
  // trim, heel
  const int tb = (al < 0 ? -1 : 1) * SAIL[aa >> 3];
  const int dsa = tb - bsa[i];
  bsa[i] += dsa > 12 ? 12 : dsa < -12 ? -12 : dsa;
  int ht = bpuff[i] + (aa < 340 ? 60 : 0);
  ht = ht > 255 ? 255 : ht;
  bheel[i] += (ht - bheel[i]) >> 4;
  bboost[i] += (256 - bboost[i]) >> 10;
  // the wake, from the stern
  if (balpha[i] > 0) {
    const int sx = x - ((hs * 4096) >> 14);
    const int sy = y + ((hc * 4096) >> 14);
    const int qx = (sx >> 1) - 512;
    const int qy = (sy >> 1) - 512;
    const int cx = qx >> 10;
    const int cy = qy >> 10;
    const int fx = (qx >> 2) & 255;
    const int fy = (qy >> 2) & 255;
    int dd = sp >> 3;
    dd = dd > 255 ? 255 : dd;
    splat(cx, cy, ((256 - fx) * (256 - fy)) >> 8, dd);
    splat(cx + 1, cy, (fx * (256 - fy)) >> 8, dd);
    splat(cx, cy + 1, ((256 - fx) * fy) >> 8, dd);
    splat(cx + 1, cy + 1, (fx * fy) >> 8, dd);
  }
}

void step() {
  tick++;
  const int t = tick;
  for (int k = 0; k < 3; k++) {
    wph[k] += WI[k];
    qph[k] += QI[k];
  }
  rph[0] += RI[0];
  rph[1] += RI[1];
  for (int i = 0; i < NB; i++) {
    if (bdelay[i] > 0) {
      bdelay[i]--;
    } else {
      if ((t + i) % 6 == 0) decide(i);
      move(i);
    }
    const int sp = bspin[i];
    const int stt = bspinT[i];
    if (sp < stt) bspin[i] = sp + 2 > stt ? stt : sp + 2;
    else if (sp > stt) bspin[i] = sp - 4 < stt ? stt : sp - 4;
    const int at = i < nb ? 255 : 0;
    const int a = balpha[i];
    if (a < at) balpha[i] = a + 4 > at ? at : a + 4;
    else if (a > at) balpha[i] = a - 4 < at ? at : a - 4;
  }
  const int c = t & 3;
  for (int cx = c; cx < 32; cx += 4) {
    uint8_t* col = wake + cx * 64;
    for (int cy = 0; cy < 64; cy++) {
      const int w = col[cy];
      if (w) col[cy] = (uint8_t)(w - (w > 90 ? (w >> 5) + (w >> 7) : (w >> 6)) - (w < 30 ? 1 : 0));
    }
  }
}

void seaColumn(int x) {
  const int oA = (int)(rph[0] >> 25), fA = (int)((rph[0] >> 17) & 255u);
  const int oB = (int)(rph[1] >> 25), fB = (int)((rph[1] >> 17) & 255u);
  const int base = x * 128;
  int a1 = x * PX[0] + ((PX[0] + PY[0]) >> 1) - (int)(qph[0] >> 17);
  int a2 = x * PX[1] + ((PX[1] + PY[1]) >> 1) - (int)(qph[1] >> 17);
  int a3 = x * PX[2] + ((PX[2] + PY[2]) >> 1) - (int)(qph[2] >> 17);
  uint8_t* out = SEAL + base * 3;
  for (int y = 0; y < H; y++) {
    const int f = SIN[(a1 >> 4) & 2047] + SIN[(a2 >> 4) & 2047] + SIN[(a3 >> 4) & 2047];
    a1 += PY[0];
    a2 += PY[1];
    a3 += PY[2];
    const int pz = lut[(f + 49152) >> 9];
    const int ya = (y - oA) & 127;
    const int yb = (y - oB) & 127;
    const int ta = (TA[base + ya] * (256 - fA) + TA[base + ((ya - 1) & 127)] * fA) >> 8;
    const int tb = (TB[base + yb] * (256 - fB) + TB[base + ((yb - 1) & 127)] * fB) >> 8;
    const int r = (ta * 5 + tb * 3) >> 3;
    const int k = (((pz >> 4) << 5) | (r >> 3)) * 3;
    out[0] = SEA[k];
    out[1] = SEA[k + 1];
    out[2] = SEA[k + 2];
    out += 3;
  }
}

void prime() {
  primed = true;
  marks();
  buildLut(ui);
  for (int i = 0; i < NB; i++) {
    const uint32_t r1 = rnd32();
    const uint32_t r2 = rnd32();
    const uint32_t r3 = rnd32();
    bx[i] = (6 + (int)(r1 % 52u)) << 10;
    by[i] = (102 + (int)((r1 >> 8) % 20u)) << 10;
    bside[i] = (r1 >> 31) ? 1 : -1;
    bdelay[i] = i == 0 ? 0 : (int)(r2 % 840u);
    bk[i] = 232 + (int)((r2 >> 12) % 47u);
    bup[i] = 228 + (int)((r2 >> 20) % 40u);
    brho[i] = 3686 + (int)((r2 >> 4) % 1229u);
    bdn[i] = 842 + (int)(r3 % 69u);
    bhy[i] = 700 + (int)((r3 >> 8) % 1800u);
    bgaze[i] = 3072 + (int)((r3 >> 16) & 31u) * 760;
    bturn[i] = 5 + (int)((r3 >> 22) % 3u);
    bcol[i] = (int)((r3 >> 26) % 3u);
    brad[i] = 38 + (int)((r1 >> 20) & 31u);
    bgate[i] = (int)((r1 >> 30) & 1u);
    bleg[i] = 0;
    const uint32_t r4 = rnd32();
    bbias[i] = (int)(r4 >> 23) - 256;
    bboost[i] = 256;
    balpha[i] = i < nb ? 255 : 0;
    const int phi = windDir(bx[i], by[i]);
    bphi[i] = phi;
    bth[i] = (phi + bside[i] * bup[i]) & 2047;
    bdes[i] = bth[i];
    bsa[i] = bside[i] * 170;
  }
  for (int n = 0; n < PRIME; n++) step();
  for (int x = 0; x < W; x++) seaColumn(x);
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &fleetK, -5.0f, 6.0f, 11.0f / 48.0f);
  PFParams::apply(input, 1, &shiftK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &puffsK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &courseK, 0.0f, 1.0f, 1.0f / 48.0f);
  if (!TA || !TB || !SEAL) return;
  const float f = fleetK < -5.0f ? -5.0f : fleetK > 6.0f ? 6.0f : fleetK;
  const float sh = shiftK < 0.0f ? 0.0f : shiftK > 4.0f ? 4.0f : shiftK;
  const float p = puffsK < -1.0f ? -1.0f : puffsK > 1.0f ? 1.0f : puffsK;
  const float c = courseK < 0.0f ? 0.0f : courseK > 1.0f ? 1.0f : courseK;
  nb = PFMath::ifloor(8.0f + f + 0.5f);
  amp = PFMath::ifloor(sh * 48.0f + 0.5f);
  const int u = PFMath::ifloor((p + 1.0f) * 128.0f + 0.5f);
  c256 = PFMath::ifloor(c * 256.0f + 0.5f);
  marks();
  if (ui != u) {
    ui = u;
    buildLut(u);
  }
  if (!primed) prime();

  acc += (int32_t)(dt * 1000000.0f + 0.5f);
  while (acc >= STEP_US) {
    acc -= STEP_US;
    step();
  }
  for (int x = 0; x < W; x++)
    if (((x + fr) & 3) == 0) seaColumn(x);
  fr++;
}

// the sea and the foam at one LED, into bgr, bgg, bgb
inline void under(int x, int y) {
  const uint8_t* s = SEAL + (x * 128 + y) * 3;
  int r = s[0], g = s[1], b = s[2];
  const int w = wake[(x >> 1) * 64 + (y >> 1)];
  const int t = FT[((x & 15) << 4) | (y & 15)];
  if (w > t) {
    int a = (w - t) * 4;
    a = a > 255 ? 190 : (a * 190) >> 8;
    r += ((222 - r) * a) >> 8;
    g += ((240 - g) * a) >> 8;
    b += ((248 - b) * a) >> 8;
  }
  bgr = r;
  bgg = g;
  bgb = b;
}

inline void put(int x, int y, int r, int g, int b) {
  PFCanvas::setPixel(x, y, (uint8_t)r, (uint8_t)g, (uint8_t)b);
}

void drawBoat(int i) {
  const int al = balpha[i];
  if (al == 0) return;
  const int x0 = bx[i] >> 2;
  const int y0 = by[i] >> 2;
  const int th = bth[i];
  const int fx = SIN[th], fy = -cosq(th), rx = cosq(th), ry = SIN[th];
  const int sa = bsa[i];
  const int sgn = sa < 0 ? -1 : 1;
  const int asa = sa < 0 ? -sa : sa;
  const int aa = iabs(wrap(th - bphi[i]));

  // the spinnaker
  const int h = bspin[i];
  if (h > 12) {
    const int Lk = (2048 * h) >> 8;
    const int inv = (16 << 16) / Lk;
    const int U0 = 384;
    int sk = ((880 - aa) * 5) >> 2;
    sk = sk < 0 ? 0 : sk > 640 ? 640 : sk;
    const int cu = U0 + (Lk >> 1);
    const int kx = x0 + ((cu * fx) >> 14);
    const int ky = y0 + ((cu * fy) >> 14);
    const int* col = KC[bcol[i]];
    const int KR = 1500;
    const int xa = imax(0, (kx - KR) >> 8), xb = imin(W - 1, (kx + KR) >> 8);
    const int ya = imax(0, (ky - KR) >> 8), yb = imin(H - 1, (ky + KR) >> 8);
    for (int px = xa; px <= xb; px++) {
      const int dx = (px << 8) + 128 - x0;
      for (int py = ya; py <= yb; py++) {
        const int dy = (py << 8) + 128 - y0;
        const int u = (dx * fx + dy * fy) >> 14;
        if (u < U0 - 64 || u > U0 + Lk + 64) continue;
        const int v = (dx * rx + dy * ry) >> 14;
        int idx = ((u - U0) * inv) >> 16;
        idx = idx < 0 ? 0 : idx > 15 ? 15 : idx;
        const int hw = (KW[idx] * h) >> 8;
        const int vc = -sgn * ((sk * idx) >> 4);
        const int dv = v - vc;
        int cov = hw - iabs(dv) + 128;
        if (cov <= 0) continue;
        cov = cov > 256 ? 256 : cov;
        const int a = (cov * al) >> 8;
        under(px, py);
        // a lighter band down the middle
        const int lite = iabs(dv) * 3 < hw ? 64 : 0;
        const int cr = col[0] + (((255 - col[0]) * lite) >> 8);
        const int cg = col[1] + (((255 - col[1]) * lite) >> 8);
        const int cb = col[2] + (((255 - col[2]) * lite) >> 8);
        put(px, py, bgr + (((cr - bgr) * a) >> 8), bgg + (((cg - bgg) * a) >> 8), bgb + (((cb - bgb) * a) >> 8));
      }
    }
  }

  // the hull and the mainsail
  const int sinB = SIN[asa & 2047], cosB = cosq(asa);
  const int hscale = 256 - ((bheel[i] * 80) >> 8);
  const int HR = 1434;
  const int xa = imax(0, (x0 - HR) >> 8), xb = imin(W - 1, (x0 + HR) >> 8);
  const int ya = imax(0, (y0 - HR) >> 8), yb = imin(H - 1, (y0 + HR) >> 8);
  for (int px = xa; px <= xb; px++) {
    const int dx = (px << 8) + 128 - x0;
    for (int py = ya; py <= yb; py++) {
      const int dy = (py << 8) + 128 - y0;
      const int u = (dx * fx + dy * fy) >> 14;
      const int v = (dx * rx + dy * ry) >> 14;
      int covH = 0;
      if (u > -960 && u < 960) {
        const int hw = (HW[(u + 960) >> 7] * hscale) >> 8;
        covH = hw - iabs(v) + 128;
        covH = covH < 0 ? 0 : covH > 256 ? 256 : covH;
      }
      int covS = 0;
      const int pu = u - 230;
      const int pv = v * sgn;
      const int tau = (pu * -cosB + pv * sinB) >> 14;
      if (tau > -128 && tau < 1203) {
        const int o = (pu * sinB + pv * cosB) >> 14;
        int ti = (tau * 975) >> 16;
        ti = ti < 0 ? 0 : ti > 16 ? 16 : ti;
        const int hi = BELLY[ti];
        const int d = (o + 128 < hi - o ? o + 128 : hi - o) + 128;
        covS = d < 0 ? 0 : d > 256 ? 256 : d;
      }
      int covD = 0;
      if (u > -960 && u < 960) {
        const int vd = v - sgn * 358;
        covD = HW[(u + 960) >> 7] - iabs(vd) + 128;
        covD = covD < 0 ? 0 : covD > 256 ? 256 : covD;
      }
      if (covH <= 0 && covS <= 0 && covD <= 0) continue;
      under(px, py);
      int r = bgr, g = bgg, b = bgb;
      if (covD > 0) {
        const int k = 256 - ((((covD * 115) >> 8) * al) >> 8);
        r = (r * k) >> 8;
        g = (g * k) >> 8;
        b = (b * k) >> 8;
      }
      if (covS > 0) {
        const int a = (covS * al) >> 8;
        r += ((208 - r) * a) >> 8;
        g += ((234 - g) * a) >> 8;
        b += ((248 - b) * a) >> 8;
      }
      if (covH > 0) {
        const int a = (covH * al) >> 8;
        r += ((250 - r) * a) >> 8;
        g += ((252 - g) * a) >> 8;
        b += ((255 - b) * a) >> 8;
      }
      put(px, py, r, g, b);
    }
  }
}

void drawMark(int mx, int my, int al) {
  const int x0 = mx >> 2, y0 = my >> 2;
  const int xa = imax(0, (x0 - 1024) >> 8), xb = imin(W - 1, (x0 + 1024) >> 8);
  const int ya = imax(0, (y0 - 1024) >> 8), yb = imin(H - 1, (y0 + 1024) >> 8);
  for (int px = xa; px <= xb; px++) {
    const int dx = (px << 8) + 128 - x0;
    for (int py = ya; py <= yb; py++) {
      const int dy = (py << 8) + 128 - y0;
      const int k = (dx * dx + dy * dy) >> 9;
      if (k >= 1480) continue;
      const int c = (MC[k] * al) >> 8;
      if (c == 0) continue;
      const int s = MS[k];
      under(px, py);
      const int g = 112 + (((222 - 112) * s) >> 8), b = 10 + (((70 - 10) * s) >> 8);
      put(px, py, bgr + (((255 - bgr) * c) >> 8), bgg + (((g - bgg) * c) >> 8), bgb + (((b - bgb) * c) >> 8));
    }
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!primed) {
    PFCanvas::present();
    return;
  }
  // the sea, with foam where the wake is bright enough to show
  for (int x = 0; x < W; x++) {
    const uint8_t* s = SEAL + x * 128 * 3;
    const uint8_t* wc = wake + (x >> 1) * 64;
    const uint8_t* ft = FT + ((x & 15) << 4);
    for (int y = 0; y < H; y++, s += 3) {
      if (wc[y >> 1] <= ft[y & 15]) {
        put(x, y, s[0], s[1], s[2]);
      } else {
        under(x, y);
        put(x, y, bgr, bgg, bgb);
      }
    }
  }
  drawMark(m0x, m0y, 255);
  if (m1a > 0) drawMark(m1x, m1y, m1a);
  drawMark(g0x, gy, 255);
  drawMark(g1x, gy, 255);
  for (int i = 0; i < NB; i++) {
    int j = i;
    while (j > 0 && by[order[j - 1]] > by[i]) {
      order[j] = order[j - 1];
      j--;
    }
    order[j] = i;
  }
  for (int n = 0; n < NB; n++) drawBoat(order[n]);
  PFCanvas::present();
}
}  // namespace Regatta
