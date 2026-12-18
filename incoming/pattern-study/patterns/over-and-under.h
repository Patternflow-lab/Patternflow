// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Over and Under
// Author:  patternflow-lab
// Lineage: the plaited maypole (ribbon dances round a pole, England, from the 1830s); original, pattern round 604
// Twin:    incoming/pattern-study/patterns/over-and-under.js (the JavaScript is the source of truth)
//
// The device's copy of Over and Under, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer. setup() builds a sine of 4096 steps, the
// angle, light and depth of each of the pole's 16 columns, the sky by row
// and the cloud noise, and takes 79 KB from the heap there: the sleeve's
// record (128 rows of 64 steps round the pole), the cloud noise, a depth
// buffer, the share of each LED a ribbon's edge covers, and a frame. A tick
// moves the two rings, and when the line where the ribbons leave the pole
// crosses a row it lays that row of the sleeve, 64 steps each finding the
// nearest ribbon of either ring. A frame paints the pole from the sleeve,
// walks each ribbon in ten straight pieces, one row or column at a time,
// four LEDs across with the outer two weighted by how much the ribbon
// covers them, stamps the dancers, and fills what is left with the sky,
// mixing it under the edges. No libm call runs after setup().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace OverAndUnder {
const char* NAME = "Over and Under";
const char* const KNOB_LABELS[4] = {"Figure", "Dancers", "Ring", "Breeze"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = 64, H = 128;
constexpr int32_t TICK = 16667;
constexpr int32_t WARM = 2400;
constexpr int32_t CX = 32;
constexpr int32_t PR = 8;
constexpr int32_t GY = 108;
constexpr int32_t TOP = 12;
constexpr int32_t HZ = 90;
constexpr int32_t HANDH = 11 << 8;
constexpr int32_t NA = 64;
constexpr int32_t NS = 10;
constexpr int32_t LIFT = 24;
constexpr int32_t OMEGA = 11651;
constexpr int32_t K_WIND[3] = {40, 26, 18};
constexpr int32_t LOWMIN = 64, LOWSPAN = 26;
constexpr int32_t K_RING[3] = {12 << 8, 24 << 8, 34 << 8};
constexpr int32_t RIN = (PR + 4) << 8;
constexpr int32_t SLACK = 128;
constexpr int32_t K_BOW[3] = {0, 5 << 8, 11 << 8};
constexpr int32_t K_SAG[3] = {1600, 700, 300};
constexpr int32_t K_FLAP[3] = {40, 400, 1500};
constexpr int32_t K_CLOUD[3] = {168, 100, 76};
constexpr int32_t K_DRIFT[3] = {1, 4, 12};
constexpr int32_t K_FLV[3] = {500, 820, 1300};
constexpr int32_t LIGHT = 1851;
constexpr int32_t GLOW = 2475;
constexpr int32_t WEATHER = 2883, WCUT = 18;
constexpr int32_t CW = 256;
constexpr int32_t COUNT[5] = {4, 6, 8, 12, 16};
constexpr int32_t REL = 24 << 24;
constexpr int32_t SWN = 150;
constexpr int32_t EMPTY = -32768;
constexpr int32_t ACROSS[4] = {256, 236, 204, 150};

constexpr int32_t COL[16][3] = {
    {236, 30, 46},  {255, 192, 30},  {255, 110, 20}, {255, 120, 170}, {200, 24, 100}, {255, 224, 140},
    {236, 70, 20},  {255, 160, 90},  {30, 90, 255},  {240, 242, 236}, {20, 200, 210}, {140, 60, 240},
    {40, 190, 80},  {170, 214, 255}, {60, 50, 200},  {120, 220, 170},
};

static int16_t SN[4097];
static int32_t PA[2 * PR], PSH[2 * PR], PZ[2 * PR], PO[2 * PR];
static int32_t BOW[NS + 1];
static int16_t SKY[HZ * 6];
static int32_t BAND[HZ];
static int32_t GLW[HZ];
static int32_t YB[HZ];
static int32_t HEDGE[W];
static uint8_t GT[W * (H - HZ)];
static int32_t SMOOTH[SWN + 1];
static int32_t ROW[H * 3];
static int32_t RX[NS + 1], RY[NS + 1], RZ[NS + 1];
static uint8_t* CT = nullptr;   // CW * HZ
static uint8_t* TEX = nullptr;  // H * NA
static int16_t* ZB = nullptr;   // W * H
static uint8_t* AL = nullptr;   // W * H
static uint8_t* FB = nullptr;   // W * H * 3
static bool tablesBuilt = false;

// the dance
static int32_t init = 0, accu = 0;
static uint32_t rs = 1;
static int32_t fv = 0, nkv = 2, rv = 0, bv = 0, n = 8, m = 4;
static int32_t thA = 0, rel = 0, vA = 0, vB = 0, run = 1, dirA = 1;
static int32_t off[16], flip[16], slipT = 0;
static int32_t wrap = TOP << 16, baked = TOP, low = 80, phase = 0, rest = 0;
static int32_t ord[16], swA = -1, swB = -1, swT = 0, swaps = 0;
static int32_t gust = 0, gT = 0, psi = 0, dpsi = 0, flp = 0, tw = 0, cs = 0, cs2 = 0, wc = 0, wp = 0, warm = 128, lp = 0, gp = 0, step = 0;

float figureK = 0.0f, dancersK = 2.0f, ringK = 0.0f, breezeK = 0.06f;  // where the Lab opens them

static inline int32_t sinQ(int32_t a) {
  a &= 65535;
  const int32_t i = a >> 4;
  return SN[i] + (((SN[i + 1] - SN[i]) * (a & 15)) >> 4);
}
static inline int32_t cosQ(int32_t a) { return sinQ(a + 16384); }

static inline int32_t at3(const int32_t* A, int32_t v) {
  return v < 0 ? A[0] + (((A[1] - A[0]) * (v + 256)) >> 8) : A[1] + (((A[2] - A[1]) * v) >> 8);
}

// the JavaScript's hash, signed as its last xor leaves it
static inline int32_t hash(int32_t i) {
  uint32_t h = (uint32_t)(i + 7919) * 2654435761u;
  h ^= h >> 13;
  h = h * 1274126177u;
  h ^= h >> 16;
  return (int32_t)h;
}

static inline int32_t lat(int32_t cx, int32_t cy, int32_t sx, int32_t sy) {
  return hash((cy & (sy - 1)) * 977 + (cx & (sx - 1)) * 131 + sx) & 255;
}
static int32_t oct(int32_t x, int32_t y, int32_t cw, int32_t ch) {
  const int32_t sx = CW / cw, sy = 64;
  const int32_t gx = x / cw, gy = y / ch;
  const int32_t fx = ((x - gx * cw) * 256) / cw, fy = ((y - gy * ch) * 256) / ch;
  const int32_t a = lat(gx, gy, sx, sy), b = lat(gx + 1, gy, sx, sy), c = lat(gx, gy + 1, sx, sy), d = lat(gx + 1, gy + 1, sx, sy);
  const int32_t ab = a + (((b - a) * fx) >> 8), cd = c + (((d - c) * fx) >> 8);
  return ab + (((cd - ab) * fy) >> 8);
}

static void tables() {
  if (tablesBuilt) return;
  if (!CT) CT = (uint8_t*)PFMem::alloc(CW * HZ);
  if (!TEX) TEX = (uint8_t*)PFMem::alloc(H * NA);
  if (!ZB) ZB = (int16_t*)PFMem::alloc(W * H * sizeof(int16_t));
  if (!AL) AL = (uint8_t*)PFMem::alloc(W * H);
  if (!FB) FB = (uint8_t*)PFMem::alloc(W * H * 3);
  if (!CT || !TEX || !ZB || !AL || !FB) return;
  tablesBuilt = true;
  for (int32_t i = 0; i < 2048; i++) {
    const int64_t v = (int64_t)i * (2048 - i);
    const int32_t q = (int32_t)((v * 65536) / (5242880 - v));
    SN[i] = (int16_t)q;
    SN[i + 2048] = (int16_t)(-q);
  }
  SN[4096] = SN[0];
  for (int32_t c = 0; c < 2 * PR; c++) {
    const int32_t want = (2 * c + 1 - 2 * PR) * 16384;
    int32_t best = -16384, bd = 1 << 30;
    for (int32_t a = -16384; a <= 16384; a += 4) {
      const int32_t d = sinQ(a) * 2 * PR - want;
      const int32_t ad = d < 0 ? -d : d;
      if (ad < bd) {
        bd = ad;
        best = a;
      }
    }
    PA[c] = best;
    const int32_t lit = cosQ(best + 7900);
    PSH[c] = 96 + (((lit > 0 ? lit : 0) * 160) >> 14);
    PZ[c] = (PR * 256 * cosQ(best)) >> 14;
    PO[c] = (PR * 256 - PZ[c] + 256) >> 9;
  }
  for (int32_t i = 0; i <= NS; i++) BOW[i] = (1024 * i * (NS - i)) / (NS * NS);
  for (int32_t y = 0; y < HZ; y++) {
    int32_t r, g, b, r2, g2, b2;
    if (y < 56) {
      const int32_t t = (y * 256) / 56;
      r = 2 + ((12 * t) >> 8);
      g = 4 + ((24 * t) >> 8);
      b = 18 + ((40 * t) >> 8);
      r2 = 8 + ((30 * t) >> 8);
      g2 = 3 + ((14 * t) >> 8);
      b2 = 16 + ((34 * t) >> 8);
    } else {
      const int32_t t = ((y - 56) * 256) / (HZ - 56), tt = (t * t) >> 8;
      r = 14 + ((130 * tt) >> 8);
      g = 28 + ((44 * tt) >> 8);
      b = 58 - ((20 * tt) >> 8);
      r2 = 30 + ((186 * tt) >> 8);
      g2 = 16 + ((44 * tt) >> 8);
      b2 = 50 - ((30 * tt) >> 8);
    }
    int16_t* q = SKY + y * 6;
    q[0] = (int16_t)r;
    q[1] = (int16_t)g;
    q[2] = (int16_t)b;
    q[3] = (int16_t)r2;
    q[4] = (int16_t)g2;
    q[5] = (int16_t)b2;
    GLW[y] = y < 56 ? 0 : ((y - 56) * 256) / (HZ - 56);
  }
  for (int32_t y = 0; y < HZ; y++)
    BAND[y] = y < 8 ? 0 : y > 74 ? 0 : y < 22 ? ((y - 8) * 1024) / 14 : y > 58 ? ((74 - y) * 1024) / 16 : 1024;
  for (int32_t y = 0; y < HZ; y++) YB[y] = (HZ - 1 - y) * CW;
  for (int32_t y = 0; y < HZ; y++)
    for (int32_t x = 0; x < CW; x++)
      CT[y * CW + x] = (uint8_t)((oct(x, y, 32, 12) * 2 + oct(x + 7, y + 3, 16, 6) + oct(x + 3, y + 1, 8, 3)) >> 2);
  for (int32_t x = 0; x < W; x++) {
    const int32_t a = hash(x >> 2) & 7, b = hash((x >> 2) + 1) & 7;
    HEDGE[x] = 2 + ((a * (4 - (x & 3)) + b * (x & 3)) >> 2);
  }
  for (int32_t i = 0; i < W * (H - HZ); i++) GT[i] = (uint8_t)(hash(i + 4001) & 15);
  for (int32_t i = 0; i <= SWN; i++) {
    const int32_t t = (i * 256) / SWN;
    SMOOTH[SWN - i] = (t * t * (768 - 2 * t)) >> 16;
  }
}

static inline uint32_t rnd32() { return esp_random(); }
static inline uint32_t rnd() {
  uint32_t x = rs;
  x ^= x << 13;
  x ^= x >> 17;
  x ^= x << 5;
  rs = x;
  return rs;
}
static inline int32_t rndi(int32_t k) { return (int32_t)(((rnd() >> 16) * (uint32_t)k) >> 16); }

// the colour of dancer k's ribbon: ring A takes the warm eight, ring B the cool eight
static inline int32_t colOf(int32_t k) { return ((k & 1) << 3) | ord[((k & 1) << 3) | (k >> 1)]; }
static inline int32_t thB() { return (thA - rel) & 0xffffff; }
static inline int32_t place(int32_t k) {
  return (k & 1) == 0 ? (thA >> 8) + ((k >> 1) * 65536) / m : (thB() >> 8) + ((2 * (k >> 1) + 1) * 32768) / m;
}
static int32_t angleOf(int32_t k) {
  int32_t a = place(k);
  if (swT > 0 && (k == swA || k == swB)) {
    const int32_t o = k == swA ? swB : swA;
    const int32_t b = place(o);
    const int32_t d = ((b - a + 32768) & 65535) - 32768;
    const int32_t e = SMOOTH[swT];
    a += (d * e) >> 8;
  }
  return a & 65535;
}

// a row of the sleeve, laid from where the dancers are now
static void bake(int32_t y) {
  const int32_t hw = 23593 / m;
  const int32_t ta = thA >> 8, tb = thB() >> 8;
  const int32_t U = (rel >> 8) * m, n0 = U >> 16;
  uint8_t* row = TEX + y * NA;
  for (int32_t a = 0; a < NA; a++) {
    const int32_t phi = a * 1024 + 512;
    const int32_t dA = (phi - ta) & 65535, i = (int32_t)(((uint32_t)(dA * m + 32768) >> 16) % (uint32_t)m);
    int32_t eA = ((dA - (i * 65536) / m + 32768) & 65535) - 32768;
    eA = eA < 0 ? -eA : eA;
    const int32_t dB = (phi - tb) & 65535, j = (int32_t)(((uint32_t)(dB * m) >> 16) % (uint32_t)m);
    int32_t eB = ((dB - ((2 * j + 1) * 32768) / m + 32768) & 65535) - 32768;
    eB = eB < 0 ? -eB : eB;
    int32_t best = -1, bd = 0;
    if (eA < hw && eB < hw) {
      int32_t d = (((j - i - n0) % m) + m) % m;
      if (2 * d > m) d -= m;
      const int32_t nc = (((n0 + d) % 24) + 24) % 24;
      bool top = ((nc / run) & 1) == 0;
      if (flip[2 * i] > 0) top = !top;
      if (flip[2 * j + 1] > 0) top = !top;
      best = top ? 2 * i : 2 * j + 1;
      bd = top ? eA : eB;
    } else if (eA < hw) {
      best = 2 * i;
      bd = eA;
    } else if (eB < hw) {
      best = 2 * j + 1;
      bd = eB;
    }
    if (best < 0) {
      row[a] = 0;
      continue;
    }
    const int32_t id = colOf(best) + 1;
    const int32_t up = y > TOP ? (row[a - NA] & 31) : id;
    row[a] = (uint8_t)(id | (((bd * 4) / hw) << 5) | (up != id ? 128 : 0));
  }
}

static void startDance() {
  phase = 0;
  dirA = rndi(2) ? 1 : -1;
  low = LOWMIN + rndi(LOWSPAN);
}

static void tick() {
  int32_t tA = 0, tB = 0, rn = 1;
  const int32_t bWay = fv <= 0 ? -256 - 2 * fv : -256;
  if (fv > 0) rn = 1 + ((fv * 3 - 1) >> 8);
  run = rn;
  if (phase == 0) {
    tA = dirA * OMEGA;
    tB = (dirA * OMEGA * bWay) >> 8;
  } else if (phase == 1) {
    tA = -dirA * OMEGA;
    tB = -((dirA * OMEGA * bWay) >> 8);
  }
  vA += (tA - vA) >> 6;
  vB += (tB - vB) >> 6;
  thA = (thA + vA) & 0xffffff;
  const int32_t rl = vA - vB;
  rel += rl;
  if (rel < 0)
    rel += REL;
  else if (rel >= REL)
    rel -= REL;
  const int32_t ar = rl < 0 ? -rl : rl;
  int32_t amp = (ar * 256) / OMEGA;
  if (amp > 256) amp = 256;
  const int32_t X = (rel >> 8) * m - rn * 32768 + rn * 131072;
  const int32_t tOff = (cosQ(X / (2 * rn)) * amp) >> 14;
  for (int32_t k = 0; k < n; k++) {
    int32_t t = (k & 1) == 0 ? tOff : -tOff;
    if (flip[k] > 0) {
      t = -t;
      flip[k]--;
    }
    off[k] += (t - off[k]) >> 4;
  }
  if (phase == 0 && --slipT <= 0) {
    flip[rndi(n)] = 150;
    slipT = 1800 + rndi(3600);
  }
  wrap += (vA * dirA * at3(K_WIND, fv)) >> 8;
  if (wrap < (TOP << 16)) wrap = TOP << 16;
  if (wrap > (100 << 16)) wrap = 100 << 16;
  const int32_t wr = wrap >> 16;
  while (baked < wr) {
    bake(baked);
    baked++;
  }
  while (baked > wr) {
    baked--;
    memset(TEX + baked * NA, 0, NA);
  }
  if (phase == 0 && wr >= low - ((at3(K_RING, rv) - RIN) >> 9)) {
    phase = 1;
  } else if (phase == 1 && wr <= TOP) {
    phase = 2;
    rest = 360 + rndi(240);
    swaps = 1 + rndi(3);
  } else if (phase == 2) {
    if (swT > 0) {
      if (--swT == 0) {
        const int32_t ia = ((swA & 1) << 3) | (swA >> 1), ib = ((swB & 1) << 3) | (swB >> 1);
        const int32_t c = ord[ia];
        ord[ia] = ord[ib];
        ord[ib] = c;
        swA = swB = -1;
      }
    } else if (swaps > 0 && rest < 420) {
      swaps--;
      swA = rndi(n);
      swB = (swA + 2) % n;
      swT = SWN;
    }
    if (--rest <= 0 && swT == 0) startDance();
  }
  if (--gT <= 0) {
    gust = 140 + rndi(116);
    gT = 240 + rndi(600);
  }
  gust -= (gust + 63) >> 7;
  if (rndi(400) == 0) dpsi = rndi(9) - 4;
  psi += dpsi;
  if (psi > 9000) psi = 9000;
  if (psi < -9000) psi = -9000;
  flp = (flp + at3(K_FLV, bv) + ((gust * 3) >> 2)) & 65535;
  tw = (tw + 311) & 65535;
  const int32_t dr = at3(K_DRIFT, bv);
  cs = (cs + dr + (gust >> 5)) & (CW * 256 - 1);
  cs2 = (cs2 + ((dr * 5) >> 3) + 1) & (CW * 256 - 1);
  wp = (wp + WEATHER) & 0xffffff;
  wc = (sinQ(wp >> 8) * WCUT) >> 14;
  gp = (gp + GLOW) & 0xffffff;
  lp = (lp + LIGHT) & 0xffffff;
  warm = 128 + ((sinQ(lp >> 8) * 116) >> 14);
  step = (step + 1600) & 65535;
}

static void count(int32_t nk) {
  nkv = nk;
  n = COUNT[nk];
  m = n >> 1;
}

void setup() { tables(); }

static int32_t knob256(float v, int32_t lo, int32_t hi) {
  const int32_t k = PFMath::ifloor(v * 256.0f);
  return k < lo ? lo : k > hi ? hi : k;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &figureK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &dancersK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &ringK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &breezeK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!tablesBuilt) return;
  fv = knob256(figureK, -256, 256);
  int32_t nk = (knob256(dancersK, 0, 1024) + 128) >> 8;
  if (nk > 4) nk = 4;
  rv = knob256(ringK, -256, 256);
  bv = knob256(breezeK, -256, 256);
  if (!init) {
    init = 1;
    rs = rnd32() | 1u;
    rs ^= rnd32() & 0xffff0000u;
    if (rs == 0) rs = 1;
    for (int32_t i = 0; i < 16; i++) ord[i] = i & 7;
    for (int32_t g = 0; g < 16; g += 8)
      for (int32_t i = 7; i > 0; i--) {
        const int32_t j = rndi(i + 1);
        const int32_t c = ord[g + i];
        ord[g + i] = ord[g + j];
        ord[g + j] = c;
      }
    count(nk);
    thA = (int32_t)(rnd() & 0xffffffu);
    rel = (int32_t)(rnd() & 0xffffffu);
    psi = rndi(8000) - 4000;
    gT = 60 + rndi(300);
    slipT = 600 + rndi(2400);
    cs = rndi(CW) << 8;
    cs2 = rndi(CW) << 8;
    wp = (int32_t)(rnd() & 0xffffffu);
    gp = (int32_t)(rnd() & 0xffffffu);
    lp = (int32_t)(rnd() & 0xffffffu);
    startDance();
    for (int32_t t = 0; t < WARM; t++) tick();
  }
  if (nk != nkv) count(nk);
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  accu += us;
  while (accu >= TICK) {
    accu -= TICK;
    tick();
  }
}

// ---- the picture ----

static inline void put(int32_t x, int32_t y, int32_t z, int32_t r, int32_t g, int32_t b) {
  if (x < 0 || x >= W || y < 0 || y >= H) return;
  const int32_t p = y * W + x;
  if (z <= ZB[p]) return;
  ZB[p] = (int16_t)z;
  AL[p] = 0;
  uint8_t* q = FB + p * 3;
  q[0] = (uint8_t)r;
  q[1] = (uint8_t)g;
  q[2] = (uint8_t)b;
}

// the edge of a ribbon, covering a of the LED in 256ths
static inline void edge(int32_t x, int32_t y, int32_t z, int32_t r, int32_t g, int32_t b, int32_t a) {
  if (a >= 256) {
    put(x, y, z, r, g, b);
    return;
  }
  if (a <= 0 || x < 0 || x >= W || y < 0 || y >= H) return;
  const int32_t p = y * W + x;
  if (z <= ZB[p]) return;
  uint8_t* q = FB + p * 3;
  if (ZB[p] == (int16_t)EMPTY) {
    AL[p] = (uint8_t)a;
    q[0] = (uint8_t)r;
    q[1] = (uint8_t)g;
    q[2] = (uint8_t)b;
  } else {
    q[0] = (uint8_t)(q[0] + (((r - q[0]) * a) >> 8));
    q[1] = (uint8_t)(q[1] + (((g - q[1]) * a) >> 8));
    q[2] = (uint8_t)(q[2] + (((b - q[2]) * a) >> 8));
  }
  ZB[p] = (int16_t)z;
}

// a ribbon three LEDs across laid at c (Q8) along a row or a column
static inline void across(int32_t c, int32_t w, bool horiz, int32_t z, int32_t r1, int32_t g1, int32_t b1, int32_t r0, int32_t g0,
                          int32_t b0, int32_t r2, int32_t g2, int32_t b2) {
  const int32_t L = c - 384, l = L >> 8, f = L & 255, e = 256 - f;
  const int32_t ra = (r1 * f + r0 * e) >> 8, ga = (g1 * f + g0 * e) >> 8, ba = (b1 * f + b0 * e) >> 8;
  const int32_t rb = (r0 * f + r2 * e) >> 8, gb = (g0 * f + g2 * e) >> 8, bb = (b0 * f + b2 * e) >> 8;
  if (horiz) {
    edge(l, w, z, r1, g1, b1, e);
    put(l + 1, w, z, ra, ga, ba);
    put(l + 2, w, z, rb, gb, bb);
    edge(l + 3, w, z, r2, g2, b2, f);
  } else {
    edge(w, l, z, r1, g1, b1, e);
    put(w, l + 1, z, ra, ga, ba);
    put(w, l + 2, z, rb, gb, bb);
    edge(w, l + 3, z, r2, g2, b2, f);
  }
}

// one ribbon from where it leaves the pole to the dancer's hand
static void ribbon(int32_t k, int32_t a, int32_t r, int32_t hy, int32_t wx, int32_t wz, int32_t flap, int32_t sag) {
  const int32_t sa = sinQ(a), ca = cosQ(a);
  const int32_t wy = wrap >> 8;
  const int32_t x0 = (PR * 256 * sa) >> 14, z0 = (PR * 256 * ca) >> 14;
  const int32_t y0 = wy + ((z0 - PR * 256) >> 1);
  const int32_t x1 = (r * sa) >> 14, z1 = (r * ca) >> 14;
  const int32_t y1 = (GY << 8) - hy + (z1 >> 1);
  const int32_t* col = COL[colOf(k)];
  const int32_t back = ca < 0 ? 200 : 256;
  for (int32_t i = 0; i <= NS; i++) {
    const int32_t b = BOW[i];
    const int32_t f = (sinQ(flp + i * 5200 + k * 9973) * flap) >> 14;
    const int32_t dx = ((wx * b) >> 8) + ((f * b) >> 8);
    const int32_t dz = (wz * b) >> 8;
    const int32_t lx = x0 + ((x1 - x0) * i) / NS;
    const int32_t lz = z0 + ((z1 - z0) * i) / NS;
    RX[i] = (CX << 8) + lx + dx;
    RZ[i] = lz + dz;
    RY[i] = y0 + ((y1 - y0) * i) / NS + ((sag * b) >> 8) + ((RZ[i] - lz) >> 1) + ((f * b) >> 10);
  }
  for (int32_t i = 0; i < NS; i++) {
    const int32_t ax = RX[i], ay = RY[i], az = RZ[i];
    const int32_t dx = RX[i + 1] - ax, dy = RY[i + 1] - ay, dz = RZ[i + 1] - az;
    const int32_t adx = dx < 0 ? -dx : dx, ady = dy < 0 ? -dy : dy;
    if (ady == 0 && adx == 0) continue;
    const bool steep = ady >= adx;
    const int32_t gl = sinQ(tw + i * 6100 + k * 23117);
    const int32_t sh = ((150 + (((gl > 0 ? gl : 0) * 106) >> 14)) * back) >> 8;
    const int32_t r0 = (col[0] * sh) >> 8, g0 = (col[1] * sh) >> 8, b0 = (col[2] * sh) >> 8;
    const int32_t r1 = (r0 * 196) >> 8, g1 = (g0 * 196) >> 8, b1 = (b0 * 196) >> 8;
    const int32_t r2 = (r0 * 140) >> 8, g2 = (g0 * 140) >> 8, b2 = (b0 * 140) >> 8;
    if (steep) {
      const int32_t lo = dy < 0 ? ay + dy : ay;
      const int32_t y0 = (lo + 127) >> 8, y1 = ((lo + ady + 127) >> 8) - 1;
      const int32_t kx = (dx * 256) / dy, kz = (dz * 256) / dy;
      for (int32_t py = y0; py <= y1; py++) {
        const int32_t t = py * 256 + 128 - ay;
        const int32_t zz = ((az + ((t * kz) >> 8)) >> 4) + LIFT;
        across(ax + ((t * kx) >> 8), py, true, zz, r1, g1, b1, r0, g0, b0, r2, g2, b2);
      }
    } else {
      const int32_t lo = dx < 0 ? ax + dx : ax;
      const int32_t x0 = (lo + 127) >> 8, x1 = ((lo + adx + 127) >> 8) - 1;
      const int32_t ky = (dy * 256) / dx, kz = (dz * 256) / dx;
      for (int32_t px = x0; px <= x1; px++) {
        const int32_t t = px * 256 + 128 - ax;
        const int32_t zz = ((az + ((t * kz) >> 8)) >> 4) + LIFT;
        across(ay + ((t * ky) >> 8), px, false, zz, r1, g1, b1, r0, g0, b0, r2, g2, b2);
      }
    }
  }
}

// a dancer, feet at (fx, fy), a skirt the colour of their ribbon
constexpr int8_t DR[15][3] = {
    {-1, 1, 0}, {-1, 1, 1}, {-1, 1, 1}, {0, 0, 1}, {-1, 1, 2}, {-2, 2, 2}, {-2, 2, 2}, {-1, 1, 3},
    {-1, 1, 4}, {-2, 2, 4}, {-2, 2, 4}, {-3, 3, 4}, {-3, 3, 5}, {-1, 1, 6}, {-1, 1, 6},
};
constexpr int32_t DCOL[7][3] = {{70, 44, 30}, {214, 168, 128}, {226, 222, 210}, {0, 0, 0}, {0, 0, 0}, {0, 0, 0}, {54, 44, 44}};
constexpr int32_t DSH[7] = {0, 0, 0, 230, 160, 110, 0};
static void dancer(int32_t fx, int32_t fy, int32_t z, const int32_t* col, int32_t stride) {
  for (int32_t i = 0; i < 15; i++) {
    const int32_t y = fy - 16 + i, kind = DR[i][2];
    int32_t r, g, b;
    if (DSH[kind]) {
      r = (col[0] * DSH[kind]) >> 8;
      g = (col[1] * DSH[kind]) >> 8;
      b = (col[2] * DSH[kind]) >> 8;
    } else {
      r = DCOL[kind][0];
      g = DCOL[kind][1];
      b = DCOL[kind][2];
    }
    if (kind == 6) {
      put(fx + DR[i][0], y, z, r, g, b);
      put(fx + DR[i][1], y, z, r, g, b);
    } else {
      for (int32_t x = DR[i][0]; x <= DR[i][1]; x++) put(fx + x, y, z, r, g, b);
    }
  }
  put(stride ? fx + 1 : fx - 1, fy - 1, z, 54, 44, 44);
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!init) {
    for (int y = 0; y < H; y++)
      for (int x = 0; x < W; x++) PFCanvas::setPixel(x, y, 0, 0, 0);
    PFCanvas::present();
    return;
  }
  for (int32_t i = 0; i < W * H; i++) ZB[i] = (int16_t)EMPTY;
  memset(AL, 0, W * H);
  // the pole: the sleeve above the line where the ribbons leave it, paint below
  const int32_t wr = wrap >> 16;
  for (int32_t c = 0; c < 2 * PR; c++) {
    const int32_t x = CX - PR + c, sh = PSH[c], z = PZ[c] >> 4, ai = ((PA[c] & 65535) >> 10) & (NA - 1), po = PO[c];
    const int32_t wr0 = (70 * sh) >> 8, wg0 = (96 * sh) >> 8, wb0 = (70 * sh) >> 8;
    for (int32_t y = 4; y < GY; y++) {
      const int32_t ty = y + po;
      int32_t r = wr0, g = wg0, b = wb0;
      if (ty >= TOP && ty < wr) {
        const int32_t v = TEX[ty * NA + ai];
        if (v) {
          const int32_t* cc = COL[(v & 31) - 1];
          const int32_t e = (ACROSS[(v >> 5) & 3] * ((v & 128) ? 150 : 256)) >> 8, k = (sh * e) >> 8;
          r = (cc[0] * k) >> 8;
          g = (cc[1] * k) >> 8;
          b = (cc[2] * k) >> 8;
        }
      } else if (ty == wr && ty > TOP) {
        r = (r * 160) >> 8;
        g = (g * 160) >> 8;
        b = (b * 160) >> 8;
      }
      put(x, y, z, r, g, b);
    }
  }
  // the gilt top and the garland
  put(31, 2, 200, 255, 214, 90);
  put(32, 2, 200, 230, 180, 60);
  put(31, 3, 200, 214, 160, 50);
  put(32, 3, 200, 190, 130, 40);
  for (int32_t i = 0; i < 96; i++) {
    const int32_t a = i * 683, sa = sinQ(a), ca = cosQ(a);
    const int32_t x = CX + ((9 * sa) >> 14) - (sa < 0 ? 1 : 0), z = (9 * 256 * ca) >> 14;
    const int32_t y = TOP - 4 + ((z + 256) >> 9);
    const bool fl = hash(i) % 7 == 0;
    const int32_t lt = 160 + (((sa < 0 ? -sa : 0) * 96) >> 14);
    const int32_t r = fl ? 255 : (60 * lt) >> 8, g = fl ? 150 : (150 * lt) >> 8, b = fl ? 190 : (60 * lt) >> 8;
    put(x, y, (z >> 4) + 1, r, g, b);
    put(x, y + 1, (z >> 4) + 1, (r * 180) >> 8, (g * 180) >> 8, (b * 180) >> 8);
  }
  // the dancers and their ribbons
  const int32_t p = wrap > (TOP << 16) ? ((wrap >> 8) - (TOP << 8)) / 84 : 0;
  const int32_t base = at3(K_RING, rv);
  const int32_t ring = RIN + (((base - RIN) * (256 - ((p * 80) >> 8))) >> 8);
  const int32_t bow = (at3(K_BOW, bv) * (256 + (gust >> 1))) >> 8;
  const int32_t wx = (bow * cosQ(psi)) >> 14, wz = (bow * sinQ(psi)) >> 14;
  const int32_t flap = (at3(K_FLAP, bv) * (256 + gust)) >> 8;
  const int32_t sag = at3(K_SAG, bv) + (base < K_RING[1] ? ((K_RING[1] - base) * SLACK) >> 8 : 0);
  for (int32_t k = 0; k < n; k++) {
    const int32_t a = angleOf(k);
    int32_t r = ring + off[k] * 3;
    if (swT > 0 && k == swA) r += (sinQ(SMOOTH[swT] * 128) * 4 * 256) >> 14;
    const int32_t stride = sinQ(step + k * 8192) > 0 ? 1 : 0;
    ribbon(k, a, r, HANDH, wx, wz, flap, sag);
    const int32_t sa = sinQ(a), ca = cosQ(a);
    const int32_t fx = CX + ((((r * sa) >> 14) + 128) >> 8), fz = (r * ca) >> 14;
    const int32_t fy = GY + (((fz >> 1) + 128) >> 8);
    dancer(fx, fy, (fz >> 4) + 2, COL[colOf(k)], stride);
  }
  // the sky, the clouds, the far hedge and the grass behind everything
  const int32_t wm = warm, gv = (sinQ(gp >> 8) * 72) >> 14;
  for (int32_t y = 0; y < HZ; y++) {
    const int16_t* q = SKY + y * 6;
    const int32_t k = 256 + ((GLW[y] * gv) >> 8);
    for (int32_t c = 0; c < 3; c++) {
      const int32_t v = ((q[c] + (((q[3 + c] - q[c]) * wm) >> 8)) * k) >> 8;
      ROW[y * 3 + c] = v > 255 ? 255 : v;
    }
  }
  const int32_t cso = cs >> 8, cso2 = cs2 >> 8;
  const int32_t cut = at3(K_CLOUD, bv) + wc;
  for (int32_t y = 0; y < H; y++) {
    for (int32_t x = 0; x < W; x++) {
      const int32_t pi = y * W + x;
      int32_t r, g, b;
      if (ZB[pi] != (int16_t)EMPTY && AL[pi] == 0) {
        PFCanvas::setPixel(x, y, FB[pi * 3], FB[pi * 3 + 1], FB[pi * 3 + 2]);
        continue;
      }
      if (y < HZ - HEDGE[x]) {
        r = ROW[y * 3];
        g = ROW[y * 3 + 1];
        b = ROW[y * 3 + 2];
        const int32_t nv = ((int32_t)CT[y * CW + ((x + cso) & (CW - 1))] * 5 + (int32_t)CT[YB[y] + ((x + cso2) & (CW - 1))] * 3) >> 3;
        int32_t d = ((nv - cut) * BAND[y]) >> 8;
        if (d > 255) d = 255;
        if (d > 0) {
          const int32_t cr = 60 + y, cg = 40 + (y >> 2), cb = 70;
          r += ((cr - r) * d) >> 8;
          g += ((cg - g) * d) >> 8;
          b += ((cb - b) * d) >> 8;
        }
      } else if (y < HZ) {
        r = 6;
        g = 12;
        b = 16;
      } else {
        const int32_t t = GT[(y - HZ) * W + x], u = y - HZ;
        r = 5 + (u >> 1) + (t >> 2);
        g = 13 + u + (t >> 1);
        b = 8 + (u >> 2);
      }
      if (ZB[pi] != (int16_t)EMPTY) {
        const int32_t a = AL[pi], q = pi * 3;
        r += ((FB[q] - r) * a) >> 8;
        g += ((FB[q + 1] - g) * a) >> 8;
        b += ((FB[q + 2] - b) * a) >> 8;
      }
      PFCanvas::setPixel(x, y, (uint8_t)r, (uint8_t)g, (uint8_t)b);
    }
  }
  PFCanvas::present();
}

}  // namespace OverAndUnder
