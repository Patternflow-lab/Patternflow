// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Newest Vertex
// Author:  patternflow-lab
// Lineage: original, pattern round 775, sheet 777. Cutting a triangle in two from its newest corner is E. G. Sewell's of 1972 and W. F. Mitchell's, for working out a sum finely only where it is needed (from memory)
// Twin:    incoming/pattern-study/patterns/newest-vertex.js (the JavaScript is the source of truth)
//
// The device's copy of Newest Vertex, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. The triangles are worked out afresh, from two that are bigger than the
// panel, for sixteen rows of it at a time. Each one knows which LEDs of each
// row it has, so cutting it in two takes one division, and no LED is looked at
// until its triangle is cut no further. A frame does as many of the eight bands
// as it has time for, going by what each took the last time, and begins the
// next one where it stopped. Where the knobs open that is about five of them.
// A band that waited goes that much farther toward its new light.
//
// Only the knobs are floats, and libm is never called. What is kept is how
// bright and how hot each LED is, 16 KB, a colour for every pair of the two,
// 6 KB, and the rows of the triangles being cut.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace NewestVertex {
const char* NAME = "Newest Vertex";
const char* const KNOB_LABELS[4] = {"Crack", "Reach", "Cut", "Face"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

// Sixty steps a second, how many parts an LED is measured in, the side of the
// square the first two triangles make, how many rows are done at a time, how
// much work a frame takes on, how much of it goes to the LEDs of one band, and
// how few LEDs a triangle has that is cut no further.
constexpr int32_t W_ = FRAME_W, H_ = FRAME_H, STEP = 16667, ONE = 64, SIDE = 16384, BAND = 16, SHARE = 14000, LOOK = 900, FEW = 4;
// Where in that square the panel is, twice the least a triangle has to cover to
// be cut, how much more that is when K3 is down, how near the crack it then
// stays whole, how far from the crack the heat is half gone, how much light
// lies along the long side, how much more at the newest corner, how
// much more there is right in the crack, and how thin a
// triangle may get before that is held.
constexpr int32_t AT[2] = {40, 72}, SMALL = 140000, HEAL = 600, WHOLE = 2600, DUSK = 1400, LONG = 1800, RISE = 240, CORE = 130, THIN = 40;
// K1's stops: how far the crack is from the middle it bends round, how far that
// middle is from where the crack wanders, how far apart two cracks are, and how
// far apart the ones across them. K2's: how far off the crack a triangle is cut, 256 for
// as far as its long side. K4's below the middle: how thick a wire is, 4096 to
// an LED, and above it how close together the stripes are, 256 for two LEDs.
constexpr int32_t ROUND[9] = {0, 1000, 2200, 3400, 4900, 5600, 6400, 7400, 8600}, AWAY[9] = {0, 0, 0, 1400, 4900, 5600, 6400, 7400, 8600};
constexpr int32_t APART[5] = {7600, 5200, 4200, 3500, 2900}, ACROSS[3] = {9000, 5200, 3000};
constexpr int32_t REACH[5] = {30, 120, 210, 360, 720}, THICK[5] = {5600, 12000, 20000, 33000, 100000}, RULE[5] = {36, 58, 96, 160, 256};
// Where the slow turns begin, 65536 to a turn, and how far they go in a step.
// How far the crack wanders from the middle of the panel, how far K1 turns it
// as well, how far off the middle K3 cuts at the most and where it opens, how fast the two a tap sends out go,
// and where they are gone.
constexpr int32_t START[4] = {10400, 20800, 9600, 52000}, PACE[4] = {71, 85, 40, 52}, ROAM[2] = {1300, 2700}, SWING = 26, SKEW = 72, LEAN = 20, WALK = 64, GONE = 1048576;
constexpr int32_t LOW_[4] = {-256, 0, -256, -256}, HIGH_[4] = {256, 1024, 256, 256}, FAST[4] = {12, 24, 12, 12};  // the knobs' ends, 256 to one, and the most each goes in a step
constexpr int32_t FADE[17] = {0, 32, 60, 84, 106, 125, 141, 155, 168, 179, 189, 197, 204, 211, 217, 221, 226};  // how much of the way an LED goes to its new light in so many steps, 256 for all of it
constexpr int32_t INK[45] = {
  20, 0, 50, 120, 30, 220, 200, 120, 255, 238, 206, 255, 254, 250, 255,  // in the crack, from no light to all of it
  6, 4, 24, 40, 22, 70, 100, 62, 96, 170, 120, 84, 224, 180, 104,  // near it
  4, 14, 10, 18, 52, 26, 66, 112, 36, 154, 162, 44, 222, 200, 88};  // and far from it

float crackK = 0.0f, reachK = 2.0f, cutK = 0.0f, faceK = 0.06f;  // where the Lab opens them

static uint8_t lit[W_ * H_], hot[W_ * H_], ink[32 * 64][3], left_[640], right_[640];
static int32_t sine[256], k_[4], turns[4], seen[8], cost[8], us_ = 0, now_ = 0, band = 0, out_ = 0;
static int32_t reach, bend, apart, across, ox, oy, ux, uy, hx, hy, lx, ly, skew, heal, small_, core, wire, thick, hatch, deepest, rule, slow, spent;  // the frame being drawn
static bool first_ = true;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t least(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t most(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t size_(int32_t v) { return v < 0 ? -v : v; }
static inline int32_t sign(int32_t v) { return v > 0 ? 1 : v < 0 ? -1 : 0; }
template <int N> static int32_t pick(const int32_t (&t)[N], int32_t at, int32_t bits) {
  const int32_t i = least(N - 2, at >> bits);
  return t[i] + (((t[i + 1] - t[i]) * (at - (i << bits))) >> bits);
}
static int32_t wave(int32_t a) {  // 16384 for one
  const int32_t i = (a >> 8) & 255, z = sine[i];
  return z + (((sine[(i + 1) & 255] - z) * (a & 255)) >> 8);
}
static inline int32_t far_(int32_t x, int32_t y) {  // how long a step is, within a quarter of a hundredth
  x = size_(x), y = size_(y);
  const int32_t r = most(x, y) + ((least(x, y) * 3) >> 3);
  return r ? (r + (int32_t)((uint32_t)(x * x + y * y) / (uint32_t)r)) >> 1 : 0;
}

void setup() {
  int64_t x = 268435456, y = 0;
  for (int32_t i = 0; i < 256; i++) {  // a turn in 256 steps, by turning the last step on
    sine[i] = (int32_t)((y + 8192) >> 14);
    const int64_t u = (x * 16772163 - y * 411733) >> 24;
    y = (y * 16772163 + x * 411733) >> 24, x = u;
  }
  for (int32_t f = 0; f < 32; f++) for (int32_t v = 0; v < 64; v++) for (int32_t z = 0; z < 3; z++) {
    const int32_t g = f * 8, m = least(1, g >> 7), p = g - (m << 7), q = v * 4, j = least(3, q >> 6), e = q - (j << 6);
    int32_t at[2];
    for (int32_t r = 0; r < 2; r++) at[r] = (INK[((m + r) * 5 + j) * 3 + z] * (64 - e) + INK[((m + r) * 5 + j + 1) * 3 + z] * e) >> 6;
    ink[f * 64 + v][z] = (uint8_t)((at[0] * (128 - p) + at[1] * p) >> 7);
  }
  memset(lit, 0, sizeof lit);
  memset(hot, 0, sizeof hot);
  for (int32_t i = 0; i < 8; i++) seen[i] = 0, cost[i] = 0;
  for (int32_t i = 0; i < 4; i++) k_[i] = 0, turns[i] = START[i];
  us_ = 0, now_ = 0, band = 0, out_ = GONE, first_ = true;
}

void update(float dt, const InputFrame& input) {
  float* const knob[4] = {&crackK, &reachK, &cutK, &faceK};
  int32_t want[4];
  for (int i = 0; i < 4; i++) {
    const float low = LOW_[i] / 256.0f, high = HIGH_[i] / 256.0f;
    PFParams::apply(input, i, knob[i], low, high, (high - low) / 48.0f);
    want[i] = clip(PFMath::ifloor(*knob[i] * 256.0f + 0.5f), LOW_[i], HIGH_[i]);
    if (first_) k_[i] = want[i];
  }
  if (input.btnPressed[0]) out_ = 0;
  us_ += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  while (us_ >= STEP) {
    us_ -= STEP, now_ = (now_ + 1) & 65535;
    for (int32_t i = 0; i < 4; i++) { const int32_t d = want[i] - k_[i], e = d / 6; k_[i] += clip(e ? e : sign(d), -FAST[i], FAST[i]); }
    for (int32_t i = 0; i < 4; i++) turns[i] = (turns[i] + PACE[i]) & 65535;
    if (out_ < GONE) out_ += WALK;
  }
}

// How far a place is from the nearest crack
static int32_t near_(int32_t x, int32_t y) {
  int32_t r = far_(x - hx, y - hy) - bend;
  if (apart) {
    r %= apart;
    if (r < 0) r += apart;
    if (r * 2 > apart) r = apart - r;
  }
  r = size_(r);
  if (across) {
    int32_t q = (((y - oy) * ux - (x - ox) * uy) >> 14) % across;
    if (q < 0) q += across;
    r = least(r, size_(q - (across >> 1)));
  }
  r = least(r, size_(r - out_));
  return r + (((most(0, WHOLE - r) - r) * heal) >> 8);
}
// How far the panel's first LED is from a side, 4096 to an LED, and how much farther the next one across and down is
struct Side { int32_t c, x, y; };
static inline Side side(int32_t x, int32_t y, int32_t dx, int32_t dy, int32_t way) {
  const int32_t inv = 16777216 / most(1, most(size_(dx), size_(dy))), qx = (-dy * way * inv) >> 12, qy = (dx * way * inv) >> 12;
  return {(((AT[0] * ONE + 32 - x) * qx) >> 6) + (((AT[1] * ONE + 32 - y) * qy) >> 6), qx, qy};
}

// A triangle, its newest corner in the middle, and the rows of the panel it has
static void cut(int32_t ax, int32_t ay, int32_t bx, int32_t by, int32_t cx, int32_t cy, int32_t deep, int32_t row, int32_t rows, int32_t at, int32_t end) {
  while (rows && left_[at] >= right_[at]) at++, row++, rows--;
  while (rows && left_[at + rows - 1] >= right_[at + rows - 1]) rows--;
  if (!rows) return;
  int32_t few = 0;
  for (int32_t i = at; i < at + rows; i++) few += most(0, right_[i] - left_[i]);
  spent += 8 + rows;
  const int32_t ex = cx - ax, ey = cy - ay, size = far_(ex, ey), g = near_((ax + cx + bx * 2) >> 2, (ay + cy + by * 2) >> 2);
  if (few > FEW && size_(ex * (by - ay) - ey * (bx - ax)) >= small_ && (size * reach) >> 8 > g) {
    const int32_t r = 128 + (deep & 1 ? skew : -skew), mx = ax + ((ex * r) >> 8), my = ay + ((ey * r) >> 8), dx = mx - bx, dy = my - by, y0 = (AT[1] + row) * ONE + 32 - by;
    const bool first = !dy || (dx * (ay - by) - dy * (ax - bx) > 0) == (dy > 0), up = ay < by;
    uint8_t *const l0 = left_ + at, *const r0 = right_ + at, *const l1 = left_ + end, *const r1 = right_ + end;
    if (size_(dy) >= ONE) {  // the cut comes down the rows by the same step
      const int32_t step = dx * 65536 / dy;
      const int64_t from = (((int64_t)y0 * step) >> 6) + (bx + 31 - AT[0] * ONE) * 1024;
      int32_t x = from < -1073741824 ? -1073741824 : from > 1073741824 ? 1073741824 : (int32_t)from;
      for (int32_t i = 0; i < rows; i++, x += step) { const int32_t l = l0[i], e = r0[i], b = clip(x >> 16, l, e); l1[i] = (uint8_t)(first ? l : b), r1[i] = (uint8_t)(first ? b : e); }
    } else for (int32_t i = 0; i < rows; i++) {  // or goes through one row at most
      const int32_t l = l0[i], e = r0[i], yc = y0 + i * ONE, b = dy ? clip(((bx + yc * dx / dy + 31) >> 6) - AT[0], l, e) : (yc < 0) == up ? e : l;
      l1[i] = (uint8_t)(first ? l : b), r1[i] = (uint8_t)(first ? b : e);
    }
    cut(ax, ay, mx, my, bx, by, deep + 1, row, rows, end, end + rows);
    for (int32_t i = 0; i < rows; i++) {
      if (first) l1[i] = r1[i], r1[i] = r0[i];
      else r1[i] = l1[i], l1[i] = l0[i];
    }
    cut(bx, by, mx, my, cx, cy, deep + 1, row, rows, end, end + rows);
    return;
  }
  if (few < 3 || few < rows) {  // too thin to be seen whole, so it goes with the LED beside it
    for (int32_t i = 0; i < rows; i++) for (int32_t y = row + i, x = left_[at + i]; x < right_[at + i]; x++) { const int32_t o = y * W_ + x, n = x ? o - 1 : o + 1; lit[o] = lit[n], hot[o] = hot[n]; }
    return;
  }
  const int32_t way = deep & 1 ? 1 : -1;
  const Side s = side(ax, ay, ex, ey, way);
  const int32_t tall = most(THIN, ((bx - ax) * s.x + (by - ay) * s.y) >> 12);
  const int32_t calm = least(256, 64 + ((size * 3) >> 4)), haze = (g << 8) / (g + DUSK), face = 128 + ((((-ey * lx + ex * ly) >> 14) * way * calm) >> 1) / size, base = 24 + least(80, most(0, size - 5000) >> 5) + ((face * face * 250) >> 16) + ((most(0, 64 - haze) * core) >> 6);  // how squarely the lamp falls on it, less so where it is small, never quite dark where it is most of the panel, and brighter right in the crack
  const int32_t rise = base * RISE * 16 / tall, nx = (s.x * rise) >> 6, ny = (s.y * rise) >> 6, n0 = base * LONG + (((s.c >> 4) * rise) >> 2);  // light along the long side, and how much more there is an LED nearer to the newest corner
  const int32_t lines = tall > 200 ? deepest : 0;
  Side d1 = {0, 0, 0}, d2 = d1;
  if (wire) d1 = side(bx, by, ax - bx, ay - by, way), d2 = side(cx, cy, bx - cx, by - cy, way);
  for (int32_t i = 0; i < rows; i++) {
    const int32_t y = row + i, e = right_[at + i];
    int32_t x = left_[at + i], v = n0 + nx * x + ny * y, p = s.c + s.x * x + s.y * y;
    uint8_t *l = &lit[y * W_ + x], *h = &hot[y * W_ + x];
    for (; x < e; x++, l++, h++, v += nx, p += s.x) {
      int32_t u = least(255, v >> 12);
      if (lines) u = ((p >> 6) * rule >> 15) & 1 ? u - ((u * lines) >> 8) : u + (((least(255, 70 + u) - u) * lines) >> 8);
      if (wire) { const int32_t z = least(p, least(d1.c + d1.x * x + d1.y * y, d2.c + d2.x * x + d2.y * y)), w = clip((thick - z) >> 4, 0, 256); u = (w * (u + (((110 - (u >> 1)) * wire) >> 8))) >> 8; }
      const int32_t a = u - *l, b = haze - *h;
      *l = (uint8_t)(*l + ((a * slow + (a > 0 ? 255 : 0)) >> 8)), *h = (uint8_t)(*h + ((b * slow + (b > 0 ? 255 : 0)) >> 8));
    }
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  reach = pick(REACH, k_[1], 8), bend = pick(ROUND, k_[0] + 256, 6), apart = k_[0] > 0 ? pick(APART, k_[0], 6) : 0, across = k_[0] > 128 ? pick(ACROSS, k_[0] - 128, 6) : 0;
  const int32_t turn = turns[2] + k_[0] * SWING, away = pick(AWAY, k_[0] + 256, 6);
  ox = AT[0] * ONE + 2048 + ((ROAM[0] * wave(turns[0])) >> 14), oy = AT[1] * ONE + 4096 + ((ROAM[1] * wave(turns[1])) >> 14);
  ux = wave(turn + 16384), uy = wave(turn), hx = ox - ((away * ux) >> 14), hy = oy - ((away * uy) >> 14), lx = wave(turns[3] + 16384), ly = wave(turns[3]);
  heal = most(0, -k_[2]), skew = heal ? LEAN - ((heal * LEAN) >> 8) : LEAN + ((k_[2] * (SKEW - LEAN)) >> 8), small_ = SMALL + heal * HEAL, core = (CORE * (256 - heal)) >> 8;
  wire = most(0, -k_[3]), thick = wire ? pick(THICK, 256 - wire, 6) : 0, hatch = most(0, k_[3] - 16) * 16 / 15, deepest = least(256, hatch * 5), rule = pick(RULE, hatch, 6);
  for (int32_t n = 0, all = 0; n < 8 && (!n || first_ || all + cost[band] <= SHARE); n++) {  // as many bands of the panel as a frame has time for
    const int32_t b = band, top = b * BAND;
    slow = first_ ? 256 : FADE[least(16, (now_ - seen[b]) & 65535)], spent = LOOK;
    for (int32_t q = 0; q < 2; q++) {
      for (int32_t i = 0; i < BAND; i++) { const int32_t e = clip(256 - AT[1] - top - i - AT[0], 0, W_); left_[i] = (uint8_t)(q ? e : 0), right_[i] = (uint8_t)(q ? W_ : e); }
      if (q) cut(SIDE, 0, SIDE, SIDE, 0, SIDE, 0, top, BAND, 0, BAND);
      else cut(0, SIDE, 0, 0, SIDE, 0, 0, top, BAND, 0, BAND);
    }
    seen[b] = now_, cost[b] = spent, all += spent, band = (b + 1) & 7;
  }
  first_ = false;
  for (int32_t y = 0, o = 0; y < H_; y++) for (int32_t x = 0; x < W_; x++, o++) {
    const uint8_t* const c = ink[(hot[o] >> 3) * 64 + (lit[o] >> 2)];
    PFCanvas::setPixel(x, y, c[0], c[1], c[2]);
  }
  PFCanvas::present();
}
}  // namespace NewestVertex
