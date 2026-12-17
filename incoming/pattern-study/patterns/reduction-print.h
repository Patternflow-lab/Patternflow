// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Reduction Print
// Author:  patternflow-lab
// Lineage: original, pattern round 569; the reduction linocut, printed from one block cut back between colours from the lightest ink to the darkest, and the baren rubbing and corner pull of hand printing
// Twin:    incoming/pattern-study/patterns/reduction-print.js (the JavaScript is the source of truth)
//
// The device's copy of Reduction Print, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer, and every table is built from integers so the
// JavaScript builds the same ones. The print is kept as one byte per LED, a
// bit for each colour that LED took, read through two 256-entry colour
// tables, one for each end of the blend roll. The print as it lies, with its
// relief and the paper's grain, is kept as three bytes per LED and built
// again only when a colour lands, a knob moves or the lamp crosses a step.
// A frame reads those bytes, one lamp table and, while a colour is rubbed or
// pulled, two more table entries. The block's plan and the bit bytes are
// worked out again only when a new print starts or a knob moves.
// No libm call runs after setup(), nothing is allocated after it, and the
// plan, the bytes, the kept print, the gouge noise and the lifted print come
// from PFMem, 72 KB in all.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace ReductionPrint {
const char* NAME = "Reduction Print";
const char* const KNOB_LABELS[4] = {"Motif", "Inks", "Gouge", "Register"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int NPX = W * H;
constexpr int32_t TICK = 33333;
constexpr int BX0 = 3, BX1 = 61, BY0 = 4, BY1 = 124;
constexpr int BW = BX1 - BX0, BH = BY1 - BY0;
constexpr int CXB = 32, CYB = 64;
constexpr int NLMAX = 7;
constexpr int32_t RUB = 84, PULL = 48, REST = 48, HOLD = 210, LIFT = 54;
constexpr int RH = 12, NRW = 10;
constexpr int32_t GH = 108;
constexpr int32_t ALPHA = 218;
constexpr int32_t ALPHA0 = 190;
constexpr int NPAL = 7;
static const uint8_t PAL[NPAL][9][3] = {
  {{238, 232, 218}, {220, 236, 238}, {176, 222, 230}, {112, 196, 222}, {60, 150, 210}, {36, 104, 188}, {28, 70, 156}, {34, 40, 116}, {18, 18, 56}},
  {{240, 234, 220}, {250, 232, 178}, {252, 212, 110}, {250, 170, 84}, {238, 112, 78}, {214, 56, 70}, {160, 28, 78}, {96, 18, 74}, {36, 10, 44}},
  {{232, 234, 220}, {226, 240, 196}, {196, 228, 134}, {146, 206, 104}, {78, 168, 108}, {38, 128, 110}, {20, 88, 90}, {16, 56, 70}, {10, 28, 36}},
  {{238, 232, 236}, {236, 220, 242}, {218, 186, 242}, {188, 146, 236}, {158, 98, 220}, {128, 58, 188}, {96, 30, 148}, {58, 20, 108}, {28, 10, 56}},
  {{240, 234, 226}, {250, 224, 218}, {250, 186, 186}, {240, 136, 156}, {208, 76, 128}, {60, 150, 160}, {28, 108, 128}, {20, 68, 98}, {14, 28, 48}},
  {{226, 228, 236}, {208, 218, 240}, {168, 188, 236}, {118, 138, 222}, {250, 198, 88}, {60, 78, 170}, {40, 48, 130}, {24, 28, 88}, {12, 12, 38}},
  {{236, 230, 214}, {244, 228, 196}, {234, 202, 140}, {214, 162, 92}, {188, 114, 58}, {150, 76, 42}, {106, 54, 34}, {66, 38, 30}, {26, 18, 16}},
};
static const int32_t RW[3] = {256, 176, 120};
constexpr int PH_REST = 0, PH_RUB = 1, PH_PULL = 2, PH_HOLD = 3, PH_LIFT = 4;

float motifK = 0.0f;
float inksK = 2.0f;
float gougeK = 0.0f;
float registerK = 0.06f;

static int32_t SIN[1024];
static int32_t SM[257];
static uint8_t PC[256];
static int16_t VG[1024];
static int16_t SP[1024];
static int16_t RA[160];
static int16_t CS[17];
static bool tabled = false;

static int16_t* F = nullptr;
static uint8_t* NT = nullptr;
static uint8_t* MASK = nullptr;
static uint8_t* OLD = nullptr;
static uint8_t* BR = nullptr;
static uint8_t* BG = nullptr;
static uint8_t* BB = nullptr;
static uint8_t* GB = nullptr;
static int32_t ck = -1;

static int16_t TR[256], TG[256], TB[256], OR_[256], OG_[256], OB_[256];
static int16_t TR2[256], TG2[256], TB2[256], OR2[256], OG2[256], OB2[256];
static uint16_t HIST[1024];
static int32_t thr[NLMAX + 1];
static int32_t rcx[3], rcy[3], rph[3];
static int32_t odx[NLMAX + 1], ody[NLMAX + 1], orot[NLMAX + 1], gsx[NLMAX + 1], gsy[NLMAX + 1];
static int32_t DX2[W], DY2[H], ROWJ[H];
static int32_t init = 0, acc = 0;
static int32_t k1 = 0, k2 = 512, k3 = 0, k4 = 15, nInk = 5;
static int32_t pal = 0, hs1 = 0, hs2 = 0, ns = 0, rk = 0, gc = 0, gsn = 0, gk = 0, gw = 0;
static int32_t slipK = 0, slipX = 0, slipY = 0;
static int32_t used = 0, bpal = 0, bdx = 0, bdy = 0, bsc = 0, obdx = 0, obdy = 0, obsc = 0;
static int32_t Lp = 0, phase = 0, tt = 0, len = 0, corner = 0, wet = 0, lp1 = 0, lp2 = 0, bph = 0;

static inline int32_t sinq(int32_t a) { return SIN[a & 1023]; }
static inline int32_t cosq(int32_t a) { return SIN[(a + 256) & 1023]; }
static inline uint32_t rnd32() { return esp_random(); }
static inline int32_t rndi(int32_t m) { return (int32_t)(((rnd32() >> 16) * (uint32_t)m) >> 16); }

static inline int32_t isqrt(int32_t v) {
  int32_t rr = 0, b = 1 << 30;
  while (b > v) b >>= 2;
  while (b != 0) {
    if (v >= rr + b) { v -= rr + b; rr = (rr >> 1) + b; } else rr >>= 1;
    b >>= 2;
  }
  return rr;
}

static inline uint32_t hash(int32_t x, int32_t y, int32_t s) {
  uint32_t h = (uint32_t)x * 374761393u + (uint32_t)y * 668265263u + (uint32_t)s * 1274126177u;
  h = (h ^ (h >> 13)) * 1103515245u;
  return h ^ (h >> 16);
}
static int32_t vnoise(int32_t x, int32_t y, int sh, int32_t s) {
  const int32_t cx = x >> sh, cy = y >> sh;
  const int32_t fx = SM[(x - (cx << sh)) << (8 - sh)], fy = SM[(y - (cy << sh)) << (8 - sh)];
  const int32_t a = (int32_t)(hash(cx, cy, s) & 4095), b = (int32_t)(hash(cx + 1, cy, s) & 4095);
  const int32_t c = (int32_t)(hash(cx, cy + 1, s) & 4095), d = (int32_t)(hash(cx + 1, cy + 1, s) & 4095);
  const int32_t ab = a + (((b - a) * fx) >> 8), cd = c + (((d - c) * fx) >> 8);
  return ab + (((cd - ab) * fy) >> 8);
}
static int32_t tnoise(int32_t x, int32_t y, int sh, int32_t s) {
  const int32_t cx = x >> sh, cy = y >> sh, mx = (W >> sh) - 1, my = (H >> sh) - 1;
  const int32_t fx = SM[(x - (cx << sh)) << (8 - sh)], fy = SM[(y - (cy << sh)) << (8 - sh)];
  const int32_t x0 = cx & mx, x1 = (cx + 1) & mx, y0 = cy & my, y1 = (cy + 1) & my;
  const int32_t a = (int32_t)(hash(x0, y0, s) & 4095), b = (int32_t)(hash(x1, y0, s) & 4095);
  const int32_t c = (int32_t)(hash(x0, y1, s) & 4095), d = (int32_t)(hash(x1, y1, s) & 4095);
  const int32_t ab = a + (((b - a) * fx) >> 8), cd = c + (((d - c) * fx) >> 8);
  return ab + (((cd - ab) * fy) >> 8);
}
static inline int32_t inkOf(int32_t k, int32_t n) { return (k * 7 + (n >> 1)) / n; }

static void tables() {
  for (int i = 0; i < 512; i++) {
    const int64_t v = (int64_t)i * (512 - i);
    const int32_t q = (int32_t)((v * 262144) / (1310720 - 4 * v));
    SIN[i] = q;
    SIN[i + 512] = -q;
  }
  for (int i = 0; i <= 256; i++) SM[i] = (i * i * (768 - 2 * i)) >> 16;
  for (int i = 0; i < 256; i++) { int c = 0; for (int b = i; b; b >>= 1) c += b & 1; PC[i] = (uint8_t)c; }
  for (int i = 0; i < 1024; i++) {
    VG[i] = (int16_t)(256 - (i * 46) / (i + 220));
    SP[i] = (int16_t)((90 * 1600) / (1600 + i * i));
  }
  for (int i = 0; i < 160; i++) RA[i] = (int16_t)((4096 * 40) / (40 + i));
  for (int i = 0; i <= 16; i++) CS[i] = (int16_t)(300 - ((i - 5) * (i - 5) * 3));
  tabled = true;
}

static void computeF() {
  const int32_t m = k1;
  for (int y = 0; y < H; y++) {
    for (int x = 0; x < W; x++) {
      const int32_t hl = vnoise(x, y, 4, hs1) * 2 + vnoise(x, y, 3, hs2) - 6142;
      int32_t f = hl >> 2;
      if (m < 256) {
        int32_t rp = 0;
        for (int j = 0; j < 3; j++) {
          const int32_t dx = x - rcx[j], dy = y - rcy[j];
          const int32_t d = isqrt((dx * dx + dy * dy) << 8);
          const int32_t a = RA[d >> 4];
          rp += ((((sinq(((d * rk) >> 8) + rph[j]) + 16384) >> 3) * a) >> 12) * RW[j];
        }
        rp = (((rp >> 8) * 3) >> 1) - 5000;
        if (m <= 0) f += (hl * -m + rp * (256 + m)) >> 8;
        else f += (rp * (256 - m)) >> 8;
      }
      if (m > 0) {
        const int32_t wv = vnoise(x, y, 5, hs2 ^ 0x5bd1) - 2048;
        const int32_t v = ((x * gc + y * gsn) >> 4) + ((wv * gw) >> 14) + (hl >> 5);
        const int32_t gr = sinq((v * gk) >> 8) >> 1;
        f += (gr * m) >> 8;
      }
      int32_t fi = ((f + 9216) * 57) >> 10;
      fi = fi < 0 ? 0 : fi > 1023 ? 1023 : fi;
      F[y * W + x] = (int16_t)fi;
    }
  }
}

// how much of the block is still standing under colour k of n, out of 1024: the
// first cuts take wide areas and the last colours keep a few islands, (k/(n+1))^0.6
static const int16_t QS[64] = {
  0, 0, 0, 0, 0, 0, 0, 0,
  0, 676, 0, 0, 0, 0, 0, 0,
  0, 530, 803, 0, 0, 0, 0, 0,
  0, 446, 676, 862, 0, 0, 0, 0,
  0, 390, 591, 754, 896, 0, 0, 0,
  0, 349, 530, 676, 803, 918, 0, 0,
  0, 319, 483, 616, 732, 837, 934, 0,
  0, 294, 446, 568, 676, 772, 862, 945,
};

static void computeThr() {
  for (int v = 0; v < 1024; v++) HIST[v] = 0;
  for (int y = BY0; y < BY1; y++)
    for (int x = BX0; x < BX1; x++) HIST[F[y * W + x]]++;
  const int32_t total = BW * BH;
  int32_t k = 1, cum = 0;
  for (int v = 0; v < 1024 && k <= nInk; v++) {
    cum += HIST[v];
    while (k <= nInk && cum * 1024 >= total * QS[nInk * 8 + k]) { thr[k] = v; k++; }
  }
  while (k <= nInk) { thr[k] = 1023; k++; }
}

static void computeMask() {
  const int32_t g = k3 + 256, c = 512 - g;
  const int32_t amp = 8 + ((g * 120) >> 9);
  const int32_t sc = 448 - ((g * 320) >> 9);
  const int32_t cw = 30 + ((g * 150) >> 9);
  const int32_t fleck = 300 - ((g * 100) >> 9);
  const int32_t e1 = c >> 1, e2 = (c - 128) >> 1, e3 = (c - 256) >> 1;
  const int32_t reg = k4 + 256;
  const int32_t ra = (((reg * reg) >> 9) * reg * 3) >> 13;
  int32_t OX[8] = {0}, OY[8] = {0}, RT[8] = {0};
  for (int k = 0; k <= nInk; k++) {
    OX[k] = (odx[k] * ra) >> 8;
    OY[k] = (ody[k] * ra) >> 8;
    RT[k] = (orot[k] * ra * 6) >> 8;
    if (k > 0 && k == slipK) { OX[k] += slipX; OY[k] += slipY; }
  }
  for (int y = 0; y < H; y++) {
    for (int x = 0; x < W; x++) {
      int32_t m = 0;
      for (int k = 0; k <= nInk; k++) {
        const int32_t X4 = x * 16 - OX[k] + (((y - CYB) * RT[k]) >> 10);
        const int32_t Y4 = y * 16 - OY[k] - (((x - CXB) * RT[k]) >> 10);
        const int32_t bx = (X4 + 8) >> 4, by = (Y4 + 8) >> 4;
        if (bx < BX0 || bx >= BX1 || by < BY0 || by >= BY1) continue;
        if (k == 0) { m |= 1; continue; }
        const int32_t fv = F[by * W + bx];
        const int32_t nx = (((bx * sc) >> 8) + gsx[k]) & 63, ny = (((by * sc) >> 8) + gsy[k]) & 127;
        const int32_t fe = fv + ((((int32_t)NT[ny * W + nx] - 128) * amp) >> 7);
        const int32_t t = thr[k];
        if (fe > t) m |= 1 << k;
        else {
          const int32_t d = t - fe;
          if (d < cw && NT[((ny + 64) & 127) * W + ((nx + 32) & 63)] > fleck) m |= 1 << k;
          else if (d >= 68 && d < 290) {
            const int32_t j = (d - 68) / 74, o = d - 68 - j * 74;
            if (o < 40) {
              const int32_t n3 = NT[((ny + 32) & 127) * W + ((nx + 16) & 63)];
              if (n3 < (j == 0 ? e1 : j == 1 ? e2 : e3)) m |= 1 << k;
            }
          }
        }
      }
      MASK[y * W + x] = (uint8_t)m;
    }
  }
  ck = -1;
}

static void buildT() {
  for (int v = 0; v < 2; v++) {
    const uint8_t* c1 = PAL[v ? bpal : pal][1 + inkOf(1, nInk) + (v ? 2 : 0)];
    int16_t* tr = v ? TR2 : TR;
    int16_t* tg = v ? TG2 : TG;
    int16_t* tb = v ? TB2 : TB;
    for (int m = 0; m < 256; m++) {
      int32_t r = PAL[pal][0][0], g = PAL[pal][0][1], b = PAL[pal][0][2];
      for (int k = 0; k <= nInk; k++) {
        if (!(m & (1 << k))) continue;
        const uint8_t* c = k == 0 ? PAL[pal][1] : k == 1 ? c1 : PAL[pal][1 + inkOf(k, nInk)];
        const int32_t a = k == 0 ? ALPHA0 : ALPHA;
        r += ((c[0] - r) * a) >> 8;
        g += ((c[1] - g) * a) >> 8;
        b += ((c[2] - b) * a) >> 8;
      }
      tr[m] = (int16_t)r; tg[m] = (int16_t)g; tb[m] = (int16_t)b;
    }
  }
  ck = -1;
}

static void buildNT() {
  for (int y = 0; y < H; y++)
    for (int x = 0; x < W; x++) {
      const int32_t v = tnoise(x, y, 3, ns) * 3 + tnoise(x, y, 2, ns + 7);
      NT[y * W + x] = (uint8_t)(v >> 6);
    }
}

static void newEdition() {
  used |= 1 << pal;
  if (used == (1 << NPAL) - 1) used = 1 << pal;
  int32_t pick = rndi(NPAL - PC[used]);
  for (int q = 0; q < NPAL; q++) {
    if (used & (1 << q)) continue;
    if (pick == 0) { pal = q; break; }
    pick--;
  }
  hs1 = (int32_t)rnd32();
  hs2 = (int32_t)rnd32();
  ns = (int32_t)(rnd32() & 65535);
  for (int j = 0; j < 3; j++) {
    rcx[j] = BX0 + 6 + rndi(BW - 12);
    rcy[j] = BY0 + 8 + rndi(BH - 16);
    rph[j] = rndi(1024);
  }
  rk = 16384 / (11 + rndi(7));
  const int32_t ga = rndi(1024);
  gc = cosq(ga) >> 6;
  gsn = sinq(ga) >> 6;
  gk = 16384 / (14 + rndi(9));
  gw = 1500 + rndi(1500);
  for (int k = 0; k <= NLMAX; k++) {
    odx[k] = rndi(513) - 256;
    ody[k] = rndi(513) - 256;
    orot[k] = rndi(513) - 256;
    gsx[k] = rndi(64);
    gsy[k] = rndi(128);
  }
  const int32_t slip = rndi(5);
  slipK = slip == 0 ? 2 + rndi(6) : 0;
  const int32_t sx = rndi(2) ? 1 : -1;
  slipX = sx * (80 + rndi(48));
  const int32_t sy = rndi(2) ? 1 : -1;
  slipY = sy * (32 + rndi(48));
  bpal = (pal + 1 + rndi(NPAL - 1)) % NPAL;
  const int32_t ba = rndi(1024);
  bdx = cosq(ba) >> 6;
  bdy = sinq(ba) >> 6;
  const int32_t hl = (((bdx < 0 ? -bdx : bdx) * (BW >> 1) + (bdy < 0 ? -bdy : bdy) * (BH >> 1)) >> 8) + 1;
  bsc = (160 << 8) / hl;
  buildNT();
  computeF();
  computeThr();
  computeMask();
  buildT();
}

static void tick() {
  tt++;
  lp1 = (lp1 + 23) & 65535;
  lp2 = (lp2 + 37) & 65535;
  bph = (bph + 92) & 1023;
  if (wet > 0) wet--;
  if (phase == PH_REST) {
    if (tt >= len) {
      tt = 0;
      phase = Lp < nInk ? PH_RUB : PH_HOLD;
    }
  } else if (phase == PH_RUB) {
    if (tt >= RUB) { tt = 0; phase = PH_PULL; corner = rndi(4); }
  } else if (phase == PH_PULL) {
    if (tt >= PULL) {
      tt = 0;
      Lp++;
      wet = 300;
      phase = PH_REST;
      len = REST + rndi(60);
    }
  } else if (phase == PH_HOLD) {
    if (Lp < nInk) { tt = 0; phase = PH_REST; len = 20; }
    else if (tt >= HOLD) {
      const int32_t vis = (2 << Lp) - 1;
      for (int i = 0; i < NPX; i++) OLD[i] = (uint8_t)(MASK[i] & vis);
      for (int m = 0; m < 256; m++) { OR_[m] = TR[m]; OG_[m] = TG[m]; OB_[m] = TB[m]; }
      for (int m = 0; m < 256; m++) { OR2[m] = TR2[m]; OG2[m] = TG2[m]; OB2[m] = TB2[m]; }
      obdx = bdx; obdy = bdy; obsc = bsc;
      newEdition();
      Lp = 2;
      wet = 0;
      tt = 0;
      phase = PH_LIFT;
      corner = rndi(4);
    }
  } else if (phase == PH_LIFT) {
    if (tt >= LIFT) { tt = 0; phase = PH_REST; len = REST + rndi(60); }
  }
}

static bool ready() { return F && NT && MASK && OLD && BR && BG && BB && GB; }

static void reset() {
  init = 0; acc = 0; Lp = 0; phase = 0; tt = 0; len = 0; wet = 0; ck = -1;
}

void setup() {
  if (!F) F = (int16_t*)PFMem::alloc(NPX * 2);
  if (!NT) NT = (uint8_t*)PFMem::alloc(NPX);
  if (!MASK) MASK = (uint8_t*)PFMem::alloc(NPX);
  if (!OLD) OLD = (uint8_t*)PFMem::alloc(NPX);
  if (!BR) BR = (uint8_t*)PFMem::alloc(NPX);
  if (!BG) BG = (uint8_t*)PFMem::alloc(NPX);
  if (!BB) BB = (uint8_t*)PFMem::alloc(NPX);
  if (!GB) GB = (uint8_t*)PFMem::alloc(NPX);
  if (!ready()) return;
  if (!tabled) tables();
  reset();
}

static int32_t knob256(float v, int32_t lo, int32_t hi) {
  const int32_t qq = PFMath::ifloor(v * 256.0f);
  return qq < lo ? lo : qq > hi ? hi : qq;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &motifK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &inksK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &gougeK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &registerK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!ready()) return;
  const int32_t nk1 = knob256(motifK, -256, 256);
  const int32_t nk2 = knob256(inksK, 0, 1024);
  const int32_t nk3 = knob256(gougeK, -256, 256);
  const int32_t nk4 = knob256(registerK, -256, 256);
  int32_t n = 3 + (nk2 >> 8);
  if (n > NLMAX) n = NLMAX;
  if (!init) {
    init = 1;
    k1 = nk1; k2 = nk2; k3 = nk3; k4 = nk4; nInk = n;
    for (int y = 0; y < H; y++) ROWJ[y] = (y >= BY0 && y < BY1) ? (y - BY0) / RH : -1;
    pal = rndi(NPAL);
    used = 0;
    lp1 = (int32_t)(rnd32() & 65535);
    lp2 = (int32_t)(rnd32() & 65535);
    newEdition();
    Lp = n - 1;
    wet = 140;
    phase = PH_REST;
    tt = 0;
    len = 30;
  } else {
    const bool f = nk1 != k1, t = n != nInk, mk = nk3 != k3 || nk4 != k4;
    k1 = nk1; k2 = nk2; k3 = nk3; k4 = nk4;
    if (t) {
      Lp = (Lp * n + (nInk >> 1)) / nInk;
      if (Lp > n) Lp = n;
      nInk = n;
    }
    if (f) computeF();
    if (f || t) computeThr();
    if (f || t || mk) computeMask();
    if (t) buildT();
  }
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  acc += us;
  while (acc >= TICK) {
    acc -= TICK;
    tick();
  }
}

static void buildBase(int32_t vis, int32_t ex, int32_t ey) {
  for (int y = 0; y < H; y++) {
    const int row = y * W;
    const int yu = y > 0 ? row - W : row, yd = y < H - 1 ? row + W : row;
    const int32_t uy = (y - 64) * bdy;
    for (int x = 0; x < W; x++) {
      const int i = row + x;
      const int32_t m = MASK[i], mv = m & vis;
      int32_t r = TR[mv], g = TG[mv], b = TB[mv];
      int32_t gb = 0;
      if (m & 2) {
        gb = 128 + ((((x - 32) * bdx + uy) * bsc) >> 16);
        gb = gb < 0 ? 0 : gb > 255 ? 255 : gb;
        r += ((TR2[mv] - r) * gb) >> 8;
        g += ((TG2[mv] - g) * gb) >> 8;
        b += ((TB2[mv] - b) * gb) >> 8;
      }
      GB[i] = (uint8_t)gb;
      const int32_t ml = x > 0 ? MASK[i - 1] : m, mr = x < W - 1 ? MASK[i + 1] : m;
      const int32_t gx = PC[mr & vis] - PC[ml & vis], gy = PC[MASK[yd + x] & vis] - PC[MASK[yu + x] & vis];
      const int32_t t = (gx * ex + gy * ey) * 3 + (((int32_t)NT[i] - 128) >> 5);
      r += t; g += t; b += t;
      BR[i] = (uint8_t)(r < 0 ? 0 : r > 255 ? 255 : r);
      BG[i] = (uint8_t)(g < 0 ? 0 : g > 255 ? 255 : g);
      BB[i] = (uint8_t)(b < 0 ? 0 : b > 255 ? 255 : b);
    }
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!ready() || !init) {
    for (int y = 0; y < FRAME_H; y++)
      for (int x = 0; x < FRAME_W; x++) PFCanvas::setPixel(x, y, 0, 0, 0);
    PFCanvas::present();
    return;
  }
  const int32_t lx = 32 + ((sinq(lp1 >> 6) * 44) >> 14), ly = 64 + ((sinq(lp2 >> 6) * 84) >> 14);
  for (int x = 0; x < W; x++) { const int32_t d = x - lx; DX2[x] = d * d; }
  for (int y = 0; y < H; y++) { const int32_t d = y - ly; DY2[y] = d * d; }
  const int32_t ex = -2 + ((lx - 32) >> 4), ey = -2 + ((ly - 64) >> 4);
  const int32_t L = Lp, vis = (2 << L) - 1, kb = 2 << L, top = 1 << L;
  const int32_t key = vis | ((ex + 16) << 9) | ((ey + 16) << 14);
  if (key != ck) { buildBase(vis, ex, ey); ck = key; }
  const int32_t wt = wet > 256 ? 256 : wet;
  const int32_t ph = phase;
  int32_t bj = -1, bxq = 0, byq = 0, bdir = 1;
  if (ph == PH_RUB) {
    const int32_t pos = (tt * NRW * BW * 16) / RUB;
    bj = pos / (BW * 16);
    const int32_t al = pos - bj * BW * 16;
    bdir = (bj & 1) ? -1 : 1;
    bxq = BX0 * 16 + (bdir > 0 ? al : BW * 16 - al);
    byq = BY0 * 16 + bj * RH * 16 + RH * 8;
    bxq += (cosq(bph) * 48) >> 14;
    byq += (sinq(bph) * 32) >> 14;
  }
  int32_t ax = 1, ay = 1, p16 = 0;
  if (ph == PH_PULL || ph == PH_LIFT) {
    ax = (corner & 1) ? -1 : 1;
    ay = (corner & 2) ? -1 : 1;
    const int32_t ln = ph == PH_PULL ? PULL : LIFT;
    const int32_t u = (tt * 256) / ln;
    const int32_t e = (u * u * (768 - 2 * u)) >> 16;
    const int32_t smin = (ax > 0 ? 0 : -(W - 1)) + (ay > 0 ? 0 : -(H - 1));
    p16 = (smin - 14) * 16 + (e * (W + H + 26) * 16) / 256;
  }
  const uint8_t* P = PAL[pal][0];
  for (int y = 0; y < H; y++) {
    const int row = y * W;
    const int32_t dy2 = DY2[y], jy = ROWJ[y];
    const int32_t ouy = (y - 64) * obdy;
    for (int x = 0; x < W; x++) {
      const int i = row + x;
      const int32_t m = MASK[i];
      int32_t r = BR[i], g = BG[i], b = BB[i];
      int32_t shadow = 256;
      bool flat = false;
      if (ph == PH_RUB) {
        int32_t a = 0;
        if (jy >= 0) {
          if (jy < bj) a = GH;
          else if (jy == bj) {
            const int32_t d = (x * 16 - bxq) * bdir;
            a = d <= -32 ? GH : d < 32 ? (GH * (32 - d)) >> 6 : 0;
          }
        }
        const int32_t dxq = x * 16 + 8 - bxq, dyq = y * 16 + 8 - byq;
        const int32_t dd = dxq * dxq + dyq * dyq;
        if (dd < 9216) a = 170;
        else if (dd < 13456) shadow = 226;
        if (a > 0 && (m & kb)) {
          const int32_t mn = (m & vis) | kb, gb = GB[i];
          const int32_t nr = TR[mn] + (((TR2[mn] - TR[mn]) * gb) >> 8);
          const int32_t ng = TG[mn] + (((TG2[mn] - TG[mn]) * gb) >> 8);
          const int32_t nb = TB[mn] + (((TB2[mn] - TB[mn]) * gb) >> 8);
          r += ((nr - r) * a) >> 8;
          g += ((ng - g) * a) >> 8;
          b += ((nb - b) * a) >> 8;
        }
      } else if (ph == PH_PULL || ph == PH_LIFT) {
        const int32_t e = (ax * x + ay * y) * 16 - p16;
        if (ph == PH_PULL && (m & kb)) {
          const int32_t mn = (m & vis) | kb, gb = GB[i];
          const int32_t nr = TR[mn] + (((TR2[mn] - TR[mn]) * gb) >> 8);
          const int32_t ng = TG[mn] + (((TG2[mn] - TG[mn]) * gb) >> 8);
          const int32_t nb = TB[mn] + (((TB2[mn] - TB[mn]) * gb) >> 8);
          if (e >= 0) {
            r += ((nr - r) * GH) >> 8;
            g += ((ng - g) * GH) >> 8;
            b += ((nb - b) * GH) >> 8;
          } else {
            const int32_t pt = ((int32_t)NT[i] - 128) >> 5;
            r = nr + pt; g = ng + pt; b = nb + pt;
          }
        }
        if (ph == PH_LIFT && e >= 0) {
          const int32_t mo = OLD[i];
          r = OR_[mo]; g = OG_[mo]; b = OB_[mo];
          if (mo & 2) {
            int32_t go = 128 + ((((x - 32) * obdx + ouy) * obsc) >> 16);
            go = go < 0 ? 0 : go > 256 ? 256 : go;
            r += ((OR2[mo] - r) * go) >> 8;
            g += ((OG2[mo] - g) * go) >> 8;
            b += ((OB2[mo] - b) * go) >> 8;
          }
          const int32_t pt = ((int32_t)NT[i] - 128) >> 5;
          r += pt; g += pt; b += pt;
        } else if (e < 0 && e > -112) {
          const int32_t c = CS[(-e * 37) >> 8];
          r = (P[0] * c) >> 8; g = (P[1] * c) >> 8; b = (P[2] * c) >> 8;
          flat = true;
        } else if (e <= -112 && e > -208) shadow = 170 + (((-112 - e) * 229) >> 8);
      }
      const int32_t dq = DX2[x] + dy2;
      const int32_t v = (VG[(dq >> 6) > 1023 ? 1023 : (dq >> 6)] * shadow) >> 8;
      r = (r * v) >> 8; g = (g * v) >> 8; b = (b * v) >> 8;
      if (wt && (m & top) && !flat) {
        const int32_t sp = (SP[(dq >> 4) > 1023 ? 1023 : (dq >> 4)] * wt) >> 8;
        r += sp; g += sp; b += (sp * 230) >> 8;
      }
      r = r < 0 ? 0 : r > 255 ? 255 : r;
      g = g < 0 ? 0 : g > 255 ? 255 : g;
      b = b < 0 ? 0 : b > 255 ? 255 : b;
      PFCanvas::setPixel(x, y, (uint8_t)r, (uint8_t)g, (uint8_t)b);
    }
  }
  PFCanvas::present();
}

}  // namespace ReductionPrint
