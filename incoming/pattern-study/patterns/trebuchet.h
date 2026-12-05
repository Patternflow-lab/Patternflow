// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Trebuchet
// Author:  patternflow-lab
// Lineage: the counterweight trebuchet as a double pendulum with a hinged weight (Lagrangian arm and sling, a standard textbook model, no named author); the pin release, the ground drag, the dust, craters and the drawing original, pattern round 352
// Twin:    incoming/pattern-study/patterns/trebuchet.js (the JavaScript is the source of truth)
//
// The device's copy of Trebuchet, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. The model is a double pendulum (the arm and the sling) with a hinged
// box and a stone in the air, single precision, 250 steps a second. A step is a
// few dozen float operations and three or four sines and cosines, read from a
// 1024 step table with a lerp between steps. The table is built with integers
// (Bhaskara's rational formula), so no libm runs in a frame except one sqrtf for
// a landing and one for each puff of drag dust, and the float expressions are
// written in the order the JavaScript rounds them in. The picture is built in a
// 24 KB frame from PFMem and copied out through setPixel: the sky is a colour
// table read by row and mixed by two slow clocks, the ridges and hills are
// column tables, every rod and rope is a soft line walked one LED at a time with
// the weights of its rows read from a table, the comet is 7 by 7 stamps and 9 by
// 9 halos, the stone's bloom is two additive discs and the dust is at most 32
// grains. A frame is about 0.03 ms on a PC at the opening and 0.04 at the
// dearest, which the study scales to about 3.5 and 5 ms on the board. The first
// frame also runs three throws at once, about 0.2 ms, so that it opens with ghost
// arcs and craters. Nothing is allocated after setup(), and the statics come to
// about 13 KB. The clocks are 32-bit integers that wrap by themselves.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace Trebuchet {
const char* NAME = "Trebuchet";
const char* const KNOB_LABELS[4] = {"Pin", "Ballast", "Sling", "Breeze"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int STEP_US = 4000;  // 250 model steps a second
constexpr float HS = 0.004f;
constexpr int MAXUS = 100000;

constexpr int PX = 35;  // the axle, pixel column and row
constexpr int PY = 91;
constexpr int GY = 118;  // the ground's lit edge
constexpr float HP = 27.0f;  // axle height above the ground
constexpr float L1 = 22.0f;  // long arm
constexpr float L2 = 10.0f;  // short arm
constexpr float GRAV = 100.0f;
constexpr float KLD = 0.6f;  // stone drag
constexpr float MADD = 32.5f;  // the arm's own weight times its lever
constexpr float IA = 638.0f;  // the arm's moment of inertia
constexpr float BETA0 = 0.43633232f;  // the arm at rest, 25 degrees back from straight down
constexpr float TWO_PI_F = 6.2831855f;
constexpr float K_IDX = 162.97466f;  // table steps a radian
constexpr float INV14 = 1.0f / 16384.0f;
constexpr float INV16 = 1.0f / 65536.0f;
constexpr float INV2PI = 0.15915494f;
constexpr float COS40 = 0.76604444f;
constexpr float MP = 0.12f;  // the empty pouch
constexpr float WSC = 30.0f;  // LED a second at Breeze 1

constexpr int NPATH = 4;
constexpr int PLEN = 160;
constexpr int NTAIL = 88;
constexpr int ND = 32;  // dust grains at most
constexpr int NT = 14;  // grass tufts
constexpr int NS = 12;  // stars
constexpr int SIM_PRE = 3;  // throws run at once before the first frame

// knobs, opening where the Lab opens them
float pinK = 0.0f;
float ballK = 2.0f;
float slingK = 0.0f;
float breezeK = 0.06f;

int16_t SIN[1024];  // Q14, 1024 steps a turn
const int16_t ACOS[65] = {6434, 6370, 6306, 6242, 6178, 6114, 6049, 5985, 5921, 5856, 5791, 5726, 5661, 5596, 5531, 5465, 5399, 5333, 5266, 5199, 5132, 5065, 4997, 4928, 4859, 4790, 4720, 4650, 4579, 4508, 4436, 4363, 4289, 4215, 4140, 4064, 3987, 3909, 3830, 3750, 3669, 3586, 3502, 3416, 3329, 3240, 3149, 3056, 2960, 2862, 2761, 2657, 2549, 2437, 2321, 2199, 2070, 1934, 1788, 1630, 1456, 1259, 1027, 725, 0};  // acos(i / 64) in Q12
const int16_t PINB[17] = {10150, 10500, 10850, 11200, 11550, 11900, 12250, 12600, 12950, 13400, 13850, 14800, 17500, 20500, 23500, 25300, 27500};  // the arm angle that opens the pin for each eighth of Pin, in hundredths of a degree
uint16_t PROF[256];  // a smooth step 256 to 0
int32_t RCP[256];  // 2^24 over a segment's length in Q4
const int SWD[4] = {20, 28, 32, 40};  // the half widths of a soft line, Q4
const int SCF[4] = {247, 229, 210, 191};
uint8_t STW[4 * 4 * 16 * 8];  // the weights of a soft line across the rows it touches: the first row, how many rows, then their weights
uint8_t SKYA[H * 3];  // the sky by row, at two dusks
uint8_t SKYB[H * 3];
uint8_t SKY[H * 3];
uint8_t RDG[W];  // the row the far ridge and the hills start at, by column
uint8_t HIL[W];
uint16_t BOWL[17];  // a crater's bowl, 256 in the middle to 0 at the rim
const int CLA[7] = {50, 130, 190, 200, 170, 140, 80};  // a cloud's rows: dark on top, a lit underside
const int CLR[7] = {40, 44, 52, 70, 150, 238, 255};
const int CLG[7] = {14, 16, 18, 26, 50, 116, 150};
const int CLB[7] = {70, 80, 88, 96, 100, 96, 100};
uint8_t TX[NT];
uint8_t TH[NT];
uint8_t SXT[NS];
uint8_t SYT[NS];
uint16_t SPT[NS];
uint8_t TC[NTAIL * 3];  // the comet: colour and strength by age in 16 ms samples
uint8_t TS[NTAIL];
uint8_t GHA[256];  // how bright a ghost arc is by its age, in 128 ms steps after the comet is gone
uint8_t KL[49];  // the comet's stamps, 7 by 7
uint8_t KM[49];
uint8_t KS[49];
uint8_t KG[81];  // a glow along the comet, 9 by 9

uint8_t* fb = nullptr;  // the frame being built, from PFMem

float gSn = 0.0f, gCs = 1.0f;

bool ready = false;
int acc = 0, smp = 0, sm4 = 0;
// the knobs as floats in their ranges, and what follows from them
float pin = 0.0f, ball = 2.0f, sling = 0.0f, breeze = 0.06f, wBase = 1.8f;
// the machine
int ph = 0;
float beta = BETA0, bd = 0.0f, bdd = 0.0f, gam = 0.0f, gd = 0.0f, phi = 0.0f, pw = 0.0f;
int tsw = 0, tfree = 0;
float rwt = 0.0f, rwT = 1.0f, rwB = 0.0f;
int hold = 300000, loadT = 350000;
// this throw
float rS = 2.6f, jM = 1.0f, jP = 0.0f, gust = 0.0f;
int rwUs = 2800000;
float Ls = 13.0f, invLs = 1.0f / 13.0f, mc = 12.0f, Imom = 1838.0f, Kr = 87.5f, mS = 1.0f, m = 1.0f, betaRel = 2.3f, betaLift = 0.0f, hLift = 10.0f, aK = 0.0f, GKb = 0.0f, Ib = 0.0f, mu = 0.0f, mL = 0.0f, dampB = 0.0f, dampG = 0.0f;
float bw = 8.6f, bh = 7.0f, ell = 5.5f;
// the stone in flight
bool fly = false;
float fx = 0.0f, fy = 0.0f, fvx = 0.0f, fvy = 0.0f;
int ft = 0, flash = 0;
float flx = 0.0f, fly2 = 0.0f;
// sample paths of the last throws
int pc = 0;
int pn[NPATH], ps[NPATH];
int16_t pxq[NPATH * PLEN], pyq[NPATH * PLEN];
// the ground
int32_t terr[W], gr[W];
int healUs = 0, growUs = 0;
// dust
float dx[ND], dy[ND], dvx[ND], dvy[ND];
int32_t dl[ND], dm[ND];
uint8_t dsz[ND];
int dn = 0, dragUs = 0, dragN = 0;
// slow clocks, 32-bit microsecond counters
uint32_t c1 = 0x2f1a9c35u, c2 = 0x7b3e0d12u, c3 = 0x41c8e6a7u, c4 = 0x13579bdfu, c5 = 0x9e3779b9u, c6 = 0x5bd1e995u;
int32_t cph[4];

static inline int clampi(int v, int a, int b) { return v < a ? a : v > b ? b : v; }
static inline uint32_t rnd32() { return esp_random(); }

// everything that moves back to where a new pattern finds it
static void reset() {
  ready = false;
  acc = 0;
  smp = 0;
  sm4 = 0;
  ph = 0;
  beta = BETA0;
  bd = 0.0f;
  bdd = 0.0f;
  gd = 0.0f;
  phi = 0.0f;
  pw = 0.0f;
  tsw = 0;
  tfree = 0;
  fly = false;
  flash = 0;
  ft = 0;
  pc = 0;
  dn = 0;
  dragUs = 0;
  dragN = 0;
  healUs = 0;
  growUs = 0;
  for (int i = 0; i < NPATH; i++) {
    pn[i] = 0;
    ps[i] = 0;
  }
  for (int x = 0; x < W; x++) {
    terr[x] = 0;
    gr[x] = 0;
  }
  for (int i = 0; i < ND; i++) dl[i] = 0;
  for (int i = 0; i < 4; i++) cph[i] = 0;
  c1 = 0x2f1a9c35u;
  c2 = 0x7b3e0d12u;
  c3 = 0x41c8e6a7u;
  c4 = 0x13579bdfu;
  c5 = 0x9e3779b9u;
  c6 = 0x5bd1e995u;
}

void setup() {
  for (int i = 0; i < 512; i++) {
    const int q = i * (512 - i);
    const int v = (int)(((int64_t)262144 * q) / (1310720 - 4 * q));
    SIN[i] = (int16_t)v;
    SIN[i + 512] = (int16_t)(-v);
  }
  for (int i = 0; i < 256; i++) {
    const int u = 256 - i;
    PROF[i] = (uint16_t)((u * u * (768 - 2 * u)) >> 16);
    RCP[i] = i > 0 ? 16777216 / i : 0;
  }
  for (int hi = 0; hi < 4; hi++) {
    const int hw = SWD[hi];
    const int ihw = 65536 / hw;
    for (int ci = 0; ci < 4; ci++) {
      for (int f = 0; f < 16; f++) {
        const int t = ((hi * 4 + ci) * 16 + f) * 8;
        int first = -1, last = -1;
        int wv[8] = {0, 0, 0, 0, 0, 0, 0, 0};
        for (int j = -4; j < 4; j++) {
          int d = j * 16 + 8 - f;
          d = d < 0 ? -d : d;
          const int dp = (d * SCF[ci]) >> 8;
          int w = dp >= hw ? 0 : PROF[(dp * ihw) >> 8];
          w = w > 255 ? 255 : w < 30 ? 0 : w;
          wv[j + 4] = w;
          if (w > 0) {
            if (first < 0) first = j + 4;
            last = j + 4;
          }
        }
        STW[t] = (uint8_t)first;
        STW[t + 1] = (uint8_t)(last - first + 1);
        for (int k = 0; k < last - first + 1 && k < 6; k++) STW[t + 2 + k] = (uint8_t)wv[first + k];
      }
    }
  }
  {
    static const int KY[8] = {0, 30, 58, 80, 94, 104, 112, 118};
    static const int KA[8][3] = {{10, 4, 32}, {20, 8, 50}, {38, 14, 70}, {70, 22, 82}, {150, 44, 82}, {236, 100, 60}, {255, 160, 80}, {255, 184, 100}};
    static const int KB[8][3] = {{6, 6, 36}, {10, 12, 52}, {20, 18, 70}, {42, 26, 84}, {112, 36, 92}, {206, 56, 68}, {246, 108, 84}, {255, 146, 110}};
    for (int y = 0; y < H; y++) {
      int k = 0;
      while (k < 6 && y >= KY[k + 1]) k++;
      const int span = KY[k + 1] - KY[k];
      const int u = y >= KY[7] ? span : y - KY[k];
      for (int c = 0; c < 3; c++) {
        SKYA[y * 3 + c] = (uint8_t)(KA[k][c] + (((KA[k + 1][c] - KA[k][c]) * u) / span));
        SKYB[y * 3 + c] = (uint8_t)(KB[k][c] + (((KB[k + 1][c] - KB[k][c]) * u) / span));
      }
    }
  }
  for (int x = 0; x < W; x++) {
    RDG[x] = (uint8_t)(104 + ((SIN[(x * 14 + 100) & 1023] * 3) >> 14) + ((SIN[(x * 37 + 500) & 1023] * 2) >> 14));
    HIL[x] = (uint8_t)(111 + ((SIN[(x * 23 + 700) & 1023] * 3) >> 14) + ((SIN[(x * 61 + 90) & 1023] * 1) >> 14));
  }
  for (int i = 0; i <= 16; i++) BOWL[i] = (uint16_t)(256 - ((i * i) >> 0));
  {
    uint32_t s = 12345u;
    for (int i = 0; i < NT; i++) {
      s = (s * 1103515245u) + 12345u;
      TX[i] = (uint8_t)(1 + i * 3 + ((s >> 16) & 1));
      TH[i] = (uint8_t)(3 + ((s >> 20) % 3));
    }
  }
  {
    uint32_t s = 777u;
    for (int i = 0; i < NS; i++) {
      s = (s * 1103515245u) + 12345u;
      SXT[i] = (uint8_t)(2 + ((s >> 16) % 60));
      s = (s * 1103515245u) + 12345u;
      SYT[i] = (uint8_t)(2 + ((s >> 16) % 46));
      s = (s * 1103515245u) + 12345u;
      SPT[i] = (uint16_t)((s >> 16) & 1023);
    }
  }
  {
    static const int KK[5][3] = {{255, 250, 225}, {255, 205, 120}, {255, 128, 50}, {214, 60, 70}, {130, 34, 110}};
    static const int KP[5] = {0, 10, 30, 58, 87};
    for (int s = 0; s < NTAIL; s++) {
      int k = 0;
      while (k < 3 && s >= KP[k + 1]) k++;
      const int u = s - KP[k], sp = KP[k + 1] - KP[k];
      for (int c = 0; c < 3; c++) TC[s * 3 + c] = (uint8_t)(KK[k][c] + (((KK[k + 1][c] - KK[k][c]) * u) / sp));
      const int A = ((NTAIL - s) * 4096) / NTAIL;
      TS[s] = (uint8_t)((((255 * A) >> 4) * (5325 - ((1229 * A) >> 12))) >> 20);
    }
  }
  for (int i = 0; i < 256; i++) {
    const int u = 260 - i;
    GHA[i] = (uint8_t)((220 * u * u) / 67600);
  }
  {
    static const int R2[3] = {207, 108, 46};
    uint8_t* KK[3] = {KL, KM, KS};
    for (int k = 0; k < 3; k++) {
      const int ir = 16777216 / R2[k];
      for (int j = 0; j < 7; j++)
        for (int i = 0; i < 7; i++) {
          const int d2 = ((i - 3) * (i - 3) + (j - 3) * (j - 3)) * 16;
          const int w = d2 >= R2[k] ? 0 : PROF[(d2 * ir) >> 16];
          KK[k][j * 7 + i] = (uint8_t)(w > 127 ? 255 : w * 2);
        }
    }
  }
  for (int j = 0; j < 9; j++)
    for (int i = 0; i < 9; i++) {
      const int d2 = ((i - 4) * (i - 4) + (j - 4) * (j - 4)) * 16;
      const int w = d2 >= 339 ? 0 : PROF[(d2 * 49554) >> 16];
      KG[j * 9 + i] = (uint8_t)(w > 255 ? 255 : w);
    }
  if (!fb) fb = (uint8_t*)PFMem::alloc(W * H * 3);
  reset();
}

// sine and cosine of an angle in radians, from the table and linear between its steps
static inline void sinCos(float x) {
  const float f = x * K_IDX;
  const int i = PFMath::ifloor(f);
  const float fr = f - (float)i;
  const int s0 = SIN[i & 1023], s1 = SIN[(i + 1) & 1023];
  const int c0 = SIN[(i + 256) & 1023], c1v = SIN[(i + 257) & 1023];
  gSn = ((float)s0 + ((float)(s1 - s0) * fr)) * INV14;
  gCs = ((float)c0 + ((float)(c1v - c0) * fr)) * INV14;
}

// the arm angle that opens the pin, from the knob: linear between eighths of its range
static inline float pinBeta(float p) {
  const float f = (p + 1.0f) * 8.0f;
  int i = PFMath::ifloor(f);
  i = clampi(i, 0, 15);
  const float fr = f - (float)i;
  const int a = PINB[i], b = PINB[i + 1];
  const float deg = (float)a + ((float)(b - a) * fr);
  return deg * 0.000174532925f;
}

// the rope's angle from straight down when it lies on the ground from the arm's tip
static inline float gamRest(float cB) {
  const float hh = (HP - rS) - (L1 * cB);
  const float cg = hh * invLs;
  if (cg >= 1.0f) return 0.0f;
  const float x = (cg < 0.0f ? 0.0f : cg) * 64.0f;
  int i = PFMath::ifloor(x);
  i = i > 63 ? 63 : i;
  const float fr = x - (float)i;
  const int a = ACOS[i], b = ACOS[i + 1];
  return -(((float)a + ((float)(b - a) * fr)) * (1.0f / 4096.0f));
}

// what the knobs and this throw's draws make of the machine, and the constants of its equations
static inline void derive() {
  const float k0 = pinK, k1 = ballK, k2 = slingK, k3 = breezeK;
  pin = k0 < -1.0f ? -1.0f : k0 > 1.0f ? 1.0f : k0;
  ball = k1 < 1.0f ? 1.0f : k1 > 3.5f ? 3.5f : k1;
  sling = k2 < -1.0f ? -1.0f : k2 > 1.0f ? 1.0f : k2;
  breeze = k3 < -1.0f ? -1.0f : k3 > 1.0f ? 1.0f : k3;
  wBase = breeze * WSC;
  Ls = 13.0f + (7.0f * sling);
  invLs = 1.0f / Ls;
  const float bm = ball * jM;
  mc = 13.0f * (0.55f + (0.225f * bm));
  Imom = IA + (mc * 100.0f);
  Kr = (mc * L2) - MADD;
  mS = ((rS * rS) * rS) * 0.0569f;
  betaRel = pinBeta(pin) + jP;
  hLift = Ls * COS40;
  bw = 3.8f + (2.4f * bm);
  bh = 3.2f + (1.9f * bm);
  ell = 2.0f + (bh * 0.5f);
  aK = (GRAV * Kr) / Imom;
}

// the constants of the arm-and-sling equations for a stone of mass mm on the sling
static inline void massive(float mm) {
  m = mm;
  Ib = Imom + (mm * (L1 * L1));
  mu = mm * L1;
  mL = mm * (L1 * L1);
  GKb = GRAV * (Kr - (mm * L1));
}

// the next stone: its size, the counterweight's load, the pin's jitter, a gust, how long the machine rests and winds
static inline void load() {
  const uint32_t r1 = rnd32();
  const uint32_t r2 = rnd32();
  const uint32_t r3 = rnd32();
  rS = 2.0f + (1.3f * ((float)(r1 & 0xffffu) * INV16));
  jM = 0.84f + (0.32f * ((float)(r1 >> 16) * INV16));
  jP = (((float)(r2 & 0xffffu) * INV16) - 0.5f) * 0.22f;
  gust = (((float)(r2 >> 16) * INV16) - 0.5f) * 18.0f;
  hold = 600000 + (int)(r3 & 0xffffu) * 36;
  rwUs = 2400000 + (int)(r3 >> 16) * 18;
  loadT = 0;
}

// the machine wound back, the stone on the ground, the sling laid out
static inline void rewound() {
  ph = 0;
  beta = BETA0;
  bd = 0.0f;
  bdd = 0.0f;
  sinCos(BETA0);
  gam = gamRest(gCs);
  gd = 0.0f;
  phi = 0.0f;
  pw = 0.0f;
}

static inline void dustAdd(float x, float y, float vx, float vy, int life, int size) {
  const int i = dn % ND;
  dn++;
  dx[i] = x;
  dy[i] = y;
  dvx[i] = vx;
  dvy[i] = vy;
  dl[i] = life;
  dm[i] = life;
  dsz[i] = (uint8_t)size;
}

// the wind the dust and the grass feel: the knob with a slow gust over it
static inline float windVis() {
  return wBase + (((float)SIN[c3 >> 22] * INV14) * 2.5f);
}

// a crater and a burst of dust where the stone lands
static void impact() {
  const float xl = (float)PX + fx;
  const float v = sqrtf((fvx * fvx) + (fvy * fvy));
  float R = 3.0f + (((0.7f * rS) + (0.035f * v)));
  R = R > 9.0f ? 9.0f : R;
  float D = 0.9f + (0.022f * v);
  D = D < 1.2f ? 1.2f : D > 3.8f ? 3.8f : D;
  const int dq = PFMath::ifloor(D * 256.0f);
  const float ir = 16.0f / R;
  const int x0 = PFMath::ifloor(xl - R), x1 = PFMath::ifloor(xl + R);
  for (int xi = x0; xi <= x1; xi++) {
    if (xi < 0 || xi >= W) continue;
    float d = ((float)xi + 0.5f) - xl;
    d = d < 0.0f ? -d : d;
    const int bi = PFMath::ifloor(d * ir);
    if (bi > 16) continue;
    const int add = (dq * BOWL[bi]) >> 8;
    int t = terr[xi] + add;
    t = t > 1280 ? 1280 : t;
    terr[xi] = t;
  }
  const int g0 = PFMath::ifloor(xl - (R + 1.0f)), g1 = PFMath::ifloor(xl + (R + 1.0f));
  for (int xi = g0; xi <= g1; xi++)
    if (xi >= 0 && xi < W) gr[xi] = 0;
  // dust: up to 24 grains thrown up and out, carried by the wind
  const int n = clampi(10 + PFMath::ifloor(v * 0.15f), 10, 24);
  const float yg = (float)GY - ((float)terr[clampi(PFMath::ifloor(xl), 0, W - 1)] * (-1.0f / 256.0f));
  for (int k = 0; k < n; k++) {
    const uint32_t r1 = rnd32();
    const uint32_t r2 = rnd32();
    const float u1 = ((float)(r1 & 0xffffu) * INV16) - 0.5f;
    const float u2 = (float)(r1 >> 16) * INV16;
    const float u3 = (float)(r2 & 0xffffu) * INV16;
    const float sp = 14.0f + (v * 0.25f);
    const float vx = ((u1 * 1.8f) * sp) + (fvx * 0.12f);
    const float vy = -(sp * (0.4f + (0.6f * u2)));
    const int life = 1200 + PFMath::ifloor(u3 * 1800.0f);
    dustAdd(xl + (u1 * 2.0f), yg - 1.0f, vx, vy, life, (int)((r2 >> 16) & 1u));
  }
}

// terrain height at a pixel column, in LED below the ground's edge, from the stone's x
static inline float digAt(float x) {
  const int xi = PFMath::ifloor((float)PX + x);
  return xi < 0 || xi >= W ? 0.0f : (float)terr[xi] * (1.0f / 256.0f);
}

static inline void release() {
  sinCos(beta);
  const float sB = gSn, cB = gCs;
  sinCos(gam);
  const float sG = gSn, cG = gCs;
  fx = -(L1 * sB) - (Ls * sG);
  fy = -(L1 * cB) - (Ls * cG);
  fvx = -((L1 * bd) * cB) - ((Ls * gd) * cG);
  fvy = ((L1 * bd) * sB) + ((Ls * gd) * sG);
  fly = true;
  ft = 0;
  flash = 140000;
  flx = fx;
  fly2 = fy;
  pc = (pc + 1) % NPATH;
  pn[pc] = 0;
  ps[pc] = smp;
  massive(MP);
  dampB = 2.2f;
  dampG = 1.2f;
  ph = 3;
  tfree = 1000000;
}

static inline void trigger() {
  massive(mS);
  dampB = 0.08f;
  dampG = 0.05f;
  ph = 1;
  bd = 0.0f;
  tsw = 0;
  dragUs = 0;
  dragN = 0;
}

static inline void startRewind() {
  ph = 4;
  rwt = 0.0f;
  rwB = beta;
  rwT = (float)rwUs * 0.000001f;
}

// one 4 ms step of everything that moves
static void step() {
  sm4++;
  float sB = 0.0f, cB = 1.0f;
  // the arm
  if (ph == 1) {
    sinCos(beta);
    sB = gSn;
    const float bddv = aK * sB;
    bdd = bddv;
    bd = bd + ((bddv - (dampB * bd)) * HS);
    beta = beta + (bd * HS);
    sinCos(beta);
    sB = gSn;
    cB = gCs;
    tsw += STEP_US;
    // the stone slides under the rope until the rope is 50 degrees off the ground, kicking up a little dust
    const float hh = (HP - rS) - (L1 * cB);
    dragUs += STEP_US;
    if (dragUs >= 40000 && dragN < 6) {
      dragUs = 0;
      dragN++;
      const float cg = hh * invLs;
      if (cg < 1.0f) {
        const float xs = -(L1 * sB) + (Ls * sqrtf(1.0f - (cg * cg)));
        const uint32_t r1 = rnd32();
        const float u1 = ((float)(r1 & 0xffffu) * INV16) - 0.5f;
        dustAdd((float)PX + (xs + (2.0f * rS)), (float)(GY - 1), 14.0f + (u1 * 8.0f), -8.0f - (((float)(r1 >> 16) * INV16) * 8.0f), 500 + (int)((r1 >> 8) & 0x1ffu), 0);
      }
    }
    if (hh >= hLift) {
      ph = 2;
      betaLift = beta;
      gam = gamRest(cB);
      sinCos(gam);
      const float sg = gSn;
      const float ssg = sg < 0.0f ? -sg : sg;
      const float den = Ls * (ssg < 0.45f ? 0.45f : ssg);
      gd = ssg < 0.02f ? 0.0f : ((L1 * sB) * bd) * (1.0f / den);
    }
  } else if (ph == 2 || ph == 3) {
    sinCos(beta);
    sB = gSn;
    cB = gCs;
    sinCos(gam);
    const float sG = gSn, cG = gCs;
    const float c = (cB * cG) + (sB * sG);
    const float s = (sB * cG) - (cB * sG);
    const float gd2 = gd * gd;
    const float bd2 = bd * bd;
    const float R1 = (GKb * sB) - (((mu * Ls) * s) * gd2);
    const float R2 = -(GRAV * sG) + ((L1 * s) * bd2);
    const float den = Ib - ((mL * c) * c);
    const float inv = 1.0f / den;
    const float bddv = (R1 - ((mu * c) * R2)) * inv;
    const float gddv = (((Ib * R2) - ((L1 * c) * R1)) * inv) * invLs;
    bdd = bddv;
    bd = bd + ((bddv - (dampB * bd)) * HS);
    beta = beta + (bd * HS);
    gd = gd + ((gddv - (dampG * gd)) * HS);
    gam = gam + (gd * HS);
    sinCos(beta);
    sB = gSn;
    cB = gCs;
    tsw += STEP_US;
    if (ph == 2) {
      const float bl = betaLift + 0.2f;
      const float br = betaRel > bl ? betaRel : bl;
      if (beta >= br || bd <= 0.0f || tsw > 3000000) release();
    } else {
      tfree -= STEP_US;
      if (tfree <= 0) startRewind();
    }
  } else if (ph == 4) {
    rwt = rwt + HS;
    float u = rwt / rwT;
    const bool done = u >= 1.0f;
    u = done ? 1.0f : u;
    const float e = (u * u) * (3.0f - (2.0f * u));
    const float e1 = (6.0f * u) * (1.0f - u);
    const float e2 = 6.0f - (12.0f * u);
    const float dB = rwB - BETA0;
    const float iT = 1.0f / rwT;
    beta = BETA0 + (dB * (1.0f - e));
    bd = -((dB * e1) * iT);
    bdd = -(((dB * e2) * iT) * iT);
    sinCos(beta);
    sB = gSn;
    cB = gCs;
    const float gt = gamRest(cB);
    const float d = gam - gt;
    const int kw = PFMath::ifloor((d * INV2PI) + 0.5f);
    gam = gam - ((float)kw * TWO_PI_F);
    gam = gam + ((gt - gam) * 0.03f);
    if (done) {
      rewound();
      load();
      hold = hold < 400000 ? 400000 : hold;
    }
  } else {
    // at rest: the catch holds the arm; the stone is dropped in, then the catch lets go
    sinCos(BETA0);
    sB = gSn;
    cB = gCs;
    bdd = 0.0f;
    gam = gamRest(cB);
    if (loadT < 350000) loadT += STEP_US;
    hold -= STEP_US;
    if (hold <= 0 && loadT >= 350000) trigger();
  }

  // the counterweight's box swings from its hinge on the short arm
  {
    const float aCx = L2 * ((bdd * cB) - ((bd * bd) * sB));
    const float aCy = -(L2 * ((bdd * sB) + ((bd * bd) * cB)));
    sinCos(phi);
    const float sp = gSn, cp = gCs;
    const float acc2 = -((((GRAV + aCy) * sp) + (aCx * cp)) / ell);
    pw = pw + ((acc2 - (0.9f * pw)) * HS);
    phi = phi + (pw * HS);
    if (phi > 2.2f) {
      phi = 2.2f;
      pw = -(pw * 0.3f);
    } else if (phi < -2.2f) {
      phi = -2.2f;
      pw = -(pw * 0.3f);
    }
  }

  // the stone in the air
  if (fly) {
    const float w = wBase + gust;
    fvx = fvx + ((-(KLD * (fvx - w))) * HS);
    fvy = fvy + (((-GRAV) - (KLD * fvy)) * HS);
    fx = fx + (fvx * HS);
    fy = fy + (fvy * HS);
    ft += STEP_US;
    const float gl = (-HP) + (rS - digAt(fx));
    if (fy <= gl && ft > 40000) {
      fly = false;
      impact();
    } else if (ft > 5000000) fly = false;
  }

  // a sample of the path every 16 ms
  if (sm4 >= 4) {
    sm4 = 0;
    if (fly) {
      const int k = pc * PLEN + pn[pc];
      if (pn[pc] < PLEN) {
        pxq[k] = (int16_t)PFMath::ifloor(((float)PX + fx) * 16.0f);
        pyq[k] = (int16_t)PFMath::ifloor(((float)PY - fy) * 16.0f);
        pn[pc]++;
      }
    }
    smp++;
  }
  if (flash > 0) flash -= STEP_US;

  // dust grains
  const float wv = windVis() * 0.9f;
  for (int i = 0; i < ND; i++) {
    if (dl[i] <= 0) continue;
    dl[i] -= STEP_US / 1000;
    dvx[i] = dvx[i] + ((-(1.6f * (dvx[i] - wv))) * HS);
    dvy[i] = dvy[i] + ((60.0f - (1.6f * dvy[i])) * HS);
    dx[i] = dx[i] + (dvx[i] * HS);
    dy[i] = dy[i] + (dvy[i] * HS);
    if (dy[i] > (float)(GY + 1)) dl[i] = 0;
  }

  // the ground heals and the grass grows
  healUs += STEP_US;
  if (healUs >= 100000) {
    healUs = 0;
    for (int x = 0; x < W; x++) {
      const int t = terr[x];
      if (t > 0) terr[x] = t - (t >> 9) - 1 < 0 ? 0 : t - (t >> 9) - 1;
    }
  }
  growUs += STEP_US;
  if (growUs >= 500000) {
    growUs = 0;
    for (int x = 0; x < W; x++)
      if (gr[x] < 1280) gr[x] += 6;
  }
}

// run the model for us microseconds: the slow clocks, then fixed steps
static inline void advance(int us) {
  c1 += (uint32_t)us * 28u;
  c2 += (uint32_t)us * 19u;
  c3 += (uint32_t)us * 44u;
  c4 += (uint32_t)us * 81u;
  c5 += (uint32_t)us * 137u;
  c6 += (uint32_t)us * 64u;
  const int wq = PFMath::ifloor(windVis() * 256.0f);
  cph[0] = (int32_t)((uint32_t)cph[0] + (uint32_t)(((2 + ((wq * 190) >> 16)) * us) >> 12));
  cph[1] = (int32_t)((uint32_t)cph[1] + (uint32_t)(((3 + ((wq * 280) >> 16)) * us) >> 12));
  cph[2] = (int32_t)((uint32_t)cph[2] + (uint32_t)(((1 + ((wq * 130) >> 16)) * us) >> 12));
  cph[3] = (int32_t)((uint32_t)cph[3] + (uint32_t)(((2 + ((wq * 230) >> 16)) * us) >> 12));
  acc += us;
  while (acc >= STEP_US) {
    acc -= STEP_US;
    step();
  }
}

// three throws made at once: ghost arcs, craters and a grown field, so the first frame has a past
static void init() {
  for (int x = 0; x < W; x++) gr[x] = 1280;
  for (int k = 0; k < SIM_PRE; k++) {
    load();
    derive();
    rewound();
    hold = 300000;
    loadT = 350000;
    int guard = 0;
    while (!fly && ph < 3 && guard < 2000) {
      step();
      guard++;
    }
    while (fly && guard < 5000) {
      step();
      guard++;
    }
  }
  // the first frame finds the arm wound down and the stone going in; the catch lets go 0.35 s later
  load();
  derive();
  rewound();
  hold = 0;
  loadT = 0;
  ready = true;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &pinK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &ballK, 1.0f, 3.5f, 2.5f / 48.0f);
  PFParams::apply(input, 2, &slingK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &breezeK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!ready) init();
  else if (ph == 0 || ph == 4) derive();
  else {
    const float k3 = breezeK;
    breeze = k3 < -1.0f ? -1.0f : k3 > 1.0f ? 1.0f : k3;
    wBase = breeze * WSC;
  }
  int us = (int)(dt * 1000000.0f + 0.5f);
  us = us > MAXUS ? MAXUS : us < 0 ? 0 : us;
  advance(us);
}

// ---------------------------------------------------------------- drawing

static inline void over(int p, int r, int g, int b, int a) {
  fb[p] = (uint8_t)(fb[p] + (((r - fb[p]) * a) >> 8));
  fb[p + 1] = (uint8_t)(fb[p + 1] + (((g - fb[p + 1]) * a) >> 8));
  fb[p + 2] = (uint8_t)(fb[p + 2] + (((b - fb[p + 2]) * a) >> 8));
}

// a soft round disc at (xq, yq) Q4 of radius rq, laid over what is there at strength k (0..256); flat when flat is set
static void blob(int xq, int yq, int rq, int cr, int cg, int cb, int k, int flat) {
  const int r2 = rq * rq;
  const int ir = 16777216 / r2;
  int x0 = (xq - rq) >> 4, x1 = (xq + rq) >> 4, y0 = (yq - rq) >> 4, y1 = (yq + rq) >> 4;
  x0 = x0 < 0 ? 0 : x0;
  y0 = y0 < 0 ? 0 : y0;
  x1 = x1 > W - 1 ? W - 1 : x1;
  y1 = y1 > H - 1 ? H - 1 : y1;
  for (int y = y0; y <= y1; y++) {
    const int dyy = (y << 4) + 8 - yq;
    const int dy2 = dyy * dyy;
    int p = (y * W + x0) * 3;
    for (int x = x0; x <= x1; x++, p += 3) {
      const int dxx = (x << 4) + 8 - xq;
      const int d2 = dxx * dxx + dy2;
      if (d2 >= r2) continue;
      int w = PROF[(d2 * ir) >> 16];
      if (flat) w = w > 127 ? 256 : w * 2;
      const int a = (w * k) >> 8;
      if (a > 0) over(p, cr, cg, cb, a);
    }
  }
}

// a glow added to what is there
static void glow(int xq, int yq, int rq, int cr, int cg, int cb, int k) {
  const int r2 = rq * rq;
  const int ir = 16777216 / r2;
  int x0 = (xq - rq) >> 4, x1 = (xq + rq) >> 4, y0 = (yq - rq) >> 4, y1 = (yq + rq) >> 4;
  x0 = x0 < 0 ? 0 : x0;
  y0 = y0 < 0 ? 0 : y0;
  x1 = x1 > W - 1 ? W - 1 : x1;
  y1 = y1 > H - 1 ? H - 1 : y1;
  for (int y = y0; y <= y1; y++) {
    const int dyy = (y << 4) + 8 - yq;
    const int dy2 = dyy * dyy;
    int p = (y * W + x0) * 3;
    for (int x = x0; x <= x1; x++, p += 3) {
      const int dxx = (x << 4) + 8 - xq;
      const int d2 = dxx * dxx + dy2;
      if (d2 >= r2) continue;
      const int a = (PROF[(d2 * ir) >> 16] * k) >> 8;
      const int rr = fb[p] + ((cr * a) >> 8), gg = fb[p + 1] + ((cg * a) >> 8), bb = fb[p + 2] + ((cb * a) >> 8);
      fb[p] = (uint8_t)(rr > 255 ? 255 : rr);
      fb[p + 1] = (uint8_t)(gg > 255 ? 255 : gg);
      fb[p + 2] = (uint8_t)(bb > 255 ? 255 : bb);
    }
  }
}

// a soft line of width index hi from (x0, y0) to (x1, y1) in Q4, laid over at strength k: one LED step along the long axis, the weights of its rows from the table
static void line(int x0, int y0, int x1, int y1, int cr, int cg, int cb, int k, int hi) {
  int dxx = x1 - x0, dyy = y1 - y0;
  const int ax = dxx < 0 ? -dxx : dxx, ay = dyy < 0 ? -dyy : dyy;
  if (ax == 0 && ay == 0) return;
  if (ax >= ay) {
    if (dxx < 0) {
      int t = x0;
      x0 = x1;
      x1 = t;
      t = y0;
      y0 = y1;
      y1 = t;
      dxx = -dxx;
      dyy = -dyy;
    }
    const int rc = ax < 256 ? RCP[ax] : 16777216 / ax;
    const int sl = (dyy * rc) >> 12;
    const int tb0 = (hi * 4 + (ay >= ax ? 3 : ((ay * rc) >> 22))) * 128;
    int xa = (x0 + 7) >> 4, xb = (x1 - 8) >> 4;
    xa = xa < 0 ? 0 : xa;
    xb = xb > W - 1 ? W - 1 : xb;
    for (int x = xa; x <= xb; x++) {
      const int yc = y0 + ((sl * (((x << 4) + 8) - x0)) >> 12);
      const int tb = tb0 + (yc & 15) * 8;
      const int yb = (yc >> 4) + STW[tb] - 4;
      const int n = STW[tb + 1];
      for (int j = 0; j < n; j++) {
        const int y = yb + j;
        if (y < 0 || y >= H) continue;
        const int a = (STW[tb + 2 + j] * k) >> 8;
        if (a > 0) over((y * W + x) * 3, cr, cg, cb, a);
      }
    }
  } else {
    if (dyy < 0) {
      int t = x0;
      x0 = x1;
      x1 = t;
      t = y0;
      y0 = y1;
      y1 = t;
      dxx = -dxx;
      dyy = -dyy;
    }
    const int rc = ay < 256 ? RCP[ay] : 16777216 / ay;
    const int sl = (dxx * rc) >> 12;
    const int tb0 = (hi * 4 + ((ax * rc) >> 22)) * 128;
    int ya = (y0 + 7) >> 4, yb = (y1 - 8) >> 4;
    ya = ya < 0 ? 0 : ya;
    yb = yb > H - 1 ? H - 1 : yb;
    for (int y = ya; y <= yb; y++) {
      const int xc = x0 + ((sl * (((y << 4) + 8) - y0)) >> 12);
      const int tb = tb0 + (xc & 15) * 8;
      const int xs = (xc >> 4) + STW[tb] - 4;
      const int n = STW[tb + 1];
      for (int j = 0; j < n; j++) {
        const int x = xs + j;
        if (x < 0 || x >= W) continue;
        const int a = (STW[tb + 2 + j] * k) >> 8;
        if (a > 0) over((y * W + x) * 3, cr, cg, cb, a);
      }
    }
  }
}

// a 7 by 7 stamp of the comet at pixel (px, py), the brighter of what is there and the stamp winning
static void stamp(const uint8_t* kern, int px, int py, int cr, int cg, int cb, int s) {
  for (int j = 0; j < 7; j++) {
    const int y = py + j - 3;
    if (y < 0 || y >= H) continue;
    for (int i = 0; i < 7; i++) {
      const int x = px + i - 3;
      if (x < 0 || x >= W) continue;
      const int w = kern[j * 7 + i];
      if (w == 0) continue;
      const int a = (w * s) >> 8;
      const int p = (y * W + x) * 3;
      const int r = (cr * a) >> 8, g = (cg * a) >> 8, b = (cb * a) >> 8;
      if (r > fb[p]) fb[p] = (uint8_t)r;
      if (g > fb[p + 1]) fb[p + 1] = (uint8_t)g;
      if (b > fb[p + 2]) fb[p + 2] = (uint8_t)b;
    }
  }
}

// a 9 by 9 halo added at pixel (px, py)
static void halo(int px, int py, int cr, int cg, int cb, int s) {
  for (int j = 0; j < 9; j++) {
    const int y = py + j - 4;
    if (y < 0 || y >= H) continue;
    for (int i = 0; i < 9; i++) {
      const int x = px + i - 4;
      if (x < 0 || x >= W) continue;
      const int w = KG[j * 9 + i];
      if (w == 0) continue;
      const int a = (w * s) >> 8;
      const int p = (y * W + x) * 3;
      const int r = fb[p] + ((cr * a) >> 8), g = fb[p + 1] + ((cg * a) >> 8), b = fb[p + 2] + ((cb * a) >> 8);
      fb[p] = (uint8_t)(r > 255 ? 255 : r);
      fb[p + 1] = (uint8_t)(g > 255 ? 255 : g);
      fb[p + 2] = (uint8_t)(b > 255 ? 255 : b);
    }
  }
}

static inline int toQ(float v) { return PFMath::ifloor(v * 16.0f); }

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!ready) init();

  // ---- the sky: two dusks mixed on slow clocks, by row
  const int mix = clampi(128 + ((SIN[c1 >> 22] * 70) >> 14) + ((SIN[c2 >> 22] * 58) >> 14), 0, 256);
  for (int i = 0; i < GY * 3; i++) SKY[i] = (uint8_t)(SKYA[i] + (((SKYB[i] - SKYA[i]) * mix) >> 8));
  for (int y = 0; y < GY; y++) {
    const uint8_t r = SKY[y * 3], g = SKY[y * 3 + 1], b = SKY[y * 3 + 2];
    int p = y * W * 3;
    for (int x = 0; x < W; x++, p += 3) {
      fb[p] = r;
      fb[p + 1] = g;
      fb[p + 2] = b;
    }
  }

  // ---- stars, each twinkling on its own beat
  for (int i = 0; i < NS; i++) {
    const int a = 70 + (((SIN[((int)((c5 >> 22) * (uint32_t)(9 + (i & 3) * 3)) + SPT[i]) & 1023] + 16384) * 90) >> 15);
    over((SYT[i] * W + SXT[i]) * 3, 226, 214, 255, a);
  }

  // ---- four streaks of cloud, dark on top and lit orange underneath
  for (int i = 0; i < 4; i++) {
    const int hw = 14 + ((i * 5) & 7) + (i >> 1) * 2;
    const int span = W + 2 * hw;
    int xc = (cph[i] >> 8) % span;
    xc = (xc < 0 ? xc + span : xc) - hw;
    const int yc = 24 + i * 16 + ((SIN[(cph[i] >> 9) & 1023] * 2) >> 14);
    for (int j = -3; j <= 3; j++) {
      const int y = yc + j;
      const int al = CLA[j + 3];
      const int cr = CLR[j + 3], cg = CLG[j + 3], cb = CLB[j + 3];
      for (int x = xc - hw; x <= xc + hw; x++) {
        if (x < 0 || x >= W) continue;
        const int e = hw - (x < xc ? xc - x : x - xc);
        const int a = e >= 7 ? al : (al * e) / 7;
        if (a > 0) over((y * W + x) * 3, cr, cg, cb, a);
      }
    }
  }

  // ---- the sun behind the far ridge, and the ridges, the hills and the ground
  const int sunx = 17 * 16 + 8 + ((SIN[c4 >> 22] * 56) >> 14);
  const int suny = 108 * 16 + ((SIN[c6 >> 22] * 28) >> 14);
  glow(sunx, suny, 260, 255, 140, 60, 70 + ((SIN[((c4 >> 22) * 3) & 1023] * 24) >> 14));
  blob(sunx, suny, 100, 255, 228, 150, 256, 1);
  for (int x = 0; x < W; x++) {
    int y = RDG[x];
    int p = (y * W + x) * 3;
    for (; y < GY; y++, p += W * 3) {
      fb[p] = 172;
      fb[p + 1] = 66;
      fb[p + 2] = 92;
    }
    y = HIL[x];
    p = (y * W + x) * 3;
    for (; y < GY; y++, p += W * 3) {
      fb[p] = 88;
      fb[p + 1] = 34;
      fb[p + 2] = 76;
    }
  }
  for (int x = 0; x < W; x++) {
    int yt = GY + (terr[x] >> 8);
    int p = (yt * W + x) * 3;
    fb[p] = 150;
    fb[p + 1] = 62;
    fb[p + 2] = 54;
    for (yt++, p += W * 3; yt < H; yt++, p += W * 3) {
      const int d = yt - GY;
      const int g = d < 4 ? 3 - d : 0;
      fb[p] = (uint8_t)(22 + g * 12);
      fb[p + 1] = (uint8_t)(8 + g * 4);
      fb[p + 2] = (uint8_t)(26 + g * 4);
    }
  }

  // ---- grass tufts, bending with the wind: dark against the hills, the tip lit
  const int wi = PFMath::ifloor(windVis());
  for (int i = 0; i < NT; i++) {
    const int x = TX[i];
    const int gh = gr[x] >> 8;
    const int hgt = TH[i] < gh ? TH[i] : gh;
    if (hgt < 1) continue;
    const int yt = GY + (terr[x] >> 8);
    for (int k = 0; k < hgt; k++) {
      const int lean = (wi * (k + 1) * (k + 1) * 13) >> 11;
      const int xx = x + lean;
      const int y = yt - 1 - k;
      if (xx < 0 || xx >= W - 1 || y < 0) continue;
      const int p = (y * W + xx) * 3;
      const bool tip = k == hgt - 1;
      fb[p] = tip ? 176 : 22;
      fb[p + 1] = tip ? 98 : 8;
      fb[p + 2] = tip ? 46 : 26;
      if (k < 2) {
        fb[p + 3] = 22;
        fb[p + 4] = 8;
        fb[p + 5] = 26;
      }
    }
  }

  // ---- ghost arcs and the comet
  for (int k = 0; k < NPATH; k++) {
    const int n = pn[k];
    if (n == 0) continue;
    const int base = k * PLEN;
    const int age0 = smp - ps[k];
    if (age0 - n > 1800) {
      pn[k] = 0;
      continue;
    }
    for (int j = 0; j < n; j++) {
      const int sa = age0 - j;
      if (sa < NTAIL) {
        const int x = pxq[base + j] >> 4, y = pyq[base + j] >> 4;
        if (sa < 64 && (sa & 3) == 0) halo(x, y, 255, 120, 56, (TS[sa] * 110) >> 8);
        if (sa >= 20 && (sa & 1) == 1) continue;
        stamp(sa < 10 ? KL : sa < 36 ? KM : KS, x, y, TC[sa * 3], TC[sa * 3 + 1], TC[sa * 3 + 2], TS[sa]);
      } else if ((j & 3) == 0) {
        const int gi = (sa - NTAIL) >> 3;
        const int a = GHA[gi > 255 ? 255 : gi];
        if (a == 0) continue;
        const int x = pxq[base + j] >> 4, y = pyq[base + j] >> 4;
        for (int dj = 0; dj < 2; dj++)
          for (int di = 0; di < 2; di++) {
            const int xx = x + di, yy = y + dj;
            if (xx < 0 || xx >= W || yy < 0 || yy >= H) continue;
            over((yy * W + xx) * 3, 244, 184, 176, a);
          }
      }
    }
  }

  // ---- the machine
  sinCos(beta);
  const float cB = gCs;
  const int ai = PFMath::ifloor(beta * K_IDX) & 1023;
  const int sAi = SIN[ai], cAi = SIN[(ai + 256) & 1023];
  const int pxq0 = PX * 16 + 8, pyq0 = PY * 16 + 8;
  const int L1q = PFMath::ifloor(L1 * 16.0f), L2q = PFMath::ifloor(L2 * 16.0f);
  const int tipx = pxq0 - ((L1q * sAi) >> 14);
  const int tipy = pyq0 + ((L1q * cAi) >> 14);
  const int shx = pxq0 + ((L2q * sAi) >> 14);
  const int shy = pyq0 - ((L2q * cAi) >> 14);

  // the A-frame
  const int fxq = (PX - 9) * 16 + 8, fxq2 = (PX + 9) * 16 + 8, gyq = GY * 16;
  line(pxq0, pyq0, fxq, gyq, 40, 22, 26, 256, 2);
  line(pxq0, pyq0, fxq2, gyq, 40, 22, 26, 256, 2);
  line(fxq + 3 * 16 + 6, gyq - 10 * 16, fxq2 - 3 * 16 - 6, gyq - 10 * 16, 40, 22, 26, 256, 1);
  line(fxq - 16, gyq - 4, fxq2 + 16, gyq - 4, 34, 18, 24, 256, 2);

  // the pennant on the mast above the axle: it hangs in a calm and streams out downwind, waving
  {
    const int mxq = pxq0, myq = (PY - 10) * 16 + 8;
    line(pxq0, pyq0, mxq, myq, 52, 36, 40, 256, 0);
    const int wl = PFMath::ifloor(windVis());
    const int aw = (wl < 0 ? -wl : wl) > 18 ? 18 : (wl < 0 ? -wl : wl);
    const int sx = ((wl < 0 ? -aw : aw) * 14) >> 4;
    const int sy = 12 - ((aw * 5) >> 4);
    int fxx = mxq, fyy = myq;
    for (int k = 0; k < 12; k++) {
      const int wv = (SIN[((int)(c5 >> 22) + k * 70) & 1023] * 7) >> 14;
      fxx += sx + wv;
      fyy += sy + (k > 0 ? wv : 0);
      const int u = k * 21;
      const int xi = fxx >> 4, yi = fyy >> 4;
      const int sz = k < 4 ? 3 : k < 8 ? 2 : 1;
      for (int dj = 0; dj < sz; dj++)
        for (int di = 0; di < sz; di++) {
          const int xx = xi + di, yy = yi + dj;
          if (xx < 0 || xx >= W || yy < 0 || yy >= H) continue;
          const int p = (yy * W + xx) * 3;
          fb[p] = (uint8_t)(255 - (u >> 3));
          fb[p + 1] = (uint8_t)(214 - ((u * 120) >> 8));
          fb[p + 2] = (uint8_t)(140 - ((u * 80) >> 8));
        }
    }
  }

  // the catch: a stake in the ground under the tip, and the ring that holds the tip down
  if (ph == 0) {
    const int sx = (tipx >> 4) * 16 + 8;
    line(sx, gyq - 5 * 16, sx, gyq, 52, 40, 44, 256, 1);
    line(tipx, tipy, sx, gyq - 5 * 16, 70, 52, 48, 256, 0);
  }

  // the arm, the box's hinge rods and the box
  line(shx, shy, tipx, tipy, 52, 28, 28, 256, 2);
  {
    const int bw16 = PFMath::ifloor(bw * 8.0f), bh16 = PFMath::ifloor(bh * 8.0f);
    const int ell16 = PFMath::ifloor(ell * 16.0f);
    sinCos(phi);
    const int sp = PFMath::ifloor(gSn * 16384.0f), cp = PFMath::ifloor(gCs * 16384.0f);
    const int bcx = shx + ((ell16 * sp) >> 14), bcy = shy + ((ell16 * cp) >> 14);
    // rods from the hinge to the top corners
    const int topx = (-bh16 * sp) >> 14, topy = (-bh16 * cp) >> 14;
    const int tlx = bcx + topx - ((((bw16 * 3) >> 2) * cp) >> 14), tly = bcy + topy + ((((bw16 * 3) >> 2) * sp) >> 14);
    const int trx = bcx + topx + ((((bw16 * 3) >> 2) * cp) >> 14), try_ = bcy + topy - ((((bw16 * 3) >> 2) * sp) >> 14);
    line(shx, shy, tlx, tly, 74, 60, 62, 256, 0);
    line(shx, shy, trx, try_, 74, 60, 62, 256, 0);
    const int rr = bw16 + bh16 + 8;
    int x0 = (bcx - rr) >> 4, x1 = (bcx + rr) >> 4, y0 = (bcy - rr) >> 4, y1 = (bcy + rr) >> 4;
    x0 = x0 < 0 ? 0 : x0;
    y0 = y0 < 0 ? 0 : y0;
    x1 = x1 > W - 1 ? W - 1 : x1;
    y1 = y1 > H - 1 ? H - 1 : y1;
    for (int y = y0; y <= y1; y++)
      for (int x = x0; x <= x1; x++) {
        const int dxx = (x << 4) + 8 - bcx, dyy = (y << 4) + 8 - bcy;
        const int du = (dxx * cp - dyy * sp) >> 14;
        const int dv = (dxx * sp + dyy * cp) >> 14;
        const int au = du < 0 ? -du : du, av = dv < 0 ? -dv : dv;
        const int eu = bw16 - au, ev = bh16 - av;
        if (eu <= -8 || ev <= -8) continue;
        const int e = eu < ev ? eu : ev;
        const int p = (y * W + x) * 3;
        if (e < 8) {
          const int a = e <= -8 ? 0 : ((e + 8) * 16);
          over(p, 74, 54, 60, a > 256 ? 256 : a);
        } else if (e < 24) over(p, 78, 56, 60, 256);
        else over(p, 34, 26, 38, 256);
      }
  }
  // the axle
  blob(pxq0, pyq0, 40, 46, 40, 50, 256, 1);

  // ---- the sling and the stone
  sinCos(gam);
  const float sG = gSn, cG = gCs;
  const int rq = toQ(rS);
  int scx, scy;
  const bool onGround = ph == 0 || ph == 1 || ph == 4;
  if (ph == 1) {
    // dragging: the rope lies from the tip to the ground
    const float hh = (HP - rS) - (L1 * cB);
    const float cg = hh * invLs;
    const float sg = cg >= 1.0f ? 0.0f : sqrtf(1.0f - (cg * cg));
    scx = tipx + toQ(Ls * sg);
    scy = (PY * 16 + 8) + toQ(HP - rS);
  } else {
    scx = tipx - toQ(Ls * sG);
    scy = tipy + toQ(Ls * cG);
  }
  if (onGround && ph != 1) {
    if (scy > (PY * 16 + 8) + toQ(HP - rS)) scy = (PY * 16 + 8) + toQ(HP - rS);
  }
  if (ph == 0 && loadT < 350000) {
    const float u = (float)(350000 - loadT) / 350000.0f;
    scy -= PFMath::ifloor(((u * u) * 18.0f) * 16.0f);
  }
  line(tipx, tipy, scx, scy, 70, 44, 34, ph < 3 ? 256 : 200, 1);
  // the pin on the arm's tip, tilted as the knob says
  {
    const float pa = 1.3f - (0.5f * (pin + 1.0f));
    sinCos(beta + (pa + 1.5707964f));
    const int pxd = PFMath::ifloor(gCs * 40.0f), pyd = PFMath::ifloor(gSn * 40.0f);
    line(tipx, tipy, tipx + pxd, tipy + pyd, 214, 190, 170, 256, 0);
  }
  if (fly) {
    const int wX = toQ((float)PX + fx), wY = toQ((float)PY - fy);
    glow(wX, wY, 240, 255, 130, 60, 90);
    glow(wX, wY, 128, 255, 160, 70, 150);
    blob(wX, wY, rq + 18, 255, 150, 60, 230, 1);
    blob(wX, wY, rq, 255, 236, 190, 256, 1);
    blob(wX - (rq >> 2), wY - (rq >> 2), rq >> 1, 255, 252, 236, 220, 1);
  } else if (ph < 3) {
    blob(scx, scy, rq + 18, 255, 150, 60, 200, 1);
    blob(scx, scy, rq, 255, 236, 190, 256, 1);
    blob(scx - (rq >> 2), scy - (rq >> 2), rq >> 1, 255, 252, 236, 200, 1);
  }
  if (flash > 0) glow(toQ((float)PX + flx), toQ((float)PY - fly2), 140, 255, 220, 140, (flash * 200) / 140000);

  // ---- dust: puffs that swell as they thin out
  for (int i = 0; i < ND; i++) {
    if (dl[i] <= 0) continue;
    const int x = PFMath::ifloor(dx[i] * 16.0f), y = PFMath::ifloor(dy[i] * 16.0f);
    const int lf = dl[i] > 900 ? 256 : (dl[i] * 256) / 900;
    const int rd = (dsz[i] ? 34 : 26) + ((dm[i] - dl[i]) >> 5);
    blob(x, y, rd > 96 ? 96 : rd, 218, 150, 100, (lf * 150) >> 8, 0);
  }

  for (int y = 0; y < FRAME_H; y++) {
    int p = y * W * 3;
    for (int x = 0; x < FRAME_W; x++, p += 3) PFCanvas::setPixel(x, y, fb[p], fb[p + 1], fb[p + 2]);
  }
  PFCanvas::present();
}
}  // namespace Trebuchet
