// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Monodromy
// Author:  patternflow-lab
// Lineage: original, pattern round 796, sheet 798. Monodromy is the word for a
//          value that comes back changed when you carry it once round a point.
//          From memory
// Twin:    incoming/pattern-study/patterns/monodromy.js (the JavaScript is the source of truth)
//
// The device's copy of Monodromy, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. An LED needs its angle round every point, three of them and two more for
// each tear. One angle is two reads and a product. Then the LEDs are counted by
// how light they came out, once over the panel, and painted by that count, once more
// over the panel. There is no division in the loop and nothing is kept from one frame
// to the next. The grains and the count are bytes, and with the tables the statics
// come to 27 KB.
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace Monodromy {
const char* NAME = "Monodromy";
const char* const KNOB_LABELS[4] = {"Fall", "Share", "Split", "Comb"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = FRAME_W, H = FRAME_H, N = W * H;
constexpr int32_t LOW_[4] = {0, 0, 0, -256}, HIGH_[4] = {256, 1024, 256, 256};  // the ends of the four knobs, 256 to one
constexpr float FROM_[4] = {0.0f, 0.0f, 0.0f, -1.0f}, TO_[4] = {1.0f, 4.0f, 1.0f, 1.0f};  // and as the knobs have them
constexpr int32_t FAR_ = 2047;  // the furthest an LED is from a point, 8 to an LED
constexpr int32_t HOME[3][5] = {{22, 36, 18, 28, 1}, {42, 92, 18, 28, 1}, {78, 62, 14, 50, -1}};  // the three points: where each has its middle, how far it goes to the side and up and down, and which way the light climbs round it
constexpr int32_t PACE[3][2] = {{83, 67}, {59, 73}, {61, 47}};  // how fast, 65536 to a round for each 1024th of a second
constexpr int32_t DRIFT = 210, KICK = 2800, MORE = 2000, EASE = 256, STOP = 640;  // how fast the edges go round, 4096 to a turn, what a swing adds, how long it takes to gather and how long to die away
constexpr int32_t TEARS = 4, OPEN = 5600, REST = 350, SHUT = 680;  // how many tears there can be, how long one is open, how soon after a tap the next one counts, and how long a tear sent away takes to close
constexpr int32_t GLIDE = 150;  // how long the picture takes from one step of a knob to the next, 1024 to a second. It sets off in the frame the knob moves
constexpr int32_t DARK[5] = {3800, 1500, 330, 130, 44};  // how much more often an LED is dark than light, at each whole turn of K2, 256 to one
constexpr int32_t LOOSE[5] = {30, 72, 108, 100, 90};  // and how far the mesh lifts or lowers an LED, of 256
constexpr int32_t FIRST = 144, FLAT = 330, UP = 460, TILT = 24;  // how much of a turn, 4096 to one, an LED adds to the one above it when it is combed flat, to the one beside it when it is combed upright, and the other way in both. FIRST is how far it is combed where K4 stands at nothing
constexpr int32_t INK[6][4] = {{0, 25, 15, 9}, {50, 63, 39, 22}, {110, 116, 68, 56}, {170, 184, 108, 130}, {220, 233, 179, 199}, {255, 251, 242, 244}};  // where each colour stands from dark to light, and the colour

float fallK = 0.0f, shareK = 2.0f, splitK = 0.0f, combK = 0.06f;  // where the Lab opens them

struct Tear { int32_t x, y, a, r, age, slow, left, held, shut; };
constexpr int32_t MOST = 3 + 2 * TEARS;
static Tear tear_[TEARS];
static uint8_t key_[N], curve_[1025];
static uint32_t tone_[256], show_[256], seed_;
static int32_t share_[FAR_ + 1], size_[256], k_[4], now_[4], to_[4], left_[4], way_[6], px_[MOST], py_[MOST], sign_[MOST], many_, part_, turn_, speed_, push_, wait_, n_, rest_, last_, up_, down_, top_, stray_, falls_, mesh_[64];
static int16_t angle_[1025], wave_[256], across_[W], along_[H];

static inline int32_t least(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t most(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline uint32_t mix(uint32_t h, uint32_t v) {
  h = (h ^ v) * 2654435761u, h ^= h >> 15, h *= 1274126177u;
  return h ^ (h >> 13);
}
static int32_t deal(int32_t n) {  // chance, from 0 to n - 1
  seed_ = mix(seed_, 5);
  return (int32_t)((((seed_ >> 8) & 65535) * (uint32_t)n) >> 16);
}
static int32_t arc(int32_t i) { return (i * (524288 + 178 * (1024 - i)) + 524288) >> 20; }  // the angle whose tangent is i / 1024, 4096 to a turn
static int32_t swing(int32_t a) {
  const int32_t i = (a >> 8) & 255;
  return wave_[i] + (((wave_[(i + 1) & 255] - wave_[i]) * (a & 255)) >> 8);
}

static void tune() {  // what the knobs stand for
  const int32_t at = least(3, k_[1] >> 8), f = k_[1] - 256 * at, dark = DARK[at] + (((DARK[at + 1] - DARK[at]) * f) >> 8), comb = k_[3] + FIRST, lie = most(0, comb), stand = most(0, -comb);
  stray_ = LOOSE[at] + (((LOOSE[at + 1] - LOOSE[at]) * f) >> 8);
  top_ = 4096 - 8 * k_[0], up_ = (1 << 24) / top_, down_ = top_ < 4096 ? (1 << 24) / (4096 - top_) : 0;
  for (int32_t i = 0; i <= 1024; i++) {
    const int32_t a = (i * i) >> 10, b = 1024 - a;
    curve_[i] = (uint8_t)(255 * 256 * a / (256 * a + b * dark));
  }
  falls_ = 256 + 3 * k_[2];
  for (int32_t x = 0; x < W; x++) across_[x] = (int16_t)(((x - 32) * (stand * UP + lie * TILT)) >> 9);
  for (int32_t y = 0; y < H; y++) along_[y] = (int16_t)(((y - 64) * (lie * FLAT + stand * TILT)) >> 10);
}

static void place(int32_t t) {  // where the points are
  for (int32_t i = 0; i < 3; i++) {
    const int32_t* const h = HOME[i];
    for (int32_t z = 0; z < 2; z++) way_[2 * i + z] = (way_[2 * i + z] + t * PACE[i][z]) & 0xffffff;
    px_[i] = 8 * h[0] + ((h[2] * swing(way_[2 * i] >> 8)) >> 7), py_[i] = 8 * h[1] + ((h[3] * swing(way_[2 * i + 1] >> 8)) >> 7), sign_[i] = h[4];
  }
  many_ = 3;
  for (const Tear& w : tear_) if (w.left > 0) {  // it opens from nothing and closes to nothing
    const int32_t g = 512 * most(0, w.slow - w.age) / w.slow, u = least(1024, w.left >> 1), z = (u * u * (3072 - 2 * u)) >> 20;
    const int32_t r = (((w.r * (1024 - ((g * g) >> 8))) >> 10) * (z * w.held / SHUT)) >> 10, a = w.a + ((w.age * 3) >> 1), c = (r * swing(a + 16384)) >> 13, d = (r * swing(a)) >> 13;
    for (int32_t i = 1; i > -2; i -= 2) px_[many_] = w.x + i * c, py_[many_] = w.y + i * d, sign_[many_++] = i;
  }
}

static void tear(int32_t r, int32_t slow) {  // the next one opens across from the last. Two stay open, and a third sends the oldest away
  Tear *w = nullptr, *old = nullptr;
  int32_t open = 0;
  for (Tear& o : tear_) {
    if (o.left <= 0) {
      if (!w) w = &o;
    } else if (!o.shut) {
      open++;
      if (!old || o.age > old->age) old = &o;
    }
  }
  if (!w) return;
  if (open > 1) old->shut = 1;
  last_ = (last_ + 52 + deal(25)) & 127;
  w->x = 8 * (14 + deal(37)), w->y = 8 * (12 + last_ * 104 / 128), w->a = deal(65536), w->r = 64 * (r + deal(9)), w->age = 0, w->slow = slow, w->left = OPEN, w->held = SHUT, w->shut = 0;
}

void setup() {
  for (int32_t i = 0, a = 0; i < 256; i++) {
    while (i > INK[a + 1][0]) a++;
    tone_[i] = 0;
    for (int32_t z = 1; z < 4; z++) tone_[i] |= (uint32_t)(INK[a][z] + (INK[a + 1][z] - INK[a][z]) * (i - INK[a][0]) / (INK[a + 1][0] - INK[a][0])) << (8 * z - 8);
  }
  for (int32_t i = 0; i < 256; i++) {  // round once in 256, from -1024 to 1024
    const int32_t b = i & 127, w = (b * (128 - b)) >> 2;
    wave_[i] = (int16_t)(i < 128 ? w : -w);
  }
  for (int32_t i = 0; i <= 1024; i++) angle_[i] = (int16_t)arc(i);
  share_[0] = 0;
  for (int32_t i = 1; i <= FAR_; i++) share_[i] = (1 << 22) / i;
  for (int32_t i = 0; i < 64; i++) {  // whose turn it is in every eight by eight LEDs, so that however many are lit they stand evenly apart
    const int32_t x = i & 7, y = i >> 3, z = x ^ y;
    mesh_[i] = 64 * ((z & 1) << 5 | (y & 1) << 4 | (z & 2) << 2 | (y & 2) << 1 | (z & 4) >> 1 | y >> 2) + 32;
  }
  k_[0] = 0, k_[1] = 512, k_[2] = 0, k_[3] = 15;
  for (int32_t i = 0; i < 4; i++) now_[i] = left_[i] = 0, to_[i] = 999999;
  seed_ = esp_random(), part_ = 0, speed_ = 0, push_ = 0, wait_ = 1500, n_ = 0, rest_ = 999, last_ = 0;
  for (Tear& w : tear_) w = {0, 0, 0, 0, 0, 1, 0, 0, 0};
  for (int32_t i = 0; i < 6; i++) way_[i] = deal(65536) << 8;
  turn_ = deal(4096) << 10;
  place(0);
  tune();
}

void update(float dt, const InputFrame& input) {
  float* const knob[4] = {&fallK, &shareK, &splitK, &combK};
  part_ += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000) * 16;
  const int32_t t = part_ / 15625;  // 1024 to a second, however long the frames are
  part_ -= t * 15625, rest_ = least(999, rest_ + t), wait_ -= t;
  bool moved = false;
  for (int32_t i = 0; i < 4; i++) {
    PFParams::apply(input, i, knob[i], FROM_[i], TO_[i], (TO_[i] - FROM_[i]) / 48.0f);
    const int32_t v = 16 * clip(PFMath::ifloor(*knob[i] * 256.0f + 0.5f), LOW_[i], HIGH_[i]);
    if (to_[i] == 999999) now_[i] = v, moved = true;  // as the knobs stand when it starts
    if (v != to_[i]) to_[i] = v, left_[i] = GLIDE;
    if (now_[i] != v) {
      const int32_t u = least(t, left_[i]);
      now_[i] += (v - now_[i]) * u / left_[i], left_[i] -= u, moved = true;
    }
    k_[i] = now_[i] >> 4;
  }
  if (moved) tune();
  int32_t busy = 0;
  for (Tear& w : tear_) if (w.left > 0) {
    w.age += t, w.left -= t;
    if (w.shut && (w.held -= t) <= 0) w.left = 0;
    if (w.left > 0) busy++;
  }
  if (wait_ <= 0) {
    wait_ = 1400 + deal(2300);
    if (++n_ % 3) {
      const int32_t way = deal(2) ? 1 : -1;
      push_ += way * (KICK + deal(MORE));
    } else if (busy < 2) tear(17, 2000);
  }
  if (input.btnPressed[2] && rest_ > REST) rest_ = 0, tear(26, 700 + 2 * (falls_ - 256));
  const int32_t push = push_ * t / EASE;
  push_ -= push, speed_ += push - speed_ * t / STOP;
  turn_ = (turn_ + (DRIFT + speed_) * t * 256 / falls_) & 4194303;
  place(t);
}

static void round(int32_t* sum, int32_t px, int32_t v, int32_t sign) {  // adds to a row of LEDs the angle of each round a point, once round being 4096
  const int32_t q = v < 0 ? -v : v, way = (v < 0) == (sign > 0) ? -1 : 1, flat = way * 2048;
  const int32_t a = clip((px - q + 7) >> 3, 0, W), b = clip((px + 7) >> 3, a, W), c = clip(((px + q) >> 3) + 1, b, W);  // to the left more than up or down, and to the right again
  int32_t x = 0, p = px;
  if (way > 0) {
    for (; x < a; x++, p -= 8) sum[x] += flat - angle_[(q * share_[p]) >> 12];
  } else {
    for (; x < a; x++, p -= 8) sum[x] += flat + angle_[(q * share_[p]) >> 12];
  }
  const int32_t s = share_[q], step = 8 * s, full = q ? way * 1024 : 0;
  int32_t t = a < c ? p * s : 0;
  if (way > 0) {
    for (; x < b; x++, t -= step) sum[x] += full + angle_[t >> 12];
    for (t = -t; x < c; x++, t += step) sum[x] += full - angle_[t >> 12];
    for (p = 8 * x - px; x < W; x++, p += 8) sum[x] += angle_[(q * share_[p]) >> 12];
  } else {
    for (; x < b; x++, t -= step) sum[x] += full - angle_[t >> 12];
    for (t = -t; x < c; x++, t += step) sum[x] += full + angle_[t >> 12];
    for (p = 8 * x - px; x < W; x++, p += 8) sum[x] -= angle_[(q * share_[p]) >> 12];
  }
}

void draw() {
  const int32_t held = 256 - stray_, top = top_, up = up_, down = down_, falls = falls_;
  for (int32_t i = 0; i < 256; i++) size_[i] = 0;
  int32_t sum[W], lift[8];
  uint8_t* key = key_;
  for (int32_t y = 0; y < H; y++, key += W) {
    for (int32_t x = 0; x < W; x++) sum[x] = turn_ >> 10;
    for (int32_t i = 0; i < many_; i++) round(sum, px_[i], 8 * y - py_[i], sign_[i]);
    for (int32_t x = 0; x < 8; x++) lift[x] = mesh_[(y & 7) << 3 | x] * stray_;
    for (int32_t x = 0; x < W; x++) {
      const int32_t a = (((sum[x] & 4095) * falls >> 8) + across_[x] + along_[y]) & 4095, c = a < top ? (a * up) >> 12 : ((4096 - a) * down) >> 12, z = (least(4095, c) * held + lift[x & 7]) >> 12;
      key[x] = (uint8_t)z, size_[z]++;
    }
  }
  for (int32_t i = 0, n = 0; i < 256; i++) show_[i] = tone_[curve_[(2 * n + size_[i]) >> 4]], n += size_[i];  // an LED is as bright as its place in the line of all 8192
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  for (int32_t y = 0, p = 0; y < H; y++) for (int32_t x = 0; x < W; x++, p++) {
    const uint32_t c = show_[key_[p]];
    PFCanvas::setPixel(x, y, (uint8_t)c, (uint8_t)(c >> 8), (uint8_t)(c >> 16));
  }
  PFCanvas::present();
}
}  // namespace Monodromy
