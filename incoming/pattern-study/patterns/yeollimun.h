// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Yeollimun
// Author:  patternflow-lab
// Lineage: marbled clay thrown on the wheel (yeollimun ware of Goryeo, neriage in Japan, Staffordshire agateware), original code, pattern round 653
// Twin:    incoming/pattern-study/patterns/yeollimun.js (the JavaScript is the source of truth)
// Round:   653
//
// The device's copy of Yeollimun, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer. The pot is 128 rows of clay, each a radius, a twist and how wet it is, so a
// step of the wheel is one walk up those rows. setup() takes 55 KB in one piece from the heap: 256 rows of 128
// places for how the layers bend in the clay, the light on the wall by how it leans and how far across it is,
// and the wheel head as we see it. A frame lays the rows out by half LEDs from the foot up. An LED on the pot
// then takes one table for how far round it is, one for where on the wall it is, one for the light, and two
// looks into the clay half an LED apart. There is no frame buffer: a row is drawn at a time. No libm call runs.

#pragma once
#include <Arduino.h>
#include <string.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace Yeollimun {
const char* NAME = "Yeollimun";
const char* const KNOB_LABELS[4] = {"Throw", "Clays", "Drag", "Press"};

constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = 64, H = 128;
constexpr int32_t TICK = 16667;       // 60 ticks a second
constexpr int32_t M = 128;            // rows of clay in the pot, all of one volume; row 0 is the newest, at the foot
constexpr int32_t BASE = 111 * 4096;  // where the foot stands, Q12 LEDs from the top
constexpr int32_t FOOT = BASE >> 11;  // the same by half LEDs
constexpr int32_t TILT = 58;          // a circle r across is seen r * TILT / 256 tall
constexpr int32_t WT = 100;           // the first row the wheel is on

float throwK = 0.0f, claysK = 2.0f, dragK = 0.0f, pressK = 0.06f;  // where the Lab opens them

// Clays: in the shade, as they are, in the light
constexpr int32_t ND = 8;
static const uint8_t DYE[ND][3][3] = {
    {{40, 38, 60}, {226, 216, 200}, {255, 255, 255}},  // porcelain
    {{0, 34, 34}, {58, 158, 124}, {196, 255, 220}},  // celadon
    {{46, 6, 4}, {186, 52, 20}, {255, 176, 120}},  // iron red
    {{4, 4, 14}, {26, 30, 56}, {130, 150, 200}},  // ink
    {{0, 12, 60}, {14, 78, 206}, {150, 214, 255}},  // cobalt
    {{60, 26, 0}, {240, 158, 20}, {255, 240, 160}},  // ochre
    {{62, 6, 14}, {242, 74, 62}, {255, 200, 170}},  // coral
    {{0, 40, 56}, {0, 150, 178}, {150, 250, 250}},  // turquoise
};
// What is stacked with what
constexpr int32_t NS = 8;
static const uint8_t STACK[NS][5] = {
    {0, 1, 3, 0, 2}, {0, 4, 0, 7, 3}, {0, 6, 7, 0, 3}, {3, 0, 2, 3, 5},
    {0, 1, 5, 0, 7}, {4, 0, 2, 0, 5}, {0, 3, 6, 0, 2}, {7, 0, 3, 0, 4},
};
static const uint8_t LAYERS[5] = {2, 3, 5, 8, 13};
static const uint8_t WIND[5] = {50, 50, 50, 26, 8};  // how much further Drag may wind them, so that thin ones do not run together
static const int16_t BEND[4] = {700, 420, 260, 150};  // how far the layers may bend, once, twice, three and four times round

static int16_t SIN[1024];              // Bhaskara's sine, 1024 to the turn, Q14
// Across the pot from its left edge at 80 to its right at 336, and as far again past them as a ridge stands out
struct Across {
  int16_t a;   // how far round that is, 1024 to the turn
  int16_t nz;  // how much it faces us and how far we look down on it
  int16_t f;   // which step of the light
};
static Across ACR[417];
static uint32_t RAMP[ND * 64];         // each clay from shade to light
static uint8_t LUT[NS * 256];          // which clay lies where in each stack, 8 more where another is near
static uint32_t WALL[256];             // the room behind by how much light it has

// From the heap
struct Wheel {
  int16_t a;     // how far round, where slip can lie
  uint8_t v, s;  // how bright, 1 its edge; and a slant
};
struct Big {
  int8_t warp[256 * 128];  // how the layers bend, by row of clay and round it
  uint32_t lit[32 * 64];   // the light by lean and across: lamp, wet shine, the cool light from behind
  Wheel wheel[(H - WT) * W];
  uint8_t room[H * W];     // how much light the room behind has
};
static Big* big = nullptr;
static bool tablesBuilt = false;

// The clay on the wheel
static int32_t R[M], S[M], hq[M];
static uint16_t wet[M];
static uint8_t stackOf[256];
static uint32_t rs, t;
static int32_t acc, spin18, rate, head, feed, left, now;
static int32_t am[4], to[4], ph[4], dp[4];
static int32_t ht, span, K, form[7], up, passes, rest, wob, sag;
static int32_t k1, k2, k3, k4, o1;
static bool init = false;
static int32_t lutFor = -1;  // the layers and reach LUT was made for

// By half LEDs from the top
struct Row {
  const int8_t* warp;                 // how the layers bend there
  const uint8_t* lut;                 // and which clays they are
  const uint32_t* lit;                // the light by how it leans
  int32_t rr, rl, rg, cx;             // radius Q8, the same at the left edge and the right, middle
  int32_t at;                         // how far round it has come
  int16_t ph, we;                     // finger ridge, how wet
};
static Row RW[FOOT + 2];

static inline int32_t iabs(int32_t v) { return v < 0 ? -v : v; }
static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t sn(int32_t a) { return SIN[a & 1023]; }
static int32_t isqrt(int32_t v) {
  if (v <= 0) return 0;
  uint32_t x = (uint32_t)v, r = 0, b = 1u << 30;
  while (b > x) b >>= 2;
  for (; b; b >>= 2) {
    if (x >= r + b) {
      x -= r + b;
      r = (r >> 1) + b;
    } else {
      r >>= 1;
    }
  }
  return (int32_t)r;
}
static inline int32_t knob256(float v, int32_t lo, int32_t hi) { return clip(PFMath::ifloor(v * 256.0f + 0.5f), lo, hi); }

static inline uint32_t mix(uint32_t a, uint32_t b, uint32_t k) {
  const uint32_t z = 256u - k;
  return ((((a & 0xff00ffu) * z + (b & 0xff00ffu) * k) >> 8) & 0xff00ffu) | ((((a & 0xff00u) * z + (b & 0xff00u) * k) >> 8) & 0xff00u);
}
static inline uint32_t add(uint32_t c, int32_t r, int32_t g, int32_t b) {
  return (uint32_t)imin(255, (int32_t)(c >> 16) + r) << 16 | (uint32_t)imin(255, (int32_t)((c >> 8) & 255) + g) << 8 | (uint32_t)imin(255, (int32_t)(c & 255) + b);
}

static int32_t rnd(int32_t m) {
  rs ^= rs << 13;
  rs ^= rs >> 17;
  rs ^= rs << 5;
  return (int32_t)((rs >> 8) % (uint32_t)m);
}
static inline int32_t between(int32_t a, int32_t b) { return a + rnd(b - a + 1); }

static void tables() {
  if (tablesBuilt) return;
  if (!big) big = (Big*)PFMem::alloc(sizeof(Big));
  if (!big) return;
  for (int32_t a = 0; a < 1024; a++) {
    const int32_t p = a & 511, q = p * (512 - p), e = (int32_t)((int64_t)65536 * q / (327680 - q));
    SIN[a] = (int16_t)(a < 512 ? e : -e);
  }
  for (int32_t i = 0, a = 0; i < 209; i++) {
    const int32_t q = i > 128 ? 128 : i, nz = isqrt((16384 - q * q) * 4) * TILT;
    while (a < 256 && SIN[a] < q * 128) a++;
    ACR[208 - i] = {(int16_t)-a, (int16_t)nz, (int16_t)((128 - q) >> 2)};
    ACR[208 + i] = {(int16_t)a, (int16_t)nz, (int16_t)imin((128 + q) >> 2, 63)};
  }
  for (int32_t j = 0; j < 32; j++)
    for (int32_t i = 0; i < 64; i++) {
      const int32_t q = (i * 2 - 63) * 4, z = isqrt(65536 - q * q), m = (j - 16) * 22, n = isqrt(65536 + m * m);
      const int32_t nx = q * 256 / n, ny = -m * 256 / n, nz = z * 256 / n;
      const int32_t l = clip((-164 * nx - 74 * ny + 184 * nz) >> 8, 0, 256);
      int32_t g = clip((-112 * nx - 70 * ny + 220 * nz) >> 8, 0, 256);
      for (int32_t k = 0; k < 5; k++) g = (g * g) >> 8;
      const int32_t b = clip((236 * nx - 40 * ny - 90 * nz) >> 8, 0, 256);
      big->lit[j * 64 + i] = (uint32_t)((3 + ((l * 39) >> 8)) | ((g * 30) >> 8) << 8 | ((b * b) >> 10) << 16);
    }
  for (int32_t y = WT, i = 0; y < H; y++)
    for (int32_t x = 0; x < W; x++, i++) {
      const int32_t dx = (x * 2 - 63) * 128, dy = y * 256 - (BASE >> 4), e = dy * 256 / TILT, d = isqrt(dx * dx + e * e);
      const int32_t e2 = (dy - 640) * 256 / TILT;
      Wheel& w = big->wheel[i];
      w.a = -1;
      w.v = w.s = 0;
      if (d < 7900) {
        w.v = (uint8_t)(46 + ((sn((d >> 4) * 5) * 9) >> 14) + clip((((-dx >> 7) + 30) * 3) >> 2, 0, 70));
        if (d > 5600) {
          const int32_t a = ACR[dx * 128 / d + 208].a;
          w.a = (int16_t)((dy < 0 ? 512 - a : a) + 1024);
          w.s = (uint8_t)(d >> 5);
        }
      } else if (isqrt(dx * dx + e2 * e2) < 7900) {
        w.v = 1;
      }
    }
  for (int32_t k = 0; k < ND; k++)
    for (int32_t i = 0; i < 64; i++) {
      uint32_t p = 0;
      for (int32_t h = 0; h < 3; h++) {
        const int32_t a = DYE[k][0][h], b = DYE[k][1][h], c = DYE[k][2][h];
        p = p << 8 | (uint32_t)(i < 40 ? a + (b - a) * i / 40 : b + (c - b) * (i - 40) / 23);
      }
      RAMP[k * 64 + i] = p;
    }
  for (int32_t y = 0, p = 0; y < H; y++)
    for (int32_t x = 0; x < W; x++, p++) big->room[p] = (uint8_t)clip(256 - (((x - 18) * (x - 18) * 3 + (y - 46) * (y - 46)) >> 5), 50, 255);
  for (uint32_t g = 0; g < 256; g++) WALL[g] = ((50 * g) >> 8) << 16 | ((36 * g) >> 8) << 8 | ((84 * g) >> 8);
  tablesBuilt = true;
}

// A new row of clay at the foot: which way its layers lie
static void lay() {
  head = (head + 1) & 255;
  if (--left <= 0) {
    left = 90 + rnd(90);
    now = (now + 1 + rnd(NS - 1)) % NS;
  }
  stackOf[head] = (uint8_t)now;
  for (int32_t k = 0; k < 4; k++) {
    dp[k] = clip(dp[k] + rnd(7) - 3, -14, 14);
    ph[k] = (ph[k] + dp[k]) & 1023;
    if (rnd(24) == 0) to[k] = 64 + rnd(BEND[k]);
    am[k] += (to[k] - am[k]) >> 4;
  }
  int8_t* w = big->warp + head * 128;
  for (int32_t a = 0; a < 128; a++) {
    int32_t v = 0;
    for (int32_t k = 0; k < 4; k++) v += am[k] * sn(a * 8 * (k + 1) + ph[k]);
    w[a] = (int8_t)clip(v >> 18, -127, 127);
  }
}

// What the hands go for next: height, foot, belly and where, neck and where, lip
static void choose() {
  int32_t jar[7], bowl[7], bottle[7];
  jar[0] = between(78, 100);
  jar[1] = between(12, 18);
  jar[2] = between(23, 30);
  jar[3] = between(300, 640);
  jar[4] = between(8, 16);
  jar[5] = between(760, 900);
  jar[6] = jar[4] + between(2, 11);
  bowl[0] = between(30, 46);
  bowl[1] = between(9, 13);
  bowl[2] = between(20, 25);
  bowl[3] = between(380, 560);
  bowl[4] = between(25, 28);
  bowl[5] = between(760, 860);
  bowl[6] = between(28, 30);
  bottle[0] = between(98, 105);
  bottle[1] = between(10, 15);
  bottle[2] = between(18, 28);
  bottle[3] = between(200, 420);
  bottle[4] = between(4, 6);
  bottle[5] = between(660, 800);
  bottle[6] = between(6, 11);
  const int32_t k = iabs(k1);
  const int32_t* o = k1 < 0 ? bowl : bottle;
  for (int32_t i = 0; i < 7; i++) form[i] = (jar[i] * (256 - k) + o[i] * k) >> (i == 3 || i == 5 ? 8 : 0);
}
// The radius the hands want at z, 1024 the rim; Q8
static int32_t wanted(int32_t z) {
  int32_t a = form[1], b = form[2], z0 = 0, z1 = form[3];
  if (z > form[5]) {
    a = form[4];
    b = form[6];
    z0 = form[5];
    z1 = 1024;
  } else if (z > form[3]) {
    a = form[2];
    b = form[4];
    z0 = form[3];
    z1 = form[5];
  }
  const int32_t u = clip((z - z0) * 256 / (z1 - z0), 0, 256), e = (u * u * (768 - 2 * u)) >> 16;
  return a + (((b - a) * e) >> 8);
}

// How tall each row stands, all rows one volume and the wall one thickness: low where the pot is wide
static void settle() {
  int32_t sum = 0;
  for (int32_t i = 0; i < M; i++) {
    int32_t v = 4194304 / R[i];
    if (i == 0) v = (v * feed) >> 8;
    else if (i == M - 1) v = (v * (256 - feed)) >> 8;
    hq[i] = v;
    sum += v;
  }
  K = ht * 65536 / sum;
}

static void tick() {
  t++;
  // the wheel, quicker while the hands are on the clay
  rate += ((up >= 0 ? 1500 : 900) - rate) >> 5;
  spin18 = (spin18 + rate) & 0x3ffff;
  feed += 15;
  if (feed >= 256) {
    feed -= 256;
    memmove(R + 1, R, sizeof(R[0]) * (M - 1));
    memmove(S + 1, S, sizeof(S[0]) * (M - 1));
    memmove(wet + 1, wet, sizeof(wet[0]) * (M - 1));
    S[0] = 0;
    lay();
  }
  settle();
  if (wob > 0) wob -= wob > 200 ? 3 : 1;
  if (sag > 0) {
    // it goes: the wall sinks into itself
    sag--;
    ht -= ht > 9000 ? ht >> 6 : 0;
    int32_t h = 0;
    for (int32_t i = 0; i < M; i++) {
      const int32_t z = (h >> 4) * 1024 / ht;
      R[i] += (6900 - ((iabs(z - 420) * 5) >> 1) - R[i]) >> 6;
      h += (K * hq[i]) >> 12;
    }
    return;
  }
  if (up < 0) {
    if (--rest <= 0) {
      if (--passes < 0) {
        if (ht > 80 * 256 && rnd(5) == 0) {
          sag = 70;
          wob = 900;
          passes = 0;
          rest = 40;
          return;
        }
        choose();
        passes = 3;
      }
      up = 0;
    }
  } else {
    ht += (form[0] - ht) >> 6;
    span += (ht - span) >> 6;
    up += 190;
    int32_t h = 0;
    for (int32_t i = 0; i < M; i++) {
      const int32_t y = h >> 4, w = 256 - iabs(y - up) / 15;  // fifteen LEDs either side
      if (w > 0) {
        R[i] += ((wanted(y * 1024 / ht) - R[i]) * w) >> 13;
        S[i] += ((4096 - S[i]) * w) >> 14;
        if (w > 200) wet[i] = 256;
      }
      h += (K * hq[i]) >> 12;
    }
    if (up > ht + 1500) {
      up = -1;
      rest = passes > 0 ? 26 : 120;
    }
  }
  if (!(t & 1))
    for (int32_t i = 0; i < M; i++)
      if (wet[i] > 60) wet[i]--;
}

void setup() { tables(); }

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &throwK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &claysK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &dragK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &pressK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!tablesBuilt) return;
  k1 = knob256(throwK, -256, 256);
  k2 = knob256(claysK, 0, 1024);
  k3 = knob256(dragK, -256, 256);
  k4 = knob256(pressK, -256, 256);
  if (!init) {
    up = -1;
    rs = (uint32_t)esp_random() | 1u;
    now = rnd(NS);
    for (int32_t k = 0; k < 4; k++) {
      ph[k] = rnd(1024);
      am[k] = to[k] = 160;
    }
    choose();
    ht = span = form[0];
    for (int32_t i = 0; i < M; i++) {
      lay();
      R[i] = 5000;
    }
    for (int32_t j = 0; j < 8; j++) {
      settle();
      int32_t h = 0;
      for (int32_t i = 0; i < M; i++) {
        R[i] = wanted((h >> 4) * 1024 / ht);
        h += (K * hq[i]) >> 12;
      }
    }
    for (int32_t i = 0; i < M; i++) {
      S[i] = 4096 * i / (i + 40);
      wet[i] = 200;
    }
    rate = 1200;
    passes = 1;
    rest = 60;
    o1 = k1;
    init = true;
  }
  if (iabs(k1 - o1) > 12) {
    o1 = k1;
    choose();
    passes = 2;
    if (up < 0) rest = 0;
  }
  int32_t us = PFMath::ifloor(dt * 1000000.0f + 0.5f);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  acc += us;
  while (acc >= TICK) {
    acc -= TICK;
    tick();
  }
}

// which clay is there, a round it, 1024 to the turn; 8 more where another is near
static inline int32_t clay(const Row& o, int32_t a) {
  const int32_t j = (a >> 3) & 127, w = o.warp[j];
  return o.lut[((a >> 2) + w + (((o.warp[(j + 1) & 127] - w) * (a & 7)) >> 3)) & 255];
}

// One LED of the wall by the light and which clay is there
static inline uint32_t glaze(const Row& w, const Row& u, int32_t qa, uint32_t l, int32_t v) {
  if (l > 255) v += ((int32_t)((l >> 8) & 255) * w.we) >> 8;
  if (v > 63) v = 63;
  const int32_t k = clay(w, qa + w.at + 3);
  uint32_t c = RAMP[(k & 7) * 64 + v];
  // near an edge between clays, a second look half a LED away, so that it is not a stair
  if (k > 7) c = mix(c, RAMP[(clay(u, qa + u.at - 3) & 7) * 64 + v], 128);
  const int32_t b = (int32_t)(l >> 16);
  return b ? add(c, b >> 1, b, b * 2) : c;
}

// A row that is all wall, with neither ridges nor lobes
static void plain(uint32_t* out, int32_t n, const Row* row, int32_t r, int32_t across, int32_t step) {
  for (uint32_t* const end = out + n; out < end; out++, across += step) {
    const Across& q = ACR[(across >> 16) + 208];
    const Row* w = row - ((r * q.nz) >> 23);
    const uint32_t l = w->lit[q.f];
    *out = glaze(*w, w[1], q.a, l, (int32_t)(l & 255));
  }
}

// From a to b in row y: the room with the pot's shadow on its wall, and the wheel with the slip that rides round on it
static void behind(uint32_t* out, int32_t y, int32_t a, int32_t b, int32_t sh, int32_t sx, int32_t dark, int32_t spin) {
  const uint8_t* room = big->room + y * W;
  // the shadow, from s0 to before s1
  const int32_t s0 = sh ? clip((sx - sh) >> 8, a, b + 1) : b + 1, s1 = sh ? clip((sx + sh + 255) >> 8, s0, b + 1) : b + 1;
  for (int32_t x = a; x < s0; x++) out[x] = WALL[room[x]];
  for (int32_t x = s0; x < s1; x++) out[x] = WALL[(room[x] * (256 - clip((sh - iabs(x * 256 - sx)) >> 3, 0, dark))) >> 8];
  for (int32_t x = s1; x <= b; x++) out[x] = WALL[room[x]];
  if (y < WT) return;
  const Wheel* w = big->wheel + (y - WT) * W + a;
  for (int32_t x = a; x <= b; x++, w++) {
    uint32_t v = w->v;
    if (v == 1) out[x] = 0x1c1a2cu;
    if (v < 2) continue;
    if (w->a >= 0 && sn((w->a + spin) * 2 + w->s) + sn((w->a + spin) * 3 + 300) > 21000) v += 60;
    out[x] = v << 16 | v << 8 | (v + 18);
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!tablesBuilt || !init) {
    for (int32_t p = 0; p < W * H; p++) PFCanvas::setPixel(p & 63, p >> 6, 0, 0, 0);
    PFCanvas::present();
    return;
  }
  const int32_t N = (k2 + 128) >> 8, n = LAYERS[N], spin = spin18 >> 8;
  const int32_t drag = ((k3 < 0 ? 104 - ((-k3 * 104) >> 8) : 104 + ((k3 * WIND[N]) >> 6)) * (span >> 4)) >> 9;
  // the stack of clays round the lump, now and then with a thin sheet between two layers
  const int32_t near = 3 + (drag >> 6);
  if (lutFor != n * 64 + near) {
    lutFor = n * 64 + near;
    uint8_t lay5[256];
    for (int32_t a = 0; a < 256; a++) {
      const int32_t u = a * n, j = u >> 8;
      lay5[a] = (uint8_t)(n < 8 && (u & 255) > 214 && (j & 1) ? 3 : j % 5);
    }
    for (int32_t k = 0; k < NS; k++) {
      uint8_t* o = LUT + k * 256;
      for (int32_t a = 0; a < 256; a++) o[a] = STACK[k][lay5[a]];
      for (int32_t a = 0; a < 256; a++) {
        if ((o[a] & 7) == (o[(a + 1) & 255] & 7)) continue;
        for (int32_t i = 1 - near; i <= near; i++) o[(a + i) & 255] |= 8;
      }
    }
  }
  // finger ridges round the pot, or lobes down it
  const int32_t ridge = k4 < 0 ? -k4 : 0, lobe = k4 > 40 ? k4 - 40 : 0, cut = ridge + lobe;
  int16_t lean[256], dims[256];
  if (cut)
    for (int32_t i = 0; i < 256; i++) {
      // a ridge is a wave; a lobe swells between two creases
      const int32_t d = 16384 - sn(i * (lobe ? 2 : 4));
      lean[i] = (int16_t)((sn(i * (lobe ? 2 : 4) + 256) * cut) >> (lobe ? 18 : 19));
      dims[i] = (int16_t)(256 - (lobe ? (((d * d) >> 14) * cut * 3) >> 16 : (d * cut) >> 16));
    }
  // the wall from the foot up
  int32_t rim = FOOT;
  {
    int32_t h = 0, tw = 0;
    for (int32_t i = 0; i < M; i++) {
      const int32_t y1 = (BASE - h) >> 11;
      h += (K * hq[i]) >> 12;
      const int32_t y0 = imax((BASE - h) >> 11, 0);
      tw += (S[i] * drag) >> 12;  // Q4
      int32_t r = R[i];
      if (up >= 0) {
        // the hand pinches the wall, and it stands out just above
        const int32_t d = (h >> 4) - up, a = iabs(d), b = iabs(d - 1100);
        if (a < 900) r = imax(r - (((900 - a) * 5) >> 3), 900);
        if (b < 1000) r += ((1000 - b) * 3) >> 3;
      }
      const int32_t m = (head - i) & 255, T = tw >> 4, cx = 8064 + ((sn(spin + (h >> 10)) * (((wob + 30) * (h >> 12)) >> 6)) >> 14);
      int32_t rl = r, rg = r;
      if (lobe) {
        const int32_t c = (r * lobe) >> 11;
        rl -= ((16384 - sn(((spin - 256 - T) & 127) * 4)) * c) >> 14;
        rg -= ((16384 - sn(((spin + 256 - T) & 127) * 4)) * c) >> 14;
      }
      for (int32_t y = y1; y >= y0; y--) {
        Row& o = RW[y];
        o.warp = big->warp + m * 128;
        o.lut = LUT + stackOf[m] * 256;
        o.rr = r;
        o.rl = rl;
        o.rg = rg;
        o.cx = cx;
        o.at = spin - T + 8192;
        o.ph = (int16_t)((y * 73 + 4096) & 1023);
        o.we = (int16_t)wet[i];
        if (ridge) {
          o.rl += (sn(o.ph + spin - 256) * ridge * 3) >> 15;
          o.rg += (sn(o.ph + spin + 256) * ridge * 3) >> 15;
        }
        rim = y;
      }
    }
  }
  for (int32_t y = rim; y <= FOOT; y++) RW[y].lit = big->lit + clip(16 + (RW[imin(y + 3, FOOT)].rr - RW[imax(y - 3, rim)].rr) * 12 / 768, 0, 31) * 64;
  RW[FOOT + 1] = RW[FOOT];

  const Row& top = RW[rim];
  const int32_t rt = top.rr, ri = rt - clip(9300000 / K, 400, 1700), out2 = (rt + 128) * (rt + 128), in2 = ri * ri;
  const int32_t p0 = (rim >> 1) - ((rt * TILT) >> 16) - 1, p1 = (FOOT >> 1) + ((RW[FOOT].rr * TILT) >> 16) + 1;
  uint32_t out[W];
  for (int32_t y = 0; y < H; y++) {
    const int32_t j = y * 2;
    const bool inside = j >= rim, solid = inside && j <= FOOT;
    const Row& o = RW[clip(j, rim, FOOT)];
    const int32_t r = o.rr, cx = o.cx, rl = inside ? o.rl : r, rg = inside ? o.rg : r;
    const int32_t x0 = imax(((cx - rl - 128) >> 8) + 1, 0), x1 = imin((cx + rg + 127) >> 8, W - 1);
    const int32_t js = j - 8, sh = js >= rim && js <= FOOT ? RW[js].rr + 700 : 0, sx = RW[clip(js, rim, FOOT)].cx + 3300, dark = imin((js - rim) * 10, 150);
    behind(out, y, 0, solid ? x0 : W - 1, sh, sx, dark, spin);
    if (solid) behind(out, y, x1, W - 1, sh, sx, dark, spin);
    // the pot
    if (y >= p0 && y <= p1) {
      const uint32_t b0 = out[x0], b1 = out[x1];
      const int32_t inv = 8388608 / r, step = inv * 256;
      int32_t across = (x0 * 256 - cx) * inv;
      if (!cut && solid && j - ((r * ACR[208].nz) >> 23) >= rim) plain(out + x0, x1 - x0 + 1, &o, r, across, step);
      else for (int32_t x = x0; x <= x1; x++, across += step) {
        const Across& q = ACR[(across >> 16) + 208];
        int32_t Y = j - ((r * q.nz) >> 23);  // where on the wall
        if (Y > FOOT) continue;
        if (Y < rim || !inside) {
          // the rim, and the far wall seen through the mouth
          const int32_t dx = x * 256 - cx, ey = (j - rim) * 32768 / TILT, d2 = dx * dx + ey * ey;
          if (d2 < in2) {
            const Across& i = ACR[clip(dx * 128 / ri, -128, 128) + 208];
            const int32_t D = clip(j + ((ri * i.nz) >> 23), rim, FOOT);
            out[x] = RAMP[(clay(RW[D], 512 - i.a + RW[D].at) & 7) * 64 + clip(24 + (dx >> 8) - D + rim, 0, 40)];
            continue;
          }
          if (d2 < out2) {
            out[x] = RAMP[(clay(top, (inside ? q.a : 512 - q.a) + top.at) & 7) * 64 + 50];
            continue;
          }
          if (!inside) continue;
          Y = rim;
        }
        const Row& w = RW[Y];
        const int32_t a = q.a + w.at;
        int32_t f = q.f, e = (int32_t)(w.lit - big->lit) >> 6, dim = 256;
        if (cut) {
          const int32_t i = lobe ? (a << 1) & 255 : ((w.ph + q.a + spin) >> 2) & 255;
          dim = dims[i];
          if (lobe) f = clip(f + lean[i], 0, 63);
          else e = clip(e + lean[i], 0, 31);
        }
        const uint32_t l = big->lit[e * 64 + f];
        out[x] = glaze(w, RW[Y + 1], q.a, l, ((int32_t)(l & 255) * dim) >> 8);
      }
      const int32_t c0 = rl - cx + x0 * 256 + 128, c1 = rg + cx - x1 * 256 + 128;
      if (c0 < 256) out[x0] = mix(b0, out[x0], (uint32_t)c0);
      if (c1 < 256) out[x1] = mix(b1, out[x1], (uint32_t)c1);
    }
    for (int32_t x = 0; x < W; x++) PFCanvas::setPixel(x, y, (uint8_t)(out[x] >> 16), (uint8_t)(out[x] >> 8), (uint8_t)out[x]);
  }
  PFCanvas::present();
}
}  // namespace Yeollimun
