// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Hearthlight
// Author:  patternflow-lab
// Lineage: Shadows of a grille thrown by several point lights, each light's shadow the grille magnified about that light (plain projective geometry), the light falling off as an inverse square softened to a disc, and the heat as two layers of value noise drifting up the wall, fed a fresh lattice row at the bottom as each leaves the top so they never repeat; original, a mood study
// Twin:    incoming/pattern-study/patterns/hearthlight.js (the JavaScript is the source of truth)
//
// The device's copy of Hearthlight, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. update() moves five flames, forty sparks and two rings of noise
// rows, a few dozen integer steps in all. draw() lays out each flame's
// screen shadow along 33 grid columns once, then works out the light on a
// grid of every other row and column (65 rows of 33, five flames of one
// table read and three multiplies at each point) and the heat on every
// other row, and fills in the LEDs between them by averaging. Per LED that
// leaves a multiply for the heat, one for the plaster, and the tone and
// palette tables. The falloff and the screen's profile are rebuilt only
// when Blaze or Screen move. No libm call runs after setup(), nothing is
// allocated after it, the plaster and the spark layer (8 KB each) come from
// PFMem, the statics come to about 16 KB, and the clocks are 32-bit
// integers that wrap by themselves. The fire's random generator is a
// xorshift32 seeded by one esp_random() draw, and the sparks draw from a
// second one seeded from the first.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace Hearthlight {
const char* NAME = "Hearthlight";
const char* const KNOB_LABELS[4] = {"Blaze", "Draft", "Screen", "Spread"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int NF = 5;   // flames
constexpr int NS = 40;  // sparks
constexpr int NR = 20;  // noise lattice rows in each ring
constexpr int CY1 = 32; // LEDs between lattice rows: tongues 8 wide and 32 tall
constexpr int CY2 = 16; // and 8 by 16

// knobs, opening where the Lab opens them
float blazeK = 0.0f;
float draftK = 2.0f;
float screenK = 0.0f;
float spreadK = 0.06f;

int16_t SIN[1024];      // sine in Q14, 1024 steps a turn
uint16_t FALL[2048];    // light by squared distance / 16, Q10, rebuilt when the blaze moves
uint8_t TONE[1024];     // light / 4 to a palette step
uint8_t PAL[256 * 3];
uint8_t RG1[8 * NR];    // the hot air: two rings of lattice rows rising up the wall
uint8_t RG2[8 * NR];
int16_t E32[32];        // a cubic ease across a lattice cell, Q8
int16_t E16[16];
int16_t E8[8];
int32_t RB1[9];         // one wall row's lattice values, blended down
int32_t RB2[9];
uint8_t PROF[2048];     // how much of the screen's bars stand at each eighth of an LED across its plane
uint8_t PROFR[2048];    // and of its rails, up its plane
uint8_t BJ[96];         // each bar's and rail's own offset and thickness
uint8_t BK[96];

const uint8_t PK[8][4] = {
    {0, 0, 0, 0},       {24, 30, 6, 1},     {64, 95, 22, 2},     {110, 172, 56, 6},
    {150, 232, 108, 16}, {190, 255, 152, 42}, {225, 255, 192, 88}, {255, 255, 226, 150},
};
const int32_t FBX[NF] = {-256, -128, 0, 128, 256};  // where each flame stands along the grate, Q8 of the spread
const int32_t LN[NF] = {9, 11, 12, 11, 9};          // how far a gust leans each flame, LEDs
// flicker clocks in turns a ms, Q32, divided by 256 so the draft can scale them
const int32_t FR1[NF] = {18455, 19267, 17614, 18902, 20079};
const int32_t FR2[NF] = {45298, 43171, 47620, 46085, 44012};
const int32_t FR3[NF] = {88918, 92351, 85240, 90113, 87602};

// the light and the heat are smooth, so they are worked out on every other row and column and
// filled in between: a grid of 33 columns (one past the edge) on every even row
constexpr int GW = W / 2 + 1;
int32_t DX2[NF * GW];
uint8_t TCOL[NF * GW];
int32_t LG0[GW], LG1[GW];  // the light on two grid rows
int32_t HZ0[W], HZ1[W];    // the heat on them, 0..510
int32_t DY2[NF];
int32_t TB[NF];
int32_t AR[NF];
int32_t AMP[NF];
int32_t FX[NF];  // where each flame stands, Q4
int32_t FY[NF];  // and how high, below the panel, Q4
int32_t YT[NF];  // the top of the screen's shadow it throws, Q4
// flames
uint32_t F1[NF], F2[NF], F3[NF];
int32_t WX[NF], WVX[NF], WS[NF], WVS[NF], WT[NF];
int32_t JIT[NF], JTG[NF], JT[NF];
// sparks
int32_t SX[NS], SY[NS], SVX[NS], SVY[NS], SL[NS], SL0[NS];
uint32_t SPH[NS];

uint8_t* TEX = nullptr;  // the plaster, 0..31, from PFMem
uint8_t* SPK = nullptr;  // this frame's sparks, cleared behind them, from PFMem

bool built = false;
int blaze = 128, draft = 128, screen = 0, spread = 15, fb = -1, sb = -999;
uint32_t tr = 0u, tms = 0u, breath = 0u, hx = 0u, s1 = 0u, s2 = 0u, dA = 0u, dB = 0u, zA = 0u, zB = 0u;
int32_t f1 = 0, f2 = 0, kr1 = 0, kr2 = 0, lean = 0, gTarget = 0, spawn = 0;
uint32_t gEnd = 0u, gNext = 0u, ev0 = 0u, evNext = 0u;
bool evOn = false, burst = false;

uint32_t rs = 1u;
static inline uint32_t rnd() {
  rs ^= rs << 13;
  rs ^= rs >> 17;
  rs ^= rs << 5;
  return rs;
}
uint32_t ss = 1u;
static inline uint32_t srnd() {
  ss ^= ss << 13;
  ss ^= ss >> 17;
  ss ^= ss << 5;
  return ss;
}

static void build(uint32_t seed) {
  rs = seed ? seed : 1u;
  for (int i = 0; i < 8; i++) rnd();
  for (int i = 0; i < 512; i++) {
    const int64_t v = (int64_t)i * (512 - i);
    const int q = (int)((v * 262144) / (1310720 - 4 * v));
    SIN[i] = (int16_t)q;
    SIN[i + 512] = (int16_t)-q;
  }
  for (int j = 0; j < 1024; j++) {
    const int v = j * 4;
    const int q = (320 * v) / (v + 800);
    TONE[j] = (uint8_t)(q > 255 ? 255 : q);
  }
  for (int i = 0; i < 256; i++) {
    int j = 1;
    while (j < 7 && i > PK[j][0]) j++;
    const uint8_t* a = PK[j - 1];
    const uint8_t* b = PK[j];
    const int f = ((i - a[0]) * 256) / (b[0] - a[0]);
    for (int c = 0; c < 3; c++) PAL[i * 3 + c] = (uint8_t)(a[c + 1] + (((b[c + 1] - a[c + 1]) * f) >> 8));
  }
  // the plaster: value noise on a 16 by 32 lattice and a finer one on 8 by 16, and a grain
  uint8_t G1[17 * 33], G2[9 * 17];
  for (int i = 0; i < 17 * 33; i++) G1[i] = (uint8_t)(rnd() & 255u);
  for (int i = 0; i < 9 * 17; i++) G2[i] = (uint8_t)(rnd() & 255u);
  for (int y = 0; y < H; y++) {
    for (int x = 0; x < W; x++) {
      const int ax = x >> 2, fx = (x & 3) * 64, ay = y >> 2, fy = (y & 3) * 64;
      const int t1 = G1[ay * 17 + ax] * (256 - fx) + G1[ay * 17 + ax + 1] * fx;
      const int b1 = G1[(ay + 1) * 17 + ax] * (256 - fx) + G1[(ay + 1) * 17 + ax + 1] * fx;
      const int n1 = (t1 * (256 - fy) + b1 * fy) >> 16;
      const int bx = x >> 3, gx = (x & 7) * 32, by = y >> 3, gy = (y & 7) * 32;
      const int t2 = G2[by * 9 + bx] * (256 - gx) + G2[by * 9 + bx + 1] * gx;
      const int b2 = G2[(by + 1) * 9 + bx] * (256 - gx) + G2[(by + 1) * 9 + bx + 1] * gx;
      const int n2 = (t2 * (256 - gy) + b2 * gy) >> 16;
      const int n = (n1 * 3 + n2 * 4 + (int)(rnd() & 255u)) >> 3;
      if (TEX) TEX[y * W + x] = (uint8_t)(n >> 3);
    }
  }
  for (int k = 0; k < 96; k++) {
    BJ[k] = (uint8_t)(rnd() & 255u);
    BK[k] = (uint8_t)(rnd() & 255u);
  }
  for (int i = 0; i < 32; i++) { const int t = i * 8; E32[i] = (int16_t)((t * t * (768 - 2 * t)) >> 16); }
  for (int i = 0; i < 16; i++) { const int t = i * 16; E16[i] = (int16_t)((t * t * (768 - 2 * t)) >> 16); }
  for (int i = 0; i < 8; i++) { const int t = i * 32; E8[i] = (int16_t)((t * t * (768 - 2 * t)) >> 16); }
}

static void setFall() {
  // the light falls off as one over (1 + d^2/R^2)^2, R from 44 LEDs for a low fire to 104 for a roaring one
  const int R = 44 + ((blaze * 60) >> 8);
  const int R2 = R * R;
  for (int k = 0; k < 2048; k++) {
    const int q = (R2 * 1024) / (R2 + k * 16);
    FALL[k] = (uint16_t)((q * q) >> 10);
  }
  fb = blaze;
}

// the screen on its own plane: bars about P8 apart, each off its place and its thickness by up to a quarter
static void setScreen() {
  const int sc = screen;
  const int P8 = sc < 0 ? 2304 : 2304 - ((sc * 1536) >> 7);
  const int hw = sc < 0 ? 360 : (P8 * 48) >> 8;
  const int E = 256;  // an edge three LEDs wide on the wall, one LED on the screen
  memset(PROF, 0, sizeof(PROF));
  memset(PROFR, 0, sizeof(PROFR));
  for (int pass = 0; pass < 2; pass++) {
    uint8_t* prof = pass ? PROFR : PROF;
    const int step = pass ? P8 * 2 : P8;
    for (int k = 0; k < 96; k++) {
      const int j = BJ[(k + pass * 48) % 96], t = BK[(k + pass * 48) % 96];
      const int c = k * step + (((j - 128) * step) >> 9);  // Q8
      const int h = (hw * (192 + (t >> 1))) >> 8;
      const int a = (c - h - E) >> 5, b = (c + h + E) >> 5;
      for (int i = a < 0 ? 0 : a; i <= b && i < 2048; i++) {
        const int d0 = i * 32 - c;
        const int d = d0 < 0 ? -d0 : d0;
        int v = ((h - d) * 256) / E + 128;
        v = v < 0 ? 0 : v > 255 ? 255 : v;
        if (prof[i] < v) prof[i] = (uint8_t)v;
      }
    }
  }
  sb = sc;
}

void setup() {
  if (!TEX) TEX = (uint8_t*)PFMem::alloc(W * H);
  if (!SPK) SPK = (uint8_t*)PFMem::alloc(W * H);
  blazeK = 0.0f;
  draftK = 2.0f;
  screenK = 0.0f;
  spreadK = 0.06f;
  blaze = 128;
  draft = 128;
  screen = 0;
  spread = 15;
  fb = -1;
  sb = -999;
  tr = 0u;
  tms = 0u;
  f1 = 0;
  f2 = 0;
  kr1 = 0;
  kr2 = 0;
  lean = 0;
  gTarget = 0;
  gEnd = 0u;
  evOn = false;
  ev0 = 0u;
  burst = false;
  spawn = 0;
  build(esp_random());
  for (int i = 0; i < NF; i++) {
    F1[i] = rnd();
    F2[i] = rnd();
    F3[i] = rnd();
    WX[i] = (int32_t)(rnd() % 3073u) - 1536;
    WS[i] = 200 + (int32_t)(rnd() % 57u);
    WVX[i] = 0;
    WVS[i] = 0;
    WT[i] = (int32_t)(rnd() % 400u);
    JIT[i] = 0;
    JTG[i] = 0;
    JT[i] = 0;
  }
  breath = rnd();
  hx = rnd();
  for (int r = 0; r <= H / CY1 + 1; r++)
    for (int c = 0; c < 8; c++) RG1[r * 8 + c] = (uint8_t)(rnd() & 255u);
  for (int r = 0; r <= H / CY2 + 1; r++)
    for (int c = 0; c < 8; c++) RG2[r * 8 + c] = (uint8_t)(rnd() & 255u);
  s1 = rnd();
  s2 = rnd();
  dA = rnd();
  dB = rnd();
  zA = rnd();
  zB = rnd();
  gNext = 800u + rnd() % 1700u;
  evNext = 25000u + rnd() % 30000u;
  ss = rnd();
  if (!ss) ss = 1u;
  for (int k = 0; k < NS; k++) SL[k] = 0;
  if (SPK) memset(SPK, 0, W * H);
  built = true;
}

static void spark(int i) {
  for (int k = 0; k < NS; k++) {
    if (SL[k] > 0) continue;
    SX[k] = FX[i] * 16 + ((int32_t)(srnd() & 2047u) - 1024);
    SY[k] = (H + 2) * 256;
    SVX[k] = ((int32_t)(srnd() & 4095u) - 2048) + lean * 12;
    SVY[k] = -(10240 + (int32_t)(srnd() % 12800u));  // 40 to 90 LEDs a second, Q8
    SL[k] = 1300 + (int32_t)(srnd() % 1900u);
    SL0[k] = SL[k];
    SPH[k] = srnd();
    return;
  }
}

static void step(uint32_t ms) {
  tms += ms;
  const int msi = (int)ms;
  const int dr = draft;
  const int k = msi > 128 ? 128 : msi;
  // the flames' own flicker: three sines each, a jitter that jumps every 50 to 130 ms, and each flame's slow wander
  const int ja = 8 + ((dr * dr * 60) >> 16);
  for (int i = 0; i < NF; i++) {
    F1[i] += (uint32_t)(FR1[i] * (128 + dr)) * ms;
    F2[i] += (uint32_t)(FR2[i] * (128 + dr)) * ms;
    F3[i] += (uint32_t)(FR3[i] * (128 + dr)) * ms;
    JT[i] -= msi;
    if (JT[i] <= 0) {
      JTG[i] = (int32_t)(rnd() % (uint32_t)(2 * ja + 1)) - ja;
      JT[i] = 50 + (int32_t)(rnd() % 80u);
    }
    JIT[i] += ((JTG[i] - JIT[i]) * k) >> 7;
    WT[i] -= msi;
    if (WT[i] <= 0) {
      WVX[i] = (int32_t)(rnd() % 1025u) - 512;  // up to 2 LEDs a second
      WVS[i] = (int32_t)(rnd() % 129u) - 64;
      WT[i] = 300 + (int32_t)(rnd() % 400u);
    }
    WX[i] += (WVX[i] * msi) >> 10;
    if (WX[i] > 1536) { WX[i] = 1536; WVX[i] = -WVX[i]; }
    else if (WX[i] < -1536) { WX[i] = -1536; WVX[i] = -WVX[i]; }
    WS[i] += (WVS[i] * msi) >> 10;
    if (WS[i] > 256) { WS[i] = 256; WVS[i] = -WVS[i]; }
    else if (WS[i] < 176) { WS[i] = 176; WVS[i] = -WVS[i]; }
  }
  breath += 61356u * ms;  // the fire breathes over 70 s
  // the hot air rises, 14 and 23 LEDs a second at the opening, and wanders sideways over 37 s
  f1 += (((128 + dr) * 229) >> 10) * msi;  // Q12 LEDs into the current lattice row
  while (f1 >= (CY1 << 12)) {
    f1 -= CY1 << 12;
    kr1 = (kr1 + 1) % NR;
    const int r = (kr1 + H / CY1 + 1) % NR;
    for (int c = 0; c < 8; c++) RG1[r * 8 + c] = (uint8_t)(rnd() & 255u);
  }
  f2 += (((128 + dr) * 377) >> 10) * msi;
  while (f2 >= (CY2 << 12)) {
    f2 -= CY2 << 12;
    kr2 = (kr2 + 1) % NR;
    const int r = (kr2 + H / CY2 + 1) % NR;
    for (int c = 0; c < 8; c++) RG2[r * 8 + c] = (uint8_t)(rnd() & 255u);
  }
  hx += 116080u * ms;
  // the whole fire sways in the air, faster in a draft
  s1 += (uint32_t)(1718 * (512 + dr * 2)) * ms;
  s2 += (uint32_t)(3865 * (512 + dr * 2)) * ms;
  // and lives its own slow life: it creeps along the grate over 173 and 109 s, and grows and dies back over 131 and 211 s
  dA += 24826u * ms;
  dB += 39403u * ms;
  zA += 32786u * ms;
  zB += 20355u * ms;
  // a breath of air now and then leans every flame the same way
  if ((int32_t)(tms - gNext) >= 0) {
    gTarget = (((int32_t)(rnd() % 513u) - 256) * dr * dr) >> 16;
    gEnd = tms + 400u + rnd() % 1100u;
    gNext = gEnd + (uint32_t)(((3000 + (int32_t)(rnd() % 6000u)) * 192) / (64 + dr));
  }
  const int gt = (int32_t)(tms - gEnd) < 0 ? gTarget : 0;
  lean += ((gt - lean) * k) >> 9;
  // a log settles: the light sags for 0.6 s, then flares and eases back over 2 s, sparks fly, and the fire rearranges
  if (!evOn && (int32_t)(tms - evNext) >= 0) {
    evOn = true;
    ev0 = tms;
    burst = false;
    for (int i = 0; i < NF; i++) {
      WX[i] = (int32_t)(rnd() % 3073u) - 1536;
      WS[i] = 176 + (int32_t)(rnd() % 81u);
    }
  }
  if (evOn && (int32_t)(tms - ev0) > 2600) {
    evOn = false;
    evNext = tms + 35000u + rnd() % 60000u;
  }
}

// the flames as they stand this frame
static void flames() {
  const int bl = blaze, dr = draft, sp = spread;
  // a settling log: the light sags to 70 per cent over 0.6 s, then flares to 124 and eases back over 2 s
  int ev = 256;
  if (evOn) {
    const int a = (int32_t)(tms - ev0);
    if (a < 600) ev = 256 - (a * 77) / 600;
    else {
      const int b = a > 2600 ? 2000 : a - 600;
      ev = 179 + (b * 77) / 2000 + (b < 300 ? (b * 128) / 300 : ((2000 - b) * 128) / 1700);
    }
  }
  const int brth = 243 + ((SIN[breath >> 22] * 13) >> 14);
  const int spw = 4 + ((sp * 24) >> 8);
  const int fa = 8 + ((dr * dr * 100) >> 16);
  const int swa = (dr * dr * 14) >> 16;
  const int cx = 512 + ((SIN[dA >> 22] * 3 + SIN[dB >> 22] * 2) >> 10);  // Q4
  const int sz = 256 + ((SIN[zA >> 22] * 13 + SIN[zB >> 22] * 7) >> 14);
  const int swx = ((SIN[s1 >> 22] * 5 + SIN[s2 >> 22] * 3) * swa) >> 13;  // Q4
  const int swy = (SIN[s2 >> 22] * swa) >> 11;
  const int base = 420 + ((bl * 700) >> 8);
  for (int i = 0; i < NF; i++) {
    int fl = ((SIN[F1[i] >> 22] * 5 + SIN[F2[i] >> 22] * 3 + SIN[F3[i] >> 22] * 2) * fa) >> 17;
    fl += JIT[i];
    const int wv = WS[i];
    const int fw = i == 2 ? 256 : (i == 1 || i == 3) ? 96 + ((sp * 160) >> 8) : sp;
    int a = (base * wv) >> 8;
    a = (a * (256 + fl)) >> 8;
    a = (a * brth) >> 8;
    a = (a * ev) >> 8;
    a = (a * sz) >> 8;
    AMP[i] = (a * fw) >> 8;
    FX[i] = cx + ((FBX[i] * spw) >> 4) + (WX[i] >> 4) + ((lean * LN[i]) >> 4) + swx;
    FY[i] = (H + 22) * 16 - ((bl * 14) >> 4) - (((sz - 256) * 10) >> 4) - ((fl * 8) >> 4) - swy;
    YT[i] = 5440 - 2 * FY[i];  // the screen's top edge as this flame throws it
  }
}

// sparks: two to six a second as the fire spreads, rising, drifting with the air
static void sparks(uint32_t ms) {
  const int msi = (int)ms;
  const int dr = draft;
  const int k = msi > 128 ? 128 : msi;
  spawn += msi * (2 + (spread >> 6));
  while (spawn >= 1000) {
    spawn -= 1000;
    spark((int)(srnd() % (uint32_t)NF));
  }
  if (evOn && !burst && (int32_t)(tms - ev0) >= 600) {
    burst = true;
    for (int n = 0; n < 18; n++) spark((int)(srnd() % (uint32_t)NF));
  }
  for (int s = 0; s < NS; s++) {
    if (SL[s] <= 0) continue;
    SL[s] -= msi;
    SPH[s] += 9544371u * ms;  // a wobble 2.2 times a second
    SVX[s] += ((SIN[SPH[s] >> 22] * (6 + (dr >> 4))) >> 14) * msi;
    SVX[s] += ((lean * 16 - SVX[s]) * k) >> 10;
    SVY[s] += msi * 6;
    SX[s] += (SVX[s] * msi) >> 10;
    SY[s] += (SVY[s] * msi) >> 10;
    if (SY[s] < -512) SL[s] = 0;
  }
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &blazeK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &draftK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &screenK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &spreadK, 0.0f, 1.0f, 1.0f / 48.0f);
  if (!built || !TEX || !SPK) return;
  const float k1 = blazeK < -1.0f ? -1.0f : blazeK > 1.0f ? 1.0f : blazeK;
  const float k2 = draftK < 0.0f ? 0.0f : draftK > 4.0f ? 4.0f : draftK;
  const float k3 = screenK < -1.0f ? -1.0f : screenK > 1.0f ? 1.0f : screenK;
  const float k4 = spreadK < 0.0f ? 0.0f : spreadK > 1.0f ? 1.0f : spreadK;
  blaze = PFMath::ifloor((k1 + 1.0f) * 128.0f);
  draft = PFMath::ifloor(k2 * 64.0f);
  screen = PFMath::ifloor(k3 * 128.0f);
  spread = PFMath::ifloor(k4 * 256.0f);
  if (fb != blaze) setFall();
  if (sb != screen) setScreen();
  tr += (uint32_t)(dt * 1000000.0f + 0.5f);
  const uint32_t ms = tr / 1000u;
  tr -= ms * 1000u;
  step(ms);
  flames();
  sparks(ms);
}

// one grid row: the heat across all 64 columns, and the light at every other one
static int p1 = 0, p2 = 0, o1x = 0, o2x = 0, opR = 0, hza = 0;
static void gridRow(int y, int32_t* LG, int32_t* HZ) {
  const int v1 = y + p1, v2 = y + p2;
  const int a1 = ((kr1 + v1 / CY1) % NR) * 8, b1 = ((kr1 + v1 / CY1 + 1) % NR) * 8, e1 = E32[v1 % CY1];
  const int a2 = ((kr2 + v2 / CY2) % NR) * 8, b2 = ((kr2 + v2 / CY2 + 1) % NR) * 8, e2 = E16[v2 % CY2];
  for (int c = 0; c < 8; c++) {
    RB1[c] = (RG1[a1 + c] * (256 - e1) + RG1[b1 + c] * e1) >> 8;
    RB2[c] = (RG2[a2 + c] * (256 - e2) + RG2[b2 + c] * e2) >> 8;
  }
  RB1[8] = RB1[0];
  RB2[8] = RB2[0];
  for (int x = 0; x < W; x++) {
    const int xa = (x + o1x) & 63, xb = (x + o2x) & 63;
    const int ea = E8[xa & 7], eb = E8[xb & 7];
    HZ[x] = ((RB1[xa >> 3] * (256 - ea) + RB1[(xa >> 3) + 1] * ea) >> 8) +
            ((RB2[xb >> 3] * (256 - eb) + RB2[(xb >> 3) + 1] * eb) >> 8);
  }
  for (int i = 0; i < NF; i++) {
    const int dy = y * 16 - FY[i];
    DY2[i] = (dy * dy) >> 8;
    const int tb0 = ((y * 16 - YT[i]) * 12) >> 4;  // the shadows fade out over their top 21 rows
    const int tb = tb0 < 0 ? 0 : tb0 > 256 ? 256 : tb0;
    TB[i] = tb;
    int rt = 255;
    if (opR > 0 && tb > 0) rt = 255 - ((opR * PROFR[((y * 16 + 2 * FY[i] + 1536) * 85) >> 9] * tb) >> 16);
    AR[i] = (AMP[i] * rt) >> 8;
  }
  for (int c = 0; c < GW; c++) {
    int L = 0;
    for (int i = 0; i < NF; i++) {
      int q = (DX2[i * GW + c] + DY2[i]) >> 4;
      if (q > 2047) q = 2047;
      const int t = 255 - (((255 - TCOL[i * GW + c]) * TB[i]) >> 8);
      L += (((FALL[q] * AR[i]) >> 10) * t) >> 8;
    }
    LG[c] = L;
  }
}

// one LED from its light and heat: through the plaster, the tone and the palette, and a spark over it
static inline void shade(int x, int y, int L, int h) {
  const int m = 256 + (((h - 255) * hza) >> 8);
  L = m > 0 ? (L * m) >> 8 : 0;
  L = (L * (224 + TEX[y * W + x])) >> 8;
  const int o = TONE[L > 4095 ? 1023 : L >> 2] * 3;
  const int b = SPK[y * W + x];
  if (b) {
    SPK[y * W + x] = 0;
    const int r = PAL[o] + b, g = PAL[o + 1] + ((b * 150) >> 8), bb = PAL[o + 2] + ((b * 40) >> 8);
    PFCanvas::setPixel(x, y, (uint8_t)(r > 255 ? 255 : r), (uint8_t)(g > 255 ? 255 : g), (uint8_t)(bb > 255 ? 255 : bb));
  } else {
    PFCanvas::setPixel(x, y, PAL[o], PAL[o + 1], PAL[o + 2]);
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!built || !TEX || !SPK) {
    PFCanvas::present();
    return;
  }
  const int sc = screen;
  // the screen: upright bars P8 apart on its own plane, rails across them toward the mesh end
  const int op = sc < 0 ? ((128 + sc) * 160) >> 7 : 160 + ((sc * 80) >> 7);
  opR = sc < 0 ? 0 : (sc * 230) >> 7;
  for (int i = 0; i < NF; i++) {
    for (int c = 0; c < GW; c++) {
      const int dx = c * 32 - FX[i];
      DX2[i * GW + c] = (dx * dx) >> 8;
      int t = 255;
      if (op > 0) t = 255 - ((op * PROF[((c * 32 + 2 * FX[i] + 1536) * 85) >> 9]) >> 8);
      TCOL[i * GW + c] = (uint8_t)t;
    }
  }
  // the sparks, head and a dimmer tail below it
  for (int s = 0; s < NS; s++) {
    if (SL[s] <= 0) continue;
    const int x = SX[s] >> 8, y = SY[s] >> 8;
    if (x < 0 || x >= W) continue;
    const int b = (SL[s] * 255) / SL0[s];
    if (y >= 0 && y < H && SPK[y * W + x] < b) SPK[y * W + x] = (uint8_t)b;
    if (y + 1 >= 0 && y + 1 < H && SPK[(y + 1) * W + x] < (b >> 1)) SPK[(y + 1) * W + x] = (uint8_t)(b >> 1);
  }
  // the hot air the light comes up through
  hza = 120 + ((draft * 180) >> 8);
  p1 = f1 >> 12;
  p2 = f2 >> 12;
  o1x = (32 + ((SIN[hx >> 22] * 6) >> 14)) & 63;
  o2x = (64 + ((SIN[((hx >> 22) + 300) & 1023] * 9) >> 14)) & 63;
  // the light, two rows at a time between grid rows
  int32_t* A = LG0;
  int32_t* B = LG1;
  int32_t* HA = HZ0;
  int32_t* HB = HZ1;
  gridRow(0, A, HA);
  for (int y = 0; y < H; y += 2) {
    gridRow(y + 2, B, HB);
    for (int x = 0; x < W; x++) {
      const int j = x >> 1;
      shade(x, y, (x & 1) ? (A[j] + A[j + 1]) >> 1 : A[j], HA[x]);
    }
    for (int x = 0; x < W; x++) {
      const int j = x >> 1;
      shade(x, y + 1, (x & 1) ? (A[j] + A[j + 1] + B[j] + B[j + 1]) >> 2 : (A[j] + B[j]) >> 1, (HA[x] + HB[x]) >> 1);
    }
    int32_t* t = A;
    A = B;
    B = t;
    t = HA;
    HA = HB;
    HB = t;
  }
  PFCanvas::present();
}
}  // namespace Hearthlight
