// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Z-Fight
// Author:  patternflow-lab
// Lineage: z-fighting and the depth buffer's hyperbolic 1/z mapping, with the linear W-buffer as its alternative (names and mappings from memory); the tilted floors, the wandering pivot, the swell and the drawing original, pattern round 342
// Twin:    incoming/pattern-study/patterns/z-fight.js (the JavaScript is the source of truth)
//
// The device's copy of Z-Fight, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. A LED is integer arithmetic. The two floors' w steps along a row by one
// add each, and the swells, the soft shadows and the depth of both floors are
// worked out at every eighth LED of a row, with the LEDs between taking a
// straight line from one point to the next. The reciprocals the Fold mapping
// needs come from a 1024-entry table, so there is no division after setup().
// A LED costs three multiplies, and eleven where a stair is narrow enough to
// blend. No libm call runs after setup(), nothing is allocated, and the
// statics come to about 6.5 KB. The clocks are 32-bit integers that wrap by
// themselves.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace ZFight {
const char* NAME = "Z-Fight";
const char* const KNOB_LABELS[4] = {"Bits", "Near", "Gap", "Fold"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

// knobs, opening where the Lab opens them pulled into their ranges
float bitsK = 4.0f;
float nearK = 2.0f;
float gapK = 0.2f;
float foldK = 0.06f;

int16_t SIN[1024];      // Q14, 1024 steps a turn
uint32_t RC[1024];      // 2^24 / w for a w in Q14 by its top eleven bits

// the colours: ground A, ground B, a tie, the dark beyond the far plane
const int CA0[3] = {0, 138, 130}, CA1[3] = {0, 104, 138};
const int CB0[3] = {222, 84, 60}, CB1[3] = {222, 58, 104};
const int CX0[3] = {248, 228, 178}, CX1[3] = {248, 212, 212};
const int BG[3] = {10, 8, 34};

// the knobs as the picture reads them
int bitsI = 4, n12 = 1556, g12 = 819, f12 = 246;

// the clocks, turns in 32 bits
uint32_t cY1, cY2, cP, cR, cOx, cOz, cTA, cTB, cWa1, cWa2, cWb1, cPa1, cPa2, cPb1;
uint32_t cEA, cEB, cOf, cH, cPu, cPv, cL, cCa, cCb, cCx, cMA, cMB, cSd1, cSd2, cSp1, cSp2;

// the depth at the lattice points of the row above, for the edge test
int32_t pdA[9];
int32_t pdB[9];

// a phase in 32-bit turns to a sine or cosine in Q14, interpolated between table steps
inline int sinq(uint32_t ph) {
  const int i = (int)(ph >> 22), f = (int)((ph >> 6) & 0xffffu);
  const int a = SIN[i];
  return a + (((SIN[(i + 1) & 1023] - a) * f) >> 16);
}
inline int cosq(uint32_t ph) { return sinq(ph + 0x40000000u); }

// 2^24 / w for a w of 256 or more, no division
inline int rcp(int w) {
  const int e = 31 - __builtin_clz((uint32_t)w);
  return (int)(RC[(((uint32_t)w << (31 - e)) >> 21) & 1023u] >> e);
}

void setup() {
  for (int i = 0; i < 1024; i++)
    SIN[i] = (int16_t)PFMath::ifloor(sinf((float)i * (TWO_PI / 1024.0f)) * 16384.0f + 0.5f);
  for (int i = 0; i < 1024; i++) RC[i] = (uint32_t)(17179869184ULL / (uint64_t)(1024 + i));
  cY1 = 0xeaa52ed0u; cY2 = 0x89c933efu; cP = 0x78aed082u; cR = 0x611555f9u; cOx = 0x10168704u; cOz = 0x36c36693u;
  cTA = 0xe394bad6u; cTB = 0x4c53b43du; cWa1 = 0x10746878u; cWa2 = 0xa7b01177u; cWb1 = 0x9bf4406au; cPa1 = 0xc3da74c1u;
  cPa2 = 0x9fe4c72cu; cPb1 = 0xf5b4989bu; cEA = 0x928b753eu; cEB = 0xb1489b85u; cOf = 0x5b12d720u; cH = 0x603a9fffu;
  cPu = 0x1b0fad52u; cPv = 0xc84b6c89u; cL = 0x0ee30c54u; cCa = 0xa9140ba3u; cCb = 0xf2017ca6u; cCx = 0x4a626bcdu;
  cMA = 0xc1671ac8u; cMB = 0xc0deff87u; cSd1 = 0xd5c0b73au; cSd2 = 0xc4e35d51u; cSp1 = 0xf011f67cu; cSp2 = 0xa7a9dfabu;
  for (int k = 0; k < 9; k++) {
    pdA[k] = 0;
    pdB[k] = 0;
  }
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &bitsK, 4.0f, 8.0f, 4.0f / 48.0f);
  PFParams::apply(input, 1, &nearK, 0.5f, 3.0f, 2.5f / 48.0f);
  PFParams::apply(input, 2, &gapK, 0.2f, 1.0f, 0.8f / 48.0f);
  PFParams::apply(input, 3, &foldK, 0.0f, 1.0f, 1.0f / 48.0f);
  int b = PFMath::ifloor(bitsK + 0.5f);
  bitsI = b < 4 ? 4 : b > 8 ? 8 : b;
  const float nv = nearK < 0.5f ? 0.5f : nearK > 3.0f ? 3.0f : nearK;
  n12 = PFMath::ifloor(nv * 778.0f + 0.5f);
  const float gv = gapK < 0.2f ? 0.2f : gapK > 1.0f ? 1.0f : gapK;
  g12 = PFMath::ifloor(gv * 4096.0f + 0.5f);
  const float fv = foldK < 0.0f ? 0.0f : foldK > 1.0f ? 1.0f : foldK;
  f12 = PFMath::ifloor(fv * 4096.0f + 0.5f);

  const uint32_t us = (uint32_t)(dt * 1000000.0f + 0.5f);
  cY1 += us * 61u;
  cY2 += us * 131u;
  cP += us * 53u;
  cR += us * 41u;
  cOx += us * 101u;
  cOz += us * 67u;
  cTA += us * 57u;
  cTB -= us * 137u;
  cWa1 += us * 29u;
  cWa2 += us * 37u;
  cWb1 -= us * 31u;
  cPa1 += us * 83u;
  cPa2 -= us * 71u;
  cPb1 += us * 109u;
  cEA += us * 89u;
  cEB -= us * 97u;
  cOf += us * 103u;
  cH += us * 107u;
  cPu += us * 49u;
  cPv -= us * 59u;
  cL += us * 25u;
  cCa += us * 35u;
  cCb -= us * 45u;
  cCx += us * 55u;
  cMA += us * 127u;
  cMB -= us * 113u;
  cSd1 += us * 17u;
  cSd2 -= us * 13u;
  cSp1 += us * 73u;
  cSp2 -= us * 79u;
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  const int H = FRAME_H;
  const int S = 1 << bitsI;

  // the colours drift slowly between two shades each, on clocks of their own
  const int wa = (sinq(cCa) + 16384) >> 7, wb = (sinq(cCb) + 16384) >> 7, wx = (sinq(cCx) + 16384) >> 7;
  int CA[3], CB[3], CX[3];
  for (int c = 0; c < 3; c++) {
    CA[c] = CA0[c] + (((CA1[c] - CA0[c]) * wa) >> 8);
    CB[c] = CB0[c] + (((CB1[c] - CB0[c]) * wb) >> 8);
    CX[c] = CX0[c] + (((CX1[c] - CX0[c]) * wx) >> 8);
  }

  // the depth buffer: w = 1/z in Q14 from 1/far to 1/near, a straight line in w or in z, Fold between
  const int oh = 16384 + (sinq(cH) >> 2);
  const int nh = (n12 * oh) >> 14;
  const int WLO = 273;
  const int WHI = 67108864 / nh;
  const int NT = nh >> 2;
  const int KL = (int)(((int64_t)S * 16384 * 4096) / (245760 - nh));
  // d = (1 - Fold) * the straight line in w + Fold * the straight line in z, each share folded into its constants
  const int CS = ((S << 8) * (4096 - f12)) >> 12;
  const int BH = ((int)(((int64_t)S * 256 * 16384) / WHI) * (4096 - f12)) >> 12;
  const int KF = (KL * f12) >> 12;

  // the camera
  const uint32_t yaw = (uint32_t)sinq(cY1) * 37550u + (uint32_t)sinq(cY2) * 18775u;
  const uint32_t pit = 620000000u + (uint32_t)sinq(cP) * 5841u;
  const uint32_t rol = (uint32_t)sinq(cR) * 4172u;
  const int ox6 = (sinq(cOx) * 160) >> 14;
  const int oz6 = (sinq(cOz) * 96) >> 14;
  const int cy = cosq(yaw), sy = sinq(yaw), cp = cosq(pit), sp = sinq(pit), cr = cosq(rol), sr = sinq(rol);
  const int fx = (sy * cp) >> 14, fz = (cy * cp) >> 14;
  const int r0x = cy, r0z = -sy;
  const int u0x = (sp * sy) >> 14, u0y = cp, u0z = (sp * cy) >> 14;
  const int rtx = (r0x * cr + u0x * sr) >> 14, rty = -((u0y * sr) >> 14), rtz = (r0z * cr + u0z * sr) >> 14;
  const int upx = (-r0x * sr + u0x * cr) >> 14, upy = -((u0y * cr) >> 14), upz = (-r0z * sr + u0z * cr) >> 14;
  const int hXx = (rtx * 64) / 124, hXy = (rty * 64) / 124, hXz = (rtz * 64) / 124;
  const int hYx = (upx * 64) / 124, hYy = (upy * 64) / 124, hYz = (upz * 64) / 124;
  const int rx0 = (fx << 6) - 63 * hXx + 127 * hYx;
  const int ry0 = (sp << 6) - 63 * hXy + 127 * hYy;
  const int rz0 = (fz << 6) - 63 * hXz + 127 * hYz;

  // the two planes, each through the point the panel's middle looks at, the second leaning a little further than the first
  const int tlA = (3600 * (12288 + (sinq(cMA) >> 2))) >> 14;
  const int tlD = ((100 + ((((5800 * g12) >> 12) * g12) >> 12)) * (12288 + (sinq(cMB) >> 2))) >> 14;
  const int sxA = (tlA * cosq(cTA)) >> 14, szA = (tlA * sinq(cTA)) >> 14;
  const int sxB = sxA + ((tlD * cosq(cTB)) >> 14), szB = szA + ((tlD * sinq(cTB)) >> 14);
  const int kg = 900 + ((((g12 * g12) >> 12) * 3) >> 2);
  const int cB = (((((g12 * g12) >> 12) * 3277) >> 12) * sinq(cOf)) >> 14;
  const int pu = (sinq(cPu) * 6554) >> 14, pv = (sinq(cPv) * 14000) >> 14;
  const int pfx = fx + ((pu * rtx) >> 14) - ((pv * upx) >> 14);
  const int pfz = fz + ((pu * rtz) >> 14) - ((pv * upz) >> 14);
  int pfy = sp + ((pu * rty) >> 14) - ((pv * upy) >> 14);
  pfy = pfy < 3277 ? 3277 : pfy;
  const int tc = (oh * 16384) / pfy;
  const int nA0 = oh + ((tc * ((sxA * pfx + szA * pfz) >> 14)) >> 14);
  const int nB0 = oh - cB + ((tc * ((sxB * pfx + szB * pfz) >> 14)) >> 14);
  const int nLo = (oh * 13926) >> 14, nHi = (oh * 20480) >> 14;
  const int nA = nA0 < nLo ? nLo : nA0 > nHi ? nHi : nA0;
  int nB = nA + (nB0 - nA0);
  nB = nB < 6554 ? 6554 : nB;
  const int invA = 268435456 / nA, invB = 268435456 / nB;
  const int dAx = 2 * hXy + ((sxA * 2 * hXx + szA * 2 * hXz) >> 14);
  const int dBx = 2 * hXy + ((sxB * 2 * hXx + szB * 2 * hXz) >> 14);
  const int dAy = -2 * hYy + ((sxA * -2 * hYx + szA * -2 * hYz) >> 14);
  const int dBy = -2 * hYy + ((sxB * -2 * hYx + szB * -2 * hYz) >> 14);
  const int rowDA = ry0 + ((sxA * (rx0 >> 6) + szA * (rz0 >> 6)) >> 8);
  const int rowDB = ry0 + ((sxB * (rx0 >> 6) + szB * (rz0 >> 6)) >> 8);
  // w is D over N, affine in the LED as well: kept in Q22 and stepped by adding
  const int dWAx = (int)(((int64_t)dAx * invA) >> 12), dWBx = (int)(((int64_t)dBx * invB) >> 12);
  const int dWAy = (int)(((int64_t)dAy * invA) >> 12), dWBy = (int)(((int64_t)dBy * invB) >> 12);
  int rowWA = (int)(((int64_t)rowDA * invA) >> 12), rowWB = (int)(((int64_t)rowDB * invB) >> 12);

  // the swell: two waves on the ground both floors share and one more on the second floor
  const int kA1x = (66560 * cosq(cWa1)) >> 14, kA1z = (66560 * sinq(cWa1)) >> 14;
  const int kA2x = (38400 * cosq(cWa2)) >> 14, kA2z = (38400 * sinq(cWa2)) >> 14;
  const int kB1x = (53760 * cosq(cWb1)) >> 14, kB1z = (53760 * sinq(cWb1)) >> 14;
  const int oA1 = (int)(cPa1 >> 22), oA2 = (int)(cPa2 >> 22), oB1 = (int)(cPb1 >> 22);
  const int LX = (cosq(cL) * 5000) >> 14, LZ = (sinq(cL) * 5000) >> 14;
  const int lA1 = (kA1x * LX + kA1z * LZ) >> 14, lA2 = (kA2x * LX + kA2z * LZ) >> 14;
  const int tdA = 250 - (((sxA * LX + szA * LZ) >> 14) >> 6), tdB = 250 - (((sxB * LX + szB * LZ) >> 14) >> 6);
  // broad soft shadows drifting over both floors
  const int kS1x = (26000 * cosq(cSd1)) >> 14, kS1z = (26000 * sinq(cSd1)) >> 14;
  const int kS2x = (17000 * cosq(cSd2)) >> 14, kS2z = (17000 * sinq(cSd2)) >> 14;
  const int oS1 = (int)(cSp1 >> 22), oS2 = (int)(cSp2 >> 22);

  // what the swell does to w (a factor of 1 + g) and what the light does to the colour (u), worked out at every eighth
  // LED of a row and stepped between
  int gA = 0, gB = 0, uA = 0, uB = 0;
  auto swell = [&](int rx, int ry, int rz, int WpA, int WpB) {
    gA = 0; gB = 0; uA = 0; uB = 0;
    if ((ry >> 6) < 256) return;
    const int Wm = WpA >= 256 ? WpA : WpB;
    int far = (Wm - 400) >> 2;
    if (far <= 0) return;
    far = far > 256 ? 256 : far;
    const int tw = rcp(Wm);
    const int X6 = ox6 + ((tw * (rx >> 6)) >> 18), Z6 = oz6 + ((tw * (rz >> 6)) >> 18);
    const int ps1 = ((X6 * kS1x + Z6 * kS1z) >> 14) + oS1, ps2 = ((X6 * kS2x + Z6 * kS2z) >> 14) + oS2;
    const int sd = (16 + (((SIN[ps1 & 1023] + (SIN[ps2 & 1023] >> 1)) * 14) >> 14)) * far >> 8;
    uA = sd; uB = sd;
    int fade = (Wm - 1000) >> 3;
    if (fade <= 0) return;
    fade = fade > 256 ? 256 : fade;
    const int pa1 = ((X6 * kA1x + Z6 * kA1z) >> 14) + oA1;
    const int pa2 = ((X6 * kA2x + Z6 * kA2z) >> 14) + oA2;
    const int pb1 = ((X6 * kB1x + Z6 * kB1z) >> 14) + oB1;
    const int hA = (((SIN[pa1 & 1023] + ((SIN[pa2 & 1023] * 9830) >> 14)) * 2600) >> 14) * fade >> 8;
    const int hB = hA + ((((((SIN[pb1 & 1023] * 2600) >> 14) * fade >> 8) * kg) >> 12));
    gA = hA + ((hA * hA) >> 14);
    gB = hB + ((hB * hB) >> 14);
    const int sl = (((((SIN[(pa1 + 256) & 1023] * lA1) >> 14) + (((SIN[(pa2 + 256) & 1023] * lA2) >> 14) * 9830 >> 14)) * fade >> 8) >> 9);
    uA += sl;
    uB += sl;
  };

  // a lattice point: the swell, w with the swell in it, and the depth each plane has there. The depth between two
  // points is a straight line from one to the next.
  int w2A = 0, w2B = 0, dA = 0, dB = 0;
  auto lat = [&](int rx, int ry, int rz, int WA, int WB, int eA, int eB) {
    const int WpA = WA >> 8, WpB = WB >> 8;
    swell(rx, ry, rz, WpA, WpB);
    w2A = WpA + ((WpA * gA) >> 14);
    w2B = WpB + ((WpB * gB) >> 14);
    const int ca = w2A < WLO ? WLO : w2A > WHI ? WHI : w2A;
    const int cb = w2B < WLO ? WLO : w2B > WHI ? WHI : w2B;
    dA = CS - ((ca * BH) >> 14);
    dB = CS - ((cb * BH) >> 14);
    if (KF > 0) {
      dA += (((rcp(ca) - NT) >> 2) * KF) >> 14;
      dB += (((rcp(cb) - NT) >> 2) * KF) >> 14;
    }
    dA += eA >> 8;
    dB += eB >> 8;
  };

  // what each plane's interpolation gets wrong: a slope of its own
  const int exA = sinq(cEA) >> 3, eyA = sinq(cEA * 3u) >> 4;
  const int exB = sinq(cEB) >> 3, eyB = sinq(cEB * 3u) >> 4;

  int rowRx = rx0, rowRy = ry0, rowRz = rz0;

  for (int y = 0; y < H; y++) {
    int rx = rowRx, ry = rowRy, rz = rowRz, WA = rowWA, WB = rowWB;
    int eA = (y - 64) * eyA - 32 * exA, eB = (y - 64) * eyB - 32 * exB;
    lat(rx, ry, rz, WA, WB, eA, eB);
    int u0A = uA, u0B = uB, w0A = w2A, w0B = w2B, d0A = dA, d0B = dB;
    for (int blk = 0; blk < 8; blk++) {
      const int rxN = rx + 16 * hXx, ryN = ry + 16 * hXy, rzN = rz + 16 * hXz;
      WA += 8 * dWAx; WB += 8 * dWBx; eA += 8 * exA; eB += 8 * exB;
      lat(rxN, ryN, rzN, WA, WB, eA, eB);
      const int stA = dA - d0A, stB = dB - d0B, swA = w2A - w0A, swB = w2B - w0B;
      const int duA = uA - u0A, duB = uB - u0B;
      // where a stair is narrower than a few LED the stripes alias: how steep the depth runs along and down the block
      int gr = (stA < 0 ? -stA : stA) >> 3;
      int q = (stB < 0 ? -stB : stB) >> 3;
      gr = q > gr ? q : gr;
      if (y > 0) {
        q = d0A - pdA[blk]; q = q < 0 ? -q : q; gr = q > gr ? q : gr;
        q = dA - pdA[blk + 1]; q = q < 0 ? -q : q; gr = q > gr ? q : gr;
        q = d0B - pdB[blk]; q = q < 0 ? -q : q; gr = q > gr ? q : gr;
        q = dB - pdB[blk + 1]; q = q < 0 ? -q : q; gr = q > gr ? q : gr;
      }
      pdA[blk] = d0A; pdB[blk] = d0B;
      int m = ((gr - 56) * 667) >> 8;
      m = m < 0 ? 0 : m > 256 ? 256 : m;
      int a3A = d0A * 8, a3B = d0B * 8, w3A = w0A * 8, w3B = w0B * 8, uAq = u0A * 8, uBq = u0B * 8;
      int ryp = ry;
      // a block with both floors in reach all the way across, the usual one, goes without the checks
      if ((ry >> 6) >= 256 && (ryN >> 6) >= 256 && w0A >= WLO && w0A <= WHI && w2A >= WLO && w2A <= WHI &&
          w0B >= WLO && w0B <= WHI && w2B >= WLO && w2B <= WHI) {
        for (int i = 0; i < 8; i++) {
          const int x = blk * 8 + i;
          const int aA = a3A >> 3, aB = a3B >> 3;
          int r, g, b, sh;
          if (m == 0) {
            if ((aA >> 8) < (aB >> 8)) {
              sh = tdA - (uAq >> 3); sh = sh < 150 ? 150 : sh > 256 ? 256 : sh;
              r = CA[0]; g = CA[1]; b = CA[2];
            } else if ((aB >> 8) < (aA >> 8)) {
              sh = tdB - (uBq >> 3); sh = sh < 150 ? 150 : sh > 256 ? 256 : sh;
              r = CB[0]; g = CB[1]; b = CB[2];
            } else {
              int shA = tdA - (uAq >> 3), shB = tdB - (uBq >> 3);
              shA = shA < 150 ? 150 : shA > 256 ? 256 : shA;
              shB = shB < 150 ? 150 : shB > 256 ? 256 : shB;
              sh = (shA + shB) >> 1;
              r = CX[0]; g = CX[1]; b = CX[2];
            }
          } else {
            int shA = tdA - (uAq >> 3), shB = tdB - (uBq >> 3);
            shA = shA < 150 ? 150 : shA > 256 ? 256 : shA;
            shB = shB < 150 ? 150 : shB > 256 ? 256 : shB;
            const int shT = (shA + shB) >> 1;
            const int dl = aB - aA;
            int s = dl < 0 ? -dl : dl;
            s = s > 256 ? 256 : s;
            const int sw = dl > 0 ? shA : shB;
            const int r2 = CX[0] + ((s * ((dl > 0 ? CA[0] : CB[0]) - CX[0])) >> 8);
            const int g2 = CX[1] + ((s * ((dl > 0 ? CA[1] : CB[1]) - CX[1])) >> 8);
            const int b2 = CX[2] + ((s * ((dl > 0 ? CA[2] : CB[2]) - CX[2])) >> 8);
            const int sh2 = shT + ((s * (sw - shT)) >> 8);
            if (m == 256) { r = r2; g = g2; b = b2; sh = sh2; }
            else {
              if ((aB >> 8) < (aA >> 8)) { r = CB[0]; g = CB[1]; b = CB[2]; sh = shB; }
              else if ((aA >> 8) < (aB >> 8)) { r = CA[0]; g = CA[1]; b = CA[2]; sh = shA; }
              else { r = CX[0]; g = CX[1]; b = CX[2]; sh = shT; }
              r += (m * (r2 - r)) >> 8;
              g += (m * (g2 - g)) >> 8;
              b += (m * (b2 - b)) >> 8;
              sh += (m * (sh2 - sh)) >> 8;
            }
          }
          PFCanvas::setPixel(x, y, (r * sh) >> 8, (g * sh) >> 8, (b * sh) >> 8);
          a3A += stA; a3B += stB; uAq += duA; uBq += duB;
        }
      } else for (int i = 0; i < 8; i++) {
        const int x = blk * 8 + i;
        int r = BG[0], g = BG[1], b = BG[2];
        const bool vA = (ryp >> 6) >= 256 && (w3A >> 3) >= WLO && (w3A >> 3) <= WHI;
        const bool vB = (ryp >> 6) >= 256 && (w3B >> 3) >= WLO && (w3B >> 3) <= WHI;
        if (vA || vB) {
          const int aA = a3A >> 3, aB = a3B >> 3;
          int shA = 236, shB = 236;
          if (vA) { shA = tdA - (uAq >> 3); shA = shA < 150 ? 150 : shA > 256 ? 256 : shA; }
          if (vB) { shB = tdB - (uBq >> 3); shB = shB < 150 ? 150 : shB > 256 ? 256 : shB; }
          int sh;
          if (!vB || (vA && (aA >> 8) < (aB >> 8))) { r = CA[0]; g = CA[1]; b = CA[2]; sh = shA; }
          else if (!vA || (aB >> 8) < (aA >> 8)) { r = CB[0]; g = CB[1]; b = CB[2]; sh = shB; }
          else { r = CX[0]; g = CX[1]; b = CX[2]; sh = (shA + shB) >> 1; }
          if (vA && vB && m > 0) {
            const int dl = aB - aA;
            int s = dl < 0 ? -dl : dl;
            s = s > 256 ? 256 : s;
            const int sw = dl > 0 ? shA : shB;
            const int shT = (shA + shB) >> 1;
            const int r2 = CX[0] + ((s * ((dl > 0 ? CA[0] : CB[0]) - CX[0])) >> 8);
            const int g2 = CX[1] + ((s * ((dl > 0 ? CA[1] : CB[1]) - CX[1])) >> 8);
            const int b2 = CX[2] + ((s * ((dl > 0 ? CA[2] : CB[2]) - CX[2])) >> 8);
            r += (m * (r2 - r)) >> 8;
            g += (m * (g2 - g)) >> 8;
            b += (m * (b2 - b)) >> 8;
            sh += (m * (shT + ((s * (sw - shT)) >> 8) - sh)) >> 8;
          }
          r = (r * sh) >> 8;
          g = (g * sh) >> 8;
          b = (b * sh) >> 8;
        }
        PFCanvas::setPixel(x, y, r, g, b);
        ryp += 2 * hXy;
        a3A += stA; a3B += stB; w3A += swA; w3B += swB; uAq += duA; uBq += duB;
      }
      rx = rxN; ry = ryN; rz = rzN;
      u0A = uA; u0B = uB; w0A = w2A; w0B = w2B; d0A = dA; d0B = dB;
    }
    pdA[8] = d0A; pdB[8] = d0B;
    rowRx -= 2 * hYx;
    rowRy -= 2 * hYy;
    rowRz -= 2 * hYz;
    rowWA += dWAy;
    rowWB += dWBy;
  }
  PFCanvas::present();
}
}  // namespace ZFight
