// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Stadium Effect
// Author:  patternflow-lab
// Lineage: The stadium effect, the pilots' name for the eye of a strong hurricane seen from inside, where the eyewall leans outward with height like the stands of an arena (the name is from the reconnaissance flights; from memory), with the mesovortices that circle the inner edge of such an eyewall; original, pattern round 382
// Twin:    incoming/pattern-study/patterns/stadium-effect.js (the JavaScript is the source of truth)
//
// The device's copy of Stadium Effect, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. setup() cuts the panel into polar coordinates once, with no libm: for
// every LED the distance from the middle of the eye and the angle round it,
// packed in one 32-bit word, and a 128 by 128 cloud tile that carries the
// slope of the cloud beside its density. A frame first works out, for each of
// 256 angles round the ring, how the sun lights the wall, how the near and the
// far terraces are pushed in and out by sums of sines and where the vortices
// notch the rim, and for each of 470 quarter-LED radii which terrace it falls
// in, how far across, and which tile row it reads. It then shades one LED in
// three, on a slanted lattice that steps along each frame, and shows the other
// two thirds as they were one or two frames ago; while lightning is up it
// shades them all. A shaded LED does one packed read, two table reads that
// push its radius by the waves, two tile reads blended along the ring and a
// colour from a 256-step table. No libm call runs after setup() and nothing is
// allocated. PFMem gives 128.5 KB (positions 32, cloud tile 64.5, last colours
// 32) and the statics come to 23.5 KB. The clocks are 32-bit integers that
// wrap by themselves.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace StadiumEffect {
const char* NAME = "Stadium Effect";
const char* const KNOB_LABELS[4] = {"Flare", "Tiers", "Sun", "Churn"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int NPX = FRAME_W * FRAME_H;
constexpr int TW = 128;
constexpr int TS = 129;  // a tile row's stride: its first cell is repeated at the end so a read one along the ring never wraps
constexpr int TBL = 470;  // radius cells of a quarter LED, out past the corners of the panel and the most the waves can push them
constexpr int ARQ = 470;  // the wave and haze tables run as far

// knobs, opening where the Lab opens them
float flareK = 0.0f;
float tiersK = 2.0f;
float sunK = 0.0f;
float churnK = 0.06f;

int16_t SIN[1024];   // Q14, 1024 steps a turn
uint8_t ATN[1025];   // the arctangent, 0 to 128 for a ratio of 0 to 1 in Q10
uint8_t GVT[64];     // a bump 64 cells wide, for the vortices' notches and the lightning's sector
int16_t A1[ARQ];     // how much the near waves bend the wall at each radius, Q8
int16_t A2[ARQ];     // how much the far waves do
int16_t DEP[ARQ];    // how much haze lies over each radius, Q8
uint8_t FACE[256];   // the body of a terrace from its inner edge to its outer
uint8_t LIP[256];    // the bright lip along its inner edge
uint8_t GL[1024];    // the sun and its halo by squared distance, steps of 2
uint8_t TT0[32];     // each terrace's own tone
uint8_t ENV[128];    // a bolt's three flashes, 4 ms a step
uint8_t STK[256];    // shafts of rain, by angle round the ring
int16_t RW1[256];    // how the near terraces are pushed in or out round the ring, sixteenths of a LED
int16_t RW2[256];    // and the far ones
int16_t EXPO[256];   // how well the sun lights the wall at each angle, Q8
int16_t RIMG[256];   // the silver on the rim, by angle
int16_t LR[256];     // the sun along the radius, signed Q8
int16_t LT[256];     // and along the ring
int16_t FLJ[256];    // a bolt's glow round the ring
int16_t FLR[TBL];    // and along the radius
uint8_t KND[TBL];    // what each radius cell is: 0 sky, 1 the rim terrace, 2 any other
int16_t FTB[TBL];    // for a terrace the tone of its face at that radius, for the sky how far out
uint8_t LPB[TBL];    // the lip along a terrace's inner edge at that radius
uint16_t TRW[TBL];   // the row of the cloud tile that radius reads, already times 128
uint8_t SWT[TBL];    // how much rain hangs at that radius
uint32_t GLW[228];   // the sun's halo on the wall, three channels in one word
int16_t TTF[32];
int16_t CUR[TBL];    // how far each radius's cloud has slid round
uint32_t WC[256];    // wall colour by brightness, red, green and blue ten bits apart
int16_t SR[256];     // sky colour by how far out toward the rim
int16_t SG[256];
int16_t SB[256];
int32_t DX2[FRAME_W];

static const int M1[6] = {2, 3, 5, 8, 13, 21};
static const int AM1[6] = {22, 18, 14, 10, 7, 5};
static const int RT1[6] = {1380, 2210, 1670, 2950, 3790, 1130};
static const int M2[5] = {1, 2, 4, 6, 11};
static const int AM2[5] = {40, 30, 22, 16, 10};
static const int RT2[5] = {920, 1480, 1210, 1830, 2480};

static const int WDUSK[7][4] = {{0, 3, 4, 14}, {50, 38, 40, 78}, {105, 104, 96, 134}, {150, 168, 136, 140}, {195, 232, 168, 120}, {230, 255, 208, 134}, {255, 255, 240, 180}};
static const int WNOON[7][4] = {{0, 4, 6, 18}, {50, 40, 50, 92}, {105, 108, 118, 166}, {150, 160, 170, 205}, {195, 212, 216, 236}, {230, 244, 244, 250}, {255, 255, 255, 255}};
static const int SDUSK[4][4] = {{0, 6, 10, 40}, {110, 22, 40, 110}, {200, 70, 100, 190}, {255, 160, 170, 225}};
static const int SNOON[4][4] = {{0, 12, 36, 120}, {110, 36, 90, 200}, {200, 96, 156, 235}, {255, 190, 215, 248}};

static uint32_t* PIX = nullptr;   // each LED's distance from the middle of the eye in sixteenths of a LED (high bits) and its angle, 1024 a turn (low 10 bits)
static uint32_t* TILE = nullptr;  // cloud: density in the low byte, then its slope along the radius and round the ring
static uint32_t* FB = nullptr;    // the colour each LED last got, three bytes, 0 where it stayed dark

static uint32_t rs = 1u;
static uint32_t rnd() {
  rs ^= rs << 13;
  rs ^= rs >> 17;
  rs ^= rs << 5;
  return rs;
}

// state
bool built = false;
bool fbv = false;
int ph = 0;
uint32_t tms = 0u, tr = 0u;
int roll = 0;
int vq[5] = {0, 0, 0, 0, 0};
int sk = -1, sg = 256;
int ev = 0, evc = 0, evj = 0, evr = 0, eve = 0;
uint32_t evt = 0u;
int sunX = 504, sunY = 712;
int R16 = 352, vsc = 128;

static int CR = 0, CG = 0, CB = 0;

static uint32_t hashv(int x, int y, int s) {
  uint32_t h = (uint32_t)x * 0x27d4eb2du ^ (uint32_t)y * 0x165667b1u ^ (uint32_t)s * 0x9e3779b1u;
  h = (h ^ (h >> 15)) * 0x85ebca6bu;
  h = (h ^ (h >> 13)) * 0xc2b2ae35u;
  return h ^ (h >> 16);
}

// value noise on a torus of PX by PY cells, 0 to 255
static int vnoise(int tx, int ty, int PX, int PY, int s) {
  const int gx = tx * PX, gy = ty * PY;
  const int ix = gx >> 8, iy = gy >> 8;
  int fx = gx & 255, fy = gy & 255;
  fx = (fx * fx * (768 - 2 * fx)) >> 16;
  fy = (fy * fy * (768 - 2 * fy)) >> 16;
  const int ix1 = ix + 1 == PX ? 0 : ix + 1;
  const int iy1 = iy + 1 == PY ? 0 : iy + 1;
  const int a = (int)(hashv(ix, iy, s) & 255u), b = (int)(hashv(ix1, iy, s) & 255u);
  const int c = (int)(hashv(ix, iy1, s) & 255u), d = (int)(hashv(ix1, iy1, s) & 255u);
  const int top = a * (256 - fx) + b * fx;
  const int bot = c * (256 - fx) + d * fx;
  return (top * (256 - fy) + bot * fy) >> 16;
}

static int isqrt(int v) {
  int r = 0;
  while ((r + 1) * (r + 1) <= v) r++;
  return r;
}

// the angle of (dx, dy) in 1024 steps a turn, 0 along +x and growing toward +y
static int atan2q(int dy, int dx) {
  const int ax = dx < 0 ? -dx : dx, ay = dy < 0 ? -dy : dy;
  if (ax == 0 && ay == 0) return 0;
  const int a = ax < ay ? ax : ay, b = ax < ay ? ay : ax;
  int ang = ATN[(a << 10) / b];
  if (ay > ax) ang = 256 - ang;
  if (dx < 0) ang = 512 - ang;
  if (dy < 0) ang = (1024 - ang) & 1023;
  return ang;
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

static void buildTile() {
  // density first, in the low byte of the tile; the slopes are cut from it in place
  for (int ty = 0; ty < TW; ty++) {
    for (int tx = 0; tx < TW; tx++) {
      const int x = tx * 2, y = ty * 2;
      const int n = (vnoise(x, y, 4, 3, 31) * 8 + vnoise(x, y, 8, 6, 32) * 5 + vnoise(x, y, 16, 12, 33) * 3 + vnoise(x, y, 32, 24, 34) * 2) / 18;
      TILE[ty * TS + tx] = (uint32_t)n;
    }
  }
  for (int ty = 0; ty < TW; ty++) {
    for (int tx = 0; tx < TW; tx++) {
      const int dr = (int)(TILE[((ty + 1) & 127) * TS + tx] & 255u) - (int)(TILE[((ty - 1) & 127) * TS + tx] & 255u);
      const int dt = (int)(TILE[ty * TS + ((tx + 1) & 127)] & 255u) - (int)(TILE[ty * TS + ((tx - 1) & 127)] & 255u);
      int gr = 128 + dr * 3;
      int gt = 128 + dt * 3;
      gr = gr < 0 ? 0 : gr > 255 ? 255 : gr;
      gt = gt < 0 ? 0 : gt > 255 ? 255 : gt;
      // the slopes are kept as signed bytes, 128 taken off
      TILE[ty * TS + tx] |= ((uint32_t)((gr - 128) & 255) << 8) | ((uint32_t)((gt - 128) & 255) << 16);
    }
    TILE[ty * TS + TW] = TILE[ty * TS];
  }
}

static void buildTables() {
  for (int i = 0; i <= 1024; i++) {
    const int t = 1024 - i;
    const int inner = 131072 + ((45558 * t) >> 10);
    ATN[i] = (uint8_t)((uint32_t)(i * inner) >> 20);
  }
  for (int y = 0; y < FRAME_H; y++) {
    for (int x = 0; x < FRAME_W; x++) {
      const int dx2 = 2 * x - 63, dy2 = 2 * y - 89;
      const int rho = isqrt((dx2 * dx2 + dy2 * dy2) * 64);
      const int phi = atan2q(dy2, dx2);
      PIX[y * FRAME_W + x] = ((uint32_t)rho << 10) | (uint32_t)phi;
    }
  }
  for (int d = 0; d < 64; d++) {
    const int u = 4096 - d * d;
    const int v = u <= 0 ? 0 : (u * u) >> 16;
    GVT[d] = (uint8_t)(v > 255 ? 255 : v);
  }
  for (int i = 0; i < ARQ; i++) {
    const int led = i >> 2;
    A1[i] = (int16_t)(led < 8 ? 0 : led < 20 ? ((i - 32) * 256) / 48 : led <= 34 ? 256 : led >= 80 ? 110 : 256 - ((led - 34) * 146) / 46);
    A2[i] = (int16_t)(led <= 14 ? 0 : led >= 62 ? 256 : ((led - 14) * 256) / 48);
    DEP[i] = (int16_t)(led <= 22 ? 256 : led >= 82 ? 178 : 256 - ((led - 22) * 78) / 60);
  }
  for (int f = 0; f < 256; f++) {
    FACE[f] = (uint8_t)(250 - ((f * 215) >> 8));
    const int l = f >= 96 ? 0 : 96 - f;
    LIP[f] = (uint8_t)((l * l * 255) / 9216);
  }
  for (int i = 0; i < 1024; i++) {
    const int d2 = i * 2;
    int disc = 0;
    if (d2 < 5) disc = 255;
    else if (d2 < 16) disc = ((16 - d2) * 255) / 11;
    const int halo = (255 * 700) / (700 + d2 * 7);
    const int g = disc + ((halo * halo) >> 9);
    GL[i] = (uint8_t)(g > 255 ? 255 : g);
  }
  for (int i = 0; i < 228; i++) {
    const int gl = GL[i] >> 1;
    GLW[i] = (uint32_t)((gl * 255) >> 8) | ((uint32_t)((gl * 236) >> 8) << 10) | ((uint32_t)((gl * 190) >> 8) << 20);
  }
  for (int q = 0; q < TBL; q++) SWT[q] = (uint8_t)(q < 100 ? 0 : q > 240 ? 80 : ((q - 100) * 80) / 140);
  for (int k = 0; k < 32; k++) TT0[k] = (uint8_t)(150 + (int)(rnd() % 106u));
  for (int i = 0; i < 256; i++) {
    const int n = (int)(hashv(i >> 1, 5, 41) & 255u);
    const int v = (n - 190) * 4;
    STK[i] = (uint8_t)(n > 190 ? (v > 255 ? 255 : v) : 0);
  }
  // three flashes of one bolt, each rising over 40 ms and dying over 160 or more, so no frame is a lone blink
  static const int P[3][4] = {{0, 10, 40, 255}, {32, 8, 36, 175}, {76, 10, 50, 215}};
  for (int i = 0; i < 128; i++) {
    int e = 0;
    for (int q = 0; q < 3; q++) {
      const int a = i - P[q][0];
      if (a < 0) continue;
      int w = 0;
      if (a < P[q][1]) w = (P[q][3] * a) / P[q][1];
      else if (a < P[q][1] + P[q][2]) {
        const int v = P[q][1] + P[q][2] - a;
        w = (v * v * P[q][3]) / (P[q][2] * P[q][2]);
      }
      if (w > e) e = w;
    }
    ENV[i] = (uint8_t)e;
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
  if (!PIX) PIX = (uint32_t*)PFMem::alloc((size_t)NPX * 4);
  if (!TILE) TILE = (uint32_t*)PFMem::alloc((size_t)TW * TS * 4);
  if (!FB) FB = (uint32_t*)PFMem::alloc((size_t)NPX * 4);
  if (!PIX || !TILE || !FB) return;
  rs = esp_random() | 1u;
  for (int i = 0; i < 8; i++) rnd();
  buildTables();
  buildTile();
  tms = 0u;
  tr = 0u;
  ph = 0;
  fbv = false;
  sk = -1;
  sg = 256;
  ev = 0;
  eve = 0;
  evt = 0u;
  sunX = 504;
  sunY = 712;
  R16 = 352;
  vsc = 128;
  for (int v = 0; v < 5; v++) vq[v] = (int)(rnd() & 0xffffu) << 8;
  roll = (int)(rnd() & 0xffffu) << 8;
  evc = 6000 + (int)(rnd() % 6000u);
  built = true;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &flareK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &tiersK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &sunK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &churnK, 0.0f, 1.0f, 1.0f / 48.0f);
  if (!built || !PIX || !TILE || !FB) return;
  const int flare = PFMath::ifloor((flareK + 1.0f) * 128.0f);
  const int ti = PFMath::ifloor(tiersK * 64.0f);
  const int eps = PFMath::ifloor((sunK + 1.0f) * 128.0f);
  const int chu = PFMath::ifloor(churnK * 256.0f);
  const uint32_t us = (uint32_t)(dt * 1000000.0f + 0.5f);
  tr += us;
  uint32_t ms = tr / 1000u;
  tr -= ms * 1000u;
  if (ms > 250u) ms = 250u;
  tms += ms;
  const uint32_t t = tms;
  ph = ph == 2 ? 0 : ph + 1;

  // the camera wheels, faster and slower, never backward
  const int rate = (262 * (256 + ((SIN[((t * 1011u) >> 16) & 1023u] * 100) >> 14))) >> 8;
  roll = (roll + rate * (int)ms) & 0xffffff;
  const int roll10 = roll >> 14;

  // the eye breathes
  R16 = 16 * (12 + ((flare * 20) >> 8)) + ((SIN[((t * 849u) >> 16) & 1023u] * 34) >> 14) + ((SIN[((t * 1263u) >> 16) & 1023u] * 22) >> 14);

  // the sun
  if ((eps >> 2) != sk) {
    for (int i = 0; i < 256; i++) {
      ramp(WDUSK, 7, i);
      const int lr = CR, lg = CG, lb = CB;
      ramp(WNOON, 7, i);
      WC[i] = (uint32_t)(lr + (((CR - lr) * eps) >> 8)) | ((uint32_t)(lg + (((CG - lg) * eps) >> 8)) << 10) | ((uint32_t)(lb + (((CB - lb) * eps) >> 8)) << 20);
      ramp(SDUSK, 4, i);
      const int sr = CR, sgn = CG, sb = CB;
      ramp(SNOON, 4, i);
      SR[i] = (int16_t)(sr + (((CR - sr) * eps) >> 8));
      SG[i] = (int16_t)(sgn + (((CG - sgn) * eps) >> 8));
      SB[i] = (int16_t)(sb + (((CB - sb) * eps) >> 8));
    }
    sk = eps >> 2;
  }
  // the sun's own place on the panel: behind the wall at the bottom of the knob, overhead at the top of it
  const int js = (int)((t * 354u) >> 16) + 150 + ((SIN[((t * 531u) >> 16) & 1023u] * 40) >> 14);
  const int rs16 = ((R16 + 224) * (256 - eps)) >> 8;
  const int sa = (js + roll10) & 1023;
  sunX = 504 + ((SIN[(sa + 256) & 1023] * rs16) >> 14);
  sunY = 712 + ((SIN[sa] * rs16) >> 14);
  sg = 256 + ((SIN[((t * 808u) >> 16) & 1023u] * 28) >> 14);

  // how well the sun lights the wall, round the ring
  const int tri = eps < 128 ? eps : 256 - eps;
  const int base = 44 + ((eps * 126) >> 8);
  const int gain = 30 + ((tri * 190) >> 7);
  const int rimg = 300 - ((eps * 240) >> 8);
  const int mag = 70 + (eps >> 2);
  for (int j = 0; j < 256; j++) {
    const int a = j * 4 - js;
    const int cs = SIN[(a + 256) & 1023];
    const int sn = SIN[a & 1023];
    const int opp = (16384 - cs) >> 7;
    EXPO[j] = (int16_t)(base + ((gain * opp) >> 8));
    const int nr = (cs + 16384) >> 7;
    RIMG[j] = (int16_t)((((nr * nr) >> 8) * rimg) >> 8);
    LR[j] = (int16_t)((cs * mag) >> 14);
    LT[j] = (int16_t)((sn * mag) >> 14);
  }

  // the waves that bend the wall, near and far, and the vortices that notch its rim
  const int rag = 256 + ((chu * 300) >> 8);
  static int acc1[256], acc2[256];
  for (int j = 0; j < 256; j++) {
    acc1[j] = 0;
    acc2[j] = 0;
  }
  for (int w = 0; w < 6; w++) {
    const int ph = (int)((t * (uint32_t)RT1[w]) >> 16);
    const int am = (AM1[w] * rag) >> 8;
    const int sgn = (w & 1) ? -1 : 1;
    for (int j = 0; j < 256; j++) acc1[j] += (SIN[(M1[w] * 4 * j + sgn * ph) & 1023] * am) >> 14;
  }
  for (int w = 0; w < 5; w++) {
    const int ph = (int)((t * (uint32_t)RT2[w]) >> 16);
    const int am = (AM2[w] * rag) >> 8;
    const int sgn = (w & 1) ? 1 : -1;
    for (int j = 0; j < 256; j++) acc2[j] += (SIN[(M2[w] * 4 * j + sgn * ph) & 1023] * am) >> 14;
  }
  const int nv = 1 + ((chu * 4) >> 8);
  for (int v = 0; v < nv; v++) {
    vq[v] = (vq[v] + (180 + v * 37) * (int)ms) & 0xffffff;
    const int c = vq[v] >> 16;
    for (int d = -31; d < 32; d++) {
      const int g = GVT[(d < 0 ? -d : d) << 1];
      if (!g) continue;
      acc1[(c + d) & 255] -= (g * 56) >> 8;
    }
  }
  for (int j = 0; j < 256; j++) {
    RW1[j] = (int16_t)acc1[j];
    RW2[j] = (int16_t)acc2[j];
  }

  vsc = 64 + ((ti * 128) >> 8);
  for (int k = 0; k < 32; k++) {
    TTF[k] = (int16_t)(TT0[k] + ((SIN[(((t * (uint32_t)(900 + k * 173)) >> 16) + (uint32_t)(k * 97)) & 1023u] * 26) >> 14));
  }
  // a terrace table walked outward from the rim
  const int w0 = 152 - ((ti * 128) >> 8);
  const int cc = 52 - ((ti * 36) >> 8);
  const int voff = (int)((tms * 2u) >> 10);
  // how far across a span a radius is, by one reciprocal a span instead of a division a radius
  const int invE = 16777216 / R16;
  int kk = 0, lo = R16, wd = w0 + ((lo * cc) >> 8), hi = lo + wd, invW = 16777216 / wd;
  for (int rq = 0; rq < TBL; rq++) {
    const int r16 = rq << 2;
    TRW[rq] = (uint16_t)((((rq * vsc) >> 8) - voff) & 127) * (uint16_t)TS;
    if (r16 < R16) {
      KND[rq] = 0;
      FTB[rq] = (int16_t)((r16 * invE) >> 16);
    } else {
      while (r16 >= hi) {
        kk++;
        lo = hi;
        wd = w0 + ((lo * cc) >> 8);
        hi = lo + wd;
        invW = 16777216 / wd;
      }
      const int k = kk > 31 ? 31 : kk;
      const int f = ((r16 - lo) * invW) >> 16;
      KND[rq] = (uint8_t)(k == 0 ? 1 : 2);
      FTB[rq] = (int16_t)(((FACE[f] * TTF[k]) >> 8) + ((LIP[f] * (k == 0 ? 256 : 128)) >> 8));
      LPB[rq] = LIP[f];
    }
  }
  // each radius's cloud sloshes round a little, the far wall against the near
  const int cph = (int)((t * 1100u) >> 16);
  for (int rq = 0; rq < TBL; rq++) CUR[rq] = (int16_t)((SIN[(cph + rq * 3) & 1023] * 7) >> 14);

  // now and then lightning lights one sector of the wall from inside
  if (!ev) {
    evc -= (int)ms;
    if (evc <= 0) {
      ev = 1;
      evt = tms;
      evj = (int)(rnd() & 255u);
      evr = (R16 >> 2) + 12 + (int)(rnd() % 150u);
      for (int q = 0; q < TBL; q++) {
        const int d = q > evr ? q - evr : evr - q;
        FLR[q] = (int16_t)(d < 56 ? GVT[(d * 9) >> 3] : 0);
      }
    }
  }
  eve = 0;
  if (ev) {
    const uint32_t age = tms - evt;
    const int ei = (int)(age >> 2);
    if (ei >= 128) {
      ev = 0;
      evc = 38000 - ((chu * 26000) >> 8) + (int)(rnd() % (uint32_t)(14000 - ((chu * 8000) >> 8)));
    } else {
      eve = ENV[ei];
      for (int j = 0; j < 256; j++) {
        const int d = (j - evj) & 255;
        const int dd = d > 128 ? 256 - d : d;
        FLJ[j] = (int16_t)(dd < 32 ? (GVT[dd << 1] * eve) >> 8 : 0);
      }
    }
  }
}

// One LED's colour, three bytes (red lowest), or 0 where it stays dark.
template <bool EV, bool NS>
static inline uint32_t shade(const uint32_t px, const int x, const int dy2, const int roll10) {
  const int rho = (int)(px >> 10);
  const int w = ((int)(px & 1023u) - roll10) & 1023;
  const int j = w >> 2;
  const int rq0 = rho >> 2;
  // the waves never push a radius below zero: the near ones stop short of the rim, the far ones are 5 sixteenths a LED of reach
  const int rp = rho - ((RW1[j] * A1[rq0] + RW2[j] * A2[rq0]) >> 8);
  int rq = rp >> 2;
  rq = rq >= TBL ? TBL - 1 : rq;
  const int tu = ((w >> 3) + CUR[rq]) & 127;
  const uint32_t* trow = TILE + TRW[rq];
  const uint32_t wd0 = trow[tu];
  const int d0 = (int)(wd0 & 255u);
  const int h = (d0 * 8 + ((int)(trow[tu + 1] & 255u) - d0) * (w & 7)) >> 3;
  const int kind = KND[rq];
  int r, g2, b2;
  if (kind == 0) {
    const int s = FTB[rq];
    r = SR[s];
    g2 = SG[s];
    b2 = SB[s];
    const int hh = ((h - 128) * (s >> 3)) >> 8;
    r += hh;
    g2 += hh;
    b2 += hh;
    if (NS) {
      const int gi = (DX2[x] + dy2) >> 9;
      if (gi < 349) {
        const int gl = GL[gi];
        r += (gl * 255) >> 8;
        g2 += (gl * 236) >> 8;
        b2 += (gl * 190) >> 8;
      }
    }
    r = r < 0 ? 0 : r;
    g2 = g2 < 0 ? 0 : g2;
    b2 = b2 < 0 ? 0 : b2;
  } else {
    const int gr = (int)(int8_t)(wd0 >> 8), gt = (int)(int8_t)(wd0 >> 16);
    const int e = EXPO[j];
    const int hb = h >> 1;
    int b = (FTB[rq] * (130 + hb)) >> 8;
    b += ((gr * LR[j] + gt * LT[j]) >> 5);
    // rain hangs in shafts down the far wall
    b = (b * (256 - ((STK[j] * SWT[rq]) >> 8))) >> 8;
    b = (b * e) >> 8;
    if (kind == 1) b += (RIMG[j] * LPB[rq]) >> 8;
    b = 30 + (((b > 0 ? b : 0) * DEP[rq]) >> 8);
    if (EV) {
      const int fl = (FLJ[j] * FLR[rq]) >> 8;
      if (fl) b += (fl * (110 + hb)) >> 8;
    }
    b = b < 0 ? 0 : b > 255 ? 255 : b;
    uint32_t c = WC[b];
    if (NS) {
      const int gi = (DX2[x] + dy2) >> 9;
      if (gi < 228) c += GLW[gi];
    }
    r = (int)(c & 1023u);
    g2 = (int)((c >> 10) & 1023u);
    b2 = (int)(c >> 20);
  }
  if (EV) {
    const int fl = (FLJ[j] * FLR[rq]) >> 8;
    if (fl) {
      const int fh = (fl * (96 + (h >> 1))) >> 8;
      r += (fh * 190) >> 8;
      g2 += (fh * 215) >> 8;
      b2 += (fh * 255) >> 8;
    }
  }
  const int m = r > g2 ? (r > b2 ? r : b2) : g2 > b2 ? g2 : b2;
  if (m < 8) return 0u;
  return (uint32_t)(r > 255 ? 255 : r) | ((uint32_t)(g2 > 255 ? 255 : g2) << 8) | ((uint32_t)(b2 > 255 ? 255 : b2) << 16);
}

static inline void show(const uint32_t c, const int x, const int y) {
  if (c) PFCanvas::setPixel(x, y, (uint8_t)(c & 255u), (uint8_t)((c >> 8) & 255u), (uint8_t)(c >> 16));
}

// One row: shade the LEDs this frame owns, then show the rest as they were.
template <bool EV, bool NS>
static void row(const int y, const int dy2, const int roll10, const bool full) {
  const uint32_t* prow = PIX + y * FRAME_W;
  uint32_t* frow = FB + y * FRAME_W;
  if (full) {
    for (int x = 0; x < FRAME_W; x++) {
      const uint32_t c = shade<EV, NS>(prow[x], x, dy2, roll10);
      frow[x] = c;
      show(c, x, y);
    }
    return;
  }
  const int x0 = (3 - ((2 * y + ph) % 3)) % 3;
  for (int x = x0; x < FRAME_W; x += 3) {
    const uint32_t c = shade<EV, NS>(prow[x], x, dy2, roll10);
    frow[x] = c;
    show(c, x, y);
  }
  const int o1 = x0 == 2 ? 0 : x0 + 1;
  const int o2 = o1 == 2 ? 0 : o1 + 1;
  for (int x = o1; x < FRAME_W; x += 3) show(frow[x], x, y);
  for (int x = o2; x < FRAME_W; x += 3) show(frow[x], x, y);
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!built || !PIX || !TILE || !FB) {
    PFCanvas::present();
    return;
  }
  const int roll10 = roll >> 14;
  const int sx = sunX, sy = sunY;
  for (int x = 0; x < FRAME_W; x++) {
    const int d = x * 16 + 8 - sx;
    DX2[x] = d * d;
  }
  // a third of the LEDs are shaded a frame, on a slanted lattice that steps along; the rest keep their colour from one or two frames back
  const bool full = !fbv || eve != 0;  // every LED, on the first frame and while lightning is up
  fbv = true;
  for (int y = 0; y < FRAME_H; y++) {
    const int dyy = y * 16 + 8 - sy;
    const int dy2 = dyy * dyy;
    const bool nearSun = dy2 < (349 << 9);
    if (eve) {
      if (nearSun) row<true, true>(y, dy2, roll10, full);
      else row<true, false>(y, dy2, roll10, full);
    } else {
      if (nearSun) row<false, true>(y, dy2, roll10, full);
      else row<false, false>(y, dy2, roll10, full);
    }
  }
  PFCanvas::present();
}
}  // namespace StadiumEffect
