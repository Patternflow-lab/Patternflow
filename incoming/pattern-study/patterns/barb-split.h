// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Barb Split
// Author:  patternflow-lab
// Lineage: original, pattern round 345; the barbs, barbules and their hooks as the feather literature draws them, and structural colour that changes with the angle, from memory
// Twin:    incoming/pattern-study/patterns/barb-split.js (the JavaScript is the source of truth)
//
// The device's copy of Barb Split, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. The world is integer arithmetic stepped 32 times a second: three wind
// waves and a gust envelope, then for each of 68 barbs a wind angle, a tension
// and a hook that tears or catches. A frame draws every barb as a column walk
// of at most 36 steps: a gap pass over the barbs near a torn hook (two short
// running sums), the barb's centre, its colour from the vane table or the eye
// table, and four rows of soft profile written into a 26 KB frame by maximum
// (six rows inside an eye, where the line is softer). A LED costs no division
// and no square root: the eye is an ellipse metric read through a table, and the
// four row weights of a plain line come from one table by where the centre falls
// in its row. The frame has six spare rows above and below, so a line at the
// edge needs no bounds test. setup() builds a 1024-step sine, the soft line
// profiles, the vane and eye colour ramps, a square-root table and the per-barb
// constants, so no libm call runs after it. Nothing is allocated after setup():
// PFMem holds the frame and the statics come to about 9.5 KB. The first update
// runs the wind 3 s ahead in two steps, so a gust is already tearing the vane
// when it opens. The clocks are 32-bit integers that wrap by themselves.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace BarbSplit {
const char* NAME = "Barb Split";
const char* const KNOB_LABELS[4] = {"Gust", "Hooks", "Eyes", "Curl"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64, H = 128;
constexpr int N = 34;
constexpr int TICK_US = 31250;
constexpr int PRE_TICKS = 100, PRE_CHUNK = 50;
constexpr int XR_PAD = 48;
constexpr int PADR = 6;  // spare rows above and below the frame, so a line near the edge needs no bounds test
constexpr int XR_N = H + 2 * XR_PAD;
constexpr int KMAX = 36;
constexpr int Y0OFF = -640;
constexpr int PITCH = 80;
constexpr int STAG = 40;

// knobs, opening where the Lab opens them
float gust = 1.0f;
float hooks = 2.0f;
float eyes = 1.0f;
float curl = 0.06f;

constexpr uint32_t KA = 1386u, KB = 914u, KC = 588u, KR1 = 704u, KR2 = 443u, KRP = 1867u, KS1 = 248u, KS2 = 380u, KD1 = 116u, KD2 = 81u, KD3 = 60u;
constexpr uint32_t S1 = 330382100u, S2 = 517466000u, S3 = 204522252u;

int16_t SIN[1024];  // Q14, 1024 steps a turn
uint8_t PROFV[64], PROFE[64], PROFR[64], PV4[64];
uint8_t VANE[256 * 3], EYE[256 * 3];
uint8_t RHOS[512];
uint8_t UBASE[KMAX + 1], LUMK[KMAX + 1];
int16_t TOPW[N];
int16_t TCV[2 * N], LUMJ[2 * N], UJ[2 * N], LENB[2 * N];
uint8_t* fb = nullptr;  // the frame being built, PADR spare rows either side of it, from PFMem

bool ready = false;
int pre = 0, acc = 0;
uint32_t cA = 0x2545f491u, cB = 0x4f1bbcdcu, cC = 0x1b873593u, cR1 = 0x6a09e667u, cR2 = 0x3c6ef372u, cRP = 0x510e527fu;
uint32_t cS1 = 0x1f83d9abu, cS2 = 0x9b05688cu, cD1 = 0x5be0cd19u, cD2 = 0xcbbb9d5du, cD3 = 0x629a292au;
int phase = 0, env = 0, tmr = 0, gStr = 1024, gn = 0;
int16_t strv[2 * N], ow[2 * N], hk[2 * N], om[2 * N], wd[2 * N], F[2 * N];
int gs = 205, gt = 205, theta = 70, zip = 20, curlq = 0, mq0 = 160, eyeT = 256, eyeQ = 256, bend = 0, rip = 0;
int XR[XR_N];

// ---- helpers -------------------------------------------------------------------

static inline int clampi(int v, int a, int b) { return v < a ? a : (v > b ? b : v); }
static inline int absi(int v) { return v < 0 ? -v : v; }

static int isqrt(int n) {
  int v = n, r = 0, b = 1 << 30;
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

static inline uint32_t hash2(uint32_t a, uint32_t b) {
  uint32_t h = ((a ^ 0x9e3779b1u) * 0x85ebca6bu) ^ ((b + 0x7f4a7c15u) * 0xc2b2ae35u);
  h ^= h >> 15;
  h *= 0x2c1b3c6du;
  h ^= h >> 12;
  return h;
}

// a soft-edged cross-section: full to e0 (Q4 from the centre of the line), nothing from e1
static void profile(uint8_t* out, int e0, int e1) {
  for (int i = 0; i < 64; i++) {
    const int v = clampi(((e1 - i) * 256) / (e1 - e0), 0, 256);
    const int s = (v * v * (768 - 2 * v)) >> 16;
    out[i] = (uint8_t)(s > 255 ? 255 : s);
  }
}

// piecewise-linear colour ramps: {position, r, g, b}
static void ramp(uint8_t* out, const int (*stops)[4], int ns) {
  for (int i = 0; i < 256; i++) {
    int s = 0;
    while (s < ns - 2 && i > stops[s + 1][0]) s++;
    const int* a = stops[s];
    const int* b = stops[s + 1];
    const int span = b[0] - a[0];
    const int d = clampi(i - a[0], 0, span);
    for (int c = 0; c < 3; c++) out[i * 3 + c] = (uint8_t)(a[c + 1] + ((b[c + 1] - a[c + 1]) * d) / span);
  }
}

void setup() {
  for (int i = 0; i < 1024; i++)
    SIN[i] = (int16_t)PFMath::ifloor(sinf((float)i * (TWO_PI / 1024.0f)) * 16384.0f + 0.5f);
  profile(PROFV, 9, 29);
  profile(PROFE, 16, 36);
  profile(PROFR, 12, 30);
  // the four rows a plain line reaches, by where its centre falls inside the row (16ths)
  for (int f = 0; f < 16; f++) {
    PV4[f * 4] = PROFV[16 + f];
    PV4[f * 4 + 1] = PROFV[f];
    PV4[f * 4 + 2] = PROFV[16 - f];
    PV4[f * 4 + 3] = PROFV[32 - f];
  }
  {
    // the vane's colour by the angle the barb stands at: violet, cobalt, azure, teal, green, gold, bronze
    static const int VS[10][4] = {{0, 46, 14, 100}, {34, 96, 40, 205}, {70, 22, 62, 225}, {108, 0, 124, 214}, {138, 0, 182, 176}, {164, 22, 192, 98}, {190, 126, 188, 44}, {214, 208, 172, 56}, {238, 150, 108, 52}, {255, 104, 68, 40}};
    ramp(VANE, VS, 10);
    // the eye by the ring it is in, centre outward
    static const int ES[13][4] = {{0, 14, 26, 128}, {48, 16, 32, 150}, {62, 70, 36, 110}, {74, 150, 64, 26}, {96, 128, 54, 22}, {110, 24, 60, 200}, {130, 20, 90, 236}, {146, 96, 52, 214}, {160, 120, 60, 200}, {172, 206, 166, 50}, {196, 232, 186, 64}, {210, 156, 100, 36}, {255, 156, 100, 36}};
    ramp(EYE, ES, 13);
  }
  for (int i = 0; i < 512; i++) {
    const int r = isqrt((i * 48400) >> 8);
    RHOS[i] = (uint8_t)(r > 255 ? 255 : r);
  }
  for (int k = 0; k <= KMAX; k++) {
    const int u = k <= 22 ? 34 + k * 5 : 144 + (k - 22) * 12;
    UBASE[k] = (uint8_t)(u > 235 ? 235 : u);
    LUMK[k] = (uint8_t)(k >= 8 ? 255 : 150 + ((105 * k) >> 3));
  }
  for (int i = 0; i < N; i++) TOPW[i] = (int16_t)(333 - ((128 * i) / N));
  for (int s = 0; s < 2; s++)
    for (int i = 0; i < N; i++) {
      const int o = s * N + i;
      const uint32_t h = hash2((uint32_t)(o + 7), 11u);
      const int c = 6 + (int)((h >> 20) % 11u);
      TCV[o] = (int16_t)((h & 1u) ? c : -c);
      LUMJ[o] = (int16_t)(206 + (int)((h >> 24) % 50u));
      UJ[o] = (int16_t)((int)((h >> 3) % 21u) - 10);
      LENB[o] = (int16_t)(29 + (int)((h >> 27) % 5u) + ((SIN[(i * 53 + s * 311) & 1023] * 2) >> 14));
    }
  if (!fb) fb = (uint8_t*)PFMem::alloc(W * (H + 2 * PADR) * 3);
  ready = false;
  pre = 0;
  acc = 0;
  phase = 0;
  env = 0;
  tmr = 0;
  gStr = 1024;
  gn = 0;
  for (int j = 0; j < 2 * N; j++) {
    strv[j] = 256;
    ow[j] = 160;
    hk[j] = 1024;
    om[j] = 30;
    wd[j] = 0;
    F[j] = 0;
  }
}

// ---- the wind --------------------------------------------------------------------

static void tick() {
  cA += (uint32_t)TICK_US * KA;
  cB += (uint32_t)TICK_US * KB;
  cC += (uint32_t)TICK_US * KC;
  cR1 += (uint32_t)TICK_US * KR1;
  cR2 += (uint32_t)TICK_US * KR2;
  cRP += (uint32_t)TICK_US * KRP;
  cS1 += (uint32_t)TICK_US * KS1;
  cS2 += (uint32_t)TICK_US * KS2;
  cD1 += (uint32_t)TICK_US * KD1;
  cD2 += (uint32_t)TICK_US * KD2;
  cD3 += (uint32_t)TICK_US * KD3;

  // the gust: wait, rise over 1.1 s, hold 1.5 to 3 s, fall over 4.5 s
  if (phase == 0) {
    if (--tmr <= 0) {
      gStr = gn == 0 ? 1536 : 600 + (int)((esp_random() >> 22) % 800u);
      // every gust finds a new set of weak hooks
      for (int j = 0; j < 2 * N; j++) {
        const uint32_t h = hash2((uint32_t)(j + 5), (uint32_t)(gn + 1));
        strv[j] = (int16_t)(176 + (int)((h >> 8) % 160u));
        ow[j] = (int16_t)(24 + (int)((h >> 18) % 70u));
      }
      gn++;
      phase = 1;
    }
  } else if (phase == 1) {
    env += 29;
    if (env >= 1024) {
      env = 1024;
      phase = 2;
      tmr = gn == 1 ? 70 : 48 + (int)((esp_random() >> 24) % 49u);
    }
  } else if (phase == 2) {
    if (--tmr <= 0) phase = 3;
  } else {
    env -= 7;
    if (env <= 0) {
      env = 0;
      phase = 0;
      tmr = 160 + (int)((esp_random() >> 22) % 240u);
    }
  }
  const int gu = (((env * env) >> 10) * gStr) >> 10;
  const int G = 80 + ((gu * gs) >> 10);
  const int GT = 80 + ((gu * gt) >> 10);

  // the shaft: swings on two slow clocks, a ripple runs down it
  const int osc = (SIN[cR1 >> 22] * 160 + SIN[cR2 >> 22] * 96) >> 14;
  const int raw = (osc * G * 400) >> 16;
  bend = (raw * 256) / (256 + absi(raw));
  rip = (G * 19) >> 8;

  if (eyeQ < eyeT) {
    eyeQ += 10;
    if (eyeQ > eyeT) eyeQ = eyeT;
  } else if (eyeQ > eyeT) {
    eyeQ -= 10;
    if (eyeQ < eyeT) eyeQ = eyeT;
  }

  // wind on every barb, then the hooks
  for (int s = 0; s < 2; s++) {
    const int o = s * N;
    const uint32_t so = s ? 1u : 0u;
    for (int i = 0; i < N; i++) {
      const int a = SIN[((cA - (uint32_t)i * S1 + so * 0x5bd1e995u) >> 22) & 1023u];
      const int b = SIN[((cB + (uint32_t)i * S2 + so * 0x27d4eb2fu) >> 22) & 1023u];
      const int c = SIN[((cC - (uint32_t)i * S3 + so * 0x7f4a7c15u) >> 22) & 1023u];
      F[o + i] = (int16_t)((a * 120 + b * 80 + c * 56) >> 14);
    }
    for (int i = 0; i < N; i++) {
      wd[o + i] = (int16_t)clampi((F[o + i] * G * 41) >> 16, -56, 56);
      if (i == N - 1) continue;
      const int dF = absi(F[o + i + 1] - F[o + i]);
      const int tg = (((dF * GT) >> 8) * TOPW[i]) >> 8;
      int th = (theta * strv[o + i]) >> 8;
      if (i >= 3 && hk[o + i - 3] < 400) th = (th * 190) >> 8;  // the tear runs on down the vane
      if (tg > th) {
        // a new tear needs two sound hooks either side, so the vane parts into sheets of three barbs or more
        const int md = 2 + (strv[o + i] & 1);
        bool freeHook = hk[o + i] < 1024;
        if (!freeHook) {
          freeHook = true;
          for (int d = 1; d <= md; d++)
            if ((i - d >= 0 && hk[o + i - d] < 900) || (i + d < N - 1 && hk[o + i + d] < 900)) freeHook = false;
        }
        if (freeHook) {
          const int v = hk[o + i] - 96;
          hk[o + i] = (int16_t)(v < 0 ? 0 : v);
        }
      } else if (tg * 5 < th * 3) {
        // the hooks below catch first, so the vane zips shut from the bottom up
        bool below = true;
        for (int d = 1; d <= 3; d++)
          if (i + d < N - 1 && hk[o + i + d] < 900) below = false;
        if (below) {
          const int v = hk[o + i] + zip;
          hk[o + i] = (int16_t)(v > 1024 ? 1024 : v);
        }
      }
      om[o + i] = (int16_t)(om[o + i] + ((((ow[o + i] * (102 + (tg < 153 ? tg : 153))) >> 8) - om[o + i]) >> 2));
    }
  }
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &gust, 1.0f, 4.0f, 3.0f / 48.0f);
  PFParams::apply(input, 1, &hooks, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &eyes, 1.0f, 3.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &curl, -1.0f, 1.0f, 2.0f / 48.0f);
  const int g = clampi(PFMath::ifloor(gust * 256.0f + 0.5f), 256, 1024);
  const int hq = clampi(PFMath::ifloor(hooks * 256.0f + 0.5f), 0, 1024);
  const int ey = clampi(PFMath::ifloor(eyes + 0.5f), 1, 3);
  const int cq = clampi(PFMath::ifloor(curl * 256.0f + 0.5f), -256, 256);
  gs = (g * 205) >> 8;
  gt = 205 + (((g - 256) * 205) / 768);
  theta = 20 + ((hq * 40) >> 8);
  zip = 6 + ((hq * 30) >> 8);
  curlq = (cq * 320) >> 8;
  mq0 = 160 + ((cq * 77) >> 8);
  eyeT = ey * 256;

  if (!ready) {
    if (pre == 0) {
      eyeQ = eyeT;
      phase = 0;
      tmr = 20;
    }
    for (int n = 0; n < PRE_CHUNK && pre < PRE_TICKS; n++, pre++) tick();
    if (pre >= PRE_TICKS) ready = true;
    return;
  }
  const int us = (int)(dt * 1000000.0f + 0.5f);
  acc += us;
  int steps = 0;
  while (acc >= TICK_US && steps < 8) {
    acc -= TICK_US;
    tick();
    steps++;
  }
  if (acc >= TICK_US) acc = 0;
}

// ---- the frame -------------------------------------------------------------------

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!ready || !fb) {
    PFCanvas::present();
    return;
  }
  uint8_t* const fb0 = fb + PADR * W * 3;
  for (int p = 0; p < W * H; p++) {
    fb0[p * 3] = 3;
    fb0[p * 3 + 1] = 5;
    fb0[p * 3 + 2] = 13;
  }
  // the shaft, Q4 x for each row from -48 to 175
  const int clk = (int)(cRP >> 22);
  const int bowDrift = (SIN[cD2 >> 22] * 96) >> 14;
  for (int r = 0; r < XR_N; r++) {
    const int y = r - XR_PAD;
    int v = 512 + ((SIN[((y + 40) * 5) & 1023] * 40) >> 14);
    const int u = y - 64;
    const int bow = (u * u < 6400 ? 256 - ((u * u * 41) >> 10) : 0) - 200;
    v += ((curlq + bowDrift) * bow) >> 8;
    const int cy = y < 0 ? 0 : (y > 160 ? 160 : y);
    v += (bend * ((cy * cy) >> 6)) >> 8;
    v += (SIN[((y * 8) - clk) & 1023] * rip) >> 14;
    XR[r] = v;
  }
  // the eyes
  const int E = eyeQ;
  const int rx = 320 - (((E - 256) * 96) >> 9), ry = 416 - (((E - 256) * 144) >> 9);
  const int t1 = clampi(E - 256, 0, 256), t2 = clampi(E - 512, 0, 256);
  const int pk[3] = {256, (t1 * t1 * (768 - 2 * t1)) >> 16, (t2 * t2 * (768 - 2 * t2)) >> 16};
  const int cyk[3] = {E <= 512 ? 1024 - (((E - 256) * 336) >> 8) : 688 - (((E - 512) * 304) >> 8), E <= 512 ? 1024 + (((E - 256) * 416) >> 8) : 1440 - (((E - 512) * 416) >> 8), 1696};
  const int eyeDrift = (SIN[cD3 >> 22] * 96) >> 14;
  int eia[3] = {0, 0, 0}, eib[3] = {0, 0, 0}, ecy[3] = {0, 0, 0};
  const int eyeXr = (rx >> 4) + 4;
  int neye = 0, eyeLo = 999, eyeHi = -999;
  for (int k = 0; k < 3; k++) {
    const int a = (rx * pk[k]) >> 8, b = (ry * pk[k]) >> 8;
    if (a >= 64 && b >= 64) {
      eia[neye] = (1 << 30) / (a * a);
      eib[neye] = (1 << 30) / (b * b);
      ecy[neye] = (cyk[k] + eyeDrift + 8) >> 4;
      if (ecy[neye] - (b >> 4) - 4 < eyeLo) eyeLo = ecy[neye] - (b >> 4) - 4;
      if (ecy[neye] + (b >> 4) + 4 > eyeHi) eyeHi = ecy[neye] + (b >> 4) + 4;
      neye++;
    }
  }

  const int breath = (SIN[cS2 >> 22] * 9) >> 14;
  const int drift = (SIN[(cS2 + 0x40000000u) >> 22] * 24) >> 14;
  static int w[N], Fd[N], Bd[N], Dp[N], Y0[N], XRT[N], APEX[N], SL[N], SB[N], UB[N];
  const int mq = mq0 + ((SIN[cD1 >> 22] * 14) >> 14);
  const int sh1 = (int)(cS1 >> 22);
  for (int s = 0; s < 2; s++) {
    const int sgn = s ? -1 : 1, o = s * N;
    int lo = N, hi = -1;
    for (int i = 0; i < N; i++) {
      const int y0 = Y0OFF + i * PITCH + (s ? STAG : 0);
      Y0[i] = y0;
      const int ri = clampi(((y0 + 8) >> 4) + XR_PAD, 0, XR_N - 1);
      XRT[i] = XR[ri];
      const int tilt = (XR[ri + 2 < XR_N - 1 ? ri + 2 : XR_N - 1] - XR[ri - 2 > 0 ? ri - 2 : 0]) << 2;
      APEX[i] = hk[o + i] >= 1024 ? 4096 : (hk[o + i] * LENB[o + i] * 16) >> 10;
      if (i < N - 1 && hk[o + i] < 1024) {
        if (i < lo) lo = i;
        hi = i;
      }
      Dp[i] = 0;
      w[i] = 0;
      Fd[i] = 0;
      Bd[i] = 0;
      const int shim = ((SIN[(cS1 + (uint32_t)i * 190000000u + (uint32_t)s * 0x3c6ef372u) >> 22] * 22) >> 14) + ((SIN[(cS2 - (uint32_t)i * 90000000u) >> 22] * 14) >> 14);
      SL[i] = mq + wd[o + i];
      SB[i] = wd[o + i] + ((sgn * tilt) >> 2);
      UB[i] = (((mq - 160) * 180) >> 8) + UJ[o + i] + shim + drift;
    }
    // the gap pass runs only from six barbs above the first torn hook to six below the last: the push is gone by then
    if (hi >= 0) {
      lo = lo > 6 ? lo - 6 : 0;
      hi = hi + 7 < N - 1 ? hi + 7 : N - 1;
    }
    for (int k = 0; k <= KMAX; k++) {
      const int kq = k << 4;
      // the gaps the torn hooks open: each pushes the barbs either side of it apart, the push dying away by a third a barb
      if (hi >= 0) {
        for (int j = lo; j < hi; j++) {
          const int ww = kq - APEX[j];
          if (ww > 0) {
            const int v = (om[o + j] * ww) >> 8;
            w[j] = v < 72 ? v : 72;
          } else {
            w[j] = 0;
          }
        }
        Fd[lo] = 0;
        for (int i = lo + 1; i <= hi; i++) Fd[i] = ((Fd[i - 1] * 100) >> 8) + ((w[i - 1] * 128) >> 8);
        Bd[hi] = 0;
        for (int i = hi - 1; i >= lo; i--) Bd[i] = ((Bd[i + 1] * 100) >> 8) + ((w[i] * 128) >> 8);
      }
      for (int i = 0; i < N; i++) {
        const int D = Fd[i] - Bd[i];
        const int dd = D - Dp[i];
        Dp[i] = D;
        const int len = LENB[o + i];
        if (k > len + 1) continue;
        const int x = (XRT[i] + sgn * kq + (s ? -8 : 8)) >> 4;
        if (x < 0 || x >= W) continue;
        int yc = Y0[i] + ((SL[i] * k) >> 4) + D;
        const int t = k - (len - 8);
        if (t > 0) yc += (TCV[o + i] * t * t) >> 4;
        if (yc < -48 || yc > H * 16 + 40) continue;
        const int yr = clampi(yc >> 4, 0, H - 1);
        // how deep in an eye this barb is: the ellipse metric, through the square-root table
        int ev = 255;
        if (yr >= eyeLo && yr <= eyeHi) {
          const int dx = clampi(x - ((XR[yr + XR_PAD] + 8) >> 4), -47, 47);
          if (dx >= -eyeXr && dx <= eyeXr) {
            int rr = 511;
            for (int e = 0; e < neye; e++) {
              const int dy = clampi(yr - ecy[e], -47, 47);
              const int q = (dx * dx * eia[e] + dy * dy * eib[e]) >> 14;
              if (q < rr) rr = q;
            }
            ev = RHOS[rr > 511 ? 511 : rr];
          }
        }
        const int sig = SB[i] + (dd << 4);
        const int u = clampi(UBASE[k] + ((sig * 200) >> 8) + UB[i], 0, 255);
        int cr = VANE[u * 3], cg = VANE[u * 3 + 1], cb = VANE[u * 3 + 2];
        int b = 255;
        if (ev < 232) {
          const int ee = clampi(ev + ((sig * 40) >> 8) + breath, 0, 255);
          b = ev < 214 ? 0 : clampi((ev - 214) * 14, 0, 255);
          const int er = EYE[ee * 3], eg = EYE[ee * 3 + 1], eb = EYE[ee * 3 + 2];
          cr = er + (((cr - er) * b) >> 8);
          cg = eg + (((cg - eg) * b) >> 8);
          cb = eb + (((cb - eb) * b) >> 8);
        }
        const int fade = clampi((len + 2 - k) * 28, 0, 255);
        int lum = (((LUMK[k] * fade) >> 8) * LUMJ[o + i]) >> 8;
        lum = (lum * (216 + ((SIN[((sig * 5) + sh1 + (i << 5)) & 1023] * 39) >> 14))) >> 8;
        if (ev > 212 && ev < 244) {
          const int dip = 16 - absi(ev - 228);
          lum = (lum * (255 - (dip > 0 ? dip : 0) * 12)) >> 8;
        }
        cr = (cr * lum) >> 8;
        cg = (cg * lum) >> 8;
        cb = (cb * lum) >> 8;
        uint8_t* const col = fb0 + x * 3;
        if (b == 255) {
          // a plain line reaches four rows
          const int rb = (yc - 8) >> 4, f4 = ((yc - 8) & 15) * 4;
          for (int j = 0; j < 4; j++) {
            const int wv = PV4[f4 + j];
            uint8_t* px = col + (rb - 1 + j) * W * 3;
            const int pr = (cr * wv) >> 8, pg = (cg * wv) >> 8, pb = (cb * wv) >> 8;
            px[0] = (uint8_t)(pr > px[0] ? pr : px[0]);
            px[1] = (uint8_t)(pg > px[1] ? pg : px[1]);
            px[2] = (uint8_t)(pb > px[2] ? pb : px[2]);
          }
        } else {
          // inside an eye the line is softer and reaches six
          const int rb = ((yc - 8) >> 4) - 2;
          for (int j = 0; j < 6; j++) {
            int dl = (rb + j) * 16 + 8 - yc;
            if (dl < 0) dl = -dl;
            const int wv = b == 0 ? PROFE[dl] : (PROFV[dl] * b + PROFE[dl] * (255 - b)) >> 8;
            uint8_t* px = col + (rb + j) * W * 3;
            const int pr = (cr * wv) >> 8, pg = (cg * wv) >> 8, pb = (cb * wv) >> 8;
            px[0] = (uint8_t)(pr > px[0] ? pr : px[0]);
            px[1] = (uint8_t)(pg > px[1] ? pg : px[1]);
            px[2] = (uint8_t)(pb > px[2] ? pb : px[2]);
          }
        }
      }
    }
  }
  // the shaft itself, pale bronze
  for (int y = 0; y < H; y++) {
    const int xc = XR[y + XR_PAD];
    for (int x = (xc >> 4) - 2; x <= (xc >> 4) + 2; x++) {
      if (x < 0 || x >= W) continue;
      int dl = x * 16 + 8 - xc;
      if (dl < 0) dl = -dl;
      if (dl > 47) continue;
      const int wv = PROFR[dl];
      uint8_t* px = fb0 + (y * W + x) * 3;
      px[0] = (uint8_t)(px[0] + (((150 - px[0]) * wv) >> 8));
      px[1] = (uint8_t)(px[1] + (((126 - px[1]) * wv) >> 8));
      px[2] = (uint8_t)(px[2] + (((92 - px[2]) * wv) >> 8));
    }
  }
  for (int y = 0; y < FRAME_H; y++)
    for (int x = 0; x < FRAME_W; x++) {
      const uint8_t* px = fb0 + (y * W + x) * 3;
      PFCanvas::setPixel(x, y, px[0], px[1], px[2]);
    }
  PFCanvas::present();
}
}  // namespace BarbSplit
