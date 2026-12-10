// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Stagnation Point
// Author:  patternflow-lab
// Lineage: Atmospheric entry of a blunt body: the detached bow shock and its stagnation point, the hollow near wake and its neck (after the Hayabusa capsule's return over Woomera, 13 June 2010; from memory); original, pattern round 381
// Twin:    incoming/pattern-study/patterns/stagnation-point.js (the JavaScript is the source of truth)
//
// The device's copy of Stagnation Point, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. setup() builds the tables once, with no libm: sine, the exponential
// fall, two square-root tables over squared distance, the shock layer's
// profile, the wake's widths and cross profiles, twelve lanes of streak noise
// and a 64 by 64 tile of char cracks. Five buffers come from PFMem, 62 KB:
// the two distance tables and the heat, violet and body maps of the frame. The
// statics come to about 14 KB. After setup() nothing is allocated and no libm
// call runs. A frame is one pass over the 73 by 73 LEDs round the capsule (the
// shock layer by angle and distance, the char of the body and its backshell),
// one pass over the wake's rows (a bilinear read between two of twelve lanes
// a LED), the sparks and the pieces of shield, and one pass over the panel
// that turns heat and violet into colour. An LED that comes out darker than 8
// of 255 is skipped. All arithmetic is integer and the clocks are 32-bit
// integers that wrap by themselves.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace StagnationPoint {
const char* NAME = "Stagnation Point";
const char* const KNOB_LABELS[4] = {"Skin", "Pitch", "Depth", "Breakup"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int LANES = 12;
constexpr int NS = 48;  // sparks
constexpr int NF = 3;   // pieces of shield
constexpr int RB = 9;   // the body's radius in LEDs
constexpr int RBQ = RB * 16;
constexpr int NRT = 5184;  // squared distance in Q8, over 64, out to 36 LEDs
constexpr int CONEQ = 14 * 16;

// knobs, opening where the Lab opens them
float skinK = 0.0f;
float pitchK = 2.0f;
float depthK = 0.0f;
float breakK = 0.06f;

static int16_t SIN[1024];  // Q14, 1024 steps a turn
static uint8_t EXPT[512];  // 255 * exp(-i / 32)
static uint8_t SH[384];
static uint8_t VS[384];
static uint8_t BRT[257];
static uint8_t HAZ[1300];
static int32_t WB[128];
static int32_t HFT[128];
static int32_t WIN[16];  // how much of the wake has lit by distance behind the body, 0 to 256
static int32_t GRW[32];  // how much of the trail's fattening or thinning has come on by distance behind the body, 0 to 255
static int32_t BEND[128];
static int32_t SWA[128];
static int32_t HWT[CONEQ + 1];
static uint8_t PWH[64];
static uint8_t PWF[64];
static uint8_t EDG[64];
static uint8_t GAM[256];
static uint8_t STT[LANES * 256];
static int32_t SCL[LANES];
static int32_t SPD[LANES];
static uint8_t CHT[64 * 64];
static uint8_t ASN[257];
static uint8_t FRG[64];
static uint8_t TLP[32];

static int32_t INVD[257];
static int32_t PR[256];
static int32_t PG[256];
static int32_t PB[256];
static int32_t VR[256];
static int32_t VG[256];
static int32_t VBL[256];
static int32_t PH[LANES];
static int32_t XCR[FRAME_H];
static int32_t IWR[FRAME_H];
static int32_t HFR[FRAME_H];
static int32_t RFA[FRAME_H];  // how bright, by row, down the left of the wake
static int32_t RFB[FRAME_H];  // and the right
static uint8_t KR1[256];      // packets of heat that run up the wake, two rings that never line up
static uint8_t KR2[256];
static int32_t RVR[FRAME_H];
static int32_t DXQ2[FRAME_W];

static uint16_t* RT = nullptr;    // distance in Q4 LEDs by squared distance
static int32_t* INVR = nullptr;   // 65536 over the distance in LEDs
static uint8_t* HB = nullptr;     // heat, 0 to 255
static uint8_t* VB = nullptr;     // violet haze, 0 to 255
static uint8_t* OB = nullptr;     // 1 where the body is

static int32_t SX[NS], SY[NS], SVX[NS], SVY[NS], SL[NS], SL0[NS], SHT[NS];
static int32_t FX[NF], FY[NF], FVX[NF], FVY[NF], FLF[NF], FSZ[NF];

static uint32_t rs = 1u;
static uint32_t rnd() {
  rs ^= rs << 13;
  rs ^= rs >> 17;
  rs ^= rs << 5;
  return rs;
}

struct State {
  bool built;
  uint32_t tms, tr;
  int fc;
  int cxq, cyq;
  int sa, ca, fsa, fca, tan, tfl;
  int ds, hf, hz, wl, wbf, wsc;
  int ska, cg;
  uint32_t ra;
  int roll;
  int sc, evc, flash, ls;
};
static State st;

static int CR = 0, CG = 0, CB = 0;
// piecewise linear through keys [x, r, g, b] ascending
static void ramp(const int (*keys)[4], int n, int x) {
  if (x <= keys[0][0]) {
    CR = keys[0][1];
    CG = keys[0][2];
    CB = keys[0][3];
    return;
  }
  for (int i = 1; i < n; i++) {
    if (x <= keys[i][0]) {
      const int* k0 = keys[i - 1];
      const int* k1 = keys[i];
      const int f = ((x - k0[0]) * 256) / (k1[0] - k0[0]);
      CR = k0[1] + (((k1[1] - k0[1]) * f) >> 8);
      CG = k0[2] + (((k1[2] - k0[2]) * f) >> 8);
      CB = k0[3] + (((k1[3] - k0[3]) * f) >> 8);
      return;
    }
  }
  CR = keys[n - 1][1];
  CG = keys[n - 1][2];
  CB = keys[n - 1][3];
}

// the glow by heat: bare ceramic, charring carbon, copper
static const int GBARE[5][4] = {{0, 0, 0, 0}, {50, 56, 12, 96}, {110, 120, 64, 220}, {170, 176, 176, 255}, {255, 244, 246, 255}};
static const int GCHAR[7][4] = {{0, 0, 0, 0}, {40, 96, 8, 0}, {90, 214, 44, 4}, {140, 255, 104, 8}, {190, 255, 172, 36}, {230, 255, 226, 120}, {255, 255, 250, 232}};
static const int GCOP[5][4] = {{0, 0, 0, 0}, {50, 0, 70, 18}, {110, 20, 190, 64}, {170, 150, 255, 120}, {255, 236, 255, 232}};
// the violet haze: blue, magenta, teal
static const int VBARE[2][4] = {{0, 0, 0, 0}, {255, 56, 84, 255}};
static const int VCHAR[2][4] = {{0, 0, 0, 0}, {255, 168, 36, 204}};
static const int VCOP[2][4] = {{0, 0, 0, 0}, {255, 16, 220, 150}};

static uint32_t hashv(int x, int y, int s) {
  uint32_t h = (uint32_t)x * 0x27d4eb2du ^ (uint32_t)y * 0x165667b1u ^ (uint32_t)s * 0x9e3779b1u;
  h = (h ^ (h >> 15)) * 0x85ebca6bu;
  h = (h ^ (h >> 13)) * 0xc2b2ae35u;
  return h ^ (h >> 16);
}

// value noise along a ring of 256 entries, P cells round it, 0 to 255
static int vn1(int i, int P, int s) {
  const int g = i * P;
  const int ix = g >> 8;
  int f = g & 255;
  f = (f * f * (768 - 2 * f)) >> 16;
  const int ix1 = ix + 1 == P ? 0 : ix + 1;
  const int a = (int)(hashv(ix, 0, s) & 255u);
  const int b = (int)(hashv(ix1, 0, s) & 255u);
  return (a * (256 - f) + b * f) >> 8;
}

static int isqrt(int v) {
  int r = 0;
  while ((r + 1) * (r + 1) <= v) r++;
  return r;
}

static int smooth(int v) {
  v = v < 0 ? 0 : v > 256 ? 256 : v;
  const int r = (v * v * (768 - 2 * v)) >> 16;
  return r > 255 ? 255 : r;
}

static inline int mn(int a, int b) { return a < b ? a : b; }

static void buildTables() {
  // Bhaskara's rational sine in integers, so the table matches the browser's bit for bit
  for (int i = 0; i < 512; i++) {
    const int64_t v = (int64_t)i * (512 - i);
    const int q = (int)((v * 262144) / (1310720 - 4 * v));
    SIN[i] = (int16_t)q;
    SIN[i + 512] = (int16_t)(-q);
  }
  uint32_t e = 65536u;
  for (int i = 0; i < 512; i++) {
    EXPT[i] = (uint8_t)((e * 255u + 32768u) >> 16);
    e = (e * 63518u + 32768u) >> 16;
  }
  for (int i = 0; i < NRT; i++) {
    RT[i] = (uint16_t)isqrt(i * 64);
    INVR[i] = i == 0 ? 0 : 1048576 / (int)RT[i];
  }
  // the hot layer: white at the wall, cooling outward, cut off at the shock
  for (int s = 0; s < 384; s++) {
    const int w1 = s < 70 ? 255 : EXPT[mn(511, ((s - 70) * 32) / 130)];
    const int sheath = 128 + ((w1 * 127) >> 8);
    const int cut = s > 256 ? EXPT[mn(511, ((s - 256) * 32) / 20)] : 255;
    SH[s] = (uint8_t)((sheath * cut) >> 8);
    const int d = s - 262;
    const int bump = EXPT[mn(511, (d * d) >> 7)];
    const int tail = s > 256 ? (90 * EXPT[mn(511, ((s - 256) * 32) / 60)]) >> 8 : sheath >> 3;
    const int b = (bump * 140) >> 8;
    VS[s] = (uint8_t)(b > tail ? b : tail);
  }
  for (int ci = 0; ci <= 256; ci++) BRT[ci] = (uint8_t)smooth(((ci * 2 - 256 + 170) * 256) / 340);
  for (int i = 0; i < 1300; i++) {
    const int h = (255 * 700) / (700 + i * 5);
    HAZ[i] = (uint8_t)((h * h) >> 8);
  }
  // the wake's width, narrowing to a neck 24 LEDs behind the body and widening again
  const int RW = 14 * 256 + 128;
  const int WN = (RW * 112) >> 8;
  for (int s = 0; s < 128; s++) {
    if (s <= 24) WB[s] = RW - (((RW - WN) * smooth((s * 256) / 24)) >> 8);
    else WB[s] = WN + (s - 24) * 14;
    HFT[s] = 256 - ((s * 256) / 34);
    if (HFT[s] < 0) HFT[s] = 0;
    BEND[s] = (6656 * (255 - EXPT[mn(511, (s * 32) / 26)])) / 255;
    SWA[s] = 380 + ((s * 8 * 256) / 100);
  }
  for (int s = 0; s < 32; s++) GRW[s] = smooth(((s + 1) * 256) / 28);
  for (int s = 0; s < 16; s++) WIN[s] = s >= 12 ? 256 : smooth(((s + 1) * 256) / 13);
  for (int p = 0; p <= CONEQ; p++) HWT[p] = (RBQ * (448 - p)) / 448;
  // the wake across
  for (int ni = 0; ni < 64; ni++) {
    const int x = ni * 4 + 2;
    const int win = 256 - smooth(((x - 200) * 256) / 56);
    const int dh = ((x - 178) * 256) / 52;
    const int ridge = EXPT[mn(511, (dh * dh) >> 11)];
    PWH[ni] = (uint8_t)((((ridge * 230) >> 8) * win >> 8) + ((26 * win) >> 8));
    const int df = (x * 256) / 120;
    const int core = EXPT[mn(511, (df * df) >> 11)];
    PWF[ni] = (uint8_t)(((((core * 200) >> 8) + 40) * win) >> 8);
    const int de = ((x - 250) * 256) / 56;
    EDG[ni] = EXPT[mn(511, (de * de) >> 11)];
  }
  for (int i = 0; i < 256; i++) GAM[i] = (uint8_t)((i + isqrt(i * 255)) >> 1);
  for (int i = 0; i < 256; i++) {
    const int v1 = 128 + (((vn1(i, 9, 71) * 3 + vn1(i, 23, 72)) >> 2) - 128) * 2;
    const int v2 = 128 + (((vn1(i, 7, 73) * 3 + vn1(i, 19, 74)) >> 2) - 128) * 2;
    KR1[i] = (uint8_t)(v1 < 0 ? 0 : v1 > 255 ? 255 : v1);
    KR2[i] = (uint8_t)(v2 < 0 ? 0 : v2 > 255 ? 255 : v2);
  }
  // streaks: noise along each lane, one value a lane, with dashes and gaps
  for (int l = 0; l < LANES; l++) {
    for (int i = 0; i < 256; i++) {
      const int v = (vn1(i, 7, 31 + l) * 2 + vn1(i, 19, 91 + l) + vn1(i, 41, 17 + l)) >> 2;
      const int c = (v - 88) * 4;
      STT[l * 256 + i] = (uint8_t)(c < 0 ? 0 : c > 255 ? 255 : c);
    }
    SCL[l] = 2;
    const int dl = (((l * 2 - (LANES - 1)) * 256) / 14);
    SPD[l] = 36 + ((EXPT[mn(511, (dl * dl) >> 11)] * 44) >> 8) + (int)(hashv(l, 5, 9) & 15u);
  }
  // the char: dark plates with glowing cracks between them, round a torus of 64 by 64
  for (int ty = 0; ty < 64; ty++) {
    for (int tx = 0; tx < 64; tx++) {
      int d1 = 1 << 30, d2 = 1 << 30;
      uint32_t c1 = 0u;
      const int gx = tx >> 4;
      const int gy = ty >> 4;
      for (int oy = -1; oy <= 1; oy++) {
        for (int ox = -1; ox <= 1; ox++) {
          const int cx = gx + ox;
          const int cy = gy + oy;
          const uint32_t h = hashv(((cx % 4) + 4) % 4, ((cy % 4) + 4) % 4, 5);
          const int px = cx * 16 + (int)(h & 7u) + 4;
          const int py = cy * 16 + (int)((h >> 3) & 7u) + 4;
          const int dx = tx - px;
          const int dy = ty - py;
          const int dd = dx * dx + dy * dy;
          if (dd < d1) {
            d2 = d1;
            d1 = dd;
            c1 = h;
          } else if (dd < d2) {
            d2 = dd;
          }
        }
      }
      const int edge = isqrt(d2 * 16) - isqrt(d1 * 16);
      const int cell = 14 + (int)((c1 >> 8) & 15u);
      const int cr = edge < 20 ? smooth((20 - edge) * 14) : 0;
      CHT[ty * 64 + tx] = (uint8_t)mn(255, cell + ((cr * 215) >> 8));
    }
  }
  for (int i = 0; i <= 256; i++) {
    // a round capsule seen from the side: how far round the surface a point is, by how far across
    const int x = i - 128;
    const int r = isqrt(16384 - x * x);
    ASN[i] = (uint8_t)(x < 0 ? 32 - ((r * 32) / 128) : 32 + 32 - ((r * 32) / 128) - (x == 0 ? 1 : 0));
  }
  // a piece of shield and its tail
  for (int i = 0; i < 64; i++) {
    const int g = (255 * 6) / (6 + i);
    FRG[i] = (uint8_t)((g * g) >> 8);
  }
  for (int j = 0; j < 32; j++) TLP[j] = (uint8_t)((210 * EXPT[mn(511, (j * 32) / 9)]) >> 8);
}

void setup() {
  if (!RT) RT = (uint16_t*)PFMem::alloc((size_t)NRT * 2);
  if (!INVR) INVR = (int32_t*)PFMem::alloc((size_t)NRT * 4);
  if (!HB) HB = (uint8_t*)PFMem::alloc((size_t)FRAME_W * FRAME_H);
  if (!VB) VB = (uint8_t*)PFMem::alloc((size_t)FRAME_W * FRAME_H);
  if (!OB) OB = (uint8_t*)PFMem::alloc((size_t)FRAME_W * FRAME_H);
  if (!RT || !INVR || !HB || !VB || !OB) return;
  st.built = false;
  st.tms = 0u;
  st.tr = 0u;
  st.fc = 0;
  st.cxq = 8192;
  st.cyq = 22528;
  st.sa = 0;
  st.ca = 16384;
  st.fsa = 0;
  st.fca = 16384;
  st.tan = 0;
  st.tfl = 0;
  st.ds = 256;
  st.hf = 256;
  st.hz = 200;
  st.wl = 40;
  st.wbf = 256;
  st.wsc = 256;
  st.ska = 150;
  st.cg = 256;
  st.ra = 0u;
  st.roll = 0;
  st.sc = 0;
  st.evc = 9000;
  st.flash = 0;
  st.ls = -1;
  for (int i = 0; i < NS; i++) SL[i] = 0;
  for (int i = 0; i < NF; i++) FLF[i] = 0;
  rs = esp_random() | 1u;
  for (int i = 0; i < 8; i++) rnd();
  buildTables();
  for (int l = 0; l < LANES; l++) PH[l] = (int)(rnd() & 0xffffu) << 8;
  st.evc = (7000 + (int)(rnd() % 5000u)) * 256;
  st.built = true;
}

static void spawnSpark(bool hot) {
  for (int i = 0; i < NS; i++) {
    if (SL[i] > 0) continue;
    const uint32_t r = rnd();
    const int side = (r & 1u) ? 1 : -1;
    const int lat = (RB * 256 * (7 + (int)((r >> 1) & 3u))) >> 3;
    const int al = (int)((r >> 3) & 7u) * 40;
    SX[i] = st.cxq + side * ((st.ca * lat) >> 14) + ((st.sa * al) >> 14);
    SY[i] = st.cyq + side * ((st.sa * lat) >> 14) - ((st.ca * al) >> 14);
    const int sp = (30 + (int)((r >> 8) & 31u)) * 256;
    const int out = (3 + (int)((r >> 13) & 7u)) * 256 * side;
    SVX[i] = ((st.fsa * sp) >> 14) + ((st.ca * out) >> 14);
    SVY[i] = -((st.fca * sp) >> 14) + ((st.sa * out) >> 14);
    SL[i] = SL0[i] = 380 + (int)((r >> 16) & 511u);
    SHT[i] = hot ? 255 : 190 + (int)((r >> 25) & 63u);
    return;
  }
}

static void buildPalette(int skin) {
  for (int i = 0; i < 256; i++) {
    const bool lo = skin < 128;
    const int f = lo ? skin * 2 : (skin - 128) * 2;
    if (lo) ramp(GBARE, 5, i); else ramp(GCHAR, 7, i);
    const int a = CR, b = CG, c = CB;
    if (lo) ramp(GCHAR, 7, i); else ramp(GCOP, 5, i);
    PR[i] = a + (((CR - a) * f) >> 8);
    PG[i] = b + (((CG - b) * f) >> 8);
    PB[i] = c + (((CB - c) * f) >> 8);
    if (lo) ramp(VBARE, 2, i); else ramp(VCHAR, 2, i);
    const int va = CR, vb = CG, vc = CB;
    if (lo) ramp(VCHAR, 2, i); else ramp(VCOP, 2, i);
    VR[i] = va + (((CR - va) * f) >> 8);
    VG[i] = vb + (((CG - vb) * f) >> 8);
    VBL[i] = vc + (((CB - vc) * f) >> 8);
  }
}

static inline int sn(uint32_t t, uint32_t R) { return SIN[((t * R) >> 16) & 1023u]; }

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &skinK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &pitchK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &depthK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &breakK, 0.0f, 1.0f, 1.0f / 48.0f);
  if (!st.built || !RT || !INVR || !HB || !VB || !OB) return;
  const int skin = PFMath::ifloor((skinK + 1.0f) * 128.0f);
  const int pitch = PFMath::ifloor((pitchK - 2.0f) * 128.0f);
  const int brk = PFMath::ifloor(breakK * 256.0f);
  const int k3 = PFMath::ifloor(depthK * 256.0f);
  const uint32_t us = (uint32_t)(dt * 1000000.0f + 0.5f);
  st.tr += us;
  uint32_t msu = st.tr / 1000u;
  st.tr -= msu * 1000u;
  if (msu > 250u) msu = 250u;
  st.tms += msu;
  const uint32_t t = st.tms;
  const int ms = (int)msu;
  st.fc = (st.fc + 1) & 65535;

  // depth wanders a little round where the knob puts it
  int alt = k3 + ((sn(t, 2684u) * 50) >> 14) + ((sn(t, 353u) * 50) >> 14);
  alt = alt < -256 ? -256 : alt > 256 ? 256 : alt;
  const int aa = alt < 0 ? -alt : alt;
  st.hf = 256 - ((aa * 150) >> 8);
  st.ds = alt < 0 ? 256 + ((-alt * 282) >> 8) : 256 - ((alt * 118) >> 8);
  st.wl = alt < 0 ? 40 + ((alt * 20) >> 8) : 40 - ((alt * 16) >> 8);
  st.wbf = alt < 0 ? 256 + ((alt * 130) >> 8) : 256 - ((alt * 110) >> 8);
  st.wsc = alt < 0 ? 256 + ((-alt) >> 2) : 256 - (alt >> 3);
  st.hz = alt < 0 ? 200 + ((-alt * 90) >> 8) : 200 - ((alt * 120) >> 8);
  // and the whole heating swells and eases on its own slow clocks
  st.wl += ((sn(t, 3000u) * 14) >> 14) + ((sn(t, 4500u) * 8) >> 14);
  st.wsc += (sn(t, 3700u) * 60) >> 14;
  st.hf += (sn(t, 3100u) * 30) >> 14;
  st.hz += (sn(t, 2800u) * 40) >> 14;
  // what the shield sheds fattens and lengthens the trail
  st.wsc = (st.wsc * (240 + brk)) >> 8;
  st.wl = (st.wl * (240 + (brk >> 1))) >> 8;

  // the flow's tilt and the body's tilt to it, in steps of 1024 a turn
  const int fl = ((sn(t, 3000u) * 24) >> 14) + ((sn(t, 1900u) * 14) >> 14);
  const int al = fl + ((pitch * 91) >> 8) + ((sn(t, 4100u) * 20) >> 14) + ((sn(t, 2900u) * 12) >> 14);
  st.sa = SIN[al & 1023];
  st.ca = SIN[(al + 256) & 1023];
  st.fsa = SIN[fl & 1023];
  st.fca = SIN[(fl + 256) & 1023];
  st.tan = (st.sa * 256) / st.ca;
  st.tfl = (st.fsa * 256) / st.fca;
  // the capsule drifts about the middle and rolls slowly on its axis
  st.cxq = 8192 + ((sn(t, 3700u) * 1280) >> 14) + ((sn(t, 2300u) * 768) >> 14) + ((sn(t, 559u) * 512) >> 14);
  st.cyq = 22528 + ((sn(t, 3300u) * 1536) >> 14) + ((sn(t, 2100u) * 1024) >> 14) + ((sn(t, 521u) * 640) >> 14);
  st.cg = 200 + ((brk * 220) >> 8);
  st.ra += (uint32_t)(ms * 11);
  st.roll = (int)((st.ra >> 8) & 63u);

  if (skin != st.ls) {
    buildPalette(skin);
    st.ls = skin;
  }
  // the streaks stand out more on a skin that flakes, and more as it breaks up
  const int ak = skin < 128 ? 128 - skin : skin - 128;
  st.ska = 120 + ((brk * 130) >> 8) + (skin < 128 ? -(ak >> 2) : ak >> 1);

  // how far the shock stands off the wall, by angle off the nose
  const int wob = (sn(t, 4000u) * 5) >> 14;
  for (int ci = 0; ci <= 256; ci++) {
    const int u = 256 - ci;
    const int dq = (((64 + (((144 - 64) * u) >> 8)) * st.ds) >> 8) + wob;
    INVD[ci] = 1048576 / (dq < 12 ? 12 : dq);
  }

  // the wake, row by row
  const int cyi = st.cyq >> 8;
  const int lAx = st.wl < 8 ? 8 : st.wl;
  const int a1 = 150 + ((brk * 60) >> 8);
  const int a2 = 110 + ((brk * 60) >> 8);
  const int pa = (int)((t * 5600u) >> 16);
  const int pb = (int)((t * 5100u) >> 16);
  const int pc = (int)((t * 3400u) >> 16);
  const int pd = (int)((t * 5000u) >> 16);
  for (int y = 0; y < FRAME_H; y++) {
    const int s = cyi - y;
    if (s < 0) {
      XCR[y] = 0;
      IWR[y] = 0;
      RFA[y] = 0;
      RFB[y] = 0;
      continue;
    }
    const int si = s > 127 ? 127 : s;
    const int sway = ((SIN[(pc + s * 9) & 1023] * SWA[si]) >> 14) + ((SIN[(pd + s * 17) & 1023] * (SWA[si] >> 1)) >> 14);
    XCR[y] = st.cxq + s * st.tfl + (((st.tan - st.tfl) * BEND[si]) >> 8) + sway;
    const int wq = (WB[si] * (256 + (((st.wsc - 256) * (s < 32 ? GRW[s] : 255)) >> 8))) >> 8;
    IWR[y] = 16777216 / wq;
    HFR[y] = HFT[si];
    const int fade = EXPT[mn(511, (s * 32) / lAx)];
    const int kl = 256 + (((KR1[(s * 2 - pa) & 255] - 128) * a1) >> 8) + (((KR2[(s * 3 - pb) & 255] - 128) * a2) >> 8);
    const int kr = 256 + (((KR1[(s * 2 - pa + 97) & 255] - 128) * a1) >> 8) + (((KR2[(s * 3 - pb + 61) & 255] - 128) * a2) >> 8);
    const int wn = s < 16 ? WIN[s] : 256;
    RFA[y] = (((((fade * kl) >> 8) * st.wbf) >> 8) * wn) >> 8;
    RFB[y] = (((((fade * kr) >> 8) * st.wbf) >> 8) * wn) >> 8;
    RVR[y] = (fade * st.hz) >> 8;
  }
  // streaks run away on every lane, the middle ones fastest
  for (int l = 0; l < LANES; l++) PH[l] = (PH[l] + ((SPD[l] * ms * 262) >> 10)) & 0xffffff;

  // sparks
  for (int i = 0; i < NS; i++) {
    if (SL[i] <= 0) continue;
    SX[i] += (SVX[i] * ms * 33) >> 15;
    SY[i] += (SVY[i] * ms * 33) >> 15;
    SL[i] -= ms;
  }
  st.sc += ms * (6 + ((brk * 60) >> 8) + (skin < 128 ? (skin * 6) >> 7 : 6 + ((skin - 128) / 16)));
  while (st.sc >= 1000) {
    st.sc -= 1000;
    spawnSpark(false);
  }

  // now and then a piece of the shield peels away
  st.evc -= ms * (256 + brk * 8);
  if (st.evc <= 0) {
    for (int i = 0; i < NF; i++) {
      if (FLF[i] > 0) continue;
      const uint32_t r = rnd();
      const int side = (r & 1u) ? 1 : -1;
      const int lat = (RB * 256 * 9) >> 3;
      const int sp = (10 + (int)((r >> 4) & 7u)) * 256;
      FX[i] = st.cxq + side * ((st.ca * lat) >> 14);
      FY[i] = st.cyq + side * ((st.sa * lat) >> 14);
      FVX[i] = ((st.fsa * sp) >> 14) + side * (5 + (int)((r >> 8) & 3u)) * 256;
      FVY[i] = -((st.fca * sp) >> 14);
      FLF[i] = 2600 + (int)((r >> 12) & 1023u);
      FSZ[i] = 3 + (int)((r >> 22) & 1u);
      for (int k = 0; k < 10; k++) spawnSpark(true);
      st.flash = 256;
      break;
    }
    st.evc = (22000 + (int)(rnd() % 24000u)) * 256;
  }
  st.flash = st.flash > ms ? st.flash - ms : 0;
  for (int i = 0; i < NF; i++) {
    if (FLF[i] <= 0) continue;
    FX[i] += (FVX[i] * ms * 33) >> 15;
    FY[i] += (FVY[i] * ms * 33) >> 15;
    FVY[i] -= (ms * 9 * 256) >> 10;
    FLF[i] -= ms;
  }
}

static inline void plot(int x, int y, int h) {
  if (x < 0 || x >= FRAME_W || y < 0 || y >= FRAME_H) return;
  const int k = y * FRAME_W + x;
  if (h > HB[k]) HB[k] = (uint8_t)(h > 255 ? 255 : h);
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!st.built || !RT || !INVR || !HB || !VB || !OB) {
    PFCanvas::present();
    return;
  }
  memset(HB, 0, (size_t)FRAME_W * FRAME_H);
  memset(VB, 0, (size_t)FRAME_W * FRAME_H);
  memset(OB, 0, (size_t)FRAME_W * FRAME_H);
  const int cxq4 = st.cxq >> 4;
  const int cyq4 = st.cyq >> 4;
  const int cxi = st.cxq >> 8;
  const int cyi = st.cyq >> 8;
  const int hf = st.hf;
  const int flare = 256 + st.flash;
  const int roll = st.roll;

  // the halo and the shock cap round the body
  for (int x = 0; x < FRAME_W; x++) {
    const int d = (x << 4) - cxq4;
    DXQ2[x] = d * d;
  }
  const int y0 = cyi - 36 < 0 ? 0 : cyi - 36;
  const int y1 = cyi + 36 > FRAME_H - 1 ? FRAME_H - 1 : cyi + 36;
  const int x0 = cxi - 36 < 0 ? 0 : cxi - 36;
  const int x1 = cxi + 36 > FRAME_W - 1 ? FRAME_W - 1 : cxi + 36;
  const int SA = st.sa, CA = st.ca;
  for (int y = y0; y <= y1; y++) {
    const int dy = (y << 4) - cyq4;
    const int dy2 = dy * dy;
    const int pr = -dy * CA;
    for (int x = x0; x <= x1; x++) {
      const int d2 = DXQ2[x] + dy2;
      const int i = d2 >> 6;
      if (i >= NRT) continue;
      const int k = y * FRAME_W + x;
      const int rq = RT[i];
      const int dx = (x << 4) - cxq4;
      const int p = (dx * SA + pr) >> 14;
      int hw = 0;
      if (p > 0 && rq >= RBQ && p <= CONEQ) hw = HWT[p];
      if (rq < RBQ || hw) {
        const int q = (dx * CA + dy * SA) >> 14;
        if (rq < RBQ || (q < hw && q > -hw)) {
          // the body: char glowing between its cracks, rolling on its axis
          const int u = (ASN[(((q + RBQ) * 255) / (2 * RBQ))] + roll) & 63;
          const int v = ((p + RBQ) >> 2) & 63;
          const int hot = ((p > 0 ? 110 : 150 + ((-p * 100) / RBQ)) * st.cg) >> 8;
          const int hb = (CHT[v * 64 + u] * hot) >> 8;
          HB[k] = (uint8_t)(hb > 255 ? 255 : hb);
          OB[k] = 1;
          continue;
        }
      }
      int cs = -((p * INVR[i]) >> 12);
      cs = cs < -256 ? -256 : cs > 256 ? 256 : cs;
      const int ci = (cs + 256) >> 1;
      const int sq = ((rq - RBQ) * INVD[ci]) >> 12;
      if (sq < 384) {
        const int lay = (((SH[sq] * BRT[ci]) >> 8) * ((hf * flare) >> 8)) >> 8;
        HB[k] = (uint8_t)(lay > 255 ? 255 : lay);
        VB[k] = (uint8_t)((VS[sq] * st.hz) >> 8);
      }
      const int hz = (HAZ[d2 >> 8] * st.hz) >> 9;
      if (hz > VB[k]) VB[k] = (uint8_t)hz;
    }
  }

  // the wake
  for (int y = 0; y < FRAME_H; y++) {
    const int iw = IWR[y];
    if (!iw) continue;
    const int s = cyi - y;
    const int xc = XCR[y];
    const int wq = 16777216 / iw;
    const int xa = ((xc - wq) >> 8) < 0 ? 0 : (xc - wq) >> 8;
    const int xb = ((xc + wq) >> 8) + 1 > FRAME_W - 1 ? FRAME_W - 1 : ((xc + wq) >> 8) + 1;
    const int hfr = HFR[y];
    const int rfa = RFA[y];
    const int rfb = RFB[y];
    const int rv = RVR[y];
    for (int x = xa; x <= xb; x++) {
      if (OB[y * FRAME_W + x]) continue;
      const int ql = (x << 8) - xc;
      const int n = (ql * iw) >> 16;
      const int an = n < 0 ? -n : n;
      if (an >= 256) continue;
      const int ni = an >> 2;
      const int prof = (PWF[ni] * (256 - hfr) + PWH[ni] * hfr) >> 8;
      // between two lanes
      const int pos = ((n + 256) * (LANES - 1) * 16) / 512;
      const int l0 = pos >> 4;
      const int fr = pos & 15;
      const int l1 = l0 + 1 < LANES ? l0 + 1 : l0;
      const int a0 = STT[l0 * 256 + ((s * SCL[l0] + (PH[l0] >> 8)) & 255)];
      const int a1 = STT[l1 * 256 + ((s * SCL[l1] + (PH[l1] >> 8)) & 255)];
      const int sv = (a0 * (16 - fr) + a1 * fr) >> 4;
      const int sk = st.ska + (s << 1) > 250 ? 250 : st.ska + (s << 1);
      const int m = 256 - sk + ((sv * sk) >> 8);
      const int tq = n + 256;
      const int rf = (rfa * (512 - tq) + rfb * tq) >> 9;
      int b = (((prof * m) >> 8) * rf) >> 8;
      b = (b * 333) >> 8;
      b = GAM[b > 255 ? 255 : b];
      const int k = y * FRAME_W + x;
      if (b > HB[k]) HB[k] = (uint8_t)b;
      int vv = (EDG[ni] * rv) >> 8;
      vv = vv > 255 ? 255 : vv;
      if (vv > VB[k]) VB[k] = (uint8_t)vv;
    }
  }

  // sparks
  for (int i = 0; i < NS; i++) {
    if (SL[i] <= 0) continue;
    const int px = SX[i] >> 8;
    const int py = SY[i] >> 8;
    const int lf = (SL[i] * 256) / SL0[i];
    const int hv = (SHT[i] * (64 + ((lf * 192) >> 8))) >> 8;
    plot(px, py, hv);
    plot(px + 1, py, hv);
    plot(px, py + 1, hv);
    plot(px + 1, py + 1, hv);
    const int vy = SVY[i] < 0 ? -SVY[i] : SVY[i];
    const int nt = (vy >> 8) / 9;
    for (int j = 1; j <= nt; j++) {
      const int tx = px - ((SVX[i] * j * 9) / (vy + 1));
      const int ty = py + (SVY[i] < 0 ? j : -j);
      const int th = (hv * (nt + 1 - j)) / (nt + 2);
      plot(tx, ty, th);
      plot(tx + 1, ty, th);
    }
  }
  // pieces of shield
  for (int i = 0; i < NF; i++) {
    if (FLF[i] <= 0) continue;
    const int px = FX[i] >> 8;
    const int py = FY[i] >> 8;
    const int life = FLF[i] < 800 ? (FLF[i] * 256) / 800 : 256;
    const int rr = FSZ[i];
    for (int dy = -rr; dy <= rr; dy++) {
      for (int dx = -rr; dx <= rr; dx++) {
        const int d2 = dx * dx + dy * dy;
        if (d2 > 63) continue;
        plot(px + dx, py + dy, (FRG[d2] * life) >> 8);
      }
    }
    const int tl = 14 + (rr << 1);
    for (int j = 1; j < tl && j < 32; j++) {
      const int h = (TLP[j] * life) >> 8;
      const int tx = px + ((st.tfl * j) >> 8);
      plot(tx, py - j, h);
      plot(tx - 1, py - j, h >> 1);
      plot(tx + 1, py - j, h >> 1);
    }
  }

  for (int y = 0; y < FRAME_H; y++) {
    for (int x = 0; x < FRAME_W; x++) {
      const int k = y * FRAME_W + x;
      const int h = HB[k];
      const int v = VB[k];
      if (!(h | v)) continue;
      const int r = PR[h] + VR[v];
      const int g = PG[h] + VG[v];
      const int b = PB[h] + VBL[v];
      const int m = r > g ? (r > b ? r : b) : g > b ? g : b;
      if (m < 8) continue;
      PFCanvas::setPixel(x, y, r > 255 ? 255 : r, g > 255 ? 255 : g, b > 255 ? 255 : b);
    }
  }
  PFCanvas::present();
}
}  // namespace StagnationPoint
