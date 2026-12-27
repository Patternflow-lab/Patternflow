// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: One Good Turn
// Author:  patternflow-lab
// Lineage: original, pattern round 727. Each LED keeps only the moment the thread last went over it and how strong it was there, and the sail is worked out from that when the picture is drawn
// Twin:    incoming/pattern-study/patterns/one-good-turn.js (the JavaScript is the source of truth)
//
// The device's copy of One Good Turn, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. The thread turns by one step sixty times a second. A step asks of an
// LED on which side of the thread it lay before and after, about ten
// multiplies, and goes on from there by as many LEDs as the thread cannot have
// reached. Only an LED the thread went over is written, with one divide for the
// moment. How bright the sail is after every moment is put in a list of 513
// once a step. Drawing reads a mark with two multiplies and one look-up, and
// adds each LED to its eight neighbours three rows at a time. The thread is
// painted last, only in the part of a row the step found it in. The first frame
// runs 300 steps of four ticks each. Nothing is a float but the knobs, and
// nothing is allocated after setup(). PFMem gives 48 KB, 32 for the moments and
// 16 for the light an older sail left. The sines, the lists, the colours and
// the three rows are 9 KB of statics.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace OneGoodTurn {
const char* NAME = "One Good Turn";
const char* const KNOB_LABELS[4] = {"Bend", "Trail", "Gap", "Hue"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W_ = FRAME_W, H_ = FRAME_H, TICK = 16667;  // a tick is in microseconds, 60 a second
constexpr int32_t PAST = 16, LONGEST = 33000;  // the clock counts sixteenths of a tick in 20 bits, and nothing is seen for longer than LONGEST of them
constexpr uint32_t CLOCK = 0xfffff, QUARTER = 1073741824;
constexpr int32_t THICK = 770, THIN = 380, FINE = 210;  // the thread from its middle to its edge, 256ths of an LED, and how fine it may get where it is steep
constexpr int32_t TURN = 1080000, ROAM = 1400000, RISE = 900000;  // about a minute a round, and as slow from side to side and up and down
constexpr uint32_t SAILS[5][6] = {  // five sails, dark to bright
  {0x000000, 0x1d6067, 0x31a888, 0x50d38e, 0x94eaa6, 0xd9f4ca},
  {0x000000, 0x0f126d, 0x1633b3, 0x2263c0, 0x549ed4, 0xb4e1ef},
  {0x000000, 0x1d135a, 0x46309f, 0x7a50c6, 0xb17fd8, 0xdcbaeb},
  {0x000000, 0x390c48, 0x8e245d, 0xc63c5f, 0xd4707c, 0xe7b2ad},
  {0x000000, 0x64101a, 0xc02f27, 0xc9513b, 0xd88754, 0xeac383},
};
constexpr uint32_t THREADS[5][6] = {  // and the thread each goes with
  {0x000000, 0x4b1c10, 0xb86433, 0xdfa25b, 0xecca8f, 0xf6e8bb},
  {0x000000, 0x592814, 0xba8135, 0xe8c168, 0xf1de94, 0xf8f2be},
  {0x000000, 0x592814, 0xba8135, 0xe8c168, 0xf1de94, 0xf8f2be},
  {0x000000, 0x592814, 0xba8135, 0xe8c168, 0xf1de94, 0xf8f2be},
  {0x000000, 0x1d1651, 0x463aa7, 0x7369cb, 0xa89ede, 0xd8d3f0},
};

float bendK = 0.0f, trailK = 2.0f, gapK = 0.0f, hueK = 0.06f;  // where the Lab opens them

// Where the thread is: its middle in 256ths of an LED, the way it points, half its length, 2^26 over that, how far it bends, which end is nearer, where along it it hardly moves, how steep it gets, how much it is curled, where along it it ends, how far from it its light reaches, and how fast the distance to it and the distance along it can change from an LED to the next, both upside down.
struct Pose { int32_t x, y, c, s, reach, inv, bend, near_, rest, steep, curl, end, wide, tame, along; };

static int16_t SIN[1281], glow[513], row_[3][FRAME_W];
static uint32_t sail[512], thread_[512];
static int8_t from_[FRAME_H], to_[FRAME_H];  // where in each row the thread itself lies
static uint32_t* mark = nullptr;  // for each LED the moment the thread last went over it, 20 bits, and how strong it was, 12
static uint16_t* left_ = nullptr;  // and the light an older sail still gave there
static Pose at[2];
static uint32_t turn = 0, roam = 0, rise = 0, grow = 0, sway = 0, lean = 0, drift = 0, now_ = 0;
static int32_t k_[4], want[4], acc = 0, run_ = 0, rush = 0, rate = TURN, hue = -1, stay = 942, here = 0;
static bool first = true;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t iabs(int32_t v) { return v < 0 ? -v : v; }
static inline int32_t mix(int32_t a, int32_t b, int32_t t) { return a + (((b - a) * t) >> 8); }
static inline int32_t ease(int32_t v) { return (v * v * (768 - 2 * v)) >> 16; }
static inline int32_t sine(uint32_t a) {  // Q14, between the steps too
  const uint32_t i = a >> 22;
  return SIN[i] * 4 + (((SIN[i + 1] - SIN[i]) * (int32_t)((a >> 14) & 255)) >> 6);
}
static inline int32_t cosine(uint32_t a) { return sine(a + QUARTER); }
static uint32_t hash(uint32_t n) {
  uint32_t h = (n * 374761393u) ^ 0x5bd1e995u;
  h = (h ^ (h >> 13)) * 1103515245u;
  return h ^ (h >> 16);
}

static inline int32_t slant(const Pose& p, int32_t z) {  // how much longer than its shadow the thread is there, 256ths
  const int32_t a = (iabs(3 * z - 1843) * p.curl) >> 12, b = imin(a, 256);
  return imax(a, 256) + ((b * b * 106) >> 16);
}

static void place(Pose& p) {
  const uint32_t aim = turn + (uint32_t)(k_[0] * (k_[0] < 0 ? -350153 : 699496));  // bending it turns its middle one way, and half of that is taken back
  const int32_t c = cosine(aim), n = sine(aim), bent = k_[0] < 0 ? mix(230, 0, -k_[0]) : mix(230, 720, k_[0]);
  p.c = c, p.s = n;
  p.reach = 20500 + ((sine(grow) * 1200) >> 14);
  p.inv = 67108864 / p.reach;
  p.curl = (bent * (170 + ((sine(lean) * 86) >> 14))) >> 8, p.bend = (p.reach * p.curl) >> 8;
  p.x = 8192 + ((sine(roam) * 4200) >> 14), p.y = 16384 + ((sine(rise) * 7600) >> 14);
  p.near_ = (sine(grow) * 62) >> 14;
  const int32_t vx = ((cosine(roam) * 4200) >> 14) * (ROAM >> 10), vy = ((cosine(rise) * 7600) >> 14) * (RISE >> 10);  // how fast its middle goes, in the units of its turning
  p.rest = clip(((((vx >> 9) * n - (vy >> 9) * c) >> 14) * 4096) / ((((rate >> 10) * p.reach) >> 9) + 1), -9000, 9000);
  p.steep = (bent * 23) >> 3, p.end = k_[0] < 0 ? 4200 : mix(4200, 3000, k_[0]), p.wide = imax(THICK, (FINE * slant(p, (p.end * p.end) >> 12)) >> 8);
  p.tame = imin(20000, 65536 / ((iabs(n) >> 6) + ((iabs(c) * p.steep) >> 14) + 1)), p.along = 65536 / ((iabs(c) >> 6) + 1);
}

// How far an LED is to one side of the thread, 256ths of an LED, how far along it, 4096 at the end, and the square of that.
struct Spot { int32_t f, u, z; };
static inline Spot side(const Pose& p, int32_t X, int32_t Y) {
  const int32_t u = (X * p.inv) >> 14, w = clip(u, -4300, 4300), z = (w * w) >> 12;
  return {Y - ((((w * (z - 1843)) >> 12) * p.bend) >> 12), u, z};
}
static inline int32_t strong(const Pose& p, int32_t u) { return (ease(clip(((p.end - iabs(u)) * 57) >> 9, 0, 256)) * (194 + ((u * p.near_) >> 12))) >> 8; }  // how strong the thread is there: it thins away to its ends, and one end is nearer
static inline int32_t since(uint32_t m) { return imin(512, (imin(LONGEST, (int32_t)((now_ - (m >> 12)) & CLOCK)) * stay) >> 15); }  // which part of its stay a mark is in
static inline int32_t past(const Pose& p, int32_t u) { return ((((iabs(u) - 4300) * p.reach) >> 16) * p.along) >> 12; }  // how many LEDs of a row lie beyond the end of the thread from here

static void sweep(const Pose& a, const Pose& b, int32_t ticks) {  // marks every LED the thread went over between two places
  const int32_t span = ticks * PAST;
  const int32_t dc = iabs(b.c - a.c), ds = iabs(b.s - a.s), wide = imax(iabs(128 - b.x), iabs(16256 - b.x)), shift = iabs(b.x - a.x) + iabs(b.y - a.y);
  const int32_t least = ((shift * (256 + b.steep)) >> 8) + iabs(b.bend - a.bend) + ((iabs(b.inv - a.inv) * b.bend) >> 9) + 64;
  for (int32_t y = 0; y < H_; y++) {
    const int32_t ax = (128 - a.x) * a.c + (y * 256 + 128 - a.y) * a.s, ay = (y * 256 + 128 - a.y) * a.c - (128 - a.x) * a.s;
    const int32_t bx = (128 - b.x) * b.c + (y * 256 + 128 - b.y) * b.s, by = (y * 256 + 128 - b.y) * b.c - (128 - b.x) * b.s;
    const int32_t high = iabs(y * 256 + 128 - b.y), most = imax(b.wide, least + ((high * dc + wide * ds) >> 14) + ((((wide * dc + high * ds) >> 14) * b.steep) >> 8));  // the most that the distance from an LED in this row to the thread can have changed between the two, and enough to see all of the thread itself
    int32_t from = W_, to = -1;
    for (int32_t x = 0; x < W_;) {
      const int32_t X = x * 256;
      const Spot n = side(b, (bx + X * b.c) >> 14, (by - X * b.s) >> 14);
      const int32_t f = n.f, u = n.u, far = iabs(f);
      if (far > most) {  // the thread cannot have been here: go on to the next LED it could have reached
        x += imax(imax(1, ((far - most) * b.tame) >> 16), past(b, u));
        continue;
      }
      if (far < b.wide && u > -4300 && u < 4300) { to = x; if (from > x) from = x; }  // the thread itself lies here
      const int32_t g = side(a, (ax + X * a.c) >> 14, (ay - X * a.s) >> 14).f;
      const int32_t l = (f > 0) == (g > 0) ? 0 : strong(b, u);  // nothing if it is on the same side before and after
      if (l > 0) {
        const int32_t i = y * W_ + x;
        const uint32_t m = mark[i];
        if (m) left_[i] = (uint16_t)imin(4095, left_[i] + ((glow[since(m)] * (int32_t)(m & 255)) >> 6));  // what the last sail still gave here melts away under the new one
        mark[i] = (((now_ - (uint32_t)span + (uint32_t)((span * g) / (g - f))) & CLOCK) << 12) | (uint32_t)l;
      }
      x++;
    }
    from_[y] = (int8_t)from, to_[y] = (int8_t)to;
  }
}

static void step(int32_t ticks) {
  for (int32_t n = 0; n < ticks; n++) {
    for (int32_t i = 0; i < 4; i++) { const int32_t d = want[i] - k_[i], e = d >> 3; k_[i] += e ? e : (d > 0 ? 1 : 0); }
    run_ -= (run_ + 31) >> 5, rush += (run_ - rush) >> 3;  // a tap
    rate = TURN + sine(sway) * 28 + rush * 65536;  // it nearly stops and then goes on, twice in a round
    turn += (uint32_t)rate;
    roam += ROAM, rise += RISE, grow += 730000, sway += 1310000, lean += 940000, drift += 239000;
    now_ = (now_ + PAST) & CLOCK;
  }
  const int32_t t = k_[1] - 256, far = t < 256 ? 0 : ((t - 256) * t) >> 9, peak = k_[2] < 0 ? mix(3200, 260, -k_[2]) : mix(3200, 7400, k_[2]), tail = t < 256 ? mix(1300, 7600, t) : mix(7600, 24500, far), low = mix(64, 8, far);  // the sail is brightest 3.3 seconds behind the thread, 0.3 to 7.7, and gone 7.9 after that, 1.4 to 26
  const int32_t up = 16777216 / peak, down = 16777216 / tail, melt = (380000 / tail) * ticks, span = peak + tail;
  stay = 16777216 / span;
  for (int32_t i = 0; i < 512; i++) {  // how bright the sail is, 1024ths, over the 512 parts of its stay
    const int32_t age = (i * span) >> 9;
    if (age < peak) { glow[i] = (int16_t)(4 * (ease(clip(((age * up) >> 15) - 256, 0, 256)))); continue; }
    const int32_t v = clip(((span - age) * down) >> 16, 0, 256);
    glow[i] = (int16_t)(4 * (((low + ((v * v * (256 - low)) >> 16)) * imin(256, v * 14)) >> 8));  // it cools to a quarter and ends quickly there, so there is no haze, and a long one cools almost to nothing
  }
  uint16_t* l = left_;
  for (int32_t i = 0; i < W_ * H_; i++, l++) if (*l) *l = (uint16_t)imax(0, *l - ((*l * melt) >> 12) - 1);
  here ^= 1;
  place(at[here]);
  sweep(at[here ^ 1], at[here], ticks);
}

void setup() {
  if (!mark) mark = (uint32_t*)PFMem::alloc(W_ * H_ * sizeof(uint32_t));
  if (!left_) left_ = (uint16_t*)PFMem::alloc(W_ * H_ * sizeof(uint16_t));
  if (!mark || !left_) return;
  for (int32_t i = 0; i <= 512; i++) {  // Q12, Bhaskara's rational sine, a turn and a quarter so that the cosine reads from the same table
    const int32_t v = i * (512 - i), q = (int32_t)(((int64_t)v * 65536) / (1310720 - 4 * v));
    SIN[i] = (int16_t)q, SIN[i + 512] = (int16_t)-q;
    if (i <= 256) SIN[i + 1024] = (int16_t)q;
  }
  memset(mark, 0, W_ * H_ * sizeof(uint32_t));
  memset(left_, 0, W_ * H_ * sizeof(uint16_t));
  memset(at, 0, sizeof(at));
  memset(glow, 0, sizeof(glow));
  first = true, acc = 0, run_ = 0, rush = 0, rate = TURN, hue = -1, stay = 942, here = 0;
}

void update(float dt, const InputFrame& input) {
  if (!mark || !left_) return;
  static float* const knob[4] = {&bendK, &trailK, &gapK, &hueK};
  static const float RANGE[4][2] = {{-1.0f, 1.0f}, {1.0f, 3.0f}, {-1.0f, 1.0f}, {0.0f, 1.0f}};
  for (int32_t i = 0; i < 4; i++) {
    const float lo = RANGE[i][0], hi = RANGE[i][1];
    PFParams::apply(input, i, knob[i], lo, hi, (hi - lo) / 48.0f);
    want[i] = clip(PFMath::ifloor(*knob[i] * 256.0f + 0.5f), i == 1 ? 256 : i == 3 ? 0 : -256, i == 1 ? 768 : 256);
  }
  if (first) {
    first = false;
    const uint32_t seed = esp_random();
    for (int32_t i = 0; i < 4; i++) k_[i] = want[i];
    turn = hash(seed), roam = hash(seed + 1), rise = hash(seed + 2), grow = hash(seed + 3), sway = hash(seed + 4), lean = hash(seed + 5), drift = hash(seed + 6);
    now_ = 0;
    place(at[here]);
    for (int32_t i = 0; i < 300; i++) step(4);  // it has been turning for a while
  }
  if (input.btnPressed[0]) run_ = 900;
  acc += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  const int32_t due = acc / TICK;
  if (due) acc -= due * TICK, step(due);
}

static void dye(uint32_t* T, const uint32_t (*all)[6], int32_t t, bool far) {  // 512 amounts of light in the colours the last knob chooses, between two sets. For the thread the stronger light wins there, as the mean of two far colours is grey
  const uint32_t *A = all[t >> 8], *B = all[imin(4, (t >> 8) + 1)];
  const int32_t r = far ? clip(((t & 255) - 96) * 4, 0, 256) : t & 255, a = imin(256, 512 - r * 2), b = imin(256, r * 2);
  for (int32_t i = 0; i < 512; i++) {
    const int32_t v = i * 5, n = v >> 9, f = (v & 511) >> 1;
    uint32_t c = 0;
    for (int32_t k = 16; k >= 0; k -= 8) {
      const int32_t g = mix((A[n] >> k) & 255, (A[n + 1] >> k) & 255, f), h = mix((B[n] >> k) & 255, (B[n + 1] >> k) & 255, f);
      c = (c << 8) | (uint32_t)(far ? imax((g * a) >> 8, (h * b) >> 8) : mix(g, h, r));
    }
    T[i] = c;
  }
}

static void read(int32_t y, int16_t* R) {  // the light in one row, each LED with a little of the two beside it
  uint32_t* m = mark + y * W_;
  const uint16_t* l = left_ + y * W_;
  int32_t a = 0, b = 0;
  for (int32_t x = 0; x < W_; x++, m++, l++) {
    int32_t c = *l;
    if (*m) {
      const int32_t age = (int32_t)((now_ - (*m >> 12)) & CLOCK);
      if (age >= LONGEST) *m = 0;
      else c = imin(4095, c + ((glow[imin(512, (age * stay) >> 15)] * (int32_t)(*m & 255)) >> 6));
    }
    if (!x) a = b = c;
    else R[x - 1] = (int16_t)(a + 2 * b + c), a = b, b = c;
  }
  R[W_ - 1] = (int16_t)(a + 3 * b);
}

void draw() {
  if (!mark || !left_) return;
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  const Pose& p = at[here];
  const int32_t own = clip(((k_[3] - 15) * 1087) >> 8, 0, 1023), tone = clip(own + ((sine(drift) * 36) >> 14), 0, 1023);  // the first set as far as 0.06, where the knob opens, and the sail drifts a little way to the next and back in five minutes
  if (hue != tone * 1024 + own) hue = tone * 1024 + own, dye(sail, SAILS, tone, false), dye(thread_, THREADS, own, true);
  int16_t *A = row_[0], *B = row_[1], *C = row_[2];
  read(0, B), memcpy(A, B, sizeof(row_[0]));
  for (int32_t y = 0; y < H_; y++) {
    if (y < H_ - 1) read(y + 1, C); else memcpy(C, B, sizeof(row_[0]));
    const int32_t from = from_[y], to = to_[y], px = (128 - p.x) * p.c + (y * 256 + 128 - p.y) * p.s, py = (y * 256 + 128 - p.y) * p.c - (128 - p.x) * p.s;
    for (int32_t x = 0; x < W_; x++) {
      uint32_t c = sail[(A[x] + 2 * B[x] + C[x]) >> 7];
      if (x >= from && x <= to) {  // the thread itself, over the sail and soft at its edge
        const Spot o = side(p, (px + x * 256 * p.c) >> 14, (py - x * 256 * p.s) >> 14);
        const int32_t d = iabs(o.f), q = d < p.wide ? strong(p, o.u) : 0;
        if (q > 0) {
          const int32_t slow = ease(clip(256 - ((iabs(o.u - p.rest) * 77) >> 10), 0, 256)), thick = imax(mix(THIN, THICK, slow), (FINE * slant(p, o.z)) >> 8);  // the slower it goes the thicker and hotter it burns
          const int32_t e = (ease(clip(((thick - d) * 256) / (thick - 60), 0, 256)) * imin(256, q * 2)) >> 8;
          const uint32_t b = thread_[(mix(205, 256, slow) * q) >> 7];
          c = ((uint32_t)mix(c >> 16, b >> 16, e) << 16) | ((uint32_t)mix((c >> 8) & 255, (b >> 8) & 255, e) << 8) | (uint32_t)mix(c & 255, b & 255, e);
        }
      }
      if (c & 0xf0f0f0u) PFCanvas::setPixel(x, y, (uint8_t)(c >> 16), (uint8_t)(c >> 8), (uint8_t)c);  // under 16 the panel shows nothing
    }
    int16_t* o = A;
    A = B, B = C, C = o;
  }
  PFCanvas::present();
}
}  // namespace OneGoodTurn
