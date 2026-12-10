// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Clamp Fringes
// Author:  patternflow-lab
// Lineage: Photoelasticity (David Brewster, 1816); the stress of a point load on an edge is the Flamant solution (Alfred Flamant, 1892); the tint plate is the full-wave plate of the polarizing microscope
// Twin:    incoming/pattern-study/patterns/isochromatic.js (the JavaScript is the source of truth)
//
// The device's copy of Clamp Fringes, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. setup() builds, with no libm, the stress of one clamp at every offset
// a clamp can have from an LED (a 128 by 128 table of two 16-bit numbers, the
// real and the imaginary part of its stress), a 1024-step colour table of
// retardation, and the sheet's frozen-in moulding stress (8192 pairs of bytes).
// When the analyzer has turned two steps of 1024 a frame turns the stress table
// to it, into one table for clamps on the top and bottom and one for clamps on
// the sides: 32 K multiplies, about every third frame while it drifts. A frame
// then does, for each row, one pass over 64 LEDs per live clamp, each LED a
// table read and a multiply added into a row of 32-bit sums, and one pass that
// turns the sum into a colour with one table read. No libm call runs after
// setup() and nothing is allocated. PFMem gives 144 KB (base 64, the two
// turned tables 65, moulding 16) and the statics come to 13 KB. The clocks are
// 32-bit integers that wrap by themselves.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace ClampFringes {
const char* NAME = "Clamp Fringes";
const char* const KNOB_LABELS[4] = {"Clamps", "Analyzer", "Order", "Plate"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int NPX = FRAME_W * FRAME_H;
constexpr int NL = 8;        // clamps
constexpr int NB = 128;      // the base table is NB by NB
constexpr int KT = 32768;    // the base table's scale, so a stress of 1 / r LED reads KT / r
constexpr int RC2 = 25;      // a clamp has a pad: distances are softened by this much squared
constexpr int WIN2 = 1296;   // and the stress fades with distance squared over this, so the far side of the sheet rests

// knobs, opening where the Lab opens them
float clampsK = 0.0f;
float analyzerK = 2.0f;
float orderK = 0.0f;
float plateK = 0.06f;

int16_t SIN[1024];   // Q14, 1024 steps a turn
uint32_t PAL[1024];  // interference colour by retardation, 4 nm a step
int32_t SMO[257];    // a clamp's slide, Q12
int32_t BEL[257];    // how far a clamp slackens in the middle of a slide, Q8
int32_t CRE[256];    // how the plastic creeps back after a slide, Q8, 16 ms a step
int32_t REL[320];    // a clamp's let-go and tightening, Q8, 16 ms a step
int32_t GSQ[256];    // the swell when every clamp is tightened at once, Q8, 32 ms a step
static const int BRATE[NL] = {9873, 7421, 12011, 8317, 6803, 10459, 7919, 11273};
static const int BPH[NL] = {0, 311, 702, 119, 512, 901, 233, 620};
static const int ERATE[NL] = {1428, 1100, 945, 1266, 808, 1002, 1137, 849};  // the slow swell each clamp's breathing rides, 47 to 83 s a turn
static const int EPH[NL] = {410, 85, 770, 230, 620, 5, 950, 505};
static const int EDGE[NL] = {0, 1, 2, 3, 0, 1, 2, 3};  // where each clamp starts: top, bottom, left, right
static const int LEN[4] = {64, 64, 128, 128};  // the length of each kind of edge
static const int POS0[NL] = {22, 41, 50, 78, 48, 13, 100, 26};

static int16_t* TRE = nullptr;  // the stress of a unit clamp at u along its edge and v in from it, real part, [u][v]
static int16_t* TIM = nullptr;  // and imaginary part
static int16_t* FT = nullptr;   // the base table turned to the analyzer, for clamps on the top and bottom: [v][u + 63]
static int16_t* FS = nullptr;   // and for clamps on the sides: [u + 127][v]
static int8_t* RRE = nullptr;   // the frozen-in stress of the moulding, real part
static int8_t* RIM = nullptr;   // and imaginary part

static int32_t acc[FRAME_W];
static bool built = false;

static uint32_t rs = 1u;
static uint32_t rnd() {
  rs ^= rs << 13;
  rs ^= rs >> 17;
  rs ^= rs << 5;
  return rs;
}

static uint32_t hashv(int x, int y, int s) {
  uint32_t h = (uint32_t)x * 0x27d4eb2du ^ (uint32_t)y * 0x165667b1u ^ (uint32_t)s * 0x9e3779b1u;
  h = (h ^ (h >> 15)) * 0x85ebca6bu;
  h = (h ^ (h >> 13)) * 0xc2b2ae35u;
  return h ^ (h >> 16);
}

// value noise, 0 to 255
static int vnoise(int gx, int gy, int s) {
  const int ix = gx >> 8, iy = gy >> 8;
  int fx = gx & 255, fy = gy & 255;
  fx = (fx * fx * (768 - 2 * fx)) >> 16;
  fy = (fy * fy * (768 - 2 * fy)) >> 16;
  const int a = (int)(hashv(ix, iy, s) & 255u), b = (int)(hashv(ix + 1, iy, s) & 255u);
  const int c = (int)(hashv(ix, iy + 1, s) & 255u), d = (int)(hashv(ix + 1, iy + 1, s) & 255u);
  const int top = a * (256 - fx) + b * fx;
  const int bot = c * (256 - fx) + d * fx;
  return (top * (256 - fy) + bot * fy) >> 16;
}

// floor(n / d) for d > 0, rounded to nearest
static int divRound(int64_t n, int64_t d) {
  const int64_t a = 2 * n + d, b = 2 * d;
  int64_t q = a / b;
  if ((a % b != 0) && (a < 0)) q--;
  return (int)q;
}

static void buildBase() {
  // u across and v in from the edge, both from the centre of an LED to the clamp's, so a row's centre is half an LED in: worked in half LEDs
  for (int u = 0; u < NB; u++) {
    for (int v = 0; v < NB; v++) {
      const int64_t uu = 2 * u, vv = 2 * v + 1;
      const int64_t s = uu * uu + vv * vv + 4 * RC2;
      const int64_t s2 = s * s;
      const int re = divRound(2 * vv * (uu * uu - vv * vv) * KT, s2);
      const int im = divRound(4 * uu * vv * vv * KT, s2);
      const int64_t wd = 4 * WIN2 + uu * uu + vv * vv;
      TRE[u * NB + v] = (int16_t)divRound((int64_t)re * 4 * WIN2, wd);
      TIM[u * NB + v] = (int16_t)divRound((int64_t)im * 4 * WIN2, wd);
    }
  }
}

// retardation to colour: three wavelengths of white light, washed out toward the high orders
static int ic(int d, int lam) {
  const int ph = (d * 1024) / lam;
  return (16384 - SIN[(ph + 256) & 1023]) >> 1;
}

static void buildPalette() {
  for (int i = 0; i < 1024; i++) {
    const int d = i * 4 + 2;
    int r = ic(d, 640), g = ic(d, 545), b = ic(d, 460);
    int mix = d < 1400 ? 0 : (((d - 1400) * 256) / 2400);
    if (mix > 200) mix = 200;
    r += ((8192 - r) * mix) >> 8;
    g += ((8192 - g) * mix) >> 8;
    b += ((8192 - b) * mix) >> 8;
    // the first order is a bluish grey, which the panel's saturation turns cyan: pull the lowest retardations toward neutral
    const int lo = d < 400 ? (((400 - d) * 160) / 400) : 0;
    const int av = ((r + g + b) * 21845) >> 16;
    r += ((av - r) * lo) >> 8;
    g += ((av - g) * lo) >> 8;
    b += ((av - b) * lo) >> 8;
    r = (r * 255) >> 14;
    g = (g * 255) >> 14;
    b = (b * 255) >> 14;
    r = (r + ((r * r) >> 8)) >> 1;
    g = (g + ((g * g) >> 8)) >> 1;
    b = (b + ((b * b) >> 8)) >> 1;
    PAL[i] = (uint32_t)(r > 255 ? 255 : r) | ((uint32_t)(g > 255 ? 255 : g) << 8) | ((uint32_t)(b > 255 ? 255 : b) << 16);
  }
}

static void buildCurves() {
  for (int i = 0; i <= 256; i++) {
    const int x = i * 16;
    SMO[i] = (((x * x) >> 12) * (12288 - 2 * x)) >> 12;
    const int s = SIN[(i * 2) & 1023];
    BEL[i] = (s * s) >> 20;
  }
  for (int i = 0; i < 256; i++) CRE[i] = (90 * (256 - i) * (256 - i)) >> 16;
  for (int i = 0; i < 256; i++) {
    if (i < 80) {
      const int x = (i * 256) / 80;
      GSQ[i] = (x * x * (768 - 2 * x)) >> 16;
    } else {
      const int x = 256 - (((i - 80) * 256) / 176);
      GSQ[i] = (x * x * (768 - 2 * x)) >> 16;
    }
  }
  for (int i = 0; i < 320; i++) {
    if (i < 10) {
      REL[i] = 256 - ((i * 256) / 10);
    } else if (i < 100) {
      REL[i] = 0;
    } else {
      const int x = ((i - 100) * 256) / 220;
      REL[i] = (x * x * (768 - 2 * x)) >> 16;
    }
  }
}

static void buildMoulding() {
  for (int y = 0; y < FRAME_H; y++) {
    for (int x = 0; x < FRAME_W; x++) {
      const int n1 = vnoise(x * 18 + 400, y * 14 + 900, 7);
      const int n2 = vnoise(x * 33 + 71, y * 26 + 15, 19);
      const int n3 = vnoise(x * 11 + 311, y * 9 + 622, 31);
      const int phi = (y * 9 + ((SIN[(x * 13 + y * 3) & 1023] * 60) >> 14) + n1 * 3 + n2) & 1023;
      const int e = 64 + (n3 >> 2);
      const int i = y * FRAME_W + x;
      RRE[i] = (int8_t)((e * SIN[(phi + 256) & 1023]) >> 14);
      RIM[i] = (int8_t)((e * SIN[phi & 1023]) >> 14);
    }
  }
}

static void buildF(int ph) {
  const int c = SIN[(ph + 256) & 1023], s = SIN[ph & 1023];
  for (int u = 0; u < 64; u++) {
    for (int v = 0; v < FRAME_H; v++) {
      const int b = u * NB + v;
      const int re = TRE[b] * c, im = TIM[b] * s;
      int16_t* row = FT + v * 127 + 63;
      row[u] = (int16_t)((re + im) >> 14);
      row[-u] = (int16_t)((re - im) >> 14);
    }
  }
  for (int u = 0; u < 128; u++) {
    for (int v = 0; v < 64; v++) {
      const int b = u * NB + v;
      const int re = TRE[b] * c, im = TIM[b] * s;
      FS[(127 + u) * 64 + v] = (int16_t)((re + im) >> 14);
      FS[(127 - u) * 64 + v] = (int16_t)((re - im) >> 14);
    }
  }
}

// ---- state ----
static uint32_t tms = 0u, tr = 0u, phA = 0u;
static int phq = -1;
static int evc = 4200;
static int gvc = 52000;
static bool gon = false;
static uint32_t g0 = 0u;
static int pos[NL];
static uint8_t hop[NL];
static int hf[NL], ht[NL], hd[NL];
static uint32_t h0[NL], c0[NL], r0[NL];
static uint8_t rel[NL];
static uint8_t rg[NL];
static uint8_t ed[NL];
static int amp[NL];
static int plate = 575, cR = 0, sR = 0;

void setup() {
  // Bhaskara's rational sine in integers, so the table matches the browser's bit for bit
  for (int i = 0; i < 512; i++) {
    const int64_t v = (int64_t)i * (512 - i);
    const int q = (int)((v * 262144) / (1310720 - 4 * v));
    SIN[i] = (int16_t)q;
    SIN[i + 512] = (int16_t)(-q);
  }
  if (!TRE) TRE = (int16_t*)PFMem::alloc((size_t)NB * NB * 2);
  if (!TIM) TIM = (int16_t*)PFMem::alloc((size_t)NB * NB * 2);
  if (!FT) FT = (int16_t*)PFMem::alloc((size_t)FRAME_H * 127 * 2);
  if (!FS) FS = (int16_t*)PFMem::alloc((size_t)255 * 64 * 2);
  if (!RRE) RRE = (int8_t*)PFMem::alloc((size_t)NPX);
  if (!RIM) RIM = (int8_t*)PFMem::alloc((size_t)NPX);
  if (!TRE || !TIM || !FT || !FS || !RRE || !RIM) return;
  rs = esp_random() | 1u;
  for (int i = 0; i < 8; i++) rnd();
  buildBase();
  buildPalette();
  buildCurves();
  buildMoulding();
  tms = 0u;
  tr = 0u;
  phA = 0u;
  phq = -1;
  evc = 4200;
  gvc = 52000;
  gon = false;
  g0 = 0u;
  for (int i = 0; i < NL; i++) {
    pos[i] = POS0[i];
    ed[i] = (uint8_t)EDGE[i];
    hop[i] = 0;
    rel[i] = 0;
    rg[i] = 0;
    hf[i] = ht[i] = hd[i] = 0;
    h0[i] = c0[i] = r0[i] = 0u;
    amp[i] = 0;
  }
  plate = 575;
  cR = 0;
  sR = 0;
  built = true;
}

static void startEvent(int nAct, uint32_t t) {
  const int i = (int)(rnd() % (uint32_t)nAct);
  const int kind = (int)((rnd() >> 8) & 7u);
  if (hop[i] || rel[i]) return;
  if (kind < 6 || nAct < 3) {
    const int len = LEN[ed[i]];
    int to = 8 + (int)(rnd() % (uint32_t)(len - 16));
    const int from = pos[i];
    if (to - from < 12 && from - to < 12) to = from + 14 < len - 8 ? from + 14 : from - 14;
    hop[i] = 1;
    hf[i] = from;
    ht[i] = to;
    h0[i] = t;
    hd[i] = 1300 + (int)(rnd() % 1400u);
  } else {
    rel[i] = 1;
    rg[i] = 0;
    r0[i] = t;
  }
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &clampsK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &analyzerK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &orderK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &plateK, 0.0f, 1.0f, 1.0f / 48.0f);
  if (!built) return;
  const int kq = PFMath::ifloor((clampsK + 1.0f) * 128.0f);
  const int g = PFMath::ifloor((orderK + 1.0f) * 128.0f);
  const uint32_t us = (uint32_t)(dt * 1000000.0f + 0.5f);
  tr += us;
  uint32_t ms = tr / 1000u;
  tr -= ms * 1000u;
  if (ms > 250u) ms = 250u;
  tms += ms;
  const uint32_t t = tms;

  const int n256 = 512 + 6 * kq;  // the clamp count, 256 to the clamp
  const int nAct = (n256 + 255) >> 8;

  // the analyzer drifts on its own, a little faster and slower, never back
  const int rate = 9 + ((SIN[((t * 517u) >> 16) & 1023u] * 5) >> 14);
  phA += (uint32_t)(rate * (int)ms * 66);
  const int ph = (int)((phA >> 16) + (uint32_t)PFMath::ifloor((analyzerK - 2.0f) * 192.0f)) & 1022;
  if (ph != phq) {
    phq = ph;
    buildF(ph);
  }
  // the frozen-in stress turns on a slower clock of its own
  const int phR = (int)(((t * 401u) >> 16) & 1023u);
  const int resAmp = 50 + (g >> 3);
  cR = (SIN[(phR + 256) & 1023] * resAmp) >> 7;
  sR = (SIN[phR & 1023] * resAmp) >> 7;
  plate = PFMath::ifloor(plateK * 840.0f) - 40;

  // clamps now and then slide or let go
  evc -= (int)ms;
  if (evc <= 0) {
    startEvent(nAct, t);
    evc = 6000 + (int)(rnd() % 8000u);
  }

  // now and then every clamp is tightened at once and the rings rush in toward the tips
  gvc -= (int)ms;
  if (gvc <= 0 && !gon) {
    gon = true;
    g0 = t;
    gvc = 60000 + (int)(rnd() % 60000u);
  }
  int gb = 0;
  if (gon) {
    const uint32_t ag = (t - g0) >> 5;
    if (ag >= 256u) gon = false;
    else gb = (GSQ[ag] * 190) >> 8;
  }

  const int AN = (14 + ((g * 34) >> 8)) * 575;
  for (int i = 0; i < NL; i++) {
    int wn = n256 - 256 * i;
    wn = wn < 0 ? 0 : wn > 256 ? 256 : wn;
    if (wn == 0) {
      amp[i] = 0;
      continue;
    }
    // the breathing swells and slackens on a slower clock, so the rings sometimes all but rest
    const int swell = 96 + (((SIN[(((t * (uint32_t)ERATE[i]) >> 16) + (uint32_t)EPH[i]) & 1023u] + 16384) * 160) >> 15);
    int m = 256 + ((SIN[(((t * (uint32_t)BRATE[i]) >> 16) + (uint32_t)BPH[i]) & 1023u] * ((88 * swell) >> 8)) >> 14);
    if (hop[i]) {
      const uint32_t age = t - h0[i];
      const uint32_t hdu = (uint32_t)hd[i];
      if (age >= hdu) {
        hop[i] = 0;
        pos[i] = ht[i];
        c0[i] = t;
      } else {
        const int q = (int)((age * 256u) / hdu);
        const int mv = SMO[q];
        pos[i] = hf[i] + (((ht[i] - hf[i]) * mv) >> 12);
        m -= (BEL[q] * 140) >> 8;
      }
    }
    if (!hop[i]) {
      const uint32_t ac = t - c0[i];
      if (c0[i] != 0u && ac < 4096u) m += CRE[ac >> 4];
    }
    if (rel[i]) {
      const uint32_t ar = t - r0[i];
      if (ar >= 5120u) rel[i] = 0;
      else m = (m * REL[ar >> 4]) >> 8;
      if (ar >= 800u && !rg[i]) {
        // while it is let go the clamp is moved: it takes hold again on another edge
        rg[i] = 1;
        const int e = ((int)ed[i] + 1 + (int)(rnd() % 3u)) & 3;
        ed[i] = (uint8_t)e;
        pos[i] = 8 + (int)(rnd() % (uint32_t)(LEN[e] - 16));
      }
    }
    m = (m * (256 + gb)) >> 8;
    int a = (((AN * m) >> 8) * wn) >> 8;
    if (a > 40000) a = 40000;
    amp[i] = a;
  }
}

static void addLoad(int y, int edge, int p, int a) {
  if (edge == 0) {
    const int16_t* f = FT + y * 127 + 63 - p;
    for (int x = 0; x < FRAME_W; x++) acc[x] += a * f[x];
  } else if (edge == 1) {
    const int16_t* f = FT + (127 - y) * 127 + 63 + p;
    for (int x = 0; x < FRAME_W; x++) acc[x] += a * f[-x];
  } else if (edge == 2) {
    const int16_t* f = FS + (127 - (y - p)) * 64;
    for (int x = 0; x < FRAME_W; x++) acc[x] -= a * f[x];
  } else {
    const int16_t* f = FS + (127 + (y - p)) * 64 + 63;
    for (int x = 0; x < FRAME_W; x++) acc[x] -= a * f[-x];
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!built) {
    PFCanvas::present();
    return;
  }
  for (int y = 0; y < FRAME_H; y++) {
    const int ro = y * FRAME_W;
    for (int x = 0; x < FRAME_W; x++) acc[x] = (plate + ((RRE[ro + x] * cR + RIM[ro + x] * sR) >> 14)) * 32768;
    for (int k = 0; k < NL; k++) {
      const int a = amp[k];
      if (a) addLoad(y, ed[k], pos[k], a);
    }
    for (int x = 0; x < FRAME_W; x++) {
      int d = acc[x] >> 15;
      if (d < 0) d = -d;
      int pi = d >> 2;
      if (pi > 1023) pi = 1023;
      const uint32_t c = PAL[pi];
      PFCanvas::setPixel(x, y, (uint8_t)(c & 255u), (uint8_t)((c >> 8) & 255u), (uint8_t)(c >> 16));
    }
  }
  PFCanvas::present();
}
}  // namespace ClampFringes
