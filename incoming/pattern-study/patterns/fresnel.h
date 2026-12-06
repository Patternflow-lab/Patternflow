// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Fresnel
// Author:  patternflow-lab
// Lineage: a lighthouse's rotating Fresnel lens (Augustin Fresnel, 1822) seen through fog as single scattering with a Henyey-Greenstein phase function (Louis Henyey and Jesse Greenstein, 1941), the beam foreshortened by a pinhole camera
// Twin:    incoming/pattern-study/patterns/fresnel.js (the JavaScript is the source of truth)
//
// The device's copy of Fresnel, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
//
// Cost. A frame starts with the fog: a 33 by 65 grid, a sample to every 2 by 2
// LEDs, three value-noise reads and five fog banks to a sample. Each lens panel
// then gets its direction in the picture, its width and gain, and a 128 step
// table of how its light thins along its length. A LED takes its fog from four
// reads of the grid, its sky or sea colour, six table reads for the lantern's
// glow, the moon and the lit fog, and for each beam a dot product, a cross
// product and four table reads. The sea rows add two noise reads for the swell.
// Tone mapping is one table read a channel. Then the stars, the tower, the ship
// and the lantern room are drawn into the colour buffer, and one pass writes the
// 8192 LEDs. No libm call runs after setup(), nothing is allocated after it, and
// the statics come to about 21 KB; the colour buffer comes from PFMem.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace Fresnel {
const char* NAME = "Fresnel";
const char* const KNOB_LABELS[4] = {"Panels", "Fog", "Lens", "Perch"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int LX = 32;   // the lantern's column
constexpr int LY0 = 46;  // and row, for a middle perch
constexpr int FPX = 48;  // across the view a beam moves this many LEDs while it travels the tower's distance
constexpr int NSTAR = 40;

// knobs, opening where the Lab opens them
float kPanels = 0.0f;
float kFog = 2.0f;
float kLens = 0.0f;
float kPerch = 0.06f;

static inline int clampi(int v, int a, int b) { return v < a ? a : (v > b ? b : v); }
static inline int iabs(int v) { return v < 0 ? -v : v; }

// ---------------------------------------------------------------- tables
static int16_t SIN[4096];  // Q14, 4096 steps a turn (Bhaskara's rational formula)
static uint8_t NZ[64 * 64];
static uint16_t EXPT[256];  // exp(-i / 32) in Q15
static uint8_t CORE[64], SKIRT[128], GLOWT[1024], BANK[64], GLOWB[1024], MOONF[1024], MOONT[1024], TONE[1024];
static int32_t INVW[1024];
static uint8_t STX[NSTAR], STY[NSTAR], STB[NSTAR], STP[NSTAR];

static uint32_t hsh(int a, int b) {
  uint32_t h = (uint32_t)a * 374761393u + (uint32_t)b * 668265263u;
  h = (h ^ (h >> 13)) * 1274126177u;
  h ^= h >> 16;
  return h & 255u;
}

// value noise on a 64 by 64 lattice that wraps, one lattice step is 256
static int vn2(int xq, int yq) {
  const int xi = (xq >> 8) & 63, yi = (yq >> 8) & 63;
  const int fx = xq & 255, fy = yq & 255;
  const int sx = (fx * fx * (768 - 2 * fx)) >> 16, sy = (fy * fy * (768 - 2 * fy)) >> 16;
  const int x1 = (xi + 1) & 63, y1 = (yi + 1) & 63;
  const int a = NZ[yi * 64 + xi], b = NZ[yi * 64 + x1], c = NZ[y1 * 64 + xi], d = NZ[y1 * 64 + x1];
  const int t = a + (((b - a) * sx) >> 8), u = c + (((d - c) * sx) >> 8);
  return t + (((u - t) * sy) >> 8);
}

static int isqrt(int n) {
  int r = 0, bit = 1 << 30;
  while (bit > n) bit >>= 2;
  while (bit != 0) {
    if (n >= r + bit) {
      n -= r + bit;
      r = (r >> 1) + bit;
    } else r >>= 1;
    bit >>= 2;
  }
  return r;
}

static inline int fdiv(int a, int b) {  // floor of a / b
  int q = a / b;
  if ((a % b != 0) && ((a < 0) != (b < 0))) q--;
  return q;
}
static inline int cdiv(int a, int b) { return -fdiv(-a, b); }

// ---------------------------------------------------------------- state
static bool inited = false;
static uint32_t P[8];
static uint32_t BQ_PH[7];
static uint32_t BP_PH[10];
static uint32_t rs;
static int mood, moodT, moodUs;
static int npan, phi, perch, ly, yh, mx, my, mv, flare, sigma, tanq;
static int BUX[4], BUY[4], BKAP[4], BGAIN[4];
static uint8_t ALONG[4 * 128];
static uint8_t FG[33 * 65];
static int bx[5], by[5], bi[5], bs[5];
static int shipOn, shipX, shipDir, shipOff, shipAcc, shipUs;
static uint8_t* FB = nullptr;  // the shaded layer that stays from frame to frame, from PFMem
static uint8_t* OB = nullptr;  // the same with the stars, tower, ship and lantern room over it, from PFMem
static bool primed = false;
static int fcnt = 0;

static const uint32_t P0[8] = {0xbb000000u, 0x11000000u, 0x77000000u, 0x40000000u, 0x09000000u, 0xc0000000u, 0xc8000000u, 0x23000000u};
static const uint32_t BQ0[7] = {0x30000000u, 0x90000000u, 0xd0000000u, 0x60000000u, 0x00000000u, 0x45000000u, 0xb0000000u};
static const uint32_t BP0[10] = {0x10000000u, 0x80000000u, 0x30000000u, 0xe0000000u, 0x55000000u, 0x20000000u, 0xa0000000u, 0x66000000u, 0xc0000000u, 0x04000000u};
static const int BQR[7] = {253, 187, 148, 116, 100, 79, 61};
static const int BR[10] = {31, 47, 23, 53, 37, 61, 29, 43, 41, 59};

static uint32_t rnd() {
  uint32_t s = rs;
  s ^= s << 13;
  s ^= s >> 17;
  s ^= s << 5;
  rs = s;
  return rs;
}

void setup() {
  for (int i = 0; i < 2048; i++) {
    const int q = i * (2048 - i);
    const int v = (int)(((int64_t)262144 * q) / (20971520 - 4 * q));
    SIN[i] = (int16_t)v;
    SIN[i + 2048] = (int16_t)(-v);
  }
  for (int y = 0; y < 64; y++)
    for (int x = 0; x < 64; x++) NZ[y * 64 + x] = (uint8_t)hsh(x * 7 + 3, y * 13 + 5);
  for (int i = 0; i < 256; i++) EXPT[i] = (uint16_t)PFMath::ifloor(32768.0f * expf(-(float)i / 32.0f) + 0.5f);
  for (int i = 0; i < 64; i++) {
    const float r = (float)i / 64.0f;
    const float c = 1.0f - r * r;
    CORE[i] = (uint8_t)PFMath::ifloor(255.0f * c * c + 0.5f);
  }
  for (int i = 0; i < 128; i++) {
    const float r = (float)i / 32.0f;
    SKIRT[i] = (uint8_t)PFMath::ifloor(255.0f * expf(-(r * r) / 3.2f) + 0.5f);
  }
  for (int i = 0; i < 1024; i++) {
    const float f = (float)i;
    GLOWT[i] = (uint8_t)PFMath::ifloor(255.0f / (1.0f + f / 9.0f) + 0.5f);
    GLOWB[i] = (uint8_t)PFMath::ifloor(255.0f / powf(1.0f + f / 90.0f, 1.15f) + 0.5f);
    MOONF[i] = (uint8_t)PFMath::ifloor(255.0f / powf(1.0f + f / 36.0f, 1.25f) + 0.5f);
    MOONT[i] = i < 10 ? 255 : (uint8_t)PFMath::ifloor(255.0f / powf(1.0f + (f - 10.0f) / 16.0f, 1.3f) + 0.5f);
    TONE[i] = (uint8_t)PFMath::ifloor(255.0f * (1.0f - expf(-f / 190.0f)) + 0.5f);
    INVW[i] = i < 8 ? 524288 : 4194304 / i;
  }
  for (int i = 0; i < 64; i++) {
    const float c = 1.0f - (float)i / 64.0f;
    BANK[i] = (uint8_t)PFMath::ifloor(255.0f * c * c + 0.5f);
  }
  for (int i = 0; i < NSTAR; i++) {
    STX[i] = (uint8_t)(hsh(i, 91) & 63u);
    STY[i] = (uint8_t)((hsh(i, 177) * 80u) >> 8);
    STB[i] = (uint8_t)(70u + (hsh(i, 33) >> 2));
    STP[i] = (uint8_t)hsh(i, 12);
  }

  if (!FB) FB = (uint8_t*)PFMem::alloc(W * H * 3);
  if (!OB) OB = (uint8_t*)PFMem::alloc(W * H * 3);
  primed = false;
  fcnt = 0;

  for (int i = 0; i < 8; i++) P[i] = P0[i];
  for (int i = 0; i < 7; i++) BQ_PH[i] = BQ0[i];
  for (int i = 0; i < 10; i++) BP_PH[i] = BP0[i];
  rs = 0x2f6e2b1du;
  mood = 0; moodT = 0; moodUs = 6000000;
  npan = 2; phi = 124; perch = 42; ly = LY0; yh = LY0 + 42; mx = 32; my = 16; mv = 60; flare = 0; sigma = 500; tanq = 30;
  for (int i = 0; i < 4; i++) { BUX[i] = 0; BUY[i] = 0; BKAP[i] = 0; BGAIN[i] = 0; }
  for (int i = 0; i < 4 * 128; i++) ALONG[i] = 0;
  for (int i = 0; i < 33 * 65; i++) FG[i] = 0;
  for (int i = 0; i < 5; i++) { bx[i] = 0; by[i] = 0; bi[i] = 0; bs[i] = 0; }
  shipOn = 0; shipX = 0; shipDir = 1; shipOff = 14; shipAcc = 0; shipUs = 45000000;
  inited = true;
}

static inline int fogAt(int x, int y) {
  const int i = x >> 1, j = y >> 1;
  const int k = j * 33 + i;
  const int a = FG[k];
  if (x & 1) {
    const int b = FG[k + 1];
    if (y & 1) return (a + b + FG[k + 33] + FG[k + 34]) >> 2;
    return (a + b) >> 1;
  }
  if (y & 1) return (a + FG[k + 33]) >> 1;
  return a;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &kPanels, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &kFog, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &kLens, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &kPerch, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!inited) return;

  npan = kPanels < -0.34f ? 1 : kPanels < 0.34f ? 2 : kPanels < 0.67f ? 3 : 4;
  const int fq = PFMath::ifloor(kFog * 64.0f + 0.5f);
  const int lq = PFMath::ifloor((kLens + 1.0f) * 128.0f + 0.5f);
  const int pq = PFMath::ifloor((kPerch + 1.0f) * 128.0f + 0.5f);

  const uint32_t us = (uint32_t)(dt * 1000000.0f + 0.5f);
  const int32_t base = (int32_t)(us * 314u);
  const int wf = ((SIN[(P[2] >> 20) & 4095] * 3) >> 4) + ((SIN[(P[3] >> 20) & 4095] * 3) >> 5);
  const int32_t mw = (int32_t)((uint32_t)(base >> 10) * (uint32_t)wf);
  P[0] += (uint32_t)base + (uint32_t)(mw >> 4);  // the lens, one turn in 13.7 s, a little uneven
  P[1] += us;                                    // the fog's drift
  P[2] += us * 23u;
  P[3] += us * 41u;
  P[4] += us * 190u;  // stars
  P[5] += us * 71u;

  // the fog breathes: every so often a new level to move to
  moodUs -= (int)us;
  if (moodUs <= 0) {
    const uint32_t r = rnd();
    moodT = (int)((r >> 8) & 511u) - 256;
    moodUs = 14000000 + (int)(((r >> 4) & 0xffffffu) % 26000000u);
  }
  mood += (moodT - mood) >> 6;

  // a ship every minute or two, crossing the sea at a walking pace
  if (shipOn) {
    shipAcc += (int)(us * 141u);
    const int mv8 = shipAcc / 1000000;
    shipAcc -= mv8 * 1000000;
    shipX += shipDir * mv8;
    if (shipX < -3000 || shipX > 67 * 256 + 2048) {
      shipOn = 0;
      shipUs = 60000000 + (int)(((rnd() >> 6) & 0xffffffu) % 60000000u);
    }
  } else {
    shipUs -= (int)us;
    if (shipUs <= 0) {
      const uint32_t r = rnd();
      shipOn = 1;
      shipDir = (r & 1u) ? 1 : -1;
      shipX = shipDir > 0 ? -3 * 256 : 67 * 256;
      shipOff = 9 + (int)((r >> 8) & 15u);
      shipAcc = 0;
    }
  }
  phi = clampi(24 + ((fq * 190) >> 8) + ((mood * 110) >> 8), 6, 300);
  perch = 8 + ((pq * 70) >> 8);
  ly = 60 - (perch >> 1);
  yh = ly + perch;
  tanq = 3 + ((lq * 217) >> 8);
  // the moon wanders over the sky on slow cycles that never meet
  P[6] += us * 5u;
  P[7] += us * 7u;
  mx = 32 + ((SIN[(P[6] >> 20) & 4095] * 24) >> 14) + ((SIN[((P[7] >> 20) * 3) & 4095] * 7) >> 14);
  my = 17 + ((SIN[(P[7] >> 20) & 4095] * 9) >> 14);
  mv = clampi(330 - ((phi * 5) >> 1), 36, 256);
  sigma = 40 + phi * 4;

  // each beam: its direction in the picture, its gain, its fall along its length
  const int n = npan;
  const int a0 = (int)((P[0] >> 20) & 4095u);
  int fl = 0;
  // the lens breathes a little in width, and each panel's glass clouds and clears on its own
  const int tq = (tanq * (256 + ((SIN[(BQ_PH[4] >> 20) & 4095] * 70) >> 14))) >> 8;
  // the ellipse the beams sweep is not quite fixed: the lantern sways on its tower
  const int fx = FPX + ((SIN[(BQ_PH[6] >> 20) & 4095] * 14) >> 14);
  const int pe = clampi(perch + ((SIN[(BQ_PH[5] >> 20) & 4095] * 9) >> 14), 5, 200);
  for (int i = 0; i < 4; i++) {
    if (i >= n) { BGAIN[i] = 0; continue; }
    const int a = (a0 + ((i * 4096) / n) + ((SIN[(BP_PH[i] >> 20) & 4095] * 330) >> 14)) & 4095;  // each panel sits a little off true
    const int sf = SIN[a], cf = SIN[(a + 1024) & 4095];  // sin and cos of the beam's bearing
    const int dxs = (fx * cf) >> 6, dys = (pe * sf) >> 6;  // the picture's direction, Q8
    const int n8 = isqrt(dxs * dxs + dys * dys);
    BUX[i] = (dxs << 10) / n8;
    BUY[i] = (dys << 10) / n8;
    // Henyey-Greenstein: a beam that points at you is seen almost head on
    const int g = sf < 0 ? -sf : 0;
    const int g2 = (g * g) >> 14, g4 = (g2 * g2) >> 14;
    BKAP[i] = ((((FPX * tq * 256) / n8) * (256 + ((g2 * 500) >> 14))) >> 8);
    const int ph = 170 + ((g2 * 110) >> 14) + ((g4 * 250) >> 14);
    if (g4 > fl) fl = g4;
    const int gfq = 256 + ((SIN[(BQ_PH[i] >> 20) & 4095] * 100) >> 14);
    BGAIN[i] = (((((ph * (phi + 20)) >> 8) * (110 + ((tanq * 3) >> 2))) >> 8) * gfq) >> 8;
    uint8_t* al = ALONG;
    for (int k = 0; k < 128; k++) {
      int den = n8 * 64 - k * sf;
      if (den < 2048) den = 2048;
      int s8 = (k << 22) / den;
      if (s8 > 2047) s8 = 2047;
      const int ei = clampi((sigma * s8) >> 11, 0, 255);
      const int e = EXPT[ei];
      const int v = (e * 80) / (s8 + 80);
      al[i * 128 + k] = (uint8_t)((v * 255) >> 15);
    }
  }
  flare = fl;

  // five banks of thicker fog that wander over the panel on their own slow ways
  for (int k = 0; k < 10; k++) BP_PH[k] += us * (uint32_t)BR[k];
  for (int k = 0; k < 7; k++) BQ_PH[k] += us * (uint32_t)BQR[k];
  for (int k = 0; k < 5; k++) {
    const int sa = SIN[(BP_PH[2 * k] >> 20) & 4095], sb = SIN[(BP_PH[2 * k + 1] >> 20) & 4095];
    bx[k] = 32 + ((sa * 38) >> 14);
    by[k] = (k * 21 + 14) + ((sb * 24) >> 14);
    const int rr = 13 + (((sa + sb + 32768) * 11) >> 16);
    bi[k] = (65536 * 64) / (rr * rr);  // 64 / r squared in Q16
    bs[k] = 95 + ((sb * 45) >> 14);
  }
  // the fog, one sample to every 2 x 2 LEDs, banks that drift along and curl a little
  const int wx = (int)(P[1] >> 16) * 3, wy = (int)(P[2] >> 20);
  // the fog moves slowly, so every other row of the grid is made in a frame
  const bool half = primed;
  for (int j = 0; j < 65; j++) {
    if (half && ((j + fcnt) & 1)) continue;
    const int y = j * 2;
    for (int i = 0; i < 33; i++) {
      const int x = i * 2;
      const int n0 = vn2(x * 5 + (wx >> 1) + 2000, y * 9 + (wy >> 1) + 700);
      const int n1 = vn2(x * 11 + wx, y * 22 + wy);
      const int n2 = vn2(x * 26 - (wx >> 1) + 900, y * 40 - wy + 300);
      int v = (n0 * 120 + n1 * 90 + n2 * 46) >> 8;
      // thickest at the water, thinner up in the sky
      const int hg = 255 - clampi(((yh - y) * 255) / 110, 0, 200);
      v = ((v - 60) * 3) >> 1;
      for (int k = 0; k < 5; k++) {
        const int bdx = x - bx[k], bdy = (y - by[k]) * 2;
        const int q = ((bdx * bdx + bdy * bdy) * bi[k]) >> 16;
        if (q < 64) v += (BANK[q] * bs[k]) >> 8;
      }
      v = (v * hg) >> 8;
      FG[j * 33 + i] = (uint8_t)clampi(v, 0, 255);
    }
  }
}

static inline void put(int x, int y, int rr, int gg, int bb, int k) {
  if (x < 0 || x >= W || y < 0 || y >= H) return;
  const int f = (y * W + x) * 3;
  OB[f] = (uint8_t)((OB[f] * (255 - k) + rr * k) >> 8);
  OB[f + 1] = (uint8_t)((OB[f + 1] * (255 - k) + gg * k) >> 8);
  OB[f + 2] = (uint8_t)((OB[f + 2] * (255 - k) + bb * k) >> 8);
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!inited || !FB || !OB) {
    PFCanvas::present();
    return;
  }
  const int n = npan, LY = ly;
  const int glowK = 256 + ((flare * 500) >> 14);
  const int gs = 560 - phi - ((flare * 200) >> 14);
  const int clear = clampi(256 - ((phi * 9) >> 2), 0, 256);
  const int wsea = (int)(P[1] >> 16) * 2;
  const int mvf = clampi(phi, 40, 200);
  const int W0 = 20;

  // a LED is shaded every second frame in the air and every fourth over the water, and keeps what it had between
  const int fc = fcnt;
  for (int y = 0; y < H; y++) {
    const int ry = y - LY;
    const bool sea = y >= yh;
    const int fa = sea ? 150 : 256;
    // where in this row each beam can reach: the half plane in front of the lantern and the wedge, a little wide
    int blo[4], bhi[4];
    for (int i = 0; i < n; i++) {
      int lo = 0, hi = W - 1;
      const int ux = BUX[i], uy = BUY[i], ka = BKAP[i];
      const int ca = 64 - ry * uy;
      if (ux > 0) lo = clampi(LX + cdiv(ca, ux), lo, W);
      else if (ux < 0) hi = clampi(LX + fdiv(ca, ux), -1, hi);
      else if (ca > 0) hi = -1;
      const int cc = 331776;
      const int a1 = -64 * uy - ka * ux, b1 = ry * (64 * ux - ka * uy);
      const int a2 = 64 * uy - ka * ux, b2 = ry * (-64 * ux - ka * uy);
      const int m1 = cc - b1, m2 = cc - b2;
      if (a1 > 0) hi = clampi(LX + cdiv(m1, a1) - 1, -1, hi);
      else if (a1 < 0) lo = clampi(LX + fdiv(m1, a1) + 1, lo, W);
      else if (m1 <= 0) hi = -1;
      if (a2 > 0) hi = clampi(LX + cdiv(m2, a2) - 1, -1, hi);
      else if (a2 < 0) lo = clampi(LX + fdiv(m2, a2) + 1, lo, W);
      else if (m2 <= 0) hi = -1;
      blo[i] = lo;
      bhi[i] = hi;
    }
    // the sky's and the sea's own colours at this row
    int br, bg, bb;
    if (!sea) {
      const int t = (y * 255) / yh;
      br = 2 + ((t * 5) >> 8); bg = 5 + ((t * 11) >> 8); bb = 12 + ((t * 20) >> 8);
    } else {
      const int t = clampi(y - yh, 0, 40);
      br = 2; bg = 6 + (t >> 4); bb = 14 + (t >> 3);
    }
    const int xs = !primed ? 1 : sea ? 4 : 2;
    for (int x = !primed ? 0 : sea ? (((y << 1) + fc) & 3) : ((y + fc) & 1); x < W; x += xs) {
      const int rx = x - LX;
      const int fogv = fogAt(x, y);
      int r = br, g = bg, b = bb;
      // fog's own faint blue-grey, brighter where it is thick
      const int amb = (((((fogv * fogv) >> 8) + (fogv >> 2)) * (phi + 10)) >> 8) * fa >> 8;
      r += (amb * 66) >> 8; g += (amb * 124) >> 8; b += (amb * 162) >> 8;
      // the lantern's glow in the fog
      const int d2 = rx * rx + ry * ry;
      const int gi = (d2 * gs) >> 8;
      if (gi < 1024) {
        const int gg = (((GLOWT[gi] * (phi + 50) * glowK) >> 16) * (110 + fogv)) >> 8;
        r += (gg * 240) >> 8; g += (gg * 190) >> 8; b += (gg * 120) >> 8;
      }
      // the moon, through the fog, and the fog it lights
      {
        const int mdx = x - mx, mdy = y - my;
        const int mi = mdx * mdx + mdy * mdy;
        if (!sea && mi < 1024) {
          const int mg = (MOONT[mi] * mv) >> 8;
          r += (mg * 110) >> 8; g += (mg * 128) >> 8; b += (mg * 160) >> 8;
        }
        const int mj = mi >> 3;
        if (mj < 1024) {
          const int ml = (((MOONF[mj] * fogv) >> 8) * (mvf + 60)) >> 8;
          r += (ml * 230) >> 8; g += (ml * 300) >> 8; b += (ml * 400) >> 8;
        }
      }
      {
        const int gj = d2 >> 2;
        if (gj < 1024) {
          const int gb = (((GLOWB[gj] * (phi + 30)) >> 8) * (40 + fogv)) >> 8;
          r += (gb * 190) >> 8; g += (gb * 150) >> 8; b += (gb * 95) >> 8;
        }
      }
      // the beams
      for (int i = 0; i < n; i++) {
        if (x < blo[i] || x > bhi[i]) continue;
        const int ux = BUX[i], uy = BUY[i];
        const int u = (rx * ux + ry * uy) >> 6;  // Q4
        if (u <= 0) continue;
        const int k = u >> 4;
        if (k > 127) continue;
        const int v = (-rx * uy + ry * ux) >> 6;
        const int w = clampi(W0 + ((BKAP[i] * u) >> 8), 1, 1023);
        const int av = v < 0 ? -v : v;
        if (av >= 4 * w) continue;
        const int q = (av * INVW[w]) >> 16;  // 1/64 of the width
        const int pr = ((q < 64 ? CORE[q] * 150 : 0) + SKIRT[q >> 1] * 106) >> 8;
        int bm = (pr * ALONG[i * 128 + k]) >> 8;
        bm = (bm * BGAIN[i]) >> 4;
        bm = (bm * (50 + ((fogv * 330) >> 8))) >> 8;
        r += (bm * 255) >> 8; g += (bm * 214) >> 8; b += (bm * 150) >> 8;
      }
      // the sea: swell, and the lantern's path across it
      if (sea) {
        const int dy = y - yh + 1;
        const int wv = vn2(x * 44 + wsea, dy * dy * 12 + 40);
        const int wv2 = vn2(x * 90 - wsea, dy * 100 + 7);
        const int wavy = ((wv * 3 + wv2) >> 2) - 90;
        const int pw = 5 + ((dy * 3) >> 3);
        const int ax = x - LX < 0 ? LX - x : x - LX;
        if (ax < pw * 3 && wavy > 0) {
          const int f = 255 - ((ax * 255) / (pw * 3));
          const int gl = (((f * f) >> 8) * wavy * clear) >> 15;
          r += (gl * 240) >> 8; g += (gl * 190) >> 8; b += (gl * 120) >> 8;
        }
        const int ax2 = x - mx < 0 ? mx - x : x - mx;
        if (ax2 < pw * 3 && wavy > 0) {
          const int f2 = 255 - ((ax2 * 255) / (pw * 3));
          const int gl2 = (((((f2 * f2) >> 8) * wavy * clear) >> 15) * mv) >> 8;
          r += (gl2 * 150) >> 8; g += (gl2 * 190) >> 8; b += (gl2 * 255) >> 8;
        }
        const int sw = wavy > 0 ? wavy >> 4 : 0;
        r += sw >> 1; g += sw; b += sw + (sw >> 1);
      }
      const int f = (y * W + x) * 3;
      FB[f] = TONE[clampi(r, 0, 1023)]; FB[f + 1] = TONE[clampi(g, 0, 1023)]; FB[f + 2] = TONE[clampi(b, 0, 1023)];
    }
  }

  primed = true;
  fcnt = (fc + 1) & 3;
  // the layer that stays between frames is copied before the stars, tower, ship and lantern room go over it
  for (int i = 0; i < W * H * 3; i++) OB[i] = FB[i];

  // stars, only where the air is clear
  const int sv = (clear * clear) >> 8;
  if (sv > 4) {
    for (int i = 0; i < NSTAR; i++) {
      if (STY[i] >= yh - 6) continue;
      const int tw = 200 + (SIN[(int)(((P[4] >> 20) + (uint32_t)STP[i] * 16u) & 4095u)] >> 7);
      const int bri = (((STB[i] * tw) >> 8) * sv) >> 8;
      const int f = (STY[i] * W + STX[i]) * 3;
      OB[f] = (uint8_t)clampi(OB[f] + ((bri * 200) >> 8), 0, 255);
      OB[f + 1] = (uint8_t)clampi(OB[f + 1] + ((bri * 220) >> 8), 0, 255);
      OB[f + 2] = (uint8_t)clampi(OB[f + 2] + bri, 0, 255);
    }
  }

  // the tower, the rock under it and the lantern
  const int topT = LY + 4;
  const int len = yh - topT;
  for (int y = topT; y < yh + 7; y++) {
    int hw16;  // half-width in 1/16 LED
    if (y < yh) hw16 = 34 + (((y - topT) * 40) / len);
    else hw16 = 96 + (y - yh) * 26;
    const int xr = (hw16 >> 4) + 2;
    for (int x = LX - xr < 0 ? 0 : LX - xr; x < W && x <= LX + xr; x++) {
      const int dx16 = iabs(x * 16 + 8 - LX * 16);
      const int cov = clampi(((hw16 - dx16 + 8) * 255) >> 4, 0, 255);
      if (cov == 0) continue;
      const int f = (y * W + x) * 3;
      const int haze = (phi * 7) >> 8;
      OB[f] = (uint8_t)((OB[f] * (255 - cov) + haze * cov) >> 8);
      OB[f + 1] = (uint8_t)((OB[f + 1] * (255 - cov) + (haze + 2) * cov) >> 8);
      OB[f + 2] = (uint8_t)((OB[f + 2] * (255 - cov) + (haze + 4) * cov) >> 8);
    }
  }
  // the lantern lights the top of the tower, and the gallery under it
  for (int y = topT; y < topT + 22 && y < yh; y++) {
    for (int x = LX - 7; x <= LX + 7; x++) {
      const int f = (y * W + x) * 3;
      if (OB[f] > 40) continue;
      const int d2 = (x - LX) * (x - LX) + (y - LY) * (y - LY);
      const int tl = GLOWT[clampi((d2 * 45) >> 8, 0, 1023)] >> 2;
      OB[f] = (uint8_t)clampi(OB[f] + ((tl * 230) >> 8), 0, 255);
      OB[f + 1] = (uint8_t)clampi(OB[f + 1] + ((tl * 170) >> 8), 0, 255);
      OB[f + 2] = (uint8_t)clampi(OB[f + 2] + ((tl * 100) >> 8), 0, 255);
    }
  }
  // a ship
  if (shipOn) {
    const int vis = clampi(330 - phi * 2, 30, 256);
    const int sx = shipX >> 8, sy = yh + shipOff, dir = shipDir;
    for (int i = -4; i <= 4; i++) put(sx + i, sy, 2, 3, 6, 235);
    for (int i = -3; i <= 4 - (dir < 0 ? 1 : 0); i++) put(sx + i * dir, sy - 1, 2, 3, 6, 235);
    put(sx - dir * 2, sy - 2, 2, 3, 6, 235); put(sx - dir * 1, sy - 2, 2, 3, 6, 235);
    put(sx - dir * 2, sy - 3, 2, 3, 6, 235);
    put(sx, sy - 2, 2, 3, 6, 235); put(sx, sy - 3, 2, 3, 6, 235); put(sx, sy - 4, 2, 3, 6, 235);
    put(sx, sy - 5, 255, 238, 190, vis);
    put(sx + dir * 4, sy - 1, dir > 0 ? 40 : 255, dir > 0 ? 255 : 40, 40, vis);
    put(sx + dir * 4, sy - 2, dir > 0 ? 10 : 80, dir > 0 ? 80 : 10, 10, vis >> 1);
  }
  // the lantern room: glass, two bars, a roof
  for (int y = LY - 4; y <= LY + 3; y++) {
    for (int x = LX - 3; x <= LX + 3; x++) {
      const int f = (y * W + x) * 3;
      const bool bar = x == LX - 2 || x == LX + 2;
      const int k = bar ? 90 : 255;
      OB[f] = (uint8_t)((255 * k) >> 8); OB[f + 1] = (uint8_t)((232 * k) >> 8); OB[f + 2] = (uint8_t)((170 * k) >> 8);
    }
  }
  for (int y = LY - 8; y < LY - 4; y++) {
    const int hw = 1 + (y - (LY - 8));
    for (int x = LX - hw; x <= LX + hw; x++) {
      const int f = (y * W + x) * 3;
      OB[f] = 4; OB[f + 1] = 6; OB[f + 2] = 10;
    }
  }
  for (int x = LX - 5; x <= LX + 5; x++) {
    const int f = ((LY + 4) * W + x) * 3;
    OB[f] = 5; OB[f + 1] = 7; OB[f + 2] = 11;
  }

  for (int y = 0; y < H; y++) {
    for (int x = 0; x < W; x++) {
      const int f = (y * W + x) * 3;
      PFCanvas::setPixel(x, y, OB[f], OB[f + 1], OB[f + 2]);
    }
  }
  PFCanvas::present();
}
}  // namespace Fresnel
