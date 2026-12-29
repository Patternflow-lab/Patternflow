// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Jump Condition
// Author:  patternflow-lab
// Lineage: original, pattern round 773, sheet 775. What a front has to carry across itself is William Rankine's rule of 1870 and Pierre-Henri Hugoniot's of 1887, the slopes inside a cell are Bram van Leer's of 1979, and the toll at every wall between two cells is Vladimir Rusanov's of 1961
// Twin:    incoming/pattern-study/patterns/jump-condition.js (the JavaScript is the source of truth)
//
// The device's copy of Jump Condition, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace JumpCondition {
const char* NAME = "Jump Condition";
const char* const KNOB_LABELS[4] = {"Weight", "Twist", "Shelves", "Follow"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W_ = FRAME_W, H_ = FRAME_H, GW = 32, GH = 64, M_ = GW * GH, STEP = 33333;  // a cell is two LEDs by two, and there are thirty steps a second
constexpr int32_t LOW_[4] = {-256, 0, 0, 0}, HIGH_[4] = {512, 1536, 256, 256};
constexpr int32_t ONE = 512, FULL = 32767, SOUND = 369, PRESS = 133, TOP = 1024;  // the light in a cell when it is spread evenly and the most a cell takes, how fast a ripple goes and that times itself, and how fast light may go, 1024 for an LED in a step
constexpr int32_t PULL[4] = {940, 3010, 4700, 6270}, UNDER[4] = {83, 160, 160, 160}, OVER[4] = {128, 256, 269, 282};  // K1's: how hard the tank pulls, and how far below and above even the picture goes, 64 to a doubling
constexpr int32_t WRING[7] = {0, 14600, 29200, 45900, 64700, 87600, 114700};  // K2's, how far round the pull goes from the top of the tank to its foot, 65536 to a turn
constexpr int32_t ROOMS = 6;
constexpr int32_t PALE[18] = {0, 0, 0, 30, 4, 8, 118, 20, 26, 236, 78, 52, 255, 170, 130, 255, 244, 226}, GREEN[18] = {0, 0, 0, 0, 12, 14, 0, 48, 50, 0, 126, 116, 80, 215, 180, 230, 255, 235};  // from no light to the most there is

float weightK = 0.0f, twistK = 2.0f, shelvesK = 0.0f, followK = 0.06f;  // where the Lab opens them

struct Gas { int16_t h[M_], u[M_], v[M_]; };  // the light in a cell, and how fast it goes across and down
struct Side { int32_t h[36], u[36], v[36]; };                  // the light at one side of a wall between two cells, for a row of them
struct Flow { int32_t h[36], u[36], v[36]; };                  // and what goes through
static Gas pair_[2];
static int16_t sine[256];
static uint8_t pale[256][3], green[256][3];
static uint8_t lg[64], tone[1024];
static int32_t now_[4];
static int32_t toned_, us_, gx_, gy_, n_, side_, up_, lean_, held_, len_;
static bool first = true;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t least(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t most(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t size(int32_t v) { return v < 0 ? -v : v; }
static inline int32_t pick(const int32_t* stops, int32_t last, int32_t at) { const int32_t i = least(last, at >> 8); return stops[i] + (((stops[i + 1] - stops[i]) * (at - i * 256)) >> 8); }
static inline int32_t wave(int32_t a) { const int32_t i = (a >> 8) & 255, z = sine[i]; return z + (((sine[(i + 1) & 255] - z) * (a & 255)) >> 8); }  // 16384 for one

void setup() {
  toned_ = 9999, us_ = 0, gx_ = 0, gy_ = 0, n_ = 0, side_ = 0, up_ = 65, held_ = 0, len_ = 0, first = true;
  lean_ = (int32_t)(esp_random() & 65535u);
  for (int32_t g = 0; g < 2; g++) {  // it opens with the lights already heaped in two corners
    const auto deep = [g](int32_t i) { const int32_t w = g ? 94 - 2 * (i % GW) - (i >> 6) : 2 * (i % GW) + (i >> 6) + 1; return w * w * w; };
    int64_t all = 0;
    for (int32_t i = 0; i < M_; i++) all += deep(i);
    for (int32_t i = 0; i < M_; i++) pair_[g].h[i] = (int16_t)most(8, (int32_t)((int64_t)deep(i) * M_ * ONE / all)), pair_[g].u[i] = pair_[g].v[i] = 0;
  }
  int64_t x = 268435456, y = 0;
  for (int32_t i = 0; i < 256; i++) {  // a turn in 256 steps, by turning the last step on
    sine[i] = (int16_t)((y + 8192) >> 14);
    const int64_t u = (x * 16772163 - y * 411733) >> 24;
    y = (y * 16772163 + x * 411733) >> 24, x = u;
  }
  for (uint32_t i = 0; i < 64; i++) {  // logarithms to the base of two, by squaring
    lg[i] = 0;
    for (uint32_t b = 0, z = (64 + i) * 512; b < 6; b++) {
      z = (uint32_t)(((uint64_t)z * z) >> 15), lg[i] = (uint8_t)(lg[i] * 2);
      if (z >= 65536) z >>= 1, lg[i]++;
    }
  }
  for (int32_t i = 0; i < 256; i++) for (int32_t z = 0; z < 3; z++) {
    const int32_t at = i * 5, j = (at >> 8) * 3 + z, f = at & 255;
    pale[i][z] = (uint8_t)(PALE[j] + (((PALE[j + 3] - PALE[j]) * f) >> 8)), green[i][z] = (uint8_t)(GREEN[j] + (((GREEN[j + 3] - GREEN[j]) * f) >> 8));
  }
}

// How far the light falls or climbs within half a cell, taken from the gentler of its two sides, and level on a crest or in a hollow. No branch, for no chip could guess it
static inline int32_t slope(int32_t a, int32_t b) {
  const int32_t s = a >> 31, x = (a ^ s) - s, y = (b ^ s) - s, d = x - y, m = y + (d & (d >> 31));
  return (((m & ~(m >> 31)) >> 1) ^ s) - s;
}

// What goes through a row of walls, with r on the near side of them and l on the far side: the mean of the two, less a toll on how much they differ
template <int32_t n> static void through(const Side& __restrict r, const Side& __restrict l, Flow& __restrict f) {
  for (int32_t i = 0; i < n; i++) {
    const int32_t rh = r.h[i], ru = r.u[i], lh = l.h[i], lu = l.u[i];
    const int32_t s = ru >> 31, t = lu >> 31, x = (ru ^ s) - s, y = (lu ^ t) - t, d = x - y, k = x - (d & (d >> 31)) + SOUND;
    const int32_t ml = rh * ru, mr = lh * lu, g = (ml + mr - k * (lh - rh)) >> 1, a = ml >> 8, b = mr >> 8, w = g >> 31;
    f.h[i] = g >> 11, f.u[i] = ((a * ru + b * lu - k * (b - a)) >> 1) + (rh + lh) * PRESS * 2, f.v[i] = (g >> 8) * ((r.v[i] & ~w) | (l.v[i] & w));
  }
}
static inline void settle(int16_t& h, int16_t& u, int16_t& v, int32_t in, int32_t out, int32_t uin, int32_t uout, int32_t vin, int32_t vout) {
  const int32_t h0 = h, h1 = clip(h0 - out + in, 8, FULL), one = (1 << 30) / h1;
  u = (int16_t)clip((int32_t)(((int64_t)(h0 * u - ((uout - uin) >> 3)) * one + (1 << 29)) >> 30), -TOP, TOP), v = (int16_t)clip((int32_t)(((int64_t)(h0 * v - ((vout - vin) >> 3)) * one + (1 << 29)) >> 30), -TOP, TOP), h = (int16_t)h1;
}

static void across(int16_t* __restrict h, int16_t* __restrict u, int16_t* __restrict v) {
  int32_t a[36], b[36], c[36];
  static Side r, l;
  static Flow f;
  for (int32_t x = 0; x < GW; x++) a[x + 1] = h[x], b[x + 1] = u[x], c[x + 1] = v[x];
  a[0] = a[1], b[0] = -b[1], c[0] = c[1], a[GW + 1] = a[GW], b[GW + 1] = -b[GW], c[GW + 1] = c[GW];  // a wall is a mirror
  for (int32_t x = 0; x < GW; x++) { const int32_t s = slope(a[x + 1] - a[x], a[x + 2] - a[x + 1]); l.h[x] = a[x + 1] - s, r.h[x + 1] = a[x + 1] + s; }
  for (int32_t x = 0; x < GW; x++) { const int32_t s = slope(b[x + 1] - b[x], b[x + 2] - b[x + 1]); l.u[x] = b[x + 1] - s, r.u[x + 1] = b[x + 1] + s; }
  for (int32_t x = 0; x < GW; x++) { const int32_t s = slope(c[x + 1] - c[x], c[x + 2] - c[x + 1]); l.v[x] = c[x + 1] - s, r.v[x + 1] = c[x + 1] + s; }
  r.h[0] = l.h[0], r.u[0] = -l.u[0], r.v[0] = l.v[0], l.h[GW] = r.h[GW], l.u[GW] = -r.u[GW], l.v[GW] = r.v[GW];
  through<36>(r, l, f);
  for (int32_t x = 0; x < GW; x++) settle(h[x], u[x], v[x], f.h[x], f.h[x + 1], f.u[x], f.u[x + 1], f.v[x], f.v[x + 1]);
}

static inline bool shut(int32_t k, int32_t x) { return !k || (k & 1 ? x < len_ : x >= GW - len_); }  // 0 is the top or the foot of the tank
static inline int32_t shelf(int32_t k) { return (k * GH) / ROOMS; }

static inline int32_t wallAt(int32_t y) {  // -1 where nothing is
  if (y == 0 || y == GH) return 0;
  if (len_) for (int32_t k = 1; k < ROOMS; k++) if (shelf(k) == y) return k;
  return -1;
}
static void mirror(const Side& s, Side& m) { for (int32_t x = 0; x < GW; x++) m.h[x] = s.h[x], m.u[x] = -s.u[x], m.v[x] = s.v[x]; }

// The same down the tank, a row at a time and every column of it at once. Here v is the way along, and a shelf is a wall for some of the columns
static void down(int16_t* h, int16_t* u, int16_t* v) {
  static Side side_a, side_b, l, m;
  static Flow flow_a, flow_b, f;
  Side *before = &side_a, *r = &side_b;  // the row before, and this one
  Flow *in = &flow_a, *out = &flow_b;     // what came in over a row of cells, and what goes out under it
  static int16_t bent[2][3][GW];  // the row above and the row below as the light sees them where a wall is in the way
  for (int32_t y = 0; y <= GH; y++) {
    int16_t *const ch = h + y * GW, *const cu = u + y * GW, *const cv = v + y * GW;
    if (y < GH) {
      const int16_t* side[2][3] = {{ch - GW, cu - GW, cv - GW}, {ch + GW, cu + GW, cv + GW}};
      for (int32_t z = 0; z < 2; z++) {
        const int32_t e = wallAt(y + z);
        if (e < 0) continue;
        for (int32_t x = 0; x < GW; x++) { const bool w = shut(e, x); bent[z][0][x] = w ? ch[x] : side[z][0][x], bent[z][1][x] = w ? cu[x] : side[z][1][x], bent[z][2][x] = w ? (int16_t)-cv[x] : side[z][2][x]; }
        for (int32_t i = 0; i < 3; i++) side[z][i] = bent[z][i];
      }
      const int16_t *const ah = side[0][0], *const au = side[0][1], *const av = side[0][2], *const bh = side[1][0], *const bu = side[1][1], *const bv = side[1][2];
      for (int32_t x = 0; x < GW; x++) { const int32_t c = ch[x], s = slope(c - ah[x], bh[x] - c); l.h[x] = c - s, r->h[x] = c + s; }
      for (int32_t x = 0; x < GW; x++) { const int32_t c = cv[x], s = slope(c - av[x], bv[x] - c); l.u[x] = c - s, r->u[x] = c + s; }
      for (int32_t x = 0; x < GW; x++) { const int32_t c = cu[x], s = slope(c - au[x], bu[x] - c); l.v[x] = c - s, r->v[x] = c + s; }
    }
    const int32_t e = wallAt(y);
    if (y && y < GH) through<GW>(*before, l, *out);
    if (e >= 0 && y) {
      mirror(*before, m), through<GW>(*before, m, f);
      for (int32_t x = 0; x < GW; x++) if (shut(e, x)) out->h[x] = f.h[x], out->u[x] = f.u[x], out->v[x] = f.v[x];
    }
    if (y) for (int32_t x = 0; x < GW; x++) settle(ch[x - GW], cv[x - GW], cu[x - GW], in->h[x], out->h[x], in->u[x], out->u[x], in->v[x], out->v[x]);
    if (e >= 0 && y < GH) {
      mirror(l, m), through<GW>(m, l, f);
      for (int32_t x = 0; x < GW; x++) if (shut(e, x)) out->h[x] = f.h[x], out->u[x] = f.u[x], out->v[x] = f.v[x];
    }
    Flow* const flow = in;
    Side* const side = before;
    in = out, out = flow, before = r, r = side;
  }
}

// The pull of the tank on a row of cells, and how much light there is in it
static int32_t urge(const int16_t* __restrict h, int16_t* __restrict u, int16_t* __restrict v, int32_t ax, int32_t ay, int32_t hold, int32_t seed) {
  int32_t all = 0;
  for (int32_t x = 0; x < GW; x++) {
    const int32_t p = u[x], q = v[x], dice = (x * 37 + seed) & 255;  // rounded down as often as up
    u[x] = (int16_t)clip(p + ((ax - (2 * x - 31) * hold + dice + (((q - p) * 557) >> 8)) >> 8), -TOP, TOP), v[x] = (int16_t)clip(q + ((ay + dice - (((p + q) * 557) >> 8)) >> 8), -TOP, TOP), all += h[x];
  }
  return all;
}

static void step(const int32_t* want) {
  for (int32_t i = 0; i < 4; i++) now_[i] += clip(want[i] - now_[i], -48, 48);
  n_ = (n_ + 1) & 65535, side_ = (side_ + 1) % 234, up_ = (up_ + 1) % 374, lean_ = (lean_ + 33) & 65535;
  if (held_) held_--;
  const int32_t pull = held_ ? 0 : pick(PULL, 2, now_[0] + 256), way = 8192 + (wave(lean_) >> 3), wring = pick(WRING, 7 - 2, now_[1]), foe = now_[3] * 2 - 256;
  const int32_t tx = ((side_ < 117 ? 1 : -1) * pull * wave(way + 16384)) >> 14, ty = ((up_ < 187 ? 1 : -1) * pull * wave(way)) >> 14;
  gx_ += ((tx - gx_) * 18) >> 8, gy_ += ((ty - gy_) * 18) >> 8;
  len_ = (now_[2] * 27 + 128) >> 8;
  for (int32_t g = 0; g < 2; g++) {
    int16_t *const h = pair_[g].h, *const u = pair_[g].u, *const v = pair_[g].v;
    const int32_t hold = held_ ? (g ? -270 : 354) : 0, mul = g ? foe : 256;
    int32_t all = -M_ * ONE;
    for (int32_t r = 0; r < GH; r++) {
      const int32_t a = ((2 * r - 63) * wring) >> 7, c = wave(a + 16384), n = wave(a);
      const int32_t ax = (((gx_ * c - gy_ * n) >> 14) * mul) >> 8, ay = ((((gx_ * n + gy_ * c) >> 14) * mul) >> 8) - (2 * r - 63) * hold;
      all += urge(h + r * GW, u + r * GW, v + r * GW, ax, ay, hold, r * 91 + n_ * 53);
    }
    if (size(all) > M_) for (int32_t i = 0; i < M_; i++) h[i] = (int16_t)clip(h[i] + (all > 0 ? -1 : 1), 8, FULL);  // what rounding has made or lost is put right, a grain to a cell
    for (int32_t r = 0; r < GH; r++) across(h + r * GW, u + r * GW, v + r * GW);
    down(h, u, v);
  }
}

void update(float dt, const InputFrame& input) {
  float* const knob[4] = {&weightK, &twistK, &shelvesK, &followK};
  int32_t want[4];
  for (int i = 0; i < 4; i++) {
    const float low = LOW_[i] / 256.0f, high = HIGH_[i] / 256.0f;
    PFParams::apply(input, i, knob[i], low, high, (high - low) / 48.0f);
    want[i] = clip(PFMath::ifloor(*knob[i] * 256.0f + 0.5f), LOW_[i], HIGH_[i]);
    if (first) now_[i] = want[i];
  }
  if (first) for (int32_t i = 0; i < 24; i++) step(want);
  first = false;
  if (input.btnPressed[0]) held_ = 45;
  us_ += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  while (us_ >= STEP) us_ -= STEP, step(want);
  if (now_[0] != toned_) {
    const int32_t under = pick(UNDER, 2, now_[0] + 256), over = pick(OVER, 2, now_[0] + 256);
    toned_ = now_[0];
    for (int32_t i = 0; i < 1024; i++) tone[i] = (uint8_t)clip(((i - 576 + under) * 255) / (under + over), 0, 255);
  }
}

static void look(const int16_t* __restrict h, uint8_t* __restrict see) {
  for (int32_t x = 0; x < GW; x++) { const uint32_t v = (uint32_t)h[x]; const int32_t e = 31 - __builtin_clz(v); see[x] = tone[e * 64 + lg[((v << (15 - e)) >> 9) & 63]]; }
}
// Two rows of LEDs' worth of one light between its cells: 3 parts of the nearer to 1 of the farther, both ways
static void blend(const uint8_t* __restrict near, const uint8_t* __restrict far, uint8_t* __restrict out) {
  int16_t m[GW + 2];
  for (int32_t x = 0; x < GW; x++) m[x + 1] = (int16_t)(3 * near[x] + far[x]);
  m[0] = m[1], m[GW + 1] = m[GW];
  for (int32_t x = 0; x < GW; x++) out[2 * x] = (uint8_t)((3 * m[x + 1] + m[x]) >> 4), out[2 * x + 1] = (uint8_t)((3 * m[x + 1] + m[x + 2]) >> 4);
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  uint8_t see[2][3][GW], lit[2][W_], far[GW];  // three rows of cells at a time
  for (int32_t g = 0; g < 2; g++) for (int32_t z = 0; z < 2; z++) look(pair_[g].h + z * GW, see[g][z]);
  for (int32_t y = 0; y < H_; y++) {
    const int32_t r = y >> 1, to = clip(r + (y & 1 ? 1 : -1), 0, GH - 1), e = to == r ? -1 : wallAt(most(r, to));
    if (y & 1 && to > 1) for (int32_t g = 0; g < 2; g++) look(pair_[g].h + to * GW, see[g][to % 3]);
    for (int32_t g = 0; g < 2; g++) {
      const uint8_t *const a = see[g][r % 3], *b = see[g][to % 3];
      if (e > 0) { for (int32_t x = 0; x < GW; x++) far[x] = shut(e, x) ? a[x] : b[x]; b = far; }  // light does not show through a shelf
      blend(a, b, lit[g]);
    }
    for (int32_t x = 0; x < W_; x++) {
      const uint8_t *const p = pale[lit[0][x]], *const q = green[lit[1][x]];
      PFCanvas::setPixel(x, y, (uint8_t)least(255, p[0] + q[0]), (uint8_t)least(255, p[1] + q[1]), (uint8_t)least(255, p[2] + q[2]));
    }
  }
  PFCanvas::present();
}
}  // namespace JumpCondition
