// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: By Turns
// Author:  patternflow-lab
// Lineage: original, pattern round 709
// Twin:    incoming/pattern-study/patterns/by-turns.js (the JavaScript is the source of truth)
//
// The device's copy of By Turns, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integers. A tick, 60 a second, moves four knobs and five
// angles by an add each and has no division. A frame works out every strip
// that can touch the panel, six at the opening and 22 at most, at 128 places
// along it. Every fourth place takes two sines for how far it has turned and
// where its middle is. Each takes three lookups, six multiplies and one
// division, for how wide the strip looks there and how fast light goes across
// it. The colours are 768 table entries, made again every frame. A strip then
// goes over the LEDs it covers and no others, at two multiplies and one lookup
// each, and two multiplies more on its soft edge. Towards the flower that
// turns round. Every LED looks up where it lies along the bent strips and
// across them, and starts from the strip its neighbour was on, so it moves on
// by one at most as a rule. An LED takes two multiplies a colour there, six on
// a soft edge, and two more while K3 is on the way. One with both films on it
// takes three multiplies and five lookups for its colour, one with a single
// film takes one and two, and bare wall none. The bend round the middle and
// the gleam are tables built in setup(). No LED takes a division or libm, and
// nothing is allocated after setup().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace ByTurns {
const char* NAME = "By Turns";
const char* const KNOB_LABELS[4] = {"Twist", "Strips", "Cross", "Meet"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t TICK = 16667;  // microseconds, 60 ticks a second
constexpr int32_t MOST = 14, MID = 6;  // strips of one colour there are tables for, and the one at the middle of the panel
constexpr int32_t LONG = 128;  // how long a strip's table is, in LEDs
static const int32_t WIDE[5] = {28160, 22016, 16384, 9728, 5376};  // from one strip to the next of its colour at the five whole settings of K2, in 256ths of an LED
static const int32_t FILMS[3][3] = {{220, 132, 68}, {172, 48, 84}, {14, 60, 24}};  // the two films in full light, and what is added where one lies on the other
static const int32_t DEEP[3][3] = {{204, 34, 36}, {96, 24, 100}, {14, 60, 24}}, WALL[3] = {14, 11, 28};  // what those lean to in little light, and the wall
constexpr int32_t WAVES = 3, LAST = 114;  // half turns on the way at once, and the ticks one takes to leave the panel
static const uint32_t SPEED[5] = {1100000, 3420000, 4000000, 3650000, 1310000};  // 2^32 to a turn: a tenth of the turning, the wave along a strip, the sway of each colour, and one colour closing on the other
constexpr int32_t DRIFT = 24;  // how fast they all go sideways, 65536ths of a spacing a tick

float twistK = 0.0f, stripsK = 2.0f, crossK = 0.0f, meetK = 0.06f;  // where the Lab opens them

// what one strip is, one LED along it
struct Place {
  int16_t half;  // how wide it looks on either side of its middle, in 256ths of an LED
  int16_t axis;  // where its middle is
  uint16_t rec;  // how far across it an LED further from there is
  int16_t slope;  // how far out its edge goes for each LED along, Q8
  uint8_t turn;  // how far it has turned, 128 steps
  uint8_t near;  // how much nearer its edge is than it is along the row
};

static uint16_t OPEN[513], REACH[256], CUT[512];
static int16_t SIN[1025];
static uint8_t EVEN[1025], on[2][FRAME_W];
static int32_t ROW[2][FRAME_H];
static uint32_t PAINT[3][256];
static uint8_t* GLEAM = nullptr;  // how a strip shines as it turns, by how far it has (128 steps) and the place across it (64): one gleam, a little more light at the edges, and more all over the nearer it is to standing on edge
// for the flower: what one LED is once they are bent half of the way round the middle of the panel
struct Bend {
  int16_t side;    // where it is across the strips, in 256ths of an LED
  uint16_t along;  // where it is along them, in 16ths
  uint16_t swift;  // and how fast that goes, Q8
};
static Bend* BEND = nullptr;
static Place* P = nullptr;
static uint32_t t_[5], id_;
static int32_t k_[4], want[4], wave[WAVES], acc, part_, flip_;
static bool fresh = true;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t mix(int32_t a, int32_t b, int32_t t) { return a + (((b - a) * t) >> 8); }
// the sine of an angle in 65536ths of a turn, Q14
static inline int32_t sin16(int32_t a) {
  const int32_t i = (a >> 6) & 1023;
  return SIN[i] + (((SIN[i + 1] - SIN[i]) * (a & 63)) >> 6);
}
static inline int32_t sl(int32_t i) { return (int32_t)(t_[i] >> 16); }
// how near a strip is to facing us when it has turned this far, 0 to 512
static inline int32_t look(int32_t th) {
  const int32_t c = sin16(th + 16384);
  return (c < 0 ? -c : c) >> 5;
}

// 0 to 32768 as t goes from 0 to 1024, gently at both ends
static inline int32_t ease(int32_t t) { return t <= 0 ? 0 : t >= 1024 ? 32768 : (((t * t) >> 5) * (3072 - 2 * t)) >> 10; }

// the root of n, bit by bit
static int32_t root(uint32_t n) {
  uint32_t r = 0;
  for (uint32_t b = 32768; b; b >>= 1)
    if ((r + b) * (r + b) <= n) r += b;
  return (int32_t)r;
}

void setup() {
  if (!GLEAM) GLEAM = (uint8_t*)PFMem::alloc(128 * 64);
  if (!BEND) BEND = (Bend*)PFMem::alloc(FRAME_W * FRAME_H * sizeof(Bend));
  if (!P) P = (Place*)PFMem::alloc((2 * MOST * LONG + 1) * sizeof(Place));
  for (int32_t i = 0; i <= 512; i++) {
    const int32_t v = i * (512 - i), q = (int32_t)(((int64_t)v * 262144) / (1310720 - 4 * v));
    SIN[i] = q;
    SIN[i + 512] = -q;
  }
  // how wide a strip looks by the cosine of its turn, never quite a line; and by the square of the slope of an edge, how much nearer it is than it is along the row, and how far out it can still touch an LED
  for (int32_t i = 0; i <= 512; i++) OPEN[i] = root(i * i * 61 + 786432);
  for (int32_t i = 0; i <= 1024; i++) EVEN[i] = imin(255, 2048 / root(64 + i));
  for (int32_t i = 1; i < 256; i++) REACH[i] = 52000 / i;
  if (GLEAM)
    for (int32_t i = 0; i < 128; i++) {
      const int32_t d = 4096 - OPEN[look(i * 512 + 256)], thick = (((d * d) >> 12) * 90) >> 12;
      for (int32_t q = 0; q < 64; q++) {
        const int32_t c = imax(0, sin16(i * 512 + 10125 + (q * 2 - 63) * 182)), w = (c * c) >> 14, g = imin(255, (w * w) >> 20), e = q * 2 - 63;
        GLEAM[i * 64 + q] = imin(255, ((g * 160) >> 8) + ((e * e * 70) >> 12) + thick);
      }
    }
  if (BEND)
    for (int32_t y = 0, p = 0; y < FRAME_H; y++)
      for (int32_t x = 0; x < FRAME_W; x++, p++) {
        const int32_t a = 2 * x < 63 ? 63 - 2 * x : 2 * x - 63, b = 2 * y < 127 ? 127 - 2 * y : 2 * y - 127, t = imin(a, b) * 4096 / imax(a, b), v = t * 4096 / (4096 + ((((t * t) >> 12) * 1152) >> 12)), q = a < b ? v : 6434 - v;
        const int32_t f = clip(((y < 64 ? q : 12868 - q) * 1304) >> 14, 0, 1023) * 3, w = f & 1024 ? 1024 - (f & 1023) : f & 1023, far = root((a * a + b * b) * 16384);  // six petals, 1024 to half of one, and flatter the nearer the middle, so that they do not pinch
        BEND[p].side = (x * 256 - 8064 + far) >> 1;
        BEND[p].along = (y * 16 + 1016 + (((imin(2032, ease(w) >> 4) - 1016) * imin(256, far / 12)) >> 8)) >> 1;
        BEND[p].swift = (256 + imin(4096, ((w * (1024 - w)) >> 8) * 3756 / (imax(far, 12 * 256) + 64))) >> 1;
      }
  fresh = true;
}

static void step() {
  for (int32_t i = 0; i < 4; i++) k_[i] += (want[i] - k_[i]) >> 3;
  for (int32_t i = 0; i < 5; i++) t_[i] += SPEED[i];
  part_ += DRIFT;
  if (part_ >= 65536) part_ -= 65536, id_ = (id_ + 1) & 0xffff;
  for (int32_t i = 0; i < WAVES; i++)
    if (wave[i] && ++wave[i] > LAST) wave[i] = 0, flip_ ^= 32768;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &twistK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &stripsK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &crossK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &meetK, -1.0f, 1.0f, 2.0f / 48.0f);
  want[0] = clip(PFMath::ifloor(twistK * 256.0f + 0.5f), -256, 256) * 256;
  want[1] = clip(PFMath::ifloor(stripsK * 256.0f + 0.5f), 0, 1024) * 256;
  want[2] = clip(PFMath::ifloor(crossK * 256.0f + 0.5f), -256, 256) * 256;
  want[3] = clip(PFMath::ifloor(meetK * 256.0f + 0.5f), -256, 256) * 256;
  if (fresh) {
    fresh = false;
    acc = 0, part_ = 0, flip_ = 0;
    for (int32_t i = 0; i < 5; i++) t_[i] = esp_random();
    id_ = esp_random() & 0xffff;
    for (int32_t i = 0; i < 4; i++) k_[i] = want[i];
    for (int32_t i = 0; i < WAVES; i++) wave[i] = 0;
  }
  if (input.btnPressed[0])
    for (int32_t i = 0; i < WAVES; i++)
      if (!wave[i]) {
        wave[i] = 1;
        break;
      }
  acc += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  for (; acc >= TICK; acc -= TICK) step();
}

// how far a strip has turned and where its middle is, every fourth LED along it
struct Way {
  int32_t a, run, full, sway, off, skew, hang, r1, r2;
};
static int32_t angle(const Way& w, int32_t n) {
  int32_t th = w.a + n * 4 * w.run + ((((sin16(n * 1460 + w.r2 * 256 + sl(1)) * 8344) >> 14) * w.sway) >> 8);
  for (int32_t i = 0; i < WAVES; i++)
    if (wave[i]) th += ease((wave[i] * 2 + n * 4 - 142 - (w.r1 >> 4)) * 16);
  return th;
}
// how wide it looks when it has turned this far
static inline int32_t seen(const Way& w, int32_t th) {
  const int32_t v = OPEN[look(th)];
  return v + (((4096 - v) * w.full) >> 8);
}
static inline int32_t middle(const Way& w, int32_t n) { return w.off + ((sin16(n * 1920 + w.r1 * 256 + sl(1)) * w.hang + (n * 4 - 64) * w.skew * 256) >> 14); }

static int32_t veil;  // how much light there is in a film that faces us

// how much light a film has over one LED: f is how far from the middle of the strip, Q8, o the place along it, and e how far inside the edge that is, Q16, 52000 for all of an LED
static inline __attribute__((always_inline)) int32_t over(int32_t f, const Place& o, int32_t e) {
  const int32_t l = imin(255, veil + GLEAM[o.turn * 64 + (clip(256 + ((f * o.rec) >> 15), 0, 511) >> 3)]);
  return e < 52000 ? (l * ((e * 79 + 4194304) >> 15)) >> 8 : l;
}

// one row on the way to the flower, which is there to bloom 256ths: every LED asks which strip of each colour it is on, from the one its neighbour was on
struct Near {
  const Place *strip, *first, *last;
  int32_t mid;
};
template <bool THERE>
static inline __attribute__((always_inline)) uint8_t ask(Near& s, const Bend& q, int32_t m, int32_t c0, int32_t c1, int32_t wide, int32_t bloom, int32_t tilt) {
  int32_t f = m - s.mid;
  while (f >= wide >> 1 && s.strip < s.last) s.strip += LONG, s.mid += wide, f -= wide;
  while (f < -(wide >> 1) && s.strip > s.first) s.strip -= LONG, s.mid -= wide, f += wide;
  const Place& o = s.strip[c0];
  f -= o.axis;
  const int32_t out = o.half + ((((&o)[1].half - o.half) * c1) >> 4) - (f < 0 ? -f : f);
  if (out <= -813) return 0;  // too far out for the softest edge
  if (out >= 813) return over(f, o, 52000);
  const int32_t v = clip((o.slope * (THERE ? q.swift : mix(256, q.swift, bloom))) >> 8, -1024, 1024), e = out * EVEN[imin(1024, ((v * v) >> 10) + tilt)];
  return e > -52000 ? over(f, o, e) : 0;
}
template <bool THERE>
static void bent(int32_t y, const int32_t* row, const int32_t* first, int32_t wide, int32_t bloom, int32_t tilt) {
  const Bend* q = BEND + y * FRAME_W;
  Near a = {P + MID * LONG, P, P + (MOST - 1) * LONG, first[0] - row[0]}, b = {P + (MOST + MID) * LONG, P + MOST * LONG, P + (2 * MOST - 1) * LONG, first[1] - row[1]};
  for (int32_t x = 0; x < FRAME_W; x++, q++) {
    const int32_t m = THERE ? q->side : mix(x * 256 - 8064, q->side, bloom), c = THERE ? q->along : mix(y * 16, q->along, bloom);
    on[0][x] = ask<THERE>(a, *q, m, c >> 4, c & 15, wide, bloom, tilt);
    on[1][x] = ask<THERE>(b, *q, m, c >> 4, c & 15, wide, bloom, tilt);
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!GLEAM || !BEND || !P) {
    PFCanvas::present();
    return;
  }
  const int32_t k1 = k_[0] >> 8, k2 = k_[1] >> 8, k3 = k_[2] >> 8, k4 = k_[3] >> 8, tight = clip(k1, 0, 256), loose = clip(-k1, 0, 256), apart = clip(k4, 0, 256), meet = clip(-k4, 0, 256);
  const int32_t at = imin(3, k2 >> 8), wide = mix(WIDE[at], WIDE[at + 1], k2 - at * 256), inv = 268435456 / wide;  // LEDs, Q8, to strips, Q12, over 2^16
  const int32_t bloom = clip(-k3, 0, 256), bend = bloom >> 1, lean = (112 * (256 - bend) + clip(k3, 0, 256) * 170) >> 8, tilt = (lean * lean) >> 8;  // Q8
  // what each film looks like by how much light is in it, and what the two add where they meet; and by the light in one, how much of the other is left there, the amber by the plum and then the plum by the amber
  for (int32_t z = 0; z < 3; z++) {
    const int32_t* of = FILMS[z];
    const int32_t* deep = DEEP[z];
    const int32_t most = imax(0, (z < 2 ? 256 + ((meet * 40) >> 8) : 256 - apart) - ((loose * 60) >> 8));
    for (int32_t i = 0; i < 256; i++) {
      const int32_t v = imin(255, (i * most) >> 8);
      PAINT[z][i] = (uint32_t)((((v * mix(deep[0], of[0], v)) >> 8) << 20) | (((v * mix(deep[1], of[1], v)) >> 8) << 10) | ((v * mix(deep[2], of[2], v)) >> 8));  // ten bits each, so they can be added
    }
  }
  for (int32_t i = 0; i < 256; i++) {
    const int32_t there = imin(256, i * 3);
    CUT[i] = 256 - (((256 - there) * meet * 212) >> 16);
    CUT[256 + i] = CUT[i] - ((there * apart) >> 8);
  }
  veil = 48 + ((apart * 20 + meet * 20) >> 8);
  const int32_t room = 100 + ((apart * 40 + meet * -20 + tight * 14 + loose * 110) >> 8);
  const int32_t dark = 256 - ((meet * 80) >> 8), wr = (WALL[0] * dark) >> 8, wg = (WALL[1] * dark) >> 8, wb = (WALL[2] * dark) >> 8;
  const uint32_t wall = ((uint32_t)wr << 20) | (wg << 10) | wb;
  const int32_t twist = k1 < 0 ? (400 * (262 + k1)) >> 8 : 400 + ((k1 * 700) >> 8);  // 65536ths of a turn an LED
  const int32_t neck = (((wide * 30) >> 8) * tight) >> 8, own = (wide * (256 - bend) * 50) >> 16;
  Way w;
  w.sway = 256 - ((tight * 160 + loose * 220) >> 8), w.hang = (wide * 14 * (256 - imax((tight * 160) >> 8, loose))) >> 16;
  int32_t lay[2], from[2], to[2];
  for (int32_t z = 0; z < 2; z++) {
    const int32_t way = z ? 1 : -1;
    lay[z] = mix((MID << 12) + (part_ >> 4) + z * 2048 + ((sin16(sl(4)) * way * 700) >> 14), (MID << 12) + 2048 + z * 2048, bend);
    // how far this colour has gone sideways, row by row
    int32_t low = 1 << 20, high = -(1 << 20);
    for (int32_t y = 0; y < FRAME_H; y++) {
      const int32_t v = ((sin16(y * 219 + way * sl(2 + z)) * 896) >> 14) + ((way * lean * (2 * y - 127)) >> 1);
      ROW[z][y] = v;
      low = imin(low, v);
      high = imax(high, v);
    }
    from[z] = imax(0, ((((low - 8064 - bend * 42 - own) * inv) >> 16) + lay[z]) >> 12);
    to[z] = imin(MOST - 1, ((((high + 8064 + bend * 42 + own) * inv) >> 16) + lay[z]) >> 12);
    // how far each strip has turned all along it, how wide it looks there, where its middle is, and how much light is in it
    for (int32_t j = from[z]; j <= to[z]; j++) {
      const uint32_t h = ((((id_ + j) & 0xffff) * 2 + z + 1) * 0x9e3779b1u) >> 8;
      const int32_t r1 = h & 255, r2 = (h >> 8) & 255, r3 = h >> 16;
      w.a = (int32_t)((t_[0] * (uint32_t)((7 + ((r1 * 7) >> 8)) * (r2 > 127 ? 1 : -1))) >> 16) + r1 * 256 + flip_, w.run = ((((twist * mix(96 + r3, 100 + (r3 >> 1), tight)) >> 8) * (256 - ((bend * 130) >> 8))) >> 8) * ((j + (int32_t)id_ + z) & 1 ? 1 : -1);
      const int32_t most = ((wide >> 1) * imin(250, room + ((r3 * 110) >> 8))) >> 8, one = 8388608 / most;
      w.off = ((((wide >> 1) * (r2 - 128) * 20) >> 15) * (256 - tight)) >> 8, w.skew = (own * (r1 - 128)) >> 7, w.r1 = r1, w.r2 = r2;
      w.full = (bend * (190 - imin(4, imax(0, (j - MID) * 2 + z)) * 30)) >> 8;
      Place* o = P + (z * MOST + j) * LONG;
      int32_t n = 0, u = angle(w, n), wu = seen(w, u), mu = middle(w, n);
      for (; n < LONG >> 2; n++) {
        const int32_t v = angle(w, n + 1), wv = seen(w, v), mv = middle(w, n + 1);
        const int32_t slope = clip(((wv - wu) * (most >> 4)) >> 10, -1024, 1024), even = EVEN[imin(1024, ((slope * slope) >> 10) + (tilt >> 2))];  // Q8, LEDs out for each LED along
        for (int32_t i = 0; i < 4; i++, o++) {
          const int32_t th = u + (((v - u) * i) >> 2), c = seen(w, th);
          o->half = ((most * c) >> 12) - neck;
          o->rec = imin(65535, ((16777216 / c) * one) >> 12);
          o->axis = mu + (((mv - mu) * i) >> 2);
          o->turn = (th >> 9) & 127;
          o->near = even;
          o->slope = slope;
        }
        u = v, wu = wv, mu = mv;
      }
    }
  }
  for (int32_t y = 0; y < FRAME_H; y++) {
    memset(on, 0, sizeof(on));
    if (bloom) {
      int32_t row[2], first[2];
      for (int32_t z = 0; z < 2; z++) row[z] = (ROW[z][y] * (256 - bend)) >> 8, first[z] = ((MID * 4096 + 2048 - lay[z]) * wide) >> 12;
      if (bloom == 256)
        bent<true>(y, row, first, wide, bloom, tilt >> 2);
      else
        bent<false>(y, row, first, wide, bloom, tilt >> 2);
    } else {
      // otherwise every strip goes over the LEDs it covers
      for (int32_t z = 0; z < 2; z++)
        for (int32_t j = from[z]; j <= to[z]; j++) {
          const Place o = P[(z * MOST + j) * LONG + y];
          const int32_t mid = (((j * 4096 + 2048 - lay[z]) * wide) >> 12) - ROW[z][y] + 8064 + o.axis, out = o.half + REACH[o.near];
          for (int32_t x = imax(0, (mid - out + 255) >> 8), x1 = imin(FRAME_W - 1, (mid + out) >> 8); x <= x1; x++) {
            const int32_t f = x * 256 - mid, e = (o.half - (f < 0 ? -f : f)) * o.near;
            if (e > -52000) on[z][x] = imax(on[z][x], over(f, o, e));
          }
        }
    }
    for (int32_t x = 0; x < FRAME_W; x++) {
      const int32_t a = on[0][x], b = on[1][x];
      if (!(a | b)) {
        PFCanvas::setPixel(x, y, wr, wg, wb);
        continue;
      }
      uint32_t g = wall;
      if (!b)
        g += PAINT[0][(a * CUT[0]) >> 8];
      else if (!a)
        g += PAINT[1][(b * CUT[0]) >> 8];
      else
        g += PAINT[0][(a * CUT[b]) >> 8] + PAINT[1][(b * CUT[256 + a]) >> 8] + PAINT[2][imin(255, (a * b) >> 7)];
      if (g & 0x300c0300u)
        PFCanvas::setPixel(x, y, imin(255, g >> 20), imin(255, (g >> 10) & 1023), imin(255, g & 1023));
      else
        PFCanvas::setPixel(x, y, g >> 20, g >> 10, g);
    }
  }
  PFCanvas::present();
}
}  // namespace ByTurns
