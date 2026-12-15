// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Milk-Drop Coronet
// Author:  patternflow-lab
// Lineage: Harold Edgerton's strobe photograph of a milk drop, the Coronet (1957, from memory); the crown, fingers and jet are closed forms in the splash's own time, original, pattern round 385
// Twin:    incoming/pattern-study/patterns/milk-drop-coronet.js (the JavaScript is the source of truth)
//
// The device's copy of Milk-Drop Coronet, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. setup() builds the tables once, with no libm: the cosine of a slope,
// the soft blob, the ripple's profile, the ripple distance table, the root
// table a ball's edge reads and the two colour ramps. 40 KB come from PFMem:
// two planes of 8 KB, how much milk is on an LED and how bright it is, and a
// cache of the backdrop in colour, 24 KB. After setup() nothing is allocated
// and no libm call runs.
// update() works out where the crown, its fingers and the column are from the
// splash's own time, and lets the drop, the droplets and the ripples follow
// the clock. draw() lays the splash down as thin rings of a surface of
// revolution, a handful of columns each, and the shaded balls over them, then
// walks the picture once. The backdrop is three soft blobs read from tables,
// and 16 rows of the cache are made again each frame, so every row is at most
// eight frames old. The pool adds the ripples alive in the row, each only
// across the columns its ring can reach, and reads the cache again where the
// pool shows it. All arithmetic is integer and the clocks are 32-bit integers
// that wrap by themselves.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace MilkDropCoronet {
const char* NAME = "Milk-Drop Coronet";
const char* const KNOB_LABELS[4] = {"Height", "Pool", "Gel", "Lamp"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int CXQ = 32 * 256;  // the middle column, Q8 LEDs
constexpr int YCQ = 106 * 256;  // the row the splash sits on, Q8
constexpr int YH = 93;  // where the backdrop's wash settles, and where the far edge of the pool is at the opening
constexpr int QV = 46;  // sine of the camera's tilt, Q8
constexpr int ND = 48;  // droplets
constexpr int NR = 10;  // ripples
constexpr int NFM = 28;  // fingers at most
constexpr int NRG = 64;  // rings of a surface
constexpr int GRAV = 68352;  // gravity, Q8 LEDs a second squared

// knobs, opening where the Lab opens them
float heightK = 0.0f;
float poolK = 2.0f;
float gelK = 0.0f;
float lampK = 0.06f;

int16_t SIN[1024];  // Q14, 1024 steps a turn

static uint32_t rs = 1u;
static uint32_t rnd() {
  rs ^= rs << 13;
  rs ^= rs >> 17;
  rs ^= rs << 5;
  return rs;
}

// tables that never change
uint16_t COSN[257];  // the cosine of an angle whose sine is n/256, Q8
uint16_t C1T[512];  // 256 over the square root of one plus a slope squared, by slope in Q8
uint8_t BLOBT[257];  // a soft blob, by squared distance over squared radius in Q8
uint16_t EXPT[160];  // 256 e to the minus k over 32
int16_t WAV[256];  // a ring's profile across its width, 16ths of an LED from 4 LEDs in front to 12 behind
uint16_t ASN[257];  // the turn, in 1024ths, whose sine is n/256, up to a quarter
uint16_t SQT[1407];  // the root of a squared distance over 64, for a ball's edge
uint16_t DT2[64 * 41];  // distance on the pool in 16ths of an LED, by columns across and rows down
uint16_t RIMT[257];  // how much an edge catches a lamp behind it, by the cosine of its slope
uint8_t MR[256];  // milk by brightness
uint8_t MG[256];
uint8_t MB[256];
uint8_t GR[256];  // gel by position along the gel scale
uint8_t GG[256];
uint8_t GB[256];

// the picture a frame builds
static uint8_t* AP = nullptr;  // how much milk is on an LED
static uint8_t* SP = nullptr;  // and how bright it is
static uint8_t* BG = nullptr;  // the backdrop, a strip of it made each frame
int32_t RZ[NRG];  // the rings of the crown, height, radius and opacity
int32_t RH[NRG];
int32_t RA[NRG];
int32_t JZ[NRG];  // and of the column
int32_t JH[NRG];
int32_t JA[NRG];
int32_t ROWR[H];  // the backdrop's colour down a column of it
int32_t ROWG[H];
int32_t ROWB[H];
int32_t DXB[3 * W];  // each blob's squared distance across, Q16 of its radius
int32_t DYB[3 * H];  // and down
int32_t BCR[3];  // each blob's colour
int32_t BCG[3];
int32_t BCB[3];
int32_t DXF[W];  // the lamp's glare on the pool, squared distance across and down in Q16
int32_t DYF[H];
int32_t YM[H];  // the row of the backdrop a pool row reflects
int32_t FRS[H];  // how much of the backdrop a pool row reflects, Q8
int32_t HR[W];  // the pool's height across the row being drawn
int32_t AKX[NR];  // the ripples alive in this frame
int32_t AKY[NR];
int32_t ARK[NR];
int32_t AAM[NR];

// state that follows the clock
int32_t RPX[NR];
int32_t RPY[NR];
int32_t RPT[NR];
int32_t RPA[NR];
int32_t RPC[NR];
int32_t RPL[NR];
int32_t DPT[ND];
int32_t DPX[ND];
int32_t DPY[ND];
int32_t DPZ[ND];
int32_t DVX[ND];
int32_t DVY[ND];
int32_t DVZ[ND];
int32_t DPR[ND];
uint8_t DON[ND];
int32_t FJ[NFM];  // each finger's own start, length and turn
int32_t FL[NFM];
int32_t FP[NFM];

struct State {
  int built;
  int32_t tms, tr;
  int dropOn, dropT0, dropTf, dropA, dropX, nextRel;
  int evN, evOn, evT0, evA, evX, evRot, evK, evJ, evFl, evNF, evMask, evF1, evF2, evPin;
  int rpn, dpn;
  int bgN, bgOn;
};
static State st;

// what the knobs make of the picture, set once a frame
static int E = 128, DP = 128, FLU = 128, GI = 256, GOFF = 0;
static int LX = 0, LY = 0, LZ = 128, BL = 0, FGW = 0;
static int CRG = 0, CRM = 0, CZM = 0, CTC = 1000, CLF = 0, CRB = 0, CRR = 0, CZR = 0, CU = 0;
static int JZM = 0, JTL = 1000, JR0 = 0, JT0 = 500;
static int CR = 0, CG = 0, CB = 0;
static int PY = YH;  // the far edge of the pool this frame
static int FILM = 0;  // how much of the pool's surface is a milky film, 0 to 200
static int CAS = 256;  // how opaque the crown's wall is, Q8: a thin liquid lets the light through

static const int MILK[6][4] = {{0, 8, 8, 16}, {60, 56, 56, 82}, {120, 150, 146, 164}, {180, 226, 216, 218}, {230, 255, 246, 230}, {255, 255, 254, 244}};
static const int GEL[7][4] = {{0, 0, 110, 140}, {42, 16, 52, 190}, {84, 100, 34, 180}, {126, 190, 26, 120}, {168, 214, 128, 30}, {212, 90, 160, 40}, {255, 0, 110, 140}};  // a wheel: it ends where it starts

static inline int add32(int a, int b) { return (int)((uint32_t)a + (uint32_t)b); }
static inline int sub32(int a, int b) { return (int)((uint32_t)a - (uint32_t)b); }

static uint32_t hashv(int x, int y, int s) {
  uint32_t h = (uint32_t)x * 0x27d4eb2du ^ (uint32_t)y * 0x165667b1u ^ (uint32_t)s * 0x9e3779b1u;
  h = (h ^ (h >> 15)) * 0x85ebca6bu;
  h = (h ^ (h >> 13)) * 0xc2b2ae35u;
  return h ^ (h >> 16);
}

// value noise along a clock: p is a phase in Q16 cells that wraps with the 32-bit clock, 0 to 255
static int nz1(uint32_t u, int s) {
  const uint32_t i = u >> 16;
  int f = (int)((u & 0xffffu) >> 8);
  f = (f * f * (768 - 2 * f)) >> 16;
  const int a = (int)(hashv((int)i, 0, s) & 255u), b = (int)(hashv((int)((i + 1u) & 0xffffu), 0, s) & 255u);
  return (a * (256 - f) + b * f) >> 8;
}

static int isqrt(int n) {
  int r = 0, b = 1 << 30;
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

// piecewise linear through keys {x, r, g, b} ascending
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

static void buildTables() {
  for (int n = 0; n <= 256; n++) COSN[n] = (uint16_t)isqrt(65536 - n * n);
  for (int m = 0; m < 512; m++) C1T[m] = (uint16_t)(65536 / isqrt(65536 + m * m));
  for (int t = 0; t <= 256; t++) {
    const int v = ((256 - t) * (256 - t)) >> 8;
    BLOBT[t] = (uint8_t)(v > 255 ? 255 : v);
  }
  for (int c = 0; c <= 256; c++) RIMT[c] = (uint16_t)(((256 - c) * (256 - c)) >> 8);
  int e = 65536;
  for (int k = 0; k < 160; k++) {
    EXPT[k] = (uint16_t)(e >> 8);
    e = ((e >> 2) * 63520) >> 14;
  }
  // a ring on the pool: a crest in front, then a trough and smaller crests behind, dying away
  for (int i = 0; i < 256; i++) {
    const int u = i - 64;  // 16ths of an LED
    int v;
    if (u < 0) {
      const int k = (u * u * 2) / 49;
      v = k < 160 ? EXPT[k] : 0;
    } else {
      const int ph = (u * 1024) / 60;
      const int c = SIN[(ph + 256) & 1023];
      const int k = (u * 32) / 80;
      v = (c * (k < 160 ? EXPT[k] : 0)) >> 14;
    }
    WAV[i] = (int16_t)v;
  }
  for (int x = 0; x < W; x++) DXF[x] = (((x - 32) * (x - 32)) << 16) / (54 * 54);
  for (int y = 0; y < H; y++) DYF[y] = (((y - 120) * (y - 120)) << 16) / (26 * 26);
  for (int n = 0, ph = 0; n <= 256; n++) {
    while (ph < 256 && (SIN[ph] >> 6) < n) ph++;
    ASN[n] = (uint16_t)ph;
  }
  for (int i = 0; i < 1407; i++) SQT[i] = (uint16_t)isqrt((i << 6) + 32);
  for (int dy = 0; dy < 41; dy++) {
    for (int dx = 0; dx < 64; dx++) DT2[dy * 64 + dx] = (uint16_t)isqrt(dx * dx * 256 + dy * dy * 7921);
  }
  for (int i = 0; i < 256; i++) {
    ramp(MILK, 6, i);
    MR[i] = (uint8_t)CR;
    MG[i] = (uint8_t)CG;
    MB[i] = (uint8_t)CB;
    ramp(GEL, 7, i);
    GR[i] = (uint8_t)CR;
    GG[i] = (uint8_t)CG;
    GB[i] = (uint8_t)CB;
  }
}

// a ring on the pool: a deeper pool runs it faster and higher, a thin liquid lets it ring on
static void addRipple(int xq, int yq, int amp, int spd, int life, int t0) {
  const int k = st.rpn;
  st.rpn = (st.rpn + 1) % NR;
  RPX[k] = xq;
  RPY[k] = yq;
  RPA[k] = (amp * (150 + ((DP * 212) >> 8))) >> 8;
  RPC[k] = (spd * (140 + ((DP * 232) >> 8))) >> 8;
  RPL[k] = (life * (150 + ((FLU * 212) >> 8))) >> 8;
  RPT[k] = t0;
}

static void addDroplet(int x, int y, int z, int vx, int vy, int vz, int r, int t0) {
  const int k = st.dpn;
  st.dpn = (st.dpn + 1) % ND;
  DPT[k] = t0;
  DPX[k] = x;
  DPY[k] = y;
  DPZ[k] = z;
  DVX[k] = vx;
  DVY[k] = vy;
  DVZ[k] = vz;
  DPR[k] = r;
  DON[k] = 1;
}

// the arch of a crown's rim or a column's tip over its life, u in Q8 of the life, Q14
static int arch(int u) {
  if (u <= 0 || u >= 256) return 0;
  const int s = (isqrt(u << 8) + u) >> 1;
  return SIN[s * 2];
}

void setup() {
  // Bhaskara's rational sine in integers, so the table matches the browser's bit for bit
  for (int i = 0; i < 512; i++) {
    const int64_t v = (int64_t)i * (512 - i);
    const int q = (int)((v * 262144) / (1310720 - 4 * v));
    SIN[i] = (int16_t)q;
    SIN[i + 512] = (int16_t)(-q);
  }
  if (!AP) AP = (uint8_t*)PFMem::alloc((size_t)W * H);
  if (!SP) SP = (uint8_t*)PFMem::alloc((size_t)W * H);
  if (!BG) BG = (uint8_t*)PFMem::alloc((size_t)W * H * 3);
  if (!AP || !SP || !BG) return;
  st = State();
  for (int k = 0; k < NR; k++) RPA[k] = 0;
  for (int k = 0; k < ND; k++) DON[k] = 0;
  rs = esp_random() | 1u;
  for (int i = 0; i < 8; i++) rnd();
  buildTables();
  st.tms = 0;
  st.evFl = 128;
  st.dropOn = 1;
  st.dropA = 1500 + (int)(rnd() % 300u);
  st.dropX = 0;
  st.dropTf = 940;
  st.dropT0 = 1650 - 940;
  st.nextRel = 1 << 30;
  st.built = 1;
}

// the crown, fingers and column this frame, from the splash's own time
static void crownGeom(int t) {
  const int a = st.evA;
  CRM = (a * (597 + ((E * 855) >> 8))) >> 8;
  CRM = (CRM * (300 - ((DP * 130) >> 8))) >> 8;
  if (CRM > 28 * 256) CRM = 28 * 256;
  CZM = (CRM * (120 + ((E * 380) >> 8))) >> 8;
  CZM = (CZM * (190 + ((DP * 140) >> 8))) >> 8;
  if (CZM > 60 * 256) CZM = 60 * 256;
  CTC = ((900 + ((E * 700) >> 8)) * (360 - ((FLU * 160) >> 8))) >> 8;
  CTC = (CTC * st.evK) >> 8;
  int ef = ((E - 30) * 256) / 110;
  ef = ef < 0 ? 0 : ef > 256 ? 256 : ef;
  CRG = (26 * ef) >> 8;
  CLF = (((CZM * ef) >> 8) * 115) >> 8;
  CLF = (CLF * (200 + ((FLU * 110) >> 8))) >> 8;
  const int tau = sub32(t, st.evT0);
  CU = (tau * 256) / CTC;
  const int u = CU < 0 ? 0 : CU > 256 ? 256 : CU;
  CZR = (CZM * arch(u)) >> 14;
  const int sg = isqrt(u << 8);
  const int r1 = (a * 282) >> 8;
  const int ropen = r1 + (((CRM - r1) * sg) >> 8);
  int cf = ((u - 110) * 256) / 146;
  cf = cf < 0 ? 0 : cf > 256 ? 256 : cf;
  const int cfq = (cf * cf) >> 8;
  CRR = ropen - ((((ropen * cfq) >> 8) * 77) >> 8);
  const int b1 = (a * 269) >> 8;
  CRB = b1 + (((((CRM * 140) >> 8) - b1) * sg) >> 8);
  JTL = ((1100 + ((DP * 500) >> 8)) * (340 - ((FLU * 120) >> 8))) >> 8;
  JTL = (JTL * st.evK) >> 8;
  JT0 = CTC >> 1;
  const int f = 64 + ((((DP * 2355) >> 8) * (102 + ((E * 154) >> 8))) >> 8);
  JZM = (((a * f) >> 8) * st.evJ) >> 8;
  if (JZM > 56 * 256) JZM = 56 * 256;
  JR0 = (a * (118 + ((DP * 38) >> 8))) >> 8;
}

static int fingerGrow(int i, int u) {
  const int g = ((u - 24 - (FJ[i] >> 3)) * 256) / 80;
  return g < 0 ? 0 : g > 256 ? 256 : g;
}

// where finger i's tip is, in globals
static int TPX = 0, TPY = 0, TPZ = 0, TPL = 0, TPS = 0, TPC = 0;
static void fingerTip(int i) {
  const int nF = st.evNF;
  const int ph = (st.evRot + ((i * 1024) / nF) + FP[i]) & 1023;
  TPS = SIN[ph];
  TPC = SIN[(ph + 256) & 1023];
  const int g = fingerGrow(i, CU);
  int len = (((CLF * FL[i]) >> 8) * g) >> 8;
  const int ud = 100 + (FJ[i] >> 1);
  if (E >= 100 && CU >= ud) len = len >> 2;
  TPL = len;
  const int rr = CRR + ((len * 115) >> 8);
  TPX = st.evX + ((rr * TPS) >> 14);
  TPY = (rr * TPC) >> 14;
  TPZ = CZR + ((len * 230) >> 8);
}

static void bgRows(int y0);

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &heightK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &poolK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &gelK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &lampK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!st.built || !AP || !SP || !BG) return;
  const int us = (int)(dt * 1000000.0f + 0.5f);
  st.tr += us;
  int ms = st.tr / 1000;
  if (ms > 250) ms = 250;
  st.tr -= (st.tr / 1000) * 1000;
  st.tms = add32(st.tms, ms);
  const int t = st.tms;

  E = 128 + PFMath::ifloor(heightK * 127.0f);
  E = E < 1 ? 1 : E > 255 ? 255 : E;
  DP = PFMath::ifloor(poolK * 64.0f);
  FLU = st.evFl;
  GI = gelK < 0.0f ? 256 + PFMath::ifloor(gelK * 192.0f) : 256 + PFMath::ifloor(gelK * 144.0f);
  GOFF = PFMath::ifloor(gelK * 80.0f);
  // a film of milk covers a strip of the table, a deep pool the lower third of the picture
  PY = 104 - ((DP * 26) >> 8);
  FILM = ((((((256 - DP) * (256 - DP)) >> 8) * (256 - DP)) >> 8) * 200) >> 8;
  CAS = FLU > 128 ? 256 - (((FLU - 128) * 165) >> 7) : 256;
  for (int y = PY; y < H; y++) {
    YM[y] = PY - (((y - PY) * 282) >> 8);
    FRS[y] = 236 - (((y - PY) * 86) / (H - 1 - PY));
  }
  const int la = PFMath::ifloor(lampK * 128.0f);
  const int ci = la <= 0 ? 156 + ((la * 156) >> 7) : 156 + ((la * 355) >> 7);
  const int ai = ci & 1023;
  LX = -(((SIN[ai] >> 6) * 222) >> 8);
  LY = ((SIN[(ai + 256) & 1023] >> 6) * 222) >> 8;
  LZ = 128;
  int bt = ((ci - 280) * 256) / 200;
  bt = bt < 0 ? 0 : bt > 256 ? 256 : bt;
  BL = (bt * bt * (768 - 2 * bt)) >> 16;
  int ft = ((120 - ci) * 256) / 120;
  ft = ft < 0 ? 0 : ft > 256 ? 256 : ft;
  FGW = (ft * ft * (768 - 2 * ft)) >> 16;

  // the drop is let go, falls and lands
  if (!st.dropOn && sub32(t, st.nextRel) >= 0) {
    st.dropOn = 1;
    st.dropT0 = st.nextRel;
    st.dropA = 1300 + (int)(rnd() % 600u);
    st.dropX = ((int)(rnd() % 17u) - 8) * 256;
    st.dropTf = 1150 - ((E * 420) >> 8);
  }
  if (st.dropOn && sub32(sub32(t, st.dropT0), st.dropTf) >= 0) {
    st.dropOn = 0;
    st.evOn = 1;
    st.evT0 = add32(st.dropT0, st.dropTf);
    st.evA = st.dropA;
    st.evX = CXQ + st.dropX;
    st.evRot = (int)(rnd() & 1023u);
    st.evK = 222 + (int)(rnd() % 69u);
    st.evJ = 205 + (int)(rnd() % 100u);
    st.evFl = 40 + (int)(rnd() % 176u);
    if (st.evN == 0) {  // the first splash is plain milk
      st.evK = 256;
      st.evJ = 256;
      st.evFl = 128;
    }
    st.evN++;
    FLU = st.evFl;
    st.evNF = 7 + ((FLU * 18) >> 8);
    for (int i = 0; i < NFM; i++) {
      FJ[i] = (int)(rnd() & 255u);
      FL[i] = 150 + (int)(rnd() % 106u);
      FP[i] = (int)(rnd() % 41u) - 20;
    }
    st.evMask = 0;
    st.evF1 = 0;
    st.evF2 = 0;
    st.evPin = 0;
    st.nextRel = add32(st.evT0, 1200 + (int)(rnd() % 900u));
    addRipple(st.evX, YCQ, 230, 4600, 2600, st.evT0);
  }

  if (st.evOn) {
    crownGeom(t);
    const int tau = sub32(t, st.evT0);
    if (!st.evF1 && CU >= 128) {
      st.evF1 = 1;
      addRipple(st.evX, YCQ, 170, 3800, 2400, add32(st.evT0, CTC >> 1));
    }
    if (!st.evF2 && tau >= JT0 + JTL) {
      st.evF2 = 1;
      addRipple(st.evX, YCQ, 120, 3000, 2000, add32(st.evT0, JT0 + JTL));
    }
    // fingers let go of their beads
    if (E >= 100 && CU < 256) {
      for (int i = 0; i < st.evNF; i++) {
        if ((st.evMask >> i) & 1) continue;
        const int ud = 100 + (FJ[i] >> 1);
        if (CU >= ud) {
          st.evMask |= 1 << i;
          fingerTip(i);
          const int vr = 7680 + (int)(rnd() % 10240u);
          const int vzz = 8960 + E * 40 + (int)(rnd() % 5120u);
          addDroplet(TPX, TPY, TPZ, (vr * TPS) >> 14, (vr * TPC) >> 14, vzz, 230 + ((255 - FLU) >> 2), t);
        }
      }
    }
    // the column sheds a drop from its tip
    const int tj = tau - JT0;
    if (!st.evPin && DP > 90 && E > 60 && tj >= ((JTL * 108) >> 8)) {
      st.evPin = 1;
      const int uj = (tj * 256) / JTL;
      const int zt = (JZM * arch(uj)) >> 14;
      addDroplet(st.evX, 0, zt, 0, 0, 15360, (JR0 * 230) >> 8, t);
    }
    if ((tau - JT0 - JTL) > 0 && CU >= 256) st.evOn = 0;
  }

  // droplets fly and land
  for (int k = 0; k < ND; k++) {
    if (!DON[k]) continue;
    const int age = sub32(t, DPT[k]);
    const int z = DPZ[k] + ((DVZ[k] * age) / 1000) - ((GRAV * ((age * age) / 1000)) / 2000);
    if (z <= 0 && age > 0) {
      DON[k] = 0;
      const int x = DPX[k] + ((DVX[k] * age) / 1000);
      const int y = DPY[k] + ((DVY[k] * age) / 1000);
      addRipple(x, YCQ + ((QV * y) >> 8), 50 + (DPR[k] >> 2), 3200, 1500, t);
    }
  }

  // the backdrop's gels drift and the lamp's glow rises as it swings behind
  const uint32_t ph = ((uint32_t)t * 5u) >> 2;
  const int bx0 = 4 + ((nz1(ph >> 1, 93) * 28) >> 8);
  const int bx1 = 60 - ((nz1(ph >> 1, 94) * 28) >> 8);
  const int by0 = 30 + ((nz1(ph >> 1, 95) * 50) >> 8);
  const int by1 = 36 + ((nz1(ph >> 1, 96) * 50) >> 8);
  // the two gels turn round the wheel, one in 88 seconds and one in 132, so no two minutes of it look alike
  const int ga = (int)((((uint32_t)t * 48806u) >> 24) + (uint32_t)GOFF) & 255;
  const int gb = (int)((((uint32_t)t * 32537u) >> 24) + 128u + (uint32_t)GOFF) & 255;
  BCR[0] = (((GR[ga] * 165) >> 8) * GI) >> 8;
  BCG[0] = (((GG[ga] * 165) >> 8) * GI) >> 8;
  BCB[0] = (((GB[ga] * 165) >> 8) * GI) >> 8;
  BCR[1] = (((GR[gb] * 145) >> 8) * GI) >> 8;
  BCG[1] = (((GG[gb] * 145) >> 8) * GI) >> 8;
  BCB[1] = (((GB[gb] * 145) >> 8) * GI) >> 8;
  BCR[2] = (BL * 190) >> 8;
  BCG[2] = (BL * 150) >> 8;
  BCB[2] = (BL * 120) >> 8;
  const int r2a = 46 * 46, r2b = 50 * 50;
  for (int x = 0; x < W; x++) {
    DXB[x] = (((x - bx0) * (x - bx0)) << 16) / r2a;
    DXB[64 + x] = (((x - bx1) * (x - bx1)) << 16) / r2b;
    DXB[128 + x] = (((x - 32) * (x - 32)) << 16) / (34 * 34);
  }
  for (int y = 0; y < H; y++) {
    DYB[y] = (((y - by0) * (y - by0)) << 16) / r2a;
    DYB[128 + y] = (((y - by1) * (y - by1)) << 16) / r2b;
    DYB[256 + y] = (((y - 78) * (y - 78)) << 16) / (46 * 46);
    const int f = y < YH ? (y * 256) / YH : 256;
    const int f2 = (f * f) >> 8;
    ROWR[y] = 4 + (((26 + (BCR[0] >> 2)) * f2) >> 8);
    ROWG[y] = 5 + (((32 + (BCG[0] >> 2)) * f2) >> 8);
    ROWB[y] = 10 + (((50 + (BCB[0] >> 2)) * f2) >> 8);
  }
  // the backdrop drifts slowly, so a sixteenth of its rows is made each frame, all of them on the first
  if (!st.bgOn) {
    for (int k = 0; k < 8; k++) bgRows(k * 16);
    st.bgOn = 1;
  } else {
    bgRows((st.bgN & 7) * 16);
  }
  st.bgN = add32(st.bgN, 1);
}

// one pixel of milk laid over what is there
static void putPx(int i, int s, int a) {
  if (a <= 0) return;
  if (a > 255) a = 255;
  const int a0 = AP[i];
  if (a0 == 0) {
    SP[i] = (uint8_t)s;
    AP[i] = (uint8_t)a;
  } else {
    SP[i] = (uint8_t)(SP[i] + (((s - SP[i]) * a) >> 8));
    AP[i] = (uint8_t)(a0 + (((255 - a0) * a) >> 8));
  }
}

// milk at x, and at a height in Q8 rows, shared between two rows
static void put(int x, int yq, int s, int a) {
  if (x < 0 || x > 63) return;
  const int y = yq >> 8;
  const int fy = yq & 255;
  if (y >= 0 && y < H) putPx(y * 64 + x, s, (a * (256 - fy)) >> 8);
  if (y + 1 >= 0 && y + 1 < H) putPx((y + 1) * 64 + x, s, (a * fy) >> 8);
}

static int shade(int ndl, int cosq, int amb, int kt) {
  int d = ndl + 80;
  d = d < 0 ? 0 : (d * 195) >> 8;
  if (d > 256) d = 256;
  const int tr = ndl < 0 ? ((-ndl) * kt) >> 8 : 0;
  const int s = amb + ((d * 215) >> 8) + tr + ((((BL * RIMT[cosq]) >> 8) * 205) >> 8);
  return s > 255 ? 255 : s;
}

// one half of a thin surface of revolution about the vertical through cxq:
// back = 1 the far side seen from inside, 0 the near side seen from outside
static void ringHalf(int cxq, int n, const int32_t* zs, const int32_t* hs, const int32_t* al, int back, int flip, int amb, int kt, int asc, int rg) {
  const int ztop = zs[n - 1];
  for (int j = 0; j < n; j++) {
    const int rho = hs[j];
    if (rho < 64) continue;
    const int alpha = (al[j] * asc) >> 8;
    if (alpha <= 0) continue;
    const int j0 = j > 0 ? j - 1 : 0, j1 = j < n - 1 ? j + 1 : n - 1;
    const int dz = zs[j1] - zs[j0];
    int m = dz > 0 ? ((hs[j1] - hs[j0]) * 256) / dz : 0;
    m = m < -511 ? -511 : m > 511 ? 511 : m;
    const int c1 = C1T[m < 0 ? -m : m];
    const int nzq = (-m * c1) >> 8;
    const int a1 = (c1 * LX) >> 8;
    const int b1 = (c1 * LY) >> 8;
    const int c2 = (nzq * LZ) >> 8;
    const int invr = 16777216 / rho;
    const int ycq = flip ? YCQ + zs[j] : YCQ - zs[j];
    const int qr = (QV * rho) >> 8;
    int ra = 0;
    if (rg != 0 && ztop > 0) {
      const int zn = (zs[j] * 256) / ztop;
      ra = (rg * ((zn * zn) >> 8)) >> 8;
    }
    int x0 = (cxq - rho - 128) >> 8, x1 = (cxq + rho + 128) >> 8;
    if (x0 < 0) x0 = 0;
    if (x1 > 63) x1 = 63;
    for (int x = x0; x <= x1; x++) {
      const int dxq = x * 256 + 128 - cxq;
      const int adx = dxq < 0 ? -dxq : dxq;
      if (adx >= rho + 128) continue;
      const int ea = adx <= rho - 128 ? 256 : rho + 128 - adx;
      const int nx = adx >= rho ? 256 : (adx * invr) >> 16;
      const int nxs = dxq < 0 ? -nx : nx;
      const int cq = COSN[nx];
      const int yoff = (qr * cq) >> 8;
      int s, y;
      if (!back) {
        s = shade((((nxs * a1 + cq * b1) >> 8) + c2), cq, amb, kt);
        y = ycq + yoff;
      } else {
        s = shade((((-nxs * a1 + cq * b1) >> 8) - c2), cq, amb, kt);
        y = ycq - yoff;
      }
      if (ra != 0) {
        // the wall is fluted, a ridge under each finger
        const int an = ASN[nx];
        const int ph = back ? (nxs < 0 ? 512 + an : 512 - an) : (nxs < 0 ? -an : an);
        const int rx = ((ph - st.evRot) * st.evNF) & 1023;
        s += (SIN[(rx + 256) & 1023] * ra) >> 14;
        s = s < 0 ? 0 : s > 255 ? 255 : s;
      }
      if (flip) s = (s * 205) >> 8;
      put(x, y, s, (alpha * ea) >> 8);
    }
  }
}

// a shaded ball at xq, yq (Q8 LEDs) of radius rq and a vertical stretch of ratio (256 is round)
static void sphere(int xq, int yq, int rq, int ratio, int a0, int flip) {
  if (rq < 64) return;
  const int ry = (rq * ratio) >> 8;
  const int rm = rq > ry ? rq : ry;
  int x0 = (xq - rq - 128) >> 8, x1 = (xq + rq + 128) >> 8;
  int y0 = (yq - ry - 128) >> 8, y1 = (yq + ry + 128) >> 8;
  if (x0 < 0) x0 = 0;
  if (x1 > 63) x1 = 63;
  if (y0 < 0) y0 = 0;
  if (y1 > H - 1) y1 = H - 1;
  const int invx = 16777216 / rq;
  const int invy = 16777216 / ry;
  for (int py = y0; py <= y1; py++) {
    const int nyn = ((py * 256 + 128 - yq) * invy) >> 16;
    for (int px = x0; px <= x1; px++) {
      const int nxn = ((px * 256 + 128 - xq) * invx) >> 16;
      const int r2 = nxn * nxn + nyn * nyn;
      if (r2 >= 90000) continue;
      const int dist = SQT[r2 >> 6];
      int ea = (((256 - dist) * rm) >> 8) + 128;
      if (ea <= 0) continue;
      if (ea > 256) ea = 256;
      const int cx = nxn > 256 ? 256 : nxn < -256 ? -256 : nxn;
      const int cz = nyn > 256 ? -256 : nyn < -256 ? 256 : -nyn;
      const int cy = COSN[dist > 256 ? 256 : dist];
      const int ndl = (cx * LX + cy * LY + cz * LZ) >> 8;
      int s = shade(ndl, cy, 46, 100);
      if (ndl > 215) s += (ndl - 215) * 3;
      if (s > 255) s = 255;
      if (flip) s = (s * 205) >> 8;
      putPx(py * 64 + px, s, (a0 * ea) >> 8);
    }
  }
}

static void bgAt(int x, int y) {
  if (y < 0) y = 0;
  if (y > H - 1) y = H - 1;
  int r = ROWR[y], g = ROWG[y], b = ROWB[y];
  for (int k = 0; k < 3; k++) {
    const int tq = (DXB[k * 64 + x] + DYB[k * 128 + y]) >> 8;
    if (tq < 256) {
      const int w = BLOBT[tq];
      r += (BCR[k] * w) >> 8;
      g += (BCG[k] * w) >> 8;
      b += (BCB[k] * w) >> 8;
    }
  }
  CR = r > 255 ? 255 : r;
  CG = g > 255 ? 255 : g;
  CB = b > 255 ? 255 : b;
}

static void bgRows(int y0) {
  for (int y = y0; y < y0 + 16; y++) {
    for (int x = 0; x < W; x++) {
      bgAt(x, y);
      const int i = (y * W + x) * 3;
      BG[i] = (uint8_t)CR;
      BG[i + 1] = (uint8_t)CG;
      BG[i + 2] = (uint8_t)CB;
    }
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!st.built || !AP || !SP || !BG) {
    PFCanvas::present();
    return;
  }
  const int t = st.tms;
  for (int i = 0; i < W * H; i++) {
    AP[i] = 0;
    SP[i] = 0;
  }

  // the splash
  int nc = 0, nj = 0;
  int jzt = 0;
  if (st.evOn) {
    const int zr = CZR;
    if (zr >= 160) {
      const int kk = zr >> 8;
      for (int j = 0; j <= kk; j++) {
        const int z = j << 8;
        const int tt = (z << 8) / zr;
        const int tp = (tt * isqrt(tt << 8)) >> 8;
        RZ[nc] = z;
        RH[nc] = CRB + (((CRR - CRB) * tp) >> 8);
        const int ra = 244 - ((tt * 70) >> 8);
        RA[nc] = ra > 150 ? ra : 150;
        nc++;
      }
      if (zr - (kk << 8) > 40) {
        RZ[nc] = zr;
        RH[nc] = CRR;
        RA[nc] = 255;
        nc++;
      }
    }
    const int tj = sub32(sub32(t, st.evT0), JT0);
    if (tj > 0 && tj < JTL) {
      const int uj = (tj * 256) / JTL;
      jzt = (JZM * arch(uj)) >> 14;
      const int rb = (JR0 * 250) >> 8;
      const int top = jzt - rb;
      const int rn = (JR0 * 100) >> 8;
      if (top > 0) {
        const int kk = top >> 8;
        for (int j = 0; j <= kk && nj < NRG - 2; j++) {
          const int z = j << 8;
          const int tt = (z << 8) / top;
          int bq = z < 1536 ? ((1536 - z) * 256) / 1536 : 0;
          bq = (bq * bq) >> 8;
          JZ[nj] = z;
          JH[nj] = JR0 + (((rn - JR0) * ((tt * tt) >> 8)) >> 8) + ((((JR0 * bq) >> 8) * 700) >> 8);
          JA[nj] = 250;
          nj++;
        }
      }
    }
  }
  const int cx0 = st.evX;
  // reflections first, dim and upside down
  if (nc > 0) ringHalf(cx0, nc, RZ, RH, RA, 0, 1, 62, 150, (100 * CAS) >> 8, 0);
  if (nj > 0) ringHalf(cx0, nj, JZ, JH, JA, 0, 1, 52, 120, 100, 0);
  if (st.dropOn) {
    const int age = sub32(t, st.dropT0);
    const int w = (age * 256) / st.dropTf;
    const int wq = w > 256 ? 256 : w < 0 ? 0 : w;
    const int z0 = YCQ + 12 * 256;
    const int zi = st.dropA;
    const int z = z0 - (((z0 - zi) * ((wq * wq) >> 8)) >> 8);
    const int osc = 256 + ((SIN[(age * 3) & 1023] * 30) >> 14);
    sphere(st.dropX + CXQ, YCQ + z, st.dropA, osc, 100, 1);
  }
  for (int k = 0; k < ND; k++) {
    if (!DON[k]) continue;
    const int age = sub32(t, DPT[k]);
    const int z = DPZ[k] + ((DVZ[k] * age) / 1000) - ((GRAV * ((age * age) / 1000)) / 2000);
    if (z <= 0 || z > 30 * 256) continue;
    const int x = DPX[k] + ((DVX[k] * age) / 1000);
    const int y = DPY[k] + ((DVY[k] * age) / 1000);
    sphere(x, YCQ + z + ((QV * y) >> 8), DPR[k], 256, 100, 1);
  }
  if (st.evOn) {
    if (nc > 0) ringHalf(cx0, nc, RZ, RH, RA, 1, 0, 84, 170, CAS, CRG);
    if (nj > 0) {
      ringHalf(cx0, nj, JZ, JH, JA, 1, 0, 52, 120, 256, 0);
      ringHalf(cx0, nj, JZ, JH, JA, 0, 0, 52, 120, 256, 0);
      sphere(cx0, YCQ - jzt + ((JR0 * 250) >> 8), (JR0 * 250) >> 8, 256, 250, 0);
    } else if (st.evOn && sub32(sub32(t, st.evT0), JT0) > 0 && sub32(sub32(t, st.evT0), JT0) < JTL && jzt > 0) {
      sphere(cx0, YCQ - (jzt >> 1), jzt >> 1, 256, 250, 0);
    }
    if (nc > 0) ringHalf(cx0, nc, RZ, RH, RA, 0, 0, 62, 150, CAS, CRG);
    // the rim, a lip of beads, and the fingers
    if (nc > 0 && CZR >= 160) {
      int nr = CRR >> 6;
      nr = nr < 16 ? 16 : nr > 72 ? 72 : nr;
      for (int pass = 0; pass < 2; pass++) {
        for (int k = 0; k < nr; k++) {
          const int ph = (k * 1024) / nr;
          const int yy = (CRR * SIN[(ph + 256) & 1023]) >> 14;
          if ((yy < 0) != (pass == 0)) continue;
          const int xx = (CRR * SIN[ph]) >> 14;
          sphere(cx0 + xx, YCQ - CZR + ((QV * yy) >> 8), 190, 256, 255, 0);
        }
      }
      for (int pass = 0; pass < 2; pass++) {
        for (int i = 0; i < st.evNF; i++) {
          fingerTip(i);
          if ((TPY < 0) != (pass == 0)) continue;
          if (TPL < 200) continue;
          const bool detached = E >= 100 && CU >= 100 + (FJ[i] >> 1);
          const int steps = (TPL >> 8) + 1;
          for (int q = 1; q <= steps; q++) {
            const int f = (q * 256) / steps;
            const int rr = CRR + ((((TPL * 115) >> 8) * f) >> 8);
            const int px = cx0 + ((rr * TPS) >> 14);
            const int py = (rr * TPC) >> 14;
            const int pz = CZR + ((((TPL * 230) >> 8) * f) >> 8);
            sphere(px, YCQ - pz + ((QV * py) >> 8), 150 - ((f * 40) >> 8), 256, 255, 0);
          }
          if (!detached) {
            const int rb = 150 + ((255 - FLU) >> 1) + ((TPL * 30) >> 12);
            sphere(TPX, YCQ - TPZ + ((QV * TPY) >> 8), rb, 256, 255, 0);
          }
        }
      }
    }
  }
  // the falling drop and the droplets over it
  if (st.dropOn) {
    const int age = sub32(t, st.dropT0);
    const int w = (age * 256) / st.dropTf;
    const int wq = w > 256 ? 256 : w < 0 ? 0 : w;
    const int z0 = YCQ + 12 * 256;
    const int zi = st.dropA;
    const int z = z0 - (((z0 - zi) * ((wq * wq) >> 8)) >> 8);
    const int osc = 256 + ((SIN[(age * 3) & 1023] * 30) >> 14);
    sphere(st.dropX + CXQ, YCQ - z, st.dropA, osc, 255, 0);
  }
  for (int k = 0; k < ND; k++) {
    if (!DON[k]) continue;
    const int age = sub32(t, DPT[k]);
    const int z = DPZ[k] + ((DVZ[k] * age) / 1000) - ((GRAV * ((age * age) / 1000)) / 2000);
    if (z <= 0) continue;
    const int x = DPX[k] + ((DVX[k] * age) / 1000);
    const int y = DPY[k] + ((DVY[k] * age) / 1000);
    sphere(x, YCQ - z + ((QV * y) >> 8), DPR[k], 256, 255, 0);
  }

  // the ripples alive in this frame
  int na = 0;
  for (int k = 0; k < NR; k++) {
    const int age = sub32(t, RPT[k]);
    if (RPA[k] <= 0 || age < 0 || age >= RPL[k]) continue;
    const int rem = 256 - ((age * 256) / RPL[k]);
    const int am = (RPA[k] * ((rem * rem) >> 8)) >> 8;
    if (am < 4) continue;
    AKX[na] = RPX[k] >> 8;
    AKY[na] = RPY[k] >> 8;
    ARK[na] = (RPC[k] * age) / 16000;
    AAM[na] = am;
    na++;
  }

  for (int y = 0; y < H; y++) {
    const bool pool = y >= PY;
    const int fw = (y - PY) * 40;
    const int film = (FILM * (fw > 256 ? 256 : fw)) >> 8;  // the film thins out towards the far edge
    if (pool) {
      for (int x = 0; x < W; x++) HR[x] = 0;
      for (int k = 0; k < na; k++) {
        int dy = y - AKY[k];
        dy = dy < 0 ? -dy : dy;
        if (dy > 40) continue;
        // only the columns the ring's band reaches, a sixteen-LED stretch either side of the middle
        const int dyv = dy * 89;
        const int hi = ARK[k] + 191;
        if (hi <= dyv) continue;
        const int lo = ARK[k] - 64;
        int dxl = lo > dyv ? (isqrt(lo * lo - dyv * dyv) >> 4) - 1 : 0;
        if (dxl < 0) dxl = 0;
        const int dxh = (isqrt(hi * hi - dyv * dyv) >> 4) + 1;
        const int am = AAM[k];
        for (int s = 0; s < 2; s++) {
          int xa = s ? AKX[k] + dxl : AKX[k] - dxh;
          int xb = s ? AKX[k] + dxh : AKX[k] - dxl;
          if (xa < 0) xa = 0;
          if (xb > 63) xb = 63;
          for (int x = xa; x <= xb; x++) {
            int dx = x - AKX[k];
            dx = dx < 0 ? -dx : dx;
            const int i = DT2[dy * 64 + dx] - ARK[k] + 64;
            if (i >= 0 && i < 256) HR[x] += (WAV[i] * am) >> 8;
          }
        }
      }
    }
    for (int x = 0; x < W; x++) {
      int r, g, b;
      if (!pool) {
        const int bi = (y * W + x) * 3;
        r = BG[bi];
        g = BG[bi + 1];
        b = BG[bi + 2];
      } else {
        const int h = HR[x];
        int by = YM[y] + ((h * 8) >> 8);
        by = by < 0 ? 0 : by > H - 1 ? H - 1 : by;
        const int bi = (by * W + x) * 3;
        const int fr = FRS[y];
        const int gain = 256 + h;
        r = (((BG[bi] * fr) >> 8) * gain >> 8) + (((256 - fr) * 14) >> 8);
        g = (((BG[bi + 1] * fr) >> 8) * gain >> 8) + (((256 - fr) * 16) >> 8);
        b = (((BG[bi + 2] * fr) >> 8) * gain >> 8) + (((256 - fr) * 24) >> 8);
        const int sl = x > 0 ? h - HR[x - 1] : 0;
        const int hl = (sl * -LX) >> 8;
        if (hl > 0) {
          r += hl;
          g += hl;
          b += hl;
        }
        r += (film * 110) >> 8;
        g += (film * 108) >> 8;
        b += (film * 122) >> 8;
        if (FGW > 0) {
          const int tq = (DXF[x] + DYF[y]) >> 8;
          if (tq < 256) {
            const int gw = (FGW * BLOBT[tq]) >> 8;
            r += (gw * 240) >> 8;
            g += (gw * 226) >> 8;
            b += (gw * 202) >> 8;
          }
        }
      }
      const int i = y * 64 + x;
      const int a = AP[i];
      if (a > 0) {
        const int s = SP[i];
        r += (((MR[s] - r) * a) >> 8);
        g += (((MG[s] - g) * a) >> 8);
        b += (((MB[s] - b) * a) >> 8);
      }
      PFCanvas::setPixel(x, y, (uint8_t)(r < 0 ? 0 : r > 255 ? 255 : r), (uint8_t)(g < 0 ? 0 : g > 255 ? 255 : g), (uint8_t)(b < 0 ? 0 : b > 255 ? 255 : b));
    }
  }
  PFCanvas::present();
}
}  // namespace MilkDropCoronet
