// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Ringbirth
// Author:  patternflow-lab
// Lineage: the fate of Phobos, which tides draw in until it breaks into a ring (Black and Mittal, 2015) and the ring and moon cycle that may have made it (Hesselbrock and Minton, 2017), and rings made from a moon torn apart near its planet (Canup, 2010), all from memory and not checked; the planet, its moons and its colours are made up; every bit of debris turns at the Kepler rate of its own radius, so a clump becomes a trailing spiral, and a ring's brightness is single scattering in a layer of optical depth tau, mu0 over mu0 plus mu times one minus e to the minus tau over mu0 plus tau over mu; original, pattern round 424
// Twin:    incoming/pattern-study/patterns/ringbirth.js (the JavaScript is the source of truth)
//
// The device's copy of Ringbirth, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integers but the row spans. setup() builds the tables
// once: the sine, the arc tangent and the arc sine, the square root of r
// squared and the planet's depth, e to the minus x, the Kepler rate of 200
// radial rows, the profiles of a stream, the ringlets, the ground and the
// clouds. Each debris stream keeps 129 bins across its width, and update()
// turns every bin by the Kepler rate of where it is, so a clump winds itself
// up with no more than 774 adds a frame. The first update() runs the system
// forward in 2400 steps of a quarter second, once. Each frame then goes over
// the 720 radii: the streams already smooth all the way round are summed into
// one depth and one colour per radius, and the ones still clumped are listed.
// A frame makes one pass over the rows and columns the debris, the planet, the
// moon and the dust can reach; the debris's span along a row comes from its
// ellipse on the screen, worked in floats with two LEDs to spare. A LED the
// ring plane covers is turned back into ring-plane coordinates and reads its
// radius, and where clumps are listed it takes one arc tangent by a table and
// sums them. A LED on the day side follows the sunbeam to the ring plane and
// does the same once more for the rings' shadow. No libm call runs after
// setup() and nothing is allocated. PFMem gives the 51 KB the root, depth,
// ground, cloud and per-radius tables take.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace Ringbirth {
const char* NAME = "Ringbirth";
const char* const KNOB_LABELS[4] = {"Tilt", "Sun", "Roche", "Viscosity"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = FRAME_W;
constexpr int H = FRAME_H;
constexpr int PR = 240;  // the planet's radius in sixteenths of an LED
constexpr int PR2 = PR * PR;
constexpr int CXQ = 512;  // the planet's centre, sixteenths of an LED
constexpr int CYQ = 1024;
constexpr int NST = 6;     // debris streams kept
constexpr int NBIN = 128;  // bins across a stream
constexpr int NBB = NBIN + 1;
constexpr int NSP = 16;    // sparks of ring rain kept
constexpr int RMAX = 960;  // the farthest ring radius drawn
constexpr int HALO = 45000;  // how long the dust of a break lasts, ms
constexpr int NOM = 200;
constexpr int NSQ = ((RMAX * RMAX) >> 8) + 2;
constexpr int NZT = (PR2 >> 4) + 2;

// knobs, opening where the Lab opens them
float tiltK = 0.0f;
float sunK = 2.0f;
float rocheK = 0.0f;
float viscK = 0.06f;

static int16_t SIN[1024];  // Q14, 1024 steps a turn
static int16_t ATN[257];
static int32_t RCP[520];
static int8_t ASN[513];
static int16_t OMX[1024];
static int16_t EXT[1024];
static int16_t OMR[NOM];
static int16_t RP[65], AP[65], HP[65];
static int APMEAN = 0;
static uint8_t TXR[256];
static uint8_t GR[256], GG[256], GB[256];
static int16_t MG[160];
static int16_t* SQ = nullptr;  // from PFMem: the root of r squared, the planet's depth, the ground, and the pool below
static int16_t* ZT = nullptr;
static uint8_t* TEX = nullptr;
static uint8_t* CLD = nullptr;  // thin bright cloud streaks, from PFMem too
// the debris by radius, made again each frame
constexpr int NRR = RMAX - PR;
constexpr int NPOOL = 2048;
static int16_t RRS[NRR + 1];
static int32_t FTI[NRR], FTD[NRR];
static int32_t* PC = nullptr;  // from PFMem with the tables: the depth before the angle
static uint16_t* PP = nullptr;  // the angle the stream's middle has turned to at this radius
static uint8_t* PS = nullptr;   // the stream, and 8 for its haze
// for a radius only spread rings cover, the ring's light worked out once, from PFMem too
static int16_t* FBB = nullptr;
static int16_t* FCR = nullptr;
static int16_t* FCG = nullptr;
static int16_t* FCB = nullptr;
static int16_t* FTV = nullptr;
static const int ICE[3] = {190, 222, 255};
static const int DUST[3] = {255, 198, 134};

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

static int isqrt(int n) {
  if (n <= 0) return 0;
  int x = 1;
  while ((int64_t)x * x <= n) x <<= 1;
  int lo = x >> 1;
  int hi = x;
  while (hi - lo > 1) {
    const int m = (lo + hi) >> 1;
    if ((int64_t)m * m <= n) lo = m;
    else hi = m;
  }
  return lo;
}
static int64_t isqrt64(int64_t n) {
  if (n <= 0) return 0;
  int64_t x = 1;
  while (x * x <= n) x <<= 1;
  int64_t lo = x >> 1;
  int64_t hi = x;
  while (hi - lo > 1) {
    const int64_t m = (lo + hi) >> 1;
    if (m * m <= n) lo = m;
    else hi = m;
  }
  return lo;
}
// a divide that rounds down, as Math.floor does, for a positive divisor
static inline int fdiv(int a, int b) {
  int q = a / b;
  if ((a % b) != 0 && a < 0) q--;
  return q;
}

// the sine of an angle in 1/65536 of a turn, interpolated
static inline int sin16(int a) {
  const int i = (a >> 6) & 1023;
  const int f = a & 63;
  const int s0 = SIN[i];
  const int s1 = SIN[(i + 1) & 1023];
  return s0 + (((s1 - s0) * f) >> 6);
}
static inline int cos16(int a) { return sin16(a + 16384); }

// the angle of (u, v) in steps of a 1024 turn; both under 520 in size
static int atan2q(int v, int u) {
  const int ax = u < 0 ? -u : u;
  const int ay = v < 0 ? -v : v;
  if (ax == 0 && ay == 0) return 0;
  int a;
  if (ay <= ax) a = ATN[(ay * RCP[ax]) >> 16];
  else a = 256 - ATN[(ax * RCP[ay]) >> 16];
  if (u < 0) a = 512 - a;
  if (v < 0) a = 1024 - a;
  return a & 1023;
}

static inline int omegaAt(int r) {
  int i = (r - PR) >> 2;
  if (i < 0) i = 0;
  if (i >= NOM) i = NOM - 1;
  return OMR[i];
}

static int vn2(int x, int y, int lg, int nx, int seed) {
  const int ix = x >> lg;
  const int iy = y >> lg;
  const int m = (1 << lg) - 1;
  const int fx = (x & m) << (8 - lg);
  const int fy = (y & m) << (8 - lg);
  const int sx = (((fx * fx) >> 8) * (768 - 2 * fx)) >> 8;
  const int sy = (((fy * fy) >> 8) * (768 - 2 * fy)) >> 8;
  const int jx = (ix + 1) & (nx - 1);
  const int a = (int)(hashv(ix, iy, seed) & 255u);
  const int b = (int)(hashv(jx, iy, seed) & 255u);
  const int c = (int)(hashv(ix, iy + 1, seed) & 255u);
  const int d = (int)(hashv(jx, iy + 1, seed) & 255u);
  const int p = a + (((b - a) * sx) >> 8);
  const int q = c + (((d - c) * sx) >> 8);
  return p + (((q - p) * sy) >> 8);
}

static int vne(int x, int y, int lx, int ly, int nx, int seed) {
  const int ix = x >> lx;
  const int iy = y >> ly;
  const int fx = (x & ((1 << lx) - 1)) << (8 - lx);
  const int fy = (y & ((1 << ly) - 1)) << (8 - ly);
  const int sx = (((fx * fx) >> 8) * (768 - 2 * fx)) >> 8;
  const int sy = (((fy * fy) >> 8) * (768 - 2 * fy)) >> 8;
  const int jx = (ix + 1) & (nx - 1);
  const int a = (int)(hashv(ix, iy, seed) & 255u);
  const int b = (int)(hashv(jx, iy, seed) & 255u);
  const int c = (int)(hashv(ix, iy + 1, seed) & 255u);
  const int d = (int)(hashv(jx, iy + 1, seed) & 255u);
  const int p = a + (((b - a) * sx) >> 8);
  const int q = c + (((d - c) * sx) >> 8);
  return p + (((q - p) * sy) >> 8);
}

static void ramp(uint8_t* o_r, uint8_t* o_g, uint8_t* o_b, const int* st, const int* cr, const int* cg, const int* cb, int n) {
  for (int s = 0; s + 1 < n; s++) {
    const int w = st[s + 1] - st[s];
    for (int i = 0; i < w; i++) {
      o_r[st[s] + i] = (uint8_t)(cr[s] + ((cr[s + 1] - cr[s]) * i) / w);
      o_g[st[s] + i] = (uint8_t)(cg[s] + ((cg[s + 1] - cg[s]) * i) / w);
      o_b[st[s] + i] = (uint8_t)(cb[s] + ((cb[s + 1] - cb[s]) * i) / w);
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
    for (int q = 0; q <= 256; q++) {
      while (j < 128 && (int)SIN[j + 1] * 256 <= q * (int)SIN[(j + 1 + 256) & 1023]) j++;
      int k = j;
      if (j < 128) {
        const int e0 = q * (int)SIN[(j + 256) & 1023] - (int)SIN[j] * 256;
        const int e1 = (int)SIN[j + 1] * 256 - q * (int)SIN[(j + 1 + 256) & 1023];
        if (e1 < e0) k = j + 1;
      }
      ATN[q] = (int16_t)k;
    }
  }
  for (int i = 1; i < 520; i++) RCP[i] = 16777216 / i;
  {
    int j = -256;
    for (int q = -256; q <= 256; q++) {
      while (j < 256 && (int)SIN[(j + 1 + 1024) & 1023] <= q * 64) j++;
      int row = ((j + 256) * 64) >> 9;
      if (row > 63) row = 63;
      ASN[q + 256] = (int8_t)row;
    }
  }
  for (int i = 0; i < NSQ; i++) SQ[i] = (int16_t)isqrt(i * 256 + 128);
  for (int i = 0; i < NZT; i++) {
    const int n = PR2 - i * 16 - 8;
    ZT[i] = (int16_t)isqrt(n > 0 ? n : 0);
  }
  {
    int e = 32768;
    for (int i = 0; i < 1024; i++) {
      OMX[i] = (int16_t)(((32768 - e) * 255) >> 15);
      EXT[i] = (int16_t)((e + 64) >> 7);
      e = (e * 32260) >> 15;
    }
  }
  {
    const int base = (65536 * 256) / 9000;
    for (int i = 0; i < NOM; i++) {
      const int r = PR + i * 4 + 2;
      const int q = (PR * 65536) / r;
      const int64_t q15 = ((int64_t)q * isqrt64((int64_t)q * 65536)) / 65536;
      OMR[i] = (int16_t)(((int64_t)base * q15) / 65536);
    }
  }
  for (int i = 0; i <= 64; i++) {
    const int q = 4096 - i * i;
    RP[i] = (int16_t)((q * q) >> 16);
    AP[i] = (int16_t)((16384 + SIN[(i * 8 + 256) & 1023]) >> 7);
  }
  RP[64] = 0;
  AP[64] = 0;
  for (int i = 0; i <= 64; i++) {
    const int q = 64 - i;
    HP[i] = (int16_t)((q * q * q) >> 10);
  }
  {
    int s = 0;
    for (int i = 0; i < 64; i++) s += AP[i];
    APMEAN = s >> 6;
  }
  for (int i = 0; i < 256; i++) {
    const int a = (int)(hashv(i >> 4, 1, 911) & 255u);
    const int b = (int)(hashv(((i >> 4) + 1) & 15, 1, 911) & 255u);
    const int f = (i & 15) << 4;
    const int sm = (((f * f) >> 8) * (768 - 2 * f)) >> 8;
    const int j = i / 6;
    const int c = (int)(hashv(j, 2, 912) & 255u);
    const int d = (int)(hashv(j + 1 == 43 ? 0 : j + 1, 2, 912) & 255u);
    const int g = ((i - j * 6) * 256) / 6;
    const int sg = (((g * g) >> 8) * (768 - 2 * g)) >> 8;
    int v = ((a + (((b - a) * sm) >> 8)) * 140 + (c + (((d - c) * sg) >> 8)) * 116) >> 8;
    v = 128 + (((v - 128) * 600) >> 8);
    TXR[i] = (uint8_t)(v < 0 ? 0 : v > 255 ? 255 : v);
  }
  for (int y = 0; y < 64; y++) {
    for (int x = 0; x < 128; x++) {
      int v = (vn2(x, y, 4, 8, 301) * 140 + vn2(x, y, 3, 16, 302) * 76 + vn2(x, y, 2, 32, 303) * 40) >> 8;
      v = 128 + (((v - 128) * 400) >> 8);
      const int pole = y < 7 ? 7 - y : y > 56 ? y - 56 : 0;
      v += pole * 30;
      TEX[y * 128 + x] = (uint8_t)(v < 0 ? 0 : v > 255 ? 255 : v);
    }
  }
  // thin bright cloud streaks stretched along the latitudes, as cover from 0 to 200, kept off the frosted poles
  for (int y = 0; y < 64; y++) {
    const int band = y < 10 || y > 53 ? 0 : y < 16 ? (y - 10) * 42 : y > 47 ? (53 - y) * 42 : 256;
    for (int x = 0; x < 128; x++) {
      const int v = (vne(x, y, 4, 2, 8, 401) * 160 + vne(x, y, 3, 1, 16, 402) * 96) >> 8;
      int c = (v - 120) * 3;
      c = c < 0 ? 0 : c > 200 ? 200 : c;
      CLD[y * 128 + x] = (uint8_t)((c * band) >> 8);
    }
  }
  {
    static const int st[6] = {0, 90, 150, 200, 235, 255};
    static const int cr[6] = {34, 88, 150, 204, 234, 244};
    static const int cg[6] = {32, 84, 138, 192, 230, 246};
    static const int cb[6] = {38, 86, 124, 172, 224, 252};
    ramp(GR, GG, GB, st, cr, cg, cb, 6);
  }
  for (int i = 0; i < 160; i++) MG[i] = (int16_t)((256 * 10) / (10 + i * i));
  tabled = true;
}

// state
static bool built = false;
static bool first = true;
static uint32_t tr = 0u, tms = 0u;
static int seedv = 0;
static int k1s = 0, k2s = 2048, k3s = 0, k4s = 0;
static uint32_t nextEp = 0u;
static int ep = 0;
static int dE = 0, dRl = 0, dPs = 0, dB = 0, tdE = 0, tdRl = 0, tdPs = 0, tdB = 0;
static int spin = 0, cspin = 0;
// the streams
static int son[NST], sron[NST], sret[NST], st0[NST], sf[NST], sw0[NST], sa0[NST], sdec[NST], sth[NST], sm0[NST], sd0[NST], ssd[NST], ssh[NST];
static int32_t turn[NST * NBB];
static int pf[NST], pw[NST], piw[NST], pa[NST], pia[NST], plam[NST], pamp[NST], pdu[NST], ptx[NST];
static int page[NST], phw[NST], phiw[NST], pha[NST], phia[NST], phamp[NST];
static int live[NST];
static int nlive = 0;
// the moon
static int mon = 0, mf = 0, mfb = 0, mth = 0, msz = 0, mcount = 0;
static uint32_t mspawn = 0u, nextMoon = 0u;
// sparks
static int kon[NSP], kt[NSP], klon[NSP], klat[NSP], klife[NSP], kamp[NSP];
static int ki = 0, rainAcc = 0;
// per frame
static int sE = 0, cE = 0, sR = 0, cR = 0, Lu = 0, Lv = 0, Ln = 0, invSE = 0, ku = 0, kvr = 0, kx = 0, imu = 0, imu0 = 0;
static int Zz = 312, invZ = 0, icr = 0, icg = 0, icb = 0, dcr = 0, dcg = 0, dcb = 0;
static int mvis = 0, msx = 0, msy = 0, mdep = 0, mrad = 0, mel = 256, mtx = 0, mty = 0, mlit = 256, mfade = 256;
static int npf = 0;
static int pfx[NST], pfy[NST], pfi[NST], pfa[NST], pfd[NST];
static int gDU = 0;

void setup() {
  if (!PC) PC = (int32_t*)PFMem::alloc((size_t)NPOOL * 4 + (size_t)NSQ * 2 + (size_t)NZT * 2 + (size_t)NRR * 10 + (size_t)NPOOL * 2 + 128 * 64 * 2 + (size_t)NPOOL);
  if (!PC) return;
  SQ = (int16_t*)(PC + NPOOL);
  ZT = SQ + NSQ;
  FBB = ZT + NZT;
  FCR = FBB + NRR;
  FCG = FCR + NRR;
  FCB = FCG + NRR;
  FTV = FCB + NRR;
  PP = (uint16_t*)(FTV + NRR);
  TEX = (uint8_t*)(PP + NPOOL);
  CLD = TEX + 128 * 64;
  PS = CLD + 128 * 64;
  buildTables();
  first = true;
  tr = 0u;
  k1s = 0;
  k2s = 2048;
  k3s = 0;
  k4s = 0;
  nextEp = 0u;
  ep = 0;
  dE = dRl = dPs = dB = tdE = tdRl = tdPs = tdB = 0;
  for (int s = 0; s < NST; s++) {
    son[s] = sron[s] = sret[s] = st0[s] = sf[s] = sw0[s] = sa0[s] = sdec[s] = sth[s] = sm0[s] = sd0[s] = ssd[s] = ssh[s] = 0;
    pf[s] = pw[s] = piw[s] = pa[s] = pia[s] = plam[s] = pamp[s] = pdu[s] = ptx[s] = 0;
    page[s] = phw[s] = phiw[s] = pha[s] = phia[s] = phamp[s] = 0;
    live[s] = 0;
    pfx[s] = pfy[s] = pfi[s] = pfa[s] = pfd[s] = 0;
  }
  for (int i = 0; i < NST * NBB; i++) turn[i] = 0;
  nlive = 0;
  mon = mf = mfb = mth = msz = mcount = 0;
  mspawn = 0u;
  nextMoon = 0u;
  for (int e = 0; e < NSP; e++) kon[e] = kt[e] = klon[e] = klat[e] = klife[e] = kamp[e] = 0;
  ki = 0;
  rainAcc = 0;
  sE = cE = sR = cR = Lu = Lv = Ln = invSE = ku = kvr = kx = imu = imu0 = 0;
  Zz = 312;
  invZ = icr = icg = icb = dcr = dcg = dcb = 0;
  mvis = msx = msy = mdep = mrad = mtx = mty = 0;
  mel = 256;
  mlit = 256;
  mfade = 256;
  npf = 0;
  rs = esp_random() | 1u;
  for (int i = 0; i < 8; i++) rnd();
  seedv = (int)(rnd() & 0xffffu);
  tms = 40000u + (rnd() & 8191u);
  spin = (int)((rnd() & 65535u) << 8);
  cspin = (int)((rnd() & 65535u) << 8);
  built = true;
}

// how far a stream's half width has grown at an age (ms)
static int grow(int age, int kv) {
  int a = age >> 6;
  if (a > 65535) a = 65535;
  const int sq = isqrt(a * 256);
  return (sq * kv) >> 10;
}

static void startStream(int slot, uint32_t t, int f0, int w0, int a0, int th, int m0, int du) {
  son[slot] = 1;
  st0[slot] = (int)t;
  sf[slot] = f0 << 8;
  sw0[slot] = w0;
  sdec[slot] = 0;
  sa0[slot] = a0;
  sth[slot] = th & 65535;
  sm0[slot] = m0;
  sd0[slot] = du;
  ssd[slot] = (int)(hashv(slot, (int)(t & 0xffffu), seedv) & 255u);
  ssh[slot] = 0;
  sron[slot] = 0;
  const int b = slot * NBB;
  for (int i = 0; i < NBB; i++) turn[b + i] = 0;
}

static int freeSlot() {
  for (int s = 0; s < NST; s++)
    if (!son[s]) return s;
  int best = 0;
  int bestAge = -1;
  for (int s = 0; s < NST; s++) {
    const int age = (int)(tms - (uint32_t)st0[s]);
    if (age > bestAge) {
      bestAge = age;
      best = s;
    }
  }
  return best;
}

static void spawnMoon(uint32_t t) {
  const uint32_t h = hashv(mcount, 41, seedv);
  mcount++;
  mon = 1;
  mf = (4500 + (int)(h & 1023u)) << 8;
  mfb = 2100 + (int)((h >> 10) & 1023u) + (int)((h >> 20) & 1023u);
  mth = (int)(((h >> 3) & 65535u) << 8);
  msz = 30 + (int)((h >> 22) & 15u);
  mspawn = t;
  // when every slot is taken, the oldest ring thins away while this moon falls
  bool full = true;
  for (int s = 0; s < NST; s++)
    if (!son[s] || sron[s]) full = false;
  if (full) {
    int best = 0;
    int bestAge = -1;
    for (int s = 0; s < NST; s++) {
      const int age = (int)(t - (uint32_t)st0[s]);
      if (age > bestAge) {
        bestAge = age;
        best = s;
      }
    }
    sron[best] = 1;
    sret[best] = (int)t;
  }
}

static void breakMoon(uint32_t t) {
  const int s = freeSlot();
  const uint32_t h = hashv(mcount, 43, seedv);
  const int mfv = mf >> 8;
  const int rr = PR + ((mfv * Zz) >> 12);
  const int w0 = (msz * 4096 * 9) / (Zz * 8);
  const int a0 = (msz * 10430 * 9) / (rr * 8);
  const int m0 = 150 + ((msz - 26) * 6) + (int)(h & 31u);
  startStream(s, t, mfv, w0, a0, mth >> 8, m0, 180 + (int)((h >> 8) & 63u));
  mon = 0;
  // the oldest ring gives way only when a moon comes, so a sky full of broad old rings calls the next moon sooner and a bare one keeps it waiting
  int P = 0;
  for (int q = 0; q < NST; q++) {
    if (!son[q]) continue;
    const int amp = pamp[q] < 600 ? pamp[q] : 600;
    const int rq = PR + ((pf[q] * Zz) >> 12);
    P += (((amp * pw[q]) >> 8) * (rq >> 4) * (pa[q] >> 8)) >> 10;
  }
  int wq = 4000 + (int)(hashv(mcount, 44, seedv) % 10000u) + (6900 - P) * 10;
  if (wq < 2000) wq = 2000;
  if (wq > 34000) wq = 34000;
  nextMoon = t + (uint32_t)wq;
}

// a stream's middle, half width, angular half width and peak optical depth for the frame
static int prepStream(int s, uint32_t t, int kv) {
  const int age = (int)(t - (uint32_t)st0[s]);
  const int w = ((sw0[s] + grow(age, 300)) * (110 + ((kv * 3) >> 3))) >> 8;
  const int f = sf[s] >> 8;
  const int wu = (w * Zz) >> 12;
  const int nw = ssh[s] >> 16;
  int pitch = nw > 0 ? (wu * 512) / nw : 1 << 20;
  if (pitch < 1) pitch = 1;
  int ag2 = age >> 4;
  if (ag2 > 200000) ag2 = 200000;
  int a = sa0[s] + ((ag2 * 3) >> 4);
  const int amin = pitch < 32768 ? (32768 * 24) / pitch : 0;
  if (a < amin) a = amin;
  if (a > 32768) a = 32768;
  int ml = sm0[s];
  int dec = sdec[s] >> 8;
  if (dec > 1023) dec = 1023;
  ml = (ml * EXT[dec]) >> 8;
  int amp = (ml * 18000) / ((wu > 8 ? wu : 8) * isqrt(a));
  // a ring giving way to the next thins away over 16 s
  if (sron[s]) {
    const int g = (int)(t - (uint32_t)sret[s]);
    amp = g >= 16000 ? 0 : (amp * (16000 - g)) / 16000;
  }
  pf[s] = f;
  pw[s] = w;
  piw[s] = 16777216 / (w > 16 ? w : 16);
  pa[s] = a;
  pia[s] = (64 * 65536) / a;
  plam[s] = a > 16384 ? ((a - 16384) >> 6) : 0;
  pamp[s] = amp;
  int dd = age >> 9;
  if (dd > 1023) dd = 1023;
  const int d3 = (dd * 3) >> 2;
  pdu[s] = 12 + ((sd0[s] * EXT[d3 > 1023 ? 1023 : d3]) >> 8);
  int tx = age >> 10;
  if (tx > 256) tx = 256;
  ptx[s] = (tx * (900 - kv)) >> 10;
  page[s] = age;
  if (age < HALO) {
    const int wh = sw0[s] * 2 + ((age * 3) >> 6);
    const int ah = sa0[s] * 6 + ((age * 3) >> 3);
    phw[s] = wh;
    phiw[s] = 16777216 / wh;
    pha[s] = ah > 32768 ? 32768 : ah;
    phia[s] = (64 * 65536) / pha[s];
    int e = HALO - age;
    e = (e * e) / 7910156;
    if (age < 400) e = (e * age) / 400;
    phamp[s] = (e * 300) >> 8;
  } else phamp[s] = 0;
  return amp;
}

// the debris by radius for the frame: what does not hang on the angle is worked out once for each of the 720 radii, and a ring spread all the way round is summed outright
static int buildRadial() {
  int flo = 1 << 30;
  int fhi = -(1 << 30);
  const int n = nlive;
  for (int k = 0; k < n; k++) {
    const int s = live[k];
    const int ww = phamp[s] > 0 && phw[s] > pw[s] ? phw[s] : pw[s];
    if (pf[s] - ww < flo) flo = pf[s] - ww;
    if (pf[s] + ww > fhi) fhi = pf[s] + ww;
  }
  int np = 0;
  for (int i = 0; i < NRR; i++) {
    RRS[i] = (int16_t)np;
    int fti = 0;
    int ftd = 0;
    const int fq = (i * invZ) >> 16;
    if (fq > flo && fq < fhi) {
      const int omr = omegaAt(PR + i);
      for (int k = 0; k < n; k++) {
        const int s = live[k];
        const int dl = fq - pf[s];
        const int ha = phamp[s];
        if (ha > 0) {
          const int wh = phw[s];
          if (dl > -wh && dl < wh) {
            int hi = ((dl < 0 ? -dl : dl) * phiw[s]) >> 18;
            if (hi > 64) hi = 64;
            const int hc = (ha * HP[hi]) >> 8;
            if (hc > 0 && np < NPOOL) {
              PS[np] = (uint8_t)(s | 8);
              PC[np] = hc;
              PP[np] = (uint16_t)((sth[s] + ((omr * page[s]) >> 8)) & 65535);
              np++;
            }
          }
        }
        const int w = pw[s];
        if (dl <= -w || dl >= w) continue;
        const int lb = ((dl * piw[s]) >> 12) + 4096;
        const int b = lb >> 6;
        int ai = lb - 4096;
        ai = (ai < 0 ? -ai : ai) >> 6;
        if (ai > 64) ai = 64;
        int rad = RP[ai];
        const int ctx = ptx[s];
        if (ctx > 0) rad = (rad * (256 - ctx + ((ctx * TXR[(b + ssd[s]) & 255]) >> 8))) >> 8;
        const int c0 = (pamp[s] * rad) >> 8;
        if (c0 == 0) continue;
        if (plam[s] >= 256) {
          const int c = (c0 * APMEAN) >> 8;
          fti += c;
          ftd += (c * pdu[s]) >> 8;
        } else if (np < NPOOL) {
          const int fr = lb & 63;
          const int base = s * NBB + b;
          const int t0 = turn[base];
          const int t1 = turn[base + (b < NBIN ? 1 : 0)];
          const int d = ((t1 - t0 + 8388608) & 16777215) - 8388608;
          const int turned = ((t0 >> 8) + (((d >> 8) * fr) >> 6)) & 65535;
          PS[np] = (uint8_t)s;
          PC[np] = c0;
          PP[np] = (uint16_t)((sth[s] + turned) & 65535);
          np++;
        }
      }
    }
    FTI[i] = fti;
    FTD[i] = ftd;
    if (fti > 0) {
      int xx = (fti * kx) >> 10;
      if (xx > 1023) xx = 1023;
      FBB[i] = OMX[xx];
      const int qd = (ftd * 256) / fti;
      const int qi = 256 - qd;
      FCR[i] = (int16_t)((qi * icr + qd * dcr) >> 8);
      FCG[i] = (int16_t)((qi * icg + qd * dcg) >> 8);
      FCB[i] = (int16_t)((qi * icb + qd * dcb) >> 8);
      int xt = (fti * imu) >> 10;
      if (xt > 1023) xt = 1023;
      FTV[i] = (int16_t)(256 - EXT[xt]);
    }
  }
  RRS[NRR] = (int16_t)np;
  // the farthest any debris reaches, with two LEDs to spare, or 0 when there is none
  if (n == 0) return 0;
  const int far = PR + ((fhi * Zz) >> 12) + 32;
  return far < RMAX + 32 ? far : RMAX + 32;
}

// the optical depth at radius PR + i and angle th (2^16 a turn); returns ice and dust and leaves the dust in gDU
static int tauAt(int i, int th) {
  int ti = FTI[i];
  int td = FTD[i];
  const int e1 = RRS[i + 1];
  for (int e = RRS[i]; e < e1; e++) {
    const int s = PS[e] & 7;
    int ph = (th - PP[e]) & 65535;
    if (ph >= 32768) ph = 65536 - ph;
    if (PS[e] & 8) {
      if (ph < pha[s]) {
        int j = (ph * phia[s]) >> 16;
        if (j > 64) j = 64;
        const int c = (PC[e] * AP[j]) >> 8;
        ti += c;
        td += c;
      }
      continue;
    }
    int ang = 0;
    if (ph < pa[s]) {
      int j = (ph * pia[s]) >> 16;
      if (j > 64) j = 64;
      ang = AP[j];
    }
    const int lam = plam[s];
    if (lam > 0) ang = ((256 - lam) * ang + lam * APMEAN) >> 8;
    if (ang == 0) continue;
    const int c = (PC[e] * ang) >> 8;
    ti += c;
    td += (c * pdu[s]) >> 8;
  }
  gDU = td;
  return ti;
}

static void pickEpoch() {
  const uint32_t h = hashv(ep, 77, seedv);
  tdE = ((int)(h & 255u) - 128) * 6;
  tdRl = ((int)((h >> 8) & 255u) - 128) * 10;
  tdPs = ((int)((h >> 16) & 255u) - 128) * 12;
  tdB = ((int)((h >> 24) & 255u) - 128) * 5;
}

static void stepSystem(uint32_t t, int ms, int kv, int kdr) {
  int n = 0;
  for (int s = 0; s < NST; s++) {
    if (!son[s]) continue;
    sf[s] -= (kdr * ms) >> 10;
    sdec[s] += ((kv + 64) * ms) >> 13;
    const int amp = prepStream(s, t, kv);
    const int age = (int)(t - (uint32_t)st0[s]);
    if ((amp < 3 && age > 60000) || age > 1500000 || (pf[s] + pw[s] < 0) || (sron[s] && (int)(t - (uint32_t)sret[s]) >= 16000)) {
      son[s] = 0;
      continue;
    }
    live[n++] = s;
    const int f = pf[s];
    const int w = pw[s];
    const int base = s * NBB;
    int oIn = 0;
    int oOut = 0;
    for (int i = 0; i < NBB; i++) {
      const int fl = f + (((i - 64) * w) >> 6);
      const int r = PR + ((fl * Zz) >> 12);
      const int om = omegaAt(r);
      if (i == 0) oIn = om;
      if (i == NBIN) oOut = om;
      turn[base + i] = (turn[base + i] + om * ms) & 16777215;
    }
    int sh = ssh[s] + (oIn - oOut) * ms;
    if (sh > 1073741823) sh = 1073741823;
    ssh[s] = sh;
  }
  nlive = n;
  if (mon) {
    const int gap = (mf >> 8) - mfb + 300;
    mf -= (ms * 24000) / (gap > 200 ? gap : 200);
    const int r = PR + (((mf >> 8) * Zz) >> 12);
    mth = (mth + omegaAt(r) * ms) & 16777215;
    if ((mf >> 8) <= mfb) {
      const int th = mth >> 8;
      const int mu = (r * cos16(th)) >> 14;
      const int mv = (r * sin16(th)) >> 14;
      const int dot = (mu * Lu + mv * Lv) >> 14;
      const bool shad = dot < 0 && r * r - dot * dot < PR2 + 2 * PR * 48;
      const int xp = (mv * sE) >> 14;
      const bool hid = mv < 0 && xp * xp + mu * mu < (PR + 48) * (PR + 48);
      if (!shad && !hid) breakMoon(t);
      else mf = mfb << 8;
    }
  } else if ((int)(t - nextMoon) >= 0) {
    spawnMoon(t);
  }
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &tiltK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &sunK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &rocheK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &viscK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!built || !PC) return;
  const float k1 = tiltK < -1.0f ? -1.0f : tiltK > 1.0f ? 1.0f : tiltK;
  const float k2 = sunK < 0.0f ? 0.0f : sunK > 4.0f ? 4.0f : sunK;
  const float k3 = rocheK < -1.0f ? -1.0f : rocheK > 1.0f ? 1.0f : rocheK;
  const float k4 = viscK < -1.0f ? -1.0f : viscK > 1.0f ? 1.0f : viscK;
  const uint32_t us = (uint32_t)(dt * 1000000.0f + 0.5f);
  tr += us;
  uint32_t msu = tr / 1000u;
  if (msu > 250u) msu = 250u;
  tr -= (tr / 1000u) * 1000u;
  tms += msu;
  const int ms = (int)msu;
  const uint32_t t = tms;
  const int t1 = PFMath::ifloor(k1 * 4096.0f);
  const int t2 = PFMath::ifloor(k2 * 1024.0f);
  const int t3 = PFMath::ifloor(k3 * 4096.0f);
  const int t4 = PFMath::ifloor(k4 * 4096.0f);
  if (first) {
    k1s = t1;
    k2s = t2;
    k3s = t3;
    k4s = t4;
  } else {
    k1s += ((t1 - k1s) * ms) / 300;
    k2s += ((t2 - k2s) * ms) / 300;
    k3s += ((t3 - k3s) * ms) / 300;
    k4s += ((t4 - k4s) * ms) / 300;
    dE += ((tdE - dE) * ms) / 4000;
    dRl += ((tdRl - dRl) * ms) / 4000;
    dPs += ((tdPs - dPs) * ms) / 4000;
    dB += ((tdB - dB) * ms) / 4000;
  }
  Zz = 336 + ((k3s * 168) >> 12);
  invZ = 268435456 / Zz;
  const int kv = 300 + ((k4s * 236) >> 12) + (k4s > 0 ? ((k4s * 230) >> 12) : 0);
  const int kdr = 1406 + (((kv - 300) * 875) >> 8);
  if (first) {
    first = false;
    nextEp = t + 9000u;
    pickEpoch();
    dE = tdE;
    dRl = tdRl;
    dPs = tdPs;
    dB = tdB;
    // the system as it stood: rings of different ages and a moon on its way in, run forward from the past
    static const int ages[4] = {560000, 300000, 140000, 22000};
    static const int fs0[4] = {3700, 2900, 3500, 3950};
    mcount = 7;
    nextMoon = t + 100000u;
    uint32_t tt = t - 600000u;
    int ai = 0;
    for (int step = 0; step < 2400; step++) {
      tt += 250u;
      const int ago = (int)(t - tt);
      while (ai < 4 && ago <= ages[ai]) {
        const uint32_t h = hashv(ai, 45, seedv);
        const int s = freeSlot();
        const int mz = 28 + (int)(h & 11u);
        const int rr = PR + ((fs0[ai] * Zz) >> 12);
        startStream(s, tt, fs0[ai], (mz * 4096 * 9) / (Zz * 8), (mz * 10430 * 9) / (rr * 8), (int)((h >> 8) & 65535u), 160 + (int)(h & 63u), 180 + (int)((h >> 20) & 63u));
        ai++;
      }
      stepSystem(tt, 250, kv, kdr);
      mon = 0;
    }
    spawnMoon(t);
    mf = 4400 << 8;
    nextMoon = t + 60000u;
  }
  if ((int)(t - nextEp) >= 0) {
    ep++;
    pickEpoch();
    nextEp = t + 9000u + (hashv(ep, 79, seedv) % 8000u);
  }
  stepSystem(t, ms, kv, kdr);
  // the planet turns once in 64 s and its clouds once in 37 s
  spin = (spin + ms * 262) & 16777215;
  cspin = (cspin + ms * 453) & 16777215;
  // the camera and the Sun
  int eA = 5461 + ((k1s * 4005) >> 12) + dE;
  if (eA < 728) eA = 728;
  const int rA = 3640 + dRl;
  int psi = k2s < 2048 ? 14563 - ((k2s * 8192) / 2048) : 6371 - (((k2s - 2048) * 20934) / 2048);
  psi += dPs;
  const int bA = 3095 + dB;
  sE = sin16(eA);
  cE = cos16(eA);
  sR = sin16(rA);
  cR = cos16(rA);
  const int cB = cos16(bA);
  const int sB = sin16(bA);
  Lu = -((cB * cos16(psi & 65535)) >> 14);
  Lv = (cB * sin16(psi & 65535)) >> 14;
  Ln = sB;
  invSE = 67108864 / sE;
  const int Lnc = Ln < 800 ? 800 : Ln;
  ku = fdiv(Lu * 4096, Lnc);
  kvr = fdiv(Lv * 4096, Lnc);
  imu0 = 4194304 / Lnc;
  imu = 4194304 / sE;
  kx = imu0 + imu;
  const int fgeo = (Lnc * 256) / (Lnc + sE);
  const int ca = (Lv * cE + Lnc * sE) >> 14;
  const int pice = 120 + (((ca + 16384) * 136) >> 15);
  const int q = (16384 - ca) >> 7;
  const int q2 = (q * q) >> 8;
  const int q4 = (q2 * q2) >> 8;
  const int q8 = (q4 * q4) >> 8;
  const int pdus = 150 + ((q4 * 200) >> 8) + ((q8 * 1000) >> 8);
  const int gi = (fgeo * pice * 15) >> 10;
  const int gd = (fgeo * pdus * 15) >> 10;
  icr = (ICE[0] * gi) >> 8;
  icg = (ICE[1] * gi) >> 8;
  icb = (ICE[2] * gi) >> 8;
  dcr = (DUST[0] * gd) >> 8;
  dcg = (DUST[1] * gd) >> 8;
  dcb = (DUST[2] * gd) >> 8;
  // ring rain
  int flux = 0;
  for (int k = 0; k < nlive; k++) {
    const int s = live[k];
    const int fin = pf[s] - pw[s];
    if (fin < 400) {
      const int over = 400 - fin > 2000 ? 2000 : 400 - fin;
      flux += (pamp[s] * over) >> 8;
    }
  }
  rainAcc += (flux * ms) >> 4;
  while (rainAcc >= 120000) {
    rainAcc -= 120000;
    const int e = ki;
    ki = e + 1 == NSP ? 0 : e + 1;
    const uint32_t h = hashv(ki + ep * 31, (int)(t & 0xffffu), seedv);
    kon[e] = 1;
    kt[e] = (int)t;
    klon[e] = (int)(h & 65535u);
    klat[e] = (int)((h >> 16) & 1023u) - 512;
    klife[e] = 400 + (int)((h >> 26) << 4);
    kamp[e] = 150 + (int)((h >> 8) & 105u);
    if (rainAcc > 400000) rainAcc = 400000;
  }
  // the dust puff where a moon has just come apart
  npf = 0;
  for (int k = 0; k < nlive; k++) {
    const int s = live[k];
    const int age = (int)(t - (uint32_t)st0[s]);
    if (age >= 7000) continue;
    const int thc = (sth[s] + (turn[s * NBB + 64] >> 8)) & 65535;
    const int rc = PR + ((pf[s] * Zz) >> 12);
    const int pu = (rc * cos16(thc)) >> 14;
    const int pv = (rc * sin16(thc)) >> 14;
    const int xp = (pv * sE) >> 14;
    const int n = npf;
    pfx[n] = CXQ + ((xp * cR - pu * sR) >> 14);
    pfy[n] = CYQ + ((xp * sR + pu * cR) >> 14);
    pfd[n] = pv;
    const int rad = 48 + (age * 16) / 7000; // 3 to 4 LEDs
    pfi[n] = 4194304 / (rad * rad);
    int a = 7000 - age;
    a = (a * a) / 191406; // 256 at the break, falling as the square
    // and a white-hot flash over the first second and a half, up to 600 more
    if (age < 1500) a += ((1500 - age) * (1500 - age)) / 3750;
    if (age < 300) a = (a * age) / 300;
    const int dot = (pu * Lu + pv * Lv) >> 14;
    if (dot < 0 && rc * rc - dot * dot < PR2) a = a >> 3;
    pfa[n] = a;
    npf = n + 1;
  }
  // the moon on the screen
  mvis = 0;
  if (mon) {
    const int mfv = mf >> 8;
    const int r = PR + ((mfv * Zz) >> 12);
    const int th = mth >> 8;
    const int mu = (r * cos16(th)) >> 14;
    const int mv = (r * sin16(th)) >> 14;
    const int xp = (mv * sE) >> 14;
    const int yp = mu;
    mdep = (mv * cE) >> 14;
    msx = CXQ + ((xp * cR - yp * sR) >> 14);
    msy = CYQ + ((xp * sR + yp * cR) >> 14);
    mrad = msz;
    int near = mfb + 500 - mfv;
    near = near < 0 ? 0 : near > 500 ? 500 : near;
    mel = 256 + (near * 360) / 500;
    const int tu = -sin16(th);
    const int tv = cos16(th);
    const int txp = (tv * sE) >> 14;
    const int typ = tu;
    const int dx = (txp * cR - typ * sR) >> 14;
    const int dy = (txp * sR + typ * cR) >> 14;
    const int dl = isqrt(dx * dx + dy * dy);
    mtx = dl > 0 ? fdiv(dx * 16384, dl) : 16384;
    mty = dl > 0 ? fdiv(dy * 16384, dl) : 0;
    const int dot = (mu * Lu + mv * Lv) >> 14;
    int lit = 256;
    if (dot < 0) {
      const int perp = r * r - dot * dot;
      if (perp < PR2) lit = 0;
      else if (perp < PR2 + 2 * PR * 12) lit = ((perp - PR2) * 256) / (2 * PR * 12);
    }
    mlit = lit;
    const int ag = (int)(t - mspawn);
    mfade = ag > 2000 ? 256 : (ag * 256) / 2000;
    mvis = 1;
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!built || !PC) {
    PFCanvas::present();
    return;
  }
  const uint32_t t = tms;
  const int spn = spin >> 8;
  const int cspn = cspin >> 8;
  // the sparks on the screen
  int kxs[NSP], kys[NSP], kas[NSP];
  int nk = 0;
  for (int e = 0; e < NSP; e++) {
    if (!kon[e]) continue;
    const int age = (int)(t - (uint32_t)kt[e]);
    if (age < 0 || age >= klife[e]) {
      kon[e] = 0;
      continue;
    }
    const int cl = cos16(klat[e] & 65535);
    const int sl = sin16(klat[e] & 65535);
    const int lon = klon[e];
    const int pu = (((PR * cl) >> 14) * cos16(lon)) >> 14;
    const int pv = (((PR * cl) >> 14) * sin16(lon)) >> 14;
    const int pn = (PR * sl) >> 14;
    const int z = (pv * cE + pn * sE) >> 14;
    if (z < 0) continue;
    const int xp = (pv * sE - pn * cE) >> 14;
    const int yp = pu;
    kxs[nk] = CXQ + ((xp * cR - yp * sR) >> 14);
    kys[nk] = CYQ + ((xp * sR + yp * cR) >> 14);
    const int f = age < 80 ? (age * 256) / 80 : ((klife[e] - age) * 256) / (klife[e] - 80);
    kas[nk] = (kamp[e] * f) >> 8;
    nk++;
  }
  const int mbox = (mrad * mel) >> 8;
  // the moon's light on the screen, the same for every LED of it
  const int lxs = (Lv * sE - Ln * cE) >> 14;
  const int lys = Lu;
  const int lzs = (Lv * cE + Ln * sE) >> 14;
  const int mlx = (lxs * cR - lys * sR) >> 14;
  const int mly = (lxs * sR + lys * cR) >> 14;
  const int far = buildRadial();
  // the rows anything can light: the planet with its sparks, the debris, the moon and the puffs
  int ylo = CYQ - PR - 64;
  int yhi = CYQ + PR + 64;
  if (far > 0) {
    if (CYQ - far < ylo) ylo = CYQ - far;
    if (CYQ + far > yhi) yhi = CYQ + far;
  }
  if (mvis) {
    if (msy - mbox - 24 < ylo) ylo = msy - mbox - 24;
    if (msy + mbox + 24 > yhi) yhi = msy + mbox + 24;
  }
  for (int k = 0; k < npf; k++) {
    if (pfy[k] - 160 < ylo) ylo = pfy[k] - 160;
    if (pfy[k] + 160 > yhi) yhi = pfy[k] + 160;
  }
  // the debris on the screen is an ellipse; along a row it spans pc +- hw (sixteenths of an LED), found
  // with a wider reach so the rounding of xp and v can never put a lit LED outside it
  const int fr2 = far > RMAX ? RMAX * RMAX : far * far;
  const float ec = (float)cR / 16384.0f;
  const float es = (float)sR / 16384.0f;
  const float ek = (float)invSE / 4096.0f;
  const float eA = es * es + ek * ek * ec * ec;
  const float en = (ec * ec + es * es) * (ec * ec + es * es) * ek * ek;
  const float eF = (float)far + 24.0f + 2.0f * ek;
  const float eP = (ec * es * (ek * ek - 1.0f)) / eA;
  for (int y = 0; y < H; y++) {
    if (y * 16 + 8 <= ylo || y * 16 + 8 >= yhi) continue;
    const int sy = y * 16 + 8 - CYQ;
    const bool mrow = mvis && (y * 16 + 8 - msy) * (y * 16 + 8 - msy) < (mbox + 24) * (mbox + 24);
    // the sparks and puffs that reach this row
    uint32_t kmask = 0u;
    for (int k = 0; k < nk; k++) {
      const int dy = y * 16 + 8 - kys[k];
      if (dy > -48 && dy < 48) kmask |= 1u << k;
    }
    uint32_t pmask = 0u;
    for (int k = 0; k < npf; k++) {
      const int dy = y * 16 + 8 - pfy[k];
      if (dy > -160 && dy < 160) pmask |= 1u << k;
    }
    // the columns anything can light on this row
    int lo = 1 << 20;
    int hi = -(1 << 20);
    if (far > 0) {
      const float d4 = eF * eF * eA - (float)(sy * sy) * en;
      if (d4 > 0.0f) {
        const int hw = isqrt(PFMath::ifloor(d4 / (eA * eA))) + 1;
        const int pc = PFMath::ifloor(-(float)sy * eP);
        lo = pc - hw;
        hi = pc + hw;
      }
    }
    if (sy * sy < PR2) {
      const int hd = isqrt(PR2 - sy * sy) + 1;
      if (-hd < lo) lo = -hd;
      if (hd > hi) hi = hd;
    }
    for (int k = 0; k < nk; k++) {
      if (!((kmask >> k) & 1u)) continue;
      if (kxs[k] - CXQ - 48 < lo) lo = kxs[k] - CXQ - 48;
      if (kxs[k] - CXQ + 48 > hi) hi = kxs[k] - CXQ + 48;
    }
    for (int k = 0; k < npf; k++) {
      if (!((pmask >> k) & 1u)) continue;
      if (pfx[k] - CXQ - 160 < lo) lo = pfx[k] - CXQ - 160;
      if (pfx[k] - CXQ + 160 > hi) hi = pfx[k] - CXQ + 160;
    }
    if (mrow) {
      if (msx - CXQ - mbox - 24 < lo) lo = msx - CXQ - mbox - 24;
      if (msx - CXQ + mbox + 24 > hi) hi = msx - CXQ + mbox + 24;
    }
    if (hi < lo) continue;
    int xa = ((lo + CXQ - 8) >> 4) - 1;
    int xb = ((hi + CXQ - 8) >> 4) + 2;
    if (xa < 0) xa = 0;
    if (xb > W) xb = W;
    for (int x = xa; x < xb; x++) {
      const int sx = x * 16 + 8 - CXQ;
      const int xp = (sx * cR + sy * sR) >> 14;
      const int yp = (sy * cR - sx * sR) >> 14;
      const int d2 = sx * sx + sy * sy;
      const bool inDisk = d2 < PR2;
      int r = 0;
      int g = 0;
      int bl = 0;
      int ringR = 0;
      int ringG = 0;
      int ringB = 0;
      int tv = 0;
      const int u = yp;
      const int v = (xp * invSE) >> 12;
      if (!(inDisk && v < 0) && v > -RMAX && v < RMAX) {
        const int rr2 = u * u + v * v;
        if (rr2 < fr2 && rr2 > PR2) {
          const int ri = SQ[rr2 >> 8] - PR;
          int bb = 0;
          int cr = 0;
          int cg = 0;
          int cb = 0;
          if (RRS[ri + 1] > RRS[ri]) {
            const int ti = tauAt(ri, atan2q(v >> 1, u >> 1) << 6);
            if (ti > 0) {
              int xx = (ti * kx) >> 10;
              if (xx > 1023) xx = 1023;
              bb = OMX[xx];
              const int qd = (gDU * 256) / ti;
              const int qi = 256 - qd;
              cr = (qi * icr + qd * dcr) >> 8;
              cg = (qi * icg + qd * dcg) >> 8;
              cb = (qi * icb + qd * dcb) >> 8;
              if (inDisk) {
                int xt = (ti * imu) >> 10;
                if (xt > 1023) xt = 1023;
                tv = 256 - EXT[xt];
              }
            }
          } else if (FTI[ri] > 0) {
            bb = FBB[ri];
            cr = FCR[ri];
            cg = FCG[ri];
            cb = FCB[ri];
            if (inDisk) tv = FTV[ri];
          }
          if (bb > 0) {
            // the planet's shadow
            const int dot = (u * Lu + v * Lv) >> 14;
            if (dot < 0) {
              const int perp = rr2 - dot * dot;
              if (perp < PR2) bb = 0;
              else if (perp < PR2 + 5760) bb = (bb * (((perp - PR2) * 256) / 5760)) >> 8;
            }
            ringR = (bb * cr) >> 8;
            ringG = (bb * cg) >> 8;
            ringB = (bb * cb) >> 8;
          }
        }
      }
      if (inDisk) {
        const int z = ZT[d2 >> 4];
        const int pu = yp;
        const int pv = (xp * sE + z * cE) >> 14;
        const int pn = (z * sE - xp * cE) >> 14;
        const int nl = (pu * Lu + pv * Lv + pn * Ln) >> 14;
        int pr = 0;
        int pg = 0;
        int pb = 0;
        const int lit = nl + 10;
        if (lit > 0) {
          // the shadow of the rings: follow the sunbeam from here to the ring plane
          int trn = 256;
          if (pn < 0) {
            const int qu = pu - ((pn * ku) >> 12);
            const int qv = pv - ((pn * kvr) >> 12);
            if (qu > -RMAX && qu < RMAX && qv > -RMAX && qv < RMAX) {
              const int q2 = qu * qu + qv * qv;
              if (q2 < RMAX * RMAX && q2 > PR2) {
                const int qi = SQ[q2 >> 8] - PR;
                const int ts = RRS[qi + 1] > RRS[qi] ? tauAt(qi, atan2q(qv >> 1, qu >> 1) << 6) : FTI[qi];
                if (ts > 0) {
                  int xs = (ts * imu0) >> 10;
                  if (xs > 1023) xs = 1023;
                  trn = EXT[xs];
                }
              }
            }
          }
          // the ground
          const int az = atan2q(pv, pu);
          const int lon = (az + (spn >> 6)) & 1023;
          int qa = (pn * 256) / PR;
          qa = qa < -256 ? -256 : qa > 256 ? 256 : qa;
          const int row = ASN[qa + 256];
          const int al = TEX[row * 128 + (lon >> 3)];
          int gr = GR[al];
          int gg = GG[al];
          int gb = GB[al];
          // the clouds, racing ahead of the ground
          const int cv = CLD[row * 128 + (((az + (cspn >> 6)) & 1023) >> 3)];
          if (cv > 0) {
            gr += ((240 - gr) * cv) >> 8;
            gg += ((242 - gg) * cv) >> 8;
            gb += ((246 - gb) * cv) >> 8;
          }
          int lv = (lit * 300) / (PR + 10);
          if (lv > 256) lv = 256;
          lv = (lv * trn) >> 8;
          pr = (gr * lv) >> 8;
          pg = (gg * lv) >> 8;
          pb = (gb * lv) >> 8;
          // thin air at the limb on the day side
          const int lim = 256 - (z * 256) / PR;
          const int hz = (((lim * lim) >> 8) * lv) >> 8;
          pr += (hz * 40) >> 8;
          pg += (hz * 90) >> 8;
          pb += (hz * 170) >> 8;
        }
        r = ((pr * (256 - tv)) >> 8) + ringR;
        g = ((pg * (256 - tv)) >> 8) + ringG;
        bl = ((pb * (256 - tv)) >> 8) + ringB;
      } else {
        r = ringR;
        g = ringG;
        bl = ringB;
      }
      // the sparks of ring rain
      for (int k = 0; kmask >> k; k++) {
        if (!((kmask >> k) & 1u)) continue;
        const int dx = x * 16 + 8 - kxs[k];
        if (dx <= -48 || dx >= 48) continue;
        const int dy = y * 16 + 8 - kys[k];
        if (dy <= -48 || dy >= 48) continue;
        const int qq = (dx * dx + dy * dy) >> 4;
        if (qq >= 160) continue;
        const int lv = (MG[qq] * kas[k]) >> 8;
        r += lv;
        g += (lv * 200) >> 8;
        bl += (lv * 120) >> 8;
      }
      // the dust puff of a fresh break
      for (int k = 0; pmask >> k; k++) {
        if (!((pmask >> k) & 1u)) continue;
        const int dx = x * 16 + 8 - pfx[k];
        if (dx <= -160 || dx >= 160) continue;
        const int dy = y * 16 + 8 - pfy[k];
        if (dy <= -160 || dy >= 160) continue;
        if (inDisk && pfd[k] < 0) continue;
        int qq = ((dx * dx + dy * dy) * pfi[k]) >> 16;
        qq = qq * 2;
        if (qq >= 1023) continue;
        const int lv = (EXT[qq] * pfa[k]) >> 8;
        r += lv;
        g += (lv * 196) >> 8;
        bl += (lv * 132) >> 8;
      }
      // the moon
      if (mrow) {
        const int dx = x * 16 + 8 - msx;
        const int dy = y * 16 + 8 - msy;
        const int al = (dx * mtx + dy * mty) >> 14;
        const int ac = (dy * mtx - dx * mty) >> 14;
        const int ae = (al * 256) / mel;
        const int q = ae * ae + ac * ac;
        const int m2 = mrad * mrad;
        if (q < m2 && !(inDisk && mdep < 0)) {
          const int mz = isqrt(m2 - q);
          int ml = (((dx * mlx + dy * mly + mz * lzs) >> 14) * 256) / mrad;
          if (ml < 0) ml = 0;
          if (ml > 256) ml = 256;
          ml = (((ml * mlit) >> 8) * mfade) >> 8;
          const int edge = m2 - q < 2 * mrad * 8 ? ((m2 - q) * 256) / (2 * mrad * 8) : 256;
          const int cov = (edge * mfade) >> 8;
          r = ((r * (256 - cov)) >> 8) + ((ml * 210) >> 8);
          g = ((g * (256 - cov)) >> 8) + ((ml * 224) >> 8);
          bl = ((bl * (256 - cov)) >> 8) + ((ml * 236) >> 8);
        }
      }
      if (r > 0 || g > 0 || bl > 0) PFCanvas::setPixel(x, y, (uint8_t)(r > 255 ? 255 : r), (uint8_t)(g > 255 ? 255 : g), (uint8_t)(bl > 255 ? 255 : bl));
    }
  }
  PFCanvas::present();
}
}  // namespace Ringbirth
