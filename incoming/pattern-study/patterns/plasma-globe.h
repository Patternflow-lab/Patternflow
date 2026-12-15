// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Plasma Globe
// Author:  patternflow-lab
// Lineage: the plasma globe or Tesla globe (Nikola Tesla's discharge tubes of the 1890s, the toy by Bill Parker, 1971, from memory); the streamer picture after Townsend and Meek (about 1940, from memory); the drawing original, pattern round 331
// Twin:    incoming/pattern-study/patterns/plasma-globe.js (the JavaScript is the source of truth)
//
// The device's copy of Plasma Globe, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. A frame is one 16-bit accumulator of 64 by 128 LEDs. The haze is a
// table, each filament is a polyline of 3 LED strokes, and a stroke steps along
// its long axis one LED at a time and adds a row of a cross-section table (10
// widths, 8 sub-LED positions, 14 taps), so a LED on a stroke costs one table
// read and one multiply. The last pass turns the accumulator into colour with
// one read of a 1024-entry ramp that is rebuilt only when Gas or Pressure
// moves. No libm call runs after setup(), nothing is allocated after setup(),
// and the statics come to about 26 KB; the filament pool and the two frame
// sized tables come from PFMem. The clocks are 32-bit integers that wrap by
// themselves. The random draws are made in the order the JavaScript makes them.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace PlasmaGlobe {
const char* NAME = "Plasma Globe";
const char* const KNOB_LABELS[4] = {"Fingers", "Forks", "Pressure", "Gas"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int N = FRAME_W * FRAME_H;
constexpr int CX = 32, CY = 64;
constexpr float R0 = 3.0f;
constexpr int NCLS = 10, NSF = 8, NTAP = 14, TAPOFF = 6;
constexpr int NV = 40, MAXF = 64, NFK = 5, FPS = 16;
constexpr float SPV = 3.0f;
constexpr float IDX = 162.97466f;   // table steps in one radian
constexpr float FO = 0.1f, FI = 0.09f;
constexpr float RG = 1.3f;          // gain from accumulator to the tone curve
constexpr int BH = 14, BW = 29;     // the electrode sprite
constexpr int PH = 16, PW = 33;     // a pad sprite

// knobs, opening where the Lab opens them
float fingers = 1.0f;
float forks = 1.0f;
float pressure = 0.0f;
float gas = 0.06f;

const float BASE[4] = {-1.2f, 1.95f, 0.8f, -2.3f};
// gas colours, each halo, mid, core: argon, xenon, helium, neon
const float GAS[4][3][3] = {
    {{0.5f, 0.1f, 0.9f}, {0.8f, 0.18f, 1.0f}, {1.0f, 0.82f, 1.0f}},
    {{0.08f, 0.3f, 0.9f}, {0.2f, 0.55f, 1.0f}, {0.85f, 0.97f, 1.0f}},
    {{0.8f, 0.16f, 0.5f}, {1.0f, 0.3f, 0.62f}, {1.0f, 0.92f, 0.95f}},
    {{0.9f, 0.14f, 0.03f}, {1.0f, 0.3f, 0.05f}, {1.0f, 0.78f, 0.5f}},
};
// what each gas does to the discharge: width of the filaments, how many there are, how much they branch
const float GW[4] = {1.0f, 0.85f, 1.15f, 1.35f}, GN[4] = {1.0f, 1.15f, 0.9f, 0.8f}, GK[4] = {1.0f, 1.2f, 0.85f, 0.7f};
const uint8_t BAY[16] = {0, 2, 0, 2, 3, 1, 3, 1, 0, 2, 0, 2, 3, 1, 3, 1};

float SF[1024];             // sine, 1024 steps a turn
float ENV[128];             // sideways swing, growing away from the ball
float SQ[65], PADF[65];
uint16_t TMA[1025], TMB[1025];
uint8_t PROF[NCLS * NSF * NTAP];
uint8_t LO[NCLS], HI[NCLS];
uint8_t NZ[4096];
uint16_t BALL[BW * BW];
uint16_t PADV[PW * PW];
uint8_t PADRI[PW * PW], RIPENV[PW * PW], RING[256];
uint8_t ramp[1024 * 3];
int rampG = -1, rampP = -1;
uint8_t* HAZE = nullptr;
uint16_t* acc = nullptr;

struct Fil {
  float ux, uy, u;
  uint32_t seed;
  float left, age, dying, clk, jclk;
  float wid, inten, reach, fan;
  int fcur;
  float blend, amp0, amp1, cyc0, cyc1, ph0, ph1, om0, om1;
  float fp[NFK * FPS];
};
Fil* fil = nullptr;
int nf = 0;
int sc = 0;
bool first = true;

struct Finger {
  uint32_t ph[4];
  uint32_t rate[4];
  float a1, a2, a3, x, y, w;
};
Finger fing[4];
uint32_t sa[3], sw[3], fl[2], nm[2], rp;
int32_t sr[3];
float sS[3], cS[3];
float wts[4] = {1.0f, 0.0f, 0.0f, 0.0f};
float wsum = 1.0f, fsh = 0.5f, swell = 1.0f, flick = 1.0f;
float fv = 1.0f, fk = 1.0f, pr = 0.0f, gs = 0.06f;
float gn = 1.0f, ampS, fqS, spS, jA, rate, slots, lenS, sigC, gi, hz, jr;

float MX[NV], MY[NV], MI[NV], MS[NV];
float FX[24], FY[24], FIv[24], FS[24], FH[24];
float TX[16], TY[16], TI[16], TS[16], TH[16];

inline float clf(float v, float a, float b) { return v < a ? a : v > b ? b : v; }
inline int cli(int v, int a, int b) { return v < a ? a : v > b ? b : v; }
inline float lerpf(float a, float b, float t) { return a + (b - a) * t; }
inline float absf(float x) { return x < 0.0f ? -x : x; }
inline float smf(float a, float b, float x) {
  const float t = clf((x - a) / (b - a), 0.0f, 1.0f);
  return t * t * (3.0f - 2.0f * t);
}
inline float rndf() { return (float)(esp_random() >> 8) * (1.0f / 16777216.0f); }
inline uint32_t hash2(uint32_t a, uint32_t b) {
  uint32_t h = (a * 0x9e3779b1u) ^ (b * 0x85ebca6bu);
  h ^= h >> 15;
  h *= 0x2c1b3c6du;
  h ^= h >> 12;
  h *= 0x297a2d39u;
  h ^= h >> 15;
  return h;
}
inline float hf(uint32_t a, uint32_t b) { return (float)(hash2(a, b) >> 8) * (1.0f / 16777216.0f); }
inline float rsq(float x) {
  union {
    float f;
    int32_t i;
  } u;
  u.f = x;
  u.i = 0x5f3759df - (u.i >> 1);
  float y = u.f;
  y = y * (1.5f - 0.5f * x * y * y);
  return y * (1.5f - 0.5f * x * y * y);
}
// the angle of (dx, dy) in table steps, from a rational arctangent
inline float ang1024(float dx, float dy) {
  const float ax = absf(dx), ay = absf(dy), mx = ax > ay ? ax : ay;
  if (mx < 1e-6f) return 0.0f;
  const float a = (ax > ay ? ay : ax) / mx;
  float r = a * (0.9724f - 0.192f * a * a);
  if (ay > ax) r = 1.5708f - r;
  if (dx < 0.0f) r = 3.14159f - r;
  if (dy < 0.0f) r = -r;
  return r * IDX;
}

void setup() {
  for (int i = 0; i < 1024; i++) SF[i] = sinf((float)i * (6.2831853f / 1024.0f));
  for (int i = 0; i < 128; i++) ENV[i] = 1.0f - expf(-(float)i / 12.0f);
  for (int i = 0; i <= 64; i++) {
    SQ[i] = sqrtf(1.0f - (float)i / 64.0f);
    const float t = clf(((float)i / 64.0f - 0.55f) / 0.45f, 0.0f, 1.0f);
    PADF[i] = t * t * (3.0f - 2.0f * t);
  }
  for (int i = 0; i <= 1024; i++) {
    const float v = 1.0f - expf(-(float)i / 256.0f);
    TMA[i] = (uint16_t)PFMath::ifloor(65535.0f * powf(v, 1.05f) + 0.5f);
    TMB[i] = (uint16_t)PFMath::ifloor(65535.0f * powf(v, 1.4f) + 0.5f);
  }
  for (int c = 0; c < NCLS; c++) {
    const float sc0 = 0.6f + 0.035f * (float)c, sg = 1.2f + 0.2f * (float)c, ss = 2.5f + 0.45f * (float)c;
    int lo = NTAP, hi = 0;
    for (int s = 0; s < NSF; s++)
      for (int k = 0; k < NTAP; k++) {
        const float d = (float)(k - TAPOFF) + 0.5f - ((float)s + 0.5f) / 8.0f;
        const float v = (0.55f * expf(-d * d / (2.0f * sc0 * sc0)) + 0.36f * expf(-d * d / (2.0f * sg * sg)) +
                         0.12f * expf(-d * d / (2.0f * ss * ss))) / 1.03f;
        const int q = PFMath::ifloor(255.0f * v + 0.5f);
        PROF[(c * NSF + s) * NTAP + k] = (uint8_t)q;
        if (q >= 3) {
          if (k < lo) lo = k;
          if (k > hi) hi = k;
        }
      }
    LO[c] = (uint8_t)lo;
    HI[c] = (uint8_t)hi;
  }
  for (int i = 0; i < 4096; i++) NZ[i] = (uint8_t)(hash2((uint32_t)i, 0x7f4a7c15u) >> 24);
  HAZE = (uint8_t*)PFMem::alloc(N);
  acc = (uint16_t*)PFMem::alloc(N * sizeof(uint16_t));
  fil = (Fil*)PFMem::alloc(MAXF * sizeof(Fil));
  for (int y = 0; y < FRAME_H; y++)
    for (int x = 0; x < FRAME_W; x++) {
      const float rx = (float)x + 0.5f - (float)CX, ry = ((float)y + 0.5f - (float)CY) * 0.8f;
      HAZE[y * FRAME_W + x] = (uint8_t)PFMath::ifloor(255.0f * expf(-(rx * rx + ry * ry) / (2.0f * 27.0f * 27.0f)) + 0.5f);
    }
  for (int y = 0; y < BW; y++)
    for (int x = 0; x < BW; x++) {
      const float dx = (float)(x - BH), dy = (float)(y - BH), r2 = dx * dx + dy * dy, r = sqrtf(r2), rb = 4.1f;
      const float disc = clf(rb + 0.5f - r, 0.0f, 1.0f);
      const float hot = disc * (2.2f + 1.5f * (1.0f - clf(r / rb, 0.0f, 1.0f)));
      BALL[y * BW + x] = (uint16_t)PFMath::ifloor(
          256.0f * (0.5f * hot + 0.5f * expf(-r2 / (2.0f * 4.0f * 4.0f)) + 0.2f * expf(-r2 / (2.0f * 6.0f * 6.0f))) + 0.5f);
    }
  for (int y = 0; y < PW; y++)
    for (int x = 0; x < PW; x++) {
      const float dx = (float)(x - PH), dy = (float)(y - PH), r2 = dx * dx + dy * dy, r = sqrtf(r2);
      const int i = y * PW + x;
      PADV[i] = (uint16_t)PFMath::ifloor(256.0f * (0.65f * expf(-r2 / (2.0f * 2.8f * 2.8f)) + 0.5f * expf(-r2 / (2.0f * 4.2f * 4.2f)) +
                                                     0.2f * expf(-r2 / (2.0f * 8.0f * 8.0f))) + 0.5f);
      PADRI[i] = (uint8_t)(PFMath::ifloor(r * 256.0f / 7.0f + 0.5f) & 255);
      const float t = clf((r - 3.0f) / 3.0f, 0.0f, 1.0f);
      RIPENV[i] = (uint8_t)PFMath::ifloor(255.0f * expf(-r / 8.0f) * t * t * (3.0f - 2.0f * t) + 0.5f);
    }
  for (int k = 0; k < 256; k++) {
    float c = cosf((float)k * (6.2831853f / 256.0f));
    c = c > 0.0f ? c : 0.0f;
    RING[k] = (uint8_t)PFMath::ifloor(128.0f * c * c + 0.5f);
  }

  // the globe's own clocks and fingers, drawn in the order the JavaScript draws them
  nf = 0;
  sc = 0;
  first = true;
  rampG = -1;
  rampP = -1;
  for (int f = 0; f < 4; f++) {
    Finger& F = fing[f];
    for (int k = 0; k < 4; k++) F.ph[k] = esp_random();
    float per[4];
    per[0] = 41.0f + rndf() * 30.0f;
    per[1] = 67.0f + rndf() * 42.0f;
    per[2] = 17.0f + rndf() * 9.0f;
    per[3] = 53.0f + rndf() * 31.0f;
    for (int k = 0; k < 4; k++) F.rate[k] = (uint32_t)(4294.967296f / per[k]);
    F.a1 = 0.42f + rndf() * 0.08f;
    F.a2 = 0.26f + rndf() * 0.06f;
    F.a3 = 0.1f;
    F.x = (float)CX;
    F.y = (float)CY;
    F.w = 0.0f;
  }
  rp = esp_random();
  for (int i = 0; i < 3; i++) sa[i] = esp_random();
  sr[0] = (int32_t)(4294.967296f / (31.0f + rndf() * 25.0f));
  sr[1] = -(int32_t)(4294.967296f / (21.0f + rndf() * 16.0f));
  sr[2] = (int32_t)(4294.967296f / (14.0f + rndf() * 10.0f));
  for (int i = 0; i < 3; i++) sw[i] = esp_random();
  for (int i = 0; i < 2; i++) nm[i] = esp_random();
  for (int i = 0; i < 2; i++) fl[i] = esp_random();
  for (int i = 0; i < 3; i++) {
    sS[i] = 0.0f;
    cS[i] = 1.0f;
  }
}

inline void weights() {
  wts[0] = 1.0f;
  wts[1] = clf(fv - 1.0f, 0.0f, 1.0f);
  wts[2] = clf(fv - 2.0f, 0.0f, 1.0f);
  wts[3] = clf(fv - 3.0f, 0.0f, 1.0f);
  wsum = wts[0] + wts[1] + wts[2] + wts[3];
}

// which finger a ticket goes to, -1 for none: the lowest tickets are free
inline int bindOf(float u) {
  if (u < fsh) return -1;
  const float q = (u - fsh) / (1.0f - fsh) * wsum;
  float cum = 0.0f;
  for (int n = 0; n < 4; n++) {
    cum += wts[n];
    if (q < cum) return n;
  }
  return 3;
}

// how active the gas is toward direction (ux, uy): three slow waves round the ball
inline float act(float ux, float uy) {
  const float s2 = 2.0f * ux * uy, c2 = ux * ux - uy * uy, s3 = 3.0f * uy - 4.0f * uy * uy * uy, c3 = 4.0f * ux * ux * ux - 3.0f * ux;
  const float v = 1.0f + 0.6f * (0.8f * (uy * cS[0] + ux * sS[0]) + 0.6f * (s2 * cS[1] + c2 * sS[1]) + 0.4f * (s3 * cS[2] + c3 * sS[2]));
  return v < 0.4f ? 0.4f : v > 1.45f ? 1.45f : v;
}

void spawn(Fil& f) {
  sc++;
  const float u = rndf();
  const uint32_t seed = esp_random();
  const float left = 0.5f + 0.9f * rndf();
  int c[6];
  for (int i = 0; i < 6; i++) c[i] = (int)(esp_random() >> 22);
  int a = c[0];
  if (bindOf(u) < 0) {
    // a free filament takes the widest gap among the free ones, best of six tries
    float best = -1.0f;
    for (int i = 0; i < 6; i++) {
      const float cx = SF[(c[i] + 256) & 1023], cy = SF[c[i]];
      float m = -1.0f;
      for (int j = 0; j < nf; j++) {
        const Fil& o = fil[j];
        if (o.dying >= 0.0f || o.fcur >= 0) continue;
        const float d = cx * o.ux + cy * o.uy;
        if (d > m) m = d;
      }
      const float s = (1.0f - m) * act(cx, cy);
      if (s > best) {
        best = s;
        a = c[i];
      }
    }
  }
  f.ux = SF[(a + 256) & 1023];
  f.uy = SF[a];
  f.u = u;
  f.seed = seed;
  f.left = left;
  f.age = 0.0f;
  f.dying = -1.0f;
  f.clk = 0.0f;
  f.fcur = -1;
  f.blend = 0.0f;
  f.jclk = hf(seed, 14) * 64.0f;
  f.wid = 0.88f + 0.3f * hf(seed, 1);
  f.inten = 0.75f + 0.5f * hf(seed, 2);
  f.reach = 55.0f + 70.0f * hf(seed, 3);
  float wy = (float)(((uint32_t)sc * 0x9e3779b9u) >> 8) * (1.0f / 16777216.0f) + 0.05f * hf(seed, 4);
  if (wy >= 1.0f) wy -= 1.0f;
  f.fan = (wy - 0.5f) * 3.0f;
  f.amp0 = 0.7f + 0.5f * hf(seed, 5);
  f.amp1 = 0.6f * (0.7f + 0.5f * hf(seed, 6));
  f.cyc0 = 0.7f + 0.6f * hf(seed, 7);
  f.cyc1 = 1.6f + hf(seed, 8);
  f.ph0 = hf(seed, 9);
  f.ph1 = hf(seed, 10);
  f.om0 = (hf(seed, 13) < 0.5f ? -1.0f : 1.0f) * (0.9f + 0.6f * hf(seed, 11)) / 6.2832f;
  f.om1 = (hf(seed, 15) < 0.5f ? -1.0f : 1.0f) * (1.7f + 0.8f * hf(seed, 12)) / 6.2832f;
  for (int j = 0; j < NFK; j++) {
    const uint32_t b = (uint32_t)(32 + j * FPS);
    float* o = f.fp + j * FPS;
    o[0] = ((float)j + 0.2f + 0.6f * hf(seed, b)) / (float)NFK * 0.92f;
    o[1] = 0.18f + 0.72f * hf(seed, b + 1);
    o[2] = hf(seed, b + 2) < 0.5f ? -1.0f : 1.0f;
    o[3] = (0.35f + 0.65f * hf(seed, b + 3)) * IDX;
    o[4] = 18.0f + 34.0f * hf(seed, b + 4);
    o[5] = (hf(seed, b + 5) - 0.5f) * 0.05f * IDX;
    o[6] = hf(seed, b + 6);
    o[7] = (hf(seed, b + 7) < 0.5f ? -1.0f : 1.0f) * (1.2f + 1.8f * hf(seed, b + 8)) / 6.2832f;
    o[8] = 0.5f + 0.45f * hf(seed, b + 9);
    o[9] = 0.3f + 0.5f * hf(seed, b + 10);
    o[10] = hf(seed, b + 11) < 0.5f ? -1.0f : 1.0f;
    o[11] = (0.4f + 0.7f * hf(seed, b + 12)) * IDX;
    o[12] = 5.0f + 9.0f * hf(seed, b + 13);
    o[13] = (hf(seed, b + 14) - 0.5f) * 0.05f * IDX;
    o[14] = hf(seed, b + 15);
  }
}

float rimX, rimY;
// the contact point of a finger: on a rim 26 LED across and 54 up or down from the middle, scaled by rs
inline void rim(float th, float rs) {
  const int i = PFMath::ifloor(th * IDX);
  const float c = SF[(i + 256) & 1023], s = SF[i & 1023];
  float d = 54.0f * rs;
  if (absf(c) > 1e-3f) {
    const float q = 26.0f * rs / absf(c);
    if (q < d) d = q;
  }
  if (absf(s) > 1e-3f) {
    const float q = 56.0f * rs / absf(s);
    if (q < d) d = q;
  }
  rimX = (float)CX + c * d;
  rimY = (float)CY + s * d;
}

// what Pressure and Forks make of the picture's constants
inline void derive() {
  const float p = pr;
  ampS = lerpf(1.0f, 0.6f, p);
  fqS = lerpf(0.85f, 1.5f, p);
  spS = lerpf(0.5f, 1.7f, p);
  jA = lerpf(0.9f, 1.5f, p);
  rate = lerpf(0.59f, 3.2f, p * (1.2f - 0.2f * p));
  const float g3 = gs * 3.0f;
  const int gk = g3 < 2.0f ? (int)g3 : 2;
  const float gf = smf(0.0f, 1.0f, g3 - (float)gk);
  const float gw = lerpf(GW[gk], GW[gk + 1], gf), gkf = lerpf(GK[gk], GK[gk + 1], gf);
  gn = lerpf(GN[gk], GN[gk + 1], gf);
  const float sl = (float)NFK * gkf;
  slots = (sl < (float)NFK ? sl : (float)NFK) - 3.4f * p;
  lenS = lerpf(1.0f, 0.5f, p);
  sigC = lerpf(0.92f, 0.64f, p) * gw;
  gi = lerpf(1.0f, 0.62f, p);
  hz = lerpf(26.0f, 11.0f, p);
  jr = lerpf(3.2f, 6.5f, p);
}

void step(uint32_t us) {
  const float dt = (float)us * 1e-6f;
  for (int i = 0; i < 3; i++) sa[i] += us * (uint32_t)sr[i];
  sw[0] += us * 115u;
  sw[1] += us * 59u;
  sw[2] += us * 186u;
  nm[0] += us * 99u;
  nm[1] += us * 60u;
  fl[0] += us * 8956u;
  fl[1] += us * 20303u;
  rp += us * 3681u;
  for (int i = 0; i < 3; i++) {
    const int j = (int)(sa[i] >> 22);
    sS[i] = SF[j];
    cS[i] = SF[(j + 256) & 1023];
  }
  swell = 1.0f + 0.06f * SF[sw[0] >> 22] + 0.04f * SF[sw[1] >> 22] + 0.035f * SF[sw[2] >> 22];
  flick = 1.0f + 0.05f * SF[fl[0] >> 22] + 0.03f * SF[fl[1] >> 22];

  weights();
  for (int f = 0; f < 4; f++) {
    Finger& F = fing[f];
    for (int k = 0; k < 4; k++) F.ph[k] += us * F.rate[k];
    const float th = BASE[f] + F.a1 * SF[F.ph[0] >> 22] + F.a2 * SF[F.ph[1] >> 22] + F.a3 * SF[F.ph[2] >> 22];
    rim(th, 0.78f + 0.22f * SF[F.ph[3] >> 22]);
    F.x = rimX;
    F.y = rimY;
    F.w = wts[f];
  }

  const float p = pr;
  int nT = (int)((10.0f + 18.0f * p * (0.9f + 0.1f * p) + (1.0f + 2.0f * p) * 0.6f * (SF[nm[0] >> 22] + SF[nm[1] >> 22])) * gn + 0.5f);
  nT = cli(nT, 6, 40);
  const float share = (3.0f + 1.5f * p) * wsum / (float)nT;
  fsh = 1.0f - (share < 0.75f ? share : 0.75f);

  int live = 0;
  for (int i = 0; i < nf; i++)
    if (fil[i].dying < 0.0f) live++;
  while (live < nT && nf < MAXF) {
    spawn(fil[nf]);
    nf++;
    live++;
  }
  if (live > nT) {
    int extra = live - nT, tries = 0;
    while (extra > 0 && tries < 400) {
      Fil& f = fil[esp_random() % (uint32_t)nf];
      tries++;
      if (f.dying < 0.0f) {
        f.dying = 0.0f;
        extra--;
      }
    }
  }
  const float x6 = dt * 6.0f, bl = x6 / (1.0f + x6);
  for (int i = nf - 1; i >= 0; i--) {
    Fil& f = fil[i];
    f.age += dt;
    f.clk += dt * spS;
    f.jclk += dt * jr;
    if (f.dying < 0.0f) {
      f.left -= dt * rate;
      if (f.left <= 0.0f) f.dying = 0.0f;
    } else {
      f.dying += dt;
      if (f.dying >= FO) {
        fil[i] = fil[nf - 1];
        nf--;
        continue;
      }
    }
    const int fd = bindOf(f.u);
    float target = 0.0f;
    if (fd == f.fcur && fd >= 0) target = wts[fd];
    if (f.age <= dt * 1.5f && f.blend == 0.0f) {
      f.fcur = fd;
      f.blend = fd >= 0 ? wts[fd] : 0.0f;
    } else {
      f.blend += (target - f.blend) * bl;
      if (f.blend < 0.02f && fd != f.fcur) {
        f.fcur = fd;
        f.blend = 0.0f;
      }
    }
  }
  live = 0;
  for (int i = 0; i < nf; i++)
    if (fil[i].dying < 0.0f) live++;
  while (live < nT && nf < MAXF) {
    spawn(fil[nf]);
    nf++;
    live++;
  }
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &fingers, 1.0f, 4.0f, 3.0f / 48.0f);
  PFParams::apply(input, 1, &forks, 0.0f, 1.0f, 1.0f / 48.0f);
  PFParams::apply(input, 2, &pressure, 0.0f, 1.0f, 1.0f / 48.0f);
  PFParams::apply(input, 3, &gas, 0.0f, 1.0f, 1.0f / 48.0f);
  fv = clf(fingers, 1.0f, 4.0f);
  fk = clf(forks, 0.0f, 1.0f);
  pr = clf(pressure, 0.0f, 1.0f);
  gs = clf(gas, 0.0f, 1.0f);
  derive();
  if (dt > 0.1f) dt = 0.1f;
  const uint32_t us = (uint32_t)(dt * 1000000.0f + 0.5f);
  if (first) {
    first = false;
    // the globe has been running for a while: stagger the filaments and let the clocks go round
    step(33333u);
    for (int i = 0; i < nf; i++) {
      fil[i].left *= rndf();
      fil[i].age = 1.0f + rndf();
    }
    for (int i = 0; i < 20; i++) step(33333u);
  }
  step(us);
}

// one straight stretch of a filament, stepped along its long axis, one LED at a time
inline void seg(float x0, float y0, float x1, float y1, float i0, float i1, float sig) {
  const float dx = x1 - x0, dy = y1 - y0;
  const float adx = absf(dx), ady = absf(dy);
  if (adx < 1e-4f && ady < 1e-4f) return;
  const bool xmaj = adx >= ady;
  // minor over major, squared, widens the section across a diagonal
  const float sl = xmaj ? ady / adx : adx / ady;
  const float sg = sig * (1.0f + 0.41f * sl * sl);
  int cls = (int)((sg - 0.58f) * 7.142857f + 0.5f);
  cls = cls < 0 ? 0 : cls > NCLS - 1 ? NCLS - 1 : cls;
  const int lo = LO[cls], hi = HI[cls], cb = cls * NSF * NTAP;
  float a0, b0, a1, b1;   // along, across
  if (xmaj) {
    a0 = x0; b0 = y0; a1 = x1; b1 = y1;
  } else {
    a0 = y0; b0 = x0; a1 = y1; b1 = x1;
  }
  if (a1 < a0) {
    float t = a0; a0 = a1; a1 = t;
    t = b0; b0 = b1; b1 = t;
    t = i0; i0 = i1; i1 = t;
  }
  const float da = a1 - a0, slope = (b1 - b0) / da, di = (i1 - i0) / da;
  const int amax = xmaj ? FRAME_W : FRAME_H, bmax = xmaj ? FRAME_H : FRAME_W;
  int c0 = PFMath::ifloor(a0 - 0.5f) + 1, c1 = PFMath::ifloor(a1 - 0.5f) + 1;   // columns whose centre is in [a0, a1)
  if (c0 < 0) c0 = 0;
  if (c1 > amax) c1 = amax;
  const int ast = xmaj ? 1 : FRAME_W, bst = xmaj ? FRAME_W : 1;
  for (int c = c0; c < c1; c++) {
    const float t = (float)c + 0.5f - a0;
    const float m = b0 + t * slope;
    const int ii = (int)(i0 + t * di);
    if (ii <= 0) continue;
    const int j0 = PFMath::ifloor(m);
    const int sf = (int)((m - (float)j0) * 8.0f);
    const uint8_t* pf = PROF + cb + sf * NTAP;
    int jb = j0 - TAPOFF + lo;
    uint16_t* col = acc + c * ast;
    for (int k = lo; k <= hi; k++, jb++) {
      if (jb < 0 || jb >= bmax) continue;
      col[jb * bst] = (uint16_t)(col[jb * bst] + ((pf[k] * ii) >> 8));
    }
  }
}

inline void stroke(const float* X, const float* Y, const float* I, const float* Sg, int n, float alpha) {
  for (int k = 0; k + 1 < n; k++) {
    const float xa = X[k], ya = Y[k], xb = X[k + 1], yb = Y[k + 1];
    if ((xa < -8.0f && xb < -8.0f) || (xa > FRAME_W + 8.0f && xb > FRAME_W + 8.0f) || (ya < -8.0f && yb < -8.0f) ||
        (ya > FRAME_H + 8.0f && yb > FRAME_H + 8.0f))
      continue;
    seg(xa, ya, xb, yb, I[k] * alpha, I[k + 1] * alpha, 0.5f * (Sg[k] + Sg[k + 1]));
  }
}

// a branch from (sx, sy) heading ha (table steps), len LED long; returns the vertex count
int branch(float sx, float sy, float ha, float len, float curv, float ph, float om, float clk, float w0, float i0, float wob,
           uint32_t seed, int slot, float ut, float* X, float* Y, float* I, float* Sg, float* Hd, int cap) {
  int m = (int)(len / SPV) + 1;
  m = m < 2 ? 2 : m > cap - 1 ? cap - 1 : m;
  const float st = len / (float)m;
  float x = sx, y = sy;
  X[0] = x; Y[0] = y; I[0] = i0; Sg[0] = w0; Hd[0] = ha;
  for (int k = 1; k <= m; k++) {
    const float d = (float)k * st, u = (float)k / (float)m;
    const float a = ha + curv * d + wob * SF[PFMath::ifloor((ph + om * clk + 0.047f * d) * 1024.0f) & 1023];
    const int ai = PFMath::ifloor(a);
    const float cx = SF[(ai + 256) & 1023], cy = SF[ai & 1023];
    x += cx * st;
    y += cy * st;
    const uint32_t kb = seed + (uint32_t)k * 37u;
    const uint32_t ix = (kb + (uint32_t)slot * 1021u) & 4095u, iy = (kb + (uint32_t)(slot + 1) * 1021u) & 4095u;
    const float j = (lerpf((float)NZ[ix], (float)NZ[iy], ut) * (1.0f / 127.5f) - 1.0f) * 1.5f * jA;
    X[k] = x - cy * j;
    Y[k] = y + cx * j;
    Sg[k] = w0 * (1.0f - 0.25f * u);
    I[k] = i0 * (1.0f - 0.7f * u);
    Hd[k] = a;
  }
  return m + 1;
}

void drawFilament(const Fil& f, float alpha) {
  const float p = pr;
  const float bs = f.blend > 0.0f ? f.blend : 0.0f;
  float ex = (float)CX + 100.0f * f.ux, ey = (float)CY + 100.0f * f.uy;
  if (f.fcur >= 0 && bs > 0.0f) {
    const Finger& F = fing[f.fcur];
    ex += (F.x - ex) * bs;
    ey += (F.y - ey) * bs;
  }
  const float dx = ex - (float)CX, dy = ey - (float)CY, r2 = dx * dx + dy * dy, rs = rsq(r2);
  const float Lt = r2 * rs, ux = dx * rs, uy = dy * rs, vx = -uy, vy = ux;
  // where the straight line leaves the panel
  float ext = 1e9f;
  if (ux > 1e-4f) {
    const float q = (FRAME_W + 14.0f - (float)CX) / ux;
    if (q < ext) ext = q;
  } else if (ux < -1e-4f) {
    const float q = (-14.0f - (float)CX) / ux;
    if (q < ext) ext = q;
  }
  if (uy > 1e-4f) {
    const float q = (FRAME_H + 14.0f - (float)CY) / uy;
    if (q < ext) ext = q;
  } else if (uy < -1e-4f) {
    const float q = (-14.0f - (float)CY) / uy;
    if (q < ext) ext = q;
  }
  float Lv = Lt < ext ? Lt : ext;
  bool limited = false;
  if (bs < 0.5f && f.reach < Lv) {
    Lv = f.reach;
    limited = true;
  }
  int n = (int)((Lv - R0) / SPV) + 1;
  n = n < 3 ? 3 : n > NV - 2 ? NV - 2 : n;
  const float stp = (Lv - R0) / (float)n;
  const float clk = f.clk;
  const uint32_t seed = f.seed;
  const float A0 = 5.0f * ampS, a0 = f.amp0 * A0, a1 = f.amp1 * A0;
  const float q0 = f.cyc0 * fqS * (1024.0f / 60.0f), q1 = f.cyc1 * fqS * (1024.0f / 60.0f);
  const int t0 = PFMath::ifloor((f.ph0 + f.om0 * clk) * 1024.0f), t1 = PFMath::ifloor((f.ph1 + f.om1 * clk) * 1024.0f);
  const float ac = act(ux, uy);
  const float ibase = 256.0f * 0.82f * f.inten * gi * ac, sbase = sigC * f.wid;
  const int slot = PFMath::ifloor(f.jclk);
  const float ut0 = f.jclk - (float)slot, ut = ut0 * ut0 * (3.0f - 2.0f * ut0);
  const float fz = 1.0f + 0.3f * p, bq = 1.0f - 0.5f * bs * (1.0f - 0.6f * p);
  for (int k = 0; k <= n; k++) {
    const float d = R0 + (float)k * stp, s = d * rs;
    float sb = s * bs;
    sb = sb > 1.0f ? 1.0f : sb;
    const int di = (int)(d - R0);
    const int sq = (int)(sb * 64.0f);
    const float env = ENV[di > 127 ? 127 : di] * SQ[sq];
    const float w = a0 * SF[((int)(d * q0) + t0) & 1023] + a1 * SF[((int)(d * q1) + t1) & 1023];
    const float om = 1.0f - sb;
    const uint32_t kb = seed + (uint32_t)k * 37u;
    const uint32_t ix = (kb + (uint32_t)slot * 1021u) & 4095u, iy = (kb + (uint32_t)(slot + 1) * 1021u) & 4095u;
    const float dd = (d - R0) * 0.125f;
    const float j = (lerpf((float)NZ[ix], (float)NZ[iy], ut) * (1.0f / 127.5f) - 1.0f) * 2.2f * jA * (dd < 1.0f ? dd : 1.0f);
    const float lat = env * w + bs * f.fan * fz * (d - R0) * om * om + j;
    MX[k] = (float)CX + ux * d + vx * lat;
    MY[k] = (float)CY + uy * d + vy * lat;
    const float pad = PADF[sq];
    const float nb = clf((d - R0) * (1.0f / 16.0f), 0.0f, 1.0f), nbs = nb * nb * (3.0f - 2.0f * nb);
    float iv = ibase * bq * (1.0f - 0.45f * clf((d - 15.0f) * (1.0f / 85.0f), 0.0f, 1.0f)) * (1.0f + 0.2f * pad) *
               (1.0f - (0.3f + 0.3f * p) * (1.0f - nbs));
    if (limited) {
      const float tp = (float)(n - k) * (1.0f / (0.28f * (float)n));
      if (tp < 1.0f) iv *= tp;
    }
    MI[k] = iv;
    const float dn = d * (1.0f / 90.0f);
    MS[k] = sbase * (1.0f + 0.3f * pad) * (1.0f - 0.25f * (dn < 1.0f ? dn : 1.0f));
  }
  const int m = n + 1;
  stroke(MX, MY, MI, MS, m, alpha);

  if (fk > 0.001f) {
    const float ba = ang1024(ux, uy);
    for (int j = 0; j < NFK; j++) {
      const float* o = f.fp + j * FPS;
      const int k0 = cli(PFMath::ifloor(o[1] * (float)(m - 1) + 0.5f), 2, m - 3);
      const float a = clf((fk - o[0]) * 6.0f, 0.0f, 1.0f) * clf(slots - (float)j, 0.0f, 1.0f) *
                      (1.0f - smf(0.45f, 0.8f, (R0 + (float)k0 * stp) * rs * bs)) * (1.0f - 0.7f * bs);
      if (a < 0.02f) continue;
      const float len = o[4] * lenS * (0.4f + 0.6f * a);
      const int nb2 = branch(MX[k0], MY[k0], ba + o[2] * o[3], len, o[5], o[6], o[7], clk, MS[k0] * 0.85f, MI[k0] * 0.7f, 36.0f,
                             seed + (uint32_t)j * 977u, slot, ut, FX, FY, FIv, FS, FH, 24);
      stroke(FX, FY, FIv, FS, nb2, alpha * a);
      if (fk > 0.5f) {
        const float a2 = clf((fk - o[8]) * 5.0f, 0.0f, 1.0f) * a * (1.0f - 0.8f * p);
        if (a2 >= 0.03f) {
          const int kq = cli(PFMath::ifloor(o[9] * (float)(nb2 - 1) + 0.5f), 1, nb2 - 2);
          const float len2 = o[12] * lenS * (0.4f + 0.6f * a2);
          const int nt = branch(FX[kq], FY[kq], FH[kq] + o[10] * o[11], len2, o[13], o[14], 0.05f, clk, FS[kq] * 0.9f, FIv[kq] * 0.7f,
                                32.0f, seed + (uint32_t)j * 977u + 31u, slot, ut, TX, TY, TI, TS, TH, 16);
          stroke(TX, TY, TI, TS, nt, alpha * a * a2);
        }
      }
    }
  }
}

// the colour of every accumulator value, rebuilt when Gas or Pressure moves
void buildRamp(int gq, int pq) {
  const float g = (float)gq / 1024.0f;
  const int wB = pq;
  const float g3 = g * 3.0f;
  const int gk = g3 < 2.0f ? (int)g3 : 2;
  const float gf = smf(0.0f, 1.0f, g3 - (float)gk);
  float col[3][3];
  for (int l = 0; l < 3; l++)
    for (int c = 0; c < 3; c++) col[l][c] = lerpf(GAS[gk][l][c], GAS[gk + 1][l][c], gf);
  for (int a = 0; a < 1024; a++) {
    const float x = (float)a * (1.0f / 256.0f), w1 = smf(0.1f, 0.8f, x), w2 = smf(0.8f, 2.4f, x);
    for (int c = 0; c < 3; c++) {
      const float mix = (col[0][c] * (1.0f - w1) + col[1][c] * w1) * (1.0f - w2) + col[2][c] * w2;
      int vi = (int)(x * mix * RG * 256.0f);
      vi = vi > 1024 ? 1024 : vi;
      const int tm = ((int)TMA[vi] * (256 - wB) + (int)TMB[vi] * wB) >> 8;
      ramp[a * 3 + c] = (uint8_t)((tm * 255 + 32768) >> 16);
    }
  }
  rampG = gq;
  rampP = pq;
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  const int gq = (int)(gs * 1024.0f), pq = (int)(pr * 256.0f);
  if (rampG != gq || rampP != pq) buildRamp(gq, pq);
  for (int i = 0; i < N; i++) acc[i] = 0;

  for (int i = 0; i < nf; i++) {
    const Fil& f = fil[i];
    float al = 1.0f;
    if (f.age < FI) {
      const float t = f.age / FI;
      al = t * t * (3.0f - 2.0f * t);
    }
    if (f.dying >= 0.0f) {
      const float t = f.dying / FO;
      al *= 1.0f - t * t * (3.0f - 2.0f * t);
    }
    if (al < 0.01f) continue;
    drawFilament(f, al * swell);
  }

  // the electrode
  const int flk = (int)(256.0f * flick);
  for (int y = 0; y < BW; y++) {
    uint16_t* row = acc + (CY - BH + y) * FRAME_W + CX - BH;
    for (int x = 0; x < BW; x++) row[x] = (uint16_t)(row[x] + ((BALL[y * BW + x] * flk) >> 8));
  }
  // the pads
  const int rpi = (int)(rp >> 24);
  for (int f = 0; f < 4; f++) {
    const Finger& F = fing[f];
    if (F.w < 0.01f) continue;
    const int wq = (int)(256.0f * F.w * swell);
    const int px = PFMath::ifloor(F.x + 0.5f), py = PFMath::ifloor(F.y + 0.5f);
    for (int y = 0; y < PW; y++) {
      const int gy = py - PH + y;
      if (gy < 0 || gy >= FRAME_H) continue;
      for (int x = 0; x < PW; x++) {
        const int gx = px - PH + x;
        if (gx < 0 || gx >= FRAME_W) continue;
        const int i = y * PW + x;
        acc[gy * FRAME_W + gx] = (uint16_t)(acc[gy * FRAME_W + gx] + (((PADV[i] + ((RING[(PADRI[i] - rpi) & 255] * RIPENV[i]) >> 8)) * wq) >> 8));
      }
    }
  }

  const int hs = (int)(hz * swell);
  for (int y = 0; y < FRAME_H; y++) {
    const int row = y * FRAME_W;
    for (int x = 0; x < FRAME_W; x++) {
      const int i = row + x;
      int a = acc[i] + ((HAZE[i] * hs) >> 8) + BAY[((y & 3) << 2) | (x & 3)];
      a = a > 1023 ? 1023 : a;
      const int o = a * 3;
      PFCanvas::setPixel(x, y, ramp[o], ramp[o + 1], ramp[o + 2]);
    }
  }
  PFCanvas::present();
}
}  // namespace PlasmaGlobe
