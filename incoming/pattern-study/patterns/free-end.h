// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Free End
// Author:  patternflow-lab
// Lineage: original, pattern round 821, sheet 823. A stack of blocks that are
//          knocked apart, and the pressure that runs through them. From memory
// Twin:    incoming/pattern-study/patterns/free-end.js (the JavaScript is the source of truth)
//
// The device's copy of Free End, in the form Pattern Lab's C++ export writes: one
// namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it into
// Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. What runs through the blocks is worked out eleven times in four
// seconds, 42 pieces at a time. A frame works out where every block begins and
// ends at 128 places across the stack. An LED then looks up how far along the
// stack it is, which takes one step or none from the LED beside it, and reads
// two pieces of light going down and two going up. An LED in an open joint
// costs next to nothing. The tables are static, 30 KB, and nothing is asked of
// PFMem. None of the knobs costs much more at one end than at the other.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace FreeEnd {
const char* NAME = "Free End";
const char* const KNOB_LABELS[4] = {"Late", "Size", "Fold", "Turn"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = FRAME_W, H = FRAME_H, WAY = 128, HIST = 32;  // the blocks are worked out at so many places across them, two to an LED while the stack stands upright, and the last so many steps are kept, for the places that hear late
constexpr float LOW_[4] = {-1.0f, 0.0f, 0.0f, 0.0f}, SPAN[4] = {65536.0f, 32768.0f, 131072.0f, 131072.0f};  // where the four knobs start, and what takes each from there to 131072
constexpr int32_t GLIDE = 136;  // the picture goes from one click of a knob to the next. It sets off in the frame the knob moves and gets there in this long, 1024 to a second, at one speed all the way, so a hand that goes on turning meets no steps
constexpr int32_t N = 15, M = 42;
constexpr int32_t BAR[N][3] = {  // the blocks from the top down. How many steps the light takes through one, how far it gets in a step, 16 to an LED, and how heavy it is. Their lengths are whole steps, so a front is always at the end of a block when a step is over, and a facet never gets smaller than a step
  {3, 132, 15}, {2, 168, 22}, {3, 144, 16}, {2, 116, 26}, {3, 160, 13},
  {4, 128, 19}, {2, 176, 11}, {3, 112, 22}, {3, 144, 16}, {2, 184, 24},
  {4, 136, 14}, {2, 120, 20}, {3, 152, 17}, {3, 136, 13}, {3, 160, 21}};
constexpr int32_t MID = 6, TOP = -26 * 256;  // MID is the block that stays where it is, with its top this far from the middle of the panel, 256 to an LED. The others are moved by the joints between
constexpr int32_t FAR = 19000;  // a place on the panel is never farther than this from the middle of it, whichever way the stack lies
constexpr int32_t PLACE[N] = {0, 3, 5, 8, 10, 13, 17, 19, 22, 25, 27, 31, 33, 36, 39};  // where the pieces of each begin
constexpr int32_t PACE = 11;  // steps in four seconds. In every step one front on its way down passes an LED and one on its way up, so the seventh comes three whole steps after the first, and that is more than a second
constexpr int32_t HARD = 4700, REST = 620, KEEP = 223;  // how hard a blow is, how hard the load on both ends, and how much of what is not the load is left after a step, 256 to all of it
constexpr int32_t PULL = -80, OPEN = 53, WIDE = 64 * 44;  // a joint that is pulled harder than this comes open, this is how fast it does, and it is never wider than this, 64 to an LED before the size
constexpr int32_t WAIT[2] = {2, 4}, LONG[2] = {3, 2};  // how many steps from one blow to the next, and up to how many more, and the same for how long it lasts
constexpr int32_t LATE[5] = {0, 720, 1800, 2300, 2500}, LATEST = 4600;  // how much later the far edge hears of it, for K1 at the bottom, a quarter of the way up and so on, 256 to a step, and no later than this
constexpr int32_t FIRST[5] = {0, 0, 0, 7000, 11776};  // how far from the left edge it is heard first, 256 to an LED
constexpr int32_t TILT[5] = {-280, 190, 410, 720, 960};  // and how far the whole stack leans, 1024 to an LED down for an LED across
constexpr int32_t SIZE[5] = {760, 960, 1300, 1900, 2600}, ROOM[5] = {70, 150, 256, 300, 340}, CLIMB[5] = {-1000, -480, 0, 200, 400}, HEAR[5] = {440, 750, 1024, 700, 512};  // how big the blocks are, K2, 1024 to one, how wide the open joints between them, 256 to one, how much more the stack leans, and how much of Late they hear, 1024 to all of it. Small blocks lie close, climb the other way and hear nearly at once, so that the light lies along them in long bands
constexpr int32_t EDGE[4] = {0, 56, 104, 128}, FOLD[4][5] = {{0, -3072, -4608, 0, 4096}, {0, 5120, 8704, 13824, 18432}, {0, 0, -512, 2048, 4096}, {0, -3072, -4608, 2048, 9728}}, SLIDE[5] = {-1050, 3328, 7168, 10752, 13312};  // the panel is folded at these places with K3, and this is how far each of them goes down the stack, 256 to an LED, for five places of the knob, with straight slopes between. Halfway it is one crease, and from there on the right arm breaks as well while all of it goes down, and how far Turn lets the stack slide along itself. Wherever a knob is, a click takes the middle of the panel an LED or so along, and more than that where they open
constexpr int32_t UPRIGHT = 7864;  // where K4 opens. The stack stands upright there, and at the top it lies on its side
constexpr int32_t KNOCK = 60000, KICK = 160, LOAD = 40, DRAG = 8;  // a tap throws the joints that are open wider, so hard for so long, 1024 to a second, and the load pushes them shut
constexpr int32_t TAPS = 3, RUN = 32, BAND = 6400, GONE = 1000;  // as many taps at once, how far the light of one goes in a 1024th of a second, 256 to an LED, how broad it gets, and when it is out
constexpr int32_t HOT[7][4] = {{0, 10, 18, 30}, {410, 6, 44, 70}, {1400, 20, 104, 130}, {2400, 96, 196, 196}, {3800, 222, 246, 226}, {5200, 255, 255, 250}, {6000, 255, 255, 255}};  // how hard it is squeezed, and its ink
constexpr int32_t COLD[5][4] = {{0, 10, 18, 30}, {700, 80, 14, 8}, {2200, 232, 66, 10}, {4000, 255, 140, 40}, {6000, 255, 220, 160}};  // and how hard it is pulled

float lateK = 0.0f, sizeK = 2.0f, foldK = 0.0f, turnK = 0.06f;  // where the Lab opens them

struct Light { int16_t down, up; };
struct Spot { int32_t late, from, bend, lean, part; const Light *was, *is; int32_t ends[N][2]; };  // one place across the stack. How late it hears, where the middle block begins there, how much later and lower it gets from the place before to the place after, how far it is from one step to the next, the two steps, and where every block begins and ends
static Light light_[HIST][M];  // what runs down and what runs up in every piece of a block, and how far each joint is open, for the last steps
static int16_t gap_[HIST][N];
static Spot spot_[WAY];
static int32_t high_[N], over_[N], sn_, cs_, mid_;
static uint32_t ink_[1024];
static int32_t k_[4], to_[4], left_[4], on_, part_, time_;
static int32_t now_, wait_, blow_, where_, side_;  // the last step, how many until the next blow, how many it still lasts, its joint, and whether it hits the block above or the one below
static int32_t hits_[TAPS], much_[TAPS], last_, hard_, push_, jolt_, fast_;
static uint32_t seed_;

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
static int32_t five(const int32_t* v, int32_t k) {  // what a knob says, between five places
  const int32_t i = least(3, k >> 15);
  return v[i] + (((v[i + 1] - v[i]) * ((k - i * 32768) >> 3)) >> 12);
}
static uint32_t tone(int32_t v) {  // the ink for so much push, or for so much pull below 0
  const int32_t (*C)[4] = v < 0 ? COLD : HOT;
  const int32_t a = least(mag(v), 5999);
  int32_t i = 0;
  uint32_t all = 0;
  while (a >= C[i + 1][0]) i++;
  for (int32_t c = 1; c < 4; c++) all |= (uint32_t)(C[i][c] + (C[i + 1][c] - C[i][c]) * (a - C[i][0]) / (C[i + 1][0] - C[i][0])) << (8 * c - 8);
  return all;
}

static void step() {  // everything in the blocks goes one piece on
  const int32_t a = now_ & 31, b = (now_ + 1) & 31, half = REST >> 1;
  const Light* const is = light_[a];
  Light* const next = light_[b];
  if (blow_ > 0) blow_--;
  else if (--wait_ < 0) {
    wait_ = WAIT[0] + deal(WAIT[1]), blow_ = LONG[0] + deal(LONG[1]);
    where_ = 4 + ((where_ - 3 + deal(4)) % 5), side_ = where_ < MID ? 1 : 0;  // never where it was, always on the panel, and towards the middle of it. The same blow falls five joints farther down, which is below the panel until the blocks are small
  }
  for (int32_t k = 0, i = 0; k < N; k++) {
    const int32_t e = i + BAR[k][0] - 1;
    for (int32_t j = i; j < e; j++) next[j + 1].down = is[j].down, next[j].up = is[j + 1].up;
    if (!k) next[0].down = (int16_t)(REST - is[0].up);  // the two ends of the stack always feel the load
    if (k == N - 1) next[e].up = (int16_t)(REST - is[e].down);
    else {
      const int32_t p = BAR[k][2], q = BAR[k + 1][2], x = is[e].down, y = is[e + 1].up, both = 2 * (q * x + p * y) / (p + q);  // what comes to the joint from above and from below, and how hard the two press on one another if they touch
      const int32_t was = gap_[a][k];
      const bool blow = blow_ && (where_ == k || where_ + 5 == k);
      int32_t above = both, below = both, open = 0;
      if (blow || was > 0 || both < PULL) above = blow && !side_ ? HARD : 0, below = blow && side_ ? HARD : 0, open = clip(was + (((16 * (below - 2 * y) / q + 16 * (above - 2 * x) / p) * OPEN) >> 10), 0, WIDE);  // they do not touch, so an end feels the blow or nothing, and both ends move
      gap_[b][k] = (int16_t)open, next[e].up = (int16_t)(above - x), next[e + 1].down = (int16_t)(below - y);
    }
    i = e + 1;
  }
  for (int32_t j = 0; j < M; j++) next[j].down = (int16_t)((((next[j].down - half) * KEEP) >> 8) + half), next[j].up = (int16_t)((((next[j].up - half) * KEEP) >> 8) + half);
  now_ = (now_ + 1) & 0xfffff;
}

void setup() {
  seed_ = esp_random();
  on_ = part_ = time_ = now_ = blow_ = side_ = last_ = push_ = jolt_ = fast_ = 0, wait_ = 2, where_ = 4, hard_ = HARD * 2;
  for (int32_t i = 0; i < 4; i++) k_[i] = to_[i] = left_[i] = 0;
  for (int32_t i = 0; i < TAPS; i++) hits_[i] = 9999, much_[i] = 0;
  for (int32_t i = 0; i < 1024; i++) ink_[i] = tone((i - 512) * 16);
  for (int32_t i = 0; i < HIST; i++) {
    for (int32_t j = 0; j < M; j++) light_[i][j].down = light_[i][j].up = i ? 0 : REST >> 1;
    for (int32_t k = 0; k < N; k++) gap_[i][k] = 0;
  }
  for (int32_t i = 0; i < HIST * 2; i++) step();  // so that there is light in them when it is switched on
}

void update(float dt, const InputFrame& input) {
  float* const knob[4] = {&lateK, &sizeK, &foldK, &turnK};
  part_ += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000) * 16;
  const int32_t t = part_ / 15625;  // 1024 to a second
  part_ -= t * 15625;
  for (int32_t i = 0; i < 4; i++) {
    const float top = LOW_[i] + 131072.0f / SPAN[i];
    PFParams::apply(input, i, knob[i], LOW_[i], top, 131072.0f / SPAN[i] / 48.0f);
    const int32_t to = clip(PFMath::ifloor((*knob[i] - LOW_[i]) * SPAN[i] + 0.5f), 0, 131072), d = to - k_[i];
    if (to != to_[i]) to_[i] = to, left_[i] = GLIDE;
    if (!d) continue;
    k_[i] += !on_ || t >= left_[i] ? d : d * t / left_[i], left_[i] -= t;
  }
  on_ = 1;
  if (input.btnPressed[2]) push_ = KICK, last_ = (last_ + 1) % TAPS, hits_[last_] = 0, much_[last_] = hard_ >> 1, hard_ >>= 5;
  for (int32_t i = 0; i < TAPS; i++) hits_[i] = least(9999, hits_[i] + t);
  hard_ = least(HARD * 2, hard_ + t);
  for (int32_t n = t; n > 0; n -= 16) {  // a 64th of a second at a time, so that it is the same at every frame rate
    const int32_t h = least(16, n), e = least(h, push_);
    fast_ = clip(fast_ + ((e * KNOCK - (jolt_ * LOAD + fast_ * DRAG) * h) >> 10), -16000, 16000), push_ -= e;
    jolt_ += (fast_ * h) >> 10;
    if (jolt_ < 0) jolt_ = fast_ = 0;
  }
  time_ += t * PACE;
  while (time_ >= 4096) time_ -= 4096, step();
  const int32_t size = five(SIZE, k_[1]), late = least(LATEST, (five(LATE, k_[0]) * five(HEAR, k_[1])) >> 10), first = five(FIRST, k_[0]);
  const int32_t tilt = five(TILT, k_[0]) + five(CLIMB, k_[1]), now = (now_ - 1) * 256 + (time_ >> 4);
  const int32_t turn = ((k_[3] - UPRIGHT) * 17) >> 7, slide = five(SLIDE, k_[3]), lift[4] = {five(FOLD[0], k_[2]), five(FOLD[1], k_[2]), five(FOLD[2], k_[2]), five(FOLD[3], k_[2])}, room = five(ROOM, k_[1]), wider = 1024 + jolt_;
  sn_ = sine(turn), cs_ = sine(turn + 16384), mid_ = slide;
  int32_t tall[N];
  for (int32_t k = 0; k < N; k++) high_[k] = (BAR[k][1] * size) >> 6, over_[k] = 16777216 / high_[k], tall[k] = high_[k] * BAR[k][0];  // how tall a piece of it is, 256 to an LED
  mid_ += tall[MID] >> 1;
  for (int32_t i = 0, n = 0; i < WAY; i++) {
    if (i >= EDGE[n + 1]) n++;
    Spot& s = spot_[i];
    const int32_t fold = lift[n] + (lift[n + 1] - lift[n]) * (i - EDGE[n]) / (EDGE[n + 1] - EDGE[n]);  // how far down the fold takes it here
    const int32_t z = mag(i * 128 - first), after = most(0, late * ((((z * z) >> 8) * 41 + z * 1024) >> 8) / 227000 + ((fold * 6) >> 8));  // later and later the farther it is, so the fronts bend
    const int32_t T = now - after, w = T & 255, a = (T >> 8) & 31, b = (a + 1) & 31, from = TOP - slide + (((i * 128 - 4096) * tilt) >> 10) + fold;
    const int16_t *const g = gap_[a], *const q = gap_[b];
    s.late = after, s.from = from, s.part = w, s.was = light_[a], s.is = light_[b];
    int32_t k = MID, y = from;
    while (k > 0 && y > -FAR) {  // the blocks above, as far as the panel goes. Those beyond it are put out of the way
      k--, y -= (((((g[k] + (((q[k] - g[k]) * w) >> 8)) * room) >> 8) * wider) >> 8);  // how wide the joint below a block is here
      s.ends[k][1] = y, y -= tall[k], s.ends[k][0] = y;
    }
    while (k > 0) k--, s.ends[k][0] = s.ends[k][1] = -FAR * 4;
    for (k = MID, y = from; k < N && y <= FAR; k++) {
      s.ends[k][0] = y, y += tall[k], s.ends[k][1] = y;
      if (k < N - 1) y += (((((g[k] + (((q[k] - g[k]) * w) >> 8)) * room) >> 8) * wider) >> 8);
    }
    while (k < N) s.ends[k][0] = s.ends[k][1] = FAR * 4, k++;
  }
  for (int32_t i = 0; i < WAY; i++) {
    const Spot &a = spot_[most(0, i - 1)], &b = spot_[least(WAY - 1, i + 1)];
    spot_[i].bend = b.late - a.late, spot_[i].lean = b.from - a.from;
  }
}

static inline uint32_t lit(const Spot& s, int32_t v0, int32_t part, int32_t b, bool taps) {  // the ink at a place in block b
  const int32_t h = high_[b], z = clip(((v0 - s.ends[b][0]) * over_[b]) >> 16, 0, BAR[b][0] * 256 - 1), m = PLACE[b] + (z >> 8), at = (z & 255) - part;  // which piece of it, and how far down that
  const Light &was = s.was[m], &is = s.is[m];
  int32_t v = is.down + is.up + (((was.down - is.down) * clip(((at * h) >> 8) + 128, 0, 256)) >> 8) + (((was.up - is.up) * clip((((256 - (z & 255) - part) * h) >> 8) + 128, 0, 256)) >> 8);  // in front of a front is what was there the step before
  int32_t more = 256;
  for (int32_t j = 0; taps && j < TAPS; j++) {
    const int32_t g = hits_[j] - (s.late >> 4);
    if (g <= 0 || g >= GONE) continue;
    const int32_t d = g * RUN - mag(v0 - s.from - mid_);  // it leaves from inside the middle block, or from where that was before the stack slid
    more += (((much_[j] * (GONE - g)) >> 12) * clip(least(d, BAND - d) >> 3, 0, 256)) >> 8;  // the light of a tap is no light of its own. It makes what it passes so much brighter, and red turns amber. It grows out of a line there, and opens when it is as broad as it gets
  }
  if (more > 256) v = (v * more) >> 8;
  return ink_[clip((v >> 4) + 512, 0, 1023)];
}
void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  const int32_t sn = sn_, cs = cs_, wide = 4194304 / ((W * 128 * cs + H * 128 * mag(sn)) >> 14);
  bool taps = false;
  for (int32_t j = 0; j < TAPS; j++) taps |= hits_[j] < 9999;
  int32_t k = MID;
  for (int32_t y = 0; y < H; y++) {
    const int32_t Y = y * 256 + 128 - H * 128;
    int32_t along = Y * cs - (128 - W * 128) * sn, across = (128 - W * 128) * cs + Y * sn;
    for (int32_t x = 0; x < W; x++, along -= 256 * sn, across += 256 * cs) {
      const int32_t q = (((across >> 14) * wide) >> 8) + 16384, i = (q + 120) >> 8, side = q - i * 256;  // the place across the stack it is nearest to, and how far beside that, 256 to the next
      const Spot& s = spot_[i];
      const int32_t v0 = (along >> 14) - ((s.lean * side) >> 9), part = s.part - ((s.bend * side) >> 9);  // how far along the stack, and how far from one step to the next
      if (s.ends[k][0] <= v0 - 128 && s.ends[k][1] >= v0 + 128) {  // all of the LED is in the block the one beside it was in, as nearly all of them are
        const uint32_t o = lit(s, v0, part, k, taps);
        PFCanvas::setPixel(x, y, (uint8_t)o, (uint8_t)(o >> 8), (uint8_t)(o >> 16));
        continue;
      }
      while (k < N - 1 && s.ends[k + 1][0] < v0 + 128) k++;
      while (k > 0 && s.ends[k][0] >= v0 + 128) k--;
      int32_t R = 0, V = 0, L = 0;
      for (int32_t b = k; b >= 0 && s.ends[b][1] > v0 - 128; b--) {
        const int32_t c = least(v0 + 128, s.ends[b][1]) - most(v0 - 128, s.ends[b][0]);
        if (c <= 0) continue;
        const uint32_t o = lit(s, v0, part, b, taps);
        R += (int32_t)(o & 255) * c, V += (int32_t)((o >> 8) & 255) * c, L += (int32_t)(o >> 16) * c;
      }
      PFCanvas::setPixel(x, y, (uint8_t)least(255, R >> 8), (uint8_t)least(255, V >> 8), (uint8_t)least(255, L >> 8));
    }
  }
  PFCanvas::present();
}
}  // namespace FreeEnd
