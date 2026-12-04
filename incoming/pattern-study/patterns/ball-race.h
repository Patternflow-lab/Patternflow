// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Ball Race
// Author:  patternflow-lab
// Lineage: the radial ball bearing seen down its axis, the cage turning at half the inner ring's speed (standard bearing kinematics); the sphere shading, the eccentric clearance and the drawing original, pattern round 343
// Twin:    incoming/pattern-study/patterns/ball-race.js (the JavaScript is the source of truth)
//
// The device's copy of Ball Race, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. The state is clocks, so nothing is stepped and nothing can drift. A
// frame is built in a 24 KB buffer from PFMem in three passes. The housing and
// the rings take a LED two or three multiplies in the race and about a dozen on
// a ring edge (the distance to a circle is the difference of squared radii over
// twice the radius, so there is no square root), the pits and rivets are small
// sprites, each ball's shadow is a 64 by 64 template read only over the rows
// and columns where it is not clear, and each ball is painted over its own
// box: a table read for the surface normal and one for the mirror, nine
// multiplies to turn the normal into the ball's own coordinates, and a few
// compares for its marks. A ball's rotation is one 3 by 3 matrix in Q14 per
// frame, built from a 4096-step sine. setup() builds that sine, the 32 by 32
// normal and mirror tables, the shadow, two colour ramps and some small
// profiles, the only libm calls in the file. The statics come to about 27 KB.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace BallRace {
const char* NAME = "Ball Race";
const char* const KNOB_LABELS[4] = {"Balls", "Rows", "Skid", "Squeeze"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int LX = -9339, LY = -13435;  // towards the lamp, Q14

// knobs, opening where the Lab opens them pulled into their ranges
float ballsK = 6.0f;
float rowsK = 2.0f;
float skidK = 0.0f;
float squeezeK = 0.06f;

// tables
int16_t SIN[4096];        // Q14, 4096 steps a turn
uint8_t STEEL[768];       // blued steel ramp, 0..255 to RGB
uint8_t BRASS[768];
int16_t NRM[32 * 32 * 3]; // the ball's surface normal by cell, Q14
uint8_t ENV[32 * 32 * 3]; // what a mirror shows there
int32_t RBF[17], AMP16[17], GAP16[17];
uint8_t AOS[64 * 64];  // a ball's shadow over a box 2.2 radii each way
uint8_t AOL[64], AOR[64];  // where each row of it starts and stops
int AOJ0, AOJ1;            // and which rows it spans
uint8_t CHP[16];
uint8_t BRA[64];
int16_t BRL[64];
int16_t GX[64], GY[128];
int32_t DXS[64];

const int32_t RING_K[3] = {517, -443, 605};
const int32_t WHIRL_K[3] = {187, -148, 226};
const int32_t AUX_K[6] = {222, -328, 1161, 367, 810, 240};

// state: clocks
int nB = 0, nRows = 0, skid16 = 0, sq16 = 0;
uint32_t pR[3] = {0x2545f491u, 0x7a3b9c15u, 0x1d872b41u};
uint32_t pC[3] = {0x13579bdfu, 0x6c8e2f10u, 0x3a4b5c6du};
uint32_t pS[3] = {0x0badf00du, 0x5eed1234u, 0x2f1e3d4cu};
uint32_t pW[3] = {0x40000000u, 0xb0000000u, 0x78000000u};
uint32_t aux[6] = {0x31415926u, 0x27182818u, 0x16180339u, 0x14142135u, 0x17320508u, 0x22360679u};
// geometry in eighths of an LED
int cy8[3];
int roo8 = 0, roi8 = 0, rb8 = 0, rc8 = 0, ri8n = 0, kcr = 0, rq8 = 0;
uint8_t rowk[128];
int32_t dys[128];
// per frame
int32_t bx[48], by[48], mat[48 * 9];
int ecx[3], ecy[3], ccx[3], ccy[3];
uint8_t* fb = nullptr;  // the frame being built, 64 by 128 by 3, from PFMem

inline int clampi(int v, int a, int b) { return v < a ? a : v > b ? b : v; }
inline int cosq(int i) { return SIN[(i + 1024) & 4095]; }
inline float clampf(float v, float a, float b) { return v < a ? a : v > b ? b : v; }
inline float mixf(float a, float b, float t) { return a + (b - a) * t; }
inline float sstepf(float a, float b, float x) {
  const float t = clampf((x - a) / (b - a), 0.0f, 1.0f);
  return t * t * (3.0f - 2.0f * t);
}

void buildRamp(uint8_t* out, const int (*pts)[4], int np) {
  for (int i = 0; i < 256; i++) {
    int k = 0;
    while (k < np - 2 && i > pts[k + 1][0]) k++;
    const float t = clampf((float)(i - pts[k][0]) / (float)(pts[k + 1][0] - pts[k][0]), 0.0f, 1.0f);
    for (int c = 0; c < 3; c++)
      out[i * 3 + c] = (uint8_t)PFMath::ifloor((float)pts[k][c + 1] + (float)(pts[k + 1][c + 1] - pts[k][c + 1]) * t + 0.5f);
  }
}

void setup() {
  for (int i = 0; i < 4096; i++)
    SIN[i] = (int16_t)PFMath::ifloor(sinf((float)i * (TWO_PI / 4096.0f)) * 16384.0f + 0.5f);
  {
    static const int S[6][4] = {{0, 3, 4, 7}, {40, 14, 20, 30}, {90, 42, 58, 80}, {150, 96, 120, 146}, {210, 176, 198, 218}, {255, 240, 246, 252}};
    static const int B[5][4] = {{0, 6, 3, 1}, {60, 70, 38, 8}, {130, 160, 100, 24}, {200, 236, 176, 66}, {255, 255, 238, 172}};
    buildRamp(STEEL, S, 6);
    buildRamp(BRASS, B, 5);
  }
  const float RAD = 180.0f / 3.14159265f;
  for (int j = 0; j < 32; j++)
    for (int i = 0; i < 32; i++) {
      float u = ((float)i + 0.5f) / 16.0f - 1.0f;
      float v = ((float)j + 0.5f) / 16.0f - 1.0f;
      const float q = sqrtf(u * u + v * v);
      if (q > 0.996f) {
        u *= 0.996f / q;
        v *= 0.996f / q;
      }
      const float nzq = 1.0f - u * u - v * v;
      const float nz = sqrtf(nzq > 0.0f ? nzq : 0.0f);
      const int o = (j * 32 + i) * 3;
      NRM[o] = (int16_t)PFMath::ifloor(u * 16384.0f + 0.5f);
      NRM[o + 1] = (int16_t)PFMath::ifloor(v * 16384.0f + 0.5f);
      NRM[o + 2] = (int16_t)PFMath::ifloor(nz * 16384.0f + 0.5f);
      // the line of sight (0, 0, 1) reflected in this normal; the room's up is tipped 24 degrees towards the viewer
      const float rx = 2.0f * nz * u, ry = 2.0f * nz * v, rz = 2.0f * nz * nz - 1.0f;
      const float up = -ry * 0.9135f + rz * 0.4067f;
      const float rz2 = rz * 0.9135f + ry * 0.4067f;
      const float yaw = atan2f(rx, rz2) * RAD;
      const float pitch = asinf(clampf(up, -1.0f, 1.0f)) * RAD;
      const float front = 0.55f + 0.45f * sstepf(-0.1f, 0.28f, rz2);
      float R, G, B;
      if (up > 0.0f) {
        const float t = sqrtf(up);
        R = mixf(190.0f, 70.0f, t); G = mixf(208.0f, 88.0f, t); B = mixf(230.0f, 120.0f, t);
      } else {
        const float s = sstepf(0.0f, 1.0f, -up);
        R = mixf(128.0f, 34.0f, s); G = mixf(112.0f, 30.0f, s); B = mixf(100.0f, 32.0f, s);
      }
      R *= front; G *= front; B *= front;
      const float box = sstepf(-100.0f, -92.0f, yaw) * (1.0f - sstepf(-26.0f, -18.0f, yaw)) * sstepf(12.0f, 20.0f, pitch) * (1.0f - sstepf(60.0f, 68.0f, pitch));
      R = mixf(R, 255.0f, box); G = mixf(G, 252.0f, box); B = mixf(B, 244.0f, box);
      const float dyaw = yaw - 62.0f, dpit = pitch - 6.0f;
      const float dd = sqrtf(dyaw * dyaw + dpit * dpit);
      const float core = 1.0f - sstepf(5.0f, 11.0f, dd);
      const float glow = (1.0f - sstepf(8.0f, 46.0f, dd)) * 0.55f;
      R = mixf(R, 255.0f, glow); G = mixf(G, 150.0f, glow); B = mixf(B, 42.0f, glow);
      R = mixf(R, 255.0f, core); G = mixf(G, 236.0f, core); B = mixf(B, 176.0f, core);
      const float rim = (1.0f - nz) * (1.0f - nz) * (1.0f - nz) * 0.85f;
      const float lit = q > 0.01f ? 0.5f + (0.5f * (-0.57f * u - 0.82f * v)) / q : 0.5f;
      R = mixf(R, mixf(44.0f, 160.0f, lit), rim); G = mixf(G, mixf(56.0f, 180.0f, lit), rim); B = mixf(B, mixf(78.0f, 206.0f, lit), rim);
      ENV[o] = (uint8_t)clampi(PFMath::ifloor(R + 0.5f), 0, 255);
      ENV[o + 1] = (uint8_t)clampi(PFMath::ifloor(G + 0.5f), 0, 255);
      ENV[o + 2] = (uint8_t)clampi(PFMath::ifloor(B + 0.5f), 0, 255);
    }
  for (int n = 6; n <= 16; n++) {
    const float s = sinf(3.14159265f / (float)n);
    float f = (0.8f * s) / (1.0f + s);
    if (f > 0.3f) f = 0.3f;
    RBF[n] = PFMath::ifloor(f * 16384.0f + 0.5f);
    const float gap = 1.0f / (float)n - asinf(f / (1.0f - f)) / 3.14159265f;
    GAP16[n] = PFMath::ifloor(gap * 65536.0f + 0.5f);
    AMP16[n] = PFMath::ifloor((0.7f * gap * 65536.0f) / (2.0f * s) + 0.5f);
  }
  for (int j = 0; j < 64; j++)
    for (int i = 0; i < 64; i++) {
      const float x = (((float)i + 0.5f) / 32.0f - 1.0f) * 2.2f, y = (((float)j + 0.5f) / 32.0f - 1.0f) * 2.2f;
      const float d = sqrtf(x * x + y * y);
      const float t = clampf((sqrtf((x - 0.1875f) * (x - 0.1875f) + (y - 0.3125f) * (y - 0.3125f)) - 1.0f) / 0.8f, 0.0f, 1.0f);
      AOS[j * 64 + i] = d < 0.85f ? 0 : (uint8_t)PFMath::ifloor(228.0f * (1.0f - t) * (1.0f - t) + 0.5f);
    }
  AOJ0 = 63;
  AOJ1 = 0;
  for (int j = 0; j < 64; j++) {
    AOL[j] = 63;
    AOR[j] = 0;
    for (int i = 0; i < 64; i++)
      if (AOS[j * 64 + i]) {
        if (i < AOL[j]) AOL[j] = (uint8_t)i;
        AOR[j] = (uint8_t)i;
        if (j < AOJ0) AOJ0 = j;
        AOJ1 = j;
      }
  }
  for (int i = 0; i < 16; i++) {
    const float t = 1.0f - (float)i / 12.0f;
    CHP[i] = i < 12 ? (uint8_t)PFMath::ifloor(130.0f * t * t + 0.5f) : 0;
  }
  for (int i = 0; i < 64; i++) {
    const float t = ((float)i - 31.5f) / 31.5f;
    const float s = 1.0f - t * t;
    BRA[i] = (uint8_t)PFMath::ifloor(56.0f + 80.0f * sqrtf(s > 0.0f ? s : 0.0f) + 0.5f);
    BRL[i] = (int16_t)PFMath::ifloor(70.0f * t + 0.5f);
  }
  for (int x = 0; x < 64; x++) {
    GX[x] = (int16_t)(10 - ((x * 20) >> 6));
    DXS[x] = (8 * x + 4 - 256) * (8 * x + 4 - 256);
  }
  for (int y = 0; y < 128; y++) GY[y] = (int16_t)(12 - ((y * 24) >> 7));
  if (!fb) fb = (uint8_t*)PFMem::alloc(FRAME_W * FRAME_H * 3);
  nB = 0;
  nRows = 0;
}

// a count of balls and of bearings: the sizes, the centres, and which bearing each row of LEDs is in
void geom(int n, int rows) {
  nB = n;
  nRows = rows;
  if (rows == 1) {
    cy8[0] = 512;
  } else if (rows == 2) {
    cy8[0] = 256;
    cy8[1] = 768;
  } else {
    cy8[0] = 171;
    cy8[1] = 512;
    cy8[2] = 853;
  }
  roo8 = rows == 3 ? 164 : rows == 2 ? 240 : 480;
  roi8 = roo8 - (rows == 3 ? 16 : rows == 2 ? 24 : 28);
  rb8 = (roi8 * RBF[n]) >> 14;
  rc8 = roi8 - rb8;
  ri8n = roi8 - 2 * rb8;
  kcr = (ri8n * 65536) / (2 * rc8);
  rq8 = (rc8 * 256) / rb8;
  for (int y = 0; y < FRAME_H; y++) {
    const int yc = 8 * y + 4;
    int k = 0;
    for (int j = 1; j < rows; j++) {
      const int a = yc - cy8[j], b = yc - cy8[k];
      if ((a < 0 ? -a : a) < (b < 0 ? -b : b)) k = j;
    }
    rowk[y] = (uint8_t)k;
    dys[y] = (yc - cy8[k]) * (yc - cy8[k]);
  }
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &ballsK, 6.0f, 16.0f, 10.0f / 48.0f);
  PFParams::apply(input, 1, &rowsK, 1.0f, 3.0f, 2.0f / 48.0f);
  PFParams::apply(input, 2, &skidK, 0.0f, 1.0f, 1.0f / 48.0f);
  PFParams::apply(input, 3, &squeezeK, 0.0f, 1.0f, 1.0f / 48.0f);
  int n = PFMath::ifloor(ballsK + 0.5f);
  n = n < 6 ? 6 : n > 16 ? 16 : n;
  int rows = PFMath::ifloor(rowsK + 0.5f);
  rows = rows < 1 ? 1 : rows > 3 ? 3 : rows;
  const float skid = skidK < 0.0f ? 0.0f : skidK > 1.0f ? 1.0f : skidK;
  const float sq = squeezeK < 0.0f ? 0.0f : squeezeK > 1.0f ? 1.0f : squeezeK;
  skid16 = (int)(skid * 65536.0f);
  sq16 = (int)(sq * 65536.0f);
  if (n != nB || rows != nRows) geom(n, rows);

  const uint32_t us = (uint32_t)(dt * 1000000.0f + 0.5f);
  for (int i = 0; i < 6; i++) aux[i] += us * (uint32_t)AUX_K[i];
  // the cage slips, to between 0.47 and 0.87 of its true rate at full Skid, and the spin is thrown about
  const int f16 = 65536 - ((skid16 * ((22000 + ((13000 * SIN[aux[3] >> 20]) >> 14)) >> 1)) >> 15);
  const int g16 = 65536 + ((skid16 * ((26000 * SIN[aux[4] >> 20]) >> 14)) >> 15);
  for (int k = 0; k < rows; k++) {
    pR[k] += us * (uint32_t)RING_K[k];
    pW[k] += us * (uint32_t)WHIRL_K[k];
    const int kc = (((RING_K[k] * kcr) >> 16) * f16) >> 16;
    pC[k] += us * (uint32_t)kc;
    const int ks = -((((kc * rq8) >> 8) * g16) >> 16);
    pS[k] += us * (uint32_t)ks;
  }
}

// a small round thing at (cx, cy) in eighths of an LED, radius rad: mode 0 a dark pit, 1 an amber notch, 2 a brass rivet
void sprite(int cx, int cy, int rad, int mode) {
  const int rad2 = rad * rad;
  int x0 = (cx - rad - 4) >> 3, x1 = (cx + rad + 4) >> 3;
  int y0 = (cy - rad - 4) >> 3, y1 = (cy + rad + 4) >> 3;
  x0 = x0 < 0 ? 0 : x0;
  y0 = y0 < 0 ? 0 : y0;
  x1 = x1 > FRAME_W - 1 ? FRAME_W - 1 : x1;
  y1 = y1 > FRAME_H - 1 ? FRAME_H - 1 : y1;
  const int inv = 65536 / (2 * rad);
  for (int y = y0; y <= y1; y++) {
    const int dy = 8 * y + 4 - cy;
    for (int x = x0; x <= x1; x++) {
      const int dx = 8 * x + 4 - cx;
      const int d2 = dx * dx + dy * dy;
      int cov = (((rad2 - d2) * inv) >> 16) + 4;
      if (cov <= 0) continue;
      cov = cov > 8 ? 8 : cov;
      uint8_t* p = fb + (y * FRAME_W + x) * 3;
      if (mode == 0) {
        const int a = (cov * 190) >> 3;
        p[0] = (uint8_t)((p[0] * (256 - a)) >> 8);
        p[1] = (uint8_t)((p[1] * (256 - a)) >> 8);
        p[2] = (uint8_t)((p[2] * (256 - a)) >> 8);
      } else {
        const int hx = dx + (rad >> 2), hy = dy + (rad >> 2);
        const int v = clampi((mode == 1 ? 270 : 250) - (((hx * hx + hy * hy) * 160) / (rad2 * 2)), 40, 255) * 3;
        p[0] = (uint8_t)(p[0] + (((BRASS[v] - p[0]) * cov) >> 3));
        p[1] = (uint8_t)(p[1] + (((BRASS[v + 1] - p[1]) * cov) >> 3));
        p[2] = (uint8_t)(p[2] + (((BRASS[v + 2] - p[2]) * cov) >> 3));
      }
    }
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (nB == 0 || !fb) {
    PFCanvas::present();
    return;
  }
  const int n = nB, rows = nRows;
  const int e8 = (((rb8 * 13) >> 4) * sq16) >> 16;  // how far the inner ring is off centre
  const int ri8 = ri8n - e8;                        // and how much smaller it has grown
  const int bore8 = (ri8 * 6) >> 4 > 10 ? (ri8 * 6) >> 4 : 10;
  const int rcc8 = rc8 - (e8 >> 1);                 // the balls' circle runs half way off centre
  const int tc8 = (rb8 * 5) >> 5 > 4 ? (rb8 * 5) >> 5 : 4;
  const int AMP = (AMP16[n] * (65536 - ((sq16 * 23) >> 6))) >> 16;
  const int GAP3 = (GAP16[n] * 3) >> 6;

  // ----- the inner rings' centres, the balls, and each ball's turn
  for (int k = 0; k < rows; k++) {
    const int psi = (int)(pW[k] >> 20);
    ecx[k] = 256 + ((e8 * cosq(psi)) >> 14);
    ecy[k] = cy8[k] + ((e8 * SIN[psi]) >> 14);
    ccx[k] = 256 + (((e8 >> 1) * cosq(psi)) >> 14);
    ccy[k] = cy8[k] + (((e8 >> 1) * SIN[psi]) >> 14);
    const int cage = (int)(pC[k] >> 16);
    const int spin = (int)(pS[k] >> 20);
    for (int i = 0; i < n; i++) {
      const int o = k * 16 + i;
      const int nom = (i * 65536) / n;
      const int c = (SIN[((nom - (int)(aux[0] >> 16) - k * 11000) & 0xffff) >> 4] * 9830 + SIN[((2 * nom - (int)(aux[1] >> 16) - k * 7000) & 0xffff) >> 4] * 4915) >> 14;
      const uint32_t h = (uint32_t)(i + 1 + 17 * k) * 0x9e3779b1u;
      int del = ((c * AMP) >> 14) + ((SIN[((aux[2] >> 20) + (h >> 20)) & 4095] * GAP3) >> 14);
      del = (del * skid16) >> 16;
      const int ix = ((cage + nom + k * 20000 + del) & 0xffff) >> 4;
      bx[o] = ccx[k] + ((rcc8 * cosq(ix)) >> 14);
      by[o] = ccy[k] + ((rcc8 * SIN[ix]) >> 14);
      const int al = (330 + (int)((h >> 12) & 255) + ((((SIN[((aux[5] >> 20) + (h >> 3)) & 4095] * skid16) >> 16) * 250) >> 14)) & 4095;
      const int ga = (ix + ((((SIN[((aux[4] >> 20) + (h >> 7)) & 4095] * skid16) >> 16) * 1500) >> 14)) & 4095;
      const int sa = SIN[al];
      const int ax = (sa * cosq(ga)) >> 14, ay = (sa * SIN[ga]) >> 14, az = cosq(al);
      const int ph = (spin + (int)(h & 0xfff)) & 4095;
      const int cc = cosq(ph), ss = SIN[ph], tt = 16384 - cc;
      const int axy = (ax * ay) >> 14, axz = (ax * az) >> 14, ayz = (ay * az) >> 14;
      int32_t* m = mat + o * 9;
      m[0] = ((tt * ((ax * ax) >> 14)) >> 14) + cc;
      m[1] = ((tt * axy) >> 14) - ((ss * az) >> 14);
      m[2] = ((tt * axz) >> 14) + ((ss * ay) >> 14);
      m[3] = ((tt * axy) >> 14) + ((ss * az) >> 14);
      m[4] = ((tt * ((ay * ay) >> 14)) >> 14) + cc;
      m[5] = ((tt * ayz) >> 14) - ((ss * ax) >> 14);
      m[6] = ((tt * axz) >> 14) - ((ss * ay) >> 14);
      m[7] = ((tt * ayz) >> 14) + ((ss * ax) >> 14);
      m[8] = ((tt * ((az * az) >> 14)) >> 14) + cc;
    }
  }

  // ----- the housing, the rings and the race, a LED at a time
  const int ROO2 = roo8 * roo8, ROI2 = roi8 * roi8;
  const int OUT2 = (roo8 + 4) * (roo8 + 4), RLO2 = (roi8 - 4) * (roi8 - 4);
  const int invOO = 65536 / (2 * roo8), invOI = 65536 / (2 * roi8);
  const int invMid = 1048576 / ((roo8 + roi8) >> 1);
  const int RIN2 = ri8 * ri8, RB2 = bore8 * bore8, HUB2 = (ri8 + 4) * (ri8 + 4);
  const int invRN = 65536 / (2 * ri8), invRB = 65536 / (2 * bore8);
  const int invRI8 = 1048576 / ri8, invRBo = 1048576 / bore8;
  const int RCC2 = rcc8 * rcc8, invRC = 65536 / (2 * rcc8), invRCl = 1048576 / rcc8;
  const int BLO2 = (rcc8 - tc8 - 4) * (rcc8 - tc8 - 4), BHI2 = (rcc8 + tc8 + 4) * (rcc8 + tc8 + 4);
  const int tcK = (63 * 65536) / (2 * tc8);

  for (int y = 0; y < FRAME_H; y++) {
    const int k = rowk[y];
    const int dy2 = dys[y];
    const int py = 8 * y + 4;
    const int dy = py - cy8[k];
    const int ecxk = ecx[k], ccxk = ccx[k];
    const int dyi = py - ecy[k], dyi2 = dyi * dyi;
    const int dyc = py - ccy[k], dyc2 = dyc * dyc;
    uint8_t* o = fb + y * FRAME_W * 3;
    for (int x = 0; x < FRAME_W; x++) {
      const int lg = GX[x] + GY[y];
      const int R2 = DXS[x] + dy2;
      int r, g, b;
      if (R2 >= OUT2) {
        const int v = clampi(16 + lg, 0, 255) * 3;
        r = STEEL[v]; g = STEEL[v + 1]; b = STEEL[v + 2];
      } else {
        const int px = 8 * x + 4;
        const int dx = px - 256;
        int rr = 0, gg = 0, bb = 0;
        int dO = 8, dI = -8;
        if (R2 >= RLO2) {
          dO = ((ROO2 - R2) * invOO) >> 16;
          dI = ((R2 - ROI2) * invOI) >> 16;
          if (dI > -4) {
            const int lr = ((((dx * LX + dy * LY) >> 6) * invMid) >> 20);
            int v = 70 + (lg << 1) + ((lr * 18) >> 8);
            const int i0 = dO < 0 ? 0 : dO, i1 = dI < 0 ? 0 : dI;
            if (i0 < 12) v += (CHP[i0] * clampi(lr + 70, 0, 330)) >> 8;
            if (i1 < 12) v += (CHP[i1] * clampi(70 - lr, 0, 330)) >> 8;
            if ((dO >= 12 && dO < 16) || (dO >= 22 && dO < 25)) v -= 10;
            v = clampi(v, 0, 255) * 3;
            rr = STEEL[v]; gg = STEEL[v + 1]; bb = STEEL[v + 2];
          }
        }
        if (dI < 4) {
          int v = clampi(10 + lg, 0, 255) * 3;
          int ir = STEEL[v], ig = STEEL[v + 1], ib = STEEL[v + 2];
          const int dxc = px - ccxk;
          const int Rc2 = dxc * dxc + dyc2;
          if (Rc2 > BLO2 && Rc2 < BHI2) {
            const int dd = ((Rc2 - RCC2) * invRC) >> 16;
            int cov = tc8 + 4 - (dd < 0 ? -dd : dd);
            if (cov > 0) {
              cov = cov > 8 ? 8 : cov;
              const int ti = clampi(((dd + tc8) * tcK) >> 16, 0, 63);
              const int lc = ((((dxc * LX + dyc * LY) >> 6) * invRCl) >> 20);
              v = clampi(BRA[ti] + ((BRL[ti] * lc) >> 8) + lg, 0, 255) * 3;
              ir += ((BRASS[v] - ir) * cov) >> 3;
              ig += ((BRASS[v + 1] - ig) * cov) >> 3;
              ib += ((BRASS[v + 2] - ib) * cov) >> 3;
            }
          }
          const int dxi = px - ecxk;
          const int Ri2 = dxi * dxi + dyi2;
          if (Ri2 < HUB2) {
            const int dN = ((RIN2 - Ri2) * invRN) >> 16;
            const int lri = ((((dxi * LX + dyi * LY) >> 6) * invRI8) >> 20);
            const int dB = ((Ri2 - RB2) * invRB) >> 16;
            int fr = 0, fg = 0, fb2 = 0;
            if (dB > -4) {
              v = 112 + (lg << 1) + ((lri * 28) >> 8);
              const int gv = dN - (ri8 >> 2);
              const int ag = gv < 0 ? -gv : gv;
              if (ag < 8) v -= (8 - ag) * 2;
              const int i0 = dN < 0 ? 0 : dN, i1 = dB < 0 ? 0 : dB;
              if (i0 < 12) v += (CHP[i0] * clampi(lri + 70, 0, 330)) >> 8;
              if (i1 < 12) v += (CHP[i1] * clampi(70 - lri, 0, 330)) >> 8;
              v = clampi(v, 0, 255) * 3;
              fr = STEEL[v]; fg = STEEL[v + 1]; fb2 = STEEL[v + 2];
            }
            if (dB < 4) {
              const int lrb = ((((dxi * LX + dyi * LY) >> 6) * invRBo) >> 20);
              v = 6 + (lg >> 1);
              if (dB > -12 && dB < 0) v += (CHP[-dB] * clampi(70 - lrb, 0, 330)) >> 9;
              v = clampi(v, 0, 255) * 3;
              if (dB > -4) {
                const int a = dB + 4;
                fr = STEEL[v] + (((fr - STEEL[v]) * a) >> 3);
                fg = STEEL[v + 1] + (((fg - STEEL[v + 1]) * a) >> 3);
                fb2 = STEEL[v + 2] + (((fb2 - STEEL[v + 2]) * a) >> 3);
              } else {
                fr = STEEL[v]; fg = STEEL[v + 1]; fb2 = STEEL[v + 2];
              }
            }
            if (dN < 4) {
              const int a = dN + 4;
              ir += ((fr - ir) * a) >> 3;
              ig += ((fg - ig) * a) >> 3;
              ib += ((fb2 - ib) * a) >> 3;
            } else {
              ir = fr; ig = fg; ib = fb2;
            }
          }
          if (dI > -4) {
            const int a = dI + 4;
            rr += ((ir - rr) * a) >> 3;
            gg += ((ig - gg) * a) >> 3;
            bb += ((ib - bb) * a) >> 3;
          } else {
            rr = ir; gg = ig; bb = ib;
          }
        }
        if (dO < 4) {
          const int v = clampi(16 + lg, 0, 255) * 3;
          const int a = dO + 4;
          r = STEEL[v] + (((rr - STEEL[v]) * a) >> 3);
          g = STEEL[v + 1] + (((gg - STEEL[v + 1]) * a) >> 3);
          b = STEEL[v + 2] + (((bb - STEEL[v + 2]) * a) >> 3);
        } else {
          r = rr; g = gg; b = bb;
        }
      }
      *o++ = (uint8_t)r;
      *o++ = (uint8_t)g;
      *o++ = (uint8_t)b;
    }
  }

  // ----- the inner rings' pits and notch, the cage rivets
  const int rtick = (ri8 * 13) >> 4;
  const int ntick = ri8n >= 180 ? 24 : ri8n >= 72 ? 12 : 8;
  const int pit = (ri8 >> 4) > 6 ? (ri8 >> 4) : 6;
  const int riv = (rb8 >> 3) + 4 > 7 ? (rb8 >> 3) + 4 : 7;
  for (int k = 0; k < rows; k++) {
    const int pr = (int)(pR[k] >> 16);
    for (int t = 0; t < ntick; t++) {
      const int a = ((pr + (t * 65536) / ntick) & 0xffff) >> 4;
      sprite(ecx[k] + ((rtick * cosq(a)) >> 14), ecy[k] + ((rtick * SIN[a]) >> 14), t == 0 ? pit + (pit >> 1) : pit, t == 0 ? 1 : 0);
    }
    const int cage = (int)(pC[k] >> 16);
    for (int i = 0; i < n; i++) {
      const int a = ((cage + (((2 * i + 1) * 32768) / n) + k * 20000) & 0xffff) >> 4;
      sprite(ccx[k] + ((rcc8 * cosq(a)) >> 14), ccy[k] + ((rcc8 * SIN[a]) >> 14), riv, 2);
    }
  }

  // ----- every ball's shadow, then the balls
  const int rb2 = rb8 * rb8;
  const int inv2rb = 65536 / (2 * rb8);
  const int aoK = 953251 / rb8;
  const int aoY0 = ((AOJ0 - 32) * 65536) / aoK, aoY1 = (((AOJ1 - 31) * 65536) / aoK) + 1;
  for (int k = 0; k < rows; k++)
    for (int i = 0; i < n; i++) {
      const int o = k * 16 + i;
      const int bcx = bx[o], bcy = by[o];
      int y0 = (bcy + aoY0 - 4) >> 3, y1 = (bcy + aoY1 - 4) >> 3;
      y0 = y0 < 0 ? 0 : y0;
      y1 = y1 > FRAME_H - 1 ? FRAME_H - 1 : y1;
      for (int y = y0; y <= y1; y++) {
        const int iv = (((8 * y + 4 - bcy) * aoK) >> 16) + 32;
        if (iv < 0 || iv > 63) continue;
        const int c0 = AOL[iv], c1 = AOR[iv];
        if (c0 > c1) continue;
        int x0 = (bcx + (((c0 - 32) * 65536) / aoK) - 4) >> 3;
        int x1 = (bcx + ((((c1 - 31) * 65536) / aoK) + 1) - 4) >> 3;
        x0 = x0 < 0 ? 0 : x0;
        x1 = x1 > FRAME_W - 1 ? FRAME_W - 1 : x1;
        for (int x = x0; x <= x1; x++) {
          const int iu = (((8 * x + 4 - bcx) * aoK) >> 16) + 32;
          if (iu < 0 || iu > 63) continue;
          const int a = AOS[iv * 64 + iu];
          if (a == 0) continue;
          uint8_t* p = fb + (y * FRAME_W + x) * 3;
          p[0] = (uint8_t)((p[0] * (256 - a)) >> 8);
          p[1] = (uint8_t)((p[1] * (256 - a)) >> 8);
          p[2] = (uint8_t)((p[2] * (256 - a)) >> 8);
        }
      }
    }
  const int mk = (rb8 * 7) >> 3;
  const int RK = (16 * 65536) / rb8;
  const int RRB = (rb8 + 4) * (rb8 + 4);
  for (int k = 0; k < rows; k++)
    for (int i = 0; i < n; i++) {
      const int o = k * 16 + i;
      const int bcx = bx[o], bcy = by[o];
      const int pu = ((bcx - 256) * 3) >> 8, pv = ((bcy - 512) * 3) >> 9;
      const int32_t* m = mat + o * 9;
      const int m0 = m[0], m1 = m[1], m2 = m[2], m3 = m[3], m4 = m[4], m5 = m[5], m6 = m[6], m7 = m[7], m8 = m[8];
      int x0 = (bcx - rb8 - 4) >> 3, x1 = (bcx + rb8 + 4) >> 3, y0 = (bcy - rb8 - 4) >> 3, y1 = (bcy + rb8 + 4) >> 3;
      x0 = x0 < 0 ? 0 : x0;
      y0 = y0 < 0 ? 0 : y0;
      x1 = x1 > FRAME_W - 1 ? FRAME_W - 1 : x1;
      y1 = y1 > FRAME_H - 1 ? FRAME_H - 1 : y1;
      for (int y = y0; y <= y1; y++) {
        const int dy = 8 * y + 4 - bcy;
        for (int x = x0; x <= x1; x++) {
          const int dx = 8 * x + 4 - bcx;
          const int d2 = dx * dx + dy * dy;
          if (d2 >= RRB) continue;
          int cov = (((rb2 - d2) * inv2rb) >> 16) + 4;
          if (cov <= 0) continue;
          cov = cov > 8 ? 8 : cov;
          const int iu = clampi(((dx * RK) >> 16) + 16, 0, 31);
          const int iv = clampi(((dy * RK) >> 16) + 16, 0, 31);
          const int c = (iv * 32 + iu) * 3;
          const int nx = NRM[c], ny = NRM[c + 1], nz = NRM[c + 2];
          const int e = (clampi(iv + pv, 0, 31) * 32 + clampi(iu + pu, 0, 31)) * 3;
          int r = ENV[e], g = ENV[e + 1], b = ENV[e + 2];
          const int bxx = (m0 * nx + m3 * ny + m6 * nz) >> 14;
          const int byy = (m1 * nx + m4 * ny + m7 * nz) >> 14;
          const int bzz = (m2 * nx + m5 * ny + m8 * nz) >> 14;
          const int abz = bzz < 0 ? -bzz : bzz;
          int a = 2400 - abz;  // the equator band
          if (a > 0) {
            a = (a * mk) >> 8;
            a = ((a > 255 ? 255 : a) * 170) >> 8;
            r += ((14 - r) * a) >> 8;
            g += ((18 - g) * a) >> 8;
            b += ((26 - b) * a) >> 8;
          }
          int l = abz - 10200;
          a = 800 - (l < 0 ? -l : l);  // two amber latitude lines
          if (a > 0) {
            a = (a * mk) >> 8;
            a = ((a > 255 ? 255 : a) * 150) >> 8;
            r += ((238 - r) * a) >> 8;
            g += ((168 - g) * a) >> 8;
            b += ((58 - b) * a) >> 8;
          }
          l = bxx - 4900;
          a = 700 - (l < 0 ? -l : l);  // two scuffs
          if (a > 0) {
            a = (a * mk) >> 8;
            a = ((a > 255 ? 255 : a) * 150) >> 8;
            r += ((104 - r) * a) >> 8;
            g += ((114 - g) * a) >> 8;
            b += ((130 - b) * a) >> 8;
          }
          l = byy + 8500;
          a = 700 - (l < 0 ? -l : l);
          if (a > 0) {
            a = (a * mk) >> 8;
            a = ((a > 255 ? 255 : a) * 150) >> 8;
            r += ((104 - r) * a) >> 8;
            g += ((114 - g) * a) >> 8;
            b += ((130 - b) * a) >> 8;
          }
          a = ((bxx * 4000 + byy * -7400 + bzz * 12700) >> 14) - 15200;  // the stamp, a dark pit
          if (a > 0) {
            a = a * 3 > 255 ? 255 : a * 3;
            r += ((8 - r) * a) >> 8;
            g += ((9 - g) * a) >> 8;
            b += ((12 - b) * a) >> 8;
          }
          uint8_t* p = fb + (y * FRAME_W + x) * 3;
          if (cov < 8) {
            r = p[0] + (((r - p[0]) * cov) >> 3);
            g = p[1] + (((g - p[1]) * cov) >> 3);
            b = p[2] + (((b - p[2]) * cov) >> 3);
          }
          p[0] = (uint8_t)r;
          p[1] = (uint8_t)g;
          p[2] = (uint8_t)b;
        }
      }
    }

  // ----- to the panel
  const uint8_t* q = fb;
  for (int y = 0; y < FRAME_H; y++)
    for (int x = 0; x < FRAME_W; x++) {
      PFCanvas::setPixel(x, y, q[0], q[1], q[2]);
      q += 3;
    }
  PFCanvas::present();
}
}  // namespace BallRace
