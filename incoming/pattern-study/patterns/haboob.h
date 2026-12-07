// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Haboob
// Author:  patternflow-lab
// Lineage: The haboob, the wall of dust a collapsing thunderstorm throws out ahead of itself (the word is Arabic, from habb, to blow; from memory), lit from behind the way thin dust always is: it scatters forward, so it glows where it is thin and the sun's side of every billow is bright; original, pattern round 380
// Twin:    incoming/pattern-study/patterns/haboob.js (the JavaScript is the source of truth)
//
// The device's copy of Haboob, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. setup() paints 25 big balls of dust and about 240 smaller ones into
// a 256 by 256 tile and cuts its relief, once, with no libm. Three buffers come
// from PFMem, 344 KB: the dust, the dust packed with its relief in one 32-bit
// word, so the bilinear read of an LED is four loads for both and one multiply
// blends both, and the last frame's rows, 24 KB. The statics come to about
// 16 KB. After setup() nothing is allocated and no libm call runs. A frame is
// a table walk per row (the wall's size, sway and lean, 128 rows) and, for
// every other row, per LED one bilinear read, a table read for how much of the
// wall hides the sky behind it, and the blend of dust and sky; where the wall
// is clear or opaque only one of the two is worked out. The other rows are
// the last frame's, since the dust moves a tenth of a LED between frames. The
// relief is cut again only when the Sun knob moves a step. An LED that comes
// out darker than 8 of 255 is skipped. All arithmetic is integer and the
// clocks are 32-bit integers that wrap by themselves.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace Haboob {
const char* NAME = "Haboob";
const char* const KNOB_LABELS[4] = {"Load", "Billow", "Lean", "Sun"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int HZ = 104;  // the horizon row
constexpr int TN = 256;
constexpr int TM = TN * TN;

// knobs, opening where the Lab opens them
float loadK = 0.0f;
float billowK = 2.0f;
float leanK = 0.0f;
float sunK = 0.06f;

int16_t SIN[1024];   // Q14, 1024 steps a turn
uint8_t PUFF[1024];  // a ball of dust seen side on, by squared distance over the radius squared
uint8_t ALPHA[256];  // how much of what is behind a dust of this thickness hides
uint8_t RIM[256];    // the glow thin dust has at its edges, by thickness
uint8_t GL[1024];    // the sun and its halo by squared distance, steps of 2
uint8_t GR[1024];    // how far the sun's light reaches along the dust's edges
uint8_t CLR[512];    // the hole's thinning by squared distance, steps of 4
uint8_t EVA[256];    // the hole over its life, 32 ms steps
int32_t PERS[FRAME_H];  // how much wider the dust is far off, Q8
int32_t SUR[FRAME_H];   // texels a LED is wide in this row, Q8
int32_t VR[FRAME_H];    // texels from the horizon row to this row, Q8
int32_t UR[FRAME_H];    // the sideways shear and sway of this row, Q8
int32_t ZB[FRAME_H];    // how much thicker this row is than the picture alone makes it
int32_t ZBX[FRAME_W];   // and this column, for the wall's lean
int32_t SKR[FRAME_H];   // the sky behind, by row
int32_t SKG[FRAME_H];
int32_t SKB[FRAME_H];
int32_t RR[256];  // dust colour by the light on it
int32_t RG[256];
int32_t RB[256];
int32_t GCR[24];  // the ground under the horizon
int32_t GCG[24];
int32_t GCB[24];
int32_t GPH[3];  // where each of the three sheets of ground dust has got to, Q8
int32_t GVA[3];
int32_t DX2[FRAME_W];
uint8_t GRP[FRAME_W];  // the dunes' skyline, rows below the horizon
uint8_t GN[257];       // a line of dust to cut the ground's sheets from, round the ends
uint8_t GO[32];        // where each row starts along it, slanting a little row to row
static const int GU[3] = {60, 90, 140};  // a LED's width along a sheet of ground dust, Q8 entries
static const int GS[3] = {5, 12, 26};    // LEDs a second

static const int DLOW[5][4] = {{0, 14, 7, 4}, {70, 84, 34, 14}, {140, 196, 92, 28}, {200, 255, 158, 52}, {255, 255, 222, 140}};
static const int DHIGH[5][4] = {{0, 22, 13, 8}, {70, 104, 60, 30}, {140, 206, 128, 56}, {200, 250, 192, 104}, {255, 255, 240, 190}};
static const int SLOW[3][4] = {{0, 70, 38, 28}, {96, 184, 100, 42}, {256, 252, 156, 62}};
static const int SHIGH[3][4] = {{0, 60, 50, 68}, {96, 156, 128, 114}, {256, 236, 188, 128}};

static uint8_t* DT = nullptr;      // the dust, a torus 256 texels across
static uint32_t* TILE = nullptr;   // the dust in the low byte, its relief in bits 16 to 23
static uint8_t* FB = nullptr;      // the last frame's rows, three bytes a LED, nothing where the panel stays dark

static uint32_t rs = 1u;
static uint32_t rnd() {
  rs ^= rs << 13;
  rs ^= rs >> 17;
  rs ^= rs << 5;
  return rs;
}

// state
bool built = false;
uint32_t tms = 0u, tr = 0u;
int u0 = 0, v0 = 0, ua = 0, va = 0, suNow = 500, sb = 500;
int lb = -1, ls = -1, la = -1, ek = 0, rk = 0, wd = 1;
int sunX = 32, sunY = 52, sg = 256;
int ev = 0, evc = 0, eva = 0;
uint32_t evt = 0u;
int fc = 0, all = 1;

static int CR = 0, CG = 0, CB = 0;

// ---- the dust tile ----
static uint32_t hashv(int x, int y, int s) {
  uint32_t h = (uint32_t)x * 0x27d4eb2du ^ (uint32_t)y * 0x165667b1u ^ (uint32_t)s * 0x9e3779b1u;
  h = (h ^ (h >> 15)) * 0x85ebca6bu;
  h = (h ^ (h >> 13)) * 0xc2b2ae35u;
  return h ^ (h >> 16);
}

// value noise on a torus of P cells, 0 to 255
static int vnoise(int tx, int ty, int P, int s) {
  const int gx = tx * P, gy = ty * P;
  const int ix = gx >> 8, iy = gy >> 8;
  int fx = gx & 255, fy = gy & 255;
  fx = (fx * fx * (768 - 2 * fx)) >> 16;
  fy = (fy * fy * (768 - 2 * fy)) >> 16;
  const int ix1 = ix + 1 == P ? 0 : ix + 1;
  const int iy1 = iy + 1 == P ? 0 : iy + 1;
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

// one ball of dust added to the tile, the thicker of it and what is there
static void puff(int cx, int cy, int R, int amp) {
  const int R2 = R * R;
  for (int dy = -R; dy <= R; dy++) {
    const int row = ((cy + dy) & 255) * TN;
    for (int dx = -R; dx <= R; dx++) {
      const int r2 = dx * dx + dy * dy;
      if (r2 >= R2) continue;
      const int v = (PUFF[(r2 << 10) / R2] * amp) >> 8;
      const int k = row + ((cx + dx) & 255);
      if (v > DT[k]) DT[k] = (uint8_t)v;
    }
  }
}

static void buildTile() {
  // half a hemisphere and half a cone: round in the middle, soft at the rim
  for (int i = 0; i < 1024; i++) PUFF[i] = (uint8_t)((isqrt(((1024 - i) * 65025) >> 10) + (((1024 - i) * 255) >> 10)) >> 1);
  // a thin haze to start from, so the gaps between the balls are not clear air
  for (int ty = 0; ty < TN; ty++) {
    for (int tx = 0; tx < TN; tx++) {
      const int n = (vnoise(tx, ty, 3, 11) * 3 + vnoise(tx, ty, 8, 12) * 2 + vnoise(tx, ty, 20, 13)) / 6;
      DT[ty * TN + tx] = (uint8_t)((n * 90) >> 8);
    }
  }
  // big balls on a jittered grid, and a ring of middling balls round the rim of each
  for (int g = 0; g < 25; g++) {
    const int cx = (g % 5) * 51 + (int)(rnd() % 51u);
    const int cy = (g / 5) * 51 + (int)(rnd() % 51u);
    const int R = 26 + (int)(rnd() % 10u);
    const int amp = 230 + (int)(rnd() % 26u);
    puff(cx, cy, R, amp);
    const int nm = 8 + (int)(rnd() % 3u);
    for (int k = 0; k < nm; k++) {
      const int a = ((k * 1024) / nm) + (int)(rnd() % 60u);
      const int rr = (R * (150 + (int)(rnd() % 50u))) >> 8;
      const int mx = cx + ((SIN[(a + 256) & 1023] * rr) >> 14);
      const int my = cy + ((SIN[a & 1023] * rr) >> 14);
      const int Rm = (R * (88 + (int)(rnd() % 26u))) >> 8;
      const int am = 240 + (int)(rnd() % 16u);
      puff(mx, my, Rm, am);
    }
  }
}

// the relief of the dust as light from the upper left finds it: bright where the dust falls away toward the light, dark where it rises
static void lightTile(int a, int k) {
  const int ax = a >> 1;
  for (int ty = 0; ty < TN; ty++) {
    const int r0 = ty * TN;
    const int r1 = ((ty - a) & 255) * TN;
    for (int tx = 0; tx < TN; tx++) {
      const int h = DT[r0 + tx];
      int e = 128 + (((h - (int)DT[r1 + ((tx - ax) & 255)]) * k) >> 6);
      e = e < 0 ? 0 : e > 255 ? 255 : e;
      TILE[r0 + tx] = (uint32_t)h | ((uint32_t)e << 16);
    }
  }
}

static int smooth(int v) {
  v = v < 0 ? 0 : v > 256 ? 256 : v;
  return (v * v * (768 - 2 * v)) >> 16;
}

static void buildTables() {
  for (int y = 0; y < FRAME_H; y++) PERS[y] = y < HZ ? 256 + (((HZ - y) * 150) / HZ) : 256;
  for (int i = 0; i < 256; i++) {
    const int a = smooth(((i - 70) * 256) / 140);
    ALPHA[i] = (uint8_t)(a > 255 ? 255 : a);
  }
  for (int i = 0; i < 256; i++) {
    const int u = smooth(((i - 50) * 256) / 90);
    const int d = smooth(((i - 140) * 256) / 100);
    const int r = (u * (256 - d)) >> 8;
    RIM[i] = (uint8_t)(r > 255 ? 255 : r);
  }
  for (int i = 0; i < 1024; i++) {
    const int d2 = i * 2;
    int disc = 0;
    if (d2 < 10) disc = 255;
    else if (d2 < 26) disc = ((26 - d2) * 255) >> 4;
    const int halo = (255 * 900) / (900 + d2 * 9);
    const int g = disc + ((halo * halo) >> 9);
    GL[i] = (uint8_t)(g > 255 ? 255 : g);
    GR[i] = (uint8_t)((255 * 600) / (600 + 2 * i));
  }
  for (int i = 0; i < 512; i++) {
    const int c = smooth(((520 - i * 4) * 256) / 520);
    CLR[i] = (uint8_t)(c > 255 ? 255 : c);
  }
  for (int i = 0; i < 256; i++) {
    int v;
    if (i < 48) v = smooth((i * 256) / 48);
    else if (i < 160) v = 256;
    else v = smooth(((256 - i) * 256) / 96);
    EVA[i] = (uint8_t)(v > 255 ? 255 : v);
  }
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

void setup() {
  // Bhaskara's rational sine in integers, so the table matches the browser's bit for bit
  for (int i = 0; i < 512; i++) {
    const int64_t v = (int64_t)i * (512 - i);
    const int q = (int)((v * 262144) / (1310720 - 4 * v));
    SIN[i] = (int16_t)q;
    SIN[i + 512] = (int16_t)(-q);
  }
  if (!DT) DT = (uint8_t*)PFMem::alloc(TM);
  if (!TILE) TILE = (uint32_t*)PFMem::alloc((size_t)TM * 4);
  if (!FB) FB = (uint8_t*)PFMem::alloc((size_t)FRAME_W * FRAME_H * 3);
  if (!DT || !TILE || !FB) return;
  rs = esp_random() | 1u;
  for (int i = 0; i < 8; i++) rnd();
  buildTables();
  buildTile();
  lightTile(3, 72);
  for (int i = 0; i < 256; i++) GN[i] = (uint8_t)((vnoise(i, 0, 12, 21) * 3 + vnoise(i, 0, 40, 22)) >> 2);
  GN[256] = GN[0];
  for (int i = 0; i < 32; i++) GO[i] = (uint8_t)((i * 21 + (int)(hashv(i, 7, 23) & 31u)) & 255);
  for (int x = 0; x < FRAME_W; x++) {
    const int n = vnoise((x * 4) & 255, 40, 8, 5) - 128;
    GRP[x] = (uint8_t)(7 + (n > 0 ? n >> 4 : n >> 5));
  }
  tms = 0u;
  tr = 0u;
  ua = 0;
  va = 0;
  suNow = 500;
  sb = 500;
  lb = -1;
  ls = -1;
  la = -1;
  ek = 0;
  rk = 0;
  wd = 1;
  sunX = 32;
  sunY = 52;
  sg = 256;
  ev = 0;
  eva = 0;
  evt = 0u;
  fc = 0;
  all = 1;
  for (int b = 0; b < 3; b++) GVA[b] = 0;
  u0 = (int)(rnd() & 0xffffu) << 8;
  v0 = (int)(rnd() & 0xffffu) << 8;
  for (int b = 0; b < 3; b++) GPH[b] = (int)(rnd() & 0xffffu) << 8;
  evc = 9000 + (int)(rnd() % 8000u);
  built = true;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &loadK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &billowK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &leanK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &sunK, 0.0f, 1.0f, 1.0f / 48.0f);
  if (!built || !DT || !TILE || !FB) return;
  const int load = PFMath::ifloor((loadK + 1.0f) * 128.0f);
  const int bil = PFMath::ifloor(billowK * 64.0f);
  const int leanKnob = PFMath::ifloor(leanK * 128.0f);
  const int sun = PFMath::ifloor(sunK * 256.0f);
  const uint32_t us = (uint32_t)(dt * 1000000.0f + 0.5f);
  tr += us;
  uint32_t ms = tr / 1000u;
  tr -= ms * 1000u;
  if (ms > 250u) ms = 250u;
  tms += ms;
  const uint32_t t = tms;
  const int msi = (int)ms;
  fc = (fc + 1) & 65535;

  // how wide a LED is in the dust, row by row, breathing a little so the wall never stands at the same size twice
  if (bil != lb) {
    sb = 200 + ((bil * 600) >> 8);
    lb = bil;
  }
  const int su0 = (sb * (256 + ((SIN[(t * 849u >> 16) & 1023u] * 40) >> 14))) >> 8;
  suNow = su0;
  for (int y = 0; y < FRAME_H; y++) SUR[y] = (su0 * PERS[y]) >> 8;
  VR[HZ] = 0;
  for (int y = HZ - 1; y >= 0; y--) VR[y] = VR[y + 1] - SUR[y];
  for (int y = HZ + 1; y < FRAME_H; y++) VR[y] = VR[y - 1] + SUR[y];
  // the wind lays the wall over: the texture shears, two slow waves sway its rows, and the top of the wall climbs on one side
  const int lean = leanKnob + ((SIN[(t * 528u >> 16) & 1023u] * 32) >> 14);  // the wind veers
  for (int x = 0; x < FRAME_W; x++) ZBX[x] = ((x - 32) * lean * 5) >> 7;
  const int pa = (int)(t * 1266u >> 16);
  const int pb = (int)(t * 2165u >> 16);
  const int wa = su0 * 3;
  const int wb = (su0 * 5) >> 2;
  for (int y = 0; y < HZ; y++) {
    UR[y] = -((lean * (HZ - y) * 3) >> 2) + ((SIN[(pa + y * 13) & 1023] * wa) >> 14) + ((SIN[(pb + y * 29) & 1023] * wb) >> 14);
  }
  for (int y = HZ; y < FRAME_H; y++) UR[y] = 0;
  // how much dust the outflow carries comes in gusts
  const int yt = 64 - ((load * 52) >> 8) + ((SIN[(t * 692u >> 16) & 1023u] * 5) >> 14);
  for (int y = 0; y < FRAME_H; y++) ZB[y] = y < yt ? (y - yt) * 6 : (y - yt) * 5;
  const int lan = 3 + ((sun * 6) >> 8);
  if (lan != la) {
    ek = 88 + ((sun * 36) >> 8);
    rk = 150 - ((sun * 80) >> 8);
    lightTile(lan, 72 + ((sun * 50) >> 8));
    la = lan;
  }
  if (sun != ls) {
    // the colours follow how high the sun stands
    for (int i = 0; i < 256; i++) {
      ramp(DLOW, 5, i);
      const int lr = CR, lg = CG, lbv = CB;
      ramp(DHIGH, 5, i);
      RR[i] = lr + (((CR - lr) * sun) >> 8);
      RG[i] = lg + (((CG - lg) * sun) >> 8);
      RB[i] = lbv + (((CB - lbv) * sun) >> 8);
    }
    for (int y = 0; y < FRAME_H; y++) {
      const int f = y >= HZ ? 256 : (y * 256) / HZ;
      ramp(SLOW, 3, f);
      const int lr = CR, lg = CG, lbv = CB;
      ramp(SHIGH, 3, f);
      SKR[y] = lr + (((CR - lr) * sun) >> 8);
      SKG[y] = lg + (((CG - lg) * sun) >> 8);
      SKB[y] = lbv + (((CB - lbv) * sun) >> 8);
    }
    for (int i = 0; i < 24; i++) {
      const int f = 256 - i * 10;
      GCR[i] = 12 + ((SKR[HZ - 1] * f) >> 11);
      GCG[i] = 6 + ((SKG[HZ - 1] * f) >> 11);
      GCB[i] = 4 + ((SKB[HZ - 1] * f) >> 11);
    }
    ls = sun;
  }

  // the dust boils up and drifts with the wind, and the sun wanders a little
  const int rise = 40 + ((SIN[(t * 1428u >> 16) & 1023u] * 15) >> 14);  // tenths of a LED a second
  va += rise * su0 * 26 * msi;
  const int dv = va / 1000;
  va -= dv * 1000;
  v0 = (v0 + dv) & 0xffffff;
  const int wind = ((SIN[(t * 1002u >> 16) & 1023u] * 12) >> 14) + ((lean * 28) >> 7);  // tenths of a LED a second
  ua += wind * su0 * 26 * msi;
  const int du = ua / 1000;
  ua -= du * 1000;
  u0 = (u0 + du) & 0xffffff;
  // three sheets of dust race over the ground, the nearest fastest, all the way the wind blows
  wd = wind < 0 ? -1 : 1;
  for (int b = 0; b < 3; b++) {
    GVA[b] += wd * GS[b] * GU[b] * msi;
    const int dg = GVA[b] / 1000;
    GVA[b] -= dg * 1000;
    GPH[b] = (GPH[b] + dg) & 0xffffff;
  }
  sunX = 32 + ((SIN[(t * 594u >> 16) & 1023u] * 14) >> 14);
  sunY = 54 - ((sun * 46) >> 8) + ((SIN[(t * 945u >> 16) & 1023u] * 5) >> 14);
  sg = 256 + ((SIN[(t * 808u >> 16) & 1023u] * 28) >> 14);

  // now and then a hole thins through the wall
  if (!ev) {
    evc -= msi;
    if (evc <= 0) {
      ev = 1;
      evt = tms;
    }
  }
  if (ev) {
    const uint32_t age = tms - evt;
    const uint32_t i = age >> 5;
    if (i >= 256u) {
      ev = 0;
      eva = 0;
      evc = 14000 + (int)(rnd() % 26000u);
    } else {
      eva = EVA[i];
    }
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!built || !DT || !TILE || !FB) {
    PFCanvas::present();
    return;
  }
  const int uo = u0 >> 8;
  const int vo = v0 >> 8;
  const int sx = sunX, sy = sunY;
  // half the rows are cut afresh a frame, the other half stay as they were: the dust moves a tenth of a LED between frames
  const int part = fc & 1;
  const int full = all;
  all = 0;
  for (int x = 0; x < FRAME_W; x++) DX2[x] = (x - sx) * (x - sx);
  for (int y = 0; y < FRAME_H; y++) {
    if (!full && (y & 1) != part) continue;
    const int su = SUR[y];
    const int vq = vo + VR[y] + 256 * 4096;
    const int iy = (vq >> 8) & 255;
    const int fy = vq & 255;
    const uint32_t* row0 = TILE + iy * TN;
    const uint32_t* row1 = TILE + ((iy + 1) & 255) * TN;
    int uq = uo + UR[y] - 32 * su + 256 * 4096;
    const int zb = ZB[y];
    const int dy2 = (y - sy) * (y - sy);
    const bool sunRow = dy2 < 2048;
    const int rowBase = 92 + ((HZ - y) >> 2);
    const int sr = (SKR[y] * sg) >> 8, sgn = (SKG[y] * sg) >> 8, sbl = (SKB[y] * sg) >> 8;
    for (int x = 0; x < FRAME_W; x++, uq += su) {
      int r, g2, b2;
      if (y >= HZ + GRP[x]) {
        // the ground, with a sheet of dust racing over it
        const int gy = y - HZ;
        const int band = gy >> 3;
        const int q = ((GPH[band] + x * GU[band]) & 0xffff) + ((int)GO[gy] << 8);
        const int gq = q & 0xffff;
        const int gi0 = gq >> 8;
        const int gf = gq & 255;
        const int gn = (GN[gi0] * (256 - gf) + GN[gi0 + 1] * gf) >> 8;
        int a = (gn - 110) * 3;
        a = a < 0 ? 0 : a > 255 ? 255 : a;
        a = (a * (60 + band * 30)) >> 8;
        const int ag = 256 - a;
        r = (GCR[gy] * ag + RR[150] * a) >> 8;
        g2 = (GCG[gy] * ag + RG[150] * a) >> 8;
        b2 = (GCB[gy] * ag + RB[150] * a) >> 8;
      } else {
        const int ix = (uq >> 8) & 255;
        const int ix1 = (ix + 1) & 255;
        const int fx = uq & 255;
        const uint32_t w00 = row0[ix], w10 = row0[ix1], w01 = row1[ix], w11 = row1[ix1];
        // the dust and its relief ride one word, 16 bits each, so one multiply blends both
        const uint32_t top = (w00 << 8) + (w10 - w00) * (uint32_t)fx;
        const uint32_t bot = (w01 << 8) + (w11 - w01) * (uint32_t)fx;
        const int dTop = (int)(top & 0xffffu), dBot = (int)(bot & 0xffffu);
        const int d = ((dTop << 8) + (dBot - dTop) * fy) >> 16;
        // the sun reaches only the rows within 45 LEDs of it
        const int gi = sunRow ? (DX2[x] + dy2) >> 1 : 1024;
        int dd = d + zb + ZBX[x];
        if (eva > 0 && gi < 1024) {
          const int ci = (DX2[x] + dy2) >> 2;
          if (ci < 512) dd -= (((CLR[ci] * eva) >> 7) * (384 - d)) >> 8;
        }
        dd = dd < 0 ? 0 : dd > 255 ? 255 : dd;
        const int al = ALPHA[dd];
        if (al == 0) {
          // clear air: the sky, with the sun
          r = sr;
          g2 = sgn;
          b2 = sbl;
          if (gi < 1024) {
            const int gl = GL[gi];
            r += (gl * 255) >> 8;
            g2 += (gl * 236) >> 8;
            b2 += (gl * 190) >> 8;
          }
        } else {
          const int eTop = (int)(top >> 16), eBot = (int)(bot >> 16);
          const int e = ((eTop << 8) + (eBot - eTop) * fy) >> 16;
          int lit = ((e - 128) * ek) >> 6;
          const int rim = RIM[dd];
          if (rim) lit += (((rim * rk) >> 8) * (gi < 1024 ? 70 + ((GR[gi] * 186) >> 8) : 70)) >> 8;
          int bi = rowBase + lit;
          bi = bi < 0 ? 0 : bi > 255 ? 255 : bi;
          if (al == 255) {
            r = RR[bi];
            g2 = RG[bi];
            b2 = RB[bi];
          } else {
            // thin dust: the sky behind shows through
            int br = sr, bg = sgn, bb = sbl;
            if (gi < 1024) {
              const int gl = GL[gi];
              br += (gl * 255) >> 8;
              bg += (gl * 236) >> 8;
              bb += (gl * 190) >> 8;
            }
            const int ag = 256 - al;
            r = (br * ag + RR[bi] * al) >> 8;
            g2 = (bg * ag + RG[bi] * al) >> 8;
            b2 = (bb * ag + RB[bi] * al) >> 8;
          }
        }
      }
      const int m = r > g2 ? (r > b2 ? r : b2) : g2 > b2 ? g2 : b2;
      uint8_t* o = FB + (y * FRAME_W + x) * 3;
      if (m < 8) {
        o[0] = 0;
        o[1] = 0;
        o[2] = 0;
      } else {
        o[0] = (uint8_t)(r > 255 ? 255 : r);
        o[1] = (uint8_t)(g2 > 255 ? 255 : g2);
        o[2] = (uint8_t)(b2 > 255 ? 255 : b2);
      }
    }
  }
  const uint8_t* p = FB;
  for (int y = 0; y < FRAME_H; y++) {
    for (int x = 0; x < FRAME_W; x++, p += 3) {
      if (p[0] | p[1] | p[2]) PFCanvas::setPixel(x, y, p[0], p[1], p[2]);
    }
  }
  PFCanvas::present();
}
}  // namespace Haboob
