// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Light Shy
// Author:  patternflow-lab
// Lineage: chloroplast accumulation and avoidance movements (Gustav Senn, 1908); original, pattern round 621
// Twin:    incoming/pattern-study/patterns/light-shy.js (the JavaScript is the source of truth)
// Round:   621
//
// The device's copy of Light Shy, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer. setup() builds a Bhaskara sine and the profiles
// of a fleck and a grain, and takes about 124 KB from the heap in one piece:
// for each LED the cell it lies in and how far it is from that cell's wall and
// the third cell's, the grains as last drawn, each cell's wall measured at 32
// angles, each LED's colour in the lamp's light, and the grains themselves,
// sixteen to a cell at most. The statics come to about 28 KB. A tick moves
// half the cells' grains, by two ticks' worth: each grain is lit by the
// flecks that reach its cell, moves towards the wall or away, and slides
// round the cell. A frame stamps the grains as shaded beads again only in
// cells where one has moved a quarter of an LED, eight cells a frame at most
// and up to twenty-four as Cyclosis quickens, and keeps the rest; then every
// LED copies its colour in the lamp's light, and only between the first and
// last LED a fleck reaches in each row is the sun added. The cells are built
// again only when Tissue turns. The first update() runs 1500 ticks before
// the panel opens. No libm call runs after setup().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace LightShy {
const char* NAME = "Light Shy";
const char* const KNOB_LABELS[4] = {"Tissue", "Flecks", "Tolerance", "Cyclosis"};

constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = 64, H = 128, N = W * H;
constexpr int32_t TICK = 33333;  // 30 ticks a second
constexpr int32_t PRE = 1500;    // ticks the leaf has been in the sun before the panel opens: fifty seconds
constexpr int32_t NCM = 256;     // cells at most
constexpr int32_t NGM = 16;      // grains a cell at most
constexpr int32_t NFM = 12;      // flecks at most
constexpr int32_t NRA = 32;      // the angles a cell's wall is measured at
constexpr int32_t WT = 13;       // a wall's half thickness, Q4 LEDs
constexpr int32_t AMB = 40;      // the shade's light, of 256 for a full fleck
constexpr int32_t KST = 8;       // cells whose grains are drawn again a frame, at most

// the tissues at -1, 0 and 1: moss, a garden leaf, a water weed
static const int32_t SXA[3] = {208, 164, 120};  // the cells' spacing across, Q4
static const int32_t SYA[3] = {180, 146, 300};  // and down
static const int32_t HXA[3] = {128, 128, 128};  // every other row shifted across, of 256 of a cell
static const int32_t MYA[3] = {256, 256, 100};  // how much a step down counts against one across, of 256
static const int32_t JNA[3] = {20, 46, 22};     // how big the air spaces are where three cells meet, Q4
static const int32_t JTA[3] = {52, 60, 22};     // how far a cell's middle wanders, of 256
static const int32_t NGA[3] = {8 * 256, 10 * 256, 16 * 256};  // grains a cell, Q8
static const int32_t GSA[3] = {27, 21, 18};     // a grain's radius, Q4
static const int32_t FNC[5] = {1, 2, 4, 7, 12};  // flecks
static const int32_t FRA[5] = {352, 272, 192, 144, 112};  // and their radius, Q4
static const int32_t THA[3] = {70, 178, 340};   // the light the grains run from, of 256 for a full fleck
static const int32_t RTA[3] = {5, 10, 26};      // and how fast they come back, of 4096 two ticks
static const int32_t STA[3] = {0, 40, 260};     // how fast the contents stream, of 65536 a turn a tick
static const int32_t BNA[3] = {0, 40, 250};     // how much the stream piles them up, of 256
static const int32_t LAMP[3] = {144, 162, 156};  // the microscope lamp under the leaf
static const int32_t SUL[3] = {338, 253, 115};   // the sun through it, of 256 of the lamp's: 190, 160 and 70 of 256
static const int32_t CLR[3] = {218, 230, 220};   // a cell's clear sap, of 256 of the light
static const int32_t GDK[3] = {10, 38, 10}, GLT[3] = {51, 125, 35};  // a grain's green at its rim and its middle

float tissueK = 0.0f, flecksK = 2.0f, toleranceK = 0.0f, cyclosisK = 0.06f;  // where the Lab opens them

static int16_t SIN[4096];
static int16_t FPROF[1024];  // a fleck across its radius, by squared distance over squared radius, Q8
static int16_t GAL[512], GSH[512];  // a grain's cover and the brightness of its green, the same way
static int32_t EASE[257];  // the ease a grain takes from the face to the wall, Q12
static bool tablesBuilt = false;

// the heap block
static uint8_t* RW = nullptr;  // each cell's wall at each angle, Q4
static uint8_t* ID = nullptr;  // which cell each LED is in
static uint8_t* WD = nullptr;  // how far from its wall, Q4
static uint8_t* W3 = nullptr;  // and from the third cell's
static uint8_t* GAB = nullptr;  // the grains as drawn: cover
static uint8_t* GSB = nullptr;  // and shading
static uint8_t* ALB = nullptr;  // and each LED's colour in the lamp's light alone
static uint16_t* GT = nullptr;  // each grain's angle, of 65536 a turn
static int16_t* GU = nullptr;   // how far out across the face, of 256
static int16_t* GA = nullptr;   // how far gone to the wall, Q12
static int16_t* GV = nullptr;   // how quick, of 256
static int16_t* GX = nullptr;   // where, Q4
static int16_t* GY = nullptr;
static uint8_t* GK = nullptr;   // its radius's row in GRT

static int32_t init = 0, acc = 0;
static uint32_t tc = 0, rs = 1;
static int32_t k1 = 0, k2 = 512, k3 = 0, k4 = 15;
static int32_t bt = -9999;  // the tissue the cells were built for
// the lattice
static int32_t sx = 0, sy = 0, my = 256, jn = 40, nci = 0, ncj = 0, nc = 0, ng = 0, gs = 0;
static int32_t GRT[65], GIR[65];  // a grain's radius, Q4, and 2^24 over its square, by how far it has gone to the wall
static int32_t GSR[65];  // and 48 * 65536 over the radius, for its shading
static int32_t CX[NCM], CY[NCM];  // each cell's middle, Q4
static int32_t CI[NCM], CJ[NCM];  // and its place in the lattice
static int32_t CD[NCM], CP[NCM];  // which way it streams, and where it piles up
static int32_t CA[NCM];           // how far its grains have gone to the walls, Q12, the mean
static int32_t OLD[NCM], NX[NCM], NY[NCM];
static uint8_t DIRTY[NCM];  // a cell whose grains have moved since it was drawn
static uint8_t BX0[NCM], BX1[NCM], BY0[NCM], BY1[NCM];  // its LEDs' box
static int32_t rp = 0, full = 0;
static int32_t CR[NCM];  // how far its farthest wall is, Q4
static int32_t CF[NFM];  // the flecks that reach a cell
// the flecks
static int32_t FBX[NFM], FBY[NFM], FAX[NFM], FAY[NFM];
static int32_t FTX[NFM], FTY[NFM];  // where it is going: the gap's light as the sun and the canopy carry it, Q4
static int32_t FVX[NFM], FVY[NFM];  // and how fast, Q16 of Q4 a tick
static int32_t FSX[NFM], FSY[NFM];  // with what is left over below a sixteenth of an LED
static uint32_t FPX[NFM], FPY[NFM], FPQ[NFM];
static int32_t FWX[NFM], FWY[NFM], FWQ[NFM], FSC[NFM], FI[NFM], FX[NFM], FY[NFM], FR[NFM], FIR[NFM];
static int32_t nf = 4, fr = 192;
// the sky
static int32_t sun = 256, cloud = 0, cwait = 0, cdur = 0, bwait = 0, trem = 0;
static uint32_t sw1 = 0, sw2 = 0;
static int32_t RS[NFM], RX0[NFM], RX1[NFM], RQ[NFM];  // a row's flecks
static int32_t NB[3];

static int32_t knob256(float v, int32_t lo, int32_t hi) {
  const int32_t k = PFMath::ifloor(v * 256.0f);
  return k < lo ? lo : k > hi ? hi : k;
}
// a knob across three anchors at -1, 0 and 1 (v is Q8, -256..256)
static inline int32_t at3(const int32_t* T, int32_t v) {
  return v < 0 ? T[0] + (T[1] - T[0]) * (v + 256) / 256 : T[1] + (T[2] - T[1]) * v / 256;
}
static inline int32_t COS(int32_t a) { return SIN[(a + 1024) & 4095]; }

static int32_t isqrt(int32_t n) {
  int32_t r = 0, b = 1 << 30;
  while (b > n) b >>= 2;
  while (b != 0) {
    if (n >= r + b) {
      n -= r + b;
      r = (r >> 1) + b;
    } else r >>= 1;
    b >>= 2;
  }
  return r;
}

// a hash of two lattice points and a salt, -127..127
static int32_t hsh(int32_t i, int32_t j, int32_t s) {
  uint32_t h = ((uint32_t)i * 0x27d4eb2du) ^ ((uint32_t)j * 0x165667b1u) ^ ((uint32_t)s * 0x9e3779b9u);
  h = (h ^ (h >> 15)) * 0x2c1b3c6du;
  h = (h ^ (h >> 12)) * 0x297a2d39u;
  h = h ^ (h >> 15);
  return (int32_t)(h % 255u) - 127;
}

static void tables() {
  if (tablesBuilt) return;
  if (!RW) {
    const size_t G = (size_t)NCM * NGM;
    uint8_t* m = (uint8_t*)PFMem::alloc((size_t)NCM * NRA + (size_t)N * 8 + G * 2 * 6 + G);
    if (!m) return;
    GT = (uint16_t*)m;
    GU = (int16_t*)(GT + G);
    GA = GU + G;
    GV = GA + G;
    GX = GV + G;
    GY = GX + G;
    RW = (uint8_t*)(GY + G);
    ID = RW + NCM * NRA;
    WD = ID + N;
    W3 = WD + N;
    GAB = W3 + N;
    GSB = GAB + N;
    ALB = GSB + N;
    GK = ALB + N * 3;
  }
  // Bhaskara's sine, 4096 to the turn, Q14
  for (int32_t a = 0; a < 4096; a++) {
    const int32_t p = a & 2047, q = p * (2048 - p);
    const int32_t v = (int32_t)((int64_t)16 * q * 16384 / (20971520 - 4 * q));
    SIN[a] = (int16_t)(a < 2048 ? v : -v);
  }
  for (int32_t q = 0; q < 1024; q++) {
    if (q <= 150) FPROF[q] = 256;
    else if (q >= 380) FPROF[q] = 0;
    else {
      const int32_t t = (380 - q) * 256 / 230;
      FPROF[q] = (int16_t)((t * t * (768 - 2 * t)) >> 16);
    }
  }
  for (int32_t q = 0; q < 512; q++) {
    GAL[q] = (int16_t)(q <= 170 ? 255 : q >= 330 ? 0 : (330 - q) * 255 / 160);
    GSH[q] = (int16_t)(q >= 330 ? 0 : 255 - q * 150 / 330);
  }
  for (int32_t i = 0; i <= 256; i++) EASE[i] = (i * i * (768 - 2 * i)) >> 12;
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

// the nearest cell's middle to (px, py), Q4, among the lattice around it; with the
// distance to the wall it shares with the next nearest, and to the third's
static void nearest(int32_t px, int32_t py, int32_t* out) {
  int32_t jc = py / sy, ic = px / sx;
  if (py < 0) jc--;
  if (px < 0) ic--;
  int32_t b1 = 0x7fffffff, b2 = 0x7fffffff, b3 = 0x7fffffff, c1 = 0, c2 = 0, c3 = 0;
  for (int32_t j = jc - 1; j <= jc + 1; j++) {
    if (j < -1 || j > ncj - 2) continue;
    for (int32_t i = ic - 1; i <= ic + 1; i++) {
      if (i < -1 || i > nci - 2) continue;
      const int32_t c = (j + 1) * nci + (i + 1);
      const int32_t dx = px - CX[c], dy = ((py - CY[c]) * my) >> 8, d = dx * dx + dy * dy;
      if (d < b1) {
        b3 = b2;
        c3 = c2;
        b2 = b1;
        c2 = c1;
        b1 = d;
        c1 = c;
      } else if (d < b2) {
        b3 = b2;
        c3 = c2;
        b2 = d;
        c2 = c;
      } else if (d < b3) {
        b3 = d;
        c3 = c;
      }
    }
  }
  out[0] = c1;
  int32_t dx = CX[c2] - CX[c1], dy = ((CY[c2] - CY[c1]) * my) >> 8;
  int32_t l = isqrt(dx * dx + dy * dy);
  int32_t w = l > 0 ? (b2 - b1) / (2 * l) : 255;
  out[1] = w > 255 ? 255 : w;
  dx = CX[c3] - CX[c1];
  dy = ((CY[c3] - CY[c1]) * my) >> 8;
  l = isqrt(dx * dx + dy * dy);
  w = l > 0 && b3 < 0x7fffffff ? (b3 - b1) / (2 * l) : 255;
  out[2] = w > 255 ? 255 : w;
}

// the cells for the tissue the knob asks for; each new cell takes over the old cell under
// its middle, so the prints stay where they were
static void build() {
  const int32_t v = k1;
  const int32_t nsx = at3(SXA, v), nsy = at3(SYA, v), hx = at3(HXA, v), jt = at3(JTA, v);
  const int32_t nng = (at3(NGA, v) + 128) >> 8;
  const int32_t nnci = (W * 16 + nsx - 1) / nsx + 3, nncj = (H * 16 + nsy - 1) / nsy + 3;
  for (int32_t j = -1; j <= nncj - 2; j++)
    for (int32_t i = -1; i <= nnci - 2; i++) {
      const int32_t c = (j + 1) * nnci + (i + 1);
      int32_t x = i * nsx + (((j & 1) * hx * nsx) >> 8), y = j * nsy;
      x += (((hsh(i, j, 3) * jt) >> 8) * nsx) >> 7;
      y += (((hsh(i, j, 5) * jt) >> 8) * nsy) >> 7;
      NX[c] = x;
      NY[c] = y;
      const int32_t lx = x >> 4, ly = y >> 4;
      OLD[c] = init && lx >= 0 && lx < W && ly >= 0 && ly < H ? CA[ID[ly * W + lx]] : 0;
    }
  sx = nsx;
  sy = nsy;
  my = at3(MYA, v);
  jn = at3(JNA, v);
  nci = nnci;
  ncj = nncj;
  nc = nci * ncj;
  ng = nng;
  gs = at3(GSA, v);
  // a grain lies flat to weak light, a broad disc, and turns edge on at the wall, a narrow one
  for (int32_t i = 0; i <= 64; i++) {
    const int32_t r = (gs * (336 - ((EASE[i * 4] * 120) >> 12))) >> 8;
    GRT[i] = r;
    GIR[i] = (1 << 24) / (r * r);
    GSR[i] = (48 << 16) / r;
  }
  for (int32_t c = 0; c < nc; c++) {
    CX[c] = NX[c];
    CY[c] = NY[c];
    CI[c] = (c % nci) - 1;
    CJ[c] = c / nci - 1;
    CA[c] = OLD[c];
    CD[c] = hsh(CI[c], CJ[c], 13) < 0 ? -1 : 1;
    CP[c] = (hsh(CI[c], CJ[c], 17) + 127) * 16;
  }
  // the map
  for (int32_t y = 0; y < H; y++)
    for (int32_t x = 0; x < W; x++) {
      nearest(x * 16 + 8, y * 16 + 8, NB);
      const int32_t p = y * W + x;
      ID[p] = (uint8_t)NB[0];
      WD[p] = (uint8_t)NB[1];
      W3[p] = (uint8_t)NB[2];
    }
  memset(GAB, 0, N);
  // each cell's box
  for (int32_t c = 0; c < nc; c++) {
    BX0[c] = BY0[c] = 255;
    BX1[c] = BY1[c] = 0;
    DIRTY[c] = 1;
  }
  for (int32_t y = 0; y < H; y++)
    for (int32_t x = 0; x < W; x++) {
      const int32_t c = ID[y * W + x];
      if (x < BX0[c]) BX0[c] = (uint8_t)x;
      if (x > BX1[c]) BX1[c] = (uint8_t)x;
      if (y < BY0[c]) BY0[c] = (uint8_t)y;
      if (y > BY1[c]) BY1[c] = (uint8_t)y;
    }
  // each cell's wall, walked out from its middle at NRA angles
  for (int32_t c = 0; c < nc; c++)
    for (int32_t k = 0; k < NRA; k++) {
      const int32_t a = k * (4096 / NRA), ca = COS(a), sa = SIN[a];
      int32_t r = 8;
      for (; r < 400; r += 8) {
        const int32_t px = CX[c] + ((ca * r) >> 14), py = CY[c] + ((sa * r) >> 14);
        const int32_t lx = px >> 4, ly = py >> 4;
        int32_t id, wd;
        if (lx >= 0 && lx < W && ly >= 0 && ly < H) {
          id = ID[ly * W + lx];
          wd = WD[ly * W + lx];
        } else {
          nearest(px, py, NB);
          id = NB[0];
          wd = NB[1];
        }
        if (id != c || wd < WT) break;
      }
      RW[c * NRA + k] = (uint8_t)(r > 255 + 8 ? 255 : r - 8);
    }
  for (int32_t c = 0; c < nc; c++) {
    int32_t m = 0;
    for (int32_t k = 0; k < NRA; k++)
      if (RW[c * NRA + k] > m) m = RW[c * NRA + k];
    CR[c] = m;
  }
  // the grains: spread over the face like seeds in a head, each a little off its place
  for (int32_t c = 0; c < nc; c++) {
    const int32_t i = CI[c], j = CJ[c];
    const int32_t a0 = (hsh(i, j, 7) + 127) * 16;
    for (int32_t g = 0; g < ng; g++) {
      const int32_t k = c * NGM + g;
      GT[k] = (uint16_t)(((a0 + g * 1564 + hsh(i * 31 + g, j, 9) * 3) & 4095) << 4);
      const int32_t u = isqrt((2 * g + 1) * 65536 / (2 * ng));
      GU[k] = (int16_t)(((u * 246) >> 8) + (hsh(i, j * 29 + g, 11) >> 4));
      GV[k] = (int16_t)(170 + ((hsh(g, i * 37 + j, 19) + 127) >> 1));
      GA[k] = (int16_t)CA[c];
    }
  }
  bt = v;
  full = 1;
}

static void place(int32_t c, int32_t g) {
  const int32_t k = c * NGM + g;
  const int32_t t = GT[k] >> 4;
  // the wall's distance at this angle, between the two measured either side
  const int32_t kk = t >> 7, f = t & 127;
  const int32_t r0 = RW[c * NRA + kk], r1 = RW[c * NRA + ((kk + 1) & (NRA - 1))];
  const int32_t rw = r0 + (((r1 - r0) * f) >> 7);
  int32_t inner = rw - ((gs * 3) >> 2);
  if (inner < 0) inner = 0;
  const int32_t rf = (GU[k] * inner) >> 8;
  const int32_t r = rf + (((inner - rf) * EASE[GA[k] >> 4]) >> 12);
  const int32_t nx = CX[c] + ((COS(t) * r) >> 14), ny = CY[c] + ((SIN[t] * r) >> 14), nk = GA[k] >> 6;
  // a quarter of an LED, or a step in its size, and the cell is drawn again
  if (nx >> 2 != GX[k] >> 2 || ny >> 2 != GY[k] >> 2 || nk >> 2 != GK[k] >> 2) DIRTY[c] = 1;
  GX[k] = (int16_t)nx;
  GY[k] = (int16_t)ny;
  GK[k] = (uint8_t)nk;
}

// the light at (px, py), Q4: the shade, and every fleck of the nl in CF that reaches it
static int32_t lightAt(int32_t px, int32_t py, int32_t nl) {
  int32_t L = AMB;
  for (int32_t n = 0; n < nl; n++) {
    const int32_t f = CF[n];
    const int32_t dx = px - FX[f], dy = ((py - FY[f]) * 13) >> 4, r = FR[f] + (FR[f] >> 2);
    if (dx > r || dx < -r || dy > r || dy < -r) continue;
    const int32_t q = ((dx * dx + dy * dy) * FIR[f]) >> 16;
    if (q < 1024) L += (FPROF[q] * FI[f]) >> 8;
  }
  return L;
}

static void newCloud() {
  cwait = 3000 + rndi(4800);
  cdur = 300 + rndi(600);
}

static void tick() {
  tc++;
  if (k1 != bt) build();
  // the sky: a cloud now and then, and the leaves above trembling in calm and stirring spells
  if (cwait > 0) {
    cwait--;
    if (cloud > 0) cloud -= 2;
  } else if (cdur > 0) {
    cdur--;
    if (cloud < 256) cloud += 2;
  } else newCloud();
  if (cloud < 0) cloud = 0;
  if (cloud > 256) cloud = 256;
  sun = 256 - ((cloud * 170) >> 8);
  sw1 += 3047000u;  // 47 s
  sw2 += 1724000u;  // 83 s
  trem = 96 + ((SIN[sw1 >> 20] + SIN[sw2 >> 20] + 32768) >> 8);
  // a branch shifts now and then, and a fleck slides off to lie somewhere else
  if (--bwait <= 0) {
    bwait = 750 + rndi(1500);
    const int32_t f = rndi(nf);
    FTX[f] = 64 + rndi(W * 16 - 128);
    FTY[f] = 96 + rndi(H * 16 - 192);
  }
  for (int32_t f = 0; f < NFM; f++) {
    // each gap's light wanders over the leaf, turning back at its edges
    FVX[f] += rndi(4281) - 2140 - (FVX[f] >> 10);
    FVY[f] += rndi(4281) - 2140 - (FVY[f] >> 10);
    FSX[f] += FVX[f];
    FSY[f] += FVY[f];
    FTX[f] += FSX[f] >> 16;
    FTY[f] += FSY[f] >> 16;
    FSX[f] &= 65535;
    FSY[f] &= 65535;
    if (FTX[f] < 64) {
      FTX[f] = 64;
      if (FVX[f] < 0) FVX[f] = -FVX[f];
    } else if (FTX[f] > W * 16 - 64) {
      FTX[f] = W * 16 - 64;
      if (FVX[f] > 0) FVX[f] = -FVX[f];
    }
    if (FTY[f] < 96) {
      FTY[f] = 96;
      if (FVY[f] < 0) FVY[f] = -FVY[f];
    } else if (FTY[f] > H * 16 - 96) {
      FTY[f] = H * 16 - 96;
      if (FVY[f] > 0) FVY[f] = -FVY[f];
    }
    FBX[f] += (FTX[f] - FBX[f]) >> 5;
    FBY[f] += (FTY[f] - FBY[f]) >> 5;
    FPX[f] += (uint32_t)FWX[f];
    FPY[f] += (uint32_t)FWY[f];
    FPQ[f] += (uint32_t)FWQ[f];
    const int32_t qa = (trem * 12) >> 8;
    FX[f] = FBX[f] + ((FAX[f] * SIN[FPX[f] >> 20]) >> 14) + ((qa * SIN[FPQ[f] >> 20]) >> 14);
    FY[f] = FBY[f] + ((FAY[f] * SIN[FPY[f] >> 20]) >> 14) + ((qa * COS((int32_t)(FPQ[f] >> 20))) >> 14);
    const int32_t tgt = f < nf ? sun : 0;
    FI[f] += tgt > FI[f] ? (tgt - FI[f] + 15) >> 4 : -((FI[f] - tgt + 15) >> 4);
    const int32_t r = (fr * FSC[f]) >> 8;
    FR[f] = r;
    FIR[f] = (1 << 24) / (r * r);
  }
  // the grains: each runs to the wall from light over its threshold and creeps back below it;
  // half the cells move a tick, each by two ticks' worth
  const int32_t thr = at3(THA, k3), back = at3(RTA, k3);
  const int32_t st = at3(STA, k4), bn = at3(BNA, k4);
  for (int32_t c = (int32_t)(tc & 1); c < nc; c += 2) {
    int32_t sum = 0;
    const int32_t om = st * CD[c];
    // the flecks that can reach this cell
    int32_t nl = 0;
    for (int32_t f = 0; f < NFM; f++) {
      if (FI[f] == 0) continue;
      const int32_t r = FR[f] + (FR[f] >> 2), dx = CX[c] - FX[f], dy = ((CY[c] - FY[f]) * 13) >> 4, cr = CR[c];
      if (dx > r + cr || dx < -r - cr || dy > r + cr || dy < -r - cr) continue;
      CF[nl++] = f;
    }
    for (int32_t g = 0; g < ng; g++) {
      const int32_t k = c * NGM + g;
      const int32_t L = lightAt(GX[k], GY[k], nl);
      int32_t A = 2048 + (L - thr) * 40;
      A = A < 0 ? 0 : A > 4096 ? 4096 : A;
      const int32_t a = GA[k];
      if (A > a) {
        const int32_t d = (44 * GV[k]) >> 8;
        GA[k] = (int16_t)(a + (A - a < d ? A - a : d));
      } else if (A < a) {
        const int32_t d = (back * GV[k]) >> 8;
        GA[k] = (int16_t)(a - (a - A < d ? a - A : d));
      }
      // streaming: faster along the walls than across the face, slow where it piles up
      const int32_t t = GT[k] >> 4;
      const int32_t pile = 256 + ((bn * COS((t - CP[c]) & 4095)) >> 14);
      GT[k] = (uint16_t)((GT[k] + ((((om * (1024 + ((3 * GA[k]) >> 2))) >> 11) * pile) >> 8)) & 65535);
      place(c, g);
      sum += GA[k];
    }
    CA[c] = ng > 0 ? sum / ng : 0;
  }
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &tissueK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &flecksK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &toleranceK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &cyclosisK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!tablesBuilt || !RW) return;
  k1 = knob256(tissueK, -256, 256);
  k2 = knob256(flecksK, 0, 1024);
  k3 = knob256(toleranceK, -256, 256);
  k4 = knob256(cyclosisK, -256, 256);
  const int32_t ki = (k2 + 128) >> 8;
  nf = FNC[ki];
  fr = FRA[ki];
  if (!init) {
    rs = rnd32() | 1u;
    rs ^= rnd32() & 0xffff0000u;
    if (rs == 0) rs = 1;
    for (int32_t f = 0; f < NFM; f++) {
      FBX[f] = FTX[f] = 64 + rndi(W * 16 - 128);
      FBY[f] = FTY[f] = 96 + rndi(H * 16 - 192);
      FVX[f] = rndi(32769) - 16384;
      FVY[f] = rndi(32769) - 16384;
      FAX[f] = 48 + rndi(120);
      FAY[f] = 80 + rndi(200);
      FPX[f] = rnd();
      FPY[f] = rnd();
      FPQ[f] = rnd();
      // drifts of a minute to three and a half, trembles of a third of a second to two thirds
      FWX[f] = 680000 + rndi(1024) * 1600;
      FWY[f] = 520000 + rndi(1024) * 1300;
      FWQ[f] = 210000000 + rndi(1024) * 240000;
      FSC[f] = 200 + rndi(112);
      FI[f] = f < nf ? 256 : 0;
    }
    sw1 = rnd();
    sw2 = rnd();
    bwait = 600 + rndi(900);
    newCloud();
    build();
    init = 1;
    for (int32_t t = 0; t < PRE; t++) tick();
  }
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  acc += us;
  while (acc >= TICK) {
    acc -= TICK;
    tick();
  }
}

// one cell's grains as beads, and from them how much light each of its LEDs lets through
static void restamp(int32_t c) {
  DIRTY[c] = 0;
  const int32_t x0 = BX0[c], x1 = BX1[c], y0 = BY0[c], y1 = BY1[c];
  if (x0 > x1) return;
  // where two grains overlap the nearer middle wins; GAB is all 0 outside this function
  for (int32_t g = 0; g < ng; g++) {
    const int32_t k = c * NGM + g, gx = GX[k], gy = GY[k];
    const int32_t grs = GRT[GK[k]], igs = GIR[GK[k]], gsr = GSR[GK[k]], rr = (grs * 5) >> 2;
    int32_t bx0 = (gx - rr) >> 4, bx1 = (gx + rr) >> 4, by0 = (gy - rr) >> 4, by1 = (gy + rr) >> 4;
    if (bx0 < x0) bx0 = x0;
    if (by0 < y0) by0 = y0;
    if (bx1 > x1) bx1 = x1;
    if (by1 > y1) by1 = y1;
    for (int32_t y = by0; y <= by1; y++) {
      const int32_t dy = y * 16 + 8 - gy;
      for (int32_t x = bx0; x <= bx1; x++) {
        const int32_t p = y * W + x;
        if (ID[p] != c) continue;
        const int32_t dx = x * 16 + 8 - gx;
        const int32_t q = ((dx * dx + dy * dy) * igs) >> 16;
        if (q >= 330) continue;
        // lit from the upper left: brighter on that side of the middle
        int32_t sh = GSH[q] + (((-dx - dy) * gsr) >> 16);
        sh = sh < 0 ? 0 : sh > 255 ? 255 : sh;
        const int32_t a = GAL[q];
        if (a > GAB[p] || (a == GAB[p] && sh > GSB[p])) {
          GAB[p] = (uint8_t)a;
          GSB[p] = (uint8_t)sh;
        }
      }
    }
  }
  for (int32_t y = y0; y <= y1; y++)
    for (int32_t x = x0; x <= x1; x++) {
      const int32_t p = y * W + x;
      if (ID[p] != c) continue;
      int32_t R = CLR[0], G = CLR[1], B = CLR[2];
      const int32_t a = GAB[p];
      if (a > 0) {
        GAB[p] = 0;
        const int32_t sh = GSB[p];
        R += ((GDK[0] + (((GLT[0] - GDK[0]) * sh) >> 8) - R) * a) >> 8;
        G += ((GDK[1] + (((GLT[1] - GDK[1]) * sh) >> 8) - G) * a) >> 8;
        B += ((GDK[2] + (((GLT[2] - GDK[2]) * sh) >> 8) - B) * a) >> 8;
      }
      if (WD[p] + W3[p] < jn) {
        // an air space where three cells meet
        R = (R * 50) >> 8;
        G = (G * 60) >> 8;
        B = (B * 55) >> 8;
      } else if (WD[p] < WT) {
        R = (R * 120) >> 8;
        G = (G * 140) >> 8;
        B = (B * 130) >> 8;
      }
      ALB[p * 3] = (uint8_t)((LAMP[0] * R) >> 8);
      ALB[p * 3 + 1] = (uint8_t)((LAMP[1] * G) >> 8);
      ALB[p * 3 + 2] = (uint8_t)((LAMP[2] * B) >> 8);
    }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!init || !RW) {
    for (int y = 0; y < H; y++)
      for (int x = 0; x < W; x++) PFCanvas::setPixel(x, y, 0, 0, 0);
    PFCanvas::present();
    return;
  }
  // the cells whose grains have moved, a few a frame, or all of them for a new tissue
  if (full) {
    for (int32_t c = 0; c < nc; c++) restamp(c);
    full = 0;
  } else {
    int32_t done = 0;
    const int32_t kst = KST + (k4 > 0 ? (k4 * 16) >> 8 : 0);
    for (int32_t n = 0; n < nc && done < kst; n++) {
      const int32_t c = rp;
      rp = c + 1 >= nc ? 0 : c + 1;
      if (DIRTY[c]) {
        restamp(c);
        done++;
      }
    }
  }
  for (int32_t y = 0; y < H; y++) {
    // the flecks this row crosses, and where: as far as a fleck gives any light, q under 380
    const int32_t py = y * 16 + 8;
    int32_t nr = 0, xa = W, xb = -1;
    for (int32_t f = 0; f < NFM; f++) {
      if (FI[f] == 0) continue;
      const int32_t dy = ((py - FY[f]) * 13) >> 4, dd = dy * dy, r2 = (FR[f] * FR[f] * 380) >> 8;
      if (dd >= r2) continue;
      const int32_t xs = isqrt(r2 - dd);
      RS[nr] = f;
      RX0[nr] = (FX[f] - xs) >> 4;
      RX1[nr] = (FX[f] + xs) >> 4;
      RQ[nr] = dd;
      if (RX0[nr] < xa) xa = RX0[nr];
      if (RX1[nr] > xb) xb = RX1[nr];
      nr++;
    }
    for (int32_t x = 0; x < W; x++) {
      const int32_t o = (y * W + x) * 3;
      if (x < xa || x > xb) {
        PFCanvas::setPixel(x, y, ALB[o], ALB[o + 1], ALB[o + 2]);
        continue;
      }
      int32_t L = 0;
      for (int32_t n = 0; n < nr; n++) {
        if (x < RX0[n] || x > RX1[n]) continue;
        const int32_t f = RS[n], dx = x * 16 + 8 - FX[f];
        const int32_t q = ((dx * dx + RQ[n]) * FIR[f]) >> 16;
        if (q < 1024) L += (FPROF[q] * FI[f]) >> 8;
      }
      const int32_t a = ALB[o], b = ALB[o + 1], c = ALB[o + 2];
      if (L == 0) {
        PFCanvas::setPixel(x, y, (uint8_t)a, (uint8_t)b, (uint8_t)c);
        continue;
      }
      const int32_t R = a + ((a * ((SUL[0] * L) >> 8)) >> 8);
      const int32_t G = b + ((b * ((SUL[1] * L) >> 8)) >> 8);
      const int32_t B = c + ((c * ((SUL[2] * L) >> 8)) >> 8);
      PFCanvas::setPixel(x, y, (uint8_t)(R > 255 ? 255 : R), (uint8_t)(G > 255 ? 255 : G), (uint8_t)(B > 255 ? 255 : B));
    }
  }
  PFCanvas::present();
}
}  // namespace LightShy
