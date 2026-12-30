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
// Cost. An LED needs its angle round every point and how far off it is. Three
// points are always there, K3 brings six more, and taps bring up to eight that
// only need the angle. Along a row neither jumps, but by a whole turn, so one
// LED in four is worked out and the rest lie between. Then the LEDs are counted
// by how far round they came out and painted by that count. There is no division
// in the loop over the points and nothing is kept from one frame to the next.
// How far round and which line are a byte each, and with the tables the statics
// come to 31 KB.
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace Monodromy {
const char* NAME = "Monodromy";
const char* const KNOB_LABELS[4] = {"Coil", "Lines", "Tear", "Comb"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = FRAME_W, H = FRAME_H, N = W * H;
constexpr int32_t LOW_[4] = {0, 0, 0, 0}, HIGH_[4] = {256, 1024, 256, 256};  // the ends of the four knobs, 256 to one
constexpr float FROM_[4] = {0.0f, 0.0f, 0.0f, 0.0f}, TO_[4] = {1.0f, 4.0f, 1.0f, 1.0f};  // and as the knobs have them
constexpr int32_t FAR = 1248, OVER = 1152;  // the furthest an LED is from a point, 8 to an LED, and how far a slope can come out over 1024 right by a point
constexpr int32_t HOME[3][5] = {{22, 36, 18, 28, 1}, {42, 92, 18, 28, 1}, {78, 62, 14, 50, -1}};  // the three points: where each has its middle, how far it goes to the side and up and down, and which way the lines thicken round it
constexpr int32_t PACE[3][2] = {{83, 67}, {59, 73}, {61, 47}};  // how fast, 65536 to a round for each 1024th of a second
constexpr int32_t DRIFT = 210, KICK = 1700, MORE = 1100, EASE = 400, STOP = 1050;  // how fast the lines thicken and break off, 4096 to a turn, what a swing adds, how long it takes to gather and how long to die away
constexpr int32_t SLIP = 90;  // how fast the lines go sideways, 1024 to the next one, in a second
constexpr int32_t HELD[3][4] = {{17, 20, 17, 1}, {47, 66, 20, -1}, {18, 106, 18, 1}};  // the tears K3 pulls open: where, how far, and how fast each turns
constexpr int32_t TEARS = 4, OPEN = 5600, REST = 350, SHUT = 680;  // how many tears a tap can have open, how long one is, how soon after a tap the next one counts, and how long a tear sent away takes to close
constexpr int32_t GLIDE = 41;  // the picture goes from one step of a knob to the next. It sets off in the frame the knob moves and nine tenths of the way take a tenth of a second, 1024 to a second
constexpr int32_t COUNT[5] = {72, 150, 256, 280, 300};  // how many lines leave a point, at each whole turn of K2, 32 to one
constexpr int32_t MIDDLE = 5200;  // what the sum of the distances comes to in the middle of the panel, more or less. More lines or fewer open out from there
constexpr int32_t COIL = 12;  // how far the edge winds round a point, with K1 all the way up. At 16 there would be an edge to every line
constexpr int32_t EDGE = 48, GLOW = 150;  // how soft the side of a line is, 256 to a line, and how bright the thinnest is, of 255
constexpr int32_t ROWS[2][3] = {{46, 28, 18}, {0, 34, 60}}, LINES[2][3] = {{0, 30, 56}, {80, 25, 17}};  // the comb, to the side and up and down, with K4 at its low end, in the middle and at its high end: how much of a turn from one LED to the next, 4096 to one, and how much of a line, 1024 to one. It turns the long way round and never gets so loose that the edge has a flat place to leap over
constexpr int32_t MOST = 9 + 2 * TEARS;  // and how many points there can be
constexpr int32_t INK[6][4] = {{0, 31, 10, 14}, {50, 69, 25, 31}, {110, 111, 71, 66}, {170, 132, 149, 154}, {220, 183, 218, 223}, {255, 247, 254, 254}};  // where each colour stands from dark to light, and the colour

float coilK = 0.0f, linesK = 2.0f, tearK = 0.0f, combK = 0.06f;  // where the Lab opens them

struct Tear { int32_t x, y, a, r, age, slow, left, held, shut; };
static Tear tear_[TEARS];
static uint8_t key_[N], line_[N];
static uint32_t tone_[256], seed_;
static int32_t share_[FAR + 1], k_[4], now_[4], on_, way_[6], px_[MOST], py_[MOST], sign_[MOST], many_, firm_, part_, turn_, slide_, speed_, push_, wait_, n_, rest_, last_, spin_, count_, coil_, odd_, rx_, ry_, lx_, ly_;
static int16_t angle_[OVER + 1], near_[OVER + 1], far_[FAR + 1], wave_[256];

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

static int32_t log2_(uint32_t v) {  // how many times two goes into it, 4096 to one
  const int32_t n = 31 - __builtin_clz(v);
  uint32_t m = n > 15 ? v >> (n - 15) : v << (15 - n);
  int32_t r = n << 12;
  for (int32_t b = 2048; b; b >>= 1) {
    m = (m * m) >> 15;
    if (m >= 65536) m >>= 1, r += b;
  }
  return r;
}

static int32_t comb(const int32_t* z, int32_t low, int32_t high) { return 16 * z[1] + 16 * ((z[0] - z[1]) * low + (z[2] - z[1]) * high) / 128; }

static void tune() {  // what the knobs stand for
  const int32_t at = least(3, k_[1] >> 8), low = most(0, 128 - k_[3]), high = most(0, k_[3] - 128);
  coil_ = COIL * k_[0], odd_ = 4 * most(0, k_[1] - 512), count_ = COUNT[at] + (((COUNT[at + 1] - COUNT[at]) * (k_[1] - 256 * at)) >> 8);
  rx_ = comb(ROWS[0], low, high), ry_ = comb(ROWS[1], low, high), lx_ = comb(LINES[0], low, high), ly_ = -comb(LINES[1], low, high);  // which way it is combed
}

static void pair(int32_t x, int32_t y, int32_t r, int32_t a) {  // two points as far from x, y as r, 64 to an LED, one turning each way
  const int32_t c = (r * swing(a + 16384)) >> 10, d = (r * swing(a)) >> 10;
  for (int32_t i = 1; i > -2; i -= 2) px_[many_] = x + i * c, py_[many_] = y + i * d, sign_[many_++] = i;
}

static void place(int32_t t) {  // where the points are, 64 to an LED, or what moves slowly would go in steps
  for (int32_t i = 0; i < 3; i++) {
    const int32_t* const h = HOME[i];
    for (int32_t z = 0; z < 2; z++) way_[2 * i + z] = (way_[2 * i + z] + t * PACE[i][z]) & 0xffffff;
    px_[i] = 64 * h[0] + ((h[2] * swing(way_[2 * i] >> 8)) >> 4), py_[i] = 64 * h[1] + ((h[3] * swing(way_[2 * i + 1] >> 8)) >> 4), sign_[i] = h[4];
  }
  many_ = 3, spin_ = (spin_ + t) & 65535;
  if (k_[2] > 0) for (const auto& h : HELD) pair(64 * h[0], 64 * h[1], (h[2] * k_[2]) >> 2, spin_ * h[3]);
  firm_ = many_;
  for (const Tear& w : tear_) if (w.left > 0) {  // it opens from nothing and closes to nothing
    const int32_t g = 512 * most(0, w.slow - w.age) / w.slow, u = least(1024, w.left >> 1), z = (u * u * (3072 - 2 * u)) >> 20;
    pair(w.x, w.y, (((w.r * (1024 - ((g * g) >> 8))) >> 10) * (z * w.held / SHUT)) >> 10, w.a + ((w.age * 3) >> 1));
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
  w->x = 64 * (14 + deal(37)), w->y = 64 * (12 + last_ * 104 / 128), w->a = deal(65536), w->r = 64 * (r + deal(9)), w->age = 0, w->slow = slow, w->left = OPEN, w->held = SHUT, w->shut = 0;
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
  for (int32_t i = 0; i <= OVER; i++) {
    const int32_t n = least(i, 1024);
    angle_[i] = (int16_t)arc(n), near_[i] = (int16_t)(((log2_(1048576 + n * n) - 81920) * 904) >> 13);
  }
  share_[0] = 0;
  for (int32_t i = 1; i <= FAR; i++) share_[i] = (1 << 22) / i;
  for (int32_t i = 0; i <= FAR; i++) far_[i] = (int16_t)((log2_(most(i, 6)) * 904) >> 12);  // eight lines leave a point, so 904 for each time it is twice as far, 1024 to a line
  k_[0] = 0, k_[1] = 512, k_[2] = 0, k_[3] = 15;
  on_ = 0;
  seed_ = esp_random(), part_ = 0, speed_ = 0, push_ = 0, wait_ = 1500, n_ = 0, rest_ = 999, last_ = 0, slide_ = 0, spin_ = 0;
  for (Tear& w : tear_) w = {0, 0, 0, 0, 0, 1, 0, 0, 0};
  for (int32_t i = 0; i < 6; i++) way_[i] = deal(65536) << 8;
  turn_ = deal(4096) << 10;
  place(0);
  tune();
}

void update(float dt, const InputFrame& input) {
  float* const knob[4] = {&coilK, &linesK, &tearK, &combK};
  part_ += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000) * 16;
  const int32_t t = part_ / 15625;  // 1024 to a second, however long the frames are
  part_ -= t * 15625, rest_ = least(999, rest_ + t), wait_ -= t;
  bool moved = !on_;
  for (int32_t i = 0; i < 4; i++) {
    PFParams::apply(input, i, knob[i], FROM_[i], TO_[i], (TO_[i] - FROM_[i]) / 48.0f);
    const int32_t to = 256 * clip(PFMath::ifloor(*knob[i] * 256.0f + 0.5f), LOW_[i], HIGH_[i]), d = to - now_[i];
    if (d) now_[i] = !on_ || (d > -128 && d < 128) ? to : now_[i] + d * t / (t + GLIDE), moved = true;  // as the knobs stand when it starts
    k_[i] = now_[i] >> 8;
  }
  on_ = 1;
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
  if (input.btnPressed[2] && rest_ > REST) rest_ = 0, tear(30, 600);
  const int32_t push = push_ * t / EASE;
  push_ -= push, speed_ += push - speed_ * t / STOP;
  turn_ = (turn_ + (DRIFT + speed_) * t) & 4194303, slide_ = (slide_ + SLIP * t) & 2097151;
  place(t);
}

constexpr int32_t EVERY = W / 2 + 1;  // every other LED will do
template <bool FIRM>
static void wind(int32_t* sum, int32_t* out, int32_t px, int32_t v, int32_t sign) {  // adds to a row of LEDs how far round a point each is, 4096 to a turn, and how far out, 1024 to a line
  const int32_t q = v < 0 ? -v : v, way = (v < 0) == (sign > 0) ? -1 : 1;
  const int32_t a = clip((px - q + 127) >> 7, 0, EVERY), b = clip((px + 127) >> 7, a, EVERY), c = clip(((px + q) >> 7) + 1, b, EVERY);  // to the left more than up or down, and to the right again
  int32_t x = 0;
  for (int32_t z = px >> 3, f = px & 7; x < a; x++, z -= 16) {
    const int32_t n = (q * (share_[z] + (((share_[z + 1] - share_[z]) * f) >> 3))) >> 15;
    sum[x] += way * (2048 - angle_[n]);
    if (FIRM) out[x] += sign * (far_[z] + (((far_[z + 1] - far_[z]) * f) >> 3) + near_[n]);
  }
  if (a < c) {
    const int32_t z = q >> 3, f = q & 7, s = share_[z] + (((share_[z + 1] - share_[z]) * f) >> 3), step = 128 * s, full = q ? 1024 : 0, l = far_[z] + (((far_[z + 1] - far_[z]) * f) >> 3);
    int32_t t = (px - 128 * x) * s;
    for (; x < b; x++, t -= step) {
      sum[x] += way * (full + angle_[t >> 15]);
      if (FIRM) out[x] += sign * (l + near_[t >> 15]);
    }
    for (t = -t; x < c; x++, t += step) {
      sum[x] += way * (full - angle_[t >> 15]);
      if (FIRM) out[x] += sign * (l + near_[t >> 15]);
    }
  }
  for (int32_t p = 128 * x - px, z = p >> 3, f = p & 7; x < EVERY; x++, z += 16) {
    const int32_t n = (q * (share_[z] + (((share_[z + 1] - share_[z]) * f) >> 3))) >> 15;
    sum[x] += way * angle_[n];
    if (FIRM) out[x] += sign * (far_[z] + (((far_[z + 1] - far_[z]) * f) >> 3) + near_[n]);
  }
}

static void measure(int32_t y, int32_t* sum, int32_t* out) {
  const int32_t h = y - 64;
  for (int32_t j = 0; j < EVERY; j++) sum[j] = 0, out[j] = -MIDDLE;
  for (int32_t i = 0; i < 3; i++) wind<true>(sum, out, px_[i], 64 * y - py_[i], sign_[i]);
  for (int32_t j = 0, w = -32; j < EVERY; j++, w += 2) sum[j] += (turn_ >> 10) + ((w * rx_ + h * ry_) >> 4) + ((out[j] * coil_) >> 10);  // the edge winds round the three points and not round what K3 opens
  for (int32_t i = 3; i < many_; i += 2) {
    int32_t one[EVERY] = {0};
    for (int32_t z = i; z < i + 2; z++) {
      if (i < firm_) wind<true>(one, out, px_[z], 64 * y - py_[z], sign_[z]);
      else wind<false>(one, out, px_[z], 64 * y - py_[z], sign_[z]);  // a tear breaks the lines off where they are and does not push them
    }
    for (int32_t j = 0; j < EVERY; j++) {  // how wide a tear looks from here, half a turn right on it. Squared, so a tear is felt close by and does not shove the edges across the panel
      const int32_t d = ((one[j] + 2048) & 4095) - 2048;
      sum[j] += (d * (d < 0 ? -d : d)) >> 11;
    }
  }
  for (int32_t j = 0, w = -32; j < EVERY; j++, w += 2) out[j] = (slide_ >> 10) + (((out[j] + ((w * lx_ + h * ly_) >> 4)) * count_) >> 8);
}

static void fill(int32_t y, const int32_t* sum, const int32_t* out, int32_t* size) {  // a row of LEDs, and the ones between
  uint8_t *key = key_ + y * W, *line = line_ + y * W;
  for (int32_t j = 0; j < W / 2; j++) {
    const int32_t l = out[j], m = (out[j] + out[j + 1]) >> 1;
    const uint8_t a = (uint8_t)((sum[j] + ((l >> 10) & 1) * odd_) >> 4), b = (uint8_t)((sum[j] + ((((sum[j + 1] - sum[j] + 2048) & 4095) - 2048) >> 1) + ((m >> 10) & 1) * odd_) >> 4);
    *key++ = a, *key++ = b, size[a]++, size[b]++;
    *line++ = (uint8_t)(l >> 2), *line++ = (uint8_t)(m >> 2);
  }
}

void draw() {
  int32_t rows[6][EVERY], size[256] = {0}, wide[256], glow[256];
  int32_t *a = rows[0], *b = rows[1], *c = rows[2], *d = rows[3], *e = rows[4], *f = rows[5];
  measure(0, a, b);
  for (int32_t y = 0; y < H; y += 2) {
    measure(y + 2, c, d);
    for (int32_t j = 0; j < EVERY; j++) e[j] = a[j] + ((((c[j] - a[j] + 2048) & 4095) - 2048) >> 1), f[j] = (b[j] + d[j]) >> 1;  // a whole turn more or less is the same
    fill(y, a, b, size), fill(y + 1, e, f, size);
    int32_t *g = a, *h = b;
    a = c, b = d, c = g, d = h;
  }
  for (int32_t i = 0, n = 0; i < 256; i++) {  // a line is as thick as its place among all 8192, so however the points lie half is lit
    const int32_t c = (2 * n + size[i]) >> 4;
    wide[i] = (c * (256 + EDGE)) >> 10, glow[i] = GLOW + (((255 - GLOW) * c) >> 10), n += size[i];
  }
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  for (int32_t y = 0, p = 0; y < H; y++) for (int32_t x = 0; x < W; x++, p++) {
    const int32_t i = key_[p], l = line_[p], w = wide[i] - (l < 128 ? 255 - 2 * l : 2 * l - 256);
    const uint32_t c = tone_[w <= 0 ? 0 : w >= EDGE ? glow[i] : w * glow[i] / EDGE];
    PFCanvas::setPixel(x, y, (uint8_t)c, (uint8_t)(c >> 8), (uint8_t)(c >> 16));
  }
  PFCanvas::present();
}
}  // namespace Monodromy
