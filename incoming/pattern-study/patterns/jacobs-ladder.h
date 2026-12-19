// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Jacob's Ladder
// Author:  patternflow-lab
// Lineage: the climbing arc between diverging electrodes, the horn gap arrester's arc that the heat and the current's own field drive up the horns until it is long enough to go out; original, pattern round 614
// Twin:    incoming/pattern-study/patterns/jacobs-ladder.js (the JavaScript is the source of truth)
// Round:   614
//
// The device's copy of Jacob's Ladder, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer. setup() builds the tables (a Bhaskara sine,
// the arc's bow, the wire's heat colours, a tile of value noise) and takes
// 36 KB from the heap in one piece: the arcs' core on the LEDs, their halo
// and flame on cells two LEDs square, and the soft layer eased out across
// to the LEDs. The statics come to about 19 KB. The ladder runs at 30 ticks
// a second. A tick moves the 24 points of each arc, burning or fading,
// measures each burning arc with 23 integer square roots, and lifts the
// plume's 18 by 34 cells. A frame draws each arc's core from 12 pieces and
// its halo and flame from 6, each piece inside the box its glow can reach at
// this brightness, found by a binary search of the glow's table. It then
// works out the room, the plume and the glow once for each of the 2048
// cells, eases them across and down to the LEDs, and lays the wires, the
// porcelain and the core over them. The first update() runs the ladder for
// 300 ticks before the panel opens. No libm call runs after setup().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace JacobsLadder {
const char* NAME = "Jacob's Ladder";
const char* const KNOB_LABELS[4] = {"Horns", "Rungs", "Current", "Gas"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = 64, H = 128, N = W * H;
constexpr int32_t HW = W >> 1, HH = H >> 1, HN = HW * HH;  // the soft layer: cells of two by two LEDs
constexpr int32_t LAYB = N + 2 * HN + 3 * HH * W * 2;  // bytes of LAY
constexpr int32_t TICK = 33333;  // 30 ticks a second
constexpr int32_t PRE = 300;     // ticks the ladder runs before the panel opens
constexpr int32_t NA = 8;        // arcs at most, burning or fading
constexpr int32_t NR = 5;        // burning at once at most
constexpr int32_t MN = 24;       // points on an arc
constexpr int32_t NPC = MN >> 1; // pieces a frame draws its core in
constexpr int32_t NPS = MN >> 2; // and its halo and flame, which are soft
constexpr int32_t BOT = 116;     // the row where the wires stand closest
constexpr int32_t TOPQ = 3 * 256;  // a foot this high has left the ladder
constexpr int32_t CXQ = 32 * 256;  // the middle of the ladder, Q8 LEDs
constexpr int32_t FW = 18, FH = 34;  // the plume's field: cells four LEDs square, one spare each side
constexpr int32_t RS = 44;       // how far the smoke rises a tick, of 256 of a cell
constexpr int32_t FADE = 54;     // ticks the glow an arc leaves takes to fade
constexpr int32_t FLASH = 4;     // ticks of that the arc still shows its core
constexpr uint32_t DS1 = 3046064u, DS2 = 1724869u;  // the supply's two swings: a turn in 47 and in 83 seconds
constexpr uint32_t DS3 = 3869220u, DS4 = 2426371u;  // the draft's two swings: a turn in 37 and in 59 seconds
constexpr uint32_t DS5 = 2016401u, DS6 = 1266916u;  // the damp in the air: a turn in 71 and in 113 seconds
constexpr int32_t WET[3] = {255, 92, 156}, DRY[3] = {84, 112, 255};  // a halo in damp air and in dry
constexpr int32_t NB = 3;        // burrs on each wire

// Current
constexpr int32_t A_VF[3] = {130, 300, 470};  // how fast the feet climb, Q8 LEDs a tick
constexpr int32_t A_VB[3] = {70, 130, 200};   // and how much faster the middle rises, over a gap of 24 LEDs
constexpr int32_t A_LM[3] = {36, 64, 110};    // the length an arc can hold, LEDs
constexpr int32_t A_RC[3] = {2, 3, 5};        // the core's radius, quarter LEDs
constexpr int32_t A_BR[3] = {150, 225, 256};  // the arc's brightness
constexpr int32_t A_SPUT[3] = {700, 90, 0};   // the chance a tick a burning arc goes out, of 65536
constexpr int32_t A_DLY[3] = {24, 10, 4};     // ticks at most between one arc and the next strike
constexpr int32_t A_WH[3] = {12, 26, 56};     // the heat a foot leaves on the wire a tick
constexpr int32_t A_HT[3] = {90, 170, 300};   // and an arc point leaves in the plume
constexpr int32_t A_TB[3] = {110, 84, 64};     // how hard the noise pushes the points sideways
// Gas
constexpr int32_t A_CORE[3][3] = {{255, 226, 196}, {246, 238, 255}, {230, 240, 255}};
constexpr int32_t A_HALO[3][3] = {{255, 62, 16}, {150, 64, 255}, {70, 136, 255}};
constexpr int32_t A_FLC[3][3] = {{255, 92, 20}, {255, 138, 40}, {150, 176, 255}};
constexpr int32_t A_HR[3] = {5, 9, 18};       // the halo's radius, quarter LEDs
constexpr int32_t A_RG[3] = {0, 0, 1};        // and how much wider the core is, quarter LEDs
constexpr int32_t A_LG[3] = {330, 256, 230};  // how long an arc can grow before it goes out, of 256
constexpr int32_t A_TG[3] = {150, 256, 120};  // how much it writhes, of 256
constexpr int32_t A_FLM[3] = {60, 150, 70};   // how strong the flame is
// Horns: each wire's distance from the middle, at the foot, rising, and flaring
constexpr int32_t A_G0[3] = {640, 384, 384};     // Q8 LEDs at the foot
constexpr int32_t A_G1[3] = {1792, 5632, 2048};  // Q8 LEDs it widens over the full height
constexpr int32_t A_G2[3] = {0, 0, 6144};        // Q8 LEDs it widens with the square of the height
// the heat on a wire: dark red, orange, yellow
constexpr int32_t HBK[5][4] = {{0, 0, 0, 0}, {60, 70, 4, 0}, {130, 190, 40, 4}, {200, 255, 130, 26}, {255, 255, 220, 120}};

static int16_t SIN[1024];             // Q14, 1024 steps a turn
static int32_t BOW[MN];               // how far each point bows above its feet, of 256
static int32_t ENV[MN];               // how freely each point wanders on the noise, of 256
static int16_t FALL[H];               // the room light falling off with the rows from an arc
static int16_t COLF[32];              // and with the columns from the middle, by cell of the soft layer
static uint8_t HBR[256], HBG[256], HBB[256];  // a wire by its heat
static int32_t SS8[8];                // eased steps between lattice points
static uint8_t NT[4096];              // the arcs' writhing and the smoke's wisps
static uint8_t XC0[32], XFR[32], YC0[64], YFR[64];  // the plume's cells for each soft cell, and how far between, in eighths
static int32_t SMK[256];              // how much light the smoke catches for its density
static uint8_t* LAY = nullptr;        // the arcs' core on the LEDs, their halo and flame on the cells, and the soft layer
static bool tablesBuilt = false;

float hornsK = 0.0f, rungsK = 2.0f, currentK = 0.0f, gasK = 0.06f;  // where the Lab opens them

static int32_t init = 0, accu = 0, tc = 0;
static uint32_t rs = 1, p1 = 0, p2 = 0, p3 = 0, p4 = 0, p5 = 0, p6 = 0;
static int32_t k1 = 0, k2 = 512, k3 = 0, k4 = 15, k1g = 99999, k3g = 99999, k4g = 99999, nr = 3;
static int32_t wv = 0, hum = 0, sup = 256, sgw = 0, sgt = 0, dly = 0;
static int32_t GQ[H + 1];
static int32_t AX[NA * MN], AY[NA * MN];
static int32_t AST[NA], AYL[NA], AYR[NA], ASL[NA], ASR[NA], ALM[NA], ALF[NA], AFD[NA], ABR[NA], AFL[NA];
static int32_t BL[NB], BR[NB];
static int32_t WH[2 * H];
static int32_t F[FW * FH];
static int32_t AR[H];
static uint8_t CORE[577], HALO[577], FLAME[577];
static int32_t CC[9];
static int32_t PCS[NPC * 5];   // an arc's pieces this frame
static int32_t PSS[NPS * 5];   // and its soft pieces
static int32_t CV[FW];         // the plume eased down to a cell's row
static int32_t RR[W], RG[W], RB[W];     // and to its LEDs, with what lies over it
static int32_t SR[HW], SG[HW], SB[HW];  // a row of the soft layer
static uint8_t CR[H];                    // the rows an arc's core crosses this frame

static uint32_t isqrt(uint32_t v) {
  uint32_t r = 0, b = 1u << 30;
  while (b > v) b >>= 2;
  while (b) {
    if (v >= r + b) {
      v -= r + b;
      r = (r >> 1) + b;
    } else
      r >>= 1;
    b >>= 2;
  }
  return r;
}

static int32_t knob256(float v, int32_t lo, int32_t hi) {
  const int32_t k = PFMath::ifloor(v * 256.0f);
  return k < lo ? lo : k > hi ? hi : k;
}
// a knob between three anchors at -1, 0 and 1 (v is Q8, -256..256)
static inline int32_t at3(const int32_t* T, int32_t v) {
  return v < 0 ? T[0] + ((T[1] - T[0]) * (v + 256)) / 256 : T[1] + ((T[2] - T[1]) * v) / 256;
}
static inline int32_t at3c(const int32_t T[3][3], int32_t c, int32_t v) {
  const int32_t a[3] = {T[0][c], T[1][c], T[2][c]};
  return at3(a, v);
}
static inline int32_t c8(int32_t v) { return v > 255 ? 255 : v < 0 ? 0 : v; }

static uint32_t trs = 0x2545f491u;
static uint32_t trnd() {
  uint32_t x = trs;
  x ^= x << 13;
  x ^= x >> 17;
  x ^= x << 5;
  trs = x;
  return trs;
}

static void tables() {
  if (tablesBuilt) return;
  if (!LAY) LAY = (uint8_t*)PFMem::alloc(LAYB);
  if (!LAY) return;
  for (int32_t i = 0; i < 512; i++) {
    const int32_t p = i * (512 - i);
    const int32_t v = (int32_t)((65536LL * p) / (327680 - p));
    SIN[i] = (int16_t)v;
    SIN[i + 512] = (int16_t)-v;
  }
  for (int32_t i = 0; i < MN; i++) {
    const int32_t b = SIN[((i * 512) / (MN - 1)) & 1023] >> 6;
    BOW[i] = (b * (512 - b)) >> 8;
    ENV[i] = 96 + ((BOW[i] * 160) >> 8);
  }
  for (int32_t d = 0; d < H; d++) FALL[d] = (int16_t)((256 * 400) / (400 + d * d));
  for (int32_t c = 0; c < HW; c++) {
    const int32_t d = c * 4 + 2 - 64;
    COLF[c] = (int16_t)((256 * 900) / (900 + d * d));
  }
  for (int32_t i = 0, k = 0; i < 256; i++) {
    while (i > HBK[k + 1][0]) k++;
    const int32_t* a = HBK[k];
    const int32_t* b = HBK[k + 1];
    const int32_t f = ((i - a[0]) * 256) / (b[0] - a[0]);
    HBR[i] = (uint8_t)(a[1] + (((b[1] - a[1]) * f) >> 8));
    HBG[i] = (uint8_t)(a[2] + (((b[2] - a[2]) * f) >> 8));
    HBB[i] = (uint8_t)(a[3] + (((b[3] - a[3]) * f) >> 8));
  }
  trs = 0x2545f491u;
  for (int32_t i = 0; i < 8; i++) SS8[i] = (i * i * (24 - 2 * i) * 256) >> 9;
  {
    int32_t L[64];
    for (int32_t i = 0; i < 64; i++) L[i] = (int32_t)(trnd() & 255u);
    for (int32_t y = 0; y < 64; y++)
      for (int32_t x = 0; x < 64; x++) {
        const int32_t cx = x >> 3, cy = y >> 3, fx = SS8[x & 7], fy = SS8[y & 7];
        const int32_t a = L[cy * 8 + cx], b = L[cy * 8 + ((cx + 1) & 7)];
        const int32_t c = L[((cy + 1) & 7) * 8 + cx], d = L[((cy + 1) & 7) * 8 + ((cx + 1) & 7)];
        const int32_t t = a + (((b - a) * fx) >> 8), u = c + (((d - c) * fx) >> 8);
        const int32_t v = 128 + (t + (((u - t) * fy) >> 8) - 128) * 2;
        NT[y * 64 + x] = (uint8_t)(v < 0 ? 0 : v > 255 ? 255 : v);
      }
  }
  for (int32_t c = 0; c < HW; c++) {
    XC0[c] = (uint8_t)((c * 4 + 5) >> 3);
    XFR[c] = (uint8_t)((c * 4 + 5) & 7);
  }
  for (int32_t c = 0; c < HH; c++) {
    YC0[c] = (uint8_t)((c * 4 + 5) >> 3);
    YFR[c] = (uint8_t)((c * 4 + 5) & 7);
  }
  for (int32_t i = 0; i < 256; i++) SMK[i] = (i * i * (768 - 2 * i)) >> 16;
  tablesBuilt = true;
}

static inline uint32_t rnd32() { return esp_random(); }
static inline uint32_t rnd() {
  uint32_t x = rs;
  x ^= x << 13;
  x ^= x >> 17;
  x ^= x << 5;
  rs = x;
  return rs;
}
static inline int32_t rndi(int32_t k) { return (int32_t)(((rnd() >> 16) * (uint32_t)k) >> 16); }

void setup() { tables(); }

// each wire's distance from the middle at every row, Q8 LEDs
static void gaps() {
  const int32_t g0 = at3(A_G0, k1), g1 = at3(A_G1, k1), g2 = at3(A_G2, k1);
  for (int32_t y = 0; y <= H; y++) {
    int32_t u = BOT - y;
    u = u < 0 ? 0 : u;
    const int32_t q = (u * 256) / BOT;  // 0 at the foot, 256 at the top row
    GQ[y] = g0 + ((g1 * q) >> 8) + ((((g2 * q) >> 8) * q) >> 8);
  }
}
// a wire's distance from the middle at a height, Q8 LEDs, between rows
static int32_t gapAt(int32_t yq) {
  const int32_t r = yq >> 8;
  if (r < 0) return GQ[0];
  if (r >= H) return GQ[H];
  return GQ[r] + (((GQ[r + 1] - GQ[r]) * (yq & 255)) >> 8);
}

// the glow's tables for this current and gas, by the squared distance in sixteenths of an LED
static void glows() {
  const int32_t rc = at3(A_RC, k3) + at3(A_RG, k4), hr = at3(A_HR, k4);
  const int32_t hr2 = hr * hr, fr2 = hr2 * 3;
  const int32_t he = (256 * hr2) / (hr2 + 576), fe = (256 * fr2) / (fr2 + 576);
  for (int32_t i = 0; i <= 576; i++) {
    const int32_t d4 = (int32_t)isqrt((uint32_t)i);
    CORE[i] = (uint8_t)c8((rc + 2 - d4) * 64);
    const int32_t h = (256 * hr2) / (hr2 + i * 2) - he;
    HALO[i] = (uint8_t)c8((h * 255) / (256 - he));
    const int32_t f = (256 * fr2) / (fr2 + i) - fe;
    FLAME[i] = (uint8_t)c8((f * 255) / (256 - fe));
  }
  for (int32_t c = 0; c < 3; c++) {
    CC[c] = at3c(A_CORE, c, k4);
    CC[3 + c] = at3c(A_HALO, c, k4);
    CC[6 + c] = at3c(A_FLC, c, k4);
  }
}

static void strike(int32_t a) {
  const int32_t o = a * MN;
  AST[a] = 1;
  AYL[a] = BOT * 256;
  AYR[a] = BOT * 256;
  ASL[a] = 0;
  ASR[a] = 0;
  ALF[a] = 0;
  AFD[a] = 0;
  ALM[a] = (((((at3(A_LM, k3) * sup) >> 8) * at3(A_LG, k4)) >> 8) * (192 + rndi(128))) >> 8;
  const int32_t g = GQ[BOT];
  for (int32_t i = 0; i < MN; i++) {
    AX[o + i] = CXQ - g + (2 * g * i) / (MN - 1);
    AY[o + i] = BOT * 256 - (BOW[i] >> 1);
  }
}

static void tick() {
  tc++;
  // the supply: two slow swings, and now and then a surge
  p1 += DS1;
  p2 += DS2;
  int32_t sp = 256 + ((SIN[p1 >> 22] * 40) >> 14) + ((SIN[p2 >> 22] * 28) >> 14);
  if (sgt > 0) {
    sgt--;
    int32_t e = sgt < 30 ? sgt : 120 - sgt;
    e = e > 30 ? 30 : e;
    sp += e * 6;
    if (!sgt) sgw = 2700 + rndi(3600);
  } else if (--sgw <= 0)
    sgt = 120;
  sup = sp;
  // a draft in the room leans the arcs and carries the smoke, Q8 LEDs a tick
  p3 += DS3;
  p4 += DS4;
  wv = (SIN[p3 >> 22] * 64 + SIN[p4 >> 22] * 44) >> 14;
  // the damp in the air turns the halo pinker, the dry bluer
  p5 += DS5;
  p6 += DS6;
  hum = (SIN[p5 >> 22] * 66 + SIN[p6 >> 22] * 46) >> 14;

  const int32_t vf = (at3(A_VF, k3) * sup) >> 8, vb = (at3(A_VB, k3) * sup) >> 8;
  const int32_t tb = (at3(A_TB, k3) * at3(A_TG, k4)) >> 8;
  const int32_t wh = at3(A_WH, k3), ht = at3(A_HT, k3), sput = at3(A_SPUT, k3), br = at3(A_BR, k3);
  int32_t alive = 0, low = 0;
  for (int32_t a = 0; a < NA; a++) {
    if (!AST[a]) continue;
    const int32_t o = a * MN;
    if (AST[a] == 2) {
      // gone out: the hot air it lit keeps rising and drifting while its glow fades
      for (int32_t i = 0; i < MN; i++) {
        AY[o + i] -= (vb >> 1) + ((vb * BOW[i]) >> 9);
        AX[o + i] += wv;
      }
      for (int32_t i = 1; i < MN - 1; i++) {
        const int32_t p = o + i;
        AX[p] += (AX[p - 1] + AX[p + 1] - 2 * AX[p]) >> 3;
        AY[p] += (AY[p - 1] + AY[p + 1] - 2 * AY[p]) >> 3;
      }
      if (--AFD[a] <= 0) AST[a] = 0;
      continue;
    }
    ALF[a]++;
    // the feet slide up the wires, unless a burr holds one
    const int32_t yl0 = AYL[a], yr0 = AYR[a];
    if (ASL[a] > 0)
      ASL[a]--;
    else
      AYL[a] -= vf + rndi((vf >> 1) + 1);
    if (ASR[a] > 0)
      ASR[a]--;
    else
      AYR[a] -= vf + rndi((vf >> 1) + 1);
    for (int32_t b = 0; b < NB; b++) {
      if (yl0 >= BL[b] && AYL[a] < BL[b] && (rnd() & 3u) == 0) ASL[a] = 6 + rndi(14);
      if (yr0 >= BR[b] && AYR[a] < BR[b] && (rnd() & 3u) == 0) ASR[a] = 6 + rndi(14);
    }
    const int32_t yl = AYL[a], yr = AYR[a];
    AX[o] = CXQ - gapAt(yl);
    AY[o] = yl;
    AX[o + MN - 1] = CXQ + gapAt(yr);
    AY[o + MN - 1] = yr;
    // the middle rises faster than the feet, the more the wider the gap, and wanders on the noise
    int32_t sp = (AX[o + MN - 1] - AX[o]) >> 8;
    sp = sp < 0 ? 0 : sp > 48 ? 48 : sp;
    const int32_t vbs = (vb * sp) / 24;
    const int32_t ty = tc >> 1, tx = tc >> 2;
    for (int32_t i = 1; i < MN - 1; i++) {
      const int32_t p = o + i;
      const int32_t ny = ((AY[p] >> 9) + a * 13 + ty) & 63;
      const int32_t n1 = NT[ny * 64 + ((i * 5 + tx) & 63)] - 128;
      const int32_t n2 = NT[((ny + 32) & 63) * 64 + ((i * 7 + a * 9 + tx) & 63)] - 128;
      AX[p] += ((((n1 * tb) >> 6) * ENV[i]) >> 8) + ((wv * BOW[i]) >> 9) + rndi(49) - 24;
      AY[p] -= vf + ((vbs * BOW[i]) >> 8) + ((((n2 * tb) >> 7) * ENV[i]) >> 8);
    }
    // tension pulls it straight
    for (int32_t k = 0; k < 2; k++)
      for (int32_t i = 1; i < MN - 1; i++) {
        const int32_t p = o + i;
        AX[p] += (AX[p - 1] + AX[p + 1] - 2 * AX[p]) >> 2;
        AY[p] += (AY[p - 1] + AY[p + 1] - 2 * AY[p]) >> 2;
      }
    // its length against what the supply holds
    int32_t len = 0;
    for (int32_t i = 1; i < MN; i++) {
      const int32_t dx = AX[o + i] - AX[o + i - 1], dy = AY[o + i] - AY[o + i - 1];
      len += (int32_t)isqrt((uint32_t)(dx * dx + dy * dy));
    }
    bool out = len > ALM[a] * 256 || yl < TOPQ || yr < TOPQ;
    if ((int32_t)(rnd() & 65535u) < sput && ALF[a] > 4) out = true;
    // the feet heat the wires, the arc the plume
    const int32_t rl = yl >> 8, rr = yr >> 8;
    if (rl >= 0 && rl < H) WH[rl] += wh;
    if (rr >= 0 && rr < H) WH[H + rr] += wh;
    for (int32_t i = 1; i < MN - 1; i += 2) {
      const int32_t cx = (AX[o + i] >> 10) + 1, cy = (AY[o + i] >> 10) + 1;
      if (cx >= 0 && cx < FW && cy >= 0 && cy < FH) F[cy * FW + cx] += out ? ht * 4 : ht;
    }
    if (out) {
      AST[a] = 2;
      AFD[a] = FADE;
      continue;
    }
    // its brightness flickers, and it strikes bright
    int32_t b = ((br * sup) >> 8) + rndi(33) - 16;
    if (ALF[a] < 4) b += 64;
    ABR[a] = b > 320 ? 320 : b;
    AFL[a] = 160 + rndi(97);
    alive++;
    const int32_t yb = yl > yr ? yl : yr;
    if (yb > low) low = yb;
  }
  // a new arc strikes at the foot once the last one has climbed clear
  if (dly > 0)
    dly--;
  else if (alive < nr && (alive == 0 || low < (BOT - 72 / nr) * 256)) {
    // a free slot, or else the faintest glow
    int32_t f = -1, fd = 99999;
    for (int32_t a = 0; a < NA; a++) {
      if (!AST[a]) {
        f = a;
        break;
      }
      if (AST[a] == 2 && AFD[a] < fd) {
        fd = AFD[a];
        f = a;
      }
    }
    if (f >= 0) {
      strike(f);
      dly = rndi(at3(A_DLY, k3) + 1);
    }
  }
  // the wires cool
  for (int32_t i = 0; i < 2 * H; i++) {
    int32_t v = WH[i];
    v -= (v >> 7) + 1;
    WH[i] = v < 0 ? 0 : v > 255 ? 255 : v;
  }
  // the plume rises, drifts and cools
  const int32_t wt = tc >> 3;
  for (int32_t cy = 0; cy < FH - 1; cy++) {
    int32_t w = ((NT[((cy * 3 + wt) & 63) * 64 + ((wt >> 2) & 63)] - 128) >> 1) + wv * 4;
    w = w < -255 ? -255 : w > 255 ? 255 : w;
    const int32_t o = cy * FW, ob = o + FW;
    for (int32_t cx = 1; cx < FW - 1; cx++) {
      const int32_t bl = w < 0 ? F[ob + cx - 1] : F[ob + cx + 1], aw = w < 0 ? -w : w;
      const int32_t src = F[ob + cx] + (((bl - F[ob + cx]) * aw) >> 8);
      int32_t v = F[o + cx] + (((src - F[o + cx]) * RS) >> 8);
      v -= (v >> 7) + 1;
      F[o + cx] = v < 0 ? 0 : v > 4095 ? 4095 : v;
    }
  }
  for (int32_t cx = 0; cx < FW; cx++) F[(FH - 1) * FW + cx] = 0;
  if (tc & 1)
    for (int32_t cy = 0; cy < FH - 1; cy++) {
      const int32_t o = cy * FW;
      for (int32_t cx = 1; cx < FW - 1; cx++) F[o + cx] = (F[o + cx - 1] + 2 * F[o + cx] + F[o + cx + 1]) >> 2;
    }
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &hornsK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &rungsK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &currentK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &gasK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!tablesBuilt) return;
  k1 = knob256(hornsK, -256, 256);
  k2 = knob256(rungsK, 0, 1024);
  k3 = knob256(currentK, -256, 256);
  k4 = knob256(gasK, -256, 256);
  int32_t n = 1 + ((k2 + 128) >> 8);
  nr = n < 1 ? 1 : n > NR ? NR : n;
  if (k1 != k1g) {
    k1g = k1;
    gaps();
  }
  if (k3 != k3g || k4 != k4g) {
    k3g = k3;
    k4g = k4;
    glows();
  }
  if (!init) {
    init = 1;
    rs = rnd32() | 1u;
    rs ^= rnd32() & 0xffff0000u;
    if (rs == 0) rs = 1;
    p1 = rnd();
    p2 = rnd();
    p3 = rnd();
    p4 = rnd();
    p5 = rnd();
    p6 = rnd();
    sgw = 1800 + rndi(3600);
    for (int32_t b = 0; b < NB; b++) {
      BL[b] = (12 + rndi(96)) * 256;
      BR[b] = (12 + rndi(96)) * 256;
    }
    for (int32_t t = 0; t < PRE; t++) tick();
  }
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  accu += us;
  while (accu >= TICK) {
    accu -= TICK;
    tick();
  }
}

// the last entry of a falling glow table still at least t, or -1: how far a glow of this strength reaches
static int32_t reach(const uint8_t* T, int32_t t) {
  int32_t lo = -1, hi = 577;
  while (hi - lo > 1) {
    const int32_t m = (lo + hi) >> 1;
    if (T[m] >= t)
      lo = m;
    else
      hi = m;
  }
  return lo;
}
// how far a glow reaches for an entry of its table, in sixteenths of an LED: every LED it lights is nearer than this plus one
static inline int32_t dist(int32_t j) { return (int32_t)isqrt((uint32_t)((j + 1) * 16)); }
// the first and last LED or cell (size 16 or 32, centre half that) whose centre is nearer than r + 1 to a span lo..hi
static inline int32_t first(int32_t lo, int32_t r, int32_t sz) { return -((r + (sz >> 1) - lo) >> (sz == 16 ? 4 : 5)); }
static inline int32_t last(int32_t hi, int32_t r, int32_t sz) { return (hi + r - (sz >> 1)) >> (sz == 16 ? 4 : 5); }

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!init || !LAY) {
    for (int y = 0; y < H; y++)
      for (int x = 0; x < W; x++) PFCanvas::setPixel(x, y, 0, 0, 0);
    PFCanvas::present();
    return;
  }
  uint8_t* IC = LAY;
  uint8_t* GH = LAY + N;
  uint8_t* GF = LAY + N + HN;
  int16_t* XR = (int16_t*)(LAY + N + 2 * HN);
  int16_t* XG = XR + HH * W;
  int16_t* XB = XG + HH * W;
  memset(LAY, 0, N + 2 * HN);
  memset(CR, 0, sizeof(CR));
  for (int32_t y = 0; y < H; y++) AR[y] = 0;
  const int32_t flm = at3(A_FLM, k4);
  for (int32_t a = 0; a < NA; a++) {
    if (!AST[a]) continue;
    const int32_t o = a * MN;
    // how bright the arc is this frame: burning, going out, or the glow it left
    int32_t bs = ABR[a], cs = bs, fs = 0;
    if (AST[a] == 2) {
      const int32_t g = FADE - AFD[a];
      bs = g < FLASH ? (bs * (8 - g)) / 8 : (bs * AFD[a]) / (FADE * 5);
      cs = g < FLASH ? bs : 0;
    } else
      fs = (((flm * AFL[a]) >> 8) * bs) >> 8;
    // the room light it gives, by row
    const int32_t ym = AY[o + (MN >> 1)] >> 8;
    for (int32_t y = 0; y < H; y++) {
      const int32_t d = y > ym ? y - ym : ym - y;
      if (d < H) AR[y] += (bs * FALL[d]) >> 8;
    }
    // the arc in NPC pieces, every other point, in sixteenths of an LED: start, step, and the step's inverse square length
    for (int32_t q = 0; q < NPC; q++) {
      const int32_t i0 = o + q * 2, i1 = o + (q < NPC - 1 ? q * 2 + 2 : MN - 1), k = q * 5;
      const int32_t ax = AX[i0] >> 4, ay = AY[i0] >> 4;
      const int32_t dx = (AX[i1] >> 4) - ax, dy = (AY[i1] >> 4) - ay;
      const int32_t ll = dx * dx + dy * dy;
      PCS[k] = ax;
      PCS[k + 1] = ay;
      PCS[k + 2] = dx;
      PCS[k + 3] = dy;
      PCS[k + 4] = ll > 0 ? (1 << 20) / ll : 0;
    }
    // and in NPS, every fourth point, for the soft glow
    for (int32_t q = 0; q < NPS; q++) {
      const int32_t i0 = o + q * 4, i1 = o + (q < NPS - 1 ? q * 4 + 4 : MN - 1), k = q * 5;
      const int32_t ax = AX[i0] >> 4, ay = AY[i0] >> 4;
      const int32_t dx = (AX[i1] >> 4) - ax, dy = (AY[i1] >> 4) - ay;
      const int32_t ll = dx * dx + dy * dy;
      PSS[k] = ax;
      PSS[k + 1] = ay;
      PSS[k + 2] = dx;
      PSS[k + 3] = dy;
      PSS[k + 4] = ll > 0 ? (1 << 20) / ll : 0;
    }
    // the core, sharp, on the LEDs, as far as this brightness shows it
    const int32_t jc = cs > 0 ? reach(CORE, 511 / cs + 1) : -1;
    if (jc >= 0) {
      const int32_t m = dist(jc);
      for (int32_t q = 0; q < NPC; q++) {
        const int32_t k = q * 5, ax = PCS[k], ay = PCS[k + 1], dx = PCS[k + 2], dy = PCS[k + 3], inv = PCS[k + 4];
        const int32_t sx = dx * 16;
        int32_t x0 = first(dx < 0 ? ax + dx : ax, m, 16), x1 = last(dx > 0 ? ax + dx : ax, m, 16);
        int32_t y0 = first(dy < 0 ? ay + dy : ay, m, 16), y1 = last(dy > 0 ? ay + dy : ay, m, 16);
        x0 = x0 < 0 ? 0 : x0;
        x1 = x1 > W - 1 ? W - 1 : x1;
        y0 = y0 < 0 ? 0 : y0;
        y1 = y1 > H - 1 ? H - 1 : y1;
        for (int32_t y = y0; y <= y1; y++) {
          const int32_t wy = y * 16 + 8 - ay;
          int32_t wx = x0 * 16 + 8 - ax, tn = wx * dx + wy * dy;
          for (int32_t x = x0; x <= x1; x++, wx += 16, tn += sx) {
            int32_t t = (tn * inv) >> 12;
            t = t < 0 ? 0 : t > 256 ? 256 : t;
            const int32_t ex = wx - ((dx * t) >> 8), ey = wy - ((dy * t) >> 8);
            const int32_t j = (ex * ex + ey * ey) >> 4;
            if (j > jc) continue;
            const int32_t p = y * W + x, c = (CORE[j] * cs) >> 8;
            if (c > IC[p]) {
              IC[p] = (uint8_t)(c > 255 ? 255 : c);
              CR[y] = 1;
            }
          }
        }
      }
    }
    // the halo, soft, on the cells
    const int32_t jh = bs > 0 ? reach(HALO, 511 / bs + 1) : -1;
    if (jh >= 0) {
      const int32_t m = dist(jh);
      for (int32_t q = 0; q < NPS; q++) {
        const int32_t k = q * 5, ax = PSS[k], ay = PSS[k + 1], dx = PSS[k + 2], dy = PSS[k + 3], inv = PSS[k + 4];
        const int32_t sx = dx * 32;
        int32_t x0 = first(dx < 0 ? ax + dx : ax, m, 32), x1 = last(dx > 0 ? ax + dx : ax, m, 32);
        int32_t y0 = first(dy < 0 ? ay + dy : ay, m, 32), y1 = last(dy > 0 ? ay + dy : ay, m, 32);
        x0 = x0 < 0 ? 0 : x0;
        x1 = x1 > HW - 1 ? HW - 1 : x1;
        y0 = y0 < 0 ? 0 : y0;
        y1 = y1 > HH - 1 ? HH - 1 : y1;
        for (int32_t y = y0; y <= y1; y++) {
          const int32_t wy = y * 32 + 16 - ay;
          int32_t wx = x0 * 32 + 16 - ax, tn = wx * dx + wy * dy;
          for (int32_t x = x0; x <= x1; x++, wx += 32, tn += sx) {
            int32_t t = (tn * inv) >> 12;
            t = t < 0 ? 0 : t > 256 ? 256 : t;
            const int32_t ex = wx - ((dx * t) >> 8), ey = wy - ((dy * t) >> 8);
            const int32_t j = (ex * ex + ey * ey) >> 4;
            if (j > jh) continue;
            const int32_t q2 = y * HW + x, h = (HALO[j] * bs) >> 8;
            if (h > GH[q2]) GH[q2] = (uint8_t)(h > 255 ? 255 : h);
          }
        }
      }
    }
    // the flame, on the cells, on the upper side only and twice as tall as it is wide
    const int32_t jf = fs > 0 ? reach(FLAME, 511 / fs + 1) : -1;
    if (jf >= 0) {
      const int32_t mx = dist(jf), my = (int32_t)isqrt((uint32_t)((jf + 1) * 64));
      for (int32_t q = 0; q < NPS; q++) {
        const int32_t k = q * 5, ax = PSS[k], ay = PSS[k + 1], dx = PSS[k + 2], dy = PSS[k + 3], inv = PSS[k + 4];
        const int32_t sx = dx * 32;
        int32_t x0 = first(dx < 0 ? ax + dx : ax, mx, 32), x1 = last(dx > 0 ? ax + dx : ax, mx, 32);
        int32_t y0 = first(dy < 0 ? ay + dy : ay, my, 32), y1 = last(dy > 0 ? ay + dy : ay, -1, 32);
        x0 = x0 < 0 ? 0 : x0;
        x1 = x1 > HW - 1 ? HW - 1 : x1;
        y0 = y0 < 0 ? 0 : y0;
        y1 = y1 > HH - 1 ? HH - 1 : y1;
        for (int32_t y = y0; y <= y1; y++) {
          const int32_t wy = y * 32 + 16 - ay;
          int32_t wx = x0 * 32 + 16 - ax, tn = wx * dx + wy * dy;
          for (int32_t x = x0; x <= x1; x++, wx += 32, tn += sx) {
            int32_t t = (tn * inv) >> 12;
            t = t < 0 ? 0 : t > 256 ? 256 : t;
            const int32_t ey = wy - ((dy * t) >> 8);
            if (ey >= 0) continue;
            const int32_t ex = wx - ((dx * t) >> 8);
            const int32_t j = (ex * ex + ((ey * ey) >> 2)) >> 4;
            if (j > jf) continue;
            const int32_t q2 = y * HW + x, f = (FLAME[j] * fs) >> 8;
            if (f > GF[q2]) GF[q2] = (uint8_t)(f > 255 ? 255 : f);
          }
        }
      }
    }
  }
  // the halo's colour in this air
  const int32_t hm = hum < 0 ? -hum : hum;
  const int32_t* HT = hum < 0 ? DRY : WET;
  const int32_t h0 = CC[3] + (((HT[0] - CC[3]) * hm) >> 8), h1 = CC[4] + (((HT[1] - CC[4]) * hm) >> 8),
                h2 = CC[5] + (((HT[2] - CC[5]) * hm) >> 8);
  // the soft layer, a cell at a time: the room lit by the arcs, the plume, and the arcs' halo and flame
  const int32_t noy = (tc >> 2) & 63, nox = (tc >> 4) & 63;
  for (int32_t cy = 0; cy < HH; cy++) {
    const int32_t a0 = AR[cy * 2] > 400 ? 400 : AR[cy * 2], a1 = AR[cy * 2 + 1] > 400 ? 400 : AR[cy * 2 + 1];
    const int32_t ar = (a0 + a1) >> 1;
    // the plume's two rows of cells either side of this one, blended down to it
    const int32_t fy = YFR[cy], ra = YC0[cy] * FW, rb = ra + FW;
    for (int32_t c = 0; c < FW; c++) CV[c] = F[ra + c] * (8 - fy) + F[rb + c] * fy;
    const int32_t nr = ((cy + noy) & 63) * 64;
    for (int32_t cx = 0; cx < HW; cx++) {
      const int32_t q = cy * HW + cx;
      const int32_t am = (ar * COLF[cx]) >> 8;
      int32_t r = 4 + ((am * CC[3]) >> 11), g = 4 + ((am * CC[4]) >> 11), b = 7 + ((am * CC[5]) >> 11);
      const int32_t xc = XC0[cx], fx = XFR[cx];
      const int32_t v = (CV[xc] * (8 - fx) + CV[xc + 1] * fx) >> 6;
      if (v > 58) {
        // smoke, frayed into wisps, grey where it is far from the arcs and their colour near them (thinner reads as nothing)
        const int32_t n = NT[nr + ((cx * 2 + nox) & 63)];
        int32_t d = (v * (96 + n)) >> 11;
        d = SMK[d > 255 ? 255 : d];
        const int32_t lt = am >> 2;
        r += (d * (10 + lt + ((am * h0) >> 10))) >> 8;
        g += (d * (10 + lt + ((am * h1) >> 10))) >> 8;
        b += (d * (16 + lt + ((am * h2) >> 10))) >> 8;
      }
      const int32_t ih = GH[q], fl = GF[q];
      if (ih | fl) {
        r += (ih * h0 + fl * CC[6]) >> 8;
        g += (ih * h1 + fl * CC[7]) >> 8;
        b += (ih * h2 + fl * CC[8]) >> 8;
      }
      SR[cx] = r;
      SG[cx] = g;
      SB[cx] = b;
    }
    // the row eased out to the LEDs across: three parts the nearer cell, one the other
    const int32_t xo = cy * W;
    for (int32_t c = 0; c < HW; c++) {
      const int32_t cl = c > 0 ? c - 1 : 0, cr = c < HW - 1 ? c + 1 : HW - 1;
      const int32_t r3 = SR[c] * 3, g3 = SG[c] * 3, b3 = SB[c] * 3;
      XR[xo + c * 2] = (int16_t)(r3 + SR[cl]);
      XG[xo + c * 2] = (int16_t)(g3 + SG[cl]);
      XB[xo + c * 2] = (int16_t)(b3 + SB[cl]);
      XR[xo + c * 2 + 1] = (int16_t)(r3 + SR[cr]);
      XG[xo + c * 2 + 1] = (int16_t)(g3 + SG[cr]);
      XB[xo + c * 2 + 1] = (int16_t)(b3 + SB[cr]);
    }
  }
  for (int32_t y = 0; y < H; y++) {
    // and down: three parts the nearer row of cells, one the other
    const int32_t cy = y >> 1, cz = (y & 1) ? (cy < HH - 1 ? cy + 1 : cy) : cy > 0 ? cy - 1 : cy;
    const int32_t o1 = cy * W, o2 = cz * W;
    for (int32_t x = 0; x < W; x++) {
      RR[x] = (XR[o1 + x] * 3 + XR[o2 + x]) >> 4;
      RG[x] = (XG[o1 + x] * 3 + XG[o2 + x]) >> 4;
      RB[x] = (XB[o1 + x] * 3 + XB[o2 + x]) >> 4;
    }
    const int32_t ar = AR[y] > 400 ? 400 : AR[y];
    // the porcelain under the wires
    if (y >= BOT + 3) {
      const int32_t half = 18 + (y - BOT - 3) * 2, rib = (y - BOT) % 3 == 0 ? 10 : 0;
      const int32_t pr = 18 + rib + ((ar * 40) >> 8), pg = 16 + rib + ((ar * 34) >> 8), pb = 15 + rib + ((ar * 40) >> 8);
      for (int32_t x = 0; x < W; x++) {
        const int32_t dx = x * 2 + 1 - 64;
        if (dx < half && dx > -half) {
          RR[x] += pr;
          RG[x] += pg;
          RB[x] += pb;
        }
      }
    }
    // the wires: steel that takes the arcs' light and their feet's heat, each lighting the columns it crosses
    if (y >= 1 && y <= BOT + 3) {
      for (int32_t k = 0; k < 2; k++) {
        const int32_t wc = k ? CXQ + GQ[y] : CXQ - GQ[y], hh = WH[k * H + y];
        const int32_t sr = 30 + ((ar * 90) >> 8) + HBR[hh], sg = 32 + ((ar * 84) >> 8) + HBG[hh],
                      sb = 37 + ((ar * 96) >> 8) + HBB[hh];
        int32_t x0 = (wc - 458) >> 8, x1 = ((wc + 202) >> 8) + 1;
        x0 = x0 < 0 ? 0 : x0;
        x1 = x1 > W - 1 ? W - 1 : x1;
        for (int32_t x = x0; x <= x1; x++) {
          int32_t dd = x * 256 + 128 - wc;
          dd = dd < 0 ? -dd : dd;
          int32_t cw = 330 - dd;
          if (cw <= 0) continue;
          cw = cw > 256 ? 256 : cw;
          RR[x] += (sr * cw) >> 8;
          RG[x] += (sg * cw) >> 8;
          RB[x] += (sb * cw) >> 8;
        }
      }
    }
    // the arcs' core
    if (CR[y]) {
      const uint8_t* row = IC + y * W;
      for (int32_t x = 0; x < W; x++) {
        const int32_t ic = row[x];
        if (!ic) continue;
        RR[x] += (ic * CC[0]) >> 8;
        RG[x] += (ic * CC[1]) >> 8;
        RB[x] += (ic * CC[2]) >> 8;
      }
    }
    for (int32_t x = 0; x < W; x++) PFCanvas::setPixel(x, y, (uint8_t)c8(RR[x]), (uint8_t)c8(RG[x]), (uint8_t)c8(RB[x]));
  }
  PFCanvas::present();
}

}  // namespace JacobsLadder
