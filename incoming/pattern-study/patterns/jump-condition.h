// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Jump Condition
// Author:  patternflow-lab
// Lineage: original, pattern round 773, sheet 775. What a front has to carry across itself is William Rankine's rule of 1870 and Pierre-Henri Hugoniot's of 1887, the slopes inside a cell are Bram van Leer's of 1979, and the toll at every wall between two cells is Vladimir Rusanov's of 1961. K1 shows what August Toepler's schlieren pictures of 1864 show, and K4 what Ludwig Zehnder's interferometer of 1891 does
// Twin:    incoming/pattern-study/patterns/jump-condition.js (the JavaScript is the source of truth)
//
// The device's copy of Jump Condition, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. A step comes thirty times a second. It takes both lights through 2048
// cells, first across the tank and then down it, a whole row at a time and with
// no branch, and each cell costs one division each way. The drawing is about a
// third of a frame. That is estimated at 11.4 ms on the board, from the time a
// PC takes.
//
// Only the knobs are floats, and libm is never called. The lights are 24 KB, the
// walls between their cells 2 KB and the tables 4 KB.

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
const char* const KNOB_LABELS[4] = {"Fronts", "Lean", "Reeds", "Fringes"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W_ = FRAME_W, H_ = FRAME_H, GW = 32, GH = 64, M_ = GW * GH, STEP = 33333;  // a cell is two LEDs by two, and there are thirty steps a second
constexpr int32_t LOW_[4] = {0, 0, 0, 0}, HIGH_[4] = {256, 1536, 256, 256}, HASTE[4] = {5, 16, 6, 4};  // a knob is followed no faster than HASTE in a step, so that a hand in a hurry does not make the panel flicker
constexpr int32_t ONE = 512, FULL = 32767, SOUND = 369, PRESS = 133, TOP = 1024;  // the light in a cell when it is spread evenly and the most a cell takes, how fast a ripple goes and that times itself, and how fast light may go, 1024 for an LED in a step
constexpr int32_t PULL = 3010, WRING = 29200, UNDER = 160, OVER = 256;  // how hard the tank pulls, how far round the pull goes from its top to its foot, 65536 to a turn, and how far below and above even the picture goes, 64 to a doubling
constexpr int32_t LEAN[7] = {0, 70, 130, 220, 350, 540, 800}, REED = 5, EDGE = 5, COUNT = 1430, WAIT = 105;  // how far a row slides for each row further from the middle, 256 to an LED, how much of the tank a rib gathers in, how bright a front is, how close the fringes get, and for how many steps after a tap they stay away
constexpr int32_t RED[18] = {0, 0, 0, 30, 4, 8, 118, 20, 26, 236, 78, 52, 255, 170, 130, 255, 244, 226}, TEAL[18] = {0, 0, 0, 0, 12, 14, 0, 48, 50, 0, 126, 116, 80, 215, 180, 230, 255, 235};  // from no light to the most there is

float frontsK = 0.0f, leanK = 2.0f, reedsK = 0.0f, fringesK = 0.06f;  // where the Lab opens them

struct Gas { int16_t h[M_], u[M_], v[M_]; };  // the light in a cell, and how fast it goes across and down
struct Side { int32_t h[36], u[36], v[36]; };                  // the light at one side of a wall between two cells, for a row of them
struct Flow { int32_t h[36], u[36], v[36]; };                  // and what goes through
static Gas pair_[2];
static Side near_[2], beyond_;
static Flow flow_[2];
static int16_t sine[256];
static uint32_t red[256], teal[256];  // three colours to a number, ten bits apart
static uint8_t lg[64], tone[1024];
static int32_t now_[4];
static int32_t cut_, calm_, wait_, us_, gx_, gy_, n_, side_, up_, lean_, held_;
static bool first = true;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t least(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t most(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t size(int32_t v) { return v < 0 ? -v : v; }
static inline int32_t pick(const int32_t* stops, int32_t last, int32_t at) { const int32_t i = least(last, at >> 8); return stops[i] + (((stops[i + 1] - stops[i]) * (at - i * 256)) >> 8); }
static inline int32_t wave(int32_t a) { const int32_t i = (a >> 8) & 255, z = sine[i]; return z + (((sine[(i + 1) & 255] - z) * (a & 255)) >> 8); }  // 16384 for one

void setup() {
  cut_ = -1, calm_ = 256, wait_ = 0, us_ = 0, gx_ = 0, gy_ = 0, n_ = 0, side_ = 0, up_ = 65, held_ = 0, first = true;
  lean_ = (int32_t)(esp_random() & 65535u);
  for (int32_t g = 0; g < 2; g++) {  // it opens with the lights already heaped in two corners and on their way out of them
    const auto deep = [g](int32_t i) { const int32_t w = g ? 94 - 2 * (i % GW) - (i >> 6) : 2 * (i % GW) + (i >> 6) + 1; return w * w * w; };
    int64_t all = 0;
    for (int32_t i = 0; i < M_; i++) all += deep(i);
    for (int32_t i = 0; i < M_; i++) pair_[g].h[i] = (int16_t)most(8, (int32_t)((int64_t)deep(i) * M_ * ONE / all)), pair_[g].u[i] = g ? 300 : -300, pair_[g].v[i] = g ? -300 : 300;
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
  for (int32_t i = 0; i < 1024; i++) tone[i] = (uint8_t)clip(((i - 576 + UNDER) * 255) / (UNDER + OVER), 0, 255);
}

static inline int32_t tint() { return (now_[0] * 512 + now_[3]) * 512 + calm_; }
// The colours, with K4's dark lines across them. The lines lift while a tap or a hand in a hurry has the light rushing about, for they would flicker, and there are fewer of them across bare fronts
static void paint() {
  const int32_t k = now_[3], turn = 240 + ((k * COUNT * (256 - ((now_[0] * 3) >> 2))) >> 16), bite = (clip((k - 16) * 14, 0, 256) * calm_) >> 8;
  cut_ = tint();
  for (int32_t i = 0; i < 256; i++) {
    const int32_t at = i * 5, f = at & 255, left = 256 - ((bite * (16384 + wave(16384 + i * turn))) >> 15);
    red[i] = teal[i] = 0;
    for (int32_t z = 0; z < 3; z++) {
      const int32_t j = (at >> 8) * 3 + z;
      red[i] |= (uint32_t)(((RED[j] + (((RED[j + 3] - RED[j]) * f) >> 8)) * left) >> 8) << (z * 10), teal[i] |= (uint32_t)(((TEAL[j] + (((TEAL[j + 3] - TEAL[j]) * f) >> 8)) * left) >> 8) << (z * 10);
    }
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
  Side &r = near_[0], &l = beyond_;
  Flow &f = flow_[0];
  for (int32_t x = 0; x < GW; x++) a[x + 1] = h[x], b[x + 1] = u[x], c[x + 1] = v[x];
  a[0] = a[1], b[0] = -b[1], c[0] = c[1], a[GW + 1] = a[GW], b[GW + 1] = -b[GW], c[GW + 1] = c[GW];  // a wall is a mirror
  for (int32_t x = 0; x < GW; x++) { const int32_t s = slope(a[x + 1] - a[x], a[x + 2] - a[x + 1]); l.h[x] = a[x + 1] - s, r.h[x + 1] = a[x + 1] + s; }
  for (int32_t x = 0; x < GW; x++) { const int32_t s = slope(b[x + 1] - b[x], b[x + 2] - b[x + 1]); l.u[x] = b[x + 1] - s, r.u[x + 1] = b[x + 1] + s; }
  for (int32_t x = 0; x < GW; x++) { const int32_t s = slope(c[x + 1] - c[x], c[x + 2] - c[x + 1]); l.v[x] = c[x + 1] - s, r.v[x + 1] = c[x + 1] + s; }
  r.h[0] = l.h[0], r.u[0] = -l.u[0], r.v[0] = l.v[0], l.h[GW] = r.h[GW], l.u[GW] = -r.u[GW], l.v[GW] = r.v[GW];
  through<36>(r, l, f);
  for (int32_t x = 0; x < GW; x++) settle(h[x], u[x], v[x], f.h[x], f.h[x + 1], f.u[x], f.u[x + 1], f.v[x], f.v[x + 1]);
}

// The same down the tank, a row at a time and every column of it at once. Here v is the way along
static void down(int16_t* h, int16_t* u, int16_t* v) {
  Side *before = &near_[0], *r = &near_[1], &l = beyond_;  // the row before, and this one
  Flow *in = &flow_[0], *out = &flow_[1];                  // what came in over a row of cells, and what goes out under it
  int16_t back[GW];                                        // the row beyond a wall, which is the row before it coming back
  for (int32_t y = 0; y <= GH; y++) {
    int16_t *const ch = h + y * GW, *const cu = u + y * GW, *const cv = v + y * GW;
    if (y < GH) {
      if (y == 0 || y == GH - 1) for (int32_t x = 0; x < GW; x++) back[x] = (int16_t)-cv[x];
      const int32_t up = y ? -GW : 0, low = y < GH - 1 ? GW : 0;
      const int16_t *const ah = ch + up, *const au = cu + up, *const av = y ? cv - GW : back, *const bh = ch + low, *const bu = cu + low, *const bv = low ? cv + GW : back;
      for (int32_t x = 0; x < GW; x++) { const int32_t c = ch[x], s = slope(c - ah[x], bh[x] - c); l.h[x] = c - s, r->h[x] = c + s; }
      for (int32_t x = 0; x < GW; x++) { const int32_t c = cv[x], s = slope(c - av[x], bv[x] - c); l.u[x] = c - s, r->u[x] = c + s; }
      for (int32_t x = 0; x < GW; x++) { const int32_t c = cu[x], s = slope(c - au[x], bu[x] - c); l.v[x] = c - s, r->v[x] = c + s; }
      if (!y) for (int32_t x = 0; x < GW; x++) before->h[x] = l.h[x], before->u[x] = -l.u[x], before->v[x] = l.v[x];
    } else for (int32_t x = 0; x < GW; x++) l.h[x] = before->h[x], l.u[x] = -before->u[x], l.v[x] = before->v[x];
    through<GW>(*before, l, *out);
    if (y) for (int32_t x = 0; x < GW; x++) settle(ch[x - GW], cv[x - GW], cu[x - GW], in->h[x], out->h[x], in->u[x], out->u[x], in->v[x], out->v[x]);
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
  int32_t hands = 0;  // how many of the first three are being turned, for they share the haste
  for (int32_t i = 0; i < 3; i++) if (want[i] != now_[i]) hands++;
  for (int32_t i = 0; i < 4; i++) {
    const int32_t limit = i < 3 && hands > 1 ? HASTE[i] / hands : HASTE[i], by = clip(want[i] - now_[i], -limit, limit);
    now_[i] += by;
    if (i < 3 && size(by) * 8 >= limit * 7) wait_ = most(wait_, 12);
  }
  n_ = (n_ + 1) & 65535, side_ = (side_ + 1) % 234, up_ = (up_ + 1) % 374, lean_ = (lean_ + 33) & 65535;
  if (held_) held_--;
  if (wait_) wait_--, calm_ = most(0, calm_ - 32);
  else calm_ = least(256, calm_ + 4);
  const int32_t pull = held_ ? 0 : PULL, way = 8192 + (wave(lean_) >> 3);
  const int32_t tx = ((side_ < 117 ? 1 : -1) * pull * wave(way + 16384)) >> 14, ty = ((up_ < 187 ? 1 : -1) * pull * wave(way)) >> 14;
  gx_ += ((tx - gx_) * 18) >> 8, gy_ += ((ty - gy_) * 18) >> 8;
  for (int32_t g = 0; g < 2; g++) {
    int16_t *const h = pair_[g].h, *const u = pair_[g].u, *const v = pair_[g].v;
    const int32_t hold = held_ ? (g ? -270 : 354) : 0;
    int32_t all = -M_ * ONE;
    for (int32_t r = 0; r < GH; r++) {
      const int32_t a = ((2 * r - 63) * WRING) >> 7, c = wave(a + 16384), n = wave(a), sx = (gx_ * c - gy_ * n) >> 14, sy = (gx_ * n + gy_ * c) >> 14;
      const int32_t ax = g ? -sx : sx, ay = (g ? -sy : sy) - (2 * r - 63) * hold;
      all += urge(h + r * GW, u + r * GW, v + r * GW, ax, ay, hold, r * 91 + n_ * 53);
    }
    if (size(all) > M_) for (int32_t i = 0; i < M_; i++) h[i] = (int16_t)clip(h[i] + (all > 0 ? -1 : 1), 8, FULL);  // what rounding has made or lost is put right, a grain to a cell
    for (int32_t r = 0; r < GH; r++) across(h + r * GW, u + r * GW, v + r * GW);
    down(h, u, v);
  }
}

void update(float dt, const InputFrame& input) {
  float* const knob[4] = {&frontsK, &leanK, &reedsK, &fringesK};
  int32_t want[4];
  for (int i = 0; i < 4; i++) {
    const float low = LOW_[i] / 256.0f, high = HIGH_[i] / 256.0f;
    PFParams::apply(input, i, knob[i], low, high, (high - low) / 48.0f);
    want[i] = clip(PFMath::ifloor(*knob[i] * 256.0f + 0.5f), LOW_[i], HIGH_[i]);
    if (first) now_[i] = want[i];
  }
  if (first) for (int32_t i = 0; i < 24; i++) step(want);
  first = false;
  if (input.btnPressed[0]) held_ = 45, wait_ = WAIT;
  us_ += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  while (us_ >= STEP) us_ -= STEP, step(want);
  if (tint() != cut_) paint();
}

static void look(const int16_t* __restrict h, uint8_t* __restrict see) {
  for (int32_t x = 0; x < GW; x++) { const uint32_t v = (uint32_t)h[x]; const int32_t e = 31 - __builtin_clz(v); see[x] = tone[e * 64 + lg[((v << (15 - e)) >> 9) & 63]]; }
}
// A front is where the light changes from one side of a cell to the other. The row comes out as wide as the panel, 3 parts of the nearer cell to 1 of the farther
static void edges(const uint8_t* __restrict up, const uint8_t* __restrict see, const uint8_t* __restrict low, int16_t* __restrict out, int32_t k) {
  const int16_t left = (int16_t)(256 - k), keen = (int16_t)least(256, k * 3);  // the fronts are all there by a third of the way, and the light between them goes last
  int16_t m[GW + 2], lit[GW + 2];
  for (int32_t x = 0; x < GW; x++) m[x + 1] = see[x];
  m[0] = m[1], m[GW + 1] = m[GW];
  for (int32_t x = 0; x < GW; x++) {
    const int16_t p = (int16_t)(m[x + 2] - m[x]), q = (int16_t)(low[x] - up[x]), a = (int16_t)(p < 0 ? -p : p), b = (int16_t)(q < 0 ? -q : q);
    const int16_t e = (int16_t)((int16_t)(((a > b ? a : b) + ((a > b ? b : a) >> 1)) * EDGE) >> 1);
    const uint16_t f = (uint16_t)((uint16_t)((e > 255 ? 255 : e) * keen) >> 8), s = (uint16_t)((uint16_t)(m[x + 1] * left) >> 8);
    lit[x + 1] = (int16_t)(s + f > 255 ? 255 : s + f);
  }
  lit[0] = lit[1], lit[GW + 1] = lit[GW];
  for (int32_t x = 0; x < GW; x++) out[2 * x] = (int16_t)(3 * lit[x + 1] + lit[x]), out[2 * x + 1] = (int16_t)(3 * lit[x + 1] + lit[x + 2]);
}
// A row of LEDs between two rows of cells, the same three to one
static void blend(const int16_t* __restrict near, const int16_t* __restrict far, uint8_t* __restrict out) {
  for (int32_t x = 0; x < W_; x++) out[x] = (uint8_t)((3 * near[x] + far[x]) >> 4);
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  uint8_t see[2][4][GW], line[2][W_];  // the four rows of cells last looked at, and the fronts in them
  int16_t lit[2][4][W_];
  const int32_t lean = pick(LEAN, 7 - 2, now_[1]);
  int32_t rib[W_];
  for (int32_t i = 0; i < W_; i++) rib[i] = i + (((2 * (i & 7) - 7) * now_[2] * REED) >> 9);
  for (int32_t g = 0; g < 2; g++) look(pair_[g].h, see[g][0]), look(pair_[g].h + GW, see[g][1]), edges(see[g][0], see[g][0], see[g][1], lit[g][0], now_[0]);
  for (int32_t y = 0; y < H_; y++) {
    const int32_t r = y >> 1, slid = 1280 + (((2 * y - 127) * lean) >> 9), to = clip(r + (y & 1 ? 1 : -1), 0, GH - 1);
    for (int32_t g = 0; g < 2; g++) {
      if (to > r) {
        if (to < GH - 1) look(pair_[g].h + (to + 1) * GW, see[g][(to + 1) & 3]);
        edges(see[g][r & 3], see[g][to & 3], see[g][least(to + 1, GH - 1) & 3], lit[g][to & 3], now_[0]);
      }
      blend(lit[g][r & 3], lit[g][to & 3], line[g]);
    }
    for (int32_t at = 0; at < W_; at++) {
      const int32_t t = (slid + rib[at]) & 127, x = t < W_ ? t : 127 - t;  // what slides out at one side comes back in, as if off a mirror
      const uint32_t all = red[line[0][x]] + teal[line[1][x]], over = all & 0x10040100u, c = all | (over - (over >> 8));
      PFCanvas::setPixel(at, y, (uint8_t)c, (uint8_t)(c >> 10), (uint8_t)(c >> 20));
    }
  }
  PFCanvas::present();
}
}  // namespace JumpCondition
