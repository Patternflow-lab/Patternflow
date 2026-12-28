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
// Cost. @COST@
//
// Only the knobs are floats, and libm is never called. setup() takes 40 KB from
// PFMem in two pieces, the picture and the shadow on the wall behind it. Nothing is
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
constexpr int32_t HOLD = 120, MOVE = 106, LAG = 56, FAST = 1450, THROW = 2400;  // ticks a figure stays and ticks the next one takes, how many the last card waits for, how fast a card gets there, and how far towards you it is thrown on the way
constexpr int32_t WIDE = 14 * 64, TALL = 20 * 64, RIM = 100, SIDES = 16;  // half a card each way, its light edge, and the corners it is drawn with
constexpr int32_t MANY[5] = {5, 12, 34, 52, 72}, FEW = 34, MOST = 72;  // cards, at each stop of the second knob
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
struct Card { int32_t x, y, z, ux, uy, uz, vx, vy, vz, up; };  // where it is, its two sides, and how high it has been thrown
static Card card[MOST];
static uint32_t* out = nullptr;
static uint8_t* mask = nullptr;
static int32_t k_[4], want[4], sin_[1026], shape[SIDES * 2], px[SIDES], py[SIDES], l_[FRAME_H * 4], r_[FRAME_H * 4];
static int32_t acc = 0, clock_ = 0, turn_ = 0, spin = 0, tw = 256, top_ = 0, end_ = 0;
static bool first = true, tapped = false;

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
  spin += 30;
  if (++clock_ >= HOLD + MOVE) clock_ = 0, turn_ = (turn_ + 1) % 60, spin &= 65535;
  if (tapped && clock_ >= 24) { if (clock_ < HOLD) clock_ = HOLD; tapped = false; }
}

void setup() {
  for (int32_t i = 0; i <= 256; i++) { const int32_t x = i << 6, y = (x * x) >> 14, v = (x * (25736 - ((y * (10584 - ((y * (1306 - ((y * 77) >> 14))) >> 14))) >> 14))) >> 14; sin_[i] = sin_[512 - i] = v, sin_[512 + i] = sin_[1024 - i] = -v; }
  sin_[1024] = 0, sin_[1025] = sin_[1];
  if (!out) out = (uint32_t*)PFMem::alloc(4 * FRAME_W * FRAME_H);
  if (!mask) mask = (uint8_t*)PFMem::alloc(FRAME_W * FRAME_H);
  acc = clock_ = turn_ = spin = 0, first = true, tapped = false;
}

void update(float dt, const InputFrame& input) {
  float* const knob[4] = {&twistK, &cardsK, &cornersK, &paintK};
  for (int i = 0; i < 4; i++) {
    const float lo = i == 0 || i == 2 ? -1.0f : 0.0f, hi = i == 1 ? 4.0f : 1.0f;
    PFParams::apply(input, i, knob[i], lo, hi, (hi - lo) / 48.0f);
    want[i] = clip(PFMath::ifloor(*knob[i] * 256.0f + 0.5f), PFMath::ifloor(lo * 256.0f), PFMath::ifloor(hi * 256.0f));
  }
  if (first) {  // it opens with the top card just leaving the deck
    first = false, clock_ = HOLD - 8, spin = (int32_t)(esp_random() >> 16);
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
static void cut() {  // the outline of a card, from a triangle through a card to a disc
  const int32_t k = k_[2], f = mag(k);
  for (int32_t i = 0; i < SIDES; i++) {
    const int32_t a = (i * 2 + 1) * 2048, c = cosine(a), d = sine(a), ac = mag(c), ad = mag(d);
    int32_t x = ac > 6000 ? (c < 0 ? -256 : 256) : c * 256 / 6000, y = ad > 6000 ? (d < 0 ? -256 : 256) : d * 256 / 6000;
    if (ac > 6000 && ad > 6000) { if (ac > ad) y = (y * 226) >> 8; else x = (x * 218) >> 8; }  // its corners are taken off
    int32_t tx = c >> 6, ty = d >> 6;
    if (k < 0) ty = y, tx = (x * (y + 282)) >> 9, tx = (((tx * 63) >> 3) + x) >> 3;  // the same points, slid along the sides of a triangle
    shape[i * 2] = x + (((tx - x) * f) >> 8), shape[i * 2 + 1] = y + (((ty - y) * f) >> 8);
  }
}
static bool trace() {  // the left and right ends of a shape at every quarter of a row
  int32_t lo = 1 << 30, hi = -(1 << 30);
  for (int32_t i = 0; i < SIDES; i++) { if (py[i] < lo) lo = py[i]; if (py[i] > hi) hi = py[i]; }
  const int32_t top = clip((lo + 7) >> 4, 0, H_ * 4), end = clip((hi + 7) >> 4, 0, H_ * 4);  // quarter rows whose middles are inside
  top_ = top, end_ = end;
  if (top >= end) return false;
  for (int32_t j = top; j < end; j++) l_[j] = 1 << 28, r_[j] = -(1 << 28);
  for (int32_t i = 0; i < SIDES; i++) {
    const int32_t e = i + 1 == SIDES ? 0 : i + 1;
    int32_t x0 = px[i], y0 = py[i], x1 = px[e], y1 = py[e];
    if (y0 > y1) { int32_t v = x0; x0 = x1, x1 = v, v = y0, y0 = y1, y1 = v; }
    const int32_t j0 = most_(top, (y0 + 7) >> 4), j1 = least(end, (y1 + 7) >> 4);
    if (j0 >= j1) continue;
    const int32_t m = (x1 - x0) * 1024 / (y1 - y0);  // in 1024ths, across for every 64th down
    int32_t x = x0 * 1024 + (j0 * 16 + 8 - y0) * m;
    for (int32_t j = j0; j < j1; j++, x += m * 16) { const int32_t v = x >> 10; if (v < l_[j]) l_[j] = v; if (v > r_[j]) r_[j] = v; }
  }
  return true;
}
template <bool SHADE>
static void fill(uint32_t c, int32_t dark) {  // paints what was traced, or darkens the wall behind it
  const int32_t top = top_, end = end_;
  for (int32_t y = top >> 2; y < (end + 3) >> 2; y++) {
    int32_t a = 1 << 28, b = -(1 << 28), a1 = b, b1 = a;
    const int32_t j0 = most_(top, y * 4), j1 = least(end, y * 4 + 4);
    for (int32_t j = j0; j < j1; j++) { const int32_t p = l_[j], q = r_[j]; if (p < a) a = p; if (p > a1) a1 = p; if (q > b) b = q; if (q < b1) b1 = q; }
    if (b <= a) continue;
    const int32_t x0 = most_(0, a >> 6), x3 = least(W_ - 1, (b - 1) >> 6);
    int32_t x1 = most_(x0, (a1 + 63) >> 6), x2 = least(W_, b1 >> 6);  // whole LEDs from x1 up to x2
    if (j1 - j0 < 4 || x2 <= x1) x1 = x2 = W_;
    uint32_t* const o = out + y * W_;
    uint8_t* const s = mask + y * W_;
    for (int32_t x = x0; x <= x3; x++) {
      if (x == x1) {
        for (; x < x2; x++) { if (SHADE) { if (s[x] < dark) s[x] = (uint8_t)dark; } else o[x] = c; }
        if (x > x3) break;
      }
      int32_t v = 0;
      for (int32_t j = j0; j < j1; j++) { const int32_t p = most_(l_[j], x * 64), q = least(r_[j], x * 64 + 64); if (q > p) v += q - p; }
      if (SHADE) { v = (v * dark) >> 8; if (s[x] < v) s[x] = (uint8_t)v; } else if (v) o[x] = mix(o[x], c, v);
    }
  }
}
static void deal(int32_t N) {  // puts every card where it is now
  const int32_t now = clock_ - HOLD, fa = ORDER[turn_ % 6], fb = ORDER[(turn_ + 1) % 6];
  for (int32_t i = 0; i < N; i++) {
    const int32_t u = i * 65536 / (N - 1);
    int32_t up = 0, flip = 0;
    Pose a, b;
    figure(fa, u, a);
    if (now > 0) {  // one after another, the top one first
      const int32_t w0 = clip(((now * 256 - (((65536 - u) * LAG) >> 8)) * FAST) >> 16, 0, 256), w = (w0 * w0 * (768 - 2 * w0)) >> 16;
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
    card[i] = {a.x, a.y, a.z, side[0], side[1], side[2], side[3], side[4], side[5], up};
  }
}
static bool outline(const Card& o, int32_t hw, int32_t hh, bool round, bool flat) {  // a card, or the spot on it, as the eye sees it or as its shadow falls
  const int32_t ux = (o.ux * hw) >> 14, uy = (o.uy * hw) >> 14, uz = (o.uz * hw) >> 14, vx = (o.vx * hh) >> 14, vy = (o.vy * hh) >> 14, vz = (o.vz * hh) >> 14;
  for (int32_t j = 0; j < SIDES; j++) {
    const int32_t p = round ? sin_[(j * 64 + 256) & 1023] >> 6 : shape[j * 2], q = round ? sin_[j * 64] >> 6 : shape[j * 2 + 1];
    const int32_t x = o.x + ((ux * p + vx * q) >> 8), y = o.y + ((uy * p + vy * q) >> 8), z = o.z + ((uz * p + vz * q) >> 8);
    if (flat) px[j] = CX + x + (((z + 3000) * 60) >> 8), py[j] = CY + y + (((z + 3000) * 80) >> 8);
    else { const int32_t g = EYE * 4096 / (EYE - z); px[j] = CX + ((x * g) >> 12), py[j] = CY + ((y * g) >> 12); }
  }
  return trace();
}
void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!out || !mask) { PFCanvas::present(); return; }
  const int32_t now = clock_ - HOLD, m = k_[1] >> 8, N = m > 3 ? MANY[4] : MANY[m] + (((MANY[m + 1] - MANY[m]) * (k_[1] & 255)) >> 8);
  tw = k_[0] < 0 ? 256 + ((k_[0] * 226) >> 8) : 256 + ((k_[0] * 3) >> 2);
  const int32_t dress = least(SETS - 2, k_[3] >> 6), worn = clip((k_[3] - dress * 64 - 16) * 8, 0, 256), wear = dress + (worn > 128 ? 1 : 0);  // K4 dresses the cards one at a time, from the top
  cut(), deal(N);
  memset(mask, 0, W_ * H_);
  for (int32_t i = 0; i < N; i++) { const int32_t dark = 255 - (card[i].up >> 6); if (dark > 7 && outline(card[i], WIDE, TALL, false, true)) fill<true>(0, dark); }  // a card high off the wall hardly shades it
  const uint32_t w0 = paint(wear, turn_, 0), d0 = paint(wear, turn_, 1), w1 = paint(wear, turn_ + 1, 0), d1 = paint(wear, turn_ + 1, 1);
  const int32_t far = most_(0, now) * 190;
  for (int32_t y = 0, i = 0; y < H_; y++) {  // the wall, and its next colour spreading out from behind the cards
    const int32_t dy = mag(y * 64 + 32 - CY), h = far > dy ? root(far * far - dy * dy) : 0;
    for (int32_t x = 0; x < W_; x++, i++) {
      const int32_t e = clip(h - mag(x * 64 + 32 - CX) + 32, 0, 64) * 4, v = mask[i];
      const uint32_t c = e < 256 ? (v ? mix(w0, d0, v) : w0) : 0, d = e ? (v ? mix(w1, d1, v) : w1) : 0;
      out[i] = !e ? c : e == 256 ? d : mix(c, d, e);
    }
  }
  const int32_t rim = N > FEW ? 112 * FEW / N : 112;
  for (int32_t i = 0; i < N; i++) {
    const Card& o = card[i];
    if (!outline(o, WIDE, TALL, false, false)) continue;
    const int32_t u = i * 65536 / (N - 1), v = u * (STOPS - 1), t = least(STOPS - 2, v >> 16), set = 65536 - u < worn * 257 ? dress + 1 : dress;
    int32_t nx = (o.uy * o.vz - o.uz * o.vy) >> 14, ny = (o.uz * o.vx - o.ux * o.vz) >> 14, nz = (o.ux * o.vy - o.uy * o.vx) >> 14, n = turn_;
    if (nz < 0) nx = -nx, ny = -ny, nz = -nz, n++;  // its back is dressed for the next figure
    const int32_t lit = (nz * 180 - nx * 115 - ny * 140) >> 14;
    uint32_t c = mix(paint(set, n, 2 + t), paint(set, n, 3 + t), least(256, (v - t * 65536) >> 8));
    if (lit < 176) c = mix(c, paint(set, n, 2 + (t + 2 < STOPS ? t + 2 : STOPS - 3)), clip(176 - lit, 0, 72));  // out of the light a card leans to the colour two along, and never to grey
    else c = mix(c, 0xffffff, clip((lit - 190) * 2, 0, 70));
    fill<false>(mix(c, 0xffffff, (rim * clip(16384 - o.up * 2, 2600, 16384)) >> 14), 0);
    if (outline(o, WIDE - RIM, TALL - RIM, false, false)) fill<false>(c, 0);
    int32_t clear = 640;  // how far the next card has got from this one, up to ten LEDs
    if (i + 1 < N) { const int32_t dx = mag(card[i + 1].x - o.x), dy = mag(card[i + 1].y - o.y); clear = clip(most_(dx, dy) + (least(dx, dy) >> 1) - 700, 0, 640); }
    if (clear > 150 && outline(o, (clear * 13) >> 4, (clear * 13) >> 4, true, false)) fill<false>(paint(set, n, 2 + (u < 32768 ? STOPS - 1 : 0)), 0);
  }
  const uint32_t* o = out;
  for (int32_t y = 0; y < H_; y++) for (int32_t x = 0; x < W_; x++, o++) PFCanvas::setPixel(x, y, (uint8_t)(*o >> 16), (uint8_t)(*o >> 8), (uint8_t)*o);
  PFCanvas::present();
}
}  // namespace FollowSuit
