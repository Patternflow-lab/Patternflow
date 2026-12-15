// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Golden Rain
// Author:  patternflow-lab
// Lineage: the "golden rain" demonstration, lead(II) iodide recrystallising from hot water as it cools; original, pattern round 509; one number of dissolved salt is shared by every crystal and the bed, each grows or dissolves by how far the water round it is past saturation, and the water's temperature is a thermostat cycle, a cold surface, a warm floor and a plume over the plate
// Twin:    incoming/pattern-study/patterns/golden-rain.js (the JavaScript is the source of truth)
//
// The device's copy of Golden Rain, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. At most 640 crystals, each a handful of multiplies a step and a
// soft disc of one to twenty LEDs a frame, summed into two 16-bit planes;
// the fog is a 16x32 grid blurred once and read back bilinearly. No libm
// call runs after setup(); setup() takes 28 KB from PFMem for the crystals
// and 32 KB for the two planes, and the statics come to about 25 KB.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace GoldenRain {
const char* NAME = "Golden Rain";
const char* const KNOB_LABELS[4] = {"Cooling", "Lamps", "Stir", "Salt"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = FRAME_W;
constexpr int H = FRAME_H;
constexpr int NP = 640;
constexpr int GW = 16;
constexpr int GH = 32;
constexpr int TAMB = 30000;
constexpr int THOT = 320000;
constexpr int TOPC = 900;
constexpr int SIG0 = 1500;
constexpr int M0 = 48;
constexpr int MMAX = 4095;
constexpr int BEDK = 1;
constexpr int KWN = 201;
static const int NLAMP[5] = {1, 2, 3, 4, 6};
static const int LANG[6] = {150, 690, 420, 930, 300, 560};
// where each lamp stands, in LEDs off the panel's edges
static const int LX[6] = {-26, 90, -26, 90, 32, 32};
static const int LY[6] = {30, 64, 100, 12, -44, 170};

// knobs, opening where the Lab opens them
float cooling = 0.0f;
float lamps = 2.0f;
float stir = 0.0f;
float saltK = 0.06f;

int16_t SIN[1024];
uint16_t GLP[1024];
uint8_t GLF[1024];
uint8_t RAD[128];
uint8_t SQ[101];
uint8_t KW[40 * KWN];
int TOPS[H], BOTS[H], PLY[H], HGL[H];

// the crystals, one block from PFMem: position in 1/256 LED, mass, face
// angle and its drift, rocking phase and pace, growth habit, eddy
int32_t* PB = nullptr;
int32_t *px, *py, *pm, *pa, *pw, *pp, *pf, *ph, *pu, *pv, *freeL;
uint16_t* ACB = nullptr;
uint16_t* ACG = nullptr;

int HZ[GW * GH], HZ2[GW * GH], LMAP[GW * GH];
int CV[W], SU[W], CV2[W], SU2[W], PLX[W];
int SY[H], CY[H], SY2[H], CY2[H];
int bed[W];

uint32_t rs = 1u;
bool built = false, first = true, filled = false;
uint32_t tr = 0u, tms = 0u;
int k1s = 0, k3s = 0, k4s = 0;
int nl = 3, lit = -1, nfree = 0;
int C = 0, stot = 0, tg = 0, on = 0, heat = 0, tLo = 0, tHi = 0, cl = -1;
int o1 = 0, o2 = 0, o3 = 0, xp = 32 * 256, hb = 0, hp = 0;

static uint32_t hashv(int x, int y, int s) {
  uint32_t h = (uint32_t)x * 0x27d4eb2du ^ (uint32_t)y * 0x165667b1u ^ (uint32_t)s * 0x9e3779b1u;
  h = (h ^ (h >> 15)) * 0x85ebca6bu;
  h = (h ^ (h >> 13)) * 0xc2b2ae35u;
  return h ^ (h >> 16);
}

static uint32_t rnd() {
  rs ^= rs << 13;
  rs ^= rs >> 17;
  rs ^= rs << 5;
  return rs;
}

static int isqrt(int n) {
  int r = 0;
  while ((r + 1) * (r + 1) <= n) r++;
  return r;
}

static void buildTables() {
  for (int i = 0; i < 512; i++) {
    const int v = i * (512 - i);
    const int q = (int)(((int64_t)v * 262144) / (1310720 - 4 * v));
    SIN[i] = (int16_t)q;
    SIN[i + 512] = (int16_t)-q;
  }
  for (int i = 0; i < 1024; i++) {
    int c = SIN[(i + 256) & 1023];
    if (c < 0) c = -c;
    const int c2 = (c * c) >> 14;
    const int c4 = (c2 * c2) >> 14;
    const int c8 = (c4 * c4) >> 14;
    const int c16 = (c8 * c8) >> 14;
    GLP[i] = (uint16_t)(c16 >> 6);
    GLF[i] = (uint8_t)((c4 * 160) >> 14);
  }
  for (int i = 0; i <= 100; i++) SQ[i] = (uint8_t)isqrt(i * 256);
  for (int i = 0; i < 128; i++) RAD[i] = (uint8_t)(14 + ((isqrt(i * 32) * 26) >> 6));
  for (int i = 0; i < 40 * KWN; i++) KW[i] = 0;
  for (int r = 8; r <= 39; r++) {
    const int R2 = r * r;
    for (int k = 0; k < KWN; k++) {
      const int d2 = k * 8 + 4;
      const int e = R2 - d2;
      KW[r * KWN + k] = (uint8_t)(e > 0 ? (e * e * 255) / (R2 * R2) : 0);
    }
  }
  for (int y = 0; y < H; y++) {
    const int t = y < 48 ? 48 - y : 0;
    TOPS[y] = (t * t * 4096) / 2304;
    const int b = y > 86 ? y - 86 : 0;
    BOTS[y] = (b * b * 4096) / 1681;
    PLY[y] = (y * y * 4096) / 16384;
    const int b2 = y > 110 ? y - 110 : 0;
    HGL[y] = (b2 * b2 * 255) / 289;
  }
}

void setup() {
  if (!PB) PB = (int32_t*)PFMem::alloc(sizeof(int32_t) * NP * 11);
  if (!ACB) ACB = (uint16_t*)PFMem::alloc(sizeof(uint16_t) * W * H);
  if (!ACG) ACG = (uint16_t*)PFMem::alloc(sizeof(uint16_t) * W * H);
  if (!PB || !ACB || !ACG) return;
  px = PB;
  py = PB + NP;
  pm = PB + NP * 2;
  pa = PB + NP * 3;
  pw = PB + NP * 4;
  pp = PB + NP * 5;
  pf = PB + NP * 6;
  ph = PB + NP * 7;
  pu = PB + NP * 8;
  pv = PB + NP * 9;
  freeL = PB + NP * 10;
  memset(PB, 0, sizeof(int32_t) * NP * 11);
  buildTables();
  rs = esp_random() | 1u;
  for (int i = 0; i < 8; i++) rnd();
  tms = rnd() & 0xffffu;
  o1 = (int)(rnd() & 0xffffu);
  o2 = (int)(rnd() & 0xffffu);
  o3 = (int)(rnd() & 0xffffu);
  for (int i = 0; i < NP; i++) freeL[i] = NP - 1 - i;
  nfree = NP;
  for (int x = 0; x < W; x++) bed[x] = 0;
  C = stot = tg = on = heat = tLo = tHi = 0;
  cl = -1;
  xp = 32 * 256;
  hb = hp = 0;
  nl = 3;
  lit = -1;
  first = true;
  filled = false;
  tr = 0u;
  k1s = k3s = k4s = 0;
  built = true;
}

// the light the lamps throw, per haze cell, 4096 for a lamp at arm's length
static void light() {
  if (lit == nl) return;
  lit = nl;
  for (int gy = 0; gy < GH; gy++)
    for (int gx = 0; gx < GW; gx++) {
      const int cx = gx * 4 + 2;
      const int cy = gy * 4 + 2;
      int s = 0;
      for (int k = 0; k < nl; k++) {
        const int dx = cx - LX[k];
        const int dy = cy - LY[k];
        s += (2400 * 4096) / (2400 + dx * dx + dy * dy);
      }
      LMAP[gy * GW + gx] = s > 12288 ? 12288 : s;
    }
}

// saturation at a LED: what the water there can hold
static inline int satAt(int xi, int yi) {
  return tg - ((TOPS[yi] * TOPC) >> 12) + ((BOTS[yi] * hb) >> 12) + ((((PLX[xi] * PLY[yi]) >> 12) * hp) >> 12);
}

static void spawn(int x, int y) {
  if (nfree == 0) return;
  const int i = freeL[--nfree];
  if (cl < 0) cl = 0;
  px[i] = x;
  py[i] = y;
  pm[i] = M0;
  C -= M0;
  pa[i] = (int)(rnd() & 0xffffu);
  pw[i] = (int)(rnd() % 61u) - 30;
  pp[i] = (int)(rnd() & 0xffffu);
  pf[i] = 14 + (int)(rnd() % 20u);
  pu[i] = 0;
  pv[i] = 0;
  // a few nuclei come out with faces that take salt far faster than the rest
  const int h = (int)(rnd() & 255u);
  ph[i] = 48 + ((((h * h) >> 8) * h) >> 6);
}

static inline void kill(int i) {
  pm[i] = 0;
  freeL[nfree++] = i;
}

static void thermostat(int ms) {
  const int g = k1s;
  // the flask loses heat to the room with a time constant of 90 s at -1, 40 s at 0 and 13 s at 1
  const int coolk = g < 0 ? 26 + ((g * 14) >> 12) : 26 + ((g * 54) >> 12);
  tg -= (((tg - TAMB) >> 4) * ms * coolk) >> 16;
  // the plate warms the flask toward a mark well above any the thermostat stops at
  tg += (((((THOT - tg) >> 4) * ms * coolk) >> 15) * heat) >> 12;
  if (on) {
    heat += ms * 2;
    if (heat > 4096) heat = 4096;
    if (tg > tHi) {
      on = 0;
      tLo = 46000 + (int)(rnd() % 16000u);
    }
  } else {
    heat -= ms * 3;
    if (heat < 0) heat = 0;
    if (cl >= 0) cl += ms;
    if (tg < tLo) {
      on = 1;
      cl = -1;
      // now and then the thermostat sticks and the plate runs far past its mark
      tHi = (rnd() & 7u) == 0u ? 100000 : 78000 + (int)(rnd() % 18000u);
    }
  }
}

// the water's turning: two rolls that meet in a rising plume over the plate,
// and a weaker second pair that wanders in strength and sign
static void flow(int ms) {
  o1 = (o1 + ms * 3) & 0xffff;
  o2 = (o2 + ms * 7) & 0xffff;
  o3 = (o3 + ms * 5) & 0xffff;
  const int g3 = k3s;
  int V = g3 < 0 ? 768 + ((g3 * 700) >> 12) : 768 + ((g3 * 2304) >> 12);
  V += (V * heat) >> 12;
  const int swing = g3 > 0 ? 3072 + ((g3 * 2048) >> 12) : 3072 + ((g3 * 2560) >> 12);
  xp = 32 * 256 + ((swing * SIN[o1 >> 6]) >> 14) + ((1280 * SIN[o2 >> 6]) >> 14);
  const int UL = (V * xp) >> 15;
  const int UR = (V * (W * 256 - xp)) >> 15;
  for (int x = 0; x < W; x++) {
    const int xc = x * 256 + 128;
    if (xc < xp) {
      const int t = (xc * 512) / xp;
      CV[x] = (V * SIN[(t + 256) & 1023]) >> 14;
      SU[x] = -((UL * SIN[t & 1023]) >> 14);
    } else {
      const int t = ((xc - xp) * 512) / (W * 256 - xp);
      CV[x] = -((V * SIN[(t + 256) & 1023]) >> 14);
      SU[x] = (UR * SIN[t & 1023]) >> 14;
    }
    const int B = (((V * SIN[o3 >> 6]) >> 14) * 3) >> 3;
    const int t2 = x * 16 + 8;
    CV2[x] = (B * SIN[(t2 + 256) & 1023]) >> 14;
    SU2[x] = -((((B * SIN[t2 & 1023]) >> 14) * 1) >> 1);
    const int d = xc - xp;
    const int ad = d < 0 ? -d : d;
    const int f = ad < 2048 ? 2048 - ad : 0;
    PLX[x] = (f * f) >> 10;
  }
  for (int y = 0; y < H; y++) {
    const int t = y * 4 + 2;
    SY[y] = SIN[t];
    CY[y] = SIN[(t + 256) & 1023];
    const int t2 = y * 8 + 4;
    SY2[y] = SIN[t2 & 1023];
    CY2[y] = SIN[(t2 + 256) & 1023];
  }
  hb = (heat * 26000) >> 12;
  hp = (heat * 22000) >> 12;
}

static void nucleate(int ms) {
  const int g = k1s;
  const int tries = ((g < 0 ? 160 + ((g * 140) >> 12) : 160 + ((g * 480) >> 12)) * ms) >> 5;
  const int gain = g < 0 ? 64 + ((g * 58) >> 12) : 64 + ((g * 448) >> 12);
  for (int n = 0; n < tries; n++) {
    const uint32_t r = rnd();
    const int xi = (int)(r & 63u);
    const int yi = (int)((r >> 6) & 127u);
    const int s = C - satAt(xi, yi) - SIG0;
    if (s <= 0) continue;
    if ((int)(rnd() & 0xffffu) < ((s * gain) >> 4)) spawn(xi * 256 + (int)((r >> 13) & 255u), yi * 256 + (int)((r >> 21) & 255u));
  }
}

static void crystals(int ms) {
  for (int i = 0; i < NP; i++) {
    int m = pm[i];
    if (!m) continue;
    int x = px[i];
    int y = py[i];
    const int xi = x >> 8;
    const int yi = y >> 8;
    const int r = RAD[m >> 5];
    // grows where the water holds more than it can keep, dissolves where it holds less
    const int sig = C - satAt(xi, yi);
    // rounded at random so slow growth still adds up
    int dm = sig > 0 ? ((((((sig * r) >> 8) * ph[i]) >> 4) * ms + (int)(rnd() & 0x1ffffu)) >> 17) : (sig * r * ms + (int)(rnd() & 0x3fffffu)) >> 22;
    if (m + dm > MMAX) dm = MMAX - m;
    if (m + dm <= 0) {
      C += m;
      kill(i);
      continue;
    }
    m += dm;
    C -= dm;
    pm[i] = m;
    // rocks as it falls, gliding to one side and back
    pp[i] = (pp[i] + pf[i] * ms) & 0xffff;
    const int s = SIN[pp[i] >> 6];
    pa[i] = (pa[i] + pw[i] * ms) & 0xffff;
    const int rr = r - 14;
    const int vs = 140 + rr * 60 + rr * rr * 3;
    // small eddies push it about, the fine flakes most
    const int kk = (SQ[ms] * (256 - rr * 7)) >> 8;
    pu[i] += ((((int)(rnd() & 127u)) - 64) * kk) >> 4;
    pv[i] += ((((int)(rnd() & 127u)) - 64) * kk) >> 4;
    pu[i] -= (pu[i] * ms) >> 9;
    pv[i] -= (pv[i] * ms) >> 9;
    const int u = ((SU[xi] * CY[yi]) >> 14) + ((SU2[xi] * CY2[yi]) >> 14) + ((rr * 40 * s) >> 14) + pu[i];
    const int v = ((CV[xi] * SY[yi]) >> 14) + ((CV2[xi] * SY2[yi]) >> 14) + vs + pv[i];
    x += (u * ms * 1049) >> 20;
    y += (v * ms * 1049) >> 20;
    if (x < 128) x = 128;
    if (x > W * 256 - 129) x = W * 256 - 129;
    if (y < 0) y = 0;
    const int nx = x >> 8;
    // settles on the bed
    if (y >= H * 256 - (bed[nx] << BEDK) - 128) {
      bed[nx] += m;
      kill(i);
      continue;
    }
    px[i] = x;
    py[i] = y;
  }
}

static void bedwork(int ms) {
  for (int x = 0; x < W; x++) {
    int h = bed[x] >> (8 - BEDK);
    if (h > H - 1) h = H - 1;
    const int sig = C - satAt(x, H - 1 - h);
    int d = (sig * ms) >> 17;
    if (bed[x] + d < 0) d = -bed[x];
    bed[x] += d;
    C -= d;
  }
  // a slope steeper than the bed can hold slides
  for (int x = 0; x < W - 1; x++) {
    const int d = bed[x] - bed[x + 1];
    if (d > 72) {
      const int t = (d - 72) >> 2;
      bed[x] -= t;
      bed[x + 1] += t;
    } else if (d < -72) {
      const int t = (-d - 72) >> 2;
      bed[x] += t;
      bed[x + 1] -= t;
    }
  }
}

static void step(int ms) {
  tms += (uint32_t)ms;
  thermostat(ms);
  flow(ms);
  nucleate(ms);
  crystals(ms);
  bedwork(ms);
}

static void salt() {
  const int g = k4s;
  const int want = g < 0 ? 122000 + ((g * 40000) >> 12) : 122000 + ((g * 60000) >> 12);
  C += want - stot;
  stot = want;
  if (C < 0) C = 0;
}

// the flask as it stood when the panel came on: some time after the plate last cut out
static void prefill() {
  tg = 150000;
  on = 0;
  tLo = 52000;
  C = stot;
  int guard = 0;
  while (guard < 6000) {
    guard++;
    step(40);
    if (guard > 1000 && !on && cl >= 14000) break;
  }
  filled = true;
}

static void advance(float dt) {
  if (!built || !PB) return;
  const float k1 = cooling < -1.0f ? -1.0f : cooling > 1.0f ? 1.0f : cooling;
  const float k2 = lamps < 0.0f ? 0.0f : lamps > 4.0f ? 4.0f : lamps;
  const float k3 = stir < -1.0f ? -1.0f : stir > 1.0f ? 1.0f : stir;
  const float k4 = saltK < -1.0f ? -1.0f : saltK > 1.0f ? 1.0f : saltK;
  tr += (uint32_t)(dt * 1000000.0f + 0.5f);
  uint32_t msu = tr / 1000u;
  if (msu > 100u) msu = 100u;
  tr -= (tr / 1000u) * 1000u;
  const int ms = (int)msu;
  const int t1 = PFMath::ifloor(k1 * 4096.0f);
  const int t3 = PFMath::ifloor(k3 * 4096.0f);
  const int t4 = PFMath::ifloor(k4 * 4096.0f);
  nl = NLAMP[PFMath::ifloor(k2 + 0.5f)];
  if (first) {
    first = false;
    k1s = t1;
    k3s = t3;
    k4s = t4;
  } else {
    k1s += ((t1 - k1s) * ms) / 300;
    k3s += ((t3 - k3s) * ms) / 300;
    k4s += ((t4 - k4s) * ms) / 300;
  }
  salt();
  if (!filled) prefill();
  if (ms > 0) step(ms);
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &cooling, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &lamps, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &stir, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &saltK, -1.0f, 1.0f, 2.0f / 48.0f);
  advance(dt);
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!built || !PB) {
    PFCanvas::present();
    return;
  }
  if (!filled) advance(0.0f);
  light();
  memset(ACB, 0, sizeof(uint16_t) * W * H);
  memset(ACG, 0, sizeof(uint16_t) * W * H);
  for (int c = 0; c < GW * GH; c++) HZ[c] = 0;
  for (int i = 0; i < NP; i++) {
    const int m = pm[i];
    if (!m) continue;
    const int x = px[i];
    const int y = py[i];
    const int r = RAD[m >> 5];
    // the fine flakes light the water round them, shared among the four nearest cells
    {
      const int c = 32 + (m >> 4);
      const int fx = x - 512;
      const int fy = y - 512;
      int gx0 = fx >> 10;
      int gy0 = fy >> 10;
      const int wx = fx & 1023;
      const int wy = fy & 1023;
      int gx1 = gx0 + 1;
      int gy1 = gy0 + 1;
      if (gx0 < 0) gx0 = 0;
      if (gy0 < 0) gy0 = 0;
      if (gx1 > GW - 1) gx1 = GW - 1;
      if (gy1 > GH - 1) gy1 = GH - 1;
      HZ[gy0 * GW + gx0] += (c * (1024 - wx) * (1024 - wy)) >> 20;
      HZ[gy0 * GW + gx1] += (c * wx * (1024 - wy)) >> 20;
      HZ[gy1 * GW + gx0] += (c * (1024 - wx) * wy) >> 20;
      HZ[gy1 * GW + gx1] += (c * wx * wy) >> 20;
    }
    const int rr = r - 14;
    // its face, rocking about the angle it drifts to
    const int ang = (pa[i] >> 6) + ((140 * SIN[pp[i] >> 6]) >> 14);
    // as bright as the lamps make the water round it, and flashing when its face turns to one of them
    int lt = 24 + ((LMAP[(y >> 10) * GW + (x >> 10)] * 15) >> 8);
    if (lt > 448) lt = 448;
    int gl = 0;
    if (rr < 3)
      for (int k = 0; k < nl; k++) gl += GLF[(ang - LANG[k]) & 1023];
    else
      for (int k = 0; k < nl; k++) gl += GLP[(ang - LANG[k]) & 1023];
    gl = (((gl * (4 + rr)) >> 2) * lt) >> 8;
    const int body = ((72 + rr * 5) * lt) >> 8;
    // a plate seen from the side: flat when it lies level at the bottom of its swing, round when it tips
    int sy = 256;
    if (rr >= 4) {
      const int s = SIN[pp[i] >> 6];
      sy = 256 + (((16384 - (s < 0 ? -s : s)) * 512) >> 14);
    }
    const int x16 = x >> 4;
    const int y16 = y >> 4;
    int X0 = (x16 - r) >> 4;
    int X1 = (x16 + r) >> 4;
    int Y0 = (y16 - r) >> 4;
    int Y1 = (y16 + r) >> 4;
    if (X0 < 0) X0 = 0;
    if (X1 > W - 1) X1 = W - 1;
    if (Y0 < 0) Y0 = 0;
    if (Y1 > H - 1) Y1 = H - 1;
    const int R2 = r * r;
    const int kb = r * KWN;
    for (int Y = Y0; Y <= Y1; Y++) {
      const int dye = ((Y * 16 + 8 - y16) * sy) >> 8;
      for (int X = X0; X <= X1; X++) {
        const int dx = X * 16 + 8 - x16;
        const int d2 = dx * dx + dye * dye;
        if (d2 >= R2) continue;
        const int w = KW[kb + (d2 >> 3)];
        const int p = Y * W + X;
        const int b = ACB[p] + ((w * body) >> 8);
        ACB[p] = (uint16_t)(b > 65535 ? 65535 : b);
        const int gg = ACG[p] + ((w * gl) >> 8);
        ACG[p] = (uint16_t)(gg > 65535 ? 65535 : gg);
      }
    }
  }
  // the fog spreads a little
  for (int gy = 0; gy < GH; gy++)
    for (int gx = 0; gx < GW; gx++) {
      const int c = gy * GW + gx;
      const int l = gx > 0 ? HZ[c - 1] : HZ[c];
      const int rg = gx < GW - 1 ? HZ[c + 1] : HZ[c];
      HZ2[c] = (l + 2 * HZ[c] + rg) >> 2;
    }
  for (int gy = 0; gy < GH; gy++)
    for (int gx = 0; gx < GW; gx++) {
      const int c = gy * GW + gx;
      const int u = gy > 0 ? HZ2[c - GW] : HZ2[c];
      const int d = gy < GH - 1 ? HZ2[c + GW] : HZ2[c];
      HZ[c] = (((u + 2 * HZ2[c] + d) >> 2) * LMAP[c]) >> 12;
    }
  const int sl = (int)((tms >> 7) & 1023u);
  for (int y = 0; y < H; y++) {
    const int gy0 = y >> 2;
    const int gy1 = gy0 < GH - 1 ? gy0 + 1 : gy0;
    const int fy = y & 3;
    const int hg = (HGL[y] * heat) >> 12;
    for (int x = 0; x < W; x++) {
      const int gx0 = x >> 2;
      const int gx1 = gx0 < GW - 1 ? gx0 + 1 : gx0;
      const int fx = x & 3;
      const int hz = ((HZ[gy0 * GW + gx0] * (4 - fx) + HZ[gy0 * GW + gx1] * fx) * (4 - fy) + (HZ[gy1 * GW + gx0] * (4 - fx) + HZ[gy1 * GW + gx1] * fx) * fy) >> 4;
      const int hv = hz > 900 ? 900 : hz;
      int r = 4 + ((hv * 64) >> 6) + ((hg * 140) >> 8);
      int g = 2 + ((hv * 50) >> 6) + ((hg * 60) >> 8);
      int b = 1 + ((hv * 14) >> 6) + ((hg * 8) >> 8);
      const int p = y * W + x;
      const int bo = ACB[p];
      const int gl = ACG[p];
      r += (bo * 255 + gl * 255) >> 8;
      g += (bo * 168 + gl * 236) >> 8;
      b += (bo * 22 + gl * 170) >> 8;
      // the bed of settled plates
      const int bh = bed[x] << BEDK;
      const int top = H * 256 - bh;
      if (y * 256 + 256 > top) {
        const int dep = H - 1 - y;
        const uint32_t hh = hashv(x, dep, 77);
        const int f = GLP[((int)(hh & 1023u) + sl) & 1023];
        int k = 120 + ((f * 3) >> 1);
        if (y * 256 < top) k = (k * (y * 256 + 256 - top)) >> 8;
        r += (k * 200) >> 8;
        g += (k * 136) >> 8;
        b += (k * 22) >> 8;
      }
      PFCanvas::setPixel(x, y, (uint8_t)(r > 255 ? 255 : r), (uint8_t)(g > 255 ? 255 : g), (uint8_t)(b > 255 ? 255 : b));
    }
  }
  PFCanvas::present();
}
}  // namespace GoldenRain
