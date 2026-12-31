// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Optically Thin
// Author:  patternflow-lab
// Lineage: original, pattern round 798, sheet 800
// Twin:    incoming/pattern-study/patterns/optically-thin.js (the JavaScript is the source of truth)
//
// The device's copy of Optically Thin, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. No LED asks which sheets cover it. A frame projects five sheets of
// fourteen to twenty strips each once, and keeps only the sides of the strips,
// up to three hundred. A row looks at the sides that cross it and notes where
// the light goes up and down, and one walk from left to right adds that up. So
// a sheet that fills the panel costs no more than its outline. Strips next to
// each other that look alike share a side less. How much of the light behind
// gets by and the colour come from tables made in setup(). The tables and the
// sides come to 22 KB.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace OpticallyThin {
const char* NAME = "Optically Thin";
const char* const KNOB_LABELS[4] = {"Thin", "Curl", "Back", "Accord"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = FRAME_W, H = FRAME_H, N = 5, SIDES = 20;  // the panel, how many sheets, and how many flat strips one that is bent is made of at the most
constexpr float LOW_[4] = {-1.0f, 0.0f, 0.0f, 0.06f}, TOP_[4] = {1.0f, 4.0f, 1.0f, 1.0f};  // where the four knobs end
constexpr int32_t GLIDE = 41;  // the picture goes from one step of a knob to the next. It sets off in the frame the knob moves and nine tenths of the way take a tenth of a second, 1024 to a second
constexpr int32_t SHEET[N][11] = { // the middle of each sheet across, down and into the panel, half its length and half its width, in LEDs. How much gas is in it, 16 to GAS, how it leans and how far it is turned at rest, 65536 to a round, its pace, 256 to a radian in a second, how much of the bend it takes, 256 to all of it, and how many strips it is made of
  {18, 20, 20, 150, 40, 15, 11500, 5215, 230, 256, 16},
  {48, 46, -6, 130, 26, 18, -5200, 19817, 262, 205, 14},
  {18, 84, 40, 160, 38, 14, 19500, 11473, 215, 307, 16},
  {50, 106, 10, 140, 30, 17, 3300, 27118, 240, 230, 14},
  {32, 64, 120, 220, 60, 11, -9500, 22946, 170, 180, 20},
};
constexpr int32_t RING[N][6] = { // rolled up: where the middle is, half the width of what is rolled, in LEDs, and which way it leans and nods, so that the eye looks right through it
  {-17, -48, 24, 92, 12845, -10740},
  {15, -15, 4, 47, -8192, 13060},
  {-17, 31, 44, 147, 21673, 12936},
  {16, 49, 14, 70, 13106, 10007},
  {3, 5, 96, 376, -21220, -15995},
};
constexpr int32_t EYE = 15360, NEAR[2] = {5120, 5120};  // how far in front of the panel the eye is, 256 to an LED, how near to it a thing can come and from how far before that it is held back
constexpr int32_t HOT = 928, GAS = 180, THIN = 410, MOST = 10240, DEEP = 128;  // how bright it is where no light gets by, 1023 to white. How much of a sheet there is to look through from the front, 4096 to one that lets a third of the light by. How far round it goes before it counts as edge on, 4096 to one seen from the front, how much there is to look through at the most, and half of how thick a sheet is then, 256 to an LED
constexpr int32_t THREAD = 230, DENSE = 6000;  // half of how wide a sheet is with K1 at the top, 256 to an LED, and how much more there is of it to look through
constexpr int32_t OPEN = 9860, TURNS = 2000, CURL[2] = {24000, 41536}, TUBE = 5632, CLOSE = 7000;  // how far the sheets have got with K2 half way up, 16384 to a ring, and from where on they turn to face the eye. How far round they are bent before that, 65536 to a ring, and what the turning adds. Half of how long the rings are, 256 to an LED, and how much denser, 4096 to as much again
constexpr int32_t FLAT = 27200, SPRING = 12544, STIFF = 2253, WHIP = 100;  // how fast a sheet turns when that has pulled it flat, how hard it springs back when it is bent, how soon that dies down, and how far a push bends it
constexpr int32_t LEAN = 2920, PITCH = 9900, NOD = 147, DRIFT[2] = {1280, 1536};  // how far a sheet leans and nods by itself, 65536 to a round, how far a push makes it nod, and how far it drifts across and down, 256 to an LED
constexpr int32_t KICK = 1735615, RUN[2] = {7, 1}, HARD[2] = {16, 32};  // how hard a push turns a sheet, how long it takes over an LED, 1024 to a second, from one end of the panel to the other and out from the middle, and how much of it comes by itself and by hand
constexpr int32_t EACH[2] = {5600, 3000}, REST = 330, HOLD = 3000;  // how long it is from one push to the next, how soon after a tap the next one counts, and how long after it the sheets are left alone, 1024 to a second
constexpr int32_t ROW[5] = {700, 2600, 4700, 12516, 5200}, STEP = 6656, NEARER = 512, FAR = 4096, LENGTH = 21504, WIDTH = 5632, THICK = 5000;  // in step: how the sheets lean, how much more and less in time, how far they nod, how far they are turned and how much further each one is than the one above it, 65536 to a round. How far down each one hangs and how much deeper, 256 to an LED, how deep the middle one is, how long and how wide they are, and how much denser
constexpr int32_t SLANT = 250, BACK = 922;  // the light behind comes up from the lower right: so much further with every LED across and twice that with every LED down, 65536 from none of it to all of it, and how bright it is, 1023 to white
constexpr int32_t INK[7][4] = {{0, 0, 0, 0}, {92, 0, 16, 52}, {266, 0, 74, 118}, {470, 0, 178, 156}, {675, 96, 246, 204}, {840, 224, 255, 240}, {1023, 255, 255, 255}};  // where each stands from dark to light, and the colour
constexpr int32_t EDGES = 400, LIKE = 24;  // how many sides of strips there can be at a time, and how much less than that two strips next to each other differ to count as one

float thinK = 0.0f, curlK = 2.0f, backK = 0.0f, accordK = 0.06f;  // where the Lab opens them

struct Side { int32_t x, go, w, a; uint16_t top, end; int16_t ax, ay, next; };  // the side of a strip: where it is and how far it goes in a row, 65536 to an LED, one over that, from where to where, 256 to a row, and what there is to look through on its right
static Side side_[EDGES];
static uint32_t tone_[1024], seed_, clock_;
static uint16_t left_[2048], at_[3 * N];
static int16_t wave_[257], shade_[2 * H + W], head_[H];
static int32_t k_[4], th_[N], tw_[N], ph_[N], pw_[N], fl_[N], fw_[N], age_[4], way_[4], sign_[4];
static int32_t on_, part_, wait_, rest_, turn_, big_, thin_, gas_, more_, curl_, first_, roll_, step_, glow_, sides_;

static inline int32_t least(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t most(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t mag(int32_t v) { return v < 0 ? -v : v; }
static inline int32_t mul(int64_t a, int32_t b, int32_t n) { return (int32_t)((a * b) >> n); }
static inline int32_t over(int64_t a, int32_t b) { return (int32_t)a == a ? (int32_t)a / b : (int32_t)(a / b); }  // most of them fit in 32 bits, and that is ten times as fast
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
static int32_t go(uint32_t c, int32_t i) { return swing((int32_t)((clock_ * c) >> 6) + at_[i]); }
static inline int32_t ease(int32_t x) { return (((x * x) >> 12) * (12288 - 2 * x)) >> 12; }  // from 0 to 4096, slower at either end
static inline int32_t toward(int32_t a, int32_t b, int32_t w) { return a + mul(b - a, w, 12); }  // so much of the way from the one to the other, 4096 to all of it

static void tune() {  // what the knobs stand for
  const int32_t a = k_[0] >> 4, u = 4096 - a, o = k_[1] >> 4, b = o < 8192 ? (OPEN * ((o * (57344 - 3 * o)) >> 15)) >> 13 : OPEN + (((16384 - OPEN) * (o - 8192)) >> 13), half = least(b, 8192) >> 1, past = most(b - TURNS, 0) * 4096 / (16384 - TURNS), c = k_[2] >> 4;
  big_ = 4096 + most(0, -a), thin_ = a > 0 ? 4096 - ((((u * u) >> 12) * u) >> 12) : 0;
  gas_ = GAS + ((GAS * least(a, 0)) >> 14), more_ = a > 0 ? (DENSE * ((a * a) >> 12)) >> 12 : 0;
  roll_ = (ease(past) + past) >> 1, first_ = 4096 - mul(4096 - past, 4096 - past, 12), curl_ = ((CURL[0] * ((half * (8192 - half)) >> 12)) >> 12) + ((CURL[1] * first_) >> 12);
  const int32_t from = mul((c * (12288 + c)) >> 14, (2 * H + W - 3) * SLANT + 65536, 12);
  glow_ = (HOT * (32768 - ((15 * c * (12288 - c)) >> 14))) >> 15;
  for (int32_t i = 0; i < 2 * H + W; i++) {  // how much brighter the light behind is than a sheet, along the slant
    const int32_t l = clip((from - (2 * H + W - 3 - i) * SLANT) >> 8, 0, 255);
    shade_[i] = (int16_t)(BACK * l * (765 - l) / 130050 - glow_);
  }
  const int32_t in = least(4096, (most((k_[3] >> 4) - 246, 0) * 4360) >> 12);
  step_ = (ease(in) + in) >> 1;
}

static void push(int32_t way, int32_t hard) {
  const int32_t z = turn_;
  age_[z] = 0, way_[z] = way, sign_[z] = deal(2) ? hard : -hard, turn_ = (z + 1) & 3;
}
static int32_t share(int32_t q) {  // how much of a push has come, from 0 to 4096
  return q <= 0 ? 0 : q >= 4096 ? 4096 : 4096 - (((4096 - q) * (4096 - q)) >> 12);
}

void setup() {
  seed_ = esp_random();
  for (int32_t i = 0; i < 4; i++) k_[i] = 0, age_[i] = 9999, way_[i] = sign_[i] = 0;
  on_ = 0, part_ = 0, clock_ = 0, wait_ = 1200, rest_ = 999, turn_ = 0;
  for (int32_t i = 0; i <= 256; i++) {  // round once in 256, from -16384 to 16384
    const int32_t b = i & 127, w = b * (128 - b), v = w * 65536 / (20480 - w);
    wave_[i] = (int16_t)(i & 128 ? -v : v);
  }
  for (int32_t i = 0, v = 1073741824; i < 2048; i++, v = mul(v, 1069555700, 30)) left_[i] = (uint16_t)(v >> 18);
  for (int32_t i = 0, a = 0; i < 1024; i++) {
    while (i > INK[a + 1][0]) a++;
    const int32_t* const c = INK[a];
    const int32_t* const e = INK[a + 1];
    tone_[i] = 0;
    for (int32_t z = 1; z < 4; z++) tone_[i] |= (uint32_t)(c[z] + (e[z] - c[z]) * (i - c[0]) / (e[0] - c[0])) << (8 * z - 8);
  }
  for (int32_t i = 0; i < N; i++) th_[i] = (deal(40000) - 20000) * 256, tw_[i] = ph_[i] = pw_[i] = fl_[i] = fw_[i] = 0;
  for (int32_t i = 0; i < 3 * N; i++) at_[i] = (uint16_t)deal(65536);
  tune();
}

void update(float dt, const InputFrame& input) {
  float* const knob[4] = {&thinK, &curlK, &backK, &accordK};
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
  if (wait_ <= 0) wait_ = EACH[0] + deal(EACH[1]), push(deal(2), HARD[0] * (10240 - big_) / 6144);
  if (input.btnPressed[1] && rest_ > REST) push(2, HARD[1] * rest_ * (10240 - big_) / 6137856), rest_ = 0, wait_ = most(wait_, HOLD);
  for (int32_t i = 0; i < N; i++) {
    const int32_t* const c = SHEET[i];
    const int32_t g = c[8] * c[8], other = i & 1 ? 1 : -1;
    int32_t kick = 0;
    for (int32_t z = 0; z < 4; z++) {
      const int32_t a = age_[z] - (way_[z] ? way_[z] > 1 ? mag(c[1] - 64) * RUN[1] : (128 - c[1]) * RUN[0] : c[1] * RUN[0]);
      if (a < 200 && a + t > 0) kick += sign_[z] * (share(25 * (a + t)) - share(25 * a));
    }
    kick >>= 4;
    const int32_t pull = (1467 * g) >> 16, sink = (490 * g) >> 16;
    for (int32_t r = 0; r < 2; r++) {
      const int32_t h = r ? t - (t >> 1) : t >> 1, w = tw_[i] >> 8;
      const int32_t e = over((int64_t)w * w, (1243 * g) >> 16) - swing((th_[i] >> 8) + 16384), room = clip((13107 - e) >> 1, 0, 4096);  // 16384 is just enough to go over the top
      tw_[i] -= mul(pull * h, swing(th_[i] >> 8), 14) + mul(tw_[i], (e > 13107 ? 700 : e > -5700 ? 164 : -200) * h, 20);
      pw_[i] -= mul(ph_[i], sink * h, 14) + mul(pw_[i], 358 * h, 20);
      fw_[i] -= mul(fl_[i], SPRING * h, 20) + mul(fw_[i], STIFF * h, 20);
      if (!r && kick) tw_[i] += mul(mul((int64_t)KICK * kick, c[8], 20), room, 12), pw_[i] += mul(kick * other * NOD, room, 12), fw_[i] += kick * other * WHIP;
      th_[i] += mul(tw_[i], h, 8), ph_[i] += mul(pw_[i], h, 8), fl_[i] += mul(fw_[i], h, 8);
    }
  }
  for (int32_t z = 0; z < 4; z++) age_[z] = least(9999, age_[z] + t);
}

static void edge(int32_t px, int32_t py, int32_t qx, int32_t qy, int32_t a, int32_t ax, int32_t ay) {  // from p to q. What lies to the right of it has so much more to look through, and that changes by so much from an LED to the next
  if (py == qy) return;
  if (py > qy) {
    int32_t z = px;
    px = qx, qx = z, z = py, py = qy, qy = z, a = -a, ax = -ax, ay = -ay;
  }
  if (qy <= 0 || py >= 256 * H || (px >= 256 * W && qx >= 256 * W) || sides_ >= EDGES) return;
  const int64_t steep = (int64_t)(qx - px) * 65536 / (qy - py);
  const int32_t go = steep < -2097152000 ? -2097152000 : steep > 2097152000 ? 2097152000 : (int32_t)steep;
  int32_t top = most(py, 0), end = least(qy, 256 * H);  // what is off the panel on the right changes nothing
  if (px > 256 * W) top = most(top, py + over((int64_t)(px - 256 * W) * (qy - py), px - qx) - 2);
  else if (qx > 256 * W) end = least(end, py + over((int64_t)(256 * W - px) * (qy - py), qx - px) + 2);
  if (top >= end) return;
  const int32_t row = top >> 8, i = sides_++;
  side_[i] = {px * 256 + mul(go, top - py, 8), go, 8388608 / most(1, mag(go) >> 8), a + ay * row, (uint16_t)top, (uint16_t)end, (int16_t)ax, (int16_t)ay, head_[row]}, head_[row] = (int16_t)i;
}

static inline int32_t front(int32_t z) { return most(NEAR[0], z + EYE); }  // how far in front of the eye

static int32_t back(int32_t z) {  // how far a sheet is held back whose nearest corner is there. If one came by the eye it would turn over in a single frame
  const int32_t d = NEAR[0] + NEAR[1] - EYE - z;
  return d > 0 ? NEAR[0] + NEAR[1] * NEAR[1] / (NEAR[1] + d) - z - EYE : 0;
}

static int32_t cast(int32_t* p, int32_t x, int32_t y, int32_t z) {  // where the eye sees a point, 256 to an LED
  const int32_t f = EYE * 16384 / front(z);
  p[0] = 8192 + mul(x, f, 14), p[1] = 16384 + mul(y, f, 14);
  return f;
}

static int32_t slant(int32_t nx, int32_t ny, int32_t nz, int32_t x, int32_t y, int32_t z) {  // how squarely a strip is seen, 4096 from straight in front and 0 edge on
  x >>= 2, y >>= 2, z = front(z) >> 2;
  const int32_t far = root((x >> 2) * (x >> 2) + (y >> 2) * (y >> 2) + (z >> 2) * (z >> 2));
  return least(4096, mag((int32_t)(((int64_t)nx * x + (int64_t)ny * y + (int64_t)nz * z) >> 14)) * 1024 / most(far, 1));
}

static bool turned(int32_t ax, int32_t ay, int32_t bx, int32_t by, int32_t cx, int32_t cy) {  // which way round three corners go
  return (int64_t)(bx - ax) * (cy - ay) < (int64_t)(by - ay) * (cx - ax);
}

static bool twisted(int32_t ax, int32_t ay, int32_t bx, int32_t by, int32_t cx, int32_t cy, int32_t dx, int32_t dy) {  // two of its sides cross
  return turned(ax, ay, bx, by, cx, cy) != turned(ax, ay, cx, cy, dx, dy) && turned(ax, ay, bx, by, dx, dy) != turned(bx, by, cx, cy, dx, dy);
}

static void four(int32_t* q, int32_t a, int32_t ax, int32_t ay) {  // all that lies between four corners. A sheet that is all but edge on can come out with two of its sides crossed, and then the corners go in another order
  const auto swap = [&](int32_t i) { for (int32_t j = i; j < i + 2; j++) { const int32_t z = q[j]; q[j] = q[j + 2], q[j + 2] = z; } };
  const auto crossed = [&] { return twisted(q[0], q[1], q[2], q[3], q[4], q[5], q[6], q[7]); };
  if (crossed()) { swap(4); if (crossed()) swap(2); }
  const int32_t out = (int64_t)(q[4] - q[0]) * (q[3] - q[7]) - (int64_t)(q[5] - q[1]) * (q[2] - q[6]) < 0 ? -1 : 1;
  for (int32_t i = 0; i < 8; i += 2) edge(q[i], q[i + 1], q[(i + 2) & 7], q[(i + 3) & 7], out * a, out * ax, out * ay);
}

static void build() {
  const int32_t A = step_, B = roll_, G = first_, sway = 4096 - mul(B, 3000, 12);
  sides_ = 0;
  for (int32_t y = 0; y < H; y++) head_[y] = -1;
  const int32_t lean = ROW[0] + ((ROW[1] * go(66, 0)) >> 14), nod = (ROW[2] * go(93, 1)) >> 14, turn = (th_[2] >> 8) - (th_[2] >> 11) + ROW[3];
  int32_t L[2 * SIDES + 2], R[2 * SIDES + 2], P[8], v[SIDES + 1], w[SIDES + 1], cq[SIDES], sq[SIDES], bx[SIDES + 1], by[SIDES + 1], bz[SIDES + 1], fat[SIDES + 1];
  for (int32_t i = 0; i < N; i++) {
    const int32_t* const c = SHEET[i];
    const int32_t* const q = RING[i];
    const int32_t k = i - 2, M = c[10];
    int32_t x = toward((c[0] - 32) * 256, q[0] * 256, B), y = toward((c[1] - 64) * 256, q[1] * 256, B), z = toward(c[2] * 256, q[2] * 256, B), a = toward(c[3] * 256, TUBE, G), b = toward(c[4] * 256, q[3] * 256, B);
    int32_t f = toward(c[6], q[4], B), n = toward(0, q[5], B), r = c[7] + (th_[i] >> 8), bend = toward(c[9], 256, B);
    f += (LEAN * go((uint32_t)((c[8] * 160) >> 8), N + i)) >> 14, n += mul((PITCH * go((uint32_t)((c[8] * 133) >> 8), 2 * N + i)) >> 14, sway, 12) + mul(ph_[i] >> 8, sway, 12);
    x += (DRIFT[0] * go(87, i)) >> 14, y += (DRIFT[1] * go(73, N + i)) >> 14;
    if (A) {  // in step they hang one below the other
      const int32_t cf = swing(lean + 16384), sf = swing(lean);
      f = toward(f, lean, A), n = toward(n, nod, A), r = toward(r, turn + k * ROW[4], A), bend = toward(bend, 256, A), a = toward(a, LENGTH, A), b = toward(b, WIDTH, A);
      x = toward(x, mul(-sf, k * STEP, 14), A), y = toward(y, mul(cf, k * STEP, 14), A), z = toward(z, k * NEARER + FAR, A);
    }
    a = toward(mul(a, 4096 + ((big_ - 4096) >> 3), 12), THREAD, mul(thin_, 4096 - A, 12)), b = toward(mul(b, 4096 + mul(big_ - 4096, 3, 2), 12), THREAD, mul(thin_, A, 12));
    const int32_t gas = (c[5] * (toward(toward(gas_, gas_ + ((gas_ * CLOSE) >> 12), B), gas_ + ((gas_ * THICK) >> 12), A) + mul(more_, 4096 - 3 * mul(A, 4096 - A, 12), 12))) >> 4;
    const int32_t cf = swing(f + 16384), sf = swing(f), cn = swing(n + 16384), sn = swing(n), cr = swing(r + 16384), sr = swing(r);
    const int32_t wx = -((sn * cf) >> 14), wy = -((sn * sf) >> 14);  // the sheet's own three ways: along it, across it and out of it
    const int32_t vx = (-sf * cr + wx * sr) >> 14, vy = (cf * cr + wy * sr) >> 14, vz = (cn * sr) >> 14, nx = (sf * sr + wx * cr) >> 14, ny = (-cf * sr + wy * cr) >> 14, nz = (cn * cr) >> 14;
    const int32_t ex = mul(a, (cf * cn) >> 14, 14), ey = mul(a, (sf * cn) >> 14, 14), ez = mul(a, sn, 14);
    const int32_t spin = tw_[i] >> 8, round = mul(curl_, bend, 8), cur = round - mul(round, mul(least(4096, over((int64_t)spin * spin, FLAT)), 4096 - B, 12), 14) + mul(fl_[i] >> 8, 4096 - B, 12), one = 32 * b / M;  // how far round it is bent. It flattens as it goes faster
    int32_t all = 0;
    v[0] = w[0] = 0;
    for (int32_t j = 0; j < M; j++) {
      const int32_t t = cur * (2 * j + 1 - M) / (2 * M);
      cq[j] = swing(t + 16384), sq[j] = swing(t), v[j + 1] = v[j] + mul(one, cq[j], 14), w[j + 1] = w[j] + mul(one, sq[j], 14), all += w[j + 1];
    }
    const int32_t mid = v[M] >> 1, low = all / (M + 1);
    int32_t near = 1 << 24;
    for (int32_t j = 0; j <= M; j++) {
      const int32_t p = v[j] - mid, o = w[j] - low;
      bx[j] = x + mul(vx, p, 18) + mul(nx, o, 18), by[j] = y + mul(vy, p, 18) + mul(ny, o, 18), bz[j] = z + mul(vz, p, 18) + mul(nz, o, 18), near = least(near, bz[j]);
    }
    near = back(near - mag(ez));
    for (int32_t j = 0; j <= M; j++) {
      const int32_t l = 2 * j;
      bz[j] += near;
      const int32_t f0 = cast(L + l, bx[j] - ex, by[j] - ey, bz[j] - ez), f1 = cast(R + l, bx[j] + ex, by[j] + ey, bz[j] + ez);
      const int32_t t = cur * (2 * j - M) / (2 * M), ct = swing(t + 16384), st = swing(t), mx = (nx * ct - vx * st) >> 14, my = (ny * ct - vy * st) >> 14;  // a sheet has its thickness, and where it is seen along that it is no thinner than an LED
      const int32_t e = clip(mul(R[l] - L[l], mx, 12) + mul(R[l + 1] - L[l + 1], my, 12), -256, 256) >> 1, gx = (mx * e) >> 14, gy = (my * e) >> 14;
      L[l] -= mul(gx, f0, 14), L[l + 1] -= mul(gy, f0, 14), R[l] += mul(gx, f1, 14), R[l + 1] += mul(gy, f1, 14);
      fat[j] = (mag(gx) + mag(gy)) * 3584 / most(a, 1);
    }
    const int32_t flat = clip(most(5461 * M / most(mag(cur), 1), 4096 / most(one, 1)), 1, M);  // as many strips as lie nearly flat together, or as fit in an LED
    int32_t pa = 0, px = 0, py = 0, run = 0, lost = 0, seen = 0;
    for (int32_t j = 0; j <= M; j++) {
      bool thin = false;
      if (j < M) {
        const int32_t mx = (nx * cq[j] - vx * sq[j]) >> 14, my = (ny * cq[j] - vy * sq[j]) >> 14, mz = (nz * cq[j] - vz * sq[j]) >> 14;
        const int32_t X = (bx[j] + bx[j + 1]) >> 1, Y = (by[j] + by[j + 1]) >> 1, Z = (bz[j] + bz[j + 1]) >> 1;
        const int32_t add = (fat[j] + fat[j + 1]) >> 1, c0 = least(4096, slant(mx, my, mz, X - ex, Y - ey, Z - ez) + add), c1 = least(4096, slant(mx, my, mz, X + ex, Y + ey, Z + ez) + add), cm = (c0 + c1) >> 1;
        const int32_t t0 = least(MOST, gas * 4096 / most(c0, THIN)), t1 = least(MOST, gas * 4096 / most(c1, THIN));
        const int32_t* const l = L + 2 * j;
        const int32_t* const e = R + 2 * j;
        const int32_t x0 = (l[0] + l[2]) >> 1, y0 = (l[1] + l[3]) >> 1, x1 = (e[0] + e[2]) >> 1, y1 = (e[1] + e[3]) >> 1, dx = x1 - x0, dy = y1 - y0;
        const int32_t len = mul(dx, dx, 8) + mul(dy, dy, 8) + 16384;
        if (twisted(l[0], l[1], l[2], l[3], e[2], e[3], e[0], e[1])) {  // it shares no side with the next
          if (j) edge(l[0], l[1], e[0], e[1], pa, px, py);
          pa = px = py = 0;
          const auto wide = [&](const int32_t* c) {
            const int64_t z = (int64_t)dx * (c[3] - c[1]) - (int64_t)dy * (c[2] - c[0]);
            return (z < 0 ? -z : z) >= (int64_t)256 * most(mag(dx), mag(dy));
          };
          if (!wide(l) && !wide(e)) thin = true, run++, lost += mul(gas, one, 12);  // it is seen narrower than an LED, and all it holds goes into the line below
          else {
            const int32_t ax = over((int64_t)(t1 - t0) * dx, len), ay = over((int64_t)(t1 - t0) * dy, len);
            for (int32_t u = 0; u < 4; u++) P[u] = l[u], P[4 + u] = e[u ^ 2];
            four(P, ((t0 + t1) >> 1) - mul(ax, ((x0 + x1) >> 1) - 128, 8) - mul(ay, ((y0 + y1) >> 1) - 128, 8), ax, ay);
          }
        } else {
          const int32_t side = (int64_t)(e[2] - l[0]) * (l[3] - e[1]) - (int64_t)(e[3] - l[1]) * (l[2] - e[0]) < 0 ? -1 : 1;
          int32_t ax = side * over((int64_t)(t1 - t0) * dx, len), ay = side * over((int64_t)(t1 - t0) * dy, len), am = side * ((t0 + t1) >> 1) - mul(ax, ((x0 + x1) >> 1) - 128, 8) - mul(ay, ((y0 + y1) >> 1) - 128, 8);
          const auto off = [&](const int32_t* c) { return mag(am - pa + mul(ax - px, clip(c[0], 0, 256 * W) - 128, 8) + mul(ay - py, clip(c[1], 0, 256 * H) - 128, 8)); };
          if (j && off(l) < LIKE && off(e) < LIKE) am = pa, ax = px, ay = py;  // no one sees where the one strip ends and the next begins
          else edge(l[0], l[1], e[0], e[1], pa - am, px - ax, py - ay);
          edge(l[0], l[1], l[2], l[3], am, ax, ay);
          edge(e[2], e[3], e[0], e[1], am, ax, ay);
          pa = am, px = ax, py = ay;
        }
        if (cm < THIN && !thin) thin = true, run++, lost += mul(mul(gas, one, 12), (THIN - cm) * 4096 / THIN, 12), seen += mul(one, cm, 12);
      } else edge(L[2 * M], L[2 * M + 1], R[2 * M], R[2 * M + 1], pa, px, py);
      if (run && (!thin || run >= flat)) {  // strips next to each other that are seen edge on. What they hold goes into one line
        const int32_t e = thin ? j + 1 : j, s = e - run, m = e - 1 - (run >> 1);
        const int32_t mx = (nx * cq[m] - vx * sq[m]) >> 14, my = (ny * cq[m] - vy * sq[m]) >> 14, mz = (nz * cq[m] - vz * sq[m]) >> 14;
        const int32_t o = (int64_t)(bx[e] - bx[s]) * mx + (int64_t)(by[e] - by[s]) * my < 0 ? -DEEP : DEEP, hx = mul(mx, o, 14), hy = mul(my, o, 14), hz = mul(mz, o, 14);
        cast(P, bx[s] - hx - ex, by[s] - hy - ey, bz[s] - hz - ez), cast(P + 2, bx[e] + hx - ex, by[e] + hy - ey, bz[e] + hz - ez);
        cast(P + 4, bx[e] + hx + ex, by[e] + hy + ey, bz[e] + hz + ez), cast(P + 6, bx[s] - hx + ex, by[s] - hy + ey, bz[s] - hz + ez);
        four(P, least(MOST, over((int64_t)lost * 4096, seen + 4096)), 0, 0);
        run = lost = seen = 0;
      }
    }
  }
}

struct Turn { uint32_t a, b; };  // what is added at an LED: how much there is to look through, and how that changes. They go round past 32 bits and come back

void draw() {
  build();
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  int32_t live = -1;  // the sides this row crosses, one after the other
  for (int32_t y = 0; y < H; y++) {
    for (int32_t i = head_[y]; i >= 0;) {
      const int32_t n = side_[i].next;
      side_[i].next = (int16_t)live, live = i, i = n;
    }
    Turn turn[W + 2] = {};
    const int32_t foot = 256 * (y + 1);
    for (int32_t i = live, was = -1; i >= 0;) {
      Side& s = side_[i];
      const int32_t n = s.next, end = least(s.end, foot), d = end - s.top, x = s.x, to = x + (d == 256 ? s.go : mul(s.go, d, 8));
      const uint32_t g = (uint32_t)s.a, k = (uint32_t)(int32_t)s.ax;
      const auto put = [&](int32_t q, int32_t e) { turn[q].a += g * (uint32_t)e, turn[q].b += k * (uint32_t)e; };
      const int32_t l = least(x, to) >> 8, r = most(x, to) >> 8, x0 = l >> 8, x1 = r >> 8;
      if (x1 < 0) put(0, 16 * d);  // how much of each LED lies to the right of it, 4096 to all
      else if (x0 == x1) {
        if (x0 < W) {
          const int32_t e = ((256 - (((l + r) >> 1) & 255)) * d) >> 4;
          put(x0, e), put(x0 + 1, 16 * d - e);
        }
      } else if (x0 < W) {
        const int32_t w = d == 256 ? s.w : 8388608 / (r - l);
        int32_t u = 0, e = 0;
        if (x0 >= 0) {
          const int32_t m = 256 * (x0 + 1) - l;
          e = (mul((int64_t)m * m, w, 20) * d) >> 8, put(x0, e), u = x0 + 1;
        }
        if (u < x1 && u < W) {
          const int32_t m = (mul(512 * u + 256 - 2 * l, w, 12) * d) >> 8, step = ((w >> 3) * d) >> 8;
          const uint32_t ga = g * (uint32_t)step, ka = k * (uint32_t)step;
          for (put(u, m - e), e = m, u++; u < x1 && u < W; u++) turn[u].a += ga, turn[u].b += ka, e += step;
        }
        if (x1 < W) {
          const int32_t z = r - 256 * x1, m = ((4096 - mul((int64_t)z * z, w, 20)) * d) >> 8;
          put(x1, m - e), put(x1 + 1, 16 * d - m);
        }
      }
      if (s.end <= foot) {
        if (was < 0) live = n;
        else side_[was].next = (int16_t)n;
      } else s.x = to, s.top = (uint16_t)end, s.a += s.ay, was = i;
      i = n;
    }
    uint32_t a = 0, b = 0;
    const int16_t* const shade = shade_ + 2 * y;
    for (int32_t x = 0; x < W; x++) {
      a += turn[x].a, b += turn[x].b;
      const uint32_t o = tone_[glow_ + ((shade[x] * left_[least(2047, most(0, (int32_t)(a + b * (uint32_t)x)) >> 16)]) >> 12)];
      PFCanvas::setPixel(x, y, (uint8_t)o, (uint8_t)(o >> 8), (uint8_t)(o >> 16));
    }
  }
  PFCanvas::present();
}
}  // namespace OpticallyThin
