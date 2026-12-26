// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Half Under
// Author:  patternflow-lab
// Lineage: original, pattern round 713; pearls that drift and make room for each other, each worked out from its height and its slope, lit by one lamp and cut by a sloping water line
// Twin:    incoming/pattern-study/patterns/half-under.js (the JavaScript is the source of truth)
//
// The device's copy of Half Under, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. A tick, 60 a second, moves four knobs, eleven slow angles and the
// pearls: four sines from a table for each of 34, and for each pair of the ones
// on show, about 90 at the opening, a sum of two squares, with a root and two
// divisions if they touch. A frame takes each of the 14 pearls on show in the
// places where its pool can bring it onto the panel. A pearl has six sines for
// the swells, four roots and nine divisions for the lamp, and then a table from
// its middle to its edge, 64 steps or 128 for one over 13 LEDs, with a division
// and seven multiplies in each. An LED of it is four sums that go up by a step
// from the last one, three multiplies and four look-ups, and where the water's
// edge crosses it, twice that and a mix of the two colours. Nothing here is a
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
const char* const KNOB_LABELS[4] = {"Phase", "Pearls", "Swell", "Tide"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W_ = FRAME_W, H_ = FRAME_H, ONE = 65536;
constexpr int32_t TICK = 16667;  // microseconds, 60 ticks a second
constexpr int32_t N = 34, EDGE = 10 * ONE, DW = 84 * ONE, DH = 168 * ONE, FILL = 2850, LEAST = 24000;  // how many pearls there can be, the pool they drift in, which meets itself at its edges, how far it goes past the panel to the side and half as far as up and down, how much of it they cover, LEDs over pi, and the smallest there is
constexpr int32_t ANGLES = 11;
static const uint32_t GO[ANGLES] = {4785000, 3304000, 2621000, 1253000, 945600, 1139000, 2392000, 2017000, 1511000, 1327000, 1093000};  // how far each slow angle turns in a tick, 2^32 to a turn
static const uint8_t OPEN_[ANGLES] = {0, 41, 81, 0, 16, 0, 0, 90, 200, 0, 64};  // where each one opens, 256 to a turn
static const int32_t SWELL[3][3] = {{330, 600, 49152}, {-690, 400, 36044}, {730, 890, 26214}};  // each swell: 65536ths of a turn for an LED across and down, and how high it is, 65536 to half a pearl
constexpr int32_t LAMP = 30 * 256, REACH = 1024;  // how high the lamp hangs over the water, 256ths of an LED, and how far its light goes, squared, in sixteens
static const uint32_t DRY[5] = {0x000000, 0x281c38, 0xac7c68, 0xfcdab0, 0xfffbec}, WET[5] = {0x000000, 0x0c1640, 0x243c84, 0x587cc4, 0xb8d4fa};  // a pearl out of the water, and one under it, from unlit to lit
constexpr int32_t STEPS = 128, LIGHT = 384;  // how finely a pearl is worked out from its middle out, and light, 256 for all of it and room for what rounding puts over
constexpr int32_t TIP = 190;  // how much the water leans with a swell, 100 as it would
constexpr int32_t DROP = 78643, RUN = 37137, OVER = 300;  // a tap: how deep its ring is, how far it runs in a tick, and when it is over

float phaseK = 0.0f, pearlsK = 2.0f, swellK = 0.0f, tideK = 0.06f;  // where the Lab opens them

static uint32_t* P = nullptr;  // the panel, red, green and blue in one word
static int32_t SIN[1025], POOL[REACH], SPARK[257], DUSK[257], LEAN[STEPS], SIDE[STEPS], MOST[STEPS];
static uint32_t LIT[576], SUNK[576];
static int16_t DIM[168], Q[STEPS], BALL[STEPS], STEEP[STEPS], HOOP[STEPS];  // by how far out on the pearl, squared, 64 steps to its edge
static int16_t HT[STEPS], OUT[STEPS], SLOPE[STEPS], UP[STEPS];  // what the first knob makes of a pearl
static int16_t SH[LIGHT], SP[LIGHT], WH[LIGHT], WP[LIGHT];     // and what the lamp gives it, dry and wet
struct Ply {  // one pearl from its middle out
  int32_t s, top;             // which way it faces, and how far in from the water's edge it is
  int16_t f, e, v, rim, deep;  // how much of that the water's slope takes, how much of the lamp it gets without which way it faces, with and without the eye, how much of an LED is pearl, and how much light the water leaves
};
static Ply PLY[STEPS];
static int32_t SIZE[N], NEAR_[256], px[N], py[N], rad[N], now_[N];  // how large each pearl is beside the others, how much one swells near the lamp, and each pearl: where it is in its pool, how far it reaches, and how large it would be
static uint32_t ph[ANGLES];
static int32_t k_[4], want[4], acc, tap_, tapX, tapY, last_;
static bool fresh = true;
// what draw() works out once for all the pearls of a frame
static int32_t at[ANGLES], low, high, swell, flood, lx, ly, ring, deep;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t iabs(int32_t v) { return v < 0 ? -v : v; }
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
  const uint32_t p = a & 0xff00ff, q = a & 0xff00;
  return ((((p << 8) + ((b & 0xff00ff) - p) * t) >> 8) & 0xff00ff) | (((q << 8) + ((b & 0xff00) - q) * t) >> 8 & 0xff00);
}
static inline int32_t sin16(int32_t a) {
  const int32_t i = (a >> 6) & 1023;
  return SIN[i] + (((SIN[i + 1] - SIN[i]) * (a & 63)) >> 6);
}
static inline int32_t sw(int32_t i) { return sin16((int32_t)(ph[i] >> 16)); }
// where the lamp is, 65536ths of an LED
static int32_t lampX() { return 30 * ONE + sw(3) * 12 + sw(7) * 5; }
static int32_t lampY() { return 61 * ONE + sw(4) * 20 + sw(8) * 8; }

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
  for (int32_t i = 0; i < REACH; i++) POOL[i] = 10486 + mul(55050, g >> 8), g = m24(g, 16721296);  // the light at each distance from the lamp
  g = 16777216;
  for (int32_t i = 0; i < 168; i++) DIM[i] = (int16_t)(80 + ((g * 11) >> 20)), g = m24(g, 16240000);  // and through each depth of water
  for (int32_t i = 0; i <= 256; i++) {
    int32_t a = i * i;
    a = mul(a, a);
    const int32_t b = mul(a, a);
    SPARK[i] = mul(a, b);  // the 12th power
    DUSK[i] = 256 - mul((i * (256 - i)) >> 4, (256 - i) * 35);  // how much green is left where the water's edge lies, which makes it violet
  }
  for (int32_t v = 0; v < 576; v++) {  // the last colour goes on a little, so nothing below has to look
    const int32_t i = imin(v, 511), n = i >> 7, t = (i - n * 128) * 2;
    LIT[v] = blend(DRY[n], DRY[n + 1], t), SUNK[v] = blend(WET[n], WET[n + 1], t);
  }
  for (int32_t i = 0; i < STEPS; i++) {
    const int32_t v = i * 4 + 2, q = root((uint32_t)v * 65536u), up = root((uint32_t)imax(0, 256 - v) * 65536u), far = imax(410, q);
    Q[i] = (int16_t)q;
    MOST[i] = 4194304 / root((uint32_t)(v + 2) * 65536u);  // the most any of it can face to the side
    BALL[i] = (int16_t)(v < 256 ? up : (4096 - q) * 8), STEEP[i] = (int16_t)(v < 256 ? imin(4194304 / up, 33554432 / far) : 33554432 / far);
    const int32_t w = ((q - 2540) * 4096) / 1556, a = iabs(w), in = a < 4096 ? root((uint32_t)(16777216 - w * w)) : 0;
    HOOP[i] = (int16_t)(a < 4096 ? (in * 3) >> 2 : (4096 - a) * 3);
    LEAN[i] = ((in > 1000 && a < 4096 ? clip((w * 8085) / in, -32768, 32768) : w < 0 ? -32768 : 32768) * 1024) / far;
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

static void shape() {  // only while the first knob turns
  const int32_t hoop = imax(0, mul(-k_[0], 52429)), flat_ = mul(imax(0, k_[0]), 50000), up = ONE - flat_, hush = ONE - (hoop >> 2);
  last_ = k_[0];
  for (int32_t i = 0; i < STEPS; i++) {
    const int32_t h = mix(BALL[i], HOOP[i], hoop), a = mix(STEEP[i], LEAN[i], hoop), sl = (a * Q[i]) >> 10, n = 16777216 / root(16777216u + (uint32_t)(sl * sl)), flat = 1048576 / imax(1229, iabs(sl));
    HT[i] = (int16_t)(h >> 4), OUT[i] = (int16_t)((h * flat) >> 12), SLOPE[i] = (int16_t)imin(32767, iabs(sl)), SIDE[i] = clip((a * n) >> 12, -MOST[i], MOST[i]), UP[i] = (int16_t)n;
  }
  const int32_t s1 = mix(10486, 24000, flat_), s2 = mix(26000, 38000, flat_), s3 = mul(up, 14000), w1 = mix(21299, 28000, flat_), w2 = mul(up, 13107), w0 = mul(flat_, 1572864), s0 = mix(9830, 7864, flat_);
  for (int32_t n = 0; n < LIGHT; n++) {
    const int32_t i = imin(n, 256);
    SH[n] = (int16_t)(mul(s0 + ((i * s1) >> 8) + ((((i * i) >> 4) * s2) >> 12), hush) >> 7), SP[n] = (int16_t)(mul(s3, SPARK[i]) >> 7);
    WH[n] = (int16_t)(mul(w0 + ((i * (256 + i)) >> 8) * w1, hush) >> 15), WP[n] = (int16_t)(mul(w2, SPARK[i]) >> 7);
  }
}
// The pearls go with the water and make room for each other, and between them they always cover as much of it.
static void drift() {
  const int32_t one = k_[2] < 0 ? mul(ONE + k_[2], 29491) : mix(29491, ONE, k_[2]), alike = imax(0, -k_[2]), lx = lampX() + EDGE, ly = lampY() + 2 * EDGE, a = ph[9] >> 16, b = ph[10] >> 16, c = ph[6] >> 16, d = ph[5] >> 16;
  const int32_t many = 6 * ONE + k_[1] + ((mul(k_[1], k_[1]) * 3) >> 1);
  int32_t sum = 1;
  for (int32_t i = 0; i < N; i++) {
    const int32_t x = (px[i] - lx) >> 16, y = (py[i] - ly) >> 16, at = (x * x + y * y) >> 4;
    const int32_t v = mul(mul(mix(SIZE[i], 56000, alike), clip(many - i * ONE, 0, ONE)), ONE + mul(one, (at < 256 ? NEAR_[at] : 0) - 29491));
    now_[i] = v, sum += mul(v, v);
    if (tap_ && tap_ < 150) {  // a drop has fallen, and its ring shoves them out as it goes by
      const int32_t x = (px[i] - tapX - EDGE) >> 8, y = (py[i] - tapY - 2 * EDGE) >> 8, l = imax(1, root((uint32_t)(x * x) + (uint32_t)(y * y))), back = 6144 - ((tap_ * RUN) >> 8) + l;
      if (back > 0 && back < 6144) px[i] += ((x * back) / l) * 5, py[i] += ((y * back) / l) * 5;
    }
  }
  const int32_t big = root((uint32_t)(((uint64_t)(FILL + mul(imax(0, k_[3]), 1000)) << 32) / (uint32_t)sum));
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
      x >>= 8, y >>= 8;
      const int32_t d2 = x * x + y * y;
      if (d2 >= r * r) continue;
      const int32_t l = imax(1, root((uint32_t)d2)), mx = ((x * (r - l)) / l) * 40, my = ((y * (r - l)) / l) * 40;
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
  PFParams::apply(input, 0, &phaseK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &pearlsK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &swellK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &tideK, -1.0f, 1.0f, 2.0f / 48.0f);
  const float kv[4] = {phaseK, pearlsK, swellK, tideK};
  for (int32_t i = 0; i < 4; i++) want[i] = clip(PFMath::ifloor(kv[i] * 256.0f + 0.5f), i == 1 ? 0 : -256, i == 1 ? 1024 : 256) * 256;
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

struct Pearl {
  int32_t x0, y0, x1, y1, dx, dy, iv, sh, gx, gy, wx, wy, hn, glow, end;
};
// The LEDs of one pearl: 0 all of it under water, 1 all of it dry, 2 the water's edge goes across it.
template <int WATER>
static void fill(const Pearl& m) {
  const int32_t x0 = m.x0, x1 = m.x1, dx = m.dx, iv = m.iv, sh = m.sh, gx = m.gx, wx = m.wx, hn = m.hn, glow = m.glow, more = iv >> 3, dk0 = (int32_t)(((int64_t)(512 * dx + 65536) * iv) >> 20), over = m.end << sh;
  for (int32_t y = m.y0, dy = m.dy; y <= m.y1; y++, dy += 256) {
    int32_t kk = (int32_t)(((int64_t)(dx * dx + dy * dy) * iv) >> 20), dk = dk0, g = ((dx * gx) >> 8) + ((dy * m.gy) >> 8), w = ((dx * wx) >> 8) + ((dy * m.wy) >> 8);
    uint32_t* o = P + y * W_ + x0;
    for (int32_t x = x0; x <= x1; x++, o++, kk += dk, dk += more, g += gx, w += wx) {
      if (kk >= over) {
        if (dk > 0) break;  // past it, and going away
        continue;
      }
      const Ply& q = PLY[imax(0, kk) >> sh];
      const int32_t rim = q.rim;
      if (!rim) continue;
      const int32_t to = (q.s * (g >> 8)) >> 10, a = imax(0, (to + q.e) >> 4), b = imax(0, ((to + q.v) * hn) >> 16);
      uint32_t c;
      if (WATER == 1) c = LIT[((SH[a] + SP[b]) * glow) >> 16];
      else {
        const int32_t dry = WATER ? ((q.top - (w >> 8) * q.f) >> 11) + 128 : 0;
        if (dry >= 256) c = LIT[((SH[a] + SP[b]) * glow) >> 16];
        else {
          c = SUNK[((((WH[a] + WP[b]) * glow) >> 16) * q.deep) >> 8];
          if (dry > 0) {
            c = blend(c, LIT[((SH[a] + SP[b]) * glow) >> 16], dry);
            c = (c & 0xff00ff) | (((c & 0xff00) * DUSK[dry]) >> 8 & 0xff00);
          }
        }
      }
      if (rim < 256) c = (((c & 0xff00ff) * rim) >> 8 & 0xff00ff) | (((c & 0xff00) * rim) >> 8 & 0xff00);
      const uint32_t u = *o;
      if (u) {
        const uint32_t r1 = u & 0xff0000, g1 = u & 0xff00, b1 = u & 255, r2 = c & 0xff0000, g2 = c & 0xff00, b2 = c & 255;
        c = (r1 > r2 ? r1 : r2) | (g1 > g2 ? g1 : g2) | (b1 > b2 ? b1 : b2);
      }
      *o = c;
    }
  }
}

// One pearl: its middle and how far it reaches, 65536ths of an LED.
static void pearl(int32_t X, int32_t Y, int32_t r) {
  const int32_t rr = r >> 8, ext = r + 40000;
  const int32_t y0 = imax(0, (Y - ext + 65535) >> 16), y1 = imin(H_ - 1, (Y + ext) >> 16), x0 = imax(0, (X - ext + 65535) >> 16), x1 = imin(W_ - 1, (X + ext) >> 16);
  if (x0 > x1 || y0 > y1 || rr < 160) return;
  const int32_t fx = (X - lx) >> 8, fy = (Y - ly) >> 8, f2 = ((fx * fx) >> 8) + ((fy * fy) >> 8), pool = f2 >> 12;
  if (pool >= REACH) return;
  // how deep it lies, 256 to half a pearl
  int32_t z = high, wx = 0, wy = 0;
  for (int32_t i = 0; i < 3; i++) {
    const int32_t u = SWELL[i][0], v = SWELL[i][1], tall = SWELL[i][2], a = mul(X, u) + mul(Y, v) + (i == 1 ? at[i] : -at[i]), c = mul(mul(sin16(a + 16384), tall), swell) >> 4;
    z += mul(mul(sin16(a), tall), swell), wx += c * u, wy += c * v;
  }
  wx = ((wx >> 8) * TIP) >> 8, wy = ((wy >> 8) * TIP) >> 8;  // and how the water slopes there, for an LED
  if (deep) {
    const int32_t tx = (X - tapX) >> 8, ty = (Y - tapY) >> 8, back = ring - root((uint32_t)(((tx * tx) >> 8) + ((ty * ty) >> 8)) * 256u) * 256;  // how far the ring is past it
    if (back > 0 && back < 64 * ONE) z += mul(deep, sin16(back >> 6));
  }
  z = clip(z >> 8, -300, 665);
  const int32_t glow = imin(ONE, POOL[pool] + flood);  // deep water carries the light further
  // which way the lamp is, 4096ths
  const int32_t l0 = (LAMP * 4096) / root((uint32_t)(f2 + 230400) * 256u), Lz = mix(l0, ((l0 * 205) >> 10) - 492, low), side = root((uint32_t)(16777216 - Lz * Lz)), off = imax(768, root((uint32_t)f2 * 256u));
  const int32_t gx = (((-fx * side) / off) * 65536) / rr, gy = (((-fy * side) / off) * 65536) / rr, hn = 16777216 / root((uint32_t)(8192 + 2 * Lz) * 4096u);
  const int32_t iv = (int32_t)(1099511627776LL / (rr * rr)), lean = ((iabs(wx) + iabs(wy)) * rr) >> 12;  // how steep the water is, 4096ths, as the pearl has it
  // from its middle out, in fine steps for a large one and coarse ones for a small one
  const int32_t by = rr > 3300 ? 1 : 2, sh = 13 + by, most = ((iabs(wx) + iabs(wy)) * ((rr >> 8) + 2)) >> 8;  // the most the slope adds before the edge
  const int32_t soft = imin(256, imax(150 - mul(low, 95), 163840 / rr));  // a pearl fades over its last LED or two, and a half moon, which is lit up to its edge, over four
  int32_t lo = 1 << 30, hi = -lo;
  Ply* n = PLY;
  for (int32_t i = by - 1; i < STEPS; i += by, n++) {
    const int32_t edge = OUT[i] * rr, rim = (((edge >> 8) + 128) * soft) >> 8;
    if (rim <= 0 && i > 63) break;
    const int32_t up = UP[i], e = (up * Lz) >> 12, f = (rr * 4096) / imax(1229, SLOPE[i] + lean), t = (HT[i] - z) * f;
    lo = imin(lo, t - most * f), hi = imax(hi, t + most * f);
    n->s = SIDE[i], n->top = t, n->f = (int16_t)f, n->e = (int16_t)e, n->v = (int16_t)(e + up), n->rim = (int16_t)clip(rim, 0, 256), n->deep = DIM[clip((z - HT[i]) >> 2, 0, 167)];
  }
  const int32_t all = lo >> 11 >= 128 ? 256 : hi >> 11 <= -128 ? 0 : -1;  // all of it dry, all of it wet, or the water's edge goes across it
  const Pearl m = {x0, y0, x1, y1, x0 * 256 - (X >> 8), y0 * 256 - (Y >> 8), iv, sh, gx, gy, wx, wy, hn, glow, (int32_t)(n - PLY)};
  all < 0 ? fill<2>(m) : all ? fill<1>(m) : fill<0>(m);
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (last_ != k_[0]) shape();
  for (int32_t i = 0; i < ANGLES; i++) at[i] = (int32_t)(ph[i] >> 16);
  low = mul(imax(0, k_[0]), 50000), lx = lampX(), ly = lampY();
  high = 29491 + (k_[3] < 0 ? mul(-k_[3], 55000) : -mul(k_[3], 42000)), swell = 52429 - mul(22938, iabs(k_[3])), flood = mul(imax(0, -k_[3]), 42000);
  ring = tap_ * RUN, deep = tap_ ? (DROP * (OVER - tap_)) / OVER : 0;

  for (int32_t i = 0; i < N; i++) {
    if (rad[i] <= LEAST) continue;
    const int32_t x = px[i] - EDGE, y = py[i] - 2 * EDGE;
    for (int32_t v = -1; v <= 1; v++)
      for (int32_t u = -1; u <= 1; u++) pearl(x + u * DW, y + v * DH, rad[i]);
  }
  uint32_t* q = P;
  for (int32_t y = 0; y < H_; y++)
    for (int32_t x = 0; x < W_; x++, q++)
      if (const uint32_t c = *q) *q = 0, PFCanvas::setPixel(x, y, c >> 16, (c >> 8) & 255, c & 255);
  PFCanvas::present();
}
}  // namespace HalfUnder
