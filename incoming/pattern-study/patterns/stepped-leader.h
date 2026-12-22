// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Stepped Leader
// Author:  patternflow-lab
// Lineage: Stepped leaders, upward streamers and return strokes as the Boys camera first showed them (Schonland and Collens, 1930s, years from memory), grown here by a random walk that steers to a mast; original, pattern round 379
// Twin:    incoming/pattern-study/patterns/stepped-leader.js (the JavaScript is the source of truth)
//
// The device's copy of Stepped Leader, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. setup() builds the small tables, two cloud tiles (1024 by 56 and 768
// by 56 bytes, value noise in integers) and a 64 by 128 rain tile, with libm
// for the exponentials and the arctangent, once. After that no libm call runs
// and nothing is allocated. The cloud tiles and the 16-bit bolt buffer come
// from PFMem, 117 KB in all. The statics come to about 22 KB. A frame first
// walks the live segments of the strike (at most 224), stamping each into the
// bolt buffer through a squared-distance table and into a 16 by 32 light grid,
// then adds the pockets, the seven storm cells and three flashes to the grid
// and blurs it once. Each LED then reads that grid bilinearly, takes two cloud
// tiles and two rain tiles, and does one table read into one of two sky
// colour ramps. The lake rows add a loop over thirteen light sources, each a
// multiply and a table read. The leader grows in the update step, a segment
// per tip per 150 to 300 ms, so the tree costs a few hundred operations a
// second. The clocks are 32-bit integers that wrap by themselves.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace SteppedLeader {
const char* NAME = "Stepped Leader";
const char* const KNOB_LABELS[4] = {"Fork", "Jag", "Wind", "Tint"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int PW = 64;
constexpr int PH = 128;
constexpr int HZ = 96;  // the horizon row; the lake is below it
constexpr int NS = 224;  // segments of one strike
constexpr int NT = 40;  // growing tips
constexpr int NM = 3;  // masts
constexpr int LGW = 16;  // light grid, cells of 4 by 4 LEDs
constexpr int LGH = 32;
constexpr int NC = 7;  // storm cells
constexpr int CLAN = 1024 * 56;
constexpr int CLBN = 768 * 56;

// knobs, opening where the Lab opens them
float forkK = 0.0f;
float jagK = 2.0f;
float windK = 0.0f;
float tintK = 0.06f;

static const int MXQ[NM] = {176, 536, 848};  // mast x, Q4 LEDs
static const int MHQ[NM] = {200, 120, 248};  // mast height above the horizon, Q4
static const int CKX[2 * NC] = {2165, 1266, 3532, 1637, 1001, 1561, 945, 2486, 754, 1814, 2918, 1137, 3948, 809};
static const int CKY[NC] = {754, 1814, 2918, 1099, 1523, 2381, 1389};
static const int CKA[NC] = {1471, 2377, 1777, 1013, 2113, 1693, 2531};

// key tables for the colour ramps: where on the ramp, then hue in degrees, saturation, value
static const int HOTK[7][4] = {{255, 255, 40, 255}, {215, 262, 70, 255}, {160, 306, 120, 250}, {110, 338, 180, 225},
                               {70, 352, 215, 170}, {30, 360, 235, 85}, {0, 362, 240, 0}};
static const int COLDK[4][4] = {{255, 236, 60, 255}, {150, 238, 130, 210}, {70, 240, 175, 130}, {0, 242, 190, 0}};
static const int AIRK[4][4] = {{255, 262, 40, 255}, {150, 258, 90, 170}, {60, 252, 150, 85}, {0, 248, 180, 0}};

int16_t SIN[1024];  // Q14, 1024 steps a turn
int16_t ATN[257];   // heading (1024 a turn) of a slope between -2 and 2, in 1/64
uint8_t BRT[64];    // a bolt's trunk by squared distance, 1/8 LED squared steps
uint8_t BRB[64];    // a branch
int BRN0 = 64, BRN1 = 64;  // where those two tables reach zero
uint8_t GKT[64];    // glow kernel on the light grid by squared cell distance, 1/4 steps
uint8_t LDP[64];    // a leader step's light by age, 32 ms steps
uint8_t STP[32];    // a streamer's
uint8_t RSP[160];   // the return stroke by age
uint8_t PLP[24];    // a dart leader's kick by age
uint8_t SKT[64];    // a reflected streak across, 1 LED steps
uint8_t CBM[64];    // a storm cell's downpour across, 2 LED steps
uint8_t RAMPH[768];  // hot: white through pink to red
uint8_t RAMPB[768];  // cold: the leader and the streamers
uint8_t RAMPA[768];  // the air the strike lights
uint8_t RAMPC[768];  // the same air a shade toward blue, that the sky leans to
uint8_t RT[PW * PH];  // rain
uint8_t LRP[64 * 32];  // water glints: short dashes across, one row high
uint16_t LG[LGW * LGH];  // light the strike puts into the air, per coarse cell
uint16_t LG2[LGW * LGH];
int16_t LSX[13];  // light sources the lake mirrors: x in Q4 and strength
int16_t LSA[13];
int16_t RG[64];  // rain gain per column, from the cells
int16_t SKC[64];  // what the lake takes from the light sources, per column
uint8_t CUV[32];  // the rain's curtain across one row
static const uint8_t* gCa = nullptr;  // the row the sky pass is on: cloud tiles, rain tiles and offsets
static const uint8_t* gCb = nullptr;
static const uint8_t* gRa = nullptr;
static const uint8_t* gRb = nullptr;
static int gIa0 = 0, gIb0 = 0, gRowSh = 0, glob = 0;
uint8_t RAMPM[768];  // the sky ramp leaned toward blue by this frame's amount
int LC[LGW];  // the light grid down one row, at the cell corners
int LGR[PW];  // and across it, times 4096
static uint8_t* CLA = nullptr;  // cloud, lower and ragged
static uint8_t* CLB = nullptr;  // cloud, high and broad
static uint16_t* BB = nullptr;  // the bolt of this frame: light in the low byte, 256 when hot

// the strike: segments and tips
int16_t SX0[NS];
int16_t SY0[NS];
int16_t SX1[NS];
int16_t SY1[NS];
int16_t SPR[NS];  // parent segment, -1 for a root
uint8_t SKD[NS];  // 0 trunk, 1 branch, 2 streamer
int32_t SBT[NS];  // born, ms
int32_t SDL[NS];  // return stroke delay, ms
uint8_t SPT[NS];  // on the path the stroke takes
int16_t TX[NT];
int16_t TY[NT];
int16_t TH[NT];  // heading, 0 straight down, 512 straight up
int32_t TT[NT];  // next step, ms
int16_t TL[NT];  // steps left
int16_t TP[NT];  // the segment it grew last
uint8_t TK[NT];  // 0 trunk, 1 branch, 2 streamer
uint8_t TM[NT];  // a streamer's mast
uint8_t TD[NT];  // depth of forking
uint8_t TA[NT];  // alive

static uint32_t rs = 1u;
static uint32_t rnd() {
  rs ^= rs << 13;
  rs ^= rs >> 17;
  rs ^= rs << 5;
  return rs;
}

// state
bool built = false;
bool pre = false;
int pal = -1, hue = 15, forkV = 128, jagV = 128, windV = 0;
uint32_t tr = 0u, tms = 0u;
uint32_t ox1 = 0u, rya = 0u, ryb = 0u;  // cloud and rain offsets, Q8
int32_t ox2 = 0;
int phase = 0, ns = 0, nt = 0, pocketI = 0, tgm = 0, tgx = 0, tgy = 0, y0s = 0, nr = 0;
int32_t nextT = 0, tc = 0;
int rk[3] = {0, 0, 0};
int ra[3] = {0, 0, 0};
int inten = 128;
int stream[3] = {0, 0, 0};
int32_t icT0[3] = {-9999, -9999, -9999};
int icX[3] = {0, 0, 0};
int icY[3] = {0, 0, 0};
int icA[3] = {0, 0, 0};
int icD[3] = {200, 200, 200};
int32_t icNext = 900;
int HOT = 0;

static inline int sub(int32_t a, int32_t b) { return (int)(int32_t)((uint32_t)a - (uint32_t)b); }
static inline int sinT(uint32_t t, uint32_t k) { return SIN[((t * k) >> 16) & 1023]; }
static inline int clampi(int v, int a, int b) { return v < a ? a : v > b ? b : v; }

static int CR = 0, CG = 0, CB = 0;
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
static inline int dh(int deg) { return (deg * 1092) >> 8; }  // degrees to Q8 sixths

// piecewise linear through keys [x, a, b, c], x falling
static void lerpKeys(const int (*keys)[4], int n, int x, int* out) {
  if (x >= keys[0][0]) {
    out[0] = keys[0][1];
    out[1] = keys[0][2];
    out[2] = keys[0][3];
    return;
  }
  for (int i = 1; i < n; i++) {
    if (x >= keys[i][0]) {
      const int* k0 = keys[i - 1];
      const int* k1 = keys[i];
      const int f = ((k0[0] - x) * 256) / (k0[0] - k1[0]);
      out[0] = k0[1] + (((k1[1] - k0[1]) * f) >> 8);
      out[1] = k0[2] + (((k1[2] - k0[2]) * f) >> 8);
      out[2] = k0[3] + (((k1[3] - k0[3]) * f) >> 8);
      return;
    }
  }
  out[0] = keys[n - 1][1];
  out[1] = keys[n - 1][2];
  out[2] = keys[n - 1][3];
}

static void setPalette() {
  const int sh = hue * 6;  // hue 0..256 to 0..1536
  int k[3];
  for (int i = 0; i < 256; i++) {
    lerpKeys(HOTK, 7, i, k);
    hsvTo(dh(k[0]) + sh, k[1], k[2]);
    RAMPH[i * 3] = (uint8_t)CR; RAMPH[i * 3 + 1] = (uint8_t)CG; RAMPH[i * 3 + 2] = (uint8_t)CB;
    lerpKeys(COLDK, 4, i, k);
    hsvTo(dh(k[0]) + sh, k[1], k[2]);
    RAMPB[i * 3] = (uint8_t)CR; RAMPB[i * 3 + 1] = (uint8_t)CG; RAMPB[i * 3 + 2] = (uint8_t)CB;
    lerpKeys(AIRK, 4, i, k);
    hsvTo(dh(k[0]) + sh, k[1], k[2]);
    RAMPA[i * 3] = (uint8_t)CR; RAMPA[i * 3 + 1] = (uint8_t)CG; RAMPA[i * 3 + 2] = (uint8_t)CB;
    hsvTo(dh(k[0] - 30) + sh, k[1], k[2]);
    RAMPC[i * 3] = (uint8_t)CR; RAMPC[i * 3 + 1] = (uint8_t)CG; RAMPC[i * 3 + 2] = (uint8_t)CB;
  }
  pal = hue;
}

// ---- value noise for the clouds, in integers ----
static int lat(int x, int y, int s) {
  uint32_t h = (uint32_t)x * 374761393u ^ (uint32_t)y * 668265263u ^ (uint32_t)s * 2246822519u;
  h = (h ^ (h >> 15)) * 2246822519u;
  h = (h ^ (h >> 13)) * 3266489917u;
  return (int)((h >> 24) & 255u);
}
static int vnoise(int px, int py, int k, int cw, int s) {
  // cell size 1 << k, the tile wrapping every cw cells across
  const int gx = px >> k, gy = py >> k;
  const int m = (1 << k) - 1;
  const int fx = ((px & m) << 8) >> k, fy = ((py & m) << 8) >> k;
  const int sx = (fx * fx * (768 - 2 * fx)) >> 16;
  const int sy = (fy * fy * (768 - 2 * fy)) >> 16;
  const int x1 = (gx + 1) % cw;
  const int a = lat(gx, gy, s), b = lat(x1, gy, s), c = lat(gx, gy + 1, s), d = lat(x1, gy + 1, s);
  const int top = a * (256 - sx) + b * sx;
  const int bot = c * (256 - sx) + d * sx;
  return (top * (256 - sy) + bot * sy) >> 16;
}
static int fbm(int px, int py, int tw, int s) {
  int v = 0;
  v += vnoise(px, py, 6, tw >> 6, s) * 8;
  v += vnoise(px, py, 5, tw >> 5, s + 1) * 4;
  v += vnoise(px, py, 4, tw >> 4, s + 2) * 2;
  v += vnoise(px, py, 3, tw >> 3, s + 3);
  return (v * 17) >> 8;  // 0..255
}

static void build(uint32_t seed) {
  rs = seed | 1u;
  for (int i = 0; i < 8; i++) rnd();
  for (int i = 0; i < 257; i++) {
    const float a = atanf(((float)(i - 128)) / 64.0f);
    ATN[i] = (int16_t)PFMath::ifloor((a * 1024.0f) / 6.2831853f + (i >= 128 ? 0.5f : -0.5f));
  }
  for (int i = 0; i < 64; i++) {
    const float d2 = ((float)i + 0.5f) / 8.0f;  // squared LEDs
    float f = 1.0f - d2 / 4.0f;
    BRT[i] = f > 0.0f ? (uint8_t)PFMath::ifloor(255.0f * f * f + 0.5f) : 0;
    f = 1.0f - d2 / 2.4f;
    BRB[i] = f > 0.0f ? (uint8_t)PFMath::ifloor(255.0f * f * f + 0.5f) : 0;
  }
  BRN0 = 64;
  BRN1 = 64;
  for (int i = 63; i >= 0; i--) {
    if (BRT[i]) { BRN0 = i + 1; break; }
  }
  for (int i = 63; i >= 0; i--) {
    if (BRB[i]) { BRN1 = i + 1; break; }
  }
  for (int i = 0; i < 64; i++) {
    const float d2 = ((float)i + 0.5f) / 4.0f;  // squared cells
    const float f = 1.0f - d2 / 9.0f;
    GKT[i] = f > 0.0f ? (uint8_t)PFMath::ifloor(255.0f * f * f + 0.5f) : 0;
  }
  for (int i = 0; i < 64; i++) {
    const float f = 1.0f - (float)i / 14.0f;
    SKT[i] = f > 0.0f ? (uint8_t)PFMath::ifloor(255.0f * f * f + 0.5f) : 0;
    CBM[i] = (uint8_t)PFMath::ifloor(255.0f * expf(-((float)(i * i) / 32.0f)) + 0.5f);
  }
  for (int i = 0; i < 64; i++) LDP[i] = (uint8_t)PFMath::ifloor(84.0f + 171.0f * expf(-(float)(i * 32) / 90.0f) + 0.5f);
  for (int i = 0; i < 32; i++) STP[i] = (uint8_t)PFMath::ifloor(150.0f * expf(-(float)(i * 32) / 110.0f) + 0.5f);
  for (int i = 0; i < 160; i++) {
    const int a = i * 32;
    const float v = a < 100 ? 255.0f - (float)a / 6.0f
                            : 255.0f * (0.55f * expf(-(float)(a - 100) / 190.0f) + 0.45f * expf(-(float)(a - 100) / 900.0f));
    int r = PFMath::ifloor(v + 0.5f);
    r = r < 0 ? 0 : r > 255 ? 255 : r;
    RSP[i] = (uint8_t)r;
  }
  for (int i = 0; i < 24; i++) PLP[i] = (uint8_t)PFMath::ifloor(255.0f * expf(-(float)(i * 32) / 80.0f) + 0.5f);
  // clouds
  for (int y = 0; y < 56; y++) {
    const int ta = 10 + ((y * 21) >> 3);
    for (int x = 0; x < 1024; x++) {
      const int v = fbm(x, y * 2, 1024, 11);
      const int d = ((v - ta) * 12) >> 3;
      CLA[y * 1024 + x] = (uint8_t)(d < 0 ? 0 : d > 255 ? 255 : d);
    }
    const int tb = 40 + ((y * 17) >> 3);
    for (int x = 0; x < 768; x++) {
      const int v = fbm(x, y * 3, 768, 29);
      const int d = ((v - tb) * 10) >> 3;
      CLB[y * 768 + x] = (uint8_t)(d < 0 ? 0 : d > 255 ? 255 : d);
    }
  }
  // rain: thin streaks, one LED wide
  for (int i = 0; i < PW * PH; i++) RT[i] = 0;
  for (int n = 0; n < 190; n++) {
    const int x = (int)(rnd() & 63u);
    const int ys = (int)(rnd() & 127u);
    const int len = 6 + (int)(rnd() % 8u);
    const int v = 110 + (int)(rnd() % 146u);
    for (int j = 0; j < len; j++) {
      const int k = ((ys + j) & 127) * PW + x;
      const int f = j < 2 ? (j + 1) * 90 : len - j < 3 ? (len - j) * 100 : 256;
      const int w = (v * (f > 256 ? 256 : f)) >> 8;
      if (w > RT[k]) RT[k] = (uint8_t)w;
    }
  }
  // glints on the lake
  for (int i = 0; i < 64 * 32; i++) LRP[i] = 0;
  for (int n = 0; n < 120; n++) {
    const int x0 = (int)(rnd() & 63u);
    const int row = (int)(rnd() & 31u);
    const int len = 3 + (int)(rnd() % 7u);
    const int a = 110 + (int)(rnd() % 146u);
    for (int j = 0; j < len; j++) {
      const int k = row * 64 + ((x0 + j) & 63);
      const int w = (a * (j == 0 || j == len - 1 ? 150 : 256)) >> 8;
      if (w > LRP[k]) LRP[k] = (uint8_t)w;
    }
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
  if (!CLA) CLA = (uint8_t*)PFMem::alloc(CLAN);
  if (!CLB) CLB = (uint8_t*)PFMem::alloc(CLBN);
  if (!BB) BB = (uint16_t*)PFMem::alloc(PW * PH * 2);
  if (!CLA || !CLB || !BB) return;
  built = false;
  pre = false;
  pal = -1;
  hue = 15;
  forkV = 128;
  jagV = 128;
  windV = 0;
  tr = 0u;
  tms = 0u;
  rya = 0u;
  ryb = 0u;
  phase = 0;
  nextT = 0;
  ns = 0;
  nt = 0;
  inten = 128;
  stream[0] = stream[1] = stream[2] = 0;
  for (int e = 0; e < 3; e++) {
    icT0[e] = -9999;
    icX[e] = 0;
    icY[e] = 0;
    icA[e] = 0;
    icD[e] = 200;
  }
  icNext = 900;
  for (int i = 0; i < NT; i++) TA[i] = 0;
  build(esp_random());
  ox1 = rnd() & 0xffffffu;
  ox2 = (int32_t)(rnd() & 0xffffffu);
  built = true;
}

// ---- the strike ----
static int addSeg(int x0, int y0, int x1, int y1, int par, int kind, int32_t now) {
  if (ns >= NS) return -1;
  const int i = ns++;
  SX0[i] = (int16_t)x0; SY0[i] = (int16_t)y0; SX1[i] = (int16_t)x1; SY1[i] = (int16_t)y1;
  SPR[i] = (int16_t)par; SKD[i] = (uint8_t)kind; SBT[i] = now; SDL[i] = 0; SPT[i] = 0;
  return i;
}
static int addTip(int x, int y, int th, int32_t at, int life, int par, int kind, int mast, int depth) {
  for (int i = 0; i < NT; i++) {
    if (!TA[i]) {
      TX[i] = (int16_t)x; TY[i] = (int16_t)y; TH[i] = (int16_t)th; TT[i] = at; TL[i] = (int16_t)life; TP[i] = (int16_t)par;
      TK[i] = (uint8_t)kind; TM[i] = (uint8_t)mast; TD[i] = (uint8_t)depth; TA[i] = 1;
      nt++;
      return i;
    }
  }
  return -1;
}
static void pocketXY(int p, uint32_t t, int* ox, int* oy) {
  static const int bx[3] = {200, 520, 840};
  static const int bpy[3] = {440, 520, 400};
  *ox = bx[p] + ((sinT(t, (uint32_t)(61 + p * 17)) * 60) >> 14);
  *oy = bpy[p] + ((sinT(t, (uint32_t)(83 + p * 29)) * 40) >> 14);
}

static void startLeader(int32_t now) {
  ns = 0;
  nt = 0;
  for (int i = 0; i < NT; i++) TA[i] = 0;
  phase = 1;
  pocketI = (int)(rnd() % 3u);
  const int m = (int)(rnd() % (uint32_t)NM);
  tgm = m;
  tgx = MXQ[m];
  tgy = HZ * 16 - MHQ[m];
  int px, py;
  pocketXY(pocketI, (uint32_t)now, &px, &py);
  y0s = py;
  addTip(px, py, 0, now + 120, 60, -1, 0, 0, 0);
}

static int lenQ(int dx, int dy) {
  const int ax = dx < 0 ? -dx : dx, ay = dy < 0 ? -dy : dy;
  return ax > ay ? ax + (ay >> 1) : ay + (ax >> 1);
}

static void stepLeaderTip(int i, int32_t now) {
  const int jk = jagV >> 2;  // 0..64
  const int L0 = 120 - ((80 * jk) >> 6);
  const int J = 10 + ((90 * jk) >> 6);
  int th = TH[i];
  const int x = TX[i], y = TY[i];
  if (TK[i] == 0) {
    const int dxT = tgx - x, dyT = tgy - y;
    if (dyT > 24) {
      int r = (dxT * 64) / dyT;
      r = clampi(r, -128, 128);
      const int phi = ATN[r + 128];
      int f = ((y - y0s) * 256) / (tgy - y0s + 1);
      f = clampi(f, 0, 256);
      const int wA = 44 + ((f * 150) >> 8);
      th += ((phi - th) * wA) >> 8;
    }
  } else {
    th += (0 - th) >> 4;
  }
  th += (int)(rnd() % (uint32_t)(2 * J + 1)) - J;
  th += (windV * 20) >> 7;
  th = clampi(th, -230, 230);
  const int ls = (L0 * (192 + (int)(rnd() & 127u))) >> 8;
  const int nx = x + ((SIN[(th + 1024) & 1023] * ls) >> 14);
  const int ny = y + ((SIN[(th + 1280) & 1023] * ls) >> 14);
  const int s = addSeg(x, y, nx, ny, TP[i], TK[i], now);
  if (s < 0) { TA[i] = 0; nt--; return; }
  TX[i] = (int16_t)nx; TY[i] = (int16_t)ny; TH[i] = (int16_t)th; TP[i] = (int16_t)s;
  TL[i]--;
  TT[i] = now + 260 + L0 * 4 + (int)(rnd() % 160u);
  // a branch
  if (TD[i] < 3 && ns < NS - 30) {
    const int pb = 6 + ((forkV * 130) >> 8) + (inten >> 5) - (TD[i] * 28);
    if (pb > 0 && (int)(rnd() & 255u) < pb) {
      const int sg = (rnd() & 1u) ? 1 : -1;
      const int bh = clampi(th + sg * (70 + (int)(rnd() % 110u)), -330, 330);
      const int32_t at = now + 150 + (int)(rnd() % 160u);
      const int life = 3 + (int)(rnd() % 7u);
      addTip(nx, ny, bh, at, life, s, 1, 0, TD[i] + 1);
    }
  }
  // the trunk is left standing when it lands, for the ground check below
  if (TL[i] <= 0 || (ny >= HZ * 16 - 4 && TK[i] != 0)) {
    TA[i] = 0;
    nt--;
  }
}

static void stepStreamerTip(int i, int32_t now) {
  int th = TH[i];
  th += (512 - th) >> 3;
  th += (int)(rnd() % 81u) - 40;
  th = clampi(th, 512 - 230, 512 + 230);
  const int ls = 22 + (int)(rnd() % 14u);
  const int x = TX[i], y = TY[i];
  const int nx = x + ((SIN[(th + 1024) & 1023] * ls) >> 14);
  const int ny = y + ((SIN[(th + 1280) & 1023] * ls) >> 14);
  const int s = addSeg(x, y, nx, ny, TP[i], 2, now);
  if (s < 0) { TA[i] = 0; nt--; return; }
  TX[i] = (int16_t)nx; TY[i] = (int16_t)ny; TH[i] = (int16_t)th; TP[i] = (int16_t)s;
  TL[i]--;
  TT[i] = now + 70 + (int)(rnd() % 60u);
  if (TD[i] < 2 && (int)(rnd() & 255u) < 28 && ns < NS - 12) {
    const int sg = (rnd() & 1u) ? 1 : -1;
    const int bh = clampi(th + sg * (90 + (int)(rnd() % 80u)), 512 - 330, 512 + 330);
    const int life = 2 + (int)(rnd() % 3u);
    addTip(nx, ny, bh, now + 80, life, s, 2, TM[i], TD[i] + 1);
  }
  if (TL[i] <= 0) { TA[i] = 0; nt--; }
}

static void connect(int li, int sj, int32_t now) {
  // ground to mast tip to streamer to bridge to leader to cloud
  int order[NS + 4];
  int chain[NS + 4];
  int no = 0;
  int acc = 0;
  if (sj >= 0) {
    const int m = TM[sj];
    int nch = 0;
    for (int s = TP[sj]; s >= 0 && nch < NS; s = SPR[s]) chain[nch++] = s;
    acc = MHQ[m] >> 3;
    // the stroke runs up through the streamer, so it stops being one
    for (int k = nch - 1; k >= 0; k--) { SKD[chain[k]] = 0; order[no++] = chain[k]; }
    const int br = addSeg(TX[li], TY[li], TX[sj], TY[sj], TP[li], 0, now);
    if (br >= 0) order[no++] = br;
  } else {
    acc = 0;  // straight to the ground
  }
  for (int s = TP[li]; s >= 0 && no < NS + 2; s = SPR[s]) order[no++] = s;
  for (int k = 0; k < ns; k++) SPT[k] = 0;
  for (int k = 0; k < no; k++) {
    const int s = order[k];
    acc += lenQ(SX1[s] - SX0[s], SY1[s] - SY0[s]) >> 3;
    SDL[s] = acc;
    SPT[s] = 1;
  }
  for (int s = 0; s < ns; s++) {
    if (SPT[s] || SKD[s] == 2) continue;
    const int p = SPR[s];
    SDL[s] = (p >= 0 ? SDL[p] : 0) + (lenQ(SX1[s] - SX0[s], SY1[s] - SY0[s]) >> 3);
  }
  phase = 2;
  tc = now;
  const int n = 2 + (int)(rnd() & 1u);
  nr = n;
  rk[0] = 210 + (int)(rnd() % 90u); ra[0] = 235;
  rk[1] = 470 + (int)(rnd() % 140u); ra[1] = 200;
  rk[2] = 800 + (int)(rnd() % 200u); ra[2] = 165;
  for (int i = 0; i < NT; i++) TA[i] = 0;
  nt = 0;
}

static void world(int ms) {
  tms += (uint32_t)ms;
  const int32_t t = (int32_t)tms;
  // the storm swells and ebbs
  inten = 128 + ((sinT(tms, 447u) * 70) >> 14) + ((sinT(tms, 289u) * 45) >> 14);
  if (sub(t, icNext) >= 0) {
    const int e = sub(t, icT0[0]) >= icD[0] ? 0 : sub(t, icT0[1]) >= icD[1] ? 1 : sub(t, icT0[2]) >= icD[2] ? 2 : -1;
    if (e >= 0) {
      icT0[e] = t;
      icX[e] = (int)(rnd() & 1023u);
      icY[e] = 100 + (int)(rnd() % 460u);
      icA[e] = 150 + (int)(rnd() % 170u);
      icD[e] = 400 + (int)(rnd() % 1000u);
    }
    icNext = t + 200 + ((255 - inten) * 2) + (int)(rnd() % 600u);
  }
  if (phase == 0) {
    if (sub(t, nextT) >= 0) startLeader(t);
  } else if (phase == 1) {
    for (int i = 0; i < NT; i++) {
      if (!TA[i] || sub(TT[i], t) > 0) continue;
      if (TK[i] == 2) stepStreamerTip(i, t);
      else stepLeaderTip(i, t);
    }
    // streamers rise from a mast when a leader tip comes near it
    for (int m = 0; m < NM; m++) {
      int has = 0;
      for (int i = 0; i < NT; i++) if (TA[i] && TK[i] == 2 && TM[i] == m) has = 1;
      if (has || sub(t, stream[m]) < 0 || ns > NS - 64) continue;
      const int mx = MXQ[m], my = HZ * 16 - MHQ[m];
      for (int i = 0; i < NT; i++) {
        if (!TA[i] || TK[i] == 2) continue;
        const int dx = TX[i] - mx, dy = TY[i] - my;
        if (dy > -720) {
          if (dx * dx + dy * dy < 720 * 720) {
            addTip(mx, my, 512, t + 40, 12, -1, 2, m, 0);
            stream[m] = t + 1500;  // the next one waits for this one to burn out
            break;
          }
        }
      }
    }
    // a leader tip meets a streamer tip, or reaches the ground
    int li = -1, sj = -1;
    for (int i = 0; i < NT && li < 0; i++) {
      if (!TA[i] || TK[i] == 2) continue;
      for (int j = 0; j < NT; j++) {
        if (!TA[j] || TK[j] != 2) continue;
        const int dx = TX[i] - TX[j], dy = TY[i] - TY[j];
        if (dx * dx + dy * dy < 112 * 112) { li = i; sj = j; break; }
      }
    }
    if (li < 0) {
      for (int i = 0; i < NT; i++) {
        if (TA[i] && TK[i] == 0 && TY[i] >= HZ * 16 - 8) { li = i; break; }
      }
    }
    if (li >= 0) connect(li, sj, t);
    // the leader gave out before it found anything
    int alive = 0;
    for (int i = 0; i < NT; i++) if (TA[i] && TK[i] != 2) alive = 1;
    if (!alive && phase == 1) {
      phase = 3;
      tc = t;
    }
  } else if (phase == 2 || phase == 3) {
    if ((uint32_t)sub(t, tc) > 4400u) {
      phase = 0;
      ns = 0;
      nt = 0;
      for (int i = 0; i < NT; i++) TA[i] = 0;
      stream[0] = stream[1] = stream[2] = t - 5000;
      nextT = t + 2400 + ((255 - inten) * 14) + (int)(rnd() % 2600u);
    }
  }
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &forkK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &jagK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &windK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &tintK, 0.0f, 1.0f, 1.0f / 48.0f);
  if (!built || !CLA || !CLB || !BB) return;
  forkV = PFMath::ifloor((forkK + 1.0f) * 128.0f);
  jagV = PFMath::ifloor(jagK * 64.0f);
  windV = PFMath::ifloor(windK * 128.0f);
  hue = PFMath::ifloor(tintK * 256.0f);
  if (pal != hue) setPalette();
  const uint32_t us = (uint32_t)(dt * 1000000.0f + 0.5f);
  tr += us;
  const uint32_t ms = tr / 1000u;
  tr -= ms * 1000u;
  if (!pre) {
    pre = true;
    startLeader((int32_t)tms);
    for (int i = 0; i < 40; i++) world(33);
  }
  // the clouds and the rain drift with the wind
  const int vc = 770 + windV * 4;  // Q8 LEDs a second
  ox1 += (uint32_t)((vc * (int)ms) / 1000);
  ox2 -= ((vc * 5 / 8) * (int)ms) / 1000;
  if (ox2 < 1572864) ox2 += 12582912;  // keeps the high cloud's column positive; a multiple of its 768 LEDs
  rya += (uint32_t)((9000 * (int)ms) / 1000);
  ryb += (uint32_t)((4600 * (int)ms) / 1000);
  world((int)ms);
}

// the light of a segment now, and whether it is hot
static int segB0(int i, int32_t t) {
  const int k = SKD[i];
  if (k == 2) {
    HOT = 0;
    int a = sub(t, SBT[i]) >> 5;
    if (a < 0) a = 0;
    return a < 32 ? STP[a] : 0;
  }
  if (phase < 2) {
    HOT = 0;
    int a = sub(t, SBT[i]) >> 5;
    if (a < 0) a = 0;
    return LDP[a > 63 ? 63 : a];
  }
  const int32_t ti = tc + SDL[i];
  const int ag = sub(t, ti);
  if (ag < 0) {
    HOT = 0;
    int a = sub(t, SBT[i]) >> 5;
    if (a < 0) a = 0;
    return LDP[a > 63 ? 63 : a];
  }
  HOT = 1;
  int b = RSP[(ag >> 5) > 159 ? 159 : ag >> 5];
  if (SPT[i]) {
    for (int r = 0; r < nr; r++) {
      const int a2 = sub(t, tc + rk[r] + SDL[i]);
      if (a2 >= 0 && (a2 >> 5) < 24) {
        const int p = (ra[r] * PLP[a2 >> 5]) >> 8;
        if (p > b) b = p;
      }
    }
  }
  return b;
}
static int segB(int i, int32_t t) {
  const int b = segB0(i, t);
  return SKD[i] == 1 ? (b * 11) >> 4 : b;
}

// one row of sky: the cloud tiles (when there is cloud), the rain and the light, then the bolt on top
template <bool IN>
static void skyRow(int y) {
  const uint8_t* ca = gCa;
  const uint8_t* cb = gCb;
  const uint8_t* ra = gRa;
  const uint8_t* rb = gRb;
  const uint16_t* bbrow = BB + y * PW;
  for (int x = 0; x < PW; x++) {
    int lit = (LGR[x] >> 14) + glob;
    if (lit > 255) lit = 255;
    int cloud = 0;
    if (IN) {
      int ib = gIb0 + x;
      if (ib >= 768) ib -= 768;
      const int a = ca[(x + gIa0) & 1023];
      const int b = cb[ib];
      const int v = a > b ? a : (b * 3) >> 2;
      cloud = (v * (190 + (lit >> 1))) >> 8;
    }
    // rain
    const int rx = (x + gRowSh) & 63;
    const int rn = ra[rx];
    const int rf = rb[(rx + 23) & 63];
    if (!IN && lit < 4 && !(rn | rf) && (bbrow[x] & 255) <= 4) continue;  // no cloud, no rain, no light, no bolt: dark
    int air = ((((rn * 3 + rf * 2) >> 3) * CUV[x >> 1]) >> 8);
    air = (air * RG[x]) >> 7;
    if (air > 255) air = 255;
    const int rain = (air * (90 + lit + (lit >> 1))) >> 8;
    // material times light
    int m = cloud + rain + (lit >> 2);
    if (m > 255) m = 255;
    const uint8_t* rp = RAMPM + m * 3;
    int r = rp[0], g = rp[1], bl = rp[2];
    const int bv = bbrow[x];
    const int bb = bv & 255;
    if (bb > 4) {
      const uint8_t* c = (bv & 256) ? RAMPH : RAMPB;
      r += c[bb * 3]; g += c[bb * 3 + 1]; bl += c[bb * 3 + 2];
      if (r > 255) r = 255;
      if (g > 255) g = 255;
      if (bl > 255) bl = 255;
    }
    if ((r | g | bl) < 8) continue;
    PFCanvas::setPixel(x, y, r, g, bl);
  }
}

// one row of lake: it takes the light and mirrors the bolt
static void lakeRow(int y, int lrow, int lx, int rip) {
  const int yr = 2 * HZ - y;
  const int fade = 150 - ((y - HZ) * 3);
  const uint16_t* bbrow = BB + y * PW;
  const uint16_t* mirror = BB + yr * PW;
  for (int x = 0; x < PW; x++) {
    int lit = (LGR[x] >> 14) + glob;
    if (lit > 255) lit = 255;
    int m = 6 + (lit >> 1);
    if (y < HZ + 3) m += lit >> 1;
    m += (SKC[x] * (40 + ((LRP[lrow + ((x + lx) & 63)] * 5) >> 2))) >> 8;  // the glints drift
    if (m > 255) m = 255;
    const uint8_t* rp = RAMPM + m * 3;
    int r = rp[0], g = rp[1], bl = rp[2];
    int xr = x + rip;
    xr = xr < 0 ? 0 : xr > 63 ? 63 : xr;
    const int bvr = mirror[xr];
    const int bbr = bvr & 255;
    if (bbr > 8) {
      const int w = (bbr * fade) >> 8;
      const uint8_t* c = (bvr & 256) ? RAMPH : RAMPB;
      r += (c[w * 3] * 200) >> 8; g += (c[w * 3 + 1] * 200) >> 8; bl += (c[w * 3 + 2] * 200) >> 8;
      if (r > 255) r = 255;
      if (g > 255) g = 255;
      if (bl > 255) bl = 255;
    }
    const int bv = bbrow[x];
    const int bb = bv & 255;
    if (bb > 4) {
      const uint8_t* c = (bv & 256) ? RAMPH : RAMPB;
      r += c[bb * 3]; g += c[bb * 3 + 1]; bl += c[bb * 3 + 2];
      if (r > 255) r = 255;
      if (g > 255) g = 255;
      if (bl > 255) bl = 255;
    }
    if ((r | g | bl) < 8) continue;
    PFCanvas::setPixel(x, y, r, g, bl);
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!built || !CLA || !CLB || !BB) {
    PFCanvas::present();
    return;
  }
  const int32_t t = (int32_t)tms;
  for (int i = 0; i < PW * PH; i++) BB[i] = 0;
  for (int i = 0; i < LGW * LGH; i++) LG[i] = 0;
  // light from the strike
  int gl = 0;  // what the hot channel gives the whole sky
  for (int i = 0; i < ns; i++) {
    const int b = segB(i, t);
    if (b < 6) continue;
    const int hot = HOT;
    if (hot) gl += b;
    const int x0 = SX0[i], y0 = SY0[i], x1 = SX1[i], y1 = SY1[i];
    // the light it gives the air
    const int mx = (x0 + x1) >> 1, my = (y0 + y1) >> 1;
    const int gx = mx >> 6, gy = my >> 6;
    const int wgt = hot ? 2 : SKD[i] == 0 ? 4 : SKD[i] == 1 ? 3 : 1;
    for (int cy = gy - 1; cy <= gy + 1; cy++) {
      if (cy < 0 || cy >= LGH) continue;
      for (int cx = gx - 1; cx <= gx + 1; cx++) {
        if (cx < 0 || cx >= LGW) continue;
        const int o = cy * LGW + cx;
        const int v = LG[o] + ((b * wgt * (cx == gx && cy == gy ? 4 : 3)) >> 4);
        LG[o] = (uint16_t)(v > 65535 ? 65535 : v);
      }
    }
    // the bolt itself
    const int len = lenQ(x1 - x0, y1 - y0);
    const int n = (len / 24) + 1;
    const uint8_t* tbl = SKD[i] == 0 ? BRT : BRB;
    const int lim = SKD[i] == 0 ? BRN0 : BRN1;  // the table is zero from here on, so a pixel past it changes nothing
    for (int s = 0; s <= n; s++) {
      const int px = x0 + (((x1 - x0) * s) / n);
      const int py = y0 + (((y1 - y0) * s) / n);
      const int ix = px >> 4, iy = py >> 4;
      for (int yy = iy - 2; yy <= iy + 2; yy++) {
        if (yy < 0 || yy >= PH) continue;
        const int dyq = py - (yy * 16 + 8);
        const int dy2 = dyq * dyq;
        if ((dy2 >> 5) >= lim) continue;
        for (int xx = ix - 2; xx <= ix + 2; xx++) {
          if (xx < 0 || xx >= PW) continue;
          const int dxq = px - (xx * 16 + 8);
          const int k = (dxq * dxq + dy2) >> 5;
          if (k >= lim) continue;
          const int v = (tbl[k] * b) >> 8;
          const int o = yy * PW + xx;
          if (v > (BB[o] & 255)) BB[o] = (uint16_t)(v | (hot ? 256 : 0));
        }
      }
    }
  }
  // the pockets of charge in the cloud and the flickers inside it
  for (int p = 0; p < 3; p++) {
    int qx, qy;
    pocketXY(p, tms, &qx, &qy);
    const int a = 50 + (inten >> 2) + ((sinT(tms, (uint32_t)(301 + p * 53)) * 10) >> 14);
    LSX[p] = (int16_t)qx;
    LSA[p] = (int16_t)a;
    const int gx = qx >> 6, gy = qy >> 6;
    for (int cy = gy - 2; cy <= gy + 2; cy++) {
      if (cy < 0 || cy >= LGH) continue;
      for (int cx = gx - 2; cx <= gx + 2; cx++) {
        if (cx < 0 || cx >= LGW) continue;
        const int dd = (cx - gx) * (cx - gx) + (cy - gy) * (cy - gy);
        LG[cy * LGW + cx] += (uint16_t)((a * GKT[dd * 4 > 63 ? 63 : dd * 4]) >> 4);
      }
    }
  }
  // storm cells: slow wandering glows in the cloud, each with a downpour under it
  for (int x = 0; x < 64; x++) RG[x] = 40;
  for (int c = 0; c < NC; c++) {
    const int cxq = 512 + ((sinT(tms, (uint32_t)CKX[c]) * 300) >> 14) + ((sinT(tms, (uint32_t)CKX[c + NC]) * 200) >> 14);
    const int cyq = 220 + ((sinT(tms, (uint32_t)CKY[c]) * 150) >> 14);
    const int ca = 48 + (inten >> 4) + ((sinT(tms, (uint32_t)CKA[c]) * 45) >> 14);
    LSX[6 + c] = (int16_t)cxq;
    LSA[6 + c] = (int16_t)ca;
    const int gx = cxq >> 6, gy = cyq >> 6;
    for (int cy = gy - 4; cy <= gy + 4; cy++) {
      if (cy < 0 || cy >= LGH) continue;
      for (int cx = gx - 4; cx <= gx + 4; cx++) {
        if (cx < 0 || cx >= LGW) continue;
        const int dd = (cx - gx) * (cx - gx) + (cy - gy) * (cy - gy);
        if (dd > 24) continue;
        LG[cy * LGW + cx] += (uint16_t)((ca * GKT[(dd * 5) >> 1]) >> 5);
      }
    }
    for (int x = 0; x < 64; x++) {
      const int k = (x * 16 + 8 - cxq) >> 5;
      const int kk = k < 0 ? -k : k;
      if (kk < 40) RG[x] = (int16_t)(RG[x] + ((CBM[kk] * ca * 3) >> 7));
    }
  }
  // flickers inside the cloud
  for (int e = 0; e < 3; e++) {
    const int age = sub(t, icT0[e]);
    LSA[3 + e] = 0;
    if (age < 0 || age >= icD[e]) continue;
    const int a = (icA[e] * SIN[(age * 512 / icD[e])]) >> 14;
    if (a < 4) continue;
    LSX[3 + e] = (int16_t)icX[e];
    LSA[3 + e] = (int16_t)a;
    const int gx = icX[e] >> 6, gy = icY[e] >> 6;
    for (int cy = gy - 1; cy <= gy + 1; cy++) {
      if (cy < 0 || cy >= LGH) continue;
      for (int cx = gx - 3; cx <= gx + 3; cx++) {
        if (cx < 0 || cx >= LGW) continue;
        const int dd = (cx - gx) * (cx - gx) + 4 * (cy - gy) * (cy - gy);  // a flash inside the cloud runs sideways
        LG[cy * LGW + cx] += (uint16_t)((a * GKT[dd * 4 > 63 ? 63 : dd * 4]) >> 4);
      }
    }
  }
  // blur the light grid once
  for (int cy = 0; cy < LGH; cy++) {
    for (int cx = 0; cx < LGW; cx++) {
      const int o = cy * LGW + cx;
      int s = LG[o] * 4;
      s += cx > 0 ? LG[o - 1] * 2 : LG[o] * 2;
      s += cx < LGW - 1 ? LG[o + 1] * 2 : LG[o] * 2;
      s += cy > 0 ? LG[o - LGW] * 2 : LG[o] * 2;
      s += cy < LGH - 1 ? LG[o + LGW] * 2 : LG[o] * 2;
      LG2[o] = (uint16_t)(s >> 4);
    }
  }
  // the masts: lit poles, and a glow at the tip that grows as the leader comes
  for (int m = 0; m < NM; m++) {
    const int mx = MXQ[m] >> 4;
    const int topY = HZ - (MHQ[m] >> 4);
    const int lm = (LG2[((HZ - 4) >> 2) * LGW + (mx >> 2)] * 64) >> 8;
    const int pb = lm > 255 ? 255 : lm;
    for (int y = topY; y < HZ; y++) {  // the pole is always there to see, brighter when the sky lights it
      const int o = y * PW + mx;
      const int v = pb > 93 ? (pb * 3) >> 2 : 70;
      if (v > (BB[o] & 255)) BB[o] = (uint16_t)v;
    }
    const int cb = 100 + (inten >> 3) + ((sinT(tms, (uint32_t)(521 + m * 67)) * 18) >> 14) + (phase == 1 ? 50 : 0);
    const int px = MXQ[m] + 8, py = (topY << 4) + 8;
    for (int yy = topY - 2; yy <= topY + 2; yy++) {
      for (int xx = mx - 2; xx <= mx + 2; xx++) {
        if (xx < 0 || xx >= PW || yy < 0) continue;
        const int dxq = px - (xx * 16 + 8), dyq = py - (yy * 16 + 8);
        const int k = (dxq * dxq + dyq * dyq) >> 5;
        if (k >= 64) continue;
        const int v = (BRT[k] * cb) >> 8;
        const int o = yy * PW + xx;
        if (v > (BB[o] & 255)) BB[o] = (uint16_t)v;
      }
    }
  }
  glob = (gl >> 8) > 90 ? 90 : (gl >> 8);
  const int wm = 128 + ((sinT(tms, 1099u) * 120) >> 14);  // the sky leans violet or blue over a minute
  // the sky ramp, already leaned toward blue by wm
  for (int i = 0; i < 768; i++) RAMPM[i] = (uint8_t)(RAMPA[i] + (((RAMPC[i] - RAMPA[i]) * wm) >> 8));
  // what the lake takes from each light source depends on the column only
  for (int x = 0; x < PW; x++) {
    int sk = 0;
    for (int q = 0; q < 13; q++) {
      if (LSA[q] < 8) continue;
      const int dxq = (x * 16 + 8 - LSX[q]) >> 3;
      const int k = (dxq < 0 ? -dxq : dxq) >> 1;
      if (k < 40) sk += (LSA[q] * SKT[k]) >> (q < 3 ? 9 : q < 6 ? 8 : 10);
    }
    SKC[x] = (int16_t)sk;
  }
  const int o1 = (int)(ox1 >> 8), o2 = (int)(ox2 >> 8);
  const int ryaa = (int)(rya >> 8), rybb = (int)(ryb >> 8);
  const int cum = ((int)(ox2 >> 11) + 200) % 768;
  const int slant = (windV * 40) >> 7;  // 1/256 LED across per row
  const int tq5 = t >> 5, tq6 = t >> 6, tq4 = t >> 4;
  for (int y = 0; y < PH; y++) {
    const int gyq = y * 16 + 8 - 32;
    int gy0 = gyq >> 6;
    int fy = gyq & 63;
    if (gy0 < 0) { gy0 = 0; fy = 0; }
    if (gy0 >= LGH - 1) { gy0 = LGH - 2; fy = 63; }
    const int r0 = gy0 * LGW, r1 = r0 + LGW;
    // the light grid sampled down this row, at the cell corners
    for (int c = 0; c < LGW; c++) LC[c] = LG2[r0 + c] * (64 - fy) + LG2[r1 + c] * fy;
    // across the row: 64 * left corner plus the slope times how far along the cell, which is the same sum the corners give
    LGR[0] = LGR[1] = LC[0] * 64;
    for (int c = 0; c < LGW - 1; c++) {
      const int d = LC[c + 1] - LC[c];
      int v = LC[c] * 64 + d * 8;
      const int stp = d * 16;
      LGR[4 * c + 2] = v; v += stp;
      LGR[4 * c + 3] = v; v += stp;
      LGR[4 * c + 4] = v; v += stp;
      LGR[4 * c + 5] = v;
    }
    LGR[62] = LGR[63] = LC[14] * 64 + (LC[15] - LC[14]) * 63;
    const int rowSh = (y * slant) >> 8;
    if (y < HZ) {
      // the cloud shears and rolls: each row slides by its own slow wave
      const int sw1 = 1024 + ((SIN[((y * 29) + tq5) & 1023] * 10) >> 14);
      const int sw2 = 768 + ((SIN[((y * 43) + 300 - tq6) & 1023] * 8) >> 14);
      gCa = CLA + y * 1024;
      gCb = CLB + y * 768;
      gIa0 = o1 + sw1;
      gIb0 = (o2 + sw2) % 768;
      gRa = RT + ((y + ryaa) & 127) * PW;
      gRb = RT + ((y * 3 + rybb + 37) & 127) * PW;
      gRowSh = rowSh;
      if ((y & 3) == 0) {  // the curtain is the same for four rows
        const uint8_t* cu = CLB + (((y >> 2) + 8) & 31) * 768;
        for (int i = 0; i < 32; i++) {
          int ic = cum + i;
          if (ic >= 768) ic -= 768;
          CUV[i] = (uint8_t)(64 + (cu[ic] >> 1));  // the curtain of the rain, across this row
        }
      }
      if (y < 56) skyRow<true>(y);
      else skyRow<false>(y);
    } else {
      lakeRow(y, ((y - HZ + (t >> 9)) & 31) * 64, t >> 10, (SIN[((y * 37) + tq4) & 1023] * 2) >> 14);
    }
  }
  PFCanvas::present();
}
}  // namespace SteppedLeader
