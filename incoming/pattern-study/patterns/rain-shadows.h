// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Rain Shadows
// Author:  patternflow-lab
// Lineage: original, pattern round 531
// Twin:    incoming/pattern-study/patterns/rain-shadows.js (the JavaScript is the source of truth)
//
// The device's copy of Rain Shadows, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and
// draw(). Paste it into Pattern Lab's To hardware and Apply, or build it
// with firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer. The street keeps a 16-bit wetness an LED
// and four bytes of what it is made of, laid once in setup. Every eighth
// 20 ms step works out the rain on 512 cells of 4 x 4 LEDs from at most
// three shower fronts. Each step drops the few dozen drops the cells have
// earned, checking only the drops that land on a cell someone stands
// under, walks up to 31 people against the few near them up the street,
// and dries one sixteenth of the street. A frame marks who stands over
// each LED and, when the sun is strong enough to matter, where it throws
// their shadows, then reads one colour an LED from a table of each
// material from dry to wet under this frame's light, rebuilt only when
// the light changes. An umbrella's gore comes from a 64 x 64 table of
// angles and is worked out only on the LEDs it covers.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace RainShadows {
const char* NAME = "Rain Shadows";
const char* const KNOB_LABELS[4] = {"Showers", "Crowd", "Linger", "Sun"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int N = W * H;
constexpr int32_t STEP = 20;
constexpr int NP = 64;
constexpr int NS = 96;
constexpr int MSH = 3;
constexpr int GW = 16;
constexpr int GH = 32;
constexpr int NG = GW * GH;
constexpr int32_t KERB0 = 50;
constexpr int32_t ROAD0 = 54;
constexpr int32_t ROAD1 = 74;
constexpr int32_t KERB1 = 78;
constexpr int32_t BODY = 640;
constexpr int PREFILL = 7000;

// knobs, opening where the Lab opens them
float showersK = 0.0f;
float crowdK = 2.0f;
float lingerK = 0.0f;
float sunK = 0.06f;

static int16_t SIN[1024];
static uint8_t ATN[257];

static const int32_t DRYR[6] = {156, 138, 170, 80, 212, 92};
static const int32_t DRYG[6] = {150, 132, 168, 80, 210, 90};
static const int32_t DRYB[6] = {140, 124, 164, 84, 202, 88};
static const int32_t WETR[6] = {66, 52, 80, 34, 130, 36};
static const int32_t WETG[6] = {70, 56, 84, 37, 136, 40};
static const int32_t WETB[6] = {80, 66, 94, 46, 144, 50};
static uint8_t RR[6 * 256];
static uint8_t RG[6 * 256];
static uint8_t RB[6 * 256];

static const int32_t UR[12] = {26, 26, 36, 120, 188, 204, 30, 22, 206, 180, 30, 0};
static const int32_t UG[12] = {26, 30, 44, 24, 40, 150, 92, 108, 204, 36, 30, 0};
static const int32_t UB[12] = {30, 38, 92, 40, 36, 28, 60, 120, 198, 40, 34, 0};
static const int32_t U2R[12] = {26, 26, 36, 120, 188, 204, 30, 22, 206, 236, 230, 0};
static const int32_t U2G[12] = {26, 30, 44, 24, 40, 150, 92, 108, 204, 232, 228, 0};
static const int32_t U2B[12] = {30, 38, 92, 40, 36, 28, 60, 120, 198, 226, 222, 0};
constexpr int NU = 12;
static const int32_t UW[12] = {5, 4, 3, 2, 2, 2, 2, 2, 1, 2, 2, 3};
constexpr int32_t UWS = 30;
static const int32_t CR[7] = {44, 70, 120, 150, 40, 170, 90};
static const int32_t CG[7] = {46, 64, 40, 120, 70, 166, 90};
static const int32_t CB[7] = {56, 52, 40, 70, 110, 150, 96};
static const int32_t HR[3] = {24, 70, 120};
static const int32_t HG[3] = {20, 46, 112};
static const int32_t HB[3] = {18, 30, 100};

static inline uint32_t h32(uint32_t a) {
  a = (a ^ (a >> 16)) * 0x45d9f3bu;
  a = (a ^ (a >> 16)) * 0x45d9f3bu;
  return a ^ (a >> 16);
}

// value noise along a line: s in Q8 LEDs, a lattice of 2^ls LEDs, 0..255
static inline int32_t noise1(uint32_t seed, int32_t s, int ls) {
  const int32_t i = s >> (8 + ls);
  const int32_t f = (s >> ls) & 255;
  const int32_t a = (int32_t)(h32(seed + (uint32_t)i) & 255u);
  const int32_t b = (int32_t)(h32(seed + (uint32_t)i + 1u) & 255u);
  const int32_t u = (((f * f) >> 8) * (768 - 2 * f)) >> 8;
  return a + (((b - a) * u) >> 8);
}

// value noise over the street: x, y in LEDs, a lattice of 2^ls LEDs, 0..255
static inline int32_t noise2(uint32_t seed, int32_t x, int32_t y, int ls) {
  const int32_t ix = x >> ls;
  const int32_t iy = y >> ls;
  const int32_t m = (1 << ls) - 1;
  const int32_t fx = (x & m) << (8 - ls);
  const int32_t fy = (y & m) << (8 - ls);
  const uint32_t hx0 = (uint32_t)ix * 0x9e3779b1u;
  const uint32_t hx1 = (uint32_t)(ix + 1) * 0x9e3779b1u;
  const uint32_t hy0 = (uint32_t)iy * 0x85ebca77u;
  const uint32_t hy1 = (uint32_t)(iy + 1) * 0x85ebca77u;
  const int32_t a = (int32_t)(h32(seed ^ hx0 ^ hy0) & 255u);
  const int32_t b = (int32_t)(h32(seed ^ hx1 ^ hy0) & 255u);
  const int32_t c = (int32_t)(h32(seed ^ hx0 ^ hy1) & 255u);
  const int32_t d = (int32_t)(h32(seed ^ hx1 ^ hy1) & 255u);
  const int32_t top = a + (((b - a) * fx) >> 8);
  const int32_t bot = c + (((d - c) * fx) >> 8);
  return top + (((bot - top) * fy) >> 8);
}

static bool tabled = false;
static void tables() {
  for (int i = 0; i < 512; i++) {
    const int64_t v = (int64_t)i * (512 - i);
    const int32_t q = (int32_t)((v * 262144) / (1310720 - 4 * v));
    SIN[i] = (int16_t)q;
    SIN[i + 512] = (int16_t)-q;
  }
  for (int32_t t = 0; t <= 256; t++) ATN[t] = (uint8_t)((t * 32 + ((t * (256 - t) * 2850) >> 16) + 128) >> 8);
  for (int m = 0; m < 6; m++)
    for (int32_t w = 0; w < 256; w++) {
      const int32_t c = (w * (512 - w)) >> 8;
      RR[m * 256 + w] = (uint8_t)(DRYR[m] + (((WETR[m] - DRYR[m]) * c) >> 8));
      RG[m * 256 + w] = (uint8_t)(DRYG[m] + (((WETG[m] - DRYG[m]) * c) >> 8));
      RB[m * 256 + w] = (uint8_t)(DRYB[m] + (((WETB[m] - DRYB[m]) * c) >> 8));
    }
  tabled = true;
}

// the angle of (dx, dy) in 256ths of a turn, 0 along +x and 64 along +y
static inline int32_t ang(int32_t dx, int32_t dy) {
  const int32_t ax = dx < 0 ? -dx : dx;
  const int32_t ay = dy < 0 ? -dy : dy;
  if (ax == 0 && ay == 0) return 0;
  int32_t a;
  if (ax >= ay) a = ATN[(ay << 8) / ax];
  else a = 64 - ATN[(ax << 8) / ay];
  if (dx < 0) a = 128 - a;
  if (dy < 0) a = 256 - a;
  return a & 255;
}

// the angle across an umbrella, read by quarter LEDs: 64 x 64 cells of Q4 offsets -128..127
static uint8_t ANG[64 * 64];
static bool angled = false;
static void angles() {
  for (int32_t cy = 0; cy < 64; cy++)
    for (int32_t cx = 0; cx < 64; cx++) ANG[cy * 64 + cx] = (uint8_t)ang((cx << 2) - 126, (cy << 2) - 126);
  angled = true;
}

static uint32_t rs = 1;
static inline uint32_t rnd() {
  uint32_t x = rs;
  x ^= x << 13;
  x ^= x >> 17;
  x ^= x << 5;
  rs = x;
  return x;
}
static inline int32_t rndi(int32_t n) { return (int32_t)(rnd() % (uint32_t)n); }

// the street, laid once
static uint8_t* MAT = nullptr;   // 0 slab, 1 joint, 2 kerb, 3 asphalt, 4 paint, 5 gutter
static int8_t* TX = nullptr;     // the slab's tone and the stone's grain
static uint8_t* DRYF = nullptr;  // how fast it dries, 256ths
static uint8_t* LOW = nullptr;   // how deep a hollow it is

// the state
static bool built = false;
static bool filled = false;
static bool first = true;
static uint32_t tr = 0;
static int32_t acc = 0;
static int32_t now = 0;
static int32_t k1s = 0, k2s = 8192, k3s = 0, k4s = 246;
static uint16_t* wet = nullptr;
static uint8_t ri[NG];
static int32_t racc[NG];
static uint16_t dr[NG];
static int32_t wx = 0, wy = 0;
static uint8_t son[MSH];
static int32_t sdx[MSH], sdy[MSH], sfront[MSH], sv[MSH], sramp[MSH], slen[MSH], stail[MSH], speak[MSH], samp[MSH];
static uint32_t sseed[MSH];
static int32_t sdark[MSH];
static int32_t nextShower = 0;
static int32_t last = 0;
static int32_t nshow = 0;
static int32_t wind = 0;
static int32_t cloud = 0;
static int32_t hold = 0;
static int32_t lightT = 0;
static uint8_t pon[NP];
static int32_t px[NP], py[NP], pdir[NP], pspd[NP], plx[NP], pvx[NP], pr[NP];
static uint8_t pu[NP], pcol[NP];
static int32_t popen[NP], preact[NP], pclose[NP];
static uint8_t pwas[NP], pht[NP];
static int32_t pwait[NP], psole[NP], pstride[NP];
static uint8_t pfoot[NP], phair[NP], pcoat[NP];
static int32_t pspin[NP];
static int32_t np = 0;
static uint8_t act[NP];
static int32_t na = 0;
static uint8_t ord[NP];
static int32_t sy[NP];
static uint8_t rnk[NP];
static uint8_t occ[NG];
static int32_t prad[NP], pinv[NP];
static uint8_t gx[NS], gy[NS], ga[NS];
static int32_t gi = 0;
static uint32_t seed = 1;
static uint8_t* own = nullptr;
static uint8_t* shd = nullptr;
static uint8_t* spk = nullptr;

static inline bool ready() { return built && MAT && TX && DRYF && LOW && wet && own && shd && spk; }

static void layStreet(uint32_t sd) {
  for (int32_t y = 0; y < H; y++)
    for (int32_t x = 0; x < W; x++) {
      const int i = y * W + x;
      int32_t m;
      int32_t tone = 0;
      if (y >= KERB0 && y < ROAD0) m = y == ROAD0 - 1 ? 5 : 2;
      else if (y >= ROAD1 && y < KERB1) m = y == ROAD1 ? 5 : 2;
      else if (y >= ROAD0 && y < ROAD1) {
        m = 3;
        if (y >= ROAD0 + 2 && y < ROAD1 - 2 && ((x + 2) & 7) < 4) m = 4;
      } else {
        const int32_t yy = y < KERB0 ? KERB0 - 1 - y : y - KERB1;
        const int32_t band = yy >> 3;
        const int32_t off = (band & 1) * 6;
        const int32_t col = (x + off) / 12;
        m = (yy & 7) == 7 || (x + off) % 12 == 0 ? 1 : 0;
        const uint32_t hb = (uint32_t)(band + (y < KERB0 ? 0 : 97)) * 0x2545f491u;
        const uint32_t hc = (uint32_t)col * 0x9e3779b1u;
        tone = (int32_t)(h32(sd ^ hb ^ hc) % 13u) - 6;
      }
      MAT[i] = (uint8_t)m;
      const int32_t grain = (int32_t)(h32((uint32_t)i + sd) % 5u) - 2;
      TX[i] = (int8_t)(tone + grain);
      const int32_t n = noise2(sd ^ 0x3c6ef372u, x, y, 3);
      int32_t low = n > 186 ? (n - 186) * 3 : 0;
      if (m == 5) low = 120 + (noise2(sd ^ 0x1b873593u, x, 0, 2) >> 1);
      if (m == 2 || m == 4) low = 0;
      LOW[i] = (uint8_t)(low > 255 ? 255 : low);
      int32_t f = m == 0 ? 236 : m == 1 ? 70 : m == 2 ? 214 : m == 3 ? 196 : m == 4 ? 244 : 46;
      f += (noise2(sd ^ 0x6a09e667u, x, y, 3) - 128) >> 3;
      f -= LOW[i] >> 1;
      DRYF[i] = (uint8_t)(f < 16 ? 16 : f > 255 ? 255 : f);
    }
}

void setup() {
  if (!MAT) MAT = (uint8_t*)PFMem::alloc(N);
  if (!TX) TX = (int8_t*)PFMem::alloc(N);
  if (!DRYF) DRYF = (uint8_t*)PFMem::alloc(N);
  if (!LOW) LOW = (uint8_t*)PFMem::alloc(N);
  if (!wet) wet = (uint16_t*)PFMem::alloc(N * sizeof(uint16_t));
  if (!own) own = (uint8_t*)PFMem::alloc(N);
  if (!shd) shd = (uint8_t*)PFMem::alloc(N);
  if (!spk) spk = (uint8_t*)PFMem::alloc(N);
  if (!MAT || !TX || !DRYF || !LOW || !wet || !own || !shd || !spk) return;
  if (!tabled) tables();
  if (!angled) angles();
  filled = false;
  first = true;
  tr = 0;
  acc = 0;
  now = 0;
  k1s = 0;
  k2s = 8192;
  k3s = 0;
  k4s = 246;
  for (int i = 0; i < N; i++) {
    wet[i] = 0;
    own[i] = shd[i] = spk[i] = 0;
  }
  for (int c = 0; c < NG; c++) {
    ri[c] = 0;
    racc[c] = 0;
    dr[c] = 0;
  }
  for (int s = 0; s < MSH; s++) {
    son[s] = 0;
    sdx[s] = sdy[s] = sfront[s] = sv[s] = sramp[s] = slen[s] = stail[s] = speak[s] = samp[s] = 0;
    sseed[s] = 0;
    sdark[s] = 0;
  }
  wx = wy = 0;
  nextShower = 0;
  last = 0;
  nshow = 0;
  wind = 0;
  cloud = 0;
  hold = 0;
  lightT = 0;
  for (int p = 0; p < NP; p++) {
    pon[p] = 0;
    px[p] = py[p] = pdir[p] = pspd[p] = plx[p] = pvx[p] = pr[p] = 0;
    pu[p] = pcol[p] = 0;
    popen[p] = preact[p] = pclose[p] = 0;
    pwas[p] = pht[p] = 0;
    pwait[p] = psole[p] = pstride[p] = 0;
    pfoot[p] = phair[p] = pcoat[p] = 0;
    pspin[p] = 0;
  }
  np = 0;
  for (int p = 0; p < NP; p++) {
    act[p] = ord[p] = rnk[p] = 0;
    sy[p] = 0;
  }
  na = 0;
  for (int c = 0; c < NG; c++) occ[c] = 0;
  for (int p = 0; p < NP; p++) prad[p] = pinv[p] = 0;
  for (int g = 0; g < NS; g++) gx[g] = gy[g] = ga[g] = 0;
  gi = 0;
  rs = esp_random() | 1u;
  for (int i = 0; i < 8; i++) rnd();
  seed = rnd();
  layStreet(seed);
  wind = rndi(97) - 48;
  lightT = 4000 + rndi(8000);
  nextShower = 2000 + rndi(6000);
  built = true;
}

// ---- the knobs, as the simulation reads them --------------------------------------

static inline int32_t lerp3(int32_t k, int32_t lo, int32_t mid, int32_t hi) {
  if (k < 0) return mid + (((mid - lo) * k) >> 12);
  return mid + (((hi - mid) * k) >> 12);
}

// ---- showers --------------------------------------------------------------------

static void spanOf(int32_t dx, int32_t dy, int32_t* lo, int32_t* hi) {
  int32_t a = 1 << 30;
  int32_t b = -(1 << 30);
  for (int c = 0; c < 4; c++) {
    const int32_t x = (c & 1) ? W << 8 : 0;
    const int32_t y = (c & 2) ? H << 8 : 0;
    const int32_t p = (x * dx + y * dy) >> 14;
    if (p < a) a = p;
    if (p > b) b = p;
  }
  *lo = a;
  *hi = b;
}

static void newShower() {
  int s = -1;
  for (int k = 0; k < MSH; k++)
    if (!son[k]) s = k;
  if (s < 0) return;
  const int32_t k1 = k1s;
  wind += rndi(41) - 20;
  if (wind > 56) wind = 56;
  if (wind < -56) wind = -56;
  const int32_t ai = ((64 + wind) & 255) << 2;
  sdx[s] = SIN[(ai + 256) & 1023];
  sdy[s] = SIN[ai];
  int32_t lo, hi;
  spanOf(sdx[s], sdy[s], &lo, &hi);
  sramp[s] = lerp3(k1, 48, 12, 3) << 8;
  const int32_t len = lerp3(k1, 600, 100, 90);
  slen[s] = (len + rndi(len)) << 8;
  stail[s] = lerp3(k1, 120, 40, 14) << 8;
  speak[s] = lerp3(k1, 70, 160, 255) - rndi(30);
  samp[s] = lerp3(k1, 40, 100, 150);
  const int32_t v = lerp3(k1, 21, 36, 61);
  sv[s] = v + rndi((v >> 2) + 1);
  sfront[s] = lo - 256;
  sseed[s] = rnd();
  sdark[s] = 70 + rndi(186);
  son[s] = 1;
  last = s;
  nshow++;
}

static void showers() {
  const int32_t k1 = k1s;
  int32_t want = 0;
  for (int s = 0; s < MSH; s++) {
    if (!son[s]) continue;
    sfront[s] += sv[s];
    int32_t lo, hi;
    spanOf(sdx[s], sdy[s], &lo, &hi);
    if (sfront[s] - slen[s] - stail[s] > hi + 2048) son[s] = 0;
    else if (sdark[s] > want) want = sdark[s];
  }
  const int32_t wa = ((64 + wind) & 255) << 2;
  wx += (SIN[(wa + 256) & 1023] * 3) >> 12;
  wy += (SIN[wa] * 3) >> 12;
  nextShower -= STEP;
  if (nextShower <= 0) {
    newShower();
    const int s0 = last;
    const int32_t pass = ((slen[s0] + stail[s0]) * STEP) / sv[s0];
    const int32_t gap = lerp3(k1, 2500, 5000, 30000);
    nextShower = pass + gap + rndi(gap);
  }
  cloud += (want - cloud) >> 5;
}

static void rainGrid() {
  for (int c = 0; c < NG; c++) ri[c] = 0;
  for (int32_t cy = 0; cy < GH; cy++)
    for (int32_t cx = 0; cx < GW; cx++) {
      const int32_t n = noise2(seed ^ 0x2f6b4c1du, ((cx << 2) + 2) - (wx >> 8), ((cy << 2) + 2) - (wy >> 8), 5);
      dr[cy * GW + cx] = (uint16_t)(64 + ((n * 3) >> 1));
    }
  for (int s = 0; s < MSH; s++) {
    if (!son[s]) continue;
    const int32_t dx = sdx[s];
    const int32_t dy = sdy[s];
    const int32_t front = sfront[s];
    const int32_t ramp = sramp[s];
    const int32_t len = slen[s];
    const int32_t tail = stail[s];
    const int32_t peak = speak[s];
    const int32_t amp = samp[s];
    const uint32_t sd = sseed[s];
    const int32_t ox = ((front >> 6) * dx) >> 8;
    const int32_t oy = ((front >> 6) * dy) >> 8;
    for (int32_t cy = 0; cy < GH; cy++) {
      const int32_t y = (cy << 10) + 512;
      for (int32_t cx = 0; cx < GW; cx++) {
        const int32_t x = (cx << 10) + 512;
        const int32_t p = (x * dx + y * dy) >> 14;
        const int32_t q = (y * dx - x * dy) >> 14;
        const int32_t u = front - p + (((noise1(sd, q, 3) - 128) * ramp) >> 7);
        if (u <= 0) continue;
        int32_t v;
        if (u < ramp) v = (peak * u) / ramp;
        else if (u < len) v = peak;
        else if (u < len + tail) v = (peak * (len + tail - u)) / tail;
        else continue;
        const int32_t n = noise2(sd ^ 0x5bd1e995u, (x - ox) >> 8, (y - oy) >> 8, 4);
        v = (v * (256 - ((amp * (255 - n)) >> 8))) >> 8;
        const int c = cy * GW + cx;
        if (v > ri[c]) ri[c] = (uint8_t)(v > 255 ? 255 : v);
      }
    }
  }
}

static inline void wetAt(int32_t x, int32_t y, int32_t a) {
  if (x < 0 || y < 0 || x >= W || y >= H) return;
  const int i = y * W + x;
  const int32_t v = wet[i] + (a << 8);
  wet[i] = (uint16_t)(v > 65535 ? 65535 : v);
}

static int coverAt(int32_t x, int32_t y) {
  const int32_t qx = (x << 8) + 128;
  const int32_t qy = (y << 8) + 128;
  int hit = 0;
  for (int k = 0; k < na; k++) {
    const int p = act[k];
    const int32_t dx = qx - px[p];
    const int32_t dy = qy - py[p];
    if (dx > 2048 || dx < -2048 || dy > 2048 || dy < -2048) continue;
    int32_t r = (pr[p] * popen[p]) >> 8;
    if (r < BODY) r = BODY;
    if (dx * dx + dy * dy < r * r) {
      if (r > BODY && popen[p] > 200) return 2;
      hit = 1;
    }
  }
  return hit;
}

static void drops() {
  const int32_t k1 = k1s;
  const int32_t rate = lerp3(k1, 30, 18, 18);
  const int32_t size = lerp3(k1, 0, 110, 255);
  const int32_t ac = 30 + ((size * 110) >> 8);
  const int32_t ae = 8 + ((size * 60) >> 8);
  const int32_t ad = size > 170 ? ((size - 170) * 150) >> 8 : 0;
  for (int c = 0; c < NG; c++) {
    const int32_t v = ri[c];
    if (v == 0) continue;
    racc[c] += v * rate;
    while (racc[c] >= 65536) {
      racc[c] -= 65536;
      const uint32_t r = rnd();
      const int32_t x = ((c & 15) << 2) + (int32_t)(r & 3u);
      const int32_t y = ((c >> 4) << 2) + (int32_t)((r >> 2) & 3u);
      const int cov = occ[c] ? coverAt(x, y) : 0;
      if (cov == 2) {
        const int32_t g = gi;
        gx[g] = (uint8_t)x;
        gy[g] = (uint8_t)y;
        ga[g] = 1;
        gi = (g + 1) % NS;
        continue;
      }
      if (cov == 1) continue;
      const int32_t f = 192 + (int32_t)((r >> 8) & 127u);
      wetAt(x, y, (ac * f) >> 8);
      const int32_t e = (ae * f) >> 8;
      wetAt(x - 1, y, e);
      wetAt(x + 1, y, e);
      wetAt(x, y - 1, e);
      wetAt(x, y + 1, e);
      if (ad) {
        const int32_t d = (ad * f) >> 8;
        wetAt(x - 1, y - 1, d);
        wetAt(x + 1, y - 1, d);
        wetAt(x - 1, y + 1, d);
        wetAt(x + 1, y + 1, d);
      }
    }
  }
}

static void dry() {
  const int32_t k4 = k4s;
  const int32_t rate = k4 < 0 ? 500 + ((440 * k4) >> 12) : 500 + ((1600 * k4) >> 12);
  const int32_t band = (now / STEP) & 15;
  const int32_t y0 = band << 3;
  for (int32_t y = y0; y < y0 + 8; y++) {
    const int rrow = (y >> 2) * GW;
    for (int32_t x = 0; x < W; x++) {
      const int i = y * W + x;
      const int32_t w = wet[i];
      if (w == 0) continue;
      const int32_t damp = 256 - ri[rrow + (x >> 2)] * 3;
      if (damp <= 0) continue;
      const int32_t d = (((((rate * DRYF[i]) >> 8) * damp) >> 7) * dr[rrow + (x >> 2)]) >> 8;
      wet[i] = (uint16_t)(w > d ? w - d : 0);
    }
  }
}

// ---- people ---------------------------------------------------------------------

static inline int32_t rainOn(int32_t x, int32_t y) {
  int32_t cx = x >> 10;
  int32_t cy = y >> 10;
  if (cx < 0) cx = 0;
  if (cx > GW - 1) cx = GW - 1;
  if (cy < 0) cy = 0;
  if (cy > GH - 1) cy = GH - 1;
  return ri[cy * GW + cx];
}

static void spawn() {
  int p = -1;
  for (int k = 0; k < NP; k++)
    if (!pon[k]) {
      p = k;
      break;
    }
  if (p < 0) return;
  const int32_t dir = (rnd() & 1u) ? 1 : -1;
  const int32_t x = (6 << 8) + rndi(52 << 8);
  const int32_t y = dir > 0 ? -(8 << 8) : (H + 8) << 8;
  for (int q = 0; q < NP; q++) {
    if (!pon[q]) continue;
    const int32_t dx = px[q] - x;
    const int32_t dy = py[q] - y;
    if (dx > -3072 && dx < 3072 && dy > -3072 && dy < 3072) return;
  }
  pon[p] = 1;
  px[p] = x;
  py[p] = y;
  plx[p] = x;
  pvx[p] = 0;
  pdir[p] = dir;
  pspd[p] = 33 + rndi(17);
  pr[p] = 1280 + rndi(410);
  pu[p] = rndi(100) < 88 ? 1 : 0;
  int32_t w = rndi(UWS);
  int u = 0;
  while (w >= UW[u]) {
    w -= UW[u];
    u++;
  }
  pcol[p] = (uint8_t)u;
  pht[p] = (uint8_t)(rnd() & 255u);
  phair[p] = (uint8_t)rndi(3);
  pcoat[p] = (uint8_t)rndi(7);
  pspin[p] = (int32_t)(rnd() & 255u);
  const bool wt = rainOn(x, y > 0 ? y : 0) > 24;
  popen[p] = pu[p] && wt ? 256 : 0;
  pwas[p] = wt ? 1 : 0;
  preact[p] = 0;
  pclose[p] = 0;
  pwait[p] = 0;
  psole[p] = 0;
  pstride[p] = rndi(1792);
  pfoot[p] = (uint8_t)(rnd() & 1u);
  np++;
}

static void listPeople() {
  int32_t n = 0;
  for (int p = 0; p < NP; p++)
    if (pon[p]) act[n++] = (uint8_t)p;
  na = n;
}

static inline int32_t roomOf(int p) {
  const int32_t r = (pr[p] * popen[p]) >> 8;
  return r > BODY ? r : BODY;
}

static void lights() {
  const int32_t k3 = k3s;
  lightT -= STEP;
  if (lightT > 0) return;
  const int32_t holdMs = k3 < -3600 ? 0 : lerp3(k3, 2000, 9000, 30000);
  if (hold || holdMs == 0) {
    hold = 0;
    lightT = 11000 + rndi(4000);
  } else {
    hold = 1;
    lightT = holdMs + rndi(holdMs >> 2);
  }
}

static void people() {
  const int32_t k2 = k2s;
  const int32_t k3 = k3s;
  const int32_t want = 3 + ((k2 * 7) >> 12);
  if (np < want && rndi(12) == 0) spawn();
  lights();
  const int32_t stopP = k3 < -3600 ? 0 : ((k3 + 4096) * 3) >> 12;
  listPeople();
  const int32_t n = na;
  for (int k = 0; k < n; k++) {
    const int p = act[k];
    const int32_t yy = py[p];
    int j = k;
    while (j > 0 && sy[j - 1] > yy) {
      ord[j] = ord[j - 1];
      sy[j] = sy[j - 1];
      j--;
    }
    ord[j] = (uint8_t)p;
    sy[j] = yy;
  }
  for (int j = 0; j < n; j++) rnk[ord[j]] = (uint8_t)j;
  for (int k = 0; k < n; k++) {
    const int p = act[k];
    const int32_t dir = pdir[p];
    int32_t x = px[p];
    int32_t y = py[p];
    const int32_t rh = rainOn(x, y < 0 ? 0 : y);
    if (pu[p]) {
      if (rh > 24) {
        if (!pwas[p] && popen[p] == 0) preact[p] = 8 + rndi(60);
        pwas[p] = 1;
        if (popen[p] < 256) {
          if (preact[p] > 0) preact[p]--;
          else popen[p] = popen[p] + 14 > 256 ? 256 : popen[p] + 14;
        }
        pclose[p] = 100 + rndi(500);
      } else {
        pwas[p] = 0;
        if (popen[p] > 0) {
          if (pclose[p] > 0) pclose[p]--;
          else popen[p] = popen[p] > 9 ? popen[p] - 9 : 0;
        }
      }
    }
    int32_t v = pspd[p];
    if (rh > 24 && !pu[p]) v = (v * 7) >> 2;
    else if (rh > 24) v = (v * 9) >> 3;
    const bool onRoad = y > (KERB0 << 8) && y < (KERB1 << 8);
    const int32_t room = roomOf(p);
    if (pwait[p] > 0) {
      pwait[p]--;
      v = 0;
    } else if (!onRoad && y > 0 && y < (H << 8) && stopP && rndi(10000) < stopP) {
      pwait[p] = 150 + rndi(150 + (((k3 + 4096) * 900) >> 12));
      v = 0;
    }
    if (hold && !onRoad) {
      if (dir > 0 && y < (KERB0 << 8)) {
        const int32_t room2 = (KERB0 + 2) * 256 - room - y;
        if (room2 < v) v = room2 > 0 ? room2 : 0;
      } else if (dir < 0 && y > (KERB1 << 8)) {
        const int32_t room2 = y - room - (KERB1 - 2) * 256;
        if (room2 < v) v = room2 > 0 ? room2 : 0;
      }
    }
    const bool queue = hold && (dir > 0 ? y > ((KERB0 - 26) << 8) && y < (KERB0 << 8) : y < ((KERB1 + 26) << 8) && y > (KERB1 << 8));
    int32_t side = 0;
    int ja = rnk[p];
    while (ja > 0 && sy[ja - 1] >= y - 6400) ja--;
    int jb = rnk[p] + 1;
    while (jb < n && sy[jb] <= y + 6400) jb++;
    for (int jq = ja; jq < jb; jq++) {
      const int q = ord[jq];
      if (q == p || !pon[q]) continue;
      const int32_t dx = px[q] - x;
      const int32_t ahead = (py[q] - y) * dir;
      if (ahead < -4096 || ahead > 6144 || dx > 4096 || dx < -4096) continue;
      const int32_t rr = room + roomOf(q);
      const int32_t adx = dx < 0 ? -dx : dx;
      if (pdir[q] == dir) {
        if (ahead > 0 && adx < ((rr * 7) >> 3)) {
          const int32_t gap = ahead - ((rr * 7) >> 3);
          if (gap < v) {
            v = gap > 0 ? gap : 0;
            if (!queue) side += dx > 0 ? -1 : 1;
          }
        }
      } else if (ahead > -rr && adx < rr + 256) {
        const int32_t right = -dir;
        const bool theirs = dx * right > 0;
        const int32_t push = ahead > 0 ? 6144 - ahead : 1024;
        side += ((theirs ? -right : right) * push) >> 10;
      }
      if (ahead > -rr && ahead < rr && adx < ((rr * 3) >> 2)) side += dx > 0 ? -2 : 2;
    }
    int32_t vx;
    if (side != 0) {
      vx = side > 0 ? 18 : -18;
      if (side > 4 || side < -4) vx = side > 0 ? 30 : -30;
      plx[p] = x + vx * 8;
    } else {
      vx = (plx[p] - x) >> 4;
      if (vx > 12) vx = 12;
      if (vx < -12) vx = -12;
    }
    pvx[p] += (vx - pvx[p]) >> 2;
    x += pvx[p];
    const int32_t lo = room;
    const int32_t hi = (W << 8) - room;
    if (x < lo) x = lo;
    if (x > hi) x = hi;
    y += v * dir;
    px[p] = x;
    py[p] = y;
    pspin[p] = (pspin[p] + ((pvx[p] * 3) >> 8)) & 255;
    if (y >= 0 && y < (H << 8)) {
      const int gi2 = (y >> 8) * W + (x >> 8);
      const int32_t g = wet[gi2] >> 8;
      if (g > psole[p]) psole[p] += (g - psole[p]) >> 2;
      pstride[p] += v;
      if (pstride[p] >= 1792) {
        pstride[p] -= 1792;
        pfoot[p] ^= 1;
        const int32_t fx = (x >> 8) + (pfoot[p] ? 1 : -1);
        const int32_t fy = (y >> 8) - dir;
        if (fx >= 0 && fx < W && fy >= 0 && fy < H) {
          const int32_t here = wet[fy * W + fx] >> 8;
          if (psole[p] > here + 40) {
            const int32_t a = (psole[p] - here) >> 1;
            wetAt(fx, fy, a);
            wetAt(fx, fy - dir, a >> 1);
            psole[p] -= psole[p] >> 2;
          }
        }
      }
    }
    if (y < -(14 << 8) || y > ((H + 14) << 8)) {
      pon[p] = 0;
      np--;
    }
  }
  listPeople();
  for (int c = 0; c < NG; c++) occ[c] = 0;
  for (int k = 0; k < na; k++) {
    const int p = act[k];
    const int32_t r = roomOf(p);
    int32_t x0 = (px[p] - r) >> 10;
    int32_t x1 = (px[p] + r) >> 10;
    int32_t y0 = (py[p] - r) >> 10;
    int32_t y1 = (py[p] + r) >> 10;
    if (x0 < 0) x0 = 0;
    if (x1 > GW - 1) x1 = GW - 1;
    if (y0 < 0) y0 = 0;
    if (y1 > GH - 1) y1 = GH - 1;
    for (int32_t cy = y0; cy <= y1; cy++)
      for (int32_t cx = x0; cx <= x1; cx++) occ[cy * GW + cx] = 1;
  }
}

static void step() {
  now += STEP;
  showers();
  if (((now / STEP) & 7) == 0) rainGrid();
  people();
  drops();
  dry();
  for (int g = 0; g < NS; g++)
    if (ga[g]) ga[g] = ga[g] >= 5 ? 0 : ga[g] + 1;
}

// the street as it stands when the panel comes on: one shower gone over and the next one well in
static void prefill() {
  for (int k = 0; k < PREFILL; k++) {
    step();
    const int s = last;
    if (nshow >= 2 && son[s] && !hold) {
      int32_t lo, hi;
      spanOf(sdx[s], sdy[s], &lo, &hi);
      if (sfront[s] > lo + (((hi - lo) * 12) >> 4)) break;
    }
  }
  filled = true;
}

static void advance(float dt) {
  if (!ready()) return;
  const float k1 = showersK < -1.0f ? -1.0f : showersK > 1.0f ? 1.0f : showersK;
  const float k2 = crowdK < 0.0f ? 0.0f : crowdK > 4.0f ? 4.0f : crowdK;
  const float k3 = lingerK < -1.0f ? -1.0f : lingerK > 1.0f ? 1.0f : lingerK;
  const float k4 = sunK < -1.0f ? -1.0f : sunK > 1.0f ? 1.0f : sunK;
  tr += (uint32_t)(dt * 1000000.0f + 0.5f);
  uint32_t msu = tr / 1000u;
  if (msu > 100u) msu = 100u;
  tr -= (tr / 1000u) * 1000u;
  const int32_t ms = (int32_t)msu;
  const int32_t t1 = PFMath::ifloor(k1 * 4096.0f);
  const int32_t t2 = PFMath::ifloor(k2 * 4096.0f);
  const int32_t t3 = PFMath::ifloor(k3 * 4096.0f);
  const int32_t t4 = PFMath::ifloor(k4 * 4096.0f);
  if (first) {
    first = false;
    k1s = t1;
    k2s = t2;
    k3s = t3;
    k4s = t4;
  } else {
    k1s += ((t1 - k1s) * ms) / 300;
    k2s = t2;
    k3s += ((t3 - k3s) * ms) / 300;
    k4s += ((t4 - k4s) * ms) / 300;
  }
  if (!filled) prefill();
  acc += ms;
  while (acc >= STEP) {
    acc -= STEP;
    step();
  }
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &showersK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &crowdK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &lingerK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &sunK, -1.0f, 1.0f, 2.0f / 48.0f);
  advance(dt);
}

// ---- drawing --------------------------------------------------------------------

static int32_t LG = 0, LWR = 0, LWB = 0, SHX = 0, SHY = 0, SHA = 0, LA = 0, LK = 0;
static uint8_t LRR[6 * 256];
static uint8_t LRG[6 * 256];
static uint8_t LRB[6 * 256];
static int32_t SKR = 0, SKG = 0, SKB = 0;
static int32_t LKEY = -1;  // the light the tables were made for
static inline int32_t lit8(int32_t v) { return v < 8 ? 8 : v > 247 ? 247 : v; }

static void light() {
  const int32_t k4 = k4s;
  int32_t sun = k4 <= -1200 ? 0 : ((k4 + 1200) * 256) / 5296;
  const int32_t thin = k4 > 0 ? (k4 * 150) >> 12 : 0;
  sun = (sun * (256 - ((cloud * (256 - thin)) >> 8))) >> 8;
  const int32_t sky = noise1(seed ^ 0x7f4a7c15u, now, 9) - 128;
  LG = 212 + (((k4 + 4096) * 20) >> 12) + ((sun * 30) >> 8) - ((cloud * 40) >> 8) + ((sky * 44) >> 8);
  LWR = ((sun * 14) >> 8) + ((sky * 6) >> 8);
  LWB = ((sun * 16) >> 8) - ((cloud * 12) >> 8);
  SHX = 3 * sun;
  SHY = 4 * sun;
  SHA = (sun * 150) >> 8;
  if (SHA < 24) SHA = 0;
  LA = 160;
  LK = 70 + ((sun * 90) >> 8);
  const int32_t key = (LG << 12) | ((LWR + 32) << 6) | (LWB + 32);
  if (key == LKEY) return;
  LKEY = key;
  for (int j = 0; j < 6 * 256; j++) {
    LRR[j] = (uint8_t)lit8(((RR[j] * LG) >> 8) + LWR);
    LRG[j] = (uint8_t)lit8((RG[j] * LG) >> 8);
    LRB[j] = (uint8_t)lit8(((RB[j] * LG) >> 8) - LWB);
  }
  SKR = lit8(((150 * LG) >> 8) + LWR);
  SKG = lit8((160 * LG) >> 8);
  SKB = lit8(((174 * LG) >> 8) - LWB);
}

static void cover() {
  for (int i = 0; i < N; i++) own[i] = shd[i] = 0;
  for (int k = 0; k < na; k++) {
    const int p = act[k];
    const int32_t cx = px[p];
    const int32_t cy = py[p];
    const int32_t r = roomOf(p);
    const int32_t r2 = r * r;
    const int32_t r4 = r >> 4;
    prad[p] = r;
    pinv[p] = (1 << 24) / (r4 * r4);
    const int32_t xa = (cx - r) >> 8;
    const int32_t xb = (cx + r) >> 8;
    const int32_t ya = (cy - r) >> 8;
    const int32_t yb = (cy + r) >> 8;
    const bool umb = r > BODY;
    const int32_t yEnd = yb > H - 1 ? H - 1 : yb;
    const int32_t xEnd = xb > W - 1 ? W - 1 : xb;
    for (int32_t y = ya < 0 ? 0 : ya; y <= yEnd; y++) {
      const int32_t dy = (y << 8) + 128 - cy;
      for (int32_t x = xa < 0 ? 0 : xa; x <= xEnd; x++) {
        const int32_t dx = (x << 8) + 128 - cx;
        int32_t d2 = dx * dx + dy * dy;
        if (!umb) d2 = dx * dx + ((dy * dy * 5) >> 1);
        if (d2 >= r2) continue;
        const int i = y * W + x;
        const int o = own[i];
        if (o == 0 || pht[o - 1] < pht[p] || (pht[o - 1] == pht[p] && o - 1 < p)) own[i] = (uint8_t)(p + 1);
      }
    }
    if (SHA > 0) {
      const int32_t sx = cx + SHX * (umb ? 7 : 4);
      const int32_t sy = cy + SHY * (umb ? 7 : 4);
      const int32_t rs2 = r + 192;
      const int32_t xs = (sx - rs2) >> 8;
      const int32_t xe = (sx + rs2) >> 8;
      const int32_t ys = (sy - rs2) >> 8;
      const int32_t ye = (sy + rs2) >> 8;
      const int32_t in2 = (r - 192) * (r - 192);
      const int32_t out2 = rs2 * rs2;
      const int32_t yE = ye > H - 1 ? H - 1 : ye;
      const int32_t xE = xe > W - 1 ? W - 1 : xe;
      for (int32_t y = ys < 0 ? 0 : ys; y <= yE; y++) {
        const int32_t dy = (y << 8) + 128 - sy;
        for (int32_t x = xs < 0 ? 0 : xs; x <= xE; x++) {
          const int32_t dx = (x << 8) + 128 - sx;
          const int32_t d2 = dx * dx + dy * dy;
          if (d2 >= out2) continue;
          int32_t a = SHA;
          if (d2 > in2) a = (a * ((out2 - d2) >> 8)) / ((out2 - in2) >> 8);
          const int i = y * W + x;
          if (a > shd[i]) shd[i] = (uint8_t)a;
        }
      }
    }
  }
  for (int i = 0; i < N; i++) spk[i] = 0;
  for (int g = 0; g < NS; g++) {
    if (!ga[g]) continue;
    const int i = gy[g] * W + gx[g];
    const int32_t a = 200 - ga[g] * 36;
    if (a > spk[i]) spk[i] = (uint8_t)a;
  }
}

static int32_t OR_ = 0, OG_ = 0, OB_ = 0;

static inline void ground(int i) {
  const int32_t w = wet[i] >> 8;
  const int j = MAT[i] * 256 + w;
  const int32_t tx = TX[i];
  int32_t r = LRR[j] + tx;
  int32_t g = LRG[j] + tx;
  int32_t b = LRB[j] + tx;
  const int32_t low = LOW[i];
  if (low && w > 200) {
    const int32_t a = ((w - 200) * low) >> 6;
    const int32_t s = a > 200 ? 200 : a;
    r += ((SKR - r) * s) >> 8;
    g += ((SKG - g) * s) >> 8;
    b += ((SKB - b) * s) >> 8;
  }
  const int32_t sh = shd[i];
  if (sh) {
    r = (r * (256 - sh)) >> 8;
    g = (g * (256 - sh)) >> 8;
    b = (b * (256 - sh + (sh >> 3))) >> 8;
  }
  OR_ = r;
  OG_ = g;
  OB_ = b;
}

static void figure(int p, int32_t x, int32_t y, int i) {
  const int32_t dx = (x << 8) + 128 - px[p];
  const int32_t dy = (y << 8) + 128 - py[p];
  const int32_t r = prad[p];
  if (r <= BODY) {
    const int32_t d2 = dx * dx + dy * dy;
    if (d2 < 340 * 340) {
      OR_ = HR[phair[p]];
      OG_ = HG[phair[p]];
      OB_ = HB[phair[p]];
      return;
    }
    const int c = pcoat[p];
    const int32_t lit = 220 + ((dx * -20) >> 9) + ((dy * -20) >> 9);
    OR_ = (CR[c] * lit) >> 8;
    OG_ = (CG[c] * lit) >> 8;
    OB_ = (CB[c] * lit) >> 8;
    return;
  }
  const int u = pcol[p];
  const int32_t dx4 = dx >> 4;
  const int32_t dy4 = dy >> 4;
  const int32_t d2 = dx4 * dx4 + dy4 * dy4;
  const int32_t t = (d2 * pinv[p]) >> 16;
  int32_t ax = (dx4 + 128) >> 2;
  int32_t ay = (dy4 + 128) >> 2;
  if (ax < 0) ax = 0;
  if (ax > 63) ax = 63;
  if (ay < 0) ay = 0;
  if (ay > 63) ay = 63;
  const int32_t a = ANG[ay * 64 + ax];
  const int32_t gav = ((a - pspin[p]) * 8) & 255;
  const int32_t gore = (((a - pspin[p]) & 255) * 8) >> 8;
  const int32_t cosv = SIN[((((a - LA) & 255) << 2) + 256) & 1023];
  int32_t lit = 232 + (((cosv >> 6) * ((LK * t) >> 8)) >> 8);
  const int32_t across = gav < 128 ? gav : 255 - gav;
  if (across < 14) lit -= 46 - across * 2;
  else lit += (across - 64) >> 3;
  if (t > 232) lit -= 30;
  if (t < 4) lit = 120;
  if (u == NU - 1) {
    const int j = MAT[i] * 256 + (wet[i] >> 8);
    OR_ = RR[j] + TX[i];
    OG_ = RG[j] + TX[i];
    OB_ = RB[j] + TX[i];
    if (dx * dx + dy * dy < 360 * 360) {
      OR_ = HR[phair[p]];
      OG_ = HG[phair[p]];
      OB_ = HB[phair[p]];
    }
    const int32_t k = across < 14 || t > 232 ? 120 : 40;
    OR_ += ((236 - OR_) * k) >> 8;
    OG_ += ((238 - OG_) * k) >> 8;
    OB_ += ((240 - OB_) * k) >> 8;
    return;
  }
  const int32_t two = gore & 1;
  int32_t rr = two ? U2R[u] : UR[u];
  int32_t gg = two ? U2G[u] : UG[u];
  int32_t bb = two ? U2B[u] : UB[u];
  if (lit < 0) lit = 0;
  rr = (rr * lit) >> 8;
  gg = (gg * lit) >> 8;
  bb = (bb * lit) >> 8;
  int32_t sh = cosv > 0 ? ((cosv >> 6) * t) >> 8 : 0;
  if (across < 14) sh >>= 1;
  sh = (sh * 110) >> 8;
  if (t > 168 && t <= 232) sh += 40;
  OR_ = rr + sh;
  OG_ = gg + sh + (sh >> 4);
  OB_ = bb + sh + (sh >> 3);
}

void draw() {
  // a 64x128 frame on the 128x64 panel is rotated, and setFrame clears it
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!ready()) {
    PFCanvas::present();
    return;
  }
  if (!filled) advance(0.0f);
  light();
  cover();
  for (int32_t y = 0; y < H; y++) {
    for (int32_t x = 0; x < W; x++) {
      const int i = y * W + x;
      const int o = own[i];
      if (!o) {
        ground(i);
        PFCanvas::setPixel(x, y, (uint8_t)OR_, (uint8_t)OG_, (uint8_t)OB_);
        continue;
      }
      figure(o - 1, x, y, i);
      int32_t r = OR_;
      int32_t g = OG_;
      int32_t b = OB_;
      const int32_t s = spk[i];
      if (s) {
        r += ((250 - r) * s) >> 8;
        g += ((250 - g) * s) >> 8;
        b += ((252 - b) * s) >> 8;
      }
      r = ((r * LG) >> 8) + LWR;
      g = (g * LG) >> 8;
      b = ((b * LG) >> 8) - LWB;
      PFCanvas::setPixel(x, y, (uint8_t)(r < 0 ? 0 : r > 255 ? 255 : r), (uint8_t)(g < 0 ? 0 : g > 255 ? 255 : g),
                         (uint8_t)(b < 0 ? 0 : b > 255 ? 255 : b));
    }
  }
  PFCanvas::present();
}
}  // namespace RainShadows
