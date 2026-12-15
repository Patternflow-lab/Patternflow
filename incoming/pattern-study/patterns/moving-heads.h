// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Moving Heads
// Author:  patternflow-lab
// Lineage: concert moving-head fixtures with a prism and a blinder cue, seen from the house through haze (details from memory, not checked); original, pattern round 396
// Twin:    incoming/pattern-study/patterns/moving-heads.js (the JavaScript is the source of truth)
//
// The device's copy of Moving Heads, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integers. The state is the smoothed knobs, the times
// and shape of the last hit and blackout, and a few slow drifts and
// per-light offsets that pick a new target at random times. setup() builds
// the sine, the hue wheel, a beam's cross section, the skirt of lit smoke,
// a floor spot, the tone curve and two 64 by 64 tiles of smoke. A frame
// works out twelve lights' targets, widths and colours (a handful of table
// reads each) and then walks the rows. A row asks each beam that crosses
// it for its centre and width, adds a core and a skirt a few LEDs wide to
// two row buffers, adds the floor spots and the lenses that touch the row,
// and ends with one pass over the 64 LEDs that multiplies the skirt by the
// smoke, adds the lit haze and the hit, and runs the tone curve. No libm
// call runs after setup() and nothing is allocated.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace MovingHeads {
const char* NAME = "Moving Heads";
const char* const KNOB_LABELS[4] = {"Aim", "Sweep", "Haze", "Hue"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = FRAME_W;
constexpr int H = FRAME_H;
constexpr int NFF = 7;   // lights on the front truss
constexpr int NFB = 5;   // lights on the truss behind it
constexpr int NF = NFF + NFB;
constexpr int NB = NF * 3;  // beams: each light, and the two copies a prism adds to the front ones
constexpr int OY = 3 * 256;    // the front truss, Q8 rows
constexpr int OYB = 13 * 256;  // the back truss
constexpr int FLOORY = 94 * 256;  // the nearest floor spot sits here, Q8 rows

// knobs, opening where the Lab opens them
float aimK = 0.0f;
float sweepK = 2.0f;
float hazeK = 0.0f;
float hueK = 0.06f;

static int16_t SIN[1024];  // Q14, 1024 steps a turn
static uint8_t PR[256], PG[256], PB[256];
static int16_t CORE[65];
static int16_t SKIRT[65];
static int16_t SPOT[620];
static int16_t SQ[64];
static int INV8[256];
static int16_t ALT[256];
static int16_t ALR[64];
static int16_t TONE[1024];
// pulled apart round the middle so the smoke has clear patches and dense ones
static inline int clamp8(int v) {
  return v < 0 ? 0 : v > 255 ? 255 : v;
}
static uint8_t FA[64 * 64];
static uint8_t FB[64 * 64];

static uint32_t rs = 1u;
static uint32_t rnd() {
  rs ^= rs << 13;
  rs ^= rs >> 17;
  rs ^= rs << 5;
  return rs;
}

static uint32_t hashv(int x, int y, int s) {
  uint32_t h = (uint32_t)x * 0x27d4eb2du ^ (uint32_t)y * 0x165667b1u ^ (uint32_t)s * 0x9e3779b1u;
  h = (h ^ (h >> 15)) * 0x85ebca6bu;
  h = (h ^ (h >> 13)) * 0xc2b2ae35u;
  return h ^ (h >> 16);
}

static inline int phase(uint32_t t, uint32_t m) {
  return (int)(((t * m) >> 16) & 1023u);
}

static int isqrt(int n) {
  int r = 0;
  int b = 1 << 30;
  while (b > n) b >>= 2;
  while (b != 0) {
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

static int vnoise(int x, int y, int cells, int seed) {
  const int xq = (x * cells * 256) >> 6;
  const int yq = (y * cells * 256) >> 6;
  const int ix = xq >> 8;
  const int iy = yq >> 8;
  int fx = xq & 255;
  int fy = yq & 255;
  fx = (fx * fx * (768 - 2 * fx)) >> 16;
  fy = (fy * fy * (768 - 2 * fy)) >> 16;
  const int x1 = (ix + 1) % cells;
  const int y1 = (iy + 1) % cells;
  const int a = (int)(hashv(ix, iy, seed) & 255u);
  const int b = (int)(hashv(x1, iy, seed) & 255u);
  const int c = (int)(hashv(ix, y1, seed) & 255u);
  const int d = (int)(hashv(x1, y1, seed) & 255u);
  const int top = a * 256 + (b - a) * fx;
  const int bot = c * 256 + (d - c) * fx;
  return (top * 256 + (bot - top) * fy) >> 16;
}

static bool tabled = false;
static void buildTables() {
  if (tabled) return;
  for (int i = 0; i < 512; i++) {
    const int v = i * (512 - i);
    const int q = (int)(((int64_t)v * 262144) / (1310720 - 4 * v));
    SIN[i] = (int16_t)q;
    SIN[i + 512] = (int16_t)(-q);
  }
  for (int i = 0; i < 256; i++) {
    const int h6 = i * 6;
    const int k = h6 >> 8;
    const int f = h6 & 255;
    const int s = 238;
    const int p = (255 * (255 - s)) >> 8;
    const int q = (255 * (255 - ((s * f) >> 8))) >> 8;
    const int u = (255 * (255 - ((s * (255 - f)) >> 8))) >> 8;
    int r = 255, g = u, b = p;
    if (k == 1) { r = q; g = 255; b = p; }
    else if (k == 2) { r = p; g = 255; b = u; }
    else if (k == 3) { r = p; g = q; b = 255; }
    else if (k == 4) { r = u; g = p; b = 255; }
    else if (k == 5) { r = 255; g = p; b = q; }
    PR[i] = (uint8_t)r;
    PG[i] = (uint8_t)g;
    PB[i] = (uint8_t)b;
  }
  for (int i = 0; i < 65; i++) {
    const int64_t i3 = (int64_t)i * i * i;
    CORE[i] = (int16_t)((256LL * 1073741824LL) / (1073741824LL + i3 * i3));
    const int s = 64 - i;
    SKIRT[i] = (int16_t)((256 * s * s * s) >> 18);
  }
  for (int i = 0; i < 620; i++) {
    const int sc = 288 - i;
    const int c = sc > 0 ? (256 * sc * sc) / 82944 : 0;
    const int sh = 620 - i;
    const int h = (56 * sh * sh) / 384400;
    SPOT[i] = (int16_t)(c + h);
  }
  for (int i = 0; i < 64; i++) SQ[i] = (int16_t)isqrt((1024 + i * i) * 64);
  for (int i = 0; i < 256; i++) INV8[i] = (32 << 16) / (i * 8 + 4);
  for (int k = 0; k < 256; k++) ALT[k] = (int16_t)(130 + (22400 / (64 + k)));
  for (int k = 0; k < 64; k++) {
    const int v = k < 56 ? 256 * (56 - k) / 56 : 0;
    ALR[k] = (int16_t)((v * v) >> 8);
  }
  for (int v = 0; v < 1024; v++) {
    if (v <= 200) {
      TONE[v] = (int16_t)v;
    } else {
      const int x = v - 200;
      TONE[v] = (int16_t)(200 + (55 * x / (x + 55)));
    }
  }
  for (int y = 0; y < 64; y++) {
    for (int x = 0; x < 64; x++) {
      FA[y * 64 + x] = (uint8_t)clamp8(((((vnoise(x, y, 4, 11) * 170 + vnoise(x, y, 8, 12) * 85) >> 8) - 128) * 9 >> 2) + 128);
      FB[y * 64 + x] = (uint8_t)clamp8(((((vnoise(x, y, 4, 21) * 170 + vnoise(x, y, 16, 22) * 85) >> 8) - 128) * 9 >> 2) + 128);
    }
  }
  tabled = true;
}

static bool built = false;
static bool first = true;
static uint32_t tr = 0u, tms = 0u;
static int seedv = 0;
static int aimS = 0, swS = 2048, hzS = 0, huS = 61;
static uint32_t nextHit = 0u, nextDark = 0u;
static int32_t hitT = 0, darkT = 0;
static int evK = 0;
static int hitK = 0, htG = 256, htW = 256, wc0 = 255, wc1 = 236, wc2 = 205;
static int dkMask = 0, dkX = 0, dkY = 0, dkH = 128, dkD = 120;
static int rwC[6], rwT[6];
static uint32_t rwN[6];
static int scX[NF], scT[NF], cf[NF], cT[NF];
static uint32_t scN[NF];
static int washv = 0, ambR = 0, ambG = 0, ambB = 0;
static int fxA = 0, fyA = 0, fxB = 0, fyB = 0;
static int rowA[NB * 2], rowB[NB * 2], ys[NB * 2], iv[NB * 2], xs[NB * 2], xe[NB * 2];
static int w0[NB * 2], w1[NB * 2], sqf[NB * 2], amp[NB * 2], sk[NB * 2], ska[NB * 2];
static int ccr[NB * 2], ccg[NB * 2], ccb[NB * 2], scr[NB * 2], scg[NB * 2], scb[NB * 2];
static int spx[NB], spy[NB], srx[NB], sry[NB], spa[NB], six[NB], siy[NB], sxl[NB], syl[NB];
static int lit[NF], lox[NF], loy[NF];
constexpr int HW = W / 2;
static int rr[W], gg[W], bb[W];
static int sr[HW], sg[HW], sb[HW], mr[HW], mg[HW], mb[HW], qr[HW], qg[HW], qb[HW];

// slow random drifts that keep the set from coming round to the same picture: aim, wave spacing, sweep, chase, tilt, and
// how far the second colour of the rig sits from the first
static const int RWLO[6] = {-320, -34, 190, 0, -700, 0};
static const int RWSP[6] = {641, 69, 111, 1024, 1401, 1};
static void retarget(int k, uint32_t t) {
  evK++;
  const uint32_t h = hashv(evK, 20 + k, seedv);
  if (k == 5) {
    // mostly opposite, now and then a neighbour
    rwT[5] = (h >> 8) % 3u == 0u ? 10 + (int)((h >> 12) % 80u) : 100 + (int)((h >> 12) % 21u);
    rwN[5] = t + 12000u + (h % 18000u);
    return;
  }
  rwT[k] = RWLO[k] + (int)((h >> 8) % (uint32_t)RWSP[k]);
  rwN[k] = t + 5000u + (h % 9000u);
}
// where each head is told to rest for the next while, picked at random
static void retune(int i, uint32_t t) {
  evK++;
  const uint32_t h = hashv(evK, 40 + i, seedv);
  scT[i] = (int)((h >> 8) % 8001u) - 4000;
  scN[i] = t + 8000u + (h % 17000u);
  cT[i] = ((h >> 5) & 1u) != 0u ? 256 : 0;  // which of the rig's two colours the head takes up next
}
// the wash of a hit: warm, cool or plain white
static const int WCOL[9] = {255, 236, 205, 205, 226, 255, 255, 255, 255};

void setup() {
  buildTables();
  rs = esp_random() | 1u;
  for (int i = 0; i < 8; i++) rnd();
  seedv = (int)(rnd() & 0xffffu);
  tms = 30000u + (rnd() & 8191u);
  hitT = (int32_t)(tms - 100000u);
  darkT = (int32_t)(tms - 100000u);
  nextHit = tms + 12000u + (rnd() % 6000u);
  nextDark = tms + 27000u + (rnd() % 9000u);
  first = true;
  tr = 0u;
  aimS = 0;
  swS = 2048;
  hzS = 0;
  huS = 61;
  evK = 0;
  washv = 0;
  hitK = 0;
  htG = 256;
  htW = 256;
  wc0 = 255;
  wc1 = 236;
  wc2 = 205;
  dkMask = 0;
  dkX = 0;
  dkY = 0;
  dkH = 128;
  dkD = 120;
  for (int k = 0; k < 6; k++) {
    retarget(k, tms);
    rwC[k] = rwT[k];
  }
  for (int i = 0; i < NF; i++) {
    retune(i, tms);
    scX[i] = scT[i];
    cf[i] = cT[i];
  }
  built = true;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &aimK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &sweepK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &hazeK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &hueK, 0.0f, 1.0f, 1.0f / 48.0f);
  if (!built) return;
  const uint32_t us = (uint32_t)(dt * 1000000.0f + 0.5f);
  tr += us;
  uint32_t msu = tr / 1000u;
  if (msu > 250u) msu = 250u;
  tr -= (tr / 1000u) * 1000u;
  tms += msu;
  const int ms = (int)msu;
  const uint32_t t = tms;
  const int tai = PFMath::ifloor(aimK * 1024.0f);
  const int tsw = PFMath::ifloor(sweepK * 1024.0f);
  const int thz = PFMath::ifloor(hazeK * 1024.0f);
  const int thu = PFMath::ifloor(hueK * 1024.0f);
  if (first) {
    first = false;
    aimS = tai;
    swS = tsw;
    hzS = thz;
    huS = thu;
  } else {
    aimS += ((tai - aimS) * ms) / 300;
    swS += ((tsw - swS) * ms) / 300;
    hzS += ((thz - hzS) * ms) / 300;
    huS += ((thu - huS) * ms) / 300;
  }

  // cues: a blinder hit and a blackout come at random, and no two look alike
  if ((int32_t)(t - nextHit) >= 0) {
    hitT = (int32_t)t;
    evK++;
    hitK = evK;
    const uint32_t h = hashv(evK, 5, seedv);
    nextHit = t + 24000u + (h % 30000u);
    htG = 150 + (int)((h >> 8) % 107u);
    htW = 120 + (int)((h >> 12) % 120u);
    const int wc = (int)((h >> 20) % 3u) * 3;
    wc0 = WCOL[wc];
    wc1 = WCOL[wc + 1];
    wc2 = WCOL[wc + 2];
  }
  if ((int32_t)(t - nextDark) >= 0) {
    darkT = (int32_t)t;
    evK++;
    const uint32_t h = hashv(evK, 7, seedv);
    nextDark = t + 34000u + (h % 40000u);
    const uint32_t h2 = hashv(evK, 8, seedv);
    const int i1 = (int)((h >> 8) % (uint32_t)NF);
    int i2 = (int)((h >> 14) % (uint32_t)(NF - 1));
    if (i2 >= i1) i2++;
    dkMask = ((h >> 20) & 3u) == 0u ? (1 << i1) : ((1 << i1) | (1 << i2));
    dkX = (int)(h2 % 6145u) - 3072;
    dkY = (int)((h2 >> 13) % 1537u) - 768;
    dkH = (int)((h2 >> 23) & 255u);
    dkD = 90 + (int)((h >> 22) % 50u);
  }
  const int ha = (int32_t)(t - (uint32_t)hitT);
  int gather = 0;
  int wash = 0;
  if (ha >= 0 && ha < 2600) {
    gather = ha < 700 ? (ha * 256) / 700 : ha < 1500 ? 256 : 256 - (((ha - 1500) * 256) / 1100);
    gather = (gather * htG) >> 8;
    if (ha >= 700 && ha < 2700) {
      const int lin = ha < 800 ? ((ha - 700) * 256) / 100 : 256 - (((ha - 800) * 256) / 1900);
      wash = (((lin * lin) >> 8) * htW) >> 8;
    }
  }
  const int da = (int32_t)(t - (uint32_t)darkT);
  int dw = 0;
  if (da >= 0 && da < 2650) {
    dw = da < 250 ? (da * 256) / 250 : da < 1650 ? 256 : 256 - (((da - 1650) * 256) / 1000);
  }
  const int dim = 256 - ((dw * dkD) >> 8);
  washv = wash;
  for (int k = 0; k < 6; k++) {
    if ((int32_t)(t - rwN[k]) >= 0) retarget(k, t);
    rwC[k] += ((rwT[k] - rwC[k]) * ms) / 1800;
  }
  for (int i = 0; i < NF; i++) {
    if ((int32_t)(t - scN[i]) >= 0) retune(i, t);
    scX[i] += ((scT[i] - scX[i]) * ms) / 2500;
    cf[i] += ((cT[i] - cf[i]) * ms) / 2000;
  }

  // the energy of the set, 0..256, from three slow waves that do not line up
  int en = 128 + ((SIN[phase(t, 1637u)] * 40 + SIN[phase(t, 1002u)] * 30 + SIN[phase(t, 652u)] * 24) >> 14);
  if (en < 20) en = 20;
  if (en > 256) en = 256;

  const int pPan = phase(t, 5557u);
  const int pPan2 = phase(t, 9343u);
  const int pTilt = phase(t, 3923u);
  const int pTilt2 = phase(t, 6091u);
  const int pCh = phase(t, 11677u) + rwC[3];
  const int dph = 60 + ((SIN[phase(t, 521u)] * 100) >> 14) + rwC[1];
  const int hz = hzS + 1024 + ((SIN[phase(t, 107u)] * 170) >> 14) + ((SIN[phase(t, 1013u)] * 200) >> 14) + ((wash * 600) >> 8);  // 0..2048 and more in a hit
  const int hzc = hz < 0 ? 0 : hz > 2300 ? 2300 : hz;
  const int hs = rwC[5];  // how far the partner hue sits from the main
  const int hbase = (((huS * 256) >> 10) + 150) & 255;
  int aim = aimS + ((SIN[phase(t, 211u)] * 420) >> 14) + rwC[0];
  if (aim > 1024) aim = 1024;
  if (aim < -1024) aim = -1024;
  const int ampx = (((((768 + ((swS * 5120) >> 12)) * (120 + (en >> 1))) >> 8) * (256 - ((gather * 245) >> 8)) >> 8) * rwC[2]) >> 8;
  const int pr = en > 150 ? ((en - 150) * 4 > 256 ? 256 : (en - 150) * 4) : 0;
  const int spq = (pr * 1280) >> 8;  // the prism's spread, Q8 LEDs

  // how far each head wanders: little when the sweep is low, less when the beams are held in a cone or a weave
  const int wsc = 32 + ((swS * 224) >> 11);
  const int aimw = 256 - (((aim < 0 ? -aim : aim) * 150) >> 10);
  int tr_ = 0, tg_ = 0, tb_ = 0, tot = 0;
  for (int i = 0; i < NF; i++) {
    const bool back = i >= NFF;
    const int c = back ? i - NFF - 2 : i - 3;
    const int oxq = back ? 8192 + c * 2816 : 8192 + c * 2176;
    const int oyq = back ? OYB : OY;
    // where the beam is sent: its own spot, pulled into a cone, or crossed over
    int bx = oxq;
    if (aim < 0) bx = oxq + (((8192 + c * 256 - oxq) * -aim) >> 10);
    else bx = oxq + (((8192 - c * (back ? 2816 : 2176) - oxq) * aim) >> 10);
    // a hit pulls every beam straight down before it fires
    bx = bx + (((oxq - bx) * gather) >> 8);
    if (gather > 0) bx += ((((int)(hashv(i, hitK, seedv) % 2049u) - 1024) * gather) >> 8);
    const bool lone = ((dkMask >> i) & 1) != 0;
    const int pp = back ? pPan + 512 : pPan;
    const int pp2 = back ? pPan2 + 300 : pPan2;
    const int sa = back ? (ampx * 190) >> 8 : ampx;
    const int sw = ((SIN[(pp + c * dph) & 1023] * sa) >> 14) + ((SIN[(pp2 - c * (dph >> 1)) & 1023] * (sa >> 2)) >> 14);
    const int wx = (((((SIN[phase(t, (uint32_t)(521 + i * 131))] * 2800) >> 14) + scX[i]) * wsc >> 8) * aimw) >> 8;  // each head wanders on its own
    const int txq = bx + sw + wx + (lone ? (dkX * dw) >> 8 : 0);
    const int tyw = ((SIN[(pTilt + c * dph * 2) & 1023] * 2048) >> 14) + ((SIN[(pTilt2 + c * 60) & 1023] * 768) >> 14) + rwC[4] + ((SIN[phase(t, (uint32_t)(457 + i * 71))] * 1000) >> 14) + (lone ? (dkY * dw) >> 8 : 0);
    const int tyq = back ? 90 * 256 + (tyw >> 1) : 108 * 256 + tyw;
    const int p = tyq - FLOORY;
    // how lit this light is: the middle ones always, the rest as the energy rises
    const int ac = c < 0 ? -c : c;
    int lt = 176 + ((en * 82) >> 8) - ac * 8;
    if (lone) lt += ((256 - lt) * dw) >> 8;
    const int ch = 160 + ((SIN[(pCh + c * (back ? 205 : 146) + (back ? 400 : 0)) & 1023] * 50) >> 14);
    int a = (lt * ch) >> 8;
    a = (a * (230 + ((SIN[phase(t, (uint32_t)(181 + i * 43))] * 70) >> 14))) >> 8;
    if (!lone) a = (a * dim) >> 8;
    a = a + ((gather * 40) >> 8);
    if (back) a = (a * 118) >> 8;
    lit[i] = a;
    lox[i] = oxq;
    loy[i] = oyq;
    const int hue = (hbase + ((cf[i] * hs) >> 8) + (back ? 14 : 0) + ((i * 13) % 9) - 4 + ((SIN[phase(t, (uint32_t)(241 + i * 53))] * 12) >> 14) + (lone ? (((dkH - 128) * dw) >> 10) : 0)) & 255;
    tr_ += (int)PR[hue] * a;
    tg_ += (int)PG[hue] * a;
    tb_ += (int)PB[hue] * a;
    tot += a;
    const int wa0 = back ? 80 + (hzc >> 6) : 96 + (hzc >> 5);
    const int wa1 = back ? 150 + (p >> 5) + (hzc >> 5) : 200 + (p >> 5) + (hzc >> 4);
    const int span = tyq - oyq;
    const int mq = ((txq - oxq) * 256) / span;  // slope, Q8
    const int mi = (mq < 0 ? -mq : mq) >> 3;
    const int sq = SQ[mi > 63 ? 63 : mi];
    const int ivv = (1 << 23) / span;
    const int skm = 768 + (hzc >> 1);
    const int skaa = 20 + ((hzc * 150) >> 11);
    for (int j = 0; j < 3; j++) {
      const int b = i * 3 + j;
      const int jj = j - 1;
      int ba = a;
      int hu2 = hue;
      int txj = txq;
      if (jj != 0) {
        ba = back ? 0 : (((a * pr) >> 8) * 150) >> 8;
        txj = txq + jj * spq;
        hu2 = (hue + jj * 12) & 255;
      }
      const int r2 = PR[hu2];
      const int g2 = PG[hu2];
      const int b2 = PB[hu2];
      // the hot core leans toward white
      ccr[b] = (r2 * 150 + 255 * 106) >> 8;
      ccg[b] = (g2 * 150 + 255 * 106) >> 8;
      ccb[b] = (b2 * 150 + 255 * 106) >> 8;
      scr[b] = r2;
      scg[b] = g2;
      scb[b] = b2;
      amp[b] = ba;
      ska[b] = skaa;
      sk[b] = skm;
      w0[b] = wa0;
      w1[b] = wa1;
      sqf[b] = sq;
      rowA[b] = oyq >> 8;
      rowB[b] = tyq >> 8;
      ys[b] = oyq;
      iv[b] = ivv;
      xs[b] = oxq;
      xe[b] = txj;
      // the mirror image on the floor: the same beam turned back from the spot, short and faint
      const int r = b + NB;
      amp[r] = (ba * 90) >> 8;
      ska[r] = skaa >> 1;
      sk[r] = skm;
      ccr[r] = scr[b];
      ccg[r] = scg[b];
      ccb[r] = scb[b];
      scr[r] = r2;
      scg[r] = g2;
      scb[r] = b2;
      w0[r] = wa1;
      w1[r] = wa0;
      sqf[r] = sq;
      const int y0r = (tyq >> 8) + 1;
      rowA[r] = y0r;
      rowB[r] = y0r + 22 > H ? H : y0r + 22;
      ys[r] = tyq;
      iv[r] = ivv;
      xs[r] = txj;
      xe[r] = oxq;
      // the spot
      spx[b] = txj;
      spy[b] = tyq;
      const int rx = (back ? 500 : 760) + (p >> 3) + (hzc >> 2);
      srx[b] = rx;
      sry[b] = (rx * 88) >> 8;
      six[b] = (32 << 16) / rx;
      siy[b] = (32 << 16) / sry[b];
      sxl[b] = (rx * 8) / 5;
      syl[b] = (sry[b] * 8) / 5;
      spa[b] = (ba * 300) >> 8;
    }
  }
  // the lit smoke takes the average colour of the lights
  if (tot > 0) {
    const int e = tot > 1792 ? 1792 : tot;
    const int k = (hzc * e) >> 11;
    ambR = ((tr_ / tot) * k) >> 11;
    ambG = ((tg_ / tot) * k) >> 11;
    ambB = ((tb_ / tot) * k) >> 11;
  } else {
    ambR = 0;
    ambG = 0;
    ambB = 0;
  }
  // the smoke drifts past itself, and its drift wanders so it never returns to the same cloud
  fxA = ((int)(t >> 9) + ((SIN[phase(t, 97u)] * 48) >> 14)) & 63;
  fyA = ((int)(t >> 10) + ((SIN[phase(t, 131u)] * 48) >> 14)) & 63;
  fxB = ((int)(((t >> 8) * 5u) >> 3) + ((SIN[phase(t, 113u)] * 48) >> 14)) & 63;
  fyB = ((int)(t >> 11) + ((SIN[phase(t, 79u)] * 48) >> 14)) & 63;
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!built) {
    PFCanvas::present();
    return;
  }
  const int wash = washv;
  for (int y = 0; y < H; y++) {
    const bool ev = (y & 3) == 0;
    for (int x = 0; x < W; x++) {
      rr[x] = 0;
      gg[x] = 0;
      bb[x] = 0;
    }
    if (ev) {
      for (int p = 0; p < HW; p++) {
        sr[p] = 0;
        sg[p] = 0;
        sb[p] = 0;
      }
    }
    const int yq = y * 256 + 128;
    for (int b = 0; b < NB * 2; b++) {
      if (y < rowA[b] || y >= rowB[b]) continue;
      const int amp0 = amp[b];
      if (amp0 < 4) continue;
      const int t15 = ((yq - ys[b]) * iv[b]) >> 8;
      const int xc = xs[b] + (((xe[b] - xs[b]) * t15) >> 15);
      const int hw = w0[b] + (((w1[b] - w0[b]) * t15) >> 15);
      const int hq = (hw * sqf[b]) >> 8;
      const int hqe = hq < 160 ? 160 : hq;
      const int kt = t15 >> 7;
      int am = b < NB ? (amp0 * ALT[kt]) >> 8 : (amp0 * ALR[kt > 63 ? 63 : kt]) >> 8;
      if (am < 2) continue;
      if (b >= NB && (y & 1)) continue;
      {
        const int xm = xc >> 8;
        const int fxm = xm < 0 ? 0 : xm > 63 ? 63 : xm;
        const int fvm = FA[((y + fyA) & 63) * 64 + ((fxm + fxA) & 63)];
        am = (am * (192 + ((fvm * 74) >> 8))) >> 8;
      }
      const int ampc = hq < 160 ? (am * hq) / 160 : am;
      // the core
      const int inv = INV8[(hqe >> 3) > 255 ? 255 : (hqe >> 3)];
      const int rc = (hqe * 53) >> 5;
      int xa = (xc - rc) >> 8;
      int xb = (xc + rc) >> 8;
      if (xa < 0) xa = 0;
      if (xb > W - 1) xb = W - 1;
      const int kr = (ampc * ccr[b]) >> 8;
      const int kg = (ampc * ccg[b]) >> 8;
      const int kb = (ampc * ccb[b]) >> 8;
      for (int x = xa; x <= xb; x++) {
        int d = x * 256 + 128 - xc;
        if (d < 0) d = -d;
        const int idx = (d * inv) >> 16;
        if (idx > 63) continue;
        const int c = CORE[idx];
        rr[x] += (kr * c) >> 8;
        gg[x] += (kg * c) >> 8;
        bb[x] += (kb * c) >> 8;
      }
      // the skirt of lit smoke, in blocks two lights wide, on every fourth row
      if (!ev || b >= NFF * 3) continue;  // only the front lights light the smoke round their beams
      const int wsq = (hqe * sk[b]) >> 8;
      const int ws = wsq > 1408 ? 1408 : wsq;
      const int inv2 = INV8[ws >> 3];
      const int rs = (ws * 53) >> 5;
      int pa = (xc - rs) >> 9;
      int pb = (xc + rs) >> 9;
      if (pa < 0) pa = 0;
      if (pb > HW - 1) pb = HW - 1;
      const int sa = (am * ska[b]) >> 8;
      const int pr = scr[b];
      const int pg = scg[b];
      const int pbl = scb[b];
      for (int p = pa; p <= pb; p++) {
        int d = p * 512 + 256 - xc;
        if (d < 0) d = -d;
        const int idx = (d * inv2) >> 16;
        if (idx > 63) continue;
        const int a = (sa * SKIRT[idx]) >> 8;
        sr[p] += (a * pr) >> 8;
        sg[p] += (a * pg) >> 8;
        sb[p] += (a * pbl) >> 8;
      }
    }
    // the floor spots
    for (int b = 0; b < NB; b++) {
      const int dy = yq - spy[b];
      const int ryl = syl[b];
      if (dy > ryl || -dy > ryl) continue;
      const int pa = spa[b];
      if (pa < 4) continue;
      const int vv = (dy * siy[b]) >> 16;
      const int v2 = vv * vv;
      const int ix = six[b];
      const int sx = spx[b];
      const int rxl = sxl[b];
      int xa = (sx - rxl) >> 8;
      int xb = (sx + rxl) >> 8;
      if (xa < 0) xa = 0;
      if (xb > W - 1) xb = W - 1;
      const int cr = ccr[b];
      const int cg = ccg[b];
      const int cb = ccb[b];
      for (int x = xa; x <= xb; x++) {
        const int uu = ((x * 256 + 128 - sx) * ix) >> 16;
        const int r2 = uu * uu + v2;
        const int idx = r2 >> 3;
        if (idx > 330) continue;
        const int a = (pa * SPOT[idx]) >> 8;
        rr[x] += (a * cr) >> 8;
        gg[x] += (a * cg) >> 8;
        bb[x] += (a * cb) >> 8;
      }
    }
    // the lenses on the trusses
    for (int i = 0; i < NF; i++) {
      const int a0 = lit[i];
      if (a0 < 4) continue;
      const int dy = yq - loy[i];
      if (dy > 512 || -dy > 512) continue;
      const int sx = lox[i];
      const int vv = (dy * 32) / 512;
      const int v2 = vv * vv;
      for (int x = (sx - 768) >> 8; x <= (sx + 768) >> 8; x++) {
        if (x < 0 || x >= W) continue;
        const int uu = ((x * 256 + 128 - sx) * 64) >> 8;
        const int r2 = uu * uu + v2;
        const int idx = r2 >> 3;
        if (idx > 287) continue;
        const int a = (a0 * SPOT[idx]) >> 8;
        rr[x] += (a * 255) >> 8;
        gg[x] += (a * 250) >> 8;
        bb[x] += (a * 240) >> 8;
      }
    }
    // the smoke itself: its density, lit by what hangs in it and, in a hit, from the truss.
    // Worked out for a block of two lights by four rows and kept for the three rows below.
    if (ev) {
      const int yA = (y + fyA) & 63;
      const int yB = (y + fyB) & 63;
      const int gy = 253 - y * 2 > 40 ? 253 - y * 2 : 40;
      for (int p = 0; p < HW; p++) {
        const int x = p * 2;
        const int fa = FA[yA * 64 + ((x + fxA) & 63)];
        const int fb = FB[yB * 64 + ((63 - x + fxB) & 63)];
        const int fm = 90 + ((fa + fb) >> 1) * 2;
        const int am = (gy * fm) >> 8;
        int r = ((sr[p] * fm) >> 8) + ((ambR * am) >> 8);
        int g = ((sg[p] * fm) >> 8) + ((ambG * am) >> 8);
        int b = ((sb[p] * fm) >> 8) + ((ambB * am) >> 8);
        if (wash > 0) {
          const int wa = (((wash * gy) >> 8) * fm) >> 9;
          r += (wa * wc0) >> 8;
          g += (wa * wc1) >> 8;
          b += (wa * wc2) >> 8;
        }
        mr[p] = r;
        mg[p] = g;
        mb[p] = b;
        qr[p] = r > 200 ? TONE[r > 1023 ? 1023 : r] : r;
        qg[p] = g > 200 ? TONE[g > 1023 ? 1023 : g] : g;
        qb[p] = b > 200 ? TONE[b > 1023 ? 1023 : b] : b;
      }
    }
    for (int p = 0; p < HW; p++) {
      const int m0 = mr[p];
      const int m1 = mg[p];
      const int m2 = mb[p];
      for (int x = p * 2; x < p * 2 + 2; x++) {
        if ((rr[x] | gg[x] | bb[x]) == 0) {
          PFCanvas::setPixel(x, y, (uint8_t)qr[p], (uint8_t)qg[p], (uint8_t)qb[p]);
          continue;
        }
        int r = rr[x] + m0;
        int g = gg[x] + m1;
        int b = bb[x] + m2;
        if (r > 200) r = TONE[r > 1023 ? 1023 : r];
        if (g > 200) g = TONE[g > 1023 ? 1023 : g];
        if (b > 200) b = TONE[b > 1023 ? 1023 : b];
        PFCanvas::setPixel(x, y, (uint8_t)r, (uint8_t)g, (uint8_t)b);
      }
    }
  }
  PFCanvas::present();
}
}  // namespace MovingHeads
