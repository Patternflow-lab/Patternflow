// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Mode Chase
// Author:  patternflow-lab
// Lineage: generative adversarial networks, the discriminator D = p_data / (p_data + p_g) of the minimax game, and mode collapse on a ring of Gaussians (Ian Goodfellow and others, 2014, year from memory); mode hopping of a generator that chases a lagging discriminator (Luke Metz and others, "Unrolled GANs", 2016, year from memory); the flock, the kernel field and the drawing original, pattern round 334
// Twin:    incoming/pattern-study/patterns/mode-chase.js (the JavaScript is the source of truth)
//
// The device's copy of Mode Chase, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. A frame has two halves. The model is a 16 by 32 grid of 512 cells:
// the 48 points splat a Gaussian into 64 cells each (3,072 multiply-adds from a
// 256-step table), three smoothings and the division D = real / (real + fake)
// run once a cell, the real field of up to 12 lumps is rebuilt every fourth
// frame from a table of exp(-r^2), and each point steers by comparing the 12
// lumps' D about twice a second. The drawing reads the grid with a cubic: four
// multiplies a LED across a row of 16 sums made once a row, one palette read,
// then 12 rings and 48 points with tails stamped from tables of r squared. No
// LED costs a libm call; a frame calls sqrtf about 20 times at 3 lumps and about
// 45 at 12 (each pick takes one a lump), and powf once. setup() builds the tables: a 257-step ring spaced
// by arc length, two Gaussians, exp(-i/16), a ring, a core and a halo profile,
// the 256-step palette and the cubic weights. The statics are about 17 KB; the
// 24 KB frame and the four 512-cell scratch grids are one PFMem block taken in
// setup(). The clocks are 32-bit integers in microseconds, and every random
// number is one xorshift32 draw, the generator seeded once from esp_random().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace ModeChase {
const char* NAME = "Mode Chase";
const char* const KNOB_LABELS[4] = {"Modes", "Greed", "Lag", "Roll"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int GW = 16;
constexpr int GH = 32;
constexpr int NC = GW * GH;
constexpr int N = 48;
constexpr int MAXK = 12;
constexpr float CX = 32.0f;
constexpr float CY = 64.0f;
constexpr float RX = 21.0f;
constexpr float RY = 46.0f;
constexpr float SG = 4.5f;
constexpr float SR = 7.5f;
constexpr float CG = 7.0f;
constexpr float EPS = 0.02f;
constexpr float RR = 6.0f;
constexpr float SO = 4.5f;
constexpr float NS = 1.1f;
constexpr float NZ = 0.035f;
constexpr float NT = 3.0f;
constexpr float PD = 0.002f;
constexpr float ROLLK = 6.0f;
constexpr float TV = 0.18f;
constexpr float KK = 3.2f;
constexpr int32_t REDEC = 500000;
constexpr int PREWARM = 150;
constexpr int RING_R = 238, RING_G = 234, RING_B = 255;
constexpr int HALO_R = 24, HALO_G = 150, HALO_B = 165, HALO_A = 150;
constexpr int CORE_R = 215, CORE_G = 255, CORE_B = 245;

// knobs, opening where the Lab opens them
float modes = 3.0f;
float greed = 2.0f;
float lagk = 1.0f;
float rollk = 0.06f;

float G1[256];     // the fake kernel, 1/16 LED a step
float GR[256];     // the real lumps, r squared in steps of 4
float EXN[512];    // exp(-i/16)
float UT[257];     // the ring spaced by arc length, a point of the unit circle, 256 stops a turn
float VT[257];
uint8_t RINGT[160];
uint8_t CT[96];
uint8_t HT[96];
uint8_t PAL[256 * 3];
uint8_t IX[FRAME_W * 4];   // four nodes of the grid a LED reads along a row, the edge repeated
int16_t FX[FRAME_W * 4];   // and their cubic weights in 256ths
uint8_t JY[FRAME_H * 4];
int16_t FY[FRAME_H * 4];

// the model
uint32_t rs = 1u;
uint32_t phU = 0u;
int32_t scT = 3000000;
int stepN = 0;
bool warm = false;
int kN = 3;
float lagT = 3.0f;
float gGreed = 2.0f, gRoll = 0.06f;
float wgt[MAXK], ang[MAXK], mx[MAXK], my[MAXK], mu[MAXK], mv[MAXK], dj[MAXK], on[MAXK];
float scr[MAXK];
float pr[NC], dd[NC];
uint8_t dq[NC];
float px[N], py[N], vx[N], vy[N], ox[N], oy[N], sc[N], sp[N];
int32_t cd[N];
int tg[N];
int32_t vrow[GW];

uint8_t* FB = nullptr;   // the 64 by 128 frame, then the scratch grids
float* PG = nullptr;
float* L1 = nullptr;
float* L2 = nullptr;
float* L3 = nullptr;

inline float smoothf(float x) { return x <= 0.0f ? 0.0f : x >= 1.0f ? 1.0f : x * x * (3.0f - 2.0f * x); }

inline float r01() {
  rs ^= rs << 13;
  rs ^= rs >> 17;
  rs ^= rs << 5;
  return (float)(rs >> 8) * (1.0f / 16777216.0f);
}
inline float gs() { return (r01() + r01() + r01() + r01() - 2.0f) * 1.7320508f; }

void taps(int n, int size, uint8_t* idx, int16_t* wts) {
  for (int q = 0; q < n; q++) {
    const float u = ((float)q - 1.5f) * 0.25f;
    const int i = PFMath::ifloor(u);
    const float t = u - (float)i;
    const float t2 = t * t, t3 = t2 * t;
    const float w[4] = {-0.5f * t3 + t2 - 0.5f * t, 1.5f * t3 - 2.5f * t2 + 1.0f, -1.5f * t3 + 2.0f * t2 + 0.5f * t, 0.5f * t3 - 0.5f * t2};
    int sum = 0;
    for (int k = 0; k < 4; k++) {
      const int v = PFMath::ifloor(w[k] * 256.0f + 0.5f);
      wts[q * 4 + k] = (int16_t)v;
      sum += v;
      const int m = i - 1 + k;
      idx[q * 4 + k] = (uint8_t)(m < 0 ? 0 : m > size - 1 ? size - 1 : m);
    }
    wts[q * 4 + 1] += (int16_t)(256 - sum);
  }
}

void setup() {
  for (int t = 0; t < 256; t++) {
    G1[t] = expf(-(float)(t * t) / (256.0f * 2.0f * SG * SG));
    GR[t] = expf(-(float)(t * 4) / (2.0f * SR * SR));
  }
  for (int i = 0; i < 512; i++) EXN[i] = expf(-(float)i / 16.0f);

  FB = (uint8_t*)PFMem::alloc(FRAME_W * FRAME_H * 3 + 4 * NC * sizeof(float));
  if (FB) {
    PG = (float*)(FB + FRAME_W * FRAME_H * 3);
    L1 = PG + NC;
    L2 = L1 + NC;
    L3 = L2 + NC;
  }

  // the ring: 4096 short steps of arc length, then 256 equal stops along it; the first frame
  // has not been drawn, so its memory is scratch for the running sums
  if (FB) {
    float* cum = (float*)FB;
    const int M = 4096;
    cum[0] = 0.0f;
    float ax = 0.0f, ay = -RY;
    for (int i = 1; i <= M; i++) {
      const float phi = -(PI / 2.0f) + (2.0f * PI * (float)i) / (float)M;
      const float bx = RX * cosf(phi), by = RY * sinf(phi);
      cum[i] = cum[i - 1] + sqrtf((bx - ax) * (bx - ax) + (by - ay) * (by - ay));
      ax = bx;
      ay = by;
    }
    int k = 0;
    for (int t = 0; t < 256; t++) {
      const float want = (cum[M] * (float)t) / 256.0f;
      while (k < M - 1 && cum[k + 1] <= want) k++;
      const float f = (want - cum[k]) / (cum[k + 1] - cum[k]);
      const float phi = -(PI / 2.0f) + (2.0f * PI * ((float)k + f)) / (float)M;
      UT[t] = cosf(phi);
      VT[t] = sinf(phi);
    }
    UT[256] = UT[0];
    VT[256] = VT[0];
    memset(FB, 0, (size_t)FRAME_W * FRAME_H * 3);
  }

  for (int i = 0; i < 160; i++) {
    const float d = fabsf(sqrtf((float)i / 2.0f) - RR);
    RINGT[i] = (uint8_t)PFMath::ifloor(255.0f * smoothf(1.0f - (d - 0.7f) / 1.6f) + 0.5f);
  }
  for (int i = 0; i < 96; i++) {
    const float r = sqrtf((float)i / 8.0f);
    CT[i] = (uint8_t)PFMath::ifloor(255.0f * smoothf((2.1f - r) / 1.2f) + 0.5f);
    const float h = smoothf((3.3f - r) / 3.3f);
    HT[i] = (uint8_t)PFMath::ifloor(255.0f * h * h + 0.5f);
  }
  // D to colour: dark indigo, violet, magenta, coral, apricot
  static const float S[7][4] = {
      {0.0f, 6.0f, 4.0f, 26.0f},    {0.12f, 18.0f, 8.0f, 56.0f},   {0.3f, 62.0f, 14.0f, 100.0f}, {0.5f, 128.0f, 22.0f, 122.0f},
      {0.7f, 196.0f, 42.0f, 122.0f}, {0.88f, 232.0f, 96.0f, 114.0f}, {1.0f, 246.0f, 160.0f, 108.0f}};
  for (int i = 0; i < 256; i++) {
    const float t = (float)i / 255.0f;
    int s = 0;
    while (s < 5 && t > S[s + 1][0]) s++;
    const float f = (t - S[s][0]) / (S[s + 1][0] - S[s][0]);
    for (int c = 0; c < 3; c++) PAL[i * 3 + c] = (uint8_t)PFMath::ifloor(S[s][1 + c] + (S[s + 1][1 + c] - S[s][1 + c]) * f + 0.5f);
  }
  taps(FRAME_W, GW, IX, FX);
  taps(FRAME_H, GH, JY, FY);

  rs = esp_random();
  if (rs == 0u) rs = 1u;
}

void seedFlock() {
  for (int p = 0; p < N; p++) {
    px[p] = CX + gs() * 12.0f;
    py[p] = CY + gs() * 26.0f;
    vx[p] = 0.0f;
    vy[p] = 0.0f;
    ox[p] = gs() * SO;
    oy[p] = gs() * SO;
    sc[p] = 1.0f;
    sp[p] = 0.8f + 0.4f * r01();
    cd[p] = PFMath::ifloor(r01() * (float)REDEC);
    tg[p] = -1;
  }
}

// the lumps: how many are meant, where each stands and how loud
void lumps(float dts) {
  const int n = kN;
  const float ph = (float)(phU >> 8) * (1.0f / 16777216.0f);
  for (int j = 0; j < MAXK; j++) {
    const float tw = j < n ? 1.0f : 0.0f;
    float w = wgt[j];
    if (w < tw) {
      w += dts * 1.2f;
      if (w > tw) w = tw;
    } else if (w > tw) {
      w -= dts * 1.2f;
      if (w < tw) w = tw;
    }
    wgt[j] = w;
    float t = ph + (float)j / (float)n;
    t -= (float)PFMath::ifloor(t);
    float a = ang[j];
    if (j < n) {
      float d = t - a;
      d -= (float)PFMath::ifloor(d + 0.5f);
      const float lim = 0.5f * dts;
      a += d < -lim ? -lim : d > lim ? lim : d;
    } else if (w <= 0.0f) {
      a = t;
    }
    a -= (float)PFMath::ifloor(a);
    ang[j] = a;
    const float f = a * 256.0f;
    const int k = PFMath::ifloor(f);
    const float fr = f - (float)k;
    const float u = UT[k] + (UT[k + 1] - UT[k]) * fr;
    const float v = VT[k] + (VT[k + 1] - VT[k]) * fr;
    mu[j] = u;
    mv[j] = v;
    mx[j] = CX + RX * u;
    my[j] = CY + RY * v;
  }
}

void realField() {
  for (int gy = 0; gy < GH; gy++) {
    const float Y = (float)(4 * gy + 2);
    for (int gx = 0; gx < GW; gx++) {
      const float X = (float)(4 * gx + 2);
      float s = 0.0f;
      for (int j = 0; j < MAXK; j++) {
        const float w = wgt[j];
        if (w > 0.001f) {
          const float dx = X - mx[j];
          const float dy = Y - my[j];
          const int t = PFMath::ifloor((dx * dx + dy * dy) * 0.25f);
          if (t < 256) s += w * GR[t];
        }
      }
      pr[gy * GW + gx] = s;
    }
  }
}

// the fake field: each point a Gaussian on the grid, three late smoothings, then D
void discriminate(float dts) {
  memset(PG, 0, NC * sizeof(float));
  float wx[8], wy[8];
  int ix[8], iy[8];
  for (int p = 0; p < N; p++) {
    const float x = px[p];
    const float y = py[p];
    const int i0 = PFMath::ifloor((x - 2.0f) * 0.25f);
    const int j0 = PFMath::ifloor((y - 2.0f) * 0.25f);
    for (int a = 0; a < 8; a++) {
      const int i = i0 - 3 + a;
      const int t = PFMath::ifloor(fabsf((float)(4 * i + 2) - x) * 16.0f);
      wx[a] = (i < 0 || i >= GW || t >= 256) ? 0.0f : G1[t];
      ix[a] = i < 0 ? 0 : i >= GW ? GW - 1 : i;
      const int j = j0 - 3 + a;
      const int u = PFMath::ifloor(fabsf((float)(4 * j + 2) - y) * 16.0f);
      wy[a] = (j < 0 || j >= GH || u >= 256) ? 0.0f : G1[u];
      iy[a] = j < 0 ? 0 : j >= GH ? GH - 1 : j;
    }
    for (int b = 0; b < 8; b++) {
      float* row = PG + iy[b] * GW;
      const float w = wy[b];
      for (int a = 0; a < 8; a++) row[ix[a]] += w * wx[a];
    }
  }
  const float al = dts / (lagT / 3.0f + dts);
  const float inv = 1.0f / (float)N;
  for (int c = 0; c < NC; c++) {
    const float a1 = L1[c] + (PG[c] * inv - L1[c]) * al;
    const float a2 = L2[c] + (a1 - L2[c]) * al;
    const float a3 = L3[c] + (a2 - L3[c]) * al;
    L1[c] = a1;
    L2[c] = a2;
    L3[c] = a3;
    const float r = pr[c];
    const float d = r / (r + CG * a3 + EPS);
    dd[c] = d;
    dq[c] = (uint8_t)PFMath::ifloor(d * 255.0f + 0.5f);
  }
}

// D where a lump stands, read off the grid
void beliefs(float dts) {
  const float sq = sqrtf((2.0f * dts) / NT);
  for (int j = 0; j < MAXK; j++) {
    float u = (mx[j] - 2.0f) * 0.25f;
    float v = (my[j] - 2.0f) * 0.25f;
    u = u < 0.0f ? 0.0f : u > (float)GW - 1.001f ? (float)GW - 1.001f : u;
    v = v < 0.0f ? 0.0f : v > (float)GH - 1.001f ? (float)GH - 1.001f : v;
    const int i = PFMath::ifloor(u);
    const int k = PFMath::ifloor(v);
    const float fu = u - (float)i;
    const float fv = v - (float)k;
    const int a = k * GW + i;
    dj[j] = (dd[a] * (1.0f - fu) + dd[a + 1] * fu) * (1.0f - fv) + (dd[a + GW] * (1.0f - fu) + dd[a + GW + 1] * fu) * fv;
    on[j] += -on[j] * (dts / NT) + NZ * sq * (r01() - 0.5f) * 3.4641016f;
  }
}

// one point picks the lump it runs for next
void decide(int p, float gam) {
  const float x = px[p];
  const float y = py[p];
  float cu = 0.0f, sv = 0.0f, rk = 0.0f;
  if (gRoll > 0.01f || gRoll < -0.01f) {
    const float u = (x - CX) / RX;
    const float v = (y - CY) / RY;
    const float n2 = u * u + v * v;
    if (n2 > 0.04f) {
      const float inv = 1.0f / sqrtf(n2);
      cu = u * inv;
      sv = v * inv;
      rk = ROLLK * gRoll;
    }
  }
  float smax = -1e9f;
  bool live[MAXK];
  for (int j = 0; j < MAXK; j++) {
    live[j] = wgt[j] >= 0.5f;
    if (!live[j]) continue;
    const float dx = mx[j] - x;
    const float dy = my[j] - y;
    const float s = gam * (dj[j] + on[j] - PD * sqrtf(dx * dx + dy * dy)) + rk * (mv[j] * cu - mu[j] * sv);
    scr[j] = s;
    if (s > smax) smax = s;
  }
  float sum = 0.0f;
  for (int j = 0; j < MAXK; j++) {
    float w = 0.0f;
    if (live[j]) {
      const int i = PFMath::ifloor((smax - scr[j]) * 16.0f);
      w = i < 512 ? EXN[i] : 0.0f;
    }
    scr[j] = w;
    sum += w;
  }
  float q = r01() * sum;
  int j = 0;
  while (j < MAXK - 1) {
    q -= scr[j];
    if (q <= 0.0f) break;
    j++;
  }
  if (j != tg[p]) {
    tg[p] = j;
    ox[p] = gs() * SO;
    oy[p] = gs() * SO;
  } else {
    ox[p] = 0.5f * ox[p] + 0.866f * SO * gs();
    oy[p] = 0.5f * oy[p] + 0.866f * SO * gs();
  }
  cd[p] = PFMath::ifloor((0.5f + r01()) * (float)REDEC);
}

void flock(int32_t us, float dts) {
  const float g = gGreed;
  const float gam = 6.0f * g * g;
  const float vm = 28.0f + 20.0f * g;
  const float sq = sqrtf(dts);
  const float kv = dts / TV;
  for (int p = 0; p < N; p++) {
    cd[p] -= us;
    if (cd[p] <= 0 || tg[p] < 0 || wgt[tg[p]] < 0.5f) decide(p, gam);
    const int t = tg[p];
    const float s = sc[p];
    const float lim = vm * sp[p];
    float tx = (mx[t] + ox[p] * s - px[p]) * KK * sp[p];
    float ty = (my[t] + oy[p] * s - py[p]) * KK * sp[p];
    tx = tx < -lim ? -lim : tx > lim ? lim : tx;
    ty = ty < -lim ? -lim : ty > lim ? lim : ty;
    vx[p] += (tx - vx[p]) * kv;
    vy[p] += (ty - vy[p]) * kv;
    float x = px[p] + vx[p] * dts + NS * sq * (r01() - 0.5f) * 3.4641016f;
    float y = py[p] + vy[p] * dts + NS * sq * (r01() - 0.5f) * 3.4641016f;
    x = x < 1.5f ? 1.5f : x > 62.5f ? 62.5f : x;
    y = y < 1.5f ? 1.5f : y > 126.5f ? 126.5f : y;
    px[p] = x;
    py[p] = y;
    sc[p] += (1.0f - s) * (dts / 2.2f);
  }
  // now and then a third of the flock scatters wide round its lump
  scT -= us;
  if (scT <= 0) {
    scT = PFMath::ifloor((5.0f + 8.0f * r01()) * 1000000.0f);
    for (int p = 0; p < N; p++)
      if (r01() < 0.34f) {
        sc[p] = 3.0f + 2.0f * r01();
        vx[p] += (r01() - 0.5f) * 120.0f;
        vy[p] += (r01() - 0.5f) * 120.0f;
      }
  }
}

void advance(int32_t us) {
  const float dts = (float)us * 1e-6f;
  phU += (uint32_t)us * 7u;
  lumps(dts);
  if ((stepN & 3) == 0) realField();
  discriminate(dts);
  beliefs(dts);
  flock(us, dts);
  stepN++;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &modes, 3.0f, 12.0f, 9.0f / 48.0f);
  PFParams::apply(input, 1, &greed, 0.5f, 4.0f, 3.5f / 48.0f);
  PFParams::apply(input, 2, &lagk, 1.0f, 8.0f, 7.0f / 48.0f);
  PFParams::apply(input, 3, &rollk, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!FB) return;
  int n = PFMath::ifloor(modes + 0.5f);
  n = n < 3 ? 3 : n > 12 ? 12 : n;
  gGreed = greed < 0.5f ? 0.5f : greed > 4.0f ? 4.0f : greed;
  const float lg = lagk < 1.0f ? 1.0f : lagk > 8.0f ? 8.0f : lagk;
  lagT = 3.0f * powf(lg, 0.75f);
  gRoll = rollk < -1.0f ? -1.0f : rollk > 1.0f ? 1.0f : rollk;
  if (!warm) {
    warm = true;
    kN = n;
    for (int j = 0; j < MAXK; j++) {
      wgt[j] = j < n ? 1.0f : 0.0f;
      ang[j] = (float)j / (float)n;
    }
    seedFlock();
    for (int i = 0; i < PREWARM; i++) advance(33333);
  }
  kN = n;
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  if (us > 0) advance(us);
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!FB || !warm) {
    PFCanvas::present();
    return;
  }

  // the field, read off the grid with a cubic through four nodes each way
  for (int y = 0; y < FRAME_H; y++) {
    const int q = y * 4;
    const int r0 = JY[q] * GW, r1 = JY[q + 1] * GW, r2 = JY[q + 2] * GW, r3 = JY[q + 3] * GW;
    const int w0 = FY[q], w1 = FY[q + 1], w2 = FY[q + 2], w3 = FY[q + 3];
    for (int i = 0; i < GW; i++) vrow[i] = dq[r0 + i] * w0 + dq[r1 + i] * w1 + dq[r2 + i] * w2 + dq[r3 + i] * w3;
    uint8_t* o = FB + y * FRAME_W * 3;
    for (int x = 0; x < FRAME_W; x++) {
      const int m = x * 4;
      int v = (vrow[IX[m]] * FX[m] + vrow[IX[m + 1]] * FX[m + 1] + vrow[IX[m + 2]] * FX[m + 2] + vrow[IX[m + 3]] * FX[m + 3]) >> 16;
      v = v < 0 ? 0 : v > 255 ? 255 : v;
      const uint8_t* c = PAL + v * 3;
      *o++ = c[0];
      *o++ = c[1];
      *o++ = c[2];
    }
  }

  // a ring on every lump, brighter where D is high
  for (int j = 0; j < MAXK; j++) {
    const float w = wgt[j];
    if (w <= 0.001f) continue;
    const int b = PFMath::ifloor(256.0f * w * (0.3f + 0.7f * dj[j]));
    const float cx = mx[j];
    const float cy = my[j];
    const int y0 = PFMath::ifloor(cy - 9.0f) < 0 ? 0 : PFMath::ifloor(cy - 9.0f);
    const int y1 = PFMath::ifloor(cy + 9.0f) > FRAME_H - 1 ? FRAME_H - 1 : PFMath::ifloor(cy + 9.0f);
    const int x0 = PFMath::ifloor(cx - 9.0f) < 0 ? 0 : PFMath::ifloor(cx - 9.0f);
    const int x1 = PFMath::ifloor(cx + 9.0f) > FRAME_W - 1 ? FRAME_W - 1 : PFMath::ifloor(cx + 9.0f);
    for (int y = y0; y <= y1; y++)
      for (int x = x0; x <= x1; x++) {
        const float dx = (float)x + 0.5f - cx;
        const float dy = (float)y + 0.5f - cy;
        const int t = PFMath::ifloor((dx * dx + dy * dy) * 2.0f);
        if (t >= 160) continue;
        const int a = (RINGT[t] * b) >> 8;
        if (a == 0) continue;
        uint8_t* o = FB + (y * FRAME_W + x) * 3;
        o[0] = (uint8_t)(o[0] + (((RING_R - o[0]) * a) >> 8));
        o[1] = (uint8_t)(o[1] + (((RING_G - o[1]) * a) >> 8));
        o[2] = (uint8_t)(o[2] + (((RING_B - o[2]) * a) >> 8));
      }
  }

  // the flock: every halo first, then each point's tail of three fainter cores and its core on top
  for (int p = 0; p < N; p++) {
    const float cx = px[p];
    const float cy = py[p];
    const int y0 = PFMath::ifloor(cy - 3.4f) < 0 ? 0 : PFMath::ifloor(cy - 3.4f);
    const int y1 = PFMath::ifloor(cy + 3.4f) > FRAME_H - 1 ? FRAME_H - 1 : PFMath::ifloor(cy + 3.4f);
    const int x0 = PFMath::ifloor(cx - 3.4f) < 0 ? 0 : PFMath::ifloor(cx - 3.4f);
    const int x1 = PFMath::ifloor(cx + 3.4f) > FRAME_W - 1 ? FRAME_W - 1 : PFMath::ifloor(cx + 3.4f);
    for (int y = y0; y <= y1; y++)
      for (int x = x0; x <= x1; x++) {
        const float dx = (float)x + 0.5f - cx;
        const float dy = (float)y + 0.5f - cy;
        const int t = PFMath::ifloor((dx * dx + dy * dy) * 8.0f);
        if (t >= 96) continue;
        const int a = (HT[t] * HALO_A) >> 8;
        uint8_t* o = FB + (y * FRAME_W + x) * 3;
        o[0] = (uint8_t)(o[0] + (((HALO_R - o[0]) * a) >> 8));
        o[1] = (uint8_t)(o[1] + (((HALO_G - o[1]) * a) >> 8));
        o[2] = (uint8_t)(o[2] + (((HALO_B - o[2]) * a) >> 8));
      }
  }
  for (int p = 0; p < N; p++) {
    const float fvx = vx[p];
    const float fvy = vy[p];
    const bool fast = fvx * fvx + fvy * fvy > 100.0f;
    for (int s = fast ? 3 : 0; s >= 0; s--) {
      const int amp = s == 0 ? 256 : s == 1 ? 170 : s == 2 ? 100 : 50;
      const float cx = px[p] - fvx * 0.03f * (float)s;
      const float cy = py[p] - fvy * 0.03f * (float)s;
      const int y0 = PFMath::ifloor(cy - 2.2f) < 0 ? 0 : PFMath::ifloor(cy - 2.2f);
      const int y1 = PFMath::ifloor(cy + 2.2f) > FRAME_H - 1 ? FRAME_H - 1 : PFMath::ifloor(cy + 2.2f);
      const int x0 = PFMath::ifloor(cx - 2.2f) < 0 ? 0 : PFMath::ifloor(cx - 2.2f);
      const int x1 = PFMath::ifloor(cx + 2.2f) > FRAME_W - 1 ? FRAME_W - 1 : PFMath::ifloor(cx + 2.2f);
      for (int y = y0; y <= y1; y++)
        for (int x = x0; x <= x1; x++) {
          const float dx = (float)x + 0.5f - cx;
          const float dy = (float)y + 0.5f - cy;
          const int t = PFMath::ifloor((dx * dx + dy * dy) * 8.0f);
          if (t >= 40) continue;
          const int a = (CT[t] * amp) >> 8;
          uint8_t* o = FB + (y * FRAME_W + x) * 3;
          o[0] = (uint8_t)(o[0] + (((CORE_R - o[0]) * a) >> 8));
          o[1] = (uint8_t)(o[1] + (((CORE_G - o[1]) * a) >> 8));
          o[2] = (uint8_t)(o[2] + (((CORE_B - o[2]) * a) >> 8));
        }
    }
  }

  for (int y = 0; y < FRAME_H; y++)
    for (int x = 0; x < FRAME_W; x++) {
      const uint8_t* o = FB + (y * FRAME_W + x) * 3;
      PFCanvas::setPixel(x, y, o[0], o[1], o[2]);
    }
  PFCanvas::present();
}
}  // namespace ModeChase
