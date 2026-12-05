// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Spin Coat
// Author:  patternflow-lab
// Lineage: thin-film interference colours (Newton's scale, the order of colours a film shows as it thickens) and spin coating (Emslie, Bonner and Peck, 1958, thickness falling as the inverse square root of the time spun, from memory); the front scheduler, the colour table and the drawing original, pattern round 353
// Twin:    incoming/pattern-study/patterns/spin-coat.js (the JavaScript is the source of truth)
//
// The device's copy of Spin Coat, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. A frame starts with one pass over 226 radius steps, each folding the
// live fronts (at most 12) into the film's thickness and its striation depth,
// all in integers off a smoothstep and an inverse square root table; that is
// a few thousand multiplies, a twentieth of the LED loop. After that a LED
// costs a read of its distance and angle (two tables of 8192 from PFMem), one
// phase for its arm and a sine and a ridge read, a blend of two film steps,
// three multiplies and one read of the 2048-step colour table. setup() builds
// the sine, the ridge, the smoothstep, the inverse square root, the distance
// and angle of every LED from the wafer centre (off the panel, down and to
// the left), the rim, the knob tables and the colour table, which sums 24
// wavelengths of a film's two-face interference through the eye's response
// for each of its 2048 steps; that is the one slow part and it runs once. No
// libm call runs after setup(), nothing is allocated, and the statics come to
// about 19 KB. The clocks are 32-bit integers that wrap by themselves.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace SpinCoat {
const char* NAME = "Spin Coat";
const char* const KNOB_LABELS[4] = {"Arms", "Viscosity", "Dispense", "Index"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int NPX = W * H;
constexpr float CX = -42.0f;
constexpr float CY = 156.0f;
constexpr int NR = 224;     // radial bins, one LED each
constexpr int MAXF = 12;    // fronts alive at once
constexpr int RB = 164;     // radius of the crest of the edge bead
constexpr int WB = 36;      // the bead rises over this many LED
constexpr int WF = 26;      // and the film falls to bare glass over this many more
constexpr int LN = 2048;    // colour table: 256 steps an order, 8 orders
constexpr int JN = 24 * 32; // inverse square root table: 32 steps a decay length, 24 lengths
constexpr int FLOOR = 80;   // the thinnest settled film at the opening, Q10 orders
constexpr int ASET = 55;    // striation depth on the settled film, Q10 orders
constexpr int AFR = 130;    // and just behind a fresh front
constexpr int32_t PRIME_US = 110000000;
constexpr int GL = 6400;    // a wake wants this many LED to a step of one order (Q8 of 25)
constexpr int GW = 4275;    // a front wants this many (Q8 of 16.7)
constexpr int SW0 = 110, SW1 = 70, SW2 = 50;  // the swells, Q10 orders

// knobs, opening where the Lab opens them
float arms = 0.0f;
float viscosity = 2.0f;
float dispense = 0.0f;
float refractive = 0.06f;

int16_t SIN[1024];     // Q14, 1024 steps a turn
int16_t STR[1024];     // a striation's cross-section over one arm, 0..256
int16_t SMS[257];      // smoothstep, Q8
int16_t ISQ[JN + 2];   // 1/sqrt(1 + x/L), Q10, 32 steps a decay length
int16_t SWB[NR + 2];   // how far an arm has swept back by each radius, Q16 turns
int16_t BR[NR + 2];    // the bead rising to the crest, Q8
int16_t MR[NR + 2];    // the film falling away past it, Q8
int16_t AMN[32];       // how deep a striation cuts, Q8, by the number of arms
int32_t TAU[65];       // microseconds between dispenses, by Dispense
int32_t FLR[65];       // the settled film, by Dispense
int16_t SPDS[65];      // how fast the fronts run, Q8
int16_t AMT[65];       // how much each carries, Q8
uint8_t LUT[LN * 3];   // the colour of a film by optical thickness
uint16_t* RT = nullptr;  // each LED's distance from the wafer centre, Q6 LED, from PFMem
uint16_t* TT = nullptr;  // and its angle, Q16 turns, from PFMem
bool ready = false;

// the fronts, oldest first
int nf = 0;
int32_t fR[MAXF], fAGE[MAXF], fV[MAXF], fS[MAXF];
uint8_t fX[MAXF];
int32_t se[MAXF], Lk[MAXF], hw[MAXF], wk[MAXF], iw[MAXF];
int32_t waitUs = 0, flare = 0;
bool primed = false;

// this frame's film along the radius, its striation depth and arm sweep
int32_t PF[NR + 2], AM[NR + 2], SW[NR + 2], DR[NR + 2];

// knob-derived
int N = 7, ki3 = 32, nq = 480, SV = 256, Lq = 0, wq = 0, FL = 80, amq = 256, smq = 256, bead = 0, vsQ = 256, amtQ = 256;
int32_t TE = 0;

uint32_t rotc = 0, slow = 0x2545f491u, c0 = 0x9e3779b9u, c1 = 0x7f4a7c15u, c2 = 0x6a09e667u;

inline int imin(int a, int b) { return a < b ? a : b; }

// microseconds to the next dispense, 0.6 to 1.4 times the mean. The
// JavaScript's Math.random() draws, in the same order, as 32-bit draws.
inline int32_t interval() {
  const int u = (int)(esp_random() >> 16);
  const int f = 39322 + ((u * 13) >> 4);
  return (int32_t)(((int64_t)TAU[ki3] * f) >> 16);
}

inline void dropOldest(int n) {
  for (int k = n; k < nf; k++) {
    fR[k - n] = fR[k];
    fAGE[k - n] = fAGE[k];
    fV[k - n] = fV[k];
    fS[k - n] = fS[k];
    fX[k - n] = fX[k];
  }
  nf -= n;
}

// a new front, which has been running for age microseconds
inline void addFront(int32_t age) {
  const int u2 = (int)(esp_random() >> 16);
  const int u3 = (int)(esp_random() >> 16);
  const int v = 1250 + ((u2 * 1250) >> 16);   // base speed, Q8 LED a second: about 5 to 10
  const int s0 = 1300 + ((u3 * 500) >> 16);   // base strength, Q10 orders
  if (nf == MAXF) dropOldest(1);
  const int k = nf++;
  const int vel = (v * vsQ) >> 8;
  fR[k] = (int32_t)(((int64_t)vel * age) >> 20);
  fAGE[k] = age;
  fV[k] = v;
  fS[k] = (s0 * amtQ) >> 8;
  fX[k] = 0;
}

// a front past the whole window covers every older one
inline void retire() {
  const int32_t cut = (RB + WF + 40) * 256;
  for (int k = nf - 1; k > 0; k--)
    if (fR[k] >= cut + (wq >> 1)) {
      dropOldest(k);
      break;
    }
}

// the dispenses of the last 110 s, so the first frame already has its fronts in place
inline void prime() {
  int32_t t = -PRIME_US + interval();
  while (t < 0) {
    addFront(-t);
    t += interval();
  }
  waitUs = t;
  for (int k = 0; k < nf; k++) fX[k] = fR[k] >= RB * 256 ? 1 : 0;
  retire();
  primed = true;
}

void setup() {
  for (int i = 0; i < 1024; i++) {
    SIN[i] = (int16_t)PFMath::ifloor(sinf((float)i * (TWO_PI / 1024.0f)) * 16384.0f + 0.5f);
    const float c = 0.5f + 0.5f * cosf((float)i * (TWO_PI / 1024.0f));
    STR[i] = (int16_t)PFMath::ifloor(256.0f * powf(c, 1.1f) + 0.5f);
  }
  for (int i = 0; i <= 256; i++) {
    const float t = (float)i / 256.0f;
    SMS[i] = (int16_t)PFMath::ifloor(256.0f * t * t * (3.0f - 2.0f * t) + 0.5f);
  }
  for (int j = 0; j < JN + 2; j++) ISQ[j] = (int16_t)PFMath::ifloor(1024.0f / sqrtf(1.0f + (float)j / 32.0f) + 0.5f);
  for (int i = 0; i < NR + 2; i++) {
    SWB[i] = (int16_t)PFMath::ifloor(0.32f * 65536.0f * powf((float)i / (float)RB, 0.75f) + 0.5f);
    float u = ((float)i - (float)(RB - WB)) / (float)WB;
    u = u < 0.0f ? 0.0f : u > 1.0f ? 1.0f : u;
    BR[i] = (int16_t)PFMath::ifloor(256.0f * u * u * (3.0f - 2.0f * u) + 0.5f);
    float v = ((float)i - (float)RB) / (float)WF;
    v = v < 0.0f ? 0.0f : v > 1.0f ? 1.0f : v;
    MR[i] = (int16_t)PFMath::ifloor(256.0f * (1.0f - v * v * (3.0f - 2.0f * v)) + 0.5f);
  }
  for (int i = 0; i < 32; i++) {
    float m = 7.0f / (float)(i > 1 ? i : 1);
    m = powf(m, 0.5f);
    m = m > 1.0f ? 1.0f : m;
    AMN[i] = (int16_t)PFMath::ifloor(256.0f * 0.92f * m + 0.5f);
  }
  for (int i = 0; i < 65; i++) {
    const float k = (float)(i - 32) / 32.0f;
    const float kn = k < 0.0f ? -k : 0.0f;
    TAU[i] = (int32_t)PFMath::ifloor(7e6f * powf(k < 0.0f ? 2.9f : 2.4f, -k) + 0.5f);
    SPDS[i] = (int16_t)PFMath::ifloor(256.0f * powf(1.5f, k) + 0.5f);
    AMT[i] = (int16_t)PFMath::ifloor(256.0f * (0.9f + 0.25f * (k + 1.0f) * 0.5f) + 0.5f);
    FLR[i] = (int32_t)PFMath::ifloor((float)FLOOR + 380.0f * kn * kn + 0.5f);
  }

  // the colour of a film by optical thickness: 24 wavelengths of the interference of its two faces, through the eye's response
  {
    constexpr int NL = 24;
    float wl[NL], wr[NL], wg[NL], wb[NL];
    float sr = 0.0f, sg = 0.0f, sb = 0.0f;
    for (int m = 0; m < NL; m++) {
      const float l = 400.0f + (float)(m * 13);
      wl[m] = l;
      float t, X, Y, Z;
      float gx0, gx1, gx2, gy0, gy1, gz0, gz1;
      t = (l - 599.8f) / (l < 599.8f ? 37.9f : 31.0f);
      gx0 = expf(-0.5f * t * t);
      t = (l - 442.0f) / (l < 442.0f ? 16.0f : 26.7f);
      gx1 = expf(-0.5f * t * t);
      t = (l - 501.1f) / (l < 501.1f ? 20.4f : 26.2f);
      gx2 = expf(-0.5f * t * t);
      t = (l - 568.8f) / (l < 568.8f ? 46.9f : 40.5f);
      gy0 = expf(-0.5f * t * t);
      t = (l - 530.9f) / (l < 530.9f ? 16.3f : 31.1f);
      gy1 = expf(-0.5f * t * t);
      t = (l - 437.0f) / (l < 437.0f ? 11.8f : 36.0f);
      gz0 = expf(-0.5f * t * t);
      t = (l - 459.0f) / (l < 459.0f ? 26.0f : 13.8f);
      gz1 = expf(-0.5f * t * t);
      X = 1.056f * gx0 + 0.362f * gx1 - 0.065f * gx2;
      Y = 0.821f * gy0 + 0.286f * gy1;
      Z = 1.217f * gz0 + 0.681f * gz1;
      wr[m] = 3.2406f * X - 1.5372f * Y - 0.4986f * Z;
      wg[m] = -0.9689f * X + 1.8758f * Y + 0.0415f * Z;
      wb[m] = 0.0557f * X - 0.204f * Y + 1.057f * Z;
      sr += wr[m];
      sg += wg[m];
      sb += wb[m];
    }
    // a film that reflects everything equally is white
    for (int m = 0; m < NL; m++) {
      wr[m] /= sr;
      wg[m] /= sg;
      wb[m] /= sb;
    }
    for (int i = 0; i < LN; i++) {
      const float nh = ((float)i / 256.0f) * 275.0f;  // optical thickness in nm, 275 nm to an order
      float r = 0.0f, g = 0.0f, b = 0.0f;
      for (int m = 0; m < NL; m++) {
        const float I = 0.5f - 0.5f * cosf((4.0f * 3.14159265f * nh) / wl[m]);
        r += I * wr[m];
        g += I * wg[m];
        b += I * wb[m];
      }
      // the first order is a dark glass: it climbs from black to the gold of the second
      float t = ((float)i / 256.0f - 0.55f) / 0.35f;
      t = t < 0.0f ? 0.0f : t > 1.0f ? 1.0f : t;
      const float d = t * t * (3.0f - 2.0f * t);
      const float gd = 0.92f * powf(d, 1.3f);
      const float ch[3] = {r * gd, g * gd, b * gd};
      for (int c = 0; c < 3; c++) {
        float v = ch[c];
        v = v < 0.0f ? 0.0f : v > 1.0f ? 1.0f : v;
        LUT[i * 3 + c] = (uint8_t)PFMath::ifloor(255.0f * (v <= 0.0031308f ? 12.92f * v : 1.055f * powf(v, 1.0f / 2.4f) - 0.055f) + 0.5f);
      }
    }
  }

  // how far each LED lies from the wafer centre (Q6 LED) and at what angle (Q16 turns)
  RT = (uint16_t*)PFMem::alloc(NPX * sizeof(uint16_t));
  TT = (uint16_t*)PFMem::alloc(NPX * sizeof(uint16_t));
  if (!RT || !TT) return;
  for (int y = 0; y < H; y++)
    for (int x = 0; x < W; x++) {
      const float dx = (float)x + 0.5f - CX;
      const float dy = (float)y + 0.5f - CY;
      RT[y * W + x] = (uint16_t)PFMath::ifloor(sqrtf(dx * dx + dy * dy) * 64.0f + 0.5f);
      float a = atan2f(dy, dx) / TWO_PI;
      a -= PFMath::floorF(a);
      TT[y * W + x] = (uint16_t)(PFMath::ifloor(a * 65536.0f + 0.5f) & 0xffff);
    }
  ready = true;
}

// this frame's film along the radius, and how deep its striations run
void fold() {
  for (int k = 0; k < nf; k++) {
    // thinning with the time since the dispense: 1/sqrt(1 + age/TE)
    const int ja = fAGE[k] >= 24 * TE ? JN * 256 : (int)(((int64_t)fAGE[k] * 8192) / TE);
    const int ia = ja >> 8;
    const int dec = ISQ[ia] + (((ISQ[ia + 1] - ISQ[ia]) * (ja & 255)) >> 8);
    se[k] = (((fS[k] * SV) >> 8) * dec) >> 10;
    // the front's width: the one the resist gives it, or wider if its step would crowd the fringes
    const int wg = (((se[k] * nq) >> 8) * GW) >> 10;
    wk[k] = wg > wq ? wg : wq;
    hw[k] = wk[k] >> 1;
    // and the wake's length, so the film does not fall away faster than the fringes can show
    const int lg = (((se[k] * nq) >> 8) * GL) >> 10;
    Lk[k] = lg > Lq ? lg : Lq;
    iw[k] = 16777216 / wk[k];
  }
  const int bd = bead + (int)flare;
  const int swq = 256 + ((90 * SIN[slow >> 22]) >> 14);
  const int c0h = (int)(c0 >> 16), c1h = (int)(c1 >> 16), c2h = (int)(c2 >> 16);
  for (int ri = 0; ri < NR + 2; ri++) {
    const int32_t rq = ri << 8;
    int F = FL, A = ASET;
    for (int k = 0; k < nf; k++) {
      const int32_t x = fR[k] - rq;
      const int t = x + hw[k];
      if (t <= 0) continue;
      const int U = t >= wk[k] ? 256 : SMS[(t * iw[k]) >> 16];
      const int32_t xx = x > 0 ? x : 0;
      const int jf = xx >= 24 * Lk[k] ? JN * 256 : (int)(((int64_t)xx * 8192) / Lk[k]);
      const int j = jf >> 8, fr = jf & 255;
      const int isq = ISQ[j] + (((ISQ[j + 1] - ISQ[j]) * fr) >> 8);
      const int q = (isq * isq) >> 10;
      const int b = FL + ((se[k] * ((q * q) >> 10)) >> 10);
      F += ((b - F) * U) >> 8;
      const int a = (((((isq * isq) >> 10) * isq) >> 10) * AFR) >> 10;
      A += ((a - A) * U) >> 8;
    }
    // slow swells on the settled film
    const int s0 = SIN[(((ri * 936 + c0h) & 0xffff) >> 6)];
    const int s1 = SIN[(((ri * 580 + c1h) & 0xffff) >> 6)];
    const int s2 = SIN[(((ri * 1237 + c2h) & 0xffff) >> 6)];
    int f = ((F * (256 - ((190 * BR[ri]) >> 8))) >> 8) + ((((SW0 * s0 + SW1 * s1 + SW2 * s2) >> 14) * smq) >> 8) + ((bd * BR[ri]) >> 8);
    f = f < 0 ? 0 : f;
    PF[ri] = (f * MR[ri]) >> 8;
    AM[ri] = (((amq * A) / AFR) * MR[ri]) >> 8;
    SW[ri] = (N * ((SWB[ri] * swq) >> 8)) & 0xffff;
    // how far an arm leans the film's radius
    const int dm = N ? imin(192, (12 * ri) / N) : 0;
    DR[ri] = (dm * A) / AFR;
  }
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &arms, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &viscosity, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &dispense, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &refractive, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!ready) return;

  const float k1 = arms < -1.0f ? -1.0f : arms > 1.0f ? 1.0f : arms;
  const float k2 = viscosity < 0.0f ? 0.0f : viscosity > 4.0f ? 4.0f : viscosity;
  const float k3 = dispense < -1.0f ? -1.0f : dispense > 1.0f ? 1.0f : dispense;
  const float k4 = refractive < -1.0f ? -1.0f : refractive > 1.0f ? 1.0f : refractive;
  const float q = (k1 + 1.0f) * 0.5f;
  N = PFMath::ifloor(28.0f * q * q + 0.4f);
  const int nki3 = PFMath::ifloor((k3 + 1.0f) * 32.0f + 0.5f);
  const float vq = k2 * 0.25f;
  // runny resist and a low index both make a thin film, so they lay a little more down to keep the glass from going dark
  const int sv = PFMath::ifloor((1.1f + 0.5f * vq + 0.6f * (vq < 0.5f ? 0.5f - vq : 0.0f)) * 256.0f);
  SV = (sv * (256 + PFMath::ifloor((0.06f - k4) * (k4 < 0.06f ? 64.0f : 28.0f) + 0.5f))) >> 8;
  nq = PFMath::ifloor((1.3f + 0.55f * (k4 + 1.0f)) * 256.0f + 0.5f);
  Lq = PFMath::ifloor(((60.0f - 30.0f * vq) * 256.0f * (float)nq) / 486.0f);
  TE = (int32_t)PFMath::ifloor((7.0f + 7.0f * vq) * 1000000.0f);
  wq = PFMath::ifloor((62.0f - 30.0f * vq) * 256.0f);
  bead = PFMath::ifloor((0.15f + 0.7f * vq) * 1024.0f);
  vsQ = (SPDS[nki3] * PFMath::ifloor((1.35f - 0.7f * vq) * 256.0f)) >> 8;
  amtQ = AMT[nki3];
  smq = (256 * 486) / nq;
  amq = AMN[N];
  FL = (int)FLR[nki3];
  if (!primed) {
    ki3 = nki3;
    prime();
  } else if (nki3 != ki3) {
    // a new rate takes the wait for the next dispense along with it
    waitUs = (int32_t)(((int64_t)waitUs * TAU[nki3]) / TAU[ki3]);
    ki3 = nki3;
  }

  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  rotc += (uint32_t)us * 9u;
  slow += (uint32_t)us * 13u;
  c0 += (uint32_t)us * 215u;
  c1 -= (uint32_t)us * 133u;
  c2 += (uint32_t)us * 176u;

  // the fronts run, and the bead flares as each reaches it
  for (int k = 0; k < nf; k++) {
    const int vel = (fV[k] * vsQ) >> 8;
    fR[k] += (vel * us + 524288) >> 20;
    fAGE[k] += us;
    if (!fX[k] && fR[k] >= RB * 256) {
      fX[k] = 1;
      flare += (fS[k] * 150) >> 10;
      if (flare > 450) flare = 450;
    }
  }
  flare -= ((flare * ((us * 17) >> 10)) + 65535) >> 16;
  if (flare < 0) flare = 0;

  waitUs -= us;
  while (waitUs <= 0) {
    addFront(-waitUs);
    waitUs += interval();
  }
  retire();
  fold();
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!ready || !primed) {
    PFCanvas::present();
    return;
  }
  const int rho = (N * (int)(rotc >> 16)) & 0xffff;
  int p = 0;
  for (int y = 0; y < FRAME_H; y++) {
    for (int x = 0; x < FRAME_W; x++, p++) {
      int r = RT[p];
      int ph = 0;
      if (N) {
        const int r0 = r >> 6;
        ph = ((N * (int)TT[p] + SW[r0] + rho) & 0xffff) >> 6;
        r += (DR[r0] * SIN[ph]) >> 14;
        r = r < 0 ? 0 : r;
      }
      const int ri = r >> 6, fr = r & 63;
      const int f0 = PF[ri];
      int F = f0 + (((PF[ri + 1] - f0) * fr) >> 6);
      if (N) F -= (F * AM[RT[p] >> 6] * STR[ph]) >> 16;
      F = F < 0 ? 0 : F;
      int i = (F * nq) >> 10;
      i = i > LN - 1 ? LN - 1 : i;
      const int k = i * 3;
      PFCanvas::setPixel(x, y, LUT[k], LUT[k + 1], LUT[k + 2]);
    }
  }
  PFCanvas::present();
}
}  // namespace SpinCoat
