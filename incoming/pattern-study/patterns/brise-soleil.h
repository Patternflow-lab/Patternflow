// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Brise-Soleil
// Author:  patternflow-lab
// Lineage: brise-soleil, the architectural sun-breaker of fins and blades in front of a glass wall (the French term, in use since the 1930s, year from memory); the shading, shadow projection and drawing original, pattern round 343
// Twin:    incoming/pattern-study/patterns/brise-soleil.js (the JavaScript is the source of truth)
//
// The device's copy of Brise-Soleil, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. setup() builds the tables: a 1024-step sine, tangent, secant, arctangent,
// highlight and a swing that rests at one end, a soft step, and the fin count and
// the depth by knob. After that no libm call runs and nothing is allocated; the
// statics come to about 22 KB. A frame first writes two tables along the slats'
// direction, about two hundred cells each: a signed distance to the nearest shadow
// edge, and a cover and colour for what the viewer sees. Then each LED reads them.
// One that a slat covers costs a cover read, a lerp and a colour read. One that it
// does not cover adds a read and a lerp for the shadow, a soft-step lookup and
// three multiplies for the wall or floor colour, twice with the second layer of
// slats, and a blend where a slat's edge half covers it. The top five rows are a
// stored beam. The clocks are 32-bit integers that wrap by themselves.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace BriseSoleil {
const char* NAME = "Brise-Soleil";
const char* const KNOB_LABELS[4] = {"Screen", "Fins", "Ripple", "Depth"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int OFF = 64;      // table cell k holds slat coordinate k - OFF
constexpr int NT = 288;
constexpr int MAXSD = 1300;  // the shadow tables keep a signed distance, Q8 LED, no further than this
constexpr int KAP = 190;     // how far a fin's normal bends across its chord, in steps
constexpr int TB = 5;        // rows of the beam along the top of the screen

// knobs, opening where the Lab opens them
float screenK = 0.0f;
float finsK = 2.0f;
float rippleK = 0.0f;
float depthK = 0.06f;

int16_t SIN[1024];    // Q14, 1024 steps a turn
int16_t TANQ[1024];   // Q8
int16_t SECQ[1024];   // Q8
int16_t ATAN[1024];   // the angle in steps of a slope in Q8 from -2 to 2
int16_t SPEC[1024];   // the highlight: cos^30 in Q14
int16_t FLAT[1024];   // a sine bent to rest at -1 most of a turn
uint8_t RAMP[257];    // a soft step 0..256 to 0..255
uint16_t NTAB[193];   // the fin count in Q8 by the knob, 4.5 to 16
uint16_t DTAB[257];   // the depth in Q8 LED by the knob, 2 to 30

// weathering steel: the shaded face, what the sun adds to a face turned square to it, the highlight; the thickness side
const int FA[3] = {74, 46, 60}, FD[3] = {136, 60, 6}, FH[3] = {104, 112, 112};
const int EA[3] = {34, 20, 26}, ED[3] = {92, 40, 12};
// the beam: five rows of steel, lit on its face and dark under its lower lip
const uint8_t BEAM[15] = {150, 70, 44, 206, 100, 56, 236, 150, 96, 184, 84, 50, 60, 34, 36};
// the wall and the floor in shade, and in sun low and high
const int SHW[3] = {92, 108, 150}, SUW0[3] = {255, 164, 76}, SUW1[3] = {255, 240, 184};
const int SHF[3] = {54, 62, 100}, SUF0[3] = {230, 118, 52}, SUF1[3] = {246, 186, 112};

struct Fam {
  int16_t sd[NT + 2];
  uint8_t cov[NT + 2];
  uint8_t col[(NT + 2) * 3];
};
Fam famA, famB;

struct SetParams {
  int p, chord, thick, psi, pen, vmax, base, waveAmp, nuQ, shNu;
  uint32_t cW1, cW2, scAmp, cSc, salt;
};

uint32_t cSa1 = 0xf9400000u, cSa2 = 0x67ae85b2u, cSe1 = 0x3c6ef372u, cSe2 = 0xa54ff53au, cB1 = 0xc10e527fu, cB2 = 0x9b05688cu;
uint32_t cW1 = 0x1f83d9abu, cW2 = 0x5be0cd19u, cSc = 0x428a2f98u, cBb1 = 0xc1374491u, cBb2 = 0xb5c0fbcfu, cBw1 = 0xe9b5dba5u;
uint32_t cBw2 = 0x3956c25bu;

int32_t rowLA[FRAME_H], rowVA[FRAME_H], rowLB[FRAME_H], rowVB[FRAME_H], kq[FRAME_H];
uint8_t rt[FRAME_H];
int16_t rowSH[FRAME_H * 3], rowDF[FRAME_H * 3];
int32_t xcA[FRAME_W], xcB[FRAME_W];

inline int clampi(int v, int a, int b) { return v < a ? a : v > b ? b : v; }

// One set of slats: fills the shadow table (signed distance) and the view table (cover and colour) along the set's direction.
void buildSet(Fam& fam, const SetParams& o) {
  int16_t* sd = fam.sd;
  uint8_t* cov = fam.cov;
  uint8_t* col = fam.col;
  for (int k = 0; k < NT + 2; k++) {
    sd[k] = MAXSD;
    cov[k] = 0;
  }
  const int p = o.p, psi = o.psi, pmax = o.pen, sec = SECQ[psi & 1023];
  const int kview = OFF + o.vmax;
  const int m = ((OFF + 2) * 256 + p - 1) / p;
  const int iEnd = ((NT - OFF + 2) * 256) / p + 1;
  const int w1 = (int)(o.cW1 >> 22), w2 = (int)(o.cW2 >> 22);
  const int chord = o.chord, thick = o.thick;
  if (chord < 8) return;
  for (int i = -m; i <= iEnd; i++) {
    const int pos = (((2 * i + 1) * p) >> 1) - 128;
    // the turn of this slat: the set's common swing, which follows the sun's angle halfway, a wave along the set, and its own wobble
    const int sp = (pos * o.nuQ) >> o.shNu;
    int th = o.base + ((psi * 128) >> 8) + ((o.waveAmp * (3 * SIN[(w1 - sp) & 1023] + SIN[(w2 + ((sp * 7) >> 2)) & 1023])) >> 16);
    if (o.scAmp > 0) {
      const uint32_t h = ((uint32_t)i * 0x9e3779b1u) ^ o.salt;
      const uint32_t mul = 3u + ((h >> 10) & 3u);
      th += ((int)o.scAmp * SIN[((h >> 22) + ((o.cSc * mul) >> 22)) & 1023]) >> 14;
    }
    const int al = ((th + 256) & 511) - 256;  // the face towards the viewer, -90 to 90 degrees
    const int ca = SIN[(al + 256) & 1023], sa = SIN[al & 1023];
    const int Wf = (chord * ca) >> 14;
    const int We = (thick * (sa < 0 ? -sa : sa)) >> 14;
    const int Wt = Wf + We;
    // the shadow: its width along the sun's rays, laid at the slat's place
    const int d = al - psi;
    const int cd = SIN[(d + 256) & 1023], sdd = SIN[d & 1023];
    const int ws = ((((chord * (cd < 0 ? -cd : cd)) >> 14) + ((thick * (sdd < 0 ? -sdd : sdd)) >> 14)) * sec) >> 8;
    {
      const int a = pos - (ws >> 1), b = a + ws;
      int k0 = ((a - pmax) >> 8) + OFF, k1 = ((b + pmax) >> 8) + OFF + 1;
      if (k0 < 0) k0 = 0;
      if (k1 > NT - 1) k1 = NT - 1;
      for (int k = k0; k <= k1; k++) {
        const int cq = (k - OFF) << 8;
        int dd;
        if (cq < a) dd = a - cq;
        else if (cq > b) dd = cq - b;
        else {
          const int l = cq - a, r = b - cq;
          dd = -(l < r ? l : r);
        }
        if (dd > MAXSD) dd = MAXSD;
        else if (dd < -MAXSD) dd = -MAXSD;
        if (dd < sd[k]) sd[k] = (int16_t)dd;
      }
    }
    // the view: the slat as the viewer sees it, thickness on the side that turns towards the eye
    const int vL = pos - (Wt >> 1), vR = vL + Wt;
    int k0 = (vL >> 8) + OFF - 1, k1 = (vR >> 8) + OFF + 1;
    if (k0 < OFF - 1) k0 = OFF - 1;
    if (k1 > kview) k1 = kview;
    if (k0 > k1) continue;
    const bool endLeft = al > 0;
    const int faceL = endLeft ? vL + We : vL;
    int lamE = SIN[(endLeft ? d : -d) & 1023];
    lamE = lamE < 0 ? 0 : lamE;
    const int half = psi >> 1;
    for (int k = k0; k <= k1; k++) {
      const int cq = (k - OFF) << 8;
      const int l = cq - vL, r = vR - cq;
      int cv = (l < r ? l : r) + 128;
      if (cv <= 0) continue;
      if (cv > 255) cv = 255;
      if (cv < cov[k]) continue;
      cov[k] = (uint8_t)cv;
      const int n = k * 3;
      if (We > 0 && (endLeft ? cq < vL + We : cq > vR - We)) {
        col[n] = (uint8_t)(EA[0] + ((ED[0] * lamE) >> 14));
        col[n + 1] = (uint8_t)(EA[1] + ((ED[1] * lamE) >> 14));
        col[n + 2] = (uint8_t)(EA[2] + ((ED[2] * lamE) >> 14));
      } else {
        int u = Wf > 0 ? ((cq - faceL) * 256) / Wf : 128;
        u = u < 0 ? 0 : u > 255 ? 255 : u;
        const int au = al + (((u - 128) * KAP) >> 8);
        int lam = SIN[(au - psi + 256) & 1023];
        lam = lam < 0 ? 0 : lam;
        const int sp2 = SPEC[(au - half) & 1023];
        int v = FA[0] + ((FD[0] * lam) >> 14) + ((FH[0] * sp2) >> 14);
        col[n] = (uint8_t)(v > 255 ? 255 : v);
        v = FA[1] + ((FD[1] * lam) >> 14) + ((FH[1] * sp2) >> 14);
        col[n + 1] = (uint8_t)(v > 255 ? 255 : v);
        v = FA[2] + ((FD[2] * lam) >> 14) + ((FH[2] * sp2) >> 14);
        col[n + 2] = (uint8_t)(v > 255 ? 255 : v);
      }
    }
  }
}

void setup() {
  for (int i = 0; i < 1024; i++) {
    const float a = (float)i * (TWO_PI / 1024.0f);
    const float c = cosf(a);
    const float s = sinf(a);
    SIN[i] = (int16_t)PFMath::ifloor(s * 16384.0f + 0.5f);
    TANQ[i] = c > 0.1f ? (int16_t)PFMath::ifloor((s / c) * 256.0f + 0.5f) : (int16_t)2047;
    SECQ[i] = c > 0.1f ? (int16_t)PFMath::ifloor(256.0f / c + 0.5f) : (int16_t)2047;
    ATAN[i] = (int16_t)PFMath::ifloor(atanf((float)(i - 512) / 256.0f) * (1024.0f / TWO_PI) + 0.5f);
    SPEC[i] = c > 0.0f ? (int16_t)PFMath::ifloor(powf(c, 30.0f) * 16384.0f + 0.5f) : (int16_t)0;
    float x = 1.6f * s - 0.9f;
    x = x < -1.0f ? -1.0f : x > 1.0f ? 1.0f : x;
    FLAT[i] = (int16_t)PFMath::ifloor(sinf(x * (TWO_PI / 4.0f)) * 16384.0f + 0.5f);
  }
  for (int i = 0; i <= 256; i++) {
    const float v = (float)i / 256.0f;
    RAMP[i] = (uint8_t)PFMath::ifloor(v * v * (3.0f - 2.0f * v) * 255.0f + 0.5f);
    DTAB[i] = (uint16_t)PFMath::ifloor(256.0f * (2.0f + 28.0f * powf(v, 2.5f)) + 0.5f);
  }
  for (int i = 0; i <= 192; i++) NTAB[i] = (uint16_t)PFMath::ifloor(256.0f * 4.5f * powf(16.0f / 4.5f, (float)i / 192.0f) + 0.5f);
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &screenK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &finsK, 1.0f, 4.0f, 3.0f / 48.0f);
  PFParams::apply(input, 2, &rippleK, 0.0f, 1.0f, 1.0f / 48.0f);
  PFParams::apply(input, 3, &depthK, -1.0f, 1.0f, 2.0f / 48.0f);

  const uint32_t us = (uint32_t)(dt * 1000000.0f + 0.5f);
  cSa1 += us * 29u;
  cSa2 -= us * 47u;
  cSe1 += us * 37u;
  cSe2 += us * 61u;
  cB1 += us * 71u;
  cB2 -= us * 113u;
  cW1 += us * 479u;
  cW2 -= us * 307u;
  cSc += us * 211u;
  cBb1 += us * 89u;
  cBb2 -= us * 53u;
  cBw1 += us * 401u;
  cBw2 -= us * 257u;
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  const int W = FRAME_W, H = FRAME_H;

  // ---- the knobs, as integers
  const int scrQ = 512 + clampi(PFMath::ifloor(screenK * 256.0f + 0.5f), -256, 256);
  const int beta = scrQ < 512 ? scrQ - 256 : 256;  // how much of the blade layer has grown in
  const int delta = scrQ > 512 ? scrQ - 512 : 0;   // how far the layers have swung to the diagonal
  const int NQ = NTAB[clampi(PFMath::ifloor((finsK - 1.0f) * 64.0f + 0.5f), 0, 192)];
  const int rq = clampi(PFMath::ifloor(rippleK * 1024.0f + 0.5f), 0, 1024);
  const int vq = clampi(PFMath::ifloor(depthK * 256.0f + 0.5f), -256, 256);
  const int Dq = DTAB[(vq + 256) >> 1];  // the depth in Q8 LED, 2 to 30, 7.6 at the opening

  // ---- the sun: its bearing and height in steps, and the wall's colour from its height
  const int az = ((64 * SIN[cSa1 >> 22] + 20 * SIN[cSa2 >> 22]) >> 14) + 10;
  const int el = 92 + ((36 * SIN[cSe1 >> 22] + 10 * SIN[cSe2 >> 22]) >> 14);
  const int tq = TANQ[az & 1023];  // how far a ray moves across for each unit of depth
  int gq = (TANQ[el & 1023] * SECQ[az & 1023]) >> 8;  // and down
  gq = gq > 410 ? 410 : gq;
  const int eq = clampi(((el - 46) * 256) / 92, 0, 256);
  int suW[3], suF[3];
  for (int c = 0; c < 3; c++) {
    suW[c] = SUW0[c] + (((SUW1[c] - SUW0[c]) * eq) >> 8);
    suF[c] = SUF0[c] + (((SUF1[c] - SUF0[c]) * eq) >> 8);
  }

  // ---- the two sets of slats: direction, pitch, size, and the sun as they see it
  const int gA = (delta * 128) >> 8;
  const int CXA = SIN[(gA + 256) & 1023] >> 6, CYA = SIN[gA & 1023] >> 6;
  const int gB = 256 + gA;
  const int CXB = SIN[(gB + 256) & 1023] >> 6, CYB = SIN[gB & 1023] >> 6;
  const int cOffA = CXA < 0 ? -63 * CXA : 0, cOffB = CXB < 0 ? -63 * CXB : 0;
  const int tauA = clampi((tq * CXA - gq * CYA) >> 8, -486, 486);
  const int tauB = clampi((tq * CXB - gq * CYB) >> 8, -486, 486);
  const bool nf2 = beta > 0;
  const int pA = 4194304 / NQ;
  const int pB = (pA * (563 - ((delta * 307) >> 8))) >> 8;
  const int thickA = (pA * 77) >> 8 < 300 ? (pA * 77) >> 8 : 300;
  const int penMax = 128 + ((Dq * 18) >> 8), penMin = 100;

  // ---- how the slats turn: the common swing, a wave along the set, a wobble of each one's own
  const int cap = (NQ * 102) >> 8;  // no more than a wave to every two and a half fins
  int s1 = (rq * 256) / 717;
  s1 = s1 > 256 ? 256 : s1;
  int nuQ = 102 + ((922 * s1) >> 8);
  nuQ = nuQ > cap ? cap : nuQ;
  int s2 = (rq * 256) / 123;
  s2 = s2 > 256 ? 256 : s2;
  const int waveAmp = (156 * RAMP[s2]) >> 8;
  const int scAmp = (250 * RAMP[clampi(((rq - 666) * 256) / 358, 0, 256)]) >> 8;
  const int baseA = -75 + ((130 * FLAT[cB1 >> 22] + 20 * SIN[cB2 >> 22]) >> 14);
  const int baseB = 75 - ((130 * FLAT[cBb1 >> 22] + 20 * SIN[cBb2 >> 22]) >> 14);
  const int vmaxA = ((63 * (CXA < 0 ? -CXA : CXA) + 127 * CYA) >> 8) + (cOffA >> 8) + 3;
  const int vmaxB = ((63 * (CXB < 0 ? -CXB : CXB) + 127 * CYB) >> 8) + (cOffB >> 8) + 3;
  SetParams oA;
  oA.p = pA;
  oA.chord = (pA * 168) >> 8;
  oA.thick = thickA;
  oA.psi = ATAN[tauA + 512];
  oA.pen = penMax;
  oA.vmax = vmaxA < 146 ? vmaxA : 146;
  oA.base = baseA;
  oA.waveAmp = waveAmp;
  oA.nuQ = nuQ;
  oA.shNu = 12;
  oA.cW1 = cW1;
  oA.cW2 = cW2;
  oA.scAmp = (uint32_t)scAmp;
  oA.cSc = cSc;
  oA.salt = 0;
  buildSet(famA, oA);
  if (nf2) {
    SetParams oB;
    oB.p = pB;
    oB.chord = (((pB * 128) >> 8) * beta) >> 8;
    oB.thick = (thickA * beta) >> 8;
    oB.psi = ATAN[tauB + 512];
    oB.pen = penMax;
    oB.vmax = vmaxB < 146 ? vmaxB : 146;
    oB.base = baseB;
    oB.waveAmp = waveAmp;
    oB.nuQ = nuQ;
    oB.shNu = 13;
    oB.cW1 = cBw1;
    oB.cW2 = cBw2;
    oB.scAmp = (uint32_t)scAmp;
    oB.cSc = cSc;
    oB.salt = 0x5bd1e995u;
    buildSet(famB, oB);
  }

  // ---- the rows: where each LED's ray from the sun crossed the screen, how soft its shadow, and what colour wall or floor it lands on
  const int F = 6 + (Dq >> 9);  // rows of floor
  const int yW = H - F;
  const int dxq = (Dq * tq) >> 8;
  const int dgq = (Dq * gq) >> 8;
  for (int y = 0; y < H; y++) {
    int shx, ys, pen, gy;
    if (y < yW) {
      shx = dxq;
      ys = ((y + F) << 8) - dgq;
      pen = penMax;
      gy = y >= yW - 2 ? 140 : 200 + (56 * y) / yW;
    } else {
      const int fr = ((H - y) << 8) / F;
      shx = (dxq * fr) >> 8;
      ys = (127 << 8) - ((dgq * fr) >> 8);
      pen = penMin + (((penMax - penMin) * fr) >> 8);
      gy = 256;
    }
    const int k = 8388608 / pen;
    kq[y] = k;
    rt[y] = y < yW ? RAMP[clampi(128 + ((clampi(ys - (TB << 8), -1500, 1500) * k) >> 16), 0, 256)] : 255;
    rowLA[y] = ((shx * CXA + ys * CYA) >> 8) + cOffA + (OFF << 8);
    rowVA[y] = y * CYA + cOffA + (OFF << 8);
    rowLB[y] = ((shx * CXB + ys * CYB) >> 8) + cOffB + (OFF << 8);
    rowVB[y] = y * CYB + cOffB + (OFF << 8);
    const int* sh = y < yW ? SHW : SHF;
    const int* s0 = y < yW ? suW : suF;
    for (int c = 0; c < 3; c++) {
      rowSH[y * 3 + c] = (int16_t)((sh[c] * gy) >> 8);
      rowDF[y * 3 + c] = (int16_t)(((s0[c] - sh[c]) * gy) >> 8);
    }
  }
  for (int x = 0; x < W; x++) {
    xcA[x] = x * CXA;
    xcB[x] = x * CXB;
  }

  // ---- the LEDs
  const int16_t* sdA = famA.sd;
  const uint8_t* covA = famA.cov;
  const uint8_t* colA = famA.col;
  const int16_t* sdB = famB.sd;
  const uint8_t* covB = famB.cov;
  const uint8_t* colB = famB.col;
  for (int y = 0; y < H; y++) {
    if (y < TB) {
      for (int x = 0; x < W; x++) PFCanvas::setPixel(x, y, BEAM[y * 3], BEAM[y * 3 + 1], BEAM[y * 3 + 2]);
      continue;
    }
    const int lA = rowLA[y], vA = rowVA[y], lB = rowLB[y], vB = rowVB[y], q = kq[y], rty = rt[y];
    const int sr = rowSH[y * 3], sg = rowSH[y * 3 + 1], sb = rowSH[y * 3 + 2];
    const int dr = rowDF[y * 3], dg = rowDF[y * 3 + 1], db = rowDF[y * 3 + 2];
    for (int x = 0; x < W; x++) {
      int cc = xcA[x] + vA;
      int i = cc >> 8;
      const int c0 = covA[i];
      const int ca = c0 + (((covA[i + 1] - c0) * (cc & 255)) >> 8);
      int r, g, b;
      if (ca >= 255) {
        const int n = ((cc + 128) >> 8) * 3;
        r = colA[n];
        g = colA[n + 1];
        b = colA[n + 2];
      } else {
        int cb = 0;
        if (nf2) {
          cc = xcB[x] + vB;
          const int ib = cc >> 8;
          const int b0 = covB[ib];
          cb = b0 + (((covB[ib + 1] - b0) * (cc & 255)) >> 8);
        }
        if (cb >= 255) {
          const int n = ((cc + 128) >> 8) * 3;
          r = colB[n];
          g = colB[n + 1];
          b = colB[n + 2];
        } else {
          cc = xcA[x] + lA;
          i = cc >> 8;
          int s0 = sdA[i];
          int u = 128 + (((s0 + (((sdA[i + 1] - s0) * (cc & 255)) >> 8)) * q) >> 16);
          int L = RAMP[u < 0 ? 0 : u > 256 ? 256 : u];
          if (nf2) {
            cc = xcB[x] + lB;
            i = cc >> 8;
            s0 = sdB[i];
            u = 128 + (((s0 + (((sdB[i + 1] - s0) * (cc & 255)) >> 8)) * q) >> 16);
            L = (L * RAMP[u < 0 ? 0 : u > 256 ? 256 : u]) >> 8;
          }
          if (rty < 255) L = (L * rty) >> 8;
          r = sr + ((dr * L) >> 8);
          g = sg + ((dg * L) >> 8);
          b = sb + ((db * L) >> 8);
          if (cb > 0) {
            cc = xcB[x] + vB;
            const int n = ((cc + 128) >> 8) * 3;
            r += ((colB[n] - r) * cb) >> 8;
            g += ((colB[n + 1] - g) * cb) >> 8;
            b += ((colB[n + 2] - b) * cb) >> 8;
          }
        }
        if (ca > 0) {
          cc = xcA[x] + vA;
          const int n = ((cc + 128) >> 8) * 3;
          r += ((colA[n] - r) * ca) >> 8;
          g += ((colA[n + 1] - g) * ca) >> 8;
          b += ((colA[n + 2] - b) * ca) >> 8;
        }
      }
      PFCanvas::setPixel(x, y, r, g, b);
    }
  }
  PFCanvas::present();
}
}  // namespace BriseSoleil
