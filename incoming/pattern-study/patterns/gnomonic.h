// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Gnomonic
// Author:  patternflow-lab
// Lineage: original, pattern round 804, sheet 806. A point source through a
//          slotted shell onto a plane, and a tube that sticks and slips. From
//          memory
// Twin:    incoming/pattern-study/patterns/gnomonic.js (the JavaScript is the source of truth)
//
// The device's copy of Gnomonic, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Where a ray from the lamp goes through the tube, how far along and how
// far round, is looked up by the smaller of two sides over the larger, which
// takes two divisions and no root. Only every second LED of every second row
// asks for that, and what lies between is halfway between, so a frame takes
// 2145 of them and not 8192. Each LED then asks for itself how much of it lies
// in a slot, and one in the dark between two rings stops there. The tables are
// written once in setup() and take 21 KB, and the three rows 4.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace Gnomonic {
const char* NAME = "Gnomonic";
const char* const KNOB_LABELS[4] = {"Near", "Cut", "Lean", "Open"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = FRAME_W, H = FRAME_H;
constexpr float LOW_[4] = {-1.0f, 0.0f, 0.0f, -1.0f}, TOP_[4] = {1.0f, 4.0f, 1.0f, 1.0f};  // where the four knobs end
constexpr int32_t GLIDE = 41;  // the picture goes from one step of a knob to the next. It sets off in the frame the knob moves and nine tenths of the way take a tenth of a second, 1024 to a second
constexpr int32_t ROWS = 18, CELLS = 5, KNOTS = 2 * ROWS + 1;  // rings of slots from one end of the tube to the other, slots round a ring, and the places along it whose turn is known
constexpr int32_t FAR_ = 6656, SPAN = 8400;  // how far the lamp is from the wall, 256 to an LED. K1 takes it out to nearly three times that and in to a third of it, by as large a part with every click
constexpr int32_t LEAST = 5120;  // the light does not gather closer than this, 256 to an LED
constexpr int32_t LEAN[2] = {2086, 8800};  // how far the tube leans, 65536 to a turn, and how much K3 adds
constexpr int32_t OPEN[3] = {80, 470, 1920};  // how broad every slot is with K4 down and with it up, like CUT, and how long it is there, 2048 to all the way to the next
constexpr int32_t HANG[2][3] = {{5632, 1792, 1369}, {18432, 2816, 997}};  // where in front of the wall the lamp hangs, how far it sways, 256 to an LED, and how quickly, 65536 to a turn in a second
constexpr int32_t ROLL[3] = {4380, 900, 4800};  // which way across the wall the tube lies, how far it is pulled round by its own twist, and how far K3 swings it
constexpr int32_t TURN = 35036, TIE = 47, LOSS = 600;  // the end that is driven, 67108864 to a turn in a step, how stiff the tube is to a twist, 1024 to all of it at once, and how much of it dies away, 65536 to all
constexpr int32_t GRIP = 801000, SLACK = 80100, RUN = 171, CATCH_ = 50050;  // how much twist the brake holds, how much is left when it runs freely, how quickly it runs, 1024 to all of that in a step, and how slow it must be to be caught again
constexpr int32_t KNOCK[2] = {215000, 60};  // how quickly a tap turns the middle of the tube, 67108864 to a turn in a step, and for how many steps it does. However often it is tapped it goes no quicker
constexpr int32_t STEP = 8;  // 1024 to a second
constexpr int32_t CUT[3] = {317, 113, 36};  // half how much of its ring a slot takes up along the tube, 1024 to all
constexpr int32_t INK[7][4] = {{0, 0, 0, 0}, {13, 0, 26, 24}, {61, 16, 110, 50}, {122, 170, 200, 10}, {180, 255, 236, 90}, {238, 255, 253, 236}, {255, 255, 255, 246}};  // the light, from none to all of it

float nearK = 0.0f, cutK = 2.0f, leanK = 0.0f, openK = 0.06f;  // where the Lab opens them

static uint32_t tone_[257], seed_;
static int32_t k_[4], on_, part_, left_, time_, rest_, push_, slip_, pull_;
static int32_t q_[KNOTS], v_[KNOTS], turn_[KNOTS], more_[KNOTS], thin_[KNOTS];
static int32_t long_[ROWS * CELLS], broad_[ROWS], ring_[ROWS], start_[ROWS], hl_[ROWS * CELLS], ht_[ROWS], off_[ROWS];
static uint16_t hyp_[2049], atan_[2049], low_[2049], high_[2049], fall_[2048];
static uint8_t soft_[2048];
struct Row { int32_t w[W + 1], u[W + 1], t[W + 1], o[W + 1], f[W + 1]; };  // how far along the tube, how far round it, how many LEDs broad and how many long a slot is there, and how much light there is
static Row row_[3];

static inline int32_t least(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t most(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t mag(int32_t v) { return v < 0 ? -v : v; }
static inline int32_t wide(int64_t a, int64_t b, int32_t k) { return (int32_t)((a * b) >> k); }  // a product too large for 32 bits, and down again
static inline int32_t add(int32_t a, int32_t b) { return (int32_t)((uint32_t)a + (uint32_t)b); }  // the turning goes round and round, past 32 bits and on
static inline int32_t sub(int32_t a, int32_t b) { return (int32_t)((uint32_t)a - (uint32_t)b); }
static inline uint32_t mix(uint32_t h, uint32_t v) {
  h = (h ^ v) * 2654435761u, h ^= h >> 15, h *= 1274126177u;
  return h ^ (h >> 13);
}
static int32_t deal(int32_t n) {  // chance, from 0 to n - 1
  seed_ = mix(seed_, 5);
  return (int32_t)((((seed_ >> 8) & 65535) * (uint32_t)n) >> 16);
}
static int32_t root(uint32_t v) {
  uint32_t r = 0;
  for (uint32_t b = 32768; b; b >>= 1) if ((r + b) * (r + b) <= v) r += b;
  return (int32_t)r;
}
static int32_t sine(int32_t t) {  // 65536 to a turn, 16384 to one
  int32_t x = t & 16383;
  if (t & 16384) x = 16384 - x;
  const int32_t q = (x * x) >> 14, r = (x * (25733 - ((q * (10538 - ((q * 1189) >> 14))) >> 14))) >> 14;
  return t & 32768 ? -r : r;
}
static inline int32_t blend(int32_t a, int32_t b, int32_t t) { return a + (((b - a) * t) >> 12); }

static void tune() {  // how the slots are cut, as K2 stands, and how far they are open, as K4 does
  const int32_t q = k_[1] >> 5, k = k_[3] >> 4;  // 8192 at the top, and 4096 where it opens
  for (int32_t i = 0; i < ROWS; i++) {
    const int32_t t = q < 4096 ? q : q - 4096, h = q < 4096 ? blend(512, broad_[i], t) : blend(broad_[i], ring_[i], t);
    ht_[i] = k > 0 && h > OPEN[1] ? h : blend(h, OPEN[k < 0 ? 0 : 1], mag(k));
    off_[i] = (start_[i] * clip(q - 512, 0, 3584)) >> 12;  // they come apart first and then slide off round the tube
    for (int32_t j = i * CELLS; j < (i + 1) * CELLS; j++) {
      const int32_t l = q < 4096 ? blend(400, long_[j], t) : blend(long_[j], (j + 2 * i) % CELLS ? 2150 : 1200, t);  // and at the top a ring has one gap left in it
      hl_[j] = k > 0 && l < OPEN[2] ? blend(l, OPEN[2], k) : l;
    }
  }
}

static void step() {  // one end of the tube is driven and the other is held by a brake that slips
  constexpr int32_t E = KNOTS - 1;
  if (push_) {
    push_--;
    for (int32_t i = -4; i <= 4; i++) {
      const int32_t to = KNOCK[0] * (25 - i * i) / 25, at = E / 2 + i;
      if (v_[at] < to) v_[at] += (to - v_[at]) >> 2;
    }
  }
  int32_t was = q_[0];
  for (int32_t i = 1; i < E; i++) {
    const int32_t now = q_[i];
    v_[i] += ((sub(was, now) + sub(q_[i + 1], now)) * TIE) >> 10, v_[i] -= ((v_[i] - TURN) * LOSS) >> 16, was = now;
  }
  const int32_t pull = sub(q_[E - 1], q_[E]);
  if (!slip_ && pull > GRIP) slip_ = 1;
  if (slip_) {
    v_[E] = ((pull - SLACK) * RUN) >> 10;
    if (v_[E] < CATCH_) slip_ = 0;
  }
  if (!slip_) v_[E] = 0;
  v_[0] = TURN;
  for (int32_t i = 0; i <= E; i++) q_[i] = add(q_[i], v_[i]);
  pull_ += (((pull >> 4) - pull_) * 20) >> 10;
}

void setup() {
  seed_ = esp_random();
  on_ = part_ = left_ = push_ = slip_ = pull_ = 0, rest_ = 999;
  for (int32_t i = 0; i < 4; i++) k_[i] = 0;
  for (int32_t i = 0, a = 0; i <= 256; i++) {
    const int32_t v = least(255, i);
    while (a < 5 && v > INK[a + 1][0]) a++;
    const int32_t* const c = INK[a];
    const int32_t* const e = INK[a + 1];
    tone_[i] = 0;
    for (int32_t z = 1; z < 4; z++) tone_[i] |= (uint32_t)(c[z] + (e[z] - c[z]) * (v - c[0]) / (e[0] - c[0])) << (8 * z - 8);
  }
  // 2048 to one: how long the third side is when one is one and the other this, 16384 to one, the angle, 8192 to an eighth of a turn, and how far along the tube that is, 1024 to a ring of slots
  for (int32_t i = 0; i <= 2048; i++) hyp_[i] = (uint16_t)root((uint32_t)(4194304 + i * i) * 64);
  const auto turned = [](int32_t i) { const int32_t h = ((int32_t)hyp_[i] + hyp_[i + 1]) >> 1; return 1073741824 / ((h * h) >> 14); };
  int32_t all = 0, along = 0;
  for (int32_t i = 0; i < 2048; i++) all += turned(i);
  const int32_t eighth = 2147483647 / (all >> 13);
  all = 0;
  for (int32_t i = 0; i < 2048; i++) atan_[i] = (uint16_t)least(8192, wide(all, eighth, 31)), low_[i] = (uint16_t)wide(along, 1747627, 36), all += turned(i), along += 1073741824 / (((int32_t)hyp_[i] + hyp_[i + 1]) >> 1);
  atan_[2048] = (uint16_t)least(8192, wide(all, eighth, 31)), low_[2048] = high_[2048] = (uint16_t)wide(along, 1747627, 36);
  for (int32_t i = 2047; i >= 0; i--) {
    if (i > 300) along += 2147483647 / (((int32_t)hyp_[i] + hyp_[i + 1]) >> 1) * 2048 / (2 * i + 1);
    high_[i] = (uint16_t)least(20000, wide(along, 1747627, 36));
  }
  for (int32_t i = 0; i < 2048; i++) {  // 64 to as far out as the lamp is off the wall: how much light is left there, and how much sharper an edge is than it would be
    const int32_t r = root((uint32_t)(64 + i) * 1048576u), t = root((uint32_t)r * 65536u);  // 8192 and 23170 at the foot
    fall_[i] = (uint16_t)(1073741824 / r * 45 / t), soft_[i] = (uint8_t)(t * 64 / 23170);
  }
  for (int32_t i = 0; i < ROWS; i += 3) {  // of every three rings of slots one is broad, one is narrow and one is a thread
    const int32_t a = i == 9 ? 0 : deal(3), b = (a + 1 + deal(2)) % 3;  // and the one in front of the lamp is broad
    broad_[i] = CUT[a], broad_[i + 1] = CUT[b], broad_[i + 2] = CUT[3 - a - b];
  }
  for (int32_t i = 0; i < ROWS; i++) {
    ring_[i] = 62 + deal(200), start_[i] = deal(13107) - 6553;
    for (int32_t j = 0; j < CELLS; j++) long_[i * CELLS + j] = 860 + deal(1000);
  }
  time_ = deal(65536) * 16;
  for (int32_t i = 0; i < KNOTS; i++) q_[i] = 0, v_[i] = TURN;
  for (int32_t i = 1500 + deal(700); i > 0; i--) step();
}

void update(float dt, const InputFrame& input) {
  float* const knob[4] = {&nearK, &cutK, &leanK, &openK};
  part_ += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000) * 16;
  const int32_t t = part_ / 15625;  // 1024 to a second, however long the frames are
  part_ -= t * 15625, rest_ = least(999, rest_ + t), time_ = (time_ + t) & 67108863;
  bool moved = !on_;
  for (int32_t i = 0; i < 4; i++) {
    PFParams::apply(input, i, knob[i], LOW_[i], TOP_[i], (TOP_[i] - LOW_[i]) / 48.0f);
    const int32_t to = PFMath::ifloor((*knob[i] < LOW_[i] ? LOW_[i] : *knob[i] > TOP_[i] ? TOP_[i] : *knob[i]) * 65536.0f + 0.5f), d = to - k_[i];
    if (d) k_[i] = !on_ || mag(d) < 128 ? to : k_[i] + d * t / (t + GLIDE), moved = true;  // as the knobs stand when it starts
  }
  on_ = 1;
  if (moved) tune();
  if (input.btnPressed[1] && rest_ > 350) rest_ = 0, push_ = KNOCK[1];
  for (left_ += t; left_ >= STEP; left_ -= STEP) step();
}

void draw() {
  const int32_t a = k_[0] >> 4, b = k_[2] >> 4;
  const int32_t D = FAR_ * (SPAN - a) / (SPAN + a), R = most(D, LEAST);
  int32_t hang[2];
  for (int32_t i = 0; i < 2; i++) hang[i] = HANG[i][0] + ((HANG[i][1] * sine((int32_t)((((int64_t)time_ * HANG[i][2]) >> 10) + 16384 * i) & 65535)) >> 14);
  const int32_t roll = ROLL[0] + ((ROLL[1] * pull_) >> 15) + ((ROLL[2] * b) >> 12), lean = LEAN[0] + ((LEAN[1] * ((3 * b + ((b * b) >> 12)) >> 2)) >> 12);  // slowly at first, since the end of the tube comes from far away
  const int32_t cr = sine(roll + 16384), sr = sine(roll), cl = sine(lean + 16384), sl = sine(lean);
  for (int32_t i = 0; i < KNOTS; i++) turn_[i] = add(q_[i], (v_[i] * left_) >> 3) >> 10;
  for (int32_t i = 0; i < KNOTS; i++) {  // how much further round the next one is, and where the tube is twisted a slot lies aslant and is thinner for it
    more_[i] = (int16_t)(turn_[least(KNOTS - 1, i + 1)] - turn_[i]);
    const int32_t d = clip(more_[i] + more_[most(0, i - 1)], -16000, 16000), e = (d * 164) >> 10;  // 512 to as much round as along
    thin_[i] = 131072 / root((uint32_t)(262144 + e * e));
  }
  const int32_t per = 268435456 / ((R * R) >> 8), foot = (((D * D) >> 14) * per) >> 16;
  // in the tube's own three ways, across it, along it and from it to the wall, 65536 to an LED, and how much more of each two LEDs across are
  const int32_t side = -sr, ax = cr * 8, aa = (side * cl) >> 11, az = (-side * sl) >> 11;
  const auto half = [](Row* to, int32_t x, const Row* a, int32_t i, const Row* b, int32_t j) {
    to->w[x] = (a->w[i] + b->w[j]) >> 1, to->u[x] = a->u[i] + ((int16_t)(b->u[j] - a->u[i]) >> 1), to->t[x] = (a->t[i] + b->t[j]) >> 1, to->o[x] = (a->o[i] + b->o[j]) >> 1, to->f[x] = (a->f[i] + b->f[j]) >> 1;
  };
  const auto ask = [&](Row* to, int32_t y) {  // where the ray to every second LED of a row goes through the tube. What lies between is halfway between
    const int32_t dx = -hang[0], dy = 256 * y - hang[1], up = (dy * cr - dx * sr) >> 14;
    int32_t X = (dx * cr + dy * sr) >> 6, A = (up * cl + D * sl) >> 6, Z = (D * cl - up * sl) >> 6;
    for (int32_t x = 0; x <= W; x += 2, X += ax, A += aa, Z += az) {
      const int32_t px = mag(X) >> 10, pz = mag(Z) >> 10, pa = mag(A) >> 10, big = most(most(px, pz), 1), k = (least(px, pz) << 11) / big, r = (big * hyp_[k]) >> 14;
      const int32_t along = pa < r ? low_[(pa << 11) / r] : high_[(r << 11) / most(1, pa)], w = clip(9216 + (A < 0 ? -along : along), 0, 18431), n = w >> 9;
      const int32_t near = clip(((((r * r + pa * pa) >> 10) * per) >> 16) - foot, 0, 2047), g = (r * soft_[near]) >> 6;
      int32_t u = px <= pz ? atan_[k] : 16384 - atan_[k];
      if (Z < 0) u = 32768 - u;
      if (X < 0) u = -u;
      to->w[x] = w, to->u[x] = u + turn_[n] + ((more_[n] * (w & 511)) >> 9), to->t[x] = (g * 77) >> 10, to->o[x] = (g * thin_[n] * 80) >> 18, to->f[x] = fall_[near];
    }
    for (int32_t x = 1; x < W; x += 2) half(to, x, to, x - 1, to, x + 1);
  };
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  PFCanvas::clear();
  Row *one = row_, *two = row_ + 1, *const mid = row_ + 2;
  ask(two, 0);
  for (int32_t y = 0; y < H; y++) {
    const Row* now = two;
    if (y & 1) {
      Row* const was = one;
      one = two, two = was, ask(two, y + 1), now = mid;
      for (int32_t x = 0; x < W; x++) half(mid, x, one, x, two, x);
    }
    for (int32_t x = 0; x < W; x++) {
      const int32_t w = now->w[x];
      if (w < 512 || w >= 17920) continue;
      const int32_t j = w >> 10, h = ht_[j], gt = now->t[x], go = now->o[x];  // how much of the LED lies in the slot, 256 to all of it. A slot narrower than two LEDs is dimmer for it, and a gap narrower than one is less dark
      const int32_t t = most(least(least(256, (h * gt) >> 6), (((h - mag((w & 1023) - 512)) * gt) >> 6) + 128), 256 - (((512 - h) * gt) >> 5));
      if (t <= 0) continue;
      const int32_t cell = ((now->u[x] + off_[j]) & 65535) * CELLS, l = hl_[j * CELLS + (cell >> 16)];
      const int32_t o = most(least(least(256, (l * go) >> 6), (((l - mag(((cell & 65535) >> 4) - 2048)) * go) >> 6) + 128), 256 - ((most(0, 2048 - l) * go) >> 5));
      if (o <= 0) continue;
      const uint32_t c = tone_[(((t * o) >> 8) * now->f[x]) >> 8];
      if (c) PFCanvas::setPixel(x, y, (uint8_t)c, (uint8_t)(c >> 8), (uint8_t)(c >> 16));
    }
  }
  PFCanvas::present();
}
}  // namespace Gnomonic
