// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Circle of Least Confusion
// Author:  patternflow-lab
// Lineage: original, pattern round 770, sheet 772. The two foci are Jacques Charles Francois Sturm's conoid of 1838, and the spot between them is called the circle of least confusion
// Twin:    incoming/pattern-study/patterns/circle-of-least-confusion.js (the JavaScript is the source of truth)
//
// The device's copy of Circle of Least Confusion, in the form Pattern Lab's C++
// export writes: one namespace with NAME, KNOB_LABELS, setup(), update() and
// draw(). Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. No lamp is drawn. A row of evenly blurred lamps looks the same from one
// to the next, so what it gives an LED is one look into a table, by how far out
// of focus it is and how far off the nearest lamp. Rows and files are blurred
// apart from each other, and an LED is the two looks multiplied. Where it stands
// among the lamps, and how far it is out, is worked out at every second LED over
// and down with two square roots, and halved for the three between.
//
// Only the knobs are floats, and libm is never called: a square root starts
// from the one beside it and is there after a division or two. Tables, colours
// and two rows of those points are 28 KB.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace CircleOfLeastConfusion {
const char* NAME = "Circle of Least Confusion";
const char* const KNOB_LABELS[4] = {"Focus", "Relief", "Bend", "Warp"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t NX = 33, STEP = 16667;  // sixty steps a second. The sums are done at every second LED
constexpr int32_t SET_[5] = {-400, -215, 0, 230, 440}, APART[5] = {240, 220, 200, 220, 250}, DEEP[5] = {350, 500, 620, 540, 420};  // K1's stops, where the lens is set, 1024 for a lamp blurred as wide as the way to the next, how far the two foci are from the middle of it, and how far it drifts either way
constexpr int32_t FINE[7] = {30, 120, 256, 390, 520, 640, 740};  // K2's, how close the swells of it lie, 256 for how it opens
constexpr int32_t TURN = 20, NEAR_ = 19200;  // K3's, how far round the lamps go for one step of it, 65536 to a turn, and how far off the point they bend round is a quarter of the way up, 64 to an LED
constexpr int32_t ACROSS = 4934, ALONG = 11983, WARP = 1000;  // one over the way from a lamp to the next in its row, 13.3 LEDs, and in its file, 5.5 of them, and how far K4 pushes them
constexpr int32_t DIM = 620, CLEAR_ = 130, GAIN = 70;  // how fast light goes down away from a focus and from where, and how bright it all is
constexpr int32_t WARM[15] = {0, 0, 0, 50, 34, 0, 196, 140, 0, 250, 222, 90, 255, 252, 226}, COLD[15] = {0, 0, 0, 72, 0, 30, 236, 24, 96, 255, 130, 160, 255, 242, 242};  // the lamps the lens is set behind and before, gold and rose, from no light to all of it
constexpr int32_t LOW_[4] = {-512, 0, -256, 0}, HIGH_[4] = {512, 1536, 512, 256}, FAST_[4] = {6, 12, 6, 2};  // the ends of the knobs, 256 to one, and how far each may go in a step

float focusK = 0.0f, reliefK = 2.0f, bendK = 0.0f, warpK = 0.06f;  // where the Lab opens them

struct Node { int32_t u, v, side, z; };  // where among the lamps, 65536 from one to the next, before the point they bend round or behind it, and how far out of focus
struct Blur { uint8_t across, along; uint16_t bright, light; };  // how wide a lamp is either way, how bright, and where its colours are
static int16_t sine[257];
static uint16_t comb[96][65];
static union { uint8_t ink[17 * 128][3]; int32_t bell[1025]; } made;  // the bell is only wanted while the comb is made
static Blur look[256];
static int32_t swell[2][17][3];
static Node node[2][NX];
static int16_t stand[65][NX][2];  // where each point is among the lamps before the glass pushes it, 64 to an LED. It is worked out again only while K3 turns
static int32_t stood;  // where K3 was then
static int32_t k_[4], way_[5];
static int32_t us_ = 0, tie_ = 0, hold_ = 0;
static bool first = true, ask = false;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t least(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t most(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t size(int32_t v) { return v < 0 ? -v : v; }
static inline int32_t pick(const int32_t* stops, int32_t last, int32_t at) { const int32_t i = least(last, at >> 8); return stops[i] + (((stops[i + 1] - stops[i]) * (at - (i << 8))) >> 8); }
static inline int32_t wave(int32_t a) { const int32_t i = (a >> 8) & 255, z = sine[i]; return z + (((sine[i + 1] - z) * (a & 255)) >> 8); }  // 16384 for one
static inline int32_t thin(int32_t a, int32_t b) { return least(95, ((most(a, b) + ((least(a, b) * 3) >> 3)) * 80) >> 17); }

// The whole part of a square root, from a guess that may be any number above none. A guess that is out by less than its own root is right after one division, or one off
static inline int32_t root(uint32_t n, int32_t guess) {
  if (!n) return 0;
  uint32_t r = guess < 1 ? 1u : guess > 65535 ? 65535u : (uint32_t)guess;
  for (;;) {
    const uint32_t t = least((int32_t)((r + n / r) >> 1), 65535), d = t > r ? t - r : r - t;
    r = t ? t : 1u;
    if (d < 256 && d * d <= r) break;
  }
  while (r * r > n) r--;
  while (r < 65535 && (r + 1) * (r + 1) <= n) r++;
  return (int32_t)r;
}

void setup() {
  int64_t x = 268435456, y = 0;
  for (int32_t i = 0; i < 256; i++) {  // a turn in 256 steps, by turning the last step on
    sine[i] = (int16_t)((y + 8192) >> 14);
    const int64_t u = (x * 16772163 - y * 411733) >> 24;
    y = (y * 16772163 + x * 411733) >> 24, x = u;
  }
  sine[256] = sine[0];
  int64_t g = 67108864, r = 67107840;
  for (int32_t i = 0; i < 1025; i++) made.bell[i] = (int32_t)(g >> 10), g = (g * r) >> 26, r = (r * 67106816) >> 26;  // the light of one lamp from its middle out, 65536 there, 256 steps to its width
  for (int32_t w = 0; w < 96; w++) for (int32_t p = 0; p < 65; p++) {  // a row of lamps, each blurred w of 128 as wide as the way to the next, and p of 128 of that way from one of them. Past 96 there is nothing of them left to see
    const int32_t wide = most(3, w) * 2;
    int32_t sum = 0;
    for (int32_t k = -3; k < 4; k++) { const int32_t d = size(p * 2 + k * 256) * 256 / wide; if (d < 1025) sum += made.bell[d]; }
    const int32_t c = (int32_t)((int64_t)sum * 2311 / (wide * 4096)), a = root((uint32_t)c * 256u, 256);  // against the mean, 256 for as bright as that, and then to the three quarters
    comb[w][p] = (uint16_t)((a * root((uint32_t)a * 256u, 256)) >> 8);
  }
  for (int32_t m = 0; m < 17; m++) for (int32_t i = 0; i < 128; i++) {  // from no light to all of it, for either side and what lies between
    const int32_t j = i >> 5, f = i & 31, top = j < 3 ? 32 : 31;
    for (int32_t z = 0; z < 3; z++) {
      const int32_t a = WARM[j * 3 + z] * (top - f) + WARM[j * 3 + 3 + z] * f, b = COLD[j * 3 + z] * (top - f) + COLD[j * 3 + 3 + z] * f;
      made.ink[m * 128 + i][z] = (uint8_t)((a * m + b * (16 - m)) / (top * 16));
    }
  }
  for (int32_t i = 0; i < 4; i++) k_[i] = 0;
  us_ = 0, tie_ = 0, hold_ = 0, stood = -1, first = true, ask = false;
  for (int32_t i = 0; i < 5; i++) way_[i] = (int32_t)(esp_random() >> 16);
}

static void step(const int32_t* want) {
  static constexpr int32_t DRIFT[5] = {150, 89, -61, 23, -17};
  for (int32_t i = 0; i < 4; i++) { const int32_t d = want[i] - k_[i], e = d / 8; k_[i] += clip(e ? e : d > 0 ? 1 : d < 0 ? -1 : 0, -FAST_[i], FAST_[i]); }
  for (int32_t i = 0; i < 5; i++) way_[i] = (way_[i] + DRIFT[i]) & 65535;
  if (ask && !hold_) ask = false, hold_ = 110;
  if (hold_) hold_--;
  tie_ = clip(tie_ + (hold_ > 40 ? 10 : -6), 0, 256);
}

void update(float dt, const InputFrame& input) {
  float* const knob[4] = {&focusK, &reliefK, &bendK, &warpK};
  int32_t want[4];
  for (int i = 0; i < 4; i++) {
    const float low = i == 0 ? -2.0f : i == 2 ? -1.0f : 0.0f, high = i == 1 ? 6.0f : i == 3 ? 1.0f : 2.0f;
    PFParams::apply(input, i, knob[i], low, high, (high - low) / 48.0f);
    want[i] = clip(PFMath::ifloor(*knob[i] * 256.0f + 0.5f), LOW_[i], HIGH_[i]);
    if (first) k_[i] = want[i];
  }
  first = false;
  if (input.btnPressed[0]) ask = true;
  us_ += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  while (us_ >= STEP) us_ -= STEP, step(want);
}

// Whatever does not change over the panel in one frame
static int32_t deep, set, fine, cs, sn, dist, part, warp;

// How far the glass pushes a lamp in its row and in its file, and how far out of focus it is there, at every fourth LED
static void swells(int32_t j) {
  int32_t* n = swell[j & 1][0];
  const int32_t y = j * 4 - 64;
  for (int32_t i = 0; i < 17; i++, n += 3) {
    const int32_t x = i * 4 - 32, e = x * 610 + y * 402 + way_[3], f = y * 655 - x * 430 + way_[4], g = y * 250 + x * 905 - way_[3];
    n[0] = ((wave(e) * 5 + wave(f) * 5 + wave(g) * 2) >> 9) * warp;
    n[1] = ((wave(f + 21000) * 5 - wave(e + 21000) * 5 + wave(g + 21000) * 2) >> 9) * warp;
    const int32_t a = wave((((x * 424 + y * 326) * fine) >> 8) + way_[0]), b = wave((((y * 241 - x * 551) * fine) >> 8) + way_[1]), c = wave((((x * 170 - y * 554) * fine) >> 8) + way_[2]);
    n[2] = ((((a * 10 + b * 7 + c * 5) >> 4) * deep) >> 14) + set;
  }
}

// The lamps stand in rows and files. Bent, the files are parabolas round one point and the rows the parabolas that cross them, and that point comes in from far off
static void stands() {
  const int32_t twice = dist * 2;
  for (int32_t j = 0; j < 65; j++) {
    int16_t* n = stand[j][0];
    const int32_t y = j * 2 - 64;
    int32_t r = 4096, s = 4096;
    for (int32_t i = 0; i < NX; i++, n += 2) {
      const int32_t x = i * 2 - 32, X = (x * cs + y * sn) >> 8, Y = (y * cs - x * sn) >> 8, A = X + dist, R = most(8, r = root((uint32_t)(A * A + Y * Y), r));
      s = most(1, root((uint32_t)(R + size(A)) * (uint32_t)twice, s));
      const int32_t w = size(Y) * twice / s;
      int32_t u = (A < 0 ? w : s) - twice, v = A < 0 ? s : w;
      if (Y < 0) v = -v;
      if (part < 64) u = X + (((u - X) * part) >> 6), v = Y + (((v - Y) * part) >> 6);
      n[0] = (int16_t)u, n[1] = (int16_t)v;
    }
  }
}

static void row(int32_t j) {
  if ((j & 1) || !j) swells((j + 1) >> 1);
  const int32_t *near = swell[(j >> 1) & 1][0], *next = swell[((j + 1) >> 1) & 1][0];
  Node* n = node[j & 1];
  const int16_t* at = stand[j][0];
  const int32_t y = j * 2 - 64;
  for (int32_t i = 0; i < NX; i++, n++, at += 2) {
    const int32_t o = (i >> 1) * 3, p = ((i + 1) >> 1) * 3;
    const int32_t *a = near + o, *b = near + p, *c = next + o, *d = next + p;
    const int32_t loose = part < 64 ? 1024 : least(1024, at[0] + dist * 2);  // the lamps are held where the bent files close behind the point, or the two sides would not meet
    n->u = ((at[0] * ACROSS) >> 6) + ((a[0] + b[0] + c[0] + d[0]) >> 2);
    n->v = ((at[1] * ALONG) >> 6) + ((((a[1] + b[1] + c[1] + d[1]) >> 2) * loose) >> 10);
    n->side = (((i * 2 - 32) * cs + y * sn) >> 8) + dist;
    n->z = (a[2] + b[2] + c[2] + d[2]) >> 2;
  }
}

static inline void dot(int32_t x, int32_t y, int32_t u, int32_t v, int32_t z, int32_t wu, int32_t wv) {
  const Blur& l = look[clip((z >> 4) + 128, 0, 255)];
  const int32_t across = comb[most(wu, l.across)][size((int16_t)u) >> 9], along = comb[most(wv, l.along)][size((int16_t)v) >> 9];
  const uint8_t* const c = made.ink[l.light + least(127, ((across * along) >> 8) * l.bright >> 17)];
  PFCanvas::setPixel(x, y, c[0], c[1], c[2]);
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  const int32_t near = 256 - tie_, apart = (pick(APART, 3, k_[0] + 512) * near) >> 8;
  deep = (pick(DEEP, 3, k_[0] + 512) * near) >> 8, set = (pick(SET_, 3, k_[0] + 512) * near) >> 8, fine = pick(FINE, 5, k_[1]);
  for (int32_t i = 0; i < 256; i++) {  // for a lamp so far from the middle of the two foci
    const int32_t f = (i - 128) * 16, off = most(0, size(size(f) - apart) - CLEAR_);
    look[i] = {(uint8_t)least(95, size(f + apart) >> 3), (uint8_t)least(95, size(f - apart) >> 3), (uint16_t)(DIM * DIM * 256 / (DIM * DIM + off * off) * GAIN), (uint16_t)(clip(8 + (f >> 4), 0, 16) * 128)};
  }
  const int32_t bend = k_[2] + 256, turn = bend * TURN;
  cs = wave(turn + 16384), sn = wave(turn), dist = bend > 64 ? NEAR_ * 64 / bend : NEAR_, part = least(64, bend), warp = (k_[3] * WARP) >> 8;
  if (stood != bend) stands(), stood = bend;
  row(0);
  for (int32_t j = 0; j < 64; j++) {
    row(j + 1);
    const Node *n = node[j & 1], *p = node[~j & 1];
    for (int32_t i = 0; i < 32; i++, n++, p++) {
      const int32_t a = n[0].u, b = n[1].u, c = p[0].u, d = p[1].u, x = i * 2, y = j * 2;
      const int32_t zn = n[0].z, zo = n[1].z, zp = p[0].z, zq = p[1].z;
      int32_t e = n[0].v, f = n[1].v, g = p[0].v, h = p[1].v;
      if (n->side < 0) e = size(e), f = size(f), g = size(g), h = size(h);
      const int32_t wu = thin(size(b - a), size(c - a)), wv = thin(size(f - e), size(g - e));  // a lamp is drawn 0.6 of an LED wide at the least
      dot(x, y, a, e, zn, wu, wv);
      dot(x + 1, y, (a + b) >> 1, (e + f) >> 1, (zn + zo) >> 1, wu, wv);
      dot(x, y + 1, (a + c) >> 1, (e + g) >> 1, (zn + zp) >> 1, wu, wv);
      dot(x + 1, y + 1, (a + b + c + d) >> 2, (e + f + g + h) >> 2, (zn + zo + zp + zq) >> 2, wu, wv);
    }
  }
  PFCanvas::present();
}
}  // namespace CircleOfLeastConfusion
