// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Exactly One
// Author:  patternflow-lab
// Lineage: original, pattern round 832, sheet 834. The toothpick sequence of
//          Applegate, Pol and Sloane, 2010, with sticks that burn out. From
//          memory
// Twin:    incoming/pattern-study/patterns/exactly-one.js (the JavaScript is the source of truth)
//
// The device's copy of Exactly One, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. TBD
//
// Buttons: K1 tap sends a ring of heat through the lace. In the frame it is pressed it starts at the lit stick nearest the middle, runs out to the edges, and every stick it passes flares up and cools again, those that had gone dark too. A tap that comes soon after another has less to give
// Knob 1: Stretch. How long the sticks are. Down here each is drawn in to a single point that burns the whiter for it, and the lace is a field of stars. On the way up they cool and the light runs out of them along the sticks. It opens in the middle, where each just reaches the next. Up here they run on past their neighbours into the dark and cross one another like the threads of a cloth
// Knob 2: Glow. How long a stick goes on burning and how much it heats what lies beside it. Down here only the growing rim is lit and rings of it run through the dark. It opens in the middle, where the whitest sticks have a violet rim. From there up the rims fill the gaps between the sticks, and up here nothing goes out and the panel is one hot sheet with a few dark windows
// Knob 3: Comb. How much of the lace has been combed. It opens down here, where the sticks stand square to each other. On the way up the same sticks come up out of the dark turned about their middles, each running on into the next like hair, along curves that part and close round two spots. It begins in the middle and spreads to the top and the bottom, and the lace sinks away beneath it. Halfway one shows through the other. Up here all of it is hair
// Knob 4: Swell. How far the lace is pushed up from behind. It opens down here, where it hangs flat. On the way up a ball rises in the middle and grows until it fills the panel. The squares on top of it get as wide as a thumb and those at its rim are squeezed to hairs

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace ExactlyOne {
const char* NAME = "Exactly One";
const char* const KNOB_LABELS[4] = {"Stretch", "Glow", "Comb", "Swell"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = FRAME_W, H = FRAME_H;
// The sticks' middles stand on a grid, 192 to a step and 64 to an LED. X0, Y0 is the middle of the panel.
constexpr int32_t NX = 35, NY = 57, X0 = 17, Y0 = 28, SP = 192, SPOTS_ALL = NX * NY;
constexpr float LOW_[4] = {-1.0f, 0.0f, 0.0f, 0.06f}, HIGH_[4] = {1.0f, 4.0f, 1.0f, 1.0f};
// A spot that never had a stick, and how old one gets before its place is free again, at least and at most.
constexpr int32_t NONE = 255, OLD[2] = {14, 44};
// How fast the ends go, 65536 to a stick's half in a 1024th of a second: always so much, and so much shared by all the ends and six more.
constexpr int32_t RUSH[3] = {224, 4096, 6};
// How many rounds after the last stick was laid another is, when fewer ends than the third are at it, and when there are more.
constexpr int32_t CALM[3] = {6, 12, 12};
// A ring of heat gets so far in a millisecond, 1024 to an LED, warms a stick for so many of them, is over after so many and has all its strength again after so many, and how hot it makes one.
constexpr int32_t WAVES = 3, SPREAD = 215, RISE = 180, LAST = 460, REST = 900, SHINE = 244;
// How far from the middle the lace is pushed up, 64 to an LED: so far at once, and so much more by the end of the turn. And how much wider the middle gets by then, 64 to as wide again.
constexpr int32_t BALL[2] = {448, 3008}, SWOLLEN = 96;
// Where the combed strokes part and close.
constexpr int32_t SPOTS[2][2] = {{-1100, 1700}, {900, -2300}}, WAY = 7186;
// How far past its neighbour half a stick goes.
constexpr int32_t MORE = 260;
// Of 256, how near to white heat a stick gets when all of it is in one point, however old it is.
constexpr int32_t GATHER = 216;
// How steeply the light falls off along a stick that is not all lit. This much takes two LEDs.
constexpr int32_t SOFT = 500;
// How far from the middle the comb sets in, 64 to an LED, how far it is from where it starts on the lace to where it is done with it, and how much further the light gets along a stick that has been combed, 256 for twice as far.
constexpr int32_t COMB[3] = {2048, 10240, 218};
// Of 256, what cannot be told from black yet. What a knob brings up starts from there, or its first clicks would show nothing.
constexpr int32_t DARK = 44;
// As many as can grow at once.
constexpr int32_t ENDS = 768;
struct Stop { int32_t at; uint32_t c; };
constexpr Stop INK[7] = {{0, 0}, {36, 0x080024}, {87, 0x480054}, {138, 0xc4004e}, {189, 0xff3668}, {230, 0xffc4c4}, {255, 0xfffcf6}};

float stretchK = 0.0f, glowK = 2.0f, combK = 0.0f, swellK = 0.06f;  // where the Lab opens them

static int32_t at_[4], on_, part_, f_, rate_, last_, seen_, glow_, life_, count_, wave_;
static uint32_t seed_;
static uint8_t age_[SPOTS_ALL], old_[SPOTS_ALL];  // how many rounds ago a stick was laid, and how old the one was that it took the place of
static int8_t comb_[SPOTS_ALL];  // the shortest way round from how a stick lies to how it is combed, 512 to a turn
static uint16_t ends_[ENDS], next_[ENDS];
static int32_t wx_[WAVES], wy_[WAVES], wt_[WAVES], ws_[WAVES], rest_;
static uint32_t tone_[256];
static uint16_t ease_[65];  // how bright so many 64ths of an LED's worth of a stick are, 256 to a whole one
constexpr int32_t WIDE = W + 2;  // a line may run half over the rim, so there is one LED more on every side
static uint8_t key_[WIDE * (H + 2)];  // how warm an LED is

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
static int32_t angle(int32_t x, int32_t y) {  // 65536 to a turn
  const int32_t ax = mag(x), ay = mag(y), r = least(ax, ay) * 16384 / most(most(ax, ay), 1);
  int32_t a = (r * (8192 + ((2847 * (16384 - r)) >> 14))) >> 14;
  if (ay > ax) a = 16384 - a;
  if (x < 0) a = 32768 - a;
  return y < 0 ? 65536 - a : a;
}
static inline int32_t longer(int32_t x, int32_t y) {  // how long the way x, y is, to one in seventy
  x = mag(x), y = mag(y);
  const int32_t a = most(x, y), b = least(x, y);
  return a ? a + ((b * b / a * 106) >> 8) : 0;
}
static int32_t root(int32_t n) {  // the whole part of the square root of n, up to 65536
  int32_t r = 0;
  for (int32_t b = 256; b; b >>= 1) if ((r + b) * (r + b) <= n) r += b;
  return r;
}
static uint32_t mix(uint32_t a, uint32_t b, int32_t f) {  // two colours, 256 to all of the second
  const uint32_t t = (uint32_t)f, k = 256u - t;
  return ((((a & 0xff00ffu) * k + (b & 0xff00ffu) * t) >> 8) & 0xff00ffu) | (((((a >> 8) & 255u) * k + ((b >> 8) & 255u) * t) >> 8) << 8);
}

static void lay() {  // a new stick where it has been dark the longest
  int32_t best = -1, top = 0;
  for (int32_t q = 0; q < 16; q++) {
    const int32_t i = X0 - 10 + deal(21), j = Y0 - 19 + deal(39), o = j * NX + i;
    int32_t m = 80;
    for (int32_t y = -3; y <= 3; y++) for (int32_t x = -3; x <= 3; x++) m = least(m, age_[o + y * NX + x]);
    const int32_t v = m * 8 + deal(48);
    if (m * 5 >= life_ * 4 && v > top) top = v, best = o;
  }
  if (best < 0 || count_ == ENDS) return;
  old_[best] = age_[best], age_[best] = 0, ends_[count_++] = (uint16_t)best, last_ = 0;
}
static void round_() {  // every end that touches nothing gets a stick across it
  for (int32_t o = 0; o < SPOTS_ALL; o++) if (age_[o] < NONE - 1) age_[o]++;
  int32_t n = 0, seen = 0;
  for (int32_t e = 0; e < count_ && n < ENDS - 1; e++) {
    const int32_t o = ends_[e], j = o / NX, i = o - j * NX, way = (i + j) & 1 ? NX : 1;
    for (int32_t s = -1; s <= 1; s += 2) {  // what lies across this end can only be reached from the other side of it too
      const int32_t q = o + s * way, x = way == 1 ? i + s : i, y = way == 1 ? j : j + s;
      if (x < 1 || y < 1 || x > NX - 2 || y > NY - 2 || age_[q] < life_ || (age_[q - way] < life_ && age_[q + way] < life_)) continue;
      next_[n++] = (uint16_t)q;
      if (mag(x - X0) < 12 && mag(y - Y0) < 23) seen++;
    }
  }
  for (int32_t e = 0; e < n; e++) { const int32_t q = next_[e]; ends_[e] = (uint16_t)q, old_[q] = age_[q], age_[q] = 0; }
  count_ = n, last_++, seen_ = seen;
  if (last_ >= (seen < CALM[2] ? CALM[0] : CALM[1])) lay();
}

void setup() {
  seed_ = esp_random();
  on_ = part_ = f_ = last_ = wave_ = 0, rest_ = REST, seen_ = 1, rate_ = 700 * 256, glow_ = 7680, life_ = 30;
  for (int32_t i = 0; i < 4; i++) at_[i] = 0;
  for (int32_t i = 0; i < WAVES; i++) wx_[i] = wy_[i] = ws_[i] = 0, wt_[i] = -1;
  for (int32_t i = 0, j = 1; i < 256; i++) {
    while (i > INK[j].at) j++;
    tone_[i] = mix(INK[j - 1].c, INK[j].c, (i - INK[j - 1].at) * 256 / (INK[j].at - INK[j - 1].at));
  }
  for (int32_t j = 0, o = 0; j < NY; j++) for (int32_t i = 0; i < NX; i++, o++) {  // the shortest way round from how a stick lies to how it is combed. A stick has no head, so half a turn is none
    const int32_t x = (i - X0) * SP, y = (j - Y0) * SP;
    const int32_t way = ((angle(x - SPOTS[0][0], y - SPOTS[0][1]) - angle(x - SPOTS[1][0], y - SPOTS[1][1])) >> 1) + WAY - ((i + j) & 1 ? 16384 : 0);
    comb_[o] = (int8_t)((((way + 16384) & 32767) >> 7) - 128), age_[o] = old_[o] = NONE;
  }
  const int32_t down = deal(25), o = (Y0 - 12 + down) * NX + X0 - 5 + deal(11);
  age_[o] = 0, ends_[0] = (uint16_t)o, count_ = 1;
}

void update(float dt, const InputFrame& input) {
  float* const knob[4] = {&stretchK, &glowK, &combK, &swellK};
  part_ += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  const int32_t ms = part_ / 1000;
  part_ -= ms * 1000;
  for (int32_t i = 0; i < 4; i++) {
    PFParams::apply(input, i, knob[i], LOW_[i], HIGH_[i], (HIGH_[i] - LOW_[i]) / 48.0f);
    const int32_t to = PFMath::ifloor(*knob[i] * 65536.0f + 0.5f), d = to - at_[i];
    at_[i] = !on_ || mag(d) < 128 ? to : at_[i] + d * ms / (ms + 40);
  }
  on_ = 1;
  const int32_t k2 = at_[1], of = (k2 >> 3) & 16383;  // seven and a half rounds at the bottom, thirty in the middle and 120 up here
  glow_ = ((1920 * (16384 + ((of * (36864 + ((of * 12288) >> 14))) >> 14))) >> 14) << (2 * (k2 >> 17));
  life_ = clip(glow_ >> 8, OLD[0], OLD[1]);
  for (int32_t i = 0; i < WAVES; i++) if (wt_[i] >= 0) wt_[i] = wt_[i] + ms > 1000 ? -1 : wt_[i] + ms;
  rest_ = least(rest_ + ms, REST);
  if (input.btnPressed[0]) {
    int32_t best = 1 << 30;
    const int32_t i = wave_;
    for (int32_t y = -18; y <= 18; y++) for (int32_t x = -9; x <= 9; x++) {
      const int32_t a = age_[(Y0 + y) * NX + X0 + x], v = longer(x * 64, y * 64) + (a < 8 ? 1024 : a < 160 ? 0 : 4096);
      if (v < best) best = v, wx_[i] = x * SP, wy_[i] = y * SP;
    }
    wt_[i] = ms, ws_[i] = 256 * rest_ / REST, rest_ = 0, wave_ = (i + 1) % WAVES;
  }
  const int32_t want = (RUSH[0] + RUSH[1] / (seen_ + RUSH[2])) * 256;
  rate_ += ((want - rate_) * least(ms, 64)) >> 8;
  f_ += (rate_ >> 4) * ms * 64 / 1000;
  while (f_ >= 65536) f_ -= 65536, round_();
}

static bool beyond_;  // whether the light has run past the neighbour of the stick being drawn
static int32_t near_, past_, dark_;  // how bright that stick is next to its middle or past its neighbour, there without the limits, and at its end, 256 and over to all of it
static int32_t wide_, drawn_, long_, drawing_, gather_, cool_, swell_, flat_, reached_, px_, py_, press_;
static int32_t wider_[129];  // how much wider the middle is than it was at every 128th of the way out to the rim
static bool running_;

// Where two sticks meet the brighter is seen.
static inline void put(uint8_t* at, int32_t c, int32_t part) {
  const int32_t k = (c * ease_[part]) >> 8, was = *at;
  *at = (uint8_t)(k > was ? k : was);
}
static int32_t ring(int32_t x, int32_t y) {  // how hot the rings have made what lies here
  int32_t hot = 0;
  for (int32_t i = 0; i < WAVES; i++) {
    if (wt_[i] < 0) continue;
    const int32_t t = wt_[i] - longer(x - wx_[i], y - wy_[i]) * 16 / SPREAD;
    if (t <= 0 || t >= LAST) continue;
    const int32_t g = t < RISE ? (RISE - t) * 256 / RISE : (LAST - t) * 256 / (LAST - RISE);
    hot = most(hot, (ws_[i] * (t < RISE ? 256 - ((g * g) >> 8) : g)) >> 8);
  }
  return hot;
}
static inline void swell() {  // where that is seen with the lace pushed up in the middle, and how close together the lines lie there, 16384 for not at all
  press_ = 16384;
  if (!swell_) return;
  const int32_t q = (longer(px_, py_) * reached_) >> 16;
  if (q >= 1280) return;
  if (q >= 1024) { press_ = flat_ + (((16384 - flat_) * (q - 1024)) >> 8); return; }
  const int32_t i = q >> 3, scale = wider_[i] + (((wider_[i + 1] - wider_[i]) * (q & 7)) >> 3);
  px_ = (px_ * scale) >> 14, py_ = (py_ * scale) >> 14, press_ = ((((scale >> 2) * (scale >> 2)) >> 14) * (flat_ >> 2)) >> 8;
}
static inline void stroke(int32_t ax, int32_t ay, int32_t bx, int32_t by, int32_t len, int32_t dim, int32_t c0, int32_t heat, int32_t lean) {  // a line of light from a to b, shared out between the two LEDs it runs between
  const int32_t ex = bx - ax, ey = by - ay;
  const bool tall = mag(ey) > mag(ex);
  const int32_t e = (tall ? ey : ex) >> 1, g = (tall ? ex : ey) >> 1, c = ((tall ? ay + by : ax + bx) >> 1) - 32, far = mag(e);
  const bool fades = dark_ < 256;
  const int32_t knee = !beyond_ ? 32 : len == SP + MORE ? far * SP / (SP + MORE) : far * SP / most(len, SP), less = fades ? (near_ - past_) * 256 / most(far - knee, 64) : 1, rim = beyond_ ? 64 : 32;  // what the light has not reached goes dark within an LED past the neighbour, and within half of one next to the middle
  const int32_t lit = dark_ ? far : least(far, knee + most(near_ * 256 / less, rim));  // how far out there is anything to draw
  const int32_t m0 = most((c - lit) >> 6, 0), m1 = least((c + lit + 63) >> 6, (tall ? H : W) - 1), edge = (tall ? W : H) - 1;
  const int32_t c1 = (tall ? ax + bx : ay + by) >> 1, side = mag(g) + 64;
  if (m0 > m1 || c1 + side < 0 || c1 - side > (edge + 1) * 64) return;
  const int32_t slope = g ? g * 16384 / e : 0, warm = cool_ / most(beyond_ ? knee : far, 64), wane = beyond_ ? 6 : 5, step = tall ? WIDE : 1, over = tall ? 1 : WIDE;
  int32_t d = m0 * 64 - c, v = (c1 - 32) * 256 + ((d * slope) >> 6);
  uint8_t* row = key_ + WIDE + 1 + m0 * step;
  const int32_t tilt = lean ? (e < 0 ? -lean : lean) * 128 / most(far, 64) : 0;
  for (int32_t m = m0; m <= m1; m++, d += 64, v += slope, row += step) {
    const int32_t n = v >> 14;
    if ((uint32_t)(n + 1) > (uint32_t)(edge + 1)) continue;
    const int32_t b = (v >> 8) & 63, q = mag(d), out = q - knee;
    int32_t own = clip(c0 + ((q * warm) >> 8), 0, 255);
    if (gather_) own += (((255 - own) * gather_ >> 8) * least(own * 4, 255)) >> 8;
    if (heat) own += (most(SHINE - own, 0) * clip(heat + ((d * tilt) >> 8), 0, 256)) >> 8;
    int32_t h = (own * dim) >> 8;
    if (q > far) h = (h * (64 + far - q)) >> 6;
    if (fades && out > 0) {
      const int32_t dull = clip(near_ - ((out * less) >> 8), dark_, 256), seen = dull + ((dull * (256 - dull)) >> 9);  // quick to leave the black and slow to get white
      h = (h * (256 - (((256 - seen) * least(out, rim)) >> wane))) >> 8;
    }
    uint8_t* at = row + n * over;
    put(at, h, 64 - b);
    if (b) put(at + over, h, b);
  }
}
static void stick(int32_t i, int32_t j, int32_t a, int32_t part) {
  const int32_t c0 = 255 - ((a * cool_) >> 16), was = a >> 8;
  const int32_t x = (i - X0) * SP + 32, y = (j - Y0) * SP + 32;
  const int32_t warm = running_ && was < 160 ? least(160 - was, 128) : 0;
  if (c0 + (cool_ >> 8) <= 0 && !warm) return;
  const int32_t across = (i + j) & 1;
  const int32_t turn = clip((drawn_ - clip(mag(y), COMB[0], H * 32)) * 256 / COMB[1], 0, 256);  // how far the comb has got with this one
  for (int32_t set = turn > 255; set <= (turn > 0); set++) {  // under the comb a stick goes out as it lies in the lace, and comes up twice as fast as it is combed
    const int32_t far = set ? wide_ + ((long_ * (turn + drawing_)) >> 9) : wide_;  // how far the light has run along this one
    beyond_ = far > 16384;
    const int32_t fall = ((beyond_ ? MORE : SP - 32) * SOFT) >> 8, open = beyond_ ? far - 16384 : far;
    near_ = open ? DARK + ((open * (256 - DARK + fall)) >> 14) : 0, past_ = near_ - fall, dark_ = clip(past_, 0, 256);
    const int32_t len = a < 256 || !beyond_ ? (SP * part) >> 8 : SP + ((MORE * least(a - 256, 256)) >> 8);
    const int32_t born = set ? least(a >> 2, 256) : a > 255 ? 256 : beyond_ ? 256 : part + (((256 - part) * least(near_, 256)) >> 8);  // where the sticks are points a new one comes up slowly. A combed one takes four rounds, as it starts from no other's end
    const int32_t lit = (born * (set ? DARK + (((256 - DARK) * least(turn, 128)) >> 7) : 256 - turn)) >> 8;
    int32_t ux = across ? 0 : len, uy = across ? len : 0;
    if (set) {
      const int32_t way = (across ? 16384 : 0) + comb_[j * NX + i] * 128;
      ux = (sine(way + 16384) * len) >> 14, uy = (sine(way) * len) >> 14;
    }
    const int32_t heat = warm ? (ring(x - ux, y - uy) * warm) >> 7 : 0, hotter = warm ? (ring(x + ux, y + uy) * warm) >> 7 : 0;  // at its two ends
    if (c0 + (cool_ >> 8) <= 0 && !heat && !hotter) continue;
    px_ = x - ux, py_ = y - uy;
    swell();
    const int32_t ax = px_, ay = py_, p0 = press_;
    px_ = x + ux, py_ = y + uy;
    swell();
    stroke(2048 + ax, 4096 + ay, 2048 + px_, 4096 + py_, len, (least(112 + (((p0 + press_) * 80) >> 14), 256) * lit) >> 8, c0, (heat + hotter) >> 1, hotter - heat);
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  const int32_t k1 = at_[0], k4 = least((most(at_[3] - 3932, 0) * 1089) >> 12, 16384);
  const int32_t k3 = at_[2] >> 1;
  wide_ = (65536 + k1) >> 2;  // how far the light has run out along the sticks, 16384 to where they meet and as much again to the end of the turn
  const int32_t shut = most(16384 - wide_, 0) >> 6;
  gather_ = (shut * shut * GATHER) >> 16;  // how much of what it lacks to white heat one gets as it is drawn in
  drawn_ = COMB[0] + (((k3 + ((k3 * (32768 - k3)) >> 17)) * ((H * 32 + COMB[1] - COMB[0]) >> 3)) >> 12), long_ = (least(wide_, 32768 - wide_) * COMB[2]) >> 8, drawing_ = k3 >> 7;  // how far out the comb has been drawn, a quarter as fast again at first and a quarter slower at the end, and how much further the light gets along what it has passed, half of it while it passes and half by the end of the turn
  const int32_t f = f_ >> 8;
  cool_ = 16711680 / glow_;  // how much a stick cools in a round. Its end is a round younger than its middle, and that much warmer
  const int32_t lost = 255 - ((most(at_[1] - 49152, 0) * 60) >> 16);  // how much colder than a stick the LEDs beside it are
  const int32_t even = least(most(k4, k3 >> 1) >> 2, 256);
  for (int32_t i = 0; i <= 64; i++) {  // how bright an LED is that has i 64ths of a stick. As the lace is bent and its lines run between the LEDs, seven eighths for a half, or they would blink on their way from one to the next. The first clicks go easier on the one that has next to nothing of it
    const int32_t none = 64 - i, less = 256 - ((none * none) >> 4), more = 256 - (none * none * none >> 10);
    ease_[i] = (uint16_t)(less + (((more - less) * even) >> 8));
  }
  const int32_t swollen = root(k4 * 4) * SWOLLEN, ball = BALL[0] + ((k4 * BALL[1]) >> 14);  // how much wider the middle is than it was, and how far out that goes
  flat_ = 268435456 / (16384 + swollen), reached_ = 67108864 / ball;  // how close together the lines lie at its rim, and 1024 to the way out to that
  for (int32_t i = 0; k4 && i <= 128; i++) wider_[i] = ((16384 + swollen) << 14) / (16384 + ((swollen * i) >> 7));
  swell_ = k4, running_ = false;
  for (int32_t i = 0; i < WAVES; i++) running_ |= wt_[i] >= 0;
  memset(key_, 0, sizeof key_);
  for (int32_t j = Y0 - 23; j <= Y0 + 23; j++) {
    for (int32_t i = X0 - 13, o = j * NX + i; i <= X0 + 13; i++, o++) {
      const int32_t a = age_[o];
      if (a == NONE) continue;
      if (!a && old_[o] < NONE) stick(i, j, old_[o] * 256 + f, 256);
      stick(i, j, a * 256 + f, a ? 256 : f);
    }
  }
  memset(key_, 0, WIDE), memset(key_ + (H + 1) * WIDE, 0, WIDE);  // what was drawn just outside the panel lights nothing in it
  for (int32_t y = 1; y <= H; y++) key_[y * WIDE] = key_[y * WIDE + W + 1] = 0;
  for (int32_t o = WIDE + 1, y = 0; y < H; y++, o += 2) for (int32_t x = 0; x < W; x++, o++) {
    const uint8_t* at = key_ + o;
    int32_t h = *at;
    if (lost < 255) h = most(h, most(most(at[-1], at[1]), most(at[-WIDE], at[WIDE])) - lost);
    const uint32_t c = tone_[h];
    PFCanvas::setPixel(x, y, (uint8_t)(c >> 16), (uint8_t)(c >> 8), (uint8_t)c);
  }
  PFCanvas::present();
}
}  // namespace ExactlyOne
