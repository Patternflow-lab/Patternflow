// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Frahm Reeds
// Author:  patternflow-lab
// Lineage: the vibrating-reed frequency meter (Hermann Frahm, 1900s, year from memory); the driven damped oscillators and the drawing original, pattern round 347
// Twin:    incoming/pattern-study/patterns/frahm-reeds.js (the JavaScript is the source of truth)
//
// The device's copy of Frahm Reeds, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. The model is 42 reeds and up to 4 currents, stepped 60 times a second
// from the microsecond clock. For each reed and current a tick is two table
// reads and two multiplies, then two multiplies and a few shifts move the
// reed's envelope: about 170 of those, plus a few dozen sine reads for the
// currents' clocks. The first four updates run 180 ticks each (720 in all, 12 s) so the comb
// opens already swinging, and a knob that retunes the comb runs 180 more with the
// pitches held. Drawing is one pass over the 42 reeds, 64 columns each: a
// column outside a streak is a table read of the ground, a column inside is
// about seven multiplies and a read of the heat ramp, and the rows between
// reeds are the ground. No libm call runs after setup() (the one sine table is
// built there), nothing is allocated after it, and the statics come to about
// 6 KB. Every random number is one esp_random() draw, in the order the
// JavaScript draws Math.random(): the 24 clock phases, the 4 current phases,
// the 2 breathing clocks, the 42 reed phases.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace FrahmReeds {
const char* NAME = "Frahm Reeds";
const char* const KNOB_LABELS[4] = {"Sources", "Ringing", "Spread", "Throw"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int NR = 42;
constexpr int PITCH = 3;
constexpr int Y0 = 1;
constexpr int32_t TICK_US = 16666;
constexpr int PRE_TICKS = 720;
constexpr int PRE_CHUNK = 180;
constexpr int SETTLE_TICKS = 180;
constexpr int32_t KW = 7566;  // phase a tick (2^32 to the turn) for each 1/256 of a reed step of pitch
constexpr int CSAT = 3072;

// knobs, opening where the Lab opens them
float sources = 1.0f;
float ringing = 2.0f;
float spread = 0.0f;
float thr = 0.06f;

int16_t SIN[1024];  // Q14, 1024 steps a turn
static const uint32_t INC[24] = {
  4740582u, 11362347u, 21691754u, 4804214u, 2721779u, 1929455u,
  5549053u, 9673350u, 18354561u, 4137733u, 2243975u, 1638050u,
  4044225u, 13015052u, 24683720u, 5636440u, 3125886u, 2149633u,
  5005789u, 10683998u, 20452225u, 4446136u, 2410195u, 1494421u,
};
// the breath of the damping (41 s) and of the throw (54 s), clock steps a tick
static const uint32_t GINC[2] = {1733239u, 1328067u};
static const int32_t GN[5] = {0, 256, 205, 176, 160};
int32_t GAM[65];
int32_t TUNE_E[NR], TUNE_G[NR], TUNE_C[NR];
uint8_t RAMP[256 * 3];
int32_t DX[FRAME_W];
uint8_t BR[FRAME_W], BG[FRAME_W], BB[FRAME_W];  // the ground of each column

constexpr int GR = 2, GG = 9, GB = 11;
static const int CU[3] = {74, 38, 14};
static const int MK[3] = {0, 214, 196};

bool ready = false;
int pre = 0;
int32_t acc = 0;
int n = 0, sq = -1, rq = -1;
int32_t g = 0, th = 3000;
int32_t tun[NR];
uint32_t dp[NR], pr[NR];
int32_t re[NR], im[NR];
uint32_t cl[24];
uint32_t tph[4];
uint32_t gc[2];
int32_t gm = 256, tm = 256;  // the breath of the damping and of the throw
int32_t fd[4], cen[4], sg[4], se[4];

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

void setup() {
  for (int i = 0; i < 1024; i++)
    SIN[i] = (int16_t)PFMath::ifloor(sinf((float)i * (TWO_PI / 1024.0f)) * 16384.0f + 0.5f);
  // damping a tick in Q16, 1.70 a second down to 0.22 in 64 steps
  GAM[0] = 1857;
  for (int i = 0; i < 64; i++) GAM[i + 1] = (GAM[i] * 63520) >> 16;
  // the three ways to tune the comb, in 1/256 of a reed step: even, geometric, grouped in sixes
  {
    int32_t c[NR];
    int32_t sp = 1024, cum = 0;
    for (int k = 0; k < NR; k++) {
      c[k] = cum;
      cum += sp;
      sp = (sp * 69736) >> 16;
    }
    for (int k = 0; k < NR; k++) {
      TUNE_E[k] = k * 256;
      TUNE_G[k] = (int32_t)(((int64_t)c[k] * ((NR - 1) * 256)) / c[NR - 1]);
      const int gr = k / 6, i = k % 6;
      const int jit = ((((int)(((uint32_t)(k + 1) * 0x9e3779b1u) >> 24)) - 128) * 77) >> 8;
      TUNE_C[k] = 6 * gr * 256 + 640 + (2 * i - 5) * 38 + jit;
    }
  }
  // colour ramp, a streak's heat 0..255: dark brass, amber, gold, pale gold, ivory
  {
    static const int S[5][4] = {{0, 60, 30, 6}, {80, 190, 100, 14}, {150, 240, 160, 40}, {210, 255, 214, 120}, {255, 255, 248, 226}};
    for (int i = 0; i < 256; i++) {
      int s = 0;
      while (s < 3 && i > S[s + 1][0]) s++;
      const int* a = S[s];
      const int* b = S[s + 1];
      for (int c = 0; c < 3; c++) RAMP[i * 3 + c] = (uint8_t)(a[c + 1] + (((b[c + 1] - a[c + 1]) * (i - a[0])) / (b[0] - a[0])));
    }
  }
  // each column's distance from the middle in 1/256 LED, and the ground there: ink teal, a little lighter toward the middle
  for (int x = 0; x < FRAME_W; x++) {
    const int a = 2 * x - 63 < 0 ? 63 - 2 * x : 2 * x - 63;
    DX[x] = a * 128;
    const int w = (((63 - a) * (63 - a)) << 8) / 3969;
    BR[x] = (uint8_t)GR;
    BG[x] = (uint8_t)(GG + ((16 * w) >> 8));
    BB[x] = (uint8_t)(GB + ((18 * w) >> 8));
  }

  ready = false;
  pre = 0;
  acc = 0;
  n = 0;
  sq = -1;
  rq = -1;
  g = GAM[32];
  th = 3000;
  for (int i = 0; i < 24; i++) cl[i] = esp_random();
  for (int i = 0; i < 4; i++) tph[i] = esp_random();
  for (int i = 0; i < 2; i++) gc[i] = esp_random();
  gm = tm = 256;
  for (int k = 0; k < NR; k++) {
    pr[k] = esp_random();
    re[k] = 0;
    im[k] = 0;
  }
  for (int j = 0; j < 4; j++) fd[j] = cen[j] = sg[j] = se[j] = 0;
}

static void retune(int s) {
  const int a = s * 32 < 1024 ? s * 32 : 1024;
  const int b = s * 32 - 1024 > 0 ? s * 32 - 1024 : 0;
  for (int k = 0; k < NR; k++) {
    int32_t t = TUNE_E[k] + (((TUNE_G[k] - TUNE_E[k]) * a) >> 10);
    t += ((TUNE_C[k] - t) * b) >> 10;
    tun[k] = t;
    dp[k] = (uint32_t)(t * KW);
  }
}

// one step of the model; held keeps the drive where it is
static void tick(bool held) {
  if (!held) {
    gc[0] += GINC[0];
    gc[1] += GINC[1];
    gm = 256 + ((SIN[gc[0] >> 22] * 56) >> 14);
    tm = 256 + ((SIN[gc[1] >> 22] * 80) >> 14);
  }
  const int32_t gd = (g * gm) >> 8;
  for (int j = 0; j < 4; j++) {
    const int o = j * 6;
    if (!held) {
      const int u1 = (SIN[cl[o + 3] >> 22] + 16384) >> 7;
      const int u2 = (SIN[cl[o + 4] >> 22] + 16384) >> 7;
      const uint32_t rate = (uint32_t)(14 + ((u1 * u2 * 140) >> 16));
      cl[o] += (INC[o] * rate) >> 6;
      cl[o + 1] += (INC[o + 1] * rate) >> 6;
      cl[o + 2] += (INC[o + 2] * rate) >> 6;
      cl[o + 3] += INC[o + 3];
      cl[o + 4] += INC[o + 4];
      cl[o + 5] += INC[o + 5];
    }
    const int P = (SIN[cl[o] >> 22] * 1500 + SIN[cl[o + 1] >> 22] * 400 + SIN[cl[o + 2] >> 22] * 148) >> 11;
    int f = cen[j] + ((((th * tm) >> 8) * P) >> 14);
    // the pitch bounces off a point three reeds past either end of the comb
    if (f < -768) f = -1536 - f;
    else if (f > 11264) f = 22528 - f;
    fd[j] = f;
    sg[j] = 150 + ((((SIN[cl[o + 5] >> 22] + 16384) >> 7) * 106) >> 8);
    se[j] = (sg[j] * GN[n]) >> 8;
    tph[j] += (uint32_t)(fd[j] * KW);
  }
  for (int k = 0; k < NR; k++) {
    pr[k] += dp[k];
    const uint32_t pk = pr[k];
    int sx = 0, sy = 0;
    for (int j = 0; j < n; j++) {
      const int idx = (int)((tph[j] - pk) >> 22);
      sx += (SIN[(idx + 256) & 1023] * se[j]) >> 8;
      sy += (SIN[idx] * se[j]) >> 8;
    }
    const int dr = (sx << 2) - re[k], di = (sy << 2) - im[k];
    re[k] += dr >= 0 ? (dr * gd + 32768) >> 16 : -((-dr * gd + 32768) >> 16);
    im[k] += di >= 0 ? (di * gd + 32768) >> 16 : -((-di * gd + 32768) >> 16);
  }
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &sources, 1.0f, 4.0f, 3.0f / 48.0f);
  PFParams::apply(input, 1, &ringing, 0.0f, 3.0f, 3.0f / 48.0f);
  PFParams::apply(input, 2, &spread, 0.0f, 1.0f, 1.0f / 48.0f);
  PFParams::apply(input, 3, &thr, -1.0f, 1.0f, 2.0f / 48.0f);
  const int nn = clampi(PFMath::ifloor(sources + 0.5f), 1, 4);
  const int rr = clampi(PFMath::ifloor((ringing * 64.0f) / 3.0f + 0.5f), 0, 64);
  const int ss = clampi(PFMath::ifloor(spread * 64.0f + 0.5f), 0, 64);
  const int tq = clampi(PFMath::ifloor((thr + 1.0f) * 128.0f + 0.5f), 0, 256);
  th = 384 + ((6144 * tq) >> 8);
  const bool changed = nn != n || rr != rq || ss != sq;
  if (rr != rq) {
    rq = rr;
    g = GAM[rr];
  }
  if (ss != sq) {
    sq = ss;
    retune(ss);
  }
  if (nn != n || changed) {
    n = nn;
    // each source wanders about the middle of its own share of the comb, read off the comb as tuned
    for (int j = 0; j < nn; j++) {
      const int pos = (41 * 256 * (2 * j + 1)) / (2 * nn);
      const int k = pos >> 8;
      cen[j] = tun[k] + (((tun[k + 1] - tun[k]) * (pos & 255)) >> 8);
    }
  }
  if (!ready) {
    for (int t = 0; t < PRE_CHUNK; t++) tick(false);
    pre += PRE_CHUNK;
    if (pre >= PRE_TICKS) ready = true;
    return;
  }
  if (changed)
    for (int t = 0; t < SETTLE_TICKS; t++) tick(true);
  acc += (int32_t)(dt * 1000000.0f + 0.5f);
  int steps = 0;
  while (acc >= TICK_US && steps < 8) {
    acc -= TICK_US;
    tick(false);
    steps++;
  }
  if (acc >= TICK_US) acc = 0;
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!ready) {
    PFCanvas::present();
    return;
  }
  for (int y = 0; y < Y0; y++)
    for (int x = 0; x < FRAME_W; x++) PFCanvas::setPixel(x, y, BR[x], BG[x], BB[x]);
  for (int y = Y0 + PITCH * NR; y < FRAME_H; y++)
    for (int x = 0; x < FRAME_W; x++) PFCanvas::setPixel(x, y, BR[x], BG[x], BB[x]);
  for (int k = 0; k < NR; k++) {
    const int a = re[k] >> 4, b = im[k] >> 4;
    const int A = isqrt(a * a + b * b);  // Q12
    const int sat = (A * (4096 + CSAT)) / (A + CSAT);
    const int s15 = (sat * isqrt(sat << 12)) >> 12;
    int L = 256 + ((7296 * s15) >> 12);
    if (L > 8064) L = 8064;
    const int inv = 16777216 / L;
    const int h = A > 2730 ? 255 : (A * 3 * 255) >> 13;
    const int y = Y0 + PITCH * k;
    for (int x = 0; x < FRAME_W; x++) {
      int r = BR[x], gg = BG[x], bl = BB[x];
      if (x < 2) {
        r = CU[0];
        gg = CU[1];
        bl = CU[2];
      } else {
        const int d = DX[x];
        int cov = L + 128 - d;
        if (cov > 0) {
          if (cov > 256) cov = 256;
          int rho = (d * inv) >> 16;
          if (rho > 255) rho = 255;
          const int hc = (h * (255 - ((rho * rho) >> 8))) >> 8;
          const int T = 110 + ((145 * hc) >> 8);
          r += ((RAMP[T * 3] - r) * cov) >> 8;
          gg += ((RAMP[T * 3 + 1] - gg) * cov) >> 8;
          bl += ((RAMP[T * 3 + 2] - bl) * cov) >> 8;
        }
      }
      PFCanvas::setPixel(x, y, r, gg, bl);
      PFCanvas::setPixel(x, y + 1, r, gg, bl);
      if (x < 2) PFCanvas::setPixel(x, y + 2, CU[0], CU[1], CU[2]);
      else PFCanvas::setPixel(x, y + 2, BR[x], BG[x], BB[x]);
    }
  }
  // where each current's pitch stands on the comb: a teal tick at the right edge, at the place between the reeds it falls
  for (int j = 0; j < n; j++) {
    const int f = fd[j];
    int kf;
    if (f <= tun[0]) {
      kf = 0;
    } else if (f >= tun[NR - 1]) {
      kf = (NR - 1) * 16;
    } else {
      int k = 0;
      while (tun[k + 1] <= f) k++;
      kf = k * 16 + (((f - tun[k]) * 16) / (tun[k + 1] - tun[k]));
    }
    const int yc = Y0 + ((3 * kf) >> 4);
    const int s = sg[j];
    const int r = (MK[0] * s) >> 8, gg = (MK[1] * s) >> 8, bl = (MK[2] * s) >> 8;
    for (int x = 60; x < FRAME_W; x++) {
      PFCanvas::setPixel(x, yc, r, gg, bl);
      PFCanvas::setPixel(x, yc + 1, r, gg, bl);
    }
  }
  PFCanvas::present();
}
}  // namespace FrahmReeds
