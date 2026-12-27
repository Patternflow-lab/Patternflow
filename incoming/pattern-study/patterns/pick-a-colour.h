// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Pick a Colour
// Author:  patternflow-lab
// Lineage: the paper fortune teller of the school yard, also folded as a salt cellar. The sheet is eight stiff right triangles round one point, so where its four tips are says where every other corner has to be, and each frame works that out whole. Pattern round 734
// Twin:    incoming/pattern-study/patterns/pick-a-colour.js (the JavaScript is the source of truth)
//
// The device's copy of Pick a Colour, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. What is slow is filling the paper, so nothing is filled twice. A row of
// LEDs is one pass from left to right that adds, where an edge crosses, the
// colour to its right less the colour to its left. All the shadows are one
// colour and share a pass. It comes to about 7 ms a frame as it opens and 10 ms
// with six mouths, judged on a PC against Origin.
//
// Nothing is a float but the knobs, nothing calls libm, and nothing is
// allocated, in setup() or after it. Only sine() needs 64 bits, for one product.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace PickAColour {
const char* NAME = "Pick a Colour";
const char* const KNOB_LABELS[4] = {"Open", "Mouths", "Turn", "Colour"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W_ = FRAME_W, H_ = FRAME_H, TICK = 8333, MOST = 6, PAST = 128, ONE = 4096, EYE = 20480, FLAT = 2950, EDGES = 60;  // a tick is in microseconds, 120 a second; mouths at most; ticks remembered; one, for the paper, is half the side of the sheet; how far off the eye is; how far open is flat out; and the edges of one mouth
constexpr uint32_t INKS[16] = {  // each colour in the light and in the shade, where it turns to its neighbour and not to grey
  0xff3c78, 0xc8006e, 0xffd200, 0xff7800,
  0x8a3cff, 0x4a10d0, 0xff7a1e, 0xe02020,
  0x00d060, 0x008878, 0xe0f000, 0x58c800,
  0x2070ff, 0x1818b8, 0xff78b8, 0xd8207c,
};
constexpr uint32_t SETS[12] = {  // the ground, the shadow on it, the paper in the light and the paper in the shade
  0x00b4c8, 0x006c9c, 0xffffff, 0x8880ff,
  0x8038a8, 0x541478, 0xfffaf0, 0x58c0e8,
  0x182070, 0x080c38, 0xfff6e4, 0x8c80ff,
};
constexpr int32_t PAIRS[14] = {0, 1, 6, 7, 0, 2, 4, 7, 2, 3, 4, 1, 6, 3};  // which inks go together, and no ink is in the next pair or in the one three on
constexpr int32_t LAY[MOST][MOST * 3] = {  // where each one stands and how much room it has, in LEDs, for one and up to six
  {32, 64, 62},
  {32, 32, 56, 32, 96, 56},
  {23, 22, 43, 41, 64, 43, 23, 106, 43},
  {19, 18, 34, 45, 48, 34, 19, 80, 34, 45, 110, 34},
  {17, 16, 31, 47, 40, 31, 17, 64, 31, 47, 88, 31, 17, 112, 31},
  {16, 22, 30, 48, 22, 30, 16, 64, 30, 48, 64, 30, 16, 106, 30, 48, 106, 30},
};
constexpr int32_t LISTS = MOST + 1, HOLDS = MOST * 8, ALL = HOLDS + MOST * EDGES;  // the shadows share one list of edges and then every mouth has its own

float openK = 0.0f, mouthsK = 2.0f, turnK = 0.0f, colourK = 0.06f;  // where the Lab opens them

static uint32_t ramp[9][64], tint[4], seed = 0, count_ = 0;  // eight inks and the paper, from shade to light
static int32_t k_[4], want[4], hq[PAST], hw[PAST], hn[PAST], hl[PAST], ha[PAST], hh[PAST], x_[MOST], y_[MOST], c_[MOST];
static int32_t acc = 0, tone = -1, rest = 0, flat = 0, left_ = 16, more = 0, n_ = 0, side = 0, q_ = 0, v_ = 0, w_ = 0, u_ = 0, l_ = 0, p_ = 0, a_ = 0, b_ = 0, to = 0, who = 0, still = 0, at_ = 0;
struct Edge { int32_t from, till; uint32_t at, by, rb, g; };  // the lines of samples it crosses, where, how far that moves in a line, and what changes there from left to right: red and blue in one number, green and how much is covered in the other
static Edge edges[ALL];
static int16_t starts[LISTS][H_], after[ALL], live[ALL];  // the first edge that begins in each row of LEDs, the one after it, and the edges being crossed now
static int32_t size[LISTS], alive[LISTS];
static int32_t px[29], py[29];  // the four tips and four middles at the rim, at the edge of the ink and at the edge of the heart, then O, then the four P
static uint32_t rb[32], ga[32];  // the colours of the faces: rim, ink, heart and outside, eight of each
static uint32_t sumRB[W_ + 2], sumG[W_ + 2], row[W_];
static bool first = true;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t iabs(int32_t v) { return v < 0 ? -v : v; }
static inline uint32_t blend(uint32_t a, uint32_t b, int32_t t) {
  const uint32_t u = (uint32_t)t, w = 256 - u;  // red and blue at once, then green
  return ((((a & 0xff00ff) * w + (b & 0xff00ff) * u) >> 8) & 0xff00ff) | ((((a & 0xff00) * w + (b & 0xff00) * u) >> 8) & 0xff00);
}
static inline uint32_t hash() {
  uint32_t h = ((seed + count_++) * 374761393u) ^ 0x5bd1e995u;
  h = (h ^ (h >> 13)) * 1103515245u;
  return h ^ (h >> 16);
}
static int32_t root(uint32_t v) {
  uint32_t r = 0;
  for (uint32_t b = 32768; b; b >>= 1) if ((r + b) * (r + b) <= v) r += b;
  return (int32_t)r;
}
static int32_t sine(int32_t i) { const int32_t v = i * (2048 - i); return (int32_t)(((int64_t)v * 65536) / (5242880 - v)); }  // Bhaskara's, Q14, half a turn in 2048
static inline int32_t many() { return clip((k_[1] + 128) >> 8, 1, MOST); }
static inline int32_t glide(int32_t d) { const int32_t e = d >> 4; return e ? e : (d > 0 ? 1 : 0); }

static void step() {
  for (int32_t i = 0; i < 4; i++) k_[i] += glide(want[i] - k_[i]);
  rest -= rest > 0 ? 1 : 0, flat -= flat > 0 ? 1 : 0;
  if (--left_ <= 0) {  // over to the other way. Two to four of these, then the answer
    n_++, still = 0, side = side > 0 ? -65536 : 65536;
    const uint32_t h = hash();
    to = (h & 4096u ? 1 : -1) * (40 + (int32_t)(h & 255u)) * 64;  // and it leans in the hand
    if (--more > 0) left_ = 78;
    else more = 3 + (int32_t)((h >> 8) % 3u), left_ = 236, who++, still = 1;
  }
  v_ += (((side - q_) * 60) >> 11) - ((v_ * 254) >> 10), q_ += v_;  // a spring, so it opens too far and comes back
  u_ += ((((flat ? 65536 : 0) - w_) * 37) >> 11) - ((u_ * 230) >> 10), w_ += u_;
  p_ += (((to - l_) * 30) >> 11) - ((p_ * 174) >> 10), l_ += p_;
  b_ += ((((still && left_ > 78 ? 65536 : 0) - a_) * 37) >> 11) - ((b_ * 230) >> 10), a_ += b_;
  at_ = (at_ + 1) & (PAST - 1), hq[at_] = q_, hw[at_] = w_, hn[at_] = n_, hl[at_] = l_, ha[at_] = a_, hh[at_] = who;
  const int32_t n = many();
  const int32_t* lay = LAY[n - 1];
  for (int32_t i = 0; i < MOST; i++) {
    if (i < n && !c_[i]) x_[i] = lay[i * 3] * 256, y_[i] = lay[i * 3 + 1] * 256;  // one more swells up out of nothing
    if (i < n) x_[i] += glide(lay[i * 3] * 256 - x_[i]), y_[i] += glide(lay[i * 3 + 1] * 256 - y_[i]), c_[i] += glide(lay[i * 3 + 2] * 256 - c_[i]);
    else c_[i] += glide(-c_[i]);
  }
}

void setup() {
  for (int32_t i = 0; i < 8; i++) for (int32_t j = 0; j < 64; j++) ramp[i][j] = blend(INKS[i * 2 + 1], INKS[i * 2], (j * 260) >> 6);
  for (int32_t i = 0; i < PAST; i++) hq[i] = hw[i] = hn[i] = hl[i] = ha[i] = hh[i] = 0;
  for (int32_t i = 0; i < MOST; i++) x_[i] = y_[i] = c_[i] = 0;
  first = true, seed = 0, count_ = 0;
  acc = 0, tone = -1, rest = 0, flat = 0, left_ = 16, more = 0, n_ = 0, side = 0, q_ = 0, v_ = 0, w_ = 0, u_ = 0, l_ = 0, p_ = 0, a_ = 0, b_ = 0, to = 0, who = 0, still = 0, at_ = 0;
}

void update(float dt, const InputFrame& input) {
  static float* const knob[4] = {&openK, &mouthsK, &turnK, &colourK};
  static const float RANGE[4][2] = {{-1.0f, 1.0f}, {1.0f, 6.0f}, {-1.0f, 1.0f}, {0.0f, 1.0f}};
  for (int32_t i = 0; i < 4; i++) {
    const float lo = RANGE[i][0], hi = RANGE[i][1];
    PFParams::apply(input, i, knob[i], lo, hi, (hi - lo) / 48.0f);
    want[i] = clip(PFMath::ifloor(*knob[i] * 256.0f + 0.5f), PFMath::ifloor(lo * 256.0f), PFMath::ifloor(hi * 256.0f));
  }
  if (first) {
    first = false, q_ = side = -65536, seed = esp_random(), more = 4 + (int32_t)(hash() & 1u);
    for (int32_t i = 0; i < PAST; i++) hq[i] = q_;
    for (int32_t i = 0; i < 4; i++) k_[i] = want[i];
    const int32_t n = many();
    for (int32_t i = 0; i < n; i++) x_[i] = LAY[n - 1][i * 3] * 256, y_[i] = LAY[n - 1][i * 3 + 1] * 256, c_[i] = LAY[n - 1][i * 3 + 2] * 256;
  }
  if (input.btnPressed[0] && !rest) rest = 260, flat = 150, left_ = 240, more = 4, still = 0;
  acc += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  while (acc >= TICK) acc -= TICK, step();
}

static inline int32_t head(int32_t l) { return l ? HOLDS + (l - 1) * EDGES : 0; }
static inline uint32_t pack(int32_t r, int32_t g, int32_t b) { return ((uint32_t)clip(r >> 7, 0, 255) << 16) | ((uint32_t)clip(g >> 7, 0, 255) << 8) | (uint32_t)clip(b >> 7, 0, 255); }
static inline void dye(int32_t f, uint32_t c) { rb[f] = c & 0xff00ff, ga[f] = ((c & 0xff00) << 8) | 1; }
static void edge(int32_t l, int32_t p, int32_t q, uint32_t r, uint32_t g) {  // from corner p to corner q, and what lies to the right of it if it goes up
  if (!r && !g) return;
  if (py[q] > py[p]) { const int32_t v = p; p = q, q = v, r = 0u - r, g = 0u - g; }
  int32_t a = (py[q] + 31) >> 6, b = (py[p] + 31) >> 6;  // the top end is q
  if (b > H_ * 4) b = H_ * 4;
  if (a >= b || b <= 0) return;
  const int32_t e = head(l) + size[l], step = ((px[p] - px[q]) * 4096) / (py[p] - py[q]);
  int32_t x = px[q] * 4096 + step * (a * 64 + 32 - py[q]);
  if (a < 0) x -= step * 64 * a, a = 0;
  edges[e] = {a, b, (uint32_t)x, (uint32_t)step * 64u, r, g};
  after[e] = starts[l][a >> 2], starts[l][a >> 2] = (int16_t)e, size[l]++;
}
static void lay(int32_t l, int32_t y, uint32_t dim) {  // one row of LEDs of one list, over what is in the row
  const int32_t o = head(l), top = y * 4, end = top + 4;
  for (int32_t e = starts[l][y]; e >= 0; e = after[e]) live[o + alive[l]++] = (int16_t)e;
  if (!alive[l]) return;
  int32_t lo = W_, hi = 0;
  for (int32_t i = 0; i < alive[l]; i++) {
    Edge& e = edges[live[o + i]];
    const int32_t a = e.from, b = e.till < end ? e.till : end;
    const uint32_t r = e.rb, g = e.g, s = e.by;
    uint32_t at = e.at;
    const int32_t in = (int32_t)at >> 20;
    if (a <= top && b == end && in == (int32_t)(at + s * 3) >> 20 && in >= 0 && in < W_) {  // steep enough to stay in one LED for all four lines
      const uint32_t f = ((at & 0xfffff) * 4 + s * 6) >> 15, n = 128u - f;
      sumRB[in] += r * n, sumRB[in + 1] += r * f, sumG[in] += g * n, sumG[in + 1] += g * f, at += s * 4;
      if (in < lo) lo = in;
      if (in > hi) hi = in;
    } else for (int32_t j = a > top ? a : top; j < b; j++, at += s) {  // 32nds of an LED
      const int32_t x = clip((int32_t)at >> 15, 0, W_ * 32), k = x >> 5;
      const uint32_t f = (uint32_t)x & 31u, n = 32u - f;
      sumRB[k] += r * n, sumRB[k + 1] += r * f, sumG[k] += g * n, sumG[k + 1] += g * f;
      if (k < lo) lo = k;
      if (k > hi) hi = k;
    }
    e.at = at;
    if (e.till <= end) alive[l]--, live[o + i] = live[o + alive[l]], i--;
  }
  uint32_t v = 0, u = 0;
  const int32_t stop = hi + 2 < W_ ? hi + 2 : W_;
  for (int32_t q = lo; q < stop;) {  // a run of LEDs of one colour, up to the next that an edge crosses
    int32_t w, red, green, blue;
    v += sumRB[q], u += sumG[q], sumRB[q] = sumG[q] = 0;
    if (l) w = (int16_t)u, blue = (int16_t)v, red = (int32_t)(v - (uint32_t)blue) >> 16, green = (int32_t)(u - (uint32_t)w) >> 16;
    else w = clip((int32_t)u, 0, 128), red = (int32_t)((dim >> 16) & 255) * w, green = (int32_t)((dim >> 8) & 255) * w, blue = (int32_t)(dim & 255) * w;  // two shadows are no darker than one
    if (w >= 128) {
      const uint32_t c = pack(red, green, blue);
      do row[q++] = c; while (q < stop && !(sumRB[q] | sumG[q]));
    } else if (w > 0) {  // an edge of the paper, and what is under it
      const int32_t t = 128 - w;
      do {
        const uint32_t under = row[q];
        row[q++] = pack((int32_t)((under >> 16) & 255) * t + red, (int32_t)((under >> 8) & 255) * t + green, (int32_t)(under & 255) * t + blue);
      } while (q < stop && !(sumRB[q] | sumG[q]));
    } else do q++; while (q < stop && !(sumRB[q] | sumG[q]));
  }
  sumRB[W_] = sumRB[W_ + 1] = sumG[W_] = sumG[W_ + 1] = 0;
}
struct V3 { int32_t x, y, z; };
static inline V3 face(int32_t x, int32_t y, int32_t z) { return z < 0 ? V3{-x, -y, -z} : V3{x, y, z}; }

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  const int32_t reach = k_[0] < 0 ? 2703 + ((k_[0] * 1800) >> 8) : 2703 - ((k_[0] * 1700) >> 8), least = k_[0] < 0 ? 287 + ((k_[0] * 40) >> 8) : 287 + ((k_[0] * 1760) >> 8), most = k_[0] < 0 ? 256 + ((k_[0] * 140) >> 8) : 256;  // how far a mouth opens, how far it is open when it is shut, and how much of flat out the answer is
  if (tone != k_[3]) {  // the ground and the paper change together
    tone = k_[3];
    const int32_t t = k_[3] * 2 < 511 ? k_[3] * 2 : 511, g = (t >> 8) * 4;
    for (int32_t i = 0; i < 4; i++) tint[i] = blend(SETS[g + i], SETS[g + 4 + i], t & 255);
    for (int32_t j = 0; j < 64; j++) ramp[8][j] = blend(tint[3], tint[2], (j * 260) >> 6);
  }
  const uint32_t ground = tint[0], dim = tint[1];
  for (int32_t l = 0; l < LISTS; l++) size[l] = alive[l] = 0;
  memset(starts, 255, sizeof(starts));  // none
  for (int32_t i = 0; i < MOST; i++) {
    const int32_t cell = c_[i], cx = x_[i], cy = y_[i];  // 256ths of an LED
    if (cell < 512) continue;
    const int32_t odd = i & 1, h = (at_ - i * 9) & (PAST - 1), q = odd ? hq[h] : -hq[h], n = hn[h];  // each is a little behind the one before
    int32_t w = (i + hh[h]) & 1 ? (ha[h] * most) >> 8 : 0;
    if (hw[h] > w) w = hw[h];
    const int32_t turn = (odd ? -1 : 1) * (((k_[2] * 683) >> 8) + (hl[h] >> 6)), co = sine(1024 + iabs(turn)), ss = turn < 0 ? -sine(-turn) : sine(turn), big = (cell * (140 - ((w * 18) >> 16) + (k_[0] < 0 ? (k_[0] * (65536 - w)) >> 19 : 0))) >> 8;
    int32_t X = least + (q > 0 ? (reach * q) >> 16 : 0), Y = least + (q < 0 ? (reach * -q) >> 16 : 0);
    X = clip(X + (((FLAT - X) * w) >> 16), 82, 3604), Y = clip(Y + (((FLAT - Y) * w) >> 16), 82, 3604);
    // a quarter of the sheet: its middle O is at nought, its tip C is at X, Y, Z, and the middles of its two sides are one away from both
    const int32_t Z = root((uint32_t)(33554432 - X * X - Y * Y)), rx = 33554432 - Y * Y, ry = 33554432 - X * X, sx = root((uint32_t)(rx - 16777216)), sy = root((uint32_t)(ry - 16777216));
    const int32_t ax = (X * ONE + Z * sx) / (rx >> 12), az = (Z * ONE - X * sx) / (rx >> 12), bv = (Y * ONE + Z * sy) / (ry >> 12), bz = (Z * ONE - Y * sy) / (ry >> 12);
    // the flap outside is the same quarter seen in a mirror that stands on C and those two
    const int32_t ex = ax - X, ez = az - Z, gy = bv - Y, gz = bz - Z;
    const int32_t nx = (-Y * gz - ez * gy) >> 12, ny = (-ez * X - ex * gz) >> 12, nz = (ex * gy - Y * X) >> 12;
    const int32_t far = ((nx * X + ny * Y + nz * Z) * 2) / ((nx * nx + ny * ny + nz * nz) >> 12), Px = (nx * far) >> 12, Py = (ny * far) >> 12, Pz = (nz * far) >> 12;
    // onto the panel
    const auto put = [&](int32_t p, int32_t x, int32_t y, int32_t z) {
      const int32_t e = (EYE * ONE) / (EYE - z), u = (x * e) >> 12, v = (y * e) >> 12;
      px[p] = cx + ((((u * co - v * ss) >> 14) * big) >> 12), py[p] = cy + ((((u * ss + v * co) >> 14) * big) >> 12);
    };
    for (int32_t c = 0; c < 4; c++) put(c, c & 1 ? -X : X, c & 2 ? -Y : Y, Z), put(25 + c, c & 1 ? -Px : Px, c & 2 ? -Py : Py, Pz);
    put(4, ax, 0, az), put(5, -ax, 0, az), put(6, 0, bv, bz), put(7, 0, -bv, bz);
    px[24] = cx, py[24] = cy;
    for (int32_t p = 0; p < 8; p++) px[8 + p] = cx + (((px[p] - cx) * 222) >> 8), py[8 + p] = cy + (((py[p] - cy) * 222) >> 8), px[16 + p] = cx + (((px[p] - cx) * 120) >> 8), py[16 + p] = cy + (((py[p] - cy) * 120) >> 8);
    // the lamp is up and to the left, turned back by as much as the paper is turned
    const int32_t lx = (-1720 * co - 2540 * ss) >> 14, ly = (1720 * ss - 2540 * co) >> 14, lz = 2703;
    const int32_t wx = Px - X, wy = Py - Y, wz = Pz - Z;
    const V3 in[2] = {face((Y * az) >> 12, (Z * ax - X * az) >> 12, (-Y * ax) >> 12), face((Y * bz - Z * bv) >> 12, (-X * bz) >> 12, (X * bv) >> 12)};
    const V3 out[2] = {face((-Y * wz - ez * wy) >> 12, (ez * wx - ex * wz) >> 12, (ex * wy + Y * wx) >> 12), face((gy * wz - gz * wy) >> 12, (gz * wx + X * wz) >> 12, (-X * wy - gy * wx) >> 12)};
    const int32_t base = i * 3 + 7, wide = (((n + odd) & ~1) - odd + base) % 7, tall = (((n + 1 - odd) & ~1) - 1 + odd + base) % 7;  // upright shows one set of four and across shows the other, so each is changed while the paper hides it
    for (int32_t c = 0; c < 4; c++) for (int32_t g = 0; g < 2; g++) {
      const int32_t e = c * 2 + g, hx = c & 1 ? -lx : lx, hy = c & 2 ? -ly : ly, pair = (c == 0 || c == 3) ? 1 : -1, M = g ? 6 + (c >> 1) : 4 + (c & 1), P = 25 + c;
      const int32_t lit = clip(((((in[g].x * hx + in[g].y * hy + in[g].z * lz) >> 12) - 205) * 345) >> 12, 0, 256), dull = clip(((((out[g].x * hx + out[g].y * hy + out[g].z * lz) >> 12) - 205) * 320) >> 12, 0, 255);
      const uint32_t* const ink = ramp[PAIRS[(g ? wide : tall) * 2 + (pair > 0 ? 0 : 1)]];
      dye(e, ramp[8][clip(150 + (lit >> 1), 0, 255) >> 2]), dye(8 + e, ink[clip(150 + ((lit * 110) >> 8), 0, 255) >> 2]), dye(16 + e, ink[(lit * 100) >> 10]);
      const bool front = ((px[M] - px[c]) * (py[P] - py[c]) - (py[M] - py[c]) * (px[P] - px[c])) * (g ? -pair : pair) > 0;  // is this face of the outside in sight, or underneath
      if (front) dye(24 + e, ramp[8][dull >> 2]);
      else rb[24 + e] = ga[24 + e] = 0;
    }
    const int32_t l = 1 + i;
    for (int32_t r = 0; r < 24; r += 8) {
      const int32_t past = r ? r - 8 : 24;
      const auto join = [&](int32_t p, int32_t a, int32_t b) { edge(l, r < 16 ? r + 8 + p : 24, r + p, rb[r + a] - rb[r + b], ga[r + a] - ga[r + b]); };
      for (int32_t c = 0; c < 4; c++) {
        const bool plus = c == 0 || c == 3;
        const int32_t a = c * 2, b = a + 1, A = r + 4 + (c & 1), B = r + 6 + (c >> 1), C = r + c;
        join(c, plus ? b : a, plus ? a : b);
        edge(l, plus ? A : C, plus ? C : A, rb[r + a] - rb[past + a], ga[r + a] - ga[past + a]);
        edge(l, plus ? C : B, plus ? B : C, rb[r + b] - rb[past + b], ga[r + b] - ga[past + b]);
      }
      join(4, 0, 4), join(5, 6, 2), join(6, 3, 1), join(7, 5, 7);
    }
    for (int32_t c = 0; c < 4; c++) {
      const bool plus = c == 0 || c == 3;
      const int32_t a = 24 + c * 2, b = a + 1, A = 4 + (c & 1), B = 6 + (c >> 1), P = 25 + c;
      edge(l, plus ? A : P, plus ? P : A, rb[a], ga[a]), edge(l, plus ? P : B, plus ? B : P, rb[b], ga[b]), edge(l, plus ? P : c, plus ? c : P, rb[a] - rb[b], ga[a] - ga[b]);
    }
    // the shadow is the outline, lower and to the right
    const int32_t drop = (cell * 33) >> 8, slip = (drop * 154) >> 8;
    for (int32_t c = 0; c < 4; c++) if (!ga[24 + c * 2] && !ga[25 + c * 2]) px[25 + c] = px[c], py[25 + c] = py[c];
    for (int32_t p = 0; p < 29; p++) px[p] += slip, py[p] += drop;
    for (int32_t c = 0; c < 4; c++) {
      const bool plus = c == 0 || c == 3;
      const int32_t A = 4 + (c & 1), B = 6 + (c >> 1), P = 25 + c;
      edge(0, plus ? A : P, plus ? P : A, 0, 1), edge(0, plus ? P : B, plus ? B : P, 0, 1);
    }
  }
  for (int32_t y = 0; y < H_; y++) {
    for (int32_t x = 0; x < W_; x++) row[x] = ground;
    for (int32_t l = 0; l < LISTS; l++) if (size[l]) lay(l, y, dim);
    for (int32_t x = 0; x < W_; x++) PFCanvas::setPixel(x, y, (uint8_t)(row[x] >> 16), (uint8_t)(row[x] >> 8), (uint8_t)row[x]);
  }
  PFCanvas::present();
}
}  // namespace PickAColour
