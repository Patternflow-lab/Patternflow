// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Shell Crossing
// Author:  patternflow-lab
// Lineage: original, pattern round 818, sheet 820. A sheet of lights that
//          folds where those behind run past those in front. From memory
// Twin:    incoming/pattern-study/patterns/shell-crossing.js (the JavaScript is the source of truth)
//
// The device's copy of Shell Crossing, in the form Pattern Lab's C++ export writes: one
// namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it into
// Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. 8192 lights. Where one is fits in one whole number, so a wave is one
// look into its table and one addition, and then it is laid over four LEDs.
// Two passes over the panel widen that and turn it into colour. The tables
// are written anew each frame, 1024 places for each wave. They are static,
// 28 KB with the two that bend the sheet, and the frame-sized buffers and
// the inks are 130 KB from PFMem in setup(). Each frame carries half of the
// lights, every other row. K2 up is the dearest, with all five waves in.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace ShellCrossing {
const char* NAME = "Shell Crossing";
const char* const KNOB_LABELS[4] = {"Depth", "Folds", "Slide", "Few"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = FRAME_W, H = FRAME_H, N = W * H;
constexpr float LOW_[4] = {-1.0f, 0.0f, 0.0f, 0.06f}, TOP_[4] = {1.0f, 4.0f, 1.0f, 1.0f};  // where the four knobs end
constexpr int32_t GLIDE = 41;  // the picture goes from one step of a knob to the next. It sets off in the frame the knob moves and nine tenths of the way take a tenth of a second, 1024 to a second
constexpr int32_t F = 5, T = 1024;  // how many waves there are, and how finely a turn of one is written down
constexpr int32_t WAY[F][2] = {{3664, 1832}, {0, 4096}, {3664, -1832}, {2896, 2896}, {3974, -993}}, LONG[F] = {146, 326, 146, 115, 79};  // which way each of them runs, 4096 to one, and how far it carries a light when they first meet, 16 to an LED
constexpr int32_t PACE[F] = {1500, 3700, 2400, 5200, 6100}, HOLD = 24000, SPEED = 3000;  // how hard each is drawn back, how hard the strength they share is held, and how fast they go
constexpr int32_t DEEP[3] = {5600, 12000, 17000};  // how deep the folds are with K1 down, in the middle and up, 4096 where the lights first meet
constexpr int32_t TURN[2] = {2600, 13000}, FURTHER = 1300;  // how far the push is turned from the way the wave runs with K3 down and up, 65536 to a turn, and how much further it goes up there, 4096 to twice as far
constexpr int32_t MOVE[4] = {48, 72, -32, 32};  // how far the whole sheet slips to the right on the way up K1 and down on the way up K3 and K4, and how far K4 slips the threads across before they are folded, in LEDs, so that every click is seen at once
constexpr int32_t BEND[2] = {8, 6}, DRIFT[2] = {368, 496};  // the whole sheet sways by this much across and down, in LEDs, so no fold is ever straight, and how fast, 1048576 to a turn in a 64th of a second
constexpr int32_t RING[4] = {24, 72, 16, 1500};  // how hard the ring pushes, how fast it runs and how wide it is, in LEDs, and how long it lasts, 1024 to a second
constexpr int32_t FILL[5] = {256, 1300, 330, 110, 120};  // how soon an LED is full, 65536 over this to come two thirds of the way, 64 to a light: in all, for jade, for copper and for yellow, and how much has to lie there before the yellow begins
constexpr int32_t FRONT[3] = {0, 136, 124}, BACK[3] = {255, 142, 0}, HOT[3] = {200, 255, 170};
constexpr int32_t LAST = 66, TINT = 90, COPPER = 128;  // how long an LED takes to follow, and how long its colour does, 1024 to a second, and how little of what lies there has to be face down for all of it to be copper, 1024 over this to the whole

float depthK = 0.0f, foldsK = 2.0f, slideK = 0.0f, fewK = 0.06f;  // where the Lab opens them

struct Sheet {  // what every LED gathers from the even rows and from the odd, in the lower twenty bits all of it and in the upper twelve what lies face down, how full it is and how much copper, and the colour for every step of both
  uint32_t lie[2][N], ink[16 * 256];
  uint16_t lit[N], gilt[N], away[2561], tone[1024];
  int32_t push[2561];
  uint8_t level[1024];
};
static Sheet* keep_ = nullptr;
static int32_t far_[F][T], col_[W];
static uint32_t sum_[3][W];
static int16_t sin_[T], across_[T], down_[T];
static int32_t p_[F * 2], v_[F * 2], g_[F], sway_[2], ring_[4], k_[4];
static int32_t on_, part_, left_, since_, any_, many_, turn_;
static uint32_t seed_;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t mag(int32_t v) { return v < 0 ? -v : v; }
static inline int32_t least(int32_t a, int32_t b) { return a < b ? a : b; }
static int32_t deal() { seed_ = seed_ * 1664525u + 1013904223u; return (int32_t)(seed_ >> 16); }

static int32_t sine(int32_t t) {  // 65536 to a turn, 16384 to one
  int32_t x = t & 16383;
  if (t & 16384) x = 16384 - x;
  const int32_t q = (x * x) >> 14, r = (x * (25733 - ((q * (10538 - ((q * 1189) >> 14))) >> 14))) >> 14;
  return t & 32768 ? -r : r;
}
static int32_t soon(int32_t v, int32_t by) {  // 0 to 4096, faster at first by that much, so that the first click of a knob is seen
  return v + ((((v * (4096 - v)) >> 12) * by) >> 12);
}
static int32_t root(int32_t n) {
  int32_t r = 0;
  for (int32_t b = 32768; b; b >>= 1) if (r + b < 46341 && (r + b) * (r + b) <= n) r += b;
  return r;
}
// A 64th of a second. Each wave is two weights on springs, one for its sine and one for its cosine, so it can run either way, stand or die down.
// What all ten have together is held at one strength and their speed at one speed. Nothing else ties them, and that keeps them from ever settling.
static void beat() {
  int32_t much = 0, fast = 0;
  for (int32_t i = 0; i < F * 2; i++) { const int32_t a = p_[i] >> 6, b = v_[i] >> 6; much += (a * a) >> 8, fast += (b * b) >> 8; }
  const int32_t pull = (HOLD * clip(much - 4096, -4096, 8192)) >> 12, give = clip((SPEED - fast) / 2, -2048, 2048);
  for (int32_t i = 0; i < F * 2; i++) v_[i] += ((((v_[i] >> 4) * give) >> 8) - (((p_[i] >> 4) * (PACE[i >> 1] + pull)) >> 8)) >> 6;
  for (int32_t i = 0; i < F * 2; i++) p_[i] += v_[i] >> 6;
  sway_[0] = (sway_[0] + DRIFT[0]) & 1048575, sway_[1] = (sway_[1] - DRIFT[1]) & 1048575;
}
// Where a light is takes one whole number. Its upper half is how far across the panel it is and its lower half how far down, 65536 to the panel each, so to
// carry it is one addition and it comes in again at the other side by itself. This writes down for every wave what it adds to a light that stands at each
// place along it. The lowest bit is set where the wave turns the sheet over, and after all of them it says which side is up.
static void lay() {
  const int32_t k1 = k_[0] >> 4, k2 = k_[1] >> 4, k3 = soon(k_[2] >> 4, 3277), deep = k1 < 4096 ? DEEP[0] + (((DEEP[1] - DEEP[0]) * soon(k1, 2458)) >> 12) : DEEP[1] + (((DEEP[2] - DEEP[1]) * (k1 - 4096)) >> 12);
  int32_t q[F * 2], all = 0;
  for (int32_t k = 0; k < F; k++) {
    g_[k] = k ? soon(clip(k2 - (k - 1) * 4096, 0, 4096), 4096) : 4096;
    if (g_[k]) many_ = k + 1;
    for (int32_t i = 2 * k; i < 2 * k + 2; i++) q[i] = (p_[i] + (((v_[i] >> 6) * left_) >> 4)) >> 4, all += (((q[i] * q[i]) >> 12) * g_[k]) >> 12;
  }
  const int32_t sum = root(least(all, 524287) << 12), have = sum > 1900 ? sum : 1900, turn = TURN[0] + (((TURN[1] - TURN[0]) * k3) >> 12), ct = sine(turn + 16384) >> 2, st = sine(turn) >> 2;
  for (int32_t k = 0; k < F; k++) if (g_[k]) {
    const int32_t far = (((deep * g_[k] / have * LONG[k]) >> 8) * (4096 + ((((k3 * k3) >> 12) * FURTHER) >> 12))) >> 12, back = -LONG[k] * 65536;
    const int32_t a = clip((clip(q[2 * k], -16384, 16384) * far) >> 12, -23000, 23000), b = clip((clip(q[2 * k + 1], -16384, 16384) * far) >> 12, -23000, 23000);
    const int32_t dx = (WAY[k][0] * ct - WAY[k][1] * st) >> 12, dy = (WAY[k][0] * st + WAY[k][1] * ct) >> 12;
    for (int32_t i = 0; i < T / 2; i++) {  // the other half of the turn is the same the other way
      const int32_t x = sin_[i], y = sin_[i + T / 4], z = (a * x + b * y) >> 14, d = ((a * y - b * x) >> 14) * ct, u = (z * dx) >> 10, v = ((z * dy) >> 12) * 2;
      far_[k][i] = (int32_t)(((uint32_t)u << 16) + (uint32_t)v) | (d < back ? 1 : 0), far_[k][T / 2 + i] = (int32_t)(((uint32_t)-u << 16) - (uint32_t)v) | (d > -back ? 1 : 0);
    }
  }
  const int32_t i0 = (sway_[0] + ((DRIFT[0] * left_) >> 4)) >> 10, i1 = (sway_[1] - ((DRIFT[1] * left_) >> 4)) >> 10, k4 = k_[3] >> 4, rope = soon(least(4096, k4 * 2), 2048), pair = clip((k4 * 3 - 4096) >> 1, 0, 4096), by = (k4 * MOVE[3]) >> 4, side = (k1 * MOVE[0]) >> 3, slip = ((k_[2] >> 4) * MOVE[1] + k4 * MOVE[2]) >> 4;
  for (int32_t i = 0; i < T; i++) across_[i] = (int16_t)(((sin_[(i + i0) & (T - 1)] * BEND[0]) >> 4) + side), down_[i] = (int16_t)((((sin_[(i + i1) & (T - 1)] * BEND[1]) >> 6) + slip) * 2);
  // The columns of one thread stand an eighth of a row apart, so it stays whole where it is drawn out.
  for (int32_t i = 0; i < W; i++) col_[i] = (int32_t)((uint32_t)(i * 256 + by + ((((i & 60) * 256 + 384 - i * 256) * rope + (i & 4 ? -512 : 512) * pair) >> 12)) << 18) + ((((i & 3) * 64 + (i & 4) * 8) * rope) >> 12) * 2;
}
// Where the light of LED i, j is now.
static inline __attribute__((always_inline)) uint32_t land(const Sheet& s, int32_t i, int32_t j, int32_t many, int32_t any) {
  uint32_t at = (uint32_t)col_[i] + (uint32_t)j * 512;
  // how far along each wave it stands: one across and one down, one down, one across and one up, one across and two down, two across and one up
  at += (uint32_t)far_[0][(((at >> 16) + at) >> 6) & (T - 1)];
  if (many > 1) at += (uint32_t)far_[1][(at >> 6) & (T - 1)];
  if (many > 2) at += (uint32_t)far_[2][(((at >> 16) - at) >> 6) & (T - 1)];
  if (many > 3) at += (uint32_t)far_[3][(((at >> 16) + 2 * at) >> 6) & (T - 1)];
  if (many > 4) at += (uint32_t)far_[4][(((at >> 15) - at) >> 6) & (T - 1)];
  at += (uint32_t)across_[(at >> 6) & (T - 1)] << 16;
  at += (uint32_t)down_[at >> 22];
  if (!any) return at;
  const int32_t u = (int32_t)(at >> 22) - 512, v = (int32_t)((at >> 5) & 2047) - 1024, h = s.push[(u * u + v * v) >> 9];  // 16 to an LED
  return at + ((uint32_t)((u * (h >> 1)) >> 4) << 18) + ((uint32_t)((v * (h >> 1)) >> 4) << 1) + (uint32_t)(h & 1);
}
// Half of the lights, those of every other row, laid down.
static inline __attribute__((always_inline)) void cast(const Sheet& s, uint32_t* lie, int32_t many, int32_t any) {
  for (int32_t j = turn_; j < H; j += 2) for (int32_t i = 0; i < W; i++) {
    // A light lies across four LEDs, 64 in all. Face down it counts once more above that, in the upper twelve bits.
    const uint32_t at = land(s, i, j, many, any), x = at >> 26, y = (at >> 3) & 8128, x1 = (x + 1) & 63, y1 = (y + 64) & 8191, u = (at >> 23) & 7, v = (at >> 6) & 7, w = u * v;
    lie[y + x] += ((at & 1) << 20) + 64 - 8 * u - 8 * v + w, lie[y + x1] += 8 * u - w, lie[y1 + x] += 8 * v - w, lie[y1 + x1] += w;
  }
}
static void wide(const Sheet& s, int32_t y, uint32_t* to) {  // Each LED takes in the next one across and the two below, so a light is never wider or narrower for where it stands between them.
  const int32_t y1 = (y + W) & 8191;
  const uint32_t *const a = s.lie[0] + y, *const b = s.lie[0] + y1, *const c = s.lie[1] + y, *const d = s.lie[1] + y1;
  for (int32_t x = 0; x < W; x++) to[x] = a[x] + b[x] + c[x] + d[x];
  const uint32_t first = to[0];
  for (int32_t x = 0; x < W - 1; x++) to[x] += to[x + 1];
  to[W - 1] += first;
}
// Writes down how far the rings push a light, for every distance from the middle. The lowest bit is set where it has been pushed past those in front of it.
static void rings(Sheet& s, int32_t t, bool hit) {
  any_ = 0;
  for (int32_t j = 0; j < 4; j++) if (ring_[j] >= 0) { ring_[j] += t; if (ring_[j] >= RING[3]) ring_[j] = -1; else any_ = 1; }
  if (hit) {
    int32_t j = 0;
    for (int32_t i = 1; i < 4; i++) if (ring_[j] >= 0 && (ring_[i] < 0 || ring_[i] > ring_[j])) j = i;
    ring_[j] = t, any_ = 1;
  }
  if (any_) for (int32_t i = 0, last = 0; i < 2561; i++) {
    int32_t h = 0;
    for (int32_t j = 0; j < 4; j++) if (ring_[j] >= 0) {  // all that it has passed within its width is carried along, the nearer the front the further
      const int32_t c = ((ring_[j] * RING[1]) >> 4) + RING[2] * 64 - s.away[i], w = c < 0 ? 0 : c < RING[2] * 64 ? c * 256 / (RING[2] * 64) : clip(256 - (c - RING[2] * 64) * 64 / (RING[2] * 64), 0, 256);
      h += (w * least(256, 64 + ring_[j]) / RING[3] * (RING[3] - ring_[j])) >> 8;
    }
    const int32_t push = least(256, h) * RING[0] * 64 / (s.away[i] + 64), now = s.away[i] + ((s.away[i] * push) >> 8);
    s.push[i] = push * 2 + (now < last ? 1 : 0), last = now;
  }
}

void setup() {
  if (!keep_) keep_ = (Sheet*)PFMem::alloc(sizeof(Sheet));
  if (!keep_) return;
  Sheet& s = *keep_;
  on_ = part_ = left_ = since_ = any_ = turn_ = 0;
  k_[0] = 65536, k_[1] = 131072, k_[2] = k_[3] = 0;
  for (int32_t i = 0; i < 4; i++) ring_[i] = -1;
  memset(s.lit, 0, sizeof(s.lit)), memset(s.gilt, 0, sizeof(s.gilt));
  for (int32_t i = 0; i < T; i++) sin_[i] = (int16_t)sine(i * 64);
  // What an LED shows is written down once, for every step of how much lies there and of how much of it is copper.
  for (int32_t i = 0, full = 65536, a = 65536, b = 65536, c = 65536; i < 1024; i++) {
    const int32_t l = ((65536 - full) * 255) >> 16, jade = (65536 - a) >> 8, copper = (65536 - b) >> 8, yellow = (65536 - c) >> 8;
    s.level[i] = (uint8_t)l;
    for (int32_t j = 0; j < 16; j++) {
      const int32_t e = jade * (15 - j), f = copper * j;
      uint32_t ink = 0;
      for (int32_t k = 0; k < 3; k++) ink |= (uint32_t)least(255, (e * FRONT[k] + f * BACK[k]) / 3840 + yellow * HOT[k] * j / 3840) << (8 * k);
      for (int32_t n = l; n < 256 && (n == l || i == 1023); n++) s.ink[j * 256 + n] = ink;
    }
    full -= (full * FILL[0]) >> 16, a -= (a * FILL[1]) >> 16, b -= (b * FILL[2]) >> 16;
    if (i >= FILL[4]) c -= (c * FILL[3]) >> 16;
  }
  for (int32_t i = 0; i < 1024; i++) s.tone[i] = (uint16_t)least(32640, COPPER * 32768 / (i * 32 + 16));  // what one light face down is worth, for how much lies there
  for (int32_t i = 0; i < 2561; i++) s.away[i] = (uint16_t)root((i * 512 + 256) * 16);  // how far from the middle a light is, 64 to an LED, from the square of it
  seed_ = esp_random();
  for (int32_t i = 0; i < F * 2; i++) p_[i] = ((deal() & 4095) - 2048) * 24, v_[i] = ((deal() & 4095) - 2048) * 24;
  for (int32_t i = 0; i < 2; i++) sway_[i] = deal() * 16;
  for (int32_t i = 0; i < 640; i++) beat();  // ten seconds, until they have found their strength
}
void update(float dt, const InputFrame& input) {
  if (!keep_) return;
  float* const knob[4] = {&depthK, &foldsK, &slideK, &fewK};
  part_ += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000) * 16;
  const int32_t t = part_ / 15625;  // 1024 to a second
  part_ -= t * 15625;
  for (int32_t i = 0; i < 4; i++) {
    PFParams::apply(input, i, knob[i], LOW_[i], TOP_[i], (TOP_[i] - LOW_[i]) / 48.0f);
    const int32_t w = PFMath::ifloor(((*knob[i] < LOW_[i] ? LOW_[i] : *knob[i] > TOP_[i] ? TOP_[i] : *knob[i]) - LOW_[i]) * 65536.0f + 0.5f), to = i == 3 ? w * 512 / 481 : w, d = to - k_[i];
    if (d) k_[i] = !on_ || mag(d) < 128 ? to : k_[i] + d * t / (t + GLIDE);
  }
  for (left_ += t; left_ >= 16; left_ -= 16) beat();
  lay();
  rings(*keep_, t, input.btnPressed[2]);
  since_ = on_ ? least(since_ + t, 1 << 20) : 1 << 20, on_ = 1;
}
void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (keep_) {
    Sheet& s = *keep_;
    const int32_t on = since_ * 256 / (since_ + LAST), dye = since_ * 256 / (since_ + TINT);
    // One frame carries the lights of every other row and the next one the rest. Each half stays where it was for the frame between.
    for (int32_t half = since_ >> 20 ? 2 : 1; half; half--) {
      uint32_t* const lie = s.lie[turn_];
      memset(lie, 0, sizeof(s.lie[0]));
      if (any_) cast(s, lie, many_, 1);
      else if (many_ == 1) cast(s, lie, 1, 0);
      else if (many_ == 2) cast(s, lie, 2, 0);
      else if (many_ == 3) cast(s, lie, 3, 0);
      else if (many_ == 4) cast(s, lie, 4, 0);
      else cast(s, lie, 5, 0);
      turn_ ^= 1;
    }
    since_ = 0;
    wide(s, 0, sum_[0]), memcpy(sum_[2], sum_[0], sizeof(sum_[2]));
    for (int32_t y = 0; y < N; y += W) {
      const uint32_t* const a = sum_[(y >> 6) & 1];
      uint32_t* const b = y + W < N ? sum_[((y >> 6) + 1) & 1] : sum_[2];
      if (y + W < N) wide(s, y + W, b);
      uint16_t *const lit = s.lit + y, *const gilt = s.gilt + y;
      uint32_t was = (a[W - 1] >> 20) + (b[W - 1] >> 20);
      for (int32_t x = 0; x < W; x++) {
        const uint32_t all = a[x] & 1048575, now = (a[x] >> 20) + (b[x] >> 20);
        const int32_t l = lit[x] + (((s.level[least(1023, (int32_t)(all >> 2))] * 128 - lit[x]) * on) >> 8);
        const int32_t m = gilt[x] + ((least(32640, least(1023, (int32_t)(was + now)) * s.tone[least(1023, (int32_t)(all >> 5))]) - gilt[x]) * dye >> 8);  // the more of what lies here and next to it is face down, the more copper
        lit[x] = (uint16_t)l, gilt[x] = (uint16_t)m, was = now;
        const uint32_t c = s.ink[(m >> 11) * 256 + ((l + 64) >> 7)];
        PFCanvas::setPixel(x, y >> 6, (uint8_t)c, (uint8_t)(c >> 8), (uint8_t)(c >> 16));
      }
    }
  }
  PFCanvas::present();
}
}  // namespace ShellCrossing
