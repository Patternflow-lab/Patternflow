// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Succession
// Author:  patternflow-lab
// Lineage: original, pattern round 750; the cyclic cellular automaton (D. Griffeath, about 1988, from memory), read as a height and lit from one side
// Twin:    incoming/pattern-study/patterns/succession.js (the JavaScript is the source of truth)
//
// The device's copy of Succession, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. 6 to 9 ms a frame on the board. Thirty times a second each of 13,120 numbers is held against
// its neighbours. Each LED is then two look-ups for the way its face leans and one for its colour.
//
// Only the knobs are floats, and libm is never called. The panel and its rim
// take 13 KB and the light 8 KB more, and nothing is allocated.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace Succession {
const char* NAME = "Succession";
const char* const KNOB_LABELS[4] = {"Points", "Slab", "Lamp", "Light"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W_ = FRAME_W, H_ = FRAME_H, M_ = 8, UNDER = 28, X_ = W_ + 2 * M_, Y_ = H_ + M_ + UNDER, N_ = X_ * Y_;  // the panel, the rim round it nobody sees and the deeper one below, and all of it together
constexpr int32_t TICK = 33333, HOLD = 240, FULL = 24, FAR_ = 9999;  // a step in microseconds, 30 a second; the most steps from one change to the next; the most turning points there can be
constexpr uint8_t LIGHT[5][24] = {  // the face away from the lamp, the two between, and the one that looks at it. Each has the colour of its foot and the colour of its edge
  {24, 0, 110, 84, 14, 236, 110, 0, 90, 230, 0, 88, 170, 10, 20, 255, 105, 0, 255, 84, 0, 255, 242, 208},
  {20, 0, 90, 30, 24, 170, 10, 0, 130, 0, 80, 230, 0, 50, 180, 20, 185, 245, 0, 130, 225, 246, 252, 255},
  {14, 0, 90, 0, 56, 160, 0, 46, 120, 0, 156, 146, 130, 0, 40, 244, 52, 10, 236, 80, 0, 255, 230, 176},
  {70, 0, 120, 168, 0, 130, 40, 0, 140, 0, 60, 232, 0, 64, 170, 0, 206, 216, 0, 170, 170, 250, 255, 240},
  {10, 10, 18, 40, 42, 54, 20, 20, 32, 92, 94, 108, 44, 46, 60, 172, 172, 178, 90, 92, 104, 255, 255, 250},
};
constexpr int32_t FOLD[4] = {2, 0, 1, 3}, LOW_[4] = {-256, 0, -256, 0}, HIGH_[4] = {256, 1024, 256, 256};  // the folds one after the other: 1 has the neighbours on one diagonal, 2 on the other, 3 on both

float pointsK = 0.0f, slabK = 2.0f, lampK = 0.0f, lightK = 0.06f;  // where the Lab opens them

struct Core { int32_t x, y, hand, from, late; };
static Core cores[FULL];
static int32_t some = 0;  // and how many of them there are
static uint8_t at[N_];  // the number of each, and 64 more if it moves on at the next step
static uint32_t tint[33][64];
static int16_t sin_[1024];
static uint8_t tone[81], slope[128];
static int32_t level[65], k_[4], want[4];
static int32_t acc = 0, n_ = 28, back = 0, was = 0, turn_ = 0, fold = 0, since = 120, far_ = 34, steps = 0, sx = 0, sy = 0, hand = 1, side = 1, more = 8, lit = -1;
static bool first = true, tapped = false;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t mag(int32_t a) { return a < 0 ? -a : a; }
static int32_t sine(int32_t a) { return sin_[(a >> 6) & 1023]; }  // 65536 is a turn
static int32_t wide() { return (n_ + 4) >> 3; }  // half the side of the square whose rim is as long as there are numbers
static int32_t apart(const Core& c, int32_t x, int32_t y) { const int32_t a = (mag(c.x - x) * 5) >> 3, b = mag(c.y - y); return a > b ? a : b; }
static int32_t room() { return k_[0] < 0 ? 34 - ((k_[0] * 76) >> 8) : 34 - ((k_[0] * 17) >> 8); }  // how far apart they are kept
static int32_t nearest(int32_t x, int32_t y) { int32_t near = FAR_; for (int32_t i = 0; i < some; i++) { const int32_t d = apart(cores[i], x, y); if (d < near) near = d; } return near; }

static void stamp(const Core& c) {  // a turning point: once round it all the numbers are there, and that is enough to keep it turning
  const int32_t r = wide(), n = n_;
  for (int32_t j = -r; j < r; j++) for (int32_t i = -r; i < r; i++) {
    const int32_t x = c.x + i, y = c.y + j, u = i * 2 + 1, v = j * 2 + 1, p = mag(u), q = mag(v), m = p > q ? p : q;
    const int32_t a = (p == m ? (u > 0 ? m + v : 5 * m - v) : v > 0 ? 3 * m - u : 7 * m + u) * n / (8 * m);
    if (x >= 0 && x < X_ && y >= 0 && y < Y_) at[y * X_ + x] = (uint8_t)((c.from + (c.hand > 0 ? a : n - 1 - a)) % n);
  }
}
static void add(int32_t x, int32_t y) {
  hand = -hand;
  Core& c = cores[some++];
  c.x = x, c.y = y, c.hand = hand, c.from = (int32_t)(esp_random() % (uint32_t)n_), c.late = 1;
  stamp(c);
}
static void deal() {  // a knob has changed the lot: not too few of them, not too many, and the panel wiped for them to fill
  const int32_t far = far_ = room();
  for (int32_t i = 0; i < some; i++) for (int32_t j = i + 1; j < some;) {
    if (apart(cores[i], cores[j].x, cores[j].y) * 5 < far * 4) { some--; for (int32_t m = j; m < some; m++) cores[m] = cores[m + 1]; } else j++;
  }
  while (some < FULL) {
    int32_t best = 0, bx = 0, by = 0;
    for (int32_t i = 0; i < 24; i++) {
      const uint32_t a = esp_random();
      const int32_t x = M_ + 6 + (int32_t)((a >> 16) % (uint32_t)(W_ - 12)), y = M_ + 6 + (int32_t)((a & 65535) % (uint32_t)(Y_ - M_ - 14)), near = nearest(x, y);
      if (near > best) best = near, bx = x, by = y;
    }
    if (best <= far) break;
    add(bx, by);
  }
  memset(at, 0, sizeof(at)), since = 0;
  for (int32_t i = 0; i < some; i++) cores[i].late = 0, stamp(cores[i]);
}
static void drift() {  // the panel looks a little further down, and now and then a little to the side
  int32_t dx = 0, dy = 0;
  sy += 51, sx += (7 * sine(steps * 21)) >> 14;
  if (sy >= 256) sy -= 256, dy = 1;
  if (sx >= 256) sx -= 256, dx = 1; else if (sx <= -256) sx += 256, dx = -1;
  if (!dx && !dy) return;
  if (dy) memmove(at, at + X_, N_ - X_);
  if (dx > 0) { memmove(at, at + 1, N_ - 1); for (int32_t y = 0; y < Y_; y++) at[y * X_ + X_ - 1] = at[y * X_ + X_ - 2]; }
  if (dx < 0) { memmove(at + 1, at, N_ - 1); for (int32_t y = 0; y < Y_; y++) at[y * X_] = at[y * X_ + 1]; }
  int32_t left = 0;
  for (int32_t i = 0; i < some; i++) {
    Core c = cores[i];
    c.x -= dx, c.y -= dy;
    if (c.x > 2 && c.x < X_ - 2 && c.y > 2) cores[left++] = c;
  }
  some = left;
  if (dy && some < FULL) {  // the next one is made in the rim below, where there is room, now on one side and now on the other
    const int32_t x = M_ + (side > 0 ? 36 : 6) + (int32_t)(esp_random() % 22u), y = Y_ - 1 - wide();
    if (nearest(x, y) > room() + ((room() * more) >> 6)) add(x, y), side = -side, more = (int32_t)(esp_random() & 15);
  }
}
static void take() {  // whoever is to move on does
  const int32_t last = n_ - 1;
  for (int32_t p = 0; p < N_; p++) if (at[p] & 64) { const int32_t v = at[p] & 63; at[p] = (uint8_t)(was ? (v ? v - 1 : last) : v == last ? 0 : v + 1); }
}
static void look() {  // and who will be next: whoever has a neighbour one ahead
  was = back;
  const int32_t m = n_;
  const bool one = FOLD[fold] & 1, two = FOLD[fold] & 2;
  for (int32_t y = 1; y < Y_ - 1; y++) {
    uint8_t* a = at + y * X_ + 1;
    for (int32_t x = 1; x < X_ - 1; x++, a++) {
      const int32_t v = *a & 63, next = back ? (v ? v - 1 : m - 1) : v == m - 1 ? 0 : v + 1;
      const auto is = [a, next](int32_t d) { return (a[d] & 63) == next; };
      if (is(-1) || is(1) || is(-X_) || is(X_) || (one && (is(-X_ - 1) || is(X_ + 1))) || (two && (is(1 - X_) || is(X_ - 1)))) *a = (uint8_t)(v | 64);
    }
  }
  for (int32_t x = 0; x < X_; x++) at[x] = at[x + X_], at[N_ - X_ + x] = at[N_ - 2 * X_ + x];
  for (int32_t y = 0; y < Y_; y++) at[y * X_] = at[y * X_ + 1], at[y * X_ + X_ - 1] = at[y * X_ + X_ - 2];
}
static void step() {
  const int32_t n = 12 + ((k_[1] + 128) >> 8) * 8;
  take();
  if (n != n_ || (mag(room() - far_) > 2 && !(steps & 3))) n_ = n, deal();
  steps++, drift();
  bool now = tapped || ++since >= HOLD;  // the panel folds another way when a new turning point has come in, so that it gets ground of its own
  for (int32_t i = 0; i < some; i++) if (cores[i].late && cores[i].y < M_ + H_ + 8 && since > 140) now = true;
  if (now) {
    for (int32_t i = 0; i < some; i++) if (cores[i].y < M_ + H_ + 8) cores[i].late = 0;
    if (!tapped) turn_ = (turn_ + 1) % 3;
    if (tapped || !turn_) back ^= 1;  // from here on it counts the other way
    else fold = (fold + 1) & 3;
    since = 0, tapped = false;
  }
  look();
}

void setup() {
  for (int32_t i = 0; i <= 256; i++) { const int32_t x = i << 6, y = (x * x) >> 14, v = (x * (25736 - ((y * (10584 - ((y * (1306 - ((y * 77) >> 14))) >> 14))) >> 14))) >> 14; sin_[i] = sin_[512 - i] = (int16_t)v, sin_[512 + i] = sin_[(1024 - i) & 1023] = (int16_t)-v; }
  for (int32_t j = -4; j <= 4; j++) for (int32_t i = -4; i <= 4; i++) {  // which of 32 ways a face leans, and 32 is a flat one
    int32_t best = 0, t = 32;
    if (mag(i) + mag(j) > 1) for (int32_t a = 0; a < 32; a++) { const int32_t v = i * sine(a * 2048 + 16384) + j * sine(a * 2048); if (v > best) best = v, t = a; }
    tone[(j + 4) * 9 + i + 4] = (uint8_t)t;
  }
  acc = back = was = turn_ = fold = steps = sx = sy = some = 0, n_ = 28, since = 120, far_ = 34, hand = side = 1, more = 8, lit = -1, first = true, tapped = false;
  memset(at, 0, sizeof(at));
  add(M_ + 50, M_ + 8), add(M_ + 14, M_ + 44), add(M_ + 42, M_ + 80), add(M_ + 20, M_ + 122);
  for (int32_t i = 0; i < 150; i++) look(), take();
  look();
}

void update(float dt, const InputFrame& input) {
  float* const knob[4] = {&pointsK, &slabK, &lampK, &lightK};
  for (int i = 0; i < 4; i++) {
    const float lo = i == 0 || i == 2 ? -1.0f : 0.0f, hi = i == 1 ? 4.0f : 1.0f;
    PFParams::apply(input, i, knob[i], lo, hi, (hi - lo) / 48.0f);
    want[i] = clip(PFMath::ifloor(*knob[i] * 256.0f + 0.5f), LOW_[i], HIGH_[i]);
  }
  if (first) { first = false; for (int32_t i = 0; i < 4; i++) k_[i] = want[i]; }
  if (input.btnPressed[0]) tapped = true;
  acc += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  for (int32_t i = 0; i < 4; i++) { const int32_t d = want[i] - k_[i], e = d / 6; k_[i] += e ? e : d > 0 ? 1 : d < 0 ? -1 : 0; }
  while (acc >= TICK) acc -= TICK, step();
}

static int32_t facing(int32_t t, int32_t a) { return -((sine(t * 2048 + 16384) * sine(a + 16384) + sine(t * 2048) * sine(a)) >> 20); }  // how much a face looks at a lamp that stands there, out of 256
static void light() {  // the colour of a face for each way it can lean, and up the slab from its foot to its edge
  const int32_t l = k_[3] >> 6 > 3 ? 3 : k_[3] >> 6, f = clip((k_[3] * 4 - l * 256 - 64) * 2, 0, 256);
  int32_t ink[24];
  for (int32_t i = 0; i < 24; i++) ink[i] = (LIGHT[l][i] * (256 - f) + LIGHT[l + 1][i] * f) >> 8;
  for (int32_t t = 0; t <= 32; t++) {  // a face keeps its own colour. The lamp makes it brighter, or leaves it in the shade
    const int32_t own = t < 32 ? facing(t, 13400) : -256, now = t < 32 ? facing(t, k_[2] * 85 + 13400) : -256, extra = now - own, gain = 256 + (extra < 0 ? (extra * 120) >> 8 : (extra * 200) >> 8), shade = extra < 0 ? (-extra * 80) >> 8 : 0;
    const int32_t q = clip((own + 240) * 6, 0, 3071), i = q >> 10, g = clip((q - i * 1024 - 256) >> 1, 0, 256);
    for (int32_t v = 0; v < 64; v++) {
      const int32_t b = t < 32 ? 26 + ((v * (90 + ((v * 166) >> 6)) * 230) >> 14) : 60, w = clip((v - 56) * 32, 0, 256), up = (w * (38 + clip((now + 77) >> 1, 0, 128))) >> 8;
      uint32_t c = 0;
      for (int32_t z = 2; z >= 0; z--) {
        const auto face = [&](int32_t o) { return (ink[o * 6 + z] * (63 - v) + ink[o * 6 + 3 + z] * v) >> 6; };
        const int32_t base = (face(i) * (256 - g) + face(i + 1) * g) >> 8, h = clip((((base * b) >> 8) * gain + ((ink[3 + z] * b) >> 8) * shade) >> 8, 0, 255);
        c = (c << 8) | (uint32_t)(h + (((255 - h) * up) >> 8));
      }
      tint[t][v] = c;
    }
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  const int32_t n = n_, now = (k_[2] + 256) * 1024 + k_[3], part = acc * 64 / TICK, half = n >> 1;
  if (now != lit) lit = now, light();
  for (int32_t i = 0; i < 128; i++) { int32_t d = i - 64; if (d > half) d -= n; if (d < -half) d += n; slope[i] = (uint8_t)(clip(d, -4, 4) + 4); }
  uint8_t up[128];  // how far up its slab each number is, for one that stays and for one on its way to the next
  for (int32_t i = 0; i <= n; i++) level[i] = i * 4032 / n;
  for (int32_t v = 0; v < n; v++) {
    const int32_t e = level[v];
    up[v] = (uint8_t)(e >> 6);
    up[v | 64] = (uint8_t)((was ? (v ? e - (((e - level[v - 1]) * part) >> 6) : (level[n - 1] * part) >> 6) : v == n - 1 ? (e * (64 - part)) >> 6 : e + (((level[v + 1] - e) * part) >> 6)) >> 6);
  }
  const auto put = [&up](int32_t x, int32_t y, int32_t v, int32_t t) {
    const uint32_t c = tint[t][up[v]];
    PFCanvas::setPixel(x, y, (uint8_t)c, (uint8_t)(c >> 8), (uint8_t)(c >> 16));
  };
  const auto across = [](const uint8_t* a) { return (int32_t)slope[(a[2] & 63) - (a[-2] & 63) + 64]; };
  const auto down = [](const uint8_t* a) { return (int32_t)slope[(a[2 * X_] & 63) - (a[-2 * X_] & 63) + 64]; };
  for (int32_t y = 0; y < H_; y++) {
    const uint8_t* a = at + (y + M_) * X_ + M_;
    for (int32_t x = 0; x < W_; x++, a++) put(x, y, *a, tone[down(a) * 9 + across(a)]);
  }
  const int32_t r = wide() + 2, rim = r * 2 + 3;
  for (int32_t o = 0; o < some; o++) for (int32_t j = -r; j < r; j++) for (int32_t i = -r; i < r; i++) {  // over a turning point the faces round it are carried on to the middle
    const Core& c = cores[o];
    const int32_t x = c.x + i, y = c.y + j, u = i * 2 + 1, v = j * 2 + 1, m = mag(u) > mag(v) ? mag(u) : mag(v);
    if (x < M_ || x >= M_ + W_ || y < M_ || y >= M_ + H_) continue;
    const int32_t ex = clip(c.x + ((u * rim / m) >> 1), 2, X_ - 3), ey = clip(c.y + ((v * rim / m) >> 1), 2, Y_ - 3);
    const uint8_t* const p = at + ey * X_ + ex;
    const int32_t a = across(p), b = down(p);
    put(x - M_, y - M_, (((*p & 63) + (((a - 4) * (x - ex) + (b - 4) * (y - ey)) >> 2) + n * 4) % n) | (*p & 64), tone[b * 9 + a]);
  }
  PFCanvas::present();
}
}  // namespace Succession
