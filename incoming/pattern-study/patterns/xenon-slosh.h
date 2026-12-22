// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Xenon Slosh
// Author:  patternflow-lab
// Lineage: xenon spatial oscillations in a large reactor core (Randall and St. John, 1958, year from memory); the lattice model and the drawing original, pattern round 351
// Twin:    incoming/pattern-study/patterns/xenon-slosh.js (the JavaScript is the source of truth)
//
// The device's copy of Xenon Slosh, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. The core is 128 cells of three integers (flux, iodine, xenon) stepped
// 25 times a second: a step is a four-neighbour sum, a handful of shifted
// products and one 64-bit division for the whole core, plus 32 random draws
// for the shimmer, so a step costs well under a millisecond on the board and the
// first update runs 500 of them (20 s of core time) so the opening has history.
// A frame never touches the state. It turns the 128 fluxes into brightness with
// one 256 entry table, spills the hottest into their neighbours, blends the
// field across each tile into a 16 by 64 strip (1024 lerps), and then a LED
// costs two strip reads, one lerp, one multiply by the tile's edge mask and
// three colour table reads. LEDs of a rod cell take a second branch: the rim, or
// the hatching, from a 64 entry class table. No libm call runs after setup()
// (the sine is Bhaskara's rational formula in 64-bit integers, the colour
// tables are integer ramps), nothing is allocated, and the statics come to
// about 9 KB. The frame is the whole cost, about 3 ms on the board.
// The clocks are 32-bit microsecond counts that wrap by themselves.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace XenonSlosh {
const char* NAME = "Xenon Slosh";
const char* const KNOB_LABELS[4] = {"Rods", "Poison", "Reach", "Tilt"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int NX = 8;
constexpr int NY = 16;
constexpr int N = NX * NY;
constexpr int TICK_US = 40000;
constexpr int PRE_TICKS = 500;
constexpr int MAX_TICKS = 10;
constexpr int SUM0 = N * 65536;
constexpr int P_AMP1 = 60;
constexpr int P_AMP2 = 40;
constexpr int PHI_MAX = 491520;
constexpr int PHI_MIN = 66;
constexpr int Y_MAX = 327680;

constexpr int A_IOD = 612;
constexpr int A_XEN = 459;
constexpr int A_BURN = 2937;
constexpr int C_FEED = 3143;
constexpr int EPS = 5243;
constexpr int BETA = 700;
constexpr int ROD_H = 14680;
constexpr int KAP_UNIT = 1248;
constexpr int TILT_H = 700;
constexpr int S_H = 73;
constexpr int ROD_STEP = 8;
constexpr int FL_KICK = 2;

// knobs, opening where the Lab opens them
float rodsK = 0.0f;
float poisonK = 2.0f;
float reachK = 0.0f;
float tiltK = 0.06f;

// the bank a rod first goes in at; '.' is none
static const char* const BANKS[NY] = {
    "2.1.1.2.", ".3.3.3.1", "1.4.4.3.", ".3.5.4.2", "0.4.5.3.", ".3.5.4.0", "2.5.5.4.", ".4.5.5.2",
    "2.5.5.4.", ".4.5.5.2", "0.4.5.3.", ".3.5.4.0", "2.4.5.3.", ".3.4.4.1", "1.3.3.3.", ".2.1.1.2",
};
// flux in 1/32 of the mean to brightness, as (index, value) points
static const int TONE_PTS[10][2] = {{0, 26}, {2, 40}, {6, 62}, {16, 104}, {32, 146}, {56, 184}, {90, 214}, {130, 238}, {190, 252}, {255, 255}};
// brightness to colour, as (index, r, g, b) points
static const int PAL_PTS[10][4] = {{0, 0, 0, 0},      {10, 0, 2, 16},     {26, 0, 12, 64},     {40, 0, 22, 100},   {60, 0, 44, 150},
                                   {92, 0, 92, 215},  {138, 0, 166, 252}, {186, 30, 216, 255}, {224, 150, 242, 255}, {255, 235, 250, 255}};
static const int AMB[3] = {224, 128, 8};
constexpr int HATCH = 30;
static const int HW[8] = {112, 80, 48, 16, 16, 48, 80, 112};
static const int EDGE[8] = {52, 256, 256, 256, 256, 256, 256, 52};

// tables, filled in setup()
int16_t SIN[1024];  // Q14, 1024 steps a turn
uint8_t TONE[256];
uint8_t PR[256], PG[256], PB[256];
int16_t MASK[64];
uint8_t CLS[64];
int8_t BANK[N];
int16_t PXQ[NX], PYQ[NY];
int32_t DT[129];

// state
int32_t phi[N], iod[N], xen[N], g[N];
int16_t fl[N], ins[N], ov[N];
uint8_t base[N];
int16_t tCell[2], tHold[2], tWait[2];
int32_t TX[NX], TY[NY];
int16_t vv[N], hot[N];
uint8_t h1[NY * W];
bool ready = false;
int lvl = -99, kap = 0, dh = 0, a0 = 0, acc = 0;
uint32_t c1 = 0x2545f491u, c2 = 0x4f6cdd1du, c3 = 0x1b873593u, c4 = 0x7f4a7c15u, c5 = 0x3c6ef372u, c6 = 0x9e3779b9u;
uint32_t c7 = 0x6a09e667u, c8 = 0xbb67ae85u;

static inline int clampi(int v, int a, int b) { return v < a ? a : v > b ? b : v; }

// piecewise-linear table through (index, channels...) points, integer steps toward zero
static void ramp(const int* pts, int np, int ch, uint8_t* const* out) {
  const int stride = ch + 1;
  for (int s = 0; s + 1 < np; s++) {
    const int* p = pts + s * stride;
    const int* q = pts + (s + 1) * stride;
    for (int i = p[0]; i <= q[0]; i++)
      for (int c = 0; c < ch; c++) out[c][i] = (uint8_t)(p[1 + c] + (((q[1 + c] - p[1 + c]) * (i - p[0])) / (q[0] - p[0])));
  }
}

void setup() {
  for (int i = 0; i < 512; i++) {
    const int64_t q = (int64_t)i * (512 - i);
    const int v = (int)((262144 * q) / (1310720 - 4 * q));
    SIN[i] = (int16_t)v;
    SIN[i + 512] = (int16_t)(-v);
  }
  uint8_t* const tone[1] = {TONE};
  ramp(&TONE_PTS[0][0], 10, 1, tone);
  uint8_t* const pal[3] = {PR, PG, PB};
  ramp(&PAL_PTS[0][0], 10, 3, pal);
  for (int ly = 0; ly < 8; ly++)
    for (int lx = 0; lx < 8; lx++) {
      MASK[ly * 8 + lx] = (int16_t)((EDGE[lx] * EDGE[ly]) >> 8);
      const bool edge = lx == 0 || lx == 7 || ly == 0 || ly == 7;
      const bool rim = lx == 1 || lx == 6 || ly == 1 || ly == 6;
      CLS[ly * 8 + lx] = edge ? 0 : rim ? 1 : ((lx - ly + 6) % 3 == 0 ? 2 : 3);
    }
  for (int y = 0; y < NY; y++)
    for (int x = 0; x < NX; x++) BANK[y * NX + x] = BANKS[y][x] == '.' ? 99 : (int8_t)(BANKS[y][x] - '0');
  for (int i = 0; i < NX; i++) PXQ[i] = (int16_t)(((2 * i - 7) * 256) / 7);
  for (int i = 0; i < NY; i++) PYQ[i] = (int16_t)(((2 * i - 15) * 256) / 15);
  DT[0] = 40;
  for (int i = 1; i < 129; i++) DT[i] = (DT[i - 1] * (i <= 64 ? 68068 : 68843) + 32768) >> 16;
  for (int i = 0; i < N; i++) ov[i] = -1;
  ready = false;
  lvl = -99;
  acc = 0;
}

static void setBank(int l) {
  lvl = l;
  for (int i = 0; i < N; i++) base[i] = BANK[i] <= l ? 255 : 0;
}

// one step of the core, 0.04 s
static void tick() {
  c1 += 81u * (uint32_t)TICK_US;
  c2 += 33u * (uint32_t)TICK_US;
  c3 += 54u * (uint32_t)TICK_US;
  c4 += 70u * (uint32_t)TICK_US;
  c5 += 44u * (uint32_t)TICK_US;
  c6 += 25u * (uint32_t)TICK_US;
  c7 += 38u * (uint32_t)TICK_US;
  c8 += 17u * (uint32_t)TICK_US;
  // the power the core is held to wanders, a load-following plant
  const int sum0 = N * (65536 + ((((P_AMP1 * SIN[c7 >> 22]) >> 14) + ((P_AMP2 * SIN[c8 >> 22]) >> 14)) * 256));

  // the lopsided core: its direction wanders, its size breathes
  const int ang = (a0 + ((85 * SIN[c1 >> 22]) >> 14) + ((60 * SIN[c2 >> 22]) >> 14)) & 1023;
  const int cs = SIN[(ang + 256) & 1023], sn = SIN[ang];
  const int amp = TILT_H + ((250 * SIN[c3 >> 22]) >> 14);
  for (int i = 0; i < NX; i++) TX[i] = (((PXQ[i] * cs) >> 8) * amp) >> 14;
  for (int i = 0; i < NY; i++) TY[i] = (((PYQ[i] * sn) >> 8) * amp) >> 14;
  // the strength of Poison and the source drift
  const int kapT = (kap * (256 + ((30 * SIN[c4 >> 22]) >> 14) + ((22 * SIN[c5 >> 22]) >> 14))) >> 8;
  const int src = (S_H * (256 + ((128 * SIN[c6 >> 22]) >> 14))) >> 8;

  // shimmer: every assembly's light flickers a little on its own, a slow random walk
  for (int k = 0; k < N / 4; k++) {
    const uint32_t a = esp_random();
    for (int j = 0; j < 4; j++) {
      const int i = k * 4 + j;
      const int b = (int)((a >> (24 - 8 * j)) & 255u);
      fl[i] = (int16_t)(fl[i] + ((b - 128) * FL_KICK) - ((fl[i] + 32) >> 6));
    }
  }

  // flux: growth where reactivity is high, diffusion to the four neighbours, edge assemblies leaking
  int sumG = 0, sumP = 0;
  for (int cy = 0; cy < NY; cy++) {
    const int ty = TY[cy];
    for (int cx = 0; cx < NX; cx++) {
      const int i = cy * NX + cx, p = phi[i];
      int nb = 0;
      if (cx > 0) nb += phi[i - 1];
      if (cx < NX - 1) nb += phi[i + 1];
      if (cy > 0) nb += phi[i - NX];
      if (cy < NY - 1) nb += phi[i + NX];
      int rho = TX[cx] + ty - ((ROD_H * ins[i]) >> 8) - ((kapT * ((xen[i] - 65536) >> 2)) >> 14) - ((BETA * (p - 65536)) >> 16);
      rho = clampi(rho, -32767, 32767);
      const int gi = (((p >> 4) * rho) >> 12) + ((((nb - 4 * p) >> 5) * dh) >> 11) + src;
      g[i] = gi;
      sumG += gi;
      sumP += p;
    }
  }
  // hold the total power: take the mean growth off every assembly
  int lam = (int)(((int64_t)(sumG + ((sumP - sum0) >> 3)) * 65536) / sumP);
  lam = clampi(lam, -32767, 32767);

  for (int i = 0; i < N; i++) {
    const int p = clampi(phi[i] + g[i] - (((phi[i] >> 4) * lam) >> 12), PHI_MIN, PHI_MAX);
    phi[i] = p;
    // iodine follows the flux
    const int I = iod[i] + (((p - iod[i]) * A_IOD + 32768) >> 16);
    iod[i] = I < 0 ? 0 : I;
    // xenon: made from iodine and from the flux, it decays, the flux burns it
    const int feed = I + (((p >> 4) * EPS) >> 12);
    const int x = xen[i];
    const int burn = ((p >> 4) * (x >> 4)) >> 8;
    xen[i] = clampi(x + ((feed * C_FEED + 32768) >> 16) - ((x * A_XEN + 32768) >> 16) - ((((burn >> 4) * A_BURN) + 2048) >> 12), 0, Y_MAX);
  }

  // rods: travel toward where they are told to stand
  for (int i = 0; i < N; i++) {
    const int tg = ov[i] >= 0 ? ov[i] : base[i];
    const int d = tg - ins[i];
    ins[i] = (int16_t)(ins[i] + (d > ROD_STEP ? ROD_STEP : d < -ROD_STEP ? -ROD_STEP : d));
  }
  // twitches: two at a time, each a rod pushed in or pulled out for a while
  for (int s = 0; s < 2; s++) {
    if (tHold[s] > 0) {
      if (--tHold[s] == 0) ov[tCell[s]] = -1;
    } else if (--tWait[s] <= 0) {
      const uint32_t a = esp_random();
      const uint32_t b = esp_random();
      const uint32_t c = esp_random();
      const int cell = (int)(a >> 25);
      tCell[s] = (int16_t)cell;
      tHold[s] = (int16_t)(40 + (int)(((b >> 16) * 60u) >> 16));
      tWait[s] = (int16_t)(60 + (int)(((c >> 16) * 140u) >> 16));
      if (lvl >= 0) ov[cell] = base[cell] ? 70 : 150;
    }
  }
}

static void openCore() {
  // power piled up on the tilted side, the cells shaken a little
  const int ang = a0 & 1023;
  const int cs = SIN[(ang + 256) & 1023], sn = SIN[ang];
  for (int cy = 0; cy < NY; cy++)
    for (int cx = 0; cx < NX; cx++) {
      const int i = cy * NX + cx;
      const int proj = (PXQ[cx] * cs + PYQ[cy] * sn) >> 8;
      const uint32_t a = esp_random();
      phi[i] = 65536 + ((proj * 22938) >> 14) + ((int)(a >> 24) - 128) * 51;
      iod[i] = phi[i];
      xen[i] = 65536 + ((int)((a >> 8) & 255u) - 128) * 51;
      fl[i] = 0;
      ins[i] = base[i];
    }
  for (int s = 0; s < 2; s++) {
    tHold[s] = 0;
    tWait[s] = (int16_t)(25 + (int)(((esp_random() >> 16) * 100u) >> 16));
  }
  c1 = 0x2545f491u; c2 = 0x4f6cdd1du; c3 = 0x1b873593u; c4 = 0x7f4a7c15u; c5 = 0x3c6ef372u; c6 = 0x9e3779b9u;
  c7 = 0x6a09e667u; c8 = 0xbb67ae85u;
  for (int t = 0; t < PRE_TICKS; t++) tick();
  ready = true;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &rodsK, -1.0f, 5.0f, 6.0f / 48.0f);
  PFParams::apply(input, 1, &poisonK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &reachK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &tiltK, 0.0f, 1.0f, 1.0f / 48.0f);
  const int l = PFMath::ifloor(PFMath::clamp(rodsK, -1.0f, 5.0f) + 0.5f);
  kap = (int)(PFMath::clamp(poisonK, 0.0f, 4.0f) * (float)KAP_UNIT);
  dh = DT[PFMath::ifloor((PFMath::clamp(reachK, -1.0f, 1.0f) + 1.0f) * 64.0f + 0.5f)];
  a0 = (int)(PFMath::clamp(tiltK, 0.0f, 1.0f) * 1024.0f) & 1023;
  if (l != lvl) setBank(l);
  if (!ready) openCore();

  acc += (int)(dt * 1000000.0f + 0.5f);
  int n = 0;
  while (acc >= TICK_US && n < MAX_TICKS) {
    acc -= TICK_US;
    tick();
    n++;
  }
  if (acc >= TICK_US) acc = 0;
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!ready) {
    PFCanvas::present();
    return;
  }

  // the brightness of each assembly, and the spill from the hottest into their neighbours
  for (int i = 0; i < N; i++) {
    const int k = phi[i] >> 11;
    const int t = TONE[k > 255 ? 255 : k];
    vv[i] = (int16_t)clampi((t * (256 + (fl[i] >> 4))) >> 8, 0, 255);
    hot[i] = (int16_t)(vv[i] > 190 ? vv[i] - 190 : 0);
  }
  for (int cy = 0; cy < NY; cy++)
    for (int cx = 0; cx < NX; cx++) {
      const int i = cy * NX + cx;
      int s = 0;
      if (cx > 0) s += hot[i - 1];
      if (cx < NX - 1) s += hot[i + 1];
      if (cy > 0) s += hot[i - NX];
      if (cy < NY - 1) s += hot[i + NX];
      const int t = vv[i] + (s >> 2);
      vv[i] = (int16_t)(t > 255 ? 255 : t);
    }
  // across: each LED between its assembly and the nearer neighbour on that side
  for (int r = 0; r < NY; r++)
    for (int x = 0; x < W; x++) {
      const int cx = x >> 3, lx = x & 7;
      const int a = vv[r * NX + cx];
      const int nx = lx < 4 ? (cx > 0 ? cx - 1 : cx) : cx < NX - 1 ? cx + 1 : cx;
      h1[r * W + x] = (uint8_t)(a + (((vv[r * NX + nx] - a) * HW[lx]) >> 8));
    }

  for (int y = 0; y < H; y++) {
    const int cy = y >> 3, ly = y & 7;
    const int wv = HW[ly];
    const int ry = ly < 4 ? (cy > 0 ? cy - 1 : cy) : cy < NY - 1 ? cy + 1 : cy;
    const uint8_t* ha = h1 + cy * W;
    const uint8_t* hb = h1 + ry * W;
    const int16_t* mk = MASK + ly * 8;
    const uint8_t* cl = CLS + ly * 8;
    for (int cx = 0; cx < NX; cx++) {
      const int q = ins[cy * NX + cx];
      for (int lx = 0; lx < 8; lx++) {
        const int x = cx * 8 + lx;
        const int a = ha[x];
        const int f = ((a + (((hb[x] - a) * wv) >> 8)) * mk[lx]) >> 8;
        const int c = q == 0 ? 0 : cl[lx];
        if (c == 0) {
          PFCanvas::setPixel(x, y, PR[f], PG[f], PB[f]);
        } else if (c == 1) {
          const int m = q < 96 ? 0 : 150 + (((q - 96) * 105) / 159);
          PFCanvas::setPixel(x, y, (AMB[0] * m) >> 8, (AMB[1] * m) >> 8, (AMB[2] * m) >> 8);
        } else {
          const int e = ((f * (255 - q)) >> 8) + (c == 2 ? (HATCH * q) >> 8 : 0);
          PFCanvas::setPixel(x, y, PR[e], PG[e], PB[e]);
        }
      }
    }
  }
  PFCanvas::present();
}
}  // namespace XenonSlosh
