// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Refsdal
// Author:  patternflow-lab
// Lineage: Strong gravitational lensing by a cluster (Einstein, 1936, and Zwicky, 1937, years from memory): a softened isothermal halo with an outer shear and up to five small halos for the member galaxies, and every LED asks where on the sky behind it its light started (inverse ray shooting) and reads a field of galaxies there; a lensed supernova whose images flash at different times (Sjur Refsdal, 1964, year from memory); original, pattern round 378
// Twin:    incoming/pattern-study/patterns/refsdal.js (the JavaScript is the source of truth)
//
// The device's copy of Refsdal, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. setup() paints 576 galaxies into a 256 by 256 sky and builds the
// small tables, with libm, once. After that no libm call runs and nothing is
// allocated. The sky is packed four neighbouring texels to a 32-bit word, so
// the bilinear read is one load. Seven buffers come from PFMem, 440 KB in
// all: the sky and its colour plane, the packed sky, two planes of lens
// offsets, a glow plane and a fade plane. The statics come to about 13 KB.
// Where each LED's light started is worked out for an eighth of the rows a
// frame, round robin, and for all of them in the frame a Mass, Shear or
// Clumps knob moves; the other seven eighths reuse the offsets they had.
// A lens row is one table read for the big halo's pull (two multiplies), two
// for the shear, and a distance test against each small halo (a reciprocal
// table read and two multiplies only for the few within 16 LEDs). The glow of
// the cluster's centre and its member galaxies is a separate pass over the
// few LEDs they reach. An LED that comes out darker than 8 of 255 is skipped.
// The flash of a star in the sky costs a range test per LED and the rest only
// inside its 8 LEDs. The clocks are 32-bit integers that wrap by themselves.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace Refsdal {
const char* NAME = "Refsdal";
const char* const KNOB_LABELS[4] = {"Mass", "Shear", "Clumps", "Tint"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int NG = 576;
constexpr int NC = 5;
constexpr int RC2 = 1240;  // the core of the big halo squared, Q8 LEDs (2.2 LEDs)
constexpr int RCS2 = 502;  // the core of a small halo squared, Q8 (1.4 LEDs)
constexpr int R2 = 64000;  // the reach of a small halo squared, Q8 (15.8 LEDs)
constexpr int FGN = 1152;
constexpr int FMN = 480;
constexpr int SNN = 512;
constexpr int SNR = 128;  // how far from a star's place in the sky its flash reaches, Q4

// knobs, opening where the Lab opens them
float massK = 0.0f;
float shearK = 2.0f;
float clumpsK = 0.0f;
float tintK = 0.06f;

int16_t SIN[1024];   // Q14, 1024 steps a turn
uint16_t T1[1024];   // 65536 over the square root of the squared distance, near
uint16_t T2[704];    // the same, far
uint16_t RREC[1024]; // 2^22 over a squared distance plus a core
int32_t AXR[FRAME_W];  // one row's pull from the small halos
int32_t AYR[FRAME_W];
uint8_t FGT[FGN];    // the warm glow of the cluster's central galaxy by squared distance
uint8_t FGM[FMN];    // the glow of a member galaxy
uint8_t CFT[FGN];    // how much of the sky shows through at the very middle
uint8_t SNB[SNN];    // a flash in the sky by squared distance
uint8_t LC[256];     // the flash over time, 64 ms steps
int32_t HBASE[16];
int32_t SBASE[16];
int32_t PALR[16];
int32_t PALG[16];
int32_t PALB[16];
static const int MIX[19] = {0, 0, 0, 1, 1, 2, 2, 3, 3, 15, 15, 0, 1, 2, 4, 5, 6, 7, 8};
static const int HDEG[16] = {222, 232, 214, 240, 190, 180, 44, 36, 322, 306, 22, 264, 218, 205, 48, 232};
static const int SSAT[16] = {190, 160, 170, 200, 190, 150, 170, 190, 150, 170, 200, 150, 90, 80, 90, 120};

int32_t CPX[NC];
int32_t CPY[NC];
int32_t CMS[NC];  // how hard each small halo pulls, Q4 LED squared
int32_t CGN[NC];  // how bright its galaxy glows
static const int HX[NC] = {-92, 118, 40, -134, 70};
static const int HY[NC] = {-120, 70, 200, 150, -210};
static const int AX[NC] = {70, 90, 60, 80, 110};
static const int AY[NC] = {96, 66, 100, 72, 80};
static const uint32_t FA[NC] = {1400u, 1030u, 760u, 1200u, 910u};
static const uint32_t FB[NC] = {830u, 1310u, 1090u, 690u, 1240u};
static const int MH[NC] = {360, 400, 310, 340, 290};

static uint8_t* SI = nullptr;  // the sky behind the cluster, a torus 256 texels across: light
static uint8_t* SC = nullptr;  // and which of the sixteen colours
static uint32_t* SQ = nullptr; // the sky again, each texel with its right, lower and lower-right neighbours' light in one word
static int16_t* LBX = nullptr;   // where each LED's light started on the sky, Q4, before the sky's drift
static int16_t* LBY = nullptr;
static uint16_t* FGB = nullptr;  // the warm glow of the cluster's galaxies, by LED
static uint8_t* CFB = nullptr;   // how much of the sky shows through, by LED

static uint32_t rs = 1u;
static uint32_t rnd() {
  rs ^= rs << 13;
  rs ^= rs >> 17;
  rs ^= rs << 5;
  return rs;
}

// state
bool built = false;
uint32_t tms = 0u, tr = 0u;
int ox = 1600, oy = 800, axr = 0, ayr = 0;
int cx = 512, cy = 1024, thE = 272, gam = 820, cs = 128, hue = 15;
int g1 = 0, g2 = 0, na = 0, bgn = 180;
int ev = 0, evc = 0, snx = 0, sny = 0, exv = 0, eyv = 0;
uint32_t evt = 0u;
int vxs = 0, vys = 0, palHue = -1;
int fc = 0, lensAll = 1, lt = -1, lg = -1, lcs = -1;

static int CR = 0, CG = 0, CB = 0;
static void hsvTo(int h, int s, int v) {
  const int sec = (h >> 8) % 6;
  const int f = h & 255;
  const int p = (v * (255 - s)) >> 8;
  const int q = (v * (255 - ((s * f) >> 8))) >> 8;
  const int t = (v * (255 - ((s * (255 - f)) >> 8))) >> 8;
  if (sec == 0) { CR = v; CG = t; CB = p; }
  else if (sec == 1) { CR = q; CG = v; CB = p; }
  else if (sec == 2) { CR = p; CG = v; CB = t; }
  else if (sec == 3) { CR = p; CG = q; CB = v; }
  else if (sec == 4) { CR = t; CG = p; CB = v; }
  else { CR = v; CG = p; CB = q; }
}

// one galaxy: an ellipse with a bright core and a soft body, added to the sky
static void paint(float pcx, float pcy, float sa, float sb, float ang, float amp, int ci) {
  const float ca = cosf(ang), sn = sinf(ang);
  const int R = PFMath::ifloor(3.3f * sa) + 1;
  const int x0 = PFMath::ifloor(pcx) - R, y0 = PFMath::ifloor(pcy) - R;
  for (int yy = y0; yy <= y0 + 2 * R; yy++) {
    for (int xx = x0; xx <= x0 + 2 * R; xx++) {
      const float px = (float)xx + 0.5f - pcx, py = (float)yy + 0.5f - pcy;
      const float u = (px * ca + py * sn) / sa, v = (py * ca - px * sn) / sb;
      const float e = u * u + v * v;
      if (e > 10.5f) continue;
      const int val = PFMath::ifloor(amp * (0.58f * expf(-e * 0.5f) + 0.42f * expf(-e * 3.2f)) + 0.5f);
      if (val < 1) continue;
      const int k = (yy & 255) * 256 + (xx & 255);
      const int old = SI[k];
      if (val >= old) SC[k] = (uint8_t)ci;
      const int s = old + val;
      SI[k] = (uint8_t)(s > 255 ? 255 : s);
    }
  }
}

static void build(uint32_t seed) {
  rs = seed | 1u;
  for (int i = 0; i < 8; i++) rnd();
  for (int i = 0; i < 1024; i++) T1[i] = (uint16_t)PFMath::ifloor(65536.0f / sqrtf((float)(64 * i + 32)) + 0.5f);
  for (int i = 0; i < 704; i++) T2[i] = (uint16_t)PFMath::ifloor(65536.0f / sqrtf((float)(2048 * i + 1024)) + 0.5f);
  for (int i = 0; i < 1024; i++) RREC[i] = (uint16_t)(4194304 / (64 * i + 32));
  for (int i = 0; i < FGN; i++) {
    const float r2 = ((float)i + 0.5f) / 8.0f;  // squared LEDs
    const float v = 255.0f * (0.62f * expf(-r2 / (2.0f * 2.0f * 2.0f)) + 0.38f * expf(-r2 / (2.0f * 4.2f * 4.2f)));
    FGT[i] = (uint8_t)PFMath::ifloor(v + 0.5f);
  }
  for (int i = 0; i < FGN; i++) {
    const float r = sqrtf(((float)i + 0.5f) / 8.0f);
    float f = (r - 1.8f) / 3.7f;
    f = f < 0.0f ? 0.0f : f > 1.0f ? 1.0f : f;
    CFT[i] = (uint8_t)PFMath::ifloor(255.0f * f * f * (3.0f - 2.0f * f) + 0.5f);
  }
  for (int i = 0; i < FMN; i++) {
    const float r2 = ((float)i + 0.5f) / 8.0f;
    FGM[i] = (uint8_t)PFMath::ifloor(255.0f * expf(-r2 / (2.0f * 2.3f * 2.3f)) + 0.5f);
  }
  for (int i = 0; i < SNN; i++) {
    const float r2 = (((float)i + 0.5f) * 32.0f) / 256.0f;
    const float v = 255.0f * expf(-r2 / (2.0f * 1.6f * 1.6f)) + 70.0f * expf(-r2 / (2.0f * 3.6f * 3.6f));
    SNB[i] = v > 255.0f ? 255 : (uint8_t)PFMath::ifloor(v + 0.5f);
  }
  for (int i = 0; i < 256; i++) {
    float v;
    if (i < 16) v = 255.0f * sinf(((float)i / 16.0f) * 1.5707963f);
    else if (i < 150) v = 255.0f - (float)(i - 16) * 0.75f;
    else v = 154.5f * powf(0.93f, (float)(i - 150));
    LC[i] = v < 0.0f ? 0 : (uint8_t)PFMath::ifloor(v + 0.5f);
  }
  for (int i = 0; i < 16; i++) {
    HBASE[i] = (HDEG[i] * 1536) / 360;
    SBASE[i] = SSAT[i];
  }
  for (int i = 0; i < 65536; i++) {
    SI[i] = 0;
    SC[i] = 0;
  }
  for (int g = 0; g < NG; g++) {
    // one galaxy to a cell of a 24 by 24 grid, so no patch of the sky is empty or crowded
    const uint32_t gcx = (uint32_t)g % 24u;
    const uint32_t gcy = (uint32_t)g / 24u;
    const float pcx = (float)((gcx * 65536u + (rnd() % 65536u)) / 24u) / 256.0f;
    const float pcy = (float)((gcy * 65536u + (rnd() % 65536u)) / 24u) / 256.0f;
    const uint32_t cls = rnd() % 100u;
    float sa, amp;
    if (cls < 12u) {
      sa = 2.8f + (float)(rnd() % 100u) / 62.0f;
      amp = 190.0f + (float)(rnd() % 66u);
    } else if (cls < 45u) {
      sa = 2.1f + (float)(rnd() % 100u) / 140.0f;
      amp = 150.0f + (float)(rnd() % 80u);
    } else {
      sa = 1.7f + (float)(rnd() % 100u) / 200.0f;
      amp = 105.0f + (float)(rnd() % 80u);
    }
    float sb = sa * (0.38f + (float)(rnd() % 100u) / 160.0f);
    if (sb < 1.4f) sb = 1.4f;
    const float ang = ((float)(rnd() % 1000u) / 1000.0f) * 3.14159265f;
    const int ci = MIX[rnd() % 19u];
    paint(pcx, pcy, sa, sb, ang, amp, ci);
    if (rnd() % 100u < 45u) {
      const int nk = 1 + (int)(rnd() % 2u);
      for (int k = 0; k < nk; k++) {
        const float off = (k == 0 ? 1.0f : -1.0f) * sa * (0.8f + (float)(rnd() % 100u) / 120.0f);
        const float kamp = 210.0f + (float)(rnd() % 45u);
        const int kci = 12 + (int)(rnd() % 3u);
        paint(pcx + off * cosf(ang), pcy + off * sinf(ang), 1.4f, 1.4f, 0.0f, kamp, kci);
      }
    }
  }
}

// the opening: a big blue galaxy behind the core so the first thing to see is a ring that then breaks
static void paintOpening() {
  const float pcx = (float)(512 + 1600 + 24 - 6) / 16.0f;
  const float pcy = (float)(1024 + 800 + 34 + 8) / 16.0f;
  paint(pcx, pcy, 4.0f, 2.7f, 0.9f, 235.0f, 0);
  paint(pcx + 3.4f * cosf(0.9f), pcy + 3.4f * sinf(0.9f), 1.5f, 1.5f, 0.0f, 250.0f, 12);
  paint(pcx - 3.0f * cosf(0.9f), pcy - 3.0f * sinf(0.9f), 1.5f, 1.5f, 0.0f, 235.0f, 13);
}

// the faint tails of the galaxies are cut, and each texel gets its neighbours in the same word
static void pack() {
  for (int k = 0; k < 65536; k++)
    if (SI[k] < 12) SI[k] = 0;
  for (int ty = 0; ty < 256; ty++) {
    const int y1 = ((ty + 1) & 255) * 256;
    for (int tx = 0; tx < 256; tx++) {
      const int x1 = (tx + 1) & 255;
      SQ[ty * 256 + tx] = (uint32_t)SI[ty * 256 + tx] | ((uint32_t)SI[ty * 256 + x1] << 8) | ((uint32_t)SI[y1 + tx] << 16) | ((uint32_t)SI[y1 + x1] << 24);
    }
  }
}

static void setPalette() {
  const int shift = ((hue - 15) * 1536) >> 8;
  for (int i = 0; i < 16; i++) {
    hsvTo((HBASE[i] + shift + 3072) % 1536, SBASE[i], 255);
    PALR[i] = CR;
    PALG[i] = CG;
    PALB[i] = CB;
  }
  palHue = hue;
}

void setup() {
  // Bhaskara's rational sine in integers, so the table matches the browser's bit for bit
  for (int i = 0; i < 512; i++) {
    const int64_t v = (int64_t)i * (512 - i);
    const int q = (int)((v * 262144) / (1310720 - 4 * v));
    SIN[i] = (int16_t)q;
    SIN[i + 512] = (int16_t)(-q);
  }
  if (!SI) SI = (uint8_t*)PFMem::alloc(65536);
  if (!SC) SC = (uint8_t*)PFMem::alloc(65536);
  if (!SQ) SQ = (uint32_t*)PFMem::alloc(65536 * 4);
  if (!LBX) LBX = (int16_t*)PFMem::alloc(FRAME_W * FRAME_H * 2);
  if (!LBY) LBY = (int16_t*)PFMem::alloc(FRAME_W * FRAME_H * 2);
  if (!FGB) FGB = (uint16_t*)PFMem::alloc(FRAME_W * FRAME_H * 2);
  if (!CFB) CFB = (uint8_t*)PFMem::alloc(FRAME_W * FRAME_H);
  if (!SI || !SC || !SQ || !LBX || !LBY || !FGB || !CFB) return;
  build(esp_random());
  paintOpening();
  pack();
  tms = 0u;
  tr = 0u;
  ox = 1600;
  oy = 800;
  axr = 0;
  ayr = 0;
  ev = 0;
  evt = 0u;
  palHue = -1;
  fc = 0;
  lensAll = 1;
  lt = -1;
  lg = -1;
  lcs = -1;
  evc = 9000 + (int)(rnd() % 8000u);
  built = true;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &massK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &shearK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &clumpsK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &tintK, 0.0f, 1.0f, 1.0f / 48.0f);
  if (!built || !SI || !SC || !SQ || !LBX || !LBY || !FGB || !CFB) return;
  thE = 160 + ((PFMath::ifloor((massK + 1.0f) * 128.0f) * 320) >> 8);
  gam = PFMath::ifloor(shearK * 410.0f);
  cs = PFMath::ifloor((clumpsK + 1.0f) * 128.0f);
  // what the small halos hold the big one has less of
  thE -= (thE * cs * 72) >> 16;
  hue = PFMath::ifloor(tintK * 256.0f);
  if (thE != lt || gam != lg || cs != lcs) {
    lensAll = 1;
    lt = thE;
    lg = gam;
    lcs = cs;
  }
  fc = (fc + 1) & 65535;
  const uint32_t us = (uint32_t)(dt * 1000000.0f + 0.5f);
  tr += us;
  const uint32_t ms = tr / 1000u;
  tr -= ms * 1000u;
  tms += ms;
  const uint32_t t = tms;
  if (palHue != hue) setPalette();
  // the sky drifts past, its heading turning once in thirteen minutes
  const int dp = (int)(((t * 87u) >> 16) + 100u) & 1023;
  const int vm = 22 + ((SIN[((t * 41u) >> 16) & 1023u] * 8) >> 14);
  vxs = (SIN[dp] * vm) >> 14;
  vys = (SIN[(dp + 256) & 1023] * vm) >> 14;
  axr += vxs * (int)ms;
  ayr += vys * (int)ms;
  const int sx = axr / 1000;
  const int sy = ayr / 1000;
  axr -= sx * 1000;
  ayr -= sy * 1000;
  ox = (ox + sx) & 4095;
  oy = (oy + sy) & 4095;
  // the core, the shear and the small halos
  cx = 512 + ((SIN[((t * 211u) >> 16) & 1023u] * 26) >> 14) + ((SIN[((t * 487u) >> 16) & 1023u] * 12) >> 14);
  cy = 1024 + ((SIN[((t * 173u) >> 16) & 1023u] * 34) >> 14) + ((SIN[((t * 389u) >> 16) & 1023u] * 14) >> 14);
  const int sp = (int)(((t * 90u) >> 16) & 1023u);
  g1 = (gam * SIN[(sp + 256) & 1023]) >> 14;
  g2 = (gam * SIN[sp]) >> 14;
  int n = 0;
  for (int i = 0; i < NC; i++) {
    int s = cs * 5 - i * 256;
    s = s < 0 ? 0 : s > 256 ? 256 : s;
    if (s == 0) continue;
    const int a1 = (int)(((t * FA[i]) >> 16) & 1023u);
    const int a2 = (int)(((t * FB[i]) >> 16) & 1023u);
    CPX[n] = HX[i] + ((SIN[a1] * AX[i]) >> 14);
    CPY[n] = HY[i] + ((SIN[(a2 + 100 * i) & 1023] * AY[i]) >> 14);
    CMS[n] = (MH[i] * s) >> 8;
    CGN[n] = (190 * s) >> 8;
    n++;
  }
  na = n;
  // a star blows up now and then in a galaxy about to cross behind the core
  if (!ev) {
    evc -= (int)ms;
    if (evc <= 0) {
      const int px = (int)(rnd() % 41u) - 20;
      const int bx0 = -vxs * 6 + ((px * -vys) >> 4);
      const int by0 = -vys * 6 + ((px * vxs) >> 4);
      snx = (ox + cx + bx0) & 4095;
      sny = (oy + cy + by0) & 4095;
      const int ai = (int)(rnd() & 1023u);
      exv = SIN[(ai + 256) & 1023] >> 6;
      eyv = SIN[ai] >> 6;
      evt = tms;
      ev = 1;
    }
  } else if ((tms - evt) > 15500u) {
    ev = 0;
    evc = 14000 + (int)(rnd() % 30000u);
  }
}

// where the light of every LED in one row started on the sky: the big halo, the shear, the small halos
static void lensRow(int y) {
  const int ay0 = y * 16 + 8;
  const int dy = ay0 - cy;
  const int RRECR = 4194304 / (R2 + RCS2);
  for (int x = 0; x < FRAME_W; x++) {
    AXR[x] = 0;
    AYR[x] = 0;
  }
  for (int i = 0; i < na; i++) {
    const int ey = dy - CPY[i];
    const int ey2 = ey * ey;
    if (ey2 >= R2) continue;
    const int pxq = cx + CPX[i];
    int xa = (pxq - 254) >> 4;
    int xb = ((pxq + 254) >> 4) + 1;
    if (xa < 0) xa = 0;
    if (xb > FRAME_W - 1) xb = FRAME_W - 1;
    for (int x = xa; x <= xb; x++) {
      const int ex = x * 16 + 8 - pxq;
      const int ne = ex * ex + ey2;
      if (ne < R2) {
        const int f = (int)RREC[(ne + RCS2) >> 6] - RRECR;
        if (f > 0) {
          AXR[x] += (CMS[i] * ex * f) >> 18;
          AYR[x] += (CMS[i] * ey * f) >> 18;
        }
      }
    }
  }
  int k = y * FRAME_W;
  for (int x = 0; x < FRAME_W; x++, k++) {
    const int ax0 = x * 16 + 8;
    const int dx = ax0 - cx;
    const int nn = dx * dx + dy * dy + RC2;
    const int T = nn < 65536 ? T1[nn >> 6] : T2[nn >> 11];
    int ax = ((dx * T * thE) >> 16) + AXR[x];
    int ay = ((dy * T * thE) >> 16) + AYR[x];
    ax += (g1 * dx + g2 * dy) >> 12;
    ay += (g2 * dx - g1 * dy) >> 12;
    LBX[k] = (int16_t)(ax0 - ax);
    LBY[k] = (int16_t)(ay0 - ay);
  }
}

// the warm glow of the central galaxy and the members, and the hole the glow leaves in the sky behind
static void glow() {
  for (int k = 0; k < FRAME_W * FRAME_H; k++) {
    FGB[k] = 0;
    CFB[k] = 255;
  }
  int ya = (cy - 192) >> 4, yb = ((cy + 192) >> 4) + 1;
  int xa = (cx - 192) >> 4, xb = ((cx + 192) >> 4) + 1;
  if (ya < 0) ya = 0;
  if (yb > FRAME_H - 1) yb = FRAME_H - 1;
  if (xa < 0) xa = 0;
  if (xb > FRAME_W - 1) xb = FRAME_W - 1;
  for (int y = ya; y <= yb; y++) {
    const int dy = y * 16 + 8 - cy;
    for (int x = xa; x <= xb; x++) {
      const int dx = x * 16 + 8 - cx;
      const int ni = (dx * dx + dy * dy) >> 5;
      if (ni < FGN) {
        FGB[y * FRAME_W + x] = (uint16_t)((FGT[ni] * bgn) >> 8);
        CFB[y * FRAME_W + x] = CFT[ni];
      }
    }
  }
  for (int i = 0; i < na; i++) {
    const int pxq = cx + CPX[i], pyq = cy + CPY[i];
    int ya2 = (pyq - 124) >> 4, yb2 = ((pyq + 124) >> 4) + 1;
    int xa2 = (pxq - 124) >> 4, xb2 = ((pxq + 124) >> 4) + 1;
    if (ya2 < 0) ya2 = 0;
    if (yb2 > FRAME_H - 1) yb2 = FRAME_H - 1;
    if (xa2 < 0) xa2 = 0;
    if (xb2 > FRAME_W - 1) xb2 = FRAME_W - 1;
    for (int y = ya2; y <= yb2; y++) {
      const int ey = y * 16 + 8 - pyq;
      for (int x = xa2; x <= xb2; x++) {
        const int ex = x * 16 + 8 - pxq;
        const int ne = (ex * ex + ey * ey) >> 5;
        if (ne < FMN) FGB[y * FRAME_W + x] = (uint16_t)(FGB[y * FRAME_W + x] + ((FGM[ne] * CGN[i]) >> 8));
      }
    }
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!built || !SI || !SC || !SQ || !LBX || !LBY || !FGB || !CFB) {
    PFCanvas::present();
    return;
  }
  const int age = ev ? (int)(tms - evt) : 0;
  const int all = lensAll;
  lensAll = 0;
  const int part = fc & 7;
  for (int y = 0; y < FRAME_H; y++)
    if (all || (y & 7) == part) lensRow(y);
  glow();
  int k = 0;
  for (int y = 0; y < FRAME_H; y++) {
    for (int x = 0; x < FRAME_W; x++, k++) {
      const int ux = LBX[k] + ox;
      const int uy = LBY[k] + oy;
      const int ix = (ux >> 4) & 255;
      const int iy = (uy >> 4) & 255;
      int r = 0, g = 0, bl = 0;
      const uint32_t wd = SQ[iy * 256 + ix];
      if (wd != 0u) {
        const int fx = ux & 15, fy = uy & 15;
        const int a = (int)(wd & 255u) * (16 - fx) + (int)((wd >> 8) & 255u) * fx;
        const int b = (int)((wd >> 16) & 255u) * (16 - fx) + (int)(wd >> 24) * fx;
        int v = (a * (16 - fy) + b * fy) >> 8;
        v = (v * CFB[k]) >> 8;
        if (v > 0) {
          const int c = SC[((((uy + 8) >> 4) & 255) * 256) + (((ux + 8) >> 4) & 255)];
          r = (PALR[c] * v) >> 8;
          g = (PALG[c] * v) >> 8;
          bl = (PALB[c] * v) >> 8;
        }
      }
      int fg = FGB[k];
      if (fg > 0) {
        if (fg > 255) fg = 255;
        r += (fg * 255) >> 8;
        g += (fg * 196) >> 8;
        bl += (fg * 120) >> 8;
      }
      if (ev) {
        const int sdx = ((ux - snx + 2048) & 4095) - 2048;
        if (sdx > -SNR && sdx < SNR) {
          const int sdy = ((uy - sny + 2048) & 4095) - 2048;
          if (sdy > -SNR && sdy < SNR) {
            const int kk = (sdx * sdx + sdy * sdy) >> 5;
            if (kk < SNN && SNB[kk] > 0) {
              const int dx = x * 16 + 8 - cx, dy = y * 16 + 8 - cy;
              const int nn = dx * dx + dy * dy + RC2;
              const int T = nn < 65536 ? T1[nn >> 6] : T2[nn >> 11];
              const int rr = ((nn >> 8) * T) >> 8;
              int dl = 2200 + (thE - rr) * 16 + ((dx * exv + dy * eyv) >> 5);
              if (dl < 0) dl = 0;
              const int li = (age - dl) >> 6;
              if (li > 0 && li < 256) {
                const int sv = (SNB[kk] * LC[li]) >> 8;
                r += (sv * 215) >> 8;
                g += (sv * 235) >> 8;
                bl += sv;
              }
            }
          }
        }
      }
      const int m0 = r > g ? (r > bl ? r : bl) : g > bl ? g : bl;
      if (m0 < 8) continue;
      if (r > 255) r = 255;
      if (g > 255) g = 255;
      if (bl > 255) bl = 255;
      const int m = r > g ? (r > bl ? r : bl) : g > bl ? g : bl;
      if (m > 150) {
        int w = (m - 150) * 3;
        w = w > 200 ? 200 : w;
        r += ((255 - r) * w) >> 9;
        g += ((255 - g) * w) >> 9;
        bl += ((255 - bl) * w) >> 9;
      }
      PFCanvas::setPixel(x, y, r, g, bl);
    }
  }
  PFCanvas::present();
}
}  // namespace Refsdal
