// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Heddle
// Author:  patternflow-lab
// Lineage: original, pattern round 694; elementary cellular automata (Wolfram's rules), each cloth spreading from one seed at a cell a row and overgrowing the one before it, the gaps between its threads coloured by how wide they were when they opened
// Twin:    incoming/pattern-study/patterns/heddle.js (the JavaScript is the source of truth)
//
// The device's copy of Heddle, in the form Pattern Lab's C++ export writes: one
// namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it into
// Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integers. The cloth runs at some 24 LEDs a second, so at
// the opening eight rows of it are woven a second, 40 cells each: a cell takes the
// newest of three owners, looks one bit up in the rule, and is written down once
// more as the colour of its gap. Turning Rule or Cell weaves the 360 LEDs behind
// the edge over again in that frame, 120 rows at the opening and 180 at the
// finest. A frame works out where each column looks (one division, one sine) and
// which row lies at each of 208 depths (one division), and then an LED is two
// adds, one byte of cloth and one of sixteen by eight colours. In the medallion a
// compare more. PFMem gives 5 KB for the cloth. No libm, no division for an LED,
// and nothing allocated after setup().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace Heddle {
const char* NAME = "Heddle";
const char* const KNOB_LABELS[4] = {"Rule", "Cell", "Fold", "Slack"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = 64, H = 128;
constexpr int32_t NC = 40, NR = 128;     // cells woven from the fold outward, rows kept
constexpr int32_t TICK = 16667;          // microseconds, 60 ticks a second
constexpr int32_t NAP = 48, STRAY = 48;  // LEDs from one seed to the next, and how far it strays
constexpr int32_t DEEP = 208;            // how far back the picture looks, in LEDs
// Wolfram's numbers, eleven sets of three, one for each yarn: the deep cloths, the amber ones and the cream ones. The knob goes from set
// to set a yarn at a time.
static const uint8_t RULES[33] = {
  57, 122, 57,  // checks
  54, 122, 54,  // bricks
  131, 54, 131,  // herringbone
  109, 73, 54,  // frets
  73, 129, 109,
  126, 129, 90,  // triangles inside triangles
  90, 22, 150,  // lace
  150, 165, 122,
  30, 109, 30,  // stripes down the warp
  165, 161, 129,
  129, 161, 129,  // wedges between bars
};
static const int32_t CELL[3] = {160, 48, 32};  // sixteenths of an LED to a cell, with Cell at 0, 2 and 4
static const uint32_t INK[5] = {0x000000, 0x261858, 0x8e2348, 0xdc9236, 0xe0c4a8};
// A colourway: the ink of its thread, then of its gaps from the narrowest to the widest. Eight deep ones and eight light, used by turns.
static const uint8_t WAYS[80] = {
  0, 2, 2, 3, 1,  1, 4, 4, 2, 0,  2, 0, 1, 4, 1,  1, 2, 2, 3, 0,
  0, 1, 1, 4, 2,  1, 3, 3, 2, 4,  2, 1, 1, 3, 0,  1, 2, 2, 4, 0,
  3, 1, 1, 2, 0,  4, 2, 2, 1, 0,  3, 0, 2, 1, 4,  4, 0, 1, 3, 2,
  3, 2, 2, 4, 0,  4, 1, 1, 2, 3,  3, 1, 1, 4, 2,  4, 2, 2, 3, 1,
};
static const uint8_t BARE[16] = {2, 2, 2, 2, 2, 2, 2, 2, 3, 4, 3, 4, 3, 4, 3, 4};  // the ink of its thread when the gaps are open

float ruleK = 0.0f, cellK = 2.0f, foldK = 0.0f, slackK = 0.06f;  // where the Lab opens them

static int16_t SIN[257];  // Q14, Bhaskara's rational sine
static uint8_t* cell = nullptr;  // the cloth, a row of NC after another: the width of the gap, 0 for thread, and eight times the colourway
static uint8_t va[NC], vb[NC], ka[NC], kb[NC];
static int32_t oa[NC], ob[NC];
static uint8_t *v = va, *v2 = vb, *k = ka, *k2 = kb;  // the newest row and the one being woven: thread or gap, and the width of the gap
static int32_t *o = oa, *o2 = ob;                     // and the seed each cell came from
static uint8_t way[32], law[32];  // the colourway and the rule of the last seeds
static uint32_t LUT[128];
static int32_t ROW[DEEP], CX[W], LX[W], RX[W], CY[W], LY[H];
static uint32_t ph[3];
static int32_t seed_ = 1, y_ = 8192, f_ = 0, e_ = 0, g_ = 0, id = 0, turn = 0, edge = 0, blank = 0, acc = 0, c_ = 0, half = 0, pick_ = 8, rule_ = -1, k3 = 0, k4 = 0, tight_ = -1;

static inline int32_t clip(int32_t a, int32_t lo, int32_t hi) { return a < lo ? lo : a > hi ? hi : a; }
// the sine of an angle in 65536ths of a turn
static inline int32_t sin16(int32_t a) {
  const int32_t i = (a >> 8) & 255;
  return SIN[i] + (((SIN[i + 1] - SIN[i]) * (a & 255)) >> 8);
}
static uint32_t mixed(uint32_t a) {
  a = (a ^ (a >> 16)) * 0x7feb352du;
  a = (a ^ (a >> 15)) * 0x5bd1e995u;
  return a ^ (a >> 14);
}
// a divided by a size, rounded down
static inline int32_t under(int32_t a, int32_t b) { return a >= 0 ? a / b : -((b - 1 - a) / b); }

// the LED of cloth where seed e is dropped
static int32_t at(int32_t e) { return e * NAP + (int32_t)(mixed((uint32_t)e * 7u + (uint32_t)seed_) % (uint32_t)STRAY); }
static void drop(int32_t p) {
  v2[p] = 1;
  o2[p] = id;
}
// One row of cloth. A cell belongs to the newest seed that has reached it, and looks only at neighbours of its own cloth.
static void weave() {
  const int32_t g = g_++;
  uint8_t* to = cell + (g & (NR - 1)) * NC;
  for (int32_t i = 0; i < NC; i++) {
    const int32_t l = i ? i - 1 : 1, r = i < NC - 1 ? i + 1 : i - 1;
    int32_t w = o[i];
    if (o[l] > w) w = o[l];
    if (o[r] > w) w = o[r];
    o2[i] = w;
    v2[i] = (law[w & 31] >> ((o[l] == w ? v[l] << 2 : 0) + (o[i] == w ? v[i] << 1 : 0) + (o[r] == w ? v[r] : 0))) & 1;
  }
  // a seed is due, or the cloth has gone blank from side to side and needs one
  bool same = true, due = false;
  for (int32_t i = 1; i <= half - (half >> 2); i++)
    if (v2[i] != v2[0] || o2[i] != o2[0]) same = false;
  blank = same ? blank + 1 : 0;
  while (at(e_) * 16 < (g + 1) * c_) e_++, due = true;
  if (due) id = e_ * 8;
  else if (blank > 2) id++, due = true;
  if (due) {
    const uint32_t h = mixed((uint32_t)id + (uint32_t)seed_);
    blank = 0;
    turn++;
    const int32_t aside = c_ > 80 ? 0 : (h >> 12) & 3, light = turn & 1, cream = (turn >> 1) & 1;
    int32_t pick = 8 + ((h >> 8) & 3) * 2 + cream;
    if (!light) {
      // the first deep one from a random place whose thread is not the ink of the last cloth's wide gaps, nor its wide gaps the next cloth's thread
      const uint8_t* last = WAYS + pick_ * 5;
      const int32_t next = 3 + (((turn + 1) >> 1) & 1), from = (h >> 8) & 7;
      pick = from;
      for (int32_t i = 7; i >= 0; i--) {
        const int32_t q = (from + i) & 7;
        const uint8_t* w = WAYS + q * 5;
        if (w[0] != last[3] && w[0] != last[4] && w[3] != next && w[4] != next) pick = q;
      }
    }
    way[id & 31] = pick_ = pick;
    const int32_t yarn = light ? 1 + cream : 0;
    law[id & 31] = RULES[(rule_ + 2 - yarn) / 3 * 3 + yarn];
    // at the fold and at the edge by turns, up to three cells aside, and now and then at both
    if (edge) drop(aside), edge = 0;
    else {
      drop(half + aside), edge = 1;
      if (!(h & 3)) drop(0);
    }
  }
  // a gap keeps the colour it opened with, and that goes by its width
  for (int32_t a = 0, b = 0; a < NC; a = b) {
    const uint8_t on = v2[a];
    const int32_t w = o2[a];
    for (b = a + 1; b < NC && v2[b] == on && o2[b] == w;) b++;
    int32_t z = 0;
    if (!on) {
      const int32_t n = a ? b - a : 2 * b - 1, m = a ? (a + b - 1) >> 1 : 0, l = m ? m - 1 : 1, r = m < NC - 1 ? m + 1 : m;
      if (!v[m] && o[m] == w && ((!v[l] && o[l] == w) || (!v[r] && o[r] == w))) z = k[m];
      else z = n < 3 ? 1 : n < 7 ? 2 : n < 15 ? 3 : 4;
    }
    const uint8_t mark = z + way[w & 31] * 8;
    for (int32_t i = a; i < b; i++) k2[i] = z, to[i] = mark;
  }
  uint8_t* t = v;
  v = v2, v2 = t;
  t = k, k = k2, k2 = t;
  int32_t* u = o;
  o = o2, o2 = u;
}
// everything in sight, woven over again from the same seeds
static void again() {
  const int32_t from = y_ - 360;
  half = 512 / c_;
  g_ = from * 16 / c_;
  for (int32_t i = 0; i < NC; i++) v[i] = 0, o[i] = 0, k[i] = 0;
  e_ = from / NAP - 1;
  while (at(e_) * 16 < g_ * c_) e_++;
  id = e_ * 8, turn = e_, edge = blank = 0, pick_ = 8;
}

void setup() {
  if (!cell) cell = (uint8_t*)PFMem::alloc(NC * NR);
  for (int32_t i = 0; i <= 128; i++) {
    const int32_t a = i * (128 - i), q = a * 65536 / (81920 - 4 * a);
    SIN[i] = q;
    SIN[i + 128] = -q;
  }
  seed_ = (int32_t)esp_random();
  for (int32_t i = 0; i < 3; i++) ph[i] = mixed((uint32_t)seed_ + 11u + (uint32_t)i);
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &ruleK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &cellK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &foldK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &slackK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!cell) return;
  k3 = clip(PFMath::ifloor(foldK * 256.0f), -256, 256);
  k4 = clip(PFMath::ifloor(slackK * 256.0f), -256, 256);
  acc += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  while (acc >= TICK) {
    acc -= TICK;
    // the cloth does not run evenly: it is drawn on and let rest
    ph[0] += 11930465u, ph[1] += 27682471u, ph[2] += 30000000u;
    f_ += 102 + ((sin16(ph[0] >> 16) * 30 + sin16(ph[1] >> 16) * 20) >> 14);
    y_ += f_ >> 8;
    f_ &= 255;
  }
  const int32_t rule = ((clip(PFMath::ifloor(ruleK * 256.0f), -256, 256) + 256) * 15) >> 8;
  const int32_t a = clip(PFMath::ifloor(cellK * 256.0f), 0, 1024), n = a >> 9 ? 1 : 0, c = CELL[n] + (((CELL[n + 1] - CELL[n]) * (a - 512 * n)) >> 9);
  if (y_ >= 1 << 26) y_ -= (1 << 26) - 8192, c_ = 0;  // once in some weeks the cloth is cut and begun again
  if (c != c_ || rule != rule_) c_ = c, rule_ = rule, again();
  while (g_ * c_ <= y_ * 16 + 15) weave();
}

// the cell that lies u LEDs from the fold, once the pleats are folded in
static int32_t place(int32_t u, int32_t pleat) {
  const int32_t i = (u * 16 + (c_ >> 1)) / c_;
  if (i <= pleat) return i;
  const int32_t j = i % (2 * pleat);
  return j > pleat ? 2 * pleat - j : j;
}
// how far the slack lets a thread fall behind
static inline int32_t wave(int32_t slack, int32_t u) { return (slack * (((16384 + sin16((int32_t)(ph[2] >> 16) + u * 1000)) * 5) >> 9)) >> 10; }

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!cell || !c_) {
    PFCanvas::present();
    return;
  }
  const int32_t tight = k4 < -24 ? -24 - k4 : 0, slack = k4 > 24 ? k4 - 24 : 0;  // to 232
  if (tight != tight_) {
    tight_ = tight;
    for (int32_t i = 0; i < 128; i++) {
      // the gaps come open one after another, first those that are the colour the thread turns
      const int32_t w = i >> 3, z = (i & 7) < 4 ? i & 7 : 4, ink = WAYS[w * 5 + z];
      const bool open = tight * 33 > ((w * 13 + z * 8) & 31) * 232 || (tight && ink == BARE[w]);
      LUT[i] = INK[!z && tight ? BARE[w] : z && open ? 0 : ink];
    }
  }
  // the pleat in cells, the line the cloth is folded along from top to bottom, and how far round the corner it goes
  int32_t pleat = 99;
  if (k3 < -12) {
    pleat = half + under(under((k3 + 12) * 92, 61), c_);
    if (pleat < 2) pleat = 2;
  }
  int32_t mid = k3 > 12 ? 128 - (((k3 - 12) * 71) >> 7) : 128;
  if (mid < 64) mid = 64;
  const int32_t round = k3 > 128 ? k3 - 128 : 0;
  for (int32_t x = 0; x < W; x++) {
    const int32_t u = x < 32 ? 31 - x : x - 32;
    CX[x] = place(u, pleat), LX[x] = wave(slack, x - 32), RX[x] = (u * round) >> 7;
    CY[x] = place(x, pleat);
  }
  for (int32_t y = 0; y < H; y++) LY[y] = wave(slack, y - mid);
  const int32_t g0 = y_ * 16 / c_, rest = y_ * 16 - g0 * c_ + (f_ >> 4);
  for (int32_t d = 0; d < DEEP; d++) ROW[d] = ((g0 + under(rest - d * 16, c_)) & (NR - 1)) * NC;
  for (int32_t y = 0; y < H; y++) {
    const int32_t d = y < mid ? mid - 1 - y : y - mid;
    const int32_t* row = ROW + d;
    for (int32_t x = 0; x < W; x++) {
      const uint32_t q = LUT[RX[x] > d ? cell[ROW[RX[x] + LY[y]] + CY[d]] : cell[row[LX[x]] + CX[x]]];
      if (q) PFCanvas::setPixel(x, y, q >> 16, (q >> 8) & 255, q & 255);
    }
  }
  PFCanvas::present();
}
}  // namespace Heddle
