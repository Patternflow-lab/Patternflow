// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Half Under
// Author:  patternflow-lab
// Lineage: original, pattern round 713; moons that wander about their places and make room for each other, each a table from its middle to its edge of how it slopes and how much light it holds, lit by one lamp that goes slowly round the panel, and coloured by how far down the panel it is; new colours and knobs, 26 December
// Twin:    incoming/pattern-study/patterns/half-under.js (the JavaScript is the source of truth)
//
// The device's copy of Half Under, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. A tick, 60 a second, moves four knobs and 20 slow angles, works out
// where each of the 8 moons is headed with four sines from a table, and pushes
// apart those that touch: for each pair on show, three at the opening, a sum of
// two squares. A frame takes each moon on show. It has two roots and eight
// divisions, and a table of 128 steps from its middle to its edge with one
// division in each. An LED of it is three sums that go up by a step from the
// last one, five look-ups and four multiplies. Then every lit LED looks up two
// colours and goes between them by how far down the panel it is. The table of
// colour, five rows of 256, is made again only while the last knob turns.
// Nothing here is a float but the knobs, and nothing is allocated after setup().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace HalfUnder {
const char* NAME = "Half Under";
const char* const KNOB_LABELS[4] = {"Hollow", "Pearls", "Stretch", "Tint"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W_ = FRAME_W, H_ = FRAME_H, ONE = 65536;
constexpr int32_t TICK = 16667;  // microseconds, 60 ticks a second
constexpr int32_t N = 8, LEAST = 80000, GAP = 4 * 256;  // how many moons there can be, the smallest that is lit, which comes up over the next two LEDs, and how far apart they keep, 256ths
constexpr int32_t ANGLES = 4;
static const uint32_t GO[ANGLES] = {550000, 240000, 1790000, 290000};  // how far each slow angle turns in a tick, 2^32 to a turn: the lamp round the panel and slower still over that, how far behind the moons it is, and where the colours meet
static const uint8_t OPEN_[ANGLES] = {246, 0, 241, 60};  // where each one opens, 256 to a turn
constexpr int32_t AWAY = 240, AIM = -4000, FAR_ROUND = 5400, ROUND = 3800;  // the lamp is this many LEDs from the middle of the panel, and this far round it from the right, 65536 to a turn: a little above it, and how far that swings in each of its two angles, so it goes from over the panel round to its lower right
static const int32_t MANY[5] = {1, 2, 3, 5, 8};  // by the second knob, five stops: how many moons
static const int32_t BIG[5] = {1769472, 1703936, 1572864, 1409024, 1146880};  // and how large the first one is, which makes room for the others
static const int32_t SIZE[N] = {0, 18, 11, 9, 9, 8, 8, 8};  // how large the others are, LEDs
static const int32_t HOME[N][2] = {{34, 37}, {38, 83}, {13, 108}, {54, 11}, {9, 80}, {54, 111}, {9, 13}, {9, 50}};  // where each keeps near while they are round
static const int32_t LONG[N][2] = {{23, 64}, {45, 84}, {9, 101}, {56, 26}, {38, 28}, {59, 66}, {8, 20}, {33, 108}};  // and where when they are long
static const int32_t ROAM[N][2] = {{9, 11}, {12, 7}, {8, 6}, {5, 6}, {5, 6}, {5, 6}, {5, 6}, {5, 6}};  // how far each goes from there, across and down, LEDs, and half as far again now and then
static const int32_t TALL[5] = {256, 322, 406, 512, 645};  // by the third knob, five stops: how much taller a moon is than a round one, 256ths, and it is as much narrower
constexpr int32_t STEPS = 128;  // how finely a moon is worked out from its middle out
static const int32_t HOLES[5][2] = {{256, 0}, {150, 0}, {12, 0}, {0, 1700}, {0, 3400}};  // by the first knob, five stops: how bright a moon is in its middle beside its edge, 256 to as bright, and how far out its hole goes, 4096 to its edge
static const int32_t PHASE[5] = {0, 0, -300, -450, -1000};  // and how far before a moon the lamp is, 4096ths, which is how much of it is lit
static const int32_t WANE[5] = {100, 600, 900, 900, 600};  // and how far that goes to and fro, one lamp for them all
static const int32_t EASE[5] = {480, 200, 0, 0, 0};  // and how gently it goes from light to dark across it, 1024 to not at all
static const int32_t DUSK[5] = {700, 800, 1024, 1024, 1024};  // and how fast it goes dark on the far side, 1024 to as fast as it goes light on the near one
static const int32_t CLOSED[5] = {70, 0, 0, 80, 760};  // and the light that goes all the way round it, 1024 to all of it
constexpr int32_t THIN = 1000;  // the least a hoop is wide, 256ths of an LED
static const uint32_t TINTS[9][5][6] = {  // by the last knob, nine stops: from high on the panel to low down in five steps, and in each from the dark to the lamp
  {{0x000000, 0x0b053e, 0x0b137f, 0x173bae, 0x346ec4, 0x65a2d7}, {0x000000, 0x11063f, 0x140a7e, 0x0f11a3, 0x2a3bb7, 0x5c72ca}, {0x000000, 0x170740, 0x280d82, 0x3417a8, 0x452fb6, 0x6a5cc7}, {0x000000, 0x1d0841, 0x3d1185, 0x5b20ae, 0x763bbe, 0x9867cf}, {0x000000, 0x230942, 0x521488, 0x8129b4, 0xa447c6, 0xc272d7}},
  {{0x000000, 0x04043b, 0x112b7f, 0x2469b7, 0x3f9acf, 0x6ec1df}, {0x000000, 0x0a053c, 0x0b127b, 0x1a3aac, 0x3663c1, 0x648ed2}, {0x000000, 0x10063e, 0x160a7d, 0x1713a4, 0x2e30b4, 0x5a5ec5}, {0x000000, 0x16073f, 0x2d0e83, 0x451eac, 0x613cbe, 0x8564cc}, {0x000000, 0x1d0840, 0x46128a, 0x7129b5, 0x954ac8, 0xb36fd4}},
  {{0x000000, 0x05093e, 0x163f85, 0x2c8ac0, 0x47b7d6, 0x73d5e4}, {0x000000, 0x05043d, 0x102681, 0x235ab6, 0x3d7ec8, 0x69a1d7}, {0x000000, 0x0b053e, 0x090c7e, 0x1a2bab, 0x3449bb, 0x5f70ca}, {0x000000, 0x10063f, 0x1d0c83, 0x311dac, 0x4e38bb, 0x7662ca}, {0x000000, 0x16073f, 0x37108b, 0x6129b6, 0x8447c5, 0xa56dd2}},
  {{0x000000, 0x070f3c, 0x1e5c82, 0x3cc7c7, 0x4fdbc2, 0x76e8c7}, {0x000000, 0x05083b, 0x174282, 0x318fbd, 0x4cb6d5, 0x76d1e4}, {0x000000, 0x06043b, 0x102481, 0x2756b3, 0x3f71c4, 0x6891d3}, {0x000000, 0x0c053d, 0x0d0981, 0x1c1caa, 0x3935b6, 0x665fc7}, {0x000000, 0x13063f, 0x2e0f8d, 0x5b2cba, 0x7d46c4, 0xa16dd1}},
  {{0x000000, 0x091641, 0x288290, 0x3ac791, 0x48db7e, 0x6fe492}, {0x000000, 0x070e3f, 0x20628e, 0x42cbd0, 0x54e1d0, 0x78e9d8}, {0x000000, 0x05073d, 0x163d8b, 0x3381c0, 0x499dd1, 0x6eb0db}, {0x000000, 0x08053d, 0x0c1486, 0x2436b1, 0x3847bb, 0x5f64c7}, {0x000000, 0x0f063e, 0x280e8f, 0x532bb9, 0x7845c3, 0x9f6cd1}},
  {{0x000000, 0x060c3f, 0x1c538a, 0x37b1c9, 0x52e2e2, 0x78e9e2}, {0x000000, 0x05043d, 0x123083, 0x276bb7, 0x4190cc, 0x6caeda}, {0x000000, 0x0d053e, 0x090b7c, 0x1728a6, 0x3143b7, 0x5e6bc9}, {0x000000, 0x15073f, 0x280d82, 0x3d1ba8, 0x5f37ba, 0x8965cd}, {0x000000, 0x1d0840, 0x4b138a, 0x7b28b3, 0xa447c6, 0xc472d7}},
  {{0x000000, 0x1d0840, 0x4d1387, 0x8125b3, 0xa443c5, 0xc56ed6}, {0x000000, 0x2e0b44, 0x74198f, 0xab29b5, 0xbe42b8, 0xc463b6}, {0x000000, 0x3f0d47, 0x8d1d89, 0xa6248b, 0xb23989, 0xc46097}, {0x000000, 0x430d3d, 0x841964, 0xad2169, 0xc1396b, 0xd1627e}, {0x000000, 0x420c2f, 0x8f1a4d, 0xb61f42, 0xc2353e, 0xd0645f}},
  {{0x000000, 0x440e44, 0x7d1969, 0x9d1d6e, 0xb63877, 0xcc618c}, {0x000000, 0x410d37, 0x83195a, 0xaa1e5b, 0xc0365e, 0xce5b71}, {0x000000, 0x440d2f, 0x8f1a4d, 0xb41e41, 0xbe303b, 0xcb5452}, {0x000000, 0x4b0d27, 0x991a3a, 0xb61d22, 0xc44431, 0xd27054}, {0x000000, 0x4f0d1d, 0x9d1922, 0xc44127, 0xd06b39, 0xda9056}},
  {{0x000000, 0x4d0e2b, 0xa21c49, 0xbf2648, 0xc53e4b, 0xd16666}, {0x000000, 0x500e25, 0xa31b38, 0xbd2329, 0xc7493b, 0xd67a64}, {0x000000, 0x510e1f, 0xa11a27, 0xc43f29, 0xd0693f, 0xdc9263}, {0x000000, 0x520d17, 0xa21f1b, 0xcd6331, 0xd98c43, 0xe3ae63}, {0x000000, 0x520d0f, 0xa83521, 0xd7893a, 0xe2b248, 0xebce64}},
};
static const int32_t STOPS[6] = {0, 30, 82, 140, 200, 255};  // how much light each of those is at
constexpr int32_t DROP = 104858, RUN = 45000, OVER = 300;  // a tap: how deep its ring is, how far it runs in a tick, and when it is over

float hollowK = 0.0f, pearlsK = 2.0f, stretchK = 0.0f, tintK = 0.06f;  // where the Lab opens them

static uint16_t* P = nullptr;  // the panel, a word for an LED: how much of it is moon, 255 to all of it, and in the low byte how bright
static int32_t SIN[1025];
static uint32_t C[5][256];  // what the last knob makes of the colours, from high on the panel to low down
static int16_t Q[STEPS], UP[STEPS];
static int16_t NZ[STEPS], NR[STEPS], FAR_[STEPS];  // one moon from its middle out: how much of it faces up, how much outwards, and how far the light goes round it
static uint8_t SH[STEPS], RIM[STEPS];  // how much light it holds there, and how much of an LED it covers, 255 to all of it
static int32_t px[N], py[N], rad[N];  // each moon: where it is and how far it reaches, 65536ths of an LED
static uint32_t ph[ANGLES], go_[2 * N];
static int32_t k_[4], want[4], acc, tap_, last_;
static bool fresh = true;
// what draw() works out once for all the moons of a frame
static int32_t lx, ly, slim, tall_, phase_, core_, hole_, closed_, ease_, dusk_, ring, deep;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t mul(int32_t a, int32_t b) { return (int32_t)(((int64_t)a * b) >> 16); }
static inline int32_t m24(int32_t a, int32_t b) { return (int32_t)(((int64_t)a * b) >> 24); }
static inline int32_t mix(int32_t a, int32_t b, int32_t t) { return a + mul(b - a, t); }
static int32_t root(uint32_t v) {
  uint32_t r = 0, b = 1u << 30;
  while (b > v) b >>= 2;
  for (; b; b >>= 2) {
    if (v >= r + b) v -= r + b, r = (r >> 1) + b;
    else r >>= 1;
  }
  return (int32_t)r;
}
// two colours, t in 256ths
static inline uint32_t blend(uint32_t a, uint32_t b, uint32_t t) {
  return ((((a & 0xff00ff) * (256 - t) + (b & 0xff00ff) * t) >> 8) & 0xff00ff) | ((((a & 0xff00) * (256 - t) + (b & 0xff00) * t) >> 8) & 0xff00);
}
static inline int32_t sin16(int32_t a) {
  const int32_t i = (a >> 6) & 1023;
  return SIN[i] + (((SIN[i + 1] - SIN[i]) * (a & 63)) >> 6);
}
static inline int32_t slow(int32_t i) { return sin16((int32_t)(ph[i] >> 16)); }
// how much taller a moon is than a round one, and how much narrower, 256ths
static int32_t tallness() {
  const int32_t i = imin(3, k_[2] >> 14);
  return mix(TALL[i], TALL[i + 1], (k_[2] - (i << 14)) * 4);
}

void setup() {
  if (!P) P = (uint16_t*)PFMem::alloc(W_ * H_ * sizeof(uint16_t));
  memset(P, 0, W_ * H_ * sizeof(uint16_t));  // draw() leaves it dark behind it
  for (int32_t i = 0; i <= 256; i++) {  // a quarter of the sine from its powers, 2^24 to one
    const int32_t x = (int32_t)(((int64_t)105414357 * i) >> 10);
    int32_t t = x, v = x;
    for (int32_t n = 2; n < 14; n += 2) t = -(m24(m24(t, x), x) / (n * (n + 1))), v += t;
    v = (v + 128) >> 8;
    SIN[i] = SIN[512 - i] = v;
    SIN[512 + i] = SIN[1024 - i] = -v;
  }
  SIN[1024] = SIN[512] = 0;
  for (int32_t i = 0; i < STEPS; i++) Q[i] = (int16_t)root((uint32_t)(2 * i + 1) * 65536u), UP[i] = (int16_t)root((uint32_t)(16777216 - Q[i] * Q[i]));  // how far out each step of a moon is and how much of it faces up there, 4096 to all of it
  acc = tap_ = 0;
  last_ = -1000000000;
  fresh = true;
}

static void dye() {  // only while the last knob turns
  last_ = k_[3];
  const int32_t to = clip((k_[3] + ONE) * 4, 0, 8 * ONE - 1), n = to >> 16;
  const uint32_t t = (uint32_t)(to & 65535) >> 8;
  for (int32_t side = 0; side < 5; side++) {
    const uint32_t *a = TINTS[n][side], *b = TINTS[n + 1][side];
    for (int32_t i = 0, j = 0; i < 256; i++) {
      if (i > STOPS[j + 1]) j++;
      C[side][i] = blend(blend(a[j], b[j], t), blend(a[j + 1], b[j + 1], t), (uint32_t)(((i - STOPS[j]) * 256) / (STOPS[j + 1] - STOPS[j])));
    }
  }
}
// The moons wander about their places and make room for each other, and none goes over the edge of the panel.
static void drift() {
  const int32_t n = imin(3, k_[1] >> 16), part = k_[1] - n * ONE, many = MANY[n] * ONE + part * (MANY[n + 1] - MANY[n]), e = tallness(), f = 65536 / e;
  for (int32_t i = 0; i < N; i++) {
    const int32_t r = mul(i ? SIZE[i] * ONE : mix(BIG[n], BIG[n + 1], part), clip(many - i * ONE, 0, ONE));
    rad[i] = fresh ? r : rad[i] + ((r - rad[i]) >> 4);
    if (tap_ && tap_ < 150) {  // a drop has fallen, and its ring shoves them out as it goes by
      const int32_t x = (px[i] - 32 * ONE) >> 8, y = (py[i] - 72 * ONE) >> 8, l = imax(1, root((uint32_t)(x * x) + (uint32_t)(y * y))), back = 6144 - ((tap_ * RUN) >> 8) + l;
      if (back > 0 && back < 6144) px[i] += ((x * back) / l) * 26, py[i] += ((y * back) / l) * 26;
    }
    const uint32_t a = go_[2 * i], b = go_[2 * i + 1];
    const int32_t x = mix(HOME[i][0] * ONE, LONG[i][0] * ONE, k_[2]) + (((sin16((int32_t)(a >> 16)) * 2 + sin16((int32_t)(a >> 14))) * ROAM[i][0]) >> 9) * f;
    const int32_t y = mix(HOME[i][1] * ONE, LONG[i][1] * ONE, k_[2]) + (((sin16((int32_t)(b >> 16)) * 2 + sin16((int32_t)(b >> 14))) * ROAM[i][1]) >> 1);
    if (fresh) px[i] = x, py[i] = y;
    px[i] += (x - px[i]) >> 6, py[i] += (y - py[i]) >> 6;
  }
  for (int32_t i = 1; i < N; i++) {
    if (rad[i] <= LEAST) continue;
    for (int32_t j = 0; j < i; j++) {
      if (rad[j] <= LEAST) continue;
      const int32_t x = (((px[i] - px[j]) >> 8) * e) >> 8, y = (((py[i] - py[j]) >> 8) * f) >> 8, r = ((rad[i] + rad[j]) >> 8) + GAP;
      const int64_t d2 = (int64_t)x * x + (int64_t)y * y;
      if (d2 >= r * r) continue;
      const int32_t l = imax(1, root((uint32_t)d2)), gx = (((x * (r - l)) / l) * f * 160) >> 8, gy = (((y * (r - l)) / l) * e * 160) >> 8;
      px[i] += gx, py[i] += gy, px[j] -= gx >> 2, py[j] -= gy >> 2;  // the larger one gives way less
    }
  }
  for (int32_t i = 0; i < N; i++) {
    const int32_t x = imin(32 * ONE, (rad[i] >> 8) * f + 150000), y = imin(64 * ONE, (rad[i] >> 8) * e + 150000);
    px[i] = clip(px[i], x - 32768, W_ * ONE - x - 32768), py[i] = clip(py[i], y - 32768, H_ * ONE - y - 32768);
  }
}
static void step() {
  for (int32_t i = 0; i < 4; i++) k_[i] += (want[i] - k_[i]) >> 2;
  for (int32_t i = 0; i < ANGLES; i++) ph[i] += GO[i];
  for (int32_t i = 0; i < 2 * N; i++) go_[i] += (uint32_t)(2500000 + ((i * 52711 + 40000) & 65535) * 24);  // each moon has a pace of its own, across and down
  if (tap_ && ++tap_ > OVER) tap_ = 0;
  drift();
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &hollowK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &pearlsK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &stretchK, 0.0f, 1.0f, 1.0f / 48.0f);
  PFParams::apply(input, 3, &tintK, -1.0f, 1.0f, 2.0f / 48.0f);
  const float kv[4] = {hollowK, pearlsK, stretchK, tintK};
  for (int32_t i = 0; i < 4; i++) want[i] = clip(PFMath::ifloor(kv[i] * 256.0f + 0.5f), i == 0 || i == 3 ? -256 : 0, i == 1 ? 1024 : 256) * 256;
  if (fresh) {
    for (int32_t i = 0; i < ANGLES; i++) ph[i] = ((uint32_t)OPEN_[i] << 24) + (esp_random() >> 6);
    for (int32_t i = 0; i < 2 * N; i++) go_[i] = ((uint32_t)(i * 23000 + 9000) << 16) + (esp_random() >> 5);
    for (int32_t i = 0; i < 4; i++) k_[i] = want[i];
    for (int32_t i = 0; i < 90; i++) drift(), fresh = false;
  }
  if (input.btnPressed[0]) tap_ = 1;
  acc += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  while (acc >= TICK) acc -= TICK, step();
}

// One moon: its middle and how far it reaches, 65536ths of an LED.
static void moon(int32_t X, int32_t Y, int32_t r) {
  const int32_t rx = ((r >> 8) * slim) >> 8, ry = ((r >> 8) * tall_) >> 8, ex = rx * 256 + 40000, ey = ry * 256 + 40000;
  const int32_t x0 = imax(0, (X - ex + 65535) >> 16), x1 = imin(W_ - 1, (X + ex) >> 16), y0 = imax(0, (Y - ey + 65535) >> 16), y1 = imin(H_ - 1, (Y + ey) >> 16);
  if (x0 > x1 || y0 > y1 || rx < 160) return;
  int32_t show = imin(256, (r - LEAST) >> 9);
  if (deep) {
    const int32_t tx = (X - 32 * ONE) >> 8, ty = (Y - 72 * ONE) >> 8, back = ring - root((uint32_t)(((tx * tx) >> 8) + ((ty * ty) >> 8)) * 256u) * 256;  // how far the ring is past it
    if (back > 0 && back < 64 * ONE) show = mul(show, imax(0, ONE - mul(deep, sin16(back >> 7))));
  }
  // which way the lamp is from it, in 64ths of an LED, and how far. One further off is a little dimmer, and a little fuller.
  const int32_t vx = (lx - X) >> 10, vy = (ly - Y) >> 10, l = root((uint32_t)(vx * vx + vy * vy)), over = (l >> 6) - AWAY, light = (clip(256 - over, 160, 256) * show) >> 8;
  const int32_t up = clip(phase_ + over * 8, -4000, 4000), side = root((uint32_t)(16777216 - up * up));
  const int32_t au = (((vx * side) / l) * 65536) / rx, av = (((vy * side) / l) * 65536) / ry;
  // from its middle out
  const int32_t heart = imin(230, core_ + clip((up + 900) >> 4, 0, imax(0, 110 - (hole_ >> 3))));  // its middle fills as it waxes, so the edge of the shadow never caves in
  const int32_t from = imin(hole_, 4096 - (THIN * 4096) / rx), wide = 4096 - imax(0, from);
  for (int32_t i = 0; i < STEPS; i++) {
    const int32_t q = Q[i], q4 = (((q * q) >> 12) * ((q * q) >> 12)) >> 12, gain = 1130 + ((q4 * 700) >> 12);  // the light holds out along the edge, so the horns end thin
    NZ[i] = (int16_t)((UP[i] * gain) >> 12), NR[i] = (int16_t)gain, FAR_[i] = (int16_t)(q4 >> 5);
    RIM[i] = (uint8_t)clip((((4096 - q) * rx) >> 13) + 36, 0, 255);
    SH[i] = (uint8_t)imin(255, heart + (((256 - heart) * clip(((q - from) * 256) / wide, 0, 256)) >> 8));
  }
  const int32_t ix = (int32_t)(1099511627776LL / (rx * rx)), iy = (int32_t)(1099511627776LL / ((int64_t)ry * ry)), dx = x0 * 256 - (X >> 8), more = ix >> 3, sa = au * 256;
  const int32_t dq0 = (int32_t)(((int64_t)(512 * dx + 65536) * ix) >> 20);
  const int64_t across = (int64_t)(dx * dx) * ix;
  for (int32_t y = y0; y <= y1; y++) {
    const int32_t dy = y * 256 - (Y >> 8);
    int32_t q = (int32_t)((across + (int64_t)(dy * dy) * iy) >> 20), dq = dq0, a = dx * au + dy * av;
    uint16_t* o = P + y * W_ + x0;
    for (int32_t x = x0; x <= x1; x++, o++, q += dq, dq += more, a += sa) {
      const int32_t i = imax(0, q >> 13);
      if (i >= STEPS) {
        if (dq > 0) break;  // past it, and going away
        continue;
      }
      int32_t near = ((NZ[i] * up + NR[i] * (a >> 16)) >> 12) + FAR_[i];
      if (near < 0) near = (near * dusk_) >> 10;
      const int32_t face = closed_ + ((clip(((near * (1024 - ease_)) >> 10) + ease_, 0, 1024) * (1024 - closed_)) >> 10);
      const uint32_t tone = (uint32_t)(((face * SH[i]) >> 10) * light) >> 8, p = ((uint32_t)RIM[i] << 8) | tone;
      if (tone && p > *o) *o = (uint16_t)p;
    }
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (last_ != k_[3]) dye();
  tall_ = tallness(), slim = 65536 / tall_;
  ring = tap_ * RUN, deep = tap_ ? (DROP * (OVER - tap_)) / OVER : 0;
  // one lamp for all of them, past the edge of the panel, going slowly round it
  const int32_t aim = AIM + mul(slow(0), FAR_ROUND) + mul(slow(1), ROUND);
  lx = 32 * ONE + sin16(aim + 16384) * AWAY, ly = 64 * ONE + sin16(aim) * AWAY;
  const int32_t at = clip((k_[0] + ONE) * 2, 0, 4 * ONE - 1), stop = at >> 16, part = at & 65535;
  core_ = mix(HOLES[stop][0], HOLES[stop + 1][0], part), hole_ = mix(HOLES[stop][1], HOLES[stop + 1][1], part), closed_ = mix(CLOSED[stop], CLOSED[stop + 1], part), ease_ = mix(EASE[stop], EASE[stop + 1], part), dusk_ = mix(DUSK[stop], DUSK[stop + 1], part);
  phase_ = mix(PHASE[stop], PHASE[stop + 1], part) + mul(slow(2), mix(WANE[stop], WANE[stop + 1], part));

  for (int32_t i = 0; i < N; i++)
    if (rad[i] > LEAST) moon(px[i], py[i], rad[i]);
  // The colour goes from the upper one to the lower one down the panel.
  const int32_t meet = 29 * ONE + slow(3) * 6;
  uint16_t* o = P;
  for (int32_t y = 0; y < H_; y++) {
    const int32_t down = clip((y * ONE - meet) >> 12, 0, 1023);
    const uint32_t t = (uint32_t)down & 255, *a = C[down >> 8], *b = C[(down >> 8) + 1];
    for (int32_t x = 0; x < W_; x++, o++) {
      const uint32_t p = *o;
      if (!p) continue;
      *o = 0;
      const uint32_t v = blend(a[p & 255], b[p & 255], t), part = (p >> 8) + 1;
      PFCanvas::setPixel(x, y, (uint8_t)(((v >> 16) * part) >> 8), (uint8_t)((((v >> 8) & 255) * part) >> 8), (uint8_t)(((v & 255) * part) >> 8));
    }
  }
  PFCanvas::present();
}
}  // namespace HalfUnder
