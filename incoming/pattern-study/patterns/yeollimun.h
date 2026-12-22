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
// step of the wheel is one walk up those rows. setup() takes 101 KB in one piece from the heap, a third of it for
// how the layers bend at 256 places round each row and a third for which clay that comes to, so that an LED on the
// pot finds its clay in one read. The light on the wall, the wheel from above, the room and the rings of the inside
// are the rest. A frame lays the rows out by half LEDs from the foot up and goes column by column from the near side
// to the far: down the inside if we see into it, down the wall, and what is behind only where the pot is not. An LED
// on the pot is two looks half an LED apart. No libm call runs.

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

float throwK = 0.0f, claysK = 2.0f, dragK = 0.0f, pressK = 0.06f;  // where the Lab opens them

// Clays: in the shade, as they are, in the light
constexpr int32_t ND = 8;
static const uint8_t DYE[ND][3][3] = {
    {{40, 38, 60}, {226, 216, 200}, {255, 255, 255}},  // porcelain
    {{0, 34, 34}, {58, 158, 124}, {196, 255, 220}},  // celadon
    {{46, 6, 4}, {186, 52, 20}, {255, 176, 120}},  // iron red
    {{12, 12, 34}, {37, 40, 78}, {160, 178, 236}},  // ink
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
static const uint8_t WIND[5] = {64, 64, 64, 32, 10};  // how much further Drag may wind them, so that thin ones do not run together
static const int16_t BEND[4] = {700, 420, 260, 150};  // how far the layers may bend, once, twice, three and four times round

static int16_t SIN[1024];              // Bhaskara's sine, 1024 to the turn, Q14
// Across the pot from its left edge at 80 to its right at 336, and as far again past them as a ridge stands out
struct Across {
  int16_t a;   // how far round that is, 1024 to the turn
  int16_t nz;  // how much it faces us, 256 square on
  int16_t f;   // which step of the light
  int16_t none;
};
static Across ACR[417];
static uint32_t RAMP[80 * 8];          // by light, 63 and up the brightest, and by clay
static uint8_t LUT[NS * 256];          // which clay lies where in each stack
static uint32_t WALL[256];             // the room behind by how much light it has

// Where a row of clay stands: which clays are round it, and how far round it has come
struct Clay {
  const uint8_t* skin;
  int32_t at;
};
// The inside by rings from the rim down and in to the middle of the floor
struct Ring : Clay {
  const uint32_t* lit;
  int32_t y, r, inv, rt, cx;  // how far down the panel Q8, and as above
  int16_t ph, dim;            // finger ridge, how much light gets there
  bool flat;                  // on the floor
};

// From the heap
struct Wheel {
  int16_t a;     // how far round, where slip can lie
  uint8_t v, s;  // how bright, and how far out
};
struct Big {
  uint8_t warp[M * 256];   // how the layers bend: where in the stack each place round a row of clay is
  uint8_t skin[M * 256];   // and which clay that is
  // the light by lean and across: the lamp in the top 6 bits, the wet shine in 5, under them the cool light from
  // behind as a colour
  uint32_t lit[32 * 64];
  Wheel wheel[64 * W];     // the wheel from right above
  int32_t reach[W];        // and how far it reaches up and down in each column
  uint8_t room[H * W];     // how much light the room behind has
  Ring rings[128];
};
static Big* big = nullptr;
static bool tablesBuilt = false;

// The clay on the wheel
static int32_t R[M], S[M], hq[M];
static uint16_t wet[M];
static uint8_t stackOf[M];
static uint32_t rs, t;
static int32_t acc, spin18, rate, head, feed, left, now;
static int32_t am[4], to[4], ph[4], dp[4];
static int32_t ht, span, K, form[7], up, passes, rest, wob, sag, tilt4;
static int32_t k1, k2, k3, k4, o1;
static bool init = false;
static int32_t laid;                     // rows of clay not looked up yet
static int32_t lutFor = -1, cutFor = 999;  // the layers LUT was made for, and the press LEAN, DIM and SWELL were

// The wall by half LEDs from the top
struct Row : Clay {
  const uint32_t* lit;     // the light by how it leans
  int32_t rr, inv, rt;     // radius Q8, 128 LEDs over it, and as we look down on it
  int32_t rl, rg, cx;      // the same at the left edge and the right, middle
  int32_t y;               // how far down the panel, Q8
  int16_t ph, we;          // finger ridge, how wet
};
static Row RW[FOOT + 3];
// An LED of the column being drawn: its colour and how much of it the pot covers, 256 all of it
struct Dot {
  uint32_t c;
  int32_t k;
};

// Finger ridges or lobes: how they turn to the light, how dark they lie, how far in
static int16_t LEAN[256], DIM[256], SWELL[256];
static int32_t cut, lobe;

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
    const int32_t q = i > 128 ? 128 : i, nz = isqrt((16384 - q * q) * 4);
    while (a < 256 && SIN[a] < q * 128) a++;
    ACR[208 - i] = {(int16_t)-a, (int16_t)nz, (int16_t)((128 - q) >> 2), 0};
    ACR[208 + i] = {(int16_t)a, (int16_t)nz, (int16_t)imin((128 + q) >> 2, 63), 0};
  }
  for (int32_t j = 0; j < 32; j++)
    for (int32_t i = 0; i < 64; i++) {
      const int32_t q = (i * 2 - 63) * 4, z = isqrt(65536 - q * q), m = (j - 16) * 22, n = isqrt(65536 + m * m);
      const int32_t nx = q * 256 / n, ny = -m * 256 / n, nz = z * 256 / n;
      const int32_t l = clip((-164 * nx - 74 * ny + 184 * nz) >> 8, 0, 256);
      int32_t g = clip((-112 * nx - 70 * ny + 220 * nz) >> 8, 0, 256);
      for (int32_t k = 0; k < 5; k++) g = (g * g) >> 8;
      const int32_t b = clip((236 * nx - 40 * ny - 90 * nz) >> 8, 0, 256);
      big->lit[j * 64 + i] = (uint32_t)(3 + ((l * 39) >> 8)) << 26 | (uint32_t)((g * 30) >> 8) << 21 | (uint32_t)((b * b) >> 11) * 0x010204u;
    }
  for (int32_t y = 0, i = 0; y < 64; y++)
    for (int32_t x = 0; x < W; x++, i++) {
      const int32_t dx = (x * 2 - 63) * 128, dy = (y * 2 - 63) * 128, d = isqrt(dx * dx + dy * dy);
      Wheel& w = big->wheel[i];
      w.a = -1;
      w.v = (uint8_t)(46 + ((sn((d >> 4) * 5) * 9) >> 14) + clip((((-dx >> 7) + 30) * 3) >> 2, 0, 70));
      w.s = (uint8_t)imin(d >> 5, 255);
      if (d > 5600) {
        const int32_t a = ACR[dx * 128 / d + 208].a;
        w.a = (int16_t)((dy < 0 ? 512 - a : a) + 1024);
      }
    }
  for (int32_t x = 0; x < W; x++) big->reach[x] = isqrt(7900 * 7900 - (x * 2 - 63) * (x * 2 - 63) * 16384);
  for (int32_t k = 0; k < ND; k++)
    for (int32_t j = 0; j < 80; j++) {
      const int32_t i = imin(j, 63);
      uint32_t p = 0;
      for (int32_t h = 0; h < 3; h++) {
        const int32_t a = DYE[k][0][h], b = DYE[k][1][h], c = DYE[k][2][h];
        p = p << 8 | (uint32_t)(i < 40 ? a + (b - a) * i / 40 : b + (c - b) * (i - 40) / 23);
      }
      RAMP[j * 8 + k] = p;
    }
  for (int32_t y = 0, p = 0; y < H; y++)
    for (int32_t x = 0; x < W; x++, p++) big->room[p] = (uint8_t)clip(256 - (((x - 18) * (x - 18) * 3 + (y - 46) * (y - 46)) >> 5), 50, 255);
  for (uint32_t g = 0; g < 256; g++) WALL[g] = ((50 * g) >> 8) << 16 | ((36 * g) >> 8) << 8 | ((84 * g) >> 8);
  tablesBuilt = true;
}

// A new row of clay at the foot: which way its layers lie
static void lay() {
  head = (head + 1) & (M - 1);
  laid++;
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
  uint8_t* w = big->warp + head * 256;
  for (int32_t a = 0; a < 256; a++) {
    int32_t v = 0;
    for (int32_t k = 0; k < 4; k++) v += am[k] * sn(a * 4 * (k + 1) + ph[k]);
    w[a] = (uint8_t)(a + (v >> 18));
  }
}

// What the hands go for next: height, foot, belly and where, neck and where, lip
static void choose() {
  int32_t jar[7], bowl[7], bottle[7];
  jar[0] = between(66, 102);
  jar[1] = between(10, 21);
  jar[2] = between(20, 30);
  jar[3] = between(240, 700);
  jar[4] = between(7, 20);
  jar[5] = between(760, 900);
  jar[6] = jar[4] + between(2, 11);
  bowl[0] = between(26, 42);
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

// How far down we look on it, Q4: into a bowl, at a bottle
static inline int32_t eye() { return 992 - (k1 < 0 ? (k1 * 2240) >> 8 : (k1 * 160) >> 8); }

static void tick() {
  t++;
  // the wheel, quicker while the hands are on the clay
  rate += ((up >= 0 ? 1500 : 900) - rate) >> 5;
  spin18 = (spin18 + rate) & 0x3ffff;
  tilt4 += (eye() - tilt4) >> 5;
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
    tilt4 = eye();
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

// which clay is there, a round it, 1024 to the turn
static inline int32_t clay(const Clay& o, int32_t a) { return o.skin[(a >> 2) & 255]; }

// The clay round row i in light v, looked up twice half an LED apart, the second time in row j, so that an edge between
// clays is not a stair
static inline uint32_t look(const Clay& i, const Clay& j, int32_t a, int32_t v) {
  const uint32_t *p = RAMP + v * 8, c = p[clay(i, a + i.at + 3)], d = p[clay(j, a + j.at - 3)];
  return (((c ^ d) & 0xfefefeu) >> 1) + (c & d);
}

// The stack of clays round the lump, now and then with a thin sheet between two layers
static void stackUp(int32_t n) {
  lutFor = n;
  for (int32_t k = 0; k < NS; k++)
    for (int32_t a = 0; a < 256; a++) {
      const int32_t u = a * n, j = u >> 8;
      LUT[k * 256 + a] = STACK[k][n < 8 && (u & 255) > 214 && (j & 1) ? 3 : j % 5];
    }
}

// The rim down column X, and through it the inside: down the far wall, over the floor and up the near one. Returns the
// next LED down.
static int32_t mouth(int32_t X, int32_t rings, int32_t spin, const Row& top, int32_t mid, Dot* col, int32_t cov) {
  const Ring* RI = big->rings;
  const int32_t dx = X - top.cx;
  const Across& q = ACR[((dx * top.inv) >> 16) + 208];
  const int32_t front = q.a, back = 512 - q.a, m0 = (top.rt * q.nz) >> 8;
  const int32_t m1 = iabs(dx) < RI[0].r ? (RI[0].rt * ACR[((dx * RI[0].inv) >> 16) + 208].nz) >> 8 : -256;
  // lobes make a flower of the rim
  const int32_t w0 = SWELL[((back + top.at) << 1) & 255], w1 = SWELL[((front + top.at) << 1) & 255];
  const int32_t a0 = mid - ((m0 * w0) >> 8), a1 = mid - ((m1 * w0) >> 8), b1 = mid + ((m1 * w1) >> 8), b0 = mid + ((m0 * w1) >> 8);
  int32_t i = 0, near = 0, turn = -1, p = 208, m = 0, F = imax((a0 + 127) >> 8, 0);
  for (; F * 256 + 128 <= b0; F++) {
    const int32_t J = F * 256 + 128;
    col[F].k = cov;
    if (J < a1 || J > b1) {
      col[F].c = mix(look(top, top, J < mid ? back : front, 46 - (dx >> 9)), 0xffecd2u, 112);  // wet, it takes the lamp
      continue;
    }
    while (i >= 0) {
      const int32_t d = i < rings ? X - RI[i].cx : 0;
      if (i < rings && iabs(d) < RI[i].r) {
        p = ((d * RI[i].inv) >> 16) + 208;
        m = (RI[i].rt * ACR[p].nz) >> 8;
        if ((near ? RI[i].y + m : RI[i].y - m) >= J) break;
      } else if (!near) {
        near = 1;
        turn = i - 1;
      }
      i += near ? -1 : 1;
    }
    const int32_t o = imax(i, 0), pa = ACR[p].a;
    const Ring& g = RI[o];
    // on the far side, on the near one, or where the one goes over into the other
    int32_t b = near ? pa : 512 - pa, k = near ? 256 : 0;
    if (near && o == turn) {
      k = clip((J - g.y + m) * 128 / (m + 1), 0, 256);
      b = 512 - pa + (((pa * 2 + (p < 208 ? 512 : -512)) * k) >> 8);
    }
    const int32_t z = lobe ? ((b + g.at) << 1) & 255 : ((g.ph + b + spin) >> 2) & 255;
    const uint32_t l = g.lit[g.flat ? 28 : clip(ACR[416 - p].f - LEAN[z], 0, 63)];
    int32_t v = (int32_t)(l >> 26) + (int32_t)((l >> 21) & 31);
    if (!g.flat) v = (((v * (256 - k) + 14 * k) >> 8) * DIM[z]) >> 8;
    col[F].c = look(g, RI[imin(o + 1, rings - 1)], b, (v * g.dim) >> 8);
  }
  return F;
}

static inline void put(int32_t x, int32_t y, uint32_t c) { PFCanvas::setPixel(x, y, (uint8_t)(c >> 16), (uint8_t)(c >> 8), (uint8_t)c); }
// What is behind the pot shows where that is not all
static inline uint32_t under(const Dot& o, uint32_t b) { return o.k > 0 ? mix(b, o.c, (uint32_t)o.k) : b; }

// The room in column x from the LED a to before b, and from dark to before light the pot's shadow on it: how far that
// reaches either side of its middle, the middle and how dark it gets, by two LEDs at a time
struct Shade {
  int32_t r, x, d;
};
static void behindRoom(int32_t x, int32_t a, int32_t b, int32_t dark, int32_t light, const Shade* at, const Dot* col) {
  const uint8_t* room = big->room + a * W + x;
  const int32_t X = x * 256;
  int32_t y = a;
  for (;;) {
    for (const int32_t e = imin(dark, b); y < e; y++, room += W) put(x, y, col[y].k < 256 ? under(col[y], WALL[*room]) : col[y].c);
    if (y >= b) return;
    for (const int32_t e = imin(light, b); y < e; y++, room += W) {
      uint32_t c = col[y].c;
      if (col[y].k < 256) {
        const Shade& s = at[y >> 1];
        c = under(col[y], WALL[(*room * (256 - clip((s.r - iabs(X - s.x)) >> 3, 0, s.d))) >> 8]);
      }
      put(x, y, c);
    }
    dark = H;
  }
}

// The wall at row o, q across it
template <bool CUT>
static inline uint32_t wallAt(const Row* o, const Across& q, int32_t spin) {
  uint32_t l = o->lit[q.f];
  int32_t v = (int32_t)(l >> 26);
  if (CUT) {
    const int32_t i = lobe ? ((q.a + o->at) << 1) & 255 : ((o->ph + q.a + spin) >> 2) & 255;
    l = lobe ? o->lit[clip(q.f + LEAN[i], 0, 63)] : big->lit[clip(((int32_t)(o->lit - big->lit) >> 6) + LEAN[i], 0, 31) * 64 + q.f];
    v = ((int32_t)(l >> 26) * DIM[i]) >> 8;
  }
  v += ((int32_t)((l >> 21) & 31) * o->we) >> 8;
  // the light from behind is only where the lamp is weak, so the sum stays below 255
  return look(o[0], o[1], q.a, v) + (l & 0x1fffffu);
}

// The wall down column X from the row w to end, nearest first, an LED at a time, from the LED at next Q8. The row
// before w was covered by was and came at the height from.
template <bool CUT>
static void wallDown(int32_t X, const Row* rim, const Row* w, const Row* end, int32_t next, int32_t was, int32_t from, int32_t spin, Dot* col) {
  for (; w <= end; w += 2) {
    const int32_t dx = X - w->cx, cov = dx < 0 ? w->rl + dx : w->rg - dx;
    if (was <= 0 || cov <= 0) {
      int32_t J = w->y;
      if (was > 0 || cov > 0) {
        // out of the air, or into it: the edge is put where it is between the two rows
        const Row* const t = cov > 0 || w == rim ? w : w - 2;
        const Across& q = ACR[(((X - t->cx) * t->inv) >> 16) + 208];
        if (cov > 0) J += (w->rt * q.nz) >> 8;
        if (was <= 0) next = imax(next, (from + 255) & ~255);
        for (; next <= J; next += 256) {
          const int32_t k = was + (cov - was) * clip(next - from, 0, J - from) / imax(J - from, 1);
          if (k <= 0) continue;
          col[next >> 8].c = wallAt<CUT>(t, q, spin);
          col[next >> 8].k = k;
        }
      }
      was = cov;
      from = J;
      continue;
    }
    const Across& q = ACR[((dx * w->inv) >> 16) + 208];
    const int32_t J = w->y + ((w->rt * q.nz) >> 8);
    for (; next <= J; next += 256) {
      Dot& to = col[next >> 8];
      const int32_t u = J - next;
      to.c = wallAt<CUT>(w - (u >= 128), q, spin);
      to.k = imin(cov, was) < 256 ? cov - (((cov - was) * imin(u, 256)) >> 8) : cov;
    }
    was = cov;
    from = J;
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!tablesBuilt || !init) {
    for (int32_t p = 0; p < W * H; p++) PFCanvas::setPixel(p & 63, p >> 6, 0, 0, 0);
    PFCanvas::present();
    return;
  }
  const int32_t N = (k2 + 128) >> 8, spin = spin18 >> 8;
  const int32_t drag = ((k3 < 0 ? 104 - ((-k3 * 104) >> 8) : 104 + ((k3 * WIND[N]) >> 6)) * (span >> 4)) >> 9;
  if (lutFor != LAYERS[N]) {
    stackUp(LAYERS[N]);
    laid = M;
  }
  for (int32_t i = imin(laid, M) - 1; i >= 0; i--) {
    const int32_t m = (head - i) & (M - 1);
    const uint8_t* lut = LUT + stackOf[m] * 256;
    for (int32_t a = 0; a < 256; a++) big->skin[m * 256 + a] = lut[big->warp[m * 256 + a]];
  }
  laid = 0;
  // finger ridges round the pot, or lobes down it
  const int32_t ridge = k4 < 0 ? -k4 : 0;
  lobe = k4 > 40 ? k4 - 40 : 0;
  cut = ridge + lobe;
  for (int32_t i = cutFor == k4 ? 256 : 0; i < 256; i++) {
    // a ridge is a wave; a lobe swells between two creases
    const int32_t d = 16384 - sn(i * (lobe ? 2 : 4));
    LEAN[i] = (int16_t)((sn(i * (lobe ? 2 : 4) + 256) * cut) >> (lobe ? 18 : 19));
    DIM[i] = (int16_t)(256 - (((lobe ? (d * d) >> 14 : d) * cut * 3) >> (lobe ? 16 : 17)));
    SWELL[i] = (int16_t)(256 - ((d * lobe) >> 17));
  }
  cutFor = k4;
  // we stand higher over a bowl than over a bottle: how far down we look, 256 straight down, and what is left of a height
  const int32_t tilt = tilt4 >> 4, tall = isqrt(65536 - tilt * tilt), base = BASE - imax(tilt - 58, 0) * 760, foot = base >> 11;
  // the wall from the foot up
  int32_t rim = foot;
  {
    int32_t h = 0, tw = 0, y1 = foot;
    for (int32_t i = 0; i < M; i++) {
      h += (K * hq[i]) >> 12;
      const int32_t y0 = imax((base - ((h * tall) >> 8)) >> 11, 1);
      tw += (S[i] * drag) >> 12;  // Q4
      int32_t r = R[i];
      if (up >= 0) {
        // the hand pinches the wall, and it stands out just above
        const int32_t d = (h >> 4) - up, a = iabs(d), b = iabs(d - 1100);
        if (a < 900) r = imax(r - (((900 - a) * 5) >> 3), 1024);
        if (b < 1000) r += ((1000 - b) * 3) >> 3;
      }
      const int32_t m = (head - i) & (M - 1), T = tw >> 4, cx = 8064 + ((sn(spin + (h >> 10)) * (((wob + 30) * (h >> 12)) >> 6)) >> 14);
      int32_t rl = r, rg = r;
      if (lobe) {
        const int32_t c = (r * lobe) >> 11;
        rl -= ((16384 - sn(((spin - 256 - T) & 127) * 4)) * c) >> 14;
        rg -= ((16384 - sn(((spin + 256 - T) & 127) * 4)) * c) >> 14;
      }
      for (int32_t y = y1; y >= y0; y--) {
        Row& o = RW[y];
        o.skin = big->skin + m * 256;
        o.at = spin - T + 8192;
        o.rr = r;
        o.rl = rl + 128;
        o.rg = rg + 128;
        o.cx = cx;
        o.ph = (int16_t)((y * 73 + 4096) & 1023);
        o.we = (int16_t)wet[i];
        if (ridge) {
          o.rl += (sn(o.ph + spin - 256) * ridge) >> 13;
          o.rg += (sn(o.ph + spin + 256) * ridge) >> 13;
        }
        rim = y;
      }
      y1 = y0;
    }
  }
  for (int32_t y = rim; y <= foot; y++) {
    Row& o = RW[y];
    o.lit = big->lit + clip(16 + (RW[imin(y + 3, foot)].rr - RW[imax(y - 3, rim)].rr) * 12 / 768, 0, 31) * 64;
    if (!((y - rim) & 1)) o.inv = 8388608 / o.rr;  // the wall is walked an LED at a time
    o.rt = (o.rr * tilt) >> 8;
    o.y = y * 128 - 128;
  }
  // where each column of the panel meets the wall first, and where it has left it
  uint8_t first[W], last[W];
  memset(last, 0, sizeof(last));
  memset(first, 1, sizeof(first));
  for (int32_t y = rim, l = W / 2, r = l - 1; y <= foot; y++) {
    while (l > 0 && l * 256 - 256 - RW[y].cx + RW[y].rl > 0) first[--l] = (uint8_t)(y - ((y - rim) & 1));
    while (r < W - 1 && RW[y].cx - r * 256 - 256 + RW[y].rg > 0) first[++r] = (uint8_t)(y - ((y - rim) & 1));
  }
  for (int32_t y = foot, l = W / 2, r = l - 1; y >= rim; y--) {
    while (l > 0 && l * 256 - 256 - RW[y].cx + RW[y].rl > 0) last[--l] = (uint8_t)imin(y + 2, foot + 1);
    while (r < W - 1 && RW[y].cx - r * 256 - 256 + RW[y].rg > 0) last[++r] = (uint8_t)imin(y + 2, foot + 1);
  }
  RW[rim - 1] = RW[rim];
  RW[foot].inv = 8388608 / RW[foot].rr;
  RW[foot + 2] = RW[foot + 1] = RW[foot];
  RW[foot + 1].y += 128;
  // the inside
  const Row& top = RW[rim];
  const int32_t rt = top.rr, mid = rim * 128, wall = clip(9300000 / K, 400, 1000), floor = imin(imax(foot - 4, rim), rim + 96), dark = 3000 * 256 / rt;
  int32_t rings = 0;
  for (int32_t y = rim, k = 16; k > 0; rings++) {
    const Row& o = RW[y];
    Ring& g = big->rings[rings];
    g.skin = o.skin;
    g.at = o.at - imin(16 - k, 13) * 44;
    g.flat = k < 16;
    g.lit = big->lit + (g.flat ? 30 : 31 - ((int32_t)(o.lit - big->lit) >> 6)) * 64;
    g.y = y * 128;
    g.r = (imax(o.rr - wall, 300) * k) >> 4;
    g.inv = 8388608 / g.r;
    g.rt = (g.r * tilt) >> 8;
    g.cx = o.cx;
    g.ph = o.ph;
    g.dim = (int16_t)clip(256 - (((y - rim) * dark) >> 8) - (y - rim) * 110 / imax(floor - rim, 1), 40, 256);
    if (y + 1 <= floor) y++;
    else k--;
  }
  // the row of the wheel there, and the pot's shadow on the wall behind
  const Wheel* wu[H];
  Shade shade[H / 2];
  int32_t shLeft = W * 256, shTop = H, shEnd = 0;  // where it begins across, and down, and where it is over
  for (int32_t y = 0; y < H; y++) {
    wu[y] = big->wheel + clip(((y * 256 + 128 - (base >> 4)) * 256 / tilt >> 8) + 32, 0, 63) * W;
  }
  for (int32_t y = 0; y < H / 2; y++) {
    const int32_t j = y * 4 - 8;
    shade[y] = {0, 0, 0};
    if (j < rim || j > foot) continue;
    shade[y] = {RW[j].rr + 700, RW[j].cx + 3300, imin((j - rim) * 10, 150)};
    shLeft = imin(shLeft, shade[y].x - shade[y].r);
    shTop = imin(shTop, y * 2);
    shEnd = y * 2 + 2;
  }
  const int32_t footR = RW[foot].rr >> 5;
  Dot col[H];
  for (int32_t x = 0; x < W; x++) {
    const int32_t X = x * 256;
    memset(col, 0, sizeof(col));
    const int32_t cov0 = rt - iabs(X - top.cx) + 128;
    const int32_t F = cov0 > 0 ? mouth(X, rings, spin, top, mid, col, cov0) : 0;  // the next LED down
    const Row* w = cov0 > 0 ? &top : RW + first[x];
    int32_t was = imax(cov0, 0), from = top.y - 256;
    if (cov0 <= 0 && w > &top) {
      const int32_t dx = X - w[-2].cx;
      was = dx < 0 ? w[-2].rl + dx : w[-2].rg - dx;
      from = w[-2].y;
    }
    if (cut) wallDown<true>(X, &top, w, RW + last[x], F * 256, was, from, spin, col);
    else wallDown<false>(X, &top, w, RW + last[x], F * 256, was, from, spin, col);
    // what is behind: the room and the pot's shadow there, the wheel with the slip that rides round on it, its edge
    const int32_t reach = (big->reach[x] * tilt) >> 8, w0 = ((base >> 4) - reach + 127) >> 8, w1 = ((base >> 4) + reach + 127) >> 8, w2 = w1 + ((640 * tall) >> 16);
    const int32_t dark = X > shLeft ? shTop : H;
    behindRoom(x, 0, w0, dark, shEnd, shade, col);
    for (int32_t y = w0; y < w1; y++) {
      if (col[y].k >= 256) {
        put(x, y, col[y].c);
        continue;
      }
      const Wheel& e = wu[y][x];
      uint32_t u = e.v;
      if (e.a >= 0) u += (uint32_t)clip((sn((e.a + spin) * 2 + e.s) + sn((e.a + spin) * 3 + 300) - 15000) >> 7, 0, 60);
      u = (u * (uint32_t)clip(96 + (e.s - footR) * 3, 96, 256)) >> 8;
      put(x, y, under(col[y], u << 16 | u << 8 | (u + 18)));
    }
    for (int32_t y = w1; y < w2; y++) put(x, y, col[y].k < 256 ? under(col[y], 0x1c1a2cu) : col[y].c);
    behindRoom(x, w2, H, w2 < shEnd ? dark : H, shEnd, shade, col);
  }
  PFCanvas::present();
}
}  // namespace Yeollimun
