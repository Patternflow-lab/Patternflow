// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Boulle Marquetry
// Author:  patternflow-lab
// Lineage: Boulle marquetry, premiere partie and contre-partie (Andre-Charles Boulle, about 1700, year from memory); the sawing line as level lines of a field of drifting blobs and sines, and the drawing, original, pattern round 333
// Twin:    incoming/pattern-study/patterns/boulle-marquetry.js (the JavaScript is the source of truth)
//
// The device's copy of Boulle Marquetry, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
//
// Cost. The saw's path is the level lines of one field, built once a frame on a
// 64 by 64 grid and read by both squares. Each of the eight blobs is separable,
// a column profile and a row profile read from a 256-step Gaussian table, so a
// grid point costs one multiply and a shift per blob whose row profile is not
// zero, plus four table reads for the two bent sines. A LED then costs a slope
// from four neighbours, a level index by reciprocal multiply (no divide), a
// distance to the cut by one table read and multiply, and one palette read for
// each square. The sheets' mottle is seven sine reads for every second LED of a
// row, and a colour index needs no clamping because the palette is padded.
// setup() builds a 1024-step sine, the Gaussian, a 2048-entry reciprocal and the
// four 32-colour ramps. No libm call runs after setup(), nothing is allocated,
// and the statics come to about 20 KB. The clocks are 32-bit integers that wrap
// by themselves.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace BoulleMarquetry {
const char* NAME = "Boulle Marquetry";
const char* const KNOB_LABELS[4] = {"Veneers", "Sawn", "Curl", "Kerf"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int P = 64;       // each square is 64 by 64 LEDs
constexpr int NB = 8;       // blobs in the field
constexpr int NCLK = NB * 5 + 9;
constexpr int SINEA = 1300, SINEB = 1000, WARP = 14000;
constexpr int MWARP = 12000;
constexpr int GMIN = 56;    // the flattest slope the kerf is drawn for
constexpr int STEPK = 4200; // field units across the packet at one cut
constexpr int KGROUND[3] = {3, 2, 6};
constexpr int KFRAME[3] = {12, 12, 28};

// knobs, opening where the Lab opens them
float veneers = 2.0f;
float sawn = 2.0f;
float curl = 0.0f;
float kerf = 0.06f;

int16_t SIN[1024];      // Q14, 1024 steps a turn
int16_t GAUSS[256];     // exp(-r*r) in Q12, r in eightieths of a width
uint16_t RECIP[2048];   // 2^20 over a slope
// 0 brass, 1 tortoiseshell, 2 ebony, 3 mother-of-pearl: 32 colours each, the ramp's two ends carried
// 16 entries further each way so a colour index never needs clamping
uint8_t PAL[4 * 64 * 3];

// how each material picks its colour: a middle entry, then the gloss (1/8192 of a step per unit of
// sine), the mottle (1/65536) and the engraving move it; the engraving is all bits on brass only
constexpr int BASE[4] = {37, 33, 28, 32};  // plus 16 for the padding
constexpr int KGL[4] = {2, 1, 4, 16};
constexpr int KMOT[4] = {2, 26, 4, 8};
constexpr int KENG[4] = {-1, 0, 0, 0};

// the field's constants
int sgn[NB], amp[NB], baseX[NB], baseY[NB], homeX[NB], homeY[NB], mov[NB * 4];
uint32_t rate[NCLK];
int MOT[12];
uint32_t lcg = 0x2545f491u;

// state
uint32_t ph[NCLK];
bool inited = false;
int curV = 0, step = 750, curl8 = 0, kerf32 = 23;
int16_t F[P * P];
int16_t gx[NB * P], gy[NB * P];
int32_t row[P];
uint8_t topMat[144], botMat[144];

inline uint32_t nextL() {
  lcg = lcg * 1664525u + 1013904223u;
  return lcg >> 8;
}

// a ramp through stops [position, r, g, b, ...], positions in 0..n-1
void ramp4(uint8_t* out, int n, const int* stops, int m) {
  int s = 0;
  for (int i = 0; i < n; i++) {
    while (s < m - 2 && i > stops[(s + 1) * 4]) s++;
    const int p0 = stops[s * 4], p1 = stops[s * 4 + 4];
    int f = ((i - p0) * 256) / (p1 - p0);
    f = f < 0 ? 0 : f > 256 ? 256 : f;
    for (int c = 0; c < 3; c++) {
      const int a = stops[s * 4 + 1 + c];
      const int b = stops[s * 4 + 5 + c];
      out[i * 3 + c] = (uint8_t)(a + (((b - a) * f) >> 8));
    }
  }
}

// the order the packet's materials run in for 2, 3 and 4 veneers: 0 brass, 1 tortoiseshell, 2 ebony, 3 pearl
const uint8_t SEQ[3][4] = {{0, 1, 0, 1}, {0, 1, 2, 0}, {0, 1, 2, 3}};

void setup() {
  for (int i = 0; i < 1024; i++)
    SIN[i] = (int16_t)PFMath::ifloor(sinf((float)i * (TWO_PI / 1024.0f)) * 16384.0f + 0.5f);
  for (int i = 0; i < 256; i++) {
    const float r = (float)i / 80.0f;
    GAUSS[i] = (int16_t)PFMath::ifloor(expf(-(r * r)) * 4096.0f + 0.5f);
  }
  for (int g = 1; g < 2048; g++) RECIP[g] = (uint16_t)(1048576 / g);

  static const int brassStops[20] = {0, 120, 66, 6, 8, 192, 120, 16, 16, 240, 168, 34, 24, 254, 204, 70, 31, 255, 232, 132};
  // tortoiseshell: amber that holds from the middle up and drops quickly into dark red-brown blotches
  static const int tortStops[28] = {0, 28, 5, 6, 5, 62, 12, 8, 9, 124, 34, 10, 12, 180, 76, 12, 22, 218, 116, 22, 31, 244, 160, 50};
  static const int ebonStops[12] = {0, 8, 8, 18, 16, 12, 13, 28, 31, 18, 19, 42};
  static const int pearlStops[20] = {0, 196, 210, 218, 8, 218, 216, 230, 16, 228, 206, 218, 24, 230, 220, 198, 31, 206, 220, 208};
  uint8_t t[32 * 3];
  const int* const stops[4] = {brassStops, tortStops, ebonStops, pearlStops};
  const int counts[4] = {5, 7, 3, 5};
  for (int m = 0; m < 4; m++) {
    ramp4(t, 32, stops[m], counts[m]);
    for (int i = 0; i < 64; i++) {
      const int j = i < 16 ? 0 : i > 47 ? 31 : i - 16;
      for (int c = 0; c < 3; c++) PAL[(m * 64 + i) * 3 + c] = t[j * 3 + c];
    }
  }

  // where each blob lives, the first three spread wide so the opening is never lopsided
  static const int HOME[16] = {20, 18, 46, 28, 28, 48, 52, 54, 10, 40, 34, 8, 56, 8, 34, 34};
  lcg = 0x2545f491u;
  for (int k = 0; k < NB; k++) {
    homeX[k] = HOME[k * 2];
    homeY[k] = HOME[k * 2 + 1];
    sgn[k] = (nextL() % 3u) == 0u ? -1 : 1;
    amp[k] = 2200 + (int)(nextL() % 2200u);
    baseX[k] = 10 + (int)(nextL() % 10u);
    baseY[k] = 10 + (int)(nextL() % 10u);
    mov[k * 4] = 6 + (int)(nextL() % 9u);
    mov[k * 4 + 1] = 2 + (int)(nextL() % 6u);
    mov[k * 4 + 2] = 6 + (int)(nextL() % 9u);
    mov[k * 4 + 3] = 2 + (int)(nextL() % 6u);
    for (int j = 0; j < 4; j++) rate[k * 5 + j] = 34u + (nextL() % 96u);
    rate[k * 5 + 4] = 28u + (nextL() % 56u);
  }
  // the clocks after the blobs: two travelling sines (direction, phase) each, four mottle phases, the gloss
  static const uint32_t R[9] = {43, 108, 62, 97, 13, 17, 11, 70, 23};
  for (int i = 0; i < 9; i++) rate[NB * 5 + i] = R[i];
  // mottle sines: turns a LED in Q16, x then y
  static const int wave[4] = {26, 33, 45, 11};
  static const int ang[4] = {20, 100, 62, 145};
  for (int i = 0; i < 4; i++) {
    const float a = (float)ang[i] * (PI / 180.0f);
    const float f = 65536.0f / (float)wave[i];
    MOT[i * 3] = PFMath::ifloor(cosf(a) * f + 0.5f);
    MOT[i * 3 + 1] = PFMath::ifloor(sinf(a) * f + 0.5f);
  }
  inited = false;
  curV = 0;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &veneers, 2.0f, 4.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &sawn, 1.0f, 6.0f, 5.0f / 48.0f);
  PFParams::apply(input, 2, &curl, 0.0f, 1.0f, 1.0f / 48.0f);
  PFParams::apply(input, 3, &kerf, 0.0f, 1.0f, 1.0f / 48.0f);
  if (!inited) {
    for (int i = 0; i < NCLK; i++) ph[i] = esp_random();
    inited = true;
  }
  const int V = PFMath::ifloor(veneers + 0.5f);
  if (V != curV) {
    // the packet's order, as the material of each count of levels passed
    const uint8_t* s = SEQ[V - 2];
    for (int i = 0; i < 144; i++) {
      const int n = i - 72;
      topMat[i] = s[(((n + 1) % V) + V) % V];
      botMat[i] = s[(((n + 2) % V) + V) % V];
    }
    curV = V;
  }
  step = (STEPK * 256) / (256 + PFMath::ifloor((sawn - 1.0f) * 141.0f));
  curl8 = PFMath::ifloor(curl * 256.0f);
  kerf32 = 18 + PFMath::ifloor(kerf * 60.0f);

  const uint32_t us = (uint32_t)(dt * 1000000.0f + 0.5f);
  for (int i = 0; i < NCLK; i++) ph[i] += us * rate[i];
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!inited) {
    PFCanvas::present();
    return;
  }
  const int half = step >> 1;
  const int invStep = 16777216 / step;
  const int w32 = kerf32;

  // the blobs: each one's profile across the columns and down the rows, the rows already carrying its height
  const int t8 = 1024 + 4 * curl8;
  const int sc = 332 - ((100 * curl8) >> 8);
  for (int k = 0; k < NB; k++) {
    int wt = t8 - k * 256;
    wt = wt < 0 ? 0 : wt > 256 ? 256 : wt;
    const int p = k * 5;
    const int cx8 = (homeX[k] << 8) + mov[k * 4] * (SIN[ph[p] >> 22] >> 6) + mov[k * 4 + 1] * (SIN[ph[p + 1] >> 22] >> 6);
    const int cy8 = (homeY[k] << 8) + mov[k * 4 + 2] * (SIN[ph[p + 2] >> 22] >> 6) + mov[k * 4 + 3] * (SIN[ph[p + 3] >> 22] >> 6);
    const int br = 256 + ((46 * SIN[ph[p + 4] >> 22]) >> 14);
    const int sx = (((baseX[k] * sc) >> 0) * br) >> 8;
    const int sy = (((baseY[k] * sc) >> 0) * br) >> 8;
    const int invX = 5242880 / sx, invY = 5242880 / sy;
    const int am = (sgn[k] * amp[k] * wt) >> 8;
    const int o = k * P;
    for (int i = 0; i < P; i++) {
      int d = (i << 8) - cx8;
      d = d < 0 ? -d : d;
      const int ix = (d * invX) >> 16;
      gx[o + i] = ix < 256 ? GAUSS[ix] : 0;
      d = (i << 8) - cy8;
      d = d < 0 ? -d : d;
      const int iy = (d * invY) >> 16;
      gy[o + i] = iy < 256 ? (int16_t)((am * GAUSS[iy]) >> 12) : 0;
    }
  }

  // two travelling sines under the blobs
  const int aA = (100 + ((90 * SIN[ph[NB * 5] >> 22]) >> 14)) & 1023;
  const int aB = (700 + ((90 * SIN[ph[NB * 5 + 2] >> 22]) >> 14)) & 1023;
  const int lamA = 3840 - ((960 * curl8) >> 8), lamB = 3072 - ((768 * curl8) >> 8);  // LED in Q6
  const int frA = 4194304 / lamA, frB = 4194304 / lamB;                               // turns a LED, Q16
  const int kxA = (SIN[(aA + 256) & 1023] * frA) >> 14, kyA = (SIN[aA] * frA) >> 14;
  const int kxB = (SIN[(aB + 256) & 1023] * frB) >> 14, kyB = (SIN[aB] * frB) >> 14;
  const int pA = (int)(ph[NB * 5 + 1] >> 16), pB = (int)(ph[NB * 5 + 3] >> 16);

  for (int y = 0; y < P; y++) {
    const int bA = pA + y * kyA, bB = pB + y * kyB;
    for (int x = 0; x < P; x++) {
      const int la = bA + x * kxA, lb = bB + x * kxB;
      const int sa = SIN[(la >> 6) & 1023], sb = SIN[(lb >> 6) & 1023];
      row[x] = ((SINEA * SIN[((la + ((WARP * sb) >> 14)) >> 6) & 1023]) >> 14) + ((SINEB * SIN[((lb + ((WARP * sa) >> 14)) >> 6) & 1023]) >> 14);
    }
    for (int k = 0; k < NB; k++) {
      const int g = gy[k * P + y];
      if (g == 0) continue;
      const int16_t* gxk = gx + k * P;
      for (int x = 0; x < P; x++) row[x] += (gxk[x] * g) >> 12;
    }
    int16_t* out = F + y * P;
    for (int x = 0; x < P; x++) out[x] = (int16_t)(row[x] < -30000 ? -30000 : row[x] > 30000 ? 30000 : row[x]);
  }

  // the sheets: mottle and gloss, each sampled in LED pairs along a row
  const int m1 = (int)(ph[NB * 5 + 4] >> 16), m2 = (int)(ph[NB * 5 + 5] >> 16), m3 = (int)(ph[NB * 5 + 6] >> 16);
  const int gp = (int)(ph[NB * 5 + 7] >> 16), m4 = (int)(ph[NB * 5 + 8] >> 16);

  for (int y = 0; y < P; y++) {
    const int r1 = m1 + y * MOT[1], r2 = m2 + y * MOT[4], r3 = m3 + y * MOT[7], r4 = m4 + y * MOT[10], rg = gp + y * 420;
    int mm = 0;
    for (int x = 0; x < P; x++) {
      if ((x & 1) == 0) {
        const int l1 = r1 + x * MOT[0], l2 = r2 + x * MOT[3], l3 = r3 + x * MOT[6], l4 = r4 + x * MOT[9];
        mm = (SIN[(l4 >> 6) & 1023] >> 1) + SIN[((l1 + ((MWARP * SIN[(l2 >> 6) & 1023]) >> 14)) >> 6) & 1023] +
             SIN[((l2 + ((MWARP * SIN[(l3 >> 6) & 1023]) >> 14)) >> 6) & 1023] +
             SIN[((l3 + ((MWARP * SIN[(l1 >> 6) & 1023]) >> 14)) >> 6) & 1023];
      }
      int rt, gt, bt, rb, gb, bb;
      if (x == 0 || y == 0 || x == P - 1 || y == P - 1) {
        rt = rb = KFRAME[0]; gt = gb = KFRAME[1]; bt = bb = KFRAME[2];
      } else {
        const int i = y * P + x;
        const int f = F[i];
        const int fx = F[i + 1] - F[i - 1], fy = F[i + P] - F[i - P];
        const int ax = fx < 0 ? -fx : fx, ay = fy < 0 ? -fy : fy;
        int g = ax > ay ? ax + ((ay * 3) >> 3) : ay + ((ax * 3) >> 3);
        g = g < GMIN ? GMIN : g > 2047 ? 2047 : g;
        const int m = f + half;
        const int idx = (m * invStep) >> 24;
        const int r = m - idx * step;
        const int dist = r < step - r ? r : step - r;
        // distance to the nearest cut in LEDs, Q5
        const int d32 = (dist * RECIP[g]) >> 14;
        int cov = 0;
        if (d32 < w32 + 16) {
          cov = (w32 + 16 - d32) >> 1;
          cov = cov > 16 ? 16 : cov;
        }
        // the engraved line, a LED wide, 2.8 LEDs inside the edge of the kerf
        int eng = 32 - (d32 > w32 + 90 ? d32 - w32 - 90 : w32 + 90 - d32);
        eng = eng < 0 ? 0 : eng >> 1;
        const int engq = (eng * 9) >> 4;
        const int gl = SIN[((rg + x * 520) >> 6) & 1023];
        const int ia = idx + 72;
        const int mt = topMat[ia], mb = botMat[ia];
        const uint8_t* ct = PAL + (mt * 64 + BASE[mt] + ((gl * KGL[mt]) >> 13) + ((mm * KMOT[mt]) >> 16) - (engq & KENG[mt])) * 3;
        const uint8_t* cb = PAL + (mb * 64 + BASE[mb] + ((gl * KGL[mb]) >> 13) + ((mm * KMOT[mb]) >> 16) - (engq & KENG[mb])) * 3;
        rt = ct[0]; gt = ct[1]; bt = ct[2];
        rb = cb[0]; gb = cb[1]; bb = cb[2];
        if (cov) {
          rt = (rt * (16 - cov) + KGROUND[0] * cov) >> 4;
          gt = (gt * (16 - cov) + KGROUND[1] * cov) >> 4;
          bt = (bt * (16 - cov) + KGROUND[2] * cov) >> 4;
          rb = (rb * (16 - cov) + KGROUND[0] * cov) >> 4;
          gb = (gb * (16 - cov) + KGROUND[1] * cov) >> 4;
          bb = (bb * (16 - cov) + KGROUND[2] * cov) >> 4;
        }
      }
      PFCanvas::setPixel(x, y, rt, gt, bt);
      PFCanvas::setPixel(x, y + P, rb, gb, bb);
    }
  }
  PFCanvas::present();
}
}  // namespace BoulleMarquetry
