// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Blue Tide
// Author:  patternflow-lab
// Lineage: original, pattern round 374; blue tides, the night glow of dinoflagellates such as Lingulodinium and Noctiluca, which flash blue where the water is sheared; the wave rows come from linear shoaling with the along-shore wavenumber held fixed (Snell's law), so crests bend to meet the beach, and the breaking test is the breaker index of Galvin (1968)
// Twin:    incoming/pattern-study/patterns/blue-tide.js (the JavaScript is the source of truth)
//
// The device's copy of Blue Tide, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. setup() builds the tables once: a sine, an easing curve, the
// wavelength and phase of two swells by row, the sandbar and the rip channel
// ramp by row, the glow of a broken wave and of an unbroken one by distance
// from the crest, soft foam, the swash edge, a tone curve and a colour ramp.
// The wavelength tables are built again when Period turns and the colour ramp
// when Hue turns. setup() also runs 240 steps, so the sand is already wet. A
// 33 ms step moves twelve wandering values, turns four bends, works out the
// two swell phases, the height of the swell, the sandbar across the panel,
// the edge of the wash and how far down the sand is wet. A frame draws every
// LED the same way: a phase, a crest number, one table read for the glow at
// that distance, two for the foam and the crest's size, and a depth test
// against the sandbar. The second swell is plainer and draws from row 60 down;
// no swell is drawn on dry sand. The plankton are one hash for each two by
// two LEDs. No libm call runs, nothing is allocated after setup(), and the
// statics come to about 19 KB.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace BlueTide {
const char* NAME = "Blue Tide";
const char* const KNOB_LABELS[4] = {"Swell", "Period", "Angle", "Hue"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int STEP_US = 33333;
constexpr int YS = 100;

// knobs, opening where the Lab opens them
float swellK = 0.0f;
float periodK = 2.0f;
float angleK = 0.0f;
float hueK = 0.06f;

int16_t SIN[1024];  // Q14, 1024 steps a turn
int16_t EASE[257];
int16_t LAMA[FRAME_H];
int16_t LAMB[FRAME_H];
int32_t PHIA[FRAME_H];
int32_t PHIB[FRAME_H];
int16_t RIBS[FRAME_H];
int16_t DEP0[FRAME_H];
int16_t GAU[FRAME_H];
int16_t CHY[FRAME_H];
uint8_t BORE[256];
uint8_t SWL[256];
uint8_t NZ[4096];
uint8_t TMP[4096];
uint8_t OFX[32];
uint8_t OFY[64];
int32_t GA[FRAME_W];
uint8_t SPR[32];
uint8_t SPB[32];
int DENX[32];
const uint8_t ENV8[8] = {255, 205, 160, 120, 85, 55, 32, 14};
uint8_t DENS[32];
uint32_t PAL[256];  // red, green and blue packed, and bit 24 set when the LED is bright enough to show
uint8_t SHP[128];
uint8_t SWT[256];
uint8_t WMK[64];
uint8_t TONE[512];

const int STOPS[7][4] = {
    {0, 0, 0, 0}, {20, 0, 4, 24}, {50, 0, 26, 96}, {100, 0, 80, 200}, {160, 30, 170, 255}, {215, 150, 235, 255}, {255, 235, 255, 255},
};

// what wanders: init, low, high, shortest and longest stay in steps
const int NW = 12;
const int WI[NW][5] = {
    {0, -14, 14, 600, 1500},
    {0, -50, 50, 500, 1300},
    {512, 0, 1024, 900, 2000},
    {150, 90, 210, 700, 1700},
    {0, -128, 128, 500, 1300},
    {256, 150, 256, 600, 1500},
    {48, 36, 72, 800, 1800},
    {220, 150, 256, 700, 1700},
    {192, 100, 290, 600, 1500},
    {192, 100, 290, 700, 1700},
    {256, 120, 400, 500, 1400},
    {256, 120, 400, 600, 1600},
};

bool built = false;
int acc = 0;
uint32_t tick = 0, sa = 0, sb = 0, pa = 0, pb = 0, wpc = 0, wpr = 0, wpd = 0, wpe = 0;
int wf[NW], wt[NW], wk[NW], wd[NW];
int hk = 15, k1q = 128, k2q = 128, k3q = 128, fa = 364, fb = 455, lamK = -1, palHk = -1;
int tA = 0, tB = 0, kxA = 0, kxB = 0, hwA = 100, hwB = 60, rich = 256;
int32_t CHX[FRAME_W];
int32_t WCX[FRAME_W];
int32_t WRY[FRAME_H];
int32_t EDG[FRAME_W];
int32_t SWI[FRAME_W];
int32_t WET[FRAME_W];  // how far down the wash has wetted the sand, Q4 rows

uint32_t rs = 1;
inline uint32_t rnd() {
  rs ^= rs << 13;
  rs ^= rs >> 17;
  rs ^= rs << 5;
  return rs;
}
inline int rr(int n) { return (int)((rnd() >> 8) % (uint32_t)n); }

inline uint32_t hsh(uint32_t a, uint32_t b, uint32_t c) {
  uint32_t h = (a * 0x9e3779b1u) ^ (b * 0x85ebca77u) ^ (c * 0xc2b2ae3du);
  h ^= h >> 15;
  h *= 0x2c1b3c6du;
  h ^= h >> 12;
  return h;
}

int isqrt(int n) {
  int r = 0, b = 1 << 30;
  while (b > n) b >>= 2;
  while (b) {
    if (n >= r + b) {
      n -= r + b;
      r = (r >> 1) + b;
    } else r >>= 1;
    b >>= 2;
  }
  return r;
}

// exp(-x) with x in Q12, in Q14: (1 / (1 + x/64)) ^ 64 by six squarings
int expneg(int xq) {
  const int a = xq >> 6;
  int64_t v = ((int64_t)4096 * 65536) / (4096 + a);
  for (int i = 0; i < 6; i++) v = (v * v) / 65536;
  return (int)(v >> 2);
}
// 255 * exp(-n / den), n and den in the same unit
inline int ex255(int n, int den) { return (255 * expneg((n * 4096) / den)) >> 14; }

// rotate a colour about the grey axis by a / 1024 of a turn, in YIQ
void hrot(int r, int g, int b, int a, int* out) {
  const int y = (77 * r + 150 * g + 29 * b) >> 8;
  const int i = (153 * r - 70 * g - 82 * b) >> 8;
  const int q = (54 * r - 134 * g + 80 * b) >> 8;
  const int c = SIN[(a + 256) & 1023];
  const int s = SIN[a & 1023];
  const int i2 = (i * c - q * s) >> 14;
  const int q2 = (i * s + q * c) >> 14;
  int R = y + ((245 * i2 + 159 * q2) >> 8);
  int G = y + ((-70 * i2 - 166 * q2) >> 8);
  int B = y + ((-283 * i2 + 436 * q2) >> 8);
  out[0] = R < 0 ? 0 : R > 255 ? 255 : R;
  out[1] = G < 0 ? 0 : G > 255 ? 255 : G;
  out[2] = B < 0 ? 0 : B > 255 ? 255 : B;
}

void buildPalette(int h) {
  const int a = ((h - 15) * 4) & 1023;
  int rot[7][4];
  for (int j = 0; j < 7; j++) {
    rot[j][0] = STOPS[j][0];
    hrot(STOPS[j][1], STOPS[j][2], STOPS[j][3], a, &rot[j][1]);
  }
  for (int g = 0; g < 256; g++) {
    int j = 0;
    while (j < 5 && g >= rot[j + 1][0]) j++;
    const int span = rot[j + 1][0] - rot[j][0];
    const int t = ((g - rot[j][0]) * 256) / span;
    int c3[3];
    for (int c = 0; c < 3; c++) c3[c] = rot[j][1 + c] + (((rot[j + 1][1 + c] - rot[j][1 + c]) * t) >> 8);
    PAL[g] = (uint32_t)(c3[0] | (c3[1] << 8) | (c3[2] << 16) | (c3[0] > 19 || c3[1] > 19 || c3[2] > 19 ? 1 << 24 : 0));
  }
}

// wavelength by row from the open sea (l0, Q3 LEDs) to the beach, and the phase that adds up from it
void buildWaves(int l0) {
  const int l0b = (l0 * 19) >> 5;
  int ph = 0, phb = 0;
  for (int y = 0; y < FRAME_H; y++) {
    const int s = y < YS ? YS - y : 0;
    const int D = s + 4;
    const int r = isqrt((D << 16) / (D + 40));
    LAMA[y] = (int16_t)((l0 * r) >> 8);
    LAMB[y] = (int16_t)((l0b * r) >> 8);
    PHIA[y] = ph;
    PHIB[y] = phb;
    ph += 32768 / LAMA[y];
    phb += 32768 / LAMB[y];
  }
}

void build() {
  for (int i = 0; i < 512; i++) {
    const int64_t v = (int64_t)i * (512 - i);
    const int q = (int)((v * 262144) / (1310720 - 4 * v));
    SIN[i] = (int16_t)q;
    SIN[i + 512] = (int16_t)(-q);
  }
  for (int i = 0; i <= 256; i++) EASE[i] = (int16_t)((16384 - SIN[(2 * i + 256) & 1023]) >> 1);
  for (int g = 0; g < 512; g++) TONE[g] = (uint8_t)(g <= 170 ? g : 170 + (85 * (g - 170)) / (g - 85));
  for (int y = 0; y < FRAME_H; y++) {
    DEP0[y] = (int16_t)(y < YS ? 8 * (YS - y) + 10 : 10);
    RIBS[y] = (int16_t)(84 + (y * 70) / YS);
    const int dy = y - 62;
    GAU[y] = (int16_t)(ex255(dy * dy, 49) + (ex255(dy * dy, 49) >> 8));
    int c = 0;
    if (y >= 52 && y < 66) c = ((y - 52) * 200) / 14;
    else if (y >= 66 && y < 90) c = 200;
    else if (y >= 90 && y < 100) c = ((100 - y) * 200) / 10;
    CHY[y] = (int16_t)c;
  }
  for (int i = 0; i < 256; i++) {
    const int d = i - 32;
    if (d < 0) {
      BORE[i] = (uint8_t)ex255(-d, 6);
      SWL[i] = (uint8_t)ex255(d * d * 2, 324);
    } else {
      const int a = ex255(d, 20);
      const int b = ex255(d, 44);
      BORE[i] = (uint8_t)((a * 150 + b * 100) >> 8);
      SWL[i] = (uint8_t)ex255(d * d, 324);
    }
  }
  // foam: random, then two soft passes each way, then stretched
  for (int i = 0; i < 4096; i++) NZ[i] = (uint8_t)rr(256);
  for (int pass = 0; pass < 2; pass++) {
    for (int y = 0; y < 64; y++)
      for (int x = 0; x < 64; x++) TMP[y * 64 + x] = (uint8_t)((NZ[y * 64 + ((x + 63) & 63)] + NZ[y * 64 + x] * 2 + NZ[y * 64 + ((x + 1) & 63)]) >> 2);
    for (int y = 0; y < 64; y++)
      for (int x = 0; x < 64; x++) NZ[y * 64 + x] = (uint8_t)((TMP[((y + 63) & 63) * 64 + x] + TMP[y * 64 + x] * 2 + TMP[((y + 1) & 63) * 64 + x]) >> 2);
  }
  int lo = 255, hi = 0;
  for (int i = 0; i < 4096; i++) {
    if (NZ[i] < lo) lo = NZ[i];
    if (NZ[i] > hi) hi = NZ[i];
  }
  for (int i = 0; i < 4096; i++) NZ[i] = (uint8_t)(((NZ[i] - lo) * 255) / (hi - lo + 1));
  for (int i = 0; i < 32; i++) OFX[i] = (uint8_t)rr(256);
  for (int i = 0; i < 64; i++) OFY[i] = (uint8_t)rr(256);
  for (int i = 0; i < 32; i++) DENS[i] = (uint8_t)(3 + i * 2);
  // the swash: a wash runs up fast and back slowly
  for (int u = 0; u < 256; u++) {
    int v = 0;
    if (u < 20) v = (255 * u) / 20;
    else if (u < 170) {
      const int lin = 255 - ((u - 20) * 255) / 150;
      v = (lin * lin) >> 8;
    }
    SWT[u] = (uint8_t)v;
  }
  // the edge of the wash, from -64 to +190 in Q4 rows past the edge in steps of two
  for (int i = 0; i < 128; i++) {
    const int d = -64 + 2 * i;
    int v;
    if (d <= 0) v = (ex255(-d, 28) * 190 + ex255(-d, 90) * 65) >> 8;
    else v = (ex255(d, 40) * 110) >> 8;
    SHP[i] = (uint8_t)v;
  }
  // coverage of water, in Q4 rows past the edge in steps of one: full to -8, none from 40
  for (int i = 0; i < 64; i++) {
    const int d = -16 + i;
    int v = 255;
    if (d > -8) v = d >= 40 ? 0 : ((40 - d) * 255) / 48;
    WMK[i] = (uint8_t)v;
  }
}

void wander() {
  for (int i = 0; i < NW; i++) {
    wk[i]++;
    if (wk[i] >= wd[i]) {
      wf[i] = wt[i];
      wt[i] = WI[i][1] + rr(WI[i][2] - WI[i][1]);
      wk[i] = 0;
      wd[i] = WI[i][3] + rr(WI[i][4] - WI[i][3]);
    }
  }
}

inline int wv(int i) {
  const int e = EASE[(wk[i] * 256) / wd[i]];
  return wf[i] + (((wt[i] - wf[i]) * e) >> 14);
}

void setKnobs(float k1, float k2, float k3, float k4) {
  k1 = k1 < -1.0f ? -1.0f : k1 > 1.0f ? 1.0f : k1;
  k2 = k2 < 0.0f ? 0.0f : k2 > 4.0f ? 4.0f : k2;
  k3 = k3 < -1.0f ? -1.0f : k3 > 1.0f ? 1.0f : k3;
  k4 = k4 < 0.0f ? 0.0f : k4 > 1.0f ? 1.0f : k4;
  k1q = PFMath::ifloor((k1 + 1.0f) * 128.0f);
  k2q = PFMath::ifloor(k2 * 64.0f);
  k3q = PFMath::ifloor((k3 + 1.0f) * 128.0f);
  hk = PFMath::ifloor(k4 * 256.0f) & 255;
  fa = 284 + ((k2q * 160) >> 8);
  fb = (fa * 5) >> 2;
}

void step() {
  tick = tick + 1u;
  wander();
  sa += 218u;
  sb += 143u;
  pa += (uint32_t)fa;
  pb += (uint32_t)fb;
  tA = (int)(pa >> 4) + wv(4);
  tB = (int)(pb >> 4);
  // sets: two slow sines multiplied and squared, so big waves come now and then
  const int a = (int)((sa >> 8) & 1023u);
  const int b = (int)((sb >> 8) & 1023u);
  const int u = 16384 + SIN[a];
  const int v = 16384 + SIN[b];
  const int s1 = (u * v) >> 15;
  const int s2 = (s1 * s1) >> 15;
  const int hbase = 28 + ((k1q * 150) >> 8);
  const int setf = 185 + ((s2 * 71) >> 15);
  hwA = (hbase * setf) >> 8;
  hwB = (hwA * wv(3)) >> 8;
  rich = wv(5);
  kxA = 36 + (((k3q - 128) * 70) >> 7) + wv(0);
  kxB = -((kxA * 3) >> 2) + wv(1);
  wpc += (uint32_t)wv(8);
  wpr += (uint32_t)wv(9);
  wpd += (uint32_t)wv(10);
  wpe += (uint32_t)wv(11);
  const int wcp = (int)(wpc >> 8);
  const int wrp = (int)(wpr >> 8);
  const int wdp = (int)(wpd >> 8);
  const int wep = (int)(wpe >> 8);
  // the sandbar, cut by the rips
  const int per = wv(6);
  const int chd = wv(7);
  const int off = wv(2);
  for (int x = 0; x < FRAME_W; x++) {
    const int ph = ((((x << 4) + off) * 1024) / (per << 4));
    const int c14 = SIN[(ph + 256) & 1023];
    int m = c14 - 8192;
    if (m < 0) m = 0;
    const int m8 = m >> 5;
    const int ch = (m8 * chd) >> 8;
    CHX[x] = ch;
    WCX[x] = (SIN[((x << 3) + wcp) & 1023] >> 4) + (SIN[((x * 20) + wdp) & 1023] >> 4);
  }
  for (int y = 0; y < FRAME_H; y++) WRY[y] = (SIN[((y * 5) + wrp) & 1023] >> 4) + (SIN[((y * 13) + wep) & 1023] >> 4);
  // the swash
  const int ps = (tA - PHIA[YS]) & 4095;
  for (int x = 0; x < FRAME_W; x++) {
    const int ux = ((ps - ((kxA * x) >> 2) - (WCX[x] >> 2)) & 4095) >> 4;
    const int sw = SWT[ux];
    const int fing = NZ[(ux >> 2) * 64 + x] - 128;
    const int wob = (SIN[(int)(((uint32_t)(x * 19) + tick * 5u) & 1023u)] >> 10) + ((NZ[(int)((tick >> 3) & 63u) * 64 + x] - 128) >> 4);
    EDG[x] = (YS << 4) + (((hwA + 60) * 2 * sw) >> 8) + ((fing * sw) >> 9) + wob;
    const int dry = WET[x] - ((tick & 3u) == 0u ? 1 : 0);
    WET[x] = EDG[x] > dry ? EDG[x] : dry;
    SWI[x] = 24 + ((sw * 231) >> 8);
  }
}

void setup() {
  built = false;
  acc = 0;
  for (int i = 0; i < NW; i++) {
    wf[i] = WI[i][0];
    wt[i] = WI[i][0];
    wk[i] = 0;
    wd[i] = 400;
  }
  hk = 15;
  k1q = 128;
  k2q = 128;
  k3q = 128;
  fa = 364;
  fb = 455;
  lamK = -1;
  palHk = -1;
  tick = 0;
  sa = sb = pa = pb = wpc = wpr = wpd = wpe = 0;
  tA = tB = kxA = kxB = 0;
  hwA = 100;
  hwB = 60;
  rich = 256;
  const uint32_t seed = esp_random();
  rs = seed | 1u;
  build();
  setKnobs(0.0f, 2.0f, 0.0f, 0.06f);
  buildPalette(hk);
  palHk = hk;
  lamK = k2q;
  buildWaves(448 - k2q);
  built = true;
  for (int x = 0; x < FRAME_W; x++) WET[x] = 0;
  tick = (uint32_t)rr(60000);
  pa = rnd();
  pb = rnd();
  sa = rnd() & 0xfffffu;
  sb = rnd() & 0xfffffu;
  wpc = rnd();
  wpr = rnd();
  wpd = rnd();
  wpe = rnd();
  for (int i = 0; i < NW; i++) {
    wf[i] = WI[i][1] + rr(WI[i][2] - WI[i][1]);
    wt[i] = WI[i][1] + rr(WI[i][2] - WI[i][1]);
    wk[i] = rr(300);
    wd[i] = WI[i][3] + rr(WI[i][4] - WI[i][3]);
  }
  for (int i = 0; i < 240; i++) step(); // a full wash, so the sand is already wet
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &swellK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &periodK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &angleK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &hueK, 0.0f, 1.0f, 1.0f / 48.0f);
  if (!built) return;
  setKnobs(swellK, periodK, angleK, hueK);
  if (palHk != hk) {
    buildPalette(hk);
    palHk = hk;
  }
  if (lamK != k2q) {
    buildWaves(448 - k2q);
    lamK = k2q;
  }
  const uint32_t us = (uint32_t)(dt * 1000000.0f + 0.5f);
  acc += (int)us;
  if (acc > 8 * STEP_US) acc = 8 * STEP_US;
  while (acc >= STEP_US) {
    step();
    acc -= STEP_US;
  }
}

// glow of one swell at a point: P is its phase here, lam its wavelength, hw its height, x the column
inline int swell(int P, int lam, int hw, int x, int D, int rib) {
  const int n = ((P + 1024) >> 12) & 63;
  const int psiu = ((P + 1024) & 4095) - 1024;
  int idx = ((psiu * lam) >> 12) + 32;
  idx = idx < 0 ? 0 : idx > 255 ? 255 : idx;
  // nothing to draw: no ribbon here and the wave cannot break at this depth
  if (SWL[idx] == 0 && D >= ((hw * 280) >> 8)) return 0;
  const int nz = NZ[((n * 7) & 63) * 64 + ((x + n * 11) & 63)];
  const int amp = 90 + ((nz * 190) >> 8);
  const int hh = (hw * amp) >> 8;
  const int raw = hh - D;
  if (raw <= 0) return (SWL[idx] * ((amp * rib) >> 8)) >> 8;
  int bb = raw * 4;
  bb = bb > 255 ? 255 : bb;
  const int fo = NZ[(((idx >> 5) + n * 5) & 63) * 64 + ((x + n * 13) & 63)];
  int G = (BORE[idx] * bb) >> 8;
  G = (G * (130 + ((fo * 126) >> 8))) >> 8;
  G += (((SWL[idx] * (256 - bb)) >> 8) * ((amp * rib) >> 8)) >> 8;
  return G;
}

// the second swell, plainer: its crests are all one size and the foam is not told apart
inline int swellB(int P, int lam, int hw, int x, int D, int rib) {
  const int psiu = ((P + 1024) & 4095) - 1024;
  int idx = ((psiu * lam) >> 12) + 32;
  idx = idx < 0 ? 0 : idx > 255 ? 255 : idx;
  if (SWL[idx] == 0 && D >= ((hw * 280) >> 8)) return 0;
  const int amp = 110 + ((NZ[x] * 140) >> 8);
  const int raw = ((hw * amp) >> 8) - D;
  const int rb = (SWL[idx] * ((amp * rib) >> 8)) >> 8;
  if (raw <= 0) return rb;
  int bb = raw * 4;
  bb = bb > 255 ? 255 : bb;
  return ((BORE[idx] * bb) >> 8) + ((rb * (256 - bb)) >> 8);
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (built) {
    const int hq0 = hwA * 3;
    const int hq1 = hwB * 3;
    for (int i = 0; i < 32; i++) DENX[i] = (((DENS[i] * 220) >> 8) * rich) >> 8;
    for (int y = 0; y < FRAME_H; y++) {
      const int baseA = tA - PHIA[y] - WRY[y];
      const int baseB = tB - PHIB[y] - WRY[(y * 3 + 37) & 127];
      const int lamA = LAMA[y];
      const int lamB = LAMB[y];
      const int bhg = (240 * GAU[y]) >> 8;
      const int dbase = DEP0[y] - bhg;
      const int ck = bhg + CHY[y];
      const bool useB = y >= 60;
      const bool swashRow = y >= YS - 14;
      const int rib = RIBS[y];
      if ((y & 1) == 0) {
        const int ofy = OFY[y >> 1];
        for (int cx = 0; cx < 32; cx++) {
          const int o = (OFX[cx] + ofy) & 7;
          const uint32_t h = hsh((uint32_t)cx, (uint32_t)(y >> 1), (tick + (uint32_t)o) >> 3);
          SPR[cx] = (uint8_t)((h >> 8) & 255u);
          SPB[cx] = (uint8_t)((ENV8[(tick + (uint32_t)o) & 7u] * 150) >> 8);
        }
      }
      // the swells are drawn on every second column and the columns between take the mean of their neighbours
      for (int x = 0; x < FRAME_W; x += 2) {
        int D = dbase + ((CHX[x] * ck) >> 8);
        if (D < 8) D = 8;
        // past the wash the sand shows no sea, so the swells are not asked
        const int dq = swashRow ? (y << 4) - EDG[x] : -1000;
        int g = dq < 40 ? swell(baseA - kxA * x - WCX[x], lamA, hq0, x, D, rib) : 0;
        if (useB && dq < 40) g += swellB(baseB - kxB * x - (WCX[(x + 21) & 63] >> 1), lamB, hq1, x, D, rib >> 1);
        GA[x] = g;
      }
      for (int x = 0; x < FRAME_W; x++) {
        const int dyq = swashRow ? (y << 4) - EDG[x] : -1000;
        int G = (x & 1) == 0 ? GA[x] : (GA[x - 1] + GA[x < FRAME_W - 1 ? x + 1 : x - 1]) >> 1;
        if (swashRow) {
          const int wi = dyq < -16 ? 0 : dyq > 47 ? 63 : dyq + 16;
          G = (G * WMK[wi]) >> 8;
          int si = (dyq + 64) >> 1;
          si = si < 0 ? 0 : si > 127 ? 127 : si;
          G += (SHP[si] * SWI[x]) >> 8;
          const int wl = WET[x] - (y << 4);
          if (dyq > 0 && wl > 0) G += ((wl > 64 ? 64 : wl) * (96 + (NZ[((y * 3) & 63) * 64 + x] >> 1))) >> 7;
        }
        G = TONE[G > 511 ? 511 : G];
        // single plankton, in cells of two by two
        const int cx = x >> 1;
        if ((int)SPR[cx] < DENX[G >> 3]) {
          G += SPB[cx];
          G = G > 255 ? 255 : G;
        }
        const uint32_t pv = PAL[G];
        if (pv >> 24) PFCanvas::setPixel(x, y, (uint8_t)(pv & 255u), (uint8_t)((pv >> 8) & 255u), (uint8_t)((pv >> 16) & 255u));
      }
    }
  }
  PFCanvas::present();
}
}  // namespace BlueTide
