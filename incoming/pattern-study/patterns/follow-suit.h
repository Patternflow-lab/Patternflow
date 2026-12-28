// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Follow Suit
// Author:  patternflow-lab
// Lineage: original, pattern round 747; what card handlers call flourishes, the fan, the spread and turning the spread over
// Twin:    incoming/pattern-study/patterns/follow-suit.js (the JavaScript is the source of truth)
//
// The device's copy of Follow Suit, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. About 11 ms a frame as it opens and no more anywhere, by a PC's clock
// beside Origin's. With more than thirty cards a picture is made over two frames, so
// a new one comes about 30 times a second and each frame takes about 9 ms. The cards are
// painted from the top one down, and what the cards above have covered is not touched
// again. Painted the other way up it was 69 ms.
//
// Only the knobs are floats, and libm is never called. setup() takes 72 KB from
// PFMem in three pieces, two pictures and the shadow on the wall behind the cards. Nothing is
// allocated after that.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace FollowSuit {
const char* NAME = "Follow Suit";
const char* const KNOB_LABELS[4] = {"Twist", "Cards", "Corners", "Paint"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W_ = FRAME_W, H_ = FRAME_H, TICK = 16667, Q_ = 16384, CX = 32 * 64, CY = 64 * 64, EYE = 190 * 64;  // a tick is in microseconds, 60 a second; a quarter turn, which is also 1 in the tables; the middle of the panel and how far off the eye is, 64ths of an LED
constexpr int32_t HOLD = 120, MOVE = 124, LAG = 66, THROW = 1400;  // ticks a figure stays and ticks the next one takes, how many the last card waits for, and how far towards you a card is thrown on the way
constexpr int32_t WIDE = 14 * 64, TALL = 20 * 64, FACE = 232, SIDES = 12;  // half a card each way, how much of it is inside the dark edge, 256ths, and the corners it is drawn with
constexpr int32_t MANY[5] = {8, 16, 30, 45, 60}, FEW = 30, MOST = 60;  // cards, at each stop of the second knob. With more than FEW a picture is made over two frames
constexpr int32_t ORDER[6] = {0, 1, 2, 3, 3, 4};  // the spread comes twice, so it is turned over where it lies
constexpr int32_t LOOKS = 4, STOPS = 5, SET = 2 + STOPS, SETS = 5;
constexpr uint32_t PAINT[SETS * LOOKS * SET] = {  // the wall, the shadow on it, and the colours down the deck
  0xc8f0ff, 0x78c0f8, 0xffe010, 0xff7810, 0xff1058, 0xa010d0, 0x1848f8,
  0xff4868, 0xc81858, 0xfff8e0, 0xffe038, 0x40e0a0, 0x00a0d0, 0x2020a0,
  0xffc810, 0xf08800, 0xffffff, 0xffa0d0, 0xff3080, 0x9010b0, 0x301088,
  0x6830f0, 0x3808b0, 0xc0fff0, 0x20e0e0, 0x20a0ff, 0xff60c0, 0xffd040,

  0xffe0e8, 0xffb8cc, 0xff3060, 0xff8060, 0xffc060, 0x60d8c0, 0x3090e0,
  0x90f0d0, 0x50d8b0, 0xffffff, 0xffd0e0, 0xff80b0, 0xe040a0, 0x8020c0,
  0xffe890, 0xffc850, 0xf0ffff, 0x80e8ff, 0x30a8ff, 0x5050f0, 0x8030c0,
  0xd0c0ff, 0xa890f0, 0xffff90, 0xffb840, 0xff6080, 0xe02090, 0x701080,

  0x0050c8, 0x003090, 0x0090ff, 0x00c8f0, 0x40f0d0, 0xc0ffd0, 0xffffff,
  0x00c8d8, 0x0098c0, 0x0030a0, 0x2060ff, 0x9080ff, 0xffa0e0, 0xfff0f0,
  0xe0f8ff, 0xa0dcf8, 0x40f0c0, 0x00c0e0, 0x0080f0, 0x1040c8, 0x181880,
  0x102878, 0x081848, 0xfff060, 0xa0f080, 0x30d8b0, 0x10a0f0, 0x5070ff,

  0xff5010, 0xd02800, 0x400040, 0xa00060, 0xf02060, 0xffa020, 0xfff080,
  0xffd040, 0xffa818, 0xffffff, 0xffb060, 0xff5030, 0xc81040, 0x580838,
  0xa00838, 0x680028, 0xff4060, 0xff8040, 0xffc030, 0xfff080, 0xffffff,
  0xfff0d0, 0xffcc98, 0xffc020, 0xff7820, 0xf03040, 0xa01060, 0x401060,

  0x180840, 0x080020, 0xffff60, 0xff9020, 0xff2070, 0x9020ff, 0x20c0ff,
  0x300038, 0x100018, 0x60ffe0, 0x20a0ff, 0x7040ff, 0xff40c0, 0xffb060,
  0x002038, 0x000818, 0xffffff, 0xa0ff60, 0x10d0a0, 0x1080ff, 0x8030ff,
  0x380818, 0x180008, 0xffff90, 0xffc020, 0xff6020, 0xff1060, 0xb010a0,
};

float twistK = 0.0f, cardsK = 2.0f, cornersK = 0.0f, paintK = 0.06f;  // where the Lab opens them

struct Pose { int32_t x, y, z, roll, pitch, turn; };  // where a card is, and how far it is rolled, tipped back and turned in its own plane
struct Card { int32_t x, y, z, ux, uy, uz, vx, vy, vz, up, big, grow; };  // where it is, its two sides, how high it has been thrown, and how large it looks from there and how that changes with nearness
struct Shape { int32_t one, l, r, top, end; };  // what was traced: which of the lists of ends it has, and from which half row to which
static Card card[MOST];
static Shape whole = {0, 0, 1, 0, 0}, face = {2, 2, 3, 0, 0};
static uint32_t *out = nullptr, *seen = nullptr, wall[2][256];  // the picture being made, with how much of an LED is taken in the top byte; the last one that was finished; the wall as it is and as it is going to be, in every depth of shadow
static uint8_t* mask = nullptr;
static int32_t k_[4], want[4], sin_[1026], ring[SIDES * 2], shape[SIDES * 2], px[SIDES], py[SIDES], ix[SIDES], iy[SIDES], ends[4][FRAME_H * 2];
static uint8_t from_[FRAME_H], to_[FRAME_H];
static int32_t acc = 0, clock_ = 0, turn_ = 0, spin = 0;
static int32_t many = 0, rest = 0, now = 0, at = 0, dress = 0, worn = 0, tw = 256, sides = 8;  // of the picture being made
static bool first = true, tapped = false, shown = false;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t most_(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t least(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t mag(int32_t a) { return a < 0 ? -a : a; }
static int32_t root(int32_t v) {  // the whole part of a square root
  if (v <= 0) return 0;
  uint32_t n = (uint32_t)v, r = 0, b = 1u << ((31 - __builtin_clz(n)) & ~1);
  while (b) { const uint32_t t = r + b; r >>= 1; if (n >= t) n -= t, r += b; b >>= 2; }
  return (int32_t)r;
}
static inline int32_t sine(int32_t a) { const int32_t i = (a >> 6) & 1023; return sin_[i] + (((sin_[i + 1] - sin_[i]) * (a & 63)) >> 6); }
static inline int32_t cosine(int32_t a) { return sine(a + Q_); }

static void figure(int32_t f, int32_t u, Pose& p) {  // where card u of the deck is in each figure
  const int32_t c = u - 32768;
  p.pitch = p.turn = 0;
  if (f == 0) {  // the deck, squared up and facing you
    const int32_t sway = sine(spin * 6);
    p.x = (-c * 7) >> 9, p.y = (-c * 9) >> 9, p.z = 2400 + (c >> 5), p.roll = ((c * tw) >> 12) + (sway >> 4) - 1500, p.pitch = -2600 + (sway >> 5);
  } else if (f == 1) {  // a wheel
    const int32_t a = ((c * tw) >> 8) + spin * 2;
    p.x = (sine(a) * 1230) >> 14, p.y = (-cosine(a) * 1230) >> 14, p.z = c >> 5, p.roll = a;
  } else if (f == 2) {  // two wheels, one after the other, turning against each other
    const int32_t v = c < 0 ? c + 16384 : c - 16384, a = (((v * 2 * tw) >> 8) + spin * 2) * (c < 0 ? 1 : -1) + (c < 0 ? 0 : 32768);
    p.x = (sine(a) * 800) >> 14, p.y = (c < 0 ? 1950 : -1950) - ((cosine(a) * 800) >> 14), p.z = (c >> 5) - 1500, p.roll = a;
  } else if (f == 3) {  // spread down the wall in a long S
    const int32_t a = ((((u * tw) >> 8) * 7) >> 3) + spin * 2;
    p.x = (sine(a) * 1150) >> 14, p.y = ((c * 25) >> 8) - 700, p.z = c >> 5, p.roll = (cosine(a) * 9500) >> 14;
  } else {  // stairs
    const int32_t a = ((((c * tw) >> 8) * 3) >> 1) + spin * 4;
    p.x = (cosine(a) * 1000) >> 14, p.y = ((-c * 15) >> 7) + 1000, p.z = (sine(a) * 1000) >> 14, p.roll = 0, p.pitch = 8600, p.turn = a;
  }
}
static void step() {
  for (int32_t i = 0; i < 4; i++) { const int32_t d = want[i] - k_[i], e = d >> 3; k_[i] += e ? e : d > 0 ? 1 : 0; }
  spin += 30 - clip(((k_[1] - 512) * 5) >> 7, 0, 15);  // a lot of cards go round slower, or their edges flicker
  if (++clock_ >= HOLD + MOVE) clock_ = 0, turn_ = (turn_ + 1) % 60, spin &= 65535;
  if (tapped && clock_ >= 24) { if (clock_ < HOLD) clock_ = HOLD; tapped = false; }
}

void setup() {
  for (int32_t i = 0; i <= 256; i++) { const int32_t x = i << 6, y = (x * x) >> 14, v = (x * (25736 - ((y * (10584 - ((y * (1306 - ((y * 77) >> 14))) >> 14))) >> 14))) >> 14; sin_[i] = sin_[512 - i] = v, sin_[512 + i] = sin_[1024 - i] = -v; }
  sin_[1024] = 0, sin_[1025] = sin_[1];
  if (!out) out = (uint32_t*)PFMem::alloc(4 * FRAME_W * FRAME_H);
  if (!seen) seen = (uint32_t*)PFMem::alloc(4 * FRAME_W * FRAME_H);
  for (int32_t i = 0; i < SIDES; i++) { const int32_t a = i * 65536 / SIDES; ring[i * 2] = cosine(a) >> 6, ring[i * 2 + 1] = sine(a) >> 6; }
  if (!mask) mask = (uint8_t*)PFMem::alloc(FRAME_W * FRAME_H);
  acc = clock_ = turn_ = spin = rest = 0, first = true, tapped = shown = false;
}

void update(float dt, const InputFrame& input) {
  float* const knob[4] = {&twistK, &cardsK, &cornersK, &paintK};
  for (int i = 0; i < 4; i++) {
    const float lo = i == 0 || i == 2 ? -1.0f : 0.0f, hi = i == 1 ? 4.0f : 1.0f;
    PFParams::apply(input, i, knob[i], lo, hi, (hi - lo) / 48.0f);
    want[i] = clip(PFMath::ifloor(*knob[i] * 256.0f + 0.5f), PFMath::ifloor(lo * 256.0f), PFMath::ifloor(hi * 256.0f));
  }
  if (first) {  // it opens with the top card just leaving the deck, turned so that the wheel it makes is seen with that card at the bottom
    first = false, clock_ = HOLD - 8, spin = 61184 + (int32_t)(esp_random() >> 21);
    for (int32_t i = 0; i < 4; i++) k_[i] = want[i];
  }
  if (input.btnPressed[0]) tapped = true;
  acc += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  while (acc >= TICK) acc -= TICK, step();
}

static inline uint32_t mix(uint32_t a, uint32_t b, int32_t f) {  // f of 256 of the way from a to b
  const uint32_t t = (uint32_t)f, g = 256u - t;
  return ((((a & 0xff00ffu) * g + (b & 0xff00ffu) * t) >> 8) & 0xff00ffu) | ((((a & 0xff00u) * g + (b & 0xff00u) * t) >> 8) & 0xff00u);
}
static inline uint32_t paint(int32_t set, int32_t n, int32_t j) { return PAINT[(set * LOOKS + n % LOOKS) * SET + j]; }  // colour j of look n
static inline uint32_t times(uint32_t c, uint32_t f) { return (((c & 0xff00ffu) * f >> 8) & 0xff00ffu) | (((c & 0xff00u) * f >> 8) & 0xff00u); }  // f of 256 of a colour
static void cut() {  // the outline of a card, from a triangle through a card to a disc
  const int32_t k = k_[2], f = mag(k);
  sides = 0;
  for (int32_t i = 0; i < SIDES; i++) {
    const int32_t a = (i * 2 + 1) * 8192 / 3, c = cosine(a), d = sine(a);
    const bool mid = i % 3 == 1, wide = mag(c) > mag(d);
    if (!k && mid) continue;  // a plain card has its corners taken off straight, and needs only the ends of that
    const int32_t x = (mid ? 237 : wide ? 256 : 218) * (c < 0 ? -1 : 1), y = (mid ? 241 : wide ? 226 : 256) * (d < 0 ? -1 : 1);
    int32_t tx = c >> 6, ty = d >> 6;
    if (k < 0) ty = y, tx = (x * (y + 282)) >> 9, tx = (((tx * 63) >> 3) + x) >> 3;  // the same points, slid along the sides of a triangle
    shape[sides * 2] = x + (((tx - x) * f) >> 8), shape[sides * 2 + 1] = y + (((ty - y) * f) >> 8), sides++;
  }
}
// The left and right ends, at every half of a row, of shape a with its corners at px and py, and of shape b, if there
// is one, which is the same but smaller and has them at ix and iy. Both have the same slopes, so that is worked out once.
static bool trace(int32_t n, Shape& a, Shape* b) {
  int32_t lo = py[0], hi = lo, low = 0, high = 0;
  for (int32_t i = 1; i < n; i++) { const int32_t y = py[i]; if (y < lo) lo = y, low = i; if (y > hi) hi = y, high = i; }
  const int32_t top = a.top = clip((lo + 15) >> 5, 0, H_ * 2), end = a.end = clip((hi + 15) >> 5, 0, H_ * 2);  // half rows whose middles are inside
  if (b) b->top = clip((iy[low] + 15) >> 5, 0, H_ * 2), b->end = clip((iy[high] + 15) >> 5, 0, H_ * 2);
  if (top >= end) return false;
  for (int32_t i = 0; i < n; i++) {  // the sides going down are one end and the sides going up the other
    const int32_t e = i + 1 == n ? 0 : i + 1, down = py[i] < py[e] ? 1 : 0, u = down ? i : e, v = down ? e : i, y0 = py[u], j0 = most_(top, (y0 + 15) >> 5), j1 = least(end, (py[v] + 15) >> 5);
    if (j0 >= j1) continue;
    const int32_t m = (px[v] - px[u]) * 1024 / (py[v] - y0);  // in 1024ths, across for every 64th down
    int32_t* o = ends[a.one + 1 - down];
    int32_t x = px[u] * 1024 + (j0 * 32 + 16 - y0) * m;
    for (int32_t j = j0; j < j1; j++, x += m * 32) o[j] = x >> 10;
    if (!b) continue;
    const int32_t y1 = iy[u], k0 = most_(b->top, (y1 + 15) >> 5), k1 = least(b->end, (iy[v] + 15) >> 5);
    o = ends[b->one + 1 - down], x = ix[u] * 1024 + (k0 * 32 + 16 - y1) * m;
    for (int32_t j = k0; j < k1; j++, x += m * 32) o[j] = x >> 10;
  }
  const int32_t j = (top + end) >> 1, turned = ends[a.one][j] > ends[a.one + 1][j] ? 1 : 0;  // which of the two is the left
  a.l = a.one + turned, a.r = a.one + 1 - turned;
  if (b) b->l = b->one + turned, b->r = b->one + 1 - turned;
  return true;
}
// Of every row it is known from where to where nothing more can show, and nothing is done there.
static inline void cover(int32_t y, int32_t x1, int32_t x2) {  // from x1 up to x2 this row is done with
  const int32_t f = from_[y], t = to_[y];
  if (x1 <= t && x2 >= f && t > f) from_[y] = (uint8_t)least(f, x1), to_[y] = (uint8_t)most_(t, x2);
  else if (x2 - x1 > t - f) from_[y] = (uint8_t)x1, to_[y] = (uint8_t)x2;
}
static inline int32_t span(int32_t p, int32_t q, int32_t e) { return most_(0, least(q, e + 64) - most_(p, e)); }  // how much of the LED at e is between p and q
// Paints shape a in c behind everything so far. What shape b covers of it is painted in d.
static void lay(const Shape& a, uint32_t c, const Shape* b, uint32_t d) {
  const int32_t *const al = ends[a.l], *const ar = ends[a.r], *const bl = b ? ends[b->l] : al, *const br = b ? ends[b->r] : al;
  const int32_t atop = a.top, aend = a.end, btop = b ? b->top : 0, bend = b ? b->end : 0;
  const uint32_t cx = c & 0xff00ffu, cg = c & 0xff00u, dx = d & 0xff00ffu, dg = d & 0xff00u;
  for (int32_t y = atop >> 1; y < (aend + 1) >> 1; y++) {
    const int32_t j = y * 2, f = from_[y], t = to_[y];
    const bool one = j >= atop, two = j + 1 < aend;  // which halves of the row it is in
    const int32_t p0 = one ? al[j] : al[j + 1], q0 = one ? ar[j] : p0, p1 = two ? al[j + 1] : p0, q1 = two ? ar[j + 1] : p1;
    const int32_t x0 = most_(0, least(p0, p1) >> 6), x3 = least(W_, (most_(q0, q1) + 63) >> 6);  // it touches the LEDs from x0 up to x3
    if (x0 >= x3 || (x0 >= f && x3 <= t)) continue;
    const bool in0 = j >= btop && j < bend, in1 = j + 1 >= btop && j + 1 < bend;
    const int32_t u0 = in0 ? bl[j] : 0, v0 = in0 ? br[j] : 0, u1 = in1 ? bl[j + 1] : 0, v1 = in1 ? br[j + 1] : 0;
    const int32_t w1 = in0 && in1 ? (most_(u0, u1) + 63) >> 6 : W_, w2 = in0 && in1 ? least(v0, v1) >> 6 : W_;  // whole LEDs of b from w1 up to w2
    uint32_t* const o = out + y * W_;
    const auto edge = [&](int32_t x, int32_t stop) {  // LEDs that are not all in one colour
      for (; x < stop; x++) {
        const uint32_t p = o[x], taken = p >> 24, left = 256 - taken;
        const int32_t e = x * 64;
        const uint32_t w = (uint32_t)(span(u0, v0, e) + span(u1, v1, e)) * left >> 7, all = (uint32_t)(span(p0, q0, e) + span(p1, q1, e)) * left >> 7, v = all > w ? all - w : 0, sum = taken + v + w;
        o[x] = (p & 0xffffffu) + ((((cx * v + dx * w) >> 8) & 0xff00ffu) | (((cg * v + dg * w) >> 8) & 0xff00u)) + ((sum - (sum >> 8)) << 24);
      }
    };
    const auto part = [&](int32_t x, int32_t stop) {
      if (stop - x < 5) { edge(x, stop); return; }
      const int32_t a1 = clip(w1, x, stop), a2 = clip(w2, a1, stop);
      edge(x, a1);
      for (int32_t i = a1; i < a2; i++) { const uint32_t p = o[i]; o[i] = (p & 0xffffffu) + times(d, 256 - (p >> 24)) + 0xff000000u; }
      edge(a2, stop);
    };
    if (t <= f) part(x0, x3);
    else {  // to the left of what is done with, and to the right of it
      if (x0 < f) part(x0, least(x3, f));
      if (x3 > t) part(most_(x0, t), x3);
    }
    const int32_t x1 = most_(0, (most_(p0, p1) + 63) >> 6), x2 = least(W_, least(q0, q1) >> 6);  // whole LEDs from x1 up to x2
    if (one && two && x1 < x2) cover(y, x1, x2);
  }
}
static void shade(const Shape& a, int32_t dark) {  // darkens the wall behind it
  const int32_t *const al = ends[a.l], *const ar = ends[a.r], atop = a.top, aend = a.end;
  for (int32_t y = atop >> 1; y < (aend + 1) >> 1; y++) {
    const int32_t j = y * 2, f = from_[y], t = to_[y];
    const bool one = j >= atop, two = j + 1 < aend;
    const int32_t p0 = one ? al[j] : al[j + 1], q0 = one ? ar[j] : p0, p1 = two ? al[j + 1] : p0, q1 = two ? ar[j + 1] : p1;
    const int32_t x0 = most_(0, least(p0, p1) >> 6), x3 = least(W_, (most_(q0, q1) + 63) >> 6);
    if (x0 >= x3 || (x0 >= f && x3 <= t)) continue;
    uint8_t* const o = mask + y * W_;
    const auto part = [&](int32_t x, int32_t stop) { for (; x < stop; x++) { const int32_t e = x * 64, v = (span(p0, q0, e) + span(p1, q1, e)) * dark >> 7; o[x] = (uint8_t)most_(o[x], v); } };
    if (t <= f) part(x0, x3);
    else {
      if (x0 < f) part(x0, least(x3, f));
      if (x3 > t) part(most_(x0, t), x3);
    }
    const int32_t x1 = most_(0, (most_(p0, p1) + 63) >> 6), x2 = least(W_, least(q0, q1) >> 6);
    if (dark == 255 && one && two && x1 < x2) cover(y, x1, x2);
  }
}
static void deal() {  // puts every card where it is now
  const int32_t fa = ORDER[at % 6], fb = ORDER[(at + 1) % 6], lag = LAG - most_(0, FEW - many), fast = 65536 / (MOVE - 5 - lag);  // a few cards go closer together, and slower
  for (int32_t i = 0; i < many; i++) {
    const int32_t u = i * 65536 / (many - 1);
    int32_t up = 0, flip = 0;
    Pose a, b;
    figure(fa, u, a);
    if (now > 0) {  // one after another, the top one first
      const int32_t w0 = clip(((now * 256 - (((65536 - u) * lag) >> 8)) * fast) >> 16, 0, 256), w = (w0 * w0 * (768 - 2 * w0)) >> 16;
      if (w) {
        figure(fb, u, b);
        const auto near = [](int32_t d) { return ((d + 32768) & 65535) - 32768; };  // the short way round
        a.x += ((b.x - a.x) * w) >> 8, a.y += ((b.y - a.y) * w) >> 8, a.z += ((b.z - a.z) * w) >> 8;
        a.roll += (near(b.roll - a.roll) * w) >> 8, a.pitch += (near(b.pitch - a.pitch) * w) >> 8, a.turn += (near(b.turn - a.turn) * w) >> 8;
        flip = w * 128, up = sine(flip), a.z += (up * THROW) >> 14;
      }
    }
    int32_t side[6];
    const int32_t ct = cosine(a.turn), st = sine(a.turn), cf = cosine(flip), sf = sine(flip), cp = cosine(a.pitch), sp = sine(a.pitch), cr = cosine(a.roll), sr = sine(a.roll);
    for (int32_t j = 0; j < 2; j++) {  // turned in its own plane, turned over, tipped back and rolled
      int32_t x = j ? -st : ct, y = j ? ct : st, z = (-x * sf) >> 14, v;
      x = (x * cf) >> 14;
      v = (y * cp - z * sp) >> 14, z = (y * sp + z * cp) >> 14, y = v;
      v = (x * cr - y * sr) >> 14, y = (x * sr + y * cr) >> 14, x = v;
      side[j * 3] = x, side[j * 3 + 1] = y, side[j * 3 + 2] = z;
    }
    const int32_t big = EYE * 4096 / (EYE - a.z);
    card[i] = {a.x, a.y, a.z, side[0], side[1], side[2], side[3], side[4], side[5], up, big, big * 1024 / (EYE - a.z)};
  }
}
static bool outline(const Card& o, int32_t hw, int32_t hh, const int32_t* form, int32_t n, Shape& a, Shape* b) {  // a card and the face inside its rim, or the spot on it, as the eye sees them
  const int32_t ux = (o.ux * hw) >> 14, uy = (o.uy * hw) >> 14, uz = (o.uz * hw) >> 14, vx = (o.vx * hh) >> 14, vy = (o.vy * hh) >> 14, vz = (o.vz * hh) >> 14;
  const int32_t x0 = CX + ((o.x * o.big) >> 12), y0 = CY + ((o.y * o.big) >> 12);
  for (int32_t j = 0; j < n; j++) {
    const int32_t p = form[j * 2], q = form[j * 2 + 1], g = o.big + ((((uz * p + vz * q) >> 8) * o.grow) >> 10);
    const int32_t x = px[j] = CX + (((o.x + ((ux * p + vx * q) >> 8)) * g) >> 12), y = py[j] = CY + (((o.y + ((uy * p + vy * q) >> 8)) * g) >> 12);
    ix[j] = x0 + (((x - x0) * FACE) >> 8), iy[j] = y0 + (((y - y0) * FACE) >> 8);
  }
  return trace(n, a, b);
}
static bool fall(const Card& o, Shape& a) {  // its shadow, which lies further down and to the right the further it is from the wall
  const auto side = [](int32_t h, int32_t x, int32_t z, int32_t by) { return ((h * x) >> 14) + ((((h * z) >> 14) * by) >> 8); };
  const int32_t ux = side(WIDE, o.ux, o.uz, 60), uy = side(WIDE, o.uy, o.uz, 80), vx = side(TALL, o.vx, o.vz, 60), vy = side(TALL, o.vy, o.vz, 80);
  const int32_t x = CX + o.x + (((o.z + 3000) * 60) >> 8), y = CY + o.y + (((o.z + 3000) * 80) >> 8);
  for (int32_t j = 0; j < sides; j++) px[j] = x + ((ux * shape[j * 2] + vx * shape[j * 2 + 1]) >> 8), py[j] = y + ((uy * shape[j * 2] + vy * shape[j * 2 + 1]) >> 8);
  return trace(sides, a, nullptr);
}
static void begin() {  // settles what the next picture is of
  const int32_t m = k_[1] >> 8;
  tw = k_[0] < 0 ? 256 + ((k_[0] * 226) >> 8) : 256 + (k_[0] >> 1);
  rest = many = m > 3 ? MANY[4] : MANY[m] + (((MANY[m + 1] - MANY[m]) * (k_[1] & 255)) >> 8);
  now = clock_ - HOLD, at = turn_;
  dress = least(SETS - 2, k_[3] >> 6), worn = clip((k_[3] - dress * 64 - 16) * 8, 0, 256);  // K4 dresses the cards one at a time, from the top
  cut(), deal();
  memset(mask, 0, W_ * H_), memset(out, 0, 4 * W_ * H_), memset(from_, 0, H_), memset(to_, 0, H_);
}
static void show(int32_t i) {  // paints card i
  const Card& o = card[i];
  const int32_t u = i * 65536 / (many - 1), v = u * (STOPS - 1), t = least(STOPS - 2, v >> 16), set = 65536 - u < worn * 257 ? dress + 1 : dress;
  int32_t nx = (o.uy * o.vz - o.uz * o.vy) >> 14, ny = (o.uz * o.vx - o.ux * o.vz) >> 14, nz = (o.ux * o.vy - o.uy * o.vx) >> 14, n = at;
  if (nz < 0) nx = -nx, ny = -ny, nz = -nz, n++;  // its back is dressed for the next figure
  const int32_t lit = (nz * 180 - nx * 115 - ny * 140) >> 14;
  const uint32_t along = paint(set, n, 2 + (t + 2 < STOPS ? t + 2 : STOPS - 3));  // the colour two along
  uint32_t c = mix(paint(set, n, 2 + t), paint(set, n, 3 + t), least(256, (v - t * 65536) >> 8));
  if (lit < 176) c = mix(c, along, clip(176 - lit, 0, 72));  // out of the light a card leans to it, and never to grey
  else c = mix(c, 0xffffff, clip((lit - 190) * 2, 0, 70));
  int32_t gap = 1540;  // how far the next card has got from this one, 64ths of an LED
  if (i + 1 < many) { const int32_t dx = mag(card[i + 1].x - o.x), dy = mag(card[i + 1].y - o.y); gap = most_(dx, dy) + (least(dx, dy) >> 1); }
  const int32_t clear = least(640, gap - 900);
  if (clear > 150 && outline(o, (clear * 13) >> 4, (clear * 13) >> 4, ring, SIDES, face, nullptr)) lay(face, paint(set, n, 2 + (u < 32768 ? STOPS - 1 : 0)), nullptr, 0);
  const int32_t r = (int32_t)(c >> 16), g = (int32_t)((c >> 8) & 255), b = (int32_t)(c & 255), glow = (r * r * 14 + g * g * 46 + b * b * 5) >> 16;  // how bright it is to the eye, up to 64
  const int32_t rim = (least(170, gap * 270 >> 8) * clip(16384 - o.up * 6, least(16384, 60000 / (glow + 4)), 16384)) >> 14;  // a dark edge, as far as there is room for one, and in the air only as dark as does not flicker
  if (outline(o, WIDE, TALL, shape, sides, whole, &face)) lay(whole, mix(c, times(along, 64), rim), &face, c);
}
static void finish() {  // the shadows, and the wall with its next colour spreading out from behind the cards
  const int32_t wear = dress + (worn > 128 ? 1 : 0), far = most_(0, now) * 190;
  static uint8_t done0[FRAME_H], done1[FRAME_H];
  memcpy(done0, from_, H_), memcpy(done1, to_, H_);
  for (int32_t i = many - 1; i >= 0; i -= 1 + many / 20) {  // a card high off the wall hardly shades it, and of a lot of cards a few are enough
    const int32_t dark = 255 - (card[i].up >> 6);
    if (dark > 7 && fall(card[i], face)) shade(face, dark);
  }
  for (int32_t i = 0; i < 2; i++) { const uint32_t a = paint(wear, at + i, 0), b = paint(wear, at + i, 1); for (int32_t v = 0; v < 256; v++) wall[i][v] = mix(a, b, v); }
  for (int32_t y = 0; y < H_; y++) {
    const int32_t dy = mag(y * 64 + 32 - CY), h = far > dy ? root(far * far - dy * dy) : 0, x0 = done0[y], x1 = done1[y];  // no wall shows from x0 up to x1
    const uint32_t* const o = out + y * W_;
    uint32_t* const q = seen + y * W_;
    const uint8_t* const s = mask + y * W_;
    const uint32_t* const all = wall[h >= 33 * 64 ? 1 : 0];
    const auto part = [&](int32_t x, int32_t stop) {
      if (!h || h >= 33 * 64) for (; x < stop; x++) q[x] = (o[x] & 0xffffffu) + times(all[s[x]], 256 - (o[x] >> 24));
      else for (; x < stop; x++) q[x] = (o[x] & 0xffffffu) + times(mix(wall[0][s[x]], wall[1][s[x]], clip(h - mag(x * 64 + 32 - CX) + 32, 0, 64) * 4), 256 - (o[x] >> 24));
    };
    if (x0 < x1) part(0, x0), memcpy(q + x0, o + x0, 4 * (x1 - x0)), part(x1, W_);
    else part(0, W_);
  }
}
void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!out || !seen || !mask) { PFCanvas::present(); return; }
  if (!rest) begin();
  const int32_t stop = shown && many > FEW && rest == many ? many * 2 / 5 : 0;
  while (rest > stop) show(--rest);  // the top card first, so what it covers is never painted
  if (!stop) finish(), shown = true;
  const uint32_t* o = seen;
  for (int32_t y = 0; y < H_; y++) for (int32_t x = 0; x < W_; x++, o++) PFCanvas::setPixel(x, y, (uint8_t)(*o >> 16), (uint8_t)(*o >> 8), (uint8_t)*o);
  PFCanvas::present();
}
}  // namespace FollowSuit
