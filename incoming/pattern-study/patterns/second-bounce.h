// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Second Bounce
// Author:  patternflow-lab
// Lineage: original, pattern round 811, sheet 813. A wall cut by great circles,
//          whose pieces hang on springs and throw the colour of their backs on
//          one another. After the painted backs of Luis Tomasello's reliefs,
//          from memory
// Twin:    incoming/pattern-study/patterns/second-bounce.js (the JavaScript is the source of truth)
//
// The device's copy of Second Bounce, in the form Pattern Lab's C++ export writes: one
// namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it into
// Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. All in whole numbers. Once a frame every cut is met with every other line
// of LEDs, one root each, and that gives the pieces. They are what the springs
// move. The height of the wall goes along the rows and down the columns at every
// other LED and back, which is how far the blue gets. Then each LED takes its
// height from its piece with one addition, and the ones a cut or the edge of a
// slat runs through are lit twice. K4 makes that longer, and K3 adds to the cuts.
// Everything is static, 23 KB.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace SecondBounce {
const char* NAME = "Second Bounce";
const char* const KNOB_LABELS[4] = {"Push", "Bend", "Cuts", "Pleat"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = FRAME_W, H = FRAME_H, LW = 32, LH = 64, BY = 6, LN = LW * LH, ROWS = LH + 2 * BY, WIDTH = LW + 2 * BY;
constexpr float LOW_[4] = {-1.0f, 0.0f, -1.0f, 0.06f}, TOP_[4] = {1.0f, 4.0f, 1.0f, 1.0f};  // where the four knobs end
constexpr int32_t GLIDE = 41;  // the picture goes from one step of a knob to the next. It sets off in the frame the knob moves and nine tenths of the way take a tenth of a second, 1024 to a second
constexpr int32_t STEP = 8;  // 1024 to a second
constexpr int32_t M = 6, IDS = 64;  // the cuts, and what can come of them. A piece is known by which cuts it lies inside of
constexpr int32_t AX[M] = {18, 46, 32, 40, 14, 50}, AY[M] = {38, 84, 62, 16, 106, 50};  // a place each cut is meant to run through, LEDs, and it strays from there
constexpr int32_t FACE[M] = {0, 10000, -8400, 5000, -15400, 17300};  // which way it faces there, 65536 to a turn, and never against another, or two would close like an eye
constexpr int32_t WIDE[M] = {420, 250, 200, 330, 180, 150};  // how wide it is beside the others, 256 to one
constexpr int32_t DEEP[M] = {3200, 1024, 800, 640, 576, 640}, HOLD = 1597440;  // how far each may reach in from the edge it comes from, 16 to an LED, before the rest of the way counts a quarter, and how far along it the place lies where it is held, 60 LEDs on one of the usual width
constexpr int32_t STRAY[4] = {22, 33, 27, 10};  // how fast they lean, stray across, stray down, and all go round together, 4194304 to a turn
constexpr int32_t PASS[3][3] = {{6000, 40, 5250}, {7700, 36, 4650}, {9300, 44, 4900}};  // how long each of the three behind the wall takes from side to side, 1024 to a second, how broad it is, LEDs, and how far out it leans on a piece, 4096 to one
constexpr int32_t AMP[3] = {40, 250, 40}, GAIN[3] = {3700, -7000, 3900}, SOFT[3] = {2900, -4100, 1700};  // how far the pieces come out, how strong the blue is and how near it stays, with the first knob from all the way down
constexpr int32_t AJAR = 9000, LESS = 40, MORE = 380;  // how far every other piece stands out when nothing leans on it, 65536 to one, and how much less or more with the first knob down and up from there
constexpr int32_t FOLD = 450, FOLDS = 10590, RISE = 230, LIFT = 9;  // how many slats a piece is folded into when the fourth knob begins, 65536 to one in every LED, how often that doubles on the way up, 4096 to once, how much higher the far side of a slat stands, 256 to one, and how far all of them come out
constexpr int32_t STIFF = 60, DAMP = 9;  // how its spring pulls a piece back, and what slows it
constexpr int32_t RUNS = 150, RIM = 480, FROM = 110, HARD = 8000, REST = 20, GONE = 1366;  // how fast a knock runs out, LEDs a second, how broad it is, 16 to an LED, how long it seems to have run when it begins, 1024 to a second, how hard, how soon the next is as hard again, 4096 to one, and when it is off the panel
constexpr int32_t WALL[4][3] = {{5, 2, 6}, {46, 6, 22}, {246, 142, 16}, {255, 250, 218}}, BACK[4][3] = {{0, 0, 14}, {0, 16, 140}, {26, 92, 255}, {190, 230, 255}};

float pushK = 0.0f, bendK = 2.0f, cutsK = 0.0f, pleatK = 0.06f;  // where the Lab opens them

static uint32_t seed_, wall_[256], back_[1024];
static int32_t k_[4], on_, part_, left_, rest_, many_, hit_[2], hard_[2];
static int32_t stray_[4], ax_[M], ay_[M], cx_[M], cy_[M], cr_[M], per_[M], go_[3], way_[3][4], bx_[3], by_[3], lean_[3];
static int32_t n_[IDS], mx_[IDS], my_[IDS], sx_[IDS], sy_[IDS], to_[IDS], p_[3][IDS], v_[3][IDS], ajar_[IDS], z_[IDS], a_[IDS], b_[IDS], tip_[IDS], fx_[2], fy_[2], one_[2], turn_[2], rise_, half_[M], from_, till_;
static uint8_t live_[IDS], of_[LN], mark_[W + 1];
static int32_t far_[LW * ROWS], row_[WIDTH];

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
  return (int32_t)((((seed_ >> 8) & 32767) * (uint32_t)n) >> 15);
}
static int32_t sine(int32_t t) {  // 65536 to a turn, 16384 to one
  int32_t x = t & 16383;
  if (t & 16384) x = 16384 - x;
  const int32_t q = (x * x) >> 14, r = (x * (25733 - ((q * (10538 - ((q * 1189) >> 14))) >> 14))) >> 14;
  return t & 32768 ? -r : r;
}
static inline int32_t cosine(int32_t t) { return sine(t + 16384); }
static inline int32_t root(int32_t v, int32_t s) {  // the whole part of it. It begins with a guess and comes down on it from above
  s = (s + v / s) >> 1;
  for (int32_t o = s * s - v; o > 0; o = s * s - v) s = o > 4 * s ? (s + v / s) >> 1 : s - 1;
  return s;
}
static int32_t power(int32_t v) {  // 2 to so many, 4096 to one
  const int32_t f = v & 4095;
  return (4096 + ((f * (2689 + ((f * 1407) >> 12))) >> 12)) << (v >> 12);
}
static inline int32_t odd(int32_t i) { i ^= i >> 4, i ^= i >> 2; return (i ^ (i >> 1)) & 1; }

static void pass(int32_t i) {  // the next way past behind the wall, through somewhere near its middle
  const int32_t t = deal(65536);
  int32_t* const w = way_[i];
  w[0] = 288 + deal(448), w[1] = 480 + deal(1088), w[2] = cosine(t), w[3] = sine(t);
}

static void cut() {  // where the cuts run
  const int32_t d = k_[2], bow = 1400 + ((k_[1] * 4300 - most(0, k_[1] - 131072) * 700) >> 16), big = 16000000 / bow;  // how wide, 16 to an LED: 714 LEDs, 100 and 58
  const int32_t n = 11500 + ((d * (d < 0 ? 8900 : 13076)) >> 16);  // how many beside the first, 4096 to one
  many_ = least(M, ((n + 4095) >> 12) + 1);
  for (int32_t i = 0; i < many_; i++) {
    const int32_t q = (stray_[3] >> 6) + FACE[i] + ((sine((stray_[0] >> 6) + i * 10430) * 4400) >> 14), nx = cosine(q), ny = sine(q), r = (big * WIDE[i]) >> 8;
    const int32_t ax = ax_[i] + ((144 * sine((stray_[1] >> 6) + i * 20860)) >> 14), ay = ay_[i] + ((224 * sine((stray_[2] >> 6) + i * 13560)) >> 14);
    const int32_t out = i ? most(0, (i + 1) * 4096 - n) >> 1 : 0;  // the last two of them are on their way in from beyond the edge
    const int32_t deep = ((nx > 0 ? ax : ax - W * 16) * nx + (ny > 0 ? ay : ay - H * 16) * ny) >> 14, over = most(0, deep - DEEP[i]) >> 2, reach = least(deep, DEEP[i]) + over;
    const int32_t usual = (1600 * WIDE[i]) >> 8, far = usual + deep - reach + (((reach + 40) * out) >> 12), t = q + HOLD / WIDE[i] * (i & 1 ? -1 : 1);  // it is held at one end, and from there it curls up and the other end swings
    cx_[i] = ax + ((cosine(t) * (usual - r) - nx * far) >> 14), cy_[i] = ay + ((sine(t) * (usual - r) - ny * far) >> 14), cr_[i] = r, per_[i] = 8388608 / r;
  }
}

static inline int32_t stands(int32_t i) { return odd(i) ? n_[i] * 65536 / (n_[i] + 10) : 0; }  // whether it is one of those that stand out, and a sliver stays where the wall is

static int32_t crossed(int32_t i, int32_t y, int32_t off, int32_t bits, int32_t wide) {  // a line of the panel goes into this circle at one place and out again at another. All of it 16 to an LED
  const int32_t dy = y - cy_[i], q = cr_[i] * cr_[i] - dy * dy;
  if (q <= 0) return q;
  const int32_t h = half_[i] = root(q, most(half_[i], q >> 14)), w = h * h == q ? h - 1 : h;
  from_ = clip((cx_[i] - w - off + (1 << bits) - 1) >> bits, 0, wide), till_ = clip(((cx_[i] + w - off) >> bits) + 1, 0, wide);
  if (till_ > from_) mark_[from_] ^= (uint8_t)(1 << i), mark_[till_] ^= (uint8_t)(1 << i);
  return q;
}

static void sort() {  // which piece every other LED belongs to, how large each piece is and where its middle lies, 16 to an LED
  memset(n_, 0, sizeof(n_)), memset(sx_, 0, sizeof(sx_)), memset(sy_, 0, sizeof(sy_));
  for (int32_t y = 0; y < LH; y++) {
    uint8_t* const row = of_ + y * LW;
    memset(mark_, 0, sizeof(mark_));
    for (int32_t i = 0; i < many_; i++) crossed(i, y * 32 + 8, 8, 5, LW);
    for (int32_t x = 0, i = 0; x < LW;) {
      i ^= mark_[x];
      const int32_t from = x;
      do row[x++] = (uint8_t)i; while (x < LW && !mark_[x]);
      n_[i] += x - from, sx_[i] += ((from + x - 1) * (x - from)) >> 1, sy_[i] += y * (x - from);
    }
  }
  for (int32_t i = 0; i < IDS; i++) {
    if (!n_[i]) continue;
    int32_t o = i;
    if (!live_[i]) {  // it has just been cut off another, and it stands as that one stood
      for (int32_t j = 0, m = 0; j < M; j++) { const int32_t q = i ^ (1 << j); if (live_[q] && n_[q] > m) m = n_[q], o = q; }
      for (int32_t j = 0; j < 3; j++) p_[j][i] = p_[j][o], v_[j][i] = v_[j][o];
      ajar_[i] = o == i ? stands(i) : ajar_[o];
    }
    const int32_t x = sx_[i] * 32 / n_[i] + 8, y = sy_[i] * 32 / n_[i] + 8;
    to_[i] = o == i && !live_[i] ? 0 : ((p_[1][i] >> 2) * (x - mx_[o]) + (p_[2][i] >> 2) * (y - my_[o])) >> 2;  // its middle has moved along it
    sx_[i] = x, sy_[i] = y;
  }
  for (int32_t i = 0; i < IDS; i++) { live_[i] = n_[i] ? 1 : 0; if (n_[i]) p_[0][i] += to_[i], mx_[i] = sx_[i], my_[i] = sy_[i]; }
}

static void step() {  // every piece leans away from what is behind it, and its spring pulls it back
  for (int32_t i = 0; i < 4; i++) stray_[i] = (stray_[i] + STRAY[i] * STEP) & 4194303;
  for (int32_t i = 0; i < 3; i++) {  // it comes by on a half circle, and is nearest half way
    go_[i] += STEP;
    if (go_[i] >= PASS[i][0]) go_[i] -= PASS[i][0], pass(i);
    const int32_t t = go_[i] * 32768 / PASS[i][0], u = -cosine(t);
    const int32_t* const w = way_[i];
    bx_[i] = w[0] + ((((u * 800) >> 14) * w[2]) >> 14), by_[i] = w[1] + ((((u * 1100) >> 14) * w[3]) >> 14), lean_[i] = (sine(t) * PASS[i][2]) >> 14;
  }
  rest_ = least(4096, rest_ + REST);
  for (int32_t i = 0; i < 2; i++) if (hit_[i] < GONE) hit_[i] += STEP;
  for (int32_t i = 0; i < IDS; i++) {
    if (!n_[i]) continue;
    int32_t want[3] = {0, 0, 0}, push[3] = {0, 0, 0};
    for (int32_t j = 0; j < 3; j++) {  // how far out, 65536 to one, and how much farther with every LED across and down
      const int32_t w = PASS[j][1] * 8, ww = w * w, dx = (mx_[i] - bx_[j]) >> 1, dy = (my_[i] - by_[j]) >> 1, d = dx * dx + dy * dy;
      if (d >= ww) continue;
      const int32_t q = 4096 - d * 4096 / ww, f = (lean_[j] * q) >> 12;
      want[0] += (f * q) >> 8, want[1] -= f * dx / (ww >> 9), want[2] -= f * dy / (ww >> 9);
    }
    for (int32_t j = 0; j < 2; j++) {
      if (hit_[j] >= GONE) continue;
      const int32_t dx = mx_[i] - 512, dy = my_[i] - 1024, ex = mag(dx), ey = mag(dy), r = most(ex, ey) + ((least(ex, ey) * 3) >> 3), e = r - ((hit_[j] * RUNS) >> 6);
      if (mag(e) < RIM) { const int32_t h = e < 0 ? hard_[j] * 16 : hard_[j] * -16; push[0] += (RIM - mag(e)) * hard_[j], push[1] += h * dx / (r + 64), push[2] += h * dy / (r + 64); }
    }
    const int32_t some = n_[i] * 256 / (n_[i] + 10);
    ajar_[i] += (stands(i) - ajar_[i]) >> 5;
    for (int32_t j = 0; j < 3; j++) {
      const int32_t to = (want[j] * some) >> 8;
      v_[j][i] += (STIFF * (to - p_[j][i]) - DAMP * v_[j][i] + push[j]) >> 7, p_[j][i] += v_[j][i] >> 7;
    }
  }
}

static inline uint32_t cross(uint32_t p, uint32_t q, uint32_t m) {  // of two colours, 256 to all of the first
  const uint32_t o = 256 - m;
  return ((((p & 0xff00ff) * m + (q & 0xff00ff) * o) >> 8) & 0xff00ff) | ((((p & 0xff00) * m + (q & 0xff00) * o) >> 8) & 0xff00);
}
static uint32_t tone(const int32_t c[4][3], int32_t u) {
  const int32_t j = u >> 10, f = u & 1023;
  uint32_t all = 0;
  for (int32_t t = 0; t < 3; t++) all |= (uint32_t)(c[j][t] + (((c[j + 1][t] - c[j][t]) * f) >> 10)) << (8 * t);
  return all;
}

void setup() {
  seed_ = esp_random();
  on_ = part_ = left_ = many_ = 0, rest_ = 4096, hit_[0] = hit_[1] = 9999, hard_[0] = hard_[1] = 0;
  go_[0] = 1976, go_[1] = 573, go_[2] = 8625;
  memset(k_, 0, sizeof(k_)), memset(live_, 0, sizeof(live_)), memset(p_, 0, sizeof(p_)), memset(v_, 0, sizeof(v_)), memset(ajar_, 0, sizeof(ajar_)), memset(n_, 0, sizeof(n_)), memset(mx_, 0, sizeof(mx_)), memset(my_, 0, sizeof(my_));
  memset(bx_, 0, sizeof(bx_)), memset(by_, 0, sizeof(by_)), memset(lean_, 0, sizeof(lean_));
  for (int32_t i = 0; i < 256; i++) wall_[i] = tone(WALL, i * 12);
  for (int32_t i = 0; i < 1024; i++) {  // and above the colour how much is left of the wall beside it
    const int32_t u = least(3071, i * 3686 / (i + 128)), w = least(1024, u);
    const uint32_t left = 255 - (((uint32_t)(((w * w) >> 10) * (3072 - 2 * w)) * 255u) >> 20);
    back_[i] = cross(tone(BACK, u), 0, 256 - left - (left >> 7)) | (left << 24);
  }
  for (int32_t i = 0; i < M; i++) { half_[i] = 1; ax_[i] = AX[i] * 16 + deal(160) - 80; ay_[i] = AY[i] * 16 + deal(200) - 100; }
  for (int32_t i = 0; i < 4; i++) stray_[i] = deal(65536) * 64;
  pass(0), pass(1), pass(2);
  pushK = 0.0f, bendK = 2.0f, cutsK = 0.0f, pleatK = 0.06f;
}

void update(float dt, const InputFrame& input) {
  float* const knob[4] = {&pushK, &bendK, &cutsK, &pleatK};
  part_ += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000) * 16;
  const int32_t t = part_ / 15625;
  part_ -= t * 15625;
  for (int32_t i = 0; i < 4; i++) {
    PFParams::apply(input, i, knob[i], LOW_[i], TOP_[i], (TOP_[i] - LOW_[i]) / 48.0f);
    const int32_t to = PFMath::ifloor((*knob[i] < LOW_[i] ? LOW_[i] : *knob[i] > TOP_[i] ? TOP_[i] : *knob[i]) * 65536.0f + 0.5f), d = to - k_[i];
    if (d) k_[i] = !on_ || mag(d) < 128 ? to : k_[i] + d * t / (t + GLIDE);
  }
  on_ = 1;
  if (input.btnPressed[1]) { const int32_t i = hit_[0] < hit_[1] ? 1 : 0; hit_[i] = FROM, hard_[i] = (rest_ * HARD) >> 12, rest_ = 0; }
  cut(), sort();
  for (left_ += t; left_ >= STEP; left_ -= STEP) step();
}

static inline int32_t slat(int32_t j, int32_t x, int32_t y) {  // how far along its slat a place lies, 65536 to all of it
  return (32768 + fx_[j] * (x - 32) + fy_[j] * (y - 64)) & 65535;
}

static inline int32_t near(int32_t v, int32_t u, int32_t soft) { return v + ((((u - v) >> 4) * soft) >> 8); }
static void around(int32_t soft) {  // how far out the wall stands on the whole about each place
  const int32_t by = BY, wide = LW + 2 * by, lag = 2097152 / soft, end = LW * (LH + 2 * by);  // a piece goes on as it lies beyond the edge of the panel, for twelve LEDs with its slats and for good as it leans
  const uint8_t* const last = of_ + LN - LW;
  for (int32_t y = -by; y < LH + by; y++) {
    const uint8_t* const of = of_ + clip(y, 0, LH - 1) * LW;
    int32_t* const o = far_ + (y + by) * LW - by;
    for (int32_t x = 0; x < LW;) {  // piece by piece
      const int32_t i = of[x], from = x ? x + by : 0;
      do x++; while (x < LW && of[x] == i);
      const int32_t till = x < LW ? x + by : wide, X = from - by, da = 2 * a_[i], j = odd(i), du = 2 * fx_[j];
      int32_t e = z_[i] + ((a_[i] * (4 * X + 1) + b_[i] * (4 * y + 1)) >> 1);
      if (!rise_) for (int32_t t = from; t < till; t++, e += da) row_[t] = e;
      else for (int32_t t = from, u = slat(j, 2 * X, 2 * y); t < till; t++, e += da, u += du) row_[t] = e + ((((u & 65535) - 32768) * rise_) >> 8);
    }
    int32_t v = row_[0] - ((a_[of[0]] * lag) >> 8);
    for (int32_t x = 0; x < wide; x++) row_[x] = v = near(v, row_[x], soft);
    v += (a_[of[LW - 1]] * lag) >> 8;
    int32_t x = wide - 1;
    for (; x >= LW + by; x--) v = near(v, row_[x], soft);
    for (; x >= by; x--) o[x] = v = near(v, row_[x], soft);
  }
  for (int32_t x = 0; x < LW; x++) far_[x] = near(far_[x] - ((b_[of_[x]] * lag) >> 8), far_[x], soft);
  for (int32_t q = LW; q < end; q++) far_[q] = near(far_[q - LW], far_[q], soft);
  for (int32_t x = 0; x < LW; x++) { int32_t* const o = far_ + end - LW + x; *o = near(*o + ((b_[last[x]] * lag) >> 8), *o, soft); }
  for (int32_t q = end - LW - 1; q >= 0; q--) far_[q] = near(far_[q + LW], far_[q], soft);
}

static inline uint32_t lit(int32_t tip, int32_t e, int32_t l, int32_t gain) {  // what is higher all round throws its blue on it, and the brighter it is itself the less that shows
  const uint32_t w = wall_[clip(tip + ((e * 116) >> 16), 0, 255)];
  const int32_t d = l - e - 200 - (most(0, e) >> 3);
  if (d < 16) return w;
  const uint32_t c = back_[least(1023, ((d >> 4) * gain) >> 12)], o = (c >> 24) + (c >> 31);
  return (c & 0xffffff) + ((((w & 0xff00ff) * o) >> 8) & 0xff00ff) + ((((w & 0xff00) * o) >> 8) & 0xff00);
}
static inline uint32_t light(int32_t i, int32_t x, int32_t y, int32_t l, int32_t gain) {
  const int32_t e = z_[i] + a_[i] * x + b_[i] * y;
  if (!rise_) return lit(tip_[i], e, l, gain);
  const int32_t j = odd(i), u = slat(j, x, y);
  if (u < 65536 - one_[j]) return lit(tip_[i], e + (((u - 32768) * rise_) >> 8), l, gain);
  return cross(lit(tip_[i], e + rise_ * 128, l, gain), lit(tip_[i], e - rise_ * 128, l, gain), ((65536 - u) * turn_[j]) >> 16);  // here one slat ends and the next begins
}

static uint8_t edge_[W];
static int32_t much_[W];
static void along(int32_t i, int32_t x, int32_t q, int32_t step) {  // the LEDs a cut runs through, from where it crosses this line
  for (const int32_t r = cr_[i]; x >= 0 && x < W; x += step) {
    const int32_t dx = x * 16 - cx_[i], e = mag(q - dx * dx);
    if (e >= r * 16) return;
    const int32_t f = 128 + ((e * per_[i]) >> 20);
    if (!edge_[x] || f < much_[x]) edge_[x] = (uint8_t)(1 << i), much_[x] = f, mark_[x] |= 128;  // the cut nearest to it, and how much of the LED is on this side
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  const int32_t t = most(0, k_[3] - 3932) * 64 / 963, fold = (FOLD * power((t * FOLDS) >> 12)) >> 12, all = (stray_[3] >> 6) + 9000, g = (k_[0] + 65536) >> 9, gg = (g * g) >> 8;  // 256 at the top
  const int32_t gain = GAIN[0] + ((g * GAIN[1]) >> 8) + ((gg * GAIN[2]) >> 8), amp = AMP[0] + ((g * AMP[1]) >> 8) + ((gg * AMP[2]) >> 8), ajar = AJAR + (g - 112) * (g < 112 ? LESS : MORE);
  rise_ = (RISE * least(4096, t * 5)) >> 12;
  for (int32_t i = 0; i < 2; i++) fx_[i] = (cosine(all + i * 16384) * fold) >> 14, fy_[i] = (sine(all + i * 16384) * fold) >> 14, one_[i] = mag(fx_[i]) + mag(fy_[i]), turn_[i] = 16777216 / one_[i];  // every other piece is folded across the rest
  for (int32_t i = 0; i < IDS; i++) {  // where every piece stands: at the corner of the panel, and how much farther out with every LED across and down
    if (!n_[i]) continue;
    const int32_t j = odd(i);
    a_[i] = (p_[1][i] * amp) >> 8, b_[i] = (p_[2][i] * amp) >> 8, z_[i] = (((p_[0][i] >> 4) * amp) >> 4) + t * LIFT + (((ajar_[i] >> 4) * ajar) >> 12) - ((a_[i] * mx_[i] + b_[i] * my_[i]) >> 4);
    tip_[i] = 41 - (((a_[i] + ((fx_[j] * rise_) >> 9)) * 1147 + (b_[i] + ((fy_[j] * rise_) >> 9)) * 1951) >> 16);  // the light of the room comes from above
  }
  around(SOFT[0] + ((g * SOFT[1]) >> 8) + ((gg * SOFT[2]) >> 8));
  for (int32_t y = 0; y < H; y++) {
    const int32_t* const f0 = far_ + ((y >> 1) + BY) * LW;
    const int32_t* const f1 = y & 1 ? f0 + LW : f0 - LW;
    int32_t all[W];
    for (int32_t x = 0, now = (f0[0] * 3 + f1[0]) >> 2, was = 2 * now - ((f0[1] * 3 + f1[1]) >> 2); x < LW; x++) {
      const int32_t next = x < LW - 1 ? (f0[x + 1] * 3 + f1[x + 1]) >> 2 : 2 * now - was;
      all[2 * x] = (now * 3 + was) >> 2, all[2 * x + 1] = (now * 3 + next) >> 2, was = now, now = next;
    }
    memset(mark_, 0, sizeof(mark_)), memset(edge_, 0, sizeof(edge_));
    for (int32_t i = 0; i < many_; i++) {
      const int32_t q = crossed(i, y * 16, 0, 4, W);
      if (q > 0) along(i, from_, q, 1), along(i, from_ - 1, q, -1), along(i, till_, q, 1), along(i, till_ - 1, q, -1);
      else if (q > cr_[i] * -16) { const int32_t x = clip(cx_[i] >> 4, 0, W); along(i, x, q, 1), along(i, x - 1, q, -1); }  // it only grazes it
    }
    mark_[W] = 64;
    uint32_t m = mark_[0];
    for (int32_t x = 0, i = 0; x < W;) {  // from one cut to the next
      i ^= m & 63;
      const int32_t j = odd(i), du = fx_[j], end = rise_ ? 65536 - one_[j] : 65536, tip = tip_[i], de = a_[i] * 256 + du * rise_;
      int32_t u = slat(j, x, y), e = (z_[i] + a_[i] * x + b_[i] * y) * 256 + (u - 32768) * rise_;  // 256 times as fine
      do {
        const int32_t l = all[x];
        uint32_t c = u < end ? lit(tip, e >> 8, l, gain) : light(i, x, y, l, gain);
        if (m & 128) c = cross(c, light(i ^ edge_[x], x, y, l, gain), much_[x]);
        PFCanvas::setPixel(x, y, (uint8_t)c, (uint8_t)(c >> 8), (uint8_t)(c >> 16));
        m = mark_[++x], e += de, u += du;
        if (u & ~65535) { const int32_t o = u < 0 ? 65536 : -65536; u += o, e += o * rise_; }  // on to the next slat
      } while (!(m & 127));
    }
  }
  PFCanvas::present();
}
}  // namespace SecondBounce
