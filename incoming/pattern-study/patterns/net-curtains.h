// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Net Curtains
// Author:  patternflow-lab
// Lineage: original, pattern round 550; the moire of two nearly equal meshes, whose fringes move by the slip between the meshes times the pitch over the pitch difference
// Twin:    incoming/pattern-study/patterns/net-curtains.js (the JavaScript is the source of truth)
//
// The device's copy of Net Curtains, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer, and every table is built from integers so the
// JavaScript builds the same ones. A frame works out the slip between the two
// nets on a grid of 561 nodes four LEDs apart: at each, three travelling
// waves and the gust's belly for the front net, one wave and a creep for the
// back net, a turn and a stretch, and the slip read along each thread
// family. An LED then steps three phases and the light across its grid cell
// (four adds), reads its fold from a 256-step table, and reads up to three
// beats from one 1024-step table, with a handful of multiplies and the
// palette. No libm call runs after setup(), nothing is allocated after it,
// and the window's shading and the grid come from PFMem.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace NetCurtains {
const char* NAME = "Net Curtains";
const char* const KNOB_LABELS[4] = {"Weave", "Folds", "Drape", "Skew"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int NPX = W * H;
constexpr int32_t TICK = 33333;
constexpr int WARM = 300;
constexpr int GW = 17, GH = 33, GN = GW * GH;
constexpr int32_t KB = 6400;
constexpr int32_t MU = 1573;
constexpr int32_t TWID = 307;
constexpr int32_t FLOOR = 64;
constexpr int32_t FB = 176;
constexpr int32_t ROD = 2, HEAD = 7, HEM0 = 121, HEMW = 640;
static const int32_t NF[5] = {0, 3, 5, 7, 9};
constexpr int32_t GA = 240, GS = 84;
static const int32_t WLX[3] = {150, 70, 41}, WLY[3] = {240, -180, 95}, WMHZ[3] = {130, 210, 370};
static const int32_t WAX[3] = {410, 230, 115}, WAY[3] = {128, 90, 51};

// knobs, opening where the Lab opens them
float weaveK = 0.0f;
float foldsK = 2.0f;
float drapeK = 0.0f;
float skewK = 0.06f;

static int32_t SIN[1024];
static int16_t SM[256];
static int16_t AT[1024];
static int16_t GAUSS[1024];
static int16_t FOLD[256], FSH[256];
static int16_t HANG[H + 4];
static uint8_t PW[256 * 3], PC[256 * 3];
static bool tabled = false;

static uint16_t* BAR = nullptr;
static int32_t* D1 = nullptr;
static int32_t* D2 = nullptr;
static int32_t* D3 = nullptr;
static int32_t* LG = nullptr;

static int32_t R1[GW], R2[GW], R3[GW], RL[GW];
static int32_t E1[GW], E2[GW], E3[GW], EL[GW];
static int32_t GSX[GW], GSY[GH];
static int32_t HEMQ[W], HG[GW], SH[H + 4];
static uint8_t PAL[256 * 3];
static int16_t AF1[1024], AF2[1024], AF3[1024], LUT[257];
// the first two families together, 64 steps of each thread (T12), and the light through them (L12)
static uint8_t* T12 = nullptr;
static uint8_t* L12 = nullptr;
static int32_t FT1[256], FT2[256], FT3[256];
static int16_t SHD[256], HD[256];

static int init = 0;
static int32_t acc = 0, k1 = 0, k2 = 512, k3 = 0, k4 = 15, nf = 5, kk = -1;
static uint32_t PH[3], pb = 0, pc1 = 0, pc2 = 0, pc3 = 0, ps1 = 0, ps2 = 0, pw1 = 0, pw2 = 0, pt = 0;
static int32_t WKX[3], WKY[3], AF = 256;
static uint32_t DPH[3];
static int32_t NX[3], NY[3], WT[3], CS = 16384, SN = 0;
static int32_t gT = 0, gTar = 0, gl = 0, bx = 32 << 8, by = 80 << 8, bxT = 32 << 8, byT = 80 << 8;
static int32_t FX = 0, FY = 0, BF = 0;

static inline int32_t sinq(int32_t a) { return SIN[a & 1023]; }
static inline int32_t cosq(int32_t a) { return SIN[(a + 256) & 1023]; }
static inline int32_t clampi(int32_t v, int32_t lo, int32_t hi) { return v < lo ? lo : v > hi ? hi : v; }
static inline int32_t iabs(int32_t v) { return v < 0 ? -v : v; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }

static inline int32_t lerp(int32_t a, int32_t b, int32_t t) { return a + (((b - a) * t) >> 8); }

static inline uint32_t rnd32() { return esp_random(); }
static inline int32_t rndi(int32_t m) { return (int32_t)(((rnd32() >> 16) * (uint32_t)m) >> 16); }

static void tables() {
  for (int i = 0; i < 512; i++) {
    const int32_t v = i * (512 - i);
    const int32_t q = (int32_t)(((int64_t)v * 262144) / (1310720 - 4 * v));
    SIN[i] = q;
    SIN[i + 512] = -q;
  }
  for (int i = 0; i < 256; i++) SM[i] = (int16_t)((i * i * (768 - 2 * i)) >> 16);
  for (int i = 0; i < 1024; i++) {
    const int32_t d = i < 512 ? i : 1024 - i;
    AT[i] = (int16_t)(d < TWID ? SM[255 - (d * 255) / TWID] : 0);
  }
  {
    int64_t v = (int64_t)256 * 65536;
    for (int i = 0; i < 1024; i++) {
      GAUSS[i] = (int16_t)(v >> 16);
      v = (v * 65026) >> 16;
    }
  }
  for (int i = 0; i < 256; i++) {
    FOLD[i] = (int16_t)((SIN[(i * 4) & 1023] + (SIN[(i * 8) & 1023] >> 2)) >> 6);
    FSH[i] = (int16_t)((SIN[(i * 4 + 256) & 1023] + 16384) >> 7);
  }
  for (int y = 0; y < H + 4; y++) {
    const int32_t t = clampi(((y - HEAD) * 256) / (HEM0 - HEAD), 0, 300);
    HANG[y] = (int16_t)((((t * t) >> 8) * 154 + t * 102) >> 8);
  }
  for (int i = 0; i < 256; i++) {
    const int32_t t = (SM[i] + i) >> 1;
    const int32_t u = SM[i];
    PW[i * 3] = (uint8_t)lerp(lerp(58, 188, t), 255, u);
    PW[i * 3 + 1] = (uint8_t)lerp(lerp(50, 156, t), 240, u);
    PW[i * 3 + 2] = (uint8_t)lerp(lerp(66, 146, t), 212, u);
    PC[i * 3] = (uint8_t)lerp(lerp(44, 150, t), 228, u);
    PC[i * 3 + 1] = (uint8_t)lerp(lerp(50, 166, t), 236, u);
    PC[i * 3 + 2] = (uint8_t)lerp(lerp(66, 186, t), 244, u);
  }
  tabled = true;
}

static int32_t shade(int32_t d, int32_t half, int32_t depth) {
  const int32_t e = iabs(d) - half;
  return e <= 0 ? depth : e >= 24 ? 0 : (depth * SM[255 - (e * 255) / 24]) >> 8;
}

// the window behind: Q8 of the light, with the transom, the mullion and the frame's sides softened by the nets
static void window() {
  for (int y = 0; y < H; y++)
    for (int x = 0; x < W; x++) {
      const int32_t fx = x * 16 + 8, fy = y * 16 + 8;
      int32_t s = shade(fy - 45 * 16, 20, 120);
      if (fy > 45 * 16) s = imax(s, shade(fx - 32 * 16, 16, 110));
      s = imax(s, imax(shade(fx - 4, 12, 90), shade(fx - 1020, 12, 90)));
      BAR[y * W + x] = (uint16_t)(256 - s);
    }
}

// the knobs into the cloth: the threads' directions, the waves, the turn of the front net
static void knobs() {
  const int32_t key = ((k1 + 256) * 1031 + k3 + 256) * 1031 + k4 + 256;
  if (key == kk) return;
  kk = key;
  const int32_t w = k1;
  int32_t a2, a3;
  WT[0] = 256;
  if (w <= 0) {
    a2 = 256;
    a3 = 256;
    WT[1] = 256 + w;
    WT[2] = 0;
  } else {
    a2 = 256 - ((w * 85) >> 8);
    a3 = 512 - a2;
    WT[1] = 256;
    WT[2] = w;
  }
  NX[0] = 16384;
  NY[0] = 0;
  NX[1] = cosq(a2);
  NY[1] = sinq(a2);
  NX[2] = cosq(a3);
  NY[2] = sinq(a3);
  int32_t tmin = 256;
  for (int j = 0; j < 3; j++) tmin = (tmin * (256 - ((WT[j] * (256 - FB)) >> 8))) >> 8;
  const int32_t nrm = 65536 / (256 - tmin);
  for (int i = 0; i < 1024; i++) {
    const int32_t c = ((256 - FB) * (256 - AT[i])) >> 8;
    AF1[i] = (int16_t)(256 - c);
    AF2[i] = (int16_t)(256 - ((WT[1] * c) >> 8));
    AF3[i] = (int16_t)(256 - ((WT[2] * c) >> 8));
  }
  for (int32_t t = 0; t <= 256; t++) LUT[t] = (int16_t)(FLOOR + (((256 - FLOOR) * (((t - tmin) * nrm) >> 8)) >> 8));
  for (int i = 0; i < 64; i++) {
    for (int j = 0; j < 64; j++) {
      const int32_t t = (AF1[i * 16 + 8] * AF2[j * 16 + 8]) >> 8, l = LUT[t];
      const int k = (i << 6) | j;
      T12[k] = (uint8_t)(t > 255 ? 255 : t);
      L12[k] = (uint8_t)(l > 255 ? 255 : l);
    }
  }
  const int32_t ls = 256 - ((k3 * 96) >> 8), fs = 256 + ((k3 * 100) >> 8);
  for (int i = 0; i < 3; i++) {
    WKX[i] = ((262144 / WLX[i]) * 256) / ls;
    WKY[i] = ((262144 / WLY[i]) * 256) / ls;
    DPH[i] = (uint32_t)(((WMHZ[i] * 143165) >> 8) * fs);
  }
  AF = 256 + ((k3 * 64) >> 8);
  const int32_t th = 900 + k4 * 16;
  const int32_t th2 = (th * th) >> 16;
  const int32_t s16 = th - ((th2 * th) >> 16) / 6;
  const int32_t c16 = 65536 - (th2 >> 1) + ((th2 * th2) >> 16) / 24;
  CS = c16 >> 2;
  SN = s16 >> 2;
}

static void tick() {
  if (--gT <= 0) {
    const bool big = rndi(5) == 0;
    gTar = big ? 300 + rndi(120) : 60 + rndi(150);
    gT = 120 + rndi(300);
    if (big || rndi(2) == 0) {
      bxT = (12 + rndi(40)) << 8;
      byT = (44 + rndi(60)) << 8;
    }
  }
  gTar = (gTar * 250) >> 8;
  gl += (gTar - gl) >> 4;
  bx += (bxT - bx) >> 5;
  by += (byT - by) >> 5;
  for (int i = 0; i < 3; i++) PH[i] += DPH[i];
  pb += 7158279u;
  pc1 += 1389957u;
  pc2 += 872961u;
  pc3 += 614445u;
  ps1 += 948116u;
  ps2 += 614445u;
  pw1 += 3491843u;
  pw2 += 2136800u;
  pt += 349184u;
}

static void reset() {
  init = 0;
  acc = 0;
  kk = -1;
  gT = 0;
  gTar = 0;
  gl = 0;
  bx = bxT = 32 << 8;
  by = byT = 80 << 8;
}

void setup() {
  if (!tabled) tables();
  if (!BAR) {
    BAR = (uint16_t*)PFMem::alloc(NPX * 2);
    if (BAR) window();
  }
  if (!D1) D1 = (int32_t*)PFMem::alloc(GN * 4);
  if (!D2) D2 = (int32_t*)PFMem::alloc(GN * 4);
  if (!D3) D3 = (int32_t*)PFMem::alloc(GN * 4);
  if (!LG) LG = (int32_t*)PFMem::alloc(GN * 4);
  if (!T12) T12 = (uint8_t*)PFMem::alloc(4096);
  if (!L12) L12 = (uint8_t*)PFMem::alloc(4096);
  reset();
}

static bool ready() { return BAR && D1 && D2 && D3 && LG && T12 && L12; }

static int32_t knob256(float v, int32_t lo, int32_t hi) {
  const int32_t q = PFMath::ifloor(v * 256.0f);
  return q < lo ? lo : q > hi ? hi : q;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &weaveK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &foldsK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &drapeK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &skewK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!ready()) return;
  k1 = knob256(weaveK, -256, 256);
  k2 = knob256(foldsK, 0, 1024);
  k3 = knob256(drapeK, -256, 256);
  k4 = knob256(skewK, -256, 256);
  nf = NF[(k2 + 128) >> 8];
  knobs();
  if (!init) {
    init = 1;
    for (int i = 0; i < 3; i++) PH[i] = rnd32();
    pb = rnd32();
    pc1 = rnd32();
    pc2 = rnd32();
    pc3 = rnd32();
    ps1 = rnd32();
    ps2 = rnd32();
    pw1 = rnd32();
    pw2 = rnd32();
    pt = 768u << 22;
    gT = 30 + rndi(150);
    for (int t = 0; t < WARM; t++) tick();
  }
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  acc += us;
  while (acc >= TICK) {
    acc -= TICK;
    tick();
  }
}

// the front net's swing at an LED, Q8 LEDs across and down, before the hang
static int32_t AXG[3], AYG[3], PHI[3];
// this frame's swing of each wave, with the gust in it, and where each wave stands
static void waves() {
  for (int i = 0; i < 3; i++) {
    const int32_t gain = i == 0 ? 176 + gl : i == 1 ? 200 + (gl >> 1) : 220 + (gl >> 2);
    AXG[i] = (((WAX[i] * AF) >> 8) * gain) >> 8;
    AYG[i] = (((WAY[i] * AF) >> 8) * gain) >> 8;
    PHI[i] = (int32_t)(PH[i] >> 22);
  }
}
// the sum of the waves at a place, from each wave's position there, Q8 table steps
static inline void sum3(int32_t a0, int32_t a1, int32_t a2) {
  const int32_t b0 = ((a0 >> 8) + PHI[0]) & 1023, b1 = ((a1 >> 8) + PHI[1]) & 1023, b2 = ((a2 >> 8) + PHI[2]) & 1023;
  FX = ((SIN[b0] * AXG[0]) >> 14) + ((SIN[b1] * AXG[1]) >> 14) + ((SIN[b2] * AXG[2]) >> 14);
  FY = ((SIN[(b0 + 300) & 1023] * AYG[0]) >> 14) + ((SIN[(b1 + 300) & 1023] * AYG[1]) >> 14) +
       ((SIN[(b2 + 300) & 1023] * AYG[2]) >> 14);
}
static void swing(int32_t x, int32_t y) { sum3(x * WKX[0] + y * WKY[0], x * WKX[1] + y * WKY[1], x * WKX[2] + y * WKY[2]); }

// the belly a gust blows into the front net, as a scale, Q16, at a place given in Q8 LEDs
static void belly(int32_t px, int32_t py) {
  const int32_t amp = (gl * 2600) >> 8;
  if (amp == 0) {
    BF = 0;
    return;
  }
  const int32_t dx = (px - bx) >> 4, dy = (py - by) >> 4;
  const int32_t r2 = dx * dx + dy * dy;
  const int32_t gi = (r2 * 49) >> 16;
  BF = gi > 1023 ? 0 : (amp * GAUSS[gi]) >> 8;
}

// the slip between the nets on the grid, as each thread family's phase, Q16 threads, and the light behind
static void grid() {
  const int32_t pbi = (int32_t)(pb >> 22);
  const int32_t creepX = ((sinq((int32_t)(pc1 >> 22)) * 205) >> 14) + ((sinq((int32_t)(pc2 >> 22)) * 128) >> 14);
  const int32_t creepY = (sinq((int32_t)(pc3 >> 22)) * 102) >> 14;
  const int32_t sunx = (32 << 4) + ((sinq((int32_t)(ps1 >> 22)) * 288) >> 14);
  const int32_t suny = (62 << 4) + ((sinq((int32_t)(ps2 >> 22)) * 640) >> 14);
  const int32_t swell = ((sinq((int32_t)(pw1 >> 22)) * 14) >> 14) + ((sinq((int32_t)(pw2 >> 22)) * 10) >> 14);
  // the front net's turn with its larger mesh in it, Q14
  const int32_t CM = CS + ((CS * MU) >> 16), SM2 = SN + ((SN * MU) >> 16);
  // each family's normal with the thread pitch in it: Q8 LEDs of slip to Q16 threads
  const int32_t N1x = (NX[0] * KB) >> 10, N1y = (NY[0] * KB) >> 10, N2x = (NX[1] * KB) >> 10, N2y = (NY[1] * KB) >> 10;
  const int32_t N3x = (NX[2] * KB) >> 10, N3y = (NY[2] * KB) >> 10;
  const int32_t K0 = WKX[0] * 4, K1 = WKX[1] * 4, K2 = WKX[2] * 4;
  waves();
  for (int gx = 0; gx < GW; gx++) {
    const int32_t ex = gx * 64 - sunx, sg = (((ex * ex) >> 8) * 113) >> 10;
    GSX[gx] = sg > 1023 ? 0 : GAUSS[sg];
  }
  for (int gy = 0; gy < GH; gy++) {
    const int32_t ey = gy * 64 - suny, sg = (((ey * ey) >> 8) * 113) >> 10;
    GSY[gy] = sg > 1023 ? 0 : (GAUSS[sg] * 38) >> 8;
  }
  int g = 0;
  for (int gy = 0; gy < GH; gy++) {
    const int32_t y = gy * 4, h = HANG[y < H ? y : H - 1], hb = h >> 1;
    const int32_t hb77 = hb * 77, hb40 = hb * 40, lg0 = 214 + ((128 - y) >> 3) + swell, gsy = GSY[gy];
    const int32_t py = y << 8;
    int32_t a0 = y * WKY[0], a1 = y * WKY[1], a2 = y * WKY[2];
    for (int gx = 0; gx < GW; gx++, g++, a0 += K0, a1 += K1, a2 += K2) {
      const int32_t x = gx * 4;
      const int32_t px = x << 8;
      sum3(a0, a1, a2);
      belly(px, py);
      const int32_t fx = ((FX + (((px - bx) * BF) >> 16)) * h) >> 8;
      const int32_t fy = ((FY + (((py - by) * BF) >> 16)) * h) >> 8;
      const int32_t ab = (((x * 1311 + y * 1092) >> 8) + pbi) & 1023;
      const int32_t qx = px - fx, qy = py - fy;
      const int32_t sx = ((qx * CM - qy * SM2) >> 14) - px + creepX + ((SIN[ab] * hb77) >> 22);
      const int32_t sy = ((qx * SM2 + qy * CM) >> 14) - py + creepY + ((SIN[(ab + 200) & 1023] * hb40) >> 22);
      D1[g] = (N1x * sx + N1y * sy) >> 8;
      D2[g] = (N2x * sx + N2y * sy) >> 8;
      D3[g] = (N3x * sx + N3y * sy) >> 8;
      const int32_t l = lg0 + ((GSX[gx] * gsy) >> 8);
      LG[g] = l > 255 ? 255 : l < 0 ? 0 : l;
    }
  }
  for (int gx = 0; gx < GW; gx++) {
    const int32_t x = gx * 4, px = x << 8, py = HEM0 << 8;
    swing(x, HEM0);
    belly(px, py);
    HG[gx] = (HEM0 << 8) + FY - ((BF * 9) >> 4);
  }
  for (int x = 0; x < W; x++) {
    const int gx = x >> 2, f = x & 3;
    HEMQ[x] = HG[gx] + (((HG[gx + 1] - HG[gx]) * f) >> 2);
  }
  for (int gy = 0; gy < GH; gy++) {
    const int32_t y = gy * 4;
    swing(32, y);
    SH[gy] = (FX * HANG[y < H ? y : H - 1]) >> 8;
  }
  const int32_t tw = 128 + ((sinq((int32_t)(pt >> 22)) * 110) >> 14);
  for (int i = 0; i < 768; i++) PAL[i] = (uint8_t)(PW[i] + (((PC[i] - PW[i]) * tw) >> 8));
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!ready() || !init) {
    PFCanvas::present();
    return;
  }
  grid();
  const int32_t w3 = WT[2];
  const int32_t dph0 = nf * 1024, ga = nf ? GA / nf : 0, gs = nf ? GS : 0;
  {
    const int32_t FK1 = (NX[0] * KB) >> 12, FK2 = (NX[1] * KB) >> 12, FK3 = (NX[2] * KB) >> 12;
    for (int i = 0; i < 256; i++) {
      const int32_t fd = (FOLD[i] * ga) >> 8;
      FT1[i] = (fd * FK1) >> 6;
      FT2[i] = (fd * FK2) >> 6;
      FT3[i] = (fd * FK3) >> 6;
      SHD[i] = (int16_t)(256 - ((FSH[i] * gs) >> 8));
      HD[i] = (int16_t)(96 + ((FSH[i] * gs) >> 8));
    }
  }
  int32_t hemTop = HEMQ[0];
  for (int x = 1; x < W; x++)
    if (HEMQ[x] < hemTop) hemTop = HEMQ[x];
  for (int y = 0; y <= ROD; y++) {
    const int32_t v = y == 1 ? 64 : 22;
    for (int x = 0; x < W; x++) PFCanvas::setPixel(x, y, (uint8_t)v, (uint8_t)((v * 228) >> 8), (uint8_t)((v * 214) >> 8));
  }
  for (int y = ROD + 1; y < H; y++) {
    const int g0 = (y >> 2) * GW, g1 = g0 + GW;
    const int32_t fy = y & 3;
    // down a cell a quarter at a time, the steps taken afresh at each grid row
    if (fy == 0 || y == ROD + 1) {
      for (int gx = 0; gx < GW; gx++) {
        const int a = g0 + gx, b = g1 + gx;
        E1[gx] = (D1[b] - D1[a]) >> 2;
        E2[gx] = (D2[b] - D2[a]) >> 2;
        E3[gx] = (D3[b] - D3[a]) >> 2;
        EL[gx] = (LG[b] - LG[a]) >> 2;
        R1[gx] = D1[a] + E1[gx] * fy;
        R2[gx] = D2[a] + E2[gx] * fy;
        R3[gx] = D3[a] + E3[gx] * fy;
        RL[gx] = LG[a] + EL[gx] * fy;
      }
    } else {
      for (int gx = 0; gx < GW; gx++) {
        R1[gx] += E1[gx];
        R2[gx] += E2[gx];
        R3[gx] += E3[gx];
        RL[gx] += EL[gx];
      }
    }
    const int32_t sh = SH[y >> 2] + (((SH[(y >> 2) + 1] - SH[y >> 2]) * fy) >> 2);
    const int32_t dph = (dph0 * (256 - ((HANG[y] * 40) >> 8))) >> 8;
    int32_t ph = ((128 - 8192 - sh) * dph) >> 8;
    const int32_t yq = (y << 8) + 128;
    const bool head = y <= HEAD, nearHem = yq > hemTop - HEMW;
    const uint16_t* bar = BAR + y * W;
    for (int gx = 0; gx < 16; gx++) {
      int32_t v1 = R1[gx], v2 = R2[gx], v3 = R3[gx], vl = RL[gx];
      const int32_t s1 = (R1[gx + 1] - v1) >> 2, s2 = (R2[gx + 1] - v2) >> 2, s3 = (R3[gx + 1] - v3) >> 2,
                    sl = (RL[gx + 1] - vl) >> 2;
      for (int k = 0; k < 4; k++) {
        const int x = gx * 4 + k;
        const int32_t L = (vl * bar[x]) >> 8;
        const int32_t fi = (ph >> 8) & 255;
        int32_t lum;
        if (head) {
          lum = (L * HD[fi]) >> 8;
        } else if (nearHem && yq > HEMQ[x]) {
          lum = (L * 132) >> 8; // below the front hem only the back net, one mesh's even grey
        } else {
          const int k = (((v1 - FT1[fi]) >> 4) & 4032) | (((v2 - FT2[fi]) >> 10) & 63);
          const int32_t m = w3 ? LUT[(T12[k] * AF3[((v3 - FT3[fi]) >> 6) & 1023]) >> 8] : L12[k];
          lum = (((L * m) >> 8) * SHD[fi]) >> 8;
          if (nearHem && yq > HEMQ[x] - HEMW) lum = (lum * 150) >> 8;
        }
        const int q = (lum > 255 ? 255 : lum) * 3;
        PFCanvas::setPixel(x, y, PAL[q], PAL[q + 1], PAL[q + 2]);
        v1 += s1;
        v2 += s2;
        v3 += s3;
        vl += sl;
        ph += dph;
      }
    }
  }
  PFCanvas::present();
}

}  // namespace NetCurtains
