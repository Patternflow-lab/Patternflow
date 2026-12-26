// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Half Under
// Author:  patternflow-lab
// Lineage: original, pattern round 713; drops of light that drift and make room for each other, each a table from its middle to its edge, split into two lights by where a slow tide stands on it, and the two added up; new colours and knobs, 26 December
// Twin:    incoming/pattern-study/patterns/half-under.js (the JavaScript is the source of truth)
//
// The device's copy of Half Under, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. A tick, 60 a second, moves four knobs, eleven slow angles and the
// drops: four sines from a table for each of 31, and for each pair of the ones
// on show, 66 at the opening, a sum of two squares, with a root and two
// divisions if they touch. A frame takes each of the 12 drops on show in the
// places where its pool can bring it onto the panel. A drop has six sines for
// the tide, five divisions, and a table of 128 steps from its middle to its
// edge, with two multiplies in each. An LED of it is three sums that go up by a
// step from the last one, two look-ups and one multiply, which splits its light
// into blue and pink at once, two halves of one word. Then every lit LED looks
// both up in a table and adds them, three multiplies. The two tables of colour,
// 256 each, are made again only while the last knob turns. Nothing here is a
// float but the knobs, and nothing is allocated after setup().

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
const char* const KNOB_LABELS[4] = {"Hollow", "Drops", "Stretch", "Tint"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W_ = FRAME_W, H_ = FRAME_H, ONE = 65536;
constexpr int32_t TICK = 16667;  // microseconds, 60 ticks a second
constexpr int32_t N = 31, EDGE = 10 * ONE, DW = 84 * ONE, DH = 168 * ONE, FILL = 1600, LEAST = 80000;  // how many drops there can be, the pool they drift in, which meets itself at its edges, how far it goes past the panel to the side and half as far as up and down, how much of it they cover, LEDs over pi, and the smallest that is lit, which comes up over the next two LEDs
constexpr int32_t ANGLES = 11;
static const uint32_t GO[ANGLES] = {4785000, 3304000, 2621000, 1253000, 945600, 1139000, 2392000, 2017000, 1511000, 1327000, 1093000};  // how far each slow angle turns in a tick, 2^32 to a turn
static const uint8_t OPEN_[ANGLES] = {0, 41, 81, 0, 16, 0, 0, 90, 200, 0, 64};  // where each one opens, 256 to a turn
static const int32_t SWELL[3][3] = {{330, 600, 49152}, {-690, 400, 36044}, {730, 890, 26214}};  // each swell of the tide: 65536ths of a turn for an LED across and down, and how high it is
constexpr int32_t EDGES = 400;   // how sharply blue goes over to pink, 256ths
constexpr int32_t REACH = 1024;  // how far the lamp's light goes, squared, in sixteens
constexpr int32_t STEPS = 128, GLOW = 400;  // how finely a drop is worked out from its middle out, and how far its light goes past where the next one begins, 256ths
static const int32_t HOOPS[5][3] = {{0, 4096, 4096}, {1600, 1300, 2300}, {2130, 1000, 1400}, {2450, 680, 830}, {2640, 450, 450}};  // by the first knob, five stops: how far out a drop is brightest, 4096 to its edge, and how far its light fades over inwards and outwards from there
constexpr int32_t THIN = 1800;  // the least LEDs a ring fades over to either side, 1024ths
static const uint32_t PAIRS[5][2][5] = {  // by the last knob, five stops: under the tide and out of it, from unlit to lit
  {{0x000000, 0x103c62, 0x228eb4, 0x48cadc, 0x9ee8f0}, {0x000000, 0x0e1a5c, 0x2352ae, 0x4c90d6, 0x9ac4ee}},
  {{0x000000, 0x142462, 0x3460b6, 0x669cda, 0xaaccf0}, {0x000000, 0x301655, 0x6a3cac, 0xa078d4, 0xceb0ea}},
  {{0x000000, 0x191761, 0x4344b6, 0x7488d8, 0xacc0ee}, {0x000000, 0x4a174a, 0xa43082, 0xda66ac, 0xeca8cc}},
  {{0x000000, 0x36135a, 0x78309e, 0xb468cc, 0xdcaae2}, {0x000000, 0x47102c, 0xa8284c, 0xdc5c72, 0xeea8a8}},
  {{0x000000, 0x4a103a, 0xa8286c, 0xdc5c92, 0xeea6be}, {0x000000, 0x480e14, 0xae2a28, 0xe05e48, 0xf0a486}},
};
constexpr int32_t DROP = 78643, RUN = 37137, OVER = 300;  // a tap: how deep its ring is, how far it runs in a tick, and when it is over

float hollowK = 0.0f, dropsK = 2.0f, stretchK = 0.0f, tintK = 0.06f;  // where the Lab opens them

static uint32_t* P = nullptr;  // the panel, the blue light of an LED in the high half of a word and the pink in the low one
static int32_t SIN[1025];
static uint32_t SIDES[257], A[256], B[256];
static int16_t POOL[REACH], Q[STEPS], DOME[257];
static uint8_t L[STEPS];  // how bright one drop is from its middle out
static int32_t SIZE[N], NEAR_[256], px[N], py[N], rad[N], now_[N];  // how large each drop is beside the others, how much one swells near the lamp, and each drop: where it is in its pool, how far it reaches, and how large it would be
static uint32_t ph[ANGLES];
static int32_t k_[4], want[4], acc, tap_, tapX, tapY, last_;
static bool fresh = true;
// what draw() works out once for all the drops of a frame
static int32_t at[3], lx, ly, slim, tall, crest, inwards, outwards, ring, deep;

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
static int32_t lampX() { return 30 * ONE + sw(3) * 12 + sw(7) * 5; }
static int32_t lampY() { return 61 * ONE + sw(4) * 20 + sw(8) * 8; }
// how much taller a drop is than a round one, and how much narrower, 256ths
static int32_t tallness() { return 256 + mul(k_[2], 420); }

void setup() {
  if (!P) P = (uint32_t*)PFMem::alloc(W_ * H_ * sizeof(uint32_t));
  memset(P, 0, W_ * H_ * sizeof(uint32_t));  // draw() leaves it dark behind it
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
  for (int32_t i = 0; i < REACH; i++) POOL[i] = (int16_t)(150 + ((g * 106) >> 24)), g = m24(g, 16721296);  // the light at each distance from the lamp, 256 to all of it
  for (int32_t i = 0; i < STEPS; i++) Q[i] = (int16_t)root((uint32_t)(2 * i + 1) * 65536u);  // how far out each step of a drop is, 4096 to its edge
  for (int32_t i = 0; i <= 256; i++) {
    const int32_t a = 256 - ((i * i) >> 8), t = imin(256, ((256 - i) * 5) >> 2), u = imin(256, (i * 5) >> 2);
    DOME[i] = (int16_t)((255 * a * a) >> 16);  // how light goes from the brightest part of a drop to its edge
    SIDES[i] = ((uint32_t)((t * t * (768 - 2 * t)) >> 16) << 16) | (uint32_t)((u * u * (768 - 2 * u)) >> 16);  // how much of it is blue and how much pink, by where the tide is: over two thirds of each where they meet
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
  for (int32_t side = 0; side < 2; side++) {
    uint32_t five[5];
    for (int32_t j = 0; j < 5; j++) five[j] = blend(PAIRS[n][side][j], PAIRS[n + 1][side][j], t);
    uint32_t* o = side ? B : A;
    for (int32_t i = 0; i < 256; i++) o[i] = blend(five[i >> 6], five[(i >> 6) + 1], (uint32_t)((i & 63) * 4 + (i >> 6)));
  }
}
// whether a drop is over the panel, across or down, going over from yes to no in 16 LEDs
static inline int32_t over(int32_t v, int32_t far) { return clip((imin(v, far - v) >> 4) + 32768, 0, ONE); }
// The drops go with the water and make room for each other, and between them they always cover as much of it: half of the count is of the whole pool and half of what is over the panel, so the light stays even as they come and go.
static void drift() {
  const int32_t lx = lampX() + EDGE, ly = lampY() + 2 * EDGE, a = ph[9] >> 16, b = ph[10] >> 16, c = ph[6] >> 16, d = ph[5] >> 16;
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
    const int32_t r = imin(28 * ONE, (now_[i] * big) >> 8);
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
  PFParams::apply(input, 1, &dropsK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &stretchK, 0.0f, 1.0f, 1.0f / 48.0f);
  PFParams::apply(input, 3, &tintK, -1.0f, 1.0f, 2.0f / 48.0f);
  const float kv[4] = {hollowK, dropsK, stretchK, tintK};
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

// One drop: its middle and how far it reaches, 65536ths of an LED.
static void drop(int32_t X, int32_t Y, int32_t r) {
  const int32_t far = ((r >> 8) * GLOW) >> 8, rx = (far * slim) >> 8, ry = (far * tall) >> 8;
  const int32_t x0 = imax(0, (X - rx * 256 + 65535) >> 16), x1 = imin(W_ - 1, (X + rx * 256) >> 16), y0 = imax(0, (Y - ry * 256 + 65535) >> 16), y1 = imin(H_ - 1, (Y + ry * 256) >> 16);
  if (x0 > x1 || y0 > y1 || rx < 160) return;
  const int32_t fx = (X - lx) >> 8, fy = (Y - ly) >> 8, glow = (POOL[imin(REACH - 1, (((fx * fx) >> 8) + ((fy * fy) >> 8)) >> 12)] * imin(256, (r - LEAST) >> 9)) >> 8;
  // where the tide is on it, 65536 for one swell at its highest, and how it slopes there, for an LED
  int32_t z = 0, wx = 0, wy = 0;
  for (int32_t i = 0; i < 3; i++) {
    const int32_t u = SWELL[i][0], v = SWELL[i][1], high = SWELL[i][2], a = mul(X, u) + mul(Y, v) + (i == 1 ? at[i] : -at[i]), c = mul(sin16(a + 16384), high) >> 4;
    z += mul(sin16(a), high), wx += c * u, wy += c * v;
  }
  wx = ((wx >> 8) * 402) >> 10, wy = ((wy >> 8) * 402) >> 10;
  if (deep) {
    const int32_t tx = (X - tapX) >> 8, ty = (Y - tapY) >> 8, back = ring - root((uint32_t)(((tx * tx) >> 8) + ((ty * ty) >> 8)) * 256u) * 256;  // how far the ring is past it
    if (back > 0 && back < 64 * ONE) z -= mul(deep, sin16(back >> 6));
  }
  // how bright it is from its middle out
  const int32_t thin = (THIN * 1024) / rx, wide = imax(outwards, thin), rim = imin(crest, 4096 - wide), inner = 1048576 / imax(inwards, thin), outer = 1048576 / wide;
  for (int32_t i = 0; i < STEPS; i++) {
    const int32_t q = Q[i] - rim;
    L[i] = (uint8_t)((DOME[imin(256, (q < 0 ? -q * inner : q * outer) >> 12)] * glow) >> 8);
  }
  const int32_t ix = (int32_t)(1099511627776LL / (rx * rx)), iy = (int32_t)(1099511627776LL / ((int64_t)ry * ry)), dx = x0 * 256 - (X >> 8), more = ix >> 3, lean = ((wx * EDGES) >> 8) * 128;
  const int32_t dq0 = (int32_t)(((int64_t)(512 * dx + 65536) * ix) >> 20), t0 = z + ((dx * wx) >> 8);
  const int64_t across = (int64_t)(dx * dx) * ix;
  for (int32_t y = y0; y <= y1; y++) {
    const int32_t dy = y * 256 - (Y >> 8);
    int32_t q = (int32_t)((across + (int64_t)(dy * dy) * iy) >> 20), dq = dq0, t = 8421376 + (((t0 + ((dy * wy) >> 8)) * EDGES) >> 1);
    uint32_t* o = P + y * W_ + x0;
    for (int32_t x = x0; x <= x1; x++, o++, q += dq, dq += more, t += lean) {
      const int32_t i = q >> 13;
      if (i < STEPS) *o += ((L[imax(0, i)] * SIDES[clip(t >> 16, 0, 256)]) >> 8) & 0xff00ff;
      else if (dq > 0) break;  // past it, and going away
    }
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (last_ != k_[3]) dye();
  for (int32_t i = 0; i < 3; i++) at[i] = (int32_t)(ph[i] >> 16);
  lx = lampX(), ly = lampY(), tall = tallness(), slim = 65536 / tall;
  ring = tap_ * RUN, deep = tap_ ? (DROP * (OVER - tap_)) / OVER : 0;
  const int32_t stop = imin(3, k_[0] >> 14), part = (k_[0] - (stop << 14)) * 4;
  crest = mix(HOOPS[stop][0], HOOPS[stop + 1][0], part), inwards = mix(HOOPS[stop][1], HOOPS[stop + 1][1], part), outwards = mix(HOOPS[stop][2], HOOPS[stop + 1][2], part);

  for (int32_t i = 0; i < N; i++) {
    if (rad[i] <= LEAST) continue;
    const int32_t x = px[i] - EDGE, y = py[i] - 2 * EDGE;
    for (int32_t v = -1; v <= 1; v++)
      for (int32_t u = -1; u <= 1; u++) drop(x + u * DW, y + v * DH, rad[i]);
  }
  // Two lights on one LED add up, and never past all of it.
  uint32_t* o = P;
  for (int32_t y = 0; y < H_; y++)
    for (int32_t x = 0; x < W_; x++, o++) {
      const uint32_t p = *o;
      if (!p) continue;
      *o = 0;
      const uint32_t a = A[p >> 16 > 255 ? 255 : p >> 16], b = B[(p & 65535) > 255 ? 255 : p & 65535];
      const uint32_t r1 = a >> 16, g1 = (a >> 8) & 255, b1 = a & 255, r2 = b >> 16, g2 = (b >> 8) & 255, b2 = b & 255;
      PFCanvas::setPixel(x, y, (uint8_t)(r1 + r2 - ((r1 * r2) >> 8)), (uint8_t)(g1 + g2 - ((g1 * g2) >> 8)), (uint8_t)(b1 + b2 - ((b1 * b2) >> 8)));
    }
  PFCanvas::present();
}
}  // namespace HalfUnder
