// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Error Diffusion
// Author:  patternflow-lab
// Lineage: error diffusion (Robert W. Floyd and Louis Steinberg, 1976, from memory); the wider kernels of Jarvis, Judice and Ninke (1976, from memory), Stucki (1981, from memory), Burkes (Daniel Burkes, 1988, from memory) and Sierra (Frankie Sierra, 1989, from memory); Atkinson's dither (Bill Atkinson, Macintosh, early 1980s, from memory); the serpentine scan (Robert Ulichney, 1987, from memory); the landscape, the strand kernel and the hysteresis original, pattern round 335
// Twin:    incoming/pattern-study/patterns/error-diffusion.js (the JavaScript is the source of truth)
//
// The device's copy of Error Diffusion, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. The scan runs in update() and draw() only reads it back. The light is
// read on a grid of 2 LEDs or the cell, whichever is larger: a reading costs
// four multiplies for the four lumps (a sum of table reads), one table read
// each for the slope, the ridge and the soft limit, and is shared by a block of
// 2 by 2 cells at Cell 1. A cell then costs one compare to round with its
// memory and one multiply for each neighbour the kernel hands error to: 4 at
// Floyd-Steinberg and the strand, 12 at the widest. The per-axis tables of the
// lumps, slope and ridge are rebuilt each frame, at most 384 divides at Cell 1
// and 2 and fewer above. No libm call runs after setup(), nothing is
// allocated, the errors live in three int16 rows of 68, and the statics come
// to 23 KB, of which the tone buffer is 8 KB.
// On the board, by the study's rule: 5.1 ms at the opening (Cell 2, 3 tones,
// Floyd-Steinberg), 5.7 ms at Cell 2 with Jarvis-Judice-Ninke, 3.6 ms at Cell 3
// and 2.7 ms at Cell 4. Cell 1 is 8192 cells: 10.8 ms with the strand kernel,
// 12.5 with Floyd-Steinberg and 16.4 with Jarvis-Judice-Ninke at 6 tones, inside
// a 16.7 ms frame with little to spare.
// setup() builds a 1024-step sine (a rational approximation, in integers), the
// lump section, the soft-limit curve, the ridge section, and a kernel for each
// of 64 settings of the Kernel knob.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace ErrorDiffusion {
const char* NAME = "Error Diffusion";
const char* const KNOB_LABELS[4] = {"Kernel", "Retain", "Steps", "Cell"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int NB = 4;
constexpr int NP = 29;
constexpr int HYST = 240;
constexpr int BASE = 170;

// knobs, opening where the Lab opens them
float kernel = 0.0f;
float retain = 1.0f;
float steps = 0.0f;
float cellk = 0.06f;

int16_t SIN[1024];       // Q14, 1024 steps a turn
uint16_t FALL[2049];     // a lump's section against squared distance, Q10
uint16_t CURVE[1281];    // soft limits of the light, Q10
uint16_t RID0[128];      // the ridge's section, Q10
uint8_t TW[64 * 12];     // kernel weights for each setting, nonzero first
uint8_t TI[64 * 12];     // which neighbour each weight is for
uint8_t TN[64];

const int8_t TDX[12] = {1, 2, -2, -1, 0, 1, 2, -2, -1, 0, 1, 2};
const int8_t TDY[12] = {0, 0, 1, 1, 1, 1, 1, 2, 2, 2, 2, 2};
const uint8_t KA[7][12] = {
  {7, 0, 0, 3, 5, 1, 0, 0, 0, 0, 0, 0},   // Floyd-Steinberg, 1976
  {1, 1, 0, 1, 1, 1, 0, 0, 0, 1, 0, 0},   // Atkinson, early 1980s
  {8, 4, 2, 4, 8, 4, 2, 0, 0, 0, 0, 0},   // Burkes, 1988
  {5, 3, 2, 4, 5, 4, 2, 0, 2, 3, 2, 0},   // Sierra, 1989
  {8, 4, 2, 4, 8, 4, 2, 1, 2, 4, 2, 1},   // Stucki, 1981
  {7, 5, 3, 5, 7, 5, 3, 1, 3, 5, 3, 1},   // Jarvis, Judice and Ninke, 1976
  {0, 0, 0, 2, 6, 2, 0, 0, 0, 2, 0, 0},   // strand, original
};
const uint8_t RAMP[18] = {8, 14, 50, 14, 58, 128, 16, 128, 136, 120, 180, 160, 206, 186, 150, 255, 250, 238};
const uint8_t PICK[7][6] = {
  {0, 0, 0, 0, 0, 0}, {0, 0, 0, 0, 0, 0},
  {0, 5, 0, 0, 0, 0}, {0, 2, 5, 0, 0, 0}, {0, 2, 4, 5, 0, 0}, {0, 1, 2, 4, 5, 0}, {0, 1, 2, 3, 4, 5},
};
const uint8_t INC[NP] = {57, 73, 49, 83, 89, 41, 103, 67, 43, 79, 53, 97, 61, 71, 47, 101, 59, 107, 37, 109, 113, 31, 29, 91, 77, 39, 33, 51, 45};
// one lump: centre (LED), wander on two clocks each way (LED), radius, breathing radius, level and breathing level
const int16_t LUMP[NB][11] = {
  {20, 24, 14, 5, 20, 6, 36, 46, 6, 680, 150},
  {46, 52, 14, 5, 20, 6, 34, 46, 6, 660, 150},
  {18, 84, 14, 5, 20, 6, 38, 48, 6, 680, 150},
  {46, 110, 14, 5, 20, 6, 34, 44, 6, 660, 150},
};

uint8_t T[FRAME_W * FRAME_H];   // last frame's tone of every cell, 255 for none
uint8_t GX[FRAME_W], GY[FRAME_H];
int16_t X8[FRAME_W], Y8[FRAME_H];
int16_t IX[NB * FRAME_W], IY[NB * FRAME_H];
int16_t VR[FRAME_W];
int16_t SLX[FRAME_W], SLY[FRAME_H], RXg[FRAME_W], RYg[FRAME_H];
int16_t RID[128];
int16_t Ebuf[3][FRAME_W + 4];
int16_t* er[3];
uint32_t ph[NP];
uint8_t pal[18];
int amp[NB];
int tw[12], tdy[12], tdxF[12], tdxR[12];
int cell = 0, gw = 0, gh = 0, fw = 0, fh = 0, S = 0;

inline int isqrt(int n) {
  int r = (int)sqrtf((float)n);
  while (r * r > n) r--;
  while ((r + 1) * (r + 1) <= n) r++;
  return r;
}

void setup() {
  for (int p = 0; p < 1024; p++) {
    const int x = p & 511, X = x * (512 - x), d = 327680 - X;
    const int s = (int)(((int64_t)65536 * X + (d >> 1)) / d);
    SIN[p] = (int16_t)(p < 512 ? s : -s);
  }
  for (int i = 0; i < 1024; i++) {
    const int s = isqrt(i * 1024);
    FALL[i] = (uint16_t)(((1024 - s) * (1024 - s) * (1024 + s)) >> 20);
  }
  for (int i = 1024; i < 2049; i++) FALL[i] = 0;
  for (int i = 0; i < 1281; i++) {
    const int x = i - 128, k = 128;
    if (x < k) CURVE[i] = (uint16_t)(((x + k) * (x + k)) / (4 * k));
    else if (x > 1024 - k) CURVE[i] = (uint16_t)(1024 - ((1024 + k - x) * (1024 + k - x)) / (4 * k));
    else CURVE[i] = (uint16_t)x;
  }
  for (int k = 0; k < 128; k++) {
    const int u = (k * k) >> 4;
    RID0[k] = (uint16_t)(((1024 - u) * (1024 - u) * (1024 - u)) >> 20);
  }
  int KN[7][12];
  for (int a = 0; a < 7; a++) {
    int s = 0;
    for (int t = 0; t < 12; t++) s += KA[a][t];
    for (int t = 0; t < 12; t++) KN[a][t] = (KA[a][t] * 65536) / s;
  }
  for (int pos = 0; pos < 64; pos++) {
    const int kq = pos * 6, seg = kq / 63, f = kq - seg * 63, b = seg < 6 ? seg + 1 : 6;
    int w[12];
    int sum = 0, big = 0;
    for (int t = 0; t < 12; t++) {
      const int q = ((63 - f) * KN[seg][t] + f * KN[b][t]) / 63;
      w[t] = (q + 128) >> 8;
      sum += w[t];
      if (w[t] > w[big]) big = t;
    }
    w[big] += 256 - sum;
    int n = 0;
    for (int t = 0; t < 12; t++)
      if (w[t] > 0) {
        TW[pos * 12 + n] = (uint8_t)w[t];
        TI[pos * 12 + n] = (uint8_t)t;
        n++;
      }
    TN[pos] = (uint8_t)n;
  }
  for (int k = 0; k < NP; k++) ph[k] = esp_random();
}

// the grid of cells for c LEDs a side, centred on the panel; every cell starts without a memory.
// The light is read on a grid of its own, as coarse as the cells but never finer than 2 LEDs,
// so at Cell 1 each reading of the light is shared by a block of 2 by 2 cells.
void cut(int c) {
  gw = (FRAME_W + c - 1) / c;
  gh = (FRAME_H + c - 1) / c;
  const int ox = (gw * c - FRAME_W) >> 1, oy = (gh * c - FRAME_H) >> 1;
  const int f = c < 2 ? 2 : c;
  fw = (FRAME_W + f - 1) / f;
  fh = (FRAME_H + f - 1) / f;
  const int fx = (fw * f - FRAME_W) >> 1, fy = (fh * f - FRAME_H) >> 1;
  cell = c;
  for (int x = 0; x < FRAME_W; x++) GX[x] = (uint8_t)((x + ox) / c);
  for (int y = 0; y < FRAME_H; y++) GY[y] = (uint8_t)((y + oy) / c);
  for (int i = 0; i < fw; i++) X8[i] = (int16_t)(8 * (i * f - fx) + 4 * f);
  for (int i = 0; i < fh; i++) Y8[i] = (int16_t)(8 * (i * f - fy) + 4 * f);
  memset(T, 255, sizeof(T));
}

void tones(int s) {
  S = s;
  for (int j = 0; j < s; j++)
    for (int c = 0; c < 3; c++) pal[j * 3 + c] = RAMP[PICK[s][j] * 3 + c];
  memset(T, 255, sizeof(T));
}

inline int sn(int k) { return SIN[ph[k] >> 22]; }

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &kernel, 0.0f, 6.0f, 6.0f / 48.0f);
  PFParams::apply(input, 1, &retain, 0.5f, 1.0f, 0.5f / 48.0f);
  PFParams::apply(input, 2, &steps, -1.0f, 3.0f, 4.0f / 48.0f);
  PFParams::apply(input, 3, &cellk, -1.0f, 2.0f, 3.0f / 48.0f);
  const int pos = PFMath::ifloor(kernel * 10.5f + 0.5f);
  const int ret = PFMath::ifloor(retain * 256.0f + 0.5f);
  const int s = 3 + PFMath::ifloor(steps + 0.5f);
  const int c = 2 + PFMath::ifloor(cellk + 0.5f);
  if (c != cell) cut(c);
  if (s != S) tones(s);

  // the kernel for this frame: its nonzero weights scaled by Retain
  const int n = TN[pos];
  for (int k = 0; k < n; k++) {
    const int t = TI[pos * 12 + k];
    tw[k] = (TW[pos * 12 + k] * ret + 128) >> 8;
    tdy[k] = TDY[t];
    tdxF[k] = TDX[t];
    tdxR[k] = -TDX[t];
  }

  const uint32_t us = (uint32_t)(dt * 1000000.0f + 0.5f);
  for (int k = 0; k < NP; k++) ph[k] += us * (uint32_t)INC[k];

  // the lumps: where they stand, how wide, how bright, as tables along each axis
  for (int b = 0; b < NB; b++) {
    const int16_t* L = LUMP[b];
    const int q = b * 6;
    const int cx = L[0] * 8 + ((L[2] * 8 * sn(q)) >> 14) + ((L[3] * 8 * sn(q + 1)) >> 14);
    const int cy = L[1] * 8 + ((L[4] * 8 * sn(q + 2)) >> 14) + ((L[5] * 8 * sn(q + 3)) >> 14);
    const int rx = L[6] * 8 + ((L[8] * 8 * sn(q + 4)) >> 14);
    const int ry = L[7] * 8 + ((L[8] * 8 * sn(q + 4)) >> 14);
    amp[b] = L[9] + ((L[10] * sn(q + 5)) >> 14);
    const int rx2 = rx * rx, ry2 = ry * ry;
    for (int i = 0; i < fw; i++) {
      const int d = X8[i] - cx, a = d < 0 ? -d : d;
      IX[b * FRAME_W + i] = (int16_t)(a >= rx ? 1024 : (a * a * 1024) / rx2);
    }
    for (int i = 0; i < fh; i++) {
      const int d = Y8[i] - cy, a = d < 0 ? -d : d;
      IY[b * FRAME_H + i] = (int16_t)(a >= ry ? 1024 : (a * a * 1024) / ry2);
    }
  }
  // the slope: a tilt of the whole field whose direction wanders
  {
    const int th = (200 + ((150 * sn(24)) >> 14)) & 1023;
    const int as = 560 + ((200 * sn(25)) >> 14);
    const int kx = (as * SIN[(th + 256) & 1023]) >> 14, ky = (as * SIN[th]) >> 14;
    for (int i = 0; i < fw; i++) SLX[i] = (int16_t)(((X8[i] - 256) * kx) >> 10);
    for (int i = 0; i < fh; i++) SLY[i] = (int16_t)(((Y8[i] - 512) * ky) >> 10);
  }
  // the ridge: a band of light, about 22 LEDs across, whose angle, place and strength wander
  {
    const int al = (130 + ((190 * sn(26)) >> 14)) & 1023;
    const int cr = (SIN[(al + 256) & 1023] * 683) >> 10, sr = (SIN[al] * 683) >> 10;
    const int rho = (30 * 8 * sn(27)) >> 14;
    const int ar = 220 + ((200 * sn(28)) >> 14);
    for (int i = 0; i < fw; i++) RXg[i] = (int16_t)(((X8[i] - 256) * cr) >> 14);
    for (int i = 0; i < fh; i++) RYg[i] = (int16_t)((((Y8[i] - 512) * sr) >> 14) - rho);
    for (int k = 0; k < 128; k++) RID[k] = (int16_t)((RID0[k] * ar) >> 10);
  }

  // the scan
  memset(Ebuf, 0, sizeof(Ebuf));
  er[0] = Ebuf[0];
  er[1] = Ebuf[1];
  er[2] = Ebuf[2];
  const int a0 = amp[0], a1 = amp[1], a2 = amp[2], a3 = amp[3];
  const int S1 = S - 1, top = S - 2;
  const int16_t* ix0 = IX;
  const int16_t* ix1 = IX + FRAME_W;
  const int16_t* ix2 = IX + 2 * FRAME_W;
  const int16_t* ix3 = IX + 3 * FRAME_W;
  const int sh = c < 2 ? 1 : 0;
  for (int gy = 0; gy < gh; gy++) {
    // the light along this row of the light's grid, Q10 of full scale; at Cell 1 every other row shares it
    if (!sh || !(gy & 1)) {
      const int fy = gy >> sh;
      const int y0 = IY[fy], y1 = IY[FRAME_H + fy], y2 = IY[2 * FRAME_H + fy], y3 = IY[3 * FRAME_H + fy];
      const int sly = SLY[fy], ryg = RYg[fy];
      for (int fx = 0; fx < fw; fx++) {
        int v = BASE + ((a0 * FALL[ix0[fx] + y0] + a1 * FALL[ix1[fx] + y1] + a2 * FALL[ix2[fx] + y2] + a3 * FALL[ix3[fx] + y3]) >> 10);
        v += SLX[fx] + sly;
        int t = RXg[fx] + ryg;
        t = t < 0 ? -t : t;
        v += RID[t > 127 ? 127 : t];
        v += 128;
        VR[fx] = (int16_t)CURVE[v < 0 ? 0 : v > 1280 ? 1280 : v];
      }
    }
    const int rev = gy & 1;
    const int* tdx = rev ? tdxR : tdxF;
    int16_t* e0 = er[0];
    int16_t* tp[12];
    for (int k = 0; k < n; k++) tp[k] = er[tdy[k]] + 2 + tdx[k];
    const int base = gy * gw;
    for (int sx = 0; sx < gw; sx++) {
      const int gx = rev ? gw - 1 - sx : sx;
      // round the light with what has reached this cell, leaning to last frame's tone
      const int vp = VR[gx >> sh] * S1 + e0[gx + 2];
      int j0 = vp >> 10;
      j0 = j0 < 0 ? 0 : j0 > top ? top : j0;
      const int p = T[base + gx];
      const int th = p == 255 ? 512 : p > j0 ? 512 - HYST : 512 + HYST;
      const int j = vp - (j0 << 10) >= th ? j0 + 1 : j0;
      T[base + gx] = (uint8_t)j;
      int e = vp - (j << 10);
      e = e < -1024 ? -1024 : e > 1024 ? 1024 : e;
      for (int k = 0; k < n; k++) tp[k][gx] += (int16_t)((e * tw[k] + 128) >> 8);
    }
    // the next row's errors become this row's
    int16_t* spent = er[0];
    er[0] = er[1];
    er[1] = er[2];
    er[2] = spent;
    memset(spent, 0, sizeof(Ebuf[0]));
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (gw == 0) {
    PFCanvas::present();
    return;
  }
  for (int y = 0; y < FRAME_H; y++) {
    const int base = GY[y] * gw;
    for (int x = 0; x < FRAME_W; x++) {
      const int k = T[base + GX[x]] * 3;
      PFCanvas::setPixel(x, y, pal[k], pal[k + 1], pal[k + 2]);
    }
  }
  PFCanvas::present();
}
}  // namespace ErrorDiffusion
