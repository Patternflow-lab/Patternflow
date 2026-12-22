// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Frozen Star
// Author:  patternflow-lab
// Lineage: original, pattern round 464; the frozen star (J. Robert Oppenheimer and Hartland Snyder, 1939; William Ames and Kip Thorne, 1968), Kerr geodesics and the horizon's surface gravity (Roy Kerr, 1963; James Bardeen, William Press and Saul Teukolsky, 1972), the inner shadow (Andrew Chael, Michael Johnson and Alexandru Lupsasca, 2021), photon ring echoes (Shahar Hadar, Michael Johnson, Alexandru Lupsasca and George Wong, 2021) and Andrei Beloborodov's approximation of light bending (2002), all from memory
// Twin:    incoming/pattern-study/patterns/frozen-star.js (the JavaScript is the source of truth)
//
// The device's copy of Frozen Star, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integers, so this copy and the JavaScript draw the same
// LEDs. The Kerr equations are worked only into tables: 24 of them, one for
// each share of angular momentum and sense of turning, at 105 distances from
// the horizon, each entry a dozen multiplies and five integer square roots.
// All 24 are built in the first update; when Spin moves, one table is rebuilt
// a step, so a turn of the knob spreads the work over 24 steps. A step moves
// each falling grain with two table reads and two interpolations, and every
// fourth step each grain within 12 M adds its light to one angle of a slot of
// the echo's history, which two running sums of nine angles then spread along
// the ring. A frame puts each grain on the panel with three more table reads,
// two sine reads and nine adds into a light plane and a light-times-warmth
// plane; then the LEDs within 22 of the middle that lie on the photon ring
// read two slots of the history, and each lit LED divides the two planes for
// its warmth and goes through the tone table, the warmth ramp and the least
// step that warmth needs to show. Up to 4,096 grains are kept; 2,400 to 3,800
// are falling at the opening, and with every knob at its top the pool runs
// full and the end of a stream is not let go. The grains (52 KB), the tables
// (60 KB), the history (64 KB), the LEDs round the ring (8 KB) and the two
// planes (64 KB) are allocated once in setup(), which also builds the sine,
// tone and ramp tables.
// No libm call runs, and nothing is allocated after setup().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace FrozenStar {
const char* NAME = "Frozen Star";
const char* const KNOB_LABELS[4] = {"Spin", "Swirl", "Stream", "Rain"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = FRAME_W;
constexpr int H = FRAME_H;
constexpr int NPIX = W * H;
constexpr int32_t CX8 = 8064;      // the hole, at LED 31.5, 63.5, in 256ths of an LED
constexpr int32_t CY8 = 16256;
constexpr int64_t SC = 896;        // LEDs to the gravitational radius M, 3.5, as Q8
constexpr int64_t Q = 16384;       // the Kerr tables work in Q14 of M
constexpr int32_t TICK = 16667;    // microseconds a step; a step is 1/12 M of the far observer's time
constexpr int32_t PRE = 1800;      // steps run before the first frame, 30 s
constexpr int NP = 4096;           // grains
constexpr int NF = 12;             // shares of the largest angular momentum that is still caught
constexpr int NT = 2 * NF;         // tables: each share, turning with the hole and against it
constexpr int NS = 105;            // log2(r - r+) from -8 to +5 in eighths
constexpr int32_t S0 = -8 * 65536;
constexpr int32_t SEND = -393216;  // a grain is gone at 2^(-6) M from the horizon
constexpr int32_t SLOT = 4;        // steps to a slot of the echo's history
constexpr int32_t VFAR = 819200;   // s - S0 at 2^4.5 M from the horizon: off the panel at any spin
constexpr int32_t VECHO = 753664;  // and at 2^3.5 M, beyond 12 M: nothing for the echo
constexpr int NA = 128;            // the echo ring's angles
constexpr int NH = 64;             // slots of history
constexpr int32_t RING_R = 22;     // LEDs round the middle that may lie on the photon ring
constexpr int NRLMAX = 1600;

float spinK = 0.0f, swirlK = 2.0f, streamK = 0.0f, rainK = 0.06f;  // where the Lab opens them

static int16_t SIN[4096];
static int32_t P2[8];
static int32_t D20[NS];
static int32_t FR[NF];
static uint8_t TONE[4096];
static uint8_t RR[256], RG[256], RB[256];
static uint8_t FL[256];
static int32_t KW[64 * 9];
static int32_t built[NT];
static int32_t RB2[NA];  // one slot of the echo while it is spread

// grains: log2(r - r+) in Q16, angle in 2^32 of a turn, table, light (-1 when gone), steps before it is let go
static int32_t* gs = nullptr;
static uint32_t* gp = nullptr;
static uint8_t* gt = nullptr;
static int16_t* gw = nullptr;
static uint16_t* gd = nullptr;
// the tables
static int32_t* tds = nullptr;
static int32_t* tdp = nullptr;
static int32_t* tbb = nullptr;
static int32_t* tlb = nullptr;
static int32_t* tl1 = nullptr;
static int32_t* tct = nullptr;
// the echo's history
static int32_t* he = nullptr;
static int32_t* ht = nullptr;
// the LEDs near the ring: place, distance from the middle in 256ths, angle in 128ths of a turn
static uint16_t* rlp = nullptr;
static uint16_t* rld = nullptr;
static uint8_t* rla = nullptr;
static int32_t nrl = 0;
// light and light times warmth on the LEDs
static int32_t* LL = nullptr;
static int32_t* LT = nullptr;

static uint32_t seed = 1;
static int32_t gnx = 0, nxb = 0;
static int32_t spin = -1, ringR = 0, delaySlots = 0, drag = 0;
static uint32_t cdir = 0;
static int32_t cvel = 0;
static int32_t waitN = 0;
static int32_t nStep = 0;
static int32_t k1V = 0, k2V = 8192, k3V = 0, k4V = 245;
static int32_t tacc = 0;
static bool inited = false;

static inline uint32_t rnd32() { return esp_random(); }
static inline uint32_t nextR() {
  uint32_t s = seed;
  s ^= s << 13;
  s ^= s >> 17;
  s ^= s << 5;
  seed = s;
  return s;
}
static inline int32_t rndInt(int32_t n) { return (int32_t)(((nextR() >> 16) * (uint32_t)n) >> 16); }
// a draw near a bell curve, standard deviation 4096
static inline int32_t gauss() {
  int32_t g = (int32_t)(nextR() >> 20);
  g += (int32_t)(nextR() >> 20);
  g += (int32_t)(nextR() >> 20);
  g += (int32_t)(nextR() >> 20);
  g -= 8190;
  return (g * 1773) >> 10;
}
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t COSI(int32_t a) { return SIN[(a + 1024) & 4095]; }
// division rounding down, as the JavaScript's Math.floor does for a negative share
static inline int64_t fdiv(int64_t a, int64_t b) {
  int64_t q = a / b;
  if ((a % b != 0) && ((a < 0) != (b < 0))) q--;
  return q;
}
static int64_t isqrt(int64_t n) {
  if (n <= 0) return 0;
  int64_t lo = 0;
  int64_t hi = 1;
  while (hi * hi <= n) hi *= 2;
  while (hi - lo > 1) {
    const int64_t m = (lo + hi) / 2;
    if (m * m <= n) lo = m;
    else hi = m;
  }
  return lo;
}

static bool ready() {
  return gs && gp && gt && gw && gd && tds && tdp && tbb && tlb && tl1 && tct && he && ht && rlp && rld && rla && LL && LT;
}

void setup() {
  {
    // sine in Q14 from a Taylor series in Q24 integers, the same steps as the JavaScript
    const int64_t Q24 = 16777216;
    for (int i = 0; i <= 1024; i++) {
      const int64_t x = ((int64_t)i * 26353590) / 1024;
      const int64_t x2 = (x * x) / Q24;
      int64_t t = Q24 - x2 / 72;
      t = Q24 - ((x2 * t) / Q24) / 42;
      t = Q24 - ((x2 * t) / Q24) / 20;
      t = Q24 - ((x2 * t) / Q24) / 6;
      SIN[i] = (int16_t)((((x * t) / Q24) + 512) / 1024);
    }
    for (int j = 1; j <= 1024; j++) SIN[1024 + j] = SIN[1024 - j];
    for (int j = 1; j < 2048; j++) SIN[2048 + j] = (int16_t)(-SIN[j]);
  }
  {
    // 2^(j/8) in Q20 by square roots of square roots, and r - r+ at each entry of the tables
    const int64_t Q20 = 1048576;
    const int64_t r2 = isqrt(2 * Q20 * Q20);
    const int64_t r4 = isqrt(r2 * Q20);
    const int64_t r8 = isqrt(r4 * Q20);
    P2[0] = (int32_t)Q20;
    for (int j = 1; j < 8; j++) P2[j] = (int32_t)(((int64_t)P2[j - 1] * r8) / Q20);
    for (int i = 0; i < NS; i++) {
      const int o = (i >> 3) - 8;
      D20[i] = o >= 0 ? P2[i & 7] << o : P2[i & 7] >> -o;
    }
  }
  for (int j = 0; j < NF; j++) FR[j] = (int32_t)((isqrt(((int64_t)(2 * j + 1) * Q * Q) / 24) * 97) / 100);
  for (int32_t k = 0; k < 4096; k++) TONE[k] = (uint8_t)((220 * isqrt(((int64_t)65536 * k) / (k + 400))) / 256);
  {
    static const int16_t ST[8][4] = {
        {0, 100, 5, 2},       {40, 170, 16, 4},     {80, 228, 52, 8},     {120, 255, 100, 20},
        {160, 255, 150, 40},  {200, 255, 198, 84},  {232, 255, 230, 150}, {255, 250, 246, 225},
    };
    for (int k = 0; k < 7; k++) {
      const int32_t a = ST[k][0], b = ST[k + 1][0];
      for (int32_t i = a; i <= b; i++) {
        RR[i] = (uint8_t)(ST[k][1] + (int32_t)fdiv((int64_t)(ST[k + 1][1] - ST[k][1]) * (i - a), b - a));
        RG[i] = (uint8_t)(ST[k][2] + (int32_t)fdiv((int64_t)(ST[k + 1][2] - ST[k][2]) * (i - a), b - a));
        RB[i] = (uint8_t)(ST[k][3] + (int32_t)fdiv((int64_t)(ST[k + 1][3] - ST[k][3]) * (i - a), b - a));
      }
    }
  }
  // the panel shows nothing below 20 on the brightest channel: the least light each colour needs to reach that
  for (int c = 0; c < 256; c++) FL[c] = (uint8_t)((5120 + RR[c] - 1) / RR[c]);
  // a grain is a box two LEDs wide centred on it: its share of each of the nine LEDs round it, for its place in
  // eighths of an LED
  for (int fy = 0; fy < 8; fy++)
    for (int fx = 0; fx < 8; fx++)
      for (int j = 0; j < 3; j++)
        for (int i = 0; i < 3; i++) {
          const int32_t ox = imax(0, imin(fx + 16, i * 8 + 8) - imax(fx, i * 8));
          const int32_t oy = imax(0, imin(fy + 16, j * 8 + 8) - imax(fy, j * 8));
          KW[(fy * 8 + fx) * 9 + j * 3 + i] = (ox * oy * 9) >> 4;
        }
  if (!gs) {
    gs = (int32_t*)PFMem::alloc(NP * sizeof(int32_t));
    gp = (uint32_t*)PFMem::alloc(NP * sizeof(uint32_t));
    gt = (uint8_t*)PFMem::alloc(NP);
    gw = (int16_t*)PFMem::alloc(NP * sizeof(int16_t));
    gd = (uint16_t*)PFMem::alloc(NP * sizeof(uint16_t));
    tds = (int32_t*)PFMem::alloc(NT * NS * sizeof(int32_t));
    tdp = (int32_t*)PFMem::alloc(NT * NS * sizeof(int32_t));
    tbb = (int32_t*)PFMem::alloc(NT * NS * sizeof(int32_t));
    tlb = (int32_t*)PFMem::alloc(NT * NS * sizeof(int32_t));
    tl1 = (int32_t*)PFMem::alloc(NT * NS * sizeof(int32_t));
    tct = (int32_t*)PFMem::alloc(NT * NS * sizeof(int32_t));
    he = (int32_t*)PFMem::alloc(NH * NA * sizeof(int32_t));
    ht = (int32_t*)PFMem::alloc(NH * NA * sizeof(int32_t));
    rlp = (uint16_t*)PFMem::alloc(NRLMAX * sizeof(uint16_t));
    rld = (uint16_t*)PFMem::alloc(NRLMAX * sizeof(uint16_t));
    rla = (uint8_t*)PFMem::alloc(NRLMAX);
    LL = (int32_t*)PFMem::alloc(NPIX * sizeof(int32_t));
    LT = (int32_t*)PFMem::alloc(NPIX * sizeof(int32_t));
  }
  if (!ready()) return;
  // each LED near the hole: its distance from the middle and the nearest of 128 directions
  nrl = 0;
  for (int32_t y = 0; y < H; y++)
    for (int32_t x = 0; x < W; x++) {
      const int32_t dx = x * 256 + 128 - CX8;
      const int32_t dy = y * 256 + 128 - CY8;
      if (dx * dx + dy * dy > RING_R * RING_R * 65536) continue;
      int32_t best = 0;
      int32_t bd = INT32_MIN;
      for (int32_t k = 0; k < NA; k++) {
        const int32_t d = dx * COSI(k * 32) + dy * SIN[k * 32];
        if (d > bd) {
          bd = d;
          best = k;
        }
      }
      if (nrl < NRLMAX) {
        rlp[nrl] = (uint16_t)(y * W + x);
        rld[nrl] = (uint16_t)isqrt((int64_t)dx * dx + (int64_t)dy * dy);
        rla[nrl] = (uint8_t)best;
        nrl++;
      }
    }
  for (int i = 0; i < NP; i++) {
    gw[i] = -1;
    gd[i] = 0;
    gs[i] = 0;
    gp[i] = 0;
    gt[i] = 0;
  }
  for (int i = 0; i < NH * NA; i++) {
    he[i] = 0;
    ht[i] = 0;
  }
  for (int t = 0; t < NT; t++) built[t] = -1;
  gnx = 0;
  nxb = 0;
  spin = -1;
  cdir = 0;
  cvel = 0;
  waitN = 0;
  nStep = 0;
  tacc = 0;
  inited = false;
}

static void readKnobs() {
  k1V = imax(-4096, imin(4096, PFMath::ifloor(spinK * 4096.0f)));
  k2V = imax(0, imin(16384, PFMath::ifloor(swirlK * 4096.0f)));
  k3V = imax(-4096, imin(4096, PFMath::ifloor(streamK * 4096.0f)));
  k4V = imax(-4096, imin(4096, PFMath::ifloor(rainK * 4096.0f)));
}
// the spin in Q14, in 64 steps from 0 to 0.98
static inline int32_t spinOf() { return ((k1V + 4096) >> 7) * 251; }

// one table: the hole's spin a, the share j of the largest angular momentum, turning with it or against
static void buildTable(int t, int32_t a32) {
  const int64_t sense = t < NF ? 1 : -1;
  const int j = t % NF;
  const int64_t a = a32;
  const int64_t a2 = (a * a) / Q;
  const int64_t sq = isqrt(Q * Q - a * a);
  const int64_t rp = Q + sq;
  const int64_t rm = Q - sq;
  const int64_t lmb = 2 * Q - sense * a + 2 * isqrt(Q * (Q - sense * a));
  const int64_t L = sense * (((int64_t)FR[j] * lmb) / Q);
  const int64_t la = L - a;
  const int o = t * NS;
  for (int i = 0; i < NS; i++) {
    const int64_t d = D20[i];
    const int64_t r = rp + (d >> 6);
    const int64_t r2 = (r * r) / Q;
    const int64_t ra = r2 + a2;
    const int64_t dl = ((d >> 6) * (r - rm)) / Q;  // Delta = (r - r+)(r - r-)
    const int64_t P = ra - fdiv(a * L, Q);
    int64_t R = (P * P) / Q - (dl * (r2 + (la * la) / Q)) / Q;
    if (R < 0) R = 0;
    const int64_t sR = isqrt(R * Q);
    const int64_t T = fdiv(fdiv(a * la, Q) * dl, Q) + fdiv(ra * P, Q);
    const int64_t Ph = fdiv(la * dl, Q) + fdiv(a * P, Q);
    int64_t den = T + fdiv(ra * sR, Q);
    if (den < 1) den = 1;
    const int64_t num = ((r - rm) * sR) / Q;
    const int64_t rs = fdiv(num * Q, den);
    const int64_t rph = fdiv(Ph * Q, den);
    tds[o + i] = (int32_t)(-fdiv(rs * 7879, Q));
    tdp[o + i] = (int32_t)fdiv(rph * 55636, 16);
    const int64_t bm = isqrt((r2 + 2 * r) * Q);
    tbb[o + i] = (int32_t)((bm * SC) / Q);
    int64_t den2 = T + fdiv(fdiv(2 * ra * Q, r) * sR, Q);
    if (den2 < 1) den2 = 1;
    const int64_t q1 = fdiv(fdiv(r2 * (r - rm), Q) * Q, den2);
    int64_t g = fdiv(q1 * d, 1048576);
    if (g > 24576) g = 24576;
    const int64_t x = (6 * Q * Q) / r;
    const int64_t s1 = isqrt(x * Q);
    int64_t e = (x * s1) / Q;
    if (e > 6 * Q) e = 6 * Q;
    const int64_t lt = fdiv(e * g, Q);
    tlb[o + i] = (int32_t)lt;
    tl1[o + i] = (int32_t)(r < 8 * Q ? lt : r < 12 * Q ? fdiv(lt * (12 * Q - r), 4 * Q) : 0);
    const int64_t s2 = isqrt(s1 * Q);
    const int64_t tw = (s1 * s2) / Q;
    const int64_t c = fdiv(fdiv(tw * g, Q) * 370, Q);
    tct[o + i] = (int32_t)(c > 255 ? 255 : c);
  }
  built[t] = a32;
}

static void setSpin(int32_t a32) {
  spin = a32;
  const int64_t a = a32;
  const int64_t a2 = (a * a) / Q;
  const int64_t bc = 85133 - (6029 * a2) / Q;
  ringR = (int32_t)((bc * SC) / Q);
  delaySlots = (int32_t)((bc * 3 * 3217) / (Q * 1024));
  drag = (int32_t)((a * 20) / Q);
}

// a clump is let go as a thin stream from one place, so its grains follow one another down the same path
static int32_t spawnClump(uint32_t dir, int32_t sense, bool big) {
  const int32_t coh = k3V + 4096;
  int32_t j = ((k2V * 11) / 64 + rndInt(256)) >> 8;
  if (j > NF - 1) j = NF - 1;
  const int32_t tb = sense > 0 ? j : NF + j;
  int32_t n = 60 + rndInt(40) + (coh * 22) / 1024;
  if (big) n = (n * 5) / 2;
  const int32_t gap = 3;
  const int32_t s0 = 294912 + rndInt(32768);
  const int32_t peak = big ? 64 : 36 + rndInt(16);
  // the cloud is lumpy: knots every 12 to 20 grains, so the fall can be seen running down a stream
  const int32_t ph = rndInt(4096);
  const int32_t kp = 4096 / (12 + rndInt(9));
  int32_t m = 0;
  for (int32_t k = 0; k < n; k++) {
    int32_t i = -1;
    for (int32_t q = 0; q < NP && i < 0; q++) {
      if (gw[gnx] < 0) i = gnx;
      gnx = (gnx + 1) % NP;
    }
    if (i < 0) break;
    m++;
    gs[i] = s0 + rndInt(2000) - 1000;
    {
      const int32_t ta = rndInt(4096);
      const int32_t tb2 = rndInt(4096);
      gp[i] = dir + (uint32_t)((ta + tb2 - 4096) * 3700);
    }
    gd[i] = (uint16_t)(k * gap + rndInt(gap));
    gt[i] = (uint8_t)(((nextR() & 3) == 0 && j < NF - 1) ? tb + 1 : tb);
    const int32_t taper = imin(imin(k + 1, n - k), 24);
    const int32_t wv = 4096 + (int32_t)fdiv((int64_t)SIN[(ph + k * kp) & 4095] * 9 + (int64_t)SIN[(ph * 3 + (k * kp * 5) / 8) & 4095] * 6, 100);
    gw[i] = (int16_t)((peak * taper * wv) / (24 * 4096));
  }
  return (m * peak) / 44;
}

static void step() {
  const int32_t a = spinOf();
  if (a != spin) setSpin(a);
  for (int k = 0; k < NT; k++) {
    const int t = (nxb + k) % NT;
    if (built[t] != a) {
      buildTable(t, a);
      nxb = (t + 1) % NT;
      break;
    }
  }
  cvel = cvel - (cvel >> 9) + gauss() * 13;
  cdir = cdir + (uint32_t)cvel;
  // rain: the wait after a clump is in proportion to its light, so the hole's light keeps an even mean
  if (--waitN <= 0) {
    const int32_t coh = k3V + 4096;
    const int64_t u = 8192 - coh;
    const uint32_t dir = (uint32_t)((int64_t)cdir + (int64_t)gauss() * (4194 + (u * u) / 192));
    const int32_t sense = rndInt(65536) < 32768 + coh * 4 ? 1 : -1;
    const bool big = rndInt(8) == 0;
    const int32_t n = spawnClump(dir, sense, big);
    int32_t base;
    if (k4V > 0) base = (85 * 4096) / (4096 + (k4V * 9) / 4);
    else base = 85 + (-k4V * 500) / 4096;
    waitN = imax(4, (base * imax(n, 40) * (40 + rndInt(48))) / (140 * 64));
  }
  // the grains fall
  for (int i = 0; i < NP; i++) {
    if (gw[i] < 0) continue;
    if (gd[i] > 0) {
      gd[i]--;
      continue;
    }
    const int32_t s = gs[i];
    if (s < SEND) {
      gw[i] = -1;
      continue;
    }
    int32_t v = s - S0;
    if (v >= (NS - 1) * 8192) v = (NS - 1) * 8192 - 1;
    const int32_t ix = v >> 13;
    const int32_t f = v & 8191;
    const int o = gt[i] * NS + ix;
    const int32_t d0 = tds[o];
    const int32_t p0 = tdp[o];
    gs[i] = s + d0 + (((tds[o + 1] - d0) * f) >> 13);
    gp[i] = gp[i] + (uint32_t)(p0 + (int32_t)((((int64_t)tdp[o + 1] - p0) * f) >> 13));
  }
  // every four steps the grains near the photon sphere feed the echo, on the far side
  if (nStep % SLOT == 0) {
    const int b0 = ((nStep / SLOT) % NH) * NA;
    for (int k = 0; k < NA; k++) {
      he[b0 + k] = 0;
      ht[b0 + k] = 0;
    }
    const int32_t off = 64 + drag;
    for (int i = 0; i < NP; i++) {
      if (gw[i] < 0 || gd[i] > 0) continue;
      const int32_t v = gs[i] - S0;
      if (v < 0 || v >= VECHO) continue;
      const int32_t ix = v >> 13;
      const int32_t f = v & 8191;
      const int o = gt[i] * NS + ix;
      const int32_t l0 = tl1[o];
      const int32_t l = l0 + (int32_t)((((int64_t)tl1[o + 1] - l0) * f) >> 13);
      if (l <= 0) continue;
      const int32_t e = imin(255, (l * gw[i]) >> 12);
      if (e <= 0) continue;
      const int k = b0 + (int)(((int32_t)((gp[i] >> 25) + off)) & 127);
      he[k] += e;
      ht[k] += e * tct[o];
    }
    // the ring shears each image along itself into an arc: two passes of a box nine angles wide
    for (int pass = 0; pass < 4; pass++) {
      int32_t* src = (pass & 1) ? RB2 : (pass < 2 ? he : ht);
      int32_t* dst = (pass & 1) ? (pass < 2 ? he : ht) : RB2;
      const int so = (pass & 1) ? 0 : b0;
      const int dO = (pass & 1) ? b0 : 0;
      int64_t sum = 0;
      for (int d = -4; d <= 4; d++) sum += src[so + ((d + 128) & 127)];
      for (int k = 0; k < NA; k++) {
        dst[dO + k] = (int32_t)(sum / 9);
        sum += (int64_t)src[so + ((k + 5) & 127)] - src[so + ((k + 124) & 127)];
      }
    }
  }
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &spinK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &swirlK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &streamK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &rainK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!ready()) return;
  readKnobs();
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  if (us > 100000) us = 100000;
  if (!inited) {
    inited = true;
    seed = rnd32() | 1u;
    const int32_t a = spinOf();
    setSpin(a);
    for (int t = 0; t < NT; t++) buildTable(t, a);
    cdir = nextR();
    waitN = 30;
    for (int32_t k = 0; k < PRE; k++) {
      step();
      nStep = (nStep + 1) % 262144;
    }
  }
  tacc += us;
  while (tacc >= TICK) {
    tacc -= TICK;
    step();
    nStep = (nStep + 1) % 262144;
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!ready() || !inited) {
    PFCanvas::present();
    return;
  }
  for (int p = 0; p < NPIX; p++) {
    LL[p] = 0;
    LT[p] = 0;
  }
  // the grains, each a box two LEDs wide at its image
  for (int i = 0; i < NP; i++) {
    const int32_t w = gw[i];
    if (w < 0 || gd[i] > 0) continue;
    const int32_t v = gs[i] - S0;
    if (v < 0 || v >= VFAR) continue;
    const int32_t ix = v >> 13;
    const int32_t f = v & 8191;
    const int o = gt[i] * NS + ix;
    const int32_t b0 = tbb[o];
    const int32_t b = b0 + (((tbb[o + 1] - b0) * f) >> 13);
    const int32_t ang = (int32_t)(gp[i] >> 20);
    const int32_t X = CX8 + ((b * COSI(ang)) >> 14);
    const int32_t Y = CY8 + ((b * SIN[ang]) >> 14);
    const int32_t cx = (X >> 8) - 1;
    const int32_t cy = (Y >> 8) - 1;
    if (cx < -2 || cx > W || cy < -2 || cy > H) continue;
    const int32_t l0 = tlb[o];
    const int32_t l = ((l0 + (int32_t)((((int64_t)tlb[o + 1] - l0) * f) >> 13)) * w) >> 8;
    if (l <= 0) continue;
    const int32_t c0 = tct[o];
    const int32_t c = c0 + (((tct[o + 1] - c0) * f) >> 13);
    const int kb = (((Y >> 5) & 7) * 8 + ((X >> 5) & 7)) * 9;
    if (cx >= 0 && cy >= 0 && cx + 2 < W && cy + 2 < H) {
      // inside the panel: no edge to check
      const int32_t* kw = KW + kb;
      int32_t* ll = LL + cy * W + cx;
      int32_t* lt = LT + cy * W + cx;
      for (int32_t jy = 0; jy < 3; jy++) {
        for (int32_t jx = 0; jx < 3; jx++) {
          const int32_t e = (l * kw[jx]) >> 8;
          ll[jx] += e;
          lt[jx] += e * c;
        }
        kw += 3;
        ll += W;
        lt += W;
      }
      continue;
    }
    for (int32_t jy = 0; jy < 3; jy++) {
      const int32_t y = cy + jy;
      if (y < 0 || y >= H) continue;
      for (int32_t jx = 0; jx < 3; jx++) {
        const int32_t x = cx + jx;
        if (x < 0 || x >= W) continue;
        const int32_t e = (l * KW[kb + jy * 3 + jx]) >> 8;
        if (e == 0) continue;
        LL[y * W + x] += e;
        LT[y * W + x] += e * c;
      }
    }
  }
  // the photon ring: the light that skimmed the photon sphere a few seconds ago, given back on the far side
  const int32_t sl = nStep / SLOT - delaySlots + NH * 64;
  const int32_t f1 = nStep % SLOT;
  const int ba = (sl % NH) * NA;
  const int bz = ((sl + 1) % NH) * NA;
  const int32_t rr = ringR;
  for (int32_t k = 0; k < nrl; k++) {
    const int32_t dr = (int32_t)rld[k] - rr;
    if (dr <= -320 || dr >= 320) continue;
    const int ia = rla[k];
    const int64_t e = (int64_t)he[ba + ia] * (SLOT - f1) + (int64_t)he[bz + ia] * f1;
    if (e <= 0) continue;
    const int64_t wgt = 320 - (dr < 0 ? -dr : dr);
    const int32_t l = (int32_t)((e * wgt) / 512);
    if (l <= 0) continue;
    const int p = rlp[k];
    int32_t c = (int32_t)(((int64_t)ht[ba + ia] * (SLOT - f1) + (int64_t)ht[bz + ia] * f1) / e);
    if (c > 255) c = 255;
    LL[p] += l;
    LT[p] += l * c;
  }
  for (int p = 0; p < NPIX; p++) {
    const int32_t v = LL[p];
    if (v <= 0) continue;
    const int32_t t0 = TONE[v >= 16380 ? 4095 : v >> 2];
    if (t0 < 10) continue;
    const int32_t c = LT[p] / v;
    const int32_t fl = FL[c];
    if (t0 < (fl >> 1)) continue;
    const int32_t t = t0 < fl ? fl : t0;
    PFCanvas::setPixel(p & 63, p >> 6, (uint8_t)((RR[c] * t) >> 8), (uint8_t)((RG[c] * t) >> 8), (uint8_t)((RB[c] * t) >> 8));
  }
  PFCanvas::present();
}
}  // namespace FrozenStar
