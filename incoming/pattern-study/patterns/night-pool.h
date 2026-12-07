// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Night Pool
// Author:  patternflow-lab
// Lineage: Caustics read from the curvature of the water, the light falling as one over the determinant of the Jacobian of the refraction map (the focusing argument of Nye, Natural Focusing and Fine Structure of Light, 1999, from memory); original, a mood study
// Twin:    incoming/pattern-study/patterns/night-pool.js (the JavaScript is the source of truth)
//
// The device's copy of Night Pool, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. setup() builds a 1024-step sine in integers, the focus curve, a ring
// profile, a square-root table and the palette, with no libm at all. The
// light is worked out on a 32 by 64 grid, a cell to 2 by 2 LEDs: each cell
// adds six phase steps, reads the sine six times and does eighteen
// multiplies for the three curvatures, then the determinant and one table
// read. Each LED then mixes four cells with fixed quarter weights and reads
// the palette. The knobs rebuild the six waves only when they move. Nothing
// is allocated, the statics come to about 15 KB, and the clocks are 32-bit
// integers that wrap by themselves.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace NightPool {
const char* NAME = "Night Pool";
const char* const KNOB_LABELS[4] = {"Chop", "Depth", "Breeze", "Tint"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int GW = 32;  // the light grid, a cell to 2 by 2 LEDs
constexpr int GH = 64;
constexpr int NW = 6;  // waves on the water
constexpr int NISQ = GW * GW + GH * GH + 1;

// knobs, opening where the Lab opens them
float chopK = 0.0f;
float depthK = 2.0f;
float breezeK = 0.0f;
float tintK = 0.06f;

// palette keys: light, hue in degrees, saturation, value
static const int PK[6][4] = {{0, 210, 235, 30}, {56, 198, 228, 52}, {110, 184, 215, 104},
                             {170, 172, 175, 190}, {225, 166, 105, 245}, {255, 162, 40, 255}};
static const int WMK[NW] = {256, 331, 205, 422, 293, 179};
static const int WAK[NW] = {256, 214, 190, 150, 130, 110};

int16_t SIN[1024];  // Q14, 1024 steps a turn
uint8_t FOC[512];   // light by |det| of the refraction map, 1/128 steps
uint8_t ROWG[GH];   // the ceiling dims away from the pool, Q8
uint8_t WASH[GH];   // and the pool's own glow washes the near end
uint16_t RING[64];  // a drop's ring across its front, by distance in quarter cells
uint16_t ISQ[NISQ]; // square root in quarter cells of a squared distance in cells
uint8_t PAL[256 * 3];
uint8_t LG[GW * GH];  // the light of this frame

int16_t WU[NW];   // direction across half a turn, spread evenly
int16_t WFL[NW];  // 0 or 512: which way along it the wave runs
int16_t WM[NW];   // wavelength ratio, Q8
int16_t WA[NW];   // weight, Q8
int32_t WF[NW];   // frequency jitter, Q8
uint32_t PH0[NW]; // phase now, a turn is 2^32
int32_t DX[NW];   // phase step to the next cell across and down
int32_t DY[NW];
int32_t OM[NW];   // phase a millisecond
int32_t CXX[NW];  // curvature of each wave, Q12 at full sine
int32_t CYY[NW];
int32_t CXY[NW];
uint32_t PR[NW];  // a row's phase while drawing
uint32_t LF[NW];  // each wave's speed wanders on its own slow clock, so the six never fall back into step
static const uint32_t LR[NW] = {51747u, 32786u, 72796u, 40140u, 60493u, 28443u};  // 83, 131, 59, 107, 71 and 151 s
uint32_t AF[NW];  // and its heading and its strength on two more
static const uint32_t AR[NW] = {37449u, 23075u, 46280u, 27565u, 41297u, 19609u};  // 115, 186, 93, 156, 104 and 219 s
int32_t TH[NW];  // heading the knobs give, a turn is 1024
int32_t KK[NW];  // turns a cell, Q16
int32_t CI[NW];  // curvature, Q12

bool built = false;
int pal = -1, hue = 15, chop = 128, depth = 128, breeze = 0, kc = -1, kd = -1, kb = -999;
uint32_t tr = 0u, tms = 0u, ca = 0u, cb = 0u;
int rx = 0, ry = 0;
uint32_t r0 = 0u, rnext = 0u;
bool ron = false;

uint32_t rs = 1u;
static inline uint32_t rnd() {
  rs ^= rs << 13;
  rs ^= rs >> 17;
  rs ^= rs << 5;
  return rs;
}

static inline int clampi(int v, int a, int b) { return v < a ? a : v > b ? b : v; }

// integer square root, rounded down, of 0 <= n < 2^30
static int isqrt(int n) {
  int r = 0;
  int b = 1 << 28;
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

int CR = 0, CG = 0, CB = 0;
static void hsvTo(int h, int s, int v) {
  h = ((h % 1536) + 1536) % 1536;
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
static inline int dh(int deg) { return (deg * 1092) / 256; }  // degrees to Q8 sixths

static void setPalette() {
  const int sh = hue * 6;
  for (int i = 0; i < 256; i++) {
    int j = 1;
    while (j < 5 && i > PK[j][0]) j++;
    const int* a = PK[j - 1];
    const int* b = PK[j];
    const int f = ((i - a[0]) * 256) / (b[0] - a[0]);
    const int hd = a[1] + (((b[1] - a[1]) * f) >> 8);
    const int s = a[2] + (((b[2] - a[2]) * f) >> 8);
    const int v = a[3] + (((b[3] - a[3]) * f) >> 8);
    hsvTo(dh(hd) + sh, s, v);
    PAL[i * 3] = (uint8_t)CR;
    PAL[i * 3 + 1] = (uint8_t)CG;
    PAL[i * 3 + 2] = (uint8_t)CB;
  }
  pal = hue;
}

static void build(uint32_t seed) {
  rs = seed ? seed : 1u;
  for (int i = 0; i < 8; i++) rnd();
  for (int a = 0; a < 512; a++) {
    const int q = 260000 / (a * 32 + 520);
    FOC[a] = (uint8_t)(q > 255 ? 255 : q);
  }
  for (int y = 0; y < GH; y++) {
    ROWG[y] = (uint8_t)(168 + (y * 88) / (GH - 1));
    WASH[y] = (uint8_t)((y * y * 30) / ((GH - 1) * (GH - 1)));
  }
  for (int i = 0; i < 64; i++) {
    const int d = i - 24;
    int v = 0;
    if (d < 0) {
      const int e = 24 + d;
      v = e > 0 ? (e * e * 170) / 576 : 0;
    } else {
      const int e = 40 - d;
      v = (e * e * 170) / 1600;
    }
    RING[i] = (uint16_t)v;
  }
  for (int i = 0; i < NISQ; i++) ISQ[i] = (uint16_t)isqrt(i * 16);
  for (int i = 0; i < NW; i++) {
    WU[i] = (int16_t)(-256 + (i * 512 + 256) / NW + (int)(rnd() & 31u) - 16);
    WFL[i] = (int16_t)(rnd() & 512u);
    WM[i] = (int16_t)(WMK[i] + (int)(rnd() & 31u) - 16);
    WA[i] = (int16_t)WAK[i];
    WF[i] = 224 + (int)(rnd() & 63u);
    PH0[i] = rnd();
    LF[i] = rnd();
    AF[i] = rnd();
  }
}

// what the knobs make of the waves
static void waves() {
  const int c = chop;
  const int lam = c < 128 ? 6656 - ((3328 * c) >> 7) : 3328 - ((1536 * (c - 128)) >> 7);
  const int kbase = 16777216 / lam;  // turns a cell, Q16
  const int ab = breeze < 0 ? -breeze : breeze;
  const int spread = 256 - ((ab * 222) >> 7);
  const int base = 256 + breeze * 2;
  const int sd = 1500 + depth * 17;
  for (int i = 0; i < NW; i++) {
    TH[i] = base + ((WU[i] * spread) >> 8) + WFL[i];
    KK[i] = (kbase * WM[i]) >> 8;
    OM[i] = ((isqrt(KK[i] * 4096) * WF[i]) >> 8) * 110;
    CI[i] = (sd * WA[i]) >> 8;
  }
  kc = chop;
  kd = depth;
  kb = breeze;
}

// each frame: the headings and strengths as they have wandered, eight degrees and a fifth either way
static void sway() {
  for (int i = 0; i < NW; i++) {
    const int s = SIN[AF[i] >> 22];
    const int th = (TH[i] + ((s * 24) >> 14)) & 1023;
    const int k = KK[i];
    const int cs = SIN[(th + 256) & 1023], sn = SIN[th];
    DX[i] = (int32_t)((uint32_t)(k * cs) * 4u);
    DY[i] = (int32_t)((uint32_t)(k * sn) * 4u);
    const int ci = (CI[i] * (256 + ((SIN[((AF[i] >> 22) + 256) & 1023] * 51) >> 14))) >> 8;
    CXX[i] = -((ci * ((cs * cs) >> 14)) >> 14);
    CYY[i] = -((ci * ((sn * sn) >> 14)) >> 14);
    CXY[i] = -((ci * ((cs * sn) >> 14)) >> 14);
  }
}

void setup() {
  // Bhaskara's rational sine in integers, so the table matches the browser's bit for bit
  for (int i = 0; i < 512; i++) {
    const int64_t v = (int64_t)i * (512 - i);
    const int q = (int)((v * 262144) / (1310720 - 4 * v));
    SIN[i] = (int16_t)q;
    SIN[i + 512] = (int16_t)(-q);
  }
  built = false;
  pal = -1;
  hue = 15;
  chop = 128;
  depth = 128;
  breeze = 0;
  kc = -1;
  kd = -1;
  kb = -999;
  tr = 0u;
  tms = 0u;
  ron = false;
  rx = 0;
  ry = 0;
  r0 = 0u;
  build(esp_random());
  ca = rnd();
  cb = rnd();
  rnext = 3200u + (rnd() & 2047u);
  built = true;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &chopK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &depthK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &breezeK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &tintK, 0.0f, 1.0f, 1.0f / 48.0f);
  if (!built) return;
  chop = PFMath::ifloor((chopK + 1.0f) * 128.0f);
  depth = PFMath::ifloor(depthK * 64.0f);
  breeze = PFMath::ifloor(breezeK * 128.0f);
  hue = PFMath::ifloor(tintK * 256.0f);
  if (pal != hue) setPalette();
  if (kc != chop || kd != depth || kb != breeze) waves();
  tr += (uint32_t)(dt * 1000000.0f + 0.5f);
  const uint32_t ms = tr / 1000u;
  tr -= ms * 1000u;
  tms += ms;
  for (int i = 0; i < NW; i++) {
    LF[i] += LR[i] * ms;
    AF[i] += AR[i] * ms;
    const int32_t om = OM[i] + (((OM[i] >> 6) * SIN[LF[i] >> 22]) >> 12);  // 6 per cent either way
    PH0[i] -= (uint32_t)(om * (int32_t)ms);
  }
  sway();
  // the calm comes and goes on two slow clocks that never line up: 47 s and 73 s
  ca += 91382u * ms;
  cb += 58836u * ms;
  // a drop
  if (!ron && (int32_t)(tms - rnext) >= 0) {
    ron = true;
    r0 = tms;
    rx = 4 + (int)(rnd() % 24u);
    ry = 8 + (int)(rnd() % 48u);
  }
  if (ron && (int32_t)(tms - r0) > 9000) {
    ron = false;
    rnext = tms + 14000u + (rnd() % 21000u);
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!built) {
    PFCanvas::present();
    return;
  }
  // the calm: 0.78 to 1 of the curvature
  const int calm = 228 + (((SIN[ca >> 22] + SIN[cb >> 22]) * 28) >> 15);
  const int ra = ron ? (int32_t)(tms - r0) : 0;
  const int rr = (ra * 3) >> 6;
  const int rfade = ron ? 256 - (ra * 256) / 9000 : 0;
  // phases are told from the middle of the grid, so a wave that turns swings about the centre
  for (int i = 0; i < NW; i++) PR[i] = PH0[i] - (uint32_t)DX[i] * 16u - (uint32_t)DY[i] * 32u;
  for (int cy = 0; cy < GH; cy++) {
    const int g = ROWG[cy];
    uint32_t p0 = PR[0], p1 = PR[1], p2 = PR[2], p3 = PR[3], p4 = PR[4], p5 = PR[5];
    const int ddy = cy - ry;
    uint8_t* row = LG + cy * GW;
    for (int cx = 0; cx < GW; cx++) {
      const int s0 = SIN[p0 >> 22], s1 = SIN[p1 >> 22], s2 = SIN[p2 >> 22];
      const int s3 = SIN[p3 >> 22], s4 = SIN[p4 >> 22], s5 = SIN[p5 >> 22];
      int hxx = (CXX[0] * s0 + CXX[1] * s1 + CXX[2] * s2 + CXX[3] * s3 + CXX[4] * s4 + CXX[5] * s5) >> 14;
      int hyy = (CYY[0] * s0 + CYY[1] * s1 + CYY[2] * s2 + CYY[3] * s3 + CYY[4] * s4 + CYY[5] * s5) >> 14;
      int hxy = (CXY[0] * s0 + CXY[1] * s1 + CXY[2] * s2 + CXY[3] * s3 + CXY[4] * s4 + CXY[5] * s5) >> 14;
      int m = calm;
      int lift = WASH[cy];
      if (ron) {
        const int ddx = cx - rx;
        const int r = ISQ[ddx * ddx + ddy * ddy];
        const int d = r - rr + 24;
        if (d >= 0 && d < 64) {
          const int b = (RING[d] * rfade) >> 8;
          m += b;
          lift += b >> 2;
        }
      }
      hxx = clampi((hxx * m) >> 8, -16384, 16384);
      hyy = clampi((hyy * m) >> 8, -16384, 16384);
      hxy = clampi((hxy * m) >> 8, -16384, 16384);
      const int det = ((4096 + hxx) * (4096 + hyy) - hxy * hxy) >> 12;
      const int a = (det < 0 ? -det : det) >> 5;
      const int v = ((FOC[a > 511 ? 511 : a] * g) >> 8) + lift;
      row[cx] = (uint8_t)(v > 255 ? 255 : v);
      p0 += (uint32_t)DX[0];
      p1 += (uint32_t)DX[1];
      p2 += (uint32_t)DX[2];
      p3 += (uint32_t)DX[3];
      p4 += (uint32_t)DX[4];
      p5 += (uint32_t)DX[5];
    }
    for (int i = 0; i < NW; i++) PR[i] += (uint32_t)DY[i];
  }
  // up to the LEDs: each LED sits a quarter of the way between two cell centres
  for (int y = 0; y < FRAME_H; y++) {
    const int cy0 = (y - 1) >> 1;
    const int ya = cy0 < 0 ? 0 : cy0;
    const int yb = cy0 + 1 > GH - 1 ? GH - 1 : cy0 + 1;
    const int wy = (y & 1) ? 1 : 3;
    const uint8_t* ra0 = LG + ya * GW;
    const uint8_t* rb0 = LG + yb * GW;
    for (int x = 0; x < FRAME_W; x++) {
      const int cx0 = (x - 1) >> 1;
      const int xa = cx0 < 0 ? 0 : cx0;
      const int xb = cx0 + 1 > GW - 1 ? GW - 1 : cx0 + 1;
      const int wx = (x & 1) ? 1 : 3;
      const int top = ra0[xa] * (4 - wx) + ra0[xb] * wx;
      const int bot = rb0[xa] * (4 - wx) + rb0[xb] * wx;
      const int o = ((top * (4 - wy) + bot * wy) >> 4) * 3;
      PFCanvas::setPixel(x, y, PAL[o], PAL[o + 1], PAL[o + 2]);
    }
  }
  PFCanvas::present();
}
}  // namespace NightPool
