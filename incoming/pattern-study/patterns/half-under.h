// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Half Under
// Author:  patternflow-lab
// Lineage: original, pattern round 713; pearls that drift and make room for each other under one lamp, each a table from its middle to its edge of how it slopes, lit by how squarely it faces the lamp; new colours and knobs, 26 December
// Twin:    incoming/pattern-study/patterns/half-under.js (the JavaScript is the source of truth)
//
// The device's copy of Half Under, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. A tick, 60 a second, moves four knobs, eight slow angles and the
// pearls: four sines from a table for each of 31, and for each pair of the ones
// on show, 66 at the opening, a sum of two squares, with a root and two
// divisions if they touch. A frame takes each of the 12 pearls on show in the
// places where its pool can bring it onto the panel. A pearl has three roots
// and nine divisions, and a table of 128 steps from its middle to its edge with
// two divisions in each. An LED of it is two sums that go up by a step from the
// last one, two look-ups and four multiplies. Then every lit LED looks its
// colour up, two multiplies. The table of colour, 256 long, is made again only
// while the last knob turns. Nothing here is a float but the knobs, and nothing
// is allocated after setup().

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
constexpr int32_t N = 31, EDGE = 10 * ONE, DW = 84 * ONE, DH = 168 * ONE, FILL = 1700, MOST = 19 * ONE, LEAST = 80000;  // how many pearls there can be, the pool they drift in, which meets itself at its edges, how far it goes past the panel to the side and half as far as up and down, how much of it they cover, LEDs over pi, the largest there is, and the smallest that is lit, which comes up over the next two LEDs
constexpr int32_t ANGLES = 8;
static const uint32_t GO[ANGLES] = {1253000, 945600, 1139000, 2392000, 2017000, 1511000, 1327000, 1093000};  // how far each slow angle turns in a tick, 2^32 to a turn: the lamp across and down, two of the currents, the lamp's second way across and down, and the other two currents
static const uint8_t OPEN_[ANGLES] = {0, 16, 0, 0, 90, 200, 0, 64};  // where each one opens, 256 to a turn
constexpr int32_t LAMP = 28 * 256, WRAP = 330, REACH = 1024;  // how high the lamp hangs over the water, 256ths of an LED, how far its light goes round the side of a pearl, 1024 to all of it, and how far it goes over the water, squared, in sixteens
constexpr int32_t STEPS = 128;  // how finely a pearl is worked out from its middle out
static const int32_t HOOPS[5][3] = {{0, 4096, 4096}, {1760, 680, 2336}, {2460, 760, 1636}, {3070, 700, 1026}, {3560, 450, 536}};  // by the first knob, five stops: how far out a pearl is highest, 4096 to its edge, and how far from there it goes down inwards and outwards
constexpr int32_t THIN = 1300;  // the least LEDs a ring goes down over to either side, 1024ths
static const uint32_t TINTS[5][7] = {  // by the last knob, five stops: from the dark side of a pearl to the lamp's
  {0x000000, 0x0d2744, 0x226f7e, 0x31aa7e, 0x4bd884, 0x76e597, 0xc6f4cf},
  {0x000000, 0x14225d, 0x244ea7, 0x2d84bd, 0x3fbdc4, 0x67ddd1, 0xc8f6ee},
  {0x000000, 0x1c0f54, 0x4a259a, 0x3e5dc2, 0x41a1d2, 0x61d0e1, 0xc7f0f5},
  {0x000000, 0x2a1354, 0x7b2e9d, 0x9d44b3, 0xc067c8, 0xdc92d2, 0xf4d7ed},
  {0x000000, 0x41112d, 0x9c274f, 0xc03753, 0xcc5360, 0xd77d78, 0xefcdbe},
};
static const int32_t STOPS[7] = {0, 38, 86, 132, 174, 214, 255};  // how much light each of those is at
constexpr int32_t DROP = 78643, RUN = 37137, OVER = 300;  // a tap: how deep its ring is, how far it runs in a tick, and when it is over

float hollowK = 0.0f, pearlsK = 2.0f, stretchK = 0.0f, tintK = 0.06f;  // where the Lab opens them

static uint16_t* P = nullptr;  // the panel: how much of an LED is pearl in the high half of a word, how brightly it is lit in the low one
static int32_t SIN[1025];
static uint32_t C[256];  // what the last knob makes of the colours
static int16_t POOL[REACH], Q[STEPS], UP[1025];
static uint8_t TONE[1025 + WRAP];
static int16_t NZ[STEPS], NR[STEPS];  // one pearl from its middle out: how much of it faces up and how much outwards
static uint16_t RIM[STEPS];  // and how much of an LED there it covers
static int32_t SIZE[N], NEAR_[256], px[N], py[N], rad[N], now_[N];  // how large each pearl is beside the others, how much one swells near the lamp, and each pearl: where it is in its pool, how far it reaches, and how large it would be
static uint32_t ph[ANGLES];
static int32_t k_[4], want[4], acc, tap_, tapX, tapY, last_;
static bool fresh = true;
// what draw() works out once for all the pearls of a frame
static int32_t lx, ly, slim, tall, crest, inwards, outwards, ring, deep;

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
static inline int32_t sw(int32_t i) { return sin16((int32_t)(ph[i] >> 16)); }
// where the lamp is, 65536ths of an LED
static int32_t lampX() { return 30 * ONE + sw(0) * 12 + sw(4) * 5; }
static int32_t lampY() { return 61 * ONE + sw(1) * 20 + sw(5) * 8; }
// how much taller a pearl is than a round one, and how much narrower, 256ths
static int32_t tallness() { return 256 + mul(k_[2], 420); }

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
  int32_t g = 16777216;
  for (int32_t i = 0; i < REACH; i++) POOL[i] = (int16_t)(36 + ((g * 13) >> 20)), g = m24(g, 16640000);  // the light at each distance from the lamp, 256 to all of it
  for (int32_t i = 0; i <= 1024; i++) UP[i] = (int16_t)root((uint32_t)(1048576 - i * i));  // how much of a slope faces up by how much of it faces outwards, 1024 to all of it
  for (int32_t i = 0; i < STEPS; i++) Q[i] = (int16_t)root((uint32_t)(2 * i + 1) * 65536u);  // how far out each step of a pearl is, 4096 to its edge
  for (int32_t i = 0; i <= 1024 + WRAP; i++) {  // how bright a place on a pearl is by how squarely it faces the lamp, with a small glint where it does
    const int32_t t = (i * 1024) / (1024 + WRAP);
    TONE[i] = (uint8_t)imin(255, (((t * (420 + ((t * 604) >> 10))) >> 10) * 222 >> 10) + (i > 904 + WRAP ? ((i - 904 - WRAP) * (i - 904 - WRAP) * 37) >> 14 : 0));
  }
  for (int32_t i = 0; i < N; i++) {
    const int32_t h = (i * 40503 + 9000) & 65535;
    SIZE[i] = 36000 + mul(mul(mul(h, h), h), 60000);
  }
  g = 16777216;
  for (int32_t i = 0; i < 256; i++) NEAR_[i] = mul(g >> 8, 131072), g = m24(g, 16398000);
  acc = tap_ = 0;
  last_ = -1000000000;
  fresh = true;
}

static void dye() {  // only while the last knob turns
  last_ = k_[3];
  const int32_t to = clip((k_[3] + ONE) * 2, 0, 4 * ONE - 1), n = to >> 16;
  const uint32_t t = (uint32_t)(to & 65535) >> 8;
  for (int32_t i = 0, j = 0; i < 256; i++) {
    if (i > STOPS[j + 1]) j++;
    C[i] = blend(blend(TINTS[n][j], TINTS[n + 1][j], t), blend(TINTS[n][j + 1], TINTS[n + 1][j + 1], t), (uint32_t)(((i - STOPS[j]) * 256) / (STOPS[j + 1] - STOPS[j])));
  }
}
// whether a pearl is over the panel, across or down, going over from yes to no in 16 LEDs
static inline int32_t over(int32_t v, int32_t far) { return clip((imin(v, far - v) >> 4) + 32768, 0, ONE); }
// The pearls go with the water and make room for each other, and between them they always cover as much of it: half of the count is of the whole pool and half of what is over the panel, so the light stays even as they come and go.
static void drift() {
  const int32_t lx = lampX() + EDGE, ly = lampY() + 2 * EDGE, a = ph[6] >> 16, b = ph[7] >> 16, c = ph[3] >> 16, d = ph[2] >> 16;
  const int32_t many = 4 * ONE + ((k_[1] * 5) >> 2) + ((mul(k_[1], k_[1]) * 11) >> 3), e = tallness(), f = 65536 / e;
  int32_t sum = 1, on = 0;
  for (int32_t i = 0; i < N; i++) {
    const int32_t x = (px[i] - lx) >> 16, y = (py[i] - ly) >> 16, at = (x * x + y * y) >> 4;
    const int32_t v = mul(mul(SIZE[i], clip(many - i * ONE, 0, ONE)), ONE + mul(29491, (at < 256 ? NEAR_[at] : 0) - 29491));
    now_[i] = v, sum += mul(v, v), on += mul(mul(v, v), mul(over(px[i] - EDGE, W_ * ONE), over(py[i] - 2 * EDGE, H_ * ONE)));
    if (tap_ && tap_ < 150) {  // a drop has fallen, and its ring shoves them out as it goes by
      const int32_t x = (px[i] - tapX - EDGE) >> 8, y = (py[i] - tapY - 2 * EDGE) >> 8, l = imax(1, root((uint32_t)(x * x) + (uint32_t)(y * y))), back = 6144 - ((tap_ * RUN) >> 8) + l;
      if (back > 0 && back < 6144) px[i] += ((x * back) / l) * 5, py[i] += ((y * back) / l) * 5;
    }
  }
  const int32_t big = root((uint32_t)(((uint64_t)FILL << 32) / (uint32_t)((sum >> 1) + mul(on, 56448) + 1)));
  for (int32_t i = 0; i < N; i++) {
    const int32_t r = imin(MOST, (now_[i] * big) >> 8);
    rad[i] = fresh ? r : rad[i] + ((r - rad[i]) >> 4);
    px[i] += (sin16(mul(py[i], 390) + a) + sin16(mul(py[i], 780) - b)) >> 5;
    py[i] += (sin16(mul(px[i], 780) + c) * 2 + sin16(mul(px[i], 1560) - d)) >> 6;
  }
  for (int32_t i = 1; i < N; i++) {
    if (rad[i] <= LEAST) continue;
    for (int32_t j = 0; j < i; j++) {
      if (rad[j] <= LEAST) continue;
      const int32_t r = (rad[i] + rad[j]) >> 8;
      int32_t x = px[i] - px[j], y = py[i] - py[j];
      if (x > DW >> 1) x -= DW;
      else if (x < -(DW >> 1)) x += DW;
      if (y > DH >> 1) y -= DH;
      else if (y < -(DH >> 1)) y += DH;
      x = ((x >> 8) * e) >> 8, y = ((y >> 8) * f) >> 8;
      const int32_t d2 = x * x + y * y;
      if (d2 >= r * r) continue;
      const int32_t l = imax(1, root((uint32_t)d2)), mx = (((x * (r - l)) / l) * f * 40) >> 8, my = (((y * (r - l)) / l) * e * 40) >> 8;
      px[i] += mx, py[i] += my, px[j] -= mx, py[j] -= my;
    }
  }
  for (int32_t i = 0; i < N; i++) px[i] += px[i] < 0 ? DW : px[i] >= DW ? -DW : 0, py[i] += py[i] < 0 ? DH : py[i] >= DH ? -DH : 0;
}
static void step() {
  for (int32_t i = 0; i < 4; i++) k_[i] += (want[i] - k_[i]) >> 2;
  for (int32_t i = 0; i < ANGLES; i++) ph[i] += GO[i];
  if (tap_ && ++tap_ > OVER) tap_ = 0;
  drift();
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &hollowK, 0.0f, 1.0f, 1.0f / 48.0f);
  PFParams::apply(input, 1, &pearlsK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &stretchK, 0.0f, 1.0f, 1.0f / 48.0f);
  PFParams::apply(input, 3, &tintK, -1.0f, 1.0f, 2.0f / 48.0f);
  const float kv[4] = {hollowK, pearlsK, stretchK, tintK};
  for (int32_t i = 0; i < 4; i++) want[i] = clip(PFMath::ifloor(kv[i] * 256.0f + 0.5f), i == 3 ? -256 : 0, i == 1 ? 1024 : 256) * 256;
  if (fresh) {
    for (int32_t i = 0; i < ANGLES; i++) ph[i] = ((uint32_t)OPEN_[i] << 24) + (esp_random() >> 6);
    for (int32_t i = 0; i < 4; i++) k_[i] = want[i];
    for (int32_t i = 0; i < N; i++) px[i] = (int32_t)(esp_random() >> 16) * 84, py[i] = ((i * 40503 + 20000) & 65535) * 168;
    for (int32_t i = 0; i < 90; i++) drift(), fresh = false;
  }
  if (input.btnPressed[0]) tap_ = 1, tapX = lampX(), tapY = lampY();
  acc += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  while (acc >= TICK) acc -= TICK, step();
}

// One pearl: its middle and how far it reaches, 65536ths of an LED.
static void pearl(int32_t X, int32_t Y, int32_t r) {
  const int32_t rx = ((r >> 8) * slim) >> 8, ry = ((r >> 8) * tall) >> 8, ex = rx * 256 + 40000, ey = ry * 256 + 40000;
  const int32_t x0 = imax(0, (X - ex + 65535) >> 16), x1 = imin(W_ - 1, (X + ex) >> 16), y0 = imax(0, (Y - ey + 65535) >> 16), y1 = imin(H_ - 1, (Y + ey) >> 16);
  if (x0 > x1 || y0 > y1 || rx < 160) return;
  const int32_t fx = (X - lx) >> 8, fy = (Y - ly) >> 8, f2 = ((fx * fx) >> 8) + ((fy * fy) >> 8);
  int32_t glow = (POOL[imin(REACH - 1, f2 >> 12)] * imin(256, (r - LEAST) >> 9)) >> 8;
  if (deep) {
    const int32_t tx = (X - tapX) >> 8, ty = (Y - tapY) >> 8, back = ring - root((uint32_t)(((tx * tx) >> 8) + ((ty * ty) >> 8)) * 256u) * 256;  // how far the ring is past it
    if (back > 0 && back < 32 * ONE) glow = mul(glow, imax(0, ONE - mul(deep, sin16(back >> 6))));
  }
  // which way the lamp is, 4096ths
  const int32_t off = imax(256, root((uint32_t)f2 * 256u)), Lz = (LAMP * 4096) / root((uint32_t)(f2 + ((LAMP * LAMP) >> 8)) * 256u), side = root((uint32_t)(16777216 - Lz * Lz));
  const int32_t gx = (((-fx * side) / off) * 65536) / rx, gy = (((-fy * side) / off) * 65536) / ry;
  // from its middle out
  const int32_t thin = (THIN * 1024) / rx, wide = imax(outwards, thin), high = imin(crest, 4096 - wide), inner = imax(inwards, thin);
  for (int32_t i = 0; i < STEPS; i++) {
    const int32_t q = Q[i], u = clip(((q - high) * 1024) / (q < high ? inner : wide), -1024, 1024), out = imin(4096 - q, high > 0 ? q - high + inner : 4096);
    NZ[i] = UP[u < 0 ? -u : u], NR[i] = (int16_t)clip((u * 4096) / q, -16384, 16384), RIM[i] = (uint16_t)(clip(((out * rx) >> 12) + 128, 0, 255) << 8);
  }
  const int32_t ix = (int32_t)(1099511627776LL / (rx * rx)), iy = (int32_t)(1099511627776LL / ((int64_t)ry * ry)), dx = x0 * 256 - (X >> 8), more = ix >> 3, g1 = gx * 256;
  const int32_t dq0 = (int32_t)(((int64_t)(512 * dx + 65536) * ix) >> 20);
  const int64_t across = (int64_t)(dx * dx) * ix;
  for (int32_t y = y0; y <= y1; y++) {
    const int32_t dy = y * 256 - (Y >> 8);
    int32_t q = (int32_t)((across + (int64_t)(dy * dy) * iy) >> 20), dq = dq0, g = dx * gx + dy * gy;
    uint16_t* o = P + y * W_ + x0;
    for (int32_t x = x0; x <= x1; x++, o++, q += dq, dq += more, g += g1) {
      const int32_t i = imax(0, q >> 13);
      if (i >= STEPS) {
        if (dq > 0) break;  // past it, and going away
        continue;
      }
      if (!RIM[i]) continue;
      const uint16_t p = (uint16_t)(RIM[i] | ((TONE[clip(((NZ[i] * Lz + NR[i] * (g >> 16)) >> 12) + WRAP, 0, 1024 + WRAP)] * glow) >> 8));
      if (p > *o) *o = p;
    }
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (last_ != k_[3]) dye();
  lx = lampX(), ly = lampY(), tall = tallness(), slim = 65536 / tall;
  ring = tap_ * RUN, deep = tap_ ? (DROP * (OVER - tap_)) / OVER : 0;
  const int32_t stop = imin(3, k_[0] >> 14), part = (k_[0] - (stop << 14)) * 4;
  crest = mix(HOOPS[stop][0], HOOPS[stop + 1][0], part), inwards = mix(HOOPS[stop][1], HOOPS[stop + 1][1], part), outwards = mix(HOOPS[stop][2], HOOPS[stop + 1][2], part);

  for (int32_t i = 0; i < N; i++) {
    if (rad[i] <= LEAST) continue;
    const int32_t x = px[i] - EDGE, y = py[i] - 2 * EDGE;
    for (int32_t v = -1; v <= 1; v++)
      for (int32_t u = -1; u <= 1; u++) pearl(x + u * DW, y + v * DH, rad[i]);
  }
  uint16_t* o = P;
  for (int32_t y = 0; y < H_; y++)
    for (int32_t x = 0; x < W_; x++, o++) {
      const uint32_t p = *o;
      if (!p) continue;
      *o = 0;
      const uint32_t c = blend(0, C[p & 255], (p >> 8) + 1);
      PFCanvas::setPixel(x, y, (uint8_t)(c >> 16), (uint8_t)(c >> 8), (uint8_t)c);
    }
  PFCanvas::present();
}
}  // namespace HalfUnder
