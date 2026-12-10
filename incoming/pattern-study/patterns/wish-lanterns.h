// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Wish Lanterns
// Author:  patternflow-lab
// Lineage: Khom loi, the paper sky lanterns of Yi Peng in Chiang Mai and of lantern-release festivals elsewhere, with a thin-lens depth of field (details from memory, not checked); original, pattern round 399
// Twin:    incoming/pattern-study/patterns/wish-lanterns.js (the JavaScript is the source of truth)
//
// The device's copy of Wish Lanterns, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integers. The state is 160 lantern slots (a position
// and a scale for the depth, an altitude that only grows, a flame phase, a
// meander phase and a few randoms), the smoothed knobs, the wind and a few
// times. update() steps the world in slices of at most 100 ms: spawns,
// culls, wind, releases. draw() sorts the live lanterns far to near when one
// has come or gone, works out each one's radius of blur from how far its
// scale is from the focus, and then walks 128 rows. A row fills three row
// buffers with the sky, the haze and the water, adds the stars, lets each
// lantern that reaches the row add its soft disc, its halo, and, where the
// lens has it in focus, a paper body with a flame, adds the reflections on
// the water rows, darkens the far shore, and runs the tone curve once per
// LED. setup() builds the sine, the fire colours, the paper's outline and
// the tone curve. No libm call runs after setup() and nothing is allocated.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace WishLanterns {
const char* NAME = "Wish Lanterns";
const char* const KNOB_LABELS[4] = {"Crowd", "Focus", "Wind", "Mist"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = FRAME_W;
constexpr int H = FRAME_H;
constexpr int HZ = 94;    // the horizon row: sky above, river below
constexpr int NL = 160;   // lantern slots
constexpr int CAMH = 18;  // eye height over the water, LEDs at scale 256
constexpr int NST = 44;   // stars
constexpr int CLOSE = NL - 1;
constexpr int NFLT = 7;
constexpr int FLO0 = CLOSE - NFLT;

// knobs, opening where the Lab opens them
float crowdK = 0.0f;
float focusK = 2.0f;
float windK = 0.0f;
float mistK = 0.06f;

static int16_t SIN[1024];  // Q14, 1024 steps a turn
static int16_t EDGE[64];
static int16_t BELL[257];
static int16_t WTAB[65];
static int16_t ISH[65];
static int16_t UI[65];
static int16_t RIB[65];
static uint8_t RR[256], RG[256], RB[256];
static const int TINT[4] = {0, -55, 24, -26};
static int16_t TONE[1024];
static int16_t SKYR[H], SKYG[H], SKYB[H], HAZE[H];
static uint8_t SHORE[W];
static uint8_t STX[NST], STY[NST], STB[NST];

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

static int isqrt(int n) {
  int r = 0;
  int b = 1 << 30;
  while (b > n) b >>= 2;
  while (b != 0) {
    if (n >= r + b) {
      n -= r + b;
      r = (r >> 1) + b;
    } else {
      r >>= 1;
    }
    b >>= 2;
  }
  return r;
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
  for (int i = 0; i < 64; i++) {
    int t = ((i - 32 + 5) * 256) / 10;
    if (t < 0) t = 0;
    if (t > 256) t = 256;
    EDGE[i] = (int16_t)((((t * t) >> 8) * (768 - 2 * t)) >> 8);
  }
  for (int i = 0; i <= 256; i++) {
    const int p = 256 - i;
    const int q = (p * p) >> 8;
    BELL[i] = (int16_t)((q + ((q * p) >> 8)) >> 1);
  }
  for (int i = 0; i < 65; i++) {
    const int v = i * 8 - 256;
    const int p = (v * v) >> 8;
    const int p3 = (((p * p) >> 8) * p) >> 8;
    const int f = isqrt((256 - p3) * 256);
    WTAB[i] = (int16_t)((f * (250 - ((i * 50) >> 6))) >> 8);
    ISH[i] = (int16_t)(110 + ((i * i * 146) >> 12));
  }
  for (int j = 0; j < 65; j++) {
    const int u = j * 4;
    UI[j] = (int16_t)(256 - ((((u * u) >> 8) * 64) >> 8));
  }
  for (int j = 0; j < 65; j++) {
    const int d1 = j > 22 ? j - 22 : 22 - j;
    const int d2 = j > 44 ? j - 44 : 44 - j;
    const int d = d1 < d2 ? d1 : d2;
    RIB[j] = (int16_t)(d >= 3 ? 256 : 256 - (3 - d) * 28);
  }
  {
    static const int st[6] = {0, 70, 130, 190, 230, 255};
    static const int r[6] = {170, 255, 255, 255, 255, 255};
    static const int g[6] = {24, 84, 140, 190, 226, 240};
    static const int b[6] = {3, 12, 30, 78, 150, 205};
    for (int s = 0; s + 1 < 6; s++) {
      const int w = st[s + 1] - st[s];
      for (int i = 0; i < w; i++) {
        RR[st[s] + i] = (uint8_t)(r[s] + (((r[s + 1] - r[s]) * i) / w));
        RG[st[s] + i] = (uint8_t)(g[s] + (((g[s + 1] - g[s]) * i) / w));
        RB[st[s] + i] = (uint8_t)(b[s] + (((b[s + 1] - b[s]) * i) / w));
      }
    }
    RR[255] = (uint8_t)r[5];
    RG[255] = (uint8_t)g[5];
    RB[255] = (uint8_t)b[5];
  }
  for (int i = 0; i < 1024; i++) {
    if (i <= 230) {
      TONE[i] = (int16_t)i;
    } else {
      const int d = i - 205;
      TONE[i] = (int16_t)(255 - (625 + d - 1) / d);
    }
  }
  for (int y = 0; y < H; y++) {
    const int yy = y < HZ ? y : HZ;
    SKYR[y] = (int16_t)(yy * 6 / HZ);
    SKYG[y] = (int16_t)(1 + (yy * 7 / HZ));
    SKYB[y] = (int16_t)(5 + (yy * 20 / HZ));
    const int d = y < HZ ? HZ - y : 0;
    HAZE[y] = (int16_t)((256 * 196) / (196 + d * d));
  }
  for (int x = 0; x < W; x++) {
    const int a = (int)(hashv(x >> 3, 1, 5) % 5u);
    const int b = (int)(hashv((x + 8) >> 3, 1, 5) % 5u);
    const int f = x & 7;
    const int c = (int)(hashv(x >> 1, 2, 5) & 1u);
    SHORE[x] = (uint8_t)(((a * (8 - f) + b * f) >> 3) + c);
  }
  for (int i = 0; i < NST; i++) {
    const uint32_t h = hashv(i, 7, 11);
    STX[i] = (uint8_t)(h % (uint32_t)W);
    STY[i] = (uint8_t)((h >> 8) % 84u);
    STB[i] = (uint8_t)(34u + ((h >> 16) % 60u));
  }
  tabled = true;
}

// the world
static bool built = false;
static bool first = true;
static uint32_t tr = 0u;
static uint32_t tms = 0u;
static int seedv = 0;
static int crS = 512, foS = 512, wiS = 0, miS = 60;
static int sf = 174;
static int wd = 0;
static int gust = 0;
static uint32_t gustT = 0u;
static int gustD = 0;
static uint32_t nextGust = 0u, nextWave = 0u, nextClose = 0u, nextNear = 0u;
static int wvN = 0, wvX = 32;
static uint32_t wvNext = 0u;
static int spawnAcc = 0;
static uint32_t nextCull = 0u;
static int cullI = 0;
static int nact = 0;
static bool dirty = true;
static int nord = 0;
static int glowS = 0;
static int rp = 0;
static int zx[3];

static int32_t sx[NL];
static int32_t aA[NL];
static int16_t sc[NL];
static int16_t vh[NL];
static int16_t age[NL];
static int16_t br[NL];
static uint8_t tint[NL];
static uint32_t fph[NL];
static int16_t ffq[NL];
static uint32_t mph[NL];
static int32_t mst[NL];
static int16_t mam[NL];
static uint8_t alive[NL];
static uint8_t kind[NL];
static int16_t fade[NL];
static uint8_t dying[NL];
static uint8_t ord[NL];

// derived for each lantern, once a frame
static int16_t dCX[NL];
static int32_t dCY[NL];
static int32_t dYW[NL];
static int16_t dWQ[NL];
static int16_t dHQ[NL];
static int32_t dRB[NL];
static int32_t dRBV[NL];
static int32_t dIRB[NL];
static int32_t dIRBV[NL];
static int32_t dIWQ[NL];
static int32_t dIHQ[NL];
static int32_t dRH[NL];
static int32_t dRR[NL];
static int32_t dIRR[NL];
static int32_t dIRRV[NL];
static int32_t dRHV[NL];
static int16_t dIKH[NL];
static int16_t dAB[NL];
static int16_t dAH[NL];
static int16_t dAS[NL];
static int16_t dDW[NL];
static int16_t dH0[NL];
static int16_t dYT[NL];
static int16_t dYB[NL];
static int16_t dAR[NL];
static int16_t dRT[NL];
static int16_t dRU[NL];

static int rr[W], gg[W], bb[W];

static void spawn(int i, int kd, int xc, bool seeded) {
  const uint32_t h = rnd();
  int s;
  if (kd == 1) {
    s = 760 + (int)(h & 127u);
  } else if (kd == 2) {
    s = 70 + (int)((h >> 3) % 150u);
  } else if (kd == 4) {
    s = 150 + (int)((h >> 3) % 110u);
  } else {
    const int u = (int)((h >> 4) & 1023u);
    s = 26 + (((((u * u) >> 10) * u) >> 10) * 250 >> 10);
  }
  int x;
  if (kd == 2) {
    x = xc + (int)((h >> 14) % 37u) - 18;
  } else if (kd == 1) {
    x = 8 + (int)((h >> 14) % 48u);
  } else if (kd == 4) {
    x = 4 + (int)((h >> 14) % 56u);
  } else {
    const int z = (int)((h >> 14) % 5u);
    x = (z < 3 ? (zx[z] >> 8) + (int)((h >> 18) % 19u) - 9 : (int)((h >> 18) % 77u) - 6) - ((wiS * 22) >> 10);
  }
  sx[i] = (int32_t)(((uint32_t)x << 16) + (((h >> 6) & 255u) << 8));
  sc[i] = (int16_t)s;
  vh[i] = (int16_t)(230 + (int)((h >> 20) % 60u));
  br[i] = (int16_t)(190 + (int)((h >> 24) % 66u));
  const int tt = (int)((h >> 9) % 20u);
  tint[i] = (uint8_t)(tt < 11 ? 0 : tt < 14 ? 1 : tt < 19 ? 2 : 3);
  const uint32_t g = rnd();
  fph[i] = rnd();
  ffq[i] = (int16_t)(50 + (int)(g % 60u));
  mph[i] = rnd();
  mst[i] = (int32_t)(200000u + ((g >> 8) % 300000u));
  mam[i] = (int16_t)(30 + (int)((g >> 16) % 90u));
  kind[i] = (uint8_t)kd;
  fade[i] = 256;
  dying[i] = 0;
  alive[i] = 1;
  if (seeded) {
    const int amax = (CAMH << 16) + (((HZ + 30) * 65536) / s) * 256;
    aA[i] = (int32_t)((int)((g >> 4) & 1023u) * (amax >> 10));
    age[i] = 20000;
  } else {
    aA[i] = 0;
    age[i] = 0;
  }
  dirty = true;
}

static void spawnFloater(int i, bool seeded) {
  const uint32_t h = rnd();
  const uint32_t g = rnd();
  sc[i] = (int16_t)(60 + (int)(h % 130u));
  const int x = seeded ? (int)((h >> 10) % 72u) - 4 : (wd >= 0 ? -9 : 73);
  sx[i] = (int32_t)(((uint32_t)x << 16) + (((h >> 6) & 255u) << 8));
  aA[i] = 0;
  vh[i] = 0;
  age[i] = 20000;
  br[i] = (int16_t)(160 + (int)((h >> 20) % 50u));
  tint[i] = ((h >> 26) % 3u) == 0u ? 2 : 0;
  fph[i] = rnd();
  ffq[i] = (int16_t)(60 + (int)(g % 60u));
  mph[i] = rnd();
  mst[i] = (int32_t)(100000u + ((g >> 8) % 150000u));
  mam[i] = (int16_t)(30 + (int)((g >> 16) % 50u));
  kind[i] = 3;
  fade[i] = 256;
  dying[i] = 0;
  alive[i] = 1;
  dirty = true;
}

static int freeSlot(int kd) {
  if (kd == 1) return alive[CLOSE] ? -1 : CLOSE;
  for (int i = 0; i < FLO0; i++)
    if (!alive[i]) return i;
  return -1;
}

static void step(int ms) {
  tms = tms + (uint32_t)ms;
  const uint32_t t = tms;
  const int cr = crS;
  const int tgt = 5 + (((96 * cr) >> 10) + ((((20 * cr) >> 10) * cr) >> 10));
  // the wind: the knob, two slow wanderings and now and then a gust
  const int wander = ((SIN[phase(t, 512)] * 60) >> 14) + ((SIN[phase(t, 383)] * 40) >> 14);
  if ((int32_t)(t - nextGust) >= 0) {
    gustT = t;
    gustD = 5000 + (int)(rnd() % 4000u);
    const uint32_t g = rnd();
    gust = ((g & 1u) ? 1 : -1) * (150 + (int)((g >> 4) % 300u));
    nextGust = t + 22000u + (rnd() % 30000u);
  }
  int gs = 0;
  const int ga = (int32_t)(t - gustT);
  if (ga >= 0 && ga < gustD) gs = (gust * SIN[(ga * 512) / gustD]) >> 14;
  const int wt = ((wiS * 900) >> 10) + wander + gs;
  wd += ((wt - wd) * ms) / 1500;
  rp = (int32_t)((uint32_t)rp + (uint32_t)((wd * ms) >> 3));
  // releases: a column of lanterns lifted together
  if ((int32_t)(t - nextWave) >= 0) {
    wvN = 10 + ((22 * cr) >> 10) + (int)(rnd() % 8u);
    wvX = 10 + (int)(rnd() % 44u);
    wvNext = t;
    nextWave = t + 60000u + (rnd() % 100000u);
  }
  while (wvN > 0 && (int32_t)(t - wvNext) >= 0) {
    const int i = freeSlot(2);
    if (i < 0) {
      wvN = 0;
      break;
    }
    spawn(i, 2, wvX, false);
    wvN--;
    wvNext = wvNext + 90u + (rnd() % 90u);
  }
  if ((int32_t)(t - nextClose) >= 0) {
    nextClose = t + 70000u + (rnd() % 110000u);
    if (!alive[CLOSE]) spawn(CLOSE, 1, 0, false);
  }
  // every so often a lantern comes up near the viewer, so the foreground is never empty
  if ((int32_t)(t - nextNear) >= 0) {
    nextNear = t + 8000u + (rnd() % 5000u);
    const int i = freeSlot(4);
    if (i >= 0) spawn(i, 4, 0, false);
  }
  // the launch zones wander a little
  for (int z = 0; z < 3; z++) zx[z] = (14 + z * 18) * 256 + ((SIN[phase(t, 300u + (uint32_t)z * 97u)] * 3000) >> 14);
  // the lanterns
  int n = 0;
  int glow = 0;
  for (int i = 0; i < NL; i++) {
    if (!alive[i]) continue;
    const int s = sc[i];
    if (kind[i] == 3) {
      const int w = 90 + mam[i] + ((wd * 120) >> 8) + ((SIN[mph[i] >> 22] * 20) >> 14);
      sx[i] += ((((w << 8) * ms / 1000) * s) >> 8);
      fph[i] = fph[i] + (uint32_t)(ffq[i] * ms) * 268435u;
      mph[i] = mph[i] + (uint32_t)ms * (uint32_t)mst[i];
      const int fx = sx[i] >> 8;
      if (fx < -(26 << 8) || fx > (90 << 8)) spawnFloater(i, false);
      continue;
    }
    int ag = age[i] + ms;
    if (ag > 30000) ag = 30000;
    age[i] = (int16_t)ag;
    const int ar = ag >= 6000 ? 256 : 60 + ((ag * 196) / 6000);
    const int vrq = (((196608 * vh[i]) >> 8) * ar) >> 8;
    const int dA = (vrq * ms) / 1000;
    aA[i] += dA;
    const int al = aA[i] >> 16;
    const int af = al > 128 ? 128 : al < 0 ? 0 : al;
    const int w = ((wd * (40 + ((af * 216) >> 7))) >> 8) + ((SIN[mph[i] >> 22] * mam[i]) >> 14);
    const int dx = ((((w << 8) * ms / 1000) * s) >> 8);
    sx[i] += dx;
    fph[i] = fph[i] + (uint32_t)(ffq[i] * ms) * 268435u;
    mph[i] = mph[i] + (uint32_t)ms * (uint32_t)mst[i];
    if (dying[i]) {
      fade[i] = (int16_t)(fade[i] - (ms * 256 / 1500));
      if (fade[i] <= 0) {
        alive[i] = 0;
        dirty = true;
        continue;
      }
    }
    const int cy = (HZ << 8) + ((((CAMH << 8) - (aA[i] >> 8)) * s) >> 8);
    const int hq = ((((s * 1365) >> 8) * 307) >> 8);
    const int cx = sx[i] >> 8;
    if (cy + hq < -(3 << 8) || cx < -(26 << 8) || cx > (90 << 8)) {
      alive[i] = 0;
      dirty = true;
      continue;
    }
    n++;
    if (cy > (40 << 8) && cy < ((HZ + 6) << 8)) glow += (s * br[i]) >> 11;
  }
  nact = n;
  glowS += (((glow > 255 ? 255 : glow) - glowS) * ms) / 800;
  // fill toward the target, cull above it
  spawnAcc += ms * (4 + ((tgt - n > 0 ? tgt - n : 0) >> 1));
  while (spawnAcc >= 1000) {
    spawnAcc -= 1000;
    if (n >= tgt) {
      spawnAcc = 0;
      break;
    }
    const int i = freeSlot(0);
    if (i < 0) break;
    spawn(i, 0, 0, false);
    n++;
  }
  if (n > tgt + 3 && (int32_t)(t - nextCull) >= 0) {
    nextCull = t + 100u;
    for (int k = 0; k < FLO0; k++) {
      cullI = cullI + 1 == FLO0 ? 0 : cullI + 1;
      const int j = cullI;
      if (alive[j] && !dying[j] && kind[j] == 0) {
        dying[j] = 1;
        break;
      }
    }
  }
}

void setup() {
  buildTables();
  rs = esp_random() | 1u;
  for (int i = 0; i < 8; i++) rnd();
  seedv = (int)(rnd() & 0xffffu);
  tms = 30000u + (rnd() & 8191u);
  first = true;
  tr = 0u;
  crS = 512;
  foS = 512;
  wiS = 0;
  miS = 60;
  sf = 174;
  wd = 0;
  gust = 0;
  gustT = 0u;
  gustD = 0;
  nextGust = 0u;
  nextWave = 0u;
  nextClose = 0u;
  nextNear = 0u;
  wvN = 0;
  wvX = 32;
  wvNext = 0u;
  spawnAcc = 0;
  nextCull = 0u;
  cullI = 0;
  nact = 0;
  dirty = true;
  nord = 0;
  glowS = 0;
  rp = 0;
  for (int z = 0; z < 3; z++) zx[z] = 0;
  for (int i = 0; i < NL; i++) {
    sx[i] = 0;
    aA[i] = 0;
    sc[i] = 0;
    vh[i] = 0;
    age[i] = 0;
    br[i] = 0;
    tint[i] = 0;
    fph[i] = 0u;
    ffq[i] = 0;
    mph[i] = 0u;
    mst[i] = 0;
    mam[i] = 0;
    alive[i] = 0;
    kind[i] = 0;
    fade[i] = 0;
    dying[i] = 0;
    ord[i] = 0;
  }
  built = true;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &crowdK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &focusK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &windK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &mistK, 0.0f, 1.0f, 1.0f / 48.0f);
  if (!built) return;
  const uint32_t us = (uint32_t)(dt * 1000000.0f + 0.5f);
  tr += us;
  uint32_t msu = tr / 1000u;
  if (msu > 250u) msu = 250u;
  tr -= (tr / 1000u) * 1000u;
  int ms = (int)msu;
  const float k1 = crowdK < -1.0f ? -1.0f : crowdK > 1.0f ? 1.0f : crowdK;
  const float k2 = focusK < 0.0f ? 0.0f : focusK > 4.0f ? 4.0f : focusK;
  const float k3 = windK < -1.0f ? -1.0f : windK > 1.0f ? 1.0f : windK;
  const float k4 = mistK < 0.0f ? 0.0f : mistK > 1.0f ? 1.0f : mistK;
  const int tcr = PFMath::ifloor((k1 + 1.0f) * 512.0f);
  const int tfo = PFMath::ifloor(k2 * 256.0f);
  const int twi = PFMath::ifloor(k3 * 1024.0f);
  const int tmi = PFMath::ifloor(k4 * 1024.0f);
  if (first) {
    first = false;
    crS = tcr;
    foS = tfo;
    wiS = twi;
    miS = tmi;
    for (int z = 0; z < 3; z++) zx[z] = (14 + z * 18) * 256;
    const int tgt = 5 + (((96 * tcr) >> 10) + ((((20 * tcr) >> 10) * tcr) >> 10));
    for (int i = 0; i < tgt; i++) spawn(i, 0, 0, true);
    for (int i = FLO0; i < CLOSE; i++) spawnFloater(i, true);
    nextGust = tms + 10000u + (rnd() % 15000u);
    nextWave = tms + 400000u;
    nextClose = tms + 45000u + (rnd() % 30000u);
    nextNear = tms + 2000u + (rnd() % 6000u);
    wd = (twi * 900) >> 10;
    glowS = 40;
    for (int k = 0; k < 600; k++) step(100);
    alive[CLOSE] = 0;
    dirty = true;
    nextWave = tms + 12000u + (rnd() % 16000u);
    nextClose = tms + 40000u + (rnd() % 40000u);
  } else {
    crS += ((tcr - crS) * ms) / 400;
    foS += ((tfo - foS) * ms) / 300;
    wiS += ((twi - wiS) * ms) / 400;
    miS += ((tmi - miS) * ms) / 400;
  }
  sf = 24 + ((((foS * foS) >> 10) * 336) >> 10);
  while (ms > 0) {
    const int d = ms > 100 ? 100 : ms;
    step(d);
    ms -= d;
  }
}

static void prep() {
  const int mi = miS;
  const int bl = foS > 512 ? foS - 512 : 512 - foS;
  // the exposure breathes on two periods, 131 and 185 seconds
  const int ex = 256 + ((SIN[phase(tms, 512)] * 34) >> 14) + ((SIN[phase(tms, 363)] * 26) >> 14);
  if (dirty) {
    int n = 0;
    for (int i = 0; i < NL; i++) {
      if (!alive[i]) continue;
      int j = n;
      while (j > 0 && sc[ord[j - 1]] > sc[i]) {
        ord[j] = ord[j - 1];
        j--;
      }
      ord[j] = (uint8_t)i;
      n++;
    }
    nord = n;
    dirty = false;
  }
  for (int k = 0; k < nord; k++) {
    const int i = ord[k];
    const int s = sc[i];
    const int cx = sx[i] >> 8;
    const int yw = (HZ << 8) + CAMH * s;
    const int cy = (HZ << 8) + ((((CAMH << 8) - (aA[i] >> 8)) * s) >> 8);
    const int wq = (s * 1365) >> 8;
    const int hq = (wq * (kind[i] == 3 ? 100 : 307)) >> 8;
    const int ds = s > sf ? s - sf : sf - s;
    int cd = (((ds > 24 ? ds - 24 : 0) * 3400) >> 8) + (mi >> 3) + 150 + (mi >> 4);
    if (cd > 1200) cd = 1200;
    const int rb = wq > cd ? wq + ((cd * 107) >> 8) : cd + ((wq * 107) >> 8);
    const int rbv = hq > cd ? hq + ((cd * 107) >> 8) : cd + ((hq * 107) >> 8);
    int en = (int)(((uint32_t)((wq >> 2) * (hq >> 2)) * 1024u) / (uint32_t)((rb >> 2) * (rbv >> 2)));
    if (en > 256) en = 256;
    // the flame's flicker, how far along it has warmed up, and how much light reaches the eye
    const uint32_t fp = fph[i];
    const int flick = 256 + ((SIN[fp >> 22] * 20) >> 14) + ((SIN[(fp * 3u) >> 22] * 12) >> 14);
    const int ag = age[i];
    const int ra = ag >= 5000 ? 256 : 70 + ((ag * 186) / 5000);
    const int dist = 190 + ((s * 66) >> 8);
    int amp = (((((br[i] * ra) >> 8) * flick) >> 8) * (dist > 256 ? 256 : dist)) >> 8;
    amp = (((amp * fade[i]) >> 8) * ex) >> 8;
    // the halo reaches less far beyond a disc that is already wide
    const int rh = rb + 320 + ((mi * 3) >> 3) + (bl >> 2);
    const int rhv = rbv + (rh - rb);
    // the reflection is a disc a little wider than the lantern's own
    const int rr2 = rb + ((rh - rb) >> 1);
    const int rv2 = rbv + ((rh - rb) >> 1);
    const int kh = (rh * 256) / rb;
    const int kh2 = (kh * kh) >> 8;
    dCX[i] = (int16_t)cx;
    dCY[i] = cy;
    dYW[i] = yw;
    dWQ[i] = (int16_t)wq;
    dHQ[i] = (int16_t)hq;
    dRB[i] = rb;
    dRBV[i] = rbv;
    dIRB[i] = (1 << 24) / rb;
    dIRBV[i] = (1 << 24) / rbv;
    dIWQ[i] = (1 << 24) / wq;
    dIHQ[i] = (1 << 24) / hq;
    dRH[i] = rh;
    dRR[i] = rr2;
    dIRR[i] = (1 << 24) / rr2;
    dIRRV[i] = (1 << 24) / rv2;
    dRHV[i] = rhv;
    dIKH[i] = (int16_t)(65536 / kh2);
    dAH[i] = (int16_t)((((amp * en) >> 8) * (36 + (mi >> 4) + ((bl * 3) >> 2))) >> 8);
    dAS[i] = (int16_t)amp;
    const int w2 = (wq * wq) >> 8;
    const int dw = (w2 * 256) / (w2 + ((cd * cd) >> 8) + 1);
    dDW[i] = (int16_t)dw;
    dAB[i] = (int16_t)((((amp * en) >> 8) * (256 - dw)) >> 8);
    dH0[i] = (int16_t)(125 + TINT[tint[i]]);
    dAR[i] = (int16_t)((amp * en) >> 8);
    // the rows the reflection can reach: the water mirrors the lantern's rows 0.6 to one
    const int ya = yw + (((yw - (cy + rv2)) * 427) >> 8);
    const int yb = yw + (((yw - (cy - rv2)) * 427) >> 8);
    dRT[i] = (int16_t)((ya >> 8) - 1);
    dRU[i] = (int16_t)((yb >> 8) + 1);
    dYT[i] = (int16_t)(((cy - rhv) >> 8) - 1);
    dYB[i] = (int16_t)(((cy + rhv) >> 8) + 1);
  }
}

static void lantern(int i, int y) {
  const int cx = dCX[i];
  const int cy = dCY[i];
  const int rh = dRH[i];
  int xl = (cx - rh) >> 8;
  int xr = (cx + rh) >> 8;
  if (xl < 0) xl = 0;
  if (xr > W - 1) xr = W - 1;
  if (xl > xr) return;
  const int dyq = (y << 8) + 128 - cy;
  const int irb = dIRB[i];
  const int ry = (dyq * dIRBV[i]) >> 16;
  const int ry2 = (ry * ry) >> 8;
  const int ikh = dIKH[i];
  const int ab = dAB[i];
  const int ah = dAH[i];
  const int h0 = dH0[i];
  const int wq = dWQ[i];
  const int hq = dHQ[i];
  const int dw = dDW[i];
  const int as = dAS[i];
  const int dr0 = RR[h0 + 12];
  const int dg0 = RG[h0 + 12];
  const int db0 = RB[h0 + 12];
  const int hr0 = RR[h0 - 10];
  const int hg0 = RG[h0 - 10];
  const int hb0 = RB[h0 - 10];
  // the paper body, only where the lens has it in focus
  const bool body = dw > 10 && dyq > -hq - 128 && dyq < hq + 128;
  int vi = 0;
  int wqr = 0;
  int iw = 0;
  int fy = 0;
  int ifx = 0;
  int ify = 0;
  int fr = 0;
  if (body) {
    int vN = (dyq * dIHQ[i]) >> 16;
    if (vN < -256) vN = -256;
    if (vN > 256) vN = 256;
    vi = (vN + 256) >> 3;
    wqr = (wq * WTAB[vi]) >> 8;
    iw = dIWQ[i];
    fy = dyq - ((hq * 200) >> 8);
    ify = (1 << 24) / ((hq * 115) >> 8);
    ifx = (1 << 24) / ((wq * 140) >> 8);
    fr = (fy * ify) >> 16;
    fr = (fr * fr) >> 8;
  }
  bool cok = false;
  int cr_c = 0;
  int cg_c = 0;
  int cb_c = 0;
  for (int x = xl; x <= xr; x++) {
    const int dxq = (x << 8) + 128 - cx;
    const int rx = (dxq * irb) >> 16;
    const int ru2 = ((rx * rx) >> 8) + ry2;
    int ar = 0;
    int ag = 0;
    int ab2 = 0;
    // the soft disc and its halo
    if (ru2 < 256) {
      const int v = (BELL[ru2] * ab) >> 8;
      ar += (dr0 * v) >> 8;
      ag += (dg0 * v) >> 8;
      ab2 += (db0 * v) >> 8;
      cok = false;
    }
    if (ru2 < 256 || ((x & 1) == 0) || !cok) {
      // the halo is worked out for every LED inside the disc and for every other one outside it
      const int ruh = (ru2 * ikh) >> 8;
      int hr = 0;
      int hg = 0;
      int hb = 0;
      if (ruh < 256) {
        const int v = (BELL[ruh] * ah) >> 8;
        hr = (hr0 * v) >> 8;
        hg = (hg0 * v) >> 8;
        hb = (hb0 * v) >> 8;
      }
      ar += hr;
      ag += hg;
      ab2 += hb;
      if (ru2 >= 256) {
        cr_c = hr;
        cg_c = hg;
        cb_c = hb;
        cok = (x & 1) == 0;
      }
    } else {
      ar += cr_c;
      ag += cg_c;
      ab2 += cb_c;
      cok = false;
    }
    if (body) {
      const int adx = dxq < 0 ? -dxq : dxq;
      const int sd = wqr - adx;
      if (sd > -64) {
        int ei = (sd >> 5) + 32;
        if (ei < 0) ei = 0;
        if (ei > 63) ei = 63;
        int cov = EDGE[ei];
        cov = (cov * dw) >> 8;
        if (cov > 0) {
          int ui = ((adx * iw) >> 16) >> 2;
          if (ui > 64) ui = 64;
          const int sh = (((ISH[vi] * UI[ui]) >> 8) * RIB[ui]) >> 8;
          const int iv = (sh * as) >> 8;
          // the flame at the mouth
          const int fx = (dxq * ifx) >> 16;
          const int fu = ((fx * fx) >> 8) + fr;
          int fl = 0;
          if (fu < 256) fl = BELL[fu];
          const int hs = h0 + ((sh * 40) >> 8) + ((fl * 90) >> 8);
          const int hh = hs > 255 ? 255 : hs;
          const int vv = ((iv + ((fl * as) >> 9)) * cov) >> 8;
          const int oc = (cov * 200) >> 8;
          ar = ((rr[x] * (256 - oc)) >> 8) + ar + ((RR[hh] * vv) >> 8);
          ag = ((gg[x] * (256 - oc)) >> 8) + ag + ((RG[hh] * vv) >> 8);
          ab2 = ((bb[x] * (256 - oc)) >> 8) + ab2 + ((RB[hh] * vv) >> 8);
          rr[x] = ar;
          gg[x] = ag;
          bb[x] = ab2;
          continue;
        }
      }
    }
    if ((ar | ag | ab2) != 0) {
      rr[x] += ar;
      gg[x] += ag;
      bb[x] += ab2;
    }
  }
}

// the lantern's reflection on row y of the water
static void reflect(int i, int y, int pw, int aw) {
  const int yw = dYW[i];
  const int d = (y << 8) + 128 - yw;
  if (d <= 0) return;
  const int yp = yw - ((d * 154) >> 8);
  const int dyq = yp - dCY[i];
  const int cx = dCX[i];
  const int rh = dRR[i];
  int xl = (cx - rh) >> 8;
  int xr = (cx + rh) >> 8;
  if (xl < 0) xl = 0;
  if (xr > W - 1) xr = W - 1;
  if (xl > xr) return;
  const int irb = dIRR[i];
  const int ry = (dyq * dIRRV[i]) >> 16;
  const int ry2 = (ry * ry) >> 8;
  if (ry2 >= 256) return;
  const int dr = y - HZ;
  const int off = (SIN[(y * 47 + pw) & 1023] * (((50 + dr * 5) * (256 + (aw >> 1))) >> 8)) >> 14;
  const int shim = 200 + (SIN[(y * 71 + (pw >> 1) + i * 13) & 1023] >> 8);
  const int fall = 150 - dr * 3 > 30 ? 150 - dr * 3 : 30;
  const int amp = (((((dAR[i] * fall) >> 8) * shim) >> 8) * (256 - ((aw * 110) >> 10))) >> 8;
  const int h0 = dH0[i] + 5;
  const int cr = RR[h0];
  const int cg = RG[h0];
  const int cb = RB[h0];
  for (int x = xl; x <= xr; x++) {
    const int dxq = (x << 8) + 128 - cx - off;
    const int rx = (dxq * irb) >> 16;
    const int ru2 = ((rx * rx) >> 8) + ry2;
    if (ru2 < 256) {
      const int v = (BELL[ru2] * amp) >> 8;
      rr[x] += (cr * v) >> 8;
      gg[x] += (cg * v) >> 8;
      bb[x] += (cb * v) >> 8;
    }
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!built) {
    PFCanvas::present();
    return;
  }
  prep();
  const uint32_t t = tms;
  // the air drifts on four slow periods that never meet: 150, 210, 233 and 175 seconds
  int mi = (miS >> 2) + ((SIN[phase(t, 319)] * 16) >> 14);
  if (mi < 0) mi = 0;
  if (mi > 256) mi = 256;
  const int glow = glowS;
  const int hz = (((26 + (glow >> 1) + (mi >> 1)) * (256 + ((SIN[phase(t, 447)] * 80) >> 14) + ((SIN[phase(t, 288)] * 70) >> 14))) >> 8);
  const int pw = (int)((t >> 6) & 1023u);
  const int aw = wiS < 0 ? -wiS : wiS;
  const int ca = ((aw * 180) >> 10) + 14 + ((SIN[phase(t, 383)] * 14) >> 14);
  const int rpp = rp >> 8;
  const int mdr = (SIN[phase(t, 245)] * 30) >> 14;
  for (int y = 0; y < H; y++) {
    // the background: sky, haze, and the water mirroring the sky
    int yy = y;
    int mir = 256;
    if (y >= HZ) {
      const int d = y - HZ;
      yy = HZ - 1 - d;
      if (yy < 0) yy = 0;
      mir = 190 - ((aw * 150) >> 10) - d * 6 + mdr;
      if (mir < 40) mir = 40;
    }
    const int hzA = (HAZE[yy] * hz) >> 8;
    int br0 = ((SKYR[yy] + ((hzA * 220) >> 8) + ((mi * 14) >> 8)) * mir) >> 8;
    int bg0 = ((SKYG[yy] + ((hzA * 105) >> 8) + ((mi * 16) >> 8)) * mir) >> 8;
    int bb0 = ((SKYB[yy] + ((hzA * 38) >> 8) + ((mi * 24) >> 8)) * mir) >> 8;
    if (y >= HZ) {
      bb0 += 3;
      bg0 += 1;
    }
    if (y >= HZ && ca > 0) {
      // ripples crowd together toward the horizon and open out toward the viewer
      const int py = 12288 / (y - HZ + 6);
      for (int x = 0; x < W; x++) {
        const int m = 256 + ((SIN[(x * 30 + py + rpp) & 1023] * ca) >> 14);
        rr[x] = (br0 * m) >> 8;
        gg[x] = (bg0 * m) >> 8;
        bb[x] = (bb0 * m) >> 8;
      }
    } else {
      for (int x = 0; x < W; x++) {
        rr[x] = br0;
        gg[x] = bg0;
        bb[x] = bb0;
      }
    }
    if (y < HZ) {
      for (int i = 0; i < NST; i++) {
        if (STY[i] != y) continue;
        const int tw = 190 + ((SIN[phase(t, 600u + (uint32_t)i * 37u)] * 66) >> 14);
        const int v = (((STB[i] * tw) >> 8) * (256 - mi)) >> 8;
        const int x = STX[i];
        rr[x] += (v * 150) >> 8;
        gg[x] += (v * 170) >> 8;
        bb[x] += v;
      }
    }
    for (int k = 0; k < nord; k++) {
      const int i = ord[k];
      if (y >= dYT[i] && y <= dYB[i]) lantern(i, y);
      if (y >= HZ && y >= dRT[i] && y <= dRU[i]) reflect(i, y, pw + rpp, aw);
    }
    if (y >= HZ - 6 && y < HZ) {
      // the far shore stands against the haze
      for (int x = 0; x < W; x++) {
        if (y >= HZ - SHORE[x]) {
          const int keep = 36 + (mi >> 1);
          rr[x] = (rr[x] * keep) >> 8;
          gg[x] = (gg[x] * keep) >> 8;
          bb[x] = (bb[x] * keep) >> 8;
        }
      }
    }
    for (int x = 0; x < W; x++) {
      const int r = rr[x] > 1023 ? 1023 : rr[x] < 0 ? 0 : rr[x];
      const int g = gg[x] > 1023 ? 1023 : gg[x] < 0 ? 0 : gg[x];
      const int b = bb[x] > 1023 ? 1023 : bb[x] < 0 ? 0 : bb[x];
      PFCanvas::setPixel(x, y, (uint8_t)TONE[r], (uint8_t)TONE[g], (uint8_t)TONE[b]);
    }
  }
  PFCanvas::present();
}
}  // namespace WishLanterns
