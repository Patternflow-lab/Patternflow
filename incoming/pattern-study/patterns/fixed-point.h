// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Fixed Point
// Author:  patternflow-lab
// Lineage: original, pattern round 833, sheet 835. The dot patterns of Leon
//          Glass, 1969, on a Moebius map, and the turning is a Duffing
//          oscillator. From memory
// Twin:    incoming/pattern-study/patterns/fixed-point.js (the JavaScript is the source of truth)
//
// The device's copy of Fixed Point, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. The map from one sheet to another is the same for all its points, so
// seventeen of the sheets are worked out once a frame and a point needs eight
// products and one division on each. It is carried through three to begin
// with, and through more only if its stroke comes near the panel and is long.
// Between two of them the stroke is one straight piece. A fine one is the
// same all along a row. A broad one is worked out in steps along its way
// first, and the LEDs look it up. An LED keeps how bright it is and how far
// the sheets have slipped there, and the colours are looked up once at the
// end. The bottom of K2 and the top of K3 are the most there is to draw. No
// floats in the drawing. 31.3 KB of statics, no PFMem.
//
// Buttons: K4 tap plucks the strokes. In the frame it is pressed they begin to glow and to swing open, round the eye first, and a quarter of a second later they run almost straight out of it and are all ivory. Then they spring back, and half a second after the tap they wind the way they were. Tapped again and again they only quiver.
// Knob 1: Again. How many times the sheet is laid on itself. Down here it is three times and there is nothing but points, a great many of them. On the way up each point grows a tail at both ends until the tails run past each other, the whole pile turns a little further with every sheet, and the longer the strokes get the fewer there are. At the top there are seventy-two sheets and a few long strokes that go from the one eye to the other without a break.
// Knob 2: Weight. How broad a stroke is for how far the sheets have slipped. Down here they are threads in violet, and where the points no longer touch they hang on them like beads. On the way up they turn blue, the beads run together and the strokes heat to ivory from the eye outwards, and at the top there are a few bands, broad as a finger at the rim. The broader they are the fewer there is room for.
// Knob 3: Pair. How near the two eyes are to each other. In the middle, where it opens, they are far apart and the strokes that leave the one arrive at the other. On the way down the second goes off over the edge, the strokes that were tied to it open, and at the bottom everything winds round one eye alone, high up in the panel. On the way up the two draw close together in the middle, the strokes between them curl up tight, and the broad ones run round both.
// Knob 4: Turn. How much of the step from sheet to sheet is turning and how much is swelling, and the whole pile turns back a little against it. Near the bottom it all swells, and the strokes run straight out of the one eye and into the other. At the very bottom they already bend a little the other way. In the middle, where it opens, they wind. At the top it all turns, and they close to rings.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace FixedPoint {
const char* NAME = "Fixed Point";
const char* const KNOB_LABELS[4] = {"Again", "Weight", "Pair", "Turn"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = FRAME_W, H = FRAME_H, N = 256, M = 16, C = 8, B = 10, E = M + 1;  // how many points a sheet has, through how many of the sheets a stroke can be drawn, with the middle one, and how many rings there are round the eye, each a little later than the one inside it
constexpr float LOW_[4] = {-1.0f, 1.5f, -1.0f, -1.0f}, HIGH_[4] = {1.0f, 4.0f, 1.0f, 1.0f};
// The sheet, 256 to an LED. It is twice as wide as the panel and half as high again. And one, where it has to be fine.
constexpr int32_t WIDE = 32256, TALL = 48640, Q = 16777216;
// How many sheets lie over the middle one and how many under it, 256 to one: so many at the opening, and K1 adds this on the way down, and that at the bottom, and the last two on the way up.
constexpr int32_t LAID[5] = {3072, 4480, 1792, 9216, -2944};
// How far a sheet is moved against the one below it as they hang at rest, and how much of that is turning and not swelling, 65536 to a full turn, in the middle of K4 and by how much less and more at its ends.
constexpr int32_t STEP = 1074000, AIM[3] = {9466, -11469, 6918};
// How far the eye swings, 256 to an LED: across, twice, and up and down, twice. And how far below the middle it lies in the middle of K3, and by how much more at either end.
constexpr int32_t EYE[4] = {2100, 1500, 4200, 1800}, LIES[3] = {7000, -11000, -2200};
// Where the other eye is: 64 LEDs over how far off it is, 16384 to one, in the middle of K3, and by how much more at its top, how soon it comes in from nowhere at its bottom, 16384 to all at once, and how far it swings round the first, 65536 to a full turn. And how fast those five go, 2^32 to a round in a millisecond.
constexpr int32_t AWAY[4] = {12800, 15200, 5700, 6200}, PACE[5] = {157220, 252919, 129877, 280262, 88863};
// How fast the sheets' own time goes, 2^20 to a second in a millisecond, what slows them, how hard they are shaken, 2^20 to one, and how fast the shaking goes round.
constexpr int32_t SPRING[4] = {943, 210000, 346000, 615200};
// How hard a tap throws the sheets further apart, 2^20 to as far as they hang from true in a second, and for how many milliseconds, and how long until it has all its strength again.
constexpr int32_t KICK = 896000, PUSH = 64, REST = 2600;
// How far a tap bends the step back from turning to swelling, 16384 to all the way, and how much less far at the top of K1, at the top of K4 and at the bottom of K2, where more strokes sweep over an LED as they swing, and how far at the least. How many milliseconds until it lets go, how soon it gets there and how soon it is back, and how fast it bends at most in one, there and back.
constexpr int32_t OPEN[10] = {12500, 2500, 5500, 7000, 5500, 260, 60, 75, 52, 42};
// How many milliseconds later each ring is than the one inside it, how many of them there are to an LED, 256 to one, and how far K1 and K4 turn everything round the eyes at their ends, 65536 to a full turn.
constexpr int32_t LATE = 10, RINGS = 22, WIND[2] = {3000, -3600};
// How fast the points run up through the sheets, 65536 to one sheet in a millisecond, and how fast the first sheet slides, 65536 to an LED.
constexpr int32_t STREAM = 59, DRIFT[2] = {59, 92};
// How many points there are at most, 16 to one: so many at the low end of K2, and how many more a quarter of the way up. Halfway it is four times as many more.
constexpr int32_t DUST[2] = {1100, 340};
// How much a piece of a stroke may bend: as long as it is and three times its bow, 64 to an LED, by how far it turns, 256 to a radian.
constexpr int32_t BEND = 130000;
// Half the width of the finest and the broadest stroke, 64 to an LED, from where on it is a broad one, and how far a stroke may swell from its middle, 2^24 to e times as far out.
constexpr int32_t SMALL = 42, LARGE = 480, BROAD = 144, REACH = 36909875;
// How near to true the points begin to swell, 65536 to as far as the sheets hang from it, and how steeply, and how far it is from one sheet to the next, 64 to an LED, when a stroke is torn there.
constexpr int32_t BARE = 20000, PEARL = 3000, TORN = 2560;
struct Stop { int32_t at; uint32_t c[6]; };  // how bright, and what colour: where the sheets lie close, then where they have slipped some way and where they have slipped far when they are wound to the left, and the same to the right, and last the finest strokes either way
constexpr Stop INK[5] = {{0, {0, 0, 0, 0, 0, 0}}, {46, {0x281a12, 0x3c0614, 0x34002c, 0x00123c, 0x08003c, 0x16003a}}, {128, {0xa08264, 0xc31955, 0xa00a78, 0x0050be, 0x1e14b4, 0x7a0cc8}}, {204, {0xf2dcb9, 0xff5a87, 0xf03cb4, 0x2896ff, 0x4646ff, 0xa03cff}}, {255, {0xfffaf0, 0xffd7d7, 0xffc8eb, 0xd7f0ff, 0xc8c8ff, 0xe0c8ff}}};

float againK = 0.0f, weightK = 2.0f, pairK = 0.0f, turnK = 0.06f;  // where the Lab opens them

static int32_t at_[4], on_, part_, turn_, spin_, run_, ox_, oy_, rest_, push_, left_, face_, flex_, pull_, hold_, sway_, head_, tick_;
static uint32_t seed_, ph_[5], drive_;
static uint16_t px_[N], py_[N], keep_[LARGE / 4 + 1];
static uint8_t tone_[51 * 54][3];  // the colours, for how bright it is, which way it is wound and how far the sheets have slipped
static int32_t er_[B * E], ei_[B * E], gr_[B * E], gi_[B * E], grow_[B * E], when_[E], along_[E];  // one sheet of each that a stroke is drawn through, ring by ring
static int16_t lum_[B * E], blur_[B * E];
static int32_t bent_[B], tint_[B], heat_[B], past_[64];  // and how the step was bent, every eight milliseconds
static int32_t sx_[M + 1], sy_[M + 1], sr_[M + 1], sf_[M + 1], sh_[M + 1], sg_[M + 1], sb_[M + 1];  // where a stroke runs, how broad, how bright, what colour, how far the sheets slip there and how blurred it is
static int32_t fat_, share_, most_, over_, cx_, cy_, cool_, deep_;
static uint16_t lit_[W * H];  // how bright an LED is, and in the low byte how far the sheets have slipped there

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t mag(int32_t v) { return v < 0 ? -v : v; }
static inline int32_t least(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t most(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t mul(int32_t a, int32_t b, int32_t n) { return (int32_t)(((int64_t)a * b) >> n); }

static int32_t deal(int32_t n) {  // chance, from 0 to n - 1
  uint32_t h = (seed_ ^ 5u) * 2654435761u;
  h ^= h >> 15, h *= 1274126177u, h ^= h >> 13, seed_ = h;
  return (int32_t)((((h >> 8) & 65535u) * (uint32_t)n) >> 16);
}
static uint32_t mix(uint32_t a, uint32_t b, int32_t f) {  // two colours, 256 to all of the second
  const uint32_t t = (uint32_t)f, k = 256u - t;
  return ((((a & 0xff00ffu) * k + (b & 0xff00ffu) * t) >> 8) & 0xff00ffu) | (((((a >> 8) & 255u) * k + ((b >> 8) & 255u) * t) >> 8) << 8);
}
static int32_t sine(int32_t p) {  // 65536 to a full turn, 16384 to one
  const int32_t half = p & 32767, t = half > 16384 ? 32768 - half : half, u = (t * t) >> 14;
  const int32_t v = least((t * (25733 + ((u * (((u * 1191) >> 14) - 10539)) >> 14))) >> 14, 16384);
  return p & 32768 ? -v : v;
}
static inline int32_t wave(int32_t i) { return sine((int32_t)(ph_[i] >> 16)); }
static inline int32_t far(int32_t x, int32_t y) {  // how long the way x, y is, to one in seventy
  x = mag(x), y = mag(y);
  const int32_t a = most(x, y), b = least(x, y);
  return a ? a + ((b * b / a * 106) >> 8) : 0;
}

void setup() {
  seed_ = esp_random();
  on_ = part_ = spin_ = run_ = ox_ = oy_ = push_ = left_ = sway_ = head_ = tick_ = 0, rest_ = REST, flex_ = pull_ = hold_ = 0, face_ = 16384;
  for (int32_t i = 0; i < 4; i++) at_[i] = 0;
  for (int32_t i = 0; i < N; i++) {  // each point where it is farthest from those before it, so that the first few already lie evenly
    int32_t best = -1, x = 0, y = 0;
    for (int32_t k = 0; k < 8; k++) {
      const int32_t u = deal(WIDE), v = deal(TALL);
      int32_t near = 1 << 30;
      for (int32_t j = 0; j < i && near > best; j++) {
        const int32_t a = mag(px_[j] - u), b = mag(py_[j] - v), dx = least(a, WIDE - a) >> 2, dy = least(b, TALL - b) >> 2;
        near = least(near, dx * dx + dy * dy);
      }
      if (near > best) best = near, x = u, y = v;
    }
    px_[i] = (uint16_t)x, py_[i] = (uint16_t)y;
  }
  for (int32_t i = 0; i < 5; i++) ph_[i] = (uint32_t)deal(65536) << 16;
  turn_ = deal(2) ? 943718 : -943718, drive_ = (uint32_t)deal(65536) << 16;
  for (int32_t i = 0; i < 64; i++) past_[i] = face_;
  for (int32_t v = 1, j = 1; v < 51; v++) {
    const int32_t i = ((v * 4 + 2) * 19) >> 4;
    while (i > INK[j].at) j++;
    const Stop &a = INK[j - 1], &b = INK[j];
    const int32_t f = (i - a.at) * 256 / (b.at - a.at);
    const uint32_t near = mix(a.c[0], b.c[0], f);
    for (int32_t n = 0; n < 54; n++) {
      const int32_t k = n < 27 ? 1 : 3, m = n % 27, h = m * 64 / 5;
      const uint32_t mid = mix(a.c[k], b.c[k], f), wide = mix(a.c[k + 1], b.c[k + 1], f);
      const uint32_t c = m > 20 ? mix(wide, mix(a.c[5], b.c[5], f), (m - 20) * 256 / 6) : h < 128 ? mix(near, mid, h * 2) : mix(mid, wide, h * 2 - 256);
      uint8_t* const to = tone_[v * 54 + n];
      to[0] = (uint8_t)(c >> 16), to[1] = (uint8_t)(c >> 8), to[2] = (uint8_t)c;
    }
  }
  for (int32_t i = SMALL >> 2; i <= LARGE / 4; i++) {  // how many of the points there is room for when they are this big, 16 to one
    const int32_t n = least((6055526 + i * 130000) / (i * i * 16), 32000);
    keep_[i] = (uint16_t)n;
  }
}

void update(float dt, const InputFrame& input) {
  float* const knob[4] = {&againK, &weightK, &pairK, &turnK};
  part_ += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  const int32_t ms = part_ / 1000;
  part_ -= ms * 1000;
  const int32_t was = at_[3], had = at_[2];
  for (int32_t i = 0; i < 4; i++) {
    PFParams::apply(input, i, knob[i], LOW_[i], HIGH_[i], (HIGH_[i] - LOW_[i]) / 48.0f);
    const int32_t to = PFMath::ifloor(*knob[i] * 65536.0f + 0.5f), d = to - at_[i];
    at_[i] = !on_ || mag(d) < 128 ? to : at_[i] + d * ms / (ms + 40);
  }
  if (on_ && ms) sway_ += (least((mag(at_[3] - was) * 3 + mag(at_[2] - had) * clip((131072 - at_[1]) >> 8, 0, 24)) / ms, 4096) - sway_) * ms / (ms + 60);  // how fast K4 is being turned, 256 to a radian in a second, and K3 when the strokes are fine
  on_ = 1;
  for (int32_t i = 0; i < 5; i++) ph_[i] += (uint32_t)(PACE[i] * ms);
  rest_ = least(rest_ + ms, REST);
  if (input.btnPressed[3]) pull_ = flex_ + (most(OPEN[0] - mul(most(at_[0], 0), OPEN[1], 16) - mul(most(at_[3], 0), OPEN[2], 16) - mul(most(131072 - at_[1], 0), OPEN[3], 16), OPEN[4]) - flex_) * rest_ / REST, hold_ = OPEN[5], push_ = KICK / PUSH * rest_ / REST * (turn_ < 0 ? -1 : 1), left_ = PUSH, rest_ = 0;
  for (int32_t left = ms; left > 0; left -= 8) {  // there are two places where they hang at rest, one wound to the left and one to the right
    const int32_t some = least(left, 8), x = turn_, on = least(left_, some);
    drive_ += (uint32_t)(SPRING[3] * some);
    const int32_t pull = x - mul(mul(x, x, 20), x, 20) - mul(spin_, SPRING[1], 20) + mul(sine((int32_t)(drive_ >> 16)), SPRING[2], 14);
    spin_ = clip(spin_ + mul(pull, some * SPRING[0], 20) + push_ * on, -2621440, 2621440), left_ -= on;
    turn_ = clip(turn_ + mul(spin_, some * SPRING[0], 20), -1835008, 1835008), tick_ += some;
    const int32_t d = (hold_ > 0 ? pull_ : 0) - flex_;
    flex_ += hold_ > 0 ? least(d * some / OPEN[6], OPEN[8] * some) : mag(d) < 64 ? d : most(d * some / OPEN[7], -OPEN[9] * some), hold_ = most(hold_ - some, 0), face_ = 16384 - flex_;
    if (tick_ >= 8) tick_ -= 8, head_ = (head_ + 1) & 63, past_[head_] = face_;
  }
  run_ = (run_ + STREAM * ms) & 65535;
  ox_ = (ox_ + DRIFT[0] * ms) % (WIDE * 256), oy_ = (oy_ + DRIFT[1] * ms) % (TALL * 256);
}

static inline void place(int32_t x, int32_t y, int32_t k, int32_t j) {  // where a point lies on the sheet that k was worked out for
  const int32_t vx = 2048 + ((gr_[j] * x - gi_[j] * y) >> 14), vy = (gr_[j] * y + gi_[j] * x) >> 14, under = most((int32_t)(((int64_t)vx * vx + (int64_t)vy * vy) >> 9), 64);
  const int32_t ux = (er_[j] * x - ei_[j] * y) >> 14, uy = (er_[j] * y + ei_[j] * x) >> 14, over = over_ = 2147483647 / under;
  sx_[k] = clip((int32_t)((((int64_t)ux * vx + (int64_t)uy * vy) * over) >> 28) + cx_, -16000, 16000), sy_[k] = clip((int32_t)((((int64_t)uy * vx - (int64_t)ux * vy) * over) >> 28) + cy_, -16000, 20000);  // 64 to an LED
}
static inline bool width(int32_t k, int32_t j, int32_t i, int32_t slip, int32_t edge, int32_t slim, int32_t tint, int32_t heat) {  // how broad it is there, how bright and what colour. It is not there at all when there is no room
  const int64_t wide = ((int64_t)slip * least(over_, 1048576) * grow_[j]) >> 32;
  const int32_t gap = wide < 65536 ? (int32_t)wide : 65536, broad = clip((gap * fat_) >> 6, slim, LARGE * 16 - 1), at = broad >> 6, full = ((keep_[at] + (((keep_[at + 1] - keep_[at]) * (broad & 63)) >> 6)) * share_) >> 8;  // the map shrinks what it carries by as much as it shrinks the step
  const int32_t room = least(full, most_) - i * 16;
  sg_[k] = gap, sr_[k] = broad >> 4, sh_[k] = ((((least(cool_ + ((gap * 14) >> 8), 208) >> 1) + deep_) * heat) >> 8) + tint, sb_[k] = blur_[j];
  sf_[k] = room <= 0 ? 0 : (((lum_[j] * least(room * 1024 / full, 256)) >> 8) * ((edge * clip((20000 - gap) >> 5, 0, 256)) >> 8)) >> 8;
  return room > 0;
}
static void spot(int32_t k) {  // a round point of light. Where two meet the brighter is seen
  const int32_t X = sx_[k], Y = sy_[k], full = (sf_[k] * 200) >> 8, hue = sh_[k], out = sr_[k] + 32, rim = 8192 / sr_[k];
  const int32_t x0 = most((X - out + 63) >> 6, 0), x1 = least((X + out) >> 6, W - 1), y0 = most((Y - out + 63) >> 6, 0), y1 = least((Y + out) >> 6, H - 1);
  for (int32_t y = y0; y <= y1; y++) {
    const int32_t dy = y * 64 - Y, rest = out * out - dy * dy;
    uint16_t* o = lit_ + y * W + x0;
    for (int32_t dx = x0 * 64 - X, x = x0; x <= x1; x++, o++, dx += 64) {
      const int32_t d = rest - dx * dx;
      if (d <= 0) continue;
      const int32_t v = ((least((d * rim) >> 12, 256) * full) >> 8) * 256 + hue;
      if (v > *o) *o = (uint16_t)v;
    }
  }
}
static void stretch(int32_t k, int32_t n) {  // the stroke from sheet k to sheet n, LED by LED along the way it mostly goes. It gets broader, brighter and bluer evenly as it does
  const int32_t ax = sx_[k], ay = sy_[k], ex = sx_[n] - ax, ey = sy_[n] - ay, out = most(sr_[k], sr_[n]) + 32;
  if (!(sf_[k] | sf_[n]) || most(ax, ax + ex) < -out || least(ax, ax + ex) > W * 64 + out || most(ay, ay + ey) < -out || least(ay, ay + ey) > H * 64 + out) return;
  const bool tall = mag(ey) >= mag(ex);
  const int32_t ep = tall ? ey : ex, eq = tall ? ex : ey, ap = tall ? ay : ax, aq = tall ? ax : ay, run = mag(ep);
  const bool broad = out > BROAD;
  if (run < most(24, out >> 3)) return;
  const int32_t over = 4194304 / far(ex, ey), up = (ep * over) >> 10, uq = (eq * over) >> 10, on = (out >> 2) + 24, past = broad ? ((out * mag(uq) + on * mag(up)) >> 12) + 1 : least(mag(uq) * 4 > mag(up) * 3 ? (out * 3) >> 2 : 32, run >> 1);  // which way it runs, 4096 to one. And it runs on past its ends, for it bends there and the next may go by columns and this by rows
  const int32_t p0 = most((least(ap, ap + ep) - past + 63) >> 6, 0), p1 = least((most(ap, ap + ep) + past) >> 6, (tall ? H : W) - 1), edge = (tall ? W : H) - 1;
  if (p0 > p1) return;
  const int32_t slope = eq * 4096 / ep, half = out * 4096 / mag(up) + 1, dt = (ep < 0 ? -1048576 : 1048576) / run, dc = up * 64, step = tall ? 1 : W, rim = 16384 / (sr_[k] + sr_[n]);
  const int32_t wr = sr_[n] - sr_[k], wf = sf_[n] - sf_[k], from = along_[k], wa = along_[n] - from, wh = sh_[n] - sh_[k];
  const int32_t gaps = sg_[k] + sg_[n] + 1, rel = (sr_[k] + sr_[n]) * 2048 / gaps, lift = clip((rel - 110) * 4, 0, 256);  // how long a point is for how far it is to the next one, 256 to as long. Where they do not touch they are seen one by one
  const bool beads = lift < 256;
  int32_t fall = 0, blur = 0, wt = 0, soft = 0;
  const int32_t dim = most(96, lift);
  if (beads) soft = least(rel, 400) + least(98304 / gaps, 400), fall = 16777216 / (soft * soft), blur = (sb_[k] + sb_[n]) >> 1, wt = (when_[n] - when_[k]) >> 8;
  if (broad) {  // here it can be seen that the light does not change by rows but straight across the stroke. So it is worked out first, step by step from the one end to the other
    int32_t light[100], wide[100], dyed[100];
    const int32_t ends = least((on * over) >> 6, 16384), fine = beads ? (wt < 640 ? 11 : 10) : run > 4096 ? 11 : run > 2048 ? 12 : 13, all = (65536 + ends * 2) >> fine, dg = mul(uq * 64, over, 18);
    for (int32_t i = 0; i <= all; i++) {
      const int32_t t = ((i << fine) + (1 << (fine - 1)) - ends) >> 6, some = clip(from + ((wa * t) >> 10), 0, 1024), r = least(sr_[k] + 32 + ((wr * t) >> 10), out);
      int32_t dot = 256;
      if (beads) {
        const int32_t z = (((when_[k] >> 8) + ((wt * t) >> 10)) & 255) - 128, w = most(256 - ((z * z * fall) >> 16), lift);
        dot = w + (((dim - w) * blur) >> 8);
      }
      light[i] = (((clip(sf_[k] + ((wf * t) >> 10), 0, 256) * ((some * (1024 - some) * 25) >> 15)) >> 8) * dot) >> 8, wide[i] = r * r, dyed[i] = sh_[k] + ((wh * clip(t, 0, 1024)) >> 10);
    }
    for (int32_t p = p0; p <= p1; p++) {
      const int32_t dp = p * 64 - ap, c = aq + ((dp * slope) >> 12), l = most((c - half + 63) >> 6, 0), m = least((c + half) >> 6, edge), dq = l * 64 - aq;
      uint16_t* o = lit_ + (tall ? p * W + l : l * W + p);
      for (int32_t q = l, a = dq * up - dp * uq, g = mul(dp * up + dq * uq, over, 18) + ends; q <= m; q++, o += step, a += dc, g += dg) {
        const uint32_t i = (uint32_t)(g >> fine);
        if (i > (uint32_t)all) continue;
        const int32_t e = a >> 12, was = *o;
        *o = (uint16_t)most(was, ((least((most(wide[i] - e * e, 0) * rim) >> 12, 256) * light[i]) >> 8) * 256 + dyed[i]);
      }
    }
    return;
  }
  const int32_t dp0 = p0 * 64 - ap;
  for (int32_t p = p0, dp = dp0; p <= p1; p++, dp += 64) {
    const int32_t t = (dp * dt) >> 10, in = clip(t, 0, 1024), some = from + ((wa * t) >> 10);
    int32_t f = ((sf_[k] + ((wf * in) >> 10)) * ((some * (1024 - some) * 25) >> 15)) >> 8;
    if (f < 4) continue;
    if (beads) {
      const int32_t z = (((when_[k] >> 8) + ((wt * t) >> 10)) & 255) - 128, w = most(256 - ((z * z * fall) >> 16), lift);
      f = (f * (w + (((dim - w) * blur) >> 8))) >> 8;
    }
    const int32_t c = aq + ((dp * slope) >> 12), l = most((c - half + 63) >> 6, 0), m = least((c + half) >> 6, edge), r = sr_[k] + 32 + ((wr * t) >> 10), rest = r * r, h = sh_[k] + ((wh * in) >> 10), rise = rim * f, dq = l * 64 - aq;
    uint16_t* o = lit_ + (tall ? p * W + l : l * W + p);
    int32_t a = dq * up - dp * uq;
    for (int32_t q = l; q <= m; q++, o += step, a += dc) {
      const int32_t e = a >> 12, was = *o;
      *o = (uint16_t)most(was, least((most(rest - e * e, 0) * rise) >> 20, f) * 256 + h);
    }
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  const int32_t k1 = at_[0] >> 2, k3 = at_[2] >> 2, k4 = at_[3] >> 2;
  const int32_t k2 = (at_[1] >> 8) - ((most(512 - (at_[1] >> 8), 0) * 230) >> 8), tilt = k4 < 0 ? mul(-k4, 49152 - k4, 16) : k4;  // below where it opens K2 goes nearly twice as fast, and K4 is fastest at the bottom
  const int32_t aim = AIM[0] + ((tilt * AIM[k4 < 0 ? 1 : 2]) >> 14), wind = (k1 * WIND[0] + k4 * WIND[1]) >> 14;
  const int32_t side = turn_ < 0 ? -1 : 1, size = mul(mag(turn_), STEP, 20), slim = SMALL * 16 + ((clip(BARE - (mag(turn_) >> 4), 0, BARE) * PEARL) >> 16);  // as they come to lie true the points swell a little, or there would be too little light left
  const int32_t haste = least((mag(spin_) >> 8) * 230 / most(mag(turn_) >> 8, 64), 65535);  // how fast the pile is winding, 256 to as much again in a second
  int32_t reach = 0;
  for (int32_t b = 0; b < B; b++) {  // the farther from the eye, the longer ago
    const int32_t ago = b * LATE - tick_, i = head_ - (most(ago, 0) >> 3), f = ago & 7, one = past_[i & 63], two = past_[(i - 1) & 63], face = ago < 0 ? face_ : one + (((two - one) * f) >> 3);
    bent_[b] = (aim * face * side) >> 14, tint_[b] = face * side < 0 ? 0 : 128, heat_[b] = clip((face - 4096) / 48, 0, 256), reach = most(reach, mul(size, sine(bent_[b] + 16384), 14));  // three quarters of the way back the strokes are all ivory
  }
  const int32_t half = least(LAID[0] + ((k1 * LAID[k1 > 0 ? 3 : 1]) >> 14) + ((((k1 * k1) >> 14) * LAID[k1 > 0 ? 4 : 2]) >> 14), REACH / ((reach >> 8) + 1));
  fat_ = ((k2 * 82) >> 8) - 38;  // how broad a stroke is for how far the sheets have slipped, 128 to where the points touch
  const int32_t fine = clip(130 - fat_, 0, 20), sway = fine * 2;  // how much of a fine one fades when it runs fast
  deep_ = clip(((most(512 - k2, 0) - 195) * 114) >> 8, 0, 21), cool_ = 48 + least((most(512 - k2, 0) * most(512 - k2, 0) * 172) >> 16, 156);  // the finer, the deeper the colour a stroke has from the start
  const int32_t few = least(786432 / half, 640), crowd = 65536 - most(k3, 0);
  share_ = mul((few * (few + 256)) >> 9, crowd, 16), most_ = mul((DUST[0] + ((k2 * k2 * DUST[1]) >> 16)) * most(few, 128), crowd, 24);  // the longer they are the fewer there is room for, and the nearer the eyes
  const int32_t near = 16384 + least(k3, 0), calm = 20480 - ((mag(k3) * 13) >> 4), ax = (((wave(0) * EYE[0] + wave(1) * EYE[1]) >> 14) * calm) >> 14, ay = LIES[0] + (((k3 < 0 ? 16384 - ((near * (16384 - AWAY[2]) + ((near * near) >> 14) * AWAY[2]) >> 14) : k3) * LIES[k3 < 0 ? 1 : 2]) >> 14) + ((((wave(2) * EYE[2] + wave(3) * EYE[3]) >> 14) * calm) >> 14);
  const int32_t lean = (16384 + ((wave(4) * AWAY[3]) >> 14)) & 65535, close = ((((near * AWAY[2] + ((near * near) >> 14) * (16384 - AWAY[2])) >> 14) * AWAY[0]) >> 14) + ((most(k3, 0) * AWAY[1]) >> 14);
  const int32_t cx = (sine(lean + 16384) * close) >> 14, cy = -((sine(lean) * close) >> 14);  // one over the way from the one eye to the other
  cx_ = 2016 + (ax >> 2), cy_ = 4064 + (ay >> 2);
  const int32_t brief = BEND / (mul(half * 2, size, 24) + 64);  // as long as this, its bow counted three times, 64 to an LED, a stroke can be drawn in two pieces, four times as long in four
  for (int32_t b = 0; b < B; b++) {
    const int32_t swell = mul(size, sine(bent_[b] + 16384), 14), spin = mul(mul(size, sine(bent_[b]), 14), 10430, 12), g = mul(swell, half * 32, 16);
    int32_t more = Q, less = Q, up = Q, down = Q;
    for (int32_t n = 9; n; n--) more = Q + mul(more, g, 24) / n, less = Q - mul(less, g, 24) / n;
    for (int32_t k = 0; k <= C; k++) for (int32_t way = k ? -1 : 1; way < 2; way += 2) {
      const int32_t t = k * way * half * 32, j = b * E + C + k * way, e = way < 0 ? down : up, turned = mul(spin, t, 28) + wind;
      const int32_t swept = clip(mul(mag(t), sway_, 16) - 200, 0, 256), blur = most(clip(mul(mag(t), haste, 16) - 200, 0, 256), swept);  // what runs past too fast to follow
      blur_[j] = (int16_t)blur, lum_[j] = (int16_t)((16384 - fine * blur - sway * swept) >> 6), along_[C + k * way] = (C + k * way) * 1024 / M, when_[C + k * way] = t - run_ + 32768;
      const int32_t er = mul(e, sine(turned + 16384), 14), ei = mul(e, sine(turned), 14);
      er_[j] = er >> 13, ei_[j] = ei >> 13, grow_[j] = e >> 10;
      gr_[j] = mul(cx, Q - er, 27) + mul(cy, ei, 27), gi_[j] = mul(cy, Q - er, 27) - mul(cx, ei, 27);
      if (way > 0) up = mul(up, more, 24), down = mul(down, less, 24);
    }
  }
  const int32_t ox = ox_ >> 8, oy = oy_ >> 8;
  for (int32_t o = 0; o < W * H; o++) lit_[o] = 0;
  for (int32_t i = 0; i < N && i * 16 < most_; i++) {
    int32_t u = px_[i] + ox, v = py_[i] + oy;
    if (u >= WIDE) u -= WIDE;
    if (v >= TALL) v -= TALL;
    const int32_t edge = least(least(least(u, WIDE - u), least(v, TALL - v)) >> 3, 256), x = u - WIDE / 2 - ax, y = v - TALL / 2 - ay;
    if (!edge) continue;
    const int32_t b = least((far(x, y) * RINGS) >> 16, B - 1), at0 = b * E, tint = tint_[b], heat = heat_[b];  // the ring it is in
    const int32_t p = 16384 + ((cx * x - cy * y) >> 14), q = (cx * y + cy * x) >> 14, slip = mul(far((x * p - y * q) >> 16, (x * q + y * p) >> 16), size, 21);  // how far the next sheet slips from under it, 512 to an LED
    const int32_t dim = (edge * least((most_ - i * 16) >> 1, 256)) >> 8;
    place(x, y, C, at0 + C);
    bool room = width(C, at0 + C, i, slip, dim, slim, tint, heat);
    const int32_t X = sx_[C], Y = sy_[C], way = mul(sg_[C] * (half >> 8), grow_[at0 + M], 17) + 800;  // no stroke gets any farther than this
    if (X < -way || X > W * 64 + way || Y < -way || Y > H * 64 + way) continue;
    place(x, y, 0, at0), room |= width(0, at0, i, slip, dim, slim, tint, heat);
    place(x, y, M, at0 + M), room |= width(M, at0 + M, i, slip, dim, slim, tint, heat);
    if (!room) continue;  // where it is broadest is never at its ends
    const int32_t left = least(X, least(sx_[0], sx_[M])), right = most(X, most(sx_[0], sx_[M])), top = least(Y, least(sy_[0], sy_[M])), low = most(Y, most(sy_[0], sy_[M])), span = most(right - left, low - top), pad = 600 + (span >> 2);
    if (right < -pad || left > W * 64 + pad || low < -pad || top > H * 64 + pad) continue;
    const int32_t bow = span + 3 * most(mag(X * 2 - sx_[0] - sx_[M]), mag(Y * 2 - sy_[0] - sy_[M])), hop = bow < brief ? 8 : bow < brief * 4 ? 4 : bow < brief * 16 ? 2 : 1;
    for (int32_t k = hop; k < M; k += hop) if (k != C) place(x, y, k, at0 + k), width(k, at0 + k, i, slip, dim, slim, tint, heat);
    if (hop == 1) for (int32_t k = 0, was = 256; k <= M; k++) {  // one that comes back from far away has no way across the panel
      const int32_t next = k < M ? clip((TORN - most(mag(sx_[k + 1] - sx_[k]), mag(sy_[k + 1] - sy_[k]))) >> 2, 0, 256) : 256;
      sf_[k] = (sf_[k] * least(was, next)) >> 8, was = next;
    }
    if (sf_[C] && span < sr_[C] * 8) spot(C);
    for (int32_t k = 0; k < M; k += hop) stretch(k, k + hop);
  }
  const uint16_t* o = lit_;
  for (int32_t y = 0; y < H; y++) for (int32_t x = 0; x < W; x++, o++) {
    if (*o < 1024) continue;  // dark, and the panel already is
    const uint8_t* const c = tone_[(*o >> 10) * 54 + (*o & 128 ? 27 : 0) + (most((*o & 127) - 22, 0) >> 2)];
    PFCanvas::setPixel(x, y, c[0], c[1], c[2]);
  }
  PFCanvas::present();
}
}  // namespace FixedPoint
