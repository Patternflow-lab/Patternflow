// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Fold Train
// Author:  patternflow-lab
// Lineage: Biot's buckling of a stiff layer in a viscous matrix (Maurice Biot, 1961, year from memory), the fold geometry of parasitic, similar and ptygmatic folds from structural geology texts; the inverse-map drawing and the pile that locks up and sinks original, pattern round 334
// Twin:    incoming/pattern-study/patterns/fold-train.js (the JavaScript is the source of truth)
//
// The device's copy of Fold Train, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. A LED does no float work and calls no libm after setup(). In a package
// it reads the main fold's profile, a second long fold and the small hinge
// folds, scales their sum by a row factor and reads the bed table at the
// shifted height: seven table reads and five multiplies, then three reads for
// the colour. Most rows lie in the 40-row blend between two packages and do the
// fold twice. The sums for each package (seven at most, six at the opening)
// are float and run once a frame in update(): wavelength, height, tilt and the
// 64 column phases of three fold trains, with one sqrtf for each package.
// setup() builds a 512-step cosine, the chevron and box fold profiles, a hinge
// envelope and 33 wavelength factors. The 3 KB bed table is rebuilt only when a
// package is added or Strata moves, and each package's 512-step profile mix only
// when Stiffness moves or the package tightens a step. The statics come to
// about 18 KB. The clocks are microseconds in 32-bit integers, and each package
// draws five 32-bit random numbers, the same draws in the same order as the
// JavaScript's Math.random().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace FoldTrain {
const char* NAME = "Fold Train";
const char* const KNOB_LABELS[4] = {"Stiffness", "Squeeze", "Shear", "Strata"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int NP = 7;
constexpr int32_t Q24 = 16777216;
constexpr int32_t TAU_US = 16000000;
constexpr int32_t TAU2_US = 220000000;
constexpr int32_t SINK_US = 16000000;
constexpr int32_t LOCK = 15099494;
constexpr float TRANS = 40.0f;

// knobs, opening where the Lab opens them
float stiffness = 0.0f;
float squeeze = 2.0f;
float shear = 0.0f;
float strata = 0.06f;

int16_t COS[512];   // Q14, the round fold profile
int16_t PC[512];    // the chevron
int16_t PB[512];    // the box fold
uint8_t ENV[512];   // hinge envelope of the small folds
float FR[33];       // wavelength factor (ratio / 6)^(1/3) across Stiffness
float MXC = 0.64f, MXB = 2.0f;

constexpr uint8_t PAL[9][3] = {
  {226, 216, 192}, {206, 178, 128}, {150, 164, 172},
  {180, 140, 76}, {140, 70, 50}, {94, 48, 46}, {84, 104, 120}, {50, 54, 68},
  {72, 140, 130},
};
constexpr int LUM[9] = {220, 180, 168, 135, 90, 58, 105, 50, 120};
constexpr int SOFT[5] = {3, 4, 5, 6, 7};
constexpr int HARD[4] = {0, 1, 0, 2};

// the pile, newest package first
int n = 0;
uint32_t seed[NP];
int top[NP], hgt[NP], phi[NP], phi2[NP], phi3[NP], jit[NP], hc[NP];
int soff[NP], r2q[NP], a2q[NP], psi[NP], lamM[NP], ef[NP], vel[NP];
int32_t prog[NP], prog2[NP];
float pd1[NP], pd2[NP], pd3[NP];
uint8_t tab[1024 * 3];
int stq = -1;
int16_t pt[NP * 512];
int ptKey[NP];
int16_t x1[NP * FRAME_W], x2[NP * FRAME_W], x3[NP * FRAME_W];
float sinkFrom = 0.0f, sinkTo = 0.0f;
int32_t sinkT = 0;
bool sinking = false;
int k1q = 16;
float emax = 0.45f;
float k3v = 0.0f;
int sink16 = 0;
// per package, this frame
int a16[NP], b16[NP], c16[NP];
float gam[NP], qt[NP], qt2[NP], qt3[NP], qm[NP], mid[NP], bot[NP];

inline uint32_t xs(uint32_t r) {
  r ^= r << 13;
  r ^= r >> 17;
  r ^= r << 5;
  return r;
}

inline float clampf(float v, float lo, float hi) { return v < lo ? lo : v > hi ? hi : v; }
inline float smoothstep(float a, float b, float v) {
  const float t = clampf((v - a) / (b - a), 0.0f, 1.0f);
  return t * t * (3.0f - 2.0f * t);
}
inline float wrap512(float v) { return v >= 512.0f ? v - 512.0f : v < 0.0f ? v + 512.0f : v; }

// A package's own fields: five random draws in a fixed order, the rest from its seed.
inline void makePkg(int i) {
  seed[i] = esp_random() | 1u;
  phi[i] = (int)(esp_random() >> 23);
  jit[i] = 200 + (int)(esp_random() >> 25);
  hgt[i] = 40 + (int)(esp_random() >> 28);
  phi2[i] = (int)(esp_random() >> 23);
  const uint32_t h1 = xs(seed[i] ^ 0x9e3779b9u);
  const uint32_t h2 = xs(h1);
  const uint32_t h3 = xs(h2);
  soff[i] = (int)((h1 >> 24) % 13u) - 6;
  r2q[i] = 29 + (int)(((h1 >> 16) & 255u) >> 4);
  a2q[i] = 77 + (int)((((h1 >> 8) & 255u) * 51u) >> 8);
  phi3[i] = (int)(h2 >> 23);
  psi[i] = (int)((h2 >> 14) & 511u);
  lamM[i] = 36 + (int)(h2 & 63u);
  ef[i] = 128 + (int)(((h3 >> 24) * 179u) >> 8);
  vel[i] = (int)(h3 & 255u) - 128;
  pd1[i] = 0.0f;
  pd2[i] = 0.0f;
  pd3[i] = 0.0f;
}

// The beds of package p from its seed and the Strata step, written into the ring
// of half-LED steps. `below` is the colour of the bed under it, which this
// package's last bed must not match; returns its own first bed's colour.
int fillPkg(int p, int below) {
  uint32_t r = seed[p];
  const int Hh = hgt[p] * 2;
  const int nC = 1 + ((stq * 9) >> 6);
  const int hc0 = 20 - ((stq * 95) >> 8);
  int cth[5] = {0, 0, 0, 0, 0};
  int sumC = 0, hmax = 0;
  for (int i = 0; i < nC; i++) {
    r = xs(r);
    const int t = (hc0 * (13 + (int)(r >> 29))) >> 4;
    cth[i] = t;
    sumC += t;
    if (t > hmax) hmax = t;
  }
  hc[p] = hmax;
  const int M = Hh - sumC;
  int gw[6] = {0, 0, 0, 0, 0, 0};
  int wsum = 0;
  for (int g = 0; g <= nC; g++) {
    r = xs(r);
    gw[g] = 2 + (int)(r >> 30);
    wsum += gw[g];
  }
  // the beds from the top: start, end, colour, hard
  int bs[32], be[32], bc[32];
  bool bh[32];
  int nb = 0, pos = 0, used = 0;
  for (int g = 0; g <= nC; g++) {
    const int G = g < nC ? (M * gw[g]) / wsum : M - used;
    used += G;
    const int m = G < 14 ? 1 : G < 28 ? 2 : 3;
    int done = 0;
    for (int k = 0; k < m; k++) {
      const int t = k == m - 1 ? G - done : G / m;
      done += t;
      bs[nb] = pos;
      be[nb] = pos + t;
      bh[nb] = false;
      nb++;
      pos += t;
    }
    if (g < nC) {
      bs[nb] = pos;
      be[nb] = pos + cth[g];
      bh[nb] = true;
      nb++;
      pos += cth[g];
    }
  }
  int prev = -1;
  for (int k = 0; k < nb; k++) {
    int c;
    if (bh[k]) {
      r = xs(r);
      c = HARD[r >> 30];
    } else {
      r = xs(r);
      c = SOFT[r % 5u];
      for (int tries = 0; tries < 5; tries++) {
        const bool clashPrev = prev >= 0 && (c == prev || abs(LUM[c] - LUM[prev]) < 40);
        const bool clashBelow = k == nb - 1 && below >= 0 && (c == below || abs(LUM[c] - LUM[below]) < 40);
        if (!clashPrev && !clashBelow) break;
        c = SOFT[(c - 3 + 1) % 5];
      }
    }
    bc[k] = c;
    prev = c;
  }
  r = xs(r);
  if ((int)(r >> 28) < 14) {
    r = xs(r);
    const int k = (int)(r % (uint32_t)nb);
    if (!bh[k] && k > 0 && k < nb - 1) bc[k] = 8;
  }
  const int base = top[p] * 2;
  for (int k = 0; k < nb; k++) {
    const int a = bs[k], b = be[k];
    const uint8_t* col = PAL[bc[k]];
    const bool hard = bh[k];
    // a thick bed gets a faint bedding line somewhere in its middle
    int lam = -1;
    if (b - a >= 12) {
      r = xs(r);
      lam = a + (((b - a) * (5 + (int)(r >> 30))) >> 4);
    }
    for (int t = a; t < b; t++) {
      const int tt = ((t - a) * 256) / (b - a);
      int shade = 280 - ((tt * 48) >> 8);
      if (hard) {
        shade = (shade * 230) >> 8;
        if (t - a < 2 || b - 1 - t < 2) shade = (shade * 141) >> 8;
      }
      if (t == lam) shade = (shade * 214) >> 8;
      uint8_t* o = tab + ((base + t) & 1023) * 3;
      for (int c = 0; c < 3; c++) {
        const int v = (col[c] * shade) >> 8;
        o[c] = (uint8_t)(v > 255 ? 255 : v);
      }
    }
  }
  return bc[0];
}

// Every package into the ring, the lowest first, then the ring softened one step either way.
void fillRing() {
  int below = -1;
  for (int p = n - 1; p >= 0; p--) below = fillPkg(p, below);
  const int p0r = tab[0], p0g = tab[1], p0b = tab[2];
  int a = tab[1023 * 3], b = tab[1023 * 3 + 1], c = tab[1023 * 3 + 2];
  for (int i = 0; i < 1024; i++) {
    uint8_t* o = tab + i * 3;
    const int nx = (i + 1) & 1023;
    const int nr = nx == 0 ? p0r : tab[nx * 3];
    const int ng = nx == 0 ? p0g : tab[nx * 3 + 1];
    const int nbl = nx == 0 ? p0b : tab[nx * 3 + 2];
    const int r0 = o[0], g0 = o[1], b0 = o[2];
    o[0] = (uint8_t)((a + 2 * r0 + nr) >> 2);
    o[1] = (uint8_t)((b + 2 * g0 + ng) >> 2);
    o[2] = (uint8_t)((c + 2 * b0 + nbl) >> 2);
    a = r0;
    b = g0;
    c = b0;
  }
  for (int i = 0; i < NP; i++) ptKey[i] = -1;
}

constexpr int32_t INIT_PROG[6] = {4194304, 10401873, Q24, Q24, Q24, Q24};
constexpr int32_t INIT_PROG2[6] = {0, 1342177, 5033164, 8388608, 11744051, 15099494};

void start() {
  n = 6;
  int tp = -24;
  for (int i = 0; i < 6; i++) {
    makePkg(i);
    top[i] = tp;
    tp += hgt[i];
    prog[i] = INIT_PROG[i];
    prog2[i] = INIT_PROG2[i];
  }
  stq = 17;
  fillRing();
}

// The youngest package has locked: a flat one above it, and the whole pile sinks by its thickness.
void settle() {
  const int keep = n < NP ? n : NP - 1;
  for (int i = keep - 1; i >= 0; i--) {
    seed[i + 1] = seed[i];
    top[i + 1] = top[i];
    hgt[i + 1] = hgt[i];
    phi[i + 1] = phi[i];
    phi2[i + 1] = phi2[i];
    phi3[i + 1] = phi3[i];
    jit[i + 1] = jit[i];
    hc[i + 1] = hc[i];
    soff[i + 1] = soff[i];
    r2q[i + 1] = r2q[i];
    a2q[i + 1] = a2q[i];
    psi[i + 1] = psi[i];
    lamM[i + 1] = lamM[i];
    ef[i + 1] = ef[i];
    vel[i + 1] = vel[i];
    pd1[i + 1] = pd1[i];
    pd2[i + 1] = pd2[i];
    pd3[i + 1] = pd3[i];
    prog[i + 1] = prog[i];
    prog2[i + 1] = prog2[i];
  }
  n = keep + 1;
  const int above = top[1];
  makePkg(0);
  top[0] = above - hgt[0];
  prog[0] = 1677721;
  prog2[0] = 0;
  sinkFrom = sinkTo;
  sinkTo += (float)hgt[0];
  sinkT = 0;
  sinking = true;
  fillRing();
}

// The profile a table is cut from: 0 the triangle wave, 1 the box fold (the cosine clipped), crests at 0.
inline float profileAt(int mode, int k) {
  k &= 511;
  if (mode == 0) {
    const float f = (float)k / 512.0f;
    return 1.0f - 4.0f * (f < 0.5f ? f : 1.0f - f);
  }
  const float b = 2.0f * (float)COS[k] / 16384.0f;
  return b < -1.0f ? -1.0f : b > 1.0f ? 1.0f : b;
}

inline float smoothAt(int mode, int i, int r) {
  float s = 0.0f;
  for (int j = -r; j <= r; j++) s += profileAt(mode, i + j);
  return s / (float)(2 * r + 1);
}

// A profile smoothed by a moving average of radius r and brought back to a peak of 1 in Q14;
// returns its steepest slope per radian.
float smoothTable(int mode, int r, int16_t* dst) {
  float m = 0.0f;
  for (int i = 0; i < 512; i++) {
    const float v = smoothAt(mode, i, r);
    const float a = v < 0.0f ? -v : v;
    if (a > m) m = a;
  }
  for (int i = 0; i < 512; i++) dst[i] = (int16_t)PFMath::ifloor(smoothAt(mode, i, r) / m * 16384.0f + 0.5f);
  int sl = 0;
  for (int i = 0; i < 512; i++) {
    const int d = abs((int)dst[(i + 1) & 511] - (int)dst[(i + 511) & 511]) / 2;
    if (d > sl) sl = d;
  }
  return (float)sl * 512.0f / TWO_PI / 16384.0f;
}

void setup() {
  for (int i = 0; i < 512; i++) COS[i] = (int16_t)PFMath::ifloor(cosf((float)i * (TWO_PI / 512.0f)) * 16384.0f + 0.5f);
  MXC = smoothTable(0, 22, PC);
  MXB = smoothTable(1, 8, PB);
  for (int i = 0; i < 512; i++)
    ENV[i] = (uint8_t)PFMath::ifloor(255.0f * (0.15f + 0.85f * (0.5f + 0.5f * ((float)COS[(2 * i) & 511] / 16384.0f))) + 0.5f);
  for (int i = 0; i < 33; i++) FR[i] = powf((4.0f * powf(15.0f, (float)i / 32.0f)) / 6.0f, 1.0f / 3.0f);
}

// This frame's numbers for every package: fold size and wavelength from the squeeze,
// the profile mix, the tilt, the sideways drift.
void derive(int32_t us) {
  float sink = sinkTo;
  if (sinking) {
    const float t = (float)sinkT / (float)SINK_US;
    sink = sinkFrom + (sinkTo - sinkFrom) * t * t * (3.0f - 2.0f * t);
  }
  sink16 = PFMath::ifloor(sink * 16.0f + 0.5f);
  const float dt = (float)us / 1000000.0f;
  for (int p = 0; p < n; p++) {
    const float pr = (float)prog[p] / (float)Q24;
    const float pr2 = (float)prog2[p] / (float)Q24;
    float e = 0.02f + ((emax * (float)ef[p]) / 256.0f) * (pr + 0.25f * pr2);
    if (e > 0.86f) e = 0.86f;
    float lam0 = 4.0f * ((float)hc[p] * 0.5f) * FR[k1q];
    lam0 = (lam0 < 14.0f ? 14.0f : lam0 > 66.0f ? 66.0f : lam0) * ((float)jit[p] / 256.0f);
    const float lam = lam0 * (1.0f - 0.5f * e);
    const float ptv = smoothstep(0.58f, 0.82f, e);
    float A = 0.2f * lam0 * sqrtf(e * (2.0f - e)) * (1.0f + 0.8f * ptv);
    if (A > 15.0f) A = 15.0f;
    const int ptq = PFMath::ifloor(ptv * 15.99f);
    const float pf = (float)ptq / 15.0f;
    // this package's fold profile: the Stiffness step moved a little by its own offset, rounder as it tightens
    int kq = k1q + soff[p];
    kq = kq < 0 ? 0 : kq > 32 ? 32 : kq;
    const float u = (float)kq / 32.0f;
    float wR = 0.0f, wC = 0.0f, wB = 0.0f;
    if (u <= 0.75f) {
      wC = u / 0.75f;
      wR = 1.0f - wC;
    } else {
      wB = (u - 0.75f) / 0.25f;
      wC = 1.0f - wB;
    }
    const int w8R = PFMath::ifloor(256.0f * (wR + pf * (1.0f - wR)) + 0.5f);
    const int w8C = PFMath::ifloor(256.0f * wC * (1.0f - pf) + 0.5f);
    const int w8B = 256 - w8R - w8C;
    const int key = kq * 16 + ptq;
    if (ptKey[p] != key) {
      ptKey[p] = key;
      int16_t* o = pt + p * 512;
      for (int i = 0; i < 512; i++) o[i] = (int16_t)((w8R * COS[i] + w8C * PC[i] + w8B * PB[i]) >> 8);
    }
    const float mx = ((float)w8R + (float)w8C * MXC + (float)w8B * MXB) / 256.0f;
    const float qr = 6.2831853f / lam;
    const float a2 = (float)a2q[p] / 256.0f;
    const float r2 = (float)r2q[p] / 16.0f;
    const float cap = 1.0f / (A * qr * (mx + a2 / r2) + 0.001f);
    gam[p] = k3v * (cap < 0.9f ? cap : 0.9f);
    a16[p] = PFMath::ifloor(A * 16.0f + 0.5f);
    c16[p] = PFMath::ifloor(a2 * A * 16.0f + 0.5f);
    const float pa = smoothstep(0.3f, 0.55f, e);
    b16[p] = PFMath::ifloor(0.22f * A * pa * 16.0f + 0.5f);
    qt[p] = 512.0f / lam;
    qt3[p] = 512.0f / (lam * r2);
    qt2[p] = (512.0f / 9.0f) / (((float)jit[p] / 256.0f) * (1.0f - 0.25f * e));
    qm[p] = 512.0f / (float)lamM[p];
    mid[p] = (float)top[p] + (float)hgt[p] * 0.5f + sink;
    bot[p] = (float)(top[p] + hgt[p]) + sink;
    // each fold train slides sideways at its package's own pace, as a phase kept from one frame to the next
    const float v = ((float)vel[p] / 320.0f) * dt;
    pd1[p] = wrap512(pd1[p] + qt[p] * v);
    pd2[p] = wrap512(pd2[p] + qt2[p] * v);
    pd3[p] = wrap512(pd3[p] + qt3[p] * v);
    const int o1 = phi[p] + PFMath::ifloor(pd1[p]);
    const int o2 = phi2[p] + PFMath::ifloor(pd2[p]);
    const int o3 = phi3[p] + PFMath::ifloor(pd3[p]);
    for (int x = 0; x < FRAME_W; x++) {
      const float dx = (float)x + 0.5f - 32.0f;
      x1[p * FRAME_W + x] = (int16_t)((PFMath::ifloor(qt[p] * dx) + o1) & 511);
      x2[p * FRAME_W + x] = (int16_t)((PFMath::ifloor(qt2[p] * dx) + o2) & 511);
      x3[p * FRAME_W + x] = (int16_t)((PFMath::ifloor(qt3[p] * dx) + o3) & 511);
    }
  }
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &stiffness, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &squeeze, 0.0f, 3.0f, 3.0f / 48.0f);
  PFParams::apply(input, 2, &shear, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &strata, -1.0f, 1.0f, 2.0f / 48.0f);
  k3v = shear;
  k1q = PFMath::ifloor(((stiffness + 1.0f) / 2.0f) * 32.0f + 0.5f);
  emax = 0.08f + (0.54f * squeeze) / 3.0f;
  const int sq = PFMath::ifloor(((strata + 1.0f) / 2.0f) * 32.0f + 0.5f);
  if (n == 0) start();
  if (sq != stq) {
    stq = sq;
    fillRing();
  }

  const int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  for (int p = 0; p < n; p++) {
    prog[p] += (int32_t)(((int64_t)(Q24 - prog[p]) * us) / TAU_US);
    prog2[p] += (int32_t)(((int64_t)(Q24 - prog2[p]) * us) / TAU2_US);
  }
  if (sinking) {
    sinkT += us;
    if (sinkT >= SINK_US) {
      sinkT = SINK_US;
      sinking = false;
    }
  } else if (prog[0] >= LOCK) {
    settle();
  }
  derive(us);
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (n == 0) {
    PFCanvas::present();
    return;
  }
  int j = 0;
  for (int y = 0; y < FRAME_H; y++) {
    const float yc = (float)y + 0.5f;
    while (j < n - 1 && yc >= bot[j] + TRANS / 2.0f) j++;
    int wq = 0;
    if (j < n - 1 && yc > bot[j] - TRANS / 2.0f) {
      const float t = (yc - (bot[j] - TRANS / 2.0f)) / TRANS;
      wq = (int)(t * t * (3.0f - 2.0f * t) * 256.0f);
    }
    const int pa = j;
    const int pb = j + 1 < n ? j + 1 : j;
    const float dya = yc - mid[pa];
    const float dyb = yc - mid[pb];
    const int ra1 = PFMath::ifloor(qt[pa] * gam[pa] * dya);
    const int ra2 = PFMath::ifloor(qt2[pa] * gam[pa] * dya);
    const int ra3 = PFMath::ifloor(qt3[pa] * gam[pa] * dya);
    const int rb1 = PFMath::ifloor(qt[pb] * gam[pb] * dyb);
    const int rb2 = PFMath::ifloor(qt2[pb] * gam[pb] * dyb);
    const int rb3 = PFMath::ifloor(qt3[pb] * gam[pb] * dyb);
    const int ga = 256 + ((COS[(psi[pa] + PFMath::ifloor(qm[pa] * dya)) & 511] * 90) >> 14);
    const int gb = 256 + ((COS[(psi[pb] + PFMath::ifloor(qm[pb] * dyb)) & 511] * 90) >> 14);
    const int16_t* pta = pt + pa * 512;
    const int16_t* ptb = pt + pb * 512;
    const int16_t* xa1 = x1 + pa * FRAME_W;
    const int16_t* xa2 = x2 + pa * FRAME_W;
    const int16_t* xa3 = x3 + pa * FRAME_W;
    const int16_t* xb1 = x1 + pb * FRAME_W;
    const int16_t* xb2 = x2 + pb * FRAME_W;
    const int16_t* xb3 = x3 + pb * FRAME_W;
    const int aa = a16[pa], ba = b16[pa], ca = c16[pa];
    const int ab = a16[pb], bb = b16[pb], cb = c16[pb];
    for (int x = 0; x < FRAME_W; x++) {
      const int i1 = (xa1[x] + ra1) & 511;
      int d = (aa * pta[i1] + ca * COS[(xa3[x] + ra3) & 511]) >> 14;
      d = (d * ga) >> 8;
      if (ba) d += (((ba * ENV[i1]) >> 8) * COS[(xa2[x] + ra2) & 511]) >> 14;
      if (wq) {
        const int j1 = (xb1[x] + rb1) & 511;
        int d2 = (ab * ptb[j1] + cb * COS[(xb3[x] + rb3) & 511]) >> 14;
        d2 = (d2 * gb) >> 8;
        if (bb) d2 += (((bb * ENV[j1]) >> 8) * COS[(xb2[x] + rb2) & 511]) >> 14;
        d = (d * (256 - wq) + d2 * wq) >> 8;
      }
      const int Y16 = y * 16 + 8 - d - sink16;
      const uint8_t* o = tab + ((Y16 >> 3) & 1023) * 3;
      PFCanvas::setPixel(x, y, o[0], o[1], o[2]);
    }
  }
  PFCanvas::present();
}
}  // namespace FoldTrain
