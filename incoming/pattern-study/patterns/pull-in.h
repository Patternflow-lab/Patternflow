// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Pull-In
// Author:  patternflow-lab
// Lineage: original, pattern round 817, sheet 819. Two charged sides that hold
//          apart until they cannot. From memory
// Twin:    incoming/pattern-study/patterns/pull-in.js (the JavaScript is the source of truth)
//
// The device's copy of Pull-In, in the form Pattern Lab's C++ export writes: one
// namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it into
// Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Two sides of 128 rows, moved 256 times a second, so four or five times
// a frame, with one division to a row. Then one look for every LED, and a tooth
// that does not reach an LED costs it a subtraction. Everything is static, 9.8 KB.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace PullIn {
const char* NAME = "Pull-In";
const char* const KNOB_LABELS[4] = {"Near", "Loose", "Folds", "Charge"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = FRAME_W, H = FRAME_H, ALL = 65536;  // lengths go 1024 to an LED, so this is the width of the panel
constexpr float LOW_[4] = {0.0f, 0.0f, 0.0f, -1.0f}, SPAN[4] = {131072.0f, 32768.0f, 131072.0f, 65536.0f};  // where the four knobs start, and what takes each from there to 131072
constexpr int32_t GLIDE = 41;  // the picture goes from one step of a knob to the next. It sets off in the frame the knob moves and nine tenths of the way take a tenth of a second, 1024 to a second
constexpr int32_t NEAR[3] = {17920, 32256, 51200};  // where each side hangs with K1 down, in the middle and up
constexpr int32_t FULL[3] = {116000, 76000, 64000};  // and how much charge it takes then, 65536 to one
constexpr int32_t WIND[2] = {13312, 6144};  // how far the seam winds
constexpr int32_t BOW = 6144;  // and how far the two lean toward one another, in turns along it
constexpr int32_t EVEN[3] = {4096, 4096, 2700};  // how much of that is left with K1 down, in the middle and up, 4096 to all. Far inside each other they stand straighter, or they would run into the far edge
constexpr int32_t BENT[3] = {0, 4096, 6144};  // how much of that there is with K2 down, in the middle and up, 4096 to all
constexpr int32_t PHASE[3][2] = {{313, 2399}, {866, -3860}, {595, -3234}};  // of each of these three bends: how much of a turn to a row and to a second, 65536 to a turn
constexpr int32_t FOLD[2][3] = {{24576, 2490, 2900}, {6144, 4170, -2300}};  // the folds K3 puts in it: how far they go, and the same two
constexpr int32_t WIDE = 1800;  // and how close together they are with K3 down, 4096 to what they are with it up
constexpr int32_t SLID[4] = {-80, -48, 56, 80};  // how many rows the whole seam slides along while a knob is turned over its range, and all that goes on in it with it
constexpr int32_t RUSH = 2560;  // and no more than this, 131072 to a row, 1024 to a second. So four hands at once do not make it race
constexpr int32_t LATE = 9000;  // how much later the right side takes them, so that the gap is not the same all along
constexpr int32_t START = 290;  // how full they are when it is switched on, 320 to all, and one less for every row from where they will touch first
constexpr int32_t SPRING = 14;  // what brings a row back to where it hangs
constexpr int32_t TIE[2] = {8000, 1300};  // how hard the rows of a side hold on to one another with K2 down and from its middle up
constexpr int32_t STIFF[2] = {102, 45};  // the left is stiffer, 64 to that
constexpr int32_t DRAG = 333;  // what slows them
constexpr int32_t SQUEEZE = 12000;  // and how much more when they close on one another, as the air between two plates does
constexpr int32_t TOP = 150000;  // nothing goes faster than this, 256 times 1024 to an LED in a step
constexpr int32_t PULL[2] = {3000, 10900};  // how hard each side is drawn by one of charge where the two touch
constexpr int32_t REACH = 64;  // how far apart that is down to a quarter, sixteen to an LED
constexpr int32_t FEED[3] = {34, 36, 80};  // how fast they fill where nothing burns, with K1 down, in the middle and up, 16384 to all of it in a step
constexpr int32_t EBB[3] = {800, 2100, 80};  // and how unevenly along the seam: how much of a turn to a row and to a second, and how much, 128 to all
constexpr int32_t DRAIN[3] = {130, 150, 340};  // how fast a fire uses it up
constexpr int32_t STRIKE = 62000;  // the charge at which a row burns by itself
constexpr int32_t OWN = 11;  // how much less it takes when it burns already
constexpr int32_t NEXT = 6;  // and when its neighbour does
constexpr int32_t WARM = 400;  // if that one burns at least this much, 4096 to all
constexpr int32_t TOUCH = 1000;  // what a row burns at in the step the two touch
constexpr int32_t ROOM = 24;  // if nothing burns within so many rows. So where a long stretch closes at once it still starts in one place and runs
constexpr int32_t CATCH = 6;  // how fast a fire comes, 256 to all at once
constexpr int32_t COOL = 5;  // and how fast it goes
constexpr int32_t SPARK[2][3] = {{64, 48, 10}, {96, 64, 12}};  // where the two stand deep in each other one row goes by itself every so many steps, and up to so many more
constexpr int32_t HIT = 140;  // how many steps a strike lasts. It goes out from where it starts, up and down
constexpr int32_t EACH = 4;  // a row every so many
constexpr int32_t RING = 6;  // and it takes so many rows to either side with it
constexpr int32_t HITS[2] = {500, 1250};  // how hard it drives each side
constexpr int32_t STRAY[3] = {0, 1700, 7500};  // how far the teeth stand out of line with K2 down, in the middle and up
constexpr int32_t STIR = 6554;  // how fast they change places, 65536 to a turn a second
constexpr int32_t BACK[5] = {8, 20, 36, 170, 930};  // how far behind the tip the light has gone down to a third with K4 down, a quarter of the way up and so on, four to an LED
constexpr int32_t SIT[2][5] = {{0, 2600, 2900, 1700, 1100}, {9000, 4200, 1900, 1500, 1100}};  // how bright that light is at the tip, and how bright the short glow on top of it, 1024 to one of the steps in INK
constexpr int32_t BASE[5] = {0, 30, 70, 700, 2000};  // what is there without any charge
constexpr int32_t BURN[5] = {1800, 6000, 11000, 10000, 8500};  // what a fire puts on top of it where the two stand between each other
constexpr int32_t INTO[4] = {6, 500, 130, 85};  // a fire starts at the tip of a tooth and goes in along it, and when it goes out it goes out all along it: how far in at full, 4096 to one, how much of that an LED takes, and how much it gets in a step with K3 down and up
constexpr int32_t CLOSE[2] = {128, 2200};  // when the two come near each other their tips light up before anything burns: how near that is down to half, 16 to an LED, and how much. Once they are past each other it goes down an eighth as fast, so it is still there when the fire comes
constexpr int32_t SHADE[2] = {0, 2600};  // how much of its light each side loses between the other, 4096 to all, once it is thirty-two LEDs in. The green loses more, or the two would mix to grey
constexpr int32_t LEAST[5] = {400, 800, 1000, 2300, 3300};  // what a tip shows when its charge is all gone, 4096 to what it shows when it is full
constexpr int32_t EVERY = 40503;  // from one row to the next, 65536 to a turn: with this no two rows near one another stand out alike, and they are spread evenly
constexpr int32_t INK[2][5][3] = {{{0, 0, 0}, {46, 6, 70}, {136, 40, 214}, {208, 136, 255}, {250, 240, 255}}, {{0, 0, 0}, {24, 42, 0}, {112, 154, 0}, {208, 236, 70}, {252, 255, 226}}};  // violet and green, from dark to what burns

float nearK = 0.0f, looseK = 2.0f, foldsK = 0.0f, chargeK = 0.06f;  // where the Lab opens them

static int32_t a_[2][H], v_[2][H], rest_[2][H];  // the two sides: where each row of them ends, how fast it goes, 256 to that and 256 to a second, and where it would hang
static int32_t q_[H], f_[H], in_[H], gap_[H], feed_[H], b_[H], sit_[261];  // of each row the charge, 65536 to one, how hard it burns, 4096 to all, and how far in from the tip, how far apart the two are, and how fast it fills
static int32_t k_[4], ph_[6];
static int32_t on_, part_, left_, own_, slid_, tie_, drain_, full_, hit_, at_, wait_, was_;
static uint32_t ink_[2][256], seed_;

static inline int32_t least(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t most(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t mag(int32_t v) { return v < 0 ? -v : v; }
static int32_t deal(int32_t n) {  // chance, from 0 to n - 1
  uint32_t h = (seed_ ^ 5) * 2654435761u;
  h ^= h >> 15, h *= 1274126177u, h ^= h >> 13, seed_ = h;
  return (int32_t)((((h >> 8) & 65535) * (uint32_t)n) >> 16);
}
static int32_t sine(int32_t t) {  // 65536 to a turn, 16384 to one
  int32_t x = t & 16383;
  if (t & 16384) x = 16384 - x;
  const int32_t q = (x * x) >> 14, r = (x * (25733 - ((q * (10538 - ((q * 1189) >> 14))) >> 14))) >> 14;
  return t & 32768 ? -r : r;
}
static int32_t way(const int32_t (&v)[3], int32_t k) {  // what a knob says, between what it says down, in the middle and up
  return k < 65536 ? v[0] + (((v[1] - v[0]) * (k >> 4)) >> 12) : v[1] + (((v[2] - v[1]) * ((k - 65536) >> 4)) >> 12);
}
static int32_t early(int32_t k) {  // the first clicks up from the bottom count for more
  const int32_t g = k >> 5;
  return (g * (8192 - g)) >> 7;
}
static int32_t soon(int32_t k) {  // the first clicks away from the middle count for more
  const int32_t g = (k - 65536) >> 4;
  return 65536 + ((g * (12288 - mag(g))) >> 9);
}
static int32_t five(const int32_t (&v)[5], int32_t k) {  // the same with five places
  const int32_t i = least(3, k >> 15);
  return v[i] + (((v[i + 1] - v[i]) * ((k - i * 32768) >> 3)) >> 12);
}
static uint32_t tone(int32_t z, int32_t i) {
  const int32_t f = i * 4, j = least(3, f / 255), g = f - j * 255;
  uint32_t all = 0;
  for (int32_t c = 0; c < 3; c++) all |= (uint32_t)(INK[z][j][c] + (INK[z][j + 1][c] - INK[z][j][c]) * g / 255) << (8 * c);
  return all;
}

static void slide(int32_t by) {  // the seam goes along, and every row hands what it is doing to the next on its own side. The folds go half as far
  for (int32_t i = 0; i < 3; i++) ph_[i] = (ph_[i] + ((PHASE[i][0] * by) >> 7)) & 0x3ffffff;
  ph_[3] = (ph_[3] + ((EBB[0] * by) >> 7)) & 0x3ffffff;
  for (int32_t i = 0; i < 2; i++) ph_[4 + i] = (ph_[4 + i] + ((FOLD[i][1] * by) >> 8)) & 0x3ffffff;
  slid_ += by;
  const int32_t n = (slid_ >> 18) * 2;
  if (!n) return;
  slid_ -= n * 131072, at_ -= n;
  for (int32_t z = 0; z < 2; z++) for (int32_t y = 0; y < H; y++) a_[z][y] -= rest_[z][y];
  int32_t* const all[8] = {a_[0], a_[1], v_[0], v_[1], q_, f_, in_, gap_};
  for (int32_t* const r : all) {
    memcpy(b_, r, sizeof(b_));
    for (int32_t y = 0; y < H; y++) r[y] = b_[H - 1 - mag(H - 1 - mag(y + n))];
  }
  for (int32_t z = 0; z < 2; z++) for (int32_t y = 0; y < H; y++) a_[z][y] += rest_[z][y];
}

static void hang(bool first) {  // where the two would hang if nothing pulled. When that moves it takes them along, so a knob has moved every row in the frame it is turned
  const int32_t bent = way(BENT, soon(k_[1])), even = most(0, 4096 - bent), near = way(NEAR, k_[0]) + ((even * 3) >> 1), fold = early(k_[2]) >> 5, tight = WIDE + (((4096 - WIDE) * (k_[2] >> 5)) >> 12), feed = way(FEED, k_[0]), leans = (bent * way(EVEN, k_[0])) >> 12;
  drain_ = way(DRAIN, k_[0]);
  for (int32_t y = 0; y < H; y++) {
    int32_t s[3];
    for (int32_t i = 0; i < 3; i++) s[i] = sine((ph_[i] >> 10) + PHASE[i][0] * y);
    const int32_t wind = (WIND[0] * s[0] + WIND[1] * s[1]) >> 14, bow = (BOW * s[2]) >> 14;
    feed_[y] = feed + ((feed * EBB[2] * sine((ph_[3] >> 10) + EBB[0] * y)) >> 21);
    for (int32_t z = 0; z < 2; z++) {
      int32_t crease = 0;
      for (int32_t i = 0; i < 2; i++) crease += (FOLD[i][0] * sine((ph_[4 + i] >> 10) + ((FOLD[i][1] * (y - 64) * tight) >> 12) - z * LATE)) >> 14;
      if (z) crease = -crease;
      const int32_t lean = bow + (z ? -wind : wind), to = near + ((lean * leans) >> 12) + ((crease * fold) >> 12);
      a_[z][y] = clip(first ? to : a_[z][y] + to - rest_[z][y], 0, ALL);
      rest_[z][y] = to;
    }
  }
  tie_ = TIE[1] + (((TIE[0] - TIE[1]) * even) >> 12);
  full_ = way(FULL, k_[0]) + even * 4;
}

static bool alone(int32_t y) {  // nothing burns near here
  for (int32_t i = most(0, y - ROOM); i <= least(H - 1, y + ROOM); i++) if (f_[i]) return false;
  return true;
}

static void step() {  // 256 to a second
  const int32_t gone = hit_ ? (HIT - hit_) / EACH : -H;  // how far a strike has got
  for (int32_t y = 0; y < H; y++) {
    const int32_t g = ALL - a_[0][y] - a_[1][y];
    if (g <= 0 && gap_[y] > 0 && q_[y] > 20000 && alone(y)) f_[y] = TOUCH;
    gap_[y] = g;
  }
  for (int32_t z = 0; z < 2; z++) {
    int32_t* const at = a_[z];
    const int32_t *const rest = rest_[z], tie = (tie_ * STIFF[z]) >> 6;
    int32_t up = at[0] - rest[0];
    for (int32_t y = 0; y < H; y++) {
      const int32_t off = at[y] - rest[y], down = y < H - 1 ? at[y + 1] - rest[y + 1] : off, c = q_[y] >> 4, far = 4096 * REACH / (REACH + (most(0, gap_[y]) >> 6)), v = v_[z][y];
      const int32_t slow = DRAG + (v > 0 ? (SQUEEZE * far) >> 12 : 0);
      const int32_t hurt = RING - mag(mag(y - at_) - gone);
      int32_t go = ((((((c * c) >> 12) * ((far * far) >> 12)) >> 12) * PULL[z]) >> 12) + ((-off * SPRING) >> 8) + ((((up + down - 2 * off) >> 3) * tie) >> 5) - (((v >> 4) * slow) >> 12);
      if (hurt > 0) go += hurt * HITS[z];
      v_[z][y] = clip(v + go, -TOP, TOP);
      up = off;
      const int32_t to = at[y] + (v_[z][y] >> 8);
      at[y] = clip(to, 0, ALL);
      if (at[y] != to) v_[z][y] = 0;
    }
  }
  if (!--wait_) {
    const int32_t y = deal(H);
    wait_ = way(SPARK[0], k_[0]) + deal(way(SPARK[1], k_[0]));
    if (gap_[y] < -8192 && q_[y] > (full_ >> 2) * 3) f_[y] = most(f_[y], 600);
  }
  const int32_t runs = INTO[2] + (((INTO[3] - INTO[2]) * (k_[2] >> 5)) >> 12);
  int32_t above = 0;
  for (int32_t y = 0; y < H; y++) {
    const int32_t had = f_[y], heat = most(above, y < H - 1 ? f_[y + 1] : 0), to = gap_[y] < 0 && (had || heat > WARM) && q_[y] + most(had * OWN, heat > WARM ? heat * NEXT : 0) > STRIKE ? 4096 : 0, hurt = RING - mag(mag(y - at_) - gone);
    above = had;
    f_[y] = had + (((to - had) * (to ? CATCH : COOL)) >> 8);
    in_[y] = f_[y] < 64 ? 0 : most(in_[y], least(in_[y] + runs, ((f_[y] * f_[y]) >> 12) * INTO[0]));
    if (hurt > 0) {
      q_[y] += most(0, ((100000 - q_[y]) * hurt) >> 6);
      if (gap_[y] < 0) f_[y] = most(f_[y], hurt * 150);
    }
    q_[y] += ((had > WARM ? 0 : (full_ - q_[y]) * feed_[y]) - ((q_[y] * (f_[y] >> 2)) >> 10) * drain_) >> 14;
  }
  if (hit_) hit_--;
}

static void turn(int32_t t) {
  for (int32_t i = 0; i < 3; i++) ph_[i] = (ph_[i] + PHASE[i][1] * t) & 0x3ffffff;
  ph_[3] = (ph_[3] + EBB[1] * t) & 0x3ffffff;
  for (int32_t i = 0; i < 2; i++) ph_[4 + i] = (ph_[4 + i] + FOLD[i][2] * t) & 0x3ffffff;
  own_ = (own_ + STIR * t) & 0x3ffffff;
}

void setup() {
  seed_ = esp_random();
  on_ = part_ = left_ = slid_ = tie_ = drain_ = full_ = hit_ = 0, wait_ = 200, was_ = -1;
  memset(k_, 0, sizeof(k_)), memset(v_, 0, sizeof(v_)), memset(f_, 0, sizeof(f_)), memset(in_, 0, sizeof(in_));
  for (int32_t i = 0; i < 6; i++) ph_[i] = deal(65536) << 10;
  own_ = deal(65536) << 10;
  for (int32_t y = 0; y < H; y++) gap_[y] = ALL;
  at_ = 52 + deal(24), ph_[2] = ((16384 - PHASE[2][0] * at_) & 65535) << 10;  // they lean nearest to one another there
  for (int32_t z = 0; z < 2; z++) for (int32_t i = 0; i < 256; i++) ink_[z][i] = tone(z, i);
}

void update(float dt, const InputFrame& input) {
  float* const knob[4] = {&nearK, &looseK, &foldsK, &chargeK};
  part_ += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000) * 16;
  const int32_t t = part_ / 15625;  // 1024 to a second
  part_ -= t * 15625;
  int32_t by = 0;
  for (int32_t i = 0; i < 4; i++) {
    PFParams::apply(input, i, knob[i], LOW_[i], LOW_[i] + 131072.0f / SPAN[i], 131072.0f / SPAN[i] / 48.0f);
    const int32_t to = clip(PFMath::ifloor((*knob[i] - LOW_[i]) * SPAN[i] + 0.5f), 0, 131072), d = to - k_[i];
    if (!d) continue;
    const int32_t went = !on_ || mag(d) < 128 ? d : d * t / (t + GLIDE);
    k_[i] += went, by += went * SLID[i];
  }
  if (!on_) {
    hang(true);
    for (int32_t y = 0; y < H; y++) q_[y] = (full_ >> 6) * (START - mag(y - at_)) / 5;
  }
  if (on_ && by) slide(clip(by, -RUSH * t, RUSH * t));
  on_ = 1;
  if (input.btnPressed[3]) hit_ = HIT, at_ = 56 + deal(17);
  turn(t), hang(false);
  left_ += t;
  while (left_ >= 4) left_ -= 4, step();
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  const int32_t k4 = k_[3];
  if (k4 != was_) {
    was_ = k4;
    const int32_t back = five(BACK, k4);
    for (int32_t i = 0, e = five(SIT[0], k4) * 256, p = five(SIT[1], k4) * 256; i < 261; i++) sit_[i] = (e + p) >> 8, e -= e / back, p -= p / 10;
  }
  const int32_t base = five(BASE, k4), dim = five(LEAST, k4), burns = five(BURN, k4), stray = way(STRAY, soon(k_[1])), part = slid_ >> 6;  // and how far it has slid from one row to the next of the same side
  for (int32_t y = 0; y < H; y++) {  // how long each tooth is. Most keep close to the edge they stand in and a few go far
    const int32_t own = 2 * sine((own_ >> 10) + y * EVERY);
    const int32_t *const a = a_[y & 1], *const r = rest_[y & 1], n = y < H - 2 ? y + 2 : y;
    b_[y] = clip(a[y] + (((a[n] - r[n] - a[y] + r[y]) * part) >> 12) + (((stray >> 2) * ((own * mag(own)) >> 15)) >> 11), 0, ALL);
  }
  for (int32_t y = 0; y < H; y++) {
    const int32_t z = y & 1, longs = b_[y], meets = most(y ? b_[y - 1] : 0, y < H - 1 ? b_[y + 1] : 0), n = y < H - 2 ? y + 2 : y, full = q_[y] + (((q_[n] - q_[y]) * part) >> 12), mine = (f_[y] * f_[y]) >> 12, fire = mine + (((((f_[n] * f_[n]) >> 12) - mine) * part) >> 12), into = in_[y] + (((in_[n] - in_[y]) * part) >> 12);
    const int32_t has = least(4480, full * 17 / (full_ >> 8)), tip = dim + (((4096 - dim) * has) >> 12), glows = (CLOSE[1] * CLOSE[0] / (CLOSE[0] + (gap_[y] > 0 ? gap_[y] >> 6 : -gap_[y] >> 9)) * tip) >> 12, hot = (((least(4096, fire) * ((has * has) >> 12)) >> 12) * burns) >> 12, deep = clip(-gap_[y] >> 3, 0, 4096);
    for (int32_t x = 0; x < W; x++) {
      const int32_t at = z ? W - 1 - x : x, left = longs - at * 1024, c = least(1024, left);
      if (c <= 0) {
        PFCanvas::setPixel(x, y, 0, 0, 0);
        continue;
      }
      const int32_t by = clip(meets - (W - 1 - at) * 1024, 0, 1024), glow = base + ((tip * sit_[least(260, left >> 8)]) >> 12) + most(0, glows - (left >> 2)), dark = (((by * least(4096, left)) >> 12) * deep) >> 12;
      const uint32_t v = ink_[z][least(255, (((glow * (4096 - ((SHADE[z] * dark) >> 10))) >> 12) + ((((clip(into - ((left * INTO[1]) >> 10), 0, 4096) * hot) >> 12) * by) >> 10)) >> 4)];
      PFCanvas::setPixel(x, y, (uint8_t)(((v & 255) * c) >> 10), (uint8_t)((((v >> 8) & 255) * c) >> 10), (uint8_t)((((v >> 16) & 255) * c) >> 10));
    }
  }
  PFCanvas::present();
}
}  // namespace PullIn
