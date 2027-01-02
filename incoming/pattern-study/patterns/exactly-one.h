// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Exactly One
// Author:  patternflow-lab
// Lineage: original, pattern round 832, sheet 834. The toothpick sequence of
//          Applegate, Pol and Sloane, 2010, with sticks that burn out. From
//          memory
// Twin:    incoming/pattern-study/patterns/exactly-one.js (the JavaScript is the source of truth)
//
// The device's copy of Exactly One, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. TBD
//
// Buttons: K1 tap strikes the lace from below. From the frame it is pressed a wave runs out from the lit stick nearest the middle, pushes the lace outward as it goes by and lets it back, and lights what had gone dark
// Knob 1: Stretch. How long the sticks are. Down here each is a single point and the lace is a field of dots. It opens in the middle, where each just reaches the next. Up here they run on past their neighbours into the dark and lie over one another like the threads of a cloth
// Knob 2: Glow. How long a stick goes on burning. Down here only the growing rim is lit and rings of it run through the dark. It opens in the middle. Up here nothing goes out and the whole panel is hot
// Knob 3: Comb. How far the sticks are turned out of the lace. It opens down here, where they stand square to each other. On the way up each swings round its own middle, and the lace comes apart into strokes. Up here they have all been combed one way, along curves that part and close round two spots
// Knob 4: Floor. How far the lace is laid down. It opens down here, where it hangs flat behind the glass. Up here it is a floor that runs away from you, with sticks as thick as a finger in front and hairs at the far end

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace ExactlyOne {
const char* NAME = "Exactly One";
const char* const KNOB_LABELS[4] = {"Stretch", "Glow", "Comb", "Floor"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = FRAME_W, H = FRAME_H;
// The sticks' middles stand on a grid, 192 to a step and 64 to an LED. X0, Y0 is the middle of the panel.
constexpr int32_t NX = 58, NY = 70, X0 = 29, Y0 = 46, SP = 192, SPOTS_ALL = NX * NY;
constexpr float LOW_[4] = {-1.0f, 0.0f, 0.0f, 0.06f}, HIGH_[4] = {1.0f, 4.0f, 1.0f, 1.0f};
// A spot that never had a stick, and how old one gets before its place is free again, at least and at most.
constexpr int32_t NONE = 255, OLD[2] = {14, 44};
// How fast the ends go, 65536 to a stick's half in a 1024th of a second: always so much, and so much shared by all the ends and six more.
constexpr int32_t RUSH[3] = {224, 4096, 6};
// How many rounds after the last stick was laid another is, when fewer ends than the third are at it, and when there are more.
constexpr int32_t CALM[3] = {6, 12, 12};
// A wave gets so far in a millisecond, 1024 to an LED, holds a spot for so many of them, and pushes it so far.
constexpr int32_t WAVES = 3, SPREAD = 300, LAST = 450, FAR = 272, SHINE = 214;
// How far the eye is from the floor, how far it is laid down, 65536 to a turn, and how far it is moved up the panel meanwhile.
constexpr int32_t DEEP = 4480, LAID = 9075, BACK = 1280;
// Where the combed strokes part and close, and how many sticks it is from the middle to where the last of them turn.
constexpr int32_t SPOTS[2][2] = {{-1100, 1700}, {900, -2300}}, WAY = 3000, EDGE = 24;
// As many as can grow at once.
constexpr int32_t ENDS = 1024;
struct Stop { int32_t at; uint32_t c; };
constexpr Stop INK[7] = {{0, 0}, {36, 0x080024}, {87, 0x480054}, {138, 0xc4004e}, {189, 0xff3668}, {230, 0xffc4c4}, {255, 0xfffcf6}};

float stretchK = 0.0f, glowK = 2.0f, combK = 0.0f, floorK = 0.06f;  // where the Lab opens them

static int32_t at_[4], on_, part_, f_, rate_, last_, seen_, glow_, life_, count_, wave_;
static uint32_t seed_;
static uint8_t age_[SPOTS_ALL], old_[SPOTS_ALL];  // how many rounds ago a stick was laid, and how old the one was that it took the place of
static int8_t comb_[SPOTS_ALL];  // the shortest way round from how a stick lies to how it is combed, 512 to a turn
static uint16_t ends_[ENDS], next_[ENDS];
static int32_t wx_[WAVES], wy_[WAVES], wt_[WAVES];
static uint32_t tone_[256];
static uint16_t ease_[65];  // how bright so many 64ths of an LED's worth of a stick are, 256 to a whole one
constexpr int32_t WIDE = W + 2;  // a line may run half over the rim, so there is one LED more on every side
static uint8_t key_[WIDE * (H + 2)];  // how warm an LED is

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t mag(int32_t v) { return v < 0 ? -v : v; }
static inline int32_t least(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t most(int32_t a, int32_t b) { return a > b ? a : b; }

static int32_t deal(int32_t n) {  // chance, from 0 to n - 1
  uint32_t h = (seed_ ^ 5u) * 2654435761u;
  h ^= h >> 15, h *= 1274126177u, h ^= h >> 13, seed_ = h;
  return (int32_t)((((h >> 8) & 65535u) * (uint32_t)n) >> 16);
}
static int32_t sine(int32_t t) {  // 65536 to a turn, 16384 to one
  int32_t x = t & 16383;
  if (t & 16384) x = 16384 - x;
  const int32_t q = (x * x) >> 14, r = (x * (25733 - ((q * (10538 - ((q * 1189) >> 14))) >> 14))) >> 14;
  return t & 32768 ? -r : r;
}
static int32_t angle(int32_t x, int32_t y) {  // 65536 to a turn
  const int32_t ax = mag(x), ay = mag(y), r = least(ax, ay) * 16384 / most(most(ax, ay), 1);
  int32_t a = (r * (8192 + ((2847 * (16384 - r)) >> 14))) >> 14;
  if (ay > ax) a = 16384 - a;
  if (x < 0) a = 32768 - a;
  return y < 0 ? 65536 - a : a;
}
static inline int32_t longer(int32_t x, int32_t y) {  // how long the way x, y is, to one in seventy
  x = mag(x), y = mag(y);
  const int32_t a = most(x, y), b = least(x, y);
  return a ? a + ((b * b / a * 106) >> 8) : 0;
}
static uint32_t mix(uint32_t a, uint32_t b, int32_t f) {  // two colours, 256 to all of the second
  const uint32_t t = (uint32_t)f, k = 256u - t;
  return ((((a & 0xff00ffu) * k + (b & 0xff00ffu) * t) >> 8) & 0xff00ffu) | (((((a >> 8) & 255u) * k + ((b >> 8) & 255u) * t) >> 8) << 8);
}

static void lay() {  // a new stick where it has been dark the longest. Every fourth look is at the far end of the floor
  int32_t best = -1, top = 0;
  for (int32_t q = 0; q < 16; q++) {
    const bool far = (q & 3) == 3;
    const int32_t i = X0 + (far ? deal(45) - 22 : deal(19) - 9), j = far ? 4 + deal(18) : Y0 - 17 + deal(35), o = j * NX + i;
    int32_t m = 80;
    for (int32_t y = -3; y <= 3; y++) for (int32_t x = -3; x <= 3; x++) m = least(m, age_[o + y * NX + x]);
    const int32_t v = m * 8 + deal(48) - (far ? 64 : 0);
    if (m * 5 >= life_ * 4 && v > top) top = v, best = o;
  }
  if (best < 0 || count_ == ENDS) return;
  old_[best] = age_[best], age_[best] = 0, ends_[count_++] = (uint16_t)best, last_ = 0;
}
static void round_() {  // every end that touches nothing gets a stick across it
  for (int32_t o = 0; o < SPOTS_ALL; o++) if (age_[o] < NONE - 1) age_[o]++;
  int32_t n = 0, seen = 0;
  for (int32_t e = 0; e < count_ && n < ENDS - 1; e++) {
    const int32_t o = ends_[e], j = o / NX, i = o - j * NX, way = (i + j) & 1 ? NX : 1;
    for (int32_t s = -1; s <= 1; s += 2) {  // what lies across this end can only be reached from the other side of it too
      const int32_t q = o + s * way, x = way == 1 ? i + s : i, y = way == 1 ? j : j + s;
      if (x < 1 || y < 1 || x > NX - 2 || y > NY - 2 || age_[q] < life_ || (age_[q - way] < life_ && age_[q + way] < life_)) continue;
      next_[n++] = (uint16_t)q;
      if (mag(x - X0) < 12 && mag(y - Y0) < 23) seen++;
    }
  }
  for (int32_t e = 0; e < n; e++) { const int32_t q = next_[e]; ends_[e] = (uint16_t)q, old_[q] = age_[q], age_[q] = 0; }
  count_ = n, last_++, seen_ = seen;
  if (last_ >= (seen < CALM[2] ? CALM[0] : CALM[1])) lay();
}

void setup() {
  seed_ = esp_random();
  on_ = part_ = f_ = last_ = wave_ = 0, seen_ = 1, rate_ = 700 * 256, glow_ = 7680, life_ = 30;
  for (int32_t i = 0; i < 4; i++) at_[i] = 0;
  for (int32_t i = 0; i < WAVES; i++) wx_[i] = wy_[i] = 0, wt_[i] = -1;
  for (int32_t i = 0, j = 1; i < 256; i++) {
    while (i > INK[j].at) j++;
    tone_[i] = mix(INK[j - 1].c, INK[j].c, (i - INK[j - 1].at) * 256 / (INK[j].at - INK[j - 1].at));
  }
  for (int32_t i = 0; i <= 64; i++) ease_[i] = (uint16_t)((i * (128 - i)) >> 4);
  for (int32_t j = 0, o = 0; j < NY; j++) for (int32_t i = 0; i < NX; i++, o++) {  // the shortest way round from how a stick lies to how it is combed. A stick has no head, so half a turn is none
    const int32_t x = (i - X0) * SP, y = (j - Y0) * SP;
    const int32_t way = ((angle(x - SPOTS[0][0], y - SPOTS[0][1]) - angle(x - SPOTS[1][0], y - SPOTS[1][1])) >> 1) + WAY - ((i + j) & 1 ? 16384 : 0);
    comb_[o] = (int8_t)((((way + 16384) & 32767) >> 7) - 128), age_[o] = old_[o] = NONE;
  }
  const int32_t down = deal(25), o = (Y0 - 12 + down) * NX + X0 - 5 + deal(11);
  age_[o] = 0, ends_[0] = (uint16_t)o, count_ = 1;
}

void update(float dt, const InputFrame& input) {
  float* const knob[4] = {&stretchK, &glowK, &combK, &floorK};
  part_ += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  const int32_t ms = part_ / 1000;
  part_ -= ms * 1000;
  for (int32_t i = 0; i < 4; i++) {
    PFParams::apply(input, i, knob[i], LOW_[i], HIGH_[i], (HIGH_[i] - LOW_[i]) / 48.0f);
    const int32_t to = PFMath::ifloor(*knob[i] * 65536.0f + 0.5f), d = to - at_[i];
    at_[i] = !on_ || mag(d) < 128 ? to : at_[i] + d * ms / (ms + 40);
  }
  on_ = 1;
  const int32_t k2 = (at_[1] * 1323) >> 10, of = (k2 >> 2) & 16383;  // five rounds at the bottom, thirty in the middle and 180 up here
  glow_ = ((1280 * (16384 + ((of * (10756 + ((of * 5628) >> 14))) >> 14))) >> 14) << (k2 >> 16);
  life_ = clip(glow_ >> 8, OLD[0], OLD[1]);
  for (int32_t i = 0; i < WAVES; i++) if (wt_[i] >= 0) wt_[i] = wt_[i] + ms > 1000 ? -1 : wt_[i] + ms;
  if (input.btnPressed[0]) {
    int32_t best = 1 << 30;
    const int32_t i = wave_;
    for (int32_t y = -18; y <= 18; y++) for (int32_t x = -9; x <= 9; x++) {
      const int32_t v = age_[(Y0 + y) * NX + X0 + x] * 96 + longer(x * 64, y * 64);
      if (v < best) best = v, wx_[i] = x * SP, wy_[i] = y * SP;
    }
    wt_[i] = ms, wave_ = (i + 1) % WAVES;
  }
  const int32_t want = (RUSH[0] + RUSH[1] / (seen_ + RUSH[2])) * 256;
  rate_ += ((want - rate_) * least(ms, 64)) >> 8;
  f_ += (rate_ >> 4) * ms * 64 / 1000;
  while (f_ >= 65536) f_ -= 65536, round_();
}

static int32_t half_, cool_, comb3_, laid_, ca_, fall_, up_, px_, py_, lit_, scale_;
static bool running_;

// Where two sticks meet the brighter is seen. Half an LED's worth of a stick is three quarters as bright.
static inline void put(uint8_t* at, int32_t c, int32_t part) {
  const int32_t k = (c * ease_[part]) >> 8, was = *at;
  *at = (uint8_t)(k > was ? k : was);
}
static void push() {  // where the waves have moved a spot to, and how much they light it
  const int32_t x0 = px_, y0 = py_;
  for (int32_t i = 0; i < WAVES; i++) {
    if (wt_[i] < 0) continue;
    const int32_t x = x0 - wx_[i], y = y0 - wy_[i], r = longer(x, y), t = wt_[i] - r * 16 / SPREAD;
    if (t <= 0 || t >= LAST) continue;
    const int32_t u = t * 16384 / LAST, b = (u * (16384 - u)) >> 12, q = (b * b) >> 14, d = (FAR * q) >> 14;  // up and down again, 16384 at the height of it
    lit_ = most(lit_, q);
    if (r) px_ += x * d / most(r, 64), py_ += y * d / most(r, 64);
  }
}
static inline bool lean() {  // and where that is seen once the lace is laid down
  const int32_t z = 16384 - ((py_ * fall_) >> 10);
  if (z < 4915) return false;
  scale_ = 268435456 / z, px_ = (px_ * scale_) >> 14, py_ = (((py_ * ca_) >> 14) * scale_) >> 14;
  return true;
}
static inline void stroke(int32_t ax, int32_t ay, int32_t bx, int32_t by, int32_t dim, int32_t c0, int32_t heat) {  // a line of light from a to b, shared out between the two LEDs it runs between
  const int32_t ex = bx - ax, ey = by - ay;
  const bool tall = mag(ey) > mag(ex);
  const int32_t e = (tall ? ey : ex) >> 1, g = (tall ? ex : ey) >> 1, c = ((tall ? ay + by : ax + bx) >> 1) - 32, far = mag(e);
  const int32_t m0 = most((c - far) >> 6, 0), m1 = least((c + far + 63) >> 6, (tall ? H : W) - 1), edge = (tall ? W : H) - 1;
  const int32_t c1 = (tall ? ax + bx : ay + by) >> 1, side = mag(g) + 64;
  if (m0 > m1 || c1 + side < 0 || c1 - side > (edge + 1) * 64) return;
  const int32_t slope = far ? g * 16384 / e : 0, warm = cool_ / most(far, 64), step = tall ? WIDE : 1, over = tall ? 1 : WIDE;
  int32_t d = m0 * 64 - c, v = (c1 - 32) * 256 + ((d * slope) >> 6);
  uint8_t* row = key_ + WIDE + 1 + m0 * step;
  for (int32_t m = m0; m <= m1; m++, d += 64, v += slope, row += step) {
    const int32_t n = v >> 14, b = (v >> 8) & 63, q = mag(d), part = least(64 + far - q, 64);
    if (n < -1 || n > edge) continue;
    const int32_t h = (clip(c0 + ((q * warm) >> 8), heat, 255) * dim) >> 8;
    uint8_t* at = row + n * over;
    put(at, h, (part * (64 - b)) >> 6);
    put(at + over, h, (part * b) >> 6);
  }
}
static void stick(int32_t i, int32_t j, int32_t a, int32_t part) {
  const int32_t c0 = 255 - ((a * cool_) >> 16), was = a >> 8;
  if (c0 + (cool_ >> 8) <= 0 && !(running_ && was < 160)) return;
  const int32_t len = (half_ * part) >> 8, across = (i + j) & 1, x = (i - X0) * SP + 32, y = (j - Y0) * SP + 32;
  int32_t ux = across ? 0 : len, uy = across ? len : 0;
  if (comb3_) {  // those in the middle turn first
    const int32_t p = mag(i - X0), q = mag(j - Y0), u = clip(comb3_ - least(most(p, q) + ((least(p, q) * 3) >> 3), EDGE) * 32768 / EDGE, 0, 16384);
    if (u) {
      const int32_t way = (across ? 16384 : 0) + ((comb_[j * NX + i] * ((u * (32768 - u)) >> 14)) >> 7);
      ux = (sine(way + 16384) * len) >> 14, uy = (sine(way) * len) >> 14;
    }
  }
  scale_ = 16384, lit_ = 0, px_ = x - ux, py_ = y - uy;
  if (running_) push();
  if (laid_ && !lean()) return;
  const int32_t ax = px_, ay = py_, s0 = scale_;
  px_ = x + ux, py_ = y + uy;
  if (running_) push();
  if (laid_ && !lean()) return;
  const int32_t heat = was < 160 ? (((SHINE * lit_) >> 14) * (160 - was)) >> 7 : 0;
  if (c0 + (cool_ >> 8) <= 0 && !heat) return;
  stroke(2048 + ax, up_ + ay, 2048 + px_, up_ + py_, least(64 + (((s0 + scale_) * 3) >> 9), 256), c0, least(heat, 255));
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  const int32_t k1 = at_[0], k4 = least((most(at_[3] - 3932, 0) * 1089) >> 10, 65536);
  if (k1 < 0) { const int32_t u = (65536 + k1) >> 2; half_ = (SP * ((u * (22118 - ((u * 5734) >> 14))) >> 14)) >> 14; }  // how long half a stick is, 64 to an LED
  else { const int32_t u = k1 >> 2; half_ = SP + ((u * (230 + ((u * 130) >> 14))) >> 14); }
  const int32_t f = f_ >> 8, tip = (k4 * (LAID >> 1)) >> 15;
  cool_ = 16711680 / glow_;  // how much a stick cools in a round. Its end is a round younger than its middle, and that much warmer
  comb3_ = (at_[2] * 3) >> 2, laid_ = k4 > 0, ca_ = sine(tip + 16384), fall_ = sine(tip) * 1024 / DEEP, up_ = 4096 - ((BACK * k4) >> 16), running_ = false;
  for (int32_t i = 0; i < WAVES; i++) running_ |= wt_[i] >= 0;
  memset(key_, 0, sizeof key_);
  for (int32_t j = laid_ ? 1 : Y0 - 25; j < (laid_ ? NY - 1 : Y0 + 25); j++) {
    int32_t wide = 15;
    if (laid_) {  // the near rows are wider than the panel
      px_ = 0, py_ = (j - Y0) * SP - half_;
      wide = lean() ? least((2048 * 16384 / scale_ + half_) / SP + 2, X0 - 1) : 0;
    }
    for (int32_t i = X0 - wide, i1 = least(X0 + wide, NX - 2), o = j * NX + i; i <= i1; i++, o++) {
      const int32_t a = age_[o];
      if (a == NONE) continue;
      if (!a && old_[o] < NONE) stick(i, j, old_[o] * 256 + f, 256);
      stick(i, j, a * 256 + f, a ? 256 : f);
    }
  }
  for (int32_t o = WIDE + 1, y = 0; y < H; y++, o += 2) for (int32_t x = 0; x < W; x++, o++) {
    const uint32_t c = tone_[key_[o]];
    PFCanvas::setPixel(x, y, (uint8_t)(c >> 16), (uint8_t)(c >> 8), (uint8_t)c);
  }
  PFCanvas::present();
}
}  // namespace ExactlyOne
