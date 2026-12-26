// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: What Goes Up
// Author:  patternflow-lab
// Lineage: original, pattern round 719; arches drawn row by row from the front to the back, each a dark seam and a body of light that hides the ones behind, and light that keeps the time of a thrown ball
// Twin:    incoming/pattern-study/patterns/what-goes-up.js (the JavaScript is the source of truth)
//
// The device's copy of What Goes Up, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. The panel is drawn a row at a time, and a row is a line of 64 sums and
// a line of 64 colours. An arch works out once a row how wide it is there,
// where its middle is and how steep its rim runs on either side: two square
// roots from a table and three divides. The same row says how high the light
// is, and a table turns that into when it was thrown, so how bright each side
// is costs one look-up. An LED is then a square, a product that says how far
// it is from the edge, one look-up for the light and the shade together,
// and the colour. Well inside an arch only every second or every
// fourth LED is worked out, and the ones between are halves. LEDs that the
// arches in front already hide are passed over in one step. Nothing here is a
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

namespace WhatGoesUp {
const char* NAME = "What Goes Up";
const char* const KNOB_LABELS[4] = {"Fan", "Arches", "Point", "Fall"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W_ = FRAME_W, H_ = FRAME_H, TICK = 16667, BASE_ = 37376, MOST = 12, THROWS = 3;  // microseconds, 60 ticks a second; where the arches stand, 256ths of an LED down; how many arches and how many handfuls at once
constexpr uint32_t OPEN = 256u << 22;  // an LED with nothing on it yet
constexpr uint32_t RISE[5] = {0x000000, 0x0a1a1e, 0x1c4850, 0x78b0b8, 0xf8faf6};  // what a level of light looks like going up
constexpr uint32_t FALL[5] = {0x000000, 0x22161a, 0x704e50, 0xdcb8b0, 0xfff8f2};  // and coming down
constexpr uint32_t GO[5] = {1300000, 421000, 581000, 2620000, 1937000};  // the slow angles, 4294967296ths of a turn in a tick
constexpr uint32_t FROM[5] = {3937053355u, 0, 0, 1500000000u, 2500000000u};  // where they start

float fanK = 0.0f, archesK = 2.0f, pointK = 0.0f, fallK = 0.06f;  // where the Lab opens them

static uint32_t *UP_ = nullptr, *DOWN_ = nullptr, *ACROSS = nullptr;
static int16_t SIN[1025], ROOT[1025], FLIGHT[1025], wide[1025], run_[1024];
static uint16_t PART[1024];
static int32_t k_[4], want[4], age[THROWS], next_ = 0, point = 1 << 20, tick_ = 0, acc = 0;
static uint32_t ph[5];
static bool first = true;

struct Arch {
  int32_t c, lean, w2, inv, top, at, fade, e, x, above, before;  // where its middle is and how far its head leans, its width squared, one over its height, its first row, how far its light has gone; half its width squared and its middle on this row, and on the row before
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
  uint32_t* C = (uint32_t*)PFMem::alloc(1024 * sizeof(uint32_t));
  uint32_t e = 16777216;
  for (int32_t i = 0; C && i < 1024; i++) {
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
  if (!ACROSS) {
    if (!UP_) UP_ = ramp(RISE);
    if (UP_ && !DOWN_) DOWN_ = ramp(FALL);
    if (DOWN_) ACROSS = (uint32_t*)PFMem::alloc(1024 * sizeof(uint32_t));
    if (!ACROSS) return;
  }
  for (int32_t i = 0; i <= 512; i++) {  // Bhaskara's rational sine
    const int32_t v = i * (512 - i), q = (int32_t)(((int64_t)v * 262144) / (1310720 - 4 * v));
    SIN[i] = (int16_t)q, SIN[i + 512] = (int16_t)-q;
  }
  for (int32_t i = 0; i <= 1024; i++) ROOT[i] = (int16_t)root(i << 18);
  for (int32_t i = 0; i < 1024; i++) PART[i] = (uint16_t)(65536 / imax(2, i));
  for (int32_t i = 0; i < 1024; i++) {  // from an LED outside the edge inward, 32nds of an LED: a dark seam, a body that is brightest five LEDs in and keeps under half of it further in, and what is left of the light behind, 256ths each
    const int32_t d = i - 32, in = clip((d + 16) * 32, 0, 1024), body = 20 + ((((236 * ease(24, 176, d)) >> 8) * (256 - ((146 * ease(160, 520, d)) >> 8))) >> 8);
    ACROSS[i] = (uint32_t)((in * body) >> 10) | ((uint32_t)(256 - (in >> 2)) << 9);
  }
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
  if (!ACROSS) return;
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
  return (imin(420, g) * env) >> 8;
}

// The colour of a sum of light, q 256ths of the way from teal to silver; nothing under what the panel shows.
static inline uint32_t tone(int32_t v, int32_t q) {
  if (v < 9) return 0;
  if (!(q & 255)) return q ? DOWN_[v] : UP_[v];
  const uint32_t a = UP_[v], b = DOWN_[v], ra = a & 0xff00ffu, ga = a & 0xff00u, f = (uint32_t)q;
  return ((((ra << 8) + ((b & 0xff00ffu) - ra) * f) >> 8) & 0xff00ffu) | ((((ga << 8) + ((b & 0xff00u) - ga) * f) >> 8) & 0xff00u);
}
static inline uint32_t mixed(uint32_t sum) {  // of what the arches in front and behind add up to
  const int32_t down = (int32_t)(sum >> 11), v = imin(1023, (int32_t)(sum & 2047) + down);
  return tone(v, imin(256, (down * PART[v]) >> 8));
}
static inline uint32_t between(uint32_t a, uint32_t b) { return (a & b) + (((a ^ b) & 0xfefefeu) >> 1); }

// One arch on one row: what an LED of it needs.
struct Row {
  int32_t cx, e, over, ml, mr, bl, br, ql, qr;
  // How far inside the edge an LED is, 32nds of an LED; how much light it has there, how far that is over to silver, and the look-up with what is left of the light behind.
  inline __attribute__((always_inline)) int32_t look(int32_t x, int32_t& v, int32_t& q, uint32_t& a) const {
    const int32_t dx = x * 256 - cx, m = 128 + ((dx * over) >> 8), off = e - ((dx * dx) >> 8);
    int32_t d, b;
    if (m <= 0)
      d = (off * ml) >> 18, b = bl * 256, q = ql;
    else if (m >= 256)
      d = (off * mr) >> 18, b = br * 256, q = qr;
    else
      d = (off * (ml + (((mr - ml) * m) >> 8))) >> 18, b = bl * 256 + (br - bl) * m, q = (ql * 256 + (qr - ql) * m) >> 8;
    if (d <= -16) return d;
    a = ACROSS[imin(1023, d + 32)], v = (b * (int32_t)(a & 511)) >> 16;
    return d;
  }
};

void draw() {
  if (!ACROSS) return;
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  const int32_t p0 = (int32_t)(ph[0] >> 16), p1 = (int32_t)(ph[1] >> 16), p2 = (int32_t)(ph[2] >> 16), p3 = (int32_t)(ph[3] >> 16), p4 = (int32_t)(ph[4] >> 16);
  if (point != k_[2]) shape();
  const int32_t count = 576 + ((k_[1] * 377) >> 8), part = 10 + (((k_[3] + 256) * 300) >> 9);
  const int32_t lag = 37548 + ((k_[0] * (k_[0] < 0 ? 25000 : 12000)) >> 8) + ((sin14(p2) * 8344) >> 14), swing = 256 + ((k_[0] * 50) >> 8), turn = p0 + ((sin14(p1) * 9387) >> 14);
  const int32_t stretch = 256 + ((imax(0, k_[2]) * 50) >> 8);
  int32_t up = 0;  // how many handfuls are in the air
  for (int32_t i = 0; i < THROWS; i++) up += age[i] < 900;
  Arch arch[MOST];
  int32_t n = 0;
  for (; n < MOST; n++) {  // from the inmost arch, which stands in front, to the widest
    const int32_t z = ((2 * n + 1) * 524288) / count;  // 4096ths
    if (z > 4300) break;
    const int32_t th = turn - ((z * lag) >> 12), w = (((3072 + ((z * 54) >> 4)) * stretch) >> 8) + ((sin14(p3 - ((z * 52152) >> 12)) * 384) >> 14), h = 12800 + ((z * 136) >> 4) + ((sin14(p4 - ((z * 41722) >> 12)) * 1280) >> 14);
    Arch& o = arch[n];
    o.c = 8192 + ((sin14(th + 16384) * 13 * swing) >> 14), o.lean = (sin14(th) * 17 * swing) >> 14;
    o.w2 = (w * w) >> 12, o.inv = 1073741824 / h, o.top = imax(0, (BASE_ - h) >> 8);
    o.at = (int32_t)(((uint32_t)tick_ * (uint32_t)(16 + ((n * 5) & 7)) - (uint32_t)(n * 23456)) & 262143u), o.fade = clip((4300 - z) >> 1, 0, 256);
    rim(o, o.top * 256, o.e, o.x), rim(o, o.top * 256 - 256, o.above, o.before);
  }
  uint32_t row[W_], out[W_];
  for (int32_t y = 0; y < H_; y++) {
    for (int32_t x = 0; x < W_; x++) row[x] = OPEN, out[x] = 0;  // nine bits of what still shows through, eleven of silver, eleven of teal
    int32_t from = W_, to = -1;  // LEDs next to each other that are hidden already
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
      const int32_t far = wide16(reach);
      int32_t x0 = imax(0, (cx - far + 255) >> 8), x1 = imin(W_ - 1, (cx + far) >> 8), start = -1, last = 0;
      if (x0 >= from && x0 <= to) x0 = to + 1, start = from;
      if (x1 >= from && x1 <= to) x1 = from - 1, last = to + 1;
      if (x0 > x1) continue;
      const int32_t ml = 4194304 / nl, mr = 4194304 / nr;
      const int32_t u = imin(16384, high(o, y * 256)), j = u >> 4, t = FLIGHT[j] + (((FLIGHT[imin(1024, j + 1)] - FLIGHT[j]) * (u & 15)) >> 4), env = ((141 + ((((u * u) >> 14) * 128) >> 14)) * o.fade) >> 8;
      const int32_t gl = glow(t, o, i, part, env, up), gr = glow(16384 - t, o, i, part, env, up), tl = clip((t - 4096) >> 5, 0, 128), ql = (tl * tl * (768 - 2 * tl)) >> 16;
      const int32_t bl = imin(420, 24 + ((gl * 170) >> 8) + ((gl * gl * 225) >> 16)), br = imin(420, 24 + ((gr * 170) >> 8) + ((gr * gr * 225) >> 16));
      const Row a = {cx, e, 43690 / imax(64, half), ml, mr, bl, br, ql, 256 - ql};  // over: how fast one side goes over into the other
      int32_t d = 0, v = 0, q = 0, done = -1, d2 = 0, v2 = 0, q2 = 0;
      uint32_t at = 0, at2 = 0;
      for (int32_t x = x0; x <= x1; x++) {
        const uint32_t there = row[x];
        const int32_t left = (int32_t)(there >> 22);
        if (left < 6) {  // hidden
          if (start < 0) start = x;
          if (x == from) x = to;
          continue;
        }
        if (x == done)  // it was looked at from a few LEDs back
          d = d2, v = v2, q = q2, at = at2;
        else
          d = a.look(x, v, q, at);
        if (d < 16 || there != OPEN) {
          if (d > -16) {
            const int32_t some = (v * left) >> 8, down = (some * q) >> 8, still = (left * (int32_t)(at >> 9)) >> 8;
            const uint32_t sum = ((there & 4194303u) + (uint32_t)(some - down) + ((uint32_t)down << 11)) | 1u;
            row[x] = sum + ((uint32_t)still << 22);
            if (still < 6) {  // hidden from here on, so this is what it shows
              out[x] = mixed(sum);
              if (start < 0) start = x;
              continue;
            }
          }
          if (start >= 0 && x - 1 - start > to - from) from = start, to = x - 1;
          start = -1;
          continue;
        }
        if (start < 0) start = x;
        uint32_t c = tone(v, q);  // nothing in front of it, and nothing to be seen behind
        out[x] = c, row[x] = 1;
        while (d >= 32 && done < x) {  // well inside, every second LED or every fourth, and halves between
          const int32_t by = d >= 176 && x + 4 <= x1 && (row[x + 1] | row[x + 2] | row[x + 3] | row[x + 4]) == OPEN ? 4 : 2;
          if (x + by > x1 || (row[x + 1] | row[x + 2]) != OPEN) break;
          d = a.look(x + by, v, q, at);
          if (d < 16) {
            done = x + by, d2 = d, v2 = v, q2 = q, at2 = at;
            break;
          }
          const uint32_t next = tone(v, q);
          uint32_t mid = between(c, next);
          if (by == 4 && d < 176) a.look(x + 2, v, q, at), mid = tone(v, q);  // the seam is near, and it is no straight line
          if (by == 4)
            out[x + 1] = between(c, mid), out[x + 2] = mid, out[x + 3] = between(mid, next), row[x + 3] = row[x + 4] = 1;
          else
            out[x + 1] = mid;
          row[x + 1] = row[x + 2] = 1, x += by, out[x] = c = next;
        }
      }
      if (!last) last = x1 + 1;
      if (start >= 0 && last - 1 - start > to - from) from = start, to = last - 1;
    }
    for (int32_t x = 0; x < W_; x++) {
      uint32_t c = out[x];
      if (row[x] >= (6u << 22)) {
        if (row[x] == OPEN) continue;
        c = mixed(row[x] & 4194303u);
      }
      if (c) PFCanvas::setPixel(x, y, (uint8_t)(c >> 16), (uint8_t)(c >> 8), (uint8_t)c);
    }
  }
  PFCanvas::present();
}
}  // namespace WhatGoesUp
