// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Seiche
// Author:  patternflow-lab
// Lineage: the seiche, a standing wave in an enclosed basin (François-Alphonse Forel on Lake Geneva, 1870s to 1890s, years from memory); linear water-wave theory with the dispersion relation w^2 = g k tanh(k h) and its particle displacements (Airy, Stokes, Lamb's Hydrodynamics, from memory); the damped modes, the paddle and the drawing by Lagrangian label original, pattern round 342
// Twin:    incoming/pattern-study/patterns/seiche.js (the JavaScript is the source of truth)
//
// The device's copy of Seiche, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. The pixel loop is integer arithmetic on tables: the cosine of each mode
// along the tank and its sine at each column are Q14 tables built once in
// setup(), the depth profiles of the motion are Q12 tables that update()
// rebuilds only when Depth moves (two exponentials a mode and a multiply a
// row, not a sinh a row), and the colour of every label is a 480-entry table
// that is rebuilt about every 67 ms. A LED costs two sums over the modes that
// are ringing, one colour read and a few shifts. libm runs in setup(), about
// forty calls when Depth moves, and six square roots a frame. Nothing is
// allocated after setup() and the statics come to about 12 KB. The first
// update() runs 60 s of water, 3600 steps of the modes and of the wandering
// dyes, before the first frame, which costs about one frame's time once.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace Seiche {
const char* NAME = "Seiche";
const char* const KNOB_LABELS[4] = {"Mode", "Depth", "Strata", "Wind"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int TL = 60;        // inner width of the tank in LED, columns 2 to 61
constexpr int TX0 = 2;
constexpr int YFLOOR = 126;   // the floor starts at this row
constexpr int WALL_TOP = 8;
constexpr int NM = 6;         // modes
constexpr int32_t STEP_US = 16666;
constexpr int PRE_STEPS = 3600;
constexpr float GRAV = 18.0f;
constexpr float EXAG = 4.0f;
constexpr int NV = 76;
constexpr int LUT_N = 480;
constexpr int LOFF = 80;
constexpr float PIF = 3.14159265f;

// knobs, opening where the Lab opens them
float knobMode = 1.0f;
float knobDepth = 2.0f;
float knobStrata = 4.0f;
float knobWind = 0.06f;

static const float GUST[NM] = {1.0f, 0.0f, 0.42f, 0.0f, 0.28f, 0.0f};
static const float SLOPE[NM] = {0.8f, 0.9f, 1.0f, 1.0f, 1.0f, 1.0f};
static const int DYE[12][3] = {
  {236, 86, 64}, {46, 38, 150}, {250, 226, 168}, {0, 150, 142}, {206, 148, 34}, {122, 32, 106},
  {126, 222, 210}, {84, 84, 216}, {232, 116, 148}, {16, 98, 84}, {230, 196, 96}, {30, 22, 96},
};
static const int TWIN[12][3] = {
  {236, 168, 56}, {150, 40, 140}, {250, 176, 190}, {96, 150, 40}, {206, 70, 60}, {40, 60, 122},
  {190, 222, 126}, {40, 170, 216}, {232, 176, 70}, {100, 98, 16}, {230, 120, 150}, {96, 22, 60},
};
static const uint32_t RATE[12] = {17, 13, 21, 15, 23, 11, 19, 14, 22, 12, 18, 16};
static const int WT[12] = {10, 16, 8, 13, 7, 15, 9, 12, 8, 14, 10, 11};
static const int SKY[3] = {52, 28, 78};
static const int SKY_TOP[3] = {3, 3, 14};
static const int GLOW[3] = {140, 120, 190};
static const int LINE[3] = {236, 250, 255};
static const int FOAM[3] = {190, 232, 255};
static const int BEAM[3] = {255, 232, 170};
static const int WALL[3] = {78, 100, 150};

int16_t COSX[NM * 241];       // cos(n pi x / L) at every quarter LED across the tank, Q14
int16_t SINX[NM * TL];        // sin at each column's centre, Q14
int16_t COS304[304];          // one turn in 304 steps, Q14
float KEEP[NM], KICK[NM], WTILT[NM];
uint8_t FADE[81];
uint8_t CSEG[TL], CFR[TL], RSEG[FRAME_H], RFR[FRAME_H];

// state
bool primed = false, dirty = true;
float curDepth = -1.0f;
int curN = 0;
float modeSel = 1.0f;
float q[NM], p[NM], vq[NM], vp[NM], eq[NM];
float RC[NM], RS[NM], amax[NM], kx[NM], kc[NM], A[NM], gn[NM];
int16_t Sq[NM * FRAME_H], CHq[NM * FRAME_H], dd16[FRAME_H];
int32_t cl[36], crp[12], sgn[12];
int16_t STK[608];
int32_t WV[NV];
uint32_t wrs = 1;
int32_t GR[28], RV[4];
uint8_t LUT[LUT_N * 3], LUTO[LUT_N], BW[TL];
int32_t bq[13];
float HW = 0.0f, ys0 = 0.0f, EW = 0.0f, cap = 0.0f;
int32_t gap = 1500000, acc = 0;
uint32_t fl = 0x2545f491u, lutT = 0;
uint32_t ph[12];

// everything that follows the water's depth: where the rest surface stands, each mode's
// frequency, and the profiles of the motion down the water
void rebuildDepth(float depth) {
  const float hwv = 43.0f * depth;
  const float hph = hwv / EXAG;
  HW = hwv;
  ys0 = (float)YFLOOR - hwv;
  EW = 0.3f * hwv < 28.0f ? 0.3f * hwv : 28.0f;
  cap = 0.36f * hwv < ys0 - 10.0f ? 0.36f * hwv : ys0 - 10.0f;
  for (int y = 0; y < FRAME_H; y++)
    dd16[y] = (int16_t)PFMath::ifloor(16.0f * ((float)y + 0.5f - ys0) + 0.5f);
  int yr = -PFMath::ifloor(-(ys0 - 0.5f));
  yr = yr < 0 ? 0 : yr;
  const float dd0 = (float)yr + 0.5f - ys0;
  for (int n = 0; n < NM; n++) {
    const float k = ((float)(n + 1) * PIF) / (float)TL;
    const float v = expf(-2.0f * k * hph);
    const float om = sqrtf((GRAV * k * (1.0f - v)) / (1.0f + v));
    const float th = (om * (float)STEP_US) / 1000000.0f;
    RC[n] = KEEP[n] * cosf(th);
    RS[n] = KEEP[n] * sinf(th);
    kx[n] = k;
    kc[n] = ((k / EXAG) * (1.0f + v)) / (1.0f - v);
    const float am = (SLOPE[n] * (float)TL) / ((float)(n + 1) * PIF);
    amax[n] = 0.22f * hwv < am ? 0.22f * hwv : am;
    const float kE = k / EXAG;
    const float inv = 1.0f / (1.0f - v);
    const float rho = expf(-kE);
    const float rinv = 1.0f / rho;
    float u = expf(-kE * dd0);
    float w = v / u;
    for (int y = 0; y < FRAME_H; y++) {
      float s, c;
      if (y < yr) {
        s = 1.0f;
        c = (1.0f + v) * inv;
      } else {
        s = (u - w) * inv;
        c = (u + w) * inv;
        u *= rho;
        w *= rinv;
      }
      s = s < 0.0f ? 0.0f : s;
      Sq[n * FRAME_H + y] = (int16_t)PFMath::ifloor(s * 4096.0f + 0.5f);
      CHq[n * FRAME_H + y] = (int16_t)PFMath::ifloor((c / EXAG) * 4096.0f + 0.5f);
    }
  }
}

// the colour at each label: dye bands with soft edges, darker with depth, then the surface
// line, the foam under it and the glow over it
void buildLUT() {
  const int HWq = PFMath::ifloor(HW * 256.0f + 0.5f);
  // as many bands as asked for, but none under 2 LED thick
  int N = curN, total = 0, thin = 99;
  for (int i = 0; i < N; i++) total += WT[i];
  for (int i = 0; i < N; i++) thin = thin < WT[i] ? thin : WT[i];
  while (N > 2 && HWq * thin < 512 * total) {
    N--;
    total -= WT[N];
    thin = 99;
    for (int i = 0; i < N; i++) thin = thin < WT[i] ? thin : WT[i];
  }
  int cum = 0;
  for (int i = 0; i < N; i++) {
    bq[i] = (HWq * cum) / total;
    cum += WT[i];
  }
  // the bands' edges wander a little and each band's colour swings, each on a clock of its own
  for (int i = 0; i < N; i++) {
    int w = (WV[i] - 16384) >> 8;
    w = w < 0 ? 0 : w > 255 ? 255 : w;
    for (int c = 0; c < 3; c++) cl[i * 3 + c] = DYE[i][c] + (((TWIN[i][c] - DYE[i][c]) * w) >> 8);
  }
  for (int i = 1; i < N; i++) {
    const int a = WT[i - 1] < WT[i] ? WT[i - 1] : WT[i];
    const int amp = ((HWq * a * 115) / total) >> 8;
    int o = (amp * (WV[64 + i] - 32768)) >> 15;
    o = o > amp ? amp : o < -amp ? -amp : o;
    bq[i] += o;
  }
  // the streaks of each band creep along at a pace of their own, alternate bands the opposite way,
  // and each band's streaks are strong or faint by a weight that wanders
  for (int i = 0; i < N; i++) {
    sgn[i] = 32 + ((WV[24 + i] * 120) >> 16);
    const int o = (int)((((ph[i] >> 16) * 304u) >> 16) % 304u);
    int cr = (i & 1 ? 304 - o : o) + i * 61;
    if (cr >= 304) cr -= 304;
    crp[i] = cr;
  }
  // the streaks: twelve harmonics with weights that wander, in quarter LED across 76 LED
  for (int i = 0; i < 304; i++) {
    int t = 0;
    for (int k = 1; k <= 12; k++) t += ((WV[11 + k] - 32768) * COS304[(k * i) % 304]) >> 14;
    t >>= 8;
    t = t > 256 ? 256 : t < -256 ? -256 : t;
    STK[i] = (int16_t)t;
    STK[i + 304] = (int16_t)t;
  }
  for (int e = 0; e < LUT_N; e++) {
    const int lam = (e - LOFF) * 64;   // Q8 LED
    int r, g, b;
    if (lam < 0) {
      // over the water the entry is what is added to the sky
      const int h = -lam;
      int gw = 0;
      if (h < 1536) {
        const int t = (1536 - h) / 6;
        gw = (((t * t) >> 8) * 120) >> 8;
      }
      r = (GLOW[0] * gw) >> 8;
      g = (GLOW[1] * gw) >> 8;
      b = (GLOW[2] * gw) >> 8;
    } else {
      r = cl[0]; g = cl[1]; b = cl[2];
      int lay = 0;
      for (int i = 1; i < N; i++) {
        int t = ((lam - bq[i] + 230) * 142) >> 8;
        t = t < 0 ? 0 : t > 256 ? 256 : t;
        if (t > 128) lay = i;
        const int s = (t * t * (768 - 2 * t)) >> 16;
        r += ((cl[i * 3] - r) * s) >> 8;
        g += ((cl[i * 3 + 1] - g) * s) >> 8;
        b += ((cl[i * 3 + 2] - b) * s) >> 8;
      }
      LUTO[e] = (uint8_t)lay;
      const int l2 = lam > HWq ? HWq : lam;
      const int f = 256 - (l2 * 72) / HWq;
      r = (r * f) >> 8;
      g = (g * f) >> 8;
      b = (b * f) >> 8;
      if (lam >= 460 && lam < 1150) {
        const int t = ((1150 - lam) * 256) / 690;
        const int w = (((t * t) >> 8) * 140) >> 8;
        r += ((FOAM[0] - r) * w) >> 8;
        g += ((FOAM[1] - g) * w) >> 8;
        b += ((FOAM[2] - b) * w) >> 8;
      }
    }
    // the line: lit from half a LED above the surface to 1.8 under it
    int lw = 0;
    if (lam >= -154 && lam < 0) lw = ((lam + 154) * 256) / 154;
    else if (lam >= 0 && lam < 205) lw = 256;
    else if (lam >= 205 && lam < 460) lw = ((460 - lam) * 256) / 255;
    if (lw > 0) {
      if (lam < 0) {
        r += (LINE[0] * lw) >> 8;
        g += (LINE[1] * lw) >> 8;
        b += (LINE[2] * lw) >> 8;
      } else {
        r += ((LINE[0] - r) * lw) >> 8;
        g += ((LINE[1] - g) * lw) >> 8;
        b += ((LINE[2] - b) * lw) >> 8;
      }
    }
    LUT[e * 3] = (uint8_t)(r > 255 ? 255 : r);
    LUT[e * 3 + 1] = (uint8_t)(g > 255 ? 255 : g);
    LUT[e * 3 + 2] = (uint8_t)(b > 255 ? 255 : b);
  }
}

// a paddle or a gust: four draws, in the order the JavaScript's Math.random() makes them
void pushWater() {
  const uint32_t r1 = esp_random(), r2 = esp_random(), r3 = esp_random(), r4 = esp_random();
  gap = 2400000 + (int32_t)(r1 >> 16) * 140;
  const int j = (int)(((r2 >> 16) * 240u) >> 16);
  const float s = 0.55f + (float)(r3 >> 16) / 65536.0f;
  const float sg = (r4 >> 31) ? -1.0f : 1.0f;
  const bool gust = ((r4 >> 8) & 3u) == 3u;
  for (int n = 0; n < NM; n++) {
    const float c = gust ? GUST[n] : (float)COSX[n * 241 + j] / 16384.0f;
    p[n] += KICK[n] * s * sg * c;
  }
}

// one 16.7 ms step of every mode: a damped rotation of (displacement, velocity / w); the
// wind's modes rotate about the level the wind holds the water at
void stepWater() {
  for (int n = 0; n < NM; n++) {
    float a = q[n], b = p[n];
    q[n] = RC[n] * a + RS[n] * b;
    p[n] = -RS[n] * a + RC[n] * b;
    const float e = eq[n];
    a = vq[n] - e;
    b = vp[n];
    vq[n] = e + RC[n] * a + RS[n] * b;
    vp[n] = -RS[n] * a + RC[n] * b;
  }
  // the dyes and the light wander: each variable is a mean-reverting walk (a correlation time
  // of about 34 s), three of them to a draw of a generator of their own
  uint32_t r = wrs;
  for (int i = 0; i < NV; i += 3) {
    r ^= r << 13;
    r ^= r >> 17;
    r ^= r << 5;
    for (int c = 0; c < 3 && i + c < NV; c++) {
      int n = ((int)((r >> (10 * c)) & 1023u) - 512) * 2;
      int v = WV[i + c];
      if (i + c >= 36 && i + c < 64) {
        n = (n * 3) >> 1;
        v += n - ((v - 32768) >> 10);
      } else {
        v += n - ((v - 32768) >> 11);
      }
      WV[i + c] = v < 0 ? 0 : v > 65535 ? 65535 : v;
    }
  }
  wrs = r;
  gap -= STEP_US;
  if (gap <= 0) pushWater();
}

void setup() {
  for (int n = 0; n < NM; n++) {
    for (int j = 0; j <= 240; j++) {
      const int m = ((n + 1) * j) % 480;
      COSX[n * 241 + j] = (int16_t)PFMath::ifloor(cosf((float)m * (PIF / 240.0f)) * 16384.0f + 0.5f);
    }
    for (int x = 0; x < TL; x++) {
      const int m = ((n + 1) * (2 * x + 1)) % 240;
      SINX[n * TL + x] = (int16_t)PFMath::ifloor(sinf((float)m * (PIF / 120.0f)) * 16384.0f + 0.5f);
    }
    const float f = 1.0f + 0.18f * (float)(n * n);
    KEEP[n] = expf((-f * (float)STEP_US) / 30000000.0f);
    KICK[n] = 0.86f * sqrtf(f);
    WTILT[n] = n % 2 == 0 ? (-8.0f / (PIF * PIF)) / (float)((n + 1) * (n + 1)) : 0.0f;
  }
  for (int h = 0; h < 81; h++) FADE[h] = h < 52 ? (uint8_t)(((52 - h) * (52 - h) * 255) / 2704) : 0;
  for (int x = 0; x < TL; x++) {
    CSEG[x] = (uint8_t)(x / 20);
    CFR[x] = (uint8_t)(((x % 20) * 256) / 20);
  }
  for (int y = 0; y < FRAME_H; y++) {
    const int s = y / 21 < 5 ? y / 21 : 5;
    RSEG[y] = (uint8_t)s;
    const int f = ((y - s * 21) * 256) / 21;
    RFR[y] = (uint8_t)(f < 255 ? f : 255);
  }
  for (int i = 0; i < 304; i++)
    COS304[i] = (int16_t)PFMath::ifloor(cosf((float)i * (2.0f * PIF / 304.0f)) * 16384.0f + 0.5f);

  // a fresh water: nothing ringing, every dye at the middle of its swing
  primed = false;
  dirty = true;
  curDepth = -1.0f;
  curN = 0;
  gap = 1500000;
  acc = 0;
  fl = 0x2545f491u;
  lutT = 0;
  wrs = 1;
  for (int n = 0; n < NM; n++) q[n] = p[n] = vq[n] = vp[n] = eq[n] = 0.0f;
  for (int i = 0; i < NV; i++) WV[i] = 32768;
  for (int k = 0; k < 12; k++) ph[k] = (uint32_t)(k + 1) * 0x9e3779b9u;
  knobMode = 1.0f;
  knobDepth = 2.0f;
  knobStrata = 4.0f;
  knobWind = 0.06f;
}

// the knobs' effect on the water, and the first run of it
void settle() {
  const float mode = knobMode < 1.0f ? 1.0f : knobMode > 5.0f ? 5.0f : knobMode;
  const float depth = knobDepth < 0.9f ? 0.9f : knobDepth > 2.4f ? 2.4f : knobDepth;
  int N = PFMath::ifloor(knobStrata + 0.5f);
  N = N < 4 ? 4 : N > 12 ? 12 : N;
  const float wind = knobWind < -1.0f ? -1.0f : knobWind > 1.0f ? 1.0f : knobWind;
  modeSel = mode;
  if (depth != curDepth) {
    curDepth = depth;
    rebuildDepth(depth);
    dirty = true;
  }
  if (N != curN) {
    curN = N;
    dirty = true;
  }
  for (int n = 0; n < NM; n++) eq[n] = wind * WTILT[n];
  if (!primed) {
    primed = true;
    wrs = esp_random() | 1u;
    for (int n = 0; n < NM; n++) vq[n] = eq[n];
    for (int i = 0; i < PRE_STEPS; i++) stepWater();
  }
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &knobMode, 1.0f, 5.0f, 4.0f / 48.0f);
  PFParams::apply(input, 1, &knobDepth, 0.9f, 2.4f, 1.5f / 48.0f);
  PFParams::apply(input, 2, &knobStrata, 4.0f, 12.0f, 8.0f / 48.0f);
  PFParams::apply(input, 3, &knobWind, -1.0f, 1.0f, 2.0f / 48.0f);
  settle();

  const uint32_t us = (uint32_t)(dt * 1000000.0f + 0.5f);
  fl += us * 3006u;
  for (int k = 0; k < 12; k++) ph[k] += us * RATE[k];
  lutT += us;
  if (dirty || lutT >= 66666u) {
    buildLUT();
    dirty = false;
    lutT = 0;
  }
  acc += (int32_t)us;
  while (acc >= STEP_US) {
    acc -= STEP_US;
    stepWater();
  }
}

// the sum over the modes that are ringing, written out for each count so that the pixel loop has no
// inner loop
template <int NA> struct Dot {
  static inline int run(const int* d, const int16_t* const* t, int off) {
    return Dot<NA - 1>::run(d, t, off) + d[NA - 1] * t[NA - 1][off];
  }
};
template <> struct Dot<0> {
  static inline int run(const int*, const int16_t* const*, int) { return 0; }
};

// one row of the water
template <int NA>
void waterRow(int y, int dd, int sr, int sg, int sb, int phase, const int* sv, const int* dh,
              const int16_t* const* tc, const int16_t* const* ts) {
  for (int x = 0; x < TL; x++) {
    const int xi = Dot<NA>::run(dh, ts, x);
    int j = 4 * x + 2 + (xi >> 16);
    j = j < 0 ? 0 : j > 240 ? 240 : j;
    const int zi = Dot<NA>::run(sv, tc, j);
    const int lam = dd + (zi >> 14);
    int idx = (lam >> 2) + LOFF;
    int r, g, b;
    if (idx < 0) {
      r = sr; g = sg; b = sb;
    } else {
      if (idx > LUT_N - 1) idx = LUT_N - 1;
      const int o = idx * 3;
      r = LUT[o]; g = LUT[o + 1]; b = LUT[o + 2];
      if (idx < LOFF) {
        r += sr; g += sg; b += sb;
        r = r > 255 ? 255 : r;
        g = g > 255 ? 255 : g;
        b = b > 255 ? 255 : b;
      } else if (idx >= LOFF + 9) {
        const int ly = LUTO[idx];
        const int cs = CSEG[x];
        int f = 256 + ((STK[j + crp[ly]] * sgn[ly]) >> 8) + RV[cs] + (((RV[cs + 1] - RV[cs]) * CFR[x]) >> 8);
        f = f < 90 ? 90 : f > 380 ? 380 : f;
        r = (r * f) >> 8;
        g = (g * f) >> 8;
        b = (b * f) >> 8;
        r = r > 255 ? 255 : r;
        g = g > 255 ? 255 : g;
        b = b > 255 ? 255 : b;
      }
      const int bw = BW[x];
      if (bw != 0 && idx < LOFF) {
        const int hq = LOFF - idx;
        const int u = (hq * 9 - phase) & 255;
        const int tri = u < 128 ? u * 2 : (255 - u) * 2;
        const int i = (((FADE[hq] * bw) >> 8) * (110 + ((tri * 145) >> 8))) >> 8;
        r += (BEAM[0] * i) >> 8;
        g += (BEAM[1] * i) >> 8;
        b += (BEAM[2] * i) >> 8;
        r = r > 255 ? 255 : r;
        g = g > 255 ? 255 : g;
        b = b > 255 ? 255 : b;
      }
    }
    PFCanvas::setPixel(TX0 + x, y, r, g, b);
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!primed) {
    settle();
    buildLUT();
    dirty = false;
  }

  // this frame's swing of each mode: the chosen modes by their shares, and the wind's
  float sumA = 0.0f, sumS = 0.0f, sumD = 0.0f;
  for (int n = 0; n < NM; n++) {
    const float d = fabsf((float)(n + 1) - modeSel);
    const float t = 1.0f - d / 1.5f;
    const float g = t <= 0.0f ? 0.0f : t * t * (3.0f - 2.0f * t);
    gn[n] = g;
    const float a = amax[n] * g * q[n] + EW * vq[n];
    A[n] = a;
    const float aa = a < 0.0f ? -a : a;
    sumA += aa;
    sumS += aa * kx[n];
    sumD += aa * kc[n];
  }
  float sc = 1.0f;
  if (sumA * sc > cap) sc = cap / sumA;
  if (sumS * sc > 1.0f) sc = 1.0f / sumS;
  if (sumD * sc > 0.7f) sc = 0.7f / sumD;
  int act[NM] = {0, 0, 0, 0, 0, 0}, Ai[NM] = {0, 0, 0, 0, 0, 0};
  int na = 0;
  for (int n = 0; n < NM; n++) {
    const int ai = PFMath::ifloor(sc * A[n] * 16.0f + 0.5f);
    if (ai != 0) {
      act[na] = n;
      Ai[na] = ai;
      na++;
    }
  }

  // a light over each still line of each mode that is ringing
  for (int x = 0; x < TL; x++) BW[x] = 0;
  for (int n = 0; n < NM; n++) {
    const float R = sqrtf(q[n] * q[n] + p[n] * p[n]) * gn[n] * gn[n];
    int w = PFMath::ifloor(R * 330.0f);
    if (w < 30) continue;
    w = w > 255 ? 255 : w;
    for (int j = 0; j <= n; j++) {
      const int c = PFMath::ifloor(((float)j + 0.5f) * (float)TL / (float)(n + 1) + 0.5f);
      if (BW[c - 1] < w) BW[c - 1] = (uint8_t)w;
      if (BW[c] < w) BW[c] = (uint8_t)w;
    }
  }
  const int phase = (int)(fl >> 24);

  // the light grid, this frame
  for (int i = 0; i < 28; i++) GR[i] = ((WV[36 + i] - 32768) * 160) >> 15;

  int yFirst = PFMath::ifloor(ys0 - sumA * sc) - 21;
  yFirst = yFirst < 0 ? 0 : yFirst;
  int sv[NM] = {0, 0, 0, 0, 0, 0}, dh[NM] = {0, 0, 0, 0, 0, 0};
  const int16_t* tc[NM];
  const int16_t* ts[NM];
  for (int k = 0; k < NM; k++) tc[k] = ts[k] = COSX;
  for (int y = 0; y < FRAME_H; y++) {
    if (y >= YFLOOR) {
      for (int x = 0; x < FRAME_W; x++) PFCanvas::setPixel(x, y, WALL[0], WALL[1], WALL[2]);
      continue;
    }
    // the sky darkens upwards, as the square of the height
    int sk = 256;
    if ((float)y < ys0) {
      const float t = ((float)(y * 256)) / ys0;
      sk = PFMath::ifloor(t * t / 256.0f);
    }
    const int sr = SKY_TOP[0] + (((SKY[0] - SKY_TOP[0]) * sk) >> 8);
    const int sg = SKY_TOP[1] + (((SKY[1] - SKY_TOP[1]) * sk) >> 8);
    const int sb = SKY_TOP[2] + (((SKY[2] - SKY_TOP[2]) * sk) >> 8);
    if (y >= WALL_TOP) {
      PFCanvas::setPixel(0, y, WALL[0], WALL[1], WALL[2]);
      PFCanvas::setPixel(1, y, WALL[0], WALL[1], WALL[2]);
      PFCanvas::setPixel(62, y, WALL[0], WALL[1], WALL[2]);
      PFCanvas::setPixel(63, y, WALL[0], WALL[1], WALL[2]);
    } else {
      PFCanvas::setPixel(0, y, sr, sg, sb);
      PFCanvas::setPixel(1, y, sr, sg, sb);
      PFCanvas::setPixel(62, y, sr, sg, sb);
      PFCanvas::setPixel(63, y, sr, sg, sb);
    }
    if (y < yFirst) {
      for (int x = 0; x < TL; x++) PFCanvas::setPixel(TX0 + x, y, sr, sg, sb);
      continue;
    }
    const int dd = dd16[y];
    {
      const int ro = RSEG[y] * 4, rf = RFR[y];
      for (int c = 0; c < 4; c++) RV[c] = GR[ro + c] + (((GR[ro + 4 + c] - GR[ro + c]) * rf) >> 8);
    }
    // the modes that still move the water at this row; the deep ones die away with depth
    int nr = 0;
    for (int k = 0; k < na; k++) {
      const int o = act[k] * FRAME_H + y;
      const int a = (Ai[k] * Sq[o] + 2048) >> 12;
      const int b = (Ai[k] * CHq[o] + 2048) >> 12;
      if (a == 0 && b == 0) continue;
      sv[nr] = a;
      dh[nr] = b;
      tc[nr] = COSX + act[k] * 241;
      ts[nr] = SINX + act[k] * TL;
      nr++;
    }
    switch (nr) {
      case 0: waterRow<0>(y, dd, sr, sg, sb, phase, sv, dh, tc, ts); break;
      case 1: waterRow<1>(y, dd, sr, sg, sb, phase, sv, dh, tc, ts); break;
      case 2: waterRow<2>(y, dd, sr, sg, sb, phase, sv, dh, tc, ts); break;
      case 3: waterRow<3>(y, dd, sr, sg, sb, phase, sv, dh, tc, ts); break;
      case 4: waterRow<4>(y, dd, sr, sg, sb, phase, sv, dh, tc, ts); break;
      case 5: waterRow<5>(y, dd, sr, sg, sb, phase, sv, dh, tc, ts); break;
      default: waterRow<6>(y, dd, sr, sg, sb, phase, sv, dh, tc, ts); break;
    }
  }
  PFCanvas::present();
}
}  // namespace Seiche
