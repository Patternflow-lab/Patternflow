// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Methane Cirrus
// Author:  patternflow-lab
// Lineage: the narrow-angle frames Voyager 2 took of Neptune on 25 August 1989, two hours before its closest approach, in which bright cloud streaks near 27 degrees north cast shadows on the blue deck below them and so gave their height, about 50 km (from memory, not checked); the streaks here are about seven times that high so the shadows clear them on a globe 168 LEDs across, and the rotation is one turn in 311 seconds at the equator and 160 near the pole; the shadow is the Sun's ray through each point of a streak followed down to the deck, and a streak stays lit until the Sun's ray to it grazes the globe, a distance past the terminator that grows as the square root of its height; the red of the last light is this pattern's guess from Rayleigh scattering along a grazing path; original, pattern round 411
// Twin:    incoming/pattern-study/patterns/methane-cirrus.js (the JavaScript is the source of truth)
//
// The device's copy of Methane Cirrus, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integers. setup() builds the tables once: the sine, the
// globe's height by radius, the deck's light by the Sun's height, its bands
// by latitude, how far a shadow is thrown by the Sun's height, the soft dot a
// point of cirrus leaves at each of 16 places inside a LED, and the two
// colour ramps. A frame has two parts. The first draws streaks into sheets
// the size of the panel: cover, light and shadow. There are 54 streaks and a
// frame draws a third of them, their cover for three frames and then their
// shadows for three, into sheets that are not on show. A sheet goes on show
// when it is whole. A streak moves a third of an LED in 200 ms at the
// most, and a quarter of an LED is the finest place a dot has, so six frames
// to a round loses next to nothing that could be seen, and every frame costs
// the same. Seventeen trial points find which sixteenths of a streak come within
// 16 LEDs of the panel, and only those are walked, a point to a LED of
// length. A point takes two sines by table and five dot products. A point of
// shadow takes one divide and a table read for its throw as well. Each
// leaves one dot of nine LEDs. The second part is one pass over the panel. A
// row starts at the limb, which the height table gives, and stops at the
// terminator: the panel shows the globe's sunward side and the Sun is never
// in front of it, so a row that has left the light does not come back into
// it, and past that only the LEDs under cirrus are visited. A LED on the lit
// deck takes one table read for its height, two dot products, four table
// reads for light, limb and band, one multiply for the shadow and one word
// of colour. A LED under cirrus takes a blend more. A LED nothing lights is
// not written, since setFrame() cleared it. With every streak walked on
// every frame and a square root for every shadow this measured 32.2 ms on
// twin.ts's estimate. Walked whole on one frame in three it measured 3.6 ms,
// but the estimate is the median frame and the third frame took 10.8. This
// form measured 5.5 ms at the opening and 9.0 with every knob at its most on
// work.ts's estimate. No libm call runs after setup() and nothing is
// allocated. PFMem gives the 48 KB of the six sheets and the 4 KB of the
// height table.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace MethaneCirrus {
const char* NAME = "Methane Cirrus";
const char* const KNOB_LABELS[4] = {"Sun", "Loft", "Cirrus", "Pole"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = FRAME_W;
constexpr int H = FRAME_H;
constexpr int NPX = W * H;
constexpr int ONE = 16777216;  // 1 in Q24
constexpr int HALO = 655360;   // how far past the limb the haze is drawn, in Q24 of radius squared
constexpr int REACH = 2097152; // and how far past it cirrus can be seen: five LEDs
constexpr int NSLOT = 18;      // latitudes that carry cirrus
constexpr int PER = 3;         // streaks a latitude
constexpr int NST = NSLOT * PER;
constexpr int NSP = 2;         // dark spots
// each spot: latitude (1/65536 turn), turn rate (1/16777216 turn a ms), half length and half height (Q12 of the radius), depth
static const int GLAT[NSP] = {4370, 9280};
static const int GRATE[NSP] = {45, 70};
static const int GA[NSP] = {820, 430};
static const int GB[NSP] = {420, 270};
static const int GDEP[NSP] = {176, 150};
// the latitudes that carry cirrus (1/65536 turn), in twos and threes with bare deck between: from 24 degrees south to 78 north
static const int16_t BLAT[NSLOT] = {-4369, -3823, -2185, -728, 546, 2002, 2549, 4005, 4733, 5279, 6736, 7282, 8738, 9830, 10376, 11651, 12743, 14199};

// knobs, opening where the Lab opens them
float sunK = 0.0f;
float loftK = 2.0f;
float cirrusK = 0.0f;
float poleK = 0.06f;

static int16_t SIN[1024];  // Q14, 1024 steps a turn
static uint8_t SUNF[520], SUNH[520];
static int16_t LDK[257];
static uint8_t RIM[257];
static uint8_t HZ[81];
static int16_t BAND[261];
static uint8_t GRZ[1024];
static int16_t SHD[256];
static uint8_t COV[256];
static int16_t SPT[257];
static int16_t GT[258];
static int GIA[NSP], GIB[NSP];
static int16_t PROF[65];
static int16_t KER[16 * 9];
static uint8_t DR[256], DG[256], DB[256], CR[256], CG[256], CB[256];
static uint32_t DCOL[384];  // the deck's ramp, three channels in one word; the deck's level can pass 255 before it is drawn, and the ramp holds its last colour there
static int16_t* ZT = nullptr;  // the globe's height by radius squared, 2048 steps, from PFMem
static uint8_t* mem0 = nullptr;
static uint8_t* cv = nullptr;  // what the streaks leave on the panel: cover,
static uint8_t* li = nullptr;  // light
static uint8_t* sh = nullptr;  // and shadow
// the sheets being drawn: a third of the streaks a frame, cover for three frames and then shadows for three, each sheet changing places with the one on show when it is whole
static uint8_t* cvB = nullptr;
static uint8_t* liB = nullptr;
static uint8_t* shB = nullptr;
static uint8_t cmxBuf[2][H];
static uint8_t* cmx = cmxBuf[0];  // by row, two more than the last LED with cover on it
static uint8_t* cmxB = cmxBuf[1];
static bool drawn = false;
static int job = 0;
static uint32_t tdraw = 0u;

static bool built = false;
static bool first = true;
static uint32_t tr = 0u;
static uint32_t tms = 0u;
static int seedv = 0;
static int k1s = 0, k2s = 0, k3s = 0, k4s = 0;
// the streaks
static int32_t slat[NST], slon[NST], srate[NST], stilt[NST], smea[NST], smk[NST], slen[NST];
static int32_t shgt[NST], swid[NST], samp[NST], srank[NST], st0[NST], slife[NST], sph[NST];
// the camera's wander
static uint32_t nextEp = 0u;
static int ep = 0;
static int dal = 0, dps = 0, dcx = 0, dcy = 0;
static int tdal = 0, tdps = 0, tdcx = 0, tdcy = 0;
// per frame, from update
static int sx = 0, sy = 0, sz = 0, px = 0, py = 0, pz = 0;
static int e1x = 0, e1y = 0, e1z = 0, e2x = 0, e2y = 0, e2z = 0;
static int r8 = 672, ir = 1560, cx8 = 704, cy8 = 784;
static int loft = 0, dens = 0;
// the dark spots: longitude, and per frame their place in the camera's frame
static int glon[NSP], gon[NSP];
static int gcx[NSP], gcy[NSP], gcz[NSP], gex[NSP], gey[NSP], gez[NSP], gnx[NSP], gny[NSP], gnz[NSP];
static int gx0[NSP], gx1[NSP], gy0[NSP], gy1[NSP];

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

// the whole part of a square root, a bit at a time
static int isqrt(int n) {
  if (n <= 0) return 0;
  int r = 0;
  int b = 1 << 30;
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

// a quotient rounded down, as the JavaScript's Math.floor rounds it
static int fdiv(int a, int b) {
  int q = a / b;
  if ((a % b != 0) && ((a < 0) != (b < 0))) q--;
  return q;
}

// the sine of an angle in 1/65536 of a turn, interpolated
static inline int sinQ(int a) {
  const int i = (a >> 6) & 1023;
  const int f = a & 63;
  const int s0 = SIN[i];
  return s0 + (((SIN[(i + 1) & 1023] - s0) * f) >> 6);
}
static inline int cosQ(int a) { return sinQ(a + 16384); }

static void ramp(uint8_t* orr, uint8_t* og, uint8_t* ob, const int* st, const int* cr, const int* cg, const int* cb, int n) {
  for (int s = 0; s + 1 < n; s++) {
    const int w = st[s + 1] - st[s];
    for (int i = 0; i < w; i++) {
      orr[st[s] + i] = (uint8_t)(cr[s] + ((cr[s + 1] - cr[s]) * i) / w);
      og[st[s] + i] = (uint8_t)(cg[s] + ((cg[s + 1] - cg[s]) * i) / w);
      ob[st[s] + i] = (uint8_t)(cb[s] + ((cb[s + 1] - cb[s]) * i) / w);
    }
  }
  orr[255] = (uint8_t)cr[n - 1];
  og[255] = (uint8_t)cg[n - 1];
  ob[255] = (uint8_t)cb[n - 1];
}

static void buildTables() {
  // sine from Bhaskara's rational approximation in integers
  for (int i = 0; i < 512; i++) {
    const int v = i * (512 - i);
    const int q = (int)(((int64_t)v * 262144) / (1310720 - 4 * v));
    SIN[i] = (int16_t)q;
    SIN[i + 512] = (int16_t)(-q);
  }
  for (int i = 0; i < 2048; i++) ZT[i] = (int16_t)isqrt((2048 - i) * 8192 - 4096);
  // the deck by the cosine of the Sun's zenith angle (Q8, index + 256): its brightness, and the haze the Sun still reaches
  for (int i = 0; i < 520; i++) {
    const int m = (i > 512 ? 512 : i) - 256;
    // a deep atmosphere scatters a little light past the line, so the cosine is lifted by 0.05
    int u = fdiv((m + 13) * 4096, 269);
    u = u < 0 ? 0 : u > 4096 ? 4096 : u;
    const int r1 = isqrt(u * 4096);
    const int r2 = isqrt(u * r1);
    const int f = (r2 * 235) >> 12;
    SUNF[i] = (uint8_t)(f > 255 ? 255 : f);
    int h = fdiv((m + 64) * 256, 140);
    h = h < 0 ? 0 : h > 256 ? 256 : h;
    SUNH[i] = (uint8_t)((((h * h) >> 8) * (768 - 2 * h)) >> 10);
  }
  // by the globe's height z / 16: how the deck dims toward the limb, and the lit haze that stands on the limb
  for (int i = 0; i <= 256; i++) {
    LDK[i] = (int16_t)(150 + ((isqrt(i * 256) * 106) >> 8));
    const int d = i < 60 ? 60 - i : 0;
    RIM[i] = (uint8_t)((d * d * 215) / 3600);
  }
  // haze past the limb by how far radius squared is past one (Q24 / 8192)
  for (int i = 0; i <= 80; i++) HZ[i] = (uint8_t)(((80 - i) * (80 - i) * 215) / 6400);
  // the deck's bands by the sine of the latitude (Q12 + 4160, / 32): two spare steps at either end
  for (int j = 0; j < 261; j++) {
    const int i = j < 2 ? 0 : j > 258 ? 256 : j - 2;
    int b = 250 + ((40 * SIN[(i * 9 + 140) & 1023]) >> 14) + ((22 * SIN[(i * 23 + 600) & 1023]) >> 14);
    if (i > 236) b -= (i - 236) * 3;  // the dark collar round the pole
    BAND[j] = (int16_t)b;
  }
  // how bright a streak is by how far the Sun's ray to it clears the globe (the cosine at the streak plus the dip of its horizon, Q10)
  for (int i = 0; i < 1024; i++) {
    const int v = i < 110 ? (i * 200) / 110 : 200 + ((i - 110) * 55) / 300;
    GRZ[i] = (uint8_t)(v > 255 ? 255 : v);
  }
  // what a shadow leaves of the deck's light, and how much of the deck a streak hides, by the strength the streak has there
  for (int i = 0; i < 256; i++) {
    const int d = (i * 172) >> 8;  // cirrus is thin: its shadow takes two thirds of the light at the most, and less toward its edge
    SHD[i] = (int16_t)(256 - d);
    const int c = (i * 3) >> 1;
    COV[i] = (uint8_t)(c > 250 ? 250 : c);
  }
  // how far past a streak its shadow lands, as a share of the dip of the streak's horizon (Q14), by that dip over the cosine of the Sun's zenith angle there (Q8)
  GT[0] = 0;
  for (int i = 1; i <= 256; i++) GT[i] = (int16_t)(((16384 - isqrt((65536 - i * i) << 12)) << 8) / i);
  GT[257] = GT[256];
  // a dark spot by where a LED lies in its ellipse (0 at the centre, 256 at the rim): level, then a soft edge
  for (int i = 0; i <= 256; i++) {
    int u = (256 - i) * 3;
    u = u > 256 ? 256 : u;
    SPT[i] = (int16_t)((((u * u) >> 8) * (768 - 2 * u)) >> 8);
  }
  for (int k = 0; k < NSP; k++) {
    GIA[k] = 268435456 / (GA[k] * GA[k]);
    GIB[k] = 268435456 / (GB[k] * GB[k]);
  }
  // along a streak, head to tail: it comes up fast and trails off
  for (int i = 0; i <= 64; i++) {
    const int up = i < 10 ? i * 26 : 256;
    const int dn = i > 16 ? 256 - ((i - 16) * (i - 16) * 256) / 2304 : 256;
    PROF[i] = (int16_t)(((up > 256 ? 256 : up) * (dn < 0 ? 0 : dn)) >> 8);
  }
  // a soft dot three LEDs across, for each quarter-LED place its centre can have
  for (int qy = 0; qy < 4; qy++)
    for (int qx = 0; qx < 4; qx++)
      for (int dy = -1; dy <= 1; dy++)
        for (int dx = -1; dx <= 1; dx++) {
          const int ex = dx * 8 - (qx * 2 + 1 - 4);
          const int ey = dy * 8 - (qy * 2 + 1 - 4);
          const int d2 = ex * ex + ey * ey;
          const int w = d2 < 164 ? ((164 - d2) * (164 - d2) * 256) / 26896 : 0;
          KER[(qy * 4 + qx) * 9 + (dy + 1) * 3 + dx + 1] = (int16_t)w;
        }
  // the colour ramps: the deck, and the cirrus by its light
  static const int ST1[6] = {0, 24, 70, 130, 190, 255};
  static const int R1[6] = {0, 0, 3, 12, 34, 120};
  static const int G1[6] = {0, 5, 28, 72, 132, 196};
  static const int B1[6] = {0, 36, 112, 190, 236, 255};
  ramp(DR, DG, DB, ST1, R1, G1, B1, 6);
  for (int i = 0; i < 384; i++) {
    const int k = i > 255 ? 255 : i;
    DCOL[i] = (uint32_t)DR[k] | ((uint32_t)DG[k] << 8) | ((uint32_t)DB[k] << 16);
  }
  static const int ST2[6] = {0, 30, 80, 140, 200, 255};
  static const int R2[6] = {0, 44, 156, 236, 250, 236};
  static const int G2[6] = {0, 6, 50, 142, 230, 244};
  static const int B2[6] = {0, 20, 60, 118, 220, 255};
  ramp(CR, CG, CB, ST2, R2, G2, B2, 6);
}

// a new streak on its latitude
static void respawn(int i, uint32_t t) {
  const int k = i / PER;
  const uint32_t h = rnd();
  const uint32_t h2 = rnd();
  // each streak a little off its latitude's line
  slat[i] = BLAT[k] + ((int)(h & 255u) - 128);
  slon[i] = (int32_t)((h >> 8) & 0xffffffu);
  // high latitudes go round faster than the equator
  const int sl = sinQ(slat[i]);
  srate[i] = 54 + ((((sl * sl) >> 14) * 45) >> 14) + (int)((h >> 24) & 7u);
  slen[i] = 5000 + (int)(h2 % 9000u);
  shgt[i] = 170 + (int)((h2 >> 13) & 127u) + (int)((h2 >> 20) & 63u);
  swid[i] = ((h2 >> 26) & 7u) < 5u ? 1 : 2;
  samp[i] = 200 + (int)((h2 >> 29) & 7u) * 8;
  const uint32_t h3 = rnd();
  srank[i] = (int)(h3 & 255u);
  slife[i] = 60000 + (int)((h3 >> 8) % 80000u);
  sph[i] = (int)((h3 >> 4) & 1023u);
  const uint32_t h4 = rnd();
  stilt[i] = (int)(h4 & 511u) - 256;
  smea[i] = 50 + (int)((h4 >> 9) & 127u);
  smk[i] = 1 + (int)((h4 >> 16) & 1u) + (int)((h4 >> 17) & 1u);
  st0[i] = (int32_t)t;
}

static void pickEpoch() {
  const uint32_t h = hashv(ep, 77, seedv);
  tdal = ((int)(h & 255u) - 128) * 4;          // the Sun's phase, about +-3 degrees
  tdps = ((int)((h >> 8) & 255u) - 128) * 3;   // its bearing, about +-2
  tdcx = ((int)((h >> 16) & 255u) - 128) >> 3; // the frame, +-2 LEDs
  tdcy = ((int)((h >> 24) & 255u) - 128) >> 3;
}

void setup() {
  if (!mem0) {
    mem0 = (uint8_t*)PFMem::alloc((size_t)2048 * sizeof(int16_t) + (size_t)NPX * 6);
    if (!mem0) return;
  }
  ZT = (int16_t*)mem0;
  cv = mem0 + (size_t)2048 * sizeof(int16_t);
  li = cv + NPX;
  sh = li + NPX;
  cvB = sh + NPX;
  liB = cvB + NPX;
  shB = liB + NPX;
  cmx = cmxBuf[0];
  cmxB = cmxBuf[1];
  buildTables();
  memset(cv, 0, (size_t)NPX * 6);
  memset(cmxBuf, 0, sizeof(cmxBuf));
  rs = esp_random() | 1u;
  for (int i = 0; i < 8; i++) rnd();
  seedv = (int)(rnd() & 0xffffu);
  tms = 30000u + (rnd() & 8191u);
  first = true;
  tr = 0u;
  k1s = k2s = k3s = k4s = 0;
  nextEp = 0u;
  ep = 0;
  dal = dps = dcx = dcy = 0;
  tdal = tdps = tdcx = tdcy = 0;
  drawn = false;
  job = 0;
  tdraw = 0u;
  built = true;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &sunK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &loftK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &cirrusK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &poleK, 0.0f, 1.0f, 1.0f / 48.0f);
  if (!built || !mem0) return;
  const uint32_t us = (uint32_t)(dt * 1000000.0f + 0.5f);
  tr += us;
  uint32_t msu = tr / 1000u;
  if (msu > 250u) msu = 250u;
  tr -= (tr / 1000u) * 1000u;
  tms += msu;
  const int ms = (int)msu;
  const uint32_t t = tms;
  const int t1 = PFMath::ifloor(sunK * 4096.0f);
  const int t2 = PFMath::ifloor(loftK * 1024.0f);
  const int t3 = PFMath::ifloor(cirrusK * 4096.0f);
  const int t4 = PFMath::ifloor(poleK * 4096.0f);
  if (first) {
    first = false;
    k1s = t1;
    k2s = t2;
    k3s = t3;
    k4s = t4;
    for (int i = 0; i < NST; i++) {
      respawn(i, t);
      // each is somewhere along its life already
      st0[i] = (int32_t)(t - (rnd() % (uint32_t)slife[i]));
    }
    for (int k = 0; k < NSP; k++) glon[k] = (int)(rnd() & 0xffffffu);
    nextEp = t + 5000u;
    pickEpoch();
    dal = tdal * 16;
    dps = tdps * 16;
    dcx = tdcx * 16;
    dcy = tdcy * 16;
  } else {
    k1s += ((t1 - k1s) * ms) / 300;
    k2s += ((t2 - k2s) * ms) / 300;
    k3s += ((t3 - k3s) * ms) / 300;
    k4s += ((t4 - k4s) * ms) / 300;
    dal += ((tdal * 16 - dal) * ms) / 5000;
    dps += ((tdps * 16 - dps) * ms) / 5000;
    dcx += ((tdcx * 16 - dcx) * ms) / 5000;
    dcy += ((tdcy * 16 - dcy) * ms) / 5000;
  }
  if ((int32_t)(t - nextEp) >= 0) {
    ep++;
    pickEpoch();
    nextEp = t + 6000u + (hashv(ep, 79, seedv) % 6000u);
  }
  for (int i = 0; i < NST; i++) {
    slon[i] = (slon[i] + srate[i] * ms) & 0xffffff;
    if ((int32_t)(t - (uint32_t)st0[i]) >= slife[i]) respawn(i, t);
  }
  for (int k = 0; k < NSP; k++) glon[k] = (glon[k] + GRATE[k] * ms) & 0xffffff;

  // the Sun: its phase angle from the line of sight, and its bearing on the panel
  const int k1q = k1s;
  const int al = 23120 - (k1q < 0 ? (k1q * 5100) >> 12 : (k1q * 3100) >> 12) + (dal >> 4);
  const int ps = 25120 + (dps >> 4);
  const int sa = sinQ(al);
  sx = (sa * cosQ(ps)) >> 14;
  sy = (sa * sinQ(ps)) >> 14;
  sz = cosQ(al);
  // the pole comes from the upper limb round into the crescent
  const int k4q = k4s;
  const int ppx = -6240 + ((k4q * -3900) >> 12);
  const int ppy = 14900 + ((k4q * -7870) >> 12);
  px = ppx;
  py = ppy;
  pz = isqrt(268435456 - ppx * ppx - ppy * ppy);
  const int pl = isqrt(ppx * ppx + ppy * ppy);
  e1x = fdiv(ppy * 16384, pl);
  e1y = -fdiv(ppx * 16384, pl);
  e1z = 0;
  e2x = (-pz * e1y) >> 14;
  e2y = (pz * e1x) >> 14;
  e2z = (ppx * e1y - ppy * e1x) >> 14;
  cx8 = 704 + (dcx >> 4);
  cy8 = 784 + (dcy >> 4);
  r8 = 672;
  ir = 1048576 / r8;
  // where the spots are: the centre, and the east and the poleward directions there
  for (int k = 0; k < NSP; k++) {
    const int sl = sinQ(GLAT[k]);
    const int cl = cosQ(GLAT[k]);
    const int lam = glon[k] >> 8;
    const int c = cosQ(lam);
    const int s = sinQ(lam);
    const int hx = (c * e1x + s * e2x) >> 14;
    const int hy = (c * e1y + s * e2y) >> 14;
    const int hz = (s * e2z) >> 14;
    gcx[k] = (cl * hx + sl * px) >> 14;
    gcy[k] = (cl * hy + sl * py) >> 14;
    gcz[k] = (cl * hz + sl * pz) >> 14;
    gex[k] = (c * e2x - s * e1x) >> 14;
    gey[k] = (c * e2y - s * e1y) >> 14;
    gez[k] = (c * e2z) >> 14;
    gnx[k] = (cl * px - sl * hx) >> 14;
    gny[k] = (cl * py - sl * hy) >> 14;
    gnz[k] = (cl * pz - sl * hz) >> 14;
    gon[k] = gcz[k] > 1200 ? 1 : 0;
    const int ext = ((GA[k] * r8) >> 15) + 3;  // LEDs
    const int gx = (cx8 + ((gcx[k] * r8) >> 14)) >> 3;
    const int gy = (cy8 - ((gcy[k] * r8) >> 14)) >> 3;
    gx0[k] = gx - ext;
    gx1[k] = gx + ext;
    gy0[k] = gy - ext;
    gy1[k] = gy + ext;
    if (gx1[k] < 0 || gx0[k] >= W || gy1[k] < 0 || gy0[k] >= H) gon[k] = 0;
  }
  // Loft 1 is 0.0075 of the radius, Q16
  loft = (k2s * 490) >> 10;
  // how much cirrus: a tenth of the streaks at the least, three quarters at the opening, all of them at the most
  const int k3q = k3s;
  dens = 200 + (k3q < 0 ? (k3q * 172) >> 12 : (k3q * 98) >> 12);
}

// a soft dot of cover (with its light) or of shadow, the larger value winning
static inline __attribute__((always_inline)) void dot(uint8_t* buf, uint8_t* lbuf, uint8_t* mx, int X8, int Y8, int a, int l) {
  const int ix = X8 >> 3;
  const int iy = Y8 >> 3;
  if (ix < -1 || ix > W || iy < -1 || iy > H) return;
  const int16_t* ker = KER + ((((Y8 & 7) >> 1) << 2) + ((X8 & 7) >> 1)) * 9;
  if (ix >= 1 && ix < W - 1 && iy >= 1 && iy < H - 1) {
    // all nine LEDs are on the panel
    int p = (iy - 1) * W + ix - 1;
    if (lbuf) {
      for (int r = 0; r < 3; r++, p += W, ker += 3)
        for (int j = 0; j < 3; j++) {
          const int v = (a * ker[j]) >> 8;
          const int o = buf[p + j];
          const bool w = v > o;
          buf[p + j] = (uint8_t)(w ? v : o);
          lbuf[p + j] = (uint8_t)(w ? l : lbuf[p + j]);
        }
      const uint8_t m = (uint8_t)(ix + 3);
      if (m > mx[iy - 1]) mx[iy - 1] = m;
      if (m > mx[iy]) mx[iy] = m;
      if (m > mx[iy + 1]) mx[iy + 1] = m;
    } else {
      for (int r = 0; r < 3; r++, p += W, ker += 3)
        for (int j = 0; j < 3; j++) {
          const int v = (a * ker[j]) >> 8;
          const int o = buf[p + j];
          buf[p + j] = (uint8_t)(v > o ? v : o);
        }
    }
    return;
  }
  int k = 0;
  for (int dy = -1; dy <= 1; dy++) {
    const int y = iy + dy;
    if (y < 0 || y >= H) {
      k += 3;
      continue;
    }
    for (int dx = -1; dx <= 1; dx++, k++) {
      const int x = ix + dx;
      if (x < 0 || x >= W) continue;
      const int v = (a * ker[k]) >> 8;
      const int p = y * W + x;
      if (v > buf[p]) {
        buf[p] = (uint8_t)v;
        if (lbuf) lbuf[p] = (uint8_t)l;
      }
    }
    if (lbuf && ix + 3 > mx[y]) mx[y] = (uint8_t)(ix + 3);
  }
}

// one point of a streak: its cover where it is seen (what & 1), and its shadow where the Sun's ray through it comes down on the deck (what & 2)
static inline __attribute__((always_inline)) void cirrus(int what, int wx, int wy, int wz, int a, int hgt, int dip, int rh) {
  if (wz < 500) return;
  // seen edge on at the limb the streaks would pile into an outline, so they thin out over the last LEDs
  if (wz < 3600) a = (a * (wz - 500) * 21) >> 16;
  if (a < 12) return;
  const int X8 = cx8 + ((wx * rh) >> 14);
  const int Y8 = cy8 - ((wy * rh) >> 14);
  // more than ten LEDs off the panel, neither it nor its shadow is seen
  if (X8 < -80 || X8 > 592 || Y8 < -80 || Y8 > 1104) return;
  const int mc = (wx * sx + wy * sy + wz * sz) >> 14;  // the cosine of the Sun's zenith angle at the streak, Q14
  const int g = (mc + dip) >> 4;
  if (g <= 0) return;  // the Sun's ray to it is cut off by the globe
  if ((what & 1) != 0) dot(cvB, liB, cmxB, X8, Y8, a, GRZ[g > 1023 ? 1023 : g]);
  if ((what & 2) == 0) return;
  const int cs = mc + ((mc * hgt) >> 16);
  if (cs <= dip) return;  // the ray misses the globe: the shadow goes out into space
  const int qq = (dip << 14) / cs;
  const int gi = qq >> 6;
  const int tt = (dip * (GT[gi] + (((GT[gi + 1] - GT[gi]) * (qq & 63)) >> 6))) >> 14;
  const int uz = wz + ((wz * hgt) >> 16) - ((sz * tt) >> 14);
  if (uz <= 0) return;
  const int ux = wx + ((wx * hgt) >> 16) - ((sx * tt) >> 14);
  const int uy = wy + ((wy * hgt) >> 16) - ((sy * tt) >> 14);
  // a long throw thins the shadow out
  int f = 256 - (tt >> 3);
  f = f < 70 ? 70 : f;
  dot(shB, nullptr, nullptr, cx8 + ((ux * r8) >> 14), cy8 - ((uy * r8) >> 14), (a * f) >> 8, 0);
}

// the streaks of one third (slice 0 to 2), or all of them (slice -1), into the sheets being drawn: cover (what & 1), shadows (what & 2)
static void streaks(int what, int slice) {
  const uint32_t t = tms;
  const int circ = (r8 * 25736) >> 12;  // the globe's girth in eighths of an LED
  for (int i = slice < 0 ? 0 : slice; i < NST; i += slice < 0 ? 1 : 3) {
    // how much of it shows: its life, and whether there is cirrus enough for it
    const int age = (int32_t)(t - (uint32_t)st0[i]);
    const int left = slife[i] - age;
    int env = age < 8000 ? age >> 5 : left < 8000 ? left >> 5 : 250;
    env = env < 0 ? 0 : env > 250 ? 250 : env;
    int show = (dens - srank[i]) * 6;
    show = show < 0 ? 0 : show > 256 ? 256 : show;
    const int amp = (((samp[i] * env) >> 8) * show) >> 8;
    if (amp < 12) continue;
    const int lat = slat[i];
    const int sl = sinQ(lat);
    const int cl = cosQ(lat);
    const int lon0 = slon[i] >> 8;
    const int len = slen[i];
    const int hgt = (loft * shgt[i]) >> 8;  // Q16 of the radius
    const int dip = isqrt((2 * hgt + ((hgt * hgt) >> 16)) << 12);  // the dip of its horizon, the square root of 2h + h*h, Q14
    const int rh = r8 + ((r8 * hgt) >> 16);
    // the latitude circle in the camera's frame
    const int ax = (cl * e1x) >> 14;
    const int ay = (cl * e1y) >> 14;
    const int bx = (cl * e2x) >> 14;
    const int by = (cl * e2y) >> 14;
    const int bz = (cl * e2z) >> 14;
    const int gx = (sl * px) >> 14;
    const int gy = (sl * py) >> 14;
    const int gz = (sl * pz) >> 14;
    // a step is one LED along the circle
    const int arc = (((len * cl) >> 14) * circ) >> 15;
    int n = (arc >> 3) + 2;
    n = n > 120 ? 120 : n;
    const int dl = (len * 2) / n;
    const int un = 65536 / n;  // a sample's place along the streak, of 1024, is its number times this over 64
    // which sixteenths of it come within 16 LEDs of the panel on the near side: 17 places along it
    int segs = 0;
    bool prev = false;
    for (int j = 0; j <= 16; j++) {
      const int lam = lon0 - len + ((len * j) >> 3);
      const int c = cosQ(lam);
      const int s = sinQ(lam);
      bool near = false;
      if (((bz * s) >> 14) + gz >= -600) {
        const int X8 = cx8 + (((((ax * c + bx * s) >> 14) + gx) * rh) >> 14);
        const int Y8 = cy8 - (((((ay * c + by * s) >> 14) + gy) * rh) >> 14);
        near = X8 > -130 && X8 < 642 && Y8 > -130 && Y8 < 1154;
      }
      if (j > 0 && (near || prev)) segs |= 1 << (j - 1);
      prev = near;
    }
    if (segs == 0) continue;
    // past the opening's amount the streaks thicken as well: at the most every one has a row more
    const int rows = swid[i] + (srank[i] < (dens - 200) * 3 ? 1 : 0);
    const int tilt = stilt[i];
    const int mea = smea[i];
    const int mk = smk[i];
    const int ph = sph[i];
    for (int k = 0; k < 16; k++) {
      if (((segs >> k) & 1) == 0) continue;
      const int j1 = k == 15 ? n : (((k + 1) * n + 15) >> 4) - 1;
      for (int j = (k * n + 15) >> 4; j <= j1; j++) {
        const int lam = lon0 - len + j * dl;
        const int c = cosQ(lam);
        const int s = sinQ(lam);
        const int qz = ((bz * s) >> 14) + gz;
        if (qz < 300) continue;
        const int qx = ((ax * c + bx * s) >> 14) + gx;
        const int qy = ((ay * c + by * s) >> 14) + gy;
        // its strength here: head to tail, and the lumps along it
        const int u = (j * un) >> 6;
        const int a = (amp * PROF[64 - (u >> 4)]) >> 8;
        if (a < 12) continue;
        // toward the pole from here, as long as the cosine of the latitude
        const int nx = px - ((sl * qx) >> 14);
        const int ny = py - ((sl * qy) >> 14);
        const int nz = pz - ((sl * qz) >> 14);
        // it leans off its latitude from end to end and wanders as it goes
        const int dv = ((tilt * (u - 512)) >> 9) + ((mea * SIN[(u * mk + ph) & 1023]) >> 14);
        for (int r = 0; r < rows; r++) {
          const int d = dv + r * 205;
          const int lump = 226 + (SIN[(((u * 5) >> 1) + ph * (r + 2)) & 1023] >> 8);
          int ar = (a * lump) >> 8;
          if (r > 0) ar = (ar * 190) >> 8;
          cirrus(what, qx + ((nx * d) >> 14), qy + ((ny * d) >> 14), qz + ((nz * d) >> 14), ar > 255 ? 255 : ar, hgt, dip, rh);
        }
      }
    }
  }
  // the bright cloud that rides the poleward rim of each spot, and stays there while the wind goes through it
  for (int k = 0; k < NSP; k++) {
    if (gon[k] == 0 || slice > 0) continue;
    const int hgt = (loft * (k == 0 ? 330 : 250)) >> 8;
    const int dip = isqrt((2 * hgt + ((hgt * hgt) >> 16)) << 12);
    const int rh = r8 + ((r8 * hgt) >> 16);
    const int ga = (GA[k] * (k == 0 ? 18 : 9)) >> 4;
    const int gb = (GB[k] * (k == 0 ? 19 : 0)) >> 4;
    int show = dens - 20;
    show = show > 256 ? 256 : show;
    for (int j = 0; j <= 44; j++) {
      // from 56 degrees one side of the rim's poleward point to 56 the other
      const int th = (j - 22) * 464;
      const int ue = (ga * sinQ(th)) >> 12;  // Q14
      const int un = (gb * cosQ(th)) >> 12;
      const int w0 = 16384 - ((ue * ue + un * un) >> 15);
      const int wx = (gcx[k] * w0 + gex[k] * ue + gnx[k] * un) >> 14;
      const int wy = (gcy[k] * w0 + gey[k] * ue + gny[k] * un) >> 14;
      const int wz = (gcz[k] * w0 + gez[k] * ue + gnz[k] * un) >> 14;
      const int e = j < 22 ? j : 44 - j;
      int a = e < 12 ? e * 21 : 252;
      a = (a * (226 + (SIN[(j * 70 + (int)(t >> 4)) & 1023] >> 9))) >> 8;
      a = (a * show) >> 8;
      cirrus(what, wx, wy, wz, a > 255 ? 255 : a, hgt, dip, rh);
    }
  }
}

// the sheet just drawn goes on show, and the one that was on show is drawn on next
static void swapCover() {
  uint8_t* b = cv;
  cv = cvB;
  cvB = b;
  b = li;
  li = liB;
  liB = b;
  b = cmx;
  cmx = cmxB;
  cmxB = b;
}
static void swapShadow() {
  uint8_t* b = sh;
  sh = shB;
  shB = b;
}

// what a spot leaves of the deck's light at one LED
static inline int spot(int k, int v, int Xq, int Yq, int Z) {
  const int ue = (Xq * gex[k] + Yq * gey[k] + Z * gez[k]) >> 14;
  const int un = (Xq * gnx[k] + Yq * gny[k] + Z * gnz[k]) >> 14;
  const int e = ((((ue * ue) >> 6) * GIA[k]) >> 14) + ((((un * un) >> 6) * GIB[k]) >> 14);
  return e < 256 ? (v * (256 - ((SPT[e] * GDEP[k]) >> 8))) >> 8 : v;
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!built || !mem0) {
    PFCanvas::present();
    return;
  }
  // a streak moves a third of an LED in 200 ms at the most, and a quarter of an LED is the finest place a dot has, so a frame draws a third of the streaks: their cover for three frames, then their shadows for three
  const uint32_t t = tms;
  if (!drawn || (int32_t)(t - tdraw) > 250) {
    // the first frame, or the first after a gap: everything at once
    memset(cvB, 0, NPX);
    memset(cmxB, 0, H);
    memset(shB, 0, NPX);
    streaks(3, -1);
    swapCover();
    swapShadow();
    job = 0;
    drawn = true;
  } else {
    const int j = job;
    if (j == 0) {
      memset(cvB, 0, NPX);
      memset(cmxB, 0, H);
    }
    if (j == 3) memset(shB, 0, NPX);
    streaks(j < 3 ? 1 : 2, j < 3 ? j : j - 3);
    if (j == 2) swapCover();
    if (j == 5) swapShadow();
    job = j == 5 ? 0 : j + 1;
  }
  tdraw = t;
  for (int y = 0; y < H; y++) {
    const int Yq = ((cy8 - (y * 8 + 4)) * ir) >> 8;
    const int Y2 = Yq * Yq;
    const int lim = ONE + REACH - Y2;
    if (lim <= 0) continue;  // the row is clear of the globe and of the cirrus over its limb: nothing is written and it stays dark
    // the LEDs of the row that the globe, its haze or its cirrus can reach, from the height table and a LED to spare
    const int hw = ((Y2 >= REACH ? ZT[(Y2 - REACH) >> 13] : 4345) << 8) / ir;
    int xa = ((cx8 - 4 - hw) >> 3) - 1;
    int xb = ((cx8 - 4 + hw) >> 3) + 2;
    xa = xa < 0 ? 0 : xa;
    xb = xb > W - 1 ? W - 1 : xb;
    const int ys = Yq * sy;
    const int yp = Yq * py;
    const int row = y * W;
    const bool g0 = gon[0] != 0 && y >= gy0[0] && y <= gy1[0];
    const bool g1 = gon[1] != 0 && y >= gy0[1] && y <= gy1[1];
    int x = xa;
    for (; x <= xb; x++) {
      const int cr = cv[row + x];
      int v = 0;
      const int Xq = ((x * 8 + 4 - cx8) * ir) >> 8;
      const int rho2 = Xq * Xq + Y2;
      if (rho2 >= ONE) {
        // past the limb: the lit haze
        if (rho2 < ONE + HALO) {
          int m = (Xq * sx + ys) >> 18;
          m = m < -256 ? -256 : m > 256 ? 256 : m;
          v = (HZ[(rho2 - ONE) >> 13] * SUNH[m + 256]) >> 8;
        }
      } else {
        const int Z = ZT[rho2 >> 13];
        const int zi = Z >> 4;
        int mi = (Xq * sx + ys + Z * sz) >> 18;
        // night: the deck's light is gone 3 degrees past the terminator, and the limb's haze 15 past it. The panel shows the globe's sunward side and the Sun is never in front of it, so a row that has left the light does not come back into it
        if (mi < -13 && (zi >= 60 || mi < -64)) break;
        mi += 256;
        const int lt = (Xq * px + yp + Z * pz) >> 14;
        v = (SUNF[mi] * LDK[zi]) >> 8;
        v = (v * BAND[(lt + 4160) >> 5]) >> 8;
        if (g0 && x >= gx0[0] && x <= gx1[0]) v = spot(0, v, Xq, Yq, Z);
        if (g1 && x >= gx0[1] && x <= gx1[1]) v = spot(1, v, Xq, Yq, Z);
        v = (v * SHD[sh[row + x]]) >> 8;
        if (zi < 60) v += (RIM[zi] * SUNH[mi]) >> 8;
      }
      const uint32_t d = DCOL[v];
      if (cr == 0) {
        if (v == 0) continue;
        PFCanvas::setPixel(x, y, (uint8_t)(d & 255u), (uint8_t)((d >> 8) & 255u), (uint8_t)(d >> 16));
        continue;
      }
      const int c = COV[cr];
      const int l = li[row + x];
      const int r0 = (int)(d & 255u);
      const int g0c = (int)((d >> 8) & 255u);
      const int b0 = (int)(d >> 16);
      PFCanvas::setPixel(x, y, (uint8_t)(r0 + (((CR[l] - r0) * c) >> 8)), (uint8_t)(g0c + (((CG[l] - g0c) * c) >> 8)), (uint8_t)(b0 + (((CB[l] - b0) * c) >> 8)));
    }
    // past the terminator only cirrus is seen, in its last light over the dark globe
    int xe = cmx[y] - 2;
    xe = xe > W - 1 ? W - 1 : xe;
    for (; x <= xe; x++) {
      const int c = COV[cv[row + x]];
      if (c == 0) continue;
      const int l = li[row + x];
      PFCanvas::setPixel(x, y, (uint8_t)((CR[l] * c) >> 8), (uint8_t)((CG[l] * c) >> 8), (uint8_t)((CB[l] * c) >> 8));
    }
  }
  PFCanvas::present();
}
}  // namespace MethaneCirrus
