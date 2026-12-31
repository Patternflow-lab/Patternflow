// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Slow Light
// Author:  patternflow-lab
// Lineage: original, pattern round 797, sheet 799. Hau, Harris, Dutton and
//          Behroozi slowed light to 17 metres per second in an ultracold atomic
//          gas (Nature 397, 1999). From memory
// Twin:    incoming/pattern-study/patterns/slow-light.js (the JavaScript is the source of truth)
//
// The device's copy of Slow Light, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Light that has set off is never followed. Which band is passing an LED
// at this moment comes straight out of how long light takes to get there, and
// what lies between the two sides of an LED is read from a sum of all the
// bands made once. So an LED costs the same however many bands crowd into it.
// A row keeps only when it last gave way, three times back, and an LED behind
// the line reads that as it was when its light set off. The tables come to
// 23 KB.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace SlowLight {
const char* NAME = "Slow Light";
const char* const KNOB_LABELS[4] = {"Slow", "Bend", "Zigzag", "Cross"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = FRAME_W, H = FRAME_H;
constexpr float LOW_[4] = {-1.0f, 0.0f, 0.0f, 0.06f}, TOP_[4] = {1.0f, 4.0f, 1.0f, 1.0f};  // where the four knobs end
constexpr int32_t GLIDE = 41;  // the picture goes from one step of a knob to the next. It sets off in the frame the knob moves and nine tenths of the way take a tenth of a second, 1024 to a second
constexpr int32_t SLOW[3] = {768, 6144, 11008};  // how long the light takes over an LED right at the line, with K1 at its low end, in the middle and at its high end, 256 to a 64th of a second. Far from the line it takes one 64th
constexpr int32_t RATE = 768;  // how many bands go by in a second, 1024 to one
constexpr int32_t GAIN = 576;  // how bright a band is where it runs free, 64 to one
constexpr int32_t PLACE = 42, PUSH = 5120, LEAN = 77, SWAY = 15, RIDE = 410, LOOSE = 256;  // where the line crosses the middle row, how far to the right K1 pushes it at the top, 256 to an LED, how far it leans, 256 to an LED for each row, how much more and less in time, and how far out the bands follow its bends, 1024 to all the way and so much less with K1 up
constexpr int32_t WIDE[2] = {8704, 5120}, FOLD[3] = {2084, 4096, 3072};  // how far to either side the line bends with K2 half way up, 256 to an LED, and how much more at the top. And how much of a round it bends from a row to the next with K2 all the way down, 1048576 to one, what the way to the middle adds and what each turn past it. It folds about row 76 and not the middle one, so K2 shows in the middle from its first step
constexpr int32_t CORNERS[6] = {-8, 18, 42, 66, 100, 138}, PEAKS[6] = {0, 768, 0, 1024, 0, 1024}, ZIG = 6656;  // the rows where K3 folds the bands, how far each fold comes on, 1024 to all of it, and how far that is at the top, 1024 to a band. No row is set back, or the knob would push it against the way the light goes. The first fold is a shallower one
constexpr int32_t TILT = 4568, BLUR = 10240;  // how much each row comes ahead of the one above, 65536 to a band, and how far the side of a band goes at the least
constexpr int32_t CUT[2] = {4096, 16}, GAP[2] = {6000, 8000}, SOFT = 4096, SLIDE = 36;  // where the light is cut across: how much further along each row is, 65536 to a cut, and how much each band, 1024 to a cut. How far half a cut opens as K4 goes up, 65536 to the next one, some of it all the way and the rest mostly at first. How soft its sides are, and how far the cuts slide down along with the knob, 16 to a cut
constexpr int32_t EVEN = 3800, LEVEL = 3600;  // how much alike the light is at the top of K4 wherever it is, 4096 to all of it, and how bright that is, as many bands as go by in an LED, 65536 to one. Down there it is bright only where it is slow
constexpr int32_t POUR = 310, START = 310;  // how long one piece takes to get away when the light is let go, and how long the first of it
constexpr int32_t HEAL = 28521267;  // over SLOW, how much of what is gone comes back in each 1024th of a second. A little slower than new light comes in, or it would run backwards past the line
constexpr int32_t DEEP = 29491, HAND = 48, CORE = 5, OLD = 24576;  // how much is let go, 32768 to all of it, how many rows to either side a tap reaches, how many of them go in the frame of the tap, and how long until all is as it was
constexpr int32_t BACK = 6;  // how much later than the line an LED behind it feels that the light is let go, 1024 to a second for each LED
constexpr int32_t REST = 330, AGAIN = 512;  // how soon after a tap the next one counts, and after how long a row lets go again
constexpr int32_t TAPS = 4, OWN = 2;  // how many times the line can be giving way at once, by hand and by itself
constexpr int32_t SECOND = 35;  // of a hundred bands, how many have the second colour. What pours out has it too
constexpr int32_t INK[3][5][4] = {
  {{0, 0, 0, 0}, {64, 48, 8, 44}, {128, 160, 28, 112}, {192, 255, 152, 192}, {255, 255, 255, 255}},
  {{0, 0, 0, 0}, {64, 22, 22, 72}, {128, 52, 64, 184}, {192, 156, 180, 255}, {255, 255, 255, 255}},
  {{0, 0, 0, 0}, {64, 8, 44, 40}, {128, 16, 124, 104}, {192, 160, 240, 208}, {255, 255, 255, 255}},
};  // the first colour, the one the two go through where they meet, and the second: where each stands from dark to light, and the colour. Mixed straight, pink and green come out grey

float slowK = 0.0f, bendK = 2.0f, zigzagK = 0.0f, crossK = 0.06f;  // where the Lab opens them

static uint32_t tone_[3072], seed_, clock_, base_;
static int32_t k_[4], on_, part_, wait_, rest_, tap_, own_, place_, slow_, gain_, wide_, fold_, turn_, ride_, zig_, high_, gap_, slide_, even_, level_, heal_, gone_, glow_, wipe_;
static int32_t row_[TAPS + OWN], far_[TAPS + OWN], pace_[TAPS + OWN], time_[TAPS + OWN];
static uint16_t born_[1024];
struct Band { int32_t sum; uint16_t much, length; };  // what an LED asks of a band lies together
static Band band_[1025];
static int16_t wave_[257], corner_[H], flat_[H], age_[3 * H], from_[3 * H], to_[3 * H];
static uint8_t kind_[1024];

static inline int32_t least(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t most(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t mag(int32_t v) { return v < 0 ? -v : v; }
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
static int32_t swing(int32_t a) {  // 65536 to a round
  const int32_t i = (a >> 8) & 255;
  return wave_[i] + (((wave_[i + 1] - wave_[i]) * (a & 255)) >> 8);
}
static inline uint32_t blend(uint32_t p, uint32_t q, uint32_t w) {  // of two colours, w in 256 of the second
  return ((((p & 0xff00ff) * (256 - w) + (q & 0xff00ff) * w) >> 8) & 0xff00ff) | ((((p & 0xff00) * (256 - w) + (q & 0xff00) * w) >> 8) & 0xff00);
}
static int32_t go(uint32_t c) { return (int32_t)((clock_ * c) >> 6); }
static int32_t ease(int32_t x) { return (x * (2458 + ((1638 * x) >> 12))) >> 12; }  // from 0 to 4096, a little slower at first
static int32_t soon(int32_t x) { return (x * (6144 - (x >> 1))) >> 12; }  // and quicker at first

static void tune() {  // what the knobs stand for, each read as finely as it moves
  const int32_t a = k_[0] >> 4, b = k_[1] >> 4, c = most(-a, 0), half = least(b, 8192) >> 1, past = most(b - 8192, 0);
  place_ = 256 * PLACE + ((PUSH * (a < 0 ? a : soon(a))) >> 12);
  slow_ = a < 0 ? SLOW[0] + (((SLOW[1] - SLOW[0]) * ease(4096 + a)) >> 12) : SLOW[1] + (((SLOW[2] - SLOW[1]) * soon(a)) >> 12);
  gain_ = GAIN + ((GAIN * ((((c * c) >> 12) * (12288 - 2 * c)) >> 12)) >> 12);
  wide_ = ((WIDE[0] * soon(soon(half))) >> 12) + ((WIDE[1] * past) >> 13), fold_ = FOLD[0] + ((FOLD[1] * half + FOLD[2] * past) >> 12), turn_ = 2 * b - 16384, ride_ = RIDE - ((LOOSE * most(a, 0)) >> 12);  // and the bends move up a little as they grow, or some rows would stay where they are
  const int32_t over = least(4096, (most((k_[3] >> 4) - 246, 0) * 4360) >> 12), fold = (ZIG * (8192 - least(4096, over + most(a, 0)))) >> 13;  // K4 ends at 0.06 and opens there. With it or K1 all the way up K3 folds half as far, or the four of them turned at once would flash
  zig_ = (fold * ((soon(k_[2] >> 4) + (k_[2] >> 4)) >> 1)) >> 10, high_ = (fold * (k_[2] >> 4)) >> 10, heal_ = HEAL / slow_;
  gap_ = ((GAP[0] * over + GAP[1] * soon(soon(soon(over)))) >> 12) - most(SOFT - 24 * over, 0), slide_ = SLIDE * soon(over), even_ = (EVEN * soon(over)) >> 12, level_ = LEVEL * GAIN / gain_;
  for (int32_t i = 0; i < 1024; i++) band_[i].length = (uint16_t)(born_[i] + (((65535 - born_[i]) * over) >> 12)), band_[i + 1].sum = band_[i].sum + ((band_[i].much * band_[i].length) >> 8);  // how long a band is as the dark after it closes, and all the light up to there
}

struct Pour { int32_t to, much, till, step, hard; };  // one time a row gave way: how much was gone in the end, how much of it went then, how long that took, and how hard it can pour
static Pour pour(int32_t i, int32_t full) {
  const int32_t d = to_[i] - from_[i], p = (d * (full >> 5)) >> 14, till = START + ((p * POUR) >> 12);
  return {to_[i], d, till, 2097152 / till, least(4096, 2 * p / 3)};
}
static inline void gone(const Pour& c, int32_t age) {  // how much of what a row held is gone, 32768 to all of it, so long after it was let go. How hard it pours, 256 at the most, and how much of the bands it has wiped out
  if (age < c.till) {
    const int32_t w = 32768 - ((age * c.step) >> 6), s = (19661 * w) >> 15;
    gone_ = most(1, c.to - ((c.much * ((w * (13107 + s)) >> 15)) >> 15));  // never quite nothing, or a row that has just been let go would be taken for one that is whole again
    const int32_t hard = (((w * (52429 - s)) >> 15) * c.hard) >> 12;
    glow_ = (least(256, 3 * age) * hard) >> 15, wipe_ = (least(256, 16 * age) * hard) >> 15;  // the bands go before it is bright, or they would show as teeth all along the front
  } else gone_ = most(0, c.to - (((age - c.till) * heal_) >> 10)), glow_ = wipe_ = 0;
}

static int32_t hold(int32_t y) { return (((slow_ * (3277 + ((819 * swing(y * 474 - go(85) + 10430)) >> 14))) >> 12) * RATE) >> 4; }  // how many bands wait in a row in all, 65536 to one

static void give(int32_t row, int32_t far, int32_t pace, int32_t slot) { row_[slot] = row, far_[slot] = far, pace_[slot] = pace, time_[slot] = 0; }

static int32_t full(int32_t from, int32_t many) {  // of eight rows, the one where most still waits
  int32_t best = 0, low = 65536;
  for (int32_t i = 0; i < 8; i++) {
    const int32_t y = from + deal(many);
    gone(pour(y, hold(y)), age_[y]);
    if (gone_ < low) low = gone_, best = y;
  }
  return best;
}

static void spread(int32_t t) {  // the line gives way at one row first and then to either side
  for (int32_t z = 0; z < TAPS + OWN; z++) {
    const int32_t was = time_[z], now = time_[z] = least(OLD, was + t);
    if (was >= 2048) continue;
    for (int32_t y = most(0, row_[z] - far_[z] + 1), e = least(H, row_[z] + far_[z]); y < e; y++) {
      const int32_t d = mag(y - row_[z]), o = most(0, d - (z < TAPS ? CORE : 0)), since = now - 1024 * o / pace_[z];
      if (since <= 0 || since > t || age_[y] < AGAIN) continue;
      const int32_t q = 4096 - 4096 * d / far_[z], to = (DEEP * ((((q * q) >> 12) * (12288 - 2 * q)) >> 12)) >> 12;
      gone(pour(y, hold(y)), age_[y] - since);
      if (to - gone_ < 1024) continue;  // next to nothing left there to let go
      for (int32_t i = 2; i; i--) {
        const int32_t a = i * H + y, b = a - H;
        age_[a] = age_[b], from_[a] = from_[b], to_[a] = to_[b];
      }
      age_[y] = (int16_t)since, from_[y] = (int16_t)gone_, to_[y] = (int16_t)to;
    }
  }
}

void setup() {
  seed_ = esp_random();
  for (int32_t i = 0; i < 4; i++) k_[i] = 0;
  on_ = 0, part_ = 0, clock_ = 51200, wait_ = 1200, rest_ = 999, tap_ = 0, own_ = 0;
  for (int32_t i = 0; i < 3 * H; i++) age_[i] = OLD, from_[i] = to_[i] = 0;
  for (int32_t z = 0; z < TAPS + OWN; z++) row_[z] = far_[z] = pace_[z] = 0, time_[z] = OLD;
  for (int32_t i = 0; i <= 256; i++) {  // round once in 256, from -16384 to 16384
    const int32_t b = i & 127, w = b * (128 - b), v = w * 65536 / (20480 - w);
    wave_[i] = (int16_t)(i & 128 ? -v : v);
  }
  for (int32_t j = 0; j < 3; j++) for (int32_t i = 0, a = 0; i < 1024; i++) {
    const int32_t x = i < 512 ? i : 512 + 8 * (i - 512), q = 512 + x + ((x * x) >> 10) + ((x * x) >> 9) * x / 3072, y = 65535 - 33553920 / q, v = least(255, (root(y) * (57344 + (y >> 3))) >> 16);  // the brighter it is the less more light adds, and it never comes to all white
    while (v > INK[j][a + 1][0]) a++;
    const int32_t* const c = INK[j][a];
    const int32_t* const e = INK[j][a + 1];
    tone_[1024 * j + i] = 0;
    for (int32_t z = 1; z < 4; z++) tone_[1024 * j + i] |= (uint32_t)(c[z] + (e[z] - c[z]) * (v - c[0]) / (e[0] - c[0])) << (8 * z - 8);
  }
  band_[0].sum = 0;
  for (int32_t i = 0; i < 1024; i++) {  // how bright a band is, 256 to full, how long, 65536 to the next, and its colour. And all the light up to there
    band_[i].much = deal(100) < 8 ? 0 : 128 + deal(129);
    born_[i] = (uint16_t)(19661 + deal(26214));
    kind_[i] = deal(100) < SECOND ? 1 : 0;
  }
  for (int32_t y = 0; y < H; y++) flat_[y] = 80 + deal(21);  // how bright a row pours, no two quite alike
  for (int32_t i = 0; i < 5; i++) for (int32_t y = most(0, CORNERS[i]), n = CORNERS[i + 1] - CORNERS[i]; y < least(H, CORNERS[i + 1]); y++) {
    const int32_t d = PEAKS[i + 1] - PEAKS[i];
    corner_[y] = PEAKS[i] + d * (y - CORNERS[i]) / n;
  }
  base_ = (uint32_t)deal(4096) << 20;
  tune();
}

void update(float dt, const InputFrame& input) {
  float* const knob[4] = {&slowK, &bendK, &zigzagK, &crossK};
  part_ += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000) * 16;
  const int32_t t = part_ / 15625;  // 1024 to a second, however long the frames are
  part_ -= t * 15625, clock_ += t, rest_ = least(999, rest_ + t), wait_ -= t;
  bool moved = !on_;
  for (int32_t i = 0; i < 4; i++) {
    PFParams::apply(input, i, knob[i], LOW_[i], TOP_[i], (TOP_[i] - LOW_[i]) / 48.0f);
    const int32_t to = PFMath::ifloor((*knob[i] < LOW_[i] ? LOW_[i] : *knob[i] > TOP_[i] ? TOP_[i] : *knob[i]) * 65536.0f + 0.5f), d = to - k_[i];
    if (d) k_[i] = !on_ || mag(d) < 128 ? to : k_[i] + d * t / (t + GLIDE), moved = true;  // as the knobs stand when it starts
  }
  on_ = 1;
  if (moved) tune();
  base_ += RATE * t;
  for (int32_t i = 0; i < 3 * H; i++) age_[i] = (int16_t)least(OLD, age_[i] + t);
  if (wait_ <= 0) {
    wait_ = 3072 + deal(2560);
    const int32_t y = full(10, 108), far = 20 + deal(17);
    give(y, far, 45, TAPS + own_), own_ = (own_ + 1) % OWN;
  }
  if (input.btnPressed[3] && rest_ > REST) rest_ = 0, wait_ = most(wait_, 2560), give(full(44, 40), HAND, 160, tap_), tap_ = (tap_ + 1) % TAPS;
  spread(most(t, 1));
}

void draw() {
  const int32_t all = band_[1024].sum, gain = gain_, gap = gap_, even = even_, level = level_, one = go(104) + 15065, two = 20478 - go(137);  // how the two bends of the line slide along it
  const int32_t mid = place_ + ((768 * swing(go(85))) >> 14), sway = (SWAY * swing(go(72) + 10430)) >> 4;
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  PFCanvas::clear();
  int32_t above[W / 4 + 1];
  for (int32_t y = 0; y < H; y++) {
    const int32_t u = y - 64, f = (((y - 76) * fold_) >> 4) + turn_, bend = (11469 * swing(f + one) + 4915 * swing(((555 * f) >> 8) + two)) >> 14;
    const int32_t line = mid + u * LEAN + ((u * sway) >> 10) + ((wide_ * bend) >> 14), held = hold(y), age = age_[y];  // 256 to an LED
    bool busy = age < OLD;
    Pour was[3];
    int32_t old = 0;
    if (busy) was[0] = pour(y, held);
    if (busy && age >= 1024) gone(was[0], age - 1024), busy = gone_ > 0;
    const int32_t zig = y < CORNERS[2] ? high_ : zig_, base = (int32_t)(base_ >> 4) + 4194304 + ((5 * held) >> 3) - (((((held >> 6) * (line - place_)) >> 8) * ride_) >> 8) + ((zig * corner_[y]) >> 6) + TILT * u;
    const int32_t flat = flat_[y], across = y * CUT[0] - slide_;
    int32_t at[W + 1], glow[W + 1], wipe[W + 1], edge = line;  // which band passes between one LED and the next, how hard it pours there and how much of the bands that wipes out
    if (busy) {
      gone(was[0], age), edge = line - 16384 + (root((uint32_t)root((uint32_t)(32768 - gone_) * 32768u) * 32768u) >> 1);  // so far the light still waits. From there on it runs
      for (int32_t x = 0, a = line, b = base; x <= W; x++, a -= 256, b -= RATE) {  // past the line it is as it was when it set off. Before it the ones in front go first
        const int32_t r = 32768 - 2 * clip(a, 0, 16384), r2 = (r * r) >> 15, late = (256 * x - edge) >> 4, since = late > 0 ? late : ((edge - 256 * x) * BACK) >> 8;
        int32_t i = 0;
        while (i < 2 && age_[i * H + y] < since) if (++i > old) old = i, was[i] = pour(i * H + y, held);
        gone(was[i], most(0, age_[i * H + y] - since)), glow[x] = glow_, wipe[x] = wipe_;
        at[x] = b - least(held - (((held >> 5) * gone_) >> 10), ((held >> 4) * ((r2 * r2) >> 15)) >> 11);
      }
    } else {
      const int32_t past = clip((line + 255) >> 8, 0, W + 1);  // from there on it runs free again
      int32_t b = base;
      for (int32_t x = 0, a = line; x < past; x++, a -= 256, b -= RATE) {
        const int32_t r = 32768 - 2 * least(a, 16384), r2 = (r * r) >> 15;
        at[x] = b - least(held, ((held >> 4) * ((r2 * r2) >> 15)) >> 11);
      }
      b -= held & -16;
      for (int32_t x = past; x <= W; x++, b -= RATE) at[x] = b;
    }
    int32_t soft = clip(y ? mag(at[0] - above[0]) : TILT, BLUR, 16384) >> 1;  // how far a band has come on in half a row, looked up at every fourth LED. Its sides are that soft, or they would go up and down in whole rows. And never harder than BLUR, or where a band lies flat many rows would go on at once
    above[0] = at[0];
    const int32_t start = at[0] + soft;
    int32_t n = (start >> 16) & 1023, high = band_[n].sum + ((band_[n].much * least(start & 65535, band_[n].length)) >> 8);
    for (int32_t x = 1; x <= W; x++) {
      const int32_t before = soft;
      if (!(x & 3)) soft = clip(y ? mag(at[x] - above[x >> 2]) : TILT, BLUR, 16384) >> 1, above[x >> 2] = at[x];
      const int32_t to = at[x] - soft, by = at[x] + soft, i = (to >> 16) & 1023, light = band_[i].sum + ((band_[i].much * least(to & 65535, band_[i].length)) >> 8), in = high - light + (n < i ? all : 0);
      const bool pours = busy && glow[x];
      if (in > 0 || pours) {
        const int32_t d = clip(at[x - 1] - at[x], 1, 262144);
        const int32_t keep = gap > -SOFT ? clip((mag(((across - (at[x] >> 6) * CUT[1]) & 65535) - 32768) - gap) >> 4, 0, 256) : 256;  // how much the cuts leave of it
        int32_t e = !keep ? 0 : (((clip(in, 0, 262144) * (4096 * (d + (((level - d) * even) >> 12)) / (d + soft + before))) >> 12) * keep) >> 8, both = 256 * kind_[n], power = gain;
        if (e > 0 && kind_[i] != kind_[n]) {  // two bands meet in this LED
          const int32_t s = least(256, 256 * (band_[i + 1].sum - light) / in);
          both = kind_[i] ? s : 256 - s;
        }
        if (pours) {
          const bool out = 256 * x - edge >= 16;
          const int32_t g = out ? wipe[x] : (218 * glow[x]) >> 8;  // where it waits the bands still show through
          e += ((((d * flat) >> 8) - e) * g) >> 8, both += ((256 - both) * g) >> 8, power += (((gain * (out ? 768 : 205)) >> 8) * glow[x]) >> 8;
        }
        if (e > 0) {
          const int32_t v = (e * power) >> 13;
          const uint32_t* const tone = tone_ + least(1023, least(v, 448 + (v >> 3)));
          const int32_t half = both < 128 ? 0 : 1024;
          const uint32_t c = both & 127 ? blend(tone[half], tone[half + 1024], 2 * both - (half >> 2)) : tone[8 * both];
          PFCanvas::setPixel(x - 1, y, (uint8_t)c, (uint8_t)(c >> 8), (uint8_t)(c >> 16));  // the dark ones are clear already
        }
      }
      n = (by >> 16) & 1023, high = band_[n].sum + ((band_[n].much * least(by & 65535, band_[n].length)) >> 8);
    }
  }
  PFCanvas::present();
}
}  // namespace SlowLight
