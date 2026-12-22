// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Iris Wall
// Author:  patternflow-lab
// Lineage: original, pattern round 543; every iris is a feedback loop that holds the light it passes, its open area times the sky behind it, at one set point, the way an adaptive facade's light-sensing shutters do
// Twin:    incoming/pattern-study/patterns/iris-wall.js (the JavaScript is the source of truth)
//
// The device's copy of Iris Wall, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer, and every table is built from integers so the
// JavaScript builds the same ones. Fifty-three irises run their loops 30
// times a second, each reading the sky once at its centre. A frame reads the
// sky on a grid two LEDs apart, 2145 points of three noise layers, and then
// walks each iris's box: an LED there is a table lookup for its distance and
// angle, one sine, and either a blade shade or a bilinear read of the sky
// grid. The plate is drawn once into a background at load. No libm call runs
// after setup(), nothing is allocated after it, and the frame, the plate and
// the sky grid come from PFMem.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace IrisWall {
const char* NAME = "Iris Wall";
const char* const KNOB_LABELS[4] = {"Squint", "Blades", "Lag", "Sky"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int NPX = W * H;
constexpr int32_t TICK = 33333;
constexpr int WARM = 450;
static const int32_t NBL[5] = {3, 4, 6, 8, 12};
constexpr int NI = 53;
// Q4 LEDs, small then large: housing, outer edge of the brass ring, widest and narrowest inradius
static const int32_t TB[2] = {8, 16};
static const int32_t TRH[2] = {46, 112};
static const int32_t TRO[2] = {60, 127};
static const int32_t TRMAX[2] = {41, 102};
static const int32_t TRMIN[2] = {11, 18};
constexpr int32_t S0 = 450;
constexpr int32_t L0 = 150;
constexpr int32_t CURL = 10;
constexpr int GW = 17, GH = 33, GN = GW * GH;

// knobs, opening where the Lab opens them
float squintK = 0.0f;
float bladesK = 2.0f;
float lagK = 0.0f;
float skyK = 0.06f;

static int32_t SIN[1024];
static uint8_t SM[256];
static int16_t HALO[1025];
static int16_t SUNS[401];
static int16_t ALPHA[513];
static uint8_t BLADE[1024];
static uint8_t STEEL[256 * 3], BRASS[256 * 3];
static int16_t OBR[256], OBA[256], OBS[256], OSR[64], OSA[64], OSS[64];
static int8_t OBX0[16], OBX1[16], OSX0[8], OSX1[8];
static int32_t RCN[1024];
static int32_t rcn = 0;
static uint8_t RIM[1024];
static bool tabled = false;

static uint8_t* BG = nullptr;
static uint8_t* FB = nullptr;
static int16_t* GR = nullptr;
static int16_t* GG = nullptr;
static int16_t* GB = nullptr;
static int16_t* VR = nullptr;
static int16_t* VG = nullptr;
static int16_t* VB = nullptr;

static uint8_t PERM[256];
static int32_t cx[NI], cy[NI];
static uint8_t big[NI];
static int32_t o[NI], m1[NI], m2[NI], l1[NI], l2[NI], sp[NI], rot[NI], jam[NI], snap[NI];
static int32_t skr[NI], skg[NI], skb[NI];
static int32_t jamT = 0;
static int32_t ox1 = 0, oy1 = 0, ox2 = 0, oy2 = 0, ox3 = 0, oy3 = 0;
static int32_t aW = 0, aC1 = 0, aC2 = 0, aX = 0, aY = 0, aG = 0;
static int32_t thr = 150, cg = 700, cdark = 150, gold = 0, sx = 0, sy = 0, sv = 0;
static int init = 0;
static int32_t acc = 0, k1 = 0, k2 = 512, k3 = 0, k4 = 15, nb = 6;
static int32_t SR = 0, SG = 0, SB = 0;

static inline int32_t sinq(int32_t a) { return SIN[a & 1023]; }
static inline int32_t cosq(int32_t a) { return SIN[(a + 256) & 1023]; }
static inline int32_t clampi(int32_t v, int32_t lo, int32_t hi) { return v < lo ? lo : v > hi ? hi : v; }

static int32_t isqrt(int32_t v) {
  if (v <= 0) return 0;
  int32_t bit = 1 << ((31 - __builtin_clz((uint32_t)v)) & ~1), res = 0;
  while (bit) {
    if (v >= res + bit) {
      v -= res + bit;
      res = (res >> 1) + bit;
    } else {
      res >>= 1;
    }
    bit >>= 2;
  }
  return res;
}

static inline uint32_t rnd32() { return esp_random(); }
static inline int32_t rndi(int32_t m) { return (int32_t)(((rnd32() >> 16) * (uint32_t)m) >> 16); }

static void offsets(int B, int32_t RH, int16_t* R, int16_t* A, int16_t* S, int8_t* X0, int8_t* X1) {
  for (int by = 0; by < B; by++)
    for (int bx = 0; bx < B; bx++) {
      const int32_t dx = 2 * bx + 1 - B, dy = 2 * by + 1 - B;
      R[by * B + bx] = (int16_t)isqrt((dx * dx + dy * dy) * 64);
      int32_t best = 0, bv = -2147483647;
      for (int32_t a = 0; a < 1024; a++) {
        const int32_t d = dx * cosq(a) + dy * sinq(a);
        if (d > bv) {
          bv = d;
          best = a;
        }
      }
      A[by * B + bx] = (int16_t)best;
      S[by * B + bx] = (int16_t)(300 - (R[by * B + bx] * 100) / RH);
    }
  for (int by = 0; by < B; by++) {
    int a = B, b = 0;
    for (int bx = 0; bx < B; bx++)
      if (R[by * B + bx] < RH) {
        if (bx < a) a = bx;
        b = bx + 1;
      }
    X0[by] = (int8_t)a;
    X1[by] = (int8_t)(a < b ? b : a);
  }
}

static void tables() {
  for (int i = 0; i < 512; i++) {
    const int32_t v = i * (512 - i);
    const int32_t q = (int32_t)(((int64_t)v * 262144) / (1310720 - 4 * v));
    SIN[i] = q;
    SIN[i + 512] = -q;
  }
  for (int i = 0; i < 256; i++) SM[i] = (uint8_t)((i * i * (768 - 2 * i)) >> 16);
  for (int i = 0; i <= 1024; i++) {
    const int32_t h = 12000 / (40 + i) - 11;
    HALO[i] = (int16_t)(h > 0 ? h : 0);
  }
  for (int i = 0; i <= 400; i++) {
    const int32_t h = 30000 / (30 + i * 3) - 25;
    SUNS[i] = (int16_t)(h > 0 ? h : 0);
  }
  {
    int64_t v = (int64_t)3413 * 65536;
    for (int i = 0; i <= 512; i++) {
      const int32_t a = (int32_t)(v >> 16);
      ALPHA[i] = (int16_t)(a > 24 ? a : 24);
      v = (v * 65103) >> 16;
    }
  }
  for (int f = 0; f < 1024; f++) BLADE[f] = (uint8_t)(f < 60 ? 16 : 44 + ((f * 110) >> 10));
  for (int t = 0; t < 256; t++) {
    STEEL[t * 3] = (uint8_t)((t * 196) >> 8);
    STEEL[t * 3 + 1] = (uint8_t)((t * 212) >> 8);
    STEEL[t * 3 + 2] = (uint8_t)t;
    BRASS[t * 3] = (uint8_t)((t * 240) >> 8);
    BRASS[t * 3 + 1] = (uint8_t)((t * 176) >> 8);
    BRASS[t * 3 + 2] = (uint8_t)((((t * t) >> 8) * 60) >> 8);
  }
  offsets(16, TRH[1], OBR, OBA, OBS, OBX0, OBX1);
  offsets(8, TRH[0], OSR, OSA, OSS, OSX0, OSX1);
  for (int a = 0; a < 1024; a++) RIM[a] = (uint8_t)(120 + ((-sinq(a + 128) * 100) >> 14));
  tabled = true;
}

// the graphite plate, lit a little from the room below and to the left, and the brass rings on it
static void background() {
  for (int y = 0; y < H; y++)
    for (int x = 0; x < W; x++) {
      const int q = (y * W + x) * 3;
      const int32_t l = 12 + ((y * 8) >> 7) + (((64 - x) * 4) >> 6);
      BG[q] = (uint8_t)l;
      BG[q + 1] = (uint8_t)(l + 2);
      BG[q + 2] = (uint8_t)(l + 7);
    }
  for (int i = 0; i < NI; i++) {
    const int bi = big[i];
    const int16_t* OR = bi ? OBR : OSR;
    const int16_t* OA = bi ? OBA : OSA;
    const int32_t B = TB[bi], x0 = cx[i] - (B >> 1), y0 = cy[i] - (B >> 1);
    for (int32_t by = 0; by < B; by++)
      for (int32_t bx = 0; bx < B; bx++) {
        const int32_t x = x0 + bx, y = y0 + by;
        const int e = by * B + bx;
        if (x < 0 || y < 0 || x >= W || y >= H || OR[e] < TRH[bi] || OR[e] >= TRO[bi]) continue;
        const int q = (y * W + x) * 3;
        const int32_t t = RIM[OA[e]];
        BG[q] = BRASS[t * 3];
        BG[q + 1] = BRASS[t * 3 + 1];
        BG[q + 2] = BRASS[t * 3 + 2];
      }
  }
}

// one layer of value noise at a point in Q8 LEDs, the lattice 2^sh LEDs apart
static int32_t layer(int32_t X, int32_t Y, int sh) {
  const int32_t gx = X >> (8 + sh), gy = Y >> (8 + sh);
  const int32_t fx = SM[(X >> sh) & 255], fy = SM[(Y >> sh) & 255];
  const int32_t i0 = gx & 255, i1 = (gx + 1) & 255, j0 = gy & 255, j1 = (gy + 1) & 255;
  const int32_t a = PERM[(PERM[i0] + j0) & 255], b = PERM[(PERM[i1] + j0) & 255];
  const int32_t c = PERM[(PERM[i0] + j1) & 255], d = PERM[(PERM[i1] + j1) & 255];
  const int32_t ab = a + (((b - a) * fx) >> 8), cd = c + (((d - c) * fx) >> 8);
  return ab + (((cd - ab) * fy) >> 8);
}

// how far the cloud stands above the clear-sky line at a point in LEDs, below 0 for clear sky
static int32_t cover(int32_t x, int32_t y) {
  const int32_t n1 = layer((x << 8) + (ox1 >> 8), (y << 8) + (oy1 >> 8), 6);
  const int32_t n2 = layer((x << 8) + (ox2 >> 8), (y << 8) + (oy2 >> 8), 5);
  const int32_t n3 = layer((x << 8) + (ox3 >> 8), (y << 8) + (oy3 >> 8), 4);
  return ((n1 * 96 + n2 * 112 + n3 * 48) >> 8) - thr;
}

// the sky at a point in LEDs, into SR, SG, SB
static void sky(int32_t x, int32_t y) {
  const int32_t g = gold;
  const int32_t yy = clampi(y, 0, 127);
  int32_t br = 22 + ((yy * 60) >> 7), bg = 66 + ((yy * 70) >> 7), bb = 190 + ((yy * 36) >> 7);
  br += ((110 + ((yy * 140) >> 7) - br) * g) >> 8;
  bg += ((56 + ((yy * 96) >> 7) - bg) * g) >> 8;
  bb += ((150 - ((yy * 96) >> 7) - bb) * g) >> 8;
  const int32_t e = cover(x, y);
  if (e > 0) {
    const int32_t c = clampi((e * cg) >> 8, 0, 255);
    const int32_t t = (clampi((e - 22) * 5, 0, 255) * cdark) >> 8;
    const int32_t lr = 236 + (((255 - 236) * g) >> 8), lg = 238 - (((238 - 196) * g) >> 8), lb = 244 - (((244 - 112) * g) >> 8);
    const int32_t cr = 104 - (t >> 2) + ((g * 36) >> 8), cgg = 112 - (t >> 2) - ((g * 16) >> 8), cb = 134 - (t >> 3) - ((g * 44) >> 8);
    const int32_t kr = lr + (((cr - lr) * t) >> 8), kg = lg + (((cgg - lg) * t) >> 8), kb = lb + (((cb - lb) * t) >> 8);
    const int32_t a = c < 128 ? c * 2 : 255;
    br += ((kr - br) * a) >> 8;
    bg += ((kg - bg) * a) >> 8;
    bb += ((kb - bb) * a) >> 8;
  }
  // the sun's glow
  const int32_t dx = (x << 4) - (sx >> 4), dy = (y << 4) - (sy >> 4);
  const int32_t d2 = (dx * dx + dy * dy) >> 8;
  if (d2 < 1024) {
    const int32_t h = (HALO[d2] * sv) >> 8;
    br += h;
    bg += (h * 236) >> 8;
    bb += (h * 200) >> 8;
  }
  SR = br;
  SG = bg;
  SB = bb;
}

// the knobs and slow phases into this moment's weather
static void weather() {
  thr = 120 - ((k4 * 56) >> 8) + ((sinq(aC1 >> 20) * 16 + sinq(aC2 >> 20) * 11) >> 14);
  cg = 1000 - ((k4 * 300) >> 8);
  cdark = 150 + ((k4 * 70) >> 8);
  const int32_t gs = sinq(aG >> 20);
  gold = gs > 0 ? (gs * gs) >> 20 : 0;
  sx = (32 << 8) + ((sinq(aX >> 20) * 24) >> 6);
  sy = (64 << 8) + ((sinq(aY >> 20) * 54) >> 6);
  const int32_t sc = clampi((cover(sx >> 8, sy >> 8) * cg) >> 8, 0, 255);
  sv = 255 - ((sc * 235) >> 8);
}

// clouds and phases forward by us microseconds
static void drift(int32_t us) {
  const int32_t wa = 300 + ((sinq(aW >> 20) * 70) >> 14);
  const int32_t spd = 256 + (k4 > 0 ? k4 : 0);
  const int32_t v1 = (110 * spd) >> 8, v2 = (300 * spd) >> 8, v3 = (520 * spd) >> 8;
  ox1 = (ox1 + ((us * ((v1 * cosq(wa)) >> 14)) >> 10)) & 1073741823;
  oy1 = (oy1 + ((us * ((v1 * sinq(wa)) >> 14)) >> 10)) & 1073741823;
  ox2 = (ox2 + ((us * ((v2 * cosq(wa + 18)) >> 14)) >> 10)) & 536870911;
  oy2 = (oy2 + ((us * ((v2 * sinq(wa + 18)) >> 14)) >> 10)) & 536870911;
  ox3 = (ox3 + ((us * ((v3 * cosq(wa - 24)) >> 14)) >> 10)) & 268435455;
  oy3 = (oy3 + ((us * ((v3 * sinq(wa - 24)) >> 14)) >> 10)) & 268435455;
  aW = (aW + us) & 1073741823;
  aC1 = (aC1 + us * 11) & 1073741823;
  aC2 = (aC2 + us * 7) & 1073741823;
  aX = (aX + us * 5) & 1073741823;
  aY = (aY + us * 8) & 1073741823;
  aG = (aG + us * 2) & 1073741823;
}

// one step of every iris's loop
static void tick() {
  drift(TICK);
  weather();
  const int32_t gfb = k1 >= 0 ? 256 + k1 * 6 : 256 + k1;
  const int32_t gff = k1 < 0 ? -k1 * 3 : 0;
  const int32_t al = ALPHA[k3 + 256];
  const int32_t rate = 215 - ((k3 * 125) >> 8);
  for (int i = 0; i < NI; i++) {
    const int bi = big[i];
    sky(cx[i], cy[i]);
    skr[i] = SR;
    skg[i] = SG;
    skb[i] = SB;
    int32_t L = (SR * 77 + SG * 150 + SB * 29) >> 8;
    const int32_t dx = (cx[i] << 4) - (sx >> 4), dy = (cy[i] << 4) - (sy >> 4);
    const int32_t d2 = (dx * dx + dy * dy) >> 8;
    if (d2 <= 400) L += (SUNS[d2] * sv) >> 8;
    // the light it passes: the sky times the hole's area against the widest hole
    const int32_t ri = TRMIN[bi] + (((TRMAX[bi] - TRMIN[bi]) * o[i]) >> 12);
    const int32_t rn = (ri * 4096) / TRMAX[bi];
    const int32_t P = (((L * rn) >> 8) * rn) >> 12;
    m1[i] += ((P - m1[i]) * al) >> 12;
    m2[i] += ((m1[i] - m2[i]) * al) >> 12;
    l1[i] += ((L - l1[i]) * al) >> 12;
    l2[i] += ((l1[i] - l2[i]) * al) >> 12;
    if (jam[i] > 0) {
      jam[i]--;
      if (!jam[i]) snap[i] = 20;
      continue;
    }
    int32_t d = ((gfb * (sp[i] - m2[i])) >> 10) + ((gff * (l2[i] - L0)) >> 8);
    const int32_t r = snap[i] > 0 ? rate * 4 : rate;
    if (snap[i] > 0) snap[i]--;
    d = clampi(d, -r, r);
    o[i] = clampi(o[i] + d, 0, 4096);
  }
  // now and then one iris sticks
  if (--jamT <= 0) {
    const int32_t i = rndi(NI);
    jam[i] = 90 + rndi(150);
    jamT = 300 + rndi(400);
  }
}

static void reset() {
  init = 0;
  acc = 0;
  k1 = 0;
  k2 = 512;
  k3 = 0;
  k4 = 15;
  nb = 6;
  jamT = 0;
  ox1 = oy1 = ox2 = oy2 = ox3 = oy3 = 0;
  aW = aC1 = aC2 = aX = aY = aG = 0;
  thr = 150;
  cg = 700;
  cdark = 150;
  gold = sx = sy = sv = 0;
  for (int i = 0; i < 256; i++) PERM[i] = 0;
  for (int i = 0; i < NI; i++) {
    o[i] = m1[i] = m2[i] = l1[i] = l2[i] = sp[i] = rot[i] = jam[i] = snap[i] = 0;
    skr[i] = skg[i] = skb[i] = 0;
  }
  int k = 0;
  for (int j = 0; j < 8; j++)
    for (int i = 0; i < 4; i++) {
      cx[k] = 8 + 16 * i;
      cy[k] = 8 + 16 * j;
      big[k] = 1;
      k++;
    }
  for (int j = 0; j < 7; j++)
    for (int i = 0; i < 3; i++) {
      cx[k] = 16 + 16 * i;
      cy[k] = 16 + 16 * j;
      big[k] = 0;
      k++;
    }
  background();
}

void setup() {
  if (!tabled) tables();
  if (!BG) BG = (uint8_t*)PFMem::alloc(NPX * 3);
  if (!FB) FB = (uint8_t*)PFMem::alloc(NPX * 3);
  if (!GR) GR = (int16_t*)PFMem::alloc(GN * 2);
  if (!GG) GG = (int16_t*)PFMem::alloc(GN * 2);
  if (!GB) GB = (int16_t*)PFMem::alloc(GN * 2);
  if (!VR) VR = (int16_t*)PFMem::alloc(H * GW * 2);
  if (!VG) VG = (int16_t*)PFMem::alloc(H * GW * 2);
  if (!VB) VB = (int16_t*)PFMem::alloc(H * GW * 2);
  if (BG && FB && GR && GG && GB && VR && VG && VB) reset();
}

static bool ready() { return BG && FB && GR && GG && GB && VR && VG && VB; }

static int32_t knob256(float v, int32_t lo, int32_t hi) {
  const int32_t q = PFMath::ifloor(v * 256.0f);
  return q < lo ? lo : q > hi ? hi : q;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &squintK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &bladesK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &lagK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &skyK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!ready()) return;
  k1 = knob256(squintK, -256, 256);
  k2 = knob256(bladesK, 0, 1024);
  k3 = knob256(lagK, -256, 256);
  k4 = knob256(skyK, -256, 256);
  nb = NBL[(k2 + 128) >> 8];
  if (!init) {
    init = 1;
    for (int i = 0; i < 256; i++) PERM[i] = (uint8_t)i;
    for (int i = 255; i > 0; i--) {
      const int32_t j = rndi(i + 1);
      const uint8_t t = PERM[i];
      PERM[i] = PERM[j];
      PERM[j] = t;
    }
    for (int i = 0; i < NI; i++) {
      const int32_t r = rndi(121);
      sp[i] = S0 + (((r - 60) * S0) >> 9);
      rot[i] = rndi(1024);
      o[i] = 2048;
      m1[i] = m2[i] = S0;
      l1[i] = l2[i] = L0;
    }
    jamT = 120 + rndi(300);
    // the sun starts high on the wall and to the right, coming out from behind a cloud
    aX = 66 << 20;
    aY = 799 << 20;
    aG = 700 << 20;
    aW = 100 << 20;
    for (int t = 0; t < WARM; t++) tick();
  }
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  acc += us;
  while (acc >= TICK) {
    acc -= TICK;
    tick();
  }
}

// the sky on a grid four LEDs apart, from the latest tick, and down each of its columns to every LED row
static void skyGrid() {
  int g = 0;
  for (int gy = 0; gy < GH; gy++)
    for (int gx = 0; gx < GW; gx++) {
      sky(gx * 4, gy * 4);
      GR[g] = (int16_t)SR;
      GG[g] = (int16_t)SG;
      GB[g] = (int16_t)SB;
      g++;
    }
  int v = 0;
  for (int y = 0; y < H; y++) {
    const int32_t f = ((2 * y + 1) & 7) * 32;
    const int g0 = ((2 * y + 1) >> 3) * GW;
    for (int gx = 0; gx < GW; gx++, v++) {
      const int a = g0 + gx, b = a + GW;
      VR[v] = (int16_t)(GR[a] + (((GR[b] - GR[a]) * f) >> 8));
      VG[v] = (int16_t)(GG[a] + (((GG[b] - GG[a]) * f) >> 8));
      VB[v] = (int16_t)(GB[a] + (((GB[b] - GB[a]) * f) >> 8));
    }
  }
}

static inline uint8_t sat(int32_t v) { return (uint8_t)(v > 255 ? 255 : v); }

static inline void splat(int32_t x, int32_t y, int32_t v) {
  if (x < 0 || y < 0 || x >= W || y >= H || v <= 0) return;
  const int q = (y * W + x) * 3;
  FB[q] = sat(FB[q] + v);
  FB[q + 1] = sat(FB[q + 1] + ((v * 244) >> 8));
  FB[q + 2] = sat(FB[q + 2] + ((v * 214) >> 8));
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!ready() || !init) {
    PFCanvas::present();
    return;
  }
  {
    // a word at a time: both buffers come from PFMem, which hands out aligned blocks
    const uint32_t* src = (const uint32_t*)BG;
    uint32_t* dst = (uint32_t*)FB;
    for (int i = 0; i < NPX * 3 / 4; i++) dst[i] = src[i];
  }
  skyGrid();
  const int32_t n = nb;
  const int32_t tw = 512 / n;
  if (rcn != n) {
    rcn = n;
    for (int32_t u = 0; u < 1024; u++) RCN[u] = cosq((u - 512) / n);
  }
  for (int i = 0; i < NI; i++) {
    const int bi = big[i];
    const int16_t* OR = bi ? OBR : OSR;
    const int16_t* OA = bi ? OBA : OSA;
    const int16_t* OS = bi ? OBS : OSS;
    const int8_t* X0 = bi ? OBX0 : OSX0;
    const int8_t* X1 = bi ? OBX1 : OSX1;
    const int32_t B = TB[bi], hb = B >> 1;
    const int32_t ri = TRMIN[bi] + (((TRMAX[bi] - TRMIN[bi]) * o[i]) >> 12);
    const int32_t th = rot[i] + ((o[i] * tw) >> 12);
    const int32_t x0 = cx[i] - hb, y0 = cy[i] - hb;
    // every box lies inside the panel; the ring and the plate round it were drawn at load
    for (int32_t by = 0; by < B; by++) {
      const int32_t y = y0 + by;
      const int vy = y * GW;
      for (int32_t bx = X0[by], bx1 = X1[by]; bx < bx1; bx++) {
        const int32_t x = x0 + bx;
        const int e = by * B + bx;
        const int32_t rq = OR[e];
        const int q = (y * W + x) * 3;
        const int32_t a = OA[e];
        const int32_t an = (a - th) * n;
        const int32_t rc = (rq * RCN[an & 1023]) >> 14;
        // how much of the LED the hole covers, over one LED of edge
        const int32_t cov = clampi((ri - rc + 8) << 4, 0, 256);
        int32_t r = 0, gg = 0, b = 0;
        if (cov < 256) {
          // a blade: its shade across its width, darker toward the housing, lit along the hole's edge
          const int32_t t = (BLADE[(an + (rq - ri) * CURL) & 1023] * OS[e]) >> 8;
          r = STEEL[t * 3];
          gg = STEEL[t * 3 + 1];
          b = STEEL[t * 3 + 2];
          const int32_t ed = rc - ri;
          if (ed < 24) {
            const int32_t k = (24 - ed) + ((24 - ed) >> 2);
            r += (skr[i] * k) >> 8;
            gg += (skg[i] * k) >> 8;
            b += (skb[i] * k) >> 8;
          }
        }
        if (cov > 0) {
          // the sky through the hole
          const int32_t fx = ((2 * x + 1) & 7) * 32;
          const int v0 = vy + ((2 * x + 1) >> 3);
          const int32_t kr = VR[v0] + (((VR[v0 + 1] - VR[v0]) * fx) >> 8);
          const int32_t kg = VG[v0] + (((VG[v0 + 1] - VG[v0]) * fx) >> 8);
          const int32_t kb = VB[v0] + (((VB[v0 + 1] - VB[v0]) * fx) >> 8);
          r += ((kr - r) * cov) >> 8;
          gg += ((kg - gg) * cov) >> 8;
          b += ((kb - b) * cov) >> 8;
        }
        // every later add is light, so the frame saturates at 255 as it goes
        FB[q] = sat(r);
        FB[q + 1] = sat(gg);
        FB[q + 2] = sat(b);
      }
    }
  }
  // the iris the sun sits behind: the nearest whose housing it is inside
  int sunI = -1;
  int32_t sd2 = 0;
  for (int i = 0; i < NI; i++) {
    const int32_t rh = TRH[big[i]];
    const int32_t dx = (cx[i] << 4) - (sx >> 4), dy = (cy[i] << 4) - (sy >> 4);
    const int32_t d2 = dx * dx + dy * dy;
    if (d2 < rh * rh && (sunI < 0 || d2 < sd2)) {
      sunI = i;
      sd2 = d2;
    }
  }
  // its disc and star in the hole, full while the sun is inside the hole and fading toward the ring
  if (sunI >= 0 && sv > 0) {
    const int bi = big[sunI];
    const int32_t ri = TRMIN[bi] + (((TRMAX[bi] - TRMIN[bi]) * o[sunI]) >> 12);
    const int32_t th = rot[sunI] + ((o[sunI] * tw) >> 12);
    const int32_t rh2 = TRH[bi] * TRH[bi], r2 = ri * ri;
    const int32_t wv = sd2 <= r2 ? 256 : ((rh2 - sd2) * 256) / (rh2 - r2);
    const int32_t I0 = (((sv * 230) >> 8) * wv) >> 8;
    const int32_t spikes = (n & 1) ? n * 2 : n;
    const int32_t len = 2 + (((4 + ((sv * 14) >> 8) + (((TRMAX[bi] - ri) * 6) >> 6)) * wv) >> 8);
    const int32_t step = 1024 / spikes;
    const int32_t ox = cx[sunI] << 8, oy = cy[sunI] << 8;
    for (int32_t k = 0; k < spikes; k++) {
      // perpendicular to the sides of the hole
      const int32_t ang = th + 512 / n + k * step;
      const int32_t ca = cosq(ang), sa = sinq(ang);
      for (int32_t t = 1; t < len; t++) {
        const int32_t px = ox + ((ca * t) >> 6), py = oy + ((sa * t) >> 6);
        const int32_t ix = px >> 8, iy = py >> 8, fx = px & 255, fy = py & 255;
        const int32_t amp = (I0 * (len - t)) / len;
        splat(ix, iy, (amp * (256 - fx) * (256 - fy)) >> 16);
        splat(ix + 1, iy, (amp * fx * (256 - fy)) >> 16);
        splat(ix, iy + 1, (amp * (256 - fx) * fy) >> 16);
        splat(ix + 1, iy + 1, (amp * fx * fy) >> 16);
      }
    }
    const int32_t cxi = cx[sunI], cyi = cy[sunI];
    for (int32_t y = cyi - 2; y < cyi + 2; y++)
      for (int32_t x = cxi - 2; x < cxi + 2; x++) {
        const int32_t dx = (x << 4) + 8 - (cxi << 4), dy = (y << 4) + 8 - (cyi << 4);
        const int32_t d2 = dx * dx + dy * dy;
        if (d2 < 900) splat(x, y, (I0 * (900 - d2)) / 900);
      }
  }
  for (int y = 0; y < H; y++)
    for (int x = 0; x < W; x++) {
      const int q = (y * W + x) * 3;
      PFCanvas::setPixel(x, y, FB[q], FB[q + 1], FB[q + 2]);
    }
  PFCanvas::present();
}

}  // namespace IrisWall
