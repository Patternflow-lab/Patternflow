// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Interlace
// Author:  patternflow-lab
// Lineage: original, pattern round 834, sheet 836. Interlaced scan, and a chain
//          of pendulums, the sine-Gordon equation. From memory
// Twin:    incoming/pattern-study/patterns/interlace.js (the JavaScript is the source of truth)
//
// The device's copy of Interlace, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. All strips swing alike, so there is one chain of 136 pendulums for the
// panel, carried on every 8 ms. What only depends on how far an LED is from the
// point the bands come from is worked out once a frame for every half LED of
// that way: how the strips lie there in both pictures, how many bands there are
// to an LED, and the colours. An LED then needs one product for where in a band
// it is, and a division only where an edge runs through it. No floats in the
// drawing. 27.3 KB of statics, most of it the last two seconds of the chain, no
// PFMem.
//
// Buttons: K3 tap throws the two pictures apart. In the frame it is pressed they begin to part, each to its own side, and a fifth of a second later they lie half a band from each other, so that there is no light left that both of them show and the whole fan is violet and vermilion. Then they slide back, and two thirds of a second after the tap they lie as they did. Tapped again at once they part less.
// Knob 1: Late. How far the odd lines are behind. At the bottom not at all, and there is no colour but the light itself, from violet far off to ivory in front. On the way up a rim opens on both sides of every band that moves, violet where it goes and vermilion where it was. At the top they are more than a second behind, a twist has gone by before the other picture has even seen it come, and the two colours take most of the panel.
// Knob 2: Throw. How many bands a twist pushes the strips aside. Down here it is a quarter of one, the strips are nearly straight and a twist is only a shiver that runs down them. Where it opens it is half a band, and light and dark change places. On the way up the bands are laid over in folds, more and steeper ones, and at the top a twist pushes them more than a whole band over.
// Knob 3: From. Where the bands come from. In the middle it is a point above the top left corner. On the way down it goes round to the left edge and they run across the panel, and on the way up it goes over the top to the right, and they come down from there.
// Knob 4: Bands. How many there are. Down here one or two fill the panel, and a twist is as large as the panel too. On the way up more and more of them come in from the sides, and at the top there are more than a dozen, as thin as a line far off.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace Interlace {
const char* NAME = "Interlace";
const char* const KNOB_LABELS[4] = {"Late", "Throw", "From", "Bands"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

// How many pendulums there are in a strip from the near end to the far one, how many milliseconds they are carried on at once, how many pictures of them are kept, every fourth, and how many half LEDs it is from the point they come from to the farthest corner.
constexpr int32_t W = FRAME_W, H = FRAME_H, N = 136, TICK = 8, KEPT = 40, D = 360;
constexpr float LOW_[4] = {-1.0f, 0.5f, -1.0f, -1.0f}, HIGH_[4] = {1.0f, 4.5f, 1.0f, 1.0f};
// The lines of now, the lines of a while ago, and what both of them show, far off and near.
constexpr int32_t INK[4][3] = {{70, 0, 255}, {255, 64, 0}, {160, 80, 255}, {255, 238, 232}};
// How many milliseconds the one picture is behind the other: 455 in the middle of K1, and 1120 at its top.
constexpr int32_t LATE[2] = {350, 105};
// How hard a pendulum is held by its two neighbours, 65536 to one, how hard it is pulled back to the nearest half turn, 2^24 to a half turn, and what slows it, everywhere, at the near end, where the twists have to run out, and against its neighbours.
constexpr int32_t TIE = 3775, PULL = 10937, DRAG[3] = {26, 786, 400};
// How fast the far end is wound on, how many milliseconds lie between two half turns, at the least and how many more, and how often it is wound back instead, 65536 to always.
constexpr int32_t WIND = 3277, GAP[2] = {1100, 1500}, BACK = 16384;
// Where the bands come from: how far round from straight above, in the middle of K3, and how much more at its ends, 65536 to a full turn, and how much of that they lean. How far from the middle of the panel, 256 to an LED, and how much nearer from the side. And how far that point swings, and how far they lean with it.
constexpr int32_t TURN[3] = {-4400, 9900, 52400}, R[2] = {22000, 6600}, SWAY[2] = {512, 520};
// How many pendulums there are to an LED where the strips are one LED away from that point. How many bands there are to as many LEDs as it is away from it, 65536 to one, and how many times two as few at the bottom of K4 and as many at its top, 65536 to once.
constexpr int32_t DEEP = 1800, RATE = 105700, FINE[2] = {58000, 65536};
// How fast the bands slide, 2^32 to a band in a millisecond, a thousandth of it, and how fast the point swings, 2^32 to a round.
constexpr int32_t PACE[4] = {193, 211910, 157220, 129877};
constexpr int32_t THICK[2] = {71, 103};  // from which row on a line is twice as thick, and twice as thick again
constexpr int32_t SLANT = 110;  // how much later a twist gets to the one side of the strips than to the other, 256 to as many LEDs along them as across
// How far a tap throws each picture, 65536 to a band, for how many milliseconds, how soon it is there and how soon it is back, and how long until it has all its strength again.
constexpr int32_t KICK = 16384, PUSH = 190, SOON[2] = {42, 62}, REST = 1500;

float lateK = 0.0f, throwK = 2.0f, fromK = 0.0f, bandsK = 0.06f;  // where the Lab opens them

static int32_t at_[4], on_, part_, rem_, tick_, head_, wait_, kick_, lead_, aim_, hold_, rest_;
static uint32_t seed_, ph_[4], wind_, goal_;
static int32_t p_[N], v_[N];  // the pendulums, 2^24 to a half turn. They go round and round, and so do the numbers
static int16_t past_[KEPT * N];
static int32_t hung_[2][N], lies_[2][D], rate_[D], lie_[D];
static int32_t bent_[2][D / 8 + 2];  // how much the twists can change from one LED to the next, for every eight of those half LEDs and the eight on either side
static uint8_t ink_[D][9];

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t mag(int32_t v) { return v < 0 ? -v : v; }
static inline int32_t least(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t most(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t mul(int32_t a, int32_t b, int32_t n) { return (int32_t)(((int64_t)a * b) >> n); }
static inline int32_t add(int32_t a, int32_t b) { return (int32_t)((uint32_t)a + (uint32_t)b); }
static inline int32_t from(int32_t a, int32_t b) { return (int32_t)((uint32_t)b - (uint32_t)a); }  // the way from a to b, the short way round

static int32_t deal(int32_t n) {  // chance, from 0 to n - 1
  uint32_t h = (seed_ ^ 5u) * 2654435761u;
  h ^= h >> 15, h *= 1274126177u, h ^= h >> 13, seed_ = h;
  return (int32_t)(((h >> 16) * (uint32_t)n) >> 16);
}
static int32_t sine(int32_t p) {  // 65536 to a full turn, 16384 to one
  const int32_t half = p & 32767, t = half > 16384 ? 32768 - half : half, u = (t * t) >> 14;
  const int32_t v = least((t * (25733 + ((u * (((u * 1191) >> 14) - 10539)) >> 14))) >> 14, 16384);
  return p & 32768 ? -v : v;
}
static inline int32_t wave(int32_t i) { return sine((int32_t)(ph_[i] >> 16)); }

static void swing() {  // one tick of the pendulums
  wait_ -= TICK;
  if (wait_ <= 0) {
    goal_ += deal(65536) < BACK ? (uint32_t)-16777216 : 16777216u;
    wait_ += GAP[0] + deal(GAP[1]);
  }
  wind_ += (uint32_t)mul((int32_t)(goal_ - wind_), WIND, 16), p_[N - 1] = (int32_t)wind_;
  for (int32_t i = 0; i < N - 1; i++) {
    const int32_t tie = from(p_[i], p_[i ? i - 1 : 0]) + from(p_[i], p_[i + 1]);
    v_[i] += mul(tie, TIE, 16) - ((PULL * sine(p_[i] >> 8)) >> 14) - mul(v_[i], DRAG[0] + most(5 - i, 0) * DRAG[1], 16);
  }
  int32_t was = v_[0];
  for (int32_t i = 0; i < N - 1; i++) {  // a neighbour that swings faster takes them along, or the twists would leave ripples behind
    const int32_t mine = v_[i];
    v_[i] += mul(was + v_[least(i + 1, N - 2)] - 2 * mine, DRAG[2], 16), was = mine, p_[i] = add(p_[i], v_[i]);
  }
  tick_ = (tick_ + 1) & 3;
  if (tick_) return;
  head_ = (head_ + 1) % KEPT;
  for (int32_t i = 0; i < N; i++) past_[head_ * N + i] = (int16_t)(p_[i] >> 9);
}
static void then(int32_t k, int32_t ago, int32_t far) {  // how they hung that many milliseconds ago, 32768 to a half turn, and every half turn between one and the near end counts for so many, 65536 to one
  const int32_t a = ago + TICK - rem_ - tick_ * TICK, n = a >> 5;
  const int16_t *const young = past_ + ((head_ - n + KEPT) % KEPT) * N, *const old = past_ + ((head_ - n - 1 + KEPT) % KEPT) * N;
  const int32_t f = a < 0 ? (a + tick_ * TICK) * 32 / (tick_ * TICK) : a & 31;  // since the last one was kept they have moved on
  for (int32_t i = 0, was = 0, sum = 0, near = 0; i < N; i++) {
    const int32_t x = a < 0 ? p_[i] >> 9 : young[i], hangs = x + (((int16_t)(old[i] - x) * f) >> 5);
    if (i) sum += (int16_t)(hangs - was);
    else near = hangs;
    was = hangs, hung_[k][i] = near + mul(sum, far, 16);
  }
}

void setup() {
  seed_ = esp_random();
  on_ = part_ = rem_ = tick_ = head_ = kick_ = lead_ = aim_ = hold_ = 0, wind_ = goal_ = 0, wait_ = 300, rest_ = REST;
  for (int32_t i = 0; i < N; i++) p_[i] = v_[i] = 0;
  for (int32_t i = 0; i < KEPT * N; i++) past_[i] = 0;
  for (int32_t i = 0; i < 4; i++) at_[i] = 0, ph_[i] = (uint32_t)deal(65536) << 16;
  for (int32_t n = 0; n < 1200; n++) swing();
  for (int32_t i = 16; i < D; i++) {  // which pendulum is that far from the point they come from, 256 to one, and how bright it is there
    lie_[i] = clip(DEEP * 512 / i - 1792, 256, (N - 3) * 256);
    const int32_t x = clip((i - 20) * 256 / 130, 0, 256), dim = (x * (768 - x)) >> 9, near = clip((i - 40) * 256 / 180, 0, 256);
    for (int32_t j = 0; j < 3; j++) ink_[i][j] = (uint8_t)((INK[0][j] * dim) >> 8), ink_[i][3 + j] = (uint8_t)((INK[1][j] * dim) >> 8), ink_[i][6 + j] = (uint8_t)(((INK[2][j] * 256 + (INK[3][j] - INK[2][j]) * near) * dim) >> 16);
  }
}

void update(float dt, const InputFrame& input) {
  float* const knob[4] = {&lateK, &throwK, &fromK, &bandsK};
  part_ += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  const int32_t ms = part_ / 1000;
  part_ -= ms * 1000;
  for (int32_t i = 0; i < 4; i++) {
    PFParams::apply(input, i, knob[i], LOW_[i], HIGH_[i], (HIGH_[i] - LOW_[i]) / 48.0f);
    const int32_t to = PFMath::ifloor(*knob[i] * 65536.0f + 0.5f), d = to - at_[i];
    at_[i] = !on_ || mag(d) < 128 ? to : at_[i] + d * ms / (ms + 40);
  }
  on_ = 1;
  for (int32_t i = 0; i < 4; i++) ph_[i] += (uint32_t)(PACE[i] * (i ? 1 : 1000) * ms);
  for (rem_ += ms; rem_ >= TICK; rem_ -= TICK) swing();
  rest_ = least(rest_ + ms, REST);
  if (input.btnPressed[2]) aim_ = kick_ + (KICK - kick_) * rest_ / REST, hold_ = PUSH, rest_ = 0;
  const int32_t to = hold_ > 0 ? aim_ : 0, soon = ms + SOON[hold_ > 0 ? 0 : 1], lead = to - lead_;
  lead_ = mag(lead) < 24 ? to : lead_ + lead * ms / soon;
  const int32_t d = lead_ - kick_;
  kick_ = mag(d) < 24 ? lead_ : kick_ + d * ms / soon, hold_ = most(hold_ - ms, 0);
}

static void lay(int32_t k) {  // the bands of one of the two pictures, by how far it is from the point they come from
  for (int32_t i = 16; i < D; i++) {
    const int32_t f = lie_[i] & 255;
    const int32_t* const h = hung_[k] + (lie_[i] >> 8);
    const int32_t b = h[0], a = h[-1] - b, c = h[1] - b, d = h[2] - b;
    lies_[k][i] = b + ((f * (c - a + ((f * (2 * a + 4 * c - d + ((f * (d - a - 3 * c)) >> 8))) >> 8))) >> 9);
  }
}
struct Edge { int32_t soon, blur; };
static inline Edge edge(const int32_t* lies, int32_t across, int32_t along) {  // how soon it gets dark there, 4194304 over how many bands there are to an LED, and how many too many for it to tell them apart, 256 to all
  const int32_t more = lies[1] - lies[0], x = least(mag(across + ((more * SLANT) >> 7)), 65535), y = least(mag(along + more * 2), 65535), m = most(x, y);
  const int32_t fine = most(m, ((m * 7) >> 3) + (least(x, y) >> 1)) + 1;
  return {4194304 / fine, clip((fine - 32768) >> 7, 0, 256)};
}
static inline int32_t hangs(const int32_t* lies, int32_t e) { return lies[0] + (((lies[1] - lies[0]) * (e & 127)) >> 7); }
static inline int32_t part(int32_t here, Edge s) {  // how much of an LED is lit there, 256 to all of it
  const int32_t h = here & 32767, near = least(h, 32768 - h), v = clip(128 + (((here & 32768 ? -near : near) * s.soon) >> 14), 0, 256);
  return v + (((128 - v) * s.blur) >> 8);
}
static inline int32_t same(int32_t here, int32_t need) {  // 0 or 256 if the four LEDs round here are all dark or all lit, and -1 if an edge could come between them
  const int32_t h = here & 32767;
  return least(h, 32768 - h) > need ? here & 32768 ? 0 : 256 : -1;
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  const int32_t k1 = at_[0] + 65536, k3 = at_[2], k4 = mul(at_[3], FINE[at_[3] < 0 ? 0 : 1], 16), ago = mul(k1, LATE[0] + mul(k1, LATE[1] * 2, 17), 16);
  const int32_t throws = at_[1] >> 1;
  then(0, 0, throws), then(1, ago, throws), lay(0), lay(1);
  const int32_t turn = TURN[0] + mul(k3, TURN[1], 16), far = R[0] - ((R[1] * mag(sine(turn))) >> 14), lean = mul(turn, TURN[2], 16) + ((SWAY[1] * wave(3)) >> 14);
  const int32_t vx = 8064 + ((far * sine(turn)) >> 14) + ((SWAY[0] * wave(1)) >> 14), vy = 16256 - ((far * sine(turn + 16384)) >> 14) + ((SWAY[0] * wave(2)) >> 14);
  const int32_t c = sine(lean + 16384), n = sine(lean), f = k4 & 65535, two = 65536 + mul(f, 43024 + mul(f, 22512, 16), 16), many = mul(RATE, k4 < 0 ? two >> -(k4 >> 16) : two << (k4 >> 16), 16);
  for (int32_t i = 16; i < D; i++) rate_[i] = many * 512 / i;  // how many bands there are to an LED, 2^24 to one
  for (int32_t k = 0; k < 2; k++) {
    int32_t was = 0, now = 0;
    for (int32_t g = 2; g <= D / 8; g++) {
      int32_t next = 0;
      for (int32_t i = g * 8; i < g * 8 + 8 && i < D - 1; i++) next = most(next, mag(lies_[k][i + 1] - lies_[k][i]));
      bent_[k][g - 1] = most(was, most(now, next)), was = now, now = next;
    }
    bent_[k][D / 8] = bent_[k][D / 8 + 1] = bent_[k][D / 8 - 1];
  }
  const int32_t moved[2] = {(int32_t)(ph_[0] >> 16) + kick_, (int32_t)((ph_[0] - (uint32_t)(PACE[0] * 1000 * ago)) >> 16) - kick_};
  const int32_t de = (((c * SLANT) >> 8) - n) >> 6, wide = 140 + mag(c * 3 >> 7), high = 140 + mag(n * 3 >> 7), twist = 280 + SLANT + mag((((c * SLANT) >> 8) - n) * 6 >> 7);  // how far an edge has to be from the middle of four LEDs to miss them all: half as wide as it is, and as far as they go, 256 to one
  for (int32_t y = 0; y < H; y++) {
    const int32_t k = ((y >> ((y >= THICK[0]) + (y >= THICK[1]))) & 1) ^ 1, Y = y * 256 - vy;  // which picture the line belongs to, 0 to the one of now
    const int32_t to = moved[k], too = moved[1 - k];
    const int32_t *const mine = lies_[k], *const others = lies_[1 - k];
    int32_t down = Y * c + vx * n, side = Y * n - vx * c;
    for (int32_t x = 0; x < W; x += 4, down -= 1024 * n, side += 1024 * c) {  // four LEDs at a time, and what hardly changes from one to the next is worked out in the middle of them
      const int32_t d = (down - 384 * n) >> 14, l = (side + 384 * c) >> 14, i = d >> 7;
      if (i < 24) continue;  // too far off to see
      const int32_t r = rate_[i], more = rate_[i + 1] - r, across = r >> 8, along = clip(mul(l, more * 2, 16), -65535, 65535);  // how many bands there are to an LED either way, 65536 to one
      const int32_t u = mul(l, r + ((more * (d & 127)) >> 7), 16), e = d + ((l * SLANT) >> 8), e0 = clip(e, 2048, (D - 2) * 128), j = e0 >> 7;
      const int32_t need = ((across * wide + mag(along) * high) >> 8) + 32;
      const int32_t all = same(u + hangs(mine + j, e0) + to, need + ((bent_[k][j >> 3] * twist) >> 8));
      if (!all) continue;  // dark in their own picture, and the panel already is
      if (all > 0) {
        const int32_t rest = same(u + hangs(others + j, e0) + too, need + ((bent_[1 - k][j >> 3] * twist) >> 8));
        if (rest >= 0) {
          for (int32_t z = 0, t = -3; z < 4; z++, t += 2) {
            const uint8_t* const o = ink_[(d - ((n * t) >> 7)) >> 7] + (rest ? 6 : k * 3);
            PFCanvas::setPixel(x + z, y, o[0], o[1], o[2]);
          }
          continue;
        }
      }
      const int32_t du = (across * c - along * n) >> 14;
      const Edge its = edge(mine + j, across, along), other = edge(others + j, across, along);
      for (int32_t z = 0, t = -3; z < 4; z++, t += 2) {
        const int32_t v = u + ((du * t) >> 1), w = clip(e + ((de * t) >> 1), 2048, (D - 2) * 128), g = w >> 7;  // a twist runs down them askew, and gets to the one side first
        const int32_t a = part(v + hangs(mine + g, w) + to, its), both = least(a, part(v + hangs(others + g, w) + too, other)), one = a - both;  // where the other one is lit too it has the light of both
        const uint8_t *const q = ink_[(d - ((n * t) >> 7)) >> 7] + 6, *const o = q - 6 + k * 3;
        PFCanvas::setPixel(x + z, y, (uint8_t)((o[0] * one + q[0] * both) >> 8), (uint8_t)((o[1] * one + q[1] * both) >> 8), (uint8_t)((o[2] * one + q[2] * both) >> 8));
      }
    }
  }
  PFCanvas::present();
}
}  // namespace Interlace
