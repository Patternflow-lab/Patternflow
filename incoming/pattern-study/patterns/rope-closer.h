// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Rope Closer
// Author:  patternflow-lab
// Lineage: Rope laying and closing in the ropewalk, hawser-laid and cable-laid rope (traditional rope making); the helical shading and the drawing original, pattern round 340
// Twin:    incoming/pattern-study/patterns/rope-closer.js (the JavaScript is the source of truth)
//
// The device's copy of Rope Closer, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. update() works a row at a time, 128 rows: each row's two edges, the
// helix phase at the row and every strand's weathering, then a quarter of the
// lamp's palettes (about 1.5 K table writes, the other three quarters on the
// next three frames). A LED then costs one multiply for its place across the
// rope, two table reads for the angle round it and the lamp on it, one multiply
// for the strand and the place within the strand, five table reads for the
// strand's section, the plies, the weathering and the colour, and no division.
// No libm call runs after setup(), nothing is allocated, and the statics come
// to 26.6 KB: a 1024-step sine, the section and ply profiles, a 256-step
// palette for each of the seven strands, the tracer, the wood and the wall, and
// the rows' arrays. The clocks are 32-bit integers that wrap by themselves.
// The one product that leaves 32 bits, the lay's phase (turns a LED times
// LED), takes a 64-bit multiply.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace RopeCloser {
const char* NAME = "Rope Closer";
const char* const KNOB_LABELS[4] = {"Strands", "Lay", "Plies", "Bend"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int YC = 36;            // the cone's mouth, where the rope begins
constexpr int TOPR = 31 * 256;    // the cone's radius at the top edge, Q8 LED
constexpr int M24 = 0xffffff;
constexpr int SEGQ = 24 << 16;    // a stretch of the rope's random tape, 24 LED long
constexpr int BODY = 226;         // how much of its sector a strand fills, in 256ths
constexpr float TAU = 6.2831853f;
constexpr float PI_F = 3.14159265f;

// knobs, opening where the Lab opens them
float strands = 3.0f;
float lay = 2.0f;
float plies = 1.0f;
float bend = 0.06f;

// 2^32 over a wavelength in LED
constexpr uint32_t kq(uint32_t l) { return (uint32_t)((8589934592ull + l) / (2ull * l)); }
constexpr uint32_t KT1 = kq(211), KT2 = kq(137), KB1 = kq(127), KB2 = kq(79), KR1 = kq(83);
constexpr uint32_t KS1 = kq(143), KS2 = kq(91), KT3 = kq(97), KR2 = kq(57);
constexpr uint32_t KP1[7] = {kq(61), kq(73), kq(89), kq(67), kq(97), kq(79), kq(83)};
constexpr uint32_t KP2[7] = {kq(143), kq(117), kq(131), kq(157), kq(109), kq(151), kq(123)};
constexpr uint32_t KP3[7] = {kq(211), kq(167), kq(251), kq(193), kq(229), kq(181), kq(239)};
constexpr uint32_t KW[5] = {KT1 >> 16, KT2 >> 16, KB1 >> 16, KB2 >> 16, KR1 >> 16};
// clock rates, 2^32 a turn per this many units a microsecond
constexpr uint32_t RATE[19] = {313, 137, 544, 198, 91, 248, 180, 100, 70, 116, 226, 130, 165, 105, 380, 462, 181, 83, 123};
constexpr int RQ[8] = {0, 0, 0, 19, 20, 20, 21, 22};  // rope radius in LED by strand count
constexpr int TONE[7] = {256, 228, 276, 240, 270, 232, 250};
constexpr int BASE[3] = {206, 170, 108}, HI[3] = {250, 228, 176}, GR[3] = {40, 25, 12};
constexpr int RED[3] = {190, 36, 26}, REDHI[3] = {255, 118, 84}, REDGR[3] = {58, 10, 8};

int16_t SIN[1024];     // Q14, 1024 steps a turn
int16_t THETA[257];    // angle round the front of the rope, 65536ths of a turn, by the column's place in 128ths of the radius
uint8_t LIGHT[640];    // the lamp on the rope, by that angle (index 320 is straight on)
uint8_t SHADE[256];    // a strand's section
uint16_t BASET[2][256];  // where on its own circumference a place across a strand lies: 0 flat (fibre), 1 round (plies)
uint8_t PLY[512];      // 0 the fibre grain, 1 the plies
int32_t T1[190];
int32_t T2[66];
uint8_t STRIPE[256];
uint8_t TRM[7 * 384];  // how much of each strand's stripe shows
uint8_t COLK[7 * 256 * 3];
uint8_t COLR[768];
uint8_t WOOD[768];
uint8_t BGP[768];
uint8_t WG[64];
uint8_t AX[64];
uint8_t GX[128];
uint8_t GY[256];
uint8_t SHAD[16];
uint8_t HALO[16];
int32_t LAYQ[66];
uint16_t SQ[65];
uint16_t RAMP[128];
uint8_t CONTACT[128];
uint8_t BYR[128];

// the state
uint32_t ck[19];
uint32_t mat[29];
uint8_t tape[8 * 12];
int head = 0, pos = 0;
bool inited = false;
int trk = 0, trWait = 0;
int16_t wt[7];
int curN = 0, curP = 1, lampsh = 0, lampx = 20, lampy = 28, palN = 0, fc = 0;

// what update() leaves for draw(), a row at a time
int32_t rowL[FRAME_H], rowR[FRAME_H];
uint16_t rowH[FRAME_H], rowP[FRAME_H];
uint16_t rowM[FRAME_H * 8];
uint8_t rowT[FRAME_H], rowLo[FRAME_H];
uint16_t rowC[FRAME_H], rowRc[FRAME_H];
int32_t trow[FRAME_H], rho[FRAME_H], hh[FRAME_H];
uint8_t tapeRow[FRAME_H * 12];

inline int rnd(float v) { return PFMath::ifloor(v + 0.5f); }
inline float pos0(float v) { return v > 0.0f ? v : 0.0f; }
inline float smooth(float a, float b, float x) {
  float t = (x - a) / (b - a);
  t = t < 0.0f ? 0.0f : t > 1.0f ? 1.0f : t;
  return t * t * (3.0f - 2.0f * t);
}
inline uint32_t hash32(uint32_t i) {
  uint32_t h = (i + 1u) * 2654435761u;
  h ^= h >> 15;
  h *= 2246822519u;
  h ^= h >> 13;
  return h;
}

inline void buildTrace(int k, int w) {
  for (int f = 0; f < 256; f++) TRM[k * 384 + 64 + f] = (uint8_t)((STRIPE[f] * w) >> 8);
}

inline int ramp(int gr, int b, int hi, int v) {
  return v < 190 ? gr + (((b - gr) * T1[v]) >> 16) : b + (((hi - b) * T2[v - 190]) >> 16);
}
inline int lit(int v, int g) {
  const int x = (v * g) >> 8;
  return x > 255 ? 255 : x;
}

// the palettes as the lamp lights them, by its strength and its warmth: a frame rebuilds one quarter of the light values
void lampPalettes(int gL, int cT, int N, int v0, int v1) {
  const int gain[3] = {(gL * (256 + cT)) >> 8, gL, (gL * (256 - cT)) >> 8};
  for (int k = 0; k < N; k++)
    for (int c = 0; c < 3; c++) {
      const int m = (BASE[c] * TONE[k]) >> 8;
      for (int v = v0; v < v1; v++) COLK[(k * 256 + v) * 3 + c] = (uint8_t)lit(ramp(GR[c], m, HI[c], v), gain[c]);
    }
  for (int v = v0; v < v1; v++) {
    for (int c = 0; c < 3; c++) COLR[v * 3 + c] = (uint8_t)lit(ramp(REDGR[c], RED[c], REDHI[c], v), gain[c]);
    WOOD[v * 3] = (uint8_t)lit(v + (v >> 3), gain[0]);
    WOOD[v * 3 + 1] = (uint8_t)lit((v * 150) >> 8, gain[1]);
    WOOD[v * 3 + 2] = (uint8_t)lit((v * 84) >> 8, gain[2]);
    BGP[v * 3] = (uint8_t)lit(v, gain[0]);
    BGP[v * 3 + 1] = (uint8_t)lit((v * 168) >> 8, gain[1]);
    BGP[v * 3 + 2] = (uint8_t)lit((v * 98) >> 8, gain[2]);
  }
}

// one stretch of tape: how the lay, the width and each strand's tone run along 24 LED of rope.
// Three 32-bit draws, in the order the JavaScript's Math.random() makes them.
inline void pushTape() {
  head = (head - 1) & 7;
  const uint32_t d1 = esp_random();
  const uint32_t d2 = esp_random();
  const uint32_t d3 = esp_random();
  uint8_t* t = tape + head * 12;
  t[0] = (uint8_t)d1; t[1] = (uint8_t)(d1 >> 8); t[2] = (uint8_t)(d1 >> 16); t[3] = (uint8_t)(d1 >> 24);
  t[4] = (uint8_t)d2; t[5] = (uint8_t)(d2 >> 8); t[6] = (uint8_t)(d2 >> 16); t[7] = (uint8_t)(d2 >> 24);
  t[8] = (uint8_t)d3; t[9] = (uint8_t)(d3 >> 8); t[10] = (uint8_t)(d3 >> 16);
}

void resetState() {
  static const uint32_t CK0[19] = {0x2f6e1a95u, 0x7d4c0b63u, 0x0a9e5f21u, 0x51c3d77au, 0x9b3a14eeu, 0x3e8d6a02u, 0xc1f40b58u, 0x66b2e9d1u, 0x12a7c4f3u, 0xd39058b6u,
                                   0x84e1273cu, 0x4a05f9beu, 0x7c19d3a0u, 0xe5b6420fu, 0x2b8d7e61u, 0x58a3f1c6u, 0xd0274b8eu, 0x1f6c9a35u, 0x93e8057du};
  static const uint32_t MAT0[29] = {0u, 0x35a1c9e7u, 0xb04f2d18u, 0x6e7b9a53u, 0x1d82f4c0u, 0xe2096a7bu,
                                    0x4b1e8d03u, 0xa7f2306cu, 0x19c5e7b4u, 0xd8630a2fu, 0x62f9b1d5u, 0x0e47c38au, 0xf3a8142eu, 0x5d90e6b7u, 0x8c2b7f41u,
                                    0x31d4a0e9u, 0xb6e5593cu, 0x7a08d2f6u, 0xc4f1683bu, 0x2e9c05a7u,
                                    0x93d70c4eu, 0x5a2e81f3u, 0xe18b46d0u, 0x27c4f95au, 0xbd6038e2u, 0x4f93a71cu, 0x08e5d2b9u, 0xa3169c7fu, 0x6c8e0b35u};
  for (int i = 0; i < 19; i++) ck[i] = CK0[i];
  for (int i = 0; i < 29; i++) mat[i] = MAT0[i];
  for (int i = 0; i < 96; i++) tape[i] = 0;
  head = 0;
  pos = 0;
  inited = false;
  trk = 0;
  trWait = 5000000;
  curN = 0;
  curP = 1;
  lampsh = 0;
  lampx = 20;
  lampy = 28;
  palN = 0;
  fc = 0;
  for (int i = 0; i < 7 * 384; i++) TRM[i] = 0;
  for (int k = 0; k < 7; k++) {
    wt[k] = k == 0 ? 256 : 0;
    buildTrace(k, wt[k]);
  }
}

void setup() {
  for (int i = 0; i < 1024; i++) SIN[i] = (int16_t)rnd(sinf((float)i * (TAU / 1024.0f)) * 16384.0f);
  for (int i = 0; i < 257; i++) THETA[i] = (int16_t)rnd(asinf((float)(i - 128) / 128.0f) / TAU * 65536.0f);
  for (int i = 0; i < 640; i++) {
    const float th = ((float)(i - 320) * 64.0f / 65536.0f) * TAU;
    const float lam = pos0(cosf(th + 0.7f));
    const float rim = 0.3f * pos0(cosf(th - 1.2f));
    float v = 0.42f + 0.58f * lam + rim;
    v = v > 1.0f ? 1.0f : v;
    LIGHT[i] = (uint8_t)rnd(255.0f * v);
  }
  for (int f = 0; f < 256; f++) {
    const float x = ((float)f + 0.5f) / 256.0f;
    const float beta = (x - 0.5f) * PI_F * 0.94f;
    const float lam = pos0(cosf(beta + 0.5f));
    const float groove = smooth(0.0f, 0.2f, x) * smooth(0.0f, 0.2f, 1.0f - x);
    int s = rnd(222.0f * ((0.4f + 0.6f * lam) * (0.14f + 0.86f * groove) + 0.16f * powf(lam, 10.0f) * groove));
    SHADE[f] = (uint8_t)(s > 255 ? 255 : s);
    BASET[0][f] = (uint16_t)(f << 8);
    BASET[1][f] = (uint16_t)(int16_t)rnd((asinf(2.0f * x - 1.0f) / TAU) * 65536.0f);
    STRIPE[f] = (uint8_t)rnd(255.0f * smooth(0.22f, 0.29f, x) * (1.0f - smooth(0.45f, 0.52f, x)));
  }
  for (int g = 0; g < 256; g++) {
    const float x = ((float)g + 0.5f) / 256.0f;
    PLY[g] = (uint8_t)rnd(255.0f * (0.6f + 0.4f * powf(sinf(PI_F * x), 0.7f)));
    const float beta = (x - 0.5f) * PI_F * 0.94f;
    const float lam = pos0(cosf(beta + 0.55f));
    const float bead = powf(sinf(PI_F * x), 1.5f);
    PLY[256 + g] = (uint8_t)rnd(255.0f * (0.08f + 0.92f * (0.4f + 0.6f * lam) * bead));
  }
  for (int v = 0; v < 190; v++) T1[v] = (v * 65536) / 190;
  for (int v = 0; v < 66; v++) T2[v] = (v * 65536) / 65;
  for (int x = 0; x < 64; x++) {
    const int j = x / 3, fr = x % 3;
    const int a = (int)(hash32((uint32_t)j) & 255u), b = (int)(hash32((uint32_t)j + 1u) & 255u);
    WG[x] = (uint8_t)(220 + (((a * (3 - fr) + b * fr) - 384) / 12));
    const int a2 = (int)(hash32((uint32_t)j + 91u) & 255u), b2 = (int)(hash32((uint32_t)j + 92u) & 255u);
    AX[x] = (uint8_t)(214 + (((a2 * (3 - fr) + b2 * fr) - 384) / 15) + (((31 - x) * 5) / 31));
  }
  for (int i = 0; i < 128; i++) {
    const float d = (float)(i - 64) / 19.0f;
    GX[i] = (uint8_t)rnd(255.0f * expf(-(d * d)));
  }
  for (int i = 0; i < 256; i++) {
    const float d = (float)(i - 128) / 31.0f;
    GY[i] = (uint8_t)rnd(150.0f * expf(-(d * d)));
  }
  for (int d = 0; d < 16; d++) {
    const float q = 1.0f - (float)d / 14.0f;
    const float h = 1.0f - (float)d / 9.0f;
    SHAD[d] = (uint8_t)(d < 14 ? rnd(12.0f * q * q) : 0);
    HALO[d] = (uint8_t)(d < 9 ? rnd(20.0f * h * h) : 0);
  }
  for (int i = 0; i < 66; i++)
    LAYQ[i] = rnd(16777216.0f * 0.27f * powf(2.0f / 0.27f, (float)(i < 64 ? i : 64) / 64.0f) / TAU);
  for (int i = 0; i < 65; i++) SQ[i] = (uint16_t)rnd(256.0f * powf((float)i / 64.0f, 0.4f));
  for (int y = 0; y < FRAME_H; y++) {
    RAMP[y] = (uint16_t)(y <= YC ? 0 : rnd(256.0f * smooth(0.0f, 46.0f, (float)(y - YC))));
    CONTACT[y] = (uint8_t)(y < YC ? 0 : rnd(40.0f * (1.0f - smooth(0.0f, 10.0f, (float)(y - YC)))));
    BYR[y] = (uint8_t)(255 - ((y * 40) >> 7));
  }
  resetState();
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &strands, 3.0f, 7.0f, 4.0f / 48.0f);
  PFParams::apply(input, 1, &lay, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &plies, 1.0f, 3.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &bend, 0.0f, 1.0f, 1.0f / 48.0f);
  int N = PFMath::ifloor(strands + 0.5f);
  N = N < 3 ? 3 : N > 7 ? 7 : N;
  int P = PFMath::ifloor(plies + 0.5f);
  P = P < 1 ? 1 : P > 3 ? 3 : P;
  const int kk = PFMath::ifloor(lay * 4096.0f);
  const int slack = 256 + ((16384 - kk) >> 6);
  const int b6 = PFMath::ifloor(bend * 64.0f);
  curN = N;
  curP = P;

  const int us = (int)(dt * 1000000.0f + 0.5f);
  for (int i = 0; i < 19; i++) ck[i] += (uint32_t)us * RATE[i];

  // how fast the rope runs: the lay and what rides on it, and the swing and the width
  const int vL = (1900 * (256 + ((64 * SIN[ck[0] >> 22]) >> 14) + ((40 * SIN[ck[1] >> 22]) >> 14) + ((22 * SIN[ck[2] >> 22]) >> 14))) >> 8;
  const int vM = (1900 * (256 + ((46 * SIN[ck[3] >> 22]) >> 14) + ((30 * SIN[ck[4] >> 22]) >> 14))) >> 8;
  const int dYL = (int)((uint32_t)us * (uint32_t)vL) >> 12;
  const int dYM = (int)((uint32_t)us * (uint32_t)vM) >> 12;

  // the lay, in turns a LED Q24, breathing in time
  const int R = RQ[N];
  const int li = kk >> 8, lf = kk & 255;
  const int lq = LAYQ[li] + (((LAYQ[li + 1] - LAYQ[li]) * lf) >> 8);
  const int tau = lq / R;
  const int tauE = (tau * (256 + ((64 * SIN[ck[10] >> 22]) >> 14) + ((38 * SIN[ck[11] >> 22]) >> 14) + ((22 * SIN[ck[14] >> 22]) >> 14))) >> 8;
  mat[0] += (uint32_t)(((int64_t)tauE * dYL) >> 8);
  mat[1] += (uint32_t)dYL * KW[0];
  mat[2] += (uint32_t)dYL * KW[1];
  mat[3] += (uint32_t)dYM * KW[2];
  mat[4] += (uint32_t)dYM * KW[3];
  mat[5] += (uint32_t)dYM * KW[4];
  for (int k = 0; k < 7; k++) {
    mat[6 + 2 * k] += (uint32_t)dYL * (KP1[k] >> 16);
    mat[7 + 2 * k] += (uint32_t)dYL * (KP2[k] >> 16);
    mat[22 + k] += (uint32_t)dYL * (KP3[k] >> 16);
  }
  mat[20] += (uint32_t)dYL * (KT3 >> 16);
  mat[21] += (uint32_t)dYM * (KR2 >> 16);

  // the tape rides down with the rope; a stretch is drawn each time 24 LED have gone by
  if (!inited) {
    inited = true;
    for (int i = 0; i < 8; i++) pushTape();
  }
  pos += dYL;
  while (pos >= SEGQ) {
    pos -= SEGQ;
    pushTape();
  }

  // the lamp
  lampsh = (40 * SIN[ck[9] >> 22]) >> 14;
  const bool full = palN != N;
  const int v0 = full ? 0 : (fc & 3) * 64;
  lampPalettes(256 + ((18 * SIN[ck[15] >> 22] + 14 * SIN[ck[16] >> 22] + 10 * SIN[ck[17] >> 22]) >> 14), (22 * SIN[ck[18] >> 22]) >> 14, N, v0, full ? 256 : v0 + 64);
  palN = N;
  fc = (fc + 1) & 3;
  lampx = 20 + ((14 * SIN[ck[7] >> 22]) >> 14);
  lampy = 28 + ((16 * SIN[ck[8] >> 22]) >> 14);

  // the rows
  const int R0 = R * 256 + ((420 * SIN[ck[12] >> 22]) >> 14) + ((280 * SIN[ck[13] >> 22]) >> 14);
  const int amp = ((36 * 256 - R0) * (int)SQ[b6]) >> 8;
  const int Hf = (int)(mat[0] >> 8);
  for (int y = 0; y < FRAME_H; y++) {
    const int tt = ((y + 24) << 16) - pos;
    const int ti = tt / SEGQ;
    int fr8 = (tt - ti * SEGQ) / 6144;
    fr8 = fr8 > 255 ? 255 : fr8;
    const int sm = (fr8 * fr8 * (768 - 2 * fr8)) >> 16;
    const uint8_t* t0 = tape + ((head + ti) & 7) * 12;
    const uint8_t* t1 = tape + ((head + ti + 1) & 7) * 12;
    for (int f = 0; f < 11; f++) tapeRow[y * 12 + f] = (uint8_t)(t0[f] + (((t1[f] - t0[f]) * sm) >> 8));
  }
  for (int y = 0; y < FRAME_H; y++) {
    const int dyc = y - YC;
    const int sa = SIN[((uint32_t)dyc * KT1 - mat[1]) >> 22], sb = SIN[((uint32_t)dyc * KT2 - mat[2]) >> 22];
    const int wob = ((28 * sa) + (20 * sb)) >> 14;
    const int sc = SIN[((uint32_t)dyc * KT3 - mat[20]) >> 22];
    const int wobA = (((((30000 * sa) + (22000 * sb) + (14000 * sc)) >> 14) + ((int)tapeRow[y * 12] - 128) * 210) * slack) >> 8;
    int g = 256;
    if (y < YC) {
      const int s = (y * 256) / YC;
      g = 90 + ((166 * (s * (512 - s))) >> 16);
    }
    trow[y] = ((((tauE * g) >> 8) * (256 + wob)) >> 8) + wobA;
    rho[y] = R0 + (((220 * SIN[((uint32_t)dyc * KR1 - mat[5]) >> 22]) + (140 * SIN[((uint32_t)dyc * KR2 - mat[21]) >> 22])) >> 14) + ((((int)tapeRow[y * 12 + 1] - 128) * 15) >> 2);
  }
  int h = (-Hf) & M24;
  hh[YC] = h;
  for (int y = YC + 1; y < FRAME_H; y++) {
    h = (h + trow[y]) & M24;
    hh[y] = h;
  }
  h = hh[YC];
  for (int y = YC - 1; y >= 0; y--) {
    h = (h - trow[y + 1]) & M24;
    hh[y] = h;
  }
  const int kpl = -(1 + (N >> 1));
  const int Rm = rho[YC];
  for (int y = 0; y < FRAME_H; y++) {
    const int dyc = y - YC;
    int r = rho[y];
    int cc = BODY;
    if (y < YC) {
      r = Rm + (((TOPR - Rm) * (YC - y)) / YC);
      cc = (BODY * Rm) / r;
    }
    const int h16 = (hh[y] >> 8) & 0xffff;
    // the rope's outline rises where a strand rounds its edge
    const int argL = (N * ((h16 - 16384) & 0xffff)) & 0xffff;
    const int argR = (N * ((h16 + 16384) & 0xffff)) & 0xffff;
    const int bL = -((130 * SIN[((argL >> 6) + 256) & 1023]) >> 14);
    const int bR = -((130 * SIN[((argR >> 6) + 256) & 1023]) >> 14);
    const int bumpL = (bL * cc) >> 8, bumpR = (bR * cc) >> 8;
    // the swing of the axis
    const int S = ((108 * SIN[((uint32_t)dyc * KB1 - mat[3]) >> 22]) + (64 * SIN[((uint32_t)dyc * KB2 - mat[4]) >> 22]) +
                   (90 * SIN[((uint32_t)dyc * KS1 + ck[5]) >> 22]) + (56 * SIN[((uint32_t)dyc * KS2 + ck[6]) >> 22])) >> 8;
    const int Sc = S < -16384 ? -16384 : S > 16384 ? 16384 : S;
    const int off = (((amp * Sc) >> 14) * (int)RAMP[y]) >> 8;
    const int cx = 32 * 256 + off;
    rowL[y] = cx - r - bumpL;
    rowR[y] = cx + r + bumpR;
    rowH[y] = (uint16_t)h16;
    rowP[y] = (uint16_t)(((kpl * hh[y]) & M24) >> 8);
    rowLo[y] = (uint8_t)((256 - cc) >> 1);
    rowC[y] = (uint16_t)cc;
    rowRc[y] = (uint16_t)(65536 / cc);
    rowT[y] = (uint8_t)(((((int)tapeRow[y * 12 + 9] - 128) * 44) >> 7) + 64);
    for (int k = 0; k < N; k++) {
      const int pa = SIN[((uint32_t)dyc * KP1[k] - mat[6 + 2 * k]) >> 22], pb = SIN[((uint32_t)dyc * KP2[k] - mat[7 + 2 * k]) >> 22];
      const int pc = SIN[((uint32_t)dyc * KP3[k] - mat[22 + k]) >> 22];
      const int wear = 256 + (((60 * pa) + (44 * pb) + (30 * pc)) >> 14) + ((((int)tapeRow[y * 12 + 2 + k] - 128) * 9) >> 4);
      rowM[y * 8 + k] = (uint16_t)((wear * (256 + ((((int)tapeRow[y * 12 + 10] - 128) * 90) >> 7))) >> 8);
    }
  }

  // the red tracer jumps to another strand now and then, and fades over about 1.2 s
  if (trk >= N) trk = trk % N;
  trWait -= us;
  if (trWait <= 0) {
    const uint32_t r = esp_random();
    trk = (trk + 1 + (int)((r >> 8) % (uint32_t)(N - 1))) % N;
    trWait = 6000000 + (int)(esp_random() >> 16) * 160;
  }
  int step = (us * 7) >> 15;
  step = step < 1 ? 1 : step;
  for (int k = 0; k < 7; k++) {
    const int target = k == trk ? 256 : 0;
    int w = wt[k];
    if (w < target) w = w + step < target ? w + step : target;
    else if (w > target) w = w - step > target ? w - step : target;
    if (w != wt[k]) {
      wt[k] = (int16_t)w;
      buildTrace(k, w);
    }
  }
}

// the outside of the rope: the shop wall with the lamp's glow, the rope's shadow on its right and a rise at its left edge
inline void bgPixel(int x, int xl, int xr, int bgRow, int gy, int* c) {
  int v = ((AX[x] * bgRow * 3) >> 11) + ((GX[x - lampx + 64] * gy) >> 10);
  if (x > xr) {
    const int d = x - xr;
    if (d < 16) v -= SHAD[d];
  } else if (x < xl) {
    const int d = xl - x;
    if (d < 16) v += HALO[d];
  }
  v = v < 0 ? 0 : v > 255 ? 255 : v;
  c[0] = BGP[v * 3];
  c[1] = BGP[v * 3 + 1];
  c[2] = BGP[v * 3 + 2];
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (curN == 0) {
    PFCanvas::present();
    return;
  }
  const int N = curN, P = curP;
  const int mply = P == 1 ? 10 - N : N < 5 ? 2 * P : P + 1;
  const uint16_t* baseT = BASET[P == 1 ? 0 : 1];
  const int plyOff = P == 1 ? 0 : 256;

  for (int y = 0; y < FRAME_H; y++) {
    const int left = rowL[y], right = rowR[y];
    const int cxs = (left + right) >> 1, rr = (right - left) >> 1;
    const int inv = 8388608 / rr;
    const int u0 = 128 - cxs;
    const int hhv = rowH[y], hp = P == 1 ? 0 : rowP[y];
    const int lo = rowLo[y], cc = rowC[y], rc = rowRc[y];
    const int dk = CONTACT[y], trs = rowT[y];
    const int xl = left >> 8, xr = right >> 8;
    int covL = (((xl + 1) << 8) - left) >> 4;
    covL = covL > 16 ? 16 : covL;
    int covR = (right - (xr << 8)) >> 4;
    covR = covR > 16 ? 16 : covR;
    const int bgRow = BYR[y];
    const int gy = GY[y - lampy + 128];
    const uint16_t* rm = rowM + y * 8;

    for (int x = 0; x < FRAME_W; x++) {
      int c[3];
      if (x < xl || x > xr) {
        bgPixel(x, xl, xr, bgRow, gy, c);
      } else {
        const int u = u0 + (x << 8);
        int i = (u * inv) >> 16;
        i = i < -128 ? -128 : i > 128 ? 128 : i;
        const int th = THETA[i + 128];
        const int b = LIGHT[(th >> 6) + 320 + lampsh];
        const int xs = ((th + hhv) & 0xffff) * N;
        const int f = (xs >> 8) & 255;
        const int k = xs >> 16;
        const int fr = f - lo;
        int rc3[3];
        if (fr < 0 || fr >= cc) {
          int v = (((b * WG[x]) >> 8) * (y < YC ? 150 : 46)) >> 8;
          v -= dk >> 1;
          v = v < 0 ? 0 : v;
          rc3[0] = WOOD[v * 3];
          rc3[1] = WOOD[v * 3 + 1];
          rc3[2] = WOOD[v * 3 + 2];
        } else {
          const int fb = (fr * rc) >> 8;
          const int s = SHADE[fb];
          const int g = ((((baseT[fb] + hp) & 0xffff) * mply) >> 8) & 255;
          int v = (b * s) >> 8;
          v = (v * PLY[plyOff + g]) >> 8;
          v = (v * rm[k]) >> 8;
          v = v > 255 ? 255 : v;
          v -= dk;
          v = v < 0 ? 0 : v;
          const int o = (k * 256 + v) * 3;
          const int w = TRM[k * 384 + fb + trs];
          if (w) {
            rc3[0] = COLK[o] + (((COLR[v * 3] - COLK[o]) * w) >> 8);
            rc3[1] = COLK[o + 1] + (((COLR[v * 3 + 1] - COLK[o + 1]) * w) >> 8);
            rc3[2] = COLK[o + 2] + (((COLR[v * 3 + 2] - COLK[o + 2]) * w) >> 8);
          } else {
            rc3[0] = COLK[o];
            rc3[1] = COLK[o + 1];
            rc3[2] = COLK[o + 2];
          }
        }
        if (x == xl || x == xr) {
          const int cov = x == xl ? covL : covR;
          int bg3[3];
          bgPixel(x, xl, xr, bgRow, gy, bg3);
          c[0] = (rc3[0] * cov + bg3[0] * (16 - cov)) >> 4;
          c[1] = (rc3[1] * cov + bg3[1] * (16 - cov)) >> 4;
          c[2] = (rc3[2] * cov + bg3[2] * (16 - cov)) >> 4;
        } else {
          c[0] = rc3[0];
          c[1] = rc3[1];
          c[2] = rc3[2];
        }
      }
      PFCanvas::setPixel(x, y, (uint8_t)c[0], (uint8_t)c[1], (uint8_t)c[2]);
    }
  }
  PFCanvas::present();
}
}  // namespace RopeCloser
