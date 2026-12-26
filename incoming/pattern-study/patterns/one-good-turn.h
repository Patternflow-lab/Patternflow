// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: One Good Turn
// Author:  patternflow-lab
// Lineage: original, pattern round 727. Each LED keeps only the moment the line last went over it, and the petals are worked out from that when the picture is drawn
// Twin:    incoming/pattern-study/patterns/one-good-turn.js (the JavaScript is the source of truth)
//
// The device's copy of One Good Turn, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. The line turns by one step sixty times a second. A step asks of an LED
// on which side of the line it lay before and after, about ten multiplies, and
// goes on from there by as many LEDs as the line cannot have reached, so a row
// takes about eight questions and not 64. Only an LED the line went over is
// written, with one divide for the moment. The light left from every moment is
// put in a list of 513 once a frame, and an LED takes two multiplies and three
// look-ups out of it. Within ten LEDs of the place the line turns about there
// are three more. The first frame runs 256 steps of four ticks each. Nothing is
// a float but the knobs, and nothing is allocated after setup(). PFMem gives
// 32 KB for the moments, and the sines, the lists and the colours are 8 KB of
// statics.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace OneGoodTurn {
const char* NAME = "One Good Turn";
const char* const KNOB_LABELS[4] = {"Hinge", "Trail", "Bend", "Hue"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W_ = FRAME_W, H_ = FRAME_H, TICK = 16667;  // a tick is in microseconds, 60 a second
constexpr int32_t PAST = 16, LONGEST = 20480;  // the clock counts sixteenths of a tick in 20 bits, and nothing is seen for longer than LONGEST of them
constexpr uint32_t CLOCK = 0xfffff, QUARTER = 1073741824;
constexpr uint32_t HUES[5][6] = {  // five ways to cool, dark to bright
  {0x000000, 0x380c1c, 0x842430, 0xd06438, 0xf0a858, 0xfcdc94}, // gold to garnet
  {0x000000, 0x2c1030, 0x842458, 0xd44c68, 0xf48c84, 0xfcc8ac}, // peach to plum
  {0x000000, 0x1c1c60, 0x582c90, 0xc03c80, 0xf0686c, 0xfcbc8c}, // apricot to night blue
  {0x000000, 0x18205c, 0x3444a8, 0x7478d4, 0xc0a0e0, 0xfcd4dc}, // shell pink to ultramarine
  {0x000000, 0x0c2454, 0x205c98, 0x3c9cbc, 0x78d0c4, 0xd4f4d0}, // pale green to navy
};

float hingeK = 0.0f, trailK = 2.0f, bendK = 0.0f, hueK = 0.06f;  // where the Lab opens them

// Where the line is: its middle in 256ths of an LED, the way it points, half its length, 2^26 over that, how far it bends, which end is nearer, how steep it gets, how fast the distance to it and the distance along it can change from an LED to the next, both upside down, and the place it turns about.
struct Pose { int32_t x, y, c, s, reach, inv, bend, near_, steep, tame, along, hx, hy; };

static int16_t SIN[1281], FADE[513], light[513], calm[513];
static uint32_t tint[512];
static int8_t left_[FRAME_H], right_[FRAME_H];  // where in each row the line itself lies
static uint32_t* mark = nullptr;  // for each LED the moment the line last went over it, 20 bits, how much of the LED it covered, 4, and how strong it was, 8
static Pose at[2];
static uint32_t turn = 0, roam = 0, rise = 0, grow = 0, sway = 0, lean = 0, now_ = 0;
static int32_t k_[4], want[4], acc = 0, run_ = 0, rush = 0, hue = -1000, span_ = 11000, stay = 1525, here = 0;
static bool first = true;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t iabs(int32_t v) { return v < 0 ? -v : v; }
static inline int32_t mix(int32_t a, int32_t b, int32_t t) { return a + (((b - a) * t) >> 8); }
static inline int32_t sine(uint32_t a) {  // Q14, between the steps too
  const uint32_t i = a >> 22;
  return SIN[i] * 4 + (((SIN[i + 1] - SIN[i]) * (int32_t)((a >> 14) & 255)) >> 6);
}
static inline int32_t cosine(uint32_t a) { return sine(a + QUARTER); }
static uint32_t hash(uint32_t n) {
  uint32_t h = (n * 374761393u) ^ 0x5bd1e995u;
  h = (h ^ (h >> 13)) * 1103515245u;
  return h ^ (h >> 16);
}

static void place(Pose& p) {
  const int32_t c = cosine(turn), n = sine(turn);
  const int32_t hinge = k_[0] < 0 ? mix(80, 0, -k_[0]) : mix(80, 256, k_[0]), bent = k_[2] < 0 ? mix(196, 0, -k_[2]) : mix(196, 420, k_[2]);
  p.c = c, p.s = n;
  p.reach = ((15800 + ((sine(grow) * 1500) >> 14)) * (256 - ((hinge * 84) >> 8))) >> 8;
  p.inv = 67108864 / p.reach;
  p.bend = (p.reach * bent) >> 8;
  const int32_t off = (p.reach * hinge) >> 8, w = hinge * 16, up = (((w * (((w * w) >> 12) - 1843)) >> 12) * p.bend) >> 12;  // the line passes through the place it turns about
  p.hx = 8192 + ((sine(roam) * 2000) >> 14), p.hy = 16384 + ((sine(rise) * 3600) >> 14);
  p.x = p.hx + ((c * off - n * up) >> 14);
  p.y = p.hy + ((n * off + c * up) >> 14);
  p.near_ = (sine(lean) * 68) >> 14;
  p.steep = (bent * 11) >> 2;
  p.tame = 65536 / ((iabs(n) >> 6) + ((iabs(c) * p.steep) >> 14) + 1), p.along = 65536 / ((iabs(c) >> 6) + 1);
}

// How far an LED is to one side of the line, 256ths of an LED, and how far along it, 4096 at the end.
struct Spot { int32_t f, u; };
static inline Spot side(const Pose& p, int32_t X, int32_t Y) {
  const int32_t u = (X * p.inv) >> 14, w = clip(u, -4300, 4300), z = (w * w) >> 12;
  return {Y - ((((w * (z - 1843)) >> 12) * p.bend) >> 12), u};
}
static inline int32_t strong(const Pose& p, int32_t u) { return 183 + ((u * p.near_) >> 12); }  // how strong the line is there, the nearer end more
static inline int32_t ends(const Pose& p, int32_t u) { return clip(((p.reach - ((iabs(u) * p.reach) >> 12) + 90) * 21) >> 8, 0, 16); }  // and how much of the LED it covers, 16ths, where it runs out
static inline int32_t since(uint32_t m) { return imin(512, (imin(LONGEST, (int32_t)((now_ - (m >> 12)) & CLOCK)) * stay) >> 15); }  // which part of its stay a mark is in

static inline int32_t past(const Pose& p, int32_t u) { return ((((iabs(u) - 4300) * p.reach) >> 16) * p.along) >> 12; }  // how many LEDs of a row lie beyond the end of the line from here

static void sweep(const Pose& a, const Pose& b, int32_t ticks) {  // marks every LED the line went over between two places
  const int32_t span = ticks * PAST;
  const int32_t dc = iabs(b.c - a.c), ds = iabs(b.s - a.s), wide = imax(iabs(128 - b.x), iabs(16256 - b.x)), shift = iabs(b.x - a.x) + iabs(b.y - a.y);
  const int32_t least = ((shift * (256 + b.steep)) >> 8) + iabs(b.bend - a.bend) + ((iabs(b.inv - a.inv) * b.bend) >> 9) + 64;
  for (int32_t y = 0; y < H_; y++) {
    const int32_t ax = (128 - a.x) * a.c + (y * 256 + 128 - a.y) * a.s, ay = (y * 256 + 128 - a.y) * a.c - (128 - a.x) * a.s;
    const int32_t bx = (128 - b.x) * b.c + (y * 256 + 128 - b.y) * b.s, by = (y * 256 + 128 - b.y) * b.c - (128 - b.x) * b.s;
    const int32_t high = iabs(y * 256 + 128 - b.y), most = imax(320, least + ((high * dc + wide * ds) >> 14) + ((((wide * dc + high * ds) >> 14) * b.steep) >> 8));  // the most that the distance from an LED in this row to the line can have changed between the two, and enough to see all of the line's own edge
    int32_t from = W_, to = -1;
    for (int32_t x = 0; x < W_;) {
      const int32_t X = x * 256;
      const Spot n = side(b, (bx + X * b.c) >> 14, (by - X * b.s) >> 14);
      const int32_t f = n.f, u = n.u, far = iabs(f);
      if (far > most) {  // the line cannot have been here: go on to the next LED it could have reached
        x += imax(imax(1, ((far - most) * b.tame) >> 16), past(b, u));
        continue;
      }
      if (far < 320 && u > -4300 && u < 4300) { to = x; if (from > x) from = x; }  // the line itself lies here
      const int32_t g = side(a, (ax + X * a.c) >> 14, (ay - X * a.s) >> 14).f;
      if ((f > 0) == (g > 0)) { x++; continue; }  // the same side before and after
      if (u > -4200 && u < 4200) {
        const int32_t e = ends(b, u);
        if (e > 0) {
          uint32_t& old = mark[y * W_ + x];
          const uint32_t m = old;
          const int32_t l = strong(b, u), when = (span * g) / (g - f);
          if (!m || e * l * 1023 >= FADE[since(m)] * (int32_t)(m & 255) * (int32_t)(((m >> 8) & 15) + 1)) old = (((now_ - (uint32_t)span + (uint32_t)when) & CLOCK) << 12) | ((uint32_t)(e - 1) << 8) | (uint32_t)l;
        }
      }
      x++;
    }
    left_[y] = (int8_t)from, right_[y] = (int8_t)to;
  }
}

static void step(int32_t ticks) {
  for (int32_t n = 0; n < ticks; n++) {
    for (int32_t i = 0; i < 4; i++) { const int32_t d = want[i] - k_[i], e = d >> 3; k_[i] += e ? e : (d > 0 ? 1 : 0); }
    run_ -= (run_ + 31) >> 5, rush += (run_ - rush) >> 3;  // a tap
    turn += (uint32_t)(3000000 + sine(sway) * 25 - cosine(turn * 2) * 15 + rush * 65536);  // about 24 seconds a round, and a little quicker standing up, so that the petals with the most room come out widest
    roam += 843000, rise += 661000, grow += 3076000, sway += 1196000, lean += 1538000;
    now_ = (now_ + PAST) & CLOCK;
  }
  const int32_t t = k_[1] - 256;  // how long the light stays: 1.2 seconds, 11, 21
  span_ = t < 256 ? mix(1152, 11000, t) : mix(11000, 20000, t - 256);
  stay = 16777216 / span_;
  here ^= 1;
  place(at[here]);
  sweep(at[here ^ 1], at[here], ticks);
}

void setup() {
  if (!mark) mark = (uint32_t*)PFMem::alloc(W_ * H_ * sizeof(uint32_t));
  if (!mark) return;
  for (int32_t i = 0; i <= 512; i++) {  // Q12, Bhaskara's rational sine, a turn and a quarter so that the cosine reads from the same table
    const int32_t v = i * (512 - i), q = (int32_t)(((int64_t)v * 65536) / (1310720 - 4 * v));
    SIN[i] = (int16_t)q, SIN[i + 512] = (int16_t)-q;
    if (i <= 256) SIN[i + 1024] = (int16_t)q;
  }
  for (int32_t i = 0; i <= 512; i++) { const int32_t u = 512 - i; FADE[i] = (int16_t)imin(1023, (u * 1200 - ((u * u) >> 9) * 180) >> 9); }  // how bright the light still is, 1023rds, over the 512 parts of its stay
  memset(mark, 0, W_ * H_ * sizeof(uint32_t));
  memset(at, 0, sizeof(at));
  first = true, acc = 0, run_ = 0, rush = 0, hue = -1000, here = 0;
}

void update(float dt, const InputFrame& input) {
  if (!mark) return;
  static float* const knob[4] = {&hingeK, &trailK, &bendK, &hueK};
  static const float RANGE[4][2] = {{-1.0f, 1.0f}, {1.0f, 3.0f}, {-1.0f, 1.0f}, {-1.0f, 1.0f}};
  for (int32_t i = 0; i < 4; i++) {
    const float lo = RANGE[i][0], hi = RANGE[i][1];
    PFParams::apply(input, i, knob[i], lo, hi, (hi - lo) / 48.0f);
    want[i] = clip(PFMath::ifloor(*knob[i] * 256.0f + 0.5f), i == 1 ? 256 : -256, i == 1 ? 768 : 256);
  }
  if (first) {
    first = false;
    const uint32_t seed = esp_random();
    for (int32_t i = 0; i < 4; i++) k_[i] = want[i];
    turn = hash(seed), roam = hash(seed + 1), rise = hash(seed + 2), grow = hash(seed + 3), sway = hash(seed + 4), lean = hash(seed + 5);
    now_ = 0;
    place(at[here]);
    for (int32_t i = 0; i < 256; i++) step(4);  // it has been turning for a while
  }
  if (input.btnPressed[0]) run_ = 900;
  acc += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  const int32_t due = acc / TICK;
  if (due) acc -= due * TICK, step(due);
}

static void dye(int32_t k) {  // 512 amounts of light, in the colours the last knob chooses
  const int32_t t = clip(k * 2 + 482, 0, 1023), n0 = t >> 8, n1 = imin(4, n0 + 1);  // the third where the knob opens, at 0.06
  const uint32_t *A = HUES[n0], *B = HUES[n1];
  for (int32_t i = 0; i < 512; i++) {
    const int32_t v = i * 5, n = v >> 9, f = (v & 511) >> 1;
    uint32_t c = 0;
    for (int32_t b = 16; b >= 0; b -= 8) {
      c = (c << 8) | (uint32_t)mix(mix((A[n] >> b) & 255, (A[n + 1] >> b) & 255, f), mix((B[n] >> b) & 255, (B[n + 1] >> b) & 255, f), t & 255);
    }
    tint[i] = c & 0xf0f0f0u ? c : 0;  // under 16 the panel shows nothing
  }
}

static inline uint32_t seen(uint32_t m, int32_t a, int32_t w) {  // the light a mark still gives, a parts of its stay on
  const uint32_t c = tint[((w == 256 ? light[a] : mix(calm[a], light[a], w)) * (int32_t)(m & 255)) >> 9], e = ((m >> 8) & 15) + 1;
  return e == 16 ? c : ((((c & 0xff00ffu) * e) >> 4) & 0xff00ffu) | ((((c & 0xff00u) * e) >> 4) & 0xff00u);
}

void draw() {
  if (!mark) return;
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  const Pose& p = at[here];
  if (hue != k_[3]) hue = k_[3], dye(k_[3]);
  for (int32_t i = 0; i <= 512; i++) {  // the light left from every moment. Each breath grows a little and is cut off short at both ends, so a petal has crisp edges and is brightest along one of them; two waves together keep them from coming out alike
    const int32_t age = (i * span_) >> 9;
    const uint32_t when = now_ - (uint32_t)age, a = when * 2293760u;
    const int32_t wave = (sine(a) * 190 + sine(when * 1429504u) * 60) >> 14;
    const int32_t breath = (clip(128 + (wave + 32) * 10, 0, 256) * (224 - ((cosine(a) * 56) >> 14))) >> 8;
    light[i] = (int16_t)imin(1023, (FADE[i] * mix(breath, 256, clip(320 - age, 0, 256))) >> 8);  // the line itself never goes out
    calm[i] = (int16_t)((FADE[i] * 150) >> 8);
  }
  uint32_t* from = mark;
  for (int32_t y = 0; y < H_; y++) {
    const int32_t dy = (y * 256 + 128 - p.hy) >> 4, dd = dy * dy - 2304;
    for (int32_t x = 0; x < W_; x++, from++) {
      const uint32_t m = *from;
      if (!m) continue;
      const int32_t age = (int32_t)((now_ - (m >> 12)) & CLOCK);
      if (age >= LONGEST) { *from = 0; continue; }
      const int32_t a = (age * stay) >> 15;
      if (a >= 512) continue;  // gone, but a longer trail would bring it back
      int32_t w = 256;
      if (dd < 23302) { const int32_t dx = (x * 256 + 128 - p.hx) >> 4; w = clip(((dx * dx + dd) * 720) >> 16, 0, 256); }  // near the place it turns about the petals are thinner than an LED, and run together into one quiet light
      const uint32_t c = seen(m, a, w);
      if (c & 0xf0f0f0u) PFCanvas::setPixel(x, y, (uint8_t)(c >> 16), (uint8_t)(c >> 8), (uint8_t)c);
    }
  }
  for (int32_t y = 0; y < H_; y++) if (right_[y] >= 0) {  // the line itself, over the petals of the round before, and soft at its edge
    const int32_t px = (128 - p.x) * p.c + (y * 256 + 128 - p.y) * p.s, py = (y * 256 + 128 - p.y) * p.c - (128 - p.x) * p.s;
    const int32_t dy = (y * 256 + 128 - p.hy) >> 4, dd = dy * dy - 2304;
    for (int32_t x = left_[y]; x <= right_[y];) {
      const Spot q = side(p, (px + x * 256 * p.c) >> 14, (py - x * 256 * p.s) >> 14);
      const int32_t d = iabs(q.f), e = d < 320 && q.u > -4300 && q.u < 4300 ? (ends(p, q.u) * imin(256, 320 - d)) >> 4 : 0;
      if (e > 0) {
        const uint32_t m = mark[y * W_ + x], b = tint[(light[0] * strong(p, q.u)) >> 9];
        uint32_t a = 0;
        if (m) { const int32_t dx = (x * 256 + 128 - p.hx) >> 4; a = seen(m, since(m), clip(((dx * dx + dd) * 720) >> 16, 0, 256)); }
        const int32_t R = mix((int32_t)(a >> 16), (int32_t)(b >> 16), e), G = mix((a >> 8) & 255, (b >> 8) & 255, e), B = mix(a & 255, b & 255, e);
        if ((R | G | B) > 15) PFCanvas::setPixel(x, y, (uint8_t)R, (uint8_t)G, (uint8_t)B);
      }
      x += imax(imax(1, ((d - 320) * p.tame) >> 16), past(p, q.u));
    }
  }
  PFCanvas::present();
}
}  // namespace OneGoodTurn
