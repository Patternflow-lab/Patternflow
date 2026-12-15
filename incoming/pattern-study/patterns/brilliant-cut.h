// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Brilliant Cut
// Author:  patternflow-lab
// Lineage: the round brilliant cut and the light-return pictures gemmologists make of it (Tolkowsky, 1919, the critical angle of 24.4 degrees in diamond, index 2.42 with a hair of dispersion between red, green and blue; from memory); the two-bounce facet model and the drawing original, pattern round 353
// Twin:    incoming/pattern-study/patterns/brilliant-cut.js (the JavaScript is the source of truth)
//
// The device's copy of Brilliant Cut, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
//
// Cost. A LED is two byte reads from the facet map (the facet, and the seam
// and coverage packed in one byte), a read of the facet's colour and of its
// seam colour for each of three channels, and two integer blends: no libm call
// and no table beyond those. The work is in update(): each frame traces the 48
// facets of each of the two stones in single-precision float, about 650 square
// roots and 8 sines and cosines in all, and mixes the colours of the 49 facets
// of each. The facet map (a facet, a seam and a coverage for every LED, 16 KB
// from PFMem) is rebuilt by plain arithmetic, with no libm call beyond a few
// sines, only when the Table knob moves a 64th of its range. setup() builds a
// 1024-step sine and the small facet tables, draws 20 random numbers for the
// clocks and builds the map once. The statics come to about 7 KB. The clocks
// are 32-bit integers that wrap by themselves.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace BrilliantCut {
const char* NAME = "Brilliant Cut";
const char* const KNOB_LABELS[4] = {"Pavilion", "Table", "Lamps", "Rock"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int NP = 8192;
constexpr int NFAC = 49;    // 16 table sectors, 8 stars, 8 kites, 16 upper girdle facets, the culet
constexpr int SPLIT = 70;   // rows from here belong to the lower stone
constexpr float DEG = 0.017453292519943295f;
constexpr float T225 = 0.41421356237f;
constexpr float T1125 = 0.19891236738f;
constexpr float GX = 0.92387953251f;
constexpr float GY = 0.38268343237f;
constexpr float C45 = 0.70710678119f;

const float CXS[2] = {32.0f, 32.0f};
const float CYS[2] = {34.5f, 100.0f};
const float RS[2] = {31.0f, 26.0f};

// knobs, opening where the Lab opens them
float pavilion = 0.0f;
float table = 2.0f;
float lamps = 0.0f;
float rock = 0.06f;

const float NN[3] = {2.40f, 2.42f, 2.45f};
float IN[3], IN2[3], CC[3], NSQ[3];

// colours: the floor of a dark facet, what a leaking one adds, the tint of white, the lift of a seam on a dark facet
const float FL[3] = {16.0f, 21.0f, 38.0f};
const float LK[3] = {10.0f, 14.0f, 26.0f};
const float TN[3] = {0.9f, 0.96f, 1.0f};
const float SL[3] = {48.0f, 66.0f, 104.0f};

const int SLOT[8] = {0, 4, 2, 6, 1, 5, 3, 7};
const uint32_t ELEV[8] = {477218588u, 656175559u, 381774871u, 739688812u, 548801377u, 429496730u, 691966953u, 584592771u};
const uint32_t RATE[20] = {379u, 241u, 313u, 187u, 59u, 263u, 349u, 197u, 139u, 47u, 107u, 131u, 89u, 143u, 79u, 137u, 97u, 149u, 91u, 151u};

int16_t SIN[1024];   // Q14, 1024 steps a turn
float FAC[NFAC], FAS[NFAC];
uint8_t J1[NFAC], KLS[NFAC];
float PCO[16], PSI[16];

uint8_t* fid = nullptr;   // the facet of each LED, 255 for none, from PFMem
uint8_t* sc = nullptr;    // seam in the low four bits, coverage in the high four, from PFMem
bool ready = false;
int tq = -1;
float nfx[NFAC], nfy[NFAC], nfz[NFAC];
float pn[48];
uint32_t clk[20];
float lx[8], ly[8], lz[8], lw[8];
uint8_t col[2 * NFAC * 3];
uint8_t scol[2 * NFAC * 3];
float bb[NFAC * 3], lk[NFAC], lkc[NFAC * 3], qv[12], xs[4], xc[4];
float pav = 0.7f, nl = 4.0f, amp = 0.1f;

inline float clampf(float x, float a, float b) { return x < a ? a : (x > b ? b : x); }
inline float min2(float a, float b) { return a < b ? a : b; }
inline float max2(float a, float b) { return a > b ? a : b; }

// smoothstep from e0 to e0 + 1/inv, either way round (a negative inv falls)
inline float sstep(float e0, float inv, float x) {
  const float t = clampf((x - e0) * inv, 0.0f, 1.0f);
  return t * t * (3.0f - 2.0f * t);
}

// the sine in Q14 of a phase in 2^32 per turn, with a linear step between entries
inline int sinQ(uint32_t ph) {
  const int i = (int)(ph >> 22), f = (int)((ph >> 6) & 0xffffu);
  const int a = SIN[i], b = SIN[(i + 1) & 1023];
  return a + (((b - a) * f) >> 16);
}

inline float seg2(float px, float py, float ax, float ay, float bx, float by) {
  const float ex = bx - ax, ey = by - ay, wx = px - ax, wy = py - ay;
  float t = (wx * ex + wy * ey) / (ex * ex + ey * ey);
  t = t < 0.0f ? 0.0f : (t > 1.0f ? 1.0f : t);
  const float dx = wx - t * ex, dy = wy - t * ey;
  return dx * dx + dy * dy;
}

// The facet map for a table of apothem aT: which facet each LED is on, the
// seam (how near the LED is to a facet edge) and how much of the LED the stone covers.
void buildMap(int tqNew) {
  const float aT = 0.45f + (0.25f * (float)tqNew) / 64.0f;
  const float rP = aT + 0.47f * (1.0f - aT);
  const float tT = aT * T225;
  const float ac = 0.2f * aT, tc = ac * T225;
  const float sT = (GX - rP) * tT - GY * (aT - rP);
  const float sgn = sT > 0.0f ? 1.0f : -1.0f;
  for (int i = 0; i < NP; i++) {
    fid[i] = 255;
    sc[i] = 0;
  }
  for (int s = 0; s < 2; s++) {
    const float R = RS[s], ir = 1.0f / R, cx = CXS[s], cy = CYS[s];
    const float rm = 1.0f + 0.6f * ir, rm2 = rm * rm;
    int y0 = PFMath::ifloor(cy - R - 1.0f), y1 = (int)(cy + R + 1.0f + 0.999f);
    int x0 = PFMath::ifloor(cx - R - 1.0f), x1 = (int)(cx + R + 1.0f + 0.999f);
    if (y0 < 0) y0 = 0;
    if (y1 > FRAME_H - 1) y1 = FRAME_H - 1;
    if (x0 < 0) x0 = 0;
    if (x1 > FRAME_W - 1) x1 = FRAME_W - 1;
    for (int y = y0; y <= y1; y++) {
      const float dy = ((float)y + 0.5f - cy) * ir;
      for (int x = x0; x <= x1; x++) {
        const float dx = ((float)x + 0.5f - cx) * ir;
        const float r2 = dx * dx + dy * dy;
        if (r2 > rm2) continue;
        float cov = (1.0f - r2) * 0.5f * R + 0.5f;
        cov = cov < 0.0f ? 0.0f : (cov > 1.0f ? 1.0f : cov);
        const int c4 = PFMath::ifloor(cov * 15.0f + 0.5f);
        if (c4 == 0) continue;
        // fold into the wedge between a star axis (v = 0) and a bezel axis (22.5 degrees)
        const float ax = dx < 0.0f ? -dx : dx, ay = dy < 0.0f ? -dy : dy;
        const int m = ay < T225 * ax ? 0 : (ay < ax ? 1 : (ay < 2.414213562f * ax ? 2 : 3));
        const int q = dx >= 0.0f ? (dy >= 0.0f ? 0 : 3) : (dy >= 0.0f ? 1 : 2);
        const int sec = q == 0 ? m : (q == 1 ? 7 - m : (q == 2 ? 8 + m : 15 - m));
        const float a = m >= 2 ? ay : ax, b = m >= 2 ? ax : ay;
        float u, v;
        if (m == 1 || m == 2) {
          u = (a + b) * C45;
          v = (a - b) * C45;
        } else {
          u = a;
          v = b;
        }
        const bool even = (sec & 1) == 0;
        int id;
        if (u < aT) {
          if (u < ac) {
            id = 48;
          } else {
            const bool near = v < T1125 * u;
            id = (near ? (even ? sec : sec + 1) : (even ? sec + 1 : sec)) & 15;
          }
        } else {
          const float vl = u < rP ? (tT * (rP - u)) / (rP - aT) : -1.0f;
          if (v <= vl) {
            id = 16 + (even ? sec >> 1 : ((sec + 1) >> 1) & 7);
          } else {
            const float side = (GX - rP) * v - GY * (u - rP);
            if (side * sgn > 0.0f) id = 24 + (even ? sec >> 1 : (sec - 1) >> 1);
            else id = even ? 32 + (sec >> 1) * 2 + 1 : 32 + ((((sec + 1) >> 1) & 7) * 2);
          }
        }
        // squared distance to the nearest facet edge
        float d2 = seg2(u, v, aT, 0.0f, aT, tT);
        float e = seg2(u, v, aT, tT, rP, 0.0f);
        if (e < d2) d2 = e;
        e = seg2(u, v, rP, 0.0f, GX, GY);
        if (e < d2) d2 = e;
        e = seg2(u, v, rP, 0.0f, 1.05f, 0.0f);
        if (e < d2) d2 = e;
        e = seg2(u, v, ac, ac * T1125, aT, aT * T1125);
        if (e < d2) d2 = e;
        e = seg2(u, v, ac, 0.0f, ac, tc);
        if (e < d2) d2 = e;
        const float w = 1.0f - (d2 * R * R) / 0.81f;
        const int s4 = w <= 0.0f ? 0 : PFMath::ifloor(15.0f * w * w + 0.5f);
        const int p = y * FRAME_W + x;
        fid[p] = (uint8_t)id;
        sc[p] = (uint8_t)(s4 | (c4 << 4));
      }
    }
  }
  // the normals of the crown facets: the bezel angle follows the table, the stars are flatter, the upper girdle steeper
  const float ab = (41.0f - 52.0f * (aT - 0.45f)) * DEG;
  const float al[4] = {0.0f, 0.64f * ab, ab, 1.18f * ab};
  float sa[4], ca[4];
  for (int k = 0; k < 4; k++) {
    sa[k] = sinf(al[k]);
    ca[k] = cosf(al[k]);
  }
  for (int f = 0; f < NFAC; f++) {
    const int k = KLS[f];
    nfx[f] = sa[k] * FAC[f];
    nfy[f] = sa[k] * FAS[f];
    nfz[f] = ca[k];
  }
  // the crown facet a ray leaves through leans away from where the ray is heading, at a third of the bezel angle
  for (int k = 1; k < 4; k++) {
    xs[k] = sinf(0.34f * ab);
    xc[k] = cosf(0.34f * ab);
  }
  tq = tqNew;
}

// Trace the 48 facets of one stone for a tilt (tx, ty) and a pavilion angle; the light comes out in bb (three channels
// a facet) and lk (how much of the light stays in the stone), the colours go to the stone's half of col and scol.
void trace(int s, float tx, float ty, float pv) {
  const float vz = sqrtf(1.0f - tx * tx - ty * ty);
  // the pavilion facets, mains on the odd azimuths and halves a little steeper on the even ones
  const float sm = sinf(pv), cm = cosf(pv), sh = sinf(pv + 0.9f * DEG), ch = cosf(pv + 0.9f * DEG);
  for (int j = 0; j < 16; j++) {
    const float sp = (j & 1) ? sm : sh, cp = (j & 1) ? cm : ch;
    pn[j * 3] = sp * PCO[j];
    pn[j * 3 + 1] = sp * PSI[j];
    pn[j * 3 + 2] = -cp;
  }
  const int o = s * NFAC * 3;
  for (int f = 0; f < 48; f++) {
    const float nx = nfx[f], ny = nfy[f], nz = nfz[f];
    const float cosi = nx * tx + ny * ty + nz * vz;
    const int ja = J1[f] * 3, jb = ((J1[f] + 8) & 15) * 3;
    const float ax = pn[ja], ay = pn[ja + 1], az = pn[ja + 2];
    const float bx = pn[jb], by = pn[jb + 1], bz = pn[jb + 2];
    // in through the facet, off the pavilion facet under it, off the one opposite
    for (int c = 0; c < 3; c++) {
      const float k = 1.0f - (1.0f - cosi * cosi) * IN2[c];
      const float g0 = cosi * IN[c] - sqrtf(k);
      const float d1x = -tx * IN[c] + g0 * nx, d1y = -ty * IN[c] + g0 * ny, d1z = -vz * IN[c] + g0 * nz;
      const float m1 = d1x * ax + d1y * ay + d1z * az;
      const float rx = d1x - 2.0f * m1 * ax, ry = d1y - 2.0f * m1 * ay, rz = d1z - 2.0f * m1 * az;
      const float m2 = rx * bx + ry * by + rz * bz;
      qv[c * 3] = rx - 2.0f * m2 * bx;
      qv[c * 3 + 1] = ry - 2.0f * m2 * by;
      qv[c * 3 + 2] = rz - 2.0f * m2 * bz;
      const float cc = CC[c];
      qv[9 + c] = sstep(cc + 0.025f, -20.0f, m1) * sstep(0.0f, 5.0f, m1) * sstep(cc + 0.025f, -20.0f, m2) * sstep(0.0f, 5.0f, m2);
    }
    // it leaves through a crown facet that leans away from the way the ray is heading; the table is flat
    float ex = 0.0f, ey = 0.0f, ez = 1.0f;
    const float hl = sqrtf(qv[3] * qv[3] + qv[4] * qv[4]);
    if (KLS[f] != 0 && hl >= 1e-6f) {
      const float se = xs[KLS[f]] / hl;
      ex = -qv[3] * se;
      ey = -qv[4] * se;
      ez = xc[KLS[f]];
    }
    for (int c = 0; c < 3; c++) {
      const float qx = qv[c * 3], qy = qv[c * 3 + 1], qz = qv[c * 3 + 2];
      const float m3 = qx * ex + qy * ey + qz * ez;
      const float cc = CC[c];
      const float out = sstep(cc - 0.02f, 25.0f, m3);
      float s3 = 1.0f - NSQ[c] * (1.0f - m3 * m3);
      s3 = s3 > 0.0f ? sqrtf(s3) : 0.0f;
      const float g = NN[c] * m3 - s3;
      const float ox = NN[c] * qx - g * ex, oy = NN[c] * qy - g * ey, oz = NN[c] * qz - g * ez;
      float sum = 0.0f;
      for (int l = 0; l < 8; l++) {
        if (lw[l] <= 0.0f) continue;
        const float cg = ox * lx[l] + oy * ly[l] + oz * lz[l];
        const float q0 = 1.0f - (1.0f - cg) * 6.6667f;
        float b = 0.0f;
        if (q0 > 0.0f) b += 0.24f * q0 * q0;
        const float q1 = 1.0f - (1.0f - cg) * 33.67f;
        if (q1 > 0.0f) b += 0.75f * q1 * q1;
        const float q2 = 1.0f - (1.0f - cg) * 625.0f;
        if (q2 > 0.0f) b += 1.2f * q2 * q2;
        sum += lw[l] * b;
      }
      const float head = sstep(0.957f, -16.6667f, oz);
      const float L = qv[9 + c] * out;
      bb[f * 3 + c] = L * head * sum;
      lkc[f * 3 + c] = L;
    }
    lk[f] = (lkc[f * 3] + lkc[f * 3 + 1] + lkc[f * 3 + 2]) / 3.0f;
  }
  // the culet takes the mean of the sixteen sectors
  for (int c = 0; c < 3; c++) {
    float t = 0.0f;
    for (int f = 0; f < 16; f++) t += bb[f * 3 + c];
    bb[48 * 3 + c] = t / 16.0f;
  }
  float t0 = 0.0f;
  for (int f = 0; f < 16; f++) t0 += lk[f];
  lk[48] = t0 / 16.0f;
  // colours
  for (int f = 0; f < NFAC; f++) {
    const float r = bb[f * 3], g = bb[f * 3 + 1], b = bb[f * 3 + 2];
    const float mean = (r + g + b) / 3.0f;
    const float mn = min2(r, min2(g, b));
    const float dark = 1.0f - min2(1.0f, mean * 1.4f);
    // a flash that is one colour is lifted, so a red or a yellow facet is not brown
    const float mx = max2(r, max2(g, b));
    const float gain = 1.0f + 2.2f * min2(1.0f, 8.0f * (mx - mn)) * (1.0f - min2(1.0f, mx));
    for (int c = 0; c < 3; c++) {
      const float x = bb[f * 3 + c] * gain;
      const float t = min2(1.0f, (1.25f * x) / (x + 0.25f));
      float v = FL[c] + LK[c] * (1.0f - lk[f]) + (255.0f - FL[c]) * t * TN[c] + 255.0f * 2.0f * (bb[f * 3 + c] - mean);
      col[o + f * 3 + c] = (uint8_t)(v < 0.0f ? 0 : (v > 255.0f ? 255 : (int)v));
      const float fire = min2(1.0f, 5.0f * (bb[f * 3 + c] - mn));
      v = 0.3f * v * (1.0f - dark) + dark * dark * SL[c] + 255.0f * fire * 0.8f;
      scol[o + f * 3 + c] = (uint8_t)(v < 0.0f ? 0 : (v > 255.0f ? 255 : (int)v));
    }
  }
}

void setup() {
  for (int i = 0; i < 1024; i++)
    SIN[i] = (int16_t)PFMath::ifloor(sinf((float)i * (TWO_PI / 1024.0f)) * 16384.0f + 0.5f);
  for (int c = 0; c < 3; c++) {
    IN[c] = 1.0f / NN[c];
    IN2[c] = 1.0f / (NN[c] * NN[c]);
    CC[c] = sqrtf(1.0f - 1.0f / (NN[c] * NN[c]));
    NSQ[c] = NN[c] * NN[c];
  }
  for (int j = 0; j < 16; j++) {
    PCO[j] = cosf((float)j * (PI / 8.0f));
    PSI[j] = sinf((float)j * (PI / 8.0f));
  }
  for (int f = 0; f < NFAC; f++) {
    float az = 0.0f;
    int j1 = 0, k = 0;
    if (f < 16) {
      az = (float)f * 22.5f;
      j1 = f;
      k = 0;
    } else if (f < 24) {
      az = (float)(f - 16) * 45.0f;
      j1 = (f - 16) * 2;
      k = 1;
    } else if (f < 32) {
      az = 22.5f + (float)(f - 24) * 45.0f;
      j1 = (f - 24) * 2 + 1;
      k = 2;
    } else if (f < 48) {
      const int q = (f - 32) >> 1, side = (f - 32) & 1;
      az = (float)q * 45.0f + (side ? 11.25f : -11.25f);
      j1 = side ? q * 2 : (q * 2 + 15) & 15;
      k = 3;
    }
    FAC[f] = cosf(az * DEG);
    FAS[f] = sinf(az * DEG);
    J1[f] = (uint8_t)j1;
    KLS[f] = (uint8_t)k;
  }
  fid = (uint8_t*)PFMem::alloc(NP);
  sc = (uint8_t*)PFMem::alloc(NP);
  for (int i = 0; i < 20; i++) clk[i] = esp_random();
  buildMap(32);
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &pavilion, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &table, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &lamps, -3.0f, 4.0f, 7.0f / 48.0f);
  PFParams::apply(input, 3, &rock, 0.0f, 1.0f, 1.0f / 48.0f);
  if (fid == nullptr || tq < 0) return;
  const float k1 = clampf(pavilion, -1.0f, 1.0f), k2 = clampf(table, 0.0f, 4.0f);
  const float k3 = clampf(lamps, -3.0f, 4.0f), k4 = clampf(rock, 0.0f, 1.0f);
  pav = (41.0f + 2.2f * k1) * DEG;
  const int tqNew = PFMath::ifloor((k2 / 4.0f) * 64.0f + 0.5f);
  if (tqNew != tq) buildMap(tqNew);
  nl = 4.0f + k3;
  amp = 0.02f + 0.44f * sqrtf(k4);

  const uint32_t us = (uint32_t)(dt * 1000000.0f + 0.5f);
  for (int i = 0; i < 20; i++) clk[i] += us * RATE[i];

  // the lamps
  const uint32_t ring = (uint32_t)(sinQ(clk[18]) * 52000) + (uint32_t)(sinQ(clk[19]) * 31000);
  for (int l = 0; l < 8; l++) {
    const uint32_t azp = ring + (uint32_t)SLOT[l] * 0x20000000u + (uint32_t)(sinQ(clk[10 + l]) * 12000);
    const uint32_t elp = ELEV[l] + (uint32_t)(sinQ(clk[10 + l] * 5u + 0x2468ace0u) * 4369);
    const float se = (float)sinQ(elp) / 16384.0f, ce = (float)sinQ(elp + 0x40000000u) / 16384.0f;
    lx[l] = se * ((float)sinQ(azp + 0x40000000u) / 16384.0f);
    ly[l] = se * ((float)sinQ(azp) / 16384.0f);
    lz[l] = ce;
    lw[l] = clampf(nl - (float)l, 0.0f, 1.0f);
  }

  // the two stones
  for (int s = 0; s < 2; s++) {
    const int o = s * 5;
    const float breath = 0.75f + (0.25f * (float)sinQ(clk[o + 4])) / 16384.0f;
    const float a = amp * breath;
    const float tx = (a * (0.62f * (float)sinQ(clk[o]) + 0.38f * (float)sinQ(clk[o + 1]))) / 16384.0f;
    const float ty = (a * (0.6f * (float)sinQ(clk[o + 2]) + 0.4f * (float)sinQ(clk[o + 3]))) / 16384.0f;
    trace(s, tx, ty, s ? pav - 1.5f * DEG : pav);
  }
  ready = true;
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!ready) {
    PFCanvas::present();
    return;
  }
  for (int y = 0; y < FRAME_H; y++) {
    const int base = y >= SPLIT ? NFAC * 3 : 0;
    for (int x = 0; x < FRAME_W; x++) {
      const int p = y * FRAME_W + x;
      const int f = fid[p];
      if (f == 255) {
        PFCanvas::setPixel(x, y, 0, 0, 0);
        continue;
      }
      const int k = base + f * 3;
      const int s4 = sc[p] & 15, c4 = sc[p] >> 4;
      const int t = 15 - s4;
      const int r = ((col[k] * t + scol[k] * s4) * c4) / 225;
      const int g = ((col[k + 1] * t + scol[k + 1] * s4) * c4) / 225;
      const int b = ((col[k + 2] * t + scol[k + 2] * s4) * c4) / 225;
      PFCanvas::setPixel(x, y, r, g, b);
    }
  }
  PFCanvas::present();
}
}  // namespace BrilliantCut
