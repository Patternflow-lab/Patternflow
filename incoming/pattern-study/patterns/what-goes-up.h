// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: What Goes Up
// Author:  patternflow-lab
// Lineage: original, pattern round 719; arches of clear glass drawn row by row, each a bright rim that fades inward and lets the others show through, and light that keeps the time of a thrown ball
// Twin:    incoming/pattern-study/patterns/what-goes-up.js (the JavaScript is the source of truth)
//
// The device's copy of What Goes Up, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. The panel is drawn a row at a time, and a row is a line of 64 sums of
// light. An arch works out once a row how wide it is there, where its middle
// is and how steep its rim runs on either side: two square roots from a table
// and three divides. The same row says how high the light is, and a table
// turns that into when it was thrown, so how bright each side is costs one
// look-up. An LED is then a square, a product that says how far it is from
// the edge, and one look-up for the glass. The arches add up and none hides
// another, so past the rim every second LED is worked out, in the clear glass
// every fourth, and the ones between are halves. The colour is mixed once an
// LED, at the end of the row. Nothing here is a float but the knobs, and
// nothing is allocated after setup().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace WhatGoesUp {
const char* NAME = "What Goes Up";
const char* const KNOB_LABELS[4] = {"Fan", "Arches", "Point", "Fall"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W_ = FRAME_W, H_ = FRAME_H, TICK = 16667, BASE_ = 37376, MOST = 12, THROWS = 3, LIT = 2048;  // microseconds, 60 ticks a second; where the arches stand, 256ths of an LED down; how many arches and how many handfuls at once; how many steps of light, as many as seven arches can add up to
constexpr uint32_t RISE[5] = {0x000000, 0x0a1a1c, 0x1c4a4c, 0x74b0b0, 0xfaf8f0};  // what a level of light looks like going up
constexpr uint32_t FALL[5] = {0x000000, 0x181428, 0x4a4070, 0xaca0d2, 0xfff8ee};  // and coming down
constexpr uint32_t GO[5] = {1300000, 421000, 581000, 2620000, 1937000};  // the slow angles, 4294967296ths of a turn in a tick
constexpr uint32_t FROM[5] = {3937053355u, 0, 0, 1500000000u, 2500000000u};  // where they start

float fanK = 0.0f, archesK = 2.0f, pointK = 0.0f, fallK = 0.06f;  // where the Lab opens them

static uint32_t *UP_ = nullptr, *DOWN_ = nullptr;
static int16_t SIN[1025], ROOT[1025], FLIGHT[1025], wide[1025], run_[1024];
static uint16_t PART[LIT], ACROSS[1024];
static int32_t k_[4], want[4], age[THROWS], next_ = 0, point = 1 << 20, tick_ = 0, acc = 0;
static uint32_t ph[5];
static bool first = true;

struct Arch {
  int32_t c, lean, w2, inv, top, at, fade, e, x, above, before, ul, ur, dl, dr, goes, soft;  // where its middle is and how far its head leans, its width squared, one over its height, its first row, how far its light has gone; half its width squared and its middle on this row, and on the row before; the light going up and coming down, on the left and on the right, and how fast one side goes over into the other, 65536ths an LED
};

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t iabs(int32_t v) { return v < 0 ? -v : v; }
static inline int32_t sin14(int32_t a) {
  const int32_t i = (a >> 6) & 1023;
  return SIN[i] + (((SIN[i + 1] - SIN[i]) * (a & 63)) >> 6);
}
static uint32_t hash(uint32_t n) {
  uint32_t h = (n * 374761393u) ^ 0x5bd1e995u;
  h = (h ^ (h >> 13)) * 1103515245u;
  return h ^ (h >> 16);
}
static int32_t root(int32_t of) {
  const uint32_t v = (uint32_t)of;
  uint32_t r = 0;
  for (uint32_t b = 1u << 15; b; b >>= 1)
    if ((r + b) * (r + b) <= v) r += b;
  return (int32_t)r;
}
// The root of 16ths of an LED squared, 256ths of an LED.
static inline int32_t wide16(int32_t v) {
  if (v <= 0) return 0;
  const int32_t n = (31 - __builtin_clz((uint32_t)v)) & ~1, q = v << (22 - n), i = q >> 14;  // 256 to 1023
  return ((ROOT[i] + (((ROOT[i + 1] - ROOT[i]) * ((q >> 6) & 255)) >> 8)) << 6) >> (15 - (n >> 1));
}
// The colours of a sum of light, which saturates like film.
static uint32_t* ramp(const uint32_t* S) {
  uint32_t* C = (uint32_t*)PFMem::alloc(LIT * sizeof(uint32_t));
  uint32_t e = 16777216;
  for (int32_t i = 0; C && i < LIT; i++) {
    const int32_t light = 1023 - (int32_t)(((uint64_t)e * 1023) / 16777216), n = light >> 8, f = light & 255;
    e = (uint32_t)(((uint64_t)e * 65070) / 65536);
    C[i] = 0;
    for (int32_t b = 16; b >= 0; b -= 8) {
      const int32_t p = (S[n] >> b) & 255, q = (S[n + 1] >> b) & 255;
      C[i] = (C[i] << 8) | (uint32_t)(p + (((q - p) * f) >> 8));
    }
  }
  return C;
}

static int32_t ease(int32_t a, int32_t b, int32_t v) {
  const int32_t u = clip(imax(0, v - a) * 256 / (b - a), 0, 256);
  return (u * u * (768 - 2 * u)) >> 16;
}

void setup() {
  if (!UP_) UP_ = ramp(RISE);
  if (UP_ && !DOWN_) DOWN_ = ramp(FALL);
  if (!DOWN_) return;
  for (int32_t i = 0; i <= 512; i++) {  // Bhaskara's rational sine
    const int32_t v = i * (512 - i), q = (int32_t)(((int64_t)v * 262144) / (1310720 - 4 * v));
    SIN[i] = (int16_t)q, SIN[i + 512] = (int16_t)-q;
  }
  for (int32_t i = 0; i <= 1024; i++) ROOT[i] = (int16_t)root(i << 18);
  for (int32_t i = 0; i < LIT; i++) PART[i] = (uint16_t)(65536 / imax(2, i));
  for (int32_t i = 0; i < 1024; i++)  // how much light an arch has, from an LED outside its edge inward, 32nds of an LED: a rim that is brightest two LEDs in, and the clear glass it fades to eight LEDs in. 256ths
    ACROSS[i] = (uint16_t)((ease(-16, 48, i - 32) * (26 + ((134 * (256 - ease(32, 256, i - 32))) >> 8))) >> 8);
  for (int32_t u = 0, i = 0; u <= 8192; u += 2) {  // when the light is so high, 1024ths of the top: it keeps the time of a thrown ball, fast at the foot and slow at the top. 16384ths of the way over
    const int32_t s = sin14((u + ((sin14(u << 2) * 1434) >> 14)) << 1);
    while (i <= 1024 && i * 16 <= s) FLIGHT[i++] = (int16_t)u;
    if (u == 8192)
      while (i <= 1024) FLIGHT[i++] = (int16_t)u;
  }
  for (int32_t i = 0; i < THROWS; i++) age[i] = 1 << 20;
  first = true, acc = 0, next_ = 0, tick_ = 0, point = 1 << 20;
}

// How wide an arch is at each height, squared, Q14.
static void shape() {
  const int32_t p = k_[2], a = p < 0 ? -p : (p * 180) >> 8;  // never all the way to a point
  point = p;
  for (int32_t i = 0; i <= 1024; i++) {
    const int32_t h = i * 16, h2 = (h * h) >> 14, round = root((16384 - h2) << 14);
    const int32_t end = p < 0 ? root((16384 - ((h2 * h2) >> 14)) << 14) : ((16384 - h) * (13926 + ((h * 9) >> 4))) >> 14;  // a vault, or a lancet
    const int32_t v = ((round + (((end - round) * a) >> 8)) * (4900 + ((h * 11484) >> 14))) >> 14;
    wide[i] = (int16_t)((v * v) >> 14);
  }
}

static void step() {
  for (int32_t i = 0; i < 4; i++) {
    const int32_t d = want[i] - k_[i], e = d >> 3;
    k_[i] += e ? e : d > 0 ? 1 : 0;
  }
  for (int32_t i = 0; i < 5; i++) ph[i] += GO[i];
  tick_ = (int32_t)((uint32_t)tick_ + 1u);
  for (int32_t i = 0; i < THROWS; i++)
    if (age[i] < 1 << 20) age[i]++;
}

void update(float dt, const InputFrame& input) {
  if (!DOWN_) return;
  static float* const knob[4] = {&fanK, &archesK, &pointK, &fallK};
  static const float RANGE[4][2] = {{-1.0f, 1.0f}, {1.0f, 4.0f}, {-1.0f, 1.0f}, {-1.0f, 1.0f}};
  for (int32_t i = 0; i < 4; i++) {
    const float lo = RANGE[i][0], hi = RANGE[i][1];
    PFParams::apply(input, i, knob[i], lo, hi, (hi - lo) / 48.0f);
    want[i] = clip(PFMath::ifloor(*knob[i] * 256.0f + 0.5f), i == 1 ? 256 : -256, i == 1 ? 1024 : 256);
  }
  if (first) {
    first = false;
    const uint32_t seed = esp_random();
    for (uint32_t i = 0; i < 5; i++) ph[i] = FROM[i] + (hash(seed + i) >> 5);  // near the pose it opens best in, never quite the same
    for (int32_t i = 0; i < 1024; i++) {  // the light on its way round, 64 stretches of it
      const uint32_t c = (uint32_t)i >> 4;
      const int32_t f = (i & 15) * 16, a = (int32_t)(hash(seed + 9 + c) >> 23), b = (int32_t)(hash(seed + 9 + ((c + 1) & 63)) >> 23), e = (f * f * (768 - 2 * f)) >> 16;
      const int32_t t = clip((((a + (((b - a) * e) >> 8) - 256) * 3) >> 2) + 90, 0, 256);
      run_[i] = (int16_t)((t * t * (768 - 2 * t)) >> 16);
    }
    for (int32_t i = 0; i < 4; i++) k_[i] = want[i];
  }
  if (input.btnPressed[0]) age[next_] = 0, next_ = (next_ + 1) % THROWS;
  acc += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  while (acc >= TICK) acc -= TICK, step();
}

// How high a row is on an arch, 16384ths of its height.
static inline int32_t high(const Arch& o, int32_t v) { return ((BASE_ - v) * o.inv) >> 16; }
// Half its width there, squared, which goes on under nought above the top, and where its middle is.
static inline void rim(const Arch& o, int32_t v, int32_t& e, int32_t& x) {
  const int32_t at = high(o, v), over = at > 16384, u = imin(32768, at), h = over ? 32768 - u : u, i = h >> 4, f = over ? 16384 : u;
  const int32_t w = wide[i] + (((wide[imin(1024, i + 1)] - wide[i]) * (h & 15)) >> 4);
  e = ((over ? -w : w) * o.w2) >> 10;
  x = o.c + ((o.lean * ((f * (6554 + ((f * 9830) >> 14))) >> 14)) >> 14);
}
// How steep the rim is there, for its distance.
static inline int32_t steep(int32_t v, int32_t half) {
  const int32_t a = iabs(v);
  return imax(64, a > half ? a + ((half * 106) >> 8) : half + ((a * 106) >> 8));
}
// How much light passes a place on an arch now.
static inline int32_t glow(int32_t t, const Arch& o, int32_t i, int32_t part, int32_t env, int32_t up) {
  const int32_t a = (((t * 7) >> 3) - o.at) & 262143, b = a >> 8, r = run_[b] + (((run_[(b + 1) & 1023] - run_[b]) * (a & 255)) >> 8);
  int32_t g = imax(0, 120 + (((r - 120) * part) >> 8));
  for (int32_t n = 0; up && n < THROWS; n++) {
    if (age[n] >= 900) continue;
    const int32_t d = ((age[n] - i * 4) * 60 - 1600 - t) >> 4, w = d < 0 ? 128 + d : 128 - d / 6;  // a handful, and the tail behind it
    if (w > 0) g += (w * w * 300) >> 14;
  }
  g = (imin(420, g) * env) >> 8;
  return imin(400, 24 + ((g * 170) >> 8) + ((g * g * 225) >> 16));
}

// The colour of a sum of light, q 256ths of the way from teal to silver.
static inline uint32_t tone(int32_t v, int32_t q) {
  const uint32_t a = UP_[v], b = DOWN_[v], ra = a & 0xff00ffu, ga = a & 0xff00u, f = (uint32_t)q;
  return ((((ra << 8) + ((b & 0xff00ffu) - ra) * f) >> 8) & 0xff00ffu) | ((((ga << 8) + ((b & 0xff00u) - ga) * f) >> 8) & 0xff00u);
}

// One arch on one row: what an LED of it needs.
struct Row {
  int32_t cx, e, ml, mr, m0, sm, xa, xb;
  uint32_t left, right, first, tends;
  // How far inside the edge an LED is, 32nds of an LED, and the light there: sixteen bits going up, sixteen coming down.
  inline __attribute__((always_inline)) uint32_t look(int32_t x, int32_t& d) const {
    const int32_t dx = x * 256 - cx, off = e - ((dx * dx) >> 8);
    uint32_t p;
    if (x < xa)
      d = (off * ml) >> 18, p = left;
    else if (x > xb)
      d = (off * mr) >> 18, p = right;
    else
      d = (off * (m0 + sm * x)) >> 18, p = first + tends * (uint32_t)x;
    return d <= -16 ? 0 : ((((p >> 7) & 0x01ff01ffu) * ACROSS[imin(1023, d + 32)]) >> 6) & 0x03ff03ffu;
  }
  // From the rim inward to the clear glass: every LED at first, then every second one and halves between.
  inline __attribute__((always_inline)) uint32_t edge(uint32_t* sum, int32_t x, int32_t dir, int32_t stop, int32_t& at) const {
    int32_t d;
    uint32_t a = look(x, d);
    sum[x] += a;
    while (x != stop && d < 256) {
      const int32_t by = d >= 64 && x + dir != stop ? 2 : 1;
      const uint32_t b = look(x + by * dir, d);
      if (by > 1) sum[x + dir] += ((a + b) >> 1) & 0x7fff7fffu;
      sum[x += by * dir] += a = b;
    }
    at = x;
    return a;
  }
};

void draw() {
  if (!DOWN_) return;
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  const int32_t p0 = (int32_t)(ph[0] >> 16), p1 = (int32_t)(ph[1] >> 16), p2 = (int32_t)(ph[2] >> 16), p3 = (int32_t)(ph[3] >> 16), p4 = (int32_t)(ph[4] >> 16);
  if (point != k_[2]) shape();
  const int32_t count = 520 + ((k_[1] * 290) >> 8), part = 10 + (((k_[3] + 256) * 300) >> 9);
  const int32_t lag = 37548 + ((k_[0] * (k_[0] < 0 ? 25000 : 12000)) >> 8) + ((sin14(p2) * 8344) >> 14), swing = 256 + ((k_[0] * 50) >> 8), turn = p0 + ((sin14(p1) * 9387) >> 14);
  const int32_t stretch = 256 + ((imax(0, k_[2]) * 50) >> 8);
  int32_t up = 0;  // how many handfuls are in the air
  for (int32_t i = 0; i < THROWS; i++) up += age[i] < 900;
  Arch arch[MOST];
  int32_t n = 0;
  for (; n < MOST; n++) {  // from the inmost arch to the widest
    const int32_t z = 200 + ((2 * n + 1) * 524288) / count;  // 4096ths
    if (z > 4300) break;
    const int32_t th = turn - ((z * lag) >> 12), w = (((3700 + ((z * 50) >> 4)) * stretch) >> 8) + ((sin14(p3 - ((z * 52152) >> 12)) * 384) >> 14), h = 12800 + ((z * 136) >> 4) + ((sin14(p4 - ((z * 41722) >> 12)) * 1280) >> 14);
    Arch& o = arch[n];
    o.c = 8192 + ((sin14(th + 16384) * 10 * swing) >> 14), o.lean = (sin14(th) * 13 * swing) >> 14;
    o.w2 = (w * w) >> 12, o.inv = 1073741824 / h, o.top = imax(0, (BASE_ - h) >> 8);
    o.at = (int32_t)(((uint32_t)tick_ * (uint32_t)(16 + ((n * 5) & 7)) - (uint32_t)(n * 23456)) & 262143u), o.fade = clip((4300 - z) >> 1, 0, 256), o.goes = 0;
    rim(o, o.top * 256, o.e, o.x), rim(o, o.top * 256 - 256, o.above, o.before);
  }
  uint32_t sum[W_], rise[W_], bend[W_];
  for (int32_t y = 0; y < H_; y++) {
    for (int32_t x = 0; x < W_; x++) sum[x] = rise[x] = bend[x] = 0;  // the light on every LED, quarters of a step: sixteen bits going up, sixteen coming down; and the clear glass, 64ths, as what it rises by at an LED and how that changes
    for (int32_t i = 0; i < n; i++) {
      Arch& o = arch[i];
      if (y < o.top) continue;
      const int32_t e = o.e, cx = o.x;
      int32_t below, after;
      rim(o, y * 256 + 256, below, after);
      const int32_t half = wide16(e), slope = (half * (after - o.before)) >> 9, curve = (below - o.above) >> 2;  // half its width; and how the rim runs, left and right
      o.above = e, o.before = cx, o.e = below, o.x = after;
      const int32_t nl = steep(slope - curve, half), nr = steep(slope + curve, half), reach = e + imax(nl, nr);
      if (reach <= 0) continue;
      const int32_t far = wide16(reach), x0 = imax(0, (cx - far + 255) >> 8), x1 = imin(W_ - 1, (cx + far) >> 8);
      if (x0 > x1) continue;
      const int32_t ml = 4194304 / nl, mr = 4194304 / nr;
      if (!(y & 1) || !o.goes) {  // the light changes slowly, so it is worked out every second row
        const int32_t u = imin(16384, high(o, y * 256)), j = u >> 4, t = FLIGHT[j] + (((FLIGHT[imin(1024, j + 1)] - FLIGHT[j]) * (u & 15)) >> 4), env = ((141 + ((((u * u) >> 14) * 128) >> 14)) * o.fade) >> 8;
        const int32_t bl = glow(t, o, i, part, env, up), br = glow(16384 - t, o, i, part, env, up), tl = clip((t - 4096) >> 5, 0, 128), q = (tl * tl * (768 - 2 * tl)) >> 16;
        o.dl = ((bl * q) >> 8) + 2, o.ur = ((br * q) >> 8) + 2, o.ul = bl + 4 - o.dl, o.dr = br + 4 - o.ur;
        o.goes = imax(1024, half), o.soft = 11184810 / o.goes;
      }
      const int32_t ul = o.ul, ur = o.ur, dl = o.dl, dr = o.dr, goes = o.goes, soft = o.soft;
      const int32_t su = ((ur - ul) * soft) >> 9, sd = ((dr - dl) * soft) >> 9, sm = ((mr - ml) * soft) >> 16;
      Row r;
      r.cx = cx, r.e = e, r.ml = ml, r.mr = mr, r.sm = sm, r.m0 = ((ml + mr) >> 1) - ((sm * (cx >> 2)) >> 6);
      r.xa = (cx - ((goes * 3) >> 2) + 255) >> 8, r.xb = (cx + ((goes * 3) >> 2)) >> 8;  // the LEDs it goes over between
      r.left = ((uint32_t)ul << 7) + ((uint32_t)dl << 23), r.right = ((uint32_t)ur << 7) + ((uint32_t)dr << 23), r.tends = (uint32_t)su + ((uint32_t)sd << 16);  // both in one number, 128ths
      r.first = (uint32_t)(((ul + ur) << 6) - ((su * (cx >> 2)) >> 6)) + ((uint32_t)(((dl + dr) << 6) - ((sd * (cx >> 2)) >> 6)) << 16);  // where they would stand at the first LED
      const int32_t mid = clip(cx >> 8, x0, x1);
      int32_t from, to;
      uint32_t b;
      const uint32_t a = r.edge(sum, x0, 1, mid, from);
      if (mid < x1)
        b = r.edge(sum, x1, -1, mid + 1, to);
      else if (from < x1)
        to = x1, b = r.look(x1, below), sum[x1] += b;
      else
        continue;
      const int32_t c = to - from;
      if (c < 2) continue;
      const int32_t over = (((int32_t)(b & 65535u) - (int32_t)(a & 65535u)) * PART[c] + 2048) >> 12, down = (((int32_t)(b >> 16) - (int32_t)(a >> 16)) * PART[c] + 2048) >> 12;
      const uint32_t tilt = (uint32_t)over + ((uint32_t)down << 16), begin = ((a & 65535u) << 4) + ((a >> 16) << 20) + 0x280028u;  // a straight run between the two, and as much more as rounding can take away
      rise[from + 1] += begin + tilt, rise[to] -= begin + tilt * (uint32_t)(c - 1);
      if (c > 2) bend[from + 2] += tilt, bend[to] -= tilt;
    }
    uint32_t run = 0, v = 0;
    for (int32_t x = 0; x < W_; x++) {
      run += bend[x], v += run + rise[x];
      const uint32_t all = sum[x] + ((v >> 4) & 0x0fff0fffu);
      const int32_t down = (int32_t)(all >> 16), n = ((int32_t)(all & 65535u) + down) >> 2;
      if (n < 9) continue;  // under what the panel shows
      const uint32_t c = tone(n, ((down >> 2) * PART[n]) >> 8);
      PFCanvas::setPixel(x, y, (uint8_t)(c >> 16), (uint8_t)(c >> 8), (uint8_t)c);
    }
  }
  PFCanvas::present();
}
}  // namespace WhatGoesUp
