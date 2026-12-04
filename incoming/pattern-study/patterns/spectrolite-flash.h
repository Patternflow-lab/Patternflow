// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Spectrolite Flash
// Author:  patternflow-lab
// Lineage: labradorescence in labradorite, the Finnish variety called spectrolite (plagioclase that unmixed on cooling into twin lamellae a few hundred nanometres apart, so each grain interferes light at its own angle; the optics from memory); the Voronoi mosaic, the merge of cells into grains, the flash profile and the drawing original, pattern round 341
// Twin:    incoming/pattern-study/patterns/spectrolite-flash.js (the JavaScript is the source of truth)
//
// The device's copy of Spectrolite Flash, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
//
// Cost. setup() draws one random number, builds the mosaic (200 Voronoi cells,
// their walls sorted by rank, an orientation field spread evenly over the turn
// of angles, 14 cleavage cracks) into two 8 KB maps from PFMem, and builds the
// spectrum, the flash profile, the stripe profile, the gloss falloff and a
// 1024-step sine. A frame starts with a pass over the 200 cells that turns
// each grain's lean, colour and stripe phase into plain integers, and two
// short passes over the 64 columns and 128 rows for the dome's lean and the
// lamp's gloss. After that a LED costs one crack read, one cell read, a gloss
// multiply and a subtract and mask for each of the two angles; four LEDs in
// five stop there. A LED inside a flash adds a profile read, a stripe read, a
// palette read and three multiplies. No libm call runs after setup(), nothing
// is allocated, and the statics come to about 22 KB. The clocks are 32-bit
// integers that wrap by themselves.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace SpectroliteFlash {
const char* NAME = "Spectrolite Flash";
const char* const KNOB_LABELS[4] = {"Dome", "Rocking", "Fracture", "Inclusions"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int NP = 8192;
constexpr int NF = 200;     // cells of the mosaic
constexpr int NEMAX = 720;  // walls between cells
constexpr int NCK = 14;     // cleavage cracks

// knobs, opening where the Lab opens them
float dome = 0.0f;
float rocking = 2.0f;
float fracture = 0.0f;
float inclusions = 0.06f;

int16_t SIN[1024];  // Q14, 1024 steps a turn
uint8_t PAL[256 * 3];
uint8_t PROF[256];
uint8_t STRP[256];
uint16_t GA[256];

uint8_t* lab = nullptr;  // the cell of each LED, from PFMem
uint8_t* crk = nullptr;  // the crack that covers each LED, 0 for none, from PFMem
bool ready = false;
uint32_t rs = 1;

int16_t sx[NF], sy[NF];
int ne = 0;
uint8_t ea[NEMAX], eb[NEMAX], er[NEMAX];
uint16_t eo[NEMAX];
uint8_t par[NF], siz[NF], rep[NF];
int16_t fldx[NF], fldy[NF], jx[NF], jy[NF];
uint32_t gx[NF], gy[NF];
uint8_t rx[NF], ry[NF];
uint8_t spc0[NF], rnk[NF], amp0[NF], bl[NF], gk0[NF];
int32_t cx0[NF], cy0[NF];
uint16_t ph0[NF];
// per frame, by cell
int32_t orx[NF], ory[NF];
uint8_t spc[NF], amp[NF];
int32_t cxf[NF], cyf[NF], phf[NF];
uint16_t gkf[NF];
uint8_t br[NF], bg[NF], bb[NF], bear[NF];
int32_t dxt[W], dyt[H], gxa[W], gya[H];
int cap = -1, nact = 0, w2 = 7056, rw = 2377;
uint32_t clk[17] = {0x243f6a88u, 0x85a308d3u, 0x13198a2eu, 0x03707344u, 0xa4093822u, 0x299f31d0u, 0x082efa98u,
                    0xec4e6c89u, 0x452821e6u, 0x38d01377u, 0xbe5466cfu, 0x34e90c6cu, 0xc0ac29b7u, 0xc97c50ddu,
                    0x3f84d5b5u, 0xb5470917u, 0x9216d5d9u};

// xorshift32, and a draw below n
inline uint32_t rnx() {
  uint32_t s = rs;
  s ^= s << 13;
  s ^= s >> 17;
  s ^= s << 5;
  rs = s;
  return s;
}
inline int rr(int n) { return (int)(((uint64_t)rnx() * (uint32_t)n) >> 32); }

// value noise on a lattice with a spacing of 1 << sh
inline int vnoise(const int16_t* lat, int cols, int x, int y, int sh) {
  const int m = (1 << sh) - 1, ix = x >> sh, iy = y >> sh;
  int fx = (x & m) << (8 - sh), fy = (y & m) << (8 - sh);
  fx = (fx * fx * (768 - 2 * fx)) >> 16;
  fy = (fy * fy * (768 - 2 * fy)) >> 16;
  const int a = lat[iy * cols + ix], b = lat[iy * cols + ix + 1], c = lat[(iy + 1) * cols + ix], d = lat[(iy + 1) * cols + ix + 1];
  const int top = a + (((b - a) * fx) >> 8), bot = c + (((d - c) * fx) >> 8);
  return top + (((bot - top) * fy) >> 8);
}

inline void mark(int x, int y, int k) {
  if (x < 0 || x >= W || y < 0 || y >= H) return;
  const int p = y * W + x;
  if (crk[p] == 0) crk[p] = (uint8_t)k;
}

inline void addEdge(int a, int b) {
  const int lo = a < b ? a : b, hi = a < b ? b : a, idx = lo * NF + hi;
  if ((crk[idx >> 3] & (1 << (idx & 7))) || ne >= NEMAX) return;
  crk[idx >> 3] |= (uint8_t)(1 << (idx & 7));
  ea[ne] = (uint8_t)lo;
  eb[ne] = (uint8_t)hi;
  er[ne] = (uint8_t)rr(256);
  ne++;
}

void build() {
  rs = esp_random() | 1u;
  for (int i = 0; i < NP; i++) crk[i] = 0;
  // the cell seeds, best of six candidates so no two sit close
  for (int i = 0; i < NF; i++) {
    int bx = 0, by = 0, bd = -1;
    for (int c = 0; c < 6; c++) {
      const int x = rr(W), y = rr(H);
      int dm = 1 << 30;
      for (int j = 0; j < i; j++) {
        const int d = (x - sx[j]) * (x - sx[j]) + (y - sy[j]) * (y - sy[j]);
        if (d < dm) dm = d;
      }
      if (dm > bd) {
        bd = dm;
        bx = x;
        by = y;
      }
    }
    sx[i] = (int16_t)bx;
    sy[i] = (int16_t)by;
  }
  // every LED belongs to the nearest seed
  for (int y = 0; y < H; y++)
    for (int x = 0; x < W; x++) {
      int best = 1 << 30, id = 0;
      for (int f = 0; f < NF; f++) {
        const int d = (x - sx[f]) * (x - sx[f]) + (y - sy[f]) * (y - sy[f]);
        if (d < best) {
          best = d;
          id = f;
        }
      }
      lab[y * W + x] = (uint8_t)id;
    }
  // the walls between cells, each with a rank, in a list sorted by rank; the crack buffer holds the seen-bits meanwhile
  ne = 0;
  for (int y = 0; y < H; y++)
    for (int x = 0; x < W; x++) {
      const int a = lab[y * W + x];
      if (x < W - 1 && lab[y * W + x + 1] != a) addEdge(a, lab[y * W + x + 1]);
      if (y < H - 1 && lab[y * W + W + x] != a) addEdge(a, lab[y * W + W + x]);
    }
  {
    int cnt[257];
    for (int i = 0; i < 257; i++) cnt[i] = 0;
    for (int e = 0; e < ne; e++) cnt[er[e] + 1]++;
    for (int i = 0; i < 256; i++) cnt[i + 1] += cnt[i];
    for (int e = 0; e < ne; e++) eo[cnt[er[e]]++] = (uint16_t)e;
  }
  for (int i = 0; i < NP; i++) crk[i] = 0;
  // the orientation field: value noise on two lattices, and a jitter for every cell
  int16_t la1x[15], la1y[15], la2x[45], la2y[45];
  for (int i = 0; i < 15; i++) {
    la1x[i] = (int16_t)(rr(256) - 128);
    la1y[i] = (int16_t)(rr(256) - 128);
  }
  for (int i = 0; i < 45; i++) {
    la2x[i] = (int16_t)(rr(256) - 128);
    la2y[i] = (int16_t)(rr(256) - 128);
  }
  for (int f = 0; f < NF; f++) {
    fldx[f] = (int16_t)(vnoise(la1x, 3, sx[f], sy[f], 5) + (vnoise(la2x, 5, sx[f], sy[f], 4) >> 1));
    fldy[f] = (int16_t)(vnoise(la1y, 3, sx[f], sy[f], 5) + (vnoise(la2y, 5, sx[f], sy[f], 4) >> 1));
    jx[f] = (int16_t)(rr(256) - 128);
    jy[f] = (int16_t)(rr(256) - 128);
    const int v = rr(256);
    spc0[f] = (uint8_t)(8 + ((v * v * 190) >> 16));
    rnk[f] = (uint8_t)rr(256);
    amp0[f] = (uint8_t)(195 + rr(61));
    bl[f] = (uint8_t)rr(17);
    gk0[f] = (uint8_t)(120 + rr(136));
    const int th = rr(1024);
    const int fq = 262144 / (14 + rr(10));
    cx0[f] = (SIN[(th + 256) & 1023] * fq) >> 14;
    cy0[f] = (SIN[th] * fq) >> 14;
    ph0[f] = (uint16_t)rr(65536);
    gx[f] = rnx();
    gy[f] = rnx();
    rx[f] = (uint8_t)(90 + rr(100));
    ry[f] = (uint8_t)(90 + rr(100));
  }
  // spread the field evenly over the whole turn of angles, so any tilt finds the same share of grains in range
  {
    int16_t tx[NF], ty[NF];
    for (int f = 0; f < NF; f++) {
      tx[f] = fldx[f];
      ty[f] = fldy[f];
    }
    for (int f = 0; f < NF; f++) {
      int cx = 0, cy = 0;
      for (int g = 0; g < NF; g++) {
        if (tx[g] < tx[f] || (tx[g] == tx[f] && g < f)) cx++;
        if (ty[g] < ty[f] || (ty[g] == ty[f] && g < f)) cy++;
      }
      fldx[f] = (int16_t)(((cx * 256 + 128) / NF) - 128);
      fldy[f] = (int16_t)(((cy * 256 + 128) / NF) - 128);
    }
  }
  // cleavage cracks: two sets about 86 degrees apart, a little bent, two LED wide
  const int a0 = rr(1024);
  for (int k = 0; k < NCK; k++) {
    int x = rr(W) << 8, y = rr(H) << 8;
    const int fam = rr(2);
    int a = (a0 + (fam ? 245 : 0) + rr(41) - 20) & 1023;
    const int len = 12 + rr(30), drift = rr(7) - 3;
    for (int s = 0; s < len; s++) {
      const int cs = SIN[(a + 256) & 1023], sn = SIN[a & 1023], xi = x >> 8, yi = y >> 8;
      mark(xi, yi, k + 1);
      if ((cs < 0 ? -cs : cs) > (sn < 0 ? -sn : sn)) mark(xi, yi + 1, k + 1);
      else mark(xi + 1, yi, k + 1);
      x += cs >> 6;
      y += sn >> 6;
      if (s % 4 == 3) a = (a + drift) & 1023;
    }
  }
  ready = true;
}

inline int findRoot(int a) {
  while (par[a] != a) {
    par[a] = par[par[a]];
    a = par[a];
  }
  return a;
}

// merge cells into grains, walls in rank order, a grain never past cp cells
void merge(int cp) {
  for (int f = 0; f < NF; f++) {
    par[f] = (uint8_t)f;
    siz[f] = 1;
  }
  for (int i = 0; i < ne; i++) {
    const int e = eo[i], ra = findRoot(ea[e]), rb = findRoot(eb[e]);
    if (ra != rb && siz[ra] + siz[rb] <= cp) {
      par[rb] = (uint8_t)ra;
      siz[ra] = (uint8_t)(siz[ra] + siz[rb]);
    }
  }
  for (int f = 0; f < NF; f++) rep[f] = (uint8_t)findRoot(f);
  cap = cp;
}

void setup() {
  for (int i = 0; i < 1024; i++)
    SIN[i] = (int16_t)PFMath::ifloor(sinf((float)i * (TWO_PI / 1024.0f)) * 16384.0f + 0.5f);
  // spectrum from violet-blue through blue, cyan, green, gold and orange to red, 256 steps
  static const int KEY[7][4] = {
      {0, 70, 40, 255}, {48, 20, 95, 255}, {92, 0, 205, 235}, {124, 25, 235, 90},
      {166, 255, 215, 20}, {206, 255, 115, 10}, {255, 255, 35, 40}};
  for (int k = 0; k < 6; k++) {
    const int* a = KEY[k];
    const int* b = KEY[k + 1];
    for (int i = a[0]; i <= b[0]; i++)
      for (int c = 0; c < 3; c++) PAL[i * 3 + c] = (uint8_t)(a[c + 1] + (((b[c + 1] - a[c + 1]) * (i - a[0])) / (b[0] - a[0])));
  }
  for (int q = 0; q < 256; q++) {
    const int v = ((256 - q) * (256 - q) * 520) >> 16;
    PROF[q] = (uint8_t)(v > 255 ? 255 : v);
  }
  for (int i = 0; i < 256; i++) {
    const int tri = i < 128 ? i * 2 : (255 - i) * 2;
    STRP[i] = (uint8_t)(40 + (((tri * tri * (765 - 2 * tri)) / 65025 * 215) >> 8));
  }
  for (int i = 0; i < 256; i++) {
    const int u = 256 - ((i * i) >> 8);
    GA[i] = (uint16_t)((u * u) >> 8);
  }
  lab = (uint8_t*)PFMem::alloc(NP);
  crk = (uint8_t*)PFMem::alloc(NP);
  if (lab && crk) build();
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &dome, 0.0f, 1.0f, 1.0f / 48.0f);
  PFParams::apply(input, 1, &rocking, 1.0f, 3.0f, 2.0f / 48.0f);
  PFParams::apply(input, 2, &fracture, 0.0f, 1.0f, 1.0f / 48.0f);
  PFParams::apply(input, 3, &inclusions, 0.0f, 0.6f, 0.6f / 48.0f);
  if (!ready) return;
  const float k1 = dome < 0.0f ? 0.0f : dome > 1.0f ? 1.0f : dome;
  const float k2 = rocking < 1.0f ? 1.0f : rocking > 3.0f ? 3.0f : rocking;
  const float k3 = fracture < 0.0f ? 0.0f : fracture > 1.0f ? 1.0f : fracture;
  const float k4 = inclusions < 0.0f ? 0.0f : inclusions > 0.6f ? 0.6f : inclusions;
  const int dk = PFMath::ifloor(k1 * 256.0f);
  const int amplitude = PFMath::ifloor(k2 * 40.0f + 0.5f);
  const int cp = 1 + PFMath::ifloor((1.0f - k3) * 4.0f + 0.5f);
  nact = 2 + PFMath::ifloor(k3 * 12.0f + 0.5f);
  const int thr4 = PFMath::ifloor(k4 * 256.0f);
  if (cp != cap) merge(cp);

  const uint32_t us = (uint32_t)(dt * 1000000.0f + 0.5f);
  clk[0] += us * 138u;
  clk[1] += us * 91u;
  clk[2] += us * 60u;
  clk[3] += us * 113u;
  clk[4] += us * 79u;
  clk[5] += us * 38u;
  clk[6] += us * 53u;
  clk[7] += us * 27u;
  clk[8] += us * 67u;
  clk[9] += us * 41u;
  clk[10] += us * 23u;
  clk[11] += us * 97u;
  clk[12] += us * 1263u;
  clk[13] += us * 842u;
  clk[14] += us * 131u;
  clk[15] += us * 81u;
  clk[16] += us * 61u;
#define S(i) ((int)SIN[clk[i] >> 22])

  // the pose of the stone: two tilts, a twist in its plane, and the lamp
  const int tx = ((S(0) * 5 + S(1) * 3 + S(2) * 2) / 10) * amplitude;
  const int ty = ((S(3) * 5 + S(4) * 3 + S(5) * 2) / 10) * amplitude;
  const int TX = (int)(clk[14] >> 24) + (tx >> 14) + ((30 * S(12)) >> 14);
  const int TY = (int)(clk[15] >> 24) + (ty >> 14) + ((22 * S(13)) >> 14);
  const int wr = 96 + ((7 * S(16)) >> 14);
  w2 = wr * wr;
  rw = 16777216 / w2;
  const int az = (((S(6) * 3 + S(7) * 2) / 5) * 50) >> 14;
  const int ca = SIN[(az + 256) & 1023], sa = SIN[az & 1023];
  const int lx = 32 + ((24 * S(8) + 18 * S(9)) >> 14);
  const int ly = 64 + ((50 * S(10) + 40 * S(11)) >> 14);

  // the cells: where each grain leans now, its colour, its stripes
  const int fa = 256, ja = 60, aw = 75 - ((dk * 25) >> 8);
  for (int f = 0; f < NF; f++) {
    gx[f] += us * (uint32_t)rx[f];
    gy[f] += us * (uint32_t)ry[f];
  }
  for (int f = 0; f < NF; f++) {
    const int r = rep[f];
    const int ox0 = (fldx[r] * fa + jx[r] * ja) >> 8, oy0 = (fldy[r] * fa + jy[r] * ja) >> 8;
    const int ox = ((ox0 * ca - oy0 * sa) >> 14) + ((aw * SIN[gx[r] >> 22]) >> 14);
    const int oy = ((ox0 * sa + oy0 * ca) >> 14) + ((aw * SIN[gy[r] >> 22]) >> 14);
    orx[f] = ox;
    ory[f] = oy;
    const int be = rnk[r] < thr4 ? 0 : 1;
    bear[f] = (uint8_t)be;
    spc[f] = spc0[r];
    amp[f] = be ? amp0[r] : 90;
    cxf[f] = cx0[r];
    cyf[f] = cy0[r];
    phf[f] = (ph0[r] + (TX - ox) * 2560 + (TY - oy) * 1792) & 0xffff;
    gkf[f] = (uint16_t)(gk0[r] * 40);
    const int L = bl[r];
    if (be) {
      const int l = 22 + L;
      br[f] = (uint8_t)((l * 205) >> 8);
      bg[f] = (uint8_t)((l * 235) >> 8);
      bb[f] = (uint8_t)((l * 287) >> 8);
    } else {
      const int l = 34 + L;
      br[f] = (uint8_t)((l * 240) >> 8);
      bg[f] = (uint8_t)((l * 248) >> 8);
      bb[f] = (uint8_t)l;
    }
  }
  // the dome's lean from the middle to the edge, and the lamp's gloss, one axis at a time
  for (int x = 0; x < W; x++) {
    dxt[x] = TX + (((x - 32) * dk * 75) >> 12);
    const int d = x - lx;
    const int i = ((d < 0 ? -d : d) * 410) >> 6;
    gxa[x] = GA[i > 255 ? 255 : i];
  }
  for (int y = 0; y < H; y++) {
    dyt[y] = TY + (((y - 64) * dk * 75) >> 13);
    const int d = y - ly;
    const int i = ((d < 0 ? -d : d) * 205) >> 6;
    gya[y] = GA[i > 255 ? 255 : i];
  }
#undef S
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!ready) {
    PFCanvas::present();
    return;
  }
  for (int y = 0; y < H; y++) {
    const int dyy = dyt[y], gy1 = gya[y];
    for (int x = 0; x < W; x++) {
      const int p = y * W + x;
      const int ck = crk[p];
      if (ck != 0 && ck <= nact) {
        PFCanvas::setPixel(x, y, 3, 4, 7);
        continue;
      }
      const int g = lab[p];
      const int gv = (((gxa[x] * gy1) >> 8) * gkf[g]) >> 16;
      int r = br[g] + ((gv * 200) >> 8), gg = bg[g] + ((gv * 236) >> 8), b = bb[g] + gv;
      const int dx = ((dxt[x] - orx[g] + 128) & 255) - 128, dy = ((dyy - ory[g] + 128) & 255) - 128;
      const int d2 = dx * dx + dy * dy;
      if (d2 < w2) {
        const int q = (d2 * rw) >> 16;
        if (bear[g]) {
          int ci = spc[g] + ((dx * 3 + dy) >> 2);
          ci = ci < 0 ? 0 : ci > 255 ? 255 : ci;
          const int u = (x * cxf[g] + y * cyf[g] + phf[g]) & 0xffff;
          const int a = (((PROF[q] * STRP[u >> 8]) >> 8) * amp[g]) >> 8;
          r += (PAL[ci * 3] * a) >> 8;
          gg += (PAL[ci * 3 + 1] * a) >> 8;
          b += (PAL[ci * 3 + 2] * a) >> 8;
        } else {
          const int q2 = q * 2 > 255 ? 255 : q * 2;
          const int a = (PROF[q2] * amp[g]) >> 8;
          r += (165 * a) >> 8;
          gg += (178 * a) >> 8;
          b += (196 * a) >> 8;
        }
      }
      PFCanvas::setPixel(x, y, (uint8_t)(r > 255 ? 255 : r), (uint8_t)(gg > 255 ? 255 : gg), (uint8_t)(b > 255 ? 255 : b));
    }
  }
  PFCanvas::present();
}
}  // namespace SpectroliteFlash
