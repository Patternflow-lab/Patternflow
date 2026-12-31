// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Corotation
// Author:  patternflow-lab
// Lineage: original, pattern round 801, sheet 803. The waves a small moon
//          leaves on both edges of a gap in a ring. From memory
// Twin:    incoming/pattern-study/patterns/corotation.js (the JavaScript is the source of truth)
//
// The device's copy of Corotation, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. A line of LEDs is drawn at a time. For each strand that can reach the
// panel it looks up how far the strand has swung and how bright it is there,
// and spreads the light between it and the one before over the LEDs that lie
// between them. Close to the gap the strands lie an LED apart, further out two
// and then three. Where two are drawn far apart only the first and the last of
// those LEDs are written down, and one pass along the line fills in the rest.
// Two that lie off the panel on the same side are not looked up at all. What
// the swing looks like, what the pull does to a strand and what the light turns
// into are tables, and the ones that hang on a knob are only written while it
// moves.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace Corotation {
const char* NAME = "Corotation";
const char* const KNOB_LABELS[4] = {"Stray", "Heft", "Split", "Sparse"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = FRAME_W, H = FRAME_H;
constexpr float LOW_[4] = {-1.0f, 0.0f, 0.0f, 0.06f}, TOP_[4] = {1.0f, 4.0f, 1.0f, 1.0f};  // where the four knobs end
constexpr int32_t N = 53, FINE = 14, WIDER = 27;  // how many strands a sheet is laid out with, and from which on they lie two LEDs apart and three. Before that it is one. The light lies between one and the next
constexpr int32_t CUT[2][5] = {{0, 8, 17, 25, N}, {0, 12, 19, 28, N}};  // at which strands a sheet comes apart
constexpr int32_t SHIFT[4] = {0, 74, 31, 118}, ROOM[2] = {1000, 700};  // how many LEDs further on the unseen thing in each of those gaps is, and how wide they get, 256 to an LED, and how much more with K2 up, and half of that again with K3 up
constexpr int32_t WIDE[2][2] = {{5, 7}, {2, 3}};  // how many strands a patch is wide at the least, and how many more it may be, where they lie close and further out
constexpr int32_t SHADE = 110;  // how much darker a patch is on the side away from the gap, 256 to all of it
constexpr int32_t DIP = 16;  // how much darker all of it gets on the way with K4, so that the dark goes out first, 128 to a sheet as it lies undisturbed
constexpr int32_t GRAINS = 1024;  // how many patches there are to a strand before it starts over
constexpr int32_t TURN = 160, WAVE = 2048;  // a swing is so many entries of the table, and it holds so many
constexpr int32_t RATE = 78;  // how many patches go by in a thousandth of a second, 65536 to one. The same everywhere, for where the sheet is faster they are longer
constexpr int32_t LONG = 170, STILL = 15;  // how long a patch is, 256 to an LED for each LED it is away from the gap, and how many LEDs are added to that
constexpr int32_t BREATH = 11, DEEP = 90, LATE = 1500;  // how fast the pull comes and goes, 65536 to a turn in a thousandth of a second, how much of it, 256 to all, and how much earlier that was an LED further on
constexpr int32_t BEGIN = 14;  // how many LEDs it takes until a strand feels all of the pull
constexpr int32_t FAR_ = 170, NEAR_ = 120;  // how many LEDs lie between two unseen things in one gap with K3 down and with K3 up
constexpr int32_t GO[2] = {620, 440};  // how fast the unseen thing goes up the panel, 65536 to an LED in a thousandth of a second, and how much of that comes and goes
constexpr int32_t LEAN[2] = {150, 110}, ASIDE = 7;  // how the gap leans, 256 to an LED sideways for each LED down, how far that sways, and how many LEDs the whole of it goes to either side
constexpr int32_t STEP = 640, HEAVE = 2500;  // how far on in the table all of them get in an LED with K1 down, 256 to an entry, and how much farther they swing there, 4096 to twice as far
constexpr int32_t BEND = 24, FAN = 2700, SPOKE = 350;  // how many LEDs the whole panel bends to either side with K1 down, how far a strand crosses over with K1 up, 4096 to all the way to the gap, and how much further on in the turn it is for each LED further out, 8192 to a turn
constexpr int32_t PUSH = 2400, RUN = 45, BUMP = 22, RISE_ = 200, LAST = 1300;  // how far a tap pushes the edges, 256 to an LED, how many LEDs a second that runs, how many LEDs it is long either way, in how many thousandths of a second it swells and after how many it is over
constexpr int32_t INK[2][7][4] = {  // what the two sheets look like from dark to where they crowd, 1024 to all of it
  {{0, 0, 0, 0}, {240, 0, 20, 40}, {450, 0, 112, 100}, {640, 50, 206, 140}, {800, 176, 250, 180}, {900, 242, 255, 226}, {1024, 254, 255, 250}},
  {{0, 0, 0, 0}, {240, 32, 4, 46}, {450, 176, 82, 22}, {640, 255, 186, 36}, {800, 255, 234, 136}, {900, 255, 252, 226}, {1024, 255, 255, 250}},
};

float strayK = 0.0f, heftK = 2.0f, splitK = 0.0f, sparseK = 0.06f;  // where the Lab opens them

static int32_t k_[4], on_, part_, run_, breath_, sway_, my_, p_, bend_, y_[2], age_[2], open_[4];
static uint8_t grain_[GRAINS + 1];
static int16_t wave_[WAVE + 1], swell_[256], look_[256], shade_[2][N], hold_[N], give_[N];
static uint32_t tone_[2][1024];
static uint16_t thin_[1024];
static int32_t off_[2][N], step_[N], a_[2][N], pull_[2][N], wind_[2][N], fan_[2][N], clear_[2][2][N + 1], near_[2][N + 1], sum_[2][W + 8], rise_[2][W + 2];

static inline int32_t least(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t most(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t mag(int32_t v) { return v < 0 ? -v : v; }
static inline int32_t half(int32_t t) {  // a sine over half a turn, 4096 to one
  const int32_t p = (t * (4096 - t)) >> 12;
  return 65536 * p / (20480 - 4 * p);
}
static inline int32_t sine(int32_t t) {  // 8192 to a turn
  const int32_t u = t & 8191;
  return u < 4096 ? half(u) : -half(u - 4096);
}
static inline int32_t spot(int32_t i) { return i < FINE ? i : i < WIDER ? 2 * i - FINE : 3 * i - FINE - WIDER; }  // how many LEDs a strand is away from the edge of its sheet
static inline int32_t soft(int32_t f) { return (f * f * (768 - 2 * f)) >> 16; }  // from 0 to 256, slow at both ends
static inline int32_t sooner(int32_t o) { return (o * (6144 - (o >> 1))) >> 12; }  // from 0 to 4096, half as quick again at first, so that the first step of a knob shows
static int32_t root(int32_t v) {
  int32_t r = 0;
  for (int32_t b = 1024; b; b >>= 1) if ((r + b) * (r + b) <= v) r += b;
  return r;
}

void setup() {
  on_ = part_ = run_ = breath_ = sway_ = 0, p_ = FAR_ * 256;
  for (int32_t i = 0; i < 4; i++) k_[i] = open_[i] = 0;
  for (int32_t o = 0; o < 2; o++) y_[o] = 0, age_[o] = 9999;
  for (int32_t i = 0; i < GRAINS; i++) grain_[i] = (uint8_t)(esp_random() >> 24);
  grain_[GRAINS] = grain_[0];
  for (int32_t o = 0; o < 2; o++) for (int32_t i = 0, from = 0, to = 0, here = 0; i < N; i++) {  // the light on a sheet lies in patches, one behind the other like slates. Every so many strands have their own
    if (i == to) from = to, to += WIDE[i < FINE ? 0 : 1][0] + (int32_t)(esp_random() >> 24) % WIDE[i < FINE ? 0 : 1][1], here = (int32_t)(esp_random() >> 6);
    off_[o][i] = here, shade_[o][i] = (int16_t)(256 - (i - from) * SHADE / (to - from));
  }
  for (int32_t i = 0, f = 268435456; i <= WAVE; i++) {  // a swing that dies away
    wave_[i] = (int16_t)((((sine((i % TURN) * 8192 / TURN) * (f >> 16)) >> 12) * least(256, WAVE - i)) >> 8);
    f -= f / 175;
  }
  for (int32_t i = 256; i < 1024; i++) thin_[i] = (uint16_t)least(65535, 16777216 / i);
  for (int32_t i = 0; i < 256; i++) swell_[i] = (int16_t)(256 + ((sine(i * 32) * DEEP) >> 12));
  for (int32_t i = 0, f = 268435456, g = 268435456; i < N; i++) {
    step_[i] = 16777216 / (((spot(i) + STILL) * 256 * LONG) >> 8);
    hold_[i] = (int16_t)(f >> 16), give_[i] = (int16_t)(g >> 16);  // how much the pull and a push are felt so far out, 4096 to all of it
    for (int32_t n = spot(i); n < spot(i + 1); n++) f -= f / 38, g -= g / 18;
  }
  for (int32_t o = 0; o < 2; o++) for (int32_t i = 0, f = 1073741824, c = 0; i < 1024; i++) {  // 128 to a sheet as it lies undisturbed
    const int32_t v = root((1024 - (f >> 20)) * 1024);  // the root, so that a line that falls half on one LED and half on the next looks as bright as on one
    while (v > INK[o][c + 1][0]) c++;
    const int32_t* const p = INK[o][c];
    const int32_t* const q = INK[o][c + 1];
    tone_[o][i] = 0;
    for (int32_t z = 1; z < 4; z++) tone_[o][i] |= (uint32_t)(p[z] + (q[z] - p[z]) * (v - p[0]) / (q[0] - p[0])) << (8 * z - 8);
    f -= f / 270;
  }
  my_ = 20 * 65536 + (int32_t)(esp_random() >> 13);
}

static void tune() {
  const int32_t a = k_[0] >> 4, b = k_[1] >> 5, c = sooner(k_[2] >> 4), d = sooner(clip(((k_[3] >> 4) - 246) * 4096 / 3850, 0, 4096));  // 4096 to one, and b 8192
  const int32_t up = most(0, a), down = most(0, -a);
  constexpr int32_t wind = 10000;  // 4096 to one
  const int32_t reach = down + (((4096 - down) * most(0, b - 4096)) >> 13);  // the heavier the unseen thing, the deeper into the sheet it is felt
  const int32_t gap = ((1495 + ((553 * b) >> 12)) * b) >> 12, hit = ((((1000 + ((1500 * b) >> 12)) * b) >> 12) * (4096 + ((HEAVE * down) >> 12))) >> 12;  // 256 to an LED
  bend_ = (BEND * 256 * down) >> 12;
  const int32_t fan = FAN - ((FAN * c) >> 13);  // the more pieces, the less they cross
  const int32_t p = 3338 - ((3338 * (FAR_ - NEAR_) / (FAR_ * 2) * c) >> 12), room = ROOM[0] + ((ROOM[1] * (b + c)) >> 13);
  p_ = (p * p) >> 8;  // 256 to an LED
  for (int32_t g = 1; g < 4; g++) open_[g] = clip(((c * 7) >> 2) - (g - 1) * 1536, 0, 4096);  // how far each of the other gaps is open, the nearest first
  for (int32_t o = 0; o < 2; o++) {
    for (int32_t g = 0, at = gap; g < 4; g++) {
      const int32_t from = CUT[o][g], much = g ? open_[g] : 0;
      at += (room * much) >> 12;
      for (int32_t i = from; i < CUT[o][g + 1]; i++) {
        const int32_t far = gap + spot(i) * 256, own = 768 + (spot(i) - spot(from)) * 256;  // how far it is from the first gap and from its own
        a_[o][i] = at + spot(i) * 256;
        int32_t pull = (hit * (hold_[i] + (((4096 - hold_[i]) * reach) >> 12))) >> 12, turn = wind * 408 / (far + 256);
        pull += ((((((room * 5) >> 3) * hold_[i - from]) >> 12) - pull) * much) >> 12;
        turn += ((wind * 408 / (own + 256) - turn) * much) >> 12;
        pull_[o][i] = pull, wind_[o][i] = turn + (((STEP - turn) * down) >> 12);  // how far on in the table a strand gets in an LED, 256 to an entry
        fan_[o][i] = (((((spot(i) * 256 * up) >> 12) * fan) >> 12) * sine(spot(i) * SPOKE)) >> 12;
      }
    }
    near_[o][N] = clear_[0][o][N] = clear_[1][o][N] = 1 << 30;
    for (int32_t i = N - 1; i >= 0; i--) {
      const int32_t at = a_[o][i], f = fan_[o][i];
      near_[o][i] = least(near_[o][i + 1], at - mag(f) - ((pull_[o][i] * 350) >> 8) - 256);
      clear_[0][o][i] = least(clear_[0][o][i + 1], at + f), clear_[1][o][i] = least(clear_[1][o][i + 1], at - f);  // the nearest that one from here on comes, with the fan all the way over to one side and to the other
    }
  }
  for (int32_t i = 0; i < 256; i++) {  // how bright a patch is, 128 to a sheet as it lies undisturbed
    const int32_t whole = 16 + i * i / 16 * i / 4900, few = most(0, i - 146) * 6;
    look_[i] = (int16_t)most(0, whole + (((few - whole) * d - DIP * ((d * (4096 - d)) >> 10)) >> 12));
  }
}

void update(float dt, const InputFrame& input) {
  float* const knob[4] = {&strayK, &heftK, &splitK, &sparseK};
  part_ += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  const int32_t ms = part_ / 1000;
  part_ -= ms * 1000;
  bool moved = !on_;
  for (int32_t i = 0; i < 4; i++) {
    PFParams::apply(input, i, knob[i], LOW_[i], TOP_[i], (TOP_[i] - LOW_[i]) / 48.0f);
    const int32_t to = PFMath::ifloor((*knob[i] < LOW_[i] ? LOW_[i] : *knob[i] > TOP_[i] ? TOP_[i] : *knob[i]) * 65536.0f + 0.5f), d = to - k_[i];
    if (d) k_[i] = !on_ || mag(d) < 128 ? to : k_[i] + d * ms / (ms + 40), moved = true;  // as the knobs stand when it starts
  }
  if (moved) tune();
  on_ = 1;
  run_ = (run_ + ms * RATE) & 67108863, breath_ = (breath_ + ms * BREATH) & 65535, sway_ = (sway_ + ms) % 65536;
  my_ -= ms * (GO[0] + ((GO[1] * sine(sway_ >> 1)) >> 12));  // from the middle of the panel, 65536 to an LED
  const int32_t whole = p_ * 256;
  while (my_ < -(whole >> 1)) my_ += whole;
  while (my_ > whole >> 1) my_ -= whole;
  for (int32_t o = 0; o < 2; o++) age_[o] = least(9999, age_[o] + ms);
  if (input.btnPressed[1]) {
    const int32_t o = age_[0] > age_[1] ? 0 : 1;
    if (age_[o] >= LAST) {  // beside the unseen thing. A second tap close after the first goes to the other half, so that it does not sweep the same LEDs again
      const int32_t last = y_[1 - o];
      age_[o] = 0, y_[o] = age_[1 - o] >= LAST ? clip(64 + (my_ >> 16), 24, 104) : last < 64 ? last + 48 : last - 48;
    }
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  PFCanvas::clear();
  const int32_t lean = LEAN[0] + ((LEAN[1] * sine((sway_ >> 2) + 1100)) >> 12), mid = 32 * 256 + ((ASIDE * 256 * sine(sway_ >> 2)) >> 12), my = 64 * 64 + (my_ >> 10), p = p_ >> 2;
  const int32_t calm = 2048 + 2048 * p / (FAR_ * 64);  // where they come close behind one another each pulls less
  for (int32_t y = 0; y < H; y++) {
    const int32_t x0 = mid - lean * (y - 64) + ((bend_ * sine(y * 64 - (sway_ >> 1))) >> 12), spread = sine(y * 48 + ((sway_ * 3) >> 3));
    int32_t push = 0;
    for (int32_t o = 0; o < 2; o++) if (age_[o] < LAST) {  // a tap
      const int32_t t = age_[o], u = mag(mag(y - y_[o]) * 64 - t * RUN * 64 / 1000), r = BUMP * 64;
      if (u < r) {
        const int32_t q = 4096 - ((u * u) >> 6) * 4096 / (r * BUMP), e = t < RISE_ ? soft(t * 256 / RISE_) << 4 : (LAST - t) * 4096 / (LAST - RISE_);
        push += (((PUSH * ((q * q) >> 12)) >> 12) * e) >> 12;
      }
    }
    for (int32_t k = 0; k < W + 8; k++) sum_[0][k] = sum_[1][k] = 0;
    for (int32_t k = 0; k < W + 2; k++) rise_[0][k] = rise_[1][k] = 0;
    for (int32_t o = 0; o < 2; o++) {  // the sheet on the left runs down, the one on the right up
      const int32_t* const a = a_[o];
      const int32_t* const pull = pull_[o];
      const int32_t* const wind = wind_[o];
      const int32_t* const fan = fan_[o];
      const int32_t* const clear = clear_[spread < 0 ? 1 : 0][o];
      const int32_t* const near = near_[o];
      const int32_t* const off = off_[o];
      const int16_t* const shade = shade_[o];
      const int32_t* const cut = CUT[o];
      const int32_t run = o ? run_ : -run_, room = o ? W * 256 - x0 : x0 + 256, miss = (o ? -x0 : x0 - W * 256) - 256;
      int32_t last = 0;
      for (int32_t g = 0; g < 4 && near[cut[g]] <= room; g++) {
        int32_t d = ((o ? my - y * 64 : y * 64 - my) + ((SHIFT[g] * open_[g]) >> 6)) % p;  // how far back it passed the last of them, 64 to an LED
        if (d < 0) d += p;
        const int32_t force = ((((((4096 - d * 4096 / p) * calm) >> 12) * soft(least(256, d * 256 / (BEGIN * 64)))) >> 8) * swell_[((breath_ - ((d * LATE) >> 6)) >> 8) & 255]) >> 8;
        const int32_t turned = g & 1 ? cut[g] + ((open_[g] * (cut[g + 1] - cut[g] + 1)) >> 12) : 0;  // as a gap opens the light past it takes the colour of the other sheet, strand by strand. In every other piece
        const auto swung = [&](int32_t much, int32_t turn) -> int32_t {  // how far a strand has swung so far back
          const int32_t h = (d * turn) >> 6, e = h >> 8;
          return e < WAVE ? (much * (wave_[e] + (((wave_[e + 1] - wave_[e]) * (h & 255)) >> 8))) >> 12 : 0;
        };
        int32_t was = 0, v = 0, much = 0, at = 0;
        bool gone = false;
        for (int32_t i = cut[g]; i < cut[g + 1] && !gone; i++) {
          const int32_t before = v, pulled = much;
          at = i;
          much = (pull[i] * force) >> 12, v = a[i] + ((push * give_[i] + fan[i] * spread) >> 12);
          const int32_t side = v - much > room + 256 ? 1 : v + much < miss ? -1 : 0;
          const bool same = side && side == was;
          gone = side > 0 && a[i] + (((clear[i] - a[i]) * mag(spread)) >> 12) - much > room + 256;  // no strand from here on comes back onto the panel
          if (was && !same) {
            const int32_t w = before - swung(pulled, wind[i - 1]);
            last = o ? x0 + w : x0 - w;
          }
          was = side;
          if (same) continue;  // both this one and the one before it lie off the panel, on the same side
          const int32_t w = v - swung(much, wind[i]), x = o ? x0 + w : x0 - w, lo = least(x, last), wide = mag(x - last);
          last = x;
          if (!i || lo + wide < -256 || lo >= W * 256) continue;
          const int32_t u = off[i] + y * step_[i] + run, n = (u >> 16) & (GRAINS - 1);
          int32_t l = look_[((grain_[n] + (((grain_[n + 1] - grain_[n]) * ((u >> 8) & 255)) >> 8)) * shade[i]) >> 8];
          if (i >= FINE) l *= i < WIDER ? 2 : 3;
          if (i == cut[g]) l = (l * (4096 - open_[g])) >> 12;  // across a gap that opens there is less and less
          const int32_t z = i < turned ? 1 - o : o;
          if (wide <= 256) {  // the light between two strands goes in two halves, and each falls on an LED or two. There is room for three more LEDs at either end of a line
            const int32_t c = lo + (wide >> 2), t = c + (wide >> 1), j = (c >> 8) + 3, k = (t >> 8) + 3, f = l * (c & 255), q = l * (t & 255);
            int32_t* const sum = sum_[z];
            sum[j] += l * 256 - f, sum[j + 1] += f, sum[k] += l * 256 - q, sum[k + 1] += q;
          } else {  // they are drawn apart, and it is spread so much thinner. What is noted is where it begins and where it ends
            const int32_t from = most(0, lo + 128), to = least(W * 256, lo + wide + 128);
            if (from < to) {
              const int32_t by = wide < 1024 ? 0 : wide < 4096 ? 2 : 4, m = (l * thin_[least(1023, wide >> by)]) >> (7 + by), j = from >> 8, k = to >> 8, f = (m * (from & 255)) >> 8, q = (m * (to & 255)) >> 8;
              int32_t* const rise = rise_[z];
              rise[j] += m - f, rise[j + 1] += f, rise[k] -= m - q, rise[k + 1] -= q;
            }
          }
        }
        if (was) {  // the next piece begins beside it
          const int32_t w = v - swung(much, wind[at]);
          last = o ? x0 + w : x0 - w;
        }
      }
    }
    for (int32_t x = 0, p = 0, q = 0; x < W; x++) {
      p += rise_[0][x], q += rise_[1][x];
      const int32_t l = sum_[0][x + 3] + p, r = sum_[1][x + 3] + q, at = least(1023, (l + r) >> 9);
      if (!at) continue;
      uint32_t c = tone_[r ? 1 : 0][at];
      if (l && r) {  // where the two lie over each other each has its share
        const uint32_t t = tone_[0][at], f = (uint32_t)((r >> 4) / most(1, (l + r) >> 12)), g = f < 256 ? f : 256;
        c = ((((t & 0xff00ffu) * (256 - g) + (c & 0xff00ffu) * g) >> 8) & 0xff00ffu) | ((((t >> 8) & 255u) * (256 - g) + ((c >> 8) & 255u) * g) & 0xff00u);
      }
      PFCanvas::setPixel(x, y, (uint8_t)c, (uint8_t)(c >> 8), (uint8_t)(c >> 16));
    }
  }
  PFCanvas::present();
}
}  // namespace Corotation
