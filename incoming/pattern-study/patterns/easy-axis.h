// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Easy Axis
// Author:  patternflow-lab
// Lineage: original, pattern round 823, sheet 825. The parts of a crystal that
//          can be magnetised along one of two edges, and the front that turns
//          them from the one to the other. From memory
// Twin:    incoming/pattern-study/patterns/easy-axis.js (the JavaScript is the source of truth)
//
// The device's copy of Easy Axis, in the form Pattern Lab's C++ export writes: one
// namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it into
// Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. However deep the sheets lie in one another, every tile of 8 by 8 LEDs
// is one view in perspective, nine numbers that are worked out once a tile and
// frame. A row of the tile is worked out at its two ends and goes straight
// between them. Only where it runs far back does every LED divide by its own
// distance. Then an LED looks up how far its place in the sheet is twisted,
// follows the ring or the fold it is on, and measures how far it is to the
// nearest line. The rings cost the most, so K2 is the knob to watch. There are
// no floats in the drawing. All of it takes 27 KB of statics, and nothing is
// asked of PFMem.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace EasyAxis {
const char* NAME = "Easy Axis";
const char* const KNOB_LABELS[4] = {"Cut", "Bend", "Tip", "Twist"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr float LOW_[4] = {-1.0f, 0.0f, 0.0f, 0.06f}, SPAN[4] = {65536.0f / 3.0f, 16384.0f, 65536.0f, 69719.0f};  // where the four knobs start, and what takes each from there to 65536
constexpr int32_t GLIDE = 136;  // the picture goes from one click of a knob to the next. It sets off in the frame the knob moves and gets there in this long, 1024 to a second, at one speed all the way, so a hand that goes on turning meets no steps
constexpr int32_t SIZES = 4, BASE[4] = {0, 2, 10, 42}, PIECES = 170;  // sheets of 64 LEDs, of 32, of 16 and of 8, and where each size begins in the lists
constexpr int32_t BEAT = 2341, DRIFT = 78;  // in a 1024th of a second, how far it is to the next turn of a sheet, 2^24 to all of it, and how far the way the turns go over the panel comes round, 2^24 to a circle
constexpr int32_t QUICK[4] = {1320, 2000, 1500, 1150};  // the seven seconds from one turn to the next over how long a sheet of each size takes for it, 1024 to one. A sheet of 64 takes its time, and a tile is hardly ever at rest
constexpr int32_t ORDER[8] = {0, 22200, 24400, 26600, 28900, 31500, 34500, 37500};  // when the sheets of 32 LEDs fall apart
constexpr int32_t STRAY[4] = {9000, 29000, 8000, 8000};  // how far off its time a piece may be, 65536 to a beat
constexpr int32_t BACK = 11500, FAR_ = 17000;  // how far a piece tips back halfway through a turn, and how far K3 tips it. At 16384 the far edge of a sheet that turns comes to the horizon. K3 takes the middle back with it
constexpr int32_t ASIDE = 12;  // how far beside the middle of a sheet of 64 LEDs the point is that its lines run to
constexpr int32_t THICK = 384;  // half of how broad a line is, 256 to an LED. They lie 8 LEDs apart
constexpr int32_t WHIRL = 33000;  // how far K4 twists the middle of a sheet, 65536 to a turn
constexpr int32_t HIT = 1700, RUN = 17, BROAD = 64, PUSH = 11;  // a tap: how long it lasts, 1024 to a second, how many half LEDs it goes in a tenth of that, how broad it is, and how far it pushes the lines aside
constexpr int32_t INK[4][3] = {{255, 165, 145}, {255, 250, 235}, {0, 145, 112}, {28, 76, 165}};  // the colour of a line by the way it lies: across, falling to the right, upright, and the slant that lies in the shade
constexpr int32_t PAIR[6] = {3, 5, 9, 6, 10, 12};  // two of the four pieces of a sheet start a quarter round, so that it is seen to fall apart

float cutK = 0.0f, bendK = 2.0f, tipK = 0.0f, twistK = 0.06f;  // where the Lab opens them

static int32_t k_[4], to_[4], left_[4], fall_, on_, part_;
static int32_t fine_ = 4096, wider_ = 4096;  // how near the lines are seen, and how much broader they are for it, 4096 to one
static uint32_t seed_;
static int32_t clock_, way_, big_[2], hits_[3], hard_[3], last_, calm_;
static int32_t late_[PIECES], need_[PIECES];  // when a piece turns, and how far up K1 its sheet falls apart
static uint8_t half_[PIECES];                 // whether it starts a quarter round
static int32_t turn_[PIECES], open_[PIECES], cut_[PIECES], tip_[PIECES];  // where it is in its turn, how far it is a piece of its own, how far it is cut itself, and how far back it tips
static uint8_t ink_[256][3];
static int32_t swirl_[513], tw_;
static int16_t wc_[513], ws_[513];
static uint16_t near_[3330], lean_[3330];
static int16_t bow_[513];
static uint8_t far_[32 * 64];
static int32_t aside_[160], shade_[160];
static int32_t fold_, bend_;
static bool round_, ring_;
static int32_t wide_, crook_;  // a folded line lies on a slope, so it is measured across it, and how far it turns at the fold

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { const int32_t n = v < b ? v : b; return n > a ? n : a; }
static inline int32_t mag(int32_t v) { return v < 0 ? -v : v; }
static inline int32_t least(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t most(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t mul(int32_t a, int32_t b) { return (int32_t)(((int64_t)a * b) >> 14); }
static inline int32_t soft(int32_t u) { return (((u * u) >> 14) * (49152 - 2 * u)) >> 14; }  // sets off and comes to rest gently, 16384 to one

static int32_t deal(int32_t n) {  // chance, from 0 to n - 1
  uint32_t h = (seed_ ^ 5u) * 2654435761u;
  h ^= h >> 15, h *= 1274126177u, h ^= h >> 13, seed_ = h;
  return (int32_t)((((h >> 8) & 65535u) * (uint32_t)n) >> 16);
}
static void mix(int32_t* a) {  // the numbers from 0 to 3 in any order
  for (int32_t i = 0; i < 4; i++) a[i] = i;
  for (int32_t i = 3; i > 0; i--) {
    const int32_t j = deal(i + 1), v = a[i];
    a[i] = a[j], a[j] = v;
  }
}
static int32_t root(int32_t v) {  // the whole part of a square root
  int32_t r = 0;
  for (int32_t b = 1 << 14; b; b >>= 1) if ((r + b) * (r + b) <= v) r += b;
  return r;
}
static int32_t sine(int32_t t) {  // 65536 to a turn, 16384 to one
  int32_t x = t & 16383;
  if (t & 16384) x = 16384 - x;
  const int32_t q = (x * x) >> 14, r = (x * (25733 - ((q * (10538 - ((q * 1189) >> 14))) >> 14))) >> 14;
  return t & 32768 ? -r : r;
}

void setup() {
  seed_ = esp_random();
  on_ = part_ = last_ = fall_ = 0, tw_ = -1, calm_ = HIT;
  for (int32_t i = 0; i < 4; i++) k_[i] = to_[i] = left_[i] = 0;
  for (int32_t i = 0; i < 3; i++) hits_[i] = HIT, hard_[i] = 0;
  for (int32_t i = 0; i < PIECES; i++) half_[i] = 0, need_[i] = 0, cut_[i] = 0;
  clock_ = deal(65536) * 1024, way_ = deal(65536) * 256;
  late_[0] = late_[1] = 0;
  for (int32_t l = 1; l < SIZES; l++) for (int32_t i = 0, n = 2 << (2 * l); i < n; i++) late_[BASE[l] + i] = deal(STRAY[l]) + least(l, 2) * 24000;
  big_[0] = deal(65536) * 512, big_[1] = (big_[0] + 7000000 + deal(65536) * 40) & 0x1ffffff;
  for (int32_t l = 1; l < 3; l++) for (int32_t j = 0, n = 1 << l; j < n; j++) for (int32_t i = 0; i < n >> 1; i++) {
    const int32_t p = PAIR[deal(6)];
    for (int32_t q = 0; q < 4; q++) half_[BASE[l] + (j * 2 + (q >> 1)) * n + i * 2 + (q & 1)] = (p >> q) & 1;
  }
  // K1 takes the sheets apart one after another. need_ is how far up it a sheet begins to, 65536 to its whole way. The pattern opens at 21845
  int32_t own[4], other[4], four[4];
  const int32_t first = deal(2);
  mix(own), mix(other);
  need_[first] = 0, need_[1 - first] = 21845;
  for (int32_t q = 0; q < 8; q++) {
    const int32_t sheet = q < 4 ? first : 1 - first, at = q < 4 ? own[q] : other[q - 4], n = (sheet * 2 + (at >> 1)) * 2 + (at & 1);
    mix(four);
    need_[BASE[1] + n] = ORDER[q];
    for (int32_t i = 0; i < 4; i++) {
      const int32_t p = BASE[2] + ((n >> 1) * 2 + (four[i] >> 1)) * 4 + (n & 1) * 2 + (four[i] & 1);
      need_[p] = 23500 + q * 2050 + i * 350;
      if (q) half_[p] = 0;
    }
  }
  for (int32_t i = 0; i < 256; i++) for (int32_t c = 0; c < 3; c++) {
    const int32_t a = INK[i >> 6][c], b = INK[((i >> 6) + 1) & 3][c];
    ink_[i][c] = (uint8_t)(a + (((b - a) * (i & 63)) >> 6));
  }
  for (int32_t i = 0; i < 3330; i++) {  // for the rings: how far it is to the middle of them, and what to divide by it
    const int32_t q = root(i * 16 * 4096);
    near_[i] = (uint16_t)(4096 * 4096 / (4096 + q)), lean_[i] = (uint16_t)(4096 * 4096 / most(q, 257));
  }
  for (int32_t i = 0, a = 0; i <= 256; i++) {  // the angle a sine belongs to, 65536 to a turn
    while (a < 16384 && sine(a) < i * 64) a += 8;
    bow_[256 + i] = (int16_t)a, bow_[256 - i] = (int16_t)-a;
  }
  for (int32_t y = 0; y < 64; y++) for (int32_t x = 0; x < 32; x++) far_[y * 32 + x] = (uint8_t)root((2 * x + 1) * (2 * x + 1) + (2 * y + 1) * (2 * y + 1));
}

void update(float dt, const InputFrame& input) {
  float* const knob[4] = {&cutK, &bendK, &tipK, &twistK};
  part_ += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000) * 16;
  const int32_t t = part_ / 15625;  // 1024 to a second
  part_ -= t * 15625;
  for (int32_t i = 0; i < 4; i++) {
    const float top = LOW_[i] + 65536.0f / SPAN[i];
    PFParams::apply(input, i, knob[i], LOW_[i], top, 65536.0f / SPAN[i] / 48.0f);
    const int32_t to = clip(PFMath::ifloor((*knob[i] - LOW_[i]) * SPAN[i] + 0.5f), 0, 65536), d = to - k_[i];
    if (to != to_[i]) to_[i] = to, left_[i] = GLIDE;
    if (!d) continue;
    k_[i] += !on_ || t >= left_[i] ? d : d * t / left_[i], left_[i] -= t;
  }
  const int32_t rest = k_[0] - fall_, by = on_ ? rest * t / (t + 80) : rest;
  fall_ += by ? by : rest, on_ = 1;  // K1 moves whole sheets, so it comes to rest gently as well
  clock_ = (clock_ + BEAT * t) & 0x3ffffff, way_ = (way_ + DRIFT * t) & 0xffffff;
  // every piece rests, turns a quarter, rests and turns back. The turns run over the panel as a front
  const int32_t k3 = k_[2] >> 2;
  fold_ = (((k3 * (24576 - (k3 >> 1))) >> 14) * FAR_) >> 14;
  const int32_t low = clip(21845 - fall_, 0, 21845) * 3 >> 4;  // below where K1 opens the lines are seen from nearer, and at the bottom they are twice as broad and lie twice as far apart
  fine_ = 4096 - ((low * (20480 - low)) >> 15), wider_ = 4096 * 4096 / fine_;
  for (int32_t i = 0; i < BASE[3]; i++) {
    const int32_t w = clip(((fall_ - need_[i]) * (need_[i] ? 40 : 48)) >> 6, 0, 16384);
    cut_[i] = (((w * (32768 - w)) >> 14) * 5 + soft(w) * 11) >> 4;  // the seam opens in the first click and the piece lies down gently
  }
  for (int32_t i = 0; i < 2; i++) if (!cut_[i] || (((big_[i] >> 8) & 65535) * QUICK[0]) >> 10 < 65536) big_[i] = (big_[i] + BEAT * t) & 0x1ffffff;  // a big sheet that is cut turns no more once it has come to rest
  for (int32_t l = 0; l < SIZES; l++) {
    const int32_t way = (way_ >> 8) + least(l, 2) * 20861, c = sine((way + 16384) & 65535), d = sine(way & 65535), n = 1 << l, z = 64 >> l;
    for (int32_t j = 0, i = BASE[l]; j < 2 * n; j++) for (int32_t x = 0; x < n; x++, i++) {
      const int32_t q = !l ? big_[i] >> 8 : ((clock_ >> 8) + late_[i] + ((((c * (x * z + (z >> 1) - 32) + d * (j * z + (z >> 1) - 64)) >> 6) * (l > 1 ? 1500 : 819)) >> 8)) & 262143;
      int32_t u = soft(least(65536, ((q & 65535) * QUICK[l]) >> 10) >> 2);
      if (((q >> 16) ^ (l < 3 ? half_[i] : 0)) & 1) u = 16384 - u;
      const int32_t w = l ? cut_[BASE[l - 1] + (j >> 1) * (n >> 1) + (x >> 1)] : 16384;
      const int32_t on = (w * (16384 - (l && l < 3 ? cut_[i] : 0))) >> 14;  // how much of the turning is left to this piece, between the one it was cut from and the ones it is cut into
      open_[i] = w, turn_[i] = ((j >> l ? u : -u) * on) >> 14;
      tip_[i] = l < 3 ? (((((u * (16384 - u)) >> 12) * (l > 1 ? BACK >> 1 : BACK)) >> 14) * on) >> 14 : 0;  // a piece at rest stays flat while it is cut
    }
  }
  const int32_t k2 = k_[1] - 32768, b = mag(k2) >> 3;
  round_ = k2 < 0, bend_ = (b * ((round_ ? 6144 : 5400) - (b >> 1))) >> 12;
  const int32_t k4 = k_[3] >> 2, tw = (WHIRL * (k4 + ((k4 * (16384 - k4)) >> 14))) >> 14;
  if (tw != tw_) {  // how far the lines are twisted, by how far from the middle of the sheet they are
    tw_ = tw;
    for (int32_t i = 0; i <= 512; i++) {
      const int32_t u = 512 - i, a = (tw * ((u * u) >> 4)) >> 14;
      swirl_[i] = a, wc_[i] = (int16_t)sine((a + 16384) & 65535), ws_[i] = (int16_t)sine(a & 65535);
    }
  }
  // a tap. It runs out from the middle and pushes the lines aside as it goes by. The sooner it is tapped again the less the next one does, so quick taps do not flicker
  if (input.btnPressed[3]) hits_[last_] = 0, hard_[last_] = least(16384, 1600 + calm_ * 12), calm_ = 0, last_ = (last_ + 1) % 3;
  calm_ = least(HIT, calm_ + t);
  ring_ = false;
  for (int32_t i = 0; i < 160; i++) aside_[i] = 0;
  for (int32_t n = 0; n < 3; n++) {
    if (hits_[n] >= HIT) continue;
    hits_[n] += t;
    const int32_t at = (hits_[n] * RUN * 10) >> 10, up = least(16384, hits_[n] * 72), off = (clip((HIT - hits_[n]) * 32, 0, 16384) * hard_[n]) >> 14;
    ring_ = true;
    for (int32_t i = 0; i < 160; i++) {
      const int32_t u = BROAD - mag(i - at + 26);
      if (u > 0) aside_[i] = most(aside_[i], (((soft(u * 16384 / BROAD) * up) >> 14) * off) >> 14);
    }
  }
  if (ring_) for (int32_t i = 0; i < 160; i++) shade_[i] = (aside_[i] * 9000) >> 14, aside_[i] = aside_[i] * PUSH / (4 * most(i, 26));  // for a half LED away from the middle, 4096 to one
}

// One piece of 8 by 8 LEDs. What K2, K4, the tilt and the low end of K1 ask for is settled before the loop, not in it
template <int32_t BEND, bool TWIST, bool TILT, bool CLOSE> static __attribute__((noinline)) void paint(const int32_t (&m)[3][3], int32_t a, int32_t left, int32_t top) {
  const int32_t fine = fine_, wider = wider_;
  const int32_t xa = m[0][0], xb = m[0][1], ya = m[1][0], yb = m[1][1], bend = bend_, wide = wide_, crook = crook_;
  const bool ring = ring_;
  for (int32_t y = 0; y < 8; y++) {
    const int32_t v = (2 * y - 7) * 16, py = top + y;
    int32_t at[3][2], r = 2048;  // across, down and the distance, at the first LED of the row and at the one after the last. 256 to an LED
    for (int32_t n = 0; n < 2; n++) {
      const int32_t u = 256 * n - 112;
      at[0][n] = (((xa * u + xb * v) >> 4) + m[0][2]) >> 6, at[1][n] = (((ya * u + yb * v) >> 4) + m[1][2]) >> 6, at[2][n] = TILT ? ((m[2][0] * u + m[2][1] * v) >> 4) + m[2][2] : 16384;
    }
    const bool steep = TILT && mag(at[2][1] - at[2][0]) * 4 > least(at[2][0], at[2][1]);  // the row runs far back, so every LED divides by its own distance. If not the two ends do, and it goes straight between them
    if (TILT && !steep) for (int32_t n = 0; n < 2; n++) r = (1 << 25) / most(at[2][n], 1638), at[0][n] = (at[0][n] * r) >> 11, at[1][n] = (at[1][n] * r) >> 11;
    const bool deep = TILT && (steep || least(at[2][0], at[2][1]) < 7937);  // part of the row is so far off that it is dim
    const int32_t dx = at[0][1] - at[0][0], dy = at[1][1] - at[1][0], dd = at[2][1] - at[2][0];
    int32_t sharp = CLOSE ? (((at[2][0] + at[2][1]) >> 1) * wider) >> 16 : (at[2][0] + at[2][1]) >> 5;
    int32_t sx = at[0][0] * 8, sy = at[1][0] * 8, sd = at[2][0] * 8;
    for (int32_t px = left; px < left + 8; px++, sx += dx, sy += dy, sd += dd) {
      int32_t way = a, X = sx >> 3, Y = sy >> 3, lit = 256;
      if (deep) {
        const int32_t d = sd >> 3;
        lit = least(((d - 1638) * 666) >> 14, 256);
        if (lit <= 0) {
          PFCanvas::setPixel(px, py, 0, 0, 0);
          continue;
        }
        if (steep) r = (1 << 25) / d, X = (X * r) >> 11, Y = (Y * r) >> 11, sharp = CLOSE ? (d * wider) >> 16 : d >> 4;
      }
      if (ring) {
        const int32_t gx = 2 * px - 63, gy = 2 * py - 127, i = far_[(mag(gy) >> 1) * 32 + (mag(gx) >> 1)], f = aside_[i], pu = -((gy * f) >> 8), pv = (gx * f) >> 8;
        X += (((xa * pu + xb * pv) >> 10) * r) >> 11, Y += (((ya * pu + yb * pv) >> 10) * r) >> 11, way += shade_[i];
      }
      if (TWIST) {
        const int32_t i = least(512, ((X >> 4) * (X >> 4) + (Y >> 4) * (Y >> 4)) >> 9), c = wc_[i], e = ws_[i], x0 = X;
        if (i < 512) X = (X * c + Y * e) >> 14, Y = (Y * c - x0 * e) >> 14, way += swirl_[i];
      }
      int32_t g = 4096;
      if (BEND == 1) {  // rings
        const int32_t mx = ((X + 21504) & 32767) - 16384, my = ((Y + 16384) & 32767) - 16384, n = 2 * my - ((((mx * mx + my * my) >> 11) * bend) >> 14), q = clip((4104 - ((n * bend) >> 13)) >> 4, 0, 3328);
        Y = (n * near_[q]) >> 12;
        const int32_t e = (((mx * bend) >> 13) * lean_[q]) >> 12;
        way += bow_[clip((e + 4096) >> 4, 0, 512)];
      } else if (BEND == 2) {  // folds
        const int32_t mx = ((X + 4096) & 16383) - 8192;
        Y += (bend * mag(mx)) >> 12, g = wide, way += mx > 0 ? -crook : crook;
      }
      const int32_t off = (mag(((CLOSE ? (Y * fine) >> 12 : Y) & 2047) - 1024) * g) >> 12;  // how far it is to the middle of the nearest line
      const int32_t on = (clip((((THICK - off) * sharp) >> 10) + 128, 0, 256) * lit) >> 8;
      const uint8_t* ink = ink_[(way >> 7) & 255];
      PFCanvas::setPixel(px, py, (uint8_t)((ink[0] * on) >> 8), (uint8_t)((ink[1] * on) >> 8), (uint8_t)((ink[2] * on) >> 8));
    }
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  wide_ = 4096 * 4096 / root(4096 * 4096 + bend_ * bend_), crook_ = (bend_ * (8192 + ((2848 * (4096 - bend_)) >> 12))) >> 12;
  typedef void (*Paint)(const int32_t (&)[3][3], int32_t, int32_t, int32_t);
  static const Paint PAINT[2][3][2][2] = {
    {{{paint<0, false, false, false>, paint<0, false, true, false>}, {paint<0, true, false, false>, paint<0, true, true, false>}}, {{paint<1, false, false, false>, paint<1, false, true, false>}, {paint<1, true, false, false>, paint<1, true, true, false>}}, {{paint<2, false, false, false>, paint<2, false, true, false>}, {paint<2, true, false, false>, paint<2, true, true, false>}}},
    {{{paint<0, false, false, true>, paint<0, false, true, true>}, {paint<0, true, false, true>, paint<0, true, true, true>}}, {{paint<1, false, false, true>, paint<1, false, true, true>}, {paint<1, true, false, true>, paint<1, true, true, true>}}, {{paint<2, false, false, true>, paint<2, false, true, true>}, {paint<2, true, false, true>, paint<2, true, true, true>}}}};
  const Paint* const how = PAINT[fine_ < 4096][!bend_ ? 0 : round_ ? 1 : 2][tw_ != 0];
  for (int32_t cj = 0; cj < 16; cj++) for (int32_t ci = 0; ci < 8; ci++) {
    // Where the lines of this piece come from. It is seen turned and tipped back in the sheet it was cut from, and that in the one before. m is across, down and the distance, for half an LED to the right, for half an LED down, and in the middle of the piece
    const int32_t id[4] = {cj >> 3, BASE[1] + (cj >> 2) * 2 + (ci >> 2), BASE[2] + (cj >> 1) * 4 + (ci >> 1), BASE[3] + cj * 8 + ci};
    int32_t m[3][3] = {{8192, 0, 0}, {0, 8192, 0}, {0, 0, 16384}};
    int32_t a = 0, rest = turn_[id[0]] + turn_[id[1]] + turn_[id[2]] + turn_[id[3]], own = 16384;
    bool flat = true;
    for (int32_t l = 3; l >= 0; l--) {
      const int32_t i = id[l], w = open_[i], turn = turn_[i];
      if (w) {
        rest -= turn;
        const int32_t back = mul(16384 - (tip_[i] >> 1), mul(fold_, mul(own, w))), tip = tip_[i] + back;
        own = mul(own, 16384 - w);
        if (turn) {
          const int32_t c = sine((turn + 16384) & 65535), d = sine(turn & 65535);
          for (int32_t n = 0; n < 3; n++) {
            const int32_t x = m[0][n], y = m[1][n];
            m[0][n] = mul(x, c) + mul(y, d), m[1][n] = mul(y, c) - mul(x, d);
          }
          a += turn;
        }
        if (tip) {
          const int32_t c = sine((rest + 16384) & 65535), d = sine(rest & 65535), by = ((ci >> (3 - l)) ^ (cj >> (3 - l))) & 1 ? ASIDE >> l : -(ASIDE >> l);
          flat = false;
          for (int32_t n = 0; n < 3; n++) {
            const int32_t e = (mul(mul(m[0][n], c) + mul(m[1][n], d), tip) >> (5 - l)) - ((mul(m[2][n], back) * 3) >> 3);
            m[0][n] += by * mul(e, d), m[1][n] -= by * mul(e, c), m[2][n] += e;
          }
        }
      }
      if (l) {  // from the middle of this piece to the middle of the sheet it was cut from
        const int32_t z = 32 >> l, ox = (ci >> (3 - l)) & 1 ? z : -z, oy = (cj >> (3 - l)) & 1 ? z : -z;
        for (int32_t n = 0; n < 3; n++) m[0][n] += ox * m[2][n], m[1][n] += oy * m[2][n];
      }
    }
    how[!flat](m, a, ci * 8, cj * 8);
  }
  PFCanvas::present();
}
}  // namespace EasyAxis
