// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Dark Lane
// Author:  patternflow-lab
// Lineage: the Hubble pictures of HH 30 in Taurus, an edge-on disk as a dark lane between two reflection nebulae with a jet (Burrows and colleagues, 1996, from memory), and the changing lopsidedness of its nebulae read as a beam from the star (Stapelfeldt and colleagues, 1999, from memory); a flared disk whose lit surface stands at a height that grows as radius to the 5/4, Henyey-Greenstein forward scattering, reddening by the outer disk on the way out, and a light-travel delay, all sized by hand; original, pattern round 403
// Twin:    incoming/pattern-study/patterns/dark-lane.js (the JavaScript is the source of truth)
//
// The device's copy of Dark Lane, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integers. setup() builds the tables once: the sine and
// the arc sine, e to the minus x, the Henyey-Greenstein phase function by the
// cosine of the scattering angle, what gets past the lane by height over its
// edge in red and in blue, the tone curve, the three beam lobes, the rings'
// heights, radii, share of the star's light and blueness, a reciprocal for
// spreading a strip over its rows, the jet's cross-section and colours, and
// the star's glare. One PFMem block of 48 KB holds the red and the blue light
// each LED gathers (two uint16_t an LED) and what the star sent out over the
// last 6.4 s by direction (64 rows of 128, twice).
//
// The picture is not ray-traced LED by LED. Each lit face is thirty-four rings.
// For a ring, each column it crosses does the work once for the two faces and
// the near and the far side: the arc the column cuts, one phase-function read,
// the beam and the ray tables, the lane's transmission when the ring is not
// clear of it, and the strip between this ring and the one below spread over
// the rows it covers. Seen from low down the far side comes from every other
// ring. Then one pass over the box the rings were drawn in turns gathered
// light into colour with three tone-curve reads an LED and writes only LEDs
// that are lit; the jet and the star's glare are added in the columns they
// reach. The clock's work, every 50 ms: two brightness steps, and every other
// step two rows of 128 directions under twelve rays each.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace DarkLane {
const char* NAME = "Dark Lane";
const char* const KNOB_LABELS[4] = {"Tilt", "Flare", "Dust", "Accretion"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = FRAME_W;
constexpr int H = FRAME_H;
constexpr int NR = 34;   // rings each lit face is cut into
constexpr int RD = 480;  // the disk's radius in sixteenths of an LED, at zoom 1
constexpr int NL = 128;  // steps of 50 ms kept of the star's brightness
constexpr int NS = 12;   // rays that go round each face: six of shadow, six of light
constexpr int NT = 64;   // rows of 100 ms kept of what the star sends out, by direction
constexpr int NA = 128;  // directions a row is cut into
constexpr int NK = 20;   // knots kept in one jet
constexpr int KEND = 78 * 64;  // a knot this far out (Q6 LEDs) is dropped

// knobs, opening where the Lab opens them
float tiltK = 0.0f;
float flareK = 2.0f;
float dustK = 0.0f;
float accK = 0.06f;

// tables, built once
static int16_t SIN[1024];
static int32_t EX[1024];
static int16_t ASN[1025];
static int16_t PH[256];
static int16_t TTR[256];  // 256 where nothing is in the way
static int16_t TTB[256];
static uint8_t TM[2048];
static int16_t BM1[256];
static int16_t BM2[256];
static int16_t BM3[256];
static int16_t S12[NR];
static int16_t RA[NR];
static int16_t RQ[NR];
static int16_t BS[NR];
static int16_t WB[NR];
static int32_t RCL[256];
static int16_t XP[40];
static uint8_t JCR[256];
static uint8_t JCG[256];
static uint8_t JCB[256];
static uint8_t SG[800];
// how fast each ray goes round, in 1/16777216 of a turn a millisecond: from 9 to 33 seconds a turn
static const int16_t SPD[2 * NS] = {1525, 987, 621, 1130, 1790, 705, 1290, 799, 541, 880, 1410, 660, 1863, 1047, 733, 1349, 579, 1611, 927, 1213, 513, 1471, 841, 1699};
static bool tabled = false;

// frame-sized buffers, from PFMem: the red and the blue light each LED has gathered, side by side, and what the star sent out
static uint16_t* BRB = nullptr;
static uint8_t* TX = nullptr;

// state
static bool built = false;
static bool first = true;
static uint32_t tr = 0;
static uint32_t tms = 0;
static int seedv = 0;
static int k1s = 0, k2s = 0, k3s = 0, k4s = 0;
static int ep = 0;
static uint32_t nextEp = 0;
static int dT = 0, dS = 0, dX = 0, dY = 0, dZ = 0;
static int tdT = 0, tdS = 0, tdX = 0, tdY = 0, tdZ = 0;
static int phb = 0;
static int32_t sp[2 * NS];
static int16_t az[512];
static int lacc = 0;
static int16_t lh[2 * NL];
static int lhead = 0;
static int thead = 0;
static int32_t trow[NA];
static uint32_t bT = 0;
static int bAmp = 0;
static int bF = 0;
static uint32_t nextB = 0;
static int kn[2];
static int32_t kp[2 * NK];
static int32_t kv[2 * NK];
static int32_t kh[2 * NK];
static int32_t km[2 * NK];
static uint32_t nextK[2];
static int32_t jrow[H];
static int32_t sx[W];
static int32_t shx[W];
static int32_t zlc[W];
static int32_t yp[4 * W];

// the sine of an angle in 1/65536 of a turn, interpolated
static inline int sinA(int a) {
  const int i = (a >> 6) & 1023;
  const int f = a & 63;
  const int s0 = SIN[i];
  const int s1 = SIN[(i + 1) & 1023];
  return s0 + (((s1 - s0) * f) >> 6);
}
static inline int cosA(int a) {
  return sinA(a + 16384);
}

static inline uint32_t hashv(int x, int y, int s) {
  uint32_t h = ((uint32_t)x * 0x27d4eb2du) ^ ((uint32_t)y * 0x165667b1u) ^ ((uint32_t)s * 0x9e3779b1u);
  h = (h ^ (h >> 15)) * 0x85ebca6bu;
  h = (h ^ (h >> 13)) * 0xc2b2ae35u;
  return h ^ (h >> 16);
}

static int isqrt(int n) {
  if (n <= 0) return 0;
  int x = 1;
  while (x * x <= n) x <<= 1;
  int lo = x >> 1;
  int hi = x;
  while (hi - lo > 1) {
    const int m = (lo + hi) >> 1;
    if (m * m <= n) lo = m;
    else hi = m;
  }
  return lo;
}

// a 1-D value noise, 0 to 255, with lattice spacing sp
static int vn1(uint32_t x, uint32_t spc, int seed) {
  const uint32_t i = x / spc;
  const int f = (int)(((x - i * spc) * 256u) / spc);
  const int s = (((f * f) >> 8) * (768 - 2 * f)) >> 8;
  const int a = (int)(hashv((int)i, 5, seed) & 255u);
  const int b = (int)(hashv((int)(i + 1u), 5, seed) & 255u);
  return a + (((b - a) * s) >> 8);
}

static void ramp(uint8_t* orr, uint8_t* og, uint8_t* ob, const int* st, int n, const int* cr, const int* cg, const int* cb) {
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
  if (tabled) return;
  // sine in Q14, 1024 steps a turn, from Bhaskara's rational approximation in integers
  for (int i = 0; i < 512; i++) {
    const int v = i * (512 - i);
    const int q = (int)(((int64_t)v * 262144) / (1310720 - 4 * v));
    SIN[i] = (int16_t)q;
    SIN[i + 512] = (int16_t)(-q);
  }
  // e to the minus i/64 in Q16
  EX[0] = 65536;
  for (int i = 0; i < 1023; i++) EX[i + 1] = (int32_t)(((uint64_t)EX[i] * 64520u) / 65536u);
  // the arc sine of i/1024 in 1/65536 of a turn, found by walking the sine
  {
    int a = 0;
    for (int k = 0; k <= 1024; k++) {
      const int target = k * 16;
      while (a < 16384 && sinA(a + 1) <= target) a++;
      ASN[k] = (int16_t)a;
    }
  }
  // Henyey-Greenstein with g = 0.45 by the cosine of the scattering angle, Q8
  for (int i = 0; i < 256; i++) {
    const int den = 4925 - ((3686 * (i - 128)) >> 7);
    const int sq = isqrt(den * 4096);
    PH[i] = (int16_t)(3425000000u / (uint32_t)(den * sq));
  }
  // what gets out past the outer disk, by how far above the lane's edge the ray leaves it
  for (int j = 0; j < 256; j++) {
    int tq;
    if (j >= 96) {
      const int e = (j - 96) * 4;
      tq = EX[e > 1023 ? 1023 : e] >> 10;
    } else {
      tq = 4194304 / EX[(96 - j) * 4];
    }
    const int tb = (tq * 9) >> 2;
    TTR[j] = (int16_t)(EX[tq > 1023 ? 1023 : tq] >> 8);
    TTB[j] = (int16_t)(EX[tb > 1023 ? 1023 : tb] >> 8);
  }
  // the tone curve: 293 v / (v + 299), held at 255. It starts as steep as an exponential would and keeps a long
  // shoulder, so a face the beam is pointing at does not burn out to a flat white
  for (int i = 0; i < 2048; i++) {
    const int v = (293 * i) / (i + 299);
    TM[i] = (uint8_t)(v > 255 ? 255 : v);
  }
  // the beam round the star by angle off its axis: a broad lobe, a narrow one, and a ray's
  for (int i = 0; i < 256; i++) {
    const int c = (16384 + SIN[(i * 4 + 256) & 1023]) >> 7;
    const int c2 = (c * c) >> 8;
    const int c4 = (c2 * c2) >> 8;
    const int c8 = (c4 * c4) >> 8;
    const int c16 = (c8 * c8) >> 8;
    BM1[i] = (int16_t)((c2 * c) >> 8);
    BM2[i] = (int16_t)((c8 * c4) >> 8);
    BM3[i] = (int16_t)((((c16 * c8) >> 8) * ((c16 * c8) >> 8)) >> 8);
  }
  // the rings of the lit surface, evenly spaced in height
  for (int i = 0; i < NR; i++) {
    const int u12 = ((2 * i + 1) * 4096) / (2 * NR);
    const int s12 = ((u12 + ((u12 * u12) >> 13)) * 2) / 3;  // the top strips are twice as tall as the bottom ones
    const int q1 = isqrt(s12 * 4096);
    const int q2 = isqrt(q1 * 4096);
    S12[i] = (int16_t)s12;
    RA[i] = (int16_t)((q1 * q2) >> 12);
    RQ[i] = (int16_t)q1;
    int f = ((29818 * (4096 + u12)) >> 8) / (1200 + s12);
    if (s12 > 2662) {
      const int e = ((4096 - s12) * 256) / 1434;
      f = (f * (((e * e) >> 8) * (768 - 2 * e))) >> 16;
    }
    BS[i] = (int16_t)f;
    WB[i] = (int16_t)(60 + ((s12 * 700) >> 12));  // amber by the lane, white a quarter of the way up, blue above
  }
  RCL[0] = 0;
  for (int i = 1; i < 256; i++) RCL[i] = 65536 / i;
  // the jet across its width at its narrowest (1.7 LEDs at half height), and its colour by brightness
  for (int i = 0; i < 40; i++) {
    const int e = (i * i * 64) / 260;
    XP[i] = (int16_t)(EX[e > 1023 ? 1023 : e] >> 8);
  }
  {
    const int st[5] = {0, 40, 120, 200, 255};
    const int cr[5] = {0, 0, 8, 90, 215};
    const int cg[5] = {0, 58, 178, 240, 255};
    const int cb[5] = {0, 30, 96, 170, 225};
    ramp(JCR, JCG, JCB, st, 5, cr, cg, cb);
  }
  // the star's glare by squared distance
  for (int i = 0; i < 800; i++) SG[i] = (uint8_t)((255 * 14) / (14 + i));
  tabled = true;
}

void setup() {
  buildTables();
  if (!BRB) BRB = (uint16_t*)PFMem::alloc((size_t)W * H * 2 * sizeof(uint16_t) + (size_t)2 * NT * NA);
  if (!BRB) return;
  TX = (uint8_t*)(BRB + W * H * 2);
  seedv = (int)((esp_random() >> 7) & 0xffffu);
  tms = 40000u + (hashv(3, 1, seedv) & 8191u);
  first = true;
  tr = 0u;
  k1s = k2s = k3s = k4s = 0;
  ep = 0;
  nextEp = 0u;
  dT = dS = dX = dY = dZ = 0;
  tdT = tdS = tdX = tdY = tdZ = 0;
  phb = 0;
  for (int k = 0; k < 2 * NS; k++) sp[k] = 0;
  for (int i = 0; i < 512; i++) az[i] = 0;
  lacc = 0;
  for (int i = 0; i < 2 * NL; i++) lh[i] = 0;
  lhead = 0;
  thead = 0;
  for (int i = 0; i < 2 * NT * NA; i++) TX[i] = 0;
  bT = 0u;
  bAmp = 0;
  bF = 0;
  nextB = 0u;
  kn[0] = kn[1] = 0;
  for (int i = 0; i < 2 * NK; i++) kp[i] = kv[i] = kh[i] = km[i] = 0;
  nextK[0] = nextK[1] = 0u;
  built = true;
}

static void pickEpoch() {
  const uint32_t h = hashv(ep, 77, seedv);
  // every target is kept sixteen times finer than it is used, so the slow approach does not stall
  tdT = ((int)(h & 255u) - 128) * 90;
  tdS = ((int)((h >> 8) & 255u) - 128) * 90;
  const uint32_t h2 = hashv(ep, 78, seedv);
  tdX = ((int)(h2 & 255u) - 128) * 6;
  tdY = ((int)((h2 >> 8) & 255u) - 128) * 5;
  tdZ = ((int)((h2 >> 16) & 255u) - 128) * 2;
}

static void launch(int s, uint32_t t, int hot) {
  const int n = kn[s];
  if (n >= NK) return;
  const int o = s * NK + n;
  const int ac = 256 + (k4s >> 4);
  const int nz = vn1(t + (uint32_t)(s * 7777), 1400u, seedv + 31 + s) - 128;
  const int jt = (int)(hashv((int)t, 11 + s, seedv) & 255u) - 128;
  const int vr = 40 + ((ac * 90) >> 9);
  int v = 1440 + ((1440 * (((nz * vr) >> 7) + ((jt * vr) >> 9))) >> 8);
  if (hot) v += 500;
  kp[o] = 0;
  kv[o] = v;
  // a starved star throws nothing you can see; a feeding one throws its knots hot
  int hk = (ac * 900) >> 8;
  if (hk > 1023) hk = 1023;
  kh[o] = hot ? hk : 40 + ((ac * 380) >> 9);
  km[o] = hot ? 3 : 1;
  kn[s] = n + 1;
}

// the clock's own things: the view's wander, the star's light and the jets
static void advance(int ms) {
  tms += (uint32_t)ms;
  const uint32_t t = tms;
  const int ac = 256 + (k4s >> 4);
  if ((int32_t)(t - nextEp) >= 0) {
    ep++;
    pickEpoch();
    nextEp = t + 7000u + (hashv(ep, 79, seedv) % 7000u);
  }
  dT += ((tdT - dT) * ms) / 3500;
  dS += ((tdS - dS) * ms) / 3500;
  dX += ((tdX - dX) * ms) / 3500;
  dY += ((tdY - dY) * ms) / 3500;
  dZ += ((tdZ - dZ) * ms) / 3500;
  // the beam turns once in about eight seconds, faster and slower
  const int wob = vn1(t, 5200u, seedv + 3) - 128;
  phb = (phb + ms * (2100 + ((2100 * wob) >> 8))) & 0xffffff;
  for (int k = 0; k < 2 * NS; k++) {
    const int wk = vn1(t, (uint32_t)(4100 + k * 700), seedv + 50 + k) - 128;
    sp[k] = (sp[k] + ms * (SPD[k] + ((SPD[k] * wk) >> 9))) & 0xffffff;
  }
  // bursts
  if ((int32_t)(t - nextB) >= 0) {
    const uint32_t h = hashv((int)t, 21, seedv);
    bT = t;
    bAmp = ((90 + (int)(h & 255u)) * ac) >> 8;
    bF = 1 + (int)((h >> 20) % 3u);
    nextB = t + 2200u + (uint32_t)(((int)((h >> 8) % 6000u) * (768 - ac)) >> 9);
    launch(0, t, 1);
    launch(1, t, 1);
  }
  // the brightness of the star's two hot spots, a step every 50 ms
  lacc += ms;
  while (lacc >= 50) {
    lacc -= 50;
    int add = 0;
    const int ba = (int32_t)(t - bT);
    if (ba >= 0 && ba < 6000) {
      int env;
      if (ba < 150) {
        env = (ba * 256) / 150;
      } else {
        const int e = ((ba - 150) * 64) / 700;
        env = EX[e > 1023 ? 1023 : e] >> 8;
      }
      add = (bAmp * env) >> 8;
    }
    lhead = (lhead + 1) & (NL - 1);
    for (int f = 0; f < 2; f++) {
      const int fl = vn1(t, 900u, seedv + 5 + f) - 128;
      int L = 256 + ((fl * (50 + (ac >> 2))) >> 7);
      if ((bF >> f) & 1) L += add;
      lh[f * NL + lhead] = (int16_t)(L < 60 ? 60 : L > 1023 ? 1023 : L);
    }
    // every other step, what each pole sends out by direction
    if ((lhead & 1) == 0) {
      thead = (thead + 1) & (NT - 1);
      int gk = (ac * 294) >> 8;
      if (gk > 420) gk = 420;
      for (int f = 0; f < 2; f++) {
        for (int a = 0; a < NA; a++) trow[a] = 128;
        for (int k = 0; k < NS; k++) {
          const int kk = f * NS + k;
          int g = vn1(t, (uint32_t)(3000 + (kk % 6) * 500), seedv + 60 + kk) - 60;
          if (g <= 0) continue;
          g = (g * gk) >> 7;
          const int spk = sp[kk] >> 16;
          if (k & 1) {
            if (g > 255) g = 255;
            for (int a = 0; a < NA; a++) trow[a] = (trow[a] * (256 + ((g * BM3[(2 * a - spk) & 255]) >> 8))) >> 8;
          } else {
            if (g > 150) g = 150;
            for (int a = 0; a < NA; a++) trow[a] = (trow[a] * (256 - ((g * BM3[(2 * a - spk) & 255]) >> 8))) >> 8;
          }
        }
        uint8_t* out = TX + (f * NT + thead) * NA;
        for (int a = 0; a < NA; a++) out[a] = (uint8_t)(trow[a] > 255 ? 255 : trow[a]);
      }
    }
  }
  // the jets: knots fly and cool, and a faster one sticks to the slower one it catches
  for (int s = 0; s < 2; s++) {
    const int o = s * NK;
    int n = kn[s];
    for (int j = 0; j < n; j++) {
      kp[o + j] += (kv[o + j] * ms) >> 10;
      kh[o + j] -= (kh[o + j] * ms) / 2600;
    }
    for (int j = 1; j < n; j++) {
      if (kp[o + j] + 48 >= kp[o + j - 1]) {
        const int m1 = km[o + j - 1];
        const int m2 = km[o + j];
        const int dv = kv[o + j] - kv[o + j - 1];
        const int m = m1 + m2;
        kv[o + j - 1] = (kv[o + j - 1] * m1 + kv[o + j] * m2) / m;
        const int hh = (kh[o + j - 1] > kh[o + j] ? kh[o + j - 1] : kh[o + j]) + ((((dv * dv) >> 9) * (ac > 384 ? 512 : ac + 128)) >> 9) + (ac >> 2);
        kh[o + j - 1] = hh > 1023 ? 1023 : hh;
        km[o + j - 1] = m > 12 ? 12 : m;
        for (int q = j; q + 1 < n; q++) {
          kp[o + q] = kp[o + q + 1];
          kv[o + q] = kv[o + q + 1];
          kh[o + q] = kh[o + q + 1];
          km[o + q] = km[o + q + 1];
        }
        n--;
        j--;
      }
    }
    while (n > 0 && kp[o] > KEND) {
      for (int q = 0; q + 1 < n; q++) {
        kp[o + q] = kp[o + q + 1];
        kv[o + q] = kv[o + q + 1];
        kh[o + q] = kh[o + q + 1];
        km[o + q] = km[o + q + 1];
      }
      n--;
    }
    kn[s] = n;
    if ((int32_t)(t - nextK[s]) >= 0) {
      launch(s, t, 0);
      const uint32_t h = hashv((int)t, 41 + s, seedv);
      nextK[s] = t + 500u + (uint32_t)(((int)(h % 1400u) * (640 - ac)) >> 9);
    }
  }
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &tiltK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &flareK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &dustK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &accK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!built || !BRB) return;
  const uint32_t us = (uint32_t)(dt * 1000000.0f + 0.5f);
  tr += us;
  uint32_t msu = tr / 1000u;
  if (msu > 250u) msu = 250u;
  tr -= (tr / 1000u) * 1000u;
  const int ms = (int)msu;
  const int t1 = PFMath::ifloor(tiltK * 4096.0f);
  const int t2 = PFMath::ifloor(flareK * 1024.0f);
  const int t3 = PFMath::ifloor(dustK * 4096.0f);
  const int t4 = PFMath::ifloor(accK * 4096.0f);
  if (first) {
    first = false;
    k1s = t1;
    k2s = t2;
    k3s = t3;
    k4s = t4;
    const uint32_t t = tms;
    nextEp = t + 9000u;
    pickEpoch();
    dT = tdT;
    dS = tdS;
    dX = tdX;
    dY = tdY;
    dZ = tdZ;
    phb = (int)(hashv(1, 2, seedv) & 0xffffu) << 8;
    for (int k = 0; k < 2 * NS; k++) sp[k] = (int)(hashv(k, 4, seedv) & 0xffffu) << 8;
    nextB = t + 1500u;
    nextK[0] = t;
    nextK[1] = t + 130u;
    for (int i = 0; i < 2 * NL; i++) lh[i] = 256;
    // eight seconds run ahead, so the jets are full and the light is on the walls
    const uint32_t keepEp = nextEp;
    nextEp = t + 100000u;
    for (int i = 0; i < 160; i++) advance(50);
    nextEp = keepEp + 8000u;
  } else {
    k1s += ((t1 - k1s) * ms) / 300;
    k2s += ((t2 - k2s) * ms) / 300;
    k3s += ((t3 - k3s) * ms) / 300;
    k4s += ((t4 - k4s) * ms) / 300;
    advance(ms);
  }
}

// The LEDs of one row that only the nebula lights: gathered light to colour, a dark LED left as the frame came.
static inline void nebulaRow(int y, int xa, int xb) {
  const uint16_t* p = BRB + (y * W + xa) * 2;
  for (int x = xa; x <= xb; x++, p += 2) {
    const int vr = p[0];
    const int vb = p[1];
    if ((vr | vb) == 0) continue;
    const int vg = (vr * 150 + vb * 106) >> 8;
    PFCanvas::setPixel(x, y, TM[vr > 2047 ? 2047 : vr], TM[vg > 2047 ? 2047 : vg], TM[vb > 2047 ? 2047 : vb]);
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!built || !BRB || first) {
    PFCanvas::present();
    return;
  }
  for (int i = 0; i < W * H * 2; i++) BRB[i] = 0;
  const uint32_t t = tms;
  const int ac = 256 + (k4s >> 4);
  // the view
  int dl = (k1s * 4733) >> 12;
  dl += dT >> 4;
  const int sd = sinA(dl);
  const int cd = cosA(dl);
  const int td = (sd * 4096) / cd;
  const int zm = 256 + (dZ >> 4);
  const int cx16 = 512 + (dX >> 4);
  const int cy16 = 1024 + (dY >> 4);
  const int slope = dS >> 4;
  const int R = (RD * zm) >> 8;
  const int fl = k2s < 2048 ? 115 + ((k2s * 320) >> 11) : 435 + (((k2s - 2048) * 141) >> 11);
  const int HR = (R * fl) >> 8;
  const int mix = k2s >> 4;
  const int zl = 76 + ((k3s * 64) >> 12);
  const int wbk = 256 - ((k3s * 150) >> 12);  // more dust, less blue gets out: blue walls at -1, amber ones at 1
  const int ZL = ((HR < R ? HR : R) * zl) >> 8;
  const int soft = 6 + ((ZL * (40 - (k3s >> 8))) >> 8);
  const int sinv = 4096 / soft;
  const int amb = ac < 256 ? 300 - ((ac * 190) >> 8) : 110 - (((ac - 256) * 50) >> 8);
  const int g1 = ac < 256 ? (ac * 40) >> 8 : 40 + (((ac - 256) * 200) >> 8);
  const int g2 = ac < 256 ? 0 : ((ac - 256) * 900) >> 8;
  for (int sg = 0; sg < 2; sg++) {
    const int pbi = ((phb >> 16) + sg * 128) & 255;
    for (int a = 0; a < 256; a++) {
      const int bi = (a - pbi) & 255;
      az[sg * 256 + a] = (int16_t)(amb + ((g1 * BM1[bi] + g2 * BM2[bi]) >> 8));
    }
  }
  const int R2 = R * R;
  const int lk = 80 - ((k3s * 48) >> 12);
  for (int x = 0; x < W; x++) {
    const int X = x * 16 + 8 - cx16;
    sx[x] = isqrt(R2 - X * X);
    shx[x] = (X * slope) >> 12;
    // the lane is a lens: the sight line crosses less of the outer disk the farther it is from the axis, and more dust keeps it dark farther out
    int zc = ZL - ((ZL * ((X * X) >> 6) * lk) >> 16);
    if (zc < (ZL >> 2)) zc = ZL >> 2;
    zlc[x] = zc;
  }
  // the far face is seen through the dust that hangs round the disk
  const int fext = ((sd < 0 ? -sd : sd) * 100) >> 14;
  const int fextb = (fext * 9) >> 2;
  const int mulR = EX[fext > 1023 ? 1023 : fext] >> 8;
  const int mulB = EX[fextb > 1023 ? 1023 : fextb] >> 8;
  const int farFace = sd < 0 ? 0 : 1;
  const int wbFar = (mulB * 256) / (mulR > 0 ? mulR : 1);
  const int drift = (int)(t / 45u);
  const int reach = (2 * R * (td < 0 ? -td : td)) >> 12;
  const int smax = (R * (slope < 0 ? -slope : slope)) >> 12;
  bool pvalid = false;  // the ring before this one: was it drawn, and over which columns
  int ppxa = 0;
  int ppxb = -1;
  // seen from low down the far side is drawn from every other ring, in strips two rings tall; from high up, where it faces you, from every ring
  const bool farAll = (sd < 0 ? -sd : sd) > 3800;
  bool fvalid = false;  // the same for the last ring whose far side was drawn
  int fpxa = 0;
  int fpxb = -1;
  // the box the rings are drawn in: nothing outside it is lit but the jet, so nothing outside it is looked at
  int bx0 = W;
  int bx1 = -1;
  int by0 = H;
  int by1 = -1;
  for (int i = 0; i < NR; i++) {
    const int hh = (S12[i] * HR) >> 12;
    if (hh + reach + 2 * soft < (ZL >> 2)) {
      pvalid = false;  // the whole ring is behind the lane
      fvalid = false;
      continue;
    }
    int r = (R * (RA[i] + (((RQ[i] - RA[i]) * mix) >> 8))) >> 12;
    if (r < 12) r = 12;
    const int bq = (r * sd) >> 14;
    const int YcU = (hh * cd) >> 14;
    const int YcD = (-hh * cd) >> 14;
    const int mrg = (bq < 0 ? -bq : bq) + smax + 32;
    if (cy16 - YcU + mrg < 0 && cy16 - YcD - mrg >= H * 16) {
      pvalid = false;  // both faces of the ring are off the panel
      fvalid = false;
      continue;
    }
    const int rho = isqrt(r * r + hh * hh);
    const int rcp = 67108864 / r;
    const int acap = (rcp * 31) >> 12;  // a column at the ring's edge gets no more than three times the middle's
    const int Ai = ((r * cd) >> 6) / rho;
    const int Ci = ((hh * sd) >> 6) / rho;
    int lagi = (rho * 24) >> 8;
    if (lagi > NL - 2) lagi = NL - 2;
    const int li = (lhead - lagi) & (NL - 1);
    const int ti = ((thead - (lagi >> 1)) & (NT - 1)) * NA;
    // ripples in the surface climb outward, each face its own: a ring is brighter or darker by up to four tenths
    int bandF[2];
    bandF[0] = 256 + (((vn1((uint32_t)((i * 64 - drift) & 0xffffff), 360u, seedv + 9) - 128) * 110) >> 7);
    if (bandF[0] < 120) bandF[0] = 120;
    bandF[1] = 256 + (((vn1((uint32_t)((i * 64 - drift + 7000) & 0xffffff), 360u, seedv + 10) - 128) * 110) >> 7);
    if (bandF[1] < 120) bandF[1] = 120;
    const int fr0 = (BS[i] * r) >> 5;
    const int wb0 = (WB[i] * wbk) >> 8;
    const int lag = (rho * 450) >> 4;
    // is the whole ring clear of the lane's edge, so nothing of it is dimmed?
    const bool clear = (((hh - reach - 2 - ZL) * sinv) >> 8) >= 159;
    const int nside = farAll || (i & 1) == 0 ? 2 : 1;
    int frlF[2];
    int wbF[2];
    for (int sg = 0; sg < 2; sg++) {
      int frl = (((fr0 * bandF[sg]) >> 8) * lh[sg * NL + li]) >> 8;
      int wb = wb0;
      if (sg == farFace) {
        frl = (frl * mulR) >> 8;
        wb = (wb * wbFar) >> 8;
      }
      frlF[sg] = frl;
      wbF[sg] = wb;
    }
    int pxa = (cx16 - r) >> 4;
    int pxb = (cx16 + r - 1) >> 4;
    if (pxa < 0) pxa = 0;
    if (pxb > W - 1) pxb = W - 1;
    if (pxa < bx0) bx0 = pxa;
    if (pxb > bx1) bx1 = pxb;
    if (((cy16 - YcU - mrg) >> 4) < by0) by0 = (cy16 - YcU - mrg) >> 4;
    if (((cy16 - YcD + mrg) >> 4) > by1) by1 = (cy16 - YcD + mrg) >> 4;
    int XL = pxa * 16 - cx16;
    if (XL < -r) XL = -r;
    int aL = XL < 0 ? -ASN[(-XL * rcp) >> 16] : ASN[(XL * rcp) >> 16];
    for (int px = pxa; px <= pxb; px++) {
      int XR = px * 16 + 16 - cx16;
      if (XR > r) XR = r;
      const int aR = XR < 0 ? -ASN[(-XR * rcp) >> 16] : ASN[(XR * rcp) >> 16];
      int arc = aR - aL;
      const int pm = (aL + aR) >> 1;
      aL = aR;
      if (arc <= 0) continue;
      if (arc > acap) arc = acap;
      const int q = SIN[((pm + 16384) >> 6) & 1023];  // the cosine, Q14
      const int dq = (r * q) >> 14;
      const int bqq = (bq * q) >> 14;
      const int aq = (Ai * q) >> 14;
      const bool hadN = pvalid && px >= ppxa && px <= ppxb;
      const bool hadF = fvalid && px >= fpxa && px <= fpxb;
      const int sxv = sx[px];
      const int shv = shx[px];
      int32_t* ypc = yp + px * 4;
      uint16_t* col = BRB + px * 2;
      for (int sg = 0; sg < 2; sg++) {
        const int sgn = sg == 0 ? 1 : -1;
        const int Yc = sg == 0 ? YcU : YcD;
        const int wb = wbF[sg];
        int e0 = (frlF[sg] * arc) >> 12;
        if (e0 > 2047) e0 = 2047;
        const int16_t* azf = az + sg * 256;
        const uint8_t* txf = TX + sg * NT * NA + ti;
        const int yb0 = cy16 - Yc - shv;
        for (int side = 0; side < nside; side++) {
          // where this piece of the ring is on the panel, and where the ring below it was in this column
          const int y1 = side == 0 ? yb0 + bqq : yb0 - bqq;
          // a column the ring below did not reach is the surface's edge: the strip runs to where the two sides meet
          const int y0 = (side == 0 ? hadN : hadF) ? ypc[sg * 2 + side] : (side == 0 ? pvalid : fvalid) ? yb0 : y1;
          ypc[sg * 2 + side] = y1;
          int tR = 256;
          int tB = 256;
          if (!clear) {
            const int u = hh + sgn * (((sxv - (side == 0 ? dq : -dq)) * td) >> 12);
            int j = (((u - zlc[px]) * sinv) >> 8) + 96;
            if (j < 68) continue;
            if (j > 255) j = 255;
            tR = TTR[j];
            if (tR == 0) continue;
            tB = TTB[j];
          }
          int ci = ((side == 0 ? aq : -aq) + sgn * Ci + 256) >> 1;
          ci = ci < 0 ? 0 : ci > 255 ? 255 : ci;
          const int ph = side == 0 ? pm : 32768 - pm;
          const int bm = (azf[((ph + lag) >> 8) & 255] * txf[(ph >> 9) & 127]) >> 7;
          int e = (((e0 * PH[ci]) >> 8) * bm) >> 8;
          if (side == 1 && !farAll) e += e;
          if (e > 1023) e = 1023;
          const int eR = clear ? e : (e * tR) >> 8;
          int eB = clear ? (e * wb) >> 8 : (((e * tB) >> 8) * wb) >> 8;
          if (eB > 2047) eB = 2047;
          const int ya = y0 < y1 ? y0 : y1;
          const int yb = y0 < y1 ? y1 : y0;
          const int len = yb - ya;
          if (len > 255) continue;
          // the strip of surface between the two rings, spread evenly over the rows it covers
          const int ra = ya >> 4;
          const int rb = len == 0 ? ra : (yb - 1) >> 4;
          if (ra == rb) {
            if (ra >= 0 && ra < H) {
              uint16_t* o = col + ra * W * 2;
              o[0] = (uint16_t)(o[0] + eR);
              o[1] = (uint16_t)(o[1] + eB);
            }
          } else {
            const int rc = RCL[len];
            for (int row = ra; row <= rb; row++) {
              if (row < 0 || row >= H) continue;
              const int w = (row == ra ? 16 - (ya & 15) : row == rb ? yb - (rb << 4) : 16) * rc;
              uint16_t* o = col + row * W * 2;
              o[0] = (uint16_t)(o[0] + ((eR * w) >> 16));
              o[1] = (uint16_t)(o[1] + ((eB * w) >> 16));
            }
          }
        }
      }
    }
    pvalid = true;
    ppxa = pxa;
    ppxb = pxb;
    if (nside == 2) {
      fvalid = true;
      fpxa = pxa;
      fpxb = pxb;
    }
  }
  // the jets, a brightness for each row
  for (int y = 0; y < H; y++) jrow[y] = 0;
  for (int s = 0; s < 2; s++) {
    const int o = s * NK;
    const int n = kn[s];
    for (int j = 0; j < n; j++) {
      const int off = ((((kp[o + j] >> 2) * cd) >> 14) * zm) >> 8;
      const int yc = s == 0 ? cy16 - off : cy16 + off;
      int hgt = kh[o + j] + km[o + j] * 14;
      hgt = hgt > 96 ? ((hgt - 96) * 290) >> 8 : 0;  // a cooling knot goes out, it does not linger as a smudge
      const int len = 56 + km[o + j] * 8;
      const int r0 = (yc - len) >> 4;
      const int r1 = (yc + len) >> 4;
      for (int y = r0; y <= r1; y++) {
        if (y < 0 || y >= H) continue;
        int w = y * 16 + 8 - yc;
        if (w < 0) w = -w;
        w = len - w;
        if (w > 0) jrow[y] += (hgt * w) / len;
      }
    }
  }
  const int starU = (R * (td < 0 ? -td : td)) >> 12;
  int sj = (((starU - ZL) * sinv) >> 8) + 96;
  sj = sj < 0 ? 0 : sj > 255 ? 255 : sj;
  const int L0 = lh[lhead];
  const int starR = (TTR[sj] * L0) >> 8;
  const int starB = (TTB[sj] * L0) >> 8;
  const uint32_t wph = t * 13u;
  // the columns the star's glare can reach
  int gx0 = (cx16 - 118) >> 4;
  int gx1 = (cx16 + 118) >> 4;
  if (gx0 < 0) gx0 = 0;
  if (gx1 > W - 1) gx1 = W - 1;
  // the frame comes cleared, so a dark LED is not written: each row is read over the box, the jet and the glare only
  for (int y = 0; y < H; y++) {
    // this row of the jet: where its axis is, how much the lane lets through, how bright
    const int yrel = cy16 - (y * 16 + 8);
    const int zax = (yrel * 16384) / cd;
    const int rt = (R * td) >> 12;
    const int uj = (yrel < 0 ? -zax : zax) + (yrel < 0 ? -rt : rt);
    int jj = (((uj - ZL) * sinv) >> 8) + 96;
    jj = jj < 0 ? 0 : jj > 255 ? 255 : jj;
    const int ady = yrel < 0 ? -yrel : yrel;
    int base = ady < 300 + ac ? ((300 + ac - ady) * (200 + ac)) >> 9 : 0;  // the thread: 19 LEDs long and faint when the star starves, 51 and bright when it feeds
    if (yrel < 0) base = (base * 160) >> 8;
    int jv = jrow[y];
    if (yrel < 0) jv = (jv * 176) >> 8;
    // the jet opens as it goes, and a knot is wider than the thread between knots
    int wf = 256 + (ady > 1280 ? 200 : (ady * 40) >> 8) + (jv > 600 ? 160 : (jv * 68) >> 8);
    if (wf > 560) wf = 560;
    const int winv = 65536 / wf;
    const int hw = (40 * wf) >> 8;
    jv = ((jv + base) * TTR[jj]) >> 8;
    const int jx16 = cx16 - ((yrel * slope) >> 12) + ((((ady * 6) >> 8) * sinA((int)((wph - (uint32_t)(ady * 40)) & 65535u))) >> 14);
    const int jl = (jx16 - hw) >> 4;
    const int jr = (jx16 + hw) >> 4;
    const int sdy = y * 16 + 8 - cy16;
    const bool starRow = starR > 4 && sdy > -110 && sdy < 110;
    const int ro = y * W;
    int x0 = W;
    int x1 = -1;
    if (y >= by0 && y <= by1) {
      x0 = bx0;
      x1 = bx1;
    }
    // the columns of this row the jet or the glare can touch; the rest is the nebula alone
    int s0 = W;
    int s1 = -1;
    if (jv > 0) {
      s0 = jl < 0 ? 0 : jl;
      s1 = jr > W - 1 ? W - 1 : jr;
    }
    if (starRow) {
      if (gx0 < s0) s0 = gx0;
      if (gx1 > s1) s1 = gx1;
    }
    if (s0 > s1) {
      nebulaRow(y, x0, x1);
      continue;
    }
    nebulaRow(y, x0, s0 - 1 < x1 ? s0 - 1 : x1);
    nebulaRow(y, s1 + 1 > x0 ? s1 + 1 : x0, x1);
    for (int x = s0; x <= s1; x++) {
      const int vr = BRB[(ro + x) * 2];
      const int vb = BRB[(ro + x) * 2 + 1];
      int r = 0;
      int g = 0;
      int b = 0;
      if ((vr | vb) != 0) {
        const int vg = (vr * 150 + vb * 106) >> 8;
        r = TM[vr > 2047 ? 2047 : vr];
        g = TM[vg > 2047 ? 2047 : vg];
        b = TM[vb > 2047 ? 2047 : vb];
      }
      if (jv > 0 && x >= jl && x <= jr) {
        int dx = x * 16 + 8 - jx16;
        if (dx < 0) dx = -dx;
        const int ix = (dx * winv) >> 8;
        if (ix < 40) {
          int v = (jv * XP[ix]) >> 10;
          if (v > 255) v = 255;
          if (v >= 14) {
            r += JCR[v];
            g += JCG[v];
            b += JCB[v];
          }
        }
      }
      if (starRow) {
        const int dx = x * 16 + 8 - cx16;
        if (dx > -110 && dx < 110) {
          const int q = (dx * dx + sdy * sdy) >> 4;
          if (q < 800) {
            const int gl = SG[q];
            r += (gl * starR) >> 8;
            g += (gl * (starR * 3 + starB)) >> 10;
            b += (gl * starB) >> 8;
          }
        }
      }
      if ((r | g | b) != 0) PFCanvas::setPixel(x, y, (uint8_t)(r > 255 ? 255 : r), (uint8_t)(g > 255 ? 255 : g), (uint8_t)(b > 255 ? 255 : b));
    }
  }
  PFCanvas::present();
}
}  // namespace DarkLane
