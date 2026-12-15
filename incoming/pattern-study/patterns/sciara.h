// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Sciara del Fuoco
// Author:  patternflow-lab
// Lineage: Strombolian activity as seen from the sea at Stromboli, where bombs thrown out of the summit craters land on the Sciara del Fuoco, the steep scar down the north-west flank, and roll into the sea (from memory); every bomb is a parabola in its own clock, and the whole picture is a function of the clock plus a ring of recent explosions; original, pattern round 389
// Twin:    incoming/pattern-study/patterns/sciara.js (the JavaScript is the source of truth)
//
// The device's copy of Sciara del Fuoco, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integers. setup() builds the tables once: the sine,
// the heat palette, how a bomb cools, how an explosion's light rises and
// dies, how far a rolling bomb has gone, the fall of the vent's light with
// distance, the plume's soft edge and the shoulder its light climbs the
// palette by, a tiling value noise and a 1 KB grain. A frame keeps a ring of
// 24 recent explosions. Each has up to 24 bombs whose launch, landing, roll
// and arrival at the sea were settled when it went off, so drawing a bomb is
// a parabola in its age, six taps for its tail, and no search. The bombs and
// the flashes of steam go into an emission map that the one pass over the
// panel adds to the sky, the plume, the mountain and the sea, and a list of
// the cells a frame wrote clears it for the next. The moon is cut once for
// each setting of the Moon knob. The plume and the lava tongues are worked
// out once a row. The ash veil is sampled nine times a row and eased
// between, and only when Ash is high enough to show. The pass reads one tap
// of noise and a nearest second tap for a plume LED. No libm call runs after
// setup() and nothing is allocated. PFMem gives the 32 KB emission map and
// the 25 KB of bomb state in setup().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace SciaraDelFuoco {
const char* NAME = "Sciara del Fuoco";
const char* const KNOB_LABELS[4] = {"Vent", "Moon", "Cone", "Ash"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = FRAME_W;
constexpr int H = FRAME_H;
constexpr int NPX = W * H;
constexpr int CX = 30;  // the vent's column
constexpr int CXQ = CX << 8;
constexpr int RIM = 52;    // the row of the crater rim
constexpr int WATER = 112; // the sea starts on this row
constexpr int EV = 24;     // explosions kept at once
constexpr int NBM = 24;    // bombs in the biggest one
constexpr int NBT = EV * NBM;
constexpr int LIFE = 9500;  // an explosion is over after this many ms
constexpr int RSEED = 4242;
constexpr int MX = 46;  // the moon
constexpr int MY = 17;
constexpr int NST = 44;

// knobs, opening where the Lab opens them
float ventK = 0.0f;
float moonK = 2.0f;
float coneK = 0.0f;
float ashK = 0.06f;

static int16_t SIN[1024];  // Q14, 1024 steps a turn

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

static inline int phase(uint32_t t, int m) { return (int)(((t * (uint32_t)m) >> 16) & 1023u); }

// the heat palette: temperature 0..255 to colour
static uint8_t PR[256], PG[256], PB[256];
static int16_t TT[160];     // a bomb's temperature by age, 64 ms a step
static int16_t PU[192];     // the light of one explosion in time, 32 ms a step
static int16_t EXPT[128];   // how far a rolling bomb has gone of its run, Q8, 64 ms a step
static int16_t FALL[1400];  // the vent's light with distance, by d2 >> 3
static int16_t EDG[257];    // the plume's soft edge
static int16_t PLF[RIM + 1];
static int16_t PLG[RIM + 1];  // a blast's light thins with height
static int16_t TC[512];  // how the plume's light climbs the heat palette: a shoulder
static int16_t EASE[128];   // how far a lava tongue has run, Q8, 512 ms a step
static uint8_t NZ[4096];    // value noise that tiles over 64 by 64
static int16_t SKR[H], SKG[H], SKB[H];
static uint8_t STX[NST], STY[NST];
static int8_t RGH[W];
static int16_t SIL[W];  // the first row of ground in each column
static int32_t RHL[H], RHR[H];
static int HWD = 6;
static const int TRL[6] = {256, 205, 155, 108, 70, 38};

static uint8_t TEX[1024];  // the ground's grain, repeating every sixteen rows
static uint16_t INVW[12];  // 65536 / n, for the width of the moon's streak on the sea

static bool tablesBuilt = false;

static int nzLat(int gx, int gy, int n, int s) { return (int)(hashv(gx % n, gy % n, s) & 255u); }
static int nzOct(int x, int y, int sh, int s) {
  const int n = 64 >> sh;
  const int gx = x >> sh, gy = y >> sh;
  const int fx = (x & ((1 << sh) - 1)) << (8 - sh);
  const int fy = (y & ((1 << sh) - 1)) << (8 - sh);
  const int sx = (fx * fx * (768 - 2 * fx)) >> 16;
  const int sy = (fy * fy * (768 - 2 * fy)) >> 16;
  const int a = nzLat(gx, gy, n, s), b = nzLat(gx + 1, gy, n, s);
  const int c = nzLat(gx, gy + 1, n, s), d = nzLat(gx + 1, gy + 1, n, s);
  const int u = a + (((b - a) * sx) >> 8);
  const int v = c + (((d - c) * sx) >> 8);
  return u + (((v - u) * sy) >> 8);
}

static void buildTables() {
  if (tablesBuilt) return;
  for (int i = 0; i < 512; i++) {
    const int64_t v = (int64_t)i * (512 - i);
    const int q = (int)((v * 262144) / (1310720 - 4 * v));
    SIN[i] = (int16_t)q;
    SIN[i + 512] = (int16_t)-q;
  }
  {
    const int st[8] = {0, 30, 70, 110, 150, 190, 225, 255};
    const int cr[8] = {0, 34, 120, 205, 255, 255, 255, 255};
    const int cg[8] = {0, 4, 16, 44, 96, 150, 205, 238};
    const int cb[8] = {0, 2, 5, 8, 16, 38, 110, 190};
    for (int s = 0; s < 7; s++) {
      const int n = st[s + 1] - st[s];
      for (int i = 0; i < n; i++) {
        PR[st[s] + i] = (uint8_t)(cr[s] + ((cr[s + 1] - cr[s]) * i) / n);
        PG[st[s] + i] = (uint8_t)(cg[s] + ((cg[s + 1] - cg[s]) * i) / n);
        PB[st[s] + i] = (uint8_t)(cb[s] + ((cb[s + 1] - cb[s]) * i) / n);
      }
    }
    PR[255] = 255;
    PG[255] = 238;
    PB[255] = 190;
  }
  {
    int a = 65536, b = 65536;
    for (int i = 0; i < 160; i++) {
      TT[i] = (int16_t)((a * 178 + b * 77) >> 16);
      a = (a * 16014) >> 14;
      b = (b * 16268) >> 14;
    }
    PU[0] = 110;
    PU[1] = 210;
    int p = 255 << 8;
    for (int i = 2; i < 192; i++) {
      PU[i] = (int16_t)(p >> 8);
      p = (p * 15812) >> 14;
    }
    int d = 256 << 8;
    for (int i = 0; i < 128; i++) {
      EXPT[i] = (int16_t)(256 - (d >> 8));
      d = (d * 15700) >> 14;
    }
  }
  for (int i = 0; i < 1400; i++) FALL[i] = (int16_t)((256 * 40) / (40 + i));
  for (int i = 0; i <= 256; i++) {
    const int s = 256 - ((i * i) >> 8);
    EDG[i] = (int16_t)((s * s) >> 8);
  }
  for (int h = 0; h <= RIM; h++) PLF[h] = (int16_t)((256 * 40) / (40 + h * h));
  for (int h = 0; h <= RIM; h++) PLG[h] = (int16_t)((256 * 10) / (10 + h));
  for (int i = 0; i < 512; i++) TC[i] = (int16_t)((175 * i) / (i + 90));
  for (int i = 0; i < 128; i++) {
    const int u = i > 88 ? 88 : i;
    const int r = 256 - (u * 256) / 88;
    EASE[i] = (int16_t)(256 - ((r * r) >> 8));
  }
  for (int y = 0; y < 64; y++)
    for (int x = 0; x < 64; x++) NZ[y * 64 + x] = (uint8_t)((nzOct(x, y, 3, 11) * 160 + nzOct(x, y, 2, 23) * 96) >> 8);
  for (int i = 0; i < NST; i++) {
    STX[i] = (uint8_t)(hashv(i, 1, RSEED) % 64u);
    STY[i] = (uint8_t)(1 + (int)(hashv(i, 2, RSEED) % (uint32_t)(RIM - 10)));
  }
  for (int x = 0; x < W; x++) RGH[x] = (int8_t)((int)(hashv(x >> 1, 5, RSEED) & 3u) - 1);
  for (int y = 0; y < 16; y++)
    for (int x = 0; x < 64; x++) TEX[(y << 6) + x] = (uint8_t)(150 + (int)(hashv(x, y, 5) & 63u));
  INVW[0] = 0;
  for (int i = 1; i < 12; i++) INVW[i] = (uint16_t)(65536 / i);
  tablesBuilt = true;
}

// the moon, halo and disc, worked out once for each setting of the Moon knob
constexpr int MX0 = 27;
constexpr int MWD = 37;
constexpr int MHT = 37;
static uint16_t MOON[MWD * MHT];
static void buildMoon(int m) {
  for (int y = 0; y < MHT; y++)
    for (int x = 0; x < MWD; x++) {
      const int mdx = x + MX0 - MX, mdy = y - MY;
      const int d2 = mdx * mdx + mdy * mdy;
      int v = 0;
      if (d2 < 400) {
        const int hl = ((400 - d2) * (400 - d2)) >> 10;
        const int hv = (hl * m) >> 9;
        int mv = 0;
        if (d2 < 20) {
          const int dv = d2 <= 9 ? 256 : (20 - d2) * 23;
          mv = (dv * m) >> 8;
        }
        v = (mv << 7) | hv;
      }
      MOON[y * MWD + x] = (uint16_t)v;
    }
}
// the sky, which the moon lights
static void buildSky(int m) {
  const int sy[4] = {0, 60, 100, 112};
  const int r[4] = {2 + ((m * 8) >> 8), 6 + ((m * 18) >> 8), 34 + ((m * 26) >> 8), 44 + ((m * 22) >> 8)};
  const int g[4] = {3 + ((m * 13) >> 8), 6 + ((m * 28) >> 8), 20 + ((m * 62) >> 8), 30 + ((m * 56) >> 8)};
  const int b[4] = {8 + ((m * 34) >> 8), 14 + ((m * 58) >> 8), 40 + ((m * 70) >> 8), 48 + ((m * 66) >> 8)};
  for (int s = 0; s < 3; s++) {
    const int n = sy[s + 1] - sy[s];
    for (int i = 0; i < n; i++) {
      SKR[sy[s] + i] = (int16_t)(r[s] + ((r[s + 1] - r[s]) * i) / n);
      SKG[sy[s] + i] = (int16_t)(g[s] + ((g[s + 1] - g[s]) * i) / n);
      SKB[sy[s] + i] = (int16_t)(b[s] + ((b[s + 1] - b[s]) * i) / n);
    }
  }
  for (int y = 112; y < H; y++) {
    SKR[y] = (int16_t)r[3];
    SKG[y] = (int16_t)g[3];
    SKB[y] = (int16_t)b[3];
  }
}

// the mountain, rebuilt when the Cone knob moves
static void buildCone(int cq) {
  const int hw = 3 + ((cq * 8) >> 8);
  HWD = hw;
  const int dq = 53 - ((cq * 35) >> 8);
  const int dqr = (dq * 5) >> 2;
  for (int x = 0; x < W; x++) {
    const int dx = x - CX;
    const int a = dx < 0 ? -dx : dx;
    int s;
    if (a <= hw) s = RIM + (3 * (hw * hw - a * a)) / (hw * hw);
    else s = RIM + (((a - hw) * (dx < 0 ? dq : dqr)) >> 4) + RGH[x];
    if (s < RIM) s = RIM;
    if (s > WATER) s = WATER;
    SIL[x] = (int16_t)s;
  }
  for (int y = 0; y < H; y++) {
    const int r = y > RIM ? y - RIM : 0;
    RHL[y] = (hw << 8) + (((r << 4) << 8) / dq);
    RHR[y] = (hw << 8) + (((r << 4) << 8) / dqr);
  }
}

// ---- state
static bool built = false;
static bool first = true;
static uint32_t tr = 0u, tms = 0u;
static int seedv = 0;
static int vq = 128, wq = 0, mq = 128, mqb = -1, cqb = -1, aq = 15;
static int ei = 0, evK = 0;
static uint32_t nextEv = 0u, nextMajor = 0u;
static int32_t evT[EV], evS[EV], evN[EV];
// bomb state, one block from PFMem: eleven arrays of NBT
static int32_t* bomb = nullptr;
static uint32_t* em = nullptr;
#define bDL (bomb + 0 * NBT)
#define bX0 (bomb + 1 * NBT)
#define bY0 (bomb + 2 * NBT)
#define bVX (bomb + 3 * NBT)
#define bVY (bomb + 4 * NBT)
#define bTL (bomb + 5 * NBT)
#define bXL (bomb + 6 * NBT)
#define bDR (bomb + 7 * NBT)
#define bHT (bomb + 8 * NBT)
#define bTW (bomb + 9 * NBT)
#define bSZ (bomb + 10 * NBT)
static uint8_t stb[RIM * W];

void setup() {
  buildTables();
  if (!bomb) bomb = (int32_t*)PFMem::alloc((size_t)NBT * 11 * 4);
  if (!em) em = (uint32_t*)PFMem::alloc((size_t)NPX * 4);
  if (!bomb || !em) return;
  rs = esp_random() | 1u;
  for (int i = 0; i < 8; i++) rnd();
  seedv = (int)(rnd() & 0xffffu);
  tms = 30000u + (rnd() & 8191u);
  for (int i = 0; i < EV; i++) {
    evT[i] = (int32_t)(tms - 100000u);
    evS[i] = 0;
    evN[i] = 0;
  }
  first = true;
  tr = 0u;
  vq = 128;
  wq = 0;
  mq = 128;
  mqb = -1;
  cqb = -1;
  aq = 15;
  ei = 0;
  evK = 0;
  nextEv = 0u;
  nextMajor = 0u;
  built = true;
}

// an explosion at time t0: where each of its bombs flies, lands and rolls is settled here
static void spawn(uint32_t t0, bool major) {
  const int e = ei;
  ei = e + 1 == EV ? 0 : e + 1;
  const int k = ++evK;
  const uint32_t hh = hashv(k, 3, seedv);
  const int nb = major ? NBM : 6 + ((vq * 14) >> 8) + (int)(hh & 3u);
  evT[e] = (int32_t)t0;
  evN[e] = nb;
  int s = 84 + ((vq * 92) >> 8) + (int)((hh >> 4) & 31u);
  if (s > 230) s = 230;
  evS[e] = major ? 400 : s;
  const int vlo = 34 + ((vq * 14) >> 8);
  const int vhi = 52 + ((vq * 28) >> 8);
  const int mul = major ? 296 : 256;
  for (int j = 0; j < nb; j++) {
    const int o = e * NBM + j;
    const uint32_t hj = hashv(k, 40 + j, seedv);
    const uint32_t hk = hashv(k, 80 + j, seedv);
    bDL[o] = (int)(hj & 255u) * (major ? 3 : 2);
    const int x0 = CXQ + ((((int)((hj >> 8) & 127u)) - 64) * HWD * 4);
    const int y0 = (RIM + 1) << 8;
    int vy = vlo + (((int)((hj >> 15) & 255u) * (vhi - vlo)) >> 8);
    vy = (vy * mul) >> 8;
    const int vyq = vy << 8;
    const int vxq = (((int)((hj >> 23) & 255u)) - 150) * 34;
    bX0[o] = x0;
    bY0[o] = y0;
    bVX[o] = vxq;
    bVY[o] = vyq;
    int tl = 6000;
    int xl = x0;
    for (int tau = 96; tau < 6000; tau += 32) {
      const int xq = x0 + ((vxq * tau) >> 10);
      const int yq = y0 - ((vyq * tau) >> 10) + ((tau * tau) >> 7);
      const int xi = xq >> 8;
      const int c = xi < 0 ? 0 : xi > 63 ? 63 : xi;
      if (yq >= (SIL[c] << 8)) {
        tl = tau;
        xl = xq;
        break;
      }
    }
    bTL[o] = tl;
    bXL[o] = xl;
    const int r = (int)(hk & 255u);
    int d;
    if (r < 56) d = 38 + (int)((hk >> 8) & 63u);
    else if (r < 150) d = 6 + (int)((hk >> 8) & 15u);
    else d = (int)((hk >> 8) & 3u);
    const int dir = xl >= CXQ ? 1 : -1;
    bDR[o] = dir * (d << 8);
    bHT[o] = 190 + (int)((hk >> 16) & 127u);
    bSZ[o] = ((hk >> 24) & 7u) == 0u ? 1 : 0;
    int tw = 99999;
    for (int sg = 0; sg < 8000; sg += 64) {
      const int xq = xl + ((bDR[o] * EXPT[(sg >> 6) > 127 ? 127 : sg >> 6]) >> 8);
      const int xi = xq >> 8;
      const int c = xi < 0 ? 0 : xi > 63 ? 63 : xi;
      if (SIL[c] >= WATER - 1 && (xi >= 0 && xi < 64)) {
        tw = tl + sg;
        break;
      }
    }
    bTW[o] = tw;
  }
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &ventK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &moonK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &coneK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &ashK, 0.0f, 1.0f, 1.0f / 48.0f);
  if (!built || !bomb || !em) return;
  vq = PFMath::ifloor((ventK + 1.0f) * 128.0f);
  mq = PFMath::ifloor(moonK * 64.0f);
  const int cq = PFMath::ifloor((coneK + 1.0f) * 128.0f);
  aq = PFMath::ifloor(ashK * 256.0f);
  if (mq != mqb) {
    mqb = mq;
    buildSky(mq);
    buildMoon(mq);
  }
  if (cq != cqb) {
    cqb = cq;
    buildCone(cq);
  }
  const uint32_t us = (uint32_t)(dt * 1000000.0f + 0.5f);
  tr += us;
  uint32_t msu = tr / 1000u;
  if (msu > 250u) msu = 250u;
  tr -= (tr / 1000u) * 1000u;
  tms += msu;
  const uint32_t t = tms;
  wq = ((SIN[phase(t, 531)] * 3 + SIN[phase(t, 1171)] * 2) * 25) >> 13;
  if (first) {
    first = false;
    spawn(t - 5400u, false);
    spawn(t - 3100u, false);
    spawn(t - 900u, false);
    nextEv = t + 1200u;
    nextMajor = t + 26000u + (hashv(1, 9, seedv) % 20000u);
  }
  const int dv = 256 - vq;
  const int ivl = 700 + ((dv * dv * 5400) >> 16);
  if ((int32_t)(t - nextEv) >= 0) {
    spawn(t, false);
    nextEv = t + (uint32_t)((ivl * (60 + (int)(hashv(evK, 9, seedv) % 80u))) / 100);
  }
  if ((int32_t)(t - nextMajor) >= 0) {
    spawn(t, true);
    nextMajor = t + 35000u + (hashv(evK, 11, seedv) % 30000u);
  }
}

// ---- drawing
static int ACT[EV], AGE[EV];
static int LF[W];
static int VEIL[9];
static int PXC[RIM], PHW[RIM], PIH[RIM], PAL_[RIM], PLI[RIM];
static int RFR[W], RFG[W], RFB[W];
static int FLM[6], FLH[6], FLA[6], FLP[6], FLB[6];

// the emission map is cleared by the list of what a frame wrote to it, not all 8192 cells
static uint16_t DRT[2048];
static int NDR = 0;
static bool DRTFULL = false;

static inline void put(int i, int r, int g, int b) {
  const uint32_t v = em[i];
  if (v == 0u) {
    if (NDR < 2048) DRT[NDR++] = (uint16_t)i;
    else DRTFULL = true;
  }
  int rr = (int)(v >> 20) + r;
  int gg = (int)((v >> 10) & 1023u) + g;
  int bb = (int)(v & 1023u) + b;
  if (rr > 1023) rr = 1023;
  if (gg > 1023) gg = 1023;
  if (bb > 1023) bb = 1023;
  em[i] = ((uint32_t)rr << 20) | ((uint32_t)gg << 10) | (uint32_t)bb;
}

static void splat(int xq, int yq, int r, int g, int b) {
  const int x0 = xq >> 8, y0 = yq >> 8;
  const int fx = xq & 255, fy = yq & 255;
  const int w00 = ((256 - fx) * (256 - fy)) >> 8, w10 = (fx * (256 - fy)) >> 8;
  const int w01 = ((256 - fx) * fy) >> 8, w11 = (fx * fy) >> 8;
  if (x0 >= 0 && x0 < W - 1 && y0 >= 0 && y0 < H - 1) {
    const int i = y0 * W + x0;
    put(i, (r * w00) >> 8, (g * w00) >> 8, (b * w00) >> 8);
    put(i + 1, (r * w10) >> 8, (g * w10) >> 8, (b * w10) >> 8);
    put(i + W, (r * w01) >> 8, (g * w01) >> 8, (b * w01) >> 8);
    put(i + W + 1, (r * w11) >> 8, (g * w11) >> 8, (b * w11) >> 8);
    return;
  }
  for (int k = 0; k < 4; k++) {
    const int xx = x0 + (k & 1), yy = y0 + (k >> 1);
    if (xx < 0 || xx >= W || yy < 0 || yy >= H) continue;
    const int w = k == 0 ? w00 : k == 1 ? w10 : k == 2 ? w01 : w11;
    put(yy * W + xx, (r * w) >> 8, (g * w) >> 8, (b * w) >> 8);
  }
}

static void heatSplat(int xq, int yq, int temp, int amp) {
  splat(xq, yq, (PR[temp] * amp) >> 8, (PG[temp] * amp) >> 8, (PB[temp] * amp) >> 8);
}

// value noise at a Q8 position on the 64 by 64 tile, bilinear
static int noise(int u, int v) {
  const int i = (u >> 8) & 63, j = (v >> 8) & 63;
  const int fu = u & 255, fv = v & 255;
  const int i1 = (i + 1) & 63, j1 = (j + 1) & 63;
  const int a = NZ[j * 64 + i], b = NZ[j * 64 + i1];
  const int c = NZ[j1 * 64 + i], d = NZ[j1 * 64 + i1];
  const int p = a + (((b - a) * fu) >> 8);
  const int q = c + (((d - c) * fu) >> 8);
  return p + (((q - p) * fv) >> 8);
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!built || !bomb || !em) {
    PFCanvas::present();
    return;
  }
  const uint32_t t = tms;
  if (DRTFULL) {
    for (int i = 0; i < NPX; i++) em[i] = 0u;
  } else {
    for (int i = 0; i < NDR; i++) em[DRT[i]] = 0u;
  }
  NDR = 0;
  DRTFULL = false;

  int na = 0;
  int glow = 8 + ((vq * 130) >> 8);
  for (int e = 0; e < EV; e++) {
    const int age = (int32_t)(t - (uint32_t)evT[e]);
    if (age >= 0 && age < LIFE) {
      ACT[na] = e;
      AGE[na] = age;
      na++;
      if (age < 6000) glow += (evS[e] * PU[age >> 5]) >> 8;
    }
  }
  if (glow > 300) glow = 300;

  // bombs, flying and rolling, into the emission map
  for (int a = 0; a < na; a++) {
    const int e = ACT[a];
    const int age = AGE[a];
    const int nb = evN[e];
    for (int j = 0; j < nb; j++) {
      const int o = e * NBM + j;
      const int tau = age - bDL[o];
      if (tau < 0) continue;
      const int hi = (tau * bHT[o]) >> 14;
      if (hi > 159) continue;
      const int tl = bTL[o];
      if (tau < tl) {
        for (int i = 0; i < 6; i++) {
          const int ti = tau - i * 44;
          if (ti < 0) break;
          const int xq = bX0[o] + ((bVX[o] * ti) >> 10);
          int yq = bY0[o] - ((bVY[o] * ti) >> 10) + ((ti * ti) >> 7);
          const int xi = xq >> 8;
          const int c = xi < 0 ? 0 : xi > 63 ? 63 : xi;
          const int yl = (SIL[c] << 8) - 128;
          if (yq > yl) yq = yl;
          int h2 = ((ti * bHT[o]) >> 14) + i * 2;
          if (h2 > 159) h2 = 159;
          heatSplat(xq, yq, TT[h2], TRL[i]);
          if (i == 0 && bSZ[o]) {
            heatSplat(xq + 256, yq, TT[h2], 90);
            heatSplat(xq, yq + 256, TT[h2], 90);
          }
        }
      } else if (tau < bTW[o]) {
        const int sg = tau - tl;
        const int ad = bDR[o] < 0 ? -bDR[o] : bDR[o];
        const int nt = ad < 1024 ? (sg > 700 ? 1 : 5) : (sg > 4000 ? 2 : 5);
        for (int i = 0; i < nt; i++) {
          const int si = sg - i * 110;
          if (si < 0) break;
          const int xq = bXL[o] + ((bDR[o] * EXPT[(si >> 6) > 127 ? 127 : si >> 6]) >> 8);
          const int xi = xq >> 8;
          const int c = xi < 0 ? 0 : xi > 63 ? 63 : xi;
          const int yq = (SIL[c] << 8) - 96;
          int h2 = (((si + tl) * bHT[o]) >> 14) + i * 3;
          if (h2 > 159) h2 = 159;
          const int amp = i == 0 ? 256 : i == 1 ? 150 : i == 2 ? 90 : i == 3 ? 50 : 26;
          heatSplat(xq, yq, TT[h2], amp);
        }
      } else {
        const int wa = tau - bTW[o];
        if (wa < 900) {
          const int sg = bTW[o] - tl;
          const int xq = bXL[o] + ((bDR[o] * EXPT[(sg >> 6) > 127 ? 127 : sg >> 6]) >> 8);
          const int f = 256 - ((wa * 256) / 900);
          splat(xq, (WATER - 1) << 8, (230 * f) >> 8, (200 * f) >> 8, (150 * f) >> 8);
          const int up = (wa * 14) >> 10;
          splat(xq, (WATER - 2 - up) << 8, (90 * f) >> 8, (90 * f) >> 8, (100 * f) >> 8);
        }
      }
    }
  }

  // the plume, row by row above the vent
  const int dwA = 130 + ((aq * 110) >> 8);
  for (int y = 0; y < RIM; y++) {
    const int h = RIM - y;
    int xc = CXQ + ((wq * h * (h + 20) * 16) >> 11);
    xc += (SIN[(phase(t, 1291) + h * 17) & 1023] * (h * 15)) >> 14;
    xc += (SIN[(phase(t, 2377) + h * 9) & 1023] * (h * 9)) >> 14;
    int hw = 1000 + h * 35 + h * h + ((aq * h * 22) >> 8);
    hw = (hw * (256 + ((SIN[(phase(t, 2087) + h * 41) & 1023] * 46) >> 14))) >> 8;
    int lit = ((60 + (vq >> 1)) * PLF[h]) >> 8;
    int al = dwA - ((h * h) >> 5);
    if (al < 24) al = 24;
    for (int a = 0; a < na; a++) {
      const int e = ACT[a];
      const int age = AGE[a];
      const int ta = age - h * 28;
      if (ta >= 0 && ta < 6000) lit += (((((evS[e] * PU[ta >> 5]) >> 8) * PLG[h]) >> 8) * (ta >= 270 ? 256 : (ta * 243) >> 8)) >> 8;
      const int hb = (age * 21) >> 10;
      const int rb = 3 + (age > 4000 ? 4000 : age) / 512;
      const int dh = h > hb ? h - hb : hb - h;
      if (dh < rb && age < 7000) {
        const int b = ((((rb - dh) * 256) / rb) * evS[e]) >> 8;
        const int fa = age > 4500 ? 256 - (((age - 4500) * 256) / 2500) : 256;
        const int bb = (b * fa) >> 8;
        hw += (bb * rb) >> 1;
        al += bb >> 1;
      }
    }
    if (al > 255) al = 255;
    if (lit > 511) lit = 511;
    PXC[y] = xc;
    PHW[y] = hw;
    PIH[y] = hw > 0 ? (16777216 / hw) : 0;
    PAL_[y] = al;
    PLI[y] = lit;
  }

  // the stars
  for (int i = 0; i < RIM * W; i++) stb[i] = 0;
  const int starA = (((256 - ((mq * 200) >> 8)) * (256 - ((aq * 210) >> 8))) >> 8);
  for (int i = 0; i < NST; i++) {
    const int tw = 70 + ((int)(hashv(i, (int32_t)t >> 8, 7) & 3u) * 28);
    stb[STY[i] * W + STX[i]] = (uint8_t)((tw * starA) >> 8);
  }

  // lava tongues
  for (int f = 0; f < 6; f++) {
    const uint32_t ts = t + (uint32_t)f * 6000u;
    const uint32_t cyc = ts / 36000u;
    const int a = (int)(ts - cyc * 36000u);
    const uint32_t hf = hashv(f, (int)cyc, seedv);
    FLM[f] = (((int)(hf & 255u) - 128) * 150) >> 7;
    const int len = 36 + (int)((hf >> 8) & 15u) * 2;
    FLH[f] = (len * EASE[(a >> 8) > 127 ? 127 : a >> 8]) >> 8;
    FLA[f] = 1 + (int)((hf >> 22) & 3u);
    FLP[f] = (int)((hf >> 12) & 1023u);
    int b = a < 3000 ? (a * 256) / 3000 : 256;
    if (a > 28000) b = (b * (36000 - a)) / 8000;
    FLB[f] = b;
  }

  const int tk = (int32_t)t >> 9;
  const int vu = (int32_t)t >> 5;
  const int lim = 24 + ((vq * 48) >> 8);
  const int lr = 14 + ((vq * 10) >> 8);
  const int nrm = (256 * 256) / (256 - FALL[lim]);
  const int vs = (aq * aq) >> 8;  // the veil comes in with the square of the knob
  for (int y = 0; y < H; y++) {
    int vrow = 0;
    if (vs > 0 && y < WATER) {
      const int vv = y * 30 + ((int32_t)t >> 6);
      for (int k = 0; k < 9; k++) {
        VEIL[k] = (vs * (noise(k * 240 + vu, vv) + 30)) >> 9;
        vrow |= VEIL[k];
      }
    }
    const bool lava = y > RIM && y < WATER;
    if (lava) {
      for (int x = 0; x < W; x++) LF[x] = 0;
      const int r = y - RIM;
      for (int f = 0; f < 6; f++) {
        if (r > FLH[f] || FLB[f] == 0) continue;
        const int m = FLM[f];
        const int hwq = m < 0 ? RHL[y] : RHR[y];
        int xq = CXQ + ((m * hwq) >> 8);
        xq += (SIN[(FLP[f] + r * 23) & 1023] * FLA[f]) >> 6;
        int inten = 96 + (FLH[f] - r < 5 ? 130 : 0) + (r < 10 ? 100 - r * 8 : 0);
        inten = (inten * FLB[f]) >> 8;
        inten = (inten * (160 + ((vq * 3) >> 2))) >> 8;
        const int xi = xq >> 8, fr = xq & 255;
        const int flk = 42 + TEX[((((y >> 1) + tk + f) & 15) << 6) + (xi & 63)];
        inten = (inten * flk) >> 8;
        if (xi >= 0 && xi < W) LF[xi] += (inten * (256 - fr)) >> 8;
        if (xi + 1 >= 0 && xi + 1 < W) LF[xi + 1] += (inten * fr) >> 8;
        if (xi - 1 >= 0 && xi - 1 < W) LF[xi - 1] += (inten * 55) >> 8;
        if (xi + 2 >= 0 && xi + 2 < W) LF[xi + 2] += (inten * 55) >> 8;
      }
    }
    const int dy = y - RIM;
    // the plume's noise: one row of the tile, eased between its two lines once for the whole row
    const int pvy = y * 85 + (int)(((int32_t)(t * 19u)) >> 4);
    const int nr0 = ((pvy >> 8) & 63) << 6;
    const int nr1 = (((pvy >> 8) + 1) & 63) << 6;
    const int nfv = pvy & 255;
    const int nr2 = (((pvy * 2 + 3000) >> 8) & 63) << 6;
    int nci = -1, nc0 = 0, nc1 = 0;
    // what the sea holds the same along a whole row
    const int dw = y - WATER;
    const int fd = dw >= 14 ? 0 : (14 - dw) * 16;
    const int rf = (14 - dw) * 5 + 10;
    const int sbR = 3 + ((SKR[WATER - 1] * rf) >> 8);
    const int sbG = 6 + ((SKG[WATER - 1] * rf) >> 8);
    const int sbB = 14 + ((SKB[WATER - 1] * rf) >> 8);
    const int wd = 3 + (dw >> 1);
    const int iw = dw >= 0 ? INVW[wd < 12 ? wd : 11] : 0;
    for (int x = 0; x < W; x++) {
      int r, g, b;
      const int sx = SIL[x];
      if (y >= WATER) {
        const int wv = SIN[((y * 91) + (x * 37) + ((int32_t)t >> 3)) & 1023];
        int xs = x + ((wv * (dw + 1)) >> 14);
        if (xs < 0) xs = 0;
        if (xs > 63) xs = 63;
        const int cdx = xs > CX ? xs - CX : CX - xs;
        const int cg = cdx < 10 ? (glow * (100 - cdx * 10)) >> 8 : 0;
        const int sh = 150 + (SIN[((x * 53) + (dw * 71) - ((int32_t)t >> 2)) & 1023] >> 7);
        int gl = 0;
        {
          const int adx = x > MX ? x - MX : MX - x;
          if (adx < wd) {
            const int sk = ((wd - adx) * iw) >> 8;
            const int sp = TEX[((((y * 3) + ((int32_t)t >> 7) * 5) & 15) << 6) + x] < 172 ? 255 : 0;
            gl = ((((sk >> 1) + ((sp * sk) >> 8)) * mq) >> 8) * (fd + 40) >> 8;
          }
        }
        const int sw = 6 + (wv >> 11);
        r = sbR + (sw >> 1) + ((((RFR[xs] + cg) * fd) >> 8) * sh >> 8) + ((gl * 200) >> 8);
        g = sbG + sw + ((((RFG[xs] + (cg >> 2)) * fd) >> 8) * sh >> 8) + ((gl * 225) >> 8);
        b = sbB + (sw << 1) + (((RFB[xs] * fd) >> 8) * sh >> 8) + gl;
      } else if (y >= sx) {
        const int dx = x - CX;
        const int d2 = (dx * dx + dy * dy) >> 3;
        const int fl = FALL[d2 > 1399 ? 1399 : d2];
        const int lit = (glow * fl) >> 8;
        const int tex = TEX[((y & 15) << 6) + x];
        const int lt = (lit * tex) >> 8;
        r = 3 + ((mq * 6) >> 8) + ((lt * 250) >> 8);
        g = 2 + ((mq * 9) >> 8) + ((lt * 100) >> 8);
        b = 4 + ((mq * 14) >> 8) + ((lt * 28) >> 8);
        if (y < RIM + 4 && x >= CX - HWD && x <= CX + HWD) {
          const int tp = 40 - 75 + ((glow * 3) >> 3) + ((TEX[(((y + tk) & 15) << 6) + x]) >> 1);
          const int tq = tp > 255 ? 255 : tp;
          r = PR[tq];
          g = PG[tq];
          b = PB[tq];
        }
        const int lv = lava ? LF[x] : 0;
        if (lv > 0) {
          const int tq = lv > 255 ? 255 : lv;
          r += PR[tq];
          g += PG[tq];
          b += PB[tq];
        }
      } else {
        r = SKR[y];
        g = SKG[y];
        b = SKB[y];
        int vlp = 0;
        if (vrow) {
          const int vk = x >> 3;
          const int vl = VEIL[vk] + (((VEIL[vk + 1] - VEIL[vk]) * (x & 7)) >> 3);
          vlp = vl;
          const int vm = 256 - vl;
          r = (r * vm) >> 8;
          g = (g * vm) >> 8;
          b = (b * vm) >> 8;
        }
        if (y < MHT && x >= MX0) {
          const int mo = MOON[y * MWD + x - MX0];
          if (mo) {
            const int hv = mo & 127;
            r += (hv * 70) >> 8;
            g += (hv * 95) >> 8;
            b += (hv * 140) >> 8;
            const int mv = mo >> 7;
            if (mv) {
              r += ((236 - r) * mv) >> 8;
              g += ((236 - g) * mv) >> 8;
              b += ((214 - b) * mv) >> 8;
            }
          }
        }
        if (y < RIM) {
          const int i = y * W + x;
          const int sb = stb[i];
          int al = 0;
          const int adx0 = (x << 8) - PXC[y];
          const int adx = adx0 < 0 ? -adx0 : adx0;
          const int hw = PHW[y];
          if (adx < hw) {
            const int uq = (adx * PIH[y]) >> 16;
            const int ed = EDG[uq > 256 ? 256 : uq];
            const int ea = (PAL_[y] * ed) >> 8;
            if (ea > 6) {
              const int ux = x * 85 + (int)(((int32_t)(t * 3u)) >> 6);
              const int ni = (ux >> 8) & 63;
              if (ni != nci) {
                if (nci >= 0 && ni == ((nci + 1) & 63)) nc0 = nc1;
                else nc0 = NZ[nr0 + ni] + (((NZ[nr1 + ni] - NZ[nr0 + ni]) * nfv) >> 8);
                const int nk = (ni + 1) & 63;
                nc1 = NZ[nr0 + nk] + (((NZ[nr1 + nk] - NZ[nr0 + nk]) * nfv) >> 8);
                nci = ni;
              }
              const int n1 = nc0 + (((nc1 - nc0) * (ux & 255)) >> 8);
              const int n2 = NZ[nr2 + (((ux * 2 + 5000) >> 8) & 63)];
              const int nn = (n1 * 154 + n2 * 102) >> 8;
              int c = (nn - 90) * 5;
              c = c < 0 ? 0 : c > 255 ? 255 : c;
              al = (ea * (80 + ((c * 176) >> 8))) >> 8;
              if (al > 255) al = 255;
              const int ll = (PLI[y] * (110 + (((256 - uq) * 150) >> 8))) >> 8;
              const int lq = TC[ll > 511 ? 511 : ll];
              const int pr = 16 + ((mq * 74) >> 8) + ((PR[lq] * 230) >> 8);
              const int pg = 14 + ((mq * 68) >> 8) + ((PG[lq] * 230) >> 8);
              const int pb = 24 + ((mq * 100) >> 8) + ((PB[lq] * 230) >> 8);
              r = (r * (256 - al) + pr * al) >> 8;
              g = (g * (256 - al) + pg * al) >> 8;
              b = (b * (256 - al) + pb * al) >> 8;
            }
          }
          if (sb > 0) {
            const int s2 = (sb * (256 - al)) >> 8;
            r += (200 * s2) >> 8;
            g += (210 * s2) >> 8;
            b += (255 * s2) >> 8;
          }
        }
        // the lit air above the crater, and beside it
        const int ddx = x - CX;
        if (y > RIM - lr && ddx > -lr && ddx < lr) {
          const int d2 = (ddx * ddx + dy * dy) >> 3;
          if (d2 < lim) {
            const int fl = ((FALL[d2] - FALL[lim]) * nrm) >> 8;
            const int lt = (glow * fl) >> 9;
            r += (lt * 120) >> 8;
            g += (lt * 40) >> 8;
            b += (lt * 8) >> 8;
          }
        }
        if (vs > 0) {
          const int da = (ddx * ddx + dy * dy) >> 3;
          const int fa = FALL[da > 1399 ? 1399 : da];
          const int la = (((((glow * fa) >> 6) * vs) >> 8) * (96 + vlp)) >> 8;
          r += (la * 150) >> 8;
          g += (la * 55) >> 8;
          b += (la * 14) >> 8;
        }
      }
      const uint32_t v = em[y * W + x];
      if (v) {
        r += (int)(v >> 20);
        g += (int)((v >> 10) & 1023u);
        b += (int)(v & 1023u);
      }
      if (y == WATER - 1) {
        RFR[x] = r > 255 ? 255 : r;
        RFG[x] = g > 255 ? 255 : g;
        RFB[x] = b > 255 ? 255 : b;
      }
      r = r > 255 ? 255 : r;
      g = g > 255 ? 255 : g;
      b = b > 255 ? 255 : b;
      PFCanvas::setPixel(x, y, (uint8_t)r, (uint8_t)g, (uint8_t)b);
    }
  }
  PFCanvas::present();
}

}  // namespace SciaraDelFuoco
