// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Braid Plain
// Author:  patternflow-lab
// Lineage: the cellular braided-river model, discharge shared among the three downstream cells by the slope to a power, sediment moved by stream power, bed raised and lowered where it is not carried on (Brad Murray and Chris Paola, Nature, 1994; the details from memory), the vegetation and flood pulses and the drawing original, pattern round 341
// Twin:    incoming/pattern-study/patterns/braid-plain.js (the JavaScript is the source of truth)
//
// The device's copy of Braid Plain, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
//
// Cost. The river is a 32 by 64 grid of cells of 2 LED. A model step is one
// sweep down the rows, a pass of bank slumping and two small passes for the
// fields the drawing reads, all integer, about 2000 cells a pass, run 20 times
// a second whatever the frame rate; the first update runs 400 steps at once so
// the picture opens as a developed river. After that a LED costs a row blend
// shared with its row (three adds a field) and one read of a 12 KB colour
// table that setup() builds from PFMem. No libm call runs after setup(),
// nothing is allocated after it, and the statics come to about 20 KB. Every
// sum is an integer, so this and the JavaScript run the same river and the
// random draws (one per bed bump, one per flood, one per cell at the start)
// are taken in the same order.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace BraidPlain {
const char* NAME = "Braid Plain";
const char* const KNOB_LABELS[4] = {"Bedload", "Anchor", "Floods", "Valley"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int NX = 32;
constexpr int NY = 64;
constexpr int N = NX * NY;

constexpr int32_t STEP_US = 50000;
constexpr int S0 = 512;
constexpr int DIAG = 181;
constexpr int ZREP = 1400;
constexpr int LAM = 48;
constexpr int M256 = 384;
constexpr int KT = 20;
constexpr int QN = 480;
constexpr int QWET = 9;
constexpr int DMAX = 160;
constexpr int NOISE = 8;
constexpr int NOISE_AMP = 48;
constexpr int BLOCK_AMP = 1000;
constexpr int MIX_U = 96;
constexpr int INIT_AMP = 1024;
constexpr int WARM = 400;
constexpr int VMASK = 3;
constexpr int VKILL = 6;
constexpr int HOLD = 245;
constexpr int VZ = 8;
constexpr int AGG_NEG = 16;
constexpr int AGG_POS = 24;
constexpr int SKEW_MAX = 200;
constexpr int FLOOD_BASE = 40;
constexpr int FLOOD_MIN = 10;
constexpr int AMP_MIN = 150;
constexpr int AMP_MAX = 650;
constexpr int CF = 300;
constexpr int MODEC = 24;
constexpr int DMK = 14;
constexpr int SHK = 16;
constexpr int DEAD = 4;
constexpr int FCAP = 40;
constexpr int E256 = 384;
constexpr int E_SPAN = 0;
constexpr int BASE_LO = 150;
constexpr int BASE_HI = 330;

// knobs, opening where the Lab opens them
float bedload = 0.0f;
float anchor = 2.0f;
float floods = 0.0f;
float valley = 0.06f;

uint16_t PA[3][256];
uint16_t PW[256];
int8_t FQ[256];
uint16_t QM[256];
uint8_t PULSE[256];
uint8_t* TAB = nullptr;  // 32 x 8 x 16 colours, 12 KB from PFMem

int16_t z[N];
uint16_t qf[N];
uint8_t veg[N];
uint8_t mo[N];
int8_t fq[N];
uint8_t sh[N];
int32_t qa[NX], qb[NX], sa[NX], sb[NX], qw[NX], sw[NX];

int curE = -1;
int vcap = 0, aggAcc = 0, agg16 = 0, holdK = 0, floodK = 0, skewK = 0;
int32_t acc = 0, rem = 0;
bool warm = false;
uint32_t stepNo = 0;
uint32_t p1 = 0x2545f491u, p2 = 0x9e3779b9u;
int fcd = 210, fage = 255, famp = 0;

inline int isqrt(int n) {
  int r = 0, b = 1 << 28;
  while (b > n) b >>= 2;
  while (b) {
    if (n >= r + b) {
      n -= r + b;
      r = (r >> 1) + b;
    } else {
      r >>= 1;
    }
    b >>= 2;
  }
  return r;
}

inline int wave(uint32_t p) {
  int u = (int)(p >> 23);
  u = u < 256 ? u : 511 - u;
  return (u * u * (765 - 2 * u)) >> 16;
}

void setQM(int m256) {
  const int a = m256 >> 8, f = m256 & 255;
  for (int i = 0; i < 256; i++) {
    const int p1v = i * 255, p2v = i * i, p3v = (i * i * i) / 255;
    const int A = a == 0 ? p1v : p2v, B = a == 0 ? p2v : p3v;
    QM[i] = (uint16_t)((A * (256 - f) + B * f) >> 8);
  }
}

void setPower(int e256) {
  const int a = e256 >> 8, f = e256 & 255;
  const uint16_t* A = PA[a];
  const uint16_t* B = PA[a < 2 ? a + 1 : 2];
  for (int i = 0; i < 256; i++) PW[i] = (uint16_t)((A[i] * (256 - f) + B[i] * f) >> 8);
}

void buildFQ() {
  for (int i = 0; i < 256; i++) {
    if (i < QWET) {
      FQ[i] = 0;
      continue;
    }
    const int v = 1 + isqrt((i - QWET) * CF);
    FQ[i] = (int8_t)(v > 127 ? 127 : v);
  }
}

void setup() {
  for (int i = 0; i < 256; i++) {
    const int s = i > 0 ? 1 : 0;
    int v0 = (int)(((int64_t)i * 65535) / 255);
    int v1 = (int)(((int64_t)i * i * 65535) / 65025);
    int v2 = (int)(((int64_t)i * i * i * 65535) / 16581375);
    PA[0][i] = (uint16_t)(v0 > s ? v0 : s);
    PA[1][i] = (uint16_t)(v1 > s ? v1 : s);
    PA[2][i] = (uint16_t)(v2 > s ? v2 : s);
  }
  for (int i = 0; i < 256; i++) {
    int v;
    if (i < 30) {
      const int u = (i * 255) / 30;
      v = (u * u * (765 - 2 * u)) / 65025;
    } else {
      const int u = i - 30;
      v = (255 * 225 * 225) / ((225 + u * 2) * (225 + u * 2));
    }
    PULSE[i] = (uint8_t)(i > 215 ? (v * (255 - i)) / 40 : v);
  }
  // colours: damp or dry ground by moisture and roots and light, water by depth and light
  if (!TAB) TAB = (uint8_t*)PFMem::alloc(32 * 8 * 16 * 3);
  if (!TAB) return;
  static const int GRAVEL[3] = {234, 224, 196}, SANDW[3] = {172, 154, 124}, OLIVE[3] = {98, 110, 58},
                   SHALLOW[3] = {40, 156, 166}, DEEP[3] = {3, 60, 86};
  for (int f = 0; f < 32; f++)
    for (int v = 0; v < 8; v++)
      for (int s = 0; s < 16; s++) {
        int col[3];
        if (f < 16) {
          const int moist = f >= 8 ? ((15 - f) * 255) / 7 : 255;
          const int vw = v < 3 ? 0 : ((((v - 2) * 255) / 5) * 200) / 255;
          const int mult = 150 + s * 14;
          for (int c = 0; c < 3; c++) {
            int x = GRAVEL[c] + (((SANDW[c] - GRAVEL[c]) * moist) >> 8);
            x = x + (((OLIVE[c] - x) * vw) >> 8);
            x = (x * mult) >> 8;
            col[c] = x > 255 ? 255 : x;
          }
        } else {
          const int d = f - 16;
          const int t = (d * 255) / 15;
          const int mult = 205 + s * 7;
          for (int c = 0; c < 3; c++) {
            int x = SHALLOW[c] + (((DEEP[c] - SHALLOW[c]) * t) >> 8);
            if (d < 3) x = SANDW[c] + (((x - SANDW[c]) * (100 + d * 52)) >> 8);
            x = (x * mult) >> 8;
            col[c] = x > 255 ? 255 : x;
          }
        }
        const int k = ((f << 7) | (v << 4) | s) * 3;
        TAB[k] = (uint8_t)col[0];
        TAB[k + 1] = (uint8_t)col[1];
        TAB[k + 2] = (uint8_t)col[2];
      }
}

// one step of the river: flood stage, the sweep down the rows, bed bumps,
// the mean bed put back, bank slumping, and the fields the drawing reads
void step() {
  stepNo++;
  p1 += (uint32_t)STEP_US * 181u;
  p2 += (uint32_t)STEP_US * 109u;

  if (fcd > 0) {
    fcd--;
  } else {
    const uint32_t r = esp_random();
    fage = 0;
    famp = AMP_MIN + (((AMP_MAX - AMP_MIN) * floodK) >> 8);
    famp = (famp * (180 + (int)((r >> 24) >> 1))) >> 8;
    const int gap = FLOOD_BASE - (((FLOOD_BASE - FLOOD_MIN) * floodK) >> 8);
    fcd = (gap * 20 * (128 + (int)((r >> 8) & 255))) >> 8;
  }
  const int fshape = fage < 255 ? PULSE[fage] : 0;
  if (fage < 255) fage++;
  const int slow = 256 + (((wave(p1) - 128) * 40) >> 8) + (((wave(p2) - 128) * 30) >> 8);
  const int fl = (slow * (256 + ((famp * fshape) >> 8))) >> 8;
  const int qtot = (((NX * QN * fl) >> 8) * (BASE_LO + ((floodK * (BASE_HI - BASE_LO)) >> 8))) >> 8;

  int tw = 0;
  for (int x = 0; x < NX; x++) tw += qw[x];
  const int share = qtot >> 5;
  for (int x = 0; x < NX; x++) {
    const int wq = tw > 0 ? (qtot * ((qw[x] * 4096) / tw)) >> 12 : share;
    qa[x] = (wq * (256 - MIX_U) + share * MIX_U) >> 8;
    sa[x] = sw[x];
    qw[x] = 0;
    sw[x] = 0;
  }

  aggAcc += agg16;
  const int agg = aggAcc >> 4;
  aggAcc -= agg << 4;

  int sumd = 0;
  const int skew = skewK;
  for (int y = 0; y < NY; y++) {
    const int bn = (y + 1 == NY ? 0 : y + 1) * NX;
    const int base = y * NX;
    for (int x = 0; x < NX; x++) {
      qb[x] = 0;
      sb[x] = 0;
    }
    for (int x = 0; x < NX; x++) {
      const int i = base + x;
      const int Q = qa[x];
      const int qi = Q >> 6;
      qf[i] = (uint16_t)(Q > 65535 ? 65535 : Q);
      const int surf = z[i];
      const int xl = (x + NX - 1) & (NX - 1), xr = (x + 1) & (NX - 1);
      int sL = surf - z[bn + xl] + S0;
      int sC = surf - z[bn + x] + S0;
      int sR = surf - z[bn + xr] + S0;
      sL = ((sL * DIAG) >> 8) + skew;
      sR = ((sR * DIAG) >> 8) - skew;
      sL = sL > 0 ? (sL > 8191 ? 8191 : sL) : 0;
      sC = sC > 0 ? (sC > 8191 ? 8191 : sC) : 0;
      sR = sR > 0 ? (sR > 8191 ? 8191 : sR) : 0;
      const int wL = PW[sL > 4095 ? 255 : sL >> 4], wC = PW[sC > 4095 ? 255 : sC >> 4], wR = PW[sR > 4095 ? 255 : sR >> 4];
      const int tot = wL + wC + wR;
      int qL, qC, qR;
      if (tot == 0) {
        qL = 0;
        qR = 0;
        qC = Q;
        sC = 0;
      } else {
        qL = (((Q >> 3) * wL) / tot) << 3;
        qR = (((Q >> 3) * wR) / tot) << 3;
        qC = Q - qL - qR;
      }
      qb[xl] += qL;
      qb[x] += qC;
      qb[xr] += qR;
      // sediment: stream power, less where roots hold the bed
      const int vr = veg[i] > 127 ? 255 : veg[i] << 1;
      const int er = 256 - ((HOLD * holdK * vr) >> 16);
      int oL = (QM[(qL >> 4) > 255 ? 255 : (qL >> 4)] * sL) >> 10;
      int oC = (QM[(qC >> 4) > 255 ? 255 : (qC >> 4)] * sC) >> 10;
      int oR = (QM[(qR >> 4) > 255 ? 255 : (qR >> 4)] * sR) >> 10;
      oL = oL > 0 ? ((oL > 65535 ? 65535 : oL) * KT * er) >> 20 : 0;
      oC = oC > 0 ? ((oC > 65535 ? 65535 : oC) * KT * er) >> 20 : 0;
      oR = oR > 0 ? ((oR > 65535 ? 65535 : oR) * KT * er) >> 20 : 0;
      sb[xl] += oL;
      sb[x] += oC;
      sb[xr] += oR;
      int dz = sa[x] - (oL + oC + oR);
      if (qi >= QWET) dz += agg;
      dz = dz > DMAX ? DMAX : dz < -DMAX ? -DMAX : dz;
      sumd += dz;
      const int zn = z[i] + dz;
      z[i] = (int16_t)(zn > 32000 ? 32000 : zn < -32000 ? -32000 : zn);
      // roots grow on dry ground and are torn out by flow; damp sand fades
      if (qi >= QWET) {
        const int v = veg[i] - VKILL;
        veg[i] = (uint8_t)(v < 0 ? 0 : v);
        mo[i] = 255;
      } else {
        if ((stepNo & VMASK) == 0 && veg[i] < vcap) veg[i]++;
        mo[i] = (uint8_t)(mo[i] > MODEC ? mo[i] - MODEC : 0);
      }
    }
    for (int x = 0; x < NX; x++) {
      sa[x] = sb[x];
      qa[x] = qb[x];
    }
  }
  for (int x = 0; x < NX; x++) {
    qw[x] = qa[x];
    sw[x] = sa[x];
  }

  // bumps in the bed, a block where there is water
  for (int k = 0; k < NOISE; k++) {
    const uint32_t r = esp_random();
    const int c = (int)(r >> 21);
    const int d = (qf[c] >> 6) >= QWET ? (int)((((r >> 8) & 255) * BLOCK_AMP) >> 8) : (((int)(r & 255) - 128) * NOISE_AMP) >> 7;
    z[c] = (int16_t)(z[c] + d);
    sumd += d;
  }

  // keep the mean bed where it was
  rem += sumd;
  const int shift = rem >> 11;
  rem -= shift << 11;
  if (shift != 0)
    for (int i = 0; i < N; i++) z[i] = (int16_t)(z[i] - shift);

  // banks slump sideways toward the angle of repose; roots let a bank stand higher
  for (int y = 0; y < NY; y++) {
    const int base = y * NX;
    for (int x = 0; x < NX; x++) {
      const int i = base + x, j = base + ((x + 1) & (NX - 1));
      const int d = z[i] - z[j];
      const int ad = d < 0 ? -d : d;
      if (ad > ZREP) {
        const int hv = veg[i] > veg[j] ? veg[i] : veg[j];
        const int lim = ZREP + ((HOLD * holdK * hv * VZ) >> 16);
        if (ad > lim) {
          const int f = ((ad - lim) * LAM) >> 8;
          if (d > 0) {
            z[i] = (int16_t)(z[i] - f);
            z[j] = (int16_t)(z[j] + f);
          } else {
            z[i] = (int16_t)(z[i] + f);
            z[j] = (int16_t)(z[j] - f);
          }
        }
      }
    }
  }

  // the fields the drawing reads: water depth or damp, light from the top
  for (int y = 0; y < NY; y++) {
    const int ym = (y > 0 ? y - 1 : 0) * NX, yp = (y < NY - 1 ? y + 1 : NY - 1) * NX;
    const int base = y * NX;
    for (int x = 0; x < NX; x++) {
      const int i = base + x;
      const int xl = (x + NX - 1) & (NX - 1), xr = (x + 1) & (NX - 1);
      const int qi = qf[i] >> 6;
      const int fw = FQ[qi > 255 ? 255 : qi];
      int dm = (qf[i] >> 5) * DMK;
      dm = dm > mo[i] ? dm : mo[i];
      fq[i] = (int8_t)(fw > 0 ? fw : -1 - ((dm > 255 ? 255 : dm) >> 2));
      const int dv = z[yp + x] - z[ym + x];
      const int dh = z[base + xr] - z[base + xl];
      int g = ((dv * 3 + dh) * SHK) >> 12;
      g = g > DEAD ? g - DEAD : g < -DEAD ? g + DEAD : 0;
      g = g > FCAP ? FCAP : g < -FCAP ? -FCAP : g;
      sh[i] = (uint8_t)(128 + g);
    }
  }
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &bedload, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &anchor, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &floods, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &valley, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!TAB) return;

  const float b = bedload < -1.0f ? -1.0f : bedload > 1.0f ? 1.0f : bedload;
  agg16 = PFMath::ifloor((b < 0.0f ? b * (float)AGG_NEG : b * (float)AGG_POS) + 0.5f);
  if (!warm) {
    setQM(M256);
    buildFQ();
  }
  const int e256 = E256 - PFMath::ifloor(b * (float)E_SPAN + 0.5f);
  if (e256 != curE) {
    curE = e256;
    setPower(e256);
  }
  holdK = PFMath::ifloor((anchor < 0.0f ? 0.0f : anchor > 4.0f ? 4.0f : anchor) * 64.0f + 0.5f);
  vcap = holdK > 0 ? 80 + ((holdK * 175) >> 8) : 0;
  floodK = PFMath::ifloor(((floods < -1.0f ? -1.0f : floods > 1.0f ? 1.0f : floods) + 1.0f) * 128.0f + 0.5f);
  skewK = PFMath::ifloor((valley < -1.0f ? -1.0f : valley > 1.0f ? 1.0f : valley) * (float)SKEW_MAX + 0.5f);

  const int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  if (!warm) {
    warm = true;
    for (int i = 0; i < N; i++) {
      z[i] = (int16_t)((((int)(esp_random() >> 24) - 128) * INIT_AMP) >> 7);
      veg[i] = (uint8_t)vcap;
    }
    for (int i = 0; i < WARM; i++) step();
  }
  acc += us;
  int n = 0;
  while (acc >= STEP_US && n < 4) {
    step();
    acc -= STEP_US;
    n++;
  }
  if (acc > STEP_US) acc = STEP_US;
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!warm || !TAB) {
    PFCanvas::present();
    return;
  }
  int vF[NX], vV[NX], vS[NX];
  for (int y = 0; y < H; y++) {
    const int cy = y >> 1;
    int ny = (y & 1) ? cy + 1 : cy - 1;
    ny = ny < 0 ? 0 : ny > NY - 1 ? NY - 1 : ny;
    const int r0 = cy * NX, r1 = ny * NX;
    for (int c = 0; c < NX; c++) {
      vF[c] = 3 * fq[r0 + c] + fq[r1 + c];
      vV[c] = 3 * veg[r0 + c] + veg[r1 + c];
      vS[c] = 3 * sh[r0 + c] + sh[r1 + c];
    }
    for (int x = 0; x < W; x++) {
      const int c = x >> 1;
      const int nx = (x & 1) ? (c + 1) & (NX - 1) : (c + NX - 1) & (NX - 1);
      const int F = (3 * vF[c] + vF[nx]) >> 4;
      const int V = (3 * vV[c] + vV[nx]) >> 4;
      const int S = (3 * vS[c] + vS[nx]) >> 4;
      int fi = (F + 128) >> 3;
      fi = fi < 0 ? 0 : fi > 31 ? 31 : fi;
      const int k = ((fi << 7) | ((V >> 5) << 4) | (S >> 4)) * 3;
      PFCanvas::setPixel(x, y, TAB[k], TAB[k + 1], TAB[k + 2]);
    }
  }
  PFCanvas::present();
}
}  // namespace BraidPlain
