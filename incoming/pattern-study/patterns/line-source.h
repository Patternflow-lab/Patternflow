// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Line Source
// Author:  patternflow-lab
// Lineage: original, pattern round 803, sheet 805. The penumbra of a line
//          source, with three hoops and two lamps on one twisted cord. From
//          memory
// Twin:    incoming/pattern-study/patterns/line-source.js (the JavaScript is the source of truth)
//
// The device's copy of Line Source, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. No ray is followed. Along any line that runs with a lamp, a hoop hides
// it between two places, and where those are depends only on how far across the
// line lies. So for each of the six shadows they are written down once a frame,
// a quarter of an LED apart, and an LED only looks up its line and then how much
// of the lamp is left. A row is asked about where it crosses the hoop and not in
// its hole. The products that go past 32 bits are all in what is written down
// once a frame. The light of the two lamps takes 16 KB and the lines 5.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace LineSource {
const char* NAME = "Line Source";
const char* const KNOB_LABELS[4] = {"Tube", "Broad", "Bend", "Lift"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = FRAME_W, H = FRAME_H;
constexpr float LOW_[4] = {-1.0f, 0.0f, -1.0f, -1.0f}, TOP_[4] = {1.0f, 4.0f, 1.0f, 1.0f};  // where the four knobs end
constexpr int32_t GLIDE = 41;  // the picture goes from one step of a knob to the next. It sets off in the frame the knob moves and nine tenths of the way take a tenth of a second, 1024 to a second
constexpr int32_t N = 3, STEP = 8;  // the hoops, and how long a step of the turning is, 1024 to a second
constexpr int32_t HOOP[N][5] = {{175, 14, 62, 2816, 150}, {-18, 20, 70, 2560, 256}, {80, 34, 62, 1536, 90}};  // where each lies as it opens: which way from the middle in degrees, how many LEDs off its band is there, how large it is round, half how broad its band is, 256 to an LED, and how far off the wall it hangs, 256 to where the lamps hang twice as far
constexpr int32_t CLOSED[N][3] = {{-22, 38, 1700}, {28, 42, 1500}, {42, 42, 1300}};  // and with K3 up: how far off and how large, and then half how broad
constexpr int32_t FLAT = 1000;  // how large they are with K3 down, so large that they are straight
constexpr int32_t LONG[3] = {150, 3900, 7000};  // half how long a lamp is with K1 down and half way, 256 to an LED on the wall behind a hoop as far off as can be, and how much K1 adds from there
constexpr int32_t PULL[2] = {12500, 12500};  // how far its middle goes along it on the way, since a lamp is drawn out of one of its ends
constexpr int32_t SLIDE = 1200;  // and how much further than that at the top, 4096 to as far again
constexpr int32_t LIFT = 760;  // how much further off the wall K4 takes them from where it opens, 256 to as far again
constexpr int32_t THIN = 420, FULL = 2000;  // half how broad a band is at the least, and how much K2 adds to it on the way up
constexpr int32_t WIRE[3] = {77, 200, 1400};  // with K2 down it is this much of the lamp's half shadow, and at most this much of what it opens as, 256 to all, and the lamps are drawn in to this much of their length, 4096 to all, so that they never melt a wire away
constexpr int32_t OUT = 180;  // and how much of that goes to the side away from the middle of the panel, 256 to all of it
constexpr int32_t ROLL = 4500;  // and how far the hoops turn on the way there, 65536 to a turn, so that the gaps between them are never the same
constexpr int32_t SKEW[N] = {420, -430, 400};  // how far the hole of each lies to one side, 256 to half its breadth, so that the band swells and runs out to a point. At 512 it would be shut there
constexpr int32_t HANG[2][2] = {{-16, 9}, {16, -9}};  // where the two lamps hang, in LEDs from the middle
constexpr int32_t TURN[2] = {6144, 14000}, TWIST[4] = {34, 80, 120, 50}, KEEP[2] = {3000, 340};  // which way the lamps lie to begin with, 65536 to a turn. How stiff the cord is above the hoops, down to the first lamp, on to the second and below it. How much goes on in the turning and in the swinging
constexpr int32_t SWING[4] = {1130, 760, 910, 640};  // how quickly each lamp swings from side to side and up and down
constexpr int32_t KNOCK[5] = {27000, 270000, 2600, 380, 32};  // what a tap adds in a step to how fast the lamps turn and to how fast they part, how hard they are drawn back, how soon it dies down, and how many steps the tap lasts
constexpr int32_t SHARP = 140;  // half the least an edge is soft, 256 to an LED, so that it moves on from one LED to the next without a jump
constexpr int32_t INK[2][4][4] = {{{0, 0, 0, 0}, {40, 0, 0, 0}, {110, 220, 36, 52}, {255, 255, 196, 132}}, {{0, 0, 0, 0}, {40, 0, 0, 0}, {110, 26, 30, 190}, {255, 62, 104, 250}}};  // how the light of each lamp comes up from nothing, 255 to all of it
constexpr int32_t MID = 296, SPAN = 592;  // quarters of an LED across the panel from corner to corner, whichever way a lamp lies
constexpr int32_t EDGE = 2048;  // room on either side of the table of how much is hidden, so that an LED can ask far past either end of a lamp

float tubeK = 0.0f, broadK = 2.0f, bendK = 0.0f, liftK = 0.06f;  // where the Lab opens them

static uint32_t tone_[512], seed_;
static int32_t k_[4], on_, part_, left_, rest_, push_, apart_, fly_;
static int32_t a_[N], d_[N], q_[3], w_[3], x_[4], v_[4];  // 67108864 to a turn, and 65536 to an LED
static int32_t off_[N], big_[N], half_[N], far_[N], near_[N], long_, pull_, roll_, fine_;
static int16_t edge_[4][SPAN];
static uint16_t arch_[1026];
static uint8_t sum_[257], hid_[2 * EDGE + 257], lit_[2][W * H];

static inline int32_t least(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t most(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t mag(int32_t v) { return v < 0 ? -v : v; }
static inline int32_t wide(int64_t a, int64_t b, int32_t k) { return (int32_t)((a * b) >> k); }  // a product too large for 32 bits, and down again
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

static inline int32_t rush(int32_t v) { return (v * (4096 + v)) >> 13; }  // from 0 to 4096, and three times as fast at the end as at the start

static void tune() {  // what the four knobs come to
  const int32_t a = k_[0] >> 4, b = k_[1] >> 6, o = k_[2] >> 4, c = k_[3] >> 4;  // -4096..4096, 0..4096, and both others like the first
  const int32_t u = a + 4096, up = most(0, a), dn = c + 4096, on = most(0, c), shut = most(0, o), more = most(0, b - 2048);  // each sets off at once from where it opens
  long_ = a < 0 ? LONG[0] + (((LONG[1] - LONG[0]) * u) >> 12) : LONG[1] + ((LONG[2] * up) >> 12);
  if (b < 2048) long_ = (long_ * (WIRE[2] + (((4096 - WIRE[2]) * b) >> 11))) >> 12;
  pull_ = a + ((((up * up) >> 12) * SLIDE) >> 12), roll_ = (more * ROLL) >> 11;
  const int32_t lift = c < 0 ? dn : 4096 + ((LIFT * rush(on)) >> 8);
  for (int32_t i = 0; i < N; i++) {
    const int32_t* const e = HOOP[i];
    const int32_t* const z = CLOSED[i];
    const int32_t bent = 4194304 / e[2], to = 4194304 / (o < 0 ? FLAT : z[1]);  // how much it bends, 4194304 to a hoop an LED large
    const int32_t w = e[3] + (((z[2] - e[3]) * shut) >> 12);
    far_[i] = (e[4] * lift) >> 12, near_[i] = (e[4] * (c < 0 ? lift : 4096 + ((lift - 4096) >> 3))) >> 12;
    big_[i] = 1073741824 / (bent + (((to - bent) * mag(o)) >> 12));  // 256 to an LED
    off_[i] = e[1] * 256 + (((z[0] - e[1]) * shut) >> 4) + d_[i];
    const int32_t thin = least((w * WIRE[1]) >> 8, most(THIN, (((near_[i] * long_) >> 8) * WIRE[0]) >> 8));
    half_[i] = b < 2048 ? thin + (((w - thin) * b) >> 11) : w + ((FULL * more) >> 11);
    off_[i] += ((half_[i] - w) * OUT) >> 8;
  }
}

static void step() {  // the hoops and the two lamps turn on one cord, and each lamp swings on its own
  if (push_) push_--, w_[1] += KNOCK[0], w_[2] -= KNOCK[0], fly_ += KNOCK[1];
  fly_ -= ((apart_ >> 6) * KNOCK[2] + (fly_ >> 6) * KNOCK[3]) >> 7, apart_ += fly_ >> 7;  // knocked apart, they come back at once
  const int32_t a = q_[0] >> 10, b = q_[1] >> 10, c = q_[2] >> 10, hold = (b - a) * TWIST[1], tie = (c - b) * TWIST[2];  // how hard each cord is wound
  w_[0] += ((hold >> 3) - a * TWIST[0]) >> 7;  // the hoops are eight times as heavy to turn as a lamp
  w_[1] += (tie - hold) >> 7, w_[2] -= (tie + c * TWIST[3]) >> 7;
  int32_t e = 0;
  for (int32_t i = 0; i < 3; i++) {
    const int32_t w = w_[i] >> 14, q = q_[i] >> 14;
    e += (((w * w) >> 4) + ((q * q) >> 6)) << (i ? 0 : 2);
  }
  const int32_t slow = clip(KEEP[0] - e, -5000, 200);  // they lose and gain a little, so they never stop and never wind up
  for (int32_t i = 0; i < 3; i++) w_[i] += ((w_[i] >> 12) * slow) >> 11, q_[i] += w_[i] >> 7;
  for (int32_t i = 0; i < 4; i++) {
    v_[i] -= ((x_[i] >> 10) * SWING[i]) >> 7;
    const int32_t v = v_[i] >> 12, x = x_[i] >> 12;
    v_[i] += ((v_[i] >> 10) * clip(KEEP[1] - ((v * v + ((x * x * SWING[i]) >> 10)) >> 8), -500, 60)) >> 7, x_[i] += v_[i] >> 7;
  }
}

void setup() {
  seed_ = esp_random();
  on_ = part_ = left_ = push_ = apart_ = fly_ = 0, rest_ = 999;
  for (int32_t i = 0; i < 4; i++) k_[i] = 0;
  for (int32_t o = 0; o < 2; o++) for (int32_t i = 0, a = 0; i < 256; i++) {
    const int32_t v = least(255, (i * root((uint32_t)i * 257)) >> 8);
    while (v > INK[o][a + 1][0]) a++;
    const int32_t* const c = INK[o][a];
    const int32_t* const e = INK[o][a + 1];
    tone_[256 * o + i] = 0;
    for (int32_t z = 1; z < 4; z++) tone_[256 * o + i] |= (uint32_t)(c[z] + (e[z] - c[z]) * (v - c[0]) / (e[0] - c[0])) << (10 * z - 10);
  }
  const auto glow = [](int32_t i) { return 1024 - ((768 * ((i - 128) * (i - 128))) >> 14); };
  int32_t all = 0, so = 0;  // how much of a lamp is hidden, by how far along it an edge has come. It dims towards its ends
  for (int32_t i = 0; i < 256; i++) all += glow(i);
  for (int32_t i = 0; i <= 256; i++) sum_[i] = (uint8_t)(so * 255 / all), so += glow(i);
  for (int32_t i = 0; i < 2 * EDGE + 257; i++) hid_[i] = i < EDGE ? 0 : 255;
  fine_ = -1;
  for (int32_t i = 0; i <= 1024; i++) arch_[i] = (uint16_t)root((uint32_t)(1048576 - i * i) * 1024);  // half a circle, 32768 high
  arch_[1025] = 0;
  const int32_t fx = deal(2), fy = deal(2);  // each time it is switched on they hang the other way round or not, and a little off their places
  for (int32_t i = 0; i < N; i++) {
    int32_t a = HOOP[i][0] * 65536 / 360 + deal(2184) - 1092;
    if (fx) a = 32768 - a;
    if (fy) a = -a;
    a_[i] = a, d_[i] = deal(1536) - 768;
  }
  q_[0] = (deal(2400) - 1200) * 1024, q_[1] = (3200 + deal(2600)) * 1024, q_[2] = -(2000 + deal(2600)) * 1024;
  w_[0] = deal(2) ? 800000 : -800000, w_[1] = 700000, w_[2] = -900000;
  for (int32_t i = 0; i < 4; i++) x_[i] = (deal(25) - 12) * 65536, v_[i] = (deal(2) ? 9 : -9) * 65536;
  tune();
}

void update(float dt, const InputFrame& input) {
  float* const knob[4] = {&tubeK, &broadK, &bendK, &liftK};
  part_ += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000) * 16;
  const int32_t t = part_ / 15625;  // 1024 to a second, however long the frames are
  part_ -= t * 15625, rest_ = least(999, rest_ + t);
  bool moved = !on_;
  for (int32_t i = 0; i < 4; i++) {
    PFParams::apply(input, i, knob[i], LOW_[i], TOP_[i], (TOP_[i] - LOW_[i]) / 48.0f);
    const int32_t to = PFMath::ifloor((*knob[i] < LOW_[i] ? LOW_[i] : *knob[i] > TOP_[i] ? TOP_[i] : *knob[i]) * 65536.0f + 0.5f), d = to - k_[i];
    if (d) k_[i] = !on_ || mag(d) < 128 ? to : k_[i] + d * t / (t + GLIDE), moved = true;  // as the knobs stand when it starts
  }
  on_ = 1;
  if (moved) tune();
  if (input.btnPressed[0] && rest_ > 500) rest_ = 0, push_ = KNOCK[4];
  for (left_ += t; left_ >= STEP; left_ -= STEP) step();
}

static void shade(uint8_t* to, int32_t cx, int32_t cy, int32_t hx, int32_t hy, int32_t ux, int32_t uy, int32_t big, int32_t half, int32_t length) {  // what one lamp loses to one hoop round cx, cy, its hole round hx, hy, with the lamp lying along ux, uy
  int32_t r = 8388608 / length, fine = 0;  // how much of a lamp's length an LED is, 256 to all of it, and halved until the panel fits in the table
  while (r > 3600 << fine) fine++;
  r >>= fine;
  if (fine_ != fine) {  // the way from none of the lamp hidden to all of it
    fine_ = fine;
    for (int32_t i = 0; i < 256; i++) hid_[EDGE + i] = sum_[least(256, i << fine)];
  }
  const int32_t sx = wide(ux, r, 6), sy = wide(uy, r, 6), mx = -16 * uy, my = 16 * ux;  // how far along the lamp and how far across it one LED more takes it
  const int32_t S = ((63 * mag(sx)) >> 17) + ((127 * mag(sy)) >> 17) + 2, U = 256 >> fine, base = U >> 1, nc = wide(cy, ux, 14) - wide(cx, uy, 14);
  const int32_t reach = ((63 * mag(mx)) >> 17) + ((127 * mag(my)) >> 17) + 2, from = most(MID - reach, ((nc + 18912 - big - half) >> 6) + 1), till = least(MID + reach, (nc + 18975 + big + half) >> 6);
  if (from >= till) return;
  int32_t hi = -EDGE, lo = EDGE, up = -EDGE, dn = EDGE;
  for (int32_t z = 0; z < 2; z++) {  // along every line that runs with the lamp, where it comes to the hoop and where it leaves it: the outer rim, and then the inner
    const int32_t R = z ? big - half : big + half;
    const int64_t one = R < 64 ? 0 : 1099511627776LL / R;
    const int32_t x = z ? hx : cx, y = z ? hy : cy, n0 = wide(y, ux, 14) - wide(x, uy, 14), sc = wide(x, ux, 14) + wide(y, uy, 14);
    int16_t *p = edge_[2 * z], *q = edge_[2 * z + 1];
    for (int32_t i = from & ~1; i <= till; i += 2) {
      const int32_t n = mag(64 * i - 18912 - n0), in = R - n;
      int32_t h = 0;
      if (one && in > 0) {
        const int32_t t = wide(n, one, 24), e = t >> 6;
        h = wide(arch_[e] + ((((int32_t)arch_[e + 1] - (int32_t)arch_[e]) * (t & 63)) >> 6), R, 15);
        if (in < 256) h = least(h, (length * in) >> 8);
      }
      const int32_t a = clip(base + wide(sc + h, r, 16), -S, U + S), b = clip(base + wide(sc - h, r, 16), -S, U + S);
      p[i] = (int16_t)a, q[i] = (int16_t)b;
      if (z) lo = least(lo, a), up = most(up, b);
      else hi = most(hi, a), dn = least(dn, b);
    }
    for (int32_t i = from | 1; i < till; i += 2) p[i] = (int16_t)((p[i - 1] + p[i + 1]) >> 1), q[i] = (int16_t)((q[i - 1] + q[i + 1]) >> 1);  // every second line is halfway between its neighbours
  }
  for (int32_t i = from; i < till; i++) {  // rounding must not carry the hole past the rim: less than nothing hidden would come out black
    const int32_t p = edge_[0][i], q = edge_[1][i];
    edge_[2][i] = (int16_t)clip(edge_[2][i], q, p), edge_[3][i] = (int16_t)clip(edge_[3][i], q, p);
  }
  const bool far = hi + S > 0 && lo - S < U, near = up + S > 0 && dn - S < U;  // which of its two sides comes near the panel
  if (!far && !near) return;
  const uint8_t* const C = hid_ + EDGE;
  const int16_t *p = edge_[0], *q = edge_[1], *m = edge_[2], *n = edge_[3];
  if (!far) p = n, m = q;  // and then only that one is asked about
  const int32_t a0 = -((63 * sx) >> 1) - ((127 * sy) >> 1), b0 = MID * 65536 - ((63 * mx) >> 1) - ((127 * my) >> 1), first = from * 65536, last = till * 65536;
  const auto run = [=](uint8_t* o, int32_t b, int32_t a, int32_t x, int32_t end) {
    const uint8_t* const stop = o + end;
    o += x, a += x * sx, b += x * mx;
    if (far && near) for (; o < stop; o++, a += sx, b += mx) {
      const intptr_t i = b >> 16, c = a >> 16;
      const int32_t h = C[p[i] - c] - C[m[i] - c] + C[n[i] - c] - C[q[i] - c];
      *o = (uint8_t)((*o * (256 - h - (h >> 7)) + 128) >> 8);
    } else for (; o < stop; o++, a += sx, b += mx) {
      const intptr_t i = b >> 16, c = a >> 16;
      const int32_t h = C[p[i] - c] - C[m[i] - c];
      *o = (uint8_t)((*o * (256 - h - (h >> 7)) + 128) >> 8);
    }
  };
  // A row is only asked about where it crosses the hoop, with half a lamp and two LEDs to spare: inside the outer rim but not well inside the inner. In sixteenths of an LED, and looked for from where the last row found it
  const auto sq = [](int32_t v) { return v * v; };
  const int32_t rim = sq((big + half + length + 512) >> 4), well = big - half - length - 512, eye = well > 0 ? sq(well >> 4) : -1;
  int32_t from_ = 0, till_ = 0, open = 0, shut = 0;
  for (int32_t y = 0; y < H; y++, to += W) {
    const int32_t a = a0 + y * sy, b = b0 + y * my, out = rim - sq(16 * y - 1016 - (cy >> 4)), in = eye - sq(16 * y - 1016 - (hy >> 4));
    int32_t x = 0, end = W;
    if (mx > 0) x = b < first ? (first - b + mx - 1) / mx : 0, end = b < last ? least(W, (last - b + mx - 1) / mx) : 0;
    else if (mx < 0) x = b >= last ? (b - last) / -mx + 1 : 0, end = b >= first ? least(W, (b - first) / -mx + 1) : 0;
    else if (b < first || b >= last) end = 0;
    if (x >= end || out < 0) continue;
    const auto some = [=](int32_t x) { return sq(16 * x - 504 - (cx >> 4)) <= out; };
    const auto none = [=](int32_t x) { return sq(16 * x - 504 - (hx >> 4)) <= in; };
    const auto find = [=](int32_t& l, int32_t& r, int32_t x, int32_t end, const auto& is) {  // the one stretch of the row that is
      const int32_t was = l = clip(l, x, end);
      while (l > x && is(l - 1)) l--;
      while (l < end && !is(l)) l++;
      if (l == end) for (l = x; l < was && !is(l); l++) {}
      if (l == end || !is(l)) { l = r = x; return; }
      r = clip(r, l + 1, end);
      while (r < end && is(r)) r++;
      while (!is(r - 1)) r--;
    };
    find(from_, till_, x, end, some);
    if (from_ == till_) continue;
    if (in < 0) open = shut = till_;
    else find(open, shut, from_, till_, none);
    if (open == shut) run(to, b, a, from_, till_);
    else run(to, b, a, from_, open), run(to, b, a, shut, till_);
  }
}

void draw() {
  const int32_t away = (apart_ + (fly_ >> 10) * left_) >> 8, round = ((q_[0] + (w_[0] >> 10) * left_) >> 8) - roll_;
  for (int32_t k = 0; k < 2; k++) {
    const int32_t turn = ((q_[k + 1] + (w_[k + 1] >> 10) * left_) >> 8) + TURN[k], ux = sine(turn + 16384), uy = sine(turn);
    const int32_t lx = ((x_[2 * k] + (v_[2 * k] >> 10) * left_) >> 8) + ((away * HANG[k][0]) >> 4), ly = ((x_[2 * k + 1] + (v_[2 * k + 1] >> 10) * left_) >> 8) + ((away * HANG[k][1]) >> 4);
    for (int32_t i = 0; i < W * H; i++) lit_[k][i] = 255;
    for (int32_t i = 0; i < N; i++) {
      const int32_t g = far_[i], a = a_[i] + round, D = off_[i] + big_[i], fx = sine(a + 16384), fy = sine(a), skew = (half_[i] * SKEW[i]) >> 8;
      const int32_t drawn = (near_[i] * ((PULL[k] * pull_) >> 12)) >> 8;
      const int32_t cx = wide(fx, D, 14) + wide(ux, drawn, 14) - g * HANG[k][0] - ((near_[i] * lx) >> 8), cy = wide(fy, D, 14) + wide(uy, drawn, 14) - g * HANG[k][1] - ((near_[i] * ly) >> 8);  // where the middle of its shadow lies
      shade(lit_[k], cx, cy, cx - ((fy * skew) >> 14), cy + ((fx * skew) >> 14), ux, uy, big_[i], half_[i], most(SHARP, (near_[i] * long_) >> 8));
    }
  }
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  PFCanvas::clear();
  const uint8_t *p = lit_[0], *q = lit_[1];
  for (int32_t y = 0; y < H; y++) for (int32_t x = 0; x < W; x++) {
    uint32_t t = tone_[*p++] + tone_[256 + *q++];
    if (t & 0x10040100u) t = (uint32_t)least(255, (int32_t)(t & 1023)) | (uint32_t)least(255, (int32_t)((t >> 10) & 1023)) << 10 | (uint32_t)least(255, (int32_t)(t >> 20)) << 20;  // where both lamps are bright
    PFCanvas::setPixel(x, y, (uint8_t)t, (uint8_t)(t >> 10), (uint8_t)(t >> 20));
  }
  PFCanvas::present();
}
}  // namespace LineSource
