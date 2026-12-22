// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Singing Bowl
// Author:  patternflow-lab
// Lineage: standing waves of water in a round vessel, J_n(kr) cos(n theta) (Lord Rayleigh, Theory of Sound, 1877, year from memory); Faraday ripples and drops thrown off a shaken surface (Michael Faraday, 1831, from memory); the mallet, the lamp and the drawing original, round 345
// Twin:    incoming/pattern-study/patterns/singing-bowl.js (the JavaScript is the source of truth)
//
// The device's copy of Singing Bowl, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything after setup() is integer arithmetic on tables setup()
// builds: a 1024-step sine, J_n(kr) for 18 modes (n 3 to 8, three rings each)
// a quarter LED apart, the angle of every LED of the bowl's 58 by 58 box and
// the radius of every LED from a square-root table. Each frame first folds the
// modes into six radial arrays of 101 steps (about 1,800 multiplies), then a
// LED of water costs a few table reads, about twenty multiplies for the height
// and the slope of the surface, one read of the lamp's ring and one of the
// water's colour ramp; the 1,950 LEDs of water take one or two lobe orders
// (two only while Lobes crosses between whole numbers). The lattice ripples
// are three more reads and two multiplies, only where a crest is over the
// threshold. Up to 28 drops fly on integer ballistics, each drawn as a 7 by 15
// LED sprite from one table. update() tries three crest spots every 16 ms for
// a drop. The picture is built in a 24 KB buffer from PFMem and copied once.
// No libm call runs after setup(), nothing is allocated after it, and the
// statics come to about 26 KB. The clocks are 32-bit integers that wrap by
// themselves, and every random number is one 32-bit draw.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace SingingBowl {
const char* NAME = "Singing Bowl";
const char* const KNOB_LABELS[4] = {"Lobes", "Rub", "Depth", "Orbit"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int RN = 101;
constexpr int NS = 28;
constexpr int G_Q8 = 38400;
constexpr int TICK_US = 16000;
constexpr int RING_US = 480000;
constexpr int THR_H = 1800;

// knobs, opening where the Lab opens them
float lobes = 3.0f;
float rub = 2.0f;
float depth = 0.0f;
float orbit = 0.06f;

int16_t SIN[1024];      // Q14, 1024 steps a turn
int16_t JT[18 * (RN + 1)];
int32_t NQ[18];
int32_t DQ[18];
int32_t RATE[18];
uint16_t TH[58 * 58];
uint8_t SQ8[2048];
int32_t DX2[64];
int32_t DY2[128];
uint8_t RADQ[256];
uint8_t DISTQ[640];
uint8_t BLOB[100];
uint8_t RING1[40];
uint8_t WATER[768];
uint8_t BRASS[768];
uint8_t RING[128];
uint8_t MEN0[40];
uint8_t MEN1[40];
uint8_t PROF[32];
uint8_t COVR[32];
uint8_t HALO[128 * 3];
uint8_t BGR[128 * 3];
int32_t PW[104];
int32_t SPD[65];
uint8_t* fb = nullptr;  // the frame being built, 64 by 128 by 3, from PFMem

// state
bool ready = false;
int on = 1;
int32_t tleft = 2000000000;
int mAl = 256;
int nA = 1;
int nn[2] = {3, 4};
int wn[2] = {4096, 0};
int wm[3] = {4096, 0, 0};
int rubQ8 = 512, spQ12 = 0, betaS = 0, chQ12 = 0, dirS = 1, depQ8 = 0;
uint32_t ph[18];
uint32_t mu = 0xd0000000u, mul = 0xd0000000u, chA = 0, chB = 0x4f1bbcdcu;
uint32_t gA = 0x1234abcdu, gB = 0x6a09e667u, gC = 0x3c6ef372u, dA = 0x510e527fu, dB = 0x9b05688cu;
int32_t amp = 0;
uint32_t lf = 0, lu = 0x2545f491u, lv = 0x9e3779b9u;
uint16_t heat[256];
int hb = 0xd0;
int cc[6], cs[6], phi[2];
int atk = 0;
uint8_t ds[NS];
int32_t da[NS], dx[NS], dy[NS], dvx[NS], dvy[NS], dvz[NS];
int P[2 * RN], Pd[2 * RN], Pr[2 * RN], Q[2 * RN], Qd[2 * RN], Qr[2 * RN];

// zeros of J_n' for n = 3..8, three rings each: the wall of the bowl sits at one
static const float JPR[18] = {
  4.2012f, 8.0152f, 11.3459f, 5.3176f, 9.2824f, 12.6819f, 6.4156f, 10.5199f, 13.9872f,
  7.5013f, 11.7349f, 15.2682f, 8.5778f, 12.9324f, 16.5294f, 9.6474f, 14.1155f, 17.7740f,
};

// J_n(x): the series for small x, Miller's downward recurrence above
static float besselJ(int n, float x) {
  if (x < 2.0f) {
    float t = 1.0f;
    for (int i = 1; i <= n; i++) t *= x / 2.0f / (float)i;
    float s = t;
    for (int j = 1; j < 14; j++) {
      t *= (-(x / 2.0f) * (x / 2.0f)) / (float)(j * (j + n));
      s += t;
    }
    return s;
  }
  const int N = 48;
  float c[N + 2];
  for (int i = 0; i < N + 2; i++) c[i] = 0.0f;
  c[N] = 1e-20f;
  for (int k = N; k >= 1; k--) {
    c[k - 1] = ((float)(2 * k) / x) * c[k] - c[k + 1];
    if (c[k - 1] > 1e10f || c[k - 1] < -1e10f)
      for (int i = k - 1; i <= N + 1; i++) c[i] *= 1e-10f;
  }
  float sum = c[0];
  for (int k = 2; k <= N; k += 2) sum += 2.0f * c[k];
  return c[n] / sum;
}

static inline int clampi(int v, int lo, int hi) { return v < lo ? lo : v > hi ? hi : v; }
static inline float clampf(float v, float lo, float hi) { return v < lo ? lo : v > hi ? hi : v; }
static inline int q12(float v) { return PFMath::ifloor(v * 4096.0f + 0.5f); }
static inline int rf(float v) { return PFMath::ifloor(v + 0.5f); }

// a colour ramp through control points {v, r, g, b}
static void ramp(const int (*pts)[4], int count, uint8_t* out) {
  for (int v = 0; v < 256; v++) {
    int s = 0;
    while (s < count - 2 && v > pts[s + 1][0]) s++;
    const int* a = pts[s];
    const int* b = pts[s + 1];
    int t = ((v - a[0]) * 256) / (b[0] - a[0]);
    t = t < 0 ? 0 : t > 256 ? 256 : t;
    for (int c = 0; c < 3; c++) out[v * 3 + c] = (uint8_t)(a[c + 1] + (((b[c + 1] - a[c + 1]) * t) >> 8));
  }
}

void setup() {
  for (int i = 0; i < 1024; i++) SIN[i] = (int16_t)PFMath::ifloor(sinf((float)i * (TWO_PI / 1024.0f)) * 16384.0f + 0.5f);
  for (int ni = 0; ni < 6; ni++) {
    const int n = ni + 3;
    const float pk = besselJ(n, JPR[ni * 3]);
    for (int mi = 0; mi < 3; mi++) {
      const int mode = ni * 3 + mi;
      const float jp = JPR[mode];
      const int b = mode * (RN + 1);
      for (int i = 0; i < RN; i++) JT[b + i] = (int16_t)PFMath::ifloor((4096.0f * besselJ(n, (jp * (float)i) / 100.0f)) / pk + 0.5f);
      JT[b + RN] = JT[b + RN - 2];
      NQ[mode] = rf((1.7f * 256.0f * (float)n * 100.0f) / jp);
      DQ[mode] = rf((1.7f * 256.0f * 50.0f) / jp);
      RATE[mode] = rf(0.46f * sqrtf(jp / 3.0542f) * 4294.967296f);
    }
  }
  for (int y = 55; y < 113; y++)
    for (int x = 3; x < 61; x++)
      TH[(y - 55) * 58 + (x - 3)] = (uint16_t)(PFMath::ifloor((atan2f((float)(2 * y - 167), (float)(2 * x - 63)) * 1024.0f) / TWO_PI + 0.5f) & 1023);
  for (int i = 0; i < 2048; i++) {
    const int v = rf(4.0f * sqrtf(2.0f * (float)i));
    SQ8[i] = (uint8_t)(v > 255 ? 255 : v);
  }
  for (int x = 0; x < 64; x++) DX2[x] = (2 * x - 63) * (2 * x - 63);
  for (int y = 0; y < 128; y++) DY2[y] = (2 * y - 167) * (2 * y - 167);
  for (int i = 0; i < 256; i++) RADQ[i] = (uint8_t)(8 + (int)(88.0f * sqrtf(((float)i + 0.5f) / 256.0f)));
  for (int i = 0; i < 640; i++) {
    const int v = rf(4.0f * sqrtf((float)i));
    DISTQ[i] = (uint8_t)(v > 255 ? 255 : v);
  }
  for (int i = 0; i < 100; i++) {
    const float d2 = (float)i / 16.0f;
    const int v = rf(255.0f * (0.7f * expf(-d2 / 1.5f) + 0.55f * expf(-d2 / 0.3f)));
    BLOB[i] = (uint8_t)(v > 255 ? 255 : v);
  }
  for (int i = 0; i < 40; i++) {
    const float u = (float)i / 5.0f;
    RING1[i] = (uint8_t)rf(255.0f * expf(-(u * u)));
  }
  // deep teal water up through aqua to a silver white
  static const int WPTS[7][4] = {{0, 1, 8, 12}, {40, 3, 26, 34}, {90, 6, 62, 72}, {140, 12, 112, 118}, {190, 62, 174, 172}, {230, 170, 228, 226}, {255, 238, 252, 250}};
  ramp(WPTS, 7, WATER);
  // brass from dark copper to pale gold
  static const int BPTS[6][4] = {{0, 6, 4, 2}, {60, 58, 40, 18}, {120, 116, 84, 36}, {180, 172, 130, 62}, {230, 222, 182, 100}, {255, 250, 226, 158}};
  ramp(BPTS, 6, BRASS);
  // the lamp's ring in the water: bright where the slope is near 0.42, and a fainter one near 0.9
  for (int i = 0; i < 128; i++) {
    const float s = sqrtf((float)(i * 64) / 4096.0f);
    const float a = (s - 0.42f) / 0.1f, b = (s - 0.9f) / 0.14f;
    const int v = rf(230.0f * expf(-(a * a)) + 120.0f * expf(-(b * b)));
    RING[i] = (uint8_t)(v > 255 ? 255 : v);
  }
  // the meniscus, a bright line just inside the rim, by r8 from 160, narrow and wide
  for (int i = 0; i < 40; i++) {
    const float r = (float)(160 + i) / 8.0f;
    const float a = (r - 24.3f) / 0.6f, b = (r - 24.0f) / 1.2f;
    MEN0[i] = (uint8_t)rf(190.0f * expf(-(a * a)));
    MEN1[i] = (uint8_t)rf(150.0f * expf(-(b * b)));
  }
  // the rim's brass by r8 from 200: bevel brightness and how much of the LED it covers
  for (int i = 0; i < 32; i++) {
    const float d = (float)i / 8.0f;
    float l;
    if (d < 0.9f) {
      const float a = (d - 0.3f) / 0.35f;
      l = 150.0f + 105.0f * expf(-(a * a));
    } else {
      const float u = (d - 0.9f) / 1.9f;
      l = 150.0f - 60.0f * (u > 1.0f ? 1.0f : u);
    }
    PROF[i] = (uint8_t)rf(l);
    float cv = (3.35f - d) / 0.9f;
    cv = cv < 0.0f ? 0.0f : cv > 1.0f ? 1.0f : cv;
    COVR[i] = (uint8_t)rf(255.0f * cv);
  }
  // the glow the bowl lays on the room, by (r/4)^2 in LED^2
  for (int i = 0; i < 128; i++) {
    const float r = 4.0f * sqrtf((float)i + 0.5f);
    float g = 1.0f;
    if (r >= 28.0f) {
      const float a = (r - 28.0f) / 8.0f;
      g = expf(-(a * a));
    }
    HALO[i * 3] = (uint8_t)rf(16.0f * g);
    HALO[i * 3 + 1] = (uint8_t)rf(10.0f * g);
    HALO[i * 3 + 2] = (uint8_t)rf(6.0f * g);
  }
  // the room: cool dark above, a warm dark table under the bowl
  for (int y = 0; y < 128; y++) {
    float r, g, b;
    if (y < 112) {
      float t = (float)y / 56.0f;
      t = t > 1.0f ? 1.0f : t;
      r = 6.0f + 2.0f * t;
      g = 9.0f + 3.0f * t;
      b = 19.0f + 3.0f * t;
    } else {
      const float t = (float)(y - 112) / 15.0f;
      r = 25.0f - 6.0f * t;
      g = 16.0f - 4.0f * t;
      b = 10.0f - 3.0f * t;
    }
    BGR[y * 3] = (uint8_t)rf(r);
    BGR[y * 3 + 1] = (uint8_t)rf(g);
    BGR[y * 3 + 2] = (uint8_t)rf(b);
  }
  for (int i = 0; i < 104; i++) {
    float v = 1.15f * powf((float)i / 64.0f, 0.7f);
    v = v > 1.15f ? 1.15f : v;
    PW[i] = PFMath::ifloor(4096.0f * v + 0.5f);
  }
  for (int i = 0; i < 65; i++) SPD[i] = PFMath::ifloor(4096.0f * powf((float)i / 64.0f, 0.6f) + 0.5f);
  if (!fb) fb = (uint8_t*)PFMem::alloc((size_t)W * H * 3);
}

// ---------- the state ----------
static void readKnobs() {
  const float nc = clampf(lobes, 3.0f, 8.0f);
  const float t = nc + 0.25f;
  int n1 = PFMath::ifloor(t);
  n1 = n1 > 8 ? 8 : n1;
  const float f = t - (float)n1;
  int w2 = 0;
  if (f > 0.5f && n1 < 8) {
    const float s = (f - 0.5f) * 2.0f;
    w2 = q12(s * s * (3.0f - 2.0f * s));
  }
  nn[0] = n1;
  nn[1] = n1 + 1;
  wn[0] = 4096 - w2;
  wn[1] = w2;
  nA = w2 > 0 ? 2 : 1;
  const float dep = clampf(depth, 0.0f, 1.0f);
  // the water level breathes a little by itself, so the rings never settle
  const float dr = (float)(SIN[dA >> 22] * 5 + SIN[dB >> 22] * 3) / (8.0f * 16384.0f);
  const float dm = clampf(1.0f + 2.0f * dep + 0.3f * dr, 1.0f, 3.0f);
  int m1 = PFMath::ifloor(dm) - 1;
  m1 = m1 > 1 ? 1 : m1;
  const float fm = dm - (float)(m1 + 1);
  const int wm2 = q12(fm * fm * (3.0f - 2.0f * fm));
  // the other rings sound faintly too, each swelling and fading at its own slow pace
  const int cm0 = ((SIN[gB >> 22] + 16384) * 900) >> 15;
  const int cm1 = ((SIN[dA >> 22] + 16384) * 900) >> 15;
  const int cm2 = ((SIN[dB >> 22] + 16384) * 900) >> 15;
  int w0 = m1 == 0 ? 4096 - wm2 : 0;
  int w1 = m1 == 0 ? wm2 : 4096 - wm2;
  int w2m = m1 == 0 ? 0 : wm2;
  w0 += ((4096 - w0) * cm0) >> 12;
  w1 += ((4096 - w1) * cm1) >> 12;
  w2m += ((4096 - w2m) * cm2) >> 12;
  wm[0] = w0;
  wm[1] = w1;
  wm[2] = w2m;
  depQ8 = PFMath::ifloor(dep * 255.0f + 0.5f);
  rubQ8 = PFMath::ifloor(clampf(rub, 0.0f, 3.0f) * 256.0f + 0.5f);
  const float v = clampf(orbit, -1.0f, 1.0f);
  const float av = v < 0.0f ? -v : v;
  spQ12 = SPD[PFMath::ifloor(av * 64.0f + 0.5f)];
  chQ12 = (q12(av) * 3482) >> 12;
  betaS = (v < 0.0f ? -1 : 1) * (1720 + ((q12(av) * 2376) >> 12));
  dirS = v < 0.0f ? -1 : 1;
}

// the mode amplitudes of this instant: cos(wt) and the travelling share sin(wt), times the weights and the swell
static void coefs() {
  int ai = amp >> 10;
  ai = ai > 102 ? 102 : ai;
  const int aq = PW[ai] + (((PW[ai + 1] - PW[ai]) * (amp & 1023)) >> 10);
  for (int k = 0; k < nA; k++) {
    phi[k] = (int)(((uint32_t)nn[k] * mul) >> 22);
    for (int mm = 0; mm < 3; mm++) {
      const int mode = (nn[k] - 3) * 3 + mm;
      const int a = (int)(ph[mode] >> 22);
      const int wA = (((wn[k] * wm[mm]) >> 12) * aq) >> 12;
      cc[k * 3 + mm] = (wA * SIN[(a + 256) & 1023]) >> 14;
      cs[k * 3 + mm] = ((((wA * SIN[a]) >> 14) * betaS) >> 12);
    }
  }
}

// the height of the water, Q12, at a radius (quarter LED) and an angle
static int evalH(int r4, int th) {
  int h = 0;
  for (int k = 0; k < nA; k++) {
    const int arg = (nn[k] * th - phi[k]) & 1023;
    int p = 0, q = 0;
    for (int mm = 0; mm < 3; mm++) {
      const int j = JT[((nn[k] - 3) * 3 + mm) * (RN + 1) + r4];
      p += cc[k * 3 + mm] * j;
      q += cs[k * 3 + mm] * j;
    }
    h += ((p >> 12) * SIN[(arg + 256) & 1023] + (q >> 12) * SIN[arg]) >> 14;
  }
  return h;
}

// the part of a step that is not a drop: phases, swell, mallet, heat
static void stepState(int32_t us) {
  const uint32_t uu = (uint32_t)us;
  for (int i = 0; i < 18; i++) ph[i] += uu * (uint32_t)RATE[i];
  gA += uu * 2870u;
  gB += uu * 1883u;
  gC += uu * 6017u;
  dA += uu * 1317u;
  dB += uu * 2134u;
  lf += uu * 4960u;
  lu += uu * 71u;
  lv -= uu * 53u;
  // how hard the mallet presses: three slow swings that never line up
  const int sg = (SIN[gA >> 22] * 10 + SIN[gB >> 22] * 7 + SIN[gC >> 22] * 5) / 22;
  const int gate = (16384 + sg) >> 3;
  // the hand rubs for a while, then lifts the mallet clear and the water rings down; it comes back somewhere else on the rim
  tleft -= us;
  if (tleft <= 0) {
    if (on) {
      const uint32_t r1 = esp_random();
      on = 0;
      tleft = 2500000 + (int32_t)(((int64_t)(r1 >> 16) * 2500000) / 65536);
    } else {
      const uint32_t r1 = esp_random();
      const uint32_t r2 = esp_random();
      on = 1;
      tleft = 7000000 + (int32_t)(((int64_t)(r1 >> 16) * 9000000) / 65536);
      mu = r2;
      mul = r2;
      hb = (int)(r2 >> 24);
    }
  }
  const int al = (256 * us) / 400000;
  mAl = on ? (mAl + al > 256 ? 256 : mAl + al) : (mAl - al < 0 ? 0 : mAl - al);
  const int fac = on ? 2048 + (gate >> 1) : 1100;
  const int tgt = 3277 + ((((rubQ8 * 32768) >> 8) * fac) >> 12);
  const int d = tgt - amp;
  amp += (int)(((int64_t)d * us) / (d > 0 ? 1800000 : 3200000));
  // the mallet goes round in jerks: stick and slip
  chA += uu * 15892u;
  chB += uu * 22763u;
  const int jerk = (SIN[chA >> 22] * 2 + SIN[chB >> 22]) / 3;
  const int mod = 4096 + ((jerk * chQ12) >> 14) + ((SIN[dB >> 22] * 1500 + SIN[gB >> 22] * 700) >> 14);
  const int om = on ? ((((spQ12 * 1790) >> 12) * (mod < 200 ? 200 : mod)) >> 12) * dirS : 0;
  mu += uu * (uint32_t)om;
  const int32_t diff = (int32_t)(mu - mul);
  mul += (uint32_t)(int32_t)(((int64_t)diff * us) / 600000);
  // the brass the mallet has passed glows and cools
  const int nb = (int)(mu >> 24);
  const int hot = 38000 + ((spQ12 * 24000) >> 12);
  int b = hb;
  const int fwd = (nb - b) & 255;
  const int steps = fwd <= 128 ? fwd : 256 - fwd;
  const int dirb = fwd <= 128 ? 1 : -1;
  for (int i = 0; i <= steps; i++) {
    if (on && heat[b] < hot) heat[b] = (uint16_t)hot;
    b = (b + dirb) & 255;
  }
  hb = nb;
  const uint32_t dec = (uint32_t)(65536 - (int)(((int64_t)65536 * us) / 1500000));
  for (int i = 0; i < 256; i++) heat[i] = (uint16_t)(((uint32_t)heat[i] * dec) >> 16);
  coefs();
}

static void spawn(int r4, int th, int h) {
  int s = -1;
  for (int i = 0; i < NS; i++)
    if (ds[i] == 0) {
      s = i;
      break;
    }
  const uint32_t b2 = esp_random();
  const uint32_t c = esp_random();
  if (s < 0) return;
  const int vr = (int)((b2 >> 16) & 255);
  const int q = (vr * (vr + 256)) >> 9;
  const int S = 2048 + ((h < 4096 ? h : 4096) >> 1);
  ds[s] = 1;
  da[s] = 0;
  dx[s] = 8064 + ((r4 * 64 * SIN[(th + 256) & 1023]) >> 14);
  dy[s] = 21376 + ((r4 * 64 * SIN[th]) >> 14);
  dvz[s] = 7680 + (((q * 110) * S) >> 12);
  dvx[s] = ((int)((b2 >> 24) & 255) - 128) * 20;
  dvy[s] = ((int)(c & 255) - 128) * 16;
}

static void stepDrops(int32_t us) {
  for (int i = 0; i < NS; i++) {
    const int s = ds[i];
    if (s == 0) continue;
    da[i] += us;
    if (s == 1) {
      const int tms = da[i] / 1000;
      const int z = (dvz[i] * tms) / 1000 - (int)(((int64_t)G_Q8 * tms * tms) / 2000000);
      if (tms > 20 && z <= 0) {
        const int gx = dx[i] + (dvx[i] * tms) / 1000, gy = dy[i] + (dvy[i] * tms) / 1000;
        const int ex = gx - 8064, ey = gy - 21376;
        if (ex * ex + ey * ey < 38000000) {
          ds[i] = 2;
          da[i] = 0;
          dx[i] = gx;
          dy[i] = gy;
        } else {
          ds[i] = 0;
        }
      }
    } else if (da[i] >= RING_US) {
      ds[i] = 0;
    }
  }
  atk += us;
  int ticks = 0;
  while (atk >= TICK_US && ticks < 8) {
    atk -= TICK_US;
    ticks++;
    for (int j = 0; j < 3; j++) {
      const uint32_t a = esp_random();
      const uint32_t b = esp_random();
      const int th = (int)(a & 1023), r4 = RADQ[(a >> 16) & 255];
      const int h = evalH(r4, th);
      if (h > THR_H) {
        int p = (h - THR_H) * 14;
        p = p > 65535 ? 65535 : p;
        if ((int)(b & 65535) < p) spawn(r4, th, h);
      }
    }
  }
  if (atk >= TICK_US) atk = 0;
}

static void advance(int32_t us) {
  stepState(us);
  stepDrops(us);
}

// the bowl has been rubbed for a while before the first frame: 22 s of swell and mallet, then two seconds with drops
static void prime() {
  ready = true;
  for (int i = 0; i < 44; i++) stepState(500000);
  const uint32_t r1 = esp_random();
  tleft = 6000000 + (int32_t)(((int64_t)(r1 >> 16) * 9000000) / 65536);
  for (int i = 0; i < 130; i++) advance(16667);
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &lobes, 3.0f, 8.0f, 5.0f / 48.0f);
  PFParams::apply(input, 1, &rub, 0.0f, 3.0f, 3.0f / 48.0f);
  PFParams::apply(input, 2, &depth, 0.0f, 1.0f, 1.0f / 48.0f);
  PFParams::apply(input, 3, &orbit, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!fb) return;
  readKnobs();
  if (!ready) prime();
  advance((int32_t)(dt * 1000000.0f + 0.5f));
}

// ---------- drawing ----------
static inline void addPix(int x, int y, int r, int g, int b) {
  if (x < 0 || x >= W || y < 0 || y >= H) return;
  uint8_t* p = fb + (y * W + x) * 3;
  const int nr = p[0] + r, ng = p[1] + g, nb = p[2] + b;
  p[0] = (uint8_t)(nr > 255 ? 255 : nr);
  p[1] = (uint8_t)(ng > 255 ? 255 : ng);
  p[2] = (uint8_t)(nb > 255 ? 255 : nb);
}

// one LED of water: height, slope and the lamp's ring give a brightness, the ramp a colour
static uint32_t waterPix(int x, int y, int th, int r8) {
  const int r4 = r8 >> 1;
  const int cth = SIN[(th + 256) & 1023], sth = SIN[th];
  int hh = 0, hr = 0, ht = 0;
  for (int k = 0; k < nA; k++) {
    const int arg = (nn[k] * th - phi[k]) & 1023;
    const int C = SIN[(arg + 256) & 1023], S = SIN[arg];
    const int o = k * RN + r4;
    hh += P[o] * C + Q[o] * S;
    hr += Pd[o] * C + Qd[o] * S;
    ht += Qr[o] * C - Pr[o] * S;
  }
  hh >>= 14;
  hr >>= 14;
  ht >>= 14;
  const int hx = (hr * cth - ht * sth) >> 14, hy = (hr * sth + ht * cth) >> 14;
  const int dir = (hx * 9830 + hy * 13107) >> 14;
  const int dx2 = 2 * x - 63, dy2 = 2 * y - 167;
  int v = 58 - ((depQ8 * 16) >> 8) - ((dx2 * 5 + dy2 * 7) >> 5) + ((dir * 110) >> 12) + ((hh * 64) >> 12);
  const int ah = hh < 0 ? -hh : hh;
  if (ah > 1800) {
    int env = ((ah - 1800) * 255) >> 11;
    env = env > 255 ? 255 : env;
    const int iu = (x * 172 + y * 88 + (int)(lu >> 22)) & 1023, iv = (y * 172 - x * 88 + (int)(lv >> 22)) & 1023;
    const int lat = (SIN[(iu + 256) & 1023] * SIN[(iv + 256) & 1023]) >> 14;
    v += ((((lat * SIN[((int)(lf >> 22) + 256) & 1023]) >> 14) * env) >> 16);
  }
  int men = 0;
  if (r8 >= 160) {
    const int i = r8 - 160;
    men = (MEN0[i] * (255 - depQ8) + MEN1[i] * depQ8) >> 8;
    const int wall = 190 + (hh >> 5);
    men = (men * (wall < 40 ? 40 : wall > 330 ? 330 : wall)) >> 8;
  }
  v = v < 0 ? 0 : v > 255 ? 255 : v;
  const int s2 = (hx * hx + hy * hy) >> 12;
  const int ri = s2 >> 6;
  const int ring = RING[ri > 127 ? 127 : ri];
  const int add = ((ring * 150) >> 8) + men;
  int r = WATER[v * 3] + ((add * 150) >> 8), g = WATER[v * 3 + 1] + ((add * 212) >> 8), b = WATER[v * 3 + 2] + ((add * 220) >> 8);
  r = r > 255 ? 255 : r;
  g = g > 255 ? 255 : g;
  b = b > 255 ? 255 : b;
  return ((uint32_t)r << 16) | ((uint32_t)g << 8) | (uint32_t)b;
}

// one LED of rim: bevel, the lamp on the brass, the glow where the mallet has been
static uint32_t rimPix(int th, int r8) {
  const int i = r8 < 200 ? 0 : r8 - 200;
  const int c = SIN[(th - 663 + 256) & 1023];
  const int lit = (c >> 6) + 256;
  const int hot = heat[th >> 2];
  int l = (PROF[i] * (96 + (lit >> 2))) >> 8;
  l += (hot >> 9) + (c > 12000 ? (c - 12000) >> 5 : 0);
  l = l > 255 ? 255 : l;
  return ((uint32_t)BRASS[l * 3] << 16) | ((uint32_t)BRASS[l * 3 + 1] << 8) | (uint32_t)BRASS[l * 3 + 2];
}

static inline int mix8(int s, int t, int a) { return (s * (255 - a) + t * a) / 255; }

static void stamp(int cxq, int cyq, int rad16, int r, int g, int b, int k) {
  const int ix = cxq >> 8, iy = cyq >> 8;
  for (int py = iy - 4; py <= iy + 4; py++)
    for (int px = ix - 4; px <= ix + 4; px++) {
      const int ex = px * 256 - cxq, ey = py * 256 - cyq;
      const int i = (ex * ex + ey * ey) >> 12;
      if (i >= 640) continue;
      int cov = (rad16 + 8 - (int)DISTQ[i]) * 16;
      cov = cov < 0 ? 0 : cov > 255 ? 255 : cov;
      if (cov == 0) continue;
      const int cw = (cov * k) >> 8;
      if (px < 0 || px >= W || py < 0 || py >= H) continue;
      uint8_t* o = fb + (py * W + px) * 3;
      o[0] = (uint8_t)mix8(o[0], r, cw);
      o[1] = (uint8_t)mix8(o[1], g, cw);
      o[2] = (uint8_t)mix8(o[2], b, cw);
    }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!fb || !ready) {
    PFCanvas::present();
    return;
  }

  // the radial profile of this frame: for each ring of lobes, height, slope along r and round (all per k), cos and sin parts
  for (int k = 0; k < nA; k++) {
    const int n = nn[k];
    for (int i = 0; i < RN; i++) {
      int p = 0, pd = 0, pr = 0, q = 0, qd = 0, qr = 0;
      for (int mm = 0; mm < 3; mm++) {
        const int mode = (n - 3) * 3 + mm, bs = mode * (RN + 1) + i;
        const int j = JT[bs];
        const int jd = ((JT[bs + 1] - (i > 0 ? JT[bs - 1] : 0)) * DQ[mode]) >> 8;
        const int jr = i > 0 ? (j * NQ[mode]) / (i * 256) : 0;
        const int c1 = cc[k * 3 + mm], c2 = cs[k * 3 + mm];
        p += c1 * j;
        pd += c1 * jd;
        pr += c1 * jr;
        q += c2 * j;
        qd += c2 * jd;
        qr += c2 * jr;
      }
      const int o = k * RN + i;
      P[o] = p >> 12;
      Pd[o] = pd >> 12;
      Pr[o] = pr >> 12;
      Q[o] = q >> 12;
      Qd[o] = qd >> 12;
      Qr[o] = qr >> 12;
    }
  }

  // the room and the table
  for (int y = 0; y < H; y++) {
    const int br = BGR[y * 3], bg = BGR[y * 3 + 1], bb = BGR[y * 3 + 2], dyy = DY2[y];
    uint8_t* o = fb + y * W * 3;
    for (int x = 0; x < W; x++) {
      int hi = (DX2[x] + dyy) >> 6;
      hi = (hi > 127 ? 127 : hi) * 3;
      *o++ = (uint8_t)(br + HALO[hi]);
      *o++ = (uint8_t)(bg + HALO[hi + 1]);
      *o++ = (uint8_t)(bb + HALO[hi + 2]);
    }
  }

  // the water and the rim
  for (int y = 55; y < 113; y++) {
    const int dyy = DY2[y];
    for (int x = 3; x < 61; x++) {
      const int d2q = DX2[x] + dyy;
      if (d2q >= 3364) continue;
      const int r8 = SQ8[d2q >> 1];
      if (r8 >= 232) continue;
      const int th = TH[(y - 55) * 58 + (x - 3)];
      uint32_t px;
      uint8_t* o = fb + (y * W + x) * 3;
      if (r8 < 196) {
        px = waterPix(x, y, th, r8);
      } else {
        const uint32_t rim = rimPix(th, r8);
        if (r8 < 204) {
          const uint32_t w = waterPix(x, y, th, 195);
          const int a = (r8 - 195) * 28;
          px = ((uint32_t)mix8((int)((w >> 16) & 255), (int)((rim >> 16) & 255), a) << 16) |
               ((uint32_t)mix8((int)((w >> 8) & 255), (int)((rim >> 8) & 255), a) << 8) |
               (uint32_t)mix8((int)(w & 255), (int)(rim & 255), a);
        } else {
          px = rim;
          const int cov = COVR[r8 - 200];
          if (cov < 255) {
            px = ((uint32_t)mix8(o[0], (int)((px >> 16) & 255), cov) << 16) |
                 ((uint32_t)mix8(o[1], (int)((px >> 8) & 255), cov) << 8) |
                 (uint32_t)mix8(o[2], (int)(px & 255), cov);
          }
        }
      }
      o[0] = (uint8_t)((px >> 16) & 255);
      o[1] = (uint8_t)((px >> 8) & 255);
      o[2] = (uint8_t)(px & 255);
    }
  }

  // the mallet: a wooden head on the rim and a short handle out into the room, gone while the hand has lifted it
  if (mAl > 0) {
    const int idx = (int)(mu >> 22);
    const int co = SIN[(idx + 256) & 1023], si = SIN[idx];
    for (int s = 14; s >= 0; s--) {
      const int rq = 6963 + s * 205;
      stamp(8064 + ((rq * co) >> 14), 21376 + ((rq * si) >> 14), 14, 96, 58, 30, ((256 - s * 8) * mAl) >> 8);
    }
    stamp(8064 + ((6810 * co) >> 14), 21376 + ((6810 * si) >> 14), 30, 178, 108, 54, mAl);
  }

  // droplets in the air and the rings they leave on landing
  for (int i = 0; i < NS; i++) {
    const int s = ds[i];
    if (s == 0) continue;
    if (s == 1) {
      const int tms = da[i] / 1000;
      const int z = (dvz[i] * tms) / 1000 - (int)(((int64_t)G_Q8 * tms * tms) / 2000000);
      const int sx = dx[i] + (dvx[i] * tms) / 1000, sy = dy[i] + (dvy[i] * tms) / 1000 - z;
      const int vn = dvz[i] - (G_Q8 * tms) / 1000;
      const int sc = 5898240 / (23040 + (vn < 0 ? -vn : vn));
      const int boost = tms < 70 ? 256 : 220;
      const int ix = sx >> 8, iy = sy >> 8;
      for (int py = iy - 7; py <= iy + 7; py++)
        for (int px = ix - 3; px <= ix + 3; px++) {
          const int ex = px * 256 - sx, ey = (((py * 256 - sy) * sc) >> 8);
          const int k = (ex * ex + ey * ey) >> 12;
          if (k >= 100) continue;
          const int bl = (BLOB[k] * boost) >> 8;
          addPix(px, py, (bl * 230) >> 8, (bl * 243) >> 8, bl);
        }
    } else {
      const int f8 = (da[i] * 256) / RING_US;
      const int e = 256 - (((256 - f8) * (256 - f8)) >> 8);
      const int R16 = 10 + ((e * 70) >> 8);
      const int amp2 = ((((256 - f8) * (256 - f8)) >> 8) * 150) >> 8;
      const int ix = dx[i] >> 8, iy = dy[i] >> 8;
      for (int py = iy - 7; py <= iy + 7; py++)
        for (int px = ix - 7; px <= ix + 7; px++) {
          const int ex = px * 256 - dx[i], ey = py * 256 - dy[i];
          const int k = (ex * ex + ey * ey) >> 12;
          if (k >= 640) continue;
          const int dd = (int)DISTQ[k] - R16;
          const int ad = (dd < 0 ? -dd : dd) >> 1;
          if (ad >= 40) continue;
          const int bl = (RING1[ad] * amp2) >> 8;
          addPix(px, py, (bl * 175) >> 8, (bl * 225) >> 8, (bl * 235) >> 8);
        }
    }
  }

  for (int y = 0; y < FRAME_H; y++)
    for (int x = 0; x < FRAME_W; x++) {
      const uint8_t* o = fb + (y * W + x) * 3;
      PFCanvas::setPixel(x, y, o[0], o[1], o[2]);
    }
  PFCanvas::present();
}
}  // namespace SingingBowl
