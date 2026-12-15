// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Blue Whirl
// Author:  patternflow-lab
// Lineage: the blue whirl, a fire whirl over water that turns soot-free and blue when its vortex breaks down, reported in 2016 from the University of Maryland (Joseph Chung, Michael Gollner, Elaine Oran and others; names, year and details from memory, not checked); the flame is a noise texture wound round a cylinder that is read once per LED, the water is the flame's own rows turned over; original, pattern round 392
// Twin:    incoming/pattern-study/patterns/blue-whirl.js (the JavaScript is the source of truth)
//
// The device's copy of Blue Whirl, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integers. setup() builds the tables once: the sine,
// the arc sine that turns a LED's distance from the column's middle into an
// angle round the cylinder, a 128 by 128 tiling noise, the two heat
// palettes, the column's profile across and its shapes up, the helical arm,
// the halo, the glass and the water's fade. A frame works out each row of
// the column once (its middle, its radius, its brightness and where its
// texture is read), mixes the two palettes and profiles by how blue the
// flame is, puts the rings and the embers into an emission map, and then
// one pass over the panel reads two taps of noise and one of the helical
// arm for a LED the column covers, a palette entry, a halo and the map. The
// water is the 28 rows above it read back from a small buffer, shifted by a
// ripple and dimmed. The embers are each a function of their own clock, so
// they keep no state. No libm call runs after setup() and nothing is
// allocated. PFMem gives the 16 KB noise, the 32 KB emission map and the
// 5 KB the water reads.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace BlueWhirl {
const char* NAME = "Blue Whirl";
const char* const KNOB_LABELS[4] = {"Spin", "Fuel", "Draft", "Breakdown"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = FRAME_W;
constexpr int H = FRAME_H;
constexpr int NPX = W * H;
constexpr int WY = 100;   // the row of the water surface
constexpr int NRF = 28;   // rows above the water that the reflection reads
constexpr int NE = 56;    // embers
constexpr int NEV = 6;    // events kept
constexpr int NRG = 96;   // points on a ring
constexpr int TWR = 2048000;  // a turn of the 128 texel texture in Q4 texels times 1000
constexpr int RSEED = 9217;

// knobs, opening where the Lab opens them
float spinK = 0.0f;
float fuelK = 2.0f;
float draftK = 0.0f;
float brkK = 0.06f;

static int16_t SIN[1024];  // Q14, 1024 steps a turn
static int16_t ASN[257];
static uint8_t YR[256], YG[256], YB[256], BR[256], BG[256], BB[256];
static int16_t PY[384], PBL[384];
static int16_t RSY[512], RSB[512], VFY[512], VFB[512], OFS[512], FLR[512];
static int16_t ARM[256];
static int16_t HALO[64];
static int16_t WALL[4];
static int16_t RFL[NRF];
constexpr int NPF = 10;   // puffs of brightness climbing the column
constexpr int NWN = 45;   // corners of the swell's grid on the water, 9 by 5
static int16_t BUMP[64];
static int WFQ[NWN * 2], WOF[NWN * 2];

static uint32_t rs = 1u;
static uint32_t rnd() {
  rs ^= rs << 13;
  rs ^= rs >> 17;
  rs ^= rs << 5;
  return rs;
}

static uint32_t hashv(int x, int y, int s) {
  uint32_t h = (uint32_t)x * 0x27d4eb2du ^ (uint32_t)y * 0x165667b1u ^ (uint32_t)s * 0x9e3779b1u;
  h = (h ^ (h >> 15)) * 0x85ebca6bu;
  h = (h ^ (h >> 13)) * 0xc2b2ae35u;
  return h ^ (h >> 16);
}

static inline int phase(uint32_t t, uint32_t m) {
  return (int)(((t * m) >> 16) & 1023u);
}

static uint8_t* NZ = nullptr;  // 128 by 128, from PFMem
static uint32_t* em = nullptr;
static uint8_t* fb = nullptr;

static int octv(int lg, int seed, int x, int y) {
  const int n = 128 >> lg;
  const int ix = x >> lg;
  const int iy = y >> lg;
  const int fx = (x & ((1 << lg) - 1)) << (8 - lg);
  const int fy = (y & ((1 << lg) - 1)) << (8 - lg);
  const int sx = (((fx * fx) >> 8) * (768 - 2 * fx)) >> 8;
  const int sy = (((fy * fy) >> 8) * (768 - 2 * fy)) >> 8;
  const int jx = (ix + 1) & (n - 1);
  const int jy = (iy + 1) & (n - 1);
  const int a = (int)(hashv(ix, iy, seed) & 255u);
  const int b = (int)(hashv(jx, iy, seed) & 255u);
  const int c = (int)(hashv(ix, jy, seed) & 255u);
  const int d = (int)(hashv(jx, jy, seed) & 255u);
  const int p = a + (((b - a) * sx) >> 8);
  const int q = c + (((d - c) * sx) >> 8);
  return p + (((q - p) * sy) >> 8);
}

static void ramp(uint8_t* o_r, uint8_t* o_g, uint8_t* o_b, const int* st, const int* cr, const int* cg, const int* cb, int n) {
  for (int s = 0; s + 1 < n; s++) {
    const int w = st[s + 1] - st[s];
    for (int i = 0; i < w; i++) {
      o_r[st[s] + i] = (uint8_t)(cr[s] + (((cr[s + 1] - cr[s]) * i) / w));
      o_g[st[s] + i] = (uint8_t)(cg[s] + (((cg[s + 1] - cg[s]) * i) / w));
      o_b[st[s] + i] = (uint8_t)(cb[s] + (((cb[s + 1] - cb[s]) * i) / w));
    }
  }
  o_r[255] = (uint8_t)cr[n - 1];
  o_g[255] = (uint8_t)cg[n - 1];
  o_b[255] = (uint8_t)cb[n - 1];
}

static bool tabled = false;
static void buildTables() {
  if (tabled) return;
  for (int i = 0; i < 512; i++) {
    const int v = i * (512 - i);
    const int q = (int)(((int64_t)v * 262144) / (1310720 - 4 * v));
    SIN[i] = (int16_t)q;
    SIN[i + 512] = (int16_t)(-q);
  }
  {
    int j = 0;
    for (int i = 0; i <= 256; i++) {
      const int target = i * 64;
      while (j < 256 && SIN[j + 1] <= target) j++;
      int k = j;
      if (j < 256 && target - SIN[j] > SIN[j + 1] - target) k = j + 1;
      ASN[i] = (int16_t)(k * 2);
    }
  }
  {
    const int ys[7] = {0, 22, 56, 96, 140, 190, 255};
    const int yr[7] = {0, 34, 150, 232, 255, 255, 255};
    const int yg[7] = {0, 3, 22, 70, 138, 200, 244};
    const int yb[7] = {0, 1, 2, 5, 18, 72, 190};
    ramp(YR, YG, YB, ys, yr, yg, yb, 7);
    const int bs[7] = {0, 24, 70, 120, 170, 215, 255};
    const int br[7] = {0, 4, 14, 40, 110, 190, 238};
    const int bg[7] = {0, 6, 52, 150, 235, 250, 255};
    const int bb[7] = {0, 30, 150, 255, 255, 255, 255};
    ramp(BR, BG, BB, bs, br, bg, bb, 7);
  }
  for (int a = 0; a < 384; a++) {
    const int f2 = (a * a) >> 8;
    const int f4 = (f2 * f2) >> 8;
    const int f6 = (f4 * f2) >> 8;
    PY[a] = (int16_t)(65536 / (256 + ((f6 * 670) >> 8)));
    int e = 256;
    if (a > 240) e = a >= 296 ? 0 : ((296 - a) * 256) / 56;
    PBL[a] = (int16_t)(((90 + ((f2 * 166) >> 8)) * e) >> 8);
  }
  for (int q = 0; q < 512; q++) {
    RSY[q] = (int16_t)(q <= 256 ? 256 - ((q * q) >> 9) : 0);
    RSB[q] = (int16_t)(q <= 256 ? 256 - q : 0);
    VFY[q] = (int16_t)(q <= 256 ? 256 - ((q * q) >> 9) - (q >> 3) : (96 * (512 - q)) >> 8);
    VFB[q] = (int16_t)(q <= 200 ? 256 : q < 256 ? ((256 - q) * 256) / 56 : (70 * (512 - q)) >> 8);
    OFS[q] = (int16_t)(q <= 77 ? 0 : q <= 256 ? ((q - 77) * 140) / 179 : 140 + (((q - 256) * 40) >> 8));
    FLR[q] = (int16_t)(q <= 128 ? 110 - ((q * 110) >> 7) : 0);
  }
  for (int p = 0; p < 256; p++) {
    const int c = p < 128 ? p : 256 - p;
    ARM[p] = 0;
    if (c < 48) {
      const int w = 256 - ((c * c * 256) / 2304);
      ARM[p] = (int16_t)((w * w) >> 8);
    }
  }
  for (int d = 0; d < 64; d++) HALO[d] = (int16_t)((256 * 30) / (30 + d * d));
  WALL[0] = 40;
  WALL[1] = 150;
  WALL[2] = 70;
  WALL[3] = 0;
  for (int d = 0; d < NRF; d++) RFL[d] = (int16_t)((230 * 60) / (60 + d * 6));
  for (int i = 0; i < 64; i++) BUMP[i] = (int16_t)((16384 + SIN[(i * 8 + 256) & 1023]) >> 7);
  for (int i = 0; i < NWN * 2; i++) {
    WFQ[i] = 900 + (int)(hashv(i, 601, 7) % 4200u);
    WOF[i] = (int)(hashv(i, 602, 7) & 1023u);
  }
  tabled = true;
}

static bool built = false;
static bool first = true;
static uint32_t tr = 0u, tms = 0u;
static int seedv = 0;
static int spS = 2048, fuS = 2048, drS = 0, bkS = 250;
static int mA = 0, mvv = 0, mode = 0;
static uint32_t nextEv = 0u;
static int evK = 0, ei = 0;
static int32_t evT[NEV], evKind[NEV], evId[NEV];
static int rot1 = 0, rot2 = 0, rise1 = 0, rise2 = 0, ppAcc = 0;
static int vx = 0, vh = 256, vw = 256, vb = 256, tvx = 0, tvh = 256, tvw = 256, tvb = 256;

void setup() {
  buildTables();
  if (!NZ) NZ = (uint8_t*)PFMem::alloc(16384);
  if (!em) em = (uint32_t*)PFMem::alloc((size_t)NPX * 4);
  if (!fb) fb = (uint8_t*)PFMem::alloc((size_t)NRF * W * 3);
  if (!NZ || !em || !fb) return;
  for (int y = 0; y < 128; y++) {
    for (int x = 0; x < 128; x++) {
      int v = (octv(4, RSEED, x, y) * 128 + octv(3, RSEED + 1, x, y) * 77 + octv(2, RSEED + 2, x, y) * 51) >> 8;
      v = 128 + (((v - 128) * 400) >> 8);
      NZ[y * 128 + x] = (uint8_t)(v < 0 ? 0 : v > 255 ? 255 : v);
    }
  }
  rs = esp_random() | 1u;
  for (int i = 0; i < 8; i++) rnd();
  seedv = (int)(rnd() & 0xffffu);
  tms = 30000u + (rnd() & 8191u);
  for (int i = 0; i < NEV; i++) {
    evT[i] = (int32_t)(tms - 100000u);
    evKind[i] = 0;
    evId[i] = 0;
  }
  first = true;
  tr = 0u;
  spS = 2048;
  fuS = 2048;
  drS = 0;
  bkS = 250;
  mA = 0;
  mvv = 0;
  mode = 0;
  nextEv = 0u;
  evK = 0;
  ei = 0;
  rot1 = rot2 = rise1 = rise2 = ppAcc = 0;
  vx = tvx = 0;
  vh = tvh = vw = tvw = vb = tvb = 256;
  built = true;
}

// every spell stands a little differently: off to one side, taller or squat, fat or thin, brighter or dimmer
static void pick() {
  const uint32_t h = hashv(evK, 31, seedv);
  tvx = ((int)(h & 255u) - 128) * 16;
  tvh = 205 + (int)((h >> 8) & 127u);
  tvw = 220 + (int)((h >> 15) & 63u);
  tvb = 214 + (int)((h >> 21) & 63u);
}

static void fire(uint32_t t, int kind) {
  const int e = ei;
  ei = e + 1 == NEV ? 0 : e + 1;
  evT[e] = (int32_t)t;
  evKind[e] = kind;
  evId[e] = ++evK;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &spinK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &fuelK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &draftK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &brkK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!built || !NZ || !em || !fb) return;
  const uint32_t us = (uint32_t)(dt * 1000000.0f + 0.5f);
  tr += us;
  uint32_t msu = tr / 1000u;
  if (msu > 250u) msu = 250u;
  tr -= (tr / 1000u) * 1000u;
  tms += msu;
  const int ms = (int)msu;
  const uint32_t t = tms;
  const int tsp = PFMath::ifloor((spinK + 1.0f) * 2048.0f);
  const int tfu = PFMath::ifloor(fuelK * 1024.0f);
  const int tdr = PFMath::ifloor(draftK * 4096.0f);
  const int tbk = PFMath::ifloor(brkK * 4096.0f);
  if (first) {
    first = false;
    spS = tsp;
    fuS = tfu;
    drS = tdr;
    bkS = tbk;
    nextEv = t + 9000u + (hashv(1, 9, seedv) % 3000u);
    fire(t - 30000u, 0);
    pick();
    vx = tvx;
    vh = tvh;
    vw = tvw;
    vb = tvb;
  } else {
    spS += ((tsp - spS) * ms) / 300;
    fuS += ((tfu - fuS) * ms) / 300;
    drS += ((tdr - drS) * ms) / 300;
    bkS += ((tbk - bkS) * ms) / 300;
    vx += ((tvx - vx) * ms) / 1500;
    vh += ((tvh - vh) * ms) / 1500;
    vw += ((tvw - vw) * ms) / 1500;
    vb += ((tvb - vb) * ms) / 1500;
  }
  const int sp = spS >> 4;
  const int fu = fuS >> 4;
  if ((int32_t)(t - nextEv) >= 0) {
    const uint32_t h = hashv(evK, 5, seedv);
    if (mode == 0) {
      mode = 1;
      fire(t, 1);
      pick();
      nextEv = t + 18000u + (h % 22000u);
    } else {
      mode = 0;
      fire(t, 0);
      pick();
      nextEv = t + 14000u + (h % 20000u) + (uint32_t)(fu * 40);
    }
  }
  const int mT = mode ? 256 : 0;
  if (mode) {
    const int v = mA + ((ms * 100) >> 10);
    mA = v < mT ? v : mT;
  } else {
    const int v = mA - ((ms * 291) >> 10);
    mA = v > mT ? v : mT;
  }
  int mv = mA + (bkS >> 4);
  mv = mv < 0 ? 0 : mv > 256 ? 256 : mv;
  mvv = mv;
  const int rr = 300 + sp * 3;
  rot1 = (rot1 + ms * rr) % TWR;
  rot2 = (rot2 + ((ms * rr * 13) >> 3)) % TWR;
  const int rise = 160 + ((sp + fu) >> 2);
  rise1 = (rise1 + ms * rise) % TWR;
  rise2 = (rise2 + ((ms * rise * 13) >> 3)) % TWR;
  ppAcc = (ppAcc + ms * (300 + sp * 2)) % 1024000;
}

// ---- drawing
static int CXQ[H], RQ[H], IRQ[H], X0[H], X1[H], VHL[H], VHS[H], OFR[H], FLO[H];
static int PGL[H], PGR[H];
static int WGN[NWN], WRW[9];
static int AR1[H], AR2[H], VR1[H], VR2[H], HR[H];
static int COL[256];
static int PROF[384];

static void splat(int xq, int yq, int r, int g, int b) {
  const int x0 = xq >> 8, y0 = yq >> 8;
  const int fx = xq & 255, fy = yq & 255;
  for (int k = 0; k < 4; k++) {
    const int xx = x0 + (k & 1), yy = y0 + (k >> 1);
    if (xx < 0 || xx >= W || yy < 0 || yy >= H) continue;
    const int w = (((k & 1) ? fx : 256 - fx) * ((k >> 1) ? fy : 256 - fy)) >> 8;
    if (w == 0) continue;
    const int i = yy * W + xx;
    const uint32_t v = em[i];
    int rr = (int)(v >> 20) + ((r * w) >> 8);
    int gg = (int)((v >> 10) & 1023u) + ((g * w) >> 8);
    int bb = (int)(v & 1023u) + ((b * w) >> 8);
    if (rr > 1023) rr = 1023;
    if (gg > 1023) gg = 1023;
    if (bb > 1023) bb = 1023;
    em[i] = ((uint32_t)rr << 20) | ((uint32_t)gg << 10) | (uint32_t)bb;
  }
}

static void ring(int cxq, int cyq, int rxq, int ryq, int amp, int hotp, int r, int g, int b) {
  for (int k = 0; k < NRG; k++) {
    const int ang = (k * 1024) / NRG;
    const int cs = SIN[(ang + 256) & 1023];
    const int sn = SIN[ang];
    const int hot = 170 + (SIN[(ang * 2 - hotp) & 1023] >> 8);
    const int fr = 200 + (sn >> 8);
    const int a = (((amp * hot) >> 8) * fr) >> 8;
    splat(cxq + ((rxq * cs) >> 14), cyq + ((ryq * sn) >> 14), (r * a) >> 8, (g * a) >> 8, (b * a) >> 8);
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!built || !NZ || !em || !fb) {
    PFCanvas::present();
    return;
  }
  const uint32_t t = tms;
  for (int i = 0; i < NPX; i++) em[i] = 0u;
  const int mv = mvv;
  const int na = 256 - mv;
  const int sp = spS >> 4;
  const int fu = fuS >> 4;
  const int dr = drS >> 4;

  int hy = 30 + ((sp * 40) >> 8) + ((fu * 26) >> 8);
  const int hb = 27 + ((sp * 14) >> 8) + ((fu * 12) >> 8);
  int flare = 0;
  int flash = 0;
  for (int e = 0; e < NEV; e++) {
    const int age = (int32_t)(t - (uint32_t)evT[e]);
    if (age >= 0 && age < 4000) {
      if (evKind[e] == 0) flare += 256 - ((age * 256) >> 12);
      else if (age < 700) flash += 256 - ((age * 256) / 700);
    }
  }
  flare = flare > 256 ? 256 : flare;
  flash = flash > 256 ? 256 : flash;
  hy += (flare * 16) >> 8;
  int Hf = hy + (((hb - hy) * mv) >> 8);
  const int pul = (SIN[phase(t, 2711)] * 3 + SIN[phase(t, 1493)] * 2 + SIN[phase(t, 811)] * 2) >> 7;
  Hf += (Hf * pul) >> 12;
  Hf = (Hf * vh) >> 8;
  if (Hf < 20) Hf = 20;
  const int ry = 3000 - ((sp * 1500) >> 8) + ((fu * 500) >> 8);
  const int rty = (ry * (190 - (sp >> 2))) >> 8;
  const int rb = 2250 + sp;
  const int rtb = (rb * 92) >> 8;
  int hot = 256 + ((fu * 40) >> 8) + ((sp * 50) >> 8) + ((flare * 50) >> 8) + ((flash * 120) >> 8) + ((mv * 90) >> 8) + ((SIN[phase(t, 1777)] * 36 + SIN[phase(t, 4177)] * 24) >> 14);
  hot = (hot * vb) >> 8;
  const int wander = (SIN[phase(t, 2311)] * 4 + SIN[phase(t, 3719)] * 3 + SIN[phase(t, 1213)] * 2) >> 6;
  const int sway = (SIN[phase(t, 3137)] * 3 + SIN[phase(t, 1913)] * 2 + SIN[phase(t, 5011)]) >> 6;
  const int pa = (((700 + sp * 3) * na) + (150 * mv)) >> 8;
  const int pp = ppAcc / 1000;
  const int tw = 10 + ((sp * 14) >> 8);
  const int armamt = (((130 + (sp >> 2)) * na) + (90 * mv)) >> 8;
  const int rotA1 = rot1 / 1000;
  const int rotA2 = rot2 / 1000;
  const int riseA1 = rise1 / 1000;
  const int riseA2 = rise2 / 1000;

  const int dip = (mv * na * 90) >> 14;
  for (int i = 0; i < 256; i++) {
    const int r = ((int)YR[i] * na + (int)BR[i] * mv) >> 8;
    const int g = ((((int)YG[i] * na + (int)BG[i] * mv) >> 8) * (256 - dip)) >> 8;
    const int b = ((int)YB[i] * na + (int)BB[i] * mv) >> 8;
    COL[i] = (r << 16) | (g << 8) | b;
  }
  for (int i = 0; i < 384; i++) PROF[i] = (PY[i] * na + PBL[i] * mv) >> 8;
  const int wam = 128 + (na >> 1);
  const int wtr = (256 * na + 140 * mv) >> 8;
  const int wtg = (150 * na + 220 * mv) >> 8;
  const int wtb = (60 * na + 256 * mv) >> 8;
  const int hcr = (170 * na + 40 * mv) >> 8;
  const int hcg = (70 * na + 80 * mv) >> 8;
  const int hcb = (14 * na + 230 * mv) >> 8;

  for (int i = 0; i < NWN; i++) {
    WGN[i] = 256 + ((SIN[(phase(t, (uint32_t)WFQ[i * 2]) + WOF[i * 2]) & 1023] * 90 + SIN[(phase(t, (uint32_t)WFQ[i * 2 + 1]) + WOF[i * 2 + 1]) & 1023] * 50) >> 14);
  }

  for (int h = 0; h <= WY; h++) {
    PGL[h] = 256;
    PGR[h] = 256;
  }
  for (int k = 0; k < NPF; k++) {
    const uint32_t hk = hashv(k, 91, seedv);
    const uint32_t per = 2600u + (hk & 2047u);
    const uint32_t tt = t + ((hk >> 11) & 8191u);
    const uint32_t ep = tt / per;
    const int age = (int)(tt - ep * per);
    const uint32_t hj = hashv((int)ep, k, seedv + 9);
    const int env = SIN[(age * 512) / (int)per] >> 6;
    const int A = ((((int)(hj & 255u) - 128) * 3 * env) >> 9);
    const int vel = 10 + (int)((hj >> 8) & 15u);
    const int hp = (age * vel) / 1000;
    const int w = 6 + (int)((hj >> 12) & 7u) * 2;
    const int inv = (64 * 256) / w;
    const int bias = (((((int)((hj >> 16) & 255u)) - 128) * 3) >> 1);
    const int AL = (A * (256 + bias)) >> 8;
    const int AR = (A * (256 - bias)) >> 8;
    const int lo = hp - w + 1 < 0 ? 0 : hp - w + 1;
    const int hi = hp + w - 1 > WY ? WY : hp + w - 1;
    for (int h = lo; h <= hi; h++) {
      const int d = h > hp ? h - hp : hp - h;
      const int bm = BUMP[(d * inv) >> 8];
      PGL[h] += (AL * bm) >> 8;
      PGR[h] += (AR * bm) >> 8;
    }
  }

  for (int y = 0; y < H; y++) {
    if (y > WY) {
      HR[y] = 0;
      X0[y] = 1;
      X1[y] = 0;
      continue;
    }
    const int h = WY - y;
    int s = (h * 256) / Hf;
    if (s > 511) s = 511;
    const int sn = s > 256 ? 256 : s;
    const int ryv = rty + (((ry - rty) * RSY[s]) >> 8);
    const int rbv = rtb + (((rb - rtb) * RSB[s]) >> 8);
    int R = ryv + (((rbv - ryv) * mv) >> 8);
    if (s > 256) R += ((s - 256) * R) >> 9;
    R = (R * vw) >> 8;
    if (R < 256) R = 256;
    const int lean = (((dr * ((sn * sn) >> 8)) * 18) >> 8) + ((sway * ((sn * sn) >> 8)) >> 8);
    const int prec = (((SIN[(pp - h * 9) & 1023] * pa) >> 14) * sn) >> 8;
    int cx = (32 << 8) + wander + vx + ((dr * 1200) >> 8) + lean + prec;
    cx = cx < (6 << 8) ? (6 << 8) : cx > (57 << 8) ? (57 << 8) : cx;
    CXQ[y] = cx;
    RQ[y] = R;
    IRQ[y] = 16777216 / R;
    const int half = (R * 358) >> 8;
    const int a0 = (cx - half) >> 8;
    const int a1 = (cx + half) >> 8;
    X0[y] = a0 < 0 ? 0 : a0;
    X1[y] = a1 > W - 1 ? W - 1 : a1;
    const int vf = (VFY[s] * na + VFB[s] * mv) >> 8;
    const int gl = PGL[h] < 60 ? 60 : PGL[h] > 520 ? 520 : PGL[h];
    const int gr = PGR[h] < 60 ? 60 : PGR[h] > 520 ? 520 : PGR[h];
    const int vb0 = (vf * hot) >> 8;
    const int vhl = (vb0 * gl) >> 8;
    const int vhr = (vb0 * gr) >> 8;
    VHL[y] = vhl;
    VHS[y] = X1[y] >= X0[y] ? ((vhr - vhl) * 256) / (X1[y] - X0[y] + 1) : 0;
    OFR[y] = (OFS[s] * na) >> 8;
    FLO[y] = FLR[s];
    AR1[y] = rotA1 + tw * h;
    AR2[y] = rotA2 + 2 * tw * h + 800;
    VR1[y] = h * 7 - riseA1;
    VR2[y] = h * 13 - riseA2;
    const int hr = (((vf * R) >> 11) * ((gl + gr) >> 1)) >> 8;
    HR[y] = hr > 255 ? 255 : hr;
  }

  const int bx = CXQ[WY];
  int rpx = ((RQ[WY] * 300) >> 8) + (fu << 2);
  rpx += (SIN[phase(t, 2017)] * rpx) >> 16;
  const int rrx = (rpx * na + (1920 * mv)) >> 8;
  ring(bx, WY << 8, rrx, rrx >> 2, 150 + (fu >> 2) + ((mv * 40) >> 8), (int)((t >> 3) & 1023u), (230 * na + 60 * mv) >> 8, (150 * na + 150 * mv) >> 8, (40 * na + 255 * mv) >> 8);
  const int tx = CXQ[(WY - Hf) < 0 ? 0 : WY - Hf];
  if (mv > 30) {
    ring(tx, (WY - Hf) << 8, 2300 + (sp << 2), 700, ((mv - 30) * 480) >> 8, (int)((t >> 2) & 1023u), 230, 160, 255);
  }
  for (int e = 0; e < NEV; e++) {
    const int age = (int32_t)(t - (uint32_t)evT[e]);
    if (age >= 0 && age < 2200) {
      const int rad = 800 + age * 8;
      const int am = ((256 - ((age * 256) / 2200)) * 120) >> 8;
      if (evKind[e] == 0) ring(bx, WY << 8, rad, rad >> 2, am, 0, 255, 220, 120);
      else ring(bx, WY << 8, rad, rad >> 2, am, 0, 160, 190, 255);
    }
  }

  const int dens = (na * (60 + (sp >> 2) + (fu >> 2))) >> 8;
  for (int i = 0; i < NE; i++) {
    const uint32_t hi = hashv(i, 77, seedv);
    const uint32_t per = 1100u + (hi & 1023u);
    const uint32_t off = (hi >> 10) & 8191u;
    const uint32_t tt = t + off;
    const uint32_t ep = tt / per;
    const int age = (int)(tt - ep * per);
    const int life = (int)per - 150;
    if (age >= life) continue;
    const uint32_t hj = hashv((int)ep, i, seedv + 5);
    if ((int)((hj >> 8) & 255u) >= dens) continue;
    for (int k = 0; k < 3; k++) {
      const int a = age - k * 70;
      if (a < 0) break;
      const int row = WY - (((a * (6 + (int)(hj & 7u))) >> 8) + ((a * a) >> 17));
      if (row < 0) break;
      const int rho = 90 + (int)((hj >> 16) & 127u) + (a >> 4);
      const int ang = (int)((hj >> 4) & 1023u) + ((a * (300 + sp * 2)) >> 10);
      const int R = RQ[row];
      const int xq = CXQ[row] + ((((R * rho) >> 8) * SIN[ang & 1023]) >> 14) + ((dr * ((a * a) >> 12)) >> 6);
      const int yq = (WY << 8) - ((a * (6 + (int)(hj & 7u))) + ((a * a) >> 9));
      const int te = 255 - ((a * 255) / life);
      const int front = 200 + (SIN[(ang + 256) & 1023] >> 9);
      int amp = (((na * te) >> 8) * front) >> 8;
      amp = (amp * (k == 0 ? 256 : k == 1 ? 150 : 70)) >> 8;
      splat(xq, yq, ((int)YR[te] * amp) >> 8, ((int)YG[te] * amp) >> 8, ((int)YB[te] * amp) >> 8);
    }
  }

  for (int y = 0; y < H; y++) {
    if (y <= WY) {
      const int hr = HR[y];
      const int cxi = CXQ[y] >> 8;
      const int x0 = X0[y];
      const int x1 = X1[y];
      const int irq = IRQ[y];
      const int cxq = CXQ[y];
      const int vhl = VHL[y];
      const int vhs = VHS[y];
      const int ofr = OFR[y];
      const int flo = FLO[y];
      const int ar1 = AR1[y];
      const int ar2 = AR2[y];
      const int rowA = ((VR1[y] >> 4) & 127) << 7;
      const int rowB = ((VR2[y] >> 4) & 127) << 7;
      for (int x = 0; x < W; x++) {
        int r = 0, g = 0, b = 0;
        if (hr > 0) {
          const int d = x > cxi ? x - cxi : cxi - x;
          const int hh = (hr * HALO[d]) >> 8;
          r = (hh * hcr) >> 9;
          g = (hh * hcg) >> 9;
          b = (hh * hcb) >> 9;
          if (x < 4 || x > 59) {
            const int wl = (hr * WALL[x < 4 ? x : 63 - x]) >> 9;
            r += (wl * hcr) >> 8;
            g += (wl * hcg) >> 8;
            b += (wl * hcb) >> 8;
          }
        }
        if (x >= x0 && x <= x1) {
          const int u = (((x << 8) - cxq) * irq) >> 16;
          const int au = u < 0 ? -u : u;
          const int a = u < 0 ? -ASN[au > 256 ? 256 : au] : ASN[au > 256 ? 256 : au];
          const int n1 = NZ[rowA | (((a + ar1) >> 4) & 127)];
          const int n2 = NZ[rowB | ((((a << 1) + ar2) >> 4) & 127)];
          const int nz = (n1 * 150 + n2 * 106) >> 8;
          const int nzc = 128 + (((nz - 128) * (na + 70)) >> 8);
          int nzm = flo + ((nzc * (256 - flo)) >> 8) + ((ARM[(((a + ar1) * 2) >> 3) & 255] * armamt) >> 8);
          nzm = nzm > 255 ? 255 : nzm;
          const int v = nzm - ofr;
          if (v > 0 && au < 384) {
            const int vht = vhl + ((vhs * (x - x0)) >> 8);
            int T = (((v * PROF[au]) >> 8) * vht) >> 8;
            T = T > 255 ? 255 : T;
            const int c = COL[T];
            r += c >> 16;
            g += (c >> 8) & 255;
            b += c & 255;
          }
        }
        const uint32_t e = em[y * W + x];
        if (e != 0u) {
          r += (int)(e >> 20);
          g += (int)((e >> 10) & 1023u);
          b += (int)(e & 1023u);
        }
        r = r > 255 ? 255 : r;
        g = g > 255 ? 255 : g;
        b = b > 255 ? 255 : b;
        if (y > WY - NRF) {
          const int o = ((y - (WY - NRF + 1)) * W + x) * 3;
          fb[o] = (uint8_t)r;
          fb[o + 1] = (uint8_t)g;
          fb[o + 2] = (uint8_t)b;
        }
        PFCanvas::setPixel(x, y, (uint8_t)r, (uint8_t)g, (uint8_t)b);
      }
    } else {
      const int dd = y - WY;
      const int refl = RFL[dd - 1];
      const int wb = (dd - 1) >> 3;
      const int wf = ((dd - 1) & 7) << 5;
      for (int i = 0; i < 9; i++) WRW[i] = WGN[wb * 9 + i] + (((WGN[wb * 9 + 9 + i] - WGN[wb * 9 + i]) * wf) >> 8);
      for (int x = 0; x < W; x++) {
        const int sh = (((SIN[(x * 37 + dd * 61 + (int)(t >> 4)) & 1023] * dd) >> 8) * wam) >> 16;
        int xs = x + sh;
        xs = xs < 0 ? 0 : xs > W - 1 ? W - 1 : xs;
        const int o = ((WY - dd - (WY - NRF + 1)) * W + xs) * 3;
        const int md = 200 + (SIN[(dd * 61 + x * 9 - (int)(t >> 3)) & 1023] >> 9) + (SIN[(dd * 140 + x * 3 - (int)(t >> 3)) & 1023] >> 8);
        const int wx = x >> 3;
        const int wg = WRW[wx] + (((WRW[wx + 1] - WRW[wx]) * ((x & 7) << 5)) >> 8);
        const int rf = (((refl * md) >> 8) * wg) >> 8;
        int r = ((int)fb[o] * rf) >> 8;
        int g = ((int)fb[o + 1] * rf) >> 8;
        int b = ((int)fb[o + 2] * rf) >> 8;
        r = (r * wtr) >> 8;
        g = (g * wtg) >> 8;
        b = (b * wtb) >> 8;
        const uint32_t e = em[y * W + x];
        if (e != 0u) {
          r += (int)(e >> 20);
          g += (int)((e >> 10) & 1023u);
          b += (int)(e & 1023u);
        }
        r = r > 255 ? 255 : r;
        g = g > 255 ? 255 : g;
        b = b > 255 ? 255 : b;
        PFCanvas::setPixel(x, y, (uint8_t)r, (uint8_t)g, (uint8_t)b);
      }
    }
  }
  PFCanvas::present();
}
}  // namespace BlueWhirl
