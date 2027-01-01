// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Kinematic Wave
// Author:  patternflow-lab
// Lineage: original, pattern round 816, sheet 818. Grains that only fall, in
//          masses that climb, as in floods and traffic. From memory
// Twin:    incoming/pattern-study/patterns/kinematic-wave.js (the JavaScript is the source of truth)
//
// The device's copy of Kinematic Wave, in the form Pattern Lab's C++ export writes: one
// namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it into
// Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Sixty-four lanes of fifty-four grains, a hundred and eight with K4 up,
// each held once a frame against the one below it in its own lane and nothing
// else. They lie in the order they stand in, so nothing is sorted or searched.
// A veil stops at the first thing it meets that is as bright. Then one look
// into the lanes for every LED. The grains are 42 KB from PFMem in setup(),
// and the lanes as drawn and the tables are static, 12 KB.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace KinematicWave {
const char* NAME = "Kinematic Wave";
const char* const KNOB_LABELS[4] = {"Linger", "Gather", "Near", "Load"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = FRAME_W, H = FRAME_H, N = 112, ALL = 32768;  // how many lanes there are, how long each is, how many grains it has room for, and its length, 256 to an LED. What leaves it at the foot comes in at the head
constexpr float LOW_[4] = {-1.0f, 0.0f, 0.0f, -1.0f}, TOP_[4] = {1.0f, 2.0f, 1.0f, 1.0f};  // where the four knobs end
constexpr int32_t GLIDE = 41;  // the picture goes from one step of a knob to the next. It sets off in the frame the knob moves and nine tenths of the way take a tenth of a second, 1024 to a second
constexpr int32_t ONE = 256;  // a grain, from its head to its foot
constexpr int32_t PULL = 6720, FAST = 4352;  // how hard they are pulled and how fast they fall at most, 64 to an LED a second
constexpr int32_t SLAB[3] = {26, 6, 5}, LETS = 60;  // how many grains come off at once, by how many that goes up and down and how slowly, and how long it is from one slab to the next for every grain in it, 1024 to a second
constexpr int32_t SWEEP = 1024;  // how much later the next lane lets go, 65536 to the time between two slabs
constexpr int32_t SHOCK = 6;  // how long the heat takes to go from one grain of a slab to the next when it lands, 512 to a second. Each waits up to an eighth of a second more by itself
constexpr int32_t HOLDS = 4, WIDE[2] = {26, 6}, LASTS[2] = {2600, 1600}, REST[2] = {2400, 1500}, TILT[2] = {-240, 160};  // the holds nobody sees: how many at most, half of how many lanes each takes, how long one lasts, how long it is to the next, and how far it goes down from one lane to the next, 256 to an LED
constexpr int32_t MANY[3] = {18, 54, 108};  // how many grains a lane has with K4 down, in the middle and up
constexpr int32_t AGE = 48;  // when many are to come at once, how much older each is than the next, 1024 to a second
constexpr int32_t APART = 22, SLIDE = 12;  // how far a lane slides along itself with K2 down, in LEDs, and how far all of them do
constexpr int32_t TRAIL[3] = {0, 70, 900};  // how long the veil is that a falling grain draws after it with K1 down, in the middle and up, as the time it would take to fall that far, 1024 to a second
constexpr int32_t STAYS[3] = {112, 672, 2688};  // how long what has landed stays hot with K1 down, in the middle and up, as the time it takes to lose a fortieth of its heat, 16384 to a second
constexpr int32_t SPLIT = 5;  // how often a lane slides with the one before it, in eighths
constexpr int32_t PUSH[2] = {12, -5};  // how far all of it goes along the lanes while K1 and K4 go from the middle to an end, in LEDs
constexpr int32_t LEAN[2] = {9000, -8400}, OVER = 4000, STAND = -6000, BEND = 36, STIFF = 230;  // how far the lanes lean with K3 down and up, how much further K1 takes them and how far K2 down stands them up, and how they bend, 16384 to an LED for every one further down, and how much less of that K3 does with K2 down, 256 to all
constexpr int32_t CLOSE = 36000, EYE[2] = {28, 70};  // how much of the panel K3 leaves when it is up, 65536 to all, and the place it goes to
constexpr int32_t OWN[2] = {238, 34};  // no two of them cool alike: how fast the slowest does, and how much faster the fastest, 256 to that
constexpr int32_t KNOCK[3] = {1, 220, 72};  // how wide the ring is when the knob is hit, how fast it goes and where it ends, in LEDs
constexpr int32_t SOON = 4096;  // how long after it the first of them goes, 65536 to the time between two slabs
constexpr int32_t INK[5][3] = {{30, 0, 32}, {112, 16, 76}, {228, 76, 96}, {255, 168, 138}, {255, 232, 206}}, FALL[3] = {0, 84, 96};  // a grain that lies, from cold to hot, and one that falls

float lingerK = 0.0f, gatherK = 2.0f, nearK = 0.0f, loadK = 0.06f;  // where the Lab opens them

struct Hold { int32_t x, y, wide, lean, left; };
struct Grains {  // of every grain where it is, how long it has lain, or less than nothing if it falls, and then how fast, how many of its slab are still above it, or how long until the heat reaches it, and its own light
  int16_t y[W * N], a[W * N];
  uint8_t q[W * N], g[W * N];
};
static Grains* keep_ = nullptr;
static Hold hold_[HOLDS];
static uint8_t b_[W * H];
static uint32_t ink_[256], seed_;
static int32_t n_[W], fed_[W], own_[W], off_[W], ease_[256];  // of every lane how many there are in it, and where the last one came or went
static int32_t k_[4], to_, on_, part_, next_, clock_, beat_, cold_, ring_, rx_, ry_, mx_, my_;

static inline int32_t least(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t most(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t mag(int32_t v) { return v < 0 ? -v : v; }
static int32_t deal(int32_t n) {  // chance, from 0 to n - 1
  uint32_t h = (seed_ ^ 5) * 2654435761u;
  h ^= h >> 15, h *= 1274126177u, h ^= h >> 13, seed_ = h;
  return (int32_t)((((h >> 8) & 65535) * (uint32_t)n) >> 16);
}
static int32_t sine(int32_t t) {  // 65536 to a turn, 16384 to one
  int32_t x = t & 16383;
  if (t & 16384) x = 16384 - x;
  const int32_t q = (x * x) >> 14, r = (x * (25733 - ((q * (10538 - ((q * 1189) >> 14))) >> 14))) >> 14;
  return t & 32768 ? -r : r;
}
static int32_t way(const int32_t (&v)[3], int32_t k) {  // what a knob says, between what it says down, in the middle and up
  return k < 65536 ? v[0] + (((v[1] - v[0]) * (k >> 4)) >> 12) : v[1] + (((v[2] - v[1]) * ((k - 65536) >> 4)) >> 12);
}
static uint32_t tone(int32_t i, int32_t cold) {  // the lower half is what falls, and the upper what lies
  const int32_t f = i & 127, j = least(3, f >> 5), g = (f - j * 32) * 8, dim = j ? 256 : cold + (((256 - cold) * ((g * g) >> 8)) >> 8);
  uint32_t all = 0;
  for (int32_t z = 0; z < 3; z++) all |= (uint32_t)(i < 128 ? FALL[z] * f / 127 : ((INK[j][z] + (((INK[j + 1][z] - INK[j][z]) * g) >> 8)) * dim) >> 8) << (8 * z);
  return all;
}

template <typename V> static inline void shift(V* v, int32_t to, int32_t from, int32_t end) { memmove(v + to, v + from, (end - from) * sizeof(V)); }

static void load(Grains& s, int32_t x, int32_t want, int32_t goal) {  // grains come to a head with room above it, or go from there, and it is the one nearest to where the lane before has just done so
  const int32_t o = x * N, near = fed_[(x + W - 1) & (W - 1)];
  for (int32_t tries = 0; n_[x] != want && tries < 12; tries++) {
    const int32_t n = n_[x];
    int32_t b = 0, best = -ALL;
    for (int32_t i = 0; i < n; i++) {
      const int32_t room = n > 1 ? (s.y[o + i] - s.y[o + (i ? i - 1 : n - 1)]) & (ALL - 1) : ALL;
      if (room <= 2 * ONE) continue;
      const int32_t good = 2 * least(room, 24 * ONE) + (s.a[o + i] < 0 ? 0 : ALL) - mag(((s.y[o + i] - near + ALL / 2) & (ALL - 1)) - ALL / 2);  // rather something that lies
      if (good > best) best = good, b = i;
    }
    if (best == -ALL) return;
    const int32_t i = o + b;
    fed_[x] = s.y[i];
    if (n < want) {
      shift(s.y, i + 1, i, o + n), shift(s.a, i + 1, i, o + n), shift(s.q, i + 1, i, o + n), shift(s.g, i + 1, i, o + n);
      s.y[i] = (int16_t)((s.y[i + 1] - ONE) & (ALL - 1)), s.a[i] = (int16_t)(s.a[i + 1] < 0 ? s.a[i + 1] : most(0, goal - n - 1) * AGE), s.q[i] = s.a[i] < 0 ? 1 : 0, s.g[i] = (uint8_t)deal(256), n_[x]++;
    } else {
      shift(s.y, i, i + 1, o + n), shift(s.a, i, i + 1, o + n), shift(s.q, i, i + 1, o + n), shift(s.g, i, i + 1, o + n);
      n_[x]--;
    }
  }
}

static int32_t heaped(int32_t k4) {  // how many grains K4 wants in a lane, 64 to one
  const int32_t few = k4 >> 4;
  return k4 < 65536 ? MANY[0] * 64 + (((MANY[1] - MANY[0]) * ((few * (6144 - (few >> 1))) >> 12)) >> 6) : MANY[1] * 64 + (((MANY[2] - MANY[1]) * ((k4 - 65536) >> 4)) >> 6);
}

static void step(Grains& s, int32_t t) {
  clock_ = (clock_ + t) & 0x3fffffff, next_ -= t;
  const int32_t slab = SLAB[0] + ((SLAB[1] * sine((int32_t)(((uint32_t)clock_ * (uint32_t)SLAB[2]) & 65535)) + 8192) >> 14), beat = 65536 * t / (LETS * slab);
  beat_ = (beat_ + beat) & 65535;
  for (Hold& h : hold_) {
    h.left = most(0, h.left - t);
    if (h.left || next_ > 0) continue;
    next_ = REST[0] + deal(REST[1]);
    h.x = deal(W), h.y = deal(ALL), h.wide = WIDE[0] + deal(WIDE[1] + 1), h.lean = TILT[0] + deal(TILT[1]), h.left = LASTS[0] + deal(LASTS[1]);
  }
  const int32_t many = heaped(k_[3]), goal = heaped(to_);
  const int32_t was = ring_, now = was ? was + KNOCK[1] * 16 * t / 64 : 0;  // 256 to an LED
  for (int32_t x = 0; x < W; x++) {
    const int32_t want = (many + ((x * 37) & 63)) >> 6, o = x * N;
    if (n_[x] != want) load(s, x, want, (goal + ((x * 37) & 63)) >> 6);
    const int32_t n = n_[x];
    const bool lets = ((beat_ + x * SWEEP) & 65535) < beat;
    int32_t at[HOLDS], holds = 0;
    for (const Hold& h : hold_) {
      const int32_t d = ((x - h.x + 32) & 63) - 32;
      if (h.left && mag(d) < h.wide) at[holds++] = (h.y + d * h.lean) & (ALL - 1);
    }
    const int32_t over = mag(((x - rx_ + 32) & 63) - 32) * 384;
    for (int32_t i = n - 1; i >= 0; i--) {  // from the foot up, so that each knows what the one below it has done
      const int32_t e = o + i, j = i + 1 < n ? e + 1 : o, y = s.y[e], a = s.a[e], gap = n > 1 ? (s.y[j] - y) & (ALL - 1) : ALL;
      if (a >= 0) {
        if (s.q[e]) s.q[e] = (uint8_t)most(0, s.q[e] - ((t + 1) >> 1));
        else s.a[e] = (int16_t)least(32000, a + t);
        int32_t goes = 0;
        if (now) {
          const int32_t d = mag(((y - ry_ + ALL / 2) & (ALL - 1)) - ALL / 2) + over;
          if (d >= was && d < now) s.a[e] = 0;
        }
        if (gap < ONE + 8) continue;
        const bool after = s.a[j] < 0 && s.q[j] > 1;
        if (after && s.a[j] > -1440 && gap < 3 * ONE) goes = s.q[j] - 1;
        else if (lets) goes = slab;
        if (!goes) continue;
        bool held = false;
        for (int32_t h = 0; h < holds; h++) if (((at[h] - y) & (ALL - 1)) < ONE) held = true;
        if (held) continue;
        if (s.a[j] < 0 && goes == s.q[j] - 1) s.y[e] = (int16_t)((s.y[j] - ONE) & (ALL - 1)), s.a[e] = s.a[j];
        else s.a[e] = -48;
        s.q[e] = (uint8_t)goes;
      } else {
        int32_t v = least(FAST, -a + ((PULL * t) >> 10)), d = (v * t) >> 8;
        bool stop = false;
        const int32_t room = gap - ONE;
        if (d >= room) {
          d = most(0, room);
          if (s.a[j] >= 0) stop = true;
          else v = least(v, -s.a[j]);
        }
        for (int32_t h = 0; h < holds; h++) {
          const int32_t to = (at[h] - y) & (ALL - 1);
          if (to <= d) d = to, stop = true;
        }
        s.y[e] = (int16_t)((y + d) & (ALL - 1));
        if (stop) s.a[e] = 0, s.q[e] = (uint8_t)least(255, most(0, slab - s.q[e]) * SHOCK + (s.g[e] >> 2));
        else s.a[e] = (int16_t)-most(1, v);
      }
    }
  }
  ring_ = now > KNOCK[2] * 256 ? 0 : now;
}

static void begin(Grains& s) {  // three masses, and then it runs for a while before anyone looks
  const int32_t many = heaped(k_[3]);
  int32_t at[3], lean[3];
  at[0] = deal(ALL);
  for (int32_t m = 0; m < 3; m++) lean[m] = TILT[0] + deal(TILT[1]);
  at[1] = at[0] + 9000 + deal(4000), at[2] = at[1] + 9000 + deal(4000);
  for (int32_t x = 0; x < W; x++) {
    const int32_t n = n_[x] = (many + ((x * 37) & 63)) >> 6;
    for (int32_t i = 0; i < n; i++) {
      const int32_t m = i * 3 / n, up = (m + 1) * n / 3 - 1 - i, o = x * N + i;
      s.y[o] = (int16_t)((at[m] + (x - 32) * lean[m] - up * ONE) & (ALL - 1)), s.a[o] = (int16_t)deal(2000), s.g[o] = (uint8_t)deal(256);
    }
  }
  for (int32_t i = 0; i < 160; i++) step(s, 48);
}

static void knock(const Grains& s) {  // from a grain near the middle of the panel
  rx_ = (mx_ + deal(24) + W - 12) & (W - 1);
  const int32_t to = my_ + deal(40 * ONE) - 20 * ONE;
  int32_t best = ALL;
  for (int32_t i = rx_ * N; i < rx_ * N + n_[rx_]; i++) {
    const int32_t d = mag(((s.y[i] - to + ALL / 2) & (ALL - 1)) - ALL / 2);
    if (d < best) best = d, ry_ = s.y[i];
  }
  ring_ = KNOCK[0] * 256, beat_ = (65536 - rx_ * SWEEP - SOON) & 65535;  // and the next slabs come off from there on
}

void setup() {
  if (!keep_) keep_ = (Grains*)PFMem::alloc(sizeof(Grains));
  if (!keep_) return;
  Grains& s = *keep_;
  seed_ = esp_random();
  to_ = on_ = part_ = next_ = clock_ = beat_ = ring_ = rx_ = ry_ = mx_ = my_ = 0, cold_ = 256;
  k_[0] = 65536, k_[1] = 131072, k_[2] = 0, k_[3] = 69468;
  memset(hold_, 0, sizeof(hold_)), memset(n_, 0, sizeof(n_)), memset(fed_, 0, sizeof(fed_)), memset(s.q, 0, sizeof(s.q));
  for (int32_t i = 0, e = 4096 << 8; i < 256; i++) ease_[i] = e >> 8, e -= e * 3 / 128;
  for (int32_t i = 0; i < 256; i++) ink_[i] = tone(i, 256);
  for (int32_t x = 0; x < W; x++) own_[x] = x && deal(8) < SPLIT ? own_[x - 1] : deal(2 * APART + 1) - APART;
}

void update(float dt, const InputFrame& input) {
  if (!keep_) return;
  float* const knob[4] = {&lingerK, &gatherK, &nearK, &loadK};
  part_ += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000) * 16;
  const int32_t t = part_ / 15625;  // 1024 to a second
  part_ -= t * 15625;
  for (int32_t i = 0; i < 4; i++) {
    PFParams::apply(input, i, knob[i], LOW_[i], TOP_[i], (TOP_[i] - LOW_[i]) / 48.0f);
    const int32_t to = PFMath::ifloor(((*knob[i] < LOW_[i] ? LOW_[i] : *knob[i] > TOP_[i] ? TOP_[i] : *knob[i]) - LOW_[i]) * 65536.0f + 0.5f), d = to - k_[i];
    if (i == 3) to_ = to;
    if (d) k_[i] = !on_ || mag(d) < 128 ? to : k_[i] + d * t / (t + GLIDE);
  }
  if (!on_) begin(*keep_);
  on_ = 1;
  if (input.btnPressed[2]) knock(*keep_);
  for (int32_t n = (t + 19) / 20, left = t; n > 0; n--) {
    const int32_t d = left / n;
    left -= d, step(*keep_, d);
  }
}

static void fill(const Grains& s) {  // every lane as it stands, before it is slid and leant
  const int32_t trail = way(TRAIL, k_[0]), cools = 1048576 / way(STAYS, k_[0]), cold = least(256, k_[0] >> 8);
  if (cold != cold_) for (int32_t i = 128; i < 160; i++) ink_[i] = tone(i, cold);
  cold_ = cold;
  memset(b_, 0, sizeof(b_));
  for (int32_t x = 0; x < W; x++) {
    uint8_t* const to = b_ + x * H;
    for (int32_t i = x * N, end = i + n_[x]; i < end; i++) {
      const int32_t y = s.y[i] >> 8, a = s.a[i];
      if (a < 0 || s.q[i]) {  // it leaves a veil behind it as it falls
        const int32_t far = a < 0 ? (-a * trail) >> 16 : 0, top = a < 0 ? 64 + least(63, -a >> 4) : 127;
        for (int32_t z = 0; z <= far; z++) {
          uint8_t& p = to[(y - z) & (H - 1)];
          const int32_t l = top - top * z / (far + 1);
          if (z && p >= l) break;
          p = (uint8_t)l;
        }
      } else to[y] = (uint8_t)(134 + ((ease_[least(255, (((a * cools) >> 16) * (OWN[0] + ((OWN[1] * s.g[i]) >> 8))) >> 8)] * 121) >> 12));
    }
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (keep_) {
    fill(*keep_);
    const int32_t k2 = (131072 - k_[1]) >> 5, k3 = k_[2] >> 4, loose = (k2 * (1434 + ((k2 * 2662) >> 12))) >> 12, close = 65536 - (((65536 - CLOSE) * k3) >> 12);
    const int32_t lean = LEAN[0] + (((LEAN[1] - LEAN[0]) * ((k3 * (4096 - ((loose * STIFF) >> 8))) >> 12)) >> 12) + (((k_[0] - 65536) * OVER) >> 16) + ((k2 * STAND) >> 12);
    const int32_t push = ((k_[0] - 65536) * PUSH[0] + (k_[3] - 65536) * PUSH[1]) >> 8;
    int32_t across[W];
    for (int32_t x = 0; x < W; x++) across[x] = (((2 * (x - EYE[0]) + 1) * close) >> 9) + EYE[0] * 256, off_[x] = ((own_[x] * loose + SLIDE * k2) >> 4) + push + mag(x - 32) * 7 - 112;  // the lanes do not all go on to the next LED at once
    for (int32_t y = 0; y < H; y++) {
      const int32_t far = ((2 * (y - EYE[1]) + 1) * close) >> 9, at = far + EYE[1] * 256, bow = (at >> 4) - 640, lies = (lean * far + BEND * bow * bow) >> 14;  // 256 to an LED
      for (int32_t x = 0; x < W; x++) {
        const int32_t l = ((across[x] - lies) >> 8) & (W - 1);
        const int32_t r = at + off_[l];
        const uint32_t v = ink_[b_[l * H + ((r >> 8) & (H - 1))]];
        if (x == 32 && y == 64) mx_ = l, my_ = r & (ALL - 1);
        PFCanvas::setPixel(x, y, (uint8_t)v, (uint8_t)(v >> 8), (uint8_t)(v >> 16));
      }
    }
  }
  PFCanvas::present();
}
}  // namespace KinematicWave
